/**
 * opendevv-graph/search.ts
 *
 * Ranking. BM25 (k1 1.2, b 0.75) over each node's words: identifier sub-words (name ×3, owner ×2), path segments,
 * signature and doc words; files also carry their symbols' names and their comment words. Personalized PageRank
 * (damping 0.85) then spreads relevance from the best hits and from files named in the prompt across calls, imports,
 * renders, heritage and membership, the way Aider ranks its repo map. Both are deterministic.
 */
import type { FileFacts, GraphEdge, GraphNode } from './types';
import { splitIdent, stem, STOP } from './scan';

const K1 = 1.2;
const B = 0.75;

const words = (s: string, out: string[], times = 1): void => {
  for (const w of splitIdent(s)) if (!STOP.has(w)) for (let i = 0; i < times; i++) out.push(stem(w));
};

export class SearchIndex {
  ids: string[] = [];
  private lens: number[] = [];
  private avg = 1;
  private post = new Map<string, [number, number][]>();

  constructor(nodes: Map<string, GraphNode>, facts: Map<string, FileFacts>) {
    const symbolNames = new Map<string, string[]>();
    for (const n of nodes.values()) {
      if (n.kind === 'Folder') continue;
      if (n.kind !== 'File') {
        const a = symbolNames.get(n.file);
        if (a) a.push(n.name);
        else symbolNames.set(n.file, [n.name]);
      }
    }
    for (const n of nodes.values()) {
      if (n.kind === 'Folder') continue;
      const toks: string[] = [];
      if (n.kind === 'File') {
        words(n.file, toks, 2);
        for (const s of (symbolNames.get(n.id) || []).slice(0, 60)) words(s, toks);
        for (const w of facts.get(n.id)?.words || []) toks.push(stem(w));
      } else {
        const short = n.name.split('.').pop() || n.name;
        words(short, toks, 3);
        if (n.name.includes('.')) words(n.name.split('.')[0], toks, 2);
        words(n.file, toks);
        if (n.sig) words(n.sig, toks);
        if (n.doc) words(n.doc, toks);
      }
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      const d = this.ids.length;
      this.ids.push(n.id);
      this.lens.push(toks.length);
      for (const [t, f] of tf) {
        const p = this.post.get(t);
        if (p) p.push([d, f]);
        else this.post.set(t, [[d, f]]);
      }
    }
    this.avg = this.lens.reduce((a, b) => a + b, 0) / Math.max(1, this.lens.length);
  }

  /** BM25 scores for the given (already stemmed) terms; returns the best `limit` documents. */
  search(terms: string[], limit = 60): { id: string; score: number; matched: string[] }[] {
    const N = this.ids.length;
    const score = new Map<number, number>();
    const matched = new Map<number, Set<string>>();
    for (const t of new Set(terms)) {
      const p = this.post.get(t);
      if (!p) continue;
      const idf = Math.log(1 + (N - p.length + 0.5) / (p.length + 0.5));
      for (const [d, f] of p) {
        const s = (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * this.lens[d]) / this.avg));
        score.set(d, (score.get(d) || 0) + s);
        let m = matched.get(d);
        if (!m) matched.set(d, (m = new Set()));
        m.add(t);
      }
    }
    return [...score]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([d, s]) => ({ id: this.ids[d], score: s, matched: [...(matched.get(d) || [])] }));
  }
}

const PPR_WEIGHT: Record<string, number> = { CALLS: 1, IMPORTS: 0.6, RENDERS: 0.8, EXTENDS: 0.8, IMPLEMENTS: 0.6, MEMBER_OF: 0.7, DEFINES: 0.5, HANDLES: 1, TESTS: 0.3 };

/** Sparse undirected adjacency for PageRank, built once per graph. */
export class RankGraph {
  ids: string[];
  index: Map<string, number>;
  private nbr: Int32Array[];
  private w: Float64Array[];

  constructor(nodes: Map<string, GraphNode>, edges: GraphEdge[]) {
    this.ids = [...nodes.keys()].filter((id) => !id.startsWith('dir:'));
    this.index = new Map(this.ids.map((id, i) => [id, i]));
    const lists: [number, number][][] = this.ids.map(() => []);
    for (const e of edges) {
      const w = PPR_WEIGHT[e.type];
      const a = this.index.get(e.from);
      const b = this.index.get(e.to);
      if (!w || a == null || b == null) continue;
      lists[a].push([b, w * e.confidence]);
      lists[b].push([a, w * e.confidence]);
    }
    this.nbr = lists.map((l) => Int32Array.from(l.map((x) => x[0])));
    this.w = lists.map((l) => {
      const sum = l.reduce((s, x) => s + x[1], 0) || 1;
      return Float64Array.from(l.map((x) => x[1] / sum));
    });
  }

  /** Personalized PageRank from weighted seeds (id → weight). Returns a score per id (sums to 1). */
  rank(seeds: Map<string, number>, iters = 24, d = 0.85): Map<string, number> {
    const n = this.ids.length;
    const p = new Float64Array(n);
    let total = 0;
    for (const [id, w] of seeds) {
      const i = this.index.get(id);
      if (i == null || w <= 0) continue;
      p[i] += w;
      total += w;
    }
    if (!total) return new Map();
    for (let i = 0; i < n; i++) p[i] /= total;
    let r = Float64Array.from(p);
    for (let it = 0; it < iters; it++) {
      const next = new Float64Array(n);
      let dangling = 0;
      for (let i = 0; i < n; i++) {
        const ri = r[i];
        if (!ri) continue;
        const nb = this.nbr[i];
        if (!nb.length) {
          dangling += ri;
          continue;
        }
        const ws = this.w[i];
        for (let k = 0; k < nb.length; k++) next[nb[k]] += d * ri * ws[k];
      }
      for (let i = 0; i < n; i++) next[i] += (1 - d + d * dangling) * p[i];
      r = next;
    }
    const out = new Map<string, number>();
    for (let i = 0; i < n; i++) if (r[i] > 1e-6) out.set(this.ids[i], r[i]);
    return out;
  }
}
