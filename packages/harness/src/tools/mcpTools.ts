/**
 * OpenDevv-v0/engine/tools/mcpTools.ts
 *
 * The tools of the run's MCP servers. A read-only hint counts only while the server's hints are trusted; a tool the
 * user trusted in this workspace runs without asking, every other tool asks on each call. Read access offers only the
 * read-only ones. Results and tool errors come back marked as the server's text (mcp.ts wrapUntrusted).
 */
import type { Engine } from '../Engine';
import { isReadOnlyMcpTool, wrapUntrusted, type McpClient } from '../mcp';
import { defineTool, type ToolSpec } from '../registry';

export function mcpTools(self: Engine, access: string): ToolSpec[] {
  const out: ToolSpec[] = [];
  for (const srv of self.mcp) {
    // Run servers come from records.runServers: stable names, per-workspace trust and whether hints count.
    const names = srv.names as Map<string, string> | undefined;
    const trusted = srv.trusted as ((tool: string) => boolean) | undefined;
    for (const t of srv.tools || []) {
      // A read-only hint counts only while the server's hints are trusted. A tool the user trusted in this
      // workspace runs without asking; every other tool asks on each call.
      const ro = isReadOnlyMcpTool(t) && srv.trustHints !== false;
      const skipGate = ro || !!trusted?.(t.name);
      if (access !== 'write' && !ro) continue;
      out.push(defineTool({
        name: names?.get(t.name) || `mcp__${srv.slug}__${t.name}`.slice(0, 64),
        kind: 'mcp',
        readOnly: ro,
        description: `[MCP · ${srv.name}] ${t.description || t.name}`.slice(0, 1000),
        input_schema: t.inputSchema || { type: 'object', properties: {} },
        run: async (input?: any, agent?: any) => {
          if (!skipGate)
            await self.gate(agent, {
              tool: 'mcp',
              label: `${srv.name} · ${t.name}`,
              command: JSON.stringify(input).slice(0, 400),
            });
          self.checkAbort();
          try {
            // The server's images go beside its text (mcp/client.ts toolReply); the model client sends what it can.
            const reply = await (srv.client as McpClient).reply(t.name, input, { signal: self.signal });
            return {
              output: wrapUntrusted(srv.name, t.name, reply.text),
              images: reply.images,
              meta: { server: srv.name, tool: t.name },
            };
          } catch (e) {
            // A tool error carries the server's own text, so the model sees it marked the same way.
            if (!e?.toolError) throw e;
            throw Object.assign(new Error(wrapUntrusted(srv.name, t.name, e.message)), {
              toolError: true,
              meta: { server: srv.name, tool: t.name },
            });
          }
        },
      }));
    }
  }
  return out;
}
