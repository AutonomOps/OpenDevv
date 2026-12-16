/**
 * extras/codeviz/views.ts
 *
 * Builds what each CodeViz view draws from an Analysis, all locally:
 *   codeGraph()     files and imports (cycles red, type-only imports dashed), coloured by folder, fan-in heat or
 *                   instability, with optional package nodes and a highlight mode (cycles, orphans, hotspots, entries)
 *   callTree()      functions reachable from an entry function, resolving calls through imports
 *   stateFlow()     React components, custom hooks, stores and contexts: who renders, uses, provides
 *   architecture()  layers (UI, client data, API, services, data, external) with import counts between them
 * plus the text summaries used as model context and for the Markdown report.
 */
import type { Analysis, PackageUse } from './graph';
import { layered, nodeWidth } from './layout';
import type { FileFacts } from './parse';

export interface GNode {
  id: string;
  label: string;
  sub: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  badges: { text: string; color: string }[];
  muted?: boolean;
}

export interface GEdge {
  id: string;
  from: string;
  to: string;
  color?: string;
  dashed?: boolean;
  label?: string;
}

export interface GraphData {
  key: string;
  nodes: GNode[];
  edges: GEdge[];
  width: number;
  height: number;
  note: string;
}

export const PALETTE = ['#4C84FF', '#22C55E', '#F59E0B', '#A78BFA', '#06B6D4', '#F472B6', '#F97316', '#84CC16', '#E879F9', '#94A3B8'];
const RED = '#FF6B6B';
const AMBER = '#F5B971';
const GREEN = '#5FD38D';

const base = (p: string) => p.split('/').pop() || p;
const dir = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '.');
const topGroup = (p: string) => { const parts = p.split('/'); return parts.length > 2 ? parts.slice(0, 2).join('/') : parts.length > 1 ? parts[0] : '.'; };

/** Blue → amber → red for 0..1. */
function heat(t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const stops = [[76, 132, 255], [245, 185, 113], [255, 107, 107]];
  const s = k < 0.5 ? 0 : 1;
  const f = k < 0.5 ? k / 0.5 : (k - 0.5) / 0.5;
  const c = stops[s].map((v, i) => Math.round(v + (stops[s + 1][i] - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export interface GraphOptions {
  tests: boolean;
  orphans: boolean;
  packages: boolean;
  colorBy: 'folder' | 'heat' | 'instability';
  highlight: '' | 'cycles' | 'orphans' | 'hotspots' | 'entries';
  limit?: number;
}

/** Folder colours, stable for a project. */
export function groupColors(a: Analysis): Map<string, string> {
  const groups = [...new Set(a.files.filter((f) => f.isCode).map((f) => topGroup(f.path)))].sort();
  return new Map(groups.map((g, i) => [g, PALETTE[i % PALETTE.length]]));
}

export function hotspots(a: Analysis, n = 5): string[] {
  return [...a.metrics.entries()].filter(([p]) => !a.byPath.get(p)?.isTest).sort((x, y) => y[1].hotspot - x[1].hotspot).slice(0, n).map(([p]) => p);
}

export function codeGraph(a: Analysis, o: GraphOptions): GraphData {
  const colors = groupColors(a);
  const hot = new Set(hotspots(a));
  let files = a.files.filter((f) => f.isCode && (o.tests || !f.isTest) && (o.orphans || !a.metrics.get(f.path)?.orphan));
  const limit = o.limit || 320;
  let note = '';
  if (files.length > limit) {
    note = `Showing the ${limit} most connected of ${files.length} files. Filter by type or hide tests to see the rest.`;
    files = files.sort((x, y) => { const mx = a.metrics.get(x.path)!; const my = a.metrics.get(y.path)!; return my.fanIn + my.fanOut - (mx.fanIn + mx.fanOut); }).slice(0, limit);
  }
  const keep = new Set(files.map((f) => f.path));
  const edges = a.edges.filter((e) => keep.has(e.from) && keep.has(e.to));
  const cycleOf = new Map<string, number>();
  a.cycles.forEach((c, i) => c.forEach((p) => cycleOf.set(p, i)));
  const maxIn = Math.max(1, ...files.map((f) => a.metrics.get(f.path)!.fanIn));
  const pk: PackageUse[] = o.packages ? a.packages.filter((p) => p.status !== 'builtin' && p.users.some((u) => keep.has(u))).slice(0, 18) : [];
  const nodesIn = [...files.map((f) => ({ id: f.path, label: base(f.path), group: topGroup(f.path) })), ...pk.map((p) => ({ id: 'pkg:' + p.name, label: p.name, group: '~packages' }))];
  const edgesIn = [...edges.map((e) => ({ from: e.from, to: e.to })), ...pk.flatMap((p) => p.users.filter((u) => keep.has(u)).map((u) => ({ from: u, to: 'pkg:' + p.name })))];
  const L = layered(nodesIn, edgesIn, (id) => (id.startsWith('pkg:') ? 'package' : dir(id)));
  const inHighlight = (p: string) => {
    const m = a.metrics.get(p);
    if (!m) return false;
    return o.highlight === 'cycles' ? m.inCycle : o.highlight === 'orphans' ? m.orphan : o.highlight === 'hotspots' ? hot.has(p) : o.highlight === 'entries' ? m.entry : true;
  };
  const nodes: GNode[] = files.map((f) => {
    const m = a.metrics.get(f.path)!;
    const p = L.pos.get(f.path)!;
    const color = o.colorBy === 'heat' ? heat(m.fanIn / maxIn) : o.colorBy === 'instability' ? heat(m.instability) : colors.get(topGroup(f.path)) || PALETTE[0];
    const badges: { text: string; color: string }[] = [];
    if (m.inCycle) badges.push({ text: 'cycle', color: RED });
    if (hot.has(f.path)) badges.push({ text: 'hotspot', color: AMBER });
    if (m.entry) badges.push({ text: 'entry', color: GREEN });
    if (m.orphan) badges.push({ text: 'orphan', color: AMBER });
    return { id: f.path, label: base(f.path), sub: `${dir(f.path)} · ${f.loc} loc`, color, ...p, badges, muted: !!o.highlight && !inHighlight(f.path) };
  });
  pk.forEach((p) => {
    const pos = L.pos.get('pkg:' + p.name)!;
    nodes.push({ id: 'pkg:' + p.name, label: p.name, sub: `${p.kind} · ${p.users.length} file${p.users.length === 1 ? '' : 's'}`, color: p.status === 'undeclared' ? RED : '#64748B', ...pos, badges: p.status === 'undeclared' ? [{ text: 'undeclared', color: RED }] : [], muted: !!o.highlight });
  });
  const gEdges: GEdge[] = edges.map((e) => {
    const cyc = cycleOf.has(e.from) && cycleOf.get(e.from) === cycleOf.get(e.to);
    return { id: e.from + '>' + e.to, from: e.from, to: e.to, color: cyc ? RED : undefined, dashed: e.typeOnly };
  });
  pk.forEach((p) => p.users.filter((u) => keep.has(u)).forEach((u) => gEdges.push({ id: u + '>pkg:' + p.name, from: u, to: 'pkg:' + p.name, dashed: true, color: 'rgba(148,163,184,.45)' })));
  return { key: `graph:${a.project}:${files.length}:${pk.length}:${o.tests}:${o.orphans}`, nodes, edges: gEdges, width: L.width, height: L.height, note };
}

/* ───────────── call tree ───────────── */

export interface FnRef {
  id: string;
  file: string;
  name: string;
}

/** Every function, keyed "path#name". */
export function functionIndex(a: Analysis): FnRef[] {
  return a.files.filter((f) => f.isCode && !f.isTest).flatMap((f) => f.functions.map((fn) => ({ id: `${f.path}#${fn.name}`, file: f.path, name: fn.name })));
}

/** Entry candidates, best first: route files, exported functions with many calls, components. */
export function callEntries(a: Analysis): FnRef[] {
  const out: { ref: FnRef; score: number }[] = [];
  for (const f of a.files) {
    if (!f.isCode || f.isTest) continue;
    for (const fn of f.functions) out.push({ ref: { id: `${f.path}#${fn.name}`, file: f.path, name: fn.name }, score: fn.calls.length + (fn.exported ? 6 : 0) + (f.routes.length ? 4 : 0) + (a.metrics.get(f.path)?.entry ? 3 : 0) });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 60).map((x) => x.ref);
}

export function callTree(a: Analysis, entryId: string, maxDepth = 4): GraphData {
  const fnByFile = new Map<string, Map<string, FileFacts['functions'][number]>>();
  a.files.forEach((f) => fnByFile.set(f.path, new Map(f.functions.map((fn) => [fn.name, fn]))));
  const globalByName = new Map<string, string[]>();
  for (const f of a.files) for (const fn of f.functions) globalByName.set(fn.name, [...(globalByName.get(fn.name) || []), f.path]);
  const resolve = (file: string, name: string): string | null => {
    if (fnByFile.get(file)?.has(name)) return `${file}#${name}`;
    for (const e of a.edges) if (e.from === file && (e.names.includes(name) || !e.names.length) && fnByFile.get(e.to)?.has(name)) return `${e.to}#${name}`;
    const g = globalByName.get(name) || [];
    return g.length === 1 ? `${g[0]}#${name}` : null;
  };
  const [ef, en] = [entryId.slice(0, entryId.lastIndexOf('#')), entryId.slice(entryId.lastIndexOf('#') + 1)];
  if (!fnByFile.get(ef)?.has(en)) return { key: 'calls:none', nodes: [], edges: [], width: 0, height: 0, note: 'Pick an entry function.' };
  const seen = new Map<string, number>([[entryId, 0]]);
  const edges: GEdge[] = [];
  const queue = [entryId];
  while (queue.length) {
    const id = queue.shift() as string;
    const d = seen.get(id) as number;
    if (d >= maxDepth) continue;
    const file = id.slice(0, id.lastIndexOf('#'));
    const fn = fnByFile.get(file)?.get(id.slice(id.lastIndexOf('#') + 1));
    for (const call of fn ? fn.calls : []) {
      const to = resolve(file, call);
      if (!to || to === id) continue;
      edges.push({ id: id + '>' + to, from: id, to });
      if (!seen.has(to)) { seen.set(to, d + 1); queue.push(to); }
      if (seen.size > 160) break;
    }
  }
  const colors = groupColors(a);
  const L = layered([...seen.keys()].map((id) => ({ id, label: id.slice(id.lastIndexOf('#') + 1) + '()', group: topGroup(id) })), edges, (id) => base(id.slice(0, id.lastIndexOf('#'))));
  const EFFECT_COLOR: Record<string, string> = { db: '#F5B971', http: '#7FD1FF', fs: '#C9A7FF', storage: '#F472B6', env: '#94A3B8', llm: '#5FD38D' };
  const nodes: GNode[] = [...seen.keys()].map((id) => {
    const file = id.slice(0, id.lastIndexOf('#'));
    const fn = fnByFile.get(file)?.get(id.slice(id.lastIndexOf('#') + 1));
    const badges = [...(fn && fn.async ? [{ text: 'async', color: '#8CB4FF' }] : []), ...(fn ? fn.effects.map((e) => ({ text: e, color: EFFECT_COLOR[e] || '#94A3B8' })) : [])];
    return { id, label: (fn ? fn.name : id) + '()', sub: `${base(file)}:${fn ? fn.line : ''}`, color: colors.get(topGroup(file)) || PALETTE[0], ...L.pos.get(id)!, badges };
  });
  const unique = new Map(edges.map((e) => [e.id, e]));
  return { key: `calls:${entryId}:${maxDepth}`, nodes, edges: [...unique.values()], width: L.width, height: L.height, note: seen.size <= 1 ? 'This function calls nothing that CodeViz could resolve inside the project.' : '' };
}

/* ───────────── state flow ───────────── */

export function stateFlow(a: Analysis): GraphData {
  const comps = new Map<string, string>(); // component name → file
  const hookDefs = new Map<string, string>();
  for (const f of a.files) {
    if (f.isTest) continue;
    f.components.forEach((c) => comps.set(c, f.path));
    f.functions.filter((fn) => /^use[A-Z]/.test(fn.name)).forEach((fn) => hookDefs.set(fn.name, f.path));
    f.stores.defines.forEach((s) => hookDefs.set(s, f.path));
  }
  const nodesIn: { id: string; label: string; group: string }[] = [];
  const edges: GEdge[] = [];
  const add = (id: string, label: string, group: string) => { if (!nodesIn.some((n) => n.id === id)) nodesIn.push({ id, label, group }); };
  for (const f of a.files) {
    if (f.isTest) continue;
    for (const c of f.components) {
      const id = 'c:' + c;
      add(id, c, 'component');
      f.renders.forEach((r) => { if (comps.has(r)) { add('c:' + r, r, 'component'); edges.push({ id: `${id}>c:${r}`, from: id, to: 'c:' + r }); } });
      f.hooks.filter((h) => hookDefs.has(h)).forEach((h) => { add('h:' + h, h, 'hook'); edges.push({ id: `${id}>h:${h}`, from: id, to: 'h:' + h, dashed: true, color: '#C9A7FF' }); });
      f.contexts.consumes.forEach((x) => { add('x:' + x, x, 'context'); edges.push({ id: `${id}>x:${x}`, from: id, to: 'x:' + x, dashed: true, color: '#7FD1FF' }); });
      f.contexts.provides.filter((x) => !/Context$/.test(x) || true).forEach((x) => { add('x:' + x, x, 'context'); edges.push({ id: `${id}>x:${x}:p`, from: 'x:' + x, to: id, color: '#7FD1FF', label: 'provides' }); });
    }
  }
  if (!nodesIn.length) return { key: 'state:none', nodes: [], edges: [], width: 0, height: 0, note: 'No React components found. State Flow reads components, hooks, Zustand / Redux stores and contexts.' };
  const L = layered(nodesIn, edges, (id) => id.slice(0, 1));
  const stateCount = (name: string, kind: string) => {
    const file = kind === 'c' ? comps.get(name) : hookDefs.get(name);
    const f = file ? a.byPath.get(file) : undefined;
    return f ? f.state.filter((s) => s.kind === 'useState' || s.kind === 'useReducer').length : 0;
  };
  const nodes: GNode[] = nodesIn.map((n) => {
    const kind = n.id.slice(0, 1);
    const name = n.id.slice(2);
    const sc = kind === 'x' ? 0 : stateCount(name, kind);
    const file = kind === 'c' ? comps.get(name) : kind === 'h' ? hookDefs.get(name) : '';
    return {
      id: n.id, label: n.label, sub: kind === 'c' ? `component · ${file ? base(file) : ''}` : kind === 'h' ? `hook / store · ${file ? base(file) : ''}` : 'context',
      color: kind === 'c' ? '#4C84FF' : kind === 'h' ? '#A78BFA' : '#06B6D4', ...L.pos.get(n.id)!,
      badges: sc ? [{ text: `${sc} state`, color: '#F5B971' }] : [],
    };
  });
  return { key: `state:${a.project}:${nodes.length}`, nodes, edges, width: L.width, height: L.height, note: '' };
}

/* ───────────── architecture ───────────── */

export const LAYERS = [
  { id: 'ui', label: 'UI', color: '#4C84FF' },
  { id: 'client', label: 'Client data', color: '#06B6D4' },
  { id: 'api', label: 'API', color: '#22C55E' },
  { id: 'services', label: 'Services', color: '#A78BFA' },
  { id: 'data', label: 'Data access', color: '#F59E0B' },
  { id: 'external', label: 'External', color: '#94A3B8' },
] as const;
export type LayerId = (typeof LAYERS)[number]['id'];

export function layerOf(f: FileFacts): LayerId | 'tests' | 'config' {
  const p = f.path.toLowerCase();
  if (f.isTest) return 'tests';
  if (!f.isCode || /(^|\/)(config|\.?github|scripts?)\/|\.config\.[a-z]+$|(^|\/)(vite|webpack|next|tailwind|postcss|jest|vitest|babel)\.config/.test(p)) return 'config';
  if (f.routes.length || /(^|\/)(routes?|controllers?|handlers?|endpoints?|resolvers?|middlewares?|api)\/|(^|\/)server\/index\.|(^|\/)app\/api\//.test(p)) return 'api';
  if (/(^|\/)(db|database|models?|entities|entity|repositor(y|ies)|migrations?|schema|prisma|dao|persistence)\/|(^|\/)db\.[a-z]+$/.test(p) || (f.effects.includes('db') && !/(components?|pages?)\//.test(p))) return 'data';
  if (/(^|\/)(api|services?|clients?|sdk|fetchers?|queries)\//.test(p) && f.effects.includes('http')) return 'client';
  if (/(^|\/)(hooks?|stores?|state|context|redux|slices?)\//.test(p) || f.stores.defines.length) return 'client';
  if (/(^|\/)(components?|pages?|views?|screens?|layouts?|ui|app|styles?|widgets?)\//.test(p) || f.components.length) return 'ui';
  if (/(^|\/)(services?|domain|usecases?|core|lib|utils?|helpers?|jobs?|workers?)\//.test(p)) return 'services';
  return f.effects.includes('http') ? 'client' : 'services';
}

export function architecture(a: Analysis): GraphData {
  const groups = new Map<string, string[]>();
  for (const f of a.files) {
    const l = layerOf(f);
    if (l === 'tests' || l === 'config') continue;
    groups.set(l, [...(groups.get(l) || []), f.path]);
  }
  const ext = a.packages.filter((p) => p.status !== 'builtin' && p.status !== 'tooling' && p.users.length);
  if (ext.length) groups.set('external', ext.map((p) => 'pkg:' + p.name));
  const layerByFile = new Map<string, string>();
  groups.forEach((list, l) => list.forEach((p) => layerByFile.set(p, l)));
  const counts = new Map<string, number>();
  for (const e of a.edges) {
    const x = layerByFile.get(e.from);
    const y = layerByFile.get(e.to);
    if (x && y && x !== y) counts.set(x + '>' + y, (counts.get(x + '>' + y) || 0) + 1);
  }
  for (const e of a.external) { const x = layerByFile.get(e.from); if (x && ext.some((p) => p.name === e.pkg)) counts.set(x + '>external', (counts.get(x + '>external') || 0) + 1); }
  const present = LAYERS.filter((l) => groups.has(l.id));
  const edges: GEdge[] = [...counts].map(([k, n]) => { const [from, to] = k.split('>'); const upward = LAYERS.findIndex((l) => l.id === to) < LAYERS.findIndex((l) => l.id === from); return { id: k, from, to, label: `${n} import${n === 1 ? '' : 's'}`, color: upward ? RED : undefined }; });
  // A 3 × 2 "snake" grid in the usual dependency direction: UI → client data → API on top, then services → data
  // access → external from right to left underneath, so most arrows stay short and the text stays readable.
  const slot = (i: number) => (i < 3 ? { x: i * 300, y: 0 } : { x: (5 - i) * 300, y: 150 });
  const nodes: GNode[] = present.map((l, i) => {
    const list = groups.get(l.id) || [];
    const sample = list.slice(0, 3).map((p) => (p.startsWith('pkg:') ? p.slice(4) : base(p))).join(', ');
    const w = Math.min(250, Math.max(nodeWidth(l.label + ' · 00 files'), sample.length * 6.2 + 40));
    return { id: l.id, label: `${l.label} · ${list.length} ${l.id === 'external' ? 'package' : 'file'}${list.length === 1 ? '' : 's'}`, sub: sample + (list.length > 3 ? ', …' : ''), color: l.color, ...slot(i), w, h: 52, badges: [] };
  });
  return { key: `arch:${a.project}:${nodes.length}`, nodes, edges, width: Math.min(3, present.length) * 300 - 50, height: present.length > 3 ? 202 : 52, note: edges.some((e) => e.color === RED) ? 'Red arrows point against the usual direction (for example data access importing UI code).' : '' };
}

/* ───────────── text summaries ───────────── */

/** Compact structural summary for model prompts (about 12K characters at most). */
export function structureSummary(a: Analysis, focus?: string): string {
  const code = a.files.filter((f) => f.isCode);
  const loc = code.reduce((n, f) => n + f.loc, 0);
  const lines = [`Project ${a.project}: ${code.length} code files, ${loc} lines, ${a.edges.length} internal imports, ${a.cycles.length} import cycles, longest chain ${a.maxDepth}.`];
  lines.push('', 'Files (path · loc · fan-in/fan-out · layer · flags):');
  const sorted = code.slice().sort((x, y) => (a.metrics.get(y.path)?.hotspot || 0) - (a.metrics.get(x.path)?.hotspot || 0)).slice(0, 140);
  for (const f of sorted) {
    const m = a.metrics.get(f.path)!;
    const flags = [m.entry ? 'entry' : '', m.orphan ? 'orphan' : '', m.inCycle ? 'cycle' : '', f.isTest ? 'test' : '', f.routes.length ? 'routes: ' + f.routes.slice(0, 4).join(', ') : '', f.effects.length ? 'effects: ' + f.effects.join('/') : ''].filter(Boolean).join('; ');
    lines.push(`- ${f.path} · ${f.loc} · ${m.fanIn}/${m.fanOut} · ${layerOf(f)}${flags ? ' · ' + flags : ''}`);
  }
  lines.push('', 'Imports:');
  const byFrom = new Map<string, string[]>();
  a.edges.forEach((e) => byFrom.set(e.from, [...(byFrom.get(e.from) || []), e.to]));
  for (const [from, tos] of [...byFrom].slice(0, 160)) lines.push(`- ${from} -> ${tos.join(', ')}`);
  if (a.cycles.length) lines.push('', 'Cycles:', ...a.cycles.slice(0, 10).map((c) => '- ' + c.join(' -> ')));
  const pk = a.packages.filter((p) => p.status !== 'builtin').slice(0, 40);
  if (pk.length) lines.push('', 'Packages (name · kind · files · status):', ...pk.map((p) => `- ${p.name} · ${p.kind} · ${p.users.length} · ${p.status}`));
  const comps = a.files.flatMap((f) => f.components.map((c) => `${c} (${f.path})`));
  if (comps.length) lines.push('', 'React components: ' + comps.slice(0, 60).join(', '));
  if (focus) {
    const f = a.byPath.get(focus);
    if (f) lines.push('', `Selected file ${focus}: exports ${f.exports.join(', ') || 'none'}; functions ${f.functions.map((x) => x.name).slice(0, 30).join(', ') || 'none'}.`);
  }
  return lines.join('\n').slice(0, 12_000);
}
