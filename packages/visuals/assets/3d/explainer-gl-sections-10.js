// explainer-gl-sections-10.js: section starters 86-95: moon, rainbow, tornado, wave, sprout, apple, coffee, headphones,
// bookmark, eye.
(function () {
const X = window.X3G = window.X3G || { defs: {}, order: [] };
X.defs = X.defs || {}; X.order = X.order || [];
const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
const PI = Math.PI;
const extKeep = (K, shape, depth, bev, seg, cs) => { const g = K.ext(shape, depth, bev, seg, cs); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; shape.getPoints(48).forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
const leafShape = (T, L, W) => { const s = new T.Shape(); s.moveTo(0, 0); s.bezierCurveTo(W, L * 0.2, W * 0.9, L * 0.75, 0, L); s.bezierCurveTo(-W * 0.9, L * 0.75, -W, L * 0.2, 0, 0); return s; };

// 86 ─ Moon: a sleepy crescent rocks gently, Z's float up from it one by one, and the stars around it twinkle in turn
def('moon', { name: 'Moon', group: 'section', dur: 3.2, emotion: 'Zzz, stars twinkle', fit: [0.44, 0.46, 0.04], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const R = 0.2, pts = []; for (let i = 0; i <= 40; i++) { const a = 1.0 + (i / 40) * (2 * PI - 2.0); pts.push(new T.Vector2(R * Math.cos(a), R * Math.sin(a))); }
  for (let i = 1; i < 40; i++) { const f = -PI / 2 - (i / 40) * PI; pts.push(new T.Vector2(0.108 + 0.168 * Math.cos(f), 0.168 * Math.sin(f))); }
  const moonM = M.gloss(0xfff0b0, { roughness: 0.3, emissive: new T.Color(0xffd77a), emissiveIntensity: 0.15 });
  const crescent = K.mesh(extKeep(K, new T.Shape(pts), 0.08, 0.025, 5, 32), moonM, 'crescent');
  const craters = [[-0.13, 0.06, 0.018], [-0.1, -0.09, 0.012], [-0.16, -0.02, 0.01]].map(([x, y, r]) => K.mesh(new T.TorusGeometry(r, 0.004, 8, 24), M.gloss(0xe8d48a, { roughness: 0.4 }), 'crater', [x, y, 0.046]));
  const eye = K.mesh(new T.TorusGeometry(0.018, 0.005, 8, 20, PI), M.gloss(0x5a4a2a, { roughness: 0.3 }), 'sleepy-eye', [-0.085, 0.03, 0.05], [0, 0, PI]);
  const moon = K.grp('moon', [crescent, ...craters, eye], [0, 0.46, 0]);
  const zM = M.gloss(0x8fb4ff, { roughness: 0.2, emissive: new T.Color(0x6f9bff), emissiveIntensity: 0.4 });
  const zs = [0.05, 0.04, 0.032].map((s, i) => { const m = K.mesh(K.ext(K.path('M -0.5 0.5 L 0.5 0.5 L 0.5 0.3 L -0.15 -0.3 L 0.5 -0.3 L 0.5 -0.5 L -0.5 -0.5 L -0.5 -0.3 L 0.15 0.3 L -0.5 0.3 Z', s), 0.01, 0.004, 2, 4), zM, 'z'); m.i = i; return m; });
  const sM = M.gloss(0xffe27a, { roughness: 0.2, emissive: new T.Color(0xffc84a), emissiveIntensity: 0.3 });
  const starG = (() => { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = PI / 2 + (i * PI) / 5, r = i % 2 ? 0.012 : 0.03; if (i) s.lineTo(r * Math.cos(a), r * Math.sin(a)); else s.moveTo(r * Math.cos(a), r * Math.sin(a)); } return K.ext(s, 0.01, 0.004, 2, 2); })();
  const SP = [[0.22, 0.66], [-0.24, 0.62], [0.26, 0.34], [-0.2, 0.3]];
  const stars = SP.map(([x, y]) => K.mesh(starG, sM, 'star', [x, y, 0]));
  const tws = SP.map(([x, y]) => { const s = K.star(0xffffff, 0.12, 0); s.position.set(x, y, 0.02); return s; });
  const halo = K.glow(0xfff1c0, 0.8, 0.35); halo.position.set(0, 0.46, -0.08);
  const root = K.grp('moon-root', [moon, ...zs, ...stars, ...tws, halo]);
  return { root, update(t, p) {
    moon.rotation.z = 0.12 * Math.sin(t * 1.1) + 0.06 * K.bump(p, 0, 0.12); K.sq(moon, 1 + 0.03 * Math.sin(t * 2.2));
    zs.forEach((z) => { const k = K.seg(p, 0.1 + z.i * 0.2, 0.6 + z.i * 0.2); z.visible = k > 0 && k < 1; z.position.set(0.05 + 0.12 * k + 0.02 * Math.sin(k * 6), 0.5 + 0.28 * k, 0.03); z.rotation.z = 0.3 * Math.sin(k * 4); z.material.opacity = 1; z.scale.setScalar(Math.max(0.001, Math.sin(PI * k) * 1.2)); });
    stars.forEach((s, i) => { const b = K.bump(p, 0.15 + i * 0.18, 0.35 + i * 0.18); s.scale.setScalar(1 + 0.5 * b); s.rotation.z = 0.5 * Math.sin(t + i); tws[i].material.opacity = b; tws[i].material.rotation = t; });
    sM.emissiveIntensity = 0.3 + 0.4 * Math.abs(Math.sin(t * 1.5)); halo.material.opacity = 0.3 + 0.1 * Math.sin(t * 2);
  } };
} });

// 87 ─ Rainbow: the arcs pull back, then draw in one colour after another from cloud to cloud; the clouds bounce as each
// lands, sparkles at the end
def('rainbow', { name: 'Rainbow', group: 'section', dur: 3, emotion: 'arcs draw in', fit: [0.44, 0.24, 0.04], sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const COL = [0xe5483d, 0xff8a1e, 0xf2c12e, 0x2fbf6a, 0x2f6fe0, 0x8a4fd8];
  const arcs = COL.map((c, i) => { const r = 0.3 - i * 0.026, pts = []; for (let j = 0; j <= 48; j++) { const a = PI - (j / 48) * PI; pts.push([r * Math.cos(a), 0.05 + r * Math.sin(a), 0]); } const g = K.tube(pts, 0.0125, 96, 10); const m = K.mesh(g, M.gloss(c, { roughness: 0.18, emissive: new T.Color(c), emissiveIntensity: 0.12 }), 'arc'); m.total = g.index.count; return m; });
  const cm = M.gloss(0xffffff, { roughness: 0.4, sheen: 0.5, sheenColor: new T.Color(0xdfe9ff) });
  const cloud = (x) => K.grp('cloud', [[0, 0, 0.07], [-0.06, -0.01, 0.05], [0.06, -0.01, 0.055], [0.0, 0.04, 0.05]].map(([cx, cy, r]) => K.mesh(new T.SphereGeometry(r, 28, 18), cm, 'puff', [cx, cy, 0.02])), [x, 0.05, 0]);
  const clouds = [cloud(-0.24), cloud(0.24)];
  const sp = K.sparks({ n: 20, seed: 87, c: [0xffffff, 0xffe08a], size: 0.022, v: 0.6, spread: 1.6, g: -0.3, life: 0.7, at: [0.24, 0.12, 0.05] });
  const tw = K.star(0xffffff, 0.22, 0);
  const root = K.grp('rainbow', [...arcs, ...clouds, sp, tw]);
  return { root, update(t, p) {
    const back = E.in(K.seg(p, 0, 0.08));
    arcs.forEach((m, i) => { const k = p < 0.09 ? 1 - back : E.out(K.seg(p, 0.1 + i * 0.07, 0.36 + i * 0.07)); m.visible = k > 0.01; m.geometry.setDrawRange(0, Math.floor((m.total * k) / 60) * 60); });
    clouds.forEach((c, i) => { const land = i ? K.bump(p, 0.36, 0.48) + K.bump(p, 0.7, 0.8) : K.bump(p, 0.08, 0.16); c.scale.set(1 + 0.1 * land, 1 - 0.12 * land, 1); c.position.y = 0.05 + 0.006 * Math.sin(t * 1.6 + i); });
    sp.at((p - 0.72) * 3); tw.position.set(0, 0.36, 0.04); tw.material.opacity = K.bump(p, 0.78, 1); tw.material.rotation = t;
  } };
} });

// 88 ─ Tornado: a small whirl spins up into a tall, swaying funnel; debris orbits and climbs, dust rings spread at the
// base, then it calms
def('tornado', { name: 'Tornado', group: 'section', dur: 3.2, emotion: 'funnel swirls', fit: [0.44, 0.4, 0.06], sway: 0.1, build(K) {
  const { T, M, C, E } = K;
  const rm = M.gloss(0x9fb3c8, { roughness: 0.35, transparent: true, opacity: 0.88 });
  const rings = []; for (let i = 0; i < 10; i++) { const r = 0.03 + i * 0.022, m = K.mesh(new T.TorusGeometry(r, 0.012 + i * 0.0014, 10, 48, 2 * PI - 0.9), rm, 'swirl', [0, 0.06 + i * 0.068, 0], [PI / 2, 0, 0]); m.i = i; rings.push(m); }
  const r = K.rng(88), debris = []; for (let i = 0; i < 10; i++) { const d = K.mesh(i % 3 ? K.box(0.02, 0.012, 0.016, 0.004) : new T.TetrahedronGeometry(0.014), M.gloss([0x8a5a2e, 0x5fbf6a, 0x7a7a80][i % 3], { roughness: 0.4 }), 'debris'); d.ph = r(); d.a0 = r() * PI * 2; debris.push(d); }
  const dust = [0, 1].map(() => K.ring(0xb9ab98, { r0: 0.06, r1: 0.32, op: 0.6, at: [0, 0.004, 0] }));
  const root = K.grp('tornado', [...rings, ...debris, ...dust]);
  return { root, update(t, p) {
    const power = 0.35 + 0.65 * E.io(K.seg(p, 0.05, 0.35)) * (1 - 0.65 * E.io(K.seg(p, 0.82, 1))), spin = t * 3 + 18 * E.io(K.seg(p, 0.05, 0.95));
    rings.forEach((m) => { const h = m.i / 9, show = Math.min(1, Math.max(0, power * 1.4 - h * 0.5)); m.scale.setScalar(Math.max(0.001, 0.4 + 0.6 * show)); m.position.set(0.05 * Math.sin(t * 1.8 + h * 3) * h * power, 0.06 + m.i * 0.068 * (0.55 + 0.45 * power), 0.03 * Math.cos(t * 1.4 + h * 2) * h); m.rotation.z = spin * (1.4 - h * 0.6) + m.i * 0.7; });
    debris.forEach((d, i) => { const k = (t * 0.35 + d.ph) % 1, a = d.a0 + spin * 1.2, rr = 0.06 + 0.2 * k; d.position.set(rr * Math.cos(a), 0.05 + 0.6 * k * power, rr * Math.sin(a)); d.rotation.set(t * 3 + i, t * 2, 0); d.visible = power > 0.5; });
    dust.forEach((d, i) => d.at(((t * 0.8 + i * 0.5) % 1) * (power > 0.45 ? 1 : 0) - (power > 0.45 ? 0 : 1)));
  } };
} });

// 89 ─ Ocean wave: the swell rises and rolls forward, its lip curls over and CRASHES in white spray and foam, then the sea
// smooths and builds again
def('wave', { name: 'Ocean wave', group: 'section', dur: 3.2, emotion: 'curls and crashes', fit: [0.46, 0.22, 0.14], yaw: -0.35, sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const sea = K.mesh(K.box(0.8, 0.03, 0.42, 0.012), M.gloss(0x1f7fc4, { roughness: 0.08, transparent: true, opacity: 0.85 }), 'sea', [0, 0.015, 0]);
  const waterM = M.gloss(0x1d9bd8, { roughness: 0.06, clearcoat: 1 });
  const body = K.mesh(K.ext(K.path('M -0.3 0 L 0.26 0 Q 0.18 0.03 0.12 0.14 Q 0.07 0.26 -0.02 0.31 Q -0.12 0.34 -0.19 0.26 Q -0.24 0.16 -0.3 0.1 Z'), 0.36, 0.03, 4, 24), waterM, 'swell');
  const swell = K.grp('swell', [body], [0, 0.03, 0]);
  const lipPts = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * PI * 1.1; lipPts.push([0.07 * Math.sin(a), 0.07 * (1 - Math.cos(a)), 0]); }
  const lip = K.grp('lip', [K.mesh(K.tube(lipPts, 0.03, 40, 12), waterM, 'lip')], [0.0, 0.28, 0]);
  lip.scale.set(1, 1, 6);
  const foamM = M.gloss(0xffffff, { roughness: 0.4 });
  const foamCap = K.mesh(K.tube([[-0.18, 0.27, 0], [-0.08, 0.31, 0], [0.02, 0.3, 0]], 0.018, 24, 8), foamM, 'foam-cap', null, null, [1, 1, 1]);
  foamCap.scale.z = 9;
  const spray = K.bits({ n: 30, seed: 89, geo: new T.SphereGeometry(1, 10, 8), mat: [foamM], v: 1.3, spread: 1.4, g: -2.4, size: 0.018, life: 0.9, dir: [0.4, 1, 0], at: [0.12, 0.08, 0] });
  const foam = K.puff({ n: 10, seed: 90, c: 0xffffff, size: 0.18, up: 0.12, w: 0.8, life: 1.2, op: 0.75, at: [0.14, 0.05, 0] });
  const ring = K.ring(0xffffff, { r0: 0.1, r1: 0.4, op: 0.7, at: [0.14, 0.035, 0] });
  const wave = K.grp('wave', [swell, lip, foamCap]);
  const root = K.grp('wave-root', [sea, wave, spray, foam, ring]);
  return { root, update(t, p, v) {
    const rise = E.out(K.seg(p, 0.02, 0.32)), curl = E.in(K.seg(p, 0.26, 0.48)), crash = K.seg(p, 0.48, 0.6), rebuild = E.io(K.seg(p, 0.72, 1));
    const h = p < 0.48 ? 0.35 + 0.65 * rise : p < 0.72 ? 1 - 0.7 * E.out(crash) : 0.3 + 0.7 * rebuild;
    swell.scale.set(1, Math.max(0.05, h), 1); wave.position.x = -0.1 + 0.18 * E.io(K.seg(p, 0.02, 0.5)) - 0.08 * (p > 0.72 ? rebuild : 0) * 0 ;
    lip.visible = p < 0.6 || p > 0.9; lip.position.set(0.0 + 0.02 * curl, 0.03 + 0.29 * h, 0); lip.rotation.z = 0.4 - 2.2 * curl - 0.6 * E.in(crash);
    foamCap.position.y = 0.03 * (1 - h); foamCap.scale.y = Math.max(0.2, h); foamCap.visible = h > 0.3;
    const a = (p - 0.48) * 3.2; spray.at(a); foam.at(a); ring.at(K.seg(p, 0.48, 0.7));
    const hit = a >= 0 && a < 0.4 ? 1 - a / 0.4 : 0; if (hit > 0) v.shake = [0.012 * hit * Math.sin(t * 80), 0.008 * hit];
  } };
} });

// 90 ─ Sprout: a seed on the soil cracks open with a puff, a stem shoots up, two leaves unfurl with a bounce, a bud forms
// and glows
def('sprout', { name: 'Sprout', group: 'section', dur: 3.2, emotion: 'seed splits, leaves unfurl', fit: [0.42, 0.3, 0.1], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const pot = K.mesh(K.lathe([0, 0, 0.1, 0, 0.13, 0.15, 0.155, 0.155, 0.158, 0.2, 0.14, 0.2, 0.128, 0.185], 48), M.gloss(0xc8653a, { roughness: 0.4, clearcoat: 0.5 }), 'pot');
  const soil = K.mesh(new T.CircleGeometry(0.13, 40), M.matte(0x3a2618, 0.95), 'soil', [0, 0.186, 0], [-PI / 2, 0, 0]);
  const seedM = M.gloss(0x8a5a2e, { roughness: 0.3 });
  const halves = [-1, 1].map((s) => K.grp('seed-half', [K.mesh(new T.SphereGeometry(0.03, 24, 16, s > 0 ? 0 : PI, PI), seedM, 'seed', null, null, [1, 0.75, 0.8])], [0, 0.205, 0]));
  const sp = []; for (let i = 0; i <= 12; i++) { const u = i / 12; sp.push([0.012 * Math.sin(u * 4), u * 0.24, 0]); }
  const stem = K.grp('stem', [K.mesh(K.tube(sp, 0.009, 30, 8), M.gloss(0x3fa34d, { roughness: 0.3 }), 'stem')], [0, 0.19, 0]);
  const leafM = M.gloss(0x4cc25e, { roughness: 0.22, side: T.DoubleSide });
  const leaves = [-1, 1].map((s) => { const L = K.mesh(K.ext(leafShape(T, 0.13, 0.05), 0.006, 0.002, 2, 16), leafM, 'leaf'); L.position.y = 0.065; const g = K.grp('leaf-pivot', [L], [0, 0.43, 0]); g.s = s; return g; });
  const bud = K.mesh(new T.SphereGeometry(0.022, 20, 14), M.gloss(0xff7aa8, { roughness: 0.2, emissive: new T.Color(0xff5a8a), emissiveIntensity: 0 }), 'bud', [0.0, 0.44, 0], null, [1, 1.3, 1]);
  const puff = K.puff({ n: 5, seed: 90, c: 0x6b4a32, size: 0.08, up: 0.08, w: 0.2, life: 0.6, op: 0.5, at: [0, 0.2, 0] });
  const glow = K.glow(0xb6f5c8, 0.4, 0), tw = K.star(0xffffff, 0.18, 0);
  const root = K.grp('sprout', [pot, soil, ...halves, stem, ...leaves, bud, puff, glow, tw]);
  return { root, update(t, p) {
    const reset = E.in(K.seg(p, 0, 0.08)), split = E.out(K.seg(p, 0.12, 0.22)), grow = E.back(K.seg(p, 0.2, 0.45), 1.3), open = E.back(K.seg(p, 0.42, 0.66), 1.8), budK = E.back(K.seg(p, 0.64, 0.78), 2);
    const g = p < 0.09 ? 1 - reset : grow, o = p < 0.09 ? 1 - reset : open, b = p < 0.09 ? 1 - reset : budK;
    halves.forEach((h, i) => { const s = i ? 1 : -1; h.visible = p < 0.09 ? reset > 0.5 : split < 1; h.rotation.z = s * 0.9 * split; h.position.x = s * 0.02 * split; });
    stem.scale.set(1, Math.max(0.001, g), 1); stem.rotation.z = 0.05 * Math.sin(t * 1.4);
    leaves.forEach((l) => { l.position.y = 0.19 + 0.24 * g; l.rotation.z = l.s * (0.15 + 0.95 * o) + 0.05 * Math.sin(t * 2 + l.s); l.scale.setScalar(Math.max(0.001, o)); });
    bud.position.y = 0.19 + 0.255 * g; bud.scale.set(Math.max(0.001, b), Math.max(0.001, 1.3 * b), Math.max(0.001, b)); bud.material.emissiveIntensity = 0.5 * K.bump(p, 0.72, 0.95);
    puff.at((p - 0.14) * 3.2); glow.position.set(0, 0.47, -0.04); glow.material.opacity = 0.7 * K.bump(p, 0.7, 1);
    tw.position.set(0.05, 0.5, 0.04); tw.material.opacity = K.bump(p, 0.76, 0.98); tw.material.rotation = t;
  } };
} });

// 91 ─ Apple: lifted away, it drops spinning, lands with a squash, bounces twice, rolls a little and shines
def('apple', { name: 'Apple', group: 'section', dur: 3, emotion: 'falls, bounces, shines', fit: [0.4, 0.26, 0.08], yaw: -0.3, sway: 0.2, build(K) {
  const { T, M, C, E } = K;
  const body = K.mesh(K.lathe([0, 0.02, 0.05, 0, 0.11, 0.02, 0.15, 0.07, 0.165, 0.14, 0.155, 0.2, 0.12, 0.25, 0.06, 0.262, 0.02, 0.245, 0, 0.238], 64, 48), M.gloss(0xd42a2a, { roughness: 0.12, clearcoat: 1 }), 'apple');
  const stem = K.mesh(K.tube([[0, 0.235, 0], [0.006, 0.27, 0], [0.02, 0.3, 0]], 0.008, 16, 8), M.gloss(0x5a3518, { roughness: 0.4 }), 'stem');
  const leaf = K.grp('leaf', [K.mesh(K.ext(leafShape(T, 0.09, 0.035), 0.005, 0.002, 2, 12), M.gloss(0x3fa34d, { roughness: 0.25, side: T.DoubleSide }), 'leaf')], [0.012, 0.275, 0]);
  leaf.rotation.set(0.3, 0, -1.0);
  const apple = K.grp('apple', [body, stem, leaf]);
  const ring = K.ring(0xffffff, { r0: 0.12, r1: 0.4, op: 0.55, at: [0, 0.004, 0] });
  const glint = K.sweep(0xffffff, 0.3), sp = K.sparks({ n: 18, seed: 91, c: [0xffffff, 0xffe08a], size: 0.022, v: 0.5, spread: 1.6, g: -0.3, life: 0.6, at: [0.05, 0.26, 0.08] });
  const root = K.grp('apple-root', [apple, ring, glint, sp]);
  return { root, update(t, p, v) {
    const up = E.in(K.seg(p, 0, 0.08)), fall = E.in2(K.seg(p, 0.1, 0.32)), b = K.seg(p, 0.32, 0.62);
    let y = p < 0.1 ? 0.7 * up : 0.7 * (1 - fall); if (p >= 0.32) y = 0.12 * Math.abs(Math.sin(PI * 2 * b)) * Math.pow(1 - b, 2);
    apple.position.set(0.06 * E.out(K.seg(p, 0.32, 0.8)) - 0.06 * E.io(K.seg(p, 0.86, 1)), y, 0);
    apple.rotation.set(0, 0.3 * Math.sin(t * 0.8), -PI * 2 * fall * (p < 0.32 ? 1 : 0) - 0.5 * E.out(K.seg(p, 0.32, 0.8)) + 0.5 * E.io(K.seg(p, 0.86, 1)));
    K.sq(apple, 1 - 0.16 * K.bump(p, 0.31, 0.37) - 0.08 * K.bump(p, 0.46, 0.5) + 0.06 * K.bump(p, 0.24, 0.32));
    leaf.rotation.z = -1.0 + 0.4 * K.wob(p, 0.32, 0.7, 3);
    ring.at(K.seg(p, 0.32, 0.5)); glint.at(K.seg(p, 0.66, 0.84), [-0.12, 0.24, 0.16], [0.12, 0.08, 0.16]); sp.at((p - 0.7) * 3);
    if (v.shadow) v.shadow.scale.setScalar(1 - 0.6 * Math.min(1, y / 0.7));
  } };
} });

// 92 ─ Coffee: a spoon stirs the latte heart into a swirl, then curls of steam rise and drift from the warm cup
def('coffee', { name: 'Coffee', group: 'section', dur: 3.2, emotion: 'stirs, steam curls rise', fit: [0.42, 0.3, 0.2], yaw: -0.4, sway: 0.18, build(K) {
  const { T, M, C, E } = K;
  const cer = M.gloss(0xf6f1e8, { roughness: 0.16 }), band = M.gloss(0x2f6fe0, { roughness: 0.2 });
  const saucer = K.mesh(K.lathe([0, 0, 0.2, 0, 0.23, 0.02, 0.24, 0.03, 0.19, 0.02, 0.12, 0.018, 0, 0.018], 64), cer, 'saucer');
  const mug = K.mesh(K.lathe([0, 0.02, 0.1, 0.02, 0.12, 0.03, 0.13, 0.2, 0.135, 0.22, 0.125, 0.22, 0.12, 0.2, 0.115, 0.04, 0, 0.04], 64), cer, 'mug');
  const stripe = K.mesh(new T.CylinderGeometry(0.1305, 0.129, 0.03, 64, 1, true), band, 'stripe', [0, 0.16, 0]);
  const handle = K.mesh(new T.TorusGeometry(0.05, 0.014, 14, 32, PI * 1.25), cer, 'handle', [0.135, 0.13, 0], [0, 0, -PI * 0.62]);
  const art = K.canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128); gr.addColorStop(0, '#c58a52'); gr.addColorStop(1, '#6b3d1e'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.fillStyle = '#f4e3c8'; g.beginPath(); g.moveTo(128, 196); g.bezierCurveTo(60, 150, 70, 80, 112, 86); g.bezierCurveTo(124, 88, 128, 100, 128, 110); g.bezierCurveTo(128, 100, 132, 88, 144, 86); g.bezierCurveTo(186, 80, 196, 150, 128, 196); g.fill(); });
  const surf = K.mesh(new T.CircleGeometry(0.114, 48), new T.MeshPhysicalMaterial({ name: 'latte', map: art, roughness: 0.15, clearcoat: 1 }), 'coffee', [0, 0.195, 0], [-PI / 2, 0, 0]);
  const spoon = K.grp('spoon', [K.mesh(K.box(0.012, 0.22, 0.004, 0.003), M.metal(C.chrome, 0.12), 'spoon-handle', [0, 0.11, 0]), K.mesh(new T.SphereGeometry(0.022, 16, 10), M.metal(C.chrome, 0.12), 'spoon-bowl', [0, 0, 0], null, [1, 0.3, 1.4])]);
  const steamM = new T.MeshBasicMaterial({ name: 'steam', color: 0xc9d4e2, transparent: true, opacity: 0, depthWrite: false });
  const curls = [-0.04, 0.0, 0.045].map((x, i) => { const pts = []; for (let j = 0; j <= 20; j++) { const u = j / 20; pts.push([x + 0.03 * Math.sin(u * 7 + i * 2), u * 0.3, 0.02 * Math.cos(u * 6 + i)]); } const m = K.mesh(K.tube(pts, 0.009, 60, 6), steamM.clone(), 'steam'); m.i = i; return m; });
  const glow = K.glow(0xffd9a8, 0.5, 0);
  const root = K.grp('coffee', [saucer, mug, stripe, handle, surf, spoon, ...curls, glow]);
  return { root, update(t, p) {
    const stir = K.seg(p, 0.06, 0.4), sa = PI * 4 * E.io(stir), on = K.bump(p, 0.04, 0.44) > 0 ? 1 : 0;
    spoon.visible = on > 0; spoon.position.set(0.05 * Math.cos(sa), 0.2, 0.05 * Math.sin(sa)); spoon.rotation.set(0.35 * Math.sin(sa), 0, -0.35 * Math.cos(sa));
    surf.rotation.z = sa * 0.6 + 0.1 * t;
    const steam = E.out(K.seg(p, 0.3, 0.55)) * (1 - 0.5 * K.seg(p, 0.92, 1)) + 0.25;
    curls.forEach((c) => { const k = (t * 0.25 + c.i * 0.33) % 1; c.position.y = 0.2 + 0.1 * k; c.scale.set(1 + 0.5 * k, 0.6 + 0.6 * steam, 1 + 0.5 * k); c.material.opacity = 0.75 * steam * Math.sin(PI * k); c.rotation.y = t * 0.3 + c.i; });
    glow.position.set(0, 0.28, 0); glow.material.opacity = 0.3 * steam;
  } };
} });

// 93 ─ Headphones: they bounce to the beat, the ear cups pulse with light, music notes float up and sound rings spread
def('headphones', { name: 'Headphones', group: 'section', dur: 3, emotion: 'bounce to the beat', fit: [0.44, 0.38, 0.06], yaw: -0.35, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const black = M.gloss(0x1d1f25, { roughness: 0.2 }), cush = M.gloss(0x2a2c33, { roughness: 0.55 }), accent = M.gloss(C.red, { roughness: 0.2 });
  const bp = []; for (let i = 0; i <= 30; i++) { const a = PI - (i / 30) * PI; bp.push([0.2 * Math.cos(a), 0.36 + 0.2 * Math.sin(a), 0]); }
  const bandM = K.mesh(K.tube(bp, 0.018, 60, 12), black, 'headband'), pad = K.mesh(K.tube(bp.slice(9, 22), 0.024, 30, 12), cush, 'band-pad');
  const ledM = M.emit(0x63e6ff, 0.4, 0x0b2a33);
  const cup = (s) => K.grp('ear-cup', [K.mesh(new T.CylinderGeometry(0.085, 0.085, 0.06, 48).rotateZ(PI / 2), black, 'cup'), K.mesh(new T.TorusGeometry(0.07, 0.022, 14, 48), cush, 'cushion', [-s * 0.035, 0, 0], [0, PI / 2, 0]), K.mesh(new T.CylinderGeometry(0.06, 0.06, 0.004, 48).rotateZ(PI / 2), accent, 'cap', [s * 0.031, 0, 0]), K.mesh(new T.TorusGeometry(0.075, 0.005, 8, 48), ledM, 'led-ring', [s * 0.032, 0, 0], [0, PI / 2, 0]), K.mesh(K.box(0.02, 0.06, 0.03, 0.008), black, 'yoke', [0, 0.08, 0])], [s * 0.21, 0.3, 0]);
  const cups = [cup(-1), cup(1)];
  const hp = K.grp('headphones', [bandM, pad, ...cups]);
  const noteM = [C.red, 0x2f6fe0, C.yellow].map((c) => M.gloss(c, { roughness: 0.2, emissive: new T.Color(c), emissiveIntensity: 0.25 }));
  const notes = noteM.map((m, i) => { const g = K.grp('note', [K.mesh(new T.SphereGeometry(0.022, 16, 12), m, 'note-head', null, null, [1.3, 1, 0.8]), K.mesh(K.box(0.008, 0.08, 0.008, 0.003), m, 'note-stem', [0.025, 0.04, 0]), K.mesh(K.box(0.04, 0.01, 0.008, 0.003), m, 'note-flag', [0.04, 0.075, 0], [0, 0, -0.5])]); g.i = i; return g; });
  const rings = [0, 1].map(() => K.ring(0x63e6ff, { flat: false, r0: 0.08, r1: 0.22, op: 0.7 }));
  const root = K.grp('headphones-root', [hp, ...notes, ...rings]);
  const B = [0.12, 0.27, 0.42, 0.57, 0.72];
  return { root, update(t, p) {
    let beat = 0; B.forEach((b) => { beat = Math.max(beat, K.bump(p, b, b + 0.08)); });
    const pre = K.bump(p, 0.02, 0.1);
    hp.position.y = 0.04 * beat - 0.02 * pre; K.sq(hp, 1 - 0.06 * K.bump(p, 0.02, 0.1) + 0.05 * beat); hp.rotation.z = 0.05 * Math.sin(t * 4) * K.bump(p, 0.1, 0.85);
    cups.forEach((c) => { c.scale.setScalar(1 + 0.06 * beat); }); ledM.emissiveIntensity = 0.4 + 2.4 * beat;
    notes.forEach((n) => { const k = K.seg(p, 0.12 + n.i * 0.2, 0.62 + n.i * 0.2); n.visible = k > 0 && k < 1; n.position.set((n.i - 1) * 0.16 + 0.03 * Math.sin(k * 8), 0.42 + 0.3 * k, 0.06); n.rotation.z = 0.3 * Math.sin(k * 6); n.scale.setScalar(Math.max(0.001, Math.sin(PI * k) * 1.3)); });
    rings.forEach((r, i) => { r.position.set((i ? 1 : -1) * 0.26, 0.3 + hp.position.y, 0); r.at(((p * 6.6) % 1) * (p > 0.1 && p < 0.85 ? 1 : 0) - (p > 0.1 && p < 0.85 ? 0 : 1)); });
  } };
} });

// 94 ─ Bookmark: a red ribbon flutters down, slips into the top of the book, and its tail curls over the cover and sways;
// the book nudges
def('bookmark', { name: 'Bookmark', group: 'section', dur: 3, emotion: 'ribbon drops in', fit: [0.42, 0.36, 0.06], yaw: -0.5, sway: 0.15, build(K) {
  const { T, M, C, E } = K;
  const cover = M.gloss(0x1f3f7a, { roughness: 0.3, clearcoat: 0.8 }), gold = M.metal(C.gold, 0.15);
  const pagesT = K.canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#f4ecdc'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,100,70,0.25)'; for (let x = 2; x < w; x += 3) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } });
  const pm = new T.MeshStandardMaterial({ name: 'pages', map: pagesT, roughness: 0.8 });
  const H = 0.46, W = 0.32, D = 0.08, Y = 0.04 + H / 2;
  const book = K.grp('book', [K.mesh(K.box(W, H, 0.012, 0.004), cover, 'front-cover', [0.004, 0, D / 2]), K.mesh(K.box(W, H, 0.012, 0.004), cover, 'back-cover', [0.004, 0, -D / 2]), K.mesh(new T.BoxGeometry(W - 0.02, H - 0.02, D - 0.012), pm, 'pages', [0.008, 0, 0]), K.mesh(new T.CylinderGeometry(D / 2 + 0.006, D / 2 + 0.006, H, 24, 1, false, PI, PI), cover, 'spine', [-W / 2 + 0.004, 0, 0]), K.mesh(K.box(0.18, 0.04, 0.002, 0.002), gold, 'title-band', [0.02, 0.12, D / 2 + 0.007])], [0, Y, 0]);
  const rg = new T.PlaneGeometry(0.03, 0.5, 1, 30), base = rg.attributes.position.array.slice();
  const ribbon = K.mesh(rg, M.gloss(0xd0302a, { roughness: 0.35, side: T.DoubleSide, sheen: 0.6, sheenColor: new T.Color(0xff9a8a) }), 'ribbon');
  const charm = K.mesh(new T.SphereGeometry(0.014, 14, 10), gold, 'charm');
  const ring = K.ring(0xffffff, { flat: false, r0: 0.04, r1: 0.16, op: 0.6 });
  const root = K.grp('bookmark', [book, ribbon, charm, ring]);
  const P = rg.attributes.position, top = Y + H / 2, tip = new T.Vector3();
  return { root, update(t, p) {
    const drop = E.in2(K.seg(p, 0.04, 0.3)), curl = E.back(K.seg(p, 0.3, 0.5), 1.5) * (1 - E.io(K.seg(p, 0.9, 1)));
    const yOff = 0.6 * (1 - drop), sway = 0.12 * Math.sin(t * 2.2) * (1 - curl) + 0.15 * K.wob(p, 0.4, 1, 3) * curl;
    for (let i = 0; i < P.count; i++) { const x = base[i * 3], y0 = base[i * 3 + 1]; let wy = top - 0.18 + (y0 + 0.25) + yOff, wz = 0.01, wx = 0.05 + x;
      const over = wy - top; if (over > 0) { const a = Math.min(PI * 0.85, (over / 0.12) * PI * 0.5 * curl + sway * over * 4); wy = top + Math.sin(a) * (over / Math.max(0.001, a || 1)) * (a > 0.001 ? a : 1) * (a > 0.001 ? 1 : 1); wy = top + (a > 0.001 ? (over * Math.sin(a)) / a : over); wz = 0.01 + (a > 0.001 ? (over * (1 - Math.cos(a))) / a : 0); }
      wx += 0.01 * Math.sin(t * 6 + y0 * 20) * (1 - drop); P.setXYZ(i, wx, wy, wz); }
    P.needsUpdate = true; rg.computeVertexNormals();
    tip.set(P.getX(P.count - 1), P.getY(P.count - 1), P.getZ(P.count - 1)); charm.position.copy(tip);
    const nudge = K.bump(p, 0.28, 0.36); book.rotation.z = -0.03 * nudge; ring.position.set(0.05, top, 0.03); ring.at(K.seg(p, 0.28, 0.46));
  } };
} });

// 95 ─ Eye: it squeezes shut, opens wide with a glint, looks left, right and up, blinks twice and looks back at you
def('eye', { name: 'Eye', group: 'section', dur: 3.2, emotion: 'opens, looks, blinks', fit: [0.36, 0.4, 0.04], sway: 0.12, build(K) {
  const { T, M, C, E } = K;
  const R = 0.17, Y = 0.4;
  const irisT = K.canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, '#0b1a3a'); gr.addColorStop(0.32, '#0b1a3a'); gr.addColorStop(0.36, '#2f8fe0'); gr.addColorStop(0.8, '#1f5fb8'); gr.addColorStop(1, '#0d2f66'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(160,215,255,0.5)'; g.lineWidth = 2; for (let i = 0; i < 48; i++) { const a = (i / 48) * PI * 2; g.beginPath(); g.moveTo(128 + 48 * Math.cos(a), 128 + 48 * Math.sin(a)); g.lineTo(128 + 118 * Math.cos(a + 0.06), 128 + 118 * Math.sin(a + 0.06)); g.stroke(); } });
  const iris = K.mesh(new T.CircleGeometry(0.085, 48), new T.MeshPhysicalMaterial({ name: 'iris', map: irisT, roughness: 0.1, clearcoat: 1 }), 'iris', [0, 0, R * 0.965]);
  const eyeball = K.grp('eyeball', [K.mesh(new T.SphereGeometry(R, 64, 48), M.gloss(0xfbfbfd, { roughness: 0.12, clearcoat: 1 }), 'sclera'), iris, K.mesh(new T.SphereGeometry(R * 1.004, 48, 24, 0, PI * 2, 0, 0.62), M.glass(0xffffff, { opacity: 0.1 }), 'cornea', null, [PI / 2, 0, 0])]);
  const lidM = M.gloss(0xe9b48f, { roughness: 0.3, side: T.DoubleSide });
  const topLid = K.grp('top-lid', [K.mesh(new T.SphereGeometry(R * 1.06, 48, 24, 0, PI * 2, 0, PI / 2), lidM, 'top-lid')]);
  const botLid = K.grp('bottom-lid', [K.mesh(new T.SphereGeometry(R * 1.05, 48, 24, 0, PI * 2, PI / 2, PI / 2), lidM, 'bottom-lid')]);
  const head = K.grp('eye', [eyeball, topLid, botLid], [0, Y, 0]);
  const glint = K.star(0xffffff, 0.16, 0);
  const root = K.grp('eye-root', [head, glint]);
  return { root, update(t, p) {
    const shut = K.bump(p, 0, 0.12), blink = Math.max(K.bump(p, 0.74, 0.8), K.bump(p, 0.82, 0.88)), wide = K.bump(p, 0.12, 0.26);
    const c = Math.max(shut, blink);
    topLid.rotation.x = -0.45 - 0.15 * wide + 1.55 * c; botLid.rotation.x = 0.4 + 0.1 * wide - 1.05 * c;
    const lx = -0.5 * K.bump(p, 0.26, 0.46) + 0.5 * K.bump(p, 0.44, 0.62), ly = -0.35 * K.bump(p, 0.6, 0.74);
    eyeball.rotation.set(ly, lx, 0); head.scale.setScalar(1 + 0.05 * wide);
    glint.position.set(0.05, Y + 0.06, R + 0.02); glint.material.opacity = K.bump(p, 0.16, 0.3); glint.material.rotation = t;
  } };
} });


})();
