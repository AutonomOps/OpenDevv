/* explainer-gl-rewards.js — glossy objects for the WinCode arcade: 20 rewards (rw-*) for the spin wheel, the reward
 * reveal, the rewards page and the streak, and 10 game objects (gm-*) for Games.dc.html. Same contract as
 * explainer-gl.js: X3G.def(id, { name, group, dur, emotion, fit, build(K) → { root, update(t, p) } }).
 * The rest pose (p = 0) is the still used on the wheel and in lists; hovering (or play) runs the emotion over `dur`. */
(function () {
  if (window.X3G_REWARDS) return;
  const X = window.X3G = window.X3G || { defs: {}, order: [] };
  X.defs = X.defs || {}; X.order = X.order || [];
  const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
  const PI = Math.PI, TAU = PI * 2, FNT = "'Unbounded', 'Arial Black', system-ui, sans-serif";
  const gemGeo = (K, r = 0.2, h = 0.26, n = 8) => K.lathe([0, 0, r, h * 0.58, r, h * 0.64, r * 0.62, h, 0, h], n);
  const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = PI / 2 + (i * PI) / n, x = r * Math.cos(a), y = r * Math.sin(a); if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.closePath(); return s; };
  const txt = (K, s, o = {}) => K.label(s, Object.assign({ w: 256, h: 256, size: 150, weight: 900, font: FNT }, o));
  const face = (K, s, w, h, o = {}, mo = {}) => K.decal(txt(K, s, o), w, h, 'label', mo);
  const age = (p, a, D) => (p > a ? (p - a) * D : -1);
  const confetti = (K, seed, at, n = 36) => { const { T, M, C } = K; return K.bits({ n, seed, geo: new T.PlaneGeometry(1, 0.5), mat: [C.red, C.yellow, 0x5c7ef6, 0x36d6c3].map((c) => M.gloss(c, { side: T.DoubleSide })), v: 1.6, spread: 0.9, g: -2.4, size: 0.034, life: 1.5, spin: 10, at }); };
  const shieldShape = (T, w, h) => { const s = new T.Shape(); s.moveTo(0, h / 2); s.quadraticCurveTo(w * 0.28, h / 2, w / 2, h * 0.4); s.lineTo(w / 2, -h * 0.02); s.quadraticCurveTo(w / 2, -h * 0.34, 0, -h / 2); s.quadraticCurveTo(-w / 2, -h * 0.34, -w / 2, -h * 0.02); s.lineTo(-w / 2, h * 0.4); s.quadraticCurveTo(-w * 0.28, h / 2, 0, h / 2); return s; };
  const arrowShape = (T, w, h) => { const s = new T.Shape(); s.moveTo(0, h / 2); s.lineTo(w / 2, 0); s.lineTo(w * 0.18, 0); s.lineTo(w * 0.18, -h / 2); s.lineTo(-w * 0.18, -h / 2); s.lineTo(-w * 0.18, 0); s.lineTo(-w / 2, 0); s.closePath(); return s; };

  // ═════════════════════════════════════ rewards ═════════════════════════════════════
  def('rw-gem', { name: 'WinGem', group: 'reward', dur: 2.4, emotion: 'leaps, spins, sparkles', env: 2, fit: [0.34, 0.19, 0.14], yaw: 0, sway: 0.5, build(K) {
    const { M, E } = K, D = 2.4;
    const body = K.grp('gem-body', [K.mesh(gemGeo(K, 0.17, 0.25), M.gloss(0x5575f7, { flatShading: true, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, emissive: new K.T.Color(0x1d3695), emissiveIntensity: 0.45, envMapIntensity: 2.6 }), 'gem'), K.mesh(gemGeo(K, 0.1715, 0.2515), M.gloss(0x8ca5ff, { transparent: true, opacity: 0.22, roughness: 0.04, flatShading: true, depthWrite: false }), 'facets')], [0, 0.03, 0]);
    const halo = K.glow(0x7b98ff, 0.8, 0.32); halo.position.y = 0.16;
    const sp = K.sparks({ n: 40, seed: 5, c: [0xffffff, 0xc2cfff, 0x8ca4ff], size: 0.032, v: 1.2, spread: 1.8, g: -0.5, life: 1, at: [0, 0.18, 0] });
    const gl = [[0.09, 0.27], [-0.1, 0.15], [0.06, 0.09]].map(([x, y]) => { const s = K.star(0xffffff, 0.13, 0); s.position.set(x, y, 0.13); return s; });
    return { root: K.grp('rw-gem', [body, halo, sp, ...gl]), update(t, p) {
      const air = K.seg(p, 0.08, 0.6), land = K.bump(p, 0.6, 0.72);
      body.position.y = 0.03 + 0.17 * Math.sin(PI * air) + 0.012 * Math.sin(t * 2.4) * p;
      body.rotation.y = TAU * 2 * E.io(air) + t * 0.5 * p;
      K.sq(body, 1 - 0.12 * K.bump(p, 0, 0.08) - 0.1 * land);
      halo.material.opacity = 0.32 + 0.45 * K.bump(p, 0.3, 0.9) + 0.08 * Math.sin(t * 3) * p;
      sp.at(age(p, 0.45, D));
      gl.forEach((s, i) => { s.material.opacity = Math.max(0, Math.sin(t * 3 + i * 2.1)) * 0.9 * p; s.material.rotation = t + i; });
    } };
  } });

  def('rw-gems', { name: 'Gem pouch', group: 'reward', dur: 2.8, emotion: 'gems hop out of the pouch', env: 1.8, fit: [0.46, 0.2, 0.2], yaw: -0.25, build(K) {
    const { T, M, E } = K, D = 2.8;
    const vel = M.gloss(0x2140b6, { roughness: 0.5, clearcoat: 0.35, sheen: 1, sheenColor: new T.Color(0xa1b5ff), sheenRoughness: 0.35, side: T.DoubleSide });
    const pouch = K.mesh(K.lathe([0, 0, 0.12, 0.015, 0.17, 0.09, 0.165, 0.18, 0.1, 0.25, 0.065, 0.28, 0.09, 0.32, 0.115, 0.35], 48, 40), vel, 'pouch');
    const goldM = M.metal(0xe8b65a, 0.22);
    const cord = K.mesh(new T.TorusGeometry(0.07, 0.012, 12, 40), goldM, 'drawstring', [0, 0.275, 0], [PI / 2, 0, 0]);
    const tassels = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.02, 16, 12), goldM, 'tassel', [s * 0.06, 0.22, 0.085]));
    const gm = M.gloss(0x5575f7, { flatShading: true, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, emissive: new K.T.Color(0x1d3695), emissiveIntensity: 0.45, envMapIntensity: 2.6 }), gg = gemGeo(K, 0.07, 0.1);
    const spots = [[-0.21, 0, 0.12, 0.4], [0.2, 0, 0.13, -0.6], [-0.03, 0, 0.25, 0.1], [0.11, 0, 0.27, 0.9], [0.02, 0.3, 0.02, -0.3]];
    const gems = spots.map((s) => { const m = K.mesh(gg, gm, 'gem', [s[0], s[1], s[2]], [s[1] ? 0.5 : 0, s[3], 0]); m.userData.s = s; return m; });
    const sp = K.sparks({ n: 30, seed: 12, c: [0xffffff, 0xc2cfff], size: 0.028, v: 1, spread: 1.6, g: -0.6, life: 0.9, at: [0, 0.32, 0] });
    const pouchG = K.grp('pouch-g', [pouch, cord, ...tassels]);
    return { root: K.grp('rw-gems', [pouchG, ...gems, sp]), update(t, p) {
      K.sq(pouchG, 1 - 0.08 * K.bump(p, 0, 0.12) + 0.05 * K.wob(p, 0.12, 0.5, 2));
      gems.forEach((g, i) => { const s = g.userData.s, k = K.seg(p, 0.1 + i * 0.1, 0.42 + i * 0.1), h = Math.sin(PI * k);
        g.position.set(s[0], s[1] + 0.22 * h, s[2]); g.rotation.y = s[3] + TAU * E.io(k) + 0.4 * Math.sin(t * 1.3 + i) * p; });
      sp.at(age(p, 0.15, D));
    } };
  } });

  def('rw-ai', { name: 'AI calls', group: 'reward', dur: 2.6, emotion: 'powers up, three calls orbit', env: 1.6, fit: [0.42, 0.13, 0.44], yaw: -0.5, sway: 0.18, build(K) {
    const { T, M, E } = K, D = 2.6;
    const chip = K.grp('ai-chip', [K.mesh(K.box(0.34, 0.05, 0.34, 0.03), M.gloss(0x17204a, { roughness: 0.2 }), 'chip', [0, 0.06, 0]), K.mesh(K.box(0.24, 0.02, 0.24, 0.02), M.gloss(0x24307a, { roughness: 0.12 }), 'die', [0, 0.094, 0])]);
    const pinM = M.metal(0xe8b65a, 0.2), pg1 = K.box(0.02, 0.012, 0.045, 0.004), pg2 = K.box(0.045, 0.012, 0.02, 0.004);
    for (let s = 0; s < 4; s++) for (let i = 0; i < 6; i++) { const o = -0.125 + i * 0.05; chip.add(K.mesh(s < 2 ? pg1 : pg2, pinM, 'pin', s === 0 ? [o, 0.05, 0.187] : s === 1 ? [o, 0.05, -0.187] : s === 2 ? [0.187, 0.05, o] : [-0.187, 0.05, o])); }
    const lt = txt(K, 'AI', { color: '#7CF7FF', size: 128 });
    const lbl = K.mesh(new T.PlaneGeometry(0.2, 0.2), new T.MeshStandardMaterial({ map: lt, transparent: true, emissive: 0x5ef2ff, emissiveMap: lt, emissiveIntensity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 'ai-label', [0, 0.1052, 0], [-PI / 2, 0, 0]);
    chip.add(lbl);
    const orbM = M.emit(0x5ef2ff, 2.4, 0x0b3a40), orbG = new T.SphereGeometry(0.03, 20, 14);
    const orbs = [0, 1, 2].map(() => K.mesh(orbG, orbM, 'call'));
    const track = K.mesh(new T.TorusGeometry(0.27, 0.0035, 8, 96), M.add(0x5ef2ff, 0.35), 'orbit', [0, 0.16, 0], [PI / 2, 0, 0]);
    const glow = K.glow(0x5ef2ff, 0.9, 0.22); glow.position.y = 0.16;
    const sp = K.sparks({ n: 30, seed: 9, c: [0xffffff, 0x7cf7ff], size: 0.028, v: 1, spread: 1.4, g: -0.4, life: 0.8, at: [0, 0.12, 0] });
    return { root: K.grp('rw-ai', [chip, ...orbs, track, glow, sp]), update(t, p) {
      const up = E.out(K.seg(p, 0, 0.3)), spd = 1 + 3 * K.bump(p, 0.1, 0.8);
      chip.position.y = 0.04 * up + 0.01 * Math.sin(t * 2) * p;
      orbs.forEach((o, i) => { const a = t * 1.6 * spd + i * TAU / 3 + 0.6; o.position.set(Math.cos(a) * 0.27, 0.16 + 0.03 * Math.sin(a * 2), Math.sin(a) * 0.27); o.scale.setScalar(0.8 + 0.25 * K.bump(p, 0.3 + i * 0.1, 0.5 + i * 0.1)); });
      lbl.material.emissiveIntensity = 0.7 + 1.6 * K.bump(p, 0.2, 0.7) + 0.2 * p;
      glow.material.opacity = 0.22 + 0.5 * K.bump(p, 0.2, 0.8);
      sp.at(age(p, 0.25, D));
    } };
  } });

  def('rw-calendar', { name: '3 months free', group: 'reward', dur: 3, emotion: 'three pages flip to FREE', env: 1.3, fit: [0.42, 0.21, 0.12], yaw: -0.35, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 3, W = 0.34, H = 0.36;
    const ink = M.gloss(0x1d1a17, { roughness: 0.3 }), paper = new T.MeshStandardMaterial({ color: 0xf4ecdf, roughness: 0.55 });
    const pageTex = (s, c) => K.canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#F4ECDF'; g.fillRect(0, 0, w, h); g.fillStyle = c; g.font = `900 ${s.length > 2 ? 78 : 118}px ${FNT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, h / 2 + 4); g.fillStyle = 'rgba(29,26,23,0.18)'; for (let i = 0; i < 4; i++) g.fillRect(44 + i * 46, 212, 30, 8); });
    const mk = (s, c, z) => { const pv = K.grp('page-pivot', [], [0, H - 0.055, z]); pv.add(K.mesh(new T.BoxGeometry(W - 0.03, H - 0.08, 0.004), [paper, paper, paper, paper, new T.MeshStandardMaterial({ map: pageTex(s, c), roughness: 0.5 }), paper], 'page', [0, -(H - 0.08) / 2, 0])); return pv; };
    const pages = [mk('+3', '#D93A2B', 0.024), mk('+2', '#D93A2B', 0.018), mk('+1', '#D93A2B', 0.012), mk('FREE', '#22A06B', 0.006)];
    const cal = K.grp('calendar', [K.mesh(K.box(W, H, 0.03, 0.02), ink, 'back', [0, H / 2, -0.01]), K.mesh(K.box(W + 0.012, 0.075, 0.05, 0.02), M.gloss(0xd93a2b, { roughness: 0.2 }), 'header', [0, H - 0.012, 0.01]),
      ...[-0.1, 0, 0.1].map((x) => K.mesh(new T.TorusGeometry(0.022, 0.007, 10, 24), M.metal(0xe6e9ee, 0.15), 'ring', [x, H + 0.03, 0.012], [0, PI / 2, 0])), ...pages]);
    cal.rotation.x = -0.1;
    const conf = confetti(K, 31, [0, H, 0.05]);
    return { root: K.grp('rw-calendar', [cal, conf]), update(t, p) {
      pages.slice(0, 3).forEach((pv, i) => { pv.rotation.x = PI * 0.93 * E.io(K.seg(p, 0.1 + i * 0.18, 0.3 + i * 0.18)); });
      K.sq(cal, 1 + 0.05 * K.bump(p, 0.66, 0.8));
      cal.position.y = 0.03 * K.bump(p, 0.64, 0.82);
      conf.at(age(p, 0.68, D));
    } };
  } });

  def('rw-freeze', { name: 'Streak freeze', group: 'reward', dur: 2.6, emotion: 'frost bursts, the flame stays safe', env: 1.8, fit: [0.36, 0.17, 0.16], yaw: -0.45, build(K) {
    const { T, M } = K, D = 2.6;
    const ice = K.mesh(K.box(0.28, 0.28, 0.28, 0.06), M.gloss(0xbfeaff, { transparent: true, opacity: 0.42, roughness: 0.06, depthWrite: false, envMapIntensity: 2.4 }), 'ice', [0, 0.15, 0]);
    const frost = K.mesh(K.box(0.286, 0.286, 0.286, 0.063), M.gloss(0xffffff, { transparent: true, opacity: 0.16, roughness: 0.7, depthWrite: false }), 'frost', [0, 0.15, 0]);
    const edges = K.mesh(new T.BoxGeometry(0.2, 0.2, 0.2), M.add(0xdff6ff, 0.08), 'inner-light', [0, 0.15, 0]);
    const fl = K.flame({ glow: 0xff9a3c }); fl.position.set(0, 0.075, 0); fl.renderOrder = 3; ice.renderOrder = 1; frost.renderOrder = 2;
    const ring = K.ring(0xcff0ff, { r0: 0.12, r1: 0.62, op: 0.8, at: [0, 0.01, 0] });
    const flakes = K.bits({ n: 30, seed: 4, geo: new T.OctahedronGeometry(1, 0), mat: [M.gloss(0xffffff), M.gloss(0xcfefff)], v: 1.2, spread: 1.4, g: -1.2, size: 0.022, life: 1.2, spin: 6, at: [0, 0.22, 0] });
    const mist = K.puff({ n: 6, c: 0xdff4ff, at: [0, 0.02, 0], w: 0.7, up: 0.08, size: 0.22, op: 0.3, life: 1.6 });
    const cube = K.grp('cube', [ice, frost, edges, fl]);
    return { root: K.grp('rw-freeze', [cube, ring, flakes, mist]), update(t, p) {
      cube.rotation.z = 0.12 * K.wob(p, 0.05, 0.55, 3); K.sq(cube, 1 - 0.08 * K.bump(p, 0, 0.1));
      fl.set(1, t, 0.85, 0.6 * K.bump(p, 0.05, 0.4));
      frost.material.opacity = 0.16 + 0.22 * K.bump(p, 0.08, 0.6);
      ring.at(K.seg(p, 0.08, 0.55)); flakes.at(age(p, 0.08, D)); mist.at(age(p, 0.05, D));
    } };
  } });

  def('rw-upgrade', { name: 'Plan upgrade', group: 'reward', dur: 2.6, emotion: 'PRO turns into AI', env: 1.5, fit: [0.4, 0.27, 0.1], yaw: 0, sway: 0.22, build(K) {
    const { T, M, E } = K, D = 2.6, sh = shieldShape(T, 0.3, 0.36), g = K.ext(sh, 0.03, 0.012, 4, 24);
    const front = K.mesh(g, M.gloss(0x5c7ef6, { roughness: 0.18 }), 'badge-ai', [0, 0, 0.016]);
    const back = K.mesh(g, M.metal(0xc4cbd4, 0.22), 'badge-pro', [0, 0, -0.016]);
    const rim = K.mesh(K.ext(shieldShape(T, 0.33, 0.39), 0.02, 0.008, 3, 24), M.metal(0xf2c14e, 0.2), 'rim');
    const fa = face(K, 'AI', 0.2, 0.2, { color: '#FFFFFF', size: 120 }); fa.position.set(0, -0.01, 0.034);
    const ba = face(K, 'PRO', 0.22, 0.22, { color: '#1d1a17', size: 92 }); ba.position.set(0, -0.01, -0.034); ba.rotation.y = PI;
    const badge = K.grp('badge', [rim, front, back, fa, ba], [0, 0.2, 0]);
    const arrow = K.mesh(K.ext(arrowShape(T, 0.16, 0.14), 0.04, 0.012), M.metal(0xf2c14e, 0.16), 'arrow', [0, 0.45, 0]);
    const streaks = [-0.06, 0, 0.06].map((x) => K.mesh(new T.CylinderGeometry(0.006, 0.006, 0.12, 8), M.add(0xffe08a, 0), 'streak', [x, 0.3, 0.02]));
    const sp = K.sparks({ n: 34, seed: 21, c: [0xffffff, 0xb8c6ff, 0xffe08a], size: 0.03, v: 1.1, spread: 1.6, g: -0.5, life: 0.9, at: [0, 0.22, 0] });
    return { root: K.grp('rw-upgrade', [badge, arrow, ...streaks, sp]), update(t, p) {
      badge.rotation.y = TAU * E.io(K.seg(p, 0.08, 0.62)); badge.position.y = 0.2 + 0.05 * K.bump(p, 0.08, 0.62) + 0.008 * Math.sin(t * 2) * p;
      arrow.position.y = 0.45 + 0.08 * E.out(K.seg(p, 0.55, 0.75)) - 0.08 * E.in2(K.seg(p, 0.75, 0.95)) + 0.015 * Math.sin(t * 3) * p;
      streaks.forEach((s, i) => { const k = K.seg(p, 0.55 + i * 0.04, 0.85 + i * 0.04); s.material.opacity = 0.8 * Math.sin(PI * k); s.position.y = 0.28 - 0.12 * k; });
      sp.at(age(p, 0.6, D));
    } };
  } });

  def('rw-crown', { name: 'Max crown', group: 'reward', dur: 3, emotion: 'rises in a halo of light', env: 2, fit: [0.42, 0.2, 0.2], yaw: 0, sway: 0.3, build(K) {
    const { T, M, E } = K, D = 3, gold = M.metal(0xf2c14e, 0.16), R = 0.2;
    const band = K.mesh(new T.CylinderGeometry(R, R * 0.96, 0.1, 64, 1, true), Object.assign(gold.clone(), { side: T.DoubleSide }), 'band', [0, 0.06, 0]);
    const rims = [0.012, 0.11].map((y) => K.mesh(new T.TorusGeometry(R + 0.003, 0.012, 12, 72), gold, 'rim', [0, y, 0], [PI / 2, 0, 0]));
    const cap = K.mesh(new T.SphereGeometry(R * 0.93, 40, 16, 0, TAU, 0, PI / 2), M.gloss(0x284dd9, { roughness: 0.4, sheen: 1, sheenColor: new T.Color(0xa1b5ff) }), 'velvet', [0, 0.05, 0], null, [1, 0.75, 1]);
    const spikes = [], pearls = [];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + PI / 2; const x = Math.cos(a) * R, z = Math.sin(a) * R;
      spikes.push(K.mesh(new T.ConeGeometry(0.055, 0.15, 28), gold, 'point', [x * 0.98, 0.18, z * 0.98], [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]));
      pearls.push(K.mesh(new T.SphereGeometry(0.025, 20, 14), M.gloss(0xfdf6ea, { roughness: 0.15, sheen: 0.6 }), 'pearl', [x * 1.02, 0.265, z * 1.02])); }
    const gem = K.mesh(gemGeo(K, 0.045, 0.06), M.gloss(0x5575f7, { flatShading: true, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, emissive: new K.T.Color(0x1d3695), emissiveIntensity: 0.45, envMapIntensity: 2.6 }), 'front-gem', [0, 0.062, R + 0.012], [PI / 2, 0, 0]);
    const cabs = [[0.75, 0xd93a2b], [-0.75, 0x1f4fa3], [2.2, 0x22a06b], [-2.2, 0xd93a2b]].map(([a, c]) => K.mesh(new T.SphereGeometry(0.02, 18, 12), M.gloss(c, { roughness: 0.05 }), 'cabochon', [Math.sin(a) * (R + 0.006), 0.062, Math.cos(a) * (R + 0.006)], null, [1, 1, 0.6]));
    const crown = K.grp('crown', [band, ...rims, cap, ...spikes, ...pearls, gem, ...cabs]);
    const halo = K.glow(0xffd27a, 1.3, 0.25); halo.position.set(0, 0.2, -0.12);
    const rays = [0, 1, 2, 3, 4, 5].map((i) => { const s = K.star(0xfff1c0, 0.16, 0); s.position.set(Math.cos(i * 1.05) * 0.3, 0.22 + Math.sin(i * 1.05) * 0.22, -0.05); return s; });
    const sp = K.sparks({ n: 40, seed: 2, c: [0xffffff, 0xffe08a], size: 0.03, v: 1.2, spread: 1.8, g: -0.5, life: 1, at: [0, 0.2, 0] });
    return { root: K.grp('rw-crown', [crown, halo, ...rays, sp]), update(t, p) {
      const rise = E.out(K.seg(p, 0.05, 0.45)), drop = E.bounce(K.seg(p, 0.6, 0.85));
      crown.position.y = 0.12 * rise * (1 - drop) + 0.01 * Math.sin(t * 2) * p;
      crown.rotation.y = TAU * E.io(K.seg(p, 0.05, 0.62));
      halo.material.opacity = 0.25 + 0.6 * K.bump(p, 0.1, 0.9); halo.scale.setScalar(1.3 + 0.4 * K.bump(p, 0.1, 0.9));
      rays.forEach((s, i) => { s.material.opacity = K.bump(p, 0.2 + i * 0.07, 0.5 + i * 0.07); s.material.rotation = t * 0.8 + i; });
      sp.at(age(p, 0.5, D));
    } };
  } });

  def('rw-x2', { name: '2× points', group: 'reward', dur: 2.4, emotion: 'flips three times', env: 1.8, fit: [0.3, 0.2, 0.08], yaw: -0.3, sway: 0.35, build(K) {
    const { T, M, E } = K, D = 2.4, gold = M.metal(0xf6c445, 0.18);
    const disc = K.mesh(new T.CylinderGeometry(0.17, 0.17, 0.045, 72), gold, 'coin', null, [PI / 2, 0, 0]);
    const rimF = K.mesh(new T.TorusGeometry(0.163, 0.012, 12, 72), M.metal(0xffd96a, 0.12), 'rim', [0, 0, 0.022]);
    const rimB = K.mesh(new T.TorusGeometry(0.163, 0.012, 12, 72), M.metal(0xffd96a, 0.12), 'rim', [0, 0, -0.022]);
    const eng = [0.0232, -0.0232].map((z) => K.mesh(new T.TorusGeometry(0.128, 0.004, 8, 72), M.metal(0xd99a00, 0.3), 'engraving', [0, 0, z]));
    const ff = face(K, '2×', 0.22, 0.22, { color: '#8A5A00', size: 118 }); ff.position.z = 0.0236;
    const fb = face(K, '2×', 0.22, 0.22, { color: '#8A5A00', size: 118 }); fb.position.z = -0.0236; fb.rotation.y = PI;
    const coin = K.grp('coin', [disc, rimF, rimB, ...eng, ff, fb], [0, 0.19, 0]);
    const shine = K.sweep(0xffffff, 0.3), sp = K.sparks({ n: 30, seed: 6, c: [0xffffff, 0xffe08a], size: 0.03, v: 1, spread: 1.6, g: -0.8, life: 0.9, at: [0, 0.19, 0] });
    return { root: K.grp('rw-x2', [coin, shine, sp]), update(t, p) {
      const air = K.seg(p, 0.06, 0.66);
      coin.position.y = 0.19 + 0.2 * Math.sin(PI * air) + 0.008 * Math.sin(t * 2.2) * p;
      coin.rotation.x = TAU * 3 * E.io(air);
      K.sq(coin, 1 - 0.1 * K.bump(p, 0.66, 0.76));
      shine.at(K.seg(p, 0.74, 0.98), [-0.14, 0.3, 0.05], [0.14, 0.1, 0.05]);
      sp.at(age(p, 0.66, D));
    } };
  } });

  def('rw-book', { name: 'Topic pack', group: 'reward', dur: 3, emotion: 'opens, a DP table lights up', env: 1.4, fit: [0.42, 0.18, 0.5], yaw: -0.15, sway: 0.16, build(K) {
    const { T, M, E } = K, W = 0.2, L = 0.28, cover = M.gloss(0x2f56d6, { roughness: 0.22 }), pg = new T.MeshStandardMaterial({ color: 0xf6efe1, roughness: 0.6 });
    const left = K.grp('left', [K.mesh(K.box(W, 0.016, L, 0.008), cover, 'cover-left', [-W / 2, 0, 0]), K.mesh(K.box(W - 0.014, 0.03, L - 0.02, 0.004), pg, 'pages-left', [-W / 2 + 0.004, 0.022, 0])]);
    const rightPivot = K.grp('right-pivot', [K.mesh(K.box(W, 0.016, L, 0.008), cover, 'cover-right', [W / 2, 0, 0]), K.mesh(K.box(W - 0.014, 0.03, L - 0.02, 0.004), pg, 'pages-right', [W / 2 - 0.004, 0.022, 0])]);
    const spine = K.mesh(new T.CylinderGeometry(0.02, 0.02, L, 24, 1, false, PI, PI), cover, 'spine', [0, 0.008, 0], [PI / 2, 0, 0]);
    const book = K.grp('book', [left, rightPivot, spine], [0, 0.02, 0]);
    const cellG = K.box(0.05, 0.014, 0.05, 0.006), cells = [];
    const glass = M.gloss(0x9fd8ff, { transparent: true, opacity: 0.4, roughness: 0.1, depthWrite: false }), lit = M.emit(0xffc83d, 1.6, 0x6a4a00);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const m = K.mesh(cellG, (r + c) % 3 === 0 ? lit : glass, 'dp-cell', [(c - 1.5) * 0.058, 0.2, (r - 1.5) * 0.058]); m.userData.k = r + c; cells.push(m); }
    const grid = K.grp('dp-table', cells, [0, 0.03, 0]);
    const glow = K.glow(0x7fb6ff, 0.8, 0.3); glow.position.y = 0.22;
    return { root: K.grp('rw-book', [book, grid, glow]), update(t, p) {
      rightPivot.rotation.z = -0.1 * K.wob(p, 0, 0.3, 2);
      const rise = E.out(K.seg(p, 0.1, 0.5));
      grid.position.y = 0.03 + 0.08 * rise + 0.01 * Math.sin(t * 1.8) * p; grid.rotation.y = 0.5 * E.io(K.seg(p, 0.1, 0.7)) + 0.15 * Math.sin(t * 0.8) * p;
      cells.forEach((m) => { const k = K.bump(p, 0.3 + m.userData.k * 0.06, 0.5 + m.userData.k * 0.06); m.position.y = 0.2 + 0.04 * k; m.scale.setScalar(1 + 0.25 * k); });
      glow.material.opacity = 0.3 + 0.4 * K.bump(p, 0.3, 0.95);
    } };
  } });

  def('rw-cert', { name: 'Certificate exam', group: 'reward', dur: 2.8, emotion: 'unrolls, the seal stamps', env: 1.3, fit: [0.4, 0.22, 0.1], yaw: -0.2, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 2.8, Wd = 0.36;
    const roll = M.gloss(0xf4ecdf, { roughness: 0.45, clearcoat: 0.3 });
    const top = K.mesh(new T.CylinderGeometry(0.035, 0.035, Wd, 40), roll, 'roll-top', [0, 0.4, 0], [0, 0, PI / 2]);
    const capsG = new T.CylinderGeometry(0.04, 0.04, 0.02, 32), capM = M.metal(0xc99a4a, 0.22);
    const caps = [-1, 1].map((s) => K.mesh(capsG, capM, 'roll-end', [s * (Wd / 2 + 0.01), 0.4, 0], [0, 0, PI / 2]));
    const sheetTex = K.canvasTex(256, 320, (g, w, h) => { g.fillStyle = '#FBF5E8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#C99A4A'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 2; g.strokeRect(26, 26, w - 52, h - 52); g.fillStyle = '#1d1a17'; g.font = `800 22px ${FNT}`; g.textAlign = 'center'; g.fillText('CERTIFICATE', w / 2, 78); g.fillStyle = 'rgba(29,26,23,0.28)'; for (let i = 0; i < 4; i++) g.fillRect(56, 120 + i * 26, w - 112 - i * 18, 7); });
    const sheet = K.mesh(new T.PlaneGeometry(Wd - 0.02, 0.32), new T.MeshStandardMaterial({ map: sheetTex, roughness: 0.55, side: T.DoubleSide }), 'sheet');
    const sheetPivot = K.grp('sheet-pivot', [sheet], [0, 0.4, 0.002]);
    const bottom = K.mesh(new T.CylinderGeometry(0.03, 0.03, Wd, 40), roll, 'roll-bottom', [0, 0, 0], [0, 0, PI / 2]);
    const ribbon = K.mesh(new T.BoxGeometry(0.05, 0.3, 0.004), M.gloss(0xd93a2b, { roughness: 0.3 }), 'ribbon', [0.09, 0.25, 0.012], [0, 0, 0.18]);
    const seal = K.grp('seal', [K.mesh(new T.CylinderGeometry(0.05, 0.05, 0.016, 40), M.gloss(0xb8231a, { roughness: 0.25 }), 'wax', null, [PI / 2, 0, 0]), K.mesh(K.ext(starShape(T, 0.032, 0.015), 0.01, 0.003), M.metal(0xf2c14e, 0.2), 'seal-star', [0, 0, 0.01])], [0.1, 0.13, 0.02]);
    const sp = K.sparks({ n: 26, seed: 15, c: [0xffffff, 0xffe08a], size: 0.028, v: 0.9, spread: 1.6, g: -0.6, life: 0.8, at: [0.1, 0.13, 0.03] });
    const scroll = K.grp('scroll', [top, ...caps, sheetPivot, ribbon, seal, bottom]);
    return { root: K.grp('rw-cert', [scroll, sp]), update(t, p) {
      const open = 0.55 + 0.45 * E.out(K.seg(p, 0.05, 0.5));
      sheet.scale.y = open; sheet.position.y = -0.16 * open; bottom.position.y = 0.4 - 0.32 * open - 0.02;
      ribbon.scale.y = open; ribbon.position.y = 0.4 - 0.16 * open;
      const st = K.seg(p, 0.5, 0.7); seal.position.set(0.1, 0.4 - 0.32 * open + 0.06, 0.02 + 0.15 * (1 - E.in(st)) * (st > 0 ? 1 : 0));
      seal.scale.setScalar(st > 0 ? 1 + 0.6 * (1 - E.back(st)) : 1);
      scroll.rotation.z = 0.03 * Math.sin(t * 1.5) * p;
      sp.at(age(p, 0.7, D));
    } };
  } });

  def('rw-mystery', { name: 'Mystery box', group: 'reward', dur: 3, emotion: 'shakes, then the lid pops', env: 1.5, fit: [0.42, 0.22, 0.14], yaw: -0.45, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 3, S = 0.28, Hb = 0.22, LH = 0.06;
    const paper = M.gloss(0x3a60ed, { roughness: 0.22 }), rib = M.metal(0xf2c14e, 0.2);
    const box = K.grp('box', [K.mesh(K.box(S, Hb, S, 0.012), paper, 'box', [0, Hb / 2, 0]), K.mesh(K.box(0.05, Hb + 0.002, S + 0.004, 0.003), rib, 'ribbon', [0, Hb / 2, 0]), K.mesh(K.box(S + 0.004, Hb + 0.002, 0.05, 0.003), rib, 'ribbon', [0, Hb / 2, 0]), K.mesh(K.box(S - 0.02, 0.004, S - 0.02, 0.002), M.emit(0xffd27a, 1.4, 0x3a2a00), 'inside', [0, Hb + 0.001, 0])]);
    const loop = new T.TorusGeometry(0.052, 0.015, 14, 40);
    const lid = K.grp('lid', [K.mesh(K.box(S + 0.024, LH, S + 0.024, 0.014), paper, 'lid', [0, LH / 2, 0]), K.mesh(K.box(0.052, LH + 0.004, S + 0.028, 0.004), rib, 'lid-ribbon', [0, LH / 2, 0]), K.mesh(K.box(S + 0.028, LH + 0.004, 0.052, 0.004), rib, 'lid-ribbon', [0, LH / 2, 0]),
      K.mesh(loop, rib, 'bow', [-0.048, LH + 0.035, 0], [0, 0, 0.5], [1, 0.62, 0.5]), K.mesh(loop, rib, 'bow', [0.048, LH + 0.035, 0], [0, 0, -0.5], [1, 0.62, 0.5]), K.mesh(new T.SphereGeometry(0.023, 20, 14), rib, 'knot', [0, LH + 0.02, 0])], [0, Hb - 0.01, 0]);
    const q = K.sprite(txt(K, '?', { color: '#FFD45A', size: 210 }), 0xffffff, 0, false); q.scale.setScalar(0.22); q.position.set(0, 0.42, 0);
    const beam = K.glow(0xffd27a, 0.9, 0); beam.position.set(0, Hb + 0.1, 0);
    const lamp = K.light(0xffd27a, 0, 1.5, [0, Hb + 0.12, 0.05]);
    const sp = K.sparks({ n: 40, seed: 8, c: [0xffffff, 0xffe08a, 0xb4c3ff], size: 0.03, v: 1.3, spread: 1.2, g: -0.7, life: 1, at: [0, Hb + 0.03, 0] });
    const all = K.grp('gift', [box, lid]);
    return { root: K.grp('rw-mystery', [all, q, beam, lamp, sp]), update(t, p) {
      const shake = K.seg(p, 0, 0.36); all.rotation.z = 0.12 * Math.sin(shake * PI * 9) * (1 - shake) * (shake > 0 ? 1 : 0); all.position.x = 0.012 * Math.sin(shake * PI * 13) * (shake > 0 && shake < 1 ? 1 : 0);
      const pop = E.out(K.seg(p, 0.38, 0.62));
      lid.position.set(0.12 * pop, Hb - 0.01 + 0.2 * Math.sin(PI * Math.min(1, pop * 1.1)) + 0.0 * pop, -0.04 * pop); lid.rotation.set(-0.5 * pop, 0, -0.9 * pop);
      beam.material.opacity = 0.9 * K.bump(p, 0.4, 1.3); lamp.intensity = 3 * K.bump(p, 0.4, 1.3);
      const qk = E.back(K.seg(p, 0.45, 0.7)); q.material.opacity = Math.min(1, 0.85 + qk) * (p > 0 ? 1 : 1); q.position.y = 0.36 + 0.14 * qk + 0.015 * Math.sin(t * 2.5) * p; q.scale.setScalar(0.2 + 0.08 * qk); q.material.rotation = 0.15 * Math.sin(t * 2) * p;
      sp.at(age(p, 0.42, D));
    } };
  } });

  def('rw-moon', { name: 'Spin again tomorrow', group: 'reward', dur: 3, emotion: 'rocks to sleep', env: 1.2, fit: [0.36, 0.26, 0.08], yaw: 0.1, sway: 0.2, build(K) {
    const { T, M, E } = K, R = 0.2, cx = 0.09, cy = 0.06, r = 0.17;
    const d = Math.hypot(cx, cy), a = (R * R - r * r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, R * R - a * a)), px = (a * cx) / d, py = (a * cy) / d;
    const i1 = [px + (h * cy) / d, py - (h * cx) / d], i2 = [px - (h * cy) / d, py + (h * cx) / d];
    const n = (v) => ((v % TAU) + TAU) % TAU, on = (a0, a1, x) => n(x - a0) <= n(a1 - a0);
    const A1 = Math.atan2(i1[1], i1[0]), A2 = Math.atan2(i2[1], i2[0]), B1 = Math.atan2(i1[1] - cy, i1[0] - cx), B2 = Math.atan2(i2[1] - cy, i2[0] - cx), far = Math.atan2(-cy, -cx);
    const s = new T.Shape(); s.moveTo(i2[0], i2[1]); s.absarc(0, 0, R, A2, A1, !on(A2, A1, far)); s.absarc(cx, cy, r, B1, B2, !on(B1, B2, far));
    const moon = K.mesh(K.ext(s, 0.08, 0.03, 5, 48), M.gloss(0xf6d27a, { roughness: 0.2, emissive: new T.Color(0x5a3c00), emissiveIntensity: 0.15 }), 'moon');
    const lid = (x, y) => K.mesh(K.tube([[x - 0.022, y, 0.042], [x, y - 0.012, 0.046], [x + 0.022, y, 0.042]], 0.005, 16, 8), M.gloss(0x3a2a10), 'eye', null);
    const smile = K.mesh(K.tube([[-0.16, -0.06, 0.04], [-0.135, -0.085, 0.045], [-0.1, -0.09, 0.044]], 0.005, 16, 8), M.gloss(0x3a2a10), 'smile');
    const cheek = K.mesh(new T.SphereGeometry(0.018, 16, 12), M.gloss(0xf08aa6, { roughness: 0.5 }), 'cheek', [-0.12, -0.045, 0.04], null, [1, 0.6, 0.3]);
    const moonG = K.grp('moon-g', [moon, lid(-0.13, 0.0), smile, cheek], [0, 0.28, 0]);
    const starM = M.gloss(0xffe08a, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.5 });
    const stars = [[0.16, 0.42, 0.034], [0.21, 0.24, 0.024]].map(([x, y, sz]) => K.mesh(K.ext(starShape(T, sz, sz * 0.45), 0.012, 0.005), starM, 'star', [x, y, 0]));
    const zs = [0, 1, 2].map((i) => { const z = K.sprite(txt(K, 'z', { color: '#C9D0F5', size: 170 }), 0xffffff, 0, false); z.scale.setScalar(0.07 + i * 0.02); return z; });
    return { root: K.grp('rw-moon', [moonG, ...stars, ...zs]), update(t, p) {
      moonG.rotation.z = 0.16 * Math.sin(t * 1.6) * Math.min(1, p * 3); moonG.position.y = 0.28 + 0.012 * Math.sin(t * 1.2) * p;
      stars.forEach((st, i) => { st.scale.setScalar(1 + 0.3 * Math.max(0, Math.sin(t * 3 + i * 2)) * p); st.rotation.z = t * 0.6 * (i ? -1 : 1) * p; });
      zs.forEach((z, i) => { const k = ((t * 0.45 + i / 3) % 1) * (p > 0.05 ? 1 : 0); z.position.set(-0.05 + 0.1 * k, 0.4 + 0.18 * k, 0.05); z.material.opacity = Math.sin(PI * k) * Math.min(1, p * 2); });
    } };
  } });

  def('rw-tag', { name: '20% off', group: 'reward', dur: 2.6, emotion: 'swings and flips', env: 1.4, fit: [0.36, 0.2, 0.06], yaw: -0.2, sway: 0.2, build(K) {
    const { T, M, E } = K;
    const s = new T.Shape(); s.moveTo(-0.2, 0); s.lineTo(-0.12, 0.1); s.lineTo(0.17, 0.1); s.quadraticCurveTo(0.2, 0.1, 0.2, 0.07); s.lineTo(0.2, -0.07); s.quadraticCurveTo(0.2, -0.1, 0.17, -0.1); s.lineTo(-0.12, -0.1); s.closePath();
    s.holes.push(K.circlePath(0.022, -0.125, 0, true));
    const tag = K.mesh(K.ext(s, 0.03, 0.01, 3, 24), M.gloss(0xff5c8a, { roughness: 0.2 }), 'tag');
    const lbl = face(K, '20%', 0.24, 0.24, { color: '#FFFFFF', size: 82 }); lbl.position.set(0.04, 0, 0.0162);
    const lblB = face(K, 'OFF', 0.24, 0.24, { color: '#FFFFFF', size: 82 }); lblB.position.set(0.04, 0, -0.0162); lblB.rotation.y = PI;
    const tagG = K.grp('tag-g', [tag, lbl, lblB]); tagG.position.set(0.125, 0, 0);
    const pivot = K.grp('pivot', [tagG], [-0.06, 0.34, 0]); pivot.rotation.z = -0.9;
    const string = K.mesh(K.tube([[-0.06, 0.34, 0], [-0.1, 0.4, 0.01], [-0.08, 0.47, 0], [-0.03, 0.44, -0.01], [-0.06, 0.34, 0]], 0.005, 48, 8, false), M.gloss(0xf4ecdf, { roughness: 0.6 }), 'string');
    return { root: K.grp('rw-tag', [pivot, string]), update(t, p) {
      pivot.rotation.z = -0.9 + 0.35 * K.wob(p, 0, 0.7, 2.5) + 0.04 * Math.sin(t * 1.7) * p;
      tagG.rotation.x = TAU * E.io(K.seg(p, 0.55, 0.9));
    } };
  } });

  def('rw-ticket', { name: 'Bonus spin', group: 'reward', dur: 2.4, emotion: 'the stub tears off', env: 1.4, fit: [0.36, 0.14, 0.12], yaw: -0.25, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 2.4, H = 0.18;
    const part = (x0, x1, notchL, notchR) => { const s = new T.Shape(), y = H / 2, rN = 0.03; s.moveTo(x0, y); s.lineTo(x1, y); if (notchR) { s.lineTo(x1, rN); s.absarc(x1, 0, rN, PI / 2, -PI / 2, false); } s.lineTo(x1, -y); s.lineTo(x0, -y); if (notchL) { s.lineTo(x0, -rN); s.absarc(x0, 0, rN, -PI / 2, PI / 2, false); } s.closePath(); return s; };
    const ext = (sh) => { const g = new T.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 24 }); g.translate(0, 0, -0.006); return g; };
    const goldM = M.gloss(0xffc83d, { roughness: 0.2 }), violet = M.gloss(0x3a60ed, { roughness: 0.2 });
    const main = K.grp('main', [K.mesh(ext(part(-0.19, 0.07, true, false)), goldM, 'ticket'), K.mesh(K.box(0.2, 0.06, 0.026, 0.006), violet, 'stripe', [-0.06, 0, 0])]);
    const ml = face(K, 'SPIN', 0.2, 0.2, { color: '#FFFFFF', size: 66 }); ml.position.set(-0.06, 0, 0.0135); main.add(ml);
    const stub = K.grp('stub', [K.mesh(ext(part(0.075, 0.19, false, true)), goldM, 'stub')]);
    const sl = face(K, '+1', 0.12, 0.12, { color: '#3A60ED', size: 120 }); sl.position.set(0.133, 0, 0.0135); stub.add(sl);
    const dots = []; for (let i = 0; i < 7; i++) dots.push(K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.03, 8), M.gloss(0x9a6a00), 'perforation', [0.0725, -0.075 + i * 0.025, 0], [PI / 2, 0, 0]));
    const ticket = K.grp('ticket-g', [main, stub, ...dots], [0, 0.16, 0]); ticket.rotation.z = 0.12;
    const sp = K.sparks({ n: 28, seed: 33, c: [0xffffff, 0xffe08a], size: 0.026, v: 0.9, spread: 1.8, g: -0.6, life: 0.7, at: [0.07, 0.16, 0.02] });
    return { root: K.grp('rw-ticket', [ticket, sp]), update(t, p) {
      const tear = E.out(K.seg(p, 0.25, 0.7));
      stub.position.set(0.06 * tear, -0.03 * tear, 0.02 * tear); stub.rotation.z = -0.5 * tear;
      ticket.position.y = 0.16 + 0.02 * K.bump(p, 0, 0.25) + 0.008 * Math.sin(t * 2) * p; K.sq(ticket, 1 - 0.06 * K.bump(p, 0.2, 0.3));
      sp.at(age(p, 0.28, D));
    } };
  } });

  def('rw-flame', { name: 'Streak flame', group: 'reward', dur: 2.6, emotion: 'flares up, embers rise', env: 1.6, fit: [0.34, 0.24, 0.1], yaw: 0, sway: 0.25, build(K) {
    const { T, M, E } = K, D = 2.6;
    const fg = K.lathe([0, 0, 0.11, 0.03, 0.15, 0.1, 0.14, 0.19, 0.1, 0.28, 0.05, 0.37, 0.015, 0.44, 0, 0.47], 48, 48);
    const outer = K.mesh(fg, M.gloss(0xff6a1f, { roughness: 0.16, emissive: new T.Color(0xff3d00), emissiveIntensity: 0.35 }), 'flame-outer');
    const inner = K.mesh(fg, M.gloss(0xffd04a, { roughness: 0.12, emissive: new T.Color(0xffa000), emissiveIntensity: 0.5 }), 'flame-core', [0, 0.012, 0.075], null, [0.55, 0.55, 0.55]);
    const tipL = K.mesh(fg, M.gloss(0xff8a2f, { roughness: 0.16, emissive: new T.Color(0xff4d00), emissiveIntensity: 0.3 }), 'flame-lick', [-0.1, 0.03, -0.02], [0, 0, 0.35], [0.45, 0.6, 0.45]);
    const body = K.grp('flame', [outer, inner, tipL], [0, 0.04, 0]);
    const ring = K.mesh(new T.TorusGeometry(0.16, 0.022, 16, 72), M.metal(0xf2c14e, 0.18), 'base-ring', [0, 0.03, 0], [PI / 2, 0, 0]);
    const halo = K.glow(0xff9a3c, 0.9, 0.35); halo.position.y = 0.2;
    const embers = K.sparks({ n: 40, seed: 17, c: [0xffd27a, 0xff8a2f, 0xffffff], size: 0.026, v: 1.1, spread: 0.6, g: 0.4, life: 1.2, at: [0, 0.3, 0] });
    const wave = K.ring(0xffb36b, { r0: 0.1, r1: 0.6, op: 0.7, at: [0, 0.02, 0] });
    return { root: K.grp('rw-flame', [body, ring, halo, embers, wave]), update(t, p) {
      const fl = 1 + 0.04 * Math.sin(t * 9) + 0.03 * Math.sin(t * 5.3 + 1), flare = K.bump(p, 0.05, 0.6);
      body.scale.set(1 + 0.1 * flare, (1 + 0.3 * flare) * (p > 0 ? fl : 1), 1 + 0.1 * flare);
      body.rotation.z = 0.05 * Math.sin(t * 3.1) * p; inner.position.y = 0.012 + 0.01 * Math.sin(t * 7) * p;
      halo.material.opacity = 0.35 + 0.5 * flare;
      embers.at(age(p, 0.1, D)); wave.at(K.seg(p, 0.08, 0.5));
    } };
  } });

  def('rw-trophy', { name: 'Weekly trophy', group: 'reward', dur: 2.8, emotion: 'hops, spins, confetti', env: 1.8, fit: [0.42, 0.26, 0.12], yaw: -0.2, sway: 0.3, build(K) {
    const { T, M, E } = K, D = 2.8, gold = M.metal(0xf2c14e, 0.14);
    const cup = K.mesh(K.lathe([0, 0.24, 0.05, 0.25, 0.12, 0.3, 0.17, 0.4, 0.19, 0.5, 0.2, 0.56, 0.19, 0.565, 0.175, 0.55, 0.16, 0.48, 0, 0.44], 72), gold, 'cup');
    const stem = K.mesh(K.lathe([0, 0.1, 0.07, 0.1, 0.035, 0.15, 0.025, 0.2, 0.045, 0.245, 0, 0.25], 48, 24), gold, 'stem');
    const base = K.mesh(K.box(0.24, 0.07, 0.2, 0.02), M.gloss(0x1f2a6b, { roughness: 0.18 }), 'base', [0, 0.035, 0]);
    const plate = K.mesh(K.box(0.14, 0.03, 0.006, 0.003), gold, 'plaque', [0, 0.036, 0.101]);
    const handles = [-1, 1].map((s) => K.mesh(new T.TorusGeometry(0.06, 0.014, 14, 40, PI * 1.15), gold, 'handle', [s * 0.19, 0.46, 0], [0, 0, s > 0 ? -PI / 2 - 0.2 : PI / 2 + 0.2]));
    const star = K.mesh(K.ext(starShape(T, 0.055, 0.024), 0.02, 0.006), M.gloss(0x3d5afe, { roughness: 0.15 }), 'star', [0, 0.43, 0.178], [-0.18, 0, 0]);
    const leafG = new T.SphereGeometry(0.022, 14, 10), leafM = M.metal(0xd9a520, 0.25), leaves = [];
    for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 5; i++) { const a = -0.3 + i * 0.32; leaves.push(K.mesh(leafG, leafM, 'laurel', [s * (0.12 + 0.05 * Math.sin(a)), 0.3 + i * 0.045, 0.13 - i * 0.012], [0, 0, s * (0.6 - i * 0.18)], [0.55, 1.4, 0.4])); }
    const body = K.grp('trophy', [cup, stem, base, plate, ...handles, star, ...leaves]);
    const conf = confetti(K, 44, [0, 0.58, 0], 44), glints = [0, 1, 2].map((i) => { const g = K.star(0xfff1c0, 0.14, 0); g.position.set([-0.2, 0.22, 0.02][i], [0.58, 0.5, 0.66][i], 0.15); return g; });
    return { root: K.grp('rw-trophy', [body, conf, ...glints]), update(t, p) {
      const air = K.seg(p, 0.12, 0.5);
      body.position.y = 0.1 * Math.sin(PI * air); body.rotation.y = TAU * E.io(air);
      K.sq(body, 1 - 0.1 * K.bump(p, 0, 0.12) - 0.08 * K.bump(p, 0.5, 0.6));
      conf.at(age(p, 0.5, D));
      glints.forEach((g, i) => { g.material.opacity = K.bump(p, 0.55 + i * 0.1, 0.8 + i * 0.07); g.material.rotation = t + i; });
    } };
  } });

  // The WinJob penguin, used on the spin page (it pushes the wheel) and in the reward reveal.
  const penguin = (K, o = {}) => {
    // The WinJob mascot: navy body, white belly, big glossy eyes, an open orange beak, orange feet.
    const { T, M } = K;
    const navy = M.gloss(0x22306e, { roughness: 0.2, clearcoat: 1 }), white = M.gloss(0xf8f6f1, { roughness: 0.28 }), orange = M.gloss(0xff9a2f, { roughness: 0.22 });
    const body = K.mesh(new T.SphereGeometry(0.2, 48, 32), navy, 'body', [0, 0.25, 0], null, [1, 1.2, 0.95]);
    const belly = K.mesh(new T.SphereGeometry(0.16, 48, 32), white, 'belly', [0, 0.215, 0.07], null, [1, 1.12, 0.78]);
    const mask = K.mesh(new T.SphereGeometry(0.105, 40, 24), white, 'face', [0, 0.355, 0.115], null, [1.25, 0.82, 0.62]);
    const eyeG = new T.SphereGeometry(0.05, 28, 18), pupG = new T.SphereGeometry(0.031, 24, 16), glG = new T.SphereGeometry(0.011, 12, 10), gl2 = new T.SphereGeometry(0.006, 10, 8);
    const eyes = [-1, 1].map((s) => K.grp('eye', [K.mesh(eyeG, white, 'eye-white', null, null, [1, 1.1, 0.8]), K.mesh(pupG, M.gloss(0x10142e, { roughness: 0.04 }), 'pupil', [0, -0.004, 0.026]), K.mesh(glG, M.basic(0xffffff), 'glint', [0.012, 0.014, 0.054]), K.mesh(gl2, M.basic(0xffffff), 'glint', [-0.012, -0.014, 0.054])], [s * 0.062, 0.38, 0.165]));
    const beakTop = K.mesh(new T.ConeGeometry(0.036, 0.07, 24), orange, 'beak', [0, 0.322, 0.215], [PI / 2 - 0.12, 0, 0], [1, 1, 0.75]);
    const beakLow = K.mesh(new T.ConeGeometry(0.027, 0.045, 20), M.gloss(0xf07a1a, { roughness: 0.3 }), 'beak-low', [0, 0.3, 0.205], [PI / 2 + 0.3, 0, 0], [1, 1, 0.7]);
    const mouth = K.mesh(new T.SphereGeometry(0.02, 16, 12), M.gloss(0xd9483a, { roughness: 0.4 }), 'mouth', [0, 0.31, 0.2], null, [1, 0.6, 0.5]);
    const cheeks = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.02, 16, 12), M.gloss(0xff9fb4, { roughness: 0.55 }), 'cheek', [s * 0.105, 0.33, 0.15], null, [1, 0.6, 0.4]));
    const flip = (s) => { const pv = K.grp('flipper-pivot', [K.mesh(new T.SphereGeometry(0.068, 24, 16), navy, 'flipper', [s * 0.02, -0.075, 0], null, [0.42, 1.35, 0.8])], [s * 0.19, 0.3, 0]); pv.rotation.z = s * 0.35; return pv; };
    const flippers = [flip(-1), flip(1)];
    const feet = [-1, 1].map((s) => K.mesh(new T.SphereGeometry(0.062, 24, 16), orange, 'foot', [s * 0.075, 0.02, 0.07], null, [1.15, 0.42, 1.55]));
    const extra = [];
    if (o.scarf) extra.push(K.mesh(new T.TorusGeometry(0.15, 0.03, 16, 48), M.gloss(o.scarf, { roughness: 0.35 }), 'scarf', [0, 0.27, 0], [PI / 2 - 0.12, 0, 0]));
    const head = K.grp('head', [mask, ...eyes, beakTop, beakLow, mouth, ...cheeks]);
    const g = K.grp('penguin', [body, belly, head, ...flippers, ...feet, ...extra]);
    return { g, head, eyes, flippers, body, beakLow };
  };
  def('rw-penguin', { name: 'WinJob penguin', group: 'reward', dur: 2.6, emotion: 'hops and waves', env: 1.4, fit: [0.42, 0.29, 0.1], yaw: -0.25, sway: 0.25, build(K) {
    const { T, M, E } = K, P = penguin(K);
    const bubble = K.grp('bubble', [K.mesh(K.box(0.16, 0.13, 0.05, 0.05), M.gloss(0x5c7ef6, { roughness: 0.15, emissive: new T.Color(0x1d378f), emissiveIntensity: 0.3 }), 'bubble'), K.mesh(new T.ConeGeometry(0.025, 0.05, 3), M.gloss(0x5c7ef6, { roughness: 0.15 }), 'bubble-tail', [-0.05, -0.075, 0], [0, 0, 2.5]), K.mesh(K.ext(starShape(T, 0.04, 0.012, 4), 0.012, 0.004), M.gloss(0xffffff, { emissive: new T.Color(0xffffff), emissiveIntensity: 0.4 }), 'sparkle', [0.01, 0.005, 0.03]), K.mesh(K.ext(starShape(T, 0.018, 0.006, 4), 0.01, 0.003), M.gloss(0xffffff), 'sparkle', [0.05, 0.035, 0.03])], [0.3, 0.5, 0]);
    return { root: K.grp('rw-penguin', [P.g, bubble]), update(t, p) {
      bubble.position.y = 0.5 + 0.015 * Math.sin(t * 2) * p; bubble.scale.setScalar(1 + 0.12 * K.bump(p, 0.5, 0.75));
      const h1 = K.seg(p, 0.05, 0.3), h2 = K.seg(p, 0.32, 0.55);
      P.g.position.y = 0.08 * Math.sin(PI * h1) + 0.06 * Math.sin(PI * h2) + 0.006 * Math.sin(t * 2.2) * p;
      K.sq(P.g, 1 - 0.07 * K.bump(p, 0, 0.06) - 0.06 * K.bump(p, 0.29, 0.34) + 0.03 * Math.sin(t * 2.2) * p * 0.3);
      P.flippers[1].rotation.z = 0.35 + 1.9 * E.out(K.seg(p, 0.5, 0.62)) * (1 - K.seg(p, 0.9, 1)) + 0.35 * Math.sin(t * 12) * K.bump(p, 0.55, 0.95);
      P.flippers[0].rotation.z = -0.35 - 0.15 * Math.sin(t * 3) * p;
      const blink = (Math.sin(t * 2.7) > 0.96 || K.bump(p, 0.7, 0.76) > 0.5) ? 0.15 : 1;
      P.eyes.forEach((e) => { e.scale.y = blink; });
      P.head.rotation.z = 0.12 * Math.sin(t * 1.4) * p;
    } };
  } });

  def('rw-chest', { name: 'Jackpot chest', group: 'reward', dur: 3, emotion: 'bursts open, gems fountain out', env: 1.6, fit: [0.46, 0.2, 0.2], yaw: -0.45, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 3, W = 0.36, H = 0.2, Dp = 0.24;
    const wood = M.gloss(0x8a5230, { roughness: 0.35, clearcoat: 0.6 }), gold = M.metal(0xf2c14e, 0.18);
    const body = K.grp('chest', [K.mesh(K.box(W, H, Dp, 0.02), wood, 'body', [0, H / 2, 0]), ...[-0.12, 0.12].map((x) => K.mesh(K.box(0.035, H + 0.006, Dp + 0.006, 0.006), gold, 'band', [x, H / 2, 0])), K.mesh(K.box(0.06, 0.07, 0.012, 0.008), gold, 'lock', [0, H - 0.03, Dp / 2 + 0.004]), K.mesh(K.box(W - 0.03, 0.006, Dp - 0.03, 0.003), M.emit(0xffd27a, 1.6, 0x3a2a00), 'glow-floor', [0, H - 0.004, 0])]);
    // Half cylinders: rotating z by PI/2 lays the axis along x with the dome up; the pivot is the back hinge.
    const lidM = K.mesh(new T.CylinderGeometry(Dp / 2, Dp / 2, W, 40, 1, false, 0, PI), wood, 'lid', [0, 0, Dp / 2], [0, 0, PI / 2]);
    const lidBands = [-0.12, 0.12].map((x) => K.mesh(new T.CylinderGeometry(Dp / 2 + 0.004, Dp / 2 + 0.004, 0.035, 40, 1, false, 0, PI), gold, 'lid-band', [x, 0, Dp / 2], [0, 0, PI / 2]));
    const lidPivot = K.grp('lid-pivot', [lidM, ...lidBands], [0, H, -Dp / 2]);
    const glow = K.glow(0xffd27a, 1, 0), lamp = K.light(0xffd27a, 0, 1.6, [0, H + 0.1, 0]); glow.position.y = H + 0.1;
    const loot = K.bits({ n: 30, seed: 19, geo: new T.OctahedronGeometry(1, 0), mat: [M.gloss(0x5575f7, { flatShading: true, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, emissive: new K.T.Color(0x1d3695), emissiveIntensity: 0.45, envMapIntensity: 2.6 }), M.metal(0xf6c445, 0.15), M.gloss(0x36d6c3)], v: 1.7, spread: 0.45, g: -3, size: 0.035, life: 1.4, spin: 7, at: [0, H + 0.02, 0] });
    const sp = K.sparks({ n: 36, seed: 23, c: [0xffffff, 0xffe08a], size: 0.03, v: 1.4, spread: 0.7, g: -0.8, life: 1, at: [0, H + 0.04, 0] });
    return { root: K.grp('rw-chest', [body, lidPivot, glow, lamp, loot, sp]), update(t, p) {
      const shake = K.seg(p, 0, 0.3), go = shake > 0 && shake < 1 ? 1 : 0;
      body.rotation.z = lidPivot.rotation.z = 0.06 * Math.sin(shake * PI * 8) * (1 - shake) * go;
      lidPivot.rotation.x = -1.95 * E.back(K.seg(p, 0.3, 0.55), 1.4);
      glow.material.opacity = K.bump(p, 0.3, 1.25); lamp.intensity = 3.5 * K.bump(p, 0.3, 1.25);
      loot.at(age(p, 0.36, D)); sp.at(age(p, 0.34, D));
    } };
  } });

  def('rw-coin', { name: 'Points coins', group: 'reward', dur: 2.4, emotion: 'the top coin flips and lands', env: 1.8, fit: [0.34, 0.14, 0.3], yaw: -0.3, build(K) {
    const { T, M, E } = K, D = 2.4, gold = M.metal(0xf6c445, 0.18), cg = new T.CylinderGeometry(0.12, 0.12, 0.03, 56), rimG = new T.TorusGeometry(0.115, 0.008, 10, 56);
    const coin = (y, a) => K.grp('coin', [K.mesh(cg, gold, 'coin'), K.mesh(rimG, M.metal(0xffd96a, 0.12), 'rim', [0, 0.015, 0], [PI / 2, 0, 0]), K.mesh(K.ext(starShape(T, 0.06, 0.028), 0.008, 0.003), M.metal(0xd99a00, 0.25), 'emboss', [0, 0.019, 0], [-PI / 2, 0, a])], [0.01 * Math.sin(y * 40), 0.015 + y, 0.01 * Math.cos(y * 33)]);
    const stack = [0, 0.032, 0.064, 0.096].map((y, i) => coin(y, i));
    const top = coin(0.128, 0.4);
    const sp = K.sparks({ n: 28, seed: 27, c: [0xffffff, 0xffe08a], size: 0.028, v: 0.9, spread: 1.6, g: -0.8, life: 0.8, at: [0, 0.16, 0] });
    return { root: K.grp('rw-coins', [...stack, top, sp]), update(t, p) {
      const k = K.seg(p, 0.1, 0.65);
      top.position.y = 0.143 + 0.28 * Math.sin(PI * k); top.rotation.x = TAU * 2 * E.io(k); top.rotation.y = 0.4 + t * 0.5 * p;
      sp.at(age(p, 0.65, D));
    } };
  } });

  def('rw-wheel', { name: 'Mini wheel', group: 'reward', dur: 3.2, emotion: 'spins and settles', env: 1.4, fit: [0.36, 0.24, 0.06], yaw: -0.2, sway: 0.15, build(K) {
    const { T, M, E } = K, R = 0.2, n = 8, cols = [0x5c7ef6, 0xffc83d, 0x36d6c3, 0xff5c8a, 0x3d5afe, 0xff8a3d, 0x22a06b, 0xe04f73];
    const wedges = cols.map((c, i) => K.mesh(new T.CylinderGeometry(R, R, 0.035, 10, 1, false, (i * TAU) / n, TAU / n), M.gloss(c, { roughness: 0.2 }), 'wedge'));
    const rim = K.mesh(new T.TorusGeometry(R + 0.012, 0.018, 16, 96), M.metal(0xf2c14e, 0.16), 'rim', null, [PI / 2, 0, 0]);
    const pegs = []; for (let i = 0; i < n; i++) { const a = (i * TAU) / n; pegs.push(K.mesh(new T.SphereGeometry(0.012, 12, 10), M.metal(0xfff1c0, 0.1), 'peg', [Math.cos(a) * (R + 0.012), 0.022, Math.sin(a) * (R + 0.012)])); }
    const hub = K.mesh(new T.SphereGeometry(0.045, 32, 20), M.metal(0xf2c14e, 0.14), 'hub', [0, 0.02, 0], null, [1, 0.5, 1]);
    const disc = K.grp('disc', [...wedges, rim, ...pegs, hub]); disc.rotation.x = PI / 2;
    const wheel = K.grp('wheel', [disc], [0, 0.27, 0]);
    const stand = K.mesh(K.box(0.14, 0.05, 0.1, 0.02), M.gloss(0x1f2a6b, { roughness: 0.2 }), 'stand', [0, 0.025, 0]);
    const post = K.mesh(new T.CylinderGeometry(0.018, 0.024, 0.06, 16), M.metal(0xf2c14e, 0.2), 'post', [0, 0.075, -0.01]);
    const ptr = K.mesh(new T.ConeGeometry(0.03, 0.07, 3), M.gloss(0xffffff, { roughness: 0.15 }), 'pointer', [0, 0.51, 0.035], [0, 0, PI]);
    return { root: K.grp('rw-wheel', [wheel, stand, post, ptr]), update(t, p) {
      const k = E.out5(K.seg(p, 0, 0.92)), ang = TAU * 3.25 * k;
      disc.rotation.y = ang;
      const ph = (ang * n) / TAU, f = ph - Math.floor(ph);
      ptr.rotation.z = PI + (p > 0 && p < 0.95 ? 0.35 * Math.max(0, 1 - f * 4) * (1 - k) : 0);
    } };
  } });

  // ═════════════════════════════════════ games ═════════════════════════════════════
  def('gm-stack', { name: 'Tower Stacker', group: 'game', dur: 2.6, emotion: 'a slab slides, drops, a sliver falls', env: 1.4, fit: [0.4, 0.2, 0.42], yaw: -0.6, sway: 0.15, build(K) {
    const { T, M, E } = K, n = 6, cols = [0x3d5afe, 0x5470ff, 0x6b63ff, 0x5c7ef6, 0x5575f7, 0x4f66d8, 0xe04f73];
    const slabs = []; for (let i = 0; i < n; i++) slabs.push(K.mesh(K.box(0.26 - i * 0.012, 0.045, 0.26 - i * 0.012, 0.012), M.gloss(cols[i], { roughness: 0.18 }), 'slab', [0.006 * Math.sin(i * 2), 0.0225 + i * 0.047, 0.006 * Math.cos(i * 3)]));
    const top = K.mesh(K.box(0.19, 0.045, 0.19, 0.012), M.gloss(cols[6], { roughness: 0.16 }), 'moving', [0, 0.0225 + n * 0.047, 0]);
    const sliver = K.mesh(K.box(0.04, 0.045, 0.19, 0.01), M.gloss(cols[6], { roughness: 0.16 }), 'sliver', [0, -5, 0]);
    const ring = K.ring(0xffffff, { r0: 0.1, r1: 0.35, op: 0.6, at: [0, 0.3, 0] });
    return { root: K.grp('gm-stack', [...slabs, top, sliver, ring]), update(t, p) {
      const slide = K.seg(p, 0, 0.45), drop = E.in2(K.seg(p, 0.45, 0.58));
      top.position.x = 0.22 * Math.cos(slide * PI * 1.5) * (1 - K.seg(p, 0.42, 0.45)) + 0.0;
      top.position.y = 0.0225 + n * 0.047 + 0.12 * (1 - drop) * (p > 0 ? 1 : 0);
      if (p > 0.58) { const f = K.seg(p, 0.58, 1); sliver.position.set(0.12 + 0.05 * f, 0.0225 + n * 0.047 - 0.5 * f * f, 0); sliver.rotation.z = -1.2 * f; } else sliver.position.y = -5;
      ring.at(K.seg(p, 0.58, 0.85));
    } };
  } });

  def('gm-pegs', { name: 'Brainvita', group: 'game', dur: 2.6, emotion: 'a marble jumps, one leaves', env: 1.5, fit: [0.42, 0.04, 0.62], yaw: -0.3, sway: 0.15, build(K) {
    const { T, M, E } = K, S = 0.06;
    const cross = new T.Shape(), a = S * 1.6, b = S * 3.6; cross.moveTo(-a, -b); cross.lineTo(a, -b); cross.lineTo(a, -a); cross.lineTo(b, -a); cross.lineTo(b, a); cross.lineTo(a, a); cross.lineTo(a, b); cross.lineTo(-a, b); cross.lineTo(-a, a); cross.lineTo(-b, a); cross.lineTo(-b, -a); cross.lineTo(-a, -a); cross.closePath();
    const board = K.mesh(K.ext(cross, 0.035, 0.012, 3, 8), M.gloss(0x1f2a6b, { roughness: 0.25 }), 'board', [0, 0.0175, 0], [-PI / 2, 0, 0]);
    const holeG = new T.CylinderGeometry(0.019, 0.019, 0.004, 20), holeM = M.matte(0x0b1030), mG = new T.SphereGeometry(0.023, 24, 16);
    const mats = [M.gloss(0xffc83d, { roughness: 0.08 }), M.gloss(0x5c7ef6, { roughness: 0.08 }), M.gloss(0x36d6c3, { roughness: 0.08 })];
    const holes = [], marbles = {}; let k = 0;
    for (let r = -3; r <= 3; r++) for (let c = -3; c <= 3; c++) { if (Math.abs(r) > 1 && Math.abs(c) > 1) continue; holes.push(K.mesh(holeG, holeM, 'hole', [c * S, 0.036, r * S]));
      if (r === 0 && c === 0) continue; const m = K.mesh(mG, mats[(k++) % 3], 'marble', [c * S, 0.056, r * S]); marbles[r + ',' + c] = m; }
    const jumper = marbles['2,0'], victim = marbles['1,0'];
    const sp = K.sparks({ n: 22, seed: 41, c: [0xffffff, 0xffe08a], size: 0.024, v: 0.7, spread: 1.6, g: -0.6, life: 0.7, at: [0, 0.07, S] });
    return { root: K.grp('gm-pegs', [board, ...holes, ...Object.values(marbles), sp]), update(t, p) {
      const j = E.io(K.seg(p, 0.1, 0.55));
      jumper.position.set(0, 0.056 + 0.14 * Math.sin(PI * j), 2 * S * (1 - j));
      const v = K.seg(p, 0.5, 0.7); victim.scale.setScalar(Math.max(0.001, 1 - E.in2(v))); victim.position.y = 0.056 - 0.02 * v;
      sp.at(age(p, 0.5, 2.6));
    } };
  } });

  def('gm-2048', { name: '2048 Sprint', group: 'game', dur: 2.4, emotion: 'two tiles slide and merge', env: 1.3, fit: [0.34, 0.03, 0.66], yaw: -0.2, sway: 0.12, build(K) {
    const { T, M, E } = K, S = 0.15, tile = K.box(0.135, 0.04, 0.135, 0.022);
    const base = K.mesh(K.box(0.33, 0.03, 0.33, 0.03), M.gloss(0x2a1d14, { roughness: 0.3 }), 'board', [0, 0.015, 0]);
    const mk = (v, bg, fg, x, z) => { const g = K.grp('tile-' + v, [K.mesh(tile, M.gloss(bg, { roughness: 0.2 }), 'tile')], [x, 0.05, z]); const l = face(K, String(v), 0.12, 0.12, { color: fg, size: v > 99 ? 96 : 130 }); l.rotation.x = -PI / 2; l.position.y = 0.0205; g.add(l); return g; };
    const a = mk(2, 0xfff1cc, '#5a3b00', -S / 2, -S / 2), b = mk(2, 0xfff1cc, '#5a3b00', S / 2, -S / 2), c = mk(8, 0xff8a3d, '#ffffff', -S / 2, S / 2), d = mk(16, 0xff5c3d, '#ffffff', S / 2, S / 2);
    const m4 = mk(4, 0xffc77a, '#5a3b00', -S / 2, -S / 2); m4.scale.setScalar(0.001);
    const sp = K.sparks({ n: 20, seed: 51, c: [0xffffff, 0xffe08a], size: 0.024, v: 0.7, spread: 1.6, g: -0.5, life: 0.7, at: [-S / 2, 0.08, -S / 2] });
    return { root: K.grp('gm-2048', [base, a, b, c, d, m4, sp]), update(t, p) {
      const s = E.in2(K.seg(p, 0.1, 0.4)); b.position.x = S / 2 - S * s; const merged = p >= 0.4;
      a.visible = b.visible = !merged; m4.scale.setScalar(merged ? Math.max(0.001, E.back(K.seg(p, 0.4, 0.6), 2.4)) : 0.001);
      sp.at(age(p, 0.4, 2.4));
    } };
  } });

  def('gm-cards', { name: 'Memory Match', group: 'game', dur: 2.6, emotion: 'a card flips, a match pops', env: 1.4, fit: [0.34, 0.18, 0.12], yaw: 0, sway: 0.2, build(K) {
    const { T, M, E } = K, D = 2.6, cg = K.box(0.15, 0.22, 0.012, 0.016);
    const backTex = K.canvasTex(128, 192, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3A60ED'); gr.addColorStop(1, '#3D5AFE'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3; for (let i = -h; i < w; i += 18) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); } g.strokeStyle = '#FFD872'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20); });
    const card = (x, rz) => { const front = K.mesh(new T.PlaneGeometry(0.13, 0.2), new T.MeshStandardMaterial({ color: 0xfbf5e8, roughness: 0.4 }), 'face', [0, 0, 0.0065]); const star = K.mesh(K.ext(starShape(T, 0.045, 0.02), 0.012, 0.004), M.gloss(0xffc83d, { roughness: 0.12 }), 'symbol', [0, 0, 0.012]);
      const back = K.mesh(new T.PlaneGeometry(0.13, 0.2), new T.MeshStandardMaterial({ map: backTex, roughness: 0.35 }), 'back', [0, 0, -0.0065], [0, PI, 0]);
      const g = K.grp('card', [K.mesh(cg, M.gloss(0xfbf5e8, { roughness: 0.3 }), 'card'), front, star, back], [x, 0.14, 0]); g.rotation.z = rz; return g; };
    const A = card(-0.085, 0.08), B = card(0.085, -0.08); B.rotation.y = PI;
    const sp = K.sparks({ n: 30, seed: 61, c: [0xffffff, 0xffe08a], size: 0.028, v: 1, spread: 1.6, g: -0.5, life: 0.8, at: [0, 0.16, 0.05] });
    return { root: K.grp('gm-cards', [A, B, sp]), update(t, p) {
      B.rotation.y = PI - PI * E.back(K.seg(p, 0.1, 0.45), 1.2);
      const pop = K.bump(p, 0.48, 0.7); A.position.y = B.position.y = 0.14 + 0.04 * pop; K.sq(A, 1 + 0.06 * pop); K.sq(B, 1 + 0.06 * pop);
      sp.at(age(p, 0.5, D));
    } };
  } });

  def('gm-lights', { name: 'Lights Out', group: 'game', dur: 2.8, emotion: 'lights flip until the board is dark', env: 1.2, fit: [0.34, 0.04, 0.62], yaw: -0.25, sway: 0.12, build(K) {
    const { T, M } = K, S = 0.1, bG = K.box(0.085, 0.035, 0.085, 0.02);
    const base = K.mesh(K.box(0.33, 0.03, 0.33, 0.03), M.gloss(0x111a44, { roughness: 0.25 }), 'board', [0, 0.015, 0]);
    const on = M.emit(0xffe27a, 1.8, 0x6a5200), off = M.gloss(0x2a3570, { roughness: 0.2 });
    const btn = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) btn.push(K.mesh(bG, off, 'light', [(c - 1) * S, 0.048, (r - 1) * S]));
    const plus = [1, 3, 4, 5, 7], seq = [[1, 3, 4, 5, 7], [0, 3, 6, 4], [4], []];
    return { root: K.grp('gm-lights', [base, ...btn]), update(t, p) {
      const step = p <= 0 ? -1 : Math.min(3, Math.floor(p * 4.4)), lit = step < 0 ? plus : seq[step];
      btn.forEach((b, i) => { const isOn = lit.indexOf(i) >= 0; b.material = isOn ? on : off; b.position.y = 0.048 - (isOn ? 0 : 0.006); });
    } };
  } });

  def('gm-flood', { name: 'Color Flood', group: 'game', dur: 2.8, emotion: 'one colour floods the board', env: 1.2, fit: [0.34, 0.04, 0.62], yaw: -0.4, sway: 0.12, build(K) {
    const { T, M, E } = K, S = 0.072, cols = [0xff5c8a, 0xffc83d, 0x36d6c3, 0x3d5afe, 0x5c7ef6], mats = cols.map((c) => M.gloss(c, { roughness: 0.18 })), r = K.rng(7), cg = K.box(0.064, 0.05, 0.064, 0.012);
    const cells = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const m = K.mesh(cg, mats[Math.floor(r() * 5)], 'cell', [(j - 1.5) * S, 0.025, (i - 1.5) * S]); m.userData.c0 = m.material; m.userData.d = i + j; cells.push(m); }
    return { root: K.grp('gm-flood', cells), update(t, p) {
      cells.forEach((m) => { const k = K.seg(p, 0.08 + m.userData.d * 0.1, 0.18 + m.userData.d * 0.1); m.material = k > 0.5 ? mats[2] : m.userData.c0; m.position.y = 0.025 + 0.04 * Math.sin(PI * k); });
    } };
  } });

  def('gm-echo', { name: 'Echo Sequence', group: 'game', dur: 2.8, emotion: 'pads light up in order', env: 1.2, fit: [0.36, 0.04, 0.6], yaw: 0, sway: 0.12, build(K) {
    const { T, M } = K, cols = [0xff5c5c, 0x3d8bff, 0xffc83d, 0x2fd08a];
    const base = K.mesh(new T.CylinderGeometry(0.25, 0.26, 0.04, 64), M.gloss(0x141a3e, { roughness: 0.25 }), 'base', [0, 0.02, 0]);
    const pads = cols.map((c, i) => { const g = new T.CylinderGeometry(0.22, 0.22, 0.035, 32, 1, false, (i * PI) / 2 + 0.04, PI / 2 - 0.08); const m = K.mesh(g, M.gloss(c, { roughness: 0.2, emissive: new T.Color(c), emissiveIntensity: 0.05 }), 'pad', [0, 0.055, 0]); return m; });
    const hub = K.mesh(new T.CylinderGeometry(0.08, 0.08, 0.05, 48), M.gloss(0x141a3e, { roughness: 0.15 }), 'hub', [0, 0.065, 0]);
    const order = [0, 2, 1, 3, 0];
    return { root: K.grp('gm-echo', [base, ...pads, hub]), update(t, p) {
      pads.forEach((m, i) => { let k = 0; order.forEach((o, j) => { if (o === i) k = Math.max(k, K.bump(p, 0.05 + j * 0.18, 0.2 + j * 0.18)); }); m.material.emissiveIntensity = 0.05 + 1.6 * k; m.position.y = 0.055 - 0.008 * k; });
    } };
  } });

  def('gm-tubes', { name: 'Water Sort', group: 'game', dur: 2.8, emotion: 'a tube tips and pours', env: 1.6, fit: [0.36, 0.17, 0.12], yaw: 0, sway: 0.15, build(K) {
    const { T, M, E } = K, R = 0.042, Hh = 0.26, cols = { r: 0xff5c8a, b: 0x3d8bff, y: 0xffc83d };
    const glassG = new T.CylinderGeometry(R, R, Hh, 32, 1, true), glassM = M.gloss(0xffffff, { transparent: true, opacity: 0.22, roughness: 0.02, side: T.DoubleSide, depthWrite: false });
    const liq = (c, h, y) => K.mesh(new T.CylinderGeometry(R * 0.86, R * 0.86, h, 28), M.gloss(c, { roughness: 0.15, emissive: new T.Color(c), emissiveIntensity: 0.12 }), 'liquid', [0, y, 0]);
    const tube = (x, layers) => { const g = K.grp('tube', [K.mesh(glassG, glassM, 'glass', [0, Hh / 2, 0]), K.mesh(new T.SphereGeometry(R, 24, 12, 0, TAU, PI / 2, PI / 2), glassM, 'glass-bottom'), K.mesh(new T.TorusGeometry(R, 0.006, 8, 32), glassM, 'lip', [0, Hh, 0], [PI / 2, 0, 0])], [x, 0.04, 0]); let y = 0; const ls = layers.map(([c, h]) => { const m = liq(cols[c], h, y + h / 2); y += h; g.add(m); return m; }); g.userData.ls = ls; return g; };
    const A = tube(-0.11, [['b', 0.06], ['r', 0.06], ['y', 0.06]]), B = tube(0, [['y', 0.06], ['y', 0.06]]), C = tube(0.11, [['r', 0.06], ['b', 0.06]]);
    const topA = A.userData.ls[2], topB = B.userData.ls[1];
    const stream = K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.06, 12), M.gloss(cols.y, { roughness: 0.1, emissive: new T.Color(cols.y), emissiveIntensity: 0.2 }), 'stream', [-0.012, 0.33, 0]);
    const add = liq(cols.y, 0.06, 0.15); B.add(add);
    return { root: K.grp('gm-tubes', [A, B, C, stream]), update(t, p) {
      const lift = E.io(K.seg(p, 0.05, 0.3)) * (1 - E.io(K.seg(p, 0.75, 0.95))), pour = K.seg(p, 0.3, 0.7);
      A.position.set(-0.11 - 0.09 * lift, 0.04 + 0.16 * lift, 0); A.rotation.z = -1.0 * lift;
      topA.scale.y = Math.max(0.001, 1 - pour); topA.position.y = 0.12 + 0.03 * (1 - pour);
      add.scale.y = Math.max(0.001, pour); add.position.y = 0.12 + 0.03 * pour;
      stream.visible = pour > 0 && pour < 1; stream.position.set(0.012, 0.32, 0);
    } };
  } });

  def('gm-slide', { name: 'Slide 8', group: 'game', dur: 2.4, emotion: 'the last tile slides home', env: 1.3, fit: [0.34, 0.03, 0.66], yaw: -0.15, sway: 0.12, build(K) {
    const { T, M, E } = K, S = 0.1, tg = K.box(0.09, 0.035, 0.09, 0.016);
    const frame = K.mesh(K.box(0.34, 0.03, 0.34, 0.03), M.gloss(0x2b1f5c, { roughness: 0.25 }), 'frame', [0, 0.015, 0]);
    const tiles = []; const pos = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [2, 2]];
    pos.forEach(([c, r], i) => { const g = K.grp('tile', [K.mesh(tg, M.gloss(i === 7 ? 0xffc83d : 0x7b97ff, { roughness: 0.18 }), 'tile')], [(c - 1) * S, 0.048, (r - 1) * S]); const l = face(K, String(i + 1), 0.08, 0.08, { color: i === 7 ? '#5a3b00' : '#ffffff', size: 150 }); l.rotation.x = -PI / 2; l.position.y = 0.018; g.add(l); tiles.push(g); });
    const glow = K.ring(0xffe08a, { r0: 0.15, r1: 0.4, op: 0.6, at: [0, 0.07, 0] });
    return { root: K.grp('gm-slide', [frame, ...tiles, glow]), update(t, p) {
      const k = E.io(K.seg(p, 0.1, 0.45)); tiles[7].position.x = S - S * k;
      const pop = K.bump(p, 0.5, 0.7); tiles.forEach((g, i) => { g.position.y = 0.048 + 0.025 * K.bump(p, 0.5 + i * 0.03, 0.62 + i * 0.03); });
      glow.at(K.seg(p, 0.5, 0.9)); void pop;
    } };
  } });

  def('gm-code', { name: 'Code Breaker', group: 'game', dur: 2.6, emotion: 'pegs drop in, the code cracks', env: 1.4, fit: [0.36, 0.06, 0.5], yaw: -0.3, sway: 0.12, build(K) {
    const { T, M, E } = K, cols = [0xff5c8a, 0x3d8bff, 0xffc83d, 0x2fd08a];
    const rail = K.mesh(K.box(0.42, 0.04, 0.12, 0.02), M.gloss(0x141a3e, { roughness: 0.22 }), 'rail', [0, 0.02, 0]);
    const pegG = new T.SphereGeometry(0.032, 28, 18), holeG = new T.CylinderGeometry(0.02, 0.02, 0.004, 16), holeM = M.matte(0x070a1c);
    const holes = [0, 1, 2, 3].map((i) => K.mesh(holeG, holeM, 'hole', [-0.15 + i * 0.075, 0.041, 0]));
    const pegs = cols.map((c, i) => K.mesh(pegG, M.gloss(c, { roughness: 0.08 }), 'peg', [-0.15 + i * 0.075, 0.07, 0]));
    const keyM = M.emit(0xffd27a, 1.5, 0x6a5200), keyOff = M.gloss(0x2a3570, { roughness: 0.3 }), kG = new T.SphereGeometry(0.011, 14, 10);
    const keys = [0, 1, 2, 3].map((i) => K.mesh(kG, keyOff, 'key', [0.15 + (i % 2) * 0.03, 0.05, -0.015 + Math.floor(i / 2) * 0.03]));
    const sp = K.sparks({ n: 24, seed: 71, c: [0xffffff, 0xffe08a], size: 0.024, v: 0.8, spread: 1.6, g: -0.6, life: 0.7, at: [0.165, 0.07, 0] });
    return { root: K.grp('gm-code', [rail, ...holes, ...pegs, ...keys, sp]), update(t, p) {
      pegs.forEach((m, i) => { const k = K.seg(p, 0.04 + i * 0.1, 0.16 + i * 0.1); m.position.y = p > 0 ? 0.07 + 0.25 * (1 - E.bounce(k)) : 0.07; });
      keys.forEach((m, i) => { m.material = p > 0.55 + i * 0.07 ? keyM : keyOff; });
      sp.at(age(p, 0.85, 2.6));
    } };
  } });


  // ── the spin page penguin: one def per pose, the page swaps them as the spin unfolds ──
  const pose = (id, name, dur, emotion, fn) => def(id, { name, group: 'mascot', dur, emotion, env: 1.4, fit: [0.44, 0.3, 0.08], yaw: -0.55, sway: 0.05, build(K) { const P = penguin(K); const fx = fn(K, P); return { root: K.grp(id, [P.g].concat(fx.extra || [])), update: fx.update }; } });
  const blinkAt = (t, k) => (Math.sin(t * 2.3 + k) > 0.985 ? 0.15 : 1);
  pose('pg-idle', 'Penguin waiting', 2.2, 'bobs and waves now and then', (K, P) => ({ update(t, p) {
    P.g.position.y = 0.008 * Math.sin(t * 2.4); K.sq(P.g, 1 + 0.015 * Math.sin(t * 2.4));
    const wave = Math.max(0, Math.sin(t * 0.9)) > 0.75 ? 1 : 0; P.flippers[1].rotation.z = 0.35 + (1.9 + 0.35 * Math.sin(t * 12)) * wave;
    P.flippers[0].rotation.z = -0.35 - 0.06 * Math.sin(t * 2.4); P.head.rotation.z = 0.08 * Math.sin(t * 1.2); P.eyes.forEach((e) => { e.scale.y = blinkAt(t, 0); });
  } }));
  pose('pg-push', 'Penguin pushing', 0.9, 'winds up and shoves the wheel', (K, P) => ({ update(t, p) {
    const wind = K.E.io(K.seg(p, 0, 0.38)), shove = K.E.out(K.seg(p, 0.38, 0.6)), back = K.E.io(K.seg(p, 0.6, 1));
    const lean = -0.18 * wind + 0.5 * shove * (1 - back) - 0.18 * wind * (1 - Math.min(1, shove * 3));
    P.g.rotation.z = lean; P.g.position.x = -0.06 * shove * (1 - back);
    P.flippers[0].rotation.z = -0.35 - 1.2 * wind * (1 - shove) + 0.9 * shove * (1 - back);
    P.flippers[1].rotation.z = 0.35 + 0.5 * wind; K.sq(P.g, 1 - 0.06 * wind + 0.05 * shove * (1 - back));
  } }));
  pose('pg-watch', 'Penguin watching', 1.2, 'bounces, eyes on the wheel', (K, P) => ({ update(t, p) {
    P.g.position.y = 0.02 * Math.abs(Math.sin(t * 7)); P.g.rotation.z = 0.06 * Math.sin(t * 3.5);
    P.head.rotation.y = 0.35 * Math.sin(t * 2.2); P.head.rotation.x = -0.12;
    P.flippers[0].rotation.z = -0.5 - 0.4 * Math.abs(Math.sin(t * 7)); P.flippers[1].rotation.z = 0.5 + 0.4 * Math.abs(Math.sin(t * 7 + 0.5));
    P.eyes.forEach((e) => { e.scale.setScalar(1.08); });
  } }));
  pose('pg-tense', 'Penguin peeking', 1.2, 'covers its eyes, peeks', (K, P) => ({ update(t, p) {
    const k = K.E.out(K.seg(p, 0, 0.4)), peek = Math.max(0, Math.sin(t * 1.4)) > 0.8 ? 1 : 0;
    P.flippers[0].rotation.z = -0.35 - 2.3 * k + 0.5 * peek; P.flippers[1].rotation.z = 0.35 + 2.3 * k - 0.5 * peek;
    P.flippers.forEach((f) => { f.position.z = 0.06 * k; f.position.y = 0.3 + 0.04 * k; });
    P.g.position.x = 0.004 * Math.sin(t * 40) * k; K.sq(P.g, 1 - 0.05 * k); P.head.rotation.x = 0.12 * k;
  } }));
  pose('pg-cheer', 'Penguin cheering', 1.8, 'jumps with both flippers up', (K, P) => {
    const { T, M } = K, conf = K.bits({ n: 40, seed: 77, geo: new T.PlaneGeometry(1, 0.5), mat: [0xd93a2b, 0xf2b705, 0x5c7ef6, 0x36d6c3].map((c) => M.gloss(c, { side: T.DoubleSide })), v: 1.7, spread: 0.9, g: -2.4, size: 0.034, life: 1.6, spin: 10, at: [0, 0.5, 0] });
    return { extra: [conf], update(t, p) {
      const j1 = K.seg(p, 0.05, 0.35), j2 = K.seg(p, 0.4, 0.7);
      P.g.position.y = 0.16 * Math.sin(Math.PI * j1) + 0.1 * Math.sin(Math.PI * j2) + 0.02 * Math.abs(Math.sin(t * 5)) * (p >= 1 ? 1 : 0);
      P.g.rotation.y = Math.PI * 2 * K.E.io(j1);
      const up = K.E.out(K.seg(p, 0, 0.2)); P.flippers[0].rotation.z = -0.35 - 2.2 * up - 0.3 * Math.sin(t * 14) * up; P.flippers[1].rotation.z = 0.35 + 2.2 * up + 0.3 * Math.sin(t * 14 + 1) * up;
      K.sq(P.g, 1 - 0.08 * K.bump(p, 0, 0.06) - 0.06 * K.bump(p, 0.35, 0.42)); conf.at(p > 0.1 ? (p - 0.1) * 1.8 : -1);
    } };
  });
  pose('pg-meh', 'Penguin shrugging', 1.4, 'droops, then shrugs it off', (K, P) => ({ update(t, p) {
    const d = K.E.io(K.seg(p, 0, 0.45)), up = K.E.io(K.seg(p, 0.55, 1));
    K.sq(P.g, 1 - 0.1 * d * (1 - up)); P.head.rotation.z = 0.25 * d * (1 - up * 0.6); P.head.rotation.x = 0.2 * d * (1 - up);
    P.flippers[0].rotation.z = -0.2 + (-0.9 * up) * Math.max(0, Math.sin(t * 2)); P.flippers[1].rotation.z = 0.2 + 0.9 * up * Math.max(0, Math.sin(t * 2));
    P.g.rotation.z = 0.05 * Math.sin(t * 1.6) * up;
  } }));

  window.X3G_REWARDS = ['rw-gem', 'rw-gems', 'rw-ai', 'rw-calendar', 'rw-freeze', 'rw-upgrade', 'rw-crown', 'rw-x2', 'rw-book', 'rw-cert', 'rw-mystery', 'rw-moon', 'rw-tag', 'rw-ticket', 'rw-flame', 'rw-trophy', 'rw-penguin', 'rw-chest', 'rw-coin', 'rw-wheel'];
  window.X3G_GAMES = ['gm-stack', 'gm-pegs', 'gm-2048', 'gm-cards', 'gm-lights', 'gm-flood', 'gm-echo', 'gm-tubes', 'gm-slide', 'gm-code'];
  window.X3G_PENGUIN = penguin;
})();
