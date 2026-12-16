// explainer-gl-ideas-5.js: new ideas 21-30: plug, toggle, button, tape, ruler, scissors, eraser, pencil, undo, refresh.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const poly = (T, pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const soft = (K, c, s, op) => { const m = new K.T.Sprite(new K.T.SpriteMaterial({ map: K.dotTex(), color: c, transparent: true, opacity: op, depthWrite: false })); m.scale.setScalar(s); m.name = 'soft'; return m; };
const SANS = '"Red Hat Display", "Arial Black", Arial, sans-serif';

// Plug: the plug draws back, pushes its prongs into the wall socket with a spark, the socket's light turns green and a
// pulse of power runs back along the cable
def('plug', { name: 'Plug', group: 'idea', dur: 2.8, emotion: 'slides in, spark', fit: [0.3, 0.3, 0.1], yaw: -0.55, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const wallM = M.gloss(0xf4f1ea, { roughness: 0.28 }), dark = M.gloss(0x1b1d22, { roughness: 0.3 }), chrome = M.metal(0xd6dce4, 0.2);
  const plate = K.grp('socket', [K.mesh(K.box(0.04, 0.24, 0.18, 0.02), wallM, 'socket-plate'), ...[-0.03, 0.03].map((z) => K.mesh(K.box(0.006, 0.05, 0.012, 0.002), dark, 'slot', [-0.0195, 0.01, z]))], [0.2, 0.36, 0]);
  const ledM = M.emit(0x2fd27a, 0, 0x111511), led = K.mesh(new T.SphereGeometry(0.008, 12, 8), ledM, 'power-led', [-0.022, -0.07, 0]); plate.add(led);
  const cableM = M.gloss(0x2a2d35, { roughness: 0.35 });
  const cpts = []; for (let i = 0; i <= 30; i++) { const u = i / 30; cpts.push([-0.05 - 0.22 * u, -0.25 * u * u, 0.03 * Math.sin(u * 4)]); }
  const cable = K.mesh(K.tube(cpts, 0.011, 80, 10), cableM, 'cable');
  const pulse = soft(K, 0x7dffa8, 0.04, 0);
  const plug = K.grp('plug', [K.mesh(K.box(0.1, 0.08, 0.07, 0.022), M.gloss(0xf2b705, { roughness: 0.2, clearcoat: 1 }), 'plug-body'), K.mesh(K.box(0.03, 0.06, 0.05, 0.012), M.gloss(0x2a2d35, { roughness: 0.3 }), 'strain-relief', [-0.06, 0, 0]), ...[-0.03, 0.03].map((z) => K.mesh(K.box(0.05, 0.03, 0.006, 0.002), chrome, 'prong', [0.07, 0.01, z])), cable, pulse]);
  const sparks = [0, 1, 2, 3, 4].map(() => soft(K, 0xffd24a, 0.02, 0));
  const star = K.star(0xffffff, 0.12, 0), ring = K.ring(0xffd24a, { flat: false, r0: 0.03, r1: 0.14, op: 0.8, at: [0.18, 0.37, 0] });
  ring.rotation.y = PI / 2;
  const root = K.grp('plug-root', [plate, plug, ...sparks, star, ring]);
  const IN = 0.065, cp = new T.Vector3(), curve = new T.CatmullRomCurve3(cpts.map((q) => new T.Vector3(...q)));
  return { root, update(t, p, v) {
    const back = E.out(K.seg(p, 0.04, 0.16)), push = E.in2(K.seg(p, 0.16, 0.3));
    const x = p < 0.16 ? IN - 0.08 * back - 0.12 : IN - 0.2 + 0.2 * push + 0.004 * K.bump(p, 0.3, 0.36);
    const xx = p < 0.04 ? IN - 0.12 * E.io(K.seg(p, 0, 0.04)) * 0 : x;
    plug.position.set(xx, 0.37, 0); plug.rotation.z = 0.04 * K.bump(p, 0.04, 0.2);
    const zap = K.bump(p, 0.29, 0.4); sparks.forEach((s, i) => { const a = i * 1.3 + 0.5; s.position.set(0.17 - 0.03 * zap * Math.abs(Math.cos(a)), 0.37 + 0.06 * zap * Math.sin(a), 0.06 * zap * Math.cos(a)); s.material.opacity = zap; });
    star.position.set(0.17, 0.4, 0.02); star.material.opacity = zap; star.material.rotation = t; ring.at(K.seg(p, 0.3, 0.46));
    ledM.emissiveIntensity = 2.4 * Math.max(K.seg(p, 0.34, 0.38), 1 - K.seg(p, 0, 0.05)) * (0.85 + 0.15 * Math.sin(t * 4));
    const pk = K.seg(p, 0.38, 0.7); curve.getPointAt(Math.min(0.999, pk), cp); pulse.position.copy(cp); pulse.material.opacity = 0.9 * Math.sin(PI * pk);
    if (zap > 0.4) v.shake = [0.003 * zap * Math.sin(t * 90), 0];
  } };
} });

// Toggle: the switch flips off, waits a beat, then snaps on: the knob slides across with a bounce, the track fills
// green from the knob outward, glows, and a ring pops
def('toggle', { name: 'Toggle', group: 'idea', dur: 2.6, emotion: 'flips on, glows', fit: [0.34, 0.36, 0.1], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const W = 0.44, Hh = 0.2, s = new T.Shape(); s.absarc(-W / 2 + Hh / 2, 0, Hh / 2, PI / 2, PI * 1.5, false); s.absarc(W / 2 - Hh / 2, 0, Hh / 2, -PI / 2, PI / 2, false); s.closePath();
  const trackM = M.gloss(0x9aa3ae, { roughness: 0.2, clearcoat: 1, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 });
  const track = K.mesh(K.ext(s, 0.06, 0.02, 4, 32), trackM, 'track');
  const knob = K.grp('knob', [K.mesh(new T.SphereGeometry(0.082, 40, 28), M.gloss(0xffffff, { roughness: 0.15, clearcoat: 1 }), 'knob', [0, 0, 0], null, [1, 1, 0.75])]);
  const onTxt = K.mesh(new T.PlaneGeometry(0.12, 0.06), new T.MeshBasicMaterial({ name: 'on-label', map: K.label('ON', { w: 256, h: 128, size: 92, color: '#ffffff', weight: 900, font: SANS }), transparent: true, opacity: 0, depthWrite: false }), 'on-label', [-0.09, 0, 0.032]);
  const offTxt = K.mesh(new T.PlaneGeometry(0.12, 0.06), new T.MeshBasicMaterial({ name: 'off-label', map: K.label('OFF', { w: 256, h: 128, size: 80, color: '#ffffff', weight: 900, font: SANS }), transparent: true, opacity: 0, depthWrite: false }), 'off-label', [0.09, 0, 0.032]);
  const sw = K.grp('toggle', [track, onTxt, offTxt, knob], [0, 0.36, 0]);
  const glow = soft(K, 0x7dffa8, 0.6, 0); glow.position.set(0, 0.36, -0.06);
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.2, r1: 0.4, op: 0.7, at: [0, 0.36, -0.03] });
  const root = K.grp('toggle-root', [glow, sw, ring]);
  const grey = new T.Color(0x9aa3ae), green = new T.Color(0x22b864), KX = W / 2 - Hh / 2;
  return { root, update(t, p) {
    const off = E.io(K.seg(p, 0.04, 0.14)), on = E.back(K.seg(p, 0.32, 0.46), 2.2), st = p < 0.32 ? 1 - off : on;
    knob.position.set(-KX + 2 * KX * st, 0, 0.035); knob.scale.set(1 + 0.15 * K.bump(p, 0.32, 0.4) + 0.1 * K.bump(p, 0.04, 0.12), 1 - 0.08 * K.bump(p, 0.32, 0.4), 1);
    const c = Math.min(1, Math.max(0, st)); trackM.color.copy(grey).lerp(green, c); trackM.emissiveIntensity = 0.35 * K.bump(p, 0.42, 0.7);
    onTxt.material.opacity = c; offTxt.material.opacity = 1 - c;
    glow.material.opacity = 0.6 * K.bump(p, 0.4, 0.8) + 0.15 * c; ring.at(K.seg(p, 0.42, 0.62));
  } };
} });

// Big red button: it rises a little, gets slammed down, flashes red-hot, sends a shock ring across the housing with a
// burst of sparks, and springs back up still glowing
def('button', { name: 'Big red button', group: 'idea', dur: 2.6, emotion: 'pressed, glows', fit: [0.36, 0.14, 0.42], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const housing = K.mesh(K.lathe([0, 0, 0.24, 0, 0.25, 0.015, 0.23, 0.09, 0.19, 0.1, 0, 0.1], 64), M.gloss(0x24262d, { roughness: 0.25, clearcoat: 0.8 }), 'housing');
  const bezel = K.mesh(new T.TorusGeometry(0.165, 0.016, 16, 64), M.metal(0xe3e8ee, 0.2), 'bezel', [0, 0.1, 0], [PI / 2, 0, 0]);
  const redM = M.gloss(0xc8141c, { roughness: 0.12, clearcoat: 1, emissive: new T.Color(0xff2a2a), emissiveIntensity: 0 });
  const cap = K.grp('button', [K.mesh(new T.CylinderGeometry(0.15, 0.15, 0.05, 64), redM, 'button-skirt', [0, 0.025, 0]), K.mesh(new T.SphereGeometry(0.15, 64, 24, 0, PI * 2, 0, PI / 2), redM, 'button-dome', [0, 0.05, 0], null, [1, 0.45, 1])], [0, 0.1, 0]);
  const glow = soft(K, 0xff5a4a, 0.7, 0); glow.position.set(0, 0.2, 0);
  const wave = K.ring(0xff5a4a, { r0: 0.2, r1: 0.6, op: 0.75, at: [0, 0.01, 0] });
  const sparks = []; for (let i = 0; i < 10; i++) sparks.push(soft(K, i % 2 ? 0xffd24a : 0xff7a5a, 0.026, 0));
  const lamp = K.light(0xff4a3c, 0, 1.2, [0, 0.25, 0.1]);
  const root = K.grp('button-root', [housing, bezel, cap, glow, wave, ...sparks, lamp]);
  return { root, update(t, p, v) {
    const rise = K.bump(p, 0.04, 0.16), press = E.in2(K.seg(p, 0.16, 0.22)), rel = E.back(K.seg(p, 0.42, 0.56), 2.4);
    cap.position.y = 0.1 + 0.02 * rise - 0.04 * (p < 0.42 ? press : 1 - rel); cap.scale.set(1 + 0.04 * K.bump(p, 0.2, 0.3), 1 - 0.2 * K.bump(p, 0.2, 0.3), 1 + 0.04 * K.bump(p, 0.2, 0.3));
    const hot = K.seg(p, 0.21, 0.24) * (1 - 0.6 * K.seg(p, 0.5, 0.9)); redM.emissiveIntensity = 1.4 * hot * (0.85 + 0.15 * Math.sin(t * 6)); glow.material.opacity = 0.75 * hot; lamp.intensity = 2.4 * hot;
    wave.at(K.seg(p, 0.21, 0.5));
    const k = K.seg(p, 0.21, 0.55); sparks.forEach((s, i) => { const a = (i / 10) * PI * 2; s.position.set(Math.cos(a) * (0.17 + 0.25 * k), 0.12 + 0.18 * k - 0.3 * k * k, Math.sin(a) * (0.17 + 0.25 * k)); s.material.opacity = k > 0 && k < 1 ? 1 - k : 0; });
    const hit = K.bump(p, 0.2, 0.26); if (hit > 0.05) v.shake = [0.01 * hit * Math.sin(t * 90), 0.008 * hit];
  } };
} });

// Tape measure: the metal tape is pulled out with its hook leading, wobbles at full length, then snaps back into the
// case so hard the case jumps
def('tape', { name: 'Tape measure', group: 'idea', dur: 2.8, emotion: 'extends, snaps back', fit: [0.34, 0.2, 0.12], yaw: -0.3, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const yel = M.gloss(0xf2b705, { roughness: 0.2, clearcoat: 1 }), dark = M.gloss(0x24262d, { roughness: 0.3 }), chrome = M.metal(0xd6dce4, 0.22);
  const caseG = K.grp('case', [K.mesh(new T.CylinderGeometry(0.11, 0.11, 0.07, 48).rotateX(PI / 2), yel, 'case'), K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.074, 32).rotateX(PI / 2), dark, 'case-badge'), K.mesh(K.box(0.05, 0.03, 0.074, 0.008), dark, 'lock', [0.0, 0.11, 0]), K.mesh(K.box(0.08, 0.06, 0.07, 0.015), yel, 'case-mouth', [0.07, -0.07, 0])], [-0.18, 0.13, 0]);
  const ticks = K.canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#f7d54a'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1a17'; for (let i = 0; i <= 64; i++) { const x = (i / 64) * w, L = i % 8 === 0 ? 34 : i % 4 === 0 ? 24 : 14; g.fillRect(x, 0, 2, L); } g.font = '700 22px ' + K.FONT; for (let i = 1; i < 8; i++) g.fillText(String(i), (i / 8) * w + 4, 58); });
  ticks.wrapS = T.RepeatWrapping;
  const blade = K.mesh(new T.PlaneGeometry(1, 0.04), new T.MeshStandardMaterial({ name: 'tape-blade', map: ticks, metalness: 0.4, roughness: 0.3, side: T.DoubleSide }), 'tape-blade');
  const hook = K.mesh(K.box(0.008, 0.05, 0.05, 0.002), chrome, 'hook');
  const ring = K.ring(0xffffff, { flat: false, r0: 0.04, r1: 0.18, op: 0.7 });
  const root = K.grp('tape-root', [caseG, blade, hook, ring]);
  const MX = -0.08, MY = 0.065, UNIT = 0.4;
  return { root, update(t, p, v) {
    const out = E.out(K.seg(p, 0.06, 0.42)), snap = E.in2(K.seg(p, 0.62, 0.7)), L = 0.02 + 0.42 * out * (1 - snap);
    const wob = 0.012 * K.wob(p, 0.42, 0.62, 3);
    blade.scale.set(L, 1, 1); blade.position.set(MX + L / 2, MY + wob * 0.5, 0); blade.rotation.set(-1.25, 0, wob); ticks.repeat.set(L / UNIT, 1); ticks.offset.x = 0;
    hook.position.set(MX + L, MY + wob, 0);
    const jump = K.bump(p, 0.69, 0.82); caseG.position.set(-0.18 - 0.02 * jump, 0.13 + 0.05 * jump, 0); caseG.rotation.z = 0.25 * jump - 0.06 * K.bump(p, 0.06, 0.2);
    ring.position.set(MX, MY, 0.02); ring.at(K.seg(p, 0.69, 0.86));
    if (jump > 0.1) v.shake = [0.006 * jump * Math.sin(t * 90), 0.004 * jump];
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.2 * jump);
  } };
} });

// Ruler: a cursor slides along the ruler from 0 to 10, every centimetre tick lights as it passes, and the count above it
// ticks up; at 10 it bounces and both ends of the range glow
def('ruler', { name: 'Ruler', group: 'idea', dur: 3, emotion: 'ticks count along', fit: [0.33, 0.06, 0.62], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const L = 0.6, face = K.canvasTex(1024, 128, (g, w, h) => { g.fillStyle = '#fbf3df'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1a17'; for (let i = 0; i <= 100; i++) { const x = 40 + (i / 100) * (w - 80), Lt = i % 10 === 0 ? 52 : i % 5 === 0 ? 38 : 22; g.fillRect(x - 1, 0, 2, Lt); } g.font = '700 30px ' + K.FONT; g.textAlign = 'center'; for (let i = 0; i <= 10; i++) g.fillText(String(i), 40 + (i / 10) * (w - 80), 92); });
  const ruler = K.mesh(new T.BoxGeometry(L, 0.012, 0.09), [M.gloss(0xe8c98a), M.gloss(0xe8c98a), new T.MeshPhysicalMaterial({ name: 'ruler-face', map: face, roughness: 0.3, clearcoat: 0.8 }), M.gloss(0xe8c98a), M.gloss(0xe8c98a), M.gloss(0xe8c98a)], 'ruler', [0, 0.1, 0]);
  const X = (i) => -L / 2 + 0.0234 + (i / 10) * (L - 0.0469);
  const lights = []; for (let i = 0; i <= 10; i++) { const m = M.emit(0x2fd27a, 0, 0x2fd27a); lights.push(K.mesh(K.box(0.004, 0.003, 0.022, 0.001), m, 'tick-light', [X(i), 0.1075, -0.034])); }
  const cursor = K.grp('cursor', [K.mesh(new T.ConeGeometry(0.018, 0.035, 3), M.gloss(0xe5483d, { roughness: 0.2 }), 'cursor', [0, 0.02, 0], [PI, 0, 0]), K.mesh(K.box(0.003, 0.05, 0.003, 0.001), M.gloss(0xe5483d), 'cursor-line', [0, -0.012, 0])]);
  const nums = []; for (let i = 0; i <= 10; i++) nums.push(K.mesh(new T.PlaneGeometry(0.07, 0.05), new T.MeshBasicMaterial({ name: 'count', map: K.label(String(i), { w: 256, h: 180, size: 140, color: '#1f4fa3', weight: 900, font: SANS }), transparent: true, depthWrite: false }), 'count'));
  const brackets = [0, 10].map(() => soft(K, 0x7dffa8, 0.08, 0));
  const root = K.grp('ruler-root', [ruler, ...lights, cursor, ...nums, ...brackets]); root.position.y = -0.088;
  return { root, update(t, p) {
    const k = E.io(K.seg(p, 0.08, 0.8)), x = K.lerp(X(0), X(10), k), n = Math.round(k * 10);
    cursor.position.set(x, 0.135 + 0.01 * K.bump(p, 0.8, 0.9), -0.034);
    lights.forEach((m, i) => { const passed = K.seg(x, X(i) - 0.004, X(i) + 0.004); m.material.emissiveIntensity = 1.8 * passed * (p < 0.04 ? 1 - K.seg(p, 0, 0.04) : 1) + (p < 0.04 ? 1.8 * (1 - K.seg(p, 0, 0.04)) : 0); });
    nums.forEach((m, i) => { m.visible = i === n; m.position.set(x, 0.205, -0.034); m.scale.setScalar(1 + 0.25 * Math.max(0, 1 - Math.abs(k * 10 - n) * 4) * (p > 0.08 && p < 0.8 ? 1 : 0) + 0.2 * K.bump(p, 0.8, 0.92)); });
    brackets.forEach((b, i) => { b.position.set(i ? X(10) : X(0), 0.12, -0.034); b.material.opacity = 0.8 * K.bump(p, 0.8, 0.98); });
  } };
} });
// Scissors: the scissors open wide, SNIP through the hanging ribbon; the cut piece falls and flutters to the floor
// while the blades bounce open and snip once more for good measure
def('scissors', { name: 'Scissors', group: 'idea', dur: 2.8, emotion: 'snip', fit: [0.36, 0.33, 0.08], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const steel = M.metal(0xdfe4ea, 0.22), screw = M.metal(C.gold, 0.2);
  const bladeShape = poly(T, [[-0.02, -0.014], [0.3, -0.002], [0.3, 0.004], [0.05, 0.024], [-0.02, 0.014]]);
  const blade = (s, col) => { const g = K.grp('blade', [K.mesh(extKeep(K, bladeShape, 0.008, 0.002, 1, 4), steel, 'blade', [0, 0, s * 0.005], [s > 0 ? 0 : PI, 0, 0]), K.mesh(K.box(0.06, 0.018, 0.012, 0.005), steel, 'shank', [-0.05, s * -0.02, s * 0.005], [0, 0, s * 0.5]), K.mesh(new T.TorusGeometry(0.042, 0.013, 14, 36), M.gloss(col, { roughness: 0.2, clearcoat: 1 }), 'handle', [-0.1, s * -0.055, s * 0.005], null, [1.2, 0.85, 1])]); return g; };
  const A = blade(1, 0xe5483d), B = blade(-1, 0x2f6fe0);
  const pin = K.mesh(new T.CylinderGeometry(0.012, 0.012, 0.03, 20).rotateX(PI / 2), screw, 'pivot-screw');
  const sc = K.grp('scissors', [A, B, pin], [-0.12, 0.4, 0.02]);
  const satin = new T.MeshPhysicalMaterial({ name: 'ribbon', color: 0xd8235a, side: T.DoubleSide, roughness: 0.35, sheen: 1, sheenColor: new T.Color(0xff9ab8) });
  const CX = 0.06, CY = 0.4;
  const upper = K.mesh(new T.PlaneGeometry(0.06, 0.22).translate(0, 0.11, 0), satin, 'ribbon-top', [CX, CY, 0]);
  const lower = K.grp('ribbon-cut', [K.mesh(new T.PlaneGeometry(0.06, 0.2).translate(0, -0.1, 0), satin, 'ribbon-piece')], [CX, CY, 0]);
  const clip = K.mesh(K.box(0.09, 0.02, 0.02, 0.006), M.metal(C.gold, 0.2), 'clip', [CX, CY + 0.225, 0]);
  const ring = K.ring(0xffffff, { flat: false, r0: 0.02, r1: 0.12, op: 0.8, at: [CX, CY, 0.03] }), tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('scissors-root', [clip, upper, lower, sc, ring, tw]);
  const CUT = 0.36;
  return { root, update(t, p, v) {
    const keys = [[0, 0.32], [0.1, 0.32], [0.3, 0.55], [0.36, 0.0], [0.46, 0.3], [0.54, 0.3], [0.58, 0.02], [0.66, 0.02], [0.82, 0.32], [1, 0.32]];
    let ang = 0.32; for (let i = 0; i < keys.length - 1; i++) { const [a, va] = keys[i], [b, vb] = keys[i + 1]; if (p >= a && p <= b) { ang = va + (vb - va) * (vb < va ? E.in2(K.seg(p, a, b)) : E.out(K.seg(p, a, b))); break; } }
    A.rotation.z = ang / 2; B.rotation.z = -ang / 2; sc.rotation.z = 0.04 * Math.sin(t * 1.5);
    const fall = K.seg(p, CUT, 0.7), land = fall >= 1;
    lower.position.set(CX - 0.05 * fall, CY - (CY - 0.03) * fall * fall * 0.0 - Math.min(CY - 0.012, 0.6 * fall * fall), 0.02 * Math.sin(PI * fall));
    lower.rotation.set(0.5 * Math.sin(PI * 2 * fall), 0.4 * fall, (p >= CUT ? 1 : 0) * (0.35 * Math.sin(PI * 3 * fall) * (1 - fall) - (land ? PI / 2 - 0.1 : (PI / 2 - 0.1) * fall * fall)));
    if (p < CUT) { lower.position.set(CX, CY, 0); lower.rotation.set(0, 0, 0); }
    upper.rotation.z = 0.12 * K.wob(p, CUT, 0.8, 3);
    ring.at(K.seg(p, CUT, CUT + 0.16)); tw.position.set(CX + 0.03, CY + 0.03, 0.04); tw.material.opacity = K.bump(p, CUT, CUT + 0.12); tw.material.rotation = t;
    const hit = K.bump(p, CUT - 0.01, CUT + 0.04); if (hit > 0.1) v.shake = [0.004 * hit * Math.sin(t * 90), 0];
  } };
} });

// Eraser: the eraser slides onto the scribbled page and rubs back and forth; the pencil marks vanish exactly where it
// passes, pink crumbs spray off each stroke, and the clean page sparkles
def('eraser', { name: 'Eraser', group: 'idea', dur: 3, emotion: 'rubs, crumbs fly', fit: [0.36, 0.08, 0.5], yaw: -0.25, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const PW = 0.5, PD = 0.32;
  const paper = K.mesh(K.box(PW, 0.006, PD, 0.002), M.matte(0xfbf8f1, 0.75), 'paper', [0, 0.003, 0]);
  const src = document.createElement('canvas'); src.width = 512; src.height = 328; { const g = src.getContext('2d'); g.strokeStyle = 'rgba(40,40,52,0.85)'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; const r = K.rng(180); for (let row = 0; row < 3; row++) { g.beginPath(); let x = 60, y = 80 + row * 80; g.moveTo(x, y); while (x < 450) { x += 14 + r() * 10; y = 80 + row * 80 + (r() - 0.5) * 44; g.lineTo(x, y); } g.stroke(); } }
  const tex = K.canvasTex(512, 328, (g) => g.drawImage(src, 0, 0));
  const marks = K.mesh(new T.PlaneGeometry(PW * 0.96, PD * 0.96), new T.MeshBasicMaterial({ name: 'scribble', map: tex, transparent: true, depthWrite: false }), 'scribble', [0, 0.0065, 0], [-PI / 2, 0, 0]);
  const eraser = K.grp('eraser', [K.mesh(K.box(0.16, 0.06, 0.08, 0.016), M.gloss(0xff8fb1, { roughness: 0.55 }), 'rubber'), K.mesh(K.box(0.09, 0.064, 0.084, 0.008), M.gloss(0x2f6fe0, { roughness: 0.3 }), 'sleeve', [0.03, 0.001, 0])]);
  const crumbs = [0, 1, 2, 3].map((i) => K.bits({ n: 8, seed: 181 + i, geo: new T.BoxGeometry(1, 0.7, 0.8), mat: [M.gloss(0xff9fbd, { roughness: 0.6 })], v: 0.5, spread: 1.2, g: -2.4, size: 0.008, life: 0.5, dir: [0, 1, 0], at: [0, 0.01, 0], floor: 0.006 }));
  const tws = [0, 1, 2].map(() => K.star(0xffffff, 0.09, 0));
  const root = K.grp('eraser-root', [paper, marks, eraser, ...crumbs, ...tws]);
  const E0 = 0.12, E1 = 0.78, pos = (q) => { const k = K.seg(q, E0, E1); return [0.17 * Math.sin(PI * 2 * 3 * k), -0.07 + 0.14 * k]; };
  let last = -1;
  return { root, update(t, p) {
    const key = Math.round(Math.min(p, E1) * 400);
    if (key !== last) { last = key; tex.redraw((g, w, h) => { g.drawImage(src, 0, 0); if (p > E0) { g.globalCompositeOperation = 'destination-out'; const n = Math.ceil(K.seg(p, E0, E1) * 140); for (let i = 0; i <= n; i++) { const [x, z] = pos(E0 + (Math.min(p, E1) - E0) * (i / Math.max(1, n))); g.beginPath(); g.ellipse(((x + PW * 0.48) / (PW * 0.96)) * w, ((z + PD * 0.48) / (PD * 0.96)) * h, 46, 30, 0, 0, PI * 2); g.fill(); } g.globalCompositeOperation = 'source-over'; } }); }
    const on = E.out(K.seg(p, 0.02, E0)), off = E.io(K.seg(p, 0.82, 0.96));
    const [x, z] = p < E0 ? [0.17 * 0, -0.07] : p < E1 ? pos(p) : pos(E1);
    eraser.position.set(K.lerp(0.22, x, on) * (1 - off) + 0.22 * off, 0.036 + 0.05 * (1 - on) + 0.05 * off, K.lerp(0.12, z, on) * (1 - off) + 0.12 * off);
    const vel = Math.cos(PI * 2 * 3 * K.seg(p, E0, E1)); eraser.rotation.set(0, 0.3, (p > E0 && p < E1 ? -0.12 * vel : 0));
    crumbs.forEach((c, i) => { const a = E0 + (i + 0.5) * ((E1 - E0) / 6) * 1.5; c.position.set(pos(a)[0], 0.006, pos(a)[1]); c.at((p - a) * 3); });
    tws.forEach((s, i) => { s.position.set(-0.12 + i * 0.12, 0.04, -0.05 + i * 0.05); s.material.opacity = K.bump(p, 0.82 + i * 0.04, 0.96 + i * 0.01); s.material.rotation = t; });
  } };
} });

// Pencil: the pencil lifts and the old line disappears; it touches down and writes a looping line across the page, the
// graphite trail growing behind its tip, then flicks off the end with a sparkle
def('pencil', { name: 'Pencil', group: 'idea', dur: 3, emotion: 'writes a stroke', fit: [0.36, 0.1, 0.45], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const paper = K.mesh(K.box(0.56, 0.006, 0.3, 0.002), M.matte(0xfbf8f1, 0.75), 'paper', [0, 0.003, 0]);
  const pts = []; for (let i = 0; i <= 160; i++) { const u = i / 160; pts.push([-0.22 + 0.44 * u - 0.028 * Math.sin(PI * 2 * 5 * u), 0.0085, 0.045 * Math.cos(PI * 2 * 5 * u) * 0.8 + 0.03 * Math.sin(PI * u) - 0.02]); }
  const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q))), SEG = 400, RS = 8;
  const strokeG = new T.TubeGeometry(curve, SEG, 0.0035, RS, false), stroke = K.mesh(strokeG, M.gloss(0x2a2d3a, { roughness: 0.4, metalness: 0.3 }), 'graphite-line');
  const body = M.gloss(0xf2b705, { roughness: 0.22, clearcoat: 1, flatShading: true });
  const pen = K.grp('pencil', [K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.26, 6), body, 'body', [0, 0.16, 0]), K.mesh(new T.ConeGeometry(0.014, 0.03, 6), M.matte(0xe8c9a0), 'wood', [0, 0.015, 0], [PI, 0, 0]), K.mesh(new T.ConeGeometry(0.005, 0.012, 12), M.gloss(0x2a2a2a), 'lead', [0, 0.003, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.015, 0.015, 0.022, 16), M.metal(0xd6dce4, 0.22), 'ferrule', [0, 0.3, 0]), K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.026, 16), M.gloss(0xff8fb1, { roughness: 0.5 }), 'eraser', [0, 0.322, 0])]);
  pen.rotation.set(-0.35, 0, -0.45);
  const tw = K.star(0xffffff, 0.1, 0), ring = K.ring(0x2f6fe0, { r0: 0.02, r1: 0.1, op: 0.6 });
  const root = K.grp('pencil-root', [paper, stroke, pen, tw, ring]);
  const total = strokeG.index.count, per = RS * 6, tip = new T.Vector3();
  return { root, update(t, p) {
    const erase = 1 - E.in(K.seg(p, 0.02, 0.1)), write = E.io(K.seg(p, 0.14, 0.82)), k = p < 0.12 ? erase : write;
    strokeG.setDrawRange(0, Math.floor(SEG * k) * per); stroke.visible = k > 0.002;
    curve.getPointAt(Math.max(0.001, Math.min(0.999, p < 0.12 ? 0.001 : write)), tip);
    const lift = p < 0.14 ? K.bump(p, 0.0, 0.14) : K.seg(p, 0.82, 0.92) * (1 - K.seg(p, 0.92, 1));
    pen.position.set(tip.x, tip.y + 0.06 * lift + 0.002 * Math.abs(Math.sin(t * 20)) * (p > 0.14 && p < 0.82 ? 1 : 0), tip.z);
    if (p < 0.12) { const s0 = new T.Vector3(); curve.getPointAt(0.999 - 0.998 * E.io(K.seg(p, 0.0, 0.12)), s0); pen.position.set(s0.x, s0.y + 0.06 * lift, s0.z); }
    curve.getPointAt(0.999, tip); tw.position.set(tip.x + 0.03, 0.05, tip.z); tw.material.opacity = K.bump(p, 0.82, 0.98); tw.material.rotation = t; ring.position.set(tip.x, 0.01, tip.z); ring.at(K.seg(p, 0.82, 0.96));
  } };
} });

// Undo: the orange block gets knocked to the wrong spot (it flashes red); the curved undo arrow draws itself over the top
// and the block rides back along it to where it started, landing with a green ring
def('undo', { name: 'Undo arrow', group: 'idea', dur: 3, emotion: 'curls back', fit: [0.34, 0.36, 0.06], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const CY = 0.36, R = 0.2, A0 = -0.35, A1 = PI + 0.35;
  const pts = []; for (let i = 0; i <= 60; i++) { const a = A0 + ((A1 - A0) * i) / 60; pts.push([R * Math.cos(a), CY + R * Math.sin(a), 0]); }
  const arcG = K.tube(pts, 0.022, 120, 14), arrM = M.gloss(0x2f6fe0, { roughness: 0.18, clearcoat: 1 });
  const arc = K.mesh(arcG, arrM, 'undo-arc');
  const head = K.mesh(new T.ConeGeometry(0.05, 0.08, 28), arrM, 'arrow-head', [R * Math.cos(A1), CY + R * Math.sin(A1), 0]); head.rotation.z = A1 + PI;
  const blockM = M.gloss(0xff8a1e, { roughness: 0.2, clearcoat: 1, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 });
  const block = K.mesh(K.box(0.09, 0.09, 0.09, 0.02), blockM, 'block');
  const shelf = K.mesh(K.box(0.6, 0.02, 0.14, 0.008), M.gloss(0xe6dfd2, { roughness: 0.35 }), 'shelf', [0, 0.08, 0]);
  const homeMark = K.mesh(new T.RingGeometry(0.05, 0.062, 32), M.gloss(0x2fd27a, { roughness: 0.3 }), 'home-mark', [-0.19, 0.091, 0], [-PI / 2, 0, 0]);
  const ring = K.ring(0x2fd27a, { r0: 0.05, r1: 0.18, op: 0.8, at: [-0.19, 0.092, 0] });
  const root = K.grp('undo', [shelf, homeMark, arc, head, block, ring]);
  const total = arcG.index.count, per = 14 * 6, HOME = -0.19, AWAY = 0.19, BY = 0.135;
  return { root, update(t, p, v) {
    const knock = E.out(K.seg(p, 0.06, 0.2)), retract = E.in(K.seg(p, 0.06, 0.16)), draw = E.io(K.seg(p, 0.28, 0.48)), ride = K.seg(p, 0.5, 0.74);
    const k = p < 0.28 ? 1 - retract : draw; arcG.setDrawRange(0, Math.floor((120 * k)) * per); arc.visible = k > 0.005; head.visible = k > 0.98; head.scale.setScalar(k > 0.98 ? 1 + 0.25 * K.bump(p, 0.46, 0.54) : 1);
    if (p < 0.5) { block.position.set(K.lerp(HOME, AWAY, knock), BY + 0.04 * Math.sin(PI * knock), 0); block.rotation.z = -PI / 2 * knock; }
    else { const a = A0 + (A1 - A0) * E.io(ride); const q = ride < 1 ? [R * 1.0 * Math.cos(a), CY + R * Math.sin(a) - 0.0, 0.05] : [HOME, BY, 0]; const toArc = Math.min(1, ride * 6), offArc = K.seg(ride, 0.85, 1); block.position.set(K.lerp(K.lerp(AWAY, q[0], toArc), HOME, offArc), K.lerp(K.lerp(BY, q[1], toArc), BY, offArc), q[2] * (1 - offArc)); block.rotation.z = -PI / 2 + (PI / 2) * E.io(ride); }
    blockM.emissiveIntensity = 0.6 * K.bump(p, 0.18, 0.3); ring.at(K.seg(p, 0.74, 0.9)); block.scale.set(1 + 0.1 * K.bump(p, 0.73, 0.8), 1 - 0.14 * K.bump(p, 0.73, 0.8), 1);
    if (K.bump(p, 0.18, 0.22) > 0.2) v.shake = [0.004 * Math.sin(t * 90), 0];
  } };
} });

// Refresh: the two arrows wind back, spin round two and a half times with motion ghosts, overshoot and settle; the stale
// grey dot in the middle pops fresh green with a ring
def('refresh', { name: 'Refresh arrows', group: 'idea', dur: 2.8, emotion: 'spin', fit: [0.32, 0.4, 0.06], sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const R = 0.18, CY = 0.4, arrM = M.gloss(0x14a37a, { roughness: 0.18, clearcoat: 1 });
  const arrow = (off) => { const pts = []; for (let i = 0; i <= 40; i++) { const a = off + 0.25 + (i / 40) * (PI - 0.75); pts.push([R * Math.cos(a), R * Math.sin(a), 0]); } const a1 = off + 0.25 + (PI - 0.75); const head = K.mesh(new T.ConeGeometry(0.045, 0.075, 24), arrM, 'arrow-head', [R * Math.cos(a1), R * Math.sin(a1), 0]); head.rotation.z = a1; return K.grp('arrow', [K.mesh(K.tube(pts, 0.02, 80, 12), arrM, 'arc'), head]); };
  const icon = K.grp('refresh', [arrow(0), arrow(PI)], [0, CY, 0]);
  const ghosts = [0, 1, 2].map((i) => { const g = icon.clone(); g.traverse((o) => { if (o.isMesh) { o.material = new T.MeshBasicMaterial({ name: 'ghost', color: 0x7de3c0, transparent: true, opacity: 0, depthWrite: false }); } }); g.name = 'motion-ghost'; return g; });
  const dotM = M.gloss(0x9aa3ae, { roughness: 0.2, clearcoat: 1, emissive: new T.Color(0x2fd27a), emissiveIntensity: 0 }), dot = K.mesh(new T.SphereGeometry(0.05, 32, 24), dotM, 'state-dot', [0, CY, 0]);
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.08, r1: 0.32, op: 0.8, at: [0, CY, -0.02] }), tw = K.star(0xffffff, 0.1, 0);
  const root = K.grp('refresh-root', [...ghosts, icon, dot, ring, tw]);
  const grey = new T.Color(0x9aa3ae), green = new T.Color(0x22b864);
  const ang = (p) => 0.4 * E.out(K.seg(p, 0.04, 0.14)) - (0.4 + PI * 5 + 0.15) * E.io(K.seg(p, 0.14, 0.62)) + 0.15 * E.out(K.seg(p, 0.62, 0.74)) + 0.06 * K.wob(p, 0.7, 0.9, 2);
  return { root, update(t, p) {
    icon.rotation.z = ang(p); const spin = K.bump(p, 0.18, 0.6);
    ghosts.forEach((g, i) => { g.rotation.z = ang(Math.max(0, p - (i + 1) * 0.018)); g.traverse((o) => { if (o.isMesh) o.material.opacity = 0.35 * spin * (1 - i / 3); }); g.position.set(0, CY, -0.01 * (i + 1)); });
    const g2 = E.out(K.seg(p, 0.58, 0.64)), back = p < 0.12 ? 1 - E.io(K.seg(p, 0.02, 0.1)) : 0; dotM.color.copy(grey).lerp(green, Math.max(g2, back)); dotM.emissiveIntensity = 0.4 * K.bump(p, 0.58, 0.8);
    dot.scale.setScalar(1 + 0.35 * K.bump(p, 0.58, 0.7)); ring.at(K.seg(p, 0.6, 0.82)); tw.position.set(0.14, CY + 0.16, 0.04); tw.material.opacity = K.bump(p, 0.66, 0.86); tw.material.rotation = t;
  } };
} });

})();
