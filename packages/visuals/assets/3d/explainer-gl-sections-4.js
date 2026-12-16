// explainer-gl-sections-4.js: section starters 26-35: gradcap, clapper, filmreel, camera, projector, megaphone, bell,
// alarm, stethoscope, flask.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const ramp = (K, stops) => K.canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const beamMat = (K, c, tex) => new K.T.MeshBasicMaterial({ name: 'beam', color: c, alphaMap: tex, transparent: true, opacity: 0, depthWrite: false, side: K.T.DoubleSide });
const disc = (T, r, holes, depth) => { const s = new T.Shape(); s.absarc(0, 0, r, 0, PI * 2, false); holes.forEach(([x, y, hr]) => { const h = new T.Path(); h.absarc(x, y, hr, 0, PI * 2, true); s.holes.push(h); }); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 48 }); g.translate(0, 0, -depth / 2); return g; };

// 26 ─ Graduation cap: dips, is tossed high, spins and flips with the tassel whipping round, confetti bursts at the top,
// it lands with a squash and a golden ring
def('gradcap', { name: 'Graduation cap', group: 'section', dur: 3, emotion: 'tossed, spins, lands', fit: [0.6, 0.42, 0.22], yaw: -0.4, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const black = M.gloss(0x17181c, { roughness: 0.32, clearcoat: 0.6 }), gold = M.metal(C.gold, 0.15);
  const board = K.mesh(K.box(0.46, 0.022, 0.46, 0.008), black, 'board', [0, 0.2, 0]);
  const skull = K.mesh(K.lathe([0.16, 0.0, 0.175, 0.06, 0.18, 0.12, 0.17, 0.19, 0, 0.19], 48, 20), black, 'skull-cap');
  const button = K.mesh(new T.SphereGeometry(0.02, 20, 12), gold, 'button', [0, 0.215, 0], null, [1, 0.6, 1]);
  const cord = K.mesh(K.tube([[0, 0.215, 0], [0.1, 0.214, 0.06], [0.2, 0.213, 0.14]], 0.006, 32, 8), gold, 'cord');
  const strands = []; for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; strands.push(K.mesh(new T.CylinderGeometry(0.0035, 0.0035, 0.12, 6).translate(0, -0.06, 0), gold, 'strand', [0.012 * Math.cos(a), -0.02, 0.012 * Math.sin(a)])); }
  const tassel = K.grp('tassel', [K.mesh(new T.SphereGeometry(0.016, 16, 12), gold, 'knot', [0, -0.012, 0]), ...strands], [0.2, 0.213, 0.14]);
  const cap = K.grp('cap', [skull, board, button, cord, tassel]);
  const cm = [C.red, C.yellow, C.blue, C.green].map((c) => M.gloss(c, { side: T.DoubleSide }));
  const conf = K.bits({ n: 44, seed: 26, geo: new T.PlaneGeometry(1, 0.5), mat: cm, v: 1.3, spread: 1.2, g: -1.6, size: 0.035, life: 1.4, spin: 10, at: [0, 0.9, 0] });
  const tw = K.star(0xfff1c0, 0.22, 0), ring = K.ring(0xffd27a, { r0: 0.15, r1: 0.5, op: 0.6, at: [0, 0.01, 0] });
  const root = K.grp('gradcap', [cap, conf, tw, ring]);
  return { root, update(t, p, v) {
    const dip = K.bump(p, 0, 0.1), fly = K.seg(p, 0.1, 0.72), h = 4 * fly * (1 - fly);
    cap.position.y = -0.03 * dip + 0.42 * h;
    cap.rotation.set(-0.5 * Math.sin(PI * fly) + 0.2 * K.wob(p, 0.72, 0.95, 2), PI * 4 * E.io(fly), 0.3 * Math.sin(PI * fly));
    K.sq(cap, 1 - 0.12 * dip - 0.1 * K.bump(p, 0.7, 0.78));
    tassel.rotation.set(0.45 * Math.sin(PI * fly) * Math.cos(t * 9) + 0.5 * K.wob(p, 0.72, 1, 3), 0, -0.7 * Math.sin(PI * fly) - 0.4 * K.wob(p, 0.72, 1, 3));
    conf.at((p - 0.38) * 3); ring.at(K.seg(p, 0.72, 0.95));
    tw.position.set(0.22, 0.36, 0.2); tw.material.opacity = K.bump(p, 0.74, 0.98); tw.material.rotation = t;
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.55 * h);
  } };
} });

// 27 ─ Clapperboard: the striped stick lifts with a little tremble, holds, then CLAPS shut; chalk dust puffs, sound rings
// spread and the board jolts
def('clapper', { name: 'Clapperboard', group: 'section', dur: 2.6, emotion: 'claps', fit: [0.56, 0.34, 0.1], yaw: -0.35, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const slate = M.gloss(0x1b1c20, { roughness: 0.28 }), chrome = M.metal(C.chrome, 0.15);
  const stripes = K.canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#16171b'; for (let x = -64; x < w + 64; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 64, 0); g.lineTo(x + 32, 0); g.closePath(); g.fill(); } });
  const chalk = K.canvasTex(512, 320, (g, w, h) => { g.fillStyle = '#1b1c20'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(240,236,228,0.8)'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); g.beginPath(); g.moveTo(14, 120); g.lineTo(w - 14, 120); g.moveTo(w / 2, 120); g.lineTo(w / 2, h - 14); g.stroke(); g.fillStyle = 'rgba(240,236,228,0.92)'; g.font = '700 34px ' + K.FONT; g.fillText('WINCODE', 34, 70); g.font = '600 22px ' + K.FONT; g.fillText('SCENE', 34, 160); g.fillText('TAKE', w / 2 + 20, 160); g.font = '800 72px ' + K.FONT; g.fillText('01', 50, 258); g.fillText('1', w / 2 + 40, 258); });
  const face = new T.MeshPhysicalMaterial({ name: 'chalk-face', map: chalk, roughness: 0.6, clearcoat: 0.3 }), stripeM = new T.MeshPhysicalMaterial({ name: 'stripes', map: stripes, roughness: 0.3, clearcoat: 0.8 });
  const body = K.mesh(new T.BoxGeometry(0.46, 0.3, 0.02), [slate, slate, slate, slate, face, slate], 'slate', [0, 0.17, 0]);
  const lower = K.mesh(new T.BoxGeometry(0.46, 0.05, 0.022), [slate, slate, slate, slate, stripeM, slate], 'lower-stick', [0, 0.345, 0]);
  const stick = K.grp('stick-hinge', [K.mesh(new T.BoxGeometry(0.46, 0.05, 0.022), [slate, slate, slate, slate, stripeM, slate], 'clapstick', [0.23, 0.025, 0])], [-0.23, 0.37, 0]);
  const hinge = K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.03, 16), chrome, 'hinge', [-0.225, 0.372, 0], [PI / 2, 0, 0]);
  const dust = K.puff({ n: 8, seed: 27, c: 0xf2efe8, size: 0.09, up: 0.12, w: 0.5, life: 0.7, op: 0.5, at: [0.1, 0.38, 0.03], delay: 0.05 });
  const rings = [0, 1].map(() => K.ring(0xffffff, { flat: false, r0: 0.1, r1: 0.5, op: 0.6, at: [0.12, 0.38, 0] }));
  const board = K.grp('clapper', [body, lower, stick, hinge]);
  const root = K.grp('clapper-root', [board, dust, ...rings]);
  return { root, update(t, p, v) {
    const open = E.out(K.seg(p, 0.05, 0.3)), shut = E.in(K.seg(p, 0.42, 0.5)), bounce = 0.12 * K.bump(p, 0.5, 0.6);
    stick.rotation.z = 0.62 * open * (1 - shut) + bounce + 0.03 * K.wob(p, 0.3, 0.42, 3) * open;
    const hit = K.bump(p, 0.49, 0.56);
    board.position.y = -0.012 * hit + 0.02 * K.bump(p, 0.05, 0.3); board.rotation.z = -0.04 * K.bump(p, 0.05, 0.3) + 0.02 * hit;
    dust.at((p - 0.5) * 2.6); rings.forEach((r, i) => r.at(K.seg(p, 0.5 + i * 0.08, 0.8 + i * 0.08)));
    if (hit > 0.05) v.shake = [0.012 * hit * Math.sin(t * 90), 0.008 * hit];
  } };
} });

// 28 ─ Film reel: spins up, the film unspools down and curls toward you, and its frames light up like a projection
def('filmreel', { name: 'Film reel', group: 'section', dur: 3, emotion: 'spins, film unspools', fit: [0.58, 0.44, 0.12], yaw: -0.4, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const alu = M.metal(0xb9c0c9, 0.22), dark = M.gloss(0x2a221d, { roughness: 0.35 });
  const holes = []; for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2 + PI / 2; holes.push([0.11 * Math.cos(a), 0.11 * Math.sin(a), 0.045]); }
  holes.push([0, 0, 0.018]);
  const fg = disc(T, 0.21, holes, 0.008);
  const reel = K.grp('reel', [K.mesh(fg, alu, 'flange', [0, 0, 0.034]), K.mesh(fg, alu, 'flange', [0, 0, -0.034]), K.mesh(new T.CylinderGeometry(0.155, 0.155, 0.058, 64).rotateX(PI / 2), dark, 'film-pack'), K.mesh(new T.CylinderGeometry(0.04, 0.04, 0.07, 32).rotateX(PI / 2), alu, 'hub')], [0, 0.56, 0]);
  const strip = K.canvasTex(128, 512, (g, w, h) => { g.fillStyle = '#1d1916'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4efe6'; for (let y = 6; y < h; y += 24) { g.fillRect(8, y, 12, 12); g.fillRect(w - 20, y, 12, 12); } for (let y = 0; y < h; y += 128) { g.fillStyle = '#8fc3ff'; g.fillRect(30, y + 10, w - 60, 108); g.fillStyle = '#1f4fa3'; g.font = '800 54px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(['</>', '{ }', '[ ]', '( )'][(y / 128) % 4], w / 2, y + 66); } });
  strip.wrapS = strip.wrapT = T.RepeatWrapping;
  const filmM = new T.MeshPhysicalMaterial({ name: 'film', map: strip, emissive: new T.Color(0xffffff), emissiveMap: strip, emissiveIntensity: 0, roughness: 0.25, clearcoat: 0.8, side: T.DoubleSide });
  const curve = new T.CatmullRomCurve3([[0.0, 0.405, 0], [0.02, 0.26, 0.03], [0.04, 0.13, 0.12], [0.04, 0.07, 0.26], [0.03, 0.06, 0.4]].map((q) => new T.Vector3(...q)));
  const N = 40, rg = new T.PlaneGeometry(1, 1, 1, N), film = K.mesh(rg, filmM, 'film-strip');
  const P = rg.attributes.position, UV = rg.attributes.uv, TL = curve.getLength();
  const glow = K.glow(0x9fd0ff, 0.5, 0); glow.position.set(0.03, 0.12, 0.2);
  const root = K.grp('filmreel', [reel, film, glow]);
  return { root, update(t, p) {
    const spin = PI * 6 * E.io(K.seg(p, 0.05, 0.9)) + Math.max(0, t - p * 3) * 1.2;
    reel.rotation.z = -spin;
    const k = Math.max(0.02, E.out(K.seg(p, 0.12, 0.7)));
    for (let i = 0; i <= N; i++) { const u = (k * i) / N, q = curve.getPointAt(u); for (let s = 0; s < 2; s++) { const j = i * 2 + s; P.setXYZ(j, q.x + (s ? 0.04 : -0.04), q.y, q.z); UV.setXY(j, s, 1 - (u * TL) / 0.37); } }
    P.needsUpdate = true; UV.needsUpdate = true; rg.computeVertexNormals();
    strip.offset.y = spin * 0.06;
    const on = K.seg(p, 0.5, 0.6);
    filmM.emissiveIntensity = on * (0.55 + 0.15 * Math.sin(t * 24) * Math.sin(t * 7));
    glow.material.opacity = 0.5 * on;
  } };
} });

// 29 ─ Camera: the lens zooms out with a twist of the focus ring, the shutter clicks, the flash fires and the camera
// recoils; an instant photo of a code snippet slides out and develops
def('camera', { name: 'Camera', group: 'section', dur: 3.2, emotion: 'lens extends, flash fires', fit: [0.58, 0.34, 0.14], yaw: -0.5, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const leather = M.gloss(0x1d1d22, { roughness: 0.55, clearcoat: 0.3 }), chrome = M.metal(C.chrome, 0.12), red = M.gloss(C.red, { roughness: 0.25 });
  const body = K.mesh(K.box(0.44, 0.26, 0.15, 0.03), leather, 'body', [0, 0.18, 0]);
  const top = K.mesh(K.box(0.44, 0.05, 0.15, 0.02), chrome, 'top-plate', [0, 0.325, 0]);
  const finder = K.mesh(K.box(0.12, 0.05, 0.08, 0.012), chrome, 'viewfinder', [-0.12, 0.37, 0]);
  const flashBox = K.mesh(K.box(0.1, 0.06, 0.05, 0.01), M.gloss(0x2a2b30, { roughness: 0.3 }), 'flash', [0.12, 0.375, 0.03]);
  const flashM = M.emit(0xffffff, 0, 0xd8dee8), flashPanel = K.mesh(new T.PlaneGeometry(0.085, 0.045), flashM, 'flash-panel', [0.12, 0.375, 0.0555]);
  const shutter = K.mesh(new T.CylinderGeometry(0.02, 0.02, 0.022, 24), red, 'shutter', [0.17, 0.355, -0.03]);
  const glassM = M.glass(0x6f8fbf, { opacity: 0.55, envMapIntensity: 3 });
  const inner = K.grp('zoom', [K.mesh(new T.CylinderGeometry(0.066, 0.066, 0.08, 48).rotateX(PI / 2).translate(0, 0, 0.04), chrome, 'zoom-barrel'), K.mesh(new T.TorusGeometry(0.066, 0.006, 10, 48), M.metal(C.red, 0.2), 'lens-band', [0, 0, 0.075]), K.mesh(new T.CircleGeometry(0.058, 48), glassM, 'lens-glass', [0, 0, 0.081])]);
  const ringG = new T.CylinderGeometry(0.08, 0.082, 0.07, 24).rotateX(PI / 2).translate(0, 0, 0.1);
  const focusRing = K.mesh(ringG, M.gloss(0x2a2b30, { roughness: 0.4, flatShading: true }), 'focus-ring');
  const lens = K.grp('lens', [K.mesh(new T.CylinderGeometry(0.086, 0.086, 0.07, 48).rotateX(PI / 2).translate(0, 0, 0.035), chrome, 'lens-mount'), focusRing, inner], [0, 0.18, 0.075]);
  const pic = K.canvasTex(256, 300, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2030'; g.fillRect(16, 16, w - 32, 220); const r = K.rng(4); for (let i = 0; i < 9; i++) { g.fillStyle = i === 4 ? '#F2B705' : ['#8fc3ff', '#ff8a7a', '#9be3b0'][i % 3]; g.fillRect(32 + (i % 3) * 10, 34 + i * 22, 60 + r() * 110, 9); } g.fillStyle = '#4a4540'; g.font = '700 22px ' + K.FONT; g.fillText('step 4', 22, 274); });
  const photoM = new T.MeshPhysicalMaterial({ name: 'photo', map: pic, roughness: 0.3, clearcoat: 0.6, color: 0x222222 });
  const photo = K.mesh(new T.BoxGeometry(0.17, 0.2, 0.004), [M.matte(0xf4f1ea), M.matte(0xf4f1ea), M.matte(0xf4f1ea), M.matte(0xf4f1ea), photoM, M.matte(0xf4f1ea)], 'photo');
  const flash = K.glow(0xffffff, 1.4, 0); flash.position.set(0.12, 0.38, 0.12);
  const fl = K.light(0xffffff, 0, 3, [0.12, 0.4, 0.3]);
  const cam = K.grp('camera', [body, top, finder, flashBox, flashPanel, shutter, lens]);
  const root = K.grp('camera-root', [cam, photo, flash, fl]);
  const dark = new T.Color(0x222222), white = new T.Color(0xffffff);
  return { root, update(t, p) {
    const z = E.back(K.seg(p, 0.04, 0.26), 1.6); inner.position.z = 0.075 * z; focusRing.rotation.z = 1.6 * z;
    shutter.position.y = 0.355 - 0.008 * K.bump(p, 0.27, 0.34);
    const f = K.bump(p, 0.33, 0.42); flashM.emissiveIntensity = 5 * f; flash.material.opacity = f; flash.scale.setScalar(1 + 1.4 * f); fl.intensity = 3.5 * f;
    const rec = K.bump(p, 0.34, 0.5); cam.position.z = -0.02 * rec; cam.rotation.x = -0.06 * rec;
    const e = E.out(K.seg(p, 0.46, 0.72)), lift = E.back(K.seg(p, 0.66, 0.86), 1.4);
    photo.visible = p > 0.45; photo.position.set(0.0, 0.07 + 0.05 * e + 0.16 * lift, 0.07 + 0.16 * e + 0.08 * lift); photo.rotation.set(-PI / 2 * (1 - lift) - 0.1 * lift, 0.25 * lift, -0.08 * lift);
    photoM.color.copy(dark).lerp(white, E.io(K.seg(p, 0.66, 0.98)));
  } };
} });

// 30 ─ Projector: the lamp flickers on, both reels spin, a beam full of drifting dust throws a frame into the air and
// the picture flickers into place
def('projector', { name: 'Projector', group: 'section', dur: 3.2, emotion: 'beam throws a frame', fit: [0.62, 0.36, 0.14], yaw: -0.55, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const teal = M.gloss(0x2f7f86, { roughness: 0.28 }), cream = M.gloss(0xefe6d2, { roughness: 0.3 }), chrome = M.metal(C.chrome, 0.12), dark = M.gloss(0x1e1a17, { roughness: 0.4 });
  const body = K.mesh(K.box(0.3, 0.18, 0.2, 0.03), teal, 'body', [-0.12, 0.13, 0]);
  const band = K.mesh(K.box(0.305, 0.04, 0.205, 0.01), cream, 'band', [-0.12, 0.08, 0]);
  const lensT = K.mesh(new T.CylinderGeometry(0.045, 0.05, 0.12, 40).rotateZ(-PI / 2).translate(0.09, 0.15, 0), chrome, 'lens-tube');
  const lensM = M.emit(0xfff1c8, 0, 0x55606e), lensF = K.mesh(new T.CircleGeometry(0.04, 32), lensM, 'lens', [0.151, 0.15, 0], [0, PI / 2, 0]);
  const fg = disc(T, 0.11, [0, 1, 2, 3].map((i) => [0.06 * Math.cos(i * PI / 2), 0.06 * Math.sin(i * PI / 2), 0.025]).concat([[0, 0, 0.008]]), 0.01);
  const mkReel = (x, y) => K.grp('reel', [K.mesh(fg, chrome, 'reel-flange', [0, 0, 0.012]), K.mesh(fg, chrome, 'reel-flange', [0, 0, -0.012]), K.mesh(new T.CylinderGeometry(0.085, 0.085, 0.02, 40).rotateX(PI / 2), dark, 'film-pack')], [x, y, 0]);
  const reels = [mkReel(-0.21, 0.38), mkReel(-0.02, 0.36)];
  const arms = [[-0.21, 0.38], [-0.02, 0.36]].map(([x, y]) => K.mesh(new T.CylinderGeometry(0.01, 0.01, y - 0.2, 10).translate(0, (y - 0.2) / 2 + 0.2, 0), dark, 'reel-arm', [x, 0, -0.025]));
  const BL = 0.46, bg = new T.ConeGeometry(0.15, BL, 40, 1, true); bg.rotateZ(PI / 2); bg.translate(0.155 + BL / 2, 0.15, 0);
  const beamM = beamMat(K, 0xfff3d2, ramp(K, [[0, '#ffffff'], [0.5, '#9a9a9a'], [1, '#2a2a2a']])), beam = K.mesh(bg, beamM, 'beam');
  const frameTex = K.canvasTex(320, 220, (g, w, h) => { g.fillStyle = '#fbf7ef'; g.fillRect(0, 0, w, h); g.fillStyle = '#1F4FA3'; [60, 110, 80, 150, 120].forEach((v, i) => g.fillRect(36 + i * 52, h - 30 - v, 34, v)); g.fillStyle = '#D93A2B'; g.fillRect(36 + 3 * 52, h - 30 - 150, 34, 150); g.strokeStyle = '#161412'; g.lineWidth = 3; g.beginPath(); g.moveTo(24, h - 28); g.lineTo(w - 20, h - 28); g.stroke(); });
  const frameM = new T.MeshBasicMaterial({ name: 'projection', map: frameTex, transparent: true, opacity: 0, side: T.DoubleSide });
  const frame = K.mesh(new T.PlaneGeometry(0.29, 0.2), frameM, 'projection', [0.62, 0.16, 0], [0, -PI / 2 + 0.35, 0]);
  const r = K.rng(30), motes = []; for (let i = 0; i < 10; i++) { const m = K.glow(0xfff1c8, 0.016, 0); m.position.set(0.2 + r() * 0.36, 0.15 + (r() - 0.5) * 0.12, (r() - 0.5) * 0.12); m.ph = r() * 6; motes.push(m); }
  const root = K.grp('projector', [body, band, lensT, lensF, ...arms, ...reels, beam, frame, ...motes]);
  return { root, update(t, p) {
    const on = K.seg(p, 0.08, 0.14) * (1 - 0.6 * K.bump(p, 0.15, 0.18));
    lensM.emissiveIntensity = 3 * on; beamM.opacity = 0.6 * on;
    const spin = PI * 5 * E.io(K.seg(p, 0.1, 1)) + Math.max(0, t - p * 3.2) * 2; reels[0].rotation.z = -spin; reels[1].rotation.z = -spin * 1.3;
    const img = K.seg(p, 0.32, 0.4) * (1 - 0.5 * K.bump(p, 0.42, 0.46)) * (1 - 0.4 * K.bump(p, 0.5, 0.53));
    frameM.opacity = img; frame.scale.setScalar(0.85 + 0.15 * E.out(K.seg(p, 0.32, 0.6)));
    motes.forEach((m) => { m.material.opacity = on * (0.3 + 0.3 * Math.sin(t * 1.6 + m.ph)); });
  } };
} });

// 31 ─ Megaphone: pulls back and tilts up, then BLASTS: three sound rings fly out of the bell, the horn recoils and buzzes
def('megaphone', { name: 'Megaphone', group: 'section', dur: 2.6, emotion: 'blasts, recoils', fit: [0.6, 0.38, 0.1], yaw: -0.65, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const bands = K.canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#f4efe6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0342a'; g.fillRect(0, h * 0.0, w, h * 0.16); g.fillRect(0, h * 0.5, w, h * 0.12); });
  const hornM = new T.MeshPhysicalMaterial({ name: 'horn', map: bands, roughness: 0.28, clearcoat: 1, side: T.DoubleSide });
  const hp = []; for (let i = 0; i <= 16; i++) { const u = i / 16; hp.push(0.035 + 0.13 * Math.pow(u, 1.8), 0.4 * u); }
  const horn = K.mesh(K.lathe(hp, 64).rotateZ(-PI / 2), hornM, 'horn');
  const rim = K.mesh(new T.TorusGeometry(0.165, 0.012, 12, 64), M.gloss(0x1e1f24, { roughness: 0.4 }), 'rim', [0.4, 0, 0], [0, PI / 2, 0]);
  const mouth = K.mesh(new T.CylinderGeometry(0.04, 0.04, 0.06, 32).rotateZ(-PI / 2).translate(-0.03, 0, 0), M.gloss(0x1e1f24, { roughness: 0.4 }), 'mouthpiece');
  const handle = K.mesh(K.box(0.04, 0.14, 0.045, 0.014), M.gloss(0x1e1f24, { roughness: 0.4 }), 'handle', [0.08, -0.1, 0], [0, 0, 0.2]);
  const trigger = K.mesh(K.box(0.02, 0.05, 0.03, 0.008), M.gloss(C.yellow), 'trigger', [0.11, -0.07, 0]);
  const meg = K.grp('megaphone', [horn, rim, mouth, handle, trigger], [-0.15, 0.4, 0]);
  const rings = [0, 1, 2].map(() => { const m = new T.Mesh(new T.TorusGeometry(1, 0.06, 8, 48), M.add(0xffd27a, 0)); m.name = 'sound-ring'; m.rotation.y = PI / 2; return m; });
  meg.add(...rings);
  const sp = K.sparks({ n: 18, seed: 31, c: [0xffffff, 0xffe08a], size: 0.025, v: 0.8, spread: 0.5, dir: [1, 0, 0], g: 0, life: 0.5, at: [0.42, 0, 0] }); meg.add(sp);
  const root = K.grp('megaphone-root', [meg]);
  return { root, update(t, p) {
    const pull = K.bump(p, 0, 0.2), blast = K.seg(p, 0.2, 0.26), rec = K.bump(p, 0.22, 0.42);
    meg.rotation.z = 0.12 + 0.12 * pull - 0.08 * rec; meg.position.x = -0.15 - 0.04 * pull - 0.05 * rec;
    const buzz = K.bump(p, 0.22, 0.7); horn.scale.set(1, 1 + 0.02 * buzz * Math.sin(t * 70), 1 + 0.02 * buzz * Math.sin(t * 70));
    trigger.position.y = -0.07 - 0.01 * blast * (1 - K.seg(p, 0.7, 0.8));
    rings.forEach((r, i) => { const k = K.seg(p, 0.22 + i * 0.1, 0.62 + i * 0.1); r.visible = k > 0 && k < 1; r.position.x = 0.42 + 0.4 * E.out(k); r.scale.setScalar(0.17 + 0.2 * E.out(k)); r.material.opacity = 0.9 * (1 - k); });
    sp.at((p - 0.22) * 2.6);
  } };
} });

// 32 ─ Bell: hanging in its wooden frame it swings, the clapper lags behind and strikes the rim at each end, sound rings
// pulse out and the bronze flashes a glint
def('bell', { name: 'Bell', group: 'section', dur: 3.2, emotion: 'swings and rings', fit: [0.58, 0.48, 0.1], yaw: -0.4, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const bronze = M.metal(0xc29242, 0.18), wood = M.gloss(0x6b3b1f, { roughness: 0.35, clearcoat: 0.6 }), iron = M.metal(0x3a3a40, 0.35);
  const posts = [-0.3, 0.3].map((x) => K.mesh(K.box(0.05, 0.86, 0.05, 0.01), wood, 'post', [x, 0.43, 0]));
  const beam = K.mesh(K.box(0.7, 0.06, 0.07, 0.012), wood, 'beam', [0, 0.86, 0]);
  const feet = [-0.3, 0.3].map((x) => K.mesh(K.box(0.05, 0.03, 0.24, 0.01), wood, 'foot', [x, 0.015, 0]));
  const bp = [0, 0, 0.05, 0, 0.07, -0.02, 0.085, -0.07, 0.095, -0.15, 0.115, -0.22, 0.155, -0.27, 0.175, -0.295, 0.168, -0.305, 0.15, -0.292, 0.12, -0.26, 0.09, -0.2, 0.074, -0.1, 0.056, -0.034, 0, -0.034];
  const bellM = K.mesh(K.lathe(bp, 72), bronze, 'bell', [0, -0.05, 0]);
  const yoke = K.mesh(K.box(0.12, 0.05, 0.05, 0.01), iron, 'yoke', [0, -0.025, 0]);
  const clap = K.grp('clapper', [K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.2, 8).translate(0, -0.1, 0), iron, 'clapper-rod'), K.mesh(new T.SphereGeometry(0.026, 20, 14), iron, 'clapper-ball', [0, -0.21, 0])], [0, -0.08, 0]);
  const bell = K.grp('bell', [yoke, bellM, clap], [0, 0.83, 0]);
  const rings = [0, 1, 2, 3].map(() => K.ring(0xffd98a, { flat: false, r0: 0.18, r1: 0.5, op: 0.55, at: [0, 0.6, -0.02] }));
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('bell-root', [...posts, beam, ...feet, bell, ...rings, glint]);
  const f = 2.2, peaks = []; for (let k = 0; k < 4; k++) peaks.push(0.08 + (0.25 + 0.5 * k) / f * 0.84);
  return { root, update(t, p) {
    const env = Math.sin(PI * K.seg(p, 0.04, 0.96)), ph = 2 * PI * f * K.seg(p, 0.08, 0.92) * 0.84 / 0.84;
    const a = 0.42 * env * Math.sin(2 * PI * f * (p - 0.08) / 0.84 * 0.84);
    bell.rotation.z = a; clap.rotation.z = -0.9 * a * Math.cos(t * 0) + 0.25 * env * Math.sin(2 * PI * f * (p - 0.12));
    rings.forEach((r, i) => r.at(K.seg(p, peaks[i], peaks[i] + 0.28)));
    glint.at(K.seg(p, 0.3, 0.5), [-0.12, 0.8, 0.18], [0.12, 0.56, 0.18]);
  } };
} });

// 33 ─ Alarm clock: the hands race round to seven, then it RINGS: the hammer hammers between the bells, the clock jitters
// and hops across the table, sound lines burst out
def('alarm', { name: 'Alarm clock', group: 'section', dur: 3, emotion: 'rings and hops', fit: [0.56, 0.36, 0.1], yaw: -0.25, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const red = M.gloss(C.red, { roughness: 0.22 }), chrome = M.metal(C.chrome, 0.1), dark = M.gloss(0x1e1a17, { roughness: 0.3 });
  const body = K.mesh(new T.CylinderGeometry(0.17, 0.17, 0.1, 64).rotateX(PI / 2), red, 'body', [0, 0.26, 0]);
  const bezel = K.mesh(new T.TorusGeometry(0.165, 0.014, 14, 64), chrome, 'bezel', [0, 0.26, 0.05]);
  const face = K.canvasTex(256, 256, (g, w) => { g.fillStyle = '#fbf8f1'; g.beginPath(); g.arc(128, 128, 128, 0, PI * 2); g.fill(); g.fillStyle = '#161412'; g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = (i / 12) * PI * 2; g.fillText(String(i), 128 + 92 * Math.sin(a), 128 - 92 * Math.cos(a)); } for (let i = 0; i < 60; i++) { const a = (i / 60) * PI * 2, r1 = i % 5 ? 112 : 106; g.fillRect(128 + r1 * Math.sin(a) - 1, 128 - r1 * Math.cos(a) - 1, 2, 2); } });
  const dial = K.mesh(new T.CircleGeometry(0.155, 64), new T.MeshStandardMaterial({ name: 'dial', map: face, roughness: 0.5 }), 'dial', [0, 0.26, 0.051]);
  const hour = K.grp('hour-hand', [K.mesh(K.box(0.014, 0.08, 0.004, 0.004), dark, 'hand', [0, 0.04, 0])], [0, 0.26, 0.056]);
  const minute = K.grp('minute-hand', [K.mesh(K.box(0.01, 0.12, 0.004, 0.003), dark, 'hand', [0, 0.06, 0])], [0, 0.26, 0.06]);
  const hub = K.mesh(new T.CylinderGeometry(0.01, 0.01, 0.012, 16).rotateX(PI / 2), M.gloss(C.yellow), 'hub', [0, 0.26, 0.062]);
  const dome = K.mesh(new T.SphereGeometry(0.16, 48, 16, 0, PI * 2, 0, 0.5).rotateX(PI / 2), M.glass(0xffffff, { opacity: 0.12 }), 'glass', [0, 0.26, -0.03]);
  const bells = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.075, 40, 20, 0, PI * 2, 0, PI / 2), chrome, 'bell', [s * 0.1, 0.44, -0.01], [0, 0, -s * 0.5]));
  const hammer = K.grp('hammer', [K.mesh(new T.CylinderGeometry(0.005, 0.005, 0.08, 8).translate(0, 0.04, 0), chrome, 'hammer-rod'), K.mesh(new T.SphereGeometry(0.016, 16, 12), chrome, 'hammer-head', [0, 0.085, 0])], [0, 0.42, 0]);
  const handle = K.mesh(K.tube([[-0.08, 0.42, -0.04], [-0.06, 0.52, -0.04], [0.06, 0.52, -0.04], [0.08, 0.42, -0.04]], 0.008, 32, 8), chrome, 'handle');
  const legs = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.014, 0.02, 0.1, 16), chrome, 'leg', [s * 0.11, 0.07, 0], [0, 0, s * 0.45]));
  const lines = [-1, 1].map((s) => [0, 1, 2].map((i) => K.mesh(K.box(0.06, 0.012, 0.012, 0.005), M.add(0xffb84a, 0), 'sound-line', [s * (0.24 + 0.02 * i), 0.46 + 0.05 * (i - 1), 0], [0, 0, s * (0.5 - 0.5 * (i - 1))]))).flat();
  const clock = K.grp('clock', [body, bezel, dial, hour, minute, hub, dome, ...bells, hammer, handle, ...legs]);
  const root = K.grp('alarm-root', [clock, ...lines]);
  return { root, update(t, p, v) {
    const wind = E.io(K.seg(p, 0.0, 0.3));
    minute.rotation.z = -PI * 2 * 2 * wind; hour.rotation.z = -(PI * 2 * 7 / 12) * wind - 0.3;
    const ring = K.seg(p, 0.32, 0.36) * (1 - K.seg(p, 0.86, 0.94));
    hammer.rotation.z = 0.5 * ring * Math.sin(t * 60);
    const hop = Math.abs(Math.sin(PI * 3 * K.seg(p, 0.34, 0.86))) * ring;
    clock.position.set(0.006 * ring * Math.sin(t * 47) + 0.08 * E.io(K.seg(p, 0.34, 0.86)) - 0.04, 0.035 * hop, 0);
    clock.rotation.z = 0.05 * ring * Math.sin(t * 31);
    lines.forEach((l, i) => { l.material.opacity = ring * (0.5 + 0.5 * Math.sin(t * 20 + i)); l.position.x += 0; });
    if (v.shadow) v.shadow.position.x = clock.position.x;
  } };
} });

// 34 ─ Stethoscope: the chestpiece presses in and listens; with every beat the diaphragm pulses, a ring glows and the
// heartbeat line draws its spike
def('stethoscope', { name: 'Stethoscope', group: 'section', dur: 3.2, emotion: 'listens, heartbeat draws', fit: [0.58, 0.44, 0.08], yaw: -0.2, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const chrome = M.metal(C.chrome, 0.1), tubeM = M.gloss(0x1f4fa3, { roughness: 0.3 }), black = M.gloss(0x1e1a17, { roughness: 0.4 });
  const tube = K.mesh(K.tube([[-0.22, 0.36, 0.04], [-0.2, 0.5, 0.02], [-0.08, 0.6, 0], [0.06, 0.55, 0], [0.12, 0.48, 0]], 0.016, 80, 14), tubeM, 'tubing');
  const yL = K.mesh(K.tube([[0.12, 0.48, 0], [0.08, 0.56, 0], [0.06, 0.66, 0], [0.07, 0.76, 0]], 0.009, 40, 10), chrome, 'binaural');
  const yR = K.mesh(K.tube([[0.12, 0.48, 0], [0.16, 0.56, 0], [0.18, 0.66, 0], [0.17, 0.76, 0]], 0.009, 40, 10), chrome, 'binaural');
  const tips = [[0.07, 0.775], [0.17, 0.775]].map(([x, y]) => K.mesh(new T.SphereGeometry(0.02, 16, 12), black, 'ear-tip', [x, y, 0], null, [1, 1.3, 1]));
  const dia = K.grp('chestpiece', [K.mesh(new T.CylinderGeometry(0.075, 0.075, 0.03, 48).rotateX(PI / 2), chrome, 'diaphragm-cup'), K.mesh(new T.CircleGeometry(0.066, 48), M.gloss(0xe9edf2, { roughness: 0.15 }), 'diaphragm', [0, 0, 0.0155]), K.mesh(new T.TorusGeometry(0.073, 0.006, 10, 48), M.gloss(0x1e1a17), 'rim', [0, 0, 0.015]), K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.06, 12), chrome, 'stem', [0, 0.05, 0])], [-0.22, 0.29, 0.04]);
  const pts = [], beats = [0.3, 0.5, 0.7, 0.9];
  for (let i = 0; i <= 120; i++) { const u = i / 120, x = -0.12 + 0.48 * u; let y = 0.2; beats.forEach((b) => { const d = (u - (b - 0.2) / 0.75) * 40; if (d > -1 && d < 1.6) y += d < 0 ? -0.02 * (1 + d) : d < 0.5 ? 0.16 * Math.sin(d * PI * 2) : -0.04 * Math.sin((d - 0.5) * PI / 1.1); }); pts.push([x, y, 0.03]); }
  const ecgG = K.tube(pts, 0.006, 400, 8), ecg = K.mesh(ecgG, M.emit(0xff4a3c, 2.4, 0x3a0a06), 'heartbeat');
  const head = K.glow(0xff6a5a, 0.06, 0);
  const pulse = K.ring(0xff6a5a, { flat: false, r0: 0.07, r1: 0.2, op: 0.7, at: [-0.22, 0.29, 0.06] });
  const root = K.grp('stethoscope', [tube, yL, yR, ...tips, dia, ecg, head, pulse]);
  const total = ecgG.index.count;
  return { root, update(t, p) {
    const press = K.bump(p, 0.02, 0.2); dia.position.z = 0.04 + 0.05 * press; dia.rotation.y = 0.15 * press;
    const k = E.lin ? K.seg(p, 0.2, 0.95) : K.seg(p, 0.2, 0.95);
    ecgG.setDrawRange(0, Math.floor((total * k) / 6) * 6);
    const tipPt = pts[Math.min(120, Math.floor(k * 120))]; head.position.set(tipPt[0], tipPt[1], 0.04); head.material.opacity = k > 0 && k < 1 ? 0.9 : 0;
    let beat = 0; beats.forEach((b) => { beat = Math.max(beat, K.bump(p, b - 0.03, b + 0.07)); });
    dia.scale.setScalar(1 + 0.08 * beat);
    const last = beats.filter((b) => p >= b - 0.03).pop(); pulse.at(last == null ? -1 : K.seg(p, last - 0.03, last + 0.17));
  } };
} });

// 35 ─ Flask: a few bubbles, then a rolling boil; the liquid shifts blue to violet to green, foam surges out of the neck
// and spills, steam curls up
def('flask', { name: 'Flask', group: 'section', dur: 3.2, emotion: 'bubbles, foams over', fit: [0.56, 0.4, 0.1], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const gp = [0.195, 0.012, 0.205, 0.03, 0.2, 0.08, 0.17, 0.16, 0.12, 0.27, 0.07, 0.37, 0.052, 0.42, 0.05, 0.5, 0.058, 0.52, 0.064, 0.53];
  const glass = K.mesh(K.lathe(gp, 64, 30), M.glass(0xffffff, { opacity: 0.18 }), 'flask-glass'); glass.renderOrder = 2;
  const bottom = K.mesh(new T.CircleGeometry(0.195, 64).rotateX(-PI / 2), M.glass(0xffffff, { opacity: 0.18 }), 'flask-base', [0, 0.012, 0]);
  const liqM = new T.MeshPhysicalMaterial({ name: 'liquid', color: 0x3a8cff, roughness: 0.08, transmission: 0.35, thickness: 0.3, transparent: true, opacity: 0.86, emissive: new T.Color(0x3a8cff), emissiveIntensity: 0.18, clearcoat: 1 });
  const liquid = K.mesh(K.lathe([0, 0.016, 0.19, 0.016, 0.195, 0.03, 0.19, 0.08, 0.162, 0.16, 0.148, 0.19, 0, 0.19], 64), liqM, 'liquid');
  const surf = K.mesh(new T.CircleGeometry(0.148, 48).rotateX(-PI / 2), liqM, 'surface', [0, 0.19, 0]);
  const r = K.rng(35), bm = M.gloss(0xffffff, { transparent: true, opacity: 0.55, roughness: 0.05 });
  const bubbles = []; for (let i = 0; i < 18; i++) { const b = K.mesh(new T.SphereGeometry(0.01 + r() * 0.01, 12, 8), bm, 'bubble'); b.ph = r(); b.a = r() * PI * 2; b.rr = r() * 0.13; bubbles.push(b); }
  const foamM = M.gloss(0xf8f6f2, { roughness: 0.55, clearcoat: 0.3 }), foam = [];
  for (let i = 0; i < 16; i++) { const f = K.mesh(new T.SphereGeometry(0.03 + r() * 0.02, 16, 12), foamM, 'foam'); f.base = [(r() - 0.5) * 0.08, 0.5 + r() * 0.08, (r() - 0.5) * 0.08]; f.spill = i < 4 ? [0.06 + r() * 0.02, -0.12 - r() * 0.06] : null; f.d = r() * 0.1; foam.push(f); }
  const steam = K.puff({ n: 6, seed: 5, c: 0xe8edf2, size: 0.12, up: 0.35, w: 0.12, life: 1.4, op: 0.35, at: [0, 0.6, 0] });
  const sp = K.sparks({ n: 16, seed: 9, c: [0xffffff, 0xb6f5c8], size: 0.022, v: 0.5, spread: 1.2, g: -0.6, life: 0.6, at: [0, 0.6, 0] });
  const cols = [new T.Color(0x3a8cff), new T.Color(0x9b5cff), new T.Color(0x2fd27a)], cc = new T.Color();
  const root = K.grp('flask', [bottom, liquid, surf, ...bubbles, ...foam, glass, steam, sp]);
  return { root, update(t, p) {
    const boil = 0.25 + 0.75 * E.out(K.seg(p, 0.15, 0.45)) * (1 - 0.6 * K.seg(p, 0.85, 1));
    bubbles.forEach((b, i) => { const on = p > 0.02 && (i < 5 || boil > 0.4); b.visible = on; if (!on) return; const k = (t * (0.5 + boil * 1.2) + b.ph) % 1; const y = 0.03 + 0.15 * k, rr = Math.min(b.rr, 0.18 - 0.2 * (y - 0.02)); b.position.set(Math.cos(b.a + k * 2) * rr, y, Math.sin(b.a + k * 2) * rr); b.scale.setScalar(0.6 + 0.6 * k); });
    const c = K.seg(p, 0.2, 0.7); if (c < 0.5) cc.copy(cols[0]).lerp(cols[1], c * 2); else cc.copy(cols[1]).lerp(cols[2], (c - 0.5) * 2);
    liqM.color.copy(cc); liqM.emissive.copy(cc); liqM.emissiveIntensity = 0.18 + 0.2 * boil;
    surf.position.y = 0.19 + 0.006 * Math.sin(t * 13) * boil;
    const fo = E.back(K.seg(p, 0.5, 0.72), 1.8) * (1 - 0.35 * K.seg(p, 0.85, 1));
    foam.forEach((f) => { const k = K.seg(p, 0.5 + f.d, 0.72 + f.d); f.visible = k > 0; f.scale.setScalar(Math.max(0.001, fo * E.back(k, 2))); const s = f.spill ? E.in2(K.seg(p, 0.66 + f.d, 0.95)) : 0; f.position.set(f.base[0] + (f.spill ? f.spill[0] * s : 0), f.base[1] + (f.spill ? f.spill[1] * s : 0) + 0.01 * Math.sin(t * 6 + f.d * 30), f.base[2] + 0.04 * s); });
    steam.at(p > 0.55 ? ((t * 0.6) % 2) : -1); sp.at((p - 0.6) * 2.6);
  } };
} });

})();
