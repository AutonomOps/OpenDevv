/**
 * opendevv-graph/multi.ts
 *
 *   apiImpact      before changing a route handler: the route, its handler, the files that call the endpoint, and
 *                  what the handler reaches (code graph api_impact)
 *   toolMap        where MCP / RPC / agent tools are defined in the code (code graph tool_map)
 *   crossQuery     one question over every indexed repository, results labelled by repository
 *   crossLinks     imports in one repository of a package another indexed repository publishes
 *   collisions     change sets (pull requests, sessions) touching the same subsystems: merge-order risk (knowledge graph
 *                  `prs --conflicts`)
 */
import { isShared, type CodeGraph } from './indexer';
import { impact, query, routeMap } from './api';
import type { Knowledge } from './knowledge';
import { knowledgeOf } from './knowledge';

export function apiImpact(g: CodeGraph, route: string): { text: string; data: { route: string; handler: string; consumers: string[]; reach: string[] } } {
  const routes = routeMap(g).data.routes;
  const q = route.trim().toLowerCase();
  const r = routes.find((x) => x.name.toLowerCase() === q) || routes.find((x) => x.name.toLowerCase().includes(q)) || routes.find((x) => x.id.toLowerCase().includes(q));
  if (!r) return { text: `No route matches "${route}". Routes: ${routes.slice(0, 12).map((x) => x.name).join(', ') || 'none found'}`, data: { route: '', handler: '', consumers: [], reach: [] } };
  const handlerId = (g.out.get(r.id) || []).find((e) => e.type === 'HANDLES')?.to || '';
  const down = handlerId ? impact(g, { target: handlerId, direction: 'downstream', maxDepth: 3, maxChars: 2500 }) : null;
  const reach = down ? down.data.byDepth.flatMap((l) => l.ids) : [];
  const text = [
    `API impact for ${r.name}`,
    `  Handler:   ${r.handler || 'inline'}`,
    `  Consumers: ${r.consumers.length ? r.consumers.join(', ') : 'none found in this repository (external clients may exist)'}`,
    down ? down.text : 'The handler could not be resolved, so its reach is unknown.',
    'Change the response shape only with every consumer above updated in the same change.',
  ].join('\n');
  return { text, data: { route: r.name, handler: handlerId, consumers: r.consumers, reach } };
}

export interface ToolDef {
  name: string;
  file: string;
  line: number;
  kind: string;
}

/** MCP, RPC and agent tool definitions. Needs file texts (knowledge layer). */
export function toolMap(g: CodeGraph, k: Knowledge | null = knowledgeOf(g)): { tools: ToolDef[]; text: string } {
  const tools: ToolDef[] = [];
  if (!k) return { tools, text: 'Tool map needs the knowledge layer; it is built after indexing.' };
  const PATTERNS: [RegExp, string][] = [
    [/\b(?:server|mcp|app)\.(?:tool|registerTool|addTool)\s*\(\s*['"`]([\w.:-]+)['"`]/, 'MCP server tool'],
    [/@(?:mcp|server|app)\.tool\s*\(\s*(?:name\s*=\s*)?['"]?([\w.:-]*)/, 'MCP tool (Python)'],
    [/\bname\s*:\s*['"`]([a-z][\w.:-]{2,60})['"`][^\n]{0,600}?\b(?:input_schema|inputSchema|parameters)\b/, 'tool schema'],
    [/\b(?:procedure|router)\s*\(\s*['"`]([\w.:-]+)['"`]/, 'RPC procedure'],
    [/\b(?:ipcMain\.handle|ipcRenderer\.invoke)\s*\(\s*['"`]([\w.:-]+)['"`]/, 'IPC channel'],
  ];
  for (const [file, text] of k.texts) {
    if (!g.facts.has(file)) continue;
    const lines = text.split('\n');
    lines.forEach((ln, i) => {
      const joined = ln + (lines[i + 1] || '') + (lines[i + 2] || '');
      for (const [re, kind] of PATTERNS) {
        const m = (kind === 'tool schema' ? joined : ln).match(re);
        if (m && (m[1] || kind === 'MCP tool (Python)')) {
          const name = m[1] || (lines[i + 1] || '').match(/def\s+(\w+)/)?.[1] || '';
          if (name && !tools.some((t) => t.name === name && t.file === file)) tools.push({ name, file, line: i + 1, kind });
          break;
        }
      }
    });
  }
  const text = tools.length ? [`Tool map: ${tools.length} tool definitions`, ...tools.slice(0, 60).map((t) => `  ${t.name} · ${t.kind} · ${t.file}:${t.line}`)].join('\n') : 'No MCP, RPC or agent tool definitions found.';
  return { tools, text };
}

/** Ranked results for one question across repositories. */
export function crossQuery(graphs: CodeGraph[], q: string, limit = 12): { rows: { repo: string; id: string; name: string; at: string; score: number }[]; text: string } {
  // Recheck even a captured list after revocation or a project reconnect.
  graphs = graphs.filter(isShared);
  const rows: { repo: string; id: string; name: string; at: string; score: number }[] = [];
  for (const g of graphs) {
    const r = query(g, { query: q, limit, maxChars: 3000 });
    for (const s of r.data.symbols) rows.push({ repo: g.repoName, id: s.id, name: s.name, at: `${s.file}:${s.line}`, score: s.score });
  }
  rows.sort((a, b) => b.score - a.score);
  const top = rows.slice(0, limit * 2);
  return { rows: top, text: [`Across ${graphs.length} repositories: "${q}"`, ...top.map((r) => `  [${r.repo}] ${r.name} ${r.at} · ${r.score}`)].join('\n') };
}

/** Imports in one repository of a package another indexed repository publishes. */
export function crossLinks(graphs: CodeGraph[]): { from: string; file: string; to: string; pkg: string }[] {
  graphs = graphs.filter(isShared);
  const pub = new Map<string, string>();
  for (const g of graphs) for (const p of knowledgeOf(g)?.publishes || []) pub.set(p, g.repoName);
  const out: { from: string; file: string; to: string; pkg: string }[] = [];
  for (const g of graphs)
    for (const ff of g.facts.values())
      for (const im of ff.imports) {
        const root = im.spec.startsWith('@') ? im.spec.split('/').slice(0, 2).join('/') : im.spec.split('/')[0];
        const owner = pub.get(root);
        if (owner && owner !== g.repoName) out.push({ from: g.repoName, file: ff.path, to: owner, pkg: root });
      }
  return out;
}

export interface ChangeSet {
  id: string;
  label: string;
  files: string[];
}
export interface Collision {
  a: string;
  b: string;
  shared: string[];
  sharedFiles: string[];
  risk: 'high' | 'medium';
}

/** Change sets that touch the same subsystems (medium) or the same files (high). Advisory: a merge-order signal. */
export function collisions(g: CodeGraph, sets: ChangeSet[]): Collision[] {
  const commOf = (f: string): Set<string> => {
    const out = new Set<string>();
    for (const e of g.out.get(f) || []) {
      const n = g.nodes.get(e.to);
      if (e.type === 'DEFINES' && n && n.community != null) out.add(g.communities.find((c) => c.id === n.community)?.label || String(n.community));
    }
    return out;
  };
  const prof = sets.map((s) => ({ s, comms: new Set(s.files.flatMap((f) => [...commOf(f)])), files: new Set(s.files) }));
  const out: Collision[] = [];
  for (let i = 0; i < prof.length; i++)
    for (let j = i + 1; j < prof.length; j++) {
      const shared = [...prof[i].comms].filter((c) => prof[j].comms.has(c));
      const sharedFiles = [...prof[i].files].filter((f) => prof[j].files.has(f));
      if (shared.length || sharedFiles.length) out.push({ a: prof[i].s.label, b: prof[j].s.label, shared, sharedFiles, risk: sharedFiles.length ? 'high' : 'medium' });
    }
  return out.sort((x, y) => (x.risk === y.risk ? y.shared.length - x.shared.length : x.risk === 'high' ? -1 : 1));
}
