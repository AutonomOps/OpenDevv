// explainer-gl-ideas-8.js: new ideas 51-60: trendup, trenddown, recycle, mirror, tag, kite, folder, trash, cube, prism.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const rod = (K, mat, r, name) => { const g = new K.T.CylinderGeometry(1, 1, 1, 10); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'rod'); m.rr = r; return m; };
const placeRod = (K, m, A, B) => { const T = K.T, d = new T.Vector3().subVectors(B, A), L = d.length(); m.position.copy(A); if (L < 1e-6) { m.scale.set(1e-4, 1e-4, 1e-4); return; } m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.scale.set(m.rr, L, m.rr); };
const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';
// A normal-blend ring: unlike the additive K.ring it stays visible on the paper background. .at(k) grows and fades it.
const ringN = (K, c, o = {}) => { const { T } = K; const m = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 96), new T.MeshBasicMaterial({ name: 'ring', color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); if (o.flat) m.rotation.x = -PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.05, o.r1 || 0.3, K.E.out(k))); m.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; m.at(-1); return m; };
// Opaque glossy sparkle chips (visible on light backgrounds, unlike additive sparks). n must be even (two materials).
const chips = (K, o) => K.bits(Object.assign({ n: 12, seed: 5, geo: new K.T.OctahedronGeometry(1, 0), mat: [K.M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new K.T.Color(0xffb800), emissiveIntensity: 0.5 }), K.M.gloss(0xffffff, { roughness: 0.1, emissive: new K.T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.8, spread: 1.2, g: -1.6, size: 0.014, life: 0.8, spin: 10 }, o));
const rrPath = (T, w, h, r) => { const p = new T.Path(), x = -w / 2, y = -h / 2; p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r); p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h); p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r); p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y); return p; };
// A tube along a polyline with slightly rounded corners that draws on from its start; .set(k) reveals it up to k and
// carries the head (a cone whose base sits on the line) along. capMat closes the tail when the line has vertex colours.
const trail = (K, pts, r, mat, head, tension, capMat) => { const { T } = K; const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(q[0], q[1], q[2] || 0)), false, 'catmullrom', tension == null ? 0.2 : tension);
  const SEG = 160, RS = 12, g = new T.TubeGeometry(curve, SEG, r, RS, false), tube = K.mesh(g, mat, 'line'), cap = K.mesh(new T.SphereGeometry(r, 16, 12), capMat || mat, 'line-cap');
  cap.position.copy(curve.getPointAt(0)); const grp = K.grp('trail', [tube, cap]); if (head) grp.add(head);
  const tg = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  grp.set = (k) => { const kk = Math.max(0, Math.min(1, k)); g.setDrawRange(0, Math.floor(SEG * kk) * RS * 6); tube.visible = cap.visible = kk > 0.004; if (head) { head.visible = kk > 0.004; curve.getPointAt(Math.max(0.001, kk), head.position); curve.getTangentAt(Math.min(0.999, Math.max(0.001, kk)), tg); head.quaternion.setFromUnitVectors(up, tg); } };
  grp.curve = curve; grp.g = g; grp.SEG = SEG; grp.RS = RS; return grp; };
const fracs = (P) => { const acc = [0]; for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return acc.map((a) => a / acc[acc.length - 1]); };

// Trend up: the chart line pulls back to its start, then climbs the card in a zigzag, each turning point popping a pearl;
// the arrowhead punches past the top with a ring and gold chips, the card rocks back, and a glint runs up the line
def('trendup', { name: 'Trend up', group: 'idea', dur: 3, emotion: 'line climbs', fit: [0.38, 0.31, 0.1], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const W = 0.58, H = 0.42;
  const card = K.mesh(K.box(W, H, 0.04, 0.055), M.gloss(0xfbf8f1, { roughness: 0.2 }), 'card', [0, 0, -0.03]);
  const rim = K.mesh(K.box(W + 0.024, H + 0.024, 0.03, 0.065), M.gloss(0x1f9d55, { roughness: 0.24 }), 'card-rim', [0, 0, -0.046]);
  const gtex = K.canvasTex(512, 372, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(29,26,23,0.10)'; g.lineWidth = 3; for (let i = 1; i <= 3; i++) { const y = 26 + ((h - 70) * i) / 4; g.beginPath(); g.moveTo(52, y); g.lineTo(w - 26, y); g.stroke(); } g.strokeStyle = 'rgba(29,26,23,0.42)'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(52, 26); g.lineTo(52, h - 44); g.lineTo(w - 26, h - 44); g.stroke(); });
  const grid = K.decal(gtex, W - 0.05, H - 0.05, 'grid'); grid.position.z = -0.0094;
  const lineM = M.gloss(0x1f9d55, { roughness: 0.16, emissive: new T.Color(0x22c76b), emissiveIntensity: 0 });
  const PTS = [[-0.205, -0.125], [-0.11, -0.03], [-0.05, -0.07], [0.035, 0.045], [0.095, 0.008], [0.195, 0.13]], U = fracs(PTS);
  const head = K.mesh(new T.ConeGeometry(0.034, 0.07, 28).translate(0, 0.035, 0), lineM, 'arrow-head');
  const line = trail(K, PTS.map(([x, y]) => [x, y, 0.016]), 0.014, lineM, head, 0.16);
  const pearlM = M.gloss(0xffffff, { roughness: 0.12 });
  const pearls = PTS.slice(1, -1).map(([x, y]) => K.mesh(new T.SphereGeometry(0.021, 24, 16), pearlM, 'pearl', [x, y, 0.018]));
  const tip = [0.215, 0.152, 0.03];
  const glowS = soft(K, 0x3ad17f, 0.26, 0); glowS.position.set(tip[0], tip[1], 0.0);
  const ring = ringN(K, 0x1f9d55, { r0: 0.03, r1: 0.17, op: 0.7, at: tip });
  const ch = chips(K, { n: 12, seed: 81, at: tip, dir: [0.45, 1, 0.35], v: 0.75, spread: 0.9, size: 0.013, life: 0.75 });
  const gl = K.star(0xffffff, 0.16, 0);
  const face = K.grp('trend-card', [rim, card, grid, line, ...pearls, glowS, ring, ch, gl], [0, 0.31, 0]);
  const root = K.grp('trendup', [face]);
  return { root, update(t, p) {
    const back = p < 0.07 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0, k = Math.max(back, E.sm(K.seg(p, 0.08, 0.46)));
    line.set(k);
    pearls.forEach((m, i) => { const u = U[i + 1]; m.scale.setScalar(Math.max(0.001, E.back(K.seg(k, u - 0.02, u + 0.1), 3))); });
    const hit = K.bump(p, 0.45, 0.58);
    head.scale.setScalar(Math.max(0.001, (k > 0.004 ? 1 : 0) * (1 + 0.5 * hit)));
    lineM.emissiveIntensity = 0.55 * K.bump(p, 0.42, 0.8);
    ring.at(K.seg(p, 0.46, 0.68)); ch.at((p - 0.46) * 3);
    glowS.material.opacity = 0.8 * K.bump(p, 0.42, 0.82); glowS.scale.setScalar(0.2 + 0.14 * hit);
    face.rotation.x = 0.04 * K.bump(p, 0.3, 0.46) - 0.08 * K.wob(p, 0.46, 0.9, 2);
    const gk = K.seg(p, 0.6, 0.84); gl.visible = gk > 0 && gk < 1;
    if (gl.visible) { line.curve.getPointAt(gk, gl.position); gl.position.z += 0.02; gl.material.opacity = Math.sin(PI * gk); gl.material.rotation = gk * 2; }
  } };
} });

// Trend down (cost falls): on a dark screen the line drops step by step from the top left, turning from red to green as it
// falls; each drop lands with a little settle, the arrowhead touches down on the floor line with a green ring, a glow and
// chips, and a glint crosses the screen
def('trenddown', { name: 'Trend down', group: 'idea', dur: 3, emotion: 'line drops', fit: [0.38, 0.31, 0.1], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const W = 0.58, H = 0.42;
  const card = K.mesh(K.box(W, H, 0.04, 0.055), M.gloss(0x0e1424, { roughness: 0.3, clearcoat: 0.55, clearcoatRoughness: 0.12 }), 'screen', [0, 0, -0.03]);
  const bezel = K.mesh(K.box(W + 0.026, H + 0.026, 0.03, 0.066), M.metal(0xd6dce4, 0.3), 'bezel', [0, 0, -0.046]);
  const gtex = K.canvasTex(512, 372, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(140,190,255,0.16)'; g.lineWidth = 3; for (let i = 1; i <= 3; i++) { const y = 26 + ((h - 70) * i) / 4; g.beginPath(); g.moveTo(52, y); g.lineTo(w - 26, y); g.stroke(); } for (let i = 1; i <= 4; i++) { const x = 52 + ((w - 78) * i) / 5; g.beginPath(); g.moveTo(x, 26); g.lineTo(x, h - 44); g.stroke(); } g.strokeStyle = 'rgba(205,228,255,0.6)'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(52, 26); g.lineTo(52, h - 44); g.lineTo(w - 26, h - 44); g.stroke(); });
  const grid = K.mesh(new T.PlaneGeometry(W - 0.05, H - 0.05), new T.MeshBasicMaterial({ name: 'screen-grid', map: gtex, transparent: true, depthWrite: false }), 'grid', [0, 0, -0.0094]);
  const cR = new T.Color(0xe5483d), cY = new T.Color(0xf2b705), cG = new T.Color(0x2fd27a), tmp = new T.Color();
  const colAt = (u, out) => (u < 0.5 ? out.lerpColors(cR, cY, u * 2) : out.lerpColors(cY, cG, (u - 0.5) * 2));
  const lineM = M.gloss(0xffffff, { vertexColors: true, roughness: 0.16 }), capM = M.gloss(0xe5483d, { roughness: 0.16 }), headM = M.gloss(0xe5483d, { roughness: 0.16 });
  const PTS = [[-0.205, 0.135], [-0.125, 0.07], [-0.075, 0.09], [0.005, -0.005], [0.065, 0.012], [0.19, -0.088]], U = fracs(PTS);
  const head = K.mesh(new T.ConeGeometry(0.034, 0.07, 28).translate(0, 0.035, 0), headM, 'arrow-head');
  const line = trail(K, PTS.map(([x, y]) => [x, y, 0.016]), 0.014, lineM, head, 0.16, capM);
  const cnt = line.g.attributes.position.count, cols = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) { colAt(Math.floor(i / (line.RS + 1)) / line.SEG, tmp); cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b; }
  line.g.setAttribute('color', new T.BufferAttribute(cols, 3));
  const dots = PTS.slice(1, -1).map(([x, y], i) => K.mesh(new T.SphereGeometry(0.018, 24, 16), M.emit(colAt(U[i + 1], new T.Color()).getHex(), 1.4, colAt(U[i + 1], new T.Color()).getHex()), 'step-dot', [x, y, 0.018]));
  const tip = [0.215, -0.118, 0.03];
  const glow = K.glow(0x2fd27a, 0.3, 0); glow.position.set(tip[0], tip[1], 0.0);
  const ring = ringN(K, 0x2fd27a, { r0: 0.03, r1: 0.16, op: 0.75, at: tip });
  const ch = K.bits({ n: 12, seed: 91, geo: new T.OctahedronGeometry(1, 0), mat: [M.gloss(0x2fd27a, { roughness: 0.15, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0.5 }), M.gloss(0xffffff, { roughness: 0.1, emissive: new T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.7, spread: 1.1, g: -1.4, size: 0.012, life: 0.7, spin: 10, at: tip, dir: [0.3, 1, 0.3] });
  const gl = K.sweep(0xffffff, 0.22);
  const face = K.grp('trend-screen', [bezel, card, grid, line, ...dots, glow, ring, ch, gl], [0, 0.31, 0]);
  const root = K.grp('trenddown', [face]);
  const SL = 0.084, S0 = 0.08;
  return { root, update(t, p) {
    const back = p < 0.07 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0; let k = back;
    if (p >= S0) { const i = Math.min(4, Math.floor((p - S0) / SL)), s0 = S0 + i * SL, f = E.in2(K.seg(p, s0, s0 + SL * 0.7)); k = U[i] + (U[i + 1] - U[i]) * f; }
    line.set(k); colAt(k, headM.color);
    dots.forEach((m, i) => { const u = U[i + 1]; m.scale.setScalar(Math.max(0.001, E.back(K.seg(k, u - 0.015, u + 0.08), 3))); });
    const land = K.bump(p, 0.48, 0.58);
    head.scale.set(1 + 0.25 * land, Math.max(0.001, (k > 0.004 ? 1 : 0) * (1 - 0.3 * land)), 1 + 0.25 * land);
    ring.at(K.seg(p, 0.5, 0.7)); ch.at((p - 0.5) * 3);
    glow.material.opacity = 0.9 * K.bump(p, 0.48, 0.86); glow.scale.setScalar(0.24 + 0.12 * land);
    face.position.y = 0.31 - 0.008 * land;
    gl.at(K.seg(p, 0.64, 0.86), [-0.27, 0.19, 0.03], [0.27, -0.17, 0.03]);
  } };
} });

// Recycle: a used can crumples and dulls; the three green arrows chase round the triangle, bending at the corners, and
// whirl the can up; at full speed it flashes and pops back as a shiny new can with a ring, chips and a glint
def('recycle', { name: 'Recycle', group: 'idea', dur: 3.2, emotion: 'arrows chase round', fit: [0.36, 0.33, 0.06], yaw: -0.18, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.33, R = 0.215;
  const cn = [PI / 2, PI / 2 - (2 * PI) / 3, PI / 2 - (4 * PI) / 3].map((a) => [R * Math.cos(a), R * Math.sin(a)]);
  const L2 = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
  const sh = new T.Shape();
  for (let i = 0; i < 3; i++) { const P = cn[(i + 2) % 3], Q = cn[i], N = cn[(i + 1) % 3], A = L2(Q, P, 0.27), B = L2(Q, N, 0.27); if (i === 0) sh.moveTo(A[0], A[1]); else sh.lineTo(A[0], A[1]); sh.quadraticCurveTo(Q[0], Q[1], B[0], B[1]); }
  sh.closePath();
  const lap = sh.getSpacedPoints(150).slice(0, 150), pts = [];
  for (let r = 0; r < 2; r++) lap.forEach((q) => pts.push(new T.Vector3(q.x, q.y + CY, 0)));
  pts.push(pts[0].clone());
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
  const SEG = 600, RS = 10, TR = 0.028, WIN = 0.235;
  const arM = M.gloss(0x1f9d55, { roughness: 0.18, emissive: new T.Color(0x2bd47a), emissiveIntensity: 0 });
  const arrows = [0, 1, 2].map(() => { const g = new T.TubeGeometry(curve, SEG, TR, RS, false); const head = K.mesh(new T.ConeGeometry(TR * 2.15, TR * 3.3, 24).translate(0, TR * 1.65, 0), arM, 'arrow-head'), cap = K.mesh(new T.SphereGeometry(TR, 16, 12), arM, 'arrow-tail'); const a = K.grp('recycle-arrow', [K.mesh(g, arM, 'arrow-band'), head, cap]); a.g = g; a.head = head; a.cap = cap; return a; });
  const band = K.grp('arrows', arrows); band.scale.z = 0.5;
  const tg = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const place = (a, u) => { const s0 = (0.5 + u) / 2, s1 = (0.5 + u + WIN) / 2; a.g.setDrawRange(Math.floor(SEG * s0) * RS * 6, Math.max(0, Math.floor(SEG * s1) - Math.floor(SEG * s0)) * RS * 6); curve.getPointAt(s1, a.head.position); curve.getTangentAt(s1, tg); a.head.quaternion.setFromUnitVectors(up, tg); curve.getPointAt(s0 + 0.4 / SEG, a.cap.position); };
  const ctex = K.canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#2f6fe0'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.42, w, h * 0.17); g.fillStyle = '#9fd0ff'; g.fillRect(0, h * 0.3, w, h * 0.05); g.fillRect(0, h * 0.66, w, h * 0.05); });
  const bodyM = M.gloss(0xffffff, { map: ctex, roughness: 0.2, metalness: 0.1 }), lidM = M.metal(0xdfe4ea, 0.22);
  const can = K.grp('can', [K.mesh(new T.CylinderGeometry(0.036, 0.036, 0.086, 40, 1, true), bodyM, 'can-body', [0, 0.053, 0]), K.mesh(K.lathe([0.036, 0.096, 0.03, 0.108, 0.026, 0.112, 0, 0.112], 40), lidM, 'can-top'), K.mesh(K.lathe([0, 0.002, 0.03, 0, 0.036, 0.01], 40), lidM, 'can-bottom')], [0, -0.056, 0]);
  const canG = K.grp('can-holder', [can], [0, CY, 0]);
  const halo = soft(K, 0x3ad17f, 0.34, 0); halo.position.set(0, CY, -0.03);
  const flash = soft(K, 0xffffff, 0.3, 0); flash.position.set(0, CY, 0.05);
  const ring = ringN(K, 0x1f9d55, { r0: 0.05, r1: 0.3, op: 0.6, at: [0, CY, 0.02] });
  const ch = chips(K, { n: 14, seed: 33, at: [0, CY, 0.03], dir: [0, 1, 0.4], v: 0.9, spread: 1.6, size: 0.012, life: 0.8 });
  const gl = K.sweep(0xffffff, 0.14);
  const root = K.grp('recycle', [band, halo, canG, flash, ring, ch, gl]);
  const g0 = new T.Color(0xffffff), gDull = new T.Color(0x8a8f96);
  return { root, update(t, p) {
    const s = -0.035 * K.bump(p, 0, 0.12) + E.io(K.seg(p, 0.12, 0.62));
    arrows.forEach((a, i) => place(a, (((i / 3 + s) % 1) + 1) % 1));
    arM.emissiveIntensity = 0.4 * K.bump(p, 0.18, 0.72);
    const crush = p < 0.62 ? E.out(K.seg(p, 0.02, 0.12)) : 1 - E.out(K.seg(p, 0.62, 0.68)), pop = K.bump(p, 0.62, 0.8);
    can.scale.set(1 + 0.2 * crush + 0.12 * pop, Math.max(0.05, 1 - 0.44 * crush + 0.16 * pop), 1 + 0.2 * crush + 0.12 * pop);
    can.rotation.z = 0.32 * crush; can.rotation.x = 0.12 * crush;
    bodyM.color.copy(g0).lerp(gDull, crush); bodyM.roughness = 0.2 + 0.5 * crush; bodyM.clearcoat = 1 - 0.9 * crush; lidM.roughness = 0.22 + 0.4 * crush;
    canG.rotation.y = PI * 4 * E.io(K.seg(p, 0.16, 0.66)); canG.position.y = CY + 0.025 * K.bump(p, 0.18, 0.7);
    halo.material.opacity = 0.65 * K.bump(p, 0.25, 0.75); halo.scale.setScalar(0.3 + 0.08 * Math.sin(t * 6));
    flash.material.opacity = 0.95 * K.bump(p, 0.6, 0.7); flash.scale.setScalar(0.2 + 0.25 * K.seg(p, 0.6, 0.7));
    ring.at(K.seg(p, 0.62, 0.82)); ch.at((p - 0.62) * 3.2);
    gl.at(K.seg(p, 0.76, 0.92), [-0.03, CY + 0.06, 0.05], [0.03, CY - 0.05, 0.05]);
  } };
} });

// Mirror: half a heart floats against an oval vanity mirror, and its reflection completes it. The half drifts away (and
// so does its reflection), then glides back and clicks into place: the whole heart beats and glows, chips fly, and a glint
// crosses the glass. The reflection is the same half drawn behind the glass with x mirrored (a true virtual image): the
// glass draws first without writing depth, the reflection paints over it, and the frame and the real half draw in front.
def('mirror', { name: 'Mirror', group: 'idea', dur: 3.2, emotion: 'reflects, shines', fit: [0.38, 0.3, 0.1], yaw: -0.78, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.33, RY = 0.2, RZ = 0.235, FW = 0.032;
  const silver = K.canvasTex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f1f5f9'); gr.addColorStop(0.5, '#b7c4d3'); gr.addColorStop(1, '#e2e9f0'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(w * 0.6, 0); g.lineTo(w * 0.76, 0); g.lineTo(w * 0.3, h); g.lineTo(w * 0.14, h); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(w * 0.84, 0); g.lineTo(w * 0.9, 0); g.lineTo(w * 0.44, h); g.lineTo(w * 0.38, h); g.closePath(); g.fill(); });
  const plate = K.mesh(new T.CircleGeometry(1, 72).rotateY(PI / 2), new T.MeshPhysicalMaterial({ name: 'mirror-glass', map: silver, roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false }), 'mirror-glass', [0.003, CY, 0], null, [1, RY + 0.004, RZ + 0.004]);
  plate.renderOrder = -2;
  const ring = new T.Shape(); ring.absellipse(0, 0, RZ + FW, RY + FW, 0, PI * 2, false); const hole = new T.Path(); hole.absellipse(0, 0, RZ, RY, 0, PI * 2, true); ring.holes.push(hole);
  const goldM = M.metal(0xe8b65a, 0.26);
  const frame = K.mesh(K.ext(ring, 0.036, 0.012, 4, 72).rotateY(PI / 2), goldM, 'mirror-frame', [0, CY, 0]);
  const ZY = RZ + FW + 0.012;
  const yoke = K.mesh(K.tube([[0, CY, -ZY], [0, CY - 0.12, -ZY], [0, CY - 0.22, -0.15], [0, CY - 0.255, 0], [0, CY - 0.22, 0.15], [0, CY - 0.12, ZY], [0, CY, ZY]], 0.011, 96, 12), goldM, 'yoke');
  const pins = [-1, 1].map((sd) => K.mesh(new T.SphereGeometry(0.018, 20, 14), goldM, 'pivot', [0, CY, sd * ZY]));
  const stem = K.mesh(new T.CylinderGeometry(0.012, 0.016, 0.06, 20), goldM, 'stem', [0, CY - 0.255 - 0.02, 0]);
  const foot = K.mesh(K.lathe([0, 0.03, 0.05, 0.028, 0.085, 0.012, 0.09, 0], 48).rotateX(PI), M.gloss(0x2a2622, { roughness: 0.25 }), 'foot', [0, 0.03, 0]);
  const hs = new T.Shape(); hs.moveTo(0, -0.115); hs.bezierCurveTo(0.055, -0.06, 0.135, -0.01, 0.125, 0.055); hs.bezierCurveTo(0.118, 0.11, 0.05, 0.13, 0, 0.068); hs.closePath();
  const heartG = K.ext(hs, 0.066, 0.014, 5, 32); heartG.computeBoundingBox(); heartG.translate(-heartG.boundingBox.min.x + 0.0015, 0, 0); heartG.scale(0.86, 0.86, 0.86);
  const heartM = M.gloss(0xe5486a, { roughness: 0.14, emissive: new T.Color(0xff3b6b), emissiveIntensity: 0 });
  const ghostM = M.gloss(0xb0405f, { roughness: 0.14, emissive: new T.Color(0xff3b6b), emissiveIntensity: 0 });
  const real = K.mesh(heartG, heartM, 'heart-half'), virt = K.mesh(heartG, ghostM, 'heart-reflection', null, null, [-1, 1, 1]);
  virt.renderOrder = -1;
  const realG = K.grp('real', [real], [0, CY, 0]), virtG = K.grp('reflection', [virt], [0, CY, 0]);
  const glowS = soft(K, 0xff5c8a, 0.36, 0); glowS.position.set(0.05, CY, 0.06);
  const rg = ringN(K, 0xe5486a, { r0: 0.06, r1: 0.3, op: 0.6, at: [0.04, CY, 0.04] });
  const ch = chips(K, { n: 12, seed: 54, at: [0.06, CY + 0.06, 0.04], dir: [0.6, 1, 0.4], v: 0.75, spread: 1.1, size: 0.012, life: 0.75 });
  const gl = K.sweep(0xffffff, 0.24), tw = K.star(0xfff2c0, 0.14, 0); tw.position.set(0.02, CY + RY * 0.72, -RZ * 0.72);
  const root = K.grp('mirror', [foot, stem, yoke, ...pins, plate, frame, virtG, realG, glowS, rg, ch, gl, tw]);
  return { root, update(t, p, v) {
    const S = 0.055, out = S * E.io(K.seg(p, 0.06, 0.26)), home = E.in2(K.seg(p, 0.3, 0.42)), s = p < 0.3 ? out : S * (1 - home);
    const pre = -0.003 * K.bump(p, 0, 0.06), bob = 0.005 * Math.sin(t * 2.2);
    realG.position.set(s + pre, CY + bob, 0); virtG.position.set(-(s + pre), CY + bob, 0);
    const tilt = 0.16 * K.bump(p, 0.08, 0.38); realG.rotation.y = -tilt; virtG.rotation.y = tilt;
    const beat = 0.12 * K.bump(p, 0.42, 0.5) + 0.07 * K.bump(p, 0.53, 0.6), sc = 1 + beat; realG.scale.setScalar(sc); virtG.scale.setScalar(sc);
    heartM.emissiveIntensity = ghostM.emissiveIntensity = 0.5 * K.bump(p, 0.41, 0.75);
    glowS.material.opacity = 0.7 * K.bump(p, 0.41, 0.8); glowS.scale.setScalar(0.3 + 0.5 * beat);
    rg.rotation.y = -v.pivot.rotation.y; rg.at(K.seg(p, 0.42, 0.62)); ch.at((p - 0.42) * 3.2);
    gl.at(K.seg(p, 0.6, 0.82), [0.012, CY + 0.15, RZ * 0.62], [0.012, CY - 0.15, -RZ * 0.62]);
    tw.material.opacity = 0.9 * K.bump(p, 0.8, 0.96); tw.material.rotation = t;
  } };
} });

// Tag: a manila luggage tag hangs from a brass peg. It is flicked up, swings back and forth on its red string, twists all
// the way round to show its back (VALUE) and turns home to KEY, lagging the string like a real tag; a glint crosses it as
// it settles and the brass eyelet twinkles
def('tag', { name: 'Tag', group: 'idea', dur: 3, emotion: 'swings', fit: [0.34, 0.45, 0.06], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const PY = 0.64, TW = 0.2, TH = 0.29, TD = 0.012, L = 0.1;
  const ts = new T.Shape(), rc = 0.022;
  ts.moveTo(-TW / 2 + rc, -TH); ts.lineTo(TW / 2 - rc, -TH); ts.quadraticCurveTo(TW / 2, -TH, TW / 2, -TH + rc); ts.lineTo(TW / 2, -0.05); ts.lineTo(0.06, 0); ts.lineTo(-0.06, 0); ts.lineTo(-TW / 2, -0.05); ts.lineTo(-TW / 2, -TH + rc); ts.quadraticCurveTo(-TW / 2, -TH, -TW / 2 + rc, -TH);
  ts.holes.push(K.circlePath(0.019, 0, -0.04, true));
  const tagM = M.gloss(0xe9c98b, { roughness: 0.42, clearcoat: 0.6, sheen: 0.4 });
  const body = K.mesh(extKeep(K, ts, TD, 0.004, 3, 24), tagM, 'tag');
  const brass = M.metal(0xe0b45a, 0.22);
  const grom = [1, -1].map((sd) => K.mesh(new T.TorusGeometry(0.021, 0.0055, 10, 36), brass, 'eyelet', [0, -0.04, sd * (TD / 2 + 0.001)]));
  const ftex = K.canvasTex(256, 360, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#1d1a17'; g.font = '900 92px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KEY', w / 2, h * 0.36); g.fillStyle = '#d23b2f'; g.fillRect(w * 0.14, h * 0.55, w * 0.72, 8); g.fillStyle = '#5a4a32'; for (let i = 0; i < 22; i++) { const x = w * 0.16 + i * 8.2, bw = (i * 7) % 3 === 0 ? 5 : 2.5; g.fillRect(x, h * 0.66, bw, h * 0.16); } });
  const btex = K.canvasTex(256, 360, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#c0392b'; g.font = '900 64px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VALUE', w / 2, h * 0.4); g.fillStyle = 'rgba(29,26,23,0.45)'; g.fillRect(w * 0.2, h * 0.58, w * 0.6, 6); g.fillRect(w * 0.28, h * 0.67, w * 0.44, 6); });
  const fy = -(0.06 + TH) / 2 - 0.005, fw = TW - 0.035, fh = TH - 0.1;
  const front = K.decal(ftex, fw, fh, 'label-front'); front.position.set(0, fy, TD / 2 + 0.0012);
  const backD = K.decal(btex, fw, fh, 'label-back'); backD.position.set(0, fy, -TD / 2 - 0.0012); backD.rotation.y = PI;
  const gl = K.sweep(0xffffff, 0.2), tw = K.star(0xfff2c0, 0.12, 0); tw.position.set(0, -0.04, TD / 2 + 0.01);
  const tag = K.grp('tag-body', [body, ...grom, front, backD, gl, tw], [0, 0.016, 0]);
  const joint = K.grp('tag-joint', [tag], [0, -L, 0]);
  const loop = K.mesh(K.tube([[0, 0.013, 0], [0.016, 0, 0], [0.011, -L * 0.5, 0], [0.004, -L + 0.003, 0], [-0.004, -L + 0.003, 0], [-0.011, -L * 0.5, 0], [-0.016, 0, 0]], 0.0045, 72, 8, true), M.gloss(0xd23b2f, { roughness: 0.4 }), 'string');
  const swing = K.grp('tag-swing', [loop, joint], [0, PY, 0.03]);
  const wood = M.gloss(0x8a5230, { roughness: 0.35, clearcoat: 0.6 });
  const plaque = K.mesh(K.box(0.15, 0.075, 0.026, 0.012), wood, 'plaque', [0, PY + 0.012, -0.03]);
  const peg = K.mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.085, 16).rotateX(PI / 2), brass, 'peg', [0, PY, 0.015]);
  const knob = K.mesh(new T.SphereGeometry(0.014, 20, 14), brass, 'peg-knob', [0, PY, 0.058]);
  const root = K.grp('tag-root', [plaque, peg, knob, swing]);
  const A0 = 0.62, W0 = (2 * PI) / 0.95;
  const th1 = (q) => { if (q < 0.12) return A0 * E.out(K.seg(q, 0, 0.12)); const tt = (q - 0.12) * 3; return A0 * Math.cos(W0 * tt) * Math.exp(-1.55 * tt); };
  return { root, update(t, p, v) {
    const a = th1(p); swing.rotation.z = a;
    joint.rotation.z = 0.55 * (th1(Math.max(0, p - 0.025)) - a);
    joint.rotation.y = 2 * PI * E.io(K.seg(p, 0.22, 0.62)) + 0.28 * K.wob(p, 0.62, 0.95, 2.5);
    if (v.shadow) v.shadow.position.x = 0.24 * Math.sin(a);
    gl.at(K.seg(p, 0.7, 0.9), [-0.09, -0.08, TD / 2 + 0.01], [0.09, -0.26, TD / 2 + 0.01]);
    tw.material.opacity = 0.9 * K.bump(p, 0.84, 0.98); tw.material.rotation = t * 1.4;
  } };
} });
// Kite: the kite sags in a lull, then a gust (blue streaks) catches it: it climbs in a swoop, loops once with its tail
// whipping, and settles back to hover while the spool on the ground pays the string out and winds it back in
def('kite', { name: 'Kite', group: 'idea', dur: 3.4, emotion: 'rises, tail flutters', fit: [0.42, 0.38, 0.08], yaw: -0.22, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const O = [0, 0.035], V = [[0, 0.16], [0.12, 0.035], [0, -0.19], [-0.12, 0.035]], cols = [0xe5483d, 0xf2b705, 0x2f6fe0, 0x14a3a0];
  const panels = [0, 1, 2, 3].map((i) => K.mesh(extKeep(K, poly(T, [O, V[i], V[(i + 1) % 4]]), 0.008, 0.002, 2, 8), M.gloss(cols[i], { roughness: 0.24, sheen: 0.3, side: T.DoubleSide }), 'kite-panel'));
  const woodM = M.gloss(0x8a5230, { roughness: 0.4, clearcoat: 0.5 });
  const spine = K.mesh(new T.CylinderGeometry(0.0058, 0.0058, 0.35, 10), woodM, 'spar', [0, -0.015, 0.0075]);
  const crossS = K.mesh(new T.CylinderGeometry(0.0058, 0.0058, 0.24, 10).rotateZ(PI / 2), woodM, 'spar', [0, 0.035, 0.0085]);
  const kite = K.grp('kite', [...panels, spine, crossS]);
  const NT = 9, SL = 0.036, tailM = M.gloss(0x2f3a56, { roughness: 0.35 });
  const segs = []; for (let i = 0; i < NT; i++) segs.push(rod(K, tailM, 0.005, 'tail'));
  const bowShape = poly(T, [[-0.03, 0.018], [0, 0.004], [0.03, 0.018], [0.03, -0.018], [0, -0.004], [-0.03, -0.018]]);
  const bows = [2, 5, 8].map((i, j) => { const b = K.mesh(K.ext(bowShape, 0.006, 0.0015, 2, 6), M.gloss([0xe5483d, 0xf2b705, 0x2f6fe0][j], { roughness: 0.25, side: T.DoubleSide }), 'tail-bow'); b.at = i; return b; });
  const line = rod(K, M.gloss(0x7a6248, { roughness: 0.5 }), 0.0036, 'kite-string');
  const spoolM = M.gloss(0xd6a35c, { roughness: 0.35 });
  const flange = () => K.mesh(new T.CylinderGeometry(0.048, 0.048, 0.008, 32).rotateX(PI / 2), spoolM, 'flange');
  const wound = K.canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#f4efe4'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,100,70,0.35)'; g.lineWidth = 2; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, i * 6 + 2); g.lineTo(w, i * 6 + 5); g.stroke(); } });
  const f1 = flange(), f2 = flange(); f1.position.z = 0.034; f2.position.z = -0.034;
  const spool = K.grp('spool', [K.mesh(new T.CylinderGeometry(0.031, 0.031, 0.06, 28).rotateX(PI / 2), M.gloss(0xffffff, { map: wound, roughness: 0.5 }), 'wound-string'), f1, f2, K.mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.05, 10).rotateX(PI / 2), spoolM, 'handle', [0.03, 0.02, 0.06])], [-0.23, 0.05, 0.08]);
  const windM = new T.MeshBasicMaterial({ name: 'wind', color: 0x8fb8ec, transparent: true, opacity: 0.85, depthWrite: false });
  const winds = [[0.3, 0.02], [0.45, 0.06], [0.62, -0.03]].map(([y, dz]) => { const c = new T.CatmullRomCurve3([[-0.46, y, dz], [-0.25, y + 0.025, dz], [-0.05, y - 0.015, dz], [0.15, y + 0.02, dz], [0.42, y, dz]].map((q) => new T.Vector3(q[0], q[1], q[2]))); const g = new T.TubeGeometry(c, 80, 0.0045, 6, false); const m = K.mesh(g, windM, 'gust'); m.g = g; return m; });
  const gl = K.sweep(0xffffff, 0.2);
  const root = K.grp('kite-root', [spool, line, ...segs, ...bows, kite, ...winds, gl]);
  const A = new T.Vector3(), B = new T.Vector3(), SP = new T.Vector3(-0.23, 0.082, 0.08);
  return { root, update(t, p) {
    const dip = E.io(K.seg(p, 0, 0.12)) * (1 - E.out(K.seg(p, 0.16, 0.3))), rise = E.io(K.seg(p, 0.16, 0.42)) * (1 - E.io(K.seg(p, 0.64, 0.95)));
    const lp = E.io(K.seg(p, 0.4, 0.62)), la = 2 * PI * lp, gust = K.bump(p, 0.12, 0.72);
    const kx = 0.08 - 0.03 * dip + 0.04 * rise + 0.045 * Math.sin(la), ky = 0.42 - 0.07 * dip + 0.07 * rise + 0.045 * (1 - Math.cos(la)) + 0.008 * Math.sin(t * 1.7);
    const rz = 0.25 * dip - 0.12 * rise + la + 0.05 * Math.sin(t * 1.3);
    kite.position.set(kx, ky, 0); kite.rotation.set(-0.15 * rise, 0, rz);
    A.set(kx + 0.19 * Math.sin(rz), ky - 0.19 * Math.cos(rz) + 0.0, -0.012);
    const amp = 0.1 + 0.32 * gust, w = 6 + 5 * gust, drift = 0.14 + 0.28 * gust - 0.18 * dip, ang = [];
    for (let i = 0; i < NT; i++) { const a = -PI / 2 + drift + amp * Math.sin(w * t - 0.85 * i) * (0.4 + 0.6 * i / NT) - 0.03 * i; ang.push(a); B.set(A.x + SL * Math.cos(a), A.y + SL * Math.sin(a), A.z); placeRod(K, segs[i], A, B); A.copy(B); if (i === 1 || i === 4 || i === 7) { const b = bows[(i - 1) / 3]; b.position.copy(B); b.rotation.set(0, 0, a + PI / 2); } }
    placeRod(K, line, SP, new T.Vector3(kx - 0.01 * Math.sin(rz), ky + 0.035, -0.006));
    spool.rotation.z = -(ky - 0.42) * 26;
    winds.forEach((m, j) => { const u0 = K.lerp(-0.4, 1.05, K.seg(p, 0.1 + 0.05 * j, 0.42 + 0.05 * j)), a0 = Math.max(0, u0), a1 = Math.min(1, u0 + 0.36); m.visible = a1 > a0 + 0.01; m.g.setDrawRange(Math.floor(80 * a0) * 36, Math.max(0, Math.floor(80 * a1) - Math.floor(80 * a0)) * 36); });
    gl.at(K.seg(p, 0.74, 0.9), [kx - 0.08, ky + 0.1, 0.02], [kx + 0.08, ky - 0.08, 0.02]);
  } };
} });

// Folder: the folder gives a little hop, its front flap swings open, and three files rise and fan out to show what is
// inside; then they drop back one at a time, each snapping into its slot so the coloured tabs step neatly left to right,
// and the flap claps shut with a puff and a twinkle
def('folder', { name: 'Folder', group: 'idea', dur: 3.4, emotion: 'opens, files peek', fit: [0.36, 0.25, 0.16], yaw: -0.35, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const W = 0.44, H = 0.3, ZB = -0.035, ZF = 0.035, r = 0.022;
  const blue = M.gloss(0x2f6fe0, { roughness: 0.2 }), blueF = M.gloss(0x4a8cf2, { roughness: 0.2 });
  const bs = new T.Shape(); bs.moveTo(-W / 2 + r, 0); bs.lineTo(W / 2 - r, 0); bs.quadraticCurveTo(W / 2, 0, W / 2, r); bs.lineTo(W / 2, H - r); bs.quadraticCurveTo(W / 2, H, W / 2 - r, H); bs.lineTo(-W / 2 + 0.17, H); bs.lineTo(-W / 2 + 0.145, H + 0.035); bs.lineTo(-W / 2 + 0.02, H + 0.035); bs.quadraticCurveTo(-W / 2, H + 0.035, -W / 2, H + 0.015); bs.lineTo(-W / 2, r); bs.quadraticCurveTo(-W / 2, 0, -W / 2 + r, 0);
  const back = K.mesh(extKeep(K, bs, 0.014, 0.004, 3, 12), blue, 'folder-back', [0, 0, ZB]);
  const FH = H - 0.05, fs = new T.Shape(); fs.moveTo(-W / 2, 0); fs.lineTo(W / 2, 0); fs.lineTo(W / 2, FH - r); fs.quadraticCurveTo(W / 2, FH, W / 2 - r, FH); fs.lineTo(-W / 2 + r, FH); fs.quadraticCurveTo(-W / 2, FH, -W / 2, FH - r);
  const front = K.mesh(extKeep(K, fs, 0.014, 0.004, 3, 12), blueF, 'folder-front');
  const ltex = K.canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#fbf8f1'; const q = 20; g.beginPath(); g.moveTo(q, 0); g.lineTo(w - q, 0); g.quadraticCurveTo(w, 0, w, q); g.lineTo(w, h - q); g.quadraticCurveTo(w, h, w - q, h); g.lineTo(q, h); g.quadraticCurveTo(0, h, 0, h - q); g.lineTo(0, q); g.quadraticCurveTo(0, 0, q, 0); g.fill(); g.fillStyle = '#1d1a17'; g.font = '700 60px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A → Z', w / 2, h / 2 + 3); });
  const lab = K.decal(ltex, 0.15, 0.075, 'label'); lab.position.set(0, 0.14, 0.0078);
  const flap = K.grp('flap', [front, lab], [0, 0.006, ZF]);
  const spine = K.mesh(K.box(W, 0.016, ZF - ZB + 0.014, 0.007), blue, 'spine', [0, 0.008, 0]);
  const paperM = M.gloss(0xfdfbf6, { roughness: 0.35, clearcoat: 0.4 });
  const deco = [(g, w, h) => { g.fillStyle = 'rgba(29,26,23,0.32)'; for (let i = 0; i < 6; i++) g.fillRect(w * 0.12, h * (0.2 + i * 0.11), w * (i % 3 === 2 ? 0.5 : 0.76), 9); },
    (g, w, h) => { g.fillStyle = '#2f6fe0'; [0.5, 0.75, 0.38, 0.9].forEach((v, i) => g.fillRect(w * (0.16 + i * 0.18), h * (0.85 - 0.6 * v), w * 0.12, h * 0.6 * v)); g.fillStyle = 'rgba(29,26,23,0.4)'; g.fillRect(w * 0.12, h * 0.86, w * 0.76, 5); },
    (g, w, h) => { g.fillStyle = '#cfe3f7'; g.fillRect(w * 0.14, h * 0.18, w * 0.72, h * 0.62); g.fillStyle = '#1f9d55'; g.beginPath(); g.moveTo(w * 0.14, h * 0.8); g.lineTo(w * 0.4, h * 0.42); g.lineTo(w * 0.58, h * 0.64); g.lineTo(w * 0.7, h * 0.5); g.lineTo(w * 0.86, h * 0.8); g.closePath(); g.fill(); g.fillStyle = '#f2b705'; g.beginPath(); g.arc(w * 0.72, h * 0.32, 14, 0, PI * 2); g.fill(); }];
  const TAB = [[0xe5483d, -0.13], [0xf2b705, -0.02], [0x1f9d55, 0.09]];
  const tabMs = TAB.map(([c]) => M.gloss(c, { roughness: 0.2, emissive: new T.Color(c), emissiveIntensity: 0 }));
  const sheets = TAB.map(([c, tx], i) => { const d = K.decal(K.canvasTex(256, 184, (g, w, h) => { g.clearRect(0, 0, w, h); deco[i](g, w, h); }), 0.34, 0.24, 'file-print'); d.position.z = 0.0026; return K.grp('file', [K.mesh(K.box(0.38, 0.27, 0.004, 0.012), paperM, 'sheet'), K.mesh(K.box(0.08, 0.04, 0.005, 0.01), tabMs[i], 'file-tab', [tx, 0.145, 0]), d], [0, 0.15, ZB + 0.02 + i * 0.017]); });
  const pf = K.puff({ n: 6, seed: 61, c: 0xc9d6ea, size: 0.12, up: 0.12, w: 0.5, life: 0.6, op: 0.5, at: [0, 0.26, 0.05] });
  const ring = ringN(K, 0x2f6fe0, { r0: 0.08, r1: 0.42, op: 0.45, flat: true, at: [0, 0.004, 0] });
  const tw = K.star(0xfff2c0, 0.14, 0); tw.position.set(-W / 2 + 0.08, H + 0.05, ZB + 0.02);
  const folder = K.grp('folder', [back, spine, ...sheets, flap]);
  const root = K.grp('folder-root', [folder, pf, ring, tw]);
  return { root, update(t, p, v) {
    const pre = K.bump(p, 0, 0.06), hop = K.bump(p, 0.05, 0.16), shut = K.bump(p, 0.885, 0.95);
    folder.position.y = 0.035 * hop; folder.scale.set(1 + 0.03 * pre + 0.03 * shut, 1 - 0.05 * pre - 0.05 * shut + 0.03 * hop, 1);
    const open = E.back(K.seg(p, 0.1, 0.26), 1.6) * (1 - E.in(K.seg(p, 0.82, 0.89)));
    flap.rotation.x = 0.82 * open;
    sheets.forEach((s, i) => { const up = E.out(K.seg(p, 0.24 + 0.05 * i, 0.42 + 0.05 * i)), land = 0.64 + 0.07 * i, dn = E.in2(K.seg(p, land - 0.08, land)), lift = up * (1 - dn);
      s.position.set((i - 1) * 0.055 * lift, 0.15 + 0.2 * lift, ZB + 0.02 + i * 0.017 + 0.02 * lift); s.rotation.z = (1 - i) * 0.14 * lift; s.scale.y = 1 - 0.06 * K.bump(p, land, land + 0.04);
      tabMs[i].emissiveIntensity = 0.7 * K.bump(p, land, land + 0.07); });
    pf.at((p - 0.89) * 3.4); ring.at(K.seg(p, 0.89, 1)); if (shut > 0.2) v.shake = [0.004 * shut * Math.sin(t * 80), 0];
    tw.material.opacity = 0.9 * K.bump(p, 0.9, 1); tw.material.rotation = t;
  } };
} });

// Trash can: the pedal is stamped, the lid flips up with an overshoot, and a crumpled paper ball arcs in, spinning; it
// drops inside with a thunk (the can squashes, dust puffs out), the lid slams shut and bounces, a ring spreads on the
// floor, and a glint runs down the can
def('trash', { name: 'Trash can', group: 'idea', dur: 3.2, emotion: 'lid flips, item drops', fit: [0.36, 0.27, 0.14], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const R0 = 0.11, R1 = 0.122, H = 0.3;
  const bodyM = M.gloss(0x2a2f36, { roughness: 0.22 }), chrome = M.metal(0xdfe4ea, 0.22), dark = M.matte(0x0d0d0f, 0.9);
  const body = K.mesh(K.lathe([R0 - 0.006, 0, R0, 0.008, R0 + 0.0008, 0.02, R1, H - 0.012, R1 - 0.002, H], 64), bodyM, 'bin-body');
  const inner = K.mesh(K.lathe([R0 - 0.006, 0.012, R1 - 0.007, H - 0.002], 64), M.matte(0x0d0d0f, 0.9, { side: T.BackSide }), 'bin-inside');
  const floorIn = K.mesh(new T.CircleGeometry(R0 - 0.006, 48).rotateX(-PI / 2), dark, 'bin-floor', [0, 0.012, 0]);
  const rim = K.mesh(new T.TorusGeometry(R1 - 0.002, 0.0065, 12, 64).rotateX(PI / 2), chrome, 'rim', [0, H, 0]);
  const band = K.mesh(new T.CylinderGeometry(R0 + 0.004, R0 + 0.004, 0.026, 64, 1, true), chrome, 'foot-band', [0, 0.017, 0]);
  const lidMesh = K.mesh(K.lathe([R1 + 0.007, 0, R1 + 0.005, 0.011, R1 - 0.02, 0.028, 0.05, 0.043, 0, 0.046], 64), chrome, 'lid', [0, 0, R1]);
  // The underside shows when the lid stands open: satin metal with a rubber seal and a pressed ring, so it reads as
  // the inside of a real lid (a flat grey disc read as a hole in the picture).
  const under = K.mesh(new T.CircleGeometry(R1 + 0.004, 48).rotateX(PI / 2), M.metal(0xb8bec7, 0.32), 'lid-underside', [0, 0.0015, R1]);
  const seal = K.mesh(new T.TorusGeometry(R1 - 0.004, 0.0055, 10, 64).rotateX(PI / 2), M.matte(0x16181b, 0.6), 'lid-seal', [0, 0.0012, R1]);
  const press = K.mesh(new T.TorusGeometry(0.056, 0.0035, 10, 56).rotateX(PI / 2), chrome, 'lid-pressed-ring', [0, 0.0008, R1]);
  const knob = K.mesh(new T.SphereGeometry(0.016, 20, 14), bodyM, 'lid-knob', [0, 0.05, R1]);
  const lid = K.grp('lid-hinge', [lidMesh, under, seal, press, knob], [0, H + 0.002, -R1]);
  const hinge = K.mesh(new T.CylinderGeometry(0.01, 0.01, 0.06, 16).rotateZ(PI / 2), chrome, 'hinge', [0, H, -R1 - 0.004]);
  const pedal = K.grp('pedal', [K.mesh(K.box(0.085, 0.014, 0.05, 0.006), chrome, 'pedal', [0, 0, 0.025])], [0, 0.03, R0 + 0.004]);
  const ballG = new T.IcosahedronGeometry(0.054, 1), pa = ballG.attributes.position, rr = K.rng(77), jit = {}, tv = new T.Vector3();
  for (let i = 0; i < pa.count; i++) { tv.fromBufferAttribute(pa, i); const key = tv.x.toFixed(4) + ',' + tv.y.toFixed(4) + ',' + tv.z.toFixed(4); if (!(key in jit)) jit[key] = 0.8 + 0.32 * rr(); pa.setXYZ(i, tv.x * jit[key], tv.y * jit[key], tv.z * jit[key]); }
  ballG.computeVertexNormals();
  const ball = K.mesh(ballG, M.matte(0xf4f1ea, 0.75, { flatShading: true }), 'paper-ball');
  const pf = K.puff({ n: 7, seed: 41, c: 0xb9b2a6, size: 0.1, up: 0.16, w: 0.3, life: 0.6, op: 0.5, at: [0, H + 0.01, 0] });
  const ring = ringN(K, 0x3a3f46, { r0: 0.13, r1: 0.4, op: 0.4, flat: true, at: [0, 0.004, 0] });
  const gl = K.sweep(0xffffff, 0.2), tw = K.star(0xffffff, 0.12, 0);
  const can = K.grp('can', [body, inner, floorIn, rim, band, lid, hinge, pedal]);
  const root = K.grp('trash-root', [can, ball, pf, ring, gl, tw]);
  return { root, update(t, p, v) {
    pedal.rotation.x = 0.35 * E.out(K.seg(p, 0, 0.06)) * (1 - E.out(K.seg(p, 0.44, 0.5)));
    const open = E.back(K.seg(p, 0.05, 0.17), 2) * (1 - E.in(K.seg(p, 0.44, 0.5)));
    lid.rotation.x = -1.45 * open - 0.1 * Math.abs(K.wob(p, 0.5, 0.74, 2.5));
    const k = K.seg(p, 0.1, 0.36), f = E.in2(K.seg(p, 0.36, 0.42));
    ball.visible = p > 0.1 && p < 0.47;
    if (p <= 0.36) ball.position.set(K.lerp(-0.42, 0, k), K.lerp(0.62, H + 0.03, k) + 0.24 * k * (1 - k), K.lerp(0.08, 0, k)); else ball.position.set(0, K.lerp(H + 0.03, 0.07, f), 0);
    ball.rotation.set(9 * k, 0, -7 * k);
    const thunk = K.bump(p, 0.41, 0.48), slam = K.bump(p, 0.49, 0.56);
    can.scale.set(1 + 0.03 * thunk + 0.025 * slam, 1 - 0.05 * thunk - 0.04 * slam, 1 + 0.03 * thunk + 0.025 * slam);
    pf.at((p - 0.42) * 3.2); ring.at(K.seg(p, 0.5, 0.72));
    if (slam > 0.2) v.shake = [0.007 * slam * Math.sin(t * 85), 0.004 * slam];
    gl.at(K.seg(p, 0.62, 0.82), [-0.07, H - 0.03, R1 + 0.012], [0.03, 0.05, R0 + 0.014]);
    tw.position.set(0, H + 0.07, 0.01); tw.material.opacity = 0.9 * K.bump(p, 0.84, 0.98); tw.material.rotation = t;
  } };
} });

// Puzzle cube: the cube scrambles itself with three quick twists, pauses as if thinking, then solves in reverse; when the
// last layer clicks home the faces flash, it hops and spins once with a glow, chips and a ring, and a glint crosses it
def('cube', { name: 'Puzzle cube', group: 'idea', dur: 3.2, emotion: 'twists, solves', fit: [0.31, 0.22, 0.34], yaw: -0.62, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const S = 0.084, B = 0.079, CY = 0.2;
  const bodyM = M.gloss(0x1d1a17, { roughness: 0.25 });
  const FACE = { px: 0xd93a2b, nx: 0xf07a2a, py: 0xf4f4f0, ny: 0xf2c200, pz: 0x1f9d55, nz: 0x1f5fd0 }, sm = {};
  Object.keys(FACE).forEach((k) => { sm[k] = M.gloss(FACE[k], { roughness: 0.12, emissive: new T.Color(FACE[k]), emissiveIntensity: 0 }); });
  const stG = K.box(0.064, 0.064, 0.006, 0.012), bodyG = K.box(B, B, B, 0.012), o = B / 2 + 0.0016, cubies = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    const g = K.grp('cubie', [K.mesh(bodyG, bodyM, 'cubie-body')]), add = (key, pos, rot) => g.add(K.mesh(stG, sm[key], 'sticker', pos, rot));
    if (x === 1) add('px', [o, 0, 0], [0, PI / 2, 0]); if (x === -1) add('nx', [-o, 0, 0], [0, -PI / 2, 0]);
    if (y === 1) add('py', [0, o, 0], [-PI / 2, 0, 0]); if (y === -1) add('ny', [0, -o, 0], [PI / 2, 0, 0]);
    if (z === 1) add('pz', [0, 0, o], null); if (z === -1) add('nz', [0, 0, -o], [0, PI, 0]);
    g.home = new T.Vector3(x * S, y * S, z * S); cubies.push(g);
  }
  const AX = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
  const SCR = [['x', 1, -1], ['y', 1, 1], ['z', 1, -1]], MOVES = SCR.concat(SCR.slice().reverse().map(([a, l, d]) => [a, l, -d]));
  const TIMES = [0.05, 0.12, 0.19, 0.29, 0.36, 0.43].map((s) => [s, s + 0.06]);
  const spin = K.grp('cube-spin', cubies), cube = K.grp('cube', [spin], [0, CY, 0]);
  const halo = soft(K, 0xffe7a3, 0.5, 0); halo.position.set(0, CY, -0.06);
  const ch = chips(K, { n: 14, seed: 23, at: [0, CY + 0.13, 0], v: 0.95, spread: 1.4, size: 0.013, life: 0.8 });
  const ring = ringN(K, 0xf2b705, { r0: 0.12, r1: 0.4, op: 0.5, flat: true, at: [0, 0.004, 0] });
  const gl = K.sweep(0xffffff, 0.2);
  const root = K.grp('cube-root', [halo, cube, ch, ring, gl]);
  const q = new T.Quaternion();
  return { root, update(t, p) {
    cubies.forEach((c) => { c.position.copy(c.home); c.quaternion.identity(); });
    MOVES.forEach(([a, l, d], j) => { const f = E.back(K.seg(p, TIMES[j][0], TIMES[j][1]), 1.3); if (f <= 0) return; q.setFromAxisAngle(AX[a], d * (PI / 2) * f); cubies.forEach((c) => { if (Math.round(c.position[a] / S) === l) { c.position.applyQuaternion(q); c.quaternion.premultiply(q); } }); });
    const click = TIMES.reduce((s, [, e]) => s + K.bump(p, e - 0.005, e + 0.03), 0), think = K.bump(p, 0.245, 0.295);
    const pre = K.bump(p, 0.49, 0.53), hop = K.bump(p, 0.52, 0.68), land = K.bump(p, 0.67, 0.73);
    cube.position.y = CY + 0.075 * hop; cube.scale.set(1 + 0.04 * pre + 0.04 * land, 1 + 0.012 * click - 0.07 * pre + 0.05 * hop - 0.07 * land, 1 + 0.04 * pre + 0.04 * land);
    spin.rotation.set(0.1 * think, 2 * PI * E.io(K.seg(p, 0.52, 0.72)), -0.06 * think);
    Object.keys(sm).forEach((k) => { sm[k].emissiveIntensity = 0.45 * K.bump(p, 0.48, 0.64); });
    halo.material.opacity = 0.75 * K.bump(p, 0.47, 0.82); halo.scale.setScalar(0.42 + 0.12 * hop);
    ch.at((p - 0.5) * 3); ring.at(K.seg(p, 0.68, 0.9));
    gl.at(K.seg(p, 0.76, 0.92), [-0.13, CY + 0.12, 0.14], [0.12, CY - 0.1, 0.14]);
  } };
} });

// Prism: the lamp clicks off, flickers back on and throws a white beam across the dark optics bench; the beam strikes the
// glass prism (a flash and a glint) and fans out into red, orange, yellow, green, blue and violet, which land one by one on
// the white card as bright bands; the card pops and the rainbow shimmers
def('prism', { name: 'Prism', group: 'idea', dur: 3.2, emotion: 'splits light', fit: [0.4, 0.12, 0.5], yaw: 0.35, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const BY = 0.045, LY = 0.11, PH = 0.17;
  const bench = K.mesh(K.box(0.76, BY, 0.36, 0.02), M.gloss(0x141b2e, { roughness: 0.3, clearcoat: 0.6 }), 'bench', [0.02, BY / 2, -0.02]);
  const lampBody = K.mesh(new T.CylinderGeometry(0.034, 0.04, 0.11, 32).rotateZ(PI / 2), M.gloss(0x2a2622, { roughness: 0.25 }), 'lamp', [-0.29, LY, 0]);
  const lampRim = K.mesh(new T.TorusGeometry(0.034, 0.006, 10, 40).rotateY(PI / 2), M.metal(0xdfe4ea, 0.2), 'lamp-rim', [-0.234, LY, 0]);
  const lensM = M.emit(0xfff3d6, 0, 0x6b6b6b), lens = K.mesh(new T.CircleGeometry(0.03, 32).rotateY(PI / 2), lensM, 'lens', [-0.233, LY, 0]);
  const lampStand = K.mesh(new T.CylinderGeometry(0.008, 0.012, LY - BY, 12), M.metal(0xdfe4ea, 0.25), 'lamp-stand', [-0.29, (LY + BY) / 2, 0]);
  const prism = K.mesh(extKeep(K, poly(T, [[0, -0.11], [-0.095, 0.055], [0.095, 0.055]]), PH, 0.006, 3, 4).rotateX(-PI / 2), M.glass(0xd8ecff, { opacity: 0.34, envMapIntensity: 3 }), 'prism', [0, BY + PH / 2, 0]);
  prism.renderOrder = 3;
  const beamG = (w) => { const a = new T.PlaneGeometry(1, w).translate(0.5, 0, 0), b = new T.PlaneGeometry(1, w).translate(0.5, 0, 0).rotateX(-PI / 2); return [a, b]; };
  const beam = (c, w, from, to, name, nb) => { const [ga, gb] = beamG(w), m = nb ? new T.MeshBasicMaterial({ name: 'light', color: c, transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide }) : M.add(c, 0.9), g = K.grp(name || 'beam', [K.mesh(ga, m, 'beam-v'), K.mesh(gb, m, 'beam-h')], [from[0], LY, from[1]]); g.rotation.y = Math.atan2(-(to[1] - from[1]), to[0] - from[0]); g.len = Math.hypot(to[0] - from[0], to[1] - from[1]); g.m = m; return g; };
  const L0 = [-0.231, 0], E1 = [-0.0633, 0], E2 = [0.0633, 0];
  const wIn = beam(0xfff3d6, 0.022, L0, E1, 'white-beam'), wMid = beam(0xfff3d6, 0.02, E1, E2, 'inner-beam');
  const COLS = [0xff3b30, 0xff9500, 0xffd60a, 0x34c759, 0x0a84ff, 0xaf52de], PHI = COLS.map((c, i) => 0.2 + 0.08 * i);
  const mid = 0.4, S0 = [E2[0] + 0.25 * Math.cos(mid), E2[1] - 0.25 * Math.sin(mid)], TAU = [Math.sin(mid), Math.cos(mid)];
  const hit = PHI.map((ph) => { const dx = Math.cos(ph), dz = -Math.sin(ph), det = -dx * TAU[1] + dz * TAU[0], rx = S0[0] - E2[0], rz = S0[1] - E2[1], a = (-rx * TAU[1] + rz * TAU[0]) / det; return [E2[0] + a * dx, E2[1] + a * dz]; });
  const fans = COLS.map((c, i) => beam(c, 0.018, E2, hit[i], 'colour-beam', true));
  const nrm = [-Math.cos(mid), Math.sin(mid)], ry = Math.atan2(nrm[0], nrm[1]);
  const card = K.mesh(K.box(0.3, 0.13, 0.008, 0.012), M.gloss(0xfbf8f1, { roughness: 0.3 }), 'card', [S0[0] - nrm[0] * 0.005, BY + 0.062, S0[1] - nrm[1] * 0.005]); card.rotation.y = ry;
  const bands = COLS.map((c, i) => { const m = K.mesh(new T.PlaneGeometry(0.036, 0.09), new T.MeshBasicMaterial({ name: 'band', color: c, transparent: true, opacity: 0, depthWrite: false }), 'band', [hit[i][0] + nrm[0] * 0.0012, LY - 0.002, hit[i][1] + nrm[1] * 0.0012]); m.rotation.y = ry; return m; });
  const lampGlow = K.glow(0xffe2a8, 0.18, 0); lampGlow.position.set(-0.225, LY, 0);
  const flash = K.glow(0xffffff, 0.3, 0); flash.position.set(0, LY + 0.02, 0);
  const gl = K.sweep(0xffffff, 0.18), tw = K.star(0xffffff, 0.12, 0); tw.position.set(S0[0] + TAU[0] * 0.14, BY + 0.135, S0[1] + TAU[1] * 0.14);
  const root = K.grp('prism-root', [bench, lampStand, lampBody, lampRim, lens, lampGlow, wIn, wMid, ...fans, card, ...bands, prism, flash, gl, tw]);
  return { root, update(t, p) {
    const off = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.05)) : -1;
    const on = off >= 0 ? off : Math.min(1, K.seg(p, 0.08, 0.1)) * (1 - 0.75 * K.bump(p, 0.105, 0.125));
    lensM.emissiveIntensity = 2.2 * on; lampGlow.material.opacity = 0.8 * on;
    const kw = off >= 0 ? off : E.in2(K.seg(p, 0.13, 0.27)), kin = off >= 0 ? off : K.seg(p, 0.27, 0.3);
    wIn.scale.x = Math.max(0.001, wIn.len * kw); wIn.visible = kw > 0.01; wMid.scale.x = Math.max(0.001, wMid.len * kin); wMid.visible = kin > 0.01;
    fans.forEach((b, i) => { const k = off >= 0 ? off : E.out(K.seg(p, 0.3 + 0.025 * i, 0.42 + 0.025 * i)); b.scale.x = Math.max(0.001, b.len * k); b.visible = k > 0.01; b.m.opacity = 0.85 + 0.15 * Math.sin(t * 6 + i); });
    bands.forEach((m, i) => { m.material.opacity = 0.95 * (off >= 0 ? off : K.seg(p, 0.41 + 0.025 * i, 0.45 + 0.025 * i)); });
    flash.material.opacity = 0.9 * K.bump(p, 0.27, 0.38); flash.scale.setScalar(0.24 + 0.2 * K.seg(p, 0.27, 0.38));
    const pop = K.bump(p, 0.56, 0.66); card.scale.set(1 + 0.05 * pop, 1 + 0.08 * pop, 1);
    gl.at(K.seg(p, 0.64, 0.82), [-0.05, BY + PH - 0.01, 0.04], [0.05, BY + 0.02, 0.04]);
    tw.material.opacity = 0.9 * K.bump(p, 0.84, 0.98); tw.material.rotation = t;
  } };
} });

})();
