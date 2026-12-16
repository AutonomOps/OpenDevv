/* ====================================================================================================
 * burp/games/_lib/board3d.js — a three.js layer under a 2D game canvas, plus the in-board chrome of the 3D arcade
 * games (pause, sound, tips, ambient bed). Used by Brick Breaker 3D, Frost Tower and Bubble Pop Shooter.
 *
 *   var S3 = BURP.board3d.attach(P, c, o)
 *     P  the game panel; the WebGL canvas goes in right under c.cv, so the 2D canvas stays on top for overlay text
 *     c  the game's A.canvas object (virtual vw × vh units, letterboxed and centred in the panel)
 *     o  { fov: 30, bg: [top, bottom], env: [top, horizon, bottom], envI: 1, exposure: 1, hemi: [sky, ground, i],
 *          key: [colour, i, dx, dy, dz], shadow: { size } | false, fog: [colour, near, far], shards: 260 }
 *   World units are the game's virtual units: x right, y UP (world y = -virtual y), z toward the viewer. The camera is an
 *   off-axis ("window") perspective: the plane z = 0 lands on exactly the pixels of the 2D canvas, so the game keeps its
 *   2D rules, hit tests and overlay text while everything with depth is seen in true perspective. S3.eye(dx, dy) moves
 *   the eye (parallax) without moving that plane; S3.view(x, y) scrolls the window over a tall world
 *   (world = (virtual x + x, -virtual y + y)).
 *
 *   S3.ready · S3.failed ('' | 'webgl' | 'load' | 'init' | 'lost') · S3.onReady(fn(S3, THREE)) · S3.T · S3.scene · S3.R
 *   S3.frame(dt) → true when it rendered (call once per game frame, after the game has placed its meshes)
 *   S3.geo(key, make) · S3.mat(key, make) · S3.own(x) · S3.tex(w, h, draw, rep) · S3.glowTex()   cached, disposed
 *   S3.shards.burst(x, y, z, o)  instanced debris. o: n, c or cs (colours), shape 'shard' | 'chip' | 'flake' | 'drop' |
 *                                'spark', speed [a, b], life [a, b], size [a, b], g (gravity, u/s², negative = down),
 *                                up (+y), out (+z bias), dir + spread (radians), jx / jy (spawn jitter), spin
 *   S3.ring(x, y, z, o)          an additive shockwave ring (o: c, r0, r1, life, w)
 *   S3.flash(x, y, z, c, i, life) the pooled point light (always in the scene, so no shader recompiles)
 *   S3.toScreen(x, y, z) → { x, y } in the game's virtual units
 *   S3.destroy()
 * Fallback: when WebGL is off, three.js cannot load or the context is lost, S3.ready stays false and the game keeps
 * drawing its 2D board on c (every game that uses this layer keeps a complete 2D renderer).
 *
 *   var UI = BURP.board3d.chrome(A, P, o)   the pause button, pause card, per-game sound switch and first-time tips
 *     o  { tipTop: '70%', best: fn → text, corner: 'tr' | 'bl' (where the pause button sits) }   UI.snd(name, args) plays a kit recipe unless this game is muted
 *     UI.live(on) marks active play (focus loss pauses only then) · UI.paused · UI.pause() · UI.resume()
 *     UI.tip(key, text) shows a tip once per game (localStorage) · UI.bed(dt, every, fn) calls fn about every `every`
 *     seconds while play is live, unpaused and unmuted (ambient beds are made of short grains, so they fade by
 *     themselves within ~2 s of mute, pause or game over) · UI.destroy()
 *   Pause freezes time with BURP.hold(id + '-pause'), so every loop and A.elapsed stand still; destroy() releases it.
 * ===================================================================================================== */
(function () {
var B = window.BURP = window.BURP || {}; if (B.board3d) return;
var TAU = Math.PI * 2, RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
var UIF = "'Outfit', system-ui, sans-serif", DISP = "'Archivo', 'Outfit', system-ui, sans-serif";
function rr(a) { return a[0] + Math.random() * (a[1] - a[0]); }

function attach(P, c, o) {
  o = o || {};
  var S3 = { ready: false, failed: '', T: null, scene: null, R: null, cam: null }, T = null, R = null, scene = null, cam = null, dead = false, fitKey = '', waits = [];
  var bag = { g: [], m: [], t: [] }, GEO = {}, MAT = {}, POOLS = {}, NMAX = o.shards || 260, KF = 16, rings = [], flashL = null, flashT = 0, flashMax = 1, flashI = 0;
  var W = { L: 0, R: 1, T: 0, B: -1, cx: 0, cy: 0, w: 1, h: 1, D: 1 }, eye = { x: 0, y: 0 }, view = { x: 0, y: 0 }, tmp = null;
  var cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; display:block; pointer-events:none;';
  P.insertBefore(cv, c.cv);
  S3.cv = cv; S3.win = W;
  S3.onReady = function (fn) { if (S3.ready) fn(S3, T); else if (!S3.failed) waits.push(fn); };
  S3.eye = function (x, y) { eye.x = x || 0; eye.y = y || 0; };
  S3.view = function (x, y) { view.x = x || 0; view.y = y || 0; };
  S3.geo = function (k, make) { if (!GEO[k]) { GEO[k] = make(); bag.g.push(GEO[k]); } return GEO[k]; };
  S3.mat = function (k, make) { if (!MAT[k]) { MAT[k] = make(); bag.m.push(MAT[k]); } return MAT[k]; };
  S3.own = function (x) { if (x && x.isTexture) bag.t.push(x); else if (x && x.isMaterial) bag.m.push(x); else if (x && x.isBufferGeometry) bag.g.push(x); return x; };
  S3.tex = function (w, h, draw, rep) { var t = B.gl.tex(T, w, h, draw, { rep: !!rep }); bag.t.push(t); return t; };
  S3.glowTex = function () { return S3.texCache || (S3.texCache = S3.tex(128, 128, function (g, w) { var gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); })); };
  S3.frame = function () { return false; };
  S3.toScreen = function (x, y) { return { x: x - view.x, y: view.y - y }; };
  S3.shards = { burst: function () {}, clear: function () {} };
  S3.ring = function () {}; S3.flash = function () {};
  S3.destroy = function () {
    dead = true; S3.ready = false; waits = [];
    if (R) {
      try { scene.traverse(function (x) { if (x.geometry && bag.g.indexOf(x.geometry) < 0) x.geometry.dispose(); if (x.material) [].concat(x.material).forEach(function (m) { if (bag.m.indexOf(m) < 0) m.dispose(); }); }); } catch (e) {}
      bag.g.forEach(function (x) { x.dispose(); }); bag.m.forEach(function (x) { x.dispose(); }); bag.t.forEach(function (x) { x.dispose(); });
      if (S3.envRT) S3.envRT.dispose();
      R.dispose(); try { R.forceContextLoss(); } catch (e) {}
    }
    if (cv.parentNode) cv.remove();
  };
  // gl.js may still be on its way when a page mounts a game early: wait for it (up to 6 s), then load three.js
  var tries = 0;
  (function wait() { if (dead) return; if (B.gl) start(); else if (tries++ < 120) setTimeout(wait, 50); else { S3.failed = 'load'; cv.remove(); } })();
  return S3;

  function start() {
  if (!B.gl.ok()) { S3.failed = 'webgl'; cv.remove(); return; }
  B.gl.three().then(function (T3) {
    if (dead) return;
    try { init(T3); } catch (e) { S3.failed = 'init'; console.error('board3d: the 3D layer could not start', e); S3.destroy(); return; }
    S3.ready = true; var l = waits; waits = [];
    l.forEach(function (fn) { try { fn(S3, T); } catch (e) { console.error('board3d: building the scene failed', e); S3.ready = false; S3.failed = 'init'; } });
  }, function () { if (!dead) { S3.failed = 'load'; waits = []; cv.remove(); } });
  }

  function init(T3) {
    T = S3.T = T3;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    R = S3.R = new T.WebGLRenderer({ canvas: cv, antialias: dpr < 2, powerPreference: 'high-performance', stencil: false });
    R.setPixelRatio(dpr); R.outputColorSpace = T.SRGBColorSpace;
    R.toneMapping = T.NeutralToneMapping != null ? T.NeutralToneMapping : T.ACESFilmicToneMapping; R.toneMappingExposure = o.exposure || 1;
    if (o.shadow !== false) { R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; }
    scene = S3.scene = new T.Scene();
    var bg = o.bg || ['#101C38', '#050A16'];
    scene.background = S3.tex(4, 256, function (g, w, h) { var gr = g.createLinearGradient(0, 0, 0, h); bg.forEach(function (col, i) { gr.addColorStop(i / Math.max(1, bg.length - 1), col); }); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    if (o.fog) scene.fog = new T.Fog(o.fog[0], o.fog[1], o.fog[2]);
    envInit();
    var hm = o.hemi || ['#C9DAFF', '#20182E', 1.1]; S3.hemi = new T.HemisphereLight(hm[0], hm[1], hm[2]); scene.add(S3.hemi);
    var k = o.key || ['#FFFFFF', 2.2, -0.4, 0.75, 1.0];
    var key = S3.key = new T.DirectionalLight(k[0], k[1]); scene.add(key); scene.add(key.target);
    S3.keyDir = new T.Vector3(k[2], k[3], k[4]).normalize();
    if (o.shadow !== false) { key.castShadow = true; var sz = (o.shadow && o.shadow.size) || 1024; key.shadow.mapSize.set(sz, sz); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.5; key.shadow.radius = 4; }
    flashL = new T.PointLight('#FFFFFF', 0, 0, 1.2); scene.add(flashL);
    cam = S3.cam = new T.PerspectiveCamera(o.fov || 30, 1, 1, 10000);
    tmp = { m: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), s: new T.Vector3(), p: new T.Vector3(), c: new T.Color(), v: new T.Vector3() };
    S3.shards = { burst: burst, clear: function () { Object.keys(POOLS).forEach(function (k2) { POOLS[k2].n = 0; POOLS[k2].mesh.count = 0; }); } };
    S3.ring = ring; S3.flash = flash;
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); S3.ready = false; S3.failed = 'lost'; });
    S3.frame = frame; S3.toScreen = toScreen;
  }
  // A small studio for reflections: a vertical gradient room and two soft boxes in front, behind the viewer.
  function envInit() {
    try {
      var pm = new T.PMREMGenerator(R), es = new T.Scene(), ec = o.env || ['#7D93C9', '#232B4A', '#07090F'];
      var map = S3.tex(4, 128, function (g, w, h) { var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, ec[0]); gr.addColorStop(0.52, ec[1]); gr.addColorStop(1, ec[2]); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
      es.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.MeshBasicMaterial({ side: T.BackSide, map: map })));
      (o.boxes || [[-4.5, 5.5, 5, 3.2, 0.9, 36], [5.5, 3, 4, 1.2, 2.6, 16], [0, -6, 4, 6, 0.8, 3]]).forEach(function (b) {
        var m = new T.Mesh(new T.PlaneGeometry(b[3], b[4]), new T.MeshBasicMaterial({ color: new T.Color(1, 1, 1).multiplyScalar(b[5]), side: T.DoubleSide })); m.position.set(b[0], b[1], b[2]); m.lookAt(0, 0, 0); es.add(m);
      });
      var rt = pm.fromScene(es, 0.02); scene.environment = rt.texture; S3.envRT = rt; if ('environmentIntensity' in scene) scene.environmentIntensity = o.envI == null ? 1 : o.envI;
      es.traverse(function (x) { if (x.isMesh) { x.geometry.dispose(); x.material.dispose(); } }); pm.dispose();
    } catch (e) { /* no environment: materials fall back to the lights */ }
  }
  function fit() {
    var k = c.w + 'x' + c.h + ':' + c.s.toFixed(4) + ':' + c.ox.toFixed(2) + ':' + c.oy.toFixed(2); if (k === fitKey) return; fitKey = k;
    R.setSize(Math.max(1, Math.round(c.w)), Math.max(1, Math.round(c.h)), false);
    W.L = -c.ox / c.s; W.R = (c.w - c.ox) / c.s; W.T = c.oy / c.s; W.B = -(c.h - c.oy) / c.s;
    W.cx = (W.L + W.R) / 2; W.cy = (W.T + W.B) / 2; W.w = W.R - W.L; W.h = W.T - W.B;
    W.D = (W.h / 2) / Math.tan((o.fov || 30) * Math.PI / 360);
    if (S3.key && S3.key.castShadow) { var sc = S3.key.shadow.camera, m = Math.max(W.w, W.h) * 0.6 + 60; sc.left = -m; sc.right = m; sc.top = m; sc.bottom = -m; sc.near = 10; sc.far = W.D * 2 + 1500; sc.updateProjectionMatrix(); }
    if (S3.onFit) S3.onFit(W);
  }
  function place() {
    var D = W.D, px = W.cx + view.x + eye.x, py = W.cy + view.y + eye.y, n = Math.max(1, D * 0.2), f = D + (o.far || 3000);
    var l = (W.L + view.x - px) * n / D, r = (W.R + view.x - px) * n / D, t = (W.T + view.y - py) * n / D, b = (W.B + view.y - py) * n / D;
    cam.position.set(px, py, D); cam.quaternion.identity(); cam.updateMatrixWorld(true);
    cam.projectionMatrix.makePerspective(l, r, t, b, n, f); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (S3.key) { var kx = W.cx + view.x, ky = W.cy + view.y, d = D * 0.8; S3.key.target.position.set(kx, ky, 0); S3.key.position.set(kx + S3.keyDir.x * d, ky + S3.keyDir.y * d, S3.keyDir.z * d); S3.key.target.updateMatrixWorld(); }
  }
  function frame(dt) {
    if (!S3.ready || dead) return false;
    dt = Math.min(0.05, dt || 0.016);
    fit(); place(); step(dt);
    if (flashT > 0) { flashT -= dt; flashL.intensity = Math.max(0, flashT / flashMax) * flashI; if (flashT <= 0) flashL.intensity = 0; }
    for (var i = 0; i < rings.length; i++) { var g = rings[i]; if (!g.visible) continue; g.userData.t += dt; var k = g.userData.t / g.userData.life; if (k >= 1) { g.visible = false; continue; } var e = 1 - Math.pow(1 - k, 3), rad = g.userData.r0 + (g.userData.r1 - g.userData.r0) * e; g.scale.set(rad, rad, rad); g.material.opacity = (1 - k) * 0.85; }
    R.render(scene, cam);
    return true;
  }
  function toScreen(x, y, z) {
    tmp.v.set(x, y, z || 0).project(cam);
    var px = (tmp.v.x + 1) / 2 * c.w, py = (1 - tmp.v.y) / 2 * c.h;
    return { x: (px - c.ox) / c.s, y: (py - c.oy) / c.s };
  }

  // ── instanced debris: one InstancedMesh per shape, a flat array of particles, swap-remove on death ─────────────
  function pool(shape) {
    if (POOLS[shape]) return POOLS[shape];
    var geo, mat;
    if (shape === 'shard') { geo = new T.TetrahedronGeometry(1, 0); geo.scale(1, 1.7, 0.4); }
    else if (shape === 'flake') { geo = new T.OctahedronGeometry(1, 0); geo.scale(1, 1, 0.25); }
    else if (shape === 'drop') geo = new T.IcosahedronGeometry(1, 1);
    else if (shape === 'spark') geo = new T.OctahedronGeometry(1, 0);
    else geo = new T.BoxGeometry(1.3, 1.3, 1.3);
    bag.g.push(geo);
    if (shape === 'spark') mat = new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
    else mat = new T.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: shape === 'drop' ? 0.12 : 0.2, metalness: shape === 'chip' ? 0.45 : 0.02, clearcoat: shape === 'chip' ? 0 : 0.8, clearcoatRoughness: 0.1, envMapIntensity: 1.25 });
    bag.m.push(mat);
    var mesh = new T.InstancedMesh(geo, mat, NMAX);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(NMAX * 3).fill(1), 3);
    mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = shape === 'spark' ? 5 : 0; scene.add(mesh);
    return (POOLS[shape] = { mesh: mesh, n: 0, a: new Float32Array(NMAX * KF) });
  }
  function burst(x, y, z, b) {
    if (!S3.ready) return; b = b || {};
    var st = pool(b.shape || 'shard'), n = Math.max(1, Math.round((b.n || 10) * (RM ? 0.25 : 1))), cs = b.cs || [b.c || '#FFFFFF'], a = st.a, ic = st.mesh.instanceColor.array;
    for (var i = 0; i < n && st.n < NMAX; i++) {
      var j = st.n++, q = j * KF, sp = rr(b.speed || [40, 130]), ang = b.dir != null ? b.dir + (Math.random() - 0.5) * (b.spread == null ? 1.4 : b.spread) : Math.random() * TAU, spin = b.spin == null ? 10 : b.spin;
      a[q] = x + (Math.random() - 0.5) * (b.jx || 0); a[q + 1] = y + (Math.random() - 0.5) * (b.jy || 0); a[q + 2] = (z || 0) + (Math.random() - 0.5) * (b.jz || 0);
      a[q + 3] = Math.cos(ang) * sp; a[q + 4] = Math.sin(ang) * sp + (b.up || 0); a[q + 5] = (Math.random() - 0.35) * sp * 0.7 + (b.out || 0);
      a[q + 6] = Math.random() * TAU; a[q + 7] = Math.random() * TAU; a[q + 8] = Math.random() * TAU;
      a[q + 9] = (Math.random() - 0.5) * spin; a[q + 10] = (Math.random() - 0.5) * spin; a[q + 11] = (Math.random() - 0.5) * spin;
      a[q + 12] = 0; a[q + 13] = rr(b.life || [0.5, 0.95]); a[q + 14] = rr(b.size || [1.6, 3.4]); a[q + 15] = b.g == null ? -320 : b.g;
      tmp.c.set(cs[i % cs.length]); ic[j * 3] = tmp.c.r; ic[j * 3 + 1] = tmp.c.g; ic[j * 3 + 2] = tmp.c.b;
    }
  }
  function step(dt) {
    var dr = Math.exp(-1.3 * dt);
    for (var key in POOLS) {
      var st = POOLS[key], a = st.a, m = st.mesh, ic = m.instanceColor.array, n = st.n, i, q, u;
      for (i = 0; i < n; i++) {
        q = i * KF; a[q + 12] += dt;
        if (a[q + 12] >= a[q + 13]) {
          n--; if (i < n) { var q2 = n * KF; for (u = 0; u < KF; u++) a[q + u] = a[q2 + u]; ic[i * 3] = ic[n * 3]; ic[i * 3 + 1] = ic[n * 3 + 1]; ic[i * 3 + 2] = ic[n * 3 + 2]; i--; }
          continue;
        }
        a[q + 3] *= dr; a[q + 4] = a[q + 4] * dr + a[q + 15] * dt; a[q + 5] *= dr;
        a[q] += a[q + 3] * dt; a[q + 1] += a[q + 4] * dt; a[q + 2] += a[q + 5] * dt;
        a[q + 6] += a[q + 9] * dt; a[q + 7] += a[q + 10] * dt; a[q + 8] += a[q + 11] * dt;
      }
      st.n = n; m.count = n; if (!n) continue;
      for (i = 0; i < n; i++) {
        q = i * KF; var k = a[q + 12] / a[q + 13], s = a[q + 14] * (k < 0.65 ? 1 : Math.max(0.001, 1 - (k - 0.65) / 0.35));
        tmp.e.set(a[q + 6], a[q + 7], a[q + 8]); tmp.q.setFromEuler(tmp.e); tmp.p.set(a[q], a[q + 1], a[q + 2]); tmp.s.set(s, s, s);
        tmp.m.compose(tmp.p, tmp.q, tmp.s); m.setMatrixAt(i, tmp.m);
      }
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  }
  function ring(x, y, z, b) {
    if (!S3.ready) return; b = b || {};
    var g = null; for (var i = 0; i < rings.length; i++) if (!rings[i].visible) { g = rings[i]; break; }
    if (!g) { if (rings.length >= 10) g = rings[0]; else { var geo = S3.geo('ring', function () { return new T.TorusGeometry(1, 0.045, 6, 64); }); g = new T.Mesh(geo, S3.own(new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))); g.frustumCulled = false; g.renderOrder = 6; scene.add(g); rings.push(g); } }
    g.material.color.set(b.c || '#FFFFFF'); g.position.set(x, y, z || 0); g.userData = { t: 0, life: b.life || 0.45, r0: b.r0 || 4, r1: b.r1 || 40 }; g.scale.setScalar(g.userData.r0); g.visible = true;
  }
  function flash(x, y, z, col, inten, life) { if (!S3.ready || !flashL) return; flashL.position.set(x, y, z || 30); flashL.color.set(col || '#FFFFFF'); flashI = inten || 400; flashMax = flashT = life || 0.25; flashL.intensity = flashI; }
}

// ── the in-board chrome: pause button and card, per-game sound switch, tips, ambient bed ─────────────────────────
function chrome(A, P, o) {
  o = o || {};
  var K = B.kit, id = A.id, HOLD = id + '-pause', MK = 'burp:mute:v1', TK = 'burp:tips:v1', UI = { paused: false, muted: false }, live = false, card = null, tipEl = null, tipT = 0, bedT = 0, dead = false;
  function readJ(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function writeJ(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  UI.muted = !!readJ(MK)[id];
  var corner = o.corner === 'bl' ? 'bottom:max(6px, 1.6%); left:max(6px, 1.6%);' : 'top:max(6px, 1.4%); right:max(6px, 1.6%);';
  var btn = K.el('button', 'position:absolute; z-index:44; ' + corner + ' width:44px; height:44px; padding:0; border:0; border-radius:50%; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px; background:rgba(10,16,34,0.42); box-shadow:inset 0 0 0 1.5px rgba(255,255,255,0.22); -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px); touch-action:manipulation; -webkit-tap-highlight-color:transparent; transition:transform .1s ease, background .15s ease;', P, '<i style="display:block; width:4px; height:14px; border-radius:2px; background:#FFFFFF"></i><i style="display:block; width:4px; height:14px; border-radius:2px; background:#FFFFFF"></i>');
  btn.setAttribute('aria-label', 'Pause');
  btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); btn.style.transform = 'scale(0.92)'; });
  btn.addEventListener('pointerup', function (e) { e.stopPropagation(); btn.style.transform = ''; });
  btn.addEventListener('click', function (e) { e.stopPropagation(); UI.toggle(); });
  UI.snd = function (n, a) { if (!UI.muted && !dead) A.sfx(n, a); };
  UI.live = function (on) { live = !!on; };
  UI.pause = function () {
    if (UI.paused || dead || A.ended) return; UI.paused = true; B.hold(HOLD, true); showCard();
    UI.snd('whoosh', { dur: 0.12, down: true, vol: 0.6 });
  };
  UI.resume = function () { if (!UI.paused) return; UI.paused = false; B.hold(HOLD, false); if (card) card.style.display = 'none'; UI.snd('pluck'); };
  UI.toggle = function () { if (UI.paused) UI.resume(); else UI.pause(); };
  UI.setMute = function (m) { UI.muted = !!m; var all = readJ(MK); if (UI.muted) all[id] = 1; else delete all[id]; writeJ(MK, all); if (card) paintCard(); };
  UI.tip = function (k, text) {
    var all = readJ(TK), seen = all[id] || (all[id] = {}); if (seen[k]) return false; seen[k] = 1; writeJ(TK, all);
    if (!tipEl) tipEl = K.el('div', 'position:absolute; z-index:43; left:50%; top:' + (o.tipTop || '70%') + '; transform:translate(-50%,-50%); max-width:84%; padding:9px 16px; border-radius:999px; background:rgba(10,16,34,0.72); box-shadow:inset 0 0 0 1px rgba(255,255,255,0.16); color:#FFFFFF; font:700 max(13px, 3.5cqw)/1.25 ' + UIF + '; text-align:center; pointer-events:none; opacity:0; transition:opacity .3s ease; text-wrap:balance;', P);
    tipEl.textContent = text; tipEl.style.opacity = '1'; tipT = 3.6; return true;
  };
  UI.tick = function (dt) { if (tipT > 0) { tipT -= dt; if (tipT <= 0 && tipEl) tipEl.style.opacity = '0'; } };
  UI.bed = function (dt, every, fn) { if (!live || UI.paused || UI.muted || A.ended) { bedT = Math.min(bedT, 0.4); return; } bedT -= dt; if (bedT <= 0) { bedT = every * (0.75 + Math.random() * 0.5); try { fn(); } catch (e) {} } };
  UI.destroy = function () { dead = true; if (UI.paused) { UI.paused = false; B.hold(HOLD, false); } };
  // keys work while the hold is on (the kit ignores game keys then), so the card listens on the window itself
  A.on(window, 'keydown', function (e) {
    if (/input|textarea|select/i.test((e.target && e.target.tagName) || '') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyP') { e.preventDefault(); UI.toggle(); return; }
    if (UI.paused && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); UI.resume(); }
  });
  A.on(window, 'blur', function () { if (live && !UI.paused) UI.pause(); });
  A.on(document, 'visibilitychange', function () { if (document.hidden && live && !UI.paused) UI.pause(); });
  function showCard() {
    if (!card) {
      card = K.el('div', 'position:absolute; inset:0; z-index:46; display:flex; align-items:center; justify-content:center; padding:20px; box-sizing:border-box; background:rgba(8,12,28,0.5); -webkit-backdrop-filter:blur(7px); backdrop-filter:blur(7px);', P);
      card.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      card.addEventListener('click', function (e) { if (e.target === card) UI.resume(); });
    }
    paintCard(); card.style.display = 'flex';
  }
  function paintCard() {
    var best = o.best ? o.best() : '';
    card.innerHTML = '<div style="display:flex; flex-direction:column; align-items:center; gap:14px; min-width:min(260px, 82%); padding:22px 22px 18px; border-radius:26px; background:rgba(25,27,54,0.86); box-shadow:0 30px 60px -30px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(255,255,255,0.14); color:#FFFFFF; text-align:center;">' +
      '<span style="font:italic 900 max(28px, 8cqw)/1 ' + DISP + '; letter-spacing:-0.01em">Paused</span>' +
      (best ? '<span style="font:600 max(13px, 3.4cqw)/1.3 ' + UIF + '; color:#B9BDDD">' + best + '</span>' : '') +
      '<button data-a="go" style="min-width:180px; height:48px; border:0; border-radius:999px; background:#D8F36A; color:#191B36; font:800 16px/1 ' + UIF + '; cursor:pointer;">Resume</button>' +
      '<button data-a="snd" style="min-width:180px; height:44px; border:0; border-radius:999px; background:transparent; box-shadow:inset 0 0 0 1.5px rgba(255,255,255,0.4); color:#FFFFFF; font:700 15px/1 ' + UIF + '; cursor:pointer;">' + (UI.muted ? 'Sound: off' : 'Sound: on') + '</button>' +
      '<span style="font:600 12px/1.2 ' + UIF + '; color:#8F93B8">P or Space to resume</span></div>';
    card.querySelector('[data-a="go"]').addEventListener('click', function (e) { e.stopPropagation(); UI.resume(); });
    card.querySelector('[data-a="snd"]').addEventListener('click', function (e) { e.stopPropagation(); UI.setMute(!UI.muted); });
  }
  return UI;
}

B.board3d = { attach: attach, chrome: chrome };
})();
