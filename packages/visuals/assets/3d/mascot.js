/* mascot.js: OpenDevv's <Mascot> React component, a thin driver over the shared X3G renderer (explainer-gl.js).
 *
 *   <x-import component-from-global-scope="OpenDevvMascot" from="./assets/3d/mascot.js" obj="bot-planner" state="running"></x-import>
 *
 * Props
 *   obj     X3G object id ('bot-…' robots, 'u-…' utility assets, or any of the 300 WinCode objects)
 *   state   'idle' | 'running' | 'waiting' | 'done' | 'failed' | 'sleep'  → robots change face, halo and posture;
 *           'running' loops the object's emotion so the node visibly works while the agent works
 *   play    true → loop the emotion regardless of state (gallery hover, hero animations)
 *   still   progress (0..1) to draw when not looping (default 0, the hero rest pose)
 *   yaw, zoom  framing tweaks passed to X3G.view
 *   fps     cap for looping draws (default 30; small node mascots do not need 60)
 *
 * One requestAnimationFrame loop drives every mounted mascot. Off-screen canvases are skipped
 * (IntersectionObserver) and still mascots draw once per change, so a graph with dozens of nodes stays cheap.
 * Honors prefers-reduced-motion and the app-level window.OPENDEVV_REDUCED_MOTION flag: no looping, still poses only. */
(function () {
  const recs = new Set();
  let raf = 0;
  const reduced = () => window.OPENDEVV_REDUCED_MOTION === true || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  function draw(r, t, p) {
    const X = window.X3G;
    if (!X || !X.K) return false;
    if (!X.defs[r.id]) { if (!r.warned) { r.warned = true; console.warn('[mascot] unknown object id ' + r.id); } return true; } // nothing to draw: stop retrying
    try {
      if (!r.v || r.v.d !== X.defs[r.id]) { if (r.v) r.v.dispose(); r.v = X.view(r.id, r.opts); }
      X.render(r.v, r.canvas, t, p);
      return true;
    } catch (e) { console.error('[mascot] ' + r.id + ': ' + ((e && e.stack) || e)); recs.delete(r); return false; }
  }

  function frame(now) {
    raf = 0; clearTimeout(fallback); let again = false;
    recs.forEach((r) => {
      if (!r.canvas.isConnected || !r.vis) return;
      if (!window.X3G || !window.X3G.K) { if (window.X3G && window.X3G.onReady) waitForEngine(window.X3G); else again = true; return; } // engine not started or still loading
      const loop = (r.loop) && !reduced();
      if (loop) {
        const dt = r.last ? Math.min(0.05, (now - r.last) / 1000) : 1 / 60; r.last = now; r.t += dt;
        const D = (window.X3G.defs[r.id] && window.X3G.defs[r.id].dur) || 2.6;
        const cycle = D + r.gap;
        const k = (r.t % cycle) / D; // emotion, then a short breath at rest before the next take
        if (now - r.drawn >= 1000 / r.fps) { if (draw(r, r.t, Math.min(1, k))) r.drawn = now; }
        again = true;
      } else if (r.dirty) {
        r.last = 0;
        if (draw(r, r.t, r.still)) r.dirty = false; else again = true;
      }
    });
    if (again) raf = requestAnimationFrame(frame);
  }
  // requestAnimationFrame pauses in hidden frames; a timer fallback still lands still poses (and slow loops) there.
  let fallback = 0;
  const kick = () => { if (raf) return; raf = requestAnimationFrame(frame); clearTimeout(fallback); fallback = setTimeout(() => { if (raf) { cancelAnimationFrame(raf); raf = 0; frame(performance.now()); } }, 160); };
  // The engine starts on first use (explainer-gl.js): ask for it once and redraw when it is ready, rather than polling
  // every frame, which would spin forever when nothing starts it or WebGL is unavailable.
  let waiting = false;
  function waitForEngine(X) {
    if (waiting) return;
    waiting = true;
    X.onReady(() => { waiting = false; recs.forEach((r) => (r.dirty = true)); kick(); });
  }
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { const r = e.target.__mascot; if (r) { r.vis = e.isIntersecting; if (r.vis) { r.dirty = true; kick(); } } }), { rootMargin: '200px' })
    : null;

  function attach(canvas, props) {
    const r = { canvas, id: props.obj, opts: { state: props.state || 'idle', yaw: props.yaw || 0, zoom: props.zoom || 1 }, v: null, t: 0, last: 0, drawn: 0,
      loop: false, still: 0, gap: 0.6, fps: 30, dirty: true, vis: true };
    canvas.__mascot = r; recs.add(r); if (io) io.observe(canvas);
    return r;
  }
  function update(r, props) {
    const sig = [props.obj, props.state, !!props.play, props.still, props.yaw, props.zoom, props.fps, props.gap].join('|');
    if (sig === r.sig) return; r.sig = sig;
    if (r.id !== props.obj) { if (r.v) r.v.dispose(); r.v = null; r.id = props.obj; r.t = 0; }
    r.opts.state = props.state || 'idle';
    r.opts.yaw = props.yaw || 0; r.opts.zoom = props.zoom || 1;
    r.loop = !!props.play || r.opts.state === 'running';
    r.still = props.still == null ? 0 : +props.still;
    r.fps = props.fps || 30; r.gap = props.gap == null ? 0.6 : +props.gap;
    r.dirty = true; kick();
  }
  function detach(r) { recs.delete(r); if (io) io.unobserve(r.canvas); if (r.v) r.v.dispose(); }

  window.OpenDevvMascot = function Mascot(props) {
    const React = window.React;
    const ref = React.useRef(null), rec = React.useRef(null);
    // Runs after every render: (re)attach if the canvas node changed, then apply changed props (no-op when unchanged).
    React.useEffect(() => {
      const c = ref.current; if (!c) return;
      if (!rec.current || rec.current.canvas !== c) {
        if (rec.current) detach(rec.current);
        rec.current = attach(c, props);
        const X = window.X3G;
        if (X && X.onReady) X.onReady(() => { if (rec.current) { rec.current.dirty = true; kick(); } });
      }
      update(rec.current, props);
    });
    React.useEffect(() => () => { if (rec.current) detach(rec.current); rec.current = null; }, []);
    return React.createElement('canvas', { ref, 'data-obj': props.obj, 'aria-hidden': 'true', style: Object.assign({ width: '100%', height: '100%', display: 'block' }, props.style || {}) });
  };
  window.OpenDevvMascot.refresh = () => { recs.forEach((r) => (r.dirty = true)); kick(); };
  window.OpenDevvMascot._debug = () => ({ recs: recs.size, raf, sample: [...recs].slice(0, 2).map((r) => ({ id: r.id, vis: r.vis, dirty: r.dirty, loop: r.loop, hasV: !!r.v, conn: r.canvas.isConnected, w: r.canvas.width })) });
})();
