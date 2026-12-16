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
 */
import { accentOf, tintObject } from '../../../runtime/src/shared/tint3d';

/** The renderer (assets/3d/explainer-gl.js) as far as the scheduler uses it. */
interface X3GRenderer {
  K?: unknown;
  defs: Record<string, { dur?: number }>;
  view(id: string, opts: ViewOptions): { d: unknown; dispose(): void };
  render(view: unknown, canvas: HTMLCanvasElement, t: number, progress: number): void;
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
    X.render(r.view, r.canvas, t, progress);
    return true;
  } catch (e) {
    console.error('[mascot] ' + id + ': ' + ((e && (e as Error).stack) || e));
    records.delete(r);
    r.failed = true;
    if (r.onError) r.onError(r.id, String((e && (e as Error).message) || e));
    return false;
  }
}

function frame(now: number): void {
  raf = 0;
  if (fallback) clearTimeout(fallback);
  fallback = 0;
  let again = false;
  let stillPending = false; // a still pose that could not be drawn yet (renderer loading)
  const X = renderer();
  records.forEach((r) => {
    if (!r.canvas.isConnected || !r.visible) return;
    if (!X || !X.K) {
      again = true; // renderer still loading
      return;
    }
    const animate = (r.loop || r.settling) && !reducedMotion();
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
      } else {
        const k = within / duration; // emotion, then a short breath at rest before the next take
        if (now - r.drawn >= 1000 / r.fps && draw(r, r.t, Math.min(1, k))) r.drawn = now;
        again = true;
        return;
      }
    }
    if (r.dirty) {
      r.last = 0;
      if (draw(r, r.t, r.still)) r.dirty = false;
      else {
        again = true;
        stillPending = true;
      }
    }
  });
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

/** Scheduler state for support and automated checks. */
export function debugState() {
  return {
    records: records.size,
    looping: [...records].filter((r) => r.loop || r.settling).length,
    raf,
    sample: [...records].slice(0, 3).map((r) => ({ id: r.id, visible: r.visible, loop: r.loop, settling: r.settling, state: r.opts.state })),
  };
}
