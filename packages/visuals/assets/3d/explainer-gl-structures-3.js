// explainer-gl-structures-3.js: structures 36-45: buckets, bloom, bitset, matrix, dptable, callstack, rectree, memo,
// window, twoptr.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
// Graph pieces (same as structures-2): a labelled node, a link that can follow moving nodes, a growing arrow.
const kit2 = (K) => {
  const { T, M } = K, UP = new T.Vector3(0, 1, 0), tmp = new T.Vector3();
  const linkG = new T.CylinderGeometry(1, 1, 1, 12); linkG.translate(0, 0.5, 0);
  const node = (val, color, r = 0.045, ink = '#ffffff', name = 'node') => { const m = M.gloss(color, { roughness: 0.16, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp(name, [K.mesh(new T.SphereGeometry(r, 36, 24), m, name), K.mesh(new T.PlaneGeometry(r * 2.1, r * 2.1), new T.MeshBasicMaterial({ name: 'label', map: K.label(String(val), { size: String(val).length > 2 ? 110 : 170, color: ink }), transparent: true, depthWrite: false }), 'label', [0, 0, r + 0.002])]); g.m = m; return g; };
  const link = (mat, r = 0.008) => { const m = K.mesh(linkG, mat, 'edge'); m.r = r; return m; };
  const place = (m, A, B, k = 1) => { tmp.subVectors(B, A); const L = tmp.length() * k; m.position.copy(A); if (L < 1e-5) { m.scale.set(0.0001, 0.0001, 0.0001); return; } m.quaternion.setFromUnitVectors(UP, tmp.normalize()); m.scale.set(m.r, L, m.r); };
  const arrow = (mat, r = 0.007) => { const g = K.grp('arrow', [K.mesh(linkG, mat, 'arrow-shaft'), K.mesh(new T.ConeGeometry(r * 2.6, r * 6, 16), mat, 'arrow-head')]); g.r = r; return g; };
  const placeArrow = (g, A, B, k = 1, pad = 0) => { tmp.subVectors(B, A); const full = tmp.length(), L = Math.max(0, full - 2 * pad) * k; const dir = tmp.normalize(); g.position.copy(A).addScaledVector(dir, pad); g.quaternion.setFromUnitVectors(UP, dir); g.children[0].scale.set(g.r, Math.max(0.0001, L - g.r * 5), g.r); g.children[1].position.set(0, Math.max(0.0001, L - g.r * 3), 0); g.visible = k > 0.01; };
  return { node, link, place, arrow, placeArrow, V: (x, y, z = 0) => new T.Vector3(x, y, z) };
};
// A labelled glossy tile: a rounded box with its text on the front face. Wide text gets a wide canvas.
const tile = (K, txt, color, o = {}) => {
  const { T, M } = K, s = String(txt), n = s.length, w = o.w || 0.08, h = o.h || 0.08, d = o.d || 0.06;
  const m = M.gloss(color, { roughness: 0.18, emissive: new T.Color(o.glow || 0xffd27a), emissiveIntensity: 0 });
  const lh = o.ls || Math.min(w, h) * 0.78, lw = n > 2 ? Math.min(w * 0.94, lh * n * 0.5) : lh, ch = Math.round((512 * lh) / lw);
  const tex = n > 2 ? K.label(s, { w: 512, h: ch, size: Math.round(Math.min(ch * 0.62, 440 / (n * 0.56))), color: o.ink || '#161412' }) : K.label(s, { size: 160, color: o.ink || '#161412' });
  const lab = K.mesh(new T.PlaneGeometry(n > 2 ? lw : lh, lh), new T.MeshBasicMaterial({ name: 'label', map: tex, transparent: true, depthWrite: false }), 'label', [0, 0, d / 2 + 0.0012]);
  const g = K.grp(o.name || 'tile', [K.mesh(K.box(w, h, d, Math.min(w, h, d) * 0.3), m, o.name || 'tile'), lab]); g.m = m; g.lab = lab; return g;
};
const digit = (K, s, size, pos, ink = '#161412') => K.mesh(new K.T.PlaneGeometry(size, size), new K.T.MeshBasicMaterial({ name: 'digit', map: K.label(s, { size: 170, color: ink }), transparent: true, depthWrite: false }), 'digit', pos);

// 36 ─ Hash buckets: a key spins above the table while it is hashed; a beam picks bucket 1, the key slides over and drops
// onto that bucket's chain with a squash; a new link grows and the chain wobbles to rest
def('buckets', { name: 'Hash buckets', group: 'structure', dur: 3.2, emotion: 'keys drop in, chains grow', fit: [0.35, 0.27, 0.1], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const BX = [-0.24, -0.08, 0.08, 0.24], trayM = [];
  const trays = BX.map((x, i) => { const m = M.gloss(0x1f6f78, { roughness: 0.22, emissive: new T.Color(0x5fe3d0), emissiveIntensity: 0 }); trayM.push(m);
    return K.grp('bucket', [K.mesh(K.box(0.13, 0.03, 0.12, 0.012), m, 'bucket-base', [0, 0.015, 0]), K.mesh(K.box(0.13, 0.05, 0.012, 0.005), m, 'bucket-lip', [0, 0.04, 0.055]), K.mesh(K.box(0.13, 0.05, 0.012, 0.005), m, 'bucket-lip', [0, 0.04, -0.055]), digit(K, String(i), 0.035, [0, 0.04, 0.0615], '#ffffff')], [x, 0, 0]); });
  const chains = [[8], [5, 13], [], [7]].map((ks, b) => ks.map((k, j) => { const g = tile(K, k, 0xf4f1ea, { w: 0.075, h: 0.075, d: 0.06 }); g.position.set(BX[b], 0.1 + j * 0.1, 0); return g; }));
  const linkM = M.metal(0xd8dde4, 0.2), lg = new T.CylinderGeometry(0.008, 0.008, 1, 12);
  const link1 = K.mesh(lg, linkM, 'chain-link', [BX[1], 0.15, 0], null, [1, 0.03, 1]), link2 = K.mesh(lg, linkM, 'chain-link', [BX[1], 0.25, 0], null, [1, 0.001, 1]);
  const key = tile(K, 21, 0xf2b705, { w: 0.08, h: 0.08, d: 0.065 }), glow = K.glow(0xffd27a, 0.26, 0.5);
  const beamM = M.add(0xffd27a, 0), beam = K.mesh(new T.CylinderGeometry(0.028, 0.028, 1, 20, 1, true), beamM, 'hash-beam');
  const tag = K.mesh(new T.PlaneGeometry(0.15, 0.047), new T.MeshBasicMaterial({ name: 'hash-tag', map: K.label('h(21) = 1', { w: 512, h: 160, size: 92, color: '#1d1a17' }), transparent: true, opacity: 0, depthWrite: false }), 'hash-tag');
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.2, op: 0.7 }), sp = K.sparks({ n: 20, seed: 36, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.8, life: 0.5 });
  const root = K.grp('buckets', [...trays, ...chains.flat(), link1, link2, beam, key, glow, tag, ring, sp]);
  const HY = 0.5, TY = 0.3;
  return { root, update(t, p) {
    const spin = E.io(K.seg(p, 0.02, 0.3)), slide = E.io(K.seg(p, 0.26, 0.38)), fall = E.in2(K.seg(p, 0.38, 0.5)), land = K.bump(p, 0.5, 0.58), wob = K.wob(p, 0.52, 0.95, 3);
    key.position.set(K.lerp(BX[2], BX[1], slide) + 0.012 * wob * 3, p < 0.38 ? HY + 0.02 * Math.sin(t * 2.2) + 0.03 * K.bump(p, 0.02, 0.2) : K.lerp(HY, TY, fall), 0);
    key.rotation.set(0, 0.4 * Math.sin(t * 0.9) * (1 - spin) + PI * 4 * spin, 0.06 * wob); key.scale.set(1 + 0.15 * land, 1 - 0.18 * land, 1 + 0.15 * land);
    chains[1].forEach((c, j) => { c.position.x = BX[1] + 0.012 * wob * (j + 1); c.rotation.z = 0.05 * wob; c.scale.y = 1 - 0.06 * land; });
    link1.position.x = BX[1] + 0.018 * wob; link2.position.x = BX[1] + 0.03 * wob; link2.scale.y = Math.max(0.001, 0.03 * E.out(K.seg(p, 0.5, 0.62))); link2.visible = p > 0.5;
    glow.position.copy(key.position); glow.material.opacity = 0.5 * (1 - fall) + 0.4 * land;
    beam.position.set(BX[1], (HY + 0.06) / 2, 0); beam.scale.set(1, HY - 0.06, 1); beamM.opacity = 0.3 * K.bump(p, 0.12, 0.36);
    trayM.forEach((m, i) => { m.emissiveIntensity = i === 1 ? 0.9 * K.bump(p, 0.12, 0.36) + 0.6 * K.bump(p, 0.5, 0.72) : 0; });
    tag.position.set(key.position.x + 0.14, HY + 0.02, 0.04); tag.material.opacity = K.bump(p, 0.06, 0.36);
    ring.position.set(BX[1], TY, 0.02); ring.at(K.seg(p, 0.5, 0.68)); sp.position.set(BX[1], TY - 0.04, 0.03); sp.at((p - 0.5) * 3);
  } };
} });

// 37 ─ Bloom filter: the word chip dips and charges, three coloured hash rays shoot down to three bits; each bit flips on
// with a pop (one was already on and just flashes); the chip hops, satisfied
def('bloom', { name: 'Bloom filter', group: 'structure', dur: 3, emotion: 'bits light per hash', fit: [0.35, 0.2, 0.1], yaw: -0.12, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const N = 10, W = 0.062, X = (i) => -0.279 + i * W, OFF = new T.Color(0xd9d4ca), ON = new T.Color(0xf2b705);
  const start = [0, 1, 0, 0, 1, 0, 0, 0, 1, 0], hits = [2, 4, 7], HC = [0xe5483d, 0x2f8cff, 0x2fd27a], RT = [0.2, 0.28, 0.36];
  const bits = start.map((on, i) => { const m = M.gloss(on ? 0xf2b705 : 0xd9d4ca, { roughness: 0.2, emissive: new T.Color(0xffc84a), emissiveIntensity: on ? 0.25 : 0 }); const l0 = digit(K, '0', 0.036, [0, 0, 0.0262]), l1 = digit(K, '1', 0.036, [0, 0, 0.0262]); const g = K.grp('bit', [K.mesh(K.box(0.054, 0.054, 0.05, 0.012), m, 'bit'), l0, l1], [X(i), 0.055, 0]); g.m = m; g.l0 = l0; g.l1 = l1; g.on = on; return g; });
  const rail = K.mesh(K.box(0.66, 0.024, 0.09, 0.01), M.gloss(0x24262b, { roughness: 0.3 }), 'rail', [0, 0.012, 0]);
  const chip = tile(K, 'cat', 0x2f6fe0, { w: 0.17, h: 0.085, d: 0.05, ink: '#ffffff', ls: 0.07 }); chip.position.set(0, 0.36, 0);
  const rays = HC.map((c) => S.link(M.add(c, 0.9), 0.006)), heads = HC.map((c) => K.glow(c, 0.1, 0));
  const pops = hits.map(() => K.ring(0xffd27a, { flat: false, r0: 0.03, r1: 0.11, op: 0.8 }));
  const sp = K.sparks({ n: 18, seed: 37, c: [0xffffff, 0x9fc6ff], size: 0.02, v: 0.6, spread: 1.6, g: -0.4, life: 0.6, at: [0, 0.4, 0.03] });
  const root = K.grp('bloom', [rail, ...bits, chip, ...rays, ...heads, ...pops, sp]);
  const A = new T.Vector3(), B = new T.Vector3(), cur = new T.Color();
  return { root, update(t, p) {
    const dip = K.bump(p, 0.02, 0.18), hop = K.bump(p, 0.6, 0.74), fade = 1 - K.seg(p, 0.7, 0.86);
    chip.position.y = 0.36 - 0.03 * dip + 0.06 * hop + 0.01 * Math.sin(t * 2); chip.m.emissiveIntensity = 0.5 * K.bump(p, 0.08, 0.3); chip.rotation.z = 0.04 * K.wob(p, 0.6, 0.95, 2);
    hits.forEach((b, j) => { const k = K.seg(p, RT[j], RT[j] + 0.1); A.set(chip.position.x - 0.05 + j * 0.05, chip.position.y - 0.04, 0.01); B.set(X(b), 0.09, 0.01); S.place(rays[j], A, B, E.out(k) * fade); rays[j].visible = k > 0 && fade > 0; heads[j].position.lerpVectors(A, B, E.out(k)); heads[j].material.opacity = k > 0 && k < 1 ? 1 : 0; pops[j].position.set(X(b), 0.055, 0.03); pops[j].at(K.seg(p, RT[j] + 0.1, RT[j] + 0.26)); });
    bits.forEach((g, i) => { const j = hits.indexOf(i), at = j >= 0 ? RT[j] + 0.1 : 9, k = K.seg(p, at, at + 0.05), on = g.on ? 1 : E.sm(k), fl = j >= 0 ? K.bump(p, at - 0.01, at + 0.12) : 0;
      cur.copy(OFF).lerp(ON, on); g.m.color.copy(cur); g.m.emissiveIntensity = 0.25 * on + 0.9 * fl; g.l0.material.opacity = 1 - on; g.l1.material.opacity = on; g.scale.setScalar(1 + 0.22 * fl); g.position.y = 0.055 + 0.02 * fl; });
    sp.at((p - 0.62) * 3);
  } };
} });

// 38 ─ Bitset: eight rocker switches with LEDs; a light wave runs along the panel and flips every switch the mask selects,
// each with a click, its LED and its digit changing
def('bitset', { name: 'Bitset', group: 'structure', dur: 3, emotion: 'switches flip', fit: [0.4, 0.15, 0.2], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const A = [1, 0, 1, 1, 0, 0, 1, 0], MASK = [0, 1, 1, 0, 1, 0, 1, 1], W = 0.07, X = (i) => -0.245 + i * W;
  const panel = K.mesh(K.box(0.62, 0.21, 0.05, 0.022), M.metal(0xaab2bc, 0.32), 'panel', [0, 0.135, -0.02]);
  const sw = A.map((a, i) => {
    const slot = K.mesh(K.box(0.046, 0.072, 0.02, 0.008), M.gloss(0x1e2026, { roughness: 0.3 }), 'switch-slot', [X(i), 0.135, 0.012]);
    const lm = M.gloss(0xf4f1ea, { roughness: 0.2 }), lever = K.grp('lever', [K.mesh(K.box(0.034, 0.05, 0.026, 0.009), lm, 'rocker', [0, 0, 0.012])], [X(i), 0.135, 0.016]);
    const ledM = M.emit(0x3ddc84, a ? 2.2 : 0.05, 0x0c1a10), led = K.mesh(new T.SphereGeometry(0.009, 16, 12), ledM, 'led', [X(i), 0.212, 0.008]), glow = K.glow(0x5dff9e, 0.06, 0); glow.position.set(X(i), 0.212, 0.02);
    const d0 = digit(K, '0', 0.032, [X(i), 0.062, 0.0056]), d1 = digit(K, '1', 0.032, [X(i), 0.062, 0.0056]);
    const ring = K.ring(0xffffff, { flat: false, r0: 0.02, r1: 0.07, op: 0.7, at: [X(i), 0.135, 0.04] });
    return { slot, lever, lm, ledM, led, glow, d0, d1, ring, a, b: a ^ MASK[i], m: MASK[i], at: 0.14 + i * 0.07 };
  });
  const sweep = K.sweep(0xffffff, 0.3), OFFC = new T.Color(0x5a5f69), ONC = new T.Color(0xf4f1ea);
  const root = K.grp('bitset', [panel, ...sw.flatMap((s) => [s.slot, s.lever, s.led, s.glow, s.d0, s.d1, s.ring]), sweep]);
  return { root, update(t, p) {
    sw.forEach((s) => { const k = s.m ? K.seg(p, s.at, s.at + 0.06) : 0, st = s.a + (s.b - s.a) * E.sm(k), rot = s.a + (s.b - s.a) * E.back(k, 2.5);
      s.lever.rotation.x = (0.5 - rot) * 0.7; s.lever.position.z = 0.016 - 0.005 * K.bump(k, 0, 1);
      s.ledM.emissiveIntensity = 0.05 + 2.2 * st; s.lm.color.copy(OFFC).lerp(ONC, st); s.glow.material.opacity = 0.7 * st; s.d0.material.opacity = 1 - st; s.d1.material.opacity = st;
      s.ring.at(s.m ? K.seg(p, s.at + 0.03, s.at + 0.16) : -1); });
    sweep.at(K.seg(p, 0.1, 0.74), [-0.32, 0.2, 0.03], [0.32, 0.2, 0.03]);
  } };
} });

// 39 ─ Matrix: the diagonal lights up like a mirror line, then the off-diagonal tiles swap places in pairs, arcing out toward
// you, until the matrix is its own transpose; the brackets pulse
def('matrix', { name: 'Matrix', group: 'structure', dur: 3, emotion: 'fills, transposes', fit: [0.38, 0.42, 0.06], yaw: -0.15, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const S = 0.12, P = (r, c) => [(c - 1) * S, 0.42 + (1 - r) * S];
  const tiles = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const g = tile(K, r * 3 + c + 1, r === c ? 0xf2b705 : r < c ? 0x2f6fe0 : 0x14a3a0, { w: 0.1, h: 0.1, d: 0.05, ink: r === c ? '#161412' : '#ffffff' }); g.r = r; g.c = c; const q = P(r, c); g.position.set(q[0], q[1], 0); tiles.push(g); }
  const brM = M.metal(0x3a3f48, 0.3), brS = K.path('M 0 0 L 0.05 0 L 0.05 0.018 L 0.018 0.018 L 0.018 0.362 L 0.05 0.362 L 0.05 0.38 L 0 0.38 Z');
  const bl = K.mesh(K.ext(brS, 0.04, 0.008, 3, 4), brM, 'bracket', [-0.215, 0.42, 0]), brr = K.mesh(K.ext(brS, 0.04, 0.008, 3, 4), brM, 'bracket', [0.215, 0.42, 0], [0, PI, 0]);
  const mirM = M.add(0xffd27a, 0), mirror = K.mesh(K.box(0.5, 0.012, 0.012, 0.005), mirM, 'mirror-line', [0, 0.42, 0.04], [0, 0, -PI / 4]);
  const sp = K.sparks({ n: 20, seed: 39, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.8, g: -0.4, life: 0.6, at: [0, 0.42, 0.06] });
  const root = K.grp('matrix', [...tiles, bl, brr, mirror, sp]);
  const T0 = { '01': 0.3, '02': 0.42, '12': 0.54 };
  return { root, update(t, p) {
    mirM.opacity = 0.9 * K.bump(p, 0.08, 0.72); mirror.scale.x = Math.max(0.001, E.out(K.seg(p, 0.08, 0.2)));
    tiles.forEach((g) => { const lo = Math.min(g.r, g.c), hi = Math.max(g.r, g.c);
      if (g.r === g.c) { g.position.set(...P(g.r, g.c), 0); g.m.emissiveIntensity = 0.6 * K.bump(p, 0.1 + g.r * 0.04, 0.3 + g.r * 0.04) + 0.4 * K.bump(p, 0.74, 0.92); g.scale.setScalar(1 + 0.08 * K.bump(p, 0.1 + g.r * 0.04, 0.3 + g.r * 0.04)); return; }
      const a = T0['' + lo + hi], k = K.seg(p, a, a + 0.16), e = E.io(k), A = P(g.r, g.c), B = P(g.c, g.r), up = g.r < g.c;
      g.position.set(K.lerp(A[0], B[0], e), K.lerp(A[1], B[1], e), (up ? 0.15 : -0.05) * Math.sin(PI * k)); g.rotation.z = (up ? 0.3 : -0.3) * Math.sin(PI * k); g.scale.setScalar(1 + 0.12 * Math.sin(PI * k) * (up ? 1 : 0)); g.m.emissiveIntensity = 0.3 * Math.sin(PI * k); });
    const pulse = E.back(K.seg(p, 0.72, 0.86), 2.5) - E.out(K.seg(p, 0.86, 1)) * 0 ; const bs = 1 + 0.12 * K.bump(p, 0.72, 0.9); bl.scale.set(1, bs, 1); brr.scale.set(1, bs, 1); bl.position.x = -0.215 - 0.02 * K.bump(p, 0.72, 0.9) + 0 * pulse; brr.position.x = 0.215 + 0.02 * K.bump(p, 0.72, 0.9);
    sp.at((p - 0.74) * 3);
  } };
} });

// 40 ─ DP table: the inner cells clear, then fill one by one in reading order; for each, the cell above and the cell to the
// left send a bead into it and it pops up with their sum, warmer as values grow; the final 20 shines gold
def('dptable', { name: 'DP table', group: 'structure', dur: 3.4, emotion: 'cells pull from neighbours', fit: [0.4, 0.42, 0.06], yaw: -0.18, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const V = [[1, 1, 1, 1], [1, 2, 3, 4], [1, 3, 6, 10], [1, 4, 10, 20]], S = 0.105, P = (r, c) => [(c - 1.5) * S, 0.42 + (1.5 - r) * S];
  const heat = (v) => new T.Color().setHSL(0.6 - 0.56 * Math.min(1, Math.log(v) / Math.log(20)), 0.78, 0.6);
  const cells = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const g = tile(K, V[r][c], heat(V[r][c]).getHex(), { w: 0.092, h: 0.092, d: 0.05, ink: '#161412' }); const q = P(r, c); g.position.set(q[0], q[1], 0); g.r = r; g.c = c; g.inner = r > 0 && c > 0; g.at = 0.16 + ((r - 1) * 3 + (c - 1)) * 0.07; cells.push(g); }
  const board = K.mesh(K.box(0.46, 0.46, 0.02, 0.02), M.gloss(0x24262b, { roughness: 0.3 }), 'board', [0, 0.42, -0.035]);
  const beads = [0, 1].map(() => K.grp('bead', [K.mesh(new T.SphereGeometry(0.014, 14, 10), M.emit(0xffe08a, 2.4, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.09, 0.9)]));
  const last = cells[15], ring = K.ring(0xffd27a, { flat: false, r0: 0.05, r1: 0.22, op: 0.8, at: [P(3, 3)[0], P(3, 3)[1], 0.04] });
  const sp = K.sparks({ n: 20, seed: 40, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.6, spread: 1.8, g: -0.4, life: 0.6, at: [P(3, 3)[0], P(3, 3)[1], 0.05] });
  const root = K.grp('dptable', [board, ...cells, ...beads, ring, sp]);
  return { root, update(t, p) {
    const clear = E.in(K.seg(p, 0, 0.1)), clearing = p < 0.12; let act = null;
    cells.forEach((g) => { if (!g.inner) { g.m.emissiveIntensity = 0; return; } const k = K.seg(p, g.at, g.at + 0.07); if (k > 0 && k < 1) act = g;
      const s = clearing ? 1 - clear : E.back(K.seg(p, g.at + 0.035, g.at + 0.075), 2.2); g.scale.setScalar(Math.max(0.001, s)); g.m.emissiveIntensity = 0.7 * K.bump(p, g.at + 0.035, g.at + 0.12) + (g === last ? 0.6 * K.bump(p, 0.8, 1) : 0); });
    beads.forEach((b, j) => { if (!act) { b.visible = false; return; } const k = K.seg(p, act.at, act.at + 0.045), from = j ? P(act.r - 1, act.c) : P(act.r, act.c - 1), to = P(act.r, act.c); b.visible = k > 0 && k < 1; b.position.set(K.lerp(from[0], to[0], E.io(k)), K.lerp(from[1], to[1], E.io(k)), 0.04 + 0.03 * Math.sin(PI * k)); });
    last.position.z = 0.03 * K.bump(p, 0.8, 1); ring.at(K.seg(p, 0.8, 0.96)); sp.at((p - 0.8) * 3);
  } };
} });

// 41 ─ Call stack: f(1) and then f(0) are pushed on top with a thud; the base case glows green; f(0) pops off and drops its
// return value into f(1), which pops in turn and hands the value down to f(2); the top pointer follows
def('callstack', { name: 'Call stack', group: 'structure', dur: 3.4, emotion: 'frames push and pop', fit: [0.38, 0.28, 0.12], yaw: -0.3, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const H = 0.075, Y = (i) => 0.045 + i * (H + 0.008);
  const frames = [['main', 0x5a5f69], ['f(3)', 0x2f6fe0], ['f(2)', 0x14a3a0], ['f(1)', 0x7a4dff], ['f(0)', 0xe85a4f]].map(([s, c], i) => { const g = tile(K, s, c, { w: 0.34, h: H, d: 0.18, ink: '#ffffff', ls: 0.052, glow: 0xffd27a }); g.position.set(0, Y(i), 0); return g; });
  const ptr = K.grp('top-pointer', [K.mesh(new T.ConeGeometry(0.02, 0.045, 20), M.gloss(0xf2b705, { roughness: 0.18 }), 'pointer', [0, 0, 0], [0, 0, PI / 2]), K.mesh(new T.PlaneGeometry(0.08, 0.04), new T.MeshBasicMaterial({ name: 'top-label', map: K.label('top', { w: 256, h: 128, size: 90, color: '#5a5248' }), transparent: true, depthWrite: false }), 'top-label', [0.065, 0, 0])]);
  const val = tile(K, '1', 0xf2b705, { w: 0.05, h: 0.05, d: 0.03 });
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.05, r1: 0.22, op: 0.7 }), sp = K.sparks({ n: 16, seed: 41, c: [0xffe08a, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.6, life: 0.5 });
  const root = K.grp('callstack', [...frames, ptr, val, ring, sp]);
  const GRN = new T.Color(0x5dff9e), GOLD = new T.Color(0xffd27a);
  return { root, update(t, p) {
    const push = (i, a) => { const k = K.seg(p, a, a + 0.12), land = K.bump(p, a + 0.12, a + 0.17); return [Y(i) + 0.4 * (1 - E.in2(k)), land, k > 0]; };
    const pop = (a) => K.seg(p, a, a + 0.12);
    [[3, 0.06, 0.66], [4, 0.22, 0.5]].forEach(([i, a, b]) => { const g = frames[i], [y, land, on] = push(i, a), k = pop(b);
      g.visible = on && k < 1; g.position.set(0, y + 0.32 * E.in(k), 0); g.rotation.z = -0.35 * k; g.scale.set((1 + 0.05 * land) * (1 - 0.5 * k), (1 - 0.12 * land) * (1 - 0.5 * k), 1 - 0.5 * k); });
    const thud = K.bump(p, 0.18, 0.23) + K.bump(p, 0.34, 0.39); frames.slice(0, 3).forEach((g, i) => { g.scale.y = 1 - 0.06 * thud; g.position.y = Y(i) - 0.004 * i * thud; });
    frames[4].m.emissive.copy(GRN); frames[4].m.emissiveIntensity = 0.8 * K.bump(p, 0.38, 0.52);
    frames[3].m.emissive.copy(GOLD); frames[3].m.emissiveIntensity = 0.7 * K.bump(p, 0.58, 0.7); frames[2].m.emissive.copy(GOLD); frames[2].m.emissiveIntensity = 0.7 * K.bump(p, 0.74, 0.92);
    const lv = (a, b, k) => K.lerp(a, b, E.io(k)); let ty = lv(Y(2), Y(3), K.seg(p, 0.14, 0.2)); if (p > 0.3) ty = lv(Y(3), Y(4), K.seg(p, 0.3, 0.36)); if (p > 0.52) ty = lv(Y(4), Y(3), K.seg(p, 0.52, 0.58)); if (p > 0.68) ty = lv(Y(3), Y(2), K.seg(p, 0.68, 0.74));
    ptr.position.set(0.215, ty, 0.03); ptr.position.x += 0.008 * Math.sin(t * 4);
    const r1 = K.seg(p, 0.52, 0.6), r2 = K.seg(p, 0.68, 0.76), rk = r2 > 0 ? r2 : r1, ya = r2 > 0 ? Y(3) : Y(4), yb = r2 > 0 ? Y(2) : Y(3);
    val.visible = (r1 > 0 && r1 < 1) || (r2 > 0 && r2 < 1); val.position.set(-0.1 + 0.05 * Math.sin(PI * rk), K.lerp(ya + 0.08, yb + 0.02, E.io(rk)), 0.1); val.rotation.y = 2 * PI * rk;
    ring.position.set(0, Y(2), 0.1); ring.at(K.seg(p, 0.76, 0.92)); sp.position.set(-0.1, Y(2) + 0.04, 0.1); sp.at((p - 0.76) * 3);
  } };
} });

// 42 ─ Recursion tree: the calls fold back into the root, then branch down level by level (f3 → f2, f1 → f1, f0); the base
// cases glow, and the answers climb back up as gold value badges until the root shows 2
def('rectree', { name: 'Recursion tree', group: 'structure', dur: 3.4, emotion: 'calls branch, answers return', fit: [0.42, 0.4, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const N = [['f3', 0, 0.64, -1, 2, 0], ['f2', -0.16, 0.42, 0, 1, 1], ['f1', 0.16, 0.42, 0, 1, 1], ['f1', -0.26, 0.2, 1, 1, 2], ['f0', -0.06, 0.2, 1, 0, 2]];
  const base = [2, 3, 4], bt = [0.48, 0.46, 0.46], VT = [0.76, 0.62, 0.5, 0.48, 0.48];
  const ns = N.map(([s, x, y, , , lv], i) => { const n = S.node(s, base.indexOf(i) >= 0 ? 0x14a3a0 : 0x2f6fe0, 0.05); n.home = S.V(x, y); n.lv = lv; n.par = N[i][3]; return n; });
  const edgeM = M.metal(0xd8dde4, 0.22), edges = ns.slice(1).map((n) => S.link(edgeM, 0.007));
  const badges = N.map(([, , , , v]) => tile(K, v, 0xf2b705, { w: 0.05, h: 0.05, d: 0.03 }));
  const beads = ns.slice(1).map(() => K.glow(0xffd27a, 0.08, 0));
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.06, r1: 0.3, op: 0.7, at: [0, 0.64, -0.01] }), sp = K.sparks({ n: 22, seed: 42, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.8, g: -0.5, life: 0.6, at: [0, 0.66, 0.05] });
  const root = K.grp('rectree', [...edges, ...ns, ...badges, ...beads, ring, sp]);
  const TEAL = new T.Color(0x5fe3d0), GOLD = new T.Color(0xffd27a);
  return { root, update(t, p) {
    const fold = E.in(K.seg(p, 0, 0.08)), folding = p < 0.1;
    ns.forEach((n, i) => { if (n.par < 0) { n.position.copy(n.home); return; } const P0 = ns[n.par].position, a = n.lv === 1 ? 0.1 : 0.24, k = folding ? 1 - fold : E.back(K.seg(p, a, a + 0.14), 1.6);
      n.position.copy(P0).lerp(n.home, k); n.scale.setScalar(Math.max(0.001, Math.min(1.1, folding ? 1 - fold : k))); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i);
      const b = base.indexOf(i); n.m.emissive.copy(b >= 0 ? TEAL : GOLD); n.m.emissiveIntensity = b >= 0 ? 0.7 * K.bump(p, 0.38, bt[b] + 0.06) : 0; });
    ns[0].m.emissiveIntensity = 0.6 * K.bump(p, 0.74, 0.94); ns[1].m.emissive.copy(GOLD); ns[1].m.emissiveIntensity = 0.5 * K.bump(p, 0.6, 0.72);
    ns.slice(1).forEach((n, j) => { S.place(edges[j], ns[n.par].position, n.position); const a = n.lv === 2 ? 0.5 : 0.62, k = K.seg(p, a, a + 0.1); beads[j].position.lerpVectors(n.position, ns[n.par].position, E.io(k)); beads[j].position.z = 0.06; beads[j].material.opacity = k > 0 && k < 1 ? 1 : 0; });
    badges.forEach((g, i) => { const k = folding ? 1 - fold : E.back(K.seg(p, VT[i], VT[i] + 0.08), 2.2); g.scale.setScalar(Math.max(0.001, k)); g.position.set(ns[i].position.x + 0.058, ns[i].position.y + 0.045, 0.04); });
    ring.at(K.seg(p, 0.76, 0.94)); sp.at((p - 0.76) * 3);
  } };
} });

// 43 ─ Memo cache: the call chip f(4) flies to the cache; a scan line runs down the cards, f(4)=3 lights green and pops
// forward with a zap and a HIT badge, the value 3 flies straight back to the caller, which flashes and swallows it
def('memo', { name: 'Memo cache', group: 'structure', dur: 3, emotion: 'a repeat call hits the cache', fit: [0.4, 0.33, 0.1], yaw: -0.25, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const cab = M.gloss(0x2a2d35, { roughness: 0.25 }), CX = 0.12;
  const shelf = K.grp('cache', [K.mesh(K.box(0.27, 0.42, 0.03, 0.015), cab, 'cache-back', [0, 0, -0.06]), K.mesh(K.box(0.27, 0.03, 0.15, 0.012), cab, 'shelf', [0, -0.2, 0]), K.mesh(K.box(0.27, 0.03, 0.15, 0.012), cab, 'shelf', [0, 0.2, 0]), K.mesh(K.box(0.03, 0.42, 0.15, 0.012), cab, 'side', [-0.135, 0, 0]), K.mesh(K.box(0.03, 0.42, 0.15, 0.012), cab, 'side', [0.135, 0, 0])], [CX, 0.33, 0]);
  const CY = [0.44, 0.33, 0.22];
  const cards = ['f(2)=1', 'f(3)=2', 'f(4)=3'].map((s, i) => { const g = tile(K, s, 0xf4f1ea, { w: 0.21, h: 0.078, d: 0.03, ls: 0.046, glow: 0x5dff9e }); g.position.set(CX, CY[i], 0.02); return g; });
  const HOME = [-0.25, 0.3];
  const call = tile(K, 'f(4)', 0x2f6fe0, { w: 0.13, h: 0.075, d: 0.05, ink: '#ffffff', ls: 0.05, glow: 0x5dff9e }), val = tile(K, '3', 0xf2b705, { w: 0.055, h: 0.055, d: 0.035 });
  const hit = tile(K, 'HIT', 0x22a06b, { w: 0.11, h: 0.05, d: 0.03, ink: '#ffffff', ls: 0.036 });
  const scanM = M.add(0x7fd6ff, 0), scan = K.mesh(K.box(0.23, 0.008, 0.012, 0.003), scanM, 'scan-line');
  const zap = K.star(0xffffff, 0.32, 0), ring = K.ring(0x5dff9e, { flat: false, r0: 0.06, r1: 0.24, op: 0.8 }), sp = K.sparks({ n: 22, seed: 43, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.8, spread: 1.6, g: -0.5, life: 0.6 });
  const root = K.grp('memo', [shelf, ...cards, call, val, hit, scan, zap, ring, sp]);
  return { root, update(t, p) {
    const go = E.io(K.seg(p, 0.04, 0.24)), back = E.io(K.seg(p, 0.66, 0.82)), cx = K.lerp(HOME[0], -0.07, go - back), cy = K.lerp(HOME[1], CY[2], go - back) + 0.05 * Math.sin(PI * K.seg(p, 0.04, 0.24));
    call.position.set(cx, cy + 0.01 * Math.sin(t * 2.4), 0.03); call.rotation.y = 0.3 * Math.sin(t * 1.2) * (1 - go);
    const sk = K.seg(p, 0.24, 0.42); scan.visible = sk > 0 && sk < 1; scan.position.set(CX, K.lerp(0.5, CY[2], E.io(sk)), 0.04); scanM.opacity = 0.9;
    cards.forEach((g, i) => { const scanned = K.bump(sk, i * 0.4 - 0.1, i * 0.4 + 0.25); g.m.emissiveIntensity = i === 2 ? 0.9 * K.bump(p, 0.4, 0.82) : 0.3 * scanned; });
    const pop = E.back(K.seg(p, 0.42, 0.52), 2) * (1 - E.io(K.seg(p, 0.8, 0.94))); cards[2].position.z = 0.02 + 0.06 * pop; cards[2].scale.setScalar(1 + 0.1 * pop);
    zap.position.set(CX - 0.1, CY[2] + 0.03, 0.1); zap.material.opacity = K.bump(p, 0.42, 0.52); zap.material.rotation = t * 2;
    hit.position.set(CX, 0.6 + 0.02 * Math.sin(t * 3), 0.05); hit.scale.setScalar(Math.max(0.001, E.back(K.seg(p, 0.44, 0.54), 2.4) * (1 - E.in(K.seg(p, 0.84, 0.94)))));
    const vk = K.seg(p, 0.5, 0.64), swallow = E.in(K.seg(p, 0.82, 0.92)); val.visible = vk > 0 && swallow < 1;
    val.position.set(vk < 1 ? K.lerp(CX, cx, E.io(vk)) : cx, vk < 1 ? K.lerp(CY[2], cy + 0.07, E.io(vk)) + 0.1 * Math.sin(PI * vk) : cy + 0.07 - 0.05 * swallow, 0.06); val.scale.setScalar(Math.max(0.001, 1 - swallow)); val.rotation.y = 2 * PI * vk;
    call.m.emissiveIntensity = 0.8 * K.bump(p, 0.62, 0.78) + 0.6 * K.bump(p, 0.86, 0.98); call.scale.setScalar(1 + 0.1 * K.bump(p, 0.86, 0.98));
    ring.position.set(CX, CY[2], 0.06); ring.at(K.seg(p, 0.42, 0.62)); sp.position.set(CX, CY[2], 0.06); sp.at((p - 0.42) * 3);
  } };
} });

// 44 ─ Sliding window: a gold frame covers three cells and slides one cell at a time; the cell that leaves dips and drops a
// red bead, the one that enters pulses in, and the sum badge changes; on the best window (11) the frame flashes and rings
def('window', { name: 'Sliding window', group: 'structure', dur: 3.4, emotion: 'frame slides along', fit: [0.36, 0.13, 0.2], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const V = [2, 1, 5, 1, 3, 2, 6, 1], W = 0.075, X = (i) => -0.2625 + i * W, SUMS = [8, 7, 9, 6, 11], ST = [0.12, 0.28, 0.44, 0.6];
  const cells = V.map((v, i) => { const g = tile(K, v, 0xf4f1ea, { w: 0.066, h: 0.066, d: 0.06 }); g.position.set(X(i), 0.05, 0); return g; });
  const gold = M.metal(C.gold, 0.16), fw = 3 * W + 0.014, fh = 0.1;
  const frame = K.grp('window', [K.mesh(K.box(fw, 0.012, 0.08, 0.005), gold, 'frame-top', [0, fh / 2, 0]), K.mesh(K.box(fw, 0.012, 0.08, 0.005), gold, 'frame-bottom', [0, -fh / 2, 0]), K.mesh(K.box(0.012, fh + 0.012, 0.08, 0.005), gold, 'frame-side', [-fw / 2, 0, 0]), K.mesh(K.box(0.012, fh + 0.012, 0.08, 0.005), gold, 'frame-side', [fw / 2, 0, 0])]);
  const badges = SUMS.map((s, i) => tile(K, s, i === 4 ? 0xf2b705 : 0x2f6fe0, { w: 0.075, h: 0.058, d: 0.035, ink: i === 4 ? '#161412' : '#ffffff' }));
  const minus = K.glow(0xff5a4a, 0.1, 0), plus = K.glow(0x5dff9e, 0.1, 0), halo = K.glow(0xffd27a, 0.5, 0);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.1, r1: 0.3, op: 0.7 }), sp = K.sparks({ n: 20, seed: 44, c: [0xffe08a, 0xffffff], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.6 });
  const root = K.grp('window-root', [...cells, frame, ...badges, minus, plus, halo, ring, sp]);
  return { root, update(t, p) {
    let pos = 0; ST.forEach((a) => { pos += E.back(K.seg(p, a, a + 0.12), 1.4); });
    const fx = X(1) + pos * W; frame.position.set(fx, 0.05, 0); frame.scale.setScalar(1 + 0.08 * K.bump(p, 0.74, 0.88));
    let cur = 0; ST.forEach((a) => { if (p >= a + 0.06) cur++; });
    badges.forEach((g, i) => { const on = i === cur, k = i === 0 ? 1 - K.seg(p, ST[0] + 0.04, ST[0] + 0.08) : K.seg(p, ST[i - 1] + 0.06, ST[i - 1] + 0.12) * (i < 4 ? 1 - K.seg(p, ST[i] + 0.04, ST[i] + 0.08) : 1); g.visible = k > 0.01 || on; g.scale.setScalar(Math.max(0.001, i === 0 && p < ST[0] ? 1 : E.back(Math.min(1, k * 1.2), 2))); g.position.set(fx, 0.155 + 0.008 * Math.sin(t * 2.5), 0.01); });
    cells.forEach((g, i) => { const inside = i >= Math.round(pos) && i < Math.round(pos) + 3 ? 1 : 0; g.m.emissiveIntensity = 0.12 * inside; g.position.y = 0.05; });
    ST.forEach((a, s) => { const k = K.seg(p, a, a + 0.12); if (k <= 0 || k >= 1) return; cells[s].position.y = 0.05 - 0.02 * Math.sin(PI * k); cells[s + 3].position.y = 0.05 + 0.02 * Math.sin(PI * k); cells[s + 3].m.emissiveIntensity = 0.7 * Math.sin(PI * k);
      minus.position.set(X(s), 0.05 + 0.12 * k, 0.05); minus.material.opacity = Math.sin(PI * k); plus.position.set(X(s + 3), 0.05 + 0.1 * (1 - k), 0.05); plus.material.opacity = Math.sin(PI * k); });
    if (!ST.some((a) => p > a && p < a + 0.12)) { minus.material.opacity = 0; plus.material.opacity = 0; }
    halo.position.set(fx, 0.05, -0.04); halo.material.opacity = 0.8 * K.bump(p, 0.74, 0.95); ring.position.set(fx, 0.05, 0.03); ring.at(K.seg(p, 0.74, 0.92)); sp.position.set(fx, 0.16, 0.04); sp.at((p - 0.74) * 3);
  } };
} });

// 45 ─ Two pointers: L and R stand at the ends of a sorted row; each step one of them hops inward (the sum badge turns blue
// for too small, red for too big) until 4 + 9 hits the target 13: both cells glow green and an arc links them
def('twoptr', { name: 'Two pointers', group: 'structure', dur: 3.4, emotion: 'walk inward and meet', fit: [0.36, 0.17, 0.2], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const V = [1, 3, 4, 6, 8, 9, 11], W = 0.08, X = (i) => -0.24 + i * W;
  const cells = V.map((v, i) => { const g = tile(K, v, 0xf4f1ea, { w: 0.07, h: 0.07, d: 0.06, glow: 0x5dff9e }); g.position.set(X(i), 0.05, 0); return g; });
  const ptr = (c, s) => K.grp('pointer-' + s, [K.mesh(new T.ConeGeometry(0.024, 0.045, 24), M.gloss(c, { roughness: 0.18 }), 'tip', [0, -0.03, 0], [PI, 0, 0]), K.mesh(new T.SphereGeometry(0.03, 24, 16), M.gloss(c, { roughness: 0.16 }), 'head', [0, 0.018, 0]), digit(K, s, 0.04, [0, 0.018, 0.0312], '#ffffff')]);
  const Lp = ptr(0xe5483d, 'L'), Rp = ptr(0x2f6fe0, 'R');
  const SUM = [[12, 0x2f6fe0], [14, 0xe5483d], [12, 0x2f6fe0], [13, 0x22a06b]], STEP = [[0, 0, 1, 0.14], [1, 6, 5, 0.34], [0, 1, 2, 0.54]];
  const badges = SUM.map(([s, c]) => tile(K, s, c, { w: 0.075, h: 0.058, d: 0.035, ink: '#ffffff' }));
  const target = tile(K, 'target 13', 0x24262b, { w: 0.2, h: 0.05, d: 0.03, ink: '#ffd27a', ls: 0.036 }); target.position.set(0.17, 0.33, -0.02);
  const arcM = M.gloss(0x22a06b, { roughness: 0.2, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0.4 }), arc = K.mesh(new T.TorusGeometry((X(5) - X(2)) / 2, 0.007, 8, 48, PI), arcM, 'match-arc', [(X(2) + X(5)) / 2, 0.09, 0.02]);
  const ring = K.ring(0x5dff9e, { flat: false, r0: 0.08, r1: 0.26, op: 0.7 }), sp = K.sparks({ n: 22, seed: 45, c: [0x9ff2c6, 0xffffff], size: 0.022, v: 0.7, spread: 1.6, g: -0.5, life: 0.6 });
  const root = K.grp('twoptr', [...cells, Lp, Rp, ...badges, target, arc, ring, sp]);
  return { root, update(t, p) {
    const at = [0, 6]; let hopY = [0, 0], cur = 0;
    STEP.forEach(([w, a, b, s], n) => { const k = K.seg(p, s, s + 0.12); if (k > 0) { at[w] = K.lerp(a, b, E.io(k)); hopY[w] = 0.06 * Math.sin(PI * k); } if (p >= s + 0.08) cur = n + 1; });
    const land = (s) => K.bump(p, s + 0.11, s + 0.17);
    Lp.position.set(K.lerp(X(0), X(6), at[0] / 6), 0.17 + hopY[0], 0); Rp.position.set(K.lerp(X(0), X(6), at[1] / 6), 0.17 + hopY[1], 0);
    const lL = land(0.14) + land(0.54), lR = land(0.34); Lp.scale.set(1 + 0.15 * lL, 1 - 0.2 * lL, 1); Rp.scale.set(1 + 0.15 * lR, 1 - 0.2 * lR, 1);
    const mx = (Lp.position.x + Rp.position.x) / 2;
    badges.forEach((g, i) => { const on = i === cur, k = on ? E.back(i === 0 ? 1 : K.seg(p, STEP[i - 1][3] + 0.08, STEP[i - 1][3] + 0.14), 2.4) : 0; g.visible = on; g.scale.setScalar(Math.max(0.001, k)); g.position.set(mx, 0.27 + 0.008 * Math.sin(t * 2.5), 0); });
    const win = E.sm(K.seg(p, 0.66, 0.74)); [2, 5].forEach((i) => { cells[i].m.emissiveIntensity = 0.8 * win; cells[i].position.y = 0.05 + 0.015 * K.bump(p, 0.66, 0.8); });
    const ak = E.back(K.seg(p, 0.66, 0.78), 2); arc.visible = ak > 0.01; arc.scale.set(1, Math.max(0.001, ak), 1);
    ring.position.set(mx, 0.13, 0.03); ring.at(K.seg(p, 0.68, 0.88)); sp.position.set(mx, 0.2, 0.04); sp.at((p - 0.68) * 3);
  } };
} });

// Shared with later structure files (explainer-gl-structures-4.js and on).
X.kit3 = { kit2, tile, digit };
})();
