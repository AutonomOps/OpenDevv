// explainer-gl-structures-9.js: structures 96-105: adjmatrix, adjlist, pointer, rotate, spiral, bitmask, fsm, iterator,
// hashfn, collision. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-9.js'); return X.kit3; };

// 96 ─ Adjacency matrix: a four-node graph beside its matrix; one edge at a time glows, a bead flies from it to the matrix
// and the two mirror cells for that edge pop up blue
def('adjmatrix', { name: 'Adjacency matrix', group: 'structure', dur: 3.4, emotion: 'cells light per edge', fit: [0.38, 0.36, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const GP = [S.V(-0.24, 0.52), S.V(-0.34, 0.36), S.V(-0.14, 0.36), S.V(-0.24, 0.2)], NAME = ['A', 'B', 'C', 'D'], ED = [[0, 1], [0, 2], [1, 3], [2, 3]];
  const ns = GP.map((q, i) => { const n = S.node(NAME[i], 0x2f6fe0, 0.035); n.position.copy(q); return n; });
  const em = ED.map(() => M.metal(0xd8dde4, 0.22, { emissive: new T.Color(0xffb800), emissiveIntensity: 0 })), edges = ED.map(([a, b], j) => { const e = S.link(em[j], 0.006); S.place(e, GP[a], GP[b]); return e; });
  const CS = 0.064, MX = (c) => 0.06 + c * CS, MY = (r) => 0.5 - r * CS;
  const head = NAME.flatMap((s, i) => [KT.digit(K, s, 0.04, [MX(i), MY(-1) - 0.01, 0.01], '#5a5248'), KT.digit(K, s, 0.04, [MX(-1) + 0.01, MY(i), 0.01], '#5a5248')]);
  const cells = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const j = ED.findIndex(([a, b]) => (a === r && b === c) || (a === c && b === r)); const m = M.gloss(j >= 0 ? 0x2f6fe0 : 0xeee8dc, { roughness: 0.22, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.mesh(K.box(0.058, 0.058, j >= 0 ? 0.028 : 0.012, 0.01), m, j >= 0 ? 'edge-cell' : 'cell', [MX(c), MY(r), 0]); g.m = m; g.e = j; if (j >= 0) g.add(KT.digit(K, '1', 0.036, [0, 0, 0.0145], '#ffffff')); cells.push(g); }
  const beads = [0, 1].map(() => K.glow(0xffd27a, 0.09, 0));
  const root = K.grp('adjmatrix', [...edges, ...ns, ...head, ...cells, ...beads]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0; let act = -1;
    ED.forEach(([a, b], j) => { const at = 0.14 + j * 0.16; em[j].emissiveIntensity = 0.9 * K.bump(p, at, at + 0.16); if (p > at + 0.03 && p < at + 0.11) act = j; });
    cells.forEach((g) => { if (g.e < 0) return; const at = 0.14 + g.e * 0.16, k = Math.max(reset, E.back(K.seg(p, at + 0.1, at + 0.16), 2)); g.scale.set(1, 1, Math.max(0.05, k)); g.position.z = 0.012 * k; g.visible = k > 0.03; g.m.emissiveIntensity = 0.6 * K.bump(p, at + 0.1, at + 0.24); });
    beads.forEach((bd, i) => { if (act < 0) { bd.material.opacity = 0; return; } const at = 0.14 + act * 0.16, k = K.seg(p, at + 0.03, at + 0.11), [a, b] = ED[act], mid = GP[a].clone().lerp(GP[b], 0.5), r = i ? a : b, c = i ? b : a; bd.position.set(K.lerp(mid.x, MX(c), E.io(k)), K.lerp(mid.y, MY(r), E.io(k)) + 0.06 * Math.sin(PI * k), 0.04); bd.material.opacity = 1; });
  } };
} });

// 97 ─ Adjacency list: each node's head tile unfolds its list of neighbours to the right, one tile at a time, linked by
// small arrows, like an accordion opening row by row
def('adjlist', { name: 'Adjacency list', group: 'structure', dur: 3.2, emotion: 'neighbour lists unfold', fit: [0.33, 0.33, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const NAME = ['A', 'B', 'C', 'D'], LST = [['B', 'C'], ['A', 'D'], ['A', 'D'], ['B', 'C']], COL = { A: 0x2f6fe0, B: 0x14a3a0, C: 0x7a4dff, D: 0xe85a4f }, Y = (r) => 0.52 - r * 0.12, HX = -0.2, DX = 0.13;
  const heads = NAME.map((s, r) => { const g = KT.tile(K, s, COL[s], { w: 0.08, h: 0.08, d: 0.05, ink: '#ffffff' }); g.position.set(HX, Y(r), 0); return g; });
  const items = [], arrows = [], arrM = M.gloss(0x5a5f69, { roughness: 0.25 });
  LST.forEach((l, r) => l.forEach((s, j) => { const g = KT.tile(K, s, 0xf4f1ea, { w: 0.07, h: 0.07, d: 0.04, glow: COL[s] }); g.r = r; g.j = j; g.at = 0.12 + r * 0.14 + j * 0.06; items.push(g); arrows.push(S.arrow(arrM, 0.004)); }));
  const root = K.grp('adjlist', [...heads, ...items, ...arrows]);
  const A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p) {
    const fold = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    items.forEach((g, n) => { const k = p < 0.1 ? fold : E.back(K.seg(p, g.at, g.at + 0.1), 1.4), x = K.lerp(HX, HX + DX * (g.j + 1), k); g.position.set(x, Y(g.r), -0.002 * (1 - k)); g.scale.setScalar(Math.max(0.001, Math.min(1, 0.4 + k))); g.m.emissiveIntensity = 0.5 * K.bump(p, g.at + 0.06, g.at + 0.2);
      const a = arrows[n], from = g.j === 0 ? heads[g.r].position : items[n - 1].position; A.copy(from); B.copy(g.position); S.placeArrow(a, A, B, Math.min(1, k), 0.045); a.visible = k > 0.4; });
    heads.forEach((h, r) => { h.m.emissiveIntensity = 0.4 * K.bump(p, 0.1 + r * 0.14, 0.26 + r * 0.14); });
  } };
} });

// 98 ─ Reference arrow: the variable x points at box A; the arrow lets go, pulls back, swings round and grows out to box
// B, which lights up, while A is left dim with nothing pointing at it
def('pointer', { name: 'Reference arrow', group: 'structure', dur: 3, emotion: 'lets go, re-points', fit: [0.33, 0.33, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const VX = S.V(-0.2, 0.33), PA = S.V(0.18, 0.5), PB = S.V(0.18, 0.16);
  const v = KT.tile(K, 'x', 0xf2b705, { w: 0.09, h: 0.09, d: 0.05 }); v.position.copy(VX);
  const a = KT.tile(K, 'A', 0x2f6fe0, { w: 0.13, h: 0.11, d: 0.07, ink: '#ffffff' }), b = KT.tile(K, 'B', 0x14a3a0, { w: 0.13, h: 0.11, d: 0.07, ink: '#ffffff' }); a.position.copy(PA); b.position.copy(PB);
  const arrow = S.arrow(M.gloss(0xe85a4f, { roughness: 0.2, emissive: new T.Color(0xff8a3c), emissiveIntensity: 0.3 }), 0.008);
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.06, r1: 0.2, op: 0.8, at: [PB.x, PB.y, 0.04] });
  const root = K.grp('pointer', [v, a, b, arrow, ring]);
  const tgt = new T.Vector3(), GREY = new T.Color(0x9aa2ad), BLUE = new T.Color(0x2f6fe0), SRC = VX.clone().add(S.V(0.045, 0));
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, pull = E.io(K.seg(p, 0.1, 0.22)), swing = E.io(K.seg(p, 0.22, 0.44)), grow = E.out(K.seg(p, 0.44, 0.56));
    let k = 1; if (reset) { tgt.copy(PB); k = 1; } else if (p < 0.22) { tgt.copy(PA); k = 1 - 0.65 * pull; } else if (p < 0.44) { const ang = K.lerp(Math.atan2(PA.y - SRC.y, PA.x - SRC.x), Math.atan2(PB.y - SRC.y, PB.x - SRC.x), swing), d = K.lerp(SRC.distanceTo(PA), SRC.distanceTo(PB), swing); tgt.set(SRC.x + d * Math.cos(ang), SRC.y + d * Math.sin(ang), 0); k = 0.35; } else { tgt.copy(PB); k = 0.35 + 0.65 * grow; }
    S.placeArrow(arrow, SRC, tgt, k, 0.05); arrow.visible = true;
    const toB = Math.max(reset, E.sm(K.seg(p, 0.52, 0.58))); b.m.emissiveIntensity = 0.6 * K.bump(p, 0.54, 0.8); b.scale.setScalar(1 + 0.08 * K.bump(p, 0.54, 0.66)); a.m.color.copy(BLUE).lerp(GREY, toB); v.rotation.z = 0.1 * K.wob(p, 0.1, 0.4, 2);
    ring.at(K.seg(p, 0.56, 0.74));
  } };
} });

// 99 ─ Rotate grid: a 3 × 3 grid on a turntable turns a quarter turn clockwise with an overshoot; the numbers stay upright,
// so the matrix ends up rotated: the first column becomes the first row
def('rotate', { name: 'Rotate grid', group: 'structure', dur: 3, emotion: 'turns 90 degrees', fit: [0.34, 0.4, 0.06], yaw: -0.15, sway: 0.18, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const S = 0.11, Y0 = 0.4, COL = [0x2f6fe0, 0x14a3a0, 0x7a4dff];
  const plate = K.mesh(new T.CylinderGeometry(0.25, 0.25, 0.02, 64).rotateX(PI / 2), M.gloss(0x24262b, { roughness: 0.3 }), 'turntable', [0, Y0, -0.04]);
  const grid = K.grp('grid', [], [0, Y0, 0]);
  const tiles = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const g = tile(K, r * 3 + c + 1, COL[r], { w: 0.095, h: 0.095, d: 0.04, ink: '#ffffff' }); g.position.set((c - 1) * S, (1 - r) * S, 0); grid.add(g); tiles.push(g); }
  const arcM = M.add(0xffc84a, 0), arc = K.grp('turn-arrow', [K.mesh(new T.TorusGeometry(0.29, 0.007, 8, 64, 1.4), arcM, 'arc', null, [0, 0, 0.3]), K.mesh(new T.ConeGeometry(0.02, 0.045, 16), arcM, 'arc-head', [0.29 * Math.cos(0.3), 0.29 * Math.sin(0.3), 0], [0, 0, 0.3 + PI])], [0, Y0, 0.03]);
  const root = K.grp('rotate', [plate, grid, arc]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, k = reset ? reset : E.back(K.seg(p, 0.16, 0.56), 1.3), a = (-PI / 2) * k;
    grid.rotation.z = a; tiles.forEach((g) => { g.rotation.z = -a; g.m.emissiveIntensity = 0.3 * K.bump(p, 0.16, 0.6); }); plate.rotation.z = a;
    arcM.opacity = 0.9 * K.bump(p, 0.1, 0.6); arc.rotation.z = -0.8 * E.io(K.seg(p, 0.16, 0.56));
  } };
} });

// 100 ─ Spiral order: a glowing path coils clockwise round a 4 × 4 grid from the top-left corner inward, lighting each tile
// as it passes: 1 2 3 4 8 12 16 15 14 13 9 5 6 7 11 10
def('spiral', { name: 'Spiral order', group: 'structure', dur: 3.4, emotion: 'path coils inward', fit: [0.34, 0.4, 0.06], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const S = 0.09, P = (r, c) => new T.Vector3((c - 1.5) * S, 0.4 + (1.5 - r) * S, 0.03), ORD = [];
  let t0 = 0, b0 = 3, l0 = 0, r0 = 3; while (t0 <= b0 && l0 <= r0) { for (let c = l0; c <= r0; c++) ORD.push([t0, c]); t0++; for (let r = t0; r <= b0; r++) ORD.push([r, r0]); r0--; if (t0 <= b0) { for (let c = r0; c >= l0; c--) ORD.push([b0, c]); b0--; } if (l0 <= r0) { for (let r = b0; r >= t0; r--) ORD.push([r, l0]); l0++; } }
  const LIGHT = new T.Color(0xf4f1ea), tiles = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const g = tile(K, r * 4 + c + 1, 0xf4f1ea, { w: 0.08, h: 0.08, d: 0.03 }); g.position.copy(P(r, c)).setZ(0); g.ord = ORD.findIndex(([a, b]) => a === r && b === c); g.col = new T.Color().setHSL(0.6 - 0.55 * (g.ord / 15), 0.75, 0.62); tiles.push(g); }
  const curve = new T.CatmullRomCurve3(ORD.map(([r, c]) => P(r, c)), false, 'catmullrom', 0.05), SEG = 320, tg = new T.TubeGeometry(curve, SEG, 0.007, 8, false);
  const path = K.mesh(tg, M.gloss(0xf2b705, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 }), 'spiral-path');
  const bead = K.grp('bead', [K.mesh(new T.SphereGeometry(0.013, 14, 10), M.emit(0xffe08a, 2.6, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.1, 0.9)]);
  const root = K.grp('spiral', [...tiles, path, bead]);
  const q = new T.Vector3();
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, u = Math.max(reset, E.io(K.seg(p, 0.12, 0.86)));
    tg.setDrawRange(0, Math.floor(u * SEG) * 48); path.visible = u > 0.004; curve.getPointAt(Math.min(0.999, Math.max(0.001, u)), q); bead.position.copy(q); bead.position.z = 0.04; bead.visible = p > 0.12 && p < 0.87;
    tiles.forEach((g) => { const k = E.sm(K.seg(u * 15, g.ord - 0.3, g.ord + 0.2)); g.m.color.copy(LIGHT).lerp(g.col, k); g.m.emissiveIntensity = 0.5 * K.bump(u * 15, g.ord - 0.3, g.ord + 1.2) * (p > 0.1 ? 1 : 0); });
  } };
} });

// 101 ─ Bitmask: a row of mask bits sits above a row of items; the mask clicks through 0101, 1010 and 1011, and each item
// whose bit is 1 rises and glows on a beam of light while the others stay down
def('bitmask', { name: 'Bitmask', group: 'structure', dur: 3.4, emotion: 'bits pick items', fit: [0.33, 0.26, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const KEYS = [[0, [0, 0, 0, 0]], [0.16, [0, 1, 0, 1]], [0.38, [1, 0, 1, 0]], [0.6, [1, 0, 1, 1]]], REST = [1, 0, 1, 1], COL = [0x2f6fe0, 0x14a3a0, 0x7a4dff, 0xe85a4f], X = (i) => (i - 1.5) * 0.12, OFF = new T.Color(0xd9d4ca), ON = new T.Color(0xf2b705);
  const bits = [0, 1, 2, 3].map((i) => { const m = M.gloss(0xd9d4ca, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0 }); const g = K.grp('bit', [K.mesh(K.box(0.08, 0.08, 0.04, 0.016), m, 'bit'), KT.digit(K, '0', 0.05, [0, 0, 0.0205]), KT.digit(K, '1', 0.05, [0, 0, 0.0205])], [X(i), 0.42, 0]); g.m = m; return g; });
  const items = ['A', 'B', 'C', 'D'].map((s, i) => { const g = KT.tile(K, s, COL[i], { w: 0.085, h: 0.085, d: 0.06, ink: '#ffffff' }); g.position.set(X(i), 0.1, 0); return g; });
  const beams = [0, 1, 2, 3].map((i) => K.mesh(new T.CylinderGeometry(0.006, 0.006, 1, 10), M.add(0xffd27a, 0), 'beam', [X(i), 0.26, 0]));
  const shelf = K.mesh(K.box(0.52, 0.016, 0.1, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'shelf', [0, 0.05, 0]);
  const root = K.grp('bitmask', [shelf, ...beams, ...bits, ...items]);
  return { root, update(t, p) {
    [0, 1, 2, 3].forEach((i) => { let v = REST[i]; KEYS.forEach(([a, m]) => { const k = a === 0 ? E.in(K.seg(p, 0, 0.07)) : E.sm(K.seg(p, a, a + 0.06)); v = K.lerp(v, m[i], k); });
      const b = bits[i]; b.m.color.copy(OFF).lerp(ON, v); b.children[1].material.opacity = 1 - v; b.children[2].material.opacity = v; const flip = KEYS.reduce((s, [a]) => s + (a ? K.bump(p, a, a + 0.08) : 0), 0); b.rotation.x = 0.4 * flip * Math.sin(t * 20) * 0; b.position.z = 0.02 * flip; b.m.emissiveIntensity = 0.4 * v;
      const it = items[i]; it.position.y = 0.1 + 0.07 * E.out(v); it.m.emissiveIntensity = 0.18 * v; it.scale.setScalar(0.92 + 0.08 * v); beams[i].material.opacity = 0.5 * v; beams[i].scale.y = Math.max(0.001, 0.42 - 0.1 - 0.07 * v - 0.08); beams[i].position.y = (0.42 + 0.1 + 0.07 * v) / 2; });
  } };
} });

// 102 ─ State machine: a token sits in "idle"; it travels the arrow to "run", loops once round run's self-loop, then takes
// the arrow to "done", the accepting state, which turns green inside its double ring
def('fsm', { name: 'State machine', group: 'structure', dur: 3.4, emotion: 'states light along arrows', fit: [0.38, 0.4, 0.08], yaw: -0.12, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [S.V(-0.22, 0.26), S.V(0, 0.54), S.V(0.22, 0.26)], NAME = ['idle', 'run', 'done'], COL = [0x2f6fe0, 0x7a4dff, 0x22a06b], R = 0.075;
  const states = P.map((q, i) => { const m = M.gloss(COL[i], { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp('state', [K.mesh(new T.CylinderGeometry(R, R, 0.03, 48).rotateX(PI / 2), m, 'state'), K.mesh(new T.PlaneGeometry(0.12, 0.06), new T.MeshBasicMaterial({ name: 'state-name', map: K.label(NAME[i], { w: 512, h: 256, size: 150, color: '#ffffff' }), transparent: true, depthWrite: false }), 'state-name', [0, 0, 0.016])], [q.x, q.y, 0]); g.m = m; return g; });
  states[2].add(K.mesh(new T.TorusGeometry(R + 0.018, 0.006, 10, 64), M.gloss(0x22a06b, { roughness: 0.2 }), 'accept-ring'));
  const arrM = M.gloss(0x5a5f69, { roughness: 0.25 }), a1 = S.arrow(arrM, 0.006), a2 = S.arrow(arrM, 0.006); S.placeArrow(a1, P[0], P[1], 1, R + 0.012); S.placeArrow(a2, P[1], P[2], 1, R + 0.012);
  const LC = S.V(0, 0.54 + R + 0.045), LR = 0.045, loop = K.grp('self-loop', [K.mesh(new T.TorusGeometry(LR, 0.005, 8, 40, PI * 1.6), arrM, 'loop', null, [0, 0, -PI * 0.3]), K.mesh(new T.ConeGeometry(0.014, 0.03, 12), arrM, 'loop-head', [LR * Math.cos(-PI * 0.3), LR * Math.sin(-PI * 0.3), 0], [0, 0, -PI * 0.3])], [LC.x, LC.y, 0]);
  const token = K.grp('token', [K.mesh(new T.SphereGeometry(0.02, 18, 12), M.emit(0xffe08a, 2.6, 0xffe08a), 'token'), K.glow(0xffd27a, 0.13, 0.9)]);
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.08, r1: 0.22, op: 0.8, at: [P[2].x, P[2].y, 0.02] });
  const root = K.grp('fsm', [a1, a2, loop, ...states, token, ring]);
  const GRN = new T.Color(0x22a06b), q = new T.Vector3();
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, k1 = K.seg(p, 0.16, 0.34), kl = K.seg(p, 0.36, 0.5), k2 = K.seg(p, 0.52, 0.68);
    if (reset) q.lerpVectors(P[0], P[2], reset); else if (p < 0.16) q.copy(P[0]); else if (p < 0.36) q.lerpVectors(P[0], P[1], E.io(k1)); else if (p < 0.5) { const a = -PI / 2 - 2 * PI * E.io(kl); q.set(LC.x + LR * Math.cos(a), LC.y + LR * Math.sin(a), 0); if (kl <= 0) q.copy(P[1]); } else q.lerpVectors(P[1], P[2], E.io(k2));
    token.position.copy(q); token.position.z = 0.05;
    states[0].m.emissiveIntensity = 0.5 * K.bump(p, 0.08, 0.2); states[1].m.emissiveIntensity = 0.5 * K.bump(p, 0.32, 0.54); states[2].m.emissive.setHex(0x5dff9e); states[2].m.emissiveIntensity = 0.35 * K.bump(p, 0.66, 0.9); states[2].scale.setScalar(1 + 0.12 * K.bump(p, 0.66, 0.78));
    loop.rotation.z = -0.3 * K.bump(p, 0.36, 0.5); ring.at(K.seg(p, 0.68, 0.86));
  } };
} });

// 103 ─ Iterator: a gold cursor frame steps along the collection with a little hop on each next(); every item it leaves
// gets a green tick, and when it reaches the end marker the cursor greys out
def('iterator', { name: 'Iterator', group: 'structure', dur: 3.4, emotion: 'a cursor steps through', fit: [0.34, 0.15, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const V = [7, 2, 9, 4, 5], X = (i) => (i - 2.5) * 0.095, Y = 0.07, ST = (i) => 0.12 + i * 0.12;
  const items = V.map((v, i) => { const g = KT.tile(K, v, 0xf4f1ea, { w: 0.075, h: 0.075, d: 0.05 }); g.position.set(X(i), Y, 0); return g; });
  const end = KT.tile(K, 'end', 0x24262b, { w: 0.075, h: 0.075, d: 0.05, ink: '#ffd27a', ls: 0.028 }); end.position.set(X(5), Y, 0);
  const tickM = M.gloss(0x2fae7a, { roughness: 0.2 }), ticks = V.map((_, i) => K.grp('tick', [K.mesh(K.box(0.014, 0.006, 0.006, 0.002), tickM, 'tick-short', [-0.006, -0.004, 0], [0, 0, -PI / 4]), K.mesh(K.box(0.026, 0.006, 0.006, 0.002), tickM, 'tick-long', [0.008, 0.004, 0], [0, 0, PI / 4])], [X(i) + 0.026, Y + 0.026, 0.028]));
  const frM = M.metal(0xf2b705, 0.15, { emissive: new T.Color(0xffb800), emissiveIntensity: 0.3 }), F = 0.098, frame = K.grp('cursor', [K.mesh(K.box(F, 0.01, 0.02, 0.004), frM, 'cursor', [0, F / 2, 0]), K.mesh(K.box(F, 0.01, 0.02, 0.004), frM, 'cursor', [0, -F / 2, 0]), K.mesh(K.box(0.01, F, 0.02, 0.004), frM, 'cursor', [-F / 2, 0, 0]), K.mesh(K.box(0.01, F, 0.02, 0.004), frM, 'cursor', [F / 2, 0, 0])]);
  const next = KT.tile(K, 'next()', 0x2f6fe0, { w: 0.11, h: 0.04, d: 0.02, ink: '#ffffff', ls: 0.026 });
  const GOLD = new T.Color(0xf2b705), GREY = new T.Color(0x9aa2ad);
  const root = K.grp('iterator', [...items, end, ...ticks, frame, next]);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0; let cx = X(0), hop = 0;
    for (let i = 0; i < 5; i++) { const k = K.seg(p, ST(i), ST(i) + 0.08); if (k > 0) { cx = K.lerp(X(i), X(i + 1), E.io(k)); hop = Math.sin(PI * k); } }
    if (reset) cx = K.lerp(X(0), X(5), reset);
    frame.position.set(cx, Y + 0.04 * hop, 0.01); const done = Math.max(reset, E.sm(K.seg(p, 0.7, 0.76))); frM.color.copy(GOLD).lerp(GREY, done); frM.emissiveIntensity = 0.3 * (1 - done);
    ticks.forEach((g, i) => { const k = Math.max(reset, E.back(K.seg(p, ST(i) + 0.02, ST(i) + 0.08), 2.4)); g.scale.setScalar(Math.max(0.001, k)); items[i].m.emissiveIntensity = 0.4 * K.bump(p, ST(i) - 0.1, ST(i) + 0.04); });
    let nk = 0; for (let i = 0; i < 5; i++) nk = Math.max(nk, K.bump(p, ST(i) - 0.02, ST(i) + 0.1)); next.scale.setScalar(Math.max(0.001, nk)); next.position.set(cx, Y + 0.12, 0.02);
  } };
} });

// 104 ─ Hash function: the key "apple" drops into the machine's funnel; the machine hums (its dial spins, lights blink, it
// shakes) and a number, 42, slides out of the chute and bounces to a stop
def('hashfn', { name: 'Hash function', group: 'structure', dur: 3.2, emotion: 'key in, number out', fit: [0.36, 0.28, 0.12], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const body = M.gloss(0x2f6fe0, { roughness: 0.2 }), chrome = M.metal(0xd6dce4, 0.2);
  const machine = K.grp('machine', [K.mesh(K.box(0.24, 0.22, 0.16, 0.04), body, 'machine', [0, 0.13, 0]), K.mesh(new T.CircleGeometry(0.055, 40), M.gloss(0x14161c, { roughness: 0.1 }), 'dial-face', [-0.03, 0.14, 0.0805]), K.mesh(K.lathe([0.02, 0, 0.03, 0, 0.075, 0.07, 0.07, 0.072, 0.025, 0.004, 0.02, 0.004], 40), chrome, 'funnel', [-0.05, 0.24, 0]), K.mesh(K.box(0.08, 0.012, 0.07, 0.004), chrome, 'chute', [0.15, 0.06, 0], [0, 0, -0.35])]);
  const dial = K.mesh(new T.TorusGeometry(0.035, 0.007, 10, 40, PI * 1.5), M.gloss(0xf2b705, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 }), 'dial-ring', [-0.03, 0.14, 0.085]); machine.add(dial);
  const lights = [0x3ddc84, 0xffc23a, 0xff5a4a].map((c, i) => { const m = M.emit(c, 0.3, 0x111111); machine.add(K.mesh(new T.SphereGeometry(0.008, 12, 8), m, 'light', [0.06, 0.18 - i * 0.03, 0.082])); return m; });
  const key = KT.tile(K, 'apple', 0xe5483d, { w: 0.13, h: 0.05, d: 0.03, ink: '#ffffff', ls: 0.034 }), out = KT.tile(K, '42', 0xf2b705, { w: 0.08, h: 0.06, d: 0.035 });
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.16, op: 0.8, at: [0.27, 0.04, 0.03] });
  const root = K.grp('hashfn', [machine, key, out, ring]);
  return { root, update(t, p, v) {
    const back = p < 0.08 ? E.in(K.seg(p, 0, 0.07)) : 0, drop = K.seg(p, 0.1, 0.24), work = K.bump(p, 0.24, 0.52), slide = K.seg(p, 0.5, 0.66);
    key.visible = p < 0.24; key.position.set(-0.05, 0.42 - 0.18 * E.in2(drop) + 0.01 * Math.sin(t * 2.2) * (1 - drop), 0); key.scale.setScalar(Math.max(0.001, 1 - 0.7 * E.in(K.seg(p, 0.18, 0.24)))); key.rotation.z = 0.1 * Math.sin(t * 1.6) * (1 - drop);
    machine.position.x = 0.004 * work * Math.sin(t * 70); dial.rotation.z = -t * 2 - 25 * E.io(K.seg(p, 0.22, 0.54)); lights.forEach((m, i) => { m.emissiveIntensity = 0.3 + 2 * work * (Math.sin(t * 14 + i * 2) > 0 ? 1 : 0.2); });
    const on = p < 0.08 ? 1 - back : 1; let ox, oy; if (p < 0.08) { ox = K.lerp(0.27, 0.15, back); oy = K.lerp(0.035, 0.07, back); } else if (p < 0.5) { ox = 0.15; oy = 0.07; } else { ox = K.lerp(0.15, 0.27, E.out(slide)); oy = 0.035 + 0.03 * Math.abs(Math.sin(PI * 2 * slide)) * (1 - slide); }
    out.visible = p < 0.08 || p > 0.5; out.position.set(ox, oy, 0); out.scale.setScalar(Math.max(0.001, p < 0.08 ? on : Math.min(1, slide * 3))); out.m.emissiveIntensity = 0.5 * K.bump(p, 0.6, 0.86); ring.at(K.seg(p, 0.64, 0.82));
  } };
} });

// 105 ─ Collision: "cat" hashes to slot 2 and drops in; "act" hashes to slot 2 as well, lands on top of it with a red bump,
// then probes one slot along and settles in slot 3
def('collision', { name: 'Collision', group: 'structure', dur: 3.4, emotion: 'two keys, one slot', fit: [0.34, 0.22, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H();
  const X = (i) => (i - 2) * 0.12, SY = 0.07;
  const slots = [0, 1, 2, 3, 4].map((i) => K.grp('slot', [K.mesh(K.box(0.1, 0.02, 0.09, 0.008), M.gloss(0x1f6f78, { roughness: 0.25 }), 'slot'), KT.digit(K, String(i), 0.03, [0, -0.002, 0.0462], '#ffffff')], [X(i), 0.01, 0]));
  const cat = KT.tile(K, 'cat', 0x2f6fe0, { w: 0.095, h: 0.06, d: 0.045, ink: '#ffffff', ls: 0.036 }), act = KT.tile(K, 'act', 0x7a4dff, { w: 0.095, h: 0.06, d: 0.045, ink: '#ffffff', ls: 0.036 });
  const tag = (s) => KT.tile(K, s, 0xffffff, { w: 0.08, h: 0.034, d: 0.016, ls: 0.024 }), t1 = tag('h = 2'), t2 = tag('h = 2'), probe = KT.tile(K, '+1', 0x2fae7a, { w: 0.05, h: 0.034, d: 0.016, ink: '#ffffff', ls: 0.024 });
  const bonk = K.ring(0xff5a4a, { flat: false, r0: 0.03, r1: 0.14, op: 0.9, at: [X(2), SY + 0.06, 0.04] }), ok = K.ring(0x5dff9e, { r0: 0.04, r1: 0.14, op: 0.8, at: [X(3), 0.024, 0] });
  const root = K.grp('collision', [...slots, cat, act, t1, t2, probe, bonk, ok]);
  return { root, update(t, p, v) {
    const r = p < 0.08 ? E.in(K.seg(p, 0, 0.07)) : 0, k1 = K.seg(p, 0.1, 0.26), k2 = K.seg(p, 0.34, 0.48), up = K.seg(p, 0.5, 0.58), mv = K.seg(p, 0.58, 0.72);
    if (p < 0.08) { cat.position.set(K.lerp(X(2), -0.3, r), K.lerp(SY, 0.36, r), 0); act.position.set(K.lerp(X(3), 0.3, r), K.lerp(SY, 0.36, r), 0); }
    else { cat.position.set(K.lerp(-0.3, X(2), E.io(k1)), p < 0.1 ? 0.36 : K.lerp(0.36, SY, E.bounce(k1)), 0); let ax = 0.3, ay = 0.36; if (k2 > 0) { ax = K.lerp(0.3, X(2), E.io(k2)); ay = K.lerp(0.36, SY + 0.06, E.in2(k2)); } if (up > 0) { ax = X(2); ay = SY + 0.06 + 0.07 * Math.sin(PI * up * 0.5); } if (mv > 0) { ax = K.lerp(X(2), X(3), E.io(mv)); ay = K.lerp(SY + 0.13, SY, E.bounce(mv)); } act.position.set(ax, ay, 0.0); }
    const hit = K.bump(p, 0.47, 0.56); [cat, act].forEach((g) => { g.m.emissive.setHex(0xff3b2f); g.m.emissiveIntensity = 0.8 * hit; }); act.m.emissive.setHex(hit > 0.01 ? 0xff3b2f : 0x5dff9e); if (hit <= 0.01) act.m.emissiveIntensity = 0.5 * K.bump(p, 0.7, 0.9); if (hit > 0.05) v.shake = [0.006 * hit * Math.sin(t * 90), 0.004 * hit];
    t1.scale.setScalar(Math.max(0.001, K.bump(p, 0.08, 0.3))); t1.position.set(-0.3, 0.43, 0.02); t2.scale.setScalar(Math.max(0.001, K.bump(p, 0.28, 0.5))); t2.position.set(0.3, 0.43, 0.02);
    probe.scale.setScalar(Math.max(0.001, K.bump(p, 0.54, 0.74) * 1.2)); probe.position.set((X(2) + X(3)) / 2, SY + 0.17, 0.02); bonk.at(K.seg(p, 0.47, 0.62)); ok.at(K.seg(p, 0.7, 0.88));
  } };
} });

})();
