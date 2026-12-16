/**
 * opendevv-graph/api.ts
 *
 * The tools and resources OpenDevv-Graph offers agents and the UI, after code graph tool set:
 *   query           process-grouped hybrid search (BM25 + personalized PageRank)
 *   context         360° view of one symbol: categorised callers and callees, flows, cluster
 *   impact          blast radius by depth (1 will break · 2 likely affected · 3 may need testing) with a risk tier
 *   trace           shortest directed path between two symbols (calls, handlers, renders, class → member)
 *   detectChanges   changed files → changed symbols → affected flows and blast radius
 *   rename          preview of every edit a rename needs, with confidence (the agent applies them)
 *   check           import cycles, orphan files, unresolved / ambiguous calls, hotspots
 *   routeMap        HTTP routes, their handlers and the files that request them
 *   resources       context, clusters, cluster, processes, process, schema; prompts detectImpact, generateMap
 * Every tool returns `{ text, data }`: text for a model (bounded by maxChars), data for the UI.
 */
import type { CodeGraph } from './indexer';
import type { GraphEdge, GraphNode, NodeKind } from './types';
import { parseFile } from './parse';
import { termsOf } from './scan';
import { tarjan } from '../../extras/src/codeviz/graph';

export interface ToolResult<T = any> {
  text: string;
  data: T;
}
export interface RankedSymbol {
  id: string;
  name: string;
  kind: NodeKind;
  file: string;
  line: number;
  end: number;
  score: number;
  why: string;
}

const budget = (t: string, max = 6000): string => (t.length > max ? t.slice(0, max - 1) + '…' : t);
const loc = (n: GraphNode): string => (n.line ? `${n.file}:${n.line}${n.end > n.line ? '-' + n.end : ''}` : n.file);
const conf = (e: GraphEdge): string => (e.confidence >= 0.9 ? '' : e.confidence >= 0.6 ? ` ~${e.confidence}` : ` ?${e.confidence} ${e.reason}`);
const SYMBOL = (n?: GraphNode): boolean => !!n && n.kind !== 'File' && n.kind !== 'Folder';

/** Finds symbols (or files) by id, path#name, Owner.method, exact name, case-insensitive name or substring. */
export function findSymbols(g: CodeGraph, q: string, limit = 6): GraphNode[] {
  const s = q.trim();
  if (!s) return [];
  const exact = g.nodes.get(s);
  if (exact) return [exact];
  const all = [...g.nodes.values()].filter((n) => n.kind !== 'Folder');
  const pick = (f: (n: GraphNode) => boolean): GraphNode[] => all.filter(f);
  const rankN = (a: GraphNode, b: GraphNode): number =>
    Number(/test|spec/i.test(a.file)) - Number(/test|spec/i.test(b.file)) || Number(b.exported) - Number(a.exported) || (g.inc.get(b.id)?.length || 0) - (g.inc.get(a.id)?.length || 0);
  const tiers: ((n: GraphNode) => boolean)[] = [
    (n) => n.id.endsWith('/' + s) || n.id.endsWith('#' + s) || n.id === s,
    (n) => n.name === s || n.name.split('.').pop() === s,
    (n) => n.name.toLowerCase() === s.toLowerCase() || (n.name.split('.').pop() || '').toLowerCase() === s.toLowerCase(),
    (n) => n.kind === 'File' && n.id.toLowerCase().endsWith(s.toLowerCase()),
    (n) => n.name.toLowerCase().includes(s.toLowerCase()),
  ];
  for (const t of tiers) {
    const hit = pick(t).sort(rankN);
    if (hit.length) return hit.slice(0, limit);
  }
  return [];
}

/* ───────────── query ───────────── */

export function query(g: CodeGraph, args: { query: string; limit?: number; maxChars?: number; seedFiles?: string[] }): ToolResult<{ terms: string[]; symbols: RankedSymbol[]; files: { path: string; score: number; why: string }[]; processes: { id: string; name: string; steps: string[]; score: number }[] }> {
  const limit = args.limit || 10;
  const terms = termsOf(args.query);
  const hits = g.search ? g.search.search(terms, 120) : [];
  const top = hits[0]?.score || 1;
  const bm = new Map(hits.map((h) => [h.id, { s: h.score / top, m: h.matched }]));
  // identifiers written in the query (camelCase, snake_case, dotted) are strong signals
  for (const raw of args.query.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?/g) || [])
    if (/[a-z][A-Z]|_|\./.test(raw) || /^[A-Z][a-z]+[A-Z]/.test(raw))
      for (const n of findSymbols(g, raw, 3)) bm.set(n.id, { s: Math.max(bm.get(n.id)?.s || 0, 1.2), m: [raw] });
  const seeds = new Map<string, number>();
  [...bm].sort((a, b) => b[1].s - a[1].s).slice(0, 18).forEach(([id, v]) => seeds.set(id, v.s * 10));
  for (const f of args.seedFiles || []) if (g.nodes.has(f)) seeds.set(f, 50);
  const ppr = g.rank ? g.rank.rank(seeds) : new Map<string, number>();
  const pTop = Math.max(1e-9, ...ppr.values());
  const score = new Map<string, number>();
  for (const [id, v] of bm) score.set(id, 0.65 * v.s + 0.35 * ((ppr.get(id) || 0) / pTop));
  for (const [id, p] of ppr) if (!score.has(id) && p / pTop > 0.05) score.set(id, 0.3 * (p / pTop));
  for (const f of args.seedFiles || []) if (g.nodes.has(f)) score.set(f, Math.max(score.get(f) || 0, 1.5));
  const ranked = [...score].sort((a, b) => b[1] - a[1]);
  const symbols: RankedSymbol[] = [];
  const fileScore = new Map<string, { s: number; why: Set<string> }>();
  for (const [id, s] of ranked) {
    const n = g.nodes.get(id);
    if (!n) continue;
    const why = bm.get(id)?.m.join(', ') || 'connected to the matches';
    const fid = n.kind === 'File' ? n.id : n.file;
    const fs = fileScore.get(fid) || { s: 0, why: new Set<string>() };
    fs.s += n.kind === 'File' ? s : s * 0.6;
    if (n.kind !== 'File') fs.why.add(n.name);
    fileScore.set(fid, fs);
    if (SYMBOL(n) && symbols.length < limit * 2) symbols.push({ id, name: n.name, kind: n.kind, file: n.file, line: n.line, end: n.end, score: Math.round(s * 100) / 100, why });
  }
  const files = [...fileScore]
    .sort((a, b) => b[1].s - a[1].s)
    .slice(0, limit)
    .map(([path, v]) => ({ path, score: Math.round(v.s * 100) / 100, why: [...v.why].slice(0, 4).join(', ') || 'path and comments match' }));
  const procScore = new Map<string, number>();
  for (const s of symbols) for (const pid of g.procOf.get(s.id) || []) procScore.set(pid, (procScore.get(pid) || 0) + s.score);
  const processes = [...procScore]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([pid, s]) => {
      const p = g.processById(pid)!;
      return { id: pid, name: p.name, steps: p.steps, score: Math.round(s * 100) / 100 };
    });
  const lines = [`OpenDevv-Graph query "${args.query.slice(0, 80)}" · terms: ${terms.slice(0, 12).join(' ') || '(none)'}`];
  if (processes.length) {
    lines.push('Execution flows:');
    processes.forEach((p, i) => lines.push(`  ${i + 1}. ${p.steps.map((id) => g.nodes.get(id)?.name || id).join(' → ')}`));
  }
  lines.push('Definitions:');
  symbols.slice(0, limit).forEach((s) => {
    const n = g.nodes.get(s.id)!;
    lines.push(`  - ${s.name} (${s.kind}) ${loc(n)} · score ${s.score} · ${g.incoming(s.id, ['CALLS', 'RENDERS']).length} callers · matched ${s.why}`);
  });
  lines.push('Files:');
  files.forEach((f) => lines.push(`  - ${f.path} · ${f.why}`));
  return { text: budget(lines.join('\n'), args.maxChars), data: { terms, symbols: symbols.slice(0, limit), files, processes } };
}

/* ───────────── context ───────────── */

export function context(g: CodeGraph, args: { name: string; maxChars?: number }): ToolResult<{ node: GraphNode | null; candidates: string[] }> {
  const found = findSymbols(g, args.name, 6);
  if (!found.length) return { text: `No symbol or file matches "${args.name}". Try graph_query first.`, data: { node: null, candidates: [] } };
  const n = found[0];
  const lines: string[] = [];
  if (found.length > 1) lines.push(`Ambiguous: ${found.length} matches, showing the first. Others: ${found.slice(1).map((x) => x.id).join(', ')}`);
  const comm = n.community != null ? g.communities[n.community] : undefined;
  lines.push(`${n.name} — ${n.kind} in ${loc(n)}${comm ? ` · cluster ${comm.label}` : ''}${n.exported ? ' · exported' : ''}`);
  if (n.sig) lines.push(`signature: ${n.sig}`);
  if (n.doc) lines.push(`doc: ${n.doc}`);
  if (n.owner) lines.push(`member of: ${g.nodes.get(n.owner)?.name || n.owner}`);
  const group = (edges: GraphEdge[], side: 'from' | 'to'): void => {
    const by = new Map<string, GraphEdge[]>();
    for (const e of edges) {
      if (e.type === 'DEFINES' || e.type === 'CONTAINS') continue;
      const a = by.get(e.type);
      if (a) a.push(e);
      else by.set(e.type, [e]);
    }
    for (const [type, list] of by) {
      list.sort((a, b) => b.confidence - a.confidence);
      lines.push(`  ${type} (${list.length}): ${list.slice(0, 14).map((e) => {
        const o = g.nodes.get(e[side]);
        return o ? `${o.name} ${loc(o)}${conf(e)}` : e[side];
      }).join(' · ')}${list.length > 14 ? ' · …' : ''}`);
    }
  };
  lines.push('Incoming:');
  group(g.incoming(n.id), 'from');
  lines.push('Outgoing:');
  group(g.outgoing(n.id), 'to');
  if (n.kind === 'File') {
    const defs = g.outgoing(n.id, ['DEFINES']).map((e) => g.nodes.get(e.to)!).filter(Boolean);
    lines.push(`Defines (${defs.length}): ${defs.slice(0, 30).map((d) => `${d.name}:${d.line}`).join(', ')}`);
  }
  if (n.kind === 'Class' || n.kind === 'Interface') {
    const mem = g.incoming(n.id, ['MEMBER_OF']).map((e) => g.nodes.get(e.from)!).filter(Boolean);
    lines.push(`Members (${mem.length}): ${mem.slice(0, 30).map((d) => d.name.split('.').pop()).join(', ')}`);
  }
  const procs = (g.procOf.get(n.id) || []).map((id) => g.processById(id)!).filter(Boolean);
  if (procs.length) {
    lines.push(`Flows (${procs.length}):`);
    procs.slice(0, 6).forEach((p) => lines.push(`  - ${p.name} (step ${p.steps.indexOf(n.id) + 1} of ${p.steps.length})`));
  }
  return { text: budget(lines.join('\n'), args.maxChars), data: { node: n, candidates: found.slice(1).map((x) => x.id) } };
}

/* ───────────── impact ───────────── */

export interface ImpactData {
  target: string;
  direction: string;
  byDepth: { depth: number; ids: string[] }[];
  files: string[];
  tests: string[];
  processes: string[];
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  score: number;
}

const UP_TYPES = ['CALLS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES', 'IMPORTS'];

export function impact(g: CodeGraph, args: { target: string; direction?: 'upstream' | 'downstream'; maxDepth?: number; minConfidence?: number; maxChars?: number; startIds?: string[] }): ToolResult<ImpactData> {
  const dir = args.direction || 'upstream';
  const maxDepth = Math.min(5, args.maxDepth || 3);
  const minC = args.minConfidence ?? 0.5;
  const start = args.startIds && args.startIds.length ? args.startIds.map((id) => g.nodes.get(id)).filter((n): n is GraphNode => !!n) : findSymbols(g, args.target, 1);
  if (!start.length) return { text: `No symbol matches "${args.target}".`, data: { target: args.target, direction: dir, byDepth: [], files: [], tests: [], processes: [], risk: 'LOW', score: 0 } };
  // a class or a file stands for its members / definitions too
  const seed = new Set<string>();
  for (const n of start) {
    seed.add(n.id);
    if (n.kind === 'Class' || n.kind === 'Interface') g.incoming(n.id, ['MEMBER_OF']).forEach((e) => seed.add(e.from));
    if (n.kind === 'File') g.outgoing(n.id, ['DEFINES']).forEach((e) => seed.add(e.to));
  }
  const best = new Map<string, { d: number; c: number }>();
  let frontier = [...seed].map((id) => ({ id, c: 1 }));
  const byDepth: { depth: number; ids: string[] }[] = [];
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const next: { id: string; c: number }[] = [];
    for (const { id, c } of frontier) {
      const edges = dir === 'upstream' ? g.incoming(id, UP_TYPES) : g.outgoing(id, ['CALLS', 'RENDERS', 'IMPORTS', 'HANDLES']);
      for (const e of edges) {
        const other = dir === 'upstream' ? e.from : e.to;
        const cc = c * e.confidence;
        if (cc < minC || seed.has(other)) continue;
        const prev = best.get(other);
        if (prev && prev.d <= d) continue;
        best.set(other, { d, c: cc });
        next.push({ id: other, c: cc });
      }
    }
    const ids = next.map((x) => x.id).filter((id, i, a) => a.indexOf(id) === i);
    if (ids.length) byDepth.push({ depth: d, ids });
    frontier = next;
  }
  const affected = [...best.keys()];
  const files = [...new Set(affected.map((id) => g.nodes.get(id)!).map((n) => (n.kind === 'File' ? n.id : n.file)))];
  const tests = [...new Set(files.flatMap((f) => g.incoming(f, ['TESTS']).map((e) => e.from)))];
  const procIds = new Set<string>();
  for (const id of [...seed, ...affected]) for (const p of g.procOf.get(id) || []) procIds.add(p);
  const d1 = byDepth[0]?.ids.length || 0;
  const d2 = byDepth[1]?.ids.length || 0;
  const d3 = byDepth.slice(2).reduce((s, x) => s + x.ids.length, 0);
  const touchesRoute = affected.some((id) => g.nodes.get(id)?.kind === 'Route') || [...seed].some((id) => g.incoming(id, ['HANDLES']).length);
  const score = Math.round(d1 * 3 + d2 * 1.5 + d3 * 0.5 + procIds.size * 2 + (touchesRoute ? 10 : 0) + (start.some((n) => n.exported) ? 4 : 0));
  const risk: ImpactData['risk'] = score >= 30 ? 'HIGH' : score >= 12 ? 'MEDIUM' : 'LOW';
  const name = (id: string): string => {
    const n = g.nodes.get(id)!;
    return `${n.name} (${loc(n)})`;
  };
  const label = ['will break', 'likely affected', 'may need testing', 'indirect', 'indirect'];
  const lines = [`Impact of ${start.map((n) => n.name).join(', ')} (${dir}, depth ≤ ${maxDepth}, confidence ≥ ${minC}): ${affected.length} symbols in ${files.length} files · ${procIds.size} flows · risk ${risk}`];
  byDepth.forEach((b) => lines.push(`d=${b.depth} ${label[b.depth - 1]} (${b.ids.length}): ${b.ids.slice(0, 18).map(name).join(' · ')}${b.ids.length > 18 ? ' · …' : ''}`));
  if (procIds.size) lines.push(`Affected flows: ${[...procIds].slice(0, 8).map((id) => g.processById(id)?.name).join(' · ')}`);
  if (tests.length) lines.push(`Tests that cover these files: ${tests.slice(0, 10).join(', ')}`);
  else if (affected.length) lines.push('No tests in the repo cover the affected files.');
  return { text: budget(lines.join('\n'), args.maxChars), data: { target: start[0].id, direction: dir, byDepth, files, tests, processes: [...procIds], risk, score } };
}

/* ───────────── trace ───────────── */

export function trace(g: CodeGraph, args: { from: string; to: string }): ToolResult<{ path: string[] }> {
  const a = findSymbols(g, args.from, 1)[0];
  const b = findSymbols(g, args.to, 1)[0];
  if (!a || !b) return { text: `Could not find ${!a ? args.from : args.to}.`, data: { path: [] } };
  const prev = new Map<string, string>([[a.id, '']]);
  const queue = [a.id];
  while (queue.length && !prev.has(b.id)) {
    const id = queue.shift() as string;
    const next = [
      ...g.outgoing(id, ['CALLS', 'HANDLES', 'RENDERS']).map((e) => e.to),
      ...g.incoming(id, ['MEMBER_OF']).map((e) => e.from), // class → its members
    ];
    for (const n of next)
      if (!prev.has(n)) {
        prev.set(n, id);
        queue.push(n);
      }
  }
  if (!prev.has(b.id)) return { text: `No directed path from ${a.name} to ${b.name} through calls, handlers, renders or class members.`, data: { path: [] } };
  const path: string[] = [];
  for (let c: string = b.id; c; c = prev.get(c) || '') path.unshift(c);
  return { text: `Path (${path.length - 1} hops): ${path.map((id) => `${g.nodes.get(id)!.name} (${loc(g.nodes.get(id)!)})`).join(' → ')}`, data: { path } };
}

/* ───────────── detect_changes ───────────── */

export interface ChangeInput {
  path: string;
  status: string;
  before: string | null;
  after: string | null;
}

export function detectChanges(g: CodeGraph, args: { changes: ChangeInput[]; maxChars?: number }): ToolResult<{ changed: { id: string; name: string; file: string; how: string }[]; impact: ImpactData | null }> {
  const changed: { id: string; name: string; file: string; how: string }[] = [];
  for (const c of args.changes) {
    const before = c.before != null ? parseFile(c.path, c.before) : null;
    const after = c.after != null ? parseFile(c.path, c.after) : null;
    const bl = (c.before || '').split('\n');
    const al = (c.after || '').split('\n');
    const bodies = new Map((before?.symbols || []).map((s) => [s.name, bl.slice(s.line - 1, s.end).join('\n')]));
    for (const s of after?.symbols || []) {
      const body = al.slice(s.line - 1, s.end).join('\n');
      const old = bodies.get(s.name);
      if (old === undefined) changed.push({ id: `${c.path}#${s.name}`, name: s.name, file: c.path, how: 'added' });
      else if (old !== body) changed.push({ id: `${c.path}#${s.name}`, name: s.name, file: c.path, how: 'modified' });
      bodies.delete(s.name);
    }
    for (const name of bodies.keys()) changed.push({ id: `${c.path}#${name}`, name, file: c.path, how: 'removed' });
    if (!after?.symbols.length && !before?.symbols.length) changed.push({ id: c.path, name: c.path, file: c.path, how: c.status });
  }
  const known = changed.filter((x) => g.nodes.has(x.id)).map((x) => x.id);
  const imp = known.length ? impact(g, { target: '', startIds: known, maxDepth: 2, maxChars: 3000 }) : null;
  const lines = [`Changes: ${args.changes.length} files, ${changed.length} symbols (${['added', 'modified', 'removed'].map((h) => `${changed.filter((x) => x.how === h).length} ${h}`).join(', ')})`];
  changed.slice(0, 30).forEach((x) => lines.push(`  - ${x.how} ${x.name} (${x.file})`));
  if (imp) lines.push(imp.text);
  else lines.push('Blast radius: nothing else in the graph depends on the changed symbols.');
  return { text: budget(lines.join('\n'), args.maxChars), data: { changed, impact: imp ? imp.data : null } };
}

/* ───────────── rename ───────────── */

export function rename(g: CodeGraph, args: { symbol: string; newName: string }): ToolResult<{ edits: { file: string; line: number; kind: string; confidence: number }[] }> {
  const n = findSymbols(g, args.symbol, 1)[0];
  if (!n || !SYMBOL(n)) return { text: `No symbol matches "${args.symbol}".`, data: { edits: [] } };
  const old = n.name.split('.').pop() as string;
  const edits: { file: string; line: number; kind: string; confidence: number }[] = [{ file: n.file, line: n.line, kind: 'definition', confidence: 1 }];
  for (const e of g.incoming(n.id, ['CALLS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES'])) {
    const src = g.nodes.get(e.from)!;
    const file = src.kind === 'File' ? src.id : src.file;
    const ff = g.facts.get(file);
    const sym = ff?.symbols.find((s) => `${file}#${s.name}` === e.from);
    const calls = sym ? sym.calls : ff?.fileCalls || [];
    for (const c of calls.filter((c) => c.name === old)) edits.push({ file, line: c.line, kind: e.type.toLowerCase(), confidence: e.confidence });
  }
  for (const [file, ff] of g.facts)
    for (const im of ff.imports) if (im.names.some((x) => x.name === old) && g.outgoing(file, ['IMPORTS']).some((e) => e.to === n.file)) edits.push({ file, line: im.line, kind: 'import', confidence: 0.9 });
  const uniq = edits.filter((x, i) => edits.findIndex((y) => y.file === x.file && y.line === x.line) === i);
  const low = uniq.filter((x) => x.confidence < 0.6).length;
  return {
    text: `Rename ${n.name} → ${args.newName}: ${uniq.length} edits in ${new Set(uniq.map((x) => x.file)).size} files (preview, nothing changed).${low ? ` ${low} low-confidence edits: check them.` : ''}\n${uniq.slice(0, 40).map((x) => `  ${x.file}:${x.line} ${x.kind}${x.confidence < 0.9 ? ` (~${x.confidence})` : ''}`).join('\n')}\nAlso search for the old name in strings, docs and configuration.`,
    data: { edits: uniq },
  };
}

/* ───────────── check ───────────── */

export function check(g: CodeGraph): ToolResult<{ cycles: string[][]; orphans: string[]; unresolved: number; ambiguous: number; hotspots: string[] }> {
  const files = [...g.facts.keys()];
  const cycles = tarjan(files, (f) => g.outgoing(f, ['IMPORTS']).map((e) => e.to)).filter((c) => c.length > 1);
  const ENTRY = /(^|\/)(index|main|app|server|page|layout|route|cli|setup|config|vite\.config|next\.config)\.[a-z]+$|\.d\.ts$/i;
  const orphans = files.filter((f) => !g.facts.get(f)!.isTest && !ENTRY.test(f) && !g.incoming(f, ['IMPORTS', 'TESTS']).length && !g.outgoing(f, ['DEFINES']).some((e) => g.incoming(e.to, ['CALLS', 'RENDERS']).length));
  const hotspots = files
    .map((f) => ({ f, n: g.incoming(f, ['IMPORTS']).length }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((x) => `${x.f} (${x.n} importers)`);
  const lines = [
    `Structural check of ${g.repoName}: ${cycles.length} import cycles, ${orphans.length} files nothing uses, ${g.ambiguous} calls with several possible targets; ${g.unresolved} calls go to code outside the repository (libraries, built-ins) or could not be placed.`,
    ...cycles.slice(0, 6).map((c) => `  cycle: ${c.join(' → ')}`),
    orphans.length ? `  unused: ${orphans.slice(0, 15).join(', ')}` : '',
    `  most imported: ${hotspots.join(', ')}`,
  ].filter(Boolean);
  return { text: lines.join('\n'), data: { cycles, orphans, unresolved: g.unresolved, ambiguous: g.ambiguous, hotspots } };
}

/* ───────────── route_map ───────────── */

const routeKey = (p: string): string[] => p.replace(/\{[^}]+\}|\[[^\]]+\]|:[\w]+/g, '*').split('/').filter(Boolean);
// A variable in a request can fill a route parameter, but cannot prove a
// literal segment. Otherwise /api/orders/:id also matches /orders after
// removing the two leading segments.
const segEq = (a: string[], b: string[]): boolean => a.length === b.length && a.every((s, i) => s === b[i] || s === '*');
/** Route path (a) vs requested URL (b). Routers are often mounted under a prefix (app.use('/api', router)), so the URL
 *  may carry up to two extra leading segments ("/api/orders/:id" requests the router's "/orders/:id"). */
const routeMatch = (a: string[], b: string[]): boolean => {
  if (segEq(a, b)) return true;
  const prefix = b.length - a.length;
  return a.length > 0 && prefix >= 1 && prefix <= 2 && segEq(a, b.slice(prefix));
};

export function routeMap(g: CodeGraph): ToolResult<{ routes: { id: string; name: string; handler: string; consumers: string[] }[] }> {
  const routes = [...g.nodes.values()].filter((n) => n.kind === 'Route');
  const out = routes.map((r) => {
    const path = r.name.slice(r.name.indexOf(' ') + 1);
    const key = routeKey(path);
    const consumers = [...g.facts.values()].filter((ff) => ff.urls.some((u) => routeMatch(key, routeKey(u.path)))).map((ff) => ff.path);
    const h = g.outgoing(r.id, ['HANDLES'])[0];
    return { id: r.id, name: r.name, handler: h ? g.nodes.get(h.to)?.name || h.to : '', consumers };
  });
  return {
    text: out.length ? out.map((r) => `${r.name} → ${r.handler || '(inline)'}${r.consumers.length ? ` · requested by ${r.consumers.slice(0, 5).join(', ')}` : ''}`).join('\n') : 'No HTTP routes found.',
    data: { routes: out },
  };
}

/* ───────────── resources and prompts ───────────── */

export function resourceContext(g: CodeGraph): string {
  const langs = new Map<string, number>();
  for (const ff of g.facts.values()) langs.set(ff.lang, (langs.get(ff.lang) || 0) + 1);
  const s = g.stats;
  return [
    `Repository ${g.repoName} (${g.kind}) · indexed ${new Date(g.builtAt).toLocaleTimeString()}${g.dirty.size ? ` · ${g.dirty.size} files changed since` : ' · fresh'}`,
    `${s.files} files, ${s.symbols} symbols, ${s.edges} relations, ${s.communities} clusters, ${s.processes} flows · languages: ${[...langs].map(([l, n]) => `${l} ${n}`).join(', ')}`,
    `Largest clusters: ${g.communities.slice(0, 8).map((c) => `${c.label} (${c.members.length})`).join(', ')}`,
    `Tools: query, context, impact, trace, detect_changes, rename (preview), check, route_map.`,
  ].join('\n');
}
export const resourceClusters = (g: CodeGraph): string =>
  g.communities.slice(0, 40).map((c) => `${c.id}. ${c.label} · ${c.members.length} symbols in ${c.files.length} files · cohesion ${c.cohesion}`).join('\n');
export const resourceCluster = (g: CodeGraph, key: string): string => {
  const c = g.communities.find((x) => String(x.id) === key || x.label === key);
  return c ? `${c.label}: ${c.members.slice(0, 60).map((id) => g.nodes.get(id)?.name).join(', ')}\nFiles: ${c.files.join(', ')}` : `No cluster ${key}`;
};
export const resourceProcesses = (g: CodeGraph): string => g.processes.slice(0, 60).map((p) => `${p.id} [${p.kind}] ${p.name} (${p.steps.length} steps)`).join('\n');
export const resourceProcess = (g: CodeGraph, key: string): string => {
  const p = g.processes.find((x) => x.id === key || x.name === key);
  return p ? p.steps.map((id, i) => `${i + 1}. ${g.nodes.get(id)?.name} (${loc(g.nodes.get(id)!)})`).join('\n') : `No flow ${key}`;
};
export const SCHEMA = `Nodes: Folder, File, Class, Interface, Function, Method, Component, Hook, Route. Ids: 'dir:path', 'path', 'path#Name', 'path#Owner.method', 'path#route:GET /x'.
Edges (confidence 0–1, reason): CONTAINS folder→folder|file · DEFINES file→symbol · MEMBER_OF method→owner · IMPORTS file→file · CALLS symbol|file→symbol · EXTENDS/IMPLEMENTS type→type · RENDERS component→component · HANDLES route→handler · TESTS test file→file.`;

/** Pre-commit summary of the workspace's changes (code graph detect_impact prompt). */
export function promptDetectImpact(g: CodeGraph, changes: ChangeInput[]): string {
  const r = detectChanges(g, { changes, maxChars: 4000 });
  return `Pre-commit impact\nScope: ${changes.length} files, ${r.data.changed.length} symbols\nRisk: ${r.data.impact ? r.data.impact.risk : 'LOW'}\n${r.text}`;
}

/** Architecture map as a Mermaid flowchart of the largest clusters and the calls between them. */
export function promptGenerateMap(g: CodeGraph, maxClusters = 12): string {
  const top = g.communities.slice(0, maxClusters);
  const ids = new Set(top.map((c) => c.id));
  const w = new Map<string, number>();
  for (const e of g.edges) {
    if (e.type !== 'CALLS' && e.type !== 'RENDERS') continue;
    const a = g.nodes.get(e.from)?.community;
    const b = g.nodes.get(e.to)?.community;
    if (a == null || b == null || a === b || !ids.has(a) || !ids.has(b)) continue;
    w.set(a + '>' + b, (w.get(a + '>' + b) || 0) + 1);
  }
  const lines = ['flowchart LR', ...top.map((c) => `  C${c.id}["${c.label.replace(/"/g, "'")}<br/>${c.members.length} symbols"]`)];
  [...w].sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([k, n]) => {
    const [a, b] = k.split('>');
    lines.push(`  C${a} -->|${n}| C${b}`);
  });
  return lines.join('\n');
}
