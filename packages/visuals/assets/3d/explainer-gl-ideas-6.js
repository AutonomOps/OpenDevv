// explainer-gl-ideas-6.js: new ideas 31-40: shuffle, funnel, sortarrows, plusminus, equals, percent, sigma, zero,
// nullbox, coinstack.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';
const tile = (K, txt, col, w, h, d, ink) => { const { T, M } = K, wide = String(txt).length > 2; const m = M.gloss(col, { roughness: 0.18, clearcoat: 1, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 });
  const lab = K.mesh(wide ? new T.PlaneGeometry(w * 0.92, w * 0.46) : new T.PlaneGeometry(Math.min(w, h) * 0.8, Math.min(w, h) * 0.8), new T.MeshBasicMaterial({ name: 'label', map: wide ? K.label(String(txt), { w: 512, h: 256, size: 150, color: ink || '#ffffff', weight: 900, font: SANS }) : K.label(String(txt), { size: 160, color: ink || '#ffffff', weight: 900, font: SANS }), transparent: true, depthWrite: false }), 'label', [0, 0, d / 2 + 0.0012]);
  const g = K.grp('tile', [K.mesh(K.box(w, h, d, Math.min(w, h, d) * 0.3), m, 'tile'), lab]); g.m = m; return g; };
// A tube drawn along a curve with an arrowhead at its end; .set(k) reveals it from the start up to k (0..1).
const arrowTube = (K, pts, r, mat, headR) => { const { T } = K; const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q))), SEG = 120, RS = 12; const g = new T.TubeGeometry(curve, SEG, r, RS, false); const tube = K.mesh(g, mat, 'arrow-shaft'); const head = K.mesh(new T.ConeGeometry(headR, headR * 1.8, 24), mat, 'arrow-head'); const grp = K.grp('arrow', [tube, head]); const tg = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  grp.set = (k) => { const kk = Math.max(0, Math.min(1, k)); g.setDrawRange(0, Math.floor(SEG * kk) * RS * 6); tube.visible = kk > 0.005; head.visible = kk > 0.02; curve.getPointAt(Math.max(0.001, kk), head.position); curve.getTangentAt(Math.max(0.001, Math.min(0.999, kk)), tg); head.quaternion.setFromUnitVectors(up, tg); }; grp.curve = curve; return grp; };

// Shuffle: the two crossing arrows draw themselves, then the tiles A, B, C trade places along crossing arcs, A over the
// top and C underneath, while B hops; they land in a new order with a ring
def('shuffle', { name: 'Shuffle', group: 'idea', dur: 3, emotion: 'arrows cross and swap', fit: [0.36, 0.36, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const am = M.gloss(0x7a4dff, { roughness: 0.18, clearcoat: 1 });
  const a1 = arrowTube(K, [[-0.24, 0.56, 0], [-0.1, 0.56, 0.01], [0.04, 0.44, 0.03], [0.16, 0.4, 0]], 0.016, am, 0.036), a2 = arrowTube(K, [[-0.24, 0.4, 0], [-0.1, 0.4, -0.01], [0.04, 0.52, -0.03], [0.16, 0.56, 0]], 0.016, am, 0.036);
  const TL = [['A', 0xe5483d], ['B', 0xf2b705], ['C', 0x2f6fe0]].map(([s, c]) => tile(K, s, c, 0.1, 0.1, 0.06, s === 'B' ? '#161412' : '#ffffff'));
  const XS = [-0.15, 0, 0.15], Y = 0.18;
  const ring = K.ring(0x7a4dff, { r0: 0.1, r1: 0.34, op: 0.6, at: [0, 0.12, 0] });
  const root = K.grp('shuffle', [a1, a2, ...TL, ring]);
  return { root, update(t, p) {
    const pre = p < 0.06 ? 1 - E.in(K.seg(p, 0, 0.05)) : 0, k1 = Math.max(pre, E.io(K.seg(p, 0.08, 0.28))), k2 = Math.max(pre, E.io(K.seg(p, 0.14, 0.34))); a1.set(k1); a2.set(k2);
    const s = E.io(K.seg(p, 0.38, 0.62)), arc = Math.sin(PI * K.seg(p, 0.38, 0.62));
    TL[0].position.set(K.lerp(XS[0], XS[2], s), Y + 0.14 * arc, 0.06 * arc); TL[0].rotation.z = -PI * 2 * s;
    TL[2].position.set(K.lerp(XS[2], XS[0], s), Y - 0.02 * arc, 0.14 * arc); TL[2].rotation.y = PI * 2 * s;
    const hop = K.bump(p, 0.46, 0.58); TL[1].position.set(0, Y + 0.08 * hop, 0); TL[1].scale.set(1 - 0.08 * hop, 1 + 0.12 * hop, 1);
    const land = K.bump(p, 0.62, 0.7); [TL[0], TL[2]].forEach((g) => { g.scale.set(1 + 0.1 * land, 1 - 0.14 * land, 1); });
    TL.forEach((g) => { g.m.emissiveIntensity = 0.35 * K.bump(p, 0.62, 0.8); }); ring.at(K.seg(p, 0.62, 0.82));
  } };
} });

// Funnel: six balls drop into the glass funnel and swirl round it; the four big ones jam in the bowl while the two small
// gold ones slip through the neck and drop into the dish with a ring
def('funnel', { name: 'Funnel', group: 'idea', dur: 3.2, emotion: 'items pour, few pass', fit: [0.36, 0.38, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const glassM = M.glass(0xe6f4ff, { opacity: 0.22 }), rimM = M.metal(0xd6dce4, 0.25);
  const funnel = K.mesh(K.lathe([0.03, 0.18, 0.032, 0.3, 0.06, 0.36, 0.2, 0.6, 0.205, 0.62], 64, 40), glassM, 'funnel'); funnel.renderOrder = 4;
  const rim = K.mesh(new T.TorusGeometry(0.205, 0.008, 10, 64), rimM, 'rim', [0, 0.62, 0], [PI / 2, 0, 0]);
  const stand = K.mesh(new T.TorusGeometry(0.07, 0.007, 10, 48), rimM, 'stand-ring', [0, 0.36, 0], [PI / 2, 0, 0]);
  const legs = [0, 1, 2].map((i) => { const a = (i / 3) * PI * 2 + 0.4; return K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.36, 10), rimM, 'leg', [0.07 * Math.cos(a), 0.18, 0.07 * Math.sin(a)]); });
  const dish = K.mesh(K.lathe([0, 0, 0.09, 0, 0.11, 0.03, 0.105, 0.032, 0.085, 0.006, 0, 0.006], 48), M.gloss(0xf4f1ea, { roughness: 0.2, clearcoat: 1 }), 'dish');
  const BIG = [[0x2f6fe0, -0.08, 0.06, 0], [0xe5483d, 0.08, 0.06, 0.4], [0x14a3a0, 0.0, 0.1, 0.9], [0x7a4dff, -0.03, 0.025, 1.4]], SMALL = [[0.0, 0.2], [0.0, 0.5]];
  const bigs = BIG.map(([c]) => K.mesh(new T.SphereGeometry(0.045, 32, 24), M.gloss(c, { roughness: 0.12, clearcoat: 1 }), 'blocked-item'));
  const smalls = SMALL.map(() => K.mesh(new T.SphereGeometry(0.018, 24, 16), M.gloss(0xffd24a, { roughness: 0.1, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 0.3 }), 'passing-item'));
  const ring = K.ring(0xffd24a, { r0: 0.04, r1: 0.16, op: 0.8, at: [0, 0.01, 0] });
  const root = K.grp('funnel-root', [dish, ...legs, stand, ...bigs, ...smalls, funnel, rim, ring]);
  const restY = (i) => 0.42 + [0.03, 0.03, 0.09, 0.0][i] + 0.0;
  return { root, update(t, p) {
    bigs.forEach((b, i) => { const a = 0.06 + i * 0.07, k = K.seg(p, a, a + 0.22), [, rx, , ph] = BIG[i]; const ang = ph + 7 * k, rr = K.lerp(0.16, Math.abs(rx) + 0.03, k);
      const y = k <= 0 ? 0.9 : K.lerp(0.9, 0.6, Math.min(1, k * 3)) - (k > 0.33 ? (0.6 - restY(i) - 0.0) * E.out((k - 0.33) / 0.67) : 0);
      const pre = p < 0.06 ? 1 - K.seg(p, 0, 0.05) : 0; b.visible = k > 0 || pre > 0; b.position.set(k > 0 ? rr * Math.cos(ang) * (1 - E.out(K.seg(k, 0.7, 1))) + rx * E.out(K.seg(k, 0.7, 1)) : rx, k > 0 ? y : restY(i), k > 0 ? rr * Math.sin(ang) * (1 - E.out(K.seg(k, 0.7, 1))) : 0); b.scale.setScalar(k > 0 ? 1 : Math.max(0.001, pre)); });
    smalls.forEach((s, i) => { const a = 0.2 + i * 0.16, k = K.seg(p, a, a + 0.3), done = p >= a + 0.3; const ang = 9 * k + i * 2, rr = 0.15 * (1 - Math.min(1, k * 1.6)), y = done ? 0.025 + i * 0.03 : k < 0.62 ? K.lerp(0.9, 0.3, k / 0.62) : K.lerp(0.3, 0.025 + i * 0.03, E.in((k - 0.62) / 0.38));
      const pre = p < 0.06 ? 1 - K.seg(p, 0, 0.05) : 0; s.visible = k > 0 || pre > 0; s.position.set(done || k <= 0 ? (i ? 0.02 : -0.02) : rr * Math.cos(ang), k > 0 || done ? y : 0.025 + i * 0.03, done || k <= 0 ? 0 : rr * Math.sin(ang)); s.scale.setScalar(k > 0 || done ? 1 : Math.max(0.001, pre)); });
    ring.at(Math.max(K.seg(p, 0.5, 0.64), 0) * (p < 0.66 ? 1 : 0) + (p >= 0.66 ? K.seg(p, 0.66, 0.8) : 0));
  } };
} });

// Sort arrows: the up and down arrows pulse, then the five jumbled bars lift and swap along arcs until they stand in
// order from short to tall; a gleam runs up the staircase
def('sortarrows', { name: 'Sort arrows', group: 'idea', dur: 3.2, emotion: 'reorder', fit: [0.36, 0.3, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const HS = [0.2, 0.08, 0.32, 0.14, 0.26], COL = [0x2f6fe0, 0x14a3a0, 0x7a4dff, 0xf2b705, 0xe5483d];
  const order = HS.map((h, i) => i).sort((a, b) => HS[a] - HS[b]), XS = (k) => -0.16 + k * 0.08;
  const bars = HS.map((h, i) => { const m = M.gloss(COL[i], { roughness: 0.18, clearcoat: 1, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const b = K.mesh(K.box(0.06, h, 0.06, 0.014).translate(0, h / 2, 0), m, 'bar'); b.m = m; b.from = i; b.to = order.indexOf(i); return b; });
  const base = K.mesh(K.box(0.44, 0.016, 0.1, 0.006), M.gloss(0x2a2d35, { roughness: 0.3 }), 'base', [0.0 - 0.0, 0.008, 0]);
  const arrM = M.gloss(0x24262d, { roughness: 0.2, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 });
  const up = K.grp('up-arrow', [K.mesh(K.box(0.018, 0.2, 0.018, 0.006), arrM, 'shaft', [0, 0.1, 0]), K.mesh(new T.ConeGeometry(0.03, 0.05, 20), arrM, 'head', [0, 0.22, 0])], [0.27, 0.05, 0]);
  const dn = K.grp('down-arrow', [K.mesh(K.box(0.018, 0.2, 0.018, 0.006), arrM, 'shaft', [0, 0.12, 0]), K.mesh(new T.ConeGeometry(0.03, 0.05, 20), arrM, 'head', [0, 0.0, 0], [PI, 0, 0])], [0.32, 0.05, 0]);
  const glint = K.sweep(0xffffff, 0.24);
  const root = K.grp('sortarrows', [base, ...bars, up, dn, glint]);
  root.position.x = -0.03;
  return { root, update(t, p) {
    const pulse = K.bump(p, 0.04, 0.18) + K.bump(p, 0.72, 0.86); arrM.emissiveIntensity = 0.5 * pulse; up.position.y = 0.05 + 0.03 * K.bump(p, 0.04, 0.18); dn.position.y = 0.05 - 0.03 * K.bump(p, 0.04, 0.18);
    bars.forEach((b, i) => { const a = 0.2 + i * 0.07, k = E.io(K.seg(p, a, a + 0.22)), arc = Math.sin(PI * K.seg(p, a, a + 0.22)); b.position.set(K.lerp(XS(b.from), XS(b.to), k), 0.016 + 0.1 * arc, 0.08 * arc * (i % 2 ? 1 : -1)); b.m.emissiveIntensity = 0.3 * K.bump(p, 0.74 + b.to * 0.03, 0.84 + b.to * 0.03); });
    glint.at(K.seg(p, 0.76, 0.94), [-0.2, 0.05, 0.05], [0.18, 0.4, 0.05]);
  } };
} });

// Plus and minus: the green plus coin is tossed, flips end over end and lands on its red minus side with a squash; a beat
// later it flips back to plus with a sparkle
def('plusminus', { name: 'Plus and minus', group: 'idea', dur: 2.8, emotion: 'flip', fit: [0.32, 0.38, 0.06], sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const face = (sym, bg) => new T.MeshPhysicalMaterial({ name: 'face', map: K.canvasTex(256, 256, (g, w) => { g.fillStyle = bg; g.fillRect(0, 0, w, w); g.fillStyle = '#ffffff'; const s = 30; g.fillRect(w / 2 - s / 2, w / 2 - 80, s, 160); if (sym === '+') g.fillRect(w / 2 - 80, w / 2 - s / 2, 160, s); }), roughness: 0.18, clearcoat: 1 });
  const edge = M.gloss(0xf4f1ea, { roughness: 0.2, clearcoat: 1 });
  const coin = K.mesh(new T.CylinderGeometry(0.17, 0.17, 0.05, 64).rotateX(PI / 2), [edge, face('+', '#1f9d55'), face('-', '#c8322a')], 'plus-minus-coin');
  const holder = K.grp('coin', [coin], [0, 0.38, 0]);
  const rings = [0, 1].map(() => K.ring(0xffffff, { flat: false, r0: 0.17, r1: 0.36, op: 0.6, at: [0, 0.38, -0.03] }));
  const tws = [0, 1].map(() => K.star(0xffffff, 0.1, 0));
  const root = K.grp('plusminus', [holder, ...rings, ...tws]);
  return { root, update(t, p) {
    const air = K.seg(p, 0.08, 0.4), back = K.seg(p, 0.6, 0.76);
    holder.position.y = 0.38 + 0.24 * 4 * air * (1 - air) + 0.08 * 4 * back * (1 - back) - 0.02 * K.bump(p, 0.02, 0.1);
    holder.rotation.x = -PI * 3 * E.io(air) - PI * E.io(back); holder.rotation.y = 0.2 * Math.sin(t * 1.3);
    const sq = K.bump(p, 0.39, 0.47) + 0.6 * K.bump(p, 0.75, 0.82); holder.scale.set(1 + 0.08 * sq, 1 - 0.1 * sq, 1);
    rings[0].at(K.seg(p, 0.4, 0.58)); rings[1].at(K.seg(p, 0.76, 0.92));
    tws.forEach((s, i) => { s.position.set(i ? 0.16 : -0.15, 0.52 - i * 0.2, 0.06); s.material.opacity = K.bump(p, 0.78 + i * 0.05, 0.94); s.material.rotation = t; });
  } };
} });

// Equals: 3+4 and 5+2 sit either side; the two bars of the equals sign start crooked, slide and tilt until they are
// perfectly level, click together, and both sums light green
def('equals', { name: 'Equals', group: 'idea', dur: 2.8, emotion: 'bars slide level', fit: [0.36, 0.36, 0.06], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const barM = M.gloss(0x1f4fa3, { roughness: 0.16, clearcoat: 1, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 });
  const bars = [0.03, -0.03].map((y) => K.mesh(K.box(0.14, 0.03, 0.04, 0.014), barM, 'equals-bar', [0, 0.36 + y, 0]));
  const L = tile(K, '3+4', 0xf4f1ea, 0.17, 0.1, 0.05, '#161412'), R = tile(K, '5+2', 0xf4f1ea, 0.17, 0.1, 0.05, '#161412');
  L.position.set(-0.22, 0.36, 0); R.position.set(0.22, 0.36, 0);
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.08, r1: 0.3, op: 0.75, at: [0, 0.36, -0.02] }), tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('equals', [...bars, L, R, ring, tw]);
  return { root, update(t, p) {
    const mis = p < 0.08 ? E.out(K.seg(p, 0, 0.08)) : 1 - E.back(K.seg(p, 0.12, 0.5), 1.4), w = K.wob(p, 0.5, 0.7, 2);
    bars[0].position.set(-0.07 * mis, 0.39 + 0.05 * mis, 0); bars[0].rotation.z = 0.35 * mis + 0.03 * w; bars[1].position.set(0.06 * mis, 0.33 - 0.03 * mis, 0); bars[1].rotation.z = -0.25 * mis - 0.03 * w;
    const ok = K.seg(p, 0.5, 0.56); barM.emissiveIntensity = 0.5 * K.bump(p, 0.5, 0.8); [L, R].forEach((g, i) => { g.m.emissive.set(0x2fd27a); g.m.emissiveIntensity = 0.45 * ok; g.scale.setScalar(1 + 0.1 * K.bump(p, 0.52 + i * 0.04, 0.64 + i * 0.04)); });
    ring.at(K.seg(p, 0.5, 0.7)); tw.position.set(0.07, 0.43, 0.04); tw.material.opacity = K.bump(p, 0.52, 0.7); tw.material.rotation = t;
  } };
} });
// Percent: the slash slides in on the diagonal, the two rings pop in at its ends, the whole sign spins once and lands;
// a progress ring fills to 75% around it and glows
def('percent', { name: 'Percent', group: 'idea', dur: 2.8, emotion: 'spins in', fit: [0.34, 0.4, 0.06], sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const pm = M.gloss(0xe85a4f, { roughness: 0.16, clearcoat: 1 });
  const slash = K.mesh(K.box(0.05, 0.36, 0.05, 0.02), pm, 'slash', [0, 0, 0], [0, 0, -0.62]);
  const rings = [[-0.085, 0.1], [0.085, -0.1]].map(([x, y]) => K.mesh(new T.TorusGeometry(0.045, 0.02, 16, 40), pm, 'ring', [x, y, 0]));
  const sign = K.grp('percent', [slash, ...rings], [0, 0.4, 0]);
  const pts = []; for (let i = 0; i <= 90; i++) { const a = PI / 2 - (i / 90) * PI * 2; pts.push([0.25 * Math.cos(a), 0.25 * Math.sin(a), -0.02]); }
  const tg = new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q))), 180, 0.012, 10, false), prog = K.mesh(tg, M.gloss(0x2fd27a, { roughness: 0.2, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0.3 }), 'progress');
  const track = K.mesh(new T.TorusGeometry(0.25, 0.008, 8, 90), M.gloss(0xe6dfd2, { roughness: 0.4 }), 'track', [0, 0, -0.025]);
  const gauge = K.grp('gauge', [track, prog], [0, 0.4, 0]);
  const glow = soft(K, 0x9ff2c6, 0.14, 0), tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('percent-root', [gauge, sign, glow, tw]);
  const total = tg.index.count, per = 60;
  return { root, update(t, p) {
    const pre = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0;
    const sk = E.out(K.seg(p, 0.08, 0.22)); slash.position.set(p < 0.08 ? 0 : 0.25 * (1 - sk), p < 0.08 ? 0 : 0.3 * (1 - sk), 0); slash.scale.setScalar(Math.max(0.001, Math.max(pre, p >= 0.08 ? sk : 0)));
    rings.forEach((r, i) => { const k = E.back(K.seg(p, 0.2 + i * 0.06, 0.32 + i * 0.06), 2.2); r.scale.setScalar(Math.max(0.001, Math.max(pre, p >= 0.08 ? k : 0))); });
    sign.rotation.y = PI * 2 * E.io(K.seg(p, 0.32, 0.56)); sign.scale.setScalar(1 + 0.08 * K.bump(p, 0.54, 0.64));
    const f = Math.max(pre, p >= 0.08 ? E.io(K.seg(p, 0.5, 0.82)) : 0) * 0.75; tg.setDrawRange(0, Math.floor((180 * f)) * per); prog.visible = f > 0.005;
    const a = PI / 2 - f * PI * 2 / 0.75 * 0.75; glow.position.set(0.25 * Math.cos(a), 0.4 + 0.25 * Math.sin(a), 0); glow.material.opacity = p > 0.5 && p < 0.84 ? 0.9 : 0;
    tw.position.set(0.1, 0.56, 0.04); tw.material.opacity = K.bump(p, 0.8, 0.96); tw.material.rotation = t;
  } };
} });

// Sigma: the terms 1, 2, 3 and 4 fly in one by one and are swallowed by the big gold sigma, which glows brighter with
// each; then the total, 10, pops out beside it with a ring
def('sigma', { name: 'Sigma', group: 'idea', dur: 3.2, emotion: 'terms fly in, glows', fit: [0.36, 0.4, 0.06], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const sm = M.gloss(0xf2b705, { roughness: 0.14, metalness: 0.3, clearcoat: 1, emissive: new T.Color(0xffb800), emissiveIntensity: 0 });
  const sig = K.mesh(K.ext(poly(T, [[-0.12, 0.16], [0.12, 0.16], [0.12, 0.11], [-0.035, 0.11], [0.05, 0.0], [-0.035, -0.11], [0.12, -0.11], [0.12, -0.16], [-0.12, -0.16], [-0.02, 0.0]]), 0.07, 0.014, 3, 4), sm, 'sigma');
  const holder = K.grp('sigma', [sig], [-0.08, 0.4, 0]);
  const terms = ['1', '2', '3', '4'].map((s, i) => tile(K, s, [0x2f6fe0, 0x14a3a0, 0x7a4dff, 0xe5483d][i], 0.07, 0.07, 0.04));
  const total = tile(K, '10', 0xf4f1ea, 0.12, 0.1, 0.05, '#161412'); total.position.set(0.2, 0.4, 0);
  const eq = K.mesh(new T.PlaneGeometry(0.05, 0.05), new T.MeshBasicMaterial({ name: 'equals', map: K.label('=', { size: 170, color: '#8f8476', weight: 900, font: SANS }), transparent: true, depthWrite: false }), 'equals', [0.085, 0.4, 0.01]);
  const ring = K.ring(0xf2b705, { flat: false, r0: 0.06, r1: 0.18, op: 0.8, at: [0.2, 0.4, 0.02] }), glow = soft(K, 0xffe08a, 0.4, 0); glow.position.set(-0.08, 0.4, -0.06);
  const root = K.grp('sigma-root', [glow, holder, ...terms, eq, total, ring]);
  const START = [[0.36, 0.62], [0.38, 0.44], [0.36, 0.24], [0.2, 0.7]];
  return { root, update(t, p) {
    let fed = 0;
    terms.forEach((g, i) => { const a = 0.1 + i * 0.12, k = K.seg(p, a, a + 0.12), e = E.in(k); g.visible = k > 0 && k < 1; g.position.set(K.lerp(START[i][0], -0.08, e), K.lerp(START[i][1], 0.4, e) + 0.06 * Math.sin(PI * k), 0.06 * Math.sin(PI * k)); g.scale.setScalar(Math.max(0.001, 1 - 0.8 * e)); g.rotation.z = -2 * e; if (k >= 1) fed++; });
    const gulp = [0, 1, 2, 3].reduce((m, i) => Math.max(m, K.bump(p, 0.2 + i * 0.12, 0.28 + i * 0.12)), 0);
    holder.scale.setScalar(1 + 0.1 * gulp); sm.emissiveIntensity = 0.12 * fed + 0.4 * gulp; glow.material.opacity = 0.15 * fed + 0.4 * gulp;
    const pre = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0, pop = E.back(K.seg(p, 0.64, 0.76), 2.2), ts = Math.max(pre, p >= 0.08 ? pop : 0);
    total.scale.setScalar(Math.max(0.001, ts)); total.visible = ts > 0.005; eq.material.opacity = Math.min(1, ts * 1.4); total.m.emissiveIntensity = 0.4 * K.bump(p, 0.64, 0.86); ring.at(K.seg(p, 0.66, 0.84));
  } };
} });

// Zero: the big glossy zero spins in like a coin, lands facing you, and sends out rings; a little marble drops straight
// through its empty middle and bounces on the floor
def('zero', { name: 'Zero', group: 'idea', dur: 2.8, emotion: 'spins, rings', fit: [0.34, 0.38, 0.06], sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const ell = (rx, ry, rev) => { const s = rev ? new T.Path() : new T.Shape(), N = 64; for (let i = 0; i < N; i++) { const a = (rev ? -1 : 1) * (i / N) * PI * 2; if (i === 0) s.moveTo(rx * Math.cos(a), ry * Math.sin(a)); else s.lineTo(rx * Math.cos(a), ry * Math.sin(a)); } return s; };
  const shp = ell(0.13, 0.18, false); shp.holes.push(ell(0.068, 0.115, true));
  const zero = K.mesh(K.ext(shp, 0.07, 0.022, 5, 4), M.gloss(0x2f6fe0, { roughness: 0.14, clearcoat: 1 }), 'zero');
  const holder = K.grp('zero', [zero], [0, 0.4, 0]);
  const rings = [0, 1, 2].map(() => K.ring(0x6f9bff, { flat: false, r0: 0.18, r1: 0.4, op: 0.6, at: [0, 0.4, -0.04] }));
  const marble = K.mesh(new T.SphereGeometry(0.03, 32, 20), M.gloss(0xffd24a, { roughness: 0.08, clearcoat: 1, metalness: 0.2 }), 'marble');
  const bounce = K.ring(0xffffff, { r0: 0.03, r1: 0.12, op: 0.6, at: [0, 0.004, 0] });
  const root = K.grp('zero-root', [holder, ...rings, marble, bounce]);
  return { root, update(t, p) {
    const k = E.out(K.seg(p, 0.04, 0.4)); holder.rotation.y = PI * 4 * (1 - k); holder.position.y = 0.4 + 0.1 * Math.sin(PI * K.seg(p, 0.04, 0.4)); holder.scale.setScalar(1 + 0.08 * K.bump(p, 0.38, 0.48));
    rings.forEach((r, i) => r.at(K.seg(p, 0.4 + i * 0.08, 0.6 + i * 0.08)));
    const f = K.seg(p, 0.6, 0.76), b = K.seg(p, 0.76, 0.9); marble.visible = p > 0.58; marble.position.set(0, p < 0.76 ? 0.75 - (0.75 - 0.03) * f * f : 0.03 + 0.12 * 4 * b * (1 - b), 0.0); marble.scale.set(1, 1 - 0.2 * K.bump(p, 0.75, 0.79), 1);
    bounce.at(K.seg(p, 0.76, 0.9));
  } };
} });

// Empty box: the cardboard box shivers, its four flaps fold open, a puff of dust rises from an empty inside, and an
// empty-set sign floats up out of it and hovers
def('nullbox', { name: 'Empty box', group: 'idea', dur: 3, emotion: 'opens on nothing', fit: [0.36, 0.3, 0.16], yaw: -0.5, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const card = M.gloss(0xc8955c, { roughness: 0.55, clearcoat: 0.15 }), inner = M.gloss(0x8a5f34, { roughness: 0.7 }), tapeM = M.gloss(0xd9b07a, { roughness: 0.3, clearcoat: 0.8 });
  const S = 0.26, Hb = 0.2;
  const box = K.mesh(K.box(S, Hb, S, 0.006), card, 'box', [0, Hb / 2, 0]);
  const hole = K.mesh(new T.PlaneGeometry(S - 0.01, S - 0.01), inner, 'inside', [0, Hb + 0.0005, 0], [-PI / 2, 0, 0]);
  const flap = (ax, s) => { const g = K.grp('flap', [K.mesh(K.box(ax === 'x' ? S : S / 2, 0.006, ax === 'x' ? S / 2 : S, 0.002), card, 'flap', ax === 'x' ? [0, 0, s * S / 4] : [s * S / 4, 0, 0])], ax === 'x' ? [0, Hb + 0.003, s * S / 2 - s * S / 2] : [s * S / 2 - s * S / 2, Hb + 0.003, 0]); g.ax = ax; g.s = s; return g; };
  const flaps = [flap('x', 1), flap('x', -1), flap('z', 1), flap('z', -1)];
  flaps.forEach((f) => { if (f.ax === 'x') f.position.z = f.s * 0; });
  const P = [[0, Hb + 0.003, S / 2], [0, Hb + 0.003, -S / 2], [S / 2, Hb + 0.0045, 0], [-S / 2, Hb + 0.0045, 0]];
  flaps.forEach((f, i) => { f.position.set(...P[i]); f.children[0].position.set(f.ax === 'x' ? 0 : -f.s * S / 4, 0, f.ax === 'x' ? -f.s * S / 4 : 0); });
  const tape = K.mesh(K.box(0.05, 0.002, S + 0.004, 0.001), tapeM, 'tape', [0, Hb + 0.008, 0]);
  const dust = K.puff({ n: 6, seed: 190, c: 0xd9ccb8, size: 0.1, up: 0.2, w: 0.25, life: 1, op: 0.55, at: [0, Hb + 0.02, 0] });
  const nm = M.gloss(0x7a4dff, { roughness: 0.15, clearcoat: 1, emissive: new T.Color(0x9a7dff), emissiveIntensity: 0.3 });
  const empty = K.grp('empty-set', [K.mesh(new T.TorusGeometry(0.05, 0.012, 14, 40), nm, 'empty-ring'), K.mesh(K.box(0.014, 0.16, 0.014, 0.005), nm, 'empty-slash', [0, 0, 0], [0, 0, -0.6])]);
  const halo = soft(K, 0xc4b0ff, 0.22, 0);
  const root = K.grp('nullbox', [box, hole, ...flaps, tape, dust, empty, halo]);
  return { root, update(t, p) {
    const shiv = K.bump(p, 0.02, 0.12); box.position.x = 0.004 * shiv * Math.sin(t * 70);
    tape.visible = p < 0.1; const open = (i) => E.back(K.seg(p, 0.1 + i * 0.04, 0.26 + i * 0.04), 1.6) * (1 - E.io(K.seg(p, 0.9, 1)));
    flaps.forEach((f, i) => { const a = (PI * 0.62) * open(i); if (f.ax === 'x') f.rotation.x = f.s * a; else f.rotation.z = -f.s * a; });
    dust.at((p - 0.3) * 2.6);
    const up = E.out(K.seg(p, 0.4, 0.62)) * (1 - E.in(K.seg(p, 0.86, 0.96))); empty.visible = up > 0.01; empty.position.set(0, Hb + 0.04 + 0.2 * up + 0.012 * Math.sin(t * 2.5), 0); empty.rotation.y = 0.5 * Math.sin(t * 1.2); empty.scale.setScalar(Math.max(0.001, up));
    halo.position.copy(empty.position); halo.material.opacity = 0.7 * up;
  } };
} });

// Coin stack: the coins vanish, then drop in one at a time with a clink, building three stacks taller and taller, and
// the top coin of the tallest stack spins and gleams
def('coinstack', { name: 'Coin stack', group: 'idea', dur: 3.2, emotion: 'coins stack up', fit: [0.27, 0.12, 0.3], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const gold = M.gloss(0xf2c14e, { metalness: 0.45, roughness: 0.24, clearcoat: 1 }), H = 0.022, NS = [2, 4, 6], XS = [-0.13, 0, 0.13];
  const coinG = new T.CylinderGeometry(0.05, 0.05, H * 0.9, 40), rimG = new T.TorusGeometry(0.05, 0.004, 8, 40);
  const coins = []; NS.forEach((n, s) => { for (let j = 0; j < n; j++) { const c = K.grp('coin', [K.mesh(coinG, gold, 'coin'), K.mesh(rimG, gold, 'coin-rim', [0, H * 0.45, 0], [PI / 2, 0, 0])]); c.s = s; c.j = j; coins.push(c); } });
  coins.sort((a, b) => a.j - b.j || a.s - b.s); coins.forEach((c, i) => { c.a = 0.1 + i * 0.055; });
  const clicks = [0, 1, 2].map((s) => K.ring(0xffe08a, { r0: 0.04, r1: 0.1, op: 0.7 }));
  const glint = K.sweep(0xffffff, 0.24), tw = K.star(0xffffff, 0.12, 0);
  const root = K.grp('coinstack', [...coins, ...clicks, glint, tw]);
  return { root, update(t, p) {
    const pre = p < 0.08 ? 1 - E.in(K.seg(p, 0, 0.06)) : 0;
    coins.forEach((c) => { const k = K.seg(p, c.a, c.a + 0.07), y0 = H / 2 + c.j * H, rest = p < 0.08; c.visible = rest ? pre > 0.01 : k > 0; c.position.set(XS[c.s] + 0.004 * Math.sin(c.j * 2.3), rest ? y0 : y0 + 0.4 * (1 - E.in2(k)), 0.004 * Math.cos(c.j * 1.7)); c.scale.setScalar(rest ? Math.max(0.001, pre) : 1); c.rotation.y = (1 - k) * 3;
      const top = c.s === 2 && c.j === 5; if (top && p > 0.82) c.rotation.y = PI * 2 * E.io(K.seg(p, 0.82, 0.96)); });
    clicks.forEach((r, s) => { let last = null; coins.forEach((c) => { if (c.s === s && p >= c.a + 0.07 && p < c.a + 0.2) last = c; }); if (last) { r.position.set(XS[s], H + last.j * H, 0); r.at(K.seg(p, last.a + 0.07, last.a + 0.2)); } else r.at(-1); });
    glint.at(K.seg(p, 0.84, 0.98), [0.08, 0.15, 0.06], [0.18, 0.0, 0.06]); tw.position.set(0.15, 0.17, 0.05); tw.material.opacity = K.bump(p, 0.86, 1); tw.material.rotation = t;
  } };
} });

})();
