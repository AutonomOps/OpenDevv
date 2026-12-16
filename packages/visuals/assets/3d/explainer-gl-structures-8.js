// explainer-gl-structures-8.js: structures 86-95: lis, lcs, editdist, parens, monostack, kadane, floyd, reverse, zipper,
// traversal. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-8.js'); return X.kit3; };
const barG = (K, w, h, d, r) => { const g = K.box(w, h, d, r); g.translate(0, h / 2, 0); return g; };

// 86 ─ Increasing run: a light beam sweeps across the bars; each bar that continues the rising run lifts and turns gold,
// the others dim, and a golden line climbs from top to top of the run: 1, 4, 5, 6
def('lis', { name: 'Increasing run', group: 'structure', dur: 3.2, emotion: 'rising bars light up', fit: [0.33, 0.2, 0.12], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const V = [3, 1, 4, 2, 5, 3, 6], RUN = [1, 2, 4, 6], U = 0.05, W = 0.085, X = (i) => (i - 3) * W, LIGHT = new T.Color(0x9fb4d6), GOLD = new T.Color(0xf2b705), DIM = new T.Color(0xc9c2b6);
  const bars = V.map((v, i) => { const m = M.gloss(0x9fb4d6, { roughness: 0.18, emissive: new T.Color(0xffb800), emissiveIntensity: 0 }); const b = K.mesh(barG(K, 0.06, v * U, 0.06, 0.014), m, 'bar', [X(i), 0.02, 0]); b.m = m; b.add(digit(K, String(v), 0.04, [0, v * U - 0.028, 0.0305], '#161412')); b.on = RUN.indexOf(i) >= 0; b.at = 0.12 + (i / 6) * 0.6; return b; });
  const base = K.mesh(K.box(0.64, 0.02, 0.1, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'base', [0, 0.01, 0]);
  const tops = RUN.map((i) => new T.Vector3(X(i), 0.02 + V[i] * U + 0.03, 0.035)), curve = new T.CatmullRomCurve3(tops, false, 'catmullrom', 0.1), SEG = 120, lg = new T.TubeGeometry(curve, SEG, 0.007, 8, false);
  const line = K.mesh(lg, M.gloss(0xf2b705, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.6 }), 'run-line');
  const beam = K.mesh(K.box(0.006, 0.44, 0.006, 0.002), M.add(0xffffff, 0), 'scan-beam');
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.16, op: 0.8, at: [X(6), 0.02 + 6 * U + 0.03, 0.03] });
  const root = K.grp('lis', [base, ...bars, line, beam, ring]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, bx = K.lerp(X(0) - 0.04, X(6) + 0.04, K.seg(p, 0.1, 0.76));
    beam.position.set(bx, 0.24, 0.04); beam.material.opacity = p > 0.1 && p < 0.78 ? 0.7 : 0;
    bars.forEach((b) => { const k = Math.max(reset, E.sm(K.seg(p, b.at, b.at + 0.05))); b.m.color.copy(LIGHT).lerp(b.on ? GOLD : DIM, k); b.m.emissiveIntensity = b.on ? 0.5 * K.bump(p, b.at, b.at + 0.14) : 0; b.position.y = 0.02 + (b.on ? 0.02 * K.bump(p, b.at, b.at + 0.12) : -0.004 * k); });
    const u = Math.max(reset, E.io(K.seg(p, 0.2, 0.8))); lg.setDrawRange(0, Math.floor(u * SEG) * 48); line.visible = u > 0.01; ring.at(K.seg(p, 0.8, 0.96));
  } };
} });

// 87 ─ Common subsequence: two words label the rows and columns of a grid; every cell where the letters match pops up as a
// dot, then the longest common subsequence lights a golden staircase of diagonal matches, A → C → E
def('lcs', { name: 'Common subsequence', group: 'structure', dur: 3.4, emotion: 'matches light a diagonal', fit: [0.33, 0.36, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const A = 'ABCDE', B = 'ACEBD', S = 0.075, cx = (i) => (i - 1.5) * S, cy = (j) => 0.46 - j * S, PATH = [[0, 0], [2, 1], [4, 2]];
  const top = A.split('').map((s, i) => { const g = tile(K, s, 0x2f6fe0, { w: 0.06, h: 0.06, d: 0.03, ink: '#ffffff' }); g.position.set(cx(i), cy(-1), 0); return g; });
  const left = B.split('').map((s, j) => { const g = tile(K, s, 0x14a3a0, { w: 0.06, h: 0.06, d: 0.03, ink: '#ffffff' }); g.position.set(cx(-1), cy(j), 0); return g; });
  const cells = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const match = A[i] === B[j], onPath = PATH.some(([a, b]) => a === i && b === j); const m = M.gloss(onPath ? 0xf2b705 : match ? 0x7fb3ff : 0xeee8dc, { roughness: 0.25, emissive: new T.Color(0xffb800), emissiveIntensity: 0 }); const g = K.mesh(K.box(0.064, 0.064, match ? 0.03 : 0.014, 0.01), m, match ? 'match' : 'cell', [cx(i), cy(j), 0]); g.m = m; g.match = match; g.onPath = onPath; g.i = i; g.j = j; cells.push(g); }
  const steps = PATH.slice(1).map(() => K.mesh(new T.CylinderGeometry(0.006, 0.006, 1, 10), M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 }), 'diagonal'));
  const root = K.grp('lcs', [...top, ...left, ...cells, ...steps]);
  const UP = new T.Vector3(0, 1, 0), d = new T.Vector3();
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    cells.forEach((g) => { if (!g.match) return; const a = 0.12 + (g.j * 5 + g.i) * 0.012, k = Math.max(reset, E.back(K.seg(p, a, a + 0.06), 2)); g.scale.set(1, 1, Math.max(0.05, k)); g.position.z = 0.012 * k; const pi = PATH.findIndex(([x, y]) => x === g.i && y === g.j), pk = pi < 0 ? 0 : Math.max(reset, E.sm(K.seg(p, 0.5 + pi * 0.1, 0.56 + pi * 0.1))); g.m.emissiveIntensity = 0.7 * pk * (g.onPath ? 1 : 0); g.scale.x = g.scale.y = 1 + 0.15 * K.bump(p, 0.5 + pi * 0.1, 0.62 + pi * 0.1) * (pi >= 0 ? 1 : 0); });
    steps.forEach((s, n) => { const [i0, j0] = PATH[n], [i1, j1] = PATH[n + 1], k = Math.max(reset, E.io(K.seg(p, 0.56 + n * 0.1, 0.64 + n * 0.1))); const a = new T.Vector3(cx(i0), cy(j0), 0.035), b = new T.Vector3(cx(i1), cy(j1), 0.035); d.subVectors(b, a); const L = d.length() * k; s.visible = k > 0.01; s.position.copy(a).addScaledVector(d.normalize(), L / 2); s.quaternion.setFromUnitVectors(UP, d); s.scale.set(1, Math.max(0.001, L), 1); });
    [0, 2, 4].forEach((i, n) => { top[i].m.emissiveIntensity = 0.5 * K.bump(p, 0.5 + n * 0.1, 0.9); }); [0, 1, 2].forEach((j, n) => { left[j].m.emissiveIntensity = 0.5 * K.bump(p, 0.5 + n * 0.1, 0.9); });
  } };
} });

// 88 ─ Edit distance: SCAT becomes CARD in three edits: the S is deleted (red, it drops away), an R is inserted (green, the
// letters part to make room), the T is substituted (blue, it flips over to D); a badge counts 3 edits
def('editdist', { name: 'Edit distance', group: 'structure', dur: 3.4, emotion: 'letters insert, delete, swap', fit: [0.33, 0.2, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile, digit } = H();
  const W = 0.09, SX = (slot, n) => (slot - (n - 1) / 2) * W, Y = 0.07;
  const mk = (s, c) => tile(K, s, c, { w: 0.08, h: 0.09, d: 0.05 });
  const tS = mk('S', 0xf4f1ea), tC = mk('C', 0xf4f1ea), tA = mk('A', 0xf4f1ea), tT = mk('T', 0xf4f1ea), tR = mk('R', 0x5fd39a);
  tT.add(digit(K, 'D', 0.062, [0, 0, -0.0262], '#161412')); tT.children[tT.children.length - 1].rotation.y = PI;
  const tag = (s, c) => tile(K, s, c, { w: 0.07, h: 0.04, d: 0.02, ink: '#ffffff', ls: 0.026 }), del = tag('del', 0xe5483d), ins = tag('ins', 0x2fae7a), sub = tag('sub', 0x2f6fe0);
  const badge = tile(K, '3 edits', 0xf2b705, { w: 0.13, h: 0.05, d: 0.026, ls: 0.032 }); badge.position.set(0, 0.24, 0);
  const shelf = K.mesh(K.box(0.44, 0.016, 0.08, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'shelf', [0, 0.012, 0]);
  const root = K.grp('editdist', [shelf, tS, tC, tA, tT, tR, del, ins, sub, badge]);
  return { root, update(t, p) {
    const r = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, s1 = r ? 0 : E.io(K.seg(p, 0.16, 0.3)), s2 = r ? 0 : E.io(K.seg(p, 0.36, 0.5)), s3 = r ? 0 : E.io(K.seg(p, 0.58, 0.72)), fall = r ? 0 : K.seg(p, 0.12, 0.3);
    const xAt = (a4, a3, b4) => (s2 > 0 ? K.lerp(SX(a3, 3), SX(b4, 4), s2) : K.lerp(SX(a4, 4), SX(a3, 3), s1));
    tS.position.set(SX(0, 4) - 0.04 * fall, Y + 0.05 * Math.sin(PI * Math.min(1, fall * 1.5)) - 0.35 * fall * fall, 0.03 * fall); tS.rotation.z = 1.2 * fall; tS.visible = fall < 0.98; tS.m.emissive.setHex(0xff3b2f); tS.m.emissiveIntensity = 0.7 * K.bump(p, 0.08, 0.24);
    tC.position.set(xAt(1, 0, 0), Y, 0); tA.position.set(xAt(2, 1, 1), Y, 0); tT.position.set(xAt(3, 2, 3), Y + 0.05 * Math.sin(PI * K.seg(p, 0.58, 0.72)), 0);
    tT.rotation.y = PI * s3; tT.m.emissive.setHex(0x2f8cff); tT.m.emissiveIntensity = 0.6 * K.bump(p, 0.56, 0.78);
    const ri = r ? 0 : E.bounce(K.seg(p, 0.42, 0.54)); tR.visible = p > 0.42 || p >= 1; tR.position.set(SX(2, 4), Y + 0.3 * (1 - ri), 0); tR.m.emissive.setHex(0x5dff9e); tR.m.emissiveIntensity = 0.6 * K.bump(p, 0.48, 0.64);
    if (p === 0 || p >= 1) { if (p >= 1) tR.position.set(SX(2, 4), Y, 0); }
    [[del, 0.08, 0.3, SX(0, 4)], [ins, 0.38, 0.6, SX(2, 4)], [sub, 0.56, 0.8, SX(3, 4)]].forEach(([g, a, b, x]) => { g.scale.setScalar(Math.max(0.001, K.bump(p, a, b) * 1.2)); g.position.set(x, 0.17, 0.02); });
    badge.scale.setScalar(Math.max(0.001, Math.max(r, E.back(K.seg(p, 0.78, 0.88), 2.2))));
  } };
} });

// 89 ─ Balanced brackets: ( [ ] ( ) ) — pairs close from the inside out: [ ] slide together and glow, then ( ), then the
// outer ( ); each pair is joined by a coloured arc, and a green ring says balanced
def('parens', { name: 'Balanced brackets', group: 'structure', dur: 3.2, emotion: 'pairs snap together', fit: [0.33, 0.2, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const S = '([]())'.split(''), W = 0.085, X = (i) => (i - 2.5) * W, Y = 0.08, PAIRS = [[1, 2, 0x2f8cff, 0.16], [3, 4, 0x2fae7a, 0.34], [0, 5, 0xf2b705, 0.52]];
  const tiles = S.map((s) => tile(K, s, 0xf4f1ea, { w: 0.074, h: 0.09, d: 0.05, ls: 0.07 }));
  const arcs = PAIRS.map(([a, b, c]) => { const r = (X(b) - X(a)) / 2; const m = K.mesh(new T.TorusGeometry(r, 0.006, 8, 48, PI), M.gloss(c, { roughness: 0.2, emissive: new T.Color(c), emissiveIntensity: 0.3 }), 'pair-arc', [(X(a) + X(b)) / 2, Y + 0.05, 0]); return m; });
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.1, r1: 0.36, op: 0.7, at: [0, Y, -0.02] });
  const root = K.grp('parens', [...tiles, ...arcs, ring]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    tiles.forEach((g, i) => { g.position.set(X(i), Y, 0); g.m.emissiveIntensity = 0; });
    PAIRS.forEach(([a, b, c, at], n) => { const snap = K.bump(p, at, at + 0.12), k = Math.max(reset, E.back(K.seg(p, at + 0.06, at + 0.16), 1.8)); tiles[a].position.x += 0.02 * snap; tiles[b].position.x -= 0.02 * snap; [a, b].forEach((i) => { tiles[i].m.emissive.setHex(c); tiles[i].m.emissiveIntensity = Math.max(tiles[i].m.emissiveIntensity, 0.7 * snap); });
      arcs[n].scale.set(1, Math.max(0.001, k), 1); arcs[n].visible = k > 0.01; });
    ring.at(K.seg(p, 0.72, 0.92));
  } };
} });

// 90 ─ Monotonic stack: the stack holds falling heights 5, 3, 2; a taller 4 arrives, knocks the smaller bars off the top one
// by one (each pop sparks) and then takes its place after the 5
def('monostack', { name: 'Monotonic stack', group: 'structure', dur: 3.2, emotion: 'smaller bars pop off', fit: [0.33, 0.18, 0.12], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const HTS = [5, 3, 2, 4], U = 0.055, X = (i) => -0.2 + i * 0.1, COL = [0x2f6fe0, 0x14a3a0, 0x7fb3ff, 0xf2b705];
  const bars = HTS.map((h, i) => { const m = M.gloss(COL[i], { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const b = K.mesh(barG(K, 0.07, h * U, 0.07, 0.015), m, 'bar'); b.m = m; b.add(digit(K, String(h), 0.045, [0, h * U - 0.03, 0.0355], i === 3 ? '#161412' : '#ffffff')); return b; });
  const floor = K.mesh(K.box(0.36, 0.02, 0.1, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'stack-floor', [-0.1, 0.01, 0]), wall = K.mesh(K.box(0.02, 0.32, 0.1, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'stack-bottom', [-0.27, 0.16, 0]);
  const pops = [0, 1].map((j) => K.sparks({ n: 18, seed: 90 + j, c: [0xffe08a, 0xffffff, 0x9fc6ff], size: 0.02, v: 0.8, spread: 1.6, g: -0.6, life: 0.5 }));
  const root = K.grp('monostack', [floor, wall, ...bars, ...pops]);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, come = E.io(K.seg(p, 0.1, 0.24)), into = E.io(K.seg(p, 0.54, 0.66));
    bars[0].position.set(X(0), 0.02, 0);
    [[2, 0.26], [1, 0.4]].forEach(([i, a], j) => { const k = reset ? 0 : K.seg(p, a, a + 0.12); bars[i].position.set(X(i) + 0.12 * E.out(k), 0.02 + 0.3 * Math.sin(PI * Math.min(1, k * 0.9)) - 0.1 * k, 0.06 * k); bars[i].rotation.z = -1.2 * k; bars[i].scale.setScalar(Math.max(0.001, 1 - E.in(K.seg(k, 0.6, 1)))); bars[i].visible = k < 1; bars[i].m.emissiveIntensity = 0.7 * K.bump(p, a - 0.03, a + 0.06); pops[j].position.set(X(i), 0.02 + HTS[i] * U, 0.04); pops[j].at((p - a) * 3); });
    const nx = reset ? K.lerp(0.28, X(1), reset) : into > 0 ? K.lerp(X(3) + 0.02, X(1), into) : K.lerp(0.28, X(3) + 0.02, come);
    bars[3].position.set(nx, 0.02, 0); bars[3].m.emissiveIntensity = 0.5 * K.bump(p, 0.22, 0.34) + 0.5 * K.bump(p, 0.66, 0.86); bars[3].rotation.z = 0.08 * K.bump(p, 0.22, 0.3) + 0.08 * K.bump(p, 0.36, 0.44); bars[3].scale.y = 1 - 0.08 * K.bump(p, 0.64, 0.72);
    if (p === 0) { bars[3].position.x = 0.28; [1, 2].forEach((i) => { bars[i].position.set(X(i), 0.02, 0); bars[i].visible = true; bars[i].scale.setScalar(1); bars[i].rotation.z = 0; }); }
    if (reset > 0 && p > 0) { [1, 2].forEach((i) => { bars[i].visible = true; bars[i].scale.setScalar(Math.max(0.001, reset)); bars[i].position.set(X(i), 0.02, 0); bars[i].rotation.z = 0; }); bars[3].position.x = K.lerp(0.28, X(1), reset); }
  } };
} });

// 91 ─ Kadane: green and red bars for gains and losses; a bead draws the running sum above them; when the sum has sunk below
// zero it starts fresh at the 4 (a red "reset" flag pops), climbs to 6, and the best stretch is bracketed in gold
def('kadane', { name: 'Kadane', group: 'structure', dur: 3.4, emotion: 'running sum resets', fit: [0.36, 0.26, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile, digit } = H();
  const V = [2, -3, 4, -1, 2, 1, -5, 3], CUR = [2, -1, 4, 3, 5, 6, 1, 4], W = 0.075, X = (i) => (i - 3.5) * W, B0 = 0.16, U = 0.024, PY = (c) => 0.33 + c * 0.02;
  const bars = V.map((v, i) => { const h = Math.abs(v) * U, m = M.gloss(v > 0 ? 0x2fae7a : 0xe5483d, { roughness: 0.2, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const b = K.mesh(barG(K, 0.058, h, 0.05, 0.012), m, 'bar', [X(i), v > 0 ? B0 : B0 - h, 0]); b.m = m; b.add(digit(K, String(v), 0.034, [0, v > 0 ? h + 0.02 : -0.02, 0.026], '#5a5248')); return b; });
  const axis = K.mesh(K.box(0.64, 0.006, 0.06, 0.002), M.gloss(0x24262b, { roughness: 0.3 }), 'zero-line', [0, B0, 0]);
  const path = new T.CurvePath(); for (let i = 0; i < 7; i++) path.add(new T.LineCurve3(new T.Vector3(X(i), PY(CUR[i]), 0.02), new T.Vector3(X(i + 1), PY(CUR[i + 1]), 0.02)));
  const SEG = 140, pg = new T.TubeGeometry(path, SEG, 0.006, 8, false), plot = K.mesh(pg, M.gloss(0x2f6fe0, { roughness: 0.2, emissive: new T.Color(0x5aa2ff), emissiveIntensity: 0.4 }), 'running-sum');
  const dots = CUR.map((c, i) => K.mesh(new T.SphereGeometry(0.011, 14, 10), M.gloss(i === 5 ? 0xf2b705 : 0x2f6fe0, { roughness: 0.15 }), 'sum-dot', [X(i), PY(c), 0.02]));
  const bead = K.grp('bead', [K.mesh(new T.SphereGeometry(0.014, 14, 10), M.emit(0xffe08a, 2.6, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.1, 0.9)]);
  const flag = tile(K, 'reset', 0xe5483d, { w: 0.09, h: 0.04, d: 0.02, ink: '#ffffff', ls: 0.026 }); flag.position.set(X(2), PY(4) + 0.06, 0.03);
  const brM = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), bracket = K.grp('best', [K.mesh(K.box(X(5) - X(2) + 0.07, 0.01, 0.02, 0.004), brM, 'bracket', [0, 0, 0]), K.mesh(K.box(0.01, 0.03, 0.02, 0.004), brM, 'bracket-end', [-(X(5) - X(2) + 0.07) / 2, 0.012, 0]), K.mesh(K.box(0.01, 0.03, 0.02, 0.004), brM, 'bracket-end', [(X(5) - X(2) + 0.07) / 2, 0.012, 0])], [(X(2) + X(5)) / 2, 0.095, 0.03]);
  const best = tile(K, 'best 6', 0xf2b705, { w: 0.1, h: 0.045, d: 0.024, ls: 0.03 }); best.position.set(X(5), PY(6) + 0.065, 0.03);
  const root = K.grp('kadane', [axis, ...bars, plot, ...dots, bead, flag, bracket, best]);
  const q = new T.Vector3();
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, u = Math.max(reset, K.seg(p, 0.12, 0.78));
    pg.setDrawRange(0, Math.floor(u * SEG) * 48); plot.visible = u > 0.005; path.getPointAt(Math.min(1, Math.max(0, u)), q); bead.position.copy(q); bead.visible = p > 0.12 && p < 0.8;
    dots.forEach((d, i) => { const k = Math.max(reset, E.back(K.seg(u, i / 7 - 0.02, i / 7 + 0.04), 2)); d.scale.setScalar(Math.max(0.001, k) * (i === 5 ? 1.4 : 1)); });
    bars.forEach((b, i) => { b.m.emissiveIntensity = 0.5 * K.bump(u, i / 7 - 0.04, i / 7 + 0.08) * (p > 0.1 ? 1 : 0) + (i >= 2 && i <= 5 ? 0.3 * K.bump(p, 0.82, 1) : 0); });
    const rk = K.bump(p, 0.3, 0.56); flag.scale.setScalar(Math.max(0.001, rk * 1.15)); flag.rotation.z = 0.15 * Math.sin(t * 6) * rk;
    const bk = Math.max(reset, E.out(K.seg(p, 0.8, 0.9))); bracket.scale.x = Math.max(0.001, bk); best.scale.setScalar(Math.max(0.001, Math.max(reset, E.back(K.seg(p, 0.82, 0.92), 2.2))));
  } };
} });

// 92 ─ Fast and slow: a list runs into a loop; the slow runner takes one step per beat, the fast runner two; the fast one
// laps around the loop and the two land on the same node, which flashes, and the whole loop lights up
def('floyd', { name: 'Fast and slow', group: 'structure', dur: 3.4, emotion: 'two runners meet', fit: [0.36, 0.38, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const NP = [S.V(-0.32, 0.2), S.V(-0.23, 0.26), S.V(-0.14, 0.32)]; for (let k = 0; k < 6; k++) { const a = ((200 - k * 60) * PI) / 180; NP.push(S.V(0.1 + 0.16 * Math.cos(a), 0.42 + 0.16 * Math.sin(a))); }
  const ns = NP.map((q, i) => { const n = S.node('', i < 3 ? 0x9fb4d6 : 0x2f6fe0, 0.03); n.position.copy(q); return n; });
  const node = (k) => NP[k < 3 ? k : 3 + ((k - 3) % 6)], arrM = M.gloss(0x5a5f69, { roughness: 0.25 });
  const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 3]], arrows = LINKS.map(([a, b]) => { const g = S.arrow(arrM, 0.005); S.placeArrow(g, NP[a], NP[b], 1, 0.038); return g; });
  const runner = (c, s) => { const m = M.gloss(c, { roughness: 0.14, emissive: new T.Color(c), emissiveIntensity: 0.2 }); return K.grp('runner-' + s, [K.mesh(new T.SphereGeometry(0.026, 24, 16), m, 'runner'), KT.digit(K, s, 0.03, [0, 0, 0.027], '#ffffff')]); };
  const slow = runner(0x2fae7a, 'S'), fast = runner(0xe5483d, 'F');
  const flash = K.glow(0xffffff, 0.3, 0), ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.2, op: 0.9 }), sp = K.sparks({ n: 22, seed: 92, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.8, spread: 2, g: -0.4, life: 0.6 });
  const root = K.grp('floyd', [...arrows, ...ns, slow, fast, flash, ring, sp]);
  const at = (k, out) => { const i = Math.floor(k), f = k - i; out.lerpVectors(node(i), node(i + 1), E.io(f)); return out; }, MEET = node(6);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, s = reset ? 6 * reset : K.seg(p, 0.1, 0.7) * 6;
    at(Math.min(5.999, s), slow.position); at(Math.min(11.999, 2 * s), fast.position); if (s >= 6) { slow.position.copy(MEET); fast.position.copy(MEET); }
    slow.position.y += 0.045; slow.position.x -= 0.022; slow.position.z = 0.03; fast.position.y += 0.045; fast.position.x += 0.022; fast.position.z = 0.03;
    const hop = Math.abs(Math.sin(PI * (s % 1))); slow.position.y += 0.02 * hop * (reset ? 0 : 1); fast.position.y += 0.03 * Math.abs(Math.sin(PI * ((2 * s) % 1))) * (reset ? 0 : 1);
    const meet = K.bump(p, 0.68, 0.84); flash.position.set(MEET.x, MEET.y + 0.04, 0.05); flash.material.opacity = meet; ring.position.set(MEET.x, MEET.y, 0.04); ring.at(K.seg(p, 0.7, 0.88)); sp.position.set(MEET.x, MEET.y + 0.05, 0.05); sp.at((p - 0.7) * 3);
    ns.forEach((n, i) => { n.m.emissiveIntensity = i >= 3 ? 0.6 * Math.max(reset * 0, E.sm(K.seg(p, 0.74 + (i - 3) * 0.02, 0.8 + (i - 3) * 0.02))) * (1 - 0.4 * K.seg(p, 0.95, 1)) : 0; });
  } };
} });

// 93 ─ Reverse a list: a pointer walks along the list and, at each node, the arrow behind it flips over the top to point
// the other way; when the last arrow has flipped, the head tag moves to the far end
def('reverse', { name: 'Reverse a list', group: 'structure', dur: 3.4, emotion: 'arrows flip one by one', fit: [0.33, 0.2, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const X = (i) => (i - 1.5) * 0.16, Y = 0.12;
  const nodes = [1, 2, 3, 4].map((v, i) => { const g = tile(K, v, 0x2f6fe0, { w: 0.08, h: 0.08, d: 0.05, ink: '#ffffff' }); g.position.set(X(i), Y, 0); return g; });
  const arrM = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.3 }), L = 0.16 - 0.1;
  const arrows = [0, 1, 2].map((i) => K.grp('next-arrow', [K.mesh(new T.CylinderGeometry(0.006, 0.006, L - 0.02, 12).rotateZ(PI / 2), arrM, 'arrow-shaft', [-0.01, 0, 0]), K.mesh(new T.ConeGeometry(0.016, 0.03, 16).rotateZ(-PI / 2), arrM, 'arrow-head', [L / 2 - 0.012, 0, 0])], [(X(i) + X(i + 1)) / 2, Y, 0.0]));
  const ptr = K.grp('cur', [K.mesh(new T.ConeGeometry(0.02, 0.04, 20), M.gloss(0xe85a4f, { roughness: 0.18 }), 'pointer', [0, 0, 0], [PI, 0, 0]), K.mesh(new T.SphereGeometry(0.02, 18, 12), M.gloss(0xe85a4f, { roughness: 0.18 }), 'pointer-head', [0, 0.03, 0])]);
  const head = tile(K, 'head', 0x2fae7a, { w: 0.09, h: 0.04, d: 0.02, ink: '#ffffff', ls: 0.026 });
  const root = K.grp('reverse', [...nodes, ...arrows, ptr, head]);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0; let px = X(0);
    arrows.forEach((g, i) => { const a = 0.18 + i * 0.2, k = reset ? reset : E.io(K.seg(p, a, a + 0.1)); g.rotation.z = PI * k; g.position.y = Y + 0.03 * Math.sin(PI * k); arrM.emissiveIntensity = 0.3; });
    [1, 2, 3].forEach((n, i) => { const a = 0.1 + i * 0.2, k = E.io(K.seg(p, a, a + 0.06)); if (k > 0) px = K.lerp(X(n - 1), X(n), k); nodes[n].m.emissiveIntensity = 0.5 * K.bump(p, a + 0.04, a + 0.22); });
    if (reset) px = K.lerp(X(0), X(3), reset);
    ptr.position.set(px, Y + 0.1 + 0.008 * Math.sin(t * 4), 0); const hk = reset ? reset : E.io(K.seg(p, 0.78, 0.9)); head.position.set(K.lerp(X(0), X(3), hk), Y - 0.08 + 0.04 * Math.sin(PI * hk), 0.02);
  } };
} });

// 94 ─ Zipper merge: two sorted rows face each other; a zipper pull runs along the middle and, as it passes, the next
// smallest value from either row slides into the merged row and the teeth behind the pull close: 1 2 3 4 6 7
def('zipper', { name: 'Zipper merge', group: 'structure', dur: 3.4, emotion: 'two lists zip together', fit: [0.35, 0.24, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const TOP = [1, 4, 6], BOT = [2, 3, 7], MERGED = [1, 2, 3, 4, 6, 7], MX = (m) => (m - 2.5) * 0.09, RX = (j) => (j - 1) * 0.15, YT = 0.38, YB = 0.08, YM = 0.23;
  const tiles = {}; TOP.forEach((v, j) => { const g = tile(K, v, 0x2f6fe0, { w: 0.07, h: 0.07, d: 0.04, ink: '#ffffff' }); g.home = [RX(j), YT]; tiles[v] = g; }); BOT.forEach((v, j) => { const g = tile(K, v, 0x14a3a0, { w: 0.07, h: 0.07, d: 0.04, ink: '#ffffff' }); g.home = [RX(j), YB]; tiles[v] = g; });
  const teethM = M.metal(0xc8ced6, 0.25), teeth = []; for (let i = 0; i < 14; i++) { const x = -0.3 + i * 0.046; [1, -1].forEach((s) => { const tt = K.mesh(K.box(0.02, 0.016, 0.012, 0.004), teethM, 'tooth', [x + (s > 0 ? 0 : 0.023), YM, -0.03]); tt.s = s; tt.x = x; teeth.push(tt); }); }
  const pull = K.grp('zipper-pull', [K.mesh(K.box(0.05, 0.04, 0.03, 0.01), M.metal(0xd6dce4, 0.18), 'slider'), K.mesh(new T.TorusGeometry(0.018, 0.005, 8, 24), M.metal(0xd6dce4, 0.18), 'pull-ring', [0, -0.035, 0.012])]);
  const root = K.grp('zipper', [...teeth, ...Object.values(tiles), pull]);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, px = reset ? K.lerp(-0.34, 0.34, reset) : K.lerp(-0.34, 0.34, E.io(K.seg(p, 0.1, 0.78)));
    pull.position.set(px, YM, 0.02); pull.children[1].rotation.x = 0.3 * Math.sin(t * 3);
    teeth.forEach((tt) => { const c = E.sm(K.seg(px - tt.x, -0.01, 0.05)); tt.position.y = YM + tt.s * 0.022 * (1 - c); });
    MERGED.forEach((v, m) => { const g = tiles[v], c = reset ? reset : E.io(K.seg(px - MX(m), -0.06, 0.02)); g.position.set(K.lerp(g.home[0], MX(m), c), K.lerp(g.home[1], YM, c), 0.03 * Math.sin(PI * c)); g.m.emissiveIntensity = 0.5 * K.bump(c, 0.6, 1) * (reset ? 0 : 1) + 0.3 * K.bump(p, 0.82 + m * 0.02, 0.92 + m * 0.02); });
  } };
} });

// 95 ─ Traversal order: a bead walks the tree in order (left, node, right) and as it reaches each node in that order a gold
// number pops next to it, 1 to 7, left to right across the tree
def('traversal', { name: 'Traversal order', group: 'structure', dur: 3.4, emotion: 'visit numbers appear', fit: [0.4, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [S.V(0, 0.64), S.V(-0.18, 0.44), S.V(0.18, 0.44), S.V(-0.27, 0.22), S.V(-0.09, 0.22), S.V(0.09, 0.22), S.V(0.27, 0.22)], PAR = [-1, 0, 0, 1, 1, 2, 2];
  const ns = P.map((q, i) => { const n = S.node(String.fromCharCode(65 + i), 0x2f6fe0, 0.042); n.position.copy(q); return n; });
  const edgeM = M.metal(0xd8dde4, 0.22), edges = ns.slice(1).map((n, j) => { const e = S.link(edgeM, 0.006); S.place(e, P[PAR[j + 1]], P[j + 1]); return e; });
  const WALK = [3, 1, 4, 1, 0, 2, 5, 2, 6], VISIT = [[3, 0], [1, 1], [4, 2], [0, 4], [5, 6], [2, 7], [6, 8]], T0 = 0.1, DT = 0.085;
  const badges = VISIT.map(([n], k) => { const g = KT.tile(K, k + 1, 0xf2b705, { w: 0.045, h: 0.045, d: 0.024 }); g.position.set(P[n].x + 0.052, P[n].y + 0.045, 0.03); return g; });
  const bead = K.grp('walker', [K.mesh(new T.SphereGeometry(0.016, 16, 12), M.emit(0xffe08a, 2.6, 0xffe08a), 'walker'), K.glow(0xffd27a, 0.11, 0.9)]);
  const root = K.grp('traversal', [...edges, ...ns, ...badges, bead]);
  return { root, update(t, p) {
    const reset = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : 0, s = K.seg(p, T0, T0 + DT * (WALK.length - 1)) * (WALK.length - 1), i0 = Math.min(WALK.length - 2, Math.floor(s));
    bead.visible = p > T0 && p < T0 + DT * (WALK.length - 1) + 0.03; bead.position.lerpVectors(P[WALK[i0]], P[WALK[i0 + 1]], E.io(s - i0)); bead.position.z = 0.05;
    VISIT.forEach(([n, st], k) => { const a = T0 + st * DT, kk = Math.max(reset, E.back(K.seg(p, a, a + 0.06), 2.4)); badges[k].scale.setScalar(Math.max(0.001, kk)); ns[n].m.emissiveIntensity = 0.6 * K.bump(p, a - 0.01, a + 0.1); ns[n].scale.setScalar(1 + 0.15 * K.bump(p, a - 0.01, a + 0.08)); });
  } };
} });

})();
