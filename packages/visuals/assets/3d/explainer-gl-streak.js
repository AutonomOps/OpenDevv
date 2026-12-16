/* explainer-gl-streak.js — the 365 streak characters (st-001 … st-365) for Streak.dc.html, the daily streak popup and
 * "365 Streak Characters.dc.html". Same contract as explainer-gl.js (X3G.def). Every day is a glossy creature built from
 * one parametric rig: twelve species take turns day by day, the chapter of the year decides what they hold (a pen on
 * day 1, a job offer in October, a halo in the last month), and the "good parts" pile up as the streak grows: a scarf
 * from day 7, a badge from day 14, a cape from day 50, a medal from day 100, an aura from day 200, a crown from day 300,
 * shinier materials every quarter, and a pedestal on milestone days. window.X3G_STREAK.spec(day) describes any day. */
(function () {
  if (window.X3G_STREAK) return;
  const X = window.X3G = window.X3G || { defs: {}, order: [] };
  X.defs = X.defs || {}; X.order = X.order || [];
  const def = (id, s) => { if (X.def) X.def(id, s); else { X.defs[id] = s; if (X.order.indexOf(id) < 0) X.order.push(id); } };
  const PI = Math.PI, TAU = PI * 2, FNT = "'Unbounded', 'Arial Black', system-ui, sans-serif";
  const pad3 = (n) => String(n).padStart(3, '0');

  const SPECIES = [
    { id: 'penguin', name: 'Penguin', egg: true, main: 0x22306e, belly: 0xf8f6f1, acc: 0xff9a2f, face: 'beak', arms: 'flipper', feet: 'bird' },
    { id: 'owl', name: 'Owl', egg: true, main: 0x8a5a3c, belly: 0xf3e3c4, acc: 0xffb84d, face: 'owl', ears: 'tufts', arms: 'wing', feet: 'bird', eyeK: 1.18 },
    { id: 'fox', name: 'Fox', main: 0xf07a2a, belly: 0xfff4e6, acc: 0x2b1d14, inner: 0xfff4e6, face: 'snout', ears: 'pointy', arms: 'paw', feet: 'paw', tail: 'fluffy' },
    { id: 'cat', name: 'Cat', main: 0x8c9bb5, belly: 0xf4f6fb, acc: 0xf4a6b8, inner: 0xf4a6b8, face: 'cat', ears: 'pointy', arms: 'paw', feet: 'paw', tail: 'thin' },
    { id: 'bunny', name: 'Bunny', main: 0xf4f1ec, belly: 0xffffff, acc: 0xf7a8c0, inner: 0xf7a8c0, face: 'bunny', ears: 'long', arms: 'paw', feet: 'paw', tail: 'cotton' },
    { id: 'panda', name: 'Panda', main: 0xf7f5f0, belly: 0xffffff, acc: 0x1d1d24, limb: 0x1d1d24, face: 'muzzle', ears: 'round', arms: 'paw', feet: 'paw', tail: 'nub', patches: true },
    { id: 'frog', name: 'Frog', egg: true, main: 0x4fbf5a, belly: 0xd8f5b0, acc: 0x2f8a3a, face: 'frog', arms: 'paw', feet: 'frog', topEyes: true },
    { id: 'bear', name: 'Bear', main: 0x9a6a43, belly: 0xe8c9a0, acc: 0x2a1a10, inner: 0xe8c9a0, face: 'muzzle', ears: 'round', arms: 'paw', feet: 'paw', tail: 'nub' },
    { id: 'chick', name: 'Chick', egg: true, main: 0xffd23f, belly: 0xfff1a8, acc: 0xff8a1f, face: 'beak', ears: 'tuft', arms: 'wing', feet: 'bird' },
    { id: 'axolotl', name: 'Axolotl', main: 0xff9ec4, belly: 0xffd6e7, acc: 0xe04f8f, face: 'smile', ears: 'gills', arms: 'paw', feet: 'paw', tail: 'flat' },
    { id: 'dragon', name: 'Dragon', main: 0x2fbf9f, belly: 0xfff0b3, acc: 0xfff1d6, face: 'dragon', ears: 'horns', arms: 'paw', feet: 'paw', tail: 'spiky', wing: 0x1f8f77 },
    { id: 'koala', name: 'Koala', main: 0x9aa4b1, belly: 0xe9edf2, acc: 0x23262e, inner: 0xf4f6fa, face: 'koala', ears: 'fluffy', arms: 'paw', feet: 'paw', tail: 'nub' },
  ];
  const CHAPTERS = [
    { from: 1, to: 30, title: 'First steps', adj: 'Hatchling', props: ['pen', 'pencil', 'notebook', 'book'], blurb: 'A pen and a blank page. The habit starts here.' },
    { from: 31, to: 60, title: 'Bookworm', adj: 'Bookworm', props: ['openbook', 'glasses', 'mug', 'notebook'], blurb: 'Reading every day: patterns, proofs and plenty of coffee.' },
    { from: 61, to: 90, title: 'First code', adj: 'Coder', props: ['laptop', 'headphones', 'tablet', 'mug'], blurb: 'Laptops open, headphones on, answers running.' },
    { from: 91, to: 120, title: 'Pattern hunter', adj: 'Sharp', props: ['magnifier', 'puzzle', 'bulb', 'tablet'], blurb: 'Spotting the trick behind each question.' },
    { from: 121, to: 150, title: 'Power-up', adj: 'Charged', props: ['bolt', 'laser', 'wand', 'rocket'], blurb: 'Laser focus. Literally.' },
    { from: 151, to: 180, title: 'Half-year hero', adj: 'Heroic', props: ['shield', 'medal', 'laser', 'trophy'], blurb: 'Six months in. Capes are earned, not bought.' },
    { from: 181, to: 210, title: 'Interview ready', adj: 'Ready', props: ['briefcase', 'laptop', 'glasses', 'mug'], blurb: 'Suited up for the real rounds.' },
    { from: 211, to: 240, title: 'Mock rounds', adj: 'Battle-tested', props: ['trophy', 'headphones', 'bolt', 'medal'], blurb: 'Mock after mock, each one calmer.' },
    { from: 241, to: 270, title: 'Certified', adj: 'Certified', props: ['cert', 'gradcap', 'medal', 'openbook'], blurb: 'Certificates on the wall, caps in the air.' },
    { from: 271, to: 300, title: 'Offer season', adj: 'Hired', props: ['offer', 'briefcase', 'cert', 'trophy'], blurb: 'The envelopes start arriving.' },
    { from: 301, to: 330, title: 'Promoted', adj: 'Promoted', props: ['crown', 'rocket', 'shield', 'offer'], blurb: 'New title, same daily habit.' },
    { from: 331, to: 365, title: 'Legend', adj: 'Legendary', props: ['halo', 'wings', 'trophy', 'crown'], blurb: 'A full year. Gold, wings and a halo.' },
  ];
  const MILES = [7, 14, 21, 30, 50, 60, 75, 90, 100, 120, 150, 180, 200, 250, 300, 330, 365];
  const PAL = [0xd93a2b, 0x3d5afe, 0xf2b705, 0x22a06b, 0xa855f7, 0xff5c8a, 0x14a3a0, 0xff8a3d];
  const PHRASE = { pen: 'with a pen', pencil: 'with a pencil', notebook: 'with a notebook', book: 'with a book', openbook: 'reading a book', glasses: 'in reading glasses', mug: 'with a coffee', magnifier: 'with a magnifier', laptop: 'on a laptop', headphones: 'in headphones', tablet: 'with a code tablet', bulb: 'with a bright idea', puzzle: 'with a puzzle piece', rocket: 'with a rocket', bolt: 'with a lightning bolt', laser: 'with laser eyes', wand: 'with a star wand', shield: 'with a shield', medal: 'with a medal', trophy: 'holding a trophy', briefcase: 'with a briefcase', cert: 'with a certificate', gradcap: 'in a graduation cap', offer: 'with a job offer', crown: 'wearing a crown', halo: 'with a halo', wings: 'with golden wings' };
  const ACT = { pen: 'writes a line', pencil: 'sketches', notebook: 'flips the notebook open', book: 'lifts the book', openbook: 'turns a page', glasses: 'adjusts the glasses', mug: 'sips the coffee', magnifier: 'scans for the pattern', laptop: 'types fast', headphones: 'nods to the beat', tablet: 'scrolls the code', bulb: 'lights up an idea', puzzle: 'snaps the piece in', rocket: 'launches the rocket', bolt: 'crackles with lightning', laser: 'fires laser eyes', wand: 'waves the wand', shield: 'raises the shield', medal: 'shows off the medal', trophy: 'raises the trophy', briefcase: 'swings the briefcase', cert: 'unrolls the certificate', gradcap: 'tips the cap', offer: 'opens the job offer', crown: 'sparkles', halo: 'glows', wings: 'spreads golden wings' };

  function spec(day) {
    day = Math.max(1, Math.min(365, day | 0));
    const S = day === 365 ? SPECIES[0] : SPECIES[(day - 1) % 12];
    const ci = CHAPTERS.findIndex((c) => day >= c.from && day <= c.to), C = CHAPTERS[ci], k = day - C.from;
    const prop = day === 365 ? 'trophy' : C.props[(k + Math.floor(k / 12)) % C.props.length];
    const tier = day === 365 ? 6 : day >= 330 ? 5 : day >= 270 ? 4 : day >= 180 ? 3 : day >= 90 ? 2 : day >= 30 ? 1 : 0;
    const worn = { glasses: 'eyes', laser: 'eyes', headphones: 'head', gradcap: 'head', crown: 'head', halo: 'float', bulb: 'float', bolt: 'float', wings: 'back', medal: 'neck', laptop: 'front' }[prop] || 'hand';
    const x = { scarf: day >= 7 && day < 100 && worn !== 'neck', badge: day >= 14 && worn !== 'neck', cape: day >= 50 && prop !== 'wings', medal: day >= 100 && worn !== 'neck', aura: day >= 200, crown: day >= 300 && worn !== 'head' && prop !== 'halo', halo: day === 365, wings: day === 365 };
    const mile = MILES.indexOf(day) >= 0;
    const name = `${C.adj} ${S.name.toLowerCase()} ${PHRASE[prop]}`;
    return { day, id: 'st-' + pad3(day), species: S, chapter: C, chapterIndex: ci, prop, worn, tier, x, mile, accent: PAL[(day * 5) % PAL.length], name, emotion: (mile ? `celebrates day ${day}, ` : '') + ACT[prop], tierName: ['Soft gloss', 'Gloss', 'Pearl', 'Metal trim', 'Gold trim', 'Crystal', 'Legend gold'][tier] };
  }

  // ───────────── materials ─────────────
  function mats(K, sp) {
    const { M, T } = K, S = sp.species, t = sp.tier, rough = [0.42, 0.26, 0.2, 0.18, 0.16, 0.12, 0.1][t];
    const extra = Object.assign(t >= 2 ? { sheen: 0.5, sheenColor: new T.Color(0xffffff), sheenRoughness: 0.4 } : {}, t >= 5 ? { iridescence: 0.4, iridescenceIOR: 1.45 } : {});
    const g = (c, o) => M.gloss(c, Object.assign({ roughness: rough, clearcoat: t >= 1 ? 1 : 0.45 }, extra, o));
    return {
      main: g(S.main), belly: g(S.belly, { roughness: rough + 0.08 }), acc: g(S.acc), inner: g(S.inner || S.belly), limb: S.limb ? g(S.limb) : null,
      dark: M.gloss(0x12142a, { roughness: 0.06 }), white: M.gloss(0xffffff, { roughness: 0.18 }), glint: M.basic(0xffffff), pink: g(0xff9fb4, { roughness: 0.5 }),
      gold: M.metal(0xf2c14e, t >= 4 ? 0.1 : 0.2), silver: M.metal(0xd7dde6, 0.18), accent: g(sp.accent), accentM: t >= 3 ? M.metal(sp.accent, 0.24) : g(sp.accent),
      ivory: M.gloss(0xf6efe1, { roughness: 0.4, clearcoat: 0.3 }), leather: M.gloss(0x6b3f22, { roughness: 0.32 }), glass: M.gloss(0xdff6ff, { transparent: true, opacity: 0.35, roughness: 0.04, depthWrite: false }),
    };
  }
  const sph = (K, r, m, n, p, s) => K.mesh(new K.T.SphereGeometry(r, 30, 20), m, n, p, null, s);
  const starShape = (T, ro, ri, n = 5) => { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = PI / 2 + (i * PI) / n; if (i) s.lineTo(r * Math.cos(a), r * Math.sin(a)); else s.moveTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath(); return s; };
  const codeTex = (K, seed) => K.canvasTex(128, 160, (g, w, h) => { g.fillStyle = '#0B1030'; g.fillRect(0, 0, w, h); const r = K.rng(seed), cs = ['#7CF7FF', '#C084FC', '#FFD872', '#5BE3B0', '#FF8A7E']; for (let i = 0; i < 12; i++) { let x = 10 + Math.floor(r() * 3) * 10; const y = 12 + i * 12; for (let j = 0; j < 3; j++) { const ww = 10 + r() * 30; g.fillStyle = cs[Math.floor(r() * cs.length)]; g.fillRect(x, y, ww, 5); x += ww + 6; if (x > w - 20) break; } } });

  // ───────────── the creature rig ─────────────
  function creature(K, sp, m) {
    const { T } = K, S = sp.species, egg = !!S.egg, root = K.grp('creature');
    const A = egg ? { hc: [0, 0.37, 0], top: 0.13, eye: [0.062, 0.012, 0.163], beakZ: 0.205, neck: 0.3, neckR: 0.165, chest: [0, 0.23, 0.19], back: -0.17, arm: 0.19, armY: 0.3 }
      : { hc: [0, 0.41, 0], top: 0.155, eye: [0.058, 0.016, 0.128], beakZ: 0.16, neck: 0.29, neckR: 0.118, chest: [0, 0.19, 0.145], back: -0.13, arm: 0.13, armY: 0.25 };
    const limb = m.limb || m.main;
    if (egg) root.add(sph(K, 0.2, m.main, 'body', [0, 0.25, 0], [1, 1.18, 0.95]), sph(K, 0.158, m.belly, 'belly', [0, 0.215, 0.068], [1, 1.1, 0.78]));
    else root.add(sph(K, 0.15, m.main, 'body', [0, 0.17, 0], [1, 1.08, 0.94]), sph(K, 0.118, m.belly, 'belly', [0, 0.165, 0.052], [1, 1.05, 0.75]));
    const head = K.grp('head', [], A.hc); root.add(head);
    if (!egg) head.add(sph(K, 0.155, m.main, 'head', [0, 0, 0], [1.06, 0.98, 0.98]));
    // eyes
    const ek = S.eyeK || 1, eyes = [];
    const eye = () => K.grp('eye', [K.mesh(new T.SphereGeometry(0.042 * ek, 24, 16), m.white, 'eye-white', null, null, [1, 1.1, 0.8]), K.mesh(new T.SphereGeometry(0.026 * ek, 20, 14), m.dark, 'pupil', [0, -0.003, 0.022 * ek]), K.mesh(new T.SphereGeometry(0.0095 * ek, 10, 8), m.glint, 'glint', [0.011 * ek, 0.012 * ek, 0.045 * ek]), K.mesh(new T.SphereGeometry(0.005 * ek, 8, 6), m.glint, 'glint', [-0.01 * ek, -0.012 * ek, 0.045 * ek])]);
    [-1, 1].forEach((s) => {
      const e = eye();
      if (S.topEyes) { e.position.set(s * 0.075, 0.115, 0.085); head.add(sph(K, 0.052, m.main, 'eye-bulge', [s * 0.075, 0.105, 0.06])); }
      else e.position.set(s * A.eye[0], A.eye[1], A.eye[2]);
      head.add(e); eyes.push(e);
      if (S.patches) head.add(K.mesh(new T.SphereGeometry(0.045, 20, 14), m.limb, 'eye-patch', [s * A.eye[0] * 1.05, A.eye[1] - 0.004, A.eye[2] - 0.022], [0, 0, s * 0.55], [1, 1.35, 0.45]));
      if (S.face === 'owl') head.add(K.mesh(new T.SphereGeometry(0.07, 24, 16), m.belly, 'face-disc', [s * A.eye[0], A.eye[1], A.eye[2] - 0.03], null, [1, 1, 0.32]));
      head.add(K.mesh(new T.SphereGeometry(0.018, 14, 10), m.pink, 'cheek', [s * (A.eye[0] + 0.045), A.eye[1] - 0.05, A.eye[2] - 0.01], null, [1, 0.6, 0.4]));
    });
    // face
    const f = S.face, bz = A.beakZ;
    if (f === 'beak' || f === 'owl') { head.add(K.mesh(new T.ConeGeometry(f === 'owl' ? 0.026 : 0.034, f === 'owl' ? 0.055 : 0.07, 20), m.acc, 'beak', [0, -0.045, bz], [PI / 2 + (f === 'owl' ? 0.45 : -0.1), 0, 0], [1, 1, 0.78])); if (f === 'beak') head.add(K.mesh(new T.ConeGeometry(0.025, 0.042, 18), m.acc, 'beak-low', [0, -0.066, bz - 0.01], [PI / 2 + 0.3, 0, 0], [1, 1, 0.7])); }
    if (f === 'snout') head.add(K.mesh(new T.ConeGeometry(0.058, 0.12, 24), m.main, 'snout', [0, -0.04, 0.16], [PI / 2, 0, 0], [1, 1, 0.85]), sph(K, 0.045, m.belly, 'snout-white', [0, -0.06, 0.15], [1, 0.7, 1.1]), sph(K, 0.017, m.dark, 'nose', [0, -0.04, 0.22]));
    if (f === 'cat' || f === 'bunny') { head.add(sph(K, 0.016, m.pink, 'nose', [0, -0.022, 0.152], [1.2, 0.8, 0.8])); if (f === 'bunny') head.add(K.mesh(K.box(0.024, 0.022, 0.008, 0.003), m.white, 'teeth', [0, -0.052, 0.144])); if (f === 'cat') [-1, 1].forEach((s) => { for (let j = 0; j < 3; j++) head.add(K.mesh(new T.CylinderGeometry(0.0018, 0.0018, 0.09, 6), m.dark, 'whisker', [s * 0.085, -0.03 + (j - 1) * 0.014, 0.135], [0, 0, PI / 2 + s * (j - 1) * 0.18])); }); }
    if (f === 'muzzle') head.add(sph(K, 0.06, m.belly, 'muzzle', [0, -0.045, 0.122], [1.2, 0.85, 0.8]), sph(K, 0.022, m.dark, 'nose', [0, -0.026, 0.172], [1.3, 0.85, 0.9]));
    if (f === 'koala') head.add(sph(K, 0.036, m.dark, 'nose', [0, -0.03, 0.158], [0.85, 1.25, 0.8]));
    if (f === 'frog' || f === 'smile') head.add(K.mesh(new T.TorusGeometry(f === 'frog' ? 0.07 : 0.035, 0.006, 8, 32, PI), m.dark, 'smile', [0, f === 'frog' ? -0.02 : -0.045, f === 'frog' ? 0.18 : 0.143], [0, 0, PI]));
    if (f === 'dragon') { head.add(sph(K, 0.06, m.main, 'snout', [0, -0.04, 0.13], [1.1, 0.8, 0.9])); [-1, 1].forEach((s) => head.add(sph(K, 0.008, m.dark, 'nostril', [s * 0.02, -0.03, 0.183]))); }
    // ears and head crests
    const E2 = S.ears;
    [-1, 1].forEach((s) => {
      if (E2 === 'pointy') head.add(K.mesh(new T.ConeGeometry(0.055, 0.11, 24), m.main, 'ear', [s * 0.09, 0.13, -0.01], [0, 0, -s * 0.35]), K.mesh(new T.ConeGeometry(0.032, 0.07, 20), m.inner, 'ear-inner', [s * 0.087, 0.124, 0.016], [0, 0, -s * 0.35]));
      if (E2 === 'long') head.add(K.mesh(new T.SphereGeometry(0.05, 22, 16), m.main, 'ear', [s * 0.055, 0.21, -0.01], [0, 0, -s * 0.18], [0.55, 2, 0.35]), K.mesh(new T.SphereGeometry(0.034, 18, 12), m.inner, 'ear-inner', [s * 0.055, 0.21, 0.008], [0, 0, -s * 0.18], [0.5, 1.8, 0.2]));
      if (E2 === 'round') head.add(sph(K, 0.048, S.limb ? m.limb : m.main, 'ear', [s * 0.105, 0.11, -0.01]), sph(K, 0.03, S.limb ? m.limb : m.inner, 'ear-inner', [s * 0.105, 0.11, 0.022], [1, 1, 0.4]));
      if (E2 === 'fluffy') head.add(sph(K, 0.075, m.main, 'ear', [s * 0.14, 0.08, -0.01], [1, 1, 0.6]), sph(K, 0.05, m.inner, 'ear-inner', [s * 0.14, 0.08, 0.025], [1, 1, 0.35]));
      if (E2 === 'tufts') head.add(K.mesh(new T.ConeGeometry(0.03, 0.08, 16), m.main, 'tuft', [s * 0.11, 0.115, 0.02], [0, 0, -s * 0.5]));
      if (E2 === 'gills') for (let j = 0; j < 3; j++) head.add(K.mesh(new T.SphereGeometry(0.022, 14, 10), m.acc, 'gill', [s * (0.15 + j * 0.004), 0.06 - j * 0.045, -0.01], [0, 0, -s * (1.0 - j * 0.45)], [0.6, 2.2, 0.6]));
      if (E2 === 'horns') head.add(K.mesh(new T.ConeGeometry(0.024, 0.09, 16), m.acc, 'horn', [s * 0.06, 0.15, -0.02], [-0.2, 0, -s * 0.25]));
    });
    if (E2 === 'tuft') for (let j = -1; j <= 1; j++) head.add(sph(K, 0.022, m.main, 'tuft', [j * 0.022, 0.135, 0.02 - Math.abs(j) * 0.01]));
    // arms: the right arm carries a hand group for held props
    const armMesh = () => S.arms === 'flipper' ? K.mesh(new T.SphereGeometry(0.068, 24, 16), m.main, 'flipper', [0.02, -0.075, 0], null, [0.42, 1.35, 0.8]) : S.arms === 'wing' ? K.mesh(new T.SphereGeometry(0.07, 22, 16), m.main, 'wing', [0.012, -0.06, 0], null, [0.38, 1.15, 0.85]) : K.mesh(new T.SphereGeometry(0.045, 22, 16), limb, 'paw', [0, -0.055, 0], null, [0.85, 1.35, 0.85]);
    const arms = [-1, 1].map((s) => { const pv = K.grp('arm', [armMesh()], [s * (egg && S.arms === 'paw' ? 0.19 : A.arm), A.armY, egg ? 0 : 0.02]); if (s < 0) pv.children[0].position.x *= -1; pv.rotation.z = s * 0.35; return pv; });
    const hand = K.grp('hand', [], [0, -0.12, 0.03]); arms[1].add(hand);
    root.add(...arms);
    // feet and tails
    [-1, 1].forEach((s) => {
      if (S.feet === 'bird') root.add(K.mesh(new T.SphereGeometry(0.062, 22, 14), m.acc, 'foot', [s * 0.075, 0.02, 0.07], null, [1.15, 0.42, 1.55]));
      else if (S.feet === 'frog') root.add(K.mesh(new T.SphereGeometry(0.06, 22, 14), m.acc, 'foot', [s * 0.09, 0.015, 0.07], null, [1.4, 0.35, 1.6]));
      else root.add(K.mesh(new T.SphereGeometry(0.05, 22, 14), limb, 'foot', [s * 0.07, 0.03, 0.06], null, [1, 0.65, 1.25]));
    });
    const tl = S.tail;
    if (tl === 'fluffy') root.add(K.mesh(new T.SphereGeometry(0.08, 24, 16), m.main, 'tail', [0.05, 0.14, -0.17], [0.7, 0.3, 0], [0.75, 0.75, 1.7]), sph(K, 0.046, m.belly, 'tail-tip', [0.08, 0.22, -0.26]));
    if (tl === 'thin') root.add(K.mesh(K.tube([[0, 0.1, -0.13], [0.05, 0.12, -0.2], [0.09, 0.22, -0.22], [0.07, 0.31, -0.18]], 0.016, 40, 10), m.main, 'tail'));
    if (tl === 'cotton') root.add(sph(K, 0.045, m.white, 'tail', [0, 0.1, -0.15]));
    if (tl === 'nub') root.add(sph(K, 0.03, limb, 'tail', [0, 0.1, -0.14]));
    if (tl === 'flat') root.add(K.mesh(new T.SphereGeometry(0.07, 22, 14), m.main, 'tail', [0, 0.12, -0.2], [0.3, 0, 0], [0.35, 0.7, 1.8]));
    if (tl === 'spiky') { root.add(K.mesh(new T.ConeGeometry(0.05, 0.22, 20), m.main, 'tail', [0, 0.09, -0.21], [-PI / 2 - 0.45, 0, 0])); for (let j = 0; j < 3; j++) root.add(K.mesh(new T.ConeGeometry(0.014, 0.035, 10), m.acc, 'spike', [0, 0.12 + j * 0.012, -0.16 - j * 0.045], [-0.4, 0, 0])); }
    if (S.wing) [-1, 1].forEach((s) => { const w = new T.Shape(); w.moveTo(0, 0); w.quadraticCurveTo(0.08, 0.1, 0.16, 0.08); w.lineTo(0.12, 0.03); w.lineTo(0.13, -0.01); w.lineTo(0.08, 0.0); w.lineTo(0.06, -0.04); w.closePath(); const wm = K.mesh(K.ext(w, 0.01, 0.003, 2, 12), K.M.gloss(S.wing, { roughness: 0.25, side: T.DoubleSide }), 'dragon-wing', [s * 0.1, 0.27, -0.11], [0, s > 0 ? -0.6 : 0.6 + PI, 0]); root.add(wm); });
    return { root, head, eyes, arms, hand, A, egg };
  }

  // ───────────── props (each: { g, where, act(t, p) }) ─────────────
  function prop(K, key, m, sp, A) {
    const { T, M } = K, act = { f: () => {} }, P = (g, where, f) => ({ g, where, act: f || (() => {}) });
    const sticker = (txt, w, h, color, size) => K.decal(K.label(txt, { w: 256, h: 128, size: size || 72, weight: 900, font: FNT, color }), w, h, 'label');
    switch (key) {
      case 'pen': { const g = K.grp('pen', [K.mesh(new T.CylinderGeometry(0.011, 0.011, 0.15, 16), m.accent, 'pen'), K.mesh(new T.ConeGeometry(0.011, 0.03, 16), m.silver, 'nib', [0, -0.09, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.0125, 0.0125, 0.032, 16), m.gold, 'cap', [0, 0.064, 0])]); g.rotation.z = 0.5; return P(g, 'hand', (t, p) => { g.rotation.z = 0.5 + 0.28 * Math.sin(t * 10) * K.bump(p, 0.2, 0.95); }); }
      case 'pencil': { const g = K.grp('pencil', [K.mesh(new T.CylinderGeometry(0.013, 0.013, 0.13, 6), M.gloss(0xffc83d, { roughness: 0.3 }), 'pencil'), K.mesh(new T.ConeGeometry(0.013, 0.03, 6), M.gloss(0xe8c9a0), 'wood', [0, -0.08, 0], [PI, 0, 0]), K.mesh(new T.ConeGeometry(0.004, 0.01, 8), m.dark, 'lead', [0, -0.093, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.0135, 0.0135, 0.014, 12), m.silver, 'band', [0, 0.07, 0]), K.mesh(new T.CylinderGeometry(0.013, 0.013, 0.016, 12), M.gloss(0xff9fb4), 'eraser', [0, 0.084, 0])]); g.rotation.z = 0.45; return P(g, 'hand', (t, p) => { g.rotation.z = 0.45 + 0.3 * Math.sin(t * 8) * K.bump(p, 0.2, 0.95); }); }
      case 'notebook': { const g = K.grp('notebook', [K.mesh(K.box(0.11, 0.14, 0.02, 0.006), m.accent, 'cover'), K.mesh(K.box(0.1, 0.13, 0.012, 0.003), m.ivory, 'pages', [0.004, 0, 0.006])]); for (let i = 0; i < 5; i++) g.add(K.mesh(new T.TorusGeometry(0.008, 0.0025, 6, 16), m.silver, 'ring', [-0.04 + i * 0.02, 0.072, 0], [0, PI / 2, 0])); g.rotation.x = 0.4; return P(g, 'hand', (t, p) => { g.rotation.y = 0.6 * Math.sin(PI * K.seg(p, 0.25, 0.75)); }); }
      case 'book': { const g = K.grp('book', [K.mesh(K.box(0.12, 0.16, 0.036, 0.008), m.accent, 'cover'), K.mesh(K.box(0.108, 0.148, 0.03, 0.004), m.ivory, 'pages', [0.008, 0, 0])]); g.rotation.set(0.5, -0.3, 0); return P(g, 'hand', (t, p) => { g.rotation.y = -0.3 + 0.8 * Math.sin(PI * K.seg(p, 0.25, 0.8)); }); }
      case 'openbook': { const L = K.grp('page-l', [K.mesh(K.box(0.09, 0.012, 0.12, 0.004), m.ivory, 'page')], [-0.045, 0, 0]), R = K.grp('page-r', [K.mesh(K.box(0.09, 0.012, 0.12, 0.004), m.ivory, 'page')], [0.045, 0, 0]); L.rotation.z = 0.25; R.rotation.z = -0.25; const flip = K.grp('flip', [K.mesh(new T.PlaneGeometry(0.085, 0.115), new T.MeshStandardMaterial({ color: 0xfbf6ea, side: T.DoubleSide, roughness: 0.6 }), 'flip-page', [0.043, 0, 0], [-PI / 2, 0, 0])], [0, 0.01, 0]); const cov = K.mesh(K.box(0.2, 0.008, 0.13, 0.004), m.accent, 'cover', [0, -0.008, 0]); const g = K.grp('openbook', [cov, L, R, flip]); g.rotation.x = 0.9; return P(g, 'hand', (t, p) => { flip.rotation.z = -PI * 0.85 * K.E.io(K.seg(((t * 0.5) % 1) * (p > 0 ? 1 : 0), 0.2, 0.7)); }); }
      case 'glasses': { const rim = M.metal(sp.tier >= 3 ? 0xf2c14e : 0x1d1a17, 0.25), g = K.grp('glasses', [K.mesh(new T.TorusGeometry(0.038, 0.006, 10, 32), rim, 'rim', [-0.06, 0, 0]), K.mesh(new T.TorusGeometry(0.038, 0.006, 10, 32), rim, 'rim', [0.06, 0, 0]), K.mesh(new T.CylinderGeometry(0.004, 0.004, 0.03, 8), rim, 'bridge', [0, 0.008, 0], [0, 0, PI / 2]), K.mesh(new T.CircleGeometry(0.036, 24), m.glass, 'lens', [-0.06, 0, -0.002]), K.mesh(new T.CircleGeometry(0.036, 24), m.glass, 'lens', [0.06, 0, -0.002])]); const sw = K.sweep(0xffffff, 0.08); g.add(sw); return P(g, 'eyes', (t, p) => { sw.at(K.seg(p, 0.4, 0.75), [-0.1, 0.03, 0.01], [0.1, -0.03, 0.01]); }); }
      case 'mug': { const steam = K.puff({ n: 5, c: 0xffffff, at: [0, 0.06, 0], w: 0.08, up: 0.18, size: 0.06, op: 0.4, life: 1.4 }); const g = K.grp('mug', [K.mesh(new T.CylinderGeometry(0.038, 0.034, 0.075, 28), m.accent, 'mug'), K.mesh(new T.TorusGeometry(0.022, 0.007, 10, 24, PI * 1.3), m.accent, 'handle', [0.04, 0, 0], [0, 0, -PI * 0.65]), K.mesh(new T.CylinderGeometry(0.033, 0.033, 0.004, 24), M.gloss(0x4a2a14, { roughness: 0.15 }), 'coffee', [0, 0.032, 0]), steam]); return P(g, 'hand', (t, p) => { steam.at(p > 0 ? (t % 1.4) : -1); }); }
      case 'magnifier': { const g = K.grp('magnifier', [K.mesh(new T.TorusGeometry(0.045, 0.008, 12, 40), sp.tier >= 3 ? m.gold : m.silver, 'ring'), K.mesh(new T.CircleGeometry(0.044, 32), m.glass, 'lens'), K.mesh(new T.CylinderGeometry(0.009, 0.011, 0.08, 14), m.dark, 'handle', [0, -0.085, 0])]); return P(g, 'hand', (t, p) => { g.rotation.z = 0.4 * Math.sin(t * 2.4) * K.bump(p, 0.15, 0.95); g.position.x = 0.03 * Math.sin(t * 2.4) * K.bump(p, 0.15, 0.95); }); }
      case 'laptop': { const tex = codeTex(K, sp.day), scr = K.grp('screen-pivot', [K.mesh(K.box(0.18, 0.12, 0.008, 0.004), m.silver, 'lid', [0, 0.06, 0]), K.mesh(new T.PlaneGeometry(0.165, 0.105), new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.3 }), 'display', [0, 0.06, 0.0045])], [0, 0.008, -0.055]); scr.rotation.x = -0.25; const g = K.grp('laptop', [K.mesh(K.box(0.18, 0.012, 0.12, 0.004), m.silver, 'base'), K.mesh(new T.PlaneGeometry(0.15, 0.07), M.gloss(0x2a3150, { roughness: 0.4 }), 'keys', [0, 0.0065, 0.01], [-PI / 2, 0, 0]), scr]); g.position.set(0, 0.006, 0.22); g.rotation.y = PI; return P(g, 'front', (t, p) => { scr.children[1].material.emissiveIntensity = 0.9 + 0.5 * K.bump(p, 0.2, 0.9); tex.offset.y = (t * 0.2 * p) % 1; }); }
      case 'headphones': { const band = K.mesh(new T.TorusGeometry(A.egg ? 0.17 : 0.168, 0.012, 12, 48, PI), m.accentM, 'band', [0, A.egg ? 0.0 : 0.0, -0.01]); const cups = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.042, 0.042, 0.035, 28), m.accent, 'ear-cup', [s * (A.egg ? 0.175 : 0.168), 0, -0.01], [0, 0, PI / 2])); const pads = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.036, 0.036, 0.012, 24), m.dark, 'pad', [s * (A.egg ? 0.155 : 0.15), 0, -0.01], [0, 0, PI / 2])); const g = K.grp('headphones', [band, ...cups, ...pads]); return P(g, 'head', () => {}); }
      case 'tablet': { const tex = codeTex(K, sp.day + 7), g = K.grp('tablet', [K.mesh(K.box(0.12, 0.16, 0.012, 0.012), m.dark, 'tablet'), K.mesh(new T.PlaneGeometry(0.105, 0.14), new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85 }), 'screen', [0, 0, 0.0065])]); g.rotation.x = 0.25; return P(g, 'hand', (t, p) => { tex.offset.y = (t * 0.25 * p) % 1; }); }
      case 'bulb': { const gm = M.emit(0xffd84a, 0.2, 0x3a2a00), glass = M.gloss(0xfff6c8, { transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false }), glow = K.glow(0xffe27a, 0.4, 0); const g = K.grp('bulb', [K.mesh(new T.SphereGeometry(0.05, 28, 20), glass, 'glass', [0, 0.04, 0]), K.mesh(new T.TorusGeometry(0.014, 0.004, 8, 20), gm, 'filament', [0, 0.04, 0]), K.mesh(new T.CylinderGeometry(0.022, 0.02, 0.04, 20), m.silver, 'base', [0, -0.012, 0]), glow]); glow.position.y = 0.04; return P(g, 'float', (t, p) => { const on = Math.max(0.15, K.E.out(K.seg(p, 0.25, 0.45))); gm.emissiveIntensity = 0.2 + 3 * on * (0.9 + 0.1 * Math.sin(t * 20)); glow.material.opacity = 0.9 * on; glow.scale.setScalar(0.3 + 0.25 * on); }); }
      case 'puzzle': { const s = new T.Shape(), a = 0.035; s.moveTo(-a, -a); s.lineTo(-0.01, -a); s.absarc(0, -a, 0.012, PI, 0, true); s.lineTo(a, -a); s.lineTo(a, -0.01); s.absarc(a, 0, 0.012, -PI / 2, PI / 2, false); s.lineTo(a, a); s.lineTo(-a, a); s.closePath(); const g = K.grp('puzzle', [K.mesh(K.ext(s, 0.022, 0.006, 3, 16), m.accent, 'piece')]); return P(g, 'hand', (t, p) => { g.rotation.z = TAU * K.E.back(K.seg(p, 0.2, 0.6)); }); }
      case 'rocket': { const fl = K.flame({ glow: 0xff9a3c }); fl.position.y = -0.07; fl.scale.setScalar(0.35); fl.rotation.x = PI; const fins = [0, 1, 2].map((i) => K.mesh(K.box(0.004, 0.035, 0.03, 0.002), m.accent, 'fin', [Math.sin(i * TAU / 3) * 0.022, -0.045, Math.cos(i * TAU / 3) * 0.022], [0, i * TAU / 3, 0])); const g = K.grp('rocket', [K.mesh(K.lathe([0, -0.06, 0.024, -0.055, 0.028, 0.0, 0.022, 0.04, 0, 0.075], 28, 24), m.white, 'body'), K.mesh(new T.ConeGeometry(0.0225, 0.035, 24), m.accent, 'nose', [0, 0.058, 0]), K.mesh(new T.TorusGeometry(0.011, 0.003, 8, 20), m.silver, 'window', [0, 0.01, 0.026]), ...fins, fl]); return P(g, 'hand', (t, p) => { const k = K.seg(p, 0.2, 0.85); g.position.y = 0.25 * Math.sin(PI * k); fl.set(k > 0 && k < 1 ? 1 : 0.2, t, 1, 0.5); }); }
      case 'bolt': { const s = new T.Shape(); s.moveTo(0.01, 0.07); s.lineTo(-0.03, 0.0); s.lineTo(-0.002, 0.0); s.lineTo(-0.012, -0.07); s.lineTo(0.03, 0.01); s.lineTo(0.002, 0.01); s.closePath(); const bm = M.gloss(0xffd84a, { roughness: 0.15, emissive: new T.Color(0xffb800), emissiveIntensity: 0.6 }); const glow = K.glow(0xffe27a, 0.3, 0.3); const g = K.grp('bolt', [K.mesh(K.ext(s, 0.02, 0.006, 3, 8), bm, 'bolt'), glow]); g.position.x = 0.15; return P(g, 'float', (t, p) => { const fl = Math.max(0, Math.sin(t * 11)) * K.bump(p, 0.1, 0.95); bm.emissiveIntensity = 0.6 + 2.2 * fl; glow.material.opacity = 0.3 + 0.6 * fl; g.rotation.z = 0.2 * Math.sin(t * 3) * p; }); }
      case 'laser': { const bm = M.emit(0xff3b5c, 3, 0x400010), beams = [-1, 1].map((s) => K.mesh(new T.CylinderGeometry(0.007, 0.007, 1, 12), bm, 'laser', [s * A.eye[0], 0, 0], [PI / 2, 0, 0])); const glows = [-1, 1].map((s) => { const gw = K.glow(0xff5a7a, 0.12, 0.9); gw.position.set(s * A.eye[0], 0, 0.04); return gw; }); const g = K.grp('laser-eyes', [...beams, ...glows]); return P(g, 'eyes', (t, p) => { const L = 0.28 + 0.32 * K.E.out(K.seg(p, 0.15, 0.4)); beams.forEach((b) => { b.scale.set(1 + 0.3 * Math.sin(t * 30) * p, L, 1 + 0.3 * Math.sin(t * 30) * p); b.position.z = L / 2 + 0.03; }); glows.forEach((gw) => { gw.scale.setScalar(0.12 + 0.05 * Math.sin(t * 25) * p); }); }); }
      case 'wand': { const sp2 = K.sparks({ n: 24, seed: sp.day, c: [0xffffff, 0xffe08a], size: 0.02, v: 0.5, spread: 1.6, g: -0.3, life: 0.8, at: [0, 0.07, 0] }); const star = K.mesh(K.ext(starShape(T, 0.03, 0.013), 0.012, 0.004), m.gold, 'star', [0, 0.07, 0]); const g = K.grp('wand', [K.mesh(new T.CylinderGeometry(0.005, 0.005, 0.12, 10), m.dark, 'stick'), star, sp2]); g.rotation.z = 0.3; return P(g, 'hand', (t, p) => { g.rotation.z = 0.3 + 0.6 * Math.sin(t * 6) * K.bump(p, 0.15, 0.85); star.rotation.z = t * 2 * p; sp2.at(p > 0.15 ? ((t * 0.9) % 0.9) : -1); }); }
      case 'shield': { const s = new T.Shape(), w = 0.12, h = 0.14; s.moveTo(0, h / 2); s.quadraticCurveTo(w * 0.3, h / 2, w / 2, h * 0.4); s.lineTo(w / 2, 0); s.quadraticCurveTo(w / 2, -h * 0.32, 0, -h / 2); s.quadraticCurveTo(-w / 2, -h * 0.32, -w / 2, 0); s.lineTo(-w / 2, h * 0.4); s.quadraticCurveTo(-w * 0.3, h / 2, 0, h / 2); const g = K.grp('shield', [K.mesh(K.ext(s, 0.02, 0.008, 3, 16), m.accentM, 'shield'), K.mesh(K.ext(starShape(T, 0.028, 0.012), 0.01, 0.003), m.gold, 'emblem', [0, 0.005, 0.016])]); return P(g, 'hand', (t, p) => { g.rotation.y = -0.4 + 0.4 * K.bump(p, 0.2, 0.7); g.position.y = 0.04 * K.bump(p, 0.2, 0.7); }); }
      case 'medal': { const rib = [-1, 1].map((s) => K.mesh(K.box(0.024, 0.11, 0.004, 0.002), m.accent, 'ribbon', [s * 0.022, 0.05, -0.004], [0, 0, s * 0.35])); const disc = K.mesh(new T.CylinderGeometry(0.035, 0.035, 0.008, 32), m.gold, 'medal', [0, -0.01, 0], [PI / 2, 0, 0]); const st = K.mesh(K.ext(starShape(T, 0.018, 0.008), 0.004, 0.001), M.metal(0xd99a00, 0.3), 'star', [0, -0.01, 0.006]); const sw = K.sweep(0xffffff, 0.07); const g = K.grp('medal', [...rib, disc, st, sw]); return P(g, 'neck', (t, p) => { g.rotation.z = 0.12 * Math.sin(t * 3) * p; sw.at(K.seg(p, 0.4, 0.7), [-0.03, 0.01, 0.02], [0.03, -0.03, 0.02]); }); }
      case 'trophy': { const gold = m.gold, g = K.grp('trophy', [K.mesh(K.lathe([0, 0.03, 0.03, 0.035, 0.045, 0.06, 0.05, 0.09, 0.048, 0.1, 0, 0.085], 32), gold, 'cup'), K.mesh(new T.CylinderGeometry(0.008, 0.012, 0.03, 12), gold, 'stem', [0, 0.018, 0]), K.mesh(K.box(0.05, 0.016, 0.04, 0.005), M.gloss(0x1f2a6b), 'base', [0, 0, 0]), ...[-1, 1].map((s) => K.mesh(new T.TorusGeometry(0.016, 0.004, 8, 20, PI), gold, 'handle', [s * 0.05, 0.075, 0], [0, 0, s > 0 ? -PI / 2 : PI / 2]))]); const sp2 = K.sparks({ n: 22, seed: sp.day + 3, c: [0xffffff, 0xffe08a], size: 0.02, v: 0.6, spread: 1.6, g: -0.5, life: 0.8, at: [0, 0.1, 0] }); g.add(sp2); g.scale.setScalar(1.25); return P(g, 'hand', (t, p) => { sp2.at(p > 0.45 ? (p - 0.45) * 2.6 : -1); }); }
      case 'briefcase': { const g = K.grp('briefcase', [K.mesh(K.box(0.15, 0.11, 0.045, 0.012), m.leather, 'case', [0, -0.06, 0]), K.mesh(new T.TorusGeometry(0.022, 0.006, 10, 24, PI), m.leather, 'handle', [0, 0.0, 0]), ...[-1, 1].map((s) => K.mesh(K.box(0.018, 0.012, 0.006, 0.002), m.gold, 'clasp', [s * 0.04, -0.012, 0.024])), K.mesh(K.box(0.152, 0.012, 0.047, 0.003), M.gloss(0x4a2a14), 'strap', [0, -0.06, 0])]); return P(g, 'hand', (t, p) => { g.rotation.z = 0.25 * Math.sin(t * 4) * K.bump(p, 0.1, 0.9); }); }
      case 'cert': { const sheet = K.canvasTex(128, 160, (gx, w, h) => { gx.fillStyle = '#FBF5E8'; gx.fillRect(0, 0, w, h); gx.strokeStyle = '#C99A4A'; gx.lineWidth = 6; gx.strokeRect(8, 8, w - 16, h - 16); gx.fillStyle = 'rgba(29,26,23,0.3)'; for (let i = 0; i < 4; i++) gx.fillRect(24, 40 + i * 16, w - 48 - i * 8, 5); gx.fillStyle = '#B8231A'; gx.beginPath(); gx.arc(w - 34, h - 34, 14, 0, TAU); gx.fill(); }); const pl = K.mesh(new T.PlaneGeometry(0.11, 0.14), new T.MeshStandardMaterial({ map: sheet, side: T.DoubleSide, roughness: 0.5 }), 'sheet', [0, -0.07, 0]); const pv = K.grp('sheet-pivot', [pl], [0, 0, 0.004]); const g = K.grp('cert', [K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.125, 18), m.ivory, 'roll', null, [0, 0, PI / 2]), pv, K.mesh(new T.TorusGeometry(0.016, 0.004, 8, 20), M.gloss(0xd93a2b), 'ribbon', [0.03, 0, 0], [0, PI / 2, 0])]); return P(g, 'hand', (t, p) => { const o = 0.45 + 0.55 * K.E.out(K.seg(p, 0.15, 0.55)); pl.scale.y = o; pl.position.y = -0.07 * o; }); }
      case 'gradcap': { const tas = K.grp('tassel', [K.mesh(new T.CylinderGeometry(0.003, 0.003, 0.07, 6), m.gold, 'cord', [0, -0.035, 0]), K.mesh(new T.ConeGeometry(0.01, 0.025, 10), m.gold, 'tassel', [0, -0.075, 0])], [0.08, 0.04, 0.0]); const g = K.grp('gradcap', [K.mesh(new T.CylinderGeometry(0.085, 0.09, 0.05, 28), m.dark, 'cap'), K.mesh(K.box(0.22, 0.012, 0.22, 0.004), m.dark, 'board', [0, 0.03, 0], [0, PI / 4, 0]), K.mesh(new T.CylinderGeometry(0.01, 0.01, 0.01, 12), m.gold, 'button', [0, 0.04, 0]), tas]); return P(g, 'head', (t, p) => { tas.rotation.z = 0.3 * Math.sin(t * 5) * p; g.position.y = 0.1 * Math.sin(PI * K.seg(p, 0.3, 0.6)); g.rotation.y = TAU * K.E.io(K.seg(p, 0.3, 0.6)); }); }
      case 'offer': { const letterTex = K.canvasTex(128, 96, (gx, w, h) => { gx.fillStyle = '#FFFFFF'; gx.fillRect(0, 0, w, h); gx.fillStyle = '#22A06B'; gx.font = `900 26px ${FNT}`; gx.textAlign = 'center'; gx.fillText('OFFER', w / 2, 38); gx.fillStyle = 'rgba(29,26,23,0.3)'; for (let i = 0; i < 3; i++) gx.fillRect(18, 52 + i * 12, w - 36 - i * 10, 4); }); const letter = K.mesh(new T.PlaneGeometry(0.12, 0.08), new T.MeshStandardMaterial({ map: letterTex, roughness: 0.5 }), 'letter', [0, 0.0, 0.002]); const flapS = new T.Shape(); flapS.moveTo(-0.075, 0); flapS.lineTo(0.075, 0); flapS.lineTo(0, -0.05); flapS.closePath(); const flap = K.grp('flap', [K.mesh(new T.ShapeGeometry(flapS), new T.MeshStandardMaterial({ color: 0xf1e3c2, side: T.DoubleSide, roughness: 0.5 }), 'flap')], [0, 0.05, 0.007]); const seal = K.mesh(new T.CylinderGeometry(0.014, 0.014, 0.006, 20), m.gold, 'seal', [0, 0.0, 0.012], [PI / 2, 0, 0]); const sp2 = K.sparks({ n: 22, seed: sp.day + 9, c: [0xffffff, 0xffe08a, 0x5be3b0], size: 0.02, v: 0.6, spread: 1.6, g: -0.4, life: 0.8, at: [0, 0.06, 0.01] }); const g = K.grp('offer', [K.mesh(K.box(0.15, 0.1, 0.01, 0.003), M.gloss(0xf6ead2, { roughness: 0.45 }), 'envelope'), letter, flap, seal, sp2]); return P(g, 'hand', (t, p) => { const o = K.E.out(K.seg(p, 0.15, 0.4)); flap.rotation.x = -PI * 0.9 * o; seal.visible = o < 0.5; letter.position.y = 0.06 * K.E.out(K.seg(p, 0.35, 0.65)); letter.position.z = 0.002 + 0.006 * o; sp2.at(p > 0.55 ? (p - 0.55) * 2.6 : -1); }); }
      case 'crown': { const g = crownG(K, m, 0.085); return P(g, 'head', (t, p) => { g.rotation.y = 0.5 * Math.sin(t * 1.5) * p; }); }
      case 'halo': { const hm = M.emit(0xffd84a, 1.6, 0x6a4a00), glow = K.glow(0xffe27a, 0.45, 0.5); const g = K.grp('halo', [K.mesh(new T.TorusGeometry(0.085, 0.012, 14, 48), hm, 'halo', [0, 0, 0], [PI / 2 - 0.25, 0, 0]), glow]); return P(g, 'float', (t, p) => { hm.emissiveIntensity = 1.6 + 1.2 * Math.sin(t * 3) * p; g.rotation.y = t * 0.8 * p; glow.material.opacity = 0.5 + 0.3 * Math.sin(t * 3) * p; }); }
      case 'wings': { const g = wingsG(K, m); return P(g, 'back', (t, p) => { g.children.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (0.5 + 0.45 * Math.sin(t * 7) * K.bump(p, 0.1, 0.95)); }); }); }
      default: return P(K.grp('none'), 'hand');
    }
  }
  function crownG(K, m, R) {
    const { T, M } = K, gold = m.gold, g = K.grp('crown', [K.mesh(new T.CylinderGeometry(R, R * 0.95, R * 0.5, 40, 1, true), Object.assign(gold.clone(), { side: T.DoubleSide }), 'band'), K.mesh(new T.TorusGeometry(R, R * 0.07, 10, 40), gold, 'rim', [0, -R * 0.25, 0], [PI / 2, 0, 0])]);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + PI / 2; g.add(K.mesh(new T.ConeGeometry(R * 0.26, R * 0.7, 16), gold, 'point', [Math.cos(a) * R, R * 0.55, Math.sin(a) * R]), K.mesh(new T.SphereGeometry(R * 0.12, 12, 10), M.gloss(0xfdf6ea, { roughness: 0.15 }), 'pearl', [Math.cos(a) * R, R * 0.95, Math.sin(a) * R])); }
    g.add(K.mesh(new T.OctahedronGeometry(R * 0.18, 0), M.gloss(0xa855f7, { roughness: 0.05, flatShading: true, emissive: new T.Color(0x4c1d95), emissiveIntensity: 0.4 }), 'gem', [0, 0, R + 0.004]));
    return g;
  }
  function wingsG(K, m) {
    const { T, M } = K, fm = M.gloss(0xfff6dc, { roughness: 0.2, emissive: new T.Color(0x6a4a00), emissiveIntensity: 0.12 }), tip = m.gold;
    const wing = (s) => { const w = K.grp('wing', [], [s * 0.1, 0.3, -0.13]); for (let i = 0; i < 5; i++) w.add(K.mesh(new T.SphereGeometry(0.06, 16, 12), i === 4 ? tip : fm, 'feather', [s * (0.05 + i * 0.035), 0.04 + i * 0.012, -0.01], [0, 0, s * (0.9 - i * 0.18)], [0.22, 1.25 - i * 0.12, 0.3])); return w; };
    return K.grp('wings', [wing(-1), wing(1)]);
  }

  // ───────────── build one day ─────────────
  function build(K, sp) {
    const { T, M, E } = K, m = mats(K, sp), C = creature(K, sp, m), A = C.A, pr = prop(K, sp.prop, m, sp, A), acts = [pr.act];
    const body = C.root, head = C.head, rel = (y) => y - A.hc[1];
    const topY = A.top + (sp.species.ears === 'long' ? 0.12 : sp.species.ears === 'horns' || sp.species.ears === 'pointy' ? 0.05 : 0);
    // place the prop
    if (pr.where === 'hand') { C.hand.add(pr.g); pr.g.rotation.x += 0.75; C.arms[1].rotation.x = -0.75; C.arms[1].rotation.z = 0.25; }
    else if (pr.where === 'head') { pr.g.position.set(0, A.top - (sp.prop === 'headphones' ? 0.12 : -0.01), sp.prop === 'headphones' ? 0 : -0.005); if (sp.prop === 'headphones') pr.g.position.y = 0.02; head.add(pr.g); }
    else if (pr.where === 'eyes') { pr.g.position.set(0, A.eye[1], A.eye[2] + 0.035); head.add(pr.g); }
    else if (pr.where === 'float') { pr.g.position.set(pr.g.position.x || 0, A.hc[1] + topY + 0.1, 0); body.add(pr.g); }
    else if (pr.where === 'neck') { pr.g.position.set(A.chest[0], A.chest[1] + 0.03, A.chest[2] + 0.01); body.add(pr.g); }
    else if (pr.where === 'back') body.add(pr.g);
    else if (pr.where === 'front') { /* laptop sits on the floor in front */ }
    // the good parts that pile up
    const x = sp.x, add = [];
    if (x.scarf) { const sc = M.gloss(sp.accent, { roughness: 0.4 }); body.add(K.mesh(new T.TorusGeometry(A.neckR, 0.026, 14, 40), sc, 'scarf', [0, A.neck, 0], [PI / 2 - 0.1, 0, 0]), K.mesh(K.box(0.04, 0.09, 0.016, 0.008), sc, 'scarf-tail', [0.06, A.neck - 0.06, A.chest[2] - 0.01], [0.15, 0, 0.25])); }
    if (x.badge) body.add(K.mesh(K.ext(starShape(T, 0.02, 0.009), 0.008, 0.003), m.gold, 'badge', [-0.06, A.chest[1] + 0.04, A.chest[2] - 0.01]));
    if (x.cape) { const cm = M.gloss(sp.tier >= 4 ? 0xd93a2b : sp.accent, { roughness: 0.3, side: T.DoubleSide }); const cape = K.mesh(new T.CylinderGeometry(A.egg ? 0.19 : 0.15, A.egg ? 0.26 : 0.22, A.egg ? 0.3 : 0.26, 28, 1, true, PI * 0.62, PI * 0.76), cm, 'cape', [0, A.egg ? 0.18 : 0.16, -0.01]); body.add(cape); acts.push((t, p) => { cape.scale.set(1 + 0.04 * Math.sin(t * 6) * p, 1, 1 + 0.12 * Math.sin(t * 6 + 1) * p); }); }
    if (x.medal) { const md = prop(K, 'medal', m, sp, A); md.g.position.set(0.0, A.chest[1] + 0.03, A.chest[2] + 0.012); body.add(md.g); acts.push(md.act); }
    if (x.crown) { const cr = crownG(K, m, A.egg ? 0.075 : 0.07); cr.position.set(0, A.top + 0.01 + (sp.species.ears === 'long' ? 0.0 : 0), 0); head.add(cr); }
    if (x.halo && sp.prop !== 'halo') { const h = prop(K, 'halo', m, sp, A); h.g.position.set(0, A.hc[1] + topY + 0.14, 0); body.add(h.g); acts.push(h.act); }
    if (x.wings && sp.prop !== 'wings') { const w = prop(K, 'wings', m, sp, A); body.add(w.g); acts.push(w.act); }
    const stage = K.grp('stage');
    if (pr.where === 'front') stage.add(pr.g);
    if (x.aura) { const ring = K.mesh(new T.TorusGeometry(0.24, 0.006, 8, 64), M.add(sp.tier >= 4 ? 0xffd27a : sp.accent, 0.7), 'aura', [0, 0.012, 0], [PI / 2, 0, 0]); const sp2 = K.sparks({ n: 30, seed: sp.day, c: [0xffffff, sp.tier >= 4 ? 0xffd27a : sp.accent], size: 0.02, v: 0.35, spread: 0.3, g: 0.25, life: 1.4, at: [0, 0.02, 0] }); stage.add(ring, sp2); acts.push((t, p) => { ring.scale.setScalar(1 + 0.05 * Math.sin(t * 3)); ring.material.opacity = 0.45 + 0.3 * Math.sin(t * 3) * p + 0.2; sp2.at(p > 0 ? (t % 1.4) : 0.6); }); }
    let lift = 0;
    if (sp.mile) {
      lift = 0.06;
      const ped = K.grp('pedestal', [K.mesh(new T.CylinderGeometry(0.27, 0.29, 0.06, 56), M.gloss(0x161c48, { roughness: 0.18 }), 'pedestal', [0, 0.03, 0]), K.mesh(new T.TorusGeometry(0.275, 0.01, 10, 72), m.gold, 'rim', [0, 0.06, 0], [PI / 2, 0, 0])]);
      const lbl = K.decal(K.label(String(sp.day), { w: 256, h: 128, size: 92, weight: 900, font: FNT, color: '#FFD872' }), 0.14, 0.07, 'day');
      lbl.position.set(0, 0.03, 0.292); ped.add(lbl);
      const glow = K.glow(0xffd27a, 0.9, 0.25); glow.position.y = 0.3; stage.add(ped, glow);
      acts.push((t, p) => { glow.material.opacity = 0.22 + 0.25 * K.bump(p, 0.2, 0.9); });
    }
    if (sp.tier >= 4) { const gl = [0, 1, 2].map((i) => { const s = K.star(0xfff1c0, 0.09, 0); s.position.set([-0.2, 0.22, 0.05][i], [0.45, 0.3, 0.62][i], 0.1); stage.add(s); return s; }); acts.push((t, p) => gl.forEach((s, i) => { s.material.opacity = Math.max(0, Math.sin(t * 2.5 + i * 2)) * (0.35 + 0.6 * p); s.material.rotation = t + i; })); }
    const rig = K.grp('rig', [body], [0, lift, 0]);
    const root = K.grp(sp.id, [rig, stage]);
    const hold = pr.where === 'hand', typing = sp.prop === 'laptop', bob = sp.prop === 'headphones';
    return { root, update(t, p) {
      const hop = K.seg(p, 0.04, 0.3), land = K.bump(p, 0.28, 0.38);
      body.position.y = 0.07 * Math.sin(PI * hop) + 0.006 * Math.sin(t * 2.4) * p;
      K.sq(body, 1 - 0.07 * K.bump(p, 0, 0.05) - 0.06 * land + 0.01 * Math.sin(t * 2.4) * p);
      head.rotation.z = 0.1 * Math.sin(t * 1.3) * p; head.rotation.x = bob ? 0.09 * Math.sin(t * 6) * p : typing ? 0.12 : 0;
      const blink = (Math.sin(t * 2.3 + sp.day) > 0.985 || K.bump(p, 0.62, 0.68) > 0.5) ? 0.15 : 1;
      C.eyes.forEach((e) => { e.scale.y = blink; });
      const raise = K.bump(p, 0.32, 0.66);
      if (hold) { C.arms[1].rotation.x = -0.75 - 0.55 * raise; C.arms[1].rotation.z = 0.25 + 0.1 * raise; }
      else if (typing) { C.arms[1].rotation.x = -0.9 + 0.12 * Math.sin(t * 16) * p; C.arms[0].rotation.x = -0.9 + 0.12 * Math.sin(t * 16 + 1.5) * p; }
      else C.arms[1].rotation.z = 0.35 + 0.15 * Math.sin(t * 2.2) * p;
      if (!typing) C.arms[0].rotation.z = -0.35 - 0.08 * Math.sin(t * 2.2) * p;
      acts.forEach((f) => f(t, p));
    } };
  }

  for (let d = 1; d <= 365; d++) {
    const sp = spec(d);
    def(sp.id, { name: `Day ${d} · ${sp.name}`, group: 'streak', dur: 2.6, emotion: sp.emotion, env: sp.tier >= 4 ? 1.7 : 1.4, fit: sp.mile ? [0.5, 0.34, 0.12] : [0.46, 0.31, 0.1], yaw: -0.22, sway: 0.25, build(K) { return build(K, spec(d)); } });
  }
  window.X3G_STREAK = { spec, chapters: CHAPTERS, species: SPECIES, milestones: MILES, count: 365, id: (d) => 'st-' + pad3(Math.max(1, Math.min(365, d | 0))) };
})();
