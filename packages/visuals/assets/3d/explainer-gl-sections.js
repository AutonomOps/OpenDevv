/* explainer-gl-sections.js: the 15 section starters for explainer-gl.js (window.X3G).
 * Each object: rest pose at p = 0, its emotion over p 0..1 (dur seconds in the gallery), idle life from t. */
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;

// 1 ─ Light bulb: the idea switches on (flicker, catch, glow, light motes)
def('bulb', { name: 'Light bulb', group: 'section', dur: 2.6, emotion: 'switches on', fit: [0.6, 0.53, 0.12], build(K) {
  const { T, M, C } = K;
  const glass = M.glass(0xfff6ea, { emissive: new T.Color(0xffc36b), emissiveIntensity: 0 });
  const bulb = K.mesh(K.lathe([0.13, 0.36, 0.145, 0.42, 0.2, 0.5, 0.275, 0.6, 0.31, 0.7, 0.305, 0.8, 0.26, 0.9, 0.16, 0.975, 0.0, 1.0], 72, 48), glass, 'glass');
  const brass = M.metal(C.brass, 0.22);
  const base = K.grp('base', [K.mesh(new T.CylinderGeometry(0.125, 0.118, 0.22, 48), brass, 'screw', [0, 0.25, 0])]);
  for (let i = 0; i < 4; i++) base.add(K.mesh(new T.TorusGeometry(0.124, 0.013, 12, 48), brass, 'thread', [0, 0.165 + i * 0.045, 0], [PI / 2 + 0.07, 0, 0]));
  base.add(K.mesh(new T.CylinderGeometry(0.09, 0.075, 0.05, 40), M.gloss(0x141414), 'insulator', [0, 0.118, 0]));
  base.add(K.mesh(new T.SphereGeometry(0.045, 24, 12, 0, PI * 2, PI / 2, PI / 2), brass, 'contact', [0, 0.095, 0]));
  base.add(K.mesh(K.lathe([0.118, 0.355, 0.142, 0.365, 0.142, 0.38, 0.126, 0.392], 48), brass, 'collar'));
  const stem = K.mesh(new T.CylinderGeometry(0.025, 0.055, 0.2, 24), M.glass(0xffffff, { opacity: 0.3 }), 'stem', [0, 0.46, 0]);
  const wireM = M.metal(0x3a3a3a, 0.4);
  const w1 = K.mesh(K.tube([[-0.02, 0.5, 0], [-0.06, 0.6, 0], [-0.095, 0.665, 0]], 0.004, 16, 6), wireM, 'wire');
  const w2 = K.mesh(K.tube([[0.02, 0.5, 0], [0.06, 0.6, 0], [0.095, 0.665, 0]], 0.004, 16, 6), wireM, 'wire');
  const pts = []; for (let i = 0; i <= 200; i++) { const s = i / 200, a = PI * (1 - s), c = s * PI * 2 * 14; pts.push([0.095 * Math.cos(a), 0.665 + 0.06 * Math.sin(a) + 0.011 * Math.cos(c), 0.011 * Math.sin(c)]); }
  const filM = M.emit(0xff9a2e, 0.05, 0x2a1a10);
  const fil = K.mesh(K.tube(pts, 0.0035, 500, 6), filM, 'filament');
  const inner = K.glow(0xffb347, 0.8, 0), halo = K.glow(0xff9a3c, 2.2, 0); inner.position.set(0, 0.69, 0); halo.position.set(0, 0.68, 0);
  const lamp = K.light(0xffb25a, 0, 3, [0, 0.7, 0.05]);
  const ring = K.ring(0xffc46b, { flat: false, at: [0, 0.68, 0], r0: 0.3, r1: 1.1, inner: 0.94, op: 0.6 });
  const motes = K.sparks({ n: 26, seed: 3, c: [0xffd27a, 0xffb347], size: 0.03, v: 0.35, spread: 2, g: 0.25, life: 1.6, delay: 0.8, at: [0, 0.68, 0], k: 1.2 });
  const body = K.grp('bulb', [base, bulb, stem, w1, w2, fil]);
  const root = K.grp('lightbulb', [body, inner, halo, lamp, ring, motes]);
  const lit = (p) => { if (p < 0.15) return 0; if (p < 0.34) { let v = 0; [[0.16, 0.6], [0.19, 0], [0.22, 0.85], [0.25, 0.1], [0.28, 0.7], [0.3, 0.35]].forEach(([a, l]) => { if (p >= a) v = l; }); return v; } return Math.min(1, 0.7 + (p - 0.34) * 6); };
  return { root, update(t, p, v) {
    const L = lit(p) * (p > 0.4 ? 1 + 0.03 * Math.sin(t * 9) : 1);
    K.sq(body, 1 - 0.06 * K.bump(p, 0, 0.16) + 0.07 * K.wob(p, 0.3, 0.8, 2.5));
    body.position.y = -0.025 * K.bump(p, 0, 0.16);
    filM.emissiveIntensity = 0.05 + L * 9; glass.emissiveIntensity = L * 0.28;
    inner.material.opacity = L * 0.95; inner.scale.setScalar(0.8 * (1 + 0.05 * Math.sin(t * 7)));
    halo.material.opacity = L * 0.4; halo.scale.setScalar(2.3 * (1 + 0.04 * Math.sin(t * 3)));
    lamp.intensity = L * 2.4; v.key.intensity = 1.7 - 0.5 * L;
    ring.at(K.seg(p, 0.32, 0.72)); motes.at((p - 0.4) * 2.6);
  } };
} });

// 2 ─ Scroll: the ribbon pops, the scroll unrolls both ways, a glint runs down the page
def('scroll', { name: 'Scroll', group: 'section', dur: 2.6, emotion: 'unrolls', fit: [0.62, 0.52, 0.1], sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const H = 0.8, W = 0.64;
  const tex = K.canvasTex(512, 640, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#e2c893'); gr.addColorStop(0.14, '#f4e4bf'); gr.addColorStop(0.86, '#f4e4bf'); gr.addColorStop(1, '#dfc48d'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = K.rng(4); for (let i = 0; i < 1400; i++) { g.fillStyle = 'rgba(120,80,30,' + (r() * 0.07).toFixed(3) + ')'; g.fillRect(r() * w, r() * h, 2, 2); }
    g.lineCap = 'round'; g.strokeStyle = '#5b3a1c'; g.lineWidth = 16; g.beginPath(); g.moveTo(150, 110); g.lineTo(362, 110); g.stroke();
    g.strokeStyle = '#7a5530'; g.lineWidth = 8;
    [[190, 0.8], [245, 0.62], [300, 0.72], [355, 0.5], [410, 0.68], [465, 0.44]].forEach(([y, k]) => { g.beginPath(); g.moveTo(84, y); for (let x = 84; x < 84 + 344 * k; x += 12) g.lineTo(x, y + Math.sin(x * 0.09) * 2.2); g.stroke(); });
    g.fillStyle = '#a3241b'; g.beginPath(); g.arc(w / 2, 560, 40, 0, PI * 2); g.fill(); g.fillStyle = '#d0463a'; g.beginPath(); g.arc(w / 2 - 7, 553, 25, 0, PI * 2); g.fill();
  });
  const paperM = new T.MeshPhysicalMaterial({ name: 'parchment', map: tex, roughness: 0.8, sheen: 0.6, sheenColor: new T.Color(0xfff1d0), side: T.DoubleSide });
  const paper = K.mesh(new T.PlaneGeometry(W, 1, 1, 1), paperM, 'page', [0, 0.5, 0]);
  const wood = M.gloss(0x6e3c1f, { roughness: 0.32, clearcoat: 0.8 }), gold = M.metal(C.gold, 0.16), rollM = M.matte(0xead39f, 0.75);
  const knob = () => K.lathe([0, 0, 0.05, 0.0, 0.06, 0.028, 0.034, 0.05, 0.052, 0.076, 0.03, 0.1, 0.0, 0.118], 40, 26);
  const roller = (name) => {
    const g = K.grp(name);
    const spin = K.grp(name + '-spin', [K.mesh(new T.CylinderGeometry(0.04, 0.04, 0.76, 32), wood, 'rod', null, [0, 0, PI / 2])]);
    g.add(spin, K.mesh(knob(), gold, 'finial', [0.38, 0, 0], [0, 0, -PI / 2]), K.mesh(knob(), gold, 'finial', [-0.38, 0, 0], [0, 0, PI / 2]));
    const roll = K.mesh(new T.CylinderGeometry(1, 1, 0.66, 40), rollM, 'paper-roll', null, [0, 0, PI / 2]); g.add(roll);
    g.spin = spin; g.roll = roll; return g;
  };
  const top = roller('top-roller'), bot = roller('bottom-roller');
  const ribbon = K.mesh(new T.TorusGeometry(0.12, 0.017, 16, 64), M.gloss(C.red), 'ribbon', [0, 0.5, 0], [0, PI / 2, 0], [1, 1.25, 1]);
  const pop = K.sparks({ n: 22, seed: 9, c: [0xffd27a, 0xffffff], size: 0.035, v: 1, spread: 1.3, g: -1.2, life: 0.7, at: [0, 0.5, 0.05] });
  const glint = K.sweep(0xfff4dd, 0.42), tw1 = K.star(0xffe9b0, 0.22, 0), tw2 = K.star(0xffe9b0, 0.18, 0);
  const root = K.grp('scroll', [paper, top, bot, ribbon, pop, glint, tw1, tw2]);
  return { root, update(t, p) {
    const k = E.back(K.seg(p, 0.16, 0.62), 1.1), h = K.lerp(0.015, H, k);
    paper.scale.set(1, Math.max(0.001, h), 1); tex.repeat.set(1, h / H); tex.offset.set(0, (1 - h / H) / 2);
    const yT = 0.5 + h / 2 + 0.035, yB = 0.5 - h / 2 - 0.035, a = (h / 2) / 0.04;
    top.position.y = yT; bot.position.y = yB; top.spin.rotation.x = a; bot.spin.rotation.x = -a;
    const rr = 0.044 + 0.028 * (1 - k); top.roll.scale.set(rr, 1, rr); bot.roll.scale.set(rr, 1, rr);
    const rp = K.seg(p, 0, 0.18); ribbon.visible = rp < 1; ribbon.scale.set(1 + 0.25 * K.bump(rp, 0, 0.5), (1.25 + 0.3 * K.bump(rp, 0, 0.5)) * (1 - E.in(K.seg(rp, 0.5, 1))), 1); ribbon.position.y = 0.5 + 0.25 * E.in(K.seg(rp, 0.5, 1));
    pop.at((p - 0.1) * 2.6);
    glint.at(K.seg(p, 0.66, 0.95), [-0.3, yT - 0.05, 0.03], [0.3, yB + 0.08, 0.03]);
    tw1.position.set(0.38, yT, 0.06); tw2.position.set(-0.38, yB, 0.06);
    tw1.material.opacity = K.bump(p, 0.6, 0.8); tw2.material.opacity = K.bump(p, 0.68, 0.9); tw1.material.rotation = t; tw2.material.rotation = -t;
  } };
} });

// 3 ─ Magnifier: sweeps left and right, finds it, zooms toward you with a glint and a target pulse
def('magnifier', { name: 'Magnifier', group: 'section', dur: 2.6, emotion: 'searches, finds', fit: [0.62, 0.48, 0.1], sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const lens = K.grp('lens');
  lens.add(K.mesh(new T.TorusGeometry(0.25, 0.034, 28, 96), M.gloss(C.ink, { roughness: 0.22 }), 'rim'));
  lens.add(K.mesh(new T.TorusGeometry(0.222, 0.009, 12, 96), M.metal(C.gold, 0.16), 'bezel'));
  lens.add(K.mesh(new T.SphereGeometry(0.222, 48, 24), M.glass(0xdff1ff, { opacity: 0.16, envMapIntensity: 3.2 }), 'glass', null, null, [1, 1, 0.16]));
  const th = -0.85;
  const handle = K.grp('handle', [
    K.mesh(new T.CylinderGeometry(0.03, 0.035, 0.1, 32), M.metal(C.gold, 0.18), 'ferrule', [0, -0.05, 0]),
    K.mesh(K.lathe([0.0, -0.44, 0.04, -0.432, 0.047, -0.38, 0.045, -0.22, 0.038, -0.11, 0.0, -0.1], 40, 30), M.gloss(C.red), 'grip'),
    K.mesh(new T.SphereGeometry(0.03, 24, 12), M.metal(C.gold, 0.2), 'cap', [0, -0.44, 0])]);
  handle.position.set(0.272 * Math.cos(th), 0.272 * Math.sin(th), 0); handle.rotation.z = th + PI / 2;
  const dot = K.mesh(new T.SphereGeometry(0.035, 24, 16), M.emit(C.yellow, 2.5, 0x332200), 'found');
  const dotGlow = K.glow(0xffc84a, 0.5, 0);
  const mag = K.grp('magnifier', [lens, handle, dot, dotGlow]);
  const ring = K.ring(0xffd36b, { flat: false, r0: 0.25, r1: 0.75, inner: 0.9, op: 0.8 });
  const glint = K.sweep(0xffffff, 0.4), sp = K.sparks({ n: 18, seed: 4, c: [0xffe08a, 0xffffff], size: 0.03, v: 0.8, spread: 2, g: 0, life: 0.6 });
  const root = K.grp('magnifier-root', [mag, ring, glint, sp]);
  return { root, update(t, p) {
    const s = K.seg(p, 0.08, 0.56), ph = s * PI * 2;
    const x = -0.06 + 0.17 * Math.sin(ph) * E.sm(K.seg(s, 0, 0.15)) * (1 - E.sm(K.seg(s, 0.85, 1)));
    const zoom = E.back(K.seg(p, 0.58, 0.74), 2.2) - 0.12 * E.sm(K.seg(p, 0.82, 1));
    mag.position.set(x, 0.6 + 0.03 * Math.sin(ph * 2) + 0.04 * zoom, -0.05 * K.bump(p, 0, 0.1) + 0.14 * zoom);
    mag.rotation.z = -0.25 * Math.cos(ph) * K.bump(s, 0, 1) * 0.6; mag.scale.setScalar(1 + 0.2 * zoom);
    const f = E.out(K.seg(p, 0.6, 0.7)); dot.scale.setScalar(Math.max(0.001, f * (1 + 0.08 * Math.sin(t * 6)))); dotGlow.material.opacity = f * 0.9;
    const c = mag.position; ring.position.set(c.x, c.y, c.z - 0.02); ring.at(K.seg(p, 0.6, 0.95));
    glint.at(K.seg(p, 0.64, 0.86), [c.x - 0.2, c.y + 0.2, c.z + 0.06], [c.x + 0.2, c.y - 0.2, c.z + 0.06]);
    sp.position.set(c.x, c.y, c.z + 0.05); sp.at((p - 0.6) * 2.6);
  } };
} });

// 4 ─ Hammer: two strikes drive a nail flush (wind-up, fast swing, sparks, shock ring, shake, rebound)
def('hammer', { name: 'Hammer', group: 'section', dur: 2.4, emotion: 'strikes twice', fit: [0.7, 0.45, 0.12], yaw: -0.38, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const steel = M.metal(0xc9ced6, 0.16), wood = M.gloss(0x9a5a32, { roughness: 0.34, clearcoat: 0.6 });
  const handle = K.mesh(K.lathe([0.0, 0, 0.036, 0.005, 0.041, 0.04, 0.039, 0.2, 0.032, 0.45, 0.029, 0.56, 0.033, 0.62, 0.0, 0.625], 40, 40), wood, 'handle', null, [0, 0, PI / 2]);
  const grip = K.mesh(K.lathe([0.0, 0.0, 0.047, 0.004, 0.05, 0.03, 0.047, 0.08, 0.05, 0.12, 0.047, 0.17, 0.05, 0.21, 0.044, 0.24, 0.0, 0.245], 40, 40), M.gloss(C.red, { roughness: 0.4 }), 'grip', null, [0, 0, PI / 2]);
  const claw = K.path('M -0.05 0.1 Q -0.07 0.24 0.07 0.31 L 0.085 0.28 Q -0.015 0.21 0.0 0.1 Z');
  const head = K.grp('head', [
    K.mesh(K.box(0.1, 0.24, 0.1, 0.016), steel, 'body', [0, 0.0, 0]),
    K.mesh(new T.CylinderGeometry(0.052, 0.056, 0.08, 40), steel, 'face', [0, -0.15, 0]),
    K.mesh(new T.TorusGeometry(0.05, 0.007, 10, 40), steel, 'face-edge', [0, -0.19, 0], [PI / 2, 0, 0]),
    K.mesh(K.ext(claw, 0.03, 0.006), steel, 'claw', [0.01, 0.2, 0.026]),
    K.mesh(K.ext(claw, 0.03, 0.006), steel, 'claw', [0.01, 0.2, -0.026])]);
  head.position.set(-0.66, 0, 0);
  const ham = K.grp('hammer', [handle, grip, head], [0.36, 0.42, 0]);
  const block = K.mesh(K.box(0.5, 0.14, 0.3, 0.02), M.metal(0x2c3038, 0.32), 'block', [-0.24, 0.07, 0]);
  const nail = K.grp('nail', [K.mesh(new T.CylinderGeometry(0.011, 0.011, 0.18, 16), steel, 'shank', [0, -0.09, 0]), K.mesh(new T.CylinderGeometry(0.032, 0.03, 0.014, 32), steel, 'nail-head', [0, -0.007, 0])]);
  const sp1 = K.sparks({ n: 34, seed: 2, c: [0xffb347, 0xffe08a, 0xff7a2a], size: 0.034, v: 1.7, spread: 1.1, life: 0.55 });
  const sp2 = K.sparks({ n: 48, seed: 8, c: [0xffb347, 0xffe08a, 0xffffff], size: 0.04, v: 2.1, spread: 1.2, life: 0.65 });
  const r1 = K.ring(0xffc46b, { r0: 0.05, r1: 0.45, op: 0.7 }), r2 = K.ring(0xffffff, { r0: 0.05, r1: 0.6, op: 0.8 });
  const dust = K.puff({ n: 6, seed: 3, c: 0x9b938a, size: 0.16, up: 0.18, w: 0.5, life: 0.9, op: 0.35 });
  const glint = K.sweep(0xffffff, 0.3), hot = K.glow(0xff9a3c, 0.45, 0);
  const root = K.grp('hammer-root', [ham, block, nail, sp1, sp2, r1, r2, dust, glint, hot]);
  return { root, update(t, p, v) {
    const D = 2.4, i1 = 0.28, i2 = 0.6, a1 = -0.076, a2 = -0.137;
    let a;
    if (p < 0.18) a = K.lerp(0.35, 0.95, E.out(K.seg(p, 0, 0.18)));
    else if (p < i1) a = K.lerp(0.95, a1, E.in(K.seg(p, 0.18, i1)));
    else if (p < 0.36) a = a1 + 0.16 * K.bump(p, i1, 0.36);
    else if (p < 0.52) a = K.lerp(a1, 1.0, E.out(K.seg(p, 0.36, 0.52)));
    else if (p < i2) a = K.lerp(1.0, a2, E.in(K.seg(p, 0.52, i2)));
    else a = K.lerp(a2, 0.35, E.back(K.seg(p, i2, 0.86), 1.4));
    ham.rotation.z = -a;
    const prot = p < i1 ? 0.1 : p < i2 ? 0.05 : 0.012; nail.position.set(-0.3, 0.14 + prot, 0);
    const n1 = [-0.3, 0.14 + 0.05, 0], n2 = [-0.3, 0.14 + 0.012, 0];
    sp1.position.set(n1[0], n1[1], 0); sp1.at((p - i1) * D); sp2.position.set(n2[0], n2[1], 0); sp2.at((p - i2) * D);
    r1.position.set(-0.3, 0.143, 0); r1.at(K.seg(p, i1, i1 + 0.22)); r2.position.set(-0.3, 0.143, 0); r2.at(K.seg(p, i2, i2 + 0.26));
    dust.position.set(-0.3, 0.14, 0); dust.at((p - i2) * D);
    const sh = 0.022 * Math.exp(-((p - i1) * D) * 14) * (p >= i1 ? 1 : 0) + 0.03 * Math.exp(-((p - i2) * D) * 12) * (p >= i2 ? 1 : 0);
    if (sh > 0.0005) v.shake = [sh * Math.sin(t * 90), sh * 0.6 * Math.cos(t * 77)];
    head.scale.set(1, 1 - 0.08 * (K.bump(p, i1, i1 + 0.05) + K.bump(p, i2, i2 + 0.05)), 1);
    hot.position.set(-0.3, 0.16, 0.02); hot.material.opacity = 0.9 * (Math.exp(-Math.max(0, (p - i1) * D) * 5) * (p >= i1 ? 1 : 0) + Math.exp(-Math.max(0, (p - i2) * D) * 4) * (p >= i2 ? 1 : 0));
    const hp = head.getWorldPosition(new T.Vector3()); glint.at(K.seg(p, 0.84, 1), [hp.x - 0.05, hp.y + 0.12, 0.08], [hp.x + 0.05, hp.y - 0.12, 0.08]);
  } };
} });

// 5 ─ Key: lines up, slides in, turns with a click, the door swings open and light pours out
def('key', { name: 'Key', group: 'section', dur: 3, emotion: 'unlocks the door', fit: [0.66, 0.5, 0.1], yaw: -0.55, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(C.gold, 0.15);
  const bitShape = K.path('M 0 0 L 0.09 0 L 0.09 -0.075 L 0.07 -0.075 L 0.07 -0.045 L 0.05 -0.045 L 0.05 -0.07 L 0.03 -0.07 L 0.03 -0.04 L 0 -0.04 Z');
  const bow = K.grp('bow', [K.mesh(new T.TorusGeometry(0.07, 0.019, 20, 64), gold, 'bow-ring'), K.mesh(new T.TorusGeometry(0.03, 0.01, 14, 40), gold, 'bow-inner'), K.mesh(new T.SphereGeometry(0.016, 16, 12), M.gloss(C.red), 'bow-gem')]);
  const keyTurn = K.grp('key-turn', [bow,
    K.mesh(new T.CylinderGeometry(0.016, 0.016, 0.3, 24), gold, 'shaft', [0.22, 0, 0], [0, 0, PI / 2]),
    K.mesh(new T.TorusGeometry(0.019, 0.007, 10, 28), gold, 'collar', [0.1, 0, 0], [0, PI / 2, 0]),
    K.mesh(new T.TorusGeometry(0.019, 0.007, 10, 28), gold, 'collar', [0.12, 0, 0], [0, PI / 2, 0]),
    K.mesh(K.ext(bitShape, 0.022, 0.004), gold, 'bit', [0.32, -0.035, 0]),
    K.mesh(new T.SphereGeometry(0.017, 16, 12), gold, 'tip', [0.37, 0, 0])]);
  keyTurn.children.forEach((c) => { if (c.name === 'bow') c.position.set(0, 0, 0); });
  const keyAlign = K.grp('key-align', [keyTurn]);
  const keyMove = K.grp('key', [keyAlign]);
  const doorM = M.gloss(C.blue, { roughness: 0.32 }), trim = M.metal(C.gold, 0.2);
  const door = K.grp('door', [
    K.mesh(K.box(0.62, 0.84, 0.06, 0.02), doorM, 'door-panel', [0.31, 0, 0]),
    K.mesh(K.box(0.5, 0.3, 0.012, 0.008), M.gloss(0x2a5bb8, { roughness: 0.3 }), 'inset', [0.31, 0.18, 0.033]),
    K.mesh(K.box(0.5, 0.26, 0.012, 0.008), M.gloss(0x2a5bb8, { roughness: 0.3 }), 'inset', [0.31, -0.2, 0.033]),
    K.mesh(K.lathe([0.0, 0, 0.07, 0, 0.075, 0.008, 0.064, 0.02, 0.0, 0.022], 48), trim, 'escutcheon', [0.47, -0.05, 0.03], [PI / 2, 0, 0]),
    K.mesh(K.ext(K.path('M -0.012 0.018 Q -0.012 0.032 0 0.032 Q 0.012 0.032 0.012 0.018 L 0.007 -0.022 L -0.007 -0.022 Z'), 0.01, 0.002), M.basic(0x050302), 'keyhole', [0.47, -0.05, 0.054])]);
  door.add(keyMove);
  const hinge = K.grp('hinge', [door], [-0.31, 0.5, -0.05]);
  const frame = K.grp('frame', [K.mesh(K.box(0.05, 0.92, 0.1, 0.012), trim, 'jamb', [-0.335, 0.5, -0.06]), K.mesh(K.box(0.05, 0.92, 0.1, 0.012), trim, 'jamb', [0.335, 0.5, -0.06]), K.mesh(K.box(0.72, 0.05, 0.1, 0.012), trim, 'lintel', [0, 0.94, -0.06]), K.mesh(K.box(0.72, 0.04, 0.12, 0.01), trim, 'sill', [0, 0.06, -0.06])]);
  const beyond = K.grp('light-beyond', [K.glow(0xffc46b, 1.6, 0), K.glow(0xfff1c8, 0.8, 0)], [0, 0.5, -0.22]);
  const lamp = K.light(0xffb860, 0, 3, [0, 0.5, -0.15]);
  const click = K.sparks({ n: 30, seed: 6, c: [0xffe08a, 0xffffff], size: 0.032, v: 1.1, spread: 1.6, g: -0.6, life: 0.6 });
  const root = K.grp('key-root', [frame, hinge, beyond, lamp, click]);
  const hole = new T.Vector3(0.47, -0.05, 0.06);
  return { root, update(t, p) {
    const a0 = E.io(K.seg(p, 0, 0.16)), ins = E.out(K.seg(p, 0.16, 0.34)), turn = E.back(K.seg(p, 0.36, 0.54), 2), open = E.back(K.seg(p, 0.58, 0.86), 1.3);
    const pre = new T.Vector3(hole.x, hole.y, hole.z + 0.62), inside = new T.Vector3(hole.x, hole.y, hole.z + 0.26);
    const rest = new T.Vector3(0.36, 0.16, 0.46);
    const pos = rest.clone().lerp(pre, a0).lerp(inside, ins);
    pos.z -= 0.04 * K.bump(p, 0.1, 0.16);
    keyMove.position.copy(pos);
    keyAlign.rotation.set(K.lerp(0.1, 0, a0), K.lerp(0.35, PI / 2, a0), K.lerp(0.62, 0, a0));
    keyTurn.rotation.x = -PI / 2 * turn;
    keyMove.position.x += 0.004 * Math.sin(t * 60) * K.bump(p, 0.34, 0.4);
    hinge.rotation.y = -1.15 * open;
    const L = E.out(K.seg(p, 0.56, 0.8)); beyond.children[0].material.opacity = 0.9 * L * (1 + 0.05 * Math.sin(t * 5)); beyond.children[1].material.opacity = L;
    lamp.intensity = 3 * L; click.position.copy(door.localToWorld(hole.clone())); click.at((p - 0.54) * 3);
  } };
} });

// 6 ─ Gears: a nudge back, then three meshed gears spin up with the right ratios and settle
def('gears', { name: 'Gears', group: 'section', dur: 2.8, emotion: 'mesh and turn', fit: [0.6, 0.47, 0.08], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const m = 0.03, Ns = [16, 10, 8], rs = Ns.map((n) => (m * n) / 2);
  const c1 = [-0.19, 0.42], th12 = 0.45, th23 = -1.0;
  const c2 = [c1[0] + (rs[0] + rs[1]) * Math.cos(th12), c1[1] + (rs[0] + rs[1]) * Math.sin(th12)];
  const c3 = [c2[0] + (rs[1] + rs[2]) * Math.cos(th23), c2[1] + (rs[1] + rs[2]) * Math.sin(th23)];
  const mats = [M.gloss(C.red, { roughness: 0.28 }), M.metal(C.gold, 0.18), M.gloss(C.blue, { roughness: 0.28 })];
  const chrome = M.metal(0x6b717b, 0.28);
  const gears = Ns.map((n, i) => {
    const g = K.grp('gear-' + n, [K.mesh(K.ext(K.gearShape(n, rs[i], 0.07, rs[i] * 0.22, i === 0 ? 5 : i === 1 ? 4 : 0), 0.08, 0.012, 3, 6), mats[i], 'gear'),
      K.mesh(new T.CylinderGeometry(rs[i] * 0.2, rs[i] * 0.2, 0.12, 32), chrome, 'axle', null, [PI / 2, 0, 0])]);
    const c = [c1, c2, c3][i]; g.position.set(c[0], c[1], i === 1 ? 0.01 : 0); return g;
  });
  const P = Ns.map((n) => (PI * 2) / n);
  const puffs = K.puff({ n: 7, seed: 12, c: 0xd8d2ca, size: 0.12, up: 0.35, w: 0.25, life: 1, op: 0.3 });
  const sp = K.sparks({ n: 20, seed: 13, c: [0xffd27a, 0xffffff], size: 0.026, v: 0.9, spread: 1.4, g: -1, life: 0.5, delay: 0.5 });
  const glint = K.sweep(0xffffff, 0.36);
  const root = K.grp('gears', [...gears, puffs, sp, glint]);
  return { root, update(t, p) {
    const f1 = -0.18 * K.bump(p, 0, 0.18) + PI * 2 * E.io(K.seg(p, 0.12, 0.92));
    const f2 = -(Ns[0] / Ns[1]) * (f1 - th12) + th12 + PI + P[1] / 2;
    const f3 = -(Ns[1] / Ns[2]) * (f2 - th23) + th23 + PI + P[2] / 2;
    gears[0].rotation.z = f1; gears[1].rotation.z = f2; gears[2].rotation.z = f3;
    const mesh12 = [c1[0] + rs[0] * Math.cos(th12), c1[1] + rs[0] * Math.sin(th12), 0.06];
    puffs.position.set(c2[0], c2[1] + rs[1], 0); puffs.at((p - 0.4) * 2.8);
    sp.position.set(mesh12[0], mesh12[1], mesh12[2]); sp.at((p - 0.42) * 2.8);
    glint.at(K.seg(p, 0.78, 1), [c1[0] - 0.2, c1[1] + 0.2, 0.08], [c1[0] + 0.2, c1[1] - 0.2, 0.08]);
  } };
} });

// 7 ─ Code brackets </>: squeeze, snap apart, three code lines type in behind a blinking cursor
def('code', { name: 'Code brackets', group: 'section', dur: 2.6, emotion: 'opens and types', fit: [0.62, 0.5, 0.06], yaw: -0.28, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const arm = (mat, ang, x, y) => K.mesh(K.box(0.27, 0.075, 0.09, 0.03), mat, 'stroke', [x, y, 0], [0, 0, ang]);
  const lt = K.grp('less-than', [arm(M.gloss(C.blue), 0.72, -0.075, 0.075), arm(M.gloss(C.blue), -0.72, -0.075, -0.075)]);
  const gt = K.grp('greater-than', [arm(M.gloss(C.red), -0.72, 0.075, 0.075), arm(M.gloss(C.red), 0.72, 0.075, -0.075)]);
  const sl = K.grp('slash', [K.mesh(K.box(0.42, 0.075, 0.09, 0.03), M.gloss(C.yellow), 'stroke', null, [0, 0, 1.2])]);
  [lt, gt, sl].forEach((g) => { g.position.y = 0.5; });
  const lineCols = [0x5aa2ff, 0xffc93a, 0xff6f5e], lens = [0.3, 0.2, 0.25];
  const lines = lens.map((w, i) => { const mt = M.emit(lineCols[i], 1.1, lineCols[i]); const m = K.mesh(K.box(1, 0.045, 0.03, 0.02), mt, 'code-line', [0, 0.6 - i * 0.1, 0]); m.w = w; return m; });
  const cursor = K.mesh(K.box(0.022, 0.09, 0.03, 0.008), M.emit(0xffffff, 3), 'cursor');
  const glow = K.glow(0x7fb2ff, 1.2, 0); glow.position.set(0, 0.5, -0.05);
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('code', [lt, gt, sl, ...lines, cursor, glow, glint]);
  return { root, update(t, p) {
    const sq = K.bump(p, 0, 0.12), open = E.back(K.seg(p, 0.12, 0.34), 1.8);
    lt.position.x = -0.26 + 0.04 * sq - 0.09 * open; gt.position.x = 0.26 - 0.04 * sq + 0.09 * open;
    const sh = E.in(K.seg(p, 0.12, 0.3)); sl.scale.setScalar(Math.max(0.001, 1 - sh)); sl.rotation.y = sh * PI;
    let cx = -0.16, cy = 0.6, typing = false;
    lines.forEach((ln, i) => {
      const k = E.out(K.seg(p, 0.32 + i * 0.16, 0.46 + i * 0.16)), w = Math.max(0.001, ln.w * k);
      ln.scale.set(w, k > 0 ? 1 : 0.001, 1); ln.position.x = -0.16 + w / 2; ln.visible = k > 0;
      if (k > 0) { cx = -0.16 + w + 0.025; cy = ln.position.y; typing = k < 1; }
    });
    cursor.position.set(cx, cy, 0.01); cursor.visible = p > 0.3 && (typing || Math.sin(t * 9) > -0.2);
    glow.material.opacity = 0.35 * E.out(K.seg(p, 0.3, 0.6));
    glint.at(K.seg(p, 0.82, 1), [-0.45, 0.62, 0.08], [0.45, 0.4, 0.08]);
  } };
} });

// 8 ─ Trophy: crouch, leap and spin, land, confetti, a shine sweeps the cup, stars twinkle
def('trophy', { name: 'Trophy', group: 'section', dur: 2.8, emotion: 'wins', env: 1.6, fit: [0.68, 0.54, 0.12], sway: 0.3, build(K) {
  const { T, M, C, E } = K;
  const gold = M.metal(C.gold, 0.13);
  const cup = K.mesh(K.lathe([0.0, 0.42, 0.06, 0.43, 0.14, 0.48, 0.21, 0.58, 0.25, 0.7, 0.272, 0.82, 0.282, 0.9, 0.268, 0.908, 0.25, 0.89, 0.235, 0.8, 0.18, 0.68, 0.0, 0.6], 72), gold, 'cup');
  const stem = K.mesh(K.lathe([0.0, 0.18, 0.12, 0.18, 0.06, 0.24, 0.036, 0.29, 0.05, 0.34, 0.075, 0.385, 0.05, 0.425, 0.0, 0.43], 48, 30), gold, 'stem');
  const plinth = K.mesh(K.box(0.42, 0.13, 0.42, 0.025), M.gloss(0x161412, { roughness: 0.2 }), 'plinth', [0, 0.065, 0]);
  const band = K.mesh(K.box(0.2, 0.05, 0.01, 0.004), gold, 'plaque', [0, 0.065, 0.213]);
  const handles = [-1, 1].map((s) => K.mesh(new T.TorusGeometry(0.1, 0.022, 16, 48, PI * 1.1), gold, 'handle', [s * 0.255, 0.72, 0], [0, 0, s > 0 ? -PI / 2 - 0.15 : PI / 2 + 0.15], [1, 1.25, 1]));
  const starS = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.035 : 0.08, a = PI / 2 + (i * PI) / 5; const x = r * Math.cos(a), y = r * Math.sin(a); if (i) starS.lineTo(x, y); else starS.moveTo(x, y); } starS.closePath();
  const emblem = K.mesh(K.ext(starS, 0.03, 0.008), M.gloss(C.red), 'star', [0, 0.72, 0.255], [-0.1, 0, 0]);
  const body = K.grp('trophy', [cup, stem, plinth, band, ...handles, emblem]);
  const confetti = K.bits({ n: 40, seed: 21, geo: new T.BoxGeometry(1, 0.15, 0.6), mat: [M.gloss(C.red), M.gloss(C.blue), M.gloss(C.yellow), M.gloss(C.green)], v: 2.2, spread: 0.7, g: -3.2, size: 0.06, life: 1.6, spin: 10, at: [0, 0.95, 0] });
  const stars = [0, 1, 2, 3, 4].map((i) => { const s = K.star(0xfff1c0, 0.16, 0); s.position.set([-0.34, 0.33, -0.2, 0.38, 0.05][i], [0.92, 0.98, 1.08, 0.62, 1.12][i], 0.12); return s; });
  const glow = K.glow(0xffc46b, 1.6, 0); glow.position.set(0, 0.7, -0.15);
  const shine = K.sweep(0xffffff, 0.45);
  const root = K.grp('trophy-root', [body, confetti, ...stars, glow, shine]);
  return { root, update(t, p, v) {
    const crouch = K.bump(p, 0, 0.16), air = K.seg(p, 0.16, 0.46), land = K.bump(p, 0.46, 0.56);
    const y = 0.12 * Math.sin(PI * air);
    body.position.y = y; body.rotation.y = PI * 2 * E.io(air);
    K.sq(body, 1 - 0.1 * crouch + 0.1 * Math.sin(PI * K.seg(air, 0, 0.5)) * (air < 0.5 ? 1 : 0) - 0.1 * land + 0.05 * K.wob(p, 0.56, 0.8, 2));
    if (v.shadow) { const k = 1 - y * 1.6; v.shadow.scale.setScalar(k); v.shadow.material.opacity = 0.5 * k; }
    confetti.at((p - 0.4) * 2.8);
    stars.forEach((s, i) => { const k = K.seg(p, 0.5 + i * 0.07, 0.72 + i * 0.07); s.material.opacity = Math.sin(PI * k) + (p >= 0.95 ? 0.5 * Math.max(0, Math.sin(t * 3 + i * 1.7)) : 0); s.material.rotation = t * 0.8 + i; });
    glow.material.opacity = 0.7 * E.out(K.seg(p, 0.46, 0.7)) * (1 + 0.06 * Math.sin(t * 2.4));
    shine.at(K.seg(p, 0.58, 0.82), [-0.3, 0.92, 0.3], [0.3, 0.45, 0.3]);
  } };
} });

})();
