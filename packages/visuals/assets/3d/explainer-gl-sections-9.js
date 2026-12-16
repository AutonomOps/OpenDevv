// explainer-gl-sections-9.js: section starters 76-85: safe, paperplane, envelope, clipboard, stickynote, chess, coin,
// balloon, volcano, sun.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };

// 76 ─ Safe: the dial spins right, left, right with clicks, the handle turns, the heavy door swings open on gold light and
// gold bars, then it shuts
def('safe', { name: 'Safe', group: 'section', dur: 3.2, emotion: 'dial spins, door swings', fit: [0.46, 0.28, 0.1], yaw: -0.4, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const steel = M.gloss(0x2e4a45, { roughness: 0.25, metalness: 0.35 }), dark = M.matte(0x0f1211, 0.9), chrome = M.metal(C.chrome, 0.12), gold = M.metal(C.gold, 0.14);
  const W = 0.42, H = 0.44, Y = 0.26;
  const parts = [K.mesh(K.box(W, H, 0.3, 0.03), steel, 'body', [0, Y, -0.03]), K.mesh(K.box(W - 0.06, H - 0.06, 0.004, 0.002), dark, 'cavity', [0, Y, 0.122])];
  [[0, H / 2 - 0.015, W, 0.03], [0, -H / 2 + 0.015, W, 0.03], [-W / 2 + 0.015, 0, 0.03, H], [W / 2 - 0.015, 0, 0.03, H]].forEach(([x, y, w, h]) => parts.push(K.mesh(K.box(w, h, 0.06, 0.01), steel, 'frame', [x, Y + y, 0.15])));
  [-1, 1].forEach((s) => [-1, 1].forEach((z) => parts.push(K.mesh(K.box(0.05, 0.04, 0.05, 0.01), dark, 'foot', [s * 0.15, 0.02, z * 0.1]))));
  const bars = [[-0.07, 0], [0.07, 0], [0, 0.045]].map(([x, y]) => K.mesh(K.box(0.12, 0.04, 0.05, 0.01), gold, 'gold-bar', [x, Y - H / 2 + 0.055 + y, 0.15]));
  const dialFace = K.canvasTex(256, 256, (g, w) => { g.fillStyle = '#d9dee5'; g.beginPath(); g.arc(128, 128, 128, 0, PI * 2); g.fill(); g.strokeStyle = '#2a2d33'; for (let i = 0; i < 40; i++) { const a = (i / 40) * PI * 2; g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(128 + 118 * Math.cos(a), 128 + 118 * Math.sin(a)); g.lineTo(128 + (i % 5 ? 104 : 96) * Math.cos(a), 128 + (i % 5 ? 104 : 96) * Math.sin(a)); g.stroke(); } });
  const dial = K.grp('dial', [K.mesh(new T.CylinderGeometry(0.06, 0.064, 0.025, 48).rotateX(PI / 2), chrome, 'dial-body'), K.mesh(new T.CircleGeometry(0.058, 48), new T.MeshStandardMaterial({ name: 'dial-face', map: dialFace, metalness: 0.6, roughness: 0.3 }), 'dial-face', [0, 0, 0.0127]), K.mesh(K.box(0.012, 0.03, 0.02, 0.004), chrome, 'dial-grip', [0, 0, 0.02])], [-0.07, 0.04, 0.03]);
  const handle = K.grp('handle', [K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.03, 20).rotateX(PI / 2), chrome, 'hub')], [0.1, -0.06, 0.035]);
  [0, 1, 2].forEach((i) => { const a = PI / 2 + (i * 2 * PI) / 3; handle.add(K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.07, 10).rotateZ(a - PI / 2).translate(0.035 * Math.cos(a), 0.035 * Math.sin(a), 0), chrome, 'spoke'), K.mesh(new T.SphereGeometry(0.012, 12, 8), chrome, 'spoke-ball', [0.07 * Math.cos(a), 0.07 * Math.sin(a), 0])); });
  const door = K.grp('door', [K.grp('door-inner', [K.mesh(K.box(W - 0.02, H - 0.02, 0.04, 0.02), steel, 'door'), dial, handle], [-(W - 0.02) / 2, 0, 0])], [W / 2 - 0.01, Y, 0.2]);
  const hinges = [0.13, -0.13].map((y) => K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.06, 16), chrome, 'hinge', [W / 2, Y + y, 0.2]));
  const glow = K.glow(0xffc84a, 0.7, 0); glow.position.set(0, Y - 0.08, 0.2);
  const lamp = K.light(0xffc060, 0, 1.4, [0, Y, 0.35]);
  const sp = K.sparks({ n: 24, seed: 76, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.5, spread: 1.6, g: 0.2, life: 1, at: [0, Y - 0.1, 0.22] });
  const clicks = [0, 1, 2].map(() => K.ring(0xffffff, { flat: false, r0: 0.03, r1: 0.12, op: 0.7 }));
  const root = K.grp('safe', [...parts, ...bars, door, ...hinges, glow, lamp, sp, ...clicks]);
  const stops = [0.2, 0.34, 0.44], dp = new T.Vector3();
  return { root, update(t, p) {
    dial.rotation.z = 2.2 * E.io(K.seg(p, 0.05, 0.2)) - 3.8 * E.io(K.seg(p, 0.22, 0.34)) + 2.6 * E.io(K.seg(p, 0.36, 0.44));
    dp.set(0, 0, 0.04); dial.localToWorld(dp); clicks.forEach((c, i) => { c.position.copy(dp); c.at(K.seg(p, stops[i], stops[i] + 0.1)); });
    handle.rotation.z = -1.0 * E.back(K.seg(p, 0.46, 0.52), 2) * (1 - E.io(K.seg(p, 0.94, 1)));
    const open = E.back(K.seg(p, 0.52, 0.72), 1.2) * (1 - E.in(K.seg(p, 0.86, 0.95)));
    door.rotation.y = 1.85 * open;
    const light = K.seg(p, 0.54, 0.62) * (1 - K.seg(p, 0.84, 0.9)); glow.material.opacity = 0.9 * light; lamp.intensity = 2.5 * light; sp.at((p - 0.6) * 3);
  } };
} });

// 77 ─ Paper plane: it takes off, banks into a loop-the-loop, sweeps round behind and glides back, leaving a dotted trail
def('paperplane', { name: 'Paper plane', group: 'section', dur: 3.4, emotion: 'takes off, loops', fit: [0.5, 0.52, 0.12], yaw: -0.2, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const v = [0.2, 0, 0, -0.12, 0, 0, -0.12, 0.012, -0.13, -0.12, 0.012, 0.13, -0.12, -0.06, 0];
  const idx = [0, 1, 2, 0, 3, 1, 0, 4, 1, 0, 1, 4];
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
  const plane = K.grp('plane', [K.mesh(g, M.gloss(0xd6e4f7, { roughness: 0.5, side: T.DoubleSide, flatShading: true, clearcoat: 0.3 }), 'paper'), K.mesh(new T.BufferGeometry().setFromPoints([new T.Vector3(0.2, 0.001, 0), new T.Vector3(-0.12, 0.001, 0)]), M.gloss(0xd9d4ca), 'fold')]);
  const pts = [[0, 0.4, 0.12], [0.2, 0.46, 0.08], [0.32, 0.62, 0.04], [0.22, 0.8, 0], [0.08, 0.66, -0.02], [0.18, 0.5, -0.04], [0.34, 0.46, -0.14], [0.18, 0.44, -0.3], [-0.2, 0.42, -0.28], [-0.34, 0.42, -0.08], [-0.2, 0.4, 0.1]];
  const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)), true, 'centripetal'), Lc = curve.getLength();
  const trail = []; for (let i = 0; i < 14; i++) trail.push(K.glow(0xffffff, 0.03 - i * 0.0012, 0));
  const root = K.grp('paperplane', [plane, ...trail]);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), f = new T.Vector3(), n = new T.Vector3(), u = new T.Vector3(), r = new T.Vector3(), up0 = new T.Vector3(0, 1, 0), m4 = new T.Matrix4();
  const at = (s, out) => curve.getPointAt(((s % 1) + 1) % 1, out);
  return { root, update(t, p) {
    const s = E.io(K.seg(p, 0.04, 0.96)), e = 0.006;
    at(s, a); at(s + e, b); at(s - e, c);
    f.subVectors(b, c).normalize(); n.addVectors(b, c).sub(u.copy(a).multiplyScalar(2)); const kap = n.length() / Math.pow(e * Lc, 2); n.addScaledVector(f, -n.dot(f));
    const w = Math.min(0.85, kap * 0.09); if (n.lengthSq() > 1e-12) n.normalize(); else n.copy(up0);
    u.copy(up0).multiplyScalar(1 - w).addScaledVector(n, w).normalize(); r.crossVectors(f, u).normalize(); u.crossVectors(r, f);
    m4.makeBasis(f, u, r); plane.quaternion.setFromRotationMatrix(m4); plane.position.copy(a); plane.scale.setScalar(1.7);
    plane.position.y += 0.006 * Math.sin(t * 5) * (p < 0.04 || p > 0.96 ? 1 : 0);
    const moving = K.bump(p, 0.02, 0.98) > 0 ? 1 : 0;
    trail.forEach((g2, i) => { at(s - (i + 1) * 0.012, b); g2.position.copy(b); g2.material.opacity = moving * 0.8 * (1 - i / 14) * (i % 2 ? 0 : 1); });
  } };
} });

// 78 ─ Envelope: the wax seal pops, the flap swings open, the letter slides up and shines, then tucks back in and the flap
// closes
def('envelope', { name: 'Envelope', group: 'section', dur: 3.2, emotion: 'opens, letter rises', fit: [0.46, 0.4, 0.06], yaw: -0.2, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const paper = M.gloss(0xf3ead6, { roughness: 0.55, clearcoat: 0.2, side: T.DoubleSide }), W = 0.46, H = 0.3, Y = 0.3;
  const back = K.mesh(K.box(W, H, 0.012, 0.006), paper, 'envelope-back', [0, Y, 0]);
  const pocket = K.mesh(extKeep(K, poly(T, [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H * 0.12], [0, -H * 0.06], [-W / 2, H * 0.12]]), 0.004, 0.001, 1, 4), paper, 'pocket', [0, Y, 0.014]);
  const flapM = M.gloss(0xeadfc6, { roughness: 0.55, clearcoat: 0.2, side: T.DoubleSide });
  const flap = K.grp('flap', [K.mesh(extKeep(K, poly(T, [[-W / 2, 0], [W / 2, 0], [0, -H * 0.62]]), 0.004, 0.001, 1, 4), flapM, 'flap')], [0, Y + H / 2, 0.018]);
  const seal = K.grp('seal', [K.mesh(new T.CylinderGeometry(0.032, 0.034, 0.012, 32).rotateX(PI / 2), M.gloss(0xa8231d, { roughness: 0.3 }), 'wax-seal'), K.mesh(new T.TorusGeometry(0.02, 0.004, 8, 24), M.gloss(0x7d1712, { roughness: 0.3 }), 'seal-ring', [0, 0, 0.007])], [0, -H * 0.56, 0.008]);
  flap.add(seal);
  const lt = K.canvasTex(400, 260, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f4fa3'; g.font = '700 30px ' + K.FONT; g.fillText('Accepted!', 28, 52); g.fillStyle = 'rgba(40,40,50,0.25)'; for (let i = 0; i < 5; i++) g.fillRect(28, 82 + i * 30, (w - 56) * (0.6 + 0.35 * ((i * 7) % 5) / 5), 8); g.fillStyle = '#d93a2b'; g.beginPath(); g.arc(w - 60, h - 46, 12, PI, 0); g.arc(w - 36, h - 46, 12, PI, 0); g.lineTo(w - 48, h - 18); g.closePath(); g.fill(); });
  const letter = K.mesh(new T.BoxGeometry(0.4, 0.26, 0.003), [M.matte(0xffffff), M.matte(0xffffff), M.matte(0xffffff), M.matte(0xffffff), new T.MeshStandardMaterial({ name: 'letter', map: lt, roughness: 0.6 }), M.matte(0xffffff)], 'letter');
  const glow = K.glow(0xfff1c8, 0.6, 0), tw = K.star(0xffffff, 0.2, 0);
  const pop = K.sparks({ n: 14, seed: 78, c: [0xd93a2b, 0xffd27a], size: 0.02, v: 0.6, spread: 1.6, g: -1, life: 0.5 });
  const root = K.grp('envelope', [back, letter, pocket, flap, glow, tw, pop]);
  const sp = new T.Vector3();
  return { root, update(t, p) {
    const sealPop = K.bump(p, 0.06, 0.16); seal.scale.setScalar(1 + 0.4 * sealPop); seal.rotation.z = 0.6 * sealPop;
    sp.set(0, 0, 0.02); seal.localToWorld(sp); pop.position.copy(sp); pop.at((p - 0.12) * 3);
    const open = E.back(K.seg(p, 0.14, 0.34), 1.2) * (1 - E.io(K.seg(p, 0.9, 1)));
    flap.rotation.x = -(PI + 0.3) * open;
    const rise = E.out(K.seg(p, 0.34, 0.56)) * (1 - E.in(K.seg(p, 0.8, 0.9)));
    letter.position.set(0, Y + 0.25 * rise, 0.0085); letter.rotation.z = 0.05 * rise * Math.sin(t * 1.5);
    glow.position.set(0, Y + 0.28 * rise, -0.02); glow.material.opacity = 0.7 * rise * K.seg(p, 0.45, 0.55);
    tw.position.set(0.16, Y + 0.36, 0.03); tw.material.opacity = K.bump(p, 0.54, 0.76); tw.material.rotation = t;
  } };
} });

// 79 ─ Clipboard: four boxes tick green one after another, each with a pop, then the board hops with a gleam
def('clipboard', { name: 'Clipboard', group: 'section', dur: 3.2, emotion: 'checklist ticks', fit: [0.46, 0.42, 0.06], yaw: -0.25, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const board = K.mesh(K.box(0.38, 0.5, 0.02, 0.022), M.gloss(0x9a6a3c, { roughness: 0.42 }), 'board');
  const tex = K.canvasTex(330, 420, () => {}); let last = '';
  const ROW = (i) => 70 + i * 82;
  const draw = (pr) => { const key = pr.map((x) => Math.round(x * 20)).join(','); if (key === last) return; last = key; tex.redraw((g, w, h) => { g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f4fa3'; g.font = '700 26px ' + K.FONT; g.fillText('Checklist', 24, 40); for (let i = 0; i < 4; i++) { const y = ROW(i); g.strokeStyle = '#3b3530'; g.lineWidth = 4; g.strokeRect(26, y, 40, 40); g.fillStyle = 'rgba(40,40,50,0.25)'; g.fillRect(84, y + 14, 180 - (i % 2) * 40, 10); const k = pr[i]; if (k > 0) { g.strokeStyle = '#1f9d55'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(32, y + 20); const a = Math.min(1, k * 2); g.lineTo(32 + 12 * a, y + 20 + 12 * a); if (k > 0.5) { const b2 = (k - 0.5) * 2; g.lineTo(44 + 32 * b2, y + 32 - 40 * b2); } g.stroke(); } } }); };
  draw([0, 0, 0, 0]);
  const paper = K.mesh(new T.PlaneGeometry(0.33, 0.42), new T.MeshStandardMaterial({ name: 'checklist', map: tex, roughness: 0.6 }), 'paper', [0, -0.02, 0.0112]);
  const clip = K.grp('clip', [K.mesh(K.box(0.15, 0.05, 0.026, 0.012), M.metal(C.chrome, 0.12), 'clip-body'), K.mesh(new T.TorusGeometry(0.02, 0.005, 8, 24), M.metal(C.chrome, 0.12), 'clip-ring', [0, 0.035, 0])], [0, 0.24, 0.016]);
  const cb = K.grp('clipboard', [board, paper, clip], [0, 0.42, 0]);
  const T0 = [0.12, 0.3, 0.48, 0.66];
  const rings = T0.map((a, i) => K.ring(0x2fd27a, { flat: false, r0: 0.01, r1: 0.07, op: 0.8, at: [(46 / 330 - 0.5) * 0.33, 0.42 - 0.02 + (0.5 - (ROW(i) + 20) / 420) * 0.42, 0.02] }));
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('clipboard-root', [cb, ...rings, glint]);
  return { root, update(t, p) {
    const back = K.seg(p, 0.94, 1); draw(T0.map((a) => K.seg(p, a, a + 0.1) * (1 - back)));
    rings.forEach((r, i) => r.at(K.seg(p, T0[i] + 0.08, T0[i] + 0.24)));
    const hop = K.bump(p, 0.78, 0.9); cb.position.y = 0.42 + 0.04 * hop; cb.rotation.z = 0.04 * K.wob(p, 0.8, 1, 2);
    clip.rotation.x = -0.25 * K.bump(p, 0.02, 0.1);
    glint.at(K.seg(p, 0.8, 0.96), [-0.18, 0.66, 0.03], [0.18, 0.2, 0.03]);
  } };
} });

// 80 ─ Sticky note: it peels off toward you, then slaps back onto the cork board with a squash; its corner curls and
// flutters
def('stickynote', { name: 'Sticky note', group: 'section', dur: 3, emotion: 'slaps on, corner flutters', fit: [0.42, 0.36, 0.06], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const corkT = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#c99a62'; g.fillRect(0, 0, w, h); const r = K.rng(80); for (let i = 0; i < 900; i++) { g.fillStyle = r() > 0.5 ? 'rgba(90,55,25,0.35)' : 'rgba(255,230,190,0.3)'; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); } });
  const board = K.mesh(new T.BoxGeometry(0.6, 0.48, 0.02), [M.gloss(0x8a5a2e), M.gloss(0x8a5a2e), M.gloss(0x8a5a2e), M.gloss(0x8a5a2e), new T.MeshStandardMaterial({ name: 'cork', map: corkT, roughness: 0.9 }), M.gloss(0x8a5a2e)], 'cork-board', [0, 0.36, -0.02]);
  const frame = K.mesh(K.box(0.64, 0.52, 0.024, 0.012), M.gloss(0x5a3518, { roughness: 0.3, clearcoat: 0.8 }), 'frame', [0, 0.36, -0.026]);
  const nt = K.canvasTex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe680'); gr.addColorStop(1, '#ffd84a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2a33'; g.font = 'italic 800 60px ' + K.FONT; g.fillText('TODO', 26, 84); g.strokeStyle = 'rgba(42,42,51,0.7)'; g.lineWidth = 6; g.lineCap = 'round'; [120, 160, 200].forEach((y, i) => { g.beginPath(); g.moveTo(30, y); g.lineTo(200 - i * 30, y + 2); g.stroke(); }); });
  const ng = new T.PlaneGeometry(0.24, 0.24, 14, 14), base = ng.attributes.position.array.slice();
  const note = K.mesh(ng, new T.MeshPhysicalMaterial({ name: 'sticky-note', map: nt, side: T.DoubleSide, roughness: 0.6, sheen: 0.3, sheenColor: new T.Color(0xffffff) }), 'sticky-note');
  const holder = K.grp('note', [note], [0.04, 0.38, 0.002]); holder.rotation.z = -0.06;
  const ring = K.ring(0xffffff, { flat: false, r0: 0.15, r1: 0.32, op: 0.6, at: [0.04, 0.38, 0.0] });
  const root = K.grp('stickynote', [frame, board, holder, ring]);
  const P = ng.attributes.position;
  return { root, update(t, p, v) {
    const peel = E.out(K.seg(p, 0, 0.08)), slap = E.in(K.seg(p, 0.08, 0.22)), z = p < 0.08 ? 0.4 * peel : 0.4 * (1 - slap);
    holder.position.z = 0.002 + z; holder.rotation.set(0.6 * (z / 0.4), -0.5 * (z / 0.4), -0.06 + 0.4 * (z / 0.4));
    const sq = K.bump(p, 0.21, 0.28); holder.scale.set(1 + 0.08 * sq, 1 + 0.08 * sq, 1);
    ring.at(K.seg(p, 0.22, 0.4)); if (sq > 0.05) v.shake = [0.008 * sq * Math.sin(t * 90), 0.006 * sq];
    const fl = 0.035 + 0.11 * K.bump(p, 0.24, 0.92) * (0.55 + 0.45 * Math.sin(t * 9 + 1)) * Math.exp(-2 * K.seg(p, 0.3, 0.92));
    for (let i = 0; i < P.count; i++) { const x = base[i * 3], y = base[i * 3 + 1], d = (x / 0.12 - y / 0.12) / 2, k = Math.max(0, d - 0.3); P.setXYZ(i, x - 0.3 * k * k * fl, y + 0.3 * k * k * fl, k * k * fl * 2.2); }
    P.needsUpdate = true; ng.computeVertexNormals();
  } };
} });

// 81 ─ Chess knight: the L is traced on the board, the knight leaps it with a twist, lands with a squash and the square
// lights; then it hops home
def('chess', { name: 'Chess knight', group: 'section', dur: 3.2, emotion: 'hops an L', fit: [0.42, 0.14, 0.42], yaw: -0.45, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const ivory = M.gloss(0xf1e7d2, { roughness: 0.3 }), walnut = M.gloss(0x6b3f22, { roughness: 0.3 }), S = 0.12;
  const tiles = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) tiles.push(K.mesh(K.box(S, 0.02, S, 0.004), (c + r) % 2 ? walnut : ivory, 'square', [-0.18 + c * S, 0.01, -0.18 + r * S]));
  const frame = K.mesh(K.box(0.52, 0.018, 0.52, 0.01), M.gloss(0x2a1a10, { roughness: 0.3 }), 'board-frame', [0, 0.009, 0]);
  const tp = (c, r) => [-0.18 + c * S, 0.02, -0.18 + r * S], A = tp(1, 3), B = tp(2, 1);
  const black = M.gloss(0x1a1b20, { roughness: 0.12 });
  const head = K.mesh(extKeep(K, K.path('M -0.06 0 L 0.07 0 L 0.06 0.06 Q 0.1 0.1 0.12 0.15 L 0.13 0.19 Q 0.12 0.22 0.09 0.21 L 0.04 0.19 Q 0.06 0.24 0.03 0.28 L 0.0 0.31 L -0.02 0.27 Q -0.08 0.22 -0.07 0.12 Q -0.07 0.06 -0.06 0 Z'), 0.07, 0.016, 4, 16), black, 'knight-head', [0, 0.055, 0]);
  const knight = K.grp('knight', [K.mesh(K.lathe([0, 0, 0.075, 0, 0.078, 0.014, 0.066, 0.024, 0.062, 0.04, 0.05, 0.05, 0, 0.05], 48), black, 'knight-base'), head, K.mesh(new T.SphereGeometry(0.008, 10, 8), M.gloss(0xffffff, { roughness: 0.05 }), 'eye', [0.06, 0.255, 0.034])]);
  knight.scale.setScalar(0.8);
  const dots = []; const path = [[A[0], A[2]], [A[0], A[2] - S], [A[0], A[2] - 2 * S], [B[0], B[2]]];
  for (let i = 0; i < 9; i++) { const k = i / 8, seg = k < 0.75 ? 0 : 1; const P0 = seg ? path[2] : path[0], P1 = seg ? path[3] : path[2], kk = seg ? (k - 0.75) / 0.25 : k / 0.75; const d = K.mesh(new T.CylinderGeometry(0.01, 0.01, 0.004, 12), M.emit(0xffc84a, 1.5, 0xffc84a), 'path-dot', [K.lerp(P0[0], P1[0], kk), 0.022, K.lerp(P0[1], P1[1], kk)]); d.k = k; dots.push(d); }
  const hl = K.mesh(new T.PlaneGeometry(S * 0.96, S * 0.96), M.add(0xffd27a, 0), 'target-glow', [B[0], 0.0215, B[2]], [-PI / 2, 0, 0]);
  const ring = K.ring(0xffd27a, { r0: 0.04, r1: 0.16, op: 0.8, at: [B[0], 0.024, B[2]] });
  const root = K.grp('chess', [frame, ...tiles, ...dots, hl, ring, knight]);
  return { root, update(t, p) {
    const j = K.seg(p, 0.32, 0.56), back = K.seg(p, 0.84, 0.98), jj = E.io(j), bb = E.io(back);
    const x = K.lerp(A[0], B[0], jj) + (B[0] - A[0]) * -bb, z = K.lerp(A[2], B[2], jj) + (B[2] - A[2]) * -bb;
    knight.position.set(x, 0.02 + 0.26 * 4 * j * (1 - j) + 0.12 * 4 * back * (1 - back), z);
    knight.rotation.set(0, 0.35 + PI * 2 * E.io(j), -0.4 * Math.sin(PI * j));
    const sq = K.bump(p, 0.55, 0.62) + K.bump(p, 0.97, 1); knight.scale.set(0.8 * (1 + 0.1 * sq), 0.8 * (1 - 0.14 * sq + 0.06 * K.bump(p, 0.28, 0.34)), 0.8 * (1 + 0.1 * sq));
    dots.forEach((d) => { d.visible = p > 0.08 + d.k * 0.18 && p < 0.84; });
    hl.material.opacity = 0.7 * K.seg(p, 0.55, 0.6) * (1 - K.seg(p, 0.84, 0.9)) * (0.8 + 0.2 * Math.sin(t * 5)); ring.at(K.seg(p, 0.56, 0.74));
  } };
} });

// 82 ─ Coin: flicked up spinning end over end, it lands flat, wobbles round and round like a real coin, and settles on
// heads with a gleam
def('coin', { name: 'Coin', group: 'section', dur: 3.2, emotion: 'flips, lands heads', fit: [0.4, 0.22, 0.42], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const face = (h) => K.canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(110, 100, 10, 128, 128, 128); gr.addColorStop(0, '#ffe7a0'); gr.addColorStop(1, '#c8941e'); g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 128, 0, PI * 2); g.fill(); g.strokeStyle = 'rgba(120,80,10,0.6)'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 112, 0, PI * 2); g.stroke(); g.fillStyle = 'rgba(120,80,10,0.75)'; if (h) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + (i * PI) / 5, r = i % 2 ? 26 : 62; g.lineTo(128 + r * Math.cos(a), 122 + r * Math.sin(a)); } g.closePath(); g.fill(); g.font = '800 26px ' + K.FONT; g.textAlign = 'center'; g.fillText('HEADS', 128, 218); } else { g.font = '800 120px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 128, 134); } });
  const side = M.metal(C.gold, 0.18), top = new T.MeshPhysicalMaterial({ name: 'heads', map: face(true), metalness: 0.75, roughness: 0.25, clearcoat: 1 }), bot = new T.MeshPhysicalMaterial({ name: 'tails', map: face(false), metalness: 0.75, roughness: 0.25, clearcoat: 1 });
  const coinM = K.mesh(new T.CylinderGeometry(0.12, 0.12, 0.018, 64), [side, top, bot], 'coin');
  const coin = K.grp('coin', [coinM], [0, 0.009, 0]);
  const ring = K.ring(0xffd27a, { r0: 0.12, r1: 0.36, op: 0.6, at: [0, 0.004, 0] });
  const glint = K.sweep(0xffffff, 0.3), sp = K.sparks({ n: 18, seed: 82, c: [0xffffff, 0xffe08a], size: 0.022, v: 0.6, spread: 1.6, g: -0.4, life: 0.6, at: [0, 0.05, 0] });
  const root = K.grp('coin-root', [coin, ring, glint, sp]);
  const q = new T.Quaternion(), ax = new T.Vector3();
  return { root, update(t, p, v) {
    const fl = K.seg(p, 0.08, 0.58), h = 4 * fl * (1 - fl);
    if (p < 0.58) { coin.position.y = 0.009 + 0.5 * h + 0.03 * K.bump(p, 0, 0.08); coin.quaternion.setFromAxisAngle(ax.set(1, 0, 0.3).normalize(), PI * 6 * E.out(fl)); }
    else { const w = K.seg(p, 0.58, 0.92), tilt = 0.32 * Math.pow(1 - w, 2), phi = 26 * (1 - Math.pow(1 - w, 1.6)); coin.position.y = 0.009 + 0.12 * Math.sin(tilt); ax.set(Math.cos(phi), 0, Math.sin(phi)); coin.quaternion.setFromAxisAngle(ax, tilt); }
    ring.at(K.seg(p, 0.58, 0.76)); glint.at(K.seg(p, 0.86, 1), [-0.1, 0.03, 0.08], [0.1, 0.03, -0.08]); sp.at((p - 0.9) * 3);
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.5 * h);
  } };
} });

// 83 ─ Balloon: it inflates with a wobble, strains and trembles, then POPS into shreds with a flash; a new one blows up
def('balloon', { name: 'Balloon', group: 'section', dur: 3.2, emotion: 'inflates, pops', fit: [0.42, 0.44, 0.06], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const rubber = M.gloss(0xe8233a, { roughness: 0.08, clearcoat: 1 });
  const bal = K.grp('balloon', [K.mesh(K.lathe([0, 0, 0.03, 0.005, 0.09, 0.04, 0.14, 0.1, 0.165, 0.18, 0.17, 0.25, 0.155, 0.33, 0.11, 0.4, 0.05, 0.435, 0, 0.44], 64, 40), rubber, 'balloon'), K.mesh(new T.ConeGeometry(0.018, 0.03, 16), rubber, 'knot', [0, -0.006, 0], [PI, 0, 0])], [0, 0.36, 0]);
  const sp2 = []; for (let i = 0; i <= 20; i++) { const u = i / 20; sp2.push([0.02 * Math.sin(u * 7), -u * 0.34, 0.01 * Math.cos(u * 5)]); }
  const string = K.grp('string', [K.mesh(K.tube(sp2, 0.0025, 60, 6), M.gloss(0xe9e3d6), 'string')], [0, 0.345, 0]);
  const flash = K.glow(0xffffff, 1.1, 0); flash.position.set(0, 0.55, 0.1);
  const shreds = K.bits({ n: 24, seed: 83, geo: new T.PlaneGeometry(1, 0.6), mat: [M.gloss(0xe8233a, { side: T.DoubleSide, roughness: 0.2 })], v: 1.6, spread: 2, g: -1.8, size: 0.04, life: 1.1, spin: 14, at: [0, 0.55, 0] });
  const ring = K.ring(0xffffff, { flat: false, r0: 0.1, r1: 0.55, op: 0.8, at: [0, 0.55, 0] });
  const lines = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * PI * 2; return K.mesh(K.box(0.008, 0.08, 0.008, 0.003), M.add(0xffd27a, 0), 'pop-line', [0.26 * Math.cos(a), 0.55 + 0.26 * Math.sin(a), 0.05], [0, 0, a - PI / 2]); });
  const root = K.grp('balloon-root', [bal, string, flash, shreds, ring, ...lines]);
  return { root, update(t, p, v) {
    const inf = E.back(K.seg(p, 0.04, 0.38), 1.6), strain = K.seg(p, 0.4, 0.56), popped = p >= 0.56 && p < 0.82, re = E.back(K.seg(p, 0.82, 1), 1.6);
    let s = p < 0.04 ? 1 - 0.65 * E.in(p / 0.04) : 0.35 + 0.65 * inf; s += 0.08 * strain + 0.02 * strain * Math.sin(t * 40); if (p >= 0.82) s = Math.max(0.001, re);
    bal.visible = !popped; bal.scale.set(s * (0.96 + 0.04 * Math.sin(t * 9) * strain), s * (1.04 + 0.03 * K.wob(p, 0.1, 0.4, 3)), s * 0.96);
    bal.position.x = 0.004 * strain * Math.sin(t * 60); bal.rotation.z = 0.05 * Math.sin(t * 1.4);
    const fall = E.in2(K.seg(p, 0.56, 0.72)); string.position.y = 0.345 - 0.3 * fall * (popped ? 1 : 0); string.visible = !(popped && fall > 0.98); string.rotation.z = 0.05 * Math.sin(t * 1.4);
    const a = (p - 0.56) * 3.2; flash.material.opacity = a >= 0 && a < 0.3 ? 1 - a / 0.3 : 0; shreds.at(a); ring.at(K.seg(p, 0.56, 0.72)); lines.forEach((l) => { l.material.opacity = a >= 0 && a < 0.35 ? 1 - a / 0.35 : 0; });
    const hit = a >= 0 && a < 0.3 ? 1 - a / 0.3 : 0; if (hit > 0) v.shake = [0.03 * hit * Math.sin(t * 95), 0.02 * hit];
  } };
} });

// 84 ─ Volcano: the ground rumbles and puffs smoke, then it erupts: lava bombs arc out, glowing flows run down the slopes,
// ash billows, the crater glows
def('volcano', { name: 'Volcano', group: 'section', dur: 3.4, emotion: 'rumbles, erupts', fit: [0.48, 0.3, 0.16], yaw: -0.3, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const prof = [0, 0, 0.36, 0, 0.34, 0.04, 0.28, 0.12, 0.2, 0.22, 0.12, 0.32, 0.085, 0.36, 0.07, 0.35, 0.05, 0.33, 0, 0.33];
  const cg = K.lathe(prof, 64, 48); { const P = cg.attributes.position, v = new T.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z); if (r < 0.001) continue; const n = 1 + 0.06 * (Math.sin(a * 5 + v.y * 20) * 0.5 + Math.sin(a * 11 - v.y * 13) * 0.3 + Math.sin(a * 23 + v.y * 41) * 0.2) * Math.min(1, v.y * 8); P.setXYZ(i, v.x * n, v.y, v.z * n); } cg.computeVertexNormals(); }
  const cone = K.mesh(cg, M.gloss(0x5a463a, { roughness: 0.55, flatShading: true, clearcoat: 0.2 }), 'volcano');
  const lavaM = M.emit(0xff6a1a, 1, 0xff6a1a), pool = K.mesh(new T.CircleGeometry(0.06, 24), lavaM, 'lava-pool', [0, 0.336, 0], [-PI / 2, 0, 0]);
  const surfR = (y) => { for (let i = 2; i < 14; i += 2) { const y0 = prof[i - 1 + 0], r0 = prof[i - 2], r1 = prof[i], y1 = prof[i + 1]; if (y <= y1 && y >= prof[i - 1]) { const k = (y - prof[i - 1]) / Math.max(1e-6, y1 - prof[i - 1]); return K.lerp(r0, r1, k); } } return 0.1; };
  const flows = [0.4, 2.3, 4.2].map((a0, j) => { const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14, y = 0.35 - u * 0.3, a = a0 + 0.25 * Math.sin(u * 5 + j), r = surfR(y) + 0.012; pts.push([r * Math.cos(a), y, r * Math.sin(a)]); } const g = K.tube(pts, 0.014, 60, 8); const m = K.mesh(g, M.emit(0xff5a14, 2, 0xff3a0a), 'lava-flow'); m.total = g.index.count; return m; });
  const bombs = K.bits({ n: 24, seed: 84, geo: new T.IcosahedronGeometry(1, 0), mat: [M.emit(0xff7a1a, 2.4, 0xff4a0a)], v: 1.6, spread: 0.5, g: -2.8, size: 0.022, life: 1.2, dir: [0, 1, 0], at: [0, 0.36, 0] });
  const ash = K.puff({ n: 10, seed: 85, c: 0x6a625c, size: 0.26, up: 0.6, w: 0.3, life: 1.6, op: 0.65, at: [0, 0.38, 0], delay: 0.05 });
  const smoke = K.puff({ n: 4, seed: 86, c: 0x9a928a, size: 0.14, up: 0.25, w: 0.15, life: 0.9, op: 0.45, at: [0, 0.37, 0] });
  const glow = K.glow(0xff7a2a, 0.8, 0); glow.position.set(0, 0.42, 0);
  const lamp = K.light(0xff7a2a, 0, 1.6, [0, 0.5, 0.2]);
  const root = K.grp('volcano', [cone, pool, ...flows, bombs, ash, smoke, glow, lamp]);
  return { root, update(t, p, v) {
    const rum = K.bump(p, 0.04, 0.32), E0 = 0.3, a = (p - E0) * 3.4;
    if (rum > 0.05) v.shake = [0.006 * rum * Math.sin(t * 70), 0.004 * rum * Math.cos(t * 60)];
    const hit = a >= 0 && a < 0.6 ? Math.pow(1 - a / 0.6, 2) : 0; if (hit > 0) v.shake = [0.03 * hit * Math.sin(t * 90), 0.02 * hit * Math.cos(t * 75)];
    smoke.at((p - 0.08) * 3.4); bombs.at(a); ash.at(a);
    const heat = K.seg(p, 0.22, 0.32) * (1 - 0.6 * K.seg(p, 0.8, 1)); lavaM.emissiveIntensity = 1 + 2.5 * heat; glow.material.opacity = 0.25 + 0.75 * heat; lamp.intensity = 3 * heat;
    flows.forEach((f, i) => { const k = E.out(K.seg(p, 0.34 + i * 0.04, 0.8 + i * 0.04)) * (1 - K.seg(p, 0.94, 1)); f.visible = k > 0.01; f.geometry.setDrawRange(0, Math.floor((f.total * k) / 48) * 48); f.material.emissiveIntensity = 2 * (1 - 0.5 * K.seg(p, 0.8, 1)); });
  } };
} });

// 85 ─ Sun: it dips behind the hill, rises with an overshoot, its rays shoot out and turn, warm light floods the scene
def('sun', { name: 'Sun', group: 'section', dur: 3, emotion: 'rises, rays turn', fit: [0.48, 0.36, 0.06], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const coreM = M.gloss(0xffc21a, { roughness: 0.2, emissive: new T.Color(0xffa000), emissiveIntensity: 0.6, clearcoat: 1 });
  const rays = K.grp('rays', []);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2, L = i % 2 ? 0.07 : 0.11; const m = K.mesh(new T.ConeGeometry(0.028, L, 16).translate(0, L / 2, 0), M.gloss(0xffb000, { roughness: 0.25, emissive: new T.Color(0xff9000), emissiveIntensity: 0.5 }), 'ray', [0.19 * Math.cos(a), 0.19 * Math.sin(a), 0], [0, 0, a - PI / 2]); rays.add(m); }
  const sun = K.grp('sun', [K.mesh(new T.SphereGeometry(0.15, 48, 32), coreM, 'sun-core'), rays], [0, 0.5, -0.12]);
  const hill = K.mesh(new T.SphereGeometry(0.5, 64, 24, 0, PI * 2, 0, PI / 2), M.gloss(0x5fbf6a, { roughness: 0.35 }), 'hill', [0, 0, 0.08], null, [1, 0.32, 0.45]);
  const glow = K.glow(0xffc84a, 1.3, 0), lamp = K.light(0xffc060, 0, 2, [0, 0.6, 0.4]);
  const tw = K.star(0xffffff, 0.3, 0);
  const root = K.grp('sun-root', [sun, hill, glow, lamp, tw]);
  return { root, update(t, p) {
    const dip = E.in(K.seg(p, 0, 0.12)), rise = E.back(K.seg(p, 0.14, 0.5), 1.4);
    sun.position.y = p < 0.13 ? 0.5 - 0.48 * dip : 0.02 + 0.48 * rise;
    const ext = E.back(K.seg(p, 0.4, 0.6), 2);
    rays.scale.setScalar(Math.max(0.001, p < 0.13 ? 1 - dip : Math.min(1.2, 0.3 + 0.7 * ext)));
    rays.rotation.z = -0.3 * t - PI * E.io(K.seg(p, 0.4, 0.9));
    const light = Math.min(1, Math.max(0, (sun.position.y - 0.05) / 0.45));
    coreM.emissiveIntensity = 0.4 + 0.6 * light; glow.position.set(0, sun.position.y, -0.16); glow.material.opacity = 0.75 * light; lamp.intensity = 2.4 * light;
    tw.position.set(0.12, sun.position.y + 0.12, 0); tw.material.opacity = K.bump(p, 0.55, 0.75); tw.material.rotation = t;
  } };
} });

})();
