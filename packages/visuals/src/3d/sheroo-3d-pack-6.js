/* Sheroo 3D · pack 6 of 8 · Training and enablement · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var gray = function (n) { return H.gloss(0xD4CEC8, { roughness: 0.45 }, n || 'inkGray'); };
    var goldMat = function (n) { return H.gloss(0xF2C14E, { roughness: 0.2, metalness: 0.35 }, n || 'gold'); };
    var extr = function (shape, d, b) { return new H.T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 }); };
    var tubeOn = function (geo, segs, radial, k) { geo.setDrawRange(0, Math.floor(Math.max(0, Math.min(1, k)) * segs) * radial * 6); };
    var curveOf = function (pts) { return new H.T.CatmullRomCurve3(pts.map(V3)); };
    var star = function (n, r1, r2) { var s = new H.T.Shape(); for (var i = 0; i < n * 2; i++) { var a = i * PI / n + PI / 2, r = i % 2 ? r2 : r1, x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.closePath(); return s; };
    var label = function (txt, col, pw, ph, n, size) { return H.label(txt, { pw: pw || 0.12, ph: ph || 0.12, size: size || 100, w: 192, h: 192, color: col || '#16181F', name: n || 'label' }); };

    // 1 ─ Whiteboard: the marker lifts the old sketch away, then draws a rising line and circles the peak.
    F('whiteboard', 'Whiteboard', 'training', 'whiteboard teach explain plan workshop session lesson draw diagram', 'Explains', function (m) {
      var board = M(rbox(0.7, 0.44, 0.03, 0.02), m.white, 'board'), frame = M(rbox(0.74, 0.48, 0.025, 0.02), m.satin, 'frame', [0, 0, -0.008]);
      var tray = M(rbox(0.5, 0.02, 0.05, 0.008), m.satin, 'tray', [0, -0.23, 0.03]);
      var l1 = curveOf([[-0.26, -0.12, 0.018], [-0.12, -0.04, 0.018], [0.0, -0.08, 0.018], [0.12, 0.04, 0.018], [0.2, 0.1, 0.018]]), g1 = new H.T.TubeGeometry(l1, 60, 0.008, 8, false);
      var cp = []; for (var i = 0; i <= 24; i++) { var a = i / 24 * PI * 2 + 0.6; cp.push([0.2 + Math.cos(a) * 0.06, 0.1 + Math.sin(a) * 0.05, 0.019]); }
      var l2 = curveOf(cp), g2 = new H.T.TubeGeometry(l2, 48, 0.007, 8, false);
      var ink = M(g1, m.body, 'lineStroke'), circ = M(g2, m.red, 'circleStroke');
      var marker = grp('marker', [M(H.cyl(0.012, 0.012, 0.13, 16), m.body, 'markerBody', [0, 0.07, 0]), M(H.cone(0.012, 0.02, 12), m.dark, 'markerTip', [0, 0.0, 0], [PI, 0, 0]), M(H.cyl(0.013, 0.013, 0.03, 16), m.dark, 'markerCap', [0, 0.14, 0])]);
      marker.rotation.set(-0.5, 0, -0.5);
      var mp = grp('markerPos', [marker]);
      var legs = [-0.3, 0.3].map(function (x, i) { return M(H.cyl(0.012, 0.012, 0.32, 10), m.dark, 'leg' + i, [x, -0.38, -0.01]); });
      var wb = grp('wb', [frame, board, tray, ink, circ, mp].concat(legs), [0, 0.52, 0]);
      return { root: grp('whiteboard', [wb]), g1: g1, g2: g2, l1: l1, l2: l2, mp: mp };
    }, function (p, P, K) {
      var k1 = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.io(seg(p, 0.12, 0.3)), k2 = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.io(seg(p, 0.3, 0.44));
      tubeOn(P.g1, 60, 8, k1); tubeOn(P.g2, 48, 8, k2);
      var q = p < 0.3 ? P.l1.getPointAt(Math.max(0, Math.min(1, k1))) : P.l2.getPointAt(Math.max(0, Math.min(1, k2)));
      P.mp.position.set(q.x, q.y, q.z + 0.01 + 0.03 * bump(p, 0.44, 0.6));
      K.sparkAt(p, 0.44, [0.2, 0.62, 0.05]); K.ringAt(seg(p, 0.44, 0.78), 0.45, true, [0.2, 0.62, 0.04]);
    }, [0.5, 0.44, 0.06]);

    // 2 ─ Certificate: the seal lifts off, the paper settles, then the gold seal swings down and stamps with a shine.
    F('certificate', 'Certificate', 'training', 'certificate award course complete qualification diploma achievement', 'Awarded', function (m) {
      var ink = gray('certInk');
      var kids = [M(rbox(0.6, 0.42, 0.012, 0.01), m.white, 'paper'), M(rbox(0.56, 0.38, 0.013, 0.008), H.gloss(m.body.color.getHex(), { roughness: 0.3 }, 'borderTint'), 'border', [0, 0, -0.001])];
      kids.push(M(rbox(0.54, 0.36, 0.014, 0.006), m.white, 'inner', [0, 0, 0.0005]));
      kids.push(M(rbox(0.3, 0.035, 0.004, 0.01), m.dark, 'title', [0, 0.1, 0.009]));
      [0, 1, 2].forEach(function (i) { kids.push(M(rbox(0.36 - i * 0.06, 0.014, 0.004, 0.006), ink, 'line' + i, [0, 0.03 - i * 0.04, 0.009])); });
      var seal = grp('seal', [M(extr(star(16, 0.07, 0.06), 0.01, 0.004), goldMat('sealGold'), 'sealBurst'), M(rbox(0.03, 0.08, 0.004, 0.004), m.body, 'tailL', [-0.02, -0.07, -0.004], [0, 0, 0.3]), M(rbox(0.03, 0.08, 0.004, 0.004), m.body, 'tailR', [0.02, -0.07, -0.004], [0, 0, -0.3])], [0.18, -0.12, 0.02]);
      var cert = grp('cert', kids.concat([seal]), [0, 0.32, 0]); cert.rotation.x = -0.1;
      return { root: grp('certificate', [cert]), seal: seal, cert: cert };
    }, function (p, P, K) {
      var off = p < 0.12 ? E.out(seg(p, 0, 0.1)) : 1 - E.in(seg(p, 0.26, 0.4));
      P.seal.position.y += 0.3 * off; P.seal.position.z += 0.2 * off; P.seal.rotation.z = 1.5 * off; P.seal.visible = off < 0.95;
      H.sq(P.cert, 1 - 0.03 * bump(p, 0.4, 0.46));
      P.seal.scale.setScalar(1 + 0.25 * bump(p, 0.4, 0.5));
      K.sparkAt(p, 0.41, [0.18, 0.22, 0.05]); K.ringAt(seg(p, 0.4, 0.74), 0.4, true, [0.18, 0.2, 0.05]); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0.18, 0.2, 0.05]); K.confettiAt(p, 0.42);
    }, [0.46, 0.32, 0.06]);

    // 3 ─ Quiz: the choices reset, the highlight hops A → B → C and C turns green with a check; the rest dim.
    F('quiz', 'Quiz', 'training', 'quiz test question answer knowledge check assessment multiple choice', 'Gets it right', function (m) {
      var q = M(rbox(0.6, 0.09, 0.03, 0.04), m.dark, 'question', [0, 0.17, 0]);
      var mats = [], tiles = ['A', 'B', 'C', 'D'].map(function (L, i) { var mm = H.gloss(0xF7F4EF, null, 'choice' + L); mats.push(mm); var t = label(L, '#16181F', 0.07, 0.07, 'letter' + L); t.position.set(-0.08, 0, 0.022); return grp('tile' + L, [M(rbox(0.28, 0.11, 0.04, 0.04), mm, 'tileBody' + L), t, M(rbox(0.12, 0.016, 0.004, 0.006), gray('choiceInk' + L), 'text' + L, [0.04, 0, 0.022])], [(i % 2 ? 0.15 : -0.15), 0.04 - Math.floor(i / 2) * 0.14, 0]); });
      var tick = label('\u2713', '#FFFFFF', 0.08, 0.08, 'tick'); tick.position.set(0.1, 0, 0.025); tiles[2].add(tick);
      var g = grp('quiz', [q].concat(tiles), [0, 0.32, 0]); g.rotation.x = -0.1;
      return { root: grp('quizRoot', [g]), tiles: tiles, mats: mats, tick: tick };
    }, function (p, P, K) {
      var sel = p < 0.1 ? 2 : p < 0.2 ? 0 : p < 0.3 ? 1 : 2, done = p < 0.06 || p >= 0.38;
      P.mats.forEach(function (mm, i) { mm.color.setHex(i === 2 && done ? S.green : i === sel && !(p < 0.1) ? 0xFBD3E6 : 0xF7F4EF); });
      P.tiles.forEach(function (t, i) { var on = i === sel && p > 0.1; t.position.z = on ? 0.03 * (done && i === 2 ? 1 : bump(p, [0.1, 0.2, 0.3][i] || 0.3, ([0.1, 0.2, 0.3][i] || 0.3) + 0.1)) : 0; t.scale.setScalar(done && i !== 2 ? 0.94 : 1); });
      show(P.tick, done ? (p >= 0.38 ? E.back(seg(p, 0.38, 0.5), 2) : 1) : 0);
      K.sparkAt(p, 0.39, [0.15, 0.22, 0.06]); K.ringAt(seg(p, 0.38, 0.72), 0.45, true, [0.15, 0.18, 0.05]); K.confettiAt(p, 0.4);
    }, [0.46, 0.32, 0.06]);

    // 4 ─ Flashcard: it flips to the question, lifts, then turns over to the answer with a bounce.
    F('flashcard', 'Flashcard', 'training', 'flashcard study learn memory revise question answer recall practice', 'Reveals', function (m) {
      var q = label('?', '#16181F', 0.2, 0.2, 'questionMark', 150); q.position.z = -0.008; q.rotation.y = PI;
      var a = label('!', '#FFFFFF', 0.2, 0.2, 'answerMark', 150); a.position.z = 0.008;
      var card = grp('card', [M(rbox(0.46, 0.3, 0.012, 0.03), m.white, 'cardBack', [0, 0, -0.001]), M(rbox(0.44, 0.28, 0.008, 0.025), m.body, 'answerFace', [0, 0, 0.004]), a, q], [0, 0.32, 0]);
      var under = M(rbox(0.46, 0.3, 0.012, 0.03), m.accent, 'deckCard', [0.03, 0.29, -0.06]);
      return { root: grp('flashcard', [under, card]), card: card };
    }, function (p, P, K) {
      var toQ = E.io(seg(p, 0, 0.1)), toA = E.back(seg(p, 0.28, 0.42), 1.4);
      P.card.rotation.y = p < 0.12 ? PI * toQ : PI * (1 - toA);
      P.card.position.y += 0.08 * bump(p, 0.12, 0.42); P.card.rotation.z = 0.08 * wob(p, 0.42, 0.7, 3);
      K.ringAt(seg(p, 0.42, 0.76), 0.45, true, [0, 0.32, 0.05]); K.sparkAt(p, 0.42, [0.2, 0.46, 0.05]); K.haloAt(bump(p, 0.4, 0.72) * 0.6, [0, 0.32, 0.06]);
    }, [0.44, 0.33, 0.06]);

    // 5 ─ Book stack: the top book slides off and turns, then drops back onto the stack with a thud and a puff.
    F('bookstack', 'Book stack', 'training', 'books stack reading learning library study knowledge course material', 'Stacks up', function (m) {
      var book = function (n, w, d, h, mat, y, ry) { return grp(n, [M(rbox(w, h, d, 0.012), mat, n + 'Cover'), M(rbox(w - 0.02, h - 0.012, d - 0.012, 0.004), m.white, n + 'Pages', [0.012, 0, 0])], [0, y, 0]).rotateY(ry); };
      var b1 = book('book1', 0.42, 0.3, 0.07, m.blue, 0.035, 0.05), b2 = book('book2', 0.38, 0.28, 0.06, m.amber, 0.1, -0.12), b3 = book('book3', 0.4, 0.27, 0.065, m.green, 0.162, 0.16), top = book('bookTop', 0.36, 0.26, 0.06, m.body, 0.225, -0.05);
      return { root: grp('bookstack', [b1, b2, b3, top]), top: top, b3: b3 };
    }, function (p, P, K) {
      var off = E.out(seg(p, 0.02, 0.18)) * (1 - E.in(seg(p, 0.2, 0.36)));
      P.top.position.x += 0.22 * off; P.top.position.y += 0.18 * off; P.top.rotation.y += 0.8 * off; P.top.rotation.z = -0.4 * off;
      H.sq(P.b3, 1 - 0.1 * bump(p, 0.35, 0.42)); P.top.rotation.z += 0.04 * wob(p, 0.36, 0.6, 3);
      K.puffAt(p, 0.35); K.ringAt(seg(p, 0.36, 0.7), 0.5); K.sparkAt(p, 0.37, [0.1, 0.3, 0.1]);
    }, [0.42, 0.14, 0.18]);

    // 6 ─ Backpack: it hops, the zip runs across the pocket, the flap opens and a pencil and ruler pop out.
    F('backpack', 'Backpack', 'training', 'backpack school onboarding new starter bag journey kit ready', 'Unpacks', function (m) {
      var body = M(rbox(0.36, 0.44, 0.2, 0.12), m.body, 'pack', [0, 0.24, 0]);
      var pocket = M(rbox(0.28, 0.18, 0.06, 0.06), m.white, 'pocket', [0, 0.16, 0.11]);
      var flap = grp('flapHinge', [M(rbox(0.28, 0.06, 0.065, 0.03), m.accent, 'pocketFlap', [0, -0.03, 0.0])], [0, 0.25, 0.115]);
      var pull = M(rbox(0.02, 0.04, 0.012, 0.006), m.dark, 'zipPull', [-0.12, 0.25, 0.15]);
      var straps = [-0.1, 0.1].map(function (x, i) { return M(H.tube([[x, 0.44, -0.08], [x * 1.3, 0.3, -0.16], [x, 0.08, -0.12]], 0.018, 20), m.dark, 'strap' + i); });
      var handle = M(H.tor(0.05, 0.012, PI, 8, 20), m.dark, 'handle', [0, 0.46, -0.02]);
      var pencil = grp('pencil', [M(H.cyl(0.012, 0.012, 0.18, 6), m.amber, 'pencilBody', [0, 0.09, 0]), M(H.cone(0.012, 0.03, 6), H.gloss(0xF0D2A8, null, 'wood'), 'pencilTip', [0, 0.195, 0])], [-0.05, 0.16, 0.11]);
      var ruler = M(rbox(0.04, 0.2, 0.008, 0.006), m.blue, 'ruler', [0.06, 0.18, 0.11]);
      var bp = grp('backpack', [body, pocket, flap, pull, handle, pencil, ruler].concat(straps));
      return { root: grp('backpackRoot', [bp]), bp: bp, flap: flap, pull: pull, pencil: pencil, ruler: ruler };
    }, function (p, P, K) {
      P.bp.position.y += 0.06 * H.arc(seg(p, 0.02, 0.16)); H.sq(P.bp, 1 - 0.05 * bump(p, 0.15, 0.22));
      P.pull.position.x += 0.24 * E.io(seg(p, 0.16, 0.32)) * (1 - E.io(seg(p, 0.86, 0.96)));
      var open = E.back(seg(p, 0.32, 0.42), 1.6) * (1 - E.io(seg(p, 0.82, 0.92))); P.flap.rotation.x = 1.6 * open;
      var pop = E.back(seg(p, 0.38, 0.52), 1.8) * (1 - E.in(seg(p, 0.76, 0.86))); P.pencil.position.y += 0.2 * pop; P.pencil.rotation.z = 0.4 * pop; P.ruler.position.y += 0.16 * pop; P.ruler.rotation.z = -0.35 * pop;
      K.sparkAt(p, 0.42, [0, 0.46, 0.14]); K.ringAt(seg(p, 0.4, 0.74), 0.45); K.shadowAt(0.06 * H.arc(seg(p, 0.02, 0.16)));
    }, [0.42, 0.26, 0.1]);

    // 7 ─ Flip-chart easel: the page flips back over the top to reveal a new chart, with a sparkle as it lands.
    F('easel', 'Flip-chart easel', 'training', 'easel flip chart presentation workshop facilitator brainstorm session', 'Turns the page', function (m) {
      var col = '#' + m.body.color.getHexString();
      var pageTex = function (n) { return H.canvasTex(256, 320, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = '#1E2230'; x.fillRect(24, 26, 150, 18); if (n) { [0.4, 0.7, 0.55, 0.9].forEach(function (v, i) { x.fillStyle = i === 3 ? col : '#C9C3CF'; x.fillRect(40 + i * 50, 290 - v * 200, 34, v * 200); }); } else { x.strokeStyle = '#C9C3CF'; x.lineWidth = 8; for (var i = 0; i < 5; i++) { x.beginPath(); x.moveTo(30, 90 + i * 40); x.lineTo(200 - i * 18, 90 + i * 40); x.stroke(); } } }); };
      var mk = function (tex, n) { var mat = new H.T.MeshBasicMaterial({ map: tex, toneMapped: false, side: H.T.DoubleSide }); mat.name = n + 'Mat'; var mm = new H.T.Mesh(new H.T.PlaneGeometry(0.4, 0.5), mat); mm.name = n; return mm; };
      var under = mk(pageTex(1), 'newPage'); under.position.set(0, -0.25, 0.002);
      var flipPage = mk(pageTex(0), 'oldPage'); flipPage.position.set(0, -0.25, 0); var flip = grp('pageHinge', [flipPage], [0, 0, 0.006]);
      var board = M(rbox(0.44, 0.54, 0.02, 0.01), m.dark, 'backBoard', [0, -0.25, -0.012]);
      var clamp = M(rbox(0.46, 0.04, 0.04, 0.012), m.body, 'clamp', [0, 0.01, 0]);
      var head = grp('chart', [board, under, flip, clamp], [0, 0.72, 0.04]); head.rotation.x = -0.12;
      var legs = [[-0.2, 0.1], [0.2, 0.1], [0, -0.22]].map(function (q, i) { var g = grp('leg' + i, [M(H.cyl(0.012, 0.014, 0.76, 10), m.accent, 'legRod' + i, [0, -0.38, 0])], [q[0] * 0.5, 0.74, q[1] * 0.4]); g.rotation.set(q[1] * -0.35, 0, -q[0] * 0.35); return g; });
      return { root: grp('easel', [head].concat(legs)), flip: flip, head: head };
    }, function (p, P, K) {
      var f = p < 0.1 ? 1 - E.io(seg(p, 0, 0.08)) : E.back(seg(p, 0.14, 0.4), 1.2);
      P.flip.rotation.x = -(PI - 0.15) * f; P.flip.visible = f < 0.999 || p < 0.1;
      P.head.rotation.z = 0.02 * wob(p, 0.4, 0.66, 3);
      K.sparkAt(p, 0.41, [0.18, 0.68, 0.08]); K.haloAt(bump(p, 0.38, 0.72) * 0.5, [0, 0.5, 0.1]); K.ringAt(seg(p, 0.4, 0.74), 0.5);
    }, [0.56, 0.42, 0.06]);

    // 8 ─ Lectern: the microphone bends toward the speaker, sound rings roll out and the logo lights up.
    F('lectern', 'Lectern', 'training', 'lectern podium speech keynote talk present town hall conference', 'Speaks', function (m, K, fin) {
      var logoM = H.lamp(fin.glow, 0.3, 'logoLight');
      var body = M(H.cyl(0.16, 0.22, 0.62, 4), m.body, 'stand', [0, 0.31, 0], [0, PI / 4, 0]);
      var top = M(rbox(0.42, 0.3, 0.04, 0.03), m.dark, 'desk', [0, 0.65, 0.02], [-1.1, 0, 0]);
      var plate = M(H.cyl(0.07, 0.07, 0.012, 32), logoM, 'logo', [0, 0.38, 0.16], [PI / 2 - 0.18, 0, 0]);
      var neck = grp('gooseneck', [M(H.tube([[0, 0, 0], [0, 0.08, 0.02], [0, 0.14, 0.07]], 0.008, 16), m.satin, 'neckTube'), M(H.capsule(0.022, 0.04, 16), m.dark, 'micHead', [0, 0.16, 0.1], [1.1, 0, 0]), M(H.sph(0.007, 8, 6), H.lamp(S.green, 1.2, 'micLive'), 'liveDot', [0.022, 0.12, 0.06])], [0.12, 0.67, -0.02]);
      return { root: grp('lectern', [body, top, plate, neck]), neck: neck, logoM: logoM };
    }, function (p, P, K) {
      P.neck.rotation.x = 0.35 * E.back(seg(p, 0.06, 0.26), 1.5) * (1 - E.io(seg(p, 0.84, 0.96)));
      var talk = Math.max(bump(p, 0.3, 0.4), bump(p, 0.42, 0.52) * 0.8, bump(p, 0.56, 0.66) * 0.6);
      P.logoM.emissiveIntensity = 0.3 + 1.4 * bump(p, 0.34, 0.8);
      K.ringAt(seg(p, 0.32, 0.72), 0.55, true, [0.12, 0.85, 0.12]); K.haloAt(0.2 + talk * 0.6, [0, 0.4, 0.2]); K.sparkAt(p, 0.36, [0.12, 0.9, 0.1]);
    }, [0.56, 0.42, 0.08]);

    // 9 ─ Learning path: the pawn slides back to the start, then hops stone to stone, lighting each one, up to the flag.
    F('learningpath', 'Learning path', 'training', 'learning path journey course modules steps progress curriculum onboarding', 'Advances', function (m) {
      var spots = [[-0.28, 0.02, 0.14], [-0.12, 0.05, 0.02], [0.04, 0.08, 0.12], [0.16, 0.11, -0.04], [0.28, 0.14, -0.12]], sm = [];
      var stones = spots.map(function (s, i) { var mm = H.gloss(0xF7F4EF, null, 'stone' + i); sm.push(mm); return M(H.cyl(0.06, 0.065, s[1] * 2 + 0.03, 32), mm, 'stone' + i, [s[0], (s[1] * 2 + 0.03) / 2, s[2]]); });
      var flag = grp('flag', [M(H.cyl(0.006, 0.006, 0.2, 8), m.dark, 'pole', [0, 0.1, 0]), M(rbox(0.08, 0.055, 0.006, 0.006), m.body, 'cloth', [0.042, 0.17, 0])], [0.3, 0.31, -0.13]);
      var pawn = M(H.lathe([0, 0, 0.045, 0, 0.048, 0.012, 0.03, 0.03, 0.022, 0.07, 0.035, 0.09, 0.02, 0.1, 0.034, 0.13, 0, 0.16], 32), m.body, 'pawn');
      var pp = grp('pawnPos', [pawn]);
      return { root: grp('learningpath', [flag, pp].concat(stones)), spots: spots, sm: sm, pp: pp };
    }, function (p, P, K) {
      var k = p < 0.1 ? 4 * (1 - E.io(seg(p, 0, 0.08))) : 4 * seg(p, 0.12, 0.42), i = Math.min(3, Math.floor(k)), f = Math.min(1, k - i), a = P.spots[i], b = P.spots[Math.min(4, i + 1)];
      var top = function (s) { return s[1] * 2 + 0.03; };
      P.pp.position.set(a[0] + (b[0] - a[0]) * f, top(a) + (top(b) - top(a)) * f + (p >= 0.1 ? 0.08 * H.arc(f) : 0), a[2] + (b[2] - a[2]) * f);
      P.sm.forEach(function (mm, j) { mm.color.setHex(k >= j - 0.001 ? S.green : 0xF7F4EF); });
      K.sparkAt(p, 0.42, [0.28, 0.4, -0.12]); K.ringAt(seg(p, 0.42, 0.76), 0.35, false, [0.28, 0.3, -0.12]); K.haloAt(bump(p, 0.42, 0.74) * 0.5, [0.28, 0.4, -0.12]);
    }, [0.46, 0.18, 0.3]);

    // 10 ─ Rosette: the award spins in, lands on its pin, the tails swing and a glint sparkles across the centre.
    F('rosette', 'Award rosette', 'training', 'rosette award ribbon prize first place recognition winner best', 'Is awarded', function (m) {
      var pleats = []; for (var i = 0; i < 18; i++) { var a = i / 18 * PI * 2; pleats.push(M(H.sph(0.05, 14, 10), m.body, 'pleat' + i, [Math.cos(a) * 0.13, Math.sin(a) * 0.13, -0.01], null, [1, 0.6, 0.35])); }
      var centre = M(H.cyl(0.1, 0.1, 0.03, 40), goldMat('centreGold'), 'centre', null, [PI / 2, 0, 0]);
      var st = M(extr(star(5, 0.055, 0.024), 0.012, 0.004), m.white, 'star', [0, 0, 0.016]);
      var tails = [-1, 1].map(function (s, i) { return grp('tail' + i, [M(H.ext(H.path([-0.035, 0, 0.035, 0, 0.035, -0.22, 0, -0.18, -0.035, -0.22]), 0.006, 0.003), m.body, 'tailRibbon' + i)], [s * 0.05, -0.1, -0.02]); });
      tails[0].rotation.z = 0.2; tails[1].rotation.z = -0.2;
      var ros = grp('rosette', pleats.concat([centre, st], tails), [0, 0.42, 0]);
      return { root: grp('rosetteRoot', [ros]), ros: ros, tails: tails };
    }, function (p, P, K) {
      var k = p < 0.12 ? 1 - E.io(seg(p, 0, 0.1)) : E.out(seg(p, 0.14, 0.36));
      P.ros.rotation.y = PI * 2 * (1 - k) * (p < 0.12 ? -1 : 1); P.ros.position.y += 0.25 * (1 - k); P.ros.scale.setScalar(0.4 + 0.6 * k);
      P.tails.forEach(function (t, i) { t.rotation.z += 0.25 * wob(p, 0.36, 0.72, 3) * (i ? -1 : 1); });
      K.sparkAt(p, 0.37, [0.05, 0.47, 0.04]); K.haloAt(bump(p, 0.36, 0.72) * 0.7, [0, 0.42, 0.04]); K.ringAt(seg(p, 0.36, 0.7), 0.45);
    }, [0.46, 0.36, 0.06]);

    // 11 ─ Whistle: it draws breath, then blasts: it buzzes, a puff and sound rings burst from the mouthpiece.
    F('whistle', 'Coach whistle', 'training', 'whistle coach start kick off drill sports training call attention', 'Blows', function (m) {
      var body = M(H.cyl(0.08, 0.08, 0.13, 40), m.accent, 'chamber', null, [PI / 2, 0, 0]);
      var mouth = M(rbox(0.2, 0.07, 0.11, 0.025), m.accent, 'mouthpiece', [0.15, 0.045, 0]);
      var hole = M(rbox(0.05, 0.03, 0.08, 0.008), m.dark, 'slot', [0.06, 0.07, 0]);
      var ring = M(H.tor(0.03, 0.008, null, 8, 24), m.satin, 'ring', [-0.09, 0.05, 0], [0, PI / 2, 0]);
      var cord = M(H.tube([[-0.11, 0.06, 0], [-0.2, 0.0, 0.04], [-0.22, -0.12, 0.1], [-0.1, -0.2, 0.12], [0.06, -0.16, 0.1]], 0.009, 40), m.body, 'lanyard');
      var w = grp('whistle', [body, mouth, hole, ring, cord], [0, 0.32, 0]); w.rotation.y = -0.3;
      return { root: grp('whistleRoot', [w]), w: w };
    }, function (p, P, K) {
      var breathe = bump(p, 0.04, 0.24), blast = seg(p, 0.28, 0.32) * (1 - seg(p, 0.66, 0.74));
      P.w.scale.setScalar(1 + 0.08 * breathe); P.w.position.x += 0.006 * Math.sin(p * 160) * blast; P.w.rotation.z = 0.04 * Math.sin(p * 130) * blast;
      K.puffAt(p, 0.3); K.ringAt(seg(p, 0.3, 0.66), 0.55, true, [0.28, 0.38, 0]); K.haloAt(blast * 0.4, [0.2, 0.38, 0]); K.sparkAt(p, 0.31, [0.26, 0.38, 0.02]);
    }, [0.44, 0.3, 0.06]);

    // 12 ─ Mind map: the branches retract into the centre idea, then grow out one by one and their nodes pop.
    F('mindmap', 'Mind map', 'training', 'mind map ideas brainstorm concepts topics knowledge connect plan', 'Branches out', function (m, K, fin) {
      var hub = M(rbox(0.18, 0.1, 0.05, 0.04), m.body, 'centralIdea');
      var dot = M(H.sph(0.02, 12, 8), H.lamp(fin.glow, 1, 'ideaLight'), 'ideaDot', [0, 0, 0.03]);
      var mats = [m.blue, m.green, m.amber, m.white, m.accent], ends = [[-0.3, 0.14], [-0.3, -0.12], [0.28, 0.16], [0.3, -0.06], [0.06, -0.22]];
      var br = ends.map(function (e, i) { var c = curveOf([[0, 0, -0.01], [e[0] * 0.5, e[1] * 0.2 + (i % 2 ? -0.04 : 0.04), 0], [e[0], e[1], 0]]), geo = new H.T.TubeGeometry(c, 30, 0.009, 8, false); return { line: M(geo, m.dark, 'branch' + i), geo: geo, node: M(rbox(0.11, 0.06, 0.03, 0.025), mats[i], 'topic' + i, [e[0], e[1], 0]) }; });
      var kids = [hub, dot]; br.forEach(function (b) { kids.push(b.line, b.node); });
      var g = grp('mindmap', kids, [0, 0.34, 0]);
      return { root: grp('mindmapRoot', [g]), br: br, hub: hub };
    }, function (p, P, K) {
      P.br.forEach(function (b, i) { var t0 = 0.12 + i * 0.05, k = p < 0.1 ? 1 - seg(p, 0, 0.08) : E.out(seg(p, t0, t0 + 0.08)); tubeOn(b.geo, 30, 8, k); show(b.node, p < 0.1 ? k : E.back(seg(p, t0 + 0.06, t0 + 0.14), 2)); });
      P.hub.scale.setScalar(1 + 0.12 * bump(p, 0.08, 0.2) + 0.1 * bump(p, 0.4, 0.55));
      K.sparkAt(p, 0.42, [0.06, 0.12, 0.04]); K.ringAt(seg(p, 0.42, 0.76), 0.5, true, [0, 0.34, 0.04]); K.haloAt(bump(p, 0.4, 0.74) * 0.5, [0, 0.34, 0.04]);
    }, [0.46, 0.34, 0.06]);

    // Set square: a drafting board tilted up to the camera, gridded paper, a tinted acrylic 30/60 set square and a yellow
    // pencil. The old line fades as the pencil lifts back to the start, then it runs along the square's long edge and
    // rules a fresh line: a spark at the end, the square nudges and settles.
    F('setsquare', 'Set square', 'training', 'set square ruler measure precise accurate standard design engineering drafting', 'Rules a line', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var gridTex = X.canvasTex(512, 360, function (x, w, h) { x.fillStyle = '#FBFAF7'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(70,130,210,0.22)'; x.lineWidth = 1; for (var i = 0; i <= w; i += 24) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (var j = 0; j <= h; j += 24) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); } });
      var paperM = new T.MeshStandardMaterial({ map: gridTex, roughness: 0.85 }); paperM.name = 'gridPaper';
      var kids = [M(rbox(0.84, 0.6, 0.035, 0.03), m.body, 'draftingBoard'), M(X.plane(0.74, 0.5), paperM, 'paper', [0, 0, 0.0185])];
      // A 30/60 triangle (legs 0.38 × 0.22) with a triangular window: the window is the outline scaled about the incentre.
      var A = [-0.27, -0.17], B = [0.11, -0.17], C = [-0.27, 0.05], I = [-0.1895, -0.0895], f = 0.48;
      var sh = new T.Shape([new T.Vector2(A[0], A[1]), new T.Vector2(B[0], B[1]), new T.Vector2(C[0], C[1])]);
      sh.holes.push(new T.Path([A, C, B].map(function (q) { return new T.Vector2(I[0] + (q[0] - I[0]) * f, I[1] + (q[1] - I[1]) * f); })));
      var acr = X.gloss(m.body.color.getHex(), { transparent: true, opacity: 0.7, roughness: 0.06, clearcoat: 1, depthWrite: false }, 'acrylic');
      var square = M(new T.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }), acr, 'setSquare', [0, 0, 0.019]); square.renderOrder = 2;
      var tickTex = X.canvasTex(512, 32, function (x, w) { x.fillStyle = 'rgba(255,255,255,0.95)'; for (var i = 0; i <= 40; i++) { var tx = 8 + i * (w - 16) / 40; x.fillRect(tx - 1, 0, 2, i % 5 ? 12 : 22); } });
      var tickM = new T.MeshBasicMaterial({ map: tickTex, transparent: true, depthWrite: false }); tickM.name = 'scaleMarks';
      var ticks = M(X.plane(0.32, 0.02), tickM, 'scaleMarks', [-0.08, -0.155, 0.0295]);
      // The ruled line: a thin ink tube a hair outside the long edge (C → B), drawn on with setDrawRange.
      var nx = 0.22 / 0.439, ny = 0.38 / 0.439, off = 0.012, at = function (t) { return [C[0] + (B[0] - C[0]) * t + nx * off, C[1] + (B[1] - C[1]) * t + ny * off]; }, S0 = at(0.06), S1 = at(0.9);
      var inkM = X.gloss(0x1E2230, { roughness: 0.5, clearcoat: 0, transparent: true }, 'ink');
      var line = M(X.tube([[S0[0], S0[1], 0.0205], [S1[0], S1[1], 0.0205]], 0.0032, 64), inkM, 'ruledLine');
      var paint = X.gloss(0xF2B233, { roughness: 0.3 }, 'pencilPaint'), woodM = X.gloss(0xE9C79C, { roughness: 0.6, clearcoat: 0.2 }, 'pencilWood');
      var pencil = grp('pencil', [M(X.cyl(0.015, 0.015, 0.3, 6), paint, 'pencilBody', [0, 0.19, 0]), M(X.cone(0.015, 0.042, 6), woodM, 'sharpenedWood', [0, 0.021, 0], [PI, 0, 0]), M(X.cone(0.0055, 0.014, 12), m.dark, 'graphite', [0, 0.004, 0], [PI, 0, 0]), M(X.cyl(0.0158, 0.0158, 0.03, 16), m.satin, 'ferrule', [0, 0.355, 0]), M(X.cyl(0.0152, 0.0152, 0.03, 16), X.gloss(0xF29AAE, { roughness: 0.5 }, 'eraser'), 'eraser', [0, 0.385, 0])]);
      pencil.rotation.set(1.07, 0, -0.4);
      var tilt = -1.02, board = grp('board', kids.concat([square, ticks, line, pencil]), [0, 0.34, 0]); board.rotation.x = tilt;
      var legs = [[[-0.38, 0.19, 0.25], [-0.38, 0, 0.25]], [[0.38, 0.19, 0.25], [0.38, 0, 0.25]], [[-0.38, 0.49, -0.25], [-0.38, 0, -0.3]], [[0.38, 0.49, -0.25], [0.38, 0, -0.3]]].map(function (q) { return M(X.tube(q, 0.014, 4), m.dark, 'boardLeg'); });
      var endW = [S1[0], 0.34 + S1[1] * Math.cos(tilt) - 0.02 * Math.sin(tilt), S1[1] * Math.sin(tilt) + 0.02 * Math.cos(tilt)];   // the line's end in world space
      return { root: grp('draftingBoard', legs.concat([board])), pencil: pencil, line: line, inkM: inkM, square: square, S0: S0, S1: S1, endW: endW };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
      // Rest: the line is ruled and the pencil rests at its end.
      var back = E.io(seg(p, 0.02, 0.14)), draw = E.io(seg(p, 0.16, 0.44)), k = p < 0.15 ? 1 - back : draw;
      P.inkM.opacity = p < 0.15 ? 1 - back : 1;
      var cnt = P.line.geometry.index.count; P.line.geometry.setDrawRange(0, Math.floor(cnt * (p < 0.15 ? 1 : draw) / 6) * 6);
      var lift = (p < 0.16 ? 0.06 * Math.sin(seg(p, 0.02, 0.16) * Math.PI) : 0) + 0.04 * bump(p, 0.44, 0.6);
      P.pencil.position.set(P.S0[0] + (P.S1[0] - P.S0[0]) * k, P.S0[1] + (P.S1[1] - P.S0[1]) * k, 0.021 + lift);
      P.square.position.z += 0.012 * bump(p, 0.5, 0.62); P.square.rotation.z += wob(p, 0.5, 0.8, 3) * 0.02;
      K.sparkAt(p, 0.44, P.endW); K.ringAt(seg(p, 0.44, 0.8), 0.4, true, P.endW); K.haloAt(bump(p, 0.42, 0.8) * 0.4, P.endW);
    }, [0.5, 0.32, 0.32]);

    // 14 ─ Exam paper: three answers get ticked, then a green circle is drawn round a big A+ that pops.
    F('exam', 'Exam paper', 'training', 'exam test grade score pass results assessment certification a plus', 'Passes', function (m) {
      var ink = gray('examInk'), kids = [M(rbox(0.42, 0.56, 0.012, 0.01), m.white, 'paper')], ticks = [];
      for (var i = 0; i < 3; i++) { kids.push(M(rbox(0.22, 0.016, 0.004, 0.006), ink, 'q' + i, [-0.06, 0.14 - i * 0.08, 0.007])); var t = label('\u2713', '#1FAA6E', 0.06, 0.06, 'tick' + i); t.position.set(0.12, 0.14 - i * 0.08, 0.008); ticks.push(t); kids.push(t); }
      var cp = []; for (var j = 0; j <= 28; j++) { var a = PI / 2 + j / 28 * PI * 2.1; cp.push([0.08 + Math.cos(a) * 0.1, -0.16 + Math.sin(a) * 0.07, 0.009]); }
      var cGeo = new H.T.TubeGeometry(curveOf(cp), 56, 0.007, 8, false); kids.push(M(cGeo, m.green, 'gradeCircle'));
      var grade = label('A+', '#1FAA6E', 0.16, 0.1, 'grade', 110); grade.position.set(0.08, -0.16, 0.01); kids.push(grade);
      var pp = grp('exam', kids, [0, 0.32, 0]); pp.rotation.x = -0.12;
      return { root: grp('examRoot', [pp]), ticks: ticks, cGeo: cGeo, grade: grade, pp: pp };
    }, function (p, P, K) {
      P.ticks.forEach(function (t, i) { var t0 = 0.12 + i * 0.07; show(t, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, t0, t0 + 0.07), 2.2)); });
      tubeOn(P.cGeo, 56, 8, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.io(seg(p, 0.32, 0.44)));
      show(P.grade, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 2.2));
      K.confettiAt(p, 0.44); K.sparkAt(p, 0.44, [0.08, 0.2, 0.05]); K.ringAt(seg(p, 0.43, 0.76), 0.45, true, [0.08, 0.16, 0.04]);
    }, [0.46, 0.32, 0.06]);

    // 15 ─ Level up: the XP bar fills, the rank badge flips round and gains a third chevron with a burst.
    F('levelup', 'Level up', 'training', 'level up xp rank promotion skill upgrade badge gamification streak', 'Levels up', function (m) {
      var chev = function (n, y, mat) { return M(extr(H.path([-0.1, 0, 0, 0.06, 0.1, 0, 0.1, -0.035, 0, 0.025, -0.1, -0.035]), 0.03, 0.008), mat, n, [0, y, -0.015]); };
      var c1 = chev('chevron1', -0.06, m.body), c2 = chev('chevron2', 0.0, m.body), c3 = chev('chevron3', 0.06, goldMat('newChevron'));
      var shield = M(rbox(0.28, 0.3, 0.03, 0.08), m.dark, 'badgePlate', [0, 0, -0.03]);
      var badge = grp('rankBadge', [shield, c1, c2, c3], [0, 0.46, 0]);
      var track = M(rbox(0.6, 0.07, 0.05, 0.035), m.dark, 'xpTrack', [0, 0.2, 0]);
      var fill = grp('xpFill', [M(rbox(0.56, 0.045, 0.055, 0.022), H.gloss(S.green, null, 'xp'), 'xpBar', [0.28, 0, 0])], [-0.28, 0.2, 0.002]);
      return { root: grp('levelup', [track, fill, badge]), badge: badge, c3: c3, fill: fill };
    }, function (p, P, K) {
      P.fill.scale.x = Math.max(0.02, p < 0.1 ? 1 - seg(p, 0, 0.08) : E.io(seg(p, 0.12, 0.36)));
      P.badge.rotation.y = PI * 2 * E.io(seg(p, 0.34, 0.5)); P.badge.position.y += 0.06 * H.arc(seg(p, 0.34, 0.5));
      show(P.c3, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 2.2));
      K.sparkAt(p, 0.42, [0, 0.56, 0.04]); K.confettiAt(p, 0.43); K.ringAt(seg(p, 0.4, 0.74), 0.5, true, [0, 0.46, 0.04]); K.haloAt(bump(p, 0.38, 0.74) * 0.6, [0, 0.46, 0.04]);
    }, [0.44, 0.36, 0.06]);

    // 16 ─ Skill tree: the nodes go dark, then unlock from the root up the branches and the top node turns gold.
    F('skilltree', 'Skill tree', 'training', 'skill tree unlock competencies growth path career development abilities', 'Unlocks', function (m, K, fin) {
      var pos = [[0, 0.04], [-0.14, 0.16], [0.14, 0.16], [-0.2, 0.3], [-0.06, 0.3], [0.14, 0.3], [0, 0.44]], links = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [4, 6], [5, 6]];
      var nm = [], nodes = pos.map(function (q, i) { var mm = i === 6 ? goldMat('mastery') : H.lamp(fin.glow, 0.05, 'skill' + i); nm.push(mm); return M(H.sph(i === 6 ? 0.045 : 0.035, 24, 16), mm, 'node' + i, [q[0], q[1], 0]); });
      var edges = links.map(function (l, i) { var a = pos[l[0]], b = pos[l[1]]; return M(H.tube([[a[0], a[1], -0.005], [b[0], b[1], -0.005]], 0.008, 6), m.dark, 'link' + i); });
      var plate = M(rbox(0.56, 0.6, 0.02, 0.05), m.white, 'plate', [0, 0.24, -0.03]);
      var t = grp('tree', [plate].concat(edges, nodes), [0, 0.1, 0]);
      return { root: grp('skilltree', [t]), nm: nm, nodes: nodes };
    }, function (p, P, K) {
      var order = [0, 1, 2, 1, 2, 2, 3];
      P.nm.forEach(function (mm, i) { var t0 = 0.12 + order[i] * 0.09, on = p < 0.1 ? 1 - seg(p, 0, 0.08) : seg(p, t0, t0 + 0.04); if (i < 6) mm.emissiveIntensity = 0.05 + 1.2 * on; P.nodes[i].scale.setScalar(0.7 + 0.3 * on + 0.3 * bump(p, t0, t0 + 0.08)); });
      K.sparkAt(p, 0.41, [0, 0.54, 0.04]); K.ringAt(seg(p, 0.4, 0.74), 0.4, true, [0, 0.54, 0.03]); K.haloAt(bump(p, 0.4, 0.76) * 0.7, [0, 0.54, 0.03]);
    }, [0.46, 0.34, 0.06]);

    // 17 ─ Filing cabinet: the middle drawer slides out with a bounce and a folder rises out of it, then files away.
    F('filecabinet', 'Filing cabinet', 'training', 'filing cabinet knowledge base documents archive records policy library', 'Finds the file', function (m) {
      var body = M(rbox(0.34, 0.58, 0.32, 0.03), m.body, 'cabinet', [0, 0.29, 0]);
      var drawer = function (n, y) { return grp(n, [M(rbox(0.3, 0.16, 0.3, 0.02), m.white, n + 'Front'), M(rbox(0.1, 0.022, 0.03, 0.008), m.accent, n + 'Handle', [0, 0.03, 0.16]), M(rbox(0.06, 0.03, 0.004, 0.004), m.dark, n + 'Label', [0, -0.03, 0.152])], [0, y, 0.012]); };
      var d1 = drawer('drawerTop', 0.47), d2 = drawer('drawerMid', 0.29), d3 = drawer('drawerLow', 0.11);
      var folder = grp('folder', [M(rbox(0.24, 0.17, 0.012, 0.01), m.amber, 'folderBody'), M(rbox(0.08, 0.03, 0.012, 0.008), m.amber, 'folderTab', [-0.06, 0.095, 0]), M(rbox(0.2, 0.14, 0.004, 0.004), m.white, 'sheet', [0, 0.01, 0.004])], [0, 0.29, 0.05]);
      return { root: grp('filecabinet', [body, d1, d2, d3, folder]), d2: d2, folder: folder };
    }, function (p, P, K) {
      var out = E.back(seg(p, 0.1, 0.3), 1.6) * (1 - E.io(seg(p, 0.82, 0.95)));
      P.d2.position.z += 0.2 * out;
      var rise = E.back(seg(p, 0.32, 0.46), 1.6) * (1 - E.in(seg(p, 0.72, 0.82)));
      P.folder.position.z += 0.2 * out; P.folder.position.y += 0.2 * rise; P.folder.visible = rise > 0.02; P.folder.rotation.z = 0.12 * wob(p, 0.46, 0.7, 3);
      K.sparkAt(p, 0.44, [0.1, 0.58, 0.26]); K.ringAt(seg(p, 0.32, 0.66), 0.45); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0, 0.5, 0.25]);
    }, [0.46, 0.32, 0.14]);

    // 18 ─ Bookshelf: one book tips out, slides forward glowing as the chosen resource, then slips back into place.
    F('bookshelf', 'Bookshelf', 'training', 'bookshelf library resources learning catalogue courses knowledge base', 'Picks a book', function (m, K, fin) {
      var frame = [M(rbox(0.62, 0.03, 0.22, 0.01), m.body, 'shelfTop', [0, 0.6, 0]), M(rbox(0.62, 0.03, 0.22, 0.01), m.body, 'shelfMid', [0, 0.3, 0]), M(rbox(0.62, 0.03, 0.22, 0.01), m.body, 'shelfBase', [0, 0.015, 0]), M(rbox(0.03, 0.6, 0.22, 0.01), m.body, 'sideL', [-0.3, 0.3, 0]), M(rbox(0.03, 0.6, 0.22, 0.01), m.body, 'sideR', [0.3, 0.3, 0]), M(rbox(0.6, 0.6, 0.01, 0.005), m.dark, 'backPanel', [0, 0.3, -0.105])];
      var mats = [m.blue, m.amber, m.white, m.green, m.dark, m.accent], books = [], x = -0.26, r = H.rng(13);
      for (var i = 0; i < 9; i++) { var w = 0.04 + r() * 0.025, h = 0.18 + r() * 0.08; books.push(M(rbox(w, h, 0.16, 0.006), mats[i % 6], 'book' + i, [x + w / 2, 0.03 + h / 2, 0])); x += w + 0.008; }
      var chosen = grp('chosen', [M(rbox(0.05, 0.25, 0.17, 0.008), H.lamp(fin.glow, 0.3, 'chosenGlow'), 'chosenBook')], [0.0, 0.45, 0]);
      var x2 = -0.26; for (var j = 0; j < 8; j++) { var w2 = 0.045 + r() * 0.02, h2 = 0.17 + r() * 0.08; if (j === 4) { x2 += 0.06; continue; } books.push(M(rbox(w2, h2, 0.16, 0.006), mats[(j + 2) % 6], 'bookUpper' + j, [x2 + w2 / 2, 0.315 + h2 / 2, 0])); x2 += w2 + 0.008; }
      chosen.position.x = -0.26 + 0.06 * 4 + 0.03;
      return { root: grp('bookshelf', frame.concat(books, [chosen])), chosen: chosen };
    }, function (p, P, K) {
      var tip = E.out(seg(p, 0.08, 0.2)) * (1 - seg(p, 0.2, 0.3)), out = E.back(seg(p, 0.2, 0.4), 1.4) * (1 - E.io(seg(p, 0.82, 0.96)));
      P.chosen.rotation.x = 0.35 * tip; P.chosen.position.z += 0.2 * out; P.chosen.position.y += 0.03 * out;
      P.chosen.children[0].material.emissiveIntensity = 0.3 + 1.2 * bump(p, 0.36, 0.8);
      K.haloAt(bump(p, 0.36, 0.8) * 0.7, [P.chosen.position.x, 0.46, 0.2]); K.sparkAt(p, 0.41, [P.chosen.position.x, 0.6, 0.22]); K.ringAt(seg(p, 0.4, 0.74), 0.5);
    }, [0.5, 0.32, 0.08]);

    // 19 ─ To-do list: the ticks clear, then each item is checked and struck through in turn until the list is done.
    F('checklist', 'To-do list', 'training', 'checklist steps tasks onboarding sop procedure process complete list', 'Completes', function (m) {
      var card = M(rbox(0.4, 0.5, 0.02, 0.04), m.white, 'card');
      var head = M(rbox(0.4, 0.07, 0.024, 0.04), m.body, 'header', [0, 0.215, 0]);
      var rows = [0, 1, 2, 3].map(function (i) { var y = 0.11 - i * 0.09; var box = M(rbox(0.05, 0.05, 0.01, 0.012), m.dark, 'box' + i, [-0.13, y, 0.012]); var tk = label('\u2713', '#1FAA6E', 0.06, 0.06, 'tick' + i); tk.position.set(-0.13, y, 0.019); var txt = M(rbox(0.2, 0.016, 0.004, 0.006), gray('itemInk' + i), 'item' + i, [0.04, y, 0.012]); var strike = M(rbox(0.21, 0.006, 0.004, 0.002), m.dark, 'strike' + i, [0.04, y, 0.016]); return { tk: tk, strike: strike, g: grp('row' + i, [box, tk, txt, strike]) }; });
      var c = grp('checklist', [card, head].concat(rows.map(function (r) { return r.g; })), [0, 0.32, 0]); c.rotation.x = -0.1;
      return { root: grp('checklistRoot', [c]), rows: rows, c: c };
    }, function (p, P, K) {
      P.rows.forEach(function (r, i) { var t0 = 0.12 + i * 0.075, k = p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, t0, t0 + 0.06), 2); show(r.tk, k); var s = p < 0.1 ? 1 - seg(p, 0, 0.06) : seg(p, t0 + 0.03, t0 + 0.08); r.strike.scale.x = Math.max(0.01, s); r.strike.visible = s > 0.01; });
      P.c.scale.setScalar(1 + 0.04 * bump(p, 0.4, 0.52));
      K.sparkAt(p, 0.41, [-0.13, 0.3, 0.05]); K.ringAt(seg(p, 0.4, 0.74), 0.45, true, [0, 0.32, 0.04]); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.32, 0.04]);
    }, [0.44, 0.32, 0.06]);

    // 20 ─ Goal: the ball rolls back to the spot, is struck into the net, which bulges, and confetti bursts.
    F('goal', 'Goal', 'training', 'goal target score objective okr achieve win kick sports milestone', 'Scores', function (m) {
      var post = function (n, a, b) { return M(H.tube([a, b], 0.014, 4), m.white, n); };
      var frame = [post('postL', [-0.3, 0, -0.1], [-0.3, 0.3, -0.1]), post('postR', [0.3, 0, -0.1], [0.3, 0.3, -0.1]), post('crossbar', [-0.3, 0.3, -0.1], [0.3, 0.3, -0.1]), post('backL', [-0.3, 0.3, -0.1], [-0.3, 0, -0.3]), post('backR', [0.3, 0.3, -0.1], [0.3, 0, -0.3])];
      var netM = H.gloss(0xC9CED6, { roughness: 0.5 }, 'net'), net = [];
      for (var i = 0; i <= 8; i++) net.push(M(H.tube([[-0.3 + i * 0.075, 0.3, -0.1], [-0.3 + i * 0.075, 0, -0.3]], 0.003, 2), netM, 'netV' + i));
      for (var j = 0; j <= 4; j++) { var y = j * 0.075, z = -0.3 + j * 0.05; net.push(M(H.tube([[-0.3, y, z], [0.3, y, z]], 0.003, 2), netM, 'netH' + j)); }
      var netG = grp('netG', net);
      var ball = grp('ball', [M(H.sph(0.06, 32, 22), m.white, 'ball')].concat([0, 1, 2, 3, 4].map(function (k) { var a = k * 1.25; return M(H.sph(0.02, 10, 8), m.dark, 'patch' + k, [Math.cos(a) * 0.05, Math.sin(a) * 0.03, Math.sin(a) * 0.04 + 0.02]); })), [0.05, 0.06, 0.26]);
      return { root: grp('goal', frame.concat([netG, ball])), ball: ball, netG: netG };
    }, function (p, P, K) {
      var back = E.io(seg(p, 0, 0.12)), shot = E.in(seg(p, 0.16, 0.34)), rest = E.io(seg(p, 0.6, 0.9));
      var kz = 0.26, gz = -0.2;
      var z = p < 0.14 ? 0.26 + 0.0 * back : p < 0.6 ? kz + (gz - kz) * shot : gz + (kz - gz) * rest;
      var x = p < 0.6 ? 0.05 - 0.15 * shot : -0.1 + 0.15 * rest, y = p < 0.6 ? 0.06 + 0.18 * H.arc(shot) : 0.06 + 0.05 * H.arc(rest);
      P.ball.position.set(x, y, z); P.ball.rotation.x = -(z - kz) * 12;
      P.netG.scale.z = 1 + 0.35 * bump(p, 0.33, 0.5); P.netG.position.z = -0.1 * bump(p, 0.33, 0.5);
      K.confettiAt(p, 0.35); K.ringAt(seg(p, 0.34, 0.7), 0.5); K.sparkAt(p, 0.34, [-0.1, 0.2, -0.2]); K.shadowAt(y - 0.06);
    }, [0.5, 0.16, 0.2]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
