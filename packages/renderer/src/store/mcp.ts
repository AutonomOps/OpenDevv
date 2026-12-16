/**
 * OpenDevv-v0/store/mcp.ts
 *
 * MCP servers: connect, add, toggle and remove; the list persists between sessions.
 */
import type { Store } from './Store';
import { McpClient } from '../../../harness/src/mcp';
import { uid } from './constants';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const mcpMethods = {
  /* ------------------------------------------------------------ MCP */
  async connectMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    this.mcpLive[id] = { status: 'connecting' };
    this.changed();
    try {
      if (m.hasHeader && !m.header) throw new Error('Missing credentials. Remove this server and add it again with its auth header.');
      const headers: Record<string, any> = {};
      if (m.header) {
        const i = m.header.indexOf(':');
        if (i > 0 && !/^bearer/i.test(m.header)) headers[m.header.slice(0, i).trim()] = m.header.slice(i + 1).trim();
        else headers.Authorization = m.header.trim();
      }
      const client = new McpClient({ url: m.url, headers });
      const tools = await client.connect();
      this.mcpLive[id] = { status: 'connected', tools, client, server: client.serverInfo };
    } catch (e) {
      const msg = String(e.message || e);
      this.mcpLive[id] = {
        status: 'failed',
        error: /failed to fetch|networkerror|load failed/i.test(msg)
          ? 'Could not reach this server. Check its URL and CORS settings. For desktop access, use HTTPS or a loopback address.'
          : msg,
      };
    }
    this.changed();
  },
  addMcp(this: Store, preset?: any) {
    const f = preset || this.mcpForm;
    if (!f.name || !/^https?:\/\//.test(f.url || '')) {
      this.notify('Add a name and an http(s) URL');
      return;
    }
    const m = { id: uid('m_'), name: f.name.trim(), url: f.url.trim(), header: (f.header || '').trim(), enabled: true };
    this.mcp.push(m);
    this.saveMcp();
    this.mcpForm = { name: '', url: '', header: '' };
    this.connectMcp(m.id);
    this.changed();
  },
  toggleMcp(this: Store, id?: any) {
    const m = this.mcp.find((x: any) => x.id === id);
    if (!m) return;
    m.enabled = !m.enabled;
    this.saveMcp();
    if (m.enabled && (!this.mcpLive[id] || this.mcpLive[id].status !== 'connected')) this.connectMcp(id);
    this.changed();
  },
  removeMcp(this: Store, id?: any) {
    this.mcp = this.mcp.filter((x: any) => x.id !== id);
    delete this.mcpLive[id];
    this.saveMcp();
    this.changed();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type McpMethods = typeof mcpMethods;
