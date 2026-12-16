/**
 * opendevv-graph/community.ts
 *
 * Functional clusters with the Louvain method (Blondel et al. 2008): nodes move to the neighbouring community with
 * the best modularity gain until nothing moves, communities collapse into super-nodes, repeat (four levels at most).
 * Runs on symbols, weighted by relation: membership 1.5, calls and heritage by confidence, renders 1, plus a weak
 * 0.4 link between neighbouring symbols of the same file so small files stay together. Tiny clusters (under three
 * members) fold into their file's dominant cluster. Labels come from the members' most common folder.
 */
import type { Community, GraphEdge, GraphNode } from './types';

type Link = [number, number, number];

/** Louvain community detection on an undirected weighted graph of n nodes. Returns a community index per node. */
export function louvain(n: number, links: Link[]): number[] {
  let comm = Array.from({ length: n }, (_, i) => i);
  let count = n;
  let L = links;
  for (let level = 0; level < 4 && count > 1; level++) {
    const adj: Map<number, number>[] = Array.from({ length: count }, () => new Map());
    const k = new Float64Array(count);
    let m2 = 0;
    for (const [a, b, w] of L) {
      if (a === b) {
        adj[a].set(a, (adj[a].get(a) || 0) + w);
        k[a] += 2 * w;
      } else {
        adj[a].set(b, (adj[a].get(b) || 0) + w);
        adj[b].set(a, (adj[b].get(a) || 0) + w);
        k[a] += w;
        k[b] += w;
      }
      m2 += 2 * w;
    }
    if (m2 === 0) break;
    const c = Array.from({ length: count }, (_, i) => i);
    const tot = Float64Array.from(k);
    let movedAny = false;
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let i = 0; i < count; i++) {
        const ci = c[i];
        const wTo = new Map<number, number>();
        for (const [j, w] of adj[i]) if (j !== i) wTo.set(c[j], (wTo.get(c[j]) || 0) + w);
        tot[ci] -= k[i];
        let best = ci;
        let gain = (wTo.get(ci) || 0) - (tot[ci] * k[i]) / m2;
        for (const [cj, w] of wTo) {
          const g = w - (tot[cj] * k[i]) / m2;
          if (g > gain + 1e-12) {
            gain = g;
            best = cj;
          }
        }
        tot[best] += k[i];
        if (best !== ci) {
          c[i] = best;
          moved = true;
          movedAny = true;
        }
      }
      if (!moved) break;
    }
    if (!movedAny) break;
    const renum = new Map<number, number>();
    for (let i = 0; i < count; i++) {
      if (!renum.has(c[i])) renum.set(c[i], renum.size);
      c[i] = renum.get(c[i])!;
    }
    comm = comm.map((x) => c[x]);
    const agg = new Map<string, number>();
    for (const [a, b, w] of L) {
      const x = Math.min(c[a], c[b]);
      const y = Math.max(c[a], c[b]);
      agg.set(x + ',' + y, (agg.get(x + ',' + y) || 0) + w);
    }
    L = [...agg].map(([key, w]) => {
      const [a, b] = key.split(',').map(Number);
      return [a, b, w] as Link;
    });
    count = renum.size;
  }
  return comm;
}

const WEIGHT: Record<string, number> = { MEMBER_OF: 1.5, CALLS: 1, EXTENDS: 1, IMPLEMENTS: 0.8, RENDERS: 1, HANDLES: 1.2 };

/** Clusters the symbols of a graph, sets node.community and returns the communities with labels and cohesion. */
export function cluster(nodes: Map<string, GraphNode>, edges: GraphEdge[]): Community[] {
  const syms = [...nodes.values()].filter((n) => n.kind !== 'File' && n.kind !== 'Folder');
  const idx = new Map(syms.map((n, i) => [n.id, i]));
  const links: Link[] = [];
  for (const e of edges) {
    const w = WEIGHT[e.type];
    if (!w) continue;
    const a = idx.get(e.from);
    const b = idx.get(e.to);
    if (a == null || b == null) continue;
    links.push([a, b, w * e.confidence]);
  }
  const byFile = new Map<string, GraphNode[]>();
  for (const n of syms) {
    const a = byFile.get(n.file);
    if (a) a.push(n);
    else byFile.set(n.file, [n]);
  }
  for (const list of byFile.values()) {
    list.sort((x, y) => x.line - y.line);
    for (let i = 1; i < list.length; i++) links.push([idx.get(list[i - 1].id)!, idx.get(list[i].id)!, 0.4]);
  }
  const raw = louvain(syms.length, links);
  // fold tiny clusters into the dominant cluster of their file
  const size = new Map<number, number>();
  raw.forEach((c) => size.set(c, (size.get(c) || 0) + 1));
  for (const list of byFile.values()) {
    const counts = new Map<number, number>();
    for (const n of list) {
      const c = raw[idx.get(n.id)!];
      if ((size.get(c) || 0) >= 3) counts.set(c, (counts.get(c) || 0) + 1);
    }
    const dom = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (dom) for (const n of list) if ((size.get(raw[idx.get(n.id)!]) || 0) < 3) raw[idx.get(n.id)!] = dom[0];
  }
  // renumber largest first
  const groups = new Map<number, GraphNode[]>();
  syms.forEach((n, i) => {
    const g = groups.get(raw[i]);
    if (g) g.push(n);
    else groups.set(raw[i], [n]);
  });
  const ordered = [...groups.values()].sort((a, b) => b.length - a.length);
  const out: Community[] = [];
  const labels = new Map<string, number>();
  ordered.forEach((members, ci) => {
    for (const n of members) n.community = ci;
    const dirs = new Map<string, number>();
    for (const n of members) {
      const d = n.file.includes('/') ? n.file.slice(0, n.file.lastIndexOf('/')) : '(root)';
      dirs.set(d, (dirs.get(d) || 0) + 1);
    }
    const top = [...dirs].sort((a, b) => b[1] - a[1])[0][0];
    let label = top.split('/').slice(-2).join('/');
    const seen = labels.get(label) || 0;
    labels.set(label, seen + 1);
    if (seen) label += ` · ${seen + 1}`;
    out.push({ id: ci, label, members: members.map((n) => n.id), files: [...new Set(members.map((n) => n.file))], cohesion: 0 });
  });
  // cohesion: share of each community's link weight that stays inside it
  const inside = new Float64Array(out.length);
  const total = new Float64Array(out.length);
  for (const [a, b, w] of links) {
    const ca = syms[a].community!;
    const cb = syms[b].community!;
    total[ca] += w;
    total[cb] += w;
    if (ca === cb) inside[ca] += 2 * w;
  }
  out.forEach((c) => (c.cohesion = total[c.id] ? Math.round((inside[c.id] / total[c.id]) * 100) / 100 : 1));
  // files take the community of most of their symbols
  for (const [file, list] of byFile) {
    const f = nodes.get(file);
    if (!f) continue;
    const counts = new Map<number, number>();
    for (const n of list) counts.set(n.community!, (counts.get(n.community!) || 0) + 1);
    f.community = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }
  return out;
}
