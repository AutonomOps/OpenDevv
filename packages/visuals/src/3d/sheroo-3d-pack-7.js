/* Sheroo 3D · pack 7 of 8 · Internal communications and people · 20 hand-built models for Agentic video.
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
    var pawn = function (n, mat, skin) { return grp(n, [M(H.lathe([0, 0, 0.07, 0, 0.075, 0.015, 0.05, 0.04, 0.04, 0.13, 0.055, 0.15, 0, 0.16], 32), mat, n + 'Body'), M(H.sph(0.048, 24, 16), skin || mat, n + 'Head', [0, 0.2, 0])]); };
    var label = function (txt, col, pw, ph, n, size) { return H.label(txt, { pw: pw || 0.1, ph: ph || 0.1, size: size || 100, w: 192, h: 192, color: col || '#16181F', name: n || 'label' }); };

    // 1 ─ Stage: the curtains close, sweep open with a bounce, the spotlight snaps on and the mic stand rises.
    F('stage', 'Stage', 'comms', 'stage town hall all hands keynote event announcement show spotlight', 'Opens', function (m) {
      var floor = M(rbox(0.8, 0.08, 0.36, 0.02), m.dark, 'platform', [0, 0.04, 0]);
      var curtain = function (n, side) { var pleats = []; for (var i = 0; i < 5; i++) pleats.push(M(H.cyl(0.04, 0.04, 0.5, 16), m.body, n + 'Pleat' + i, [side * (0.03 + i * 0.07), 0.25, 0])); return grp(n, pleats, [side * -0.38 + 0.0, 0.08, -0.12]); };
      var L = curtain('curtainL', 1), R = curtain('curtainR', -1);
      L.position.x = -0.38; R.position.x = 0.38;
      var valance = M(rbox(0.82, 0.08, 0.06, 0.02), m.body, 'valance', [0, 0.62, -0.12]);
      var beamM = H.flat(0xFFF1CF, { transparent: true, opacity: 0, depthWrite: false }, 'spotBeam');
      var beam = M(new H.T.ConeGeometry(0.16, 0.52, 32, 1, true), beamM, 'spotlight', [0, 0.34, 0.02]);
      var mic = grp('micStand', [M(H.cyl(0.006, 0.006, 0.22, 8), m.satin, 'micPole', [0, 0.11, 0]), M(H.capsule(0.018, 0.03, 12), m.dark, 'mic', [0, 0.24, 0]), M(H.cyl(0.04, 0.04, 0.01, 20), m.dark, 'micBase', [0, 0.005, 0])], [0, 0.08, 0.06]);
      return { root: grp('stage', [floor, L, R, valance, beam, mic]), L: L, R: R, beamM: beamM, mic: mic };
    }, function (p, P, K) {
      var shut = p < 0.14 ? E.io(seg(p, 0, 0.12)) : 1 - E.back(seg(p, 0.16, 0.38), 1.2);
      P.L.scale.x = 1 + 1.25 * shut; P.R.scale.x = 1 + 1.25 * shut;
      var on = p < 0.14 ? 1 - seg(p, 0, 0.06) : seg(p, 0.36, 0.4); P.beamM.opacity = 0.4 * on + 0.2 * bump(p, 0.38, 0.55);
      show(P.mic, p < 0.14 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.38, 0.5), 1.8));
      K.haloAt(on * 0.5 + bump(p, 0.38, 0.6) * 0.4, [0, 0.2, 0.05]); K.ringAt(seg(p, 0.38, 0.72), 0.45); K.sparkAt(p, 0.39, [0, 0.5, 0.05]);
    }, [0.52, 0.34, 0.08]);

    // 2 ─ Mailbox: the door drops open, a letter flies in, the door slams and the flag swings up.
    F('mailbox', 'Mailbox', 'comms', 'mailbox mail newsletter post letter delivered message update inbox', 'You have mail', function (m) {
      var sh = new H.T.Shape(); sh.moveTo(-0.11, 0); sh.lineTo(0.11, 0); sh.lineTo(0.11, 0.12); sh.absarc(0, 0.12, 0.11, 0, PI, false); sh.lineTo(-0.11, 0);
      var g = extr(sh, 0.36, 0.01); g.translate(0, 0, -0.18);
      var box = M(g, m.body, 'mailboxBody');
      var door = grp('doorHinge', [M(extr(sh, 0.012, 0.004), m.white, 'door', [0, 0, 0]), M(rbox(0.04, 0.02, 0.02, 0.006), m.dark, 'doorLatch', [0, 0.18, 0.016])], [0, 0, 0.195]);
      var flag = grp('flagPivot', [M(rbox(0.012, 0.16, 0.012, 0.004), m.dark, 'flagArm', [0, 0.08, 0]), M(rbox(0.08, 0.05, 0.008, 0.006), m.amber, 'flag', [0.035, 0.14, 0])], [0.125, 0.1, 0.05]);
      var post = M(rbox(0.06, 0.32, 0.06, 0.01), m.dark, 'post', [0, -0.16, 0]);
      var mb = grp('mailbox', [box, door, flag, post], [0, 0.33, 0]); mb.rotation.y = 0.5;
      var letter = M(rbox(0.16, 0.1, 0.008, 0.008), m.white, 'letter', [0, 0.42, 0.5]);
      return { root: grp('mailboxRoot', [mb, letter]), door: door, flag: flag, letter: letter, mb: mb };
    }, function (p, P, K) {
      var open = E.out(seg(p, 0.08, 0.22)) * (1 - E.in(seg(p, 0.32, 0.36)));
      P.door.rotation.x = 1.5 * open;
      var k = E.io(seg(p, 0.12, 0.32)); P.letter.position.z -= 0.36 * k; P.letter.position.x += 0.2 * k; P.letter.rotation.y = 0.5 * k; P.letter.visible = p > 0.1 && p < 0.33;
      P.flag.rotation.z = p < 0.12 ? -(PI / 2) * E.io(seg(p, 0, 0.1)) : -(PI / 2) * (1 - E.back(seg(p, 0.38, 0.52), 1.8));
      H.sq(P.mb, 1 - 0.04 * bump(p, 0.35, 0.42));
      K.ringAt(seg(p, 0.36, 0.7), 0.45); K.sparkAt(p, 0.4, [0.1, 0.56, 0.12]); K.haloAt(bump(p, 0.38, 0.7) * 0.4, [0, 0.4, 0.1]);
    }, [0.46, 0.3, 0.1]);

    // 3 ─ Cork board: a new note flies in and is pinned, and the notes around it flutter in the breeze.
    F('corkboard', 'Cork board', 'comms', 'cork board notice announcements pinned notes update bulletin team news', 'Gets pinned', function (m) {
      var cork = M(rbox(0.66, 0.46, 0.03, 0.02), H.matte(0xC9A27A, 0.92, 'cork'), 'cork');
      var frame = M(rbox(0.7, 0.5, 0.025, 0.03), m.body, 'frame', [0, 0, -0.01]);
      var note = function (n, x, y, c, rz) { return grp(n, [M(rbox(0.14, 0.14, 0.006, 0.004), H.gloss(c, { roughness: 0.6, clearcoat: 0 }, n + 'Paper'), n + 'Paper'), M(H.sph(0.012, 12, 8), m.red, n + 'Pin', [0, 0.05, 0.012]), M(rbox(0.08, 0.012, 0.004, 0.004), gray(n + 'Ink'), n + 'Line', [0, -0.01, 0.005])], [x, y, 0.02]).rotateZ(rz); };
      var notes = [note('noteA', -0.2, 0.08, 0xFFE58A, 0.08), note('noteB', 0.0, 0.1, 0xFBD3E6, -0.06), note('noteC', -0.12, -0.12, 0xCFE3FF, -0.1)];
      var fresh = note('noteNew', 0.18, -0.08, 0xD6F5E3, 0.06);
      var b = grp('board', [frame, cork, fresh].concat(notes), [0, 0.32, 0]);
      return { root: grp('corkboard', [b]), notes: notes, fresh: fresh };
    }, function (p, P, K) {
      var k = p < 0.1 ? 1 - E.io(seg(p, 0, 0.08)) : E.io(seg(p, 0.12, 0.36));
      P.fresh.position.x += 0.35 * (1 - k); P.fresh.position.y += 0.25 * (1 - k); P.fresh.position.z += 0.2 * (1 - k) + 0.02 * bump(p, 0.34, 0.4); P.fresh.rotation.z += 1.2 * (1 - k); P.fresh.visible = k > 0.02;
      P.notes.forEach(function (n, i) { n.rotation.x = 0.25 * wob(p, 0.36 + i * 0.03, 0.8, 3); });
      K.sparkAt(p, 0.37, [0.18, 0.29, 0.05]); K.ringAt(seg(p, 0.36, 0.7), 0.4, true, [0.18, 0.24, 0.04]);
    }, [0.46, 0.32, 0.06]);

    // 4 ─ Video call: the tiles pop in one by one, the speaker's tile lights up green and sound ripples out.
    F('videocall', 'Video call', 'comms', 'video call meeting remote team zoom conference grid standup', 'Joins', function (m) {
      var colours = [m.body, m.blue, m.amber, m.green], tiles = [], rimM = H.lamp(S.green, 0.6, 'speakingRim');
      for (var i = 0; i < 4; i++) { var x = i % 2 ? 0.15 : -0.15, y = i < 2 ? 0.1 : -0.1; tiles.push(grp('tile' + i, [M(rbox(0.28, 0.18, 0.03, 0.03), m.dark, 'tileBg' + i), M(H.sph(0.035, 20, 14), colours[i], 'head' + i, [0, 0.015, 0.02]), M(H.sph(0.05, 20, 14), colours[i], 'shoulders' + i, [0, -0.06, 0.012], null, [1.2, 0.6, 0.4])], [x, y, 0])); }
      var rim = M(H.tor(0.13, 0.008, null, 6, 4), rimM, 'speakerRim', [-0.15, 0.1, 0.018], [0, 0, PI / 4]); rim.scale.set(1.08, 0.7, 1);
      var bar = M(rbox(0.3, 0.05, 0.03, 0.025), m.white, 'controls', [0, -0.24, 0]);
      var redDot = M(H.sph(0.014, 10, 8), m.red, 'leave', [0.08, -0.24, 0.018]);
      var g = grp('call', tiles.concat([rim, bar, redDot]), [0, 0.34, 0]);
      return { root: grp('videocall', [g]), tiles: tiles, rimM: rimM, rim: rim };
    }, function (p, P, K) {
      P.tiles.forEach(function (t, i) { var t0 = 0.1 + i * 0.05; show(t, p < 0.08 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, t0, t0 + 0.1), 1.8)); });
      var talk = p > 0.34 ? 0.6 + 0.4 * Math.abs(Math.sin(p * 40)) : p < 0.06 ? 1 : 0; P.rimM.emissiveIntensity = 0.05 + 1.2 * talk; P.rim.visible = talk > 0.05;
      K.ringAt(seg(p, 0.36, 0.72), 0.4, true, [-0.15, 0.44, 0.04]); K.haloAt(bump(p, 0.34, 0.7) * 0.5, [-0.15, 0.44, 0.03]); K.sparkAt(p, 0.36, [-0.06, 0.5, 0.04]);
    }, [0.46, 0.33, 0.06]);

    // 5 ─ Office building: the lights go out, then come on floor by floor from the lobby to the top and the beacon blinks.
    F('office', 'Office building', 'comms', 'office building company hq workplace business corporate team floor', 'Lights up', function (m, K, fin) {
      var tower = M(rbox(0.3, 0.62, 0.24, 0.02), m.white, 'tower', [0, 0.31, 0]);
      var floors = [], fm = [];
      for (var f = 0; f < 6; f++) { var mm = H.lamp(0xFFE7B8, 0.9, 'floor' + f); fm.push(mm); for (var w = 0; w < 3; w++) floors.push(M(rbox(0.06, 0.05, 0.01, 0.006), mm, 'window' + f + w, [-0.08 + w * 0.08, 0.14 + f * 0.08, 0.121])); }
      var door = M(rbox(0.08, 0.09, 0.012, 0.01), m.dark, 'entrance', [0, 0.045, 0.121]);
      var canopy = M(rbox(0.16, 0.012, 0.06, 0.004), m.body, 'canopy', [0, 0.095, 0.14]);
      var roof = M(rbox(0.32, 0.03, 0.26, 0.01), m.body, 'roof', [0, 0.635, 0]);
      var mast = M(H.cyl(0.005, 0.005, 0.12, 8), m.satin, 'mast', [0.08, 0.71, 0]);
      var beaconM = H.lamp(fin.glow, 0.6, 'beacon'), beacon = M(H.sph(0.014, 10, 8), beaconM, 'beacon', [0.08, 0.775, 0]);
      var annex = M(rbox(0.18, 0.26, 0.2, 0.02), m.body, 'annex', [0.24, 0.13, -0.02]);
      return { root: grp('office', [tower, door, canopy, roof, mast, beacon, annex].concat(floors)), fm: fm, beaconM: beaconM };
    }, function (p, P, K) {
      P.fm.forEach(function (mm, f) { var t0 = 0.12 + f * 0.045; mm.emissiveIntensity = 0.03 + 0.9 * (p < 0.1 ? 1 - seg(p, 0, 0.06) : seg(p, t0, t0 + 0.03)); });
      P.beaconM.emissiveIntensity = 0.2 + 1.4 * bump(p, 0.4, 0.5) + 0.6 * (p > 0.5 ? (Math.floor(p * 6) % 2) : 0);
      K.haloAt(bump(p, 0.38, 0.8) * 0.6, [0, 0.4, 0.12]); K.sparkAt(p, 0.42, [0.08, 0.78, 0]); K.ringAt(seg(p, 0.4, 0.74), 0.5);
    }, [0.5, 0.4, 0.08]);

    // 6 ─ Office chair: it sinks on its gas lift, spins a full turn, bobs back up and settles facing front.
    F('chair', 'Office chair', 'comms', 'chair office desk seat welcome new hire join team workspace', 'Spins', function (m) {
      var seat = M(rbox(0.3, 0.06, 0.28, 0.04), m.body, 'seat', [0, 0.28, 0]);
      var back = M(rbox(0.28, 0.3, 0.05, 0.08), m.body, 'backrest', [0, 0.47, -0.13], [-0.1, 0, 0]);
      var post = M(H.cyl(0.014, 0.014, 0.12, 10), m.satin, 'backPost', [0, 0.33, -0.13]);
      var arms = [-1, 1].map(function (s, i) { return M(rbox(0.03, 0.1, 0.16, 0.012), m.dark, 'arm' + i, [s * 0.16, 0.33, 0]); });
      var top = grp('chairTop', [seat, back, post].concat(arms));
      var lift = M(H.cyl(0.024, 0.03, 0.18, 16), m.satin, 'gasLift', [0, 0.16, 0]);
      var legs = [], wheels = [];
      for (var i = 0; i < 5; i++) { var a = i * PI * 2 / 5; legs.push(M(rbox(0.2, 0.025, 0.035, 0.01), m.dark, 'leg' + i, [Math.cos(a) * 0.1, 0.06, Math.sin(a) * 0.1], [0, -a, 0])); wheels.push(M(H.sph(0.025, 12, 8), m.dark, 'caster' + i, [Math.cos(a) * 0.2, 0.025, Math.sin(a) * 0.2])); }
      return { root: grp('chair', [top, lift].concat(legs, wheels)), top: top };
    }, function (p, P, K) {
      P.top.position.y -= 0.05 * bump(p, 0.02, 0.18);
      P.top.rotation.y = PI * 2 * E.io(seg(p, 0.12, 0.4));
      P.top.position.y += 0.03 * bump(p, 0.4, 0.5); H.sq(P.top, 1 - 0.05 * bump(p, 0.5, 0.58));
      K.puffAt(p, 0.42); K.ringAt(seg(p, 0.4, 0.74), 0.45); K.sparkAt(p, 0.41, [0.14, 0.6, 0]);
    }, [0.46, 0.3, 0.12]);

    // 7 ─ ID badge: it swings out on its lanyard, flips over, and a green light says access granted.
    F('idbadge', 'ID badge', 'comms', 'id badge access employee pass onboarding security welcome new starter', 'Access granted', function (m) {
      var card = M(rbox(0.22, 0.32, 0.01, 0.02), m.white, 'badgeCard');
      var photo = M(rbox(0.1, 0.11, 0.012, 0.01), m.body, 'photo', [0, 0.05, 0.001]);
      var lines = [0, 1].map(function (i) { return M(rbox(0.14 - i * 0.04, 0.016, 0.012, 0.006), gray('nameInk' + i), 'name' + i, [0, -0.06 - i * 0.035, 0.001]); });
      var clip = M(rbox(0.06, 0.04, 0.02, 0.008), m.accent, 'clip', [0, 0.17, 0]);
      var okM = H.lamp(S.green, 0.1, 'accessLight'), ok = M(H.sph(0.014, 10, 8), okM, 'accessLed', [0.08, -0.13, 0.008]);
      var badge = grp('badge', [card, photo, clip, ok].concat(lines), [0, -0.2, 0]);
      var swing = grp('lanyardPivot', [badge, M(H.tube([[0, 0, 0], [-0.04, -0.08, 0], [0, -0.18, 0]], 0.008, 16), m.body, 'strap')], [0, 0.62, 0]);
      return { root: grp('idbadge', [swing]), swing: swing, badge: badge, okM: okM };
    }, function (p, P, K) {
      P.swing.rotation.z = 0.45 * E.out(seg(p, 0.02, 0.16)) * (1 - seg(p, 0.16, 0.3)) + 0.18 * wob(p, 0.3, 0.8, 3);
      P.badge.rotation.y = PI * 2 * E.io(seg(p, 0.16, 0.36));
      P.okM.emissiveIntensity = 0.1 + 1.5 * (p < 0.08 ? 1 - seg(p, 0, 0.05) : seg(p, 0.36, 0.4));
      K.ringAt(seg(p, 0.36, 0.7), 0.35, true, [0.08, 0.29, 0.03]); K.sparkAt(p, 0.37, [0.08, 0.3, 0.04]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0.08, 0.29, 0.03]);
    }, [0.44, 0.38, 0.04]);

    // 8 ─ Team: three teammates hop in a wave, lean in together and a star pops above the huddle.
    F('team', 'Team', 'comms', 'team people group colleagues together collaboration culture squad crew', 'Huddles', function (m) {
      var A = pawn('personA', m.blue), B = pawn('personB', m.body), C = pawn('personC', m.amber);
      A.position.set(-0.17, 0, 0.02); B.position.set(0, 0, -0.04); C.position.set(0.17, 0, 0.02); B.scale.setScalar(1.12);
      var sh = new H.T.Shape(); for (var i = 0; i < 10; i++) { var a = i * PI / 5 + PI / 2, r = i % 2 ? 0.02 : 0.05; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      var star = M(extr(sh, 0.012, 0.005), goldMat('teamStar'), 'star', [0, 0.36, 0]);
      return { root: grp('team', [A, B, C, star]), ppl: [A, B, C], star: star };
    }, function (p, P, K) {
      P.ppl.forEach(function (o, i) { var t0 = 0.08 + i * 0.07, h = H.arc(seg(p, t0, t0 + 0.14)); o.position.y = 0.1 * h; var lean = E.back(seg(p, 0.34, 0.46), 1.5) * (1 - E.io(seg(p, 0.82, 0.95))); o.rotation.z = (i - 1) * -0.25 * lean; o.position.x = (i - 1) * 0.17 * (1 - 0.25 * lean); });
      show(P.star, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 2)); P.star.rotation.y = p * 4;
      K.sparkAt(p, 0.41, [0, 0.4, 0]); K.ringAt(seg(p, 0.38, 0.72), 0.5); K.haloAt(bump(p, 0.38, 0.74) * 0.6, [0, 0.3, 0]);
    }, [0.42, 0.18, 0.1]);

    // 9 ─ Org chart: the reporting lines grow down from the top, each box pops in, and a green new-hire box joins last.
    F('orgchart', 'Org chart', 'comms', 'org chart structure reporting team hierarchy new hire roles managers', 'Grows', function (m) {
      var box = function (n, mat, x, y) { return grp(n, [M(rbox(0.14, 0.08, 0.03, 0.025), mat, n + 'Box'), M(H.sph(0.016, 10, 8), m.white, n + 'Avatar', [-0.04, 0, 0.018]), M(rbox(0.05, 0.012, 0.004, 0.004), m.white, n + 'Name', [0.025, 0, 0.018])], [x, y, 0]); };
      var top = box('lead', m.body, 0, 0.18), mids = [box('mgrA', m.dark, -0.2, 0.02), box('mgrB', m.dark, 0, 0.02), box('mgrC', m.dark, 0.2, 0.02)], hire = box('newHire', m.green, 0.2, -0.14);
      var pts = [[[0, 0.14, -0.005], [0, 0.09, -0.005], [-0.2, 0.09, -0.005], [-0.2, 0.06, -0.005]], [[0, 0.14, -0.005], [0, 0.06, -0.005]], [[0, 0.14, -0.005], [0, 0.09, -0.005], [0.2, 0.09, -0.005], [0.2, 0.06, -0.005]], [[0.2, -0.02, -0.005], [0.2, -0.1, -0.005]]];
      var lines = pts.map(function (q, i) { var c = new H.T.CurvePath(); for (var j = 0; j < q.length - 1; j++) c.add(new H.T.LineCurve3(V3(q[j]), V3(q[j + 1]))); var geo = new H.T.TubeGeometry(c, 24, 0.006, 6, false); return { mesh: M(geo, m.satin, 'line' + i), geo: geo }; });
      var kids = [top, hire].concat(mids); lines.forEach(function (l) { kids.push(l.mesh); });
      var g = grp('org', kids, [0, 0.3, 0]);
      return { root: grp('orgchart', [g]), lines: lines, mids: mids, hire: hire };
    }, function (p, P, K) {
      P.lines.forEach(function (l, i) { var t0 = i < 3 ? 0.12 : 0.32, k = p < 0.08 ? 1 - seg(p, 0, 0.06) : seg(p, t0, t0 + 0.1); tubeOn(l.geo, 24, 6, k); });
      P.mids.forEach(function (b, i) { show(b, p < 0.08 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.2 + i * 0.03, 0.3 + i * 0.03), 1.8)); });
      show(P.hire, p < 0.08 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 2));
      K.sparkAt(p, 0.42, [0.2, 0.2, 0.04]); K.ringAt(seg(p, 0.4, 0.74), 0.4, true, [0.2, 0.16, 0.03]); K.haloAt(bump(p, 0.4, 0.74) * 0.5, [0.2, 0.16, 0.03]);
    }, [0.44, 0.32, 0.06]);

    // 10 ─ Meeting: speech bubbles pop left and right around the table, then a big green check: decision made.
    F('meeting', 'Meeting', 'comms', 'meeting discussion decision agree sync standup room table align', 'Decides', function (m) {
      var table = grp('table', [M(H.cyl(0.22, 0.22, 0.03, 48), m.white, 'tableTop', [0, 0.18, 0]), M(H.cyl(0.03, 0.04, 0.17, 16), m.satin, 'tableStem', [0, 0.085, 0]), M(H.cyl(0.1, 0.1, 0.012, 32), m.satin, 'tableFoot', [0, 0.006, 0])]);
      var seats = [0, 1, 2, 3].map(function (i) { var a = i * PI / 2 + PI / 4; return M(rbox(0.1, 0.1, 0.1, 0.03), [m.body, m.blue, m.amber, m.dark][i], 'seat' + i, [Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3]); });
      var bub = function (n, x, z, s) { return grp(n, [M(rbox(0.12, 0.08, 0.03, 0.035), m.white, n + 'Body'), M(H.ext(H.path([-0.02, 0, 0.02, 0, -0.03, -0.035]), 0.02, 0.004), m.white, n + 'Tail', [-0.02, -0.04, -0.01])], [x, 0.38, z]).rotateY(s); };
      var b1 = bub('bubbleL', -0.2, 0.05, 0.4), b2 = bub('bubbleR', 0.2, 0.05, -0.4);
      var okT = label('\u2713', '#FFFFFF', 0.12, 0.12, 'decisionTick'); okT.position.z = 0.022;
      var ok = grp('decision', [M(H.cyl(0.08, 0.08, 0.03, 36), m.green, 'decisionDisc', null, [PI / 2, 0, 0]), okT], [0, 0.42, 0.02]);
      return { root: grp('meeting', [table, b1, b2, ok].concat(seats)), b1: b1, b2: b2, ok: ok };
    }, function (p, P, K) {
      show(P.b1, p < 0.1 ? 0 : E.back(seg(p, 0.12, 0.22), 2) * (1 - seg(p, 0.34, 0.4)));
      show(P.b2, p < 0.1 ? 0 : E.back(seg(p, 0.22, 0.32), 2) * (1 - seg(p, 0.36, 0.42)));
      show(P.ok, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 2.2));
      K.confettiAt(p, 0.42); K.ringAt(seg(p, 0.4, 0.74), 0.5); K.sparkAt(p, 0.42, [0, 0.5, 0.04]);
    }, [0.46, 0.22, 0.2]);

    // 11 ─ Poll: a ballot card drops into the box, the result bars grow and the leading bar turns gold.
    F('poll', 'Poll', 'comms', 'poll vote survey feedback opinion results pulse engagement employees', 'Counts the vote', function (m) {
      var box = M(rbox(0.3, 0.26, 0.22, 0.03), m.white, 'ballotBox', [0, 0.13, 0]);
      var band = M(rbox(0.302, 0.05, 0.222, 0.01), m.body, 'band', [0, 0.17, 0]);
      var slot = M(rbox(0.14, 0.006, 0.02, 0.003), m.dark, 'slot', [0, 0.262, 0]);
      var card = M(rbox(0.12, 0.08, 0.006, 0.008), m.body, 'ballot', [0, 0.42, 0]);
      var bars = [[m.blue, 0.5], [goldMat('leading'), 1], [m.amber, 0.35]].map(function (b, i) { var g = grp('resultPivot' + i, [M(rbox(0.06, 0.16, 0.04, 0.012), b[0], 'result' + i, [0, 0.08, 0])], [-0.09 + i * 0.09, 0.27, -0.08]); g.userData.h = b[1]; return g; });
      return { root: grp('poll', [box, band, slot, card].concat(bars)), card: card, bars: bars, box: box };
    }, function (p, P, K) {
      var k = E.in(seg(p, 0.12, 0.34)); P.card.position.y -= 0.17 * k; P.card.rotation.y = 0.6 * (1 - k); P.card.visible = p > 0.1 && p < 0.34;
      H.sq(P.box, 1 - 0.04 * bump(p, 0.33, 0.4));
      P.bars.forEach(function (b, i) { b.scale.y = Math.max(0.02, b.userData.h * (p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.36 + i * 0.03, 0.48 + i * 0.03), 1.5))); });
      K.sparkAt(p, 0.5, [0, 0.46, -0.08]); K.ringAt(seg(p, 0.34, 0.68), 0.45); K.haloAt(bump(p, 0.44, 0.76) * 0.5, [0, 0.38, -0.08]);
    }, [0.44, 0.22, 0.12]);

    // 12 ─ Smiley: it blinks with a straight face, then breaks into a big grin, cheeks blush and it hops.
    F('smiley', 'Smiley', 'comms', 'smiley happy emoji satisfaction culture mood feedback positive smile', 'Smiles', function (m) {
      var face = M(H.sph(0.2, 48, 32), H.gloss(0xFFC93C, null, 'faceYellow'), 'face');
      var eyes = [-0.065, 0.065].map(function (x, i) { return M(H.capsule(0.018, 0.03, 12), m.dark, 'eye' + i, [x, 0.05, 0.183]); });
      var flat = M(rbox(0.1, 0.016, 0.02, 0.008), m.dark, 'flatMouth', [0, -0.06, 0.19]);
      var smile = M(H.tor(0.08, 0.016, PI, 10, 32), m.dark, 'smile', [0, -0.02, 0.172], [0, 0, PI]);
      var cheeks = [-0.12, 0.12].map(function (x, i) { return M(H.sph(0.035, 16, 12), H.gloss(0xFF8FB3, { roughness: 0.4 }, 'blush'), 'cheek' + i, [x, -0.04, 0.155], null, [1, 0.6, 0.4]); });
      var g = grp('smiley', [face, flat, smile].concat(eyes, cheeks), [0, 0.22, 0]);
      return { root: grp('smileyRoot', [g]), g: g, eyes: eyes, flat: flat, smile: smile, cheeks: cheeks };
    }, function (p, P, K) {
      var blink = bump(p, 0.18, 0.24); P.eyes.forEach(function (e) { e.scale.y = Math.max(0.12, 1 - blink); });
      var grin = p < 0.12 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.32, 0.44), 1.8);
      show(P.smile, grin); P.flat.visible = grin < 0.5; P.cheeks.forEach(function (c) { c.scale.set(Math.max(0.01, grin), 0.6 * Math.max(0.01, grin), 0.4); });
      P.g.position.y += 0.08 * H.arc(seg(p, 0.36, 0.52)); H.sq(P.g, 1 - 0.06 * bump(p, 0.51, 0.58));
      K.sparkAt(p, 0.4, [0.15, 0.4, 0.1]); K.ringAt(seg(p, 0.36, 0.7), 0.45); K.shadowAt(0.08 * H.arc(seg(p, 0.36, 0.52)));
    }, [0.42, 0.22, 0.06]);

    // 13 ─ Party hat: it crouches, springs up spinning, the pompom lags behind and confetti bursts as it lands.
    F('partyhat', 'Party hat', 'comms', 'party hat celebrate milestone anniversary birthday win team celebration', 'Celebrates', function (m) {
      var cone = M(H.cone(0.15, 0.42, 48), m.body, 'cone', [0, 0.21, 0]);
      var stripes = [0.08, 0.18, 0.28].map(function (y, i) { var r = 0.15 * (1 - y / 0.42); return M(H.tor(r + 0.002, 0.012, null, 8, 48), m.white, 'stripe' + i, [0, y, 0], [PI / 2, 0, 0]); });
      var pom = M(H.sph(0.045, 20, 14), m.white, 'pompom');
      var pomG = grp('pomG', [pom], [0, 0.43, 0]);
      var hat = grp('hat', [cone, pomG].concat(stripes));
      return { root: grp('partyhat', [hat]), hat: hat, pomG: pomG };
    }, function (p, P, K) {
      var crouch = bump(p, 0.02, 0.16), air = seg(p, 0.16, 0.38);
      H.sq(P.hat, 1 - 0.12 * crouch - 0.1 * bump(p, 0.37, 0.44)); P.hat.position.y += 0.14 * H.arc(air); P.hat.rotation.y = PI * 2 * E.io(air);
      P.pomG.position.x = 0.04 * wob(p, 0.2, 0.7, 3); P.pomG.position.y += -0.02 * bump(p, 0.36, 0.46);
      K.confettiAt(p, 0.38); K.sparkAt(p, 0.38, [0, 0.46, 0]); K.ringAt(seg(p, 0.38, 0.72), 0.45); K.shadowAt(0.14 * H.arc(air));
    }, [0.42, 0.24, 0.1]);

    // 14 ─ Cake: the candles go out, light one by one, flare together with sparkles and settle into a flicker.
    F('cake', 'Cake', 'comms', 'cake celebrate anniversary birthday milestone party work anniversary treat', 'Lights up', function (m) {
      var tier1 = M(H.cyl(0.22, 0.22, 0.12, 56), m.body, 'tierLow', [0, 0.06, 0]), ic1 = M(H.cyl(0.225, 0.225, 0.025, 56), m.white, 'icingLow', [0, 0.12, 0]);
      var tier2 = M(H.cyl(0.15, 0.15, 0.1, 48), m.body, 'tierTop', [0, 0.18, 0]), ic2 = M(H.cyl(0.155, 0.155, 0.022, 48), m.white, 'icingTop', [0, 0.23, 0]);
      var drips = []; for (var i = 0; i < 12; i++) { var a = i / 12 * PI * 2; drips.push(M(H.sph(0.018, 10, 8), m.white, 'drip' + i, [Math.cos(a) * 0.222, 0.105, Math.sin(a) * 0.222], null, [1, 1.4, 1])); }
      var flames = [], fms = [];
      [-0.06, 0, 0.06].forEach(function (x, i) { var fm = H.lamp(0xFFB43A, 1.2, 'flame' + i); fms.push(fm); drips.push(M(H.cyl(0.01, 0.01, 0.08, 10), [m.blue, m.amber, m.green][i], 'candle' + i, [x, 0.28, i === 1 ? -0.02 : 0.02])); flames.push(M(H.sph(0.016, 12, 10), fm, 'flame' + i, [x, 0.335, i === 1 ? -0.02 : 0.02], null, [0.7, 1.3, 0.7])); });
      return { root: grp('cake', [tier1, ic1, tier2, ic2].concat(drips, flames)), flames: flames, fms: fms };
    }, function (p, P, K, t) {
      P.flames.forEach(function (f, i) { var t0 = 0.14 + i * 0.07, on = p < 0.1 ? 1 - seg(p, 0, 0.06) : seg(p, t0, t0 + 0.04), flare = bump(p, 0.36, 0.5); P.fms[i].emissiveIntensity = 0.02 + on * (1.2 + 1.2 * flare + 0.15 * Math.sin((t || 0) * 9 + i * 2)); f.visible = on > 0.02; f.scale.set(0.7 * on, (1.3 + 0.6 * flare) * on, 0.7 * on); });
      K.sparkAt(p, 0.38, [0, 0.4, 0]); K.haloAt(bump(p, 0.36, 0.7) * 0.6 + 0.2 * seg(p, 0.3, 0.4), [0, 0.34, 0]); K.ringAt(seg(p, 0.38, 0.72), 0.5);
    }, [0.42, 0.18, 0.18]);

    // 15 ─ Satellite dish: it swings round to search, locks on with a jolt and a signal ring pulses from the feed.
    F('dish', 'Satellite dish', 'comms', 'satellite dish signal broadcast reach connect global channel transmission', 'Locks on', function (m) {
      var dish = M(H.lathe([0, 0, 0.06, 0.004, 0.12, 0.016, 0.18, 0.036, 0.22, 0.056, 0.225, 0.064, 0, 0.064], 48), m.white, 'dish', null, [PI / 2, 0, 0]);
      var dishG = grp('dishHead', [dish, M(H.tube([[0, 0.18, 0.06], [0, 0.0, 0.22]], 0.006, 6), m.satin, 'armTop'), M(H.tube([[0, -0.18, 0.06], [0, 0.0, 0.22]], 0.006, 6), m.satin, 'armBottom'), M(H.cyl(0.022, 0.018, 0.06, 16), m.dark, 'feedHorn', [0, 0, 0.24], [PI / 2, 0, 0])], [0, 0.4, 0]);
      dishG.rotation.x = -0.6;
      var yoke = grp('yoke', [dishG, M(H.cyl(0.02, 0.02, 0.1, 12), m.satin, 'yokeArm', [0, 0.35, -0.02])]);
      var pole = M(H.cyl(0.025, 0.03, 0.3, 16), m.dark, 'pole', [0, 0.15, 0]), base = M(H.cyl(0.1, 0.12, 0.03, 32), m.body, 'base', [0, 0.015, 0]);
      var ledM = H.lamp(S.green, 1.2, 'lockLed'), led = M(H.sph(0.012, 10, 8), ledM, 'lockLed', [0.05, 0.03, 0.08]);
      return { root: grp('dish', [yoke, pole, base, led]), yoke: yoke, dishG: dishG, ledM: ledM };
    }, function (p, P, K) {
      var search = p < 0.34 ? Math.sin(seg(p, 0.06, 0.34) * PI * 2) * 0.6 * (1 - seg(p, 0.26, 0.34)) : 0.04 * wob(p, 0.34, 0.6, 3);
      P.yoke.rotation.y = search; P.dishG.rotation.x += 0.15 * bump(p, 0.1, 0.3) - 0.05 * bump(p, 0.33, 0.4);
      P.ledM.emissiveIntensity = p > 0.06 && p < 0.34 ? 0.05 : 1.2;
      K.ringAt(seg(p, 0.34, 0.7), 0.5, true, [0, 0.56, 0.16]); K.sparkAt(p, 0.35, [0, 0.56, 0.18]); K.haloAt(bump(p, 0.34, 0.68) * 0.5, [0, 0.5, 0.12]);
    }, [0.48, 0.32, 0.08]);

    // 16 ─ Broadcast tower: the beacon winds up, then three broadcast waves roll out from the top in turn.
    F('antenna', 'Broadcast tower', 'comms', 'tower broadcast radio announcement company wide reach signal antenna', 'Broadcasts', function (m, K, fin) {
      var bands = []; for (var i = 0; i < 5; i++) { var r0 = 0.09 - i * 0.015, r1 = r0 - 0.015; bands.push(M(H.cyl(r1, r0, 0.12, 4), i % 2 ? m.white : m.body, 'section' + i, [0, 0.06 + i * 0.12, 0], [0, PI / 4, 0])); }
      var dishes = [0.25, 0.4].map(function (y, i) { return M(H.cyl(0.035, 0.035, 0.02, 20), m.white, 'panel' + i, [i ? -0.06 : 0.06, y, 0.03], [PI / 2, 0, 0]); });
      var beaconM = H.lamp(fin.glow, 0.6, 'beacon'), beacon = M(H.sph(0.024, 14, 10), beaconM, 'beacon', [0, 0.64, 0]);
      var mast = M(H.cyl(0.006, 0.006, 0.06, 8), m.satin, 'tip', [0, 0.61, 0]);
      return { root: grp('antenna', bands.concat(dishes, [beacon, mast])), beaconM: beaconM };
    }, function (p, P, K) {
      var pulse = Math.max(bump(p, 0.28, 0.34), bump(p, 0.36, 0.42) * 1.2, bump(p, 0.44, 0.5));
      P.beaconM.emissiveIntensity = 0.3 + 0.6 * seg(p, 0.08, 0.26) + 1.4 * pulse;
      K.ringAt(seg(p, 0.3, 0.7), 0.6, true, [0, 0.64, 0]); K.haloAt(0.2 + pulse * 0.7, [0, 0.64, 0]); K.sparkAt(p, 0.38, [0, 0.66, 0]);
    }, [0.48, 0.34, 0.04]);

    // 17 ─ Walkie-talkie: the talk button is pressed, the screen lights, it buzzes and sound rings leave the speaker.
    F('walkie', 'Walkie-talkie', 'comms', 'walkie talkie radio frontline field team shift message ops push to talk', 'Talks', function (m) {
      var body = M(rbox(0.16, 0.32, 0.08, 0.04), m.body, 'body', [0, 0.16, 0]);
      var grille = []; for (var i = 0; i < 5; i++) grille.push(M(rbox(0.1, 0.008, 0.006, 0.003), m.dark, 'grille' + i, [0, 0.1 + i * 0.018, 0.041]));
      var scrM = H.lamp(0x4BE08F, 0.1, 'screen'), scr = M(rbox(0.1, 0.05, 0.006, 0.01), scrM, 'screen', [0, 0.24, 0.041]);
      var ptt = M(rbox(0.016, 0.07, 0.04, 0.006), m.dark, 'talkButton', [-0.085, 0.2, 0]);
      var ant = M(H.cyl(0.012, 0.016, 0.16, 12), m.dark, 'antenna', [0.05, 0.4, 0]);
      var knob = M(H.cyl(0.018, 0.018, 0.03, 16), m.accent, 'knob', [-0.03, 0.335, 0]);
      var w = grp('walkie', [body, scr, ptt, ant, knob].concat(grille));
      return { root: grp('walkieRoot', [w]), w: w, scrM: scrM, ptt: ptt };
    }, function (p, P, K) {
      var press = seg(p, 0.16, 0.22) * (1 - seg(p, 0.7, 0.76)); P.ptt.position.x += 0.008 * press;
      P.scrM.emissiveIntensity = 0.1 + 1.2 * press;
      var buzz = seg(p, 0.3, 0.34) * (1 - seg(p, 0.66, 0.7)); P.w.rotation.z = 0.03 * Math.sin(p * 120) * buzz; P.w.position.y += 0.004 * Math.abs(Math.sin(p * 90)) * buzz;
      K.ringAt(seg(p, 0.34, 0.7), 0.45, true, [0, 0.14, 0.06]); K.haloAt(press * 0.4, [0, 0.24, 0.05]); K.sparkAt(p, 0.35, [0.05, 0.48, 0]);
    }, [0.4, 0.24, 0.06]);

    // 18 ─ Inbox tray: three new papers drift down into the tray one after another and a count badge pops.
    F('inboxtray', 'Inbox tray', 'comms', 'inbox tray requests tickets documents incoming queue triage desk', 'Fills', function (m) {
      var base = M(rbox(0.5, 0.36, 0.02, 0.03), m.body, 'trayBase', [0, 0.01, 0], [-PI / 2, 0, 0]);
      var walls = [M(rbox(0.5, 0.08, 0.02, 0.01), m.body, 'wallBack', [0, 0.05, -0.17]), M(rbox(0.02, 0.08, 0.36, 0.01), m.body, 'wallL', [-0.24, 0.05, 0]), M(rbox(0.02, 0.08, 0.36, 0.01), m.body, 'wallR', [0.24, 0.05, 0]), M(rbox(0.5, 0.04, 0.02, 0.01), m.body, 'wallFront', [0, 0.03, 0.17])];
      var sheets = [0, 1, 2].map(function (i) { return M(rbox(0.36, 0.26, 0.004, 0.004), m.white, 'sheet' + i, [0.01 * i, 0.03 + i * 0.008, 0.005 * i], [-PI / 2, 0, 0.05 * (i - 1)]); });
      var cnt = label('3', '#FFFFFF', 0.06, 0.06, 'count'); cnt.position.z = 0.017;
      var badge = grp('countBadge', [M(H.cyl(0.04, 0.04, 0.03, 28), m.red, 'countDot', null, [PI / 2, 0, 0]), cnt], [0.22, 0.16, 0.16]);
      return { root: grp('inboxtray', [base, badge].concat(walls, sheets)), sheets: sheets, badge: badge };
    }, function (p, P, K) {
      P.sheets.forEach(function (s, i) { var t0 = 0.12 + i * 0.08, k = p < 0.1 ? 1 - seg(p, 0.02 * i, 0.06 + 0.02 * i) : E.in(seg(p, t0, t0 + 0.12)), off = 1 - k; s.position.y += 0.45 * off; s.position.x += 0.08 * Math.sin(off * 6 + i); s.rotation.z += 0.5 * off * (i % 2 ? 1 : -1); s.visible = off < 0.95; });
      show(P.badge, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.42, 0.54), 2.2));
      K.puffAt(p, 0.4); K.sparkAt(p, 0.43, [0.22, 0.2, 0.16]); K.ringAt(seg(p, 0.4, 0.74), 0.5);
    }, [0.44, 0.1, 0.4]);

    // 19 ─ Elevator: the up arrow lights, a ding, the doors slide open on a warm light, then close again.
    F('elevator', 'Elevator', 'comms', 'elevator up promotion next level rise career move floor going up', 'Goes up', function (m) {
      var frame = M(rbox(0.46, 0.6, 0.06, 0.02), m.satin, 'frame', [0, 0.3, -0.02]);
      var insideM = H.lamp(0xFFE7B8, 0.2, 'cabinLight'), inside = M(rbox(0.36, 0.5, 0.01, 0.01), insideM, 'cabin', [0, 0.27, 0.012]);
      var doorM = H.gloss(0xD6DCE4, { roughness: 0.32, metalness: 0.4 }, 'doorSteel');
      var dl = M(rbox(0.18, 0.5, 0.02, 0.006), doorM, 'doorL', [-0.09, 0.27, 0.026]), dr = M(rbox(0.18, 0.5, 0.02, 0.006), doorM, 'doorR', [0.09, 0.27, 0.026]);
      var arrowM = H.lamp(S.green, 0.1, 'upArrow'), arrow = M(H.ext(H.path([0, 0.03, 0.03, -0.01, -0.03, -0.01]), 0.006, 0.002), arrowM, 'arrow', [0, 0.565, 0.01]);
      var panel = M(rbox(0.12, 0.05, 0.01, 0.01), m.dark, 'indicator', [0, 0.565, 0.008]);
      return { root: grp('elevator', [frame, inside, dl, dr, panel, arrow]), dl: dl, dr: dr, insideM: insideM, arrowM: arrowM };
    }, function (p, P, K) {
      P.arrowM.emissiveIntensity = 0.1 + 1.3 * seg(p, 0.06, 0.2) * (1 - seg(p, 0.84, 0.94));
      var open = E.out(seg(p, 0.3, 0.44)) * (1 - E.io(seg(p, 0.82, 0.95)));
      P.dl.position.x -= 0.17 * open; P.dr.position.x += 0.17 * open;
      P.insideM.emissiveIntensity = 0.2 + 1.2 * open;
      K.haloAt(bump(p, 0.26, 0.4) * 0.5 + open * 0.4, [0, 0.3, 0.1]); K.ringAt(seg(p, 0.28, 0.6), 0.4, true, [0, 0.56, 0.03]); K.sparkAt(p, 0.44, [0, 0.5, 0.06]);
    }, [0.46, 0.32, 0.06]);

    // 20 ─ Binder: the cover swings open, the rings snap, a new policy page drops onto them and it closes.
    F('binder', 'Ring binder', 'comms', 'binder policy handbook guidelines procedures playbook manual sop', 'Adds a page', function (m) {
      var back = M(rbox(0.36, 0.46, 0.02, 0.02), m.body, 'backCover', [0.18, 0, -0.03]);
      var spine = M(rbox(0.04, 0.46, 0.06, 0.012), m.body, 'spine', [-0.02, 0, 0]);
      var pages = M(rbox(0.32, 0.42, 0.03, 0.006), m.white, 'pages', [0.18, 0, -0.005]);
      var rings = [-0.14, 0, 0.14].map(function (y, i) { return M(H.tor(0.03, 0.006, null, 8, 24), m.satin, 'ring' + i, [0.03, y, 0.015], [0, PI / 2, 0]); });
      var fresh = M(rbox(0.32, 0.42, 0.004, 0.004), H.gloss(0xFFF8E6, { roughness: 0.6, clearcoat: 0 }, 'newPage'), 'newPage', [0.18, 0, 0.016]);
      var cover = grp('coverHinge', [M(rbox(0.36, 0.46, 0.02, 0.02), m.body, 'frontCover', [0.18, 0, 0]), M(rbox(0.2, 0.08, 0.004, 0.01), m.white, 'coverLabel', [0.18, 0.1, 0.012])], [0, 0, 0.04]);
      var b = grp('binder', [back, spine, pages, fresh, cover].concat(rings), [-0.12, 0.3, 0]); b.rotation.y = 0.25;
      return { root: grp('binderRoot', [b]), cover: cover, rings: rings, fresh: fresh };
    }, function (p, P, K) {
      var open = E.back(seg(p, 0.08, 0.3), 1.2) * (1 - E.io(seg(p, 0.84, 0.96))); P.cover.rotation.y = -2.4 * open;
      P.rings.forEach(function (r) { r.scale.setScalar(1 + 0.35 * bump(p, 0.32, 0.4) + 0.2 * bump(p, 0.48, 0.54)); });
      var k = E.in(seg(p, 0.36, 0.46)); P.fresh.position.z += 0.25 * (1 - k); P.fresh.position.y += 0.12 * (1 - k); P.fresh.visible = p > 0.34 && p < 0.86;
      K.sparkAt(p, 0.46, [0.0, 0.5, 0.06]); K.ringAt(seg(p, 0.46, 0.8), 0.45); K.haloAt(bump(p, 0.44, 0.78) * 0.5, [0, 0.3, 0.05]);
    }, [0.46, 0.3, 0.06]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
