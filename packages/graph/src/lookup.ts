/**
 * opendevv-graph/lookup.ts
 *
 * How the harness uses OpenDevv-Graph:
 *   graphLookup        before the agents start: ranks the files and symbols relevant to the prompt (files named in
 *                      the prompt seed the ranking), adds their flows and blast radius, picks the nodes to light up
 *                      in the overlay and writes the "OpenDevv-Graph context" section every agent receives
 *   graphAgentTools    graph_query / graph_context / graph_impact / graph_trace for the agents' tool belt; each call
 *                      lights the nodes it returns
 *   graphImpactCheck   after a build round: detect_changes on the workspace's changes, for the evaluator
 */
import type { CodeGraph } from './indexer';
import { context, detectChanges, impact, query, trace, type ChangeInput, type ImpactData, type RankedSymbol } from './api';
import { clip } from './scan';
import { explain, proofPath } from './provenance';
import { where } from './analysis';
import { affected } from './knowledge';
import { gql } from './gql';
import { knowledgeOf } from './knowledge';
import { dataFlow, dataFlowText, traceVariable } from './dataflow';
import { contractBreaks, contractsOf, loadRegistry, registryText, repoKey } from './contracts';

export interface LookupResult {
  prompt: string;
  terms: string[];
  at: number;
  ms: number;
  repo: string;
  version: number;
  symbols: RankedSymbol[];
  files: { path: string; score: number; why: string }[];
  processes: { name: string; steps: string[] }[];
  impact: { target: string; name: string; risk: string; affected: number; files: number; flows: number }[];
  /** Nodes to light, in the order they should appear (best first). */
  lit: string[];
  context: string;
  named: string[];
}

/** Files the prompt names explicitly: full or partial paths, base names, or the words of a file name ("TestPilot AI"). */
export function namedFiles(g: CodeGraph, prompt: string): string[] {
  const p = prompt.toLowerCase();
  const out: string[] = [];
  for (const f of g.files) {
    const path = f.path.toLowerCase();
    const base = path.split('/').pop() as string;
    const stem = base.replace(/(\.dc)?\.[a-z0-9]+$/, '');
    if (p.includes(path) || (base.length > 5 && p.includes(base)) || (stem.length > 6 && p.includes(stem))) out.push(f.path);
  }
  return out.slice(0, 12);
}

export function graphLookup(g: CodeGraph, prompt: string, o: { keywords?: string[]; maxContext?: number } = {}): LookupResult {
  const t0 = performance.now();
  const named = namedFiles(g, prompt);
  // a named page often has its logic elsewhere: seed the files it imports or that share its stem
  const seeds = new Set(named);
  for (const f of named) {
    for (const e of g.outgoing(f, ['IMPORTS'])) seeds.add(e.to);
    const stem = (f.split('/').pop() || '').replace(/^extras - /i, '').replace(/(\.dc)?\.[a-z]+$/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (stem.length > 4) for (const x of g.files) if (x.path.toLowerCase().replace(/[^a-z0-9/]/g, '').includes('/' + stem.replace(/ai$/, '') + '/')) seeds.add(x.path);
  }
  const q = query(g, { query: [prompt, ...(o.keywords || [])].join(' '), limit: 12, seedFiles: [...seeds].slice(0, 20), maxChars: 4000 });
  const symbols = q.data.symbols.slice(0, 12);
  // files the request names come first, whatever their score
  const files = [...named.map((p) => ({ path: p, score: 9, why: 'named in the request' })), ...q.data.files.filter((f) => !named.includes(f.path))].slice(0, 10);
  const processes = q.data.processes.slice(0, 4).map((p) => ({ name: p.name, steps: p.steps }));
  const impacts: LookupResult['impact'] = [];
  for (const s of symbols.filter((x) => x.kind !== 'Interface').slice(0, 3)) {
    const r = impact(g, { target: s.id, startIds: [s.id], maxDepth: 2 });
    impacts.push({ target: s.id, name: s.name, risk: r.data.risk, affected: r.data.byDepth.reduce((n, b) => n + b.ids.length, 0), files: r.data.files.length, flows: r.data.processes.length });
  }
  // light: best files and symbols first, then flow steps and first-hop neighbours of the top symbols
  const lit: string[] = [];
  const addLit = (id: string): void => {
    if (g.nodes.has(id) && !lit.includes(id)) lit.push(id);
  };
  files.slice(0, 6).forEach((f) => addLit(f.path));
  symbols.forEach((s) => addLit(s.id));
  files.slice(6).forEach((f) => addLit(f.path));
  processes.forEach((p) => p.steps.forEach(addLit));
  for (const s of symbols.slice(0, 5)) {
    g.outgoing(s.id, ['CALLS', 'RENDERS']).slice(0, 6).forEach((e) => addLit(e.to));
    g.incoming(s.id, ['CALLS', 'RENDERS']).slice(0, 6).forEach((e) => addLit(e.from));
  }
  const r: LookupResult = {
    prompt: clip(prompt, 300),
    terms: q.data.terms.slice(0, 16),
    at: Date.now(),
    ms: 0,
    repo: g.repoName,
    version: g.version,
    symbols,
    files,
    processes,
    impact: impacts,
    lit: lit.slice(0, 160),
    context: '',
    named,
  };
  r.context = contextSection(g, r, o.maxContext || 6000);
  r.ms = Math.round(performance.now() - t0);
  return r;
}

/** The section appended to every agent's project instructions. */
export function contextSection(g: CodeGraph, r: LookupResult, max = 6000): string {
  const L: string[] = [];
  L.push(`## OpenDevv-Graph context (code knowledge graph of ${g.repoName}: ${g.stats.files} files, ${g.stats.symbols} symbols, ${g.stats.edges} relations)`);
  L.push('Ranked for this request from the repository graph. Read the top files before changing anything, keep the listed callers working, and use the graph_* tools to look further. Relations marked ~ are inferred with lower confidence: verify them in the code.');
  if (r.named.length) L.push(`Files named in the request: ${r.named.join(', ')}`);
  L.push('### Most relevant files');
  r.files.forEach((f, i) => L.push(`${i + 1}. ${f.path}${f.why ? ` (${f.why})` : ''}`));
  L.push('### Key symbols');
  for (const s of r.symbols.slice(0, 10)) {
    const n = g.nodes.get(s.id);
    if (!n) continue;
    const callers = g.incoming(s.id, ['CALLS', 'RENDERS']).filter((e) => e.confidence >= 0.5);
    const callees = g.outgoing(s.id, ['CALLS', 'RENDERS']).filter((e) => e.confidence >= 0.5);
    L.push(`- ${s.name} (${s.kind}) ${n.file}:${n.line}-${n.end}${n.sig ? ` · \`${clip(n.sig, 90)}\`` : ''}`);
    if (callers.length) L.push(`  called by: ${callers.slice(0, 5).map((e) => g.nodes.get(e.from)?.name + (e.confidence < 0.9 ? '~' : '')).join(', ')}${callers.length > 5 ? ` +${callers.length - 5}` : ''}`);
    if (callees.length) L.push(`  calls: ${callees.slice(0, 6).map((e) => g.nodes.get(e.to)?.name + (e.confidence < 0.9 ? '~' : '')).join(', ')}${callees.length > 6 ? ` +${callees.length - 6}` : ''}`);
  }
  if (r.processes.length) {
    L.push('### Execution flows involved');
    r.processes.forEach((p) => L.push(`- ${p.steps.map((id) => g.nodes.get(id)?.name || id).join(' → ')}`));
  }
  if (r.impact.length) {
    L.push('### Blast radius if these change');
    r.impact.forEach((i) => L.push(`- ${i.name}: ${i.affected} dependants in ${i.files} files, ${i.flows} flows · risk ${i.risk}`));
  }
  const text = L.join('\n');
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/** Tool belt entries for the agents (same shape as OpenDevv-v0's toolbelt). */
export function graphAgentTools(g: CodeGraph): { name: string; description: string; input_schema: any; run: (a: any) => Promise<string> }[] {
  const lightFrom = (ids: string[], source: string): void => g.light(ids, source);
  return [
    {
      name: 'graph_query',
      description: "Search OpenDevv-Graph, the repository's code knowledge graph: ranked symbols, files and execution flows for a concept, feature or bug description. Use it before grepping.",
      input_schema: { type: 'object', properties: { query: { type: 'string', description: 'What you are looking for, in words or identifiers' } }, required: ['query'] },
      run: async ({ query: q }: any) => {
        const r = query(g, { query: String(q || ''), limit: 10 });
        lightFrom([...r.data.symbols.map((s) => s.id), ...r.data.files.map((f) => f.path)], 'graph_query');
        return r.text;
      },
    },
    {
      name: 'graph_context',
      description: '360° view of one symbol or file from OpenDevv-Graph: callers, callees, imports, members, heritage, execution flows and cluster. Accepts a name, Owner.method or path#name.',
      input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: async ({ name }: any) => {
        const r = context(g, { name: String(name || '') });
        if (r.data.node) lightFrom([r.data.node.id, ...g.incoming(r.data.node.id, ['CALLS']).map((e) => e.from), ...g.outgoing(r.data.node.id, ['CALLS']).map((e) => e.to)], 'graph_context');
        return r.text;
      },
    },
    {
      name: 'graph_impact',
      description: 'Blast radius from OpenDevv-Graph before you change a symbol: what depends on it by depth (1 will break, 2 likely affected, 3 may need testing), affected flows, covering tests and a risk tier.',
      input_schema: { type: 'object', properties: { target: { type: 'string' }, direction: { type: 'string', enum: ['upstream', 'downstream'] } }, required: ['target'] },
      run: async ({ target, direction }: any) => {
        const r = impact(g, { target: String(target || ''), direction: direction === 'downstream' ? 'downstream' : 'upstream' });
        lightFrom([r.data.target, ...r.data.byDepth.flatMap((b) => b.ids)], 'graph_impact');
        return r.text;
      },
    },
    {
      name: 'graph_trace',
      description: 'Shortest call path between two symbols in OpenDevv-Graph (calls, route handlers, renders, class members).',
      input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
      run: async ({ from, to }: any) => {
        const r = trace(g, { from: String(from || ''), to: String(to || '') });
        lightFrom(r.data.path, 'graph_trace');
        return r.text;
      },
    },
    {
      name: 'graph_path',
      description: 'Proof path between any two symbols or files in OpenDevv-Graph, over every relation in either direction. Each hop has its relation, provenance tag (EXTRACTED / INFERRED / AMBIGUOUS) and file:line; the path confidence is its weakest hop. Use it to justify a claim about how two things connect.',
      input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
      run: async ({ from, to }: any) => {
        const r = proofPath(g, String(from || ''), String(to || ''));
        lightFrom([r.from, ...r.hops.map((h) => h.to)], 'graph_path');
        return r.text;
      },
    },
    {
      name: 'graph_explain',
      description: 'Node card from OpenDevv-Graph: where a symbol or file is defined, its subsystem, degree and every connection with its provenance tag and file:line.',
      input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: async ({ name }: any) => {
        const r = explain(g, String(name || ''));
        if (r.node) lightFrom([r.node.id, ...r.connections.slice(0, 30).map((c) => c.other)], 'graph_explain');
        return r.text;
      },
    },
    {
      name: 'graph_where',
      description: 'Token-cheap lookup: path:line for every symbol or file matching a name. Use it instead of reading files to find a definition.',
      input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: async ({ name }: any) => where(g, String(name || '')),
    },
    {
      name: 'graph_affected',
      description: 'Everything a change to these symbols or files reaches, split into code files and the test files to run (reverse walk over calls, imports, renders, heritage and tests).',
      input_schema: { type: 'object', properties: { targets: { type: 'array', items: { type: 'string' } } }, required: ['targets'] },
      run: async ({ targets }: any) => {
        const list = (Array.isArray(targets) ? targets : [targets]).map(String).filter(Boolean).slice(0, 12);
        const r = affected(g, list);
        lightFrom([...r.symbols.slice(0, 80), ...r.tests], 'graph_affected');
        return r.text;
      },
    },
    {
      name: 'graph_dataflow',
      description: 'Statement-level data flow. With file, line and name: follows that variable forward (copies, calls, returns, sinks). Without: lists flows from untrusted input (request, argv, URL, user input) to sinks (SQL, shell, eval, HTML, file paths, outbound requests), statement by statement. Optional files: limit where flows start.',
      input_schema: { type: 'object', properties: { file: { type: 'string' }, line: { type: 'number' }, name: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } } },
      run: async (a: any) => {
        const k = knowledgeOf(g);
        if (!k) return 'Data flow needs the knowledge layer (file texts); it is built a moment after indexing. Try again shortly.';
        if (a.file && a.line && a.name) {
          const r = traceVariable(g, k, String(a.file), Number(a.line), String(a.name));
          if (!r.fn) return `No function spans ${a.file}:${a.line}.`;
          lightFrom([...new Set(r.steps.map((s) => s.file))], 'graph_dataflow');
          return [`${a.name} in ${r.fn}, statement by statement:`, ...r.steps.map((s, i) => `  ${i + 1}. ${s.file}:${s.line} ${s.note}: ${s.text}`), r.flows.length ? dataFlowText(r.flows, 4) : ''].filter(Boolean).join('\n');
        }
        const flows = dataFlow(g, k, { files: Array.isArray(a.files) && a.files.length ? a.files.map(String) : undefined, max: 40 });
        lightFrom(flows.map((f) => f.symbol), 'graph_dataflow');
        return clip(dataFlowText(flows), 7000);
      },
    },
    {
      name: 'graph_contracts',
      description: 'Contract registry across every repository opened in OpenDevv: routes, MCP tools, events and packages each one provides and consumes, and the links between repositories (who calls whose route).',
      input_schema: { type: 'object', properties: {} },
      run: async () => clip(registryText(undefined, g.repoName), 7000),
    },
    {
      name: 'graph_gql',
      description: "Pattern query over OpenDevv-Graph in a Cypher-shaped syntax, for example: MATCH (a:Function)-[:CALLS]->(b {name:'saveUser'}) RETURN a.name, a.file LIMIT 20. Labels are node kinds (File, Class, Interface, Function, Method, Component, Hook, Route); relations CALLS, IMPORTS, RENDERS, EXTENDS, IMPLEMENTS, MEMBER_OF, DEFINES, HANDLES, TESTS.",
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      run: async ({ query: q }: any) => {
        const r = gql(g, String(q || ''));
        lightFrom(r.ids, 'graph_gql');
        return r.text;
      },
    },
  ];
}

/** Graph context appended to a plain-text search: the symbols those words name, with path:line (empty when none). */
export function graphSearchHint(g: CodeGraph, pattern: string): string {
  const words = pattern.replace(/\\[bBdDwWsS]|[\^$.*+?()[\]{}|\\]/g, ' ').trim();
  if (words.length < 3) return '';
  const r = query(g, { query: words, limit: 5, maxChars: 900 });
  if (!r.data.symbols.length) return '';
  g.light(r.data.symbols.map((s) => s.id), 'search hook');
  return `\n\nOpenDevv-Graph for "${words.slice(0, 60)}" (use graph_context / graph_impact for more):\n${r.data.symbols.map((s) => `  ${s.name} (${s.kind}) ${s.file}:${s.line}`).join('\n')}`;
}

export interface ImpactCheck {
  /** Routes, tools, events or package versions other repositories use that this round removed or changed. */
  contracts: { key: string; why: string; consumers: string[] }[];
  text: string;
  changed: number;
  affected: number;
  flows: number;
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  score: number;
  files: string[];
  data: ImpactData | null;
}

/** detect_changes over the workspace's changes, for the evaluator and the risk enhancement. */
export function graphImpactCheck(g: CodeGraph, changes: ChangeInput[]): ImpactCheck {
  const r = detectChanges(g, { changes: changes.filter((c) => c.path !== 'RECEIPT.md'), maxChars: 3500 });
  const d = r.data.impact;
  const ids = [...r.data.changed.map((c) => c.id), ...(d ? d.byDepth.flatMap((b) => b.ids) : [])];
  g.light(ids, 'detect_changes');
  // what other repositories (contract registry, recorded when this one was indexed) would lose
  let contracts: ImpactCheck['contracts'] = [];
  try {
    contracts = contractBreaks(loadRegistry(), repoKey(g.repoName), contractsOf(g, knowledgeOf(g))).map((b) => ({ key: b.key, why: b.why, consumers: b.consumers.slice(0, 6).map((c) => `${c.repo} ${c.file}:${c.line}`) }));
  } catch {
    /* registry unavailable */
  }
  const contractText = contracts.length ? `\nOther repositories use what this round changed:\n${contracts.map((c) => `- ${c.key}: ${c.why}; used by ${c.consumers.join(', ')}`).join('\n')}` : '';
  return {
    contracts,
    text: (r.text) + contractText,
    changed: r.data.changed.length,
    affected: d ? d.byDepth.reduce((n, b) => n + b.ids.length, 0) : 0,
    flows: d ? d.processes.length : 0,
    risk: d ? d.risk : 'LOW',
    score: d ? d.score : 0,
    files: d ? d.files : [],
    data: d,
  };
}
