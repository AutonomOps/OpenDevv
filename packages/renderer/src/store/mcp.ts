/**
 * OpenDevv-v0/store/mcp.ts
 *
 * MCP servers: connect, add, toggle and remove; the list persists between sessions. Remote servers use Streamable
 * HTTP; local servers run over stdio through the desktop host or the paired companion. Each record can be switched
 * per workspace and each tool trusted per workspace, and connected servers get a periodic health check.
 */
import type { Store } from './Store';
import { McpClient } from '../../../harness/src/mcp';
import {
  assignSlugs,
  isEnabledIn,
  patchHealth,
  setEnabledIn,
  setToolTrust,
  type McpServerRecord,
  type McpStdioCommand,
  type ToolTrust,
} from '../../../harness/src/mcp/records';
import { mcpSecretKey } from '../../../harness/src/mcp/stdio';
import { uid } from './constants';

/** How often connected servers are checked. */
const HEALTH_MS = 5 * 60_000;
const healthTimers = new WeakMap<Store, ReturnType<typeof setTimeout>>();

/** The native bridge, including one paired after this page loaded. */
const nativeOf = (st: Store): any => st.native ?? (typeof window !== 'undefined' ? window.opendevvNative : null) ?? null;

/** A readable reason. A browser cannot tell CORS from an offline server, so it names both and the way around them. */
function describe(st: Store, error: any): string {
  const message = String(error?.message || error);
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return nativeOf(st)
      ? 'Could not reach this server. Check its URL and that it is running.'
      : 'Could not reach this server from the browser. It may be offline, or it may not accept requests from this page (CORS). '
        + 'The desktop app and the paired local companion connect without this browser restriction.';
  }
  if (error?.status === 401 || error?.status === 403) return `The server refused these credentials (HTTP ${error.status}). Check the auth header.`;
  return message;
}

function clientFor(st: Store, m: McpServerRecord): McpClient {
  if (m.transport === 'stdio') {
    if (!m.stdio) throw new Error('This local server has no command. Remove it and add it again.');
    const { command, args, env, secrets } = m.stdio;
    return new McpClient({ stdio: { server: m.id, command, args, env, secrets }, native: nativeOf(st) });
  }
  if (m.hasHeader && !m.header) throw new Error('Missing credentials. Remove this server and add it again with its auth header.');
  const headers: Record<string, any> = {};
  // One header per line: a catalog server can send a read-only header after its token.
  for (const line of String(m.header || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf(':');
    if (i > 0 && !/^\s*bearer/i.test(line)) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    else headers.Authorization = line.trim();
  }
  return new McpClient({ url: m.url, headers });
}

/** Re-checks connected servers every few minutes. The timer never keeps a test process or a closed page alive. */
function scheduleHealth(st: Store) {
  if (healthTimers.has(st) || st.disposed) return;
  const timer = setTimeout(() => {
    healthTimers.delete(st);
    if (st.disposed) return;
    const live = st.mcp.filter((m: any) => st.mcpLive[m.id]?.status === 'connected');
    if (live.length) void Promise.all(live.map((m: any) => st.checkMcp(m.id))).finally(() => scheduleHealth(st));
  }, HEALTH_MS);
  (timer as any).unref?.();
  healthTimers.set(st, timer);
}

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const mcpMethods = {
  /* ------------------------------------------------------------ MCP */
  async connectMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    const previous = this.mcpLive[id]?.client;
    const attempt = Symbol();
    this.mcpLive[id] = { status: 'connecting', attempt };
    this.changed();
    void previous?.close?.().catch(() => {});
    let client: McpClient | undefined;
    try {
      client = clientFor(this, m);
      const tools = await client.connect();
      if (this.mcpLive[id]?.attempt !== attempt) {
        void client.close().catch(() => {});
        return;
      }
      const live = client;
      live.onToolsChanged = (next) => {
        if (this.mcpLive[id]?.client !== live) return;
        this.mcpLive[id].tools = next;
        this.changed();
      };
      this.mcpLive[id] = { status: 'connected', tools, client, server: client.serverInfo, protocol: client.protocolVersion, attempt };
      m.lastError = '';
      m.lastConnectedAt = client.lastConnectedAt;
      scheduleHealth(this);
    } catch (e) {
      void client?.close().catch(() => {});
      if (this.mcpLive[id]?.attempt !== attempt) return;
      const error = describe(this, e);
      this.mcpLive[id] = { status: 'failed', error, attempt };
      m.lastError = error;
    }
    this.saveMcpHealth(id);
    this.changed();
  },
  addMcp(this: Store, preset?: any) {
    const f = preset || this.mcpForm;
    if (!f.name || !/^https?:\/\//.test(f.url || '')) {
      this.notify('Add a name and an http(s) URL');
      return;
    }
    const m = { id: uid('m_'), name: f.name.trim(), url: f.url.trim(), header: (f.header || '').trim(), enabled: true, transport: 'http', slug: '' };
    this.mcp.push(m);
    assignSlugs(this.mcp);
    this.saveMcp();
    this.mcpForm = { name: '', url: '', header: '' };
    this.connectMcp(m.id);
    this.changed();
  },
  /**
   * Adds a remote (url) or local (stdio) server and connects it. Secret values are written to the host vault under
   * this server's id and never stored in the record. Returns the new id, or null when the input is not usable.
   */
  async addMcpServer(this: Store, input: {
    name: string; url?: string; header?: string; stdio?: Partial<McpStdioCommand>; secretValues?: Record<string, string>;
    catalogId?: string; trustHints?: boolean; enabled?: boolean; workspaceId?: string;
  }): Promise<string | null> {
    const name = String(input?.name || '').trim();
    const url = String(input?.url || '').trim();
    const command = String(input?.stdio?.command || '').trim();
    if (!name || (!/^https?:\/\//.test(url) && !command)) {
      this.notify('Add a name and either an http(s) URL or a command');
      return null;
    }
    const m: McpServerRecord = command
      ? {
          id: uid('m_'), name, enabled: input.enabled !== false, transport: 'stdio', slug: '',
          stdio: { command, args: [...(input.stdio?.args || [])], env: { ...(input.stdio?.env || {}) }, secrets: [...new Set(input.stdio?.secrets || [])] },
        }
      : { id: uid('m_'), name, url, header: String(input.header || '').trim(), enabled: input.enabled !== false, transport: 'http', slug: '' };
    if (input.catalogId) m.catalogId = input.catalogId;
    if (typeof input.trustHints === 'boolean') m.trustHints = input.trustHints;
    if (input.workspaceId) setEnabledIn(m, input.workspaceId, true);
    for (const [key, value] of Object.entries(input.secretValues || {})) {
      if (!(await this.setMcpSecret(m.id, key, value))) return null;
    }
    this.mcp.push(m);
    assignSlugs(this.mcp);
    this.saveMcp();
    if (isEnabledIn(m, this.ws?.id)) this.connectMcp(m.id);
    this.changed();
    return m.id;
  },
  /** Stores one secret of a local server in the host vault. The renderer never reads it back. */
  async setMcpSecret(this: Store, id: string, name: string, value: string): Promise<boolean> {
    const vault = nativeOf(this)?.opendevv?.secret;
    if (!vault) {
      this.notify('Saving a secret for a local server needs the desktop app or the paired local companion.');
      return false;
    }
    try {
      await vault.set(mcpSecretKey(id, name), String(value || ''));
      return true;
    } catch {
      this.notify('Could not save this secret. Check the vault.');
      return false;
    }
  },
  toggleMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    m.enabled = !m.enabled;
    this.saveMcp();
    if (!m.enabled) {
      // A disabled server keeps no process or session open.
      void this.mcpLive[id]?.client?.close?.().catch(() => {});
      delete this.mcpLive[id];
    }
    if (m.enabled && (!this.mcpLive[id] || this.mcpLive[id].status !== 'connected')) this.connectMcp(id);
    this.changed();
  },
  /** Turns a server on or off for one workspace; null returns that workspace to the server's own switch. */
  setMcpEnabledIn(this: Store, id: string, workspaceId: string, on: boolean | null) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m || !workspaceId) return;
    setEnabledIn(m, workspaceId, on);
    this.saveMcp();
    if (isEnabledIn(m, workspaceId) && workspaceId === this.ws?.id && this.mcpLive[id]?.status !== 'connected') this.connectMcp(id);
    this.changed();
  },
  /** "trust" lets this tool run without asking in this workspace; "ask" (the default) prompts before each call. */
  setMcpToolTrust(this: Store, id: string, workspaceId: string, tool: string, level: ToolTrust) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m || !workspaceId || !tool) return;
    setToolTrust(m, workspaceId, tool, level === 'trust' ? 'trust' : 'ask');
    this.saveMcp();
    this.changed();
  },
  removeMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    void this.mcpLive[id]?.client?.close?.().catch(() => {});
    // Slugs depend on the whole list: a server that no longer shares its name loses its suffix, as after a reload.
    this.mcp = assignSlugs(this.mcp.filter((x: any) => x.id !== id));
    delete this.mcpLive[id];
    this.saveMcp();
    const vault = nativeOf(this)?.opendevv?.secret;
    for (const name of m?.stdio?.secrets || []) void vault?.set(mcpSecretKey(id, name), '').catch(() => {});
    this.changed();
  },
  /** Health check: ping (or server/discover on modern servers). A failure reconnects once before showing an error. */
  async checkMcp(this: Store, id: string): Promise<boolean> {
    const m = this.mcp.find((x: any) => x.id === id);
    const live = this.mcpLive[id];
    if (!m || live?.status !== 'connected') return false;
    try {
      await live.client.health();
      m.lastError = '';
      m.lastConnectedAt = live.client.lastConnectedAt;
      this.saveMcpHealth(id);
      this.changed();
      return true;
    } catch {
      if (this.mcpLive[id] !== live) return false;
      await this.connectMcp(id);
      return this.mcpLive[id]?.status === 'connected';
    }
  },
  /**
   * Connects servers switched on for this workspace that were never connected (a server off by default but on here).
   * It does not wait: a run that starts meanwhile goes without them, and the next one has them.
   */
  prepareMcp(this: Store, workspaceId?: string | null): void {
    for (const m of this.mcp || []) if (isEnabledIn(m, workspaceId) && !this.mcpLive?.[m.id]) void this.connectMcp(m.id);
  },
  /** Writes only the health fields of one stored record. Credentials and the classic list are not touched. */
  saveMcpHealth(this: Store, id: string) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    try {
      patchHealth(localStorage, id, { lastError: m.lastError, lastConnectedAt: m.lastConnectedAt });
    } catch { /* Storage may be full or blocked; health is informational. */ }
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type McpMethods = typeof mcpMethods;
