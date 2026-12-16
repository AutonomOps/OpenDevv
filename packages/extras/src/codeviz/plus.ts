/**
 * extras/codeviz/plus.ts
 *
 * CodeViz's round-16f features: pure helpers over the local analysis (graph.ts) and codeVizPlus(c), template values
 * merged in the page.
 *   graph       filters (folder, layer, language), search with focus, path between two files, clusters (label
 *               propagation), god files, cycles with a break suggestion, JSON / Mermaid export, pinned nodes, saved views
 *   code        cyclomatic complexity per function, dead exports, hotspots (size × complexity × fan-in), impact of a
 *               change, reading order, callers / callees with depth, layer rules and violations, C4 diagrams
 *   packages    licences and duplicate versions from lockfiles, unused packages, size estimates, OSV vulnerabilities and
 *               npm "latest" on request
 *   overlays    coverage (lcov from TestPilot), doc health (DocForge), owners (CODEOWNERS), health score with trend
 *   compare     two projects, monorepo packages, language graphs (Python, Java, Go, Rust, C#) as edge counts
 */
import { downloadText, sendToAICoding } from '../state';
import { docHealth } from '../studio/docHealth';
import type { Analysis } from './graph';
import type { CodeVizController } from './controller';

type Ev = { target: { value: string } };

export const layerOf = (p: string): string => (/(^|\/)(components|pages|app|views|ui|screens|routes\/.*\.tsx)/.test(p) ? 'UI' : /(^|\/)(hooks|state|store|context)/.test(p) ? 'State' : /(^|\/)(api|client|services?)\//.test(p) ? 'Services' : /(^|\/)(server|routes|controllers?|handlers?)\//.test(p) ? 'Server' : /(^|\/)(db|models?|repositories?|migrations?|prisma)\//.test(p) ? 'Data' : /(^|\/)(lib|utils?|shared|common)\//.test(p) ? 'Shared' : /test|spec/.test(p) ? 'Tests' : 'Other');
const folderOf = (p: string) => (p.includes('/') ? p.split('/').slice(0, -1).join('/') : '(root)');

/** Shortest import path between two files (either direction), or []. */
export function pathBetween(a: Analysis, from: string, to: string): string[] {
  const adj = new Map<string, string[]>();
  for (const e of a.edges) { adj.set(e.from, [...(adj.get(e.from) || []), e.to]); adj.set(e.to, [...(adj.get(e.to) || []), e.from]); }
  const prev = new Map<string, string>([[from, '']]);
  const q = [from];
  while (q.length) { const n = q.shift()!; if (n === to) break; for (const m of adj.get(n) || []) if (!prev.has(m)) { prev.set(m, n); q.push(m); } }
  if (!prev.has(to)) return [];
  const out = [to];
  for (let n = to; prev.get(n); n = prev.get(n)!) out.unshift(prev.get(n)!);
  return out;
}

/** Communities by label propagation over import edges (deterministic order). */
export function clusters(a: Analysis): Map<string, string[]> {
  const label = new Map(a.files.map((f) => [f.path, f.path]));
  const nb = new Map<string, string[]>();
  for (const e of a.edges) { nb.set(e.from, [...(nb.get(e.from) || []), e.to]); nb.set(e.to, [...(nb.get(e.to) || []), e.from]); }
  for (let it = 0; it < 10; it++) {
    let moved = false;
    for (const f of a.files) {
      const counts = new Map<string, number>();
      for (const m of nb.get(f.path) || []) counts.set(label.get(m)!, (counts.get(label.get(m)!) || 0) + 1);
      const best = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
      if (best && best[0] !== label.get(f.path)) { label.set(f.path, best[0]); moved = true; }
    }
    if (!moved) break;
  }
  const out = new Map<string, string[]>();
  for (const [p, l] of label) out.set(l, [...(out.get(l) || []), p]);
  return new Map([...out].filter(([, v]) => v.length > 1).sort((x, y) => y[1].length - x[1].length));
}

/** Files with unusual fan-in or fan-out (over twice the average and at least 5). */
export function godFiles(a: Analysis): { path: string; fanIn: number; fanOut: number }[] {
  const ms = [...a.metrics.entries()];
  const avg = ms.reduce((n, [, m]) => n + m.fanIn + m.fanOut, 0) / Math.max(1, ms.length);
  return ms.filter(([, m]) => m.fanIn + m.fanOut >= Math.max(5, avg * 2)).map(([path, m]) => ({ path, fanIn: m.fanIn, fanOut: m.fanOut })).sort((x, y) => y.fanIn + y.fanOut - (x.fanIn + x.fanOut));
}

/** For each cycle, the edge whose removal breaks it with the least disruption (fewest imported names). */
export function cycleBreaks(a: Analysis): { cycle: string[]; cut: string }[] {
  return a.cycles.map((cy) => {
    const set = new Set(cy);
    const inside = a.edges.filter((e) => set.has(e.from) && set.has(e.to)).sort((x, y) => x.names.length - y.names.length);
    const e = inside[0];
    return { cycle: cy, cut: e ? `${e.from} → ${e.to} (imports ${e.names.join(', ') || 'the module'}): move ${e.names.length ? 'those names' : 'it'} to a shared file both can import` : '' };
  });
}

/** Cyclomatic complexity per function, counted from branch keywords in its body. */
export function functionComplexity(text: string): { name: string; cc: number; line: number }[] {
  const out: { name: string; cc: number; line: number }[] = [];
  const re = /(?:function\s+(\w+)\s*\(|(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>|def\s+(\w+)\s*\(|func\s+(?:\([^)]*\)\s*)?(\w+)\s*\(|(?:public|private|protected|static|\s)+[\w<>[\]]+\s+(\w+)\s*\([^)]*\)\s*\{)/g;
  let m: RegExpExecArray | null;
  const starts: { name: string; idx: number }[] = [];
  while ((m = re.exec(text))) { const name = m[1] || m[2] || m[3] || m[4] || m[5]; if (!/^(if|for|while|switch|catch|return|else|new|function)$/.test(name)) starts.push({ name, idx: m.index }); }
  starts.forEach((s, i) => {
    const body = text.slice(s.idx, i + 1 < starts.length ? starts[i + 1].idx : text.length).slice(0, 6000);
    const cc = 1 + (body.match(/\b(if|elif|for|while|case|catch|except)\b|&&|\|\||\?\s*[^:.?]/g) || []).length;
    out.push({ name: s.name, cc, line: text.slice(0, s.idx).split('\n').length });
  });
  return out.sort((x, y) => y.cc - x.cc);
}

/** Exported names no other file imports (entry points and tests excluded). */
export function deadExports(a: Analysis): { path: string; name: string }[] {
  const used = new Set<string>();
  for (const e of a.edges) for (const n of e.names) used.add(e.to + '#' + n);
  const importedAll = new Set(a.edges.filter((e) => !e.names.length).map((e) => e.to));
  return a.files.filter((f) => f.isCode && !f.isTest && !(a.metrics.get(f.path) || { entry: false }).entry && !importedAll.has(f.path)).flatMap((f) => f.exports.filter((n) => n !== 'default' && !used.has(f.path + '#' + n)).map((name) => ({ path: f.path, name }))).slice(0, 60);
}

/** Files that import `path`, directly or through others (the impact of changing it). */
export function impactOf(a: Analysis, path: string): string[] {
  const rev = new Map<string, string[]>();
  for (const e of a.edges) rev.set(e.to, [...(rev.get(e.to) || []), e.from]);
  const seen = new Set<string>();
  const q = [path];
  while (q.length) for (const p of rev.get(q.shift()!) || []) if (!seen.has(p)) { seen.add(p); q.push(p); }
  return [...seen].sort();
}

/** Callers or callees of a file up to `depth` hops (import edges), as indented lines. */
export function callTree(a: Analysis, root: string, dir: 'callers' | 'callees', depth: number): string[] {
  const next = (p: string) => (dir === 'callees' ? a.edges.filter((e) => e.from === p).map((e) => e.to) : a.edges.filter((e) => e.to === p).map((e) => e.from));
  const out: string[] = [];
  const walk = (p: string, d: number, seen: Set<string>) => { out.push('  '.repeat(d) + p); if (d >= depth) return; for (const n of next(p)) if (!seen.has(n)) walk(n, d + 1, new Set([...seen, n])); };
  walk(root, 0, new Set([root]));
  return out.slice(0, 200);
}

/** Order to read the code: entry points first, then by fan-in (most depended on), tests last. */
export function readingOrder(a: Analysis): string[] {
  return a.files.filter((f) => f.isCode).slice().sort((x, y) => { const mx = a.metrics.get(x.path)!; const my = a.metrics.get(y.path)!; return Number(my.entry) - Number(mx.entry) || Number(x.isTest) - Number(y.isTest) || my.fanIn - mx.fanIn; }).map((f) => f.path).slice(0, 15);
}

export const DEFAULT_RULES = 'UI !-> Data\nUI !-> Server\nShared !-> UI\nData !-> UI';

/** Layer rules ("UI !-> Data") and the import edges that break them. */
export function violations(a: Analysis, rules: string): { rule: string; from: string; to: string }[] {
  const rs = rules.split('\n').map((l) => /^\s*(\w+)\s*!->\s*(\w+)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m);
  const out: { rule: string; from: string; to: string }[] = [];
  for (const e of a.edges) { const lf = layerOf(e.from); const lt = layerOf(e.to); for (const r of rs) if (lf === r[1] && lt === r[2]) out.push({ rule: `${r[1]} must not import ${r[2]}`, from: e.from, to: e.to }); }
  return out.slice(0, 80);
}

/** C4 container diagram (Mermaid) from layers, packages with external effects and the edges between layers. */
export function c4(a: Analysis, name: string): string {
  const layers = [...new Set(a.files.filter((f) => f.isCode && !f.isTest).map((f) => layerOf(f.path)))];
  const links = new Map<string, number>();
  for (const e of a.edges) { const k = `${layerOf(e.from)}>${layerOf(e.to)}`; if (layerOf(e.from) !== layerOf(e.to)) links.set(k, (links.get(k) || 0) + 1); }
  const effects = new Set(a.files.flatMap((f) => f.effects));
  return ['C4Container', `  title ${name}`, '  Person(user, "User")', `  System_Boundary(app, "${name}") {`, ...layers.map((l) => `    Container(${l.toLowerCase()}, "${l}", "${a.files.filter((f) => layerOf(f.path) === l).length} files")`), '  }', ...(effects.has('db') ? ['  ContainerDb(db, "Database")'] : []), ...(effects.has('http') ? ['  System_Ext(ext, "External APIs")'] : []), ...(effects.has('llm') ? ['  System_Ext(llm, "LLM provider")'] : []), ...(layers.includes('UI') ? ['  Rel(user, ui, "uses")'] : []), ...[...links].map(([k, n]) => { const [f, t] = k.split('>'); return `  Rel(${f.toLowerCase()}, ${t.toLowerCase()}, "${n} imports")`; }), ...(effects.has('db') ? [`  Rel(${layers.includes('Data') ? 'data' : layers.includes('Server') ? 'server' : layers[0].toLowerCase()}, db, "reads / writes")`] : [])].join('\n');
}

/** Licences and duplicate versions from package-lock.json (v2/v3). */
export function lockfileFacts(text: string): { licences: Map<string, string[]>; duplicates: { name: string; versions: string[] }[] } {
  const licences = new Map<string, string[]>();
  const versions = new Map<string, Set<string>>();
  try {
    const j = JSON.parse(text);
    for (const [k, v] of Object.entries<{ version?: string; license?: string }>(j.packages || {})) {
      if (!k) continue;
      const name = k.replace(/^.*node_modules\//, '');
      if (v.license) licences.set(v.license, [...(licences.get(v.license) || []), name]);
      if (v.version) versions.set(name, new Set([...(versions.get(name) || []), v.version]));
    }
  } catch { /* not JSON */ }
  return { licences, duplicates: [...versions].filter(([, s]) => s.size > 1).map(([name, s]) => ({ name, versions: [...s] })) };
}

/** Rough minified size per package (KB) for well-known packages; others are unknown. */
const SIZES: Record<string, number> = { react: 7, 'react-dom': 130, next: 90, vue: 34, lodash: 71, 'lodash-es': 71, moment: 72, dayjs: 7, 'date-fns': 35, axios: 14, zod: 57, express: 210, '@mui/material': 330, rxjs: 45, three: 600, d3: 270, chart: 200, 'chart.js': 200, mermaid: 800, uuid: 3, classnames: 1, clsx: 1, 'framer-motion': 110, redux: 5, '@reduxjs/toolkit': 40, zustand: 3 };
export const sizeOf = (pkg: string): number | null => SIZES[pkg] ?? null;

/** Known vulnerabilities for npm packages from OSV (on request; one query per package). */
export async function osvLookup(pkgs: { name: string; version: string }[]): Promise<{ name: string; ids: string[] }[]> {
  const out: { name: string; ids: string[] }[] = [];
  for (const p of pkgs.slice(0, 25)) {
    try {
      const r = await fetch('https://api.osv.dev/v1/query', { method: 'POST', body: JSON.stringify({ package: { name: p.name, ecosystem: 'npm' }, version: p.version.replace(/^[\^~>=<\s]+/, '') }) });
      const j = await r.json();
      if (j.vulns && j.vulns.length) out.push({ name: p.name, ids: j.vulns.map((v: { id: string }) => v.id).slice(0, 5) });
    } catch { /* offline */ }
  }
  return out;
}

/** Latest versions from the npm registry (on request). */
export async function latestVersions(names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(names.slice(0, 30).map(async (n) => { try { const r = await fetch(`https://registry.npmjs.org/${n.replace('/', '%2F')}/latest`); if (r.ok) out.set(n, (await r.json()).version); } catch { /* offline */ } }));
  return out;
}

/** Per-file line coverage from an lcov report. */
export function lcovCoverage(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const rec of text.split('end_of_record')) { const sf = /SF:(.+)/.exec(rec); const lf = /LF:(\d+)/.exec(rec); const lh = /LH:(\d+)/.exec(rec); if (sf && lf && +lf[1]) out.set(sf[1].trim(), Math.round((+lh![1] / +lf[1]) * 100)); }
  return out;
}

/** CODEOWNERS rules → owner of a path (last match wins, like GitHub). */
export function ownerOf(codeowners: string, path: string): string {
  let owner = '';
  for (const l of codeowners.split('\n')) {
    const m = /^\s*(\S+)\s+(.+)$/.exec(l);
    if (!m || l.trim().startsWith('#')) continue;
    const g = m[1].replace(/^\//, '');
    const re = new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + (g.endsWith('/') ? '' : '($|/)'));
    if (g === '*' || re.test(path)) owner = m[2].trim();
  }
  return owner;
}

/** 0–100 health with reasons: cycles, god files, orphans, dead exports, complexity, tests. */
export function health(a: Analysis): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 100;
  const code = a.files.filter((f) => f.isCode && !f.isTest);
  if (a.cycles.length) { score -= Math.min(25, a.cycles.length * 8); reasons.push(`${a.cycles.length} import cycle${a.cycles.length === 1 ? '' : 's'}`); }
  const gods = godFiles(a).length;
  if (gods) { score -= Math.min(15, gods * 4); reasons.push(`${gods} file${gods === 1 ? '' : 's'} with very high coupling`); }
  const dead = deadExports(a).length;
  if (dead) { score -= Math.min(15, Math.round(dead / 3)); reasons.push(`${dead} unused export${dead === 1 ? '' : 's'}`); }
  const hard = code.filter((f) => f.complexity > 20).length;
  if (hard) { score -= Math.min(20, hard * 3); reasons.push(`${hard} complex file${hard === 1 ? '' : 's'} (complexity over 20)`); }
  const tests = a.files.filter((f) => f.isTest).length;
  if (!tests) { score -= 15; reasons.push('no test files'); }
  else if (tests / Math.max(1, code.length) < 0.2) { score -= 8; reasons.push('few tests for the amount of code'); }
  return { score: Math.max(0, score), reasons: reasons.length ? reasons : ['No structural problems found'] };
}

/* ───────────── page values ───────────── */

const TREND_KEY = 'opendevv.extras.codeviz.trend';
const VIEWS_KEY = 'opendevv.extras.codeviz.views';
class Plus {
  folder = '';
  layer = '';
  lang = '';
  search = '';
  pathFrom = '';
  pathTo = '';
  dir: 'callers' | 'callees' = 'callees';
  depth = 3;
  rules = DEFAULT_RULES;
  lock = '';
  osv: { name: string; ids: string[] }[] | null = null;
  latest: Map<string, string> | null = null;
  busy = '';
  coverage = new Map<string, number>();
  owners = '';
  pinned = new Set<string>();
  compareTo: Analysis | null = null;
  out = '';
  outTitle = '';
}
const STATE = new WeakMap<CodeVizController, Plus>();
const plusOf = (c: CodeVizController) => { let p = STATE.get(c); if (!p) { p = new Plus(); STATE.set(c, p); } return p; };

export function codeVizPlus(c: CodeVizController) {
  const x = plusOf(c);
  const changed = () => c.changedNow();
  const a = c.analysis;
  if (!a) return { cvHas: false };
  const show = (t: string, s: string) => { x.outTitle = t; x.out = s; changed(); };
  const proj = (c as unknown as { proj?: { project?: { name: string; files: { path: string; text: string }[] } | null } }).proj;
  const files = proj && proj.project ? proj.project.files : [];
  const text = (p: string) => files.find((f) => f.path === p)?.text || '';
  const sel = c.selected || '';
  const h = health(a);
  let trend: { at: number; score: number }[] = [];
  try { const all = JSON.parse(localStorage.getItem(TREND_KEY) || '{}'); trend = all[a.project] || []; if (!trend.length || trend[trend.length - 1].score !== h.score) { trend = [...trend, { at: Date.now(), score: h.score }].slice(-20); all[a.project] = trend; localStorage.setItem(TREND_KEY, JSON.stringify(all)); } } catch { /* storage */ }
  const shown = a.files.filter((f) => (!x.folder || folderOf(f.path).startsWith(x.folder)) && (!x.layer || layerOf(f.path) === x.layer) && (!x.lang || f.lang === x.lang) && (!x.search || f.path.toLowerCase().includes(x.search.toLowerCase())));
  const cl = clusters(a);
  const hot = a.files.filter((f) => f.isCode).map((f) => ({ path: f.path, score: Math.round(f.loc / 50 + f.complexity + 2 * (a.metrics.get(f.path)?.fanIn || 0)) })).sort((p, q) => q.score - p.score).slice(0, 10);
  const fnc = sel ? functionComplexity(text(sel)).slice(0, 12) : [];
  const dh = files.length ? docHealth(files.map((f) => ({ path: f.path, text: f.text }))) : null;
  const pkgs = a.packages.filter((p) => p.kind === 'runtime' || p.kind === 'dev');
  const lf = x.lock ? lockfileFacts(x.lock) : null;
  const monorepo = [...new Set(a.files.map((f) => f.pkg).filter(Boolean))];
  const langs = [...new Set(a.files.map((f) => f.lang))];
  const views = (() => { try { return JSON.parse(localStorage.getItem(VIEWS_KEY) || '[]') as { name: string; folder: string; layer: string; lang: string; search: string; pinned: string[] }[]; } catch { return []; } })();
  return {
    cvHas: true,
    cvHealth: `Health ${h.score}/100`, cvHealthWhy: h.reasons.join(' · '), cvHero: h.score >= 80 ? 'done' : h.score < 50 ? 'failed' : 'idle',
    cvTrend: trend.map((t, i) => ({ key: String(i), h: Math.max(3, Math.round(t.score / 2)) + 'px', title: `${new Date(t.at).toLocaleString()}: ${t.score}` })), cvHasTrend: trend.length > 1,
    cvFolder: x.folder, onCvFolder: (e: Ev) => { x.folder = e.target.value; changed(); },
    cvFolders: [...new Set(a.files.map((f) => folderOf(f.path)))].sort().map((f) => ({ key: f, label: f })),
    cvLayer: x.layer, onCvLayer: (e: Ev) => { x.layer = e.target.value; changed(); }, cvLayers: ['UI', 'State', 'Services', 'Server', 'Data', 'Shared', 'Tests', 'Other'].map((l) => ({ key: l, label: l })),
    cvLang: x.lang, onCvLang: (e: Ev) => { x.lang = e.target.value; changed(); }, cvLangs: langs.map((l) => ({ key: l, label: l })),
    cvSearch: x.search, onCvSearch: (e: Ev) => { x.search = e.target.value; changed(); },
    cvShown: shown.slice(0, 120).map((f) => { const m = a.metrics.get(f.path); const cov = x.coverage.get(f.path); return { key: f.path, path: f.path, facts: `${layerOf(f.path)} · ${f.lang} · ${f.loc} lines · complexity ${f.complexity} · in ${m?.fanIn ?? 0} / out ${m?.fanOut ?? 0}${cov != null ? ` · coverage ${cov}%` : ''}${x.owners ? ` · ${ownerOf(x.owners, f.path) || 'no owner'}` : ''}`, pinned: x.pinned.has(f.path), pin: x.pinned.has(f.path) ? '★' : '☆', onPin: () => { if (x.pinned.has(f.path)) x.pinned.delete(f.path); else x.pinned.add(f.path); changed(); }, onPick: () => c.select(f.path) }; }),
    cvShownLine: `${shown.length} of ${a.files.length} files`,
    cvSaveView: () => { const name = x.search || x.folder || x.layer || 'View'; try { localStorage.setItem(VIEWS_KEY, JSON.stringify([{ name, folder: x.folder, layer: x.layer, lang: x.lang, search: x.search, pinned: [...x.pinned] }, ...views].slice(0, 12))); } catch { /* quota */ } changed(); },
    cvViews: views.map((v, i) => ({ key: String(i), label: v.name, onClick: () => { Object.assign(x, { folder: v.folder, layer: v.layer, lang: v.lang, search: v.search }); x.pinned = new Set(v.pinned); changed(); } })),
    cvPathFrom: x.pathFrom, onCvPathFrom: (e: Ev) => { x.pathFrom = e.target.value; changed(); }, cvPathTo: x.pathTo, onCvPathTo: (e: Ev) => { x.pathTo = e.target.value; changed(); },
    onCvPath: () => { const p = pathBetween(a, x.pathFrom, x.pathTo); show('Path between two files', p.length ? p.join('\n  → ') : 'No import path connects them.'); },
    onCvClusters: () => show('Clusters', [...cl].map(([k, v], i) => `Cluster ${i + 1} (${v.length} files, around ${k}):\n  ${v.join('\n  ')}`).join('\n\n') || 'No clusters.'),
    cvGods: godFiles(a).slice(0, 8).map((g) => ({ key: g.path, text: `${g.path}: ${g.fanIn} in, ${g.fanOut} out` })),
    cvCycles: cycleBreaks(a).slice(0, 8).map((b, i) => ({ key: String(i), text: `${b.cycle.join(' → ')} · break: ${b.cut}` })),
    cvHot: hot.map((y) => ({ key: y.path, text: `${y.path} · ${y.score}` })),
    cvFns: fnc.map((f) => ({ key: f.name + f.line, text: `${f.name}() line ${f.line}: complexity ${f.cc}`, fg: f.cc > 10 ? 'var(--e-red-ink)' : f.cc > 5 ? 'var(--e-amber-ink)' : 'var(--e-text-2)' })),
    cvSel: sel,
    cvDirs: (['callers', 'callees'] as const).map((d) => ({ key: d, label: d === 'callers' ? 'Callers' : 'Callees', on: x.dir === d, onClick: () => { x.dir = d; changed(); } })),
    cvDepth: String(x.depth), onCvDepth: (e: Ev) => { x.depth = Math.max(1, Math.min(8, +e.target.value || 3)); changed(); },
    onCvTree: () => sel && show(`${x.dir === 'callers' ? 'Callers' : 'Callees'} of ${sel}`, callTree(a, sel, x.dir, x.depth).join('\n')),
    onCvImpact: () => { if (!sel) return; const im = impactOf(a, sel); show(`Impact of changing ${sel}`, im.length ? `${im.length} files import it directly or indirectly:\n${im.join('\n')}` : 'Nothing imports it.'); },
    onCvDead: () => show('Unused exports', deadExports(a).map((d) => `${d.path}: ${d.name}`).join('\n') || 'None found.'),
    onCvReading: () => show('Reading order for new contributors', readingOrder(a).map((p, i) => `${i + 1}. ${p}`).join('\n')),
    cvRules: x.rules, onCvRules: (e: Ev) => { x.rules = e.target.value; changed(); },
    cvViolations: violations(a, x.rules).slice(0, 20).map((v, i) => ({ key: String(i), text: `${v.rule}: ${v.from} → ${v.to}` })), cvViolationsLine: `${violations(a, x.rules).length} layer violations`,
    onCvC4: () => show('C4 container diagram (Mermaid)', c4(a, a.project)),
    onCvJson: () => downloadText('codeviz-graph.json', JSON.stringify({ project: a.project, files: a.files.map((f) => ({ path: f.path, layer: layerOf(f.path), lang: f.lang, loc: f.loc, complexity: f.complexity, ...a.metrics.get(f.path) })), edges: a.edges }, null, 2), 'application/json'),
    cvLock: x.lock ? `${x.lock.length.toLocaleString('en-US')} characters` : '', onCvLock: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (f) x.lock = await f.text(); e.target.value = ''; changed(); },
    cvLicences: lf ? [...lf.licences].sort((p, q) => q[1].length - p[1].length).map(([l, n]) => ({ key: l, text: `${l}: ${n.length}`, fg: /GPL|AGPL|SSPL/i.test(l) ? 'var(--e-red-ink)' : 'var(--e-text-2)' })) : [],
    cvDupVersions: lf ? lf.duplicates.slice(0, 20).map((d) => ({ key: d.name, text: `${d.name}: ${d.versions.join(', ')}` })) : [],
    cvUnused: pkgs.filter((p) => p.status === 'unused').map((p) => ({ key: p.name, text: p.name })),
    cvSizes: pkgs.filter((p) => p.kind === 'runtime').map((p) => ({ key: p.name, text: `${p.name}: ${sizeOf(p.name) != null ? '~' + sizeOf(p.name) + ' KB min' : 'size unknown'}` })),
    onCvOsv: async () => { x.busy = 'osv'; changed(); const pj = files.find((f) => /(^|\/)package\.json$/.test(f.path)); let deps: Record<string, string> = {}; try { deps = JSON.parse(pj ? pj.text : '{}').dependencies || {}; } catch { /* bad json */ } x.osv = await osvLookup(Object.entries(deps).map(([name, version]) => ({ name, version }))); x.busy = ''; changed(); },
    cvOsv: x.osv ? (x.osv.length ? x.osv.map((o) => `${o.name}: ${o.ids.join(', ')}`).join('\n') : 'No known vulnerabilities for the declared versions.') : '',
    onCvLatest: async () => { x.busy = 'latest'; changed(); x.latest = await latestVersions(pkgs.map((p) => p.name)); x.busy = ''; changed(); },
    cvLatest: x.latest ? (() => { const pj = files.find((f) => /(^|\/)package\.json$/.test(f.path)); let deps: Record<string, string> = {}; try { const j = JSON.parse(pj ? pj.text : '{}'); deps = { ...(j.dependencies || {}), ...(j.devDependencies || {}) }; } catch { /* bad json */ } return [...x.latest].filter(([n, v]) => deps[n] && !deps[n].replace(/^[\^~]/, '').startsWith(v.split('.')[0] + '.')).map(([n, v]) => `${n}: ${deps[n]} → ${v}`).join('\n') || 'Everything is on the latest major version.'; })() : '',
    cvBusy: x.busy,
    onCvCoverage: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (f) { x.coverage = lcovCoverage(await f.text()); c.changedNow(); } e.target.value = ''; },
    cvDocHealth: dh ? `Doc health: ${Math.round((dh as unknown as { pct?: number }).pct ?? 0)}% of public symbols documented` : '',
    cvOwners: x.owners, onCvOwners: (e: Ev) => { x.owners = e.target.value; changed(); },
    cvMono: monorepo.map((p) => ({ key: p, text: `${p}: ${a.files.filter((f) => f.pkg === p).length} files, ${a.edges.filter((e) => a.byPath.get(e.from)?.pkg === p && a.byPath.get(e.to)?.pkg && a.byPath.get(e.to)?.pkg !== p).length} imports into other packages` })), cvHasMono: monorepo.length > 1,
    cvLangEdges: langs.map((l) => ({ key: l, text: `${l}: ${a.files.filter((f) => f.lang === l).length} files, ${a.edges.filter((e) => a.byPath.get(e.from)?.lang === l).length} resolved imports` })),
    onCvCompare: () => { if (!x.compareTo) { x.compareTo = a; c.flash = 'This analysis is kept. Open another project and press Compare again.'; changed(); return; } const b = x.compareTo; const row = (n: string, p: number, q: number) => `| ${n} | ${p} | ${q} |`; show('Two projects', ['| | Earlier | This |', '| --- | --- | --- |', row('Files', b.files.length, a.files.length), row('Imports', b.edges.length, a.edges.length), row('Cycles', b.cycles.length, a.cycles.length), row('Max depth', b.maxDepth, a.maxDepth), row('Health', health(b).score, h.score), row('Packages', b.packages.length, a.packages.length)].join('\n')); x.compareTo = null; },
    onCvSummary: () => sendToAICoding(`CodeViz summary of ${a.project}: ${a.files.length} files, ${a.edges.length} imports, ${a.cycles.length} cycles, health ${h.score}/100 (${h.reasons.join('; ')}). Hotspots: ${hot.slice(0, 5).map((y) => y.path).join(', ')}. Reading order: ${readingOrder(a).slice(0, 6).join(', ')}.`),
    onCvTour: () => c.ask(`Write an onboarding tour of this codebase for a new developer: 6 to 8 stops in this order (${readingOrder(a).slice(0, 8).join(', ')}), one paragraph each on what the file does and what to look at.`, 'Onboarding tour'),
    onCvAskNode: () => sel && c.ask(`About ${sel}: what does it do, who depends on it (${impactOf(a, sel).slice(0, 8).join(', ') || 'nothing'}), and what is risky to change?`, `About ${sel}`),
    onCvPresent: () => { const el = document.querySelector('[aria-label="Code graph"]') || document.querySelector('svg'); const t = el && (el.closest('section') || el.parentElement); if (t && (t as HTMLElement).requestFullscreen) (t as HTMLElement).requestFullscreen(); },
    onCvPrint: () => window.print(),
    cvOut: x.out, cvOutTitle: x.outTitle, cvHasOut: !!x.out, onCvOutClose: () => { x.out = ''; changed(); }, onCvCopyOut: () => c.copy(x.out),
  };
}
