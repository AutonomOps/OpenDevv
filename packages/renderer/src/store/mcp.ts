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
import type { McpOAuth } from '../../../harness/src/mcp/oauth';
import {
  clientNames,
  credentialHeaders,
  guardToolCalls,
  mcpOAuth,
  oauthHost,
  signInOAuth,
  forgetOAuth,
  sessionOnlySignIn,
  SESSION_ONLY,
  usesOAuth,
  withOAuth,
  type OAuthClient,
  type OAuthReply,
} from './mcpAuth';
import { uid } from './constants';

/** How often connected servers are checked. */
const HEALTH_MS = 5 * 60_000;
const healthTimers = new WeakMap<Store, ReturnType<typeof setTimeout>>();

/** The native bridge, including one paired after this page loaded. */
const nativeOf = (st: Store): any => st.native ?? (typeof window !== 'undefined' ? window.opendevvNative : null) ?? null;

/** A readable reason. A browser cannot tell CORS from an offline server, so it names both and the way around them. */
function describe(st: Store, error: any, m?: McpServerRecord): string {
  const message = String(error?.message || error);
  if (m && usesOAuth(m) && (error?.status === 401 || error?.status === 403)) {
    return oauthHost(nativeOf(st))
      ? 'The server refused this sign-in. Sign in again.'
      : 'This server signs in with OAuth, which needs the desktop app or the paired companion.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return nativeOf(st)
      ? 'Could not reach this server. Check its URL and that it is running.'
      : 'Could not reach this server from the browser. It may be offline, or it may not accept requests from this page (CORS). '
        + 'The desktop app and the paired local companion connect without this browser restriction.';
  }
  if (error?.status === 401 || error?.status === 403) return `The server refused these credentials (HTTP ${error.status}). Check the auth header.`;
  return message;
}

/** The OAuth token source of an added OAuth server, where the host can sign in; null otherwise. */
function authFor(st: Store, m: McpServerRecord): McpOAuth | null {
  const native = oauthHost(nativeOf(st));
  return native && m.url && usesOAuth(m) ? mcpOAuth(native, m.id, m.url, { exists: () => st.mcp.some((x: any) => x.id === m.id) }) : null;
}

function clientFor(st: Store, m: McpServerRecord, auth?: McpOAuth | null): McpClient {
  if (m.transport === 'stdio') {
    if (!m.stdio) throw new Error('This local server has no command. Remove it and add it again.');
    const { command, args, env, secrets } = m.stdio;
    return new McpClient({ stdio: { server: m.id, command, args, env, secrets }, native: nativeOf(st) });
  }
  if (m.hasHeader && !m.header) throw new Error('Missing credentials. Remove this server and add it again with its auth header.');
  // One header per line: a catalog server can send a read-only header after its token.
  const headers: Record<string, any> = credentialHeaders(m.header);
  if (auth) {
    // Each request asks for the current token, refreshed shortly before it expires.
    return new McpClient({ url: m.url, headers: async () => {
      const bearer = await auth.header();
      return bearer ? { ...headers, Authorization: bearer } : headers;
    } });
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

/**
 * After a switch changes: a server that is now off in the open workspace keeps no process or session open, and one
 * that is now on connects. Runs, prepareMcp and both pages read the same rule (isEnabledIn).
 */
function syncHere(st: Store, m: McpServerRecord) {
  const live = st.mcpLive[m.id];
  if (!isEnabledIn(m, st.ws?.id)) {
    if (!live) return;
    void live.client?.close?.().catch(() => {});
    delete st.mcpLive[m.id];
  } else if (!live || (live.status !== 'connected' && live.status !== 'connecting')) void st.connectMcp(m.id);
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
      const auth = authFor(this, m);
      // After a refresh or a step-up the connection is retried once, on a new client (see mcpAuth.ts).
      const open = async () => {
        void client?.close().catch(() => {});
        const next = clientFor(this, m, auth);
        client = next;
        return { next, tools: await next.connect() };
      };
      const opened = auth ? await withOAuth(auth, open) : await open();
      const tools = opened.tools;
      client = opened.next;
      if (auth) {
        // A tool call that needs a browser sign-in keeps its reply for the drawer's Sign in button.
        const guarded = client;
        guardToolCalls(guarded, auth, (reply: OAuthReply) => {
          if (this.mcpLive[id]?.client !== guarded) return;
          this.mcpLive[id].oauth = reply;
          this.changed();
        });
      }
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
      const error = describe(this, e, m);
      this.mcpLive[id] = { status: 'failed', error, attempt, oauth: (e as any)?.oauth };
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
    /** Workspace settings to start with. A server off in the open workspace is added without connecting. */
    enabledIn?: Record<string, boolean>;
    /** An id chosen earlier, such as the one an OAuth sign-in stored its tokens under. */
    id?: string;
  }): Promise<string | null> {
    const name = String(input?.name || '').trim();
    const url = String(input?.url || '').trim();
    const command = String(input?.stdio?.command || '').trim();
    if (!name || (!/^https?:\/\//.test(url) && !command)) {
      this.notify('Add a name and either an http(s) URL or a command');
      return null;
    }
    try {
      credentialHeaders(input.header);
    } catch (e: any) {
      this.notify(String(e?.message || e));
      return null;
    }
    const id = typeof input.id === 'string' && /^m_[\w-]{1,64}$/.test(input.id) && !this.mcp.some((x: any) => x.id === input.id) ? input.id : uid('m_');
    const m: McpServerRecord = command
      ? {
          id, name, enabled: input.enabled !== false, transport: 'stdio', slug: '',
          stdio: { command, args: [...(input.stdio?.args || [])], env: { ...(input.stdio?.env || {}) }, secrets: [...new Set(input.stdio?.secrets || [])] },
        }
      : { id, name, url, header: String(input.header || '').trim(), enabled: input.enabled !== false, transport: 'http', slug: '' };
    if (input.catalogId) m.catalogId = input.catalogId;
    if (typeof input.trustHints === 'boolean') m.trustHints = input.trustHints;
    if (input.workspaceId) setEnabledIn(m, input.workspaceId, true);
    for (const [ws, on] of Object.entries(input.enabledIn || {})) if (ws && typeof on === 'boolean') setEnabledIn(m, ws, on);
    const written: string[] = [];
    for (const [key, value] of Object.entries(input.secretValues || {})) {
      if (await this.setMcpSecret(m.id, key, value)) {
        written.push(key);
        continue;
      }
      // A server that was not added leaves no secret behind.
      const vault = nativeOf(this)?.opendevv?.secret;
      await Promise.all(written.map((name) => vault?.set(mcpSecretKey(m.id, name), '').catch(() => {})));
      return null;
    }
    this.mcp.push(m);
    assignSlugs(this.mcp);
    this.saveMcp();
    if (isEnabledIn(m, this.ws?.id)) this.connectMcp(m.id);
    this.changed();
    return m.id;
  },
  /**
   * Signs in to an OAuth server in the system browser, through the desktop app or the paired companion. `target` is
   * a new catalog server (its add input, which is added once the tokens are stored) or the id of an added server
   * (which reconnects). `client` is a client the user registered with the publisher, when the server needs one.
   * Returns the server id, or null when the sign-in did not finish.
   */
  async signInMcp(this: Store, target: string | ({ name: string; url: string } & Record<string, any>), client: OAuthClient = {}): Promise<string | null> {
    const native = oauthHost(nativeOf(this));
    if (!native) {
      this.notify('Signing in needs the desktop app or the paired companion.');
      return null;
    }
    const record = typeof target === 'string' ? this.mcp.find((x: any) => x.id === target) : null;
    if (typeof target === 'string' && !record?.url) return null;
    const server = record ? { id: record.id, url: record.url, name: record.name } : { id: uid('m_'), url: String((target as any).url || ''), name: String((target as any).name || '') };
    // A client registered with the publisher is kept in the vault by name, for the next sign-in.
    const names = clientNames(record ? record.catalogId : (target as any).catalogId);
    const vault = native.opendevv.secret;
    const kept = async (name?: string) => (record && name ? String((await vault.get(mcpSecretKey(record.id, name)).catch(() => '')) || '') : '');
    const registered = { clientId: client.clientId || (await kept(names.id)), clientSecret: client.clientSecret || (await kept(names.secret)) };
    try {
      const exists = record ? () => this.mcp.some((x: any) => x.id === record.id) : undefined;
      await signInOAuth(native, server, registered, record ? this.mcpLive[record.id]?.oauth : null, exists);
      if (sessionOnlySignIn(native)) this.notify(`Signed in to ${server.name}. ${SESSION_ONLY}`);
    } catch (e: any) {
      this.notify('The sign-in did not finish: ' + String(e?.message || e));
      return null;
    }
    if (record) {
      if (isEnabledIn(record, this.ws?.id)) await this.connectMcp(record.id);
      return record.id;
    }
    const secretValues: Record<string, string> = {};
    if (names.id && registered.clientId) secretValues[names.id] = registered.clientId;
    if (names.secret && registered.clientSecret) secretValues[names.secret] = registered.clientSecret;
    const id = await this.addMcpServer({ ...(target as any), id: server.id, secretValues } as any);
    // Tokens for a server that was not added would never be used or removed.
    if (!id) void mcpOAuth(native, server.id, server.url).signOut().catch(() => {});
    return id;
  },
  /**
   * Stores one secret of a server in the host vault: a local server's variable, which only the host reads, or the
   * OAuth client a user registered with the publisher, which only the sign-in reads.
   */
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
  /**
   * The classic page's Enable and Disable. It turns the server off or on in the open workspace and makes that the
   * server's switch, so the switch, the open workspace and runs agree. Other workspaces keep their own setting.
   */
  toggleMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    const ws = this.ws?.id;
    m.enabled = !isEnabledIn(m, ws);
    if (ws) setEnabledIn(m, ws, null);
    this.saveMcp();
    syncHere(this, m);
    this.changed();
  },
  /** Turns a server on or off for one workspace; null returns that workspace to the server's own switch. */
  setMcpEnabledIn(this: Store, id: string, workspaceId: string, on: boolean | null) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m || !workspaceId) return;
    const before = isEnabledIn(m, this.ws?.id);
    setEnabledIn(m, workspaceId, on);
    this.saveMcp();
    if (isEnabledIn(m, this.ws?.id) !== before) syncHere(this, m);
    this.changed();
  },
  /**
   * The server's switch for workspaces without their own setting (the MCP page's "On in other workspaces"). A
   * connection in the open workspace is left alone unless its result changes.
   */
  setMcpDefault(this: Store, id: string, on: boolean) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    const before = isEnabledIn(m, this.ws?.id);
    m.enabled = !!on;
    this.saveMcp();
    if (isEnabledIn(m, this.ws?.id) !== before) syncHere(this, m);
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
    const client = clientNames(m?.catalogId);
    for (const name of [...(m?.stdio?.secrets || []), client.id, client.secret]) {
      if (name) void vault?.set(mcpSecretKey(id, name), '').catch(() => {});
    }
    // OAuth tokens and the registration go with the server, whether or not it still signs in with OAuth.
    void forgetOAuth(nativeOf(this), id);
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
