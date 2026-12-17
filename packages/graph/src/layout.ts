/**
 * opendevv-graph/layout.ts
 *
 * The scene the overlay draws. Two modes:
 *   lookup  the nodes a lookup lit, their files and first-hop neighbours, over a sample of the whole repo so the lit
 *           region reads as part of the codebase
 *   full    the whole graph up to `max` nodes (files, types and routes first, then the most connected functions)
 * Positions come from a force layout (Fruchterman–Reingold with grid-limited repulsion) seeded by cluster: every
 * Louvain community starts around its own centre on a golden-angle spiral, so clusters stay visible as islands.
 * Deterministic (seeded) and cached per graph version, mode and selection.
 */
import type { CodeGraph } from './indexer';
import type { NodeKind } from './types';

export const PALETTE = ['#5B8CFF', '#22C55E', '#F59E0B', '#A78BFA', '#06B6D4', '#F472B6', '#F97316', '#84CC16', '#E879F9', '#38BDF8', '#FB7185', '#FACC15', '#2DD4BF', '#C084FC'];
export const KIND_COLOR: Record<NodeKind, string> = { Folder: '#94A3B8', File: '#5B8CFF', Class: '#F59E0B', Interface: '#FACC15', Component: '#F472B6', Function: '#22C55E', Method: '#2DD4BF', Hook: '#E879F9', Route: '#FB7185' };
const KIND_R: Record<NodeKind, number> = { Folder: 7, File: 5.6, Class: 5.2, Interface: 4.2, Component: 5, Function: 3.6, Method: 3.2, Hook: 3.6, Route: 4.8 };
export const EDGE_TYPES = ['CALLS', 'IMPORTS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'MEMBER_OF', 'DEFINES', 'HANDLES', 'TESTS', 'CONTAINS'];

export interface SceneNode {
  id: string;
  label: string;
  kind: NodeKind;
  file: string;
  x: number;
  y: number;
  r: number;
  color: string;
  community: number;
}
export interface Scene {
  key: string;
  nodes: SceneNode[];
  /** Pairs of node indexes, two entries per edge. */
  edges: Int32Array;
  /** Edge type index (EDGE_TYPES) per edge. */
  types: Uint8Array;
  /** Confidence (0–1) per edge: 0.95 same file, 0.9 resolved import, 0.6 unique name, 0.35 a guess (fan batteries). */
  conf: Float32Array;
  legend: { id: number; label: string; color: string; count: number }[];
  total: number;
}

const cache = new Map<string, Scene>();
const identities = new WeakMap<CodeGraph, number>();
let serial = 0;

function sceneKey(g: CodeGraph, mode: 'lookup' | 'full', focus: string[], kinds: NodeKind[], colorBy: string, max: number) {
  // A reconnect can create a new graph with the same repository ID and version.
  if (!identities.has(g)) identities.set(g, ++serial);
  return JSON.stringify([identities.get(g), g.version, mode, kinds, colorBy, max, mode === 'lookup' ? focus : []]);
}

export function buildScene(g: CodeGraph, mode: 'lookup' | 'full', focus: string[], kinds: NodeKind[], colorBy: 'cluster' | 'kind' = 'cluster', max = 1400): Scene {
  const key = sceneKey(g, mode, focus, kinds, colorBy, max);
  const hit = cache.get(key);
  if (hit) return hit;
  const data = geometry(g, mode, focus, kinds, max);
  return finish(g, key, data, colorBy, forceLayout(data.ids.length, data.pairs, data.groups));
}

function geometry(g: CodeGraph, mode: 'lookup' | 'full', focus: string[], kinds: NodeKind[], max: number) {
  const allow = new Set(kinds);
  const degree = (id: string): number => (g.out.get(id)?.length || 0) + (g.inc.get(id)?.length || 0);
  const pool = [...g.nodes.values()].filter((n) => allow.has(n.kind));
  const prio = (k: NodeKind): number => (k === 'File' || k === 'Route' ? 3 : k === 'Class' || k === 'Component' || k === 'Interface' ? 2 : k === 'Folder' ? 1.5 : 1);
  const chosen = new Set<string>();
  if (mode === 'lookup' && focus.length) {
    for (const id of focus) if (g.nodes.has(id)) chosen.add(id);
    for (const id of [...chosen]) {
      const n = g.nodes.get(id)!;
      if (n.file && allow.has('File')) chosen.add(n.file);
      for (const e of [...(g.out.get(id) || []), ...(g.inc.get(id) || [])].slice(0, 14)) {
        const o = e.from === id ? e.to : e.from;
        if (allow.has(g.nodes.get(o)?.kind as NodeKind) && chosen.size < 520) chosen.add(o);
      }
    }
  }
  const rest = pool.filter((n) => !chosen.has(n.id)).sort((a, b) => prio(b.kind) * 4 + Math.log1p(degree(b.id)) - (prio(a.kind) * 4 + Math.log1p(degree(a.id))));
  for (const n of rest) {
    if (chosen.size >= max) break;
    chosen.add(n.id);
  }
  const ids = [...chosen];
  const index = new Map(ids.map((id, i) => [id, i]));
  const pairs: number[] = [];
  const types: number[] = [];
  const confs: number[] = [];
  for (const e of g.edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    if (a == null || b == null || a === b) continue;
    const t = EDGE_TYPES.indexOf(e.type);
    if (t < 0 || (e.type === 'CONTAINS' && !allow.has('Folder'))) continue;
    pairs.push(a, b);
    types.push(t);
    confs.push(typeof e.confidence === 'number' ? e.confidence : 1);
  }
  const groups = Int32Array.from(ids.map((id) => g.nodes.get(id)!.community ?? -1));
  return { ids, pairs, groups, types, confs, degree };
}

function finish(g: CodeGraph, key: string, data: ReturnType<typeof geometry>, colorBy: 'cluster' | 'kind', pos: Float32Array): Scene {
  const { ids, pairs, types, confs, degree } = data;
  const nodes: SceneNode[] = ids.map((id, i) => {
    const n = g.nodes.get(id)!;
    const c = n.community ?? -1;
    return {
      id,
      label: n.kind === 'File' || n.kind === 'Folder' ? n.name : n.name,
      kind: n.kind,
      file: n.file,
      x: pos[i * 2],
      y: pos[i * 2 + 1],
      r: KIND_R[n.kind] + Math.min(4, Math.log1p(degree(id)) * 0.7),
      color: colorBy === 'kind' ? KIND_COLOR[n.kind] : c >= 0 ? PALETTE[c % PALETTE.length] : '#94A3B8',
      community: c,
    };
  });
  const counts = new Map<number, number>();
  nodes.forEach((n) => counts.set(n.community, (counts.get(n.community) || 0) + 1));
  const legend = g.communities
    .filter((c) => counts.has(c.id))
    .slice(0, 10)
    .map((c) => ({ id: c.id, label: c.label, color: PALETTE[c.id % PALETTE.length], count: counts.get(c.id) || 0 }));
  const scene: Scene = { key, nodes, edges: Int32Array.from(pairs), types: Uint8Array.from(types), conf: Float32Array.from(confs), legend, total: g.nodes.size };
  cache.set(key, scene);
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return scene;
}

/** Seeded force layout. Returns x, y per node. */
export function forceLayout(n: number, pairs: number[], groups: Int32Array): Float32Array {
  const pos = new Float32Array(n * 2);
  if (!n) return pos;
  let seed = 20261205;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const sizes = new Map<number, number>();
  for (let i = 0; i < n; i++) sizes.set(groups[i], (sizes.get(groups[i]) || 0) + 1);
  const order = [...sizes].sort((a, b) => b[1] - a[1]).map(([gid]) => gid);
  const centre = new Map<number, [number, number]>();
  order.forEach((gid, k) => {
    const r = 175 * Math.sqrt(k + 0.4);
    const a = k * 2.399963;
    centre.set(gid, [Math.cos(a) * r, Math.sin(a) * r]);
  });
  for (let i = 0; i < n; i++) {
    const [cx, cy] = centre.get(groups[i])!;
    const spread = 14 * Math.sqrt(sizes.get(groups[i]) || 1);
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * spread;
    pos[i * 2] = cx + Math.cos(a) * d;
    pos[i * 2 + 1] = cy + Math.sin(a) * d;
  }
  const K = 18;
  const CELL = 56;
  const iters = n > 1000 ? 120 : n > 400 ? 170 : 240;
  const disp = new Float32Array(n * 2);
  for (let it = 0; it < iters; it++) {
    disp.fill(0);
    const temp = 26 * (1 - it / iters) + 0.6;
    const grid = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const key = Math.floor(pos[i * 2] / CELL) * 73856093 + Math.floor(pos[i * 2 + 1] / CELL);
      const c = grid.get(key);
      if (c) c.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const gx = Math.floor(pos[i * 2] / CELL);
      const gy = Math.floor(pos[i * 2 + 1] / CELL);
      for (let ox = -1; ox <= 1; ox++)
        for (let oy = -1; oy <= 1; oy++) {
          const c = grid.get((gx + ox) * 73856093 + gy + oy);
          if (!c) continue;
          for (const j of c) {
            if (j <= i) continue;
            let dx = pos[i * 2] - pos[j * 2];
            let dy = pos[i * 2 + 1] - pos[j * 2 + 1];
            let d2 = dx * dx + dy * dy;
            if (d2 > CELL * CELL) continue;
            if (d2 < 0.01) {
              dx = rnd() - 0.5;
              dy = rnd() - 0.5;
              d2 = 0.25;
            }
            const f = (K * K) / d2;
            disp[i * 2] += dx * f;
            disp[i * 2 + 1] += dy * f;
            disp[j * 2] -= dx * f;
            disp[j * 2 + 1] -= dy * f;
          }
        }
    }
    for (let e = 0; e < pairs.length; e += 2) {
      const a = pairs[e];
      const b = pairs[e + 1];
      const dx = pos[a * 2] - pos[b * 2];
      const dy = pos[a * 2 + 1] - pos[b * 2 + 1];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const f = (d / K) * 0.6;
      disp[a * 2] -= (dx / d) * f;
      disp[a * 2 + 1] -= (dy / d) * f;
      disp[b * 2] += (dx / d) * f;
      disp[b * 2 + 1] += (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      const [cx, cy] = centre.get(groups[i])!;
      disp[i * 2] += (cx - pos[i * 2]) * 0.055 - pos[i * 2] * 0.0015;
      disp[i * 2 + 1] += (cy - pos[i * 2 + 1]) * 0.055 - pos[i * 2 + 1] * 0.0015;
      const dx = disp[i * 2];
      const dy = disp[i * 2 + 1];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const step = Math.min(len, temp);
      pos[i * 2] += (dx / len) * step;
      pos[i * 2 + 1] += (dy / len) * step;
    }
  }
  return pos;
}

type Surface = 'ask' | 'overlay';
type Pending = { key: string; worker?: Worker; timer?: ReturnType<typeof setTimeout> };
const layouts = new WeakMap<object, Partial<Record<Surface, Pending>>>();

export function cancelLayout(owner: object, surface: Surface) {
  const jobs = layouts.get(owner);
  const job = jobs?.[surface];
  if (!jobs || !job) return;
  delete jobs[surface];
  clearTimeout(job.timer);
  job.worker?.terminate();
}

/** Each canvas owns one request. While a large scene is being arranged,
 * return a status message instead of drawing the previous workspace. */
export function sceneFor(owner: { changed(): void }, surface: Surface, g: CodeGraph, mode: 'lookup' | 'full',
  focus: string[], kinds: NodeKind[], colorBy: 'cluster' | 'kind' = 'cluster'): Scene | string {
  const key = sceneKey(g, mode, focus, kinds, colorBy, 1400);
  const jobs = layouts.get(owner) ?? {};
  const hit = cache.get(key);
  const message = 'Arranging the graph…';
  const failed = 'Could not arrange the graph. Reopen this view to retry.';
  if (!hit && jobs[surface]?.key === key) return jobs[surface]?.worker ? message : failed;
  cancelLayout(owner, surface);
  if (hit) return hit;
  if (g.nodes.size < 120 || typeof Worker === 'undefined') return buildScene(g, mode, focus, kinds, colorBy);

  const version = g.version;
  const data = geometry(g, mode, focus, kinds, 1400);
  const job: Pending = { key };
  jobs[surface] = job;
  layouts.set(owner, jobs);
  const complete = (positions?: Float32Array) => {
    if (jobs[surface] !== job) return;
    cancelLayout(owner, surface);
    if (g.version === version) {
      if (positions && positions.length === data.ids.length * 2) finish(g, key, data, colorBy, positions);
      else jobs[surface] = { key };
    }
    owner.changed();
  };
  try {
    const worker = job.worker = new Worker('./dist/graph-layout.js', { name: 'OpenDevv graph layout' });
    worker.onmessage = event => complete(event.data);
    worker.onmessageerror = () => complete();
    worker.onerror = event => { event.preventDefault(); complete(); };
    job.timer = setTimeout(complete, 30_000);
    worker.postMessage({ pairs: data.pairs, groups: data.groups });
    return message;
  } catch {
    cancelLayout(owner, surface);
    jobs[surface] = { key };
    return failed;
  }
}
