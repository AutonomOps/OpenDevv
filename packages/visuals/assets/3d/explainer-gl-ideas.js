// explainer-gl-ideas.js: ideas 26-38 for explainer-gl.js (question … map pin). v2 (10/10 pass): every reaction is
// visible on the paper background too (normal-blend rings, glossy chips, soft halos), rest poses are complete hero frames
// (p = 0 and p = 1 match), and each object has a cause, an impact and a resolution.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const ringN = (K, c, o = {}) => { const { T } = K; const m = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 96), new T.MeshBasicMaterial({ name: 'ring', color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); if (o.flat) m.rotation.x = -PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.05, o.r1 || 0.3, K.E.out(k))); m.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; m.at(-1); return m; };
const chips = (K, o) => K.bits(Object.assign({ n: 12, seed: 5, geo: new K.T.OctahedronGeometry(1, 0), mat: [K.M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new K.T.Color(0xffb800), emissiveIntensity: 0.5 }), K.M.gloss(0xffffff, { roughness: 0.1, emissive: new K.T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.8, spread: 1.2, g: -1.6, size: 0.014, life: 0.8, spin: 10 }, o));
const tubeR = (K, curve, r, mat, seg, rs, name) => { const g = new K.T.TubeGeometry(curve, seg, r, rs, false), m = K.mesh(g, mat, name || 'tube'); m.setRange = (a, b) => { const i0 = Math.floor(seg * Math.max(0, Math.min(1, a))), i1 = Math.floor(seg * Math.max(0, Math.min(1, b))); m.visible = i1 > i0; g.setDrawRange(i0 * rs * 6, Math.max(0, i1 - i0) * rs * 6); }; return m; };
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const crv = (K, pts, type) => new K.T.CatmullRomCurve3(pts.map((q) => new K.T.Vector3(q[0], q[1], q[2] || 0)), false, type || 'catmullrom', 0.5);

// 26 ─ Question mark: peers down at its dot; the dot hops up, spins and lands with a squash; the mark is startled,
// then tilts its head, wondering, while two little thought-marks float up and pop
def('question', { name: 'Question mark', group: 'idea', dur: 2.8, emotion: 'hops, wonders', fit: [0.56, 0.52, 0.08], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const mat = M.gloss(C.blue, { roughness: 0.16 }), dotM = M.gloss(C.yellow, { roughness: 0.14, emissive: new T.Color(0xffb800), emissiveIntensity: 0 });
  const pts = []; for (let i = 0; i <= 14; i++) { const a = PI * (1.02 - 1.28 * (i / 14)); pts.push([0.15 * Math.cos(a), 0.69 + 0.15 * Math.sin(a), 0]); }
  pts.push([0.05, 0.53, 0], [0.012, 0.477, 0], [0, 0.43, 0], [0, 0.39, 0]);
  const tubeG = K.tube(pts, 0.052, 160, 28), capG = new T.SphereGeometry(0.052, 28, 18);
  const parts = (m, n) => [K.mesh(tubeG, m, n), K.mesh(capG, m, n + '-end', pts[0]), K.mesh(capG, m, n + '-end', pts[pts.length - 1])];
  const head = K.grp('hook', parts(mat, 'curve'), [0, -0.39, 0]);
  const top = K.grp('top', [head], [0, 0.39, 0]);
  const dot = K.mesh(new T.SphereGeometry(0.064, 40, 28), dotM, 'dot', [0, 0.25, 0]);
  const ghostM = [0, 1].map(() => M.gloss(C.blue, { roughness: 0.2, transparent: true, opacity: 0 }));
  const minis = ghostM.map((m) => { const g = K.grp('thought-mark', parts(m, 'mini')); g.scale.setScalar(0.001); return g; });
  const pops = minis.map((_, i) => chips(K, { n: 10, seed: 40 + i, v: 0.45, spread: 2, g: -0.4, size: 0.011, life: 0.45, mat: [M.gloss(0xffffff, { roughness: 0.1, emissive: new T.Color(0xffffff), emissiveIntensity: 0.3 }), M.gloss(0x8fb3ff, { roughness: 0.1, emissive: new T.Color(0x8fb3ff), emissiveIntensity: 0.4 })] }));
  const glow = soft(K, 0x8fb3ff, 0.9, 0); glow.position.set(0, 0.6, -0.08);
  const root = K.grp('question', [glow, top, dot, ...minis, ...pops]);
  return { root, update(t, p, v) {
    const peer = E.out(K.seg(p, 0, 0.14)) * (1 - E.io(K.seg(p, 0.16, 0.3))), startle = K.bump(p, 0.18, 0.4), wonder = K.wob(p, 0.5, 0.98, 2);
    top.rotation.set(0.38 * peer - 0.22 * startle, 0, 0.12 * peer + 0.24 * wonder);
    top.position.y = 0.39 + 0.008 * Math.sin(t * 2.2) + 0.03 * startle;
    const crouch = K.bump(p, 0.1, 0.17), hop1 = Math.sin(PI * K.seg(p, 0.16, 0.42)), hop2 = Math.sin(PI * K.seg(p, 0.44, 0.56));
    const land1 = K.bump(p, 0.41, 0.46), land2 = K.bump(p, 0.555, 0.6), sq = 0.28 * crouch + 0.32 * land1 + 0.18 * land2;
    const st = 0.18 * (Math.sin(PI * K.seg(p, 0.17, 0.25)) + 0.6 * Math.sin(PI * K.seg(p, 0.445, 0.49)));
    dot.position.set(0.17 * hop1 + 0.05 * hop2 + 0.012 * K.wob(p, 0.6, 1, 2), 0.25 + 0.17 * hop1 + 0.06 * hop2 - 0.02 * sq, 0.06 * hop1);
    dot.scale.set(1 + 0.6 * sq - 0.4 * st, 1 - sq + st, 1 + 0.6 * sq - 0.4 * st);
    dot.rotation.y = PI * 2 * E.io(K.seg(p, 0.18, 0.4));
    dotM.emissiveIntensity = 0.9 * land1 + 0.3 * K.bump(p, 0.62, 0.9);
    glow.material.opacity = 0.5 * K.bump(p, 0.4, 0.62) + 0.25 * K.bump(p, 0.64, 0.92);
    minis.forEach((g, i) => {
      const a = 0.58 + i * 0.1, k = K.seg(p, a, a + 0.26), out = K.seg(p, a + 0.26, a + 0.32);
      g.scale.setScalar(Math.max(0.001, 0.34 * E.back(k, 2.2) * (1 - out))); g.visible = k > 0 && out < 1;
      g.position.set(i ? -0.2 : 0.2, 0.74 + 0.24 * E.out(k), 0.02); g.rotation.z = (i ? 0.35 : -0.35) * (1 - k) + 0.1 * Math.sin(t * 3 + i);
      ghostM[i].opacity = Math.min(1, k * 3) * (1 - out);
      pops[i].position.set(g.position.x, g.position.y + 0.07, 0.03); pops[i].at((p - (a + 0.3)) * 2.8);
    });
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.12 * hop1);
  } };
} });

// 27 ─ Exclamation: crouches, pops up tall with the dot springing after it; gold rays burst, a ring spreads, chips fly and
// a warm halo flares (the aha); it shivers, settles, and a glint runs down the bar
def('exclaim', { name: 'Exclamation', group: 'idea', dur: 2.4, emotion: 'pops', fit: [0.56, 0.52, 0.08], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const mat = M.gloss(C.red, { roughness: 0.2, emissive: new T.Color(0xff5a3a), emissiveIntensity: 0 });
  const barG = K.grp('bar-holder', [K.mesh(K.lathe([0, 0.4, 0.034, 0.4, 0.05, 0.45, 0.07, 0.75, 0.072, 0.82, 0.06, 0.87, 0, 0.885], 48, 30), mat, 'bar')]);
  const dot = K.mesh(new T.SphereGeometry(0.068, 32, 24), mat, 'dot', [0, 0.25, 0]);
  const rayM = new T.MeshBasicMaterial({ name: 'ray', color: 0xf2b705, transparent: true, opacity: 0, depthWrite: false });
  const rays = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const m = K.mesh(K.box(0.12, 0.022, 0.02, 0.01), rayM, 'ray'); m.a = (i / 8) * PI * 2 + 0.2; return m; });
  const halo = soft(K, 0xffd27a, 0.9, 0); halo.position.set(0, 0.58, -0.12);
  const ring = ringN(K, 0xf2b705, { r0: 0.1, r1: 0.62, op: 0.55, at: [0, 0.58, -0.03] });
  const ch = chips(K, { n: 16, seed: 27, at: [0, 0.62, 0.04], dir: [0, 1, 0.3], v: 1, spread: 1.8, size: 0.015, life: 0.8 });
  const gl = K.sweep(0xffffff, 0.24);
  const root = K.grp('exclaim-root', [halo, barG, dot, ...rays, ring, ch, gl]);
  return { root, update(t, p) {
    const crouch = K.bump(p, 0, 0.18), pop = K.bump(p, 0.18, 0.4), popD = K.bump(p, 0.22, 0.44);
    K.sq(barG, 1 - 0.18 * crouch + 0.18 * pop + 0.06 * K.wob(p, 0.4, 0.8, 2.5)); barG.position.y = 0.08 * pop;
    dot.position.y = 0.25 + 0.1 * popD - 0.02 * crouch; K.sq(dot, 1 - 0.25 * K.bump(p, 0.42, 0.49) + 0.2 * K.bump(p, 0.24, 0.34));
    barG.rotation.z = dot.rotation.z = 0.07 * Math.sin(t * 50) * K.bump(p, 0.36, 0.56);
    const rk = K.seg(p, 0.2, 0.55); rayM.opacity = Math.sin(PI * rk);
    rays.forEach((r) => { const d = 0.36 + 0.24 * E.out(rk); r.position.set(Math.cos(r.a) * d, 0.58 + Math.sin(r.a) * d, 0); r.rotation.z = r.a; r.scale.set(Math.max(0.001, Math.sin(PI * rk)), 1, 1); });
    mat.emissiveIntensity = 0.45 * K.bump(p, 0.2, 0.5);
    halo.material.opacity = 0.75 * K.bump(p, 0.18, 0.62); halo.scale.setScalar(0.7 + 0.5 * E.out(K.seg(p, 0.18, 0.5)));
    ring.at(K.seg(p, 0.22, 0.52)); ch.at((p - 0.24) * 2.4);
    gl.at(K.seg(p, 0.7, 0.92), [0, 0.86, 0.08], [0, 0.42, 0.08]);
  } };
} });

// 28 ─ Target: the arrow arcs in and thunks into the bullseye; the centre flashes, wood and paint chips fly, a gold ring
// spreads, the board rocks back and the shaft quivers; a glint runs round the rim
def('target', { name: 'Target', group: 'idea', dur: 2.4, emotion: 'bullseye', fit: [0.62, 0.5, 0.1], yaw: -0.45, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const rs = [0.34, 0.27, 0.2, 0.13, 0.065], board = K.grp('board'), bullM = M.gloss(C.red, { roughness: 0.25, emissive: new T.Color(0xff5a3a), emissiveIntensity: 0 });
  rs.forEach((r, i) => board.add(K.mesh(new T.CylinderGeometry(r, r, 0.04 + i * 0.008, 64), i === 4 ? bullM : M.gloss(i % 2 ? C.ivory : C.red, { roughness: 0.25 }), 'ring', [0, 0, 0.004 * i], [PI / 2, 0, 0])));
  board.add(K.mesh(new T.TorusGeometry(0.34, 0.016, 12, 64), M.metal(C.gold, 0.2), 'rim'));
  const stand = K.grp('stand', [K.mesh(K.box(0.04, 0.6, 0.04, 0.01), M.gloss(0x6e3c1f), 'leg', [-0.16, 0.28, -0.12], [0.25, 0, 0.18]), K.mesh(K.box(0.04, 0.6, 0.04, 0.01), M.gloss(0x6e3c1f), 'leg', [0.16, 0.28, -0.12], [0.25, 0, -0.18])]);
  const holder = K.grp('target', [board], [0, 0.52, 0]);
  const fin = K.path('M 0 0 L 0.07 -0.02 L 0.07 0.06 Z');
  const arrow = K.grp('arrow', [K.mesh(new T.CylinderGeometry(0.009, 0.009, 0.42, 12), M.gloss(0x9a5a32), 'shaft', [0, 0, -0.02], [PI / 2, 0, 0]), K.mesh(new T.ConeGeometry(0.02, 0.06, 16), M.metal(C.steel, 0.15), 'tip', [0, 0, 0.22], [PI / 2, 0, 0])]);
  [0, 1, 2].forEach((i) => { arrow.add(K.mesh(K.ext(fin, 0.006, 0.001), M.gloss(C.red), 'fletching', [0, 0, -0.2], [0, PI / 2, (i * 2 * PI) / 3])); });
  const ring = ringN(K, 0xf2b705, { r0: 0.05, r1: 0.5, op: 0.6, at: [0, 0.52, 0.07] });
  const ch = K.bits({ n: 14, seed: 81, geo: new T.BoxGeometry(1, 0.5, 0.3), mat: [M.gloss(0xe6b77d, { roughness: 0.5 }), M.gloss(C.red, { roughness: 0.3 })], v: 0.8, spread: 1.2, g: -2.6, size: 0.014, life: 0.7, spin: 12, at: [0, 0.52, 0.07], dir: [0.3, 0.6, 1] });
  const gl = K.sweep(0xffffff, 0.3);
  const root = K.grp('target-root', [holder, stand, arrow, ring, ch, gl]);
  const A = new T.Vector3(0.55, 0.7, 0.75), B = new T.Vector3(0, 0.52, 0.2), hit = new T.Vector3(0, 0.52, 0), q = new T.Vector3();
  return { root, update(t, p) {
    const f = E.in2(K.seg(p, 0.06, 0.32)), H = 0.32;
    q.copy(A).lerp(B, f); q.y += 0.18 * Math.sin(PI * f);
    if (p < H) { arrow.position.copy(q); const nx = A.clone().lerp(B, Math.min(1, f + 0.05)); nx.y += 0.18 * Math.sin(PI * Math.min(1, f + 0.05)); arrow.lookAt(f < 0.99 ? nx : hit); }
    else { arrow.position.copy(B); arrow.lookAt(hit); const qv = K.wob(p, H, 0.7, 5) * 0.12; arrow.rotateX(qv); arrow.rotateY(qv * 0.5); }
    holder.rotation.x = -0.12 * K.wob(p, H, 0.75, 2.5); holder.position.z = -0.02 * K.bump(p, H, H + 0.06);
    bullM.emissiveIntensity = 0.9 * K.bump(p, H - 0.01, H + 0.3); ring.at(K.seg(p, H, H + 0.3)); ch.at((p - H) * 2.4);
    gl.at(K.seg(p, 0.7, 0.92), [-0.3, 0.7, 0.04], [0.3, 0.34, 0.04]);
  } };
} });

// 29 ─ Rocket: on its pad it rumbles and ignites; smoke billows, embers fly and a ring blasts across the pad as it lifts
// off out of frame; it comes back down on its flame, lands with a squash and a second ring, and the nose twinkles
def('rocket', { name: 'Rocket', group: 'idea', dur: 3.2, emotion: 'launches', fit: [0.62, 0.48, 0.1], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const white = M.gloss(C.ivory, { roughness: 0.22 }), red = M.gloss(C.red, { roughness: 0.22 });
  const body = K.mesh(K.lathe([0, 0.18, 0.1, 0.18, 0.125, 0.24, 0.135, 0.38, 0.13, 0.52, 0.115, 0.6, 0, 0.61], 56, 40), white, 'body');
  const nose = K.mesh(K.lathe([0, 0.59, 0.116, 0.59, 0.104, 0.67, 0.07, 0.76, 0.03, 0.82, 0, 0.84], 56, 40), red, 'nose');
  const win = K.grp('window', [K.mesh(new T.TorusGeometry(0.045, 0.012, 12, 40), M.metal(C.chrome, 0.12), 'porthole'), K.mesh(new T.SphereGeometry(0.042, 32, 16), M.gloss(0x2a6fd6, { roughness: 0.05 }), 'glass', null, null, [1, 1, 0.35])], [0, 0.47, 0.128]);
  const finS = K.path('M 0 0 L 0.13 -0.07 L 0.13 0.03 Q 0.07 0.1 0 0.17 Z');
  const fins = [0, 1, 2].map((i) => { const g = K.grp('fin', [K.mesh(K.ext(finS, 0.022, 0.006), red, 'fin', [0.18, 0.0, 0])], [0, 0.22, 0]); g.rotation.y = (i * 2 * PI) / 3 + PI / 2; return g; });
  const nozzle = K.mesh(K.lathe([0.05, 0.19, 0.072, 0.13, 0.08, 0.1, 0.07, 0.1], 40), M.metal(0x5d636d, 0.3), 'nozzle');
  const flame = K.flame({ down: true, long: 2.2, outer: 0xff7a2a, core: 0xfff6d0 }); flame.position.set(0, 0.1, 0);
  const lamp = K.light(0xffa040, 0, 2.5, [0, 0.05, 0.2]);
  const ship = K.grp('rocket', [body, nose, win, ...fins, nozzle, flame, lamp]);
  const pad = K.grp('launch-pad', [K.mesh(K.lathe([0, 0, 0.27, 0, 0.28, 0.012, 0.26, 0.03, 0, 0.032], 64), M.gloss(0x2a2f36, { roughness: 0.3 }), 'pad'), K.mesh(new T.RingGeometry(0.2, 0.235, 64).rotateX(-PI / 2), M.gloss(0xf2b705, { roughness: 0.25 }), 'pad-stripe', [0, 0.0335, 0])]);
  const smoke = K.puff({ n: 12, seed: 91, c: 0xb9b2aa, size: 0.32, up: 0.15, w: 1.4, life: 1.6, op: 0.55, delay: 0.5, at: [0, 0.04, 0] });
  const smoke2 = K.puff({ n: 8, seed: 92, c: 0xb9b2aa, size: 0.26, up: 0.1, w: 1, life: 1.1, op: 0.45, delay: 0.2, at: [0, 0.04, 0] });
  const embers = K.bits({ n: 14, seed: 19, geo: new T.OctahedronGeometry(1, 0), mat: [M.gloss(0xff9a2a, { emissive: new T.Color(0xff7a1a), emissiveIntensity: 0.9 }), M.gloss(0xffd24a, { emissive: new T.Color(0xffb800), emissiveIntensity: 0.9 })], v: 0.9, spread: 1.5, g: -2.4, size: 0.012, life: 0.7, spin: 10, at: [0, 0.06, 0], dir: [0, 0.4, 1], floor: 0.035 });
  const r1 = ringN(K, 0xc9c1b4, { r0: 0.12, r1: 0.6, op: 0.55, flat: true, at: [0, 0.036, 0] }), r2 = ringN(K, 0xc9c1b4, { r0: 0.12, r1: 0.5, op: 0.45, flat: true, at: [0, 0.036, 0] });
  const tw = K.star(0xffffff, 0.16, 0);
  const root = K.grp('rocket-root', [pad, ship, smoke, smoke2, embers, r1, r2, tw]);
  return { root, update(t, p, v) {
    const D = 3.2, rum = K.seg(p, 0.02, 0.24), up = K.seg(p, 0.24, 0.56), down = K.seg(p, 0.72, 0.94), Y0 = -0.067;
    let y = 0, L = 0, flare = 0;
    if (p < 0.24) L = 0.5 * E.out(rum); else if (p < 0.56) { y = 1.5 * E.in(up); L = 1; flare = 1 - up; } else if (p < 0.72) { y = 1.5; L = 0; } else if (p < 0.94) { y = 1.5 * (1 - E.out(down)); L = 0.8 * (1 - down) + 0.1; }
    ship.position.set(0.006 * Math.sin(t * 70) * (p < 0.3 ? rum : 0), Y0 + y, 0);
    K.sq(ship, 1 + 0.06 * K.bump(p, 0.24, 0.4) - 0.08 * K.bump(p, 0.94, 1));
    flame.set(L, t, 1.4, flare); lamp.intensity = 2.5 * L;
    smoke.at((p - 0.1) * D); smoke2.at((p - 0.8) * D); embers.at((p - 0.24) * D); r1.at(K.seg(p, 0.24, 0.5)); r2.at(K.seg(p, 0.93, 1));
    tw.position.set(0, ship.position.y + 0.85, 0.03); tw.material.opacity = 0.9 * K.bump(p, 0.95, 1); tw.material.rotation = t;
    if (v.shadow) { const k = Math.max(0, 1 - y * 1.4); v.shadow.scale.setScalar(0.4 + 0.6 * k); v.shadow.material.opacity = 0.5 * k; }
  } };
} });

// 30 ─ Stopwatch: the crown clicks, the hand sweeps a full lap painting the elapsed time red, then it rings: it shakes,
// amber sound arcs pulse, a ring spreads and the elapsed wedge flashes and clears; a glint crosses the crystal
def('stopwatch', { name: 'Stopwatch', group: 'idea', dur: 2.6, emotion: 'runs, rings', fit: [0.6, 0.52, 0.08], yaw: -0.25, sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const dial = K.canvasTex(512, 512, (g) => {
    g.fillStyle = '#fbf8f1'; g.beginPath(); g.arc(256, 256, 256, 0, PI * 2); g.fill();
    for (let i = 0; i < 60; i++) { const a = (i / 60) * PI * 2, big = i % 5 === 0; g.strokeStyle = big ? '#1d1a17' : '#8f877c'; g.lineWidth = big ? 8 : 3; g.beginPath(); g.moveTo(256 + Math.sin(a) * 236, 256 - Math.cos(a) * 236); g.lineTo(256 + Math.sin(a) * (big ? 196 : 214), 256 - Math.cos(a) * (big ? 196 : 214)); g.stroke(); }
    g.fillStyle = '#1d1a17'; g.font = '700 54px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; [['60', 0], ['15', 1], ['30', 2], ['45', 3]].forEach(([s, i]) => { const a = (i * PI) / 2; g.fillText(s, 256 + Math.sin(a) * 150, 256 - Math.cos(a) * 150); });
  });
  const chrome = M.metal(C.chrome, 0.12);
  const face = K.decal(dial, 0.54, 0.54, 'dial'); face.position.z = 0.047;
  const wedgeM = new T.MeshBasicMaterial({ name: 'elapsed', color: 0xd93a2b, transparent: true, opacity: 0.2, depthWrite: false }), WS = 120;
  const wedge = K.mesh(new T.CircleGeometry(0.235, WS), wedgeM, 'elapsed', [0, 0, 0.0485], [0, 0, -PI / 2], [-1, 1, 1]);
  const watch = K.grp('stopwatch', [K.mesh(new T.CylinderGeometry(0.3, 0.3, 0.09, 64), chrome, 'case', null, [PI / 2, 0, 0]), K.mesh(new T.TorusGeometry(0.3, 0.03, 16, 72), chrome, 'bezel', [0, 0, 0.03]), face, wedge, K.mesh(new T.SphereGeometry(0.29, 48, 24), M.glass(0xffffff, { opacity: 0.12 }), 'crystal', [0, 0, 0.03], null, [1, 1, 0.14])]);
  const hand = K.grp('hand', [K.mesh(K.box(0.014, 0.25, 0.008, 0.004), M.gloss(C.red), 'needle', [0, 0.1, 0]), K.mesh(new T.CylinderGeometry(0.02, 0.02, 0.02, 24), M.gloss(C.red), 'hub', null, [PI / 2, 0, 0])], [0, 0, 0.06]);
  const crown = K.grp('crown', [K.mesh(new T.CylinderGeometry(0.035, 0.035, 0.06, 24), chrome, 'stem', [0, 0.03, 0]), K.mesh(new T.TorusGeometry(0.05, 0.012, 12, 32), chrome, 'loop', [0, 0.1, 0])], [0, 0.31, 0]);
  const btn = K.mesh(new T.CylinderGeometry(0.022, 0.022, 0.05, 16), chrome, 'button', [0.2, 0.24, 0], [0, 0, -0.75]);
  watch.add(hand, crown, btn); watch.position.y = 0.48;
  const waveM = new T.MeshBasicMaterial({ name: 'sound', color: 0xf2a33a, transparent: true, opacity: 0, depthWrite: false });
  const waves = []; [1, -1].forEach((s) => [0.4, 0.5].forEach((r, i) => { const m = K.mesh(new T.TorusGeometry(r, 0.012, 8, 40, 0.9), waveM.clone(), 'ring-wave', [0, 0.52, 0], [0, 0, s > 0 ? -0.45 : PI - 0.45]); m.i = i; waves.push(m); }));
  const ring = ringN(K, 0xd93a2b, { r0: 0.32, r1: 0.62, op: 0.45, at: [0, 0.48, -0.02] }), glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('stopwatch-root', [watch, ...waves, ring, glint]);
  return { root, update(t, p) {
    crown.position.y = 0.31 - 0.025 * K.bump(p, 0.02, 0.1);
    const sweep = E.io(K.seg(p, 0.1, 0.58)); hand.rotation.z = -PI * 2 * sweep;
    wedge.geometry.setDrawRange(0, 3 * Math.floor(WS * Math.min(1, sweep))); wedge.visible = sweep > 0.004 && p < 0.9;
    const rg = K.bump(p, 0.58, 0.84);
    wedgeM.opacity = 0.2 + 0.25 * rg * (0.5 + 0.5 * Math.sin(t * 20)) - 0.2 * K.seg(p, 0.8, 0.9);
    watch.rotation.z = 0.09 * Math.sin(t * 60) * rg; watch.position.y = 0.48 + 0.02 * rg;
    waves.forEach((w) => { w.material.opacity = 0.9 * Math.max(0, Math.sin(t * 14 - w.i * 1.2)) * rg; });
    ring.at(K.seg(p, 0.58, 0.8));
    glint.at(K.seg(p, 0.84, 1), [-0.2, 0.7, 0.15], [0.2, 0.3, 0.15]);
  } };
} });

// 31 ─ Mountains: the flag zips away and the sun sets; a gold trail climbs the front face switchback by switchback, the
// flag drops onto the summit (dust, a gold ring, snow sparkle), the cloth unfurls and waves and the sun rises again
def('mountain', { name: 'Mountains', group: 'idea', dur: 2.8, emotion: 'flag planted', fit: [0.62, 0.42, 0.14], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const rock = M.gloss(0x3b4d72, { roughness: 0.38, flatShading: true }), rock2 = M.gloss(0x2d3b59, { roughness: 0.4, flatShading: true }), snow = M.gloss(0xf6f4ef, { roughness: 0.3, flatShading: true });
  const peak = (r, h, x, z, m) => K.grp('peak', [K.mesh(new T.ConeGeometry(r, h, 6), m, 'rock', [0, h / 2, 0]), K.mesh(new T.ConeGeometry(r * 0.36, h * 0.36, 6), snow, 'snow', [0, h * 0.82 + 0.002, 0])], [x, 0, z]);
  const p1 = peak(0.3, 0.66, 0, 0, rock), p2 = peak(0.22, 0.44, -0.27, -0.05, rock2), p3 = peak(0.2, 0.38, 0.28, 0.04, rock2);
  const tp = []; for (let i = 0; i <= 12; i++) { const y = 0.04 + 0.5 * (i / 12), r = 0.3 * (1 - y / 0.66) + 0.014, ph = 0.6 * Math.sin(i * 1.35) * (1 - i / 14); tp.push([r * Math.sin(ph), y, r * Math.cos(ph)]); }
  const trail = tubeR(K, crv(K, tp), 0.0065, M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.35 }), 140, 8, 'trail');
  const clothG = new T.PlaneGeometry(0.17, 0.1, 14, 4); clothG.translate(0.085, 0, 0); const base = clothG.attributes.position.array.slice();
  const cloth = K.mesh(clothG, M.gloss(C.red, { side: T.DoubleSide, roughness: 0.4 }), 'flag', [0.008, 0.18, 0]);
  const flag = K.grp('flag', [K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.26, 12), M.metal(C.chrome, 0.15), 'pole', [0, 0.13, 0]), K.mesh(new T.SphereGeometry(0.014, 12, 8), M.metal(C.gold, 0.15), 'finial', [0, 0.265, 0]), cloth]);
  const sunHalo = soft(K, 0xffc46b, 0.55, 0.7);
  const sun = K.grp('sun', [sunHalo, K.mesh(new T.SphereGeometry(0.1, 32, 16), M.emit(0xffc84a, 2.2, 0xffc84a), 'sun')]);
  const dust = K.puff({ n: 6, seed: 7, c: 0xd8d2ca, size: 0.1, up: 0.12, w: 0.35, life: 0.8, op: 0.5 });
  const sumY = 0.66, ring = ringN(K, 0xf2b705, { r0: 0.03, r1: 0.26, op: 0.6, flat: true, at: [0, sumY - 0.04, 0] });
  const ch = chips(K, { n: 12, seed: 31, at: [0, sumY - 0.02, 0.02], v: 0.6, spread: 1.6, size: 0.012, life: 0.7, mat: [M.gloss(0xffffff, { roughness: 0.1, emissive: new T.Color(0xffffff), emissiveIntensity: 0.4 }), M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 })] });
  const root = K.grp('mountains', [sun, p1, p2, p3, trail, flag, dust, ring, ch]);
  return { root, update(t, p) {
    const I = 0.3, zip = E.in(K.seg(p, 0, 0.05)), drop = E.in(K.seg(p, 0.08, I));
    flag.position.set(0, sumY - 0.02 + (p < 0.06 ? 0.8 * zip : 0.8 * (1 - drop)) - 0.03 * K.bump(p, I, I + 0.05), 0); flag.visible = p < 0.05 || p > 0.08;
    const un = p < 0.06 ? 1 - E.in(K.seg(p, 0, 0.05)) : E.back(K.seg(p, 0.34, 0.52), 1.4), P = clothG.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = base[i * 3], y = base[i * 3 + 1]; P.setXYZ(i, x * Math.max(0.05, un), y, Math.sin(x * 38 - t * 8) * 0.014 * (x / 0.17) * un); }
    P.needsUpdate = true; clothG.computeVertexNormals();
    trail.setRange(0, p < 0.05 ? 1 - E.in(K.seg(p, 0, 0.04)) : E.io(K.seg(p, 0.05, I - 0.02)));
    dust.position.set(0, sumY - 0.03, 0); dust.at((p - I) * 2.8); ring.at(K.seg(p, I, I + 0.25)); ch.at((p - I) * 2.8);
    const s = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : E.out(K.seg(p, 0.42, 0.9)); sun.position.set(0.3, 0.2 + 0.55 * s, -0.4); sun.scale.setScalar(Math.max(0.001, s));
  } };
} });
// 32 ─ Scales: both weights lift away; a red weight drops on the left (thud, puff) and the beam tips with the pans swinging
// on their strings; a blue weight drops on the right (thud) and the beam swings back; the pointer finds the centre, the
// finial dings with a gold ring and a glint
def('scales', { name: 'Scales', group: 'idea', dur: 3, emotion: 'tips, balances', fit: [0.62, 0.48, 0.1], yaw: -0.1, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(C.gold, 0.15), dark = M.gloss(0x1d1a17, { roughness: 0.25 });
  const base = K.grp('stand', [K.mesh(K.lathe([0, 0, 0.17, 0, 0.18, 0.02, 0.1, 0.05, 0.05, 0.08, 0, 0.08], 56), dark, 'base'), K.mesh(new T.CylinderGeometry(0.018, 0.022, 0.62, 20), gold, 'post', [0, 0.38, 0]), K.mesh(new T.SphereGeometry(0.03, 20, 12), gold, 'finial', [0, 0.73, 0])]);
  const gauge = K.mesh(new T.RingGeometry(0.075, 0.09, 48, 1, PI * 0.25, PI * 0.5), M.gloss(0xfbf8f1, { roughness: 0.3, side: T.DoubleSide }), 'gauge', [0, 0.68, 0.022]);
  const pointer = K.mesh(K.box(0.01, 0.1, 0.006, 0.003).translate(0, 0.05, 0), M.gloss(C.red, { roughness: 0.2 }), 'pointer', [0, 0, 0.028]);
  const beam = K.grp('beam', [K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.7, 16), gold, 'beam-bar', null, [0, 0, PI / 2]), pointer], [0, 0.68, 0]);
  const dish = K.lathe([0, 0, 0.12, 0.0, 0.14, 0.03, 0.135, 0.035, 0.11, 0.012, 0, 0.01], 48);
  const hanger = () => K.grp('pan', [K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.3, 8), gold, 'string', [0, -0.15, 0]), K.mesh(dish, gold, 'dish', [0, -0.31, 0])]);
  const hL = hanger(), hR = hanger();
  const wL = K.mesh(K.box(0.09, 0.09, 0.09, 0.015), M.gloss(C.red), 'weight'), wR = K.mesh(K.box(0.09, 0.09, 0.09, 0.015), M.gloss(C.blue), 'weight');
  const pL = K.puff({ n: 5, seed: 3, c: 0xd8cfc0, size: 0.07, up: 0.06, w: 0.25, life: 0.5, op: 0.45 }), pR = K.puff({ n: 5, seed: 4, c: 0xd8cfc0, size: 0.07, up: 0.06, w: 0.25, life: 0.5, op: 0.45 });
  const ding = ringN(K, 0xf2b705, { r0: 0.04, r1: 0.3, op: 0.6, at: [0, 0.73, 0.03] }), gl = K.sweep(0xffffff, 0.24);
  const root = K.grp('scales', [base, gauge, beam, hL, hR, wL, wR, pL, pR, ding, gl]);
  const th = (p) => 0.26 * E.back(K.seg(p, 0.2, 0.38), 1.8) * (1 - E.back(K.seg(p, 0.62, 0.8), 1.8)) + 0.05 * K.wob(p, 0.8, 1, 2.5);
  return { root, update(t, p) {
    const lift = E.in(K.seg(p, 0, 0.06)), d1 = E.in(K.seg(p, 0.08, 0.2)), d2 = E.in(K.seg(p, 0.5, 0.62)), a = th(p);
    beam.rotation.z = a; gauge.rotation.z = 0;
    const end = (s) => [s * 0.33 * Math.cos(a), 0.68 + s * 0.33 * Math.sin(a)], [lx, ly] = end(-1), [rx, ry] = end(1);
    const sw = 2.2 * (th(Math.max(0, p - 0.03)) - a); hL.position.set(lx, ly, 0); hR.position.set(rx, ry, 0); hL.rotation.z = hR.rotation.z = sw - a * 0.0;
    const panY = (y, rz) => y - 0.31 * Math.cos(rz);
    const wy = (y, rz, x) => [x + 0.31 * Math.sin(rz), panY(y, rz) + 0.055];
    const [lwx, lwy] = wy(ly, sw, lx), [rwx, rwy] = wy(ry, sw, rx);
    const offL = p < 0.07 ? 0.6 * lift : 0.6 * (1 - d1), offR = p < 0.07 ? 0.6 * lift : 0.6 * (1 - d2);
    wL.position.set(lwx, lwy + offL, 0); wR.position.set(rwx, rwy + offR, 0); wL.visible = p < 0.06 || p > 0.08; wR.visible = p < 0.06 || p > 0.5;
    const sqL = K.bump(p, 0.2, 0.26), sqR = K.bump(p, 0.62, 0.68); wL.scale.set(1 + 0.15 * sqL, 1 - 0.2 * sqL, 1 + 0.15 * sqL); wR.scale.set(1 + 0.15 * sqR, 1 - 0.2 * sqR, 1 + 0.15 * sqR);
    pL.position.set(lwx, lwy - 0.04, 0); pL.at((p - 0.2) * 3); pR.position.set(rwx, rwy - 0.04, 0); pR.at((p - 0.62) * 3);
    ding.at(K.seg(p, 0.84, 1)); gl.at(K.seg(p, 0.86, 1), [-0.34, 0.69, 0.03], [0.34, 0.69, 0.03]);
  } };
} });

// 33 ─ Shield: braces, a red ball smashes into it; a white flash, a blue ripple ring and gold chips burst from the impact,
// the star emblem lights up, the shield recoils and rocks, the ball bounces away, and a glint runs across the face
def('shield', { name: 'Shield', group: 'idea', dur: 2.6, emotion: 'blocks', fit: [0.6, 0.5, 0.08], yaw: -0.35, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const d = 'M -0.3 0.36 L 0.3 0.36 L 0.3 0.05 Q 0.28 -0.25 0 -0.4 Q -0.28 -0.25 -0.3 0.05 Z';
  const starS = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.05 : 0.12, a = PI / 2 + (i * PI) / 5; if (i) starS.lineTo(r * Math.cos(a), r * Math.sin(a)); else starS.moveTo(r * Math.cos(a), r * Math.sin(a)); }
  const faceM = M.gloss(C.blue, { roughness: 0.22, emissive: new T.Color(0x4a8cff), emissiveIntensity: 0 }), starM = M.metal(C.gold, 0.15, { emissive: new T.Color(0xffb800), emissiveIntensity: 0 });
  const shield = K.grp('shield', [K.mesh(K.ext(K.path(d), 0.07, 0.03), faceM, 'face'), K.mesh(K.ext(K.path(d, 1.09), 0.05, 0.02), M.metal(C.gold, 0.15), 'rim', [0, -0.005, -0.02]), K.mesh(K.ext(starS, 0.03, 0.008), starM, 'emblem', [0, 0.03, 0.045])], [0, 0.48, 0]);
  const ball = K.mesh(new T.SphereGeometry(0.055, 32, 24), M.gloss(C.red), 'projectile');
  const flash = soft(K, 0xfff1c8, 0.6, 0), ring = ringN(K, 0x4a8cff, { r0: 0.05, r1: 0.5, op: 0.6 });
  const ch = chips(K, { n: 16, seed: 33, v: 1.1, spread: 1.4, dir: [-1, 0.6, 0.8], size: 0.014, life: 0.6 });
  const glint = K.sweep(0xffffff, 0.4);
  const root = K.grp('shield-root', [shield, ball, flash, ring, ch, glint]);
  const H = 0.3, hp = new T.Vector3(-0.04, 0.56, 0.08);
  return { root, update(t, p) {
    const f = E.in2(K.seg(p, 0.06, H)), b = K.seg(p, H, 0.75);
    if (p < H) ball.position.set(K.lerp(-0.8, hp.x, f), K.lerp(0.62, hp.y, f), K.lerp(0.7, hp.z, f));
    else ball.position.set(hp.x - 0.7 * b, hp.y + 0.5 * b - 1.2 * b * b, hp.z + 0.4 * b);
    ball.visible = p > 0.06 && b < 1; K.sq(ball, 1 - 0.3 * K.bump(p, H - 0.01, H + 0.04));
    shield.position.set(0, 0.48, -0.06 * K.bump(p, H, H + 0.1) + 0.02 * K.bump(p, 0.18, H)); shield.rotation.x = -0.12 * K.wob(p, H, 0.7, 2);
    const k = K.seg(p, H, H + 0.16); flash.position.copy(hp); flash.material.opacity = k > 0 && k < 1 ? 0.95 * (1 - k) : 0; flash.scale.setScalar(0.25 + 0.5 * k);
    ring.position.copy(hp); ring.at(K.seg(p, H, H + 0.3)); ch.position.copy(hp); ch.at((p - H) * 2.6);
    faceM.emissiveIntensity = 0.35 * K.bump(p, H, H + 0.25); starM.emissiveIntensity = 0.9 * K.bump(p, H + 0.02, 0.7);
    glint.at(K.seg(p, 0.68, 0.92), [-0.28, 0.82, 0.1], [0.28, 0.2, 0.1]);
  } };
} });

// 34 ─ Padlock: a gold key flies to the keyhole, slides in and turns; the lock rattles, the shackle pops up with gold chips
// and a warm glow from the keyhole, and swings open. Then it swings back, drops shut with a click, and the key turns back
// and slides out
def('lock', { name: 'Padlock', group: 'idea', dur: 3, emotion: 'snaps open', fit: [0.56, 0.42, 0.1], yaw: -0.4, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const goldB = M.gloss(0xd9a43a, { metalness: 0.45, roughness: 0.26, clearcoat: 1 }), keyM = M.gloss(0xe8b65a, { metalness: 0.5, roughness: 0.22, clearcoat: 1 });
  const body = K.grp('lock-body', [K.mesh(K.box(0.36, 0.3, 0.15, 0.045), goldB, 'body'), K.mesh(K.ext(K.path('M -0.02 0.03 Q -0.02 0.055 0 0.055 Q 0.02 0.055 0.02 0.03 L 0.012 -0.04 L -0.012 -0.04 Z'), 0.01, 0.002), M.basic(0x120c06), 'keyhole', [0, -0.01, 0.076])], [0, 0.2, 0]);
  const pts = [[0, 0.33, 0], [0, 0.47, 0], [0.03, 0.57, 0], [0.11, 0.61, 0], [0.19, 0.57, 0], [0.22, 0.47, 0], [0.22, 0.33, 0]];
  const shackle = K.grp('shackle', [K.mesh(K.tube(pts, 0.026, 80, 16), M.metal(C.chrome, 0.1), 'shackle')], [-0.11, 0, 0]);
  const key = K.grp('key', [K.mesh(new T.TorusGeometry(0.03, 0.011, 12, 32), keyM, 'key-bow', [0, 0, 0.13]), K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.12, 12).rotateX(PI / 2), keyM, 'key-shaft', [0, 0, 0.06]), K.mesh(K.box(0.006, 0.026, 0.018, 0.002), keyM, 'key-bit', [0, -0.016, 0.02]), K.mesh(K.box(0.006, 0.018, 0.012, 0.002), keyM, 'key-bit', [0, -0.012, 0.042])]);
  const kh = new T.Vector3(0, 0.198, 0.075), kStart = new T.Vector3(0.3, 0.42, 0.55);
  const ch = chips(K, { n: 16, seed: 44, at: [0.11, 0.37, 0.02], v: 0.9, spread: 1.4, size: 0.013, life: 0.6 }), click = chips(K, { n: 8, seed: 45, at: [0.11, 0.36, 0.02], v: 0.5, spread: 1.6, size: 0.01, life: 0.4 });
  const glow = soft(K, 0xffc46b, 0.5, 0); glow.position.set(0, 0.19, 0.11);
  const root = K.grp('padlock', [body, shackle, key, ch, click, glow]);
  return { root, update(t, p) {
    const fly = E.out(K.seg(p, 0.04, 0.18)), turn = E.back(K.seg(p, 0.2, 0.3), 2) * (1 - E.io(K.seg(p, 0.92, 0.96))), out = E.in(K.seg(p, 0.96, 1));
    key.position.lerpVectors(kStart, kh, fly); key.position.z += 0.06 * out; key.visible = p > 0.04 && p < 0.999;
    key.rotation.set(0, (1 - fly) * 0.9, (1 - fly) * 1.4 + (PI / 2) * turn); key.scale.setScalar(Math.max(0.001, (p < 0.08 ? K.seg(p, 0.04, 0.08) : 1) * (1 - out)));
    const rat = K.bump(p, 0.2, 0.32); body.rotation.z = 0.06 * Math.sin(t * 45) * rat; shackle.rotation.z = body.rotation.z; key.rotation.x = 0;
    const up = E.back(K.seg(p, 0.32, 0.42), 2.5) * (1 - E.in(K.seg(p, 0.84, 0.9))), sw = E.back(K.seg(p, 0.44, 0.62), 1.4) * (1 - E.io(K.seg(p, 0.74, 0.84)));
    shackle.position.y = 0.075 * up; shackle.rotation.y = -1.7 * sw;
    const shut = K.bump(p, 0.89, 0.94); body.position.y = 0.2 - 0.02 * K.bump(p, 0.32, 0.4) - 0.015 * shut; body.scale.set(1 + 0.03 * shut, 1 - 0.04 * shut, 1);
    ch.at((p - 0.33) * 3); click.at((p - 0.89) * 3);
    glow.material.opacity = 0.75 * K.bump(p, 0.26, 0.6);
  } };
} });

// 35 ─ Gem: rests on a velvet cushion; it floats up, spins fast as its facets flash star glints, bursts with sparkles and
// a mint ring, then settles back onto the velvet and turns slowly
def('gem', { name: 'Gem', group: 'idea', dur: 2.6, emotion: 'sparkles', fit: [0.52, 0.42, 0.18], spin: 0.5, build(K) {
  const { T, M, C, E } = K;
  const mat = M.gloss(0x19c39a, { roughness: 0.04, metalness: 0.15, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.6, flatShading: true, envMapIntensity: 2.2, emissive: new T.Color(0x0c6b52), emissiveIntensity: 0.18 });
  const g = K.grp('gem', [K.mesh(new T.CylinderGeometry(0.2, 0.32, 0.12, 8, 1), mat, 'crown', [0, 0.53, 0]), K.mesh(new T.ConeGeometry(0.32, 0.38, 8, 1), mat, 'pavilion', [0, 0.28, 0], [PI, 0, 0])]);
  const velvet = M.gloss(0x8a1f3f, { roughness: 0.65, clearcoat: 0.1, sheen: 1, sheenColor: new T.Color(0xff9fc0), sheenRoughness: 0.4 }), tas = M.metal(C.gold, 0.2);
  const cushion = K.grp('cushion', [K.mesh(K.box(0.5, 0.09, 0.5, 0.045), velvet, 'cushion', [0, 0.045, 0]), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => K.mesh(new T.SphereGeometry(0.022, 16, 12), tas, 'tassel', [x * 0.24, 0.05, z * 0.24]))]);
  const stars = [0, 1, 2, 3, 4].map(() => K.star(0xffffff, 0.2, 0)), pos = [[0.12, 0.59, 0.18], [-0.2, 0.5, 0.12], [0.24, 0.42, 0.06], [-0.08, 0.32, 0.2], [0.02, 0.61, 0.1]];
  const burst = chips(K, { n: 18, seed: 55, at: [0, 0.48, 0.05], v: 1, spread: 2, g: -0.8, size: 0.014, life: 0.8, mat: [M.gloss(0xb6fff0, { roughness: 0.05, emissive: new T.Color(0x3fe0b8), emissiveIntensity: 0.5 }), M.gloss(0xffffff, { roughness: 0.05, emissive: new T.Color(0xffffff), emissiveIntensity: 0.4 })] });
  const halo = soft(K, 0x3fe0b8, 0.9, 0); halo.position.set(0, 0.45, -0.12);
  const ring = ringN(K, 0x19c39a, { r0: 0.15, r1: 0.6, op: 0.5, at: [0, 0.45, 0] });
  const root = K.grp('gem-root', [cushion, halo, g, ...stars, burst, ring]);
  return { root, update(t, p, v) {
    const lift = E.out(K.seg(p, 0, 0.2)) * (1 - E.io(K.seg(p, 0.78, 0.94))), land = K.bump(p, 0.93, 0.99);
    g.position.y = 0.12 * lift + 0.008 * Math.sin(t * 2) * lift; g.rotation.y = PI * 3 * E.io(K.seg(p, 0.12, 0.62));
    cushion.scale.set(1 + 0.03 * land, 1 - 0.08 * land, 1 + 0.03 * land);
    stars.forEach((s, i) => { const k = K.seg(p, 0.3 + i * 0.08, 0.45 + i * 0.08); s.position.set(pos[i][0], pos[i][1] + g.position.y, pos[i][2]); s.material.opacity = Math.sin(PI * k); s.material.rotation = t + i; s.scale.setScalar(0.12 + 0.18 * Math.sin(PI * k)); });
    burst.at((p - 0.55) * 2.6); ring.position.y = 0.45 + g.position.y; ring.rotation.y = -v.pivot.rotation.y; ring.at(K.seg(p, 0.55, 0.8));
    halo.material.opacity = 0.2 + 0.55 * K.bump(p, 0.4, 0.9);
  } };
} });

// 36 ─ Magnet: hums, blue field lines pulse brighter and brighter, and the scattered bits leap up and snap onto the poles
// one after another (each catch jolts the magnet); the last catch flashes a ring and chips
def('magnet', { name: 'Magnet', group: 'idea', dur: 2.6, emotion: 'pulls', fit: [0.6, 0.45, 0.16], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const pts = [[-0.14, 0.36, 0], [-0.14, 0.6, 0], [-0.1, 0.74, 0], [0, 0.78, 0], [0.1, 0.74, 0], [0.14, 0.6, 0], [0.14, 0.36, 0]];
  const chrome = M.metal(C.chrome, 0.1);
  const mag = K.grp('magnet', [K.mesh(K.tube(pts, 0.06, 80, 24), M.gloss(C.red, { roughness: 0.2 }), 'horseshoe'), K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.09, 32), chrome, 'pole', [-0.14, 0.32, 0]), K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.09, 32), chrome, 'pole', [0.14, 0.32, 0])]);
  const field = [0.1, 0.17, 0.24].map((r) => K.mesh(new T.TorusGeometry(r, 0.006, 8, 48, PI), new T.MeshBasicMaterial({ name: 'field', color: 0x3f86e0, transparent: true, opacity: 0, depthWrite: false }), 'field', [0, 0.27, 0], [0, 0, PI]));
  const R = K.rng(9), bits = [0, 1, 2, 3, 4, 5].map((i) => { const m = K.mesh(i % 2 ? new T.SphereGeometry(0.026, 20, 12) : new T.BoxGeometry(0.04, 0.04, 0.04), M.metal(C.steel, 0.2), 'bit'); m.from = [(R() - 0.5) * 0.7, 0.03, (R() - 0.5) * 0.35]; m.to = [(i < 3 ? -0.14 : 0.14) + (R() - 0.5) * 0.06, 0.24 - (i % 3) * 0.035, (R() - 0.5) * 0.05]; return m; });
  const ring = ringN(K, 0x3f86e0, { r0: 0.08, r1: 0.42, op: 0.55, at: [0, 0.27, 0.04] }), ch = chips(K, { n: 12, seed: 66, at: [0, 0.26, 0.05], v: 0.6, spread: 2, g: -0.6, size: 0.012, life: 0.5 });
  const root = K.grp('magnet-root', [mag, ...field, ...bits, ring, ch]);
  const CATCH = bits.map((_, i) => 0.34 + i * 0.06);
  return { root, update(t, p) {
    const hum = K.bump(p, 0.02, 0.9), pull = K.seg(p, 0.1, 0.66);
    const jolt = CATCH.reduce((s, c) => s + K.bump(p, c - 0.005, c + 0.04), 0); mag.position.set(0.004 * Math.sin(t * 70) * hum, -0.012 * jolt, 0);
    field.forEach((f, i) => { f.material.opacity = (0.25 + 0.55 * pull) * hum * (0.5 + 0.5 * Math.sin(t * 8 - i * 1.3)); });
    bits.forEach((b, i) => { const fall = E.in(K.seg(p, 0.01 + i * 0.012, 0.08 + i * 0.012)), k = p < 0.14 ? 1 - fall : E.in(K.seg(p, 0.14 + i * 0.06, CATCH[i])); b.position.set(K.lerp(b.from[0], b.to[0], k), K.lerp(b.from[1], b.to[1], k) + (p < 0.14 ? 0 : 0.05 * Math.sin(PI * k)), K.lerp(b.from[2], b.to[2], k)); b.rotation.set(k * 6, k * 4, 0); });
    ring.at(K.seg(p, 0.64, 0.86)); ch.at((p - 0.64) * 2.6);
  } };
} });

// 37 ─ Compass: the case trembles as the needle spins wildly, then swings, overshoots and settles on north; N lights up
// with a red halo and a ring on the dial, and a few chips sparkle
def('compass', { name: 'Compass', group: 'idea', dur: 2.6, emotion: 'finds north', fit: [0.56, 0.38, 0.32], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const face = K.canvasTex(512, 512, (g) => {
    g.fillStyle = '#f6efe0'; g.beginPath(); g.arc(256, 256, 256, 0, PI * 2); g.fill();
    for (let i = 0; i < 72; i++) { const a = (i / 72) * PI * 2, big = i % 9 === 0; g.strokeStyle = '#3b3229'; g.lineWidth = big ? 5 : 2; g.beginPath(); g.moveTo(256 + Math.sin(a) * 240, 256 - Math.cos(a) * 240); g.lineTo(256 + Math.sin(a) * (big ? 205 : 222), 256 - Math.cos(a) * (big ? 205 : 222)); g.stroke(); }
    g.font = '800 64px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; [['N', 0, '#d93a2b'], ['E', 1, '#3b3229'], ['S', 2, '#3b3229'], ['W', 3, '#3b3229']].forEach(([s, i, c]) => { const a = (i * PI) / 2; g.fillStyle = c; g.fillText(s, 256 + Math.sin(a) * 160, 256 - Math.cos(a) * 160); });
  });
  const brass = M.metal(C.brass, 0.2);
  const dial = K.decal(face, 0.5, 0.5, 'dial'); dial.rotation.x = -PI / 2; dial.position.y = 0.071;
  const half = (s, c) => K.mesh(extKeep(K, K.path(s > 0 ? 'M -0.035 0 L 0 0.2 L 0.035 0 Z' : 'M -0.035 0 L 0.035 0 L 0 -0.2 Z'), 0.014, 0.003), M.gloss(c), 'needle', [0, 0, s > 0 ? 0.001 : 0]);
  const needle = K.grp('needle', [half(1, C.red), half(-1, C.ivory), K.mesh(new T.CylinderGeometry(0.02, 0.02, 0.02, 20), M.metal(C.gold, 0.15), 'pivot', null, [PI / 2, 0, 0])]);
  const nHold = K.grp('needle-hold', [needle], [0, 0.085, 0]); nHold.rotation.x = -PI / 2;
  const glow = soft(K, 0xff6a4a, 0.14, 0); glow.position.set(0, 0.09, -0.16);
  const ring = ringN(K, 0xd93a2b, { r0: 0.02, r1: 0.11, op: 0.7, flat: true, at: [0, 0.074, -0.16] });
  const ch = chips(K, { n: 10, seed: 37, at: [0, 0.09, -0.16], dir: [0, 1, 0], v: 0.5, spread: 1.6, g: -1.2, size: 0.01, life: 0.5, mat: [M.gloss(0xff6a4a, { roughness: 0.15, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0.5 }), M.gloss(0xffffff, { roughness: 0.1, emissive: new T.Color(0xffffff), emissiveIntensity: 0.3 })] });
  const comp = K.grp('compass', [K.mesh(K.lathe([0, 0, 0.3, 0, 0.32, 0.02, 0.32, 0.065, 0.3, 0.08, 0.27, 0.075, 0, 0.07], 72), brass, 'case'), dial, nHold, glow, ring, ch, K.mesh(new T.SphereGeometry(0.27, 48, 16), M.glass(0xffffff, { opacity: 0.12 }), 'glass', [0, 0.07, 0], null, [1, 0.12, 1]), K.mesh(new T.TorusGeometry(0.045, 0.014, 12, 32), brass, 'bow', [0, 0.04, -0.34], [0, PI / 2, 0])]);
  comp.rotation.x = 0.95; comp.position.set(0, 0.12, 0.05);
  const root = K.grp('compass-root', [comp]);
  return { root, update(t, p) {
    const spin = E.out(K.seg(p, 0.04, 0.42)) * PI * 6, settle = 0.9 * K.wob(p, 0.42, 1, 3.5);
    needle.rotation.z = -(p < 0.42 ? spin : PI * 6 + settle) + 0.03 * Math.sin(t * 2.3) * (p > 0.9 ? 1 : 0);
    const tr = K.bump(p, 0.04, 0.5); comp.rotation.z = 0.035 * Math.sin(t * 31) * tr; comp.position.y = 0.12 + 0.012 * K.bump(p, 0.78, 0.9);
    const found = E.out(K.seg(p, 0.78, 0.92)); glow.material.opacity = 0.85 * found * (0.8 + 0.2 * Math.sin(t * 4)); glow.scale.setScalar(0.12 + 0.05 * found);
    ring.at(K.seg(p, 0.8, 1)); ch.at((p - 0.8) * 2.6);
  } };
} });

// 38 ─ Map pin: the pin zips up and the route rolls back; it drops from the sky, stabs the map, squashes, red ripples
// spread, it bobs, and a gold route draws across the map to it while it glows
def('pin', { name: 'Map pin', group: 'idea', dur: 2.6, emotion: 'drops in', fit: [0.56, 0.38, 0.22], yaw: -0.25, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const map = K.canvasTex(512, 384, (g, w, h) => { g.fillStyle = '#efe7d4'; g.fillRect(0, 0, w, h); g.fillStyle = '#cfe3c1'; g.fillRect(30, 30, 160, 110); g.fillRect(320, 220, 160, 130); g.fillStyle = '#bcd6ef'; g.beginPath(); g.ellipse(400, 80, 90, 50, 0.3, 0, PI * 2); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 18; g.beginPath(); g.moveTo(0, 250); g.bezierCurveTo(160, 210, 300, 300, 512, 180); g.moveTo(230, 0); g.lineTo(260, 384); g.stroke(); g.strokeStyle = '#f2b705'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 250); g.bezierCurveTo(160, 210, 300, 300, 512, 180); g.stroke(); });
  const tile = K.grp('map', [K.mesh(K.box(0.74, 0.03, 0.52, 0.012), M.matte(0xe6dcc6, 0.8), 'map-base', [0, 0.015, 0])]);
  const top = K.decal(map, 0.72, 0.5, 'map-print'); top.rotation.x = -PI / 2; top.position.y = 0.031; tile.add(top);
  const pinM = M.gloss(C.red, { roughness: 0.18 });
  const pin = K.grp('pin', [K.mesh(K.lathe([0, 0, 0.02, 0.03, 0.06, 0.12, 0.1, 0.22, 0.12, 0.3, 0.115, 0.38, 0.08, 0.44, 0, 0.46], 56, 40), pinM, 'pin'), K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.02, 32), M.gloss(C.ivory), 'dot', [0, 0.32, 0.105], [PI / 2, 0, 0])]);
  const route = tubeR(K, crv(K, [[-0.3, 0.036, 0.18], [-0.22, 0.036, 0.04], [-0.12, 0.036, 0.12], [-0.05, 0.036, 0.03], [0, 0.036, 0]]), 0.007, M.gloss(0x2f6fe0, { roughness: 0.2 }), 100, 8, 'route');
  const start = K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.008, 24), M.gloss(0x2f6fe0, { roughness: 0.2 }), 'route-start', [-0.3, 0.036, 0.18]);
  const r1 = ringN(K, 0xd93a2b, { r0: 0.03, r1: 0.32, op: 0.7, flat: true, at: [0, 0.035, 0] }), r2 = ringN(K, 0xd93a2b, { r0: 0.03, r1: 0.4, op: 0.5, flat: true, at: [0, 0.035, 0] });
  const glow = soft(K, 0xff6a4a, 0.3, 0);
  const root = K.grp('pin-root', [tile, route, start, pin, r1, r2, glow]);
  return { root, update(t, p, v) {
    const zip = E.in(K.seg(p, 0.0, 0.08)), f = E.in(K.seg(p, 0.1, 0.3)), I = 0.3;
    const y = (p < 0.1 ? 0.03 + 0.9 * zip : 0.03 + 0.9 * (1 - f)) + 0.08 * K.bump(p, 0.36, 0.5) + 0.03 * K.bump(p, 0.5, 0.58);
    pin.position.set(0, y, 0);
    const sq = K.bump(p, I, I + 0.06) + 0.5 * K.bump(p, 0.5, 0.54); pin.scale.set(1 + 0.25 * sq, 1 - 0.28 * sq, 1 + 0.25 * sq);
    r1.at(K.seg(p, I, I + 0.3)); r2.at(K.seg(p, I + 0.08, I + 0.42));
    route.setRange(0, p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : E.io(K.seg(p, 0.56, 0.84))); start.scale.setScalar(Math.max(0.001, p < 0.08 ? 1 - zip : E.back(K.seg(p, 0.52, 0.58), 2)));
    glow.position.set(0, y + 0.32, 0.12); glow.material.opacity = 0.7 * E.out(K.seg(p, 0.6, 0.8)) * (0.8 + 0.2 * Math.sin(t * 4));
    if (v.shadow) v.shadow.scale.setScalar(0.5 + 0.5 * Math.max(0, 1 - (y - 0.03) * 1.6));
  } };
} });

})();
