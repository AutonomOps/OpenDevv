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
 * that is not animating costs one 2D blit, and a pass reads every canvas size before its first blit, so a frame of
 * hundreds of blits lays the page out once. At most LIVE_LIMIT records animate at once; older ones hold their rest
 * bitmap until a slot frees. Decorative scenes never compete with input: they are built only in idle time
 * (requestIdleCallback), never within QUIET_MS of a key, input, pointer or wheel event, and on software WebGL never:
 * there one build holds the main thread for seconds, so a decorative page does not start the engine (X3G.softwareGL
 * answers before it starts) and, as on a page without WebGL, each record reports onError once and its owner shows its
 * fallback (Mascot's children). (An older engine without that probe does build there, each scene once its canvas is
 * on screen, and its loops run at SOFT_FPS.) Decorative loops hold their frame within QUIET_MS of input too once a
 * frame of them costs LOOP_SLOW_MS. A page whose 3D objects are its content
 * (<html data-3d="content">: the games, a gallery) builds up to BUILD_BUDGET scenes a frame within CONTENT_MS (the
 * first always), so its objects are ready as soon as they mount, and its loops run at SOFT_FPS on software WebGL.
 * Bitmaps are only baked once document fonts are ready (text decals), never while the WebGL context is lost, and are
 * dropped when an object's late asset arrives ('x3g-asset-ready'). If the engine cannot start (X3G.failed), records
 * report onError once and the loop stops instead of spinning.
 */
import { accentOf, tintObject } from '../../../runtime/src/shared/tint3d';
import { QUIET_MS, lastInput, idleQueued, requestIdle } from './idle';

/** The renderer (assets/3d/explainer-gl.js) as far as the scheduler uses it. */
interface X3GRenderer {
  K?: unknown;
  /** Set when three.js or WebGL could not start; nothing will ever draw. */
  failed?: string;
  /** True while the WebGL context is lost. */
  lost?: boolean;
  /** Resolves once the engine started (or failed); reading it starts a lazily loaded engine. */
  ready?: PromiseLike<unknown>;
  /** True when WebGL runs in software (SwiftShader, llvmpipe), where every new shader compiles on the CPU. */
  software?: boolean;
  /** The same answer before the engine starts (one throwaway context names the renderer); absent in older engines. */
  softwareGL?: () => boolean;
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
  /** Whether the canvas is inside the viewport itself (no margin); software WebGL builds decorative scenes only then. */
  onScreen?: boolean;
  /** The canvas's pixel size, read when the pass started and before it drew anything (see measure). */
  size?: [number, number];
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
  /**
   * Told once when the object will not be drawn: no WebGL, software WebGL on a decorative page, an unknown id or a
   * failed build. For the first two Mascot itself shows its children, if it has any (see neverDrawn).
   */
  onError?: (id: string, message: string) => void;
  /**
   * The fallback (an icon or glyph), shown in place of the canvas when the object can never be drawn on this page (no
   * WebGL, or software WebGL on a decorative page); none keeps the empty canvas.
   */
  children?: unknown;
}

const records = new Set<MascotRecord>();
let raf = 0;
let fallback: ReturnType<typeof setTimeout> | 0 = 0;

/** At most this many records animate (and hold a live WebGL scene) at once. */
export const LIVE_LIMIT = 6;
/** Rest-pose bitmaps kept, least recently used dropped first. */
const BITMAP_LIMIT = 160;
/**
 * Scenes a frame builds on a page whose 3D objects are its content. The first always runs; later ones only while the
 * frame has spent less than CONTENT_MS, so one task never runs four software-WebGL builds back to back.
 */
const BUILD_BUDGET = 4;
const CONTENT_MS = 50;
/** Loop frames per second on software WebGL: content pages, and decorative ones under an engine without the probe. */
export const SOFT_FPS = 8;
/** An animation frame whose loop draws took this long competes with input: loops then hold within QUIET_MS of it. */
export const LOOP_SLOW_MS = 8;
// The input quiet window lives with its listeners in idle.ts; the scheduler exports it with its other timings.
export { QUIET_MS };
let loopMs = 0; // main-thread time the last animation frame that drew a loop spent drawing loops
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

/**
 * One pass's scene builds: `n` left for a content page, and for decorative scenes the idle period they may use
 * (null in an animation frame). `deferred` reports that a build was refused until later, which is not a retry.
 */
interface BuildBudget {
  n: number;
  until: number;
  idle: IdleDeadline | null;
  first: boolean;
  deferred: boolean;
  wantIdle: boolean;
}

/** A page whose 3D objects are its content (<html data-3d="content">): its scenes skip the decorative rules. */
const contentPage = (): boolean =>
  typeof document !== 'undefined' && !!document.documentElement && document.documentElement.getAttribute('data-3d') === 'content';

/**
 * Whether a new scene may be built now. A content page takes one from the frame's budget. A decorative scene is built
 * only in idle time with no input for QUIET_MS: the first build of an idle period always runs (a
 * build cannot be split), later ones while its deadline lasts. On software WebGL under an engine without the softwareGL
 * probe (a current engine builds no decorative scene there), a decorative scene also waits until it is on screen.
 */
function mayBuild(r: MascotRecord, build: BuildBudget): boolean {
  if (contentPage()) {
    if (build.n <= 0 || (build.n < BUILD_BUDGET && performance.now() > build.until)) return false;
    build.n--;
    return true;
  }
  const X = renderer();
  if (X && X.software && r.onScreen === false) {
    build.deferred = true; // the strict observer redraws it once it scrolls into view
    return false;
  }
  if (!build.idle || performance.now() - lastInput < QUIET_MS || (!build.first && build.idle.timeRemaining() <= 0)) {
    build.deferred = build.wantIdle = true;
    return false;
  }
  build.first = false;
  return true;
}

/** Draws with a new scene, when mayBuild allows one. */
function drawNew(r: MascotRecord, build: BuildBudget, t: number, progress: number): boolean {
  return mayBuild(r, build) && draw(r, t, progress);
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

/**
 * Reads the pixel size of every record a pass may draw, before the pass draws any. Drawing resizes a canvas, which
 * leaves the page's layout stale, and a size read after that lays the whole page out again: measured one by one, a
 * frame that drew 300 transcript rows from their baked bitmaps laid the page out 300 times. Read all, then draw.
 */
function measure(X: X3GRenderer): void {
  records.forEach((r) => {
    r.size = r.canvas.isConnected && r.visible && (r.dirty || r.loop || r.settling) ? pixelSize(r.canvas, X) : undefined;
  });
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
  const [w, h] = r.size || pixelSize(r.canvas, X);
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

/**
 * The record will never be drawn (the engine could not start, or a decorative page runs on software WebGL): tell its
 * owner once (it shows its fallback), then forget the record.
 */
function fail(r: MascotRecord, message: string): void {
  detach(r); // released and unobserved: later intersections of its canvas start no pass
  if (r.failed) return;
  r.failed = true;
  if (r.onError) r.onError(r.id, message);
}

/** What a decorative page's records report on software WebGL. */
export const SOFTWARE_GL = 'Software WebGL: decorative 3D is not drawn';
/** What records report when the engine cannot start, followed by its reason (X3G.failed). */
const NO_WEBGL = 'WebGL unavailable: ';
/**
 * Whether an onError message means the object can never be drawn on this page: the engine cannot start, or a
 * decorative page runs on software WebGL. Mascot shows its fallback only then: an unknown id or a failed build keeps
 * the empty canvas, as it does with a GPU.
 */
export const neverDrawn = (message: string): boolean => message === SOFTWARE_GL || message.startsWith(NO_WEBGL);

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
  pass(now, null);
}

/** Draws every record that needs it: from an animation frame (`idle` null) or an idle period (decorative builds). */
function pass(now: number, idle: IdleDeadline | null): void {
  let again = false;
  let stillPending = false; // a still pose that could not be drawn yet (renderer loading)
  let settled = false; // a live loop finished its take this frame and freed its slot
  const X = renderer();
  const motion = !reducedMotion();
  const until = performance.now() + CONTENT_MS;
  const build: BuildBudget = { n: BUILD_BUDGET, until, idle, first: true, deferred: false, wantIdle: false };
  const content = contentPage();
  const soft = !!(X && X.software);
  // On software WebGL a decorative page builds nothing and does not start the engine: each record tells its owner once
  // and is forgotten, so the owners show their fallbacks and nothing spins.
  if (X && !content && X.softwareGL && X.softwareGL()) {
    records.forEach((r) => {
      if (r.canvas.isConnected) fail(r, SOFTWARE_GL);
    });
    return;
  }
  // Decorative loops whose frames cost real time hold their last frame while input is recent, like builds do. Cheap
  // ones (a GPU draws a loop frame in a millisecond or two) keep playing.
  const hold = !content && loopMs >= LOOP_SLOW_MS && performance.now() - lastInput < QUIET_MS;
  let loopSpent = -1;
  // The newest LIVE_LIMIT loops animate; older ones hold their rest bitmap until a slot frees. On software WebGL every
  // loop frame is a CPU render and read-back, so content loops slow down there.
  const live = new Set(
    [...records]
      .filter((r) => (r.loop || r.settling) && r.visible && r.canvas.isConnected)
      .sort((a, b) => (b.liveSince || 0) - (a.liveSince || 0))
      .slice(0, motion ? LIVE_LIMIT : 0),
  );
  if (X && X.K && !X.lost) measure(X);
  records.forEach((r) => {
    if (!r.canvas.isConnected || !r.visible) return;
    if (!X || !X.K) {
      if (X && X.failed) fail(r, NO_WEBGL + X.failed); // the engine cannot start: no spinning
      else if (X && 'ready' in X) {
        // Reading X.ready starts the engine (three.js and its studio light, the longest build of all): a decorative
        // page starts it in idle time like any other build. Loading: redraw when it settles.
        if (contentPage() || (idle && performance.now() - lastInput >= QUIET_MS)) waitForEngine(X);
        else build.wantIdle = true;
      } else again = true; // the engine script itself is not on the page yet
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
      // Animation frames advance and draw loops; an idle period only builds a loop's missing scene.
      const dt = idle ? 0 : r.last ? Math.min(0.05, (now - r.last) / 1000) : 1 / 60;
      if (!idle) r.last = now;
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
        // A loop that still needs its scene waits for a build like a still does.
        const pose = Math.min(1, k);
        if (idle) {
          if (!r.view) drawNew(r, build, r.t, pose);
        } else if (!hold && now - r.drawn >= 1000 / (soft ? Math.min(r.fps, SOFT_FPS) : r.fps)) {
          const t0 = performance.now();
          if (r.view ? draw(r, r.t, pose) : drawNew(r, build, r.t, pose)) {
            r.drawn = now;
            loopSpent = Math.max(0, loopSpent) + performance.now() - t0;
          }
        }
        again = true;
        return;
      }
    }
    if (r.dirty) {
      r.last = 0;
      build.deferred = false;
      if (still(r, X, build)) r.dirty = false;
      else if (!build.deferred) {
        // Not a build refused until idle time or until it is on screen: the renderer is loading, try next frame.
        again = true;
        stillPending = true;
      }
    }
  });
  // When every live loop settles in the same frame, nothing above asks for another frame, yet a held loop can now
  // take a freed slot: it is only picked up by the next frame's live set.
  if (settled && motion && !again && [...records].some((r) => r.held && r.loop && r.visible && r.canvas.isConnected)) again = true;
  if (loopSpent >= 0) loopMs = loopSpent;
  if (again) {
    if (!raf) raf = requestAnimationFrame(frame);
    if (stillPending) armFallback();
  }
  if (build.wantIdle) requestIdle(pass);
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

/** Whether a canvas is inside the viewport itself: software WebGL builds a decorative scene only once it is. */
const strict: IntersectionObserver | null =
  typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) =>
        entries.forEach((e) => {
          const r = (e.target as any).__mascot as MascotRecord | undefined;
          if (!r) return;
          r.onScreen = e.isIntersecting;
          if (r.onScreen && r.dirty) kick();
        }),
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
  if (strict) strict.observe(canvas);
  // The engine is started by the frame loop (waitForEngine), which redraws every record once it is ready.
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
  if (strict) strict.unobserve(r.canvas);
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
    content: contentPage(),
    idle: idleQueued,
    sample: [...records].slice(0, 3).map((r) => ({ id: r.id, visible: r.visible, loop: r.loop, settling: r.settling, state: r.opts.state })),
  };
}
