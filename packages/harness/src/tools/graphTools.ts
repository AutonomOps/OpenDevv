/**
 * OpenDevv-v0/engine/tools/graphTools.ts
 *
 * OpenDevv-Graph tools (Settings → OpenDevv-Graph → Give agents graph tools), once the repository is indexed: the
 * read-only graph queries, graph_rename for write access, and the graph's answer added to plain-text searches.
 */
import type { Engine } from '../Engine';
import { graphAgentTools, graphConfig, graphFor, graphSearchHint } from '../../../graph/src';
import { applyRename, planRename, renameText } from '../../../graph/src/refactor';
import { knowledgeOf } from '../../../graph/src/knowledge';
import { defineTool, type ToolRegistry } from '../registry';

/** Adds the graph tools to `reg` when the workspace's graph is ready. */
export function addGraphTools(reg: ToolRegistry, self: Engine, access: string, { qa, guard }: { qa: boolean; guard: (path: string) => void }) {
  const ws = self.ws;
  const graph = graphConfig.enabled && graphConfig.tools ? graphFor(ws) : null;
  if (!graph || graph.status !== 'ready') return;
  reg.add(...graphAgentTools(graph).map((t) => ({ ...t, readOnly: true, kind: 'graph' as const })));
  // graph_rename: plan by default; apply sends every file through the usual approval first, then writes them all
  if (access === 'write' && !qa)
    reg.add(defineTool({
      name: 'graph_rename',
      kind: 'graph',
      description:
        'Rename a function, class, method or component everywhere OpenDevv-Graph sees it: the definition, calls, renders, heritage and imports, plus whole-word references in files that import it. Without apply it returns the plan (every edit as file:line). With apply: true every touched file goes through the usual approval, then all are written and the graph is refreshed. Strings and comments are never changed; refuses names that already exist.',
      input_schema: { type: 'object', properties: { symbol: { type: 'string' }, new_name: { type: 'string' }, apply: { type: 'boolean' } }, required: ['symbol', 'new_name'] },
      run: async (input: any, agent?: any) => {
        const { symbol, new_name } = input;
        const apply = Object.hasOwn(input, 'apply') ? input.apply : false;
        if (typeof apply !== 'boolean') throw new Error('graph_rename: apply must be a boolean.');
        const plan = await planRename(graph, (p) => ws.read(p), String(symbol || ''), String(new_name || ''), { texts: knowledgeOf(graph)?.texts });
        if (!apply || !plan.ok) return { output: renameText(plan) + (plan.ok ? '\nCall graph_rename again with apply: true to write it.' : '') };
        // approvals first (nothing is written if one is refused), file by file with the exact new text
        for (const f of plan.files) {
          guard(f);
          const before = await ws.read(f);
          const ls = before.split('\n');
          for (const e of plan.edits) if (e.file === f && ls[e.line - 1] === e.before) ls[e.line - 1] = e.after;
          await self.gate(agent, { tool: 'graph_rename', path: f, before, after: ls.join('\n') });
        }
        const r = await applyRename(plan, { read: (p) => ws.read(p), write: (p, t) => ws.write(p, t) }, self.signal);
        self.checkAbort();
        if (r.status === 'applied') await graph.refresh(ws, r.written).catch(() => {});
        return { output: renameText(plan, r) };
      },
    }));
  // code graph hook: plain-text searches also get the graph's answer for the same words. search answers
  // { output, meta }: the hint joins the output, and the meta stays as the tool reported it.
  reg.wrap('search', (plain) => async (a: any, agent?: any, call?: any) => {
    const hint = graphSearchHint(graph, String((a && a.pattern) || ''));
    const result = await plain(a, agent, call);
    return typeof result === 'string' ? result + hint : { ...result, output: result.output + hint };
  });
}
