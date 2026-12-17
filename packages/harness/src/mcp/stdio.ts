/**
 * OpenDevv/harness/mcp/stdio.ts
 *
 * stdio transport for local MCP servers. The renderer cannot spawn processes, so the native host starts the server
 * (after the operator approves the exact command) and relays newline-delimited JSON-RPC: `send` writes one message and
 * a long-poll `read` returns the lines the server wrote since the last read. One pump per server reads continuously
 * while it runs, matching replies to requests and routing notifications.
 */
import {
  METHOD_NOT_FOUND,
  META_SUBSCRIPTION_ID,
  MCP_PROTOCOL_VERSION,
  McpError,
  completeResult,
  parseMessages,
  rpcFailure,
  withMeta,
  type Era,
  type McpRequestOptions,
  type McpTransport,
  type RequestId,
  type RpcMessage,
} from './protocol';

/** What the host needs to start a server. Secrets are named, never sent: the host reads them from its vault. */
export interface StdioLaunch {
  /** The server record id. It scopes the vault keys the host may read for this server. */
  server: string;
  /** A bare executable name resolved on the host's search path (npx, uvx, docker, …) or an absolute path. */
  command: string;
  args?: string[];
  /** Plain environment values. */
  env?: Record<string, string>;
  /** Environment variable names whose values the host reads from the vault (see `mcpSecretKey`). */
  secrets?: string[];
  /** An opened project folder grant to use as the working directory; the home folder otherwise. */
  root?: string;
}

export interface StdioExit {
  code: number | null;
  signal: string | null;
  error?: string;
  /** The last few kilobytes the server wrote to stderr, for diagnosis. */
  stderr: string;
}

export interface StdioRead {
  lines: string[];
  exit: StdioExit | null;
}

/** The host's MCP process methods, as exposed on the native bridge (`window.opendevvNative.mcp`). */
export interface StdioHost {
  start(spec: StdioLaunch): Promise<{ id: string; executable: string }>;
  send(id: string, message: string): Promise<true>;
  read(id: string, waitMs?: number): Promise<StdioRead>;
  stop(id: string): Promise<boolean>;
}

/** The vault key that holds one secret of one server. The host derives the same key (runtime/host/mcp.mjs). */
export const mcpSecretKey = (server: string, name: string) => `opendevv.mcp.${server}.${name}`;

/** The stdio methods of a native bridge, when this build of the desktop app or companion provides them. */
export function stdioHost(native: unknown): StdioHost | null {
  const host = (native as { mcp?: Partial<StdioHost> } | null | undefined)?.mcp;
  return host && typeof host.start === 'function' && typeof host.read === 'function' ? (host as StdioHost) : null;
}

/** How long one long-poll read waits for output before the pump asks again. */
const READ_WAIT_MS = 20_000;

function exitMessage(exit: StdioExit): string {
  const tail = exit.stderr.trim().split('\n').slice(-3).join(' · ').slice(0, 400);
  const how = exit.error || `The MCP server ${exit.signal ? `was stopped by ${exit.signal}` : `exited with code ${exit.code}`}.`;
  return `${how}${tail ? ` ${tail}` : ''}`;
}

interface Pending {
  resolve(message: RpcMessage): void;
  reject(error: unknown): void;
}

export class StdioTransport implements McpTransport {
  readonly kind = 'stdio' as const;
  era: Era = 'modern';
  version = MCP_PROTOCOL_VERSION;
  onNotification?: (message: RpcMessage) => void;
  /** Set when the process exits, so the client can show why. */
  exit: StdioExit | null = null;
  executable = '';
  private process: string | null = null;
  private starting: Promise<string> | null = null;
  private nextId = 0;
  private pending = new Map<RequestId, Pending>();
  private listeners = new Map<RequestId, (message: RpcMessage) => void>();

  constructor(private readonly host: StdioHost, readonly launch: StdioLaunch) {}

  /** False before the first request and after the process exits; the next request starts it again. */
  get running(): boolean {
    return !!this.process;
  }

  /** Starts the process once; concurrent callers share the same start. */
  private start(): Promise<string> {
    if (this.process) return Promise.resolve(this.process);
    if (!this.starting) {
      this.exit = null;
      this.starting = this.host.start(this.launch).then(({ id, executable }) => {
        this.process = id;
        this.executable = executable;
        void this.pump(id);
        return id;
      }).finally(() => {
        this.starting = null;
      });
    }
    return this.starting;
  }

  /** Reads until the process exits or this transport closes. Replies settle requests; requests are answered. */
  private async pump(id: string) {
    while (this.process === id) {
      let batch: StdioRead;
      try {
        batch = await this.host.read(id, READ_WAIT_MS);
      } catch (error) {
        if (this.process === id) this.stopped(new McpError(`MCP server connection lost: ${String((error as Error)?.message || error)}`));
        return;
      }
      for (const line of batch.lines) for (const message of parseMessages(line)) this.dispatch(message);
      if (batch.exit) {
        this.exit = batch.exit;
        if (this.process === id) this.stopped(new McpError(exitMessage(batch.exit)));
        return;
      }
    }
  }

  private stopped(error: McpError) {
    this.process = null;
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  private dispatch(message: RpcMessage) {
    if (message.method && message.id != null) {
      // Legacy servers may ping. Modern servers must not send requests at all.
      const reply: RpcMessage = message.method === 'ping'
        ? { jsonrpc: '2.0', id: message.id, result: {} }
        : { jsonrpc: '2.0', id: message.id, error: { code: METHOD_NOT_FOUND, message: 'This client does not support ' + message.method } };
      void this.write(reply).catch(() => {});
      return;
    }
    if (message.method) {
      const subscription = message.params?._meta?.[META_SUBSCRIPTION_ID];
      const listener = subscription != null ? this.listeners.get(subscription) : undefined;
      if (listener) listener(message);
      else this.onNotification?.(message);
      return;
    }
    if (message.id == null) return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    entry.resolve(message);
  }

  private async write(message: RpcMessage) {
    const id = await this.start();
    await this.host.send(id, JSON.stringify(message));
  }

  /** Sends a request and waits for its reply, sending notifications/cancelled if the caller gives up first. */
  private async call(method: string, params: Record<string, any>, options: McpRequestOptions = {}): Promise<RpcMessage> {
    const id = ++this.nextId;
    const reply = new Promise<RpcMessage>((resolve, reject) => this.pending.set(id, { resolve, reject }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const signal = options.signal;
    const giveUp = (error: unknown) => {
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      entry.reject(error);
      if (this.process) void this.write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id, reason: 'Cancelled by the client' } }).catch(() => {});
    };
    const onAbort = () => giveUp(signal?.reason ?? new McpError(`MCP ${method} was cancelled.`));
    try {
      signal?.throwIfAborted();
      signal?.addEventListener('abort', onAbort, { once: true });
      if (options.timeoutMs) timer = setTimeout(() => giveUp(new McpError(`MCP ${method} timed out after ${Math.round(options.timeoutMs! / 1000)}s.`)), options.timeoutMs);
      await this.write({ jsonrpc: '2.0', id, method, params });
      return await reply;
    } catch (error) {
      this.pending.delete(id);
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async request(method: string, params?: Record<string, any>, options: McpRequestOptions = {}): Promise<any> {
    const modern = this.era === 'modern';
    const message = await this.call(method, modern ? withMeta(params, this.version) : params || {}, options);
    if (message.error) throw rpcFailure(method, message.error);
    return modern ? completeResult(method, message.result) : message.result ?? {};
  }

  async notify(method: string, params?: Record<string, any>): Promise<void> {
    await this.write({ jsonrpc: '2.0', method, ...(params ? { params } : {}) });
  }

  /**
   * Modern servers deliver change notifications only on a subscriptions/listen request, tagged with its id; legacy
   * servers send them at any time, so the listener simply stays registered until the signal aborts.
   */
  async listen(filter: Record<string, unknown>, onMessage: (m: RpcMessage) => void, signal: AbortSignal): Promise<void> {
    if (this.era === 'legacy') {
      const previous = this.onNotification;
      this.onNotification = (m) => {
        previous?.(m);
        onMessage(m);
      };
      await new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
      this.onNotification = previous;
      return;
    }
    const id = this.nextId + 1;
    this.listeners.set(id, onMessage);
    try {
      await this.call('subscriptions/listen', withMeta({ notifications: filter }, this.version), { signal });
    } finally {
      this.listeners.delete(id);
    }
  }

  reset() {}

  /** Closes stdin, then lets the host terminate the process if it does not exit. */
  async close(): Promise<void> {
    const id = this.process ?? (this.starting ? await this.starting.catch(() => null) : null);
    this.process = null;
    this.stopped(new McpError('MCP server stopped.'));
    if (id) await this.host.stop(id).catch(() => false);
  }
}
