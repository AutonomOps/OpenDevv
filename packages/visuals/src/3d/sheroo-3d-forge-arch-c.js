/* Sheroo 3D · Forge archetypes C — data, money, growth, measurement and symbols.
 * Same contract as archetypes A (see sheroo-3d-forge.js): one real object per form, dressed by the row's options
 * (o.trend up/down/peak/flat/mixed/sorted, o.sig, o.n, symbols, free words), hero pose at p = 0 on y = 0 facing +Z.
 * Signal colours keep their meaning everywhere: green up/pass, red down/fail, amber warning, gold best, blue data.
 */
(function () {
  'use strict';
  var FG = window.SHEROO_FORGE = window.SHEROO_FORGE || {};
  FG.arch = FG.arch || {}; FG.groups = FG.groups || {};
  var PI = Math.PI, TAU = PI * 2;
  function def(n, A) { FG.arch[n] = A; }
  function mesh(c, geo, mat, name, pos, rot) { var m = new c.T.Mesh(geo, c.mat(mat)); m.name = c.nm(name); if (pos) m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); return m; }
  /** Values for a trend, 0..1, n points (pure, so every render is identical). */
  function series(tr, n) { var v = []; for (var i = 0; i < n; i++) { var u = n > 1 ? i / (n - 1) : 0; v.push(tr === 'down' ? 0.85 - 0.55 * u : tr === 'peak' ? 0.32 + 0.58 * Math.sin(u * PI) : tr === 'flat' ? 0.5 + 0.03 * Math.sin(i * 2.1) : tr === 'mixed' ? 0.35 + 0.45 * ((i * 7) % 5) / 4 : tr === 'sorted' ? 0.88 - 0.68 * u : 0.28 + 0.6 * u + 0.04 * Math.sin(i * 2.7)); } return v; }
  /** Generic metric labels (numbers and metric names only; never question-specific). */
  var KPI = { pct: '72%', x2: '2x', x3: '3x', x10: '10x', k10: '10K', k100: '100K', m1: '1M', uptime: '99.9%', nps: '+52', csat: '4.8', zero: '0', hrs: '24h', mins: '5m', days: '30d', roi: 'ROI', arr: 'ARR', mrr: 'MRR', ltv: 'LTV', cac: 'CAC', churn: '2%', top: '#1', aov: 'AOV', ctr: 'CTR', cvr: 'CVR', dau: 'DAU', sla: 'SLA', eta: 'ETA', okr: 'OKR', kpi: 'KPI', ai: 'AI', api: 'API', seo: 'SEO', faq: 'FAQ', q1: 'Q1', q4: 'Q4', yoy: 'YoY', wow: 'WoW' };
  function kpiText(o) { for (var k in KPI) if (o.w[k] || o.face === k) return KPI[k]; /* pct, nps, kpi and ai are also face names */ return o.trend === 'down' ? '-12%' : o.trend === 'flat' ? '0%' : '+24%'; }
  var CUR = { usd: '$', eur: '\u20ac', gbp: '\u00a3', yen: '\u00a5', inr: '\u20b9', at: '@', amp: '&', plusone: '+1', one: '1', ten: '10', hundred: '100', abc: 'A' };
  function curText(o) { for (var k in CUR) if (o.w[k] || o.face === k) return CUR[k]; return null; }   // usd and one are also face names
  function trendCol(o) { return o.trend === 'down' ? 'r' : o.sig ? 'sig' : o.trend === 'up' ? 'gr' : 'b'; }

  def('chart', { tags: 'chart data analytics metrics report growth', forms: {
    // 3D bar chart: bars rise one by one, the best (or the falling one) in its signal colour, a trend arrow on top.
    bars: { fit: [0.52, 0.34, 0.16], act: 'grow', tags: 'bar chart columns comparison', b: function (c, o, P) {
      var tr = o.trend || 'up', n = Math.max(3, Math.min(o.w.coins ? 5 : 7, o.n || 5)), v = series(tr, n), hi = 0, W = 0.86, gap = W / n, bw = gap * 0.62;
      v.forEach(function (x, i) { if (x > v[hi]) hi = i; }); if (tr === 'down') hi = n - 1;
      var kids = [c.B(0.98, 0.04, 0.42, 0.03, 'w', [0, 0.02, 0], null, 'basePlate')];
      v.forEach(function (x, i) {
        var h = x * 0.62, mat = i === hi ? (tr === 'down' ? 'r' : o.sig ? 'sig' : 'au') : 'b', parts = [];
        if (o.w.coins) { for (var k = 0; k < Math.max(2, Math.round(h / 0.03)); k++) parts.push(c.C(bw * 0.5, bw * 0.5, 0.026, i === hi ? mat : 'au', [0, 0.014 + k * 0.03, 0], null, 'coin', 32)); }
        else parts.push(o.w.round ? c.C(bw * 0.5, bw * 0.5, h, mat, [0, h / 2, 0], null, 'bar', 32) : c.B(bw, h, bw, Math.min(0.03, bw * 0.25), mat, [0, h / 2, 0], null, 'bar'));
        var it = c.G('barItem', parts, [-W / 2 + gap * (i + 0.5), 0.04, 0]); kids.push(it); P.items.push(it);
      });
      var hx = -W / 2 + gap * (hi + 0.5), hy = v[hi] * 0.62 + 0.06;
      if (tr === 'up' || tr === 'down') { var ar = c.G('trendArrow', [c.X(tr === 'up' ? 'arrowup' : 'arrowdown', 0.15, 0.04, tr === 'up' ? 'gr' : 'r', [0, 0.08, 0], null, 'trendArrow')], [hx, hy, 0]); kids.push(ar); P.items.push(ar); }
      P.hiAt = [hx, hy + 0.1, 0.1]; P.fx = P.hiAt; return c.G('barChart', kids);
    } },
    // Pie: slices fan in one by one, the biggest slides out with a bounce.
    pie: { fit: [0.5, 0.12, 0.66], act: 'pop', tags: 'pie share split segment breakdown', b: function (c, o, P) {
      var U = FG.util, T = c.T, n = Math.max(3, Math.min(6, o.n || 4)), fr = [0.38, 0.24, 0.16, 0.12, 0.06, 0.04].slice(0, n), sum = fr.reduce(function (a, b) { return a + b; }, 0);
      var cols = [o.sig ? 'sig' : 'b', 'w', 'au', 'bl', 'gr', 'am'], a = 0.6 - fr[0] / sum * PI, kids = [], first = null, mid0 = 0;
      fr.forEach(function (f, i) {
        var th = f / sum * TAU, h = i === 0 ? 0.17 : 0.12, sh = new T.Shape();
        // cylinder angle θ sits at world (sin θ, cos θ); after rotateX(-π/2) a shape angle α sits at (cos α, -sin α), so α = θ - π/2
        sh.moveTo(0, 0); sh.absarc(0, 0, 0.4, a - PI / 2, a + th - 0.012 - PI / 2, false); sh.lineTo(0, 0);
        var sg = new T.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 40 }); sg.rotateX(-PI / 2);
        var sl = c.G('slice' + i, [mesh(c, sg, cols[i], 'slice', [0, 0.006, 0])]);
        if (i === 0) { first = sl; mid0 = a + th / 2; sl.position.set(Math.sin(mid0) * 0.06, 0, Math.cos(mid0) * 0.06); }
        kids.push(sl); P.items.push(sl); a += th;
      });
      P.custom = function (p) { var k = p < 0.14 ? 1 - U.seg(p, 0.02, 0.12) : U.E.back(U.seg(p, 0.42, 0.6), 2); first.position.x += Math.sin(mid0) * 0.07 * (k - 1); first.position.z += Math.cos(mid0) * 0.07 * (k - 1); first.position.y += 0.04 * U.bump(p, 0.42, 0.62); };
      P.fx = [Math.sin(mid0) * 0.3, 0.24, Math.cos(mid0) * 0.3]; return c.G('pie', kids);
    } },
    // Progress ring: the arc draws round to its value (o.n percent, default 72) with a bead on the tip.
    ring: { fit: [0.46, 0.42, 0.06], act: 'draw', tags: 'progress ring percent completion goal quota', b: function (c, o, P) {
      var val = o.n ? Math.max(5, Math.min(100, o.n)) / 100 : 0.72, R = 0.3, pts = [];
      for (var i = 0; i <= 64; i++) { var an = PI / 2 - i / 64 * val * TAU; pts.push([Math.cos(an) * R, Math.sin(an) * R, 0.01]); }
      var arc = c.Tb(pts, 0.05, o.sig ? 'sig' : 'b', 'progressArc', 128), tip = c.S(0.055, 'w', pts[pts.length - 1], null, 'arcTip');
      var g = c.G('ring', [c.O(R, 0.03, 'cream', [0, 0, -0.01], null, 'track'), c.C(0.2, 0.2, 0.03, 'w', [0, 0, -0.005], [PI / 2, 0, 0], 'centreDisc'), c.lbl(Math.round(val * 100) + '%', 0.32, 0.14, '#1E2230', [0, 0, 0.016], 'value', 96), arc, tip], [0, 0.42, 0]);
      P.draw = arc; P.curve = arc.userData.curve; P.pen = tip; P.fx = [0, 0.42, 0.1]; return c.G('ringScene', [g]);
    } },
    // Dial: red, amber and green zones; the needle sweeps to its reading (sig sets where it rests).
    dial: { fit: [0.48, 0.36, 0.08], act: 'sweep', tags: 'gauge dial meter speedometer score health risk level', b: function (c, o, P) {
      var r = o.sig === 'red' ? 0.15 : o.sig === 'amber' ? 0.5 : o.sig === 'green' ? 0.86 : 0.72, R = 0.3;
      var kids = [c.C(0.42, 0.42, 0.05, 'w', [0, 0, -0.03], [PI / 2, 0, 0], 'dialFace', 64), c.O(0.42, 0.02, 'b', [0, 0, -0.03], null, 'bezel'),
        c.O(R, 0.045, 'r', [0, 0, 0], [0, 0, PI * 2 / 3 + 0.02], 'zoneRed', PI / 3 - 0.04), c.O(R, 0.045, 'am', [0, 0, 0], [0, 0, PI / 3 + 0.02], 'zoneAmber', PI / 3 - 0.04), c.O(R, 0.045, 'gr', [0, 0, 0], [0, 0, 0.02], 'zoneGreen', PI / 3 - 0.04)];
      var needle = c.G('needle', [c.B(0.026, 0.3, 0.014, 0.007, 'k', [0, 0.13, 0.03], null, 'needleBar'), c.S(0.045, 'k', [0, 0, 0.03], null, 'hub'), c.S(0.018, c.lamp(0xFFD27A, 0.2, 2, 'hubLight'), [0, 0, 0.07], null, 'hubLight')]);
      P.n0 = PI / 2; P.n1 = -PI / 2; P.nRest = r; P.nTo = o.w.max ? 1 : r; needle.rotation.z = P.n0 + (P.n1 - P.n0) * r; P.needle = needle; kids.push(needle);
      var g = c.G('dial', kids, [0, 0.4, 0]); P.fx = [0, 0.56, 0.08];
      return c.G('dialScene', [c.B(0.3, 0.06, 0.18, 0.03, 'k', [0, 0.03, -0.02], null, 'foot'), c.B(0.06, 0.08, 0.04, 0.02, 'k', [0, 0.06, -0.03], null, 'neck'), g]);
    } },
    // Funnel: tiers drop in from the top, then the converted gold bead appears below.
    funnel: { fit: [0.48, 0.42, 0.08], act: 'pop', tags: 'funnel conversion pipeline stages leads', b: function (c, o, P) {
      var kids = [];
      for (var i = 0; i < 4; i++) { var r0 = 0.42 - i * 0.08, t = c.G('tier' + i, [c.C(r0, r0 - 0.06, 0.12, i % 2 ? 'w' : (o.sig ? 'sig' : 'b'), [0, 0, 0], null, 'tier', 48)], [0, 0.7 - i * 0.14, 0]); kids.push(t); P.items.push(t); }
      var bead = c.G('converted', [c.S(0.06, 'au', [0, 0, 0], null, 'convertedBead')], [0, 0.16, 0]); kids.push(c.C(0.08, 0.05, 0.1, 'b', [0, 0.24, 0], null, 'spout', 32), bead); P.items.push(bead);
      P.fx = [0, 0.16, 0.1]; return c.G('funnel', kids);
    } },
    // Line chart on a card: the line draws itself, a bead rides the tip.
    linechart: { fit: [0.5, 0.42, 0.06], act: 'draw', tags: 'line chart trend timeseries', b: function (c, o, P) {
      var tr = o.trend || 'up', v = series(tr, 7), pts = v.map(function (x, i) { return [-0.36 + i / 6 * 0.72, -0.24 + x * 0.46, 0.03]; }), kids = [c.B(0.9, 0.66, 0.04, 0.05, 'w', null, null, 'chartCard')];
      for (var k = 0; k < 4; k++) kids.push(c.B(0.76, 0.006, 0.004, 0.003, 'cream', [0, -0.22 + k * 0.15, 0.022], null, 'gridLine'));
      var line = c.Tb(pts, 0.016, trendCol(o), 'line', 112), tip = c.S(0.034, tr === 'down' ? 'r' : 'au', pts[6], null, 'endMarker');
      kids.push(line, tip); P.draw = line; P.curve = line.userData.curve; P.pen = tip; P.fx = [pts[6][0], pts[6][1] + 0.42, 0.1];
      return c.G('lineScene', [c.G('lineChart', kids, [0, 0.42, 0], [-0.05, 0, 0])]);
    } },
    // KPI tile: a big number (generic metric label), a trend arrow and a sparkline; flips to reveal.
    kpi: { fit: [0.48, 0.42, 0.06], act: 'flip', tags: 'kpi metric number stat scorecard', b: function (c, o, P) {
      var tr = o.trend || (o.sig === 'red' ? 'down' : 'up'), col = trendCol({ trend: tr, sig: o.sig }), spark = series(tr, 6).map(function (x, i) { return [-0.26 + i * 0.1, -0.2 + x * 0.1, 0.03]; });
      var g = c.G('kpiTile', [c.B(0.72, 0.54, 0.05, 0.06, 'w', null, null, 'tile'), c.B(0.72, 0.54, 0.006, 0.06, o.sig ? 'sig' : 'b', [0, 0, -0.026], null, 'tileBack'), c.B(0.26, 0.03, 0.006, 0.015, 'cream', [-0.16, 0.18, 0.027], null, 'caption'),
        c.lbl(kpiText(Object.assign({}, o, { trend: tr })), 0.6, 0.2, '#1E2230', [-0.02, 0.03, 0.029], 'kpiValue', 112), c.X(tr === 'down' ? 'arrowdown' : 'arrowup', 0.09, 0.02, tr === 'down' ? 'r' : 'gr', [0.25, 0.18, 0.035], null, 'trendArrow'),
        c.Tb(spark, 0.008, col, 'sparkline', 40)], [0, 0.42, 0], [-0.06, 0, 0]);
      P.main = g; P.fx = [0.25, 0.6, 0.1]; return c.G('kpiScene', [g]);
    } },
    // Coin stacks: coins rain down and stack up, left to right.
    coins: { fit: [0.5, 0.26, 0.22], act: 'rain', tags: 'coins money revenue savings earnings budget', b: function (c, o, P) {
      var hs = [5, 8, 11].slice(0, Math.max(1, Math.min(3, o.n || 3))), xs = hs.length === 1 ? [0] : hs.length === 2 ? [-0.14, 0.14] : [-0.25, 0, 0.25], kids = [];
      hs.forEach(function (h, s) { for (var k = 0; k < h; k++) { var coin = c.G('coin', [c.C(0.11, 0.11, 0.026, 'au', [0, 0, 0], null, 'coin', 40), c.O(0.1, 0.004, 'gs', [0, 0.013, 0], [PI / 2, 0, 0], 'coinRim')], [xs[s] + ((k * 13) % 5 - 2) * 0.004, 0.014 + k * 0.028, ((k * 7) % 3 - 1) * 0.005]); kids.push(coin); P.items.push(coin); } });
      P.rainH = 0.42; P.fx = [xs[xs.length - 1], hs[hs.length - 1] * 0.028 + 0.06, 0.05]; return c.G('coinStacks', kids);
    } },
    // Token: a big coin or token with a symbol on both faces; flips like a coin toss.
    token: { fit: [0.44, 0.42, 0.06], act: 'flip', tags: 'token coin symbol currency badge', b: function (c, o, P) {
      var gold = !o.w.color && !o.sig, mat = gold ? 'au' : (o.sig ? 'sig' : 'b'), ink = gold ? 'gs' : 'w', txt = curText(o), sides = [];
      [1, -1].forEach(function (s) { sides.push(txt ? c.lbl(txt, 0.34, 0.28, gold ? '#8A6A1F' : '#FFFFFF', [0, 0, s * 0.035], 'tokenMark', 150) : c.X(c.sym('star'), 0.26, 0.026, ink, [0, 0, s * 0.04], null, 'tokenMark')); if (s < 0) sides[sides.length - 1].rotation.y = PI; });
      var g = c.G('token', [c.C(0.3, 0.3, 0.06, mat, [0, 0, 0], [PI / 2, 0, 0], 'tokenDisc', 64), c.O(0.27, 0.012, ink, [0, 0, 0.031], null, 'rimFront'), c.O(0.27, 0.012, ink, [0, 0, -0.031], null, 'rimBack')].concat(sides), [0, 0.42, 0]);
      P.main = g; P.fx = [0, 0.42, 0.12]; return c.G('tokenScene', [g]);
    } },
    // A chunky glossy symbol floating above its shadow (heart, star, check, bolt, shield …).
    symbol: { fit: [0.44, 0.42, 0.06], act: 'hop', tags: 'symbol icon sign mark', b: function (c, o, P) {
      var mat = o.sig ? 'sig' : o.w.gold ? 'au' : o.w.chrome ? 'chrome' : o.w.white ? 'w' : 'b';
      var g = c.G('symbol', [c.X(c.sym('heart'), 0.52, 0.14, mat, [0, 0, 0], null, 'symbol', 0.03)], [0, 0.42, 0]);
      P.main = g; P.fx = [0, 0.42, 0.12]; return c.G('symbolScene', [g]);
    } },
    // Arrow: up (launches), down (drops, red), right (drives off and back), loop (turns), swap (two arrows pass).
    arrow: { fit: [0.48, 0.42, 0.06], act: 'launch', tags: 'arrow direction trend next growth', b: function (c, o, P) {
      var U = FG.util, kind = o.w.right ? 'right' : o.w.loop ? 'loop' : o.w.swap ? 'swap' : o.trend === 'down' ? 'down' : 'up', col = kind === 'down' ? 'r' : kind === 'up' ? (o.sig ? 'sig' : 'gr') : (o.sig ? 'sig' : 'b'), g;
      if (kind === 'loop') {
        var e = PI * 1.6; g = c.G('loopArrow', [c.O(0.26, 0.06, col, [0, 0, 0], null, 'loopArc', e), c.K(0.12, 0.16, col, [Math.cos(e) * 0.26, Math.sin(e) * 0.26, 0], [0, 0, e], 'loopHead')], [0, 0.42, 0]);
        P.spinners = [[g, 'z', 1]]; P.act0 = 'none'; P.custom = function (p, P2, K) { K.haloAt(U.bump(p, 0.3, 0.9) * 0.5, [0, 0.42, 0.1]); K.sparkAt(p, 0.5, [0, 0.42, 0.1]); K.ringAt(U.seg(p, 0.5, 0.86), 0.5, true, [0, 0.42, 0]); };
      } else if (kind === 'swap') {
        var a1 = c.X('arrowright', 0.4, 0.1, col, [0, 0.09, 0], null, 'arrowRight'), a2 = c.X('arrowright', 0.4, 0.1, 'w', [0, -0.09, 0], [0, 0, PI], 'arrowLeft');
        g = c.G('swapArrows', [a1, a2], [0, 0.42, 0]); P.act0 = 'none';
        P.custom = function (p, P2, K) { var k = U.E.back(U.seg(p, 0.12, 0.4), 1.6) * (1 - U.E.io(U.seg(p, 0.7, 0.94))); a1.position.x += 0.14 * k; a2.position.x -= 0.14 * k; K.ringAt(U.seg(p, 0.4, 0.8), 0.5, true, [0, 0.42, 0]); K.sparkAt(p, 0.4, [0, 0.42, 0.1]); };
      } else {
        g = c.G('arrow', [c.X(kind === 'right' ? 'arrowright' : kind === 'down' ? 'arrowdown' : 'arrowup', 0.56, 0.16, col, [0, 0, 0], null, 'arrow', 0.03)], [0, 0.42, 0]);
        if (kind === 'right') P.act0 = 'drive'; else if (kind === 'down') P.act0 = 'hop';
      }
      P.main = g; P.fx = [0, 0.42, 0.12]; return c.G('arrowScene', [g]);
    } },
    // Dartboard on an easel: the dart flies in and lands (a miss with "miss").
    target: { fit: [0.48, 0.44, 0.08], act: 'none', tags: 'target bullseye goal aim objective okr', b: function (c, o, P) {
      var U = FG.util, hit = o.w.miss ? [0.21, 0.13] : [0, 0], rings = [[0.32, 'b'], [0.24, 'w'], [0.16, 'b'], [0.08, o.sig ? 'sig' : 'au']];
      var board = c.G('board', rings.map(function (q, i) { return c.C(q[0], q[0], 0.04, q[1], [0, 0, i * 0.006], [PI / 2, 0, 0], 'ring' + i, 64); }), [0, 0.5, 0], [-0.1, 0, 0]);
      var dart = c.G('dart', [c.C(0.009, 0.009, 0.2, 'k', [0, 0, 0.1], [PI / 2, 0, 0], 'shaft'), c.K(0.013, 0.05, 'chrome', [0, 0, -0.02], [-PI / 2, 0, 0], 'tip'), c.X('tri', 0.07, 0.004, o.sig ? 'sig' : 'b', [0, 0, 0.19], [0, PI / 2, PI / 2], 'flight'), c.X('tri', 0.07, 0.004, o.sig ? 'sig' : 'b', [0, 0, 0.19], [PI / 2, PI / 2, 0], 'flight')], [hit[0], hit[1], 0.05]);
      board.add(dart);
      var legs = [c.C(0.016, 0.016, 0.7, 'wood', [-0.16, 0.34, 0.06], [0.12, 0, 0.22], 'leg'), c.C(0.016, 0.016, 0.7, 'wood', [0.16, 0.34, 0.06], [0.12, 0, -0.22], 'leg'), c.C(0.016, 0.016, 0.64, 'wood', [0, 0.3, -0.16], [-0.3, 0, 0], 'leg')];
      P.custom = function (p, P2, K) {
        var fly = p < 0.02 ? 0 : p < 0.1 ? -1 : p < 0.34 ? 1 - U.E.in(U.seg(p, 0.16, 0.34)) : 0;
        if (fly < 0) dart.scale.multiplyScalar(0.01); else { dart.position.x += 0.5 * fly; dart.position.y += 0.25 * fly; dart.position.z += 0.8 * fly; }
        board.rotation.x += U.wob(p, 0.34, 0.7, 4) * 0.05; K.ringAt(U.seg(p, 0.34, 0.74), 0.5, true, [hit[0], 0.5 + hit[1], 0.06]); K.sparkAt(p, 0.34, [hit[0], 0.5 + hit[1], 0.08]); K.haloAt(U.bump(p, 0.32, 0.8) * 0.5, [hit[0], 0.5 + hit[1], 0.06]);
      };
      return c.G('target', legs.concat([board]));
    } }
  } });

  def('measure', { tags: 'measure level status meter', forms: {
    // Globe on a stand: turns once on its tilted axis, map pins riding with it.
    globe: { fit: [0.48, 0.46, 0.06], act: 'spin', tags: 'globe world global international markets regions', b: function (c, o, P) {
      var T = c.T, spin = c.G('spin', [c.S(0.3, 'sky', [0, 0, 0], null, 'ocean', 48, 32)]), Z = new T.Vector3(0, 0, 1);
      var land = [[0.4, 0.5, 0.13], [-0.6, 0.3, 0.11], [1.6, -0.2, 0.12], [2.6, 0.4, 0.13], [3.6, -0.4, 0.1], [4.6, 0.2, 0.12], [5.4, -0.1, 0.09], [0.9, -0.5, 0.08]];
      land.forEach(function (q) { var d = new T.Vector3(Math.cos(q[1]) * Math.sin(q[0]), Math.sin(q[1]), Math.cos(q[1]) * Math.cos(q[0])); var b = c.S(q[2], 'leaf', [d.x * 0.29, d.y * 0.29, d.z * 0.29], [1, 0.72, 0.16], 'land'); b.quaternion.setFromUnitVectors(Z, d); spin.add(b); });
      var np = Math.max(1, Math.min(4, o.n || 3));
      for (var i = 0; i < np; i++) { var a = 0.3 + i * 1.7, la = 0.5 - i * 0.35, d = new T.Vector3(Math.cos(la) * Math.sin(a), Math.sin(la), Math.cos(la) * Math.cos(a)), pin = c.G('pin', [c.C(0.006, 0.006, 0.07, 's', [0, 0.035, 0], null, 'pinNeedle'), c.S(0.026, i === 0 ? (o.sig ? 'sig' : 'r') : 'b', [0, 0.075, 0], null, 'pinHead')], [d.x * 0.3, d.y * 0.3, d.z * 0.3]); pin.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d); spin.add(pin); }
      var tilt = c.G('tilt', [spin, c.O(0.34, 0.01, 'au', [0, 0, 0], [0, PI / 2, 0], 'meridian', PI)], [0, 0.5, 0], [0, 0, 0.41]);
      P.spinT = spin; P.fx = [0, 0.5, 0.3];
      return c.G('globe', [c.L([0.001, 0, 0.16, 0, 0.17, 0.02, 0.08, 0.05, 0.03, 0.08, 0.001, 0.08], 'b', [0, 0, 0], 'stand', 48), c.C(0.014, 0.014, 0.12, 'au', [0, 0.13, 0], null, 'post'), tilt]);
    } },
    // Map tile with location pins that drop in and bounce.
    mappin: { fit: [0.5, 0.18, 0.5], act: 'rain', tags: 'map location pin place address store venue delivery', b: function (c, o, P) {
      var n = Math.max(1, Math.min(3, o.n || 1)), spots = [[0.06, 0.04], [-0.24, -0.12], [0.26, -0.16]], kids = [c.B(0.84, 0.04, 0.64, 0.04, 'w', [0, 0.02, 0], null, 'tile'), c.face('map', 0.8, 0.6, [0, 0.0405, 0], [-PI / 2, 0, 0], true, 'map')];
      for (var i = 0; i < n; i++) { var s = spots[i], pin = c.G('pin', [c.X('pin', i ? 0.2 : 0.3, 0.07, i ? 'b' : (o.sig ? 'sig' : 'r'), [0, i ? 0.11 : 0.165, 0], null, 'pinHead')], [s[0], 0.04, s[1]]); kids.push(pin); P.items.push(pin); }
      P.rainH = 0.5; P.fx = [0.06, 0.3, 0.04]; return c.G('mapPins', kids);
    } },
    // Balance scale: tips, then swings to level (props sit on the pans).
    balance: { fit: [0.5, 0.42, 0.06], act: 'none', tags: 'balance scale tradeoff fair compliance equal', b: function (c, o, P) {
      var U = FG.util, beam = c.G('beam', [c.B(0.7, 0.046, 0.05, 0.018, 'au', null, null, 'beamBar'), c.S(0.04, 'au', [0, 0, 0], null, 'pivotKnob')], [0, 0.72, 0]);
      var pan = function (pr, side) { var g = c.G('pan' + side, [c.Tb([[-0.1, 0, 0], [0, 0.22, 0], [0.1, 0, 0]], 0.0065, 's', 'chains', 12), c.L([0.001, 0, 0.13, 0.002, 0.15, 0.03, 0.001, 0.012], 'au', [0, -0.02, 0], 'dish', 40)]); var q = pr ? c.part(pr, [0, 0.01, 0], null, 1.1) : null; if (q) g.add(q); return g; };
      var L = pan(o.props[0], 'L'), R = pan(o.props[1], 'R');
      P.custom = function (p, P2, K) {
        var a = (o.w.heavy ? 0.16 : 0) + (p < 0.12 ? 0.22 * U.E.io(U.seg(p, 0.02, 0.12)) * (o.w.heavy ? 0 : 1) : U.wob(p, 0.12, 0.88, 4) * 0.3 * (o.w.heavy ? 0.5 : 1));
        beam.rotation.z += a; var cx = Math.cos(a) * 0.32, cy = Math.sin(a) * 0.32;
        L.position.set(-cx, 0.72 - cy - 0.22, 0); R.position.set(cx, 0.72 + cy - 0.22, 0);
        K.ringAt(U.seg(p, 0.3, 0.7), 0.55); K.haloAt(U.bump(p, 0.6, 0.95) * 0.4, [0, 0.72, 0.1]); K.sparkAt(p, 0.86, [0, 0.76, 0.1]);
      };
      return c.G('balance', [c.L([0.001, 0, 0.18, 0, 0.19, 0.02, 0.1, 0.05, 0.001, 0.05], o.sig ? 'sig' : 'b', [0, 0, 0], 'base', 48), c.C(0.026, 0.032, 0.68, 'au', [0, 0.38, 0], null, 'column'), beam, L, R]);
    } },
    // Hourglass: flips and the sand runs through (symmetric, so the loop is seamless).
    hourglass: { fit: [0.44, 0.44, 0.06], act: 'none', tags: 'hourglass time deadline waiting trial countdown patience', b: function (c, o, P) {
      var U = FG.util, sand = c.gl(o.sig === 'red' ? 0xE36A5A : 0xE9C27A, { roughness: 0.6, clearcoat: 0 }, 'sand'), cap = o.w.wood ? 'wood' : (o.sig ? 'sig' : 'b');
      var sb = c.G('sandBottom', [c.K(0.13, 0.12, sand, [0, 0.06, 0], null, 'sandPile', 40)], [0, -0.29, 0]), st = c.G('sandTop', [c.K(0.13, 0.12, sand, [0, -0.06, 0], [PI, 0, 0], 'sandPile', 40)], [0, 0.29, 0]);
      var stream = c.C(0.006, 0.006, 0.28, sand, [0, -0.14, 0], null, 'stream', 8);
      var kids = [c.C(0.2, 0.2, 0.04, cap, [0, 0.33, 0], null, 'capTop', 48), c.C(0.2, 0.2, 0.04, cap, [0, -0.33, 0], null, 'capBottom', 48), sb, st, stream,
        c.L([0.001, -0.31, 0.12, -0.3, 0.155, -0.2, 0.13, -0.1, 0.03, -0.02, 0.03, 0.02, 0.13, 0.1, 0.155, 0.2, 0.12, 0.3, 0.001, 0.31], 'g', [0, 0, 0], 'glass', 48)];
      [0, 2.1, 4.2].forEach(function (a) { kids.push(c.C(0.012, 0.012, 0.62, 'au', [Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17], null, 'rod')); });
      var hg = c.G('hourglass', kids, [0, 0.43, 0]);
      P.custom = function (p, P2, K) {
        var f = U.E.io(U.seg(p, 0.06, 0.26)), d = U.seg(p, 0.3, 0.94);
        hg.rotation.z += PI * f + U.wob(p, 0.26, 0.4, 3) * 0.05; hg.position.y += 0.05 * U.bump(p, 0.04, 0.28);
        sb.scale.multiplyScalar(Math.max(0.001, 1 - d)); st.scale.multiplyScalar(Math.max(0.001, d)); stream.visible = stream.visible && p > 0.3 && p < 0.94;
        if (stream.visible) stream.position.y += 0.28;   // visible only after the flip, so mirror it into the bulb that is now below
        K.ringAt(U.seg(p, 0.26, 0.6), 0.5); K.haloAt(U.bump(p, 0.84, 1) * 0.4, [0, 0.43, 0.1]); K.sparkAt(p, 0.94, [0, 0.2, 0.1]);
      };
      return hg;
    } },
    // Thermometer: the column runs up to the top and settles at its level (red hot, amber warm, blue/green cool).
    thermo: { fit: [0.46, 0.46, 0.06], act: 'fill', tags: 'thermometer temperature heat risk churn hot cold', b: function (c, o, P) {
      var r = o.sig === 'red' ? 0.85 : o.sig === 'amber' ? 0.55 : o.sig ? 0.3 : 0.6, liq = o.sig === 'amber' ? 'am' : o.sig === 'green' ? 'gr' : o.sig === 'blue' ? 'bl' : 'r';
      var col = c.G('column', [c.C(0.034, 0.034, 1, liq, [0, 0.5, 0], null, 'columnLiquid', 24)], [0, 0.2, 0]); col.scale.y = 0.62 * r;
      var kids = [c.B(0.26, 0.92, 0.03, 0.1, 'w', [0, 0.48, -0.08], null, 'backPlate'), c.S(0.086, liq, [0, 0.14, 0], null, 'bulbLiquid'), col, c.Ca(0.058, 0.62, 'g', [0, 0.53, 0], null, 'glassTube'), c.S(0.11, 'g', [0, 0.14, 0], null, 'glassBulb')];
      for (var i = 0; i < 6; i++) kids.push(c.B(i % 2 ? 0.04 : 0.07, 0.008, 0.004, 0.003, 'k', [0.1, 0.28 + i * 0.1, -0.06], null, 'tick'));
      P.liquid = [col]; P.fRest = r; P.fx = [0, 0.2 + 0.62 * r, 0.1]; return c.G('thermometer', kids);
    } },
    // Battery: cells light one after another (4 green, 2 amber, 1 red).
    battery: { fit: [0.48, 0.3, 0.1], act: 'light', tags: 'battery charge energy health capacity power level', b: function (c, o, P) {
      var lit = o.sig === 'red' ? 1 : o.sig === 'amber' ? 2 : o.sig === 'green' ? 4 : 3, col = o.sig === 'red' ? 0xE23C46 : o.sig === 'amber' ? 0xE9A028 : 0x1FAA6E, kids = [];
      for (var i = 0; i < 4; i++) kids.push(c.B(0.14, 0.26, 0.2, 0.03, i < lit ? c.lamp(col, 0.3, 1.5, 'cell') : 'cream', [-0.24 + i * 0.16, 0.23, 0], null, 'cell'));
      kids.push(c.B(0.76, 0.38, 0.3, 0.08, 'g', [0, 0.23, 0], null, 'case'), c.B(0.06, 0.14, 0.14, 0.03, o.sig ? 'sig' : 'b', [0.41, 0.23, 0], null, 'terminal'), c.B(0.7, 0.03, 0.26, 0.015, 'k', [0, 0.05, 0], null, 'floor'));
      var g = c.G('battery', kids); var bs = c.badges([0, 0.52, 0.12]); bs.forEach(function (b) { g.add(b); });
      P.fx = [0, 0.48, 0.14]; return g;
    } },
    // Lab flask: the glowing liquid rises and bubbles, then settles (experiments, tests, hypotheses).
    flask: { fit: [0.44, 0.38, 0.06], act: 'fill', tags: 'flask experiment test lab hypothesis science', b: function (c, o, P) {
      var liq = c.lamp(o.sig === 'green' ? 0x3FE08F : o.sig === 'red' ? 0xFF5A66 : o.sig === 'amber' ? 0xFFB23E : o.sig === 'blue' ? 0x6FA2FF : c.fin.glow, 0.35, 1.2, 'liquid');
      var fillG = c.G('liquid', [c.C(0.1, 0.25, 0.22, liq, [0, 0.11, 0], null, 'liquid', 40)], [0, 0.012, 0]), bub = [];
      for (var i = 0; i < 5; i++) bub.push(c.S(0.014 + (i % 2) * 0.008, c.gl(0xffffff, { transparent: true, opacity: 0.75, roughness: 0.1 }, 'bubble'), [((i * 37) % 9 - 4) * 0.025, 0.05, ((i * 11) % 5 - 2) * 0.02], null, 'bubble'));
      var kids = [fillG].concat(bub, [c.L([0.001, 0, 0.26, 0, 0.27, 0.02, 0.08, 0.44, 0.07, 0.6, 0.085, 0.62, 0.085, 0.64], 'g', [0, 0, 0], 'flaskGlass', 48)]);
      if (o.w.cork) kids.push(c.C(0.075, 0.062, 0.07, 'cork', [0, 0.65, 0], null, 'cork', 24));
      P.liquid = [fillG]; P.fRest = 0.7; P.bubbles = bub; P.bubbleRise = 0.2; P.fx = [0, 0.4, 0.1]; return c.G('flask', kids);
    } },
    // Dice: both tumble through the air and land (experiments, chance, A/B).
    dice: { fit: [0.48, 0.22, 0.22], act: 'none', tags: 'dice chance experiment random probability ab test', b: function (c, o, P) {
      var U = FG.util, pipM = c.mat('k'), L = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [-1, 0], [-1, -1], [1, 1], [1, 0], [1, -1]] };
      var die = function (mat, name) {
        var kids = [c.B(0.24, 0.24, 0.24, 0.055, mat, null, null, 'cube')], F = [[1, 'z', 1], [6, 'z', -1], [2, 'y', 1], [5, 'y', -1], [3, 'x', 1], [4, 'x', -1]];
        F.forEach(function (f) { L[f[0]].forEach(function (q) { var a = q[0] * 0.065, b = q[1] * 0.065, s = f[2] * 0.12, pos = f[1] === 'z' ? [a, b, s] : f[1] === 'y' ? [a, s, b] : [s, a, b], sc = f[1] === 'z' ? [1, 1, 0.35] : f[1] === 'y' ? [1, 0.35, 1] : [0.35, 1, 1]; kids.push(c.S(0.022, f[0] === 1 ? 'r' : pipM, pos, sc, 'pip', 12, 8)); }); });
        return c.G(name, kids);
      };
      var d1 = die(o.sig ? 'sig' : 'w', 'dieA'), d2 = die(o.sig ? 'w' : 'b', 'dieB'); d1.position.set(-0.17, 0.12, 0); d2.position.set(0.18, 0.12, 0.08); d2.rotation.y = 0.5;
      P.custom = function (p, P2, K) {
        [[d1, 0.12, 1], [d2, 0.18, -1]].forEach(function (q) { var a = U.seg(p, q[1], q[1] + 0.3), y = 0.24 * Math.sin(a * PI); q[0].position.y += y; q[0].rotation.x += q[2] * TAU * U.E.out(a); q[0].rotation.z += -q[2] * PI * U.E.out(a); q[0].position.y -= 0.02 * U.bump(p, q[1] + 0.3, q[1] + 0.38); });
        K.ringAt(U.seg(p, 0.48, 0.84), 0.6); K.sparkAt(p, 0.48, [0.18, 0.2, 0.1]); K.puffAt(p, 0.44); K.haloAt(U.bump(p, 0.46, 0.86) * 0.35, [0, 0.2, 0.1]);
      };
      return c.G('dice', [d1, d2]);
    } },
    // Network: a pulse hops from node to node and each node lights as it arrives.
    network: { fit: [0.5, 0.44, 0.06], act: 'travel', tags: 'network graph nodes connections referral data flow integration', b: function (c, o, P) {
      var N = [[-0.36, 0.26, 0], [-0.12, 0.62, 0.04], [0.08, 0.3, -0.02], [0.34, 0.58, 0.02], [0.3, 0.16, 0.04], [-0.02, 0.84, -0.02]], E = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 3], [0, 2], [2, 4]], kids = [];
      E.forEach(function (e) { kids.push(c.Tb([N[e[0]], N[e[1]]], 0.013, 's', 'edge', 4)); });
      var order = [0, 1, 2, 3, 4], col = o.sig ? null : c.fin.glow;
      order.forEach(function (i) { kids.push(c.S(0.074, c.lamp(col || ({ green: 0x3FE08F, red: 0xFF5A66, amber: 0xFFB23E, blue: 0x6FA2FF, gold: 0xFFD27A })[o.sig], 0.15, 1.6, 'node'), N[i], null, 'node')); });
      kids.push(c.S(0.062, 'w', N[5], null, 'node'));
      var pulse = c.S(0.044, 'au', N[0], null, 'pulse'); kids.push(pulse);
      P.traveler = pulse; P.path = order.map(function (i) { return N[i]; }); P.hopH = 0.03; P.fx = [N[4][0], N[4][1], 0.1]; return c.G('network', kids);
    } },
    // Building blocks: cubes drop into a pyramid, bottom row first (letters with "abc").
    blocks: { fit: [0.48, 0.3, 0.16], act: 'rain', tags: 'blocks building modular foundation stack components', b: function (c, o, P) {
      var cols = [o.sig ? 'sig' : 'b', 'w', 'au', 'bl', 'gr', 'am'], pos = [[-0.22, 0], [0, 0], [0.22, 0], [-0.11, 1], [0.11, 1], [0, 2]], kids = [];
      pos.forEach(function (q, i) { var parts = [c.B(0.2, 0.2, 0.2, 0.04, cols[i], [0, 0.1, 0], null, 'block')]; if (o.w.abc) parts.push(c.lbl('ABCDEF'.charAt(i), 0.14, 0.14, i === 1 ? '#1E2230' : '#FFFFFF', [0, 0.1, 0.102], 'letter', 150)); var b = c.G('block' + i, parts, [q[0], q[1] * 0.205, 0], [0, ((i * 5) % 3 - 1) * 0.06, 0]); kids.push(b); P.items.push(b); });
      P.rainH = 0.5; P.fx = [0, 0.66, 0.1]; return c.G('blocks', kids);
    } },
    // Staircase: a climber hops up step by step to the flag on top.
    stairs: { fit: [0.5, 0.34, 0.14], act: 'travel', tags: 'stairs steps progress levels growth career maturity', b: function (c, o, P) {
      var n = Math.max(3, Math.min(5, o.n || 4)), kids = [], path = [], sw = 0.84 / n;
      for (var i = 0; i < n; i++) { var h = 0.12 * (i + 1), x = -0.42 + sw * (i + 0.5); kids.push(c.B(sw, h, 0.36, 0.03, i === n - 1 ? (o.sig ? 'sig' : 'au') : i % 2 ? 'w' : 'b', [x, h / 2, 0], null, 'step')); path.push([x, h, 0.04]); }
      kids.push(c.part('flag', [path[n - 1][0] + 0.04, path[n - 1][1], -0.1], null, 1.1));
      var climber = c.G('climber', [c.K(0.045, 0.12, 'ink', [0, 0.06, 0], null, 'climberBody', 24), c.S(0.035, 'ink', [0, 0.15, 0], null, 'climberHead')], path[0]); kids.push(climber);
      P.traveler = climber; P.path = path; P.hopH = 0.1; P.fx = [path[n - 1][0], path[n - 1][1] + 0.2, 0.05]; return c.G('stairs', kids);
    } },
    // Mountain: a climber zig-zags up the trail to the summit flag.
    mountain: { fit: [0.5, 0.36, 0.1], act: 'travel', tags: 'mountain summit peak goal ambition challenge climb', b: function (c, o, P) {
      var rock = c.gl(0x8C94A3, { roughness: 0.5, clearcoat: 0.4, flatShading: true }, 'rock'), H = 0.62, R0 = 0.42;
      var path = [[0.6, 0.04], [-0.3, 0.2], [0.35, 0.38], [0, 0.6]].map(function (q) { var R = R0 * (1 - q[1] / H) + 0.012; return [R * Math.sin(q[0]), q[1], R * Math.cos(q[0])]; });
      var climber = c.G('climber', [c.K(0.035, 0.09, 'ink', [0, 0.045, 0], null, 'climberBody', 20), c.S(0.026, 'ink', [0, 0.11, 0], null, 'climberHead')], path[0]);
      P.traveler = climber; P.path = path; P.hopH = 0.04; P.fx = [0, 0.72, 0.05];
      return c.G('mountain', [c.K(R0, H, rock, [0, H / 2, 0], null, 'peak', 7), c.K(0.15, 0.22, 'snow', [0, 0.53, 0], null, 'snowCap', 7), c.K(0.28, 0.42, rock, [-0.3, 0.21, -0.14], null, 'peakSmall', 6),
        c.Tb(path, 0.006, 'w', 'trail', 40), c.part('flag', [0, 0.6, 0], null, 1.0), climber]);
    } },
    // Sprout in a pot: stem then leaves pop up (coins for "money", a bloom with "flower").
    sprout: { fit: [0.44, 0.36, 0.08], act: 'pop', tags: 'sprout plant growth nurture seed organic grow', b: function (c, o, P) {
      var kids = [c.L([0.001, 0, 0.13, 0, 0.17, 0.24, 0.19, 0.25, 0.19, 0.28, 0.001, 0.28], o.sig ? 'sig' : 'b', [0, 0, 0], 'pot', 48), c.C(0.165, 0.165, 0.02, 'soil', [0, 0.27, 0], null, 'soil', 40)];
      var stem = c.G('stem', [c.C(0.013, 0.017, 0.32, 'leaf', [0, 0.16, 0], null, 'stem', 12)], [0, 0.28, 0]); kids.push(stem); P.items.push(stem);
      [[0.38, -1, 0.9], [0.46, 1, -0.9], [0.56, -1, 0.6]].forEach(function (q, i) {
        var leaf = o.w.money ? c.G('coinLeaf', [c.C(0.06, 0.06, 0.014, 'au', [q[1] * 0.07, 0.02, 0], [PI / 2, 0, q[1] * 0.4], 'coinLeaf', 32)], [0, q[0], 0]) : c.G('leaf', [c.X('leaf', 0.17, 0.014, 'leaf', [q[1] * 0.07, 0.03, 0], [0, 0, q[2]], 'leaf')], [0, q[0], 0]);
        kids.push(leaf); P.items.push(leaf);
      });
      if (o.w.flower) { var bloom = c.G('bloom', [c.S(0.035, 'au', [0, 0, 0.01], null, 'bloomCentre')], [0, 0.62, 0]); for (var k = 0; k < 6; k++) bloom.add(c.S(0.04, o.sig ? 'sig' : 'b', [Math.cos(k * PI / 3) * 0.05, Math.sin(k * PI / 3) * 0.05, 0], [1, 1, 0.5], 'petal')); kids.push(bloom); P.items.push(bloom); }
      P.fx = [0, 0.62, 0.05]; return c.G('sprout', kids);
    } },
    // Piggy bank: a coin drops into the slot, the pig squashes and wiggles.
    piggy: { fit: [0.48, 0.34, 0.08], act: 'stamp', tags: 'piggy bank savings budget cost save money', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', coin = c.G('coin', [c.C(0.08, 0.08, 0.02, 'au', [0, 0, 0], [PI / 2, 0, 0], 'coin', 40), c.O(0.07, 0.004, 'gs', [0, 0, 0.011], null, 'coinRim')], [0, 0.74, 0]);
      var kids = [c.S(0.3, col, [0, 0.32, 0], [1.2, 0.95, 0.95], 'body', 48, 32), c.C(0.09, 0.1, 0.08, col, [0.38, 0.32, 0], [0, 0, PI / 2], 'snout', 32), c.S(0.016, 'k', [0.42, 0.34, 0.035], null, 'nostril'), c.S(0.016, 'k', [0.42, 0.34, -0.035], null, 'nostril'),
        c.K(0.07, 0.1, col, [0.18, 0.58, 0.12], [0.3, 0, -0.2], 'ear'), c.K(0.07, 0.1, col, [0.18, 0.58, -0.12], [-0.3, 0, -0.2], 'ear'), c.S(0.025, 'k', [0.3, 0.42, 0.13], null, 'eye'), c.S(0.025, 'k', [0.3, 0.42, -0.13], null, 'eye'),
        c.Tb([[-0.36, 0.34, 0], [-0.42, 0.38, 0.02], [-0.44, 0.33, 0.04], [-0.4, 0.31, 0.02]], 0.012, col, 'tail', 16), c.B(0.14, 0.012, 0.04, 0.006, 'k', [0, 0.605, 0], null, 'slot'), coin];
      [[0.18, 0.13], [0.18, -0.13], [-0.18, 0.13], [-0.18, -0.13]].forEach(function (q) { kids.push(c.C(0.05, 0.05, 0.1, col, [q[0], 0.05, q[1]], null, 'leg', 24)); });
      var g = c.G('piggy', kids); P.tool = coin; P.toolDrop = 0.15; P.hitAt = [0, 0.62, 0.05]; P.main = g; P.fx = [0, 0.66, 0.1]; return g;
    } },
    // Vault: the dial spins, the door swings open on golden light.
    vault: { fit: [0.48, 0.42, 0.06], act: 'open', tags: 'vault safe secure savings protected data vault', b: function (c, o, P) {
      var shell = o.sig ? 'sig' : 'b', glow = c.lamp(0xFFD27A, 0.15, 1.6, 'vaultGlow');
      var dial = c.G('dial', [c.C(0.075, 0.075, 0.03, 'chrome', [0, 0, 0], [PI / 2, 0, 0], 'dial', 40)].concat([0, 2.1, 4.2].map(function (a) { return c.Ca(0.01, 0.07, 'chrome', [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.02], [0, 0, a - PI / 2], 'spoke'); })), [0.25, 0, 0.045]);
      var door = c.G('door', [c.B(0.5, 0.5, 0.06, 0.04, 'steel', [0.25, 0, 0], null, 'doorPlate'), dial, c.C(0.018, 0.018, 0.1, 'k', [0.02, 0.15, 0.03], null, 'hinge'), c.C(0.018, 0.018, 0.1, 'k', [0.02, -0.15, 0.03], null, 'hinge')], [-0.25, 0.4, 0.27]);
      var kids = [c.B(0.66, 0.66, 0.04, 0.03, shell, [0, 0.4, -0.25], null, 'back'), c.B(0.66, 0.06, 0.54, 0.03, shell, [0, 0.7, 0], null, 'top'), c.B(0.66, 0.06, 0.54, 0.03, shell, [0, 0.1, 0], null, 'bottom'),
        c.B(0.06, 0.66, 0.54, 0.03, shell, [-0.3, 0.4, 0], null, 'side'), c.B(0.06, 0.66, 0.54, 0.03, shell, [0.3, 0.4, 0], null, 'side'), c.B(0.54, 0.54, 0.01, 0.02, glow, [0, 0.4, -0.22], null, 'glowPanel'),
        c.B(0.16, 0.06, 0.08, 0.01, 'au', [-0.1, 0.16, -0.05], null, 'goldBar'), c.B(0.16, 0.06, 0.08, 0.01, 'au', [0.08, 0.16, -0.05], null, 'goldBar'), c.B(0.16, 0.06, 0.08, 0.01, 'au', [-0.01, 0.22, -0.05], null, 'goldBar'), door];
      [-0.2, 0.2].forEach(function (x) { kids.push(c.C(0.03, 0.03, 0.07, 'k', [x, 0.035, 0.18], null, 'foot')); kids.push(c.C(0.03, 0.03, 0.07, 'k', [x, 0.035, -0.18], null, 'foot')); });
      P.door = door; P.doorAngle = -1.7; P.spinners = [[dial, 'z', 1]]; P.fx = [0, 0.4, 0.3]; P.riseAt = [0, 0.4, 0.3]; return c.G('vault', kids);
    } },
    // Calculator lying on the desk: keys ripple as numbers are punched in.
    calc: { fit: [0.46, 0.14, 0.52], act: 'type', tags: 'calculator roi budget pricing cost estimate math', b: function (c, o, P) {
      var kids = [c.B(0.52, 0.05, 0.72, 0.05, o.sig ? 'sig' : 'b', [0, 0.025, 0], null, 'body'), c.B(0.44, 0.03, 0.16, 0.02, 'k', [0, 0.06, -0.24], null, 'screen'),
        c.lbl(o.w.roi ? '+38%' : '1,280', 0.38, 0.11, '#9FF5C4', [0, 0.077, -0.24], 'readout', 90)];
      kids[2].rotation.x = -PI / 2;
      for (var r = 0; r < 4; r++) for (var k = 0; k < 4; k++) { var key = c.B(0.09, 0.03, 0.08, 0.02, k === 3 ? (r === 3 ? 'au' : 'cream') : 'w', [-0.165 + k * 0.11, 0.065, -0.07 + r * 0.1], null, 'key'); kids.push(key); P.items.push(key); }
      P.fx = [0, 0.24, -0.2]; return c.G('calculator', kids);
    } }
  } });

  FG.groups.c = true;
  if (FG.tick) FG.tick();
})();
