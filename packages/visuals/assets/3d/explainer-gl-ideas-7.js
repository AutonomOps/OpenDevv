// explainer-gl-ideas-7.js: new ideas 41-50: parachute, lifebuoy, flag, footprints, ghost, brickwall, brokenlink,
// confetti, badge, clock.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const rod = (K, mat, r, name) => { const g = new K.T.CylinderGeometry(1, 1, 1, 8); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'rod'); m.rr = r; return m; };
const placeRod = (K, m, A, B) => { const T = K.T, d = new T.Vector3().subVectors(B, A), L = d.length(); m.position.copy(A); if (L < 1e-6) { m.scale.set(1e-4, 1e-4, 1e-4); return; } m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.scale.set(m.rr, L, m.rr); };
const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';
// Paint alternating stripes around the y axis as vertex colours (parachute gores, life ring segments).
const stripes = (T, g, n, c1, c2) => { const P = g.attributes.position, cols = [], a = new T.Color(c1), b = new T.Color(c2); for (let i = 0; i < P.count; i++) { const ang = Math.atan2(P.getZ(i), P.getX(i)) + PI; const c = Math.floor((ang / (2 * PI)) * n) % 2 ? a : b; cols.push(c.r, c.g, c.b); } g.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); return g; };

// Parachute: a crate drops fast, its red-and-white canopy bursts open with a jolt, and it sways gently down to land with a
// puff of dust while the canopy sags
def('parachute', { name: 'Parachute', group: 'idea', dur: 3.2, emotion: 'opens, sways down', fit: [0.38, 0.4, 0.08], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const canopyG = stripes(T, new T.SphereGeometry(0.22, 64, 20, 0, PI * 2, 0, PI / 2.3), 8, 0xe5483d, 0xfbf8f1);
  const canopy = K.mesh(canopyG, M.gloss(0xffffff, { vertexColors: true, roughness: 0.35, sheen: 0.6, side: T.DoubleSide }), 'canopy', [0, 0, 0], null, [1, 0.62, 1]);
  const vent = K.mesh(new T.SphereGeometry(0.03, 16, 8, 0, PI * 2, 0, PI / 2), M.gloss(0xe5483d, { roughness: 0.3 }), 'vent', [0, 0.136, 0], null, [1, 0.5, 1]);
  const chute = K.grp('chute', [canopy, vent]);
  const crate = K.grp('crate', [K.mesh(K.box(0.11, 0.09, 0.11, 0.012), M.gloss(0xa8642f, { roughness: 0.4, clearcoat: 0.5 }), 'crate'), ...[-0.03, 0.03].map((x) => K.mesh(K.box(0.012, 0.094, 0.114, 0.003), M.gloss(0x6b3a1e, { roughness: 0.4 }), 'strap', [x, 0, 0]))]);
  const lines = []; const lm = M.gloss(0x8a8f99, { roughness: 0.4 }); for (let i = 0; i < 8; i++) lines.push(rod(K, lm, 0.0016, 'line'));
  const rig = K.grp('parachute', [chute, crate, ...lines]);
  const dust = K.puff({ n: 6, seed: 200, c: 0xc9bca8, size: 0.09, up: 0.05, w: 0.4, life: 0.8, op: 0.5, at: [0, 0.01, 0] }), ring = K.ring(0xffffff, { r0: 0.06, r1: 0.24, op: 0.5, at: [0, 0.004, 0] });
  const root = K.grp('parachute-root', [rig, dust, ring]);
  const A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p, v) {
    const drop = K.seg(p, 0.04, 0.16), open = E.back(K.seg(p, 0.14, 0.28), 2.2), fall = K.seg(p, 0.16, 0.78), landed = p >= 0.78;
    const y = p < 0.04 ? 0.36 : p < 0.16 ? 0.36 + 0.2 * (1 - drop) - 0.2 * drop * 0 : 0.36 - 0.31 * E.io(fall);
    const yy = p < 0.04 ? 0.36 : p < 0.16 ? K.lerp(0.62, 0.42, drop * drop) : K.lerp(0.42, 0.05, fall);
    const cy = landed ? 0.05 : (p < 0.04 ? 0.36 : yy);
    crate.position.set(0.04 * Math.sin(PI * 2 * fall) * (1 - fall), cy, 0); crate.rotation.z = 0.12 * Math.sin(PI * 2 * fall + 0.5) * (1 - fall);
    const cOpen = p < 0.04 ? 1 : p < 0.14 ? Math.max(0.05, 1 - E.in(K.seg(p, 0.04, 0.1))) : Math.max(0.05, open);
    const sag = landed ? E.io(K.seg(p, 0.78, 0.96)) : 0;
    chute.position.set(crate.position.x * 1.4, cy + 0.2 + 0.04 * (1 - cOpen) - 0.06 * sag, 0); chute.rotation.z = crate.rotation.z * 1.3 + 0.35 * sag; chute.scale.set(cOpen * (1 + 0.05 * sag), cOpen * (1 - 0.35 * sag), cOpen);
    lines.forEach((l, i) => { const a = (i / 8) * PI * 2; A.set(0.22 * 0.92 * Math.cos(a) * cOpen, 0.035 * cOpen, 0.22 * 0.92 * Math.sin(a) * cOpen).applyEuler(chute.rotation).add(chute.position); B.set(0.04 * Math.cos(a), 0.045, 0.04 * Math.sin(a)).add(crate.position); placeRod(K, l, A, B); });
    dust.at((p - 0.78) * 3); ring.at(K.seg(p, 0.78, 0.92)); if (v.shadow) v.shadow.scale.setScalar(0.5 + 0.5 * (1 - Math.min(1, (cy - 0.05) / 0.5)));
  } };
} });

// Life buoy: the ring bobs on the water, jumps up spinning like a thrown frisbee, splashes back down with spray and
// ripples, and bobs to rest with its rope swinging
def('lifebuoy', { name: 'Life buoy', group: 'idea', dur: 3, emotion: 'tossed, floats', fit: [0.36, 0.2, 0.3], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const water = K.mesh(new T.CylinderGeometry(0.34, 0.34, 0.02, 72), M.gloss(0x2f8cff, { roughness: 0.04, clearcoat: 1 }), 'water', [0, 0.01, 0]);
  const ringG = new T.TorusGeometry(0.12, 0.042, 24, 72); ringG.rotateX(PI / 2); stripes(T, ringG, 8, 0xe5483d, 0xfbf8f1);
  const buoy = K.mesh(ringG, M.gloss(0xffffff, { vertexColors: true, roughness: 0.2, clearcoat: 1 }), 'life-ring');
  const rope = K.mesh(new T.TorusGeometry(0.163, 0.005, 8, 96).rotateX(PI / 2), M.gloss(0xe8dcc4, { roughness: 0.6 }), 'rope');
  const ties = [0, 1, 2, 3].map((i) => { const a = (i / 4) * PI * 2 + PI / 8; return K.mesh(new T.TorusGeometry(0.045, 0.006, 8, 24), M.gloss(0xe8dcc4, { roughness: 0.6 }), 'rope-tie', [0.12 * Math.cos(a), 0, 0.12 * Math.sin(a)], [0, -a, 0]); });
  const lb = K.grp('life-buoy', [buoy, rope, ...ties]);
  const spray = K.bits({ n: 16, seed: 210, geo: new T.SphereGeometry(1, 8, 6), mat: [M.gloss(0x9fd0ff, { roughness: 0.05 })], v: 0.9, spread: 1.4, g: -2.6, size: 0.01, life: 0.6, dir: [0, 1, 0], at: [0, 0.03, 0], floor: 0.02 });
  const rings = [0, 1, 2].map(() => K.ring(0xffffff, { r0: 0.17, r1: 0.34, op: 0.6, at: [0, 0.022, 0] }));
  const root = K.grp('lifebuoy', [water, lb, spray, ...rings]);
  return { root, update(t, p, v) {
    const air = K.seg(p, 0.12, 0.42), bob = p < 0.12 ? 0.006 * Math.sin(t * 3) : p > 0.42 ? 0.02 * Math.sin(PI * 6 * K.seg(p, 0.42, 1)) * (1 - K.seg(p, 0.42, 1)) + 0.004 * Math.sin(t * 3) : 0;
    lb.position.set(0, 0.035 + 0.38 * 4 * air * (1 - air) + bob - 0.02 * K.bump(p, 0.04, 0.12), 0);
    lb.rotation.set(0.5 * Math.sin(PI * air) + 0.08 * Math.sin(t * 2) * (p > 0.42 ? 1 : 0.5), PI * 3 * E.io(air), 0.3 * Math.sin(PI * air));
    spray.at((p - 0.42) * 3); rings.forEach((r, i) => r.at(K.seg(p, 0.42 + i * 0.1, 0.62 + i * 0.1)));
    const sp = K.bump(p, 0.41, 0.47); if (sp > 0.1) v.shake = [0.004 * sp * Math.sin(t * 80), 0];
  } };
} });

// Flag: the flag is pulled up out of the ground, drops and plants itself in the mound with a thud and flying dirt, then
// its green cloth with a white tick unfurls and waves
def('flag', { name: 'Flag', group: 'idea', dur: 3, emotion: 'planted, waves', fit: [0.4, 0.38, 0.06], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const mound = K.mesh(new T.SphereGeometry(0.14, 40, 16, 0, PI * 2, 0, PI / 2), M.gloss(0x5fbf6a, { roughness: 0.45 }), 'mound', [0, 0, 0], null, [1, 0.42, 1]);
  const tex = K.canvasTex(320, 220, (g, w, h) => { g.fillStyle = '#178a47'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 26; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(96, 112); g.lineTo(144, 158); g.lineTo(226, 70); g.stroke(); });
  const geo = new T.PlaneGeometry(0.3, 0.2, 24, 12); geo.translate(0.15, 0, 0); const base = geo.attributes.position.array.slice();
  const cloth = K.mesh(geo, new T.MeshPhysicalMaterial({ name: 'cloth', map: tex, side: T.DoubleSide, roughness: 0.5, sheen: 0.5, sheenColor: new T.Color(0xffffff) }), 'flag-cloth', [0, 0.5, 0]);
  const flag = K.grp('flag', [K.mesh(new T.CylinderGeometry(0.009, 0.011, 0.66, 16).translate(0, 0.33, 0), M.metal(0xd6dce4, 0.25), 'pole'), K.mesh(new T.SphereGeometry(0.017, 16, 12), M.metal(C.gold, 0.18), 'finial', [0, 0.665, 0]), cloth]);
  const dirt = K.bits({ n: 12, seed: 220, geo: new T.DodecahedronGeometry(1, 0), mat: [M.gloss(0x6b4a2e, { roughness: 0.6 })], v: 0.7, spread: 1.4, g: -2.4, size: 0.01, life: 0.6, dir: [0, 1, 0], at: [0, 0.05, 0], floor: 0.02 });
  const ring = K.ring(0xffffff, { r0: 0.08, r1: 0.3, op: 0.5, at: [0, 0.01, 0] });
  const gl = K.sweep(0xffffff, 0.16), tw = K.star(0xfff2c0, 0.13, 0);
  const root = K.grp('flag-root', [mound, flag, dirt, ring, gl, tw], [-0.08, 0, 0]);
  const P = geo.attributes.position;
  return { root, update(t, p, v) {
    const pull = E.out(K.seg(p, 0, 0.08)), drop = E.in2(K.seg(p, 0.12, 0.22));
    flag.position.y = p < 0.12 ? 0.32 * pull - 0.0 : 0.32 * (1 - drop); flag.rotation.z = 0.1 * pull * (1 - drop) + 0.06 * K.wob(p, 0.22, 0.6, 3);
    const unf = p < 0.06 ? 1 - E.in(K.seg(p, 0, 0.06)) : E.out(K.seg(p, 0.24, 0.42)), wave = 0.25 + 0.75 * unf;
    for (let i = 0; i < P.count; i++) { const x0 = base[i * 3], y0 = base[i * 3 + 1], u = x0 / 0.3, ph = u * 7 - t * 7 + y0 * 3; P.setXYZ(i, x0 * (0.15 + 0.85 * unf), y0 * (0.4 + 0.6 * unf) - (1 - unf) * 0.05 * u, 0.035 * wave * u * Math.sin(ph)); }
    P.needsUpdate = true; geo.computeVertexNormals();
    dirt.at((p - 0.22) * 3); ring.at(K.seg(p, 0.22, 0.38));
    gl.at(K.seg(p, 0.5, 0.72), [0.012, 0.1, 0.02], [0.012, 0.6, 0.02]); tw.position.set(0, flag.position.y + 0.668, 0.02); tw.material.opacity = 0.9 * K.bump(p, 0.68, 0.86); tw.material.rotation = t * 1.5; const hit = K.bump(p, 0.215, 0.26); if (hit > 0.1) v.shake = [0.008 * hit * Math.sin(t * 90), 0.006 * hit];
  } };
} });

// Footprints: the old trail fades, then footprints press into the sand one at a time, left, right, left, along a curving
// path, each with a little puff, and a glowing marker waits at the newest step
def('footprints', { name: 'Footprints', group: 'idea', dur: 3.2, emotion: 'appear step by step', fit: [0.43, 0.05, 0.62], yaw: -0.2, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const sand = K.mesh(new T.CylinderGeometry(0.35, 0.35, 0.02, 72), M.gloss(0xe9d3a4, { roughness: 0.7 }), 'sand', [0, 0.01, 0]);
  const ftex = K.canvasTex(128, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#34446a'; g.beginPath(); g.ellipse(60, 118, 38, 50, 0.08, 0, PI * 2); g.fill(); g.beginPath(); g.ellipse(56, 205, 27, 36, 0, 0, PI * 2); g.fill(); g.beginPath(); g.moveTo(26, 125); g.quadraticCurveTo(40, 170, 30, 205); g.lineTo(80, 205); g.quadraticCurveTo(76, 165, 94, 128); g.closePath(); g.fill(); [[58, 46, 17], [84, 50, 11], [100, 62, 9], [110, 78, 8], [114, 96, 7]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * 1.2, 0, 0, PI * 2); g.fill(); }); });
  const N = 8, steps = [], fmM = () => new T.MeshBasicMaterial({ name: 'footprint', map: ftex, transparent: true, opacity: 1, depthWrite: false });
  for (let i = 0; i < N; i++) { const u = i / (N - 1), x = -0.28 + 0.56 * u, z = 0.1 * Math.sin(PI * 1.3 * u) - 0.04, side = i % 2 ? 1 : -1, th = Math.atan2(0.13 * PI * 1.3 * Math.cos(PI * 1.3 * u) / 0.56 * 0.56, 0.56); const d = K.mesh(new T.PlaneGeometry(0.075, 0.15), fmM(), 'footprint', [0, 0, 0], [-PI / 2, 0, 0]); const f = K.grp('footprint', [d], [x - 0.025 * side * Math.sin(th), 0.0215, z + 0.025 * side * Math.cos(th)]); f.rotation.y = -(th + PI / 2); f.side = side; f.d = d; steps.push(f); }
  const puffs = steps.map((f) => K.puff({ n: 4, seed: 230, c: 0xd9c08a, size: 0.05, up: 0.03, w: 0.15, life: 0.6, op: 0.5, at: [f.position.x, 0.025, f.position.z] }));
  const marker = soft(K, 0xffd24a, 0.08, 0), mk = K.mesh(new T.SphereGeometry(0.012, 16, 12), M.emit(0xffd24a, 2, 0xffd24a), 'marker');
  const root = K.grp('footprints', [sand, ...steps, ...puffs, marker, mk]);
  const at = (i) => 0.1 + i * 0.09;
  return { root, update(t, p) {
    const fade = p < 0.08 ? 1 - E.io(K.seg(p, 0, 0.07)) : 0; let last = -1;
    steps.forEach((f, i) => { const k = K.seg(p, at(i), at(i) + 0.05), s = p < 0.08 ? fade : E.out(k); f.visible = s > 0.01; f.d.material.opacity = s; const sc = 1.35 - 0.35 * s; f.scale.set(f.side * sc, 1, sc); if (p >= at(i)) last = i; puffs[i].at((p - at(i)) * 3); });
    if (last >= 0) { const f = steps[last]; marker.position.set(f.position.x, 0.06 + 0.01 * Math.sin(t * 4), f.position.z); mk.position.copy(marker.position); }
    const on = last >= 0 ? 1 : 0; marker.material.opacity = 0.8 * on; mk.visible = on > 0;
  } };
} });

// Ghost: the ghost drifts off and floats back in on a wavy path, turns to say "boo" with a wide mouth and waving arms,
// then fades nearly invisible like a hidden bug before shimmering back
def('ghost', { name: 'Ghost', group: 'idea', dur: 3.2, emotion: 'floats in, fades', fit: [0.3, 0.27, 0.06], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const pts = [0, 0.34, 0.06, 0.335, 0.1, 0.32, 0.13, 0.29, 0.148, 0.25, 0.155, 0.2, 0.155, 0.1, 0.152, 0.03, 0.15, 0.0];
  const bodyG = K.lathe(pts, 64, 40); { const P = bodyG.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0.05) { const a = Math.atan2(P.getZ(i), P.getX(i)); P.setY(i, y - 0.025 * (0.5 + 0.5 * Math.sin(a * 7))); } } bodyG.computeVertexNormals(); }
  const bm = M.gloss(0xf6f8ff, { roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.95, sheen: 0.8, sheenColor: new T.Color(0xcfdcff) });
  const eyes = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.022, 20, 14), M.gloss(0x1b1d2a, { roughness: 0.1, transparent: true }), 'eye', [s * 0.05, 0.25, 0.135], null, [0.8, 1.2, 0.5]));
  const mouth = K.mesh(new T.SphereGeometry(0.02, 20, 14), M.gloss(0x1b1d2a, { roughness: 0.2, transparent: true }), 'mouth', [0, 0.19, 0.145], null, [1, 0.5, 0.4]);
  const arms = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.035, 20, 14), bm, 'arm', [s * 0.15, 0.17, 0.02], null, [0.6, 1.2, 0.6]));
  const ghost = K.grp('ghost', [K.mesh(bodyG, bm, 'ghost-body'), ...eyes, mouth, ...arms]);
  const holder = K.grp('ghost-holder', [ghost], [0, 0.08, 0]);
  const booM = new T.MeshBasicMaterial({ name: 'boo', map: K.label('boo!', { w: 512, h: 256, size: 150, color: '#7a4dff', weight: 900, font: SANS }), transparent: true, opacity: 0, depthWrite: false });
  const boo = K.mesh(new T.PlaneGeometry(0.2, 0.1), booM, 'boo', [0.2, 0.5, 0.05]);
  const root = K.grp('ghost-root', [holder, boo]);
  const mats = [bm, eyes[0].material, mouth.material];
  return { root, update(t, p) {
    const away = E.in(K.seg(p, 0, 0.08)), come = E.out(K.seg(p, 0.1, 0.4)), x = p < 0.09 ? -0.5 * away : -0.5 * (1 - come);
    holder.position.set(x, 0.08 + 0.03 * Math.sin(t * 2.2) + 0.04 * Math.sin(PI * 3 * K.seg(p, 0.1, 0.4)) * (1 - come), 0); ghost.rotation.set(0, 0.6 * (1 - (p < 0.09 ? 1 - away : come)) + 0.15 * Math.sin(t * 1.3), 0.1 * Math.sin(t * 2.2));
    const boo1 = K.bump(p, 0.44, 0.62); mouth.scale.set(1 + 0.6 * boo1, 0.5 + 1.4 * boo1, 0.4); ghost.scale.setScalar(1 + 0.12 * boo1); arms.forEach((a, i) => { a.position.y = 0.17 + 0.07 * boo1; a.rotation.z = (i ? -1 : 1) * 0.6 * boo1 * Math.sin(t * 12); });
    booM.opacity = boo1; boo.position.set(holder.position.x + 0.19, 0.4 + 0.04 * boo1, 0.05);
    const op = (p < 0.09 ? 1 - away : Math.min(1, come * 1.5)) * (1 - 0.82 * K.bump(p, 0.66, 0.96) - 0.0); bm.opacity = 0.95 * op; mats[1].opacity = op; mats[2].opacity = op;
  } };
} });
// Brick wall: the bricks vanish, then fly in and stack row by row, offset like real brickwork; a ball rolls up, smacks
// into the finished wall with a jolt and a red flash, and bounces back
def('brickwall', { name: 'Brick wall', group: 'idea', dur: 3.2, emotion: 'builds up, blocks', fit: [0.34, 0.2, 0.2], yaw: -0.35, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const BW = 0.12, BH = 0.06, BD = 0.08, G = 0.006, mats = [M.gloss(0xb5452c, { roughness: 0.45, clearcoat: 0.3, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), M.gloss(0xc4553a, { roughness: 0.45, clearcoat: 0.3, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), M.gloss(0xa63d27, { roughness: 0.5, clearcoat: 0.2, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 })];
  const base = K.mesh(K.box(0.52, 0.02, 0.12, 0.006), M.gloss(0xb9b2a6, { roughness: 0.5 }), 'footing', [0, 0.01, 0]);
  const bricks = []; let n = 0;
  for (let r = 0; r < 4; r++) { const y = 0.02 + BH / 2 + r * (BH + G), xs = r % 2 ? [[-0.21, 0.055], [-0.12, BW], [0, BW], [0.12, BW], [0.21, 0.055]] : [[-0.183, BW], [-0.061, BW], [0.061, BW], [0.183, BW]];
    xs.forEach(([x, w]) => { const b = K.mesh(K.box(w, BH, BD, 0.008), mats[(n++) % 3], 'brick', [x, y, 0]); b.home = [x, y]; b.k = bricks.length; bricks.push(b); }); }
  const ball = K.mesh(new T.SphereGeometry(0.04, 32, 24), M.gloss(0x2f6fe0, { roughness: 0.1, clearcoat: 1 }), 'ball');
  const ring = K.ring(0xff5a4a, { flat: false, r0: 0.03, r1: 0.18, op: 0.8, at: [0.04, 0.06, BD / 2 + 0.01] });
  const dust = K.puff({ n: 5, seed: 240, c: 0xc9bca8, size: 0.07, up: 0.05, w: 0.3, life: 0.7, op: 0.45, at: [0.04, 0.04, BD / 2 + 0.03] });
  const root = K.grp('brickwall', [base, ...bricks, ball, ring, dust]);
  const N = bricks.length;
  return { root, update(t, p, v) {
    const pre = p < 0.06 ? 1 - E.in(K.seg(p, 0, 0.05)) : 0;
    bricks.forEach((b, i) => { const a = 0.08 + (i / N) * 0.44, k = K.seg(p, a, a + 0.07), s = p < 0.06 ? pre : (k > 0 ? 1 : 0), side = i % 2 ? 1 : -1; b.visible = s > 0.01; b.scale.setScalar(Math.max(0.001, p < 0.06 ? pre : 1));
      if (p >= 0.06) { const e = E.out(k); b.position.set(b.home[0] + side * 0.3 * (1 - e), b.home[1] + 0.25 * (1 - e) + 0.05 * Math.sin(PI * k), 0.1 * (1 - e)); b.rotation.z = side * 0.6 * (1 - e); } else { b.position.set(b.home[0], b.home[1], 0); b.rotation.z = 0; } });
    const roll = K.seg(p, 0.58, 0.66), back = K.seg(p, 0.66, 0.86), z = p < 0.58 ? 0.26 : p < 0.66 ? K.lerp(0.26, BD / 2 + 0.04, E.in(roll)) : K.lerp(BD / 2 + 0.04, 0.24, E.out(back));
    ball.position.set(0.04, 0.04 + 0.04 * Math.sin(PI * back) * (p >= 0.66 ? 1 : 0), z); ball.rotation.x = z / 0.04; ball.scale.set(1, 1, 1 - 0.25 * K.bump(p, 0.655, 0.69));
    const hit = K.bump(p, 0.655, 0.72); mats.forEach((m) => { m.emissiveIntensity = 0.45 * hit; }); ring.at(K.seg(p, 0.66, 0.82)); dust.at((p - 0.66) * 3);
    if (hit > 0.1) v.shake = [0.01 * hit * Math.sin(t * 90), 0.006 * hit];
  } };
} });

// Broken link: two chain links strain against each other, the right link glows hot and shudders, then snaps in two with
// sparks and a crack; its broken half spins away and falls, the rest recoils
def('brokenlink', { name: 'Broken link', group: 'idea', dur: 3, emotion: 'snaps apart', fit: [0.37, 0.25, 0.12], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const a = 0.05, r = 0.045, RT = 0.016;
  const stadium = (from, to, n) => { const pts = []; for (let i = 0; i <= n; i++) { const s = from + ((to - from) * i) / n, L = 2 * a, perim = 2 * L + 2 * PI * r; let d = ((s % 1) + 1) % 1 * perim, x, y; if (d < PI * r) { const ang = -PI / 2 + d / r; x = a + r * Math.cos(ang); y = r * Math.sin(ang); } else if ((d -= PI * r) < L) { x = a - d; y = r; } else if ((d -= L) < PI * r) { const ang = PI / 2 + d / r; x = -a + r * Math.cos(ang); y = r * Math.sin(ang); } else { d -= PI * r; x = -a + d; y = -r; } pts.push([x, y, 0]); } return pts; };
  const steel = M.metal(0xc9d0d8, 0.24), hotM = M.gloss(0xb9c0c8, { metalness: 0.6, roughness: 0.25, emissive: new T.Color(0xff5a1a), emissiveIntensity: 0 });
  const full = K.mesh(K.tube(stadium(0, 1, 96), RT, 160, 14, true), steel, 'link');
  const left = K.grp('left-link', [full], [-0.06, 0.4, 0]);
  const half = (from, to) => K.mesh(K.tube(stadium(from, to, 48), RT, 80, 14, false), hotM, 'half-link');
  const P1 = 1 / (2 + PI * 0 + 0), perim = 4 * a + 2 * PI * r, q = (d) => d / perim;
  const hA = half(q(PI * r + 2 * a * 0.52), q(PI * r + 2 * a + PI * r + 2 * a * 0.48)), hB = half(q(2 * PI * r + 4 * a - 2 * a * 0.48 + 0.0) - 1, q(PI * r + 2 * a * 0.48));
  const rA = K.grp('right-half-a', [hA]), rB = K.grp('right-half-b', [hB]);
  const right = K.grp('right-link', [rA, rB], [0.1, 0.4, 0]); right.rotation.x = PI / 2;
  const sparks = []; for (let i = 0; i < 10; i++) sparks.push(soft(K, i % 2 ? 0xffd24a : 0xff8a3c, 0.02, 0));
  const ring = K.ring(0xffb04a, { flat: false, r0: 0.02, r1: 0.14, op: 0.8, at: [0.1, 0.4, 0.03] }), glow = soft(K, 0xff8a4a, 0.2, 0); glow.position.set(0.1, 0.4, 0.02);
  const thud = K.ring(0xffffff, { r0: 0.03, r1: 0.16, op: 0.55, at: [0.22, 0.004, 0] });
  const root = K.grp('brokenlink', [left, right, ...sparks, ring, glow, thud]);
  const SN = 0.46;
  return { root, update(t, p, v) {
    const strain = E.in(K.seg(p, 0.08, SN)), shud = strain * Math.sin(t * 70), after = K.seg(p, SN, 1);
    left.position.set(-0.06 - 0.015 * strain + (p >= SN ? -0.05 * E.out(K.seg(p, SN, SN + 0.12)) + 0.03 * K.wob(p, SN + 0.1, 0.9, 2) : 0), 0.4 + 0.002 * shud, 0);
    right.position.set(0.1 + 0.015 * strain * (p < SN ? 1 : 0), 0.4, 0);
    hotM.emissiveIntensity = (p < SN ? 1.2 * strain : 1.2 * (1 - K.seg(p, SN, SN + 0.3))) * (0.85 + 0.15 * Math.sin(t * 9));
    rA.position.set(p >= SN ? -0.03 * E.out(K.seg(p, SN, SN + 0.1)) : 0, 0, 0); rA.rotation.y = p >= SN ? 0.3 * K.wob(p, SN, 0.9, 3) : 0;
    const f = K.seg(p, SN, 0.8), bo = 0.035 * K.bump(p, 0.8, 0.9); rB.position.set(p >= SN ? 0.12 * E.out(f) : 0.002 * shud, 0, p >= SN ? 0.382 * f * f - 0.06 * f * (1 - f) * 4 - bo : 0); rB.rotation.set(p >= SN ? 4 * PI * E.out(f) : 0, p >= SN ? 2 * PI * E.io(f) : 0, p >= SN ? 0.9 * E.out(f) : 0); thud.at(K.seg(p, 0.8, 0.95));
    const k = K.seg(p, SN, SN + 0.3); sparks.forEach((s, i) => { const ang = (i / 10) * PI * 2; s.position.set(0.13 + Math.cos(ang) * 0.18 * k, 0.4 + Math.sin(ang) * 0.14 * k - 0.15 * k * k, 0.03); s.material.opacity = k > 0 && k < 1 ? 1 - k : 0; });
    ring.at(K.seg(p, SN, SN + 0.16)); glow.material.opacity = p < SN ? 0.7 * strain : 0.8 * (1 - K.seg(p, SN, SN + 0.2));
    const hit = K.bump(p, SN - 0.01, SN + 0.06); if (hit > 0.1) v.shake = [0.012 * hit * Math.sin(t * 90), 0.008 * hit]; else if (strain > 0.3 && p < SN) v.shake = [0.002 * strain * Math.sin(t * 80), 0];
  } };
} });

// Party popper: the string is yanked, the popper jolts back and POPS: a flash, a fountain of confetti and three curling
// streamers burst from the mouth, and the confetti flutters down and settles
def('confetti', { name: 'Party popper', group: 'idea', dur: 3, emotion: 'pops confetti', fit: [0.38, 0.34, 0.1], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const coneG = stripes(T, new T.CylinderGeometry(0.075, 0.014, 0.22, 48, 1, true), 10, 0xf2b705, 0x7a4dff);
  const cone = K.mesh(coneG, M.gloss(0xffffff, { vertexColors: true, roughness: 0.22, clearcoat: 1, side: T.DoubleSide }), 'popper');
  const lip = K.mesh(new T.TorusGeometry(0.075, 0.006, 10, 48), M.metal(C.gold, 0.2), 'lip', [0, 0.11, 0], [PI / 2, 0, 0]);
  const inside = K.mesh(new T.CircleGeometry(0.072, 32), M.gloss(0x2a1a40, { roughness: 0.5 }), 'mouth', [0, 0.1, 0], [-PI / 2, 0, 0]);
  const strG = K.grp('string', [K.mesh(new T.CylinderGeometry(0.003, 0.003, 0.08, 8).translate(0, -0.04, 0), M.gloss(0xe8dcc4), 'string'), K.mesh(new T.TorusGeometry(0.015, 0.004, 8, 20), M.gloss(0xe5483d), 'pull-ring', [0, -0.09, 0])], [0, -0.11, 0]);
  const pop = K.grp('popper', [cone, lip, inside, strG], [-0.12, 0.2, 0]); pop.rotation.z = -0.65;
  const mouth = new T.Vector3(0, 0.12, 0); pop.updateMatrixWorld(); pop.localToWorld(mouth);
  const dir = new T.Vector3(Math.sin(0.65), Math.cos(0.65), 0);
  const cols = [0xe5483d, 0xf2b705, 0x2f6fe0, 0x2fd27a].map((c) => M.gloss(c, { roughness: 0.3, side: T.DoubleSide }));
  const bits = K.bits({ n: 48, seed: 250, geo: new T.PlaneGeometry(1, 0.55), mat: cols, v: 1.5, spread: 0.6, g: -1.4, size: 0.022, life: 2.2, spin: 9, dir: [dir.x, dir.y, 0], drag: 0.8, at: [mouth.x, mouth.y, mouth.z], floor: 0.006 });
  const streamers = [0, 1, 2].map((i) => { const pts = []; const r = K.rng(251 + i); const off = new T.Vector3((r() - 0.5) * 0.5, (r() - 0.5) * 0.3, (r() - 0.5) * 0.4); for (let j = 0; j <= 40; j++) { const u = j / 40, c = mouth.clone().addScaledVector(dir, 0.36 * u).addScaledVector(off, u * 0.6); c.x += 0.03 * Math.sin(u * 18 + i) * u; c.z += 0.03 * Math.cos(u * 18 + i) * u; c.y -= 0.12 * u * u; pts.push([c.x, c.y, c.z]); } const g = K.tube(pts, 0.006, 120, 6); const m = K.mesh(g, [M.gloss(0xff7ad9, { roughness: 0.3 }), M.gloss(0x14a3a0, { roughness: 0.3 }), M.gloss(0xff8a1e, { roughness: 0.3 })][i], 'streamer'); m.total = g.index.count; return m; });
  const flash = soft(K, 0xfff1c8, 0.28, 0); flash.position.copy(mouth);
  const ring = K.ring(0xf2b705, { flat: false, r0: 0.04, r1: 0.2, op: 0.8, at: [mouth.x, mouth.y, mouth.z] });
  const root = K.grp('confetti', [pop, bits, ...streamers, flash, ring]);
  const POP = 0.3;
  return { root, update(t, p, v) {
    const yank = E.out(K.seg(p, 0.1, POP)); strG.position.y = -0.11 - 0.06 * yank; strG.scale.y = 1 + 0.5 * yank;
    const kick = K.bump(p, POP, POP + 0.08); pop.position.set(-0.12 - 0.03 * kick * Math.sin(0.65), 0.2 - 0.03 * kick * Math.cos(0.65), 0); pop.rotation.z = -0.65 + 0.05 * K.bump(p, 0.12, POP) * Math.sin(t * 40);
    bits.at((p - POP) * 3); streamers.forEach((s, i) => { const k = E.out(K.seg(p, POP + i * 0.02, POP + 0.25 + i * 0.02)); s.geometry.setDrawRange(0, Math.floor((120 * k)) * 36); s.visible = k > 0.01; });
    flash.material.opacity = K.bump(p, POP, POP + 0.1); ring.at(K.seg(p, POP, POP + 0.18)); if (kick > 0.1) v.shake = [0.008 * kick * Math.sin(t * 90), 0.006 * kick];
  } };
} });

// Badge: the streak badge swoops in from the camera and stamps onto the board with a thump and a ring; its ribbons
// flutter, a shine sweeps across the gold, and sparkles pop around the 7
def('badge', { name: 'Badge', group: 'idea', dur: 2.8, emotion: 'stamps on, ribbon flutters', fit: [0.34, 0.4, 0.06], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const face = K.canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(110, 100, 10, 128, 128, 128); gr.addColorStop(0, '#3f7ff0'); gr.addColorStop(1, '#1f4fa3'); g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 128, 0, PI * 2); g.fill(); g.fillStyle = '#ff8a1e'; g.beginPath(); g.moveTo(128, 30); g.bezierCurveTo(160, 60, 150, 90, 128, 96); g.bezierCurveTo(106, 90, 100, 66, 128, 30); g.fill(); g.fillStyle = '#ffffff'; g.font = '900 120px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('7', 128, 160); });
  const gold = M.gloss(0xf2c14e, { metalness: 0.5, roughness: 0.2, clearcoat: 1 });
  const disc = K.grp('badge', [K.mesh(new T.CylinderGeometry(0.13, 0.13, 0.03, 64).rotateX(PI / 2), gold, 'badge-body'), K.mesh(new T.TorusGeometry(0.13, 0.014, 14, 64), gold, 'rim'), K.mesh(new T.CircleGeometry(0.112, 64), new T.MeshPhysicalMaterial({ name: 'badge-face', map: face, roughness: 0.15, clearcoat: 1 }), 'badge-face', [0, 0, 0.0155])]);
  const ribG = (c) => { const g = new T.PlaneGeometry(0.06, 0.2, 2, 16); g.translate(0, -0.1, 0); const m = K.mesh(g, new T.MeshPhysicalMaterial({ name: 'ribbon', color: c, side: T.DoubleSide, roughness: 0.35, sheen: 1, sheenColor: new T.Color(0xffffff) }), 'ribbon'); m.base = g.attributes.position.array.slice(); return m; };
  const ribs = [ribG(0xc8322a), ribG(0x1f4fa3)]; ribs[0].position.set(-0.045, -0.09, -0.02); ribs[0].rotation.z = 0.3; ribs[1].position.set(0.045, -0.09, -0.02); ribs[1].rotation.z = -0.3;
  const badge = K.grp('badge-holder', [...ribs, disc], [0, 0.46, 0]);
  const board = K.mesh(K.box(0.42, 0.5, 0.02, 0.02), M.gloss(0xe9e3d8, { roughness: 0.4 }), 'board', [0, 0.4, -0.05]);
  const ring = K.ring(0xf2c14e, { flat: false, r0: 0.13, r1: 0.3, op: 0.75, at: [0, 0.46, -0.03] }), glint = K.sweep(0xffffff, 0.24), tws = [0, 1, 2].map(() => K.star(0xffffff, 0.08, 0));
  const root = K.grp('badge-root', [board, badge, ring, glint, ...tws]);
  return { root, update(t, p, v) {
    const lift = E.in(K.seg(p, 0, 0.08)), stamp = E.in2(K.seg(p, 0.1, 0.24)), z = p < 0.09 ? 0.45 * lift : 0.45 * (1 - stamp);
    badge.position.set(0, 0.46, z); badge.scale.setScalar(1 + 0.6 * (z / 0.45) - 0.08 * K.bump(p, 0.235, 0.3)); badge.rotation.set(0, 0.6 * (z / 0.45), 0.2 * (z / 0.45));
    ring.at(K.seg(p, 0.24, 0.42)); const hit = K.bump(p, 0.235, 0.28); if (hit > 0.1) v.shake = [0.01 * hit * Math.sin(t * 90), 0.008 * hit];
    const fl = 0.3 + K.bump(p, 0.24, 0.7); ribs.forEach((m, j) => { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const y0 = m.base[i * 3 + 1], u = -y0 / 0.2; P.setZ(i, 0.02 * fl * u * Math.sin(u * 6 - t * 8 + j)); } P.needsUpdate = true; m.geometry.computeVertexNormals(); });
    glint.at(K.seg(p, 0.5, 0.68), [-0.13, 0.58, 0.04], [0.13, 0.34, 0.04]);
    tws.forEach((s, i) => { const a = 0.6 + i * 2.1; s.position.set(0.17 * Math.cos(a), 0.46 + 0.17 * Math.sin(a), 0.04); s.material.opacity = K.bump(p, 0.56 + i * 0.07, 0.74 + i * 0.07); s.material.rotation = t; });
  } };
} });

// Wall clock: the hands race forward from ten past ten, the second hand blurring, the clock rocking with the effort; at
// twelve o'clock they stop dead and it rings with a shake
def('clock', { name: 'Wall clock', group: 'idea', dur: 3.2, emotion: 'hands spin', fit: [0.32, 0.4, 0.06], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const dial = K.canvasTex(512, 512, (g, w) => { g.fillStyle = '#fbf8f1'; g.beginPath(); g.arc(256, 256, 256, 0, PI * 2); g.fill(); g.fillStyle = '#1d1a17'; for (let i = 0; i < 60; i++) { const a = (i / 60) * PI * 2, big = i % 5 === 0; g.save(); g.translate(256, 256); g.rotate(a); g.fillRect(-(big ? 5 : 2), -236, big ? 10 : 4, big ? 30 : 14); g.restore(); } g.font = '800 64px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; [['12', 0], ['3', 3], ['6', 6], ['9', 9]].forEach(([s, h]) => { const a = (h / 12) * PI * 2; g.fillText(s, 256 + 170 * Math.sin(a), 256 - 170 * Math.cos(a)); }); });
  const caseM = M.gloss(0xd8342c, { roughness: 0.18, clearcoat: 1 });
  const body = K.grp('clock', [K.mesh(new T.CylinderGeometry(0.2, 0.2, 0.05, 72).rotateX(PI / 2), caseM, 'case'), K.mesh(new T.TorusGeometry(0.2, 0.02, 16, 72), caseM, 'rim'), K.mesh(new T.CircleGeometry(0.185, 72), new T.MeshStandardMaterial({ name: 'dial', map: dial, roughness: 0.4 }), 'dial', [0, 0, 0.026]), K.mesh(new T.CircleGeometry(0.19, 72), M.glass(0xffffff, { opacity: 0.1 }), 'glass', [0, 0, 0.045])]);
  const hand = (L, w, c, z, name) => { const g = K.grp(name, [K.mesh(K.box(w, L, 0.006, w * 0.4).translate(0, L / 2 - 0.02, 0), M.gloss(c, { roughness: 0.25 }), name)], [0, 0, z]); return g; };
  const hourH = hand(0.1, 0.016, 0x1d1a17, 0.031, 'hour-hand'), minH = hand(0.15, 0.011, 0x1d1a17, 0.036, 'minute-hand'), secH = hand(0.16, 0.004, 0xe5483d, 0.04, 'second-hand');
  const cap = K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.012, 20).rotateX(PI / 2), M.metal(C.gold, 0.2), 'cap', [0, 0, 0.044]);
  body.add(hourH, minH, secH, cap);
  const holder = K.grp('clock-holder', [body], [0, 0.4, 0]);
  const rings = [0, 1].map(() => K.ring(0xffd24a, { flat: false, r0: 0.21, r1: 0.36, op: 0.7, at: [0, 0.4, -0.02] })), tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('clock-root', [holder, ...rings, tw]);
  const M0 = PI / 3, H0 = ((10 + 10 / 60) / 12) * PI * 2;
  return { root, update(t, p, v) {
    const k = E.io(K.seg(p, 0.08, 0.72)), turn = 2 * PI * (11 / 6);
    minH.rotation.z = -(M0 + turn * k); hourH.rotation.z = -(H0 + (turn / 12) * k); secH.rotation.z = -(PI * 2 * 14 * k + t * 0.6 * (p > 0.72 || p < 0.08 ? 1 : 0));
    holder.rotation.z = 0.06 * Math.sin(PI * 6 * k) * K.bump(p, 0.08, 0.72) + 0.08 * K.wob(p, 0.72, 0.95, 5);
    const ding = K.bump(p, 0.72, 0.8); holder.scale.setScalar(1 + 0.06 * ding); rings[0].at(K.seg(p, 0.72, 0.88)); rings[1].at(K.seg(p, 0.78, 0.94));
    tw.position.set(0.14, 0.56, 0.06); tw.material.opacity = K.bump(p, 0.74, 0.92); tw.material.rotation = t; if (ding > 0.2) v.shake = [0.006 * ding * Math.sin(t * 80), 0];
  } };
} });

})();
