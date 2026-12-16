// explainer-gl-ideas-10.js: new ideas 71-75: dial, slider, cookie, planet, umbrella.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';
const ringN = (K, c, o = {}) => { const { T } = K; const m = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 96), new T.MeshBasicMaterial({ name: 'ring', color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); if (o.flat) m.rotation.x = -PI / 2; if (o.at) m.position.set(o.at[0], o.at[1], o.at[2] || 0); m.at = (k) => { const vis = k > 0 && k < 1; m.visible = vis; if (!vis) return; m.scale.setScalar(K.lerp(o.r0 || 0.05, o.r1 || 0.3, K.E.out(k))); m.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; m.at(-1); return m; };
const chips = (K, o) => K.bits(Object.assign({ n: 12, seed: 5, geo: new K.T.OctahedronGeometry(1, 0), mat: [K.M.gloss(0xffd24a, { roughness: 0.15, metalness: 0.3, emissive: new K.T.Color(0xffb800), emissiveIntensity: 0.5 }), K.M.gloss(0xffffff, { roughness: 0.1, emissive: new K.T.Color(0xffffff), emissiveIntensity: 0.3 })], v: 0.8, spread: 1.2, g: -1.6, size: 0.014, life: 0.8, spin: 10 }, o));
const starShape = (T, ro, ri, n) => { const pts = []; for (let i = 0; i < n * 2; i++) { const a = PI / 2 + (i * PI) / n, r = i % 2 ? ri : ro; pts.push([r * Math.cos(a), r * Math.sin(a)]); } return poly(T, pts); };

// Dial: an aluminium knob on a dark amp panel with a ring of level LEDs. It spins back to zero, then clicks up detent by
// detent past the sweet spot (the top LEDs go red: too much), backs down four clicks, and locks on the sweet spot: that LED
// flares gold, a ring pulses and chips fly. Tune a parameter: too low, too high, just right.
def('dial', { name: 'Dial', group: 'idea', dur: 3, emotion: 'turns, ticks', fit: [0.3, 0.22, 0.08], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.22, N = 14, SW = 10, RD = 0.152;
  const panel = K.mesh(K.box(0.46, 0.42, 0.045, 0.04), M.gloss(0x22262c, { roughness: 0.32, clearcoat: 0.5 }), 'panel', [0, 0.21, -0.03]);
  const tick = K.canvasTex(512, 512, (g, w, h) => { g.clearRect(0, 0, w, h); const c = w / 2; g.strokeStyle = 'rgba(235,238,242,0.75)'; g.lineCap = 'round'; for (let i = 0; i <= N; i++) { const ph = ((-135 + (270 * i) / N) * PI) / 180, r0 = c * 0.86, r1 = c * (i % 7 === 0 ? 0.98 : 0.93); g.lineWidth = i % 7 === 0 ? 7 : 4; g.beginPath(); g.moveTo(c + r0 * Math.sin(ph), c - r0 * Math.cos(ph)); g.lineTo(c + r1 * Math.sin(ph), c - r1 * Math.cos(ph)); g.stroke(); } g.fillStyle = 'rgba(235,238,242,0.8)'; g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; g.fillText('MIN', c - c * 0.6, c + c * 0.8); g.fillText('MAX', c + c * 0.6, c + c * 0.8); });
  const ticks = K.mesh(new T.PlaneGeometry(0.4, 0.4), new T.MeshBasicMaterial({ name: 'scale', map: tick, transparent: true, depthWrite: false }), 'scale', [0, CY, -0.0068]);
  const offC = new T.Color(0x000000), cLo = new T.Color(0x2fd27a), cHi = new T.Color(0xf2b705), cRed = new T.Color(0xff4a3d), cGold = new T.Color(0xffd24a), dotG = new T.CylinderGeometry(0.0105, 0.0105, 0.008, 20).rotateX(PI / 2);
  const dots = [];
  for (let i = 0; i < N; i++) { const ph = ((-135 + (270 * (i + 0.5)) / N) * PI) / 180, m = M.emit(0x000000, 1, 0x3a3f47), d = K.mesh(dotG, m, 'level-led', [RD * Math.sin(ph), CY + RD * Math.cos(ph), -0.004]); d.m = m; d.on = i < SW ? new T.Color().lerpColors(cLo, cHi, i / (SW - 1)) : cRed; dots.push(d); }
  const kg = new T.CylinderGeometry(0.085, 0.09, 0.07, 120, 2, false).rotateX(PI / 2), ka = kg.attributes.position;
  for (let i = 0; i < ka.count; i++) { const x = ka.getX(i), y = ka.getY(i), r = Math.hypot(x, y); if (r < 1e-6) continue; const f = 1 - 0.045 * Math.pow(Math.max(0, Math.cos(Math.atan2(y, x) * 30)), 2); ka.setXY(i, x * f, y * f); }
  kg.computeVertexNormals();
  const ktex = K.canvasTex(256, 256, (g, w, h) => { const c = w / 2; g.fillStyle = '#d2d7de'; g.fillRect(0, 0, w, h); for (let r = 3; r < c; r += 2) { const v = 196 + ((r * 37) % 46); g.strokeStyle = 'rgb(' + v + ',' + (v + 4) + ',' + Math.min(255, v + 10) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, r, 0, PI * 2); g.stroke(); } g.fillStyle = '#ff6a2a'; g.fillRect(c - 7, 22, 14, 74); });
  const knob = K.grp('knob', [K.mesh(kg, M.metal(0xd6dce4, 0.3), 'knob'), K.mesh(new T.CircleGeometry(0.079, 72), M.metal(0xffffff, 0.32, { map: ktex }), 'knob-face', [0, 0, 0.0352])], [0, CY, 0]);
  const skirt = K.mesh(new T.CylinderGeometry(0.101, 0.105, 0.012, 64).rotateX(PI / 2), M.gloss(0x15181c, { roughness: 0.25 }), 'skirt', [0, CY, -0.002]);
  const sd = dots[SW - 1].position;
  const ring = ringN(K, 0xffd24a, { r0: 0.1, r1: 0.3, op: 0.6, at: [0, CY, 0.02] });
  const ch = chips(K, { n: 12, seed: 47, at: [sd.x, sd.y, 0.02], dir: [0.4, 1, 0.6], v: 0.7, spread: 1.1, size: 0.012, life: 0.7 });
  const gl = K.sweep(0xffffff, 0.2);
  const root = K.grp('dial', [panel, ticks, ...dots, skirt, knob, ring, ch, gl]);
  const stepTo = (n0, n1, a, b, p) => { const k = K.seg(p, a, b), st = Math.abs(n1 - n0); if (k >= 1) return [n1, 1]; const x = k * st, i = Math.min(st - 1, Math.floor(x)), f = E.out(Math.min(1, (x - i) * 2.2)); return [n0 + Math.sign(n1 - n0) * (i + f), f]; };
  const val = (p) => { if (p < 0.04) return [SW, 1]; if (p < 0.13) return [SW * (1 - E.io(K.seg(p, 0.04, 0.12))), 1]; if (p < 0.35) return stepTo(0, N, 0.14, 0.34, p); if (p < 0.47) return stepTo(N, SW, 0.36, 0.46, p); return [SW, 1]; };
  return { root, update(t, p) {
    const [v, f] = val(p), clicking = (p >= 0.14 && p < 0.34) || (p >= 0.36 && p < 0.46);
    knob.rotation.z = -((-135 + (270 * v) / N) * PI) / 180;
    const lock = K.bump(p, 0.45, 0.52); knob.position.z = -0.003 * (clicking ? 1 - f : 0) - 0.007 * lock;
    dots.forEach((d, i) => { const lv = Math.max(0, Math.min(1, v - i)); d.m.emissive.copy(d.on).multiplyScalar(1.6 * lv); if (i === SW - 1) { const gk = K.bump(p, 0.46, 0.78); if (gk > 0) d.m.emissive.lerp(cGold, gk).multiplyScalar(1 + 1.2 * gk); d.scale.setScalar(1 + 0.5 * gk); } });
    ring.at(K.seg(p, 0.46, 0.66)); ch.at((p - 0.46) * 3);
    gl.at(K.seg(p, 0.62, 0.82), [-0.06, CY + 0.07, 0.05], [0.06, CY - 0.07, 0.05]);
  } };
} });

// Slider: a UI slider on a card. The knob is grabbed (it lifts and swells), dragged down to 20, swept up to 92, then let go
// to spring back past and settle on 60; the blue fill and the value bubble follow it, and when it settles a ring pops,
// chips fly and a glint runs along the fill
def('slider', { name: 'Slider', group: 'idea', dur: 3, emotion: 'knob slides', fit: [0.37, 0.25, 0.08], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.24, L = 0.46, X0 = -L / 2, REST = 0.6;
  const card = K.mesh(K.box(0.62, 0.3, 0.03, 0.06), M.gloss(0xfbf8f1, { roughness: 0.22 }), 'card', [0, CY + 0.02, -0.04]);
  const rim = K.mesh(K.box(0.645, 0.325, 0.02, 0.07), M.gloss(0x2f6fe0, { roughness: 0.25 }), 'card-rim', [0, CY + 0.02, -0.052]);
  const railM = M.gloss(0xd0d6de, { roughness: 0.25 }), fillM = M.gloss(0x2f6fe0, { roughness: 0.16, emissive: new T.Color(0x4aa3ff), emissiveIntensity: 0 });
  const cylX = (r, len) => new T.CylinderGeometry(r, r, len, 24).rotateZ(PI / 2);
  const rail = K.mesh(cylX(0.012, L), railM, 'rail', [0, CY, 0]), caps = [X0, -X0].map((x) => K.mesh(new T.SphereGeometry(0.012, 20, 14), railM, 'rail-end', [x, CY, 0]));
  const fill = K.mesh(cylX(0.0145, 1).translate(0.5, 0, 0), fillM, 'fill', [X0, CY, 0]), fcap = K.mesh(new T.SphereGeometry(0.0145, 20, 14), fillM, 'fill-end', [X0, CY, 0]);
  const tickM = M.gloss(0xa9b1bd, { roughness: 0.3 }), ticks = [0, 1, 2, 3, 4].map((i) => K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.022, 10), tickM, 'tick', [X0 + (i * L) / 4, CY - 0.045, 0]));
  const knob = K.grp('knob', [K.mesh(new T.CylinderGeometry(0.042, 0.042, 0.036, 48).rotateX(PI / 2), M.gloss(0xffffff, { roughness: 0.12 }), 'knob'), K.mesh(new T.TorusGeometry(0.042, 0.0068, 12, 48), M.gloss(0x2f6fe0, { roughness: 0.16 }), 'knob-ring'), K.mesh(new T.CircleGeometry(0.012, 24), M.emit(0x4aa3ff, 0.8, 0x2f6fe0), 'knob-dot', [0, 0, 0.0185])]);
  const btex = K.canvasTex(256, 160, () => {});
  const bubM = M.gloss(0x1b2440, { roughness: 0.25 });
  const bubble = K.grp('value-bubble', [K.mesh(K.box(0.11, 0.068, 0.022, 0.018), bubM, 'bubble'), K.mesh(new T.ConeGeometry(0.014, 0.02, 3).rotateZ(PI), bubM, 'bubble-tip', [0, -0.041, 0], null, [1, 1, 0.6]), K.mesh(new T.PlaneGeometry(0.1, 0.0625), new T.MeshBasicMaterial({ name: 'bubble-text', map: btex, transparent: true, depthWrite: false }), 'bubble-text', [0, 0.001, 0.0115])]);
  let shown = -1;
  const ring = ringN(K, 0x2f6fe0, { r0: 0.04, r1: 0.2, op: 0.6 }), ch = chips(K, { n: 12, seed: 52, at: [X0 + L * REST, CY + 0.03, 0.02], dir: [0, 1, 0.5], v: 0.7, spread: 1.2, size: 0.012, life: 0.7 });
  const gl = K.star(0xffffff, 0.12, 0);
  const root = K.grp('slider', [rim, card, rail, ...caps, fill, fcap, ...ticks, knob, bubble, ring, ch, gl]);
  const val = (p) => { if (p < 0.1) return REST; if (p < 0.27) return K.lerp(REST, 0.2, E.io(K.seg(p, 0.1, 0.26))); if (p < 0.46) return K.lerp(0.2, 0.92, E.io(K.seg(p, 0.28, 0.44))); return K.lerp(0.92, REST, E.back(K.seg(p, 0.46, 0.58), 1.6)); };
  return { root, update(t, p) {
    const f = val(p), x = X0 + L * f, grab = E.out(K.seg(p, 0.04, 0.1)) * (1 - E.out(K.seg(p, 0.46, 0.52))), set = K.bump(p, 0.57, 0.64);
    fill.scale.x = Math.max(0.001, L * f);
    knob.position.set(x, CY, 0.012 * grab); knob.scale.set(1 + 0.12 * grab + 0.08 * set, 1 + 0.12 * grab - 0.06 * set, 1);
    const n = Math.round(f * 100); if (n !== shown) { shown = n; btex.redraw((g, w, h) => { g.fillStyle = '#ffffff'; g.font = '800 104px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 6); }); }
    bubble.position.set(x, CY + 0.088 + 0.012 * grab, 0.012); bubble.scale.setScalar(1 + 0.15 * grab);
    fillM.emissiveIntensity = 0.45 * K.bump(p, 0.56, 0.8);
    ring.position.set(X0 + L * REST, CY, 0.02); ring.at(K.seg(p, 0.58, 0.76)); ch.at((p - 0.58) * 3);
    const gk = K.seg(p, 0.66, 0.84); gl.visible = gk > 0 && gk < 1; gl.position.set(X0 + L * REST * gk, CY + 0.01, 0.02); gl.material.opacity = Math.sin(PI * gk); gl.material.rotation = gk * 2;
  } };
} });

// Cookie: a chocolate-chip cookie leans in and CHOMP: a scalloped bite vanishes, crumbs and chips fly, the cookie jolts.
// Then the cache serves it again: the missing piece glows back into place with gold sparkles and a ring, whole once more
def('cookie', { name: 'Cookie', group: 'idea', dur: 3.2, emotion: 'bite, crumbs', fit: [0.3, 0.28, 0.08], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.28, R0 = 0.15, NA = 180, BA = 0.6, BC = [0.168 * Math.cos(BA), 0.168 * Math.sin(BA)], RB = 0.085, TH = 0.046;
  const rO = (a) => R0 * (1 + 0.022 * Math.sin(5 * a + 0.4) + 0.014 * Math.sin(9 * a + 1.3) + 0.008 * Math.sin(17 * a));
  const rB = (a) => { const ux = Math.cos(a), uy = Math.sin(a), ub = ux * BC[0] + uy * BC[1], disc = ub * ub - (BC[0] * BC[0] + BC[1] * BC[1]) + RB * RB, r = rO(a); if (disc < 0) return r; const tn = ub - Math.sqrt(disc); if (tn <= 0 || tn >= r) return r; const da = Math.atan2(Math.sin(a - BA), Math.cos(a - BA)), w = Math.min(1, (r - tn) / 0.02); return tn - 0.007 * w * Math.pow(Math.abs(Math.sin(da * 16)), 0.6); };
  const ang = (i) => (i / NA) * PI * 2, pt = (fn, i) => { const a = ang(i), r = fn(a); return [r * Math.cos(a), r * Math.sin(a)]; };
  const whole = [], bitten = []; for (let i = 0; i < NA; i++) { whole.push(pt(rO, i)); bitten.push(pt(rB, i)); }
  const inBite = []; for (let i = 0; i < NA; i++) if (rB(ang(i)) < rO(ang(i)) - 1e-6) inBite.push(i);
  const i0 = inBite[0] - 1, i1 = inBite[inBite.length - 1] + 1, piece = [];
  for (let i = i0; i <= i1; i++) piece.push(pt(rO, i)); for (let i = i1 - 1; i > i0; i--) piece.push(pt(rB, i));
  let pcx = 0, pcy = 0; piece.forEach(([x, y]) => { pcx += x; pcy += y; }); pcx /= piece.length; pcy /= piece.length;
  const rr = K.rng(13);
  const tex = K.canvasTex(256, 256, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, '#e9b56c'); gr.addColorStop(0.75, '#d9994f'); gr.addColorStop(1, '#b8742f'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = rr() < 0.6 ? 'rgba(150,90,35,0.35)' : 'rgba(255,230,170,0.35)'; g.beginPath(); g.arc(rr() * w, rr() * h, 0.8 + 2.2 * rr(), 0, PI * 2); g.fill(); } });
  tex.repeat.set(1 / 0.34, 1 / 0.34); tex.offset.set(0.5, 0.5);
  const doughM = M.gloss(0xffffff, { map: tex, roughness: 0.55, clearcoat: 0.25 });
  const pieceM = M.gloss(0xffffff, { map: tex, roughness: 0.55, clearcoat: 0.25, emissive: new T.Color(0xffc24a), emissiveIntensity: 0 });
  const wholeMesh = K.mesh(extKeep(K, poly(T, whole), TH, 0.014, 4, 8), doughM, 'cookie');
  const bitMesh = K.mesh(extKeep(K, poly(T, bitten), TH, 0.014, 4, 8), doughM, 'cookie-bitten');
  const pg = extKeep(K, poly(T, piece), TH, 0.014, 4, 8); pg.translate(-pcx, -pcy, 0);
  const pieceMesh = K.mesh(pg, pieceM, 'cookie-piece', [pcx, pcy, 0]);
  const chipM = M.gloss(0x3b2314, { roughness: 0.25 }), chipG = new T.DodecahedronGeometry(0.016, 0), chipsC = [];
  for (let i = 0; i < 13; i++) { const a = rr() * PI * 2, r = 0.02 + 0.105 * Math.sqrt(rr()), x = r * Math.cos(a), y = r * Math.sin(a); const m = K.mesh(chipG, chipM, 'choc-chip', [x, y, TH / 2 + 0.002], [rr() * 3, rr() * 3, rr() * 3], [1 + 0.3 * rr(), 1 + 0.3 * rr(), 0.55]); m.bite = Math.hypot(x - BC[0], y - BC[1]) < RB + 0.012; chipsC.push(m); }
  const cookie = K.grp('cookie', [wholeMesh, bitMesh, pieceMesh, ...chipsC]);
  const holder = K.grp('cookie-holder', [cookie], [0, CY, 0]);
  const bx = BC[0] * 0.78, by = BC[1] * 0.78;
  const crumbs = K.bits({ n: 18, seed: 27, geo: new T.DodecahedronGeometry(1, 0), mat: [M.gloss(0xd9994f, { roughness: 0.5 }), M.gloss(0x3b2314, { roughness: 0.3 })], v: 0.9, spread: 1.1, g: -3, size: 0.011, life: 0.8, spin: 12, at: [bx, CY + by, 0.02], dir: [0.8, 0.6, 0.4], floor: 0.006 });
  const dust = K.puff({ n: 5, seed: 6, c: 0xe2b984, size: 0.08, up: 0.06, w: 0.25, life: 0.5, op: 0.45, at: [bx, CY + by, 0.02] });
  const glowS = soft(K, 0xffd27a, 0.22, 0); glowS.position.set(pcx, CY + pcy, 0.04);
  const ring = ringN(K, 0xf2b705, { r0: 0.1, r1: 0.32, op: 0.55, at: [0, CY, -0.01] }), sp = chips(K, { n: 12, seed: 64, at: [pcx, CY + pcy, 0.03], dir: [0.5, 1, 0.5], v: 0.7, spread: 1.3, size: 0.012, life: 0.7 });
  const gl = K.sweep(0xffffff, 0.22);
  const root = K.grp('cookie-root', [holder, crumbs, dust, glowS, ring, sp, gl]);
  const BITE = 0.32, BACK = 0.72;
  return { root, update(t, p, v) {
    const bitten = p >= BITE && p < BACK; wholeMesh.visible = !bitten; bitMesh.visible = bitten;
    const g = E.back(K.seg(p, 0.54, 0.7), 1.8); pieceMesh.visible = bitten && g > 0.002; pieceMesh.scale.setScalar(Math.max(0.001, g)); pieceM.emissiveIntensity = 0.9 * K.bump(p, 0.54, 0.8) + (p >= BACK ? 0 : 0);
    chipsC.forEach((m) => { m.visible = !m.bite || !bitten || g > 0.9; });
    const lean = K.bump(p, 0.08, BITE), chomp = K.bump(p, BITE - 0.005, BITE + 0.06);
    holder.rotation.set(0.25 * lean, -0.15 * lean, 0.12 * K.wob(p, BITE, 0.52, 2.5)); holder.scale.set(1 + 0.05 * lean - 0.06 * chomp, 1 + 0.05 * lean + 0.04 * chomp, 1);
    holder.position.y = CY + 0.03 * K.bump(p, 0.74, 0.86);
    if (chomp > 0.2) v.shake = [0.008 * chomp * Math.sin(t * 90), 0.004 * chomp];
    crumbs.at((p - BITE) * 3.2); dust.at((p - BITE) * 3.2);
    glowS.material.opacity = 0.85 * K.bump(p, 0.54, 0.76); ring.at(K.seg(p, 0.68, 0.88)); sp.at((p - 0.6) * 3);
    gl.at(K.seg(p, 0.8, 0.96), [-0.14, CY + 0.1, 0.06], [0.14, CY - 0.1, 0.06]);
  } };
} });

// Planet: a ringed planet with a cratered moon. The moon pulls back, then whips once round its tilted orbit, passing behind
// the planet and out again with a short trail, while the rings and the banded planet turn; when the moon is home the rings
// pulse, the planet breathes and gold stars twinkle
def('planet', { name: 'Planet', group: 'idea', dur: 3.4, emotion: 'ring orbits', fit: [0.36, 0.3, 0.12], yaw: -0.2, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.3, PR = 0.13, RO = 0.31;
  const bands = K.canvasTex(512, 256, (g, w, h) => { const cols = ['#f3d2a2', '#e8b27a', '#f6e2c0', '#d9935c', '#f0c99a', '#c97b4a', '#f3d9b0', '#e2a46c', '#f6e6c8'], r = K.rng(4); let y = 0; while (y < h) { const bh = 10 + 26 * r(); g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(0, y, w, bh + 1); y += bh; } g.globalAlpha = 0.25; for (let i = 0; i < 30; i++) { g.fillStyle = r() < 0.5 ? '#ffffff' : '#a85f34'; g.fillRect(0, r() * h, w, 1 + 2 * r()); } g.globalAlpha = 1; g.fillStyle = 'rgba(200,90,50,0.55)'; g.beginPath(); g.ellipse(w * 0.62, h * 0.62, 26, 12, 0, 0, PI * 2); g.fill(); });
  const planet = K.mesh(new T.SphereGeometry(PR, 64, 48), M.gloss(0xffffff, { map: bands, roughness: 0.45, clearcoat: 0.5 }), 'planet');
  const rtex = K.canvasTex(512, 512, (g, w, h) => { const c = w / 2, r = K.rng(9); for (let rad = c * 0.6; rad < c; rad += 2) { const k = (rad - c * 0.6) / (c * 0.4), a = 0.45 + 0.35 * Math.sin(k * 9.5) * Math.sin(k * 3.1 + 1) + 0.2 * r() - (k > 0.62 && k < 0.68 ? 0.4 : 0); g.strokeStyle = 'rgba(' + Math.round(205 + 30 * r()) + ',' + Math.round(165 + 30 * r()) + ',' + Math.round(120 + 30 * r()) + ',' + Math.max(0.06, Math.min(0.95, a)).toFixed(2) + ')'; g.lineWidth = 2.4; g.beginPath(); g.arc(c, c, rad, 0, PI * 2); g.stroke(); } });
  const ringM = new T.MeshStandardMaterial({ name: 'ring', map: rtex, transparent: true, side: T.DoubleSide, roughness: 0.5, depthWrite: false });
  const rocks = []; const rr = K.rng(30); for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2 + rr() * 0.4, rad = PR * (1.45 + 0.6 * rr()); rocks.push(K.mesh(new T.DodecahedronGeometry(0.008 + 0.006 * rr(), 0), M.gloss(0xcdb79a, { roughness: 0.5 }), 'ring-rock', [rad * Math.cos(a), rad * Math.sin(a), 0], [rr() * 3, rr() * 3, 0])); }
  const spin = K.grp('ring-spin', [K.mesh(new T.RingGeometry(PR * 1.3, PR * 2.15, 128, 1), ringM, 'rings'), ...rocks]);
  const ringG = K.grp('ring-plane', [spin]); ringG.rotation.set(-PI / 2 + 0.42, 0, 0.3);
  const body = K.grp('planet-body', [planet]); body.rotation.z = 0.3;
  const moonTex = K.canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#c9ccd2'; g.fillRect(0, 0, w, h); const r = K.rng(21); for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(90,95,105,' + (0.2 + 0.35 * r()).toFixed(2) + ')'; g.beginPath(); g.arc(r() * w, r() * h, 2 + 8 * r(), 0, PI * 2); g.fill(); } });
  const moonM = M.gloss(0xffffff, { map: moonTex, roughness: 0.6, clearcoat: 0.2 }), moon = K.mesh(new T.SphereGeometry(0.034, 32, 24), moonM, 'moon');
  const trail = [0, 1, 2, 3, 4].map((i) => K.mesh(new T.SphereGeometry(0.03 * (1 - i * 0.17), 16, 12), new T.MeshBasicMaterial({ name: 'trail', color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false }), 'moon-trail'));
  const orbitLine = K.mesh(new T.TorusGeometry(RO, 0.0024, 6, 160).rotateX(PI / 2), new T.MeshBasicMaterial({ name: 'orbit', color: 0xb08a5a, transparent: true, opacity: 0.4, depthWrite: false }), 'orbit-line');
  const orbitG = K.grp('orbit', [orbitLine, moon, ...trail]); orbitG.rotation.set(0.3, 0, -0.16);
  const halo = soft(K, 0xffd2a0, 0.5, 0.35); halo.position.set(0, 0, -0.08);
  const stars = [[-0.27, 0.2, -0.05, 0.026], [0.28, 0.17, -0.05, 0.02], [0.2, -0.2, 0.02, 0.016]].map(([x, y, z, s]) => K.mesh(K.ext(starShape(T, s, s * 0.42, 4), 0.008, 0.002, 2, 4), M.gloss(0xffc93c, { roughness: 0.15, metalness: 0.3, emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), 'star', [x, y, z]));
  const pulse = ringN(K, 0xe8b27a, { r0: 0.2, r1: 0.46, op: 0.5 });
  const gl = K.sweep(0xffffff, 0.2);
  const sys = K.grp('planet-system', [halo, body, ringG, orbitG, ...stars, pulse, gl], [0, CY, 0]);
  const root = K.grp('planet-root', [sys]);
  const A0 = PI / 2 + 0.5, pos = (a, out) => out.set(RO * Math.cos(a), 0, RO * Math.sin(a));
  return { root, update(t, p) {
    const a = A0 + 0.18 * K.bump(p, 0, 0.12) - 2 * PI * E.io(K.seg(p, 0.1, 0.7)), spd = K.bump(p, 0.1, 0.7);
    pos(a, moon.position); moon.rotation.y = -a;
    trail.forEach((m, i) => { pos(a + (i + 1) * 0.09 * spd, m.position); m.material.opacity = 0.55 * spd * (1 - i * 0.18); m.visible = spd > 0.05; });
    spin.rotation.z = 2.4 * E.io(K.seg(p, 0.05, 0.8)) + 0.12 * t; planet.rotation.y = 1.4 * E.io(K.seg(p, 0.05, 0.85)) + 0.08 * t;
    const home = K.bump(p, 0.68, 0.84); body.scale.setScalar(1 + 0.05 * home); pulse.rotation.y = 0; pulse.at(K.seg(p, 0.7, 0.92));
    stars.forEach((s, i) => { const tw = K.bump(p, 0.7 + 0.05 * i, 0.86 + 0.05 * i); s.scale.setScalar(1 + 0.6 * tw); s.rotation.z = 0.6 * tw + 0.2 * Math.sin(t + i); });
    halo.material.opacity = 0.35 + 0.25 * home;
    gl.at(K.seg(p, 0.76, 0.92), [-0.1, 0.1, 0.14], [0.1, -0.08, 0.14]);
  } };
} });

// Umbrella: the umbrella folds shut and a rain cloud rolls in; drops fall and splash on the ground. Then it pops open with
// an overshoot and a ring at the hem: now every drop bounces off the canopy with a little splash while the ground beneath
// stays dry; the cloud drifts away and the umbrella gives a happy twirl
def('umbrella', { name: 'Umbrella', group: 'idea', dur: 3.4, emotion: 'opens, rain bounces off', fit: [0.42, 0.37, 0.08], yaw: -0.25, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const TOPY = 0.5, RS = 0.3, THT = 1.0, Yc = TOPY - RS, RE = RS * Math.sin(THT), DUR = 3.4, G = 2.2, Y0 = 0.63;
  const canG = new T.SphereGeometry(RS, 128, 18, 0, PI * 2, 0, THT), pa = canG.attributes.position, cols = [], cR = new T.Color(0xd93a2b), cW = new T.Color(0xf6f1e8);
  for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), q = Math.abs(Math.sin(4 * a)), f = 1 - 0.05 * q * (r / RE); pa.setXYZ(i, x * f, y + 0.03 * q * Math.pow(r / RE, 4), z * f); const c = Math.floor(((a + PI) / (2 * PI)) * 8 + 0.5) % 2 ? cR : cW; cols.push(c.r, c.g, c.b); }
  canG.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); canG.computeVertexNormals();
  const chrome = M.metal(0xdfe4ea, 0.2);
  const tips = []; for (let k = 0; k < 8; k++) { const a = (k * PI) / 4; tips.push(K.mesh(new T.SphereGeometry(0.0085, 12, 10), chrome, 'rib-tip', [RE * Math.cos(a), RS * Math.cos(THT), RE * Math.sin(a)])); }
  const canopy = K.grp('canopy', [K.mesh(canG, M.gloss(0xffffff, { vertexColors: true, roughness: 0.3, sheen: 0.4, side: T.DoubleSide }), 'canopy', [0, -RS, 0]), ...tips.map((m) => { m.position.y -= RS; return m; })], [0, TOPY, 0]);
  const finial = K.grp('finial', [K.mesh(new T.CylinderGeometry(0.006, 0.009, 0.03, 12).translate(0, 0.015, 0), chrome, 'finial'), K.mesh(new T.SphereGeometry(0.011, 14, 10), chrome, 'finial-ball', [0, 0.032, 0])], [0, TOPY, 0]);
  const shaft = K.mesh(new T.CylinderGeometry(0.0065, 0.0065, TOPY - 0.1, 12).translate(0, (TOPY - 0.1) / 2 + 0.1, 0), chrome, 'shaft');
  const handle = K.mesh(K.tube([[0, 0.11, 0], [0, 0.06, 0], [0.01, 0.03, 0], [0.04, 0.022, 0], [0.065, 0.04, 0], [0.068, 0.065, 0]], 0.011, 40, 10), M.gloss(0x5a3418, { roughness: 0.3 }), 'handle');
  const brella = K.grp('umbrella', [canopy, finial, shaft, handle]);
  const cloudM = M.gloss(0x8fa3bf, { roughness: 0.4 });
  const cloud = K.grp('rain-cloud', [[0, 0, 0, 0.07], [-0.075, -0.014, 0, 0.055], [0.08, -0.012, 0, 0.058], [0.03, 0.038, -0.01, 0.055], [-0.035, 0.032, 0.01, 0.05]].map(([x, y, z, r]) => K.mesh(new T.SphereGeometry(r, 28, 20), cloudM, 'cloud-puff', [x, y, z])), [0, Y0 + 0.05, -0.02]);
  const dropG = new T.SphereGeometry(0.0085, 12, 10), dropM = M.gloss(0x4a9cff, { roughness: 0.05 }), rr = K.rng(77), drops = [];
  const openAt = (q) => (q < 0.1 ? 1 - E.in(K.seg(q, 0, 0.1)) : E.back(K.seg(q, 0.32, 0.42), 2.2));
  for (let i = 0; i < 16; i++) {
    const m = K.mesh(dropG, dropM, 'raindrop', null, null, [1, 1.8, 1]); m.s = 0.12 + i * 0.042; m.x = (rr() - 0.5) * 0.42; m.z = (rr() - 0.5) * 0.2;
    const rad = Math.hypot(m.x, m.z), tc = Math.sqrt((2 * (Y0 - (Yc + Math.sqrt(Math.max(0, RS * RS - rad * rad))))) / G);
    m.canopy = rad < RE * 0.97 && openAt(m.s + tc / DUR) > 0.9; m.ys = m.canopy ? Yc + Math.sqrt(RS * RS - rad * rad) : 0.006; m.th = Math.sqrt((2 * (Y0 - m.ys)) / G);
    m.u = rad > 1e-3 ? [m.x / rad, m.z / rad] : [1, 0];
    m.ring = ringN(K, 0x4a9cff, { r0: 0.006, r1: m.canopy ? 0.04 : 0.05, op: 0.75, flat: true, at: [m.x, m.ys + 0.002, m.z] }); drops.push(m);
  }
  const wetTex = K.canvasTex(256, 256, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.25, 'rgba(255,255,255,1)'); gr.addColorStop(0.8, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const wet = K.mesh(new T.PlaneGeometry(0.9, 0.9).rotateX(-PI / 2), new T.MeshBasicMaterial({ name: 'wet-ground', color: 0x5d7898, alphaMap: wetTex, transparent: true, opacity: 0, depthWrite: false }), 'wet-ground', [0, 0.003, 0]);
  const hemRing = ringN(K, 0xd93a2b, { r0: 0.2, r1: 0.42, op: 0.5, flat: true, at: [0, TOPY - RS * (1 - Math.cos(THT)), 0] });
  const root = K.grp('umbrella-root', [wet, brella, cloud, ...drops, ...drops.map((d) => d.ring), hemRing]);
  return { root, update(t, p, v) {
    const o = openAt(p); canopy.scale.set(K.lerp(0.14, 1, o), K.lerp(1.55, 1, Math.min(1, o)), K.lerp(0.14, 1, o));
    brella.position.y = -0.02 * K.bump(p, 0.02, 0.12) + 0.025 * K.bump(p, 0.31, 0.4); brella.rotation.y = 2 * PI * E.io(K.seg(p, 0.84, 0.98));
    const cl = E.back(K.seg(p, 0.03, 0.13), 1.8) * (1 - E.in(K.seg(p, 0.82, 0.92))); cloud.visible = cl > 0.002; cloud.scale.setScalar(Math.max(0.001, cl)); cloud.position.x = 0.03 * Math.sin(t * 0.9) + 0.25 * E.in(K.seg(p, 0.82, 0.92));
    drops.forEach((m) => { const tau = (p - m.s) * DUR; if (tau < 0) { m.visible = false; m.ring.at(-1); return; }
      if (tau < m.th) { m.visible = true; m.position.set(m.x, Y0 - 0.5 * G * tau * tau, m.z); m.scale.set(1, 1.8, 1); m.ring.at(-1); return; }
      const q = tau - m.th; m.ring.at(q / 0.32);
      if (m.canopy && q < 0.3) { m.visible = true; m.position.set(m.x + m.u[0] * 0.35 * q, m.ys + 0.5 * q - 0.5 * G * q * q, m.z + m.u[1] * 0.35 * q); m.scale.setScalar(Math.max(0.001, 1 - q / 0.3)); } else m.visible = false; });
    wet.material.opacity = 0.42 * K.seg(p, 0.15, 0.5) * (1 - K.seg(p, 0.9, 1));
    hemRing.at(K.seg(p, 0.38, 0.58));
    const pop = K.bump(p, 0.37, 0.44); if (pop > 0.2) v.shake = [0.004 * pop * Math.sin(t * 70), 0];
    if (v.shadow) v.shadow.scale.setScalar(0.55 + 0.45 * Math.min(1, o));
  } };
} });

})();
