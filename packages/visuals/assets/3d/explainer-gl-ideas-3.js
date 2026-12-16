// explainer-gl-ideas-3.js: new ideas 1-10: thumbsdown, sparkles, fire, ice, snail, jet, leak, snowball, boomerang, bridge.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = PI / 2 + (i * PI) / n, r = i % 2 ? ri : ro; if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
// Soft round sprite with normal blending: unlike additive glows it stays visible on the light paper background.
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const rod = (K, mat, r, name) => { const g = new K.T.CylinderGeometry(1, 1, 1, 12); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'rod'); m.rr = r; return m; };
const placeRod = (K, m, A, B) => { const T = K.T, d = new T.Vector3().subVectors(B, A), L = d.length(); m.position.copy(A); if (L < 1e-6) { m.scale.set(1e-4, 1e-4, 1e-4); return; } m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.scale.set(m.rr, L, m.rr); };

// Thumbs down: the hand lifts, slams down onto its thumb with a squash and a puff of dust, then shakes its head "no" with
// red shake lines and a red glow behind it
def('thumbsdown', { name: 'Thumbs down', group: 'idea', dur: 2.6, emotion: 'drops, shakes', fit: [0.42, 0.32, 0.08], yaw: -0.35, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const skin = M.gloss(0xffc93c, { roughness: 0.2 }), sleeve = M.gloss(0xd8342c, { roughness: 0.25 }), cuff = M.gloss(0xf4f2ee, { roughness: 0.25 });
  const hand = K.grp('hand', [K.mesh(K.box(0.2, 0.19, 0.16, 0.07), skin, 'fist', [0, 0.1, 0])]);
  for (let i = 0; i < 4; i++) hand.add(K.mesh(K.box(0.15, 0.05, 0.05, 0.024), skin, 'finger', [0.015, 0.03 + i * 0.045, 0.075]));
  hand.add(K.mesh(new T.CapsuleGeometry(0.042, 0.12, 8, 20), skin, 'thumb', [-0.035, 0.27, 0], [0, 0, 0.12]), K.mesh(new T.CylinderGeometry(0.085, 0.085, 0.03, 32), cuff, 'cuff', [0, -0.012, 0]), K.mesh(new T.CylinderGeometry(0.082, 0.078, 0.12, 32), sleeve, 'sleeve', [0, -0.085, 0]));
  hand.rotation.z = PI; hand.position.y = 0.372;
  const pivot = K.grp('thumbsdown', [hand], [0, 0.048, 0]);
  const dust = K.puff({ n: 6, seed: 61, c: 0xb9ab98, size: 0.12, up: 0.08, w: 0.5, life: 0.8, op: 0.45, at: [0.035, 0.03, 0] });
  const ring = K.ring(0x8a8f99, { r0: 0.06, r1: 0.3, op: 0.55, at: [0.035, 0.004, 0] });
  const glow = soft(K, 0xff7a6a, 0.55, 0); glow.position.set(0, 0.34, -0.14);
  const lineM = M.gloss(0xe5483d, { emissive: new T.Color(0xe5483d), emissiveIntensity: 0.4 });
  const marks = [-1, 1].flatMap((s) => [0, 1].map((j) => K.mesh(K.box(0.012, 0.06 - j * 0.015, 0.012, 0.004), lineM, 'shake-line', [s * (0.17 + j * 0.035), 0.4 - j * 0.03, 0.02], [0, 0, s * 0.3])));
  const root = K.grp('thumbsdown-root', [pivot, dust, ring, glow, ...marks]);
  return { root, update(t, p, v) {
    const lift = E.out(K.seg(p, 0, 0.14)), drop = E.in2(K.seg(p, 0.14, 0.26)), land = K.bump(p, 0.255, 0.33), up = lift * (1 - drop);
    pivot.position.y = 0.048 + 0.1 * up; K.sq(pivot, 1 - 0.13 * land + 0.05 * K.bump(p, 0.18, 0.26));
    pivot.rotation.set(-0.15 * up, 0.5 * K.wob(p, 0.3, 0.92, 3), 0.06 * K.wob(p, 0.3, 0.92, 3));
    const a = (p - 0.255) * 2.6; dust.at(a); ring.at(K.seg(p, 0.255, 0.45));
    glow.material.opacity = 0.55 * K.bump(p, 0.24, 0.7);
    const mk = K.bump(p, 0.32, 0.84); marks.forEach((m, i) => { m.visible = mk > 0.05; m.scale.set(1, Math.max(0.001, mk * (0.75 + 0.25 * Math.sin(t * 14 + (i % 2) * PI))), 1); });
    const hit = K.bump(p, 0.255, 0.3); if (hit > 0.05) v.shake = [0.012 * hit * Math.sin(t * 90), 0.008 * hit];
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.25 * up);
  } };
} });

// Sparkles: three four-point sparkles pop in one after another, each spinning in with its own burst of glitter, then
// twinkle in turn; a gold ring spreads behind the big one
def('sparkles', { name: 'Sparkles', group: 'idea', dur: 2.6, emotion: 'burst and twinkle', fit: [0.4, 0.45, 0.06], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const S = [[0, 0.46, 0, 0.17, 0xffcf3a], [0.21, 0.63, -0.03, 0.08, 0xfff0a8], [-0.19, 0.28, 0.02, 0.1, 0xffb3d6]];
  const items = S.map(([x, y, z, r, c]) => { const m = M.gloss(c, { roughness: 0.1, metalness: 0.35, clearcoat: 1, emissive: new T.Color(c), emissiveIntensity: 0.25 }); const star = K.mesh(K.ext(starShape(T, r, r * 0.3, 4), r * 0.32, r * 0.07, 4, 6), m, 'sparkle'); const core = soft(K, 0xffffff, r * 1.1, 0); core.position.z = r * 0.2; const g = K.grp('sparkle', [star, core], [x, y, z]); g.m = m; return g; });
  const bursts = S.map(([x, y, z, r], i) => K.sparks({ n: 18, seed: 70 + i, c: [0xffffff, 0xffe08a, 0xffc2e0], size: 0.02 + r * 0.06, v: 0.5 + r * 3, spread: 2, g: -0.3, life: 0.6, at: [x, y, z + 0.03] }));
  const ring = K.ring(0xffcf3a, { flat: false, r0: 0.08, r1: 0.34, op: 0.7, at: [0, 0.46, -0.03] });
  const halo = soft(K, 0xffe7a0, 0.7, 0); halo.position.set(0, 0.46, -0.1);
  const root = K.grp('sparkles', [halo, ...items, ...bursts, ring]);
  const at = [0.14, 0.3, 0.42];
  return { root, update(t, p) {
    const pre = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    items.forEach((g, i) => { const k = E.back(K.seg(p, at[i], at[i] + 0.12), 2.4), s = Math.max(pre, p >= 0.1 ? k : 0), tw = K.bump(p, 0.6 + i * 0.08, 0.72 + i * 0.08);
      g.scale.setScalar(Math.max(0.001, s * (1 + 0.25 * tw))); g.visible = s > 0.005;
      g.rotation.set(0.2 * Math.sin(t * 1.3 + i), 0.4 * Math.sin(t * 0.9 + i), PI * E.out(K.seg(p, at[i], at[i] + 0.2)) * (i % 2 ? -1 : 1) + 0.6 * tw);
      g.m.emissiveIntensity = 0.25 + 0.9 * K.bump(p, at[i], at[i] + 0.16) + 0.6 * tw; g.children[1].material.opacity = 0.9 * K.bump(p, at[i] - 0.02, at[i] + 0.12) + 0.6 * tw; bursts[i].at((p - at[i]) * 2.6); });
    ring.at(K.seg(p, 0.14, 0.4)); halo.material.opacity = 0.35 + 0.35 * K.bump(p, 0.12, 0.5);
  } };
} });

// Flame: the campfire dies down to embers, the embers glow, a spark catches and the fire flares up with a whoosh; it
// flickers, a log pops a fountain of sparks, and warm light plays over the logs and stones
def('fire', { name: 'Flame', group: 'idea', dur: 2.8, emotion: 'ignites, flickers', fit: [0.4, 0.26, 0.14], yaw: -0.3, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x7a4220, { roughness: 0.42, clearcoat: 0.5 }), endM = M.gloss(0xe2b07a, { roughness: 0.5 }), stone = M.gloss(0x9a948c, { roughness: 0.45, flatShading: true });
  const logs = [0, 1, 2, 3].map((i) => { const a = (i / 4) * PI * 2 + 0.4, m = rod(K, wood, 0.026, 'log'); placeRod(K, m, new T.Vector3(0.14 * Math.cos(a), 0.02, 0.14 * Math.sin(a)), new T.Vector3(0.025 * Math.cos(a), 0.2, 0.025 * Math.sin(a))); return m; });
  const ends = [0, 1, 2, 3].map((i) => { const a = (i / 4) * PI * 2 + 0.4; return K.mesh(new T.SphereGeometry(0.027, 16, 10), endM, 'log-end', [0.145 * Math.cos(a), 0.018, 0.145 * Math.sin(a)], null, [1, 0.7, 1]); });
  const stones = []; for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; stones.push(K.mesh(new T.DodecahedronGeometry(0.035, 0), stone, 'stone', [0.21 * Math.cos(a), 0.02, 0.21 * Math.sin(a)], [i, i * 2, 0], [1.2, 0.7, 1])); }
  const emberM = M.emit(0xff5a14, 0.4, 0x2a1008), bed = K.mesh(new T.SphereGeometry(0.07, 24, 12), emberM, 'embers', [0, 0.0, 0], null, [1, 0.35, 1]);
  const fl = K.flame({ glow: 0xffa040 }), fl2 = K.flame({ glow: 0xff8a3c }), fl3 = K.flame({ glow: 0xff8a3c });
  fl.position.set(0, 0.04, 0); fl2.position.set(-0.045, 0.04, 0.02); fl3.position.set(0.05, 0.04, -0.01);
  const lamp = K.light(0xffa050, 0, 1.4, [0, 0.18, 0.1]);
  const pop = K.sparks({ n: 30, seed: 80, c: [0xffb347, 0xffd27a, 0xff7a2a], size: 0.022, v: 0.9, spread: 0.6, g: -0.6, life: 0.9, dir: [0, 1, 0], at: [0.03, 0.14, 0] });
  const embers = [0, 1].map((i) => K.sparks({ n: 14, seed: 81 + i, c: [0xffb347, 0xffd27a], size: 0.018, v: 0.3, spread: 0.4, g: 0.3, drag: 1.2, life: 1.2, delay: 1.1, at: [0, 0.2, 0] }));
  const smoke = K.puff({ n: 5, seed: 82, c: 0x9a948c, size: 0.1, up: 0.3, w: 0.1, life: 1.1, op: 0.3, at: [0, 0.22, 0] });
  const root = K.grp('fire', [...stones, bed, ...logs, ...ends, fl2, fl3, fl, lamp, pop, ...embers, smoke]);
  return { root, update(t, p) {
    const die = E.in(K.seg(p, 0, 0.08)), ign = E.out(K.seg(p, 0.2, 0.32)), L = p < 0.1 ? 1 - die : 0.04 + 0.96 * ign;
    const flare = K.bump(p, 0.2, 0.42) + 0.6 * K.bump(p, 0.58, 0.7);
    const f = fl.set(L, t, 0.95, flare); fl2.set(L * 0.8, t + 1.7, 0.6, flare); fl3.set(L * 0.75, t + 3.1, 0.55, flare);
    emberM.emissiveIntensity = (0.5 + 1.8 * K.bump(p, 0.08, 0.3) + 0.6 * L) * (0.8 + 0.2 * Math.sin(t * 9));
    lamp.intensity = (0.3 + 2.4 * L + 2 * flare) * (f || 1);
    pop.at((p - 0.58) * 2.6); embers.forEach((e, i) => e.at(L > 0.5 ? ((t * 0.8 + i * 1.1) % 2.2) : -1)); smoke.at((p - 0.02) * 2.6);
  } };
} });

// Ice cube: it shivers, frost creeps over it with tiny glints and cold mist spills out, then it cracks with a snap, a
// jolt and a spray of ice chips
def('ice', { name: 'Ice cube', group: 'idea', dur: 3, emotion: 'frosts, cracks', fit: [0.38, 0.2, 0.18], yaw: -0.6, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const S = 0.26, Y = S / 2 + 0.005;
  const iceM = M.gloss(0x6fc2f5, { roughness: 0.03, transparent: true, opacity: 0.72, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  const cube = K.mesh(K.box(S, S, S, 0.035), iceM, 'ice');
  const core = K.mesh(K.box(S * 0.62, S * 0.62, S * 0.62, 0.05), M.gloss(0xcdeeff, { roughness: 0.3, transparent: true, opacity: 0.35 }), 'cloudy-core');
  const bubbles = []; const r = K.rng(90); for (let i = 0; i < 9; i++) bubbles.push(K.mesh(new T.SphereGeometry(0.006 + r() * 0.008, 10, 8), M.gloss(0xffffff, { roughness: 0.1, transparent: true, opacity: 0.7 }), 'bubble', [(r() - 0.5) * S * 0.7, (r() - 0.5) * S * 0.7, (r() - 0.5) * S * 0.7]));
  const frostTex = K.canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const q = K.rng(91); for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + q() * 0.6) + ')'; g.fillRect(q() * w, q() * h, 1 + q() * 3, 1 + q() * 3); } g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { let x = q() * w, y = h, a = -PI / 2 + (q() - 0.5) * 0.8; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 7; j++) { const L = 14 + q() * 16; const nx = x + Math.cos(a) * L, ny = y + Math.sin(a) * L; g.lineTo(nx, ny); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(a + 0.7) * L * 0.5, ny + Math.sin(a + 0.7) * L * 0.5); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(a - 0.7) * L * 0.5, ny + Math.sin(a - 0.7) * L * 0.5); g.moveTo(nx, ny); x = nx; y = ny; a += (q() - 0.5) * 0.5; } g.stroke(); } });
  const frost = K.mesh(K.box(S * 1.012, S * 1.012, S * 1.012, 0.036), new T.MeshStandardMaterial({ name: 'frost', map: frostTex, transparent: true, opacity: 0, depthWrite: false, roughness: 0.8 }), 'frost');
  const crackTex = K.canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const q = K.rng(92); g.lineCap = 'round'; for (let i = 0; i < 4; i++) { let x = w * (0.3 + q() * 0.4), y = h * (0.3 + q() * 0.4), a = q() * PI * 2; const pts = [[x, y]]; for (let j = 0; j < 7; j++) { a += (q() - 0.5) * 0.9; x += Math.cos(a) * (18 + q() * 16); y += Math.sin(a) * (18 + q() * 16); pts.push([x, y]); } [['rgba(40,90,140,0.9)', 5], ['rgba(255,255,255,0.95)', 2]].forEach(([c, lw]) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); }); } });
  const crack = K.mesh(K.box(S * 1.02, S * 1.02, S * 1.02, 0.037), new T.MeshBasicMaterial({ name: 'cracks', map: crackTex, transparent: true, opacity: 0, depthWrite: false }), 'cracks');
  const ice = K.grp('ice-cube', [core, ...bubbles, cube, frost, crack], [0, Y, 0]); ice.rotation.y = 0.2;
  const mist = K.puff({ n: 8, seed: 93, c: 0xe2f3ff, size: 0.14, up: 0.04, w: 0.7, life: 1.4, op: 0.55, at: [0, 0.03, 0], delay: 0.1 });
  const chips = K.bits({ n: 14, seed: 94, geo: new T.TetrahedronGeometry(1), mat: [M.gloss(0xd6f0ff, { roughness: 0.05, transparent: true, opacity: 0.9 })], v: 1.1, spread: 1.6, g: -2.4, size: 0.016, life: 0.9, spin: 12, at: [0, Y + 0.1, 0.05], floor: 0 });
  const ring = K.ring(0xbfe6ff, { flat: false, r0: 0.1, r1: 0.34, op: 0.75, at: [0, Y, 0.02] });
  const glints = [[-0.11, 0.25, 0.14], [0.12, 0.08, 0.14], [0.05, 0.27, -0.1]].map(() => K.star(0xffffff, 0.06, 0));
  const GP = [[-0.11, 0.25, 0.14], [0.12, 0.08, 0.14], [0.05, 0.27, -0.1]];
  const root = K.grp('ice-root', [ice, mist, chips, ring, ...glints]);
  const CR = 0.52;
  return { root, update(t, p, v) {
    const shiv = K.bump(p, 0.02, 0.14); ice.position.x = 0.004 * shiv * Math.sin(t * 80);
    frost.material.opacity = 0.8 * E.io(K.seg(p, 0.1, 0.46));
    glints.forEach((s, i) => { s.position.set(...GP[i]); s.material.opacity = K.bump(p, 0.2 + i * 0.08, 0.34 + i * 0.08); s.material.rotation = t; });
    mist.at((p - 0.12) * 2);
    crack.material.opacity = K.seg(p, CR, CR + 0.02);
    const jolt = K.bump(p, CR, CR + 0.08); K.sq(ice, 1 - 0.06 * jolt); ice.rotation.z = 0.04 * K.wob(p, CR, CR + 0.3, 3);
    chips.at((p - CR) * 3); ring.at(K.seg(p, CR, CR + 0.18));
    iceM.color.setHSL(0.56, 0.9, 0.6 + 0.1 * K.seg(p, 0.1, 0.46));
    if (jolt > 0.05) v.shake = [0.014 * jolt * Math.sin(t * 95), 0.01 * jolt];
  } };
} });

// Snail: it stretches its soft body forward and draws its shell after it, inch by inch, eye stalks bobbing, leaving a
// glistening trail that catches the light at the end
def('snail', { name: 'Snail', group: 'idea', dur: 3.2, emotion: 'creeps along', fit: [0.36, 0.17, 0.12], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const N = 140, TH = PI * 2 * 1.75, pts = [], rr = (u) => 0.012 + 0.088 * Math.pow(u, 1.15), tr = (u) => 0.008 + 0.05 * u;
  for (let i = 0; i <= N; i++) { const u = i / N, a = TH * u; pts.push(new T.Vector3(rr(u) * Math.cos(a), rr(u) * Math.sin(a), 0.03 * (1 - u))); }
  const curve = new T.CatmullRomCurve3(pts), TS = 180, RS = 16, tg = new T.TubeGeometry(curve, TS, 1, RS, false);
  const P = tg.attributes.position, cols = [], cA = new T.Color(0xffe0a6), cB = new T.Color(0xb4501a), cc = new T.Color(), cp = new T.Vector3(), vv = new T.Vector3();
  for (let i = 0; i <= TS; i++) { const u = i / TS; curve.getPointAt(u, cp); const r = tr(u); cc.copy(cA).lerp(cB, Math.pow(u, 0.8)); const band = 0.86 + 0.14 * Math.sin(u * 70); for (let j = 0; j <= RS; j++) { const idx = i * (RS + 1) + j; vv.fromBufferAttribute(P, idx).sub(cp).multiplyScalar(r).add(cp); P.setXYZ(idx, vv.x, vv.y, vv.z); cols.push(cc.r * band, cc.g * band, cc.b * band); } }
  tg.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); tg.computeVertexNormals();
  const shell = K.grp('shell', [K.mesh(tg, M.gloss(0xffffff, { vertexColors: true, roughness: 0.22, clearcoat: 1 }), 'shell')], [-0.03, 0.155, 0]);
  shell.rotation.z = 0.25;
  const bodyM = M.gloss(0xa9cf8f, { roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }), dark = M.gloss(0x1d1d22, { roughness: 0.05 });
  const body = K.mesh(new T.CapsuleGeometry(0.045, 0.3, 8, 24), bodyM, 'body', [0.02, 0.035, 0], [0, 0, PI / 2], [0.75, 1, 0.8]);
  const neck = K.mesh(new T.CapsuleGeometry(0.036, 0.06, 8, 16), bodyM, 'neck', [0.18, 0.08, 0], [0, 0, -0.7]);
  const stalk = (s) => K.grp('eye-stalk', [K.mesh(new T.CylinderGeometry(0.006, 0.008, 0.09, 10).translate(0, 0.045, 0), bodyM, 'stalk'), K.mesh(new T.SphereGeometry(0.014, 16, 12), dark, 'eye', [0, 0.092, 0]), K.mesh(new T.SphereGeometry(0.005, 8, 6), M.gloss(0xffffff, { roughness: 0.05 }), 'eye-glint', [0.006, 0.097, s * 0.006])], [0.205, 0.115, s * 0.018]);
  const st = [stalk(1), stalk(-1)];
  const snail = K.grp('snail', [shell, body, neck, ...st]);
  const trailM = M.gloss(0xd7ecff, { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.6 });
  const trail = K.mesh(new T.PlaneGeometry(1, 0.06), trailM, 'slime-trail', [0, 0.002, 0], [-PI / 2, 0, 0]);
  const glint = K.sweep(0xffffff, 0.22), X0 = -0.1, D = 0.18;
  const root = K.grp('snail-root', [trail, snail, glint]);
  return { root, update(t, p) {
    const k = K.seg(p, 0.05, 0.92), x = X0 + D * (k - Math.sin(PI * 2 * 3 * k) / (PI * 2 * 3) * 0.9);
    snail.position.x = x; const wave = Math.sin(PI * 2 * 3 * k) * K.bump(p, 0.03, 0.95);
    body.scale.set(0.75, 1 + 0.07 * wave, 0.8); body.position.x = 0.02 + 0.012 * wave;
    shell.rotation.z = 0.25 + 0.05 * wave; shell.position.y = 0.155 + 0.004 * Math.abs(wave);
    st.forEach((s, i) => { s.rotation.set(0.15 * (i ? -1 : 1), 0, -0.35 + 0.18 * Math.sin(t * 3 + i * 1.3) + 0.1 * wave); });
    const tail = X0 - 0.13, head = x - 0.13, L = Math.max(0.001, head - tail); trail.scale.set(L, 1, 1); trail.position.x = tail + L / 2; trail.visible = L > 0.005;
    glint.at(K.seg(p, 0.86, 1), [X0 - 0.13, 0.01, 0.03], [x - 0.13, 0.01, 0.03]);
  } };
} });
// Jet: the afterburner lights and the jet strains against it, then it rockets off to the right with speed lines and a
// contrail, swoops back in from the left banking hard, and levels out to hover
def('jet', { name: 'Jet', group: 'idea', dur: 2.8, emotion: 'afterburner, zooms', fit: [0.31, 0.42, 0.08], yaw: -0.35, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const white = M.gloss(0xf1f3f6, { roughness: 0.16 }), blue = M.gloss(0x2f6fe0, { roughness: 0.2 }), dark = M.gloss(0x2a2d35, { roughness: 0.3 }), glassM = M.gloss(0x1b2a44, { roughness: 0.03, clearcoat: 1 });
  const fus = K.mesh(K.lathe([0.03, 0, 0.044, 0.05, 0.052, 0.2, 0.048, 0.3, 0.032, 0.37, 0.012, 0.41, 0, 0.42], 48, 40), white, 'fuselage', null, [0, 0, -PI / 2]);
  const stripe = K.mesh(new T.CylinderGeometry(0.0525, 0.0525, 0.03, 48, 1, true), blue, 'stripe', [0.25, 0, 0], [0, 0, PI / 2]);
  const nozzle = K.mesh(new T.CylinderGeometry(0.03, 0.026, 0.03, 32, 1, true), dark, 'nozzle', [-0.012, 0, 0], [0, 0, PI / 2]);
  const canopy = K.mesh(new T.SphereGeometry(0.04, 32, 20), glassM, 'canopy', [0.31, 0.036, 0], null, [1.9, 0.75, 0.8]);
  const wingL = K.mesh(extKeep(K, poly(T, [[0.11, 0], [0.27, 0], [0.13, 0.22], [0.075, 0.22]]), 0.012, 0.004, 2, 4), blue, 'wing', [0, -0.012, 0], [PI / 2, 0, 0]);
  const wingR = K.mesh(extKeep(K, poly(T, [[0.11, 0], [0.27, 0], [0.13, 0.22], [0.075, 0.22]]), 0.012, 0.004, 2, 4), blue, 'wing', [0, -0.012, 0], [-PI / 2, 0, 0]);
  const fin = K.mesh(extKeep(K, poly(T, [[0.0, 0.03], [0.1, 0.03], [0.045, 0.14], [0.012, 0.14]]), 0.01, 0.003, 2, 4), blue, 'tail-fin', [0, 0, -0.005]);
  const stabs = [1, -1].map((s) => K.mesh(extKeep(K, poly(T, [[0.0, 0], [0.08, 0], [0.03, 0.08], [0.008, 0.08]]), 0.008, 0.003, 2, 4), white, 'stabilizer', [0, 0.005, 0], [s * PI / 2, 0, 0]));
  const outM = M.emit(0xff8a2a, 2.2, 0xff8a2a), inM = M.emit(0xbfe6ff, 2.6, 0x9fd8ff);
  const outer = K.mesh(new T.ConeGeometry(0.03, 0.2, 24).translate(0, -0.1, 0), outM, 'afterburner', [-0.02, 0, 0], [0, 0, PI / 2]);
  const inner = K.mesh(new T.ConeGeometry(0.017, 0.12, 20).translate(0, -0.06, 0), inM, 'afterburner-core', [-0.02, 0, 0], [0, 0, PI / 2]);
  const burnGlow = soft(K, 0xffb060, 0.12, 0); burnGlow.position.set(-0.04, 0, 0);
  const jet = K.grp('jet', [fus, stripe, nozzle, canopy, wingL, wingR, fin, ...stabs, outer, inner, burnGlow]);
  const holder = K.grp('flight', [jet], [-0.2, 0.42, 0]);
  const lines = [0, 1, 2, 3, 4].map((i) => K.mesh(K.box(0.22, 0.005, 0.005, 0.002), M.gloss(0x9aa3b2, { transparent: true, opacity: 0 }), 'speed-line', [0, 0.32 + i * 0.05, -0.05]));
  const trail = []; for (let i = 0; i < 10; i++) trail.push(soft(K, 0xc7d0dc, 0.05 + i * 0.008, 0));
  const root = K.grp('jet-root', [holder, ...lines, ...trail]);
  const X = (p) => { if (p < 0.24) return -0.2 - 0.04 * E.out(K.seg(p, 0.1, 0.24)); if (p < 0.44) return -0.24 + 1.6 * E.in(K.seg(p, 0.24, 0.44)); if (p < 0.52) return 9; return -1.4 + 1.2 * E.out(K.seg(p, 0.52, 0.82)); };
  return { root, update(t, p, v) {
    const x = X(p); holder.visible = x < 5; holder.position.set(x < 5 ? x : 0, 0.42 + 0.012 * Math.sin(t * 2.5) - 0.05 * K.bump(p, 0.52, 0.82), 0);
    holder.rotation.set(0.9 * K.bump(p, 0.52, 0.86) * (1 - 0.3 * K.seg(p, 0.7, 0.86)), 0, 0.12 * K.bump(p, 0.22, 0.44) - 0.06 * K.bump(p, 0.1, 0.24));
    const burn = Math.max(0.2, E.out(K.seg(p, 0.1, 0.22)) * (1 - 0.8 * K.seg(p, 0.6, 0.84))), fl = 1 + 0.12 * Math.sin(t * 40) * Math.sin(t * 23);
    outer.scale.set(1, Math.max(0.05, burn * fl * 1.3), 1); inner.scale.set(1, Math.max(0.05, burn * fl), 1); burnGlow.material.opacity = 0.9 * burn;
    const shake = K.bump(p, 0.12, 0.25); jet.position.set(0, 0.004 * shake * Math.sin(t * 90), 0);
    const zoom = K.bump(p, 0.26, 0.44) + K.bump(p, 0.52, 0.7);
    lines.forEach((l, i) => { const k = (t * 3 + i * 0.37) % 1; l.position.x = 0.4 - 0.8 * k; l.material.opacity = 0.7 * zoom * Math.sin(PI * k); });
    trail.forEach((s, i) => { const xp = X(Math.max(0, p - (i + 1) * 0.012)); s.visible = xp < 5 && xp > -0.6 && zoom > 0.05; s.position.set(Math.min(xp, 0.6) - 0.06, 0.42, -0.01); s.material.opacity = 0.55 * zoom * (1 - i / 10); });
    if (shake > 0.2) v.shake = [0.003 * shake * Math.sin(t * 70), 0];
  } };
} });

// Leaky bucket: a drop swells at the hole, stretches, lets go and splashes into a growing puddle, three times, while the
// water inside the bucket sinks
def('leak', { name: 'Leaky bucket', group: 'idea', dur: 3.2, emotion: 'drips', fit: [0.36, 0.26, 0.14], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const steel = M.gloss(0xb8c3ce, { roughness: 0.32, metalness: 0.25, clearcoat: 0.7, side: T.DoubleSide }), rimM = M.metal(0xe3e8ee, 0.3);
  const Y0 = 0.02, Y1 = 0.32, R0 = 0.12, R1 = 0.155, RAD = (y) => R0 + ((R1 - R0) * (y - Y0)) / (Y1 - Y0);
  const bucket = K.mesh(K.lathe([0, Y0, R0, Y0, R1, Y1], 64), steel, 'bucket');
  const rim = K.mesh(new T.TorusGeometry(R1, 0.007, 10, 64), rimM, 'rim', [0, Y1, 0], [PI / 2, 0, 0]);
  const ribs = [0.12, 0.23].map((y) => K.mesh(new T.TorusGeometry(RAD(y) + 0.002, 0.004, 8, 64), rimM, 'rib', [0, y, 0], [PI / 2, 0, 0]));
  const hp = []; for (let i = 0; i <= 24; i++) { const a = PI - (i / 24) * PI; hp.push([R1 * 1.02 * Math.cos(a), Y1 + 0.13 * Math.sin(a), 0]); }
  const handle = K.mesh(K.tube(hp, 0.005, 48, 8), rimM, 'handle');
  const waterM = M.gloss(0x3a8cff, { roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.88 }), water = K.mesh(new T.CircleGeometry(1, 48), waterM, 'water', null, [-PI / 2, 0, 0]);
  const HY = 0.07, HZ = RAD(HY) + 0.002;
  const hole = K.mesh(new T.CircleGeometry(0.011, 20), M.gloss(0x111317, { roughness: 0.4 }), 'hole', [0, HY, HZ]);
  const dropM = M.gloss(0x4ea6ff, { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.92 });
  const drops = [0, 1, 2].map(() => K.mesh(new T.SphereGeometry(0.014, 20, 14), dropM, 'drop'));
  const puddle = K.mesh(new T.CircleGeometry(1, 48), M.gloss(0x6fb8ff, { roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.55 }), 'puddle', [0, 0.003, HZ + 0.05], [-PI / 2, 0, 0]);
  const rings = [0, 1, 2].map(() => K.ring(0x9fd0ff, { r0: 0.01, r1: 0.09, op: 0.8, at: [0, 0.005, HZ + 0.05] }));
  const splash = [0, 1, 2].map((i) => K.bits({ n: 6, seed: 101 + i, geo: new T.SphereGeometry(1, 8, 6), mat: [dropM], v: 0.5, spread: 1.2, g: -2.2, size: 0.006, life: 0.35, dir: [0, 1, 0], at: [0, 0.01, HZ + 0.05], floor: 0 }));
  const root = K.grp('leak', [bucket, rim, ...ribs, handle, water, hole, ...drops, puddle, ...rings, ...splash]);
  const A = (k) => 0.06 + k * 0.28;
  return { root, update(t, p) {
    const lvl = 0.29 - 0.09 * E.io(K.seg(p, 0.06, 0.9)); water.position.y = lvl; water.scale.setScalar(RAD(lvl) - 0.004); water.rotation.z = 0.02 * Math.sin(t * 2);
    drops.forEach((d, k) => { const a = A(k), form = E.out(K.seg(p, a, a + 0.12)), fall = K.seg(p, a + 0.12, a + 0.2); d.visible = form > 0.01 && fall < 1;
      if (fall <= 0) { d.position.set(0, HY - 0.008 - 0.01 * form, HZ + 0.006); d.scale.set(form, form * (1 + 0.5 * form), form); }
      else { d.position.set(0, HY - 0.018 - (HY - 0.018) * fall * fall, HZ + 0.006 + 0.04 * fall); d.scale.set(0.85, 1.5, 0.85); } rings[k].at(K.seg(p, a + 0.2, a + 0.34)); splash[k].at((p - a - 0.2) * 3.2); });
    const pr = 0.03 + 0.07 * (E.out(K.seg(p, 0.26, 0.32)) * 0.35 + E.out(K.seg(p, 0.54, 0.6)) * 0.3 + E.out(K.seg(p, 0.82, 0.88)) * 0.35); puddle.scale.setScalar(pr); puddle.visible = p > 0.25;
  } };
} });

// Snowball: a small snowball starts rolling down the snowy slope, picking up snow and speed, and arrives at the bottom
// three times bigger; it squashes, throws up a puff of powder and sparkles
def('snowball', { name: 'Snowball', group: 'idea', dur: 3.2, emotion: 'rolls and grows', fit: [0.44, 0.2, 0.16], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const snow = M.gloss(0xf6f9ff, { roughness: 0.5, clearcoat: 0.3, sheen: 0.8, sheenColor: new T.Color(0xdbeaff) });
  const hill = K.mesh(extKeep(K, poly(T, [[-0.42, 0], [0.42, 0], [0.42, 0.04], [-0.42, 0.22]]), 0.34, 0.012, 3, 4), snow, 'slope', [0, 0, -0.17]);
  const TAN = 0.18 / 0.84, TH = Math.atan(TAN), YT = (x) => 0.13 - TAN * x, NX = Math.sin(TH), NY = Math.cos(TH);
  const g = new T.IcosahedronGeometry(1, 4), P = g.attributes.position, v3 = new T.Vector3(), q = K.rng(120);
  const bumps = []; for (let i = 0; i < 18; i++) bumps.push([new T.Vector3(q() - 0.5, q() - 0.5, q() - 0.5).normalize(), 0.04 + q() * 0.05]);
  for (let i = 0; i < P.count; i++) { v3.fromBufferAttribute(P, i).normalize(); let r = 1; bumps.forEach(([d, h]) => { r += h * Math.pow(Math.max(0, v3.dot(d)), 18); }); v3.multiplyScalar(r); P.setXYZ(i, v3.x, v3.y, v3.z); }
  g.computeVertexNormals();
  const ball = K.mesh(g, snow, 'snowball');
  const track = K.grp('track', [K.mesh(new T.PlaneGeometry(1, 1), M.gloss(0xdce8f6, { roughness: 0.45, transparent: true, opacity: 0.85 }), 'track', [0, 0, 0], [-PI / 2, 0, 0])], [0, YT(0) + 0.002, 0]);
  track.rotation.z = -TH;
  const crumbs = K.bits({ n: 12, seed: 121, geo: new T.IcosahedronGeometry(1, 1), mat: [snow], v: 0.5, spread: 1, g: -2, size: 0.012, life: 0.5, at: [0, 0, 0] });
  const powder = K.puff({ n: 8, seed: 122, c: 0xffffff, size: 0.14, up: 0.1, w: 0.5, life: 1, op: 0.75, at: [0.27, 0.1, 0] });
  const stars = [0, 1, 2].map(() => K.star(0x9fd0ff, 0.07, 0));
  const root = K.grp('snowball-root', [hill, track, ball, crumbs, powder, ...stars]);
  const XA = -0.34, XB = 0.24, ang = { v: 0 };
  return { root, update(t, p) {
    const k = E.io(K.seg(p, 0.06, 0.8)), xs = XA + (XB - XA) * k, r = 0.035 + 0.075 * k;
    const land = K.bump(p, 0.78, 0.88);
    ball.scale.set(r * (1 + 0.1 * land), r * (1 - 0.14 * land), r * (1 + 0.1 * land));
    ball.position.set(xs + r * NX, YT(xs) + r * NY, 0); ball.rotation.z = -((xs - XA) / Math.cos(TH)) / ((0.035 + r) / 2);
    const L = Math.max(0.001, (xs - XA) / Math.cos(TH)); track.children[0].scale.set(L, r * 1.4, 1); track.children[0].position.x = (XA / Math.cos(TH)) + L / 2; track.visible = L > 0.01;
    crumbs.position.set(xs - 0.02, YT(xs) + 0.02, 0); crumbs.at(p > 0.2 && p < 0.78 ? ((t * 1.3) % 0.5) : -1);
    powder.at((p - 0.8) * 2.6);
    stars.forEach((s, i) => { s.position.set(xs + r * NX + (i - 1) * 0.07, YT(xs) + 2 * r + 0.03 + 0.03 * (i % 2), 0.08); s.material.opacity = K.bump(p, 0.84 + i * 0.04, 0.96 + i * 0.01); s.material.rotation = t; });
  } };
} });

// Boomerang: it winds back, is flung out spinning, sweeps away in a wide loop with a fading trail, curves home, and is
// caught with a wobble and a ring
def('boomerang', { name: 'Boomerang', group: 'idea', dur: 3, emotion: 'spins out and back', fit: [0.35, 0.42, 0.14], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const arch = (ro, ri) => { const s = new T.Shape(); s.absarc(0, 0, ro, 0.35, PI - 0.35, false); s.absarc(0, 0, ri, PI - 0.35, 0.35, true); s.closePath(); return s; };
  const base = K.mesh(K.ext(arch(0.19, 0.115), 0.022, 0.008, 3, 40), M.gloss(0xc8462c, { roughness: 0.22, clearcoat: 1 }), 'boomerang');
  const band = K.mesh(K.ext(arch(0.165, 0.14), 0.004, 0.001, 1, 40), M.gloss(0xf2c14e, { roughness: 0.2 }), 'stripe', [0, 0.004, 0.0125]);
  const tips = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.039, 20, 12), M.gloss(0xc8462c, { roughness: 0.22, clearcoat: 1 }), 'tip', [s * 0.145, -0.055, 0], null, [1, 1, 0.3]));
  const boom = K.grp('boomerang', [base, band, ...tips]);
  const spin = K.grp('spin', [boom]);
  const fly = K.grp('flight', [spin], [0, 0.42, 0]);
  const trail = []; for (let i = 0; i < 9; i++) trail.push(soft(K, 0xffb04a, 0.05 - i * 0.003, 0));
  const ring = K.ring(0xffb04a, { flat: false, r0: 0.08, r1: 0.26, op: 0.75, at: [0, 0.42, 0.02] });
  const root = K.grp('boomerang-root', [fly, ...trail, ring]);
  const path = (k, out) => { const a = PI * 2 * k; out.set(0.27 * Math.sin(a), 0.42 + 0.06 * Math.sin(PI * k), -0.34 * (1 - Math.cos(a)) / 2); return out; };
  const q = new T.Vector3();
  return { root, update(t, p) {
    const wind = E.out(K.seg(p, 0.02, 0.14)), k = E.io(K.seg(p, 0.16, 0.8)), inFlight = p > 0.16 && p < 0.8;
    path(k, q); fly.position.copy(q); fly.position.x -= 0.05 * wind * (1 - K.seg(p, 0.14, 0.18));
    fly.rotation.set(inFlight ? -1.1 * Math.sin(PI * k) : -0.15 * wind, 0, 0);
    spin.rotation.z = 0.5 * wind + PI * 2 * 7 * k + 0.25 * K.wob(p, 0.8, 1, 3);
    trail.forEach((s, i) => { path(Math.max(0, k - (i + 1) * 0.022), s.position); s.material.opacity = inFlight ? 0.75 * (1 - i / 9) * Math.min(1, k * 8) * Math.min(1, (1 - k) * 8) : 0; });
    ring.at(K.seg(p, 0.8, 0.96)); boom.scale.setScalar(1 + 0.12 * K.bump(p, 0.8, 0.88));
  } };
} });

// Bridge: the drawbridge is hauled up on its chains, then lowered across the gap until it lands with a thud and a puff of
// dust; a glowing idea rolls across from one side to the other
def('bridge', { name: 'Bridge', group: 'idea', dur: 3.4, emotion: 'span lowers into place', fit: [0.42, 0.26, 0.12], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const rock = M.gloss(0x8d8478, { roughness: 0.5, flatShading: true }), grass = M.gloss(0x5fbf6a, { roughness: 0.35 }), wood = M.gloss(0xa8642f, { roughness: 0.35, clearcoat: 0.6 }), stone = M.gloss(0xb9b2a6, { roughness: 0.4 }), chainM = M.metal(0x9aa2ad, 0.3);
  const H = 0.2, GX = 0.16;
  const cliff = (x) => K.grp('cliff', [K.mesh(K.box(0.22, H, 0.26, 0.02), rock, 'rock', [0, H / 2, 0]), K.mesh(K.box(0.224, 0.025, 0.264, 0.01), grass, 'grass', [0, H + 0.008, 0])], [x, 0, 0]);
  const left = cliff(-GX - 0.11), right = cliff(GX + 0.11);
  const tower = K.grp('tower', [K.mesh(K.box(0.06, 0.24, 0.1, 0.01), stone, 'tower', [0, 0.12, 0]), K.mesh(K.box(0.07, 0.02, 0.11, 0.006), stone, 'tower-cap', [0, 0.25, 0])], [-GX - 0.05, H + 0.02, -0.08]);
  const planks = []; for (let i = 0; i < 8; i++) planks.push(K.mesh(K.box(0.038, 0.016, 0.16, 0.005), wood, 'plank', [0.02 + i * 0.04, 0, 0]));
  const rails = [-1, 1].map((s) => K.mesh(K.box(0.32, 0.01, 0.01, 0.003), M.gloss(0x6b3a1e, { roughness: 0.4 }), 'beam', [0.16, -0.012, s * 0.07]));
  const deck = K.grp('deck', [...planks, ...rails], [-GX, H + 0.02, 0]);
  const chains = [-1, 1].map(() => rod(K, chainM, 0.004, 'chain'));
  const top = new T.Vector3(-GX - 0.05, H + 0.26, -0.08), tip = new T.Vector3();
  const dust = K.puff({ n: 8, seed: 130, c: 0xc9bca8, size: 0.1, up: 0.08, w: 0.5, life: 0.8, op: 0.55, at: [GX - 0.01, H + 0.02, 0] });
  const ideaM = M.gloss(0xffd24a, { roughness: 0.12, emissive: new T.Color(0xffb800), emissiveIntensity: 0.6 }), idea = K.mesh(new T.SphereGeometry(0.035, 32, 20), ideaM, 'idea'), halo = soft(K, 0xffe08a, 0.14, 0.6);
  const ring = K.ring(0xffd24a, { r0: 0.03, r1: 0.14, op: 0.8, at: [GX + 0.12, H + 0.026, 0] });
  const root = K.grp('bridge', [left, right, tower, deck, ...chains, dust, idea, halo, ring]);
  return { root, update(t, p, v) {
    const up = E.out(K.seg(p, 0, 0.1)), down = K.seg(p, 0.16, 0.5), dn = down < 1 ? E.in2(down) : 1;
    const ang = p < 0.16 ? (PI / 2 - 0.12) * up : (PI / 2 - 0.12) * (1 - dn); deck.rotation.z = ang + (p >= 0.5 ? 0.04 * K.wob(p, 0.5, 0.62, 2) : 0);
    [-1, 1].forEach((s, i) => { tip.set(0.32, 0, s * 0.07).applyEuler(deck.rotation).add(deck.position); placeRod(K, chains[i], new T.Vector3(top.x, top.y, top.z + s * 0.04), tip); });
    dust.at((p - 0.5) * 3); const hit = K.bump(p, 0.5, 0.56); if (hit > 0.05) v.shake = [0.012 * hit * Math.sin(t * 90), 0.01 * hit];
    const r = E.io(K.seg(p, 0.6, 0.86)), x = K.lerp(-GX - 0.12, GX + 0.12, r), y = H + 0.02 + 0.035 + 0.008 + 0.02 * Math.abs(Math.sin(PI * 4 * r));
    idea.position.set(x, y, 0); idea.rotation.z = -((x + GX + 0.12) / 0.035); halo.position.copy(idea.position); halo.material.opacity = 0.5 + 0.3 * Math.sin(t * 4);
    ideaM.emissiveIntensity = 0.6 + 0.8 * K.bump(p, 0.86, 1); ring.at(K.seg(p, 0.86, 1));
  } };
} });

})();
