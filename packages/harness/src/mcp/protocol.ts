/**
 * OpenDevv/harness/mcp/protocol.ts
 *
 * Model Context Protocol definitions shared by the client and its transports: the pinned revision, the request
 * metadata every modern request carries, error codes, JSON-RPC framing and an incremental server-sent events parser.
 */

/**
 * The protocol revision this client implements. Modern requests carry it in `_meta` and, over HTTP, in the
 * MCP-Protocol-Version header. Revisions are stateless from this one on: there is no initialize handshake.
 * Spec: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
 */
export const MCP_PROTOCOL_VERSION = '2026-07-28';

/**
 * Earlier revisions that negotiate with the initialize handshake, newest first. A server that does not understand a
 * modern request is offered the first one, and its reply names the revision used for the rest of the connection.
 * Spec: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
 */
export const MCP_LEGACY_VERSIONS: readonly string[] = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const MCP_CLIENT_INFO = { name: 'opendevv', version: '1.0.0' } as const;

/** Reserved `_meta` keys of the 2026-07-28 revision. */
export const META_PROTOCOL_VERSION = 'io.modelcontextprotocol/protocolVersion';
export const META_CLIENT_INFO = 'io.modelcontextprotocol/clientInfo';
export const META_CLIENT_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
export const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';
export const META_SUBSCRIPTION_ID = 'io.modelcontextprotocol/subscriptionId';

/** Error codes defined by the 2026-07-28 schema. Any of them proves the server speaks the modern protocol. */
export const HEADER_MISMATCH = -32020;
export const MISSING_CLIENT_CAPABILITY = -32021;
export const UNSUPPORTED_PROTOCOL_VERSION = -32022;
export const METHOD_NOT_FOUND = -32601;

/** The longest single JSON-RPC message or event this client accepts from a server. */
export const MAX_MESSAGE_CHARS = 8 * 1024 * 1024;

export type RequestId = string | number;
export type Era = 'modern' | 'legacy';

export interface RpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface RpcMessage {
  jsonrpc: '2.0';
  id?: RequestId | null;
  method?: string;
  params?: Record<string, any>;
  result?: any;
  error?: RpcError;
}

/** A failed MCP exchange. `status` is the HTTP status when the failure came from Streamable HTTP. */
export class McpError extends Error {
  readonly code?: number;
  readonly data?: unknown;
  readonly status?: number;
  /** The WWW-Authenticate challenge of a 401 or 403 reply, for an authorization flow to act on. */
  readonly challenge?: string;

  constructor(message: string, detail: { code?: number; data?: unknown; status?: number; challenge?: string } = {}) {
    super(message);
    this.name = 'McpError';
    this.code = detail.code;
    this.data = detail.data;
    this.status = detail.status;
    this.challenge = detail.challenge;
  }
}

/** True when the error is one only a 2026-07-28 server sends, so falling back to initialize would be wrong. */
export function isModernError(error: unknown): boolean {
  const code = error instanceof McpError ? error.code : undefined;
  return code === HEADER_MISMATCH || code === MISSING_CLIENT_CAPABILITY || code === UNSUPPORTED_PROTOCOL_VERSION;
}

/** The metadata every modern request carries. This client declares no optional capabilities. */
export function requestMeta(version: string = MCP_PROTOCOL_VERSION): Record<string, unknown> {
  return {
    [META_PROTOCOL_VERSION]: version,
    [META_CLIENT_INFO]: { ...MCP_CLIENT_INFO },
    [META_CLIENT_CAPABILITIES]: {},
  };
}

/** Request parameters with the modern `_meta` merged in. Caller-supplied `_meta` keys are kept. */
export function withMeta(params: Record<string, any> | undefined, version: string): Record<string, any> {
  const own = params?._meta && typeof params._meta === 'object' ? params._meta : {};
  return { ...(params || {}), _meta: { ...requestMeta(version), ...own } };
}

/** Converts a JSON-RPC error object into an McpError that keeps its code and data. */
export function rpcFailure(method: string, error: RpcError, status?: number): McpError {
  const text = typeof error?.message === 'string' && error.message ? error.message : 'request failed';
  return new McpError(`MCP ${method}: ${text}`, { code: typeof error?.code === 'number' ? error.code : undefined, data: error?.data, status });
}

/**
 * Checks a result's `resultType`. A missing value means complete; `input_required` needs capabilities this client
 * does not declare; anything else is invalid by the 2026-07-28 rules.
 */
export function completeResult(method: string, result: any): any {
  const type = result && typeof result === 'object' ? result.resultType : undefined;
  if (type === undefined || type === 'complete') return result ?? {};
  if (type === 'input_required') throw new McpError(`MCP ${method}: the server asked for input that OpenDevv cannot provide.`);
  throw new McpError(`MCP ${method}: unrecognised result type ${JSON.stringify(type)}.`);
}

/** Parses one JSON-RPC message or batch. Anything else is ignored, so stray output cannot break the connection. */
export function parseMessages(text: string): RpcMessage[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return [];
  }
  const list = Array.isArray(value) ? value : [value];
  return list.filter((m): m is RpcMessage => !!m && typeof m === 'object' && !Array.isArray(m));
}

/**
 * Incremental text/event-stream parser. Feed decoded text with `push` and call `end` when the stream closes; both
 * return the complete JSON-RPC messages in arrival order. Comment lines (keep-alives) and named events other than
 * `message` are skipped.
 */
export class SseParser {
  private buffer = '';
  private scanned = 0;
  private data: string[] = [];
  private size = 0;
  private event = '';

  push(text: string): RpcMessage[] {
    this.buffer += text;
    const out: RpcMessage[] = [];
    for (;;) {
      const rest = this.buffer.slice(this.scanned);
      const match = /\r\n|\n|\r/.exec(rest);
      if (!match) {
        this.scanned = this.buffer.length;
        break;
      }
      const end = this.scanned + match.index;
      // A lone carriage return at the end may be the first half of a CRLF pair.
      if (match[0] === '\r' && end === this.buffer.length - 1) {
        this.scanned = end;
        break;
      }
      const line = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + match[0].length);
      this.scanned = 0;
      this.line(line, out);
    }
    if (this.buffer.length + this.size > MAX_MESSAGE_CHARS) throw new McpError('MCP event stream message exceeds 8 MiB.');
    return out;
  }

  end(): RpcMessage[] {
    const out: RpcMessage[] = [];
    if (this.buffer) this.line(this.buffer, out);
    this.buffer = '';
    this.scanned = 0;
    this.dispatch(out);
    return out;
  }

  private line(line: string, out: RpcMessage[]) {
    if (line === '') return this.dispatch(out);
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') {
      this.data.push(value);
      this.size += value.length;
    } else if (field === 'event') this.event = value;
  }

  private dispatch(out: RpcMessage[]) {
    const event = this.event;
    const text = this.data.join('\n');
    this.data = [];
    this.size = 0;
    this.event = '';
    if (!text || (event && event !== 'message')) return;
    out.push(...parseMessages(text));
  }
}

/** Options for a single request. */
export interface McpRequestOptions {
  signal?: AbortSignal;
  /** Fails the request after this many milliseconds. Tool calls rely on the run's own stop signal instead. */
  timeoutMs?: number;
  /** Extra HTTP headers for this request, such as Mcp-Param-* values mirrored from tool arguments. */
  headers?: Record<string, string>;
}

/** What the client needs from a transport. Both transports implement it. */
export interface McpTransport {
  readonly kind: 'http' | 'stdio';
  /** The era and revision on the wire. The client sets both while it negotiates. */
  era: Era;
  version: string;
  /** Receives server notifications that are not part of a subscription stream. */
  onNotification?: (message: RpcMessage) => void;
  request(method: string, params?: Record<string, any>, options?: McpRequestOptions): Promise<any>;
  notify(method: string, params?: Record<string, any>): Promise<void>;
  /**
   * Holds a stream open for change notifications and resolves when it ends. Modern servers get subscriptions/listen
   * with `filter`; legacy servers send notifications without a request. Absent when the transport cannot stream.
   */
  listen?(filter: Record<string, unknown>, onMessage: (message: RpcMessage) => void, signal: AbortSignal): Promise<void>;
  /** Forgets negotiated state, such as a legacy HTTP session, before the client negotiates again. */
  reset(): void;
  close(): Promise<void>;
}

/** Waits for a promise, failing early when the signal aborts or the timeout passes. */
export function bounded<T>(work: Promise<T>, signal?: AbortSignal, timeoutMs?: number, label = 'MCP request'): Promise<T> {
  if (!signal && !timeoutMs) return work;
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Function declarations: finish and onAbort refer to each other.
    function finish() {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    function onAbort() {
      finish();
      reject(signal?.reason ?? new McpError(`${label} was cancelled.`));
    }
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    if (timeoutMs) timer = setTimeout(() => {
      finish();
      reject(new McpError(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    work.then(
      (value) => {
        finish();
        resolve(value);
      },
      (error) => {
        finish();
        reject(error);
      },
    );
  });
}
