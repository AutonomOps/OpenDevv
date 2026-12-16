// explainer-gl-sections-2.js: section starters 9-15 (bomb, controller, dumbbell, bolt, brain, mic, hourglass).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;

// 9 ─ Bomb: the fuse sizzles down, the shell trembles and glows, BOOM (flash, fireball, shards, shockwave, smoke), then it re-forms
def('bomb', { name: 'Bomb', group: 'section', dur: 3, emotion: 'fuse burns, explodes', fit: [0.64, 0.46, 0.12], sway: 0.22, build(K) {
  const { T, M, E } = K;
  const shellM = M.gloss(0x17181d, { roughness: 0.16, metalness: 0.25, emissive: new T.Color(0xff3a12), emissiveIntensity: 0 });
  const steel = M.metal(0x5d636d, 0.3);
  const cap = K.grp('cap', [K.mesh(new T.CylinderGeometry(0.075, 0.088, 0.08, 40), steel, 'cap-body'), K.mesh(new T.TorusGeometry(0.078, 0.012, 12, 40), steel, 'cap-rim', [0, 0.04, 0], [PI / 2, 0, 0])], [0.06, 0.56, 0]);
  cap.rotation.z = -0.22;
  const fc = K.curve([[0.075, 0.6, 0], [0.11, 0.68, 0.01], [0.18, 0.74, 0.02], [0.26, 0.74, 0.03], [0.31, 0.7, 0.03]]);
  const fuseGeo = new T.TubeGeometry(fc, 48, 0.012, 8, false), fuse = K.mesh(fuseGeo, M.matte(0xc9a46a, 0.85), 'fuse');
  const spark = K.sparks({ n: 70, seed: 31, c: [0xffd27a, 0xffffff, 0xff9a3c], size: 0.026, v: 0.55, spread: 2, g: -0.8, life: 0.32, delay: 2.4, k: 2 });
  const sGlow = K.glow(0xff9a3c, 0.32, 0.9), sLight = K.light(0xffa040, 1, 1.5);
  const body = K.grp('bomb', [K.mesh(new T.SphereGeometry(0.27, 64, 48), shellM, 'shell', [0, 0.3, 0]), cap, fuse, spark, sGlow, sLight]);
  const flash = K.glow(0xfff1c8, 3, 0); flash.position.set(0, 0.32, 0.1);
  const offs = [[0, 0, 0], [0.15, 0.1, 0], [-0.14, 0.06, 0.05], [0.05, 0.18, -0.05], [-0.06, -0.08, 0.04], [0.12, -0.06, -0.04]];
  const fire = offs.map(() => K.glow(0xff7a2a, 1, 0));
  const shards = K.bits({ n: 36, seed: 17, geo: new T.TetrahedronGeometry(1), mat: [M.gloss(0x17181d, { roughness: 0.2 })], v: 2.4, spread: 2, g: -2.5, size: 0.05, life: 1.1, spin: 14, at: [0, 0.3, 0] });
  const hot = K.sparks({ n: 80, seed: 19, c: [0xffb347, 0xffe08a, 0xff6a2a], size: 0.045, v: 2.8, spread: 2, g: -1.5, life: 0.8, at: [0, 0.3, 0] });
  const wave = K.ring(0xffc46b, { r0: 0.2, r1: 1.3, op: 0.8 }); wave.position.y = 0.01;
  const smoke = K.puff({ n: 10, seed: 23, c: 0x6f6a64, size: 0.4, up: 0.6, w: 0.9, life: 1.8, op: 0.6, at: [0, 0.3, 0], delay: 0.15 });
  const boom = K.light(0xffa040, 0, 4, [0, 0.35, 0.3]);
  const root = K.grp('bomb-root', [body, flash, ...fire, shards, hot, wave, smoke, boom]);
  const total = fuseGeo.index.count, per = 8 * 6;
  return { root, update(t, p, v) {
    const D = 3, B = 0.45, burn = K.seg(p, 0.04, B), regrow = E.out(K.seg(p, 0.86, 1));
    const frac = p < B ? 1 - burn : p < 0.86 ? 0 : regrow;
    fuseGeo.setDrawRange(0, Math.min(total, Math.round(frac * 48) * per));
    const bp = fc.getPointAt(Math.max(0.001, Math.min(0.999, frac)));
    const alive = (p < B || p > 0.9) && frac > 0.02;
    [spark, sGlow, sLight].forEach((o) => o.position.copy(bp));
    spark.at(alive ? (t % 2.6) : -1); spark.visible = alive;
    const fl = 0.8 + 0.2 * Math.sin(t * 31) * Math.sin(t * 17);
    sGlow.material.opacity = alive ? 0.9 * fl : 0; sLight.intensity = alive ? 1.3 * fl : 0;
    const tense = E.in(K.seg(p, 0.1, B));
    body.position.set(0.012 * tense * Math.sin(t * 70), 0.008 * tense * Math.cos(t * 63), 0);
    let s = 1 + 0.07 * tense * (0.6 + 0.4 * Math.sin(t * 24)) + 0.15 * E.in(K.seg(p, B - 0.03, B));
    if (p >= B && p < 0.86) s = 0.001; else if (p >= 0.86) s = Math.max(0.001, E.back(K.seg(p, 0.86, 1), 2));
    body.scale.setScalar(s);
    shellM.emissiveIntensity = 0.22 * E.in(K.seg(p, 0.25, B)) * (0.7 + 0.3 * Math.sin(t * 20)) * (p < B ? 1 : 0);
    if (v.shadow) v.shadow.material.opacity = 0.5 * Math.min(1, s);
    const a = (p - B) * D;
    const fk = a / 0.35; flash.material.opacity = a >= 0 && fk < 1 ? Math.pow(1 - fk, 1.5) : 0; flash.scale.setScalar(1.5 + 2.5 * E.out(fk));
    fire.forEach((f, i) => { const k = (a - i * 0.03) / 0.9, on = k > 0 && k < 1; f.visible = on; if (!on) return; const o = offs[i]; f.position.set(o[0] * (1 + 2 * k), 0.3 + o[1] * (1 + 2 * k) + 0.25 * k, o[2]); f.scale.setScalar(0.35 + 0.9 * E.out(k)); f.material.opacity = 0.9 * Math.pow(1 - k, 1.3); f.material.color.setHSL(0.07 - 0.04 * k, 1, 0.55 - 0.15 * k); });
    shards.at(a); hot.at(a); wave.at(a / 0.7); smoke.at(a);
    boom.intensity = a >= 0 && a < 0.8 ? 10 * Math.pow(1 - a / 0.8, 2) : 0;
    const sh = a >= 0 && a < 0.6 ? 0.05 * Math.pow(1 - a / 0.6, 2) : 0;
    if (sh > 0) v.shake = [sh * Math.sin(t * 95), sh * Math.cos(t * 83)];
  } };
} });

// 10 ─ Game controller: a combo of button presses, D-pad and sticks, a rumble, then a happy hop with sparkles
def('controller', { name: 'Game controller', group: 'section', dur: 2.6, emotion: 'combo, rumble', fit: [0.62, 0.5, 0.2], yaw: -0.2, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const shape = K.path('M -0.26 0.2 L 0.26 0.2 Q 0.38 0.2 0.42 0.08 L 0.47 -0.12 Q 0.5 -0.26 0.4 -0.3 Q 0.32 -0.32 0.26 -0.22 L 0.18 -0.1 L -0.18 -0.1 L -0.26 -0.22 Q -0.32 -0.32 -0.4 -0.3 Q -0.5 -0.26 -0.47 -0.12 L -0.42 0.08 Q -0.38 0.2 -0.26 0.2 Z');
  const shell = K.mesh(K.ext(shape, 0.14, 0.045, 6, 24), M.gloss(0xf3f0ea, { roughness: 0.24 }), 'shell');
  const face = (x, y, dz = 0) => [x, y + 0.06, 0.072 + dz];
  const dark = M.gloss(0x26262b, { roughness: 0.3 });
  const cols = [C.yellow, C.red, C.green, C.blue], at = [[0.27, 0.13], [0.33, 0.07], [0.27, 0.01], [0.21, 0.07]];
  const bm = cols.map((c) => M.gloss(c, { emissive: new T.Color(c), emissiveIntensity: 0 }));
  const btns = at.map((q, i) => K.mesh(new T.SphereGeometry(0.031, 24, 12, 0, PI * 2, 0, PI / 2), bm[i], 'button', face(q[0], q[1]), [PI / 2, 0, 0], [1, 0.6, 1]));
  const dpad = K.grp('dpad', [K.mesh(K.box(0.11, 0.036, 0.03, 0.008), dark, 'dpad-h'), K.mesh(K.box(0.036, 0.11, 0.03, 0.008), dark, 'dpad-v')]); dpad.position.set(...face(-0.27, 0.07, 0.005));
  const stick = (x) => { const s = K.grp('stick', [K.mesh(new T.CylinderGeometry(0.02, 0.022, 0.05, 20), dark, 'stem', [0, 0, 0.025], [PI / 2, 0, 0]), K.mesh(new T.CylinderGeometry(0.044, 0.04, 0.022, 32), dark, 'cap', [0, 0, 0.055], [PI / 2, 0, 0])]); s.position.set(...face(x, -0.06)); return s; };
  const sl = stick(-0.12), sr = stick(0.12);
  const rings = [-0.12, 0.12].map((x) => K.mesh(new T.TorusGeometry(0.05, 0.009, 10, 40), dark, 'stick-well', face(x, -0.06, 0.002)));
  const homeM = M.emit(0x5aa2ff, 0.8, 0x10203a), home = K.mesh(new T.TorusGeometry(0.022, 0.007, 10, 32), homeM, 'home', face(0, 0.1, 0.004));
  const bumpers = [-1, 1].map((s) => K.mesh(K.box(0.17, 0.05, 0.08, 0.022), dark, 'bumper', [s * 0.27, 0.27, -0.01], [0, 0, s * -0.12]));
  const pad = K.grp('controller', [shell, ...btns, dpad, sl, sr, ...rings, home, ...bumpers]);
  pad.rotation.x = -0.5; pad.position.y = 0.5;
  const stars = K.sparks({ n: 40, seed: 41, c: [0xffd166, 0x6fb3ff, 0xff8a7a, 0x7be3a6], size: 0.045, v: 1.4, spread: 1.6, g: -1.6, life: 0.9, at: [0, 0.62, 0.05] });
  const root = K.grp('controller-root', [pad, stars]);
  const seq = [[0.1, 0], [0.17, 1], [0.24, 3], [0.31, 2], [0.38, 1]];
  return { root, update(t, p, v) {
    const pr = [0, 0, 0, 0]; seq.forEach(([a, i]) => { pr[i] = Math.max(pr[i], K.bump(p, a, a + 0.07)); });
    btns.forEach((b, i) => { b.position.z = 0.072 - 0.012 * pr[i]; bm[i].emissiveIntensity = 1.5 * pr[i] + 0.6 * K.bump(p, 0.74, 0.98); });
    dpad.rotation.set(-0.25 * K.bump(p, 0.5, 0.58), 0.25 * K.bump(p, 0.42, 0.5), 0);
    const w = K.bump(p, 0.2, 0.64); sl.rotation.set(0.35 * w * Math.sin(t * 9), 0.35 * w * Math.cos(t * 9), 0); sr.rotation.set(0.3 * w * Math.cos(t * 7), -0.3 * w * Math.sin(t * 7), 0);
    const rum = K.bump(p, 0.6, 0.74), hop = K.bump(p, 0.74, 0.9);
    pad.position.set(0.012 * rum * Math.sin(t * 80), 0.5 + 0.1 * hop, 0);
    pad.rotation.set(-0.5 - 0.15 * hop, 0.3 * K.wob(p, 0.74, 1, 2), 0.04 * rum * Math.sin(t * 67));
    homeM.emissiveIntensity = 0.8 + 2.4 * K.bump(p, 0.7, 0.98) + 0.2 * Math.sin(t * 3);
    stars.at((p - 0.76) * 2.6);
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.25 * hop);
  } };
} });

// 11 ─ Dumbbell: two reps (dip, drive up, strain at the top, controlled lower, thud), the plates lag behind
def('dumbbell', { name: 'Dumbbell', group: 'section', dur: 2.8, emotion: 'lifts reps', fit: [0.62, 0.42, 0.14], yaw: -0.5, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const chrome = M.metal(C.chrome, 0.12), red = M.gloss(C.red, { roughness: 0.3, flatShading: true }), dark = M.gloss(0x1d1a17, { roughness: 0.35, flatShading: true });
  const bar = K.grp('dumbbell', [K.mesh(new T.CylinderGeometry(0.028, 0.028, 0.5, 32), chrome, 'handle', null, [0, 0, PI / 2])]);
  for (let i = -2; i <= 2; i++) bar.add(K.mesh(new T.TorusGeometry(0.029, 0.004, 8, 32), chrome, 'knurl', [i * 0.035, 0, 0], [0, PI / 2, 0]));
  const side = (s) => K.grp('weights', [
    K.mesh(new T.CylinderGeometry(0.17, 0.17, 0.09, 6), red, 'plate', [s * 0.19, 0, 0], [PI / 6, 0, PI / 2]),
    K.mesh(new T.CylinderGeometry(0.14, 0.14, 0.07, 6), dark, 'plate', [s * 0.27, 0, 0], [PI / 6, 0, PI / 2]),
    K.mesh(new T.CylinderGeometry(0.05, 0.05, 0.05, 32), chrome, 'collar', [s * 0.13, 0, 0], [0, 0, PI / 2]),
    K.mesh(new T.CylinderGeometry(0.062, 0.062, 0.02, 32), chrome, 'end-cap', [s * 0.315, 0, 0], [0, 0, PI / 2])]);
  const L = side(-1), R = side(1); bar.add(L, R);
  const dust = K.puff({ n: 6, seed: 5, c: 0x8f8a84, size: 0.18, up: 0.12, w: 0.9, life: 0.8, op: 0.35 });
  const ring1 = K.ring(0xffffff, { r0: 0.2, r1: 0.7, op: 0.45 }), ring2 = K.ring(0xffffff, { r0: 0.2, r1: 0.8, op: 0.55 });
  const tw = [K.star(0xfff1c0, 0.2, 0), K.star(0xfff1c0, 0.16, 0)];
  const root = K.grp('dumbbell-root', [bar, dust, ring1, ring2, ...tw]);
  const rep = (p, a, b) => { const k = K.seg(p, a, b); return k <= 0 || k >= 1 ? 0 : k < 0.42 ? E.out(k / 0.42) : k < 0.58 ? 1 : 1 - E.in((k - 0.58) / 0.42); };
  const h = (p) => rep(p, 0.08, 0.48) + rep(p, 0.5, 0.9);
  return { root, update(t, p, v) {
    const y = h(p), vel = (h(Math.min(1, p + 0.01)) - h(Math.max(0, p - 0.01))) / 0.02;
    const top = K.bump(p, 0.25, 0.3) + K.bump(p, 0.67, 0.72);
    bar.position.set(0, 0.17 + 0.32 * y - 0.012 * (K.bump(p, 0, 0.08) + K.bump(p, 0.47, 0.51)), 0);
    bar.rotation.set(0, 0, 0.45 * y + 0.01 * top * Math.sin(t * 60));
    L.rotation.x = R.rotation.x = -0.05 * vel;
    const land = K.bump(p, 0.47, 0.52) + K.bump(p, 0.89, 0.95); bar.scale.set(1, 1 - 0.06 * land, 1);
    dust.at((p - 0.47) * 2.8); ring1.at(K.seg(p, 0.47, 0.62)); ring2.at(K.seg(p, 0.89, 1));
    tw.forEach((s, i) => { s.position.set(i ? 0.34 : -0.34, bar.position.y + 0.12, 0.1); s.material.opacity = K.bump(p, 0.66 + i * 0.04, 0.78 + i * 0.04); s.material.rotation = t; });
    if (v.shadow) { const k = 1 - 0.5 * y; v.shadow.scale.setScalar(k); v.shadow.material.opacity = 0.5 * k; }
  } };
} });

// 12 ─ Lightning bolt: crackles while it charges, flashes white-hot, arcs to the ground, aftershocks, hums
def('bolt', { name: 'Lightning bolt', group: 'section', dur: 2.4, emotion: 'strikes', fit: [0.62, 0.5, 0.08], sway: 0.24, build(K) {
  const { T, M, C, E } = K;
  const boltM = M.gloss(C.yellow, { emissive: new T.Color(0xffb800), emissiveIntensity: 0.25, roughness: 0.22 });
  const bolt = K.mesh(K.ext(K.path('M 0.07 0.45 L -0.17 -0.02 L -0.01 -0.02 L -0.09 -0.45 L 0.19 0.08 L 0.03 0.08 L 0.15 0.45 Z'), 0.1, 0.022, 4, 4), boltM, 'bolt');
  const holder = K.grp('bolt', [bolt], [0, 0.5, 0]);
  const outline = [[0.07, 0.95], [-0.17, 0.48], [-0.01, 0.48], [-0.09, 0.05], [0.19, 0.58], [0.03, 0.58], [0.15, 0.95]].map((q) => [q[0] - 0.01, q[1]]);
  const N = 200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
  const arcs = new T.Points(g, new T.PointsMaterial({ size: 0.024, map: K.dotTex(), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); arcs.frustumCulled = false; arcs.name = 'arcs';
  const drawArcs = (seed, amt, strike) => {
    const r = K.rng(seed), nA = 5, per = N / nA; let i = 0;
    for (let a = 0; a < nA; a++) {
      let x, y, dx, dy;
      if (strike) { x = -0.1; y = 0.06; const th = -PI / 2 + (r() - 0.5) * 2.4; dx = Math.cos(th) * 1.4; dy = Math.sin(th) * 0.35; }
      else { const q = outline[Math.floor(r() * outline.length)]; x = q[0]; y = q[1]; const th = r() * PI * 2; dx = Math.cos(th); dy = Math.sin(th); }
      for (let j = 0; j < per; j++, i++) {
        x += (dx + (r() - 0.5) * 2) * 0.011; y += (dy + (r() - 0.5) * 2) * 0.011; if (strike && y < 0.005) y = 0.005;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = 0.03;
        const f = amt * Math.pow(1 - j / per, strike ? 0.6 : 1.4) * 1.5; col[i * 3] = 0.75 * f; col[i * 3 + 1] = 0.88 * f; col[i * 3 + 2] = f;
      }
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
  };
  const glow = K.glow(0xffd23a, 1.8, 0); glow.position.set(0, 0.5, -0.05);
  const flash = K.glow(0xffffff, 2.6, 0); flash.position.set(0, 0.5, 0.05);
  const wave = K.ring(0xbfe0ff, { r0: 0.05, r1: 0.8, op: 0.9, at: [-0.1, 0.005, 0] });
  const sp = K.sparks({ n: 50, seed: 51, c: [0xffffff, 0xbfe0ff, 0xffe08a], size: 0.035, v: 1.8, spread: 1.1, life: 0.6, at: [-0.1, 0.03, 0] });
  const lamp = K.light(0xcfe6ff, 0, 3, [0, 0.4, 0.3]);
  const root = K.grp('bolt-root', [holder, arcs, glow, flash, wave, sp, lamp]);
  return { root, update(t, p, v) {
    const S = 0.3, D = 2.4, a = (p - S) * D;
    const charge = E.in(K.seg(p, 0.02, S)), strike = a >= 0 && a < 0.45;
    const after = Math.max(K.bump(p, 0.5, 0.56), 0.7 * K.bump(p, 0.62, 0.67));
    const hit = a >= 0 ? Math.exp(-a * 6) : 0;
    holder.position.set(0.006 * charge * Math.sin(t * 70), 0.5 + 0.04 * K.bump(p, 0.22, S) - 0.03 * K.bump(p, S, S + 0.06), 0);
    K.sq(holder, 1 + 0.08 * K.bump(p, S, S + 0.07));
    boltM.emissiveIntensity = (p < S ? 0.25 - 0.15 * charge + 0.6 * charge * (0.5 + 0.5 * Math.sin(t * 17)) : 0.25 + 3.2 * hit + 1.5 * after) * (1 + 0.06 * Math.sin(t * 5));
    glow.material.opacity = 0.25 + 0.6 * hit + 0.4 * after + 0.1 * Math.sin(t * 3);
    flash.material.opacity = hit * 0.9; flash.scale.setScalar(1.6 + 1.6 * (1 - hit));
    if (p < S && charge > 0.05) { arcs.visible = true; drawArcs(Math.floor(t * 24) + 7, 0.4 + 0.8 * charge, false); }
    else if (strike || after > 0.2) { arcs.visible = true; drawArcs(Math.floor(t * 30) + 99, strike ? 1.2 * (1 - a / 0.45) + 0.3 : after, true); }
    else arcs.visible = false;
    wave.at(a / 0.5); sp.at(a); lamp.intensity = 6 * hit + 2 * after;
    const sh = 0.035 * hit; if (sh > 0.001) v.shake = [sh * Math.sin(t * 90), sh * Math.cos(t * 70)];
  } };
} });

// 13 ─ Brain: inhales, signals race along the folds, an "aha" flash, then calm pulses
def('brain', { name: 'Brain', group: 'section', dur: 2.8, emotion: 'neurons fire', fit: [0.56, 0.5, 0.16], yaw: -0.75, sway: 0.3, build(K) {
  const { T, M, E } = K;
  const brainM = M.gloss(0xef93ab, { roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18, emissive: new T.Color(0xff6fa0), emissiveIntensity: 0, sheen: 0.6, sheenColor: new T.Color(0xffd0dc) });
  const hemiGeo = (s) => {
    const g = new T.SphereGeometry(1, 128, 96), P = g.attributes.position, v = new T.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).normalize();
      const f = Math.sin(9 * v.y + 2.6 * Math.sin(7 * v.z + s) + 1.8 * Math.sin(6 * v.x)) * Math.sin(8 * v.z + 2.2 * Math.sin(6 * v.y + 1.1));
      const r = 1 + 0.075 * Math.pow(Math.min(1, Math.abs(f) * 3.2), 0.6) - 0.04;
      v.multiplyScalar(r); if (v.x * s < -0.3) v.x = -0.3 * s;
      P.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); return g;
  };
  const hemis = [-1, 1].map((s) => K.mesh(hemiGeo(s), brainM, 'hemisphere', [s * 0.06, 0.52, 0], null, [0.15, 0.19, 0.27]));
  const cg = new T.SphereGeometry(1, 64, 48); { const P = cg.attributes.position, v = new T.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); v.multiplyScalar(1 + 0.06 * Math.abs(Math.sin(26 * v.y))); P.setXYZ(i, v.x, v.y, v.z); } cg.computeVertexNormals(); }
  const cere = K.mesh(cg, M.gloss(0xe07c98, { roughness: 0.45, clearcoat: 0.6 }), 'cerebellum', [0, 0.38, -0.17], null, [0.14, 0.08, 0.1]);
  const stem = K.mesh(new T.CylinderGeometry(0.035, 0.028, 0.18, 24), M.gloss(0xd46f8b, { roughness: 0.4 }), 'stem', [0, 0.27, -0.09], [0.35, 0, 0]);
  const body = K.grp('brain', [...hemis, cere, stem]);
  const rr = K.rng(77), paths = [];
  for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1; const mk = () => new T.Vector3(s * (0.3 + rr() * 0.7), 0.1 + rr() * 0.9, rr() * 2 - 1).normalize(); paths.push({ s, a: mk(), b: mk(), off: rr(), sp: 0.5 + rr() * 0.7 }); }
  const TR = 6, N = paths.length * TR, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
  const pulses = new T.Points(g, new T.PointsMaterial({ size: 0.04, map: K.dotTex(), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); pulses.frustumCulled = false; pulses.name = 'signals';
  const w = new T.Vector3(), cols = [new T.Color(0x9fe7ff), new T.Color(0xfff2a8), new T.Color(0xffffff)];
  const place = (pa, u, out) => { w.copy(pa.a).lerp(pa.b, u).normalize(); out[0] = pa.s * 0.06 + w.x * 0.15 * 1.1; out[1] = 0.52 + w.y * 0.19 * 1.1; out[2] = w.z * 0.27 * 1.1; };
  const glow = K.glow(0xff8ab4, 1.5, 0); glow.position.set(0, 0.55, -0.12);
  const zap = K.sparks({ n: 36, seed: 61, c: [0xfff2a8, 0x9fe7ff, 0xffffff], size: 0.035, v: 1.3, spread: 0.9, g: -0.8, life: 0.7, at: [0, 0.74, 0] });
  const root = K.grp('brain-root', [body, pulses, glow, zap]);
  const q = [0, 0, 0];
  return { root, update(t, p) {
    const fire = E.sm(K.seg(p, 0.12, 0.45)) * (1 - 0.6 * E.sm(K.seg(p, 0.85, 1))), aha = K.bump(p, 0.52, 0.66);
    K.sq(body, 1 - 0.035 * K.bump(p, 0, 0.14) + 0.05 * aha);
    brainM.emissiveIntensity = 0.32 * aha + 0.06 * fire;
    paths.forEach((pa, i) => {
      const speed = pa.sp * (0.35 + 1.6 * fire), u0 = (t * speed + pa.off) % 1, on = i < 6 ? 1 : fire;
      for (let j = 0; j < TR; j++) {
        const u = Math.max(0, u0 - j * 0.035), k = (i * TR + j) * 3; place(pa, u, q); pos[k] = q[0]; pos[k + 1] = q[1]; pos[k + 2] = q[2];
        const c = cols[i % 3], f = on * (0.35 + 1.4 * fire + 1.2 * aha) * Math.pow(1 - j / TR, 1.6) * Math.sin(PI * Math.min(1, u0 * 1.2));
        col[k] = c.r * f; col[k + 1] = c.g * f; col[k + 2] = c.b * f;
      }
    });
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    glow.material.opacity = 0.15 + 0.35 * fire + 0.7 * aha; zap.at((p - 0.52) * 2.8);
  } };
} });

// 14 ─ Microphone: tap-tap, the ON AIR light comes on, sound waves ripple out on the beat
def('mic', { name: 'Microphone', group: 'section', dur: 2.6, emotion: 'goes on air', fit: [0.6, 0.5, 0.12], yaw: -0.3, sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const grille = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#cfd4db'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e2126'; for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 ? 5 : 0; x < w; x += 10) { g.beginPath(); g.arc(x, y, 3.3, 0, PI * 2); g.fill(); } });
  grille.wrapS = grille.wrapT = T.RepeatWrapping; grille.repeat.set(5, 2.5);
  const chrome = M.metal(C.chrome, 0.12), black = M.gloss(0x141416, { roughness: 0.22 });
  const head = K.mesh(new T.SphereGeometry(0.15, 64, 48), new T.MeshPhysicalMaterial({ name: 'grille', map: grille, metalness: 0.9, roughness: 0.32, clearcoat: 0.3 }), 'grille', [0, 0.72, 0], null, [1, 1.2, 1]);
  const band = K.mesh(new T.TorusGeometry(0.152, 0.017, 16, 64), chrome, 'band', [0, 0.69, 0], [PI / 2, 0, 0]);
  const airM = M.emit(0xff2a1a, 0, 0x3a0a06), air = K.mesh(new T.SphereGeometry(0.016, 16, 12), airM, 'on-air', [0, 0.69, 0.168]);
  const airGlow = K.glow(0xff3a2a, 0.35, 0); airGlow.position.set(0, 0.69, 0.18);
  const handle = K.mesh(K.lathe([0, 0.2, 0.05, 0.2, 0.056, 0.24, 0.07, 0.5, 0.08, 0.55, 0.062, 0.585, 0, 0.585], 48, 30), black, 'body');
  const collar = K.mesh(new T.TorusGeometry(0.071, 0.008, 10, 48), chrome, 'collar', [0, 0.5, 0], [PI / 2, 0, 0]);
  const mic = K.grp('mic', [head, band, air, airGlow, handle, collar]);
  const stand = K.grp('stand', [K.mesh(K.lathe([0, 0, 0.17, 0, 0.18, 0.016, 0.16, 0.04, 0, 0.046], 48), black, 'base'), K.mesh(new T.CylinderGeometry(0.016, 0.016, 0.17, 16), chrome, 'pole', [0, 0.12, 0])]);
  const waveM = [], waves = [];
  [0.25, 0.33, 0.41].forEach((r, i) => [1, -1].forEach((s) => { const m = M.add(0xffe2b0, 0); waveM.push([m, i]); const a = K.mesh(new T.TorusGeometry(r, 0.012, 8, 48, 1.1), m, 'sound-wave', [0, 0.72, 0], [0, 0, s > 0 ? -0.55 : PI - 0.55]); waves.push(a); }));
  const root = K.grp('mic-root', [stand, mic, ...waves]);
  const beats = [0.22, 0.38, 0.54, 0.7];
  return { root, update(t, p) {
    const tap = K.bump(p, 0.02, 0.07) + K.bump(p, 0.08, 0.13);
    const on = E.out(K.seg(p, 0.15, 0.2)), beat = beats.reduce((m, b) => Math.max(m, K.bump(p, b, b + 0.08)), 0);
    mic.rotation.x = 0.08 * tap; mic.scale.setScalar(1 + 0.035 * beat); mic.position.y = -0.01 * tap;
    airM.emissiveIntensity = on * (2.4 + 0.6 * Math.sin(t * 4)); airGlow.material.opacity = on * 0.8;
    waveM.forEach(([m, i]) => { m.opacity = beats.reduce((s, b) => Math.max(s, K.bump(p, b + i * 0.045, b + i * 0.045 + 0.14)), 0) * 0.9; });
  } };
} });

// 15 ─ Hourglass: tips back, lifts and flips with an overshoot; the sand slides down to the neck, a crater opens on
// top while a real cone of sand builds below (volume kept, ~32° angle of repose), grains hop off the peak
def('hourglass', { name: 'Hourglass', group: 'section', dur: 3.6, emotion: 'flips, sand pours', fit: [0.6, 0.5, 0.1], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x5a2f17, { roughness: 0.3, clearcoat: 0.8 }), gold = M.metal(C.gold, 0.16);
  const grainTex = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#d9a75e'; g.fillRect(0, 0, w, h); const r = K.rng(9); for (let i = 0; i < 3200; i++) { const s = r(); g.fillStyle = s < 0.3 ? 'rgba(255,236,196,0.65)' : s < 0.62 ? 'rgba(140,88,36,0.45)' : 'rgba(232,180,104,0.7)'; g.fillRect(r() * w, r() * h, 1.5 + r(), 1.5 + r()); } });
  grainTex.wrapS = grainTex.wrapT = T.RepeatWrapping; grainTex.repeat.set(4, 3);
  const sandM = new T.MeshPhysicalMaterial({ name: 'sand', color: 0xffffff, map: grainTex, roughness: 0.86, metalness: 0, sheen: 0.5, sheenColor: new T.Color(0xffe2a8), side: T.DoubleSide });
  // One bulb shape for the glass and the sand: neck at y = 0.5, caps at 0.07 and 0.93 (frame coordinates).
  const Ro = (y) => { const u = Math.min(1, Math.abs(y - 0.5) / 0.43); return u <= 0.78 ? 0.021 + 0.164 * Math.pow(Math.sin((u / 0.78) * PI / 2), 1.5) : 0.185 - 0.05 * Math.pow((u - 0.78) / 0.22, 2); };
  const Ri = (y) => Math.max(0.006, Ro(y) - 0.007);
  const gp = []; for (let i = 0; i <= 96; i++) { const y = 0.07 + (0.86 * i) / 96; gp.push(new T.Vector2(Ro(y), y)); }
  const glass = K.mesh(new T.LatheGeometry(gp, 72), M.glass(0xffffff, { opacity: 0.16 }), 'glass'); glass.renderOrder = 2;
  const disc = (y) => K.mesh(K.lathe([0, -0.035, 0.24, -0.035, 0.252, -0.018, 0.252, 0.018, 0.24, 0.035, 0, 0.035], 64), wood, 'cap', [0, y, 0]);
  const posts = [90, 210, 330].map((a) => K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.86, 16), gold, 'post', [0.205 * Math.cos((a * PI) / 180), 0.5, 0.205 * Math.sin((a * PI) / 180)]));
  // Sand volumes: cumulative volume of the inner bulb, then the three shapes the sand takes.
  const Y0 = 0.078, Y1 = 0.922, NECK = 0.497, TR = 0.62, N = 700, dy = (Y1 - Y0) / N, CUM = [0];
  for (let i = 1; i <= N; i++) { const ya = Y0 + (i - 1) * dy, yb = ya + dy; CUM.push(CUM[i - 1] + PI * 0.5 * (Ri(ya) * Ri(ya) + Ri(yb) * Ri(yb)) * dy); }
  const cum = (y) => { const f = Math.max(0, Math.min(N, (y - Y0) / dy)), i = Math.floor(f); return i >= N ? CUM[N] : CUM[i] + (CUM[i + 1] - CUM[i]) * (f - i); };
  const vol = (a, b) => cum(b) - cum(a);
  const moundA = (h) => { const ap = Math.min(NECK - 0.01, h + Ri(h) * TR); return { h, ap, V: vol(Y0, h) + PI * Ri(h) * Ri(h) * (ap - h) / 3 }; };
  const funnelA = (L) => { const c = Math.min(NECK, L + Ri(L) * TR * 0.75); return { L, c, V: vol(L, NECK) - PI * Ri(L) * Ri(L) * (c - L) / 3 }; };
  const pileB = (e) => { const a = Math.max(0.515, e - Ri(e) * TR); return { e, a, V: vol(e, Y1) + PI * Ri(e) * Ri(e) * (e - a) / 3 }; };
  const solve = (fn, lo, hi, V, inc) => { for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if ((fn(m).V < V) === inc) lo = m; else hi = m; } return fn((lo + hi) / 2); };
  const NW = 16, wall = (a, b) => { const o = []; for (let i = 0; i <= NW; i++) { const y = a + ((b - a) * i) / NW; o.push([Ri(y), y]); } return o; };
  const M0 = moundA(0.24), V0 = M0.V, F0 = solve(funnelA, Y0, NECK, V0, false), VTH = (PI * Math.pow(Ri(Y1), 3) * TR) / 3;
  const P_M = [[0, Y0], ...wall(Y0, M0.h), [0, M0.ap]], P_F = [[0, F0.c], ...wall(F0.L, NECK), [0, NECK]];
  const sandA = K.mesh(new T.BufferGeometry(), sandM, 'sand-top'), sandB = K.mesh(new T.BufferGeometry(), sandM, 'sand-pile');
  const setLathe = (m, pts) => { m.geometry.dispose(); m.geometry = pts ? new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(Math.max(0, r), y)), 60) : new T.BufferGeometry(); m.visible = !!pts; };
  const dashTex = K.canvasTex(32, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const r = K.rng(4); for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.55 + 0.45 * r()) + ')'; g.beginPath(); g.arc(w / 2 + (r() - 0.5) * 10, r() * h, 2 + r() * 2.5, 0, PI * 2); g.fill(); } });
  dashTex.wrapS = dashTex.wrapT = T.RepeatWrapping; dashTex.repeat.set(1, 5);
  const streamM = new T.MeshStandardMaterial({ name: 'sand-stream', color: 0xe2ad62, roughness: 0.8, alphaMap: dashTex, transparent: true, depthWrite: false });
  const stream = K.mesh(new T.CylinderGeometry(0.0078, 0.0078, 1, 10, 1, true).translate(0, 0.5, 0), streamM, 'stream');
  const core = K.mesh(new T.CylinderGeometry(0.0034, 0.0034, 1, 8, 1, true).translate(0, 0.5, 0), sandM, 'stream-core');
  const gg = new T.SphereGeometry(0.0065, 8, 6), grains = [0, 1, 2, 3, 4, 5, 6].map(() => K.mesh(gg, sandM, 'grain'));
  const frame = K.grp('frame', [disc(0.035), disc(0.965), ...posts, sandA, sandB, stream, core, ...grains, glass], [0, -0.5, 0]);
  const flip = K.grp('hourglass', [frame], [0, 0.5, 0]);
  const glint = K.sweep(0xffffff, 0.35), tw = K.star(0xfff1c0, 0.2, 0);
  const root = K.grp('hourglass-root', [flip, glint, tw]);
  let lastKey = '', apex = Y1;
  return { root, update(t, p, v) {
    const tip = K.bump(p, 0, 0.07), fl = E.back(K.seg(p, 0.05, 0.3), 1.15), lift = K.bump(p, 0, 0.34), land = K.bump(p, 0.3, 0.36);
    flip.rotation.z = PI * fl - 0.08 * tip; flip.position.y = 0.5 + 0.09 * lift; flip.scale.set(1 + 0.02 * land, 1 - 0.035 * land, 1 + 0.02 * land);
    const s = E.io(K.seg(p, 0.17, 0.31)), q = K.seg(p, 0.33, 0.95), key = s.toFixed(3) + '|' + q.toFixed(4);
    if (key !== lastKey) {
      lastKey = key;
      if (s < 1) setLathe(sandA, P_M.map((a, i) => [K.lerp(a[0], P_F[i][0], s), K.lerp(a[1], P_F[i][1], s)]));
      else { const Vt = (1 - q) * V0; if (Vt < V0 * 0.004) setLathe(sandA, null); else { const f = solve(funnelA, Y0, NECK, Vt, false); setLathe(sandA, [[0, f.c], ...wall(f.L, NECK), [0, NECK]]); } }
      const Vb = q * V0;
      if (Vb <= 1e-7) { setLathe(sandB, null); apex = Y1; }
      else if (Vb < VTH) { const rc = Math.cbrt((3 * Vb) / (PI * TR)); apex = Y1 - rc * TR; setLathe(sandB, [[0, apex], [rc, Y1], [0, Y1]]); }
      else { const P = solve(pileB, 0.515, Y1, Vb, false); apex = P.a; setLathe(sandB, [[0, P.a], ...wall(P.e, Y1), [0, Y1]]); }
    }
    const flowing = p > 0.32 && p < 0.965;
    stream.visible = core.visible = flowing;
    if (flowing) { const len = Math.max(0.001, apex - NECK); [stream, core].forEach((m) => { m.position.set(0.0008 * Math.sin(t * 50), NECK, 0); m.scale.set(1, len, 1); }); dashTex.offset.y = -t * 3.2; }
    grains.forEach((g, i) => {
      const on = flowing && q > 0.02; g.visible = on; if (!on) return;
      const ph = (t * 2.6 + i / grains.length) % 1, ang = i * 2.4 + Math.floor(t * 2.6 + i / grains.length) * 1.7, d = 0.012 + 0.05 * ph;
      g.position.set(Math.cos(ang) * d, apex + d * TR * 0.9 - 0.12 * ph * (1 - ph), Math.sin(ang) * d); g.scale.setScalar(1 - ph * 0.6);
    });
    glint.at(K.seg(p, 0.3, 0.44), [-0.22, 0.86, 0.22], [0.22, 0.14, 0.22]);
    tw.position.set(0.17, 0.84, 0.16); tw.material.opacity = K.bump(p, 0.9, 1); tw.material.rotation = t;
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.2 * lift);
  } };
} });
})();
