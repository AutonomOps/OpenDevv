/* Sheroo 3D · Forge archetypes D — people, recognition, celebration, care, guidance and time.
 * Same contract as archetypes A (see sheroo-3d-forge.js): one real object per form, dressed by the row's options,
 * hero pose at p = 0 on y = 0 facing +Z, roles for the act library or a pure P.custom(p, P, K, t).
 */
(function () {
  'use strict';
  var FG = window.SHEROO_FORGE = window.SHEROO_FORGE || {};
  FG.arch = FG.arch || {}; FG.groups = FG.groups || {};
  var PI = Math.PI, TAU = PI * 2;
  function def(n, A) { FG.arch[n] = A; }
  function addAll(g, list) { list.forEach(function (b) { g.add(b); }); return list; }
  var PAWN = [0.001, 0, 0.19, 0, 0.2, 0.025, 0.17, 0.05, 0.13, 0.1, 0.105, 0.26, 0.09, 0.42, 0.12, 0.45, 0.12, 0.47, 0.06, 0.5, 0.001, 0.5];
  /** Accessories a pawn can wear: [x, y, z, scale] relative to a pawn whose head sits at y 0.6 (radius 0.11). */
  var WORN = { headset: [0, 0.515, 0, 1.55], cap: [0, 0.665, 0, 2.1], crown: [0, 0.755, 0, 1.4], hardhat: [0, 0.645, 0, 2.0], glasses: [0, 0.605, 0.106, 1.6], tie: [0, 0.35, 0.112, 1.05] };
  function pawn(c, col, name) { return c.G(name || 'pawn', [c.L(PAWN, col, [0, 0, 0], 'pawnBody', 40), c.S(0.11, col, [0, 0.6, 0], null, 'pawnHead', 36, 24)]); }
  function metalOf(c, o) { return o.w.silver ? c.gl(0xDCE1E8, { metalness: 0.6, roughness: 0.22 }, 'silver') : o.w.bronze ? c.gl(0xCD8A55, { metalness: 0.55, roughness: 0.26 }, 'bronze') : 'au'; }
  function lampHex(o, d) { return { green: 0x3FE08F, red: 0xFF5A66, amber: 0xFFB23E, blue: 0x6FA2FF, gold: 0xFFD27A }[o.sig] || d; }

  def('people', { tags: 'people person team user customer employee', forms: {
    // A glossy pawn person: wears a headset, cap, crown, hard hat, glasses or tie; other props float as badges.
    pawn: { fit: [0.46, 0.43, 0.06], act: 'hop', tags: 'person user customer employee role profile', b: function (c, o, P) {
      var col = o.sig ? 'sig' : o.w.white ? 'w' : o.w.dark ? 'ink' : 'b', g = pawn(c, col), rest = [];
      o.props.forEach(function (n) { var w = WORN[n]; if (w) g.add(c.part(n, [w[0], w[1], w[2]], n === 'tie' ? [-0.25, 0, 0] : null, w[3])); else rest.push(n); });
      var bs = addAll(g, c.badges([0.26, 0.78, 0.06], { list: rest.length ? rest : (o.shape ? [o.shape] : []) }));
      if (bs.length) P.act0 = 'pop';
      P.main = g; P.fx = [0, 0.8, 0.1]; return g;
    } },
    // A team: pawns in a shallow arc hop one after another; the lead in the finish colour.
    team: { fit: [0.52, 0.36, 0.08], act: 'wave', tags: 'team group squad department crew colleagues', b: function (c, o, P) {
      var n = Math.max(3, Math.min(5, o.n || 3)), cols = ['w', 'au', 'bl', 'gr', 'am'], kids = [], lead = Math.floor(n / 2), gap = n > 4 ? 0.19 : 0.22;
      for (var i = 0; i < n; i++) { var k = i - (n - 1) / 2, isLead = i === lead, m = pawn(c, isLead ? (o.sig ? 'sig' : 'b') : cols[(i + (i > lead ? 0 : 1)) % 5], 'member'); m.position.set(k * gap, 0, -Math.abs(k) * 0.1); m.scale.setScalar(isLead ? 1 : 0.8); kids.push(m); P.items.push(m); }
      var g = c.G('team', kids); var bs = addAll(g, c.badges([0, 0.9, 0.04])); P.fx = bs.length ? P.fx : [0, 0.8, 0.1];
      return g;
    } },
    // Podium 2-1-3: winners (pawns, or trophies with "cups") drop onto the steps, gold first last.
    podium: { fit: [0.52, 0.34, 0.12], act: 'rain', tags: 'podium winners ranking top three leaderboard contest', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', steps = [[-0.29, 0.2, '2', 'silver'], [0, 0.3, '1', 'au'], [0.29, 0.14, '3', 'bronze']], kids = [], tops = [];
      steps.forEach(function (s) {
        kids.push(c.B(0.28, s[1], 0.32, 0.03, col, [s[0], s[1] / 2, 0], null, 'step'), c.lbl(s[2], 0.12, 0.12, '#FFFFFF', [s[0], s[1] / 2, 0.162], 'place', 150));
        var mt = s[3] === 'au' ? 'au' : metalOf(c, { w: { silver: s[3] === 'silver', bronze: s[3] === 'bronze' } });
        var t = o.w.cups ? c.part('trophy', [s[0], s[1], 0], null, 1.5) : c.G('winner', [c.L(PAWN, mt, [0, 0, 0], 'pawnBody', 32), c.S(0.11, mt, [0, 0.6, 0], null, 'pawnHead', 28, 20)], [s[0], s[1], 0]);
        if (!o.w.cups) t.scale.setScalar(0.5);
        tops.push(t);
      });
      [tops[2], tops[0], tops[1]].forEach(function (t) { kids.push(t); P.items.push(t); });
      P.rainH = 0.5; P.fx = [0, 0.66, 0.1]; return c.G('podium', kids);
    } },
    // Chess piece on a chequered tile (king by default; queen, rook, bishop, knight, pawn).
    chess: { fit: [0.46, 0.32, 0.22], act: 'hop', tags: 'chess strategy plan move leadership decision', b: function (c, o, P) {
      var mat = o.w.black ? 'ink' : o.w.white ? 'w' : (o.sig ? 'sig' : 'b'), base = [0.001, 0, 0.17, 0, 0.18, 0.03, 0.15, 0.05, 0.15, 0.07, 0.11, 0.09], kind = ['queen', 'rook', 'bishop', 'knight', 'pawn'].filter(function (k) { return o.w[k]; })[0] || 'king', kids = [];
      var prof = { king: [0.08, 0.32, 0.07, 0.46, 0.11, 0.49, 0.11, 0.51, 0.06, 0.53, 0.09, 0.6, 0.001, 0.62], queen: [0.08, 0.32, 0.065, 0.46, 0.11, 0.49, 0.11, 0.51, 0.06, 0.53, 0.1, 0.6, 0.001, 0.6], rook: [0.1, 0.3, 0.1, 0.44, 0.13, 0.46, 0.13, 0.55, 0.001, 0.55], bishop: [0.075, 0.3, 0.06, 0.42, 0.1, 0.45, 0.1, 0.47, 0.001, 0.47], knight: [0.12, 0.14, 0.001, 0.14], pawn: [0.07, 0.26, 0.1, 0.28, 0.1, 0.3, 0.001, 0.3] }[kind];
      var piece = c.G('piece', [c.L(base.concat(prof), mat, [0, 0, 0], 'piece', 48)], [0, 0.04, 0]);
      if (kind === 'king') piece.add(c.B(0.03, 0.12, 0.03, 0.008, mat, [0, 0.68, 0], null, 'crossV'), c.B(0.09, 0.03, 0.03, 0.008, mat, [0, 0.69, 0], null, 'crossH'));
      if (kind === 'queen') { for (var i = 0; i < 8; i++) piece.add(c.S(0.018, mat, [Math.cos(i * PI / 4) * 0.09, 0.61, Math.sin(i * PI / 4) * 0.09], null, 'point')); piece.add(c.S(0.03, mat, [0, 0.64, 0], null, 'orb')); }
      if (kind === 'rook') for (var j = 0; j < 4; j++) piece.add(c.B(0.06, 0.05, 0.06, 0.01, mat, [Math.cos(j * PI / 2 + PI / 4) * 0.09, 0.58, Math.sin(j * PI / 2 + PI / 4) * 0.09], null, 'crenel'));
      if (kind === 'bishop') piece.add(c.S(0.075, mat, [0, 0.55, 0], [1, 1.35, 1], 'mitre'), c.S(0.022, mat, [0, 0.66, 0], null, 'finial'));
      if (kind === 'pawn') piece.add(c.S(0.08, mat, [0, 0.37, 0], null, 'head'));
      if (kind === 'knight') { var T = c.T, s = new T.Shape(); [[-0.12, 0], [0.12, 0], [0.1, 0.12], [0.04, 0.2], [0.12, 0.27], [0.15, 0.35], [0.09, 0.44], [-0.02, 0.47], [-0.11, 0.41], [-0.14, 0.27], [-0.1, 0.12]].forEach(function (q, i) { if (i) s.lineTo(q[0], q[1]); else s.moveTo(q[0], q[1]); }); s.closePath(); piece.add(c.X(s, 1, 0.12, mat, [0, 0.375, 0], null, 'horse')); }
      kids.push(c.B(0.8, 0.04, 0.8, 0.02, 'k', [0, 0.02, 0], null, 'board'), c.face('checker', 0.76, 0.76, [0, 0.0405, 0], [-PI / 2, 0, 0], true, 'squares'), piece);
      P.main = piece; P.fx = [0, 0.72, 0.1]; return c.G('chess', kids);
    } }
  } });

  def('celebrate', { tags: 'celebrate award win recognition reward', forms: {
    // Medal on a ribbon (gold, "silver", "bronze"; a symbol or a number): swings on its ribbon.
    medal: { fit: [0.46, 0.48, 0.06], act: 'swing', tags: 'medal award winner recognition achievement', b: function (c, o, P) {
      var mt = metalOf(c, o), rib = o.sig ? 'sig' : 'b';
      var mark = o.n ? c.lbl(String(o.n), 0.18, 0.18, '#FFFFFF', [0, -0.6, 0.026], 'medalNumber', 150) : c.X(c.sym('star'), 0.15, 0.02, 'w', [0, -0.6, 0.026], null, 'medalMark');
      var hang = c.G('medal', [c.B(0.1, 0.44, 0.012, 0.01, rib, [-0.08, -0.22, -0.01], [0, 0, -0.32], 'strapLeft'), c.B(0.1, 0.44, 0.012, 0.01, rib, [0.08, -0.22, -0.01], [0, 0, 0.32], 'strapRight'),
        c.B(0.03, 0.44, 0.014, 0.004, 'w', [-0.08, -0.22, -0.008], [0, 0, -0.32], 'stripe'), c.B(0.03, 0.44, 0.014, 0.004, 'w', [0.08, -0.22, -0.008], [0, 0, 0.32], 'stripe'),
        c.C(0.2, 0.2, 0.04, mt, [0, -0.6, 0], [PI / 2, 0, 0], 'medalDisc', 64), c.O(0.18, 0.012, mt, [0, -0.6, 0.02], null, 'medalRim'), mark], [0, 0.88, 0]);
      P.swing = hang; P.swAx = 'z'; P.swAmp = 0.22; P.fx = [0, 0.3, 0.1]; return c.G('medalScene', [hang]);
    } },
    // Trophy cup with a symbol (or number) on the bowl; turns once to show off (a star on top with "star").
    cup: { fit: [0.48, 0.44, 0.06], act: 'spin', tags: 'trophy cup winner champion award', b: function (c, o, P) {
      var mt = metalOf(c, o), kids = [c.B(0.36, 0.1, 0.26, 0.03, 'ink', [0, 0.05, 0], null, 'base'), c.B(0.2, 0.04, 0.005, 0.01, 'au', [0, 0.05, 0.131], null, 'plaque'),
        c.L([0.001, 0.1, 0.1, 0.1, 0.1, 0.12, 0.04, 0.16, 0.03, 0.26, 0.06, 0.3, 0.001, 0.3], mt, [0, 0, 0], 'stem', 40),
        c.L([0.001, 0.3, 0.06, 0.31, 0.16, 0.38, 0.2, 0.5, 0.21, 0.62, 0.2, 0.63, 0.19, 0.62, 0.18, 0.52, 0.15, 0.42, 0.05, 0.34, 0.001, 0.34], mt, [0, 0, 0], 'bowl', 56),
        c.O(0.08, 0.016, mt, [0.21, 0.5, 0], [0, 0, -PI / 2], 'handleRight', PI), c.O(0.08, 0.016, mt, [-0.21, 0.5, 0], [0, 0, PI / 2], 'handleLeft', PI),
        o.n ? c.lbl(String(o.n), 0.14, 0.14, '#FFFFFF', [0, 0.5, 0.205], 'cupNumber', 150) : c.X(c.sym('star'), 0.13, 0.02, o.sig ? 'sig' : 'w', [0, 0.5, 0.2], null, 'cupMark')];
      if (o.w.star || o.face === 'star') kids.push(c.X('star', 0.16, 0.04, 'au', [0, 0.74, 0], null, 'topStar'));   // 'star' parses as a face name
      var g = c.G('cup', kids); P.main = g; P.fx = [0, 0.66, 0.1]; return g;
    } },
    // Gift box: the lid flips back and the surprise (a prop or symbol) rises out turning.
    giftbox: { fit: [0.48, 0.38, 0.08], act: 'open', tags: 'gift surprise bonus reward present perk welcome', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', rib = o.w.white ? 'w' : 'au';
      var inside = c.G('surprise', [o.props[0] ? c.part(o.props[0], [0, 0, 0], null, 1.6) : c.X(c.sym('star'), 0.22, 0.05, 'au', [0, 0.1, 0], null, 'surprise')], [0, 0.22, 0]);
      var lid = c.G('lid', [c.B(0.56, 0.1, 0.56, 0.03, col, [0, 0.05, 0.28], null, 'lidBox'), c.B(0.09, 0.104, 0.565, 0.01, rib, [0, 0.05, 0.28], null, 'lidRibbon'), c.B(0.565, 0.104, 0.09, 0.01, rib, [0, 0.05, 0.28], null, 'lidRibbon'),
        c.O(0.07, 0.022, rib, [-0.07, 0.14, 0.28], [0, 0, 0.5], 'bowLoop'), c.O(0.07, 0.022, rib, [0.07, 0.14, 0.28], [0, 0, -0.5], 'bowLoop'), c.S(0.035, rib, [0, 0.12, 0.28], null, 'bowKnot')], [0, 0.36, -0.28]);
      P.lid = lid; P.lidAxis = 'x'; P.lidAngle = -1.9; P.rise = inside; P.riseBy = 0.36; P.riseRest = false; P.riseAt = [0, 0.66, 0.05]; P.fx = [0, 0.6, 0.05];
      return c.G('giftbox', [c.B(0.5, 0.36, 0.5, 0.03, col, [0, 0.18, 0], null, 'box'), c.B(0.08, 0.362, 0.505, 0.01, rib, [0, 0.18, 0], null, 'ribbon'), c.B(0.505, 0.362, 0.08, 0.01, rib, [0, 0.18, 0], null, 'ribbon'), inside, lid]);
    } },
    // A bunch of balloons tied to a little weight; they bob and sway.
    balloons: { fit: [0.48, 0.5, 0.06], act: 'float', tags: 'balloons party celebration birthday anniversary', b: function (c, o, P) {
      var n = Math.max(3, Math.min(5, o.n || 3)), at = [[-0.16, 0.72, 0], [0.06, 0.84, -0.06], [0.2, 0.68, 0.05], [-0.04, 0.6, 0.12], [0.3, 0.86, -0.04]], cols = [o.sig ? 'sig' : 'b', 'au', 'bl', 'w', 'gr'], kids = [c.B(0.12, 0.12, 0.12, 0.02, 'w', [0, 0.06, 0], null, 'weight'), c.B(0.03, 0.122, 0.122, 0.006, 'b', [0, 0.06, 0], null, 'weightRibbon')], bs = [];
      for (var i = 0; i < n; i++) { var q = at[i], b = c.G('balloon', [c.S(0.13, cols[i], [0, 0, 0], [1, 1.18, 1], 'balloon', 32, 24), c.K(0.022, 0.03, cols[i], [0, -0.16, 0], [PI, 0, 0], 'knot', 12)], q); bs.push(b); kids.push(b, c.Tb([[q[0], q[1] - 0.175, q[2]], [q[0] * 0.5, (q[1] + 0.12) / 2, q[2] * 0.5], [0, 0.12, 0]], 0.003, 'cream', 'string', 12)); }
      var g = c.G('balloons', kids); P.main = g; P.fx = [0, 0.8, 0.1];
      P.custom = function (p, P2, K, t) { bs.forEach(function (b, i) { b.rotation.z += Math.sin((t || 0) * 1.4 + i * 1.7) * 0.06; b.position.y += Math.sin((t || 0) * 1.1 + i) * 0.008; }); };
      return g;
    } },
    // Cupcake with a candle that lights (anniversaries, milestones, birthdays).
    cupcake: { fit: [0.44, 0.38, 0.06], act: 'light', tags: 'cupcake birthday anniversary milestone celebrate candle', b: function (c, o, P) {
      var r = FG.util.rng(17), frost = c.gl(o.w.choc ? 0x6B3E26 : 0xFFF1F6, { roughness: 0.35 }, 'frosting'), sprCols = ['r', 'bl', 'au', 'gr', 'w'], kids = [c.C(0.17, 0.13, 0.2, o.sig ? 'sig' : 'b', [0, 0.1, 0], null, 'wrapper', 14)];
      [[0.13, 0.055, 0.24], [0.1, 0.05, 0.3], [0.06, 0.04, 0.35]].forEach(function (q) { kids.push(c.O(q[0], q[1], frost, [0, q[2], 0], [PI / 2, 0, 0], 'frostingRing')); });
      kids.push(c.S(0.04, frost, [0, 0.39, 0], null, 'frostingTop'));
      for (var i = 0; i < 12; i++) { var a = r() * TAU, rad = 0.07 + r() * 0.1; kids.push(c.Ca(0.006, 0.018, sprCols[i % 5], [Math.cos(a) * rad, 0.3 + (0.17 - rad) * 0.6, Math.sin(a) * rad], [r() * 3, r() * 3, 0], 'sprinkle')); }
      kids.push(c.C(0.014, 0.014, 0.12, 'w', [0, 0.47, 0], null, 'candle', 16), c.C(0.002, 0.002, 0.02, 'k', [0, 0.54, 0], null, 'wick'), c.S(0.024, c.lamp(0xFFB23E, 0.25, 2.8, 'flame'), [0, 0.57, 0], [1, 1.6, 1], 'flame'));
      P.fx = [0, 0.6, 0.05]; return c.G('cupcake', kids);
    } },
    // Firework: the burst folds away, the shell launches and bursts back into stars (rest pose is the burst).
    firework: { fit: [0.5, 0.48, 0.06], act: 'none', tags: 'firework launch celebrate big news announcement', b: function (c, o, P) {
      var U = FG.util, col = o.sig ? 'sig' : 'b', centre = [0, 0.78, 0], cols = ['au', col, 'bl', 'w', 'gr'], stars = [], dirs = [];
      for (var i = 0; i < 10; i++) { var a = i / 10 * TAU, d = [Math.cos(a), Math.sin(a) * 0.9, Math.sin(a * 2) * 0.3]; dirs.push(d); stars.push(c.X('star4', 0.14, 0.02, cols[i % 5], [centre[0] + d[0] * 0.27, centre[1] + d[1] * 0.27, d[2] * 0.27], null, 'burstStar')); }
      var shell = c.S(0.04, 'au', [0, 0.3, 0], null, 'shell');
      P.custom = function (p, P2, K) {
        var fold = U.seg(p, 0.02, 0.1), k = U.E.out(U.seg(p, 0.36, 0.66)), up = U.E.out(U.seg(p, 0.12, 0.34));
        stars.forEach(function (s, i) { var d = dirs[i], r = p < 0.36 ? 1 - fold : k, sc = p < 0.36 ? 1 - fold : Math.min(1, k * 1.4); s.position.x += d[0] * 0.27 * (r - 1); s.position.y += d[1] * 0.27 * (r - 1) - 0.04 * U.bump(p, 0.5, 0.9); s.position.z += d[2] * 0.27 * (r - 1); s.scale.multiplyScalar(Math.max(0.001, sc)); s.rotation.z += p * 4; });
        shell.position.y += (centre[1] - 0.3) * up; shell.visible = shell.visible && !(p > 0.35 && p < 0.92); if (p >= 0.92) shell.scale.multiplyScalar(U.E.back(U.seg(p, 0.92, 1), 1.6));
        K.puffAt(p, 0.12); K.sparkAt(p, 0.36, centre); K.ringAt(U.seg(p, 0.36, 0.7), 0.5, true, centre); K.haloAt(U.bump(p, 0.34, 0.8) * 0.8, centre);
      };
      return c.G('firework', stars.concat([shell, c.C(0.07, 0.08, 0.26, col, [0, 0.13, 0], null, 'tube', 32), c.O(0.071, 0.01, 'w', [0, 0.2, 0], [PI / 2, 0, 0], 'stripe'), c.O(0.075, 0.01, 'w', [0, 0.08, 0], [PI / 2, 0, 0], 'stripe'), c.C(0.11, 0.12, 0.03, 'ink', [0, 0.015, 0], null, 'base', 32)]));
    } },
    // Star rating: five stars pop in along an arc; o.n of them lit (default 5).
    stars: { fit: [0.5, 0.42, 0.06], act: 'pop', tags: 'stars rating review feedback score satisfaction', b: function (c, o, P) {
      var lit = Math.max(1, Math.min(5, o.n || 5)), kids = [];
      for (var i = 0; i < 5; i++) { var k = i - 2, s = c.G('star' + i, [c.X('star', i === 2 ? 0.22 : 0.17, 0.05, i < lit ? (o.sig ? 'sig' : 'au') : 'cream', [0, 0, 0], null, 'ratingStar')], [k * 0.2, 0.42 + 0.07 * Math.cos(k * 0.7) - 0.02 * Math.abs(k), -Math.abs(k) * 0.04]); kids.push(s); P.items.push(s); }
      P.fx = [0, 0.56, 0.1]; return c.G('stars', kids);
    } },
    // Crown on a velvet cushion (VIP, premium, top customer).
    crown: { fit: [0.44, 0.34, 0.12], act: 'hop', tags: 'crown vip premium king top tier best', b: function (c, o, P) {
      var velvet = c.gl(c.mat(o.sig ? 'sig' : 'b').color.getHex(), { sheen: 1, sheenColor: 0xffffff, roughness: 0.6, clearcoat: 0, metalness: 0 }, 'velvet'), mt = metalOf(c, o);
      var crown = c.G('crown', [c.C(0.15, 0.15, 0.08, mt, [0, 0.04, 0], null, 'band', 48), c.S(0.022, 'r', [0, 0.04, 0.15], null, 'jewel'), c.S(0.018, 'bl', [0.1, 0.04, 0.11], null, 'jewel'), c.S(0.018, 'gr', [-0.1, 0.04, 0.11], null, 'jewel')], [0, 0.13, 0]);
      for (var i = 0; i < 6; i++) { var a = i / 6 * TAU; crown.add(c.K(0.045, 0.1, mt, [Math.cos(a) * 0.13, 0.12, Math.sin(a) * 0.13], null, 'point', 16)); crown.add(c.S(0.016, 'w', [Math.cos(a) * 0.13, 0.18, Math.sin(a) * 0.13], null, 'pearl')); }
      var kids = [c.B(0.52, 0.12, 0.52, 0.06, velvet, [0, 0.06, 0], null, 'cushion'), crown];
      [[0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25]].forEach(function (q) { kids.push(c.S(0.025, 'au', [q[0], 0.06, q[1]], null, 'tassel')); });
      P.main = crown; P.fx = [0, 0.4, 0.1]; return c.G('crownScene', kids);
    } },
    // A cut gem above a plinth: turns once, sparkling (premium, value, rare).
    gem: { fit: [0.44, 0.38, 0.06], act: 'spin', tags: 'gem diamond premium value rare jewel', b: function (c, o, P) {
      var hex = o.w.ruby ? 0xE23C46 : o.w.emerald ? 0x1FAA6E : o.w.amethyst ? 0x9B6CFF : o.w.topaz ? 0xF2BE45 : 0x9FDCFF;
      var gm = c.gl(hex, { roughness: 0.04, metalness: 0.1, transmission: 0.45, thickness: 0.4, ior: 1.9, clearcoat: 1, flatShading: true }, 'gem');
      var gem = c.G('gem', [c.C(0.14, 0.24, 0.1, gm, [0, 0.05, 0], null, 'gemCrown', 8), c.K(0.24, 0.26, gm, [0, -0.13, 0], [PI, 0, 0], 'gemPavilion', 8)], [0, 0.48, 0]);
      P.main = gem; P.spinT = gem; P.fx = [0, 0.5, 0.15];
      return c.G('gemScene', [c.C(0.18, 0.2, 0.1, 'w', [0, 0.05, 0], null, 'plinth', 48), c.O(0.19, 0.01, 'au', [0, 0.1, 0], [PI / 2, 0, 0], 'plinthRim'), gem]);
    } }
  } });

  def('care', { tags: 'care support guidance help', forms: {
    // Ring buoy on a hook: swings, red and white (support, rescue, help).
    lifebuoy: { fit: [0.46, 0.46, 0.06], act: 'swing', tags: 'lifebuoy help support rescue save escalation', b: function (c, o, P) {
      var T = c.T, red = o.sig ? 'sig' : 'r', kids = [];
      for (var i = 0; i < 8; i++) kids.push(c.O(0.24, 0.07, i % 2 ? 'w' : red, [0, 0, 0], [0, 0, i * PI / 4], 'segment', PI / 4 + 0.002));
      [PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4].forEach(function (a) { var band = c.O(0.075, 0.009, 'cream', [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0], null, 'ropeBand'); band.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(-Math.sin(a), Math.cos(a), 0)); kids.push(band); });
      var buoy = c.G('buoy', kids, [0, -0.36, 0]), hang = c.G('hang', [buoy, c.Tb([[0, -0.07, 0], [0, 0.02, 0]], 0.01, 'cream', 'rope', 4)], [0, 0.86, 0]);
      P.swing = hang; P.swAx = 'z'; P.swAmp = 0.25; P.fx = [0, 0.5, 0.1];
      return c.G('lifebuoy', [c.C(0.016, 0.016, 0.08, 'k', [0, 0.88, -0.03], [PI / 2, 0, 0], 'hook'), hang]);
    } },
    // Lighthouse: the lantern lights and the beam sweeps round (guidance, onboarding, direction).
    lighthouse: { fit: [0.48, 0.5, 0.06], act: 'light', tags: 'lighthouse guidance beacon direction onboarding safe', b: function (c, o, P) {
      var red = o.sig ? 'sig' : 'r', rock = c.gl(0x8C94A3, { roughness: 0.5, clearcoat: 0.3, flatShading: true }, 'rock'), kids = [c.S(0.3, rock, [0, 0, 0], [1, 0.35, 1], 'rock', 9, 6)];
      for (var i = 0; i < 4; i++) { var y0 = 0.05 + i * 0.15, r0 = 0.16 - i * 0.015; kids.push(c.C(r0 - 0.015, r0, 0.15, i % 2 ? 'w' : red, [0, y0 + 0.075, 0], null, 'towerBand', 32)); }
      var beamM = new c.T.MeshBasicMaterial({ color: 0xFFE3A3, transparent: true, opacity: 0.32, depthWrite: false }); beamM.name = 'beam';
      var beam = c.G('beam', [c.K(0.11, 0.46, beamM, [0.25, 0, 0], [0, 0, PI / 2], 'beamRight', 24), c.K(0.11, 0.46, beamM, [-0.25, 0, 0], [0, 0, -PI / 2], 'beamLeft', 24)], [0, 0.76, 0]);
      kids.push(c.C(0.15, 0.15, 0.03, 'ink', [0, 0.665, 0], null, 'gallery', 32), c.S(0.05, c.lamp(0xFFE3A3, 0.35, 2.6, 'lantern'), [0, 0.76, 0], null, 'lamp'), c.C(0.085, 0.085, 0.13, 'g', [0, 0.75, 0], null, 'lanternGlass', 24),
        c.K(0.12, 0.1, red, [0, 0.865, 0], null, 'roof', 24), c.S(0.016, 'au', [0, 0.925, 0], null, 'finial'), beam);
      P.spinners = [[beam, 'y', 1]]; P.fx = [0, 0.76, 0.1]; return c.G('lighthouse', kids);
    } },
    // Compass: the needle spins and settles on north (direction, strategy, north star).
    compass: { fit: [0.44, 0.12, 0.8], act: 'none', tags: 'compass direction strategy north star navigate', b: function (c, o, P) {
      var U = FG.util, mt = metalOf(c, o), needle = c.G('needle', [c.K(0.035, 0.22, o.sig ? 'sig' : 'r', [0, 0, -0.11], [-PI / 2, 0, 0], 'north', 4), c.K(0.035, 0.22, 'w', [0, 0, 0.11], [PI / 2, 0, 0], 'south', 4), c.S(0.022, mt, [0, 0.01, 0], null, 'pivot')], [0, 0.1, 0]);
      needle.scale.y = 0.4; var kids = [c.C(0.32, 0.32, 0.08, mt, [0, 0.04, 0], null, 'case', 64), c.C(0.28, 0.28, 0.01, 'w', [0, 0.081, 0], null, 'face', 64), c.X('tri', 0.06, 0.01, 'r', [0, 0.088, -0.22], [-PI / 2, 0, 0], 'northMark')];
      for (var i = 0; i < 4; i++) { var a = i * PI / 2; kids.push(c.B(0.012, 0.004, 0.05, 0.002, 'ink', [Math.sin(a) * 0.23, 0.088, -Math.cos(a) * 0.23], [0, -a, 0], 'tick')); }
      kids.push(needle, c.S(0.28, 'g', [0, 0.08, 0], [1, 0.22, 1], 'glassDome', 40, 16));
      P.custom = function (p, P2, K) { needle.rotation.y += -0.35 * U.bump(p, 0, 0.12) + TAU * U.E.out(U.seg(p, 0.12, 0.6)) + U.wob(p, 0.6, 0.95, 4) * 0.25; K.ringAt(U.seg(p, 0.5, 0.86), 0.55); K.sparkAt(p, 0.6, [0, 0.14, -0.2]); K.haloAt(U.bump(p, 0.5, 0.9) * 0.4, [0, 0.14, 0]); };
      return c.G('compass', kids);
    } },
    // Signpost: arrow boards wobble as they settle on their directions (next steps, choices).
    signpost: { fit: [0.48, 0.46, 0.06], act: 'none', tags: 'signpost direction next steps options choice path', b: function (c, o, P) {
      var U = FG.util, T = c.T, n = Math.max(2, Math.min(3, o.n || 3)), cols = [o.sig ? 'sig' : 'b', 'w', 'au'], boards = [], kids = [c.C(0.028, 0.032, 0.92, 'wood', [0, 0.46, 0], null, 'post', 16), c.S(0.14, 'leaf', [0, 0, 0], [1, 0.3, 1], 'grass', 16, 8)];
      var sh = new T.Shape(); [[-0.22, 0.06], [0.16, 0.06], [0.24, 0], [0.16, -0.06], [-0.22, -0.06]].forEach(function (q, i) { if (i) sh.lineTo(q[0], q[1]); else sh.moveTo(q[0], q[1]); }); sh.closePath();
      for (var i = 0; i < n; i++) { var dir = i % 2 ? -1 : 1, b = c.G('board' + i, [c.X(sh, 1, 0.03, cols[i], [dir * 0.2, 0, 0], [0, dir > 0 ? 0 : PI, 0], 'arrowBoard'), c.B(0.2, 0.02, 0.006, 0.01, i === 1 ? 'b' : 'w', [dir * 0.17, 0, 0.018], null, 'boardLine')], [0, 0.8 - i * 0.16, 0], [0, dir * 0.25, 0]); boards.push(b); kids.push(b); }
      P.custom = function (p, P2, K) { boards.forEach(function (b, i) { b.rotation.y += U.wob(p, 0.12 + i * 0.08, 0.7 + i * 0.08, 4) * 0.5; }); K.ringAt(U.seg(p, 0.3, 0.7), 0.5); K.sparkAt(p, 0.3, [0.2, 0.8, 0.05]); K.haloAt(U.bump(p, 0.2, 0.8) * 0.35, [0, 0.7, 0.05]); };
      return c.G('signpost', kids);
    } },
    // Anchor on its ring: swings and settles (retention, stability, grounding).
    anchor: { fit: [0.46, 0.46, 0.06], act: 'swing', tags: 'anchor retention stability steady loyal', b: function (c, o, P) {
      var mt = o.w.metal ? 'steel' : (o.sig ? 'sig' : 'b'), e = 0.35;
      var a = c.G('anchor', [c.O(0.06, 0.018, mt, [0, -0.06, 0], null, 'ring'), c.C(0.025, 0.025, 0.52, mt, [0, -0.36, 0], null, 'shank', 20), c.Ca(0.02, 0.26, mt, [0, -0.18, 0], [0, 0, PI / 2], 'stock'),
        c.O(0.22, 0.03, mt, [0, -0.42, 0], [0, 0, PI + e], 'arms', PI - 2 * e), c.K(0.05, 0.1, mt, [Math.cos(PI + e) * 0.22, -0.42 + Math.sin(PI + e) * 0.22 + 0.03, 0], [0, 0, 0.6], 'fluke', 16), c.K(0.05, 0.1, mt, [Math.cos(-e) * 0.22, -0.42 + Math.sin(-e) * 0.22 + 0.03, 0], [0, 0, -0.6], 'fluke', 16), c.S(0.03, mt, [0, -0.64, 0], null, 'crown')], [0, 0.86, 0]);
      P.swing = a; P.swAx = 'z'; P.swAmp = 0.22; P.fx = [0, 0.4, 0.1]; return c.G('anchorScene', [c.C(0.016, 0.016, 0.08, 'k', [0, 0.88, -0.03], [PI / 2, 0, 0], 'hook'), a]);
    } },
    // Little house: the front door swings open on a warm light (home, welcome, onboarding).
    house: { fit: [0.48, 0.38, 0.08], act: 'open', tags: 'house home welcome onboarding base account', b: function (c, o, P) {
      var T = c.T, col = o.sig ? 'sig' : 'b', roof = new T.Shape(); roof.moveTo(-0.34, 0); roof.lineTo(0.34, 0); roof.lineTo(0, 0.26); roof.closePath();
      var door = c.G('door', [c.B(0.14, 0.22, 0.02, 0.02, o.w.wood ? 'wood' : col, [0.07, 0, 0], null, 'doorPanel'), c.S(0.012, 'au', [0.12, 0, 0.014], null, 'knob')], [-0.07, 0.14, 0.222]);
      var kids = [c.B(0.56, 0.38, 0.44, 0.03, 'w', [0, 0.19, 0], null, 'walls'), c.X(roof, 1, 0.52, col, [0, 0.51, 0], null, 'roof'), c.B(0.08, 0.16, 0.08, 0.01, col, [0.16, 0.58, -0.08], null, 'chimney'),
        c.B(0.12, 0.2, 0.005, 0.01, c.lamp(0xFFD27A, 0.1, 1.8, 'doorway'), [0, 0.14, 0.219], null, 'doorway'), door, c.B(0.18, 0.006, 0.08, 0.004, 'am', [0, 0.003, 0.28], null, 'doormat')];
      [-0.18, 0.18].forEach(function (x) { kids.push(c.B(0.1, 0.1, 0.01, 0.01, c.lamp(0xFFE3A3, 0.2, 1.6, 'window'), [x, 0.24, 0.222], null, 'window'), c.B(0.004, 0.1, 0.014, 0.002, 'w', [x, 0.24, 0.226], null, 'mullion'), c.B(0.1, 0.004, 0.014, 0.002, 'w', [x, 0.24, 0.226], null, 'mullion')); });
      var g = c.G('house', kids); addAll(g, c.badges([0.22, 0.78, 0.08]));
      P.door = door; P.doorAngle = -1.6; P.fx = [0, 0.2, 0.3]; P.riseAt = [0, 0.2, 0.3]; return g;
    } },
    // Umbrella: open canopy that sways (coverage, protection, policy, insurance).
    umbrella: { fit: [0.48, 0.44, 0.06], act: 'swing', tags: 'umbrella protection coverage policy insurance safe', b: function (c, o, P) {
      var T = c.T, hex = c.mat(o.sig ? 'sig' : 'b').color.getHex(), can = new T.Mesh(new T.ConeGeometry(0.42, 0.2, 8, 1, true), c.gl(hex, { side: T.DoubleSide }, 'canopy')); can.name = c.nm('canopy'); can.position.set(0, 0.72, 0);
      var kids = [can, c.C(0.008, 0.012, 0.08, 'k', [0, 0.85, 0], null, 'tip', 8), c.C(0.012, 0.012, 0.64, 'k', [0, 0.42, 0], null, 'shaft', 12), c.O(0.05, 0.016, 'wood', [0.05, 0.12, 0], [0, 0, PI], 'handle', PI)];
      for (var i = 0; i < 8; i++) { var a = i / 8 * TAU + PI / 8; kids.push(c.S(0.012, 'k', [Math.cos(a) * 0.415, 0.62, Math.sin(a) * 0.415], null, 'ribTip')); }
      var pv = c.G('umbrella', kids, [0, 0, 0]); P.swing = pv; P.swAx = 'z'; P.swAmp = 0.12; P.fx = [0, 0.8, 0.1]; return c.G('umbrellaScene', [pv]);
    } },
    // Pulse monitor: the heartbeat line draws across the screen (health score, pulse check).
    pulse: { fit: [0.5, 0.42, 0.06], act: 'draw', tags: 'pulse heartbeat health score monitor vital', b: function (c, o, P) {
      var col = lampHex(o, 0x3FE08F), lineM = c.lamp(col, 1.1, 1.6, 'pulseLine'), pts = [[-0.36, 0], [-0.2, 0], [-0.14, 0.05], [-0.1, -0.04], [-0.06, 0.18], [-0.02, -0.12], [0.02, 0.02], [0.08, 0], [0.14, 0], [0.18, 0.04], [0.22, 0], [0.36, 0]].map(function (q) { return [q[0], q[1] - 0.02, 0.036]; });
      var line = c.Tb(pts, 0.011, lineM, 'pulse', 160), tip = c.S(0.026, c.lamp(col, 1.4, 2, 'pulseTip'), pts[pts.length - 1], null, 'pulseTip'), kids = [c.B(0.9, 0.6, 0.06, 0.05, o.sig ? 'sig' : 'b', null, null, 'monitorFrame'), c.B(0.8, 0.5, 0.004, 0.03, 'ink', [0, 0, 0.031], null, 'screen')];
      for (var i = 0; i < 3; i++) kids.push(c.B(0.76, 0.003, 0.002, 0.001, c.gl(0x2E5E48, { roughness: 0.6 }, 'grid'), [0, -0.15 + i * 0.15, 0.034], null, 'gridLine'));
      kids.push(line, tip, c.X('heart', 0.06, 0.01, 'r', [-0.32, 0.19, 0.04], null, 'heartIcon'));
      var g = c.G('monitor', kids, [0, 0.44, 0], [-0.05, 0, 0]); P.draw = line; P.curve = line.userData.curve; P.pen = tip; P.fx = [0.36, 0.44, 0.1];
      return c.G('pulseScene', [c.B(0.3, 0.05, 0.18, 0.02, 'k', [0, 0.025, -0.02], null, 'foot'), c.B(0.06, 0.12, 0.03, 0.01, 'k', [0, 0.1, -0.04], null, 'neck'), g]);
    } },
    // Traffic light: steps red, amber, then settles on its status (green by default).
    traffic: { fit: [0.44, 0.46, 0.06], act: 'none', tags: 'traffic light status rag health go stop ready', b: function (c, o, P) {
      var U = FG.util, fin = o.sig === 'red' ? 0 : o.sig === 'amber' ? 1 : 2, cols = [0xFF4A55, 0xFFB23E, 0x3FE08F], lamps = [], kids = [c.B(0.26, 0.64, 0.18, 0.06, 'ink', [0, 0.52, 0], null, 'housing'), c.C(0.022, 0.022, 0.22, 's', [0, 0.11, 0], null, 'pole', 12), c.C(0.1, 0.12, 0.03, 'ink', [0, 0.015, 0], null, 'base', 24)];
      [0.7, 0.52, 0.34].forEach(function (y, i) { var L = c.lamp(cols[i], 0.12, 2.6, 'signal'); lamps.push(L); kids.push(c.S(0.065, L, [0, y, 0.07], [1, 1, 0.5], 'signal'), c.O(0.078, 0.012, 'ink', [0, y, 0.1], null, 'hood', PI)); });
      P.custom = function (p, P2, K) { var st = p < 0.1 ? fin : p < 0.14 ? -1 : p < 0.3 ? 0 : p < 0.42 ? 1 : 2; st = st < 0 ? -1 : Math.min(st, fin); P2.lamps.forEach(function (L, i) { L.m.emissiveIntensity = i === st ? L.k1 : L.k0; }); var y = [0.7, 0.52, 0.34][fin]; K.ringAt(U.seg(p, 0.42, 0.8), 0.45, true, [0, y, 0.1]); K.sparkAt(p, 0.42, [0, y, 0.12]); K.haloAt(U.bump(p, 0.4, 0.9) * 0.6, [0, y, 0.1]); };
      return c.G('trafficLight', kids);
    } },
    // Bridge between two cliffs: a figure walks across (bridging a gap, handover, partnership).
    bridge: { fit: [0.52, 0.3, 0.14], act: 'travel', tags: 'bridge gap connect handover partnership transition', b: function (c, o, P) {
      var rock = c.gl(0x9AA2AE, { roughness: 0.5, clearcoat: 0.3 }, 'rock'), kids = [c.B(0.5, 0.02, 0.4, 0.01, 'sky', [0, 0.01, 0], null, 'river')];
      [-1, 1].forEach(function (s) { kids.push(c.B(0.26, 0.34, 0.4, 0.04, rock, [s * 0.37, 0.17, 0], null, 'cliff'), c.B(0.26, 0.04, 0.4, 0.02, 'leaf', [s * 0.37, 0.36, 0], null, 'grass')); });
      var arch = []; for (var i = 0; i <= 8; i++) { var x = -0.26 + i * 0.065; arch.push([x, 0.38 + 0.05 * Math.cos(x / 0.26 * PI / 2), 0]); }
      arch.forEach(function (q) { kids.push(c.B(0.05, 0.016, 0.22, 0.004, 'wood', [q[0], q[1], 0], [0, 0, -q[0] * 0.6], 'plank')); });
      [-0.11, 0.11].forEach(function (z) { kids.push(c.Tb(arch.map(function (q) { return [q[0], q[1] + 0.1, z]; }), 0.008, o.sig ? 'sig' : 'b', 'rail', 32)); });
      var walker = c.G('walker', [c.K(0.04, 0.11, 'ink', [0, 0.055, 0], null, 'walkerBody', 20), c.S(0.03, 'ink', [0, 0.14, 0], null, 'walkerHead')], [-0.38, 0.38, 0]); kids.push(walker);
      P.traveler = walker; P.path = [[-0.38, 0.38, 0], [-0.13, 0.43, 0], [0.13, 0.43, 0], [0.38, 0.38, 0]]; P.hopH = 0.02; P.fx = [0.38, 0.5, 0.05]; return c.G('bridge', kids);
    } }
  } });

  def('time', { tags: 'time schedule speed deadline', forms: {
    // Stopwatch: the start button clicks and the hand sweeps to its reading (green quick, red slow).
    stopwatch: { fit: [0.44, 0.46, 0.06], act: 'sweep', tags: 'stopwatch timer speed response time sla fast', b: function (c, o, P) {
      var U = FG.util, col = o.sig ? 'sig' : 'b', r = o.sig === 'green' ? 0.22 : o.sig === 'red' ? 0.85 : o.sig === 'amber' ? 0.55 : 0.4;
      var btn = c.G('button', [c.C(0.035, 0.035, 0.06, 'chrome', [0, 0, 0], null, 'crownButton', 16), c.O(0.05, 0.012, 'chrome', [0, 0.07, 0], null, 'bow')], [0, 0.73, 0]);
      var hand = c.G('hand', [c.B(0.016, 0.2, 0.01, 0.005, 'r', [0, 0.09, 0.048], null, 'handBar'), c.S(0.024, 'k', [0, 0, 0.048], null, 'hub')], [0, 0.42, 0]);
      var kids = [c.C(0.28, 0.28, 0.08, col, [0, 0.42, 0], [PI / 2, 0, 0], 'case', 64), c.C(0.24, 0.24, 0.01, 'w', [0, 0.42, 0.041], [PI / 2, 0, 0], 'face', 64), btn, c.C(0.022, 0.022, 0.06, 'chrome', [0.2, 0.64, 0], [0, 0, -0.75], 'sideButton', 12), hand];
      for (var i = 0; i < 12; i++) { var a = i / 12 * TAU; kids.push(c.B(0.008, i % 3 ? 0.02 : 0.04, 0.004, 0.002, 'ink', [Math.sin(a) * 0.2, 0.42 + Math.cos(a) * 0.2, 0.047], [0, 0, -a], 'tick')); }
      P.needle = hand; P.n0 = 0; P.n1 = -TAU; P.nRest = r; P.nTo = r; hand.rotation.z = -TAU * r;
      P.custom = function (p) { btn.position.y -= 0.025 * U.bump(p, 0.04, 0.14); };
      P.fx = [0, 0.42, 0.1]; return c.G('stopwatch', kids);
    } },
    // Alarm clock: rattles between its bells (reminders, renewals, wake-up calls).
    alarm: { fit: [0.46, 0.42, 0.06], act: 'shake', tags: 'alarm clock reminder renewal deadline wake up alert', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', bell = o.w.silver ? 'chrome' : 'au', kids = [c.C(0.24, 0.24, 0.12, col, [0, 0.36, 0], [PI / 2, 0, 0], 'body', 48), c.C(0.2, 0.2, 0.01, 'w', [0, 0.36, 0.061], [PI / 2, 0, 0], 'face', 48),
        c.B(0.016, 0.13, 0.008, 0.004, 'ink', [0, 0.41, 0.07], null, 'minuteHand'), c.B(0.014, 0.09, 0.008, 0.004, 'ink', [0.03, 0.34, 0.07], [0, 0, -2.2], 'hourHand'), c.S(0.016, 'ink', [0, 0.36, 0.072], null, 'hub'),
        c.S(0.1, bell, [-0.16, 0.6, 0], [1, 0.75, 1], 'bellLeft', 32, 16), c.S(0.1, bell, [0.16, 0.6, 0], [1, 0.75, 1], 'bellRight', 32, 16), c.C(0.012, 0.012, 0.1, 'ink', [0, 0.62, 0], null, 'hammerStem', 8), c.S(0.025, 'ink', [0, 0.68, 0], null, 'hammer'),
        c.C(0.03, 0.04, 0.08, 'ink', [-0.14, 0.06, 0], [0, 0, 0.4], 'leg', 12), c.C(0.03, 0.04, 0.08, 'ink', [0.14, 0.06, 0], [0, 0, -0.4], 'leg', 12)];
      P.fx = [0, 0.6, 0.1]; return c.G('alarmClock', kids);
    } },
    // Coffee mug with rising steam (coffee chats, breaks, stand-ups, 1:1s); a #symbol on the side.
    mug: { fit: [0.44, 0.36, 0.06], act: 'hop', tags: 'coffee mug break chat standup one on one morning', b: function (c, o, P) {
      var col = o.sig ? 'sig' : o.w.white ? 'w' : 'b', steamM = c.gl(0xffffff, { transparent: true, opacity: 0.55, roughness: 0.3, clearcoat: 0, depthWrite: false }, 'steam'), steam = [];
      for (var i = 0; i < 3; i++) { var x = (i - 1) * 0.06; steam.push(c.Tb([[x, 0, 0], [x + 0.03, 0.06, 0], [x - 0.02, 0.12, 0], [x + 0.02, 0.18, 0]], 0.01, steamM, 'steam', 24)); }
      var puff = c.G('steam', steam, [0, 0.36, 0]);
      var kids = [c.L([0.001, 0, 0.16, 0, 0.17, 0.02, 0.17, 0.34, 0.155, 0.34, 0.155, 0.03, 0.001, 0.03], col, [0, 0, 0], 'mugBody', 48), c.C(0.152, 0.152, 0.01, c.gl(0x6B3E26, { roughness: 0.25 }, 'coffee'), [0, 0.29, 0], null, 'coffee', 40),
        c.O(0.08, 0.025, col, [0.19, 0.18, 0], [0, 0, -PI / 2], 'handle', PI), puff];
      if (o.shape) kids.push(c.X(o.shape, 0.12, 0.02, col === 'w' ? 'b' : 'w', [0, 0.18, 0.172], null, 'mugMark'));
      var g = c.G('mug', kids); P.main = g; P.fx = [0, 0.5, 0.1];
      P.custom = function (p, P2, K, t) { steam.forEach(function (s, i) { var k = (((t || 0) * 0.5 + p + i / 3) % 1); s.position.y += k * 0.08; s.scale.setScalar(0.6 + 0.4 * Math.sin(k * PI)); }); };
      return g;
    } }
  } });

  FG.groups.d = true;
  if (FG.tick) FG.tick();
})();
