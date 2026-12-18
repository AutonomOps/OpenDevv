/**
 * OpenDevv/harness/mcp/http.ts
 *
 * Streamable HTTP transport. Modern requests (2026-07-28) are stateless and carry the MCP-Protocol-Version,
 * Mcp-Method and Mcp-Name headers. Legacy servers get the session id they assigned at initialize, and a request that
 * finds its session expired (HTTP 404) is retried once after the client initialises again. Replies may be JSON or an
 * event stream. In the desktop app and the paired companion every request goes through the host, which needs no CORS.
 */
import { xfetch, xstream } from '../../../workspaces/src/net';
import {
  MAX_MESSAGE_CHARS,
  METHOD_NOT_FOUND,
  MCP_PROTOCOL_VERSION,
  McpError,
  SseParser,
  completeResult,
  parseMessages,
  rpcFailure,
  withMeta,
  type Era,
  type McpRequestOptions,
  type McpTransport,
  type RpcMessage,
} from './protocol';

/** Static headers, or a function that returns current ones (an authorization flow can rotate its token). */
export type HeaderSource = Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);

/** The parts of a reply this transport reads, whichever path fetched it. */
interface Reply {
  status: number;
  header(name: string): string | null;
  /** The body as a stream when the path supports one; the paired companion returns whole replies. */
  body: ReadableStream<Uint8Array> | null;
  text(): Promise<string>;
  /** Releases the connection without reading the rest of the body. */
  cancel(): void;
}

/**
 * Open notification streams across all servers. Each one holds a host job slot (the host allows 32) or a browser
 * connection for as long as it is open, so servers beyond this many rely on the periodic health check instead.
 */
const MAX_STREAMS = 4;
let streams = 0;

/** Methods whose target goes in the Mcp-Name header, and the parameter it is copied from. */
const NAME_PARAM: Record<string, string> = { 'tools/call': 'name', 'resources/read': 'uri', 'prompts/get': 'name' };

/** Header-safe values are sent as they are. Anything else uses the Base64 sentinel defined by 2026-07-28. */
export function headerValue(value: string): string {
  const plain = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(value);
  if (plain && !(value.startsWith('=?base64?') && value.endsWith('?='))) return value;
  let binary = '';
  for (const byte of new TextEncoder().encode(value)) binary += String.fromCharCode(byte);
  return `=?base64?${btoa(binary)}?=`;
}

const nativeBridge = () => (typeof window !== 'undefined' ? window.opendevvNative : undefined);

/** The desktop app and a plain browser can stream a reply; the paired companion returns bounded transcripts. */
export function canStream(): boolean {
  const native = nativeBridge();
  return !native || !!(native.openStream && native.readStream);
}

async function send(url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }): Promise<Reply> {
  const native = nativeBridge();
  if (native && !canStream()) {
    // The companion relays a whole reply, headers included. xstream would drop the session header here.
    const r = await xfetch(url, { ...init, redirect: 'error' });
    const text = await r.text();
    return { status: r.status, header: (name) => r.headers.get(name) ?? null, body: null, text: async () => text, cancel() {} };
  }
  const response = await xstream(url, { ...init, redirect: 'error' } as RequestInit & { body: string; headers: Record<string, string> });
  return {
    status: response.status,
    header: (name) => response.headers.get(name),
    body: response.body,
    text: () => response.text(),
    cancel: () => void response.body?.cancel().catch(() => {}),
  };
}

/** The JSON-RPC messages of a reply in arrival order, read from the stream as it arrives when there is one. */
async function* messagesOf(reply: Reply): AsyncGenerator<RpcMessage> {
  const type = (reply.header('content-type') || '').toLowerCase();
  if (reply.body && type.includes('text/event-stream')) {
    const parser = new SseParser();
    const reader = reply.body.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        yield* parser.push(decoder.decode(value, { stream: true }));
      }
      yield* parser.push(decoder.decode());
      yield* parser.end();
    } finally {
      // Leaving early closes the stream, which a modern server treats as cancellation of a finished request.
      void reader.cancel().catch(() => {});
    }
    return;
  }
  const text = await reply.text();
  if (text.length > MAX_MESSAGE_CHARS) throw new McpError('MCP reply exceeds 8 MiB.');
  if (type.includes('text/event-stream') || (!type.includes('json') && /^\s*(?:data|event|id|retry)?:/.test(text))) {
    const parser = new SseParser();
    yield* parser.push(text);
    yield* parser.end();
    return;
  }
  yield* parseMessages(text);
}

/** Marks a refusal with the Authorization value the request sent, for OAuth's stale-token check. */
function sentWith(error: McpError, headers: Record<string, string>): McpError {
  const sent = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1];
  if (sent) Object.defineProperty(error, 'sentAuthorization', { value: sent });
  return error;
}

export class HttpTransport implements McpTransport {
  readonly kind = 'http' as const;
  era: Era = 'modern';
  version = MCP_PROTOCOL_VERSION;
  /** Legacy session id assigned at initialize. Modern servers have no sessions. */
  session: string | null = null;
  onNotification?: (message: RpcMessage) => void;
  /** Set by the client: initialises again after a legacy session expires, before the request is retried. */
  onSessionExpired?: () => Promise<void>;
  listen?: McpTransport['listen'];
  private nextId = 0;

  constructor(readonly url: string, readonly headers: HeaderSource = {}) {
    if (canStream()) this.listen = (filter, onMessage, signal) => this.stream(filter, onMessage, signal);
  }

  request(method: string, params?: Record<string, any>, options: McpRequestOptions = {}): Promise<any> {
    return this.exchange(method, params, options, false);
  }

  async notify(method: string, params?: Record<string, any>): Promise<void> {
    await this.post({ jsonrpc: '2.0', method, ...(params ? { params } : {}) }, method);
  }

  reset() {
    this.session = null;
  }

  /** Ends a legacy session with DELETE. A server that keeps no sessions may answer 405, which is fine. */
  async close(): Promise<void> {
    const session = this.session;
    this.session = null;
    if (this.era !== 'legacy' || !session) return;
    try {
      const headers = { ...(await this.custom()), 'mcp-session-id': session, 'MCP-Protocol-Version': this.version };
      (await send(this.url, { method: 'DELETE', headers, signal: AbortSignal.timeout(5000) })).cancel();
    } catch { /* The session expires on the server anyway. */ }
  }

  private async custom(): Promise<Record<string, string>> {
    return typeof this.headers === 'function' ? await this.headers() : this.headers;
  }

  private async headersFor(method: string, params?: Record<string, any>, extra?: Record<string, string>) {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(await this.custom()),
    };
    if (this.era === 'modern') {
      headers['MCP-Protocol-Version'] = this.version;
      headers['Mcp-Method'] = method;
      const target = NAME_PARAM[method] ? params?.[NAME_PARAM[method]] : undefined;
      if (typeof target === 'string') headers['Mcp-Name'] = headerValue(target);
      Object.assign(headers, extra);
    } else {
      // The negotiated revision goes on every request after initialize (required from 2025-06-18).
      if (method !== 'initialize') headers['MCP-Protocol-Version'] = this.version;
      if (this.session) headers['mcp-session-id'] = this.session;
    }
    return headers;
  }

  private capture(reply: Reply) {
    const session = reply.header('mcp-session-id');
    if (this.era === 'legacy' && session) this.session = session;
  }

  /** Posts a notification or a reply to a server request. Neither has a JSON-RPC response. */
  private async post(message: RpcMessage, method: string) {
    const headers = await this.headersFor(method, message.params);
    const reply = await send(this.url, { method: 'POST', headers, body: JSON.stringify(message), signal: AbortSignal.timeout(30_000) });
    this.capture(reply);
    reply.cancel();
    if (reply.status >= 400) throw new McpError(`MCP ${method} → HTTP ${reply.status}`, { status: reply.status });
  }

  /** Legacy servers may ping the client on a reply stream. This client offers no other server-side features. */
  private answer(request: RpcMessage) {
    const reply: RpcMessage = request.method === 'ping'
      ? { jsonrpc: '2.0', id: request.id, result: {} }
      : { jsonrpc: '2.0', id: request.id, error: { code: METHOD_NOT_FOUND, message: 'This client does not support ' + request.method } };
    void this.post(reply, 'response').catch(() => {});
  }

  /** A refused request keeps the Authorization it carried, off the enumerable fields so it is never copied or logged. */
  private async failure(reply: Reply, method: string): Promise<McpError> {
    const text = await reply.text().catch(() => '');
    const error = parseMessages(text.slice(0, 65536)).find((m) => m.error)?.error;
    const challenge = reply.header('www-authenticate') || undefined;
    const base = error ? rpcFailure(method, error, reply.status) : new McpError(`MCP ${method} → HTTP ${reply.status}`);
    return new McpError(base.message, { code: base.code, data: base.data, status: reply.status, challenge });
  }

  private async exchange(method: string, params: Record<string, any> | undefined, options: McpRequestOptions, retried: boolean): Promise<any> {
    const id = ++this.nextId;
    const modern = this.era === 'modern';
    const message: RpcMessage = { jsonrpc: '2.0', id, method, params: modern ? withMeta(params, this.version) : params || {} };
    const headers = await this.headersFor(method, message.params, options.headers);
    const signals = [options.signal, options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined];
    const signal = AbortSignal.any(signals.filter((s): s is AbortSignal => !!s));
    let reply: Reply;
    try {
      reply = await send(this.url, { method: 'POST', headers, body: JSON.stringify(message), signal });
    } catch (error) {
      throw this.interrupted(error, method, id, options);
    }
    this.capture(reply);
    if (reply.status === 404 && !modern && headers['mcp-session-id'] && !retried && this.onSessionExpired) {
      // The server forgot this session: start a new one without the old id and send the request again. When
      // several requests see the same expiry, the first renews the session and the others reuse the new one.
      reply.cancel();
      if (this.session === headers['mcp-session-id']) this.session = null;
      if (this.session === null) await this.onSessionExpired();
      return this.exchange(method, params, options, true);
    }
    if (reply.status < 200 || reply.status >= 300) throw sentWith(await this.failure(reply, method), headers);
    try {
      let lone: RpcMessage | undefined;
      let count = 0;
      for await (const m of messagesOf(reply)) {
        count++;
        if (m.method && m.id != null) this.answer(m);
        else if (m.method) this.onNotification?.(m);
        else if (m.id === id) return this.settle(method, m, modern);
        else if (m.id == null) lone = m;
      }
      // A single reply without an id (some servers omit it) still answers the only request on this POST.
      if (lone && count === 1 && ('result' in lone || 'error' in lone)) return this.settle(method, lone, modern);
    } catch (error) {
      throw this.interrupted(error, method, id, options);
    }
    throw new McpError(`MCP ${method}: empty response`);
  }

  private settle(method: string, message: RpcMessage, modern: boolean) {
    if (message.error) throw rpcFailure(method, message.error);
    return modern ? completeResult(method, message.result) : message.result ?? {};
  }

  /** Maps an aborted or failed fetch to a readable error, and tells a legacy server to stop the work. */
  private interrupted(error: any, method: string, id: number, options: McpRequestOptions): unknown {
    if (error instanceof McpError) return error;
    if (options.signal?.aborted) {
      if (this.era === 'legacy') void this.notify('notifications/cancelled', { requestId: id, reason: 'Cancelled by the user' }).catch(() => {});
      return options.signal.reason ?? error;
    }
    if (error?.name === 'TimeoutError') return new McpError(`MCP ${method} timed out after ${Math.round((options.timeoutMs || 0) / 1000)}s.`);
    return error;
  }

  /**
   * Holds a notification stream open until it ends or `signal` aborts. Modern servers get subscriptions/listen with
   * the filter; legacy servers offer an optional GET stream instead (405 means they do not).
   */
  private async stream(filter: Record<string, unknown>, onMessage: (m: RpcMessage) => void, signal: AbortSignal): Promise<void> {
    if (streams >= MAX_STREAMS) return;
    streams++;
    try {
      await this.open(filter, onMessage, signal);
    } finally {
      streams--;
    }
  }

  private async open(filter: Record<string, unknown>, onMessage: (m: RpcMessage) => void, signal: AbortSignal): Promise<void> {
    if (this.era === 'modern') {
      const id = ++this.nextId;
      const params = withMeta({ notifications: filter }, this.version);
      const headers = await this.headersFor('subscriptions/listen', params);
      const reply = await send(this.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id, method: 'subscriptions/listen', params }), signal });
      if (reply.status < 200 || reply.status >= 300) throw await this.failure(reply, 'subscriptions/listen');
      for await (const m of messagesOf(reply)) {
        if (m.id === id && !m.method) return;
        if (m.method) onMessage(m);
      }
      return;
    }
    const headers: Record<string, string> = { ...(await this.custom()), accept: 'text/event-stream', 'MCP-Protocol-Version': this.version };
    if (this.session) headers['mcp-session-id'] = this.session;
    const reply = await send(this.url, { method: 'GET', headers, signal });
    if (reply.status < 200 || reply.status >= 300) throw await this.failure(reply, 'GET stream');
    for await (const m of messagesOf(reply)) {
      if (m.method && m.id != null) this.answer(m);
      else if (m.method) onMessage(m);
    }
  }
}
