// explainer-gl-structures-2.js: structures 26-35: dlist, cqueue, deque, trie, bst, avl, rbtree, segtree, fenwick, dsu.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
// Shared bits for node-and-edge structures: a labelled glossy node, a link that can follow moving nodes, a growing arrow.
const kit2 = (K) => {
  const { T, M } = K, UP = new T.Vector3(0, 1, 0), tmp = new T.Vector3();
  const linkG = new T.CylinderGeometry(1, 1, 1, 12); linkG.translate(0, 0.5, 0);
  const node = (val, color, r = 0.045, ink = '#ffffff', name = 'node') => { const m = M.gloss(color, { roughness: 0.16, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp(name, [K.mesh(new T.SphereGeometry(r, 36, 24), m, name), K.mesh(new T.PlaneGeometry(r * 2.1, r * 2.1), new T.MeshBasicMaterial({ name: 'label', map: K.label(String(val), { size: 170, color: ink }), transparent: true, depthWrite: false }), 'label', [0, 0, r + 0.002])]); g.m = m; return g; };
  const link = (mat, r = 0.008) => { const m = K.mesh(linkG, mat, 'edge'); m.r = r; return m; };
  const place = (m, A, B, k = 1) => { tmp.subVectors(B, A); const L = tmp.length() * k; m.position.copy(A); if (L < 1e-5) { m.scale.set(0.0001, 0.0001, 0.0001); return; } m.quaternion.setFromUnitVectors(UP, tmp.normalize()); m.scale.set(m.r, L, m.r); };
  const arrow = (mat, r = 0.007) => { const g = K.grp('arrow', [K.mesh(linkG, mat, 'arrow-shaft'), K.mesh(new T.ConeGeometry(r * 2.6, r * 6, 16), mat, 'arrow-head')]); g.r = r; return g; };
  const placeArrow = (g, A, B, k = 1, pad = 0) => { tmp.subVectors(B, A); const full = tmp.length(), L = Math.max(0, full - 2 * pad) * k; const dir = tmp.normalize(); g.position.copy(A).addScaledVector(dir, pad); g.quaternion.setFromUnitVectors(UP, dir); g.children[0].scale.set(g.r, Math.max(0.0001, L - g.r * 5), g.r); g.children[1].position.set(0, Math.max(0.0001, L - g.r * 3), 0); g.visible = k > 0.01; };
  return { node, link, place, arrow, placeArrow, V: (x, y, z = 0) => new T.Vector3(x, y, z) };
};

// 26 ─ Doubly linked list: four nodes pop in, the next-links grow left to right, the prev-links grow back, and a bead runs
// forward along the top and home along the bottom
def('dlist', { name: 'Doubly linked list', group: 'structure', dur: 3.2, emotion: 'nodes link both ways', fit: [0.46, 0.32, 0.08], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const vals = [7, 3, 9, 5], xs = vals.map((_, i) => -0.27 + i * 0.18), Y = 0.32;
  const nodes = vals.map((v, i) => { const m = M.gloss(0xf4f1ea, { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp('node', [K.mesh(K.box(0.1, 0.1, 0.07, 0.022), m, 'node'), K.decal(K.label(String(v), { size: 160, color: '#161412' }), 0.07, 0.07, 'value')], [xs[i], Y, 0]); g.children[1].position.z = 0.0355; g.m = m; return g; });
  const fwdM = M.gloss(0x2f6fe0, { roughness: 0.2 }), backM = M.gloss(0xff8a1e, { roughness: 0.2 });
  const fwd = [0, 1, 2].map(() => S.arrow(fwdM)), back = [0, 1, 2].map(() => S.arrow(backM));
  const bead = K.glow(0xffe08a, 0.08, 0);
  const root = K.grp('dlist', [...nodes, ...fwd, ...back, bead]);
  const A = S.V(0, 0), B = S.V(0, 0);
  return { root, update(t, p) {
    const shrink = E.in(K.seg(p, 0, 0.05));
    nodes.forEach((n, i) => { const k = p < 0.06 ? 1 - shrink : E.back(K.seg(p, 0.06 + i * 0.05, 0.16 + i * 0.05), 2); n.scale.setScalar(Math.max(0.001, k)); });
    fwd.forEach((a, i) => { A.set(xs[i] + 0.05, Y + 0.025, 0); B.set(xs[i + 1] - 0.05, Y + 0.025, 0); S.placeArrow(a, A, B, p < 0.06 ? 1 - shrink : E.out(K.seg(p, 0.3 + i * 0.06, 0.38 + i * 0.06))); });
    back.forEach((a, i) => { A.set(xs[i + 1] - 0.05, Y - 0.025, 0); B.set(xs[i] + 0.05, Y - 0.025, 0); S.placeArrow(a, A, B, p < 0.06 ? 1 - shrink : E.out(K.seg(p, 0.5 + (2 - i) * 0.06, 0.58 + (2 - i) * 0.06))); });
    const go = K.seg(p, 0.7, 0.82), ret = K.seg(p, 0.82, 0.96), on = go > 0 && ret < 1;
    const bx = ret > 0 ? K.lerp(xs[3], xs[0], E.io(ret)) : K.lerp(xs[0], xs[3], E.io(go)), by = ret > 0 ? Y - 0.025 : Y + 0.025;
    bead.position.set(bx, by, 0.02); bead.material.opacity = on ? 1 : 0;
    nodes.forEach((n) => { n.m.emissiveIntensity = on ? 0.6 * Math.max(0, 1 - Math.abs(n.position.x - bx) / 0.08) : 0; });
  } };
} });

// 27 ─ Circular buffer: balls ride a ring of slots; the tail pointer adds balls as it steps round, the head pointer chases
// it and takes them off
def('cqueue', { name: 'Circular buffer', group: 'structure', dur: 3.2, emotion: 'head and tail chase round', fit: [0.44, 0.4, 0.06], sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const N = 8, R = 0.22, Y = 0.4;
  const ang = (i) => PI / 2 - (i * 2 * PI) / N;
  const slots = []; for (let i = 0; i < N; i++) { const a = ang(i); slots.push(K.mesh(K.box(0.09, 0.07, 0.05, 0.016), M.gloss(0xf4f1ea, { roughness: 0.2 }), 'slot', [R * Math.cos(a), Y + R * Math.sin(a), -0.02], [0, 0, a - PI / 2])); }
  const hub = K.mesh(new T.TorusGeometry(R, 0.006, 8, 64), M.metal(C.chrome, 0.2), 'ring', [0, Y, -0.04]);
  const COL = [C.red, 0x2f6fe0, C.yellow, C.green, C.purple, C.orange, 0x14a3a0, C.pink];
  const balls = COL.map((c) => K.mesh(new T.SphereGeometry(0.028, 24, 16), M.gloss(c, { roughness: 0.15 }), 'item'));
  const ptr = (c, lab) => K.grp('pointer', [K.mesh(new T.ConeGeometry(0.022, 0.05, 20), M.gloss(c, { roughness: 0.2 }), 'pointer-tip', [0, -0.025, 0], [PI, 0, 0]), K.mesh(new T.PlaneGeometry(0.05, 0.05), new T.MeshBasicMaterial({ name: 'pointer-label', map: K.label(lab, { size: 150, color: '#161412' }), transparent: true, depthWrite: false }), 'pointer-label', [0, 0.03, 0])]);
  const head = ptr(0x22b864, 'H'), tail = ptr(0xff8a1e, 'T');
  const root = K.grp('cqueue', [hub, ...slots, ...balls, head, tail]);
  const place = (g, f, out) => { const a = ang(f); g.position.set((R + out) * Math.cos(a), Y + (R + out) * Math.sin(a), 0.02); g.rotation.z = a - PI / 2; };
  return { root, update(t, p) {
    const tSteps = [0.12, 0.3, 0.48, 0.66], hSteps = [0.22, 0.4, 0.58, 0.76];
    const tf = 3 + tSteps.reduce((s, a) => s + E.io(K.seg(p, a, a + 0.1)), 0), hf = 0 + hSteps.reduce((s, a) => s + E.io(K.seg(p, a, a + 0.1)), 0);
    const back = E.io(K.seg(p, 0.86, 1)), T0 = tf - 4 * back, H0 = hf - 4 * back;
    place(tail, T0 - 0.5, 0.1); place(head, H0, 0.1);
    balls.forEach((b, i) => { let k = 0; const addAt = i >= 3 ? tSteps[i - 3] : -1, remAt = i < 4 ? hSteps[i] : 2; if (i < 3) k = 1; else if (i < 7) k = E.back(K.seg(p, addAt, addAt + 0.1), 2); if (remAt < 2) k *= 1 - E.in(K.seg(p, remAt, remAt + 0.1)); if (back > 0) k = i < 3 ? back : (i < 7 ? 1 - back : 0) * (i < 4 ? 0 : 1); const a = ang(i); const out = remAt < 2 ? 0.12 * E.in(K.seg(p, remAt, remAt + 0.1)) * (back > 0 ? 0 : 1) : 0; b.position.set((R + out) * Math.cos(a), Y + (R + out) * Math.sin(a), 0.03); b.scale.setScalar(Math.max(0.001, k)); });
  } };
} });

// 28 ─ Deque: a ball rolls in at the front, another at the back, then the front one rolls out the left and the back one
// out the right; each end's arrow lights as it is used
def('deque', { name: 'Deque', group: 'structure', dur: 3.2, emotion: 'in and out at both ends', fit: [0.46, 0.24, 0.12], yaw: -0.2, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const Y = 0.2;
  const tube = K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.56, 48, 1, true).rotateZ(PI / 2), M.glass(0xffffff, { opacity: 0.2 }), 'tube', [0, Y, 0]); tube.renderOrder = 3;
  const rims = [-0.28, 0.28].map((x) => K.mesh(new T.TorusGeometry(0.06, 0.009, 10, 40), M.metal(C.chrome, 0.15), 'rim', [x, Y, 0], [0, PI / 2, 0]));
  const stands = [-0.16, 0.16].map((x) => K.mesh(K.box(0.05, Y - 0.055, 0.1, 0.012), M.gloss(0x26272c), 'cradle', [x, (Y - 0.055) / 2, 0]));
  const xs = [-0.2, -0.1, 0, 0.1, 0.2];
  const mid = [0x2f6fe0, C.yellow, C.green].map((c, i) => K.mesh(new T.SphereGeometry(0.045, 32, 20), M.gloss(c, { roughness: 0.15 }), 'item', [xs[i + 1], Y, 0]));
  const A = K.mesh(new T.SphereGeometry(0.045, 32, 20), M.gloss(C.red, { roughness: 0.15 }), 'front-item'), B = K.mesh(new T.SphereGeometry(0.045, 32, 20), M.gloss(C.purple, { roughness: 0.15 }), 'back-item');
  const arrM = [M.emit(0x7fd6ff, 0.2, 0x0b2a33), M.emit(0x7fd6ff, 0.2, 0x0b2a33)];
  const arrows = [-1, 1].map((s, i) => K.grp('end-arrows', [K.mesh(new T.ConeGeometry(0.018, 0.04, 16).rotateZ(PI / 2), arrM[i], 'in-arrow', [0, 0.03, 0]), K.mesh(new T.ConeGeometry(0.018, 0.04, 16).rotateZ(-PI / 2), arrM[i], 'out-arrow', [0, -0.03, 0])], [s * 0.36, Y, 0]));
  const root = K.grp('deque', [tube, ...rims, ...stands, ...mid, A, B, ...arrows]);
  return { root, update(t, p) {
    const aIn = E.out(K.seg(p, 0.08, 0.24)), bIn = E.out(K.seg(p, 0.26, 0.42)), aOut = E.in(K.seg(p, 0.5, 0.64)), bOut = E.in(K.seg(p, 0.66, 0.8));
    A.position.set(K.lerp(-0.5, xs[0], aIn) - 0.32 * aOut, Y, 0); A.visible = aIn > 0 && aOut < 1; A.rotation.z = -A.position.x / 0.045;
    B.position.set(K.lerp(0.5, xs[4], bIn) + 0.32 * bOut, Y, 0); B.visible = bIn > 0 && bOut < 1; B.rotation.z = -B.position.x / 0.045;
    mid.forEach((m, i) => { m.position.x = xs[i + 1] + 0.008 * (K.bump(p, 0.22, 0.3) - K.bump(p, 0.4, 0.48)); });
    arrows[0].children[0].scale.setScalar(1 + 0.5 * K.bump(p, 0.08, 0.24)); arrows[0].children[1].scale.setScalar(1 + 0.5 * K.bump(p, 0.5, 0.64));
    arrows[1].children[0].scale.setScalar(1 + 0.5 * K.bump(p, 0.26, 0.42)); arrows[1].children[1].scale.setScalar(1 + 0.5 * K.bump(p, 0.66, 0.8));
    arrM[0].emissiveIntensity = 0.2 + 2 * Math.max(K.bump(p, 0.08, 0.24), K.bump(p, 0.5, 0.64)); arrM[1].emissiveIntensity = 0.2 + 2 * Math.max(K.bump(p, 0.26, 0.42), K.bump(p, 0.66, 0.8));
  } };
} });

// 29 ─ Trie: "cat", "car" and "code" are inserted letter by letter; a bead runs each word's path, new letters pop in,
// shared prefixes light up, and every word's last letter gets a gold ring
def('trie', { name: 'Trie', group: 'structure', dur: 3.4, emotion: 'letters branch into words', fit: [0.46, 0.46, 0.04], sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const P = { root: [0, 0.8], c: [0, 0.64], a: [-0.14, 0.48], o: [0.14, 0.48], t: [-0.23, 0.32], r: [-0.06, 0.32], d: [0.14, 0.32], e: [0.14, 0.16] };
  const nodes = {}; Object.keys(P).forEach((k) => { const n = S.node(k === 'root' ? '·' : k, k === 'root' ? 0x24262b : 0x2f6fe0, 0.042); n.position.set(P[k][0], P[k][1], 0); nodes[k] = n; });
  const edgeM = M.metal(0xc8ced6, 0.25), E2 = [['root', 'c'], ['c', 'a'], ['a', 't'], ['a', 'r'], ['c', 'o'], ['o', 'd'], ['d', 'e']].map(([a, b]) => { const m = S.link(edgeM); m.a = a; m.b = b; return m; });
  const ends = ['t', 'r', 'e'].map((k) => { const r = K.mesh(new T.TorusGeometry(0.052, 0.006, 10, 40), M.metal(C.gold, 0.15), 'word-end', [P[k][0], P[k][1], 0]); r.k = k; return r; });
  const bead = K.glow(0xffe08a, 0.08, 0);
  const root = K.grp('trie', [...E2, ...Object.values(nodes), ...ends, bead]);
  const W = [{ path: ['root', 'c', 'a', 't'], at: 0.08 }, { path: ['root', 'c', 'a', 'r'], at: 0.36 }, { path: ['root', 'c', 'o', 'd', 'e'], at: 0.6 }];
  const born = { root: 0, c: 0.12, a: 0.17, t: 0.22, r: 0.5, o: 0.68, d: 0.72, e: 0.76 };
  const A = S.V(0, 0), B = S.V(0, 0);
  return { root, update(t, p) {
    const reset = E.in(K.seg(p, 0, 0.06)), back = E.io(K.seg(p, 0.92, 1));
    Object.keys(nodes).forEach((k) => { const s = k === 'root' ? 1 : (p < 0.06 ? 1 - reset : E.back(K.seg(p, born[k], born[k] + 0.06), 2)) * (1 - back) + (p > 0.92 ? back : 0); nodes[k].scale.setScalar(Math.max(0.001, s)); nodes[k].m.emissiveIntensity = 0; });
    E2.forEach((m) => { A.set(...P[m.a], -0.01); B.set(...P[m.b], -0.01); const k = Math.min(nodes[m.a].scale.x, nodes[m.b].scale.x); S.place(m, A, B, Math.max(0, Math.min(1, k))); });
    let on = false; W.forEach((w) => { const k = K.seg(p, w.at, w.at + 0.2); if (k > 0 && k < 1) { on = true; const f = k * (w.path.length - 1), i = Math.min(w.path.length - 2, Math.floor(f)), u = f - i; const a = P[w.path[i]], b = P[w.path[i + 1]]; bead.position.set(K.lerp(a[0], b[0], u), K.lerp(a[1], b[1], u), 0.05); w.path.slice(0, i + 1).forEach((n) => { nodes[n].m.emissiveIntensity = 0.3; }); } });
    bead.material.opacity = on ? 1 : 0;
    ends.forEach((r) => { const w = W.find((x) => x.path[x.path.length - 1] === r.k); const k = E.back(K.seg(p, w.at + 0.2, w.at + 0.26), 2) * (1 - back); r.scale.setScalar(Math.max(0.001, k)); r.rotation.y = 0.4 * Math.sin(t * 2); });
  } };
} });

// 30 ─ Binary search tree: a new value drops in at the root, compares and steps left, compares and steps right, and
// settles into the empty spot as its link grows; the path it took glows
def('bst', { name: 'Binary search tree', group: 'structure', dur: 3.2, emotion: 'a value finds its place', fit: [0.46, 0.5, 0.04], sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const P = { 8: [0, 0.76], 4: [-0.18, 0.56], 12: [0.18, 0.56], 2: [-0.28, 0.36], 10: [0.1, 0.36], 14: [0.28, 0.36] }, SPOT = [-0.08, 0.36];
  const nodes = {}; Object.keys(P).forEach((k) => { const n = S.node(k, 0x2f6fe0, 0.045); n.position.set(P[k][0], P[k][1], 0); nodes[k] = n; });
  const edgeM = M.metal(0xc8ced6, 0.25), glowM = M.emit(0xffc84a, 1.6, 0xffc84a);
  const edges = [[8, 4], [8, 12], [4, 2], [12, 10], [12, 14]].map(([a, b]) => { const m = S.link(edgeM); m.a = a; m.b = b; return m; });
  const newEdge = S.link(glowM, 0.009), nv = S.node(6, 0xf2b705, 0.045, '#161412', 'new-node');
  const cmp = K.mesh(new T.PlaneGeometry(0.06, 0.06), new T.MeshBasicMaterial({ name: 'compare', map: K.label('<', { size: 170, color: '#d93a2b' }), transparent: true, depthWrite: false }), 'compare');
  const cmp2 = K.mesh(new T.PlaneGeometry(0.06, 0.06), new T.MeshBasicMaterial({ name: 'compare', map: K.label('>', { size: 170, color: '#22b864' }), transparent: true, depthWrite: false }), 'compare');
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.14, op: 0.8, at: [SPOT[0], SPOT[1], 0.02] });
  const root = K.grp('bst', [...edges, newEdge, ...Object.values(nodes), nv, cmp, cmp2, ring]);
  const A = S.V(0, 0), B = S.V(0, 0);
  const keys = [[0, [0.12, 0.96]], [0.12, [0.1, 0.86]], [0.26, [-0.08, 0.66]], [0.4, [-0.1, 0.62]], [0.5, SPOT], [1, SPOT]];
  return { root, update(t, p) {
    edges.forEach((m) => { A.set(...P[m.a], -0.01); B.set(...P[m.b], -0.01); S.place(m, A, B); });
    let pos = keys[0][1]; for (let i = 0; i < keys.length - 1; i++) { const [a, pa] = keys[i], [b, pb] = keys[i + 1]; if (p >= a && p <= b) { const k = E.io(K.seg(p, a, b)); pos = [K.lerp(pa[0], pb[0], k), K.lerp(pa[1], pb[1], k)]; break; } }
    const show = E.back(K.seg(p, 0.04, 0.12), 2) * (1 - E.in(K.seg(p, 0.9, 0.98)));
    nv.position.set(pos[0], pos[1] + 0.02 * K.bump(p, 0.62, 0.7), 0.01); nv.scale.setScalar(Math.max(0.001, show));
    cmp.position.set(0.09, 0.82, 0.05); cmp.material.opacity = K.bump(p, 0.12, 0.28); cmp2.position.set(-0.04, 0.66, 0.05); cmp2.material.opacity = K.bump(p, 0.36, 0.5);
    nodes[8].m.emissiveIntensity = 0.6 * K.bump(p, 0.12, 0.3); nodes[4].m.emissiveIntensity = 0.6 * K.bump(p, 0.36, 0.52);
    A.set(...P[4], -0.01); B.set(SPOT[0], SPOT[1], -0.01); S.place(newEdge, A, B, E.out(K.seg(p, 0.58, 0.7)) * (1 - E.in(K.seg(p, 0.9, 0.98))));
    ring.at(K.seg(p, 0.62, 0.82));
  } };
} });

// 31 ─ AVL rotation: the balanced triangle tips into a left-leaning chain (badge -2, a red warning, the tree sways), then
// rotates right around its middle node back into balance; the badge returns to 0 and a green ring settles it
def('avl', { name: 'AVL rotation', group: 'structure', dur: 3.2, emotion: 'rotates back into balance', fit: [0.42, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const ns = [30, 20, 10].map((v) => S.node(v, 0x2f6fe0));
  const P0 = [S.V(0.13, 0.66), S.V(0, 0.44), S.V(-0.13, 0.22)], P1 = [S.V(0.16, 0.38), S.V(0, 0.62), S.V(-0.16, 0.38)];
  const edgeM = M.metal(0xd8dde4, 0.22), e1 = S.link(edgeM), e2 = S.link(edgeM);
  const lab = (s) => K.mesh(new T.PlaneGeometry(0.05, 0.05), new T.MeshBasicMaterial({ name: 'badge-label', map: K.label(s, { size: 170, color: '#ffffff' }), transparent: true, depthWrite: false }), 'badge-label', [0, 0, 0.0135]);
  const badgeM = M.gloss(0x22a06b, { roughness: 0.2 }), l0 = lab('0'), l1 = lab('-2');
  const badge = K.grp('balance-badge', [K.mesh(K.box(0.08, 0.05, 0.025, 0.012), badgeM, 'badge'), l0, l1]);
  const arcM = M.add(0xffc84a, 0), R = 0.11, A0 = 0.6, A1 = 2.7;
  const arc = K.grp('rotate-arrow', [K.mesh(new T.TorusGeometry(R, 0.008, 8, 40, A1 - A0), arcM, 'arc', null, [0, 0, A0]), K.mesh(new T.ConeGeometry(0.02, 0.045, 16), arcM, 'arc-head', [R * Math.cos(A1), R * Math.sin(A1), 0], [0, 0, A1])]);
  arc.scale.x = -1;
  const tree = K.grp('avl', [e1, e2, ...ns, badge, arc]);
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.08, r1: 0.34, op: 0.7 }), sp = K.sparks({ n: 24, seed: 31, c: [0x9ff2c6, 0xffffff, 0xffe08a], size: 0.024, v: 0.8, spread: 1.8, g: -0.5, life: 0.7 });
  const root = K.grp('avl-root', [tree, ring, sp]);
  const RED = new T.Color(0xe5483d), GRN = new T.Color(0x22a06b), WARN = new T.Color(0xff3b2f), GOLD = new T.Color(0xffd27a);
  return { root, update(t, p) {
    const tip = E.io(K.seg(p, 0.02, 0.18)), k = K.seg(p, 0.3, 0.58), chain = tip - E.back(k, 1.3), lean = E.io(K.seg(p, 0.12, 0.28)) * (1 - E.io(k));
    ns.forEach((n, i) => { n.position.copy(P1[i]).lerp(P0[i], chain); n.position.z = i === 1 ? 0 : 0.07 * Math.sin(PI * k); n.rotation.y = 0.2 * Math.sin(t * 1.5 + i);
      const warn = i === 0 && p < 0.58; n.m.emissive.copy(warn ? WARN : GOLD); n.m.emissiveIntensity = warn ? 0.9 * lean * (0.7 + 0.3 * Math.sin(t * 12)) : 0.55 * K.bump(p, 0.58, 0.8); });
    S.place(e1, ns[1].position, ns[0].position); S.place(e2, ns[1].position, ns[2].position);
    tree.rotation.z = (0.12 + 0.02 * Math.sin(t * 9)) * lean + 0.05 * K.wob(p, 0.58, 0.95, 2);
    const bad = K.seg(p, 0.1, 0.18) * (1 - K.seg(p, 0.5, 0.6));
    badgeM.color.copy(GRN).lerp(RED, bad); l0.material.opacity = 1 - bad; l1.material.opacity = bad;
    badge.position.copy(P1[1]).lerp(P0[0], chain); badge.position.y += 0.1; badge.scale.setScalar(1 + 0.25 * K.bump(p, 0.1, 0.2) + 0.25 * K.bump(p, 0.52, 0.64)); badge.rotation.z = 0.15 * lean * Math.sin(t * 14);
    arc.position.set(ns[1].position.x, ns[1].position.y, 0.08); arcM.opacity = 0.9 * K.bump(p, 0.26, 0.6); arc.rotation.z = -1.2 * E.io(k);
    ring.position.copy(P1[1]); ring.at(K.seg(p, 0.58, 0.82)); sp.position.copy(P1[1]); sp.at((p - 0.58) * 3.2);
  } };
} });

// 32 ─ Red-black tree: an incoming red node drops in under a red parent; the red-red clash flashes, then parent and uncle
// spin to black, the root spins red and back to black, and the tree settles
def('rbtree', { name: 'Red-black tree', group: 'structure', dur: 3.4, emotion: 'recolours and settles', fit: [0.46, 0.44, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const RED = new T.Color(0xe5483d), BLK = new T.Color(0x26272e), GOLD = new T.Color(0xffd27a), WARN = new T.Color(0xff3b2f);
  const P = [S.V(-0.04, 0.62), S.V(-0.22, 0.4), S.V(0.12, 0.4), S.V(0.26, 0.18)], HOV = S.V(0.28, 0.74);
  const ns = [10, 5, 15, 20].map((v, i) => { const n = S.node(v, i ? 0xe5483d : 0x26272e); n.position.copy(P[i]); return n; });
  const edgeM = M.metal(0xd8dde4, 0.22), pairs = [[0, 1], [0, 2], [2, 3]], edges = pairs.map(() => S.link(edgeM));
  const halo = K.glow(0xffb3a8, 0.16, 0), warn = K.glow(0xff3b2f, 0.3, 0), wring = K.ring(0xff5a4a, { flat: false, r0: 0.05, r1: 0.2, op: 0.8 });
  const ring = K.ring(0x2fd27a, { flat: false, r0: 0.08, r1: 0.36, op: 0.7, at: [-0.04, 0.62, -0.01] });
  const sp = K.sparks({ n: 24, seed: 32, c: [0xffffff, 0xffe08a, 0x9ff2c6], size: 0.024, v: 0.8, spread: 1.8, g: -0.5, life: 0.7, at: [-0.04, 0.62, 0.04] });
  const root = K.grp('rbtree', [...edges, ...ns, halo, warn, wring, ring, sp]);
  const flips = [[BLK, [[0.6, 0.7, RED], [0.76, 0.86, BLK]]], [RED, [[0.46, 0.56, BLK]]], [RED, [[0.5, 0.6, BLK]]], [RED, []]];
  const cur = new T.Color(), mid = new T.Vector3();
  return { root, update(t, p, v) {
    const drop = K.seg(p, 0.06, 0.3), clash = K.bump(p, 0.3, 0.48);
    ns[3].position.lerpVectors(HOV, P[3], E.bounce(drop)); ns[3].position.y += 0.012 * Math.sin(t * 2.4) * (1 - drop); ns[3].scale.setScalar(0.85 + 0.15 * E.out(drop));
    ns[2].position.copy(P[2]); [2, 3].forEach((i) => { ns[i].position.x += 0.008 * clash * Math.sin(t * 50 + i); });
    ns.forEach((n, i) => { const [c0, fl] = flips[i]; cur.copy(c0); let ry = 0.2 * Math.sin(t * 1.4 + i);
      fl.forEach(([a, b, to]) => { const k = K.seg(p, a, b); if (k >= 1) cur.copy(to); else if (k > 0) { cur.lerp(to, E.sm(K.seg(k, 0.3, 0.7))); ry += 2 * PI * E.io(k); } });
      n.m.color.copy(cur); n.rotation.y = ry;
      const w = i >= 2 ? clash : 0; n.m.emissive.copy(w > 0.01 ? WARN : GOLD); n.m.emissiveIntensity = w > 0.01 ? 0.8 * w : 0.5 * K.bump(p, 0.86, 1); });
    pairs.forEach(([a, b], j) => S.place(edges[j], ns[a].position, ns[b].position, j === 2 ? E.out(K.seg(p, 0.26, 0.34)) : 1));
    halo.position.copy(ns[3].position); halo.material.opacity = 0.7 * (1 - drop);
    mid.addVectors(ns[2].position, ns[3].position).multiplyScalar(0.5); mid.z = 0.05;
    warn.position.copy(mid); warn.material.opacity = 0.9 * clash * (0.6 + 0.4 * Math.sin(t * 16)); wring.position.copy(mid); wring.at(K.seg(p, 0.32, 0.48));
    if (clash > 0.05) v.shake = [0.004 * clash * Math.sin(t * 80), 0];
    ring.at(K.seg(p, 0.86, 1)); sp.at((p - 0.86) * 3);
  } };
} });

// 33 ─ Segment tree: the upper levels fold away; each pair of leaves sends its value up a growing edge, the parent pops in
// with the sum and its range bar stretches under its leaves, until the root holds the total
def('segtree', { name: 'Segment tree', group: 'structure', dur: 3.2, emotion: 'ranges merge upward', fit: [0.46, 0.38, 0.1], yaw: -0.12, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const box = (v, w, color, ink) => { const m = M.gloss(color, { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.grp('seg-node', [K.mesh(K.box(w, 0.075, 0.06, 0.018), m, 'seg-node'), K.mesh(new T.PlaneGeometry(0.06, 0.06), new T.MeshBasicMaterial({ name: 'label', map: K.label(String(v), { size: 160, color: ink }), transparent: true, depthWrite: false }), 'value', [0, 0, 0.031])]); g.m = m; return g; };
  const lx = [-0.27, -0.09, 0.09, 0.27];
  const leaves = [2, 5, 1, 4].map((v, i) => { const g = box(v, 0.09, 0xf4f1ea, '#161412'); g.position.set(lx[i], 0.17, 0); return g; });
  const mids = [7, 5].map((v, i) => { const g = box(v, 0.11, 0x2f6fe0, '#ffffff'); g.position.set(i ? 0.18 : -0.18, 0.41, 0); return g; });
  const top = box(12, 0.13, 0xf2b705, '#161412'); top.position.set(0, 0.65, 0);
  const edgeM = M.metal(0xd8dde4, 0.22), bead = () => K.glow(0xffe08a, 0.09, 0);
  const E1 = [[0, 0], [0, 1], [1, 2], [1, 3]].map(([a, b]) => ({ a: mids[a], b: leaves[b], m: S.link(edgeM, 0.007), g: bead() }));
  const E2 = [0, 1].map((b) => ({ a: top, b: mids[b], m: S.link(edgeM, 0.007), g: bead() }));
  const bar = (x0, x1, y, c) => K.mesh(K.box(x1 - x0, 0.016, 0.07, 0.006), M.gloss(c, { roughness: 0.22 }), 'range-bar', [(x0 + x1) / 2, y, 0.02]);
  const lb = lx.map((x) => bar(x - 0.042, x + 0.042, 0.09, 0xc9c2b6)), mb = [bar(-0.312, -0.048, 0.064, 0x2f6fe0), bar(0.048, 0.312, 0.064, 0x2f6fe0)], tb = bar(-0.312, 0.312, 0.038, 0xf2b705);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.08, r1: 0.32, op: 0.7, at: [0, 0.65, -0.01] }), sp = K.sparks({ n: 24, seed: 33, c: [0xffe08a, 0xffffff], size: 0.024, v: 0.8, spread: 1.8, g: -0.5, life: 0.7, at: [0, 0.65, 0.04] });
  const root = K.grp('segtree', [...E1.flatMap((e) => [e.m, e.g]), ...E2.flatMap((e) => [e.m, e.g]), ...leaves, ...mids, top, ...lb, ...mb, tb, ring, sp]);
  const A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p) {
    const fold = E.in(K.seg(p, 0, 0.08)), folding = p < 0.1;
    const link = (e, a, b) => { const k = folding ? 1 - fold : K.seg(p, a, b); A.copy(e.b.position); B.copy(e.a.position); A.y += 0.04; B.y -= 0.04; S.place(e.m, A, B, folding ? k : E.out(k)); e.g.position.lerpVectors(A, B, E.io(k)); e.g.position.z = 0.04; e.g.material.opacity = !folding && k > 0 && k < 1 ? 1 : 0; };
    E1.forEach((e, j) => link(e, 0.14 + (j % 2) * 0.03, 0.3 + (j % 2) * 0.03));
    E2.forEach((e, j) => link(e, 0.42 + j * 0.03, 0.56 + j * 0.03));
    leaves.forEach((g, i) => { g.position.y = 0.17 + 0.03 * K.bump(p, 0.12 + (i % 2) * 0.03, 0.2 + (i % 2) * 0.03); });
    const pop = (a) => (folding ? 1 - fold : E.back(K.seg(p, a, a + 0.1), 2));
    mids.forEach((g, i) => { const a = 0.3 + i * 0.03; g.scale.setScalar(Math.max(0.001, pop(a))); g.m.emissiveIntensity = 0.6 * K.bump(p, a, a + 0.18); mb[i].scale.x = Math.max(0.001, folding ? 1 - fold : E.out(K.seg(p, a + 0.02, a + 0.14))); });
    top.scale.setScalar(Math.max(0.001, pop(0.56))); top.m.emissiveIntensity = 0.7 * K.bump(p, 0.56, 0.82); tb.scale.x = Math.max(0.001, folding ? 1 - fold : E.out(K.seg(p, 0.58, 0.72)));
    ring.at(K.seg(p, 0.58, 0.8)); sp.at((p - 0.58) * 3);
  } };
} });

// 34 ─ Fenwick tree: the responsibility bars drop away and grow back level by level from their owner index; then prefix(7)
// is answered: a bead hops 7 → 6 → 4 and each bar lights gold with the cells it covers
def('fenwick', { name: 'Fenwick tree', group: 'structure', dur: 3.4, emotion: 'responsibility bars light', fit: [0.37, 0.19, 0.22], yaw: -0.15, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const W = 0.075, X = (i) => -0.2625 + (i - 1) * W, LC = [0x5aa2ff, 0x14a3a0, 0x7a4dff, 0xe85a4f];
  const cells = [], bars = [], dots = [];
  for (let i = 1; i <= 8; i++) {
    const m = M.gloss(0xf4f1ea, { roughness: 0.2, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 });
    const c = K.grp('cell', [K.mesh(K.box(0.066, 0.05, 0.07, 0.012), m, 'cell'), K.mesh(new T.PlaneGeometry(0.045, 0.045), new T.MeshBasicMaterial({ name: 'index', map: K.label(String(i), { size: 160, color: '#161412' }), transparent: true, depthWrite: false }), 'index', [0, 0, 0.0355])], [X(i), 0.025, 0]); c.m = m; cells.push(c);
    const lb = i & -i, lv = Math.round(Math.log2(lb)), w = lb * W - 0.01, y = 0.09 + lv * 0.062;
    const bm = M.gloss(LC[lv], { roughness: 0.2, emissive: new T.Color(0xffc84a), emissiveIntensity: 0 }), g = K.box(w, 0.036, 0.05, 0.012).clone(); g.translate(-w / 2, 0, 0);
    const b = K.mesh(g, bm, 'range-bar', [X(i) + W / 2 - 0.005, y, 0]); b.m = bm; b.lv = lv; b.lb = lb; bars.push(b);
    dots.push(K.mesh(new T.SphereGeometry(0.012, 16, 12), M.gloss(LC[lv], { roughness: 0.12 }), 'owner-dot', [X(i) + W / 2 - 0.02, y + 0.03, 0]));
  }
  const bead = K.grp('query', [K.mesh(new T.SphereGeometry(0.016, 16, 12), M.emit(0xffe08a, 2.5, 0xffe08a), 'bead'), K.glow(0xffd27a, 0.12, 0.9)]);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.04, r1: 0.2, op: 0.8 }), sp = K.sparks({ n: 22, seed: 34, c: [0xffe08a, 0xffffff], size: 0.022, v: 0.7, spread: 1.8, g: -0.5, life: 0.6 });
  const root = K.grp('fenwick', [...cells, ...bars, ...dots, bead, ring, sp]);
  const Q = [7, 6, 4], QT = [0.6, 0.68, 0.76], BP = Q.map((i) => [X(i) + W / 2 - 0.02, bars[i - 1].position.y + 0.075]);
  const hop = (a, b, k) => [K.lerp(a[0], b[0], E.io(k)), K.lerp(a[1], b[1], E.io(k)) + 0.08 * Math.sin(PI * k)];
  return { root, update(t, p) {
    const drop = E.in(K.seg(p, 0, 0.08)), dropping = p < 0.1, fade = 1 - K.seg(p, 0.9, 1);
    bars.forEach((b, j) => { const a = 0.12 + b.lv * 0.1 + (j % 2) * 0.012, k = dropping ? 1 - drop : E.out(K.seg(p, a, a + 0.1)); b.scale.x = Math.max(0.001, k); b.visible = k > 0.002; dots[j].scale.setScalar(Math.max(0.001, dropping ? 1 - drop : E.back(K.seg(p, a - 0.02, a + 0.05), 2))); b.m.emissiveIntensity = 0; });
    cells.forEach((c, j) => { c.m.emissiveIntensity = 0; c.position.y = 0.025 + 0.012 * K.bump(p, 0.1 + j * 0.01, 0.16 + j * 0.01); });
    Q.forEach((i, n) => { const k = K.seg(p, QT[n], QT[n] + 0.05) * fade; if (k <= 0) return; const b = bars[i - 1]; b.m.emissiveIntensity = 0.9 * k; for (let c = i - b.lb + 1; c <= i; c++) cells[c - 1].m.emissiveIntensity = 0.7 * k; });
    const h1 = K.seg(p, 0.62, 0.68), h2 = K.seg(p, 0.7, 0.76), q = h2 > 0 ? hop(BP[1], BP[2], h2) : hop(BP[0], BP[1], h1);
    bead.position.set(q[0], q[1], 0.03); bead.scale.setScalar(Math.max(0.001, K.seg(p, 0.55, 0.6) * fade));
    ring.position.set(BP[2][0], BP[2][1], 0.02); ring.at(K.seg(p, 0.76, 0.94)); sp.position.set(BP[2][0], BP[2][1], 0.03); sp.at((p - 0.76) * 3);
  } };
} });

// 35 ─ Union-find: two crowned trees; an arrow reaches from the right root to the left root, the right crown pops off and
// falls, the right tree swings under the left root and changes colour, and the one remaining crown shines
def('dsu', { name: 'Union-find', group: 'structure', dur: 3.4, emotion: 'two trees merge', fit: [0.46, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = kit2(K);
  const BLUE = new T.Color(0x2f6fe0), ORNG = new T.Color(0xff8a1e), GOLD = new T.Color(0xffd27a);
  const ns = [1, 2, 3, 4, 5].map((v, i) => S.node(v, i < 3 ? 0x2f6fe0 : 0xff8a1e));
  const P0 = [S.V(-0.2, 0.6), S.V(-0.3, 0.36), S.V(-0.1, 0.36), S.V(0.2, 0.6), S.V(0.2, 0.36)];
  const P1 = [S.V(-0.06, 0.64), S.V(-0.26, 0.42), S.V(-0.06, 0.42), S.V(0.14, 0.42), S.V(0.14, 0.2)];
  const edgeM = M.metal(0xd8dde4, 0.22), pairs = [[0, 1], [0, 2], [3, 4], [0, 3]], edges = pairs.map(() => S.link(edgeM));
  const gold = M.metal(C.gold, 0.15, { side: T.DoubleSide });
  const crown = () => { const g = K.grp('crown', [K.mesh(new T.CylinderGeometry(0.03, 0.027, 0.02, 24, 1, true), gold, 'crown-band')]); for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; g.add(K.mesh(new T.ConeGeometry(0.008, 0.026, 8), gold, 'crown-point', [0.029 * Math.cos(a), 0.022, 0.029 * Math.sin(a)])); } return g; };
  const cA = crown(), cB = crown();
  const arrow = S.arrow(M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), 0.008);
  const ring = K.ring(0x7fb3ff, { flat: false, r0: 0.08, r1: 0.36, op: 0.7 }), sp = K.sparks({ n: 24, seed: 35, c: [0xffe08a, 0xffffff, 0x9fc6ff], size: 0.024, v: 0.8, spread: 1.8, g: -0.5, life: 0.7 }), tw = K.star(0xffffff, 0.14, 0);
  const root = K.grp('dsu', [...edges, ...ns, cA, cB, arrow, ring, sp, tw]);
  const cur = new T.Color();
  return { root, update(t, p) {
    const kk = K.seg(p, 0.4, 0.62), mv = E.back(kk, 1.2), lean = K.bump(p, 0.04, 0.2);
    ns.forEach((n, i) => { n.position.copy(P0[i]).lerp(P1[i], mv); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i);
      if (i >= 3) { n.position.x -= 0.03 * lean; n.position.y += 0.06 * Math.sin(PI * kk); cur.copy(ORNG).lerp(BLUE, E.sm(K.seg(p, 0.5, 0.64))); n.m.color.copy(cur); }
      n.m.emissive.copy(GOLD); n.m.emissiveIntensity = 0.5 * K.bump(p, 0.66, 0.86); });
    pairs.forEach(([a, b], j) => S.place(edges[j], ns[a].position, ns[b].position, j === 3 ? E.out(K.seg(p, 0.6, 0.68)) : 1));
    S.placeArrow(arrow, ns[3].position, ns[0].position, E.out(K.seg(p, 0.18, 0.34)) * (1 - E.in(K.seg(p, 0.6, 0.68))), 0.05);
    cA.position.set(ns[0].position.x, ns[0].position.y + 0.06 + 0.006 * Math.sin(t * 3), 0); cA.rotation.y = t * 0.8;
    const off = K.seg(p, 0.34, 0.52); cB.visible = off < 1;
    cB.position.set(ns[3].position.x + 0.15 * off, ns[3].position.y + 0.06 + 0.3 * E.out(off) - 0.4 * off * off, 0.05 * off); cB.rotation.set(2.5 * off, t * 0.8, -2 * off); cB.scale.setScalar(Math.max(0.001, 1 - E.in(K.seg(p, 0.44, 0.52))));
    ring.position.copy(ns[0].position); ring.at(K.seg(p, 0.66, 0.88)); sp.position.copy(ns[0].position); sp.at((p - 0.66) * 3);
    tw.position.set(ns[0].position.x + 0.04, ns[0].position.y + 0.1, 0.05); tw.material.opacity = K.bump(p, 0.7, 0.9); tw.material.rotation = t;
  } };
} });

})();
