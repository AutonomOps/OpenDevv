/**
 * opendevv-graph/provenance.ts
 *
 * "Answers with proof": every relation in OpenDevv-Graph says how it is known, and every answer can be a path you
 * can open.
 *   tagOf        EXTRACTED (read directly from the source), INFERRED (resolution picked a target, scored on a
 *                0.55–0.95 rubric) or AMBIGUOUS (several candidates existed)
 *   edgeLine     the source line a relation was read from (call site, import line, declaration)
 *   rrfQuery     hybrid ranking: Reciprocal Rank Fusion of BM25, personalised PageRank, identifier and path matches
 *                and learned boosts (memory.ts)
 *   proofPath    shortest path between two things over typed edges in either direction; each hop carries its
 *                relation, tag, score and file:line, and the path's confidence is its weakest hop
 *   explain      a node card: where it is, its cluster, degree and tagged connections
 *   subgraph     the scoped subgraph for a question (what Ask Code lights on the left)
 * Original implementation; behaviour modelled on knowledge graph path/explain/query and code graph RRF search.
 */
import type { CodeGraph } from './indexer';
import type { GraphEdge, GraphNode } from './types';
import { findSymbols } from './api';
import { termsOf } from './scan';

export type Tag = 'EXTRACTED' | 'INFERRED' | 'AMBIGUOUS';
export interface Tagged {
  tag: Tag;
  score: number;
}

/** Relations the parser reads directly from the file (no resolution involved). */
const STRUCTURAL = new Set(['CONTAINS', 'DEFINES', 'MEMBER_OF']);
/** Resolution reasons that mean "the source names the target explicitly". */
const EXPLICIT = /^(import|same-file|this-member|self|super|explicit|route|handler|jsx|extends|implements|test-import|named-import|default-import|reexport)/;
const RUBRIC = [0.95, 0.85, 0.75, 0.65, 0.55];

/** How a relation is known. knowledge graph rubric: EXTRACTED = 1.0; INFERRED snapped to 0.95/0.85/0.75/0.65/0.55. */
export function tagOf(e: GraphEdge): Tagged {
  if (STRUCTURAL.has(e.type)) return { tag: 'EXTRACTED', score: 1 };
  if (/ambig/i.test(e.reason) || e.confidence < 0.45) return { tag: 'AMBIGUOUS', score: Math.max(0.3, Math.round(e.confidence * 100) / 100) };
  if (e.confidence >= 0.9 && EXPLICIT.test(e.reason)) return { tag: 'EXTRACTED', score: 1 };
  const snapped = RUBRIC.reduce((best, r) => (Math.abs(r - e.confidence) < Math.abs(best - e.confidence) ? r : best), RUBRIC[0]);
  return { tag: 'INFERRED', score: snapped };
}

/** Counts of each tag over the whole graph (shown in reports and Settings). */
export function tagCounts(g: CodeGraph): Record<Tag, number> {
  const c: Record<Tag, number> = { EXTRACTED: 0, INFERRED: 0, AMBIGUOUS: 0 };
  for (const e of g.edges) c[tagOf(e).tag]++;
  return c;
}

const shortName = (n?: GraphNode): string => (n ? n.name.split('.').pop() || n.name : '');

/** The 1-based source line a relation was read from; falls back to the declaring line. */
export function edgeLine(g: CodeGraph, e: GraphEdge): { file: string; line: number } {
  const from = g.nodes.get(e.from);
  const to = g.nodes.get(e.to);
  if (!from) return { file: '', line: 0 };
  const file = from.kind === 'File' ? from.id : from.file;
  const ff = g.facts.get(file);
  if (ff && to) {
    const tn = shortName(to);
    if (e.type === 'CALLS' || e.type === 'RENDERS') {
      const sym = ff.symbols.find((s) => from.line && s.line === from.line);
      const calls = sym ? sym.calls : from.kind === 'File' ? ff.fileCalls : [];
      const hit = calls.find((c) => c.name === tn);
      if (hit) return { file, line: hit.line };
    }
    if (e.type === 'IMPORTS') {
      const base = (to.kind === 'File' ? to.id : to.file).split('/').pop()!.replace(/\.[^.]+$/, '');
      const hit = ff.imports.find((im) => im.spec.split('/').pop()!.replace(/\.[^.]+$/, '') === base || im.names.some((x) => x.name === tn));
      if (hit) return { file, line: hit.line };
    }
    if (e.type === 'HANDLES') {
      const r = ff.routes.find((x) => from.line && x.line === from.line);
      if (r) return { file, line: r.line };
    }
  }
  if (e.type === 'DEFINES' || e.type === 'MEMBER_OF') return { file: to ? to.file || file : file, line: to ? to.line : 0 };
  return { file, line: from.line || 0 };
}

const fmtAt = (x: { file: string; line: number }): string => (x.line ? `${x.file}:${x.line}` : x.file);

/* ───────────── Reciprocal Rank Fusion ───────────── */

export interface RrfHit {
  id: string;
  score: number;
  why: string[];
}

/**
 * Hybrid ranking. Each signal produces an ordered list; a document's score is Σ 1 / (60 + rank). Stable, needs no
 * tuning and rewards things several signals agree on (the code graph `query` approach, without embeddings).
 */
export function rrfQuery(g: CodeGraph, q: string, o: { limit?: number; seedFiles?: string[]; boost?: Map<string, number> } = {}): RrfHit[] {
  const K = 60;
  const lists: { name: string; ids: string[] }[] = [];
  const terms = termsOf(q);
  const bm = g.search ? g.search.search(terms, 150) : [];
  lists.push({ name: 'text', ids: bm.map((h) => h.id) });
  const idents = (q.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?/g) || []).filter((w) => w.length > 2);
  const named: string[] = [];
  for (const w of idents) if (/[a-z][A-Z]|_|\.|^[A-Z]/.test(w)) for (const n of findSymbols(g, w, 4)) named.push(n.id);
  lists.push({ name: 'name', ids: named });
  const lowTerms = terms.filter((t) => t.length > 2);
  const pathHits = [...g.facts.keys()].filter((p) => lowTerms.some((t) => p.toLowerCase().includes(t))).sort((a, b) => a.length - b.length);
  lists.push({ name: 'path', ids: [...(o.seedFiles || []), ...pathHits].slice(0, 60) });
  const seeds = new Map<string, number>();
  [...bm.slice(0, 14).map((h) => h.id), ...named.slice(0, 6), ...(o.seedFiles || [])].forEach((id, i) => seeds.set(id, Math.max(seeds.get(id) || 0, 20 - i)));
  if (g.rank && seeds.size) {
    const ppr = g.rank.rank(seeds);
    lists.push({ name: 'graph', ids: [...ppr].sort((a, b) => b[1] - a[1]).slice(0, 150).map(([id]) => id) });
  }
  if (o.boost && o.boost.size) lists.push({ name: 'memory', ids: [...o.boost].sort((a, b) => b[1] - a[1]).map(([id]) => id) });
  const acc = new Map<string, RrfHit>();
  for (const l of lists)
    l.ids.forEach((id, r) => {
      if (!g.nodes.has(id)) return;
      const h = acc.get(id) || { id, score: 0, why: [] };
      h.score += 1 / (K + r + 1);
      if (!h.why.includes(l.name)) h.why.push(l.name);
      acc.set(id, h);
    });
  return [...acc.values()]
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, o.limit || 40)
    .map((h) => ({ ...h, score: Math.round(h.score * 10000) / 10000 }));
}

/* ───────────── proof paths ───────────── */

export interface ProofHop {
  from: string;
  to: string;
  rel: string;
  /** '→' the edge points along the path, '←' the path walks it backwards (b uses a). */
  dir: '→' | '←';
  tag: Tag;
  score: number;
  at: string;
}
export interface Proof {
  ok: boolean;
  from: string;
  to: string;
  hops: ProofHop[];
  /** Weakest hop (knowledge graph rule): a chain is only as certain as its least certain link. */
  confidence: number;
  text: string;
}

/**
 * Shortest path between two names over typed edges, walking edges both ways (folders excluded). Breadth-first with
 * neighbours tried strongest-first, so among equally short paths the one with the stronger links tends to win.
 */
export function proofPath(g: CodeGraph, a: string, b: string, o: { maxDepth?: number; types?: string[] } = {}): Proof {
  // prefer a path through behaviour (calls, renders, heritage, handlers, members) before structural hops
  if (!o.types) {
    const sem = proofPath(g, a, b, { ...o, types: ['CALLS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES', 'MEMBER_OF', 'TESTS'] });
    if (sem.ok) return sem;
    o = { ...o, types: ['CALLS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES', 'MEMBER_OF', 'TESTS', 'IMPORTS', 'DEFINES'] };
  }
  const A = findSymbols(g, a, 1)[0];
  const B = findSymbols(g, b, 1)[0];
  const none = (why: string): Proof => ({ ok: false, from: A ? A.id : a, to: B ? B.id : b, hops: [], confidence: 0, text: why });
  if (!A) return none(`No symbol or file matches "${a}".`);
  if (!B) return none(`No symbol or file matches "${b}".`);
  if (A.id === B.id) return { ok: true, from: A.id, to: B.id, hops: [], confidence: 1, text: `${A.name} is ${B.name}.` };
  const allow = o.types ? new Set(o.types) : null;
  const maxDepth = Math.min(10, o.maxDepth || 8);
  const prev = new Map<string, { via: string; e: GraphEdge; dir: '→' | '←' }>();
  const seen = new Set([A.id]);
  let frontier = [A.id];
  for (let d = 0; d < maxDepth && frontier.length && !seen.has(B.id); d++) {
    const next: string[] = [];
    for (const id of frontier) {
      const steps: { to: string; e: GraphEdge; dir: '→' | '←' }[] = [];
      for (const e of g.out.get(id) || []) if (e.type !== 'CONTAINS' && (!allow || allow.has(e.type))) steps.push({ to: e.to, e, dir: '→' });
      for (const e of g.inc.get(id) || []) if (e.type !== 'CONTAINS' && (!allow || allow.has(e.type))) steps.push({ to: e.from, e, dir: '←' });
      steps.sort((x, y) => tagOf(y.e).score - tagOf(x.e).score);
      for (const s of steps) {
        if (seen.has(s.to)) continue;
        seen.add(s.to);
        prev.set(s.to, { via: id, e: s.e, dir: s.dir });
        next.push(s.to);
        if (s.to === B.id) break;
      }
      if (seen.has(B.id)) break;
    }
    frontier = next.slice(0, 4000);
  }
  if (!seen.has(B.id)) return none(`No path within ${maxDepth} hops between ${A.name} and ${B.name}.`);
  const hops: ProofHop[] = [];
  for (let cur = B.id; cur !== A.id; ) {
    const p = prev.get(cur)!;
    const t = tagOf(p.e);
    hops.unshift({ from: p.via, to: cur, rel: p.e.type.toLowerCase(), dir: p.dir, tag: t.tag, score: t.score, at: fmtAt(edgeLine(g, p.e)) });
    cur = p.via;
  }
  const confidence = Math.min(...hops.map((h) => h.score));
  const name = (id: string): string => g.nodes.get(id)?.name || id;
  const lines = [`Path ${A.name} → ${B.name} (${hops.length} hop${hops.length > 1 ? 's' : ''}, confidence ${confidence}, the weakest hop):`];
  hops.forEach((h, i) => lines.push(`  ${i + 1}. ${name(h.from)} ${h.dir === '→' ? `--${h.rel}-->` : `<--${h.rel}--`} ${name(h.to)}  [${h.tag}${h.tag === 'EXTRACTED' ? '' : ' ' + h.score}] ${h.at}`));
  return { ok: true, from: A.id, to: B.id, hops, confidence, text: lines.join('\n') };
}

/* ───────────── explain ───────────── */

export interface Explained {
  node: GraphNode | null;
  community: string;
  degree: number;
  connections: { dir: '→' | '←'; rel: string; other: string; name: string; tag: Tag; score: number; at: string }[];
  text: string;
}

/** knowledge graph node card: source, community, degree and every connection with its tag. */
export function explain(g: CodeGraph, name: string, max = 40): Explained {
  const n = findSymbols(g, name, 1)[0];
  if (!n) return { node: null, community: '', degree: 0, connections: [], text: `No symbol or file matches "${name}".` };
  const comm = n.community != null ? g.communities.find((c) => c.id === n.community) : undefined;
  const conns: Explained['connections'] = [];
  for (const e of g.out.get(n.id) || []) if (e.type !== 'CONTAINS') conns.push({ dir: '→', rel: e.type.toLowerCase(), other: e.to, name: g.nodes.get(e.to)?.name || e.to, ...tagOf(e), at: fmtAt(edgeLine(g, e)) });
  for (const e of g.inc.get(n.id) || []) if (e.type !== 'CONTAINS') conns.push({ dir: '←', rel: e.type.toLowerCase(), other: e.from, name: g.nodes.get(e.from)?.name || e.from, ...tagOf(e), at: fmtAt(edgeLine(g, e)) });
  conns.sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
  const at = n.line ? `${n.file}:${n.line}` : n.kind === 'File' ? n.id : n.file;
  const lines = [`Node: ${n.name} (${n.kind})`, `  Source:    ${at}`, `  Community: ${comm ? `${comm.id} · ${comm.label}` : 'none'}`, `  Degree:    ${conns.length}`];
  if (n.sig) lines.push(`  Signature: ${n.sig.slice(0, 160)}`);
  if (n.doc) lines.push(`  Doc:       ${n.doc.slice(0, 160)}`);
  lines.push(`Connections (${conns.length}):`);
  conns.slice(0, max).forEach((c) => lines.push(`  ${c.dir === '→' ? '-->' : '<--'} ${c.name} [${c.rel}] [${c.tag}] ${c.at}`));
  if (conns.length > max) lines.push(`  … ${conns.length - max} more`);
  return { node: n, community: comm ? comm.label : '', degree: conns.length, connections: conns, text: lines.join('\n') };
}

/* ───────────── scoped subgraph ───────────── */

export interface Subgraph {
  seeds: string[];
  ids: string[];
  edges: [string, string, string][];
  text: string;
}

/** The part of the graph a question is about: the top-ranked nodes and the relations between them and one hop out. */
export function subgraph(g: CodeGraph, question: string, o: { limit?: number; boost?: Map<string, number>; seedFiles?: string[] } = {}): Subgraph {
  const hits = rrfQuery(g, question, { limit: o.limit || 14, boost: o.boost, seedFiles: o.seedFiles });
  const seeds = hits.map((h) => h.id);
  const keep = new Set(seeds);
  for (const id of seeds.slice(0, 8))
    for (const e of [...(g.out.get(id) || []), ...(g.inc.get(id) || [])].filter((x) => x.type !== 'CONTAINS').sort((x, y) => y.confidence - x.confidence).slice(0, 6))
      keep.add(e.from === id ? e.to : e.from);
  const ids = [...keep].slice(0, 90);
  const inside = new Set(ids);
  const edges: [string, string, string][] = [];
  for (const id of ids) for (const e of g.out.get(id) || []) if (inside.has(e.to) && e.type !== 'CONTAINS') edges.push([e.from, e.to, e.type]);
  const name = (id: string): string => g.nodes.get(id)?.name || id;
  const text = [`Subgraph for "${question.slice(0, 80)}": ${ids.length} nodes, ${edges.length} relations`, ...edges.slice(0, 40).map(([a, b, t]) => `  ${name(a)} --${t.toLowerCase()}--> ${name(b)}`)].join('\n');
  return { seeds, ids, edges, text };
}
