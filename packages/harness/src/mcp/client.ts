/**
 * OpenDevv/harness/mcp/client.ts
 *
 * MCP client. It first speaks the pinned modern revision (server/discover); a server that does not understand that
 * gets the legacy initialize handshake instead. It lists tools page by page, keeps the list current when the server
 * reports a change, calls tools with structured results and records health for the MCP page. Images in a result go to
 * the model beside its text, where the model client can send them.
 */
import type { ImageReply, Tool, ToolImage } from '../../../protocol/src/domain';
import { toolImage } from '../../../providers/src/clients/toolCalls';
import { HttpTransport, headerValue, type HeaderSource } from './http';
import {
  HEADER_MISMATCH,
  MCP_CLIENT_INFO,
  MCP_LEGACY_VERSIONS,
  MCP_PROTOCOL_VERSION,
  META_SERVER_INFO,
  UNSUPPORTED_PROTOCOL_VERSION,
  McpError,
  isModernError,
  type Era,
  type McpTransport,
  type RpcMessage,
} from './protocol';
import { StdioTransport, stdioHost, type StdioLaunch } from './stdio';

/** tools/list is remote JSON. A string like "false" must never bypass approval. */
export function isReadOnlyMcpTool(tool: Pick<Tool, 'annotations'>): boolean {
  const hints = tool.annotations;
  return hints?.readOnlyHint === true && (hints.destructiveHint === undefined || hints.destructiveHint === false);
}

/** One content block of a tool result, kept as the server sent it (images and resources are not flattened). */
export type McpContent =
  | { type: 'text'; text: string }
  | { type: 'image' | 'audio'; data: string; mimeType: string }
  | { type: 'resource_link'; uri: string; name?: string; title?: string; description?: string; mimeType?: string }
  | { type: 'resource'; resource: { uri: string; mimeType?: string; text?: string; blob?: string } };

export interface McpToolResult {
  content: McpContent[];
  structuredContent?: unknown;
  isError: boolean;
}

export interface McpClientOptions {
  /** Streamable HTTP endpoint. */
  url?: string;
  headers?: HeaderSource;
  /** A local server started by the native host. */
  stdio?: StdioLaunch;
  /** The native bridge that provides the host's stdio methods. */
  native?: unknown;
  /** A ready transport, for tests and custom hosts. */
  transport?: McpTransport;
  /** Called with the new tool list after the server reports a change. */
  onToolsChanged?: (tools: Tool[]) => void;
}

const LIST_TIMEOUT_MS = 60_000;
/** A cold `npx` or `uvx` start downloads the server first, so the stdio probe waits longer. */
const STDIO_PROBE_MS = 45_000;
const MAX_PAGES = 50;
const MAX_TOOLS = 2000;
const HEADER_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/** A size label for binary content given as Base64. */
function size(base64: string): string {
  const bytes = Math.floor((base64.replace(/=+$/, '').length * 3) / 4);
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

/**
 * Text for the model: text as is, media and resources as labelled references with their URI and type. Given `shown`
 * (toolReply), the label of an image that does not go to the model beside the text says so.
 */
export function renderToolResult(result: McpToolResult, shown?: ReadonlySet<McpContent>): string {
  const parts = result.content.map((c: any) => {
    if (c.type === 'text') return String(c.text ?? '');
    if (c.type === 'image' || c.type === 'audio') {
      const label = `${c.type}: ${c.mimeType || 'unknown type'}, ${size(String(c.data || ''))}`;
      return shown && c.type === 'image' && !shown.has(c) ? `[${label}, not shown]` : `[${label}]`;
    }
    if (c.type === 'resource_link') {
      const label = c.title || c.name || c.uri;
      return `[resource link] ${label} <${c.uri}>${c.mimeType ? ` (${c.mimeType})` : ''}${c.description ? ` — ${c.description}` : ''}`;
    }
    if (c.type === 'resource' && c.resource) {
      const r = c.resource;
      const head = `[resource] <${r.uri}>${r.mimeType ? ` (${r.mimeType})` : ''}`;
      return typeof r.text === 'string' ? `${head}\n${r.text}` : `${head} binary, ${size(String(r.blob || ''))}`;
    }
    return `[${String(c.type || 'unknown')} content]`;
  });
  const text = parts.filter(Boolean).join('\n');
  if (result.structuredContent !== undefined && !result.content.some((c) => c.type === 'text')) {
    return [text, JSON.stringify(result.structuredContent)].filter(Boolean).join('\n');
  }
  return text;
}

/** The most images one result hands the model: each costs context on every later step, and APIs limit a request's. */
const MAX_RESULT_IMAGES = 4;

/**
 * A result as the model gets it: the text renderToolResult gives and, beside it, up to MAX_RESULT_IMAGES of its images
 * that a model client can send (toolImage). Any other image keeps only its label, marked as not shown, and a tool
 * error carries none, as it reaches the model as an error message. A client that cannot send images sends the text and
 * says so (IMAGE_NOT_SENT in providers/src/clients/toolCalls.ts).
 */
export function toolReply(result: McpToolResult): ImageReply {
  const images: ToolImage[] = [];
  const shown = new Set<McpContent>();
  for (const c of result.isError ? [] : result.content) {
    if (c.type !== 'image') continue;
    if (images.length >= MAX_RESULT_IMAGES) break;
    const image = toolImage(c.mimeType, c.data);
    if (!image) continue;
    images.push(image);
    shown.add(c);
  }
  return { text: renderToolResult(result, shown), images };
}

/**
 * The text a call hands the model. A tool error is thrown with the server's text: `toolError` marks text written by the
 * server, as opposed to a transport failure. An empty result is sent as its JSON.
 */
function answer(result: McpToolResult, text: string): string {
  if (result.isError) throw Object.assign(new Error(text || 'MCP tool error'), { toolError: true });
  return text || JSON.stringify(result);
}

/** Arguments mirrored into Mcp-Param-* headers: header name to the property path inside the arguments. */
type HeaderParams = Map<string, string[]>;

/**
 * Collects `x-mcp-header` declarations. A tool with an invalid declaration is excluded, as 2026-07-28 requires of HTTP
 * clients: the name must be a unique HTTP token, the property a string, integer or boolean reachable via `properties`.
 */
export function headerParams(tool: { inputSchema?: any }): HeaderParams | null {
  const found: HeaderParams = new Map();
  const seen = new Set<string>();
  const walk = (schema: any, path: string[]): boolean => {
    const props = schema && typeof schema === 'object' ? schema.properties : undefined;
    if (!props || typeof props !== 'object') return true;
    for (const [key, prop] of Object.entries<any>(props)) {
      if (!prop || typeof prop !== 'object') continue;
      if ('x-mcp-header' in prop) {
        const name = prop['x-mcp-header'];
        if (typeof name !== 'string' || !HEADER_TOKEN.test(name) || seen.has(name.toLowerCase())) return false;
        if (!['string', 'integer', 'boolean'].includes(prop.type)) return false;
        seen.add(name.toLowerCase());
        found.set(name, [...path, key]);
      }
      if (!walk(prop, [...path, key])) return false;
    }
    return true;
  };
  return walk(tool.inputSchema, []) ? found : null;
}

export class McpClient {
  readonly url?: string;
  readonly headers: HeaderSource;
  readonly transport: McpTransport;
  serverInfo: any = null;
  capabilities: Record<string, any> = {};
  instructions = '';
  tools: Tool[] = [];
  /** Health, for the MCP page: the last failure (cleared on success) and when the server last answered. */
  lastError = '';
  lastConnectedAt = 0;
  onToolsChanged?: (tools: Tool[]) => void;
  private negotiated = false;
  private renegotiating: Promise<void> | null = null;
  private headerMap = new Map<string, HeaderParams>();
  private watcher: AbortController | null = null;
  private relist: ReturnType<typeof setTimeout> | null = null;

  constructor({ url, headers = {}, stdio, native, transport, onToolsChanged }: McpClientOptions) {
    this.url = url;
    this.headers = headers;
    this.onToolsChanged = onToolsChanged;
    if (transport) this.transport = transport;
    else if (stdio) {
      const host = stdioHost(native ?? (typeof window !== 'undefined' ? window.opendevvNative : null));
      if (!host) throw new McpError('Local MCP servers need the desktop app or the paired local companion.');
      this.transport = new StdioTransport(host, stdio);
    } else if (url) {
      const http = new HttpTransport(url, headers);
      http.onSessionExpired = () => this.renegotiate();
      this.transport = http;
    } else throw new McpError('An MCP server needs a URL or a command.');
    this.transport.onNotification = (m) => this.notified(m);
  }

  /** The legacy HTTP session id, when the server assigned one. */
  get session(): string | null {
    return this.transport instanceof HttpTransport ? this.transport.session : null;
  }

  get era(): Era {
    return this.transport.era;
  }

  get protocolVersion(): string {
    return this.transport.version;
  }

  /** Negotiates, lists every tool and starts watching for changes. Returns the tools. */
  async connect(): Promise<Tool[]> {
    try {
      await this.negotiate();
      this.tools = await this.listTools();
      this.healthy();
      this.watch();
      return this.tools;
    } catch (error) {
      this.lastError = String((error as Error)?.message || error);
      throw error;
    }
  }

  private healthy() {
    this.lastError = '';
    this.lastConnectedAt = Date.now();
  }

  private async negotiate(): Promise<void> {
    const t = this.transport;
    t.era = 'modern';
    t.version = MCP_PROTOCOL_VERSION;
    t.reset();
    let discovered: any;
    try {
      discovered = await t.request('server/discover', {}, { timeoutMs: t.kind === 'stdio' ? STDIO_PROBE_MS : LIST_TIMEOUT_MS });
    } catch (error) {
      if (isModernError(error)) {
        const supported = (error as McpError).code === UNSUPPORTED_PROTOCOL_VERSION ? (error as McpError).data : null;
        const offered = (supported as any)?.supported;
        const legacy = Array.isArray(offered) ? MCP_LEGACY_VERSIONS.find((v) => offered.includes(v)) : undefined;
        if (legacy) return this.initialize(legacy);
        throw new McpError(`This server does not support MCP ${MCP_PROTOCOL_VERSION}${Array.isArray(offered) ? ` (it supports ${offered.join(', ')})` : ''}.`, { code: (error as McpError).code });
      }
      if (!this.legacyHint(error)) throw error;
      return this.initialize();
    }
    const versions = discovered?.supportedVersions;
    if (!Array.isArray(versions)) return this.initialize();
    if (!versions.includes(MCP_PROTOCOL_VERSION)) {
      const legacy = MCP_LEGACY_VERSIONS.find((v) => versions.includes(v));
      if (legacy) return this.initialize(legacy);
      throw new McpError(`This server supports MCP ${versions.join(', ')}, not ${MCP_PROTOCOL_VERSION}.`);
    }
    this.capabilities = discovered.capabilities || {};
    this.serverInfo = discovered._meta?.[META_SERVER_INFO] ?? discovered.serverInfo ?? null;
    this.instructions = typeof discovered.instructions === 'string' ? discovered.instructions : '';
    this.negotiated = true;
  }

  /**
   * Does this failure mean the server predates 2026-07-28? Over HTTP that is a 400, 404 or 405 without a modern error
   * (or a JSON-RPC error in a 200 reply); over stdio any error or silence. Auth, network and server faults are not.
   */
  private legacyHint(error: unknown): boolean {
    if (!(error instanceof McpError)) return false;
    if (this.transport.kind === 'stdio') return true;
    if (error.status === undefined) return error.code !== undefined || /empty response|unrecognised result/.test(error.message);
    return error.status === 400 || error.status === 404 || error.status === 405;
  }

  private async initialize(preferred: string = MCP_LEGACY_VERSIONS[0]): Promise<void> {
    const t = this.transport;
    t.era = 'legacy';
    t.version = preferred;
    t.reset();
    let init: any;
    try {
      init = await t.request('initialize', { protocolVersion: preferred, capabilities: {}, clientInfo: { ...MCP_CLIENT_INFO } }, { timeoutMs: LIST_TIMEOUT_MS });
    } catch (error) {
      const status = (error as McpError)?.status;
      if (t.kind === 'http' && (status === 404 || status === 405)) {
        throw new McpError('This URL does not accept MCP requests. If the server only offers the older HTTP+SSE transport, use its Streamable HTTP endpoint (often ending in /mcp).', { status });
      }
      throw error;
    }
    // A reply without a version is taken to accept the one offered; a version this client lacks ends the attempt.
    const version = init?.protocolVersion ?? preferred;
    if (typeof version !== 'string' || !MCP_LEGACY_VERSIONS.includes(version)) {
      throw new McpError(`This server answered with MCP ${String(version)}, which OpenDevv does not support.`);
    }
    t.version = version;
    this.serverInfo = init.serverInfo ?? null;
    this.capabilities = init.capabilities || {};
    this.instructions = typeof init.instructions === 'string' ? init.instructions : '';
    await t.notify('notifications/initialized').catch(() => {});
    this.negotiated = true;
  }

  /** Called when a legacy session expires or a local server restarted; concurrent callers share one handshake. */
  private renegotiate(): Promise<void> {
    if (!this.renegotiating) {
      this.renegotiating = (this.transport.era === 'legacy' ? this.initialize(this.transport.version) : this.negotiate())
        .finally(() => { this.renegotiating = null; });
    }
    return this.renegotiating;
  }

  /** A local server that exited is started again, and a legacy one needs the handshake again too. */
  private async ready() {
    if (!this.negotiated) return this.negotiate();
    if (this.transport instanceof StdioTransport && !this.transport.running) await this.renegotiate();
  }

  /** Every page of tools/list. Invalid entries, duplicates and (over HTTP) invalid header declarations are skipped. */
  async listTools(): Promise<Tool[]> {
    await this.ready();
    const tools: Tool[] = [];
    const names = new Set<string>();
    const cursors = new Set<string>();
    const headers = new Map<string, HeaderParams>();
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await this.transport.request('tools/list', cursor ? { cursor } : {}, { timeoutMs: LIST_TIMEOUT_MS });
      for (const tool of Array.isArray(result?.tools) ? result.tools : []) {
        if (!tool || typeof tool.name !== 'string' || !tool.name || tool.name.length > 128 || names.has(tool.name)) continue;
        if (tool.inputSchema !== undefined && (typeof tool.inputSchema !== 'object' || tool.inputSchema === null)) continue;
        if (this.transport.kind === 'http' && this.transport.era === 'modern') {
          const params = headerParams(tool);
          if (!params) {
            console.warn(`[mcp] skipped ${tool.name}: invalid x-mcp-header declaration`);
            continue;
          }
          if (params.size) headers.set(tool.name, params);
        }
        names.add(tool.name);
        tools.push(tool);
        if (tools.length >= MAX_TOOLS) break;
      }
      const next = result?.nextCursor;
      if (typeof next !== 'string' || !next || cursors.has(next) || tools.length >= MAX_TOOLS) break;
      cursors.add(next);
      cursor = next;
    }
    this.headerMap = headers;
    return tools;
  }

  /** Mcp-Param-* headers for one call, from the tool's declarations and the actual arguments. */
  private paramHeaders(name: string, args: Record<string, unknown>): Record<string, string> | undefined {
    const params = this.headerMap.get(name);
    if (!params?.size) return undefined;
    const out: Record<string, string> = {};
    for (const [header, path] of params) {
      let value: any = args;
      for (const key of path) value = value && typeof value === 'object' ? value[key] : undefined;
      if (value === undefined || value === null) continue;
      if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new McpError(`${name}: ${path.join('.')} must be a safe integer.`);
      out['Mcp-Param-' + header] = headerValue(String(value));
    }
    return out;
  }

  /** Calls a tool and returns its result with every content block intact. */
  async callTool(name: string, args: Record<string, unknown> = {}, options: { signal?: AbortSignal } = {}): Promise<McpToolResult> {
    await this.ready();
    const request = () => this.transport.request('tools/call', { name, arguments: args }, { signal: options.signal, headers: this.paramHeaders(name, args) });
    let result: any;
    try {
      result = await request();
    } catch (error) {
      // A changed tool definition makes the mirrored headers stale. List again and retry once.
      if ((error as McpError)?.code !== HEADER_MISMATCH) throw this.failed(error);
      this.tools = await this.listTools();
      result = await request().catch((e) => { throw this.failed(e); });
    }
    this.healthy();
    const content = Array.isArray(result?.content) ? result.content.filter((c: any) => c && typeof c === 'object') : [];
    return { content, structuredContent: result?.structuredContent, isError: result?.isError === true };
  }

  private failed(error: unknown) {
    if (!(error as Error)?.name?.includes('Abort')) this.lastError = String((error as Error)?.message || error);
    return error;
  }

  /** Calls a tool and returns its result as text for the model. A tool error is thrown with the server's message. */
  async call(name: string, args?: object, options: { signal?: AbortSignal } = {}): Promise<string> {
    const result = await this.callTool(name, (args || {}) as Record<string, unknown>, options);
    return answer(result, renderToolResult(result));
  }

  /** Like call, with the result's images beside its text (toolReply): what the tool belt hands the model client. */
  async reply(name: string, args?: object, options: { signal?: AbortSignal } = {}): Promise<ImageReply> {
    const result = await this.callTool(name, (args || {}) as Record<string, unknown>, options);
    const { text, images } = toolReply(result);
    return { text: answer(result, text), images };
  }

  /**
   * Health check. Legacy servers answer `ping`; 2026-07-28 removed ping, so modern servers are asked server/discover,
   * which every modern server must answer. Returns the round trip in milliseconds.
   */
  async health(): Promise<number> {
    const started = Date.now();
    try {
      await this.ready();
      if (this.transport.era === 'legacy') await this.transport.request('ping', undefined, { timeoutMs: 15_000 });
      else await this.transport.request('server/discover', {}, { timeoutMs: 15_000 });
      // Without an open notification stream (the paired companion relays whole replies), list again instead.
      if (this.capabilities?.tools?.listChanged && !this.watcher) {
        const tools = await this.listTools();
        const changed = JSON.stringify(tools) !== JSON.stringify(this.tools);
        this.tools = tools;
        if (changed) this.onToolsChanged?.(tools);
      }
      this.healthy();
      return Date.now() - started;
    } catch (error) {
      this.lastError = String((error as Error)?.message || error);
      throw error;
    }
  }

  private notified(message: RpcMessage) {
    if (message.method === 'notifications/tools/list_changed') this.toolsChanged();
  }

  /** Lists again shortly after a change notification; bursts of notifications cause one listing. */
  private toolsChanged() {
    if (this.relist) clearTimeout(this.relist);
    this.relist = setTimeout(() => {
      this.relist = null;
      this.listTools().then((tools) => {
        this.tools = tools;
        this.onToolsChanged?.(tools);
      }, (error) => { this.lastError = String(error?.message || error); });
    }, 250);
  }

  /** Keeps a change-notification stream open while connected, reopening it with a growing delay after it ends. */
  private watch() {
    const listen = this.transport.listen?.bind(this.transport);
    if (!listen || !this.capabilities?.tools?.listChanged || this.watcher) return;
    // A legacy local server writes notifications to stdout at any time; the pump already routes them.
    if (this.transport.kind === 'stdio' && this.transport.era === 'legacy') return;
    const watcher = new AbortController();
    this.watcher = watcher;
    const loop = async () => {
      let delay = 5_000;
      while (!watcher.signal.aborted) {
        const opened = Date.now();
        try {
          await listen({ toolsListChanged: true }, (m) => this.notified(m), watcher.signal);
        } catch (error) {
          if (watcher.signal.aborted) return;
          // A server without a notification stream says so with 405; stop asking for this connection.
          if ((error as McpError)?.status === 405 || (error as McpError)?.code === -32601) return;
        }
        if (Date.now() - opened > 60_000) delay = 5_000;
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 300_000);
      }
    };
    void loop();
  }

  /** Stops watching, ends a legacy HTTP session and stops a local server process. */
  async close(): Promise<void> {
    this.watcher?.abort();
    this.watcher = null;
    if (this.relist) clearTimeout(this.relist);
    this.relist = null;
    this.negotiated = false;
    await this.transport.close();
  }
}
