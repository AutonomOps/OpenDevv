// explainer-3d.jsx: glossy 3D objects for WinCode explainer videos, drawn as SVG polygons by a small software
// renderer (no WebGL). Every frame is a pure function of the clock, follows the theme colours, and exports to MP4
// with the stage (the stage serializes its svg; a WebGL canvas would come out blank).
//   X3D.LIST                                   the 50 objects: { id, name, group }
//   <X3D.Object3D id size x y rx ry rz glow />  one object at a pose (centre x, y in stage px)
//   <X3D.ChapterIntro T a len W />             a chapter start: the object spins in, the title lands, then the object
//                                              eases closer as it fades out. W = { object, n, title, sub, color }
// Guide: docs/how_to_use_3d_objects_in_coding_explainer_videos.md. Review page: 3d_objects_gallery.dc.html.
(function () {
const React = (window.XTHEME && window.XTHEME.React) || window.React;
const XT = window.XTHEME || {};
const TAU = Math.PI * 2;
const C = () => XT.C || {};
const F = () => XT.F || {};
const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const outCubic = (t) => 1 - Math.pow(1 - t, 3);
const inCubic = (t) => t * t * t;
const outBack = (t) => { const s = 1.6; const u = t - 1; return 1 + u * u * ((s + 1) * u + s); };

// ───────────────────────── vectors ─────────────────────────
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
function rotM(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]];
}
const mv = (m, p) => [m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2], m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2], m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2]];
function newell(P) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
  return nrm([x, y, z]);
}

// ───────────────────────── meshes ─────────────────────────
const mesh = (v, f, m, ds) => ({ v, f, m, ds: !!ds });
/** Revolve a profile [[r, y], …] (bottom to top on the outside) around the y axis. o: { closed, caps, sweep, a0 } */
function lathe(prof, n, m, o) {
  o = o || {};
  const sweep = o.sweep || TAU, full = sweep >= TAU - 1e-6, a0 = o.a0 || 0, cols = full ? n : n + 1, rows = prof.length, v = [], f = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = a0 + sweep * j / n; v.push([prof[i][0] * Math.cos(a), prof[i][1], -prof[i][0] * Math.sin(a)]); }
  const id = (i, j) => i * cols + (j % cols);
  const R = o.closed ? rows : rows - 1;
  for (let i = 0; i < R; i++) { const i2 = (i + 1) % rows; for (let j = 0; j < n; j++) f.push([id(i, j), id(i, j + 1), id(i2, j + 1), id(i2, j)]); }
  if (!o.closed && o.caps !== false && full) {
    if (prof[0][0] > 1e-6) { const q = []; for (let j = n - 1; j >= 0; j--) q.push(id(0, j)); f.push(q); }
    if (prof[rows - 1][0] > 1e-6) { const q = []; for (let j = 0; j < n; j++) q.push(id(rows - 1, j)); f.push(q); }
  }
  if (!full) { const s = [], e = []; for (let i = 0; i < rows; i++) { s.push(id(i, 0)); e.push(id(i, n)); } f.push(s, e.reverse()); }
  return mesh(v, f, m, !full);
}
const cyl = (r, h, n, m, r2) => lathe([[r, -h / 2], [r2 == null ? r : r2, h / 2]], n, m);
function sph(r, nu, nv, m, disp) {
  const prof = []; for (let i = 0; i <= nv; i++) { const p = Math.PI * i / nv; prof.push([r * Math.sin(p), -r * Math.cos(p)]); }
  const me = lathe(prof, nu, m);
  if (disp) me.v = me.v.map((p) => scl(p, disp(p)));
  return me;
}
function tor(R, r, nu, nv, m, o) { const prof = []; for (let i = 0; i < nv; i++) { const p = TAU * i / nv; prof.push([R + r * Math.cos(p), r * Math.sin(p)]); } return lathe(prof, nu, m, Object.assign({ closed: true }, o || {})); }
function box(w, h, d, m) {
  const x = w / 2, y = h / 2, z = d / 2;
  return mesh([[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]], m);
}
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/** Extrude a 2D polygon (any winding) along z, depth d, centred on z = 0. */
function extrude(P, d, m) {
  if (area(P) < 0) P = P.slice().reverse();
  const n = P.length, h = d / 2, v = [], f = [];
  P.forEach((p) => v.push([p[0], p[1], h])); P.forEach((p) => v.push([p[0], p[1], -h]));
  f.push(P.map((_, i) => i)); f.push(P.map((_, i) => n + (n - 1 - i)));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, n + i, n + j, j]); }
  return mesh(v, f, m);
}
/** Sweep a circle of radius r along a 3D path; `closed` joins the ends. */
function tube(path, r, n, m, closed) {
  const L = path.length, v = [], f = [];
  for (let k = 0; k < L; k++) {
    const a = path[closed ? (k - 1 + L) % L : Math.max(0, k - 1)], b = path[closed ? (k + 1) % L : Math.min(L - 1, k + 1)];
    const T = nrm(sub(b, a)); let U = Math.abs(T[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1];
    const N = nrm(cross(T, U)), Bv = cross(T, N);
    for (let j = 0; j < n; j++) { const q = TAU * j / n; v.push(addv(path[k], addv(scl(N, r * Math.cos(q)), scl(Bv, r * Math.sin(q))))); }
  }
  const K = closed ? L : L - 1;
  for (let k = 0; k < K; k++) { const k2 = (k + 1) % L; for (let j = 0; j < n; j++) { const j2 = (j + 1) % n; f.push([k * n + j, k * n + j2, k2 * n + j2, k2 * n + j]); } }
  if (!closed) { const s = [], e = []; for (let j = 0; j < n; j++) { s.push(j); e.push((L - 1) * n + j); } f.push(s.reverse(), e); }
  return mesh(v, f, m);
}
/** Scale, then rotate (rx, ry, rz), then translate a mesh or a list of meshes. */
function X(me, o) {
  if (Array.isArray(me)) return me.map((x) => X(x, o));
  const s = o.s || [1, 1, 1], R = o.r ? rotM(o.r[0], o.r[1], o.r[2]) : null, t = o.t || [0, 0, 0];
  return mesh(me.v.map((p) => { let q = [p[0] * s[0], p[1] * s[1], p[2] * s[2]]; if (R) q = mv(R, q); return addv(q, t); }), me.f, me.m, me.ds);
}
/** A cylinder (or cone, with r2) from point a to point b. */
function rod(a, b, r, m, n, r2) {
  const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]), u = scl(d, 1 / L);
  let me = cyl(r, L, n || 10, m, r2);
  const k = cross([0, 1, 0], u), s = Math.hypot(k[0], k[1], k[2]), c = u[1];
  let R;
  if (s < 1e-6) R = c > 0 ? null : rotM(Math.PI, 0, 0);
  else { const kx = k[0] / s, ky = k[1] / s, kz = k[2] / s, t = 1 - c; R = [[c + kx * kx * t, kx * ky * t - kz * s, kx * kz * t + ky * s], [ky * kx * t + kz * s, c + ky * ky * t, ky * kz * t - kx * s], [kz * kx * t - ky * s, kz * ky * t + kx * s, c + kz * kz * t]]; }
  const mid = scl(addv(a, b), 0.5);
  return mesh(me.v.map((p) => addv(R ? mv(R, p) : p, mid)), me.f, m, me.ds);
}
const arc2 = (cx, cy, r, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
const arc3 = (cx, cy, r, a0, a1, n) => arc2(cx, cy, r, a0, a1, n).map((p) => [p[0], p[1], 0]);
const starPts = (n, r1, r2) => { const o = []; for (let i = 0; i < 2 * n; i++) { const a = Math.PI / 2 + Math.PI * i / n, r = i % 2 ? r2 : r1; o.push([r * Math.cos(a), r * Math.sin(a)]); } return o; };
const scalePts = (P, s) => P.map((p) => [p[0] * s, p[1] * s]);
/** Round the corners of a convex polygon with quadratic arcs of size r (k points per corner). */
function roundPoly(P, r, k) {
  const out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const p = P[i], a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    const da = nrm([a[0] - p[0], a[1] - p[1], 0]), db = nrm([b[0] - p[0], b[1] - p[1], 0]);
    const s = [p[0] + da[0] * r, p[1] + da[1] * r], e = [p[0] + db[0] * r, p[1] + db[1] * r];
    for (let j = 0; j <= k; j++) { const t = j / k, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  }
  return out;
}
const rrect = (w, h, r) => roundPoly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r, 4);
const gearPts = (n, r1, r2) => { const o = []; for (let i = 0; i < n; i++) { const a = TAU * i / n, w = TAU / n; [[r1, 0], [r2, 0.15], [r2, 0.45], [r1, 0.6]].forEach(([r, f]) => o.push([r * Math.cos(a + w * f), r * Math.sin(a + w * f)])); } return o; };
const UP = [Math.PI / 2, 0, 0];

// ───────────────────────── the 50 objects ─────────────────────────
const B = {
  bulb: () => [lathe([[0.3, -0.32], [0.36, -0.18], [0.52, 0.02], [0.66, 0.24], [0.7, 0.46], [0.64, 0.7], [0.48, 0.88], [0.26, 0.98], [0, 1.02]], 28, 'yellow'),
    lathe([[0.3, -0.33], [0.32, -0.4], [0.28, -0.46], [0.32, -0.52], [0.28, -0.58], [0.32, -0.64], [0.26, -0.72], [0.14, -0.8], [0, -0.82]], 24, 'silver')],
  scroll: () => [box(1.5, 1.0, 0.04, 'card'), X(cyl(0.11, 1.72, 18, 'red'), { r: [0, 0, Math.PI / 2], t: [0, 0.55, 0] }), X(cyl(0.11, 1.72, 18, 'red'), { r: [0, 0, Math.PI / 2], t: [0, -0.55, 0] }),
    ...[0.28, 0.1, -0.08, -0.26].map((y, i) => X(box(i === 3 ? 0.66 : 1.1, 0.06, 0.02, 'ink'), { t: [i === 3 ? -0.22 : 0, y, 0.03] }))],
  magnifier: () => [X(tor(0.48, 0.08, 32, 12, 'ink'), { r: UP, t: [-0.15, 0.15, 0] }), X(cyl(0.44, 0.03, 32, 'glass'), { r: UP, t: [-0.15, 0.15, 0] }), rod([0.2, -0.2, 0], [0.76, -0.76, 0], 0.09, 'red', 14)],
  hammer: () => [X(box(0.95, 0.32, 0.34, 'silver'), { t: [0, 0.62, 0] }), X(cyl(0.085, 1.3, 14, 'wood'), { t: [0, -0.1, 0] }), X(cyl(0.1, 0.24, 14, 'ink'), { t: [0, -0.68, 0] })],
  key: () => [X(tor(0.3, 0.09, 28, 10, 'gold'), { r: UP, t: [-0.62, 0, 0] }), X(box(1.05, 0.14, 0.1, 'gold'), { t: [0.18, 0, 0] }), X(box(0.1, 0.26, 0.1, 'gold'), { t: [0.56, -0.18, 0] }), X(box(0.1, 0.18, 0.1, 'gold'), { t: [0.36, -0.14, 0] })],
  gears: () => [extrude(gearPts(12, 0.5, 0.64), 0.2, 'blue'), X(cyl(0.16, 0.3, 16, 'ink'), { r: UP }),
    X(extrude(gearPts(9, 0.32, 0.45), 0.2, 'yellow'), { r: [0, 0, 0.2], t: [0.8, -0.55, 0] }), X(cyl(0.11, 0.3, 14, 'ink'), { r: UP, t: [0.8, -0.55, 0] })],
  code: () => [extrude([[-0.95, 0], [-0.45, 0.5], [-0.3, 0.36], [-0.66, 0], [-0.3, -0.36], [-0.45, -0.5]], 0.24, 'red'),
    extrude([[0.08, 0.62], [0.24, 0.62], [-0.08, -0.62], [-0.24, -0.62]], 0.24, 'ink'),
    extrude([[0.95, 0], [0.45, -0.5], [0.3, -0.36], [0.66, 0], [0.3, 0.36], [0.45, 0.5]], 0.24, 'blue')],
  trophy: () => [lathe([[0.1, -0.02], [0.2, 0.06], [0.42, 0.3], [0.5, 0.6], [0.52, 0.9], [0.46, 0.9], [0.44, 0.62], [0.36, 0.34], [0, 0.22]], 28, 'gold', { caps: false }),
    X(cyl(0.09, 0.4, 14, 'gold'), { t: [0, -0.2, 0] }), X(cyl(0.34, 0.14, 24, 'ink'), { t: [0, -0.46, 0] }), X(cyl(0.42, 0.12, 24, 'ink'), { t: [0, -0.58, 0] }),
    X(tor(0.2, 0.045, 16, 8, 'gold', { sweep: Math.PI, a0: -Math.PI / 2 }), { r: UP, t: [0.48, 0.58, 0] }), X(tor(0.2, 0.045, 16, 8, 'gold', { sweep: Math.PI, a0: Math.PI / 2 }), { r: UP, t: [-0.48, 0.58, 0] })],
  bomb: () => [sph(0.62, 26, 18, 'ink'), X(cyl(0.17, 0.18, 16, 'silver'), { t: [0, 0.66, 0] }), tube([[0, 0.72, 0], [0.08, 0.9, 0], [0.22, 1.0, 0], [0.38, 1.02, 0]], 0.04, 8, 'wood'), X(extrude(starPts(5, 0.17, 0.07), 0.05, 'flame'), { t: [0.42, 1.04, 0] })],
  controller: () => [extrude([[-0.55, 0.32], [0.55, 0.32], [0.78, 0.25], [0.92, 0.05], [0.95, -0.2], [0.88, -0.45], [0.7, -0.55], [0.52, -0.45], [0.38, -0.2], [-0.38, -0.2], [-0.52, -0.45], [-0.7, -0.55], [-0.88, -0.45], [-0.95, -0.2], [-0.92, 0.05], [-0.78, 0.25]], 0.3, 'ink'),
    X(box(0.3, 0.09, 0.06, 'card'), { t: [-0.52, 0.03, 0.17] }), X(box(0.09, 0.3, 0.06, 'card'), { t: [-0.52, 0.03, 0.17] }),
    ...[[0.5, 0.15, 'yellow'], [0.62, 0.03, 'red'], [0.5, -0.09, 'blue'], [0.38, 0.03, 'card']].map(([x, y, m]) => X(cyl(0.065, 0.08, 14, m), { r: UP, t: [x, y, 0.17] }))],
  dumbbell: () => [X(cyl(0.06, 1.5, 12, 'silver'), { r: [0, 0, Math.PI / 2] }), ...[-0.5, -0.64, 0.5, 0.64].map((x) => X(cyl(Math.abs(x) > 0.6 ? 0.26 : 0.34, 0.12, 24, 'ink'), { r: [0, 0, Math.PI / 2], t: [x, 0, 0] }))],
  bolt: () => [extrude([[0.18, 1], [-0.5, -0.08], [-0.05, -0.08], [-0.22, -1], [0.5, 0.14], [0.05, 0.14]], 0.22, 'yellow')],
  brain: () => { const lobe = (sx) => X(sph(0.5, 26, 18, 'pink', (p) => 1 + 0.06 * Math.sin(p[0] * 23 + p[2] * 5) * Math.sin(p[1] * 19 + p[2] * 9)), { s: [0.88, 0.78, 1.15], t: [sx * 0.24, 0.05, 0] });
    return [lobe(-1), lobe(1), X(sph(0.22, 16, 10, 'pink'), { s: [1.3, 0.8, 1], t: [0, -0.32, -0.42] }), rod([0, -0.3, -0.2], [0, -0.7, -0.25], 0.09, 'pink', 10)]; },
  mic: () => [X(sph(0.36, 22, 14, 'silver', (p) => 1 + 0.025 * Math.sin(p[1] * 60)), { t: [0, 0.52, 0] }), X(tor(0.34, 0.05, 24, 8, 'ink'), { t: [0, 0.3, 0] }), lathe([[0.16, -0.85], [0.2, -0.2], [0.27, 0.3]], 20, 'ink'), X(cyl(0.05, 0.06, 10, 'red'), { r: UP, t: [0, 0, 0.22] })],
  hourglass: () => [X(cyl(0.52, 0.1, 24, 'wood'), { t: [0, 0.82, 0] }), X(cyl(0.52, 0.1, 24, 'wood'), { t: [0, -0.82, 0] }),
    ...[0, 1, 2].map((k) => { const a = k * TAU / 3 + 0.5; return rod([0.45 * Math.cos(a), -0.8, 0.45 * Math.sin(a)], [0.45 * Math.cos(a), 0.8, 0.45 * Math.sin(a)], 0.035, 'wood', 8); }),
    lathe([[0.33, -0.76], [0, -0.4]], 20, 'yellow'), lathe([[0.03, 0.08], [0.3, 0.48]], 20, 'yellow'),
    lathe([[0.42, -0.76], [0.4, -0.45], [0.1, -0.04], [0.1, 0.04], [0.4, 0.45], [0.42, 0.76]], 24, 'glass', { caps: false })],
  blocks: () => ['blue', 'card', 'red', 'card', 'yellow'].map((m, i) => X(box(0.34, 0.34, 0.34, m), { t: [(i - 2) * 0.42, 0, 0] })),
  notebook: () => [X(box(1.0, 1.3, 0.05, 'blue'), { t: [0, 0, -0.07] }), box(0.94, 1.24, 0.1, 'card'), X(box(1.0, 1.3, 0.04, 'blue'), { t: [0, 0, 0.07] }), X(box(0.5, 0.14, 0.02, 'card'), { t: [0.06, 0.32, 0.1] }),
    ...[-0.51, -0.34, -0.17, 0, 0.17, 0.34, 0.51].map((y) => X(tor(0.075, 0.018, 14, 6, 'silver'), { t: [-0.5, y, 0] }))],
  lockers: () => { const o = []; for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { const x = (c - 1) * 0.46, y = (0.5 - r) * 0.66; o.push(X(box(0.42, 0.62, 0.36, c === 1 && r === 0 ? 'yellow' : 'blue'), { t: [x, y, 0] }), X(box(0.06, 0.14, 0.04, 'silver'), { t: [x + 0.13, y, 0.19] }), X(box(0.24, 0.025, 0.01, 'ink'), { t: [x, y + 0.2, 0.185] })); } return o; },
  plates: () => ['red', 'card', 'blue', 'yellow'].map((m, i) => X(cyl(0.55, 0.13, 30, m), { t: [i % 2 ? 0.03 : -0.02, -0.3 + i * 0.16, 0] })),
  queue: () => [...['red', 'blue', 'yellow', 'card'].map((m, i) => X(sph(0.2, 16, 10, m), { t: [-0.54 + i * 0.36, 0, 0] })), X(cyl(0.3, 1.7, 26, 'glass'), { r: [0, 0, Math.PI / 2] }),
    X(tor(0.3, 0.04, 26, 8, 'silver'), { r: [0, 0, Math.PI / 2], t: [-0.86, 0, 0] }), X(tor(0.3, 0.04, 26, 8, 'silver'), { r: [0, 0, Math.PI / 2], t: [0.86, 0, 0] })],
  tree: () => { const N = [[0, 0.7, 0], [-0.48, 0.15, 0], [0.48, 0.15, 0], [-0.74, -0.45, 0], [-0.24, -0.45, 0], [0.24, -0.45, 0], [0.74, -0.45, 0]], E = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]];
    return E.map(([a, b]) => rod(N[a], N[b], 0.035, 'ink', 8)).concat(N.map((p, i) => X(sph(i === 0 ? 0.18 : 0.15, 18, 12, i === 0 ? 'red' : i < 3 ? 'blue' : 'yellow'), { t: p }))); },
  graph: () => { const N = [[-0.6, 0.4, 0.2], [0.1, 0.7, -0.2], [0.65, 0.25, 0.15], [0.4, -0.45, -0.25], [-0.3, -0.55, 0.25], [-0.05, 0, 0.45]], E = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [5, 0], [5, 2], [5, 3], [1, 5]];
    return E.map(([a, b]) => rod(N[a], N[b], 0.03, 'ink', 8)).concat(N.map((p, i) => X(sph(0.15, 18, 12, ['red', 'blue', 'yellow'][i % 3]), { t: p }))); },
  chain: () => { const ring = []; for (let i = 0; i < 28; i++) { const t = TAU * i / 28; ring.push([0.32 * Math.cos(t), 0.18 * Math.sin(t), 0]); }
    return [0, 1, 2, 3].map((k) => X(tube(ring, 0.06, 10, k % 2 ? 'gold' : 'silver', true), { r: [k % 2 ? Math.PI / 2 : 0, 0, 0], t: [(k - 1.5) * 0.46, 0, 0] })); },
  grid: () => { const o = [], H = [[1, 2, 1, 3], [2, 3, 2, 1], [1, 2, 4, 2], [3, 1, 2, 3]]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const h = 0.12 + H[i][j] * 0.12; o.push(X(box(0.3, h, 0.3, H[i][j] >= 4 ? 'red' : H[i][j] === 3 ? 'yellow' : 'blue'), { t: [(j - 1.5) * 0.36, h / 2 - 0.3, (i - 1.5) * 0.36] })); } return o; },
  heap: () => { const o = []; [[3, 'blue'], [2, 'yellow'], [1, 'red']].forEach(([n, m], L) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) o.push(X(box(0.32, 0.32, 0.32, m), { t: [(i - (n - 1) / 2) * 0.34, -0.4 + L * 0.34, (j - (n - 1) / 2) * 0.34] })); }); return o; },
  question: () => [tube(arc3(0, 0.32, 0.36, Math.PI * 1.05, -Math.PI * 0.5, 18).concat([[0, -0.22, 0]]), 0.12, 12, 'red'), X(sph(0.14, 16, 10, 'red'), { t: [0, -0.6, 0] })],
  exclaim: () => [extrude([[-0.15, 0.95], [0.15, 0.95], [0.09, -0.25], [-0.09, -0.25]], 0.26, 'red'), X(sph(0.14, 16, 10, 'red'), { t: [0, -0.56, 0] })],
  target: () => [...[[0.78, 'red'], [0.6, 'card'], [0.42, 'red'], [0.22, 'card']].map(([r, m], i) => X(cyl(r, 0.12, 36, m), { r: UP, t: [0, 0, i * 0.03] })),
    rod([0.95, 0.95, 0.9], [0.12, 0.12, 0.22], 0.035, 'ink', 8), rod([0.12, 0.12, 0.22], [0.02, 0.02, 0.13], 0.07, 'silver', 10, 0),
    X(extrude([[0, 0], [0.22, 0.05], [0.12, 0.14]], 0.02, 'yellow'), { t: [0.86, 0.86, 0.82] }), X(extrude([[0, 0], [0.05, 0.22], [0.14, 0.12]], 0.02, 'yellow'), { t: [0.86, 0.86, 0.82] })],
  rocket: () => [lathe([[0.2, -0.62], [0.3, -0.35], [0.33, 0.05], [0.3, 0.36], [0.24, 0.5]], 26, 'card'), lathe([[0.24, 0.5], [0.16, 0.7], [0, 0.88]], 26, 'red', { caps: false }),
    ...[0, 1, 2].map((k) => X(extrude([[0.24, -0.2], [0.55, -0.5], [0.55, -0.7], [0.24, -0.52]], 0.05, 'red'), { r: [0, k * TAU / 3 + 0.5, 0] })),
    X(tor(0.11, 0.035, 18, 8, 'silver'), { r: UP, t: [0, 0.15, 0.31] }), X(cyl(0.1, 0.02, 18, 'glass'), { r: UP, t: [0, 0.15, 0.315] }), lathe([[0.17, -0.62], [0.2, -0.75], [0, -1.08]], 18, 'flame')],
  stopwatch: () => [X(cyl(0.62, 0.24, 36, 'silver'), { r: UP }), X(cyl(0.54, 0.03, 36, 'card'), { r: UP, t: [0, 0, 0.125] }),
    ...Array.from({ length: 12 }, (_, i) => { const a = TAU * i / 12; return X(box(0.03, i % 3 ? 0.06 : 0.1, 0.01, 'ink'), { r: [0, 0, -a], t: [0.45 * Math.sin(a), 0.45 * Math.cos(a), 0.145] }); }),
    X(box(0.04, 0.4, 0.015, 'red'), { r: [0, 0, -0.6], t: [0.2 * Math.sin(0.6), 0.2 * Math.cos(0.6), 0.15] }), X(box(0.04, 0.28, 0.015, 'ink'), { r: [0, 0, 0.9], t: [-0.14 * Math.sin(0.9), 0.14 * Math.cos(0.9), 0.15] }),
    X(cyl(0.05, 0.03, 12, 'ink'), { r: UP, t: [0, 0, 0.16] }), X(cyl(0.08, 0.2, 14, 'silver'), { t: [0, 0.72, 0] }), X(cyl(0.13, 0.06, 16, 'red'), { t: [0, 0.84, 0] })],
  mountain: () => [X(cyl(0.62, 1.2, 9, 'blue', 0), { t: [0, 0, 0] }), X(cyl(0.23, 0.42, 9, 'white', 0), { t: [0, 0.39, 0.0] }), X(cyl(0.45, 0.8, 8, 'ink', 0), { t: [-0.55, -0.2, -0.15] }), X(cyl(0.48, 0.9, 8, 'blue', 0), { t: [0.55, -0.15, -0.1] }), X(cyl(0.17, 0.3, 8, 'white', 0), { t: [0.55, 0.15, -0.1] })],
  scales: () => [X(cyl(0.38, 0.1, 24, 'ink'), { t: [0, -0.8, 0] }), X(cyl(0.05, 1.3, 12, 'gold'), { t: [0, -0.1, 0] }), X(box(1.5, 0.06, 0.06, 'gold'), { r: [0, 0, 0.08], t: [0, 0.55, 0] }), X(sph(0.07, 12, 8, 'gold'), { t: [0, 0.6, 0] }),
    X(lathe([[0, -0.04], [0.3, 0], [0.34, 0.08]], 24, 'gold', { caps: false }), { t: [-0.72, -0.08, 0] }), X(lathe([[0, -0.04], [0.3, 0], [0.34, 0.08]], 24, 'gold', { caps: false }), { t: [0.72, 0.04, 0] }),
    rod([-0.74, 0.49, 0], [-0.72, 0.0, 0], 0.012, 'ink', 6), rod([0.74, 0.61, 0], [0.72, 0.12, 0], 0.012, 'ink', 6)],
  shield: () => { const P = [[0, -0.95], [0.62, -0.5], [0.74, 0.25], [0.72, 0.62], [0, 0.85], [-0.72, 0.62], [-0.74, 0.25], [-0.62, -0.5]];
    return [extrude(P, 0.2, 'blue'), X(extrude(scalePts(P, 0.8), 0.04, 'card'), { t: [0, 0, 0.11] }), X(extrude([[-0.38, 0.0], [-0.24, 0.14], [-0.06, -0.04], [0.32, 0.36], [0.46, 0.22], [-0.06, -0.3]], 0.05, 'blue'), { t: [0, 0, 0.15] })]; },
  lock: () => [tube([[-0.3, -0.1, 0], [-0.3, 0.32, 0]].concat(arc3(0, 0.32, 0.3, Math.PI, 0, 14).slice(1, -1)).concat([[0.3, 0.32, 0], [0.3, -0.1, 0]]), 0.085, 10, 'silver'),
    X(extrude(rrect(1.0, 0.82, 0.14), 0.42, 'gold'), { t: [0, -0.32, 0] }), X(cyl(0.08, 0.04, 14, 'dark'), { r: UP, t: [0, -0.24, 0.22] }), X(box(0.07, 0.18, 0.03, 'dark'), { t: [0, -0.38, 0.22] })],
  gem: () => [lathe([[0, -0.78], [0.68, 0.05], [0.48, 0.36], [0, 0.38]], 8, 'gem')],
  magnet: () => [tube([[-0.42, -0.55, 0], [-0.42, 0.1, 0]].concat(arc3(0, 0.1, 0.42, Math.PI, 0, 14).slice(1, -1)).concat([[0.42, 0.1, 0], [0.42, -0.55, 0]]), 0.17, 16, 'red'),
    rod([-0.42, -0.55, 0], [-0.42, -0.82, 0], 0.17, 'silver', 16), rod([0.42, -0.55, 0], [0.42, -0.82, 0], 0.17, 'silver', 16)],
  compass: () => [X(cyl(0.7, 0.16, 36, 'gold'), { r: UP }), X(cyl(0.6, 0.02, 36, 'card'), { r: UP, t: [0, 0, 0.085] }),
    X(extrude([[0, 0.55], [0.09, 0], [-0.09, 0]], 0.04, 'red'), { r: [0, 0, -0.4], t: [0, 0, 0.11] }), X(extrude([[0, -0.55], [-0.09, 0], [0.09, 0]], 0.04, 'blue'), { r: [0, 0, -0.4], t: [0, 0, 0.11] }),
    X(cyl(0.06, 0.06, 12, 'ink'), { r: UP, t: [0, 0, 0.13] }), X(tor(0.1, 0.03, 14, 6, 'gold'), { r: UP, t: [0, 0.8, 0] })],
  pin: () => [lathe([[0, -0.95], [0.16, -0.5], [0.42, -0.02], [0.5, 0.32], [0.42, 0.62], [0.22, 0.8], [0, 0.86]], 26, 'red'), X(cyl(0.18, 0.06, 20, 'card'), { r: UP, t: [0, 0.34, 0.47] })],
  infinity: () => { const P = []; for (let i = 0; i < 64; i++) { const t = TAU * i / 64, s = Math.sin(t), c = Math.cos(t), d = 1 + s * s; P.push([0.85 * c / d, 0.85 * s * c / d, 0.16 * s]); } return [tube(P, 0.11, 12, 'blue', true)]; },
  dna: () => { const o = [], A = [], Bq = []; for (let k = 0; k < 11; k++) { const a = k * 0.62, y = -0.9 + k * 0.18, p = [0.34 * Math.cos(a), y, 0.34 * Math.sin(a)], q = [-p[0], y, -p[2]]; A.push(p); Bq.push(q); o.push(rod(p, q, 0.025, 'card', 6), X(sph(0.08, 12, 8, 'red'), { t: p }), X(sph(0.08, 12, 8, 'blue'), { t: q })); }
    return o.concat([tube(A, 0.03, 6, 'red'), tube(Bq, 0.03, 6, 'blue')]); },
  atom: () => { const o = [sph(0.2, 18, 12, 'red')]; [0, 1, 2].forEach((k) => { const r = [Math.PI / 2, 0, k * Math.PI / 3]; o.push(X(tor(0.72, 0.025, 40, 6, 'ink'), { r })); const a = k * 2.1 + 0.4; o.push(X(X(sph(0.07, 12, 8, 'yellow'), { t: [0.72 * Math.cos(a), 0, -0.72 * Math.sin(a)] }), { r })); }); return o; },
  ladder: () => [X(box(0.08, 1.7, 0.08, 'wood'), { t: [-0.34, 0, 0] }), X(box(0.08, 1.7, 0.08, 'wood'), { t: [0.34, 0, 0] }), ...[-0.6, -0.3, 0, 0.3, 0.6].map((y) => X(cyl(0.035, 0.64, 10, 'yellow'), { r: [0, 0, Math.PI / 2], t: [0, y, 0] }))],
  puzzle: () => { const D = 0.6, P = [[-0.45, -0.45], [-0.1, -0.45]].concat(arc2(0, -0.6, 0.17, Math.PI * 0.69, Math.PI * 2.31, 14)).concat([[0.1, -0.45], [0.45, -0.45], [0.45, -0.1]]).concat(arc2(0.6, 0, 0.17, Math.PI * 1.19, Math.PI * 2.81, 14)).concat([[0.45, 0.1], [0.45, 0.45], [0.1, 0.45]]).concat(arc2(0, 0.32, 0.16, Math.PI * 0.29, -Math.PI * 1.29, 14)).concat([[-0.1, 0.45], [-0.45, 0.45], [-0.45, 0.1]]).concat(arc2(-0.32, 0, 0.16, Math.PI * 0.79, -Math.PI * 0.79, 14)).concat([[-0.45, -0.1]]);
    return [extrude(P.map((p) => [p[0] * D / 0.6, p[1] * D / 0.6]), 0.2, 'yellow')]; },
  dice: () => { const o = [box(1, 1, 1, 'card')]; const pip = (t, s) => o.push(X(sph(0.09, 12, 8, 'ink'), { s, t }));
    [[-0.25, 0.25], [0.25, 0.25], [0, 0], [-0.25, -0.25], [0.25, -0.25]].forEach(([x, y]) => pip([x, y, 0.5], [1, 1, 0.35]));
    [[-0.25, -0.25], [0, 0], [0.25, 0.25]].forEach(([x, z]) => pip([x, 0.5, z], [1, 0.35, 1])); [[-0.25, 0.25], [0.25, -0.25]].forEach(([z, y]) => pip([0.5, y, z], [0.35, 1, 1])); return o; },
  warning: () => [extrude(roundPoly([[0, 0.92], [-0.95, -0.72], [0.95, -0.72]], 0.16, 5), 0.18, 'yellow'), X(extrude([[-0.11, 0.42], [0.11, 0.42], [0.07, -0.2], [-0.07, -0.2]], 0.08, 'ink'), { t: [0, -0.06, 0.1] }), X(sph(0.11, 14, 10, 'ink'), { s: [1, 1, 0.5], t: [0, -0.46, 0.11] })],
  check: () => [extrude([[-0.85, 0.05], [-0.6, 0.3], [-0.25, -0.05], [0.6, 0.8], [0.85, 0.55], [-0.25, -0.55]], 0.26, 'blue')],
  cross: () => { const w = 0.15, L = 0.85, P = [[-w, L], [w, L], [w, w], [L, w], [L, -w], [w, -w], [w, -L], [-w, -L], [-w, -w], [-L, -w], [-L, w], [-w, w]].map(([x, y]) => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2]); return [extrude(P, 0.26, 'red')]; },
  crown: () => { const o = [lathe([[0.5, -0.3], [0.62, -0.3], [0.64, 0.0], [0.52, 0.0]], 30, 'gold', { closed: true })];
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + Math.PI / 2; o.push(X(cyl(0.13, 0.5, 10, 'gold', 0.02), { t: [0.57 * Math.cos(a), 0.24, -0.57 * Math.sin(a)] }), X(sph(0.06, 10, 6, 'gold'), { t: [0.57 * Math.cos(a), 0.5, -0.57 * Math.sin(a)] })); }
    [[-0.5, 'red'], [0, 'blue'], [0.5, 'red']].forEach(([da, m]) => { const a = -Math.PI / 2 + da; o.push(X(sph(0.07, 12, 8, m), { t: [0.65 * Math.cos(a), -0.15, -0.65 * Math.sin(a)] })); }); return o; },
  calendar: () => [box(1.0, 1.0, 0.16, 'card'), X(box(1.0, 0.26, 0.18, 'red'), { t: [0, 0.5, 0] }), ...[-0.28, 0.28].map((x) => X(tor(0.08, 0.025, 12, 6, 'silver'), { r: [0, 0, Math.PI / 2], t: [x, 0.66, 0] })),
    ...Array.from({ length: 9 }, (_, i) => X(box(0.2, 0.14, 0.02, i === 4 ? 'red' : 'ink'), { t: [((i % 3) - 1) * 0.28, 0.14 - Math.floor(i / 3) * 0.22, 0.09] }))],
  cards: () => ['blue', 'red', 'yellow'].map((m, i) => X(X(X(box(0.66, 0.95, 0.03, m), { t: [0, 0.475, (i - 1) * 0.04] }), { r: [0, 0, (1 - i) * 0.32] }), { t: [0, -0.45, 0] })),
};

/** The catalogue (the guide explains when to use each). Flat objects face the viewer and sway instead of spinning. */
const LIST = [
  ['bulb', 'Light bulb', 'section'], ['scroll', 'Scroll', 'section'], ['magnifier', 'Magnifier', 'section'], ['hammer', 'Hammer', 'section'], ['key', 'Key', 'section'],
  ['gears', 'Gears', 'section'], ['code', 'Code brackets', 'section'], ['trophy', 'Trophy', 'section'], ['bomb', 'Bomb', 'section'], ['controller', 'Game controller', 'section'],
  ['dumbbell', 'Dumbbell', 'section'], ['bolt', 'Lightning bolt', 'section'], ['brain', 'Brain', 'section'], ['mic', 'Microphone', 'section'], ['hourglass', 'Hourglass', 'section'],
  ['blocks', 'Array blocks', 'structure'], ['notebook', 'Notebook', 'structure'], ['lockers', 'Lockers', 'structure'], ['plates', 'Plate stack', 'structure'], ['queue', 'Queue tube', 'structure'],
  ['tree', 'Binary tree', 'structure'], ['graph', 'Graph', 'structure'], ['chain', 'Chain', 'structure'], ['grid', 'Grid', 'structure'], ['heap', 'Heap pyramid', 'structure'],
  ['question', 'Question mark', 'idea'], ['exclaim', 'Exclamation', 'idea'], ['target', 'Target', 'idea'], ['rocket', 'Rocket', 'idea'], ['stopwatch', 'Stopwatch', 'idea'],
  ['mountain', 'Mountains', 'idea'], ['scales', 'Scales', 'idea'], ['shield', 'Shield', 'idea'], ['lock', 'Padlock', 'idea'], ['gem', 'Gem', 'idea'],
  ['magnet', 'Magnet', 'idea'], ['compass', 'Compass', 'idea'], ['pin', 'Map pin', 'idea'], ['infinity', 'Infinity loop', 'idea'], ['dna', 'DNA helix', 'idea'],
  ['atom', 'Atom', 'idea'], ['ladder', 'Ladder', 'idea'], ['puzzle', 'Puzzle piece', 'idea'], ['dice', 'Dice', 'idea'], ['warning', 'Warning sign', 'idea'],
  ['check', 'Check mark', 'idea'], ['cross', 'Cross', 'idea'], ['crown', 'Crown', 'idea'], ['calendar', 'Calendar', 'idea'], ['cards', 'Card fan', 'idea'],
].map(([id, name, group]) => ({ id, name, group }));
const FLAT = new Set(['scroll', 'magnifier', 'key', 'gears', 'code', 'controller', 'bolt', 'question', 'exclaim', 'target', 'stopwatch', 'shield', 'lock', 'compass', 'puzzle', 'warning', 'check', 'cross', 'calendar', 'cards', 'notebook', 'lockers', 'tree', 'magnet']);

const MODELS = {};
/** Builds an object once, centred on its bounding box and scaled to a unit radius. */
function model(id) {
  if (MODELS[id]) return MODELS[id];
  if (!B[id]) return null;
  const parts = [].concat(B[id]());
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  parts.forEach((p) => p.v.forEach((v) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]); } }));
  const c = scl(addv(lo, hi), 0.5); let r = 0;
  parts.forEach((p) => p.v.forEach((v) => { r = Math.max(r, Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2])); }));
  return (MODELS[id] = parts.map((p) => mesh(p.v.map((v) => scl(sub(v, c), 1 / r)), p.f, p.m, p.ds)));
}

// ───────────────────────── materials + shading ─────────────────────────
const RGB = {};
function rgb(s, fb) {
  const key = String(s || fb);
  if (RGB[key]) return RGB[key];
  const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
  let out = null;
  try {
    if (/^#[0-9a-f]{3,8}$/i.test(key)) out = hex(key);
    else { const m = /rgba?\(([^)]+)\)/.exec(key); if (m) out = m[1].split(/[ ,/]+/).slice(0, 3).map(Number); }
    if (!out) { const cx = document.createElement('canvas').getContext('2d'); cx.fillStyle = '#000'; cx.fillStyle = key; const v = cx.fillStyle; if (v[0] === '#') out = hex(v); else { const m = /rgba?\(([^)]+)\)/.exec(v); if (m) out = m[1].split(/[ ,/]+/).slice(0, 3).map(Number); } }
  } catch (e) { out = null; }
  if (!out || out.some((x) => !(x >= 0))) out = hex(fb);
  return (RGB[key] = out);
}
function mat(k) {
  const c = C();
  switch (k) {
    case 'red': return { c: rgb(c.red, '#D93A2B'), s: 0.55, g: 34 };
    case 'blue': return { c: rgb(c.blue, '#1F4FA3'), s: 0.6, g: 38 };
    case 'yellow': return { c: rgb(c.yellow, '#F2B705'), s: 0.55, g: 34 };
    case 'ink': return { c: rgb(c.ink, '#161412'), s: 0.7, g: 46 };
    case 'card': return { c: rgb(c.card, '#FBF7EF'), s: 0.4, g: 30 };
    case 'gold': return { c: [226, 172, 46], s: 0.95, g: 62, metal: 1 };
    case 'silver': return { c: [190, 198, 210], s: 1, g: 72, metal: 1 };
    case 'glass': return { c: [196, 222, 255], s: 1, g: 90, a: 0.38 };
    case 'gem': return { c: rgb(c.blue, '#1F4FA3'), s: 1.2, g: 90 };
    case 'wood': return { c: [168, 108, 62], s: 0.25, g: 18 };
    case 'white': return { c: [246, 244, 238], s: 0.5, g: 30 };
    case 'pink': return { c: [236, 142, 156], s: 0.45, g: 26 };
    case 'dark': return { c: [34, 34, 40], s: 0.5, g: 40 };
    case 'flame': return { c: [255, 160, 40], s: 0.2, g: 10, e: 0.7 };
    default: return { c: [200, 200, 200], s: 0.5, g: 30 };
  }
}
const L1 = nrm([-0.55, 0.75, 0.9]), L2 = nrm([0.8, 0.15, 0.45]), H1 = nrm([L1[0], L1[1], L1[2] + 1]);
function shade(M, n) {
  const d1 = Math.max(0, dot(n, L1)), d2 = Math.max(0, dot(n, L2));
  const sp = Math.pow(Math.max(0, dot(n, H1)), M.g) * M.s;
  const rim = Math.pow(1 - Math.max(0, n[2]), 3) * 0.4;
  const k = 0.3 + 0.78 * d1 + 0.22 * d2 + (M.e || 0);
  const o = M.c.map((ch, i) => Math.round(Math.min(255, ch * k + (M.metal ? ch * sp * 0.9 + 255 * sp * 0.45 : 255 * sp) + rim * (i === 2 ? 235 : 185))));
  return `rgb(${o[0]},${o[1]},${o[2]})`;
}
/** Projects an object at a pose into SVG polygons sorted back to front. */
function draw(md, rx, ry, rz, size) {
  const R = rotM(rx, ry, rz), half = size * 0.43, fz = 4.2, out = [];
  md.forEach((part) => {
    const M = mat(part.m), P = part.v.map((p) => mv(R, p)), S = P.map((p) => { const k = fz / (fz - p[2]); return (p[0] * half * k).toFixed(1) + ',' + (-p[1] * half * k).toFixed(1); });
    part.f.forEach((face) => {
      const pts = face.map((i) => P[i]);
      let n = newell(pts); let cx = 0, cy = 0, cz = 0;
      pts.forEach((p) => { cx += p[0]; cy += p[1]; cz += p[2]; }); cx /= pts.length; cy /= pts.length; cz /= pts.length;
      if (dot(n, [-cx, -cy, fz - cz]) <= 0) { if (!part.ds) return; n = scl(n, -1); }
      out.push({ z: cz, d: face.map((i) => S[i]).join(' '), fill: shade(M, n), a: M.a || 1 });
    });
  });
  out.sort((a, b) => a.z - b.z);
  return out;
}

/** One glossy object. `x`, `y` are its centre in stage px; `glow` is a CSS colour for the halo behind it. */
function Object3D({ id, obj, size = 300, x = 0, y = 0, rx = -0.28, ry = 0.55, rz = 0, opacity = 1, glow, shadow = true, t, svg }) {
  const md = model(obj || id);
  if (opacity <= 0.002 || size < 4) return null;
  // The glossy WebGL object (explainer-gl*.js) replaces the SVG one when it is loaded; `t` is seconds since it appeared.
  const G = window.X3G, gid = obj || id;
  if (!svg && t != null && G && G.K && G.Object && G.defs[gid]) {
    // The glossy object keeps its own hero angle and idle sway (set in its def); it only swings into that angle while
    // it pops in, so the turn never competes with the emotion or shows the back of a sign.
    const d = G.defs[gid], tt = Math.max(0, t), pp = Math.min(1, tt / (d.dur || 2.4)), swing = -0.5 * (1 - outCubic(c01(tt / 0.9)));
    return <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity, pointerEvents: 'none' }}>
      {glow && <div style={{ position: 'absolute', left: -size * 0.3, top: -size * 0.3, width: size * 1.6, height: size * 1.6, borderRadius: '50%', background: `radial-gradient(circle, ${glow} 0%, rgba(0,0,0,0) 62%)`, opacity: 0.55 }} />}
      <G.Object obj={gid} t={tt} p={pp} yaw={swing} style={{ position: 'absolute', inset: 0 }} />
    </div>;
  }
  if (!md) return null;
  const polys = draw(md, rx, ry, rz, size);
  return <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity, pointerEvents: 'none' }}>
    {glow && <div style={{ position: 'absolute', left: -size * 0.4, top: -size * 0.4, width: size * 1.8, height: size * 1.8, borderRadius: '50%', background: `radial-gradient(circle, ${glow} 0%, rgba(0,0,0,0) 62%)`, opacity: 0.6 }} />}
    {shadow && <div style={{ position: 'absolute', left: size * 0.16, top: size * 0.88, width: size * 0.68, height: size * 0.13, borderRadius: '50%', background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0) 70%)' }} />}
    <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
      {polys.map((p, i) => <polygon key={i} points={p.d} fill={p.fill} fillOpacity={p.a} stroke={p.fill} strokeOpacity={p.a} strokeWidth={0.8} strokeLinejoin="round" />)}
    </svg>
  </div>;
}

/** The pose of an object at time t after it appears: a decelerating spin-in, then a turntable (round objects) or a
 * gentle sway (flat objects), with a slow float. */
function pose(id, t) {
  const flat = FLAT.has(id), spin = (1 - outCubic(c01(t / 1.6))) * TAU * (flat ? 1 : 1.15);
  return { rx: -0.3 + Math.sin(t * 0.9) * 0.07, ry: (flat ? 0.38 + Math.sin(t * 0.8) * 0.32 : 0.55 + t * 0.6) + spin, rz: Math.sin(t * 1.3) * 0.05, fl: Math.sin(t * 2.1) * 10 };
}

/** Chapter start: the object pops and spins in, the chapter number and title land, then the object eases a little
 * closer and dissolves. The exit is capped: the object grows to at most 1.4x (700 px on the 1080 px stage) and its
 * opacity falls as it grows, (1 - e)^1.5, so it is faint by the time it is largest and never fills the screen.
 * `a` is the scene start, `len` the intro length (lead-in + intro line + exit). */
function ChapterIntro({ T, a, len, W }) {
  const t = T - a;
  if (t < -0.05 || t > len + 0.45) return null;
  const c = C(), f = F(), col = c[W.color] || c.red || '#D93A2B';
  const pop = outBack(c01(t / 0.9)), ex = c01((t - (len - 0.95)) / 0.95), e = ex * ex * (3 - 2 * ex), gone = c01((t - len) / 0.4);
  const p = pose(W.object, t), size = 500 * (0.15 + 0.85 * pop) * (1 + 0.4 * e);
  const tIn = outCubic(c01((t - 0.5) / 0.7)), tOut = inCubic(c01((t - (len - 0.85)) / 0.5));
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 1 - gone }}>
    <Object3D id={W.object} t={t} size={size} x={960} y={430 + p.fl * (1 - e) - 24 * e} rx={p.rx} ry={p.ry} rz={p.rz} glow={`color-mix(in srgb, ${col} 55%, transparent)`} shadow={e < 0.15} opacity={Math.pow(1 - e, 1.5)} />
    <div style={{ position: 'absolute', left: 0, width: 1920, top: 714, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, opacity: tIn * (1 - tOut), transform: `translateY(${(1 - tIn) * 40 - tOut * 70}px)` }}>
      <div style={{ font: `600 30px/1 ${f.mono}`, letterSpacing: '0.24em', color: col }}>{W.n}</div>
      <div style={{ font: `800 88px/1.04 ${f.disp}`, color: c.ink, textAlign: 'center' }}>{W.title}</div>
      {W.sub && <div style={{ font: `500 34px/1.3 ${f.body}`, color: c.mute, textAlign: 'center' }}>{W.sub}</div>}
    </div>
  </div>;
}

window.X3D = { LIST, FLAT, Object3D, ChapterIntro, pose, model, has: (id) => !!B[id] };
})();
