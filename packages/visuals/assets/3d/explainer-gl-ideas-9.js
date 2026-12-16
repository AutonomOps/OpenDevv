// explainer-gl-ideas-9.js: new ideas 61-70: seesaw, pulse, wifi, snowflake, leaf, roots, paperclip, screw, package, arrow.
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
const ringN = (K, c, o = {}) => { const { T } = K; const m = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 96), new T.MeshBasicMaterial({ name: 'ring', color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); if (o.flat) m.rotation.x = -PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.05, o.r1 || 0.3, K.E.out(k))); m.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; m.at(-1); return m; };
const chips = (K, o) => K.bits(Object.assign({ n: 12, seed: 5, geo: new K.T.OctahedronGeometry(1, 0), mat: [K.M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new K.T.Color(0xffb800), emissiveIntensity: 0.5 }), K.M.gloss(0xffffff, { roughness: 0.1, emissive: new K.T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.8, spread: 1.2, g: -1.6, size: 0.014, life: 0.8, spin: 10 }, o));
// A tube whose visible part is the range [a, b] of its length (0..1). Tube indices run along the path, so a draw range
// on whole segments reveals or hides a stretch of it.
const tubeR = (K, curve, r, mat, seg, rs, name) => { const g = new K.T.TubeGeometry(curve, seg, r, rs, false), m = K.mesh(g, mat, name || 'tube'); m.curve = curve; m.setRange = (a, b) => { const i0 = Math.floor(seg * Math.max(0, Math.min(1, a))), i1 = Math.floor(seg * Math.max(0, Math.min(1, b))); m.visible = i1 > i0; g.setDrawRange(i0 * rs * 6, Math.max(0, i1 - i0) * rs * 6); }; return m; };
const crv = (K, pts, type, ten) => new K.T.CatmullRomCurve3(pts.map((q) => new K.T.Vector3(q[0], q[1], q[2] || 0)), false, type || 'catmullrom', ten == null ? 0.5 : ten);

// Seesaw: a TIME block sits on one end, a SPACE block on the other. SPACE swells, the plank tips and its end thumps the
// ground; then TIME swells and the plank swings the other way with a second thump; both shrink back and the plank rocks
// to level: the trade-off swing
def('seesaw', { name: 'Seesaw', group: 'idea', dur: 3.2, emotion: 'tips back and forth', fit: [0.38, 0.2, 0.14], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const PY = 0.135, TM = 0.46;
  const fulcrum = K.mesh(extKeep(K, poly(T, [[-0.075, 0], [0.075, 0], [0.02, 0.122], [-0.02, 0.122]]), 0.11, 0.008, 3, 4), M.gloss(0xd93a2b, { roughness: 0.2 }), 'fulcrum');
  const chrome = M.metal(0xdfe4ea, 0.2);
  const pin = K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.13, 20).rotateX(PI / 2), chrome, 'pivot-pin', [0, PY, 0]);
  const plank = K.mesh(K.box(0.64, 0.024, 0.11, 0.01), M.gloss(0xf2b705, { roughness: 0.22 }), 'plank', [0, 0.026, 0]);
  const handles = [-1, 1].map((sd) => K.mesh(new T.TorusGeometry(0.03, 0.0055, 10, 24, PI).rotateY(PI / 2), chrome, 'handle', [sd * 0.12, 0.038, 0]));
  const block = (txt, col, x) => { const g = K.box(0.1, 0.1, 0.1, 0.018); g.translate(0, 0.05, 0); const m = M.gloss(col, { roughness: 0.18, emissive: new T.Color(col), emissiveIntensity: 0 }); const d = K.decal(K.label(txt, { w: 256, h: 128, size: txt.length > 4 ? 60 : 72, color: '#ffffff', weight: 900, font: SANS }), 0.094, 0.047, 'label'); d.position.set(0, 0.05, 0.0508); const b = K.grp('weight', [K.mesh(g, m, 'weight-block'), d], [x, 0.038, 0]); b.m = m; return b; };
  const L = block('TIME', 0x2f6fe0, -0.235), R = block('SPACE', 0xf07a2a, 0.235);
  const beam = K.grp('seesaw-beam', [plank, ...handles, L, R], [0, PY, 0]);
  const cx = 0.32 * Math.cos(TM);
  const pR = K.puff({ n: 6, seed: 12, c: 0xb9ab95, size: 0.09, up: 0.08, w: 0.35, life: 0.55, op: 0.5, at: [cx, 0.01, 0] }), pL = K.puff({ n: 6, seed: 13, c: 0xb9ab95, size: 0.09, up: 0.08, w: 0.35, life: 0.55, op: 0.5, at: [-cx, 0.01, 0] });
  const rR = ringN(K, 0x9a8a72, { r0: 0.02, r1: 0.16, op: 0.5, flat: true, at: [cx, 0.004, 0] }), rL = ringN(K, 0x9a8a72, { r0: 0.02, r1: 0.16, op: 0.5, flat: true, at: [-cx, 0.004, 0] });
  const gl = K.sweep(0xffffff, 0.2);
  const root = K.grp('seesaw', [fulcrum, pin, beam, pR, pL, rR, rL, gl]);
  const th = (p, t) => {
    if (p < 0.12) return 0.022 * Math.sin(t * 40) * K.bump(p, 0.02, 0.12);
    if (p < 0.3) return -TM * E.in2(K.seg(p, 0.12, 0.3));
    if (p < 0.38) return -TM + 0.035 * K.bump(p, 0.3, 0.36);
    if (p < 0.52) return K.lerp(-TM, TM, E.io(K.seg(p, 0.38, 0.52)));
    if (p < 0.56) return TM - 0.035 * K.bump(p, 0.52, 0.56);
    const k = K.seg(p, 0.56, 0.95); return TM * Math.cos(k * PI * 2.5) * Math.pow(1 - k, 2);
  };
  return { root, update(t, p, v) {
    beam.rotation.z = th(p, t);
    const sR = 1 + 0.42 * E.back(K.seg(p, 0.1, 0.2), 2) - 0.42 * E.out(K.seg(p, 0.36, 0.46)), sL = 1 + 0.42 * E.back(K.seg(p, 0.36, 0.46), 2) - 0.42 * E.out(K.seg(p, 0.6, 0.72));
    R.scale.setScalar(Math.max(0.05, sR)); L.scale.setScalar(Math.max(0.05, sL));
    R.m.emissiveIntensity = 0.3 * K.bump(p, 0.1, 0.36); L.m.emissiveIntensity = 0.3 * K.bump(p, 0.36, 0.62);
    pR.at((p - 0.3) * 3.2); pL.at((p - 0.52) * 3.2); rR.at(K.seg(p, 0.3, 0.48)); rL.at(K.seg(p, 0.52, 0.7));
    const hit = K.bump(p, 0.295, 0.34) + K.bump(p, 0.515, 0.56); if (hit > 0.15) v.shake = [0.006 * hit * Math.sin(t * 80), 0.004 * hit];
    gl.at(K.seg(p, 0.8, 0.95), [-0.3, PY + 0.04, 0.06], [0.3, PY + 0.04, 0.06]);
  } };
} });

// Heartbeat line: on a dark status screen the old trace dims, and a bright head sweeps across drawing a fresh one; at each
// spike the screen flashes, a ring pulses out and the red LIVE dot blinks: the system is alive and running
def('pulse', { name: 'Heartbeat line', group: 'idea', dur: 3, emotion: 'pulses', fit: [0.34, 0.29, 0.08], yaw: -0.28, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const W = 0.56, H = 0.32, Z = 0.014;
  const screenM = M.gloss(0x0f1626, { roughness: 0.28, clearcoat: 0.6, emissive: new T.Color(0x1d6b46), emissiveIntensity: 0 });
  const screen = K.mesh(K.box(W, H, 0.05, 0.08), screenM, 'screen', [0, 0, -0.03]);
  const bezel = K.mesh(K.box(W + 0.026, H + 0.026, 0.036, 0.09), M.metal(0xd6dce4, 0.3), 'bezel', [0, 0, -0.045]);
  const gtex = K.canvasTex(512, 292, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(80,220,150,0.10)'; g.lineWidth = 2; for (let x = 32; x < w; x += 32) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, h - 10); g.stroke(); } for (let y = 26; y < h; y += 32) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); } });
  const grid = K.mesh(new T.PlaneGeometry(W - 0.05, H - 0.05), new T.MeshBasicMaterial({ name: 'screen-grid', map: gtex, transparent: true, depthWrite: false }), 'grid', [0, 0, -0.0045]);
  const BEAT = [[0, 0], [0.018, 0.014], [0.034, 0], [0.05, 0], [0.058, -0.026], [0.072, 0.12], [0.086, -0.062], [0.098, 0], [0.128, 0.026], [0.156, 0]];
  const P = [[-0.245, 0]]; [-0.205, 0.035].forEach((b) => BEAT.forEach(([x, y]) => P.push([b + x, y]))); P.push([0.245, 0]);
  const pts = P.map(([x, y]) => [x, y - 0.035, Z]), curve = crv(K, pts, 'catmullrom', 0.04);
  let acc = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(acc); }
  const UR = [6, 16].map((i) => cum[i] / acc), PK = [6, 16].map((i) => pts[i]);
  const newM = M.emit(0x22c46b, 0.8, 0x1f9d55), oldM = M.emit(0x2fd27a, 0.25, 0x174d33);
  const fresh = tubeR(K, curve, 0.0085, newM, 300, 10, 'trace'), old = tubeR(K, curve, 0.0085, oldM, 300, 10, 'old-trace');
  const head = K.mesh(new T.SphereGeometry(0.014, 20, 14), M.emit(0xd8ffe9, 2.4, 0xd8ffe9), 'trace-head'), hg = K.glow(0x5dffa8, 0.12, 0);
  const rings = PK.map(([x, y]) => K.ring(0x5dffa8, { flat: false, r0: 0.02, r1: 0.14, op: 0.9, at: [x, y + 0.02, Z + 0.004] }));
  const liveM = M.emit(0xff3b30, 0.6, 0xff3b30), dot = K.mesh(new T.SphereGeometry(0.012, 18, 12), liveM, 'live-dot', [-W / 2 + 0.05, H / 2 - 0.045, 0.006]);
  const live = K.mesh(new T.PlaneGeometry(0.075, 0.028), new T.MeshBasicMaterial({ name: 'live-label', map: K.label('LIVE', { w: 256, h: 96, size: 72, color: '#ffffff', weight: 900, font: SANS }), transparent: true, depthWrite: false }), 'live-label', [-W / 2 + 0.105, H / 2 - 0.045, -0.004]);
  const face = K.grp('pulse-screen', [bezel, screen, grid, old, fresh, head, hg, ...rings, dot, live], [0, 0.29, 0]);
  const root = K.grp('pulse', [face]);
  const PR = UR.map((u) => 0.08 + u * 0.84);
  return { root, update(t, p) {
    let u = 1;
    if (p < 0.08) { fresh.setRange(0, 1); old.setRange(0, 0); newM.emissiveIntensity = K.lerp(0.8, 0.25, E.in(K.seg(p, 0, 0.08))); u = -1; }
    else { u = K.seg(p, 0.08, 0.92); newM.emissiveIntensity = 0.8; fresh.setRange(0, u); old.setRange(u + 0.05, 1); }
    const on = u >= 0 && u < 1; head.visible = on; hg.visible = on;
    if (on) { curve.getPointAt(u, head.position); hg.position.copy(head.position); hg.material.opacity = 0.9; }
    let beat = 0; PR.forEach((pr, i) => { const b = K.bump(p, pr - 0.01, pr + 0.1); beat = Math.max(beat, b); rings[i].at(K.seg(p, pr, pr + 0.16)); });
    screenM.emissiveIntensity = 0.5 * beat; head.scale.setScalar(1 + 0.8 * beat); hg.scale.setScalar(0.12 + 0.12 * beat);
    liveM.emissiveIntensity = 0.6 + 2.2 * beat; dot.scale.setScalar(1 + 0.5 * beat);
    face.scale.setScalar(1 + 0.012 * beat);
  } };
} });

// Wi-Fi: the arcs go dark (no signal), a scan ripples outward twice as it searches, then the dot and the three arcs lock on
// one after another with a pop; a signal ring spreads, a green check pops up beside it, and a glint crosses the arcs
def('wifi', { name: 'Wi-Fi', group: 'idea', dur: 3, emotion: 'arcs light up', fit: [0.31, 0.2, 0.06], yaw: -0.22, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.05, A0 = PI / 4, A1 = (3 * PI) / 4;
  const arcPts = (r, w) => { const pts = [], ro = r + w / 2, ri = r - w / 2, h = w / 2, N = 40, NC = 10;
    for (let i = 0; i <= N; i++) { const a = A0 + ((A1 - A0) * i) / N; pts.push([ro * Math.cos(a), ro * Math.sin(a)]); }
    for (let i = 1; i < NC; i++) { const a = A1 + (PI * i) / NC; pts.push([r * Math.cos(A1) + h * Math.cos(a), r * Math.sin(A1) + h * Math.sin(a)]); }
    for (let i = 0; i <= N; i++) { const a = A1 - ((A1 - A0) * i) / N; pts.push([ri * Math.cos(a), ri * Math.sin(a)]); }
    for (let i = 1; i < NC; i++) { const a = A0 + PI + (PI * i) / NC; pts.push([r * Math.cos(A0) + h * Math.cos(a), r * Math.sin(A0) + h * Math.sin(a)]); }
    return pts; };
  const grey = new T.Color(0xc5ccd6), blue = new T.Color(0x1f6fe0);
  const mats = [0, 1, 2, 3].map(() => M.gloss(0x1f6fe0, { roughness: 0.16, emissive: new T.Color(0x4aa3ff), emissiveIntensity: 0 }));
  const arcs = [0, 1, 2].map((i) => K.mesh(extKeep(K, poly(T, arcPts(0.105 + 0.08 * i, 0.04)), 0.05, 0.008, 4, 8), mats[i + 1], 'signal-arc'));
  const dot = K.mesh(new T.SphereGeometry(0.036, 32, 24), mats[0], 'signal-dot');
  const parts = [dot, ...arcs], sym = K.grp('wifi-symbol', parts, [0, CY + 0.04, 0]);
  const ring = ringN(K, 0x1f6fe0, { r0: 0.06, r1: 0.44, op: 0.5, at: [0, CY + 0.06, -0.01] });
  const ckM = M.gloss(0x1f9d55, { roughness: 0.18 }), tick = K.mesh(K.tube([[-0.02, 0.0, 0], [-0.006, -0.015, 0], [0.022, 0.016, 0]], 0.0065, 24, 8), M.gloss(0xffffff, { roughness: 0.2 }), 'check', [0, 0, 0.016]);
  const badge = K.grp('connected-badge', [K.mesh(new T.CylinderGeometry(0.042, 0.042, 0.022, 36).rotateX(PI / 2), ckM, 'badge'), tick], [0.205, CY + 0.31, 0.02]);
  const gl = K.sweep(0xffffff, 0.2);
  const root = K.grp('wifi', [sym, ring, badge, gl]);
  return { root, update(t, p) {
    const off = p < 0.09 ? E.in(K.seg(p, 0, 0.08)) : 1;
    parts.forEach((m, i) => {
      let lit = p < 0.09 ? 1 - off : 0;
      if (p >= 0.09) { let scan = 0; for (let c = 0; c < 2; c++) { const s0 = 0.1 + 0.13 * c + 0.03 * i; scan = Math.max(scan, 0.55 * K.bump(p, s0, s0 + 0.08)); } lit = Math.max(scan, E.out(K.seg(p, 0.4 + 0.04 * i, 0.46 + 0.04 * i))); }
      mats[i].color.lerpColors(grey, blue, lit); mats[i].emissiveIntensity = lit * (0.12 + 0.3 * K.bump(p, 0.4, 0.8));
      const pop = K.bump(p, 0.4 + 0.04 * i, 0.5 + 0.04 * i); m.scale.setScalar(1 + 0.12 * pop);
    });
    ring.at(K.seg(p, 0.54, 0.78));
    const b = E.back(K.seg(p, 0.56, 0.64), 2.2) * (1 - E.in(K.seg(p, 0.84, 0.94))); badge.scale.setScalar(Math.max(0.001, b)); badge.visible = b > 0.002; badge.rotation.y = 0.3 * (1 - K.seg(p, 0.56, 0.7));
    gl.at(K.seg(p, 0.66, 0.82), [-0.2, CY + 0.32, 0.04], [0.2, CY + 0.12, 0.04]);
  } };
} });

// Snowflake: the old flake melts into a speck, cold mist curls, and a new crystal grows: a hexagon seed, six arms shooting
// out, side branches sprouting at sixty degrees and gem tips forming; complete, it flashes, sheds frost sparkles and
// turns once to catch the light
def('snowflake', { name: 'Snowflake', group: 'idea', dur: 3.2, emotion: 'crystallizes', fit: [0.29, 0.31, 0.05], yaw: -0.2, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.31, ARM = 0.2;
  const iceM = M.gloss(0x5cb8ff, { roughness: 0.07, metalness: 0.1, emissive: new T.Color(0x2a7fd6), emissiveIntensity: 0.12 }), tipM = M.gloss(0xe8f6ff, { roughness: 0.04, emissive: new T.Color(0xbfe6ff), emissiveIntensity: 0.35 });
  const prism = (len, r) => { const g = new T.CylinderGeometry(r, r, len, 6); g.translate(0, len / 2, 0); return g; };
  const arms = [];
  for (let i = 0; i < 6; i++) {
    const a = K.grp('arm'); a.rotation.z = (i * PI) / 3;
    const main = K.mesh(prism(ARM, 0.0135), iceM, 'arm-spine');
    const br = [[0.4, 0.078], [0.68, 0.056]].flatMap(([at, len]) => [-1, 1].map((sd) => { const b = K.grp('branch', [K.mesh(prism(len, 0.0095), iceM, 'branch')], [0, ARM * at, 0]); b.rotation.z = (sd * PI) / 3; b.at = at; return b; }));
    const tip = K.mesh(new T.OctahedronGeometry(0.022, 0), tipM, 'tip', [0, ARM, 0]);
    a.add(main, ...br, tip); a.main = main; a.br = br; a.tip = tip; arms.push(a);
  }
  const hub = K.mesh(new T.CylinderGeometry(0.048, 0.048, 0.02, 6).rotateX(PI / 2), iceM, 'hub'), core = K.mesh(new T.OctahedronGeometry(0.026, 0), tipM, 'core', [0, 0, 0.012]);
  const flake = K.grp('flake', [hub, core, ...arms], [0, CY, 0]);
  const halo = soft(K, 0x9fd3ff, 0.62, 0.45); halo.position.set(0, CY, -0.05);
  const mist = K.puff({ n: 8, seed: 71, c: 0xcfe9ff, size: 0.16, up: 0.05, w: 0.4, life: 0.8, op: 0.55, at: [0, CY - 0.04, 0.02] });
  const frost = K.bits({ n: 18, seed: 8, geo: new T.OctahedronGeometry(1, 0), mat: [M.gloss(0xffffff, { roughness: 0.05, emissive: new T.Color(0xffffff), emissiveIntensity: 0.4 }), M.gloss(0x9fd3ff, { roughness: 0.05, emissive: new T.Color(0x9fd3ff), emissiveIntensity: 0.4 })], v: 0.75, spread: 2, g: -0.6, size: 0.011, life: 0.9, spin: 8, at: [0, CY, 0.02], dir: [0, 0, 1] });
  const ring = ringN(K, 0x5cb8ff, { r0: 0.08, r1: 0.42, op: 0.5, at: [0, CY, -0.02] }), tw = K.star(0xffffff, 0.2, 0); tw.position.set(0, CY, 0.04);
  const root = K.grp('snowflake', [halo, flake, mist, frost, ring, tw]);
  return { root, update(t, p) {
    const melt = p < 0.08 ? E.in(K.seg(p, 0, 0.07)) : 0, grow = p >= 0.08;
    flake.scale.setScalar(grow ? 1 + 0.08 * K.bump(p, 0.44, 0.56) : K.lerp(1, 0.08, melt));
    const c = grow ? E.back(K.seg(p, 0.08, 0.18), 2) : 1; hub.scale.setScalar(Math.max(0.001, c)); core.scale.setScalar(Math.max(0.001, c));
    arms.forEach((a, i) => {
      const s = 0.14 + 0.012 * i, km = grow ? E.out(K.seg(p, s, s + 0.2)) : 1; a.main.scale.set(1, Math.max(0.001, km), 1);
      a.br.forEach((b) => { const s0 = s + 0.2 * b.at; const kb = grow ? E.back(K.seg(p, s0, s0 + 0.12), 1.8) : 1; b.scale.set(1, Math.max(0.001, kb), 1); b.visible = kb > 0.002; });
      const kt = grow ? E.back(K.seg(p, s + 0.18, s + 0.28), 2.4) : 1; a.tip.scale.setScalar(Math.max(0.001, kt)); a.tip.position.y = ARM * km; a.tip.rotation.y = t * 1.5;
    });
    flake.rotation.set(0, PI * 2 * E.io(K.seg(p, 0.56, 0.92)), 0.5 * E.io(K.seg(p, 0.08, 0.5)) - 0.5 * (p >= 0.08 ? 1 : 0) + 0.04 * Math.sin(t * 0.8));
    halo.material.opacity = 0.45 + 0.3 * K.bump(p, 0.4, 0.7); mist.at((p - 0.06) * 3.2); frost.at((p - 0.45) * 3.2); ring.at(K.seg(p, 0.45, 0.68));
    tw.material.opacity = K.bump(p, 0.44, 0.6); tw.material.rotation = t; tw.scale.setScalar(0.2 + 0.15 * K.bump(p, 0.44, 0.6));
  } };
} });

// Leaf: a folded green leaf rests on a grassy mound. It trembles, a gust lifts it and tumbles it high, then it drifts down
// the way leaves do, swinging side to side and pausing at each end; it lands softly back in its spot, the grass sways and a
// ring spreads
def('leaf', { name: 'Leaf', group: 'idea', dur: 3.4, emotion: 'drifts down', fit: [0.37, 0.27, 0.42], yaw: -0.2, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const half = new T.Shape(); half.moveTo(0, 0); half.bezierCurveTo(0.075, 0.03, 0.1, 0.14, 0, 0.27); half.closePath();
  const hg = extKeep(K, half, 0.008, 0.003, 3, 32), pa = hg.attributes.position;
  for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); pa.setZ(i, pa.getZ(i) + 0.9 * (y - 0.13) * (y - 0.13)); }
  hg.computeVertexNormals(); hg.translate(0, -0.12, 0);
  const lightM = M.gloss(0xf28a2e, { roughness: 0.22, sheen: 0.4 }), darkM = M.gloss(0xd9541e, { roughness: 0.22, sheen: 0.4 });
  const rH = K.mesh(hg, lightM, 'leaf-half'), lH = K.mesh(hg, darkM, 'leaf-half', null, null, [-1, 1, 1]);
  const rG = K.grp('half-r', [rH]), lG = K.grp('half-l', [lH]); rG.rotation.y = -0.28; lG.rotation.y = 0.28;
  const rib = K.mesh(K.tube([-0.06, -0.12, 0, 0.13, 0.27].map((y) => [0, y - 0.12, 0.9 * (y - 0.13) * (y - 0.13) + 0.004]), 0.0042, 40, 8), M.gloss(0xf6c445, { roughness: 0.3 }), 'midrib');
  const body = K.grp('leaf-body', [rG, lG, rib]); body.scale.setScalar(1.35);
  const leaf = K.grp('leaf', [body]);
  const mound = K.mesh(new T.SphereGeometry(0.2, 48, 16, 0, PI * 2, 0, PI / 2), M.gloss(0x4f9e45, { roughness: 0.35 }), 'mound', [0, 0, 0], null, [1, 0.17, 1]);
  const bladeM = M.gloss(0x3b8a3b, { roughness: 0.3 }), blades = [];
  for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2 + 0.3, r = 0.13 + 0.03 * ((i * 5) % 3) / 2; const b = K.mesh(new T.ConeGeometry(0.008, 0.07 + 0.02 * (i % 3), 6).translate(0, 0.035, 0), bladeM, 'grass', [r * Math.cos(a), 0.018 + 0.01 * (1 - r / 0.2), r * Math.sin(a)]); b.rotation.set(0.15 * Math.sin(a), 0, 0.15 * Math.cos(a)); b.r0 = [b.rotation.x, b.rotation.z]; blades.push(b); }
  const windM = new T.MeshBasicMaterial({ name: 'wind', color: 0x8fb8ec, transparent: true, opacity: 0.85, depthWrite: false });
  const winds = [[0.16, 0.06], [0.3, -0.02]].map(([y, dz]) => tubeR(K, crv(K, [[-0.46, y, dz], [-0.25, y + 0.03, dz], [-0.05, y + 0.05, dz], [0.12, y + 0.09, dz], [0.3, y + 0.16, dz]]), 0.0045, windM, 80, 6, 'gust'));
  const ring = ringN(K, 0xf28a2e, { r0: 0.05, r1: 0.26, op: 0.55, flat: true, at: [0, 0.04, 0] });
  const root = K.grp('leaf-root', [mound, ...blades, leaf, ...winds, ring]);
  const RY = 0.052, RX = -PI / 2 + 0.1;
  return { root, update(t, p, v) {
    let x = 0, y = RY, z = 0, rx = RX, rz = 0, ry = 0.7;
    const trem = K.bump(p, 0.02, 0.13); rz += 0.07 * Math.sin(t * 46) * trem; y += 0.006 * trem;
    if (p >= 0.12 && p < 0.3) { const k = E.out(K.seg(p, 0.12, 0.3)); x = -0.13 * k; y = K.lerp(RY, 0.52, k) + 0.04 * Math.sin(PI * k); rx = RX - 2 * PI * E.io(K.seg(p, 0.12, 0.32)); rz = 0.3 * Math.sin(PI * k); }
    else if (p >= 0.3 && p < 0.86) { const k = K.seg(p, 0.3, 0.86), d = 1 - k; x = -0.13 * d + 0.14 * Math.sin(3 * PI * k) * (1 - 0.5 * k); y = 0.52 - (0.52 - RY) * (k + 0.035 * Math.sin(6 * PI * k)); z = 0.04 * Math.sin(3 * PI * k + 1) * d; rz = 0.55 * Math.cos(3 * PI * k) * d; rx = RX + 0.3 * Math.sin(3 * PI * k) * d; if (p < 0.32) rx = RX - 2 * PI * E.io(K.seg(p, 0.12, 0.32)); }
    const land = K.bump(p, 0.86, 0.93); y += 0.012 * land;
    leaf.position.set(x, y, z); leaf.rotation.set(0, ry, 0); body.rotation.set(rx, 0, rz);
    const sw = K.wob(p, 0.86, 1, 2) * 0.25 + 0.2 * K.bump(p, 0.08, 0.32); blades.forEach((b, i) => { b.rotation.x = b.r0[0] + sw * (i % 2 ? 1 : -1) * 0.6; b.rotation.z = b.r0[1] + sw + 0.03 * Math.sin(t * 2 + i); });
    winds.forEach((m, j) => { const u0 = K.lerp(-0.4, 1.05, K.seg(p, 0.05 + 0.04 * j, 0.3 + 0.04 * j)); m.setRange(u0, u0 + 0.4); });
    ring.at(K.seg(p, 0.86, 1));
    if (v.shadow) { const hgt = Math.max(0, y - RY); v.shadow.scale.setScalar(1 + 0.8 * hgt); v.shadow.material.opacity = 0.5 * (1 - 0.6 * Math.min(1, hgt * 2.2)); v.shadow.position.x = x * 0.6; }
  } };
} });
// Roots: a cut-away soil block behind glass with a sprout on top. The roots pull back, then grow down level by level like
// a tree drawn upside down: a taproot, two branches, four rootlets, each fork popping a pearl node; the sprout perks up with
// every level, the root node at the top glows gold with a ring, and a glint crosses the glass
def('roots', { name: 'Roots', group: 'idea', dur: 3.4, emotion: 'grow down', fit: [0.33, 0.25, 0.1], yaw: -0.3, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const W = 0.42, H = 0.34, D = 0.16, ZF = D / 2, Zr = ZF + 0.0045, TOP = H - 0.006;
  const soil = K.mesh(K.box(W, H, D, 0.025), M.gloss(0x5b3a22, { roughness: 0.5, clearcoat: 0.3 }), 'soil', [0, H / 2, 0]);
  const rr = K.rng(19);
  const stex = K.canvasTex(256, 208, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#4a2e1a'); gr.addColorStop(0.4, '#6b4529'); gr.addColorStop(0.75, '#86603d'); gr.addColorStop(1, '#9c7651'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(' + (rr() < 0.5 ? '40,25,15' : '200,170,130') + ',' + (0.25 + 0.3 * rr()) + ')'; g.beginPath(); g.ellipse(rr() * w, rr() * h, 1.5 + 4 * rr(), 1 + 3 * rr(), rr() * 3, 0, PI * 2); g.fill(); } });
  const face = K.mesh(new T.PlaneGeometry(W - 0.03, H - 0.03), M.matte(0xffffff, 0.8, { map: stex }), 'soil-section', [0, H / 2 - 0.004, ZF + 0.0015]);
  const grass = K.mesh(K.box(W, 0.03, D, 0.012), M.gloss(0x4f9e45, { roughness: 0.3 }), 'grass', [0, H + 0.01, 0]);
  const glass = K.mesh(K.box(W + 0.01, H + 0.04, 0.008, 0.004), M.glass(0xeaf6ff, { opacity: 0.16 }), 'glass', [0, (H + 0.04) / 2, ZF + 0.013]); glass.renderOrder = 5;
  const N0 = [0, TOP], N1 = [0.005, TOP - 0.085], N2 = [[-0.095, TOP - 0.165], [0.1, TOP - 0.16]], N3 = [[-0.145, TOP - 0.26], [-0.05, TOP - 0.272], [0.055, TOP - 0.266], [0.15, TOP - 0.255]];
  const edges = [[N0, N1, 0], [N1, N2[0], 1], [N1, N2[1], 1], [N2[0], N3[0], 2], [N2[0], N3[1], 2], [N2[1], N3[2], 2], [N2[1], N3[3], 2]], RAD = [0.0095, 0.0075, 0.006];
  const rootM = M.gloss(0xf1e3c2, { roughness: 0.3 });
  const tubes = edges.map(([a, b, lv], i) => { const m = tubeR(K, crv(K, [[a[0], a[1], Zr], [(a[0] + b[0]) / 2 + (i % 2 ? 0.012 : -0.012), (a[1] + b[1]) / 2, Zr], [b[0], b[1], Zr]]), RAD[lv], rootM, 40, 10, 'root'); m.lv = lv; return m; });
  const pearlM = M.gloss(0xffffff, { roughness: 0.12 }), goldM = M.gloss(0xffc93c, { roughness: 0.12, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 0 });
  const beads = [[N1, 0.016, 1], [N2[0], 0.013, 2], [N2[1], 0.013, 2], ...N3.map((n) => [n, 0.01, 3])].map(([n, r, lv]) => { const m = K.mesh(new T.SphereGeometry(r, 20, 14), pearlM, 'node', [n[0], n[1], Zr + 0.002]); m.lv = lv; return m; });
  const rootNode = K.mesh(new T.SphereGeometry(0.02, 24, 16), goldM, 'root-node', [N0[0], N0[1] - 0.004, Zr + 0.004]);
  const stem = K.mesh(K.tube([[0, 0, 0], [0.004, 0.04, 0], [-0.004, 0.08, 0], [0, 0.1, 0]], 0.007, 24, 8), M.gloss(0x46a83c, { roughness: 0.3 }), 'stem');
  const lf = new T.Shape(); lf.moveTo(0, 0); lf.bezierCurveTo(0.03, 0.026, 0.06, 0.03, 0.08, 0); lf.bezierCurveTo(0.06, -0.024, 0.03, -0.02, 0, 0);
  const lfG = extKeep(K, lf, 0.006, 0.002, 2, 16), leafM = M.gloss(0x5cc04a, { roughness: 0.25 });
  const leaves = [1, -1].map((sd) => { const g = K.grp('sprout-leaf', [K.mesh(lfG, leafM, 'sprout-leaf')], [0, 0.1, 0]); g.rotation.set(0, sd > 0 ? 0 : PI, 0.35); return g; });
  const sprout = K.grp('sprout', [stem, ...leaves], [0, H + 0.02, 0.02]);
  const ring = ringN(K, 0xffc93c, { r0: 0.02, r1: 0.17, op: 0.75, at: [N0[0], N0[1], Zr + 0.012] });
  const gl = K.sweep(0xffffff, 0.22);
  const root = K.grp('roots-root', [soil, face, grass, ...tubes, ...beads, rootNode, sprout, ring, glass, gl]);
  const LV = [[0.1, 0.24], [0.24, 0.39], [0.39, 0.54]];
  return { root, update(t, p) {
    const back = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.07)) : -1;
    tubes.forEach((m) => { const [a, b] = LV[m.lv]; m.setRange(0, back >= 0 ? back : E.io(K.seg(p, a, b))); });
    beads.forEach((m) => { const e = LV[m.lv - 1][1], s = back >= 0 ? back : E.back(K.seg(p, e - 0.01, e + 0.07), 2.5); m.scale.setScalar(Math.max(0.001, s)); m.visible = s > 0.002; });
    goldM.emissiveIntensity = 0.9 * K.bump(p, 0.55, 0.85); rootNode.scale.setScalar(1 + 0.35 * K.bump(p, 0.55, 0.68)); ring.at(K.seg(p, 0.56, 0.76));
    const wig = LV.reduce((s, [, e]) => s + K.bump(p, e - 0.04, e + 0.06), 0);
    sprout.scale.set(1 - 0.05 * wig, 1 + 0.12 * wig, 1); sprout.rotation.z = 0.05 * Math.sin(t * 2) + 0.12 * K.wob(p, 0.54, 0.9, 2);
    leaves.forEach((l) => { l.rotation.z = 0.35 + 0.25 * wig; });
    gl.at(K.seg(p, 0.72, 0.9), [-W / 2, H, ZF + 0.02], [W / 2, 0.05, ZF + 0.02]);
  } };
} });

// Paper clip: the clip springs off the corner and the back page slips out of line; the clip hovers, its loops open, and it
// slides down over the top edge and snaps shut: the pages jump back into line with a ring and a few chips, and a glint
// runs along the wire
def('paperclip', { name: 'Paper clip', group: 'idea', dur: 3, emotion: 'clips pages together', fit: [0.32, 0.36, 0.06], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const s = 1.55, F = 0.0075, Bk = -0.0105, SW = 0.27, SH = 0.34, TOPY = 0.5, P = [];
  const leg = (x, y0, y1, z0, z1) => { for (let i = 0; i <= 5; i++) P.push([x, K.lerp(y0, y1, i / 5), K.lerp(z0, z1, i / 5)]); };
  const arc = (cx, cy, r, a0, a1, z0, z1) => { for (let i = 1; i < 12; i++) { const a = K.lerp(a0, a1, i / 12); P.push([cx + r * Math.cos(a), cy + r * Math.sin(a), K.lerp(z0, z1, i / 12)]); } };
  leg(0.014, 0.06, 0.16, F, F); arc(0, 0.16, 0.014, 0, PI, F, F); leg(-0.014, 0.16, 0.03, F, F); arc(0.009, 0.03, 0.023, PI, 2 * PI, F, Bk); leg(0.032, 0.03, 0.19, Bk, Bk); arc(0, 0.19, 0.032, 0, PI, Bk, Bk); leg(-0.032, 0.19, 0.05, Bk, Bk);
  const clipM = M.metal(0xe6e9ee, 0.16), curve = crv(K, P.map(([x, y, z]) => [s * x, s * (0.007 - y), z]), 'centripetal');
  const wire = K.mesh(new T.TubeGeometry(curve, 360, 0.0068, 10, false), clipM, 'clip-wire');
  const ends = [0, 1].map((u) => K.mesh(new T.SphereGeometry(0.0068, 12, 10), clipM, 'wire-end', curve.getPointAt(u).toArray()));
  const gl = K.star(0xffffff, 0.12, 0);
  const clipIn = K.grp('clip-spring', [wire, ...ends, gl]), clip = K.grp('clip', [clipIn]);
  const lines = K.canvasTex(256, 324, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(29,26,23,0.75)'; g.fillRect(w * 0.12, h * 0.1, w * 0.46, 12); g.fillStyle = 'rgba(29,26,23,0.28)'; for (let i = 0; i < 11; i++) g.fillRect(w * 0.12, h * (0.2 + i * 0.065), w * (i % 4 === 3 ? 0.48 : 0.76), 7); });
  const print = K.decal(lines, SW - 0.04, SH - 0.05, 'page-print'); print.position.z = 0.0011;
  const front = K.grp('page-front', [K.mesh(K.box(SW, SH, 0.0016, 0.006), M.gloss(0xfdfbf6, { roughness: 0.4, clearcoat: 0.3 }), 'page'), print], [0, TOPY - SH / 2, 0]);
  const back = K.grp('page-back', [K.mesh(K.box(SW, SH, 0.0016, 0.006), M.gloss(0xdfeaf8, { roughness: 0.4, clearcoat: 0.3 }), 'page')], [0, TOPY - SH / 2, -0.0032]);
  const CX = -0.07, CYc = TOPY + 0.0078;
  const ring = ringN(K, 0x8fa3bf, { r0: 0.02, r1: 0.16, op: 0.6, at: [CX, CYc, 0.02] });
  const ch = chips(K, { n: 10, seed: 44, at: [CX, CYc + 0.01, 0.02], dir: [0, 1, 0.5], v: 0.6, spread: 1.2, size: 0.011, life: 0.6 });
  const tw = K.star(0xfff2c0, 0.12, 0); tw.position.set(CX, CYc + 0.012, 0.012);
  const root = K.grp('paperclip', [back, front, clip, ring, ch, tw]);
  return { root, update(t, p, v) {
    const off = E.out(K.seg(p, 0, 0.1)), down = E.in2(K.seg(p, 0.3, 0.42)), lift = p < 0.3 ? off : 1 - down, hov = p >= 0.1 && p < 0.3 ? Math.sin(K.seg(p, 0.1, 0.3) * PI * 2) : 0;
    clip.position.set(CX + 0.03 * lift, CYc + 0.12 * lift + 0.008 * hov, 0.02 * lift);
    clip.rotation.set(0, 0, -0.08 + 0.6 * off * (1 - E.io(K.seg(p, 0.12, 0.3))));
    clipIn.scale.z = 1 + 1.2 * E.out(K.seg(p, 0.2, 0.28)) * (1 - E.back(K.seg(p, 0.42, 0.5), 3));
    const mis = E.out(K.seg(p, 0.02, 0.12)) * (1 - E.out(K.seg(p, 0.42, 0.47)));
    back.position.set(0.035 * mis, TOPY - SH / 2 - 0.022 * mis, -0.0032); back.rotation.z = 0.07 * mis;
    front.rotation.x = -0.04 * K.wob(p, 0.42, 0.7, 2);
    ring.at(K.seg(p, 0.42, 0.62)); ch.at((p - 0.42) * 3);
    const hit = K.bump(p, 0.415, 0.47); if (hit > 0.2) v.shake = [0.004 * hit * Math.sin(t * 80), 0];
    const gk = K.seg(p, 0.55, 0.8); gl.visible = gk > 0 && gk < 1; if (gl.visible) { curve.getPointAt(gk, gl.position); gl.position.z += 0.012; gl.material.opacity = Math.sin(PI * gk); gl.material.rotation = gk * 3; }
    tw.material.opacity = 0.9 * K.bump(p, 0.82, 0.96); tw.material.rotation = t;
  } };
} });

// Screw: the screwdriver backs the screw out in a quick spin, then drives it in: turn after turn it sinks into the wood,
// shavings spit from the hole, and the last quarter turn bites with a strain, a gold ring and a puff; the driver lifts to
// show the flush head with a twinkle and settles back
def('screw', { name: 'Screw', group: 'idea', dur: 3.2, emotion: 'twists in', fit: [0.33, 0.27, 0.18], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const WY = 0.12, PITCH = 0.014, RISE = 0.07;
  const block = K.mesh(K.box(0.44, WY, 0.26, 0.016), M.gloss(0xd9a066, { roughness: 0.42, clearcoat: 0.45 }), 'wood', [0, WY / 2, 0]);
  const rr = K.rng(5);
  const grain = K.canvasTex(512, 300, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 46; i++) { g.strokeStyle = 'rgba(120,70,30,' + (0.1 + 0.2 * rr()) + ')'; g.lineWidth = 1 + 3 * rr(); const y = rr() * h, ph = rr() * 6; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.015 + ph) * 7); g.stroke(); } });
  const top = K.decal(grain, 0.42, 0.24, 'grain-top'); top.rotation.x = -PI / 2; top.position.set(0, WY + 0.0008, 0);
  const side = K.decal(grain, 0.42, 0.1, 'grain-side'); side.position.set(0, WY / 2, 0.1308);
  const hole = K.decal(K.canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(40,22,10,0.95)'); gr.addColorStop(0.55, 'rgba(60,35,15,0.8)'); gr.addColorStop(1, 'rgba(60,35,15,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), 0.06, 0.06, 'hole'); hole.rotation.x = -PI / 2; hole.position.set(0, WY + 0.0012, 0);
  const steel = M.metal(0xdfe4ea, 0.18), slotM = M.gloss(0x2a2622, { roughness: 0.4 });
  const hel = []; for (let i = 0; i <= 200; i++) { const a = (i / 200) * PI * 2 * 5; hel.push([0.0152 * Math.cos(a), -0.008 - (PITCH * a) / (2 * PI), 0.0152 * Math.sin(a)]); }
  const screw = K.grp('screw', [K.mesh(K.lathe([0.034, 0, 0.034, 0.004, 0.03, 0.012, 0.022, 0.016, 0, 0.0168], 48), steel, 'screw-head'), K.mesh(new T.CircleGeometry(0.034, 40).rotateX(PI / 2), steel, 'head-underside'),
    ...[0, PI / 2].map((r) => K.mesh(new T.BoxGeometry(0.046, 0.007, 0.0065), slotM, 'slot', [0, 0.0145, 0], [0, r, 0])),
    K.mesh(new T.CylinderGeometry(0.0115, 0.0115, 0.085, 24).translate(0, -0.0425, 0), steel, 'shank'), K.mesh(new T.TubeGeometry(crv(K, hel), 400, 0.0042, 8, false), steel, 'thread'),
    K.mesh(new T.ConeGeometry(0.0118, 0.026, 24).rotateX(PI).translate(0, -0.098, 0), steel, 'tip')]);
  const red = M.gloss(0xd93a2b, { roughness: 0.18 }), black = M.gloss(0x1d1a17, { roughness: 0.3 });
  const driver = K.grp('screwdriver', [K.mesh(new T.BoxGeometry(0.03, 0.022, 0.006).translate(0, 0.011, 0), steel, 'driver-tip'), K.mesh(new T.BoxGeometry(0.006, 0.022, 0.03).translate(0, 0.011, 0), steel, 'driver-tip'),
    K.mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.15, 20).translate(0, 0.095, 0), steel, 'shaft'), K.mesh(new T.CylinderGeometry(0.017, 0.015, 0.024, 28).translate(0, 0.182, 0), steel, 'ferrule'),
    K.mesh(K.lathe([0.02, 0.194, 0.028, 0.21, 0.031, 0.25, 0.029, 0.3, 0.024, 0.322, 0, 0.326], 40, 30), red, 'handle'),
    ...[0.23, 0.26, 0.29].map((y) => K.mesh(new T.TorusGeometry(0.0305, 0.0028, 8, 40).rotateX(PI / 2), black, 'grip-ring', [0, y, 0]))]);
  const dust = K.bits({ n: 16, seed: 31, geo: new T.BoxGeometry(1, 0.4, 0.6), mat: [M.gloss(0xe0b07a, { roughness: 0.6 }), M.gloss(0xc48d55, { roughness: 0.6 })], v: 0.35, spread: 1.4, g: -2.4, size: 0.008, life: 0.45, spin: 9, delay: 1.3, at: [0, WY + 0.01, 0], floor: WY + 0.003 });
  const pf = K.puff({ n: 6, seed: 9, c: 0xd9b48a, size: 0.07, up: 0.05, w: 0.2, life: 0.6, op: 0.45, at: [0, WY + 0.01, 0], delay: 0.8 });
  const ring = ringN(K, 0xffc93c, { r0: 0.03, r1: 0.18, op: 0.65, flat: true, at: [0, WY + 0.002, 0] });
  const tw = K.star(0xfff2c0, 0.14, 0), gl = K.sweep(0xffffff, 0.16);
  const root = K.grp('screw-root', [block, top, side, hole, screw, driver, dust, pf, ring, tw, gl]);
  return { root, update(t, p, v) {
    const d = p < 0.12 ? RISE * E.out(K.seg(p, 0, 0.1)) : RISE * (1 - E.sm(K.seg(p, 0.12, 0.6)));
    const ang = -((RISE - d) / PITCH) * 2 * PI - (PI / 2) * E.out(K.seg(p, 0.6, 0.67));
    screw.position.y = WY + d; screw.rotation.y = ang;
    const up = E.io(K.seg(p, 0.72, 0.8)) * (1 - E.io(K.seg(p, 0.88, 0.96))), strain = K.bump(p, 0.6, 0.68);
    driver.position.y = WY + d + 0.0125 + 0.035 * up; driver.rotation.set(0.12 * up, ang, 0);
    driver.scale.set(1 + 0.04 * strain, 1 - 0.04 * strain, 1 + 0.04 * strain);
    dust.at((p - 0.14) * 3.2); pf.at((p - 0.2) * 3.2); ring.at(K.seg(p, 0.64, 0.84));
    if (strain > 0.3) v.shake = [0.004 * strain * Math.sin(t * 90), 0];
    tw.position.set(0.02, WY + 0.03, 0.02); tw.material.opacity = 0.9 * K.bump(p, 0.78, 0.9); tw.material.rotation = t;
    gl.at(K.seg(p, 0.66, 0.84), [-0.03, WY + 0.33, 0.04], [0.03, WY + 0.2, 0.04]);
  } };
} });

// Package: the tape peels away and the flaps spring open; a glowing { } block drops inside and lights the box from within;
// the flaps fold shut one after another, a tape roll rolls across sealing the seam, and the box thumps down with a ring
// and a twinkle: encapsulated
def('package', { name: 'Package', group: 'idea', dur: 3.4, emotion: 'folds shut, taped', fit: [0.34, 0.2, 0.42], yaw: -0.5, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const W = 0.3, D = 0.24, H = 0.2, TH = 0.008;
  const kraft = M.gloss(0xc8925a, { roughness: 0.55, clearcoat: 0.25 }), kraftIn = M.gloss(0xa9743f, { roughness: 0.6, clearcoat: 0.1 });
  const walls = [K.mesh(K.box(W, H, TH, 0.003), kraft, 'wall', [0, H / 2, D / 2 - TH / 2]), K.mesh(K.box(W, H, TH, 0.003), kraft, 'wall', [0, H / 2, -D / 2 + TH / 2]), K.mesh(K.box(TH, H, D - 2 * TH, 0.003), kraft, 'wall', [-W / 2 + TH / 2, H / 2, 0]), K.mesh(K.box(TH, H, D - 2 * TH, 0.003), kraft, 'wall', [W / 2 - TH / 2, H / 2, 0]), K.mesh(K.box(W, TH, D, 0.003), kraftIn, 'floor', [0, TH / 2, 0])];
  const flap = (w, d, mat, x, z) => { const m = K.mesh(K.box(w, TH * 0.8, d, 0.003), mat, 'flap'); m.position.set(x, 0, z); return m; };
  const hF = K.grp('flap-front', [flap(W - 0.004, D / 2 - 0.002, kraft, 0, -(D / 2 - 0.002) / 2)], [0, H + 0.011, D / 2]);
  const hB = K.grp('flap-back', [flap(W - 0.004, D / 2 - 0.002, kraft, 0, (D / 2 - 0.002) / 2)], [0, H + 0.011, -D / 2]);
  const hL = K.grp('flap-left', [flap(W / 2 - 0.014, D - 0.02, kraftIn, (W / 2 - 0.014) / 2, 0)], [-W / 2, H + 0.004, 0]);
  const hR = K.grp('flap-right', [flap(W / 2 - 0.014, D - 0.02, kraftIn, -(W / 2 - 0.014) / 2, 0)], [W / 2, H + 0.004, 0]);
  const itemM = M.gloss(0x2f6fe0, { roughness: 0.15, emissive: new T.Color(0x4aa3ff), emissiveIntensity: 0.35 }), brace = K.label('{ }', { w: 256, h: 256, size: 150, color: '#ffffff', weight: 700 });
  const item = K.grp('item', [K.mesh(K.box(0.09, 0.09, 0.09, 0.016), itemM, 'item'), ...[[0, 0, 0.0456, 0], [0, 0.0456, 0, -PI / 2]].map(([x, y, z, rx]) => { const d = K.decal(brace, 0.07, 0.07, 'item-label'); d.position.set(x, y, z); d.rotation.x = rx; return d; })]);
  const glow = soft(K, 0x7fc0ff, 0.36, 0); glow.position.set(0, H + 0.04, 0);
  const TY = H + 0.011 + TH * 0.4 + 0.0022, tapeM = M.gloss(0xc27a1c, { roughness: 0.1, transparent: true, opacity: 0.93 });
  const tape = K.mesh(K.box(1, 0.0035, 0.07, 0.0015).translate(0.5, 0, 0), tapeM, 'tape', [-W / 2, TY, 0]);
  const tab = (x) => K.mesh(K.box(0.0035, 0.06, 0.07, 0.0015), tapeM, 'tape-end', [x, TY - 0.03, 0]);
  const tabL = tab(-W / 2 - 0.002), tabR = tab(W / 2 + 0.002);
  const roll = K.grp('tape-roll', [K.mesh(K.lathe([0.026, -0.035, 0.05, -0.035, 0.05, 0.035, 0.026, 0.035], 48).rotateX(PI / 2), M.gloss(0xd9a441, { roughness: 0.2, side: T.DoubleSide }), 'roll'), K.mesh(new T.CylinderGeometry(0.026, 0.026, 0.072, 24, 1, true).rotateX(PI / 2), M.matte(0xb08a5a, 0.7, { side: T.DoubleSide }), 'roll-core')]);
  const ring = ringN(K, 0xa9743f, { r0: 0.18, r1: 0.42, op: 0.45, flat: true, at: [0, 0.004, 0] });
  const tw = K.star(0xfff2c0, 0.14, 0); tw.position.set(0.06, TY + 0.012, 0.02);
  const box = K.grp('box', [...walls, hL, hR, hF, hB, tape, tabL, tabR]);
  const root = K.grp('package', [box, item, glow, roll, ring, tw]);
  return { root, update(t, p, v) {
    const tk = p < 0.07 ? 1 - E.in(K.seg(p, 0, 0.06)) : E.io(K.seg(p, 0.62, 0.82)), xe = -W / 2 + W * tk;
    tape.scale.x = Math.max(0.0005, W * tk); tape.visible = tabL.visible = tk > 0.002; tabR.visible = tk > 0.995;
    const rs = E.back(K.seg(p, 0.58, 0.63), 2) * (1 - E.in(K.seg(p, 0.82, 0.88))); roll.visible = p > 0.58 && p < 0.88;
    roll.position.set(xe, TY + 0.052 + 0.06 * E.in(K.seg(p, 0.82, 0.88)), 0); roll.rotation.z = -(xe + W / 2) / 0.05; roll.scale.setScalar(Math.max(0.001, rs));
    const open = (a) => E.out(K.seg(p, 0.04 + a, 0.14 + a)), shut = (s) => E.in2(K.seg(p, s, s + 0.08)), bob = (s) => 0.08 * Math.abs(K.wob(p, s + 0.08, s + 0.2, 2));
    hL.rotation.z = 2.4 * open(0) * (1 - shut(0.36)) + bob(0.36); hR.rotation.z = -(2.4 * open(0.02) * (1 - shut(0.4)) + bob(0.4));
    hF.rotation.x = 2.3 * open(0.01) * (1 - shut(0.46)) + bob(0.46); hB.rotation.x = -(2.3 * open(0.03) * (1 - shut(0.5)) + bob(0.5));
    const dk = K.seg(p, 0.14, 0.32); item.visible = p > 0.14 && p < 0.6; item.position.set(0, K.lerp(0.64, TH + 0.045, E.in2(dk)), 0); item.rotation.set(0.6 * (1 - dk), 2 * dk, 0.3 * (1 - dk));
    glow.material.opacity = 0.75 * K.seg(p, 0.3, 0.34) * (1 - K.seg(p, 0.44, 0.58)); glow.scale.setScalar(0.32 + 0.06 * Math.sin(t * 5));
    const thud = K.bump(p, 0.31, 0.37), thump = K.bump(p, 0.83, 0.9);
    box.scale.set(1 + 0.02 * thud + 0.04 * thump, 1 - 0.03 * thud - 0.06 * thump, 1 + 0.02 * thud + 0.04 * thump); box.position.y = 0.025 * K.bump(p, 0.78, 0.84);
    ring.at(K.seg(p, 0.84, 1)); if (thump > 0.2) v.shake = [0.005 * thump * Math.sin(t * 80), 0.003 * thump];
    tw.material.opacity = 0.9 * K.bump(p, 0.88, 0.99); tw.material.rotation = t;
  } };
} });

// Arrow: the arrow slips out of the post and vanishes, then flies in from the left in a shallow arc, spinning, with speed
// lines behind it; it thunks into the post (chips and dust, a ring, a jolt) and quivers to a stop, pointing the way
def('arrow', { name: 'Arrow', group: 'idea', dur: 3, emotion: 'flies, sticks', fit: [0.36, 0.27, 0.1], yaw: -0.3, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const PX = 0.16, PR = 0.075, IY = 0.3, IX = PX - PR + 0.028;
  const bark = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#7a4a26'; g.fillRect(0, 0, w, h); const r = K.rng(3); for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(' + (r() < 0.5 ? '50,28,12' : '150,100,60') + ',' + (0.3 + 0.4 * r()) + ')'; g.lineWidth = 1 + 3 * r(); const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 8 * (r() - 0.5), h * 0.3, x + 8 * (r() - 0.5), h * 0.7, x + 6 * (r() - 0.5), h); g.stroke(); } });
  const rings = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e6b77d'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(140,85,40,0.55)'; for (let rad = 12; rad < 128; rad += 13) { g.lineWidth = 3; g.beginPath(); g.arc(w / 2 + 3, h / 2 - 2, rad, 0, PI * 2); g.stroke(); } });
  const post = K.grp('post', [K.mesh(new T.CylinderGeometry(PR, PR * 1.05, 0.5, 40, 1, true), M.gloss(0xffffff, { map: bark, roughness: 0.6, clearcoat: 0.2 }), 'post', [0, 0.25, 0]), K.mesh(new T.CircleGeometry(PR, 40).rotateX(-PI / 2), M.gloss(0xffffff, { map: rings, roughness: 0.4, clearcoat: 0.4 }), 'post-top', [0, 0.5, 0])], [PX, 0, 0]);
  const stex = K.canvasTex(32, 256, (g, w, h) => { g.fillStyle = '#ead6ad'; g.fillRect(0, 0, w, h); g.fillStyle = '#d93a2b'; g.fillRect(0, h * 0.8, w, h * 0.07); g.fillRect(0, h * 0.72, w, h * 0.025); g.fillStyle = '#1d1a17'; g.fillRect(0, h * 0.68, w, h * 0.015); });
  const shaft = K.mesh(new T.CylinderGeometry(0.0075, 0.0075, 0.36, 16).rotateZ(-PI / 2).translate(-0.23, 0, 0), M.gloss(0xffffff, { map: stex, roughness: 0.35 }), 'shaft');
  const head = K.mesh(new T.ConeGeometry(0.019, 0.056, 4).rotateZ(-PI / 2).translate(-0.028, 0, 0), M.metal(0xe6e9ee, 0.16), 'arrowhead', null, null, [1, 1, 0.4]);
  const vane = poly(T, [[-0.405, 0.0055], [-0.335, 0.0055], [-0.36, 0.026], [-0.41, 0.032]]), vg = K.ext(vane, 0.003, 0.001, 1, 4);
  vg.translate(-0.3725, 0.0188, 0);
  const vanes = [0, 1, 2].map((i) => { const g = K.grp('vane', [K.mesh(vg, M.gloss(i === 0 ? 0xd93a2b : 0xf2b705, { roughness: 0.25, side: T.DoubleSide }), 'fletching')]); g.rotation.x = (i * 2 * PI) / 3; return g; });
  const nock = K.mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.016, 12).rotateZ(PI / 2), M.gloss(0x1d1a17, { roughness: 0.3 }), 'nock', [-0.418, 0, 0]);
  const lineM = new T.MeshBasicMaterial({ name: 'speed-lines', color: 0x9aa6b8, transparent: true, opacity: 0, depthWrite: false });
  const speed = [[-0.02, 0.0], [0.02, 0.01], [0, -0.016]].map(([y, z]) => K.mesh(new T.BoxGeometry(1, 0.003, 0.003).translate(-0.5, 0, 0), lineM, 'speed-line', [-0.44, y, z]));
  const spin = K.grp('arrow-spin', [shaft, head, ...vanes, nock]);
  const arrow = K.grp('arrow', [spin, ...speed]);
  const chipsW = K.bits({ n: 14, seed: 66, geo: new T.BoxGeometry(1, 0.5, 0.3), mat: [M.gloss(0xe6b77d, { roughness: 0.5 }), M.gloss(0x7a4a26, { roughness: 0.6 })], v: 0.9, spread: 0.9, g: -3, size: 0.012, life: 0.7, spin: 12, at: [IX - 0.01, IY, 0.02], dir: [-1, 0.7, 0.4], floor: 0.006 });
  const pf = K.puff({ n: 6, seed: 2, c: 0xc9ab84, size: 0.08, up: 0.06, w: 0.2, life: 0.55, op: 0.45, at: [IX - 0.02, IY, 0.03] });
  const ring = ringN(K, 0x9a6a3a, { r0: 0.02, r1: 0.15, op: 0.6, at: [IX - 0.005, IY, 0.03] });
  const root = K.grp('arrow-root', [post, arrow, chipsW, pf, ring]);
  const S = [-0.78, 0.38, 0.04], ARC = 0.04, dX = IX - S[0], dY = IY - S[1], AF = Math.atan2(dY - 4 * ARC, dX);
  return { root, update(t, p, v) {
    const gone = E.in(K.seg(p, 0, 0.07)), flying = p >= 0.12 && p < 0.38, k = K.seg(p, 0.12, 0.38);
    let ax = IX, ay = IY, az = 0, rz = AF, sc = 1;
    if (p < 0.12) { ax = IX - 0.05 * gone; sc = 1 - gone; } else if (flying) { ax = S[0] + dX * k; ay = S[1] + dY * k + 4 * ARC * k * (1 - k); az = S[2] * (1 - k); rz = Math.atan2(dY + 4 * ARC * (1 - 2 * k), dX); }
    rz += 0.09 * K.wob(p, 0.38, 0.8, 7);
    arrow.visible = sc > 0.01; arrow.position.set(ax, ay, az); arrow.rotation.set(0, 0, rz); arrow.scale.setScalar(Math.max(0.001, sc));
    spin.rotation.x = flying ? 12 * k : 0;
    const sp = flying ? Math.min(1, k * 4) : Math.max(0, 1 - K.seg(p, 0.38, 0.44) * 1.0) * (p >= 0.38 ? 1 : 0); lineM.opacity = 0.65 * sp;
    speed.forEach((m, i) => { m.scale.x = Math.max(0.001, (0.12 + 0.05 * i) * sp); });
    chipsW.at((p - 0.38) * 3); pf.at((p - 0.38) * 3); ring.at(K.seg(p, 0.38, 0.56));
    const hit = K.bump(p, 0.375, 0.43); post.rotation.z = -0.03 * K.wob(p, 0.38, 0.62, 3); if (hit > 0.15) v.shake = [0.008 * hit * Math.sin(t * 85), 0.004 * hit];
  } };
} });

})();
