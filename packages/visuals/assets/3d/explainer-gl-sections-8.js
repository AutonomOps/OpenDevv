// explainer-gl-sections-8.js: section starters 66-75: spring, gavel, stamp, thermometer, gauge, barchart, piechart,
// calculator, abacus, piggybank.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };

// 66 ─ Spring: a ball squeezes the coil down, it lets go and launches the ball high, the ball falls back and the coil
// catches it with a bounce
def('spring', { name: 'Spring', group: 'section', dur: 3, emotion: 'compresses, launches', fit: [0.5, 0.42, 0.1], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const steel = M.metal(0xd6dce4, 0.18), red = M.gloss(C.red, { roughness: 0.14 }), dark = M.gloss(0x24262b, { roughness: 0.3 });
  const base = K.mesh(new T.CylinderGeometry(0.13, 0.14, 0.03, 48), dark, 'base', [0, 0.015, 0]);
  const H = 0.3, hp = []; for (let i = 0; i <= 180; i++) { const u = i / 180, a = u * 6 * 2 * PI; hp.push([0.08 * Math.cos(a), u * H, 0.08 * Math.sin(a)]); }
  const coil = K.grp('spring', [K.mesh(K.tube(hp, 0.011, 540, 10), steel, 'coil')], [0, 0.03, 0]);
  const cap = K.mesh(new T.CylinderGeometry(0.095, 0.095, 0.02, 40), M.metal(0xc8ced6, 0.25), 'top-plate');
  const ball = K.mesh(new T.SphereGeometry(0.075, 48, 32), red, 'ball');
  const lines = [-0.04, 0, 0.04].map((x) => K.mesh(K.box(0.006, 0.16, 0.006, 0.002), M.add(0xffffff, 0), 'speed-line', [x, 0, 0.06]));
  const ring = K.ring(0xffffff, { r0: 0.08, r1: 0.32, op: 0.6 }), ring2 = K.ring(0xffffff, { r0: 0.08, r1: 0.26, op: 0.5 });
  const sp = K.sparks({ n: 20, seed: 66, c: [0xffffff, 0xffe08a], size: 0.022, v: 0.8, spread: 1.6, g: -1, life: 0.5 });
  const root = K.grp('spring-root', [base, coil, cap, ball, ...lines, ring, ring2, sp]);
  return { root, update(t, p) {
    const press = E.in(K.seg(p, 0.04, 0.26)), rel = E.out(K.seg(p, 0.26, 0.31));
    let h = p < 0.26 ? 1 - 0.55 * press : 0.45 + 0.55 * rel + 0.22 * K.wob(p, 0.29, 0.7, 3);
    h -= 0.3 * K.bump(p, 0.74, 0.86); h += 0.06 * K.wob(p, 0.86, 1, 2);
    coil.scale.set(1, Math.max(0.2, h), 1);
    const topY = 0.03 + H * h + 0.01; cap.position.y = topY;
    const f = K.seg(p, 0.28, 0.74), fly = p > 0.28 && p < 0.74 ? 0.36 * 4 * f * (1 - f) : 0;
    ball.position.set(0, topY + 0.01 + 0.075 + fly, 0); ball.rotation.z = -PI * 2 * f;
    ball.scale.set(1 + 0.12 * K.bump(p, 0.2, 0.3) - 0.1 * K.bump(p, 0.28, 0.36), 1 - 0.12 * K.bump(p, 0.2, 0.3) + 0.16 * K.bump(p, 0.28, 0.36) - 0.14 * K.bump(p, 0.73, 0.8), 1 + 0.12 * K.bump(p, 0.2, 0.3));
    const up = K.bump(p, 0.28, 0.44); lines.forEach((l, i) => { l.material.opacity = 0.6 * up; l.position.y = ball.position.y - 0.14 - 0.02 * i; });
    ring.position.y = topY; ring.at(K.seg(p, 0.27, 0.47)); ring2.position.y = topY; ring2.at(K.seg(p, 0.74, 0.9));
    sp.position.set(0, topY, 0); sp.at((p - 0.27) * 3);
  } };
} });

// 67 ─ Gavel: lifted high, BANG on the block, a small rebound, lifted again, a harder BANG with chips, rings and a shake
def('gavel', { name: 'Gavel', group: 'section', dur: 2.8, emotion: 'bangs', fit: [0.46, 0.18, 0.2], yaw: -0.4, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x5a2d14, { roughness: 0.28, clearcoat: 0.9 }), light = M.gloss(0x8a5530, { roughness: 0.3, clearcoat: 0.8 }), gold = M.metal(C.gold, 0.15);
  const BX = -0.06;
  const block = K.grp('sound-block', [K.mesh(new T.CylinderGeometry(0.13, 0.135, 0.05, 48), wood, 'block', [0, 0.025, 0]), K.mesh(new T.TorusGeometry(0.133, 0.005, 8, 64), gold, 'block-band', [0, 0.025, 0], [PI / 2, 0, 0])], [BX, 0, 0]);
  const pivot = K.grp('gavel', [K.mesh(new T.CylinderGeometry(0.014, 0.017, 0.34, 20).rotateZ(PI / 2).translate(-0.17, 0, 0), light, 'handle'), K.mesh(new T.SphereGeometry(0.02, 16, 12), light, 'handle-end'), K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.16, 40), wood, 'head', [-0.32, 0, 0]), ...[-0.05, 0.05].map((y) => K.mesh(new T.TorusGeometry(0.046, 0.005, 8, 40), gold, 'head-band', [-0.32, y, 0], [PI / 2, 0, 0]))], [BX + 0.32, 0.13, 0]);
  const chips = K.bits({ n: 16, seed: 67, geo: new T.BoxGeometry(1, 0.4, 0.6), mat: [M.gloss(0xb07a4a, { roughness: 0.5 })], v: 1, spread: 1.4, g: -2.6, size: 0.014, life: 0.7, spin: 12, at: [BX, 0.06, 0], floor: 0 });
  const rings = [0, 1].map(() => K.ring(0xffffff, { r0: 0.12, r1: 0.42, op: 0.6, at: [BX, 0.052, 0] }));
  const bangs = [0, 1, 2, 3, 4].map((i) => { const a = -PI / 2 + (i - 2) * 0.5; const m = K.mesh(K.box(0.008, 0.07, 0.008, 0.003), M.add(0xffd27a, 0), 'bang-line', [BX + 0.2 * Math.cos(a + PI), 0.14 + 0.1 * Math.sin(-a), 0.05], [0, 0, a + PI / 2]); return m; });
  const root = K.grp('gavel-root', [block, pivot, chips, ...rings, ...bangs]);
  const key = [[0, 0], [0.12, -0.85], [0.2, 0], [0.26, -0.12], [0.3, 0], [0.42, -0.95], [0.5, 0], [0.56, -0.15], [0.6, 0], [1, 0]];
  return { root, update(t, p, v) {
    let r = 0; for (let i = 0; i < key.length - 1; i++) { const [a, ra] = key[i], [b, rb] = key[i + 1]; if (p >= a && p <= b) { const k = K.seg(p, a, b); r = ra + (rb - ra) * (rb > ra ? E.in(k) : E.out(k)); break; } }
    pivot.rotation.z = r;
    const h1 = K.bump(p, 0.2, 0.26), h2 = K.bump(p, 0.5, 0.57); K.sq(block, 1 - 0.06 * h1 - 0.1 * h2);
    rings[0].at(K.seg(p, 0.2, 0.36)); rings[1].at(K.seg(p, 0.5, 0.68)); chips.at((p - 0.5) * 2.8);
    bangs.forEach((b) => { b.material.opacity = 0.9 * Math.max(0.6 * h1, h2); });
    const s = Math.max(0.5 * h1, h2); if (s > 0.05) v.shake = [0.02 * s * Math.sin(t * 95), 0.016 * s * Math.cos(t * 80)];
  } };
} });

// 68 ─ Rubber stamp: it lifts, slams onto the sheet with a squash, holds, lifts away and leaves a red APPROVED mark
def('stamp', { name: 'Rubber stamp', group: 'section', dur: 3, emotion: 'stamps APPROVED', fit: [0.44, 0.16, 0.42], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const sheetTex = K.canvasTex(512, 368, (g, w, h) => { g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,40,50,0.18)'; for (let y = 40; y < h - 20; y += 26) g.fillRect(36, y, (w - 72) * (0.55 + 0.4 * ((y * 7) % 10) / 10), 6); });
  const paper = K.mesh(new T.BoxGeometry(0.5, 0.004, 0.36), [M.matte(0xfbf8f1, 0.7), M.matte(0xfbf8f1, 0.7), new T.MeshStandardMaterial({ name: 'sheet', map: sheetTex, roughness: 0.8 }), M.matte(0xfbf8f1, 0.7), M.matte(0xfbf8f1, 0.7), M.matte(0xfbf8f1, 0.7)], 'paper', [0, 0.002, 0]);
  const markTex = K.canvasTex(512, 200, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#c62828'; g.lineWidth = 12; g.beginPath(); g.roundRect ? g.roundRect(12, 12, w - 24, h - 24, 18) : g.rect(12, 12, w - 24, h - 24); g.stroke(); g.fillStyle = '#c62828'; g.font = '800 92px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('APPROVED', w / 2, h / 2 + 4); g.globalCompositeOperation = 'destination-out'; const r = K.rng(68); for (let i = 0; i < 260; i++) { g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3.5, 0, PI * 2); g.fill(); } });
  const markM = new T.MeshBasicMaterial({ name: 'stamp-mark', map: markTex, transparent: true, opacity: 0, depthWrite: false });
  const mark = K.mesh(new T.PlaneGeometry(0.3, 0.117), markM, 'stamp-mark', [0, 0.0045, 0.02], [-PI / 2, 0, 0.14]);
  const rubber = M.gloss(0xc8322a, { roughness: 0.5 }), wood = M.gloss(0x6b3a1e, { roughness: 0.3, clearcoat: 0.8 });
  const stamp = K.grp('stamp', [K.mesh(K.box(0.32, 0.026, 0.13, 0.008), rubber, 'rubber-pad', [0, 0.013, 0]), K.mesh(K.box(0.34, 0.05, 0.15, 0.016), wood, 'mount', [0, 0.051, 0]), K.mesh(new T.CylinderGeometry(0.024, 0.03, 0.1, 24), wood, 'neck', [0, 0.125, 0]), K.mesh(new T.SphereGeometry(0.056, 32, 24), M.gloss(C.red, { roughness: 0.15 }), 'knob', [0, 0.2, 0], null, [1, 0.85, 1])]);
  stamp.rotation.y = 0.14; stamp.position.z = 0.02;
  const ring = K.ring(0xffffff, { r0: 0.18, r1: 0.42, op: 0.55, at: [0, 0.006, 0.02] });
  const root = K.grp('stamp-root', [paper, mark, stamp, ring]);
  return { root, update(t, p, v) {
    const lift = E.out(K.seg(p, 0.03, 0.16)), slam = E.in2(K.seg(p, 0.16, 0.24)), up = E.out(K.seg(p, 0.38, 0.56));
    const y = p < 0.16 ? 0.26 + 0.1 * lift : p < 0.38 ? 0.36 * (1 - slam) : 0.3 * up;
    stamp.position.y = 0.004 + y; stamp.rotation.z = 0.12 * up * Math.sin(PI * up) - 0.04 * lift * (1 - slam);
    K.sq(stamp, 1 - 0.1 * K.bump(p, 0.235, 0.3));
    markM.opacity = K.seg(p, 0.235, 0.24); ring.at(K.seg(p, 0.24, 0.44));
    const hit = K.bump(p, 0.235, 0.29); if (hit > 0.05) v.shake = [0.012 * hit * Math.sin(t * 90), 0.01 * hit];
    if (v.shadow) v.shadow.material.opacity = 0.5 - 0.25 * Math.min(1, y / 0.36);
  } };
} });

// 69 ─ Thermometer: the mercury dips, then climbs fast from a cold blue to a hot red, overshoots, steadies; the bulb glows
// and heat ripples off the top
def('thermometer', { name: 'Thermometer', group: 'section', dur: 3, emotion: 'mercury rises', fit: [0.46, 0.42, 0.06], yaw: -0.25, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const scaleTex = K.canvasTex(160, 740, (g, w, h) => { g.fillStyle = '#f7f4ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#3b3530'; g.font = '600 22px ' + K.FONT; g.textAlign = 'left'; for (let i = 0; i <= 20; i++) { const y = 660 - i * 28; g.fillRect(i % 5 ? 104 : 96, y, i % 5 ? 20 : 32, 3); if (i % 5 === 0) g.fillText(String(i * 5), 10, y + 8); } });
  const board = K.mesh(new T.BoxGeometry(0.16, 0.74, 0.03), [M.gloss(0xf7f4ee), M.gloss(0xf7f4ee), M.gloss(0xf7f4ee), M.gloss(0xf7f4ee), new T.MeshStandardMaterial({ name: 'scale', map: scaleTex, roughness: 0.4 }), M.gloss(0xf7f4ee)], 'board', [0, 0.42, -0.03]);
  const glassM = M.glass(0xffffff, { opacity: 0.25 });
  const tube = K.mesh(new T.CapsuleGeometry(0.026, 0.56, 8, 24), glassM, 'tube', [0.035, 0.47, 0.02]); tube.renderOrder = 3;
  const bulb = K.mesh(new T.SphereGeometry(0.058, 32, 24), glassM, 'bulb', [0.035, 0.12, 0.02]); bulb.renderOrder = 3;
  const hg = M.gloss(0x3a8cff, { roughness: 0.1, emissive: new T.Color(0x3a8cff), emissiveIntensity: 0.4 });
  const hbulb = K.mesh(new T.SphereGeometry(0.044, 32, 24), hg, 'mercury-bulb', [0.035, 0.12, 0.02]);
  const col = K.mesh(new T.CylinderGeometry(0.013, 0.013, 1, 16).translate(0, 0.5, 0), hg, 'mercury', [0.035, 0.15, 0.02]);
  const glow = K.glow(0xff6a4a, 0.4, 0), waves = [0, 1].map(() => K.ring(0xff8a6a, { flat: false, r0: 0.02, r1: 0.12, op: 0.6 }));
  const root = K.grp('thermometer', [board, hbulb, col, tube, bulb, glow, ...waves]);
  const cold = new T.Color(0x3a8cff), hot = new T.Color(0xff3b2f);
  return { root, update(t, p) {
    const lvl = 0.12 - 0.05 * K.bump(p, 0, 0.12) + 0.52 * E.back(K.seg(p, 0.12, 0.5), 1.5) * (1 - E.io(K.seg(p, 0.88, 1))) + 0.006 * Math.sin(t * 7) * K.seg(p, 0.5, 0.6);
    col.scale.set(1, Math.max(0.01, lvl), 1);
    const heat = Math.min(1, Math.max(0, (lvl - 0.1) / 0.5)); hg.color.copy(cold).lerp(hot, heat); hg.emissive.copy(hg.color); hg.emissiveIntensity = 0.4 + 0.8 * heat;
    hbulb.scale.setScalar(1 + 0.06 * K.bump(p, 0.1, 0.3));
    const topY = 0.15 + lvl; glow.position.set(0.035, topY, 0.06); glow.material.opacity = 0.8 * heat;
    waves.forEach((w, i) => { w.position.set(0.035, 0.82, 0.02); w.at(heat > 0.8 ? ((t * 0.9 + i * 0.5) % 1) : -1); });
  } };
} });

// 70 ─ Speedometer: the needle dips into the red, then sweeps across with an overshoot into the green, trembles and
// settles; the green band lights
def('gauge', { name: 'Speedometer', group: 'section', dur: 3, emotion: 'needle swings to green', fit: [0.42, 0.4, 0.06], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const Y = 0.4;
  const face = K.canvasTex(512, 512, (g, w, h) => { const cx = w / 2, cy = h / 2; g.fillStyle = '#15171c'; g.fillRect(0, 0, w, h); const arc = (a0, a1, c) => { g.strokeStyle = c; g.lineWidth = 26; g.beginPath(); g.arc(cx, cy, 196, -a1, -a0); g.stroke(); }; arc(2.6, 3.8, '#e5483d'); arc(1.6, 2.6, '#f2b705'); arc(0.5, 1.6, '#2fd27a'); g.strokeStyle = '#f2efe8'; for (let i = 0; i <= 22; i++) { const a = 3.8 - (i * 3.3) / 22, r1 = i % 2 ? 160 : 150; g.lineWidth = i % 2 ? 3 : 5; g.beginPath(); g.moveTo(cx + 174 * Math.cos(a), cy - 174 * Math.sin(a)); g.lineTo(cx + r1 * Math.cos(a), cy - r1 * Math.sin(a)); g.stroke(); } g.fillStyle = '#f2efe8'; g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; g.fillText('SLOW', cx - 100, cy + 120); g.fillText('FAST', cx + 100, cy + 120); });
  const body = K.mesh(new T.CylinderGeometry(0.3, 0.3, 0.06, 72).rotateX(PI / 2), M.gloss(0x1e2026, { roughness: 0.3 }), 'body', [0, Y, 0]);
  const bezel = K.mesh(new T.TorusGeometry(0.3, 0.022, 16, 72), M.metal(C.chrome, 0.12), 'bezel', [0, Y, 0.03]);
  const dial = K.mesh(new T.CircleGeometry(0.285, 72), new T.MeshStandardMaterial({ name: 'dial', map: face, roughness: 0.5 }), 'dial', [0, Y, 0.031]);
  const greenM = M.add(0x5dff9e, 0), green = K.mesh(new T.RingGeometry(0.175, 0.205, 48, 1, 0.5, 1.1), greenM, 'green-band', [0, Y, 0.033]);
  const needle = K.grp('needle', [K.mesh(K.box(0.016, 0.22, 0.008, 0.004).translate(0, 0.085, 0), M.gloss(0xff5a2a, { roughness: 0.2, emissive: new T.Color(0xff5a2a), emissiveIntensity: 0.4 }), 'needle')], [0, Y, 0.04]);
  const cap = K.mesh(new T.CylinderGeometry(0.03, 0.03, 0.02, 32).rotateX(PI / 2), M.metal(C.chrome, 0.12), 'needle-cap', [0, Y, 0.048]);
  const glass = K.mesh(new T.CircleGeometry(0.29, 72), M.glass(0xffffff, { opacity: 0.12 }), 'glass', [0, Y, 0.06]); glass.renderOrder = 3;
  const sp = K.sparks({ n: 18, seed: 70, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.3, life: 0.6, at: [0.15, Y + 0.12, 0.08] });
  const root = K.grp('gauge', [body, bezel, dial, green, needle, cap, glass, sp]);
  return { root, update(t, p) {
    const sweep = E.back(K.seg(p, 0.1, 0.48), 1.5) * (1 - E.io(K.seg(p, 0.88, 1)));
    needle.rotation.z = 2.2 + 0.15 * K.bump(p, 0, 0.1) - 3.15 * sweep + 0.03 * Math.sin(t * 34) * K.bump(p, 0.45, 0.7);
    greenM.opacity = 0.9 * K.seg(p, 0.42, 0.5) * (1 - K.seg(p, 0.86, 0.92)) * (0.85 + 0.15 * Math.sin(t * 5)); sp.at((p - 0.48) * 2.6);
  } };
} });

// 71 ─ Bar chart: the bars drop away, grow back one by one with a bounce, and the tallest turns gold and shines
def('barchart', { name: 'Bar chart', group: 'section', dur: 3, emotion: 'bars grow, best glows', fit: [0.44, 0.26, 0.16], yaw: -0.35, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const base = K.mesh(K.box(0.6, 0.02, 0.22, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'base', [0, 0.01, 0]);
  const axis = K.mesh(K.box(0.008, 0.52, 0.008, 0.003), M.gloss(0x24262b), 'axis', [-0.27, 0.28, -0.08]);
  const Hs = [0.18, 0.3, 0.22, 0.46, 0.27], BEST = 3;
  const bars = Hs.map((h, i) => { const m = M.gloss(0x2f6fe0, { roughness: 0.18, emissive: new T.Color(0xffb800), emissiveIntensity: 0 }); const b = K.mesh(K.box(0.07, h, 0.07, 0.016).translate(0, h / 2, 0), m, 'bar', [-0.2 + i * 0.1, 0.02, 0]); b.m = m; return b; });
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.03, r1: 0.16, op: 0.8, at: [bars[BEST].position.x, 0.5, 0.02] });
  const tw = K.star(0xffffff, 0.2, 0), glow = K.glow(0xffc84a, 0.4, 0);
  const root = K.grp('barchart', [base, axis, ...bars, ring, tw, glow]);
  const blue = new T.Color(0x2f6fe0), gold = new T.Color(0xf2b705);
  return { root, update(t, p) {
    const drop = E.in(K.seg(p, 0, 0.06));
    bars.forEach((b, i) => { const k = E.back(K.seg(p, 0.08 + i * 0.08, 0.26 + i * 0.08), 1.5); b.scale.set(1, Math.max(0.001, p < 0.07 ? 1 - drop : k), 1); });
    const g = E.io(K.seg(p, 0.5, 0.6)); bars[BEST].m.color.copy(blue).lerp(gold, g); bars[BEST].m.emissiveIntensity = 0.5 * g * (0.8 + 0.2 * Math.sin(t * 4));
    bars[BEST].scale.x = bars[BEST].scale.z = 1 + 0.08 * K.bump(p, 0.5, 0.64);
    ring.at(K.seg(p, 0.52, 0.74)); glow.position.set(bars[BEST].position.x, 0.4, -0.03); glow.material.opacity = 0.7 * g;
    tw.position.set(bars[BEST].position.x + 0.03, 0.52, 0.05); tw.material.opacity = K.bump(p, 0.58, 0.82); tw.material.rotation = t;
  } };
} });

// 72 ─ Pie chart: the slices scatter, fly back in and lock together, then the biggest slice pops out and lifts with a glow
def('piechart', { name: 'Pie chart', group: 'section', dur: 3, emotion: 'slices assemble, one pops', fit: [0.42, 0.06, 0.55], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const F = [0.4, 0.25, 0.2, 0.15], COL = [C.yellow, 0x2f6fe0, C.red, 0x14a3a0], R = 0.24;
  let a0 = PI / 2;
  const slices = F.map((f, i) => { const a1 = a0 - f * PI * 2, s = new T.Shape(); s.moveTo(0, 0); s.absarc(0, 0, R, a0, a1, true); s.lineTo(0, 0); const m = K.mesh(extKeep(K, s, 0.07, 0.012, 3, 48), M.gloss(COL[i], { roughness: 0.18, emissive: new T.Color(COL[i]), emissiveIntensity: 0 }), 'slice', null, [-PI / 2, 0, 0]); const mid = (a0 + a1) / 2; const g = K.grp('slice-' + i, [m], [0, 0.035, 0]); g.dir = [Math.cos(mid), -Math.sin(mid)]; g.m = m.material; a0 = a1; return g; });
  const ring = K.ring(0xffffff, { r0: 0.22, r1: 0.45, op: 0.6, at: [0, 0.01, 0] });
  const glow = K.glow(0xffd27a, 0.5, 0);
  const root = K.grp('piechart', [...slices, ring, glow]);
  return { root, update(t, p) {
    const out = E.in(K.seg(p, 0, 0.08));
    slices.forEach((g, i) => { const back = E.back(K.seg(p, 0.1 + i * 0.07, 0.3 + i * 0.07), 1.3), d = p < 0.09 ? out : 1 - back; const pop = i === 0 ? E.back(K.seg(p, 0.5, 0.62), 2) * (1 - E.io(K.seg(p, 0.88, 1))) : 0;
      g.position.set(g.dir[0] * (0.5 * d + 0.07 * pop), 0.035 + 0.3 * d + 0.06 * pop, g.dir[1] * (0.5 * d + 0.07 * pop)); g.rotation.y = 2.5 * d * (i % 2 ? 1 : -1); g.m.emissiveIntensity = i === 0 ? 0.35 * pop : 0; });
    ring.at(K.seg(p, 0.42, 0.6)); glow.position.set(slices[0].position.x, 0.14, slices[0].position.z); glow.material.opacity = 0.6 * K.seg(p, 0.5, 0.6) * (1 - K.seg(p, 0.88, 1));
  } };
} });

// 73 ─ Calculator: keys press, 1 0 2 4 × 2 =, the display types each digit, then counts up to 2048 and glows
def('calculator', { name: 'Calculator', group: 'section', dur: 3.2, emotion: 'keys press, display counts', fit: [0.42, 0.18, 0.4], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const calc = K.grp('calculator', [K.mesh(K.box(0.3, 0.44, 0.04, 0.035), M.gloss(0x2a2d35, { roughness: 0.22 }), 'body'), K.mesh(K.box(0.25, 0.09, 0.008, 0.012), M.gloss(0x15171c, { roughness: 0.3 }), 'display-bezel', [0, 0.15, 0.021])], [0, 0.2, 0]);
  calc.rotation.x = -0.95;
  const lcd = K.canvasTex(460, 140, () => {}); let last = '';
  const show = (s, glow) => { const key = s + glow; if (key === last) return; last = key; lcd.redraw((g, w, h) => { g.fillStyle = glow ? '#d8f5c8' : '#c4d8bd'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2b1d'; g.font = '700 96px ' + K.FONT; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(s, w - 22, h / 2 + 6); }); };
  show('0', false);
  calc.add(K.mesh(new T.PlaneGeometry(0.23, 0.07), new T.MeshBasicMaterial({ name: 'lcd', map: lcd }), 'lcd', [0, 0.15, 0.0256]));
  const L = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'], keys = {};
  const keyG = K.box(0.058, 0.052, 0.016, 0.014);
  L.forEach((l, i) => { const r = Math.floor(i / 4), c = i % 4, op = c === 3 || l === '='; const m = M.gloss(l === '=' ? C.red : op ? C.orange : 0xf2efe8, { roughness: 0.22, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const k = K.grp('key', [K.mesh(keyG, m, 'key'), K.decal(K.label(l, { size: 150, color: op ? '#ffffff' : '#161412' }), 0.036, 0.036, 'key-label')], [-0.105 + c * 0.07, 0.05 - r * 0.065, 0.028]); k.children[1].position.z = 0.0085; k.m = m; keys[l] = k; calc.add(k); });
  const seq = [['1', 0.08], ['0', 0.14], ['2', 0.2], ['4', 0.26], ['×', 0.34], ['2', 0.4], ['=', 0.5]];
  const glow = K.glow(0x9ff2c6, 0.5, 0), sp = K.sparks({ n: 20, seed: 73, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.6, spread: 1.6, g: -0.4, life: 0.6 });
  const root = K.grp('calculator-root', [calc, glow, sp]);
  const lp = new T.Vector3();
  return { root, update(t, p) {
    Object.values(keys).forEach((k) => { k.position.z = 0.028; k.m.emissiveIntensity = 0; });
    seq.forEach(([l, a]) => { const b = K.bump(p, a, a + 0.06); const k = keys[l]; k.position.z = Math.min(k.position.z, 0.028 - 0.008 * b); k.m.emissiveIntensity = Math.max(k.m.emissiveIntensity, 0.35 * b); });
    let s = '0'; if (p >= 0.08) s = '1'; if (p >= 0.14) s = '10'; if (p >= 0.2) s = '102'; if (p >= 0.26) s = '1024'; if (p >= 0.4) s = '2';
    const cnt = K.seg(p, 0.52, 0.76); if (p >= 0.5) s = String(Math.round(1024 + 1024 * E.io(cnt)));
    show(s, p > 0.76);
    lp.set(0, 0.15, 0.06); calc.localToWorld(lp); glow.position.copy(lp); glow.material.opacity = 0.8 * K.seg(p, 0.76, 0.8) * (0.85 + 0.15 * Math.sin(t * 4));
    sp.position.copy(lp); sp.at((p - 0.76) * 2.6);
  } };
} });

// 74 ─ Abacus: beads slide across one at a time, clicking into place, counting 3 1 4 1 5 down the rods; a gleam runs over
// them, then they all slide back
def('abacus', { name: 'Abacus', group: 'section', dur: 3.2, emotion: 'beads slide and count', fit: [0.46, 0.34, 0.08], yaw: -0.25, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const wood = M.gloss(0x6b3a1e, { roughness: 0.3, clearcoat: 0.8 }), chrome = M.metal(C.chrome, 0.12);
  const frame = [K.mesh(K.box(0.66, 0.04, 0.06, 0.014), wood, 'top-bar', [0, 0.66, 0]), K.mesh(K.box(0.66, 0.05, 0.08, 0.014), wood, 'base', [0, 0.05, 0]), K.mesh(K.box(0.04, 0.62, 0.06, 0.012), wood, 'side', [-0.31, 0.36, 0]), K.mesh(K.box(0.04, 0.62, 0.06, 0.012), wood, 'side', [0.31, 0.36, 0])];
  const COL = [C.red, C.orange, C.yellow, C.green, 0x2f6fe0], CNT = [3, 1, 4, 1, 5], NB = 7, S = 0.04;
  const bg = new T.SphereGeometry(0.03, 24, 16), beads = [], moves = [];
  for (let r = 0; r < 5; r++) {
    const y = 0.6 - r * 0.11; frame.push(K.mesh(new T.CylinderGeometry(0.005, 0.005, 0.58, 10).rotateZ(PI / 2), chrome, 'rod', [0, y, 0]));
    const m = M.gloss(COL[r], { roughness: 0.15 });
    for (let j = 0; j < NB; j++) { const b = K.mesh(bg, m, 'bead', [-0.262 + j * S, y, 0], null, [0.62, 1, 1]); b.x0 = b.position.x; b.x1 = b.x0; beads.push(b); }
    for (let k = 0; k < CNT[r]; k++) { const b = beads[r * NB + NB - 1 - k]; b.x1 = 0.262 - k * S; moves.push(b); }
  }
  moves.forEach((b, i) => { b.a = 0.06 + i * 0.045; });
  const clicks = [0, 1].map(() => K.ring(0xffffff, { flat: false, r0: 0.01, r1: 0.06, op: 0.7 }));
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('abacus', [...frame, ...beads, ...clicks, glint]);
  return { root, update(t, p) {
    const back = E.io(K.seg(p, 0.9, 1));
    beads.forEach((b) => { if (b.a == null) return; const k = E.out(K.seg(p, b.a, b.a + 0.07)); b.position.x = (b.x0 + (b.x1 - b.x0) * k) * (1 - back) + b.x0 * back; });
    let li = -1; moves.forEach((b, i) => { if (p >= b.a + 0.06) li = i; });
    clicks.forEach((c, j) => { const b = moves[li - j]; if (!b) { c.at(-1); return; } c.position.set(b.position.x + 0.02, b.position.y, 0.03); c.at((p - b.a - 0.06) / 0.1); });
    glint.at(K.seg(p, 0.74, 0.88), [-0.3, 0.65, 0.05], [0.3, 0.12, 0.05]);
  } };
} });

// 75 ─ Piggy bank: a coin pops up, spins, lines up and drops into the slot with a clink; the pig hops, wiggles, blushes and
// sparkles
def('piggybank', { name: 'Piggy bank', group: 'section', dur: 3, emotion: 'coin drops in', fit: [0.46, 0.34, 0.12], yaw: -0.55, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const pink = M.gloss(0xff9ec0, { roughness: 0.18 }), dpink = M.gloss(0xf0789f, { roughness: 0.22 }), dark = M.gloss(0x2a1a20, { roughness: 0.2 }), gold = M.metal(C.gold, 0.14);
  const parts = [K.mesh(new T.SphereGeometry(0.2, 48, 32), pink, 'body', [0, 0.26, 0], null, [1.25, 0.95, 0.95]), K.mesh(new T.CylinderGeometry(0.07, 0.075, 0.06, 32).rotateZ(PI / 2), dpink, 'snout', [0.26, 0.25, 0])];
  [-1, 1].forEach((s) => { parts.push(K.mesh(new T.SphereGeometry(0.012, 12, 8), dark, 'nostril', [0.291, 0.25, s * 0.022], null, [0.5, 1.3, 1]), K.mesh(new T.SphereGeometry(0.018, 16, 12), dark, 'eye', [0.19, 0.34, s * 0.085]), K.mesh(new T.SphereGeometry(0.006, 10, 8), M.gloss(0xffffff, { roughness: 0.05 }), 'eye-glint', [0.204, 0.348, s * 0.088]), K.mesh(new T.ConeGeometry(0.05, 0.09, 24), dpink, 'ear', [0.1, 0.44, s * 0.1], [s * 0.35, 0, -0.35])); [-0.12, 0.12].forEach((x) => parts.push(K.mesh(new T.CylinderGeometry(0.04, 0.036, 0.1, 24), dpink, 'leg', [x, 0.05, s * 0.09]))); });
  const tp = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * PI * 3; tp.push([-0.225 - 0.012 * i / 4 - 0.02 * Math.cos(a), 0.28 + 0.025 * Math.sin(a), 0]); }
  const tail = K.mesh(K.tube(tp, 0.008, 80, 8), dpink, 'tail');
  const slot = K.mesh(K.box(0.1, 0.012, 0.02, 0.005), dark, 'slot', [0, 0.448, 0]);
  const pig = K.grp('pig', [...parts, tail, slot]);
  const blush = [-1, 1].map((s) => { const g = K.glow(0xff5a8a, 0.09, 0); g.position.set(0.21, 0.28, s * 0.12); return g; });
  pig.add(...blush);
  const coin = K.grp('coin', [K.mesh(new T.CylinderGeometry(0.05, 0.05, 0.012, 40).rotateX(PI / 2), gold, 'coin'), K.mesh(new T.TorusGeometry(0.044, 0.004, 8, 40), gold, 'coin-rim', [0, 0, 0.006])]);
  const clink = K.ring(0xffe08a, { flat: false, r0: 0.03, r1: 0.16, op: 0.8, at: [0, 0.47, 0] });
  const sp = K.sparks({ n: 24, seed: 75, c: [0xffe08a, 0xffffff, 0xffb3c6], size: 0.024, v: 0.8, spread: 1.6, g: -0.6, life: 0.7, at: [0, 0.47, 0] });
  const root = K.grp('piggybank', [pig, coin, clink, sp]);
  return { root, update(t, p, v) {
    const pop = E.back(K.seg(p, 0.04, 0.16), 2), drop = E.in2(K.seg(p, 0.38, 0.48));
    coin.visible = p > 0.04 && p < 0.49; coin.scale.setScalar(Math.max(0.001, pop));
    coin.position.set(0, 0.76 + 0.015 * Math.sin(t * 4) - 0.42 * drop, 0); coin.rotation.y = PI * 4 * E.io(K.seg(p, 0.14, 0.38));
    const happy = K.bump(p, 0.48, 0.62); pig.position.y = 0.06 * happy; K.sq(pig, 1 - 0.08 * K.bump(p, 0.46, 0.5) + 0.05 * happy);
    pig.rotation.z = 0.06 * K.wob(p, 0.55, 0.9, 3); tail.rotation.x = 2 * PI * E.io(K.seg(p, 0.5, 0.7));
    blush.forEach((b) => { b.material.opacity = 0.8 * K.bump(p, 0.5, 0.85); });
    clink.at(K.seg(p, 0.47, 0.64)); sp.at((p - 0.48) * 2.8);
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.2 * happy);
  } };
} });

})();
