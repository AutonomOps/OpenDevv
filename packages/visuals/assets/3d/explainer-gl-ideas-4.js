// explainer-gl-ideas-4.js: new ideas 11-20: door, stairs, signpost, stopsign, speech, thought, tophat, glasses,
// binoculars, fishing.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const rod = (K, mat, r, name) => { const g = new K.T.CylinderGeometry(1, 1, 1, 12); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'rod'); m.rr = r; return m; };
const placeRod = (K, m, A, B) => { const T = K.T, d = new T.Vector3().subVectors(B, A), L = d.length(); m.position.copy(A); if (L < 1e-6) { m.scale.set(1e-4, 1e-4, 1e-4); return; } m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.scale.set(m.rr, L, m.rr); };
const ramp = (K, stops) => K.canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const beamMat = (K, c, tex) => new K.T.MeshBasicMaterial({ name: 'beam', color: c, alphaMap: tex, transparent: true, opacity: 0, depthWrite: false, side: K.T.DoubleSide });

// Door: the brass knob turns, the door opens a crack and a line of light escapes, then it swings wide; warm light floods
// out across the floor and motes of dust drift in the glow
def('door', { name: 'Door', group: 'idea', dur: 3, emotion: 'swings open to light', fit: [0.4, 0.36, 0.1], yaw: -0.45, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const W = 0.3, Hd = 0.6, paint = M.gloss(0x1f7a6a, { roughness: 0.2, clearcoat: 1 }), frameM = M.gloss(0xf4f1ea, { roughness: 0.3 }), brass = M.metal(C.gold, 0.18);
  const frame = [K.mesh(K.box(0.04, Hd + 0.04, 0.09, 0.012), frameM, 'frame', [-W / 2 - 0.02, (Hd + 0.04) / 2, 0]), K.mesh(K.box(0.04, Hd + 0.04, 0.09, 0.012), frameM, 'frame', [W / 2 + 0.02, (Hd + 0.04) / 2, 0]), K.mesh(K.box(W + 0.08, 0.045, 0.09, 0.012), frameM, 'lintel', [0, Hd + 0.022, 0]), K.mesh(K.box(W + 0.12, 0.02, 0.14, 0.008), frameM, 'step', [0, 0.01, 0.02])];
  const insideM = M.emit(0xfff1c8, 0, 0x14110e), inside = K.mesh(new T.PlaneGeometry(W, Hd), insideM, 'doorway', [0, Hd / 2 + 0.02, -0.03]);
  const panel = K.grp('door-panel', [K.mesh(K.box(W - 0.006, Hd - 0.006, 0.035, 0.01), paint, 'door', [W / 2, 0, 0]), K.mesh(K.box(W * 0.7, Hd * 0.38, 0.012, 0.008), paint, 'raised-panel', [W / 2, Hd * 0.2, 0.022]), K.mesh(K.box(W * 0.7, Hd * 0.34, 0.012, 0.008), paint, 'raised-panel', [W / 2, -Hd * 0.21, 0.022])], [-W / 2, Hd / 2 + 0.02, 0]);
  const knob = K.grp('knob', [K.mesh(new T.CylinderGeometry(0.022, 0.022, 0.006, 24).rotateX(PI / 2), brass, 'rosette'), K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.03, 12).rotateX(PI / 2).translate(0, 0, 0.015), brass, 'spindle'), K.mesh(new T.SphereGeometry(0.02, 24, 16), brass, 'knob-ball', [0, 0, 0.034])], [W - 0.04, -0.02, 0.018]);
  panel.add(knob);
  const crackM = M.emit(0xfff1c8, 0, 0xfff1c8), crack = K.mesh(K.box(0.006, Hd - 0.02, 0.006, 0.002), crackM, 'light-crack', [W / 2 - 0.004, Hd / 2 + 0.02, 0.02]);
  const spill = K.mesh(new T.PlaneGeometry(W * 1.1, 0.5), beamMat(K, 0xffd58a, ramp(K, [[0, '#ffffff'], [1, '#000000']])), 'light-spill', [0, 0.022, 0.27], [-PI / 2, 0, 0]);
  const shaft = K.mesh(new T.PlaneGeometry(W, Hd), beamMat(K, 0xffe6b0, ramp(K, [[0, '#000000'], [0.5, '#7a7a7a'], [1, '#000000']])), 'light-shaft', [0, Hd / 2 + 0.02, 0.06]);
  const glow = soft(K, 0xffe2a0, 0.5, 0); glow.position.set(0, Hd / 2, 0.08);
  const lamp = K.light(0xffd27a, 0, 1.6, [0, Hd / 2, 0.25]);
  const motes = []; const r = K.rng(140); for (let i = 0; i < 10; i++) { const m = soft(K, 0xffd27a, 0.012 + r() * 0.01, 0); m.ph = r(); m.x0 = (r() - 0.5) * W; m.y0 = 0.08 + r() * Hd * 0.8; motes.push(m); }
  const root = K.grp('door', [inside, ...frame, panel, crack, spill, shaft, glow, lamp, ...motes]);
  return { root, update(t, p) {
    knob.rotation.z = -0.8 * K.bump(p, 0.04, 0.16);
    const ajar = 0.22 * E.out(K.seg(p, 0.14, 0.24)), wide = E.back(K.seg(p, 0.34, 0.58), 1.4);
    panel.rotation.y = -(ajar + (1.5 - 0.22) * wide);
    crackM.emissiveIntensity = 2.2 * K.seg(p, 0.15, 0.2) * (1 - K.seg(p, 0.34, 0.4)); crack.visible = p > 0.14 && p < 0.4; crack.position.x = -W / 2 + W * Math.cos(ajar) + 0.004;
    const L = E.io(K.seg(p, 0.3, 0.58)); insideM.emissiveIntensity = 2.6 * Math.max(L, 0.4 * K.seg(p, 0.15, 0.24)); spill.material.opacity = 0.75 * L; shaft.material.opacity = 0.35 * L * (0.9 + 0.1 * Math.sin(t * 2)); glow.material.opacity = 0.7 * L; lamp.intensity = 2.6 * L;
    motes.forEach((m) => { const k = (t * 0.12 + m.ph) % 1; m.position.set(m.x0 + 0.03 * Math.sin(t * 0.8 + m.ph * 9), m.y0 + 0.06 * Math.sin(PI * 2 * k), 0.06 + 0.25 * k); m.material.opacity = 0.8 * L * Math.sin(PI * k); });
  } };
} });

// Stairs: a glossy ball waits on the top step, then hops down step by step, squashing and ringing on each landing,
// and rolls to a stop on the floor
def('stairs', { name: 'Stairs', group: 'idea', dur: 3, emotion: 'a ball hops down', fit: [0.4, 0.24, 0.14], yaw: -0.45, sway: 0.14, build(K) {
  const { T, M, C, E } = K;
  const N = 5, SW = 0.11, SH = 0.07, D = 0.24, COL = [0xe5483d, 0xff8a1e, 0xf2b705, 0x2fd27a, 0x2f8cff];
  const X0 = -0.22, steps = [];
  for (let i = 0; i < N; i++) { const h = (N - i) * SH; steps.push(K.mesh(K.box(SW, h, D, 0.012), M.gloss(0xf4f1ea, { roughness: 0.25 }), 'step', [X0 + i * SW, h / 2, 0]), K.mesh(K.box(SW - 0.004, 0.012, D - 0.004, 0.005), M.gloss(COL[i], { roughness: 0.2 }), 'tread', [X0 + i * SW, h + 0.004, 0])); }
  const R = 0.034, ball = K.mesh(new T.SphereGeometry(R, 40, 28), M.gloss(0x7a4dff, { roughness: 0.1, clearcoat: 1 }), 'ball');
  const STOPS = []; for (let i = 0; i < N; i++) STOPS.push([X0 + i * SW, (N - i) * SH + 0.01 + R]); STOPS.push([X0 + N * SW + 0.02, R]);
  const rings = STOPS.map(([x, y], i) => K.ring(COL[Math.min(i, N - 1)], { r0: 0.02, r1: 0.09, op: 0.8, at: [x, y - R + 0.002, 0] }));
  const root = K.grp('stairs', [...steps, ball, ...rings]);
  const H0 = 0.1, HS = 0.14;
  return { root, update(t, p) {
    let x = STOPS[0][0], y = STOPS[0][1], sq = 0;
    for (let i = 0; i < N; i++) { const a = H0 + i * HS, k = K.seg(p, a, a + HS * 0.8); if (p >= a) { const A = STOPS[i], B = STOPS[i + 1]; x = K.lerp(A[0], B[0], k); y = K.lerp(A[1], B[1], k * k) + 0.07 * Math.sin(PI * k); } sq = Math.max(sq, K.bump(p, a + HS * 0.78, a + HS * 0.98)); rings[i + 1].at(K.seg(p, a + HS * 0.8, a + HS * 1.4)); }
    const roll = E.out(K.seg(p, H0 + N * HS, 1)); x += 0.04 * roll;
    sq = Math.max(sq, 0.6 * K.bump(p, 0.0, 0.08));
    ball.position.set(x, y - R * 0.18 * sq, 0); ball.scale.set(1 + 0.16 * sq, 1 - 0.2 * sq, 1 + 0.16 * sq); ball.rotation.z = -(x - STOPS[0][0]) / R;
  } };
} });

// Signpost: the three arrows spin round the post like a roulette wheel, slow down one by one and settle; the green
// O(n) arrow wins: it lights up, wiggles and sparkles at its tip
def('signpost', { name: 'Signpost', group: 'idea', dur: 3, emotion: 'arrows spin to a choice', fit: [0.4, 0.4, 0.08], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x8a5530, { roughness: 0.35, clearcoat: 0.6 });
  const post = K.mesh(new T.CylinderGeometry(0.022, 0.026, 0.72, 20), wood, 'post', [0, 0.36, 0]);
  const cap = K.mesh(new T.SphereGeometry(0.03, 20, 14), M.metal(C.gold, 0.18), 'post-cap', [0, 0.73, 0]);
  const mound = K.mesh(new T.SphereGeometry(0.12, 32, 16, 0, PI * 2, 0, PI / 2), M.gloss(0x5fbf6a, { roughness: 0.4 }), 'grass', [0, 0, 0], null, [1, 0.35, 1]);
  const SG = [['O(n)', 0x1f9d55, 0.62, -0.5, 2], ['O(n²)', 0x2f6fe0, 0.5, PI + 0.35, 3], ['O(2ⁿ)', 0xd8342c, 0.38, 0.95, 2]];
  const arrowShape = poly(T, [[0, -0.036], [0.25, -0.036], [0.31, 0], [0.25, 0.036], [0, 0.036]]);
  const signs = SG.map(([txt, col, y, ang, turns]) => { const m = M.gloss(col, { roughness: 0.22, clearcoat: 1, emissive: new T.Color(col), emissiveIntensity: 0 }); const lab = K.label(txt, { w: 512, h: 128, size: 78, color: '#ffffff' });
    const front = K.mesh(new T.PlaneGeometry(0.22, 0.055), new T.MeshBasicMaterial({ name: 'sign-label', map: lab, transparent: true, depthWrite: false }), 'sign-label', [0.14, 0, 0.0135]), back = K.mesh(new T.PlaneGeometry(0.22, 0.055), new T.MeshBasicMaterial({ name: 'sign-label', map: lab, transparent: true, depthWrite: false }), 'sign-label', [0.14, 0, -0.0135], [0, PI, 0]);
    const inner = K.grp('arrow', [K.mesh(extKeep(K, arrowShape, 0.024, 0.006, 2, 4), m, 'arrow-sign', [0.02, 0, 0]), front, back]); const g = K.grp('sign', [inner], [0, y, 0]); g.inner = inner; g.ang = ang; g.turns = turns; g.m = m; return g; });
  const tw = K.star(0xffffff, 0.12, 0), sp = soft(K, 0x9ff2c6, 0.12, 0);
  const root = K.grp('signpost', [mound, post, cap, ...signs, tw, sp]);
  const tip = new T.Vector3();
  return { root, update(t, p) {
    signs.forEach((g, i) => { const k = E.out(K.seg(p, 0.06, 0.5 + i * 0.1)); g.rotation.y = g.ang + (1 - k) * g.turns * PI * 2 * (i % 2 ? -1 : 1); g.position.y = SG[i][2] + 0.006 * Math.sin(PI * 6 * k) * (1 - k); });
    const win = K.bump(p, 0.7, 0.98); signs[0].m.emissiveIntensity = 0.22 * K.seg(p, 0.66, 0.72) * (0.8 + 0.2 * Math.sin(t * 5)); signs[0].inner.rotation.z = 0.12 * K.wob(p, 0.7, 0.95, 3); signs[0].inner.scale.setScalar(1 + 0.08 * win);
    tip.set(0.33, 0, 0.02); signs[0].inner.localToWorld(tip); tw.position.copy(tip); tw.material.opacity = win; tw.material.rotation = t; sp.position.copy(tip); sp.material.opacity = 0.7 * win;
  } };
} });

// Stop sign: the sign hops up off its pole and slams back down; the pole shudders, dust puffs from the base, a red
// warning glow pulses twice and the sign wobbles to a stop
def('stopsign', { name: 'Stop sign', group: 'idea', dur: 2.6, emotion: 'slams in, shakes', fit: [0.4, 0.42, 0.06], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const oct = (r) => { const s = new T.Shape(); for (let i = 0; i < 8; i++) { const a = (i * PI) / 4 + PI / 8; if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a)); else s.lineTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
  const redM = M.gloss(0x9c0d14, { roughness: 0.36, clearcoat: 0.35, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 });
  const txt = K.label('STOP', { w: 512, h: 256, size: 160, color: '#ffffff', weight: 900, font: '"Red Hat Display", "Arial Black", Arial, sans-serif' });
  const sign = K.grp('sign', [K.mesh(K.ext(oct(0.2), 0.03, 0.008, 3, 4), M.gloss(0xffffff, { roughness: 0.25 }), 'border'), K.mesh(K.ext(oct(0.175), 0.012, 0.004, 2, 4), redM, 'face', [0, 0, 0.02]), K.mesh(new T.PlaneGeometry(0.26, 0.13), new T.MeshBasicMaterial({ name: 'stop-text', map: txt, transparent: true, depthWrite: false }), 'stop-text', [0, 0, 0.0275])]);
  const holder = K.grp('sign-holder', [sign], [0, 0.6, 0]);
  const pole = K.grp('pole', [K.mesh(new T.CylinderGeometry(0.016, 0.016, 0.42, 16), M.metal(0xb9c0c9, 0.32), 'pole', [0, 0.21, -0.025])]);
  const base = K.mesh(new T.CylinderGeometry(0.09, 0.1, 0.03, 32), M.gloss(0x9a948c, { roughness: 0.5 }), 'base', [0, 0.015, -0.025]);
  const dust = K.puff({ n: 6, seed: 150, c: 0xc9bca8, size: 0.1, up: 0.06, w: 0.45, life: 0.8, op: 0.5, at: [0, 0.03, 0] });
  const glow = soft(K, 0xff6a5a, 0.6, 0); glow.position.set(0, 0.6, -0.08);
  const ring = K.ring(0xff5a4a, { flat: false, r0: 0.2, r1: 0.42, op: 0.7, at: [0, 0.6, -0.04] });
  const root = K.grp('stopsign', [base, pole, holder, dust, glow, ring]);
  return { root, update(t, p, v) {
    const up = E.out(K.seg(p, 0, 0.12)), down = E.in2(K.seg(p, 0.12, 0.22)), land = K.bump(p, 0.215, 0.3);
    holder.position.y = 0.6 + 0.12 * up * (1 - down); holder.scale.set(1 + 0.08 * land, 1 - 0.12 * land, 1);
    holder.rotation.z = 0.1 * K.wob(p, 0.22, 0.9, 4) + 0.05 * up * (1 - down); pole.rotation.z = 0.025 * K.wob(p, 0.22, 0.7, 5);
    redM.emissiveIntensity = 0.6 * (K.bump(p, 0.22, 0.4) + K.bump(p, 0.46, 0.64)); glow.material.opacity = 0.6 * (K.bump(p, 0.22, 0.4) + K.bump(p, 0.46, 0.64));
    dust.at((p - 0.215) * 2.6); ring.at(K.seg(p, 0.22, 0.44));
    const hit = K.bump(p, 0.215, 0.27); if (hit > 0.05) v.shake = [0.016 * hit * Math.sin(t * 95), 0.012 * hit];
  } };
} });

// Speech bubble: it shrinks away, pops back in with a bounce, three dots type in a wave, and then "Hi!" appears with a
// sparkle
def('speech', { name: 'Speech bubble', group: 'idea', dur: 2.8, emotion: 'pops, dots type', fit: [0.34, 0.44, 0.06], sway: 0.22, build(K) {
  const { T, M, C, E } = K;
  const w = 0.23, h = 0.14, r = 0.08, s = new T.Shape();
  s.moveTo(-w, 0); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); s.lineTo(-0.14, -h); s.lineTo(-0.2, -h - 0.09); s.lineTo(-0.06, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r);
  const bub = K.mesh(extKeep(K, s, 0.06, 0.02, 5, 16), M.gloss(0x2f6fe0, { roughness: 0.16, clearcoat: 1 }), 'bubble');
  const dots = [-1, 0, 1].map((i) => K.mesh(new T.SphereGeometry(0.024, 24, 16), M.gloss(0xffffff, { roughness: 0.15 }), 'typing-dot', [i * 0.075, 0, 0.036]));
  const txtM = new T.MeshBasicMaterial({ name: 'speech-text', map: K.label('Hi!', { w: 512, h: 256, size: 200, color: '#ffffff', weight: 900, font: '"Red Hat Display", "Arial Black", Arial, sans-serif' }), transparent: true, opacity: 0, depthWrite: false });
  const txt = K.mesh(new T.PlaneGeometry(0.3, 0.15), txtM, 'speech-text', [0, 0.005, 0.037]);
  const holder = K.grp('speech', [bub, ...dots, txt], [0, 0.46, 0]);
  const tws = [[0.2, 0.17], [-0.21, 0.13]].map(() => K.star(0xffffff, 0.1, 0));
  const ring = K.ring(0x6f9bff, { flat: false, r0: 0.16, r1: 0.36, op: 0.6, at: [0, 0.46, -0.03] });
  const root = K.grp('speech-root', [holder, ...tws, ring]);
  return { root, update(t, p) {
    const pre = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, pop = E.back(K.seg(p, 0.1, 0.24), 2.2), sc = Math.max(pre, p >= 0.1 ? pop : 0);
    holder.scale.setScalar(Math.max(0.001, sc)); holder.visible = sc > 0.005; holder.rotation.z = 0.08 * K.wob(p, 0.12, 0.4, 2) + 0.03 * Math.sin(t * 1.4); holder.position.y = 0.46 + 0.01 * Math.sin(t * 2);
    const typing = K.seg(p, 0.24, 0.62), show = K.seg(p, 0.64, 0.72), atEnd = p < 0.1 ? 1 : show;
    dots.forEach((d, i) => { const ph = typing * 3 * PI * 2 - i * 0.9; d.position.y = 0.03 * Math.max(0, Math.sin(ph)) * (typing > 0 && typing < 1 ? 1 : 0); d.scale.setScalar(Math.max(0.001, 1 - atEnd)); d.visible = atEnd < 0.99; });
    txtM.opacity = atEnd; txt.scale.setScalar(0.7 + 0.3 * E.back(Math.min(1, atEnd * 1.2), 2));
    tws.forEach((st, i) => { st.position.set(i ? -0.21 : 0.2, 0.46 + (i ? 0.13 : 0.17), 0.05); st.material.opacity = K.bump(p, 0.66 + i * 0.06, 0.82 + i * 0.06); st.material.rotation = t; });
    ring.at(K.seg(p, 0.1, 0.32));
  } };
} });
// Thought bubble: the bubble shrinks away; three little puffs pop up one after another, the cloud blooms puff by puff,
// and a gold gear appears inside and starts turning with a twinkle
def('thought', { name: 'Thought bubble', group: 'idea', dur: 3, emotion: 'puffs grow', fit: [0.38, 0.44, 0.06], sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const cm = M.gloss(0xf3f6ff, { roughness: 0.3, clearcoat: 0.6, sheen: 0.6, sheenColor: new T.Color(0xcfdcff) });
  const PUFF = [[0, 0, 0.13], [-0.13, -0.02, 0.1], [0.13, -0.015, 0.105], [-0.07, 0.075, 0.1], [0.07, 0.08, 0.1], [0, -0.065, 0.1], [-0.2, -0.05, 0.07], [0.21, -0.05, 0.07]];
  const puffs = PUFF.map(([x, y, r]) => K.mesh(new T.SphereGeometry(r, 32, 24), cm, 'puff', [x, y, 0], null, [1, 1, 0.55]));
  const cloud = K.grp('cloud', puffs, [0.03, 0.53, 0]);
  const DOTS = [[-0.21, 0.31, 0.036], [-0.27, 0.23, 0.025], [-0.31, 0.17, 0.016]];
  const dots = DOTS.map(([x, y, r]) => K.mesh(new T.SphereGeometry(r, 24, 16), cm, 'thought-dot', [x, y, 0], null, [1, 1, 0.7]));
  const gold = M.metal(C.gold, 0.2);
  const gear = K.grp('gear', [K.mesh(new T.TorusGeometry(0.045, 0.016, 12, 32), gold, 'gear-rim'), K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.03, 16).rotateX(PI / 2), gold, 'gear-hub')]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; gear.add(K.mesh(K.box(0.026, 0.024, 0.024, 0.005), gold, 'gear-tooth', [0.064 * Math.cos(a), 0.064 * Math.sin(a), 0], [0, 0, a])); }
  gear.position.set(0.03, 0.54, 0.08);
  const tw = K.star(0xffffff, 0.1, 0), glow = soft(K, 0xffe08a, 0.22, 0); glow.position.set(0.03, 0.54, 0.06);
  const root = K.grp('thought', [cloud, ...dots, gear, glow, tw]);
  return { root, update(t, p) {
    const pre = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    dots.forEach((d, i) => { const k = E.back(K.seg(p, 0.1 + (2 - i) * 0.05, 0.18 + (2 - i) * 0.05), 2.4); d.scale.setScalar(Math.max(0.001, Math.max(pre, p >= 0.1 ? k : 0))); d.visible = d.scale.x > 0.005; d.position.y = DOTS[i][1] + 0.006 * Math.sin(t * 2 + i); });
    puffs.forEach((m, i) => { const a = 0.26 + i * 0.03, k = E.back(K.seg(p, a, a + 0.12), 2), s = Math.max(pre, p >= 0.1 ? k : 0); m.scale.set(s, s, 0.55 * s); m.visible = s > 0.005; });
    cloud.scale.setScalar(1 + 0.02 * Math.sin(t * 2)); cloud.position.y = 0.53 + 0.008 * Math.sin(t * 1.4);
    const gk = E.back(K.seg(p, 0.56, 0.68), 2.2), gs = Math.max(pre, p >= 0.1 ? gk : 0); gear.scale.setScalar(Math.max(0.001, gs)); gear.visible = gs > 0.005; gear.rotation.z = -1.2 * t - 4 * E.out(K.seg(p, 0.56, 0.9));
    glow.material.opacity = 0.6 * gs; tw.position.set(0.1, 0.62, 0.1); tw.material.opacity = K.bump(p, 0.72, 0.92); tw.material.rotation = t;
  } };
} });

// Top hat: it crouches, springs up and somersaults, landing upside down with a thump; two white rabbit ears pop out
// of it and twitch while sparkles float up
def('tophat', { name: 'Top hat', group: 'idea', dur: 3, emotion: 'flips, sparkles rise', fit: [0.36, 0.33, 0.1], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const black = M.gloss(0x141418, { roughness: 0.22, clearcoat: 1 }), band = M.gloss(0xc8322a, { roughness: 0.3 });
  const hp = [0, 0, 0.2, 0, 0.215, 0.008, 0.2, 0.016, 0.13, 0.022, 0.12, 0.03, 0.125, 0.3, 0.13, 0.31, 0, 0.31];
  const hat = K.grp('hat', [K.mesh(K.lathe(hp, 64), black, 'hat'), K.mesh(new T.CylinderGeometry(0.1235, 0.1215, 0.045, 64, 1, true), band, 'band', [0, 0.06, 0]), K.mesh(new T.CircleGeometry(0.118, 48), M.matte(0x050506, 0.9), 'hat-opening', [0, -0.001, 0], [PI / 2, 0, 0])], [0, -0.155, 0]);
  const flip = K.grp('flip', [hat], [0, 0.155, 0]);
  const white = M.gloss(0xfbfaf7, { roughness: 0.3, sheen: 0.8, sheenColor: new T.Color(0xffffff) }), pink = M.gloss(0xffa6c0, { roughness: 0.35 });
  const ear = (s) => K.grp('ear', [K.mesh(new T.CapsuleGeometry(0.026, 0.13, 8, 16).translate(0, 0.09, 0), white, 'ear'), K.mesh(new T.CapsuleGeometry(0.013, 0.1, 8, 12).translate(0, 0.09, 0), pink, 'ear-inner', [0, 0.004, 0.017], null, [1, 1, 0.4])], [s * 0.035, 0.3, 0]);
  const ears = [ear(-1), ear(1)];
  const ring = K.ring(0xffffff, { r0: 0.15, r1: 0.36, op: 0.55, at: [0, 0.004, 0] });
  const motes = []; const r = K.rng(160); for (let i = 0; i < 12; i++) { const m = soft(K, i % 3 ? 0xffd24a : 0xff7ad9, 0.016 + r() * 0.012, 0); m.ph = r(); m.dx = (r() - 0.5) * 0.18; motes.push(m); }
  const tws = [0, 1].map(() => K.star(0xffffff, 0.09, 0));
  const root = K.grp('tophat', [flip, ...ears, ring, ...motes, ...tws]);
  return { root, update(t, p, v) {
    const crouch = K.bump(p, 0.04, 0.16), air = K.seg(p, 0.14, 0.4), land = K.bump(p, 0.39, 0.47);
    flip.position.y = 0.155 + 0.3 * 4 * air * (1 - air); flip.rotation.x = PI * E.io(air);
    flip.scale.set(1 + 0.08 * (crouch + land), 1 - 0.14 * (crouch + land), 1 + 0.08 * (crouch + land));
    ring.at(K.seg(p, 0.39, 0.56)); if (land > 0.1) v.shake = [0.006 * land * Math.sin(t * 90), 0.005 * land];
    ears.forEach((e, i) => { const k = E.back(K.seg(p, 0.5 + i * 0.04, 0.62 + i * 0.04), 2.2); e.scale.set(1, Math.max(0.001, k), 1); e.visible = k > 0.01; e.rotation.z = (i ? -1 : 1) * (0.18 + 0.08 * Math.sin(t * 3 + i)) + (i ? -0.25 : 0) * K.bump(p, 0.74, 0.8); });
    motes.forEach((m) => { const k = ((t * 0.3 + m.ph) % 1); m.position.set(m.dx * (1 + k), 0.32 + 0.32 * k, 0.04 * Math.sin(t + m.ph * 6)); m.material.opacity = K.seg(p, 0.5, 0.58) * 0.9 * Math.sin(PI * k); });
    tws.forEach((s, i) => { s.position.set(i ? 0.12 : -0.13, 0.48 + i * 0.08, 0.05); s.material.opacity = K.bump(p, 0.6 + i * 0.1, 0.78 + i * 0.1); s.material.rotation = t; });
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.4 * 4 * air * (1 - air));
  } };
} });

// Glasses: the glasses lift away and the code card behind goes blurry; they swoop back in, unfold their arms, land on
// the card's nose line, the text snaps sharp and a glint sweeps both lenses
def('glasses', { name: 'Glasses', group: 'idea', dur: 3, emotion: 'slide on, glint', fit: [0.34, 0.42, 0.06], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const draw = (blur) => K.canvasTex(512, 320, (g, w, h) => { g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h); g.filter = blur ? 'blur(9px)' : 'none'; g.fillStyle = '#1f4fa3'; g.font = '800 120px "Red Hat Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('O(n)', w / 2, h / 2 - 10); g.fillStyle = 'rgba(40,40,50,0.35)'; g.fillRect(110, 250, 290, 14); g.filter = 'none'; });
  const sharpM = new T.MeshStandardMaterial({ name: 'card-sharp', map: draw(false), roughness: 0.5, transparent: true, opacity: 1 }), blurM = new T.MeshStandardMaterial({ name: 'card-blur', map: draw(true), roughness: 0.5, transparent: true, opacity: 0, depthWrite: false });
  const card = K.grp('card', [K.mesh(K.box(0.52, 0.34, 0.012, 0.014), M.gloss(0xe9e3d8, { roughness: 0.4 }), 'card-back', [0, 0, -0.008]), K.mesh(new T.PlaneGeometry(0.5, 0.31), sharpM, 'card'), K.mesh(new T.PlaneGeometry(0.5, 0.31), blurM, 'card-blurred', [0, 0, 0.001])], [0, 0.44, -0.06]);
  const frameM = M.gloss(0x1b1d22, { roughness: 0.18, clearcoat: 1 }), lensM = M.glass(0xdff0ff, { opacity: 0.16 });
  const rims = [-1, 1].map((s) => K.mesh(new T.TorusGeometry(0.075, 0.011, 12, 48), frameM, 'rim', [s * 0.095, 0, 0]));
  const lenses = [-1, 1].map((s) => K.mesh(new T.CircleGeometry(0.072, 40), lensM, 'lens', [s * 0.095, 0, 0.001]));
  const bridgePts = []; for (let i = 0; i <= 12; i++) { const a = PI - (i / 12) * PI; bridgePts.push([0.022 * Math.cos(a), 0.02 + 0.012 * Math.sin(a), 0]); }
  const bridge = K.mesh(K.tube(bridgePts, 0.007, 24, 8), frameM, 'bridge');
  const temples = [-1, 1].map((s) => { const g = K.grp('temple', [K.mesh(K.box(0.012, 0.012, 0.2, 0.004), frameM, 'temple', [0, 0, -0.1])], [s * 0.172, 0.01, 0]); g.s = s; return g; });
  const specs = K.grp('glasses', [...rims, ...lenses, bridge, ...temples]);
  const glint = K.sweep(0xffffff, 0.24), tws = [0, 1].map(() => K.star(0xffffff, 0.1, 0));
  const root = K.grp('glasses-root', [card, specs, glint, ...tws]);
  const REST = [0, 0.45, 0.06];
  return { root, update(t, p) {
    const away = E.in(K.seg(p, 0, 0.1)), come = E.out(K.seg(p, 0.14, 0.46)), unf = E.back(K.seg(p, 0.3, 0.44), 1.6);
    const out = p < 0.12 ? away : 1 - come;
    specs.position.set(REST[0] - 0.4 * out, REST[1] + 0.3 * out, REST[2] + 0.1 * out); specs.rotation.set(0.3 * out, 0.5 * out, -0.4 * out + 0.06 * K.wob(p, 0.46, 0.7, 2));
    const fold = p < 0.12 ? away : 1 - unf; temples.forEach((g) => { g.rotation.y = -g.s * (PI / 2) * fold; });
    const blur = p < 0.12 ? away : 1 - E.io(K.seg(p, 0.46, 0.56)); blurM.opacity = blur; sharpM.opacity = 1 - 0.85 * blur;
    glint.at(K.seg(p, 0.6, 0.78), [-0.2, 0.52, 0.08], [0.2, 0.38, 0.08]);
    tws.forEach((s, i) => { s.position.set(i ? 0.13 : -0.06, 0.5 - i * 0.03, 0.08); s.material.opacity = K.bump(p, 0.66 + i * 0.06, 0.84 + i * 0.06); s.material.rotation = t; });
  } };
} });

// Binoculars: they rise from the table and turn to face ahead, the focus wheel spins, the coated lenses flash with a
// glint, and they scan left and right
def('binoculars', { name: 'Binoculars', group: 'idea', dur: 3, emotion: 'raise, lenses glint', fit: [0.36, 0.34, 0.1], yaw: -0.45, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const body = M.gloss(0x2f4a3a, { roughness: 0.42, clearcoat: 0.3 }), chrome = M.metal(0xd6dce4, 0.22), rubber = M.gloss(0x1b1d22, { roughness: 0.5 }), coat = M.gloss(0x2a2f74, { roughness: 0.02, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6 });
  const barrel = (s) => K.grp('barrel', [K.mesh(new T.CylinderGeometry(0.055, 0.05, 0.2, 40).rotateX(PI / 2), body, 'barrel'), K.mesh(new T.CylinderGeometry(0.066, 0.058, 0.05, 40).rotateX(PI / 2), body, 'objective-hood', [0, 0, 0.12]), K.mesh(new T.TorusGeometry(0.062, 0.006, 10, 40), chrome, 'objective-ring', [0, 0, 0.146]), K.mesh(new T.CircleGeometry(0.058, 40), coat, 'lens', [0, 0, 0.141]), K.mesh(new T.CylinderGeometry(0.034, 0.038, 0.05, 32).rotateX(PI / 2), rubber, 'eyecup', [0, 0, -0.12]), K.mesh(new T.TorusGeometry(0.052, 0.005, 10, 40), chrome, 'trim', [0, 0, -0.07])], [s * 0.07, 0, 0]);
  const bl = barrel(-1), br = barrel(1);
  const hinge = K.mesh(K.box(0.07, 0.03, 0.12, 0.012), body, 'hinge', [0, 0.03, -0.02]);
  const wheel = K.grp('focus-wheel', [K.mesh(new T.CylinderGeometry(0.022, 0.022, 0.04, 24).rotateZ(PI / 2), chrome, 'focus-wheel')], [0, 0.055, -0.05]);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; wheel.add(K.mesh(K.box(0.04, 0.004, 0.004, 0.001), M.gloss(0x8a9099), 'knurl', [0, 0.022 * Math.cos(a), 0.022 * Math.sin(a)], [a, 0, 0])); }
  const strapPts = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * PI; strapPts.push([-0.12 * Math.cos(a), -0.06 - 0.09 * Math.sin(a), -0.06]); }
  const strap = K.mesh(K.tube(strapPts, 0.006, 40, 6), M.gloss(0x8a5530, { roughness: 0.5 }), 'strap');
  const bino = K.grp('binoculars', [bl, br, hinge, wheel, strap]);
  const holder = K.grp('holder', [bino], [0, 0.12, 0]);
  const flashes = [-1, 1].map((s) => soft(K, 0xbfe0ff, 0.12, 0));
  const glint = K.sweep(0xffffff, 0.2), tws = [0, 1].map(() => K.star(0xffffff, 0.09, 0));
  const root = K.grp('binoculars-root', [holder, ...flashes, glint, ...tws]);
  const lp = new T.Vector3();
  return { root, update(t, p) {
    const lift = E.back(K.seg(p, 0.06, 0.3), 1.3), scan = K.seg(p, 0.66, 0.96);
    holder.position.y = 0.12 + 0.22 * lift + 0.008 * Math.sin(t * 2) * lift; holder.rotation.set(0.5 * (1 - lift) - 0.08 * lift, -0.6 * (1 - lift) + 0.25 * Math.sin(PI * 2 * scan) * K.bump(p, 0.66, 0.98), 0);
    wheel.rotation.x = 7 * E.io(K.seg(p, 0.3, 0.5)); bl.position.x = -0.07 - 0.006 * K.bump(p, 0.32, 0.48); br.position.x = 0.07 + 0.006 * K.bump(p, 0.32, 0.48);
    const fl = K.bump(p, 0.5, 0.62); [bl, br].forEach((b, i) => { lp.set(0, 0, 0.16); b.localToWorld(lp); flashes[i].position.copy(lp); flashes[i].material.opacity = 0.9 * fl; });
    glint.at(K.seg(p, 0.5, 0.64), [-0.15, 0.4, 0.2], [0.15, 0.3, 0.2]);
    tws.forEach((s, i) => { s.position.copy(flashes[i].position); s.position.y += 0.03; s.material.opacity = K.bump(p, 0.52 + i * 0.04, 0.68 + i * 0.04); s.material.rotation = t; });
  } };
} });

// Fishing rod: the rod winds back and casts; the bobber sails out and plops into the pond; it bobs, dips twice (a bite!),
// the rod strikes, and a golden fish leaps out on the line in a splash and swings up to the rod tip
def('fishing', { name: 'Fishing rod', group: 'idea', dur: 3.4, emotion: 'casts, catches', fit: [0.42, 0.34, 0.12], yaw: -0.25, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const L = 0.56, rodM = M.gloss(0x1f3a7a, { roughness: 0.2, clearcoat: 1 }), cork = M.gloss(0xc89a64, { roughness: 0.55 }), chrome = M.metal(0xd6dce4, 0.22);
  const rodG = K.grp('rod', [K.mesh(new T.CylinderGeometry(0.004, 0.011, L, 16).translate(0, L / 2, 0), rodM, 'rod'), K.mesh(new T.CylinderGeometry(0.016, 0.016, 0.12, 20).translate(0, 0.06, 0), cork, 'handle'), K.grp('reel', [K.mesh(new T.CylinderGeometry(0.03, 0.03, 0.024, 24).rotateZ(PI / 2), chrome, 'reel'), K.mesh(K.box(0.006, 0.045, 0.006, 0.002), chrome, 'reel-handle', [0.016, 0.02, 0])], [0.024, 0.14, 0])], [-0.32, 0.06, 0]);
  const pond = K.mesh(new T.CylinderGeometry(0.22, 0.22, 0.012, 64), M.gloss(0x3a8cff, { roughness: 0.03, clearcoat: 1 }), 'pond', [0.17, 0.006, 0]);
  const bank = K.mesh(new T.TorusGeometry(0.225, 0.016, 10, 64), M.gloss(0x5fbf6a, { roughness: 0.4 }), 'pond-bank', [0.17, 0.008, 0], [PI / 2, 0, 0]);
  const bob = K.grp('bobber', [K.mesh(new T.SphereGeometry(0.02, 20, 10, 0, PI * 2, 0, PI / 2), M.gloss(0xe5483d, { roughness: 0.15 }), 'bobber-top'), K.mesh(new T.SphereGeometry(0.02, 20, 10, 0, PI * 2, PI / 2, PI / 2), M.gloss(0xffffff, { roughness: 0.15 }), 'bobber-bottom'), K.mesh(new T.CylinderGeometry(0.003, 0.003, 0.02, 8), M.gloss(0xe5483d), 'bobber-stem', [0, 0.026, 0])]);
  const fishM = M.gloss(0xffa21a, { roughness: 0.12, clearcoat: 1, metalness: 0.2 });
  const fish = K.grp('fish', [K.mesh(new T.SphereGeometry(0.04, 32, 20), fishM, 'fish-body', [0, 0, 0], null, [1.7, 1, 0.55]), K.mesh(extKeep(K, poly(T, [[0, 0], [0.05, 0.035], [0.05, -0.035]]), 0.008, 0.002, 1, 4), fishM, 'tail', [-0.085, 0, 0]), K.mesh(new T.SphereGeometry(0.008, 12, 8), M.gloss(0x111111, { roughness: 0.05 }), 'eye', [0.04, 0.012, 0.019]), K.mesh(extKeep(K, poly(T, [[0, 0], [0.03, 0.03], [-0.02, 0.02]]), 0.004, 0.001, 1, 4), fishM, 'fin', [0, 0.04, 0])]);
  const line = rod(K, M.gloss(0xf4f1ea, { roughness: 0.3 }), 0.0018, 'line');
  const ripples = [0, 1].map(() => K.ring(0xffffff, { r0: 0.02, r1: 0.12, op: 0.7, at: [0.2, 0.014, 0] }));
  const splash = K.bits({ n: 12, seed: 170, geo: new T.SphereGeometry(1, 8, 6), mat: [M.gloss(0x9fd0ff, { roughness: 0.05 })], v: 0.8, spread: 1.2, g: -2.4, size: 0.008, life: 0.5, dir: [0, 1, 0], at: [0.2, 0.015, 0], floor: 0 });
  const tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('fishing', [pond, bank, rodG, bob, fish, line, ...ripples, splash, tw]);
  const tip = new T.Vector3(), W = new T.Vector3(0.2, 0.018, 0), q = new T.Vector3(), mouth = new T.Vector3();
  const ang = (p) => { const k = [[0, -0.55], [0.12, 0.45], [0.22, -1.0], [0.56, -1.0], [0.62, -0.35], [0.86, -0.5], [1, -0.5]]; for (let i = 0; i < k.length - 1; i++) { const [a, va] = k[i], [b, vb] = k[i + 1]; if (p <= b) return va + (vb - va) * E.io(K.seg(p, a, b)); } return -0.5; };
  return { root, update(t, p) {
    rodG.rotation.z = ang(p) + 0.03 * Math.sin(t * 2); rodG.updateMatrixWorld(); tip.set(0, L, 0); rodG.localToWorld(tip);
    const cast = K.seg(p, 0.2, 0.36), jump = K.seg(p, 0.64, 0.86);
    if (p < 0.2 || p >= 0.86) { const sw = p >= 0.86 ? 0.03 * Math.sin(t * 3) : 0.02 * Math.sin(t * 2.4); q.set(tip.x + sw, tip.y - 0.16, 0); }
    else if (p < 0.36) { q.set(K.lerp(tip.x, W.x, cast), K.lerp(tip.y - 0.16, W.y, cast) + 0.22 * Math.sin(PI * cast), 0); }
    else { const dip = 0.02 * (K.bump(p, 0.5, 0.53) + K.bump(p, 0.54, 0.57)); q.set(W.x + 0.003 * Math.sin(t * 3), W.y + 0.004 * Math.sin(t * 4) - dip, 0); }
    const hooked = p >= 0.64;
    bob.visible = !hooked || p < 0.66; bob.position.copy(q); bob.rotation.z = 0.15 * Math.sin(t * 3);
    if (hooked) { const end = new T.Vector3(tip.x + 0.03 * Math.sin(t * 3), tip.y - 0.2, 0); fish.position.set(K.lerp(W.x, end.x, E.io(jump)), K.lerp(W.y - 0.02, end.y, E.io(jump)) + 0.16 * Math.sin(PI * jump), 0.02); fish.rotation.set(0, 0, PI / 2 + 0.6 * Math.sin(t * 16) * (1 - 0.7 * K.seg(p, 0.86, 1)) * Math.min(1, jump * 4)); fish.visible = true; mouth.set(0.075, 0, 0).applyEuler(fish.rotation).add(fish.position); placeRod(K, line, tip, mouth); }
    else { fish.visible = false; placeRod(K, line, tip, new T.Vector3(q.x, q.y + 0.03, 0)); }
    ripples[0].at(K.seg(p, 0.36, 0.52)); ripples[1].at(K.seg(p, 0.5, 0.66)); splash.at((p - 0.64) * 3);
    tw.position.set(fish.position.x + 0.06, fish.position.y + 0.06, 0.05); tw.material.opacity = hooked ? K.bump(p, 0.86, 1) : 0; tw.material.rotation = t;
  } };
} });

})();
