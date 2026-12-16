/* Sheroo 3D · pack 3 of 8 · Marketing launches · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var hex = function (mm) { return '#' + mm.color.getHexString(); };
    var star = function (n, r1, r2) { var s = new H.T.Shape(); for (var i = 0; i < n * 2; i++) { var a = i * PI / n + PI / 2, r = i % 2 ? r2 : r1, x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.closePath(); return s; };
    var heart = function (k) { var s = new H.T.Shape(); s.moveTo(0, -0.1 * k); s.bezierCurveTo(-0.02 * k, -0.08 * k, -0.12 * k, -0.02 * k, -0.12 * k, 0.04 * k); s.bezierCurveTo(-0.12 * k, 0.1 * k, -0.05 * k, 0.12 * k, 0, 0.06 * k); s.bezierCurveTo(0.05 * k, 0.12 * k, 0.12 * k, 0.1 * k, 0.12 * k, 0.04 * k); s.bezierCurveTo(0.12 * k, -0.02 * k, 0.02 * k, -0.08 * k, 0, -0.1 * k); return s; };
    var extr = function (shape, d, b) { return new H.T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 }); };

    // 1 ─ Launch button: the safety cover flips up, the dome is pressed hard, confetti bursts and the cover closes again.
    F('bigbutton', 'Launch button', 'marketing', 'launch button go live big press ship start release day', 'Launches', function (m) {
      var base = M(H.lathe([0, 0, 0.25, 0, 0.26, 0.02, 0.25, 0.07, 0.22, 0.085, 0, 0.085], 64), m.dark, 'housing');
      var bezel = M(H.tor(0.2, 0.018, null, 12, 64), m.accent, 'bezel', [0, 0.086, 0], [PI / 2, 0, 0]);
      var dome = M(new H.T.SphereGeometry(0.17, 48, 24, 0, PI * 2, 0, PI / 2), m.body, 'dome', null, null, [1, 0.55, 1]);
      var cap = grp('cap', [dome], [0, 0.086, 0]);
      var cover = grp('coverHinge', [M(new H.T.SphereGeometry(0.205, 40, 20, 0, PI * 2, 0, PI / 2), m.glass, 'safetyCover', [0, 0, 0.2], null, [1, 0.62, 1])], [0, 0.088, -0.2]);
      var hinge = M(H.cyl(0.014, 0.014, 0.12, 16), m.accent, 'coverHingePin', [0, 0.09, -0.2], [0, 0, PI / 2]);
      return { root: grp('bigbutton', [base, bezel, cap, cover, hinge]), cap: cap, cover: cover };
    }, function (p, P, K) {
      var open = E.back(seg(p, 0, 0.16), 1.3) * (1 - E.io(seg(p, 0.82, 0.96))), press = E.in(seg(p, 0.18, 0.32)) * (1 - E.back(seg(p, 0.34, 0.56), 1.8));
      P.cover.rotation.x = -1.9 * open;
      P.cap.scale.y = 1 - 0.55 * press; P.cap.scale.x = P.cap.scale.z = 1 + 0.06 * press;
      K.confettiAt(p, 0.33); K.sparkAt(p, 0.32, [0, 0.16, 0]); K.ringAt(seg(p, 0.32, 0.7), 0.62); K.haloAt(bump(p, 0.3, 0.66) * 0.8, [0, 0.2, 0]);
    }, [0.46, 0.12, 0.32]);

    // 2 ─ Countdown clock: the flap snaps 1 → 3, then counts 3 → 2 → 1 with heavy falling flaps and a spark on the last.
    F('flipclock', 'Countdown clock', 'marketing', 'countdown flip clock launch timer days left deadline event go live', 'Counts down', function (m) {
      var tex = {};
      ['1', '2', '3'].forEach(function (d) { tex[d] = H.canvasTex(256, 320, function (x, w, h) { x.fillStyle = '#1E2230'; x.fillRect(0, 0, w, h); x.fillStyle = '#F7F4EF'; x.font = '800 250px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(d, w / 2, h / 2 + 14); x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, h / 2 - 3, w, 6); }); });
      var half = function (top) { var g = new H.T.PlaneGeometry(0.3, 0.19), uv = g.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setY(i, top ? 0.5 + uv.getY(i) * 0.5 : uv.getY(i) * 0.5); return g; };
      var mk = function (top, name) { var mat = new H.T.MeshBasicMaterial({ map: tex['1'], toneMapped: false }); mat.name = name + 'Mat'; var mm = new H.T.Mesh(half(top), mat); mm.name = name; return mm; };
      var top = mk(true, 'topHalf'), bot = mk(false, 'bottomHalf'), ff = mk(true, 'flapFront'), fb = mk(false, 'flapBack');
      top.position.set(0, 0.097, 0.004); bot.position.set(0, -0.097, 0.004); ff.position.set(0, 0.095, 0); fb.position.set(0, 0.095, 0); fb.rotation.x = PI;
      var flap = grp('flap', [ff, fb], [0, 0, 0.007]);
      var housing = M(rbox(0.42, 0.5, 0.12, 0.07), m.body, 'housing', [0, 0, -0.064]);
      var slot = M(rbox(0.34, 0.42, 0.01, 0.03), m.dark, 'cardBack', [0, 0, -0.004]);
      var pins = [-1, 1].map(function (s, i) { return M(H.cyl(0.014, 0.014, 0.03, 16), m.accent, 'hingePin' + i, [s * 0.165, 0, 0.004], [0, 0, PI / 2]); });
      var feet = [-1, 1].map(function (s, i) { return M(rbox(0.07, 0.05, 0.14, 0.02), m.dark, 'foot' + i, [s * 0.13, -0.27, -0.06]); });
      var clock = grp('clock', [housing, slot, top, bot, flap].concat(pins, feet), [0, 0.3, 0]);
      return { root: grp('flipclock', [clock]), tex: tex, top: top, bot: bot, ff: ff, fb: fb, flap: flap, clock: clock };
    }, function (p, P, K) {
      var st = p < 0.04 ? ['1'] : p < 0.1 ? ['1', '3', seg(p, 0.04, 0.1)] : p < 0.16 ? ['3'] : p < 0.24 ? ['3', '2', seg(p, 0.16, 0.24)] : p < 0.28 ? ['2'] : p < 0.36 ? ['2', '1', seg(p, 0.28, 0.36)] : ['1'];
      if (st.length === 1) { P.top.material.map = P.tex[st[0]]; P.bot.material.map = P.tex[st[0]]; P.flap.visible = false; }
      else { P.top.material.map = P.tex[st[1]]; P.bot.material.map = P.tex[st[0]]; P.ff.material.map = P.tex[st[0]]; P.fb.material.map = P.tex[st[1]]; P.flap.visible = true; P.flap.rotation.x = PI * E.in(st[2]); }
      P.clock.position.y += 0.012 * (bump(p, 0.1, 0.14) + bump(p, 0.24, 0.28) + 2 * bump(p, 0.36, 0.42));
      K.sparkAt(p, 0.37, [0.16, 0.42, 0.06]); K.ringAt(seg(p, 0.36, 0.72), 0.5); K.haloAt(bump(p, 0.36, 0.7) * 0.6, [0, 0.3, 0.1]);
    }, [0.46, 0.3, 0.06]);

    // 3 ─ Billboard: the slats snap back to the old poster, then flip one by one in a wave to reveal the new campaign.
    F('billboard', 'Billboard', 'marketing', 'billboard ad campaign outdoor poster launch announce brand awareness reveal', 'Flips', function (m) {
      var col = hex(m.body);
      var faceA = H.canvasTex(512, 256, function (x, w, h) { x.fillStyle = '#F7F4EF'; x.fillRect(0, 0, w, h); x.fillStyle = '#D9D2CB'; x.beginPath(); x.arc(118, 128, 78, 0, PI * 2); x.fill(); x.fillStyle = '#1E2230'; x.fillRect(236, 70, 220, 30); x.fillStyle = '#B8B1AA'; x.fillRect(236, 120, 180, 16); x.fillRect(236, 148, 150, 16); });
      var faceB = H.canvasTex(512, 256, function (x, w, h) { var g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, col); g.addColorStop(1, '#1E2230'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#FFFFFF'; x.beginPath(); for (var i = 0; i < 10; i++) { var a = i * PI / 5 - PI / 2, r = i % 2 ? 34 : 82; x[i ? 'lineTo' : 'moveTo'](118 + Math.cos(a) * r, 128 + Math.sin(a) * r); } x.closePath(); x.fill(); x.fillRect(236, 70, 230, 34); x.globalAlpha = 0.7; x.fillRect(236, 124, 190, 16); x.fillRect(236, 152, 150, 16); });
      var mA = new H.T.MeshBasicMaterial({ map: faceA, toneMapped: false }), mB = new H.T.MeshBasicMaterial({ map: faceB, toneMapped: false }); mA.name = 'posterOld'; mB.name = 'posterNew';
      var slats = [];
      for (var i = 0; i < 7; i++) {
        var g = new H.T.BoxGeometry(0.1, 0.36, 0.02), uv = g.attributes.uv;
        for (var v = 16; v < 24; v++) uv.setX(v, (i + uv.getX(v)) / 7);
        var sl = new H.T.Mesh(g, [m.dark, m.dark, m.dark, m.dark, mA, mB]); sl.name = 'slat' + i; sl.position.set(-0.306 + i * 0.102, 0, 0); slats.push(sl);
      }
      var frame = M(rbox(0.78, 0.42, 0.04, 0.02), m.dark, 'frame', [0, 0, -0.03]);
      var lamps = [-0.2, 0.2].map(function (x, i) { return grp('lamp' + i, [M(H.cyl(0.006, 0.006, 0.1, 8), m.dark, 'lampArm' + i, [0, 0.05, 0.03], [0.9, 0, 0]), M(H.cyl(0.03, 0.022, 0.04, 16), m.accent, 'lampHead' + i, [0, 0.09, 0.08], [0.9, 0, 0])], [x, 0.21, 0]); });
      var board = grp('board', [frame].concat(slats, lamps), [0, 0.5, 0]);
      var posts = [-0.22, 0.22].map(function (x, i) { return M(H.cyl(0.018, 0.024, 0.32, 16), m.satin, 'post' + i, [x, 0.16, -0.03]); });
      return { root: grp('billboard', [board].concat(posts)), slats: slats, board: board };
    }, function (p, P, K) {
      P.slats.forEach(function (s, i) { var t0 = 0.14 + i * 0.035; s.rotation.y = p < 0.1 ? PI * (1 - E.io(seg(p, 0, 0.08))) : PI * E.back(seg(p, t0, t0 + 0.09), 1.3); });
      P.board.rotation.z = 0.015 * wob(p, 0.44, 0.7, 3);
      K.sparkAt(p, 0.44, [0.3, 0.7, 0.05]); K.haloAt(bump(p, 0.42, 0.76) * 0.6, [0, 0.5, 0.1]); K.ringAt(seg(p, 0.44, 0.78), 0.55);
    }, [0.56, 0.42, 0.06]);

    // 4 ─ Hashtag: the trend arrow ducks away, the hash leans back, spins a full turn in the air and lands; the arrow pops up.
    F('hashtag', 'Hashtag', 'marketing', 'hashtag trend social tag topic viral trending campaign', 'Trends', function (m) {
      var bars = [M(rbox(0.065, 0.46, 0.07, 0.03), m.body, 'stemL', [-0.08, 0, 0], [0, 0, -0.2]), M(rbox(0.065, 0.46, 0.07, 0.03), m.body, 'stemR', [0.08, 0, 0], [0, 0, -0.2]), M(rbox(0.42, 0.065, 0.07, 0.03), m.body, 'barTop', [0, 0.08, 0]), M(rbox(0.42, 0.065, 0.07, 0.03), m.body, 'barBottom', [0, -0.08, 0])];
      var tag = grp('hash', bars, [0, 0.3, 0]);
      var arrow = H.label('\u2191', { pw: 0.1, ph: 0.1, size: 110, w: 128, h: 128, name: 'upArrow' }); arrow.position.z = 0.017;
      var badge = grp('trendBadge', [M(H.cyl(0.06, 0.06, 0.03, 32), m.green, 'trendDisc', null, [PI / 2, 0, 0]), arrow], [0.24, 0.52, 0.04]);
      return { root: grp('hashtag', [tag, badge]), tag: tag, badge: badge };
    }, function (p, P, K) {
      var lean = bump(p, 0.04, 0.16), air = E.io(seg(p, 0.14, 0.38));
      P.tag.rotation.x = -0.3 * lean; P.tag.rotation.y = PI * 2 * air; P.tag.position.y += 0.12 * H.arc(air);
      H.sq(P.tag, 1 - 0.12 * bump(p, 0.37, 0.46) - 0.06 * lean);
      show(P.badge, p < 0.12 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.4, 0.54), 2.2));
      K.ringAt(seg(p, 0.38, 0.72), 0.5); K.sparkAt(p, 0.4, [0.24, 0.54, 0.06]); K.shadowAt(0.12 * H.arc(air));
    }, [0.46, 0.3, 0.08]);

    // 5 ─ Reaction: the bubble squashes, the heart beats twice and little hearts float up and fade.
    F('reaction', 'Reaction', 'marketing', 'reaction like heart emoji engagement love comment social favourite', 'Hearts', function (m) {
      var bubble = M(rbox(0.42, 0.32, 0.1, 0.12), m.white, 'bubble');
      var tail = M(H.ext(H.path([-0.06, 0, 0.04, 0, -0.1, -0.09]), 0.06, 0.012), m.white, 'tail', [-0.1, -0.15, -0.005]);
      var hrt = M(extr(heart(1), 0.04, 0.014), m.body, 'heart', [0, -0.005, 0.05]);
      var minis = [0, 1, 2].map(function (i) { return M(extr(heart(0.35), 0.015, 0.006), m.body, 'miniHeart' + i, [-0.1 + i * 0.1, 0.18, 0.06]); });
      var g = grp('reaction', [bubble, tail, hrt].concat(minis), [0, 0.32, 0]);
      return { root: grp('reactionRoot', [g]), g: g, hrt: hrt, minis: minis };
    }, function (p, P, K) {
      H.sq(P.g, 1 - 0.08 * bump(p, 0.04, 0.16));
      P.hrt.scale.setScalar(1 + 0.28 * bump(p, 0.26, 0.34) + 0.36 * bump(p, 0.38, 0.48));
      P.minis.forEach(function (h, i) { var k = seg(p, 0.42 + i * 0.05, 0.8 + i * 0.05); h.visible = k > 0 && k < 1; h.position.y += 0.24 * E.out(k); h.position.x += 0.03 * Math.sin(k * 9 + i); h.scale.setScalar(Math.max(0.01, Math.sin(k * PI))); });
      K.ringAt(seg(p, 0.38, 0.74), 0.48, true, [0, 0.32, 0.08]); K.haloAt(bump(p, 0.36, 0.7) * 0.6, [0, 0.32, 0.08]); K.sparkAt(p, 0.4, [0.12, 0.42, 0.08]);
    }, [0.46, 0.34, 0.08]);

    // 6 ─ Share: the source node pulses, sends a spark down both arms, the two shares pop and spawn two more beyond them.
    F('share', 'Share', 'marketing', 'share forward send repost viral spread distribute referral word of mouth', 'Shares', function (m) {
      var node = function (n, pos, r, mat) { return M(H.sph(r, 32, 22), mat, n, pos); };
      var src = node('source', [-0.2, 0, 0], 0.07, m.body), a = node('shareA', [0.12, 0.16, 0], 0.06, m.body), b = node('shareB', [0.12, -0.16, 0], 0.06, m.body);
      var c = node('spreadA', [0.32, 0.26, 0], 0.035, m.accent), d = node('spreadB', [0.32, -0.26, 0], 0.035, m.accent);
      var arms = [M(H.tube([[-0.2, 0, 0], [0.12, 0.16, 0]], 0.014, 8), m.dark, 'armA'), M(H.tube([[-0.2, 0, 0], [0.12, -0.16, 0]], 0.014, 8), m.dark, 'armB'), M(H.tube([[0.12, 0.16, 0], [0.32, 0.26, 0]], 0.008, 8), m.dark, 'armC'), M(H.tube([[0.12, -0.16, 0], [0.32, -0.26, 0]], 0.008, 8), m.dark, 'armD')];
      var beadM = H.lamp(0xFFFFFF, 1.6, 'spark'), beads = [0, 1].map(function (i) { return M(H.sph(0.02, 12, 8), beadM, 'bead' + i); });
      var g = grp('share', [src, a, b, c, d].concat(arms, beads), [0, 0.32, 0]);
      return { root: grp('shareRoot', [g]), src: src, a: a, b: b, c: c, d: d, arms: arms, beads: beads };
    }, function (p, P, K) {
      P.src.scale.setScalar(1 + 0.25 * bump(p, 0.06, 0.2));
      var k = seg(p, 0.2, 0.36); P.beads[0].position.set(-0.2 + 0.32 * k, 0.16 * k, 0.02); P.beads[1].position.set(-0.2 + 0.32 * k, -0.16 * k, 0.02); P.beads.forEach(function (b) { b.visible = p > 0.2 && p < 0.37; });
      P.a.scale.setScalar(1 + 0.35 * bump(p, 0.36, 0.5)); P.b.scale.setScalar(1 + 0.35 * bump(p, 0.36, 0.5));
      var sp = p < 0.12 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.42, 0.56), 2); [P.c, P.d, P.arms[2], P.arms[3]].forEach(function (o) { show(o, sp); });
      K.sparkAt(p, 0.37, [0.12, 0.32, 0.04]); K.ringAt(seg(p, 0.36, 0.72), 0.5, true, [0, 0.32, 0.04]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0.1, 0.32, 0]);
    }, [0.46, 0.32, 0.06]);

    // 7 ─ Ribbon cutting: the scissors open wide, snip, the ribbon halves drop away in confetti, then swing back for the next take.
    F('ribboncut', 'Ribbon cutting', 'marketing', 'ribbon cutting launch opening grand open inaugurate unveil celebrate', 'Opens', function (m) {
      var post = function (n, x) { return grp(n, [M(H.cyl(0.016, 0.016, 0.42, 16), m.accent, n + 'Pole', [0, 0.21, 0]), M(H.cyl(0.06, 0.07, 0.03, 24), m.dark, n + 'Base', [0, 0.015, 0]), M(H.sph(0.026, 16, 12), m.accent, n + 'Knob', [0, 0.43, 0])], [x, 0, 0]); };
      var halfR = function (n, sx) { var g = grp(n, [M(H.tube([[0, 0, 0], [sx * 0.1, -0.04, 0.01], [sx * 0.2, -0.06, 0.01], [sx * 0.31, -0.06, 0]], 0.018, 32), m.body, n + 'Ribbon')], [-sx * 0.32, 0.4, 0]); return g; };
      var L = halfR('ribbonL', 1), R = halfR('ribbonR', -1);
      var bow = grp('bow', [M(H.tor(0.045, 0.014, null, 10, 32), m.body, 'loopL', [-0.04, 0, 0], [0, 0.4, 0]), M(H.tor(0.045, 0.014, null, 10, 32), m.body, 'loopR', [0.04, 0, 0], [0, -0.4, 0]), M(H.sph(0.024, 16, 12), m.body, 'knot')], [0, 0.34, 0.01]);
      var blade = function (n, s) { return grp(n, [M(H.ext(H.path([0, 0, 0.17, 0.012, 0.17, 0.024, 0, 0.03]), 0.006, 0.003), m.satin, n + 'Blade', [0.0, -0.015, 0]), M(H.tor(0.03, 0.009, null, 8, 24), m.dark, n + 'Grip', [-0.06, s * 0.025, 0])]); };
      var b1 = blade('bladeA', 1), b2 = blade('bladeB', -1);
      var scissors = grp('scissors', [b1, b2, M(H.cyl(0.01, 0.01, 0.02, 12), m.accent, 'pivotPin', null, [PI / 2, 0, 0])], [0.02, 0.52, 0.06]); scissors.rotation.z = -PI / 2 - 0.2;
      return { root: grp('ribboncut', [post('postL', -0.32), post('postR', 0.32), L, R, bow, scissors]), L: L, R: R, bow: bow, b1: b1, b2: b2, scissors: scissors };
    }, function (p, P, K) {
      var openA = E.out(seg(p, 0.08, 0.24)) * (1 - E.in(seg(p, 0.26, 0.32))); P.b1.rotation.z = 0.35 * openA + 0.06; P.b2.rotation.z = -0.35 * openA - 0.06;
      P.scissors.position.y -= 0.1 * E.io(seg(p, 0.1, 0.3)) * (1 - seg(p, 0.5, 0.8));
      var drop = E.bounce ? H.bounce(seg(p, 0.32, 0.6)) : seg(p, 0.32, 0.6), back = E.io(seg(p, 0.84, 0.97)), d = drop * (1 - back);
      P.L.rotation.z = -1.25 * d; P.R.rotation.z = 1.25 * d;
      P.bow.position.y -= 0.32 * E.in(seg(p, 0.32, 0.48)) * (1 - back); P.bow.rotation.z = 1.4 * seg(p, 0.32, 0.5) * (1 - back); P.bow.visible = !(p > 0.5 && p < 0.84);
      K.confettiAt(p, 0.33); K.sparkAt(p, 0.32, [0, 0.4, 0.04]); K.ringAt(seg(p, 0.33, 0.7), 0.55);
    }, [0.5, 0.3, 0.08]);

    // 8 ─ Champagne: the bottle shakes harder and harder, the cork pops skyward in a burst of foam and confetti.
    F('champagne', 'Champagne', 'marketing', 'champagne celebrate launch party cheers milestone success toast', 'Pops', function (m) {
      var glassM = H.gloss(0x1E3A2C, { roughness: 0.12 }, 'bottleGlass');
      var bottle = M(H.lathe([0, 0, 0.1, 0, 0.11, 0.02, 0.11, 0.3, 0.09, 0.38, 0.045, 0.46, 0.04, 0.56, 0.044, 0.58, 0, 0.58], 64), glassM, 'bottle');
      var foil = M(H.lathe([0.047, 0.46, 0.043, 0.5, 0.042, 0.585, 0, 0.59], 48), m.goldm, 'foil');
      var label = M(new H.T.CylinderGeometry(0.112, 0.112, 0.12, 48, 1, true, -1.1, 2.2), m.white, 'label', [0, 0.18, 0]);
      var band = M(new H.T.CylinderGeometry(0.1125, 0.1125, 0.02, 48, 1, true, -1.1, 2.2), m.body, 'labelBand', [0, 0.18, 0]);
      var cork = M(H.cyl(0.032, 0.036, 0.06, 24), H.gloss(0xC9A27A, { roughness: 0.7, clearcoat: 0 }, 'cork'), 'cork', [0, 0.615, 0]);
      var b = grp('bottleG', [bottle, foil, label, band]);
      return { root: grp('champagne', [b, cork]), b: b, cork: cork };
    }, function (p, P, K) {
      var shake = seg(p, 0.04, 0.3); P.b.rotation.z = Math.sin(p * 90) * 0.06 * shake + 0.12 * bump(p, 0.31, 0.5); P.b.rotation.x = Math.cos(p * 80) * 0.04 * shake;
      H.sq(P.b, 1 - 0.06 * bump(p, 0.3, 0.38));
      var fly = seg(p, 0.31, 0.6), back = E.out(seg(p, 0.86, 0.98));
      if (p >= 0.31 && p < 0.86) { P.cork.position.y += 0.9 * E.out(fly); P.cork.position.x += 0.12 * fly; P.cork.rotation.z = fly * 9; P.cork.visible = fly < 0.6; }
      else if (p >= 0.86) { P.cork.position.y += 0.4 * (1 - back); }
      K.puffAt(p, 0.31); K.confettiAt(p, 0.32); K.sparkAt(p, 0.31, [0, 0.62, 0]); K.ringAt(seg(p, 0.31, 0.66), 0.5); K.haloAt(bump(p, 0.3, 0.6) * 0.6, [0, 0.6, 0]);
    }, [0.5, 0.32, 0.06]);

    // Sticker: a die-cut vinyl starburst with a white border on a dark lacquered panel, one corner lifted. It peels up in
    // a curl, slaps back down flat (a squash, a ring, sparks) and the corner lifts again.
    F('sticker', 'Sticker', 'marketing', 'sticker label badge promo peel new deal stamp decal limited offer', 'Peels on', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, S = 0.5, cB = '#' + m.body.color.getHexString();
      var star = function (x, c, R1, R2, n) { x.beginPath(); for (var i = 0; i < n * 2; i++) { var a = -PI / 2 + i * PI / n, r = i % 2 ? R2 : R1; x.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } x.closePath(); };
      var front = X.canvasTex(512, 512, function (x, w) {
        var c = w / 2; x.clearRect(0, 0, w, w);
        x.fillStyle = '#FFFFFF'; star(x, c, 250, 214, 14); x.fill();
        x.fillStyle = cB; star(x, c, 228, 194, 14); x.fill();
        x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 6; x.beginPath(); x.arc(c, c, 160, 0, PI * 2); x.stroke();
        x.fillStyle = '#FFFFFF'; x.font = '900 120px ' + X.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('NEW', c, c + 6);
      });
      var backT = X.canvasTex(512, 512, function (x, w) { var c = w / 2; x.clearRect(0, 0, w, w); x.fillStyle = '#ECE7DF'; star(x, c, 250, 214, 14); x.fill(); });
      var geo = new T.PlaneGeometry(S, S, 30, 30), base = geo.attributes.position.array.slice();
      var fm = new T.MeshPhysicalMaterial({ map: front, alphaTest: 0.5, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, side: T.FrontSide }); fm.name = 'vinyl';
      var bm = new T.MeshStandardMaterial({ map: backT, alphaTest: 0.5, roughness: 0.7, side: T.BackSide }); bm.name = 'backingPaper';
      // One geometry for both sides: the curl is computed once and the backing shows wherever the vinyl turns over.
      var board = grp('board', [M(rbox(0.66, 0.66, 0.04, 0.06), m.dark, 'panel'), M(geo, fm, 'stickerFace', [0, 0, 0.0215]), M(geo, bm, 'stickerBack', [0, 0, 0.0215])], [0, 0.36, 0]); board.rotation.x = -0.1;
      return { root: grp('sticker', [board, M(rbox(0.3, 0.02, 0.16, 0.01), m.dark, 'foot', [0, 0.01, -0.02])]), board: board, geo: geo, base: base };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump;
      // The curl: every point past a fold line (perpendicular to the bottom-right diagonal) wraps round a cylinder of
      // radius rc and, past half a turn, lies folded back. uf is where the fold sits along the diagonal (pure in p).
      var rest = 0.27, peel = E.io(seg(p, 0.12, 0.34)), slap = E.in(seg(p, 0.34, 0.42)), lift = E.io(seg(p, 0.82, 1));
      var uf = p < 0.34 ? rest - (rest + 0.08) * peel : p < 0.42 ? -0.08 + 0.48 * slap : 0.4 - (0.4 - rest) * lift;
      var rc = 0.045 + 0.03 * (p < 0.34 ? peel : p < 0.42 ? 1 - slap : 0), d = [0.70710678, -0.70710678], pos = P.geo.attributes.position, b = P.base;
      for (var i = 0; i < pos.count; i++) {
        var x = b[i * 3], y = b[i * 3 + 1], u = x * d[0] + y * d[1], dl = u - uf, nu = u, z = 0;
        if (dl > 0) { var a = dl / rc; if (a <= Math.PI) { nu = uf + rc * Math.sin(a); z = rc * (1 - Math.cos(a)); } else { nu = uf - (dl - Math.PI * rc); z = 2 * rc; } }
        pos.array[i * 3] = x + d[0] * (nu - u); pos.array[i * 3 + 1] = y + d[1] * (nu - u); pos.array[i * 3 + 2] = z;
      }
      pos.needsUpdate = true; P.geo.computeVertexNormals(); P.geo.computeBoundingBox();
      var hit = bump(p, 0.41, 0.5); P.board.scale.set(1 + 0.03 * hit, 1 - 0.03 * hit, 1);
      K.ringAt(seg(p, 0.42, 0.8), 0.5, true, [0, 0.36, 0.06]); K.sparkAt(p, 0.42, [0.1, 0.3, 0.08]); K.haloAt(bump(p, 0.4, 0.8) * 0.5, [0, 0.36, 0.04]);
    }, [0.42, 0.34, 0.06]);

    // 10 ─ Coupon: the stub bends at the perforation, tears off with a flick and sparkles, then snaps back into place.
    F('coupon', 'Coupon', 'marketing', 'coupon discount voucher promo code deal offer sale percent off', 'Tears off', function (m) {
      var main = M(rbox(0.44, 0.28, 0.02, 0.03), m.body, 'couponMain', [-0.08, 0, 0]);
      var off = H.label('\u221220%', { pw: 0.3, ph: 0.13, size: 92, w: 320, h: 140, name: 'discount' }); off.position.set(-0.08, 0.01, 0.012);
      var dots = []; for (var i = 0; i < 7; i++) dots.push(M(H.sph(0.007, 8, 6), m.white, 'perf' + i, [0.145, -0.12 + i * 0.04, 0.011]));
      var stub = grp('stubHinge', [M(rbox(0.16, 0.28, 0.02, 0.03), m.accent, 'stub', [0.085, 0, 0]), M(rbox(0.08, 0.016, 0.004, 0.006), m.dark, 'code0', [0.085, 0.04, 0.012]), M(rbox(0.06, 0.016, 0.004, 0.006), m.dark, 'code1', [0.085, 0.0, 0.012])], [0.155, 0, 0]);
      var c = grp('coupon', [main, off, stub].concat(dots), [0, 0.3, 0]); c.rotation.x = -0.12;
      return { root: grp('couponRoot', [c]), c: c, stub: stub };
    }, function (p, P, K) {
      var bend = E.out(seg(p, 0.06, 0.22)), tear = seg(p, 0.34, 0.6), back = E.back(seg(p, 0.84, 0.97), 1.4);
      if (p < 0.34) { P.stub.rotation.y = -0.7 * bend * (1 + 0.05 * Math.sin(p * 80)); }
      else if (p < 0.84) { P.stub.rotation.y = -0.7 - 2 * tear; P.stub.position.x += 0.35 * E.out(tear); P.stub.position.y -= 0.25 * tear * tear; P.stub.rotation.z = -1.5 * tear; P.stub.visible = tear < 0.85; }
      else { P.stub.rotation.y = -0.9 * (1 - back); }
      P.c.scale.setScalar(1 + 0.06 * bump(p, 0.34, 0.5));
      K.sparkAt(p, 0.34, [0.16, 0.3, 0.05]); K.ringAt(seg(p, 0.34, 0.7), 0.45, true, [0, 0.3, 0.05]); K.haloAt(bump(p, 0.34, 0.66) * 0.5, [-0.08, 0.3, 0.05]);
    }, [0.44, 0.3, 0.08]);

    // 11 ─ Play button: the tile tips back, the triangle is pushed in, then it flips forward in a full turn with a ripple.
    F('playbutton', 'Play button', 'marketing', 'play button video watch start trailer reel stream premiere', 'Plays', function (m) {
      var tile = M(rbox(0.5, 0.36, 0.08, 0.11), m.body, 'tile');
      var tri = M(extr(H.path([-0.05, 0.075, 0.08, 0, -0.05, -0.075]), 0.03, 0.012), m.white, 'triangle', [0.01, 0, 0.03]);
      var triG = grp('triG', [tri]);
      var g = grp('play', [tile, triG], [0, 0.3, 0]);
      return { root: grp('playbutton', [g]), g: g, triG: triG };
    }, function (p, P, K) {
      var tip = bump(p, 0.02, 0.18), push = bump(p, 0.18, 0.32);
      P.g.rotation.x = -0.3 * tip; P.triG.position.z -= 0.03 * push; P.triG.scale.setScalar(1 - 0.12 * push + 0.2 * bump(p, 0.32, 0.5));
      P.triG.rotation.y = PI * 2 * E.io(seg(p, 0.32, 0.62));
      K.ringAt(seg(p, 0.32, 0.7), 0.5, true, [0, 0.3, 0.07]); K.haloAt(bump(p, 0.3, 0.66) * 0.7, [0, 0.3, 0.08]); K.sparkAt(p, 0.33, [0.1, 0.36, 0.08]);
    }, [0.44, 0.3, 0.06]);

    // 12 ─ Photo frame: the picture fades to white, then develops back like an instant photo and a glint crosses the glass.
    F('frame', 'Photo frame', 'marketing', 'photo frame picture image thumbnail gallery visual creative post', 'Develops', function (m, K, fin) {
      var outer = new H.T.Shape(); outer.moveTo(-0.24, -0.3); outer.lineTo(0.24, -0.3); outer.lineTo(0.24, 0.3); outer.lineTo(-0.24, 0.3); outer.closePath();
      var inner = new H.T.Path(); inner.moveTo(-0.2, -0.26); inner.lineTo(-0.2, 0.26); inner.lineTo(0.2, 0.26); inner.lineTo(0.2, -0.26); inner.closePath(); outer.holes.push(inner);
      var fr = M(extr(outer, 0.03, 0.01), m.accent, 'frameMoulding', [0, 0, -0.015]);
      var mat = M(H.plane(0.4, 0.52), m.white, 'passepartout', [0, 0, 0.004]);
      var col = '#' + new H.T.Color(fin.glow).getHexString();
      var photo = H.painted(256, 320, 0.32, 0.4, function (x, w, h) { var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, col); g.addColorStop(1, '#FBE9D8'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#FFF4D6'; x.beginPath(); x.arc(178, 92, 34, 0, PI * 2); x.fill(); x.fillStyle = '#2B3A55'; x.beginPath(); x.moveTo(0, 250); x.lineTo(80, 150); x.lineTo(150, 230); x.lineTo(200, 180); x.lineTo(256, 240); x.lineTo(256, 320); x.lineTo(0, 320); x.closePath(); x.fill(); }, 'photo');
      photo.material.transparent = true; photo.position.z = 0.006;
      var stand = M(rbox(0.06, 0.4, 0.02, 0.02), m.dark, 'kickstand', [0, -0.08, -0.12], [0.45, 0, 0]);
      var f = grp('frame', [fr, mat, photo, stand], [0, 0.32, 0]); f.rotation.x = -0.08;
      return { root: grp('frameRoot', [f]), f: f, photo: photo };
    }, function (p, P, K) {
      P.photo.material.opacity = p < 0.12 ? 1 - seg(p, 0.02, 0.1) : E.io(seg(p, 0.14, 0.42));
      P.f.rotation.z = 0.04 * wob(p, 0.42, 0.72, 3);
      K.sparkAt(p, 0.43, [0.18, 0.6, 0.05]); K.haloAt(bump(p, 0.4, 0.74) * 0.5, [0, 0.32, 0.08]); K.ringAt(seg(p, 0.42, 0.76), 0.5);
    }, [0.46, 0.32, 0.06]);

    // 13 ─ Magazine: the cover swings open with a flutter of pages to show the feature spread, then closes.
    F('magazine', 'Magazine', 'marketing', 'magazine press feature article editorial media coverage publication', 'Flips open', function (m) {
      var col = hex(m.body);
      var cover = H.painted(256, 340, 0.34, 0.46, function (x, w, h) { x.fillStyle = col; x.fillRect(0, 0, w, h); x.fillStyle = '#FFFFFF'; x.font = '800 54px ' + H.FONT; x.fillText('MAG', 18, 62); x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(18, 96, 220, 150); x.fillStyle = '#1E2230'; x.fillRect(18, 262, 170, 18); x.fillRect(18, 290, 120, 12); }, 'coverArt');
      var spread = H.painted(256, 340, 0.34, 0.46, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = col; x.fillRect(16, 18, 224, 120); x.fillStyle = '#1E2230'; x.fillRect(16, 154, 200, 16); x.fillStyle = '#C9C3CF'; for (var i = 0; i < 7; i++) x.fillRect(16, 184 + i * 20, 224 - (i % 3) * 30, 9); }, 'spreadArt');
      var back = M(rbox(0.36, 0.48, 0.016, 0.01), m.white, 'backCover', [0.18, 0, -0.012]); spread.position.set(0.18, 0, -0.003);
      var coverBoard = M(rbox(0.36, 0.48, 0.006, 0.01), m.white, 'coverBoard', [0.18, 0, 0]); cover.position.set(0.18, 0, 0.0035);
      var inside = M(H.plane(0.34, 0.46), m.white, 'coverInside', [0.18, 0, -0.0035], [0, PI, 0]);
      var hinge = grp('coverHinge', [coverBoard, cover, inside], [0, 0, 0.004]);
      var pages = [0, 1].map(function (i) { return grp('pageHinge' + i, [M(H.plane(0.34, 0.46), m.white, 'page' + i, [0.17, 0, 0])], [0, 0, -0.001 - i * 0.001]); });
      pages.forEach(function (pg) { pg.children[0].material = m.white; });
      var mag = grp('mag', [back, spread, hinge].concat(pages), [-0.18, 0.3, 0]); mag.rotation.x = -0.1;
      return { root: grp('magazine', [mag]), hinge: hinge, pages: pages };
    }, function (p, P, K) {
      var open = E.back(seg(p, 0.14, 0.4), 1.2) * (1 - E.io(seg(p, 0.84, 0.97)));
      P.hinge.rotation.y = -2.6 * open;
      P.pages.forEach(function (pg, i) { pg.rotation.y = -2.5 * open * bump(p, 0.18 + i * 0.05, 0.5 + i * 0.05) + (-2.55 * open) * seg(p, 0.5, 0.52) * 0; pg.visible = bump(p, 0.18 + i * 0.05, 0.5 + i * 0.05) > 0.02; });
      K.ringAt(seg(p, 0.4, 0.74), 0.5); K.sparkAt(p, 0.42, [0.0, 0.56, 0.1]); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.3, 0.1]);
    }, [0.5, 0.3, 0.06]);

    // 14 ─ Newspaper: the front page shrinks into the distance, then spins in like a film headline and slams to a stop.
    F('newspaper', 'Newspaper', 'comms', 'newspaper press release news headline announcement media pr coverage', 'Spins in', function (m) {
      var col = hex(m.body);
      var page = H.painted(256, 330, 0.5, 0.64, function (x, w, h) { x.fillStyle = '#F7F4EF'; x.fillRect(0, 0, w, h); x.fillStyle = '#1E2230'; x.font = '800 46px Georgia, serif'; x.textAlign = 'center'; x.fillText('NEWS', w / 2, 52); x.fillRect(14, 64, w - 28, 3); x.fillStyle = col; x.fillRect(14, 78, w - 28, 34); x.fillStyle = '#D9D2CB'; x.fillRect(14, 124, 110, 90); x.fillStyle = '#B8B1AA'; for (var c = 0; c < 2; c++) for (var i = 0; i < 9; i++) x.fillRect(132 + c * 0, 124 + i * 11, 110, 5); for (var j = 0; j < 9; j++) { x.fillRect(14, 226 + j * 11, 110, 5); x.fillRect(132, 226 + j * 11, 110, 5); } }, 'frontPage');
      var sheet = M(rbox(0.52, 0.66, 0.012, 0.004), m.white, 'sheet', [0, 0, -0.007]);
      var fold = M(rbox(0.52, 0.004, 0.014, 0.001), H.gloss(0xD9D2CB, { roughness: 0.5 }, 'foldLine'), 'fold', [0, -0.05, 0]);
      var paper = grp('paper', [sheet, page, fold], [0, 0.38, 0]);
      return { root: grp('newspaper', [paper]), paper: paper };
    }, function (p, P, K) {
      var k = p < 0.12 ? 1 - E.in(seg(p, 0, 0.1)) : E.out(seg(p, 0.12, 0.38));
      P.paper.scale.setScalar(Math.max(0.05, 0.05 + 0.95 * k)); P.paper.rotation.z = (p < 0.12 ? -seg(p, 0, 0.1) : 1 - E.out(seg(p, 0.12, 0.38))) * PI * 4 + 0.05 * wob(p, 0.38, 0.6, 3);
      K.ringAt(seg(p, 0.38, 0.72), 0.6, true, [0, 0.38, 0.04]); K.sparkAt(p, 0.39, [0.24, 0.66, 0.04]); K.haloAt(bump(p, 0.36, 0.66) * 0.5, [0, 0.38, 0.05]);
    }, [0.5, 0.38, 0.04]);

    // Product pedestal: a lacquered plinth with a gold trim and a turntable under a glass dome, a phone on show. The dome
    // rattles and lifts away, the product rises and turns once in a halo, then the dome comes back down.
    F('pedestal', 'Product pedestal', 'marketing', 'pedestal product reveal showcase turntable launch display podium unveil', 'Reveals', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var plinth = M(X.lathe([0.0001, 0, 0.26, 0, 0.272, 0.016, 0.262, 0.036, 0.2, 0.06, 0.19, 0.29, 0.22, 0.31, 0.232, 0.33, 0.0001, 0.33], 64), m.white, 'plinth');
      var band = M(X.cyl(0.197, 0.197, 0.05, 64), m.body, 'band', [0, 0.17, 0]);
      var trim = M(X.tor(0.229, 0.007, null, 8, 72), m.goldm, 'trim', [0, 0.33, 0], [PI / 2, 0, 0]);
      var cB = '#' + m.body.color.getHexString();
      var scrT = X.canvasTex(160, 320, function (x, w, h) { var g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, cB); g.addColorStop(1, '#1E2230'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.arc(w / 2, 110, 34, 0, PI * 2); x.fill(); x.fillStyle = 'rgba(255,255,255,0.75)'; x.fillRect(36, 170, 88, 12); x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(48, 194, 64, 9); x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(40, 250, 80, 26); });
      var scrM = new T.MeshBasicMaterial({ map: scrT, toneMapped: false }); scrM.name = 'phoneScreen';
      var phone = grp('product', [M(rbox(0.16, 0.32, 0.022, 0.03), m.dark, 'phoneBody'), M(X.plane(0.142, 0.296), scrM, 'phoneScreen', [0, 0, 0.0115])], [0, 0.19, 0]); phone.rotation.x = -0.08;
      var stand = M(rbox(0.05, 0.12, 0.02, 0.01), m.satin, 'phoneStand', [0, 0.07, -0.04], [0.3, 0, 0]);
      var turntable = grp('turntable', [M(X.cyl(0.16, 0.17, 0.024, 56), m.dark, 'turntableDisc', [0, 0.012, 0]), M(X.tor(0.165, 0.006, null, 8, 64), m.goldm, 'turntableRim', [0, 0.024, 0], [PI / 2, 0, 0]), phone, stand], [0, 0.33, 0]);
      var glassDome = M(X.lathe([0.205, 0, 0.205, 0.31, 0.195, 0.37, 0.165, 0.43, 0.105, 0.475, 0.0001, 0.49], 64), m.glass, 'glassDome'); glassDome.renderOrder = 3;
      var dome = grp('dome', [glassDome, M(X.tor(0.206, 0.011, null, 10, 72), m.goldm, 'domeRing', [0, 0.006, 0], [PI / 2, 0, 0]), M(X.sph(0.022, 16, 12), m.goldm, 'domeKnob', [0, 0.5, 0])], [0, 0.335, 0]);
      return { root: grp('pedestal', [plinth, band, trim, turntable, dome]), dome: dome, turntable: turntable, phone: phone };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob, PI = X.PI;
      // 0–0.14 the dome rattles; 0.14–0.36 it lifts away; 0.36 the reveal (halo, ring, sparks), the product rises and
      // turns once; 0.8–0.96 the dome comes back down; a small squash as it lands.
      P.dome.rotation.z += wob(p, 0, 0.14, 4) * 0.03;
      var up = E.out(seg(p, 0.14, 0.36)) * (1 - E.in(seg(p, 0.8, 0.96)));
      P.dome.position.y += 0.42 * up; P.dome.position.x += 0.06 * up;
      var rise = E.back(seg(p, 0.3, 0.46), 1.5) * (1 - E.io(seg(p, 0.76, 0.92)));
      P.phone.position.y += 0.05 * rise; P.turntable.rotation.y += E.io(seg(p, 0.36, 0.86)) * PI * 2;
      P.root.scale.y *= 1 - 0.03 * bump(p, 0.95, 1);
      K.haloAt(bump(p, 0.32, 0.86) * 0.8, [0, 0.55, 0.05]); K.ringAt(seg(p, 0.38, 0.8), 0.5, true, [0, 0.55, 0.06]); K.sparkAt(p, 0.38, [0, 0.62, 0.08]);
    }, [0.46, 0.4, 0.06]);

    // Shooting star: a big lacquered gold star with a three-ribbon comet tail and twinkles. It pulls back along its tail,
    // streaks in, lands with a squash (a ring, sparks, a halo), spins once and the tail settles.
    F('shootingstar', 'Shooting star', 'marketing', 'shooting star wish highlight magic launch wow special feature comet', 'Streaks', function (m, K, fin) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp;
      var sh = new T.Shape(); for (var i = 0; i < 10; i++) { var a = PI / 2 + i * PI / 5, r = i % 2 ? 0.088 : 0.2; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } sh.closePath();
      var sg = new T.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.018, bevelSegments: 4 }); sg.translate(0, 0, -0.03);
      var star = M(sg, m.goldm, 'star');
      // Tail: three tapered ribbons (cones, wide at the star and fading to the tip), finish colour, white and gold.
      var fade = X.canvasTex(8, 256, function (x, w, h) { var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
      var tailMat = function (c, op, name) { var mt = new T.MeshBasicMaterial({ color: c, alphaMap: fade, transparent: true, opacity: op, depthWrite: false, toneMapped: false }); mt.name = name; return mt; };
      var bodyHex = m.body.color.getHex(), tails = [[0, 0, 0.13, 0.62, bodyHex, 0.85, 'tailMain'], [0.05, 0.06, 0.07, 0.5, 0xFFFFFF, 0.8, 'tailLight'], [-0.05, -0.06, 0.06, 0.44, 0xF0BA44, 0.8, 'tailGold']];
      var tail = grp('tail', tails.map(function (q) { return M(X.cone(q[2], q[3], 32), tailMat(q[4], q[5], q[6]), q[6], [q[0], q[3] / 2 + 0.04, q[1] - 0.02]); }));
      tail.rotation.z = -0.8;   // up and to the right of the star
      var twinkles = [[0.3, 0.62, 0.05, 0.05], [0.42, 0.42, 0.02, 0.035], [0.16, 0.74, -0.02, 0.03]].map(function (q) { var s4 = new T.Shape(), R = q[3], r = R * 0.16; s4.moveTo(0, R); s4.quadraticCurveTo(r, r, R, 0); s4.quadraticCurveTo(r, -r, 0, -R); s4.quadraticCurveTo(-r, -r, -R, 0); s4.quadraticCurveTo(-r, r, 0, R); return grp('twinkle', [M(new T.ExtrudeGeometry(s4, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 2 }), m.white, 'twinkle')], [q[0], q[1], q[2]]); });
      var flyer = grp('flyer', [tail, star], [-0.04, 0.34, 0]);
      return { root: grp('shootingStar', [flyer].concat(twinkles)), flyer: flyer, star: star, tail: tail, twinkles: twinkles };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, PI = X.PI;
      // 0–0.12 pulls back along the tail; 0.12–0.36 streaks in (the tail stretches); 0.36 lands; 0.4–0.8 one spin.
      var back = E.out(seg(p, 0, 0.12)) * (1 - E.in(seg(p, 0.12, 0.36))), land = bump(p, 0.35, 0.46);
      P.flyer.position.x += 0.12 * back; P.flyer.position.y += 0.12 * back;
      P.tail.scale.set(1, 1 + 0.7 * bump(p, 0.1, 0.42), 1);
      P.star.scale.set(1 + 0.12 * land, 1 - 0.14 * land, 1); P.star.rotation.z += -PI * 2 * E.io(seg(p, 0.4, 0.8));
      P.twinkles.forEach(function (t, i) { var k = bump(p, 0.36 + i * 0.07, 0.62 + i * 0.07); t.scale.setScalar(Math.max(0.3, 1 - 0.7 * bump(p, 0.05, 0.3) + 0.6 * k)); t.rotation.z += p * 3; });
      K.ringAt(seg(p, 0.36, 0.74), 0.5, true, [-0.04, 0.34, 0.06]); K.sparkAt(p, 0.36, [-0.04, 0.36, 0.08]); K.haloAt(0.2 + bump(p, 0.32, 0.8) * 0.6, [-0.04, 0.34, 0]);
    }, [0.46, 0.42, 0.06]);

    // 17 ─ Boombox: the reels start, the bass thumps on the beat, the speakers push out sound rings and the box hops.
    F('boombox', 'Boombox', 'marketing', 'boombox music speaker audio sound beat party playlist radio', 'Plays a beat', function (m) {
      var body = M(rbox(0.72, 0.36, 0.18, 0.06), m.body, 'body');
      var cone = function (n, x) { return grp(n, [M(H.cyl(0.115, 0.115, 0.02, 40), m.dark, n + 'Surround', null, [PI / 2, 0, 0]), M(H.lathe([0, 0.03, 0.03, 0.025, 0.09, 0.0, 0.1, -0.004, 0, -0.004], 40), m.satin, n + 'Cone', [0, 0, 0.004], [PI / 2, 0, 0]), M(H.sph(0.025, 16, 10), m.accent, n + 'Cap', [0, 0, 0.03])], [x, -0.01, 0.092]); };
      var L = cone('speakerL', -0.22), R = cone('speakerR', 0.22);
      var deck = M(rbox(0.18, 0.12, 0.02, 0.02), m.dark, 'tapeWindow', [0, 0.02, 0.092]);
      var reels = [-0.04, 0.04].map(function (x, i) { return grp('reel' + i, [M(H.cyl(0.026, 0.026, 0.008, 6), m.white, 'reelHub' + i, null, [PI / 2, 0, 0])], [x, 0.02, 0.104]); });
      var buttons = [0, 1, 2, 3].map(function (i) { return M(rbox(0.04, 0.02, 0.04, 0.008), i === 0 ? m.red : m.white, 'key' + i, [-0.09 + i * 0.06, 0.19, 0.03]); });
      var handle = M(H.tube([[-0.26, 0.18, 0], [-0.24, 0.3, 0], [0.24, 0.3, 0], [0.26, 0.18, 0]], 0.018, 32), m.accent, 'handle');
      var box = grp('box', [body, L, R, deck, handle].concat(reels, buttons), [0, 0.2, 0]);
      return { root: grp('boombox', [box]), box: box, L: L, R: R, reels: reels };
    }, function (p, P, K) {
      var beat = Math.max(bump(p, 0.18, 0.24), bump(p, 0.28, 0.34), 1.4 * bump(p, 0.38, 0.46), bump(p, 0.52, 0.58), 0.8 * bump(p, 0.62, 0.68));
      [P.L, P.R].forEach(function (s) { s.scale.set(1 + 0.08 * beat, 1 + 0.08 * beat, 1 + 0.6 * beat); });
      P.box.position.y += 0.03 * beat; H.sq(P.box, 1 - 0.03 * beat);
      P.reels.forEach(function (r) { r.rotation.z = -p * 18; });
      K.ringAt(seg(p, 0.38, 0.74), 0.6, true, [0, 0.2, 0.12]); K.haloAt(beat * 0.4, [0, 0.2, 0.1]); K.sparkAt(p, 0.4, [0.22, 0.3, 0.12]);
    }, [0.5, 0.22, 0.08]);

    // 18 ─ Turntable: the tonearm swings over, the needle drops with a spark, the record spins up and the arm parks again.
    F('vinyl', 'Vinyl record', 'marketing', 'vinyl record music turntable dj playlist audio track drop release', 'Spins up', function (m) {
      var plinth = M(rbox(0.66, 0.5, 0.08, 0.05), m.body, 'plinth', [0, 0.04, 0], [-PI / 2, 0, 0]);
      var platter = M(H.cyl(0.21, 0.21, 0.02, 64), m.satin, 'platter', [-0.07, 0.09, 0]);
      var grooves = [0.11, 0.14, 0.17].map(function (r, i) { return M(H.tor(r, 0.002, null, 4, 64), H.gloss(0x3A3F4E, { roughness: 0.3 }, 'groove' + i), 'groove' + i, [0, 0.008, 0], [PI / 2, 0, 0]); });
      var rec = grp('record', [M(H.cyl(0.2, 0.2, 0.012, 64), m.dark, 'disc'), M(H.cyl(0.07, 0.07, 0.014, 40), m.accent, 'centreLabel'), M(H.cyl(0.007, 0.007, 0.03, 10), m.satin, 'spindle')].concat(grooves), [-0.07, 0.106, 0]);
      var mark = M(rbox(0.03, 0.006, 0.02, 0.003), m.white, 'labelMark', [0.04, 0.008, 0]); rec.add(mark);
      var arm = grp('tonearm', [M(H.cyl(0.03, 0.035, 0.04, 24), m.dark, 'armBase'), M(H.tube([[0, 0.04, 0], [0, 0.05, 0.08], [-0.08, 0.05, 0.22], [-0.11, 0.045, 0.26]], 0.008, 24), m.accent, 'armTube'), M(rbox(0.03, 0.016, 0.05, 0.006), m.dark, 'headShell', [-0.115, 0.04, 0.27])], [0.24, 0.08, -0.16]);
      return { root: grp('vinyl', [plinth, platter, rec, arm]), rec: rec, arm: arm };
    }, function (p, P, K) {
      var swing = E.io(seg(p, 0.1, 0.32)) * (1 - E.io(seg(p, 0.84, 0.97))), drop = bump(p, 0.32, 0.4);
      P.arm.rotation.y = 0.55 * swing; P.arm.position.y -= 0.01 * seg(p, 0.33, 0.38) * (1 - seg(p, 0.8, 0.84)) + 0.006 * drop;
      var spin = seg(p, 0.36, 0.5); P.rec.rotation.y = -(p * 22 * spin);
      K.sparkAt(p, 0.36, [0.05, 0.13, 0.08]); K.ringAt(seg(p, 0.36, 0.72), 0.55); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [-0.07, 0.15, 0]);
    }, [0.48, 0.1, 0.4]);

    // 19 ─ Neon sign: the tube goes dark, buzzes back with two flickers and then blazes on with a bloom.
    F('neon', 'Neon sign', 'marketing', 'neon sign open glow night bar store sign light heart love', 'Flickers on', function (m, K, fin) {
      var neonM = H.lamp(fin.glow, 1.6, 'neonGas');
      var board = M(rbox(0.62, 0.5, 0.03, 0.04), m.dark, 'backboard');
      var pts = []; for (var i = 0; i < 64; i++) { var t = i / 64 * PI * 2; pts.push([0.0105 * 16 * Math.pow(Math.sin(t), 3), 0.0105 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + 0.02, 0.04]); }
      var tube = M(H.tube(pts, 0.014, 160, true), neonM, 'neonTube');
      var stand = [[-0.12, 0.12], [0.12, 0.12], [0, -0.13]].map(function (q, i) { return M(H.cyl(0.008, 0.008, 0.04, 8), m.accent, 'standoff' + i, [q[0], q[1], 0.02], [PI / 2, 0, 0]); });
      var cord = M(H.tube([[0.2, -0.25, 0], [0.22, -0.34, 0.02], [0.3, -0.38, 0.06]], 0.008, 16), m.dark, 'cord');
      var sign = grp('sign', [board, tube, cord].concat(stand), [0, 0.38, 0]);
      return { root: grp('neon', [sign]), neonM: neonM, sign: sign };
    }, function (p, P, K) {
      var on = p < 0.12 ? 1 - seg(p, 0.02, 0.08) : seg(p, 0.2, 0.22) * (1 - 0.9 * bump(p, 0.24, 0.27)) * (1 - 0.9 * bump(p, 0.31, 0.34)) + 0.4 * bump(p, 0.36, 0.5);
      P.neonM.emissiveIntensity = 0.03 + 1.6 * on;
      K.haloAt(Math.min(1, on * 0.8), [0, 0.38, 0.08]); K.sparkAt(p, 0.37, [0.12, 0.5, 0.06]); K.ringAt(seg(p, 0.37, 0.72), 0.55, true, [0, 0.38, 0.05]);
    }, [0.5, 0.38, 0.04]);

    // 20 ─ Storefront: the awning rolls up and the sign flips to closed, then the awning drops and the sign flips to open.
    F('storefront', 'Storefront', 'marketing', 'storefront shop store retail ecommerce open business online store awning', 'Opens shop', function (m) {
      var shop = M(rbox(0.62, 0.42, 0.3, 0.03), m.white, 'shopBody', [0, 0.21, 0]);
      var roof = M(rbox(0.66, 0.06, 0.34, 0.02), m.body, 'roof', [0, 0.45, 0]);
      var winM = H.lamp(0xFFE7B8, 0.6, 'windowLight');
      var win = M(rbox(0.26, 0.18, 0.02, 0.02), winM, 'displayWindow', [0.14, 0.2, 0.152]);
      var door = M(rbox(0.14, 0.26, 0.02, 0.02), m.dark, 'door', [-0.15, 0.13, 0.152]);
      var stripes = []; for (var i = 0; i < 6; i++) stripes.push(M(rbox(0.11, 0.12, 0.012, 0.004), i % 2 ? m.white : m.body, 'awning' + i, [-0.275 + i * 0.11, -0.06, 0]));
      var awning = grp('awning', stripes, [0, 0.42, 0.17]); awning.rotation.x = 0.5;
      var signOpen = H.painted(128, 64, 0.1, 0.05, function (x, w, h) { x.fillStyle = '#1FAA6E'; x.fillRect(0, 0, w, h); x.fillStyle = '#FFFFFF'; x.font = '800 36px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('OPEN', w / 2, h / 2 + 2); }, 'signOpen');
      var signShut = H.painted(128, 64, 0.1, 0.05, function (x, w, h) { x.fillStyle = '#E23C46'; x.fillRect(0, 0, w, h); x.fillStyle = '#FFFFFF'; x.font = '800 30px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SHUT', w / 2, h / 2 + 2); }, 'signClosed');
      signOpen.position.z = 0.004; signShut.position.z = -0.004; signShut.rotation.y = PI;
      var sign = grp('doorSign', [M(rbox(0.11, 0.06, 0.006, 0.01), m.white, 'signPlate'), signOpen, signShut], [-0.15, 0.2, 0.166]);
      return { root: grp('storefront', [shop, roof, win, door, awning, sign]), awning: awning, sign: sign, winM: winM };
    }, function (p, P, K) {
      var roll = p < 0.12 ? E.io(seg(p, 0, 0.1)) : 1 - E.back(seg(p, 0.14, 0.32), 1.3);
      P.awning.scale.y = Math.max(0.15, 1 - 0.85 * roll); P.awning.rotation.x = 0.5 + 0.6 * roll;
      var flip = p < 0.12 ? E.io(seg(p, 0.02, 0.1)) : 1 - E.back(seg(p, 0.32, 0.42), 1.6); P.sign.rotation.y = PI * flip;
      P.winM.emissiveIntensity = 0.1 + 0.9 * (p < 0.12 ? 1 - seg(p, 0, 0.08) : seg(p, 0.36, 0.44));
      K.ringAt(seg(p, 0.4, 0.74), 0.6); K.sparkAt(p, 0.4, [-0.15, 0.26, 0.2]); K.haloAt(bump(p, 0.38, 0.72) * 0.5, [0.1, 0.25, 0.2]);
    }, [0.5, 0.25, 0.12]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
