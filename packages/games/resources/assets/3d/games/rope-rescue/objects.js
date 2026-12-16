/* =====================================================================================================
 * assets/3d/games/rope-rescue/objects.js — the cast and props of Rope Rescue, as glossy animated 3D objects.
 * Same contract as every other object (assets/3d/engine/explainer-gl.js):
 *   X3G.def(id, { name, group, dur, emotion, fit, yaw, sway, build(K) → { root, update(t, p) } })
 * Ids carry the game folder ("rope-rescue/hero"), so burp/core/obj3d.js loads this file only when the game needs it.
 *   rope-rescue/hero        Tied Tim        the hero, wrapped in blue rope coils, kicking his legs
 *   rope-rescue/guard       Agent Grump     the guard in a black suit and mirror sunglasses
 *   rope-rescue/friend      Pip             the friend in the cage, waving for help
 *   rope-rescue/kettlebell  Ten-Ton Tilly   the black kettlebell with a gold band that knocks the guard out
 *   rope-rescue/saw         Buzz            the spinning saw blade with a red hub
 * Built with docs/3d/how_to_produce_awesome_best_animated_3d_glossy_objects_icons.md: big readable silhouettes,
 * clearcoat gloss, one accent colour per object, eyes with a glint, an emotion that reads in under a second.
 * ===================================================================================================== */
(function () {
  if (window.X3G_ROPE_RESCUE) return; window.X3G_ROPE_RESCUE = true;
  const X = window.X3G = window.X3G || { defs: {}, order: [] };
  X.defs = X.defs || {}; X.order = X.order || [];
  const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
  const PI = Math.PI, TAU = PI * 2;
  const sphere = (T, r, ws = 48, hs = 32) => new T.SphereGeometry(r, ws, hs);
  const capsule = (T, r, len) => new T.CapsuleGeometry(r, len, 10, 28);
  // Big glossy cartoon eyes: white, coloured iris, pupil and a glint, looking slightly forward.
  function eyes(K, x, y, z, r, iris) {
    const { T, M } = K, white = M.gloss(0xffffff, { roughness: 0.12 }), ir = M.gloss(iris, { roughness: 0.15 }), pu = M.gloss(0x0b1220, { roughness: 0.1 }), gl = M.emit(0xffffff, 1.6, 0xffffff);
    const one = (s) => K.grp('eye-' + (s < 0 ? 'l' : 'r'), [
      K.mesh(sphere(T, r, 32, 24), white, 'eye-white', null, null, [1, 1.15, 0.6]),
      K.mesh(new T.CircleGeometry(r * 0.62, 32), ir, 'iris', [0, -r * 0.05, r * 0.6 + 0.001]),
      K.mesh(new T.CircleGeometry(r * 0.3, 24), pu, 'pupil', [0, -r * 0.05, r * 0.6 + 0.002]),
      K.mesh(new T.CircleGeometry(r * 0.13, 16), gl, 'glint', [-r * 0.22, r * 0.2, r * 0.6 + 0.003]),
    ], [x * s, y, z]);
    return K.grp('eyes', [one(-1), one(1)]);
  }
  function cheeks(K, x, y, z, r) { const { T, M } = K, m = M.matte(0xff8fa0, 0.6, { transparent: true, opacity: 0.55 }); return K.grp('cheeks', [-1, 1].map((s) => K.mesh(new T.CircleGeometry(r, 24), m, 'cheek', [x * s, y, z], [0, s * 0.35, 0]))); }
  // A head: skin sphere, eyes, cheeks and a mouth; hair is added by each character.
  function head(K, o) {
    const { T, M } = K, skin = M.gloss(o.skin || 0xffd3ae, { roughness: 0.42, clearcoat: 0.4 });
    const ball = K.mesh(sphere(T, o.r), skin, 'head');
    const mouth = o.mouth === 'o' ? K.mesh(new T.TorusGeometry(o.r * 0.1, o.r * 0.035, 12, 32), M.gloss(0x7a2e2a), 'mouth', [0, -o.r * 0.42, o.r * 0.9], [0, 0, 0], [1, 1.25, 1])
      : K.mesh(new T.TorusGeometry(o.r * 0.22, o.r * 0.035, 12, 32, PI * 0.8), M.gloss(0x7a2e2a), 'mouth', [0, -o.r * 0.32, o.r * 0.93], [0, 0, PI * 1.1]);
    return K.grp('head-group', [ball, eyes(K, o.r * 0.38, o.r * 0.06, o.r * 0.78, o.r * 0.24, o.iris || 0x2e7bff), cheeks(K, o.r * 0.62, -o.r * 0.28, o.r * 0.8, o.r * 0.15), mouth]);
  }
  const limb = (K, r, len, mat, name, p, rot) => K.mesh(capsule(K.T, r, len), mat, name, p, rot);

  def('rope-rescue/hero', { name: 'Tied Tim', group: 'rope-rescue', dur: 2.2, emotion: 'kicks his legs and wriggles in the ropes', fit: [0.3, 0.25, 0.1], yaw: -0.2, sway: 0.3, build(K) {
    const { T, M, E } = K, shirt = M.gloss(0xffb020, { roughness: 0.35 }), jeans = M.gloss(0x2f6fd6, { roughness: 0.4 }), shoe = M.gloss(0xffffff, { roughness: 0.25 }), rope = M.gloss(0x2ea8f2, { roughness: 0.22 }), hair = M.gloss(0x6b3f1f, { roughness: 0.32 });
    const torso = K.mesh(capsule(T, 0.075, 0.08), shirt, 'shirt', [0, 0.2, 0]);
    const coils = K.grp('rope-coils', [0.16, 0.205, 0.25].map((y, i) => K.mesh(new T.TorusGeometry(0.082, 0.016, 16, 64), rope, 'coil', [0, y, 0], [PI / 2 + (i - 1) * 0.08, 0, (i - 1) * 0.1])));
    const legL = K.grp('leg-l', [limb(K, 0.03, 0.08, jeans, 'jeans', [0, -0.05, 0]), K.mesh(K.box(0.06, 0.035, 0.08, 0.015), shoe, 'sneaker', [0, -0.11, 0.015])], [-0.035, 0.11, 0]);
    const legR = K.grp('leg-r', [limb(K, 0.03, 0.08, jeans, 'jeans', [0, -0.05, 0]), K.mesh(K.box(0.06, 0.035, 0.08, 0.015), shoe, 'sneaker', [0, -0.11, 0.015])], [0.035, 0.11, 0]);
    const h = head(K, { r: 0.11, mouth: 'o' });
    const cap = K.mesh(new T.SphereGeometry(0.114, 48, 24, 0, TAU, 0, PI * 0.48), hair, 'hair', [0, 0.012, -0.004], [-0.25, 0, 0]);
    const fringe = K.mesh(sphere(T, 0.045), hair, 'fringe', [-0.035, 0.085, 0.07], null, [1.4, 0.6, 0.8]);
    const headG = K.grp('head', [h, cap, fringe], [0, 0.39, 0]);
    const knot = K.mesh(new T.TorusKnotGeometry(0.02, 0.008, 64, 12), rope, 'knot', [0.07, 0.2, 0.05]);
    const body = K.grp('body', [torso, coils, knot, legL, legR, headG]);
    return { root: K.grp('rope-rescue/hero', [body]), update(t, p) {
      const k = Math.sin(t * 7) * (0.25 + 0.3 * E.out(K.seg(p, 0, 0.3)) * (1 - K.seg(p, 0.7, 1)));
      legL.rotation.x = k; legR.rotation.x = -k;
      body.rotation.z = Math.sin(t * 2.4) * 0.06 + Math.sin(PI * p) * 0.12 * Math.sin(t * 12);
      headG.rotation.z = Math.sin(t * 3.1 + 1) * 0.07; headG.position.y = 0.39 + Math.abs(Math.sin(t * 7)) * 0.006;
    } };
  } });

  def('rope-rescue/guard', { name: 'Agent Grump', group: 'rope-rescue', dur: 2, emotion: 'adjusts his sunglasses with a smug bob', fit: [0.3, 0.25, 0.1], yaw: 0.25, sway: 0.25, build(K) {
    const { T, M, E } = K, suit = M.gloss(0x22252f, { roughness: 0.3 }), white = M.gloss(0xffffff, { roughness: 0.3 }), tie = M.gloss(0xd6333b, { roughness: 0.25 }), shades = M.gloss(0x07080b, { roughness: 0.04, metalness: 0.4 }), hair = M.gloss(0x14151b, { roughness: 0.25 });
    const torso = K.mesh(K.box(0.18, 0.2, 0.12, 0.05), suit, 'jacket', [0, 0.2, 0]);
    const shirtV = K.mesh(K.ext(K.path('M -0.035 0.05 L 0.035 0.05 L 0 -0.05 Z'), 0.01, 0.002), white, 'shirt', [0, 0.25, 0.062]);
    const tieM = K.mesh(K.ext(K.path('M -0.012 0.04 L 0.012 0.04 L 0.018 -0.04 L 0 -0.06 L -0.018 -0.04 Z'), 0.012, 0.003), tie, 'tie', [0, 0.235, 0.068]);
    const arms = [-1, 1].map((s) => limb(K, 0.032, 0.11, suit, 'arm', [s * 0.11, 0.2, 0], [0, 0, s * 0.18]));
    const legs = [-1, 1].map((s) => K.grp('leg', [limb(K, 0.034, 0.08, suit, 'trousers', [0, -0.04, 0]), K.mesh(K.box(0.065, 0.032, 0.09, 0.014), M.gloss(0x0d0e12, { roughness: 0.15 }), 'shoe', [0, -0.1, 0.012])], [s * 0.045, 0.1, 0]));
    const h = head(K, { r: 0.1, skin: 0xf1c7a0, mouth: 'smirk' });
    const lenses = K.grp('sunglasses', [-1, 1].map((s) => K.mesh(K.box(0.07, 0.045, 0.02, 0.014), shades, 'lens', [s * 0.042, 0.01, 0.095])).concat([K.mesh(K.box(0.03, 0.01, 0.012, 0.004), shades, 'bridge', [0, 0.018, 0.098])]));
    const slick = K.mesh(new T.SphereGeometry(0.104, 48, 24, 0, TAU, 0, PI * 0.42), hair, 'hair', [0, 0.006, -0.006], [-0.3, 0, 0]);
    const headG = K.grp('head', [h, slick, lenses], [0, 0.39, 0]);
    const glint = K.star(0xffffff, 0.09, 0); glint.position.set(0.06, 0.41, 0.12);
    return { root: K.grp('rope-rescue/guard', [torso, shirtV, tieM, ...arms, ...legs, headG, glint]), update(t, p) {
      const b = E.out(K.seg(p, 0, 0.4)) * (1 - E.io(K.seg(p, 0.6, 1)));
      lenses.position.y = 0.03 * b; headG.rotation.x = -0.12 * b + Math.sin(t * 1.6) * 0.02; headG.position.y = 0.39 + Math.sin(t * 2.2) * 0.004;
      glint.material.opacity = Math.max(0, Math.sin(PI * K.seg(p, 0.3, 0.7))); glint.scale.setScalar(0.06 + 0.06 * glint.material.opacity);
    } };
  } });

  def('rope-rescue/friend', { name: 'Pip', group: 'rope-rescue', dur: 2, emotion: 'waves both arms for help', fit: [0.3, 0.24, 0.1], yaw: -0.25, sway: 0.3, build(K) {
    const { T, M, E } = K, top = M.gloss(0xff6fb5, { roughness: 0.3 }), dots = M.gloss(0xffe066, { roughness: 0.3 }), pants = M.gloss(0x7a4cc7, { roughness: 0.35 }), skin = M.gloss(0xffd3ae, { roughness: 0.42, clearcoat: 0.4 }), hair = M.gloss(0xd5772e, { roughness: 0.3 });
    const torso = K.mesh(capsule(T, 0.07, 0.07), top, 'top', [0, 0.19, 0]);
    const dot = [[-0.03, 0.2], [0.035, 0.17], [0.01, 0.23]].map((d) => K.mesh(sphere(T, 0.013, 16, 12), dots, 'dot', [d[0], d[1], 0.068], null, [1, 1, 0.4]));
    const legs = [-1, 1].map((s) => limb(K, 0.028, 0.07, pants, 'leg', [s * 0.032, 0.06, 0]));
    const armL = K.grp('arm-l', [limb(K, 0.022, 0.09, skin, 'arm', [0, 0.06, 0])], [-0.075, 0.24, 0]), armR = K.grp('arm-r', [limb(K, 0.022, 0.09, skin, 'arm', [0, 0.06, 0])], [0.075, 0.24, 0]);
    const h = head(K, { r: 0.1, mouth: 'o', iris: 0x22b861 });
    const cap = K.mesh(new T.SphereGeometry(0.104, 48, 24, 0, TAU, 0, PI * 0.46), hair, 'hair', [0, 0.008, -0.004], [-0.2, 0, 0]);
    const tails = [-1, 1].map((s) => K.mesh(sphere(T, 0.045), hair, 'pigtail', [s * 0.11, 0.0, -0.02]));
    const headG = K.grp('head', [h, cap, ...tails], [0, 0.36, 0]);
    return { root: K.grp('rope-rescue/friend', [torso, ...dot, ...legs, armL, armR, headG]), update(t, p) {
      const wave = 0.5 + 0.5 * E.out(K.seg(p, 0, 0.25)) * (1 - K.seg(p, 0.8, 1));
      armL.rotation.z = 2.4 * wave + Math.sin(t * 10) * 0.35 * wave; armR.rotation.z = -2.4 * wave - Math.sin(t * 10 + 1) * 0.35 * wave;
      headG.rotation.z = Math.sin(t * 5) * 0.08; tails.forEach((m, i) => { m.position.y = Math.sin(t * 9 + i) * 0.01; });
    } };
  } });

  def('rope-rescue/kettlebell', { name: 'Ten-Ton Tilly', group: 'rope-rescue', dur: 1.8, emotion: 'drops, squashes and settles with a thud', fit: [0.24, 0.15, 0.12], yaw: -0.35, sway: 0.25, build(K) {
    const { T, M, E } = K, iron = M.gloss(0x1b1d24, { roughness: 0.22, metalness: 0.35 }), gold = M.metal(0xf2c14e, 0.18);
    const bell = K.mesh(K.lathe([0, 0, 0.1, 0.004, 0.14, 0.04, 0.15, 0.1, 0.135, 0.16, 0.09, 0.2, 0, 0.205], 72, 40), iron, 'bell');
    const handle = K.mesh(new T.TorusGeometry(0.085, 0.022, 20, 64, PI), iron, 'handle', [0, 0.2, 0]);
    const posts = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.022, 0.026, 0.04, 24), iron, 'post', [s * 0.085, 0.2, 0]));
    const band = K.mesh(new T.TorusGeometry(0.149, 0.01, 16, 96), gold, 'gold-band', [0, 0.095, 0], [PI / 2, 0, 0]);
    const plate = K.mesh(K.box(0.09, 0.05, 0.012, 0.01), gold, 'plate', [0, 0.1, 0.146]);
    const body = K.grp('kettlebell', [bell, handle, ...posts, band, plate]);
    return { root: K.grp('rope-rescue/kettlebell', [body]), update(t, p) {
      const fall = K.seg(p, 0, 0.35), land = K.seg(p, 0.35, 0.75);
      body.position.y = 0.12 * (1 - E.in(fall)) + 0.02 * Math.sin(PI * land) * (1 - land);
      const s = 1 - 0.18 * Math.sin(PI * land) * (1 - land * 0.6); body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      body.rotation.y = Math.sin(t * 0.8) * 0.15;
    } };
  } });

  def('rope-rescue/saw', { name: 'Buzz', group: 'rope-rescue', dur: 1.6, emotion: 'spins up with a hum', fit: [0.2, 0.18, 0.05], yaw: -0.25, sway: 0.2, build(K) {
    const { T, M, E } = K, steel = M.metal(0xd7dce6, 0.14), dark = M.metal(0x8a92a6, 0.25), red = M.gloss(0xe5484d, { roughness: 0.2 });
    const blade = K.mesh(K.ext(K.gearShape(28, 0.15, 0.035, 0.03), 0.014, 0.003), steel, 'blade');
    const ring = K.mesh(new T.TorusGeometry(0.1, 0.004, 10, 96), dark, 'groove', [0, 0, 0.008]);
    const hub = K.mesh(new T.CylinderGeometry(0.045, 0.045, 0.03, 40), red, 'hub', [0, 0, 0], [PI / 2, 0, 0]);
    const bolts = [0, 1, 2, 3, 4].map((i) => K.mesh(new T.CylinderGeometry(0.008, 0.008, 0.034, 16), dark, 'bolt', [Math.cos(i / 5 * TAU) * 0.028, Math.sin(i / 5 * TAU) * 0.028, 0], [PI / 2, 0, 0]));
    const disc = K.grp('saw', [blade, ring, hub, ...bolts], [0, 0.18, 0]);
    return { root: K.grp('rope-rescue/saw', [disc]), update(t, p) { disc.rotation.z = -(t * 3 + E.io(p) * TAU * 2); } };
  } });
})();
