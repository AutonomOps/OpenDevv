// explainer-gl-structures.js: the 10 data-structure objects (16-25) for explainer-gl.js.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const rod = (K, a, b, r, mat, name) => { const { T } = K; const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), L = d.length(); const g = new T.CylinderGeometry(r, r, 1, 16); g.translate(0, 0.5, 0); const m = K.mesh(g, mat, name || 'edge'); m.position.copy(A); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.L = L; m.scale.set(1, L, 1); return m; };

// 16 ─ Array blocks: cubes drop in one by one, an index pointer hops along and lights each cell
def('blocks', { name: 'Array blocks', group: 'structure', dur: 2.8, emotion: 'slot in, get scanned', fit: [0.6, 0.26, 0.32], yaw: -0.22, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const vals = [4, 2, 4, 1, 5], xs = vals.map((_, i) => (i - 2) * 0.18);
  const cells = vals.map((v, i) => { const mt = M.gloss(C.ivory, { emissive: new T.Color(0xffb800), emissiveIntensity: 0 }); const g = K.grp('cell', [K.mesh(K.box(0.16, 0.16, 0.16, 0.026), mt, 'cube'), K.decal(K.label(String(v), { size: 170 }), 0.12, 0.12, 'value', null)]); g.children[1].position.z = 0.081; g.mt = mt; return g; });
  const idx = vals.map((_, i) => { const d = K.decal(K.label(String(i), { size: 120, color: '#b8aa97' }), 0.07, 0.07, 'index'); d.rotation.x = -PI / 2; d.position.set(xs[i], 0.003, 0.16); return d; });
  const ptr = K.grp('pointer', [K.mesh(new T.ConeGeometry(0.04, 0.08, 32), M.gloss(C.red), 'tip', [0, -0.04, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.09, 16), M.gloss(C.red), 'stem', [0, 0.04, 0])]);
  const root = K.grp('array', [...cells, ...idx, ptr]);
  return { root, update(t, p) {
    let at = -1;
    cells.forEach((c, i) => {
      const k = K.seg(p, 0.02 + i * 0.07, 0.16 + i * 0.07), drop = E.bounce(k);
      const visit = K.seg(p, 0.48 + i * 0.09, 0.56 + i * 0.09); if (visit > 0) at = i;
      c.position.set(xs[i], 0.08 + 0.7 * (1 - drop) + 0.05 * K.bump(visit, 0, 1), 0); c.visible = k > 0;
      K.sq(c, 1 - 0.12 * K.bump(k, 0.35, 0.5));
      c.mt.emissiveIntensity = 0.55 * K.bump(visit, 0, 1) + 0.12 * (visit >= 1 ? 1 : 0) + 0.25 * K.bump(p, 0.92, 1);
    });
    const pk = E.out(K.seg(p, 0.42, 0.5)); ptr.visible = pk > 0; ptr.scale.setScalar(Math.max(0.001, pk));
    const hop = at < 0 ? 0 : K.seg(p, 0.48 + at * 0.09, 0.53 + at * 0.09), from = at <= 0 ? xs[0] : xs[at - 1], to = at < 0 ? xs[0] : xs[at];
    ptr.position.set(K.lerp(from, to, E.io(hop)), 0.3 + 0.06 * Math.sin(PI * hop) + 0.01 * Math.sin(t * 4), 0);
  } };
} });

// 17 ─ Notebook: the cover swings open, a pencil writes three lines and ticks them, then lifts away
def('notebook', { name: 'Notebook', group: 'structure', dur: 3, emotion: 'opens, writes', fit: [0.64, 0.48, 0.18], yaw: -0.15, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const W = 0.46, H = 0.62;
  const page = K.canvasTex(320, 432, () => {});
  const drawPage = (k) => page.redraw((g, w, h) => {
    g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(31,79,163,0.25)'; g.lineWidth = 2; for (let y = 70; y < h; y += 48) { g.beginPath(); g.moveTo(20, y); g.lineTo(w - 20, y); g.stroke(); }
    g.strokeStyle = 'rgba(217,58,43,0.45)'; g.beginPath(); g.moveTo(54, 0); g.lineTo(54, h); g.stroke();
    g.strokeStyle = '#1d2b55'; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
    [[0, 0.62], [1, 0.48], [2, 0.7]].forEach(([i, len]) => { const kk = Math.max(0, Math.min(1, k * 3.4 - i * 1.05)); if (kk <= 0) return; const y = 112 + i * 96, x0 = 74, x1 = x0 + (w - 110) * len * kk; g.beginPath(); g.moveTo(x0, y); for (let x = x0; x <= x1; x += 4) g.lineTo(x, y - 6 * Math.abs(Math.sin(x * 0.12)) - 2 * Math.sin(x * 0.31)); g.stroke(); });
    const ck = Math.max(0, Math.min(1, k * 3.4 - 3.1)); if (ck > 0) { g.strokeStyle = '#1f8f4e'; g.lineWidth = 9; g.beginPath(); g.moveTo(222, 380); g.lineTo(222 + 22 * Math.min(1, ck * 2), 380 + 22 * Math.min(1, ck * 2)); if (ck > 0.5) g.lineTo(244 + 50 * (ck - 0.5) * 2, 402 - 64 * (ck - 0.5) * 2); g.stroke(); }
  });
  drawPage(0);
  const coverM = M.gloss(C.red, { roughness: 0.34 });
  const back = K.mesh(K.box(W, H, 0.025, 0.012), coverM, 'back-cover', [0, 0, -0.04]);
  const pages = K.mesh(K.box(W - 0.03, H - 0.03, 0.05, 0.006), M.matte(0xf4ecdc, 0.85), 'pages', [0.008, 0, -0.005]);
  const sheet = K.decal(page, W - 0.05, H - 0.05, 'page'); sheet.position.set(0.01, 0, 0.022);
  const front = K.grp('front-cover', [K.mesh(K.box(W, H, 0.025, 0.012), coverM, 'cover', [W / 2, 0, 0]), K.mesh(K.box(0.03, H + 0.002, 0.03, 0.01), M.gloss(0x161412), 'band', [W - 0.08, 0, 0.012]), K.mesh(K.box(0.2, 0.06, 0.004, 0.004), M.metal(C.gold, 0.2), 'label', [W / 2, 0.14, 0.014])], [-W / 2, 0, 0.035]);
  const spine = K.mesh(new T.CylinderGeometry(0.04, 0.04, H, 24, 1, false, PI / 2, PI), coverM, 'spine', [-W / 2, 0, -0.003]);
  const book = K.grp('notebook', [back, pages, sheet, front, spine], [0, 0.5, 0]); book.rotation.x = -0.3;
  const pencil = K.grp('pencil', [K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.34, 6), M.gloss(C.yellow, { flatShading: true }), 'body', [0, 0.17, 0]), K.mesh(new T.ConeGeometry(0.018, 0.05, 6), M.matte(0xe8c9a0), 'wood', [0, -0.025, 0], [PI, 0, 0]), K.mesh(new T.ConeGeometry(0.006, 0.016, 12), M.gloss(0x2a2a2a), 'lead', [0, -0.045, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.019, 0.019, 0.03, 16), M.metal(C.chrome, 0.2), 'ferrule', [0, 0.355, 0]), K.mesh(new T.CylinderGeometry(0.018, 0.018, 0.035, 16), M.gloss(C.pink), 'eraser', [0, 0.385, 0])]);
  const tw = K.star(0xfff1c0, 0.22, 0);
  const root = K.grp('notebook-root', [book, pencil, tw]);
  const tip = new T.Vector3();
  return { root, update(t, p) {
    const open = E.back(K.seg(p, 0.08, 0.34), 1.2); front.rotation.y = -2.75 * open - 0.06 * K.bump(p, 0, 0.08);
    const k = K.seg(p, 0.38, 0.86); drawPage(k);
    const line = Math.min(3, Math.floor(k * 3.4)), lk = Math.max(0, Math.min(1, k * 3.4 - line * 1.05));
    const u = line < 3 ? 74 + (210 * [0.62, 0.48, 0.7][line]) * lk : 222 + 70 * Math.max(0, Math.min(1, (k * 3.4 - 3.1)));
    const vv = line < 3 ? 112 + line * 96 : 390;
    tip.set(0.01 + (u / 320 - 0.5) * (W - 0.05), (0.5 - vv / 432) * (H - 0.05), 0.03); book.localToWorld(tip);
    const show = E.out(K.seg(p, 0.3, 0.4)) * (1 - E.in(K.seg(p, 0.88, 1)));
    pencil.visible = show > 0.01; pencil.position.set(tip.x + 0.25 * (1 - show), tip.y + 0.02 * Math.abs(Math.sin(t * 22)) + 0.25 * (1 - show), tip.z + 0.03); pencil.rotation.set(-0.5, 0, -0.45);
    tw.position.set(0.15, 0.3, 0.2); tw.material.opacity = K.bump(p, 0.84, 1); tw.material.rotation = t;
  } };
} });

// 18 ─ Lockers: three doors swing open in turn, each reveals a glowing item, then one slams shut
def('lockers', { name: 'Lockers', group: 'structure', dur: 2.8, emotion: 'doors open', fit: [0.62, 0.42, 0.12], yaw: -0.35, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const cols = [0x2a6fd6, 0x14a3a0, 0x2a6fd6], itemC = [C.yellow, C.red, C.green];
  const units = [0, 1, 2].map((i) => {
    const x = (i - 1) * 0.23, body = M.gloss(cols[i], { roughness: 0.3, metalness: 0.3 });
    const shell = K.mesh(K.box(0.22, 0.66, 0.24, 0.015), body, 'locker', [x, 0.34, 0]);
    const inside = K.mesh(K.box(0.19, 0.62, 0.01, 0.003), M.matte(0x0d0b09, 0.9), 'inside', [x, 0.34, 0.115]);
    const itM = M.emit(itemC[i], 1.6, itemC[i]), item = K.mesh(new T.IcosahedronGeometry(0.045, 1), itM, 'item', [x, 0.36, 0.08]);
    const gl = K.glow(itemC[i], 0.4, 0); gl.position.set(x, 0.36, 0.1);
    const vents = [0, 1, 2].map((v) => K.mesh(K.box(0.11, 0.012, 0.01, 0.004), M.gloss(0x0d0b09), 'vent', [0.1, 0.24 - v * 0.03, 0.01]));
    const door = K.grp('door', [K.mesh(K.box(0.2, 0.62, 0.018, 0.008), body, 'door-panel', [0.1, 0, 0]), ...vents, K.mesh(K.box(0.02, 0.08, 0.02, 0.006), M.metal(C.chrome, 0.15), 'handle', [0.17, 0, 0.018]), K.decal(K.label(String(i), { size: 150, color: '#ffffff' }), 0.05, 0.05, 'number')], [x - 0.1, 0.34, 0.125]);
    door.children[door.children.length - 1].position.set(0.1, -0.2, 0.011);
    return { shell, inside, item, itM, gl, door };
  });
  const root = K.grp('lockers', units.flatMap((u) => [u.shell, u.inside, u.item, u.gl, u.door]));
  return { root, update(t, p, v) {
    units.forEach((u, i) => {
      const o = E.back(K.seg(p, 0.08 + i * 0.14, 0.3 + i * 0.14), 1.6), shut = i === 1 ? E.in(K.seg(p, 0.7, 0.78)) : 0;
      const a = o * (1 - shut); u.door.rotation.y = -1.9 * a + (i === 1 ? 0.05 * K.wob(p, 0.78, 0.95, 3) : 0);
      u.itM.emissiveIntensity = 0.4 + 1.6 * a; u.gl.material.opacity = 0.9 * a; u.item.rotation.y = t * 1.5; u.item.position.y = 0.36 + 0.015 * Math.sin(t * 3 + i);
    });
    const slam = K.bump(p, 0.78, 0.84); if (slam > 0) v.shake = [0.012 * slam * Math.sin(t * 90), 0.008 * slam];
  } };
} });

// 19 ─ Plate stack: push (a plate drops on top, the stack squashes), pop (the top plate lifts and flies off)
def('plates', { name: 'Plate stack', group: 'structure', dur: 2.6, emotion: 'push, pop', fit: [0.6, 0.38, 0.3], yaw: 0, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const pg = K.lathe([0, 0, 0.18, 0, 0.21, 0.012, 0.235, 0.032, 0.24, 0.04, 0.226, 0.038, 0.19, 0.022, 0, 0.02], 64);
  const cols = [C.ivory, C.blue, C.ivory, C.red];
  const plates = cols.map((c, i) => K.mesh(pg, M.gloss(c, { roughness: 0.2 }), 'plate', [0, i * 0.042, 0]));
  const fresh = K.mesh(pg, M.gloss(C.yellow, { roughness: 0.2 }), 'plate-new');
  const ring = K.ring(0xffffff, { r0: 0.2, r1: 0.6, op: 0.5 });
  const root = K.grp('plates', [...plates, fresh, ring]);
  return { root, update(t, p) {
    const drop = K.seg(p, 0.06, 0.3), land = K.bump(p, 0.3, 0.38), lift = K.seg(p, 0.56, 0.72), fly = K.seg(p, 0.72, 0.95);
    const squash = 1 - 0.18 * land;
    plates.forEach((pl, i) => { pl.position.y = i * 0.042 * squash; pl.scale.set(1 + 0.03 * land, squash, 1 + 0.03 * land); });
    const topY = 4 * 0.042 * squash;
    fresh.position.set(fly > 0 ? 0.7 * E.in(fly) : 0, drop < 1 ? topY + 0.7 * (1 - E.in2(drop)) : topY + 0.26 * E.out(lift) + 0.25 * Math.sin(PI * fly) - 0.4 * E.in(fly), 0);
    fresh.rotation.set(0, 0, -1.4 * E.in(fly) + 0.15 * K.bump(p, 0.56, 0.72)); fresh.visible = drop > 0 && fly < 1;
    ring.position.y = topY + 0.01; ring.at(K.seg(p, 0.3, 0.5));
  } };
} });

// 20 ─ Queue tube: the front ball rolls out of the left end, the rest roll forward, a new ball rolls in at the back
def('queue', { name: 'Queue tube', group: 'structure', dur: 2.8, emotion: 'enqueue, dequeue', fit: [0.62, 0.3, 0.2], yaw: -0.25, sway: 0.16, build(K) {
  const { T, M, C, E } = K;
  const r = 0.085, cols = [C.red, C.blue, C.yellow, C.green, C.purple];
  const tube = K.mesh(new T.CylinderGeometry(0.105, 0.105, 0.8, 48, 1, true), M.glass(0xffffff, { opacity: 0.2 }), 'tube', [0, 0.2, 0], [0, 0, PI / 2]);
  const rims = [-0.4, 0.4].map((x) => K.mesh(new T.TorusGeometry(0.105, 0.012, 12, 48), M.metal(C.chrome, 0.12), 'rim', [x, 0.2, 0], [0, PI / 2, 0]));
  const stands = [-0.24, 0.24].map((x) => K.mesh(K.box(0.06, 0.1, 0.16, 0.012), M.gloss(0x26262b), 'cradle', [x, 0.05, 0]));
  const balls = cols.map((c) => K.mesh(new T.SphereGeometry(r, 40, 28), M.gloss(c, { roughness: 0.18 }), 'ball'));
  const glintR = K.ring(0xffffff, { flat: false, r0: 0.08, r1: 0.25, op: 0.6 });
  const root = K.grp('queue', [tube, ...rims, ...stands, ...balls, glintR]);
  const slot = (i) => -0.27 + i * 0.18;
  return { root, update(t, p) {
    const out = K.seg(p, 0.08, 0.36), shift = E.io(K.seg(p, 0.2, 0.42)), inn = K.seg(p, 0.46, 0.76);
    balls.forEach((b, i) => {
      let x, y = 0.2;
      if (i === 0) { x = slot(0) - 0.5 * E.in2(out); y = 0.2 - (out > 0.55 ? 0.6 * Math.pow((out - 0.55) / 0.45, 2) : 0); b.visible = out < 1; }
      else if (i < 4) x = slot(i) - 0.18 * shift;
      else { const k = E.out(inn); x = 0.75 - (0.75 - slot(3)) * k + 0.012 * K.wob(inn, 0.8, 1, 2); b.visible = inn > 0; }
      b.position.set(x, Math.max(0.09, y), 0); b.rotation.z = -(x - slot(i)) / r;
    });
    glintR.position.set(0.4, 0.2, 0); glintR.at(K.seg(p, 0.5, 0.7));
  } };
} });

// 21 ─ Binary tree: the root pops, branches grow, children pop in, then a glowing path runs root → leaf
def('tree', { name: 'Binary tree', group: 'structure', dur: 3, emotion: 'grows, finds a path', fit: [0.62, 0.52, 0.1], sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const P = [[0, 0.86, 0], [-0.22, 0.58, 0], [0.22, 0.58, 0], [-0.33, 0.28, 0], [-0.11, 0.28, 0], [0.11, 0.28, 0], [0.33, 0.28, 0]];
  const col = [C.red, C.blue, C.blue, C.yellow, C.yellow, C.yellow, C.yellow], lvl = [0, 1, 1, 2, 2, 2, 2];
  const nm = col.map((c) => M.gloss(c, { emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }));
  const nodes = P.map((q, i) => K.mesh(new T.SphereGeometry(0.07, 40, 28), nm[i], 'node', q));
  const edgeM = M.metal(0xd8dde4, 0.2);
  const E2 = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]].map(([a, b]) => ({ a, b, m: rod(K, P[a], P[b], 0.014, edgeM) }));
  const bead = K.glow(0xffe08a, 0.3, 0);
  const root = K.grp('tree', [...E2.map((e) => e.m), ...nodes, bead]);
  const path = [0, 2, 5];
  return { root, update(t, p) {
    nodes.forEach((n, i) => { const k = E.back(K.seg(p, [0, 0.22, 0.46][lvl[i]] + (i % 2) * 0.02, [0.12, 0.34, 0.58][lvl[i]] + (i % 2) * 0.02), 2.2); n.scale.setScalar(Math.max(0.001, k)); });
    E2.forEach((e) => { const k = E.out(K.seg(p, [0.1, 0.34][lvl[e.a]], [0.24, 0.48][lvl[e.a]])); e.m.scale.set(1, Math.max(0.001, e.m.L * k), 1); });
    const hk = K.seg(p, 0.64, 0.92), seg = Math.min(1, Math.floor(hk * 2)), sk = hk * 2 - seg;
    path.forEach((n, j) => { nm[n].emissiveIntensity = j <= seg + (sk > 0.9 ? 1 : 0) && hk > 0 ? 0.9 * (j === 0 ? 1 : 1) : 0; });
    if (hk > 0 && hk < 1) { const a = P[path[seg]], b = P[path[seg + 1]]; bead.position.set(K.lerp(a[0], b[0], sk), K.lerp(a[1], b[1], sk), 0.02); bead.material.opacity = 1; } else bead.material.opacity = 0;
    if (hk >= 1) { nm[5].emissiveIntensity = 1.2 + 0.3 * Math.sin(t * 6); }
  } };
} });

// 22 ─ Graph: a signal starts at one node and spreads hop by hop, beads racing along the edges
def('graph', { name: 'Graph', group: 'structure', dur: 2.8, emotion: 'signal spreads', fit: [0.6, 0.5, 0.12], spin: 0.35, build(K) {
  const { T, M, C, E } = K;
  const P = [[-0.3, 0.62, 0.05], [0.0, 0.84, -0.08], [0.28, 0.66, 0.1], [-0.16, 0.3, -0.1], [0.18, 0.32, -0.04], [0.02, 0.52, 0.22]];
  const cols = [C.red, C.blue, C.yellow, C.green, C.purple, C.orange];
  const hop = [0, 1, 2, 1, 2, 1];
  const nm = cols.map((c) => M.gloss(c, { emissive: new T.Color(c), emissiveIntensity: 0 }));
  const nodes = P.map((q, i) => K.mesh(new T.SphereGeometry(0.06, 36, 24), nm[i], 'node', q));
  const edges = [[0, 1], [0, 3], [0, 5], [1, 2], [1, 5], [3, 4], [5, 4], [2, 4]];
  const em = M.metal(0xd8dde4, 0.22);
  const rods = edges.map(([a, b]) => rod(K, P[a], P[b], 0.01, em));
  const beads = edges.map(() => K.glow(0xffe9a8, 0.18, 0));
  const root = K.grp('graph', [...rods, ...nodes, ...beads]);
  return { root, update(t, p) {
    const w = (h) => 0.12 + h * 0.24;
    nodes.forEach((n, i) => { const k = K.seg(p, w(hop[i]), w(hop[i]) + 0.08); nm[i].emissiveIntensity = 1.4 * K.bump(k, 0, 1) + 0.35 * (k >= 1 ? 1 : 0); n.scale.setScalar(1 + 0.3 * K.bump(k, 0, 1)); });
    edges.forEach(([a, b], j) => { const [s, e] = hop[a] <= hop[b] ? [a, b] : [b, a]; const k = K.seg(p, w(hop[s]) + 0.04, w(hop[s]) + 0.24); const bd = beads[j]; bd.material.opacity = k > 0 && k < 1 && hop[s] !== hop[e] ? 1 : 0; bd.position.set(K.lerp(P[s][0], P[e][0], k), K.lerp(P[s][1], P[e][1], k), K.lerp(P[s][2], P[e][2], k)); });
  } };
} });

// 23 ─ Chain: links fly in and lock together, then a ripple swings down the chain with a glint
def('chain', { name: 'Chain', group: 'structure', dur: 2.6, emotion: 'links connect', fit: [0.6, 0.5, 0.08], yaw: -0.4, sway: 0.25, build(K) {
  const { T, M, C, E } = K;
  const pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * PI * 2, c = Math.cos(a); pts.push([c * 0.065 + Math.sign(c) * 0.06, Math.sin(a) * 0.065, 0]); }
  const lg = K.tube(pts, 0.021, 96, 16, true);
  const mats = [M.metal(C.gold, 0.14), M.metal(C.chrome, 0.12)];
  const links = [0, 1, 2, 3].map((i) => { const m = K.mesh(lg, mats[i % 2], 'link'); return K.grp('link-' + i, [m]); });
  const glint = K.sweep(0xffffff, 0.3);
  const root = K.grp('chain', [...links, glint]);
  return { root, update(t, p) {
    links.forEach((l, i) => {
      const k = E.back(K.seg(p, 0.04 + i * 0.1, 0.24 + i * 0.1), 1.5), s = i % 2 ? 1 : -1;
      const swing = 0.35 * K.wob(p, 0.58 + i * 0.05, 0.95, 2);
      l.position.set((i - 1.5) * 0.19 + (1 - k) * 0.6 * (i < 2 ? -1 : 1), 0.5 + (1 - k) * 0.3 * s, 0);
      l.rotation.set((i % 2 ? PI / 2 : 0) + (1 - k) * 2 * s + swing, 0, (1 - k) * s);
      l.visible = k > 0.001; l.scale.setScalar(Math.max(0.001, Math.min(1, k * 1.2)));
    });
    glint.at(K.seg(p, 0.62, 0.9), [-0.35, 0.56, 0.08], [0.35, 0.44, 0.08]);
  } };
} });

// 24 ─ Grid: tiles rise and fill in a diagonal wave, then a red path lights from corner to corner
def('grid', { name: 'Grid', group: 'structure', dur: 3, emotion: 'cells fill', fit: [0.56, 0.08, 0.62], yaw: -0.5, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const n = 4, s = 0.15, tiles = [];
  const base = K.mesh(K.box(0.66, 0.04, 0.66, 0.015), M.gloss(0x1d1a17, { roughness: 0.25 }), 'board', [0, 0.02, 0]);
  const pal = [new T.Color(C.ivory), new T.Color(0x5aa2ff), new T.Color(C.yellow)], red = new T.Color(C.red);
  const path = new Set(['0,0', '1,0', '1,1', '2,1', '2,2', '3,2', '3,3']);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const mt = M.gloss(C.ivory, { roughness: 0.22, emissive: new T.Color(C.red), emissiveIntensity: 0 }); const m = K.mesh(K.box(0.13, 0.04, 0.13, 0.014), mt, 'cell', [(i - 1.5) * s, 0.06, (j - 1.5) * s]); m.i = i; m.j = j; m.mt = mt; m.order = [...path].indexOf(i + ',' + j); tiles.push(m); }
  const root = K.grp('grid', [base, ...tiles]);
  const c = new T.Color();
  return { root, update(t, p) {
    tiles.forEach((m) => {
      const d = m.i + m.j, k = K.seg(p, 0.06 + d * 0.06, 0.2 + d * 0.06);
      m.position.y = 0.06 + 0.06 * K.bump(k, 0, 1);
      c.copy(pal[0]).lerp(((m.i * 7 + m.j * 3) % 2) ? pal[1] : pal[2], E.sm(k)); m.mt.color.copy(c);
      const pk = m.order >= 0 ? K.seg(p, 0.66 + m.order * 0.04, 0.72 + m.order * 0.04) : 0;
      if (pk > 0) m.mt.color.lerp(red, E.sm(pk)); m.mt.emissiveIntensity = 0.5 * K.bump(pk, 0, 1);
      if (pk > 0) m.position.y += 0.04 * K.bump(pk, 0, 1);
    });
  } };
} });

// 25 ─ Heap pyramid: a gold ball appears at the bottom and swaps its way up to the top, then shines
def('heap', { name: 'Heap pyramid', group: 'structure', dur: 2.8, emotion: 'sifts up', fit: [0.56, 0.3, 0.14], yaw: -0.2, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const r = 0.1, P = [[0, 0.44, 0], [-0.1, 0.273, 0], [0.1, 0.273, 0], [-0.2, 0.1, 0], [0, 0.1, 0], [0.2, 0.1, 0]];
  const cols = [C.blue, C.ivory, C.blue, C.ivory, C.blue, null];
  const balls = cols.map((c, i) => K.mesh(new T.SphereGeometry(r, 48, 32), c ? M.gloss(c, { roughness: 0.18 }) : M.metal(C.gold, 0.12), i === 5 ? 'new-min' : 'ball'));
  const halo = K.glow(0xffc84a, 0.6, 0), tw = K.star(0xffffff, 0.25, 0);
  const root = K.grp('heap', [...balls, halo, tw]);
  const arc = (a, b, k, z) => [K.lerp(a[0], b[0], k), K.lerp(a[1], b[1], k), a[2] + z * Math.sin(PI * k)];
  return { root, update(t, p) {
    const k1 = E.io(K.seg(p, 0.2, 0.42)), k2 = E.io(K.seg(p, 0.5, 0.72)), pop = E.back(K.seg(p, 0.02, 0.16), 2);
    const pos = P.map((q) => q.slice());
    let g = P[5]; if (k1 > 0) g = arc(P[5], P[2], k1, 0.18); if (k2 > 0) g = arc(P[2], P[0], k2, 0.18);
    let b2 = P[2]; if (k1 > 0) b2 = arc(P[2], P[5], k1, -0.18); let b0 = P[0]; if (k2 > 0) b0 = arc(P[0], P[2], k2, -0.18);
    pos[5] = g; pos[2] = b2; pos[0] = b0;
    balls.forEach((b, i) => b.position.set(...pos[i]));
    balls[5].scale.setScalar(Math.max(0.001, pop)); balls[5].rotation.y = t;
    halo.position.set(...g); halo.material.opacity = 0.5 + 0.4 * K.bump(p, 0.72, 0.9);
    tw.position.set(g[0] + 0.07, g[1] + 0.08, 0.1); tw.material.opacity = K.bump(p, 0.74, 0.98); tw.material.rotation = t;
  } };
} });

})();
