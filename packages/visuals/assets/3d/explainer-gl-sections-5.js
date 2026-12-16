// explainer-gl-sections-5.js: section starters 36-45: wrench, toolbox, anvil, crystalball, wand, chest, gift, duck, bug,
// robot.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const ramp = (K, stops) => K.canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const beamMat = (K, c, tex) => new K.T.MeshBasicMaterial({ name: 'beam', color: c, alphaMap: tex, transparent: true, opacity: 0, depthWrite: false, side: K.T.DoubleSide });
const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = PI / 2 + (i * PI) / n, r = i % 2 ? ri : ro; if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
const rod = (K, a, b, r, mat, name) => { const { T } = K; const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), L = d.length(); const g = new T.CylinderGeometry(r, r, L, 12); g.translate(0, L / 2, 0); const m = K.mesh(g, mat, name || 'rod'); m.position.copy(A); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); return m; };
// K.ext centres the extrusion on its bounding box; extKeep puts it back where the path drew it.
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(32).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const WR = 'M 0.5 0.03 L 0.15 0.03 Q 0.12 0.1 0.04 0.1 Q -0.07 0.1 -0.11 0.047 L 0.055 0.047 L 0.055 -0.047 L -0.11 -0.047 Q -0.07 -0.1 0.04 -0.1 Q 0.12 -0.1 0.15 -0.03 L 0.5 -0.03 Q 0.535 -0.03 0.535 0 Q 0.535 0.03 0.5 0.03 Z';

// 36 ─ Wrench: grips the nut and turns it a sixth, ratchets back, turns again; the last turn clicks tight with sparks
def('wrench', { name: 'Wrench', group: 'section', dur: 3, emotion: 'grips and turns a nut', fit: [0.46, 0.1, 0.5], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const chrome = M.metal(0xd6dce4, 0.3), steel = M.metal(0x9aa1ab, 0.26), dark = M.gloss(0xd9b48a, { roughness: 0.42, clearcoat: 0.5 });
  const NX = -0.18;
  const plate = K.mesh(K.box(0.62, 0.04, 0.34, 0.014), dark, 'plate', [0, 0.02, 0]);
  const rivets = [[-0.27, -0.13], [0.27, -0.13], [-0.27, 0.13], [0.27, 0.13]].map(([x, z]) => K.mesh(new T.SphereGeometry(0.012, 16, 10), steel, 'rivet', [x, 0.04, z], null, [1, 0.5, 1]));
  const washer = K.mesh(new T.CylinderGeometry(0.066, 0.066, 0.008, 48), steel, 'washer', [NX, 0.044, 0]);
  const nut = K.mesh(new T.CylinderGeometry(0.052, 0.052, 0.05, 6), M.metal(0xc3c9d1, 0.2, { flatShading: true }), 'nut', [NX, 0.073, 0]);
  const bolt = K.grp('bolt', [K.mesh(new T.CylinderGeometry(0.024, 0.024, 0.07, 32), steel, 'shaft', [0, 0.035, 0])], [NX, 0.07, 0]);
  for (let i = 0; i < 3; i++) bolt.add(K.mesh(new T.TorusGeometry(0.024, 0.0035, 6, 32), steel, 'thread', [0, 0.034 + i * 0.013, 0], [PI / 2, 0, 0]));
  const wr = K.mesh(extKeep(K, K.path(WR), 0.026, 0.008, 3, 24), chrome, 'wrench', null, [-PI / 2, 0, 0]);
  const pivot = K.grp('wrench-pivot', [wr], [NX, 0.073, 0]);
  const sp = K.sparks({ n: 30, seed: 36, c: [0xffd27a, 0xffffff, 0xff9a3c], size: 0.024, v: 0.9, spread: 1.4, g: -1.4, life: 0.5, at: [NX, 0.11, 0] });
  const clicks = [0, 1].map(() => K.ring(0xffffff, { r0: 0.06, r1: 0.2, op: 0.7, at: [NX, 0.1, 0] }));
  const glint = K.sweep(0xffffff, 0.22);
  const root = K.grp('wrench-root', [plate, ...rivets, washer, nut, bolt, pivot, sp, ...clicks, glint]);
  const S = PI / 3;
  return { root, update(t, p, v) {
    const pre = 0.14 * K.bump(p, 0, 0.1);
    const t1 = E.io(K.seg(p, 0.08, 0.3)), b1 = E.io(K.seg(p, 0.36, 0.5)), t2 = E.io(K.seg(p, 0.5, 0.72)), b2 = E.io(K.seg(p, 0.8, 0.96));
    pivot.rotation.y = pre - S * t1 + S * b1 - S * t2 + S * b2;
    pivot.position.y = 0.073 + 0.05 * (K.bump(p, 0.36, 0.5) + K.bump(p, 0.8, 0.96));
    nut.rotation.y = -S * (t1 + t2);
    const tight = K.bump(p, 0.72, 0.8);
    sp.at((p - 0.72) * 3); clicks[0].at(K.seg(p, 0.3, 0.42)); clicks[1].at(K.seg(p, 0.72, 0.86));
    glint.at(K.seg(p, 0.9, 1), [NX + 0.18, 0.11, 0.03], [NX + 0.5, 0.11, 0.03]);
    if (tight > 0.05) v.shake = [0.006 * tight * Math.sin(t * 90), 0.004 * tight];
  } };
} });

// 37 ─ Toolbox: the latch flips, the lid swings back with a bounce, three tools rise out and turn, then sink and the lid
// shuts
def('toolbox', { name: 'Toolbox', group: 'section', dur: 3.2, emotion: 'lid opens, tools rise', fit: [0.5, 0.32, 0.2], yaw: -0.45, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const red = M.gloss(C.red, { roughness: 0.22, metalness: 0.2 }), chrome = M.metal(C.chrome, 0.1), dark = M.matte(0x1b1716, 0.85), wood = M.gloss(0x9a5a2c, { roughness: 0.4, clearcoat: 0.6 });
  const W = 0.5, H = 0.2, D = 0.24;
  const body = K.mesh(K.box(W, H, D, 0.02), red, 'body', [0, H / 2, 0]);
  const inside = K.mesh(K.box(W - 0.05, 0.004, D - 0.05, 0.002), dark, 'inside', [0, H + 0.001, 0]);
  const rim = K.mesh(K.box(W + 0.004, 0.012, D + 0.004, 0.004), chrome, 'trim', [0, H - 0.008, 0]);
  const lid = K.grp('lid', [K.mesh(K.box(W + 0.01, 0.05, D + 0.01, 0.02), red, 'lid-shell', [0, 0.025, D / 2 + 0.005])], [0, H, -D / 2 - 0.005]);
  const handle = K.mesh(K.tube([[-0.13, 0.05, 0], [-0.12, 0.11, 0], [0.12, 0.11, 0], [0.13, 0.05, 0]], 0.011, 40, 10), chrome, 'handle'); handle.position.z = D / 2 + 0.005; lid.add(handle);
  const latch = K.grp('latch', [K.mesh(K.box(0.06, 0.06, 0.012, 0.005), chrome, 'latch-plate', [0, 0.03, 0])], [0, H - 0.035, D / 2 + 0.012]);
  const sd = K.grp('screwdriver', [K.mesh(new T.CylinderGeometry(0.022, 0.025, 0.1, 8), M.gloss(C.yellow, { roughness: 0.25, flatShading: true }), 'sd-handle', [0, 0.05, 0]), K.mesh(new T.CylinderGeometry(0.012, 0.016, 0.02, 20), chrome, 'sd-ferrule', [0, 0.11, 0]), K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.12, 16), chrome, 'sd-shaft', [0, 0.18, 0]), K.mesh(K.box(0.014, 0.024, 0.004, 0.001), chrome, 'sd-tip', [0, 0.25, 0])]);
  const hm = K.grp('hammer', [K.mesh(new T.CylinderGeometry(0.012, 0.014, 0.2, 16), wood, 'hm-handle', [0, 0.1, 0]), K.mesh(K.box(0.11, 0.035, 0.035, 0.008), chrome, 'hm-head', [0.01, 0.215, 0])]);
  const mw = K.grp('mini-wrench', [K.mesh(K.ext(K.path(WR, 0.42), 0.012, 0.004, 2, 16), chrome, 'mw', [0, 0.046, 0], [0, 0, PI / 2])]);
  const tools = [hm, sd, mw]; tools.forEach((g, i) => { g.position.set(-0.14 + i * 0.14, 0.05, 0); });
  const tw = K.star(0xfff1c0, 0.2, 0);
  const root = K.grp('toolbox', [body, inside, rim, lid, latch, ...tools, tw]);
  return { root, update(t, p) {
    latch.rotation.x = 1.7 * E.out(K.seg(p, 0.04, 0.14)) * (1 - E.out(K.seg(p, 0.95, 1)));
    const open = E.back(K.seg(p, 0.12, 0.32), 1.6) * (1 - E.in(K.seg(p, 0.86, 0.95)));
    lid.rotation.x = -1.95 * open;
    tools.forEach((g, i) => {
      const k = E.back(K.seg(p, 0.28 + i * 0.06, 0.46 + i * 0.06), 1.4) * (1 - E.in(K.seg(p, 0.76, 0.86)));
      g.visible = k > 0.01; g.scale.setScalar(0.4 + 0.6 * Math.min(1, k));
      g.position.y = 0.05 + 0.26 * k + 0.012 * Math.sin(t * 3 + i) * k; g.rotation.set(0, 0.5 * t + i * 1.2, (i - 1) * -0.28 * k);
    });
    tw.position.set(0.0, 0.62, 0.05); tw.material.opacity = K.bump(p, 0.55, 0.75); tw.material.rotation = t;
  } };
} });

// 38 ─ Anvil: rises with a tremble, hangs, then drops; THUD: the ground cracks, dust and chips fly, sparks, a shockwave and a
// hard shake, two small bounces
def('anvil', { name: 'Anvil', group: 'section', dur: 2.8, emotion: 'drops, thud, dust', fit: [0.5, 0.26, 0.16], yaw: -0.5, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const iron = M.metal(0x5a606b, 0.4), polish = M.metal(0xe2e6ec, 0.16);
  const prof = 'M -0.15 0 L 0.15 0 L 0.12 0.035 L 0.075 0.055 L 0.062 0.15 L 0.19 0.188 L 0.26 0.232 L 0.26 0.29 L -0.11 0.29 Q -0.27 0.28 -0.34 0.236 Q -0.22 0.2 -0.09 0.19 L -0.062 0.15 L -0.075 0.055 L -0.12 0.035 Z';
  const anvil = K.grp('anvil', [K.mesh(extKeep(K, K.path(prof), 0.15, 0.01, 3, 24), iron, 'anvil-body', [0, 0.01, 0]), K.mesh(K.box(0.36, 0.008, 0.155, 0.003), polish, 'face', [0.075, 0.313, 0]), K.mesh(K.box(0.022, 0.004, 0.022, 0.001), M.gloss(0x111214), 'hardy-hole', [0.2, 0.318, 0])]);
  const crackTex = K.canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(40,30,22,0.75)'; g.lineCap = 'round'; const r = K.rng(8); for (let i = 0; i < 9; i++) { let a = (i / 9) * PI * 2 + r() * 0.4, x = w / 2, y = h / 2; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 6; j++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * (12 + r() * 10); y += Math.sin(a) * (12 + r() * 10); g.lineTo(x, y); g.lineWidth = 4 - j * 0.5; } g.stroke(); } });
  const crack = K.mesh(new T.PlaneGeometry(0.9, 0.9), new T.MeshBasicMaterial({ name: 'crack', map: crackTex, transparent: true, opacity: 0, depthWrite: false }), 'crack', [0, 0.002, 0], [-PI / 2, 0, 0]);
  const dust = K.puff({ n: 10, seed: 38, c: 0xb9ab98, size: 0.22, up: 0.14, w: 1.1, life: 1.2, op: 0.55, at: [0, 0.02, 0] });
  const chips = K.bits({ n: 18, seed: 9, geo: new T.DodecahedronGeometry(1, 0), mat: [M.gloss(0x8a7d6b, { roughness: 0.6 })], v: 1.2, spread: 1.4, g: -3, size: 0.018, life: 0.9, spin: 10, at: [0, 0.02, 0], floor: 0 });
  const sp = K.sparks({ n: 24, seed: 3, c: [0xffd27a, 0xff9a3c, 0xffffff], size: 0.022, v: 1.4, spread: 1.6, g: -2, life: 0.45, at: [0, 0.02, 0] });
  const wave = K.ring(0xffffff, { r0: 0.2, r1: 0.75, op: 0.6, at: [0, 0.004, 0] });
  const streaks = [-0.12, 0.05, 0.18].map((x) => K.mesh(K.box(0.008, 0.3, 0.008, 0.003), M.add(0xffffff, 0), 'speed-line', [x, 0.5, 0.08]));
  const root = K.grp('anvil-root', [crack, anvil, dust, chips, sp, wave, ...streaks]);
  return { root, update(t, p, v) {
    const H = 0.5, up = E.io(K.seg(p, 0.02, 0.18)), fall = E.in2(K.seg(p, 0.26, 0.38)), land = K.seg(p, 0.38, 0.7);
    const y = H * up * (1 - fall) + (land > 0 ? 0.05 * Math.abs(Math.sin(PI * 2 * land)) * Math.pow(1 - land, 2) : 0);
    anvil.position.set(0.008 * K.bump(p, 0.16, 0.26) * Math.sin(t * 40), y + 0.01, 0);
    anvil.rotation.z = 0.06 * K.bump(p, 0.04, 0.26) * Math.sin(t * 6);
    K.sq(anvil, 1 - 0.14 * K.bump(p, 0.38, 0.44) + 0.08 * K.bump(p, 0.3, 0.385));
    const a = (p - 0.38) * 2.8; dust.at(a); chips.at(a); sp.at(a); wave.at(K.seg(p, 0.38, 0.62));
    crack.material.opacity = K.seg(p, 0.38, 0.4) * (1 - K.seg(p, 0.85, 1));
    const fs = K.bump(p, 0.27, 0.39); streaks.forEach((s, i) => { s.material.opacity = 0.55 * fs; s.position.y = y + 0.45 + 0.05 * i; });
    const hit = a >= 0 && a < 0.5 ? Math.pow(1 - a / 0.5, 2) : 0; if (hit > 0) v.shake = [0.045 * hit * Math.sin(t * 95), 0.03 * hit * Math.cos(t * 80)];
    if (v.shadow) { v.shadow.scale.setScalar(1 - 0.5 * (y / H)); v.shadow.material.opacity = 0.5 * (1 - 0.6 * (y / H)); }
  } };
} });

// 39 ─ Crystal ball: mist drifts inside, then swirls faster and gathers; a glowing star forms at the centre, light washes the
// gold stand, sparkles rise
def('crystalball', { name: 'Crystal ball', group: 'section', dur: 3.2, emotion: 'mist swirls, a vision forms', fit: [0.46, 0.34, 0.12], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(C.gold, 0.14), velvet = M.gloss(0x5b2a86, { roughness: 0.65, sheen: 1, sheenColor: new T.Color(0xd9a8ff), clearcoat: 0.2 });
  const stand = K.mesh(K.lathe([0, 0, 0.19, 0, 0.2, 0.018, 0.175, 0.045, 0.115, 0.065, 0.095, 0.11, 0.115, 0.15, 0.13, 0.17, 0, 0.17], 64), gold, 'stand');
  const cushion = K.mesh(new T.TorusGeometry(0.1, 0.026, 16, 48), velvet, 'cushion', [0, 0.172, 0], [PI / 2, 0, 0]);
  const claws = [0, 1, 2].map((i) => { const a = (i / 3) * PI * 2 + 0.5, P = (r, y) => [r * Math.cos(a), y, r * Math.sin(a)]; return K.mesh(K.tube([P(0.12, 0.165), P(0.165, 0.22), P(0.197, 0.28), P(0.194, 0.315)], 0.011, 24, 8), gold, 'claw'); });
  const R = 0.19, cy = 0.35;
  const depth = K.mesh(new T.SphereGeometry(R * 0.96, 48, 32), new T.MeshBasicMaterial({ name: 'ball-depth', color: 0x1b0d36, transparent: true, opacity: 0.55, depthWrite: false }), 'ball-depth', [0, cy, 0]);
  const ball = K.mesh(new T.SphereGeometry(R, 64, 48), M.glass(0xe9e2ff, { opacity: 0.2, envMapIntensity: 3 }), 'ball', [0, cy, 0]); ball.renderOrder = 4;
  const cols = [0xb06bff, 0x5fb8ff, 0xff7ad9], mist = [];
  for (let i = 0; i < 9; i++) { const g = K.glow(cols[i % 3], 0.15 + 0.04 * (i % 3), 0); g.r = 0.05 + 0.08 * (((i * 37) % 10) / 10); g.ph = i * 0.7; g.h = ((i * 53) % 10) / 10 - 0.5; mist.push(g); }
  const visTex = K.canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,240,190,0.9)'); gr.addColorStop(0.35, 'rgba(255,200,120,0.35)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#fffbe8'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + (i * PI) / 5, r = i % 2 ? 22 : 62; g.lineTo(w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a)); } g.closePath(); g.fill(); });
  const visM = new T.MeshBasicMaterial({ name: 'vision', map: visTex, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
  const vision = K.mesh(new T.PlaneGeometry(0.24, 0.24), visM, 'vision', [0, cy, 0.03]);
  const halo = K.glow(0xc89bff, 0.95, 0); halo.position.set(0, cy, -0.05);
  const lamp = K.light(0xb47bff, 0, 1.4, [0, cy, 0.1]);
  const sp = K.sparks({ n: 30, seed: 39, c: [0xffffff, 0xd9b8ff, 0x9fe7ff], size: 0.024, v: 0.45, spread: 2, g: 0.25, life: 1.1, at: [0, cy, 0] });
  const root = K.grp('crystalball', [stand, cushion, ...claws, depth, ...mist, vision, ball, halo, lamp, sp]);
  return { root, update(t, p) {
    const swirl = E.io(K.seg(p, 0.1, 0.6)), form = E.out(K.seg(p, 0.42, 0.6)) * (1 - E.io(K.seg(p, 0.9, 1))), glowUp = 0.25 + 0.75 * form;
    mist.forEach((g, i) => { const a = g.ph + 0.6 * t + 10 * swirl * (i % 2 ? 1 : 1.3), r = g.r * (1 - 0.55 * form); g.position.set(r * Math.cos(a), cy + g.h * 0.16 * (1 - 0.5 * form) + 0.01 * Math.sin(t * 1.3 + i), r * Math.sin(a)); g.material.opacity = (0.35 + 0.45 * K.bump(p, 0.1, 0.7)) * (0.6 + 0.4 * Math.sin(t * 2 + i)); });
    visM.opacity = form * (0.85 + 0.15 * Math.sin(t * 5)); vision.scale.setScalar(0.5 + 0.5 * form + 0.12 * K.bump(p, 0.5, 0.62)); vision.rotation.z = 0.4 * (1 - form) + 0.05 * Math.sin(t);
    halo.material.opacity = 0.2 * glowUp + 0.5 * K.bump(p, 0.48, 0.66); lamp.intensity = 3 * glowUp;
    depth.material.opacity = 0.55 - 0.15 * form;
    sp.at((p - 0.5) * 3.2);
  } };
} });

// 40 ─ Magic wand: taps the brim of an upturned top hat twice; on the second tap sparkles burst out with a puff, and a
// glowing star rises, spins and hovers, then sinks back
def('wand', { name: 'Magic wand', group: 'section', dur: 3, emotion: 'taps the hat, sparkles burst', fit: [0.5, 0.34, 0.14], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const black = M.gloss(0x141418, { roughness: 0.22 }), white = M.gloss(0xf7f4ee, { roughness: 0.18 }), band = M.gloss(C.red, { roughness: 0.3 });
  const hp = [0, 0, 0.2, 0, 0.215, 0.008, 0.2, 0.016, 0.13, 0.022, 0.12, 0.03, 0.125, 0.3, 0.13, 0.31, 0, 0.31];
  const hat = K.grp('top-hat', [K.mesh(K.lathe(hp, 64), black, 'hat'), K.mesh(new T.CylinderGeometry(0.1235, 0.1215, 0.045, 64, 1, true), band, 'band', [0, 0.06, 0]), K.mesh(new T.CircleGeometry(0.118, 48), M.matte(0x050506, 0.9), 'hat-opening', [0, -0.001, 0], [PI / 2, 0, 0])]);
  hat.rotation.x = PI; hat.position.set(-0.1, 0.31, 0);
  const wand = K.grp('wand', [K.mesh(new T.CylinderGeometry(0.011, 0.012, 0.3, 24).rotateZ(PI / 2).translate(-0.19, 0, 0), black, 'wand-body'), K.mesh(new T.CylinderGeometry(0.0115, 0.0115, 0.045, 24).rotateZ(PI / 2).translate(-0.3625, 0, 0), white, 'wand-tip'), K.mesh(new T.CylinderGeometry(0.013, 0.013, 0.045, 24).rotateZ(PI / 2).translate(-0.0175, 0, 0), white, 'wand-end')], [0.32, 0.6, 0.04]);
  const tipGlow = K.glow(0xfff1c0, 0.12, 0);
  const starM = M.gloss(C.yellow, { roughness: 0.15, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 0.6 });
  const star = K.mesh(K.ext(starShape(T, 0.075, 0.032), 0.024, 0.01, 3, 4), starM, 'star');
  const sGlow = K.glow(0xffe08a, 0.55, 0), sLight = K.light(0xffd27a, 0, 1.5);
  const sp = K.sparks({ n: 70, seed: 40, c: [0xffd166, 0xff7ad9, 0x7fd6ff, 0xffffff], size: 0.03, v: 1.3, spread: 0.9, g: -1, life: 1, dir: [0, 1, 0], at: [-0.1, 0.33, 0] });
  const poof = K.puff({ n: 7, seed: 4, c: 0xf4f0ff, size: 0.16, up: 0.25, w: 0.4, life: 0.9, op: 0.6, at: [-0.1, 0.34, 0] });
  const ring = K.ring(0xffe08a, { r0: 0.1, r1: 0.34, op: 0.8, at: [-0.1, 0.315, 0] });
  const root = K.grp('wand-root', [hat, wand, tipGlow, star, sGlow, sLight, sp, poof, ring]);
  const tip = new T.Vector3();
  return { root, update(t, p) {
    wand.rotation.z = 0.5 + 0.38 * (K.bump(p, 0.08, 0.17) + K.bump(p, 0.19, 0.28)) - 0.15 * K.bump(p, 0.28, 0.42) + 0.04 * Math.sin(t * 2);
    tip.set(-0.385, 0, 0); wand.localToWorld(tip); tipGlow.position.copy(tip); tipGlow.material.opacity = 0.9 * (K.bump(p, 0.12, 0.17) + K.bump(p, 0.23, 0.29));
    const a = (p - 0.27) * 3; sp.at(a); poof.at(a); ring.at(K.seg(p, 0.27, 0.45));
    const rise = E.back(K.seg(p, 0.29, 0.5), 1.6) * (1 - E.in(K.seg(p, 0.84, 0.97)));
    star.visible = rise > 0.01; star.position.set(-0.1, 0.24 + 0.36 * rise + 0.015 * Math.sin(t * 3), 0); star.rotation.set(0, PI * 3 * E.out(K.seg(p, 0.29, 0.6)) + 0.6 * t, 0.15 * Math.sin(t * 2));
    starM.emissiveIntensity = 0.5 + 1.4 * K.bump(p, 0.4, 0.62);
    sGlow.position.copy(star.position); sGlow.material.opacity = 0.75 * rise; sLight.position.copy(star.position); sLight.intensity = 2 * rise;
  } };
} });

// 41 ─ Treasure chest: the lock rattles and the lid creaks twice, then it swings open; gold light pours up through the
// opening over coins and gems, sparkles drift up, then the lid thumps shut
def('chest', { name: 'Treasure chest', group: 'section', dur: 3.2, emotion: 'creaks open, gold light', fit: [0.5, 0.3, 0.2], yaw: -0.45, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x8a4a22, { roughness: 0.36, clearcoat: 0.7, side: T.DoubleSide }), gold = M.metal(C.gold, 0.14), dark = M.matte(0x150c06, 0.9);
  const W = 0.48, H = 0.22, D = 0.28;
  const body = K.mesh(K.box(W, H, D, 0.014), wood, 'body', [0, H / 2, 0]);
  const inside = K.mesh(K.box(W - 0.04, 0.004, D - 0.04, 0.002), dark, 'inside', [0, H + 0.001, 0]);
  const bands = [-0.16, 0.16].map((x) => K.mesh(K.box(0.034, H + 0.006, D + 0.008, 0.004), gold, 'band', [x, H / 2, 0]));
  const lock = K.grp('lock', [K.mesh(K.box(0.07, 0.085, 0.014, 0.006), gold, 'lock-plate'), K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.004, 16).rotateX(PI / 2), dark, 'keyhole', [0, 0.008, 0.008]), K.mesh(K.box(0.005, 0.016, 0.004, 0.001), dark, 'keyhole-slot', [0, -0.006, 0.008])], [0, H - 0.04, D / 2 + 0.007]);
  const lidG = new T.CylinderGeometry(D / 2, D / 2, W, 48, 1, false, 0, PI); lidG.rotateZ(PI / 2);
  const lid = K.grp('lid', [K.mesh(lidG, wood, 'lid', [0, 0, D / 2])], [0, H, -D / 2]);
  [-0.16, 0.16].forEach((x) => lid.add(K.mesh(new T.TorusGeometry(D / 2 + 0.004, 0.012, 10, 48, PI), gold, 'lid-band', [x, 0, D / 2], [0, PI / 2, 0])));
  const r = K.rng(42), coinG = new T.CylinderGeometry(0.028, 0.028, 0.007, 32), coins = [];
  for (let i = 0; i < 16; i++) coins.push(K.mesh(coinG, gold, 'coin', [(r() - 0.5) * (W - 0.1), H + 0.008 + r() * 0.02, (r() - 0.5) * (D - 0.1)], [(r() - 0.5) * 0.6, r() * 3, (r() - 0.5) * 0.6]));
  const gems = [C.red, C.blue, C.green].map((c, i) => K.mesh(new T.OctahedronGeometry(0.028, 0), M.gem(c), 'gem', [-0.11 + i * 0.11, H + 0.03, 0.03 * (i - 1)]));
  const bt = ramp(K, [[0, '#000000'], [0.65, '#7a7a7a'], [1, '#ffffff']]);
  const rays = [0, 1, 2, 3].map((i) => K.mesh(new T.PlaneGeometry(0.36, 0.62).translate(0, 0.31, 0), beamMat(K, 0xffd27a, bt), 'light-ray', [0, H + 0.01, 0], [0, (i * PI) / 4, 0]));
  const glow = K.glow(0xffc84a, 0.8, 0); glow.position.set(0, H + 0.08, 0);
  const lamp = K.light(0xffc060, 0, 1.6, [0, H + 0.12, 0.05]);
  const sp = K.sparks({ n: 36, seed: 41, c: [0xffe08a, 0xffffff, 0xffc84a], size: 0.026, v: 0.35, spread: 1.4, g: 0.35, life: 1.6, dir: [0, 1, 0], at: [0, H + 0.03, 0] });
  const tws = [0, 1].map(() => K.star(0xffffff, 0.15, 0));
  const chest = K.grp('chest', [body, inside, ...bands, lock, lid, ...coins, ...gems]);
  const root = K.grp('chest-root', [chest, ...rays, glow, lamp, sp, ...tws]);
  return { root, update(t, p) {
    lock.rotation.z = 0.25 * K.wob(p, 0.02, 0.18, 4);
    chest.position.x = 0.004 * K.bump(p, 0.02, 0.16) * Math.sin(t * 60);
    const creak = 0.08 * (K.bump(p, 0.06, 0.11) + K.bump(p, 0.12, 0.17));
    const open = E.back(K.seg(p, 0.18, 0.4), 1.3) * (1 - E.in(K.seg(p, 0.82, 0.94)));
    lid.rotation.x = -(creak + 1.9 * open);
    const light = E.out(K.seg(p, 0.22, 0.48)) * (1 - K.seg(p, 0.8, 0.9));
    rays.forEach((m, i) => { m.scale.set(1, Math.max(0.001, light), 1); m.material.opacity = 0.5 * light * (0.85 + 0.15 * Math.sin(t * 3 + i)); m.rotation.y = (i * PI) / 4 + 0.2 * t; });
    glow.material.opacity = 0.8 * light; lamp.intensity = 3 * light;
    sp.at((p - 0.3) * 3.2);
    tws.forEach((s, i) => { const c = coins[3 + i * 5].position; s.position.set(c.x, c.y + 0.02, c.z + 0.02); s.material.opacity = K.bump(p, 0.45 + i * 0.12, 0.6 + i * 0.12); s.material.rotation = t + i; });
    K.sq(chest, 1 - 0.04 * K.bump(p, 0.93, 1));
  } };
} });

// 42 ─ Gift box: it wiggles, the bow unties and its tails slip off, the lid pops up spinning; confetti and light burst out
// and a star rises; then the lid comes back down and the bow ties itself again
def('gift', { name: 'Gift box', group: 'section', dur: 3, emotion: 'ribbon unties, lid pops', fit: [0.46, 0.32, 0.14], yaw: -0.45, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const paper = M.gloss(0xd8342c, { roughness: 0.25 }), rib = M.gloss(0xf6c445, { roughness: 0.18, metalness: 0.35 });
  const S = 0.3, Hb = 0.22, LH = 0.06;
  const box = K.grp('box', [K.mesh(K.box(S, Hb, S, 0.01), paper, 'box', [0, Hb / 2, 0]), K.mesh(K.box(0.05, Hb + 0.002, S + 0.004, 0.003), rib, 'ribbon', [0, Hb / 2, 0]), K.mesh(K.box(S + 0.004, Hb + 0.002, 0.05, 0.003), rib, 'ribbon', [0, Hb / 2, 0]), K.mesh(K.box(S - 0.02, 0.004, S - 0.02, 0.002), M.matte(0x2a0c0a, 0.9), 'inside', [0, Hb + 0.001, 0])]);
  const lid = K.grp('lid', [K.mesh(K.box(S + 0.024, LH, S + 0.024, 0.012), paper, 'lid', [0, LH / 2, 0]), K.mesh(K.box(0.052, LH + 0.004, S + 0.028, 0.004), rib, 'lid-ribbon', [0, LH / 2, 0]), K.mesh(K.box(S + 0.028, LH + 0.004, 0.052, 0.004), rib, 'lid-ribbon', [0, LH / 2, 0])], [0, Hb - 0.01, 0]);
  const loopG = new T.TorusGeometry(0.055, 0.016, 14, 40);
  const bow = K.grp('bow', [K.mesh(loopG, rib, 'bow-loop', [-0.05, 0.035, 0], [0, 0, 0.5], [1, 0.62, 0.5]), K.mesh(loopG, rib, 'bow-loop', [0.05, 0.035, 0], [0, 0, -0.5], [1, 0.62, 0.5]), K.mesh(new T.SphereGeometry(0.024, 20, 14), rib, 'bow-knot', [0, 0.02, 0])], [0, LH + 0.002, 0]);
  const tails = [-1, 1].map((s) => K.mesh(K.box(0.035, 0.004, 0.11, 0.002), rib, 'bow-tail', [s * 0.035, LH + 0.004, 0.06], [0, s * 0.5, 0]));
  lid.add(bow, ...tails);
  const star = K.mesh(K.ext(starShape(T, 0.07, 0.03), 0.022, 0.009, 3, 4), M.gloss(C.yellow, { roughness: 0.15, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 1 }), 'star');
  const glow = K.glow(0xffe08a, 0.7, 0), lamp = K.light(0xffd27a, 0, 1.6, [0, Hb + 0.1, 0.05]);
  const cm = [C.red, C.yellow, C.blue, C.green, C.purple].map((c) => M.gloss(c, { side: T.DoubleSide }));
  const conf = K.bits({ n: 45, seed: 42, geo: new T.PlaneGeometry(1, 0.5), mat: cm, v: 1.4, spread: 1, g: -1.6, size: 0.032, life: 1.4, spin: 10, dir: [0, 1, 0], at: [0, Hb + 0.02, 0] });
  const sp = K.sparks({ n: 30, seed: 7, c: [0xffffff, 0xffe08a], size: 0.026, v: 1, spread: 1, g: -0.6, life: 0.8, at: [0, Hb + 0.02, 0] });
  const root = K.grp('gift', [box, lid, star, glow, lamp, conf, sp]);
  return { root, update(t, p) {
    const wig = K.bump(p, 0, 0.12); box.rotation.y = 0.12 * wig * Math.sin(t * 30); K.sq(box, 1 - 0.06 * wig);
    const untie = E.in(K.seg(p, 0.1, 0.26)), retie = E.back(K.seg(p, 0.9, 1), 2), bs = Math.max(0.001, (1 - untie) + retie * (p > 0.9 ? 1 : 0));
    bow.scale.setScalar(Math.min(1, bs)); bow.rotation.y = 2.5 * untie * (1 - retie);
    tails.forEach((tl, i) => { tl.scale.setScalar(Math.max(0.001, Math.min(1, 1 - K.seg(p, 0.14, 0.26) + retie))); tl.position.x = (i ? 1 : -1) * (0.035 + 0.06 * K.seg(p, 0.14, 0.26) * (1 - retie)); });
    const pop = E.out(K.seg(p, 0.27, 0.42)) * (1 - E.in2(K.seg(p, 0.8, 0.92)));
    lid.position.y = Hb - 0.01 + 0.3 * pop + 0.012 * Math.sin(t * 3) * pop; lid.rotation.set(0.45 * pop, 1.4 * pop, -0.25 * pop);
    const burst = (p - 0.29) * 3; conf.at(burst); sp.at(burst);
    const rise = E.back(K.seg(p, 0.32, 0.5), 1.5) * (1 - E.in(K.seg(p, 0.74, 0.84)));
    star.visible = rise > 0.01; star.position.set(0, Hb - 0.05 + 0.24 * rise, 0); star.rotation.y = PI * 2 * E.out(K.seg(p, 0.32, 0.7)) + 0.5 * t;
    glow.position.set(0, Hb + 0.06 + 0.1 * rise, 0); glow.material.opacity = 0.8 * Math.max(rise, K.bump(p, 0.27, 0.4)); lamp.intensity = 2.5 * rise;
  } };
} });

// 43 ─ Rubber duck: squashes, then SQUEAKS (beak opens, it stretches, rings pop), bobs on the water with ripples, blinks
// twice
def('duck', { name: 'Rubber duck', group: 'section', dur: 2.8, emotion: 'squeaks, bobs, blinks', fit: [0.44, 0.2, 0.22], yaw: -0.75, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const yel = M.gloss(0xffcc1f, { roughness: 0.16 }), ora = M.gloss(0xff7a1a, { roughness: 0.22 }), blk = M.gloss(0x0d0d10, { roughness: 0.05 }), wht = M.gloss(0xffffff, { roughness: 0.05 });
  const water = K.mesh(new T.CylinderGeometry(0.34, 0.34, 0.014, 72), M.gloss(0x5fb6ff, { roughness: 0.04, transparent: true, opacity: 0.55 }), 'water', [0, 0.007, 0]);
  const body = K.mesh(new T.SphereGeometry(0.14, 48, 32), yel, 'body', [0, 0.1, 0], null, [1.28, 0.78, 1]);
  const tail = K.mesh(new T.ConeGeometry(0.05, 0.1, 24), yel, 'tail', [-0.17, 0.15, 0], [0, 0, 0.9]);
  const wings = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.07, 24, 16), yel, 'wing', [-0.02, 0.12, s * 0.112], [0, 0, -0.3], [1.3, 0.55, 0.45]));
  const head = K.grp('head', [K.mesh(new T.SphereGeometry(0.095, 40, 28), yel, 'head')], [0.09, 0.25, 0]);
  const beakU = K.mesh(new T.SphereGeometry(0.05, 24, 16), ora, 'beak', [0.085, -0.008, 0], null, [1.25, 0.32, 0.9]);
  const beakL = K.grp('beak-lower', [K.mesh(new T.SphereGeometry(0.045, 24, 16), ora, 'beak-lower', [0.04, 0, 0], null, [1.1, 0.28, 0.8])], [0.05, -0.024, 0]);
  const eyes = [-1, 1].map((s) => K.grp('eye', [K.mesh(new T.SphereGeometry(0.017, 16, 12), blk, 'eye'), K.mesh(new T.SphereGeometry(0.006, 10, 8), wht, 'eye-glint', [0.008, 0.007, s * 0.006])], [0.06, 0.03, s * 0.055]));
  head.add(beakU, beakL, ...eyes);
  const duck = K.grp('duck', [body, tail, ...wings, head]);
  const ripples = [0, 1, 2].map(() => K.ring(0xffffff, { r0: 0.15, r1: 0.36, op: 0.55, at: [0, 0.016, 0] }));
  const squeaks = [0, 1].map(() => K.ring(0xffffff, { flat: false, r0: 0.02, r1: 0.12, op: 0.8, at: [0.3, 0.25, 0] }));
  const sp = K.sparks({ n: 14, seed: 43, c: [0xffffff, 0xffe08a], size: 0.022, v: 0.6, spread: 0.8, g: -0.5, life: 0.5, dir: [1, 0.6, 0], at: [0.3, 0.25, 0] });
  const root = K.grp('duck-root', [water, duck, ...ripples, ...squeaks, sp]);
  return { root, update(t, p) {
    const sq = K.bump(p, 0, 0.14), st = K.bump(p, 0.12, 0.26);
    K.sq(duck, 1 - 0.14 * sq + 0.12 * st);
    beakL.rotation.z = -0.55 * K.bump(p, 0.12, 0.28); head.rotation.z = 0.25 * st;
    squeaks.forEach((r, i) => r.at(K.seg(p, 0.14 + i * 0.06, 0.34 + i * 0.06))); sp.at((p - 0.15) * 2.8);
    const bob = K.seg(p, 0.26, 0.9), env = Math.sin(PI * bob);
    duck.position.set(0.02 * Math.sin(PI * 2 * bob) * env, 0.014 * Math.sin(PI * 6 * bob) * env, 0);
    duck.rotation.set(0.06 * Math.sin(PI * 4 * bob) * env, 0, 0.09 * Math.sin(PI * 6 * bob + 1) * env);
    ripples.forEach((r, i) => r.at(K.seg(p, 0.28 + i * 0.2, 0.55 + i * 0.2)));
    const blink = Math.max(K.bump(p, 0.5, 0.55), K.bump(p, 0.7, 0.75)); eyes.forEach((e) => { e.scale.y = Math.max(0.08, 1 - blink); });
    wings.forEach((w, i) => { w.rotation.x = (i ? -1 : 1) * 0.3 * st; });
  } };
} });

// 44 ─ Beetle: scuttles a quick loop on six legs, stops, twitches its antennae, then flips onto its back with legs
// waving and dizzy stars; then it rights itself
def('bug', { name: 'Beetle', group: 'section', dur: 3.2, emotion: 'scuttles round, flips over', fit: [0.44, 0.1, 0.42], yaw: -0.4, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const shellM = M.gloss(0x1d8a55, { roughness: 0.12, metalness: 0.35, iridescence: 1, iridescenceIOR: 1.8 }), dark = M.gloss(0x141418, { roughness: 0.3 }), legM = M.gloss(0x1c1c22, { roughness: 0.35 });
  const shell = K.mesh(new T.SphereGeometry(0.12, 48, 24, 0, PI * 2, 0, PI / 2), shellM, 'elytra', [-0.02, 0.05, 0], null, [1.4, 0.8, 1]);
  const belly = K.mesh(new T.SphereGeometry(0.12, 32, 16), dark, 'belly', [-0.02, 0.05, 0], null, [1.35, 0.32, 0.95]);
  const seamPts = []; for (let i = 0; i < 12; i++) { const u = -0.98 + (1.96 * i) / 11; seamPts.push([-0.02 + 0.168 * u, 0.05 + 0.096 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.002, 0]); }
  const seam = K.mesh(K.tube(seamPts, 0.004, 40, 6), dark, 'seam');
  const thorax = K.mesh(new T.SphereGeometry(0.065, 32, 20), shellM, 'thorax', [0.15, 0.06, 0], null, [0.8, 0.62, 1.1]);
  const head = K.mesh(new T.SphereGeometry(0.042, 24, 16), dark, 'head', [0.215, 0.055, 0]);
  const eyes = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.012, 12, 8), M.gloss(0xffffff, { roughness: 0.05 }), 'eye', [0.24, 0.07, s * 0.025]));
  const ant = [-1, 1].map((s) => K.grp('antenna', [K.mesh(K.tube([[0, 0, 0], [0.04, 0.03, s * 0.02], [0.08, 0.05, s * 0.05]], 0.0035, 20, 6), legM, 'antenna-stalk'), K.mesh(new T.SphereGeometry(0.008, 10, 8), legM, 'antenna-tip', [0.08, 0.05, s * 0.05])], [0.245, 0.08, s * 0.015]));
  const legs = []; [[0.1, 1], [0.0, -1], [-0.1, 1], [0.1, -1], [0.0, 1], [-0.1, -1]].forEach(([x, s], i) => { const g = K.grp('leg', [rod(K, [0, 0, 0], [0, 0.03, s * 0.08], 0.008, legM, 'femur'), rod(K, [0, 0.03, s * 0.08], [0, -0.04, s * 0.13], 0.006, legM, 'tibia')], [x, 0.04, s * 0.06]); g.ph = i < 3 ? 0 : PI; g.s = s; legs.push(g); });
  const inner = K.grp('beetle', [shell, belly, seam, thorax, head, ...eyes, ...ant, ...legs], [0, -0.07, 0]);
  const roll = K.grp('roll', [inner], [0, 0.07, 0]);
  const bug = K.grp('bug', [roll]);
  const stars = [0, 1, 2].map(() => K.star(0xffd23a, 0.06, 0));
  const ring = K.ring(0xffffff, { r0: 0.1, r1: 0.32, op: 0.6 });
  const root = K.grp('bug-root', [bug, ...stars, ring]);
  const R = 0.15;
  return { root, update(t, p) {
    const phi = 2 * PI * E.io(K.seg(p, 0.02, 0.36));
    bug.position.set(R * Math.sin(phi), 0, -R + R * Math.cos(phi)); bug.rotation.y = phi;
    const run = K.bump(p, 0.0, 0.38) > 0 ? 1 : 0, flip = E.io(K.seg(p, 0.42, 0.54)), back = E.io(K.seg(p, 0.82, 0.94));
    const air = K.seg(p, 0.54, 0.82) > 0 && back < 1 ? 1 : 0;
    legs.forEach((g) => { const ph = t * 26 + g.ph; g.rotation.y = run * 0.4 * Math.sin(ph) + air * 0.5 * Math.sin(t * 30 + g.ph * 1.7); g.rotation.x = g.s * (run * 0.15 * Math.max(0, Math.cos(ph)) + air * 0.3 * Math.sin(t * 24 + g.ph)); });
    ant.forEach((a, i) => { a.rotation.y = 0.25 * Math.sin(t * 9 + i) * (K.bump(p, 0.36, 0.44) > 0 ? 1.5 : 0.4); });
    roll.rotation.x = PI * flip + PI * back;
    roll.position.y = 0.07 + 0.12 * Math.sin(PI * K.seg(p, 0.42, 0.54)) + 0.1 * Math.sin(PI * K.seg(p, 0.82, 0.94)) + 0.01 * (flip - back) + 0.006 * run * Math.abs(Math.sin(t * 26));
    ring.position.set(bug.position.x, 0.004, bug.position.z); ring.at(K.seg(p, 0.53, 0.7));
    stars.forEach((s, i) => { const a = t * 4 + (i * 2 * PI) / 3; s.position.set(bug.position.x + 0.09 * Math.cos(a), 0.2, bug.position.z + 0.09 * Math.sin(a)); s.material.opacity = air * K.bump(p, 0.55, 0.82) * 1.4; s.material.rotation = t * 3; });
  } };
} });

// 45 ─ Robot: boots up (head nods, eyes and chest lights come on in turn, antenna blinks), hops once, then waves hello
// with a head tilt and a blink
def('robot', { name: 'Robot', group: 'section', dur: 3.2, emotion: 'powers up, waves', fit: [0.46, 0.4, 0.1], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const white = M.gloss(0xf4f2ee, { roughness: 0.18 }), blue = M.gloss(0x2f6fe0, { roughness: 0.22 }), chrome = M.metal(C.chrome, 0.1), screen = M.gloss(0x14161c, { roughness: 0.06 });
  const eyeM = M.emit(0x63e6ff, 0.3, 0x0b2a33), mouthM = M.emit(0x63e6ff, 0.3, 0x0b2a33), antM = M.emit(0xff4a3c, 0.3, 0x3a0a06);
  const eyes = [-1, 1].map((s) => K.mesh(new T.CapsuleGeometry(0.016, 0.03, 8, 16), eyeM, 'eye', [s * 0.05, 0.012, 0.106]));
  const head = K.grp('head', [K.mesh(K.box(0.26, 0.19, 0.2, 0.06), white, 'head-shell'), K.mesh(K.box(0.21, 0.13, 0.012, 0.04), screen, 'face-screen', [0, 0, 0.098]), ...eyes, K.mesh(new T.TorusGeometry(0.03, 0.006, 8, 24, PI), mouthM, 'mouth', [0, -0.03, 0.106], [0, 0, PI]), ...[-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.03, 0.03, 0.03, 32).rotateZ(PI / 2), chrome, 'ear', [s * 0.14, 0, 0])), K.mesh(new T.CylinderGeometry(0.005, 0.005, 0.09, 12), chrome, 'antenna', [0, 0.14, 0]), K.mesh(new T.SphereGeometry(0.018, 16, 12), antM, 'antenna-light', [0, 0.19, 0])], [0, 0.6, 0]);
  const torso = K.mesh(K.box(0.27, 0.23, 0.18, 0.05), blue, 'torso', [0, 0.35, 0]);
  const panel = K.mesh(K.box(0.13, 0.07, 0.012, 0.02), white, 'chest-panel', [0, 0.37, 0.09]);
  const ledM = [0x2fd27a, 0xffc23a, 0xff4a3c].map((c) => M.emit(c, 0.2, 0x151515));
  const leds = ledM.map((m, i) => K.mesh(new T.SphereGeometry(0.011, 12, 8), m, 'led', [-0.035 + i * 0.035, 0.37, 0.097]));
  const neck = K.mesh(new T.CylinderGeometry(0.03, 0.035, 0.05, 24), chrome, 'neck', [0, 0.485, 0]);
  const arm = (s) => K.grp('arm', [K.mesh(new T.SphereGeometry(0.03, 20, 14), chrome, 'shoulder'), K.mesh(new T.CylinderGeometry(0.022, 0.02, 0.13, 20), white, 'upper-arm', [0, -0.075, 0]), K.mesh(new T.SphereGeometry(0.032, 20, 14), blue, 'hand', [0, -0.15, 0])], [s * 0.16, 0.43, 0]);
  const armL = arm(-1), armR = arm(1);
  const legs = [-1, 1].map((s) => K.grp('leg', [K.mesh(new T.CylinderGeometry(0.025, 0.025, 0.2, 20), chrome, 'leg', [0, 0.13, 0]), K.mesh(K.box(0.09, 0.04, 0.12, 0.018), blue, 'foot', [0, 0.02, 0.01])], [s * 0.07, 0, 0]));
  const bot = K.grp('robot', [torso, panel, ...leds, neck, head, armL, armR, ...legs]);
  const sp = K.sparks({ n: 22, seed: 45, c: [0xff7ad9, 0xffe08a, 0x7fd6ff], size: 0.024, v: 0.6, spread: 1.6, g: -0.4, life: 0.8, at: [0.27, 0.58, 0.04] });
  const root = K.grp('robot-root', [bot, sp]);
  return { root, update(t, p, v) {
    const on = E.out(K.seg(p, 0.06, 0.24)) * (1 - 0.5 * K.bump(p, 0.12, 0.17));
    eyeM.emissiveIntensity = mouthM.emissiveIntensity = 0.5 + 2 * on;
    antM.emissiveIntensity = 0.3 + 2.2 * on * (0.5 + 0.5 * Math.sin(t * 4));
    ledM.forEach((m, i) => { m.emissiveIntensity = 0.2 + 2 * K.seg(p, 0.1 + i * 0.05, 0.14 + i * 0.05); });
    head.rotation.x = 0.22 * K.bump(p, 0, 0.12) - 0.08 * K.bump(p, 0.12, 0.24);
    const hop = K.bump(p, 0.24, 0.34); bot.position.y = 0.06 * hop; K.sq(bot, 1 - 0.06 * K.bump(p, 0.33, 0.38) + 0.03 * hop);
    const raise = E.back(K.seg(p, 0.34, 0.46), 1.4) * (1 - E.io(K.seg(p, 0.84, 0.96)));
    armR.rotation.z = 2.5 * raise + 0.35 * Math.sin(2 * PI * 4 * K.seg(p, 0.44, 0.84)) * K.bump(p, 0.44, 0.84);
    armL.rotation.z = -0.12 * raise;
    head.rotation.z = -0.15 * K.bump(p, 0.4, 0.86);
    const blink = K.bump(p, 0.6, 0.65); eyes.forEach((e) => { e.scale.y = Math.max(0.1, 1 - blink); });
    sp.at((p - 0.5) * 2.6);
  } };
} });

})();
