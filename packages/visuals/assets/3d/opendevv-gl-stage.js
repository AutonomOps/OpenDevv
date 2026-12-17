/* opendevv-gl-stage.js: the shared product stage of OpenDevv's glossy object packs (utility, tools, MCP tiles).
 * Loaded after explainer-gl.js and before the packs; exposes window.OPENDEVV_STAGE:
 *   SIG              signal colours: green pass, red fail, amber warn, gold best, blue data, slate idle
 *   kit(K, accent)   house materials (white / ink lacquer, steel, chrome, gold, glass, signal glosses and glows), a
 *                    normal-blend ring (nring), a halo sprite, glyph decals and line textures
 *   stage(K, accent) the standard stage every asset gets: root and object groups plus ring, pass ring, pulse ring,
 *                    sparks, glint, halo, confetti and puff, with glint(), burst(), pop() and reset() helpers
 *   object(id, spec) registers one pack object on that stage with the house framing and a deterministic update
 *   catalog(rows)    appends [id, name, group, emotion, use, file] rows to window.X3G_CATALOG without duplicates
 * kit() and stage() moved here unchanged from opendevv-gl-utility.js, so the 100 utility objects draw exactly as before. */
(function () {
const PI = Math.PI;
const SIG = { ok: 0x22C55E, bad: 0xEF4444, warn: 0xF5A524, gold: 0xE8B65A, data: 0x2F6BFF, idle: 0x94A3B8 };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

/* ───────────── shared kit ───────────── */
function kit(K, accent) {
  const { T, M } = K;
  const nm = (m, n) => { m.name = n; return m; };
  const m = {
    accent: nm(M.gloss(accent, { roughness: 0.22 }), 'accent'), white: nm(M.gloss(0xF7F9FC, { roughness: 0.18 }), 'white'), ink: nm(M.gloss(0x141a26, { roughness: 0.22 }), 'ink'),
    steel: nm(M.metal(0xd0d7e0, 0.3), 'steel'), chrome: nm(M.metal(0xE6E9EE, 0.12), 'chrome'), gold: nm(M.metal(0xE8B65A, 0.18), 'gold'), glass: nm(M.glass(0xffffff, { opacity: 0.26 }), 'glass'),
    ok: nm(M.gloss(SIG.ok, { roughness: 0.22 }), 'pass'), bad: nm(M.gloss(SIG.bad, { roughness: 0.22 }), 'fail'), warn: nm(M.gloss(SIG.warn, { roughness: 0.22 }), 'warning'),
    data: nm(M.gloss(SIG.data, { roughness: 0.22 }), 'data'), grey: nm(M.gloss(0xC7CFDA, { roughness: 0.3 }), 'grey'), paper: nm(M.matte(0xF8F6F1, 0.7), 'paper'),
    glowA: nm(M.emit(accent, 1.6, 0x111111), 'glow'), glowOk: nm(M.emit(SIG.ok, 1.6, 0x0a1a10), 'glow-pass'), glowBad: nm(M.emit(SIG.bad, 1.6, 0x1a0a0a), 'glow-fail'), glowWarn: nm(M.emit(SIG.warn, 1.6, 0x1a120a), 'glow-warning'),
  };
  const nring = (c, o = {}) => { const r = K.mesh(new T.RingGeometry(o.inner || 0.86, 1, 72), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 'ring'); r.material.name = 'ring'; if (o.flat !== false) r.rotation.x = -PI / 2; if (o.at) r.position.set(...o.at); r.at = (k) => { const v = k > 0 && k < 1; r.visible = v; if (!v) return; r.scale.setScalar(K.lerp(o.r0 || 0.1, o.r1 || 0.5, K.E.out(k))); r.material.opacity = (o.op || 0.7) * Math.pow(1 - k, 1.3); }; r.at(-1); return r; };
  const halo = (c, s = 0.8) => { const h = K.sprite(K.glowTex(), c, 0, false); h.scale.setScalar(s); h.name = 'halo'; h.renderOrder = -2; return h; };
  // text / glyph decal: white (or given colour) characters on a transparent canvas
  const glyph = (text, w, o = {}) => { const tx = K.label(text, { size: o.size || (text.length > 3 ? 92 : text.length > 2 ? 120 : 150), color: o.color || '#ffffff', weight: o.weight || 800, w: 256, h: 256, font: o.font, dy: o.dy || 6 }); const d = K.decal(tx, w, w, o.name || 'glyph'); return d; };
  const linesTex = (rows, o = {}) => K.canvasTex(o.w || 128, o.h || 160, (g, w, h) => { if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h); } rows.forEach(([x, y, len, c], i) => { g.fillStyle = c || '#9aa6b8'; const r = (o.lh || 8) / 2; g.beginPath(); if (g.roundRect) g.roundRect(x, y, len, o.lh || 8, r); else g.rect(x, y, len, o.lh || 8); g.fill(); }); });
  return { m, nring, halo, glyph, linesTex };
}
/* the standard stage every asset gets: root group, ring, pass ring, sparks, glint, halo, confetti, puff */
function stage(K, accent) {
  const k = kit(K, accent); const { T, M } = K;
  const root = K.grp('asset'); const obj = K.grp('object'); root.add(obj);
  const fx = { ring: k.nring(accent, { r0: 0.1, r1: 0.5 }), ok: k.nring(SIG.ok, { r0: 0.12, r1: 0.52, op: 0.8 }), pulse: k.nring(accent, { flat: false, inner: 0.8, r0: 0.05, r1: 0.34 }),
    sparks: K.sparks({ n: 24, seed: 13, c: [accent, 0xffffff, 0xFFD27A], size: 0.04, v: 1.1, spread: 0.9, g: -2.4, life: 0.8 }), star: K.star(0xffffff, 0.2, 0), halo: k.halo(accent, 0.9),
    bits: K.bits({ n: 18, seed: 31, geo: new T.PlaneGeometry(1, 0.6), mat: [M.gloss(accent, { side: T.DoubleSide }), M.gloss(0xF5C542, { side: T.DoubleSide })], size: 0.035, v: 1.1, spread: 0.8, g: -2.2, life: 1.3, spin: 9 }),
    puff: K.puff({ n: 7, seed: 7, c: 0xB9C2CF, size: 0.13, up: 0.25, w: 0.5, life: 1, op: 0.45 }) };
  fx.halo.position.set(0, 0.22, -0.18);
  root.add(fx.ring, fx.ok, fx.pulse, fx.sparks, fx.star, fx.halo, fx.bits, fx.puff);
  // helpers
  const S = Object.assign(k, { root, obj, fx, K, T, accent });
  S.glint = (q, pos) => { fx.star.visible = q > 0.01; if (!fx.star.visible) return; fx.star.position.set(...pos); fx.star.material.opacity = q; fx.star.material.rotation = q * 1.4; fx.star.scale.setScalar(0.12 + 0.12 * q); };
  S.burst = (p, at, pos, dur = 2.8) => { const age = (p - at) * dur; fx.sparks.position.set(...pos); fx.sparks.at(age >= 0 && age < 1 ? age : -1); };
  S.pop = (p, a = 0, b = 0.5, h = 0.1) => { // squash → hop → land → wobble, on the whole object
    if (S.popOff) return; // the asset's own choreography already moves the whole object
    const { E, seg, bump, wob } = K; const crouch = bump(p, a, a + (b - a) * 0.3), air = seg(p, a + (b - a) * 0.3, b), land = bump(p, b, b + 0.12);
    obj.position.y = air > 0 && air < 1 ? 4 * air * (1 - air) * h : 0; K.sq(obj, 1 - 0.08 * crouch - 0.08 * land + (air > 0 && air < 1 ? 0.04 : 0)); obj.rotation.z = wob(p, b, b + 0.4, 2) * 0.06;
  };
  S.reset = () => { obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); obj.scale.set(1, 1, 1); fx.star.visible = false; fx.sparks.at(-1); fx.halo.material.opacity = 0; };
  return S;
}

/* Registers one pack object: the standard stage, the house framing (utility defaults) and a deterministic update.
 * spec: { name, group, cat, accent, dur, emotion, use, fit, yaw, sway, build(S, K, v) -> update(t, p, v) } */
const def = (id, s) => { const X = window.X3G = window.X3G || { defs: {}, order: [] }; X.defs = X.defs || {}; X.order = X.order || []; if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
// The def keeps its accent: an object may differ from its category (the red stop icon), and tints start from it.
const object = (id, o) => def(id, { name: o.name, group: o.group, cat: o.cat, accent: o.accent, dur: o.dur || 2.6, emotion: o.emotion, use: o.use,
  fit: o.fit || [0.42, 0.22, 0.14], yaw: o.yaw == null ? -0.38 : o.yaw, sway: o.sway == null ? 0.2 : o.sway, shadow: o.shadow || 0.9, shadowOp: o.shadowOp || 0.38,
  build(K, v) { const S = stage(K, o.accent); const anim = o.build(S, K, v); return { root: S.root, update(t, p, vv) { S.reset(); anim(t, p, vv); } }; } });
/* Catalog rows for the galleries: appended once, first registration wins (same rule as opendevv-gl-glossy.js). */
const catalog = (rows) => { const have = window.X3G_CATALOG || []; window.X3G_CATALOG = have.concat(rows.filter((r) => !have.some((x) => x[0] === r[0]))); };

window.OPENDEVV_STAGE = { SIG, hex, kit, stage, object, catalog };
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { stage: { name: "Shared stage", file: "opendevv-gl-stage.js", version: '1.0.0', date: '2026-12-17', note: "Stage, kit and ring helpers shared by the packs" } });
