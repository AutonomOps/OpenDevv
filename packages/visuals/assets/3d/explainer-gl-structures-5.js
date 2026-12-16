// explainer-gl-structures-5.js: structures 56-65: topo, mst, digraph, weighted, bipartite, cycle, maze, flood, islands,
// intervals. Uses X3G.kit3 from explainer-gl-structures-3.js (load that first).
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const H = () => { if (!X.kit3) throw new Error('load explainer-gl-structures-3.js before explainer-gl-structures-5.js'); return X.kit3; };

// 56 ─ Topological order: a little dependency graph of tasks; one by one, each task whose arrows are all satisfied lifts,
// gets its order number and slides into a straight line, until every arrow points forward
def('topo', { name: 'Topological order', group: 'structure', dur: 3.4, emotion: 'tasks line up', fit: [0.4, 0.36, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const NAME = ['A', 'B', 'C', 'D', 'E'], COL = [0x2f6fe0, 0x14a3a0, 0x7a4dff, 0xe85a4f, 0xf2b705];
  const P0 = [S.V(-0.22, 0.58), S.V(-0.2, 0.3), S.V(0, 0.46), S.V(0.19, 0.6), S.V(0.22, 0.3)], P1 = NAME.map((_, i) => S.V(-0.24 + i * 0.12, 0.12));
  const ARR = [[0, 2], [1, 2], [2, 3], [1, 4], [3, 4]];
  const ns = NAME.map((s, i) => { const n = S.node(s, COL[i], 0.045, i === 4 ? '#161412' : '#ffffff'); n.position.copy(P0[i]); return n; });
  const arrM = M.gloss(0x5a5f69, { roughness: 0.25 }), arrows = ARR.map(() => S.arrow(arrM, 0.006));
  const badges = NAME.map((_, i) => KT.tile(K, i + 1, 0xffffff, { w: 0.042, h: 0.042, d: 0.026 }));
  const track = K.mesh(K.box(0.6, 0.012, 0.08, 0.006), M.gloss(0x24262b, { roughness: 0.3 }), 'track', [0, 0.06, 0]);
  const ring = K.ring(0xffd27a, { r0: 0.2, r1: 0.42, op: 0.6, at: [0, 0.07, 0] });
  const root = K.grp('topo', [track, ...arrows, ...ns, ...badges, ring]);
  return { root, update(t, p) {
    ns.forEach((n, i) => { const a = 0.1 + i * 0.13, k = K.seg(p, a, a + 0.12), e = E.io(k); n.position.copy(P0[i]).lerp(P1[i], e); n.position.y += 0.08 * Math.sin(PI * k); n.position.z = 0.04 * Math.sin(PI * k); n.m.emissiveIntensity = 0.6 * K.bump(p, a - 0.02, a + 0.14); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i);
      badges[i].position.set(n.position.x + 0.05, n.position.y + 0.05, 0.03); badges[i].scale.setScalar(Math.max(0.001, p < 0.04 ? 1 - E.in(K.seg(p, 0, 0.04)) : E.back(K.seg(p, a + 0.02, a + 0.08), 2.2))); });
    ARR.forEach(([u, v], j) => S.placeArrow(arrows[j], ns[u].position, ns[v].position, 1, 0.055));
    const tk = E.out(K.seg(p, 0.06, 0.16)); track.scale.x = Math.max(0.001, tk); track.visible = tk > 0.01;
    ring.at(K.seg(p, 0.74, 0.92));
  } };
} });

// 57 ─ Spanning tree: the edges are tried cheapest first; an edge that joins two separate groups turns gold and thickens,
// one that would close a loop flashes red and fades; the four gold edges and their total 10 remain
def('mst', { name: 'Spanning tree', group: 'structure', dur: 3.4, emotion: 'cheapest edges join', fit: [0.4, 0.4, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [0, 1, 2, 3, 4].map((i) => { const a = PI / 2 + (i * 2 * PI) / 5; return S.V(0.24 * Math.cos(a), 0.4 + 0.24 * Math.sin(a)); });
  const ED = [[2, 3, 1, 1], [0, 1, 2, 1], [1, 2, 3, 1], [3, 4, 4, 1], [4, 0, 5, 0], [0, 2, 6, 0], [1, 3, 7, 0]];
  const ns = P.map((q) => { const n = S.node('', 0x2f6fe0, 0.035); n.position.copy(q); return n; });
  const base = M.metal(0xd8dde4, 0.22), gold = M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.4 }), redM = M.gloss(0xe5483d, { roughness: 0.2, transparent: true, opacity: 0 });
  const es = ED.map(([u, v, w, ok]) => { const b = S.link(base, 0.005); S.place(b, P[u], P[v]); const mid = P[u].clone().lerp(P[v], 0.5).multiplyScalar(1); const out = mid.clone().sub(S.V(0, 0.4)).normalize().multiplyScalar(0.035); return { u, v, ok, b, f: S.link(ok ? gold : redM, 0.01), lab: KT.digit(K, String(w), 0.042, [mid.x + out.x, mid.y + out.y, 0.03], '#5a5248') }; });
  const total = KT.tile(K, '10', 0xf2b705, { w: 0.07, h: 0.05, d: 0.03 }); total.position.set(0, 0.4, 0.02);
  const ring = K.ring(0xffd27a, { flat: false, r0: 0.08, r1: 0.34, op: 0.7, at: [0, 0.4, -0.01] });
  const root = K.grp('mst', [...es.flatMap((e) => [e.b, e.f, e.lab]), ...ns, total, ring]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    es.forEach((e, j) => { const a = 0.12 + j * 0.09, k = K.seg(p, a, a + 0.06);
      if (e.ok) { const g = Math.max(reset, E.out(k)); S.place(e.f, P[e.u], P[e.v], g); e.f.visible = g > 0.005; e.lab.scale.setScalar(1 + 0.4 * K.bump(p, a, a + 0.1)); }
      else { S.place(e.f, P[e.u], P[e.v], 1); e.f.material.opacity = 0.9 * K.bump(p, a, a + 0.1); e.f.visible = e.f.material.opacity > 0.01; e.b.scale.x = e.b.scale.z = 0.005 * (1 - 0.6 * Math.max(reset * 0 + (p > a + 0.05 ? 1 : 0), 0)); e.lab.material.opacity = 1 - 0.6 * (p > a + 0.05 || reset > 0 ? 1 : 0); } });
    ns.forEach((n, i) => { n.m.emissiveIntensity = 0.5 * K.bump(p, 0.12 + i * 0.09, 0.26 + i * 0.09); });
    total.scale.setScalar(Math.max(0.001, Math.max(reset, E.back(K.seg(p, 0.78, 0.86), 2.2)))); ring.at(K.seg(p, 0.78, 0.96));
  } };
} });

// 58 ─ Directed graph: the source pulses and light runs along its arrows in their direction; each node it reaches pulses
// and passes it on, until the sink at the end flares
def('digraph', { name: 'Directed graph', group: 'structure', dur: 3, emotion: 'arrows carry the flow', fit: [0.4, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const P = [S.V(-0.26, 0.42), S.V(0, 0.62), S.V(0, 0.22), S.V(0.26, 0.42)], NAME = ['S', 'A', 'B', 'T'], COL = [0xf2b705, 0x2f6fe0, 0x2f6fe0, 0xe85a4f];
  const ARR = [[0, 1, 0.12], [0, 2, 0.12], [1, 2, 0.34], [1, 3, 0.34], [2, 3, 0.4]], REACH = [0.12, 0.3, 0.36, 0.56];
  const ns = P.map((q, i) => { const n = S.node(NAME[i], COL[i], 0.05, i ? '#ffffff' : '#161412'); n.position.copy(q); return n; });
  const arrM = ARR.map(() => M.gloss(0x5a5f69, { roughness: 0.25, emissive: new T.Color(0xffc84a), emissiveIntensity: 0 })), arrows = ARR.map((a, j) => S.arrow(arrM[j], 0.007));
  ARR.forEach(([u, v], j) => S.placeArrow(arrows[j], P[u], P[v], 1, 0.06));
  const beads = ARR.map(() => K.grp('pulse', [K.mesh(new T.SphereGeometry(0.014, 14, 10), M.emit(0xffe08a, 2.6, 0xffe08a), 'pulse'), K.glow(0xffd27a, 0.09, 0.9)]));
  const ring = K.ring(0xff8a7a, { flat: false, r0: 0.06, r1: 0.3, op: 0.8, at: [0.26, 0.42, -0.01] }), sp = K.sparks({ n: 22, seed: 58, c: [0xffe08a, 0xffffff, 0xff8a7a], size: 0.022, v: 0.7, spread: 1.8, g: -0.5, life: 0.6, at: [0.26, 0.42, 0.04] });
  const root = K.grp('digraph', [...arrows, ...ns, ...beads, ring, sp]);
  const A = new T.Vector3(), B = new T.Vector3();
  return { root, update(t, p) {
    ns.forEach((n, i) => { const k = K.bump(p, REACH[i] - 0.02, REACH[i] + 0.12); n.scale.setScalar(1 + 0.25 * k + (i === 3 ? 0.15 * K.bump(p, 0.56, 0.8) : 0)); n.m.emissiveIntensity = 0.8 * k + (i === 3 ? 0.6 * K.bump(p, 0.56, 0.9) : 0); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i); });
    ARR.forEach(([u, v, a], j) => { const k = K.seg(p, a, a + 0.18); A.copy(P[u]); B.copy(P[v]); const d = B.clone().sub(A).normalize(); A.addScaledVector(d, 0.06); B.addScaledVector(d, -0.07); beads[j].position.lerpVectors(A, B, E.io(k)); beads[j].position.z = 0.02; beads[j].visible = k > 0 && k < 1; arrM[j].emissiveIntensity = 0.9 * K.bump(p, a + 0.04, a + 0.24); });
    ring.at(K.seg(p, 0.56, 0.78)); sp.at((p - 0.56) * 3);
  } };
} });

// 59 ─ Weighted graph: price tags drop onto the edges one by one and swing on their strings; edge thickness follows the
// cost; then the cheapest edge glows green and the dearest glows red
def('weighted', { name: 'Weighted graph', group: 'structure', dur: 3.2, emotion: 'edges show costs', fit: [0.42, 0.4, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, KT = H(), S = KT.kit2(K);
  const P = [S.V(-0.27, 0.5), S.V(-0.05, 0.66), S.V(0.24, 0.56), S.V(-0.08, 0.26), S.V(0.22, 0.24)];
  const ED = [[0, 1, 3], [1, 2, 8], [0, 3, 2], [1, 3, 5], [2, 4, 9], [3, 4, 4]], MIN = 2, MAX = 4;
  const ns = P.map((q) => { const n = S.node('', 0x2f6fe0, 0.04); n.position.copy(q); return n; });
  const es = ED.map(([u, v, w], j) => { const m = M.metal(0xc8ced6, 0.22, { emissive: new T.Color(j === MIN ? 0x2fd27a : j === MAX ? 0xff3b2f : 0x000000), emissiveIntensity: 0 }); const b = S.link(m, 0.003 + w * 0.0011); S.place(b, P[u], P[v]); const mid = P[u].clone().lerp(P[v], 0.5);
    const tag = KT.tile(K, w, j === MIN ? 0x2fd27a : j === MAX ? 0xe5483d : 0xffffff, { w: 0.064, h: 0.064, d: 0.018, ink: j === MIN || j === MAX ? '#ffffff' : '#161412' }); tag.position.set(0, -0.062, 0);
    const piv = K.grp('tag', [K.mesh(new T.CylinderGeometry(0.0015, 0.0015, 0.03, 6), M.gloss(0x5a5248), 'string', [0, -0.015, 0]), tag], [mid.x, mid.y, 0.02]); return { m, b, piv, w }; });
  const glows = [MIN, MAX].map((j) => { const g = K.glow(j === MIN ? 0x5dff9e : 0xff5a4a, 0.3, 0); const [u, v] = ED[j]; g.position.copy(P[u].clone().lerp(P[v], 0.5)); g.position.z = 0.02; return g; });
  const root = K.grp('weighted', [...es.flatMap((e) => [e.b, e.piv]), ...ns, ...glows]);
  return { root, update(t, p) {
    const fold = p < 0.1 ? E.in(K.seg(p, 0, 0.08)) : 0;
    es.forEach((e, j) => { const a = 0.1 + j * 0.07, k = p < 0.1 ? 1 - fold : E.back(K.seg(p, a, a + 0.08), 2); e.piv.scale.setScalar(Math.max(0.001, k)); e.piv.rotation.z = 0.5 * K.wob(p, a + 0.04, a + 0.4, 3) + 0.04 * Math.sin(t * 1.6 + j); });
    const g = K.bump(p, 0.6, 0.98), r = K.bump(p, 0.68, 0.98); es[MIN].m.emissiveIntensity = 1.2 * g; es[MAX].m.emissiveIntensity = 1.2 * r; glows[0].material.opacity = 0.8 * g; glows[1].material.opacity = 0.8 * r;
    es[MIN].piv.position.z = 0.02 + 0.04 * g; es[MAX].piv.position.z = 0.02 + 0.04 * r;
  } };
} });

// 60 ─ Bipartite graph: the nodes start in a grey cluster; colouring spreads from one node, blue, then red for its
// neighbours, then blue again, and the two colours slide apart into two columns with every edge crossing between them
def('bipartite', { name: 'Bipartite graph', group: 'structure', dur: 3.4, emotion: 'splits into two colours', fit: [0.4, 0.42, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const CL = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i * PI) / 3 + 0.3; return S.V(0.18 * Math.cos(a), 0.42 + 0.18 * Math.sin(a)); });
  const COLS = [S.V(-0.16, 0.62), S.V(0.16, 0.62), S.V(-0.16, 0.42), S.V(0.16, 0.42), S.V(-0.16, 0.22), S.V(0.16, 0.22)];
  const ED = [[0, 1], [0, 3], [2, 1], [2, 5], [4, 3], [4, 5]], WHEN = [0.12, 0.22, 0.32, 0.22, 0.32, 0.42];
  const GREY = new T.Color(0xc9c2b6), BLUE = new T.Color(0x2f6fe0), RED = new T.Color(0xe5483d);
  const ns = CL.map(() => S.node('', 0xc9c2b6, 0.045));
  const edgeM = M.metal(0xd8dde4, 0.22), edges = ED.map(() => S.link(edgeM, 0.006));
  const rings = [0, 1].map((s) => K.ring(s ? 0xff8a7a : 0x7fb3ff, { flat: false, r0: 0.06, r1: 0.22, op: 0.6 }));
  const root = K.grp('bipartite', [...edges, ...ns, ...rings]);
  return { root, update(t, p) {
    const back = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, split = Math.max(back, E.back(K.seg(p, 0.5, 0.74), 1.3));
    ns.forEach((n, i) => { n.position.copy(CL[i]).lerp(COLS[i], split); n.position.z = 0.05 * Math.sin(PI * K.seg(p, 0.5, 0.74)) * (i % 2 ? -1 : 1); const k = Math.max(back, E.sm(K.seg(p, WHEN[i], WHEN[i] + 0.05))); n.m.color.copy(GREY).lerp(i % 2 ? RED : BLUE, k); n.m.emissive.copy(i % 2 ? RED : BLUE); n.m.emissiveIntensity = 0.6 * K.bump(p, WHEN[i], WHEN[i] + 0.12) + 0.4 * K.bump(p, 0.78, 0.95); n.scale.setScalar(1 + 0.2 * K.bump(p, WHEN[i], WHEN[i] + 0.1)); });
    ED.forEach(([u, v], j) => S.place(edges[j], ns[u].position, ns[v].position));
    rings.forEach((r, s) => { r.position.set(s ? 0.16 : -0.16, 0.42, -0.02); r.scale.set(1, 1.8, 1); r.at(K.seg(p, 0.78, 0.96)); });
  } };
} });

// 61 ─ Cycle: a walker follows the arrows A → B → C → D, ticking each node blue; when it steps back onto A, which it has
// already seen, the loop is caught: the four edges and nodes light red in turn, the loop glows and a red ring warns
def('cycle', { name: 'Cycle', group: 'structure', dur: 3.2, emotion: 'the loop lights red', fit: [0.4, 0.41, 0.08], yaw: -0.1, sway: 0.15, build(K) {
  const { T, M, C, E } = K, S = H().kit2(K);
  const P = [S.V(-0.17, 0.56), S.V(0.13, 0.56), S.V(0.13, 0.26), S.V(-0.17, 0.26), S.V(0.33, 0.41)], NAME = ['A', 'B', 'C', 'D', 'E'];
  const LINKS = [[0, 1], [1, 2], [2, 3], [3, 0], [1, 4]], GREY = new T.Color(0x9aa2ad), BLUE = new T.Color(0x2f6fe0), RED = new T.Color(0xe5483d);
  const ns = P.map((q, i) => { const n = S.node(NAME[i], 0x9aa2ad, 0.045); n.position.copy(q); return n; });
  const arrM = LINKS.map(() => M.gloss(0x5a5f69, { roughness: 0.25, emissive: new T.Color(0xff3b2f), emissiveIntensity: 0 }));
  const arrows = LINKS.map(([u, v], j) => { const a = S.arrow(arrM[j], 0.007); S.placeArrow(a, P[u], P[v], 1, 0.058); return a; });
  const walker = K.grp('walker', [K.mesh(new T.SphereGeometry(0.018, 16, 12), M.emit(0xffe08a, 2.6, 0xffe08a), 'walker'), K.glow(0xffd27a, 0.12, 0.9)]);
  const loopGlow = K.glow(0xff5a4a, 0.75, 0); loopGlow.position.set(-0.02, 0.41, -0.05);
  const ring = K.ring(0xff5a4a, { flat: false, r0: 0.1, r1: 0.38, op: 0.8, at: [-0.02, 0.41, -0.01] });
  const root = K.grp('cycle', [...arrows, ...ns, walker, loopGlow, ring]);
  const T0 = 0.1, DT = 0.12, ROUTE = [0, 1, 2, 3, 0], CAUGHT = T0 + 4 * DT, tmp = new T.Color();
  return { root, update(t, p, v) {
    const s = K.seg(p, T0, CAUGHT) * 4, i0 = Math.min(3, Math.floor(s)), f = E.io(s - i0);
    walker.visible = p > T0 - 0.02 && p < CAUGHT + 0.06; walker.position.lerpVectors(P[ROUTE[i0]], P[ROUTE[i0 + 1]], f); walker.position.z = 0.06;
    ns.forEach((n, i) => { const arr = i < 4 ? T0 + i * DT : 9, vis = E.sm(K.seg(p, arr - 0.02, arr + 0.03)), red = i < 4 ? E.sm(K.seg(p, CAUGHT + i * 0.04, CAUGHT + i * 0.04 + 0.05)) : 0;
      tmp.copy(GREY).lerp(BLUE, vis).lerp(RED, red); n.m.color.copy(tmp); n.m.emissive.setHex(red > 0.01 ? 0xff3b2f : 0xffd27a); n.m.emissiveIntensity = red > 0.01 ? 0.5 * red * (0.7 + 0.3 * Math.sin(t * 8)) : 0.5 * K.bump(p, arr - 0.02, arr + 0.1); n.rotation.y = 0.2 * Math.sin(t * 1.4 + i); });
    ns[0].scale.setScalar(1 + 0.3 * K.bump(p, CAUGHT - 0.02, CAUGHT + 0.1));
    LINKS.forEach((l, j) => { arrM[j].emissiveIntensity = j < 4 ? 1.2 * E.sm(K.seg(p, CAUGHT + j * 0.04, CAUGHT + j * 0.04 + 0.05)) : 0; });
    loopGlow.material.opacity = 0.7 * E.sm(K.seg(p, CAUGHT + 0.1, CAUGHT + 0.2)) * (0.75 + 0.25 * Math.sin(t * 6)); ring.at(K.seg(p, CAUGHT + 0.08, CAUGHT + 0.3));
    const hit = K.bump(p, CAUGHT - 0.01, CAUGHT + 0.06); if (hit > 0.05) v.shake = [0.006 * hit * Math.sin(t * 90), 0.004 * hit];
  } };
} });

// 62 ─ Maze: the solution path retracts; then a glowing ball rolls in from the entrance through the corridors, drawing its
// path behind it, until it reaches the exit pad, which lights green
def('maze', { name: 'Maze', group: 'structure', dur: 3.4, emotion: 'a path finds the exit', fit: [0.43, 0.03, 0.8], yaw: -0.25, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const S = 0.1, cx = (c) => (c - 2) * S, cz = (r) => (r - 2) * S, Y = 0.03;
  const PATH = [[0, 0], [0, 1], [1, 1], [1, 0], [2, 0], [3, 0], [3, 1], [2, 1], [2, 2], [1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [1, 3], [2, 3], [3, 3], [3, 2], [4, 2], [4, 3], [4, 4]];
  const open = new Set(), key = (a, b) => [a.join(','), b.join(',')].sort().join('|');
  PATH.slice(1).forEach((c, i) => open.add(key(PATH[i], c))); [[[3, 0], [4, 0]], [[4, 0], [4, 1]], [[2, 3], [2, 4]], [[2, 4], [3, 4]]].forEach(([a, b]) => open.add(key(a, b)));
  const wallM = M.gloss(0x2f6fe0, { roughness: 0.2 }), walls = [], WH = 0.05, WT = 0.014;
  const wall = (x, z, alongX) => walls.push(K.mesh(K.box(alongX ? S + WT : WT, WH, alongX ? WT : S + WT, 0.005), wallM, 'wall', [x, Y + WH / 2, z]));
  for (let c = 0; c < 5; c++) for (let r = 0; r < 5; r++) { if (c < 4 && !open.has(key([c, r], [c + 1, r]))) wall(cx(c) + S / 2, cz(r), false); if (r < 4 && !open.has(key([c, r], [c, r + 1]))) wall(cx(c), cz(r) + S / 2, true); }
  for (let i = 0; i < 5; i++) { wall(cx(i), cz(0) - S / 2, true); wall(cx(i), cz(4) + S / 2, true); if (i > 0) wall(cx(0) - S / 2, cz(i), false); if (i < 4) wall(cx(4) + S / 2, cz(i), false); }
  const base = K.mesh(K.box(0.58, 0.03, 0.58, 0.02), M.gloss(0xf1ebde, { roughness: 0.35 }), 'floor', [0, 0.015, 0]);
  const pts = [[cx(0) - 0.13, Y + 0.018, cz(0)], ...PATH.map(([c, r]) => [cx(c), Y + 0.018, cz(r)]), [cx(4) + 0.13, Y + 0.018, cz(4)]];
  const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)), false, 'catmullrom', 0.2), SEG = 360;
  const tubeG = new T.TubeGeometry(curve, SEG, 0.011, 10, false), trail = K.mesh(tubeG, M.gloss(0xf2b705, { roughness: 0.2, emissive: new T.Color(0xffb800), emissiveIntensity: 0.45 }), 'path');
  const ball = K.grp('ball', [K.mesh(new T.SphereGeometry(0.022, 24, 16), M.gloss(0xe5483d, { roughness: 0.12 }), 'ball'), K.glow(0xffb347, 0.12, 0.7)]);
  const padM = M.gloss(0x2fd27a, { roughness: 0.2, emissive: new T.Color(0x5dff9e), emissiveIntensity: 0 }), pad = K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.012, 40), padM, 'exit-pad', [cx(4) + 0.13, 0.006, cz(4)]);
  const startPad = K.mesh(new T.CylinderGeometry(0.035, 0.035, 0.01, 32), M.gloss(0xe5483d, { roughness: 0.25 }), 'start-pad', [cx(0) - 0.13, 0.005, cz(0)]);
  const ring = K.ring(0x5dff9e, { r0: 0.04, r1: 0.16, op: 0.8, at: [cx(4) + 0.13, 0.014, cz(4)] }), sp = K.sparks({ n: 20, seed: 62, c: [0x9ff2c6, 0xffffff], size: 0.02, v: 0.7, spread: 1.2, g: -0.6, life: 0.6, dir: [0, 1, 0], at: [cx(4) + 0.13, 0.03, cz(4)] });
  const root = K.grp('maze', [base, ...walls, trail, startPad, pad, ball, ring, sp]);
  const per = 10 * 6, q = new T.Vector3();
  return { root, update(t, p) {
    const u = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : E.io(K.seg(p, 0.1, 0.84));
    tubeG.setDrawRange(0, Math.floor(u * SEG) * per); trail.visible = u > 0.003;
    curve.getPointAt(Math.min(0.999, Math.max(0.001, u)), q); ball.position.set(q.x, q.y + 0.012 + 0.006 * Math.abs(Math.sin(t * 12)) * (p > 0.1 && p < 0.84 ? 1 : 0), q.z); ball.visible = p > 0.08;
    const done = E.sm(K.seg(p, 0.82, 0.88)); padM.emissiveIntensity = 1.2 * done * (0.8 + 0.2 * Math.sin(t * 5)); ring.at(K.seg(p, 0.84, 0.98)); sp.at((p - 0.84) * 3);
  } };
} });

// 63 ─ Flood fill: the colour drains away; a paint drop falls into the middle cell and splashes, and the colour spreads out
// cell by cell, each tile hopping as it fills, until it meets the dark border all round
def('flood', { name: 'Flood fill', group: 'structure', dur: 3.2, emotion: 'colour spreads', fit: [0.34, 0.03, 0.72], yaw: -0.25, sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const N = 7, S = 0.072, NEU = new T.Color(0xf4f1ea), tiles = [], dist = {};
  const kind = (c, r) => { const d = Math.hypot(c - 3, r - 3); return d <= 2.25 ? 'in' : d <= 3.1 ? 'wall' : 'out'; };
  const q = [[3, 3]]; dist['3,3'] = 0; while (q.length) { const [c, r] = q.shift(); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => { const a = c + dc, b = r + dr, k2 = a + ',' + b; if (a < 0 || b < 0 || a >= N || b >= N || dist[k2] != null || kind(a, b) !== 'in') return; dist[k2] = dist[c + ',' + r] + 1; q.push([a, b]); }); }
  const maxD = Math.max(...Object.values(dist));
  for (let c = 0; c < N; c++) for (let r = 0; r < N; r++) { const k = kind(c, r), h = k === 'wall' ? 0.045 : 0.02; const m = M.gloss(k === 'wall' ? 0x3a3f48 : k === 'out' ? 0xe2dbcf : 0xf4f1ea, { roughness: 0.22, emissive: new T.Color(0xffffff), emissiveIntensity: 0 }); const g = K.mesh(K.box(0.064, h, 0.064, 0.008), m, k === 'wall' ? 'border' : 'cell', [(c - 3) * S, h / 2, (r - 3) * S]); g.m = m; g.k = k; g.h = h; g.d = dist[c + ',' + r]; g.paint = new T.Color().setHSL(0.6 - 0.1 * ((g.d || 0) / maxD), 0.85, 0.46); tiles.push(g); }
  const drop = K.mesh(new T.SphereGeometry(0.022, 20, 14), M.gloss(0x2f8cff, { roughness: 0.05 }), 'paint-drop');
  const splash = K.ring(0x7fb8ff, { r0: 0.03, r1: 0.18, op: 0.8, at: [0, 0.025, 0] }), spl = K.sparks({ n: 16, seed: 63, c: [0x7fb8ff, 0xffffff], size: 0.02, v: 0.6, spread: 1.2, g: -1.5, life: 0.5, dir: [0, 1, 0], at: [0, 0.03, 0] });
  const root = K.grp('flood', [...tiles, drop, splash, spl]);
  return { root, update(t, p) {
    const drain = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, fall = K.seg(p, 0.1, 0.22);
    drop.visible = p > 0.1 && p < 0.225; drop.position.set(0, 0.5 - 0.47 * E.in2(fall), 0); drop.scale.set(0.85, 1.35, 0.85);
    splash.at(K.seg(p, 0.22, 0.38)); spl.at((p - 0.22) * 3);
    tiles.forEach((g) => { if (g.k !== 'in') { g.m.emissiveIntensity = g.k === 'wall' ? 0.25 * K.bump(p, 0.62, 0.8) : 0; return; } const a = 0.22 + g.d * 0.075, k = Math.max(drain, E.sm(K.seg(p, a, a + 0.05))); g.m.color.copy(NEU).lerp(g.paint, k); g.m.emissiveIntensity = 0.35 * K.bump(p, a, a + 0.1); g.position.y = g.h / 2 + (drain ? 0 : 0.02 * K.bump(p, a, a + 0.1)); });
  } };
} });

// 64 ─ Islands: the sea glitters; a scan line sweeps over the grid, and each time it meets new land the whole island lights
// up tile by tile and a number pops above it: 1, 2, 3 — three islands counted
def('islands', { name: 'Islands', group: 'structure', dur: 3.4, emotion: 'land groups counted', fit: [0.32, 0.05, 0.68], yaw: -0.3, sway: 0.1, build(K) {
  const { T, M, C, E } = K, { tile } = H();
  const MAP = ['LL....', 'L..LL.', '...LL.', '....L.', '.LL...', '.LL...'], S = 0.078, X = (c) => (c - 2.5) * S, Z = (r) => (r - 2.5) * S;
  const seen = {}, isl = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) { if (MAP[r][c] !== 'L' || seen[c + ',' + r]) continue; const cells = [], q = [[c, r]]; seen[c + ',' + r] = 1; while (q.length) { const [a, b] = q.shift(); cells.push([a, b]); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => { const x = a + dc, y = b + dr; if (x < 0 || y < 0 || x > 5 || y > 5 || MAP[y][x] !== 'L' || seen[x + ',' + y]) return; seen[x + ',' + y] = 1; q.push([x, y]); }); } isl.push({ cells, at: 0.1 + ((r + 0.5) / 6) * 0.7 }); }
  const water = [], land = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) { if (MAP[r][c] === 'L') continue; water.push(K.mesh(K.box(0.072, 0.012, 0.072, 0.004), M.gloss(0x2f8cff, { roughness: 0.08 }), 'water', [X(c), 0.006, Z(r)])); }
  const LCOL = [0x3fae4a, 0x2fae7a, 0x6fb83a];
  isl.forEach((I, k) => { I.tiles = I.cells.map(([c, r], j) => { const m = M.gloss(LCOL[k], { roughness: 0.25, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.mesh(K.box(0.072, 0.05, 0.072, 0.012), m, 'land', [X(c), 0.025, Z(r)]); g.m = m; g.j = j; land.push(g); return g; }); const cxm = I.cells.reduce((s2, q) => s2 + X(q[0]), 0) / I.cells.length, czm = I.cells.reduce((s2, q) => s2 + Z(q[1]), 0) / I.cells.length; I.badge = tile(K, k + 1, 0xffffff, { w: 0.06, h: 0.06, d: 0.03 }); I.badge.position.set(cxm, 0.13, czm); I.ring = K.ring(0xffd27a, { r0: 0.04, r1: 0.16, op: 0.7, at: [cxm, 0.055, czm] }); });
  const scan = K.mesh(new T.BoxGeometry(0.5, 0.004, 0.012), M.add(0xffffff, 0), 'scan-line');
  const root = K.grp('islands', [...water, ...land, scan, ...isl.flatMap((I) => [I.badge, I.ring])]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0, sz = K.seg(p, 0.1, 0.8);
    scan.position.set(0, 0.06, Z(-0.5) + sz * 6 * S); scan.material.opacity = p > 0.1 && p < 0.8 ? 0.8 : 0;
    water.forEach((w, i) => { w.position.y = 0.006 + 0.003 * Math.sin(t * 2 + i * 0.7); });
    isl.forEach((I) => { I.tiles.forEach((g) => { const a = I.at + g.j * 0.025; g.m.emissiveIntensity = 0.6 * K.bump(p, a, a + 0.12); g.position.y = 0.025 + 0.02 * K.bump(p, a, a + 0.1); }); I.badge.scale.setScalar(Math.max(0.001, Math.max(reset, E.back(K.seg(p, I.at + 0.1, I.at + 0.17), 2.2)))); I.badge.position.y = 0.13 + 0.008 * Math.sin(t * 2.5); I.ring.at(K.seg(p, I.at + 0.08, I.at + 0.24)); });
  } };
} });

// 65 ─ Intervals: five intervals sit on their own lanes above a number line; overlapping neighbours slide down onto the
// result lane and fuse into one longer bar with a flash ([1,3] + [2,6] → [1,6], [8,10] + [9,12] → [8,12]); [15,18] drops in alone
def('intervals', { name: 'Intervals', group: 'structure', dur: 3.4, emotion: 'overlaps merge', fit: [0.33, 0.19, 0.12], yaw: -0.2, sway: 0.15, build(K) {
  const { T, M, C, E } = K, { digit } = H();
  const IV = [[1, 3], [2, 6], [8, 10], [9, 12], [15, 18]], COL = [0x5aa2ff, 0x14a3a0, 0xf2b705, 0xe85a4f, 0x7a4dff], GROUPS = [[1, 6, [0, 1], 0x2f6fe0], [8, 12, [2, 3], 0xe8913a], [15, 18, [4], 0x7a4dff]];
  const xv = (v) => -0.3 + v * 0.03, LY = (i) => 0.15 + i * 0.056, RY = 0.07;
  const bar = (a, b, c) => { const m = M.gloss(c, { roughness: 0.18, emissive: new T.Color(0xffd27a), emissiveIntensity: 0 }); const g = K.mesh(K.box((b - a) * 0.03, 0.046, 0.06, 0.014), m, 'interval', [xv((a + b) / 2), 0, 0]); g.m = m; return g; };
  const bars = IV.map(([a, b], i) => { const g = bar(a, b, COL[i]); g.position.y = LY(i); return g; });
  const merged = GROUPS.map(([a, b, , c]) => { const g = bar(a, b, c); g.position.y = RY; return g; });
  const axis = [K.mesh(K.box(0.62, 0.008, 0.03, 0.003), M.gloss(0x24262b, { roughness: 0.3 }), 'axis', [0, 0.02, 0])];
  for (let v = 0; v <= 20; v += 5) axis.push(K.mesh(K.box(0.004, 0.02, 0.01, 0.001), M.gloss(0x24262b), 'tick', [xv(v), 0.03, 0]), digit(K, String(v), 0.032, [xv(v), -0.004, 0.017], '#5a5248'));
  const flashes = GROUPS.map(([a, b]) => { const g = K.glow(0xffd27a, 0.22, 0); g.position.set(xv((a + b) / 2), RY, 0.04); return g; });
  const rings = GROUPS.map(([a, b]) => K.ring(0xffd27a, { flat: false, r0: 0.03, r1: 0.12, op: 0.7, at: [xv((a + b) / 2), RY, 0.03] }));
  const root = K.grp('intervals', [...axis, ...bars, ...merged, ...flashes, ...rings]);
  return { root, update(t, p) {
    const reset = p < 0.1 ? 1 - E.in(K.seg(p, 0, 0.08)) : 0;
    GROUPS.forEach(([a, b, mem], gi) => { const at = 0.14 + gi * 0.22, k = reset ? 0 : K.seg(p, at, at + 0.1), fuse = reset ? 0 : E.back(K.seg(p, at + 0.1, at + 0.18), 1.8);
      mem.forEach((i) => { bars[i].visible = fuse < 0.02; bars[i].position.y = K.lerp(LY(i), RY, E.in2(k)); bars[i].m.emissiveIntensity = 0.5 * K.bump(p, at - 0.02, at + 0.1); });
      merged[gi].visible = fuse > 0.02; merged[gi].scale.set(Math.max(0.001, 0.7 + 0.3 * fuse), 1 + 0.15 * K.bump(p, at + 0.1, at + 0.2), 1); merged[gi].m.emissiveIntensity = 0.7 * K.bump(p, at + 0.1, at + 0.26);
      flashes[gi].material.opacity = 0.9 * K.bump(p, at + 0.09, at + 0.2); rings[gi].at(K.seg(p, at + 0.1, at + 0.26)); });
  } };
} });

})();
