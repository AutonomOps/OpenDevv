/* opendevv-gl-utility.js: OpenDevv utility assets. 100 glossy objects for the X3G engine (explainer-gl.js) that stand for
 * the things agents touch: harness parts (prompt wand, skills, memory, context, MCP), code, infrastructure, data,
 * CI/CD, tests, security, monitoring, collaboration, files and the eleven node states.
 *
 * Each asset is a small product shot with one emotion (p 0..1): anticipation → action → impact (30-50 %) → settle,
 * plus a secondary reaction (ring, sparks, glint, halo). Signal colours carry meaning everywhere in OpenDevv:
 * green = pass, red = fail, amber = waiting / in progress, gold = best, blue = data. Rings and halos use normal
 * blending so they read on the light theme (guide §6.4). Deterministic in (t, p). */
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const SIG = { ok: 0x22C55E, bad: 0xEF4444, warn: 0xF5A524, gold: 0xE8B65A, data: 0x2F6BFF, idle: 0x94A3B8 };
const CATS = {
  harness: ['Agent harness', 0x7C5CFF], code: ['Code & programming', 0x2F6BFF], infra: ['Infrastructure', 0x12B5A5], db: ['Databases', 0x0EA5E9],
  cicd: ['CI/CD & pipelines', 0xF2711C], test: ['Testing', 0x18A957], sec: ['Security', 0xE5484D], mon: ['Monitoring & debugging', 0xF5A524],
  collab: ['Collaboration', 0xE45FA8], files: ['Files & artifacts', 0x5B5BF0], state: ['System states', 0x64748B],
};
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

/* ───────────── shared kit ───────────── */
function kit(K, accent) {
  const { T, M } = K;
  const nm = (m, n) => { m.name = n; return m; };
  const m = {
    accent: nm(M.gloss(accent, { roughness: 0.22 }), 'accent'), white: nm(M.gloss(0xF7F9FC, { roughness: 0.18 }), 'white'), ink: nm(M.gloss(0x141a26, { roughness: 0.22 }), 'ink'),
    steel: nm(M.metal(0xd0d7e0, 0.3), 'steel'), chrome: nm(M.metal(0xE6E9EE, 0.12), 'chrome'), gold: nm(M.metal(0xE8B65A, 0.18), 'gold'), glass: nm(M.glass(0xffffff, { opacity: 0.26 }), 'glass'),
    ok: nm(M.gloss(SIG.ok, { roughness: 0.22 }), 'pass'), bad: nm(M.gloss(SIG.bad, { roughness: 0.22 }), 'fail'), warn: nm(M.gloss(SIG.warn, { roughness: 0.22 }), 'warning'),
    data: nm(M.gloss(SIG.data, { roughness: 0.22 }), 'data'), grey: nm(M.gloss(0xC7CFDA, { roughness: 0.3 }), 'grey'), paper: nm(M.matte(0xF8F6F1, 0.7), 'paper'),
    glowA: nm(M.emit(accent, 1.6, 0x111111), 'glow'), glowOk: nm(M.emit(SIG.ok, 1.6, 0x0a1a10), 'glow-pass'), glowBad: nm(M.emit(SIG.bad, 1.6, 0x1a0a0a), 'glow-fail'), glowWarn: nm(M.emit(SIG.warn, 1.6, 0x1a120a), 'glow-warning'),
  };
  const nring = (c, o = {}) => { const r = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 72), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); r.material.name = 'ring'; if (o.flat !== false) r.rotation.x = -PI / 2; if (o.at) r.position.set(...o.at); r.at = (k) => { const v = k > 0 && k < 1; r.visible = v; if (!v) return; r.scale.setScalar(K.lerp(o.r0 || 0.1, o.r1 || 0.5, K.E.out(k))); r.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; r.at(-1); return r; };
  const halo = (c, s = 0.8) => { const h = K.sprite(K.glowTex(), c, 0, false); h.scale.setScalar(s); h.name = 'halo'; h.renderOrder = -2; return h; };
  // text / glyph decal: white (or given colour) characters on a transparent canvas
  const glyph = (text, w, o = {}) => { const tx = K.label(text, { size: o.size || (text.length > 3 ? 92 : text.length > 2 ? 120 : 150), color: o.color || '#ffffff', weight: o.weight || 800, w: 256, h: 256, font: o.font, dy: o.dy || 6 }); const d = K.decal(tx, w, w, o.name || 'glyph'); return d; };
  const linesTex = (rows, o = {}) => K.canvasTex(o.w || 128, o.h || 160, (g, w, h) => { if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h); } rows.forEach(([x, y, len, c], i) => { g.fillStyle = c || '#9aa6b8'; const r = (o.lh || 8) / 2; g.beginPath(); if (g.roundRect) g.roundRect(x, y, len, o.lh || 8, r); else g.rect(x, y, len, o.lh || 8); g.fill(); }); });
  return { m, nring, halo, glyph, linesTex };
}
/* the standard stage every asset gets: root group, ring, pass ring, sparks, glint, halo, confetti, puff */
function stage(K, accent) {
  const k = kit(K, accent); const { T, M } = K;
  const root = K.grp('asset'); const obj = K.grp('object'); root.add(obj);
  const fx = { ring: k.nring(accent, { r0: 0.1, r1: 0.5 }), ok: k.nring(SIG.ok, { r0: 0.12, r1: 0.52, op: 0.8 }), pulse: k.nring(accent, { flat: false, inner: 0.8, r0: 0.05, r1: 0.34 }),
    sparks: K.sparks({ n: 24, seed: 13, c: [accent, 0xffffff, 0xFFD27A], size: 0.04, v: 1.1, spread: 0.9, g: -2.4, life: 0.8 }), star: K.star(0xffffff, 0.2, 0), halo: k.halo(accent, 0.9),
    bits: K.bits({ n: 18, seed: 31, geo: new T.PlaneGeometry(1, 0.6), mat: [M.gloss(accent, { side: T.DoubleSide }), M.gloss(0xF5C542, { side: T.DoubleSide })], size: 0.035, v: 1.1, spread: 0.8, g: -2.2, life: 1.3, spin: 9 }),
    puff: K.puff({ n: 7, seed: 7, c: 0xB9C2CF, size: 0.13, up: 0.25, w: 0.5, life: 1, op: 0.45 }) };
  fx.halo.position.set(0, 0.22, -0.18);
  root.add(fx.ring, fx.ok, fx.pulse, fx.sparks, fx.star, fx.halo, fx.bits, fx.puff);
  // helpers
  const S = Object.assign(k, { root, obj, fx, K, T, accent });
  S.glint = (q, pos) => { fx.star.visible = q > 0.01; if (!fx.star.visible) return; fx.star.position.set(...pos); fx.star.material.opacity = q; fx.star.material.rotation = q * 1.4; fx.star.scale.setScalar(0.12 + 0.12 * q); };
  S.burst = (p, at, pos, dur = 2.8) => { const age = (p - at) * dur; fx.sparks.position.set(...pos); fx.sparks.at(age >= 0 && age < 1 ? age : -1); };
  S.pop = (p, a = 0, b = 0.5, h = 0.1) => { // squash → hop → land → wobble, on the whole object
    if (S.popOff) return; // the asset's own choreography already moves the whole object
    const { E, seg, bump, wob } = K; const crouch = bump(p, a, a + (b - a) * 0.3), air = seg(p, a + (b - a) * 0.3, b), land = bump(p, b, b + 0.12);
    obj.position.y = air > 0 && air < 1 ? 4 * air * (1 - air) * h : 0; K.sq(obj, 1 - 0.08 * crouch - 0.08 * land + (air > 0 && air < 1 ? 0.04 : 0)); obj.rotation.z = wob(p, b, b + 0.4, 2) * 0.06;
  };
  S.reset = () => { obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); obj.scale.set(1, 1, 1); fx.star.visible = false; fx.sparks.at(-1); fx.halo.material.opacity = 0; };
  return S;
}
/* parts used by several assets */
const P = {
  tile(S, color, shape = 'sq', w = 0.36) { const { K, T } = S; const mat = S.K.M.gloss(color, { roughness: 0.2 }); mat.name = 'tile';
    let g; if (shape === 'coin') { g = new T.CylinderGeometry(w / 2, w / 2, 0.1, 56); g.rotateX(PI / 2); } else if (shape === 'hex') { g = K.ext(K.path('M 0 10 L 8.66 5 L 8.66 -5 L 0 -10 L -8.66 -5 L -8.66 5 Z', w / 19), 0.1, 0.02, 3, 6); } else g = K.box(w, w, 0.1, 0.075);
    return K.mesh(g, mat, 'tile', [0, w / 2 + 0.01, 0]); },
  orb(S, color, r = 0.17) { const { K, T } = S; const mat = K.M.gloss(color, { roughness: 0.16 }); mat.name = 'orb'; return K.mesh(new T.SphereGeometry(r, 56, 40), mat, 'orb', [0, r + 0.01, 0]); },
  disc(S, r, h, mat, y) { return S.K.mesh(new S.T.CylinderGeometry(r, r, h, 56), mat, 'disc', [0, y, 0]); },
  arrowShape(S) { return S.K.path('M 0 10 L 7 2 L 2.5 2 L 2.5 -9 L -2.5 -9 L -2.5 2 L -7 2 Z', 0.012); },
  checkTube(S, mat, s = 1, z = 0) { return S.K.mesh(S.K.tube([[-0.06 * s, 0, z], [-0.015 * s, -0.045 * s, z], [0.07 * s, 0.05 * s, z]], 0.016 * s, 24, 10), mat, 'check'); },
  crossTube(S, mat, s = 1, z = 0) { const g = S.K.grp('cross'); g.add(S.K.mesh(S.K.tube([[-0.055 * s, -0.055 * s, z], [0.055 * s, 0.055 * s, z]], 0.017 * s, 8, 10), mat, 'x'), S.K.mesh(S.K.tube([[-0.055 * s, 0.055 * s, z], [0.055 * s, -0.055 * s, z]], 0.017 * s, 8, 10), mat, 'x')); return g; },
  db(S, mat, n = 3, r = 0.13, h = 0.07) { const { K, T } = S; const g = K.grp('db'); const discs = []; for (let i = 0; i < n; i++) { const d = K.mesh(new T.CylinderGeometry(r, r, h, 56), mat, 'disc', [0, h / 2 + 0.01 + i * (h + 0.012), 0]); discs.push(d); g.add(d); if (i < n - 1) g.add(K.mesh(new T.CylinderGeometry(r * 1.01, r * 1.01, 0.012, 56), S.m.steel, 'band', [0, h + 0.016 + i * (h + 0.012), 0])); } g.discs = discs; g.top = n * (h + 0.012); return g; },
  screen(S, w, h, tex) { const { K, T } = S; const mat = new T.MeshBasicMaterial({ map: tex }); mat.name = 'screen'; return K.mesh(new T.PlaneGeometry(w, h), mat, 'screen'); },
  bubble(S, mat, w = 0.24, h = 0.16) { const { K } = S; const g = K.grp('bubble', [K.mesh(K.box(w, h, 0.07, 0.06), mat, 'bubble-body'), K.mesh(K.ext(K.path('M 0 0 L 5 0 L 0 -6 Z', 0.012), 0.06, 0.01, 2, 2), mat, 'tail', [-w * 0.25, -h / 2 - 0.02, 0])]); return g; },
};
const STD_FIT = [0.4, 0.21, 0.14];

/* ───────────── builders: (S) → update(t, p, v) ───────────── */
const B = {};
// glyph tile: the glyph types in, the tile hops and a glint sweeps
B.glyphTile = (o) => (S) => { const { K, obj, fx } = S; const tile = P.tile(S, o.color, o.shape); obj.add(tile); const gl = S.glyph(o.glyph, o.gw || 0.28, { size: o.size, color: o.ink }); gl.position.set(0, 0.19, 0.0525); obj.add(gl);
  return (t, p) => { const { E, seg, bump } = K; S.pop(p, 0, 0.42, 0.1); const k = p <= 0 ? 1 : E.back(seg(p, 0.12, 0.4), 1.8); gl.scale.set(Math.max(0.001, k), Math.max(0.001, k), 1); tile.rotation.y = E.io(seg(p, 0.42, 0.8)) * PI * 2; fx.ring.at(seg(p, 0.42, 0.72)); S.glint(bump(p, 0.7, 0.95), [0.12, 0.33, 0.08]); }; };
// code card: lines slide in one by one
B.snippet = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.42, 0.3, 0.04, 0.04), S.m.ink, 'card', [0, 0.16, 0])); const cols = [0x7DD3FC, 0xC4B5FD, 0x86EFAC, 0xFDE68A]; const lines = [0.26, 0.18, 0.3, 0.14].map((w, i) => { const l = K.mesh(K.box(w, 0.028, 0.012, 0.012), K.M.emit(cols[i], 0.9, 0x111111), 'code-line', [-0.17 + w / 2 + (i % 2) * 0.04, 0.25 - i * 0.055, 0.024]); obj.add(l); return l; });
  [0xff5f57, 0xfebc2e, 0x28c840].forEach((c, i) => obj.add(K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.01, 16), K.M.gloss(c), 'light', [-0.17 + i * 0.035, 0.29, 0.022], [PI / 2, 0, 0])));
  return (t, p) => { const { E, seg, bump } = K; lines.forEach((l, i) => { const k = p <= 0 ? 1 : E.out(seg(p, 0.1 + i * 0.1, 0.25 + i * 0.1)); l.scale.x = Math.max(0.001, k); }); obj.rotation.x = -0.05 * bump(p, 0, 0.3); S.glint(bump(p, 0.62, 0.9), [0.16, 0.3, 0.05]); fx.ring.at(seg(p, 0.5, 0.8)); }; };
// stacked module cubes
B.module = (S) => { const { K, obj, fx } = S; const cubes = [[0, 0.07, 0, S.m.accent], [0.15, 0.07, 0, S.m.white], [0.075, 0.2, 0, S.m.data]].map(([x, y, z, m]) => { const c = K.mesh(K.box(0.13, 0.13, 0.13, 0.03), m, 'module', [x - 0.075, y, z]); obj.add(c); return c; });
  return (t, p) => { const { E, seg } = K; cubes.forEach((c, i) => { const k = p <= 0 ? 1 : E.back(seg(p, 0.1 + i * 0.12, 0.3 + i * 0.12), 1.6); c.position.y = (i === 2 ? 0.2 : 0.07) + (1 - k) * 0.25; c.rotation.y = (1 - k) * 1.2; }); fx.ring.at(seg(p, 0.46, 0.76)); S.glint(K.bump(p, 0.62, 0.9), [0.05, 0.3, 0.08]); }; };
// a server blade / rack / cluster: LEDs cascade, blades slide
B.rack = (n, racks = 1) => (S) => { const { K, obj, fx, T } = S; const leds = [];
  for (let r = 0; r < racks; r++) { const x = (r - (racks - 1) / 2) * 0.2; const g = K.grp('rack', null, [x, 0, 0]); obj.add(g);
    if (n > 1) g.add(K.mesh(K.box(0.18, n * 0.075 + 0.04, 0.2, 0.02), S.m.ink, 'frame', [0, (n * 0.075 + 0.04) / 2, 0]));
    for (let i = 0; i < n; i++) { const y = 0.05 + i * 0.075; g.add(K.mesh(K.box(n > 1 ? 0.16 : 0.42, 0.06, n > 1 ? 0.19 : 0.28, 0.015), n > 1 ? S.m.grey : S.m.ink, 'blade', [0, y, 0.006])); for (let j = 0; j < 3; j++) { const led = K.mesh(new T.SphereGeometry(0.008, 10, 8), K.M.emit(j === 0 ? SIG.ok : S.accent, 0.3, 0x111111), 'led', [(n > 1 ? -0.055 : -0.17) + j * 0.022, y, (n > 1 ? 0.1 : 0.145)]); leds.push(led); g.add(led); } if (n === 1) [0, 1, 2, 3, 4].forEach((k) => g.add(K.mesh(K.box(0.012, 0.03, 0.004, 0.002), S.m.steel, 'vent', [0.05 + k * 0.025, y, 0.142]))); } }
  return (t, p) => { const { seg, bump } = K; leds.forEach((l, i) => { const k = seg(p, 0.08 + (i / leds.length) * 0.5, 0.2 + (i / leds.length) * 0.5); l.material.emissiveIntensity = 0.35 + (p > 0 ? 2.6 * bump(k, 0, 1) + (p > 0.75 ? 1.2 : 0) : 0.5 + 0.4 * Math.sin(t * 3 + i)); }); S.pop(p, 0, 0.36, 0.05); fx.ok.at(seg(p, 0.72, 1)); }; };
// shipping container / pod of containers
B.container = (count) => (S) => { const { K, obj, fx } = S; const boxes = [];
  for (let i = 0; i < count; i++) { const w = count > 1 ? 0.16 : 0.42, x = count > 1 ? (i - 1) * 0.17 : 0; const g = K.grp('container', [K.mesh(K.box(w, count > 1 ? 0.13 : 0.2, count > 1 ? 0.16 : 0.2, 0.012), i === 1 ? S.m.white : S.m.accent, 'box')], [x, (count > 1 ? 0.075 : 0.11), 0]); for (let r = 0; r < (count > 1 ? 3 : 7); r++) g.add(K.mesh(K.box(0.008, count > 1 ? 0.11 : 0.17, 0.006, 0.002), S.m.steel, 'rib', [-w / 2 + 0.03 + r * ((w - 0.06) / ((count > 1 ? 3 : 7) - 1)), 0, (count > 1 ? 0.08 : 0.1) + 0.002])); boxes.push(g); obj.add(g); }
  if (count > 1) obj.add(K.mesh(K.box(0.56, 0.02, 0.2, 0.008), S.m.glass, 'pod-tray', [0, 0.005, 0]));
  return (t, p, v) => { const { E, seg } = K; boxes.forEach((b, i) => { const k = p <= 0 ? 1 : E.in(seg(p, 0.08 + i * 0.1, 0.32 + i * 0.1)); b.position.y = (count > 1 ? 0.075 : 0.11) + (1 - k) * 0.5; const land = K.bump(p, 0.32 + i * 0.1, 0.42 + i * 0.1); K.sq(b, 1 - 0.1 * land); }); fx.puff.position.set(0, 0.02, 0.05); fx.puff.at((p - 0.34) * 2.6); fx.ring.at(seg(p, 0.32, 0.6)); const k = seg(p, 0.32, 0.42); if (k > 0 && k < 1) v.shake = [0, Math.sin(k * 30) * 0.006 * (1 - k)]; }; };
// clouds (plain, upload, CDN)
B.cloud = (variant) => (S) => { const { K, obj, fx, T } = S; const c = K.grp('cloud', [[0, 0.2, 0, 0.13], [-0.13, 0.15, 0.01, 0.09], [0.13, 0.15, 0.01, 0.095], [0.06, 0.27, -0.01, 0.09], [-0.06, 0.25, 0.02, 0.08]].map(([x, y, z, r]) => K.mesh(new T.SphereGeometry(r, 36, 24), S.m.white, 'puff', [x, y, z]))); obj.add(c);
  let arrow = null, nodes = [];
  if (variant === 'up') { arrow = K.mesh(K.ext(P.arrowShape(S), 0.05, 0.01, 2, 4), S.m.accent, 'arrow', [0, 0.18, 0.15]); obj.add(arrow); }
  if (variant === 'cdn') { nodes = [0, 1, 2].map((i) => { const a = (i / 3) * PI * 2; const n = K.mesh(new T.SphereGeometry(0.035, 20, 14), K.M.emit(S.accent, 0.4, 0x0a1a1a), 'edge-node', [Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3]); obj.add(n); obj.add(K.mesh(K.tube([[0, 0.18, 0], [Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3]], 0.006, 12, 6), S.m.steel, 'link')); return n; }); }
  return (t, p) => { const { E, seg, bump } = K; c.position.y = Math.sin(t * 1.6) * 0.008 + 0.03 * bump(p, 0.1, 0.5); K.sq(c, 1 + 0.05 * bump(p, 0.1, 0.4));
    if (arrow) { const k = seg(p, 0.2, 0.6); arrow.position.y = 0.18 + E.in(k) * 0.35 * (p < 0.62 ? 1 : 0); arrow.visible = p < 0.6 || p > 0.75; if (p > 0.75) { const b = E.back(seg(p, 0.75, 0.95)); arrow.scale.setScalar(Math.max(0.001, b)); arrow.position.y = 0.18; } else arrow.scale.setScalar(1); }
    nodes.forEach((n, i) => { n.material.emissiveIntensity = 0.4 + 2.4 * bump(p, 0.2 + i * 0.15, 0.45 + i * 0.15); }); fx.ok.at(seg(p, 0.66, 0.95)); S.glint(bump(p, 0.6, 0.85), [0.1, 0.33, 0.1]); }; };
// load balancer: one feeds three
B.balancer = (S) => { const { K, obj, fx, T } = S; obj.add(P.disc(S, 0.08, 0.05, S.m.accent, 0.33)); const outs = [-0.18, 0, 0.18].map((x) => { obj.add(P.disc(S, 0.06, 0.05, S.m.white, 0.03).translateX(x)); return x; });
  const beads = outs.map((x, i) => { obj.add(K.mesh(K.tube([[0, 0.31, 0], [x * 0.6, 0.18, 0], [x, 0.06, 0]], 0.008, 20, 6), S.m.steel, 'path')); const b = K.mesh(new T.SphereGeometry(0.022, 16, 12), K.M.emit(S.accent, 1.5, 0x111111), 'request'); obj.add(b); return { b, curve: K.curve([[0, 0.31, 0], [x * 0.6, 0.18, 0], [x, 0.06, 0]]) }; });
  return (t, p) => { const { seg, E } = K; beads.forEach((o, i) => { const k = seg(p, 0.12 + i * 0.12, 0.42 + i * 0.12); o.b.visible = k > 0 && k < 1; if (o.b.visible) o.b.position.copy(o.curve.getPoint(E.io(k))); }); fx.ok.at(seg(p, 0.7, 1)); }; };
// gateway arch
B.gateway = (S) => { const { K, obj, fx, T } = S; [-0.15, 0.15].forEach((x) => obj.add(K.mesh(K.box(0.06, 0.32, 0.08, 0.02), S.m.accent, 'pillar', [x, 0.16, 0]))); obj.add(K.mesh(K.box(0.44, 0.06, 0.1, 0.025), S.m.ink, 'lintel', [0, 0.34, 0])); const bead = K.mesh(new T.SphereGeometry(0.04, 20, 14), K.M.emit(SIG.data, 1.3, 0x111111), 'request', [0, 0.12, 0]); obj.add(bead);
  return (t, p) => { const { seg, E, lerp } = K; const k = E.io(seg(p, 0.1, 0.6)); bead.position.z = lerp(-0.4, 0.35, k); bead.visible = p > 0.08 && p < 0.65; fx.ok.position.set(0, 0.004, 0.2); fx.ok.at(seg(p, 0.45, 0.8)); S.glint(K.bump(p, 0.4, 0.7), [0, 0.12, 0.1]); }; };
// queue conveyor
B.queue = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.5, 0.04, 0.16, 0.02), S.m.ink, 'belt', [0, 0.02, 0])); const toks = [0, 1, 2, 3].map((i) => { const tk = K.mesh(K.box(0.08, 0.08, 0.08, 0.02), i === 3 ? S.m.accent : S.m.white, 'task', [-0.18 + i * 0.12, 0.085, 0]); obj.add(tk); return tk; });
  return (t, p) => { const { seg, E } = K; const k = E.io(seg(p, 0.1, 0.6)); toks.forEach((tk, i) => { tk.position.x = -0.18 + i * 0.12 + k * 0.12; tk.visible = true; }); const out = toks[3]; out.position.y = 0.085 + E.out(seg(p, 0.4, 0.6)) * 0.12 - E.in(seg(p, 0.6, 0.8)) * 0.5; out.visible = p < 0.78 || p === 0; if (p > 0.8) { out.position.set(0.18, 0.085, 0); out.visible = true; out.scale.setScalar(Math.max(0.001, E.back(seg(p, 0.8, 1)))); } else out.scale.setScalar(1); fx.ring.position.set(0.2, 0.004, 0); fx.ring.at(seg(p, 0.55, 0.85)); }; };
// GPU / chip with fan
B.chip = (variant) => (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.36, 0.05, 0.36, 0.03), S.m.ink, 'pcb', [0, 0.03, 0])); for (let i = 0; i < 6; i++) [-1, 1].forEach((s) => { obj.add(K.mesh(K.box(0.02, 0.012, 0.05, 0.004), S.m.gold, 'pin', [-0.125 + i * 0.05, 0.012, s * 0.2])); obj.add(K.mesh(K.box(0.05, 0.012, 0.02, 0.004), S.m.gold, 'pin', [s * 0.2, 0.012, -0.125 + i * 0.05])); });
  let spin = null; const core = K.mesh(K.box(0.2, 0.03, 0.2, 0.02), variant === 'brain' ? K.M.emit(S.accent, 0.6, 0x1a1040) : S.m.steel, 'die', [0, 0.07, 0]); obj.add(core);
  if (variant === 'gpu') { spin = K.grp('fan', [0, 1, 2, 3, 4].map((i) => { const b = K.mesh(K.box(0.07, 0.006, 0.025, 0.004), S.m.accent, 'blade', [0.04, 0, 0]); const g = K.grp('blade-arm', [b]); g.rotation.y = (i / 5) * PI * 2; return g; }), [0, 0.095, 0]); obj.add(spin); }
  else { const tx = K.canvasTex(128, 128, (g) => { g.strokeStyle = '#E9DDFF'; g.lineWidth = 5; g.lineCap = 'round'; [[20, 30, 64, 64], [108, 30, 64, 64], [20, 100, 64, 64], [108, 100, 64, 64], [64, 14, 64, 64]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x, y); g.lineTo(64, 64); g.stroke(); }); g.fillStyle = '#fff'; [[20, 30], [108, 30], [20, 100], [108, 100], [64, 14], [64, 64]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 8, 0, PI * 2); g.fill(); }); }); const d = K.decal(tx, 0.18, 0.18, 'neurons'); d.rotation.x = -PI / 2; d.position.set(0, 0.0865, 0); obj.add(d); }
  return (t, p) => { const { seg, bump, E } = K; if (spin) spin.rotation.y = t * 2 + E.io(seg(p, 0.05, 0.9)) * PI * 10; core.material.emissiveIntensity = variant === 'brain' ? 0.6 + 2.2 * bump(p, 0.25, 0.75) + 0.2 * Math.sin(t * 3) : 0; fx.halo.material.opacity = 0.5 * bump(p, 0.2, 0.85); fx.pulse.position.set(0, 0.12, 0); fx.pulse.rotation.x = -PI / 2; fx.pulse.at(seg(p, 0.35, 0.75)); }; };
// database family
B.db = (variant) => (S) => { const { K, obj, fx, T } = S; const mat = variant === 'nosql' ? S.m.accent : S.m.data; let stack;
  if (variant === 'nosql') { stack = K.grp('nosql'); stack.discs = [0, 1, 2].map((i) => { const d = K.mesh(new T.CylinderGeometry(0.14, 0.14, 0.07, 6), mat, 'hex', [0, 0.045 + i * 0.085, 0]); stack.add(d); return d; }); stack.top = 0.26; }
  else stack = P.db(S, mat);
  obj.add(stack); let extra = null, extra2 = null;
  if (variant === 'sql') { extra = S.glyph('SQL', 0.17, { size: 110 }); extra.position.set(0, 0.13, 0.131); obj.add(extra); }
  if (variant === 'replica') { stack.position.x = -0.15; const st2 = P.db(S, S.m.white); st2.position.x = 0.15; obj.add(st2); extra = K.mesh(new T.SphereGeometry(0.02, 14, 10), K.M.emit(SIG.data, 1.4, 0x111111), 'sync', [0, 0.2, 0]); obj.add(extra); stack.scale.setScalar(0.8); st2.scale.setScalar(0.8); extra2 = st2; }
  if (variant === 'migration') { extra = K.mesh(new T.TorusGeometry(0.2, 0.014, 10, 64, PI * 1.6), S.m.accent, 'migrate-arc', [0, 0.15, 0], [PI / 2, 0, 0]); const head = K.mesh(new T.ConeGeometry(0.035, 0.06, 16), S.m.accent, 'arrowhead', [0.2, 0, 0], [0, 0, 0]); extra2 = K.grp('arc', [extra, head]); obj.add(extra2); head.position.set(Math.cos(PI * 1.6) * 0.2, 0.15, -Math.sin(PI * 1.6) * 0.2); head.rotation.set(0, 0, 0); head.lookAt(0, 0.15, 0); }
  if (variant === 'backup') { const sh = K.mesh(K.ext(K.path('M 0 10 Q 8 10 8 6 L 8 -1 Q 8 -7 0 -11 Q -8 -7 -8 -1 L -8 6 Q -8 10 0 10 Z', 0.011), 0.04, 0.008, 3, 10), S.m.ok, 'shield', [0.12, 0.13, 0.12]); obj.add(sh); extra = sh; }
  if (variant === 'vector') { extra = K.grp('vectors', [0, 1, 2, 3, 4, 5].map((i) => K.mesh(new T.SphereGeometry(0.018, 12, 10), K.M.emit(i % 2 ? S.accent : SIG.gold, 1.2, 0x111111), 'embedding', [Math.cos(i) * 0.22, 0.12 + (i % 3) * 0.06, Math.sin(i) * 0.22]))); obj.add(extra); }
  if (variant === 'shard') { stack.visible = false; extra = [0, 1, 2].map((i) => { const g = new T.CylinderGeometry(0.15, 0.15, 0.22, 32, 1, false, (i / 3) * PI * 2, (PI * 2) / 3 - 0.04); const mm = K.mesh(g, [S.m.data, S.m.accent, S.m.white][i], 'shard', [0, 0.12, 0]); obj.add(mm); return mm; }); }
  return (t, p) => { const { E, seg, bump } = K;
    if (stack.visible) stack.discs.forEach((d, i) => { const k = p <= 0 ? 1 : E.back(seg(p, 0.08 + i * 0.1, 0.3 + i * 0.1), 1.5); d.position.y = d.userData.y0 == null ? (d.userData.y0 = d.position.y) : d.position.y; d.position.y = d.userData.y0 + (1 - k) * 0.25; });
    if (variant === 'replica') { const k = seg(p, 0.3, 0.75); extra.visible = k > 0 && k < 1; extra.position.set(K.lerp(-0.12, 0.12, E.io(k)), 0.2 + Math.sin(k * PI) * 0.08, 0); }
    if (variant === 'migration') extra2.rotation.y = E.io(seg(p, 0.1, 0.8)) * PI * 2;
    if (variant === 'backup') { const k = E.back(seg(p, 0.35, 0.55), 1.8); extra.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, k)); }
    if (variant === 'vector') extra.rotation.y = t * 0.6 + E.io(seg(p, 0.1, 0.9)) * PI * 2;
    if (variant === 'shard') extra.forEach((s, i) => { const a = (i / 3) * PI * 2 + PI / 3, k = bump(p, 0.15, 0.85) * 0.09; s.position.set(Math.sin(a) * k, 0.12, Math.cos(a) * k); });
    fx.ok.at(seg(p, 0.6, 0.9)); S.glint(bump(p, 0.55, 0.85), [0.08, 0.3, 0.12]); }; };
// table grid
B.table = (S) => { const { K, obj, fx } = S; const cells = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const cell = K.mesh(K.box(0.12, 0.08, 0.04, 0.012), r === 0 ? S.m.data : S.m.white, 'cell', [-0.13 + c * 0.13, 0.32 - r * 0.09, 0]); cell.userData.r = r; cells.push(cell); obj.add(cell); }
  return (t, p) => { const { seg, bump } = K; cells.forEach((c) => { const k = bump(p, 0.15 + c.userData.r * 0.15, 0.4 + c.userData.r * 0.15); c.position.z = 0.04 * k; c.scale.setScalar(1 + 0.06 * k); }); fx.ring.at(seg(p, 0.6, 0.9)); }; };
// cache cube with lightning
B.cache = (S) => { const { K, obj, fx } = S; obj.add(K.mesh(K.box(0.3, 0.3, 0.3, 0.06), S.m.ink, 'cache', [0, 0.16, 0])); const bolt = K.mesh(K.ext(K.path('M 2 10 L -5 0 L 0 0 L -3 -10 L 5 1 L 0 1 Z', 0.012), 0.04, 0.008, 2, 2), K.M.emit(SIG.warn, 0.8, 0x2a1a00), 'bolt', [0, 0.16, 0.16]); obj.add(bolt);
  return (t, p) => { const { seg, bump } = K; bolt.material.emissiveIntensity = 0.8 + 3 * bump(p, 0.3, 0.5) + 1.5 * bump(p, 0.55, 0.65); S.pop(p, 0.05, 0.4, 0.08); fx.halo.material.color.setHex(SIG.warn); fx.halo.material.opacity = 0.5 * bump(p, 0.28, 0.7); S.burst(p, 0.32, [0, 0.2, 0.18]); }; };
// pipeline with stages
B.pipeline = (S) => { const { K, obj, fx, T } = S; const pts = [[-0.25, 0.12, 0], [0, 0.12, 0], [0.25, 0.12, 0]]; obj.add(K.mesh(K.tube([[-0.3, 0.12, 0], [0.3, 0.12, 0]], 0.02, 24, 12), S.m.glass, 'pipe'));
  const stages = pts.map((q) => { const s = K.mesh(new T.SphereGeometry(0.055, 28, 20), S.m.grey, 'stage', q); obj.add(s); return s; }); const okMat = S.m.ok;
  const beads = [0, 1, 2].map(() => { const b = K.mesh(new T.SphereGeometry(0.016, 12, 10), K.M.emit(S.accent, 1.6, 0x111111), 'bead'); obj.add(b); return b; });
  return (t, p) => { const { seg } = K; beads.forEach((b, i) => { const k = seg(p, 0.05 + i * 0.08, 0.7 + i * 0.08); b.visible = k > 0 && k < 1; b.position.set(-0.3 + 0.6 * k, 0.12, 0); }); stages.forEach((s, i) => { s.material = p > 0.2 + i * 0.2 ? okMat : S.m.grey; K.sq(s, 1 - 0.12 * K.bump(p, 0.2 + i * 0.2, 0.28 + i * 0.2)); }); fx.ok.position.set(0.25, 0.004, 0); fx.ok.at(seg(p, 0.66, 0.95)); }; };
// build: box + gear
B.build = (S) => { const { K, obj, fx } = S; obj.add(K.mesh(K.box(0.3, 0.2, 0.26, 0.02), S.m.white, 'box', [0, 0.11, 0]), K.mesh(K.box(0.31, 0.04, 0.27, 0.01), S.m.accent, 'tape', [0, 0.17, 0])); const gear = K.mesh(K.ext(K.gearShape(10, 0.09, 0.03, 0.025), 0.04, 0.006, 2, 8), S.m.steel, 'gear', [0, 0.3, 0]); obj.add(gear);
  return (t, p) => { const { seg, E, bump } = K; gear.rotation.z = E.io(seg(p, 0.05, 0.7)) * PI * 4; gear.position.y = 0.3 + 0.04 * bump(p, 0.1, 0.7); S.burst(p, 0.45, [0, 0.3, 0.05]); S.pop(p, 0.6, 0.8, 0.04); fx.ok.at(seg(p, 0.75, 1)); }; };
// rocket launch
B.rocket = (S) => { const { K, obj, fx, T } = S; const r = K.grp('rocket', [K.mesh(K.lathe([0, 0, 0.06, 0, 0.07, 0.1, 0.065, 0.26, 0.04, 0.34, 0, 0.38], 40, 24), S.m.white, 'fuselage'), K.mesh(new T.SphereGeometry(0.03, 20, 14), S.m.glass, 'window', [0, 0.22, 0.062])].concat([0, 1, 2].map((i) => { const f = K.mesh(K.box(0.016, 0.1, 0.07, 0.006), S.m.accent, 'fin', [Math.sin((i * 2 * PI) / 3) * 0.065, 0.05, Math.cos((i * 2 * PI) / 3) * 0.065]); f.rotation.y = (i * 2 * PI) / 3; return f; })), [0, 0.02, 0]); const fl = K.flame({ down: true }); fl.scale.setScalar(0.9); r.add(fl); obj.add(r);
  return (t, p) => { const { seg, E, bump } = K; const shake = bump(p, 0.05, 0.3) * 0.006 * Math.sin(t * 60); const fly = E.in(seg(p, 0.3, 0.7)); r.position.set(shake, 0.02 + fly * 1.2, 0); r.visible = p < 0.68 || p > 0.78; if (p > 0.78) { r.position.y = 0.02; r.scale.setScalar(Math.max(0.001, E.back(seg(p, 0.78, 0.98)))); } else r.scale.setScalar(1); fl.set(p > 0.05 && p < 0.72 ? 0.6 + fly : 0, t, 1, 0.5); fx.puff.position.set(0, 0.02, 0); fx.puff.at((p - 0.28) * 2.6); fx.ring.at(seg(p, 0.3, 0.6)); }; };
// release tag
B.tag = (S) => { const { K, obj, fx, T } = S; const tag = K.grp('tag', [K.mesh(K.ext(K.path('M -9 6 L 6 6 L 11 0 L 6 -6 L -9 -6 Z', 0.018), 0.04, 0.01, 2, 4), S.m.accent, 'tag-body'), K.mesh(new T.TorusGeometry(0.018, 0.006, 8, 20), S.m.steel, 'eyelet', [0.12, 0, 0.022])], [0, 0.2, 0]); const lab = S.glyph('v2', 0.14, { size: 140 }); lab.position.set(-0.03, 0, 0.026); tag.add(lab); obj.add(tag);
  return (t, p) => { const { wob, seg, bump } = K; tag.rotation.z = wob(p, 0.1, 0.9, 3) * 0.5 + Math.sin(t * 1.2) * 0.03; S.pop(p, 0, 0.3, 0.06); S.glint(bump(p, 0.5, 0.8), [0.05, 0.25, 0.05]); fx.ring.at(seg(p, 0.3, 0.6)); }; };
// artifact package
B.artifact = (S) => { const { K, obj, fx } = S; const lid = K.grp('lid', [K.mesh(K.box(0.3, 0.04, 0.3, 0.01), S.m.accent, 'lid')], [0, 0.22, -0.15]); lid.children[0].position.set(0, 0, 0.15); obj.add(K.mesh(K.box(0.28, 0.2, 0.28, 0.012), S.m.white, 'box', [0, 0.11, 0]), lid); const gem = K.mesh(new S.T.OctahedronGeometry(0.06, 0), K.M.gem(SIG.gold), 'artifact', [0, 0.14, 0]); obj.add(gem);
  return (t, p) => { const { seg, E, bump } = K; lid.rotation.x = -E.back(seg(p, 0.15, 0.4), 1.4) * 1.6 * (1 - E.io(seg(p, 0.8, 1))); gem.position.y = 0.14 + 0.2 * E.out(seg(p, 0.3, 0.55)) * (1 - E.io(seg(p, 0.75, 0.95))); gem.rotation.y = t + p * 6; S.glint(bump(p, 0.45, 0.75), [0, 0.38, 0.05]); }; };
// git shapes: branch, merge, PR, commit
B.git = (variant) => (S) => { const { K, obj, fx, T } = S; const dots = []; const tubes = [];
  const add = (pts, mat) => { const tb = K.mesh(K.tube(pts, 0.016, 32, 10), mat || S.m.steel, 'line'); obj.add(tb); tubes.push(K.curve(pts)); return tb; };
  const dot = (x, y, mat) => { const d = K.mesh(new T.SphereGeometry(0.04, 24, 16), mat, 'commit', [x, y, 0]); obj.add(d); dots.push(d); return d; };
  if (variant === 'branch') { add([[-0.1, 0.04, 0], [-0.1, 0.4, 0]]); add([[-0.1, 0.12, 0], [0.1, 0.22, 0], [0.1, 0.38, 0]], S.m.accent); dot(-0.1, 0.06, S.m.white); dot(-0.1, 0.38, S.m.white); dot(0.1, 0.36, S.m.accent); }
  if (variant === 'merge') { add([[-0.12, 0.04, 0], [-0.12, 0.2, 0], [0, 0.32, 0], [0, 0.42, 0]]); add([[0.12, 0.04, 0], [0.12, 0.2, 0], [0, 0.32, 0]], S.m.accent); dot(-0.12, 0.06, S.m.white); dot(0.12, 0.06, S.m.accent); dot(0, 0.4, S.m.ok); }
  if (variant === 'pr') { add([[-0.12, 0.06, 0], [-0.12, 0.38, 0]]); add([[0.12, 0.06, 0], [0.12, 0.3, 0], [0, 0.38, 0], [-0.06, 0.38, 0]], S.m.accent); dot(-0.12, 0.06, S.m.white); dot(-0.12, 0.38, S.m.white); dot(0.12, 0.06, S.m.accent); }
  if (variant === 'commit') { add([[-0.28, 0.16, 0], [0.28, 0.16, 0]]); dot(-0.18, 0.16, S.m.white); dot(0, 0.16, S.m.white); dot(0.18, 0.16, S.m.accent); }
  const bead = K.mesh(new T.SphereGeometry(0.02, 14, 10), K.M.emit(S.accent, 1.6, 0x111111), 'change'); obj.add(bead);
  return (t, p) => { const { seg, E, bump } = K; const k = seg(p, 0.1, 0.6); const c = tubes[tubes.length - 1]; bead.visible = k > 0 && k < 1; if (bead.visible) bead.position.copy(c.getPoint(E.io(k)));
    const last = dots[dots.length - 1]; const s = p <= 0 ? 1 : E.back(seg(p, 0.55, 0.75), 1.8); last.scale.setScalar(Math.max(0.001, s)); S.glint(bump(p, 0.66, 0.92), [last.position.x, last.position.y + 0.04, 0.05]); fx.ring.position.set(last.position.x, 0.004, 0); fx.ring.at(seg(p, 0.6, 0.9)); }; };
// clock / stopwatch / gauge dials
B.dial = (variant) => (S) => { const { K, obj, fx, T } = S; const r = 0.17; const face = K.grp('face', null, [0, 0.22, 0]); obj.add(face);
  face.add(K.mesh(new T.CylinderGeometry(r + 0.02, r + 0.02, 0.06, 56), variant === 'gauge' ? S.m.ink : S.m.accent, 'case', [0, 0, 0], [PI / 2, 0, 0]), K.mesh(new T.CylinderGeometry(r, r, 0.064, 56), variant === 'gauge' ? S.m.ink : S.m.paper, 'dial', [0, 0, 0.002], [PI / 2, 0, 0]));
  const tick = K.canvasTex(256, 256, (g) => { g.translate(128, 128); for (let i = 0; i < 12; i++) { g.rotate(PI / 6); g.fillStyle = variant === 'gauge' ? (i > 8 ? '#EF4444' : '#9ca3af') : '#1f2937'; g.fillRect(-4, -112, 8, i % 3 ? 14 : 26); } });
  const td = K.decal(tick, r * 2, r * 2, 'ticks'); td.position.z = 0.0345; face.add(td);
  const hand = K.grp('hand', [K.mesh(K.box(0.012, r * 0.85, 0.008, 0.004), variant === 'gauge' ? S.m.bad : S.m.ink, 'needle', [0, r * 0.38, 0])], [0, 0, 0.04]); face.add(hand, K.mesh(new T.CylinderGeometry(0.02, 0.02, 0.02, 20), S.m.steel, 'hub', [0, 0, 0.04], [PI / 2, 0, 0]));
  let hand2 = null; if (variant === 'clock') { hand2 = K.grp('hand2', [K.mesh(K.box(0.014, r * 0.55, 0.008, 0.004), S.m.accent, 'hour', [0, r * 0.25, 0])], [0, 0, 0.046]); face.add(hand2); }
  if (variant === 'stopwatch') face.add(K.mesh(new T.CylinderGeometry(0.025, 0.025, 0.04, 16), S.m.steel, 'crown', [0, r + 0.04, 0]));
  obj.add(K.mesh(K.box(0.14, 0.03, 0.08, 0.01), S.m.ink, 'stand', [0, 0.015, 0]));
  return (t, p) => { const { seg, E, bump, wob } = K;
    if (variant === 'gauge') hand.rotation.z = 2.1 - E.back(seg(p, 0.1, 0.45), 1.3) * 3.6 * (1 - E.io(seg(p, 0.8, 1))) + wob(p, 0.45, 0.8, 4) * 0.12 + 0.02 * Math.sin(t * 2);
    else { hand.rotation.z = -E.io(seg(p, 0.05, 0.85)) * PI * 2 * (variant === 'clock' ? 2 : 1) - t * 0.2; if (hand2) hand2.rotation.z = -E.io(seg(p, 0.05, 0.85)) * PI / 3; }
    face.position.y = 0.22 + 0.02 * bump(p, 0, 0.2); fx.ring.at(seg(p, 0.45, 0.75)); S.glint(bump(p, 0.7, 0.95), [0.1, 0.36, 0.08]); }; };
// test tube(s)
B.tubes = (n) => (S) => { const { K, obj, fx, T } = S; const tubes = []; if (n > 1) obj.add(K.mesh(K.box(0.44, 0.05, 0.14, 0.015), S.m.accent, 'rack', [0, 0.12, 0]), K.mesh(K.box(0.44, 0.03, 0.14, 0.01), S.m.accent, 'rack-base', [0, 0.015, 0]));
  for (let i = 0; i < n; i++) { const x = n > 1 ? (i - 1) * 0.13 : 0; const glass = K.mesh(K.lathe([0, 0, 0.03, 0.005, 0.042, 0.03, 0.042, 0.32, 0.048, 0.33], 32), S.m.glass, 'tube-glass', [x, 0.02, 0]); const liq = K.mesh(new T.CylinderGeometry(0.036, 0.036, 0.16, 28), S.K.M.gloss(SIG.warn, { roughness: 0.1 }), 'liquid', [x, 0.11, 0]); liq.material.name = 'liquid'; obj.add(liq, glass); glass.renderOrder = 3; tubes.push(liq); }
  const bub = K.puff({ n: 6, seed: 4, c: 0xC9F2D9, size: 0.05, up: 0.3, w: 0.06, life: 0.8, op: 0.7, delay: 0.5 }); obj.add(bub);
  return (t, p) => { const { seg, E } = K; tubes.forEach((l, i) => { const k = seg(p, 0.2 + i * 0.15, 0.4 + i * 0.15); l.material.color.setHex(p > 0 && k >= 1 ? SIG.ok : p > 0 && k > 0 ? SIG.data : SIG.warn); l.scale.y = 1 + 0.25 * K.bump(k, 0, 1); }); bub.position.set(n > 1 ? 0.13 : 0, 0.22, 0); bub.at((p - 0.2) * 2.4); fx.ok.at(seg(p, 0.7, 1)); S.glint(K.bump(p, 0.7, 0.95), [0.08, 0.36, 0.06]); }; };
// coin badges: assert, approval coin, token badge, success / failure orbs
B.coin = (color, sym, o = {}) => (S) => { const { K, obj, fx, T } = S; const coin = K.grp('coin', [K.mesh(new T.CylinderGeometry(0.17, 0.17, 0.05, 64), K.M.gloss(color, { roughness: 0.18 }), 'coin', [0, 0, 0], [PI / 2, 0, 0]), K.mesh(new T.TorusGeometry(0.17, 0.012, 10, 64), S.m.gold, 'rim')], [0, 0.2, 0]);
  const mark = sym === 'check' ? P.checkTube(S, S.m.white, 1.2, 0.03) : sym === 'x' ? P.crossTube(S, S.m.white, 1.1, 0.03) : S.glyph(sym, 0.22, { size: 130 }); if (sym !== 'check' && sym !== 'x') mark.position.z = 0.027; coin.add(mark); obj.add(coin);
  return (t, p) => { const { seg, E, bump } = K; coin.rotation.y = (o.flip === false ? 0 : E.io(seg(p, 0.1, 0.55)) * PI * 2) + Math.sin(t * 0.9) * 0.1; coin.position.y = 0.2 + 0.12 * bump(p, 0.1, 0.55); if (o.shake) coin.position.x = Math.sin(seg(p, 0.15, 0.6) * PI * 8) * 0.03 * bump(p, 0.15, 0.6);
    fx.halo.material.color.setHex(color); fx.halo.material.opacity = 0.45 * bump(p, 0.45, 0.95); (color === SIG.ok ? fx.ok : fx.ring).at(seg(p, 0.55, 0.85)); if (o.confetti) { fx.bits.position.set(0, 0.42, 0); fx.bits.at((p - 0.5) * 2.4); } S.glint(bump(p, 0.6, 0.9), [0.09, 0.32, 0.08]); }; };
// state orbs: pause, cancel, running spinner
B.orb = (variant) => (S) => { const { K, obj, fx, T } = S; const col = { paused: SIG.data, cancelled: SIG.idle, running: S.accent }[variant]; const orb = P.orb(S, col, 0.16); obj.add(orb); let mark;
  if (variant === 'paused') { mark = K.grp('pause', [-0.04, 0.04].map((x) => K.mesh(K.box(0.035, 0.12, 0.03, 0.012), S.m.white, 'bar', [x, 0, 0])), [0, 0.17, 0.155]); obj.add(mark); }
  if (variant === 'cancelled') { mark = K.mesh(K.tube([[-0.08, -0.08, 0], [0.08, 0.08, 0]], 0.018, 8, 10), S.m.white, 'slash', [0, 0.17, 0.16]); obj.add(mark, K.mesh(new T.TorusGeometry(0.1, 0.016, 10, 48), S.m.white, 'ring', [0, 0.17, 0.15])); }
  if (variant === 'running') { orb.visible = false; mark = K.grp('spinner', [K.mesh(new T.TorusGeometry(0.15, 0.03, 16, 64, PI * 1.5), S.m.accent, 'arc'), K.mesh(new T.TorusGeometry(0.15, 0.03, 16, 64, PI * 0.5), S.m.grey, 'track', [0, 0, 0], [0, 0, PI * 1.5])], [0, 0.2, 0]); obj.add(mark); }
  return (t, p) => { const { seg, E, bump } = K; if (variant === 'running') mark.rotation.z = -t * 3 - E.io(seg(p, 0, 1)) * PI * 4; else { K.sq(obj, 1 + 0.06 * Math.sin(t * 2) * (variant === 'paused' ? 1 : 0)); S.pop(p, 0.05, 0.4, 0.07); }
    if (variant === 'cancelled') mark.scale.set(1, p <= 0 ? 1 : Math.max(0.001, E.out(seg(p, 0.3, 0.55))), 1); fx.halo.material.color.setHex(col); fx.halo.material.opacity = 0.4 * bump(p, 0.2, 0.9); fx.ring.at(seg(p, 0.4, 0.7)); }; };
// warning triangle
B.warning = (S) => { const { K, obj, fx } = S; const tri = K.grp('warning', [K.mesh(K.ext(K.path('M 0 10 L 9.5 -6.5 L -9.5 -6.5 Z', 0.019), 0.07, 0.025, 4, 4), S.m.warn, 'triangle')], [0, 0.17, 0]); const ex = S.glyph('!', 0.2, { size: 170, color: '#3b2a00' }); ex.position.set(0, -0.01, 0.047); tri.add(ex); obj.add(tri);
  return (t, p) => { const { wob, seg, bump } = K; tri.rotation.z = wob(p, 0.1, 0.8, 3) * 0.25; S.pop(p, 0, 0.3, 0.06); fx.halo.material.color.setHex(SIG.warn); fx.halo.material.opacity = 0.5 * bump(p, 0.1, 0.9); fx.pulse.position.set(0, 0.2, 0.05); fx.pulse.material.color.setHex(SIG.warn); fx.pulse.at(seg(p, 0.3, 0.65)); }; };
// hourglass
B.hourglass = (S) => { const { K, obj, fx, T } = S; const hg = K.grp('hourglass', null, [0, 0.21, 0]); obj.add(hg); [-0.17, 0.17].forEach((y) => hg.add(K.mesh(new T.CylinderGeometry(0.13, 0.13, 0.03, 40), S.m.accent, 'cap', [0, y, 0])));
  hg.add(K.mesh(K.lathe([0.005, -0.15, 0.1, -0.14, 0.11, -0.09, 0.02, -0.01, 0.02, 0.01, 0.11, 0.09, 0.1, 0.14, 0.005, 0.15], 40), S.m.glass, 'glass'));
  [-1, 1].forEach((s) => [-1, 1].forEach((z) => hg.add(K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.34, 10), S.m.steel, 'post', [s * 0.11, 0, z * 0.04]))));
  const top = K.mesh(new T.ConeGeometry(0.085, 0.09, 32), K.M.gloss(SIG.warn, { roughness: 0.5 }), 'sand', [0, 0.06, 0], [PI, 0, 0]), bot = K.mesh(new T.ConeGeometry(0.09, 0.07, 32), top.material, 'sand', [0, -0.11, 0]); hg.add(top, bot);
  return (t, p) => { const { seg, E } = K; const k = seg(p, 0.05, 0.75); top.scale.setScalar(Math.max(0.05, 1 - k)); bot.scale.setScalar(0.3 + 0.7 * k); hg.rotation.z = E.io(seg(p, 0.78, 1)) * PI; if (p >= 1 || p <= 0) { hg.rotation.z = 0; } fx.ring.at(seg(p, 0.78, 1)); }; };
// circular arrows: retry, regression
B.cycle = (variant) => (S) => { const { K, obj, fx, T } = S; const g = K.grp('arrows', null, [0, 0.2, 0]); obj.add(g); const mat = variant === 'regression' ? S.m.accent : K.M.gloss(SIG.warn, { roughness: 0.2 });
  [0, PI].forEach((a) => { const arc = K.mesh(new T.TorusGeometry(0.15, 0.028, 14, 48, PI * 0.8), mat, 'arc', [0, 0, 0], [0, 0, a + 0.15]); const head = K.mesh(new T.ConeGeometry(0.06, 0.09, 20), mat, 'arrowhead'); const ang = a + 0.15 + PI * 0.8; head.position.set(Math.cos(ang) * 0.15, Math.sin(ang) * 0.15, 0); head.rotation.z = ang; g.add(arc, head); });
  if (variant === 'regression') { const c = P.checkTube(S, S.m.ok, 0.9, 0.02); g.add(c); g.check = c; }
  return (t, p) => { const { seg, E, bump } = K; g.rotation.z = (variant === 'regression' ? 1 : -1) * E.io(seg(p, 0.05, 0.75)) * PI * 2; if (g.check) { g.check.rotation.z = -g.rotation.z; g.check.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.7, 0.9)))); } fx.ring.at(seg(p, 0.7, 1)); S.glint(bump(p, 0.75, 1), [0.1, 0.32, 0.05]); }; };
// token stacks: queued, token coins
B.tokens = (variant) => (S) => { const { K, obj, fx, T } = S; const coins = [0, 1, 2, 3].map((i) => { const c = K.mesh(new T.CylinderGeometry(0.11, 0.11, 0.04, 48), variant === 'coins' ? S.m.gold : (i === 3 ? S.m.accent : S.m.grey), 'token', [0, 0.03 + i * 0.048, 0]); obj.add(c); return c; });
  if (variant === 'coins') { const lab = S.glyph('T', 0.12, { size: 150, color: '#7a5200' }); lab.rotation.x = -PI / 2; lab.position.set(0, 0.03 + 3 * 0.048 + 0.021, 0); obj.add(lab); coins.lab = lab; }
  return (t, p) => { const { seg, E } = K; coins.forEach((c, i) => { const k = p <= 0 ? 1 : E.in(seg(p, 0.08 + i * 0.12, 0.26 + i * 0.12)); c.position.y = 0.03 + i * 0.048 + (1 - k) * 0.4; K.sq(c, 1 - 0.15 * K.bump(p, 0.26 + i * 0.12, 0.34 + i * 0.12)); }); if (coins.lab) coins.lab.position.y = coins[3].position.y + 0.021; fx.ring.at(seg(p, 0.6, 0.85)); S.glint(K.bump(p, 0.7, 0.95), [0.06, 0.25, 0.06]); }; };
// skip chevrons
B.skip = (S) => { const { K, obj, fx } = S; const ch = [0, 1].map((i) => { const c = K.mesh(K.ext(K.path('M -4 10 L 6 0 L -4 -10 L -9 -10 L 1 0 L -9 10 Z', 0.012), 0.06, 0.012, 2, 2), i ? S.m.grey : K.M.gloss(SIG.idle), 'chevron', [-0.06 + i * 0.12, 0.17, 0]); obj.add(c); return c; });
  return (t, p) => { const { seg, E } = K; ch.forEach((c, i) => { c.position.x = -0.06 + i * 0.12 + Math.sin(seg(p, 0.1 + i * 0.08, 0.6 + i * 0.08) * PI) * 0.08; }); fx.ring.at(seg(p, 0.5, 0.8)); }; };
// shield / padlock / key / vault / firewall / fingerprint / radar / bug
B.shield = (S) => { const { K, obj, fx } = S; const sh = K.grp('shield', [K.mesh(K.ext(K.path('M 0 10 Q 8 10 8 6 L 8 -1 Q 8 -7 0 -11 Q -8 -7 -8 -1 L -8 6 Q -8 10 0 10 Z', 0.018), 0.07, 0.016, 4, 14), S.m.accent, 'shield')], [0, 0.22, 0]); const c = P.checkTube(S, S.m.white, 1.3, 0.05); sh.add(c); obj.add(sh);
  return (t, p) => { const { seg, E, bump } = K; sh.position.y = 0.22 + 0.06 * E.back(seg(p, 0.1, 0.35)) * (1 - E.io(seg(p, 0.75, 1))); c.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.3, 0.5), 2))); fx.pulse.position.set(0, 0.26, 0.05); fx.pulse.at(seg(p, 0.34, 0.7)); S.burst(p, 0.36, [0.1, 0.3, 0.05]); fx.halo.material.opacity = 0.45 * bump(p, 0.3, 0.9); }; };
B.padlock = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.26, 0.21, 0.12, 0.04), S.m.gold, 'lock-body', [0, 0.115, 0]), K.mesh(new T.CylinderGeometry(0.022, 0.022, 0.01, 20), S.m.ink, 'keyhole', [0, 0.12, 0.062], [PI / 2, 0, 0])); const sh = K.mesh(new T.TorusGeometry(0.08, 0.022, 14, 40, PI), S.m.chrome, 'shackle', [0, 0.22, 0]); obj.add(sh);
  return (t, p, v) => { const { seg, E } = K; const up = E.out(seg(p, 0.1, 0.3)) * (1 - E.in(seg(p, 0.5, 0.58))); sh.position.y = 0.22 + 0.07 * up; sh.rotation.y = up * 0.6; fx.ok.at(seg(p, 0.58, 0.88)); S.burst(p, 0.58, [0, 0.3, 0.05]); const k = seg(p, 0.58, 0.68); if (k > 0 && k < 1) v.shake = [0, Math.sin(k * 30) * 0.004]; }; };
B.key = (S) => { const { K, obj, fx, T } = S; const key = K.grp('key', [K.mesh(new T.TorusGeometry(0.07, 0.022, 14, 40), S.m.gold, 'bow', [-0.17, 0, 0]), K.mesh(K.box(0.24, 0.035, 0.03, 0.01), S.m.gold, 'shaft', [0.02, 0, 0]), K.mesh(K.box(0.03, 0.06, 0.03, 0.008), S.m.gold, 'bit', [0.1, -0.035, 0]), K.mesh(K.box(0.03, 0.045, 0.03, 0.008), S.m.gold, 'bit', [0.05, -0.03, 0])], [0, 0.2, 0]); obj.add(key);
  return (t, p) => { const { seg, E, bump } = K; key.position.x = -0.06 * bump(p, 0, 0.25) + 0.05 * E.out(seg(p, 0.15, 0.3)); key.rotation.x = E.back(seg(p, 0.3, 0.55), 1.4) * (PI / 2) * (1 - E.io(seg(p, 0.8, 1))); S.burst(p, 0.5, [0.16, 0.2, 0.03]); S.glint(bump(p, 0.55, 0.85), [0.1, 0.24, 0.05]); }; };
B.vault = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.36, 0.36, 0.28, 0.04), S.m.ink, 'safe', [0, 0.19, 0])); const door = K.grp('door', [K.mesh(K.box(0.3, 0.3, 0.03, 0.02), S.m.steel, 'door', [0.15, 0, 0])], [-0.15, 0.19, 0.155]); obj.add(door); const dial = K.grp('dial', [K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.03, 40), S.m.chrome, 'dial', [0, 0, 0], [PI / 2, 0, 0]), K.mesh(K.box(0.012, 0.05, 0.01, 0.004), S.m.bad, 'pointer', [0, 0.03, 0.017])], [0.15, 0, 0.03]); door.add(dial); const glow = S.halo(SIG.gold, 0.4); glow.position.set(0, 0.19, 0.12); obj.add(glow);
  return (t, p) => { const { seg, E, bump } = K; dial.rotation.z = E.io(seg(p, 0.05, 0.4)) * PI * 3; door.rotation.y = -E.back(seg(p, 0.45, 0.65), 1.3) * 1.1 * (1 - E.io(seg(p, 0.82, 1))); glow.material.opacity = 0.7 * bump(p, 0.5, 0.95); }; };
B.firewall = (S) => { const { K, obj, fx, T } = S; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) obj.add(K.mesh(K.box(0.13, 0.08, 0.1, 0.012), (r + c) % 2 ? S.m.accent : S.K.M.gloss(0xC2410C), 'brick', [-0.14 + c * 0.14 + (r % 2 ? 0.035 : 0), 0.045 + r * 0.088, 0])); const orb = K.mesh(new T.SphereGeometry(0.04, 20, 14), K.M.emit(SIG.bad, 1.4, 0x220000), 'threat'); obj.add(orb);
  return (t, p, v) => { const { seg, E } = K; const k = seg(p, 0.1, 0.4), b = seg(p, 0.4, 0.8); orb.visible = p > 0.1 && p < 0.8; orb.position.set(0, 0.16 + (b > 0 ? Math.sin(b * PI) * 0.12 : 0), b > 0 ? 0.08 + E.out(b) * 0.45 : 0.5 - E.in(k) * 0.42); S.burst(p, 0.4, [0, 0.16, 0.08]); fx.pulse.position.set(0, 0.16, 0.07); fx.pulse.material.color.setHex(SIG.bad); fx.pulse.at(seg(p, 0.4, 0.7)); const q = seg(p, 0.4, 0.5); if (q > 0 && q < 1) v.shake = [Math.sin(q * 40) * 0.005, 0]; }; };
B.fingerprint = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.3, 0.36, 0.05, 0.06), S.m.ink, 'pad', [0, 0.19, 0])); const arcs = [0.04, 0.07, 0.1, 0.13].map((r, i) => { const a = K.mesh(new T.TorusGeometry(r, 0.008, 8, 40, PI * 1.3), K.M.emit(S.accent, 0.4, 0x111111), 'ridge', [0, 0.19, 0.03], [0, 0, -0.65 + i * 0.1]); obj.add(a); return a; }); const scan = K.mesh(K.box(0.26, 0.008, 0.01, 0.003), K.M.emit(SIG.ok, 2, 0x0a1a10), 'scanline', [0, 0.05, 0.035]); obj.add(scan);
  return (t, p) => { const { seg, bump } = K; const k = seg(p, 0.1, 0.6); scan.visible = k > 0 && k < 1; scan.position.y = 0.05 + 0.28 * k; arcs.forEach((a, i) => { a.material.emissive.setHex(p > 0.62 ? SIG.ok : S.accent); a.material.emissiveIntensity = 0.4 + 2 * bump(p, 0.15 + i * 0.1, 0.5 + i * 0.1) + (p > 0.62 ? 1 : 0); }); fx.ok.at(seg(p, 0.62, 0.92)); }; };
B.radar = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(new T.CylinderGeometry(0.2, 0.22, 0.04, 56), S.m.ink, 'scope', [0, 0.02, 0])); [0.07, 0.13, 0.19].forEach((r) => obj.add(K.mesh(new T.TorusGeometry(r, 0.004, 6, 56), K.M.emit(SIG.ok, 0.6, 0x001100), 'grid', [0, 0.042, 0], [PI / 2, 0, 0])));
  const beam = K.mesh(new T.CircleGeometry(0.19, 32, 0, 0.7), new T.MeshBasicMaterial({ color: SIG.ok, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false }), 'sweep', [0, 0.044, 0], [-PI / 2, 0, 0]); beam.material.name = 'sweep'; obj.add(beam); const blip = K.mesh(new T.SphereGeometry(0.018, 14, 10), K.M.emit(SIG.bad, 2, 0x220000), 'blip', [0.09, 0.05, -0.08]); obj.add(blip);
  return (t, p) => { const { seg, bump } = K; beam.rotation.z = -(t * 1.5 + seg(p, 0, 1) * PI * 4); blip.visible = p > 0.35; blip.scale.setScalar(1 + 0.6 * bump(p, 0.35, 0.6)); fx.pulse.position.set(0.09, 0.06, -0.08); fx.pulse.rotation.x = -PI / 2; fx.pulse.material.color.setHex(SIG.bad); fx.pulse.at(seg(p, 0.35, 0.65)); }; };
B.bug = (S) => { const { K, obj, fx, T } = S; const bug = K.grp('bug', [K.mesh(new T.SphereGeometry(0.12, 40, 28), S.m.bad, 'shell', [0, 0, 0], [0, 0, 0], [1, 0.6, 1.25]), K.mesh(new T.SphereGeometry(0.06, 28, 20), S.m.ink, 'head', [0, 0.01, 0.15]), K.mesh(K.box(0.006, 0.07, 0.24, 0.002), S.m.ink, 'seam', [0, 0.072, -0.01])], [0, 0.09, 0]); const legs = [];
  [-1, 1].forEach((s) => [-0.07, 0, 0.07].forEach((z) => { const l = K.mesh(new T.CylinderGeometry(0.007, 0.007, 0.1, 8), S.m.ink, 'leg', [s * 0.13, -0.03, z], [0, 0, s * 1.1]); legs.push(l); bug.add(l); })); [-1, 1].forEach((s) => bug.add(K.mesh(K.tube([[s * 0.02, 0.04, 0.19], [s * 0.06, 0.1, 0.24]], 0.006, 8, 6), S.m.ink, 'antenna'))); obj.add(bug);
  const net = K.mesh(new T.TorusGeometry(0.2, 0.012, 10, 56), S.m.ok, 'catch-ring', [0, 0.1, 0], [PI / 2, 0, 0]); obj.add(net);
  return (t, p) => { const { seg, E, bump } = K; legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 16 + i) * 0.35 * (p < 0.5 ? 1 : 0.2))); bug.position.x = Math.sin(seg(p, 0, 0.5) * PI * 2) * 0.06; const k = E.back(seg(p, 0.45, 0.65), 1.4); net.visible = p > 0.44 && p < 0.95; net.scale.setScalar(Math.max(0.001, 1.6 - 0.6 * k)); net.position.y = 0.1 + 0.3 * (1 - k); fx.ok.at(seg(p, 0.62, 0.9)); }; };
// monitoring: logs, trace, metrics, heartbeat, bell, flame graph, breakpoint, magnifier
B.logs = (S) => { const { K, obj, fx, T } = S; const tex = S.linesTex(Array.from({ length: 16 }, (_, i) => [10 + (i % 3) * 8, 6 + i * 10, 40 + ((i * 29) % 60), ['#94a3b8', '#94a3b8', '#F5A524', '#94a3b8', '#EF4444', '#22C55E'][i % 6]]), { bg: '#0f172a', h: 160, lh: 6 }); tex.wrapT = T.RepeatWrapping;
  obj.add(K.mesh(K.box(0.34, 0.4, 0.04, 0.03), S.m.ink, 'panel', [0, 0.21, 0])); const scr = P.screen(S, 0.3, 0.36, tex); scr.position.set(0, 0.21, 0.021); obj.add(scr);
  return (t, p) => { tex.offset.y = t * 0.05 + K.seg(p, 0, 1) * 1.2; S.pop(p, 0.6, 0.85, 0.04); fx.ring.at(K.seg(p, 0.7, 1)); }; };
B.trace = (S) => { const { K, obj, fx } = S; obj.add(K.mesh(K.box(0.44, 0.32, 0.03, 0.03), S.m.white, 'panel', [0, 0.17, 0])); const bars = [[0, 0.36, 0x2F6BFF], [0.04, 0.2, 0x7C5CFF], [0.1, 0.12, 0x12B5A5], [0.16, 0.18, 0xF2711C], [0.06, 0.08, 0xE45FA8]].map(([x, w, c], i) => { const g = K.box(w, 0.035, 0.012, 0.01); g.translate(w / 2, 0, 0); const b = K.mesh(g, K.M.gloss(c), 'span', [-0.19 + x, 0.28 - i * 0.05, 0.018]); obj.add(b); return b; });
  return (t, p) => { const { seg, E } = K; bars.forEach((b, i) => { b.scale.x = p <= 0 ? 1 : Math.max(0.001, E.out(seg(p, 0.08 + i * 0.1, 0.3 + i * 0.1))); }); S.glint(K.bump(p, 0.65, 0.9), [0.15, 0.3, 0.05]); }; };
B.metrics = (variant) => (S) => { const { K, obj, fx } = S; const flame = variant === 'flame'; const bars = []; const spec = flame ? [[-0.15, 0.04, 0.38, 0xF2711C], [-0.17, 0.09, 0.2, 0xF5A524], [0.05, 0.09, 0.14, 0xEF4444], [-0.16, 0.14, 0.12, 0xFACC15], [0.06, 0.14, 0.08, 0xF5A524], [-0.15, 0.19, 0.06, 0xEF4444]] : [[-0.15, 0.4, SIG.data], [-0.05, 0.6, SIG.data], [0.05, 0.5, SIG.data], [0.15, 0.9, SIG.gold]];
  spec.forEach((s, i) => { if (flame) { const [x, y, w, c] = s; const g = K.box(w, 0.045, 0.06, 0.012); g.translate(w / 2, 0, 0); const b = K.mesh(g, K.M.gloss(c), 'frame', [x, y, 0]); b.userData.k = 'x'; bars.push(b); obj.add(b); } else { const [x, h, c] = s; const g = K.box(0.08, 0.36, 0.08, 0.02); g.translate(0, 0.18, 0); const b = K.mesh(g, K.M.gloss(c), 'bar', [x, 0.01, 0]); b.userData.h = h; b.scale.y = h; bars.push(b); obj.add(b); } });
  obj.add(K.mesh(K.box(0.44, 0.012, 0.14, 0.004), S.m.steel, 'axis', [0, 0.006, 0]));
  return (t, p) => { const { seg, E, bump } = K; bars.forEach((b, i) => { const k = p <= 0 ? 1 : E.back(seg(p, 0.08 + i * 0.09, 0.32 + i * 0.09), 1.4); if (b.userData.k === 'x') b.scale.x = Math.max(0.001, k); else b.scale.y = Math.max(0.02, b.userData.h * k); }); if (!flame) { fx.halo.material.color.setHex(SIG.gold); fx.halo.position.set(0.15, 0.3, -0.1); fx.halo.material.opacity = 0.5 * bump(p, 0.55, 0.95); } S.glint(bump(p, 0.65, 0.9), [0.15, 0.36, 0.06]); }; };
B.heartbeat = (S) => { const { K, obj, fx, T } = S; const tex = K.canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#04130b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#22C55E'; g.lineWidth = 5; g.shadowColor = '#22C55E'; g.shadowBlur = 8; g.beginPath(); const pts = [0, 64, 50, 64, 62, 64, 72, 30, 84, 100, 96, 64, 128, 64, 178, 64, 190, 64, 200, 30, 212, 100, 224, 64, 256, 64]; for (let i = 0; i < pts.length; i += 2) i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[i], pts[i + 1]); g.stroke(); }); tex.wrapS = T.RepeatWrapping;
  obj.add(K.mesh(K.box(0.42, 0.28, 0.12, 0.04), S.m.white, 'monitor', [0, 0.17, 0])); const scr = P.screen(S, 0.36, 0.2, tex); scr.position.set(0, 0.18, 0.061); obj.add(scr);
  return (t, p) => { tex.offset.x = t * 0.25 + K.seg(p, 0, 1) * 2; S.pop(p, 0.05, 0.35, 0.04); fx.ok.at(K.seg(p, 0.4, 0.7)); }; };
B.bell = (S) => { const { K, obj, fx, T } = S; const bell = K.grp('bell', [K.mesh(K.lathe([0, 0.2, 0.04, 0.2, 0.06, 0.17, 0.08, 0.08, 0.13, 0.01, 0.14, 0, 0, 0], 48, 0), S.m.gold, 'bell-body'), K.mesh(new T.SphereGeometry(0.03, 20, 14), S.m.chrome, 'clapper', [0, -0.01, 0]), K.mesh(new T.TorusGeometry(0.025, 0.008, 8, 20), S.m.gold, 'loop', [0, 0.22, 0])], [0, 0.07, 0]); obj.add(bell);
  return (t, p) => { const { wob, seg } = K; bell.rotation.z = wob(p, 0.08, 0.85, 4) * 0.45; fx.pulse.position.set(0, 0.15, 0.05); fx.pulse.material.color.setHex(SIG.warn); fx.pulse.at(seg(p, 0.15, 0.5)); fx.ring.at(seg(p, 0.4, 0.75)); }; };
B.breakpoint = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.44, 0.3, 0.03, 0.03), S.m.ink, 'editor', [0, 0.16, 0])); const lines = [0.2, 0.28, 0.16, 0.24].map((w, i) => { const l = K.mesh(K.box(w, 0.026, 0.01, 0.01), S.m.grey, 'line', [-0.08 + w / 2, 0.26 - i * 0.06, 0.018]); obj.add(l); return l; }); const dot = K.mesh(new T.SphereGeometry(0.024, 20, 14), K.M.emit(SIG.bad, 1.2, 0x220000), 'breakpoint', [-0.17, 0.2, 0.02]); obj.add(dot); const hl = K.mesh(K.box(0.4, 0.045, 0.004, 0.01), new T.MeshBasicMaterial({ color: SIG.warn, transparent: true, opacity: 0 }), 'highlight', [0, 0.2, 0.016]); hl.material.name = 'highlight'; obj.add(hl);
  return (t, p) => { const { seg, bump, E } = K; dot.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.08, 0.25), 2))); hl.material.opacity = 0.45 * bump(p, 0.25, 0.9); lines[1].material = p > 0.3 && p < 0.9 ? S.m.warn : S.m.grey; fx.pulse.position.set(-0.17, 0.2, 0.03); fx.pulse.material.color.setHex(SIG.bad); fx.pulse.at(seg(p, 0.2, 0.5)); }; };
B.magnifier = (S) => { const { K, obj, fx, T } = S; const mg = K.grp('magnifier', [K.mesh(new T.TorusGeometry(0.1, 0.02, 14, 56), S.m.chrome, 'rim'), K.mesh(new T.CylinderGeometry(0.097, 0.097, 0.012, 48), S.m.glass, 'lens', [0, 0, 0], [PI / 2, 0, 0]), K.mesh(new T.CylinderGeometry(0.022, 0.026, 0.16, 20), S.m.ink, 'handle', [0.11, -0.11, 0], [0, 0, PI / 4])], [0, 0.24, 0.05]); obj.add(mg); obj.add(K.mesh(K.box(0.4, 0.03, 0.2, 0.012), S.m.white, 'page', [0, 0.015, 0]));
  return (t, p) => { const { seg, bump } = K; const k = seg(p, 0.05, 0.6); mg.position.x = Math.sin(k * PI * 2) * 0.1; mg.position.y = 0.24 - 0.04 * bump(p, 0.05, 0.6); mg.rotation.z = Math.sin(k * PI * 2) * 0.15; S.glint(bump(p, 0.6, 0.85), [0, 0.26, 0.1]); fx.ok.at(seg(p, 0.62, 0.92)); }; };
// collaboration
B.chat = (S) => { const { K, obj, fx } = S; const a = P.bubble(S, S.m.accent); a.position.set(-0.08, 0.3, 0); const b = P.bubble(S, S.m.white, 0.22, 0.14); b.position.set(0.1, 0.12, 0.06); b.scale.x = -1; obj.add(a, b); const dots = [-0.05, 0, 0.05].map((x) => { const d = K.mesh(new S.T.SphereGeometry(0.014, 12, 10), S.m.white, 'typing', [x, 0, 0.04]); a.add(d); return d; });
  return (t, p) => { const { seg, E, bump } = K; a.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.05, 0.25), 1.8))); const bs = p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.4, 0.6), 1.8)); b.scale.set(-bs, bs, bs); dots.forEach((d, i) => (d.position.y = 0.012 * Math.sin(t * 8 + i))); fx.pulse.position.set(-0.08, 0.3, 0.05); fx.pulse.at(seg(p, 0.2, 0.5)); }; };
B.handoff = (S) => { const { K, obj, fx, T } = S; const ringL = K.mesh(new T.TorusGeometry(0.08, 0.02, 12, 40), S.m.accent, 'from', [-0.18, 0.12, 0], [PI / 2, 0, 0]), ringR = K.mesh(new T.TorusGeometry(0.08, 0.02, 12, 40), S.m.ok, 'to', [0.18, 0.12, 0], [PI / 2, 0, 0]); obj.add(ringL, ringR); const baton = K.mesh(new T.CylinderGeometry(0.02, 0.02, 0.16, 20), S.m.gold, 'baton', [-0.18, 0.18, 0]); obj.add(baton);
  return (t, p) => { const { seg, E } = K; const k = E.io(seg(p, 0.1, 0.6)); baton.position.set(K.lerp(-0.18, 0.18, k), 0.18 + Math.sin(k * PI) * 0.2, 0); baton.rotation.z = -k * PI * 2; fx.ok.position.set(0.18, 0.004, 0); fx.ok.at(seg(p, 0.58, 0.88)); S.burst(p, 0.6, [0.18, 0.2, 0]); }; };
B.megaphone = (S) => { const { K, obj, fx, T } = S; const mp = K.grp('megaphone', [K.mesh(new T.CylinderGeometry(0.12, 0.04, 0.26, 40, 1, true), K.M.gloss(S.accent, { side: T.DoubleSide }), 'horn', [0, 0, 0], [0, 0, -PI / 2]), K.mesh(K.box(0.04, 0.1, 0.05, 0.012), S.m.ink, 'grip', [-0.06, -0.08, 0])], [0, 0.2, 0]); obj.add(mp);
  return (t, p) => { const { seg, bump } = K; mp.rotation.z = 0.2 * bump(p, 0, 0.2) - 0.05; fx.pulse.position.set(0.2, 0.2, 0); fx.pulse.rotation.y = PI / 2; fx.pulse.at(seg(p, 0.2, 0.5)); fx.ring.position.set(0.25, 0.004, 0); fx.ring.at(seg(p, 0.45, 0.8)); }; };
// files
B.doc = (variant) => (S) => { const { K, obj, fx, T } = S; const page = K.grp('page', [K.mesh(K.box(0.28, 0.36, 0.025, 0.012), S.m.white, 'sheet')], [0, 0.2, 0]); obj.add(page); const lines = [0.18, 0.2, 0.12, 0.19, 0.15].map((w, i) => { const l = K.mesh(K.box(w, 0.018, 0.006, 0.006), variant === 'diff' ? (i % 2 ? S.m.ok : (i === 2 ? S.m.bad : S.m.grey)) : S.m.grey, 'line', [-0.1 + w / 2, 0.12 - i * 0.055, 0.015]); page.add(l); return l; });
  if (variant === 'diff') { const plus = S.glyph('±', 0.12, { size: 150, color: '#16a34a' }); plus.position.set(0.09, 0.13, 0.016); page.add(plus); }
  page.add(K.mesh(K.ext(K.path('M 0 0 L 6 0 L 0 -6 Z', 0.012), 0.026, 0.004, 2, 2), S.m.accent, 'corner', [0.104, 0.144, 0.004]));
  return (t, p) => { const { seg, E } = K; lines.forEach((l, i) => { l.scale.x = p <= 0 ? 1 : Math.max(0.001, E.out(seg(p, 0.12 + i * 0.09, 0.3 + i * 0.09))); }); page.rotation.y = 0.15 * Math.sin(seg(p, 0, 0.5) * PI); S.pop(p, 0.62, 0.85, 0.04); S.glint(K.bump(p, 0.7, 0.95), [0.1, 0.36, 0.04]); }; };
B.folder = (S) => { const { K, obj, fx } = S; obj.add(K.mesh(K.box(0.4, 0.26, 0.05, 0.03), S.m.accent, 'back', [0, 0.14, -0.03]), K.mesh(K.box(0.14, 0.04, 0.05, 0.015), S.m.accent, 'tab', [-0.12, 0.28, -0.03])); const doc = K.mesh(K.box(0.3, 0.22, 0.012, 0.01), S.m.white, 'doc', [0, 0.16, 0.0]); obj.add(doc); const front = K.grp('front', [K.mesh(K.box(0.42, 0.22, 0.03, 0.03), S.K.M.gloss(S.accent, { roughness: 0.15 }), 'front', [0, 0.11, 0])], [0, 0.0, 0.03]); obj.add(front);
  return (t, p) => { const { seg, E } = K; front.rotation.x = E.back(seg(p, 0.1, 0.35), 1.2) * 0.55 * (1 - E.io(seg(p, 0.8, 1))); doc.position.y = 0.16 + 0.12 * E.out(seg(p, 0.25, 0.5)) * (1 - E.io(seg(p, 0.7, 0.95))); S.glint(K.bump(p, 0.45, 0.75), [0.12, 0.34, 0.04]); }; };
B.repo = (S) => { const { K, obj, fx } = S; const book = K.grp('book', [K.mesh(K.box(0.3, 0.38, 0.07, 0.015), S.m.ink, 'cover'), K.mesh(K.box(0.28, 0.36, 0.06, 0.004), S.m.paper, 'pages', [0.008, 0, 0])], [0, 0.2, 0]); obj.add(book); const br = K.grp('branch-mark', null, [0, 0, 0.037]); book.add(br); br.add(K.mesh(K.tube([[-0.04, -0.09, 0], [-0.04, 0.09, 0]], 0.01, 12, 8), S.m.white, 'trunk'), K.mesh(K.tube([[-0.04, -0.02, 0], [0.05, 0.03, 0], [0.05, 0.09, 0]], 0.01, 16, 8), S.m.accent, 'branch'));
  return (t, p) => { const { seg, E, bump } = K; book.rotation.y = E.io(seg(p, 0.1, 0.7)) * PI * 2; S.pop(p, 0.05, 0.4, 0.06); S.glint(bump(p, 0.7, 0.95), [0.1, 0.36, 0.05]); }; };
B.browser = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.46, 0.34, 0.03, 0.03), S.m.white, 'window', [0, 0.18, 0]), K.mesh(K.box(0.46, 0.05, 0.034, 0.03), S.m.grey, 'chrome-bar', [0, 0.33, 0])); [0xff5f57, 0xfebc2e, 0x28c840].forEach((c, i) => obj.add(K.mesh(new T.CylinderGeometry(0.01, 0.01, 0.01, 16), K.M.gloss(c), 'traffic', [-0.2 + i * 0.03, 0.33, 0.018], [PI / 2, 0, 0])));
  const blocks = [[-0.1, 0.24, 0.2, 0.06, S.m.accent], [0.11, 0.24, 0.16, 0.06, S.m.grey], [-0.1, 0.12, 0.2, 0.12, S.m.grey], [0.11, 0.12, 0.16, 0.12, S.m.data]].map(([x, y, w, h, m]) => { const b = K.mesh(K.box(w, h, 0.012, 0.012), m, 'block', [x, y, 0.018]); obj.add(b); return b; });
  return (t, p) => { const { seg, E } = K; blocks.forEach((b, i) => b.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.1 + i * 0.1, 0.3 + i * 0.1), 1.4)))); S.glint(K.bump(p, 0.62, 0.9), [0.16, 0.34, 0.04]); fx.ok.at(seg(p, 0.6, 0.9)); }; };
// harness parts
B.wand = (S) => { const { K, obj, fx, T } = S; const w = K.grp('wand', [K.mesh(new T.CylinderGeometry(0.012, 0.016, 0.34, 16), S.m.ink, 'stick', [0, 0.17, 0]), K.mesh(new T.CylinderGeometry(0.017, 0.017, 0.05, 16), S.m.gold, 'band', [0, 0.06, 0])], [0, 0.02, 0]); const star = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.035 : 0.085, a = PI / 2 + (i * PI) / 5; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const st = K.mesh(K.ext(star, 0.035, 0.008, 2, 4), S.m.gold, 'star', [0, 0.36, 0]); w.add(st); w.rotation.z = -0.35; obj.add(w); const trail = K.grp('sparkles', [0, 1, 2, 3, 4, 5].map((i) => { const s = K.star(i % 2 ? 0xC4B5FD : 0xFDE68A, 0.08, 0); return s; })); obj.add(trail);
  return (t, p) => { const { seg, E, bump } = K; const sw = Math.sin(seg(p, 0.05, 0.6) * PI * 1.5) * 0.7 * bump(p, 0, 0.7); w.rotation.z = -0.35 + sw; st.rotation.y = t * 1.5 + p * 8; trail.children.forEach((s, i) => { const k = seg(p, 0.15 + i * 0.07, 0.55 + i * 0.07); s.visible = k > 0 && k < 1; const a = k * PI * 2 + i; s.position.set(Math.cos(a) * (0.1 + k * 0.15), 0.3 + k * 0.15 + Math.sin(a) * 0.08, 0.06); s.material.opacity = Math.sin(k * PI); }); S.burst(p, 0.5, [0.12, 0.42, 0.04]); fx.halo.material.color.setHex(0xC4B5FD); fx.halo.position.set(0.1, 0.36, -0.1); fx.halo.material.opacity = 0.55 * bump(p, 0.3, 0.95); }; };
B.skillCard = (S) => { const { K, obj, fx, T } = S; const card = K.grp('card', [K.mesh(K.box(0.28, 0.38, 0.03, 0.03), S.m.ink, 'card'), K.mesh(K.box(0.29, 0.39, 0.02, 0.032), K.M.emit(S.accent, 0.8, 0x110022), 'edge-glow', [0, 0, -0.004])], [0, 0.21, 0]); const em = S.glyph('S', 0.2, { size: 170, color: '#C4B5FD' }); em.position.set(0, 0.04, 0.016); card.add(em); [0.12, 0.16, 0.1].forEach((w, i) => card.add(K.mesh(K.box(w, 0.016, 0.004, 0.006), S.m.grey, 'line', [0, -0.08 - i * 0.035, 0.016]))); obj.add(card);
  return (t, p) => { const { seg, E, bump } = K; card.rotation.y = E.io(seg(p, 0.08, 0.5)) * PI * 2 + Math.sin(t * 0.8) * 0.08; card.position.y = 0.21 + 0.06 * bump(p, 0.05, 0.6); card.children[1].material.emissiveIntensity = 0.8 + 2.4 * bump(p, 0.4, 0.9); S.glint(bump(p, 0.55, 0.85), [0.1, 0.38, 0.04]); fx.pulse.position.set(0, 0.21, 0.03); fx.pulse.at(seg(p, 0.5, 0.85)); }; };
B.crystal = (S) => { const { K, obj, fx, T } = S; const gem = K.mesh(new T.OctahedronGeometry(0.12, 0), K.M.gem(S.accent), 'memory-crystal', [0, 0.25, 0], [0, 0, 0], [1, 1.4, 1]); gem.material.name = 'memory-crystal'; obj.add(gem); const orbit = K.mesh(new T.TorusGeometry(0.2, 0.008, 8, 64), S.m.gold, 'orbit', [0, 0.25, 0], [PI / 2.4, 0, 0]); obj.add(orbit); const motes = [0, 1, 2].map((i) => { const m = K.mesh(new T.SphereGeometry(0.018, 12, 10), K.M.emit(i ? 0xFDE68A : 0xC4B5FD, 1.6, 0x111111), 'memory'); obj.add(m); return m; }); obj.add(K.mesh(new T.CylinderGeometry(0.09, 0.11, 0.04, 40), S.m.ink, 'plinth', [0, 0.02, 0]));
  return (t, p) => { const { seg, E, bump } = K; gem.rotation.y = t * 0.8 + E.io(seg(p, 0.05, 0.8)) * PI * 2; gem.position.y = 0.25 + Math.sin(t * 1.6) * 0.01 + 0.04 * bump(p, 0.1, 0.8); motes.forEach((m, i) => { const a = t * 1.2 + i * 2.1 + seg(p, 0, 1) * PI * 4; const k = bump(p, 0.1, 0.9); m.position.set(Math.cos(a) * 0.2, 0.25 + Math.sin(a) * 0.08, Math.sin(a) * 0.2 * (1 - 0.5 * k)); m.scale.setScalar(1 + k); }); fx.halo.material.color.setHex(S.accent); fx.halo.position.set(0, 0.25, -0.12); fx.halo.material.opacity = 0.3 + 0.35 * bump(p, 0.2, 0.9); }; };
B.panes = (S) => { const { K, obj, fx, T } = S; const cols = [0x2F6BFF, 0x7C5CFF, 0x12B5A5, 0xF5A524]; const panes = cols.map((c, i) => { const m = new T.MeshPhysicalMaterial({ color: c, transparent: true, opacity: 0.55, roughness: 0.1, clearcoat: 1, side: T.DoubleSide }); m.name = 'context-pane'; const pn = K.mesh(K.box(0.3, 0.22, 0.012, 0.02), m, 'pane', [0, 0.06 + i * 0.07, 0]); pn.rotation.x = -PI / 2.6; obj.add(pn); return pn; });
  return (t, p) => { const { seg, E, bump } = K; panes.forEach((pn, i) => { const k = p <= 0 ? 1 : E.back(seg(p, 0.06 + i * 0.1, 0.28 + i * 0.1), 1.4); pn.position.y = 0.06 + i * 0.07 + (1 - k) * 0.3; pn.position.z = bump(p, 0.5, 0.85) * (i - 1.5) * 0.05; pn.material.opacity = 0.25 + 0.4 * k; }); S.glint(bump(p, 0.6, 0.9), [0.12, 0.34, 0.05]); }; };
B.plug = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.2, 0.24, 0.08, 0.04), S.m.white, 'socket', [0.13, 0.17, 0])); [-0.03, 0.03].forEach((y) => obj.add(K.mesh(K.box(0.012, 0.03, 0.01, 0.003), S.m.ink, 'slot', [0.13, 0.17 + y, 0.041])));
  const led = K.mesh(new T.SphereGeometry(0.014, 12, 10), K.M.emit(SIG.ok, 0.3, 0x001100), 'led', [0.2, 0.26, 0.042]); obj.add(led); const plug = K.grp('plug', [K.mesh(K.box(0.12, 0.1, 0.09, 0.025), S.m.accent, 'plug-body'), K.mesh(K.box(0.05, 0.012, 0.012, 0.003), S.m.chrome, 'prong', [0.08, 0.03, 0]), K.mesh(K.box(0.05, 0.012, 0.012, 0.003), S.m.chrome, 'prong', [0.08, -0.03, 0])], [-0.1, 0.17, 0.0]); plug.rotation.y = -PI / 2; plug.rotation.set(0, 0, 0); obj.add(plug); obj.add(K.mesh(K.tube([[-0.16, 0.17, 0], [-0.24, 0.12, 0], [-0.22, 0.02, 0.04]], 0.016, 20, 8), S.m.ink, 'cable'));
  return (t, p) => { const { seg, E } = K; const k = p <= 0 ? 0 : E.in(seg(p, 0.1, 0.38)) * (1 - E.io(seg(p, 0.82, 1))); plug.position.x = -0.12 + 0.11 * k; led.material.emissiveIntensity = p > 0.38 && p < 0.86 ? 2.6 : 0.3; S.burst(p, 0.38, [0.02, 0.17, 0.05]); fx.ok.position.set(0.1, 0.004, 0); fx.ok.at(seg(p, 0.38, 0.7)); }; };
B.toolPair = (S) => { const { K, obj, fx, T } = S; const gear = K.mesh(K.ext(K.gearShape(12, 0.11, 0.035, 0.03, 4), 0.05, 0.008, 2, 8), S.m.steel, 'gear', [0.06, 0.18, -0.02]); obj.add(gear); const wr = K.grp('wrench', [K.mesh(K.box(0.05, 0.28, 0.025, 0.012), S.m.accent, 'shank'), K.mesh(new T.TorusGeometry(0.05, 0.02, 10, 28, PI * 1.45), S.m.accent, 'jaw', [0, 0.17, 0], [0, 0, -PI * 0.22])], [-0.1, 0.16, 0.04]); wr.rotation.z = 0.6; obj.add(wr);
  return (t, p) => { const { seg, E, bump } = K; gear.rotation.z = E.io(seg(p, 0.2, 0.8)) * PI * 1.5; wr.rotation.z = 0.6 - 0.5 * bump(p, 0.05, 0.4); S.burst(p, 0.32, [-0.02, 0.24, 0.05]); fx.ok.at(seg(p, 0.6, 0.9)); }; };
B.dialKnob = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(new T.CylinderGeometry(0.2, 0.21, 0.05, 64), S.m.ink, 'plate', [0, 0.025, 0])); const notches = [0, 1, 2, 3, 4].map((i) => { const a = -PI * 0.75 + (i / 4) * PI * 1.5; const n = K.mesh(new T.SphereGeometry(0.014, 12, 10), K.M.emit([0x22C55E, 0x2F6BFF, 0x7C5CFF, 0xF5A524, 0xE45FA8][i], 0.4, 0x111111), 'model', [Math.sin(a) * 0.17, 0.055, -Math.cos(a) * 0.17]); obj.add(n); return n; });
  const knob = K.grp('knob', [K.mesh(new T.CylinderGeometry(0.11, 0.12, 0.08, 48), S.m.chrome, 'knob'), K.mesh(K.box(0.02, 0.012, 0.08, 0.004), S.m.accent, 'pointer', [0, 0.045, -0.05])], [0, 0.09, 0]); obj.add(knob);
  return (t, p) => { const { seg, E } = K; const sel = p <= 0 ? 0 : E.back(seg(p, 0.1, 0.5), 1.3) * 3; knob.rotation.y = -(-PI * 0.75 + (sel / 4) * PI * 1.5) + PI * 0.75 - PI * 0.75; notches.forEach((n, i) => (n.material.emissiveIntensity = Math.abs(i - sel) < 0.5 ? 2.6 : 0.4)); fx.ring.at(seg(p, 0.5, 0.8)); }; };
B.todo = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.32, 0.4, 0.03, 0.03), S.m.white, 'board', [0, 0.21, 0])); const rows = [0, 1, 2].map((i) => { const y = 0.32 - i * 0.1; obj.add(K.mesh(K.box(0.05, 0.05, 0.012, 0.012), S.m.grey, 'box', [-0.09, y, 0.018]), K.mesh(K.box(0.14, 0.02, 0.008, 0.008), S.m.grey, 'item', [0.03, y, 0.017])); const c = P.checkTube(S, S.m.ok, 0.55, 0.028); c.position.set(-0.09, y, 0); obj.add(c); return c; });
  return (t, p) => { const { seg, E } = K; rows.forEach((c, i) => c.scale.setScalar(p <= 0 ? 0.001 : Math.max(0.001, E.back(seg(p, 0.15 + i * 0.17, 0.3 + i * 0.17), 2)))); fx.ok.at(seg(p, 0.66, 0.95)); S.burst(p, 0.66, [0, 0.42, 0.05]); }; };
B.chain = (S) => { const { K, obj, fx, T } = S; const links = [0, 1, 2].map((i) => { const l = K.mesh(new T.TorusGeometry(0.07, 0.02, 12, 36), S.m.steel, 'link', [-0.12 + i * 0.12, 0.16, 0], [i % 2 ? PI / 2 : 0, 0, 0], [1.3, 0.8, 1]); obj.add(l); return l; });
  return (t, p) => { links.forEach((l, i) => { l.material = p > 0.15 + i * 0.18 && p > 0 ? S.m.ok : S.m.steel; l.position.y = 0.16 + 0.03 * K.bump(p, 0.15 + i * 0.18, 0.3 + i * 0.18); }); fx.ok.at(K.seg(p, 0.66, 0.95)); }; };
B.dice = (S) => { const { K, obj, fx, T } = S; const d = K.mesh(K.box(0.2, 0.2, 0.2, 0.05), S.m.white, 'die', [0, 0.11, 0]); obj.add(d); const pip = (x, y, z) => d.add(K.mesh(new T.SphereGeometry(0.018, 12, 10), S.m.bad, 'pip', [x, y, z])); pip(0, 0, 0.1); pip(0.05, 0.05, -0.1); pip(-0.05, -0.05, -0.1); [-0.05, 0.05].forEach((a) => [-0.05, 0.05].forEach((b) => pip(0.1, a, b)));
  return (t, p, v) => { const { seg, E } = K; const k = seg(p, 0.05, 0.6); d.position.set(Math.sin(k * PI) * 0.05, 0.11 + 4 * k * (1 - k) * 0.25, 0); d.rotation.set(E.out(k) * PI * 2, E.out(k) * PI, 0); fx.ring.at(seg(p, 0.6, 0.85)); const q = seg(p, 0.6, 0.68); if (q > 0 && q < 1) v.shake = [0, Math.sin(q * 30) * 0.004]; }; };
B.brushCard = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(K.box(0.4, 0.26, 0.03, 0.03), S.m.ink, 'card', [0, 0.14, 0])); [0.22, 0.3, 0.18].forEach((w, i) => obj.add(K.mesh(K.box(w, 0.022, 0.008, 0.008), S.m.grey, 'line', [-0.06 + w / 2 - 0.1, 0.2 - i * 0.05, 0.018]))); const br = K.grp('brush', [K.mesh(new T.CylinderGeometry(0.015, 0.018, 0.2, 14), K.M.gloss(0x9A6A43), 'handle', [0, 0.1, 0]), K.mesh(new T.CylinderGeometry(0.022, 0.018, 0.04, 14), S.m.chrome, 'ferrule', [0, 0.22, 0]), K.mesh(new T.ConeGeometry(0.026, 0.07, 14), S.m.accent, 'bristles', [0, 0.27, 0], [PI, 0, 0])], [0, 0.16, 0.1]); br.rotation.z = PI * 0.75; obj.add(br);
  return (t, p) => { const { seg, bump } = K; const k = seg(p, 0.05, 0.7); br.position.x = -0.12 + Math.sin(k * PI * 3) * 0.14; br.position.y = 0.2 - k * 0.06; [0, 1, 2].forEach((i) => {}); S.glint(bump(p, 0.15, 0.4), [-0.05, 0.22, 0.05]); S.glint(bump(p, 0.5, 0.8), [0.1, 0.16, 0.05]); fx.ok.at(seg(p, 0.7, 1)); }; };
B.coverage = (S) => { const { K, obj, fx, T } = S; obj.add(K.mesh(new T.TorusGeometry(0.15, 0.035, 14, 72), S.m.grey, 'track', [0, 0.2, 0])); const pts = []; for (let i = 0; i <= 64; i++) { const a = PI / 2 - (i / 64) * PI * 2; pts.push([Math.cos(a) * 0.15, 0.2 + Math.sin(a) * 0.15, 0.01]); } const arc = K.mesh(K.tube(pts, 0.04, 128, 12), S.m.ok, 'coverage'); obj.add(arc); const n = arc.geometry.index.count; const lab = S.glyph('87%', 0.16, { size: 96, color: '#16a34a' }); lab.position.set(0, 0.2, 0.02); obj.add(lab);
  return (t, p) => { const { seg, E } = K; const k = p <= 0 ? 0.87 : 0.87 * E.out(seg(p, 0.08, 0.6)); arc.geometry.setDrawRange(0, Math.max(6, Math.floor((n * k) / 6) * 6)); lab.scale.setScalar(p <= 0 ? 1 : Math.max(0.001, E.back(seg(p, 0.55, 0.75)))); fx.ok.at(seg(p, 0.6, 0.9)); }; };

/* ───────────── the 100 assets: id, name, category, emotion, use, builder ───────────── */
const C = (c) => CATS[c][1];
const ROWS = [
  ['wand', 'Prompt wand', 'harness', 'casts the enhanced prompt', 'Prompt enhancement', B.wand],
  ['skill-card', 'Skill card', 'harness', 'flips to a new skill', 'Skills picked for the task', B.skillCard],
  ['memory-crystal', 'Memory crystal', 'harness', 'glows with what it recalls', 'Project memory recall', B.crystal],
  ['context-stack', 'Context stack', 'harness', 'stacks the context', 'Context assembly', B.panes],
  ['mcp-plug', 'MCP plug', 'harness', 'plugs in and lights', 'MCP server / tool call', B.plug],
  ['tool-call', 'Tool call', 'harness', 'turns the gear', 'Tool invocation', B.toolPair],
  ['token-coins', 'Token coins', 'harness', 'coins drop in', 'Token usage and cost', B.tokens('coins')],
  ['brain-chip', 'Brain chip', 'harness', 'neurons light up', 'Model reasoning', B.chip('brain')],
  ['model-dial', 'Model dial', 'harness', 'clicks to a model', 'Model selection', B.dialKnob],
  ['todo-list', 'Todo list', 'harness', 'checks off three items', 'Agent todo list', B.todo],
  ['braces', 'Braces', 'code', 'types in', 'Code block', B.glyphTile({ glyph: '{ }', color: 0x2F6BFF })],
  ['tags', 'Markup tags', 'code', 'types in', 'HTML / JSX', B.glyphTile({ glyph: '</>', color: 0xF2711C })],
  ['function', 'Function', 'code', 'types in', 'Functions', B.glyphTile({ glyph: 'ƒx', color: 0x7C5CFF, shape: 'coin' })],
  ['lambda', 'Arrow function', 'code', 'types in', 'Callbacks', B.glyphTile({ glyph: '=>', color: 0x12B5A5, shape: 'hex' })],
  ['array', 'Array', 'code', 'types in', 'Lists and arrays', B.glyphTile({ glyph: '[ ]', color: 0x0EA5E9 })],
  ['json', 'JSON', 'code', 'types in', 'Config and data files', B.glyphTile({ glyph: '{"}', color: 0xF5A524, ink: '#3b2a00' })],
  ['regex', 'Regex', 'code', 'types in', 'Search patterns', B.glyphTile({ glyph: '.*', color: 0xE45FA8, shape: 'hex' })],
  ['terminal', 'Terminal', 'code', 'prompt blinks in', 'Terminal command', B.glyphTile({ glyph: '>_', color: 0x111827, ink: '#4ADE80' })],
  ['class', 'Class', 'code', 'types in', 'Classes and types', B.glyphTile({ glyph: 'cls', color: 0x5B5BF0, shape: 'coin' })],
  ['hash', 'Hash map', 'code', 'types in', 'Maps and lookups', B.glyphTile({ glyph: '#', color: 0x1F4FA3, shape: 'hex' })],
  ['snippet', 'Code snippet', 'code', 'lines write in', 'File contents', B.snippet],
  ['module', 'Modules', 'code', 'stack into place', 'Modules and packages', B.module],
  ['server', 'Server', 'infra', 'boots up', 'Backend server', B.rack(1)],
  ['rack', 'Server rack', 'infra', 'LEDs cascade', 'Infrastructure', B.rack(4)],
  ['cluster', 'Cluster', 'infra', 'racks wake in turn', 'Clusters', B.rack(3, 3)],
  ['container', 'Container', 'infra', 'drops into place', 'Docker container', B.container(1)],
  ['pod', 'Pod', 'infra', 'containers land in turn', 'Kubernetes pod', B.container(3)],
  ['cloud', 'Cloud', 'infra', 'puffs up', 'Cloud environment', B.cloud('plain')],
  ['cloud-up', 'Cloud upload', 'infra', 'sends it up', 'Upload / deploy to cloud', B.cloud('up')],
  ['cdn', 'CDN', 'infra', 'edges light up', 'Edge network', B.cloud('cdn')],
  ['load-balancer', 'Load balancer', 'infra', 'splits the traffic', 'Traffic routing', B.balancer],
  ['gateway', 'API gateway', 'infra', 'lets a request through', 'API gateway', B.gateway],
  ['queue', 'Queue', 'infra', 'moves the line on', 'Job queue', B.queue],
  ['gpu', 'GPU', 'infra', 'fans spin up', 'Compute', B.chip('gpu')],
  ['database', 'Database', 'db', 'stacks up', 'Database', B.db('plain')],
  ['sql', 'SQL database', 'db', 'stacks up', 'SQL', B.db('sql')],
  ['nosql', 'Document store', 'db', 'stacks up', 'NoSQL', B.db('nosql')],
  ['replica', 'Replica', 'db', 'syncs across', 'Replication', B.db('replica')],
  ['migration', 'Migration', 'db', 'turns the schema', 'Schema migration', B.db('migration')],
  ['table', 'Table', 'db', 'rows light in turn', 'Tables and rows', B.table],
  ['cache', 'Cache', 'db', 'flashes fast', 'Caching', B.cache],
  ['backup', 'Backup', 'db', 'shield snaps on', 'Backups', B.db('backup')],
  ['shard', 'Shards', 'db', 'splits and rejoins', 'Sharding', B.db('shard')],
  ['vector-db', 'Vector store', 'db', 'embeddings orbit', 'Embeddings / RAG', B.db('vector')],
  ['pipeline', 'Pipeline', 'cicd', 'stages turn green', 'CI pipeline', B.pipeline],
  ['build', 'Build', 'cicd', 'gear turns, box seals', 'Build step', B.build],
  ['rocket', 'Rocket', 'cicd', 'launches', 'Deploy', B.rocket],
  ['release-tag', 'Release tag', 'cicd', 'swings into place', 'Version tag', B.tag],
  ['artifact', 'Artifact', 'cicd', 'opens on the gem', 'Build artifact', B.artifact],
  ['branch', 'Branch', 'cicd', 'branches off', 'Git branch', B.git('branch')],
  ['merge', 'Merge', 'cicd', 'joins the lines', 'Merge', B.git('merge')],
  ['pull-request', 'Pull request', 'cicd', 'opens the request', 'Pull request', B.git('pr')],
  ['commit', 'Commit', 'cicd', 'adds a commit', 'Commit', B.git('commit')],
  ['cron', 'Schedule', 'cicd', 'hands sweep round', 'Scheduled jobs', B.dial('clock')],
  ['test-tube', 'Test tube', 'test', 'bubbles, turns green', 'A test', B.tubes(1)],
  ['test-rack', 'Test suite', 'test', 'each tube turns green', 'Test suite', B.tubes(3)],
  ['assert', 'Assertion', 'test', 'flips to pass', 'Assertion passed', B.coin(SIG.ok, 'check')],
  ['coverage', 'Coverage', 'test', 'fills to 87 %', 'Test coverage', B.coverage],
  ['e2e-chain', 'End-to-end', 'test', 'links light in turn', 'E2E tests', B.chain],
  ['flaky', 'Flaky test', 'test', 'tumbles', 'Flaky tests', B.dice],
  ['regression', 'Regression', 'test', 'runs it back, passes', 'Regression suite', B.cycle('regression')],
  ['benchmark', 'Benchmark', 'test', 'times the run', 'Benchmarks', B.dial('stopwatch')],
  ['lint', 'Lint', 'test', 'brushes it clean', 'Lint and format', B.brushCard],
  ['shield', 'Shield', 'sec', 'raises, check snaps on', 'Security pass', B.shield],
  ['padlock', 'Padlock', 'sec', 'clicks shut', 'Locked / authenticated', B.padlock],
  ['key', 'Key', 'sec', 'turns', 'API key / credentials', B.key],
  ['radar', 'Scanner', 'sec', 'sweeps, finds a blip', 'Vulnerability scan', B.radar],
  ['vuln-bug', 'Vulnerability', 'sec', 'gets caught', 'Vulnerability found', B.bug],
  ['vault', 'Vault', 'sec', 'dial spins, door swings', 'Secrets vault', B.vault],
  ['firewall', 'Firewall', 'sec', 'blocks the threat', 'Network policy', B.firewall],
  ['fingerprint', 'Fingerprint', 'sec', 'scans, turns green', 'Identity check', B.fingerprint],
  ['token-badge', 'Access token', 'sec', 'flips', 'Tokens and sessions', B.coin(0x5B5BF0, 'JWT')],
  ['logs', 'Logs', 'mon', 'lines scroll', 'Logs', B.logs],
  ['trace', 'Trace', 'mon', 'spans slide in', 'Traces', B.trace],
  ['metrics', 'Metrics', 'mon', 'bars grow, best glows', 'Metrics', B.metrics('bars')],
  ['magnifier', 'Magnifier', 'mon', 'searches the page', 'Search / inspect', B.magnifier],
  ['heartbeat', 'Heartbeat', 'mon', 'beats steady', 'Health check', B.heartbeat],
  ['alert-bell', 'Alert', 'mon', 'rings', 'Alerts', B.bell],
  ['gauge', 'Gauge', 'mon', 'needle swings up', 'Load / context meter', B.dial('gauge')],
  ['flame-graph', 'Flame graph', 'mon', 'frames stack up', 'Profiling', B.metrics('flame')],
  ['breakpoint', 'Breakpoint', 'mon', 'stops on the line', 'Debugging', B.breakpoint],
  ['chat', 'Chat', 'collab', 'bubbles pop', 'Messages', B.chat],
  ['handoff', 'Handoff', 'collab', 'passes the baton', 'Agent handoff', B.handoff],
  ['approval-coin', 'Approval', 'collab', 'flips to approved', 'Human approval', B.coin(SIG.gold, 'check')],
  ['megaphone', 'Announcement', 'collab', 'broadcasts', 'Notifications', B.megaphone],
  ['document', 'Document', 'files', 'lines write in', 'Read / write file', B.doc('doc')],
  ['folder', 'Folder', 'files', 'opens, a page rises', 'List files', B.folder],
  ['repo', 'Repository', 'files', 'turns the book', 'GitHub repository', B.repo],
  ['diff', 'Diff', 'files', 'changes write in', 'Edit / diff', B.doc('diff')],
  ['browser', 'Browser', 'files', 'page loads in', 'Preview', B.browser],
  ['success', 'Success', 'state', 'pops with a check', 'Completed', B.coin(SIG.ok, 'check', { confetti: true })],
  ['warning', 'Warning', 'state', 'wobbles', 'Needs attention', B.warning],
  ['failure', 'Failure', 'state', 'shakes no', 'Failed', B.coin(SIG.bad, 'x', { flip: false, shake: true })],
  ['waiting', 'Waiting', 'state', 'sand runs out', 'Waiting for approval / dependency', B.hourglass],
  ['retry', 'Retry', 'state', 'spins round again', 'Retrying', B.cycle('retry')],
  ['queued', 'Queued', 'state', 'tokens stack', 'Queued', B.tokens('queued')],
  ['paused', 'Paused', 'state', 'breathes', 'Paused', B.orb('paused')],
  ['cancelled', 'Cancelled', 'state', 'gets struck through', 'Cancelled', B.orb('cancelled')],
  ['skipped', 'Skipped', 'state', 'skips ahead', 'Skipped', B.skip],
  ['running', 'Running', 'state', 'spins', 'Running', B.orb('running')],
];

/* ───────────── choreography: one script per object (grammar in opendevv-gl-motion.js) ─────────────
 * Layered on the object's mechanism through a motion group, so each of the 100 has its own body language. */
const MOTION = {
  wand: 'spiral:0-.4 sparks@.42 star@.6 rock:.6-1',
  'skill-card': 'flipx:.05-.45 pop:.45-.7 halo@.5',
  'memory-crystal': 'float:0-.9 spin:.1-.7*.5 halo@.4 pulse@.6',
  'context-stack': 'slam:0-.55 dust@.42 jelly:.55-.9',
  'mcp-plug': 'slide:0-.4 zoom:.3-.6 sparks@.5 nod:.62-.9',
  'tool-call': 'twist:0-.5 pulse@.5 hop:.55-.85',
  'token-coins': 'bounce3:0-.7 star@.72',
  'brain-chip': 'pulse:0-.9 halo@.3 sparks@.55',
  'model-dial': 'tilt:0-.25 sway:.2-.7 ok@.72',
  'todo-list': 'peek:0-.2 nod:.65-.9 confetti@.7',
  braces: 'flipz:.05-.5 jelly:.5-.8 star@.6',
  tags: 'slide:0-.6 rock:.6-.95 sparks@.62',
  'function': 'spin:0-.6*2 pop:.6-.85 halo@.62',
  lambda: 'spiral:0-.55 nod:.6-.9',
  array: 'bounce3:0-.6 slide:.6-1*.5',
  json: 'tilt:0-.3 shake:.3-.5 pop:.55-.8 ok@.6',
  regex: 'twist:0-.7 sparks@.4 star@.72',
  terminal: 'zoom:0-.4 nod:.4-.7 pulse@.5',
  'class': 'flipx:0-.5 float:.5-1 halo@.55',
  hash: 'swing:0-.8 ring@.3',
  snippet: 'peek:0-.3 float:.2-.8 star@.8',
  module: 'slam:0-.55 dust@.42 rock:.6-1',
  server: 'breathe:0-1 pulse@.35 pulse@.65',
  rack: 'slam:.05-.6 dust@.4 shake:.6-.75',
  cluster: 'orbit:0-.8 ring@.5',
  container: 'hop:0-.4 spin:.4-.8*.5 dust@.4',
  pod: 'bounce3:0-.75 jelly:.75-1',
  cloud: 'float:0-1 sway:.2-.8',
  'cloud-up': 'spiral:0-.6 float:.5-1 sparks@.55',
  cdn: 'pulse:0-.8 ring@.2 ring@.5',
  'load-balancer': 'rock:0-.8 ok@.7',
  gateway: 'zoom:0-.4 slide:.4-.8 ring@.45',
  queue: 'slide:0-.8 nod:.8-1',
  gpu: 'shake:0-.5 pulse:.3-.8 sparks@.45 halo@.6',
  database: 'slam:0-.55 dust@.42 breathe:.6-1',
  sql: 'tilt:0-.3 spin:.25-.7*.5 ok@.72',
  nosql: 'twist:0-.6 jelly:.6-.9',
  replica: 'slide:0-.5 pop:.5-.8 halo@.55',
  migration: 'spiral:0-.6 slam:.6-1 dust@.88',
  table: 'peek:0-.4 nod:.45-.75',
  cache: 'zoom:0-.3 shake:.3-.4 float:.4-.9 sparks@.35',
  backup: 'flipx:0-.45 float:.5-1 halo@.5',
  shard: 'jelly:0-.4 orbit:.4-.95 sparks@.4',
  'vector-db': 'spiral:0-.7 halo@.5 star@.72',
  pipeline: 'slide:0-.7 pulse@.7',
  build: 'slam:0-.5 dust@.4 shake:.5-.65 pop:.65-.9',
  rocket: 'shake:0-.25 ring@.3',
  'release-tag': 'swing:0-.8 star@.4',
  artifact: 'spin:0-.6 pop:.6-.85 halo@.6',
  branch: 'sway:0-.8 sparks@.5',
  merge: 'slide:0-.5 jelly:.5-.8 ok@.55',
  'pull-request': 'zoom:0-.35 nod:.35-.7 confetti@.72',
  commit: 'slam:0-.5 dust@.4 nod:.55-.85',
  cron: 'rock:0-.9 ring@.25 ring@.75',
  'test-tube': 'shake:0-.35 swing:.35-.8 sparks@.5',
  'test-rack': 'bounce3:0-.7 ok@.72',
  assert: 'flipx:0-.45 pop:.45-.7 ok@.5',
  coverage: 'spiral:0-.5 breathe:.5-1 halo@.55',
  'e2e-chain': 'slide:0-.8 ok@.82',
  flaky: 'tumble:0-.55 rock:.55-.9',
  regression: 'spin:0-.7*-1 ok@.72',
  benchmark: 'zoom:0-.3 shake:.3-.6 pop:.62-.85 star@.66',
  lint: 'twist:0-.6 dust@.35 nod:.65-.9',
  shield: 'slam:0-.5 ring@.45 breathe:.55-1',
  padlock: 'shake:0-.3 pop:.4-.65 ok@.45',
  key: 'twist:0-.6 star@.62',
  radar: 'spin:0-.9*.5 pulse@.3 pulse@.6',
  'vuln-bug': 'shake:0-.6 slide:.1-.7 sparks@.62',
  vault: 'rock:0-.4 nod:.5-.8 halo@.55',
  firewall: 'slam:0-.55 dust@.42 sparks@.45',
  fingerprint: 'pulse:0-.7 ok@.7',
  'token-badge': 'flipz:0-.5 float:.5-1 star@.6',
  logs: 'peek:0-.3 slide:.3-.8 nod:.8-1',
  trace: 'sway:0-.8 ring@.5',
  metrics: 'tilt:0-.3 pop:.6-.85 star@.7',
  magnifier: 'orbit:0-.8 star@.7',
  heartbeat: 'pulse:0-.9 ring@.25 ring@.55',
  'alert-bell': 'swing:0-.75 pulse@.15 pulse@.45',
  gauge: 'tilt:0-.3 shake:.55-.7 ok@.72',
  'flame-graph': 'jelly:0-.6 sparks@.4',
  breakpoint: 'slam:0-.5 shake:.5-.6 halo@.55',
  chat: 'bounce3:0-.6 nod:.6-.9',
  handoff: 'slide:0-.6 twist:.6-.9 sparks@.6',
  'approval-coin': 'flipx:0-.5 pop:.5-.75 confetti@.55',
  megaphone: 'rock:0-.3 zoom:.3-.6 pulse@.4 pulse@.55',
  document: 'peek:0-.35 float:.3-.8 star@.7',
  folder: 'hop:0-.4 jelly:.4-.7 dust@.38',
  repo: 'rock:0-.35 spiral:.35-.85 star@.86',
  diff: 'slide:0-.4 shake:.4-.5 ok@.55',
  browser: 'zoom:0-.4 tilt:.4-.7 star@.72',
  success: 'hop:0-.4 spin:.4-.8',
  warning: 'shake:0-.4 swing:.4-.85',
  failure: 'tilt:.55-.9*-1 dust@.8',
  waiting: 'rock:0-.9',
  retry: 'spin:0-.6*-1 pop:.6-.85',
  queued: 'slide:0-.7 nod:.75-.95',
  paused: 'breathe:0-1',
  cancelled: 'shake:0-.35 tilt:.35-.7',
  skipped: 'bounce3:0-.6 slide:.5-.9',
  running: 'spin:0-.9*.5 pulse@.5',
};

const CAT = (window.OPENDEVV_3D = window.OPENDEVV_3D || { robots: [], utility: [], collections: {} });
CAT.utilityCategories = Object.fromEntries(Object.entries(CATS).map(([k, [label, c]]) => [k, { label, color: hex(c) }]));
const MO = window.OPENDEVV_MOTION;
CAT.utility = ROWS.map(([id, name, cat, emotion, use], i) => ({ id: 'u-' + id, n: i + 1, name, cat, emotion, use, story: MO && MOTION[id] ? MO.story(MOTION[id], emotion, false) : '' }));
ROWS.forEach(([id, name, cat, emotion, use, builder]) => {
  const script = MOTION[id] || ''; const dur = 2.6 + (script.split(' ').length > 3 ? 0.4 : 0);
  def('u-' + id, { name, group: 'utility', cat, dur, emotion, use, fit: [0.42, 0.22, 0.14], yaw: -0.38, sway: 0.2, shadow: 0.9, shadowOp: 0.38,
    build(K) {
      const S = stage(K, C(cat));
      // the object sits in a motion group, so its choreography stacks on top of whatever its own mechanism does
      const mg = K.grp('motion'); S.root.remove(S.obj); mg.add(S.obj); S.root.add(mg);
      const M = window.OPENDEVV_MOTION; if (M && script && M.hasBody(script)) S.popOff = true;
      const anim = builder(S);
      return { root: S.root, update(t, p, v) { S.reset(); anim(t, p, v); if (M && script) M.object(S, mg, script, p, t, K, v, dur); } };
    } });
});
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { utility: { name: "Utility objects", file: "opendevv-gl-utility.js", version: '1.1.0', date: '2026-12-14', count: 100, note: "Version stamp" } });
