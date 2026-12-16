// explainer-gl-ideas-2.js: ideas 39-50 for explainer-gl.js (infinity … card fan). v2 (10/10 pass): reactions visible on
// the paper background (normal-blend rings, glossy chips, soft halos), complete rest poses (p = 0 matches p = 1), fixed
// atom orbits (they were drawn on top of each other), and a cause, an impact and a resolution for every object.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const stroke = (K, a, b, w, d, mat, name) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); const inner = K.mesh(K.box(L + w, w, d, w * 0.45), mat, name || 'stroke', [L / 2, 0, 0]); const g = K.grp(name || 'stroke', [inner], [a[0], a[1], 0]); g.rotation.z = Math.atan2(dy, dx); g.inner = inner; g.L = L; g.w = w; return g; };
const grow = (g, k) => { const s = Math.max(0.001, k); g.inner.scale.set(s, 1, 1); g.inner.position.x = ((g.L + g.w) * s) / 2 - g.w / 2; g.visible = k > 0.001; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const ringN = (K, c, o = {}) => { const { T } = K; const m = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 96), new T.MeshBasicMaterial({ name: 'ring', color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); if (o.flat) m.rotation.x = -PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.05, o.r1 || 0.3, K.E.out(k))); m.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; m.at(-1); return m; };
const chips = (K, o) => K.bits(Object.assign({ n: 12, seed: 5, geo: new K.T.OctahedronGeometry(1, 0), mat: [K.M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new K.T.Color(0xffb800), emissiveIntensity: 0.5 }), K.M.gloss(0xffffff, { roughness: 0.1, emissive: new K.T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.8, spread: 1.2, g: -1.6, size: 0.014, life: 0.8, spin: 10 }, o));
const tint = (K, c1, c2) => [K.M.gloss(c1, { roughness: 0.12, emissive: new K.T.Color(c1), emissiveIntensity: 0.5 }), K.M.gloss(c2, { roughness: 0.1, emissive: new K.T.Color(c2), emissiveIntensity: 0.35 })];

// 39 ─ Infinity loop: a bright bead races the loop twice with a comet trail; at the end of each lap the loop pulses and a
// blue ring spreads, and the second lap ends in a burst of chips
def('infinity', { name: 'Infinity loop', group: 'idea', dur: 2.8, emotion: 'light runs the loop', fit: [0.56, 0.5, 0.1], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const at = (s) => { const d = 1 + Math.sin(s) * Math.sin(s); return [0.38 * Math.cos(s) / d, 0.5 + 0.38 * Math.sin(s) * Math.cos(s) / d, 0.05 * Math.sin(s)]; };
  const pts = []; for (let i = 0; i < 160; i++) pts.push(at((i / 160) * PI * 2));
  const mat = M.gloss(C.blue, { roughness: 0.18, emissive: new T.Color(0x3a7bff), emissiveIntensity: 0 });
  const loop = K.mesh(K.tube(pts, 0.05, 320, 24, true), mat, 'loop'), loopG = K.grp('loop-holder', [loop], [0, 0.5, 0]); loop.position.y = -0.5;
  const trail = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => soft(K, i ? 0xcfe6ff : 0xffffff, 0.15 - i * 0.012, 0));
  const head = K.mesh(new T.SphereGeometry(0.03, 16, 12), M.emit(0xffffff, 3, 0xffffff), 'bead');
  const rings = [0, 1].map(() => ringN(K, 0x2f6fe0, { r0: 0.25, r1: 0.66, op: 0.45, at: [0, 0.5, -0.04] }));
  const ch = chips(K, { n: 14, seed: 39, at: [0, 0.5, 0.06], v: 0.8, spread: 2, g: -0.8, size: 0.012, life: 0.7 });
  const root = K.grp('infinity', [loopG, ...trail, head, ...rings, ch]);
  return { root, update(t, p) {
    const s0 = PI * 4 * E.io(K.seg(p, 0.06, 0.86)) + 0.3 * t, run = K.bump(p, 0.04, 0.9);
    trail.forEach((g, i) => { const q = at(s0 - i * 0.12); g.position.set(q[0], q[1], q[2] + 0.055); g.material.opacity = (0.35 + 0.6 * run) * (1 - i / 9); });
    const q = at(s0); head.position.set(q[0], q[1], q[2] + 0.055);
    const lap = K.bump(p, 0.42, 0.52) + K.bump(p, 0.84, 0.94); mat.emissiveIntensity = 0.08 + 0.5 * lap; loopG.scale.setScalar(1 + 0.05 * lap);
    rings[0].at(K.seg(p, 0.44, 0.66)); rings[1].at(K.seg(p, 0.86, 1)); ch.at((p - 0.86) * 2.8);
  } };
} });

// 40 ─ DNA helix: twists faster as a gold scan ring climbs it; behind the ring the base pairs unzip and glow, then a second
// pass zips them back together, with chips at the top when it is whole again
def('dna', { name: 'DNA helix', group: 'idea', dur: 3, emotion: 'twists', fit: [0.56, 0.5, 0.1], spin: 0.4, build(K) {
  const { T, M, C, E } = K;
  const s1 = [], s2 = []; for (let i = 0; i <= 60; i++) { const y = 0.1 + i * 0.0135, a = y * 13; s1.push([0.15 * Math.cos(a), y, 0.15 * Math.sin(a)]); s2.push([0.15 * Math.cos(a + PI), y, 0.15 * Math.sin(a + PI)]); }
  const helix = K.grp('helix', [K.mesh(K.tube(s1, 0.024, 160, 14), M.gloss(C.blue, { roughness: 0.2 }), 'strand'), K.mesh(K.tube(s2, 0.024, 160, 14), M.gloss(C.red, { roughness: 0.2 }), 'strand')]);
  const pairC = [[C.yellow, C.green], [C.orange, C.teal]], rungs = [];
  for (let i = 3; i < 60; i += 5) { const y = 0.1 + i * 0.0135, a = y * 13, c = pairC[(i / 5) % 2 | 0]; const m1 = M.gloss(c[0], { emissive: new T.Color(c[0]), emissiveIntensity: 0 }), m2 = M.gloss(c[1], { emissive: new T.Color(c[1]), emissiveIntensity: 0 });
    const b1 = K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.15, 12), m1, 'base', [0.075, 0, 0], [0, 0, PI / 2]), b2 = K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.15, 12), m2, 'base', [-0.075, 0, 0], [0, 0, PI / 2]);
    const g = K.grp('base-pair', [b1, b2], [0, y, 0]); g.rotation.y = -a; g.y = y; g.ms = [m1, m2]; g.b = [b1, b2]; rungs.push(g); helix.add(g); }
  const scan = K.mesh(new T.TorusGeometry(0.2, 0.008, 8, 64).rotateX(PI / 2), new T.MeshBasicMaterial({ name: 'scan', color: 0xf2b705, transparent: true, opacity: 0, depthWrite: false }), 'scan-ring');
  const ch = chips(K, { n: 14, seed: 40, at: [0, 0.93, 0.05], v: 0.8, spread: 1.6, size: 0.012, life: 0.7 }), ring = ringN(K, 0xf2b705, { r0: 0.15, r1: 0.42, op: 0.5, flat: true, at: [0, 0.94, 0] });
  const root = K.grp('dna', [helix, scan, ch, ring]);
  return { root, update(t, p) {
    helix.rotation.y = PI * 3 * E.io(K.seg(p, 0.05, 0.85));
    const w1 = 0.04 + 0.92 * K.seg(p, 0.12, 0.5), w2 = 0.04 + 0.92 * K.seg(p, 0.5, 0.86), up = p < 0.5;
    scan.position.y = up ? w1 : w2; scan.material.opacity = 0.85 * (K.bump(p, 0.1, 0.52) + K.bump(p, 0.48, 0.88));
    rungs.forEach((r) => { const u = Math.max(0, Math.min(1, (w1 - r.y) / 0.08)) * Math.max(0, Math.min(1, (r.y - w2) / 0.08 + (p < 0.5 ? 1 : 0))); const k = E.io(u);
      r.b[0].position.x = 0.075 + 0.055 * k; r.b[1].position.x = -0.075 - 0.055 * k; r.ms.forEach((m) => { m.emissiveIntensity = 1.4 * k + 0.6 * Math.max(0, 1 - Math.abs(r.y - scan.position.y) / 0.06) * scan.material.opacity; }); });
    ch.at((p - 0.86) * 3); ring.at(K.seg(p, 0.86, 1));
  } };
} });

// 41 ─ Atom: three orbits at sixty degrees; the electrons speed up as the nucleus charges (it squeezes, then swells), a
// flash, a blue energy ring and chips burst out, and the electrons coast back to their easy pace
def('atom', { name: 'Atom', group: 'idea', dur: 2.6, emotion: 'charges up', fit: [0.52, 0.5, 0.1], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const nuc = K.grp('nucleus', [], [0, 0.5, 0]);
  for (let i = 0; i < 9; i++) { const y = 1 - (i / 8) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4; nuc.add(K.mesh(new T.SphereGeometry(0.05, 28, 20), M.gloss(i % 2 ? C.red : C.blue, { roughness: 0.2, emissive: new T.Color(0xffc46b), emissiveIntensity: 0 }), i % 2 ? 'proton' : 'neutron', [0.055 * r * Math.cos(a), 0.055 * y, 0.055 * r * Math.sin(a)])); }
  const orbits = [0, 1.05, -1.05].map((z) => { const o = K.grp('orbit', [K.mesh(new T.TorusGeometry(0.36, 0.0065, 8, 120), M.metal(C.chrome, 0.15), 'ring')], [0, 0.5, 0]); o.rotation.order = 'ZYX'; o.rotation.set(1.2, 0, z); return o; });
  const elec = orbits.map((o) => { const e = K.grp('electron', [K.mesh(new T.SphereGeometry(0.03, 20, 14), M.emit(0x5fd8ff, 2, 0x2fb7ff), 'electron'), soft(K, 0x7fe3ff, 0.12, 0.7)]); o.add(e); return e; });
  const flash = soft(K, 0xffe2a8, 0.6, 0); flash.position.set(0, 0.5, 0.06);
  const wave = ringN(K, 0x3fb5ff, { r0: 0.12, r1: 0.62, op: 0.55, at: [0, 0.5, -0.02] }), ch = chips(K, { n: 14, seed: 41, at: [0, 0.5, 0.06], v: 0.9, spread: 2, g: -0.5, size: 0.012, life: 0.7, mat: tint(K, 0x7fe3ff, 0xffffff) });
  const root = K.grp('atom', [nuc, ...orbits, flash, wave, ch]);
  return { root, update(t, p) {
    const boost = 14 * E.io(K.seg(p, 0.08, 0.7));
    elec.forEach((e, i) => { const a = t * 1.6 + boost + i * 2.1; e.position.set(0.36 * Math.cos(a), 0.36 * Math.sin(a), 0); });
    const f = K.bump(p, 0.55, 0.75); nuc.scale.setScalar(1 + 0.2 * f - 0.08 * K.bump(p, 0.4, 0.56)); nuc.rotation.y = t * 0.8;
    nuc.children.forEach((m) => { m.material.emissiveIntensity = 0.6 * K.bump(p, 0.3, 0.75); });
    flash.material.opacity = 0.9 * f; flash.scale.setScalar(0.3 + 0.4 * f); wave.at(K.seg(p, 0.6, 0.92)); ch.at((p - 0.62) * 2.6);
  } };
} });

// 42 ─ Ladder: the climber drops back to the bottom, then hops up rung by rung, each rung glowing gold as it lands; at the
// top a pennant pops up with a ring and chips
def('ladder', { name: 'Ladder', group: 'idea', dur: 2.8, emotion: 'climbed', fit: [0.63, 0.56, 0.1], yaw: -0.5, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0xa8642f, { roughness: 0.32, clearcoat: 0.7 });
  const lad = K.grp('ladder', [K.mesh(K.box(0.05, 0.98, 0.05, 0.012), wood, 'rail', [-0.16, 0.49, 0]), K.mesh(K.box(0.05, 0.98, 0.05, 0.012), wood, 'rail', [0.16, 0.49, 0])]);
  const ys = [0.12, 0.3, 0.48, 0.66, 0.84], rm = ys.map(() => M.metal(C.chrome, 0.15, { emissive: new T.Color(0xffb800), emissiveIntensity: 0 }));
  ys.forEach((y, i) => lad.add(K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.32, 16), rm[i], 'rung', [0, y, 0], [0, 0, PI / 2])));
  const ball = K.mesh(new T.SphereGeometry(0.055, 32, 24), M.gloss(C.yellow, { roughness: 0.15 }), 'climber');
  const flagG = new T.PlaneGeometry(0.1, 0.06, 8, 2); flagG.translate(0.05, 0, 0);
  const pennant = K.grp('pennant', [K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.16, 10).translate(0, 0.08, 0), M.metal(C.chrome, 0.15), 'pole'), K.mesh(flagG, M.gloss(C.red, { roughness: 0.3, side: T.DoubleSide }), 'pennant-cloth', [0.004, 0.13, 0])], [0.16, 0.98, 0]);
  const ch = chips(K, { n: 14, seed: 71, at: [0, 1.0, 0.06], v: 1, spread: 1.4, size: 0.014, life: 0.8 }), ring = ringN(K, 0xf2b705, { r0: 0.06, r1: 0.36, op: 0.55, at: [0, 0.98, 0.04] });
  const root = K.grp('ladder-root', [lad, ball, pennant, ch, ring]);
  return { root, update(t, p) {
    const steps = 5, k = K.seg(p, 0.08, 0.72) * steps, i = Math.min(steps - 1, Math.floor(k)), f = k - i, top = ys[4] + 0.07;
    let y;
    if (p < 0.08) y = K.lerp(top, 0, E.in2(K.seg(p, 0, 0.07))); else if (p < 0.72) y = K.lerp(i === 0 ? 0 : ys[i - 1], ys[i], E.io(f)) + 0.08 * Math.sin(PI * f); else y = K.lerp(ys[4], top, E.out(K.seg(p, 0.72, 0.76))) + 0.1 * K.bump(p, 0.78, 0.9);
    ball.position.set(0, y + 0.06, 0.06); K.sq(ball, 1 - 0.2 * Math.max(0, Math.sin(PI * Math.min(1, f * 1.4 + 0.6))) * (p >= 0.08 && p < 0.72 ? 1 : 0) + 0.1 * K.bump(p, 0.78, 0.9));
    rm.forEach((m, j) => { const land = 0.08 + ((j + 1) / steps) * 0.64; m.emissiveIntensity = p < 0.08 ? 0.5 * (1 - K.seg(p, 0, 0.06)) : 0.5 * K.seg(p, land - 0.02, land + 0.02); });
    const pk = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.06)) : E.back(K.seg(p, 0.76, 0.86), 2.4); pennant.scale.setScalar(Math.max(0.001, pk)); pennant.children[1].rotation.y = 0.25 * Math.sin(t * 6);
    ch.at((p - 0.78) * 2.8); ring.at(K.seg(p, 0.78, 0.96));
  } };
} });

// 43 ─ Puzzle piece: the yellow piece pops out, tumbles back in and clicks into place; the seam flashes, both pieces squash,
// a ring spreads and chips fly
def('puzzle', { name: 'Puzzle piece', group: 'idea', dur: 2.4, emotion: 'clicks in', fit: [0.5, 0.5, 0.08], yaw: -0.25, sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const A = K.path('M -0.15 -0.15 L 0.15 -0.15 L 0.15 -0.05 Q 0.26 -0.09 0.26 0 Q 0.26 0.09 0.15 0.05 L 0.15 0.15 L -0.15 0.15 Z');
  const B = K.path('M -0.15 -0.15 L 0.15 -0.15 L 0.15 0.15 L -0.15 0.15 L -0.15 0.05 Q -0.04 0.09 -0.04 0 Q -0.04 -0.09 -0.15 -0.05 Z');
  const ext = (s) => { const g = new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 4, curveSegments: 24 }); g.translate(0, 0, -0.025); return g; };
  const pa = K.mesh(ext(A), M.gloss(C.blue, { roughness: 0.2 }), 'piece-a', [-0.165, 0.5, 0]), pb = K.mesh(ext(B), M.gloss(C.yellow, { roughness: 0.2 }), 'piece-b');
  const seam = K.mesh(K.box(0.022, 0.32, 0.02, 0.008), new T.MeshBasicMaterial({ name: 'seam-flash', color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), 'seam', [0, 0.5, 0.05]);
  const ring = ringN(K, 0xf2b705, { r0: 0.15, r1: 0.55, op: 0.55, at: [0, 0.5, -0.03] }), ch = chips(K, { n: 14, seed: 27, at: [0, 0.5, 0.06], v: 0.9, spread: 2, g: -0.8, size: 0.013, life: 0.6 });
  const root = K.grp('puzzle', [pa, pb, seam, ring, ch]);
  return { root, update(t, p) {
    const H = 0.44, off = E.out(K.seg(p, 0, 0.08)), k = p < 0.1 ? 1 - off : E.out(K.seg(p, 0.1, 0.42)), o = 1 - k;
    pb.position.set(0.165 + 0.24 * o, 0.5 + 0.18 * o * o, 0.15 * o); pb.rotation.set(0.5 * o, -0.8 * o, 0.9 * o);
    const bounce = K.bump(p, H, H + 0.1), sq = K.bump(p, H - 0.01, H + 0.05);
    pa.position.set(-0.165 - 0.012 * sq, 0.5 + 0.05 * bounce, 0); pb.position.y += 0.05 * bounce; pa.scale.set(1 + 0.04 * sq, 1 - 0.05 * sq, 1); pb.scale.copy(pa.scale);
    seam.material.opacity = 0.9 * K.bump(p, H, H + 0.18); seam.position.y = 0.5 + 0.05 * bounce; ring.at(K.seg(p, H, H + 0.3)); ch.at((p - H) * 2.4);
  } };
} });

// 44 ─ Dice: tossed up spinning, they tumble, bounce twice (dust and a ring at the first landing) and settle on six and
// five, the faces they started on; gold chips pop over the result
def('dice', { name: 'Dice', group: 'idea', dur: 2.6, emotion: 'rolls', fit: [0.4, 0.22, 0.3], yaw: -0.4, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const pip = M.gloss(0x161412, { roughness: 0.3 }), red = M.gloss(C.red, { roughness: 0.3 });
  const L = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const faces = [[6, [0, 1, 0]], [1, [0, -1, 0]], [2, [0, 0, 1]], [5, [0, 0, -1]], [3, [1, 0, 0]], [4, [-1, 0, 0]]];
  const die = () => { const g = K.grp('die', [K.mesh(K.box(0.2, 0.2, 0.2, 0.04), M.gloss(C.ivory, { roughness: 0.18 }), 'cube')]); const pg = new T.SphereGeometry(0.02, 16, 10);
    faces.forEach(([n, nv]) => L[n].forEach(([u, w]) => { const s = 0.055, P = nv[0] ? [nv[0] * 0.094, u * s, w * s] : nv[1] ? [u * s, nv[1] * 0.094, w * s] : [u * s, w * s, nv[2] * 0.094]; g.add(K.mesh(pg, n === 1 ? red : pip, 'pip', P, null, [nv[0] ? 0.4 : 1, nv[1] ? 0.4 : 1, nv[2] ? 0.4 : 1])); })); return g; };
  const d1 = die(), d2 = die(), dice = [d1, d2];
  const rest = [[0, 0.3, 0], [PI / 2, -0.4, 0]], posX = [-0.14, 0.14], spins = [[9, 4, 7], [-8, 6, -5]];
  const dust = posX.map((x, i) => K.puff({ n: 5, seed: 60 + i, c: 0xd8cfc0, size: 0.08, up: 0.05, w: 0.3, life: 0.5, op: 0.45, at: [x * 1.12, 0.02, 0.03] }));
  const rings = posX.map((x) => ringN(K, 0xb8ad9c, { r0: 0.04, r1: 0.22, op: 0.5, flat: true, at: [x * 1.12, 0.004, 0.03] }));
  const ch = chips(K, { n: 14, seed: 44, at: [0, 0.26, 0.06], v: 0.8, spread: 1.4, size: 0.013, life: 0.7 });
  const root = K.grp('dice', [d1, d2, ...dust, ...rings, ch]);
  return { root, update(t, p) {
    dice.forEach((d, i) => {
      const o = i * 0.03, toss = E.out(K.seg(p, o, 0.12 + o)), k = K.seg(p, 0.12 + o, 0.8 + o), air = p < 0.12 + o ? toss : 1 - E.bounce(k);
      d.position.set(posX[i] * (1 + 0.3 * air), 0.1 + 0.5 * air, 0.05 * air);
      const r = rest[i], sp = spins[i], q = toss * (1 - E.out(k)); d.rotation.set(r[0] + sp[0] * q, r[1] + sp[1] * q, r[2] + sp[2] * q);
      const first = 0.12 + o + 0.364 * 0.68; dust[i].at((p - first) * 2.6); rings[i].at(K.seg(p, first, first + 0.2));
    });
    ch.at((p - 0.82) * 2.6);
  } };
} });
// 45 ─ Warning sign: wobbles on its spring post and flashes three times; each flash lights the plate, a soft amber halo
// blooms and an amber ring pulses out
def('warning', { name: 'Warning sign', group: 'idea', dur: 2.6, emotion: 'flashes', fit: [0.58, 0.5, 0.08], yaw: -0.25, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const tri = 'M -0.32 -0.24 L 0.32 -0.24 Q 0.37 -0.24 0.345 -0.195 L 0.025 0.33 Q 0 0.37 -0.025 0.33 L -0.345 -0.195 Q -0.37 -0.24 -0.32 -0.24 Z';
  const yM = M.gloss(C.yellow, { roughness: 0.22, emissive: new T.Color(0xffb800), emissiveIntensity: 0 }), yM2 = M.gloss(C.yellow, { roughness: 0.22, emissive: new T.Color(0xffb800), emissiveIntensity: 0 });
  const sign = K.grp('sign', [K.mesh(K.ext(K.path(tri), 0.05, 0.02), yM, 'plate'), K.mesh(K.ext(K.path(tri, 0.84), 0.012, 0.003), M.gloss(0x161412), 'border', [0, -0.01, 0.026]), K.mesh(K.ext(K.path(tri, 0.7), 0.012, 0.003), yM2, 'inner', [0, -0.02, 0.031]), K.mesh(K.box(0.05, 0.17, 0.02, 0.022), M.gloss(0x161412), 'bang', [0, 0.02, 0.04]), K.mesh(new T.SphereGeometry(0.03, 20, 12), M.gloss(0x161412), 'bang-dot', [0, -0.12, 0.04])]);
  sign.position.set(0, 0.24, 0);
  const pivot = K.grp('spring', [sign], [0, 0.36, 0]);
  const post = K.mesh(new T.CylinderGeometry(0.02, 0.025, 0.4, 16), M.metal(C.steel, 0.3), 'post', [0, 0.2, -0.03]);
  const glow = soft(K, 0xffc23a, 1.0, 0); glow.position.set(0, 0.62, -0.06);
  const rings = [0, 1, 2].map(() => ringN(K, 0xf2a33a, { r0: 0.34, r1: 0.72, op: 0.5, at: [0, 0.62, -0.03] }));
  const root = K.grp('warning', [post, glow, pivot, ...rings]);
  const fl = [0.12, 0.38, 0.64];
  return { root, update(t, p) {
    const f = fl.reduce((m, a) => Math.max(m, K.bump(p, a, a + 0.12)), 0);
    yM.emissiveIntensity = yM2.emissiveIntensity = 1.2 * f; glow.material.opacity = 0.75 * f; glow.scale.setScalar(0.85 + 0.3 * f);
    rings.forEach((r, i) => r.at(K.seg(p, fl[i], fl[i] + 0.3)));
    pivot.rotation.z = 0.16 * K.wob(p, 0.06, 1, 4); pivot.rotation.x = -0.05 * K.wob(p, 0.1, 1, 3);
  } };
} });

// 46 ─ Check mark: the short stroke, then the long stroke draw in; it lifts and stamps down with a green flash, a green
// ring and a burst of green and white chips
def('check', { name: 'Check mark', group: 'idea', dur: 2.2, emotion: 'draws, stamps', fit: [0.54, 0.52, 0.08], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const mat = M.gloss(C.green, { roughness: 0.18, emissive: new T.Color(0x22c07a), emissiveIntensity: 0 });
  const s1 = stroke(K, [-0.22, 0.52], [-0.07, 0.37], 0.09, 0.09, mat, 'short-stroke'), s2 = stroke(K, [-0.07, 0.37], [0.25, 0.72], 0.09, 0.09, mat, 'long-stroke');
  const mark = K.grp('check', [s1, s2]);
  const halo = soft(K, 0x5fe3a1, 0.8, 0); halo.position.set(0.01, 0.53, -0.08);
  const ring = ringN(K, 0x22a06b, { r0: 0.22, r1: 0.62, op: 0.55, at: [0, 0.52, -0.03] });
  const ch = chips(K, { n: 16, seed: 46, at: [0, 0.52, 0.05], v: 1.1, spread: 2, g: -0.8, size: 0.014, life: 0.6, mat: tint(K, 0x22c07a, 0xffffff) });
  const root = K.grp('check-root', [halo, mark, ring, ch]);
  return { root, update(t, p) {
    const out = E.in(K.seg(p, 0, 0.06)), pre = p < 0.07;
    grow(s1, pre ? 1 : E.out(K.seg(p, 0.08, 0.24))); grow(s2, pre ? 1 : E.out(K.seg(p, 0.24, 0.46)));
    const st = K.bump(p, 0.5, 0.58), up = K.bump(p, 0.46, 0.5), sc = pre ? Math.max(0.001, 1 - out) : 1;
    mark.scale.set(sc * (1 + 0.12 * up + 0.08 * st), sc * (1 + 0.12 * up - 0.12 * st), 1); mark.position.z = 0.05 * up;
    mat.emissiveIntensity = 0.6 * K.bump(p, 0.5, 0.8); halo.material.opacity = 0.7 * K.bump(p, 0.5, 0.85);
    ring.at(K.seg(p, 0.52, 0.85)); ch.at((p - 0.52) * 2.2);
  } };
} });

// 47 ─ Cross: two fast slashes, a red flash where they cross, red chips and a ring, then a firm head-shake "no"
def('cross', { name: 'Cross', group: 'idea', dur: 2.2, emotion: 'slashes, shakes', fit: [0.54, 0.52, 0.08], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const mat = M.gloss(C.red, { roughness: 0.18, emissive: new T.Color(0xff3a2a), emissiveIntensity: 0 });
  const a = stroke(K, [-0.2, 0.72], [0.2, 0.32], 0.09, 0.09, mat, 'slash'), b = stroke(K, [0.2, 0.72], [-0.2, 0.32], 0.09, 0.09, mat, 'slash');
  b.position.z = 0.012;
  const x = K.grp('cross', [a, b]), pivot = K.grp('cross-pivot', [x]);
  const flash = soft(K, 0xff5a3c, 0.9, 0); flash.position.set(0, 0.52, -0.06);
  const ring = ringN(K, 0xd93a2b, { r0: 0.2, r1: 0.6, op: 0.5, at: [0, 0.52, -0.03] }), ch = chips(K, { n: 14, seed: 47, at: [0, 0.52, 0.06], v: 1, spread: 1.8, g: -1.4, size: 0.014, life: 0.6, mat: tint(K, 0xe5483d, 0xffffff) });
  const root = K.grp('cross-root', [flash, pivot, ring, ch]);
  return { root, update(t, p) {
    const pre = p < 0.07, out = Math.max(0.001, 1 - E.in(K.seg(p, 0, 0.06)));
    grow(a, pre ? 1 : E.out5(K.seg(p, 0.08, 0.2))); grow(b, pre ? 1 : E.out5(K.seg(p, 0.26, 0.38)));
    const f = K.bump(p, 0.36, 0.56); mat.emissiveIntensity = 0.7 * f; flash.material.opacity = 0.75 * f;
    pivot.rotation.y = 0.45 * K.wob(p, 0.44, 0.92, 3); x.scale.setScalar((pre ? out : 1) * (1 + 0.06 * K.bump(p, 0.36, 0.44)));
    ring.at(K.seg(p, 0.38, 0.66)); ch.at((p - 0.38) * 2.2);
  } };
} });

// 48 ─ Crown: lifts off its velvet cushion, spins up and drops back with bounces; the cushion squashes, gold chips and a
// ring burst on the first landing, a gleam sweeps the gold and the pearls catch the light one by one
def('crown', { name: 'Crown', group: 'idea', dur: 2.6, emotion: 'lands, gleams', fit: [0.52, 0.4, 0.2], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const gold = M.gloss(0xe0a83a, { metalness: 0.5, roughness: 0.24, clearcoat: 1 });
  const parts = [K.mesh(K.lathe([0.22, 0.12, 0.26, 0.12, 0.262, 0.16, 0.255, 0.3, 0.262, 0.34, 0.22, 0.34], 72), gold, 'band'), K.mesh(new T.SphereGeometry(0.21, 48, 24, 0, PI * 2, 0, PI / 2), M.gloss(0x9e1b2b, { roughness: 0.6, sheen: 1, sheenColor: new T.Color(0xff6a7a) }), 'velvet', [0, 0.2, 0], null, [1, 0.9, 1])];
  const pearlMs = [];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2 + PI / 2; const sp = K.mesh(new T.ConeGeometry(0.06, 0.2, 4), gold, 'point', [0.235 * Math.cos(a), 0.43, 0.235 * Math.sin(a)]); sp.rotation.set(0.15 * Math.sin(a), 0, -0.15 * Math.cos(a)); parts.push(sp);
    const pm = M.gloss(0xfff8ee, { roughness: 0.12, iridescence: 0.6, emissive: new T.Color(0xfff1c0), emissiveIntensity: 0 }); pearlMs.push(pm); parts.push(K.mesh(new T.SphereGeometry(0.03, 20, 14), pm, 'pearl', [0.25 * Math.cos(a), 0.545, 0.25 * Math.sin(a)]));
    parts.push(K.mesh(new T.SphereGeometry(0.03, 20, 14), M.gloss(i % 2 ? C.red : C.blue, { roughness: 0.05 }), 'jewel', [0.262 * Math.cos(a + PI / 5), 0.23, 0.262 * Math.sin(a + PI / 5)], null, [1, 1, 0.6])); }
  const crown = K.grp('crown', parts);
  const velvet = M.gloss(0x7a1f3d, { roughness: 0.65, clearcoat: 0.1, sheen: 1, sheenColor: new T.Color(0xff9fc0), sheenRoughness: 0.4 }), tas = M.metal(C.gold, 0.2);
  const cushion = K.grp('cushion', [K.mesh(K.box(0.66, 0.1, 0.66, 0.05), velvet, 'cushion', [0, 0.05, 0]), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => K.mesh(new T.SphereGeometry(0.026, 16, 12), tas, 'tassel', [x * 0.32, 0.06, z * 0.32]))]);
  const gleam = K.sweep(0xffffff, 0.4);
  const ring = ringN(K, 0xf2b705, { r0: 0.2, r1: 0.6, op: 0.5, flat: true, at: [0, 0.104, 0] }), ch = chips(K, { n: 16, seed: 48, at: [0, 0.16, 0.1], v: 0.9, spread: 1.5, size: 0.014, life: 0.7 });
  const root = K.grp('crown-root', [cushion, crown, gleam, ring, ch]);
  const BASE = -0.02;
  return { root, update(t, p, v) {
    const upk = E.out(K.seg(p, 0, 0.12)), k = K.seg(p, 0.12, 0.46), y = p < 0.12 ? 0.28 * upk : 0.28 * (1 - E.bounce(k));
    crown.position.y = BASE + y; crown.rotation.y = p < 0.12 ? 0 : PI * 2.5 * (1 - E.out(k)); crown.rotation.z = p < 0.12 ? 0.25 * upk : 0.25 * (1 - E.out(k));
    const land = K.bump(p, 0.29, 0.36); K.sq(crown, 1 - 0.1 * land); cushion.scale.set(1 + 0.03 * land, 1 - 0.14 * land, 1 + 0.03 * land);
    ring.at(K.seg(p, 0.29, 0.52)); ch.at((p - 0.29) * 2.6);
    gleam.at(K.seg(p, 0.5, 0.74), [-0.3, 0.42 + BASE, 0.3], [0.3, 0.16 + BASE, 0.3]);
    pearlMs.forEach((m, i) => { m.emissiveIntensity = 0.9 * K.bump(p, 0.56 + i * 0.06, 0.72 + i * 0.06); });
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.3 * Math.min(1, y));
  } };
} });

// 49 ─ Calendar: on a desk stand, pages flip over the rings, 1 → 3 → 7 → 21 (the spaced-review days); the last date is
// circled in red with a ring and chips
def('calendar', { name: 'Calendar', group: 'idea', dur: 3, emotion: 'pages flip', fit: [0.5, 0.34, 0.12], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const nums = ['1', '3', '7', '21'];
  const tex = (n, circle) => K.canvasTex(320, 360, (g, w, h) => { g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h); g.fillStyle = '#d93a2b'; g.fillRect(0, 0, w, 84); g.fillStyle = '#ffffff'; g.font = '700 34px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DAY', w / 2, 44); g.fillStyle = '#161412'; g.font = '800 170px ' + K.FONT; g.fillText(n, w / 2, 222); if (circle) { g.strokeStyle = '#d93a2b'; g.lineWidth = 12; g.beginPath(); g.ellipse(w / 2, 222, 122, 96, -0.1, 0, PI * 2); g.stroke(); } });
  const W = 0.4, H = 0.45, top = 0.58;
  const pages = nums.map((n, i) => { const face = K.decal(tex(n, false), W, H, 'page-face'); face.position.set(0, -H / 2, 0.004); const back = K.mesh(K.box(W, H, 0.004, 0.002), M.matte(0xf1ebde, 0.8), 'page', [0, -H / 2, 0]); const g = K.grp('page-' + n, [back, face], [0, top, 0.02 - i * 0.006]); g.face = face; return g; });
  const plain = pages[3].face.material.map, circled = tex('21', true);
  const dark = M.gloss(0x1d1a17, { roughness: 0.25 });
  const stand = K.grp('stand', [K.mesh(K.box(W + 0.04, H + 0.04, 0.03, 0.012), dark, 'backboard', [0, top - H / 2, -0.03]), K.mesh(K.box(0.5, 0.1, 0.24, 0.02), dark, 'foot', [0, 0.05, -0.05])]);
  const rings = [-0.12, 0.12].map((x) => K.mesh(new T.TorusGeometry(0.03, 0.007, 10, 32), M.metal(C.chrome, 0.1), 'binder-ring', [x, top + 0.005, 0], [0, PI / 2, 0]));
  const ring = ringN(K, 0xd93a2b, { r0: 0.1, r1: 0.36, op: 0.5, at: [0, top - 0.25, 0.04] }), ch = chips(K, { n: 14, seed: 49, at: [0, top - 0.24, 0.05], v: 0.8, spread: 1.6, size: 0.013, life: 0.7 });
  const root = K.grp('calendar', [stand, ...pages, ...rings, ring, ch]);
  root.rotation.x = -0.12; root.position.z = 0.04;
  let shown = null;
  return { root, update(t, p) {
    [0, 1, 2].forEach((i) => { const a0 = 0.08 + i * 0.22, k = p < 0.06 ? 1 - K.seg(p, 0, 0.06) : K.seg(p, a0, a0 + 0.2), fl = E.io(Math.min(1, k / 0.7)), dr = E.in2(Math.max(0, (k - 0.7) / 0.3));
      pages[i].rotation.x = -PI * fl; pages[i].position.set(0, top - (H + 0.02) * dr, fl > 0.5 ? -0.075 - 0.004 * i : 0.02 - i * 0.006); });
    const want = p < 0.04 || p > 0.8 ? circled : plain; if (want !== shown) { pages[3].face.material.map = want; pages[3].face.material.needsUpdate = true; shown = want; }
    ring.at(K.seg(p, 0.8, 1)); ch.at((p - 0.8) * 3);
  } };
} });

// 50 ─ Card fan: the fan gathers into a stack and springs open again; the question card in the middle lifts, flips to show
// the green answer with a ring and chips, then flips back and slips into the fan: one review, done
def('cards', { name: 'Card fan', group: 'idea', dur: 2.8, emotion: 'fans out, flips', fit: [0.46, 0.42, 0.1], yaw: -0.15, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';
  const face = (glyph, col) => K.canvasTex(260, 360, (g, w, h) => { g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h); g.fillStyle = col; g.fillRect(0, 0, w, 54); g.font = '900 190px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(glyph, w / 2, h / 2 + 22); });
  const backT = K.canvasTex(260, 360, (g, w, h) => { g.fillStyle = '#1f4fa3'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(242,183,5,0.75)'; g.lineWidth = 4; for (let i = -6; i < 12; i++) { g.beginPath(); g.moveTo(i * 40, 0); g.lineTo(i * 40 + h, h); g.stroke(); g.beginPath(); g.moveTo(i * 40 + h, 0); g.lineTo(i * 40, h); g.stroke(); } g.strokeStyle = '#f2b705'; g.lineWidth = 10; g.strokeRect(16, 16, w - 32, h - 32); });
  const qT = face('?', '#1f4fa3'), aT = face('✓', '#22a06b');
  const cards = [0, 1, 2, 3, 4].map((i) => { const mid = i === 2; const body = K.mesh(K.box(0.26, 0.36, 0.008, 0.02), M.gloss(0xfbf8f1, { roughness: 0.25 }), 'card'); const f = K.decal(mid ? qT : backT, 0.25, 0.35, 'front'); f.position.z = 0.0046; const b = K.decal(mid ? aT : backT, 0.25, 0.35, 'back'); b.position.z = -0.0046; b.rotation.y = PI; const inner = K.grp('card-' + i, [body, f, b], [0, 0.18, 0]); const g = K.grp('card-pivot', [inner], [0, 0.22, -Math.abs(i - 2) * 0.006 + (mid ? 0.01 : 0)]); g.inner = inner; return g; });
  const ring = ringN(K, 0x22a06b, { r0: 0.12, r1: 0.42, op: 0.5, at: [0, 0.56, 0.02] }), ch = chips(K, { n: 14, seed: 50, at: [0, 0.6, 0.08], v: 0.8, spread: 1.8, size: 0.013, life: 0.7, mat: tint(K, 0x22c07a, 0xffd24a) });
  const glint = K.sweep(0xffffff, 0.35);
  const root = K.grp('cards', [...cards, ring, ch, glint]);
  return { root, update(t, p) {
    const fan = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : E.back(K.seg(p, 0.08, 0.3), 1.6);
    cards.forEach((c, i) => { c.rotation.z = (2 - i) * 0.24 * fan; });
    const mid = cards[2], lift = E.out(K.seg(p, 0.36, 0.48)) * (1 - E.in(K.seg(p, 0.88, 0.96))), flip = E.io(K.seg(p, 0.46, 0.62)) * (1 - E.io(K.seg(p, 0.78, 0.9)));
    mid.inner.position.set(0, 0.18 + 0.14 * lift, 0.06 * lift); mid.inner.rotation.y = PI * flip; mid.position.z = 0.01 + 0.03 * lift;
    ring.at(K.seg(p, 0.6, 0.82)); ch.at((p - 0.6) * 2.8);
    glint.at(K.seg(p, 0.64, 0.8), [-0.12, 0.72, 0.12], [0.12, 0.42, 0.12]);
  } };
} });

})();
