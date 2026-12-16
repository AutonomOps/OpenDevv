/**
 * opendevv-graph/analysis.ts
 *
 * Whole-graph analysis, deterministic and model-free:
 *   godNodes            the most connected symbols (hubs everything flows through), noise-filtered
 *   surprising          relations that cross subsystems which otherwise barely touch (the "huh?" edges)
 *   suggestedQuestions  questions worth asking this codebase, written from the hubs, bridges and flows
 *   graphReport         GRAPH_REPORT.md: stats, key concepts, subsystems, surprises, flows, checks, questions
 *   wikiPages           one Markdown page per cluster (files, key symbols, entry points, flows, neighbours)
 *   areaSkills          one SKILL.md per cluster, the way code graph generates area skills for agents
 *   where               token-cheap `path:line` answers (knowledge graph terse lookups)
 *   tokenBenchmark      tokens a graph answer costs against reading the files it summarises
 * Original implementation; behaviour modelled on knowledge graph analyze/report/wiki/terse/benchmark and code graph
 * `--skills`.
 */
import type { CodeGraph } from './indexer';
import type { GraphNode } from './types';
import { check, findSymbols, query } from './api';
import { tagCounts, tagOf } from './provenance';

const REL = ['CALLS', 'IMPORTS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES'];
/** Names that are hubs only because every file uses them (framework and runtime plumbing). */
const NOISE = new Set(['constructor', 'render', 'toString', 'valueOf', 'main', 'index', 'init', 'setup', 'get', 'set', 'log', 'emit', 'on', 'off', 'then', 'map', 'filter', 'push', 'require', 'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', '__init__', 'String', 'Error', 'Object', 'Array', 'Promise', 'JSON', 'Math', 'Date']);
const isSym = (n?: GraphNode): boolean => !!n && n.kind !== 'File' && n.kind !== 'Folder';
const at = (n: GraphNode): string => (n.line ? `${n.file}:${n.line}` : n.kind === 'File' ? n.id : n.file);
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'area';

export interface Hub {
  id: string;
  name: string;
  kind: string;
  at: string;
  degree: number;
  callers: number;
  community: string;
}

/** Most connected symbols; test files and framework plumbing excluded. */
export function godNodes(g: CodeGraph, n = 10): Hub[] {
  const comm = new Map(g.communities.map((c) => [c.id, c.label]));
  const out: Hub[] = [];
  for (const node of g.nodes.values()) {
    if (!isSym(node) || NOISE.has(node.name.split('.').pop()!) || g.facts.get(node.file)?.isTest) continue;
    const inc = (g.inc.get(node.id) || []).filter((e) => REL.includes(e.type));
    const outE = (g.out.get(node.id) || []).filter((e) => REL.includes(e.type));
    const degree = inc.length + outE.length;
    if (degree < 2) continue;
    out.push({ id: node.id, name: node.name, kind: node.kind, at: at(node), degree, callers: inc.length, community: node.community != null ? comm.get(node.community) || '' : '' });
  }
  return out.sort((a, b) => b.degree - a.degree || b.callers - a.callers || a.name.localeCompare(b.name)).slice(0, n);
}

export interface Surprise {
  from: string;
  to: string;
  fromName: string;
  toName: string;
  rel: string;
  tag: string;
  at: string;
  why: string;
  score: number;
}

/**
 * Relations between subsystems that rarely talk: score = rarity of the community pair × edge confidence, with a
 * bonus when the two ends sit in different top-level folders.
 */
export function surprising(g: CodeGraph, n = 10): Surprise[] {
  const pair = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const count = new Map<string, number>();
  const cands: { e: (typeof g.edges)[number]; a: GraphNode; b: GraphNode; key: string }[] = [];
  for (const e of g.edges) {
    if (!REL.includes(e.type) || e.type === 'IMPORTS') continue;
    const a = g.nodes.get(e.from);
    const b = g.nodes.get(e.to);
    if (!isSym(a) || !isSym(b) || a!.community == null || b!.community == null || a!.community === b!.community) continue;
    const key = pair(a!.community!, b!.community!);
    count.set(key, (count.get(key) || 0) + 1);
    cands.push({ e, a: a!, b: b! , key });
  }
  const top = (p: string): string => p.split('/')[0];
  const label = new Map(g.communities.map((c) => [c.id, c.label]));
  const seen = new Set<string>();
  return cands
    .map(({ e, a, b, key }) => {
      const t = tagOf(e);
      const far = top(a.file || a.id) !== top(b.file || b.id);
      const score = (1 / (count.get(key) || 1)) * t.score * (far ? 1.5 : 1);
      return {
        from: a.id,
        to: b.id,
        fromName: a.name,
        toName: b.name,
        rel: e.type.toLowerCase(),
        tag: t.tag,
        at: a.line ? `${a.file}:${a.line}` : a.id,
        why: `${label.get(a.community!) || a.community} ↔ ${label.get(b.community!) || b.community}: ${count.get(key)} relation${count.get(key)! > 1 ? 's' : ''} between them${far ? ', different top-level folders' : ''}`,
        score: Math.round(score * 1000) / 1000,
      };
    })
    .sort((x, y) => y.score - x.score || x.fromName.localeCompare(y.fromName))
    .filter((s) => {
      const k = s.from + '>' + s.to;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, n);
}

/** Questions worth asking, grounded in the graph (hubs, bridges, flows, routes, clusters). */
export function suggestedQuestions(g: CodeGraph, n = 8): string[] {
  const qs: string[] = [];
  const hubs = godNodes(g, 4);
  const sur = surprising(g, 3);
  if (hubs[0]) qs.push(`What depends on ${hubs[0].name}, and what breaks if I change it?`);
  if (sur[0]) qs.push(`Why does ${sur[0].fromName} ${sur[0].rel.replace(/s$/, '')} ${sur[0].toName}?`);
  const route = [...g.nodes.values()].find((x) => x.kind === 'Route');
  if (route) qs.push(`What happens when a request hits ${route.name}?`);
  const flow = g.processes[0];
  if (flow) qs.push(`Walk me through the ${flow.name} flow step by step.`);
  if (hubs[1]) qs.push(`Which tests cover ${hubs[1].name}?`);
  if (g.communities[0] && g.communities[1]) qs.push(`How does ${g.communities[0].label} connect to ${g.communities[1].label}?`);
  if (hubs[2]) qs.push(`Explain ${hubs[2].name} and where it is used.`);
  qs.push('Where are the riskiest parts of this codebase to change?');
  if (sur[1]) qs.push(`Show the path from ${sur[1].fromName} to ${sur[1].toName}.`);
  return [...new Set(qs)].slice(0, n);
}

/** GRAPH_REPORT.md for the repository. */
export function graphReport(g: CodeGraph): string {
  const tags = tagCounts(g);
  const hubs = godNodes(g, 12);
  const sur = surprising(g, 10);
  const chk = check(g).data;
  const L: string[] = [];
  L.push(`# ${g.repoName}: graph report`, '');
  L.push(`${g.stats.files} files · ${g.stats.symbols} symbols · ${g.stats.edges} relations · ${g.communities.length} subsystems · ${g.processes.length} execution flows · built ${new Date(g.builtAt || Date.now()).toISOString()}`, '');
  L.push(`Relations by provenance: ${tags.EXTRACTED} EXTRACTED · ${tags.INFERRED} INFERRED · ${tags.AMBIGUOUS} AMBIGUOUS`, '');
  L.push('## Key concepts (most connected)', '');
  hubs.forEach((h, i) => L.push(`${i + 1}. **${h.name}** (${h.kind}) \`${h.at}\`: ${h.degree} relations, ${h.callers} incoming${h.community ? ` · ${h.community}` : ''}`));
  L.push('', '## Subsystems', '');
  g.communities.slice(0, 16).forEach((c) => L.push(`- **${c.label}**: ${c.members.length} symbols in ${c.files.length} files, cohesion ${c.cohesion}`));
  L.push('', '## Surprising connections', '');
  if (!sur.length) L.push('None: subsystems only meet where expected.');
  sur.forEach((s) => L.push(`- ${s.fromName} --${s.rel}--> ${s.toName} [${s.tag}] \`${s.at}\` (${s.why})`));
  L.push('', '## Execution flows', '');
  g.processes.slice(0, 12).forEach((p) => L.push(`- ${p.name}: ${p.steps.map((id) => g.nodes.get(id)?.name || id).join(' → ')}`));
  L.push('', '## Structural checks', '');
  L.push(`- Import cycles: ${chk.cycles.length}${chk.cycles[0] ? ` (e.g. ${chk.cycles[0].slice(0, 4).join(' → ')})` : ''}`);
  L.push(`- Orphan files: ${chk.orphans.length}`, `- Unresolved calls: ${chk.unresolved} · ambiguous: ${chk.ambiguous}`);
  if (chk.hotspots.length) L.push(`- Hotspots: ${chk.hotspots.slice(0, 6).join(', ')}`);
  L.push('', '## Suggested questions', '');
  suggestedQuestions(g, 8).forEach((q) => L.push(`- ${q}`));
  return L.join('\n');
}

export interface WikiPage {
  slug: string;
  title: string;
  md: string;
}

/** One wiki page per subsystem. */
export function wikiPages(g: CodeGraph, max = 24): WikiPage[] {
  return g.communities.slice(0, max).map((c) => {
    const members = c.members.map((id) => g.nodes.get(id)).filter(Boolean) as GraphNode[];
    const ranked = members
      .map((m) => ({ m, d: (g.inc.get(m.id) || []).filter((e) => REL.includes(e.type)).length }))
      .sort((a, b) => b.d - a.d)
      .slice(0, 14);
    const entries = members.filter((m) => m.exported && (g.inc.get(m.id) || []).some((e) => {
      const o = g.nodes.get(e.from);
      return REL.includes(e.type) && o && o.community !== c.id;
    }));
    const neighbours = new Map<string, number>();
    for (const m of members)
      for (const e of g.out.get(m.id) || []) {
        const o = g.nodes.get(e.to);
        if (o && o.community != null && o.community !== c.id && REL.includes(e.type)) {
          const lab = g.communities.find((x) => x.id === o.community)?.label || String(o.community);
          neighbours.set(lab, (neighbours.get(lab) || 0) + 1);
        }
      }
    const flows = g.processes.filter((p) => p.steps.some((s) => c.members.includes(s))).slice(0, 6);
    const L = [`# ${c.label}`, '', `${members.length} symbols in ${c.files.length} files · cohesion ${c.cohesion}`, '', '## Files', ''];
    c.files.slice(0, 30).forEach((f) => L.push(`- \`${f}\``));
    L.push('', '## Key symbols', '');
    ranked.forEach(({ m, d }) => L.push(`- **${m.name}** (${m.kind}) \`${at(m)}\` · ${d} callers${m.doc ? ` · ${m.doc}` : ''}`));
    if (entries.length) {
      L.push('', '## Entry points (used from other subsystems)', '');
      entries.slice(0, 10).forEach((m) => L.push(`- ${m.name} \`${at(m)}\``));
    }
    if (flows.length) {
      L.push('', '## Flows through this subsystem', '');
      flows.forEach((p) => L.push(`- ${p.name}: ${p.steps.map((id) => g.nodes.get(id)?.name || id).join(' → ')}`));
    }
    if (neighbours.size) {
      L.push('', '## Depends on', '');
      [...neighbours].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([lab, k]) => L.push(`- ${lab} (${k} relations)`));
    }
    return { slug: slug(c.label), title: c.label, md: L.join('\n') };
  });
}

/** SKILL.md per subsystem so a coding agent loads the right area knowledge (code graph `--skills`). */
export function areaSkills(g: CodeGraph, max = 16): { name: string; md: string }[] {
  return wikiPages(g, max).map((p) => {
    const name = `opendevv-area-${p.slug}`;
    const body = p.md.replace(/^# .*\n/, '');
    return { name, md: `---\nname: ${name}\ndescription: Working in the ${p.title} area of ${g.repoName}: key files, entry points, flows and cross-area connections from OpenDevv-Graph.\n---\n\n# ${p.title}\n${body}\n\n## Before you change code here\n\n1. graph_impact on the symbol you will change.\n2. graph_affected for the tests to run.\n3. graph_path when the change must reach another area.\n` };
  });
}

/** Token-cheap lookups: one `path:line` per match. */
export function where(g: CodeGraph, name: string, limit = 12): string {
  const hits = findSymbols(g, name, limit);
  if (!hits.length) return `no match for ${name}`;
  return hits.map((n) => `${at(n)}  ${n.kind} ${n.name}`).join('\n');
}

export interface Benchmark {
  question: string;
  corpusTokens: number;
  answerTokens: number;
  ratio: number;
}

/**
 * How many tokens a graph answer costs against reading the files it draws on (4 bytes ≈ 1 token). `corpusTokens`
 * counts the files the ranked answer names; `fullTokens` counts the whole indexed repository.
 */
export function tokenBenchmark(g: CodeGraph, questions?: string[]): { rows: Benchmark[]; fullTokens: number; avgRatio: number } {
  const size = new Map(g.files.map((f) => [f.path, f.size]));
  const fullTokens = Math.round([...g.facts.keys()].reduce((s, p) => s + (size.get(p) || 0), 0) / 4);
  const qs = questions && questions.length ? questions : suggestedQuestions(g, 5);
  const rows = qs.map((q) => {
    const r = query(g, { query: q, limit: 8, maxChars: 5000 });
    const files = r.data.files.map((f) => f.path);
    const corpusTokens = Math.max(1, Math.round(files.reduce((s, p) => s + (size.get(p) || 0), 0) / 4));
    const answerTokens = Math.max(1, Math.round(r.text.length / 4));
    return { question: q, corpusTokens, answerTokens, ratio: Math.round((corpusTokens / answerTokens) * 10) / 10 };
  });
  const avgRatio = rows.length ? Math.round((rows.reduce((s, r) => s + r.ratio, 0) / rows.length) * 10) / 10 : 0;
  return { rows, fullTokens, avgRatio };
}
