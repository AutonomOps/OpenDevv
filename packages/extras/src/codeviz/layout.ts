/**
 * extras/codeviz/layout.ts
 *
 * A layered ("Sugiyama-lite") layout for CodeViz graphs, left to right:
 *   1. ranks   longest path from the sources, with back edges (cycles) ignored for ranking
 *   2. order   nodes in each rank sorted by group, then four barycenter sweeps to reduce edge crossings
 *   3. place   columns sized to their widest node, rows centred against the tallest column
 * Isolated nodes (no edges at all) are packed into a grid under the graph so they never stretch rank 0.
 * Deterministic: the same input always produces the same picture.
 */

export interface LayoutNode {
  id: string;
  label: string;
  group?: string;
}

export interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  pos: Map<string, Placed>;
  width: number;
  height: number;
}

const NODE_H = 40;
const GAP_X = 84;
const GAP_Y = 14;

export const nodeWidth = (label: string, sub = ''): number => Math.round(Math.min(260, Math.max(124, Math.max(label.length * 7.4, sub.length * 6.2) + 40)));

export function layered(nodes: LayoutNode[], edges: { from: string; to: string }[], subOf: (id: string) => string = () => ''): Layout {
  const ids = nodes.map((n) => n.id);
  const known = new Set(ids);
  const E = edges.filter((e) => known.has(e.from) && known.has(e.to) && e.from !== e.to);
  const succ = new Map<string, string[]>(ids.map((i) => [i, []]));
  const pred = new Map<string, string[]>(ids.map((i) => [i, []]));
  E.forEach((e) => { succ.get(e.from)!.push(e.to); pred.get(e.to)!.push(e.from); });

  // 1. Back edges by DFS, then longest-path ranks on the remaining DAG.
  const back = new Set<string>();
  const state = new Map<string, number>();
  const dfs = (root: string) => {
    const stack: [string, number][] = [[root, 0]];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const list = succ.get(top[0])!;
      if (top[1] < list.length) {
        const w = list[top[1]++];
        const s = state.get(w) || 0;
        if (s === 1) back.add(top[0] + '>' + w);
        else if (s === 0) { state.set(w, 1); stack.push([w, 0]); }
      } else { state.set(top[0], 2); stack.pop(); }
    }
  };
  ids.forEach((i) => { if (!state.get(i)) dfs(i); });
  const dagPred = (n: string) => pred.get(n)!.filter((p) => !back.has(p + '>' + n));
  const rank = new Map<string, number>();
  const rankOf = (n: string, guard = 0): number => {
    if (rank.has(n)) return rank.get(n)!;
    if (guard > 2000) return 0;
    const ps = dagPred(n);
    const r = ps.length ? Math.max(...ps.map((p) => rankOf(p, guard + 1) + 1)) : 0;
    rank.set(n, r);
    return r;
  };
  const isolated = ids.filter((i) => !succ.get(i)!.length && !pred.get(i)!.length);
  const linked = ids.filter((i) => !isolated.includes(i));
  linked.forEach((i) => rankOf(i));

  // 2. Order within ranks.
  const groupOf = new Map(nodes.map((n) => [n.id, n.group || '']));
  const labelOf = new Map(nodes.map((n) => [n.id, n.label]));
  const maxRank = linked.length ? Math.max(...linked.map((i) => rank.get(i)!)) : -1;
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  linked.forEach((i) => layers[rank.get(i)!].push(i));
  layers.forEach((l) => l.sort((a, b) => (groupOf.get(a) || '').localeCompare(groupOf.get(b) || '') || (labelOf.get(a) || '').localeCompare(labelOf.get(b) || '')));
  const order = new Map<string, number>();
  const reindex = () => layers.forEach((l) => l.forEach((n, i) => order.set(n, i)));
  reindex();
  const bary = (n: string, side: 'pred' | 'succ') => {
    const ns = (side === 'pred' ? pred : succ).get(n)!.filter((x) => order.has(x));
    return ns.length ? ns.reduce((s, x) => s + order.get(x)!, 0) / ns.length : order.get(n)!;
  };
  for (let pass = 0; pass < 4; pass++) {
    const down = pass % 2 === 0;
    const seq = down ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const l of seq) {
      const b = new Map(l.map((n) => [n, bary(n, down ? 'pred' : 'succ')]));
      l.sort((x, y) => b.get(x)! - b.get(y)! || order.get(x)! - order.get(y)!);
      l.forEach((n, i) => order.set(n, i));
    }
  }

  // 3. Coordinates.
  const pos = new Map<string, Placed>();
  const widths = layers.map((l) => Math.max(124, ...l.map((n) => nodeWidth(labelOf.get(n) || n, subOf(n)))));
  const tallest = Math.max(0, ...layers.map((l) => l.length));
  const fullH = tallest * (NODE_H + GAP_Y) - GAP_Y;
  let x = 0;
  layers.forEach((l, r) => {
    const colH = l.length * (NODE_H + GAP_Y) - GAP_Y;
    const y0 = (fullH - colH) / 2;
    l.forEach((n, i) => pos.set(n, { x, y: y0 + i * (NODE_H + GAP_Y), w: nodeWidth(labelOf.get(n) || n, subOf(n)), h: NODE_H }));
    x += widths[r] + GAP_X;
  });
  let width = Math.max(0, x - GAP_X);
  let height = Math.max(0, fullH);
  if (isolated.length) {
    const top = height ? height + 56 : 0;
    const colW = 200;
    const perRow = Math.max(3, Math.floor(Math.max(width, 900) / (colW + 16)));
    isolated.sort((a, b) => (groupOf.get(a) || '').localeCompare(groupOf.get(b) || '') || (labelOf.get(a) || '').localeCompare(labelOf.get(b) || ''));
    isolated.forEach((n, i) => pos.set(n, { x: (i % perRow) * (colW + 16), y: top + Math.floor(i / perRow) * (NODE_H + GAP_Y), w: colW, h: NODE_H }));
    width = Math.max(width, Math.min(isolated.length, perRow) * (colW + 16) - 16);
    height = top + Math.ceil(isolated.length / perRow) * (NODE_H + GAP_Y) - GAP_Y;
  }
  return { pos, width, height };
}
