/**
 * opendevv-graph/paint.ts
 *
 * Drawing for the OpenDevv-Graph canvas (GraphCanvas.tsx), in three skins:
 *   light    high-contrast nodes on paper, graphite labels and blue call paths, with no glow
 *   regular  ink-blue night sky: matte lit discs coloured by cluster, hairline curved threads, cluster names at their
 *            centroids when zoomed out, label pills for the lit nodes
 *   glossy   the teal control room: glossy spheres coloured by kind (gold hubs with sunburst rings, pink files,
 *            violet types, green functions, amber routes), curved gold and teal light threads, light pulses that
 *            travel along the lit relations, condensed white labels with count chips
 * Spheres and glows are pre-rendered into small sprite canvases (cached by colour and size), so a 1,400-node scene
 * still paints in a few milliseconds. Everything is a pure function of the scene and the paint state.
 */
import type { Scene } from './layout';
import type { NodeKind } from './types';

export type GraphSkin = 'regular' | 'glossy' | 'light';

// Remap the cached scene colours at paint time so a style change preserves the
// cluster layout, current selection and the legend's correspondence to nodes.
const PAPER: Record<string, string> = {
  '#5B8CFF': '#1D52DB', '#22C55E': '#067855', '#F59E0B': '#A4550A', '#A78BFA': '#255B82',
  '#06B6D4': '#067487', '#F472B6': '#4F622B', '#F97316': '#AD441F', '#84CC16': '#55771E',
  '#E879F9': '#41678B', '#38BDF8': '#12648C', '#FB7185': '#943421', '#FACC15': '#90660A',
  '#2DD4BF': '#13665F', '#C084FC': '#465476', '#94A3B8': '#526680',
};
export const paperColor = (color: string): string => PAPER[color] || '#526680';

export interface View {
  s: number;
  tx: number;
  ty: number;
}

export interface PaintState {
  /** Also label the best-connected nodes (toolbar menu → Show all labels). */
  labelAll?: boolean;
  view: View;
  w: number;
  h: number;
  hover: number;
  selected: string | null;
  lit: string[];
  since: Map<string, number>;
  labels: number;
  skin: GraphSkin;
  now: number;
  reduced: boolean;
}

/** Glossy colours by kind (the legend's five families). */
export const GLOSS: Record<NodeKind, string> = { Folder: '#E9C27B', File: '#F07AA8', Class: '#A68BFA', Interface: '#B79CFF', Component: '#C58BF5', Function: '#4FD69C', Method: '#47DCCB', Hook: '#5FE0A8', Route: '#F4A93A' };
export const FAMILIES: { label: string; kinds: NodeKind[]; color: string }[] = [
  { label: 'Hubs & folders', kinds: ['Folder'], color: '#E9C27B' },
  { label: 'Files', kinds: ['File'], color: '#F07AA8' },
  { label: 'Types & components', kinds: ['Class', 'Interface', 'Component'], color: '#A68BFA' },
  { label: 'Functions & methods', kinds: ['Function', 'Method', 'Hook'], color: '#4FD69C' },
  { label: 'Routes', kinds: ['Route'], color: '#F4A93A' },
];

export interface SceneMeta {
  idx: Map<string, number>;
  deg: Int32Array;
  /** The most connected nodes, drawn as suns in the glossy skin. */
  hubs: Set<number>;
  centroids: { label: string; color: string; x: number; y: number; n: number }[];
  kinds: Map<NodeKind, number>;
}

const META = new WeakMap<Scene, SceneMeta>();

export function metaOf(scene: Scene): SceneMeta {
  const hit = META.get(scene);
  if (hit) return hit;
  const n = scene.nodes.length;
  const deg = new Int32Array(n);
  for (let e = 0; e < scene.edges.length; e += 2) {
    deg[scene.edges[e]]++;
    deg[scene.edges[e + 1]]++;
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => deg[b] - deg[a]);
  const hubs = new Set(order.slice(0, Math.max(1, Math.min(5, Math.round(n / 80)))).filter((i) => deg[i] > 2));
  const acc = new Map<number, { x: number; y: number; n: number }>();
  scene.nodes.forEach((s) => {
    const a = acc.get(s.community) || { x: 0, y: 0, n: 0 };
    a.x += s.x;
    a.y += s.y;
    a.n++;
    acc.set(s.community, a);
  });
  const centroids = scene.legend.map((l) => {
    const a = acc.get(l.id) || { x: 0, y: 0, n: 1 };
    return { label: l.label, color: l.color, x: a.x / a.n, y: a.y / a.n, n: a.n };
  });
  const kinds = new Map<NodeKind, number>();
  scene.nodes.forEach((s) => kinds.set(s.kind, (kinds.get(s.kind) || 0) + 1));
  const m = { idx: new Map(scene.nodes.map((s, i) => [s.id, i] as [string, number])), deg, hubs, centroids, kinds };
  META.set(scene, m);
  return m;
}

/* ───────────── sprites ───────────── */

const SPRITES = new Map<string, HTMLCanvasElement>();
const hexRgb = (c: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  const v = m ? parseInt(m[1], 16) : 0x8899aa;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const mix = (c: string, t: number): string => {
  const [r, g, b] = hexRgb(c);
  const to = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  return `rgb(${Math.round(r + (to - r) * k)},${Math.round(g + (to - g) * k)},${Math.round(b + (to - b) * k)})`;
};
const rgba = (c: string, a: number): string => {
  const [r, g, b] = hexRgb(c);
  return `rgba(${r},${g},${b},${a})`;
};

function sprite(key: string, size: number, draw: (x: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement {
  const hit = SPRITES.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = Math.max(2, Math.ceil(size));
  draw(c.getContext('2d')!, c.width);
  if (SPRITES.size > 600) SPRITES.delete(SPRITES.keys().next().value as string);
  SPRITES.set(key, c);
  return c;
}

/** A glossy sphere (specular highlight, body, dark rim, soft glow) of radius r, at device-pixel scale. */
export function glossy(color: string, r: number): HTMLCanvasElement {
  const rr = Math.max(1.5, Math.round(r * 2) / 2);
  return sprite(`g|${color}|${rr}`, rr * 2 + rr * 1.6 + 4, (x, s) => {
    const c = s / 2;
    const halo = x.createRadialGradient(c, c, rr * 0.6, c, c, s / 2);
    halo.addColorStop(0, rgba(color, 0.42));
    halo.addColorStop(1, rgba(color, 0));
    x.fillStyle = halo;
    x.fillRect(0, 0, s, s);
    const body = x.createRadialGradient(c - rr * 0.38, c - rr * 0.42, rr * 0.05, c, c, rr);
    body.addColorStop(0, '#FFFFFF');
    body.addColorStop(0.16, mix(color, 0.55));
    body.addColorStop(0.55, color);
    body.addColorStop(1, mix(color, -0.55));
    x.fillStyle = body;
    x.beginPath();
    x.arc(c, c, rr, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,.28)';
    x.lineWidth = Math.max(0.6, rr * 0.08);
    x.beginPath();
    x.arc(c, c, rr - x.lineWidth / 2, Math.PI * 0.9, Math.PI * 1.6);
    x.stroke();
  });
}

/** A matte lit disc for the regular skin. */
function matte(color: string, r: number): HTMLCanvasElement {
  const rr = Math.max(1.2, Math.round(r * 2) / 2);
  return sprite(`m|${color}|${rr}`, rr * 2 + 2, (x, s) => {
    const c = s / 2;
    const g = x.createRadialGradient(c - rr * 0.3, c - rr * 0.3, rr * 0.1, c, c, rr);
    g.addColorStop(0, mix(color, 0.45));
    g.addColorStop(1, color);
    x.fillStyle = g;
    x.beginPath();
    x.arc(c, c, rr, 0, Math.PI * 2);
    x.fill();
  });
}

/** A soft light point (pulses, sparks). */
export function glow(color: string, r: number): HTMLCanvasElement {
  const rr = Math.max(2, Math.round(r));
  return sprite(`l|${color}|${rr}`, rr * 2, (x, s) => {
    const c = s / 2;
    const g = x.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, rgba(color, 0.95));
    g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
  });
}

/* ───────────── paint ───────────── */

/** Paints one frame. Returns true while something animates (pings, pulses), so the caller schedules another. */
export function paint(ctx: CanvasRenderingContext2D, scene: Scene, ps: PaintState, dpr: number): boolean {
  const m = metaOf(scene);
  const G = ps.skin === 'glossy';
  const light = ps.skin === 'light';
  const { s: k, tx, ty } = ps.view;
  const X = (x: number): number => x * k + tx;
  const Y = (y: number): number => y * k + ty;
  const lit = new Set(ps.lit);
  const any = lit.size > 0;
  const zr = Math.max(0.55, Math.min(2.2, k * 1.1));
  const colorOf = (i: number): string => light ? paperColor(scene.nodes[i].color) : (G ? (m.hubs.has(i) ? '#E9C27B' : GLOSS[scene.nodes[i].kind] || '#47DCCB') : scene.nodes[i].color);
  let animating = false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, ps.w, ps.h);

  // edges: one batched path for the quiet ones, a gradient light for the lit ones
  const bend = G ? 0.12 : 0.07;
  const ctl = (ax: number, ay: number, bx: number, by: number, e: number): [number, number] => {
    const dx = bx - ax;
    const dy = by - ay;
    const sgn = (e >> 1) % 2 ? 1 : -1;
    return [(ax + bx) / 2 - dy * bend * sgn, (ay + by) / 2 + dx * bend * sgn];
  };
  ctx.lineWidth = light ? 1.15 : G ? 0.7 : 0.6;
  ctx.strokeStyle = light ? (any ? '#DFE5EF' : '#A8B8CD') : G ? (any ? 'rgba(110,220,205,.035)' : 'rgba(110,220,205,.16)') : any ? 'rgba(150,175,230,.05)' : 'rgba(150,175,230,.14)';
  ctx.beginPath();
  const hot: number[] = [];
  const reach: number[] = [];
  for (let e = 0; e < scene.edges.length; e += 2) {
    const a = scene.nodes[scene.edges[e]];
    const b = scene.nodes[scene.edges[e + 1]];
    if (any && lit.has(a.id) && lit.has(b.id)) {
      hot.push(e);
      continue;
    }
    if (any && (lit.has(a.id) || lit.has(b.id))) {
      reach.push(e);
      continue;
    }
    const ax = X(a.x);
    const ay = Y(a.y);
    const bx = X(b.x);
    const by = Y(b.y);
    const [cx, cy] = ctl(ax, ay, bx, by, e);
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
  }
  ctx.stroke();
  // relations that leave the lit set: the reach of the answer, drawn as soft light
  if (reach.length) {
    ctx.lineWidth = G ? 1 : 0.9;
    ctx.strokeStyle = light ? '#9DB6DA' : G ? 'rgba(71,220,203,.24)' : 'rgba(150,190,255,.22)';
    ctx.beginPath();
    for (const e of reach) {
      const a = scene.nodes[scene.edges[e]];
      const b = scene.nodes[scene.edges[e + 1]];
      const ax = X(a.x);
      const ay = Y(a.y);
      const bx = X(b.x);
      const by = Y(b.y);
      const [cx, cy] = ctl(ax, ay, bx, by, e);
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(cx, cy, bx, by);
    }
    ctx.stroke();
  }
  if (hot.length) {
    ctx.lineWidth = light ? 1.8 : G ? 1.5 : 1.3;
    ctx.shadowBlur = light ? 0 : G ? 10 : 6;
    for (const e of hot) {
      const a = scene.nodes[scene.edges[e]];
      const b = scene.nodes[scene.edges[e + 1]];
      const ax = X(a.x);
      const ay = Y(a.y);
      const bx = X(b.x);
      const by = Y(b.y);
      const [cx, cy] = ctl(ax, ay, bx, by, e);
      if (light) ctx.strokeStyle = '#386CCA';
      else {
        const gr = ctx.createLinearGradient(ax, ay, bx, by);
        gr.addColorStop(0, G ? 'rgba(233,194,123,.95)' : 'rgba(150,190,255,.95)');
        gr.addColorStop(1, G ? 'rgba(71,220,203,.75)' : 'rgba(150,190,255,.55)');
        ctx.strokeStyle = gr;
        ctx.shadowColor = G ? 'rgba(233,194,123,.7)' : 'rgba(120,160,255,.6)';
      }
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(cx, cy, bx, by);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // light pulses travelling along the lit relations
    if (!light && !ps.reduced) {
      animating = true;
      const spr = glow(G ? '#FFE3A3' : '#A9C6FF', 9);
      for (let j = 0; j < Math.min(hot.length, 160); j++) {
        const e = hot[j];
        const a = scene.nodes[scene.edges[e]];
        const b = scene.nodes[scene.edges[e + 1]];
        const ax = X(a.x);
        const ay = Y(a.y);
        const bx = X(b.x);
        const by = Y(b.y);
        const [cx, cy] = ctl(ax, ay, bx, by, e);
        const t = (ps.now / 1700 + j * 0.137) % 1;
        const u = 1 - t;
        const px = u * u * ax + 2 * u * t * cx + t * t * bx;
        const py = u * u * ay + 2 * u * t * cy + t * t * by;
        ctx.globalAlpha = Math.sin(t * Math.PI);
        ctx.drawImage(spr, px - spr.width / 2, py - spr.height / 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  // regular skin: cluster names at their centroids when zoomed out
  if (!G && k < 1.1 && !any && (!light || scene.nodes.length > 40)) {
    ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of m.centroids.slice(0, 8)) {
      if (c.n < 3) continue;
      const x = X(c.x);
      const y = Y(c.y);
      const t = c.label.length > 26 ? c.label.slice(0, 25) + '…' : c.label;
      const w = ctx.measureText(t).width + 16;
      ctx.globalAlpha = Math.max(0, Math.min(1, (1.1 - k) * 2.2));
      ctx.fillStyle = light ? '#FFFFFF' : 'rgba(9,13,30,.72)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x - w / 2, y - 10, w, 20, 10) : ctx.rect(x - w / 2, y - 10, w, 20);
      ctx.fill();
      ctx.strokeStyle = light ? paperColor(c.color) : rgba(c.color.startsWith('#') ? c.color : '#8CB6FF', 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = light ? '#17253A' : '#E4EBFF';
      ctx.fillText(t, x, y + 0.5);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
  }

  // nodes
  for (let i = 0; i < scene.nodes.length; i++) {
    const n = scene.nodes[i];
    const on = lit.has(n.id);
    if (on) continue; // lit nodes are drawn last, on top
    const c = colorOf(i);
    const r = n.r * zr * (G ? (m.hubs.has(i) ? 2.4 : n.kind === 'Class' || n.kind === 'Component' || n.kind === 'Interface' ? 1.6 : n.kind === 'File' || n.kind === 'Folder' ? 1.5 : 1.3) : 1) * (G && any ? 0.78 : 1);
    // unlit nodes recede while something is lit: faint in both skins, smaller in the glossy one
    ctx.globalAlpha = any ? (G ? 0.13 : 0.22) : G ? 0.95 : 0.82;
    if (light) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(X(n.x), Y(n.y), r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const spr = G ? glossy(c, r * dpr) : matte(c, r * dpr);
    const sw = spr.width / dpr;
    ctx.drawImage(spr, X(n.x) - sw / 2, Y(n.y) - sw / 2, sw, sw);
    if (G && !any && m.hubs.has(i)) sun(ctx, X(n.x), Y(n.y), r, i, ps.now, ps.reduced);
    else if (G && !any && (n.kind === 'Class' || n.kind === 'Component' || n.kind === 'Interface') && r > 4) {
      ctx.strokeStyle = rgba(c, 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(X(n.x), Y(n.y), r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (const id of ps.lit) {
    const i = m.idx.get(id);
    if (i == null) continue;
    const n = scene.nodes[i];
    const c = colorOf(i);
    const x = X(n.x);
    const y = Y(n.y);
    const r = n.r * zr * (G ? (m.hubs.has(i) ? 2.5 : 1.7) : 1.35) + 1.5;
    if (G) {
      const spr = glossy(c, r * dpr);
      const sw = spr.width / dpr;
      ctx.drawImage(spr, x - sw / 2, y - sw / 2, sw, sw);
      if (m.hubs.has(i) || id === ps.lit[0]) sun(ctx, x, y, r, i, ps.now, ps.reduced);
    } else {
      ctx.shadowColor = c;
      ctx.shadowBlur = light ? 0 : 14;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
    const t0 = ps.since.get(id);
    if (t0 != null && !ps.reduced) {
      const t = (ps.now - t0) / (light ? 280 : 1400);
      if (t < 1) {
        animating = true;
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 2;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.arc(x, y, r + t * 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }
  if (G && !any && !ps.reduced && m.hubs.size) animating = true; // the suns' rings turn slowly

  labelsOf(ctx, scene, ps, m, X, Y, zr, colorOf);

  const sel = ps.selected;
  if (sel && m.idx.has(sel)) {
    const n = scene.nodes[m.idx.get(sel)!];
    ctx.strokeStyle = light ? '#102D60' : G ? '#FFE3A3' : '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.setLineDash(G ? [4, 4] : []);
    ctx.beginPath();
    ctx.arc(X(n.x), Y(n.y), n.r * zr * (G ? 1.8 : 1.35) + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  return animating;
}

/** The glossy hub: two thin rings and a sunburst of ticks that turns slowly. */
export function sun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, now: number, still: boolean): void {
  const rot = still ? 0 : (now / 9000) % (Math.PI * 2);
  ctx.save();
  ctx.strokeStyle = 'rgba(233,194,123,.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(71,220,203,.35)';
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.75, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(240,205,140,.7)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 0; i < 56; i++) {
    const a = rot + (i / 56) * Math.PI * 2;
    const len = r * (0.18 + (((seed * 31 + i * 17) % 11) / 11) * 0.35);
    ctx.moveTo(x + Math.cos(a) * r * 1.95, y + Math.sin(a) * r * 1.95);
    ctx.lineTo(x + Math.cos(a) * (r * 1.95 + len), y + Math.sin(a) * (r * 1.95 + len));
  }
  ctx.stroke();
  ctx.restore();
}

function labelsOf(ctx: CanvasRenderingContext2D, scene: Scene, ps: PaintState, m: SceneMeta, X: (x: number) => number, Y: (y: number) => number, zr: number, colorOf: (i: number) => string): void {
  const G = ps.skin === 'glossy';
  const light = ps.skin === 'light';
  const ids = ps.lit.slice(0, ps.labels);
  if (G && !ps.lit.length) for (const i of m.hubs) ids.push(scene.nodes[i].id);
  if (ps.labelAll) for (const i of topByDegree(scene, m, 40)) if (!ids.includes(scene.nodes[i].id)) ids.push(scene.nodes[i].id);
  const sel = ps.selected;
  if (sel && m.idx.has(sel) && !ids.includes(sel)) ids.push(sel);
  if (ps.hover >= 0 && scene.nodes[ps.hover] && !ids.includes(scene.nodes[ps.hover].id)) ids.push(scene.nodes[ps.hover].id);
  if (light) {
    // Place the most relevant labels first. A small repository needs recognisable
    // entry points even before a question or a selection lights the graph.
    if (!ps.lit.length && !ps.labelAll && (scene.nodes.length <= 40 || ps.view.s >= 1.1)) {
      for (const i of topByDegree(scene, m, Math.min(12, ps.labels))) {
        if (!ids.includes(scene.nodes[i].id)) ids.push(scene.nodes[i].id);
      }
    }
    for (const id of [sel, scene.nodes[ps.hover]?.id]) {
      if (id && ids.includes(id)) ids.unshift(...ids.splice(ids.indexOf(id), 1));
    }
  }
  ctx.textBaseline = 'middle';
  const placed: [number, number, number, number][] = [];
  const free = (x: number, y: number, w: number): boolean => !placed.some(([a, b, c, d]) => x < c && x + w > a && y - 9 < d && y + 9 > b);
  // A readable label must clear the other nodes as well as earlier labels.
  // Bound this extra collision check to small scenes to keep drag latency low.
  const clearNodes = (x: number, y: number, w: number) => scene.nodes.length > 100 || !scene.nodes.some(n => {
    const radius = n.r * zr * 1.35 + 4;
    return X(n.x) > x - radius && X(n.x) < x + w + radius && Math.abs(Y(n.y) - y) < radius + 11;
  });
  for (const id of ids) {
    const i = m.idx.get(id);
    if (i == null) continue;
    const n = scene.nodes[i];
    const must = id === sel || scene.nodes[ps.hover]?.id === id;
    const text = n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label;
    if (light) {
      ctx.font = '600 12px "Geist Mono", ui-monospace, Menlo, monospace';
      const w = ctx.measureText(text).width + 16;
      const r = n.r * zr * 1.35 + 8;
      const x = X(n.x), y = Y(n.y);
      const anchors = [
        [x + r, y], [x - r - w, y], [x - w / 2, y - r - 11], [x - w / 2, y + r + 11],
        [x + r, y - 16], [x - r - w, y - 16], [x + r, y + 16], [x - r - w, y + 16],
      ];
      const at = anchors.find(([a, b]) => a >= 4 && a + w < ps.w - 4 && b >= 14 && b + 14 < ps.h
        && (a + w < ps.w - 50 || b < ps.h - 310) && free(a, b, w) && clearNodes(a, b, w));
      if (!at && !must) continue;
      const [a, b] = at || [Math.max(4, Math.min(x + r, ps.w - w - 4)), y];
      placed.push([a - 4, b - 16, a + w + 4, b + 16]);
      ctx.fillStyle = must ? '#1D52DB' : '#FFFFFF';
      ctx.strokeStyle = must ? '#1D52DB' : '#BAC9DC';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(a, b - 11, w, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = must ? '#FFFFFF' : '#17253A';
      ctx.fillText(text, a + 8, b + 0.5);
    } else if (G) {
      const hub = m.hubs.has(i);
      ctx.font = `${hub ? 500 : 500} ${hub ? 14 : 12}px "Barlow Semi Condensed", "Barlow", ui-sans-serif, system-ui, sans-serif`;
      const w = ctx.measureText(text).width;
      const r = n.r * zr * (hub ? 2 : 1.5) + 2;
      let x = X(n.x) + r + (hub ? 16 : 7);
      const y = Y(n.y) - 3;
      if (!free(x, y, w + 4)) {
        const left = X(n.x) - r - 7 - w;
        if (free(left, y, w)) x = left;
        else if (!must) continue;
      }
      placed.push([x - 2, y - 10, x + w + 2, y + 20]);
      ctx.shadowColor = 'rgba(0,0,0,.8)';
      ctx.shadowBlur = 6;
      ctx.fillStyle = '#F2FAF8';
      ctx.fillText(text, x, y);
      ctx.shadowBlur = 0;
      // the count chip (relations), like the reference's percentage chips
      const chip = String(m.deg[i]);
      ctx.font = '600 9.5px "Barlow", ui-sans-serif, system-ui, sans-serif';
      const cw = ctx.measureText(chip).width + 10;
      ctx.fillStyle = 'rgba(255,255,255,.09)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y + 9, cw, 13, 3) : ctx.rect(x, y + 9, cw, 13);
      ctx.fill();
      ctx.fillStyle = '#E9C27B';
      ctx.fillText(chip, x + 5, y + 15.5);
    } else {
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const w = ctx.measureText(text).width + 12;
      let x = X(n.x) + 8;
      const y = Y(n.y) - 14;
      if (!free(x, y, w)) {
        const left = X(n.x) - 8 - w;
        if (free(left, y, w)) x = left;
        else if (!must) continue;
      }
      placed.push([x - 2, y - 11, x + w + 2, y + 11]);
      ctx.fillStyle = 'rgba(8,12,28,.9)';
      ctx.strokeStyle = id === sel ? '#FFFFFF' : colorOf(i);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y - 9, w, 18, 6) : ctx.rect(x, y - 9, w, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E8EEFF';
      ctx.fillText(text, x + 6, y + 0.5);
    }
  }
}

/** The best-connected node indexes of a scene (cached), for "Show all labels". */
const TOP = new WeakMap<Scene, number[]>();
function topByDegree(scene: Scene, m: SceneMeta, n: number): number[] {
  let t = TOP.get(scene);
  if (!t) {
    t = scene.nodes.map((_, i) => i).sort((a, b) => m.deg[b] - m.deg[a]).slice(0, 80);
    TOP.set(scene, t);
  }
  return t.slice(0, n);
}
