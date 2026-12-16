// explainer-gl-sections-3.js: section starters 16-25 (catalog 16-25): lamp, candle, campfire, flashlight, lighthouse,
// telescope, microscope, map, globe, book.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const rod = (K, a, b, r, mat, name) => { const { T } = K; const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), L = d.length(); const g = new T.CylinderGeometry(r, r, 1, 16); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'rod'); m.position.copy(A); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.scale.set(1, L, 1); return m; };
const ramp = (K, stops) => K.canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const radial = (K, inner, outer) => K.canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
const beamMat = (K, c, tex) => new K.T.MeshBasicMaterial({ name: 'beam', color: c, alphaMap: tex, transparent: true, opacity: 0, depthWrite: false, side: K.T.DoubleSide });
const alongX = (g, x) => { g.rotateZ(-PI / 2); g.translate(x, 0, 0); return g; };

// 16 ─ Oil lamp: an ember glows on the wick and smoke curls; it catches, the flame blooms with a flare, warm light
// washes over the brass and embers drift up
def('lamp', { name: 'Oil lamp', group: 'section', dur: 3, emotion: 'wick catches, flame blooms', fit: [0.6, 0.36, 0.14], yaw: -0.5, sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const brass = M.metal(C.brass, 0.16), deep = M.metal(0x7a5320, 0.28), gold = M.metal(C.gold, 0.1);
  const body = K.mesh(K.lathe([0, 0.11, 0.1, 0.11, 0.17, 0.14, 0.215, 0.2, 0.226, 0.26, 0.206, 0.32, 0.15, 0.36, 0.075, 0.378, 0, 0.382], 72, 40), brass, 'body');
  const foot = K.mesh(K.lathe([0, 0, 0.13, 0, 0.136, 0.02, 0.1, 0.05, 0.072, 0.115, 0, 0.115], 64, 24), deep, 'foot');
  const lid = K.mesh(K.lathe([0, 0.372, 0.08, 0.372, 0.086, 0.388, 0.06, 0.425, 0.028, 0.444, 0, 0.448], 48, 20), deep, 'lid');
  const knob = K.mesh(new T.SphereGeometry(0.028, 24, 16), gold, 'knob', [0, 0.47, 0]);
  const spout = K.mesh(new T.CylinderGeometry(0.022, 0.06, 0.32, 32, 1, true), brass, 'spout', [0.3, 0.3, 0], [0, 0, -1.22]);
  const dir = new T.Vector3(Math.sin(1.22), Math.cos(1.22), 0), tip = new T.Vector3(0.3, 0.3, 0).addScaledVector(dir, 0.16);
  const rim = K.mesh(new T.TorusGeometry(0.023, 0.007, 10, 28), gold, 'spout-rim'); rim.position.copy(tip); rim.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), dir);
  const handle = K.mesh(K.tube([[-0.19, 0.33, 0], [-0.3, 0.38, 0], [-0.36, 0.3, 0], [-0.3, 0.22, 0], [-0.2, 0.2, 0]], 0.018, 64, 12), brass, 'handle');
  const W = [tip.x + 0.004, tip.y + 0.022, 0];
  const wick = K.mesh(new T.CylinderGeometry(0.008, 0.01, 0.03, 12), M.matte(0xe8dcc4, 0.9), 'wick', [W[0], W[1] - 0.008, 0]);
  const emberM = M.emit(0xff6a1a, 0, 0x2a1a10), ember = K.mesh(new T.SphereGeometry(0.009, 12, 8), emberM, 'ember', [W[0], W[1] + 0.008, 0]);
  const fl = K.flame({ glow: 0xffa040 }); fl.position.set(W[0], W[1] + 0.01, 0);
  const lamp = K.light(0xffa860, 0, 2.4, [W[0], W[1] + 0.1, 0.12]);
  const smoke = K.puff({ n: 5, seed: 3, c: 0x9a948c, size: 0.07, up: 0.28, w: 0.12, life: 1.1, op: 0.32, at: [W[0], W[1] + 0.04, 0] });
  const embers = [0, 1].map((i) => K.sparks({ n: 16, seed: 51 + i, c: [0xffb347, 0xffd27a, 0xff7a2a], size: 0.02, v: 0.3, spread: 0.35, g: 0.28, drag: 1.2, life: 1.2, delay: 1.1, at: [W[0], W[1] + 0.12, 0] }));
  const glint = K.sweep(0xffffff, 0.28);
  const root = K.grp('oil-lamp', [foot, body, lid, knob, spout, rim, handle, wick, ember, fl, lamp, smoke, ...embers, glint]);
  return { root, update(t, p) {
    const pre = K.seg(p, 0.03, 0.27), L = E.out(K.seg(p, 0.26, 0.36)), flare = L > 0 ? 1 - E.out(K.seg(p, 0.27, 0.62)) : 0;
    emberM.emissiveIntensity = pre > 0 && L < 1 ? (0.6 + 2.6 * pre) * (0.75 + 0.25 * Math.sin(t * 9)) : 0;
    const f = fl.set(L, t, 0.62, flare);
    lamp.intensity = L * (1.5 + 2.6 * flare) * (f || 1);
    smoke.at((p - 0.04) * 3);
    embers.forEach((e, i) => e.at(L > 0.5 ? ((t * 0.8 + i * 1.1) % 2.2) : -1));
    const breath = K.bump(p, 0.24, 0.3), rise = K.bump(p, 0.3, 0.5);
    root.scale.set(1 + 0.02 * breath, 1 - 0.03 * breath + 0.02 * rise, 1 + 0.02 * breath);
    glint.at(K.seg(p, 0.45, 0.68), [-0.2, 0.36, 0.22], [0.18, 0.16, 0.22]);
  } };
} });

// 17 ─ Candle: a lit match swoops in and touches the wick, the candle catches and glows warm, the match withdraws, and a
// bead of wax runs down the side
def('candle', { name: 'Candle', group: 'section', dur: 3.2, emotion: 'lights, wax drips', fit: [0.58, 0.44, 0.12], yaw: -0.35, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const wax = M.gloss(0xf4e9d6, { roughness: 0.42, clearcoat: 0.25, sheen: 0.7, sheenColor: new T.Color(0xffe4bc), emissive: new T.Color(0xff9440), emissiveIntensity: 0 });
  const brass = M.metal(C.brass, 0.18);
  const holder = K.mesh(K.lathe([0, 0, 0.2, 0, 0.222, 0.014, 0.216, 0.05, 0.19, 0.06, 0.13, 0.056, 0.124, 0.1, 0.114, 0.106, 0, 0.106], 72, 30), brass, 'holder');
  const ring = K.mesh(K.tube([[0.2, 0.05, 0], [0.29, 0.07, 0], [0.31, 0.03, 0], [0.22, 0.02, 0]], 0.014, 48, 10), brass, 'finger-ring');
  const body = K.mesh(K.lathe([0, 0.1, 0.11, 0.1, 0.112, 0.13, 0.11, 0.58, 0.104, 0.6, 0.075, 0.592, 0.035, 0.585, 0, 0.587], 72, 36), wax, 'wax');
  const wick = K.mesh(new T.CylinderGeometry(0.0055, 0.0065, 0.045, 10), M.matte(0x2b231c, 0.9), 'wick', [0, 0.605, 0], [0, 0, 0.12]);
  const emberM = M.emit(0xff6a1a, 0, 0x1a1008), ember = K.mesh(new T.SphereGeometry(0.008, 10, 8), emberM, 'ember', [0.003, 0.628, 0]);
  const fl = K.flame({ glow: 0xffb050 }); fl.position.set(0.002, 0.632, 0);
  const lamp = K.light(0xffb070, 0, 2.2, [0, 0.74, 0.12]);
  const match = K.grp('match', [K.mesh(new T.BoxGeometry(0.011, 0.2, 0.011), M.matte(0xd9b98a, 0.7), 'stick', [0, -0.1, 0]), K.mesh(new T.SphereGeometry(0.017, 16, 12), M.gloss(0xc0261b, { roughness: 0.4 }), 'match-head', [0, 0.005, 0], null, [1, 1.3, 1])]);
  const mfl = K.flame({ glow: 0xffa040 }); mfl.position.set(0, 0.02, 0); match.add(mfl);
  const drip = K.mesh(new T.SphereGeometry(0.017, 16, 12), wax, 'drip'), trailG = new T.CylinderGeometry(0.009, 0.012, 1, 12); trailG.translate(0, -0.5, 0);
  const trail = K.mesh(trailG, wax, 'drip-trail');
  const DX = 0.072, DZ = 0.084;
  const root = K.grp('candle', [holder, ring, body, wick, ember, fl, lamp, match, drip, trail]);
  return { root, update(t, p) {
    const inK = E.out(K.seg(p, 0.02, 0.2)), outK = E.in(K.seg(p, 0.3, 0.46));
    match.position.set(0.42 - 0.38 * inK + 0.3 * outK, 0.82 - 0.17 * inK + 0.15 * outK, 0.06); match.rotation.z = 0.9 - 0.25 * inK;
    match.visible = p > 0.005 && outK < 1; match.scale.setScalar(Math.max(0.001, 1 - outK));
    mfl.set(match.visible ? 1 : 0, t + 3, 0.34, 0);
    const touch = K.bump(p, 0.18, 0.26), L = E.out(K.seg(p, 0.22, 0.32)), flare = L > 0 ? 1 - E.out(K.seg(p, 0.23, 0.55)) : 0;
    emberM.emissiveIntensity = 2.2 * touch * (1 - L);
    const f = fl.set(L, t, 0.5, flare);
    lamp.intensity = L * (1.3 + 2 * flare) * (f || 1);
    wax.emissiveIntensity = 0.1 * L;
    const d = E.in2(K.seg(p, 0.5, 0.95)), y = 0.6 - 0.27 * d;
    drip.visible = trail.visible = p > 0.48;
    drip.position.set(DX * 1.02, y, DZ * 1.02); drip.scale.set(1, 1.15 + 0.3 * Math.sin(PI * d), 1);
    trail.position.set(DX * 1.005, 0.6, DZ * 1.005); trail.scale.set(1, Math.max(0.001, 0.6 - y), 1);
  } };
} });

// 18 ─ Campfire: a wisp of smoke, a spark, the first flame catches at the base, the logs crack and glow from inside,
// the fire flares up and embers spiral into the night
def('campfire', { name: 'Campfire', group: 'section', dur: 3.2, emotion: 'logs catch, sparks rise', fit: [0.6, 0.3, 0.22], yaw: -0.4, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const bark = K.canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#4a2c18'; g.fillRect(0, 0, w, h); const r = K.rng(5); for (let i = 0; i < 90; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(20,10,4,0.7)' : 'rgba(120,80,48,0.5)'; g.lineWidth = 1 + r() * 3; const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 20, h * 0.3, x + (r() - 0.5) * 20, h * 0.7, x + (r() - 0.5) * 16, h); g.stroke(); } });
  const cracks = K.canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = K.rng(8); g.strokeStyle = '#ff7a1a'; for (let i = 0; i < 26; i++) { g.lineWidth = 1 + r() * 2.5; let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 18; y += 10 + r() * 16; g.lineTo(x, y); } g.stroke(); } });
  const rings = K.canvasTex(128, 128, (g, w) => { g.fillStyle = '#c99a62'; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(110,70,36,0.6)'; for (let r = 6; r < 64; r += 7) { g.lineWidth = 2; g.beginPath(); g.arc(64, 64, r, 0, PI * 2); g.stroke(); } });
  const barkM = new T.MeshPhysicalMaterial({ name: 'bark', map: bark, roughness: 0.85, emissive: new T.Color(0xff6a1a), emissiveMap: cracks, emissiveIntensity: 0 });
  const endM = new T.MeshStandardMaterial({ name: 'log-end', map: rings, roughness: 0.7 });
  const logG = new T.CylinderGeometry(0.04, 0.046, 0.46, 20);
  const logs = [0, 1, 2, 3, 4].map((i) => { const g = K.grp('log', [K.mesh(logG, [barkM, endM, endM], 'log', [0.13, 0.18, 0], [0, 0, 0.62])]); g.rotation.y = (i / 5) * PI * 2 + 0.3; return g; });
  const r = K.rng(12), stoneM = M.gloss(0x8d8a86, { roughness: 0.6, clearcoat: 0.2, flatShading: true });
  const stones = []; for (let i = 0; i < 11; i++) { const a = (i / 11) * PI * 2; stones.push(K.mesh(new T.IcosahedronGeometry(0.055, 1), stoneM, 'stone', [0.3 * Math.cos(a), 0.03, 0.3 * Math.sin(a)], [r() * 3, r() * 3, 0], [1 + r() * 0.3, 0.55, 0.9 + r() * 0.3])); }
  const flames = [[0, 0.06, 0, 1.15], [-0.06, 0.05, 0.03, 0.7], [0.06, 0.05, -0.02, 0.75], [0.01, 0.05, 0.07, 0.6]].map(([x, y, z, k]) => { const f = K.flame({ glow: 0xff8a2a, long: 1.1 }); f.position.set(x, y, z); f.k = k; return f; });
  const light = K.light(0xff9040, 0, 3, [0, 0.35, 0.12]);
  const embers = [0, 1].map((i) => K.sparks({ n: 26, seed: 30 + i, c: [0xffb347, 0xffe08a, 0xff6a1a], size: 0.022, v: 0.6, spread: 0.45, g: 0.5, drag: 1.4, life: 1.5, delay: 1.2, at: [0, 0.3, 0] }));
  const smoke = K.puff({ n: 7, seed: 9, c: 0x7f7a74, size: 0.22, up: 0.7, w: 0.3, life: 1.8, op: 0.3, at: [0, 0.5, 0], delay: 0.6 });
  const spark = K.sparks({ n: 10, seed: 2, c: [0xffe08a, 0xffffff], size: 0.025, v: 0.4, spread: 1.2, g: -0.6, life: 0.4, at: [0, 0.08, 0.04] });
  const root = K.grp('campfire', [...stones, ...logs, ...flames, light, ...embers, smoke, spark]);
  return { root, update(t, p, v) {
    const c0 = E.out(K.seg(p, 0.12, 0.3)), c1 = E.out(K.seg(p, 0.24, 0.42)), flare = K.bump(p, 0.36, 0.7);
    flames.forEach((f, i) => { const L = i === 0 ? c0 : c1 * E.out(K.seg(p, 0.26 + i * 0.04, 0.4 + i * 0.04)); f.set(L, t + i * 1.7, f.k * (0.75 + 0.25 * L), flare * (i === 0 ? 1 : 0.6)); });
    barkM.emissiveIntensity = 1.6 * c1 * (0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 3.1)) + 0.8 * flare;
    light.intensity = (2.2 * c0 + 2 * c1 + 2.5 * flare) * (0.85 + 0.15 * Math.sin(t * 11));
    embers.forEach((e, i) => e.at(c1 > 0.3 ? ((t * 0.9 + i * 1.3) % 2.6) : -1));
    smoke.at(c1 > 0.2 ? ((t * 0.5) % 2.4) : (p - 0.02) * 2.4);
    spark.at((p - 0.1) * 3.2);
    if (v.shadow) v.shadow.material.opacity = 0.5 - 0.2 * c1;
  } };
} });

// 19 ─ Flashlight: lifts, the switch clicks, the lens stutters on and a beam with drifting dust sweeps left, right and
// lands on its spot, which pulses: found it
def('flashlight', { name: 'Flashlight', group: 'section', dur: 3, emotion: 'clicks on, beam sweeps', fit: [0.5, 0.22, 0.25], yaw: -0.15, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const body = M.metal(C.red, 0.3, { clearcoat: 1, clearcoatRoughness: 0.08 }), chrome = M.metal(C.chrome, 0.1), rubber = M.gloss(0x1c1c20, { roughness: 0.55 });
  const parts = [
    K.mesh(alongX(new T.CylinderGeometry(0.046, 0.046, 0.05, 40), -0.2), rubber, 'tail-cap'),
    K.mesh(alongX(new T.CylinderGeometry(0.044, 0.044, 0.3, 48), -0.03), body, 'grip'),
    K.mesh(alongX(new T.CylinderGeometry(0.074, 0.046, 0.12, 48), 0.18), body, 'head'),
    K.mesh(new T.TorusGeometry(0.074, 0.008, 12, 48), chrome, 'bezel', [0.24, 0, 0], [0, PI / 2, 0]),
  ];
  for (let i = 0; i < 9; i++) parts.push(K.mesh(new T.TorusGeometry(0.045, 0.0035, 6, 40), chrome, 'knurl', [-0.15 + i * 0.026, 0, 0], [0, PI / 2, 0]));
  const btn = K.mesh(K.box(0.04, 0.016, 0.026, 0.006), rubber, 'switch', [0.02, 0.048, 0]);
  const lensM = M.emit(0xfff1c8, 0, 0x8a8f99), lens = K.mesh(new T.CircleGeometry(0.066, 40), lensM, 'lens', [0.241, 0, 0], [0, PI / 2, 0]);
  const BL = 0.41, beamG = new T.ConeGeometry(0.13, BL, 48, 1, true); beamG.rotateZ(PI / 2); beamG.translate(0.245 + BL / 2, 0, 0);
  const beamM = beamMat(K, 0xfff3d2, ramp(K, [[0, '#ffffff'], [0.4, '#9a9a9a'], [1, '#000000']]));
  const beam = K.mesh(beamG, beamM, 'beam');
  const r = K.rng(19), motes = [];
  for (let i = 0; i < 12; i++) { const d = 0.3 + r() * 0.3, rr = (d - 0.245) * 0.3 * Math.sqrt(r()), a = r() * PI * 2, m = K.glow(0xfff1c8, 0.018, 0); m.position.set(d, rr * Math.cos(a), rr * Math.sin(a)); m.ph = r() * 6; motes.push(m); }
  const torch = K.grp('flashlight', [...parts, btn, lens, beam, ...motes], [-0.3, 0.36, 0]);
  const spotM = beamMat(K, 0xfff6dc, radial(K, '#ffffff', '#000000'));
  const spot = K.mesh(new T.PlaneGeometry(0.3, 0.2), spotM, 'spot', [0.25, 0.003, 0], [-PI / 2, 0, 0]);
  const ping = K.ring(0xffd27a, { r0: 0.05, r1: 0.22, op: 0.8, at: [0.25, 0.004, 0] });
  const sweep = K.grp('sweep', [torch, spot, ping]);
  const root = K.grp('flashlight-root', [sweep]);
  return { root, update(t, p) {
    const lift = K.bump(p, 0, 0.18);
    torch.rotation.z = -0.58 + 0.08 * lift; torch.position.y = 0.36 + 0.03 * lift;
    btn.position.y = 0.048 - 0.007 * K.bump(p, 0.12, 0.19);
    const on = K.seg(p, 0.18, 0.21) * (1 - 0.65 * K.bump(p, 0.215, 0.235));
    lensM.emissiveIntensity = 3.2 * on; beamM.opacity = 0.75 * on; spotM.opacity = 0.85 * on * (1 + 0.5 * K.bump(p, 0.82, 0.95));
    const a1 = K.lerp(-0.55, 0.45, E.io(K.seg(p, 0.24, 0.56))), ang = K.lerp(a1, 0, E.back(K.seg(p, 0.58, 0.84), 1.6));
    sweep.rotation.y = p < 0.24 ? -0.55 * E.out(K.seg(p, 0, 0.2)) : ang;
    motes.forEach((m) => { m.material.opacity = on * (0.35 + 0.35 * Math.sin(t * 1.7 + m.ph)); m.position.y += Math.sin(t * 0.9 + m.ph) * 0.00015; });
    ping.at(K.seg(p, 0.82, 1));
  } };
} });

// 20 ─ Lighthouse: the lamp flickers on, twin beams fade in and turn over the sea; each time a beam faces you it flares,
// and ripples spread round the rocks
def('lighthouse', { name: 'Lighthouse', group: 'section', dur: 3.4, emotion: 'beam sweeps the sea', fit: [0.6, 0.44, 0.14], yaw: -0.3, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const stripes = K.canvasTex(64, 256, (g, w, h) => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f4efe6' : '#d0342a'; g.fillRect(0, (i * h) / 6, w, h / 6 + 1); } });
  const towerM = new T.MeshPhysicalMaterial({ name: 'tower', map: stripes, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.1, side: T.DoubleSide });
  const tp = []; for (let i = 0; i <= 12; i++) { const u = i / 12; tp.push(0.135 - 0.045 * u, 0.1 + 0.5 * u); }
  const tower = K.mesh(K.lathe(tp, 64), towerM, 'tower');
  const dark = M.gloss(0x22252b, { roughness: 0.3 }), white = M.gloss(0xf2efe8, { roughness: 0.3 }), red = M.gloss(0xc9302a, { roughness: 0.25 });
  const plinth = K.mesh(new T.CylinderGeometry(0.165, 0.18, 0.06, 48), white, 'plinth', [0, 0.07, 0]);
  const door = K.mesh(K.box(0.05, 0.08, 0.02, 0.012), dark, 'door', [0, 0.15, 0.128]);
  const windows = [0.3, 0.45].map((y) => K.mesh(K.box(0.03, 0.04, 0.02, 0.008), dark, 'window', [0, y, 0.122 - (y - 0.1) * 0.09]));
  const deck = K.mesh(new T.CylinderGeometry(0.125, 0.12, 0.022, 48), dark, 'deck', [0, 0.61, 0]);
  const rail = K.mesh(new T.TorusGeometry(0.118, 0.005, 8, 64), dark, 'rail', [0, 0.66, 0], [PI / 2, 0, 0]);
  const posts = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; posts.push(K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.05, 6), dark, 'post', [0.118 * Math.cos(a), 0.636, 0.118 * Math.sin(a)])); }
  const glass = K.mesh(new T.CylinderGeometry(0.066, 0.066, 0.11, 40, 1, true), M.glass(0xfff6e0, { opacity: 0.2 }), 'lantern-glass', [0, 0.677, 0]);
  const mull = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; mull.push(K.mesh(new T.BoxGeometry(0.006, 0.11, 0.006), dark, 'mullion', [0.066 * Math.cos(a), 0.677, 0.066 * Math.sin(a)])); }
  const roof = K.mesh(new T.ConeGeometry(0.088, 0.075, 40), red, 'roof', [0, 0.77, 0]);
  const finial = K.mesh(new T.SphereGeometry(0.014, 16, 12), M.metal(C.gold, 0.12), 'finial', [0, 0.815, 0]);
  const lampM = M.emit(0xfff1c8, 0, 0x6a6458), lamp = K.mesh(new T.SphereGeometry(0.03, 24, 16), lampM, 'lamp', [0, 0.677, 0]);
  const halo = K.glow(0xffe9b0, 0.28, 0); halo.position.set(0, 0.677, 0);
  const flare = K.glow(0xfff4d6, 0.7, 0); flare.position.set(0, 0.677, 0.05);
  const bTex = ramp(K, [[0, '#ffffff'], [0.25, '#8c8c8c'], [1, '#000000']]);
  const beamM = beamMat(K, 0xfff3d2, bTex);
  const b1 = new T.ConeGeometry(0.12, 0.62, 32, 1, true); b1.rotateZ(PI / 2); b1.translate(0.31, 0, 0);
  const b2 = new T.ConeGeometry(0.12, 0.62, 32, 1, true); b2.rotateZ(-PI / 2); b2.translate(-0.31, 0, 0);
  const beams = K.grp('beams', [K.mesh(b1, beamM, 'beam'), K.mesh(b2, beamM, 'beam')], [0, 0.677, 0]);
  const water = K.mesh(new T.RingGeometry(0.17, 0.46, 64), M.gloss(0x1e4f7a, { roughness: 0.12, clearcoat: 1 }), 'sea', [0, 0.004, 0], [-PI / 2, 0, 0]);
  const rr = K.rng(4), rocks = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + rr(); rocks.push(K.mesh(new T.IcosahedronGeometry(0.05 + rr() * 0.03, 1), M.gloss(0x6f675e, { roughness: 0.7, flatShading: true }), 'rock', [0.19 * Math.cos(a), 0.02, 0.19 * Math.sin(a)], [rr() * 3, rr() * 3, 0], [1.2, 0.7, 1])); }
  const rip = [0, 1].map(() => K.ring(0xbfe3ff, { r0: 0.2, r1: 0.44, op: 0.45, at: [0, 0.008, 0] }));
  const root = K.grp('lighthouse', [water, ...rocks, plinth, tower, door, ...windows, deck, rail, ...posts, glass, ...mull, roof, finial, lamp, halo, beams, flare, ...rip]);
  return { root, update(t, p) {
    const on = K.seg(p, 0.05, 0.16) * (1 - 0.6 * K.bump(p, 0.09, 0.12)), bOn = E.out(K.seg(p, 0.12, 0.26));
    lampM.emissiveIntensity = 3 * on; halo.material.opacity = 0.8 * on;
    const a = 0.4 + PI * 2.5 * E.io(K.seg(p, 0.12, 0.95)) + Math.max(0, t - 3.4) * 0.6;
    beams.rotation.y = a; beamM.opacity = 0.7 * bOn;
    flare.material.opacity = bOn * Math.pow(Math.abs(Math.sin(a)), 18); flare.scale.setScalar(0.5 + 0.5 * Math.pow(Math.abs(Math.sin(a)), 6));
    rip.forEach((r, i) => r.at(((t * 0.45 + i * 0.5) % 1)));
  } };
} });

// 21 ─ Telescope: the draw tubes slide out one after the other, the barrel tilts up to the sky, a star appears in its
// sight and flares, the lens glints
def('telescope', { name: 'Telescope', group: 'section', dur: 3.2, emotion: 'extends, finds a star', fit: [0.62, 0.44, 0.12], yaw: -0.6, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const navy = M.gloss(0x1f2d55, { roughness: 0.22 }), brass = M.metal(C.brass, 0.15), wood = M.gloss(0x8a5230, { roughness: 0.38, clearcoat: 0.6 });
  const hub = [0, 0.4, 0], legs = [], feet = [];
  [0, 1, 2].forEach((i) => { const a = (i / 3) * PI * 2 + 0.5, f = [0.24 * Math.cos(a), 0.01, 0.24 * Math.sin(a)]; legs.push(rod(K, f, hub, 0.012, wood, 'leg')); feet.push(K.mesh(new T.SphereGeometry(0.016, 12, 8), brass, 'foot', f)); });
  const head = K.mesh(new T.CylinderGeometry(0.032, 0.036, 0.05, 32), brass, 'mount', [0, 0.42, 0]);
  const barrel = K.mesh(alongX(new T.CylinderGeometry(0.05, 0.05, 0.3, 48), 0.1), navy, 'barrel');
  const cell = K.mesh(alongX(new T.CylinderGeometry(0.058, 0.055, 0.06, 48), 0.28), brass, 'lens-cell');
  const lensM = M.glass(0xcfe6ff, { opacity: 0.35 }), lens = K.mesh(new T.CircleGeometry(0.05, 40), lensM, 'objective', [0.311, 0, 0], [0, PI / 2, 0]);
  const ringB = K.mesh(new T.TorusGeometry(0.051, 0.007, 10, 40), brass, 'band', [-0.05, 0, 0], [0, PI / 2, 0]);
  const draw1 = K.grp('draw-1', [K.mesh(alongX(new T.CylinderGeometry(0.041, 0.041, 0.16, 40), -0.08), brass, 'draw-tube'), K.mesh(new T.TorusGeometry(0.042, 0.006, 10, 36), navy, 'collar', [-0.16, 0, 0], [0, PI / 2, 0])]);
  const draw2 = K.grp('draw-2', [K.mesh(alongX(new T.CylinderGeometry(0.032, 0.032, 0.14, 36), -0.07), brass, 'draw-tube'), K.mesh(alongX(new T.CylinderGeometry(0.02, 0.026, 0.05, 28), -0.165), navy, 'eyepiece')]);
  draw1.add(draw2);
  const tube = K.grp('tube', [barrel, cell, lens, ringB, draw1], [0, 0.46, 0]);
  const star = K.star(0xfff4c2, 0.3, 0); star.position.set(0.55, 0, 0);
  const sglow = K.glow(0xffe9a8, 0.4, 0); sglow.position.set(0.55, 0, 0);
  const burst = K.sparks({ n: 22, seed: 6, c: [0xffffff, 0xfff0b0], size: 0.03, v: 0.6, spread: 2, g: 0, life: 0.6, at: [0.55, 0, 0] });
  tube.add(star, sglow, burst);
  const glint = K.sweep(0xffffff, 0.22);
  const root = K.grp('telescope', [...legs, ...feet, head, tube, glint]);
  return { root, update(t, p) {
    const e1 = E.back(K.seg(p, 0.08, 0.3), 1.4), e2 = E.back(K.seg(p, 0.18, 0.4), 1.4);
    draw1.position.x = -0.05 + 0.14 * (1 - e1);
    draw2.position.x = 0.11 * (1 - e2) - 0.14 * e2;
    const tilt = 0.12 - 0.04 * K.bump(p, 0, 0.1) + 0.43 * E.back(K.seg(p, 0.3, 0.56), 1.3);
    tube.rotation.z = tilt;
    const s = E.back(K.seg(p, 0.58, 0.7), 2.5) * (1 + 0.15 * Math.sin(t * 5));
    star.scale.setScalar(Math.max(0.001, 0.3 * s)); star.material.opacity = Math.min(1, s); star.material.rotation = t * 0.6;
    sglow.material.opacity = 0.7 * K.bump(p, 0.58, 0.8) + 0.25 * K.seg(p, 0.6, 0.7);
    burst.at((p - 0.6) * 3.2);
    glint.at(K.seg(p, 0.64, 0.8), [0.12, 0.62, 0.12], [0.26, 0.5, 0.12]);
  } };
} });

// 22 ─ Microscope: the focus knob turns, the tube lowers, the stage light comes on and the cells sharpen into focus; the
// turret clicks to a stronger lens and it refocuses
def('microscope', { name: 'Microscope', group: 'section', dur: 3.2, emotion: 'focuses, slide lights', fit: [0.56, 0.36, 0.16], yaw: -0.8, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const enamel = M.gloss(0xeef0f3, { roughness: 0.2 }), dark = M.gloss(0x23262d, { roughness: 0.3 }), chrome = M.metal(C.chrome, 0.12);
  const base = K.mesh(K.box(0.34, 0.05, 0.26, 0.03), enamel, 'base', [-0.02, 0.025, 0]);
  const arm = K.mesh(K.ext(K.path('M -0.035 0 L 0.035 0 L 0.035 0.17 Q 0.06 0.33 0.14 0.42 L 0.1 0.46 Q 0.0 0.36 -0.035 0.2 Z'), 0.07, 0.012), enamel, 'arm', [-0.12, 0.05, 0]);
  const stage = K.mesh(K.box(0.24, 0.016, 0.18, 0.006), dark, 'stage', [0.02, 0.25, 0]);
  const slide = K.mesh(new T.BoxGeometry(0.15, 0.004, 0.05), M.glass(0xe8f4ff, { opacity: 0.45 }), 'slide', [0.04, 0.26, 0]);
  const cells = K.canvasTex(256, 256, () => {});
  let lastB = -1;
  const drawCells = (b) => { if (Math.abs(b - lastB) < 0.25) return; lastB = b; cells.redraw((g, w, h) => { g.filter = 'blur(' + b.toFixed(1) + 'px)'; g.fillStyle = '#f7e6f0'; g.fillRect(0, 0, w, h); const r = K.rng(33); for (let i = 0; i < 22; i++) { const x = r() * w, y = r() * h, R = 18 + r() * 16; g.fillStyle = 'rgba(214,92,160,0.55)'; g.beginPath(); g.ellipse(x, y, R, R * (0.7 + r() * 0.3), r() * PI, 0, PI * 2); g.fill(); g.fillStyle = 'rgba(92,40,140,0.85)'; g.beginPath(); g.arc(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, R * 0.3, 0, PI * 2); g.fill(); } g.filter = 'none'; }); };
  drawCells(7);
  const sample = K.mesh(new T.CircleGeometry(0.022, 32), new T.MeshStandardMaterial({ name: 'sample', map: cells, emissive: new T.Color(0xffffff), emissiveMap: cells, emissiveIntensity: 0, roughness: 0.5 }), 'sample', [0.04, 0.2625, 0], [-PI / 2, 0, 0]);
  const lightM = M.emit(0xfff6e0, 0, 0x3a3a3a), lamp = K.mesh(new T.CircleGeometry(0.02, 24), lightM, 'stage-light', [0.04, 0.2415, 0], [-PI / 2, 0, 0]);
  const beam = K.glow(0xfff4dc, 0.16, 0); beam.position.set(0.04, 0.27, 0);
  const tubeT = K.mesh(new T.CylinderGeometry(0.034, 0.034, 0.18, 40), dark, 'body-tube', [0.04, 0.44, 0]);
  const bands = [0.36, 0.52].map((y) => K.mesh(new T.CylinderGeometry(0.036, 0.036, 0.012, 40), chrome, 'band', [0.04, y, 0]));
  const eye = K.mesh(new T.CylinderGeometry(0.022, 0.026, 0.1, 32), dark, 'eyepiece', [0.0, 0.57, 0], [0, 0, 0.5]);
  const eyeCap = K.mesh(new T.TorusGeometry(0.022, 0.005, 8, 28), chrome, 'eye-rim', [-0.024, 0.614, 0], [PI / 2, 0, 0.5]);
  const turret = K.grp('turret', [K.mesh(new T.CylinderGeometry(0.05, 0.042, 0.024, 40), chrome, 'nosepiece')], [0.04, 0.34, 0]);
  [0, 1, 2].forEach((i) => { const a = (i / 3) * PI * 2, o = K.grp('objective', [K.mesh(new T.CylinderGeometry(0.012, 0.016, 0.06, 20), chrome, 'objective', [0, -0.04, 0]), K.mesh(new T.CylinderGeometry(0.017, 0.017, 0.008, 20), i === 0 ? M.gloss(C.red) : i === 1 ? M.gloss(C.yellow) : M.gloss(C.blue), 'colour-band', [0, -0.025, 0])]); o.rotation.y = a; o.children.forEach((m) => { m.position.x += 0.028; m.rotation.z = 0.0; }); turret.add(o); });
  const focus = K.grp('focus', [tubeT, ...bands, eye, eyeCap, turret]);
  const knobM = M.gloss(0x23262d, { roughness: 0.3, flatShading: true });
  const knobs = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.024, 14), knobM, 'focus-knob', [-0.11, 0.27, s * 0.055], [PI / 2, 0, 0]));
  const sp = K.sparks({ n: 18, seed: 57, c: [0xffffff, 0xffc6e8], size: 0.022, v: 0.35, spread: 1.6, g: 0, life: 0.6, at: [0.04, 0.28, 0] });
  const root = K.grp('microscope', [base, arm, stage, slide, sample, lamp, beam, focus, ...knobs, sp]);
  return { root, update(t, p) {
    const turn = E.io(K.seg(p, 0.08, 0.36)) + E.io(K.seg(p, 0.62, 0.78)) * 0.5;
    knobs.forEach((k) => { k.rotation.y = PI * 2 * turn; });
    focus.position.y = 0.03 * (1 - E.out(K.seg(p, 0.08, 0.36)));
    const on = K.seg(p, 0.12, 0.2) * (1 - 0.6 * K.bump(p, 0.15, 0.17));
    lightM.emissiveIntensity = 2.6 * on; beam.material.opacity = 0.6 * on;
    turret.rotation.y = (PI * 2 / 3) * E.back(K.seg(p, 0.48, 0.6), 2);
    const blur = 7 * (1 - E.out(K.seg(p, 0.16, 0.42))) + 4 * K.bump(p, 0.54, 0.8);
    drawCells(blur);
    sample.material.emissiveIntensity = 0.55 * on;
    sp.at((p - 0.82) * 2.6);
  } };
} });

// 23 ─ Treasure map: the folded flaps swing open, the dotted route draws itself across the island, and a red X stamps
// down at the end with a ring and sparkles
def('map', { name: 'Treasure map', group: 'section', dur: 3.4, emotion: 'unfolds, route draws to X', fit: [0.56, 0.48, 0.08], yaw: -0.12, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const W = 0.62, H = 0.44, PW = W / 3, CW = 768, CH = 544;
  const route = [[90, 440], [150, 392], [222, 408], [292, 344], [366, 318], [430, 246], [512, 262], [584, 186], [650, 124]];
  const seg = []; let tot = 0; for (let i = 1; i < route.length; i++) { const l = Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]); seg.push(l); tot += l; }
  const tex = K.canvasTex(CW, CH, () => {});
  const r0 = K.rng(41), island = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * PI * 2, rr = 1 + 0.18 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7) + 0.06 * (r0() - 0.5); island.push([384 + 300 * rr * Math.cos(a), 280 + 190 * rr * Math.sin(a)]); }
  let lastK = -1;
  const draw = (k) => { if (Math.abs(k - lastK) < 0.008 && k < 1) return; lastK = k; tex.redraw((g, w, h) => {
    g.fillStyle = '#ead6a6'; g.fillRect(0, 0, w, h);
    const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(110,70,30,0.45)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
    const r = K.rng(7); for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(140,100,50,' + (0.05 + r() * 0.08) + ')'; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 40, 0, PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(70,110,130,0.45)'; g.lineWidth = 2; for (let j = 1; j <= 3; j++) { g.beginPath(); island.forEach(([x, y], i) => { const X0 = 384 + (x - 384) * (1 + j * 0.07), Y0 = 280 + (y - 280) * (1 + j * 0.09); if (i) g.lineTo(X0, Y0); else g.moveTo(X0, Y0); }); g.closePath(); g.stroke(); }
    g.fillStyle = '#d8c08a'; g.strokeStyle = '#7a5a2e'; g.lineWidth = 4; g.beginPath(); island.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#7a5a2e'; [[300, 230], [340, 210], [470, 330]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x - 26, y + 22); g.lineTo(x, y - 24); g.lineTo(x + 26, y + 22); g.closePath(); g.fill(); });
    g.strokeStyle = '#4f6b3a'; g.lineWidth = 5; [[200, 300], [540, 360], [250, 380]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x, y + 26); g.quadraticCurveTo(x + 4, y + 6, x, y - 10); g.stroke(); g.fillStyle = '#4f6b3a'; g.beginPath(); g.ellipse(x - 12, y - 12, 16, 6, -0.4, 0, PI * 2); g.ellipse(x + 12, y - 12, 16, 6, 0.4, 0, PI * 2); g.fill(); });
    g.strokeStyle = '#7a5a2e'; g.lineWidth = 3; g.beginPath(); g.moveTo(80, 60); g.lineTo(80, 140); g.moveTo(40, 100); g.lineTo(120, 100); g.stroke(); g.fillStyle = '#7a5a2e'; g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; g.fillText('N', 80, 48);
    g.strokeStyle = '#b8322a'; g.lineWidth = 7; g.lineCap = 'round'; g.setLineDash([2, 16]);
    let left = k * tot; g.beginPath(); g.moveTo(route[0][0], route[0][1]);
    for (let i = 1; i < route.length && left > 0; i++) { const f = Math.min(1, left / seg[i - 1]); g.lineTo(route[i - 1][0] + (route[i][0] - route[i - 1][0]) * f, route[i - 1][1] + (route[i][1] - route[i - 1][1]) * f); left -= seg[i - 1]; }
    g.stroke(); g.setLineDash([]);
  }); panels.forEach((m) => { m.material[4].map.needsUpdate = true; }); };
  const backM = M.matte(0xd9c393, 0.85);
  const panel = (i) => { const t2 = tex.clone(); t2.repeat.set(1 / 3, 1); t2.offset.set(i / 3, 0); t2.needsUpdate = true; return K.mesh(new T.BoxGeometry(PW, H, 0.004), [backM, backM, backM, backM, new T.MeshStandardMaterial({ name: 'parchment', map: t2, roughness: 0.75 }), backM], 'panel'); };
  const panels = [panel(0), panel(1), panel(2)];
  const pivL = K.grp('flap-left', [panels[0]], [-PW / 2, 0, 0.008]), pivR = K.grp('flap-right', [panels[2]], [PW / 2, 0, 0.004]);
  panels[0].position.x = -PW / 2; panels[2].position.x = PW / 2;
  const xTex = K.canvasTex(128, 128, (g) => { g.strokeStyle = '#b8322a'; g.lineWidth = 18; g.lineCap = 'round'; g.beginPath(); g.moveTo(26, 26); g.lineTo(102, 102); g.moveTo(102, 26); g.lineTo(26, 102); g.stroke(); });
  const xm = K.decal(xTex, 0.07, 0.07, 'x-mark'); xm.position.set((650 - 512) / 256 * PW, H / 2 - (124 / CH) * H, 0.004); pivR.add(xm);
  const ring = K.ring(0xff6a5a, { flat: false, r0: 0.02, r1: 0.12, op: 0.8 }); xm.add(ring);
  const sp = K.sparks({ n: 20, seed: 23, c: [0xffe08a, 0xffffff], size: 0.025, v: 0.5, spread: 1.8, g: -0.4, life: 0.6 }); xm.add(sp);
  const sealTex = K.canvasTex(128, 128, (g) => { g.fillStyle = '#b8322a'; g.beginPath(); g.arc(64, 64, 60, 0, PI * 2); g.fill(); g.strokeStyle = 'rgba(80,10,6,0.6)'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 44, 0, PI * 2); g.stroke(); g.fillStyle = 'rgba(80,10,6,0.7)'; g.font = '800 52px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('X', 64, 66); });
  const seal = K.mesh(new T.CylinderGeometry(0.05, 0.052, 0.012, 40), [M.gloss(0x9e2a22, { roughness: 0.35 }), new T.MeshPhysicalMaterial({ name: 'seal-face', map: sealTex, roughness: 0.3, clearcoat: 0.8 }), M.gloss(0x9e2a22)], 'wax-seal', [0, 0, 0.018], [PI / 2, 0, 0]);
  const sheet = K.grp('map', [panels[1], pivL, pivR, seal], [0, 0.48, 0]);
  const root = K.grp('map-root', [sheet]);
  draw(0);
  return { root, update(t, p, v) {
    const eL = E.back(K.seg(p, 0.06, 0.26), 1.2), eR = E.back(K.seg(p, 0.18, 0.4), 1.2);
    pivL.rotation.y = PI * (1 - eL) * 0.995; pivR.rotation.y = -PI * (1 - eR) * 0.995;
    const pop = K.seg(p, 0.0, 0.09); seal.visible = pop < 1; seal.position.set(0.12 * E.out(pop), 0.16 * E.out(pop) - 0.2 * pop * pop, 0.018 + 0.08 * pop); seal.rotation.set(PI / 2 + 3 * pop, 0, 2 * pop); seal.scale.setScalar(Math.max(0.001, 1 - pop * 0.6));
    const sq = K.bump(p, 0, 0.07); sheet.scale.set(1 - 0.04 * sq, 1 + 0.03 * sq, 1);
    sheet.rotation.x = -0.18 + 0.06 * K.wob(p, 0.38, 1, 2); sheet.position.y = 0.48 + 0.03 * E.out(K.seg(p, 0.06, 0.4));
    draw(E.io(K.seg(p, 0.4, 0.82)));
    const st = K.seg(p, 0.82, 0.9); xm.visible = st > 0; xm.scale.setScalar(Math.max(0.001, 2.2 - 1.2 * E.back(st, 2.4)) * (st > 0 ? 1 : 0.001));
    ring.at(K.seg(p, 0.86, 1)); sp.at((p - 0.86) * 3);
    if (v.shadow) v.shadow.scale.setScalar(0.9);
  } };
} });

// 24 ─ Globe: spins fast and slows on its tilted axis; pins pop up one by one on different continents, each with a ping
def('globe', { name: 'Globe', group: 'section', dur: 3.2, emotion: 'spins, pins pop up', fit: [0.56, 0.46, 0.12], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const tex = K.canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a7cbc'); gr.addColorStop(0.5, '#1f5c9a'); gr.addColorStop(1, '#3a7cbc'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const r = K.rng(21), land = ['#4f9a5a', '#6aa85c', '#c9b27a', '#8fb86a'];
    for (let c = 0; c < 9; c++) { const cx = r() * w, cy = h * (0.2 + 0.6 * r()), R = 40 + r() * 90; g.fillStyle = land[c % 4];
      for (let k = 0; k < 26; k++) { const a = r() * PI * 2, d = r() * R, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.6, rx = 14 + r() * 34, ry = 10 + r() * 22, rot = r() * PI; [-w, 0, w].forEach((o) => { g.beginPath(); g.ellipse(x + o, y, rx, ry, rot, 0, PI * 2); g.fill(); }); } }
    g.fillStyle = 'rgba(245,250,255,0.9)'; g.fillRect(0, 0, w, h * 0.05); g.fillRect(0, h * 0.95, w, h * 0.05);
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1.5; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (i * h) / 6); g.lineTo(w, (i * h) / 6); g.stroke(); } for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo((i * w) / 12, 0); g.lineTo((i * w) / 12, h); g.stroke(); }
  });
  const sphere = K.mesh(new T.SphereGeometry(0.22, 72, 48), new T.MeshPhysicalMaterial({ name: 'earth', map: tex, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }), 'earth');
  const spin = K.grp('spin', [sphere]);
  const gold = M.metal(C.gold, 0.14), brass = M.metal(C.brass, 0.2);
  const meridian = K.mesh(new T.TorusGeometry(0.245, 0.01, 12, 96, PI * 1.15), gold, 'meridian', [0, 0, 0], [0, 0, -PI * 0.575]);
  const poles = [1, -1].map((s) => K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.04, 10), gold, 'axle', [0, s * 0.235, 0]));
  const tilt = K.grp('tilt', [spin, meridian, ...poles], [0, 0.52, 0]); tilt.rotation.z = 0.41;
  const base = K.mesh(K.lathe([0, 0, 0.15, 0, 0.155, 0.02, 0.13, 0.05, 0.05, 0.07, 0.03, 0.09, 0, 0.09], 64, 20), M.gloss(0x5a2f17, { roughness: 0.3, clearcoat: 0.8 }), 'base');
  const stem = rod(K, [0, 0.08, 0], [0.043, 0.279, 0], 0.014, brass, 'stem');
  const spinAt = (p) => PI * 7 * E.out(K.seg(p, 0, 0.55));
  const pins = [[0.5, -0.5, C.red, 0.46], [0.1, 0.2, C.yellow, 0.54], [-0.35, -0.1, C.green, 0.62], [0.65, 0.55, C.blue, 0.7]].map(([lat, off, c, at]) => {
    const lon = PI / 2 - spinAt(at) - off, n = new T.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
    const pg = K.grp('pin', [K.mesh(new T.CylinderGeometry(0.0045, 0.0045, 0.06, 8).translate(0, 0.03, 0), M.metal(C.chrome, 0.15), 'needle'), K.mesh(new T.SphereGeometry(0.017, 20, 14), M.gloss(c, { roughness: 0.15 }), 'pin-head', [0, 0.068, 0])]);
    pg.position.copy(n.clone().multiplyScalar(0.218)); pg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), n);
    const pm = new T.Mesh(new T.RingGeometry(0.85, 1, 40), M.add(0xffffff, 0)); pm.position.copy(n.clone().multiplyScalar(0.222)); pm.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
    spin.add(pg, pm); return { pg, pm, at };
  });
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('globe', [base, stem, tilt, glint]);
  return { root, update(t, p) {
    spin.rotation.y = spinAt(p) + Math.max(0, t - p * 3.2) * 0.25;
    pins.forEach(({ pg, pm, at }) => { const k = E.back(K.seg(p, at, at + 0.1), 2.4); pg.scale.setScalar(Math.max(0.001, k)); pg.visible = k > 0; const q = K.seg(p, at + 0.02, at + 0.22); pm.visible = q > 0 && q < 1; pm.scale.setScalar(0.02 + 0.07 * E.out(q)); pm.material.opacity = 0.8 * (1 - q); });
    glint.at(K.seg(p, 0.5, 0.72), [-0.16, 0.7, 0.24], [0.16, 0.36, 0.24]);
  } };
} });

// 25 ─ Book: the cover cracks open with light leaking out, swings wide, the pages flutter across with a curl, and the open
// spread glows with rising sparkles
def('book', { name: 'Book', group: 'section', dur: 3.2, emotion: 'opens, pages flutter', fit: [0.56, 0.12, 0.62], yaw: -0.15, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const W = 0.29, H = 0.4, TH = 0.05, BT = 0.012;
  const leather = M.gloss(0x8e2a23, { roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.2 }), gold = M.metal(C.gold, 0.14);
  const marble = K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, w, h); const r = K.rng(14); for (let i = 0; i < 40; i++) { g.strokeStyle = ['rgba(31,79,163,0.35)', 'rgba(217,58,43,0.3)', 'rgba(140,110,60,0.35)'][i % 3]; g.lineWidth = 2 + r() * 5; g.beginPath(); let x = r() * w, y = 0; g.moveTo(x, y); while (y < h) { y += 20; x += Math.sin(y * 0.05 + i) * 12; g.lineTo(x, y); } g.stroke(); } });
  const endM = new T.MeshStandardMaterial({ name: 'endpaper', map: marble, roughness: 0.8 });
  const edge = K.canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#f3ead6'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(150,130,100,0.4)'; for (let i = 0; i < h; i += 3) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } });
  const text = K.canvasTex(256, 352, (g, w, h) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b2622'; g.fillRect(28, 30, 120, 12); const r = K.rng(3); g.fillStyle = 'rgba(60,54,48,0.5)'; for (let y = 64; y < h - 26; y += 14) g.fillRect(28, y, 150 + r() * 50, 5); });
  const pageM = new T.MeshStandardMaterial({ name: 'page', map: text, roughness: 0.82, side: T.DoubleSide });
  const edgeM = new T.MeshStandardMaterial({ name: 'page-edges', map: edge, roughness: 0.85 });
  const back = K.mesh(new T.BoxGeometry(W + 0.02, BT, H + 0.02), leather, 'back-cover', [W / 2 + 0.005, BT / 2, 0]);
  const block = K.mesh(new T.BoxGeometry(W, TH, H), [edgeM, edgeM, pageM, edgeM, edgeM, edgeM], 'page-block', [W / 2 + 0.008, BT + TH / 2, 0]);
  const spineG = new T.CylinderGeometry(0.037, 0.037, H + 0.02, 24, 1, false, PI, PI); spineG.rotateX(PI / 2);
  const spine = K.mesh(spineG, leather, 'spine', [0.002, 0.037, 0]);
  const titleTex = K.canvasTex(256, 128, (g, w, h) => { g.strokeStyle = '#e8b65a'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20); g.fillStyle = '#e8b65a'; g.font = '800 64px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('</>', w / 2, h / 2 + 2); });
  const title = K.decal(titleTex, 0.18, 0.09, 'title', { metalness: 0.8, roughness: 0.25 }); title.rotation.x = -PI / 2; title.position.set(W / 2 + 0.005, BT / 2 + 0.0008, -0.04);
  const cover = K.mesh(new T.BoxGeometry(W + 0.02, BT, H + 0.02), [leather, leather, leather, endM, leather, leather], 'front-cover', [W / 2 + 0.005, 0, 0]);
  const corners = [[W + 0.005, -H / 2 - 0.0], [W + 0.005, H / 2]].map(([x, z]) => K.mesh(new T.BoxGeometry(0.03, BT + 0.003, 0.03), gold, 'corner', [x, 0, z], [0, PI / 4, 0]));
  const coverG = K.grp('cover', [cover, title, ...corners], [0, BT + TH + BT / 2, 0]);
  const pages = []; for (let i = 0; i < 7; i++) { const g = new T.PlaneGeometry(W - 0.012, H - 0.012, 12, 1); g.rotateX(-PI / 2); g.translate((W - 0.012) / 2, 0, 0); const m = K.mesh(g, pageM, 'page'); m.position.set(0.006, BT + TH + 0.0015 + i * 0.0004, 0); m.x0 = Float32Array.from({ length: g.attributes.position.count }, (_, j) => g.attributes.position.getX(j)); pages.push(m); }
  const leak = K.glow(0xffe2a0, 0.5, 0); leak.position.set(W / 2, BT + TH + 0.03, 0);
  const shine = K.glow(0xffe9b8, 0.75, 0); shine.position.set(0.02, 0.16, 0);
  const sp = K.sparks({ n: 30, seed: 60, c: [0xffe08a, 0xffffff, 0xfff1c0], size: 0.024, v: 0.4, spread: 0.6, g: 0.3, life: 1.2, delay: 0.6, at: [0.02, 0.1, 0] });
  const book = K.grp('book', [back, block, spine, coverG, ...pages, leak, shine, sp]);
  const root = K.grp('book-root', [book]);
  return { root, update(t, p, v) {
    const crack = 0.12 * K.bump(p, 0.0, 0.16), open = E.back(K.seg(p, 0.12, 0.42), 1.05);
    coverG.rotation.z = Math.max(crack, PI * 0.965 * open);
    leak.material.opacity = 0.9 * K.bump(p, 0.02, 0.24);
    book.position.y = 0.025 * K.bump(p, 0, 0.3) - 0.006 * K.bump(p, 0.42, 0.48);
    pages.forEach((m, i) => {
      const a = PI * (0.95 - i * 0.012) * E.io(K.seg(p, 0.22 + i * 0.07, 0.46 + i * 0.07)), c = 0.55 * Math.sin(a);
      const P = m.geometry.attributes.position;
      for (let j = 0; j < P.count; j++) { const d = m.x0[j], th = a - c * (d / W); P.setX(j, d * Math.cos(th)); P.setY(j, d * Math.sin(th)); }
      P.needsUpdate = true; m.geometry.computeVertexNormals();
    });
    shine.material.opacity = 0.7 * E.out(K.seg(p, 0.7, 0.86)) * (0.85 + 0.15 * Math.sin(t * 3));
    sp.at(p > 0.7 ? ((t * 0.7) % 2) : -1);
    if (v.shadow) v.shadow.scale.setScalar(1.15);
  } };
} });

})();
