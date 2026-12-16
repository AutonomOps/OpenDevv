// explainer-gl-structures-10.js: structures 106-115: resize, skiplist, quadtree, linesweep, heapsort, radix, kmp, rolling,
// matrixmul, graphcolor. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-10.js'); return X.kit3; };
// Keyframed path: segs = [[a, b, [x, y, z], arcY, arcZ], ...]; between a and b the point eases to the target, bulging by
// arcY / arcZ at the middle of the move.
const pathA = (K, p, start, segs, out) => { let x = start[0], y = start[1], z = start[2] || 0; for (const s of segs) { const [a, b, q, ay, az] = s, k = K.seg(p, a, b); if (k <= 0) break; if (k < 1) { const e = K.E.io(k), sn = Math.sin(PI * k); out.set(K.lerp(x, q[0], e), K.lerp(y, q[1], e) + (ay || 0) * sn, K.lerp(z, q[2] || 0, e) + (az || 0) * sn); return out; } x = q[0]; y = q[1]; z = q[2] || 0; } out.set(x, y, z); return out; };

// 106 ─ Dynamic array: a new value bumps into the full array (it shakes red), a twice-as-long array pops in underneath,
// the four values hop down one by one, the new value drops into slot 4 and the old array shrinks away
def('resize', { name: 'Dynamic array', group: 'structure', dur: 3.4, emotion: 'full, doubles, copies', fit: [0.36, 0.37, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const VAL = ['3', '7', '1', '4'], W = 0.085, OY = 0.52, NY = 0.25, OX = (i) => -0.1275 + i * W, NX = (i) => -0.2975 + i * W;
  const cellG = K.box(0.08, 0.088, 0.014, 0.01);
  const oldM = M.gloss(0xe6dfd2, { roughness: 0.3, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), newM = M.gloss(0xe6dfd2, { roughness: 0.3, emissive: new T.Color(0x5fe3a1), emissiveIntensity: 0 });
  const oldArr = K.grp('old-array', VAL.map((_, i) => K.mesh(cellG, oldM, 'cell', [OX(i), 0, -0.034])), [0, OY, 0]);
  const newCells = []; for (let i = 0; i < 8; i++) newCells.push(K.grp('new-cell', [K.mesh(cellG, newM, 'cell', [0, 0, -0.034]), KT.digit(K, String(i), 0.026, [0, -0.064, -0.02], '#8f8476')], [NX(i), NY, 0]));
  const vals = VAL.map((v) => KT.tile(K, v, 0x2f6fe0, { w: 0.07, h: 0.07, d: 0.05, ink: '#ffffff' }));
  const nv = KT.tile(K, '9', 0xf2b705, { w: 0.07, h: 0.07, d: 0.05 });
  const badge = KT.tile(K, '×2', 0xe85a4f, { w: 0.1, h: 0.065, d: 0.03, ink: '#ffffff' }); badge.position.set(0.27, 0.39, 0.02);
  const ring = K.ring(0xf2b705, { flat: false, r0: 0.03, r1: 0.13, op: 0.8, at: [NX(4), NY, 0.03] });
  const sp = K.sparks({ n: 18, seed: 106, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.6, life: 0.6, at: [NX(4), NY + 0.04, 0.04] });
  const root = K.grp('resize', [oldArr, ...newCells, ...vals, nv, badge, ring, sp]);
  return { root, update(t, p, v) {
    const bump = K.bump(p, 0.08, 0.2);
    oldM.emissiveIntensity = 0.55 * bump; oldArr.position.x = 0.008 * bump * Math.sin(t * 70);
    const gone = E.in(K.seg(p, 0.82, 0.94)); oldArr.scale.setScalar(Math.max(0.001, 1 - gone)); oldArr.visible = gone < 0.999;
    newCells.forEach((g, i) => { const k = E.back(K.seg(p, 0.16 + i * 0.016, 0.28 + i * 0.016), 1.8); g.scale.setScalar(Math.max(0.001, k)); g.visible = k > 0.01; });
    newM.emissiveIntensity = 0.25 * K.bump(p, 0.28, 0.4);
    vals.forEach((g, i) => { const a = 0.3 + i * 0.08, k = K.seg(p, a, a + 0.12), e = E.io(k), s = Math.sin(PI * k);
      g.position.set(K.lerp(OX(i), NX(i), e), K.lerp(OY, NY, e) + 0.07 * s, 0.06 * s); g.rotation.y = -0.4 * s; g.m.emissiveIntensity = 0.45 * K.bump(p, a + 0.1, a + 0.2); });
    const a1 = E.out(K.seg(p, 0.02, 0.09)), back = E.out(K.seg(p, 0.1, 0.18)), k2 = K.seg(p, 0.64, 0.78), e2 = E.io(k2);
    let x = 0.3 - 0.09 * a1 + 0.05 * back, y = OY + 0.01 * Math.sin(t * 3);
    if (k2 > 0) { x = K.lerp(0.26, NX(4), e2); y = K.lerp(OY, NY, e2) + 0.1 * Math.sin(PI * k2); }
    nv.position.set(x, y, 0.06 * Math.sin(PI * k2)); nv.rotation.z = 0.25 * K.bump(p, 0.08, 0.16);
    K.sq(nv, 1 - 0.12 * K.bump(p, 0.085, 0.12) - 0.1 * K.bump(p, 0.77, 0.82)); nv.m.emissiveIntensity = 0.5 * K.bump(p, 0.76, 0.9);
    badge.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.16, 0.26), 2) * (1 - E.in(K.seg(p, 0.6, 0.68))))); badge.visible = p > 0.16 && p < 0.68;
    ring.at(K.seg(p, 0.78, 0.94)); sp.at((p - 0.78) * 3.4);
    if (bump > 0.3) v.shake = [0.004 * bump * Math.sin(t * 80), 0];
  } };
} });

// 107 ─ Skip list: a search for 9 rides the top express lane from H over 1 to 8 (the towers it skips dip as it flies over),
// drops a lane, peeks at 12 (too big, red), drops again and lands on 9, which glows green
def('skiplist', { name: 'Skip list', group: 'structure', dur: 3.4, emotion: 'express lanes skip ahead', fit: [0.37, 0.37, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const VAL = [1, 3, 4, 6, 8, 9, 12, 15], HT = [3, 1, 2, 1, 3, 1, 2, 1], LC = [0xf4f1ea, 0x8fe3d6, 0x9fc0ff];
  const XS = (i) => -0.25 + i * 0.08, HX = -0.34, LY = (l) => 0.22 + l * 0.14;
  const tiles = {}, all = [];
  const add = (key, txt, col, x, l, ink) => { const g = KT.tile(K, txt, col, { w: 0.056, h: 0.056, d: 0.04, ink: ink || '#161412' }); g.position.set(x, LY(l), 0); g.base = g.position.clone(); tiles[key] = g; all.push(g); };
  for (let l = 0; l < 3; l++) add('h' + l, 'H', 0x3b3f4a, HX, l, '#ffffff');
  VAL.forEach((v, i) => { for (let l = 0; l < HT[i]; l++) add(i + ':' + l, String(v), LC[l], XS(i), l); });
  const lm = M.gloss(0x8a8f99, { roughness: 0.3 }), links = [];
  for (let l = 0; l < 3; l++) { let prev = HX; VAL.forEach((v, i) => { if (HT[i] > l) { const m = S.link(lm, 0.0045); S.place(m, S.V(prev + 0.03, LY(l), -0.005), S.V(XS(i) - 0.03, LY(l), -0.005)); links.push(m); prev = XS(i); } }); }
  const beadM = M.emit(0xffd24a, 2.4, 0xffd24a), bead = K.mesh(new T.SphereGeometry(0.016, 20, 14), beadM, 'search-bead'), bg = K.glow(0xffd24a, 0.12, 0);
  const trail = [0, 1, 2, 3, 4].map((i) => K.glow(0xffe08a, 0.07 - i * 0.01, 0));
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.03, r1: 0.12, op: 0.85, at: [XS(5), LY(0), 0.03] });
  const sp = K.sparks({ n: 20, seed: 107, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.5, life: 0.6, at: [XS(5), LY(0) + 0.03, 0.04] });
  const root = K.grp('skiplist', [...all, ...links, bead, bg, ...trail, ring, sp]);
  const Z = 0.045, P0 = [HX, LY(2), Z];
  const SEG = [[0.08, 0.18, [XS(0), LY(2), Z], 0.03], [0.2, 0.34, [XS(4), LY(2), Z], 0.06], [0.38, 0.46, [XS(4), LY(1), Z]], [0.48, 0.53, [XS(5) - 0.02, LY(1), Z]], [0.55, 0.6, [XS(4), LY(1), Z]], [0.62, 0.7, [XS(4), LY(0), Z]], [0.72, 0.8, [XS(5), LY(0), Z], 0.03]];
  const VIS = [['h2', 0.04], ['0:2', 0.18], ['4:2', 0.34], ['4:1', 0.46], ['4:0', 0.7]];
  const q = new T.Vector3(), green = new T.Color(0x2fd27a), red = new T.Color(0xff3b2f), gold = new T.Color(0xffd27a);
  return { root, update(t, p) {
    const on = K.seg(p, 0.02, 0.06) * (1 - K.seg(p, 0.92, 0.98));
    pathA(K, p, P0, SEG, q); bead.position.copy(q); bg.position.copy(q); bead.scale.setScalar(Math.max(0.001, on)); bg.material.opacity = on;
    trail.forEach((g, i) => { pathA(K, Math.max(0, p - (i + 1) * 0.012), P0, SEG, q); g.position.copy(q); g.material.opacity = on * 0.7 * (1 - i / 5); });
    all.forEach((g) => { g.m.emissive.copy(gold); g.m.emissiveIntensity = 0; g.position.copy(g.base); g.scale.setScalar(1); });
    VIS.forEach(([k, a]) => { tiles[k].m.emissiveIntensity = 0.55 * K.bump(p, a - 0.02, a + 0.14); });
    const pk = K.bump(p, 0.5, 0.6), g12 = tiles['6:1']; g12.m.emissive.copy(red); g12.m.emissiveIntensity = 0.8 * pk; g12.position.x = g12.base.x + 0.006 * pk * Math.sin(t * 70);
    const f = K.seg(p, 0.78, 0.84), g9 = tiles['5:0']; g9.m.emissive.copy(green); g9.m.emissiveIntensity = 0.9 * f * (0.85 + 0.15 * Math.sin(t * 5)); g9.scale.setScalar(1 + 0.25 * K.bump(p, 0.78, 0.9));
    if (p >= 0.2 && p <= 0.34) [1, 2, 3].forEach((i) => { for (let l = 0; l < HT[i]; l++) { const g = tiles[i + ':' + l], d = Math.abs(bead.position.x - g.base.x); g.position.y = g.base.y - 0.014 * Math.max(0, 1 - d / 0.04); } });
    ring.at(K.seg(p, 0.8, 0.96)); sp.at((p - 0.8) * 3.5);
  } };
} });

// 108 ─ Quadtree: the board clears, six points drop in; the board splits in four (cyan lines grow from the centre, the
// quarters pop up in tints), the crowded quarter splits again, and its crowded corner splits once more
def('quadtree', { name: 'Quadtree', group: 'structure', dur: 3.4, emotion: 'squares split in four', fit: [0.4, 0.05, 0.62], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const TOP = 0.031;
  const board = K.mesh(K.box(0.56, 0.03, 0.56, 0.014), M.gloss(0x1e2430, { roughness: 0.28 }), 'board', [0, 0.015, 0]);
  const SPL = [{ c: [0, 0], h: 0.26, at: 0.28 }, { c: [-0.13, -0.13], h: 0.13, at: 0.46 }, { c: [-0.195, -0.195], h: 0.065, at: 0.64 }];
  const TINT = [[0x9fc0ff, 0x8fe3d6, 0xc4b0ff, 0xffc4a8], [0xb7d0ff, 0xa6eadf, 0xd3c4ff, 0xffd3bd], [0xcbdcff, 0xbdf0e7, 0xe0d6ff, 0xffe0cf]];
  const lineM = M.gloss(0xffffff, { roughness: 0.2, emissive: new T.Color(0x63e6ff), emissiveIntensity: 0.7 });
  const lines = [], plates = [];
  SPL.forEach((s, li) => {
    const y = TOP + 0.012 + li * 0.003;
    const hx = K.mesh(K.box(1, 0.01, 0.01, 0.004), lineM, 'split-line', [s.c[0], y, s.c[1]]), hz = K.mesh(K.box(0.01, 0.01, 1, 0.004), lineM, 'split-line', [s.c[0], y, s.c[1]]);
    hx.L = 2 * s.h; hz.L = 2 * s.h; hx.ax = 'x'; hz.ax = 'z'; hx.sp = s; hz.sp = s; lines.push(hx, hz);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dz], qi) => { const c = [s.c[0] + (dx * s.h) / 2, s.c[1] + (dz * s.h) / 2], m = K.mesh(K.box(s.h * 0.94, 0.004, s.h * 0.94, 0.0018), M.gloss(TINT[li][qi], { roughness: 0.35 }), 'cell', [c[0], TOP + 0.002 + li * 0.003, c[1]]); m.at = s.at; const nx = SPL[li + 1]; m.end = nx && Math.abs(nx.c[0] - c[0]) < 1e-6 && Math.abs(nx.c[1] - c[1]) < 1e-6 ? nx.at : 9; plates.push(m); });
  });
  const PTS = [[-0.23, -0.225], [-0.16, -0.17], [-0.07, -0.09], [0.14, -0.12], [-0.12, 0.15], [0.11, 0.13]];
  const ptM = M.gloss(0xffd24a, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.3 });
  const pts = PTS.map(([x, z]) => { const m = K.mesh(new T.SphereGeometry(0.017, 24, 16), ptM, 'point'); m.x0 = x; m.z0 = z; return m; });
  const rings = SPL.map((s) => K.ring(0x63e6ff, { r0: 0.02, r1: s.h * 1.2, op: 0.8, at: [s.c[0], TOP + 0.016, s.c[1]] }));
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('quadtree', [board, ...plates, ...lines, ...pts, ...rings, glint]);
  return { root, update(t, p) {
    const pre = p < 0.06 ? 1 - E.in(K.seg(p, 0, 0.05)) : 0;
    lines.forEach((m) => { const k = Math.max(pre, E.out(K.seg(p, m.sp.at, m.sp.at + 0.1))), L = Math.max(0.001, m.L * k); if (m.ax === 'x') m.scale.set(L, 1, 1); else m.scale.set(1, 1, L); m.visible = k > 0.01; });
    plates.forEach((m) => { const k = Math.max(pre * (m.end > 1 ? 1 : 0), E.back(K.seg(p, m.at + 0.04, m.at + 0.14), 1.6) * (1 - K.seg(p, m.end, m.end + 0.03))); m.scale.set(Math.max(0.001, k), 1, Math.max(0.001, k)); m.visible = k > 0.01; });
    pts.forEach((m, i) => { const a = 0.08 + i * 0.03, k = K.seg(p, a, a + 0.1), up = E.in(K.seg(p, 0, 0.05)); const y = p < 0.06 ? TOP + 0.017 + 0.3 * up : TOP + 0.017 + 0.3 * (1 - E.bounce(k)); m.position.set(m.x0, y, m.z0); m.visible = p < 0.05 || k > 0; m.scale.setScalar(1 + 0.35 * K.bump(p, 0.82 + i * 0.015, 0.9 + i * 0.015)); });
    ptM.emissiveIntensity = 0.3 + 0.9 * K.bump(p, 0.8, 0.98);
    rings.forEach((r, i) => r.at(K.seg(p, SPL[i].at, SPL[i].at + 0.16)));
    glint.at(K.seg(p, 0.84, 1), [-0.28, 0.06, -0.28], [0.28, 0.06, 0.28]);
  } };
} });

// 109 ─ Line sweep: a red line crosses the number line; every interval lights teal while the line is inside it and goes
// grey once passed; the counter of open intervals ticks 0 → 3 and flashes gold at the busiest moment
def('linesweep', { name: 'Line sweep', group: 'structure', dur: 3.4, emotion: 'a line crosses events', fit: [0.37, 0.43, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const IV = [[-0.28, -0.02, 0.54], [-0.16, 0.12, 0.44], [-0.06, 0.26, 0.34], [0.16, 0.3, 0.24]], AY = 0.15;
  const cap = M.gloss(0x2a2d35, { roughness: 0.3 }), done = new T.Color(0xc9c2b6), fresh = new T.Color(0xf4f1ea);
  const bars = IV.map(([a, b, y]) => { const m = M.gloss(0xf4f1ea, { roughness: 0.2, emissive: new T.Color(0x22c7b8), emissiveIntensity: 0 }); const g = K.grp('interval', [K.mesh(K.box(b - a, 0.032, 0.032, 0.012), m, 'interval', [(a + b) / 2, y, 0]), K.mesh(new T.SphereGeometry(0.014, 16, 12), cap, 'endpoint', [a, y, 0]), K.mesh(new T.SphereGeometry(0.014, 16, 12), cap, 'endpoint', [b, y, 0])]); g.m = m; g.a = a; g.b = b; return g; });
  const axis = K.mesh(K.box(0.7, 0.008, 0.008, 0.003), cap, 'axis', [0, AY, 0]);
  const ticks = []; IV.forEach(([a, b]) => [a, b].forEach((x) => ticks.push(K.mesh(K.box(0.006, 0.026, 0.006, 0.002), cap, 'event', [x, AY, 0]))));
  const lineM = M.emit(0xff5a3c, 2.2, 0xff5a3c), foot = K.glow(0xff7a5a, 0.12, 0.9);
  const line = K.grp('sweep', [K.mesh(K.box(0.008, 0.46, 0.008, 0.003), lineM, 'sweep-line', [0, 0.385, 0.02]), foot, K.mesh(new T.ConeGeometry(0.018, 0.035, 20), lineM, 'sweep-head', [0, 0.632, 0.02], [PI, 0, 0])]);
  foot.position.set(0, AY, 0.03);
  const cnt = ['0', '1', '2', '3'].map((s, i) => { const g = KT.tile(K, s, i === 3 ? 0xf2b705 : 0x2f6fe0, { w: 0.07, h: 0.07, d: 0.045, ink: i === 3 ? '#161412' : '#ffffff' }); g.position.set(0, 0.7, 0); return g; });
  const ring = K.ring(0xf2b705, { flat: false, r0: 0.03, r1: 0.13, op: 0.85, at: [0, 0.7, 0.03] });
  const sp = K.sparks({ n: 18, seed: 109, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.5, life: 0.6, at: [0, 0.73, 0.04] });
  const pops = IV.map(([a, b, y]) => K.ring(0x22c7b8, { flat: false, r0: 0.01, r1: 0.06, op: 0.8, at: [a, y, 0.02] }));
  const EV = IV.flatMap(([a, b]) => [a, b]);
  const root = K.grp('linesweep', [axis, ...ticks, ...bars, line, ...cnt, ring, sp, ...pops]);
  return { root, update(t, p) {
    const x = -0.34 + 0.68 * E.io(K.seg(p, 0.06, 0.94)); line.position.x = x;
    let c = 0;
    bars.forEach((g, i) => { const on = E.sm(K.seg(x, g.a - 0.005, g.a + 0.02)) * (1 - E.sm(K.seg(x, g.b - 0.02, g.b + 0.005))), past = E.sm(K.seg(x, g.b - 0.01, g.b + 0.02)); if (x >= g.a && x <= g.b) c++;
      g.m.emissiveIntensity = 0.75 * on; g.m.color.copy(fresh).lerp(done, past); g.children[0].scale.set(1, 1 + 0.25 * on, 1 + 0.25 * on); pops[i].at(K.seg(x, g.a, g.a + 0.08)); });
    const ev = EV.reduce((m, e) => Math.min(m, Math.abs(x - e)), 1), pop = Math.max(0, 1 - ev / 0.03);
    cnt.forEach((g, i) => { g.visible = i === c; g.scale.setScalar(1 + 0.18 * pop); }); cnt[3].m.emissiveIntensity = c === 3 ? 0.6 : 0;
    ring.at(K.seg(x, -0.06, 0.02)); sp.at((x + 0.06) * 8);
    lineM.emissiveIntensity = 2.2 + 0.5 * Math.sin(t * 8);
  } };
} });

// 110 ─ Heap sort: the max (9) leaves the root for the sorted shelf and turns gold; the last leaf jumps to the root and
// sinks, swapping with its larger child; then 8 leaves for the shelf too, and 5 sinks under 7
def('heapsort', { name: 'Heap sort', group: 'structure', dur: 3.6, emotion: 'the max moves to the end', fit: [0.36, 0.39, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const SL = [[-0.06, 0.58], [-0.19, 0.42], [0.08, 0.42], [-0.27, 0.26], [-0.12, 0.26], [0.0, 0.26]], SH = [[0.25, 0.24], [0.25, 0.37]];
  const EDG = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]], edgeM = M.gloss(0x8a8f99, { roughness: 0.3 });
  const edges = EDG.map(() => S.link(edgeM, 0.006));
  const shelf = K.grp('sorted', [K.mesh(K.box(0.13, 0.34, 0.02, 0.012), M.gloss(0x2a2d35, { roughness: 0.3 }), 'shelf', [0, 0, -0.07]), K.mesh(K.box(0.13, 0.012, 0.09, 0.005), M.metal(C.gold, 0.25), 'shelf-lip', [0, -0.12, -0.03])], [0.25, 0.31, 0]);
  const VALS = [9, 7, 8, 3, 5, 6];
  const nodes = VALS.map((v) => S.node(v, 0x2f6fe0, 0.048, '#ffffff'));
  const P = { 9: [SL[0], [[0.1, 0.24, SH[0], 0.1, 0.06]]], 6: [SL[5], [[0.26, 0.36, SL[0], 0.08, 0.05], [0.42, 0.52, SL[2], 0, 0.05]]], 8: [SL[2], [[0.42, 0.52, SL[0], 0, -0.05], [0.56, 0.7, SH[1], 0.1, 0.06]]], 5: [SL[4], [[0.72, 0.8, SL[0], 0.08, 0.05], [0.86, 0.94, SL[1], 0, 0.05]]], 7: [SL[1], [[0.86, 0.94, SL[0], 0, -0.05]]], 3: [SL[3], []] };
  const LAND = { 9: 0.24, 8: 0.7 };
  const gold = new T.Color(0xf2b705), blue = new T.Color(0x2f6fe0);
  const rings = SH.map((s) => K.ring(0xf2b705, { flat: false, r0: 0.03, r1: 0.12, op: 0.8, at: [s[0], s[1], 0.03] }));
  const sp = K.sparks({ n: 18, seed: 110, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.5, life: 0.6, at: [SH[1][0], SH[1][1], 0.04] });
  const root = K.grp('heapsort', [shelf, ...edges, ...nodes, ...rings, sp]);
  const q = new T.Vector3(), A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p) {
    VALS.forEach((v, i) => { const [st, sg] = P[v]; pathA(K, p, st, sg, q); nodes[i].position.copy(q); const g = LAND[v] ? E.sm(K.seg(p, LAND[v] - 0.04, LAND[v] + 0.02)) : 0; nodes[i].m.color.copy(blue).lerp(gold, g); nodes[i].m.emissiveIntensity = 0; nodes[i].scale.setScalar(1 + (LAND[v] ? 0.18 * K.bump(p, LAND[v], LAND[v] + 0.07) : 0)); });
    const cmp1 = K.bump(p, 0.36, 0.44), cmp2 = K.bump(p, 0.8, 0.88);
    nodes[1].m.emissiveIntensity = 0.35 * cmp1 + 0.6 * cmp2; nodes[2].m.emissiveIntensity = 0.7 * cmp1; nodes[5].m.emissiveIntensity = 0.35 * cmp2;
    EDG.forEach(([a, b], i) => { let k = 1; if (b === 5) k = 1 - E.io(K.seg(p, 0.27, 0.33)); if (b === 4) k = 1 - E.io(K.seg(p, 0.73, 0.79)); A.set(SL[a][0], SL[a][1], -0.012); B.set(SL[b][0], SL[b][1], -0.012); S.place(edges[i], A, B, Math.max(0.001, k)); edges[i].visible = k > 0.01; });
    rings[0].at(K.seg(p, 0.24, 0.4)); rings[1].at(K.seg(p, 0.7, 0.86)); sp.at((p - 0.7) * 2.6);
  } };
} });
// 111 ─ Radix sort: pass 1 lights every ones digit red and drops the tiles into buckets 1-4 in order, then lifts them back
// in bucket order; pass 2 does the same with the tens digit; the row ends sorted and a hop runs along it
def('radix', { name: 'Radix sort', group: 'structure', dur: 3.6, emotion: 'digits sort pass by pass', fit: [0.36, 0.38, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const NUM = ['31', '12', '43', '24', '22'], SX = (i) => -0.24 + i * 0.12, RY = 0.58, BX = (d) => -0.225 + (d - 1) * 0.15, BY = (j) => 0.17 + j * 0.08;
  const tiles = NUM.map((s) => { const m = M.gloss(0xf4f1ea, { roughness: 0.2, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 }); const g = K.grp('number', [K.mesh(K.box(0.1, 0.075, 0.05, 0.014), m, 'tile')]); g.m = m;
    g.dg = [0, 1].map((k) => { const n = KT.digit(K, s[k], 0.05, [-0.022 + k * 0.044, 0, 0.0262]), h = KT.digit(K, s[k], 0.05, [-0.022 + k * 0.044, 0, 0.0264], '#e5483d'); h.scale.setScalar(1.15); g.add(n, h); return [n, h]; }); return g; });
  const bm = M.glass(0x9fc0ff, { opacity: 0.22 }), bb = M.gloss(0x2f6fe0, { roughness: 0.25 });
  const buckets = [1, 2, 3, 4].map((d) => K.grp('bucket', [K.mesh(K.box(0.12, 0.016, 0.08, 0.006), bb, 'bucket-base'), K.mesh(K.box(0.12, 0.2, 0.008, 0.004), bm, 'bucket-back', [0, 0.1, -0.04]), K.mesh(K.box(0.008, 0.2, 0.08, 0.003), bm, 'bucket-side', [-0.06, 0.1, 0]), K.mesh(K.box(0.008, 0.2, 0.08, 0.003), bm, 'bucket-side', [0.06, 0.1, 0]), KT.digit(K, String(d), 0.04, [0, -0.036, 0.045], '#2f6fe0')], [BX(d), 0.124, 0]));
  const pass = (order, k) => { const Bk = { 1: [], 2: [], 3: [], 4: [] }; order.forEach((n) => Bk[+NUM[n][k]].push(n)); const out = [].concat(Bk[1], Bk[2], Bk[3], Bk[4]), at = {}; [1, 2, 3, 4].forEach((d) => Bk[d].forEach((n, j) => { at[n] = [BX(d), BY(j), 0]; })); return { out, at }; };
  const O0 = [0, 1, 2, 3, 4], P1 = pass(O0, 1), P2 = pass(P1.out, 0), PA = [0.04, 0.47];
  const segs = NUM.map((_, n) => { const s = []; [[O0, P1], [P1.out, P2]].forEach(([ord, ps], pi) => { const a = PA[pi], k = ord.indexOf(n), d0 = a + 0.06 + k * 0.03, nk = ps.out.indexOf(n), r0 = a + 0.28 + nk * 0.012; s.push([d0, d0 + 0.08, ps.at[n], 0.04, 0.03]); s.push([r0, r0 + 0.08, [SX(nk), RY, 0], 0.02, 0.07]); }); return s; });
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('radix', [...buckets, ...tiles, glint]);
  const q = new T.Vector3();
  return { root, update(t, p) {
    const h1 = K.seg(p, PA[0], PA[0] + 0.03) * (1 - K.seg(p, PA[0] + 0.4, PA[0] + 0.42)), h2 = K.seg(p, PA[1], PA[1] + 0.03) * (1 - K.seg(p, PA[1] + 0.4, PA[1] + 0.42)), hi = [h2, h1];
    tiles.forEach((g, n) => { pathA(K, p, [SX(n), RY, 0], segs[n], q); const nk = P2.out.indexOf(n), hop = K.bump(p, 0.9 + nk * 0.016, 0.96 + nk * 0.016); g.position.set(q.x, q.y + 0.03 * hop, q.z);
      g.dg.forEach(([nn, hh], k) => { const on = hi[k] > 0.5; nn.visible = !on; hh.visible = on; }); g.m.emissiveIntensity = 0.45 * hop; });
    glint.at(K.seg(p, 0.9, 1), [-0.3, RY + 0.05, 0.04], [0.3, RY - 0.05, 0.04]);
  } };
} });

// 112 ─ Pattern match: the pattern ABABC is compared letter by letter (green), C fails against A (red); the pattern
// jumps two places at once, keeping the AB it already matched, and finishes the match with a ring
def('kmp', { name: 'Pattern match', group: 'structure', dur: 3.6, emotion: 'pattern slides and skips', fit: [0.34, 0.41, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const TXT = 'ABABABC', PAT = 'ABABC', TX = (i) => -0.24 + i * 0.08, TY = 0.5, PY = 0.34;
  const text = [...TXT].map((ch, i) => { const g = KT.tile(K, ch, 0xf4f1ea, { w: 0.066, h: 0.066, d: 0.045 }); g.position.set(TX(i), TY, 0); return g; });
  const pat = [...PAT].map((ch, j) => { const g = KT.tile(K, ch, 0x2f6fe0, { w: 0.066, h: 0.066, d: 0.045, ink: '#ffffff' }); g.position.set(TX(j), 0, 0); return g; });
  const patG = K.grp('pattern', pat, [0, PY, 0]);
  const ptr = K.mesh(new T.ConeGeometry(0.013, 0.028, 16), M.gloss(0xf2b705, { emissive: new T.Color(0xffb800), emissiveIntensity: 0.6 }), 'compare-pointer', null, [PI, 0, 0]);
  const CMP = [[0.08, 0], [0.14, 1], [0.2, 2], [0.26, 3], [0.32, 4], [0.56, 4], [0.62, 5], [0.68, 6]];
  const GT = [[[0.08, 0.4]], [[0.14, 0.4]], [[0.2, 9]], [[0.26, 9]], [[0.56, 9]], [[0.62, 9]], [[0.68, 9]]], GP = [[[0.08, 9]], [[0.14, 9]], [[0.2, 0.4], [0.56, 9]], [[0.26, 0.4], [0.62, 9]], [[0.68, 9]]];
  const lvl = (iv, p) => iv.reduce((m, [a, b]) => Math.max(m, K.seg(p, a, a + 0.03) * (1 - K.seg(p, b, b + 0.03))), 0);
  const green = new T.Color(0x2fd27a), red = new T.Color(0xff3b2f), gold = new T.Color(0xffc23a);
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.12, r1: 0.32, op: 0.75, at: [TX(4), PY, 0.03] });
  const sp = K.sparks({ n: 22, seed: 112, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.5, life: 0.6, at: [TX(4), PY + 0.04, 0.04] });
  const trail = [0, 1, 2].map((i) => K.glow(0x9fc0ff, 0.06 - i * 0.012, 0));
  const root = K.grp('kmp', [...text, patG, ptr, ring, sp, ...trail]);
  const paint = (g, gl, rd, gd) => { let c = green, I = 0.6 * gl; if (0.9 * rd > I) { c = red; I = 0.9 * rd; } if (0.8 * gd > I) { c = gold; I = 0.8 * gd; } g.m.emissive.copy(c); g.m.emissiveIntensity = I; };
  return { root, update(t, p, v) {
    const sk = E.io(K.seg(p, 0.4, 0.5)), arc = Math.sin(PI * K.seg(p, 0.4, 0.5)), miss = K.bump(p, 0.32, 0.42);
    patG.position.set(0.16 * sk + 0.006 * miss * Math.sin(t * 70), PY + 0.07 * arc, 0.04 * arc);
    trail.forEach((g, i) => { g.position.set(TX(2) + 0.16 * Math.max(0, sk - (i + 1) * 0.12), PY + 0.07 * arc, 0.05); g.material.opacity = 0.7 * arc * (1 - i / 3); });
    text.forEach((g, i) => paint(g, lvl(GT[i], p), i === 4 ? miss : 0, 0));
    pat.forEach((g, j) => { paint(g, lvl(GP[j], p), j === 4 ? miss : 0, j < 2 ? K.bump(p, 0.4, 0.52) : 0); g.scale.setScalar(1 + 0.2 * K.bump(p, 0.72 + j * 0.02, 0.8 + j * 0.02)); });
    let pi = 0; CMP.forEach((c, n) => { if (p >= c[0] - 0.04) pi = n; }); const c0 = CMP[Math.max(0, pi - 1)], c1 = CMP[pi], kx = E.io(K.seg(p, c1[0] - 0.04, c1[0]));
    ptr.position.set(K.lerp(TX(c0[1]), TX(c1[1]), kx), (TY + PY) / 2 + 0.005 * Math.sin(t * 6), 0.04); ptr.visible = p > 0.03 && p < 0.74;
    ring.at(K.seg(p, 0.72, 0.9)); sp.at((p - 0.72) * 2.6);
    if (miss > 0.3) v.shake = [0.003 * miss * Math.sin(t * 80), 0];
  } };
} });

// 113 ─ Rolling hash: the window over 3 1 4 slides one step at a time; the digit that leaves flies up as a red −3, the one
// that enters as a green +1, and the hash flips from 8 to 6 to 10; 10 is the target, so it all glows
def('rolling', { name: 'Rolling hash', group: 'structure', dur: 3.4, emotion: 'window hash updates', fit: [0.35, 0.4, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const DIG = [3, 1, 4, 1, 5, 9], DX = (i) => -0.25 + i * 0.1, TY = 0.3, HY = 0.56;
  const tiles = DIG.map((d, i) => { const g = KT.tile(K, String(d), 0xf4f1ea, { w: 0.08, h: 0.08, d: 0.05 }); g.position.set(DX(i), TY, 0); return g; });
  const winM = M.gloss(0x2f6fe0, { roughness: 0.2, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 });
  const win = K.grp('window', [K.mesh(K.box(0.31, 0.12, 0.08, 0.02), M.glass(0x9fc0ff, { opacity: 0.2 }), 'window'), ...[-1, 1].map((s) => K.mesh(K.box(0.012, 0.13, 0.085, 0.004), winM, 'window-edge', [s * 0.155, 0, 0]))]);
  const htex = K.canvasTex(256, 160, () => {}); let last = -1;
  const show = (val) => { if (val === last) return; last = val; htex.redraw((g, w, h) => { g.fillStyle = '#1e2430'; g.fillRect(0, 0, w, h); g.fillStyle = '#9fc0ff'; g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('hash', w / 2, 40); g.fillStyle = '#ffffff'; g.font = '800 92px ' + K.FONT; g.textBaseline = 'middle'; g.fillText(String(val), w / 2, 106); }); };
  show(8);
  const hashM = M.gloss(0x1e2430, { roughness: 0.25, emissive: new T.Color(0xf2b705), emissiveIntensity: 0 });
  const hash = K.grp('hash', [K.mesh(K.box(0.16, 0.1, 0.04, 0.016), hashM, 'hash-tile'), K.mesh(new T.PlaneGeometry(0.15, 0.094), new T.MeshBasicMaterial({ name: 'hash-value', map: htex }), 'hash-value', [0, 0, 0.0205])]);
  const target = KT.tile(K, '10', 0xf2b705, { w: 0.08, h: 0.07, d: 0.04 }); target.position.set(0.28, HY, 0);
  const eq = KT.digit(K, '=', 0.05, [0.2, HY, 0.01], '#8f8476');
  const CH = [['−3', 0, 0.14, 1, 0], ['+1', 3, 0.14, 1, 1], ['−1', 1, 0.36, 2, 0], ['+5', 4, 0.36, 2, 1]].map(([s, i, a, to, plus]) => { const g = KT.tile(K, s, plus ? 0x2fd27a : 0xe5483d, { w: 0.075, h: 0.055, d: 0.03, ink: '#ffffff' }); g.i = i; g.a = a; g.to = to; return g; });
  const ring = K.ring(0xf2b705, { flat: false, r0: 0.05, r1: 0.16, op: 0.8, at: [DX(3), HY, 0.03] });
  const sp = K.sparks({ n: 20, seed: 113, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.5, life: 0.6, at: [DX(3), HY + 0.04, 0.04] });
  const root = K.grp('rolling', [...tiles, win, hash, target, eq, ...CH, ring, sp]);
  return { root, update(t, p) {
    const s = E.io(K.seg(p, 0.14, 0.26)) + E.io(K.seg(p, 0.36, 0.48)), x = DX(1) + 0.1 * s;
    win.position.set(x, TY, 0); hash.position.set(x, HY + 0.008 * Math.sin(t * 2), 0);
    show(p < 0.24 ? 8 : p < 0.46 ? 6 : 10); hash.scale.setScalar(1 + 0.15 * (K.bump(p, 0.23, 0.3) + K.bump(p, 0.45, 0.52)));
    tiles.forEach((g, i) => { const inside = Math.max(0, 1 - Math.abs(DX(i) - x) / 0.16); g.m.emissiveIntensity = 0.3 * Math.min(1, inside * 1.5); });
    CH.forEach((g) => { const k = K.seg(p, g.a, g.a + 0.1), e = E.in(k); g.visible = k > 0 && k < 1; g.position.set(K.lerp(DX(g.i), DX(g.to), e), K.lerp(TY + 0.08, HY, e) + 0.05 * Math.sin(PI * k), 0.05); g.scale.setScalar(Math.max(0.001, 1 - 0.7 * e)); });
    const m = K.seg(p, 0.5, 0.56); hashM.emissiveIntensity = 0.6 * m * (0.8 + 0.2 * Math.sin(t * 5)); winM.emissiveIntensity = 0.9 * m; target.m.emissiveIntensity = 0.5 * m; target.scale.setScalar(1 + 0.15 * K.bump(p, 0.5, 0.62));
    ring.at(K.seg(p, 0.5, 0.7)); sp.at((p - 0.5) * 2.6);
  } };
} });

// 114 ─ Matrix multiply: for each result cell, a row of A and a column of B light up, four beads fly into the cell and its
// value pops in: 19, 22, 43, 50
def('matrixmul', { name: 'Matrix multiply', group: 'structure', dur: 3.6, emotion: 'row meets column', fit: [0.33, 0.41, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const A = [[1, 2], [3, 4]], B = [[5, 6], [7, 8]], CV = [[19, 22], [43, 50]];
  const AX = (c) => -0.195 + c * 0.09, BX = (c) => 0.105 + c * 0.09, BY = (r) => 0.6 - r * 0.09, CY = (r) => 0.3 - r * 0.09;
  const panel = (x, y, col) => K.mesh(K.box(0.2, 0.2, 0.012, 0.02), M.gloss(col, { roughness: 0.35 }), 'matrix-panel', [x, y, -0.035]);
  const panels = [panel(-0.15, 0.255, 0xdfe8fb), panel(0.15, 0.555, 0xd9f2ee), panel(0.15, 0.255, 0xf6eedb)];
  const tA = A.map((row, r) => row.map((v, c) => { const g = KT.tile(K, v, 0x2f6fe0, { w: 0.075, h: 0.075, d: 0.04, ink: '#ffffff' }); g.position.set(AX(c), CY(r), 0); return g; }));
  const tB = B.map((row, r) => row.map((v, c) => { const g = KT.tile(K, v, 0x14a3a0, { w: 0.075, h: 0.075, d: 0.04, ink: '#ffffff' }); g.position.set(BX(c), BY(r), 0); return g; }));
  const tC = CV.map((row, r) => row.map((v, c) => { const g = KT.tile(K, v, 0xf4f1ea, { w: 0.075, h: 0.075, d: 0.04 }); g.position.set(BX(c), CY(r), 0); return g; }));
  const ORD = [[0, 0], [0, 1], [1, 0], [1, 1]], T0 = (k) => 0.12 + k * 0.2;
  const beads = [0, 1, 2, 3].map(() => K.glow(0xffd27a, 0.05, 0));
  const rings = ORD.map(([r, c]) => K.ring(0xf2b705, { flat: false, r0: 0.03, r1: 0.1, op: 0.8, at: [BX(c), CY(r), 0.03] }));
  const root = K.grp('matrixmul', [...panels, ...tA.flat(), ...tB.flat(), ...tC.flat(), ...beads, ...rings]);
  const src = [...tA.flat(), ...tB.flat()];
  return { root, update(t, p) {
    src.forEach((g) => { g.m.emissiveIntensity = 0; });
    let active = -1;
    ORD.forEach(([r, c], k) => { const a = T0(k), hl = 0.6 * K.bump(p, a, a + 0.18); if (p >= a && p < a + 0.14) active = k;
      [tA[r][0], tA[r][1], tB[0][c], tB[1][c]].forEach((g) => { g.m.emissiveIntensity = Math.max(g.m.emissiveIntensity, hl); });
      const pre = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0, pop = p >= 0.08 ? E.back(K.seg(p, a + 0.12, a + 0.2), 2) : 0, s = Math.max(pre, pop);
      tC[r][c].scale.setScalar(Math.max(0.001, s)); tC[r][c].visible = s > 0.005; tC[r][c].m.emissiveIntensity = 0.5 * K.bump(p, a + 0.12, a + 0.26); rings[k].at(K.seg(p, a + 0.12, a + 0.26)); });
    beads.forEach((b) => { b.material.opacity = 0; });
    if (active >= 0) { const [r, c] = ORD[active], a = T0(active), kb = E.in(K.seg(p, a + 0.02, a + 0.12)), S = [[AX(0), CY(r)], [AX(1), CY(r)], [BX(c), BY(0)], [BX(c), BY(1)]];
      beads.forEach((b, i) => { b.position.set(K.lerp(S[i][0], BX(c), kb), K.lerp(S[i][1], CY(r), kb), 0.05 + 0.03 * Math.sin(PI * kb)); b.material.opacity = kb > 0 && kb < 1 ? 0.95 : 0; }); }
  } };
} });

// 115 ─ Graph colouring: the colours drain away and come back one node at a time; D tries red (two edges flash red), so
// it turns blue; E tries red, then blue, and only yellow fits; the finished graph glows
def('graphcolor', { name: 'Graph colouring', group: 'structure', dur: 3.6, emotion: 'neighbours differ', fit: [0.33, 0.4, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [[-0.2, 0.52], [0.0, 0.6], [0.2, 0.52], [0.2, 0.28], [0.0, 0.2], [-0.2, 0.28]], NAME = 'ABCDEF';
  const ED = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 3], [1, 4], [2, 4]];
  const COL = [new T.Color(0xe5483d), new T.Color(0x2f6fe0), new T.Color(0xf2b705)], GREY = new T.Color(0xc9c2b6);
  const PLAN = [[[0.1, 0]], [[0.18, 1]], [[0.26, 0]], [[0.34, 0], [0.44, 1]], [[0.5, 0], [0.58, 1], [0.66, 2]], [[0.74, 1]]];
  const FINAL = PLAN.map((pl) => pl[pl.length - 1][1]);
  const CF = [[0.35, 0.43, [2, 6], 3], [0.51, 0.57, [8], 4], [0.59, 0.65, [3, 7], 4]];
  const edges = ED.map(([a, b]) => { const m = S.link(M.gloss(0x8a8f99, { roughness: 0.3, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), 0.006); S.place(m, S.V(P[a][0], P[a][1], -0.012 - (a === 1 && b === 4 ? 0.008 : 0)), S.V(P[b][0], P[b][1], -0.012 - (a === 1 && b === 4 ? 0.008 : 0))); return m; });
  const nodes = P.map(([x, y], i) => { const n = S.node(NAME[i], 0xc9c2b6, 0.05, '#ffffff'); n.position.set(x, y, 0); return n; });
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.16, r1: 0.42, op: 0.6, at: [0, 0.4, -0.02] });
  const sp = K.sparks({ n: 24, seed: 115, c: [0x9ff2c6, 0xffffff, 0xffe08a], size: 0.022, v: 0.7, spread: 2, g: -0.4, life: 0.7, at: [0, 0.4, 0.05] });
  const root = K.grp('graphcolor', [...edges, ...nodes, ring, sp]);
  const c = new T.Color();
  return { root, update(t, p, v) {
    const drain = E.io(K.seg(p, 0, 0.06));
    nodes.forEach((n, i) => { let ci = -1, prev = -1, at = 0; PLAN[i].forEach(([a, k]) => { if (p >= a) { prev = ci; ci = k; at = a; } });
      if (p < 0.07) c.copy(COL[FINAL[i]]).lerp(GREY, drain); else if (ci < 0) c.copy(GREY); else c.copy(prev < 0 ? GREY : COL[prev]).lerp(COL[ci], E.out(K.seg(p, at, at + 0.04)));
      n.m.color.copy(c); n.m.emissiveIntensity = 0.35 * K.bump(p, 0.8 + i * 0.012, 0.9 + i * 0.012); n.scale.setScalar(1 + 0.22 * (ci >= 0 ? K.bump(p, at, at + 0.08) : 0) + 0.1 * K.bump(p, 0.8 + i * 0.012, 0.9 + i * 0.012)); n.position.x = P[i][0]; });
    edges.forEach((m) => { m.material.emissiveIntensity = 0; });
    CF.forEach(([a, b, list, node]) => { const k = K.bump(p, a, b); list.forEach((ei) => { edges[ei].material.emissiveIntensity = Math.max(edges[ei].material.emissiveIntensity, 1.1 * k); }); nodes[node].position.x = P[node][0] + 0.008 * k * Math.sin(t * 70); if (k > 0.4) v.shake = [0.003 * k * Math.sin(t * 80), 0]; });
    ring.at(K.seg(p, 0.82, 0.98)); sp.at((p - 0.82) * 4.6);
  } };
} });

})();
