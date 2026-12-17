/** @jsx h */
/**
 * opendevv-graph/BuildUp.tsx
 *
 * The code graph building up while a repository is indexed for the first time, mounted from the OpenDevv page as the
 * global `OpenDevvGraphBuildUp`. It subscribes to the CodeGraph's events itself and redraws only its own canvas, so
 * indexing progress never re-renders the page around it:
 *   listing   the folder skeleton from the file list: a radial tree where each folder's arc follows its file count
 *   reading   every 24-file batch lights its files and adds a bead per symbol (at most 200 new beads per frame), with
 *             threads for the imports found so far (relative imports, a preview of the resolved graph)
 *   ready     the beads move to their places in the arranged scene, then the interactive glossy canvas takes over,
 *             with Close, Ask and Explore
 * Counters show files done of total, symbols, relations, cached versus parsed, the time left and the current path. The
 * canvas pans (drag), zooms (wheel) and names the file under the pointer. With reduced motion, whole batches appear
 * at once and nothing moves; the counters stay live.
 *
 * Props: graph (CodeGraph), scene (the arranged scene once the graph is ready), onCancel, onClose, onAsk, onExplore.
 */
import { h, react } from '../../runtime/src/shared/react';
import type { CodeGraph } from './indexer';
import type { Scene } from './layout';
import { glossy } from './paint';
import { GraphCanvas } from './GraphCanvas';

export interface BuildUpProps {
  graph: CodeGraph | null;
  scene: Scene | null;
  onCancel?: () => void;
  onClose?: () => void;
  onAsk?: () => void;
  onExplore?: () => void;
}

type P = { x: number; y: number };
type Bead = { x: number; y: number; r: number; color: string; born: number; file?: string };
type Stage = 'build' | 'tween' | 'done' | 'cancelled' | 'error';
interface Counts { done: number; total: number; symbols: number; parsed: number; cached: number; skipped: number; relations: number; note: string; phase: string }
interface State {
  graph: CodeGraph | null;
  at: Map<string, P>;
  tree: [P, P][];
  files: P[];
  beads: Bead[];
  queue: Bead[];
  threads: { a: P; b: P; born: number }[];
  fileCur: number;
  linkCur: number;
  view: { s: number; tx: number; ty: number };
  user: boolean;
  w: number;
  h: number;
  raf: number;
  last: number;
  lastBatch: number;
  eta: { t0: number; done0: number };
  counts: Counts;
  tween: { start: number; from: { s: number; tx: number; ty: number }; to: Map<Bead, P>; nodes: { x: number; y: number; r: number; color: string }[] } | null;
  drag: { x: number; y: number; tx: number; ty: number } | null;
}

// The glossy teal room of GraphCanvas.tsx, so the hand-off to the finished canvas does not flash.
const BG = 'radial-gradient(rgba(170,255,240,.05) 1px, transparent 1.3px) 0 0 / 28px 28px, radial-gradient(900px 640px at 50% 45%, #174B4C 0%, #0C2D2F 46%, #051416 100%)';
const FILE = '#F07AA8';
const FOLDER = '#E9C27B';
const SYMBOL = ['#4FD69C', '#47DCCB', '#A68BFA', '#F4A93A', '#5FE0A8', '#C58BF5'];
const PER_FRAME = 200;
const MAX_BEADS = 3200;
const MAX_THREADS = 2400;
const RING = 150;
const TWEEN_MS = 900;
const PHASE: Record<string, string> = { listing: 'Listing files', reading: 'Reading and parsing files', resolving: 'Resolving imports and calls', clustering: 'Finding clusters', flows: 'Tracing execution flows', search: 'Building search', done: 'Arranging the graph', cancelled: 'Indexing cancelled', error: 'Indexing failed' };

const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n: number): string => Math.round(n).toLocaleString();
const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hash = (s: string): number => {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return (x >>> 0) / 4294967296;
};

const fresh = (graph: CodeGraph | null): State => ({
  graph, at: new Map(), tree: [], files: [], beads: [], queue: [], threads: [], fileCur: 0, linkCur: 0,
  view: { s: 1, tx: 0, ty: 0 }, user: false, w: 0, h: 0, raf: 0, last: 0, lastBatch: 0, eta: { t0: 0, done0: 0 },
  counts: { done: 0, total: 0, symbols: 0, parsed: 0, cached: 0, skipped: 0, relations: 0, note: '', phase: 'listing' }, tween: null, drag: null,
});

/**
 * Lays the listing out as a radial tree: folders on rings by depth, each over an arc in proportion to its files, and
 * a folder's own files on a short spiral just outside it. Positions depend only on the paths, so they never move.
 */
function skeleton(paths: string[]): { at: Map<string, P>; tree: [P, P][]; files: P[] } {
  type Dir = { files: string[]; kids: Map<string, Dir>; count: number };
  const root: Dir = { files: [], kids: new Map(), count: 0 };
  for (const path of paths) {
    const segs = path.split('/');
    let d = root;
    d.count++;
    for (const seg of segs.slice(0, -1)) {
      let k = d.kids.get(seg);
      if (!k) d.kids.set(seg, (k = { files: [], kids: new Map(), count: 0 }));
      k.count++;
      d = k;
    }
    d.files.push(path);
  }
  const at = new Map<string, P>();
  const tree: [P, P][] = [];
  const files: P[] = [];
  const place = (d: Dir, id: string, p: P, a0: number, a1: number, depth: number): void => {
    at.set('dir:' + id, p);
    const span = a1 - a0;
    const own = d.count ? (span * d.files.length) / d.count : 0;
    d.files.forEach((path, i) => {
      const t = (i + 0.5) / d.files.length;
      const r = depth * RING + RING * (0.28 + 0.42 * Math.sqrt(t)) + (hash(path) - 0.5) * 18;
      const a = a0 + own * t;
      const q = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      at.set(path, q);
      files.push(q);
    });
    let a = a0 + own;
    for (const name of [...d.kids.keys()].sort()) {
      const k = d.kids.get(name)!;
      const w = (span * k.count) / Math.max(1, d.count);
      const mid = a + w / 2;
      const q = { x: Math.cos(mid) * (depth + 1) * RING, y: Math.sin(mid) * (depth + 1) * RING };
      tree.push([p, q]);
      place(k, id ? id + '/' + name : name, q, a, a + w, depth + 1);
      a += w;
    }
  };
  place(root, '', { x: 0, y: 0 }, -Math.PI / 2, Math.PI * 1.5, 0);
  return { at, tree, files };
}

export function BuildUp(p: BuildUpProps): any {
  const R = react();
  const wrap = R.useRef(null);
  const cv = R.useRef(null);
  const tip = R.useRef(null);
  const out = { title: R.useRef(null), phase: R.useRef(null), bar: R.useRef(null), files: R.useRef(null), symbols: R.useRef(null), relations: R.useRef(null), reuse: R.useRef(null), eta: R.useRef(null), path: R.useRef(null) };
  const [stage, setStage] = R.useState('build' as Stage);
  // The frame loop and graph listeners outlive a render: they read the stage and props through refs.
  const stageNow = R.useRef(stage);
  stageNow.current = stage;
  const live = R.useRef(p);
  live.current = p;
  const st: { current: State | null } = R.useRef(null);
  if (!st.current || st.current.graph !== p.graph) st.current = fresh(p.graph);

  const text = (ref: any, value: string): void => {
    const el = ref.current as HTMLElement | null;
    if (el && el.textContent !== value) el.textContent = value;
  };
  const fit = (): void => {
    const s = st.current!;
    if (!s.w || !s.at.size) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of s.at.values()) (minX = Math.min(minX, q.x)), (maxX = Math.max(maxX, q.x)), (minY = Math.min(minY, q.y)), (maxY = Math.max(maxY, q.y));
    const k = Math.min(2.4, Math.min((s.w - 120) / Math.max(1, maxX - minX), (s.h - 260) / Math.max(1, maxY - minY)));
    s.view = { s: Math.max(0.05, k), tx: s.w / 2 - ((minX + maxX) / 2) * k, ty: (s.h + 120) / 2 - ((minY + maxY) / 2) * k };
  };
  /** Where GraphCanvas will draw a scene once it fits it (its glossy fit), so the beads land where the nodes appear. */
  const sceneView = (scene: Scene, w: number, h: number) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of scene.nodes) (minX = Math.min(minX, n.x)), (maxX = Math.max(maxX, n.x)), (minY = Math.min(minY, n.y)), (maxY = Math.max(maxY, n.y));
    const k = Math.min(3, Math.max(0.15, Math.min((w - 160) / Math.max(1, maxX - minX), (h - 160) / Math.max(1, maxY - minY))));
    return { s: k, tx: w / 2 - ((minX + maxX) / 2) * k, ty: h / 2 - ((minY + maxY) / 2) * k };
  };

  const counters = (now: number): void => {
    const s = st.current!;
    const c = s.counts;
    const g = s.graph;
    const reading = c.phase === 'reading' || c.phase === 'listing';
    const stage = stageNow.current;
    text(out.title, stage === 'done' || stage === 'tween' ? 'Code graph ready' : stage === 'cancelled' ? 'Indexing cancelled' : stage === 'error' ? 'Could not index this repository' : 'Building the code graph');
    const totals = g && g.stats;
    text(out.phase, g && g.status === 'error' ? g.error : g && g.status === 'ready' ? (live.current.scene ? `${fmt(totals!.files)} files · ${fmt(totals!.symbols)} symbols · ${fmt(totals!.edges)} relations · ${totals!.communities} clusters · ${totals!.processes} flows` : 'Arranging the graph…') : PHASE[c.phase] || c.phase);
    text(out.files, c.total ? `${fmt(c.done)} of ${fmt(c.total)}` : '—');
    text(out.symbols, fmt(c.symbols));
    text(out.relations, fmt(c.relations));
    text(out.reuse, `${fmt(c.cached)} / ${fmt(c.parsed)}`);
    let eta = '—';
    if (reading && s.eta.t0 && c.done > s.eta.done0 && c.total > c.done) {
      const rate = (c.done - s.eta.done0) / Math.max(1, now - s.eta.t0);
      const left = (c.total - c.done) / rate / 1000;
      eta = left < 2 ? 'A moment' : left < 60 ? `About ${Math.ceil(left)} s` : `About ${Math.ceil(left / 60)} min`;
    } else if (!reading && g && g.status === 'indexing') eta = 'Finishing';
    else if (g && g.status === 'ready') eta = `${(g.stats.ms / 1000).toFixed(1)} s total`;
    text(out.eta, eta);
    text(out.path, c.skipped ? `${c.note}${c.note ? ' · ' : ''}${fmt(c.skipped)} files skipped` : c.note);
    const bar = out.bar.current as HTMLElement | null;
    const pct = g && g.status === 'ready' ? 100 : c.total ? Math.min(96, (c.done / c.total) * 88 + (reading ? 0 : 8)) : 2;
    if (bar) bar.style.width = pct + '%';
  };

  const draw = (now: number, still: boolean): void => {
    const s = st.current!;
    const c = cv.current as HTMLCanvasElement | null;
    const ctx = c && c.getContext('2d');
    if (!c || !ctx || !s.w) return;
    const dpr = c.width / s.w;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const tw = s.tween;
    const k = tw ? ease(Math.min(1, (now - tw.start) / TWEEN_MS)) : 0;
    const v = s.view;
    const X = (x: number): number => (x * v.s + v.tx) * dpr;
    const Y = (y: number): number => (y * v.s + v.ty) * dpr;
    ctx.globalAlpha = 1 - k;
    // folder skeleton, the listing's file points, then import threads (quiet ones in one path, the newest brighter)
    ctx.lineWidth = dpr;
    ctx.strokeStyle = 'rgba(233,194,123,.16)';
    ctx.beginPath();
    for (const [a, b] of s.tree) ctx.moveTo(X(a.x), Y(a.y)), ctx.lineTo(X(b.x), Y(b.y));
    ctx.stroke();
    ctx.fillStyle = 'rgba(190,240,232,.22)';
    const dot = Math.max(1, 1.4 * dpr);
    for (const q of s.files) ctx.fillRect(X(q.x) - dot / 2, Y(q.y) - dot / 2, dot, dot);
    for (const recent of [false, true]) {
      ctx.strokeStyle = recent ? 'rgba(140,255,240,.6)' : 'rgba(120,230,215,.13)';
      ctx.lineWidth = (recent ? 1.4 : 1) * dpr;
      ctx.beginPath();
      for (const t of s.threads) {
        if (recent !== (!still && now - t.born < 1200)) continue;
        const mx = (t.a.x + t.b.x) / 2, my = (t.a.y + t.b.y) / 2;
        ctx.moveTo(X(t.a.x), Y(t.a.y));
        ctx.quadraticCurveTo(X(mx * 0.82), Y(my * 0.82), X(t.b.x), Y(t.b.y));
      }
      ctx.stroke();
    }
    const folder = glossy(FOLDER, 2.5 * dpr);
    for (const [id, q] of s.at) if (id.startsWith('dir:')) ctx.drawImage(folder, X(q.x) - folder.width / 2, Y(q.y) - folder.height / 2);
    ctx.globalAlpha = 1;
    // beads: grow in when added; during the hand-off, files move to their scene positions and the rest fade
    for (const b of s.beads) {
      const grow = still || !b.born ? 1 : Math.min(1, (now - b.born) / 420);
      let x = X(b.x), y = Y(b.y);
      const to = tw && b.file ? tw.to.get(b) : undefined;
      if (tw && !to) ctx.globalAlpha = 1 - k;
      if (to) (x = x + (to.x * dpr - x) * k), (y = y + (to.y * dpr - y) * k);
      const r = Math.round(Math.max(1.2, Math.min(9, b.r * v.s * (0.6 + 0.4 * grow))) * dpr * 2) / 2;
      const spr = glossy(b.color, r);
      ctx.drawImage(spr, x - spr.width / 2, y - spr.height / 2);
      if (b.file && grow < 1) {
        ctx.strokeStyle = `rgba(255,210,230,${0.55 * (1 - grow)})`;
        ctx.lineWidth = dpr;
        ctx.beginPath();
        ctx.arc(x, y, r * (1 + 2.2 * grow), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (tw) {
      ctx.globalAlpha = k;
      for (const n of tw.nodes) {
        const spr = glossy(n.color, Math.round(n.r * dpr * 2) / 2);
        ctx.drawImage(spr, n.x * dpr - spr.width / 2, n.y * dpr - spr.height / 2);
      }
      ctx.globalAlpha = 1;
    }
  };

  const frame = (): void => {
    const s = st.current!;
    s.raf = 0;
    const now = performance.now();
    const still = reduced();
    if (!still && now - s.last < 30 && !s.tween) {
      s.raf = requestAnimationFrame(frame);
      return;
    }
    s.last = now;
    const take = still ? s.queue.length : Math.min(PER_FRAME, s.queue.length);
    for (const b of s.queue.splice(0, take)) (b.born = still ? 0 : now), s.beads.push(b);
    draw(now, still);
    counters(now);
    if (s.tween && now - s.tween.start >= TWEEN_MS) {
      s.tween = null;
      setStage('done');
      return;
    }
    if (s.queue.length || s.tween || (!still && now - s.lastBatch < 1300)) s.raf = requestAnimationFrame(frame);
  };
  const kick = (): void => {
    const s = st.current!;
    if (!s.raf) s.raf = requestAnimationFrame(frame);
  };

  /** Brings the view up to date with the graph: skeleton, new files and imports since the last look, counters. */
  const ingest = (): void => {
    const s = st.current!;
    const g = s.graph;
    if (!g) return;
    if (!s.at.size && g.files.length) {
      const sk = skeleton(g.files.map((f) => f.path));
      s.at = sk.at;
      s.tree = sk.tree;
      s.files = sk.files;
      if (!s.user) fit();
    }
    const now = performance.now();
    const trail = g.trail.files;
    if (s.fileCur < trail.length) s.lastBatch = now;
    for (; s.fileCur < trail.length; s.fileCur++) {
      const f = trail[s.fileCur];
      const q = s.at.get(f.path);
      if (!q) continue;
      s.queue.push({ x: q.x, y: q.y, r: 6, color: FILE, born: 0, file: f.path });
      const seed = hash(f.path) * Math.PI * 2;
      for (let i = 0; i < Math.min(6, f.symbols) && s.beads.length + s.queue.length < MAX_BEADS; i++) {
        const a = seed + i * 2.39996;
        const d = 13 + 5 * (i % 3);
        s.queue.push({ x: q.x + Math.cos(a) * d, y: q.y + Math.sin(a) * d, r: 2.8, color: SYMBOL[i % SYMBOL.length], born: 0 });
      }
    }
    const links = g.trail.links;
    for (; s.linkCur < links.length && s.threads.length < MAX_THREADS; s.linkCur++) {
      const a = s.at.get(links[s.linkCur][0]);
      const b = s.at.get(links[s.linkCur][1]);
      if (a && b) s.threads.push({ a, b, born: now });
    }
    const pr = g.progress;
    const c = s.counts;
    if (pr.phase === 'reading' && !s.eta.t0) s.eta = { t0: now, done0: pr.done };
    s.counts = {
      done: Math.max(c.done, pr.phase === 'reading' || pr.phase === 'listing' ? pr.done : c.total), total: pr.total || c.total,
      symbols: g.status === 'ready' ? g.stats.symbols : pr.symbols ?? c.symbols, parsed: pr.parsed ?? c.parsed, cached: pr.cached ?? c.cached,
      skipped: pr.skipped ?? c.skipped, relations: g.status === 'ready' ? g.stats.edges : links.length, note: pr.phase === 'reading' ? pr.note : '', phase: pr.phase,
    };
    if (g.status === 'cancelled') setStage('cancelled');
    if (g.status === 'error') setStage('error');
    kick();
  };

  // Follow the graph directly: progress never goes through the page's store.
  R.useEffect(() => {
    const g = p.graph;
    if (!g) return undefined;
    ingest();
    const off = g.on((e) => {
      if (e.type === 'progress' || e.type === 'ready' || e.type === 'cancelled' || e.type === 'error') ingest();
    });
    return () => {
      off();
      cancelAnimationFrame(st.current!.raf);
      st.current!.raf = 0;
    };
  }, [p.graph]);

  // The finished scene: tween each file to its place, then hand over to the interactive canvas.
  R.useEffect(() => {
    const s = st.current!;
    const scene = p.scene;
    if (!scene || !s.graph || s.graph.status !== 'ready' || stage !== 'build') return;
    if (reduced() || !s.w || !s.beads.length) {
      setStage('done');
      return;
    }
    const sv = sceneView(scene, s.w, s.h);
    const pos = new Map(scene.nodes.map((n) => [n.id, { x: n.x * sv.s + sv.tx, y: n.y * sv.s + sv.ty }]));
    const to = new Map<Bead, P>();
    for (const b of s.beads) if (b.file && pos.has(b.file)) to.set(b, pos.get(b.file)!);
    const nodes = scene.nodes.slice(0, 1400).map((n) => ({ ...pos.get(n.id)!, r: Math.max(1.4, Math.min(7, n.r * sv.s)), color: n.color }));
    s.tween = { start: performance.now(), from: { ...s.view }, to, nodes };
    setStage('tween');
    kick();
  }, [p.scene, stage]);

  // A stage change without a frame (reduced motion, an early hand-off) still updates the title and summary.
  R.useEffect(() => counters(performance.now()), [stage, p.scene]);

  // Canvas size, pan, zoom and the file under the pointer.
  R.useEffect(() => {
    const el = wrap.current as HTMLElement | null;
    const c = cv.current as HTMLCanvasElement | null;
    if (!el || !c) return undefined;
    const size = (): void => {
      const s = st.current!;
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      s.w = r.width;
      s.h = r.height;
      c.width = Math.max(1, Math.round(r.width * dpr));
      c.height = Math.max(1, Math.round(r.height * dpr));
      if (!s.user) fit();
      draw(performance.now(), true);
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    return () => ro.disconnect();
  }, []);

  const onWheel = (e: WheelEvent): void => {
    const s = st.current!;
    const r = (cv.current as HTMLCanvasElement).getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.max(0.05, Math.min(8, s.view.s * Math.exp(-e.deltaY * 0.0015)));
    s.view = { s: k, tx: mx - ((mx - s.view.tx) / s.view.s) * k, ty: my - ((my - s.view.ty) / s.view.s) * k };
    s.user = true;
    draw(performance.now(), true);
  };
  const onDown = (e: PointerEvent): void => {
    const s = st.current!;
    s.drag = { x: e.clientX, y: e.clientY, tx: s.view.tx, ty: s.view.ty };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    const s = st.current!;
    const t = tip.current as HTMLElement | null;
    if (s.drag) {
      s.view = { ...s.view, tx: s.drag.tx + e.clientX - s.drag.x, ty: s.drag.ty + e.clientY - s.drag.y };
      s.user = true;
      draw(performance.now(), true);
      return;
    }
    if (!t) return;
    const r = (cv.current as HTMLCanvasElement).getBoundingClientRect();
    const x = (e.clientX - r.left - s.view.tx) / s.view.s, y = (e.clientY - r.top - s.view.ty) / s.view.s;
    let best = '', bd = (10 / s.view.s) ** 2;
    for (const b of s.beads) if (b.file && (b.x - x) ** 2 + (b.y - y) ** 2 < bd) (bd = (b.x - x) ** 2 + (b.y - y) ** 2), (best = b.file);
    t.textContent = best;
    t.style.display = best ? 'block' : 'none';
    t.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 12}px)`;
  };
  const onUp = (): void => {
    st.current!.drag = null;
  };
  const onFit = (): void => {
    st.current!.user = false;
    fit();
    draw(performance.now(), true);
  };

  const cb = (name: keyof BuildUpProps) => () => (live.current[name] as (() => void) | undefined)?.();
  const done = stage === 'done' && !!p.scene;
  const btn = (label: string, onClick: () => void, tone: 'teal' | 'glass', aria?: string) => (
    <button onClick={onClick} aria-label={aria || label} style={{ height: '34px', padding: '0 16px', borderRadius: '999px', border: 0, cursor: 'pointer', fontSize: '13px', fontWeight: 600, lineHeight: 1, fontFamily: 'inherit', background: tone === 'teal' ? 'linear-gradient(180deg,#7FF0E2,#2FB8A8)' : 'rgba(255,255,255,.08)', color: tone === 'teal' ? '#06201E' : '#DDF3EF', boxShadow: tone === 'teal' ? '0 0 18px rgba(71,220,203,.38)' : 'inset 0 0 0 1px rgba(140,240,225,.2)' }}>
      {label}
    </button>
  );
  const stat = (label: string, ref: any) => (
    <div style={{ minWidth: 0, padding: '8px 12px', borderRadius: '12px', background: 'rgba(255,255,255,.04)', boxShadow: 'inset 0 0 0 1px rgba(140,240,225,.1)' }}>
      <div style={{ font: '500 10.5px/1.2 var(--font-mono, monospace)', letterSpacing: '.08em', textTransform: 'uppercase', color: '#8DA9A5' }}>{label}</div>
      <div ref={ref} style={{ marginTop: '4px', fontSize: '15px', fontWeight: 600, lineHeight: 1.2, color: '#EAF5F3', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} />
    </div>
  );
  const g = p.graph;
  return (
    <div ref={wrap} data-graph-buildup={stage} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: BG, color: '#EAF5F3', fontFamily: '"Barlow", var(--font-sans, system-ui)' }}>
      <canvas ref={cv} role="img" aria-label="The code graph as it is indexed" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onDoubleClick={onFit} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: done ? 'none' : 'block', cursor: 'grab', touchAction: 'none' }} />
      {done ? (
        <div style={{ position: 'absolute', inset: 0 }}>
          <GraphCanvas scene={p.scene} skin="glossy" toolbar="bottom" />
        </div>
      ) : null}
      <div ref={tip} style={{ position: 'absolute', left: 0, top: 0, display: 'none', pointerEvents: 'none', padding: '4px 8px', borderRadius: '8px', background: 'rgba(6,24,26,.9)', boxShadow: 'inset 0 0 0 1px rgba(140,240,225,.2)', font: '500 11.5px/1.3 var(--font-mono, monospace)', color: '#CFEDE8' }} />
      <div style={{ position: 'absolute', left: '16px', right: '16px', top: '14px', display: 'flex', flexDirection: 'column', gap: '10px', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div ref={out.title} role="status" aria-live="polite" style={{ fontSize: '18px', fontWeight: 650, lineHeight: 1.25, letterSpacing: '-.01em' }} />
            <div style={{ marginTop: '2px', fontSize: '12.5px', color: '#A9C9C5', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {g ? g.repoName + ' · ' : ''}
              <span ref={out.phase} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', pointerEvents: 'auto' }}>
            {stage === 'build' || stage === 'tween' ? btn('Cancel', cb('onCancel'), 'glass', 'Cancel indexing') : null}
            {done ? btn('Explore', cb('onExplore'), 'glass', 'Explore the graph') : null}
            {done ? btn('Ask', cb('onAsk'), 'teal', 'Ask about the code') : null}
            {stage !== 'build' && stage !== 'tween' ? btn('Close', cb('onClose'), 'glass', 'Close and return to AI Coding') : null}
          </div>
        </div>
        <div style={{ height: '4px', borderRadius: '99px', background: 'rgba(255,255,255,.08)', overflow: 'hidden', display: done ? 'none' : 'block' }}>
          <div ref={out.bar} style={{ height: '100%', width: '2%', borderRadius: '99px', background: 'linear-gradient(90deg,#2FB8A8,#9FF5EA)', boxShadow: '0 0 10px rgba(111,243,228,.7)', transition: 'width .3s' }} />
        </div>
        <div style={{ display: done ? 'none' : 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: '8px', maxWidth: '900px' }}>
          {stat('Files', out.files)}
          {stat('Symbols', out.symbols)}
          {stat('Relations', out.relations)}
          {stat('Cached / parsed', out.reuse)}
          {stat('Time', out.eta)}
        </div>
        <div ref={out.path} style={{ display: done ? 'none' : 'block', font: '500 11.5px/1.3 var(--font-mono, monospace)', color: '#8DA9A5', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} />
      </div>
    </div>
  );
}
