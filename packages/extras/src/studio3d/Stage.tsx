/** @jsx h */
/**
 * extras/studio3d/Stage.tsx
 *
 * <OpenDevvStage3D>: the 3D Studio's viewer. One canvas, one X3G view (or two in the composer), drawn every frame
 * while a clip plays and once per change while paused. Mounted from the page template:
 *
 *   <x-import component-from-global-scope="OpenDevvStage3D" asset="{{ st.asset }}" look="{{ st.look }}" clip="{{ st.clip }}" …>
 *
 * Interaction: drag to orbit (yaw / pitch), wheel or pinch to zoom, double-click to reset, arrow keys and +/− when
 * the canvas has focus. The values are handed back through onOrbit when a gesture ends, so share links and exports
 * use the same camera. Rendering stops while the tab is hidden and the view is freed on unmount (GPU memory).
 */
import { h, react } from '../../../runtime/src/shared/react';
import { createView, createComposite, applyLook, drawFrame, disposeView, whenReady, webglOk, cameraFor, type Look, type ViewRec } from './engine';
import type { Clip } from './catalog';

export interface StageProps {
  asset: string;
  partner?: string;
  compose?: { gap: number; scale: number; yaw: number };
  look: Look;
  clip: Clip;
  playing: boolean;
  /** Progress (0..1) shown while paused. */
  scrub?: number;
  reduced?: boolean;
  label?: string;
  color?: string;
  onOrbit?: (yaw: number | null, pitch: number, zoom: number) => void;
  onError?: (message: string) => void;
  onBuilt?: (ms: number) => void;
  onFps?: (fps: number) => void;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function Stage(props: StageProps) {
  const R = react();
  const canvasRef = R.useRef(null) as { current: HTMLCanvasElement | null };
  const wheelTimer = R.useRef(0);
  const st = R.useRef({ rec: null as ViewRec | null, sig: '', t: 0, last: 0, raf: 0, timer: 0 as any, dirty: true, drag: null as null | { x: number; y: number; yaw: number; pitch: number }, orbit: null as null | { yaw: number; pitch: number; zoom: number }, frames: 0, fpsAt: 0, props }).current;
  st.props = props;
  const [err, setErr] = R.useState('');
  const [retry, setRetry] = R.useState(0);
  const ok = webglOk();

  // A paused viewer may get only one frame. Even a callback scheduled by
  // the previous render must paint the current preset or reset position.
  const look = (): Look => (st.orbit ? { ...st.props.look, camera: 'orbit', ...st.orbit } : st.props.look);

  const draw = () => {
    const c = canvasRef.current, rec = st.rec;
    if (!c || !rec) return;
    const P = st.props;
    rec.look = look();
    const clip = P.clip;
    const cycle = clip.dur + (clip.emotion ? 0.6 : 0);
    const p = P.playing ? (clip.emotion ? Math.min(1, (st.t % cycle) / clip.dur) : 0) : clip.emotion ? P.scrub || 0 : 0;
    try {
      drawFrame(rec, c, c.clientWidth || 400, c.clientHeight || 400, st.t, p, { state: clip.state });
    } catch (e) {
      setErr(String((e as Error).message || e));
      if (P.onError) P.onError(String((e as Error).message || e));
    }
  };

  const tick = (now: number) => {
    st.raf = 0;
    clearTimeout(st.timer);
    if (document.hidden) {
      // Hidden tab: no animation loop (it resumes on visibilitychange), but a pending still frame is still drawn once.
      if (st.dirty) { draw(); st.dirty = false; }
      return;
    }
    const P = st.props;
    const moving = P.playing && !P.reduced;
    if (moving) {
      const dt = st.last ? Math.min(0.05, (now - st.last) / 1000) : 1 / 60;
      st.last = now;
      st.t += dt;
      draw();
      st.frames++;
      if (now - st.fpsAt > 1000) { if (P.onFps && st.fpsAt) P.onFps(Math.round((st.frames * 1000) / (now - st.fpsAt))); st.frames = 0; st.fpsAt = now; }
      schedule();
    } else {
      st.last = 0;
      if (st.dirty) { draw(); st.dirty = false; }
    }
  };
  // requestAnimationFrame, with a timer backup for frames that are not painted (hidden previews)
  const schedule = () => {
    if (!st.raf) st.raf = requestAnimationFrame(tick);
    clearTimeout(st.timer);
    st.timer = setTimeout(() => { if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; tick(performance.now()); } }, 120);
  };
  const kick = () => {
    st.dirty = true;
    // Hidden documents never run requestAnimationFrame and throttle timers, so a still frame is drawn right away.
    if (document.hidden) { draw(); st.dirty = false; return; }
    schedule();
  };

  // build (or rebuild) the view when the asset or the composition changes
  const sig = [props.asset, props.partner || '', JSON.stringify(props.compose || null), props.partner ? String(props.look.shadow) : '', retry].join('|');
  R.useEffect(() => {
    if (!ok) return;
    let alive = true;
    setErr('');
    const t0 = performance.now();
    whenReady().then(() => {
      if (!alive) return;
      try {
        disposeView(st.rec);
        st.rec = props.partner && props.compose ? createComposite(props.asset, props.partner, props.look, { ...props.compose, state: props.clip.state }) : createView(props.asset, props.look, props.clip.state);
        st.sig = sig;
        st.orbit = null;
        if (props.onBuilt) props.onBuilt(Math.round(performance.now() - t0));
        kick();
      } catch (e) {
        st.rec = null;
        setErr(String((e as Error).message || e));
        if (props.onError) props.onError(String((e as Error).message || e));
      }
    }, (e) => { if (alive) setErr(String((e as Error).message || e)); });
    return () => { alive = false; };
  }, [sig]);

  // The controller now owns the camera. An earlier gesture must not override
  // its preset or write a delayed zoom into another asset's share link.
  R.useEffect(() => {
    st.orbit = null;
    st.drag = null;
    return () => clearTimeout(wheelTimer.current);
  }, [sig, props.look]);

  // apply look / clip / play changes
  R.useEffect(() => {
    if (st.rec) applyLook(st.rec, look());
    kick();
  });

  // free the view on unmount; pause while the tab is hidden
  R.useEffect(() => {
    const vis = () => { if (!document.hidden) kick(); };
    document.addEventListener('visibilitychange', vis);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => kick()) : null;
    if (ro && canvasRef.current) ro.observe(canvasRef.current);
    return () => { document.removeEventListener('visibilitychange', vis); if (ro) ro.disconnect(); cancelAnimationFrame(st.raf); clearTimeout(st.timer); disposeView(st.rec); st.rec = null; };
  }, []);

  const startOrbit = () => {
    if (st.orbit || !st.rec) return;
    const cam = cameraFor(st.rec, st.t);
    const d = st.rec.v.d;
    st.orbit = { yaw: cam.yaw != null ? cam.yaw : d.yaw == null ? -0.32 : d.yaw, pitch: cam.tilt != null ? cam.tilt : st.rec.v.fit[2], zoom: props.look.zoom || 1 };
  };
  const endOrbit = () => {
    clearTimeout(wheelTimer.current);
    if (st.orbit && st.props.onOrbit) st.props.onOrbit(st.orbit.yaw, st.orbit.pitch, st.orbit.zoom);
  };
  const onPointerDown = (e: PointerEvent) => {
    // Pointer-up now owns the entire gesture, including any pending zoom.
    clearTimeout(wheelTimer.current);
    startOrbit();
    if (!st.orbit) return;
    st.drag = { x: e.clientX, y: e.clientY, yaw: st.orbit.yaw, pitch: st.orbit.pitch };
    try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!st.drag || !st.orbit) return;
    st.orbit.yaw = st.drag.yaw + (e.clientX - st.drag.x) * 0.011;
    st.orbit.pitch = clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.008, -0.25, 1.4);
    kick();
  };
  const onPointerUp = () => { if (st.drag) { st.drag = null; endOrbit(); } };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    startOrbit();
    if (!st.orbit) return;
    st.orbit.zoom = clamp(st.orbit.zoom * Math.exp(e.deltaY * 0.0012), 0.45, 2.4);
    kick();
    clearTimeout(wheelTimer.current);
    if (!st.drag) wheelTimer.current = window.setTimeout(endOrbit, 250);
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(k)) return;
    e.preventDefault();
    if (k === '0') { st.orbit = null; if (props.onOrbit) props.onOrbit(null, 0, 1); kick(); return; }
    startOrbit();
    if (!st.orbit) return;
    if (k === 'ArrowLeft') st.orbit.yaw -= 0.15;
    if (k === 'ArrowRight') st.orbit.yaw += 0.15;
    if (k === 'ArrowUp') st.orbit.pitch = clamp(st.orbit.pitch + 0.1, -0.25, 1.4);
    if (k === 'ArrowDown') st.orbit.pitch = clamp(st.orbit.pitch - 0.1, -0.25, 1.4);
    if (k === '+' || k === '=') st.orbit.zoom = clamp(st.orbit.zoom / 1.12, 0.45, 2.4);
    if (k === '-') st.orbit.zoom = clamp(st.orbit.zoom * 1.12, 0.45, 2.4);
    kick();
    endOrbit();
  };
  const onDbl = () => { st.orbit = null; if (props.onOrbit) props.onOrbit(null, 0, 1); kick(); };

  // wheel must be non-passive to stop the page from scrolling
  R.useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const w = (e: WheelEvent) => onWheel(e);
    c.addEventListener('wheel', w, { passive: false });
    return () => c.removeEventListener('wheel', w);
  });

  if (!ok || err) {
    const initials = (props.label || props.asset).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    return h('div', { role: 'img', 'aria-label': (props.label || props.asset) + (ok ? ': preview failed' : ': 3D preview needs WebGL'), style: { width: '100%', height: '100%', display: 'grid', placeItems: 'center', gap: 10, textAlign: 'center', padding: 20 } },
      h('div', { style: { display: 'grid', placeItems: 'center', gap: 12 } },
        h('div', { style: { width: 120, height: 120, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `radial-gradient(circle at 35% 30%, #ffffff, ${props.color || '#2F6BFF'} 70%)`, color: '#fff', font: '700 34px var(--font-sans)', boxShadow: '0 24px 48px -24px rgba(0,0,0,.45)' } }, initials),
        h('div', { style: { font: '600 14px var(--font-sans)', color: 'var(--e-text)' } }, ok ? 'This preview could not be drawn' : '3D preview needs WebGL'),
        h('div', { style: { font: '400 12.5px var(--font-sans)', color: 'var(--e-text-3)', maxWidth: 320 } }, ok ? err : 'Your browser or device has WebGL turned off. Details, code and exports that do not need a preview still work.'),
        ok ? h('button', { onClick: () => setRetry((n: number) => n + 1), style: { height: 34, padding: '0 14px', borderRadius: 999, border: '1px solid var(--e-line)', background: 'var(--e-card)', cursor: 'pointer', font: '600 12.5px var(--font-sans)', color: 'var(--e-text)' } }, 'Try again') : null));
  }
  return h('div', { style: { position: 'absolute', inset: 0, overflow: 'hidden' } }, h('canvas', {
    ref: canvasRef,
    tabIndex: 0,
    role: 'img',
    'aria-label': (props.label || props.asset) + '. Drag to turn, scroll to zoom, double-click to reset. Arrow keys turn and tilt, plus and minus zoom, 0 resets.',
    'data-stage3d': props.asset,
    onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick: onDbl, onKeyDown: onKey,
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: st.drag ? 'grabbing' : 'grab', touchAction: 'none', outline: 'none' },
  }));
}
