// explainer-gl-structures-7.js: structures 76-85: gcd, sieve, fibonacci, pascal, permutations, subsets, backtrack,
// nqueens, knapsack, coinchange. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-7.js'); return X.kit3; };

// 76 ─ Euclid squares: the squares lift off the 10 × 4 rectangle; then the biggest square that fits drops in, again, and the
// 2 × 4 strip left over is filled by two 2 × 2 squares, which glow gold: gcd(10, 4) = 2
def('gcd', { name: 'Euclid squares', group: 'structure', dur: 3.2, emotion: 'squares carve the rectangle', fit: [0.34, 0.3, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const U = 0.05, Y0 = 0.2, X0 = -0.25, SQ = [[0, 0, 4, 0x2f6fe0], [4, 0, 4, 0x14a3a0], [8, 0, 2, 0xf2b705], [8, 2, 2, 0xf2b705]];
  const frame = [[5, -0.006, 10.24, 0.012], [5, 4.006, 10.24, 0.012]].map(([cx, cy, w, h]) => K.mesh(K.box(w * U, h, 0.05, 0.004), M.gloss(0x24262b), 'frame', [X0 + cx * U, Y0 + cy * U, 0]));
  frame.push(K.mesh(K.box(0.012, 4 * U + 0.024, 0.05, 0.004), M.gloss(0x24262b), 'frame', [X0 - 0.006, Y0 + 2 * U, 0]), K.mesh(K.box(0.012, 4 * U + 0.024, 0.05, 0.004), M.gloss(0x24262b), 'frame', [X0 + 10 * U + 0.006, Y0 + 2 * U, 0]));
  const back = K.mesh(K.box(10 * U, 4 * U, 0.01, 0.003), M.gloss(0xe8e1d4, { roughness: 0.4 }), 'board', [X0 + 5 * U, Y0 + 2 * U, -0.02]);
  const sqs = SQ.map(([x, y, s, c]) => { const g = tile(K, s, c, { w: s * U - 0.006, h: s * U - 0.006, d: 0.035, ink: c === 0xf2b705 ? '#161412' : '#ffffff', ls: Math.min(0.06, s * U * 0.5) }); g.home = [X0 + (x + s / 2) * U, Y0 + (y + s / 2) * U]; return g; });
  const tag = tile(K, 'gcd 2', 0xf2b705, { w: 0.13, h: 0.05, d: 0.026, ls: 0.036 }); tag.position.set(0.17, Y0 + 4 * U + 0.07, 0.02);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.16, op: 0.8, at: [X0 + 9 * U, Y0 + 2 * U, 0.04] });
  const root = K.grp('gcd', [back, ...frame, ...sqs, tag, ring]);
  return { root, update(t, p, v) {
    const lift = p < 0.1 ? E.in(K.seg(p, 0, 0.08)) : 0;
    sqs.forEach((g, i) => { const a = 0.12 + i * 0.13, k = p < 0.1 ? 1 - lift : E.bounce(K.seg(p, a, a + 0.12)); g.position.set(g.home[0], g.home[1] + 0.4 * (1 - k), 0.02 * (1 - k)); g.visible = k > 0.001; g.rotation.z = 0.3 * (1 - k) * (i % 2 ? 1 : -1); g.m.emissiveIntensity = i > 1 ? 0.6 * K.bump(p, 0.68, 0.92) : 0.3 * K.bump(p, a + 0.08, a + 0.2); });
    const thud = K.bump(p, 0.2, 0.25) + K.bump(p, 0.33, 0.38); if (thud > 0.05) v.shake = [0.004 * thud * Math.sin(t * 90), 0.003 * thud];
    tag.scale.setScalar(Math.max(0.001, Math.max(p < 0.1 ? 1 - lift : 0, E.back(K.seg(p, 0.7, 0.8), 2.2)))); ring.at(K.seg(p, 0.68, 0.86));
  } };
} });

// 77 ─ Prime sieve: every number lights up fresh; 2 glows and crosses out its multiples in a quick ripple, then 3, then 5;
// the numbers left standing glow gold: the primes
def('sieve', { name: 'Prime sieve', group: 'structure', dur: 3.4, emotion: 'multiples crossed out', fit: [0.35, 0.36, 0.06], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const N = [], S = 0.084; for (let n = 2; n <= 25; n++) N.push(n);
  const pos = (i) => [((i % 6) - 2.5) * S, 0.52 - Math.floor(i / 6) * S];
  const LIGHT = new T.Color(0xf4f1ea), DEAD = new T.Color(0xb9b2a6), GOLD = new T.Color(0xf2b705);
  const prime = (n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
  const killer = (n) => (n % 2 === 0 ? 2 : n % 3 === 0 ? 3 : 5);
  const PT = { 2: 0.12, 3: 0.34, 5: 0.54 };
  const tiles = N.map((n, i) => { const g = tile(K, n, 0xf4f1ea, { w: 0.074, h: 0.074, d: 0.04 }); const q = pos(i); g.position.set(q[0], q[1], 0); g.n = n; g.pr = prime(n); if (!g.pr) { const k = killer(n), mult = N.filter((m) => m > k && m % k === 0 && killer(m) === k); g.at = PT[k] + 0.05 + mult.indexOf(n) * 0.012; g.x = K.mesh(K.box(0.07, 0.009, 0.006, 0.003), M.gloss(0xe5483d, { roughness: 0.3 }), 'cross', [0, 0, 0.022], [0, 0, PI / 4]); g.add(g.x); } return g; });
  const root = K.grp('sieve', tiles);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    tiles.forEach((g, i) => { if (g.pr) { const lead = PT[g.n] != null ? K.bump(p, PT[g.n] - 0.02, PT[g.n] + 0.16) : 0, gold = Math.max(reset, E.sm(K.seg(p, 0.72 + i * 0.006, 0.8 + i * 0.006))); g.m.color.copy(LIGHT).lerp(GOLD, gold); g.m.emissiveIntensity = 0.8 * lead + 0.3 * K.bump(p, 0.72, 0.95); g.position.z = 0.03 * lead; g.scale.setScalar(1 + 0.15 * lead); return; }
      const k = Math.max(reset, E.sm(K.seg(p, g.at, g.at + 0.05))); g.m.color.copy(LIGHT).lerp(DEAD, k); g.x.scale.set(Math.max(0.001, k), 1, 1); g.x.visible = k > 0.01; g.position.z = -0.012 * k; g.m.emissiveIntensity = 0.5 * K.bump(p, g.at - 0.01, g.at + 0.06); });
  } };
} });

// 78 ─ Fibonacci spiral: the squares fold away; then they pop back 1, 1, 2, 3, 5, 8, each beside the last, and a golden
// spiral draws itself through them from the smallest to the largest, a bead of light running at its tip
def('fibonacci', { name: 'Fibonacci spiral', group: 'structure', dur: 3.4, emotion: 'squares spiral out', fit: [0.33, 0.38, 0.06], yaw: -0.15, sway: 0.18, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const U = 0.03, OX = 3.5, OY = -1, Y0 = 0.38, P = (x, y) => [(x - OX) * U, Y0 + (y - OY) * U];
  const SQ = [[0, 0, 1], [1, 0, 1], [0, 1, 2], [-3, 0, 3], [-3, -5, 5], [2, -5, 8]], COL = [0xe85a4f, 0xf2b705, 0x2fae7a, 0x14a3a0, 0x2f6fe0, 0x7a4dff];
  const ARC = [[1, 1, 1, PI, 1.5 * PI], [1, 1, 1, 1.5 * PI, 2 * PI], [0, 1, 2, 0, 0.5 * PI], [0, 0, 3, 0.5 * PI, PI], [2, 0, 5, PI, 1.5 * PI], [2, 3, 8, 1.5 * PI, 2 * PI]];
  const sqs = SQ.map(([x, y, s], i) => { const g = tile(K, s, COL[i], { w: s * U - 0.004, h: s * U - 0.004, d: 0.02, ink: '#ffffff', ls: Math.min(0.07, s * U * 0.55) }); const q = P(x + s / 2, y + s / 2); g.position.set(q[0], q[1], 0); return g; });
  const pts = []; ARC.forEach(([cx, cy, r, a0, a1]) => { for (let k = 0; k < 16; k++) { const a = a0 + ((a1 - a0) * k) / 16, q = P(cx + r * Math.cos(a), cy + r * Math.sin(a)); pts.push(new T.Vector3(q[0], q[1], 0.014)); } }); const last = ARC[5], ql = P(last[0] + last[2] * Math.cos(last[4]), last[1] + last[2] * Math.sin(last[4])); pts.push(new T.Vector3(ql[0], ql[1], 0.014));
  const curve = new T.CatmullRomCurve3(pts), SEG = 300, tg = new T.TubeGeometry(curve, SEG, 0.006, 8, false), spiral = K.mesh(tg, M.gloss(0xf2b705, { roughness: 0.15, metalness: 0.4, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 }), 'spiral');
  const bead = K.grp('bead', [K.mesh(new T.SphereGeometry(0.012, 14, 10), M.emit(0xffe08a, 2.6, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.09, 0.9)]);
  const root = K.grp('fibonacci', [...sqs, spiral, bead]);
  const q = new T.Vector3();
  return { root, update(t, p) {
    const fold = p < 0.1 ? E.in(K.seg(p, 0, 0.08)) : 0;
    sqs.forEach((g, i) => { const a = 0.1 + i * 0.075, k = p < 0.1 ? 1 - fold : E.back(K.seg(p, a, a + 0.08), 2); g.scale.setScalar(Math.max(0.001, k)); g.m.emissiveIntensity = 0.5 * K.bump(p, a, a + 0.14) + 0.3 * K.bump(p, 0.8, 0.96); });
    const u = p < 0.1 ? 1 - fold : E.io(K.seg(p, 0.2, 0.8)); tg.setDrawRange(0, Math.floor(u * SEG) * 48); spiral.visible = u > 0.004;
    curve.getPointAt(Math.min(0.999, Math.max(0.001, u)), q); bead.position.copy(q); bead.position.z = 0.02; bead.visible = p > 0.2 && p < 0.82;
  } };
} });

// 79 ─ Pascal's triangle: the lower rows fold away; then row by row, each inner number receives a bead from each of the two
// numbers above it and pops in as their sum, until the row 1 4 6 4 1 shines
def('pascal', { name: "Pascal's triangle", group: 'structure', dur: 3.4, emotion: 'numbers add downward', fit: [0.34, 0.4, 0.06], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const R = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1]], DX = 0.082, DY = 0.082, Y0 = 0.62, P = (r, i) => [(i - r / 2) * DX, Y0 - r * DY];
  const COLR = [0xf2b705, 0xf2b705, 0x14a3a0, 0x2f6fe0, 0x7a4dff];
  const cells = []; R.forEach((row, r) => row.forEach((v, i) => { const inner = i > 0 && i < r, g = tile(K, v, inner ? COLR[r] : 0xf4f1ea, { w: 0.07, h: 0.07, d: 0.04, ink: inner && r !== 1 ? '#ffffff' : '#161412' }); const q = P(r, i); g.position.set(q[0], q[1], 0); g.r = r; g.i = i; g.inner = inner; g.a = 0.12 + (r - 1) * 0.17 + i * 0.02; cells.push(g); }));
  const beads = []; for (let j = 0; j < 6; j++) beads.push(K.glow(0xffd27a, 0.07, 0));
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.1, r1: 0.4, op: 0.6, at: [0, Y0 - 4 * DY, -0.02] });
  const root = K.grp('pascal', [...cells, ...beads, ring]);
  return { root, update(t, p) {
    const fold = p < 0.1 ? E.in(K.seg(p, 0, 0.08)) : 0; let bi = 0;
    cells.forEach((g) => { if (g.r === 0) return; const k = p < 0.1 ? 1 - fold : E.back(K.seg(p, g.a + 0.06, g.a + 0.12), 2.2); g.scale.setScalar(Math.max(0.001, k)); g.m.emissiveIntensity = 0.6 * K.bump(p, g.a + 0.06, g.a + 0.18) + (g.r === 4 ? 0.35 * K.bump(p, 0.82, 0.98) : 0);
      if (g.inner && p > 0.1) { const bk = K.seg(p, g.a, g.a + 0.07); if (bk > 0 && bk < 1) [g.i - 1, g.i].forEach((pi) => { const from = P(g.r - 1, pi), to = P(g.r, g.i), b = beads[bi++ % beads.length]; b.position.set(K.lerp(from[0], to[0], E.io(bk)), K.lerp(from[1], to[1], E.io(bk)), 0.04); b.material.opacity = 1; }); } });
    for (let j = bi; j < beads.length; j++) beads[j].material.opacity = 0;
    ring.at(K.seg(p, 0.8, 0.98));
  } };
} });

// 80 ─ Permutations: three balls run through all six orders, ABC → ACB → BAC → BCA → CAB → CBA, swapping and rotating
// places with little hops; a row of six lights below counts each new order
def('permutations', { name: 'Permutations', group: 'structure', dur: 3.4, emotion: 'items cycle every order', fit: [0.32, 0.2, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const ORD = ['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA'], COL = { A: 0x2f6fe0, B: 0xe85a4f, C: 0xf2b705 }, X = (i) => (i - 1) * 0.12, Y = 0.15;
  const balls = {}; 'ABC'.split('').forEach((s) => { const m = M.gloss(COL[s], { roughness: 0.14, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const g = K.grp('ball', [K.mesh(new T.SphereGeometry(0.048, 32, 20), m, 'ball'), digit(K, s, 0.055, [0, 0, 0.049], s === 'C' ? '#161412' : '#ffffff')]); g.m = m; balls[s] = g; });
  const lights = ORD.map((o, k) => { const m = M.emit(0x5dff9e, 0.1, 0x10261a); return K.mesh(new T.SphereGeometry(0.013, 14, 10), m, 'count-light', [(k - 2.5) * 0.045, 0.03, 0.04]); });
  const base = K.mesh(K.box(0.34, 0.02, 0.1, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'base', [0, 0.012, 0]);
  const root = K.grp('permutations', [base, ...Object.values(balls), ...lights]);
  return { root, update(t, p) {
    let cur = 0; const pos = {};
    for (let k = 1; k < ORD.length; k++) { const a = 0.08 + (k - 1) * 0.15, s = K.seg(p, a, a + 0.11); if (s <= 0) break; if (s < 1) { const e = E.io(s); 'ABC'.split('').forEach((ch) => { const i0 = ORD[k - 1].indexOf(ch), i1 = ORD[k].indexOf(ch), mv = i0 !== i1; pos[ch] = [K.lerp(X(i0), X(i1), e), Y + (mv ? 0.08 : 0) * Math.sin(PI * s), (mv ? (i1 < i0 ? 0.09 : -0.07) : 0) * Math.sin(PI * s)]; }); break; } cur = k; }
    'ABC'.split('').forEach((ch, j) => { const q = pos[ch] || [X(ORD[cur].indexOf(ch)), Y, 0]; balls[ch].position.set(q[0], q[1] + 0.004 * Math.sin(t * 2.4 + j), q[2]); balls[ch].rotation.y = 0.3 * Math.sin(t * 1.3 + j); balls[ch].m.emissiveIntensity = 0.25 * K.bump(p, 0.82, 0.98); });
    lights.forEach((l, k) => { const on = p === 0 ? 1 : k === 0 ? 1 : E.sm(K.seg(p, 0.08 + (k - 1) * 0.15 + 0.1, 0.08 + (k - 1) * 0.15 + 0.13)); l.material.emissiveIntensity = 0.1 + 2.2 * on; l.scale.setScalar(1 + 0.5 * K.bump(p, 0.08 + (k - 1) * 0.15 + 0.1, 0.08 + (k - 1) * 0.15 + 0.2)); });
  } };
} });

// 81 ─ Subsets: a decision tree for a, b, c; level by level every node branches into "take" (green) and "skip" (grey), the
// eight leaves pop in as the eight subsets, and one choice path (take a, skip b, take c) lights gold down to {ac}
def('subsets', { name: 'Subsets', group: 'structure', dur: 3.4, emotion: 'include or skip branches', fit: [0.38, 0.38, 0.06], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const LY = [0.66, 0.51, 0.36, 0.17], xAt = (d, i) => (i - (2 ** d - 1) / 2) * (0.62 / 2 ** d), ITEMS = ['a', 'b', 'c'];
  const nodes = []; for (let d = 0; d < 3; d++) for (let i = 0; i < 2 ** d; i++) { const n = K.mesh(new T.SphereGeometry(0.02, 20, 14), M.gloss(0x5a5f69, { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }), 'choice', [xAt(d, i), LY[d], 0]); n.d = d; n.i = i; nodes.push(n); }
  const take = M.gloss(0x2fae7a, { roughness: 0.2 }), skip = M.gloss(0xb9b2a6, { roughness: 0.25 }), gold = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 });
  const edges = []; for (let d = 0; d < 3; d++) for (let i = 0; i < 2 ** d; i++) [0, 1].forEach((b) => { const e = S.link(b ? skip : take, b ? 0.004 : 0.006); e.A = S.V(xAt(d, i), LY[d]); e.B = S.V(xAt(d + 1, 2 * i + b), d === 2 ? LY[3] + 0.04 : LY[d + 1]); e.d = d; e.leaf = 2 * i + b; e.onPath = (d === 0 && i === 0 && b === 0) || (d === 1 && i === 0 && b === 1) || (d === 2 && i === 1 && b === 0); edges.push(e); });
  const leaves = []; for (let j = 0; j < 8; j++) { let s = ''; for (let d = 0; d < 3; d++) if (((j >> (2 - d)) & 1) === 0) s += ITEMS[d]; const g = KT.tile(K, s || '{}', j === 2 ? 0xf2b705 : 0xf4f1ea, { w: 0.07, h: 0.05, d: 0.026, ls: s.length > 2 ? 0.026 : 0.034 }); g.position.set(xAt(3, j), LY[3], 0); leaves.push(g); }
  const goldE = edges.filter((e) => e.onPath).map((e) => { const g = S.link(gold, 0.008); g.e = e; return g; });
  const tags = ITEMS.map((s, d) => KT.digit(K, s + '?', 0.05, [-0.36, LY[d] - 0.08, 0], '#5a5248'));
  const root = K.grp('subsets', [...edges, ...goldE, ...nodes, ...leaves, ...tags]);
  return { root, update(t, p) {
    const fold = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    edges.forEach((e) => { const k = p < 0.1 ? fold : E.out(K.seg(p, 0.1 + e.d * 0.15, 0.22 + e.d * 0.15)); S.place(e, e.A, e.B, k); e.visible = k > 0.005; });
    nodes.forEach((n) => { n.material.emissiveIntensity = 0.7 * K.bump(p, 0.08 + n.d * 0.15, 0.2 + n.d * 0.15); });
    leaves.forEach((g, j) => { const k = p < 0.1 ? fold : E.back(K.seg(p, 0.56 + j * 0.02, 0.64 + j * 0.02), 2.2); g.scale.setScalar(Math.max(0.001, k)); g.m.emissiveIntensity = j === 2 ? 0.6 * K.bump(p, 0.86, 1) : 0; });
    goldE.forEach((g, i) => { const k = E.io(K.seg(p, 0.74 + i * 0.05, 0.8 + i * 0.05)); S.place(g, g.e.A, g.e.B, k); g.visible = k > 0.005; });
    tags.forEach((s, d) => { s.material.opacity = 0.4 + 0.6 * K.bump(p, 0.08 + d * 0.15, 0.24 + d * 0.15); });
  } };
} });

// 82 ─ Backtracking: a ball sets off up the corridor and turns left; it hits the wall at the dead end (bump, red flash),
// rolls back to the junction while that branch greys out, takes the right branch and reaches the green flag
def('backtrack', { name: 'Backtracking', group: 'structure', dur: 3.4, emotion: 'hits a wall, steps back', fit: [0.35, 0.34, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const Ps = S.V(0, 0.1), Pj = S.V(0, 0.33), Pl = S.V(-0.2, 0.55), Pr = S.V(0.2, 0.55), DIR = Pl.clone().sub(Pj).normalize();
  const floor = M.gloss(0xe2dbcf, { roughness: 0.35 }), cor = [[Ps, Pj], [Pj, Pl], [Pj, Pr]].map(([a, b]) => { const e = S.link(floor, 0.028); S.place(e, a, b); return e; });
  const goldM = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.45 }), deadM = M.gloss(0x8a92a0, { roughness: 0.3 }), tryM = M.gloss(0xff8a1e, { roughness: 0.2, emissive: new T.Color(0xff8a1e), emissiveIntensity: 0.4 });
  const tSJ = S.link(goldM, 0.012), tJL = S.link(tryM, 0.012), tLJ = S.link(deadM, 0.013), tJR = S.link(goldM, 0.012), F = (q) => q.clone().setZ(0.03), Fs = F(Ps), Fj = F(Pj), Fl = F(Pl), Fr = F(Pr);
  const wallM = M.gloss(0xb5523b, { roughness: 0.4, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), wall = K.mesh(K.box(0.12, 0.05, 0.07, 0.01), wallM, 'wall'); wall.position.copy(Pl).addScaledVector(DIR, 0.05); wall.rotation.z = Math.atan2(DIR.y, DIR.x) + PI / 2;
  const flag = K.grp('goal', [K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.14, 10), M.metal(0xc8ced6, 0.25), 'pole', [0, 0.07, 0]), K.mesh(K.box(0.07, 0.045, 0.006, 0.003), M.gloss(0x2fae7a, { roughness: 0.25, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0 }), 'flag', [0.037, 0.115, 0])], [Pr.x + 0.035, Pr.y - 0.02, -0.03]);
  const ball = K.mesh(new T.SphereGeometry(0.03, 28, 20), M.gloss(0x2f6fe0, { roughness: 0.12 }), 'explorer');
  const bump = K.ring(0xff5a4a, { flat: false, r0: 0.03, r1: 0.12, op: 0.9 }), win = K.ring(0x5dff9e, { flat: false, r0: 0.04, r1: 0.18, op: 0.8, at: [Pr.x, Pr.y, 0.03] });
  const root = K.grp('backtrack', [...cor, tSJ, tJL, tLJ, tJR, wall, flag, ball, bump, win]);
  const hit = Pl.clone().addScaledVector(DIR, 0.012);
  return { root, update(t, p, v) {
    const r = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, k1 = K.seg(p, 0.08, 0.2), k2 = K.seg(p, 0.22, 0.34), k3 = K.seg(p, 0.42, 0.54), k4 = K.seg(p, 0.56, 0.7);
    if (r > 0) ball.position.lerpVectors(Ps, Pr, r); else if (p < 0.22) ball.position.lerpVectors(Ps, Pj, E.io(k1)); else if (p < 0.42) ball.position.lerpVectors(Pj, hit, E.in(k2)); else if (p < 0.56) ball.position.lerpVectors(hit, Pj, E.io(k3)); else ball.position.lerpVectors(Pj, Pr, E.io(k4));
    ball.position.z = 0.05; const sq = K.bump(p, 0.33, 0.4); ball.scale.set(1 + 0.2 * sq, 1 - 0.2 * sq, 1);
    S.place(tSJ, Fs, Fj, Math.max(r, E.io(k1))); S.place(tJL, Fj, Fl, E.io(k2) * (1 - K.seg(p, 0.42, 0.44))); tJL.visible = p > 0.22 && p < 0.44; S.place(tLJ, Fl, Fj, Math.max(r, E.io(k3))); tLJ.visible = r > 0 || p > 0.42; S.place(tJR, Fj, Fr, Math.max(r, E.io(k4)));
    wallM.emissiveIntensity = 1.2 * sq; bump.position.copy(hit); bump.position.z = 0.04; bump.at(K.seg(p, 0.34, 0.46)); if (sq > 0.05) v.shake = [0.008 * sq * Math.sin(t * 90), 0.005 * sq];
    flag.children[1].material.emissiveIntensity = Math.max(r, E.sm(K.seg(p, 0.7, 0.76))) * 0.8; flag.rotation.y = 0.3 * K.wob(p, 0.7, 1, 3); win.at(K.seg(p, 0.7, 0.88));
  } };
} });

// 83 ─ N-Queens: queens drop onto a 4 × 4 board row by row; the second queen first lands where the first can attack it
// along a diagonal, the attack line flashes red and it hops to a safe square; the last two land safely and their squares
// glow green
def('nqueens', { name: 'N-Queens', group: 'structure', dur: 3.4, emotion: 'queens placed safely', fit: [0.31, 0.05, 0.62], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const S = 0.1, cx = (c) => (c - 1.5) * S, cz = (r) => (r - 1.5) * S, SOL = [1, 3, 0, 2];
  const cells = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const m = M.gloss((r + c) % 2 ? 0x6b3f22 : 0xf1e7d2, { roughness: 0.3, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0 }); const g = K.mesh(K.box(0.098, 0.02, 0.098, 0.005), m, 'square', [cx(c), 0.01, cz(r)]); g.m = m; g.r = r; g.c = c; cells.push(g); }
  const frame = K.mesh(K.box(0.43, 0.016, 0.43, 0.01), M.gloss(0x2a1a10, { roughness: 0.3 }), 'board-frame', [0, 0.004, 0]);
  const red = M.gloss(0xc0283a, { roughness: 0.14 }), gold = M.metal(C.gold, 0.15);
  const queen = () => { const g = K.grp('queen', [K.mesh(K.lathe([0, 0, 0.034, 0, 0.034, 0.008, 0.024, 0.016, 0.016, 0.05, 0.022, 0.07, 0.014, 0.078, 0.02, 0.09, 0, 0.096], 40), red, 'queen')]); for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; g.add(K.mesh(new T.SphereGeometry(0.006, 10, 8), gold, 'crown-bead', [0.018 * Math.cos(a), 0.097, 0.018 * Math.sin(a)])); } g.add(K.mesh(new T.SphereGeometry(0.009, 12, 8), gold, 'crown-top', [0, 0.106, 0])); return g; };
  const qs = SOL.map(() => queen());
  const ray = K.mesh(K.box(Math.SQRT2 * S * 2.2, 0.008, 0.016, 0.004), M.add(0xff3b2f, 0), 'attack-line', [(cx(1) + cx(0)) / 2, 0.03, (cz(0) + cz(1)) / 2], [0, PI / 4, 0]);
  const ring = K.ring(0x5dff9e, { r0: 0.1, r1: 0.34, op: 0.6, at: [0, 0.03, 0] });
  const root = K.grp('nqueens', [frame, ...cells, ...qs, ray, ring]);
  const DROP = [[0.08, 0], [0.22, 0], [0.54, 0], [0.66, 0]];
  return { root, update(t, p) {
    const lift = p < 0.08 ? E.in(K.seg(p, 0, 0.06)) : 0;
    qs.forEach((q, r) => { const a = DROP[r][0], resetting = p < 0.08, k = E.bounce(K.seg(p, a, a + 0.1)); let c = SOL[r], y = 0.02 + (resetting ? 0.4 * lift : 0.4 * (1 - k)), z = 0;
      if (r === 1) { const hop = K.seg(p, 0.42, 0.52); c = p < 0.42 ? 0 : K.lerp(0, 3, E.io(hop)); if (p >= 0.42) y = 0.02 + 0.08 * Math.sin(PI * hop); if (p < 0.08) c = 3; }
      q.position.set(cx(c), y, cz(r) + z); q.visible = p < 0.08 || p > a; q.rotation.y = 0.3 * Math.sin(t * 1.2 + r); });
    const flash = K.bump(p, 0.32, 0.42); ray.material.opacity = 0.9 * flash; qs[1].children[0].scale.setScalar(1 + 0.1 * flash); qs[0].children[0].scale.setScalar(1 + 0.1 * flash);
    const ok = Math.max(p < 0.08 ? 1 - lift : 0, E.sm(K.seg(p, 0.78, 0.84))); cells.forEach((g) => { g.m.emissiveIntensity = SOL[g.r] === g.c ? 0.5 * ok : 0; }); ring.at(K.seg(p, 0.8, 0.98));
  } };
} });

// 84 ─ Knapsack: the backpack opens; the items hop in best value first ($6, $5, $4), each sinking out of sight; the big $3
// box tries too, bumps the rim, flashes red and drops back; the lid shuts and the total, $15, pops up
def('knapsack', { name: 'Knapsack', group: 'structure', dur: 3.4, emotion: 'items packed by value', fit: [0.36, 0.2, 0.14], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const BX = -0.19, bagM = M.gloss(0xe85a4f, { roughness: 0.3 }), dark = M.gloss(0x5a1f1a, { roughness: 0.4 }), gold = M.metal(C.gold, 0.18);
  const body = K.mesh(K.box(0.24, 0.2, 0.16, 0.045), bagM, 'backpack', [BX, 0.1, 0]);
  const pocket = K.mesh(K.box(0.16, 0.08, 0.04, 0.02), bagM, 'pocket', [BX, 0.07, 0.085]);
  const straps = [-0.06, 0.06].map((x) => K.mesh(K.box(0.018, 0.16, 0.01, 0.004), dark, 'strap', [BX + x, 0.12, 0.084]));
  const buckles = [-0.06, 0.06].map((x) => K.mesh(K.box(0.024, 0.016, 0.012, 0.004), gold, 'buckle', [BX + x, 0.1, 0.11]));
  const lid = K.grp('lid', [K.mesh(K.box(0.25, 0.03, 0.17, 0.015), bagM, 'lid', [0, 0.015, 0.085])], [BX, 0.2, -0.085]);
  const IT = [['$6', 0xf2b705, 0.07, '#161412'], ['$5', 0x2f6fe0, 0.08, '#ffffff'], ['$4', 0x2fae7a, 0.065, '#ffffff'], ['$3', 0x7a4dff, 0.12, '#ffffff']], HOME = [-0.01, 0.08, 0.16, 0.26];
  const items = IT.map(([s, c, w, ink], i) => { const g = tile(K, s, c, { w, h: w, d: w, ink, ls: w * 0.5 }); g.w = w; g.home = [HOME[i], w / 2]; return g; });
  const IN = [[BX - 0.06, 0.12], [BX + 0.02, 0.12], [BX + 0.08, 0.12]];
  const total = tile(K, '$15', 0xf2b705, { w: 0.09, h: 0.05, d: 0.026, ls: 0.034 }); total.position.set(BX, 0.33, 0.02);
  const bonk = K.ring(0xff5a4a, { flat: false, r0: 0.03, r1: 0.13, op: 0.9, at: [BX + 0.1, 0.24, 0.04] }), ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.2, op: 0.8, at: [BX, 0.33, 0.01] });
  const root = K.grp('knapsack', [body, pocket, ...straps, ...buckles, lid, ...items, total, bonk, ring]);
  return { root, update(t, p) {
    const open = E.back(K.seg(p, 0.04, 0.14), 1.4) * (1 - E.in(K.seg(p, 0.8, 0.88))); lid.rotation.x = -1.7 * open;
    items.forEach((g, i) => { const [hx, hy] = g.home; if (i < 3) { const a = 0.16 + i * 0.14, k = K.seg(p, a, a + 0.12), e = E.io(k), sink = E.in(K.seg(p, a + 0.08, a + 0.13)); g.position.set(K.lerp(hx, IN[i][0], e), K.lerp(hy, 0.25, e) + 0.12 * Math.sin(PI * Math.min(1, k * 1.15)) - 0.13 * sink, 0); g.visible = sink < 0.98; g.rotation.y = 2 * PI * e; return; }
      const k = K.seg(p, 0.58, 0.68), back = K.seg(p, 0.68, 0.8); g.position.set(back > 0 ? K.lerp(BX + 0.1, hx, E.io(back)) : K.lerp(hx, BX + 0.1, E.io(k)), back > 0 ? 0.3 - (0.3 - hy) * E.bounce(back) : K.lerp(hy, 0.3, E.out(k)), 0); g.m.emissive.setHex(0xff3b2f); g.m.emissiveIntensity = 0.9 * K.bump(p, 0.66, 0.76); g.rotation.z = 0.4 * Math.sin(PI * back); });
    bonk.at(K.seg(p, 0.67, 0.8)); total.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.86, 0.94), 2.2))); ring.at(K.seg(p, 0.86, 1)); body.scale.y = 1 + 0.05 * K.bump(p, 0.86, 0.92);
  } };
} });

// 85 ─ Coin change: three coins roll in from the tray one at a time, 5, 5 and 1, and stand in a row; the meter under them
// fills to 5, 10 and exactly 11, its target mark turns green and a "3 coins" tag pops up
def('coinchange', { name: 'Coin change', group: 'structure', dur: 3.4, emotion: 'coins build the amount', fit: [0.34, 0.15, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile, digit } = H();
  const coin = (v, r) => { const m = M.metal(v === 5 ? 0xf2c14e : v === 2 ? 0xd9dde3 : 0xd08a52, 0.18, { emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp('coin', [K.mesh(new T.CylinderGeometry(r, r, 0.016, 48).rotateX(PI / 2), m, 'coin'), K.mesh(new T.TorusGeometry(r * 0.86, 0.0025, 8, 40), m, 'coin-rim', [0, 0, 0.0085]), digit(K, String(v), r * 1.2, [0, 0, 0.0092], '#3b2a10')]); g.m = m; g.r = r; return g; };
  const tray = K.mesh(K.box(0.12, 0.016, 0.06, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'tray', [-0.27, 0.008, 0]);
  const types = [[1, 0.032], [2, 0.04], [5, 0.05]].map(([v, r], i) => { const g = coin(v, r); g.position.set(-0.31 + i * 0.04, 0.016 + r, -0.01 - i * 0.003); g.scale.setScalar(0.7); return g; });
  const PLAN = [[5, 0.05, -0.1], [5, 0.05, 0.01], [1, 0.032, 0.095]], placed = PLAN.map(([v, r]) => coin(v, r));
  const U = 0.03, X0 = -0.15, meterBase = K.mesh(K.box(11 * U + 0.01, 0.014, 0.03, 0.006), M.gloss(0xd9d4ca, { roughness: 0.3 }), 'meter', [X0 + 5.5 * U, 0.018, 0.06]);
  const fg = K.box(11 * U, 0.016, 0.032, 0.006); fg.translate(5.5 * U, 0, 0); const fillM = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0 }), fill = K.mesh(fg, fillM, 'meter-fill', [X0, 0.018, 0.062]);
  const markM = M.gloss(0xe5483d, { roughness: 0.25 }), mark = K.mesh(K.box(0.008, 0.05, 0.034, 0.003), markM, 'target-mark', [X0 + 11 * U, 0.03, 0.06]);
  const tag = tile(K, '3 coins', 0x2fae7a, { w: 0.13, h: 0.05, d: 0.026, ink: '#ffffff', ls: 0.034 }); tag.position.set(0.0, 0.2, 0.02);
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.04, r1: 0.16, op: 0.8, at: [X0 + 11 * U, 0.05, 0.07] });
  const root = K.grp('coinchange', [tray, ...types, ...placed, meterBase, fill, mark, tag, ring]);
  const RED = new T.Color(0xe5483d), GRN = new T.Color(0x2fae7a);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0; let amt = 0;
    placed.forEach((g, i) => { const [v, r, x] = PLAN[i], a = 0.1 + i * 0.18, k = reset ? 1 : E.out(K.seg(p, a, a + 0.16)), x0 = -0.27; g.position.set(K.lerp(x0, x, k), 0.04 + r + 0.06 * Math.sin(PI * Math.min(1, k * 1.2)) * (reset ? 0 : 1), 0.0); g.rotation.z = -((x - x0) / r) * (1 - k) * 0.5; g.visible = reset > 0 || p > a; g.scale.setScalar(reset ? Math.max(0.001, reset) : 0.7 + 0.3 * Math.min(1, k * 1.5)); g.m.emissiveIntensity = 0.5 * K.bump(p, a + 0.12, a + 0.26); amt += v * (reset ? reset : E.io(K.seg(p, a + 0.12, a + 0.2))); });
    fill.scale.x = Math.max(0.001, amt / 11); const done = Math.max(reset, E.sm(K.seg(p, 0.66, 0.7))); markM.color.copy(RED).lerp(GRN, done); fillM.emissiveIntensity = 0.5 * K.bump(p, 0.66, 0.86); mark.scale.y = 1 + 0.4 * K.bump(p, 0.66, 0.78);
    tag.scale.setScalar(Math.max(0.001, Math.max(reset, E.back(K.seg(p, 0.7, 0.8), 2.2)))); ring.at(K.seg(p, 0.66, 0.84));
  } };
} });

})();
