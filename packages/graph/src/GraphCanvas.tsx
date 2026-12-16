/** @jsx h */
/**
 * opendevv-graph/GraphCanvas.tsx
 *
 * Canvas renderer for OpenDevv-Graph scenes (layout.ts), mounted from templates as the global `OpenDevvGraphCanvas`.
 * Three skins (paint.ts): "light" (paper), "regular" (ink-blue night sky) and "glossy" (teal control room with glossy spheres and
 * travelling light). The skin follows the app-wide switch (skin.ts) unless the host passes one.
 *
 * Toolbar (every host): zoom in / out, fit, Fan (only while nodes are lit or one is selected: fan.ts), an Expand split
 * button and the graph style switch. Expand grows the graph over the host's chat when the host passes `split` +
 * `onSplit` (Ask Code), otherwise it maximizes the canvas in the window. Its menu: full screen, expand / maximize,
 * graph ½ · chat ½ and graph ¾ · chat ¼ (split hosts), fit the whole graph, zoom to the selection, all labels, save
 * as PNG. Wheel or the buttons zoom, dragging pans, double-click fits, Esc closes the menu or the maximized view.
 *
 * Props: scene, lit (ids, best first), selected, onPick(id|null), onHover(id|null), labels (max lit labels), skin,
 * legend (default true), compact, toolbar ('top' | 'bottom', glossy), split + onSplit (host layout).
 */
import { h, react } from '../../runtime/src/shared/react';
import type { FanHit } from './fan';
import { BATTERY, PAPER_BATTERY, fanSpec, paintFan } from './fan';
import type { Scene } from './layout';
import type { GraphSkin, PaintState, View } from './paint';
import { FAMILIES, metaOf, paint, paperColor } from './paint';
import { graphSkin, onGraphSkin, setGraphSkin } from './skin';

export type GraphSplit = 'half' | 'wide' | 'graph';

export interface GraphCanvasProps {
  scene: Scene | null;
  lit?: string[];
  selected?: string | null;
  onPick?: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  labels?: number;
  skin?: GraphSkin;
  legend?: boolean;
  compact?: boolean;
  /** Where the glossy toolbar sits ('top' centre by default; 'bottom' when the host draws a header over the canvas). */
  toolbar?: 'top' | 'bottom';
  /** Host layout (Ask Code): 'half' graph ½ · chat ½, 'wide' graph ¾ · chat ¼, 'graph' graph only. */
  split?: GraphSplit;
  onSplit?: (s: GraphSplit) => void;
}

/** Pseudo-class styles for the toolbar menu (inline styles cannot express :hover), injected once per document. */
function ensureCss(): void {
  if (typeof document === 'undefined' || document.getElementById('eg-graph-css')) return;
  const s = document.createElement('style');
  s.id = 'eg-graph-css';
  s.textContent = '@keyframes eg-pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}.eg-menu-item:not(:disabled):hover{background:rgba(255,255,255,.08)!important}.eg-menu-item:not(:disabled):active{scale:.98}.eg-tool:not(:disabled):hover{filter:brightness(1.18)}.eg-tool:not(:disabled):active{scale:.92}.eg-tool{transition:scale .16s cubic-bezier(.2,.8,.2,1),filter .2s,box-shadow .2s,background .2s}@media (prefers-reduced-motion:reduce){.eg-tool,.eg-menu-item{transition:none}}';
  s.textContent += `
    [data-graph-skin="light"] :is(.eg-menu-item,.eg-tool):not(:disabled):hover {
      background:#EAF1FF !important; box-shadow:inset 0 0 0 1px #A9C3F8 !important; filter:none;
    }
    [data-graph-skin="light"] button:focus-visible { outline:2px solid #1D52DB; outline-offset:2px }
  `;
  document.head.appendChild(s);
}

const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Keep small Light plots sharp on high-density displays. Bound the bitmap
// to 16 megapixels (64 MB RGBA) even when the panel is expanded.
function pixelRatio(s: CanvasState): number {
  const limit = s.skin === 'light' ? Math.min(4, 4096 / Math.sqrt(Math.max(1, s.w * s.h))) : 2;
  return Math.min(window.devicePixelRatio || 1, limit);
}

/** Mutable renderer state kept in a ref (redraws never go through React). */
interface CanvasState {
  view: View;
  fit: string;
  hover: number;
  drag: null | { x: number; y: number; tx: number; ty: number; moved: boolean };
  raf: number;
  last: number;
  since: Map<string, number>;
  props: GraphCanvasProps;
  skin: GraphSkin;
  w: number;
  h: number;
  fan: boolean;
  labelAll: boolean;
  hits: FanHit[];
  prevSplit: GraphSplit;
}

const BG: Record<GraphSkin, string> = {
  light: '#F8FAFD',
  regular: 'radial-gradient(rgba(170,190,255,.07) 1px, transparent 1.2px) 0 0 / 22px 22px, radial-gradient(1200px 800px at 50% 40%, #141C38 0%, #0B1022 58%, #070A15 100%)',
  glossy: 'radial-gradient(rgba(170,255,240,.05) 1px, transparent 1.3px) 0 0 / 28px 28px, radial-gradient(900px 640px at 50% 45%, #174B4C 0%, #0C2D2F 46%, #051416 100%)',
};

/** Icon paths (24×24, stroked). */
const ICON = {
  zoomIn: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.5 20.5l-4.2-4.2M11 8v6M8 11h6',
  zoomOut: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.5 20.5l-4.2-4.2M8 11h6',
  fit: 'M4 9V5h4M16 4h4v4M20 15v4h-4M8 20H4v-4M9.5 12h5M12 9.5v5',
  fan: 'M4 19.5C9 18 12 13 13.5 6M4 19.5c5-1.5 10-4.5 13.5-9.5M4 19.5c6-.5 11-2.5 15.5-6.5M13.5 4.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM18.6 8.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM20.4 11.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
  expand: 'M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5',
  restore: 'M4 14h6v6M20 10h-6V4M14 10l6.5-6.5M10 14l-6.5 6.5',
  caretUp: 'M7 14.5l5-5 5 5',
  caretDown: 'M7 9.5l5 5 5-5',
  full: 'M8 3.5H5A1.5 1.5 0 0 0 3.5 5v3M20.5 8V5A1.5 1.5 0 0 0 19 3.5h-3M3.5 16v3A1.5 1.5 0 0 0 5 20.5h3M16 20.5h3a1.5 1.5 0 0 0 1.5-1.5v-3',
  half: 'M3.5 5.5h17v13h-17zM12 5.5v13',
  wide: 'M3.5 5.5h17v13h-17zM16 5.5v13',
  target: 'M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  labels: 'M20 13.2l-6.8 6.8a1.8 1.8 0 0 1-2.6 0L3.5 13V3.5H13l7 7a1.9 1.9 0 0 1 0 2.7zM8 8h.01',
  png: 'M4 5h16v14H4zM4 15.5l4.5-4.5 5 5M13.5 14l2.5-2.5 4 4M15.5 7.8a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
  skin: 'M12 3l1.9 4.9L18.8 9.8l-4.9 1.9L12 16.6l-1.9-4.9L5.2 9.8l4.9-1.9zM18.5 15l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
};
function Icon(p: { d: string; size?: number; color?: string }): any {
  const s = p.size || 15;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={p.color || 'currentColor'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', pointerEvents: 'none' }}>
      <path d={p.d} />
    </svg>
  );
}

export function GraphCanvas(p: GraphCanvasProps): any {
  const R = react();
  ensureCss();
  const wrap = R.useRef(null);
  const cv = R.useRef(null);
  const [skinState, setSkinState] = R.useState(graphSkin());
  const skin: GraphSkin = p.skin || skinState;
  const init: CanvasState = { view: { s: 1, tx: 0, ty: 0 }, fit: '', hover: -1, drag: null, raf: 0, last: 0, since: new Map<string, number>(), props: p, skin, w: 0, h: 0, fan: false, labelAll: false, hits: [], prevSplit: 'half' };
  const st = R.useRef(init) as { current: CanvasState };
  const [ui, setUi] = R.useState({ fan: false, menu: false, max: false, labels: false });
  const [, bump] = R.useState(0);
  const [tip, setTip] = R.useState(null as null | { x: number; y: number; title: string; sub: string });
  const canFan = !!p.scene && (!!p.selected || !!(p.lit && p.lit.length));
  st.current.props = p;
  st.current.skin = skin;
  st.current.fan = ui.fan && canFan;
  st.current.labelAll = ui.labels;

  const draw = (): void => {
    const s = st.current;
    const c = cv.current as HTMLCanvasElement | null;
    const scene = s.props.scene;
    if (!c || !scene) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const now = performance.now();
    // A style change can alter the rendering scale without a resize.
    const dpr = pixelRatio(s);
    const width = Math.round(s.w * dpr), height = Math.round(s.h * dpr);
    if (c.width !== width) c.width = width;
    if (c.height !== height) c.height = height;
    const ps: PaintState = { view: s.view, w: s.w, h: s.h, hover: s.hover, selected: s.props.selected || null, lit: s.props.lit || [], since: s.since, labels: s.props.labels ?? 28, skin: s.skin, now, reduced: reduced(), labelAll: s.labelAll };
    const spec = s.fan ? fanSpec(scene, s.props.selected || null, s.props.lit || []) : null;
    const more = spec ? paintFan(ctx, scene, ps, dpr, spec, s.hits) : paint(ctx, scene, ps, dpr);
    cancelAnimationFrame(s.raf);
    s.raf = 0;
    // Use a full refresh for short Light selection pulses. Cap ambient motion on the dark styles, never in a hidden tab
    if (more && !document.hidden) {
      const tick = (): void => {
        if (performance.now() - s.last < (s.skin === 'light' ? 15 : 24)) {
          s.raf = requestAnimationFrame(tick);
          return;
        }
        s.last = performance.now();
        draw();
      };
      s.raf = requestAnimationFrame(tick);
    }
  };

  /** Frames the given nodes (default: the lit ones when there are a few, else everything). */
  const fitTo = (only?: string[]): void => {
    const s = st.current;
    const scene = s.props.scene;
    if (!scene || !scene.nodes.length || !s.w) return;
    const ids = only || s.props.lit || [];
    const focus = ids.length ? scene.nodes.filter((n) => ids.includes(n.id)) : [];
    const use = focus.length > (only ? 0 : 2) ? focus : scene.nodes;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of use) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }
    const pad = s.skin === 'glossy' ? 80 : s.skin === 'light' ? Math.min(114, s.w * .21, s.h * .21) : 60;
    const k = Math.min(only && use.length < 3 ? 2.2 : s.skin === 'light' ? 6 : 3, Math.max(0.15, Math.min((s.w - pad * 2) / Math.max(1, maxX - minX), (s.h - pad * 2) / Math.max(1, maxY - minY))));
    s.view = { s: k, tx: s.w / 2 - ((minX + maxX) / 2) * k, ty: s.h / 2 - ((minY + maxY) / 2) * k };
  };
  const fit = (): void => fitTo();

  R.useEffect(() => {
    const el = wrap.current as HTMLElement | null;
    const c = cv.current as HTMLCanvasElement | null;
    if (!el || !c) return undefined;
    const size = (): void => {
      const s = st.current;
      const r = el.getBoundingClientRect();
      const grew = Math.abs(r.width - s.w) > 40 || Math.abs(r.height - s.h) > 40;
      s.w = Math.max(1, r.width);
      s.h = Math.max(1, r.height);
      // first paint, or the panel changed size a lot (expand, split, full screen): frame the graph again
      if (!s.fit || grew) {
        fit();
        s.fit = s.props.scene ? s.props.scene.key : '';
      }
      draw();
      bump((x: number) => x + 1);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null;
    if (ro) ro.observe(el);
    size();
    const off = onGraphSkin((k) => setSkinState(k));
    const vis = () => !document.hidden && draw();
    const fs = () => bump((x: number) => x + 1);
    document.addEventListener('visibilitychange', vis);
    document.addEventListener('fullscreenchange', fs);
    return () => {
      if (ro) ro.disconnect();
      off();
      document.removeEventListener('visibilitychange', vis);
      document.removeEventListener('fullscreenchange', fs);
      cancelAnimationFrame(st.current.raf);
    };
  }, []);

  // Esc closes the menu, then the maximized view
  R.useEffect(() => {
    if (!ui.menu && !ui.max) return undefined;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setUi((u: typeof ui) => (u.menu ? { ...u, menu: false } : { ...u, max: false }));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [ui.menu, ui.max]);

  // refit when the scene changes; remember when each node lit up; repaint on skin / mode changes
  const litKey = (p.lit || []).join('|');
  R.useEffect(() => {
    const s = st.current;
    const now = performance.now();
    const live = new Set(p.lit || []);
    for (const id of live) if (!s.since.has(id)) s.since.set(id, now);
    for (const id of [...s.since.keys()]) if (!live.has(id)) s.since.delete(id);
    const key = p.scene ? p.scene.key : '';
    if (key !== s.fit) {
      s.fit = key;
      fit();
    }
    draw();
  }, [p.scene, litKey, p.selected, skin, ui.fan, ui.labels, canFan]);

  /** Scene index under the pointer (fan items in the fan view). */
  const pick = (ev: any): number => {
    const s = st.current;
    const scene = s.props.scene;
    const c = cv.current as HTMLCanvasElement | null;
    if (!scene || !c) return -1;
    const r = c.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const my = ev.clientY - r.top;
    if (s.fan) {
      const hit = s.hits.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
      return hit ? (metaOf(scene).idx.get(hit.id) ?? -1) : -1;
    }
    const x = (mx - s.view.tx) / s.view.s;
    const y = (my - s.view.ty) / s.view.s;
    let best = -1;
    let bd = Infinity;
    const reach = 9 / s.view.s;
    scene.nodes.forEach((n, i) => {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < n.r * (s.skin === 'glossy' ? 1.5 : 1) + reach && d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  const onWheel = (ev: any): void => {
    const s = st.current;
    const c = cv.current as HTMLCanvasElement | null;
    if (!c || s.fan) return;
    ev.preventDefault && ev.preventDefault();
    const r = c.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const my = ev.clientY - r.top;
    const f = Math.exp(-ev.deltaY * 0.0015);
    const k = Math.min(6, Math.max(0.08, s.view.s * f));
    s.view = { s: k, tx: mx - ((mx - s.view.tx) / s.view.s) * k, ty: my - ((my - s.view.ty) / s.view.s) * k };
    draw();
  };
  const zoomBy = (f: number): void => {
    const s = st.current;
    if (s.fan) return;
    const k = Math.min(6, Math.max(0.08, s.view.s * f));
    s.view = { s: k, tx: s.w / 2 - ((s.w / 2 - s.view.tx) / s.view.s) * k, ty: s.h / 2 - ((s.h / 2 - s.view.ty) / s.view.s) * k };
    draw();
  };
  const onDown = (ev: any): void => {
    const s = st.current;
    s.drag = { x: ev.clientX, y: ev.clientY, tx: s.view.tx, ty: s.view.ty, moved: false };
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {
      /* not capturable */
    }
  };
  const onMove = (ev: any): void => {
    const s = st.current;
    if (s.drag && !s.fan) {
      const dx = ev.clientX - s.drag.x;
      const dy = ev.clientY - s.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) s.drag.moved = true;
      s.view = { ...s.view, tx: s.drag.tx + dx, ty: s.drag.ty + dy };
      draw();
      return;
    }
    const i = pick(ev);
    if (i !== s.hover) {
      s.hover = i;
      const n = i >= 0 && s.props.scene ? s.props.scene.nodes[i] : null;
      const c = cv.current as HTMLCanvasElement | null;
      const r = c ? c.getBoundingClientRect() : { left: 0, top: 0 };
      const deg = n && s.props.scene ? metaOf(s.props.scene).deg[i] : 0;
      setTip(n ? { x: ev.clientX - r.left, y: ev.clientY - r.top, title: n.label, sub: `${n.kind}${n.file && n.kind !== 'File' ? ' · ' + n.file : n.kind === 'File' ? ' · ' + n.id : ''} · ${deg} relations` } : null);
      if (s.props.onHover) s.props.onHover(n ? n.id : null);
      draw();
    }
  };
  const onUp = (ev: any): void => {
    const s = st.current;
    const d = s.drag;
    s.drag = null;
    if (d && !d.moved) {
      const i = pick(ev);
      if (s.props.onPick) s.props.onPick(i >= 0 && s.props.scene ? s.props.scene.nodes[i].id : null);
    }
  };

  /* ───────────── expand, menu, export ───────────── */
  const hostSplit = typeof p.onSplit === 'function';
  const full = typeof document !== 'undefined' && !!document.fullscreenElement;
  const expanded = hostSplit ? p.split === 'graph' : ui.max;
  const setSplit = (m: GraphSplit): void => {
    if (!p.onSplit) return;
    if (m === 'graph' && p.split !== 'graph') st.current.prevSplit = (p.split as GraphSplit) || 'half';
    p.onSplit(m);
  };
  const toggleExpand = (): void => {
    if (hostSplit) setSplit(p.split === 'graph' ? st.current.prevSplit || 'half' : 'graph');
    else setUi((u: typeof ui) => ({ ...u, max: !u.max, menu: false }));
  };
  const toggleFull = async (): Promise<void> => {
    const el = wrap.current as HTMLElement | null;
    if (!el) return;
    const target = (el.closest('section') as HTMLElement | null) || el;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch {
      // full screen not allowed here (an embedded frame): maximize in the window instead
      setUi((u: typeof ui) => ({ ...u, max: true }));
    }
  };
  const zoomToSelection = (): void => {
    const s = st.current;
    const scene = s.props.scene;
    if (!scene) return;
    const sel = s.props.selected;
    let ids: string[] = [];
    if (sel) {
      const m = metaOf(scene);
      const i = m.idx.get(sel);
      ids = [sel];
      if (i != null) for (let e = 0; e < scene.edges.length; e += 2) if (scene.edges[e] === i || scene.edges[e + 1] === i) ids.push(scene.nodes[scene.edges[e] === i ? scene.edges[e + 1] : scene.edges[e]].id);
    } else ids = (s.props.lit || []).slice();
    if (!ids.length) return;
    fitTo(ids.slice(0, 120));
    draw();
  };
  const savePng = (): void => {
    const c = cv.current as HTMLCanvasElement | null;
    if (!c) return;
    const out = document.createElement('canvas');
    out.width = c.width;
    out.height = c.height;
    const x = out.getContext('2d');
    if (!x) return;
    const g = x.createRadialGradient(out.width / 2, out.height * 0.45, 0, out.width / 2, out.height * 0.45, Math.max(out.width, out.height) * 0.65);
    g.addColorStop(0, skin === 'glossy' ? '#174B4C' : '#141C38');
    g.addColorStop(0.5, skin === 'glossy' ? '#0C2D2F' : '#0B1022');
    g.addColorStop(1, skin === 'glossy' ? '#051416' : '#070A15');
    x.fillStyle = skin === 'light' ? BG.light : g;
    x.fillRect(0, 0, out.width, out.height);
    x.drawImage(c, 0, 0);
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `opendevv-graph${st.current.fan ? '-fan' : ''}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const G = skin === 'glossy';
  const light = skin === 'light';
  const battery = light ? PAPER_BATTERY : BATTERY;
  const paper = light ? {
    background: '#FFFFFF', color: '#17253A', border: '1px solid #D2D9E4',
    boxShadow: '0 4px 12px rgba(18,37,65,.08)',
  } : {};
  const small = p.compact || st.current.w < 520;
  const B = small ? 28 : 32;
  const btn = (on = false, extra: Record<string, any> = {}): Record<string, any> => ({
    width: B + 'px',
    height: B + 'px',
    borderRadius: G ? '10px' : '9px',
    border: G ? '0' : `1px solid ${on ? 'rgba(140,182,255,.7)' : 'rgba(255,255,255,.14)'}`,
    background: G ? (on ? 'linear-gradient(180deg, rgba(120,98,40,.95), rgba(58,46,16,.95))' : 'linear-gradient(180deg, rgba(36,74,76,.95), rgba(12,34,36,.95))') : on ? 'rgba(52,86,190,.9)' : 'rgba(14,20,40,.82)',
    boxShadow: G ? `inset 0 1px 0 rgba(255,255,255,.12), inset 0 0 0 1px ${on ? 'rgba(246,220,150,.75)' : 'rgba(110,230,215,.22)'}, 0 6px 16px -8px rgba(0,0,0,.7)${on ? ', 0 0 14px rgba(233,194,123,.35)' : ''}` : on ? '0 0 14px rgba(110,150,255,.4)' : 'none',
    color: G ? (on ? '#FFE7B0' : '#CFF7F1') : '#DCE6FF',
    cursor: 'pointer',
    display: 'grid',
    placeItems: 'center',
    padding: '0',
    flex: 'none',
    ...(light && { ...paper, ...(on && { background: '#EAF1FF', border: '1px solid #A9C3F8', color: '#1D52DB' }) }),
    ...extra,
  });
  const scene = p.scene;
  const meta = scene ? metaOf(scene) : null;
  const fanOn = st.current.fan;
  const showLegend = p.legend !== false && !!scene && st.current.w >= 560 && st.current.h >= 340;
  const vertical = !G;
  const menuItems: { id: string; label: string; icon: string; on?: boolean; off?: boolean; run: () => void; sep?: boolean }[] = [
    hostSplit
      ? { id: 'expand', label: expanded ? 'Show the chat again' : 'Expand the graph over the chat', icon: expanded ? ICON.restore : ICON.expand, run: toggleExpand }
      : { id: 'max', label: ui.max ? 'Restore the panel' : 'Maximize in the window', icon: ui.max ? ICON.restore : ICON.expand, run: toggleExpand },
    { id: 'full', label: full ? 'Exit full screen' : 'Full screen', icon: ICON.full, run: () => void toggleFull() },
    ...(hostSplit
      ? [
          { id: 'half', label: 'Graph ½ · chat ½', icon: ICON.half, on: p.split === 'half' || !p.split, run: () => setSplit('half'), sep: true },
          { id: 'wide', label: 'Graph ¾ · chat ¼', icon: ICON.wide, on: p.split === 'wide', run: () => setSplit('wide') },
        ]
      : []),
    { id: 'fit', label: 'Fit the whole graph', icon: ICON.fit, run: () => (setUi((u: typeof ui) => ({ ...u, fan: false })), fitTo([]), draw()), sep: true },
    { id: 'zoom', label: 'Zoom to the selection', icon: ICON.target, off: !p.selected && !(p.lit && p.lit.length), run: () => (setUi((u: typeof ui) => ({ ...u, fan: false })), zoomToSelection()) },
    { id: 'labels', label: 'Show all labels', icon: ICON.labels, on: ui.labels, run: () => setUi((u: typeof ui) => ({ ...u, labels: !u.labels })) },
    { id: 'png', label: 'Save as image (PNG)', icon: ICON.png, run: savePng },
  ];
  const run = (it: (typeof menuItems)[number]) => {
    if (it.off) return;
    setUi((u: typeof ui) => ({ ...u, menu: false }));
    it.run();
  };
  const menuPos: Record<string, string> = vertical ? { right: `${B + 12}px`, bottom: '0' } : p.toolbar === 'bottom' ? { bottom: `${B + 16}px`, right: '0' } : { top: `${B + 16}px`, right: '0' };
  const menu = ui.menu ? (
    <div role="menu" aria-label="Graph view options" style={{ position: 'absolute', ...menuPos, zIndex: 5, width: '250px', padding: '6px', borderRadius: G ? '16px' : '12px', background: G ? 'linear-gradient(162deg, rgba(30,64,66,.97), rgba(8,24,26,.98))' : 'rgba(10,15,32,.97)', boxShadow: G ? 'inset 0 1px 0 rgba(255,255,255,.08), inset 0 0 0 1px rgba(140,240,225,.2), 0 24px 50px -20px rgba(0,0,0,.9)' : '0 0 0 1px rgba(255,255,255,.12), 0 22px 46px -18px rgba(0,0,0,.85)', backdropFilter: 'blur(12px)', animation: reduced() ? 'none' : 'eg-pop .16s ease-out both', maxHeight: Math.max(60, st.current.h - 120) + 'px', maxWidth: Math.max(120, st.current.w - 64) + 'px', overflowY: 'auto', ...paper }}>
      {menuItems.map((it) => (
        <div key={it.id}>
          {it.sep ? <div style={{ height: '1px', margin: '5px 6px', background: light ? '#E3E8F0' : G ? 'rgba(140,240,225,.14)' : 'rgba(255,255,255,.1)' }} /> : null}
          <button
            type="button"
            role="menuitem"
            disabled={!!it.off}
            onClick={() => run(it)}
            className="eg-menu-item"
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '10px', height: '34px', padding: '0 10px', border: '0', borderRadius: G ? '10px' : '8px', background: 'transparent', color: light ? it.off ? '#7A8394' : '#17253A' : it.off ? (G ? 'rgba(207,247,241,.35)' : 'rgba(220,230,255,.35)') : G ? '#E3F4F1' : '#E4EBFF', font: G ? '500 13px/1 "Barlow", ui-sans-serif, system-ui, sans-serif' : '500 12.5px/1 ui-sans-serif, system-ui, sans-serif', cursor: it.off ? 'default' : 'pointer', textAlign: 'left' }}
          >
            <span style={{ color: light ? it.on ? '#1D52DB' : '#455064' : it.on ? (G ? '#F3D58E' : '#8CB6FF') : G ? '#8FD9CF' : '#9FB6EA', flex: 'none' }}>
              <Icon d={it.icon} size={16} />
            </span>
            <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.label}</span>
            {it.on ? (
              <span style={{ color: light ? '#1D52DB' : G ? '#F3D58E' : '#8CB6FF', flex: 'none' }}>
                <Icon d={ICON.check} size={14} />
              </span>
            ) : null}
          </button>
        </div>
      ))}
    </div>
  ) : null;
  const controls = [
    <button key="in" className="eg-tool" type="button" aria-label="Zoom in" title="Zoom in" disabled={fanOn} style={btn(false, { opacity: fanOn ? 0.45 : 1 })} onClick={() => zoomBy(1.3)}>
      <Icon d={ICON.zoomIn} />
    </button>,
    <button key="out" className="eg-tool" type="button" aria-label="Zoom out" title="Zoom out" disabled={fanOn} style={btn(false, { opacity: fanOn ? 0.45 : 1 })} onClick={() => zoomBy(1 / 1.3)}>
      <Icon d={ICON.zoomOut} />
    </button>,
    <button key="fit" className="eg-tool" type="button" aria-label="Fit to view" title="Fit to view (double-click)" style={btn()} onClick={() => (setUi((u: typeof ui) => ({ ...u, fan: false })), fit(), draw())}>
      <Icon d={ICON.fit} />
    </button>,
    canFan ? (
      <button key="fan" className="eg-tool" type="button" aria-label="Fan view" aria-pressed={fanOn} title={fanOn ? 'Back to the graph' : p.selected ? 'Fan out the selected node’s relations' : 'Fan out what the answer lit'} style={btn(fanOn)} onClick={() => setUi((u: typeof ui) => ({ ...u, fan: !u.fan }))}>
        <Icon d={ICON.fan} size={16} />
      </button>
    ) : null,
    <div key="exp" style={{ position: 'relative', display: 'flex', flexDirection: vertical ? 'column' : 'row', gap: '1px', flex: 'none' }}>
      <button className="eg-tool" type="button" aria-label={expanded ? 'Restore' : 'Expand'} title={hostSplit ? (expanded ? 'Show the chat again' : 'Expand the graph over the chat') : expanded ? 'Restore' : 'Maximize'} style={btn(expanded, vertical ? { borderBottomLeftRadius: '3px', borderBottomRightRadius: '3px' } : { borderTopRightRadius: '3px', borderBottomRightRadius: '3px' })} onClick={toggleExpand}>
        <Icon d={expanded ? ICON.restore : ICON.expand} />
      </button>
      <button className="eg-tool" type="button" aria-label="More view options" aria-haspopup="menu" aria-expanded={ui.menu} title="Full screen, layout, labels, image" style={btn(ui.menu, vertical ? { height: '18px', borderTopLeftRadius: '3px', borderTopRightRadius: '3px' } : { width: '20px', borderTopLeftRadius: '3px', borderBottomLeftRadius: '3px' })} onClick={() => setUi((u: typeof ui) => ({ ...u, menu: !u.menu }))}>
        <Icon d={vertical || p.toolbar === 'bottom' ? ICON.caretUp : ICON.caretDown} size={13} />
      </button>
      {menu}
    </div>,
    <button key="skin" className="eg-tool" type="button" aria-label={G ? 'Switch to the regular graph' : 'Switch to the glossy graph'} title={G ? 'Graph style: glossy (switch to regular)' : `Graph style: ${skin} (switch to glossy)`} style={btn(G)} onClick={() => setGraphSkin(G ? 'regular' : 'glossy')}>
      <Icon d={ICON.skin} size={16} color={light ? '#455064' : G ? '#FFE3A3' : '#F3D58E'} />
    </button>,
    <button key="light" className="eg-tool" type="button" aria-label={light ? 'Switch to the regular graph' : 'Switch to the light graph'} title={light ? 'Graph style: light (switch to regular)' : 'Switch to the light graph'} style={btn(light)} onClick={() => setGraphSkin(light ? 'regular' : 'light')}>
      <Icon d={ICON.sun} size={16} />
    </button>,
  ];
  const rootStyle: Record<string, any> = ui.max ? { position: 'fixed', inset: '0', zIndex: 2147483000 } : { position: 'absolute', inset: '0' };
  return (
    <div ref={wrap} data-graph-skin={skin} style={{ ...rootStyle, overflow: 'hidden', background: BG[skin], transition: 'background .4s ease' }}>
      {G ? <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.55) 100%)' }} /> : null}
      <canvas
        ref={cv}
        style={{ position: 'relative', width: '100%', height: '100%', display: 'block', cursor: st.current.hover >= 0 ? 'pointer' : fanOn ? 'default' : 'grab', touchAction: 'none' }}
        onWheel={onWheel}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => {
          st.current.hover = -1;
          setTip(null);
          draw();
        }}
        onDoubleClick={() => {
          if (st.current.fan) return;
          fit();
          draw();
        }}
      />
      {ui.menu ? <div aria-hidden="true" onPointerDown={() => setUi((u: typeof ui) => ({ ...u, menu: false }))} style={{ position: 'absolute', inset: 0, zIndex: 4 }} /> : null}
      {tip ? (
        <div style={{ position: 'absolute', left: Math.max(6, Math.min(tip.x + 14, (st.current.w || 400) - 250)) + 'px', top: Math.max(6, Math.min(tip.y + 14, st.current.h - 86)) + 'px', maxWidth: '240px', pointerEvents: 'none', padding: '8px 10px', borderRadius: G ? '12px' : '9px', background: G ? 'linear-gradient(160deg, rgba(30,64,66,.97), rgba(10,28,30,.97))' : 'rgba(8,12,28,.94)', border: G ? '1px solid rgba(110,230,215,.28)' : '1px solid rgba(255,255,255,.14)', color: G ? '#EAF5F3' : '#E8EEFF', font: G ? '500 12px/1.35 "Barlow", ui-sans-serif, system-ui, sans-serif' : '500 11.5px/1.35 ui-sans-serif, system-ui, sans-serif', boxShadow: '0 14px 34px -14px rgba(0,0,0,.7)', zIndex: 3, ...paper }}>
          <div style={{ fontWeight: 650, wordBreak: 'break-all' }}>{tip.title}</div>
          <div style={{ color: light ? '#455064' : G ? '#8DA9A5' : '#9FB0D8', marginTop: '2px', wordBreak: 'break-all' }}>{tip.sub}</div>
        </div>
      ) : null}
      {G ? (
        <div style={{ position: 'absolute', left: '50%', [p.toolbar === 'bottom' ? 'bottom' : 'top']: '12px', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '6px', padding: '5px', borderRadius: '14px', background: 'rgba(4,16,18,.6)', boxShadow: 'inset 0 0 0 1px rgba(110,230,215,.14), 0 12px 30px -16px rgba(0,0,0,.8)', backdropFilter: 'blur(8px)', zIndex: 5 }}>{controls}</div>
      ) : (
        <div style={{ position: 'absolute', right: '10px', bottom: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', zIndex: 5 }}>{controls}</div>
      )}
      {showLegend && fanOn ? (
        <div style={{ position: 'absolute', left: '14px', bottom: '14px', padding: '10px 12px', borderRadius: G ? '14px' : '10px', background: G ? 'linear-gradient(160deg, rgba(28,60,62,.82), rgba(8,24,26,.86))' : 'rgba(8,12,28,.82)', boxShadow: G ? 'inset 0 0 0 1px rgba(110,230,215,.16)' : '0 0 0 1px rgba(255,255,255,.1)', color: G ? '#D9ECE9' : '#C9D5F5', font: G ? '500 12px/1 "Barlow", ui-sans-serif, sans-serif' : '500 11.5px/1 ui-sans-serif, system-ui, sans-serif', display: 'flex', flexDirection: 'column', gap: '7px', ...paper }}>
          {([3, 2, 1] as const).map((lv) => (
            <div key={lv} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ display: 'inline-flex', gap: '2px', padding: '2px', borderRadius: '4px', background: light ? '#FFFFFF' : 'rgba(0,0,0,.35)', boxShadow: `inset 0 0 0 1px ${battery[lv]}` }}>
                {[1, 2, 3].map((k) => (
                  <span key={k} style={{ width: '6px', height: '6px', borderRadius: '1.5px', background: k <= lv ? battery[lv] : light ? '#DBE3EC' : 'rgba(255,255,255,.07)' }} />
                ))}
              </span>
              {lv === 3 ? 'Read from the source' : lv === 2 ? 'Inferred' : 'A guess, or ranked low'}
            </div>
          ))}
        </div>
      ) : showLegend && meta ? (
        G ? (
          <div style={{ position: 'absolute', left: '14px', bottom: '14px', padding: '12px 14px', borderRadius: '16px', minWidth: '170px', background: 'linear-gradient(160deg, rgba(28,60,62,.82), rgba(8,24,26,.86))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.08), inset 0 0 0 1px rgba(110,230,215,.16), 0 18px 40px -20px rgba(0,0,0,.8)', backdropFilter: 'blur(10px)', font: '500 12.5px/1 "Barlow", ui-sans-serif, system-ui, sans-serif', color: '#D9ECE9' }}>
            <div style={{ font: '600 10.5px/1 "Barlow", ui-sans-serif, system-ui, sans-serif', letterSpacing: '.12em', color: '#8DA9A5', marginBottom: '10px' }}>LEGEND</div>
            {FAMILIES.map((f) => {
              const n = f.kinds.reduce((a, k) => a + (meta.kinds.get(k) || 0), 0);
              return n ? (
                <div key={f.label} style={{ display: 'flex', alignItems: 'center', gap: '9px', padding: '4px 0' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '2px 7px 2px 2px', borderRadius: '999px', background: 'rgba(255,255,255,.06)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: `radial-gradient(circle at 34% 28%, #fff, ${f.color} 45%, #102a2a)`, boxShadow: `0 0 8px ${f.color}` }} />
                    <span style={{ font: '600 9.5px/1 "Barlow", ui-sans-serif, sans-serif', color: '#BFD6D2' }}>{n}</span>
                  </span>
                  {f.label}
                </div>
              ) : null;
            })}
            <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(110,230,215,.14)', display: 'flex', justifyContent: 'space-between', gap: '10px', color: '#8DA9A5' }}>
              <span>Relations</span>
              <span style={{ color: '#E9C27B' }}>{scene!.edges.length / 2}</span>
            </div>
          </div>
        ) : scene!.legend.length ? (
          <div style={{ position: 'absolute', left: '10px', bottom: '10px', maxWidth: 'calc(100% - 70px)', display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {scene!.legend.slice(0, 6).map((l) => (
              <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '22px', padding: '0 8px', borderRadius: '999px', background: 'rgba(8,12,28,.78)', border: '1px solid rgba(255,255,255,.1)', color: '#C9D5F5', font: '500 11px/1 ui-sans-serif, system-ui, sans-serif', maxWidth: '200px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...paper }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: light ? paperColor(l.color) : l.color, flex: 'none' }} />
                {l.label}
              </span>
            ))}
          </div>
        ) : null
      ) : null}
    </div>
  );
}
