/* explainer-gl.js: WinCode glossy 3D objects, real WebGL (three.js r184).
 * One shared renderer draws every view into its own 2D canvas (no WebGL context limit), lit by a procedural studio
 * (emissive softboxes → PMREM) like the Unity lamp. Objects register from explainer-gl-*.js with
 *   X3G.def(id, { name, group, dur, emotion, fit, yaw, sway, spin, shadow, build(K, v) → { root, update(t, p, v) } })
 * t = seconds of idle life, p = emotion progress 0..1 (0 = rest pose). Deterministic in (t, p), so video seeks work.
 * Components: X3G.Tile (gallery: plays on `play`), X3G.Object (video: draws `t`, `p` every render; exports via <img>). */
(function () {
  const X = window.X3G = window.X3G || { defs: {}, order: [] };
  X.defs = X.defs || {}; X.order = X.order || [];
  X.def = (id, spec) => { X.defs[id] = spec; if (X.order.indexOf(id) < 0) X.order.push(id); };
  // A standalone (bundled) page carries three.js itself, as a blob URL in window.__resources (scripts/standalone-pages.js).
  const URL3 = (window.__resources && window.__resources.x3g_three) || '/vendor/three.js';
  const SIZE = 1024;
  // Renderer names of software WebGL (SwiftShader, llvmpipe), where shaders compile and pictures draw on the CPU.
  const SOFT_GL = /swiftshader|llvmpipe|software/i;
  let T = null, R = null, ENV = null, K = null;
  const subs = new Set();
  const LIVE = new Set(); // views that hold a scene, re-lit after a context restore
  let starting = null;
  // Use the same ES module instance as the viewer, game engine and exporters.
  const loadThree = () => new Promise((res, rej) => {
    if (window.__X3G_THREE) return res(window.__X3G_THREE);
    window.addEventListener('x3g-three', () => (window.__X3G_THREE ? res(window.__X3G_THREE) : rej(new Error('three.js failed to load'))), { once: true });
    if (window.__X3G_LOADING) return; window.__X3G_LOADING = true;
    import(URL3).then((three) => {
      window.__X3G_THREE = three;
    }).catch((error) => {
      window.__X3G_LOADING = false;
      rej(error);
    }).finally(() => window.dispatchEvent(new Event('x3g-three')));
  });
  // Lazy start: three.js loads and the renderer is built on first use (onReady, ready, view or start), so a page that
  // only includes the engine pays nothing until something draws. X.ready stays a promise; reading it starts the engine.
  const start = () => starting || (starting = loadThree().then((mod) => {
    T = mod;
    try { setup(); } catch (e) { X.failed = String((e && e.message) || e); console.error('X3G setup', e); throw e; }
    X.THREE = T; X.K = K; subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); subs.clear();
    return X;
  }).catch((e) => { X.failed = X.failed || String((e && e.message) || e); console.error('X3G', e); }));
  X.start = start;
  Object.defineProperty(X, 'ready', { configurable: true, enumerable: true, get: start, set(v) { Object.defineProperty(X, 'ready', { value: v, writable: true, configurable: true, enumerable: true }); } });
  X.onReady = (fn) => { if (T && K) fn(); else { subs.add(fn); start(); } };
  // Whether WebGL runs in software, answered without starting the engine: one throwaway context names the renderer
  // and is released at once. There one build holds the main thread for seconds, so decorative work (the mascot
  // scheduler's icons, the games' warm-up) leaves the engine unstarted. Once the engine runs, its own reading answers.
  let softProbe = null;
  X.softwareGL = () => {
    if (K) return !!X.software;
    if (softProbe === null) {
      softProbe = false;
      try {
        const gl = document.createElement('canvas').getContext('webgl');
        const e = gl && gl.getExtension('WEBGL_debug_renderer_info');
        softProbe = SOFT_GL.test(String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || ''));
        const lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      } catch (e) { softProbe = false; }
    }
    return softProbe;
  };

  function setup() {
    R = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true });
    R.setPixelRatio(1); R.setSize(SIZE, SIZE, false); R.setClearColor(0x000000, 0);
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.08; R.outputColorSpace = T.SRGBColorSpace;
    K = kit();
    studio();
    // Software WebGL compiles every shader on the CPU: decorative work leaves it alone (X.softwareGL above), and
    // drawing buffers are fitted to the view (fitBuffer).
    try { const gl = R.getContext(), e = gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info'); X.software = SOFT_GL.test(String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || '')); } catch (e) { X.software = false; }
    // Context loss (GPU reset, driver update, too many contexts on the page): canvases keep their last pixels while the
    // context is gone; on restore the studio environment (a GPU-only render target) is rebuilt, live views are re-lit
    // and every consumer is told to redraw ('x3g-restored'). Geometry and textures re-upload from their CPU copies.
    R.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); X.lost = true; }, false);
    // The replaced studio target is not disposed: its GPU memory went with the lost context and three.js rebuilt its
    // bookkeeping on restore, so dispose() would only delete stale handles; unreferenced, it is garbage collected.
    R.domElement.addEventListener('webglcontextrestored', () => {
      // The restore gave three.js new program bookkeeping: the kept materials name programs that are gone.
      WARM.clear(); studio(); LIVE.forEach((v) => { v.scene.environment = ENV; }); X.lost = false;
      window.dispatchEvent(new Event('x3g-restored'));
    }, false);
  }
  function studio() { const pm = new T.PMREMGenerator(R); ENV = pm.fromScene(envScene(), 0.04).texture; pm.dispose(); }
  // Product-photography studio: dark warm room, overhead softbox, hard back strip (glints), warm left, cool right,
  // low front catch-light, dim floor bounce.
  function envScene() {
    const s = new T.Scene();
    s.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: 0x2b2119, side: T.BackSide })));
    const P = (c, k, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    P(0xfff3e4, 6.5, 7, 4, 1, 9, 3);
    P(0xffffff, 14, .8, 6, -3, 5, -7);
    P(0xffd2a0, 3.2, 1.8, 7, -8, 2, 2.5);
    P(0xa9c2ff, 3.2, 1.4, 7, 8, 1.5, -1);
    P(0xffffff, 2.4, 10, 1.1, 0, -1.2, 8);
    P(0xffe9d0, 1.7, 14, 6, 0, 2, 9);
    P(0xfff4e8, 1.2, 3, 6, -6, 3, 7);
    P(0x3a2c20, 1, 14, 14, 0, -7, 0);
    return s;
  }

  // ───────────────────────── the modelling kit handed to every build(K) ─────────────────────────
  function kit() {
    const c01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const seg = (p, a, b) => c01((p - a) / (b - a));
    const E = {
      lin: c01,
      out: (x) => 1 - Math.pow(1 - c01(x), 3),
      out5: (x) => 1 - Math.pow(1 - c01(x), 5),
      in: (x) => Math.pow(c01(x), 3),
      in2: (x) => Math.pow(c01(x), 2),
      io: (x) => { x = c01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
      sm: (x) => { x = c01(x); return x * x * (3 - 2 * x); },
      back: (x, s = 1.70158) => { x = c01(x); const c3 = s + 1; return 1 + c3 * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); },
      el: (x) => { x = c01(x); return x === 0 || x === 1 ? x : Math.pow(2, -9 * x) * Math.sin((x * 10 - 0.75) * 2.0944) + 1; },
      bounce: (x) => { x = c01(x); const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; },
    };
    const bump = (p, a, b) => Math.sin(Math.PI * seg(p, a, b));
    const wob = (p, a, b, f = 3) => { const k = seg(p, a, b); return k <= 0 || k >= 1 ? 0 : Math.sin(k * Math.PI * 2 * f) * Math.pow(1 - k, 2); };
    const lerp = (a, b, k) => a + (b - a) * k;
    const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sq = (o, s, b = 1) => o.scale.set(b / Math.sqrt(s), b * s, b / Math.sqrt(s));
    const C = { red: 0xD93A2B, blue: 0x1F4FA3, yellow: 0xF2B705, ink: 0x1d1a17, ivory: 0xF4ECDF, gold: 0xE8B65A, brass: 0xC99A4A, steel: 0xC4CBD4, chrome: 0xE6E9EE, green: 0x22A06B, orange: 0xF07A2A, purple: 0x7A4FD0, teal: 0x14A3A0, pink: 0xF08AA6, wood: 0x8A5230, paper: 0xF1E3C2 };

    const named = (m, n) => { m.name = n; return m; };
    const M = {
      gloss: (c, o) => named(new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 }, o)), 'gloss'),
      metal: (c, r = 0.2, o) => named(new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: r, metalness: 1, clearcoat: 0.5, clearcoatRoughness: 0.08 }, o)), 'metal'),
      matte: (c, r = 0.7, o) => named(new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: 0 }, o)), 'matte'),
      glass: (c = 0xffffff, o) => named(new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.24, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2.6, depthWrite: false, side: T.DoubleSide }, o)), 'glass'),
      gem: (c, o) => named(new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0, metalness: 0, transmission: 1, thickness: 0.5, ior: 2.1, dispersion: 4, attenuationColor: new T.Color(c), attenuationDistance: 0.45, clearcoat: 1, envMapIntensity: 2.4, flatShading: true }, o)), 'gem'),
      emit: (c, k = 2, base = 0x000000, o) => named(new T.MeshStandardMaterial(Object.assign({ color: base, emissive: c, emissiveIntensity: k, roughness: 0.35 }, o)), 'emissive'),
      add: (c, op = 1, o) => named(new T.MeshBasicMaterial(Object.assign({ color: c, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }, o)), 'light'),
      basic: (c, o) => named(new T.MeshBasicMaterial(Object.assign({ color: c }, o)), 'basic'),
    };

    const mesh = (g, mt, name, p, r, s) => { const o = new T.Mesh(g, mt); o.name = name || 'part'; if (p) o.position.set(p[0] || 0, p[1] || 0, p[2] || 0); if (r) o.rotation.set(r[0] || 0, r[1] || 0, r[2] || 0); if (s != null) { if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(s[0], s[1], s[2]); } return o; };
    const grp = (name, kids, p) => { const g = new T.Group(); g.name = name; (kids || []).forEach((k) => k && g.add(k)); if (p) g.position.set(p[0] || 0, p[1] || 0, p[2] || 0); return g; };
    const V2 = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push(new T.Vector2(a[i], a[i + 1])); return o; };
    const V3 = (a) => a.map((p) => new T.Vector3(p[0], p[1], p[2]));
    const lathe = (pts, seg = 64, smooth = 0) => { let v = V2(pts); if (smooth) v = new T.SplineCurve(v).getPoints(smooth); return new T.LatheGeometry(v, seg); };
    const rrect = (w, h, r) => { const s = new T.Shape(), x = -w / 2, y = -h / 2; r = Math.max(0.0001, Math.min(r, w / 2, h / 2)); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
    const ext = (shape, depth, bev = 0.02, seg = 4, cs = 16) => { const g = new T.ExtrudeGeometry(shape, { depth: Math.max(0.0005, depth - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: seg, curveSegments: cs }); g.center(); return g; };
    const box = (w, h, d, r = 0.04) => { const b = Math.max(0.0005, Math.min(r, d / 2 - 0.0005, w / 2 - 0.0005, h / 2 - 0.0005)); return ext(rrect(w - 2 * b, h - 2 * b, Math.max(0.0004, r - b) + 0.0004), d, b, 5); };
    // SVG-like path: M L Q C Z (numbers repeat the last command); first subpath = outline, later subpaths = holes.
    const path = (d, k = 1) => {
      const tk = d.match(/[MLQCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || []; let i = 0, cmd = 'M', cur = null; const subs = [];
      const n = () => parseFloat(tk[i++]) * k;
      while (i < tk.length) {
        if (/[MLQCZ]/i.test(tk[i])) cmd = tk[i++].toUpperCase();
        if (cmd === 'M') { cur = subs.length ? new T.Path() : new T.Shape(); subs.push(cur); cur.moveTo(n(), n()); cmd = 'L'; }
        else if (cmd === 'L') cur.lineTo(n(), n());
        else if (cmd === 'Q') { const a = n(), b = n(), x = n(), y = n(); cur.quadraticCurveTo(a, b, x, y); }
        else if (cmd === 'C') { const a = n(), b = n(), c = n(), e = n(), x = n(), y = n(); cur.bezierCurveTo(a, b, c, e, x, y); }
        else if (cmd === 'Z') { cur.closePath(); }
      }
      const s = subs[0]; for (let j = 1; j < subs.length; j++) s.holes.push(subs[j]); return s;
    };
    const circlePath = (r, x = 0, y = 0, hole = false) => { const p = hole ? new T.Path() : new T.Shape(); p.absarc(x, y, r, 0, Math.PI * 2, hole); return p; };
    const tube = (pts, r, seg = 64, rs = 16, closed = false) => new T.TubeGeometry(new T.CatmullRomCurve3(V3(pts), closed, 'catmullrom', 0.5), seg, r, rs, closed);
    const curve = (pts, closed = false) => new T.CatmullRomCurve3(V3(pts), closed, 'catmullrom', 0.5);
    const gearShape = (N, r, tooth = 0.07, hole = 0.05, windows = 0) => {
      const s = new T.Shape(), P = (Math.PI * 2) / N, ra = r + tooth * 0.5, rd = r - tooth * 0.6;
      const at = (rr, a) => [rr * Math.cos(a), rr * Math.sin(a)];
      for (let i = 0; i < N; i++) {
        const a = i * P; const pts = [at(rd, a - 0.3 * P), at(ra, a - 0.14 * P), at(ra, a + 0.14 * P), at(rd, a + 0.3 * P), at(rd, a + 0.5 * P)];
        pts.forEach((q, j) => (i === 0 && j === 0 ? s.moveTo(q[0], q[1]) : s.lineTo(q[0], q[1])));
      }
      s.closePath();
      if (hole) s.holes.push(circlePath(hole, 0, 0, true));
      for (let w = 0; w < windows; w++) { const a = (w / windows) * Math.PI * 2 + 0.3; s.holes.push(circlePath(r * 0.2, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, true)); }
      return s;
    };

    // textures
    const SH = SHARED;
    const dataTex = (w, h, fn) => { const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(c01(fn(x / (w - 1), y / (h - 1))) * 255); } const t = new T.DataTexture(d, w, h, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearFilter; t.needsUpdate = true; SH.add(t); return t; };
    const TX = {};
    const sstep = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const glowTex = () => TX.glow || (TX.glow = dataTex(64, 64, (u, v) => Math.pow(c01(1 - Math.hypot(u - 0.5, v - 0.5) * 2), 2.2)));
    const dotTex = () => TX.dot || (TX.dot = dataTex(32, 32, (u, v) => Math.pow(c01(1 - Math.hypot(u - 0.5, v - 0.5) * 2), 1.3)));
    const flameTex = () => TX.flame || (TX.flame = dataTex(64, 128, (u, v) => { const x = Math.abs(u - 0.5) * 2; const r = (v < 0.3 ? Math.sqrt(c01(1 - Math.pow((0.3 - v) / 0.3, 2))) : Math.pow(c01(1 - (v - 0.3) / 0.7), 1.4)) * 0.94; return r < 0.002 ? 0 : (1 - sstep(r * 0.45, r, x)) * sstep(0, 0.08, v); }));
    const starTex = () => TX.star || (TX.star = dataTex(64, 64, (u, v) => { const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2; return Math.pow(c01(1 - Math.hypot(x, y)), 3) + Math.pow(c01(1 - x * 10), 2) * Math.pow(c01(1 - y), 1.5) + Math.pow(c01(1 - y * 10), 2) * Math.pow(c01(1 - x), 1.5); }));
    const FONT = '"Red Hat Mono", ui-monospace, Menlo, Consolas, monospace';
    const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.redraw = (fn) => { g.clearRect(0, 0, w, h); fn(g, w, h); t.needsUpdate = true; }; return t; };
    const label = (text, o = {}) => canvasTex(o.w || 256, o.h || 256, (g, w, h) => { if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h); } g.fillStyle = o.color || '#1d1a17'; g.font = (o.weight || 700) + ' ' + (o.size || 150) + 'px ' + (o.font || FONT); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + (o.dy || 0)); });
    const decal = (tex, w, h, name, o) => mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial(Object.assign({ map: tex, transparent: true, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }, o)), name || 'decal');

    // effects
    const sprite = (tex, c, op = 1, add = true) => new T.Sprite(new T.SpriteMaterial({ map: tex, color: c, transparent: true, opacity: op, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending }));
    const glow = (c, s = 1, op = 0.8) => { const g = sprite(glowTex(), c, op); g.scale.setScalar(s); g.name = 'glow'; return g; };
    const star = (c = 0xffffff, s = 0.2, op = 1) => { const g = sprite(starTex(), c, op); g.scale.setScalar(s); g.name = 'glint'; return g; };
    const light = (c, i = 0, dist = 3, p) => { const l = new T.PointLight(c, i, dist, 2); l.name = 'light'; if (p) l.position.set(p[0], p[1], p[2] || 0); return l; };
    function flame(o = {}) {
      const g = new T.Group(); g.name = 'flame';
      const halo = sprite(glowTex(), o.glow || 0xff9a3c, 0.6), outer = sprite(flameTex(), o.outer || 0xff8f2a, 1), core = sprite(flameTex(), o.core || 0xfff0c4, 1);
      outer.center.set(0.5, 0.05); core.center.set(0.5, 0.05);
      if (o.down) { outer.material.rotation = core.material.rotation = Math.PI; }
      g.add(halo, outer, core);
      g.set = (L, t, k = 1, flare = 0) => {
        const fl = 1 + 0.07 * Math.sin(t * 13.3) + 0.05 * Math.sin(t * 7.7 + 1.3) + 0.03 * Math.sin(t * 21.1 + 0.4);
        const h = o.long || 1;
        outer.scale.set(0.13 * k * (1.15 - fl * 0.15), Math.max(1e-3, 0.32 * k * h * fl * L * (1 + flare * 0.5)), 1);
        core.scale.set(0.06 * k, Math.max(1e-3, 0.15 * k * h * fl * L * (1 + flare * 0.4)), 1);
        outer.position.x = core.position.x = 0.005 * k * Math.sin(t * 5.1);
        outer.material.opacity = core.material.opacity = Math.min(1, L); outer.visible = core.visible = L > 0.01;
        halo.position.y = (o.down ? -1 : 1) * 0.1 * k * L; halo.scale.setScalar(0.95 * k * (1 + flare * 1.4) * (1 + 0.04 * Math.sin(t * 3.1)));
        halo.material.opacity = (0.55 + flare * 0.45) * Math.min(1, L); halo.visible = L > 0.01;
        return fl;
      };
      g.set(0, 0); return g;
    }
    const cone = (r, dir, sp) => { const u = r(), v = r(); const th = Math.acos(1 - u * Math.min(2, sp)), ph = v * Math.PI * 2; const l = new T.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)); return l.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir)); };
    function sparks(o = {}) {
      const n = o.n || 40, r = rng(o.seed || 7), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
      const pts = new T.Points(geo, new T.PointsMaterial({ size: o.size || 0.045, map: dotTex(), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }));
      pts.name = o.name || 'sparks'; pts.frustumCulled = false;
      const dir = new T.Vector3(...(o.dir || [0, 1, 0])).normalize(), cs = [].concat(o.c || 0xffb347).map((c) => new T.Color(c)), P = [];
      for (let i = 0; i < n; i++) P.push({ v: cone(r, dir, o.spread == null ? 0.6 : o.spread).multiplyScalar((o.v || 1.2) * (0.45 + 0.55 * r())), life: (o.life || 0.9) * (0.5 + 0.5 * r()), c: cs[i % cs.length], d: (o.delay || 0) * r() });
      const g = o.g == null ? -2.2 : o.g, drag = o.drag || 1.6, o0 = o.at || [0, 0, 0], kk = o.k || 1.6;
      pts.at = (age) => {
        for (let i = 0; i < n; i++) {
          const p = P[i], a = age - p.d, k = a / p.life, j = i * 3;
          if (a < 0 || k > 1) { col[j] = col[j + 1] = col[j + 2] = 0; pos[j] = o0[0]; pos[j + 1] = o0[1]; pos[j + 2] = o0[2]; continue; }
          const m = (1 - Math.exp(-drag * a)) / drag;
          pos[j] = o0[0] + p.v.x * m; pos[j + 1] = o0[1] + p.v.y * m + 0.5 * g * a * a; pos[j + 2] = o0[2] + p.v.z * m;
          const f = Math.pow(1 - k, 1.6) * kk; col[j] = p.c.r * f; col[j + 1] = p.c.g * f; col[j + 2] = p.c.b * f;
        }
        geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; pts.visible = age >= 0;
      };
      pts.at(-1); return pts;
    }
    function bits(o = {}) {
      const n = o.n || 24, r = rng(o.seed || 11), geo = o.geo || new T.BoxGeometry(1, 1, 1), mats = [].concat(o.mat || M.gloss(C.red));
      const g = new T.Group(); g.name = o.name || 'bits';
      const ims = mats.map((m) => { const im = new T.InstancedMesh(geo, m, Math.ceil(n / mats.length)); im.frustumCulled = false; g.add(im); return im; });
      const dir = new T.Vector3(...(o.dir || [0, 1, 0])).normalize(), P = [];
      for (let i = 0; i < n; i++) P.push({ im: ims[i % ims.length], idx: Math.floor(i / ims.length), v: cone(r, dir, o.spread == null ? 0.8 : o.spread).multiplyScalar((o.v || 1.4) * (0.5 + 0.5 * r())), w: new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), spin: (o.spin || 8) * (0.5 + r()), s: (o.size || 0.05) * (0.55 + 0.6 * r()), life: (o.life || 1.2) * (0.7 + 0.3 * r()), d: (o.delay || 0) * r() });
      const dm = new T.Object3D(), o0 = o.at || [0, 0, 0], gg = o.g == null ? -3 : o.g, drag = o.drag || 0.8, q = new T.Quaternion();
      g.at = (age) => {
        P.forEach((p) => {
          const a = age - p.d; let s = 1e-4;
          if (a >= 0 && a <= p.life) {
            const k = a / p.life, m = (1 - Math.exp(-drag * a)) / drag; s = p.s * (k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25);
            let y = o0[1] + p.v.y * m + 0.5 * gg * a * a; if (o.floor != null && y < o.floor) y = o.floor;
            dm.position.set(o0[0] + p.v.x * m, y, o0[2] + p.v.z * m); dm.quaternion.copy(q.setFromAxisAngle(p.w, a * p.spin));
          } else dm.position.set(0, -50, 0);
          dm.scale.setScalar(Math.max(1e-4, s)); dm.updateMatrix(); p.im.setMatrixAt(p.idx, dm.matrix);
        });
        ims.forEach((im) => { im.instanceMatrix.needsUpdate = true; });
      };
      g.at(-1); return g;
    }
    function puff(o = {}) {
      const n = o.n || 8, r = rng(o.seed || 5), g = new T.Group(); g.name = 'smoke'; const P = [], o0 = o.at || [0, 0, 0];
      for (let i = 0; i < n; i++) { const s = sprite(glowTex(), o.c || 0x8f8a84, 0, false); g.add(s); P.push({ s, v: [(r() - 0.5) * (o.w || 0.8), (o.up || 0.5) * (0.5 + r()), (r() - 0.5) * 0.3], d: (o.delay || 0.25) * r(), life: (o.life || 1.4) * (0.6 + 0.4 * r()), size: (o.size || 0.35) * (0.6 + 0.6 * r()) }); }
      g.at = (age) => P.forEach((p) => { const a = age - p.d, k = a / p.life; if (a < 0 || k > 1) { p.s.visible = false; return; } p.s.visible = true; const e = 1 - Math.pow(1 - k, 2); p.s.position.set(o0[0] + p.v[0] * e, o0[1] + p.v[1] * e, o0[2] + p.v[2] * e); p.s.scale.setScalar(p.size * (0.4 + 1.2 * e)); p.s.material.opacity = (o.op || 0.55) * Math.sin(Math.PI * Math.min(1, k * 1.15)); });
      g.at(-1); return g;
    }
    const ring = (c = 0xffffff, o = {}) => { const m = mesh(new T.RingGeometry(o.inner || 0.88, 1, 96), M.add(c, 0), 'shockwave'); if (o.flat !== false) m.rotation.x = -Math.PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const v = k > 0 && k < 1; m.visible = v; if (!v) return; m.scale.setScalar(lerp(o.r0 || 0.1, o.r1 || 0.9, E.out(k))); m.material.opacity = (o.op || 0.9) * Math.pow(1 - k, 1.4); }; m.at(-1); return m; };
    // A glint that sweeps across an object: a camera-facing star moving between two points.
    const sweep = (c = 0xffffff, s = 0.35) => { const g = star(c, s, 0); g.at = (k, a, b) => { const v = k > 0 && k < 1; g.visible = v; if (!v) return; g.position.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2] || 0, b[2] || 0, k)); g.material.opacity = Math.sin(Math.PI * k); g.material.rotation = k * 1.2; }; g.at(-1); return g; };
    const contact = (w = 1, op = 0.5) => { const m = mesh(new T.PlaneGeometry(w, w), new T.MeshBasicMaterial({ map: glowTex(), color: 0x000000, transparent: true, opacity: op, depthWrite: false }), 'shadow'); m.rotation.x = -Math.PI / 2; m.position.y = 0.002; m.renderOrder = -1; return m; };

    return { T, C, M, E, c01, seg, bump, wob, lerp, rng, sq, mesh, grp, V2, V3, lathe, rrect, ext, box, path, circlePath, tube, curve, gearShape, canvasTex, label, decal, FONT, sprite, glow, star, light, flame, sparks, bits, puff, ring, sweep, contact, glowTex, dotTex, starTex };
  }
  const SHARED = new Set();
  // Compiled shader programs outlive the scenes that compiled them. three.js deletes a program once no material uses
  // it, so a still that was baked and freed made the next still of the same kind compile every shader again: hundreds
  // of milliseconds per still on software WebGL, against tens with the program kept. One material per program stays
  // undisposed (its textures freed and dropped), oldest out past WARM_LIMIT, so later scenes reuse the program.
  const WARM = new Map(), WARM_LIMIT = 96;
  function keepWarm(m) {
    const p = R && R.properties && R.properties.get(m), prog = p && p.currentProgram;
    if (!prog) return false;
    if (WARM.has(prog.cacheKey)) return WARM.get(prog.cacheKey) === m; // a material shared by several meshes stays kept
    WARM.set(prog.cacheKey, m);
    if (WARM.size > WARM_LIMIT) { const k = WARM.keys().next().value, old = WARM.get(k); WARM.delete(k); old.dispose(); }
    return true;
  }
  // An InstancedMesh (K.bits) also holds GPU instance buffers, freed only by its own dispose().
  function dispose(o) { o.traverse((n) => { if (n.geometry) n.geometry.dispose(); [].concat(n.material || []).forEach((m) => { Object.keys(m).forEach((k) => { const v = m[k]; if (v && v.isTexture && !SHARED.has(v)) v.dispose(); }); if (!keepWarm(m)) m.dispose(); else Object.keys(m).forEach((k) => { if (m[k] && m[k].isTexture) m[k] = null; }); }); if (n.isInstancedMesh) n.dispose(); }); }

  // ───────────────────────── views ─────────────────────────
  function fitCam(cam, aspect, r, ty, tilt) { cam.aspect = aspect; const v = (cam.fov * Math.PI) / 180, h = 2 * Math.atan(Math.tan(v / 2) * aspect); const d = r / Math.sin(Math.min(v, h) / 2); cam.position.set(0, ty + d * Math.sin(tilt), d * Math.cos(tilt)); cam.lookAt(0, ty, 0); cam.updateProjectionMatrix(); }
  function view(id, opts = {}) {
    const d = X.defs[id]; if (!d) throw new Error('X3G: unknown object ' + id);
    const scene = new T.Scene(); scene.environment = ENV; scene.environmentIntensity = d.env == null ? 1 : d.env;
    const cam = new T.PerspectiveCamera(24, 1, 0.05, 80);
    const hemi = new T.HemisphereLight(0xfff0dc, 0x1a120c, 0.5), key = new T.DirectionalLight(0xfff1e0, 1.7), rim = new T.DirectionalLight(0xb6c8ff, 1.4);
    key.position.set(-2.4, 3.6, 3.2); rim.position.set(2.8, 2.2, -2.8); scene.add(hemi, key, rim);
    const pivot = new T.Group(); pivot.name = id; scene.add(pivot);
    const shadow = d.shadow === 0 ? null : K.contact(d.shadow || 1.15, d.shadowOp || 0.5); if (shadow) scene.add(shadow);
    const v = { id, d, scene, cam, pivot, shadow, hemi, key, rim, opts, shake: null };
    const made = d.build(K, v) || {}; v.made = made; if (made.root) pivot.add(made.root);
    v.fit = d.fit || [0.62, 0.5, 0.16];
    v.dispose = () => { LIVE.delete(v); dispose(scene); };
    LIVE.add(v);
    return v;
  }
  // Studio options on v.opts (3D Studio, src/extras/studio3d): lockYaw pins the turn exactly (orbit controls, camera presets),
  // tilt and fov override the framing, after(v, t, p) runs once the object has posed itself (pose sliders, forced
  // expressions), noFeather keeps hard edges (transparent stills). `exact` draws at cw × ch pixels, ignoring the device ratio.
  // Returns false without touching the canvas while the WebGL context is lost (its last frame stays up), true once drawn.
  function render(v, canvas, ctx, cw, ch, t, p, exact) {
    if (X.lost) return false;
    const dpr = exact ? 1 : Math.min(2, window.devicePixelRatio || 1);
    let pw = Math.round(cw * dpr), ph = Math.round(ch * dpr); const k = Math.min(1, SIZE / Math.max(pw, ph)); pw = Math.max(1, Math.floor(pw * k)); ph = Math.max(1, Math.floor(ph * k));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const d = v.d, o = v.opts || {};
    const sw = d.spin ? t * (d.spin === true ? 0.5 : d.spin) : Math.sin(t * 0.55) * (d.sway == null ? 0.26 : d.sway);
    v.pivot.rotation.set(0, o.lockYaw != null ? o.lockYaw : (d.yaw == null ? -0.32 : d.yaw) + (o.yaw || 0) + sw, 0);
    v.shake = null;
    if (v.made.update) v.made.update(t, Math.max(0, Math.min(1, p || 0)), v);
    if (o.after) o.after(v, t, p);
    const fov = o.fov || 24; if (v.cam.fov !== fov) v.cam.fov = fov;
    fitCam(v.cam, pw / ph, v.fit[0] * (o.zoom || 1), v.fit[1], o.tilt != null ? o.tilt : v.fit[2]);
    if (v.shake) { v.cam.position.x += v.shake[0]; v.cam.position.y += v.shake[1]; }
    const side = fitBuffer(pw, ph);
    R.setViewport(0, 0, pw, ph); R.setScissor(0, 0, pw, ph); R.setScissorTest(true); R.clear(); R.render(v.scene, v.cam);
    ctx.clearRect(0, 0, pw, ph); ctx.drawImage(R.domElement, 0, side - ph, pw, ph, 0, 0, pw, ph);
    // Feather the frame's edges so shockwaves, smoke and sparks fade out instead of being cut off by the square.
    if (!o.noFeather) { ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(feather(pw, ph), 0, 0); ctx.globalCompositeOperation = 'source-over'; }
    return true;
  }
  // Copying the picture out of WebGL reads back the whole drawing buffer, not just the view: on software WebGL a
  // 1024² buffer took about 95 ms a copy at twelve times CPU slowdown. There the buffer is sized to the view instead, a
  // power of two from 128 to SIZE, so an icon copies 128² or 256². With a GPU the buffer stays at SIZE, as before: live
  // views of different sizes would otherwise resize, and so reallocate, it several times a frame.
  let bufferSide = SIZE;
  function fitBuffer(pw, ph) {
    if (!X.software) return bufferSide;
    let s = 128; while (s < pw || s < ph) s *= 2; s = Math.min(SIZE, s);
    if (s !== bufferSide) { bufferSide = s; R.setSize(s, s, false); }
    return s;
  }
  const FM = {};
  function feather(w, h) {
    const key = w + 'x' + h; if (FM[key]) return FM[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out';
    const b = Math.max(2, Math.round(Math.min(w, h) * 0.08));
    const lin = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); return gr; };
    g.fillStyle = lin(0, 0, b, 0); g.fillRect(0, 0, b, h); g.fillStyle = lin(w, 0, w - b, 0); g.fillRect(w - b, 0, b, h);
    g.fillStyle = lin(0, 0, 0, b); g.fillRect(0, 0, w, b); g.fillStyle = lin(0, h, 0, h - b); g.fillRect(0, h - b, w, b);
    const ks = Object.keys(FM); if (ks.length > 24) delete FM[ks[0]];
    return (FM[key] = c);
  }
  // Until the engine is ready there is nothing to build with: X.view starts it and returns null (build again from
  // X.onReady) instead of throwing.
  X.view = (id, o) => { if (!T || !K) { start(); return null; } return view(id, o); };
  X.render = (v, canvas, t, p) => { if (!canvas.__ctx) canvas.__ctx = canvas.getContext('2d'); return render(v, canvas, canvas.__ctx, canvas.clientWidth || 200, canvas.clientHeight || 200, t, p); };
  // Exports: draws at exactly w × h pixels (the long side is capped at X.SIZE); the canvas does not need to be in the page.
  X.renderSize = (v, canvas, w, h, t, p) => { if (!canvas.__ctx) canvas.__ctx = canvas.getContext('2d'); render(v, canvas, canvas.__ctx, w, h, t, p, true); return canvas; };
  X.SIZE = SIZE;
  // GPU bookkeeping of the shared renderer: live geometries / textures / shader programs, and the last draw's calls and triangles.
  X.info = () => (R ? { geometries: R.info.memory.geometries, textures: R.info.memory.textures, programs: (R.info.programs || []).length, calls: R.info.render.calls, triangles: R.info.render.triangles } : null);
  // The shared WebGL context, for diagnostics and context-loss tests (WEBGL_lose_context).
  X.gl = () => (R ? R.getContext() : null);
  // Kit stamps (version per file), shown by the 3D Studio's About panel.
  X.kits = X.kits || {};
  X.kits.engine = { name: 'X3G engine', file: 'explainer-gl.js', version: '1.2.0', date: '2026-12-17', note: 'Lazy start, WebGL context loss and restore, render reports whether it drew' };

  // ───────────────────────── gallery tiles: static beauty pose, play the emotion on hover ─────────────────────────
  const recs = new Set(); let raf = 0;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { const r = e.target.__x3g; if (r) { r.vis = e.isIntersecting; if (r.vis) kick(); } }), { rootMargin: '300px' }) : null;
  function drawRec(r) {
    const c = r.canvas, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return false;
    try { if (!r.v) r.v = view(r.id, r.o); render(r.v, c, r.ctx, w, h, r.t, r.p); }
    catch (e) { console.error('X3G ' + r.id + ': ' + ((e && e.stack) || e)); recs.delete(r); return false; }
    return true;
  }
  function loop(now) {
    raf = 0; let again = false, budget = 3;
    recs.forEach((r) => {
      if (!r.canvas.isConnected) return;
      if (!r.vis && !(r.on || r.p > 0)) { if (r.dirty) again = again || false; return; }
      if (r.scrub != null) { r.p = r.scrub; if (r.dirty) { drawRec(r); r.dirty = false; } return; }
      if (r.on || r.p > 0) {
        const dt = r.last ? Math.min(0.05, (now - r.last) / 1000) : 1 / 60; r.last = now; r.t += dt;
        const D = (r.v ? r.v.d.dur : X.defs[r.id] && X.defs[r.id].dur) || 2.4;
        r.p = r.on ? Math.min(1, r.p + dt / D) : Math.max(0, r.p - dt / Math.min(0.7, D * 0.3));
        drawRec(r); again = true;
        if (!r.on && r.p === 0) { r.last = 0; r.t = 0; r.dirty = true; }
      } else if (r.dirty) { if (budget > 0) { budget--; if (drawRec(r)) r.dirty = false; } again = true; }
    });
    if (again) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }
  // Redraw tiles after a context restore, and the tiles of one object once its late asset (a decoded mark) arrives.
  const redraw = (e) => { const id = e && e.detail && e.detail.id; recs.forEach((r) => { if (!id || r.id === id) r.dirty = true; }); kick(); };
  window.addEventListener('x3g-restored', redraw); window.addEventListener('x3g-asset-ready', redraw);
  function attach(canvas, id, o = {}) {
    // The object is built the first time its tile is drawn, so a page of 300 tiles stays light.
    const r = { canvas, ctx: canvas.getContext('2d'), v: null, id, o, p: 0, t: 0, on: !!o.play, dirty: true, vis: !io, last: 0, scrub: null };
    canvas.__x3g = r; recs.add(r); if (io) io.observe(canvas); kick();
    return { play(on) { r.on = !!on; if (on) r.last = 0; kick(); }, detach() { recs.delete(r); if (io) io.unobserve(canvas); if (r.v) r.v.dispose(); } };
  }
  X.attach = attach;
  // For reviews and screenshots: freeze every tile at progress p (null resumes hover play).
  X.scrubAll = (p, t) => { recs.forEach((r) => { r.scrub = p; r.t = t == null ? r.t : t; r.dirty = true; r.vis = true; }); kick(); };

  const h = () => window.React;
  X.Tile = function Tile(props) {
    const React = h(), ref = React.useRef(null), st = React.useRef(null), playRef = React.useRef(!!props.play);
    playRef.current = !!props.play;
    React.useEffect(() => {
      let alive = true;
      X.onReady(() => { if (!alive || !ref.current) return; if (!X.defs[props.obj]) return; try { st.current = attach(ref.current, props.obj, { play: playRef.current, yaw: props.yaw, zoom: props.zoom }); } catch (e) { console.error('X3G ' + props.obj + ': ' + ((e && e.stack) || e)); } });
      return () => { alive = false; if (st.current) st.current.detach(); st.current = null; };
    }, [props.obj]);
    React.useEffect(() => { if (st.current) st.current.play(!!props.play); }, [props.play]);
    return React.createElement('canvas', { ref, 'data-obj': props.obj, style: { width: '100%', height: '100%', display: 'block' } });
  };

  // ───────────────────────── video: draw (t, p) on every render; exports swap in an <img> ─────────────────────────
  X.syncUntil = 0;
  window.addEventListener('data-om-seek-to-time-frame', (e) => { if (e && e.detail && e.detail.sync) X.syncUntil = performance.now() + 1500; }, true);
  X.Object = function Obj(props) {
    const React = h(), ref = React.useRef(null), img = React.useRef(null), rec = React.useRef(null), force = React.useState(0)[1];
    React.useEffect(() => { let alive = true; X.onReady(() => { if (alive) force((n) => n + 1); }); return () => { alive = false; if (rec.current) rec.current.v.dispose(); rec.current = null; }; }, []);
    React.useLayoutEffect(() => {
      const c = ref.current; if (!T || !K || !c) return;
      try {
        if (!rec.current || rec.current.id !== props.obj) { if (rec.current) rec.current.v.dispose(); rec.current = { id: props.obj, v: view(props.obj, { yaw: props.yaw, zoom: props.zoom }), ctx: c.getContext('2d') }; }
        rec.current.v.opts.yaw = props.yaw || 0; rec.current.v.opts.zoom = props.zoom || 1;
        const w = c.clientWidth || props.size || 240, hh = c.clientHeight || props.size || 240;
        render(rec.current.v, c, rec.current.ctx, w, hh, props.t || 0, props.p || 0);
        if (img.current) { if (performance.now() < X.syncUntil) { img.current.src = c.toDataURL('image/png'); img.current.style.display = 'block'; } else img.current.style.display = 'none'; }
      } catch (e) { console.error('X3G draw ' + props.obj + ': ' + ((e && e.stack) || e)); }
    });
    const box = Object.assign({ position: 'relative', width: props.size ? props.size + 'px' : '100%', height: props.size ? props.size + 'px' : '100%' }, props.style || {});
    return React.createElement('div', { style: box },
      React.createElement('canvas', { ref, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' } }),
      React.createElement('img', { ref: img, alt: '', style: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none' } }));
  };
})();
