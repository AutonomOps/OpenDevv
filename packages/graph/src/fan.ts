/**
 * opendevv-graph/fan.ts
 *
 * The fan view (graph toolbar → Fan, offered only while an answer lights nodes or a node is selected). The focus sits
 * low on the left; a bundle of curved threads fans out from it to its relations, laid as beads along an arc. Each
 * bead carries the name, a chip (the relation and how sure it is, or the rank in the answer), a direction mark and a
 * three-cell battery: green when the relation was read from the source, amber when inferred, red for a guess.
 * Light travels along a few threads. All skins; screen coordinates (no pan or zoom), so it always fits the panel.
 */
import type { Scene } from './layout';
import { EDGE_TYPES } from './layout';
import type { PaintState } from './paint';
import { GLOSS, glossy, glow, metaOf, paperColor, sun } from './paint';

export interface FanItem {
  i: number;
  rel: string;
  dir: 'in' | 'out' | '';
  conf: number;
  rank: number;
}
export interface FanSpec {
  focus: number;
  items: FanItem[];
  mode: 'node' | 'answer';
}
export interface FanHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Relations of the selected node (node mode), or the rest of the answer around its best node (answer mode). */
export function fanSpec(scene: Scene, sel: string | null, lit: string[]): FanSpec | null {
  const m = metaOf(scene);
  const node = !!sel && m.idx.has(sel);
  const fid = node ? (sel as string) : lit.find((id) => m.idx.has(id));
  if (!fid) return null;
  const fi = m.idx.get(fid)!;
  // direct relations of the focus, first edge per neighbour
  const near = new Map<number, { rel: string; dir: 'in' | 'out'; conf: number }>();
  for (let e = 0; e < scene.edges.length; e += 2) {
    const a = scene.edges[e];
    const b = scene.edges[e + 1];
    if (a !== fi && b !== fi) continue;
    const o = a === fi ? b : a;
    if (!near.has(o)) near.set(o, { rel: EDGE_TYPES[scene.types[e >> 1]] || 'RELATED', dir: a === fi ? 'out' : 'in', conf: scene.conf ? scene.conf[e >> 1] : 0.9 });
  }
  const items: FanItem[] = [];
  if (node) {
    const litSet = new Set(lit);
    for (const [o, r] of near) items.push({ i: o, rel: r.rel, dir: r.dir, conf: r.conf, rank: 0 });
    items.sort((x, y) => Number(litSet.has(scene.nodes[y.i].id)) - Number(litSet.has(scene.nodes[x.i].id)) || m.deg[y.i] - m.deg[x.i]);
  } else {
    const rest = lit.filter((id) => id !== fid && m.idx.has(id));
    rest.forEach((id, r) => {
      const i = m.idx.get(id)!;
      const d = near.get(i);
      // no direct relation: the battery shows how high the answer ranked it
      items.push({ i, rel: d ? d.rel : scene.nodes[i].kind.toUpperCase(), dir: d ? d.dir : '', conf: d ? d.conf : Math.max(0.2, 1 - r / Math.max(6, rest.length)), rank: r + 2 });
    });
  }
  items.forEach((it, k) => (it.rank = it.rank || k + 1));
  return { focus: fi, items, mode: node ? 'node' : 'answer' };
}

const rgbOf = (h: string): [number, number, number] => {
  const v = /^#([0-9a-f]{6})$/i.test(h) ? parseInt(h.slice(1), 16) : 0x8899aa;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const rgba = (h: string, a: number): string => {
  const [r, g, b] = rgbOf(h);
  return `rgba(${r},${g},${b},${a})`;
};
const level = (c: number): 1 | 2 | 3 => (c >= 0.85 ? 3 : c >= 0.5 ? 2 : 1);
export const PAPER_BATTERY: Record<1 | 2 | 3, string> = { 3: '#08704E', 2: '#965208', 1: '#B03228' };
export const BATTERY: Record<1 | 2 | 3, string> = { 3: '#2FD69B', 2: '#F4A93A', 1: '#F2555A' };
const bez = (t: number, a: number, b: number, c: number, d: number): number => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};
function clip(ctx: CanvasRenderingContext2D, s: string, w: number): string {
  if (ctx.measureText(s).width <= w) return s;
  let t = s;
  while (t.length > 2 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1);
  return t + '…';
}
function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** A three-cell battery (filled cells = level), drawn at x, y (top-left). Returns its width. */
export function battery(ctx: CanvasRenderingContext2D, x: number, y: number, lv: 1 | 2 | 3, light = false): number {
  const c = (light ? PAPER_BATTERY : BATTERY)[lv];
  round(ctx, x, y, 30, 12, 3.5);
  ctx.fillStyle = light ? '#FFFFFF' : 'rgba(0,0,0,.38)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = rgba(c, 0.85);
  ctx.stroke();
  for (let k = 0; k < 3; k++) {
    round(ctx, x + 2.5 + k * 8.5, y + 2.5, 7.5, 7, 1.8);
    ctx.fillStyle = k < lv ? c : light ? '#DBE3EC' : 'rgba(255,255,255,.07)';
    ctx.fill();
  }
  return 30;
}

/** Paints the fan. Fills `hits` with each item's clickable box. Returns true while light travels. */
export function paintFan(ctx: CanvasRenderingContext2D, scene: Scene, ps: PaintState, dpr: number, spec: FanSpec, hits: FanHit[]): boolean {
  const G = ps.skin === 'glossy';
  const light = ps.skin === 'light';
  const W = ps.w;
  const H = ps.h;
  hits.length = 0;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const font = G ? '"Barlow", ui-sans-serif, system-ui, sans-serif' : 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  const labelW = light ? Math.max(130, Math.min(250, W * 0.38)) : Math.max(178, Math.min(280, W * 0.36));
  const fx = Math.max(light ? 32 : 52, W * 0.1);
  // beads sit on the right-hand arc of a circle around the focus, evenly spaced in height (labels never collide)
  const top = light && W > 480 ? 110 : 66;
  const bottom = H - (light && W >= 560 && H >= 340 ? 140 : 70);
  const fy = Math.max(top + 40, Math.min(bottom - 40, H * 0.54));
  const R = Math.max(light ? 40 : 90, Math.min(W - (light ? 56 : 16) - labelW - fx, Math.max(fy - top, bottom - fy) + 24));
  const reach = Math.min(R * 0.94, Math.max(fy - top, bottom - fy));
  const lo = Math.max(top, fy - reach);
  const hi = Math.min(bottom, fy + reach);
  const cap = Math.max(3, Math.min(18, Math.floor((hi - lo) / 38) + 1));
  const items = spec.items.slice(0, cap);
  const more = spec.items.length - items.length;
  const pal = light ? ['#1D52DB', '#067855'] : G ? ['#86E6E1', '#E8D3A0'] : ['#9CC0FF', '#E1E8FF'];
  const dy = items.length > 1 ? Math.max(38, Math.min(64, (hi - lo) / (items.length - 1))) : 0;
  const span = dy * Math.max(0, items.length - 1);
  const y0 = Math.max(lo, Math.min(hi - span, fy - span * 0.55));
  const pos = items.map((_, j) => {
    const y = y0 + j * dy;
    return [fx + Math.sqrt(Math.max(0, R * R - (y - fy) * (y - fy))), y] as [number, number];
  });
  const ctl = (j: number): [number, number, number, number, number, number, number, number] => {
    const [bx, by] = pos[j];
    return [fx, fy, fx + (bx - fx) * 0.5, fy - (fy - by) * 0.08, bx - (bx - fx) * 0.32, by + (fy - by) * 0.18, bx, by];
  };
  let animating = false;

  // threads: faint at the focus, bright where they reach their bead
  ctx.lineCap = 'round';
  items.forEach((it, j) => {
    const c = pal[j % 2];
    const [x0, y0, x1, y1, x2, y2, x3, y3] = ctl(j);
    const gr = ctx.createLinearGradient(x0, y0, x3, y3);
    gr.addColorStop(0, rgba(c, 0.1));
    gr.addColorStop(0.55, rgba(c, 0.45));
    gr.addColorStop(1, rgba(c, 0.9));
    const hot = ps.hover === it.i;
    ctx.strokeStyle = light ? hot ? '#1D52DB' : '#7C9DC3' : gr;
    ctx.lineWidth = hot ? 2.4 : G ? 1.45 : 1.25;
    ctx.shadowColor = rgba(c, 0.55);
    ctx.shadowBlur = light ? 0 : hot ? 12 : 6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
  // the arc the beads sit on
  ctx.strokeStyle = light ? '#B8CADF' : G ? 'rgba(190,235,230,.2)' : 'rgba(180,200,255,.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const aTop = Math.asin(Math.max(-1, Math.min(1, (y0 - 14 - fy) / R)));
  const aBot = Math.asin(Math.max(-1, Math.min(1, (y0 + span + 14 - fy) / R)));
  ctx.arc(fx, fy, R + 1, aTop, aBot);
  ctx.stroke();
  // light travelling along a few threads (one warm, the others white)
  if (!light && !ps.reduced && items.length) {
    animating = true;
    for (let k = 0; k < Math.min(3, items.length); k++) {
      const j = Math.floor((k * 0.37 + 0.13) * items.length) % items.length;
      const t = (ps.now / 2600 + k * 0.31) % 1;
      const [x0, y0, x1, y1, x2, y2, x3, y3] = ctl(j);
      const spr = glow(k === 1 ? '#FFF2A0' : '#FFFFFF', k === 1 ? 14 : 10);
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.95;
      ctx.drawImage(spr, bez(t, x0, x1, x2, x3) - spr.width / 2, bez(t, y0, y1, y2, y3) - spr.height / 2);
    }
    ctx.globalAlpha = 1;
  }

  // beads and their labels
  items.forEach((it, j) => {
    const [bx, by] = pos[j];
    const n = scene.nodes[it.i];
    const hot = ps.hover === it.i || ps.selected === n.id;
    if (!light) {
      // comet tail
      const tail = ctx.createLinearGradient(bx - 28, by + 4, bx, by);
      tail.addColorStop(0, G ? 'rgba(255,220,150,0)' : 'rgba(190,210,255,0)');
      tail.addColorStop(1, G ? 'rgba(255,220,150,.6)' : 'rgba(190,210,255,.55)');
      ctx.strokeStyle = tail;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx - 28, by + 4);
      ctx.lineTo(bx - 3, by);
      ctx.stroke();
    }
    const r = hot ? 8.5 : 6.5;
    if (G) {
      const spr = glossy('#E2B66A', r * dpr);
      const sw = spr.width / dpr;
      ctx.drawImage(spr, bx - sw / 2, by - sw / 2, sw, sw);
    } else {
      ctx.shadowColor = '#8CB6FF';
      ctx.shadowBlur = light ? 0 : hot ? 16 : 9;
      ctx.fillStyle = light ? paperColor(n.color) : '#EAF1FF';
      ctx.beginPath();
      ctx.arc(bx, by, r - 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (hot) {
      ctx.strokeStyle = light ? '#1D52DB' : G ? 'rgba(255,227,163,.9)' : 'rgba(255,255,255,.9)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(bx, by, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const lx = bx + 16;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `${hot ? 600 : 500} ${G ? 15 : 13.5}px ${font}`;
    ctx.fillStyle = light ? hot ? '#1D52DB' : '#17253A' : hot ? '#FFFFFF' : G ? '#EEF7F5' : '#E8EEFF';
    ctx.fillText(clip(ctx, n.label, labelW - 8), lx, by - 3);
    // chip: relation and certainty (node mode) or rank and kind (answer mode)
    const chip = spec.mode === 'node' || it.dir ? `${it.rel} ${Math.round(it.conf * 100)}%` : `#${it.rank} ${it.rel}`;
    ctx.font = `600 10.5px ${font}`;
    const cw = ctx.measureText(chip).width + 12;
    round(ctx, lx, by + 4, cw, 16, 3);
    ctx.fillStyle = light ? '#EAF1FF' : G ? 'rgba(130,170,166,.3)' : 'rgba(120,150,230,.24)';
    ctx.fill();
    ctx.fillStyle = light ? '#204C92' : G ? '#DCEBE8' : '#DCE6FF';
    ctx.textBaseline = 'middle';
    ctx.fillText(chip, lx + 6, by + 12.5);
    let x = lx + cw + 8;
    if (it.dir) {
      ctx.font = `600 13px ${font}`;
      ctx.fillStyle = light ? '#344765' : G ? '#BFD6D2' : '#B9C8EE';
      ctx.fillText(it.dir === 'in' ? '←' : '→', x, by + 12);
      x += 16;
    }
    battery(ctx, x, by + 6, level(it.conf), light);
    hits.push({ id: n.id, x: bx - 14, y: by - 20, w: labelW + 30, h: 42 });
  });
  if (more > 0 && pos.length) {
    const [bx, by] = pos[pos.length - 1];
    ctx.font = `500 12px ${font}`;
    ctx.fillStyle = light ? '#455064' : G ? '#8DA9A5' : '#9FB0D8';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`+${more} more ${spec.mode === 'node' ? 'relations' : 'lit nodes'}`, bx + 16, by + 44);
  }

  // the focus: a big sphere with its sunburst, named underneath
  const f = scene.nodes[spec.focus];
  const fc = light ? paperColor(f.color) : G ? (f.kind === 'File' || f.kind === 'Folder' ? '#E9C27B' : GLOSS[f.kind] || '#47DCCB') : f.color;
  const fr = 15;
  if (G) {
    const spr = glossy(fc, fr * dpr);
    const sw = spr.width / dpr;
    ctx.drawImage(spr, fx - sw / 2, fy - sw / 2, sw, sw);
    sun(ctx, fx, fy, fr, spec.focus, ps.now, ps.reduced);
    if (!ps.reduced) animating = true;
  } else {
    ctx.shadowColor = fc;
    ctx.shadowBlur = light ? 0 : 22;
    ctx.fillStyle = fc;
    ctx.beginPath();
    ctx.arc(fx, fy, fr - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  const below = fy + 66 < H;
  const ty = below ? fy + fr + 34 : fy - fr - 30;
  const tx = Math.max(10, fx - 26);
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 ${G ? 17 : 15}px ${font}`;
  ctx.fillStyle = light ? '#17253A' : '#FFFFFF';
  // Knock out any strands that cross the focus text in a crowded light fan.
  const focusLabel = clip(ctx, f.label, Math.max(120, R * 0.6));
  if (light) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#F8FAFD';
    ctx.strokeText(focusLabel, tx, ty);
  }
  ctx.fillText(focusLabel, tx, ty);
  ctx.font = `500 12px ${font}`;
  ctx.fillStyle = light ? '#1D52DB' : G ? '#E9C27B' : '#8CB6FF';
  const sub = spec.mode === 'node' ? `${f.kind} · ${spec.items.length} relation${spec.items.length === 1 ? '' : 's'}` : `Best match · ${spec.items.length + 1} lit by the answer`;
  if (light) ctx.strokeText(sub, tx, ty + 18);
  ctx.fillText(sub, tx, ty + 18);
  hits.push({ id: f.id, x: fx - 20, y: fy - 20, w: 40, h: 40 });
  return animating;
}
