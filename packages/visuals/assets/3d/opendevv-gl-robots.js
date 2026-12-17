/* opendevv-gl-robots.js: OpenDevv agent mascots. 100 glossy robots for the X3G engine (explainer-gl.js).
 *
 * One parametric rig: base (wheels · hover · feet · treads · ball), body (capsule · box · barrel · egg · cone),
 * head (dome · tv · pill · cube) with a dark visor and a canvas-drawn glowing face, antenna, two arms and a role prop.
 * Each robot's emotion (p 0..1) performs its job with one of 14 actions (think, type, scan, strike, raise, stamp,
 * launch, present, wave, hop, juggle, sweep, inspect, spin).
 *
 * Agent state: pass { state } in the view options (X3G.view(id, { state }) or OpenDevv's Mascot component).
 *   idle    · resting face, no halo            running · performs its action (the caller loops p)
 *   waiting · amber halo, waiting face          done    · green halo, happy face
 *   failed  · red halo, crossed eyes, slumped
 * Every frame is a pure function of (t, p, state): no Math.random(), no accumulated state (face redraws are cached).
 * Halos and rings use normal blending so they read on OpenDevv's light theme as well as the dark one (guide §6.4). */
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;

/* ───────────── collections (label, accent) — shared with the catalog and the app ───────────── */
const COL = {
  plan: ['Planning & reasoning', 0xF5A524], arch: ['Architecture & design', 0x7C5CFF], code: ['Coding & implementation', 0x2F6BFF],
  qa: ['QA & testing', 0x18A957], sec: ['Security & compliance', 0xE5484D], rev: ['Code review & quality', 0x0EA5E9],
  ops: ['DevOps & infrastructure', 0x12B5A5], doc: ['Research & documentation', 0xE45FA8], rel: ['Deployment & release', 0xF2711C],
  orch: ['Coordination & orchestration', 0x5B5BF0], rec: ['Operations & recovery', 0xE8A10C],
};
const SHELL = { w: 0xF5F7FB, c: 0xE3EBF6, s: 0xF2ECE1, g: 0x3A4252 };
const EYE = { idle: '#8BE8FF', work: '#8BE8FF', think: '#C6B8FF', happy: '#7DF0B0', fail: '#FF6B78', wait: '#FFC24D', sleep: '#6F8AA3' };
const STATE_HALO = { running: null, waiting: 0xF5A524, done: 0x22C55E, failed: 0xEF4444 };
const DUR = { write: 2.8, think: 3, type: 2.8, scan: 3, strike: 2.6, raise: 2.6, stamp: 2.6, launch: 3.2, present: 3, wave: 2.8, hop: 2.6, juggle: 3, sweep: 3, inspect: 2.8, spin: 2.8 };

/* ───────────── the face: two eyes drawn on a canvas, redrawn only when the expression changes ───────────── */
function drawFace(g, w, h, ex) {
  g.clearRect(0, 0, w, h);
  const col = EYE[ex] || EYE.idle; g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = col; g.shadowBlur = h * 0.16; g.lineWidth = h * 0.11;
  const y = h * 0.5, ew = w * 0.13, eh = h * 0.4, xs = [w * 0.32, w * 0.68];
  const pill = (x, yy, a, b) => { g.beginPath(); if (g.roundRect) g.roundRect(x - a / 2, yy - b / 2, a, b, Math.min(a, b) / 2); else g.rect(x - a / 2, yy - b / 2, a, b); g.fill(); };
  if (ex === 'happy') xs.forEach((x) => { g.beginPath(); g.arc(x, y + eh * 0.28, ew * 0.62, PI * 1.12, PI * 1.88); g.stroke(); });
  else if (ex === 'fail') xs.forEach((x) => { const s = ew * 0.42; g.beginPath(); g.moveTo(x - s, y - s); g.lineTo(x + s, y + s); g.moveTo(x + s, y - s); g.lineTo(x - s, y + s); g.stroke(); });
  else if (ex === 'think') xs.forEach((x) => pill(x + ew * 0.32, y - eh * 0.22, ew * 0.8, eh * 0.62));
  else if (ex === 'work') xs.forEach((x) => pill(x, y + eh * 0.06, ew * 1.3, eh * 0.42));
  else if (ex === 'wait') xs.forEach((x) => pill(x, y + eh * 0.16, ew * 1.05, eh * 0.4));
  else if (ex === 'sleep') xs.forEach((x) => pill(x, y + eh * 0.26, ew * 1.1, eh * 0.16));
  else xs.forEach((x) => pill(x, y, ew, eh));
}

/* A ring that reads on light backgrounds (normal blending, unlike K.ring's additive one). */
function nring(K, c, o = {}) {
  const m = K.mesh(new K.T.RingGeometry(o.inner || 0.86, 1, 72), new K.T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: K.T.DoubleSide }), o.name || 'ring');
  m.material.name = 'ring';
  if (o.flat !== false) m.rotation.x = -PI / 2;
  m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.08, o.r1 || 0.5, K.E.out(k))); m.material.opacity = (o.op || 0.75) * Math.pow(1 - k, 1.3); };
  m.at(-1); return m;
}
/* Code-lines texture for laptop / tablet screens (scrolls through texture offset). */
function codeTex(K, acc) {
  const tex = K.canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#0b1120'; g.fillRect(0, 0, w, h);
    const cols = ['#7DD3FC', '#C4B5FD', '#86EFAC', '#FDE68A', '#' + acc.toString(16).padStart(6, '0')];
    for (let i = 0; i < 12; i++) { const ind = [0, 8, 16, 8, 24, 16][i % 6]; const len = 30 + ((i * 37) % 60); g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.9; g.fillRect(10 + ind, 6 + i * 10, len, 5); }
  });
  tex.wrapT = K.T.RepeatWrapping; tex.wrapS = K.T.RepeatWrapping; return tex;
}

/* ───────────── props: built in grip space (origin = the hand, +y up, +z toward the camera) ───────────── */
const PROP = {
  clipboard(K, m, P) { const { T, mesh, grp } = K; const g = grp('clipboard', [mesh(K.box(0.13, 0.17, 0.012, 0.012), m.wood, 'board'), mesh(new T.PlaneGeometry(0.108, 0.14), m.paper, 'paper', [0, -0.005, 0.0075]), mesh(K.box(0.05, 0.022, 0.02, 0.006), m.trim, 'clip', [0, 0.083, 0.008])], [0, 0.07, 0.03]);
    const lines = K.canvasTex(64, 96, (gg) => { gg.fillStyle = '#9aa6b8'; for (let i = 0; i < 6; i++) gg.fillRect(10, 14 + i * 13, 34 + ((i * 11) % 14), 4); });
    P.check = K.decal(K.label('✓', { size: 120, color: '#18A957', w: 128, h: 128 }), 0.07, 0.07, 'check'); P.check.position.set(0.02, -0.02, 0.009); P.check.material.opacity = 0;
    g.add(K.decal(lines, 0.1, 0.13, 'lines'), P.check); g.children[g.children.length - 2].position.set(0, -0.005, 0.008); g.rotation.x = -0.35; return g; },
  pencil(K, m) { const { T, mesh, grp } = K; return grp('pencil', [mesh(new T.CylinderGeometry(0.009, 0.009, 0.11, 6), m.yellow, 'pencil-body', [0, 0.04, 0]), mesh(new T.ConeGeometry(0.009, 0.025, 6), m.wood, 'pencil-tip', [0, -0.028, 0], [PI, 0, 0]), mesh(new T.CylinderGeometry(0.0095, 0.0095, 0.018, 12), m.pink, 'eraser', [0, 0.104, 0])], [0, 0.02, 0.02]); },
  bulb(K, m, P) { const { T, mesh, grp } = K; P.bulb = mesh(new T.SphereGeometry(0.026, 24, 16), K.M.emit(0xFFD25A, 0.2, 0x5a4a1a), 'filament', [0, 0.085, 0]); P.bulb.material.name = 'filament';
    return grp('bulb', [mesh(new T.SphereGeometry(0.048, 32, 24), m.glass, 'glass', [0, 0.09, 0]), P.bulb, mesh(new T.CylinderGeometry(0.022, 0.026, 0.04, 24), m.trim, 'socket', [0, 0.035, 0])]); },
  chart(K, m, P) { const { mesh, grp } = K; const g = grp('chart', [mesh(K.box(0.2, 0.15, 0.012, 0.016), m.paper, 'board', [0, 0.1, 0])]); P.bars = [];
    [0.32, 0.55, 0.42, 0.85].forEach((h, i) => { const geo = K.box(0.03, 0.1, 0.014, 0.006); geo.translate(0, 0.05, 0); const b = mesh(geo, i === 3 ? m.gold : m.accent, 'bar', [-0.06 + i * 0.04, 0.04, 0.012]); b.userData.h = h; b.scale.y = h; P.bars.push(b); g.add(b); }); g.rotation.x = -0.15; return g; },
  puzzle(K, m, P) { const { T, mesh, grp } = K; P.spinner = grp('puzzle', [mesh(K.box(0.085, 0.085, 0.03, 0.012), m.accent, 'piece'), mesh(new T.SphereGeometry(0.02, 20, 14), m.accent, 'knob', [0, 0.05, 0], [0, 0, 0], [1, 1, 0.7]), mesh(new T.SphereGeometry(0.02, 20, 14), m.accent, 'knob', [0.05, 0, 0], [0, 0, 0], [1, 1, 0.7])], [0, 0.07, 0.02]); P.axis = 'y'; return P.spinner; },
  wand(K, m, P) { const { T, mesh, grp } = K; const star = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.018 : 0.042, a = PI / 2 + (i * PI) / 5; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    P.tip = mesh(K.ext(star, 0.016, 0.004, 2, 4), m.gold, 'star', [0, 0.17, 0]); return grp('wand', [mesh(new T.CylinderGeometry(0.006, 0.008, 0.16, 12), m.ink, 'stick', [0, 0.07, 0]), P.tip]); },
  magnifier(K, m, P) { const { T, mesh, grp } = K; P.lens = mesh(new T.CylinderGeometry(0.044, 0.044, 0.006, 40), m.glass, 'lens', [0, 0.12, 0], [PI / 2, 0, 0]);
    return grp('magnifier', [mesh(new T.TorusGeometry(0.046, 0.009, 14, 48), m.trim, 'rim', [0, 0.12, 0]), P.lens, mesh(new T.CylinderGeometry(0.011, 0.012, 0.075, 16), m.rubber, 'handle', [0, 0.04, 0])]); },
  stopwatch(K, m, P) { const { T, mesh, grp } = K; P.spinner = mesh(K.box(0.006, 0.034, 0.003, 0.002), m.red, 'hand', [0, 0.012, 0]); const h = grp('hand-pivot', [P.spinner], [0, 0.085, 0.013]); P.axis = 'z'; P.spinner = h;
    return grp('stopwatch', [mesh(new T.CylinderGeometry(0.05, 0.05, 0.022, 40), m.accent, 'case', [0, 0.085, 0], [PI / 2, 0, 0]), mesh(new T.CylinderGeometry(0.042, 0.042, 0.004, 40), m.paper, 'dial', [0, 0.085, 0.011], [PI / 2, 0, 0]), h, mesh(new T.CylinderGeometry(0.009, 0.009, 0.016, 12), m.trim, 'crown', [0, 0.142, 0])]); },
  flag(K, m, P) { const { T, mesh, grp } = K; P.cloth = mesh(K.box(0.11, 0.07, 0.006, 0.004), m.accent, 'cloth', [0.058, 0.2, 0]); return grp('flag', [mesh(new T.CylinderGeometry(0.006, 0.006, 0.25, 12), m.trim, 'pole', [0, 0.1, 0]), mesh(new T.SphereGeometry(0.012, 16, 12), m.gold, 'finial', [0, 0.23, 0]), P.cloth]); },
  gear(K, m, P) { const { mesh, grp } = K; P.spinner = mesh(K.ext(K.gearShape(10, 0.055, 0.022, 0.016), 0.026, 0.004, 2, 8), m.trim, 'gear'); P.axis = 'z'; return grp('gear', [P.spinner], [0, 0.08, 0.02]); },
  blueprint(K, m, P) { const { T, mesh, grp } = K; const grid = K.canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#2F6BFF'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.strokeRect(14, 14, 60, 40); g.strokeRect(84, 14, 30, 64); g.beginPath(); g.moveTo(14, 70); g.lineTo(74, 70); g.stroke(); });
    P.sheet = mesh(new T.PlaneGeometry(0.17, 0.12), new T.MeshStandardMaterial({ map: grid, roughness: 0.6, side: T.DoubleSide }), 'sheet', [0.085, 0, 0.002]); P.sheet.material.name = 'blueprint';
    const sheetPivot = grp('sheet-pivot', [P.sheet], [0, 0.1, 0.02]); P.sheetPivot = sheetPivot; sheetPivot.scale.x = 0.3;
    return grp('blueprint', [mesh(new T.CylinderGeometry(0.018, 0.018, 0.13, 20), m.blue, 'roll', [0, 0.1, 0.02]), sheetPivot]); },
  db(K, m, P) { const { T, mesh, grp } = K; P.discs = [0, 1, 2].map((i) => mesh(new T.CylinderGeometry(0.048, 0.048, 0.026, 40), m.accent, 'disc', [0, 0.04 + i * 0.032, 0]));
    const g = grp('db', P.discs); [0, 1].forEach((i) => g.add(mesh(new T.CylinderGeometry(0.049, 0.049, 0.005, 40), m.trim, 'band', [0, 0.056 + i * 0.032, 0]))); P.spinner = g; P.axis = 'y'; return g; },
  tablet(K, m, P) { const { T, mesh, grp } = K; P.tex = codeTex(K, m.accHex); P.screen = mesh(new T.PlaneGeometry(0.15, 0.1), new T.MeshBasicMaterial({ map: P.tex }), 'screen', [0, 0, 0.0075]); P.screen.material.name = 'screen';
    return grp('tablet', [mesh(K.box(0.17, 0.115, 0.012, 0.012), m.ink, 'tablet-body'), P.screen], [0, 0, 0]); },
  laptop(K, m, P) { const { T, mesh, grp } = K; P.tex = codeTex(K, m.accHex); P.screen = mesh(new T.PlaneGeometry(0.17, 0.11), new T.MeshBasicMaterial({ map: P.tex }), 'screen', [0, 0.065, 0.006]); P.screen.material.name = 'screen';
    const lid = grp('lid', [mesh(K.box(0.19, 0.13, 0.01, 0.008), m.trim, 'lid-shell', [0, 0.065, 0]), P.screen], [0, 0.006, -0.06]); lid.rotation.x = -0.28;
    return grp('laptop', [mesh(K.box(0.19, 0.012, 0.13, 0.008), m.trim, 'deck'), mesh(new T.PlaneGeometry(0.16, 0.07), m.ink, 'keys', [0, 0.0065, 0.01], [-PI / 2, 0, 0]), lid]); },
  cloud(K, m, P) { const { T, mesh, grp } = K; P.spinner = grp('cloud', [[0, 0, 0.05], [-0.045, -0.01, 0.036], [0.045, -0.012, 0.038], [0.02, 0.03, 0.036]].map(([x, y, r]) => mesh(new T.SphereGeometry(r, 28, 20), m.white, 'puff', [x, y, 0])), [0, 0.1, 0.02]); P.axis = 'y'; return P.spinner; },
  megaphone(K, m, P) { const { T, mesh, grp } = K; P.horn = mesh(new T.CylinderGeometry(0.05, 0.016, 0.12, 32, 1, true), m.accent, 'horn', [0, 0.07, 0.05], [PI / 2, 0, 0]); P.horn.material = m.accentDouble;
    return grp('megaphone', [P.horn, mesh(new T.CylinderGeometry(0.018, 0.018, 0.03, 16), m.trim, 'mouthpiece', [0, 0.07, -0.02], [PI / 2, 0, 0]), mesh(K.box(0.02, 0.06, 0.02, 0.006), m.rubber, 'grip', [0, 0.03, 0])]); },
  stamp(K, m, P) { const { T, mesh, grp } = K; return grp('stamp', [mesh(new T.SphereGeometry(0.024, 20, 14), m.wood, 'knob', [0, 0.02, 0]), mesh(new T.CylinderGeometry(0.01, 0.012, 0.05, 14), m.trim, 'stem', [0, -0.015, 0]), mesh(K.box(0.075, 0.026, 0.055, 0.008), m.accent, 'die', [0, -0.05, 0])]); },
  telescope(K, m, P) { const { T, mesh, grp } = K; const g = grp('telescope', [mesh(new T.CylinderGeometry(0.022, 0.026, 0.11, 24), m.accent, 'tube', [0, 0.05, 0]), mesh(new T.CylinderGeometry(0.03, 0.03, 0.05, 24), m.trim, 'barrel', [0, 0.12, 0]), mesh(new T.CylinderGeometry(0.027, 0.027, 0.004, 24), m.glass, 'objective', [0, 0.146, 0])], [0, 0.02, 0.03]); g.rotation.x = 0.9; P.lens = g.children[2]; return g; },
  brush(K, m) { const { T, mesh, grp } = K; return grp('brush', [mesh(new T.CylinderGeometry(0.008, 0.01, 0.12, 12), m.wood, 'handle', [0, 0.04, 0]), mesh(new T.CylinderGeometry(0.012, 0.01, 0.025, 14), m.trim, 'ferrule', [0, 0.11, 0]), mesh(new T.ConeGeometry(0.014, 0.04, 14), m.accent, 'bristles', [0, 0.14, 0])]); },
  broom(K, m) { const { T, mesh, grp } = K; return grp('broom', [mesh(new T.CylinderGeometry(0.007, 0.007, 0.32, 10), m.wood, 'stick', [0, -0.05, 0]), mesh(K.box(0.1, 0.06, 0.035, 0.012), m.straw, 'bristles', [0, -0.22, 0]), mesh(K.box(0.104, 0.014, 0.038, 0.004), m.accent, 'band', [0, -0.19, 0])], [0, 0.045, 0]); }, // held 4.5 cm up the stick: the bristles rest on the floor, not under it
  hammer(K, m) { const { T, mesh, grp } = K; return grp('hammer', [mesh(new T.CylinderGeometry(0.009, 0.01, 0.17, 12), m.wood, 'handle', [0, 0.06, 0]), mesh(K.box(0.1, 0.045, 0.045, 0.01), m.steel, 'head', [0, 0.15, 0])]); },
  wrench(K, m) { const { T, mesh, grp } = K; return grp('wrench', [mesh(K.box(0.024, 0.15, 0.012, 0.006), m.steel, 'shank', [0, 0.06, 0]), mesh(new T.TorusGeometry(0.026, 0.011, 10, 28, PI * 1.45), m.steel, 'jaw', [0, 0.155, 0], [0, 0, -PI * 0.22])]); },
  flask(K, m, P) { const { T, mesh, grp } = K; P.liquid = mesh(K.lathe([0, 0, 0.042, 0.004, 0.048, 0.03, 0.03, 0.06, 0, 0.062], 32), m.liquid, 'liquid', [0, 0.012, 0]);
    return grp('flask', [mesh(K.lathe([0, 0, 0.046, 0.002, 0.054, 0.035, 0.02, 0.085, 0.017, 0.12, 0.022, 0.125], 40), m.glass, 'flask-glass', [0, 0.008, 0]), P.liquid, mesh(new T.CylinderGeometry(0.019, 0.017, 0.02, 20), m.wood, 'cork', [0, 0.14, 0])]); },
  shield(K, m) { const { mesh, grp } = K; const sh = K.path('M 0 10 Q 8 10 8 6 L 8 -1 Q 8 -7 0 -11 Q -8 -7 -8 -1 L -8 6 Q -8 10 0 10 Z', 0.0095);
    return grp('shield', [mesh(K.ext(sh, 0.028, 0.006, 3, 12), m.accent, 'shield-body'), mesh(K.ext(K.path('M 0 6 Q 4.5 6 4.5 3.5 L 4.5 -0.5 Q 4.5 -4.2 0 -6.6 Q -4.5 -4.2 -4.5 -0.5 L -4.5 3.5 Q -4.5 6 0 6 Z', 0.0095), 0.01, 0.003, 2, 10), m.white, 'emblem', [0, 0, 0.016])], [0, 0.08, 0.03]); },
  key(K, m) { const { T, mesh, grp } = K; return grp('key', [mesh(new T.TorusGeometry(0.028, 0.009, 12, 32), m.gold, 'bow', [0, 0.05, 0]), mesh(K.box(0.014, 0.1, 0.01, 0.004), m.gold, 'shaft', [0, 0.115, 0]), mesh(K.box(0.03, 0.012, 0.01, 0.003), m.gold, 'bit', [0.012, 0.15, 0]), mesh(K.box(0.022, 0.012, 0.01, 0.003), m.gold, 'bit', [0.009, 0.128, 0])]); },
  lock(K, m, P) { const { T, mesh, grp } = K; P.shackle = mesh(new T.TorusGeometry(0.026, 0.008, 12, 28, PI), m.steel, 'shackle', [0, 0.12, 0]); return grp('lock', [mesh(K.box(0.085, 0.07, 0.04, 0.012), m.gold, 'lock-body', [0, 0.085, 0]), mesh(new T.CylinderGeometry(0.008, 0.008, 0.005, 16), m.ink, 'keyhole', [0, 0.085, 0.021], [PI / 2, 0, 0]), P.shackle]); },
  book(K, m) { const { mesh, grp } = K; return grp('book', [mesh(K.box(0.12, 0.155, 0.032, 0.008), m.accent, 'cover', [0, 0.08, 0]), mesh(K.box(0.108, 0.145, 0.026, 0.003), m.paper, 'pages', [0.006, 0.08, 0]), mesh(K.box(0.014, 0.05, 0.004, 0.001), m.gold, 'ribbon', [0.02, 0.16, 0.012])]); },
  package(K, m) { const { mesh, grp } = K; return grp('package', [mesh(K.box(0.12, 0.1, 0.1, 0.01), m.cardboard, 'box', [0, 0.07, 0.02]), mesh(K.box(0.124, 0.022, 0.104, 0.004), m.accent, 'tape', [0, 0.07, 0.02])]); },
  rocket(K, m, P) { const { T, mesh, grp } = K; const fins = [0, 1, 2].map((i) => { const f = mesh(K.box(0.008, 0.04, 0.03, 0.003), m.accent, 'fin', [Math.sin((i * 2 * PI) / 3) * 0.024, 0.02, Math.cos((i * 2 * PI) / 3) * 0.024]); f.rotation.y = (i * 2 * PI) / 3; return f; });
    P.rocket = grp('rocket', [mesh(K.lathe([0, 0, 0.022, 0, 0.026, 0.04, 0.024, 0.1, 0.014, 0.13, 0, 0.15], 32, 24), m.white, 'fuselage'), mesh(new T.SphereGeometry(0.011, 16, 12), m.glass, 'window', [0, 0.08, 0.023]), ...fins], [0, 0.02, 0.02]); P.flame = K.flame({ down: true }); P.flame.scale.setScalar(0.35); P.rocket.add(P.flame); return P.rocket; },
  trophy(K, m) { const { T, mesh, grp } = K; return grp('trophy', [mesh(K.lathe([0, 0.06, 0.012, 0.06, 0.016, 0.09, 0.045, 0.13, 0.048, 0.165, 0, 0.165], 40), m.gold, 'cup'), mesh(new T.TorusGeometry(0.022, 0.006, 8, 20, PI), m.gold, 'handle', [-0.048, 0.14, 0], [0, 0, PI / 2]), mesh(new T.TorusGeometry(0.022, 0.006, 8, 20, PI), m.gold, 'handle', [0.048, 0.14, 0], [0, 0, -PI / 2]), mesh(K.box(0.06, 0.03, 0.04, 0.006), m.ink, 'plinth', [0, 0.045, 0])]); },
  gem(K, m, P) { const { T, mesh, grp } = K; P.spinner = mesh(new T.OctahedronGeometry(0.05, 0), K.M.gem(m.accHex), 'crystal', [0, 0.1, 0.02], [0, 0, 0], [1, 1.35, 1]); P.spinner.material.name = 'crystal'; P.axis = 'y'; return grp('gem', [P.spinner]); },
  plug(K, m, P) { const { T, mesh, grp } = K; return grp('plug', [mesh(K.box(0.07, 0.075, 0.045, 0.014), m.white, 'plug-body', [0, 0.08, 0]), mesh(K.box(0.012, 0.04, 0.01, 0.003), m.steel, 'prong', [-0.016, 0.135, 0]), mesh(K.box(0.012, 0.04, 0.01, 0.003), m.steel, 'prong', [0.016, 0.135, 0]), mesh(new T.CylinderGeometry(0.008, 0.008, 0.002, 12), m.accent, 'led', [0, 0.08, 0.023], [PI / 2, 0, 0])]); },
};
const FRONT = { laptop: 1, tablet: 1, hologram: 1, keyboard: 1 }; // props mounted in front of the chest instead of in the hand

/* ───────────── actions: pose the rig for progress p; return the face expression ───────────── */
const ACT = {
  write(r, p, t, K) { const { E, seg, bump } = K; const on = bump(p, 0.04, 0.92); const scribble = Math.sin(t * 18) * 0.08 * on * (p < 0.62 ? 1 : 0);
    r.armL.rotation.set(-0.25 - 0.95 * on, 0, -0.3 + 0.14 * on); r.armR.rotation.set(-0.7 - 0.7 * on + scribble, 0, 0.2 - 0.34 * on + scribble * 0.5); r.head.rotation.x += 0.18 * on;
    if (r.P.check) r.P.check.material.opacity = E.out(seg(p, 0.62, 0.72)) * (1 - seg(p, 0.94, 1));
    r.star(bump(p, 0.64, 0.9), r.at(r.ppL)); return p > 0.64 ? 'happy' : 'work'; },
  think(r, p, t, K) { const { E, seg, bump } = K; const b = bump(p, 0.04, 0.92);
    r.head.rotation.z += 0.2 * b; r.head.rotation.x -= 0.14 * b; r.armL.rotation.set(-0.25 - 1.5 * b, 0, -0.18 - 0.45 * b);
    r.fx.dots.forEach((d, i) => { const k = seg(p, 0.08 + i * 0.1, 0.4 + i * 0.1); d.visible = k > 0 && p < 0.9; d.position.set(0.13 + i * 0.05, r.headTop + 0.03 + k * (0.05 + i * 0.05), 0.02); d.scale.setScalar(0.014 + i * 0.007); });
    const lit = E.out(seg(p, 0.52, 0.62)) * (1 - seg(p, 0.92, 1)); if (r.P.bulb) r.P.bulb.material.emissiveIntensity = 0.2 + 3.2 * lit;
    r.fx.light.intensity = 1.6 * lit; r.fx.light.position.copy(r.at(r.pp)); r.burst(p, 0.55, r.at(r.pp));
    return p > 0.55 ? 'happy' : 'think'; },
  type(r, p, t, K) { const { bump, seg } = K; const on = bump(p, 0.02, 0.98); const tap = (ph) => Math.max(0, Math.sin(t * 20 + ph)) * 0.18 * on;
    r.armL.rotation.set(-1.0 - tap(0), 0, -0.34); r.armR.rotation.set(-1.0 - tap(PI), 0, 0.34); r.head.rotation.x += 0.12 * on;
    if (r.P.tex) r.P.tex.offset.y = seg(p, 0, 1) * 1.5; if (r.P.screen) r.P.screen.material.color.setScalar(0.55 + 0.45 * on);
    r.fx.light.intensity = 0.9 * on; r.fx.light.position.set(0, r.chestY + 0.12, r.front + 0.2); if (p > 0.86) r.star(K.bump(p, 0.86, 1), r.at(r.P.screen || r.pp));
    return p > 0.86 ? 'happy' : 'work'; },
  scan(r, p, t, K) { const { seg, bump } = K; const on = bump(p, 0.04, 0.78); const sw = Math.sin(seg(p, 0.08, 0.7) * PI * 2) * 0.55 * on;
    r.torso.rotation.y += sw * 0.55; r.head.rotation.y += sw * 0.35; r.head.rotation.x += 0.08 * on; r.armR.rotation.set(-0.7 - 0.65 * on, 0, 0.2 - 0.1 * on);
    const pp = r.at(r.pp); r.fx.beam.visible = on > 0.05; r.fx.beam.position.copy(pp); r.fx.beam.material.opacity = 0.5 * on * (0.75 + 0.25 * Math.sin(t * 14));
    r.fx.ok.position.set(0, 0.004, 0.05); r.fx.ok.at(seg(p, 0.72, 1)); r.star(bump(p, 0.7, 0.95), pp); return p > 0.72 ? 'happy' : 'work'; },
  strike(r, p, t, K, v) { const { E, seg, lerp } = K;
    const ax = p < 0.3 ? lerp(-0.7, -2.55, E.out(p / 0.3)) : p < 0.4 ? lerp(-2.55, -0.45, E.in((p - 0.3) / 0.1)) : lerp(-0.45, -0.7, E.out(seg(p, 0.45, 1)));
    r.armR.rotation.x = ax; r.torso.rotation.x += 0.1 * Math.sin(seg(p, 0.25, 0.5) * PI); K.sq(r.torso, 1 - 0.07 * K.bump(p, 0.38, 0.52));
    const hp = r.at(r.pp); r.burst(p, 0.4, hp); r.fx.ring.position.set(hp.x, 0.004, hp.z); r.fx.ring.at(seg(p, 0.4, 0.75));
    const k = seg(p, 0.4, 0.55); if (k > 0 && k < 1) v.shake = [Math.sin(k * 40) * 0.01 * (1 - k), Math.cos(k * 33) * 0.008 * (1 - k)];
    return p > 0.6 ? 'happy' : 'work'; },
  raise(r, p, t, K) { const { E, seg, bump } = K; const lift = E.back(seg(p, 0.14, 0.36), 1.6) * (1 - E.io(seg(p, 0.8, 1)));
    r.torso.position.y -= 0.02 * bump(p, 0, 0.18); K.sq(r.torso, 1 - 0.06 * bump(p, 0, 0.16)); r.armR.rotation.set(-0.7 - 1.95 * lift, 0, 0.2 - 0.12 * lift); r.head.rotation.x -= 0.18 * lift;
    const pp = r.at(r.pp); r.fx.pulse.position.copy(pp); r.fx.pulse.at(seg(p, 0.34, 0.7)); r.fx.halo2.position.copy(pp); r.fx.halo2.material.opacity = 0.55 * bump(p, 0.3, 0.85);
    if (r.P.spinner) r.P.spinner.rotation[r.P.axis || 'y'] = E.io(seg(p, 0.2, 0.8)) * PI * 2; if (r.P.tip) r.star(bump(p, 0.32, 0.8), r.at(r.P.tip));
    return lift > 0.5 ? 'happy' : 'work'; },
  stamp(r, p, t, K, v) { const { E, seg, lerp, bump } = K;
    const ax = p < 0.24 ? lerp(-0.7, -1.95, E.out(p / 0.24)) : p < 0.34 ? lerp(-1.95, -0.62, E.in((p - 0.24) / 0.1)) : p < 0.5 ? -0.62 : lerp(-0.62, -0.7, E.out(seg(p, 0.5, 0.9)));
    r.armR.rotation.x = ax; r.armR.rotation.z = 0.08; r.head.rotation.x += 0.15 * bump(p, 0.1, 0.8);
    r.P.mark.material.opacity = E.out(seg(p, 0.34, 0.44)) * (1 - seg(p, 0.92, 1)); r.fx.ok.position.set(r.P.pad.position.x, 0.006, r.P.pad.position.z); r.fx.ok.at(seg(p, 0.34, 0.7));
    const k = seg(p, 0.34, 0.44); if (k > 0 && k < 1) v.shake = [0, Math.sin(k * 30) * 0.006 * (1 - k)];
    return p > 0.36 ? 'happy' : 'work'; },
  launch(r, p, t, K) { const { E, seg, bump } = K; const crouch = bump(p, 0, 0.3); K.sq(r.torso, 1 - 0.08 * crouch); r.torso.position.y -= 0.018 * crouch;
    r.armR.rotation.set(-0.7 - 1.2 * E.out(seg(p, 0.1, 0.32)) * (1 - seg(p, 0.6, 0.9)), 0, 0.2); r.head.rotation.x -= 0.45 * bump(p, 0.3, 0.86);
    const fly = E.in(seg(p, 0.32, 0.76)), back = E.back(seg(p, 0.8, 0.98), 1.4); const R = r.P.rocket;
    R.position.y = 0.02 + fly * 1.3 * (p < 0.78 ? 1 : 0); R.scale.setScalar(p < 0.78 ? 1 - 0.4 * fly : Math.max(0.001, back)); R.visible = p < 0.76 || p > 0.8;
    r.P.flame.set(p > 0.3 && p < 0.78 ? 1 : 0, t, 1, 0.4); const hp = r.at(r.pp); r.fx.puff.position.copy(hp); r.fx.puff.at((p - 0.32) * 3.2);
    return p > 0.32 ? 'happy' : 'work'; },
  present(r, p, t, K) { const { E, seg } = K; const lift = E.back(seg(p, 0.06, 0.28), 1.3) * (1 - E.io(seg(p, 0.86, 1)));
    r.armR.rotation.set(-0.7 - 0.75 * lift, 0, 0.2 + 0.1 * lift); r.armL.rotation.set(-0.25 - 1.05 * lift, 0, -0.3 - 0.1 * lift);
    if (r.P.bars) r.P.bars.forEach((b, i) => { const k = E.back(seg(p, 0.28 + i * 0.1, 0.46 + i * 0.1), 1.5); b.scale.y = Math.max(0.03, b.userData.h * (p > 0 ? k : 1)); });
    if (r.P.sheetPivot) r.P.sheetPivot.scale.x = 0.3 + 0.7 * E.out(seg(p, 0.16, 0.5)) * (1 - E.io(seg(p, 0.86, 1)));
    r.star(K.bump(p, 0.66, 0.9), r.at(r.pp)); return p > 0.62 ? 'happy' : 'work'; },
  wave(r, p, t, K) { const { seg, bump } = K; const on = bump(p, 0.04, 0.95);
    if (r.P.horn) { r.armR.rotation.set(-0.7 - 0.8 * on, 0, 0.12); } else { r.armR.rotation.set(-0.4 - 0.25 * on, 0, 0.2 + 2.1 * on + Math.sin(seg(p, 0.15, 0.85) * PI * 6) * 0.28 * on); }
    const src = r.P.horn ? r.at(r.P.horn) : r.antTip; r.fx.pulse.position.copy(src); r.fx.pulse2.position.copy(src); r.fx.pulse.at(seg(p, 0.18, 0.52)); r.fx.pulse2.at(seg(p, 0.46, 0.82));
    return 'happy'; },
  hop(r, p, t, K, v) { const { E, seg, bump } = K; const crouch = bump(p, 0, 0.2), air = seg(p, 0.2, 0.5), land = bump(p, 0.5, 0.64);
    const h = p > 0.2 && p < 0.5 ? 4 * air * (1 - air) * 0.2 : 0; r.root.position.y += h;
    K.sq(r.torso, 1 - 0.1 * crouch - 0.08 * land + (h > 0 ? 0.05 : 0)); const up = E.out(seg(p, 0.18, 0.32)) * (1 - E.io(seg(p, 0.6, 0.9)));
    r.armL.rotation.z = -0.18 - 2.3 * up; r.armR.rotation.z = 0.2 + 2.3 * up; r.armR.rotation.x = -0.7 + 0.5 * up;
    r.fx.bits.position.set(0, r.headTop + 0.15, 0); r.fx.bits.at((p - 0.32) * 2.6); r.fx.ring.position.set(0, 0.004, 0); r.fx.ring.at(seg(p, 0.5, 0.78));
    if (v.shadow) v.shadow.scale.setScalar(1 - h * 1.6); return 'happy'; },
  juggle(r, p, t, K) { const { bump } = K; const on = bump(p, 0.04, 0.96);
    r.armL.rotation.set(-1.2 - 0.3 * Math.max(0, Math.sin(t * 9)) * on, 0, -0.3); r.armR.rotation.set(-1.2 - 0.3 * Math.max(0, Math.sin(t * 9 + PI)) * on, 0, 0.3);
    r.fx.cubes.forEach((c, i) => { const a = t * 3.6 + i * 2.094; c.visible = on > 0.02; c.position.set(Math.cos(a) * 0.17, r.headTop + 0.02 + Math.sin(a) * 0.1, 0.1 + Math.sin(a) * 0.05); c.scale.setScalar(0.042 * K.E.back(K.c01(on * 1.5))); c.rotation.set(a, a * 0.7, 0); });
    return 'work'; },
  sweep(r, p, t, K) { const { seg, bump } = K; const on = bump(p, 0.04, 0.9), s = Math.sin(seg(p, 0.08, 0.84) * PI * 4);
    r.armR.rotation.set(-0.55, 0, 0.12 + 0.5 * s * on); r.torso.rotation.y += -0.28 * s * on; const hp = r.at(r.pp);
    r.fx.puff.position.set(hp.x, 0.02, hp.z + 0.04); r.fx.puff.at((p - 0.12) * 2.4); r.star(bump(p, 0.84, 1), new K.T.Vector3(0.12, 0.25, 0.18)); return p > 0.84 ? 'happy' : 'work'; },
  inspect(r, p, t, K) { const { E, seg, bump } = K; const lean = E.io(seg(p, 0.06, 0.34)) * (1 - E.io(seg(p, 0.8, 1)));
    r.torso.rotation.x += 0.16 * lean; r.head.rotation.x += 0.14 * lean; r.head.rotation.z += 0.12 * lean; r.armR.rotation.set(-0.7 - 0.95 * lean, 0, 0.2 - 0.28 * lean);
    r.star(bump(p, 0.58, 0.86), r.at(r.pp)); r.fx.ok.position.set(0, 0.004, 0.08); r.fx.ok.at(seg(p, 0.6, 0.9)); return p > 0.6 ? 'happy' : 'work'; },
  spin(r, p, t, K) { const { E, seg, bump } = K; const sp = E.io(seg(p, 0.08, 0.84)); r.armR.rotation.set(-0.7 - 0.6 * bump(p, 0.02, 0.96), 0, 0.15);
    if (r.P.spinner) r.P.spinner.rotation[r.P.axis || 'z'] = sp * PI * 6; if (r.P.liquid) r.P.liquid.material.color.setHex(p > 0.6 ? 0x22C55E : r.mt.accHex);
    if (r.P.bubbles) { r.P.bubbles.position.copy(r.at(r.pp)); r.P.bubbles.at((p - 0.15) * 2.8); }
    r.burst(p, 0.5, r.at(r.pp)); return p > 0.84 ? 'happy' : 'work'; },
};

/* ───────────── more props and signature acts, so coders and testers each have a tool and a gesture of their own ───────────── */
Object.assign(PROP, {
  hologram(K, m, P) { const { T, mesh, grp } = K; const g = grp('hologram');
    const mat = new T.MeshBasicMaterial({ color: m.accHex, transparent: true, opacity: 0.38, depthWrite: false, side: T.DoubleSide }); mat.name = 'hologram';
    const pane = mesh(new T.PlaneGeometry(0.29, 0.18), mat, 'holo-pane'); pane.renderOrder = 3; g.add(pane); P.holo = pane;
    g.add(mesh(K.box(0.3, 0.008, 0.008, 0.003), m.glow, 'holo-edge', [0, -0.094, 0]), mesh(new T.CylinderGeometry(0.012, 0.03, 0.012, 24), m.glow, 'holo-emitter', [0, -0.11, 0]));
    P.panels = [[-0.07, 0.04, 0.11, 0.06, m.white], [0.065, 0.04, 0.1, 0.06, m.yellow], [0, -0.035, 0.24, 0.05, m.blue]].map(([x, y, w, h, mm]) => { const b = mesh(K.box(w, h, 0.01, 0.008), mm, 'holo-card', [x, y, 0.006]); b.userData.x0 = x; g.add(b); return b; });
    return g; },
  keyboard(K, m, P) { const { T, mesh, grp } = K; const g = grp('keyboard'); g.add(mesh(K.box(0.28, 0.024, 0.11, 0.012), m.ink, 'keyboard-base'));
    const tex = K.canvasTex(256, 100, (c, w, h) => { c.fillStyle = '#141a26'; c.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 12; x++) { c.fillStyle = (y * 12 + x) % 9 === 4 ? '#5B8CFF' : '#E3E8F0'; c.fillRect(5 + x * 20.8, 6 + y * 23.5, 16.5, 18); } });
    const km = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new T.Color(0xffffff), emissiveIntensity: 0.35, roughness: 0.45 }); km.name = 'keys';
    const top = mesh(new T.PlaneGeometry(0.262, 0.096), km, 'keys', [0, 0.0125, 0], [-PI / 2, 0, 0]); g.add(top); P.keyLight = top; return g; },
  phone(K, m, P) { const { T, mesh, grp } = K; const scr = new T.MeshBasicMaterial({ color: m.accHex }); scr.name = 'phone-screen';
    const screen = mesh(new T.PlaneGeometry(0.062, 0.118), scr, 'phone-screen', [0, 0.08, 0.0072]); P.screen2 = screen;
    return grp('phone', [mesh(K.box(0.074, 0.138, 0.013, 0.012), m.ink, 'phone-body', [0, 0.08, 0]), screen]); },
  terminal(K, m, P) { const { T, mesh, grp } = K; const tex = codeTex(K, m.accHex); const sm = new T.MeshBasicMaterial({ map: tex }); sm.name = 'terminal-screen'; P.tex = tex;
    return grp('terminal', [mesh(K.box(0.16, 0.11, 0.014, 0.012), m.ink, 'terminal-body', [0, 0.07, 0]), mesh(new T.PlaneGeometry(0.146, 0.094), sm, 'terminal-screen', [0, 0.07, 0.0075])]); },
  brackets(K, m, P) { const { mesh, grp } = K; const glyph = K.decal(K.label('{ }', { size: 120, color: '#2F6BFF', w: 256, h: 256 }), 0.12, 0.12, 'bracket-glyph'); glyph.position.z = 0.0195;
    const tile = grp('brackets', [mesh(K.box(0.13, 0.13, 0.036, 0.03), m.white, 'bracket-tile'), glyph], [0, 0.1, 0]); P.spinner = tile; P.axis = 'y'; P.tip = tile; return grp('brackets-grip', [tile]); },
  camera(K, m, P) { const { T, mesh, grp } = K; const glow = K.sprite(K.glowTex(), 0xffffff, 0, false); glow.scale.setScalar(0.22); glow.position.set(0, 0.07, 0.08); glow.name = 'flash-glow'; P.lensGlow = glow;
    return grp('camera', [mesh(K.box(0.13, 0.085, 0.06, 0.016), m.ink, 'camera-body', [0, 0.07, 0]), mesh(new T.CylinderGeometry(0.03, 0.034, 0.04, 32), m.steel, 'lens', [0, 0.07, 0.045], [PI / 2, 0, 0]),
      mesh(new T.CylinderGeometry(0.022, 0.022, 0.01, 24), m.visor, 'lens-glass', [0, 0.07, 0.066], [PI / 2, 0, 0]), mesh(K.box(0.03, 0.016, 0.01, 0.004), m.white, 'flash', [0.04, 0.12, 0.02]), glow]); },
  coin(K, m, P) { const { T, mesh, grp } = K; const c = mesh(new T.CylinderGeometry(0.046, 0.046, 0.012, 40), m.gold, 'coin', [0, 0.06, 0], [PI / 2, 0, 0]); P.coin = c; return grp('coin-grip', [c]); },
  stack(K, m, P) { const { mesh, grp } = K; const bars = [[m.blue, 0.03], [m.white, 0.075], [m.accent, 0.12]].map(([mm, y]) => { const b = mesh(K.box(0.15, 0.038, 0.1, 0.012), mm, 'layer', [0, y, 0]); b.userData.h = 1; return b; }); P.bars = bars; return grp('stack', bars); },
});
const LEFT = { phone: 1, terminal: 1 }; // props held up in the left hand while the right one works
Object.assign(ACT, {
  // swipes cards across a floating panel; the cards slide into place one by one
  swipe(r, p, t, K) { const { E, seg, bump } = K; const on = bump(p, 0.04, 0.94); const sw = Math.sin(seg(p, 0.12, 0.82) * PI * 3);
    r.armL.rotation.set(-0.25 - 0.9 * on, 0, -0.3); r.armR.rotation.set(-0.2 - 1.15 * on + 0.12 * sw * on, 0, 0.25 - 0.75 * sw * on); r.head.rotation.y += -0.18 * sw * on; r.head.rotation.x += 0.1 * on;
    if (r.P.panels) r.P.panels.forEach((pn, i) => { const k = E.back(seg(p, 0.2 + i * 0.14, 0.42 + i * 0.14), 1.6); pn.position.x = pn.userData.x0 + (p > 0 ? (1 - Math.min(1, k)) * 0.07 * (i % 2 ? 1 : -1) : 0); pn.scale.setScalar(p > 0 ? Math.max(0.001, k) : 1); });
    if (r.P.holo) r.P.holo.material.opacity = 0.32 + 0.18 * on + 0.06 * Math.sin(t * 9) * on;
    r.fx.light.intensity = 0.9 * on; r.fx.light.position.set(0, r.chestY + 0.14, r.front + 0.22); if (r.frontProp) r.star(bump(p, 0.78, 0.98), r.at(r.frontProp));
    return p > 0.78 ? 'happy' : 'work'; },
  // drums fast on a lit keyboard, keys flashing with every hit
  drum(r, p, t, K) { const { bump } = K; const on = bump(p, 0.02, 0.96); const hit = (ph) => Math.max(0, Math.sin(t * 26 + ph)) * 0.34 * on;
    r.armL.rotation.set(-0.95 - hit(0), 0, -0.36); r.armR.rotation.set(-0.95 - hit(PI), 0, 0.36); r.head.rotation.x += 0.14 * on; r.torso.rotation.z += Math.sin(t * 13) * 0.03 * on;
    if (r.P.keyLight) r.P.keyLight.material.emissiveIntensity = 0.35 + 1.4 * on * (0.5 + 0.5 * Math.sin(t * 26));
    return p > 0.9 ? 'happy' : 'work'; },
  // holds a phone or terminal up in the left hand and taps it with the right
  tap(r, p, t, K) { const { bump, seg } = K; const on = bump(p, 0.03, 0.95); const tp = Math.max(0, Math.sin(t * 14)) * on; const left = !!r.P.inLeft;
    if (left) r.armL.rotation.set(-0.35 - 1.05 * on, 0, -0.05 - 0.15 * on); else r.armL.rotation.set(-0.25 - 0.6 * on, 0, -0.3);
    r.armR.rotation.set(-0.7 - 0.55 * on - 0.12 * tp, 0, 0.2 - 0.45 * on); r.head.rotation.x += 0.16 * on; r.head.rotation.y += -0.12 * on;
    if (r.P.screen2) r.P.screen2.material.color.setHSL((0.55 + seg(p, 0, 1) * 0.35) % 1, 0.75, 0.55 + 0.1 * tp);
    if (r.P.tex) r.P.tex.offset.y = seg(p, 0, 1) * 1.2;
    const src = left ? r.ppL : r.frontProp || r.pp; r.fx.pulse.position.copy(r.at(src)); r.fx.pulse.at(seg(p, 0.7, 0.95));
    return p > 0.72 ? 'happy' : 'work'; },
  // raises a camera to its eye and takes the shot: white flash, then a glint
  snap(r, p, t, K) { const { E, seg, bump } = K; const up = E.out(seg(p, 0.06, 0.26)) * (1 - E.io(seg(p, 0.62, 0.85)));
    r.armR.rotation.set(-0.7 - 1.1 * up, 0, 0.2 + 0.5 * up); r.armL.rotation.set(-0.25 - 1.0 * up, 0, -0.3 - 0.3 * up); r.head.rotation.x -= 0.08 * up;
    const fl = bump(p, 0.36, 0.46); r.fx.light.color.setHex(0xffffff); r.fx.light.intensity = 3.2 * fl; r.fx.light.position.copy(r.at(r.pp));
    if (r.P.lensGlow) r.P.lensGlow.material.opacity = fl; r.star(bump(p, 0.36, 0.6), r.at(r.pp)); return p > 0.4 ? 'happy' : 'work'; },
  // flicks a coin into the air, watches it spin and catches it
  toss(r, p, t, K) { const { E, seg, bump } = K; const air = seg(p, 0.24, 0.7);
    r.armR.rotation.set(-0.9 - 0.6 * bump(p, 0.12, 0.3) - 0.4 * bump(p, 0.62, 0.78), 0, 0.2); r.head.rotation.x -= 0.35 * bump(p, 0.24, 0.74);
    if (r.P.coin) { r.P.coin.position.y = 0.06 + (p > 0.24 && p < 0.7 ? 4 * air * (1 - air) * 0.42 : 0); r.P.coin.rotation.x = PI / 2 + E.io(air) * PI * 8; }
    r.star(bump(p, 0.7, 0.92), r.at(r.pp)); return p > 0.7 ? 'happy' : 'work'; },
});
Object.assign(DUR, { swipe: 3, drum: 2.8, tap: 2.8, snap: 2.8, toss: 3 });

/* ───────────── the rig ───────────── */
const BODY = {
  cap: [0, 0, 0.15, 0, 0.175, 0.03, 0.18, 0.1, 0.18, 0.24, 0.165, 0.305, 0.12, 0.34, 0, 0.35],
  egg: [0, 0, 0.12, 0, 0.19, 0.07, 0.2, 0.15, 0.18, 0.25, 0.13, 0.31, 0, 0.335],
  barrel: [0, 0, 0.16, 0, 0.185, 0.025, 0.19, 0.06, 0.19, 0.27, 0.185, 0.3, 0.16, 0.32, 0, 0.32],
  cone: [0, 0, 0.12, 0, 0.14, 0.02, 0.19, 0.26, 0.19, 0.3, 0.16, 0.33, 0, 0.33],
};
const HEAD = { dome: [0.3, 0.27, 0.15], tv: [0.32, 0.24, 0.12], pill: [0.36, 0.2, 0.11], cube: [0.28, 0.26, 0.125] };

function makeRobot(K, R) {
  const { T, M, mesh, grp } = K;
  const accHex = COL[R.col][1];
  const nm = (m, n) => { m.name = n; return m; };
  const mt = {
    shell: nm(M.gloss(SHELL[R.sh] || SHELL.w, { roughness: R.sh === 'g' ? 0.3 : 0.2 }), 'shell'), accent: nm(M.gloss(accHex, { roughness: 0.24 }), 'accent'),
    accentDouble: nm(M.gloss(accHex, { roughness: 0.24, side: T.DoubleSide }), 'accent'), visor: nm(M.gloss(0x0a0f1c, { roughness: 0.08, clearcoatRoughness: 0.02 }), 'visor'),
    trim: nm(M.metal(0xd3d9e2, 0.3), 'trim'), steel: nm(M.metal(0xc7ced8, 0.22), 'steel'), rubber: nm(M.gloss(0x23272f, { roughness: 0.6, clearcoat: 0.15 }), 'rubber'),
    glow: nm(M.emit(accHex, 1.4, 0x111111), 'glow'), white: nm(M.gloss(0xFAFBFD, { roughness: 0.18 }), 'white'), ink: nm(M.gloss(0x161b26, { roughness: 0.25 }), 'ink'),
    paper: nm(M.matte(0xF7F5F0, 0.7), 'paper'), wood: nm(M.gloss(0x9A6A43, { roughness: 0.45, clearcoat: 0.3 }), 'wood'), gold: nm(M.metal(0xE8B65A, 0.18), 'gold'),
    glass: nm(M.glass(0xffffff, { opacity: 0.28 }), 'glass'), yellow: nm(M.gloss(0xF5C542, { roughness: 0.3 }), 'yellow'), pink: nm(M.gloss(0xF08AA6), 'pink'),
    blue: nm(M.gloss(0x2F6BFF), 'blue'), red: nm(M.gloss(0xE5484D), 'red'), straw: nm(M.matte(0xD9B25F, 0.8), 'straw'), cardboard: nm(M.matte(0xC9A26B, 0.75), 'cardboard'),
    liquid: nm(M.gloss(accHex, { roughness: 0.1, transparent: true, opacity: 0.85 }), 'liquid'), accHex,
  };
  const root = grp('robot-' + R.id);
  const r = { root, mt, P: {}, fx: {}, tmp: new T.Vector3() };

  // base
  const base = grp('base'); root.add(base); let by = 0.11;
  if (R.base === 'wheel') { [-1, 1].forEach((s) => base.add(mesh(new T.CylinderGeometry(0.062, 0.062, 0.05, 32), mt.rubber, 'wheel', [s * 0.12, 0.062, 0], [0, 0, PI / 2]), mesh(new T.CylinderGeometry(0.03, 0.03, 0.054, 24), mt.accent, 'hub', [s * 0.12, 0.062, 0], [0, 0, PI / 2]))); base.add(mesh(K.box(0.2, 0.05, 0.12, 0.02), mt.trim, 'axle', [0, 0.085, 0])); by = 0.1; }
  else if (R.base === 'hover') { base.add(mesh(new T.TorusGeometry(0.12, 0.014, 12, 48), mt.glow, 'hover-ring', [0, 0.05, 0], [PI / 2, 0, 0])); const hv = K.sprite(K.glowTex(), accHex, 0.5, false); hv.scale.set(0.44, 0.2, 1); hv.position.set(0, 0.03, 0); hv.name = 'hover-glow'; base.add(hv); r.hoverGlow = hv; by = 0.13; }
  else if (R.base === 'feet') { [-1, 1].forEach((s) => base.add(mesh(new T.CapsuleGeometry(0.03, 0.05, 6, 16), mt.trim, 'leg', [s * 0.07, 0.075, 0]), mesh(K.box(0.085, 0.04, 0.12, 0.018), mt.accent, 'foot', [s * 0.07, 0.02, 0.015]))); by = 0.11; }
  else if (R.base === 'treads') { [-1, 1].forEach((s) => base.add(mesh(K.box(0.075, 0.085, 0.27, 0.035), mt.rubber, 'tread', [s * 0.13, 0.045, 0]), mesh(K.box(0.077, 0.03, 0.2, 0.012), mt.accent, 'tread-guard', [s * 0.13, 0.078, 0]))); by = 0.085; }
  else { base.add(mesh(new T.SphereGeometry(0.075, 32, 24), mt.rubber, 'ball', [0, 0.075, 0]), mesh(new T.TorusGeometry(0.074, 0.01, 10, 40), mt.accent, 'ball-band', [0, 0.075, 0], [0, PI / 2, 0])); by = 0.125; }

  // torso
  const torso = grp('torso', null, [0, by, 0]); root.add(torso);
  let bw, front, bh;
  if (R.body === 'box') { const g = K.box(0.34, 0.32, 0.27, 0.085); g.translate(0, 0.16, 0); torso.add(mesh(g, mt.shell, 'body')); bw = 0.34; front = 0.135; bh = 0.32; }
  else { torso.add(mesh(K.lathe(BODY[R.body], 56, R.body === 'cap' || R.body === 'egg' ? 40 : 0), mt.shell, 'body')); bw = R.body === 'egg' ? 0.4 : 0.37; front = R.body === 'cone' ? 0.165 : R.body === 'egg' ? 0.198 : 0.18; bh = R.body === 'egg' ? 0.335 : R.body === 'cap' ? 0.35 : 0.32;
    torso.add(mesh(new T.TorusGeometry(R.body === 'cone' ? 0.15 : R.body === 'egg' ? 0.192 : 0.181, 0.011, 10, 64), mt.accent, 'belt', [0, 0.1, 0], [PI / 2, 0, 0])); }
  torso.add(mesh(K.box(0.15, 0.085, 0.03, 0.02), mt.accent, 'badge', [0, 0.2, front - 0.008]), mesh(new T.CylinderGeometry(0.014, 0.014, 0.006, 20), mt.glow, 'chest-light', [0.045, 0.205, front + 0.009], [PI / 2, 0, 0]));
  r.chestY = by + 0.2; r.front = front;
  torso.add(mesh(new T.CylinderGeometry(0.045, 0.058, 0.05, 24), mt.trim, 'neck', [0, bh + 0.015, 0]));

  // head
  const [hw, hh, hf] = HEAD[R.head];
  const head = grp('head', null, [0, bh + 0.04, 0]); torso.add(head);
  const skull = grp('skull', null, [0, hh / 2, 0]); head.add(skull);
  const faceTex = K.canvasTex(256, 128, (g, w, h) => drawFace(g, w, h, 'idle')); faceTex.key = 'idle';
  const faceMat = new T.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false }); faceMat.name = 'face';
  if (R.head === 'dome') {
    skull.scale.y = 0.9; skull.add(mesh(new T.SphereGeometry(0.15, 48, 32), mt.shell, 'head-shell'));
    skull.add(mesh(new T.SphereGeometry(0.1515, 48, 24, PI / 2 - 0.8, 1.6, PI / 2 - 0.52, 1.04), mt.visor, 'visor'));
    const f = mesh(new T.SphereGeometry(0.1535, 48, 24, PI / 2 - 0.8, 1.6, PI / 2 - 0.52, 1.04), faceMat, 'face'); f.renderOrder = 2; skull.add(f);
  } else {
    skull.add(mesh(K.box(hw, hh, hf * 2, R.head === 'pill' ? 0.095 : R.head === 'cube' ? 0.1 : 0.07), mt.shell, 'head-shell'));
    skull.add(mesh(K.box(hw * 0.8, hh * 0.64, 0.03, 0.045), mt.visor, 'visor', [0, 0, hf]));
    const f = mesh(new T.PlaneGeometry(hw * 0.74, hh * 0.56), faceMat, 'face', [0, 0, hf + 0.0165]); f.renderOrder = 2; skull.add(f);
  }
  [-1, 1].forEach((s) => skull.add(mesh(new T.CylinderGeometry(0.036, 0.036, 0.03, 24), mt.accent, 'ear', [s * (hw / 2 + 0.008), 0, 0], [0, 0, PI / 2])));
  const top = hh / 2; const ant = grp('antenna', null, [0, top, 0]); skull.add(ant); let tipY = top + 0.02;
  if (R.ant === 'ball') { ant.add(mesh(new T.CylinderGeometry(0.007, 0.009, 0.09, 12), mt.trim, 'rod', [0, 0.045, 0])); r.tip = mesh(new T.SphereGeometry(0.026, 24, 16), mt.glow, 'tip', [0, 0.1, 0]); ant.add(r.tip); tipY = top + 0.1; }
  else if (R.ant === 'twin') { [-1, 1].forEach((s) => { const a = grp('twin', [mesh(new T.CylinderGeometry(0.006, 0.008, 0.08, 10), mt.trim, 'rod', [0, 0.04, 0]), mesh(new T.SphereGeometry(0.02, 18, 12), mt.glow, 'tip', [0, 0.085, 0])], [s * 0.06, 0, 0]); a.rotation.z = -s * 0.35; ant.add(a); }); tipY = top + 0.08; }
  else if (R.ant === 'dish') { ant.add(mesh(new T.CylinderGeometry(0.007, 0.007, 0.06, 10), mt.trim, 'mast', [0, 0.03, 0])); const d = grp('dish', [mesh(K.lathe([0, 0, 0.05, 0.022, 0.058, 0.034], 36), mt.accentDouble, 'dish-bowl'), mesh(new T.SphereGeometry(0.01, 12, 10), mt.glow, 'feed', [0, 0.03, 0])], [0, 0.065, 0]); d.rotation.x = 0.55; ant.add(d); r.dish = d; tipY = top + 0.09; }
  else if (R.ant === 'halo') { r.halo = mesh(new T.TorusGeometry(0.1, 0.011, 12, 56), mt.glow, 'halo', [0, 0.075, 0], [PI / 2, 0, 0]); ant.add(r.halo); tipY = top + 0.08; }
  else if (R.ant === 'fin') { ant.add(mesh(K.box(0.03, 0.07, 0.14, 0.014), mt.accent, 'fin', [0, 0.025, -0.01])); tipY = top + 0.06; }
  r.headTop = by + bh + 0.04 + hh + 0.02; r.antTip = new T.Vector3(0, by + bh + 0.04 + (hh / 2) * (R.head === 'dome' ? 0.9 : 1) + (hh / 2) + (tipY - top), 0);

  // arms
  const sx = bw / 2 + 0.012, sy = bh - 0.075;
  const arm = (s) => { const a = grp(s < 0 ? 'arm-l' : 'arm-r', [mesh(new T.SphereGeometry(0.04, 24, 16), mt.accent, 'shoulder'), mesh(new T.CapsuleGeometry(0.03, 0.1, 6, 16), mt.shell, 'upper-arm', [0, -0.085, 0]), mesh(new T.SphereGeometry(0.042, 24, 16), mt.trim, 'hand', [0, -0.17, 0])], [s * sx, sy, 0]); a.anchor = grp('grip', null, [0, -0.18, 0]); a.add(a.anchor); torso.add(a); return a; };
  const armL = arm(-1), armR = arm(1);
  const pp = grp('prop-pivot'); armR.anchor.add(pp); const ppL = grp('prop-pivot-l'); armL.anchor.add(ppL);

  // prop
  if (FRONT[R.prop]) { const f = PROP[R.prop](K, mt, r.P); f.position.set(0, R.prop === 'laptop' ? 0.21 : R.prop === 'keyboard' ? 0.17 : 0.24, front + (R.prop === 'keyboard' ? 0.09 : 0.11)); if (R.prop === 'tablet') f.rotation.x = -0.35; if (R.prop === 'keyboard') f.rotation.x = 0.42; torso.add(f); r.frontProp = f; }
  else if (LEFT[R.prop]) { ppL.add(PROP[R.prop](K, mt, r.P)); r.P.inLeft = true; }
  else if (R.act === 'write' || R.prop === 'clipboard') { ppL.add(PROP.clipboard(K, mt, r.P)); pp.add(PROP.pencil(K, mt, r.P)); }
  else pp.add(PROP[R.prop](K, mt, r.P));
  if (R.act === 'stamp') { r.P.pad = mesh(new T.PlaneGeometry(0.16, 0.11), mt.paper, 'pad', [0.16, 0.003, 0.2], [-PI / 2, 0, 0]); r.P.mark = K.decal(K.label(R.markX ? '✕' : '✓', { size: 150, color: R.markX ? '#E5484D' : '#18A957', w: 160, h: 160 }), 0.08, 0.08, 'stamp-mark'); r.P.mark.position.set(0.16, 0.005, 0.2); r.P.mark.rotation.x = -PI / 2; r.P.mark.material.opacity = 0; root.add(r.P.pad, r.P.mark); }
  if (R.prop === 'flask') { r.P.bubbles = K.puff({ n: 8, seed: 3, c: 0xBDEFD0, size: 0.06, up: 0.35, w: 0.12, life: 0.9, op: 0.6, delay: 0.6 }); root.add(r.P.bubbles); }

  // effects
  const halo = K.sprite(K.glowTex(), accHex, 0, false); halo.scale.setScalar(0.95); halo.position.set(0, by + bh * 0.75, -0.16); halo.name = 'state-halo'; halo.renderOrder = -2; root.add(halo);
  const halo2 = K.sprite(K.glowTex(), accHex, 0, false); halo2.scale.setScalar(0.3); halo2.name = 'prop-glow'; root.add(halo2);
  const beam = K.sprite(K.glowTex(), accHex, 0, false); beam.scale.setScalar(0.2); beam.visible = false; beam.name = 'scan-beam'; root.add(beam);
  const dots = [0, 1, 2].map((i) => mesh(new T.SphereGeometry(1, 16, 12), mt.white, 'thought', [0, 0, 0])); dots.forEach((d) => { d.visible = false; root.add(d); });
  const cubes = [mt.accent, mt.white, mt.gold].map((m) => mesh(K.box(1, 1, 1, 0.2), m, 'task')); cubes.forEach((c) => { c.visible = false; root.add(c); });
  const fx = { halo, halo2, beam, dots, cubes,
    ring: nring(K, accHex, { r0: 0.08, r1: 0.42 }), ok: nring(K, 0x22C55E, { r0: 0.1, r1: 0.46, op: 0.8 }),
    pulse: nring(K, accHex, { flat: false, r0: 0.04, r1: 0.26, inner: 0.8 }), pulse2: nring(K, accHex, { flat: false, r0: 0.04, r1: 0.3, inner: 0.8 }),
    sparks: K.sparks({ n: 26, seed: 9, c: [accHex, 0xffffff, 0xFFD27A], size: 0.04, v: 1.1, spread: 0.9, g: -2.4, life: 0.8 }),
    star: K.star(0xffffff, 0.2, 0), puff: K.puff({ n: 8, seed: 5, c: 0xB9C2CF, size: 0.14, up: 0.25, w: 0.5, life: 1, op: 0.5 }),
    bits: K.bits({ n: 24, seed: 21, geo: new T.PlaneGeometry(1, 0.6), mat: [M.gloss(accHex, { side: T.DoubleSide }), M.gloss(0xF5C542, { side: T.DoubleSide }), M.gloss(0x22C55E, { side: T.DoubleSide })], size: 0.035, v: 1.1, spread: 0.8, g: -2.2, life: 1.3, spin: 9 }),
    light: K.light(accHex, 0, 1.2, [0, 0.5, 0.3]),
  };
  root.add(fx.ring, fx.ok, fx.pulse, fx.pulse2, fx.sparks, fx.star, fx.puff, fx.bits, fx.light);
  Object.assign(r, { torso, head, armL, armR, pp, ppL, fx, by, bh, faceTex });
  // helpers used by the actions: world position of a part in root space, a one-shot spark burst, a glint
  r.at = (o) => { root.updateMatrixWorld(true); const w = o.getWorldPosition(new T.Vector3()); return root.worldToLocal(w); };
  r.burst = (p, at, pos) => { const age = (p - at) * 2.8; if (age >= 0 && age < 1) r.fx.sparks.position.copy(pos); r.fx.sparks.at(age >= 0 && age < 1 ? age : -1); };
  r.star = (k, pos) => { r.fx.star.visible = k > 0.01; if (!r.fx.star.visible) return; r.fx.star.position.copy(pos); r.fx.star.material.opacity = k; r.fx.star.material.rotation = k * 1.4; r.fx.star.scale.setScalar(0.12 + 0.12 * k); };

  return {
    root,
    update(t, p, v) {
      const st = (v.opts && v.opts.state) || 'idle';
      // rest pose + idle life (breathing, a slow look-around)
      root.position.set(0, 0, 0); torso.position.set(0, by + Math.sin(t * 2.1) * 0.004 + (R.base === 'hover' ? Math.sin(t * 2.4) * 0.012 : 0), 0); torso.rotation.set(0, 0, 0); torso.scale.set(1, 1, 1);
      head.rotation.set(0, Math.sin(t * 0.8) * 0.07, 0); armL.rotation.set(-0.25, 0, -0.18); armR.rotation.set(-0.7, 0, 0.2);
      if (r.hoverGlow) r.hoverGlow.material.opacity = 0.42 + 0.12 * Math.sin(t * 3);
      if (r.halo) r.halo.position.y = 0.075 + Math.sin(t * 2) * 0.008;
      if (r.dish) r.dish.rotation.y = t * 0.6;
      fx.dots.forEach((d) => (d.visible = false)); fx.cubes.forEach((c) => (c.visible = false)); fx.beam.visible = false; fx.halo2.material.opacity = 0;
      fx.star.visible = false; fx.light.intensity = 0; fx.sparks.at(-1);
      // perform the job
      // the signature act plays inside its window; the robot's own choreography wraps around it (opendevv-gl-motion.js)
      const MO = window.OPENDEVV_MOTION; const script = SCRIPT[R.id] || '';
      let ex = ACT[R.act](r, MO && script ? MO.actP(script, p) : p, t, K, v) || 'work';
      const face = MO && script ? MO.robot(r, script, p, t, K, v, R.dur || 2.8) : null; if (face) ex = face;
      if (p <= 0) ex = st === 'running' ? (R.act === 'think' ? 'think' : 'work') : 'idle';
      // keep hand-held props upright whatever the arm does
      pp.rotation.set(-armR.rotation.x, 0, -armR.rotation.z); ppL.rotation.set(-armL.rotation.x, 0, -armL.rotation.z);
      // agent state overlay
      let haloC = STATE_HALO[st], haloOp = 0;
      if (st === 'running') { haloC = accHex; haloOp = 0.32 + 0.12 * Math.sin(t * 4); }
      else if (st === 'waiting') { ex = 'wait'; haloOp = 0.4 + 0.2 * Math.sin(t * 3.2); head.rotation.z += 0.08 * Math.sin(t * 1.6); }
      else if (st === 'done') { if (p <= 0) ex = 'happy'; haloOp = 0.38; }
      else if (st === 'failed') { ex = 'fail'; haloOp = 0.45; torso.rotation.x += 0.12; head.rotation.x += 0.24; armL.rotation.z = -0.08; armR.rotation.z = 0.1; }
      else if (st === 'sleep') ex = 'sleep';
      fx.halo.material.opacity = haloOp; if (haloC != null) fx.halo.material.color.setHex(haloC);
      if (r.tip) r.tip.material.emissiveIntensity = st === 'running' ? 1.2 + 0.9 * Math.sin(t * 6) : 1.2;
      // 3D Studio expression presets: a forced face wins over the state's face.
      if (v.opts && v.opts.face && EYE[v.opts.face]) ex = v.opts.face;
      if (faceTex.key !== ex) { faceTex.key = ex; faceTex.redraw((g, w, h) => drawFace(g, w, h, ex)); }
    },
  };
}

/* ───────────── the 100 robots: id, name, collection, body, head, antenna, base, prop, action, shell, emotion, use ───────────── */
const ROWS = [
  ['planner', 'Planner', 'plan', 'cap', 'dome', 'ball', 'wheel', 'clipboard', 'write', 'w', 'checks off the plan', 'Planner node'],
  ['thinker', 'Thinker', 'plan', 'egg', 'dome', 'halo', 'hover', 'bulb', 'think', 'w', 'gets an idea', 'Thinking / reasoning state'],
  ['strategist', 'Strategist', 'plan', 'box', 'tv', 'dish', 'treads', 'chart', 'present', 'c', 'presents the approach', 'Choosing an approach'],
  ['decomposer', 'Task Decomposer', 'plan', 'barrel', 'cube', 'twin', 'feet', 'puzzle', 'juggle', 's', 'splits the work', 'Task decomposition'],
  ['prompt-enhancer', 'Prompt Enhancer', 'plan', 'egg', 'pill', 'halo', 'hover', 'wand', 'raise', 'w', 'enhances the prompt', 'Prompt enhancement'],
  ['scoper', 'Scope Analyst', 'plan', 'cap', 'cube', 'ball', 'ball', 'magnifier', 'inspect', 'c', 'sizes the scope', 'Scope and estimate'],
  ['estimator', 'Estimator', 'plan', 'box', 'pill', 'fin', 'wheel', 'stopwatch', 'spin', 'w', 'times the work', 'Effort estimates'],
  ['prioritizer', 'Prioritizer', 'plan', 'cone', 'tv', 'twin', 'feet', 'flag', 'raise', 's', 'raises the priority', 'Priority ordering'],
  ['spec-writer', 'Spec Writer', 'plan', 'barrel', 'dome', 'none', 'wheel', 'clipboard', 'write', 's', 'drafts the spec', 'Product spec / PRD'],
  ['reasoner', 'Reasoner', 'plan', 'cap', 'tv', 'halo', 'hover', 'gear', 'spin', 'g', 'turns the problem over', 'Deep reasoning step'],
  ['architect', 'Architect', 'arch', 'box', 'cube', 'dish', 'treads', 'blueprint', 'present', 'w', 'unrolls the blueprint', 'Architect node'],
  ['db-architect', 'Database Architect', 'arch', 'barrel', 'tv', 'ball', 'wheel', 'db', 'raise', 'c', 'stacks the schema', 'Schema design'],
  ['api-designer', 'API Designer', 'arch', 'cap', 'pill', 'twin', 'hover', 'puzzle', 'raise', 'w', 'fits the interfaces', 'API contracts'],
  ['system-designer', 'System Designer', 'arch', 'egg', 'cube', 'fin', 'feet', 'gear', 'spin', 'w', 'meshes the systems', 'System design'],
  ['ui-architect', 'UI Architect', 'arch', 'cone', 'dome', 'halo', 'hover', 'tablet', 'swipe', 's', 'sketches the layout', 'UI structure'],
  ['cloud-architect', 'Cloud Architect', 'arch', 'box', 'tv', 'dish', 'wheel', 'cloud', 'raise', 'c', 'lifts the cloud plan', 'Cloud topology'],
  ['data-modeler', 'Data Modeler', 'arch', 'barrel', 'cube', 'twin', 'treads', 'chart', 'present', 'g', 'models the data', 'Data models'],
  ['event-designer', 'Event Designer', 'arch', 'cap', 'tv', 'ball', 'ball', 'megaphone', 'wave', 'w', 'designs the events', 'Event-driven flows'],
  ['contract-keeper', 'Contract Keeper', 'arch', 'box', 'pill', 'none', 'feet', 'stamp', 'stamp', 's', 'seals the contract', 'Sprint contract (harness)'],
  ['skill-scout', 'Skill Scout', 'arch', 'egg', 'dome', 'dish', 'hover', 'telescope', 'scan', 'c', 'finds the right skills', 'Skills lookup'],
  ['builder', 'Builder', 'code', 'cap', 'tv', 'ball', 'wheel', 'laptop', 'type', 'w', 'writes the code', 'Builder / generator node'],
  ['frontend-dev', 'Frontend Developer', 'code', 'egg', 'dome', 'twin', 'hover', 'hologram', 'swipe', 'w', 'ships the UI', 'Frontend work'],
  ['backend-dev', 'Backend Developer', 'code', 'box', 'cube', 'dish', 'treads', 'keyboard', 'drum', 'g', 'wires the server', 'Backend work'],
  ['fullstack-dev', 'Full-stack Developer', 'code', 'barrel', 'pill', 'halo', 'wheel', 'stack', 'present', 'c', 'builds end to end', 'Full-stack tasks'],
  ['mobile-dev', 'Mobile Developer', 'code', 'cap', 'cube', 'fin', 'feet', 'phone', 'tap', 's', 'taps out the app', 'Mobile apps'],
  ['python-dev', 'Python Developer', 'code', 'egg', 'tv', 'ball', 'ball', 'terminal', 'tap', 's', 'writes the script', 'Python work'],
  ['ts-dev', 'TypeScript Developer', 'code', 'box', 'dome', 'twin', 'wheel', 'brackets', 'raise', 'c', 'types it strictly', 'TypeScript work'],
  ['css-artist', 'CSS Artist', 'code', 'cone', 'pill', 'halo', 'hover', 'brush', 'sweep', 'w', 'paints the styles', 'Styling and CSS'],
  ['api-engineer', 'API Engineer', 'code', 'barrel', 'cube', 'dish', 'treads', 'gear', 'spin', 'w', 'connects the endpoints', 'API implementation'],
  ['db-engineer', 'Database Engineer', 'code', 'box', 'tv', 'ball', 'feet', 'db', 'spin', 's', 'migrates the tables', 'Database work'],
  ['refactorer', 'Refactor Bot', 'code', 'cap', 'dome', 'fin', 'wheel', 'broom', 'sweep', 'g', 'cleans the code', 'Refactoring'],
  ['integrator', 'Integrator', 'code', 'egg', 'cube', 'twin', 'hover', 'puzzle', 'juggle', 'c', 'joins the pieces', 'Integration agent'],
  ['shell-runner', 'Shell Runner', 'code', 'box', 'pill', 'none', 'treads', 'keyboard', 'type', 'g', 'runs the commands', 'Terminal commands'],
  ['worker', 'Swarm Worker', 'code', 'barrel', 'dome', 'ball', 'wheel', 'wrench', 'strike', 'w', 'takes a work package', 'Swarm worker'],
  ['prototyper', 'Prototyper', 'code', 'cone', 'tv', 'halo', 'feet', 'hammer', 'strike', 's', 'hammers out a prototype', 'Quick prototypes'],
  ['qa-engineer', 'QA Engineer', 'qa', 'cap', 'dome', 'dish', 'wheel', 'magnifier', 'scan', 'w', 'inspects every screen', 'QA / verify node'],
  ['test-automator', 'Test Automator', 'qa', 'box', 'tv', 'twin', 'treads', 'flask', 'spin', 'c', 'automates the tests', 'Test automation'],
  ['regression-tester', 'Regression Tester', 'qa', 'barrel', 'cube', 'ball', 'feet', 'stopwatch', 'spin', 'c', 'reruns the suite', 'Regression runs'],
  ['e2e-tester', 'E2E Tester', 'qa', 'egg', 'pill', 'halo', 'hover', 'tablet', 'tap', 'w', 'clicks through the app', 'End-to-end tests'],
  ['unit-tester', 'Unit Tester', 'qa', 'cone', 'cube', 'fin', 'wheel', 'flask', 'spin', 's', 'checks each unit', 'Unit tests'],
  ['evaluator', 'Evaluator', 'qa', 'box', 'dome', 'dish', 'treads', 'clipboard', 'write', 'g', 'grades the build', 'Evaluator node (harness)'],
  ['bug-hunter', 'Bug Hunter', 'qa', 'cap', 'tv', 'twin', 'ball', 'magnifier', 'inspect', 's', 'finds the bug', 'Bug finding'],
  ['load-tester', 'Load Tester', 'qa', 'barrel', 'pill', 'ball', 'treads', 'gear', 'spin', 'g', 'spins up the load', 'Load testing'],
  ['a11y-checker', 'Accessibility Checker', 'qa', 'egg', 'cube', 'halo', 'feet', 'magnifier', 'scan', 'c', 'checks the contrast', 'Accessibility'],
  ['visual-tester', 'Visual Regression Tester', 'qa', 'box', 'tv', 'fin', 'wheel', 'camera', 'snap', 'w', 'compares screenshots', 'Visual regression'],
  ['contract-tester', 'Contract Tester', 'qa', 'cone', 'dome', 'twin', 'hover', 'stamp', 'stamp', 'g', 'validates the contract', 'API contract tests'],
  ['fuzzer', 'Fuzzer', 'qa', 'cap', 'cube', 'ball', 'treads', 'puzzle', 'juggle', 's', 'throws odd inputs', 'Fuzz testing'],
  ['type-checker', 'Type Checker', 'qa', 'barrel', 'tv', 'none', 'feet', 'clipboard', 'write', 'c', 'checks the types', 'Type checking'],
  ['linter', 'Linter', 'qa', 'egg', 'pill', 'fin', 'wheel', 'broom', 'sweep', 'w', 'sweeps lint away', 'Linting'],
  ['coverage-bot', 'Coverage Bot', 'qa', 'box', 'cube', 'dish', 'hover', 'chart', 'present', 's', 'fills the coverage', 'Test coverage'],
  ['security-auditor', 'Security Auditor', 'sec', 'box', 'tv', 'dish', 'treads', 'shield', 'raise', 'g', 'raises the shield', 'Security review node'],
  ['vuln-hunter', 'Vulnerability Hunter', 'sec', 'cap', 'dome', 'twin', 'hover', 'magnifier', 'scan', 'g', 'hunts vulnerabilities', 'Vulnerability scan'],
  ['secret-scanner', 'Secret Scanner', 'sec', 'egg', 'cube', 'ball', 'wheel', 'key', 'inspect', 'w', 'finds exposed keys', 'Secret scanning'],
  ['auth-guard', 'Auth Guard', 'sec', 'barrel', 'pill', 'fin', 'feet', 'lock', 'raise', 'c', 'locks the door', 'Authentication'],
  ['compliance-officer', 'Compliance Officer', 'sec', 'cone', 'tv', 'none', 'wheel', 'clipboard', 'write', 's', 'ticks every rule', 'Compliance checks'],
  ['pen-tester', 'Pen Tester', 'sec', 'box', 'cube', 'twin', 'treads', 'hammer', 'strike', 'g', 'tests the walls', 'Penetration testing'],
  ['dep-auditor', 'Dependency Auditor', 'sec', 'cap', 'pill', 'dish', 'ball', 'book', 'inspect', 'w', 'reads every package', 'Dependency audit'],
  ['firewall-keeper', 'Firewall Keeper', 'sec', 'barrel', 'dome', 'halo', 'hover', 'shield', 'raise', 'w', 'blocks the threat', 'Network policy'],
  ['injection-guard', 'Prompt-Injection Guard', 'sec', 'egg', 'tv', 'ball', 'feet', 'stamp', 'stamp', 'c', 'rejects bad input', 'Prompt-injection defense'],
  ['privacy-keeper', 'Privacy Keeper', 'sec', 'cone', 'cube', 'fin', 'wheel', 'lock', 'raise', 's', 'seals the data', 'Privacy and PII'],
  ['reviewer', 'Code Reviewer', 'rev', 'cap', 'dome', 'ball', 'wheel', 'magnifier', 'inspect', 'w', 'reviews the diff', 'Code review node'],
  ['approver', 'Approver', 'rev', 'box', 'tv', 'dish', 'treads', 'stamp', 'stamp', 'w', 'approves the change', 'Approval step'],
  ['style-keeper', 'Style Keeper', 'rev', 'egg', 'pill', 'halo', 'hover', 'brush', 'sweep', 's', 'tidies the style', 'Style and formatting'],
  ['perf-reviewer', 'Performance Reviewer', 'rev', 'barrel', 'cube', 'twin', 'feet', 'stopwatch', 'spin', 'c', 'clocks the hot path', 'Performance review'],
  ['simplifier', 'Simplifier', 'rev', 'cone', 'tv', 'fin', 'wheel', 'wrench', 'strike', 'w', 'cuts the complexity', 'Simplification'],
  ['naming-critic', 'Naming Critic', 'rev', 'cap', 'cube', 'none', 'ball', 'clipboard', 'write', 'g', 'renames for clarity', 'Naming and readability'],
  ['diff-reader', 'Diff Reader', 'rev', 'box', 'pill', 'ball', 'hover', 'book', 'inspect', 'c', 'reads every line', 'Diff reading'],
  ['arch-validator', 'Architecture Validator', 'rev', 'egg', 'dome', 'dish', 'treads', 'blueprint', 'present', 'c', 'checks the design', 'Architecture validation'],
  ['doc-reviewer', 'Docs Reviewer', 'rev', 'barrel', 'tv', 'twin', 'feet', 'book', 'inspect', 's', 'checks the docs', 'Docs review'],
  ['quality-gate', 'Quality Gate', 'rev', 'box', 'cube', 'halo', 'wheel', 'flag', 'raise', 'g', 'holds the gate', 'Quality gates'],
  ['devops', 'DevOps Engineer', 'ops', 'box', 'tv', 'dish', 'treads', 'wrench', 'strike', 'w', 'tightens the pipeline', 'DevOps node'],
  ['k8s-pilot', 'Kubernetes Pilot', 'ops', 'egg', 'dome', 'halo', 'hover', 'gear', 'spin', 'c', 'steers the cluster', 'Kubernetes'],
  ['cloud-engineer', 'Cloud Engineer', 'ops', 'cap', 'pill', 'twin', 'wheel', 'cloud', 'raise', 'w', 'lifts it to the cloud', 'Cloud infrastructure'],
  ['ci-runner', 'CI Runner', 'ops', 'barrel', 'cube', 'ball', 'treads', 'gear', 'spin', 'g', 'runs the pipeline', 'CI pipeline'],
  ['container-packer', 'Container Packer', 'ops', 'box', 'cube', 'fin', 'feet', 'package', 'raise', 's', 'packs the image', 'Containers'],
  ['infra-coder', 'Infrastructure Coder', 'ops', 'cone', 'tv', 'ball', 'wheel', 'laptop', 'type', 's', 'writes the infra', 'Terraform / IaC'],
  ['monitor-bot', 'Monitor Bot', 'ops', 'cap', 'dome', 'dish', 'hover', 'chart', 'present', 'c', 'watches the metrics', 'Monitoring'],
  ['db-operator', 'DB Operator', 'ops', 'barrel', 'pill', 'none', 'treads', 'db', 'spin', 'g', 'keeps the data up', 'Database operations'],
  ['cost-watcher', 'Cost Watcher', 'ops', 'egg', 'cube', 'twin', 'feet', 'coin', 'toss', 'w', 'trims the spend', 'Cost tracking'],
  ['network-tuner', 'Network Tuner', 'ops', 'cone', 'dome', 'dish', 'ball', 'megaphone', 'wave', 'c', 'tunes the network', 'Networking'],
  ['researcher', 'Researcher', 'doc', 'cap', 'dome', 'dish', 'hover', 'telescope', 'scan', 'w', 'looks it up', 'Researcher / explorer node'],
  ['doc-writer', 'Documentation Writer', 'doc', 'box', 'tv', 'none', 'wheel', 'clipboard', 'write', 'w', 'writes the docs', 'Documentation'],
  ['librarian', 'Librarian', 'doc', 'barrel', 'cube', 'ball', 'feet', 'book', 'inspect', 's', 'finds the right page', 'Docs retrieval'],
  ['memory-keeper', 'Memory Keeper', 'doc', 'egg', 'pill', 'halo', 'hover', 'gem', 'raise', 'c', 'recalls what matters', 'Project memory'],
  ['context-curator', 'Context Curator', 'doc', 'cone', 'dome', 'twin', 'wheel', 'puzzle', 'juggle', 'w', 'curates the context', 'Context assembly'],
  ['deployer', 'Deployment Agent', 'rel', 'box', 'tv', 'dish', 'treads', 'rocket', 'launch', 'w', 'launches the build', 'Deployment node'],
  ['release-manager', 'Release Manager', 'rel', 'cap', 'dome', 'fin', 'wheel', 'flag', 'raise', 'c', 'cuts the release', 'Releases'],
  ['shipper', 'Shipper', 'rel', 'barrel', 'cube', 'ball', 'feet', 'package', 'hop', 's', 'ships it', 'Ship step'],
  ['rollback-bot', 'Rollback Bot', 'rel', 'egg', 'pill', 'twin', 'ball', 'gear', 'spin', 'g', 'rolls it back', 'Rollback'],
  ['completion', 'Completion Bot', 'rel', 'cone', 'dome', 'halo', 'hover', 'trophy', 'hop', 'w', 'celebrates the finish', 'Completion node'],
  ['orchestrator', 'Orchestrator', 'orch', 'box', 'dome', 'halo', 'hover', 'puzzle', 'juggle', 'w', 'conducts the agents', 'Orchestrator'],
  ['swarm-lead', 'Swarm Lead', 'orch', 'cap', 'tv', 'dish', 'treads', 'megaphone', 'wave', 'c', 'directs the swarm', 'Swarm lead'],
  ['scheduler', 'Scheduler', 'orch', 'barrel', 'cube', 'ball', 'wheel', 'stopwatch', 'spin', 's', 'queues the tasks', 'Task scheduler'],
  ['router', 'Model Router', 'orch', 'egg', 'pill', 'twin', 'feet', 'gear', 'spin', 'w', 'routes to the right model', 'Model routing'],
  ['mcp-bridge', 'MCP Bridge', 'orch', 'cone', 'tv', 'dish', 'ball', 'plug', 'raise', 'g', 'plugs in the tools', 'MCP and tool calls'],
  ['debugger', 'Debugger', 'rec', 'cap', 'cube', 'twin', 'wheel', 'magnifier', 'inspect', 'g', 'catches the bug', 'Debugger node'],
  ['incident-responder', 'Incident Responder', 'rec', 'box', 'dome', 'ball', 'treads', 'megaphone', 'wave', 'w', 'answers the page', 'Incidents'],
  ['retry-bot', 'Retry Bot', 'rec', 'barrel', 'tv', 'halo', 'hover', 'gear', 'spin', 'w', 'tries again', 'Retry state'],
  ['recovery-medic', 'Recovery Medic', 'rec', 'egg', 'pill', 'fin', 'wheel', 'wrench', 'strike', 's', 'patches the failure', 'Failure recovery'],
  ['watchdog', 'Watchdog', 'rec', 'cone', 'cube', 'dish', 'feet', 'telescope', 'scan', 'c', 'keeps watch', 'Health checks'],
];

/* ───────────── choreography: one hand-written script per robot (grammar in opendevv-gl-motion.js) ─────────────
 * Each wraps the robot's signature act with an anticipation and a follow-through of its own, so no two perform alike. */
const SCRIPT = {
  planner: 'peek:0-.16 ponder:0-.16 act:.12-.8 nod:.72-.88 thumbs:.8-1 star@.84',
  thinker: 'dots:0-.32 tilt:0-.3 ponder:0-.3 act:.22-.86 hop:.6-.8 flash@.58 smile:.6-1',
  strategist: 'look:0-.22 act:.16-.8 point:.8-1 ring@.82',
  decomposer: 'crouch:0-.12 act:.1-.72 cheer:.74-.96 confetti@.75',
  'prompt-enhancer': 'sway:0-.22 act:.18-.76 spin:.54-.8 halo@.5 sparks@.52 smile:.5-1',
  scoper: 'lean:0-.2 act:.15-.8 slide:.2-.6 look:.62-.82 ok@.8',
  estimator: 'tilt:0-.14 act:.08-.68 nod:.62-.8 pump:.76-.98 ring@.66',
  prioritizer: 'dash:0-.2 act:.18-.7 stomp:.6-.76 dust@.68 cheer:.78-1',
  'spec-writer': 'peek:0-.2 ponder:0-.2 act:.18-.82 bow:.82-1',
  reasoner: 'dots:0-.26 shake:.05-.25 act:.2-.8 tilt:.74-.94 smile:.78-1 star@.85',
  architect: 'stretch:0-.16 act:.12-.85 look:.3-.6 point:.85-1',
  'db-architect': 'crouch:0-.14 act:.12-.72 rise:.4-.7 ring@.46 thumbs:.78-1',
  'api-designer': 'act:.04-.64 clap:.62-.82 sparks@.66 wiggle:.8-1',
  'system-designer': 'twirl:0-.2 act:.18-.78 cubes:.5-.92 nod:.82-1',
  'ui-architect': 'peek:0-.15 act:.1-.85 tilt:.4-.7 thumbs:.86-1 star@.88',
  'cloud-architect': 'rise:0-.32 act:.1-.72 sway:.3-.7 cheer:.76-1 pulse@.5',
  'data-modeler': 'act:.04-.74 conduct:.74-1 ok@.78',
  'event-designer': 'crouch:0-.12 act:.1-.72 hop:.7-.9 pulse@.72 smile:.6-1',
  'contract-keeper': 'cross:0-.18 act:.16-.72 nod:.7-.85 salute:.82-1',
  'skill-scout': 'act:0-.66 slide:0-.6 point:.68-.9 star@.72 hop:.86-1',
  builder: 'act:0-.72 nod:.2-.5 peek:.7-.82 pump:.78-1 confetti@.86',
  'frontend-dev': 'act:0-.76 wiggle:.76-.96 sparks@.77 smile:.7-1',
  'backend-dev': 'focus:0-.7 act:0-.7 crouch:.68-.76 thumbs:.78-1 ring@.72',
  'fullstack-dev': 'act:0-.62 cubes:.5-.86 twirl:.58-.86 cheer:.84-1',
  'mobile-dev': 'act:0-.7 look:.68-.84 hop:.8-.98 star@.84',
  'python-dev': 'act:0-.7 nod:.68-.84 bow:.84-1',
  'ts-dev': 'crouch:0-.12 act:.1-.7 flash@.42 shake:.7-.8 nod:.8-.96',
  'css-artist': 'act:0-.7 sway:.1-.6 spin:.7-.95 confetti@.78',
  'api-engineer': 'dash:0-.15 act:.12-.72 point:.72-.9 pulse@.75',
  'db-engineer': 'crouch:0-.12 act:.08-.7 rise:.55-.76 ok@.72 nod:.8-1',
  refactorer: 'act:0-.72 dust@.3 dust@.55 stretch:.75-1 star@.86',
  integrator: 'hug:0-.16 act:.12-.72 clap:.72-.88 sparks@.75 smile:.7-1',
  'shell-runner': 'act:0-.68 nod:.2-.6 pump:.72-.95 ok@.74',
  worker: 'act:0-.6 wobble:.6-.8 thumbs:.8-1',
  prototyper: 'act:0-.6 hop:.62-.82 dust@.81 cheer:.8-1',
  'qa-engineer': 'act:0-.7 orbit:0-.7 ok@.7 thumbs:.78-1',
  'test-automator': 'peek:0-.12 act:.1-.7 shake:.2-.35 nod:.7-.85 smile:.7-1',
  'regression-tester': 'act:0-.55 spin:.55-.8 ok@.8 nod:.82-1',
  'e2e-tester': 'act:0-.7 dash:.05-.3 ok@.72 thumbs:.8-1',
  'unit-tester': 'act:0-.7 nod:.15-.3 nod:.35-.5 ok@.72 smile:.7-1',
  evaluator: 'look:0-.18 act:.15-.75 point:.75-.9 nod:.9-1 star@.8',
  'bug-hunter': 'crouch:0-.2 lean:.1-.5 act:.1-.7 alarm:.35-.5 hop:.7-.88 sparks@.72 smile:.75-1',
  'load-tester': 'act:0-.7 shiver:.3-.65 stomp:.7-.82 dust@.76 flex:.82-1',
  'a11y-checker': 'act:0-.7 peek:.2-.4 tilt:.4-.6 ok@.72 nod:.8-1',
  'visual-tester': 'act:0-.62 look:.6-.8 thumbs:.8-1 star@.66',
  'contract-tester': 'act:0-.6 shake:.6-.72 nod:.72-.86 salute:.86-1',
  fuzzer: 'act:0-.7 wiggle:.1-.6 shiver:.6-.72 alarm:.6-.72 shrug:.75-1',
  'type-checker': 'act:0-.7 shake:.3-.4 nod:.6-.75 thumbs:.8-1',
  linter: 'act:0-.7 slide:0-.7 dust@.2 dust@.5 bow:.8-1',
  'coverage-bot': 'act:0-.68 rise:.6-.85 cheer:.7-.95 confetti@.72',
  'security-auditor': 'crouch:0-.15 act:.12-.7 stomp:.4-.52 ring@.47 cross:.75-1',
  'vuln-hunter': 'lean:0-.4 act:0-.6 alarm:.5-.62 point:.62-.85 sparks@.65 nod:.85-1',
  'secret-scanner': 'act:0-.6 look:0-.3 shake:.6-.75 cross:.75-1',
  'auth-guard': 'act:0-.6 ring@.62 cross:.62-.85 nod:.85-1',
  'compliance-officer': 'act:0-.75 nod:.1-.3 nod:.4-.6 salute:.8-1',
  'pen-tester': 'dash:0-.15 act:.12-.62 recoil:.62-.76 shrug:.78-1',
  'dep-auditor': 'act:0-.7 tilt:.2-.4 tilt:.5-.7*-1 nod:.75-.9 thumbs:.86-1',
  'firewall-keeper': 'act:0-.55 stomp:.3-.44 dust@.38 hug:.6-.8 nod:.8-1',
  'injection-guard': 'act:0-.6 shake:.6-.8 cross:.8-1',
  'privacy-keeper': 'hug:0-.2 act:.18-.7 tilt:.7-.86 smile:.7-1 halo@.72',
  reviewer: 'act:0-.65 lean:0-.5 nod:.65-.8 thumbs:.8-1 star@.84',
  approver: 'act:0-.56 hop:.6-.8 cheer:.76-1 ok@.62',
  'style-keeper': 'act:0-.7 tilt:.6-.8 bow:.82-1',
  'perf-reviewer': 'act:0-.6 dash:.6-.76 point:.76-1',
  simplifier: 'act:0-.56 stretch:.6-.86 smile:.6-1',
  'naming-critic': 'tilt:0-.2 ponder:0-.2 act:.2-.8 nod:.8-1',
  'diff-reader': 'act:0-.75 look:.1-.4 look:.4-.7*-1 nod:.75-.9',
  'arch-validator': 'act:0-.65 look:.3-.6 ok@.66 thumbs:.75-1',
  'doc-reviewer': 'act:0-.7 peek:.7-.82 nod:.82-1',
  'quality-gate': 'cross:0-.2 act:.18-.68 stomp:.5-.62 ring@.57 salute:.75-1',
  devops: 'act:0-.6 twirl:.6-.85 thumbs:.85-1',
  'k8s-pilot': 'act:0-.66 orbit:0-.66 cubes:.3-.8 salute:.8-1',
  'cloud-engineer': 'crouch:0-.12 rise:.1-.6 act:.1-.66 cheer:.7-.95 pulse@.4',
  'ci-runner': 'act:0-.7 slide:.2-.7 ok@.72 pump:.78-1',
  'container-packer': 'crouch:0-.15 act:.12-.6 hop:.62-.8 dust@.8 clap:.82-1',
  'infra-coder': 'act:0-.62 cubes:.4-.86 rise:.6-.86 nod:.86-1',
  'monitor-bot': 'act:0-.65 look:.65-.82 alarm:.7-.8 point:.8-1 pulse@.8',
  'db-operator': 'act:0-.65 hug:.65-.85 nod:.85-1 ok@.68',
  'cost-watcher': 'shrug:0-.15 act:.1-.7 pump:.72-.95 star@.62',
  'network-tuner': 'tilt:0-.2 act:.15-.72 pulse@.3 sway:.7-.9 nod:.9-1',
  researcher: 'rise:0-.2 act:.1-.7 look:.7-.85 point:.85-1 star@.86',
  'doc-writer': 'act:0-.8 sway:.1-.7 bow:.8-1',
  librarian: 'act:0-.6 spin:.6-.85 thumbs:.85-1',
  'memory-keeper': 'dots:0-.2 hug:0-.2 act:.18-.76 halo@.5 smile:.6-1',
  'context-curator': 'act:0-.7 sway:0-.7 clap:.72-.9 nod:.9-1',
  deployer: 'crouch:0-.1 act:.08-.86 peek:.4-.76 cheer:.86-1 confetti@.87',
  'release-manager': 'act:0-.6 hop2:.6-.9 dust@.75 salute:.88-1',
  shipper: 'act:0-.7 dash:.66-.86 wavel:.8-1',
  'rollback-bot': 'act:0-.6 recoil:.6-.75 spin:.7-.92*-1 nod:.92-1',
  completion: 'act:0-.5 flip:.5-.8 confetti@.56 cheer:.78-1 star@.86',
  orchestrator: 'conduct:0-.6 cubes:0-.6 act:.6-.9 bow:.9-1',
  'swarm-lead': 'act:0-.6 point:.6-.76 slide:.6-.9 cheer:.86-1',
  scheduler: 'act:0-.6 cubes:.5-.9 nod:.86-1',
  router: 'look:0-.2 act:.15-.66 point:.66-.82 twirl:.8-1',
  'mcp-bridge': 'act:0-.6 pulse@.45 flash@.45 thumbs:.75-1',
  debugger: 'act:0-.6 alarm:.3-.45 stomp:.55-.66 dust@.62 smile:.7-1 thumbs:.8-1',
  'incident-responder': 'shiver:0-.15 dash:0-.2 act:.15-.7 salute:.8-1',
  'retry-bot': 'act:0-.45 shake:.45-.55 spin:.5-.76 ok@.78 nod:.8-1',
  'recovery-medic': 'act:0-.6 hug:.62-.82 halo@.7 smile:.7-1',
  watchdog: 'act:0-.7 sway:.2-.6 look:.7-.9 nod:.9-1',
};

const CAT = (window.OPENDEVV_3D = window.OPENDEVV_3D || { robots: [], utility: [], collections: {} });
CAT.collections = Object.assign(CAT.collections || {}, Object.fromEntries(Object.entries(COL).map(([k, [label, c]]) => [k, { label, color: '#' + c.toString(16).padStart(6, '0') }])));
const MO = window.OPENDEVV_MOTION;
// emotion length grows with the choreography around the act (2.4 to 4.4 s, guide §7)
const durOf = (id, act) => { const [a, b] = MO && SCRIPT[id] ? MO.parse(SCRIPT[id]).act : [0, 1]; return Math.max(2.4, Math.min(4.4, (DUR[act] || 2.8) * (0.6 + 0.4 / Math.max(0.4, b - a)))); };
CAT.robots = ROWS.map(([id, name, col, body, head, ant, base, prop, act, sh, emotion, use], i) => ({ id: 'bot-' + id, n: i + 1, name, col, emotion, use, act, prop, story: MO && SCRIPT[id] ? MO.story(SCRIPT[id], emotion, true) : '' }));
// props that reach the floor in front of the robot (the stamp's paper, the broom): the camera aims 5 cm lower so they
// stay in the frame; the robot keeps the same size as the others
const FLOOR = { stamp: 1, broom: 1 };
ROWS.forEach(([id, name, col, body, head, ant, base, prop, act, sh, emotion, use]) => {
  const dur = durOf(id, act);
  def('bot-' + id, { name, group: 'robot', col, dur, emotion, use, fit: [0.52, FLOOR[prop] ? 0.42 : 0.47, 0.08], yaw: -0.42, sway: 0.16, shadow: 0.85, shadowOp: 0.42,
    build(K) { return makeRobot(K, { id, col, body, head, ant, base, prop, act, sh, dur, markX: id === 'injection-guard' }); } });
});
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { robots: { name: "Robots", file: "opendevv-gl-robots.js", version: '1.1.1', date: '2026-12-18', count: 100, note: "Stamp and broom robots keep the paper and the broom in the frame; the broom rests on the floor" } });
