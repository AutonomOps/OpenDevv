// explainer-gl-sections-6.js: section starters 46-55: monitor, terminal, keyboard, server, cloud, satellite, radar,
// trafficlight, raceflag, podium.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = PI / 2 + (i * PI) / n, r = i % 2 ? ri : ro; if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };

// 46 ─ Monitor: the power light comes on, a bright line opens into the picture, code scrolls up, a glare slides across
def('monitor', { name: 'Monitor', group: 'section', dur: 3.2, emotion: 'powers on, code scrolls', fit: [0.5, 0.36, 0.08], yaw: -0.3, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const shell = M.gloss(0x1b1d22, { roughness: 0.25 }), alu = M.metal(0xc8ced6, 0.3);
  const W = 0.62, H = 0.38, Y = 0.42;
  const bezel = K.mesh(K.box(W, H, 0.03, 0.02), shell, 'bezel', [0, Y, 0]);
  const back = K.mesh(K.box(W * 0.6, H * 0.6, 0.05, 0.03), shell, 'back', [0, Y, -0.03]);
  const neck = K.mesh(K.box(0.06, 0.24, 0.025, 0.01), alu, 'neck', [0, 0.17, -0.05], [-0.1, 0, 0]);
  const base = K.mesh(K.box(0.26, 0.016, 0.16, 0.008), alu, 'base', [0, 0.008, -0.03]);
  const code = K.canvasTex(512, 1024, (g, w, h) => { g.fillStyle = '#0f1420'; g.fillRect(0, 0, w, h); const r = K.rng(46), cols = ['#ff7a9a', '#7fc3ff', '#ffd27a', '#9be3b0', '#c9a8ff', '#e8e8e8']; for (let y = 24; y < h; y += 30) { let x = 28 + Math.floor(r() * 4) * 26; const n = 1 + Math.floor(r() * 4); for (let k = 0; k < n; k++) { const wd = 30 + r() * 110; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, wd, 12); x += wd + 14; if (x > w - 60) break; } } });
  code.wrapT = T.RepeatWrapping; code.repeat.set(1, 0.36);
  const scrM = new T.MeshBasicMaterial({ name: 'screen', map: code, color: 0x000000 });
  const screen = K.mesh(new T.PlaneGeometry(W - 0.04, H - 0.04), scrM, 'screen', [0, Y, 0.0156]);
  const lineM = new T.MeshBasicMaterial({ name: 'power-line', color: 0xffffff, transparent: true, opacity: 0 });
  const line = K.mesh(new T.PlaneGeometry(W - 0.04, H - 0.04), lineM, 'power-line', [0, Y, 0.0158]);
  const glass = K.mesh(new T.PlaneGeometry(W - 0.04, H - 0.04), M.gloss(0x000000, { roughness: 0.04, transparent: true, opacity: 0.22 }), 'screen-glass', [0, Y, 0.0162]);
  const cursor = K.mesh(new T.PlaneGeometry(0.012, 0.02), new T.MeshBasicMaterial({ name: 'cursor', color: 0x7fd6ff, transparent: true, opacity: 0 }), 'cursor', [-0.2, Y - 0.1, 0.016]);
  const ledM = M.emit(0x3ddc84, 0, 0x0c1a10), led = K.mesh(new T.SphereGeometry(0.006, 12, 8), ledM, 'power-led', [0.27, Y - H / 2 + 0.01, 0.016]);
  const glare = K.sweep(0xffffff, 0.3), lamp = K.light(0x8fbfff, 0, 1.4, [0, Y, 0.25]);
  const root = K.grp('monitor', [base, neck, back, bezel, screen, line, cursor, glass, led, glare, lamp]);
  return { root, update(t, p) {
    ledM.emissiveIntensity = 2.4 * K.seg(p, 0.05, 0.07);
    const open = E.out(K.seg(p, 0.1, 0.18)); line.scale.set(1, Math.max(0.006, open), 1); lineM.opacity = K.seg(p, 0.1, 0.11) * (1 - K.seg(p, 0.17, 0.3));
    const on = E.out(K.seg(p, 0.14, 0.28)); scrM.color.setScalar(on); lamp.intensity = 1.6 * on;
    code.offset.y = 0.64 - 0.45 * E.io(K.seg(p, 0.3, 0.94));
    cursor.material.opacity = on * (Math.floor(t * 3) % 2);
    glare.at(K.seg(p, 0.22, 0.42), [-0.32, Y + 0.2, 0.03], [0.32, Y - 0.2, 0.03]);
  } };
} });

// 47 ─ Terminal: "$ run tests" types out, Enter dips the window, the output scrolls in and a big green OK lands with a glow
def('terminal', { name: 'Terminal', group: 'section', dur: 3, emotion: 'prompt types, green OK', fit: [0.5, 0.38, 0.08], yaw: -0.25, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const win = K.grp('terminal', [K.mesh(K.box(0.62, 0.42, 0.04, 0.035), M.gloss(0x1c1e26, { roughness: 0.2 }), 'window'), K.mesh(K.box(0.6, 0.05, 0.006, 0.02), M.gloss(0x2c2f3a, { roughness: 0.3 }), 'title-bar', [0, 0.185, 0.021]), ...[0xff5f57, 0xfebc2e, 0x28c840].map((c, i) => K.mesh(new T.SphereGeometry(0.009, 16, 12), M.gloss(c, { roughness: 0.2 }), 'window-dot', [-0.27 + i * 0.03, 0.185, 0.026]))], [0, 0.4, 0]);
  const tex = K.canvasTex(600, 340, () => {});
  const CMD = '$ run tests', MONO = '600 34px "Red Hat Mono", ui-monospace, monospace';
  let last = '';
  const draw = (n, out, ok, cur) => { const key = n + '|' + out + '|' + ok + '|' + cur; if (key === last) return; last = key; tex.redraw((g, w, h) => { g.fillStyle = '#12141b'; g.fillRect(0, 0, w, h); g.font = MONO; g.textBaseline = 'top'; g.fillStyle = '#e8e6e1'; const s = CMD.slice(0, n); g.fillText(s, 28, 28); if (cur) { g.fillStyle = '#7fd6ff'; g.fillRect(34 + g.measureText(s).width, 30, 16, 34); } if (out > 0) { g.fillStyle = '#9aa3b2'; g.fillText('running 12 tests...', 28, 88); } if (out > 1) { g.fillStyle = '#3ddc84'; g.fillText('12 / 12 passed', 28, 148); } if (ok) { g.fillStyle = '#3ddc84'; g.font = '800 92px ' + K.FONT; g.fillText('OK', 28, 210); } }); };
  draw(0, 0, false, true);
  win.add(K.mesh(new T.PlaneGeometry(0.58, 0.329), new T.MeshBasicMaterial({ name: 'terminal-screen', map: tex }), 'terminal-screen', [0, -0.03, 0.0205]));
  const glow = K.glow(0x3ddc84, 0.5, 0); glow.position.set(-0.17, 0.27, 0.06);
  const ring = K.ring(0x3ddc84, { flat: false, r0: 0.05, r1: 0.3, op: 0.8, at: [-0.17, 0.27, 0.04] });
  const sp = K.sparks({ n: 24, seed: 47, c: [0x9ff2c6, 0xffffff], size: 0.026, v: 0.9, spread: 1.6, g: -0.6, life: 0.6, at: [-0.17, 0.27, 0.05] });
  const root = K.grp('terminal-root', [win, glow, ring, sp]);
  return { root, update(t, p) {
    const n = Math.floor(K.seg(p, 0.05, 0.38) * CMD.length + 0.001), out = p > 0.6 ? 2 : p > 0.48 ? 1 : 0, ok = p > 0.66;
    draw(n, out, ok, out === 0 && (Math.floor(t * 3) % 2 === 0 || (p > 0.05 && p < 0.38)));
    const enter = K.bump(p, 0.4, 0.47), pop = K.bump(p, 0.66, 0.76);
    win.rotation.set(0.08 * enter, 0, 0); win.position.y = 0.4 - 0.01 * enter + 0.02 * pop; K.sq(win, 1 + 0.03 * pop);
    glow.material.opacity = 0.9 * K.seg(p, 0.66, 0.7) * (0.8 + 0.2 * Math.sin(t * 4)); ring.at(K.seg(p, 0.66, 0.86)); sp.at((p - 0.66) * 3);
  } };
} });

// 48 ─ Keyboard: a wave of key presses runs left to right with a rainbow backlight, then Enter is struck and the whole board
// pulses outward from it
def('keyboard', { name: 'Keyboard', group: 'section', dur: 2.8, emotion: 'keys ripple', fit: [0.5, 0.05, 0.6], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const base = K.mesh(K.box(0.62, 0.03, 0.25, 0.014), M.metal(0x8d939c, 0.32), 'case', [0, 0.015, 0]);
  const keyG = K.box(0.042, 0.022, 0.042, 0.009), keys = [], ENTER = [2, 11];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) {
    if (r === 3 && c > 3 && c < 9) continue;
    const accent = r === 0 && c === 0 ? C.red : r === ENTER[0] && c === ENTER[1] ? C.yellow : 0xf4f1ea;
    const m = M.gloss(accent, { roughness: 0.22, emissive: new T.Color(0xffffff), emissiveIntensity: 0 });
    const k = K.mesh(keyG, m, 'key', [-0.264 + c * 0.048, 0.04, -0.075 + r * 0.05]); k.m = m; k.r = r; k.c = c; keys.push(k);
  }
  const sm = M.gloss(0xf4f1ea, { roughness: 0.22, emissive: new T.Color(0xffffff), emissiveIntensity: 0 });
  const space = K.mesh(K.box(0.234, 0.022, 0.042, 0.009), sm, 'spacebar', [0, 0.04, 0.075]); space.m = sm; space.r = 3; space.c = 6; keys.push(space);
  const ek = keys.find((k) => k.r === ENTER[0] && k.c === ENTER[1]);
  const ring = K.ring(0xffe08a, { r0: 0.03, r1: 0.5, op: 0.7, at: [ek.position.x, 0.06, ek.position.z] });
  const sp = K.sparks({ n: 22, seed: 48, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.4, g: -1, life: 0.5, at: [ek.position.x, 0.07, ek.position.z] });
  const root = K.grp('keyboard', [base, ...keys, ring, sp]);
  const col = new T.Color();
  return { root, update(t, p) {
    keys.forEach((k) => {
      const x = k.position.x + 0.3, w1 = K.bump(p, 0.06 + x * 0.55, 0.16 + x * 0.55);
      const d = Math.hypot(k.position.x - ek.position.x, k.position.z - ek.position.z), w2 = K.bump(p, 0.66 + d * 0.4, 0.74 + d * 0.4);
      const press = k === ek ? K.bump(p, 0.58, 0.68) : 0;
      k.position.y = 0.04 - 0.01 * Math.max(w1, w2 * 0.7, press);
      col.setHSL((x * 1.2 + 0.02) % 1, 0.85, 0.55); k.m.emissive.copy(col); k.m.emissiveIntensity = 0.9 * w1 + 0.7 * w2 + (k === ek ? 1.2 * press : 0);
    });
    ring.at(K.seg(p, 0.64, 0.9)); sp.at((p - 0.64) * 3);
  } };
} });

// 49 ─ Server rack: status LEDs chatter, a surge of light climbs the units, the fans spin up, the status light turns green
def('server', { name: 'Server rack', group: 'section', dur: 3, emotion: 'LEDs blink, fans spin', fit: [0.48, 0.38, 0.12], yaw: -0.45, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const cab = M.gloss(0x23262d, { roughness: 0.3, metalness: 0.3 }), face = M.metal(0x9aa2ad, 0.3), dark = M.gloss(0x111317, { roughness: 0.4 });
  const parts = [K.mesh(K.box(0.36, 0.74, 0.32, 0.02), cab, 'cabinet', [0, 0.39, 0])];
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => parts.push(K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.02, 16), dark, 'foot', [sx * 0.14, 0.01, sz * 0.12]))));
  const leds = [], fans = [], cols = [0x3ddc84, 0x5aa2ff, 0x3ddc84, 0xffb000];
  for (let u = 0; u < 5; u++) {
    const y = 0.12 + u * 0.13;
    parts.push(K.mesh(K.box(0.32, 0.11, 0.012, 0.01), face, 'unit', [0, y, 0.162]));
    for (let j = 0; j < 6; j++) { const m = M.emit(cols[(u + j) % 4], 0.2, 0x111111); const l = K.mesh(new T.SphereGeometry(0.0065, 10, 8), m, 'led', [-0.135 + j * 0.018, y + 0.025, 0.17]); l.m = m; l.u = u; l.j = j; leds.push(l); }
    for (let v = 0; v < 3; v++) parts.push(K.mesh(K.box(0.1, 0.006, 0.004, 0.002), dark, 'vent', [-0.09, y - 0.02 - v * 0.012, 0.169]));
    if (u === 1 || u === 3) {
      const blades = K.grp('fan', [], [0.09, y, 0.17]);
      for (let b = 0; b < 5; b++) { const bl = K.mesh(K.box(0.034, 0.012, 0.003, 0.004), M.gloss(0x2c3038, { roughness: 0.3 }), 'blade', [0.018 * Math.cos((b * 2 * PI) / 5), 0.018 * Math.sin((b * 2 * PI) / 5), 0], [0, 0.4, (b * 2 * PI) / 5]); blades.add(bl); }
      blades.add(K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.006, 16).rotateX(PI / 2), face, 'hub'));
      parts.push(blades, K.mesh(new T.TorusGeometry(0.042, 0.004, 8, 32), face, 'fan-guard', [0.09, y, 0.172]));
      fans.push(blades);
    }
  }
  const stM = M.emit(0xffb000, 1.5, 0x1a1205), status = K.mesh(new T.SphereGeometry(0.012, 16, 12), stM, 'status', [0.14, 0.73, 0.163]);
  const glint = K.sweep(0xffffff, 0.26);
  const root = K.grp('server', [...parts, ...leds, status, glint]);
  const amber = new T.Color(0xffb000), green = new T.Color(0x3ddc84);
  return { root, update(t, p) {
    const busy = 0.3 + 0.7 * K.bump(p, 0.1, 0.9), rate = 3 + 5 * busy;
    leds.forEach((l, i) => { const on = hash(i, Math.floor(t * rate)) > 0.45 ? 1 : 0.15, surge = K.bump(p, 0.18 + l.u * 0.07, 0.34 + l.u * 0.07); l.m.emissiveIntensity = 0.2 + 2.2 * on * busy + 2.5 * surge; });
    const spin = t * 2 + 40 * E.io(K.seg(p, 0.12, 0.9)); fans.forEach((f, i) => { f.rotation.z = -spin * (i ? 1.1 : 1); });
    const g = E.io(K.seg(p, 0.6, 0.7)) * (1 - K.seg(p, 0.96, 1)); stM.emissive.copy(amber).lerp(green, g); stM.color.copy(stM.emissive); stM.emissiveIntensity = 1.5 + 1.5 * K.bump(p, 0.6, 0.8);
    glint.at(K.seg(p, 0.72, 0.92), [-0.17, 0.78, 0.18], [0.17, 0.05, 0.18]);
  } };
} });

// 50 ─ Cloud: it breathes in, puffs up big and darkens, rain falls and a puddle spreads with ripples, then it brightens
def('cloud', { name: 'Cloud', group: 'section', dur: 3, emotion: 'puffs up, rains', fit: [0.5, 0.36, 0.12], yaw: 0, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const cm = M.gloss(0xffffff, { roughness: 0.45, clearcoat: 0.4, sheen: 0.6, sheenColor: new T.Color(0xdfe9ff) });
  const P = [[0, 0, 0, 0.14], [-0.13, -0.03, 0, 0.1], [0.13, -0.03, 0, 0.11], [-0.06, 0.07, 0.02, 0.11], [0.07, 0.06, -0.02, 0.1], [0, -0.05, 0.07, 0.09], [0, -0.05, -0.07, 0.09], [-0.21, -0.06, 0, 0.07], [0.22, -0.06, 0, 0.07]];
  const cloud = K.grp('cloud', P.map(([x, y, z, r]) => K.mesh(new T.SphereGeometry(r, 36, 24), cm, 'puff', [x, y, z])), [0, 0.56, 0]);
  const dm = M.gloss(0x4ea6ff, { roughness: 0.05 }), dg = new T.SphereGeometry(0.011, 12, 8), rr = K.rng(50), drops = [];
  for (let i = 0; i < 22; i++) { const d = K.mesh(dg, dm, 'raindrop', [(rr() - 0.5) * 0.4, 0, (rr() - 0.5) * 0.14], null, [0.6, 1.7, 0.6]); d.ph = rr(); drops.push(d); }
  const puddle = K.mesh(new T.CircleGeometry(0.26, 48), M.gloss(0x6fb8ff, { roughness: 0.03, transparent: true, opacity: 0.5 }), 'puddle', [0, 0.003, 0], [-PI / 2, 0, 0]);
  const rings = [0, 1, 2, 3].map((i) => { const r = K.ring(0xffffff, { r0: 0.005, r1: 0.06, op: 0.7 }); r.ph = i * 0.27; r.position.set(-0.15 + i * 0.1, 0.005, (i % 2 ? 0.04 : -0.03)); return r; });
  const tw = K.star(0xffffff, 0.2, 0);
  const root = K.grp('cloud-root', [cloud, ...drops, puddle, ...rings, tw]);
  const white = new T.Color(0xffffff), grey = new T.Color(0xc7d0dd);
  return { root, update(t, p) {
    const breathe = K.bump(p, 0, 0.14), puff = E.back(K.seg(p, 0.12, 0.3), 2.2), rain = K.seg(p, 0.28, 0.34) * (1 - K.seg(p, 0.8, 0.88));
    cloud.scale.setScalar(1 - 0.1 * breathe + 0.12 * puff * (1 - 0.5 * K.seg(p, 0.85, 1)) + 0.01 * Math.sin(t * 2));
    cloud.position.y = 0.56 + 0.01 * Math.sin(t * 1.5);
    cm.color.copy(white).lerp(grey, rain);
    drops.forEach((d) => { const k = (t * 1.5 + d.ph) % 1, y = 0.46 * (1 - k); d.visible = rain > 0.05 && d.ph < 0.3 + 0.7 * rain; d.position.y = y; });
    puddle.scale.setScalar(Math.max(0.001, E.out(K.seg(p, 0.36, 0.7)) * (1 - E.in(K.seg(p, 0.9, 1)))));
    rings.forEach((r) => { r.at(rain > 0.05 ? (t * 1.6 + r.ph) % 1 : -1); });
    tw.position.set(0.18, 0.66, 0.1); tw.material.opacity = K.bump(p, 0.86, 1); tw.material.rotation = t;
  } };
} });

// 51 ─ Satellite dish: it swings round with an overshoot, tilts up to lock on, and sends three signal pulses up its beam
def('satellite', { name: 'Satellite dish', group: 'section', dur: 3.2, emotion: 'turns, signal pulses', fit: [0.5, 0.36, 0.1], yaw: -0.5, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const white = M.gloss(0xf4f2ee, { roughness: 0.25, side: T.DoubleSide }), metal = M.metal(0xc0c6ce, 0.28), dark = M.gloss(0x2a2d33, { roughness: 0.3 });
  const ped = K.mesh(K.lathe([0, 0, 0.14, 0, 0.15, 0.02, 0.07, 0.05, 0.045, 0.24, 0, 0.24], 48), dark, 'pedestal');
  const dp = []; for (let i = 0; i <= 16; i++) { const r = (0.22 * i) / 16; dp.push(r, 1.6 * r * r); }
  const dish = K.grp('dish', [K.mesh(K.lathe(dp, 64), white, 'dish'), K.mesh(new T.TorusGeometry(0.22, 0.008, 10, 64), metal, 'rim', [0, 1.6 * 0.0484, 0], [PI / 2, 0, 0]), K.mesh(new T.CylinderGeometry(0.03, 0.03, 0.03, 24), dark, 'hub', [0, -0.01, 0])]);
  const F = 0.156;
  [0, 1, 2].forEach((i) => { const a = (i / 3) * PI * 2; dish.add(K.mesh(K.tube([[0.2 * Math.cos(a), 1.6 * 0.04, 0.2 * Math.sin(a)], [0, F - 0.02, 0]], 0.005, 8, 6), metal, 'strut')); });
  const ledM = M.emit(0xff3b2f, 0.5, 0x2a0805);
  dish.add(K.mesh(new T.CylinderGeometry(0.02, 0.028, 0.05, 24), metal, 'feed', [0, F, 0]), K.mesh(new T.SphereGeometry(0.008, 10, 8), ledM, 'feed-led', [0, F + 0.03, 0]));
  const pulses = [0, 1, 2].map(() => { const m = new T.Mesh(new T.TorusGeometry(1, 0.03, 8, 48), M.add(0x7fd6ff, 0)); m.name = 'signal'; m.rotation.x = PI / 2; dish.add(m); return m; });
  const tilt = K.grp('tilt', [dish], [0, 0.08, 0]);
  const yoke = K.grp('yoke', [K.mesh(K.box(0.05, 0.1, 0.05, 0.01), dark, 'yoke-post', [0, 0.04, 0]), tilt], [0, 0.24, 0]);
  const root = K.grp('satellite', [ped, yoke]);
  return { root, update(t, p, v) {
    const turn = E.back(K.seg(p, 0.1, 0.38), 1.4), back = E.io(K.seg(p, 0.86, 1));
    yoke.rotation.y = (-0.25 * K.bump(p, 0, 0.12) + 1.0 * turn) * (1 - back);
    tilt.rotation.x = (0.55 + 0.35 * E.back(K.seg(p, 0.16, 0.4), 1.6)) * (1 - back) + 0.55 * back;
    const lock = K.bump(p, 0.4, 0.46); if (lock > 0.05) v.shake = [0.004 * lock * Math.sin(t * 80), 0];
    pulses.forEach((m, i) => { const k = K.seg(p, 0.44 + i * 0.12, 0.7 + i * 0.12); m.visible = k > 0 && k < 1; m.position.y = F + 0.5 * k; m.scale.setScalar(0.05 + 0.22 * k); m.material.opacity = 0.9 * Math.sin(PI * k); });
    ledM.emissiveIntensity = 0.5 + 2.5 * (Math.floor(t * 2.5) % 2) * (p > 0.4 && p < 0.9 ? 1 : 0.3);
  } };
} });

// 52 ─ Radar: the green beam sweeps round twice; contacts glow as it passes and fade, and on the second pass one locks
// red with a ping
def('radar', { name: 'Radar', group: 'section', dur: 3.2, emotion: 'sweeps, blips appear', fit: [0.46, 0.12, 0.6], yaw: -0.15, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const body = K.mesh(new T.CylinderGeometry(0.3, 0.32, 0.08, 64), M.metal(0x59646a, 0.35), 'console', [0, 0.04, 0]);
  const bezel = K.mesh(new T.TorusGeometry(0.27, 0.014, 12, 72), M.metal(0xc0c6ce, 0.2), 'bezel', [0, 0.083, 0], [PI / 2, 0, 0]);
  const screen = K.mesh(new T.CircleGeometry(0.262, 72), M.gloss(0x062015, { roughness: 0.08, emissive: new T.Color(0x0a3a22), emissiveIntensity: 0.7 }), 'screen', [0, 0.082, 0], [-PI / 2, 0, 0]);
  const grid = [0.085, 0.17, 0.25].map((r) => K.mesh(new T.TorusGeometry(r, 0.0018, 4, 72), M.add(0x3ddc84, 0.5), 'range-ring', [0, 0.084, 0], [PI / 2, 0, 0]));
  const cross = [0, PI / 2].map((a) => K.mesh(new T.PlaneGeometry(0.5, 0.003), M.add(0x3ddc84, 0.4), 'crosshair', [0, 0.084, 0], [-PI / 2, 0, a]));
  const sweep = K.grp('sweep', [], [0, 0.085, 0]);
  for (let i = 0; i < 9; i++) sweep.add(K.mesh(new T.CircleGeometry(0.256, 4, -(i + 1) * 0.085, 0.085), M.add(0x5dff9e, 0.55 * Math.pow(1 - i / 9, 1.6)), 'sweep-trail', null, [-PI / 2, 0, 0]));
  sweep.add(K.mesh(new T.PlaneGeometry(0.256, 0.004).translate(0.128, 0, 0), M.add(0xc8ffd9, 0.9), 'sweep-line', null, [-PI / 2, 0, 0]));
  const B = [[0.12, 0.9], [0.2, 2.2], [0.08, 3.4], [0.22, 4.4], [0.16, 5.6]];
  const blips = B.map(([r, a], i) => { const m = M.emit(i === 3 ? 0xff4a3c : 0x7dffa8, 0, 0x05140b); const b = K.mesh(new T.SphereGeometry(0.009, 12, 8), m, 'blip', [r * Math.cos(a), 0.088, -r * Math.sin(a)]); b.m = m; b.a = a; return b; });
  const ping = K.ring(0xff6a5a, { r0: 0.01, r1: 0.08, op: 0.9, at: [blips[3].position.x, 0.09, blips[3].position.z] });
  const root = K.grp('radar', [body, bezel, screen, ...grid, ...cross, sweep, ...blips, ping]);
  const green = new T.Color(0x7dffa8), red = new T.Color(0xff4a3c);
  return { root, update(t, p) {
    const A = 0.4 + 2 * PI * 2.1 * E.io(K.seg(p, 0.03, 0.97)) + 0.2 * t;
    sweep.rotation.y = A;
    blips.forEach((b, i) => { const d = A - b.a, pass = d >= 0 ? d % (2 * PI) : -1; const lock = i === 3 && d > 2 * PI; b.m.emissive.copy(lock ? red : green); b.m.color.copy(b.m.emissive); b.m.emissiveIntensity = pass < 0 ? 0 : lock ? 2 + 1.5 * Math.abs(Math.sin(t * 6)) : 3 * Math.exp(-pass * 1.4); b.scale.setScalar(lock ? 1.4 : 1); });
    ping.at(K.seg(p, 0.66, 0.84));
  } };
} });

// 53 ─ Traffic light: red, then red and amber, then a bright green with a halo and a little bounce; back to red
def('trafficlight', { name: 'Traffic light', group: 'section', dur: 3.2, emotion: 'red, amber, green', fit: [0.5, 0.44, 0.08], yaw: -0.3, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const housingM = M.gloss(0x22252b, { roughness: 0.25 }), dark = M.gloss(0x15171b, { roughness: 0.4, side: T.DoubleSide });
  const pole = K.mesh(new T.CylinderGeometry(0.025, 0.03, 0.24, 24), M.metal(0x9aa2ad, 0.3), 'pole', [0, 0.12, -0.02]);
  const housing = K.mesh(K.box(0.2, 0.56, 0.16, 0.045), housingM, 'housing', [0, 0.5, 0]);
  const board = K.mesh(K.box(0.27, 0.64, 0.02, 0.035), M.gloss(C.yellow, { roughness: 0.25 }), 'backboard', [0, 0.5, -0.09]);
  const COL = [0xff3b2f, 0xffb000, 0x2fe07a], Ys = [0.68, 0.5, 0.32];
  const lampM = COL.map((c) => M.gloss(new T.Color(c).multiplyScalar(0.3), { roughness: 0.1, transparent: true, opacity: 0.92, emissive: new T.Color(c), emissiveIntensity: 0.12 }));
  const lens = new T.SphereGeometry(0.058, 32, 16, 0, PI * 2, 0, PI / 2); lens.rotateX(PI / 2);
  const lamps = Ys.map((y, i) => K.mesh(lens, lampM[i], 'lamp', [0, y, 0.075], null, [1, 1, 0.45]));
  const visorG = new T.CylinderGeometry(0.07, 0.07, 0.08, 32, 1, true, PI / 2, PI); visorG.rotateX(PI / 2);
  const visors = Ys.map((y) => K.mesh(visorG, dark, 'visor', [0, y, 0.12]));
  const glows = COL.map((c, i) => { const g = K.glow(c, 0.42, 0); g.position.set(0, Ys[i], 0.12); return g; });
  const lamp = K.light(0xffffff, 0, 1.2, [0, 0.5, 0.25]);
  const head = K.grp('signal', [housing, board, ...lamps, ...visors, ...glows, lamp]);
  const root = K.grp('trafficlight', [pole, head]);
  const lc = COL.map((c) => new T.Color(c));
  return { root, update(t, p) {
    const on = [K.seg(p, 0, 0.01) * (1 - K.seg(p, 0.48, 0.5)) + K.seg(p, 0.95, 0.97), K.seg(p, 0.3, 0.32) * (1 - K.seg(p, 0.48, 0.5)), K.seg(p, 0.5, 0.52) * (1 - K.seg(p, 0.93, 0.95))];
    if (p < 0.005) on[0] = 1;
    on.forEach((k, i) => { lampM[i].emissiveIntensity = 0.12 + (i === 2 ? 3.4 : 2.8) * k; glows[i].material.opacity = (i === 2 ? 0.95 : 0.75) * k * (0.92 + 0.08 * Math.sin(t * 7 + i)); });
    const act = on[2] > 0.5 ? 2 : on[1] > 0.5 ? 1 : 0; lamp.color.copy(lc[act]); lamp.position.y = Ys[act]; lamp.intensity = 2.2 * Math.max(on[0], on[1], on[2]);
    const b = K.bump(p, 0.5, 0.6); head.scale.setScalar(1 + 0.04 * b); head.rotation.z = 0.03 * K.wob(p, 0.5, 0.8, 3);
  } };
} });

// 54 ─ Checkered flag: hangs, a gust snaps it out and it waves hard with wind streaks, then it eases down again
def('raceflag', { name: 'Checkered flag', group: 'section', dur: 3, emotion: 'waves', fit: [0.5, 0.46, 0.06], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const pole = K.mesh(new T.CylinderGeometry(0.012, 0.014, 0.9, 16), M.metal(C.chrome, 0.15), 'pole', [-0.22, 0.45, 0]);
  const tip = K.mesh(new T.SphereGeometry(0.022, 20, 14), M.metal(C.gold, 0.15), 'finial', [-0.22, 0.91, 0]);
  const tex = K.canvasTex(320, 220, (g, w, h) => { const n = 8, m = 5, sw = w / n, sh = h / m; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { g.fillStyle = (i + j) % 2 ? '#141416' : '#f6f4ee'; g.fillRect(i * sw, j * sh, sw + 1, sh + 1); } });
  const geo = new T.PlaneGeometry(0.44, 0.3, 28, 16); geo.translate(0.22, 0, 0);
  const base = geo.attributes.position.array.slice();
  const flag = K.mesh(geo, new T.MeshPhysicalMaterial({ name: 'cloth', map: tex, side: T.DoubleSide, roughness: 0.5, sheen: 0.5, sheenColor: new T.Color(0xffffff), clearcoat: 0.2 }), 'flag', [-0.22, 0.72, 0]);
  const streaks = [0, 1, 2].map((i) => K.mesh(K.box(0.16, 0.004, 0.004, 0.002), M.add(0xffffff, 0), 'wind', [0, 0.6 + i * 0.12, -0.08]));
  const root = K.grp('raceflag', [pole, tip, flag, ...streaks]);
  const P = geo.attributes.position;
  return { root, update(t, p) {
    const w = 0.2 + 0.8 * E.out(K.seg(p, 0.06, 0.2)) * (1 - E.io(K.seg(p, 0.82, 1))), gust = K.bump(p, 0.06, 0.2);
    for (let i = 0; i < P.count; i++) {
      const x0 = base[i * 3], y0 = base[i * 3 + 1], u = x0 / 0.44;
      const ph = u * 8 - t * (5 + 6 * w) + y0 * 4, z = (0.085 * w + 0.04 * gust) * u * Math.sin(ph) + 0.012 * u * Math.sin(t * 3 + y0 * 9);
      const droop = (1 - w) * 0.22 * u * u;
      P.setXYZ(i, x0 * (1 - 0.18 * (1 - w)) - 0.02 * w * u * (1 - Math.cos(ph)), y0 - droop + 0.012 * w * u * Math.cos(ph * 0.7), z);
    }
    P.needsUpdate = true; geo.computeVertexNormals();
    streaks.forEach((s, i) => { const k = (t * 1.4 + i * 0.37) % 1; s.position.x = 0.4 - 0.8 * k; s.material.opacity = 0.5 * w * Math.sin(PI * k) * (p > 0.08 && p < 0.86 ? 1 : 0); });
  } };
} });

// 55 ─ Podium: everything sinks away, then the blocks rise in turn, 3, 2, 1, and a gold medal drops onto the top step with
// a bounce and confetti
def('podium', { name: 'Podium', group: 'section', dur: 3.2, emotion: 'rises 1-2-3, medal drops', fit: [0.52, 0.28, 0.14], yaw: -0.25, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const B = [['2', -0.19, 0.2, 0xd9dde3], ['1', 0, 0.3, 0xf2c14e], ['3', 0.19, 0.14, 0xd08a52]];
  const steps = B.map(([n, x, h, c]) => { const g = K.grp('step-' + n, [K.mesh(K.box(0.18, h, 0.2, 0.012), M.gloss(c, { roughness: 0.22 }), 'step', [0, h / 2, 0]), K.mesh(new T.PlaneGeometry(0.1, 0.1), new T.MeshBasicMaterial({ name: 'number', map: K.label(n, { size: 170, color: '#161412' }), transparent: true }), 'number', [0, h * 0.55, 0.1012])], [x, 0, 0]); g.h = h; return g; });
  const gold = M.metal(C.gold, 0.13);
  const medal = K.grp('medal', [K.mesh(new T.CylinderGeometry(0.055, 0.055, 0.012, 48).rotateX(PI / 2), gold, 'medal-disc'), K.mesh(K.ext(starShape(T, 0.03, 0.013), 0.006, 0.002, 2, 4), gold, 'medal-star', [0, 0, 0.008]), K.mesh(K.box(0.03, 0.09, 0.004, 0.002), M.gloss(C.red, { roughness: 0.3 }), 'ribbon', [-0.018, 0.085, -0.004], [0, 0, -0.35]), K.mesh(K.box(0.03, 0.09, 0.004, 0.002), M.gloss(C.blue, { roughness: 0.3 }), 'ribbon', [0.018, 0.085, -0.004], [0, 0, 0.35])]);
  const cm = [C.red, C.yellow, C.blue, C.green].map((c) => M.gloss(c, { side: T.DoubleSide }));
  const conf = K.bits({ n: 40, seed: 55, geo: new T.PlaneGeometry(1, 0.5), mat: cm, v: 1.2, spread: 1.3, g: -1.6, size: 0.028, life: 1.3, spin: 10, at: [0, 0.38, 0] });
  const ring = K.ring(0xffd27a, { r0: 0.05, r1: 0.28, op: 0.8, at: [0, 0.302, 0] });
  const tw = K.star(0xffffff, 0.2, 0);
  const root = K.grp('podium', [...steps, medal, conf, ring, tw]);
  return { root, update(t, p) {
    const sink = E.in(K.seg(p, 0, 0.08));
    const order = [1, 2, 0];
    steps.forEach((g, i) => { const k = E.back(K.seg(p, 0.1 + order[i] * 0.12, 0.24 + order[i] * 0.12), 1.8); g.scale.y = Math.max(0.001, p < 0.1 ? 1 - sink : k); });
    const drop = K.seg(p, 0.5, 0.64), land = K.seg(p, 0.64, 0.84), Y0 = 0.3 + 0.062;
    let y = p < 0.08 ? Y0 + 0.8 * sink : p < 0.5 ? 2 : Y0 + 0.7 * (1 - E.in2(drop));
    if (land > 0) y = Y0 + 0.06 * Math.abs(Math.sin(PI * 2 * land)) * Math.pow(1 - land, 2);
    medal.visible = y < 1.5; medal.position.set(0, y, 0.02); medal.rotation.y = 0.6 * Math.sin(t * 1.5) + PI * 2 * E.out(K.seg(p, 0.64, 0.95));
    conf.at((p - 0.64) * 3); ring.at(K.seg(p, 0.64, 0.84));
    tw.position.set(0.06, 0.46, 0.08); tw.material.opacity = K.bump(p, 0.8, 1); tw.material.rotation = t;
  } };
} });

})();
