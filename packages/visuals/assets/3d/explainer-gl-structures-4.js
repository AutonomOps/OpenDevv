// explainer-gl-structures-4.js: structures 46-55: prefix, diffarray, bsearch, sortbars, mergesort, quicksort, countsort,
// bfs, dfs, dijkstra. Uses the helpers shared by explainer-gl-structures-3.js (X3G.kit3), so load that file first.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-4.js'); return X.kit3; };
// Keyframed move: from `start` through segments [a, b, [x, y, z], arc]; eased, with an optional z arc while moving.
const path3 = (K, p, start, segs, out) => { let x = start[0], y = start[1], z = start[2] || 0; for (const [a, b, q, arc] of segs) { const k = K.seg(p, a, b); if (k <= 0) break; const e = K.E.io(k); if (k < 1) { out.set(K.lerp(x, q[0], e), K.lerp(y, q[1], e), K.lerp(z, q[2] || 0, e) + (arc || 0) * Math.sin(PI * k)); return out; } x = q[0]; y = q[1]; z = q[2] || 0; } out.set(x, y, z); return out; };

// 46 ─ Prefix sums: the bars fold flat, then rise one by one: a bead carries the running total over, the bar lifts to that
// total and its new value stacks on top in teal; each total pops above; the last bar (14) glows
def('prefix', { name: 'Prefix sums', group: 'structure', dur: 3.4, emotion: 'running totals stack up', fit: [0.36, 0.28, 0.12], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const V = [3, 1, 4, 1, 5], PS = [3, 4, 8, 9, 14], U = 0.027, W = 0.1, X = (i) => -0.2 + i * W, B0 = 0.075;
  const cells = V.map((v, i) => { const g = tile(K, v, 0xf4f1ea, { w: 0.07, h: 0.06, d: 0.07 }); g.position.set(X(i), 0.03, 0); return g; });
  const seg = (h, c) => { const g = K.box(0.06, h, 0.06, 0.01); g.translate(0, h / 2, 0); return K.mesh(g, M.gloss(c, { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }), 'bar'); };
  const bars = V.map((v, i) => { const prev = i ? PS[i - 1] : 0, base = prev ? seg(prev * U, 0x2f6fe0) : null, inc = seg(v * U, 0x14a3a0); const g = K.grp('prefix-bar', [base, inc], [X(i), B0, 0]); g.base = base; g.inc = inc; g.prev = prev; return g; });
  const totals = PS.map((s, i) => tile(K, s, i === 4 ? 0xf2b705 : 0xffffff, { w: 0.062, h: 0.046, d: 0.03 }));
  const bead = K.grp('carry', [K.mesh(new T.SphereGeometry(0.014, 14, 10), M.emit(0xffe08a, 2.4, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.09, 0.9)]);
  const top = B0 + PS[4] * U + 0.035, ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.22, op: 0.8, at: [X(4), top, 0.03] }), sp = K.sparks({ n: 20, seed: 46, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.5, life: 0.6, at: [X(4), top, 0.04] });
  const root = K.grp('prefix', [...cells, ...bars, ...totals, bead, ring, sp]);
  return { root, update(t, p) {
    const fold = E.in(K.seg(p, 0, 0.08)), folding = p < 0.1; let act = -1;
    bars.forEach((g, i) => { const a = 0.12 + i * 0.13, kb = folding ? 1 - fold : E.out(K.seg(p, a, a + 0.04)), ki = folding ? 1 - fold : E.back(K.seg(p, a + 0.04, a + 0.1), 1.8);
      if (g.base) g.base.scale.y = Math.max(0.001, kb); g.inc.scale.y = Math.max(0.001, ki); g.inc.position.y = g.prev * U * kb; g.visible = kb > 0.003 || ki > 0.003; if (p > a && p < a + 0.04 && i) act = i;
      g.inc.material.emissiveIntensity = 0.6 * K.bump(p, a + 0.04, a + 0.16) + (i === 4 ? 0.45 * K.bump(p, 0.76, 0.98) : 0);
      const tk = folding ? 1 - fold : E.back(K.seg(p, a + 0.08, a + 0.14), 2.2); totals[i].scale.setScalar(Math.max(0.001, tk)); totals[i].position.set(X(i), B0 + (g.prev * kb + V[i] * Math.max(0, ki)) * U + 0.035, 0.01);
      cells[i].m.emissiveIntensity = 0.5 * K.bump(p, a + 0.02, a + 0.12); });
    if (act > 0) { const a = 0.12 + act * 0.13, k = K.seg(p, a, a + 0.04); bead.visible = true; bead.position.set(K.lerp(X(act - 1), X(act), E.io(k)), B0 + PS[act - 1] * U + 0.04 + 0.05 * Math.sin(PI * k), 0.04); } else bead.visible = false;
    ring.at(K.seg(p, 0.76, 0.94)); sp.at((p - 0.76) * 3);
  } };
} });

// 47 ─ Difference array: the +3 and -3 marks are planted at the two ends of the range; then a carry ball sweeps left to
// right, picking up +3 at the first mark and dropping it at the second, and every cell it passes takes the value it carries
def('diffarray', { name: 'Difference array', group: 'structure', dur: 3.4, emotion: 'marks, then a sweep', fit: [0.35, 0.16, 0.2], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile, digit } = H();
  const N = 8, W = 0.072, X = (i) => -0.252 + i * W, IN = (i) => i >= 2 && i <= 5, ZERO = new T.Color(0xf4f1ea), UPC = new T.Color(0x5fe3d0), GREY = new T.Color(0x9aa2ad), GRN = new T.Color(0x22a06b);
  const cells = []; for (let i = 0; i < N; i++) { const m = M.gloss(0xf4f1ea, { roughness: 0.2, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }), d0 = digit(K, '0', 0.04, [0, 0, 0.0352]), d3 = digit(K, '3', 0.04, [0, 0, 0.0352]); const g = K.grp('cell', [K.mesh(K.box(0.062, 0.062, 0.07, 0.014), m, 'cell'), d0, d3], [X(i), 0.04, 0]); g.m = m; g.d0 = d0; g.d3 = d3; cells.push(g); }
  const flag = (s, c, x) => { const t2 = tile(K, s, c, { w: 0.07, h: 0.045, d: 0.012, ink: '#ffffff', ls: 0.034 }); t2.position.set(0.037, 0.135, 0); const g = K.grp('mark', [K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.16, 10), M.metal(0xc8ced6, 0.25), 'pole', [0, 0.08, 0]), t2, K.mesh(new T.SphereGeometry(0.008, 12, 8), M.metal(C.gold, 0.2), 'pole-tip', [0, 0.163, 0])], [x, 0.075, -0.03]); g.t2 = t2; return g; };
  const FX = [X(2) - 0.036, X(6) - 0.036], flags = [flag('+3', 0x22a06b, FX[0]), flag('-3', 0xe5483d, FX[1])];
  const ballM = M.gloss(0x9aa2ad, { roughness: 0.15, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0 }), ball = K.mesh(new T.SphereGeometry(0.026, 32, 20), ballM, 'carry-ball');
  const pops = flags.map(() => K.ring(0xffffff, { flat: false, r0: 0.02, r1: 0.1, op: 0.7 }));
  const root = K.grp('diffarray', [...cells, ...flags, ball, ...pops]);
  return { root, update(t, p) {
    const fold = E.in(K.seg(p, 0, 0.08)), folding = p < 0.1, bx = K.lerp(X(0) - 0.07, X(7) + 0.07, E.io(K.seg(p, 0.3, 0.86))), carry = E.sm(K.seg(bx, FX[0] - 0.01, FX[0] + 0.02)) * (1 - E.sm(K.seg(bx, FX[1] - 0.01, FX[1] + 0.02)));
    flags.forEach((g, j) => { const up = E.out(K.seg(p, 0.06, 0.12)), down = E.bounce(K.seg(p, 0.14 + j * 0.06, 0.28 + j * 0.06)); g.position.y = 0.075 + 0.14 * (p < 0.13 ? up : 1 - down); g.rotation.y = 0.5 * Math.sin(PI * K.seg(p, 0.06, 0.28 + j * 0.06)); const pass = K.bump(bx, FX[j] - 0.03, FX[j] + 0.05) * (p > 0.3 ? 1 : 0); g.t2.m.emissiveIntensity = 0.9 * pass; g.scale.setScalar(1 + 0.15 * pass); pops[j].position.set(FX[j], 0.1, 0.04); pops[j].at(K.seg(p, 0.27 + j * 0.06, 0.4 + j * 0.06)); });
    cells.forEach((g, i) => { const passed = E.sm(K.seg(bx, X(i) - 0.02, X(i) + 0.02)), v = IN(i) ? (folding ? 1 - fold : p < 0.3 ? 0 : passed) : 0, flash = K.bump(bx, X(i) - 0.03, X(i) + 0.05) * (p > 0.3 && p < 0.9 ? 1 : 0);
      g.m.color.copy(ZERO).lerp(UPC, v); g.d0.material.opacity = 1 - v; g.d3.material.opacity = v; g.position.y = 0.04 + 0.03 * v; g.m.emissiveIntensity = 0.5 * flash; });
    ballM.color.copy(GREY).lerp(GRN, carry); ballM.emissiveIntensity = 0.5 * carry; ball.visible = p > 0.29 && p < 0.88; ball.position.set(bx, 0.16 + 0.03 * carry + 0.008 * Math.sin(t * 10), 0.03); ball.scale.setScalar(1 + 0.3 * carry); ball.rotation.z = -bx * 12;
  } };
} });

// 48 ─ Binary search: the pointer lands on the middle value; 16 is too small, so the left half dims and the gold range band
// shrinks; 38 is too big, so the right part dims; the pointer lands on 23 and it lights green
def('bsearch', { name: 'Binary search', group: 'structure', dur: 3.4, emotion: 'range halves to the answer', fit: [0.36, 0.14, 0.2], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const V = [2, 5, 8, 12, 16, 23, 38, 56, 72], W = 0.068, X = (i) => -0.272 + i * W, LIGHT = new T.Color(0xf4f1ea), DIM = new T.Color(0xb9b2a6);
  const cells = V.map((v, i) => { const g = tile(K, v, 0xf4f1ea, { w: 0.06, h: 0.06, d: 0.06, glow: 0x5dff9e }); g.position.set(X(i), 0.045, 0); return g; });
  const band = K.mesh(K.box(1, 0.012, 0.09, 0.005), M.gloss(0xf2b705, { roughness: 0.25 }), 'range', [0, 0.006, 0]);
  const ptr = K.grp('mid-pointer', [K.mesh(new T.ConeGeometry(0.022, 0.045, 24), M.gloss(0x24262b, { roughness: 0.18 }), 'tip', [0, 0, 0], [PI, 0, 0]), K.mesh(new T.SphereGeometry(0.022, 20, 14), M.gloss(0x24262b, { roughness: 0.18 }), 'head', [0, 0.035, 0])]);
  const STEPS = [[4, 0.1, 0x2f8cff, [5, 8]], [6, 0.34, 0xe5483d, [5, 5]], [5, 0.56, 0x22a06b, [5, 5]]], cmp = new T.Color();
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.04, r1: 0.18, op: 0.8, at: [X(5), 0.045, 0.04] }), sp = K.sparks({ n: 20, seed: 48, c: [0x9ff2c6, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.6, at: [X(5), 0.09, 0.04] });
  const root = K.grp('bsearch', [band, ...cells, ptr, ring, sp]);
  return { root, update(t, p) {
    let lo = 0, hi = 8, mid = 4, my = 0.19 + 0.01 * Math.sin(t * 3), lit = -1;
    STEPS.forEach(([m, a, , rg], n) => { const prev = n ? STEPS[n - 1][0] : 4, k = K.seg(p, a, a + 0.06); if (k > 0) { mid = K.lerp(prev, m, E.io(k)); my = n ? 0.13 + 0.07 * Math.sin(PI * k) : K.lerp(0.19, 0.13, E.bounce(k)); } if (p > a + 0.06) lit = n; const sh = E.io(K.seg(p, a + 0.12, a + 0.2)); if (sh > 0) { const from = n ? STEPS[n - 1][3] : [0, 8]; lo = K.lerp(from[0], rg[0], sh); hi = K.lerp(from[1], rg[1], sh); } });
    ptr.position.set(K.lerp(X(0), X(8), mid / 8), my, 0.0);
    band.position.x = (X(Math.round(lo * 100) / 100) + X(hi)) / 2; band.position.x = K.lerp(X(0), X(8), (lo + hi) / 16); band.scale.x = (hi - lo) * W + 0.066;
    cells.forEach((g, i) => { const out = i < lo - 0.5 || i > hi + 0.5 ? 1 : E.sm(Math.max(K.seg(lo - i, 0.1, 0.6), K.seg(i - hi, 0.1, 0.6))); g.m.color.copy(LIGHT).lerp(DIM, out); g.position.y = 0.045 - 0.016 * out; g.scale.setScalar(1 - 0.08 * out); g.m.emissiveIntensity = 0; });
    STEPS.forEach(([m, a, c], n) => { const f = n < 2 ? K.bump(p, a + 0.06, a + 0.2) : E.sm(K.seg(p, a + 0.06, a + 0.12)); if (f <= 0) return; cmp.setHex(c); cells[m].m.emissive.copy(cmp); cells[m].m.emissiveIntensity = Math.max(cells[m].m.emissiveIntensity, (n < 2 ? 0.8 : 0.9) * f); });
    cells[5].scale.setScalar(1 + 0.15 * K.bump(p, 0.62, 0.76)); ring.at(K.seg(p, 0.62, 0.82)); sp.at((p - 0.62) * 3);
  } };
} });

// 49 ─ Sorting bars: five rainbow bars out of order; pairs lift, glow and cross over each other (one in front, one behind)
// until they stand in order; a glint runs along the tops and they pulse left to right
def('sortbars', { name: 'Sorting bars', group: 'structure', dur: 3.2, emotion: 'bars swap into order', fit: [0.33, 0.21, 0.14], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const H0 = [5, 2, 4, 1, 3], W = 0.1, X = (i) => -0.2 + i * W, U = 0.07;
  const bars = H0.map((h) => { const g = K.box(0.075, h * U, 0.075, 0.014); g.translate(0, (h * U) / 2, 0); const m = M.gloss(new T.Color().setHSL(0.6 - (h - 1) * 0.135, 0.75, 0.55).getHex(), { roughness: 0.16, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const b = K.mesh(g, m, 'bar'); b.m = m; return b; });
  const base = K.mesh(K.box(0.54, 0.02, 0.12, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'base', [0, -0.012, 0]);
  const SW = [[0, 3, 0.12], [2, 4, 0.38], [3, 4, 0.6]], glint = K.sweep(0xffffff, 0.3);
  const ring = K.ring(0xffd27a, { r0: 0.2, r1: 0.42, op: 0.6, at: [0, 0.002, 0] });
  const root = K.grp('sortbars', [base, ...bars, glint, ring]);
  return { root, update(t, p) {
    const arr = [0, 1, 2, 3, 4]; let mv = null;
    for (const [a1, a2, a] of SW) { const k = K.seg(p, a, a + 0.16); if (k >= 1) { const q = arr[a1]; arr[a1] = arr[a2]; arr[a2] = q; continue; } if (k > 0) mv = [a1, a2, k]; break; }
    arr.forEach((b, s) => { bars[b].position.set(X(s), 0, 0); bars[b].m.emissiveIntensity = 0.5 * K.bump(p, 0.8 + s * 0.03, 0.9 + s * 0.03); });
    if (mv) { const [a1, a2, k] = mv, e = E.io(k), b1 = bars[arr[a1]], b2 = bars[arr[a2]]; b1.position.set(K.lerp(X(a1), X(a2), e), 0.04 * Math.sin(PI * k), 0.13 * Math.sin(PI * k)); b2.position.set(K.lerp(X(a2), X(a1), e), 0.04 * Math.sin(PI * k), -0.09 * Math.sin(PI * k)); b1.m.emissiveIntensity = b2.m.emissiveIntensity = 0.6 * Math.sin(PI * k); }
    glint.at(K.seg(p, 0.78, 0.94), [X(0), 0.1, 0.06], [X(4), 0.38, 0.06]); ring.at(K.seg(p, 0.78, 0.96));
  } };
} });

// 50 ─ Merge sort: a cut splits the row in two, the halves drop a level, a second cut splits them into singles; then the
// pairs rise sorted (1 3 · 2 4) and the halves merge back up into one sorted row that glows
def('mergesort', { name: 'Merge sort', group: 'structure', dur: 3.4, emotion: 'split, then merge', fit: [0.34, 0.2, 0.1], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const L0 = [-0.15, -0.05, 0.05, 0.15], L1 = [-0.2, -0.1, 0.1, 0.2], L2 = [-0.255, -0.085, 0.085, 0.255], Y = [0.06, 0.18, 0.3];
  const COL = { 1: 0x5aa2ff, 2: 0x14a3a0, 3: 0xf2b705, 4: 0xe85a4f }, S1 = { 3: 0, 1: 1, 4: 2, 2: 3 }, S2 = { 1: 0, 3: 1, 2: 2, 4: 3 }, S3 = { 1: 0, 2: 1, 3: 2, 4: 3 };
  const tiles = [3, 1, 4, 2].map((v) => { const g = tile(K, v, COL[v], { w: 0.085, h: 0.085, d: 0.06 }); g.v = v; return g; });
  const arc = (a, b) => (a === b ? 0 : b < a ? 0.11 : -0.07);
  const plan = tiles.map((g) => { const v = g.v; return [[0.06, 0.18, [L1[S1[v]], Y[1], 0]], [0.2, 0.32, [L2[S1[v]], Y[2], 0]], [0.38, 0.52, [L1[S2[v]], Y[1], 0], arc(S1[v], S2[v])], [0.56, 0.72, [L0[S3[v]], Y[0], 0], arc(S2[v], S3[v])]]; });
  const cut = (x, y) => K.mesh(K.box(0.008, 0.13, 0.008, 0.003), M.add(0xffffff, 0), 'cut', [x, y, 0.05]);
  const cuts = [cut(0, Y[0]), cut(-0.17, Y[1]), cut(0.17, Y[1])];
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.1, r1: 0.34, op: 0.7, at: [0, Y[0], 0] }), sp = K.sparks({ n: 22, seed: 50, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.5, life: 0.6, at: [0, Y[0] + 0.04, 0.04] });
  const root = K.grp('mergesort', [...tiles, ...cuts, ring, sp]);
  const tmp = new T.Vector3();
  return { root, update(t, p) {
    tiles.forEach((g, i) => { path3(K, p, [L0[i], Y[0], 0], plan[i], tmp); g.position.copy(tmp); g.rotation.z = 0.04 * Math.sin(t * 2 + i) * K.bump(p, 0.32, 0.38); g.m.emissiveIntensity = 0.5 * K.bump(p, 0.38, 0.54) + 0.5 * K.bump(p, 0.72, 0.92); });
    cuts[0].material.opacity = K.bump(p, 0.03, 0.14); cuts[0].scale.y = Math.max(0.001, E.out(K.seg(p, 0.03, 0.1)));
    [1, 2].forEach((j) => { cuts[j].material.opacity = K.bump(p, 0.17, 0.28); cuts[j].scale.y = Math.max(0.001, E.out(K.seg(p, 0.17, 0.24))); });
    ring.at(K.seg(p, 0.72, 0.92)); sp.at((p - 0.72) * 3);
  } };
} });

// 51 ─ Quick sort: the pivot 4 lifts and glows; every other tile is compared in turn and tints blue (smaller) or red
// (bigger); they slide to their sides, crossing in front and behind, and the pivot drops into the gap between them
def('quicksort', { name: 'Quick sort', group: 'structure', dur: 3.4, emotion: 'partition round a pivot', fit: [0.34, 0.15, 0.16], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const V = [6, 2, 8, 1, 4, 7, 3], PV = 4, W = 0.08, X = (i) => -0.24 + i * W, FINAL = [...V.filter((v) => v < PV), PV, ...V.filter((v) => v > PV)];
  const LIGHT = new T.Color(0xf4f1ea), BLUE = new T.Color(0x8fc0ff), RED = new T.Color(0xff9f94);
  const tiles = V.map((v, i) => { const g = tile(K, v, v === PV ? 0xf2b705 : 0xf4f1ea, { w: 0.07, h: 0.07, d: 0.06 }); g.v = v; g.from = i; g.to = FINAL.indexOf(v); return g; });
  const others = tiles.filter((g) => g.v !== PV), piv = tiles[V.indexOf(PV)];
  const divs = [2.5, 3.5].map((s) => K.mesh(K.box(0.006, 0.12, 0.006, 0.002), M.add(0xffd27a, 0), 'divider', [X(s), 0.06, 0.05]));
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.2, op: 0.8, at: [X(3), 0.045, 0.04] }), sp = K.sparks({ n: 20, seed: 51, c: [0xffe08a, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.6, at: [X(3), 0.1, 0.04] });
  const root = K.grp('quicksort', [...tiles, ...divs, ring, sp]);
  return { root, update(t, p) {
    const lift = E.out(K.seg(p, 0.04, 0.16)), drop = E.bounce(K.seg(p, 0.58, 0.7)), slide = E.io(K.seg(p, 0.56, 0.62));
    piv.position.set(K.lerp(X(4), X(3), slide), 0.045 + 0.14 * lift * (1 - drop) + 0.008 * Math.sin(t * 3) * lift * (1 - drop), 0.02 * lift); piv.m.emissiveIntensity = 0.6 * lift * (1 - drop) + 0.5 * K.bump(p, 0.68, 0.84); piv.rotation.y = 0.3 * Math.sin(t * 2) * lift * (1 - drop);
    others.forEach((g, j) => { const c = K.seg(p, 0.16 + j * 0.024, 0.2 + j * 0.024), side = g.v < PV ? BLUE : RED, mk = K.seg(p, 0.32, 0.56), e = E.io(mk), z = (g.to < g.from ? 0.1 : -0.06) * Math.sin(PI * mk) * (g.to === g.from ? 0 : 1);
      g.m.color.copy(LIGHT).lerp(side, E.sm(c)); g.m.emissiveIntensity = 0.5 * K.bump(c, 0, 1); g.position.set(K.lerp(X(g.from), X(g.to), e), 0.045 + 0.03 * K.bump(c, 0, 1), z); });
    divs.forEach((d) => { d.material.opacity = 0.9 * K.seg(p, 0.68, 0.76); d.scale.y = Math.max(0.001, E.out(K.seg(p, 0.68, 0.78))); });
    ring.at(K.seg(p, 0.68, 0.86)); sp.at((p - 0.68) * 3);
  } };
} });

// 52 ─ Counting sort: each value in the top row hops in turn into its numbered glass tube and lands on the tally there;
// when every value is counted, the tubes light up in order 0 → 3 like a read-out
def('countsort', { name: 'Counting sort', group: 'structure', dur: 3.4, emotion: 'tallies fill buckets', fit: [0.34, 0.24, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const IN = [2, 0, 3, 2, 1, 3, 2], COL = [0x5aa2ff, 0x14a3a0, 0xf2b705, 0xe85a4f], BX = [-0.18, -0.06, 0.06, 0.18], IX = (i) => -0.24 + i * 0.08, TOP = 0.42, R = 0.03, STEP = 0.064;
  const tubes = BX.map((x, b) => K.grp('bucket', [K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.24, 40, 1, true), M.glass(0xffffff, { opacity: 0.18 }), 'tube', [0, 0.14, 0]), K.mesh(new T.CylinderGeometry(0.052, 0.055, 0.024, 40), M.gloss(COL[b], { roughness: 0.22 }), 'base', [0, 0.012, 0]), K.mesh(new T.TorusGeometry(0.046, 0.004, 8, 40), M.metal(0xd8dde4, 0.2), 'rim', [0, 0.26, 0], [PI / 2, 0, 0]), digit(K, String(b), 0.035, [0, 0.012, 0.056], '#ffffff')], [x, 0, 0]));
  tubes.forEach((g) => { g.children[0].renderOrder = 3; });
  const cnt = [0, 0, 0, 0], balls = IN.map((v, i) => { const m = M.gloss(COL[v], { roughness: 0.15, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp('value', [K.mesh(new T.SphereGeometry(R, 28, 20), m, 'value'), digit(K, String(v), 0.034, [0, 0, R + 0.002], '#161412')]); g.m = m; g.v = v; g.slot = cnt[v]++; g.a = 0.1 + i * 0.08; return g; });
  const rings = BX.map((x) => K.ring(0xffffff, { flat: false, r0: 0.03, r1: 0.1, op: 0.6 }));
  const root = K.grp('countsort', [...tubes, ...balls, ...rings]);
  return { root, update(t, p) {
    const reset = E.in(K.seg(p, 0, 0.06)), resetting = p < 0.08;
    balls.forEach((g, i) => { const k = K.seg(p, g.a, g.a + 0.09), e = E.io(k), y1 = 0.024 + R + g.slot * STEP, x0 = IX(i), x1 = BX[g.v];
      if (resetting) { g.position.set(K.lerp(x1, x0, reset), K.lerp(y1, TOP, reset) + 0.06 * Math.sin(PI * reset), 0); } else g.position.set(K.lerp(x0, x1, e), k < 0.5 ? TOP + 0.08 * Math.sin(PI * k) : K.lerp(TOP + 0.08 * Math.sin(PI * 0.5), y1, E.in2((k - 0.5) * 2)), 0);
      if (resetting && p === 0) g.position.set(x1, y1, 0);
      const land = K.bump(p, g.a + 0.085, g.a + 0.13); g.scale.set(1 + 0.15 * land, 1 - 0.18 * land, 1 + 0.15 * land); g.m.emissiveIntensity = 0.6 * K.bump(p, 0.72 + g.v * 0.05, 0.82 + g.v * 0.05); g.rotation.y = 0.2 * Math.sin(t * 2 + i); });
    rings.forEach((r, b) => { r.position.set(BX[b], 0.27, 0.02); r.at(K.seg(p, 0.72 + b * 0.05, 0.86 + b * 0.05)); });
  } };
} });

// 53 ─ BFS waves: the graph goes dark; the start node lights and a ring ripples out across the floor; each time the ring
// reaches a level, beads race along the edges and those nodes light up, level by level, warmer to cooler
def('bfs', { name: 'BFS waves', group: 'structure', dur: 3.2, emotion: 'spreads level by level', fit: [0.38, 0.05, 0.6], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const pos = [[0, 0, 0]], lvl = [0], par = [-1];
  for (let i = 0; i < 4; i++) { const a = PI / 4 + (i * PI) / 2; pos.push([0.15 * Math.cos(a), 0, 0.15 * Math.sin(a)]); lvl.push(1); par.push(0); }
  for (let i = 0; i < 6; i++) { const a = PI / 6 + (i * PI) / 3; pos.push([0.3 * Math.cos(a), 0, 0.3 * Math.sin(a)]); lvl.push(2); let best = 1, bd = 9; for (let j = 1; j <= 4; j++) { const d = Math.hypot(pos[j][0] - 0.3 * Math.cos(a), pos[j][2] - 0.3 * Math.sin(a)); if (d < bd) { bd = d; best = j; } } par.push(best); }
  const LC = [new T.Color(0xf2b705), new T.Color(0xff8a1e), new T.Color(0xe5483d)], GREY = new T.Color(0xc9c2b6), LT = [0.12, 0.3, 0.48];
  const ns = pos.map((q, i) => { const n = S.node(lvl[i], 0xc9c2b6, 0.04, '#161412'); n.position.set(q[0], 0.045, q[2]); return n; });
  const edgeM = M.metal(0xd8dde4, 0.22), edges = ns.slice(1).map((n, j) => { const e = S.link(edgeM, 0.006); S.place(e, ns[par[j + 1]].position, n.position); return e; });
  const beads = ns.slice(1).map(() => K.glow(0xffd27a, 0.08, 0)), rings = LT.map((a, i) => K.ring(LC[i].getHex(), { r0: 0.04, r1: 0.4, op: 0.6, at: [0, 0.004, 0] }));
  const root = K.grp('bfs', [...edges, ...ns, ...beads, ...rings]);
  return { root, update(t, p) {
    const dim = E.in(K.seg(p, 0, 0.08)), dimming = p < 0.1;
    ns.forEach((n, i) => { const L = lvl[i], k = dimming ? 1 - dim : E.sm(K.seg(p, LT[L], LT[L] + 0.06)); n.m.color.copy(GREY).lerp(LC[L], k); n.m.emissive.copy(LC[L]); n.m.emissiveIntensity = dimming ? 0 : 0.7 * K.bump(p, LT[L], LT[L] + 0.16); n.position.y = 0.045 + (dimming ? 0 : 0.03 * K.bump(p, LT[L], LT[L] + 0.12)); n.rotation.y = 0.3 * Math.sin(t * 1.3 + i); });
    ns.slice(1).forEach((n, j) => { const a = LT[lvl[j + 1] - 1], k = K.seg(p, a + 0.04, LT[lvl[j + 1]]); beads[j].position.lerpVectors(ns[par[j + 1]].position, n.position, E.io(k)); beads[j].position.y += 0.02; beads[j].material.opacity = k > 0 && k < 1 ? 1 : 0; });
    rings.forEach((r, i) => r.at(K.seg(p, LT[i], LT[i] + 0.3)));
  } };
} });

// 54 ─ DFS dive: the tree greys out; a bright explorer dives down the left side, lighting each edge orange on the way down
// and turning it blue as it backtracks, ticks off every node, then takes the right branch and comes home
def('dfs', { name: 'DFS dive', group: 'structure', dur: 3.4, emotion: 'dives deep, backtracks', fit: [0.4, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const P = [S.V(0, 0.64), S.V(-0.17, 0.43), S.V(0.17, 0.43), S.V(-0.26, 0.22), S.V(-0.08, 0.22), S.V(0.17, 0.22)], PAR = [-1, 0, 0, 1, 1, 2];
  const ROUTE = [0, 1, 3, 1, 4, 1, 0, 2, 5, 2, 0], T0 = 0.1, DT = 0.08, GREY = new T.Color(0xc9c2b6), VIS = new T.Color(0x14a3a0);
  const ns = P.map((q, i) => { const n = S.node(String.fromCharCode(65 + i), 0x14a3a0, 0.045); n.position.copy(q); return n; });
  const firstAt = P.map(() => 9); ROUTE.forEach((n, i) => { firstAt[n] = Math.min(firstAt[n], T0 + i * DT); });
  const base = M.metal(0xd8dde4, 0.22), dive = M.gloss(0xff8a1e, { roughness: 0.2, emissive: new T.Color(0xff8a1e), emissiveIntensity: 0.4 }), back = M.gloss(0x2f8cff, { roughness: 0.2 });
  const E3 = ns.slice(1).map((n, j) => ({ c: j + 1, b: S.link(base, 0.006), d: S.link(dive, 0.009), k: S.link(back, 0.009) }));
  E3.forEach((e) => S.place(e.b, P[PAR[e.c]], P[e.c]));
  const bead = K.grp('explorer', [K.mesh(new T.SphereGeometry(0.02, 20, 14), M.emit(0xffe08a, 2.6, 0xffe08a), 'explorer'), K.glow(0xffd27a, 0.14, 0.9)]);
  const ring = K.ring(0x5fe3d0, { flat: false, r0: 0.06, r1: 0.3, op: 0.7, at: [0, 0.64, -0.01] });
  const root = K.grp('dfs', [...E3.flatMap((e) => [e.b, e.d, e.k]), ...ns, bead, ring]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    ns.forEach((n, i) => { const v = Math.max(reset, i === 0 ? E.sm(K.seg(p, 0.08, 0.12)) : E.sm(K.seg(p, firstAt[i] - 0.02, firstAt[i] + 0.02))); n.m.color.copy(GREY).lerp(VIS, v); n.m.emissiveIntensity = 0.7 * K.bump(p, firstAt[i] - 0.02, firstAt[i] + 0.1); n.scale.setScalar(1 + 0.2 * K.bump(p, firstAt[i] - 0.01, firstAt[i] + 0.08)); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i); });
    E3.forEach((e) => { const iDown = ROUTE.findIndex((n, i) => i > 0 && n === e.c && ROUTE[i - 1] === PAR[e.c]), iUp = ROUTE.findIndex((n, i) => i > 0 && n === PAR[e.c] && ROUTE[i - 1] === e.c);
      const kd = Math.max(reset, K.seg(p, T0 + (iDown - 1) * DT, T0 + iDown * DT)), ku = Math.max(reset, K.seg(p, T0 + (iUp - 1) * DT, T0 + iUp * DT));
      S.place(e.d, P[PAR[e.c]], P[e.c], E.io(kd) * (1 - ku)); e.d.visible = kd > 0.01 && ku < 0.99; S.place(e.k, P[e.c], P[PAR[e.c]], E.io(ku)); e.k.visible = ku > 0.01; });
    const s = K.seg(p, T0, T0 + (ROUTE.length - 1) * DT) * (ROUTE.length - 1), i0 = Math.min(ROUTE.length - 2, Math.floor(s)), f = E.io(s - i0);
    bead.visible = p > T0 && p < T0 + (ROUTE.length - 1) * DT + 0.02; bead.position.lerpVectors(P[ROUTE[i0]], P[ROUTE[i0 + 1]], f); bead.position.z = 0.06;
    ring.at(K.seg(p, 0.9, 1));
  } };
} });

// 55 ─ Dijkstra: light flows out of S along every edge at the same speed, so the nearest node is reached first; each node
// settles when the light arrives, showing its distance; the shortest-path tree stays gold and the slower flows stay pale
def('dijkstra', { name: 'Dijkstra', group: 'structure', dur: 3.4, emotion: 'nearest settles first', fit: [0.42, 0.4, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [S.V(-0.27, 0.4), S.V(-0.02, 0.6), S.V(-0.02, 0.2), S.V(0.25, 0.42)], D = [0, 2, 4, 5], NAME = ['S', 'A', 'B', 'C'];
  const EDGES = [[0, 1, 2, 1], [0, 2, 5, 0], [1, 2, 2, 1], [1, 3, 4, 0], [2, 3, 1, 1]], tm = (d) => Math.min(0.95, 0.12 + d * 0.11);
  const GREY = new T.Color(0xc9c2b6), SET = new T.Color(0x2f6fe0);
  const ns = P.map((q, i) => { const n = S.node(NAME[i], i ? 0x2f6fe0 : 0xf2b705, 0.048, i ? '#ffffff' : '#161412'); n.position.copy(q); return n; });
  const badges = D.map((d) => KT.tile(K, d, 0xffffff, { w: 0.05, h: 0.045, d: 0.03 }));
  const base = M.metal(0xd8dde4, 0.22), gold = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), pale = M.gloss(0xf3dfa8, { roughness: 0.3 });
  const ED = EDGES.map(([u, v, w, tree]) => { const b = S.link(base, 0.006); S.place(b, P[u], P[v]); const mid = P[u].clone().lerp(P[v], 0.5); const off = new T.Vector3(-(P[v].y - P[u].y), P[v].x - P[u].x, 0).normalize().multiplyScalar(0.035); return { u, v, w, tree, b, f: S.link(tree ? gold : pale, tree ? 0.01 : 0.008), g: K.glow(0xffd27a, 0.07, 0), lab: KT.digit(K, String(w), 0.04, [mid.x + off.x, mid.y + off.y, 0.02], '#5a5248') }; });
  const rings = P.map(() => K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.16, op: 0.7 }));
  const root = K.grp('dijkstra', [...ED.flatMap((e) => [e.b, e.f, e.g, e.lab]), ...ns, ...badges, ...rings]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    ED.forEach((e) => { const a = tm(D[e.u]), b = tm(D[e.u] + e.w), k = Math.max(reset, K.seg(p, a, b)); S.place(e.f, P[e.u], P[e.v], k); e.f.visible = k > 0.005; e.g.position.lerpVectors(P[e.u], P[e.v], k); e.g.position.z = 0.03; e.g.material.opacity = k > 0 && k < 1 && !reset ? 1 : 0; });
    ns.forEach((n, i) => { if (!i) { n.m.emissiveIntensity = 0.5 * K.bump(p, 0.1, 0.24); return; } const st = Math.max(reset, E.sm(K.seg(p, tm(D[i]), tm(D[i]) + 0.03))); n.m.color.copy(GREY).lerp(SET, st); n.m.emissiveIntensity = 0.7 * K.bump(p, tm(D[i]), tm(D[i]) + 0.12); n.scale.setScalar(1 + 0.2 * K.bump(p, tm(D[i]), tm(D[i]) + 0.1)); });
    badges.forEach((g, i) => { const k = Math.max(reset, E.back(K.seg(p, tm(D[i]) + 0.02, tm(D[i]) + 0.09), 2.2)); g.scale.setScalar(Math.max(0.001, k)); g.position.set(P[i].x + 0.06, P[i].y + 0.05, 0.03); });
    rings.forEach((r, i) => { r.position.copy(P[i]); r.at(K.seg(p, tm(D[i]), tm(D[i]) + 0.12)); });
  } };
} });

})();
