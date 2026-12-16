// explainer-gl-sections-7.js: section starters 56-65: medal, goldstar, heart, thumbsup, power, battery, lightswitch,
// dominoes, cradle, metronome.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = PI / 2 + (i * PI) / n, r = i % 2 ? ri : ro; if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(32).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const rod = (K, a, b, r, mat, name) => { const { T } = K; const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), L = d.length(); const g = new T.CylinderGeometry(r, r, L, 8); g.translate(0, L / 2, 0); const m = K.mesh(g, mat, name || 'rod'); m.position.copy(A); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); return m; };
const heartShape = (T, k = 1) => { const s = new T.Shape(), q = (a) => a * k; s.moveTo(0, q(-0.22)); s.bezierCurveTo(q(-0.05), q(-0.16), q(-0.26), q(-0.06), q(-0.26), q(0.06)); s.bezierCurveTo(q(-0.26), q(0.17), q(-0.16), q(0.24), q(-0.09), q(0.24)); s.bezierCurveTo(q(-0.03), q(0.24), 0, q(0.2), 0, q(0.15)); s.bezierCurveTo(0, q(0.2), q(0.03), q(0.24), q(0.09), q(0.24)); s.bezierCurveTo(q(0.16), q(0.24), q(0.26), q(0.17), q(0.26), q(0.06)); s.bezierCurveTo(q(0.26), q(-0.06), q(0.05), q(-0.16), 0, q(-0.22)); return s; };

// 56 ─ Medal: pulled aside, let go; it swings and twists on its ribbon, settles facing you, and a gleam crosses the gold
def('medal', { name: 'Medal', group: 'section', dur: 3, emotion: 'swings, glints', fit: [0.38, 0.64, 0.06], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(C.gold, 0.13), red = M.gloss(C.red, { roughness: 0.35 }), blue = M.gloss(0x1f4fa3, { roughness: 0.35 });
  const bar = K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.2, 16).rotateZ(PI / 2), M.metal(C.chrome, 0.15), 'hanger', [0, 0.92, 0]);
  const pivot = K.grp('swing', [], [0, 0.92, 0]);
  pivot.add(K.mesh(K.box(0.05, 0.3, 0.006, 0.003), red, 'ribbon', [-0.045, -0.14, 0.004], [0, 0, -0.3]), K.mesh(K.box(0.05, 0.3, 0.006, 0.003), blue, 'ribbon', [0.045, -0.14, -0.004], [0, 0, 0.3]));
  const disc = K.grp('medal', [K.mesh(new T.CylinderGeometry(0.11, 0.11, 0.018, 64).rotateX(PI / 2), gold, 'medal-disc'), K.mesh(new T.TorusGeometry(0.11, 0.008, 12, 64), gold, 'medal-rim'), K.mesh(K.ext(starShape(T, 0.06, 0.026), 0.012, 0.004, 2, 4), gold, 'medal-star', [0, 0, 0.012]), K.mesh(new T.TorusGeometry(0.018, 0.006, 10, 24), gold, 'medal-loop', [0, 0.118, 0])], [0, -0.39, 0]);
  pivot.add(disc);
  const glint = K.sweep(0xffffff, 0.3), sp = K.sparks({ n: 18, seed: 56, c: [0xffffff, 0xffe08a], size: 0.024, v: 0.5, spread: 2, g: -0.3, life: 0.7, at: [0, 0.53, 0.05] });
  const root = K.grp('medal-root', [bar, pivot, glint, sp]);
  return { root, update(t, p) {
    const pull = E.out(K.seg(p, 0, 0.12)), sw = K.seg(p, 0.12, 0.85);
    pivot.rotation.z = p < 0.12 ? 0.5 * pull : 0.5 * Math.cos(PI * 2 * 2.2 * sw) * Math.exp(-sw * 4);
    disc.rotation.y = p < 0.12 ? 0.4 * pull : 0.9 * Math.sin(PI * 2 * 1.6 * sw) * Math.exp(-sw * 3.5);
    glint.at(K.seg(p, 0.66, 0.84), [-0.1, 0.6, 0.04], [0.1, 0.46, 0.04]); sp.at((p - 0.7) * 2.8);
  } };
} });

// 57 ─ Gold star: whips away spinning, spins back in big with an overshoot, lands with a gleam, a ring and sparkles, then
// floats
def('goldstar', { name: 'Gold star', group: 'section', dur: 2.8, emotion: 'spins in, sparkles', fit: [0.44, 0.44, 0.06], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(0xf7c948, 0.24, { clearcoat: 1, clearcoatRoughness: 0.05 });
  const star = K.mesh(K.ext(starShape(T, 0.25, 0.115), 0.07, 0.045, 6, 12), gold, 'star');
  const holder = K.grp('star', [star], [0, 0.44, 0]);
  const halo = K.glow(0xffd56a, 0.9, 0); halo.position.set(0, 0.44, -0.08);
  const ring = K.ring(0xffd56a, { flat: false, r0: 0.18, r1: 0.5, op: 0.8, at: [0, 0.44, -0.02] });
  const sp = K.sparks({ n: 40, seed: 57, c: [0xffffff, 0xffe08a, 0xffc84a], size: 0.03, v: 1, spread: 2, g: -0.5, life: 0.8, at: [0, 0.44, 0.05] });
  const glint = K.sweep(0xffffff, 0.35);
  const root = K.grp('goldstar', [holder, halo, ring, sp, glint]);
  return { root, update(t, p) {
    const out = E.in(K.seg(p, 0.02, 0.14)), inn = E.back(K.seg(p, 0.16, 0.46), 1.7);
    const s = p < 0.15 ? 1 - 0.95 * out : 0.05 + 0.95 * inn;
    holder.scale.setScalar(Math.max(0.001, s)); holder.rotation.set(0.15 * Math.sin(t * 1.3), PI * 2 * out + PI * 4 * E.out(K.seg(p, 0.16, 0.46)) + 0.2 * Math.sin(t * 1.1), 0);
    holder.position.y = 0.44 + 0.015 * Math.sin(t * 2.2);
    halo.material.opacity = 0.35 + 0.5 * K.bump(p, 0.42, 0.66); ring.at(K.seg(p, 0.44, 0.7)); sp.at((p - 0.44) * 2.8);
    glint.at(K.seg(p, 0.5, 0.7), [-0.2, 0.6, 0.08], [0.2, 0.28, 0.08]);
  } };
} });

// 58 ─ Heart: lub-dub, lub-dub: each beat squeezes and swells it, the glow flares and a pink ring pulses out
def('heart', { name: 'Heart', group: 'section', dur: 2.8, emotion: 'beats, glows', fit: [0.44, 0.44, 0.06], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const hm = M.gloss(0xe8233a, { roughness: 0.14, emissive: new T.Color(0xff2a4a), emissiveIntensity: 0 });
  const heart = K.mesh(K.ext(heartShape(T), 0.12, 0.06, 8, 24), hm, 'heart');
  const holder = K.grp('heart', [heart], [0, 0.44, 0]);
  const glow = K.glow(0xff5a7a, 1, 0); glow.position.set(0, 0.44, -0.08);
  const rings = [0, 1].map(() => K.ring(0xff7a9a, { flat: false, r0: 0.2, r1: 0.55, op: 0.75, at: [0, 0.44, -0.03] }));
  const sp = K.sparks({ n: 20, seed: 58, c: [0xffffff, 0xffb3c6], size: 0.024, v: 0.6, spread: 2, g: 0.2, life: 0.9, at: [0, 0.44, 0.05] });
  const root = K.grp('heart-root', [holder, glow, ...rings, sp]);
  const B = [0.18, 0.28, 0.56, 0.66];
  return { root, update(t, p) {
    let beat = 0; B.forEach((b, i) => { beat = Math.max(beat, (i % 2 ? 0.7 : 1) * K.bump(p, b - 0.02, b + 0.07)); });
    const pre = K.bump(p, 0.1, 0.16) + K.bump(p, 0.48, 0.54);
    holder.scale.set(1 + 0.16 * beat - 0.05 * pre, 1 + 0.12 * beat - 0.07 * pre, 1 + 0.1 * beat);
    holder.rotation.y = 0.25 * Math.sin(t * 1.2); holder.position.y = 0.44 + 0.012 * Math.sin(t * 2);
    hm.emissiveIntensity = 0.7 * beat; glow.material.opacity = 0.25 + 0.65 * beat;
    rings[0].at(K.seg(p, 0.18, 0.44)); rings[1].at(K.seg(p, 0.56, 0.82)); sp.at((p - 0.58) * 2.6);
  } };
} });

// 59 ─ Thumbs up: the hand squashes down on its spring, then springs up with a stretch, wobbles proudly, sparkles at the
// thumb
def('thumbsup', { name: 'Thumbs up', group: 'section', dur: 2.8, emotion: 'springs up', fit: [0.52, 0.42, 0.08], yaw: -0.35, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const skin = M.gloss(0xffc93c, { roughness: 0.2 }), sleeve = M.gloss(0x2f6fe0, { roughness: 0.25 }), cuff = M.gloss(0xf4f2ee, { roughness: 0.25 }), steel = M.metal(C.chrome, 0.15);
  const hand = K.grp('hand', [K.mesh(K.box(0.2, 0.19, 0.16, 0.07), skin, 'fist', [0, 0.1, 0])]);
  for (let i = 0; i < 4; i++) hand.add(K.mesh(K.box(0.15, 0.05, 0.05, 0.024), skin, 'finger', [0.015, 0.03 + i * 0.045, 0.075]));
  hand.add(K.mesh(new T.CapsuleGeometry(0.042, 0.12, 8, 20), skin, 'thumb', [-0.035, 0.27, 0.0], [0, 0, 0.12]), K.mesh(new T.CylinderGeometry(0.085, 0.085, 0.03, 32), cuff, 'cuff', [0, -0.012, 0]), K.mesh(new T.CylinderGeometry(0.082, 0.078, 0.12, 32), sleeve, 'sleeve', [0, -0.085, 0]));
  const hp = []; for (let i = 0; i <= 90; i++) { const a = (i / 90) * PI * 2 * 5; hp.push([0.06 * Math.cos(a), (i / 90) * 0.16, 0.06 * Math.sin(a)]); }
  const spring = K.mesh(K.tube(hp, 0.008, 260, 8), steel, 'spring');
  const plate = K.mesh(new T.CylinderGeometry(0.1, 0.11, 0.02, 40), M.gloss(0x24262b, { roughness: 0.3 }), 'base', [0, 0.01, 0]);
  const top = K.grp('top', [hand]);
  const sp = K.sparks({ n: 24, seed: 59, c: [0xffe08a, 0xffffff, 0x7fd6ff], size: 0.026, v: 0.8, spread: 1.6, g: -0.5, life: 0.7, at: [-0.04, 0.68, 0.03] });
  const ring = K.ring(0xffffff, { r0: 0.08, r1: 0.3, op: 0.5, at: [0, 0.02, 0] });
  const root = K.grp('thumbsup', [plate, spring, top, sp, ring]);
  return { root, update(t, p) {
    const comp = E.out(K.seg(p, 0.02, 0.16)) * (1 - K.seg(p, 0.16, 0.2)), fly = K.seg(p, 0.18, 0.5), hop = 4 * fly * (1 - fly);
    const springH = 0.16 * (1 - 0.55 * comp) + 0.05 * hop;
    spring.scale.set(1, springH / 0.16, 1); spring.position.y = 0.02;
    const y = 0.02 + springH + 0.13 + 0.16 * hop;
    top.position.y = y; K.sq(top, 1 - 0.08 * comp + 0.07 * K.bump(p, 0.18, 0.3));
    top.rotation.z = -0.12 * comp + 0.18 * K.wob(p, 0.3, 0.9, 3); top.rotation.y = 0.3 * Math.sin(t * 1.2);
    sp.at((p - 0.32) * 2.6); ring.at(K.seg(p, 0.18, 0.4));
  } };
} });

// 60 ─ Power button: pressed in; the symbol lights, a ring of light runs round the bezel, a flash and a wave go out
def('power', { name: 'Power button', group: 'section', dur: 2.6, emotion: 'pressed, ring lights', fit: [0.42, 0.12, 0.5], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const base = K.mesh(K.lathe([0, 0, 0.24, 0, 0.25, 0.015, 0.24, 0.06, 0.2, 0.07, 0, 0.07], 72), M.metal(0xc8ced6, 0.26), 'bezel');
  const symM = M.emit(0x63e6ff, 0.15, 0x0d1d22), cap = K.grp('button', [K.mesh(new T.CylinderGeometry(0.16, 0.165, 0.06, 64), M.gloss(0x1b1d22, { roughness: 0.18 }), 'cap', [0, 0.03, 0])], [0, 0.07, 0]);
  const arc = new T.TorusGeometry(0.065, 0.011, 12, 48, PI * 2 - 1.1); arc.rotateZ(PI / 2 + 0.55); arc.rotateX(-PI / 2);
  cap.add(K.mesh(arc, symM, 'power-arc', [0, 0.062, 0]), K.mesh(K.box(0.022, 0.006, 0.08, 0.004), symM, 'power-line', [0, 0.063, -0.035]));
  const pts = []; for (let i = 0; i <= 96; i++) { const a = PI / 2 - (i / 96) * PI * 2; pts.push([0.184 * Math.cos(a), 0.082, -0.184 * Math.sin(a)]); }
  const ringG = K.tube(pts, 0.009, 192, 8), ringM = M.emit(0x63e6ff, 2.5, 0x63e6ff), led = K.mesh(ringG, ringM, 'led-ring');
  const flash = K.glow(0x9fefff, 0.9, 0); flash.position.set(0, 0.16, 0);
  const wave = K.ring(0x7fe3ff, { r0: 0.25, r1: 0.7, op: 0.7, at: [0, 0.01, 0] });
  const root = K.grp('power', [base, cap, led, flash, wave]);
  const total = ringG.index.count;
  return { root, update(t, p) {
    const press = K.bump(p, 0.06, 0.22); cap.position.y = 0.07 - 0.03 * press; cap.scale.set(1, 1 - 0.2 * press, 1);
    const on = K.seg(p, 0.14, 0.2); symM.emissiveIntensity = 0.15 + 2.6 * on * (0.85 + 0.15 * Math.sin(t * 4));
    const k = E.io(K.seg(p, 0.18, 0.55)); led.visible = k > 0.005; ringG.setDrawRange(0, Math.floor((total * k) / 48) * 48);
    ringM.emissiveIntensity = 2.5 + 1.5 * K.bump(p, 0.55, 0.7);
    flash.material.opacity = K.bump(p, 0.55, 0.72); wave.at(K.seg(p, 0.56, 0.86));
  } };
} });

// 61 ─ Battery: a bolt glows as it charges; the cells fill one by one, red, amber, green, green; full: it bounces and shines
def('battery', { name: 'Battery', group: 'section', dur: 3, emotion: 'charges bar by bar', fit: [0.44, 0.3, 0.1], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const shell = K.mesh(K.box(0.44, 0.22, 0.2, 0.06), M.glass(0xffffff, { opacity: 0.2 }), 'shell'); shell.renderOrder = 3;
  const frame = K.mesh(K.box(0.452, 0.04, 0.212, 0.018), M.gloss(0x24262b, { roughness: 0.3 }), 'band', [0, -0.09, 0]);
  const nub = K.mesh(K.box(0.04, 0.09, 0.1, 0.014), M.metal(0xc8ced6, 0.25), 'terminal', [0.235, 0, 0]);
  const CC = [0xff3b2f, 0xffb000, 0x2fd27a, 0x2fd27a];
  const cells = CC.map((c, i) => { const m = M.gloss(c, { roughness: 0.2, emissive: new T.Color(c), emissiveIntensity: 0.4 }); const g = K.grp('cell', [K.mesh(K.box(0.082, 0.15, 0.15, 0.02), m, 'cell', [0, 0.075, 0])], [-0.15 + i * 0.1, -0.075, 0]); g.m = m; return g; });
  const bolt = K.mesh(K.ext(K.path('M 0.035 0.09 L -0.05 -0.01 L 0.0 -0.01 L -0.03 -0.09 L 0.06 0.02 L 0.01 0.02 L 0.045 0.09 Z'), 0.02, 0.006, 2, 4), M.gloss(C.yellow, { emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), 'bolt', [0, 0.17, 0.02]);
  const glow = K.glow(0x7dffa8, 0.7, 0); glow.position.set(0, 0, -0.05);
  const sp = K.sparks({ n: 24, seed: 61, c: [0xffffff, 0x9ff2c6], size: 0.024, v: 0.7, spread: 2, g: -0.4, life: 0.7, at: [0, 0.05, 0.1] });
  const batt = K.grp('battery', [frame, ...cells, nub, shell], [0, 0.3, 0]);
  const root = K.grp('battery-root', [batt, bolt, glow, sp]);
  return { root, update(t, p) {
    cells.forEach((g, i) => { const k = E.back(K.seg(p, 0.14 + i * 0.13, 0.24 + i * 0.13), 1.6); g.visible = k > 0.01; g.scale.set(1, Math.max(0.001, k), 1); g.m.emissiveIntensity = 0.35 + 0.8 * K.bump(p, 0.2 + i * 0.13, 0.32 + i * 0.13); });
    const charging = K.seg(p, 0.04, 0.1) * (1 - K.seg(p, 0.66, 0.72));
    bolt.position.y = 0.48 + 0.015 * Math.sin(t * 4); bolt.scale.setScalar(Math.max(0.001, 0.7 + 0.3 * charging)); bolt.material.emissiveIntensity = 0.3 + 1.6 * charging * (0.6 + 0.4 * Math.sin(t * 6)); bolt.visible = charging > 0.02;
    const full = K.bump(p, 0.68, 0.84); batt.scale.setScalar(1 + 0.06 * full); batt.position.y = 0.3 + 0.03 * full; batt.rotation.z = 0.05 * K.wob(p, 0.7, 0.95, 2);
    glow.position.set(0, 0.3, -0.06); glow.material.opacity = 0.9 * full + 0.2 * K.seg(p, 0.68, 0.7); sp.at((p - 0.7) * 2.6);
  } };
} });

// 62 ─ Light switch: the toggle flips with a click, the hanging bulb flickers and then glows, warm light falls on the wall
// plate and the cord sways
def('lightswitch', { name: 'Light switch', group: 'section', dur: 3, emotion: 'flips, lamp glows', fit: [0.5, 0.44, 0.08], yaw: -0.3, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const plateM = M.gloss(0xf6f3ec, { roughness: 0.22 });
  const plate = K.mesh(K.box(0.2, 0.3, 0.022, 0.024), plateM, 'switch-plate', [-0.16, 0.42, 0]);
  const screws = [0.11, -0.11].map((dy) => K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.004, 16).rotateX(PI / 2), M.metal(0xb9c0c9, 0.3), 'screw', [-0.16, 0.42 + dy, 0.013]));
  const slot = K.mesh(K.box(0.05, 0.09, 0.006, 0.006), M.gloss(0xd9d4ca, { roughness: 0.3 }), 'toggle-slot', [-0.16, 0.42, 0.012]);
  const toggle = K.grp('toggle', [K.mesh(K.box(0.034, 0.075, 0.03, 0.012), plateM, 'toggle', [0, 0.03, 0.012])], [-0.16, 0.42, 0.012]);
  const cord = K.grp('cord', [K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.36, 8).translate(0, -0.18, 0), M.gloss(0x1b1b1f), 'cord'), K.mesh(new T.CylinderGeometry(0.026, 0.03, 0.05, 24), M.metal(C.gold, 0.2), 'socket', [0, -0.385, 0])], [0.18, 0.96, 0]);
  const fM = M.emit(0xffb54a, 0, 0x2a1a0a), filament = K.mesh(K.tube([[-0.018, 0, 0], [-0.009, 0.014, 0], [0, 0, 0], [0.009, 0.014, 0], [0.018, 0, 0]], 0.0025, 24, 6), fM, 'filament', [0, -0.47, 0]);
  const glass = K.mesh(K.lathe([0.014, -0.41, 0.03, -0.43, 0.065, -0.48, 0.07, -0.52, 0.055, -0.56, 0.02, -0.578, 0, -0.58], 48), M.glass(0xfff4dc, { opacity: 0.32 }), 'bulb-glass');
  cord.add(filament, glass);
  const glow = K.glow(0xffc46b, 0.8, 0), lamp = K.light(0xffb860, 0, 1.6);
  const click = K.ring(0xffffff, { flat: false, r0: 0.03, r1: 0.14, op: 0.7, at: [-0.16, 0.42, 0.03] });
  const root = K.grp('lightswitch', [plate, ...screws, slot, toggle, cord, glow, lamp, click]);
  const bp = new T.Vector3();
  return { root, update(t, p) {
    toggle.rotation.x = 0.45 - 0.9 * E.back(K.seg(p, 0.2, 0.28), 2) - 0.08 * K.bump(p, 0.12, 0.2);
    click.at(K.seg(p, 0.27, 0.42));
    const on = K.seg(p, 0.3, 0.32) * (1 - 0.7 * K.bump(p, 0.34, 0.38)) * (1 - 0.5 * K.bump(p, 0.4, 0.43));
    fM.emissiveIntensity = 3 * on; cord.rotation.z = 0.06 * K.wob(p, 0.3, 1, 3);
    bp.set(0, -0.5, 0); cord.localToWorld(bp); glow.position.copy(bp); glow.material.opacity = 0.9 * on; lamp.position.copy(bp); lamp.intensity = 2.6 * on;
  } };
} });

// 63 ─ Dominoes: the first one wobbles, then they topple one after another, clicking, until the last falls flat; then the
// line rewinds back up
def('dominoes', { name: 'Dominoes', group: 'section', dur: 3.2, emotion: 'topple in a line', fit: [0.46, 0.1, 0.32], yaw: -0.65, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const black = M.gloss(0x16171b, { roughness: 0.16 }), pip = M.gloss(0xf6f3ec, { roughness: 0.2 }), N = 7, D = 0.1, Ht = 0.16, Th = 0.026;
  const pipG = new T.SphereGeometry(0.008, 10, 8), dom = [];
  for (let i = 0; i < N; i++) {
    const inner = K.grp('domino', [K.mesh(K.box(Th, Ht, 0.08, 0.006), black, 'tile', [-Th / 2, Ht / 2, 0]), K.mesh(K.box(0.002, 0.003, 0.06, 0.001), pip, 'divider', [-Th - 0.0005, Ht / 2, 0])]);
    const n = (i * 3) % 6 + 1; for (let j = 0; j < n; j++) [-Th - 0.001, 0.001].forEach((px) => inner.add(K.mesh(pipG, pip, 'pip', [px, Ht * 0.68 + ((j % 3) - 1) * 0.02, (Math.floor(j / 3) - 0.5) * 0.03 * (n > 3 ? 1 : 0)], null, [0.4, 1, 1])));
    const g = K.grp('domino-' + i, [inner], [-0.33 + i * D, 0, 0.04 * Math.sin(i * 0.7)]); g.rotation.y = -0.12 * Math.cos(i * 0.7); dom.push(g);
  }
  const lean = Math.asin((D - Th) / Ht);
  const clicks = dom.map((g) => K.ring(0xffffff, { flat: false, r0: 0.01, r1: 0.07, op: 0.6, at: [g.position.x + D - Th, Ht * 0.9, g.position.z] }));
  const dust = K.puff({ n: 5, seed: 63, c: 0xcfc6b8, size: 0.1, up: 0.05, w: 0.4, life: 0.6, op: 0.4, at: [0.33 + Ht * 0.6, 0.01, 0] });
  const root = K.grp('dominoes', [...dom, ...clicks, dust]);
  const S0 = 0.12, step = 0.075, rew = 0.86;
  return { root, update(t, p) {
    const back = E.io(K.seg(p, rew, 0.98));
    dom.forEach((g, i) => { const k = E.in(K.seg(p, S0 + i * step, S0 + i * step + 0.09)); const target = i === N - 1 ? PI / 2 - 0.02 : lean; let a = target * k; if (i === 0) a += 0.12 * K.bump(p, 0.02, 0.1); g.rotation.z = -a * (1 - back); clicks[i].at(i < N - 1 ? K.seg(p, S0 + (i + 1) * step - 0.01, S0 + (i + 1) * step + 0.1) : -1); });
    dust.at((p - (S0 + (N - 1) * step + 0.09)) * 3);
  } };
} });

// 64 ─ Newton's cradle: the end ball is pulled out and dropped; the far ball flies out, back, click, back and forth, each
// swing a little smaller, a flash at every click
def('cradle', { name: "Newton's cradle", group: 'section', dur: 3.2, emotion: 'balls click', fit: [0.46, 0.32, 0.12], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const chrome = M.metal(C.chrome, 0.08), wood = M.gloss(0x2b2f36, { roughness: 0.22 }), str = M.gloss(0xdfe3e8, { roughness: 0.4 });
  const Y = 0.56, L = 0.32, R = 0.042, Z = 0.09;
  const base = K.mesh(K.box(0.5, 0.04, 0.26, 0.018), wood, 'base', [0, 0.02, 0]);
  const frame = [];
  [-Z, Z].forEach((z) => { frame.push(K.mesh(new T.CylinderGeometry(0.007, 0.007, 0.44, 12).rotateZ(PI / 2), chrome, 'rail', [0, Y, z])); [-0.22, 0.22].forEach((x) => frame.push(K.mesh(new T.CylinderGeometry(0.007, 0.007, Y - 0.04, 12), chrome, 'post', [x, (Y + 0.04) / 2, z]))); });
  const balls = [0, 1, 2, 3, 4].map((i) => { const g = K.grp('pendulum', [K.mesh(new T.SphereGeometry(R, 40, 28), chrome, 'ball', [0, -L, 0]), rod(K, [0, 0, -Z], [0, -L + R * 0.6, 0], 0.0018, str, 'string'), rod(K, [0, 0, Z], [0, -L + R * 0.6, 0], 0.0018, str, 'string')], [(i - 2) * 2 * R, Y, 0]); return g; });
  const flashes = [-1, 1].map((s) => { const g = K.glow(0xffffff, 0.14, 0); g.position.set(s * 3 * R, Y - L, 0.03); return g; });
  const root = K.grp('cradle', [base, ...frame, ...balls, ...flashes]);
  const T0 = 0.2, P = 0.12, A0 = 0.62;
  return { root, update(t, p) {
    let left = 0, right = 0, hitL = 0, hitR = 0;
    if (p < 0.12) left = -A0 * E.out(p / 0.12); else if (p < T0) left = -A0 * Math.cos((PI / 2) * ((p - 0.12) / (T0 - 0.12)));
    for (let k = 0; k < 6; k++) { const a = T0 + k * P, A = A0 * Math.pow(0.8, k + 1), s = Math.sin(PI * K.seg(p, a, a + P)); if (p >= a && p < a + P) { if (k % 2 === 0) right = A * s; else left = -A * s; } if (k % 2 === 0) hitL = Math.max(hitL, K.bump(p, a - 0.012, a + 0.02)); else hitR = Math.max(hitR, K.bump(p, a - 0.012, a + 0.02)); }
    balls[0].rotation.z = left; balls[4].rotation.z = right;
    [1, 2, 3].forEach((i) => { balls[i].rotation.z = 0.004 * (hitL - hitR) * Math.sin(t * 60); });
    flashes[0].material.opacity = 0.9 * hitL; flashes[1].material.opacity = 0.9 * hitR;
  } };
} });

// 65 ─ Metronome: the arm is nudged and starts to swing, faster and wider; every tick flashes at the end of the swing and
// jolts the case
def('metronome', { name: 'Metronome', group: 'section', dur: 3.2, emotion: 'swings and ticks', fit: [0.46, 0.34, 0.08], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x6b3a1e, { roughness: 0.32, clearcoat: 0.8 }), cream = M.gloss(0xf3ead8, { roughness: 0.35 }), chrome = M.metal(C.chrome, 0.12), gold = M.metal(C.gold, 0.15);
  const body = K.mesh(extKeep(K, K.path('M -0.17 0 L 0.17 0 L 0.075 0.58 L -0.075 0.58 Z'), 0.18, 0.012, 3, 4), wood, 'case');
  const face = K.canvasTex(256, 512, (g, w, h) => { g.fillStyle = '#f3ead8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3b2a1e'; g.fillStyle = '#3b2a1e'; g.font = '600 22px ' + K.FONT; g.textAlign = 'center'; for (let i = 0; i < 9; i++) { const y = 60 + i * 46; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2 - 34, y); g.lineTo(w / 2 + 34, y); g.stroke(); g.fillText(String(40 + i * 20), w / 2 + 70, y + 8); } });
  const front = K.mesh(new T.PlaneGeometry(0.1, 0.44), new T.MeshStandardMaterial({ name: 'scale', map: face, roughness: 0.4 }), 'scale', [0, 0.32, 0.0915]);
  const arm = K.grp('arm', [K.mesh(K.box(0.012, 0.46, 0.008, 0.003), chrome, 'pendulum', [0, 0.23, 0]), K.mesh(K.box(0.05, 0.04, 0.02, 0.008), gold, 'weight', [0, 0.32, 0])], [0, 0.07, 0.1]);
  const keyk = K.mesh(new T.TorusGeometry(0.025, 0.008, 10, 24), chrome, 'winding-key', [0.125, 0.15, 0], [0, PI / 2, 0]);
  const ticks = [-1, 1].map(() => K.ring(0xffd27a, { flat: false, r0: 0.01, r1: 0.08, op: 0.8 }));
  const root = K.grp('metronome', [body, front, arm, keyk, ...ticks]);
  const tip = new T.Vector3(), f = 2.4;
  return { root, update(t, p, v) {
    const amp = 0.38 * E.out(K.seg(p, 0.06, 0.3)) * (1 - E.io(K.seg(p, 0.86, 1))), u = K.seg(p, 0.06, 1) * 3.2;
    const a = amp * Math.sin(2 * PI * f * u * 0.5);
    arm.rotation.z = a - 0.06 * K.bump(p, 0, 0.06);
    const ph = (f * u) % 1, near = Math.min(Math.abs(ph - 0.25), Math.abs(ph - 0.75)), tick = amp > 0.15 ? Math.max(0, 1 - near * 14) : 0, side = ph < 0.5 ? 0 : 1;
    tip.set(0, 0.45, 0); arm.localToWorld(tip);
    ticks.forEach((r, i) => { r.position.copy(tip); r.at(i === side && tick > 0 ? 1 - tick : -1); });
    body.rotation.z = 0.004 * tick * (side ? 1 : -1);
    if (tick > 0.6) v.shake = [0.002 * (side ? 1 : -1), 0];
  } };
} });

})();
