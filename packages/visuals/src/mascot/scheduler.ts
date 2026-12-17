/**
 * opendevv/mascot/scheduler.ts
 *
 * One requestAnimationFrame loop drives every mounted mascot canvas on the page, however many there are.
 *
 * Each canvas gets a MascotRecord. A record either loops (its emotion plays, then a short breath at rest, then
 * again) or holds a still pose that is drawn once per change. Two rules keep a graph with dozens of robots cheap:
 *   - off-screen canvases are skipped (IntersectionObserver with a 200px margin), and
 *   - looping draws are capped per record (30 fps by default; small node mascots do not need 60).
 *
 * Settling: when a record stops looping (its node finished, the pointer left it), it does not snap to the rest
 * pose mid-gesture. It keeps playing until the current take reaches its end, then holds. That is what makes a
 * finished agent "land" its last move instead of freezing in the middle of it.
 *
 * requestAnimationFrame pauses in hidden frames, so a timer fallback still lands still poses there.
 * Reduced motion (OS setting or window.OPENDEVV_REDUCED_MOTION) disables looping entirely: still poses only.
 *
 * Still poses are drawn at t = 0, so they never depend on earlier play, and are baked once into a bitmap per
 * (object, state, framing, tint, pose, pixel size). A still record then holds no WebGL scene at all: an icon
 * that is not animating costs one 2D blit. At most LIVE_LIMIT records animate at once; older ones hold their rest
 * bitmap until a slot frees. New scenes are built within a frame budget, and a slow build (software WebGL) is
 * followed by an equal pause, so the page keeps answering input while icons bake. Bitmaps are only baked once
 * document fonts are ready (text decals), never while the WebGL context is lost, and are dropped when an object's
 * late asset arrives ('x3g-asset-ready'). If the engine cannot start (X3G.failed), records report onError once and
 * the loop stops instead of spinning.
 */
import { accentOf, tintObject } from '../../../runtime/src/shared/tint3d';

/** The renderer (assets/3d/explainer-gl.js) as far as the scheduler uses it. */
interface X3GRenderer {
  K?: unknown;
  /** Set when three.js or WebGL could not start; nothing will ever draw. */
  failed?: string;
  /** True while the WebGL context is lost. */
  lost?: boolean;
  /** Resolves once the engine started (or failed); reading it starts a lazily loaded engine. */
  ready?: PromiseLike<unknown>;
  SIZE?: number;
  defs: Record<string, { dur?: number }>;
  view(id: string, opts: ViewOptions): { d: unknown; dispose(): void };
  /** Returns false when nothing was drawn (context lost); older engines return nothing. */
  render(view: unknown, canvas: HTMLCanvasElement, t: number, progress: number): boolean | void;
  onReady?(cb: () => void): void;
}

export interface ViewOptions {
  state: string;
  yaw: number;
  zoom: number;
}

export interface MascotRecord {
  canvas: HTMLCanvasElement;
  id: string;
  opts: ViewOptions;
  view: { d: unknown; dispose(): void } | null;
  /** Seconds of animation time played so far. */
  t: number;
  last: number;
  drawn: number;
  /** True while the emotion should keep playing. */
  loop: boolean;
  /** True while a stopped loop finishes its current take before holding still. */
  settling: boolean;
  /** Progress (0..1) of the held pose. */
  still: number;
  /** Seconds of rest between takes. */
  gap: number;
  fps: number;
  dirty: boolean;
  visible: boolean;
  warned?: boolean;
  sig?: string;
  /** Accent recolour ('#rrggbb') and the asset's own accent it replaces (shared/tint3d.ts). */
  tint?: string;
  base?: string;
  /** Called once when the object cannot be built or drawn (the tile shows its error state). */
  onError?: (id: string, message: string) => void;
  failed?: boolean;
  /** When the record last started looping: the newest LIVE_LIMIT loops animate. */
  liveSince?: number;
  /** A loop over the live cap, holding its rest bitmap until a slot frees. */
  held?: boolean;
  /** Whether the last render actually reached the canvas (false while the context is lost). */
  painted?: boolean;
}

export interface MascotProps {
  /** Object id: 'bot-…' robots, 'u-…' utility assets, or any of the 300 glossy objects. */
  obj: string;
  /** 'idle' | 'running' | 'waiting' | 'done' | 'failed' | 'sleep': faces, halos and posture follow it. */
  state?: string;
  /** Loop the emotion. When omitted, only 'running' loops. */
  play?: boolean;
  /** Progress (0..1) of the held pose when not looping. Default 0, the rest pose. */
  still?: number;
  /** Finish the current take before holding still (default true). */
  settle?: boolean;
  yaw?: number;
  zoom?: number;
  fps?: number;
  gap?: number;
  style?: Record<string, unknown>;
  /** Recolour the asset's accent ('#rrggbb'); `base` is the accent it replaces (defaults to the asset's own). */
  tint?: string;
  base?: string;
  onError?: (id: string, message: string) => void;
}

const records = new Set<MascotRecord>();
let raf = 0;
let fallback: ReturnType<typeof setTimeout> | 0 = 0;

/** At most this many records animate (and hold a live WebGL scene) at once. */
export const LIVE_LIMIT = 6;
/** Rest-pose bitmaps kept, least recently used dropped first. */
const BITMAP_LIMIT = 160;
/** Scenes built per frame to bake stills, so mounting a page of icons does not stall one frame. */
const BUILD_BUDGET = 4;
/** A frame starts another scene only this many milliseconds into its builds; its first build always runs. */
const BUILD_MS = 12;
/**
 * A build slower than this (software WebGL compiles every shader on the CPU, often for hundreds of milliseconds) is
 * followed by as long again with no build, so typing, clicks and the page's own frames run in between.
 */
const SLOW_BUILD_MS = 50;
let buildAfter = 0;
const bitmaps = new Map<string, HTMLCanvasElement>();
let waiting = false;
const fonts = typeof document !== 'undefined' ? (document as any).fonts : null;
let fontsReady = !fonts || fonts.status !== 'loading';

const renderer = (): X3GRenderer | undefined => (window as any).X3G;
const reducedMotion = (): boolean =>
  window.OPENDEVV_REDUCED_MOTION === true ||
  (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/**
 * The object actually drawn for an id. A page may swap its hero robot for another one the user picked in the
 * 3D Studio ("Use as the robot of …"): window.OPENDEVV_ROBOT_SWAP = { 'bot-default': 'bot-chosen' }.
 */
function drawnId(id: string): string {
  const swap = (window as any).OPENDEVV_ROBOT_SWAP as Record<string, string> | undefined;
  const X = renderer();
  const to = swap && swap[id];
  return to && X && X.defs[to] ? to : id;
}

/** Draws one frame. Returns false when the renderer is not ready yet (try again next frame). */
function draw(r: MascotRecord, t: number, progress: number): boolean {
  const X = renderer();
  if (!X || !X.K) return false;
  const id = drawnId(r.id);
  if (!X.defs[id]) {
    if (!r.warned) {
      r.warned = true;
      console.warn('[mascot] unknown object id ' + id);
      if (r.onError) r.onError(r.id, 'Unknown object');
    }
    return true; // nothing to draw: stop retrying
  }
  try {
    if (!r.view || r.view.d !== X.defs[id]) {
      if (r.view) r.view.dispose();
      r.view = X.view(id, r.opts);
      if (r.tint) tintObject((r.view as any).pivot, (X as any).THREE, r.tint, r.base || accentOf(id));
    }
    r.painted = X.render(r.view, r.canvas, t, progress) !== false;
    return true;
  } catch (e) {
    console.error('[mascot] ' + id + ': ' + ((e && (e as Error).stack) || e));
    records.delete(r);
    r.failed = true;
    if (r.onError) r.onError(r.id, String((e && (e as Error).message) || e));
    return false;
  }
}

/** This frame's scene builds: how many are left and when its time for them ends. */
interface BuildBudget {
  n: number;
  until: number;
}

/** Takes a build from the frame's budget. False once the frame has none left, or while a slow build's pause runs. */
function mayBuild(build: BuildBudget): boolean {
  const now = performance.now();
  if (build.n <= 0 || now < buildAfter || (build.n < BUILD_BUDGET && now > build.until)) return false;
  build.n--;
  return true;
}

/** Draws with a new scene from the budget; a slow build pauses later builds for as long as it took. */
function drawNew(r: MascotRecord, build: BuildBudget, t: number, progress: number): boolean {
  if (!mayBuild(build)) return false;
  const start = performance.now();
  const ok = draw(r, t, progress);
  const end = performance.now();
  if (end - start > SLOW_BUILD_MS) buildAfter = end + (end - start);
  return ok;
}

/** Frees the record's WebGL scene (a still record keeps only its bitmap). */
function release(r: MascotRecord): void {
  if (r.view) r.view.dispose();
  r.view = null;
}

/** The canvas size the engine will draw at (device pixels, long side capped like X3G.render). */
function pixelSize(c: HTMLCanvasElement, X: X3GRenderer): [number, number] {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = Math.round((c.clientWidth || 200) * dpr);
  let h = Math.round((c.clientHeight || 200) * dpr);
  const k = Math.min(1, (X.SIZE || 1024) / Math.max(w, h));
  w = Math.max(1, Math.floor(w * k));
  h = Math.max(1, Math.floor(h * k));
  return [w, h];
}

/** Copies a canvas (or a baked bitmap) into another, resizing the target to match. */
function copyInto(to: HTMLCanvasElement, from: HTMLCanvasElement): boolean {
  if (to.width !== from.width || to.height !== from.height) {
    to.width = from.width;
    to.height = from.height;
  }
  const g = to.getContext('2d');
  if (!g) return false;
  g.clearRect(0, 0, to.width, to.height);
  g.drawImage(from, 0, 0);
  return true;
}

/**
 * Draws the record's still pose at t = 0: from its baked bitmap when there is one, otherwise it renders the pose,
 * bakes it and frees the scene. `build` is this frame's budget of new scenes. Returns false to retry next frame.
 */
function still(r: MascotRecord, X: X3GRenderer, build: BuildBudget): boolean {
  const id = drawnId(r.id);
  if (!X.defs[id]) return draw(r, 0, r.still); // unknown id: draw() reports it once
  const [w, h] = pixelSize(r.canvas, X);
  const key = [id, r.opts.state, r.opts.yaw, r.opts.zoom, r.tint || '', r.base || '', r.still, w, h].join('|');
  const hit = bitmaps.get(key);
  if (hit) {
    bitmaps.delete(key);
    bitmaps.set(key, hit);
    copyInto(r.canvas, hit);
    release(r);
    return true;
  }
  if (!(r.view ? draw(r, 0, r.still) : drawNew(r, build, 0, r.still))) return false;
  // Bake only a real, final picture: fonts loaded (text decals) and the context alive.
  if (r.painted && fontsReady && !X.lost && r.canvas.width === w && r.canvas.height === h) {
    const b = document.createElement('canvas');
    if (copyInto(b, r.canvas)) {
      bitmaps.set(key, b);
      if (bitmaps.size > BITMAP_LIMIT) bitmaps.delete(bitmaps.keys().next().value as string);
    }
  }
  // Free the scene even when the picture could not be baked yet (fonts loading, context lost): it is rebuilt once
  // fonts arrive or the context returns, so a page of tiles never holds a scene per tile meanwhile.
  release(r);
  return true;
}

/** The engine could not start: tell the record's owner once (it shows its fallback), then forget the record. */
function fail(r: MascotRecord, message: string): void {
  records.delete(r);
  if (r.failed) return;
  r.failed = true;
  if (r.onError) r.onError(r.id, 'WebGL unavailable: ' + message);
}

/** Waits for a loading engine without spinning frames; redraws (or reports failure) once it settles. */
function waitForEngine(X: X3GRenderer): void {
  if (waiting || !X.ready) return;
  waiting = true;
  const done = (): void => {
    waiting = false;
    refreshAll();
  };
  Promise.resolve(X.ready).then(done, done);
}

function frame(now: number): void {
  raf = 0;
  if (fallback) clearTimeout(fallback);
  fallback = 0;
  let again = false;
  let stillPending = false; // a still pose that could not be drawn yet (renderer loading)
  let settled = false; // a live loop finished its take this frame and freed its slot
  const X = renderer();
  const motion = !reducedMotion();
  const build: BuildBudget = { n: BUILD_BUDGET, until: performance.now() + BUILD_MS };
  // The newest LIVE_LIMIT loops animate; older ones hold their rest bitmap until a slot frees.
  const live = new Set(
    [...records]
      .filter((r) => (r.loop || r.settling) && r.visible && r.canvas.isConnected)
      .sort((a, b) => (b.liveSince || 0) - (a.liveSince || 0))
      .slice(0, motion ? LIVE_LIMIT : 0),
  );
  records.forEach((r) => {
    if (!r.canvas.isConnected || !r.visible) return;
    if (!X || !X.K) {
      if (X && X.failed) fail(r, X.failed); // the engine cannot start: no spinning, the owner shows its fallback
      else if (X && X.ready) waitForEngine(X); // loading: redraw when it settles
      else again = true; // the engine script itself is not on the page yet
      return;
    }
    if (X.lost) return; // context lost: canvases keep their last frame; 'x3g-restored' redraws everything
    const animate = live.has(r);
    if (!animate && (r.loop || r.settling) && motion) {
      // Over the live cap: a settling take simply ends; a loop holds its rest pose (drawn once) for now.
      if (r.settling) r.settling = false;
      if (!r.held) {
        r.held = true;
        r.dirty = true;
      }
    }
    if (animate && r.held) r.held = false;
    if (animate) {
      const dt = r.last ? Math.min(0.05, (now - r.last) / 1000) : 1 / 60;
      r.last = now;
      const duration = (X.defs[r.id] && X.defs[r.id].dur) || 2.6;
      const cycle = duration + r.gap;
      const before = r.t % cycle;
      r.t += dt;
      const within = r.t % cycle;
      // A settling record holds once its take is over (we are in the rest gap, or the cycle wrapped).
      if (r.settling && (before >= duration || within < before)) {
        r.settling = false;
        r.dirty = true;
        settled = true;
      } else {
        const k = within / duration; // emotion, then a short breath at rest before the next take
        // A loop that still needs its scene waits for the frame's build budget like a still does.
        const pose = Math.min(1, k);
        if (now - r.drawn >= 1000 / r.fps && (r.view ? draw(r, r.t, pose) : drawNew(r, build, r.t, pose))) r.drawn = now;
        again = true;
        return;
      }
    }
    if (r.dirty) {
      r.last = 0;
      if (still(r, X, build)) r.dirty = false;
      else {
        again = true;
        stillPending = true;
      }
    }
  });
  // When every live loop settles in the same frame, nothing above asks for another frame, yet a held loop can now
  // take a freed slot: it is only picked up by the next frame's live set.
  if (settled && motion && !again && [...records].some((r) => r.held && r.loop && r.visible && r.canvas.isConnected)) again = true;
  if (again) {
    raf = requestAnimationFrame(frame);
    if (stillPending) armFallback();
  }
}

/**
 * Runs a pending frame from a timer when requestAnimationFrame does not fire (hidden tab, background frame, or a
 * preview pane that is not painted). Only still poses need this; loops simply resume when rAF does.
 */
function armFallback(): void {
  if (fallback) return;
  fallback = setTimeout(() => {
    fallback = 0;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      frame(performance.now());
    }
  }, 160);
}

/**
 * Schedules a frame. The fallback timer is armed on every call, even when a frame is already pending: a pending
 * rAF in a paused document never fires, and newly attached canvases must still get their first pose.
 */
export function kick(): void {
  if (!raf) raf = requestAnimationFrame(frame);
  armFallback();
}

const io: IntersectionObserver | null =
  typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            const r = (e.target as any).__mascot as MascotRecord | undefined;
            if (!r) return;
            r.visible = e.isIntersecting;
            if (r.visible) {
              r.dirty = true;
              kick();
            }
          }),
        { rootMargin: '200px' },
      )
    : null;

/** Registers a canvas with the scheduler. */
export function attach(canvas: HTMLCanvasElement, props: MascotProps): MascotRecord {
  const r: MascotRecord = {
    canvas,
    id: props.obj,
    opts: { state: props.state || 'idle', yaw: props.yaw || 0, zoom: props.zoom || 1 },
    view: null,
    t: 0,
    last: 0,
    drawn: 0,
    loop: false,
    settling: false,
    still: 0,
    gap: 0.6,
    fps: 30,
    dirty: true,
    visible: true,
  };
  (canvas as any).__mascot = r;
  records.add(r);
  if (io) io.observe(canvas);
  const X = renderer();
  if (X && X.onReady) X.onReady(() => {
    r.dirty = true;
    kick();
  });
  return r;
}

/** Applies changed props; a no-op when nothing that affects drawing changed. */
export function update(r: MascotRecord, props: MascotProps): void {
  const sig = [props.obj, props.state, props.play, props.still, props.settle, props.yaw, props.zoom, props.fps, props.gap, props.tint, props.base].join('|');
  r.onError = props.onError;
  if (sig === r.sig) return;
  r.sig = sig;
  if (r.id !== props.obj || (props.tint || '') !== (r.tint || '') || (props.base || '') !== (r.base || '')) {
    if (r.view) r.view.dispose();
    r.view = null;
    if (r.id !== props.obj) {
      r.t = 0;
      r.settling = false;
    }
    r.id = props.obj;
    r.tint = props.tint || '';
    r.base = props.base || '';
  }
  r.opts.state = props.state || 'idle';
  r.opts.yaw = props.yaw || 0;
  r.opts.zoom = props.zoom || 1;
  const loop = props.play == null ? r.opts.state === 'running' : !!props.play;
  // Leaving a loop: finish the take first, unless settling is turned off.
  if (r.loop && !loop && props.settle !== false) r.settling = true;
  if (loop && !r.loop) r.liveSince = performance.now();
  if (loop) r.settling = false;
  r.loop = loop;
  r.still = props.still == null ? 0 : +props.still;
  r.fps = props.fps || 30;
  r.gap = props.gap == null ? 0.6 : +props.gap;
  r.dirty = true;
  kick();
}

/** Unregisters a canvas and frees its renderer view. */
export function detach(r: MascotRecord): void {
  records.delete(r);
  if (io) io.unobserve(r.canvas);
  if (r.view) r.view.dispose();
  r.view = null;
}

/** Redraws every mascot (after a theme change, for example). */
export function refreshAll(): void {
  records.forEach((r) => (r.dirty = true));
  kick();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  // The context came back: baked bitmaps are still valid, live scenes were re-lit by the engine.
  window.addEventListener('x3g-restored', refreshAll);
  // One object's late asset (a decoded vendor mark) arrived: re-bake its stills.
  window.addEventListener('x3g-asset-ready', (e) => {
    const id = (e as CustomEvent).detail && (e as CustomEvent).detail.id;
    for (const key of [...bitmaps.keys()]) if (!id || key.startsWith(id + '|')) bitmaps.delete(key);
    records.forEach((r) => {
      if (!id || drawnId(r.id) === id) r.dirty = true;
    });
    kick();
  });
}
if (fonts && !fontsReady) {
  // Text decals are drawn when a scene is built; rebuild scenes made with fallback fonts, then bake.
  fonts.ready.then(() => {
    fontsReady = true;
    bitmaps.clear();
    records.forEach((r) => release(r));
    refreshAll();
  });
}

/** Scheduler state for support and automated checks. */
export function debugState() {
  return {
    records: records.size,
    looping: [...records].filter((r) => r.loop || r.settling).length,
    live: [...records].filter((r) => !!r.view).length,
    held: [...records].filter((r) => r.held).length,
    bitmaps: bitmaps.size,
    fontsReady,
    raf,
    sample: [...records].slice(0, 3).map((r) => ({ id: r.id, visible: r.visible, loop: r.loop, settling: r.settling, state: r.opts.state })),
  };
}
