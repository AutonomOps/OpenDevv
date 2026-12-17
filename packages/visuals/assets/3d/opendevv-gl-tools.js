/* opendevv-gl-tools.js: OpenDevv tool icons, part 1 of 2. Glossy objects for the X3G engine (explainer-gl.js) that
 * stand for the harness tools an agent calls: one bespoke object per tool, ids 't-<tool>', group 'tool'.
 *   This file: grep, glob, tree, patch, write, delete, job, kill, git, web-fetch, plus the shared tool parts, the tool
 *   categories and the tool-name → icon map (window.OPENDEVV_3D.toolIcon). opendevv-gl-tools-b.js adds the other ten.
 *
 * House rules (same as the utility pack): white / ink lacquer with one category accent; signal colours keep their
 * meaning (green pass, red fail, amber running, gold best, blue data); the rest pose at p = 0 is the hero frame and
 * the pose at p = 1 matches it, so loops wrap cleanly; impact lands at 30-50 % of the take; at most three flashes
 * (ring, sparks, glint) per take; deterministic in (t, p). Loaded after opendevv-gl-stage.js. */
(function () {
const ST = window.OPENDEVV_STAGE;
if (!ST) { console.error('opendevv-gl-tools.js: load opendevv-gl-stage.js first'); return; }
const { SIG, hex } = ST;
const PI = Math.PI;
const FILE = 'opendevv-gl-tools.js';
const CATS = {
  read: ['Read and inspect', 0x2F6BFF], search: ['Search', 0xD946EF], write: ['Edit and write', 0x7C5CFF], shell: ['Shell and jobs', 0x12B5A5],
  git: ['Git', 0xF2711C], web: ['Web', 0x0EA5E9], agent: ['Agents and people', 0xE45FA8],
};

/* ───────────── tool parts, shared with opendevv-gl-tools-b.js through OPENDEVV_STAGE.parts ───────────── */
const P = {
  // Portrait sheet: white lacquer card, text lines (g.lines, anchored at their left end so scale.x writes them in),
  // accent dog-ear. Centre at the group origin.
  sheet(S, o = {}) {
    const { K } = S; const w = o.w || 0.26, h = o.h || 0.34, rows = o.rows || [0.72, 0.9, 0.55, 0.82, 0.64];
    const g = K.grp(o.name || 'sheet', [K.mesh(K.box(w, h, 0.022, 0.016), o.mat || S.m.white, 'sheet')]);
    const step = (h - 0.12) / Math.max(1, rows.length - 1), lh = o.lh || 0.022, ink = S.m.line || (S.m.line = K.M.gloss(0x8E9AAE, { roughness: 0.35 }));
    g.lines = rows.map((k, i) => { const lw = (w - 0.08) * k; const geo = K.box(lw, lh, 0.006, 0.006); geo.translate(lw / 2, 0, 0); const l = K.mesh(geo, o.lineMat ? o.lineMat(i) : ink, 'line', [-(w - 0.08) / 2, h / 2 - 0.06 - i * step, 0.013]); g.add(l); return l; });
    if (o.fold !== false) g.add(K.mesh(K.ext(K.path('M 0 0 L 6 0 L 0 -6 Z', 0.012), 0.026, 0.004, 2, 2), S.m.accent, 'fold', [w / 2 - 0.036, h / 2 - 0.036, 0.004]));
    return g;
  },
  // Magnifier: chrome rim, glass lens and an ink handle towards bottom-right. Lens centre at the group origin.
  magnifier(S, r = 0.1) {
    const { K, T } = S;
    return K.grp('magnifier', [K.mesh(new T.TorusGeometry(r, r * 0.2, 16, 56), S.m.chrome, 'rim'), K.mesh(new T.CylinderGeometry(r * 0.97, r * 0.97, 0.012, 48), S.m.glass, 'lens', [0, 0, 0], [PI / 2, 0, 0]),
      K.mesh(new T.CylinderGeometry(r * 0.24, r * 0.28, r * 1.5, 20), S.m.ink, 'handle', [r * 1.18, -r * 1.18, 0], [0, 0, PI / 4]), K.mesh(new T.CylinderGeometry(r * 0.27, r * 0.27, r * 0.3, 20), S.m.chrome, 'collar', [r * 0.86, -r * 0.86, 0], [0, 0, PI / 4])]);
  },
  // Glossy globe: a painted map (accent seas, white land) under clearcoat, with white meridian and equator rings.
  globe(S, r = 0.13) {
    const { K, T } = S; const sea = hex(S.accent);
    const map = K.canvasTex(256, 128, (g) => { g.fillStyle = sea; g.fillRect(0, 0, 256, 128); g.fillStyle = 'rgba(255,255,255,0.92)';
      [[44, 40, 26, 18, 0.4], [60, 82, 12, 24, -0.3], [128, 44, 16, 12, 0.2], [136, 78, 14, 24, 0.1], [186, 44, 36, 20, -0.2], [214, 92, 14, 9, 0]].forEach(([x, y, a, b, rot]) => { g.beginPath(); g.ellipse(x, y, a, b, rot, 0, PI * 2); g.fill(); }); });
    const g = K.grp('globe', [K.mesh(new T.SphereGeometry(r, 48, 32), K.M.gloss(0xffffff, { map, roughness: 0.25 }), 'globe')]);
    [0, PI / 3, -PI / 3].forEach((a) => g.add(K.mesh(new T.TorusGeometry(r * 1.02, r * 0.035, 8, 64), S.m.white, 'meridian', [0, 0, 0], [0, a, 0])));
    g.add(K.mesh(new T.TorusGeometry(r * 1.02, r * 0.035, 8, 64), S.m.white, 'equator', [0, 0, 0], [PI / 2, 0, 0]));
    return g;
  },
  // Terminal block: white bezel, ink screen, traffic lights and a green prompt. Screen front at z = 0.031.
  terminal(S, w = 0.4, h = 0.3) {
    const { K, T } = S; const g = K.grp('terminal', [K.mesh(K.box(w, h, 0.05, 0.04), S.m.white, 'bezel'), K.mesh(K.box(w - 0.04, h - 0.07, 0.012, 0.022), S.m.ink, 'screen', [0, -0.015, 0.02])]);
    [0xff5f57, 0xfebc2e, 0x28c840].forEach((c, i) => g.add(K.mesh(new T.CylinderGeometry(0.011, 0.011, 0.012, 16), K.M.gloss(c), 'light', [-w / 2 + 0.04 + i * 0.03, h / 2 - 0.022, 0.026], [PI / 2, 0, 0])));
    g.prompt = S.glyph('>', 0.09, { size: 190, color: '#4ADE80', name: 'prompt' }); g.prompt.position.set(-w / 2 + 0.06, h / 2 - 0.085, 0.0275); g.add(g.prompt);
    return g;
  },
  // Check and cross marks as tubes (centre at the origin, facing +z).
  check(S, mat, s = 1, z = 0) { return S.K.mesh(S.K.tube([[-0.06 * s, 0, z], [-0.015 * s, -0.045 * s, z], [0.07 * s, 0.05 * s, z]], 0.017 * s, 24, 10), mat, 'check'); },
  cross(S, mat, s = 1, z = 0) { const { K } = S; return K.grp('cross', [K.mesh(K.tube([[-0.055 * s, -0.055 * s, z], [0.055 * s, 0.055 * s, z]], 0.018 * s, 8, 10), mat, 'x'), K.mesh(K.tube([[-0.055 * s, 0.055 * s, z], [0.055 * s, -0.055 * s, z]], 0.018 * s, 8, 10), mat, 'x')]); },
  // A round badge (accent coin with a white rim face) to carry a mark; the coin faces +z.
  badge(S, r, mat) { const { K, T } = S; return K.grp('badge', [K.mesh(new T.CylinderGeometry(r, r, 0.04, 48), mat || S.m.accent, 'badge', [0, 0, 0], [PI / 2, 0, 0]), K.mesh(new T.TorusGeometry(r, 0.008, 8, 48), S.m.white, 'badge-rim', [0, 0, 0.004])]); },
  // A plus made of two rounded bars, facing +z.
  plus(S, mat, s = 1) { const { K } = S; return K.grp('plus', [K.mesh(K.box(0.07 * s, 0.022 * s, 0.02, 0.01 * s), mat, 'bar'), K.mesh(K.box(0.022 * s, 0.07 * s, 0.02, 0.01 * s), mat, 'bar')]); },
  // Tool plug: white body with two chrome prongs pointing +x.
  plug(S) { const { K } = S; return K.grp('plug', [K.mesh(K.box(0.1, 0.085, 0.085, 0.024), S.m.white, 'plug-body'), K.mesh(K.box(0.05, 0.014, 0.014, 0.004), S.m.chrome, 'prong', [0.07, 0.022, 0]), K.mesh(K.box(0.05, 0.014, 0.014, 0.004), S.m.chrome, 'prong', [0.07, -0.022, 0])]); },
};
ST.parts = Object.assign(ST.parts || {}, P);
ST.toolCats = CATS;

/* ───────────── builders: (S) → update(t, p, v) ───────────── */
const B = {};
// grep: a scanner beam jumps to the top of a code card, sweeps down and lands under the match, which lights gold
B.grep = (S) => { const { K, obj, fx, T } = S; const W = [0.25, 0.17, 0.29, 0.2, 0.23], HIT = 2, yOf = (i) => 0.32 - i * 0.058, REST = yOf(HIT) - 0.036;
  obj.add(K.mesh(K.box(0.46, 0.37, 0.05, 0.04), S.m.white, 'bezel', [0, 0.2, 0]), K.mesh(K.box(0.42, 0.32, 0.012, 0.026), S.m.ink, 'screen', [0, 0.2, 0.021]));
  const lines = W.map((w, i) => { const g = K.box(w, 0.03, 0.01, 0.012); g.translate(w / 2, 0, 0); const l = K.mesh(g, K.M.emit(0x94A3B8, 0.35, 0x283040), 'code-line', [-0.17, yOf(i), 0.03]); obj.add(l); return l; });
  const band = K.mesh(new T.PlaneGeometry(0.42, 0.07), new T.MeshBasicMaterial({ color: S.accent, transparent: true, opacity: 0.22, depthWrite: false }), 'scan-band', [0, 0, -0.024]); band.material.name = 'scan-band';
  const beam = K.grp('scanner', [K.mesh(K.box(0.48, 0.018, 0.018, 0.009), K.M.emit(S.accent, 2.4, 0x1a0820), 'beam'), band].concat([-1, 1].map((s) => K.mesh(K.box(0.036, 0.064, 0.064, 0.015), S.m.accent, 'scanner-head', [s * 0.255, 0, 0]))), [0, REST, 0.06]); obj.add(beam);
  return (t, p) => { const { E, seg, bump, lerp } = K; const up = E.out(seg(p, 0.02, 0.14)), down = E.back(seg(p, 0.14, 0.42), 1.1);
    const y = lerp(lerp(REST, yOf(0) + 0.04, up), REST, down); beam.position.y = y; const scanning = p > 0.02 && p < 0.42;
    lines.forEach((l, i) => { const near = scanning ? Math.max(0, 1 - Math.abs(y - yOf(i)) / 0.045) : 0; l.material.emissive.setHex(i === HIT ? SIG.gold : 0x94A3B8); l.material.emissiveIntensity = i === HIT ? 1.6 + 1.8 * bump(p, 0.42, 0.66) : 0.35 + 1.4 * near; });
    const pop = bump(p, 0.42, 0.62); lines[HIT].scale.set(1 + 0.1 * pop, 1 + 0.5 * pop, 1); band.material.opacity = 0.22 + 0.25 * (scanning ? 1 : bump(p, 0.42, 0.7));
    S.burst(p, 0.42, [0.13, yOf(HIT), 0.07]); fx.ring.at(seg(p, 0.44, 0.76)); S.glint(bump(p, 0.66, 0.92), [0.14, yOf(HIT) + 0.06, 0.08]); }; };
// glob: a wildcard asterisk dives into a funnel and the matching files pop out of the spout in a fan
B.glob = (S) => { const { K, obj, fx, T } = S;
  const funnel = K.grp('funnel', [K.mesh(K.lathe([0.03, 0.03, 0.034, 0.08, 0.055, 0.13, 0.17, 0.25, 0.18, 0.265], 48), K.M.gloss(0xF7F9FC, { roughness: 0.18, side: T.DoubleSide }), 'funnel'),
    K.mesh(new T.TorusGeometry(0.18, 0.018, 12, 64), S.m.accent, 'rim', [0, 0.265, 0], [PI / 2, 0, 0]), K.mesh(new T.CylinderGeometry(0.038, 0.038, 0.04, 24), S.m.accent, 'spout', [0, 0.02, 0])]); obj.add(funnel);
  const star = K.grp('wildcard', [0, 1, 2].map((i) => K.mesh(K.box(0.056, 0.21, 0.056, 0.026), S.m.accent, 'spoke', [0, 0, 0], [0, 0, (i * PI) / 3])), [0, 0.4, 0.02]); obj.add(star);
  const SPOT = [[-0.16, 0.06, 0.17, 0.35], [0, 0.065, 0.22, 0], [0.16, 0.06, 0.17, -0.35]];
  const chips = SPOT.map(([x, y, z, rz]) => { const c = K.grp('file', [K.mesh(K.box(0.09, 0.11, 0.018, 0.015), S.m.white, 'file'), K.mesh(K.box(0.056, 0.016, 0.006, 0.005), S.m.accent, 'file-mark', [0, 0.024, 0.01]), K.mesh(K.box(0.046, 0.012, 0.006, 0.004), S.m.grey, 'file-line', [-0.005, -0.006, 0.01])], [x, y, z]); c.rotation.set(-0.35, 0, rz); obj.add(c); return c; });
  return (t, p) => { const { E, seg, bump, lerp } = K; const lift = E.out(seg(p, 0.02, 0.16)), dive = E.in(seg(p, 0.16, 0.36)), back = E.back(seg(p, 0.7, 0.92), 1.6);
    const gone = p > 0.36 && p < 0.7; star.visible = !gone; star.rotation.z = E.io(seg(p, 0.02, 0.36)) * PI * 2;
    if (p < 0.36) { star.position.y = 0.4 + 0.05 * lift - 0.3 * dive; star.scale.setScalar(1 - 0.6 * dive); } else { star.position.y = 0.4; star.scale.setScalar(p >= 0.92 ? 1 : Math.max(0.001, back)); }
    K.sq(funnel, 1 - 0.1 * bump(p, 0.36, 0.48));
    chips.forEach((c, i) => { const a = 0.4 + i * 0.07, k = p <= 0 || p >= 0.99 ? 1 : p < 0.38 ? Math.max(0.001, 1 - E.out(seg(p, 0.08, 0.2))) : E.back(seg(p, a, a + 0.16), 1.8); const [x, y, z] = SPOT[i];
      const out = p < 0.38 ? 1 : E.out(seg(p, a, a + 0.16)); c.position.set(lerp(0, x, out), lerp(0.03, y, out), lerp(0.04, z, out)); c.scale.setScalar(Math.max(0.001, k)); });
    fx.ring.position.set(0, 0.004, 0.12); fx.ring.at(seg(p, 0.4, 0.72)); S.glint(bump(p, 0.8, 0.98), [0.06, 0.5, 0.06]); }; };
// tree: an indented folder tree; the children tuck into the root, then slide out along the branch and land in turn
B.tree = (S) => { const { K, obj, fx } = S; const AT = [[-0.08, 0.33], [0.06, 0.2], [0.06, 0.07]];
  const node = (mat, tab, [x, y]) => { const g = K.grp('folder', [K.mesh(K.box(0.18, 0.11, 0.06, 0.024), mat, 'folder'), K.mesh(K.box(0.075, 0.03, 0.06, 0.012), tab, 'tab', [-0.048, 0.062, 0]), K.mesh(K.box(0.17, 0.07, 0.012, 0.012), S.m.white, 'flap', [0, -0.012, 0.032])], [x, y, 0]); obj.add(g); return g; };
  const root = node(S.m.accent, S.m.accent, AT[0]); root.children[2].material = S.K.M.gloss(S.accent, { roughness: 0.12 });
  const kids = [node(S.m.white, S.m.accent, AT[1]), node(S.m.white, S.m.accent, AT[2])]; kids.forEach((g) => { g.children[0].material = S.m.white; g.children[2].material = S.m.line || S.m.grey; });
  const tg = K.box(0.024, 0.26, 0.024, 0.01); tg.translate(0, -0.13, 0); const trunk = K.mesh(tg, S.m.accent, 'trunk', [-0.12, 0.275, 0]); obj.add(trunk);
  const twigs = AT.slice(1).map(([x, y]) => { const g = K.box(0.075, 0.024, 0.024, 0.01); g.translate(0.0375, 0, 0); const m = K.mesh(g, S.m.accent, 'twig', [-0.12, y, 0]); obj.add(m); return m; });
  return (t, p) => { const { E, seg, bump, lerp } = K; const tuck = E.io(seg(p, 0.02, 0.16)); let reach = 0;
    kids.forEach((g, i) => { const a = 0.18 + i * 0.1; const k = p <= 0 ? 1 : p < 0.18 ? 1 - tuck : E.back(seg(p, a, a + 0.18), 1.7); const [x, y] = AT[i + 1]; reach = Math.max(reach, Math.min(1, k));
      g.position.set(lerp(AT[0][0], x, k), lerp(AT[0][1], y, k), 0.01 * (i + 1)); g.scale.setScalar(Math.max(0.001, 0.35 + 0.65 * Math.min(1.2, k))); twigs[i].scale.x = Math.max(0.001, Math.min(1, k)); });
    trunk.scale.y = Math.max(0.001, reach); K.sq(root, 1 - 0.08 * bump(p, 0.16, 0.26) + 0.05 * bump(p, 0.26, 0.4));
    fx.ring.position.set(0.06, 0.004, 0); fx.ring.at(seg(p, 0.46, 0.76)); S.glint(bump(p, 0.62, 0.86), [-0.02, 0.4, 0.06]); }; };
// patch: three diff sheets lift and fan, then slap down in turn; the last one lands with a pass ring
B.patch = (S) => { const { K, obj, fx } = S; const DIFF = (i) => [S.m.line || S.m.grey, S.m.ok, S.m.bad, S.m.ok, S.m.ok][i];
  const REST = [[-0.075, 0.21, -0.06, 0.2], [-0.01, 0.2, 0, 0.06], [0.06, 0.19, 0.06, -0.12]];
  const sheets = REST.map(([x, y, z, rz], i) => { const s = P.sheet(S, { w: 0.25, h: 0.32, lh: i === 2 ? 0.03 : 0.022, rows: i === 2 ? [0.55, 0.85, 0.7, 0.9, 0.5] : undefined, lineMat: i === 2 ? DIFF : undefined, fold: i === 2 }); s.position.set(x, y, z); s.rotation.z = rz; obj.add(s); return s; });
  const pm = S.glyph('±', 0.13, { size: 190, color: '#7C5CFF', name: 'plus-minus' }); pm.position.set(0.06, -0.115, 0.016); sheets[2].add(pm);
  return (t, p, v) => { const { E, seg, bump } = K;
    sheets.forEach((s, i) => { const [x, y, z, rz] = REST[i]; const up = E.out(seg(p, 0.02 + i * 0.03, 0.18 + i * 0.03)), land = E.in(seg(p, 0.24 + i * 0.08, 0.32 + i * 0.08)); const k = up * (1 - land);
      s.position.set(x + (i - 1) * 0.05 * k, y + 0.07 * (i + 1) * k, z); s.rotation.z = rz + (i - 1) * 0.22 * k; K.sq(s, 1 - 0.07 * bump(p, 0.32 + i * 0.08, 0.38 + i * 0.08)); });
    fx.puff.position.set(0, 0.02, 0.1); fx.puff.at((p - 0.47) * 2.6); fx.ok.at(seg(p, 0.48, 0.8)); const q = seg(p, 0.48, 0.56); if (q > 0 && q < 1) v.shake = [0, Math.sin(q * 30) * 0.004 * (1 - q)]; }; };
// write: the page clears, the lines write in and a plus badge pops on the corner
B.write = (S) => { const { K, obj, fx } = S; const page = P.sheet(S, { w: 0.27, h: 0.35, lh: 0.026 }); page.position.set(-0.03, 0.2, 0); obj.add(page);
  const badge = P.badge(S, 0.085); badge.add(P.plus(S, S.m.white, 1.4).translateZ(0.024)); badge.position.set(0.1, 0.33, 0.05); obj.add(badge);
  return (t, p) => { const { E, seg, bump } = K; const clear = E.in(seg(p, 0.03, 0.13));
    page.lines.forEach((l, i) => { const w = p <= 0 ? 1 : p < 0.14 ? 1 - clear : E.out(seg(p, 0.14 + i * 0.055, 0.24 + i * 0.055)); l.scale.x = Math.max(0.001, w); });
    const b = p <= 0 ? 1 : p < 0.4 ? Math.max(0.001, 1 - E.in(seg(p, 0.03, 0.12))) : E.back(seg(p, 0.4, 0.56), 2.2); badge.scale.setScalar(Math.max(0.001, b)); badge.rotation.y = 0.5 * bump(p, 0.4, 0.62);
    S.burst(p, 0.44, [0.1, 0.34, 0.08]); fx.ring.at(seg(p, 0.46, 0.78)); S.glint(bump(p, 0.7, 0.94), [-0.02, 0.38, 0.06]); }; };
// delete: the lid swings up, the page drops into the can, the lid slams (red pulse) and a fresh page rises back
B.delete = (S) => { const { K, obj, fx, T } = S; const prof = [0.001, 0.006, 0.104, 0.006, 0.118, 0.022, 0.124, 0.29];
  obj.add(K.mesh(K.lathe(prof, 48), S.m.white, 'can'), K.mesh(K.lathe(prof.map((v, i) => (i % 2 ? v + 0.004 : Math.max(0.001, v - 0.012))), 48), K.M.gloss(0x1c2230, { roughness: 0.4, side: T.BackSide }), 'can-inside'),
    K.mesh(new T.TorusGeometry(0.125, 0.013, 12, 64), S.m.chrome, 'rim', [0, 0.29, 0], [PI / 2, 0, 0]), K.mesh(new T.TorusGeometry(0.124, 0.014, 10, 64), S.m.bad, 'danger-band', [0, 0.255, 0], [PI / 2, 0, 0]));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + PI / 8; obj.add(K.mesh(K.box(0.014, 0.17, 0.014, 0.006), S.m.grey, 'rib', [Math.sin(a) * 0.122, 0.13, Math.cos(a) * 0.122], [0, a, 0])); }
  const lid = K.grp('lid', [K.mesh(new T.CylinderGeometry(0.134, 0.134, 0.026, 48), S.m.white, 'lid', [0, 0, 0.134]), K.mesh(K.box(0.07, 0.024, 0.03, 0.01), S.m.bad, 'lid-handle', [0, 0.024, 0.134])], [0, 0.302, -0.134]); obj.add(lid);
  const page = P.sheet(S, { w: 0.17, h: 0.23, rows: [0.7, 0.9, 0.5, 0.8] }); obj.add(page);
  return (t, p, v) => { const { E, seg, bump } = K; const lift = E.out(seg(p, 0.02, 0.16)), drop = E.in(seg(p, 0.16, 0.36)), rise = E.back(seg(p, 0.64, 0.9), 1.4);
    const y = p < 0.36 ? 0.35 + 0.07 * lift - 0.3 * drop : p < 0.64 ? 0 : 0.15 + 0.2 * rise; page.position.set(0, y, 0.01); page.visible = !(p >= 0.36 && p < 0.64);
    const d = p < 0.36 ? drop : 0; page.rotation.z = 0.12 - 0.12 * d; page.scale.set(1 - 0.25 * d, 1, 1);
    const shut = E.in(seg(p, 0.3, 0.38)) * (1 - E.back(seg(p, 0.56, 0.74), 1.4)); lid.rotation.x = -1.2 * (1 - shut) + 0.06 * bump(p, 0.38, 0.46) + (p > 0 ? -0.12 * bump(p, 0.04, 0.2) : 0);
    K.sq(obj, 1 - 0.06 * bump(p, 0.38, 0.5)); fx.pulse.material.color.setHex(SIG.bad); fx.pulse.position.set(0, 0.31, 0); fx.pulse.rotation.x = -PI / 2; fx.pulse.at(seg(p, 0.38, 0.7)); fx.puff.position.set(0, 0.29, 0.1); fx.puff.at((p - 0.38) * 2.4);
    const q = seg(p, 0.38, 0.46); if (q > 0 && q < 1) v.shake = [Math.sin(q * 34) * 0.004, 0]; }; };
// job: a bead orbits a small terminal while the run arc fills; it completes green with a check, then runs on (amber)
B.job = (S) => { const { K, obj, fx, T } = S; const term = P.terminal(S, 0.32, 0.25); term.position.set(0, 0.18, 0); obj.add(term);
  const N = 48, arcPts = []; for (let i = 0; i <= N; i++) { const a = PI / 2 - (i / N) * PI * 2; arcPts.push([0.07 + Math.cos(a) * 0.05, -0.02 + Math.sin(a) * 0.05, 0.034]); }
  const arc = K.mesh(K.tube(arcPts, 0.012, 96, 8), K.M.emit(SIG.warn, 1.4, 0x1a1000), 'run-arc'); term.add(arc); const idx = arc.geometry.index.count;
  const done = P.check(S, K.M.emit(SIG.ok, 1.6, 0x0a1a10), 0.5, 0.036); done.position.set(0.07, -0.02, 0); term.add(done);
  const orbit = K.grp('orbit', [K.mesh(new T.TorusGeometry(0.25, 0.008, 8, 96), S.m.steel, 'orbit-ring')], [0, 0.18, 0]); orbit.rotation.x = PI / 2 - 0.32; obj.add(orbit);
  const beads = [1, 0.55, 0.3].map((k, i) => { const m = i ? new T.MeshBasicMaterial({ color: S.accent, transparent: true, opacity: k * 0.7, depthWrite: false }) : K.M.emit(S.accent, 1.8, 0x0a2a28); m.name = i ? 'trail' : 'timer-bead'; const b = K.mesh(new T.SphereGeometry(0.03 * (i ? 0.8 : 1), 20, 14), m, i ? 'trail' : 'timer-bead'); orbit.add(b); return b; });
  return (t, p) => { const { E, seg, bump } = K; const run = E.io(seg(p, 0.03, 0.42)), back = E.io(seg(p, 0.72, 0.98));
    const fill = p <= 0 ? 0.68 : p < 0.42 ? 0.68 + 0.32 * run : 1 - 0.32 * back; arc.geometry.setDrawRange(0, Math.max(6, Math.floor((idx * fill) / 6) * 6));
    const green = p >= 0.42 && p < 0.72; arc.material.emissive.setHex(green ? SIG.ok : SIG.warn); done.visible = green; done.scale.setScalar(green ? Math.max(0.001, E.back(seg(p, 0.42, 0.54), 2)) : 1);
    const a0 = 0.6 + t * 0.5 + run * PI * 4; beads.forEach((b, i) => { const a = a0 - i * 0.22 * (0.4 + bump(p, 0.03, 0.42)); b.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0); b.visible = i === 0 || (p > 0.03 && p < 0.42); });
    fx.ok.at(seg(p, 0.44, 0.76)); S.glint(bump(p, 0.6, 0.86), [0.12, 0.32, 0.06]); }; };
// kill: a red octagonal stop puck leans back, slams forward and sends out a red pulse
B.kill = (S) => { const { K, obj, fx } = S; const oct = (r) => { let d = ''; for (let i = 0; i < 8; i++) { const a = PI / 8 + (i * PI) / 4; d += (i ? ' L ' : 'M ') + (Math.cos(a) * r).toFixed(3) + ' ' + (Math.sin(a) * r).toFixed(3); } return K.path(d + ' Z', 1); };
  const puck = K.grp('stop-puck', [K.mesh(K.ext(oct(0.17), 0.05, 0.012, 3, 2), S.m.white, 'border'), K.mesh(K.ext(oct(0.148), 0.07, 0.016, 3, 2), S.m.bad, 'puck', [0, 0, 0.01]), K.mesh(K.box(0.11, 0.11, 0.03, 0.024), S.m.white, 'stop-mark', [0, 0, 0.05])], [0, 0.22, 0]);
  const cradle = K.grp('cradle', [K.mesh(K.box(0.2, 0.05, 0.12, 0.024), S.m.steel, 'cradle'), K.mesh(K.box(0.05, 0.05, 0.03, 0.012), S.m.steel, 'post', [0, 0.04, 0])], [0, 0.025, 0]); obj.add(cradle, puck);
  return (t, p, v) => { const { E, seg, bump, wob } = K; const lean = E.out(seg(p, 0.02, 0.18)), slam = E.in(seg(p, 0.18, 0.34)); const k = lean * (1 - slam);
    puck.rotation.x = -0.32 * k + 0.12 * bump(p, 0.32, 0.44) + wob(p, 0.44, 0.9, 2) * 0.08; puck.scale.set(1, 1, 1 - 0.25 * bump(p, 0.32, 0.42)); puck.position.z = 0.04 * bump(p, 0.3, 0.46);
    fx.pulse.material.color.setHex(SIG.bad); fx.pulse.position.set(0, 0.22, 0.08); fx.pulse.rotation.set(0, 0, 0); fx.pulse.at(seg(p, 0.34, 0.66)); S.burst(p, 0.34, [0, 0.22, 0.1]);
    fx.halo.material.color.setHex(SIG.bad); fx.halo.material.opacity = 0.4 * bump(p, 0.3, 0.8); const q = seg(p, 0.34, 0.44); if (q > 0 && q < 1) v.shake = [Math.sin(q * 40) * 0.006 * (1 - q), 0]; }; };
// git: a change travels the feature lane and the merge commit pops; the log commits nod in turn
B.git = (S) => { const { K, obj, fx, T } = S; const main = [[-0.27, 0.12, 0], [0.27, 0.12, 0]], lane = [[-0.12, 0.12, 0], [-0.075, 0.3, 0], [0.075, 0.3, 0], [0.12, 0.12, 0]];
  obj.add(K.mesh(K.tube(main, 0.022, 24, 10), S.m.steel, 'main-lane'), K.mesh(K.tube(lane, 0.022, 48, 10), S.m.accent, 'feature-lane')); const path = K.curve(lane);
  const commit = (at, core, ring, r = 0.044) => { const g = K.grp('commit', [K.mesh(new T.SphereGeometry(r, 28, 20), core, 'commit'), K.mesh(new T.TorusGeometry(r * 1.06, r * 0.32, 12, 40), ring, 'commit-ring')]); g.position.copy(at); obj.add(g); return g; };
  const V = (x, y) => new T.Vector3(x, y, 0);
  const log = [commit(V(-0.21, 0.12), S.m.white, S.m.ink), commit(V(-0.12, 0.12), S.m.white, S.m.ink), commit(V(0.21, 0.12), S.m.white, S.m.ink)];
  const feat = commit(path.getPoint(0.5), S.m.white, S.m.accent, 0.04); const merge = commit(V(0.12, 0.12), S.m.accent, S.m.white, 0.054);
  const change = K.mesh(new T.SphereGeometry(0.024, 16, 12), K.M.emit(0xffffff, 1.4, 0x332211), 'change'); obj.add(change);
  return (t, p) => { const { E, seg, bump } = K; const k = seg(p, 0.08, 0.42); change.visible = k > 0 && k < 1; if (change.visible) change.position.copy(path.getPoint(E.io(k)));
    feat.scale.setScalar(1 + 0.35 * bump(p, 0.2, 0.32)); merge.scale.setScalar(p <= 0 ? 1 : p < 0.42 ? 1 - 0.3 * E.in(seg(p, 0.3, 0.42)) : E.back(seg(p, 0.42, 0.56), 2.4));
    log.forEach((b, i) => b.scale.setScalar(1 + 0.25 * bump(p, 0.56 + i * 0.08, 0.68 + i * 0.08))); S.pop(p, 0.0, 0.2, 0.03);
    fx.ring.position.set(0.12, 0.004, 0); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.62, 0.88), [0.15, 0.2, 0.06]); }; };
// web fetch: the plug pulls back and clicks into the globe; data beads run home along the cable
B.webFetch = (S) => { const { K, obj, fx, T } = S; const globe = P.globe(S, 0.145); globe.position.set(0.07, 0.2, 0); obj.add(globe);
  obj.add(K.mesh(new T.TorusGeometry(0.03, 0.011, 10, 28), S.m.chrome, 'socket', [-0.078, 0.2, 0], [0, PI / 2, 0]));
  const plug = P.plug(S); obj.add(plug); const cablePts = [[-0.2, 0.2, 0], [-0.27, 0.19, 0.01], [-0.28, 0.08, 0.06], [-0.2, 0.025, 0.12], [-0.08, 0.02, 0.15]];
  const cable = K.mesh(K.tube(cablePts, 0.016, 40, 8), S.m.accent, 'cable'); obj.add(cable); const route = K.curve(cablePts.slice().reverse());
  const data = [0, 1, 2].map(() => { const d = K.mesh(new T.SphereGeometry(0.018, 14, 10), K.M.emit(0xffffff, 1.6, 0x0a1a24), 'data'); obj.add(d); return d; });
  return (t, p) => { const { E, seg, bump } = K; const out = E.out(seg(p, 0.02, 0.16)), push = E.in(seg(p, 0.16, 0.34)); plug.position.set(-0.158 - 0.07 * out * (1 - push), 0.2, 0);
    cable.position.x = plug.position.x + 0.158; K.sq(globe, 1 - 0.05 * bump(p, 0.34, 0.44)); globe.children[0].rotation.y = t * 0.3 + E.io(seg(p, 0.34, 0.92)) * PI * 2;
    data.forEach((d, i) => { const k = seg(p, 0.38 + i * 0.09, 0.66 + i * 0.09); d.visible = k > 0 && k < 1; if (d.visible) { d.position.copy(route.getPoint(1 - k)); d.position.x += cable.position.x; } });
    fx.pulse.position.set(-0.078, 0.2, 0); fx.pulse.rotation.set(0, PI / 2, 0); fx.pulse.at(seg(p, 0.34, 0.6)); fx.ok.position.set(0.07, 0.004, 0); fx.ok.at(seg(p, 0.62, 0.92)); S.glint(bump(p, 0.48, 0.74), [0.12, 0.31, 0.1]); }; };

/* ───────────── rows: id, name, category, emotion, use, builder, options (dur, fit, accent) ───────────── */
const ROWS = [
  ['grep', 'Grep', 'search', 'scans down to the match', 'Search file contents', B.grep, { fit: [0.34, 0.2, 0.12] }],
  ['glob', 'Glob', 'search', 'the wildcard dives, files fan out', 'Find files by pattern', B.glob, { fit: [0.35, 0.24, 0.16] }],
  ['tree', 'Tree', 'read', 'the branch grows its folders', 'List a folder tree', B.tree, { dur: 2.4, fit: [0.31, 0.21, 0.12] }],
  ['patch', 'Patch', 'write', 'diff sheets slap down in turn', 'Apply a patch or multi-edit', B.patch, { dur: 2.8, fit: [0.32, 0.21, 0.12] }],
  ['write', 'Write file', 'write', 'lines write in, the plus pops', 'Create or overwrite a file', B.write, { fit: [0.32, 0.22, 0.12] }],
  ['delete', 'Delete file', 'write', 'the page drops in, the lid slams', 'Delete a file', B.delete, { dur: 2.8, fit: [0.32, 0.25, 0.16] }],
  ['job', 'Background job', 'shell', 'the timer orbits, the run completes', 'Start, read or wait on a background job', B.job, { dur: 3, fit: [0.33, 0.18, 0.14] }],
  ['kill', 'Stop job', 'shell', 'the stop puck slams', 'Stop a running job', B.kill, { accent: SIG.bad, dur: 2.4, fit: [0.3, 0.2, 0.1] }],
  ['git', 'Git', 'git', 'a change merges home', 'Git status, diff and log', B.git, { fit: [0.32, 0.19, 0.12] }],
  ['web-fetch', 'Web fetch', 'web', 'the plug clicks in, data runs home', 'Fetch a web page', B.webFetch, { dur: 2.8, fit: [0.33, 0.19, 0.12] }],
];

/* ───────────── tool name → icon: the twenty 't-' objects, plus utility objects that already fit ───────────── */
const ICONS = {
  read_file: 't-read', view_file: 't-read', list_files: 't-tree', tree: 't-tree', glob: 't-glob', find: 't-glob', grep: 't-grep', search: 't-grep',
  edit_file: 't-edit', replace: 't-edit', multi_edit: 't-patch', apply_patch: 't-patch', write_file: 't-write', create_file: 't-write', move_file: 't-write', delete_file: 't-delete',
  run_command: 't-shell', shell: 't-shell', exec: 't-shell', job_start: 't-job', job_read: 't-job', job_wait: 't-job', job_kill: 't-kill', kill: 't-kill',
  git_status: 't-git', git_diff: 't-git', git_log: 't-git', run_tests: 't-test', test: 't-test', web_fetch: 't-web-fetch', fetch: 't-web-fetch', web_search: 't-web-search',
  view_image: 't-view-image', notebook_edit: 't-notebook', ask_user: 't-ask-user', subagent: 't-subagent', task: 't-subagent',
  update_todos: 'u-todo-list', todo: 'u-todo-list', check_preview: 'u-browser', run_in_preview: 'u-browser', preview: 'u-browser', lint: 'u-lint', diff: 'u-diff', approval: 'u-approval-coin',
};
const CAT = (window.OPENDEVV_3D = window.OPENDEVV_3D || { robots: [], utility: [], collections: {} });
CAT.toolCategories = Object.fromEntries(Object.entries(CATS).map(([k, [label, c]]) => [k, { label, color: hex(c) }]));
CAT.toolIcons = ICONS;
// Icon id for a harness tool name: exact names first, then MCP and graph families, then the generic tool call.
CAT.toolIcon = (name) => { const n = String(name || ''); if (ICONS[n]) return ICONS[n]; if (/^mcp/i.test(n) || n.includes('__')) return 'u-mcp-plug'; if (/^graph_/.test(n)) return 't-graph'; return 'u-tool-call'; };
CAT.tools = (CAT.tools || []).concat(ROWS.map(([id, name, cat, emotion, use], i) => ({ id: 't-' + id, n: (CAT.tools || []).length + i + 1, name, cat, emotion, use })));
ROWS.forEach(([id, name, cat, emotion, use, build, o = {}]) => ST.object('t-' + id, { name, group: 'tool', cat, accent: o.accent || CATS[cat][1], dur: o.dur || 2.6, fit: o.fit, emotion, use, build }));
ST.catalog(ROWS.map(([id, name, , emotion, use]) => ['t-' + id, name, 'tool', emotion, use, FILE]));
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { tools: { name: "Tool icons", file: "opendevv-gl-tools.js", version: '1.0.0', date: '2026-12-17', count: 10, note: "Grep, glob, tree, patch, write, delete, job, stop, git, web fetch" } });
