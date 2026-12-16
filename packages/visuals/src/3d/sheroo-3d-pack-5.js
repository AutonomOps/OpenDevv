/* Sheroo 3D · pack 5 of 8 · Data and growth · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var gray = function (n) { return H.gloss(0xD4CEC8, { roughness: 0.45 }, n || 'gridGray'); };
    var goldMat = function (n) { return H.gloss(0xF2C14E, { roughness: 0.2, metalness: 0.35 }, n || 'gold'); };
    var extr = function (shape, d, b) { return new H.T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 }); };
    var tubeOn = function (geo, segs, radial, k) { geo.setDrawRange(0, Math.floor(Math.max(0, Math.min(1, k)) * segs) * radial * 6); };
    var label = function (txt, col, pw, ph, n) { return H.label(txt, { pw: pw || 0.2, ph: ph || 0.1, size: 90, w: 256, h: 128, color: col || '#16181F', name: n || 'label' }); };

    // 1 ─ Line chart: the line wipes away, then draws left to right, each point pops as it passes and the last one turns green.
    F('linechart', 'Line chart', 'data', 'line chart trend growth graph metrics analytics up over time', 'Draws up', function (m) {
      var plate = M(rbox(0.7, 0.46, 0.03, 0.05), m.white, 'plate');
      var g = gray(), grid = [0, 1, 2, 3].map(function (i) { return M(rbox(0.6, 0.004, 0.004, 0.001), g, 'grid' + i, [0, -0.15 + i * 0.1, 0.017]); });
      var pts = [[-0.28, -0.14], [-0.17, -0.06], [-0.06, -0.09], [0.05, 0.02], [0.16, -0.01], [0.27, 0.16]].map(function (q) { return [q[0], q[1], 0.03]; });
      var curve = new H.T.CatmullRomCurve3(pts.map(V3)), geo = new H.T.TubeGeometry(curve, 80, 0.012, 10, false);
      var line = M(geo, m.body, 'trendLine');
      var dots = pts.map(function (q, i) { return M(H.sph(i === 5 ? 0.03 : 0.02, 18, 12), i === 5 ? m.green : m.white, 'point' + i, q); });
      var c = grp('chart', [plate, line].concat(grid, dots), [0, 0.3, 0]); c.rotation.x = -0.1;
      return { root: grp('linechart', [c]), geo: geo, dots: dots };
    }, function (p, P, K) {
      var k = p < 0.12 ? 1 - E.io(seg(p, 0, 0.1)) : E.io(seg(p, 0.14, 0.42));
      tubeOn(P.geo, 80, 10, k);
      P.dots.forEach(function (d, i) { var at = i / 5; show(d, k >= at - 0.001 ? 1 + 0.6 * bump(p, 0.14 + at * 0.28, 0.2 + at * 0.28) : 0); });
      K.sparkAt(p, 0.42, [0.27, 0.46, 0.06]); K.ringAt(seg(p, 0.42, 0.76), 0.4, true, [0.27, 0.46, 0.05]); K.haloAt(bump(p, 0.42, 0.74) * 0.6, [0.27, 0.46, 0.05]);
    }, [0.46, 0.3, 0.06]);

    // 2 ─ Scatter plot: the points jitter apart, then snap into a rising trend and the fitted line drops into place.
    F('scatter', 'Scatter plot', 'data', 'scatter plot correlation data points regression trend insight analysis', 'Finds the trend', function (m) {
      var r = H.rng(5), base = [], noise = [], dots = [];
      var floor = M(rbox(0.6, 0.5, 0.02, 0.04), m.white, 'floor', [0, 0.01, 0], [-PI / 2, 0, 0]);
      var axX = M(rbox(0.56, 0.014, 0.014, 0.004), m.dark, 'axisX', [0, 0.025, 0.22]), axY = M(rbox(0.014, 0.4, 0.014, 0.004), m.dark, 'axisY', [-0.27, 0.22, 0.22]);
      for (var i = 0; i < 14; i++) { var x = -0.22 + i * 0.034, y = 0.06 + i * 0.022 + (r() - 0.5) * 0.06; base.push([x, y, 0.2 - r() * 0.3]); noise.push([(r() - 0.5) * 0.3, (r() - 0.5) * 0.25, (r() - 0.5) * 0.2]); dots.push(M(H.sph(0.018, 14, 10), i === 13 ? goldMat('outlier') : m.blue, 'dot' + i, base[i])); }
      var fit = grp('fitLine', [M(H.cyl(0.008, 0.008, 0.6, 10), m.body, 'regression', null, [0, 0, -PI / 2 + 0.55])], [0, 0.2, 0.05]);
      return { root: grp('scatter', [floor, axX, axY, fit].concat(dots)), dots: dots, base: base, noise: noise, fit: fit };
    }, function (p, P, K) {
      var j = p < 0.12 ? seg(p, 0, 0.1) : 1 - E.back(seg(p, 0.16, 0.36), 1.3);
      P.dots.forEach(function (d, i) { var b = P.base[i], n = P.noise[i]; d.position.set(b[0] + n[0] * j, b[1] + n[1] * j, b[2] + n[2] * j); });
      var f = p < 0.12 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.36, 0.48), 1.6); show(P.fit, f); P.fit.position.y += 0.2 * (1 - f);
      K.sparkAt(p, 0.42, [0.22, 0.4, 0.1]); K.ringAt(seg(p, 0.38, 0.72), 0.5); K.haloAt(bump(p, 0.38, 0.72) * 0.5, [0, 0.25, 0.05]);
    }, [0.46, 0.2, 0.2]);

    // 3 ─ Donut chart: the ring unwinds, then each slice grows round in turn and the biggest one pops outward.
    F('donut', 'Donut chart', 'data', 'donut chart pie share breakdown percent split segment mix', 'Fills round', function (m) {
      var fr = [0.38, 0.27, 0.2, 0.15], mats = [m.body, m.blue, m.amber, m.green], a0 = PI / 2, segs = [];
      fr.forEach(function (f, i) { var a1 = a0 - f * PI * 2 + 0.05, pts = []; for (var j = 0; j <= 24; j++) { var a = a0 - 0.025 - (a0 - 0.025 - a1) * j / 24; pts.push([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0]); } var geo = new H.T.TubeGeometry(new H.T.CatmullRomCurve3(pts.map(V3)), 48, 0.055, 14, false); var mid = (a0 + a1) / 2; segs.push({ mesh: M(geo, mats[i], 'slice' + i), geo: geo, mid: mid }); a0 = a1 - 0.05; });
      var pct = label('38%', '#16181F', 0.16, 0.08, 'share'); pct.position.z = 0.02;
      var back = M(H.cyl(0.13, 0.13, 0.02, 48), m.white, 'centreDisc', [0, 0, -0.02], [PI / 2, 0, 0]);
      var g = grp('donut', [back, pct].concat(segs.map(function (s) { return s.mesh; })), [0, 0.33, 0]);
      return { root: grp('donutRoot', [g]), segs: segs, g: g };
    }, function (p, P, K) {
      P.segs.forEach(function (s, i) { var t0 = 0.12 + i * 0.07, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.out(seg(p, t0, t0 + 0.09)); tubeOn(s.geo, 48, 14, k); });
      var out = bump(p, 0.42, 0.7) * 0.05; P.segs[0].mesh.position.set(Math.cos(P.segs[0].mid) * out, Math.sin(P.segs[0].mid) * out, out * 0.6);
      P.g.rotation.y = 0.1 * wob(p, 0.4, 0.7, 2);
      K.ringAt(seg(p, 0.42, 0.76), 0.5, true, [0, 0.33, 0.04]); K.sparkAt(p, 0.43, [0.2, 0.5, 0.06]);
    }, [0.46, 0.33, 0.06]);

    // 4 ─ Heatmap: the grid flattens, then the cells rise in a diagonal wave by value and the hottest cell glows.
    F('heatmap', 'Heatmap', 'data', 'heatmap engagement hours activity matrix density hot cold cohort', 'Heats up', function (m, K, fin) {
      var lo = new H.T.Color(0xF4ECE9), hi = m.body.color.clone(), lv = [0, 1, 2, 3, 4].map(function (k) { return H.gloss(lo.clone().lerp(hi, k / 4).getHex(), { roughness: 0.3 }, 'heat' + k); });
      var hot = H.lamp(fin.glow, 0.3, 'hottest'), r = H.rng(17), cells = [];
      var base = M(rbox(0.7, 0.58, 0.03, 0.05), m.dark, 'base', [0, 0.015, 0], [-PI / 2, 0, 0]);
      var bg = new H.T.BoxGeometry(0.09, 1, 0.09); bg.translate(0, 0.5, 0);
      for (var y = 0; y < 5; y++) for (var x = 0; x < 6; x++) { var v = Math.min(1, 0.15 + 0.5 * r() + 0.6 * Math.exp(-((x - 4) * (x - 4) + (y - 1) * (y - 1)) / 3)), isHot = x === 4 && y === 1; var c = M(bg, isHot ? hot : lv[Math.min(4, Math.floor(v * 4.99))], 'cell' + x + y, [-0.25 + x * 0.1, 0.03, -0.2 + y * 0.1]); c.userData.v = v; c.userData.d = (x + (4 - y)) / 9; cells.push(c); }
      return { root: grp('heatmap', [base].concat(cells)), cells: cells, hot: hot };
    }, function (p, P, K) {
      P.cells.forEach(function (c) { var t0 = 0.12 + c.userData.d * 0.26, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, t0, t0 + 0.08), 1.6); c.scale.y = Math.max(0.01, (0.02 + 0.16 * c.userData.v) * k); });
      P.hot.emissiveIntensity = 0.3 + 1.4 * bump(p, 0.4, 0.8);
      K.haloAt(bump(p, 0.4, 0.8) * 0.7, [0.15, 0.2, -0.1]); K.sparkAt(p, 0.42, [0.15, 0.25, -0.1]); K.ringAt(seg(p, 0.42, 0.76), 0.6);
    }, [0.48, 0.1, 0.45]);

    // 5 ─ KPI card: the number drops to zero, counts up fast to 12.4k, the sparkline draws and a +38 % badge pops.
    F('kpicard', 'KPI card', 'data', 'kpi metric number result count up growth stat headline figure', 'Counts up', function (m) {
      var vals = ['0', '2.1k', '5.8k', '9.3k', '12.4k'], tex = vals.map(function (v) { return H.canvasTex(320, 128, function (x, w, h) { x.clearRect(0, 0, w, h); x.fillStyle = '#16181F'; x.font = '800 96px ' + H.FONT; x.textBaseline = 'middle'; x.fillText(v, 8, h / 2 + 6); }); });
      var numMat = new H.T.MeshBasicMaterial({ map: tex[4], transparent: true, depthWrite: false, toneMapped: false }); numMat.name = 'kpiNumber';
      var num = new H.T.Mesh(new H.T.PlaneGeometry(0.3, 0.12), numMat); num.name = 'kpiNumber'; num.position.set(-0.06, 0.04, 0.022); num.renderOrder = 3;
      var cap = M(rbox(0.14, 0.02, 0.004, 0.008), gray('captionInk'), 'caption', [-0.13, 0.12, 0.021]);
      var pts = []; for (var i = 0; i <= 10; i++) pts.push([-0.19 + i * 0.036, -0.1 + Math.sin(i * 0.9) * 0.012 + i * 0.006, 0.024]);
      var geo = new H.T.TubeGeometry(new H.T.CatmullRomCurve3(pts.map(V3)), 60, 0.006, 8, false), spark = M(geo, m.body, 'sparkline');
      var arrow = label('+38%', '#FFFFFF', 0.13, 0.06, 'delta'); arrow.position.z = 0.012;
      var badge = grp('deltaBadge', [M(rbox(0.15, 0.065, 0.02, 0.03), m.green, 'deltaPill'), arrow], [0.15, 0.11, 0.03]);
      var card = grp('kpi', [M(rbox(0.5, 0.34, 0.04, 0.05), m.white, 'card'), num, cap, spark, badge], [0, 0.3, 0]); card.rotation.x = -0.1;
      return { root: grp('kpicard', [card]), tex: tex, numMat: numMat, geo: geo, badge: badge, card: card };
    }, function (p, P, K) {
      var idx = p < 0.04 ? 4 : p < 0.12 ? 0 : Math.min(4, Math.floor(seg(p, 0.12, 0.4) * 4.999)); P.numMat.map = P.tex[idx];
      tubeOn(P.geo, 60, 8, p < 0.1 ? 1 - seg(p, 0, 0.08) : seg(p, 0.14, 0.42));
      show(P.badge, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.42, 0.54), 2));
      P.card.scale.setScalar(1 + 0.04 * bump(p, 0.4, 0.52));
      K.sparkAt(p, 0.43, [0.15, 0.44, 0.06]); K.ringAt(seg(p, 0.42, 0.76), 0.45, true, [0, 0.3, 0.05]); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.3, 0.06]);
    }, [0.44, 0.3, 0.06]);

    // 6 ─ Dashboard panel: the widgets reset, the bars grow, the line draws and the gauge needle swings into the green.
    F('dashpanel', 'Dashboard panel', 'data', 'dashboard panel analytics widgets report overview metrics live', 'Comes alive', function (m) {
      var panel = M(rbox(0.8, 0.5, 0.03, 0.05), m.dark, 'panel');
      var tiles = [[-0.2, 0.1, 0.34, 0.2], [0.2, 0.1, 0.34, 0.2], [0, -0.13, 0.74, 0.18]].map(function (t, i) { return M(rbox(t[2], t[3], 0.012, 0.03), H.gloss(0x2A2F3C, { roughness: 0.4 }, 'tile' + i), 'tile' + i, [t[0], t[1], 0.02]); });
      var bars = [0.4, 0.65, 0.5, 0.9].map(function (h, i) { var b = grp('barPivot' + i, [M(rbox(0.05, 0.14, 0.02, 0.01), i === 3 ? m.body : m.blue, 'bar' + i, [0, 0.07, 0])], [-0.3 + i * 0.065, 0.02, 0.032]); b.userData.h = h; return b; });
      var arcPts = []; for (var j = 0; j <= 20; j++) { var a = PI - j / 20 * PI; arcPts.push([0.2 + Math.cos(a) * 0.1, 0.05 + Math.sin(a) * 0.1, 0.03]); }
      var gaugeArc = M(new H.T.TubeGeometry(new H.T.CatmullRomCurve3(arcPts.map(V3)), 40, 0.012, 8, false), m.white, 'gaugeArc');
      var green = M(H.tor(0.1, 0.014, PI / 4, 8, 16), m.green, 'goodZone', [0.2, 0.05, 0.031]);
      var needle = grp('needle', [M(rbox(0.008, 0.09, 0.008, 0.002), m.red, 'needleBar', [0, 0.045, 0]), M(H.sph(0.014, 12, 8), m.white, 'needleHub')], [0.2, 0.05, 0.036]);
      var lp = []; for (var k = 0; k <= 12; k++) lp.push([-0.32 + k * 0.053, -0.15 + Math.sin(k * 0.8) * 0.025 + k * 0.004, 0.03]);
      var lgeo = new H.T.TubeGeometry(new H.T.CatmullRomCurve3(lp.map(V3)), 60, 0.007, 8, false);
      var d = grp('dash', [panel, gaugeArc, green, needle, M(lgeo, m.body, 'trend')].concat(tiles, bars), [0, 0.32, 0]); d.rotation.x = -0.12;
      return { root: grp('dashpanel', [d]), bars: bars, needle: needle, lgeo: lgeo };
    }, function (p, P, K) {
      P.bars.forEach(function (b, i) { var t0 = 0.12 + i * 0.04; b.scale.y = Math.max(0.03, b.userData.h * (p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, t0, t0 + 0.08), 1.6))); });
      tubeOn(P.lgeo, 60, 8, p < 0.1 ? 1 - seg(p, 0, 0.08) : seg(p, 0.18, 0.4));
      var a = p < 0.1 ? -0.35 + 1.6 * seg(p, 0, 0.08) : 1.25 - 1.6 * E.back(seg(p, 0.22, 0.42), 1.8); P.needle.rotation.z = -0.35 + (a + 0.35) * 0 + (p < 0.1 ? (1.25 - 1.6 * (1 - seg(p, 0, 0.08))) : a) + 0.05 * wob(p, 0.42, 0.7, 3);
      K.sparkAt(p, 0.42, [0.24, 0.48, 0.06]); K.ringAt(seg(p, 0.42, 0.76), 0.55); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.32, 0.06]);
    }, [0.5, 0.32, 0.08]);

    // 7 ─ Data cube: the top layer twists a quarter turn, then the middle, they lock square with a spark and the cube hops.
    F('datacube', 'Data cube', 'data', 'data cube olap model dimensions warehouse structure solve organise', 'Locks in', function (m) {
      var mats = [m.body, m.white, m.blue], layers = [grp('layerBottom'), grp('layerMiddle'), grp('layerTop')];
      for (var y = 0; y < 3; y++) for (var x = 0; x < 3; x++) for (var z = 0; z < 3; z++) layers[y].add(M(rbox(0.095, 0.095, 0.095, 0.022), mats[(x + y * 2 + z) % 3], 'cubie' + x + y + z, [(x - 1) * 0.1, 0, (z - 1) * 0.1]));
      layers.forEach(function (l, i) { l.position.y = 0.06 + i * 0.1; });
      var cube = grp('cube', layers, [0, 0.0, 0]);
      return { root: grp('datacube', [cube]), layers: layers, cube: cube };
    }, function (p, P, K) {
      P.layers[2].rotation.y = (PI / 2) * E.io(seg(p, 0.08, 0.22)) - (PI / 2) * seg(p, 0.98, 1) * 0;
      P.layers[1].rotation.y = -(PI / 2) * E.back(seg(p, 0.2, 0.36), 1.4);
      P.cube.position.y += 0.06 * H.arc(seg(p, 0.38, 0.54)); P.cube.rotation.y = 0.3 * E.io(seg(p, 0.38, 0.8));
      H.sq(P.cube, 1 - 0.06 * bump(p, 0.35, 0.4) - 0.05 * bump(p, 0.53, 0.6));
      K.sparkAt(p, 0.36, [0, 0.3, 0.12]); K.ringAt(seg(p, 0.36, 0.7), 0.45); K.shadowAt(0.06 * H.arc(seg(p, 0.38, 0.54)));
    }, [0.4, 0.18, 0.2]);

    // 8 ─ Data pipeline: beads of data flow from the source tank through the transformer and fill the destination tank.
    F('pipeline', 'Data pipeline', 'data', 'data pipeline etl sync flow integration warehouse transform stream', 'Flows', function (m, K, fin) {
      var tank = function (n, x, mat) { return grp(n, [M(H.cyl(0.08, 0.08, 0.2, 32), mat, n + 'Body', [0, 0.1, 0]), M(H.cyl(0.082, 0.082, 0.018, 32), m.accent, n + 'Cap', [0, 0.205, 0]), M(H.cyl(0.082, 0.082, 0.018, 32), m.accent, n + 'Foot', [0, 0.009, 0])], [x, 0, 0]); };
      var src = tank('source', -0.28, m.blue), mid = tank('transform', 0, m.body);
      var dstGlass = M(H.cyl(0.085, 0.085, 0.22, 32, true), m.glass, 'destGlass', [0.28, 0.11, 0]); dstGlass.renderOrder = 2;
      var level = M(H.cyl(0.075, 0.075, 1, 32), m.green, 'destLevel', [0.28, 0, 0]); level.geometry.translate(0, 0.5, 0);
      var dstCap = M(H.cyl(0.088, 0.088, 0.018, 32), m.accent, 'destCap', [0.28, 0.225, 0]), dstFoot = M(H.cyl(0.088, 0.088, 0.018, 32), m.accent, 'destFoot', [0.28, 0.009, 0]);
      var c1 = new H.T.CatmullRomCurve3([[-0.2, 0.15, 0], [-0.14, 0.24, 0.02], [-0.08, 0.15, 0]].map(V3)), c2 = new H.T.CatmullRomCurve3([[0.08, 0.15, 0], [0.14, 0.24, 0.02], [0.2, 0.15, 0]].map(V3));
      var pipes = [M(new H.T.TubeGeometry(c1, 24, 0.016, 10, false), m.satin, 'pipeA'), M(new H.T.TubeGeometry(c2, 24, 0.016, 10, false), m.satin, 'pipeB')];
      var beadM = H.lamp(fin.glow, 1.4, 'dataBead'), beads = [0, 1, 2, 3, 4, 5].map(function (i) { return M(H.sph(0.018, 12, 8), beadM, 'bead' + i); });
      return { root: grp('pipeline', [src, mid, dstGlass, level, dstCap, dstFoot].concat(pipes, beads)), beads: beads, c1: c1, c2: c2, level: level, mid: mid };
    }, function (p, P, K) {
      P.beads.forEach(function (b, i) { var k = seg(p, 0.08 + i * 0.045, 0.22 + i * 0.045); var onA = k < 0.5; var q = onA ? P.c1.getPointAt(k * 2) : P.c2.getPointAt((k - 0.5) * 2); b.position.copy(q); b.position.z += 0.03; b.visible = k > 0 && k < 1; });
      P.level.scale.y = Math.max(0.01, p < 0.08 ? 0.19 * (1 - seg(p, 0, 0.06)) : 0.19 * E.out(seg(p, 0.2, 0.44)));
      P.mid.rotation.y = 0.2 * wob(p, 0.2, 0.5, 4);
      K.sparkAt(p, 0.44, [0.28, 0.26, 0.05]); K.ringAt(seg(p, 0.44, 0.78), 0.55); K.haloAt(bump(p, 0.42, 0.76) * 0.6, [0.28, 0.2, 0.05]);
    }, [0.5, 0.14, 0.12]);

    // 9 ─ Radar chart: the data shape shrinks to a dot, then blooms out across the web with an overshoot and settles.
    F('radarchart', 'Radar chart', 'data', 'radar spider chart skills profile compare strengths competencies', 'Blooms', function (m, K, fin) {
      var g = H.gloss(0x8C8F9C, { roughness: 0.4 }, 'web'), kids = [], vals = [0.85, 0.6, 0.9, 0.55, 0.75, 0.68];
      [0.08, 0.14, 0.2].forEach(function (r, i) { var pts = []; for (var j = 0; j < 6; j++) { var a = j * PI / 3 + PI / 2; pts.push([Math.cos(a) * r, Math.sin(a) * r, 0]); } kids.push(M(H.tube(pts, 0.004, 36, true), g, 'ring' + i)); });
      for (var k = 0; k < 6; k++) { var a = k * PI / 3 + PI / 2; kids.push(M(H.tube([[0, 0, 0], [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0]], 0.003, 4), g, 'spoke' + k)); }
      var shp = new H.T.Shape(); vals.forEach(function (v, i) { var a = i * PI / 3 + PI / 2, x = Math.cos(a) * 0.2 * v, y = Math.sin(a) * 0.2 * v; if (i) shp.lineTo(x, y); else shp.moveTo(x, y); }); shp.closePath();
      var fill = M(new H.T.ShapeGeometry(shp), H.flat(fin.glow, { transparent: true, opacity: 0.55, side: H.T.DoubleSide }, 'areaFill'), 'area', [0, 0, 0.004]);
      var edgePts = vals.map(function (v, i) { var a = i * PI / 3 + PI / 2; return [Math.cos(a) * 0.2 * v, Math.sin(a) * 0.2 * v, 0.006]; });
      var edge = M(H.tube(edgePts, 0.007, 60, true), m.body, 'areaEdge'), dots = edgePts.map(function (q, i) { return M(H.sph(0.013, 12, 8), m.body, 'vertex' + i, q); });
      var shape = grp('dataShape', [fill, edge].concat(dots));
      var back = M(H.cyl(0.25, 0.25, 0.02, 6), m.dark, 'backPlate', [0, 0, -0.015], [PI / 2, PI / 6, 0]);
      var r = grp('radar', [back].concat(kids, [shape]), [0, 0.33, 0]);
      return { root: grp('radarchart', [r]), shape: shape, r: r };
    }, function (p, P, K) {
      var s = p < 0.1 ? 1 - 0.95 * seg(p, 0, 0.08) : 0.05 + 0.95 * E.back(seg(p, 0.14, 0.4), 1.7);
      P.shape.scale.set(s, s, 1); P.shape.rotation.z = 0.3 * (1 - Math.min(1, s));
      P.r.rotation.y = 0.12 * wob(p, 0.4, 0.7, 2);
      K.ringAt(seg(p, 0.4, 0.74), 0.5, true, [0, 0.33, 0.04]); K.sparkAt(p, 0.41, [0, 0.52, 0.05]); K.haloAt(bump(p, 0.38, 0.72) * 0.5, [0, 0.33, 0.05]);
    }, [0.46, 0.33, 0.06]);

    // 10 ─ Growth arrow: the arrow sinks into its base, then shoots up through a ring that flashes, trailing sparks.
    F('growtharrow', 'Growth arrow', 'data', 'growth arrow up increase scale revenue gain improve rise kpi', 'Breaks through', function (m) {
      var shape = H.path([-0.04, -0.2, 0.04, -0.2, 0.04, 0.06, 0.1, 0.06, 0, 0.2, -0.1, 0.06, -0.04, 0.06]);
      var arrow = grp('arrow', [M(extr(shape, 0.06, 0.012), m.green, 'arrowBody', [0, 0, -0.03])], [0, 0.3, 0]); arrow.rotation.z = -0.5;
      var base = M(H.cyl(0.2, 0.22, 0.05, 48), m.white, 'base', [0, 0.025, 0]);
      var ring = M(H.tor(0.13, 0.014, null, 10, 48), m.body, 'targetRing', [0.1, 0.42, 0], [0, 0, -0.5]);
      return { root: grp('growtharrow', [base, ring, arrow]), arrow: arrow, ring: ring };
    }, function (p, P, K) {
      var sink = E.out(seg(p, 0.02, 0.14)), shoot = E.back(seg(p, 0.16, 0.38), 1.6);
      var k = p < 0.16 ? -sink : -1 + shoot * 1; P.arrow.position.x += 0.12 * k * 0.5; P.arrow.position.y += 0.12 * k;
      H.sq(P.arrow, 1 - 0.15 * sink * (p < 0.16 ? 1 : 0) + 0.12 * bump(p, 0.16, 0.34));
      P.ring.scale.setScalar(1 + 0.3 * bump(p, 0.3, 0.46));
      K.sparkAt(p, 0.32, [0.1, 0.42, 0]); K.ringAt(seg(p, 0.32, 0.68), 0.5, true, [0.1, 0.42, 0]); K.haloAt(bump(p, 0.3, 0.66) * 0.7, [0.1, 0.42, 0]);
    }, [0.48, 0.3, 0.08]);

    // 11 ─ Progress ring: the ring empties, sweeps all the way round, turns green at full circle and a check pops in.
    F('progressring', 'Progress ring', 'data', 'progress ring goal target complete percent circle activity done', 'Closes the ring', function (m) {
      var track = M(H.tor(0.18, 0.032, null, 14, 72), m.dark, 'track');
      var pts = []; for (var i = 0; i <= 48; i++) { var a = PI / 2 - i / 48 * PI * 2 * 0.999; pts.push([Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.01]); }
      var geo = new H.T.TubeGeometry(new H.T.CatmullRomCurve3(pts.map(V3)), 96, 0.034, 12, false), arcM = H.gloss(S.green, null, 'progressArc');
      var arc = M(geo, arcM, 'progress');
      var t = H.label('\u2713', { pw: 0.18, ph: 0.18, size: 110, w: 128, h: 128, color: '#1FAA6E', name: 'centreTick' }); t.position.z = 0.02;
      var g = grp('ring', [track, arc, t], [0, 0.32, 0]);
      return { root: grp('progressring', [g]), geo: geo, arcM: arcM, tick: t, base: m.body.color.getHex(), g: g };
    }, function (p, P, K) {
      var k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.io(seg(p, 0.12, 0.42)); tubeOn(P.geo, 96, 12, k);
      P.arcM.color.setHex(k >= 0.999 ? S.green : P.base);
      show(P.tick, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.42, 0.54), 2.2));
      P.g.scale.setScalar(1 + 0.06 * bump(p, 0.42, 0.56));
      K.ringAt(seg(p, 0.42, 0.76), 0.5, true, [0, 0.32, 0.04]); K.sparkAt(p, 0.42, [0, 0.5, 0.05]); K.haloAt(bump(p, 0.42, 0.76) * 0.6, [0, 0.32, 0.04]);
    }, [0.44, 0.32, 0.04]);

    // 12 ─ Bubble chart: the bubbles sink flat, float up to their sizes in turn, the biggest swells gold and they bob.
    F('bubbles', 'Bubble chart', 'data', 'bubble chart segments market size opportunity compare weight', 'Rises', function (m) {
      var spec = [[-0.24, 0.07, m.blue], [-0.1, 0.11, m.body], [0.06, 0.08, m.amber], [0.2, 0.13, m.green], [0.06, 0.05, m.accent]];
      var base = M(rbox(0.66, 0.36, 0.02, 0.04), m.white, 'base', [0, 0.01, 0], [-PI / 2, 0, 0]);
      var bub = spec.map(function (s, i) { return M(H.sph(s[1], 32, 22), i === 3 ? goldMat('leader') : s[2], 'bubble' + i, [s[0], 0.02 + s[1], i === 4 ? 0.1 : -0.02]); });
      return { root: grp('bubbles', [base].concat(bub)), bub: bub, spec: spec };
    }, function (p, P, K, t) {
      P.bub.forEach(function (b, i) { var t0 = 0.12 + i * 0.05, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, t0, t0 + 0.1), 1.8), s = Math.max(0.02, k) * (i === 3 ? 1 + 0.18 * bump(p, 0.4, 0.62) : 1); b.scale.setScalar(s); b.position.y = 0.02 + P.spec[i][1] * s + 0.012 * Math.sin((t || 0) * 2 + i) * k; });
      K.haloAt(bump(p, 0.4, 0.72) * 0.6, [0.2, 0.2, 0]); K.sparkAt(p, 0.42, [0.2, 0.32, 0.05]); K.ringAt(seg(p, 0.42, 0.76), 0.5);
    }, [0.46, 0.14, 0.22]);

    // 13 ─ Pyramid: the levels lift away, then stack back down one by one with a thud each and the capstone sparkles.
    F('pyramid', 'Pyramid', 'data', 'pyramid hierarchy levels funnel stages priority maslow tiers', 'Stacks', function (m) {
      var mats = [m.dark, m.blue, m.body, goldMat('capstone')], lv = [];
      for (var i = 0; i < 4; i++) { var rb = 0.3 - i * 0.07, rt = rb - 0.06, g = H.cyl(rt, rb, 0.09, 4); var mm = M(g, mats[i], 'level' + i, [0, 0.045 + i * 0.095, 0], [0, PI / 4, 0]); lv.push(mm); }
      return { root: grp('pyramid', lv), lv: lv };
    }, function (p, P, K) {
      var land = 0;
      P.lv.forEach(function (l, i) { var t0 = 0.12 + i * 0.07, up = p < 0.1 ? seg(p, i * 0.015, 0.06 + i * 0.015) : 1 - E.in(seg(p, t0, t0 + 0.08)); l.position.y += 0.5 * up; l.visible = up < 0.9; land = Math.max(land, bump(p, t0 + 0.08, t0 + 0.13)); });
      H.sq(P.lv[0], 1 - 0.05 * land);
      K.sparkAt(p, 0.42, [0, 0.42, 0]); K.ringAt(seg(p, 0.41, 0.76), 0.55); K.haloAt(bump(p, 0.41, 0.76) * 0.6, [0, 0.36, 0]);
    }, [0.44, 0.2, 0.15]);

    // 14 ─ Venn diagram: three circles slide apart, glide back together and the shared middle lights up.
    F('venn', 'Venn diagram', 'data', 'venn diagram overlap common ground intersection fit audience match', 'Overlaps', function (m, K, fin) {
      var mk = function (n, c, a) { var mm = M(H.cyl(0.15, 0.15, 0.02, 56), H.gloss(c, { transparent: true, opacity: 0.6, depthWrite: false }, n + 'Tint'), n, null, [PI / 2, 0, 0]); mm.renderOrder = 2; return grp(n + 'G', [mm], [Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0]); };
      var A = mk('circleA', m.body.color.getHex(), PI / 2), B = mk('circleB', S.blue, PI / 2 + 2 * PI / 3), C = mk('circleC', S.amber, PI / 2 + 4 * PI / 3);
      var core = M(H.sph(0.035, 20, 14), H.lamp(fin.glow, 0.5, 'sharedCore'), 'shared', [0, 0, 0.03]);
      var g = grp('venn', [A, B, C, core], [0, 0.32, 0]);
      return { root: grp('vennRoot', [g]), cs: [A, B, C], core: core, angles: [PI / 2, PI / 2 + 2 * PI / 3, PI / 2 + 4 * PI / 3] };
    }, function (p, P, K) {
      var apart = E.out(seg(p, 0, 0.14)) * (1 - E.back(seg(p, 0.16, 0.38), 1.4));
      P.cs.forEach(function (c, i) { var a = P.angles[i]; c.position.x += Math.cos(a) * 0.14 * apart; c.position.y += Math.sin(a) * 0.14 * apart; c.position.z = i * 0.006; });
      P.core.material.emissiveIntensity = 0.5 + 1.5 * bump(p, 0.36, 0.72); show(P.core, 1 - apart + 0.5 * bump(p, 0.38, 0.55));
      K.haloAt(bump(p, 0.36, 0.72) * 0.8, [0, 0.32, 0.05]); K.sparkAt(p, 0.39, [0, 0.36, 0.06]); K.ringAt(seg(p, 0.38, 0.72), 0.45, true, [0, 0.32, 0.05]);
    }, [0.46, 0.32, 0.04]);

    // 15 ─ Flywheel: the wheel winds back a little, then spins up faster and faster with sparks flying off the rim.
    F('flywheel', 'Flywheel', 'data', 'flywheel growth loop momentum compounding cycle virtuous engine', 'Spins up', function (m) {
      var rim = M(H.tor(0.2, 0.045, null, 18, 80), m.body, 'rim');
      var hub = M(H.cyl(0.06, 0.06, 0.06, 32), m.accent, 'hub', null, [PI / 2, 0, 0]);
      var spokes = [0, 1, 2].map(function (i) { return M(rbox(0.3, 0.03, 0.025, 0.01), m.white, 'spoke' + i, null, [0, 0, i * PI / 3]); });
      var arrows = [0, 1, 2].map(function (i) { var a0 = i * 2 * PI / 3, pts = []; for (var j = 0; j <= 10; j++) { var a = a0 + j / 10 * 1.5; pts.push([Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0]); } var tip = pts[10], aT = a0 + 1.5; return grp('loopArrow' + i, [M(H.tube(pts, 0.012, 24), m.dark, 'arc' + i), M(H.cone(0.03, 0.06, 16), m.dark, 'head' + i, tip, [0, 0, aT])]); });
      var wheel = grp('wheel', [rim, hub].concat(spokes));
      var g = grp('flywheel', [wheel].concat(arrows), [0, 0.34, 0]);
      var stand = M(rbox(0.12, 0.26, 0.06, 0.03), m.dark, 'stand', [0, 0.13, -0.06]);
      return { root: grp('flywheelRoot', [g, stand]), wheel: wheel, arrows: arrows };
    }, function (p, P, K) {
      var ang = -0.4 * bump(p, 0, 0.14) + PI * 6 * Math.pow(seg(p, 0.12, 1), 2);
      P.wheel.rotation.z = -ang; P.arrows.forEach(function (a) { a.rotation.z = -ang * 0.15; });
      P.wheel.position.z = 0.01 * Math.sin(p * 120) * seg(p, 0.3, 0.6) * (1 - seg(p, 0.6, 0.9));
      K.sparkAt(p, 0.38, [0.2, 0.52, 0.04]); K.haloAt(seg(p, 0.3, 0.5) * (1 - seg(p, 0.85, 1)) * 0.6, [0, 0.34, 0]); K.ringAt(seg(p, 0.38, 0.72), 0.6, true, [0, 0.34, 0.05]);
    }, [0.5, 0.33, 0.06]);

    // 16 ─ Candlestick chart: the candles shrink to their wicks, then grow in sequence and the last green candle soars.
    F('candles', 'Candlestick chart', 'data', 'candlestick chart stock market price trading finance growth up', 'Rallies', function (m) {
      var spec = [[0.1, 0.06, 1], [0.13, 0.05, 0], [0.12, 0.08, 1], [0.16, 0.05, 0], [0.15, 0.09, 1], [0.2, 0.07, 1], [0.26, 0.16, 1]];
      var plate = M(rbox(0.7, 0.44, 0.02, 0.04), m.white, 'plate', [0, 0.01, 0], [-PI / 2, 0, 0]);
      var bodyG = new H.T.BoxGeometry(0.05, 1, 0.05); bodyG.translate(0, 0.5, 0);
      var cs = spec.map(function (s, i) { var up = s[2] === 1; var b = M(bodyG, up ? m.green : m.red, 'candle' + i); b.position.set(-0.27 + i * 0.09, 0.02 + s[0], 0); b.userData.h = s[1]; var wk = M(H.cyl(0.006, 0.006, s[1] + 0.08, 8), m.dark, 'wick' + i, [-0.27 + i * 0.09, 0.02 + s[0] + s[1] / 2, -0.001]); return { b: b, w: wk }; });
      var kids = [plate]; cs.forEach(function (c) { kids.push(c.w, c.b); });
      return { root: grp('candles', kids), cs: cs };
    }, function (p, P, K) {
      P.cs.forEach(function (c, i) { var t0 = 0.12 + i * 0.04, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, t0, t0 + 0.08), 1.5); c.b.scale.y = Math.max(0.005, c.b.userData.h * k); c.w.scale.y = Math.max(0.05, k); });
      K.sparkAt(p, 0.44, [0.27, 0.48, 0.03]); K.ringAt(seg(p, 0.44, 0.78), 0.55); K.haloAt(bump(p, 0.42, 0.76) * 0.5, [0.27, 0.36, 0]);
    }, [0.46, 0.18, 0.18]);

    // 17 ─ Leaderboard: your row climbs from fourth to first, the others step down and a gold medal pops beside you.
    F('leaderboard', 'Leaderboard', 'data', 'leaderboard ranking top winners competition score team sales board', 'Climbs to first', function (m) {
      var ink = gray('nameInk');
      var row = function (n, mat, w) { return grp(n, [M(rbox(0.56, 0.09, 0.03, 0.04), mat, n + 'Bar'), M(H.cyl(0.03, 0.03, 0.02, 24), m.white, n + 'Avatar', [-0.22, 0, 0.018], [PI / 2, 0, 0]), M(rbox(w, 0.02, 0.006, 0.008), ink, n + 'Name', [-0.1 + w / 2 - 0.05, 0, 0.018])]); };
      var others = [row('rowA', m.white, 0.18), row('rowB', m.white, 0.14), row('rowC', m.white, 0.2)], you = row('you', m.body, 0.16);
      var ys = [0.33, 0.21, 0.09, -0.03];
      var medal = grp('medal', [M(H.cyl(0.045, 0.045, 0.014, 32), goldMat('medalGold'), 'medalDisc', null, [PI / 2, 0, 0]), M(rbox(0.03, 0.05, 0.004, 0.004), m.blue, 'medalRibbon', [0, 0.05, -0.006])], [0.33, 0.33, 0.03]);
      var board = grp('board', others.concat([you, medal]), [0, 0.1, 0]);
      return { root: grp('leaderboard', [board]), others: others, you: you, ys: ys, medal: medal };
    }, function (p, P, K) {
      var k = p < 0.1 ? 1 - E.io(seg(p, 0, 0.08)) : E.io(seg(p, 0.14, 0.4));
      P.you.position.set(0, P.ys[3] + (P.ys[0] - P.ys[3]) * k, 0.03 + 0.05 * Math.sin(k * PI)); P.you.scale.setScalar(1 + 0.08 * Math.sin(k * PI));
      P.others.forEach(function (o, i) { o.position.y = P.ys[i] + (P.ys[i + 1] - P.ys[i]) * k; });
      show(P.medal, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.54), 2)); P.medal.rotation.y = 2 * PI * seg(p, 0.4, 0.7);
      K.sparkAt(p, 0.42, [0.33, 0.48, 0.06]); K.ringAt(seg(p, 0.4, 0.74), 0.5, true, [0, 0.43, 0.06]); K.haloAt(bump(p, 0.4, 0.72) * 0.6, [0.2, 0.43, 0.05]);
    }, [0.46, 0.27, 0.06]);

    // 18 ─ Odometer: the wheels roll back to zeros, then spin up and land one by one on 1250, left to right.
    F('odometer', 'Odometer', 'data', 'odometer counter total count milestone number rolling users signups', 'Rolls over', function (m) {
      var tex = H.canvasTex(1024, 160, function (x, w, h) { x.fillStyle = '#16181F'; x.fillRect(0, 0, w, h); x.fillStyle = '#F7F4EF'; x.font = '800 92px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; for (var d = 0; d < 10; d++) { x.save(); x.translate((d + 0.5) * w / 10, h / 2); x.rotate(PI / 2); x.fillText(String(d), 0, 6); x.restore(); } });
      var housing = M(rbox(0.56, 0.24, 0.2, 0.05), m.body, 'housing');
      var win = M(rbox(0.46, 0.13, 0.01, 0.02), m.dark, 'window', [0, 0, 0.1]);
      var digits = [1, 2, 5, 0], wheels = digits.map(function (d, i) { var mat = new H.T.MeshBasicMaterial({ map: tex, toneMapped: false }); mat.name = 'digitWheel' + i; var w = new H.T.Mesh(new H.T.CylinderGeometry(0.075, 0.075, 0.09, 40, 1, true), mat); w.name = 'wheel' + i; w.rotation.z = PI / 2; var g = grp('wheelG' + i, [w], [-0.165 + i * 0.11, 0, 0.04]); g.userData.d = d; return g; });
      var glass = M(rbox(0.46, 0.13, 0.006, 0.02), m.glass, 'glass', [0, 0, 0.118]); glass.renderOrder = 2;
      var o = grp('odometer', [housing, win, glass].concat(wheels), [0, 0.2, 0]);
      return { root: grp('odometerRoot', [o]), wheels: wheels, o: o };
    }, function (p, P, K) {
      P.wheels.forEach(function (g, i) { var d = g.userData.d, base = -(d + 0.5) / 10 * PI * 2, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.12, 0.26 + i * 0.05), 1.15), spins = (i + 1) * PI * 2; var zero = -(0.5) / 10 * PI * 2; g.rotation.x = p < 0.1 ? base + (zero - base) * (1 - k) : zero + (base - zero - spins) * k; });
      H.sq(P.o, 1 - 0.04 * bump(p, 0.4, 0.46));
      K.sparkAt(p, 0.42, [0.2, 0.32, 0.12]); K.ringAt(seg(p, 0.42, 0.76), 0.5); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.2, 0.12]);
    }, [0.44, 0.2, 0.06]);

    // 19 ─ Quadrant: a dot travels from low and slow to the top-right square, which lights up and pops.
    F('quadrant', 'Quadrant', 'data', 'quadrant matrix 2x2 position strategy priority impact effort magic', 'Lands top right', function (m) {
      var tiles = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(function (q, i) { return M(rbox(0.22, 0.22, 0.03, 0.03), i === 3 ? m.green : m.white, 'quadrant' + i, [q[0] * 0.12, q[1] * 0.12, 0]); });
      var axX = M(rbox(0.56, 0.012, 0.02, 0.004), m.dark, 'axisX', [0, -0.27, 0.01]), axY = M(rbox(0.012, 0.56, 0.02, 0.004), m.dark, 'axisY', [-0.27, 0, 0.01]);
      var path = new H.T.CatmullRomCurve3([[-0.14, -0.14, 0.03], [-0.02, -0.08, 0.05], [0.02, 0.08, 0.05], [0.13, 0.13, 0.03]].map(V3)), pgeo = new H.T.TubeGeometry(path, 48, 0.006, 8, false);
      var trail = M(pgeo, m.body, 'trail'), dot = M(H.sph(0.03, 20, 14), m.body, 'dot');
      var q = grp('quadrant', tiles.concat([axX, axY, trail, dot]), [0, 0.34, 0]);
      return { root: grp('quadrantRoot', [q]), tiles: tiles, path: path, pgeo: pgeo, dot: dot };
    }, function (p, P, K) {
      var k = p < 0.1 ? 1 - E.io(seg(p, 0, 0.08)) : E.io(seg(p, 0.12, 0.4)); P.dot.position.copy(P.path.getPointAt(k)); P.dot.position.z += 0.02; tubeOn(P.pgeo, 48, 8, k);
      P.tiles[3].scale.set(1 + 0.12 * bump(p, 0.4, 0.56), 1 + 0.12 * bump(p, 0.4, 0.56), 1 + 1.2 * bump(p, 0.4, 0.56));
      K.sparkAt(p, 0.41, [0.13, 0.47, 0.06]); K.ringAt(seg(p, 0.4, 0.74), 0.4, true, [0.12, 0.46, 0.04]); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0.12, 0.46, 0.04]);
    }, [0.44, 0.34, 0.06]);

    // 20 ─ Roadmap: a marker travels the winding road, each milestone lights green as it passes and the last flag rises.
    F('roadmap', 'Roadmap', 'data', 'roadmap milestones plan timeline quarters launch path journey phases', 'Hits milestones', function (m, K, fin) {
      var base = M(rbox(0.74, 0.5, 0.03, 0.05), m.white, 'base', [0, 0.015, 0], [-PI / 2, 0, 0]);
      var road = new H.T.CatmullRomCurve3([[-0.3, 0.04, 0.16], [-0.12, 0.04, 0.0], [0.04, 0.04, 0.14], [0.18, 0.04, -0.06], [0.3, 0.04, -0.12]].map(V3));
      var roadM = M(new H.T.TubeGeometry(road, 64, 0.022, 10, false), m.dark, 'road');
      var ks = [0.0, 0.33, 0.66, 1.0], mm = [], stones = ks.map(function (k, i) { var q = road.getPointAt(k), lm = H.gloss(0xF7F4EF, null, 'milestone' + i); mm.push(lm); return M(H.cyl(0.03, 0.035, 0.03, 24), lm, 'stone' + i, [q.x, 0.05, q.z]); });
      var end = road.getPointAt(1), flag = grp('flag', [M(H.cyl(0.006, 0.006, 0.2, 8), m.dark, 'flagPole', [0, 0.1, 0]), M(rbox(0.09, 0.06, 0.006, 0.006), m.body, 'flagCloth', [0.047, 0.17, 0])], [end.x, 0.06, end.z]);
      var marker = M(H.sph(0.028, 18, 12), H.lamp(fin.glow, 1.2, 'marker'), 'marker');
      return { root: grp('roadmap', [base, roadM, flag, marker].concat(stones)), road: road, ks: ks, mm: mm, flag: flag, marker: marker };
    }, function (p, P, K) {
      var k = p < 0.1 ? 1 - E.io(seg(p, 0, 0.08)) : E.io(seg(p, 0.12, 0.4)), q = P.road.getPointAt(k); P.marker.position.set(q.x, 0.09 + 0.02 * Math.abs(Math.sin(k * 20)), q.z);
      P.mm.forEach(function (mat, i) { mat.color.setHex(k >= P.ks[i] - 0.001 ? S.green : 0xF7F4EF); });
      var f = p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.54), 1.8); P.flag.scale.set(1, Math.max(0.01, f), 1); P.flag.visible = f > 0.01;
      K.sparkAt(p, 0.42, [0.3, 0.24, -0.12]); K.ringAt(seg(p, 0.4, 0.74), 0.4, false, [0.3, 0.04, -0.12]); K.haloAt(bump(p, 0.4, 0.74) * 0.5, [0.3, 0.18, -0.12]);
    }, [0.46, 0.1, 0.45]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
