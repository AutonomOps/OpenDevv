// explainer-gl-sections-11.js: section starters 96-100: cursor, ticket, airballoon, anchor, firework.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;

// 96 ─ Hand cursor: it lifts away, glides in on an arc, clicks the button (finger dips, button sinks and turns green),
// ripples spread, then it floats back
def('cursor', { name: 'Hand cursor', group: 'section', dur: 3, emotion: 'clicks, ripple', fit: [0.42, 0.2, 0.3], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const skin = M.gloss(0xfbfbfd, { roughness: 0.16 }), edge = M.gloss(0x1d1f25, { roughness: 0.3 });
  const hand = K.grp('hand', [K.mesh(new T.CapsuleGeometry(0.022, 0.09, 8, 16), skin, 'index-finger', [0, 0.1, 0]), K.mesh(K.box(0.1, 0.09, 0.05, 0.024), skin, 'palm', [0.02, 0.02, 0]), ...[0, 1, 2].map((i) => K.mesh(new T.CapsuleGeometry(0.018, 0.03, 6, 12), skin, 'finger', [0.045, 0.045 - i * 0.026, 0.016], [0, 0, PI / 2])), K.mesh(new T.CapsuleGeometry(0.017, 0.04, 6, 12), skin, 'thumb', [-0.04, 0.03, 0.01], [0, 0, 0.7]), K.mesh(K.box(0.07, 0.03, 0.045, 0.014), edge, 'cuff', [0.02, -0.04, 0])]);
  hand.scale.setScalar(1.15);
  const card = K.mesh(K.box(0.46, 0.02, 0.26, 0.02), M.gloss(0xfbf8f1, { roughness: 0.3 }), 'card', [0, 0.01, 0]);
  const btnM = M.gloss(0x2f6fe0, { roughness: 0.2, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 });
  const btn = K.grp('button', [K.mesh(K.box(0.24, 0.05, 0.11, 0.03), btnM, 'button', [0, 0.025, 0]), K.mesh(new T.PlaneGeometry(0.12, 0.05), new T.MeshBasicMaterial({ name: 'label', map: K.label('RUN', { size: 120, color: '#ffffff' }), transparent: true }), 'label', [0, 0.0505, 0], [-PI / 2, 0, 0])], [0, 0.02, 0]);
  const ripples = [0, 1, 2].map(() => K.ring(0x7fd6ff, { r0: 0.03, r1: 0.26, op: 0.8, at: [0, 0.074, 0.01] }));
  const glow = K.glow(0x5dff9e, 0.5, 0); glow.position.set(0, 0.1, 0);
  const root = K.grp('cursor', [card, btn, hand, ...ripples, glow]);
  const blue = new T.Color(0x2f6fe0), green = new T.Color(0x22b864);
  return { root, update(t, p) {
    const away = E.out(K.seg(p, 0, 0.14)), glide = E.io(K.seg(p, 0.16, 0.36)), back = E.io(K.seg(p, 0.86, 1)), press = K.bump(p, 0.36, 0.46);
    const fx = p < 0.16 ? 0.12 + 0.2 * away : 0.32 - 0.31 * glide, fy = p < 0.16 ? 0.2 + 0.18 * away : 0.38 - 0.24 * glide + 0.1 * Math.sin(PI * glide);
    let x = fx, y = fy - 0.03 * press; if (p > 0.86) { x = K.lerp(0.01, 0.12, back); y = K.lerp(0.14, 0.2, back); } else if (p > 0.46) { y = 0.14 + 0.012 * Math.sin(t * 3); x = 0.01; }
    hand.position.set(x, y + 0.012 * Math.sin(t * 2.4) * (p < 0.02 ? 1 : 0), 0.03); hand.rotation.set(-0.5, 0.2, 0.35 - 0.2 * glide * (1 - back));
    btn.scale.set(1, 1 - 0.45 * press, 1);
    const g = K.seg(p, 0.4, 0.46) * (1 - K.seg(p, 0.9, 1)); btnM.color.copy(blue).lerp(green, g); btnM.emissiveIntensity = 0.35 * g;
    ripples.forEach((r, i) => r.at(K.seg(p, 0.4 + i * 0.08, 0.64 + i * 0.08))); glow.material.opacity = 0.7 * K.bump(p, 0.4, 0.7);
  } };
} });

// 97 ─ Ticket: the stub is tugged, it tears along the perforation with paper bits flying, swings away and falls, then snaps
// back
def('ticket', { name: 'Ticket', group: 'section', dur: 3, emotion: 'tears along the line', fit: [0.42, 0.32, 0.06], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const face = (main) => K.canvasTex(main ? 360 : 140, 200, (g, w, h) => { g.fillStyle = '#f6c445'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b8322a'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20); g.fillStyle = '#b8322a'; g.textAlign = 'center'; g.textBaseline = 'middle'; if (main) { g.font = '800 46px ' + K.FONT; g.fillText('ADMIT ONE', w / 2, h / 2 - 12); g.font = '600 22px ' + K.FONT; g.fillText('★  WINCODE  ★', w / 2, h / 2 + 34); } else { g.save(); g.translate(w / 2, h / 2); g.rotate(-PI / 2); g.font = '800 30px ' + K.FONT; g.fillText('No. 0042', 0, 0); g.restore(); } });
  const paper = M.gloss(0xf6c445, { roughness: 0.4 });
  const part = (w, main) => K.mesh(new T.BoxGeometry(w, 0.2, 0.006), [paper, paper, paper, paper, new T.MeshStandardMaterial({ name: main ? 'ticket-face' : 'stub-face', map: face(main), roughness: 0.45 }), paper], main ? 'ticket' : 'stub');
  const main = K.grp('ticket-main', [part(0.36, true)], [-0.07, 0.34, 0]);
  const stubInner = K.grp('stub-inner', [part(0.14, false)], [0.07, -0.1, 0]);
  const stub = K.grp('stub', [stubInner], [0.11, 0.44, 0]);
  const perf = []; for (let i = 0; i < 9; i++) perf.push(K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.008, 8).rotateX(PI / 2), M.gloss(0x8a6a1e), 'perforation', [0.11, 0.255 + i * 0.021, 0.001]));
  const notches = [0.24, 0.44].map((y) => K.mesh(new T.CircleGeometry(0.016, 20), M.matte(0xe9dfcf, 0.9), 'notch', [0.11, y, 0.0035]));
  const bits = K.bits({ n: 16, seed: 97, geo: new T.PlaneGeometry(1, 0.7), mat: [M.gloss(0xf6c445, { side: T.DoubleSide })], v: 0.8, spread: 1.6, g: -1.6, size: 0.012, life: 0.8, spin: 12, at: [0.11, 0.34, 0.01] });
  const root = K.grp('ticket-root', [main, stub, ...perf, ...notches, bits]);
  return { root, update(t, p, v) {
    const tug = K.bump(p, 0.08, 0.22), tear = E.out(K.seg(p, 0.22, 0.36)), fall = E.in2(K.seg(p, 0.36, 0.62)), back = E.back(K.seg(p, 0.86, 1), 1.6);
    const k = (1 - back);
    stub.position.set(0.11 + (0.01 * tug * Math.sin(t * 50) + 0.06 * tear + 0.04 * fall) * k, 0.44 - 0.3 * fall * k, 0.03 * tear * k);
    stub.rotation.z = (-0.5 * tear - 0.9 * fall) * k; main.rotation.z = 0.03 * tug + 0.04 * K.wob(p, 0.24, 0.6, 2);
    perf.forEach((pp, i) => { pp.visible = p < 0.22 || p > 0.97; });
    bits.at((p - 0.24) * 3);
    if (tug > 0.3) v.shake = [0.002 * Math.sin(t * 70), 0];
  } };
} });

// 98 ─ Hot-air balloon: the burner flares and lights the envelope from inside; the balloon lifts off and rises, swaying,
// as clouds drift past
def('airballoon', { name: 'Hot-air balloon', group: 'section', dur: 3.2, emotion: 'burner flares, rises', fit: [0.46, 0.48, 0.06], yaw: -0.3, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const stripes = K.canvasTex(512, 64, (g, w, h) => { const cs = ['#e5483d', '#f2c12e', '#2f6fe0', '#f6f3ec']; for (let i = 0; i < 16; i++) { g.fillStyle = cs[i % 4]; g.fillRect((i * w) / 16, 0, w / 16 + 1, h); } });
  const envM = new T.MeshPhysicalMaterial({ name: 'envelope', map: stripes, roughness: 0.32, clearcoat: 0.6, emissive: new T.Color(0xff9a3c), emissiveIntensity: 0 });
  const env = K.mesh(K.lathe([0.05, 0, 0.08, 0.04, 0.15, 0.12, 0.2, 0.22, 0.205, 0.3, 0.165, 0.38, 0.09, 0.425, 0, 0.44], 48, 40), envM, 'envelope', [0, 0.3, 0]);
  const wick = M.gloss(0x9a6a3c, { roughness: 0.55 });
  const basket = K.grp('basket', [K.mesh(K.box(0.09, 0.07, 0.09, 0.012), wick, 'basket', [0, 0.135, 0]), K.mesh(new T.TorusGeometry(0.052, 0.008, 8, 4), M.gloss(0x5a3518), 'rim', [0, 0.17, 0], [PI / 2, 0, PI / 4])]);
  const ropes = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => K.mesh(K.tube([[a * 0.04, 0.17, b * 0.04], [a * 0.045, 0.3, b * 0.045]], 0.0025, 4, 4), M.gloss(0x3a2a1a), 'rope'));
  const burner = K.mesh(new T.CylinderGeometry(0.014, 0.018, 0.025, 16), M.metal(C.chrome, 0.15), 'burner', [0, 0.215, 0]);
  const flames = [K.glow(0xffb84a, 0.09, 0), K.glow(0xff6a1a, 0.13, 0)], lamp = K.light(0xff9a3c, 0, 0.8, [0, 0.3, 0]);
  const balloon = K.grp('balloon', [env, basket, ...ropes, burner, ...flames, lamp]);
  const cm = M.gloss(0xffffff, { roughness: 0.4, sheen: 0.5, sheenColor: new T.Color(0xdfe9ff) });
  const cloud = (s) => K.grp('cloud', [[0, 0, 0.05], [-0.05, -0.01, 0.035], [0.05, -0.01, 0.04]].map(([x, y, r]) => K.mesh(new T.SphereGeometry(r * s, 20, 14), cm, 'puff', [x * s, y * s, 0])));
  const clouds = [cloud(1.2), cloud(0.9)];
  const root = K.grp('airballoon', [balloon, ...clouds]);
  return { root, update(t, p) {
    const f1 = K.bump(p, 0.08, 0.26), f2 = K.bump(p, 0.48, 0.62), fl = Math.max(f1, 0.8 * f2) + 0.1 * Math.abs(Math.sin(t * 13));
    flames.forEach((g, i) => { g.position.set(0, 0.24 + 0.02 * i + 0.02 * fl, 0); g.material.opacity = Math.min(1, fl * (i ? 0.8 : 1.1)); g.scale.setScalar(1 + 1.2 * fl); });
    envM.emissiveIntensity = 0.35 * fl; lamp.intensity = 2.5 * fl;
    const rise = E.io(K.seg(p, 0.18, 0.9)) * (1 - E.io(K.seg(p, 0.92, 1)));
    balloon.position.set(0.02 * Math.sin(t * 0.9), 0.0 + 0.16 * rise + 0.008 * Math.sin(t * 1.7), 0); balloon.rotation.z = 0.04 * Math.sin(t * 1.1);
    clouds.forEach((c, i) => { const k = ((t * 0.05 + i * 0.5) % 1); c.position.set(0.5 - 1.0 * k, 0.32 + i * 0.3, -0.2 + i * 0.12); });
  } };
} });

// 99 ─ Anchor: hauled up, it plunges down on its rope, thuds into the sand with a puff and a ring, tips over and settles
// as bubbles rise
def('anchor', { name: 'Anchor', group: 'section', dur: 3, emotion: 'drops, settles', fit: [0.44, 0.34, 0.08], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const iron = M.metal(0x6b7380, 0.32), rope = M.gloss(0xc8a46a, { roughness: 0.6 });
  const arm = []; for (let i = 0; i <= 20; i++) { const a = PI + (i / 20) * PI; arm.push([0.16 * Math.cos(a), 0.17 + 0.16 * Math.sin(a), 0]); }
  const anchor = K.grp('anchor', [K.mesh(new T.CylinderGeometry(0.018, 0.022, 0.4, 20), iron, 'shank', [0, 0.21, 0]), K.mesh(new T.TorusGeometry(0.035, 0.01, 12, 32), iron, 'ring', [0, 0.44, 0]), K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.22, 16).rotateZ(PI / 2), iron, 'stock', [0, 0.36, 0]), ...[-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.016, 12, 8), iron, 'stock-end', [s * 0.11, 0.36, 0])), K.mesh(K.tube(arm, 0.016, 40, 12), iron, 'arms'), K.mesh(new T.SphereGeometry(0.03, 20, 14), iron, 'crown', [0, 0.012, 0]), ...[-1, 1].map((s) => K.mesh(new T.ConeGeometry(0.035, 0.07, 3), iron, 'fluke', [s * 0.16, 0.19, 0], [0, 0, s * 0.25]))]);
  const ropeM = K.mesh(new T.CylinderGeometry(0.006, 0.006, 1, 8).translate(0, 0.5, 0), rope, 'rope');
  const sand = K.mesh(new T.CylinderGeometry(0.36, 0.38, 0.03, 48), M.gloss(0xe6cf9e, { roughness: 0.75, clearcoat: 0.1 }), 'seabed', [0, -0.015, 0]);
  const peb = [[0.2, 0.08], [-0.24, -0.06], [0.1, -0.2]].map(([x, z], i) => K.mesh(new T.SphereGeometry(0.02 + i * 0.006, 12, 8), M.gloss(0x9a8f80, { roughness: 0.5 }), 'pebble', [x, 0.005, z], null, [1, 0.6, 1]));
  const puff = K.puff({ n: 8, seed: 99, c: 0xd9c49a, size: 0.16, up: 0.1, w: 0.7, life: 1, op: 0.6, at: [0, 0.02, 0] });
  const ring = K.ring(0xffffff, { r0: 0.1, r1: 0.42, op: 0.55, at: [0, 0.004, 0] });
  const r = K.rng(99), bub = []; for (let i = 0; i < 8; i++) { const b = K.mesh(new T.SphereGeometry(0.008 + r() * 0.01, 12, 8), M.glass(0xdff3ff, { opacity: 0.45 }), 'bubble'); b.x = (r() - 0.5) * 0.2; b.ph = r(); bub.push(b); }
  const root = K.grp('anchor-root', [sand, ...peb, anchor, ropeM, puff, ring, ...bub]);
  return { root, update(t, p, v) {
    const up = E.in(K.seg(p, 0, 0.1)), fall = E.in2(K.seg(p, 0.12, 0.34)), tip = K.seg(p, 0.34, 0.7);
    const y = p < 0.12 ? 0.6 * up : 0.6 * (1 - fall) - 0.02 * K.seg(p, 0.34, 0.4);
    anchor.position.set(0, y, 0); anchor.rotation.z = p < 0.34 ? 0.08 * Math.sin(t * 3) * (1 - fall) : 0.32 * E.out(tip) + 0.06 * K.wob(p, 0.34, 0.8, 3);
    K.sq(anchor, 1 - 0.08 * K.bump(p, 0.33, 0.4));
    ropeM.position.set(0, y + 0.47, 0); ropeM.scale.set(1, 1, 1); ropeM.rotation.z = anchor.rotation.z * 0.5;
    const a = (p - 0.34) * 3; puff.at(a); ring.at(K.seg(p, 0.34, 0.54));
    const hit = a >= 0 && a < 0.35 ? 1 - a / 0.35 : 0; if (hit > 0) v.shake = [0.02 * hit * Math.sin(t * 90), 0.014 * hit];
    bub.forEach((b) => { const k = (t * 0.45 + b.ph) % 1, on = p > 0.34 && p < 0.95; b.visible = on; b.position.set(b.x + 0.02 * Math.sin(k * 9), 0.05 + 0.6 * k, 0.05); b.scale.setScalar(0.6 + 0.6 * k); });
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.5 * Math.min(1, y / 0.6));
  } };
} });

// 100 ─ Firework: the fuse sizzles, the shell launches on a spark trail, bursts into a big shower of colour, a second ring
// and glitter crackle follow
def('firework', { name: 'Firework', group: 'section', dur: 3.2, emotion: 'launches, bursts', fit: [0.48, 0.46, 0.04], sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const tube = K.grp('launcher', [K.mesh(new T.CylinderGeometry(0.045, 0.05, 0.16, 32), M.gloss(0xd0302a, { roughness: 0.25 }), 'tube', [0, 0.08, 0]), ...[0.03, 0.13].map((y) => K.mesh(new T.CylinderGeometry(0.052, 0.052, 0.012, 32), M.metal(C.gold, 0.15), 'band', [0, y, 0])), K.mesh(new T.CylinderGeometry(0.04, 0.04, 0.004, 24), M.matte(0x1a1a1a, 0.9), 'mouth', [0, 0.161, 0])]);
  const fuse = K.mesh(K.tube([[0.045, 0.04, 0], [0.08, 0.05, 0.01], [0.1, 0.03, 0.02]], 0.004, 12, 6), M.gloss(0x5a4a3a), 'fuse');
  const fuseSp = K.sparks({ n: 24, seed: 100, c: [0xffd27a, 0xffffff], size: 0.02, v: 0.4, spread: 2, g: -0.6, life: 0.3, at: [0.1, 0.03, 0.02], k: 2 });
  const shell = K.glow(0xfff1c8, 0.07, 0);
  const trail = K.sparks({ n: 30, seed: 101, c: [0xffb84a, 0xffffff], size: 0.018, v: 0.25, spread: 0.4, g: -0.8, life: 0.4, dir: [0, -1, 0], at: [0, 0.2, 0] });
  const B = [0.42, 0.52, 0.6], cols = [[0xe5483d, 0xffd166, 0xff7ad9], [0x2f6fe0, 0x7fd6ff, 0xffffff], [0xffffff, 0xffe08a]];
  const bursts = B.map((b, i) => K.sparks({ n: i === 2 ? 40 : 90, seed: 102 + i, c: cols[i], size: i === 2 ? 0.016 : 0.03, v: i === 0 ? 1.1 : i === 1 ? 0.75 : 0.5, spread: 2, g: -0.35, life: 1.1, at: [0, 0.66, 0] }));
  const stars = K.bits({ n: 60, seed: 106, geo: new T.SphereGeometry(1, 8, 6), mat: [M.emit(0xe5483d, 1.6, 0xe5483d), M.emit(0x2f6fe0, 1.6, 0x2f6fe0), M.emit(0xf2b705, 1.6, 0xf2b705)], v: 0.95, spread: 2, g: -0.35, size: 0.011, life: 1.1, at: [0, 0.66, 0] });
  const flash = K.glow(0xfff1c8, 0.9, 0); flash.position.set(0, 0.66, 0);
  const lamp = K.light(0xffd27a, 0, 2, [0, 0.7, 0.2]);
  const smoke = K.puff({ n: 5, seed: 105, c: 0xb9b2aa, size: 0.12, up: 0.18, w: 0.2, life: 0.9, op: 0.5, at: [0, 0.17, 0] });
  tube.scale.setScalar(1.3); fuse.scale.setScalar(1.3);
  const root = K.grp('firework', [tube, fuse, fuseSp, shell, trail, ...bursts, stars, flash, lamp, smoke]);
  return { root, update(t, p, v) {
    fuseSp.at(p < 0.14 ? (t % 0.3) : -1);
    const fl = K.seg(p, 0.14, 0.42), sy = 0.22 + 0.44 * E.out(fl);
    shell.visible = fl > 0 && fl < 1; shell.position.set(0.01 * Math.sin(fl * 20), sy, 0); shell.material.opacity = 1;
    trail.position.set(0, sy - 0.2, 0); trail.at(fl > 0 && fl < 1 ? (t % 0.4) : -1);
    bursts.forEach((b, i) => b.at((p - B[i]) * 3.2)); stars.at((p - B[0]) * 3.2);
    const f = K.bump(p, 0.42, 0.5); flash.material.opacity = f; flash.scale.setScalar(1 + f); lamp.intensity = 4 * f + 1.5 * K.bump(p, 0.52, 0.6);
    smoke.at((p - 0.14) * 3.2); tube.scale.set(1.3, 1.3 * (1 - 0.08 * K.bump(p, 0.13, 0.2)), 1.3);
    if (f > 0.5) v.shake = [0.006 * Math.sin(t * 80), 0.004];
  } };
} });

})();
