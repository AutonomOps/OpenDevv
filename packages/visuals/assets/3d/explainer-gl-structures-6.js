// explainer-gl-structures-6.js: structures 66-75: lru, keyvalue, hashset, counter, string, palindrome, anagram, bitshift,
// xor, modulo. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-6.js'); return X.kit3; };
const wide = (K, text, w, h, color = '#5a5248', pos) => K.mesh(new K.T.PlaneGeometry(w, h), new K.T.MeshBasicMaterial({ name: 'caption', map: K.label(text, { w: 512, h: Math.round((512 * h) / w), size: Math.round(((512 * h) / w) * 0.62), color }), transparent: true, depthWrite: false }), 'caption', pos);

// 66 ─ LRU cache: four cards stand in the cache, most recent on the left; card C is used: it glows, lifts, arcs over the
// others to the front while they slide back one place, and lands with a click
def('lru', { name: 'LRU cache', group: 'structure', dur: 3, emotion: 'used item jumps to the front', fit: [0.33, 0.17, 0.14], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const L = ['A', 'B', 'C', 'D'], COL = [0x2f6fe0, 0x14a3a0, 0xf2b705, 0x7a4dff], W = 0.11, X = (i) => -0.165 + i * W;
  const cards = L.map((s, i) => { const g = tile(K, s, COL[i], { w: 0.09, h: 0.12, d: 0.03, ink: i === 2 ? '#161412' : '#ffffff', ls: 0.06 }); g.position.set(X(i), 0.08, 0); return g; });
  const tray = K.mesh(K.box(0.48, 0.03, 0.09, 0.012), M.gloss(0x24262b, { roughness: 0.3 }), 'tray', [0, 0.008, 0]);
  const mru = wide(K, 'recent', 0.09, 0.028, '#5a5248', [X(0), -0.03, 0.05]), lru = wide(K, 'oldest', 0.09, 0.028, '#5a5248', [X(3), -0.03, 0.05]);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.2, op: 0.8, at: [X(0), 0.08, 0.03] }), sp = K.sparks({ n: 16, seed: 66, c: [0xffe08a, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.5, at: [X(0), 0.14, 0.03] });
  const root = K.grp('lru', [tray, ...cards, mru, lru, ring, sp]);
  return { root, update(t, p) {
    const glow = K.bump(p, 0.06, 0.6), lift = E.out(K.seg(p, 0.14, 0.26)), fly = K.seg(p, 0.26, 0.48), land = E.in2(K.seg(p, 0.48, 0.56)), slide = E.io(K.seg(p, 0.3, 0.46)), sq = K.bump(p, 0.55, 0.62);
    const c = cards[2]; c.m.emissiveIntensity = 0.7 * glow; c.position.set(K.lerp(X(2), X(0), E.io(fly)), 0.08 + 0.16 * lift * (1 - land) + 0.06 * Math.sin(PI * fly), 0.05 * Math.sin(PI * fly)); c.rotation.z = 0.3 * Math.sin(PI * fly) + 0.1 * K.wob(p, 0.56, 0.9, 2); c.scale.set(1 + 0.1 * sq, 1 - 0.12 * sq, 1);
    [0, 1].forEach((i) => { cards[i].position.set(K.lerp(X(i), X(i + 1), slide), 0.08 + 0.015 * Math.sin(PI * slide), 0); cards[i].rotation.z = -0.08 * Math.sin(PI * slide); });
    cards[3].position.set(X(3), 0.08, 0); ring.at(K.seg(p, 0.56, 0.74)); sp.at((p - 0.56) * 3);
  } };
} });

// 67 ─ Key-value tags: keys on the left, values on the right in a different order; one by one a coloured string grows from
// each key to its value, the value pulses, then the keys slide across and snap onto their values as pairs
def('keyvalue', { name: 'Key-value tags', group: 'structure', dur: 3.4, emotion: 'keys pair with values', fit: [0.38, 0.37, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile, kit2 } = H(), S = kit2(K);
  const KEYS = ['id', 'name', 'age'], VAL = { id: '42', name: 'Ada', age: '36' }, VORD = ['name', 'age', 'id'], COL = [0x2f6fe0, 0x14a3a0, 0x7a4dff], Y = (i) => 0.52 - i * 0.15;
  const keys = KEYS.map((k, i) => { const g = tile(K, k, COL[i], { w: 0.14, h: 0.08, d: 0.04, ink: '#ffffff', ls: 0.05 }); g.position.set(-0.25, Y(i), 0); return g; });
  const vals = KEYS.map((k, i) => { const r = VORD.indexOf(k); const g = tile(K, VAL[k], 0xf4f1ea, { w: 0.13, h: 0.08, d: 0.04, ls: 0.05, glow: COL[i] }); g.position.set(0.08, Y(r), 0); g.row = r; return g; });
  const strings = KEYS.map((k, i) => S.link(M.gloss(COL[i], { roughness: 0.25 }), 0.005));
  const rings = KEYS.map(() => K.ring(0xffffff, { flat: false, r0: 0.04, r1: 0.14, op: 0.7 }));
  const root = K.grp('keyvalue', [...strings, ...keys, ...vals, ...rings]);
  const A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    KEYS.forEach((k, i) => { const a = 0.12 + i * 0.14, sk = K.seg(p, a, a + 0.1), snap = Math.max(reset, E.back(K.seg(p, 0.62 + i * 0.05, 0.76 + i * 0.05), 1.6)), vy = Y(vals[i].row);
      keys[i].position.set(K.lerp(-0.25, 0.08 - 0.135, snap), K.lerp(Y(i), vy, E.io(Math.min(1, snap))), 0.002); keys[i].m.emissiveIntensity = 0.6 * K.bump(p, a, a + 0.14); keys[i].rotation.y = 0.15 * Math.sin(t * 1.3 + i) * (1 - snap);
      A.set(keys[i].position.x + 0.07, keys[i].position.y, 0); B.set(0.08 - 0.065, vy, 0); S.place(strings[i], A, B, reset ? 0 : E.out(sk) * (1 - K.seg(p, 0.62 + i * 0.05, 0.7 + i * 0.05))); strings[i].visible = !reset && sk > 0 && snap < 0.9;
      vals[i].m.emissiveIntensity = 0.7 * K.bump(p, a + 0.08, a + 0.2) + 0.4 * K.bump(p, 0.72 + i * 0.05, 0.86 + i * 0.05); vals[i].scale.setScalar(1 + 0.1 * K.bump(p, a + 0.08, a + 0.18));
      rings[i].position.set(0.012, vy, 0.03); rings[i].at(K.seg(p, 0.74 + i * 0.05, 0.9 + i * 0.05)); });
  } };
} });

// 68 ─ Hash set: three balls sit in a glass dish; a second B flies in, the B inside flashes red and the newcomer bounces off
// the rim and rolls away; then a new D flies in and settles inside with a green ring
def('hashset', { name: 'Hash set', group: 'structure', dur: 3.4, emotion: 'duplicates bounce off', fit: [0.38, 0.22, 0.2], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const dish = K.mesh(K.lathe([0, 0.012, 0.2, 0.012, 0.24, 0.05, 0.25, 0.09, 0.238, 0.09, 0.228, 0.055, 0.19, 0.022, 0, 0.022], 64), M.glass(0xffffff, { opacity: 0.22 }), 'dish'); dish.renderOrder = 3;
  const rim = K.mesh(new T.TorusGeometry(0.245, 0.008, 12, 72), M.metal(0xf2b705, 0.15, { emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }), 'rim', [0, 0.09, 0], [PI / 2, 0, 0]);
  const ball = (s, c, x, z) => { const m = M.gloss(c, { roughness: 0.14, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const g = K.grp('item', [K.mesh(new T.SphereGeometry(0.042, 32, 20), m, 'item'), digit(K, s, 0.05, [0, 0, 0.043], '#ffffff')], [x, 0.065, z]); g.m = m; return g; };
  const inside = [ball('A', 0x2f6fe0, -0.1, 0.03), ball('B', 0x14a3a0, 0.02, -0.06), ball('C', 0x7a4dff, 0.1, 0.05)];
  const dupe = ball('B', 0x14a3a0, -0.29, 0.05), fresh = ball('D', 0xe85a4f, -0.29, 0.05);
  const bonk = K.ring(0xff5a4a, { flat: false, r0: 0.03, r1: 0.14, op: 0.9 }), ok = K.ring(0x5dff9e, { r0: 0.05, r1: 0.2, op: 0.8, at: [0.0, 0.03, 0.12] });
  const root = K.grp('hashset', [dish, rim, ...inside, dupe, fresh, bonk, ok]);
  const RED = new T.Color(0xff3b2f), GRN = new T.Color(0x5dff9e), hitP = new T.Vector3(-0.23, 0.14, 0.05);
  return { root, update(t, p) {
    inside.forEach((b, i) => { b.position.y = 0.065 + 0.004 * Math.sin(t * 2 + i); b.rotation.y = 0.3 * Math.sin(t * 1.2 + i); b.m.emissiveIntensity = 0; });
    const inK = K.seg(p, 0.1, 0.3), outK = K.seg(p, 0.3, 0.5); dupe.visible = p < 0.52;
    if (p < 0.3) dupe.position.set(K.lerp(-0.29, hitP.x, E.io(inK)), 0.18 + 0.14 * Math.sin(PI * inK) * 0.6 - 0.04 * inK, 0.05); else dupe.position.set(hitP.x - 0.3 * E.out(outK), hitP.y + 0.12 * Math.sin(PI * outK) - 0.1 * outK, 0.05 + 0.1 * outK);
    dupe.scale.setScalar(Math.max(0.001, 1 - E.in(K.seg(p, 0.42, 0.52)))); dupe.rotation.z = 6 * outK;
    const hit = K.bump(p, 0.28, 0.4); inside[1].m.emissive.copy(RED); inside[1].m.emissiveIntensity = 0.9 * hit; inside[1].scale.setScalar(1 + 0.15 * hit); rim.material.emissiveIntensity = 1.2 * hit; bonk.position.copy(hitP); bonk.at(K.seg(p, 0.29, 0.42));
    const fk = K.seg(p, 0.52, 0.7), set = E.bounce(K.seg(p, 0.66, 0.78)); fresh.visible = p > 0.5 || p === 0;
    fresh.position.set(K.lerp(-0.29, 0.0, E.io(fk)), p < 0.66 ? 0.18 + 0.2 * Math.sin(PI * fk) : K.lerp(0.18, 0.065, set), K.lerp(0.05, 0.12, E.io(fk)));
    if (p === 0) fresh.position.set(0.0, 0.065, 0.12);
    fresh.m.emissive.copy(GRN); fresh.m.emissiveIntensity = 0.7 * K.bump(p, 0.74, 0.92); ok.at(K.seg(p, 0.76, 0.94));
  } };
} });

// 69 ─ Counter: a mechanical tally counter shows 097; the lever clicks and the wheels roll to 098, 099, then the big one:
// all three wheels roll over together to 100, with a ding
def('counter', { name: 'Counter', group: 'structure', dur: 3.2, emotion: 'tally wheels tick up', fit: [0.34, 0.32, 0.08], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const R = 0.07, Y = 0.32, XS = [-0.08, 0, 0.08];
  const digitTex = []; for (let d = 0; d < 10; d++) digitTex.push(K.label(String(d), { size: 200, color: '#f4f1ea' }));
  const drum = (x) => { const g = K.grp('wheel', [K.mesh(new T.CylinderGeometry(R - 0.002, R - 0.002, 0.066, 48).rotateZ(PI / 2), M.gloss(0x1d1e24, { roughness: 0.22 }), 'wheel')], [x, Y, 0]); for (let d = 0; d < 10; d++) { const th = (-d * 2 * PI) / 10; g.add(K.mesh(new T.PlaneGeometry(0.05, 0.04), new T.MeshBasicMaterial({ name: 'digit', map: digitTex[d], transparent: true, depthWrite: false }), 'digit', [0, R * Math.sin(th), R * Math.cos(th)], [-th, 0, 0])); } return g; };
  const wheels = XS.map(drum);
  const body = M.gloss(0xe5483d, { roughness: 0.2 }), chrome = M.metal(C.chrome, 0.15);
  const housing = [K.mesh(K.box(0.3, 0.076, 0.2, 0.02), body, 'top-cover', [0, Y + 0.068, 0]), K.mesh(K.box(0.3, 0.076, 0.2, 0.02), body, 'bottom-cover', [0, Y - 0.068, 0]), K.mesh(K.box(0.03, 0.21, 0.2, 0.012), body, 'side', [-0.135, Y, 0]), K.mesh(K.box(0.03, 0.21, 0.2, 0.012), body, 'side', [0.135, Y, 0]), K.mesh(K.box(0.3, 0.21, 0.02, 0.01), body, 'back', [0, Y, -0.09])];
  const window = K.mesh(K.box(0.25, 0.012, 0.012, 0.004), chrome, 'window-rim', [0, Y + 0.031, 0.1]), window2 = K.mesh(K.box(0.25, 0.012, 0.012, 0.004), chrome, 'window-rim', [0, Y - 0.031, 0.1]);
  const lever = K.grp('lever', [K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.12, 12), chrome, 'lever-arm', [0, 0.06, 0]), K.mesh(new T.SphereGeometry(0.02, 20, 14), M.gloss(0x1d1e24, { roughness: 0.2 }), 'lever-knob', [0, 0.12, 0])], [0.12, Y + 0.105, 0]);
  const ding = K.ring(0xffd27a, { flat: false, r0: 0.08, r1: 0.3, op: 0.8, at: [0, Y, 0.06] }), sp = K.sparks({ n: 22, seed: 69, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.8, g: -0.5, life: 0.6, at: [0, Y + 0.08, 0.1] });
  const root = K.grp('counter', [...wheels, ...housing, window, window2, lever, ding, sp]);
  const TK = [0.14, 0.36, 0.58];
  return { root, update(t, p) {
    const roll = (a) => E.back(K.seg(p, a, a + 0.07), 2);
    const u = 7 + roll(TK[0]) + roll(TK[1]) + roll(TK[2]), tn = 9 + roll(TK[2] + 0.03), hd = roll(TK[2] + 0.06);
    [hd, tn, u].forEach((d, i) => { wheels[i].rotation.x = (-d * 2 * PI) / 10; });
    lever.rotation.z = TK.reduce((s, a) => s + 0.6 * K.bump(p, a - 0.06, a + 0.04), 0);
    ding.at(K.seg(p, 0.66, 0.86)); sp.at((p - 0.66) * 3); housing[0].scale.y = 1 + 0.1 * K.bump(p, 0.64, 0.74);
  } };
} });

// 70 ─ String beads: the letter beads slide off and vanish; then, one at a time, beads come off the needle and slide along
// the curved thread to their places, spinning, until it reads C O D E and a glint runs along it
def('string', { name: 'String beads', group: 'structure', dur: 3.2, emotion: 'letters thread on', fit: [0.36, 0.3, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const pts = [[-0.32, 0.36, 0], [-0.18, 0.3, 0.02], [0, 0.26, 0.03], [0.18, 0.3, 0.02], [0.32, 0.4, 0]], curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)));
  const thread = K.mesh(new T.TubeGeometry(curve, 80, 0.004, 8, false), M.metal(0xf2b705, 0.2), 'thread');
  const needle = K.grp('needle', [K.mesh(new T.ConeGeometry(0.008, 0.11, 16), M.metal(C.chrome, 0.1), 'needle', [0, 0.055, 0]), K.mesh(new T.TorusGeometry(0.007, 0.002, 8, 16), M.metal(C.chrome, 0.1), 'needle-eye', [0, -0.004, 0])]);
  const st = curve.getPointAt(0), dir = curve.getTangentAt(0); needle.position.copy(st).addScaledVector(dir, -0.04); needle.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().negate());
  const knot = K.mesh(new T.SphereGeometry(0.012, 16, 12), M.metal(0xf2b705, 0.2), 'knot', curve.getPointAt(1).toArray());
  const L = ['C', 'O', 'D', 'E'], COL = [0x2f6fe0, 0xe85a4f, 0x14a3a0, 0xf2b705], U = [0.3, 0.44, 0.58, 0.72];
  const beads = L.map((s, i) => tile(K, s, COL[i], { w: 0.075, h: 0.075, d: 0.06, ink: i === 3 ? '#161412' : '#ffffff' }));
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('string', [thread, needle, knot, ...beads, glint]);
  const q = new T.Vector3();
  return { root, update(t, p) {
    const off = p < 0.1 ? E.in(K.seg(p, 0, 0.08)) : 0;
    beads.forEach((b, i) => { const a = 0.1 + i * 0.13, k = E.out(K.seg(p, a, a + 0.14)), u = p < 0.1 ? K.lerp(U[i], 1, off) : K.lerp(0, U[i], k); curve.getPointAt(Math.min(1, u), q); b.position.copy(q); b.visible = p < 0.1 ? off < 0.98 : k > 0; b.rotation.set(0, (p < 0.1 ? off : 1 - k) * PI * 2, 0); b.scale.setScalar(p < 0.1 ? 1 - off : 0.6 + 0.4 * Math.min(1, k * 1.5)); b.m.emissiveIntensity = 0.5 * K.bump(p, a + 0.1, a + 0.22); });
    if (p === 0) beads.forEach((b, i) => { curve.getPointAt(U[i], q); b.position.copy(q); b.visible = true; b.scale.setScalar(1); b.rotation.set(0, 0, 0); });
    glint.at(K.seg(p, 0.76, 0.94), [-0.3, 0.38, 0.06], [0.3, 0.4, 0.06]);
  } };
} });

// 71 ─ Palindrome: RACECAR on a shelf; a light line marks the middle E, the right half folds back behind the left half like
// a page, each matching pair glows green as it lines up, then the word unfolds and a green ring approves it
def('palindrome', { name: 'Palindrome', group: 'structure', dur: 3.2, emotion: 'folds onto itself', fit: [0.36, 0.18, 0.14], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const L = 'RACECAR'.split(''), W = 0.082, X = (i) => (i - 3) * W, Y = 0.075;
  const tiles = L.map((s, i) => tile(K, s, i === 3 ? 0xf2b705 : 0xf4f1ea, { w: 0.072, h: 0.08, d: 0.03, glow: 0x5dff9e }));
  const pivot = K.grp('fold', [], [X(3), Y, 0]);
  tiles.forEach((g, i) => { if (i > 3) { g.position.set(X(i) - X(3), 0, 0.034); pivot.add(g); } else g.position.set(X(i), Y, 0); });
  const shelf = K.mesh(K.box(0.64, 0.018, 0.08, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'shelf', [0, 0.018, 0]);
  const mirror = K.mesh(K.box(0.006, 0.17, 0.006, 0.002), M.add(0xffd27a, 0), 'mirror-line', [X(3), Y, 0.03]);
  const glows = [0, 1, 2].map((i) => { const g = K.glow(0x5dff9e, 0.13, 0); g.position.set(X(i), Y, 0.03); return g; });
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.12, r1: 0.4, op: 0.7, at: [0, Y, -0.02] });
  const root = K.grp('palindrome', [shelf, ...tiles.slice(0, 4), pivot, mirror, ...glows, ring]);
  return { root, update(t, p) {
    const fold = E.io(K.seg(p, 0.14, 0.4)), unfold = E.io(K.seg(p, 0.64, 0.86)); pivot.rotation.y = PI * (fold - unfold);
    mirror.material.opacity = 0.9 * K.bump(p, 0.06, 0.92); mirror.scale.y = Math.max(0.001, E.out(K.seg(p, 0.06, 0.14)));
    tiles[3].m.emissiveIntensity = 0.5 * K.bump(p, 0.1, 0.86);
    [0, 1, 2].forEach((i) => { const k = K.bump(p, 0.38 + i * 0.05, 0.66 + i * 0.03); tiles[i].m.emissiveIntensity = 0.8 * k; tiles[6 - i].m.emissiveIntensity = 0.8 * k; glows[i].material.opacity = 0.9 * k; tiles[i].position.y = Y + 0.02 * k; });
    ring.at(K.seg(p, 0.84, 1));
  } };
} });

// 72 ─ Anagram tiles: LISTEN; the tiles leap up one after another, spinning, crossing in front of and behind each other,
// and land as SILENT; the new word gives a little wave of light
def('anagram', { name: 'Anagram tiles', group: 'structure', dur: 3.2, emotion: 'tiles rearrange', fit: [0.36, 0.15, 0.14], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const FROM = 'LISTEN', TO = 'SILENT', W = 0.09, X = (i) => (i - 2.5) * W, COL = [0x2f6fe0, 0x14a3a0, 0xf2b705, 0xe85a4f, 0x7a4dff, 0x2fae7a];
  const tiles = FROM.split('').map((s, i) => { const g = tile(K, s, COL[i], { w: 0.078, h: 0.085, d: 0.06, ink: i === 2 ? '#161412' : '#ffffff' }); g.from = i; g.to = TO.indexOf(s); return g; });
  const shelf = K.mesh(K.box(0.6, 0.018, 0.09, 0.008), M.gloss(0x24262b, { roughness: 0.3 }), 'shelf', [0, 0.012, 0]);
  const sp = K.sparks({ n: 18, seed: 72, c: [0xffe08a, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.5, at: [0, 0.14, 0.04] });
  const root = K.grp('anagram', [shelf, ...tiles, sp]);
  return { root, update(t, p) {
    tiles.forEach((g, i) => { const a = 0.12 + i * 0.06, k = K.seg(p, a, a + 0.24), e = E.io(k), moving = g.to !== g.from;
      g.position.set(K.lerp(X(g.from), X(g.to), e), 0.064 + (moving ? 0.12 : 0.05) * Math.sin(PI * k), (moving ? (g.to < g.from ? 0.1 : -0.06) : 0) * Math.sin(PI * k)); g.rotation.y = 2 * PI * E.io(k) * (moving ? 1 : 0); g.rotation.z = 0.2 * Math.sin(PI * k) * (g.to < g.from ? 1 : -1);
      g.m.emissiveIntensity = 0.5 * K.bump(p, 0.74 + g.to * 0.03, 0.86 + g.to * 0.03); g.scale.set(1, 1 - 0.1 * K.bump(p, a + 0.22, a + 0.28), 1); });
    sp.at((p - 0.74) * 3);
  } };
} });

// 73 ─ Bit shift: the register holds 00010110 (22); a "<< 1" tag pops up, every bit slides one place left, the leftmost
// bit drops off the edge, a fresh 0 slides in on the right, and the value flips to 44
def('bitshift', { name: 'Bit shift', group: 'structure', dur: 3.2, emotion: 'bits slide, a zero enters', fit: [0.36, 0.17, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const B = [0, 0, 0, 1, 0, 1, 1, 0, 0], W = 0.068, X = (i) => (i - 3.5) * W, Y = 0.08;
  const bits = B.map((b) => tile(K, b, b ? 0xf2b705 : 0xd9d4ca, { w: 0.058, h: 0.07, d: 0.05 }));
  const frame = K.mesh(K.box(0.6, 0.11, 0.03, 0.02), M.gloss(0x24262b, { roughness: 0.3 }), 'register', [0, Y, -0.04]);
  const tag = tile(K, '<< 1', 0x2f6fe0, { w: 0.12, h: 0.05, d: 0.026, ink: '#ffffff', ls: 0.036 }); tag.position.set(-0.17, 0.2, 0);
  const v22 = tile(K, '22', 0xffffff, { w: 0.07, h: 0.05, d: 0.026 }), v44 = tile(K, '44', 0xf2b705, { w: 0.07, h: 0.05, d: 0.026 }); v22.position.set(0.2, 0.2, 0); v44.position.set(0.2, 0.2, 0);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.14, op: 0.8, at: [0.2, 0.2, 0.02] });
  const root = K.grp('bitshift', [frame, ...bits, tag, v22, v44, ring]);
  return { root, update(t, p) {
    const sh = E.io(K.seg(p, 0.24, 0.46)), off = K.seg(p, 0.26, 0.5), inn = E.out(K.seg(p, 0.3, 0.5));
    bits.forEach((g, i) => { if (i === 8) { g.position.set(K.lerp(X(8.7), X(7), inn), Y, 0); g.scale.setScalar(Math.max(0.001, inn)); g.visible = inn > 0.01; return; }
      g.position.set(X(i) - W * sh, Y, 0); if (i === 0) { g.position.x -= 0.06 * off; g.position.y = Y - 0.3 * off * off; g.rotation.z = 1.4 * off; g.scale.setScalar(Math.max(0.001, 1 - E.in(K.seg(p, 0.4, 0.5)))); g.visible = off < 1; }
      g.m.emissiveIntensity = 0.4 * K.bump(p, 0.24, 0.48) * (B[i] ? 1 : 0.3); });
    tag.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.06, 0.18), 2.2) * (1 - E.in(K.seg(p, 0.86, 0.96))))); tag.position.x = -0.17 - 0.03 * sh;
    const sw = K.seg(p, 0.52, 0.6); v22.scale.setScalar(Math.max(0.001, 1 - E.in(sw))); v44.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.56, 0.66), 2.4))); v44.m.emissiveIntensity = 0.5 * K.bump(p, 0.56, 0.8);
    ring.at(K.seg(p, 0.58, 0.76));
  } };
} });

// 74 ─ XOR pairs: five numbered balls; the two 4s fly together and cancel out in a flash, then the two 7s do the same, and
// the lonely 9 that has no partner rolls to the middle and glows gold
def('xor', { name: 'XOR pairs', group: 'structure', dur: 3.2, emotion: 'matching pairs cancel', fit: [0.34, 0.17, 0.14], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const V = [4, 7, 4, 9, 7], COL = { 4: 0x2f6fe0, 7: 0x7a4dff, 9: 0xf2b705 }, X = (i) => (i - 2) * 0.115, Y = 0.075;
  const balls = V.map((v, i) => { const m = M.gloss(COL[v], { roughness: 0.14, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const g = K.grp('ball', [K.mesh(new T.SphereGeometry(0.045, 32, 20), m, 'ball'), digit(K, String(v), 0.05, [0, 0, 0.046], v === 9 ? '#161412' : '#ffffff')], [X(i), Y, 0]); g.m = m; return g; });
  const PAIRS = [[0, 2, 0.12], [1, 4, 0.38]], flashes = PAIRS.map(() => K.glow(0xffffff, 0.3, 0)), poofs = PAIRS.map((q, j) => K.sparks({ n: 22, seed: 74 + j, c: [0xffffff, j ? 0xc9a8ff : 0x9fc6ff], size: 0.022, v: 0.9, spread: 2, g: -0.4, life: 0.5 }));
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.22, op: 0.8, at: [0, Y, -0.01] }), halo = K.glow(0xffd27a, 0.35, 0); halo.position.set(0, Y, -0.04);
  const root = K.grp('xor', [...balls, ...flashes, ...poofs, ring, halo]);
  return { root, update(t, p) {
    balls.forEach((b, i) => { b.position.set(X(i), Y + 0.004 * Math.sin(t * 2.4 + i), 0); b.scale.setScalar(1); b.visible = true; b.rotation.y = 0.3 * Math.sin(t * 1.3 + i); });
    PAIRS.forEach(([a, b, at], j) => { const k = K.seg(p, at, at + 0.16), e = E.in2(k), mid = (X(a) + X(b)) / 2, gone = K.seg(p, at + 0.16, at + 0.22);
      balls[a].position.set(K.lerp(X(a), mid - 0.03, e), Y + 0.1 * Math.sin(PI * k), 0.08 * Math.sin(PI * k)); balls[b].position.set(K.lerp(X(b), mid + 0.03, e), Y + 0.1 * Math.sin(PI * k), 0.08 * Math.sin(PI * k));
      [a, b].forEach((i) => { balls[i].scale.setScalar(Math.max(0.001, 1 - E.in(gone))); balls[i].visible = gone < 1; balls[i].m.emissiveIntensity = 0.8 * K.bump(p, at + 0.1, at + 0.18); });
      flashes[j].position.set(mid, Y + 0.0, 0.08); flashes[j].material.opacity = K.bump(p, at + 0.15, at + 0.24); poofs[j].position.set(mid, Y, 0.08); poofs[j].at((p - at - 0.16) * 3); });
    const go = E.io(K.seg(p, 0.62, 0.74)); balls[3].position.x = K.lerp(X(3), 0, go); balls[3].m.emissive.setHex(0xffc84a); balls[3].m.emissiveIntensity = 0.5 * K.seg(p, 0.7, 0.78) * (0.8 + 0.2 * Math.sin(t * 5)); balls[3].scale.setScalar(1 + 0.25 * E.back(K.seg(p, 0.72, 0.82), 2));
    halo.material.opacity = 0.8 * K.seg(p, 0.72, 0.8); ring.at(K.seg(p, 0.74, 0.92));
  } };
} });

// 75 ─ Modulo clock: the hand points at 9; a "+5" tag pops up and the hand sweeps five steps, lighting each mark it passes;
// as it crosses 12 the top mark flashes and it wraps around to land on 2
def('modulo', { name: 'Modulo clock', group: 'structure', dur: 3.2, emotion: 'wraps around', fit: [0.37, 0.42, 0.06], yaw: -0.2, sway: 0.18, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const Y = 0.42, face = K.canvasTex(512, 512, (g, w) => { g.fillStyle = '#1d2440'; g.beginPath(); g.arc(256, 256, 256, 0, PI * 2); g.fill(); g.fillStyle = '#f4f1ea'; g.font = '700 58px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let k = 0; k < 12; k++) { const a = -PI / 2 + (k * PI) / 6; g.fillText(String(k), 256 + 178 * Math.cos(a), 256 + 178 * Math.sin(a)); } });
  const dial = K.mesh(new T.CylinderGeometry(0.27, 0.27, 0.04, 72).rotateX(PI / 2), M.gloss(0x1d2440, { roughness: 0.2 }), 'dial', [0, Y, -0.02]);
  const faceM = K.mesh(new T.CircleGeometry(0.25, 72), new T.MeshStandardMaterial({ name: 'clock-face', map: face, roughness: 0.4 }), 'clock-face', [0, Y, 0.0005]);
  const bezel = K.mesh(new T.TorusGeometry(0.265, 0.014, 14, 72), M.metal(C.chrome, 0.12), 'bezel', [0, Y, 0]);
  const marks = []; for (let k = 0; k < 12; k++) { const m = M.emit(k === 0 ? 0xff8a3c : 0xffd27a, 0.15, 0x1a1a1a); marks.push(K.mesh(new T.SphereGeometry(0.011, 12, 8), m, 'mark', [0.226 * Math.sin((k * PI) / 6), Y + 0.226 * Math.cos((k * PI) / 6), 0.01])); }
  const hg = K.box(0.018, 0.17, 0.012, 0.006); hg.translate(0, 0.07, 0);
  const hand = K.mesh(hg, M.gloss(0xf2b705, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.25 }), 'hand', [0, Y, 0.02]);
  const cap = K.mesh(new T.CylinderGeometry(0.024, 0.024, 0.02, 32).rotateX(PI / 2), M.metal(C.chrome, 0.12), 'cap', [0, Y, 0.03]);
  const tag = tile(K, '+5', 0xe85a4f, { w: 0.08, h: 0.05, d: 0.026, ink: '#ffffff' }); tag.position.set(0.25, Y + 0.25, 0.03);
  const wrap = K.ring(0xff8a3c, { flat: false, r0: 0.02, r1: 0.12, op: 0.9, at: [0, Y + 0.226, 0.02] }), done = K.ring(0xffd27a, { flat: false, r0: 0.02, r1: 0.12, op: 0.9, at: [0.226 * Math.sin(PI / 3), Y + 0.226 * Math.cos(PI / 3), 0.02] });
  const root = K.grp('modulo', [dial, faceM, bezel, ...marks, hand, cap, tag, wrap, done]);
  return { root, update(t, p, v) {
    const k = K.seg(p, 0.16, 0.7), val = 9 + 5 * E.io(k) + 0.08 * K.wob(p, 0.7, 0.9, 3) * (k >= 1 ? 1 : 0); hand.rotation.z = (-val * PI) / 6;
    marks.forEach((m, j) => { let passed = 0; for (let s = 10; s <= 14; s++) if (s % 12 === j) passed = Math.max(passed, K.seg(val, s - 0.2, s)); m.material.emissiveIntensity = 0.15 + 2.2 * passed * (p > 0.16 ? 1 : 0) + (j === 9 && p < 0.2 ? 1.5 : 0); m.scale.setScalar(1 + 0.6 * passed * (j === 2 ? 1 : 0.4)); });
    const crossAt = 0.16 + 0.54 * 0.62; wrap.at(K.seg(p, crossAt - 0.02, crossAt + 0.14)); done.at(K.seg(p, 0.7, 0.88));
    const jolt = K.bump(p, crossAt - 0.02, crossAt + 0.06); if (jolt > 0.05) v.shake = [0.005 * jolt * Math.sin(t * 90), 0];
    tag.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.04, 0.16), 2.2) * (1 - E.in(K.seg(p, 0.86, 0.96)))));
  } };
} });

})();
