/**
 * OpenDevv-v0/engine/mcp.ts
 *
 * Minimal MCP client over Streamable HTTP: initialize, tools/list and tools/call with JSON-RPC 2.0.
 */
import { xfetch } from '../../workspaces/src/net';
import type { Tool } from '../../protocol/src/domain';

/** tools/list is remote JSON. A string like "false" must never bypass approval. */
export function isReadOnlyMcpTool(tool: Pick<Tool, 'annotations'>): boolean {
  const hints = tool.annotations;
  return hints?.readOnlyHint === true && (hints.destructiveHint === undefined || hints.destructiveHint === false);
}

export class McpClient {
  declare url: any;
  declare headers: Record<string, any>;
  declare session: any;
  declare id: number;
  declare serverInfo: any;
  declare tools: any;

  constructor({ url, headers = {} }: any) {
    this.url = url;
    this.headers = headers;
    this.session = null;
    this.id = 0;
  }
  async rpc(method?: any, params?: any, notify = false) {
    const body = { jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id: ++this.id }) };
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...this.headers,
    };
    if (this.session) (headers as any)['mcp-session-id'] = this.session;
    const r = await xfetch(this.url, { method: 'POST', redirect: 'error', headers, body: JSON.stringify(body) });
    const sid = r.headers.get && r.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    if (notify) return null;
    if (!r.ok) throw new Error(`MCP ${method} → HTTP ${r.status}`);
    const raw = await r.text();
    let msg = null;
    if (raw.trim().startsWith('{')) msg = JSON.parse(raw);
    else
      for (const line of raw.split('\n')) {
        if (line.startsWith('data:')) {
          try {
            const m = JSON.parse(line.slice(5));
            if (m.id === body.id) msg = m;
          } catch {}
        }
      }
    if (!msg) throw new Error(`MCP ${method}: empty response`);
    if (msg.error) throw new Error(`MCP ${method}: ${msg.error.message}`);
    return msg.result;
  }
  async connect() {
    const init = await this.rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'opendevv', version: '1.0.0' },
    });
    await this.rpc('notifications/initialized', null, true).catch(() => {});
    const list = await this.rpc('tools/list', {});
    this.serverInfo = init && init.serverInfo;
    this.tools = (list && list.tools) || [];
    return this.tools;
  }
  async call(name?: any, args?: any) {
    const r = await this.rpc('tools/call', { name, arguments: args || {} });
    const text = ((r && r.content) || []).map((c: any) => (c.type === 'text' ? c.text : `[${c.type}]`)).join('\n');
    if (r && r.isError) throw new Error(text || 'MCP tool error');
    return text || JSON.stringify(r);
  }
}
