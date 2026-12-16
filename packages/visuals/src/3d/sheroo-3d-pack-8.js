/* Sheroo 3D · pack 8 of 8 · Security, operations and support · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var goldMat = function (n) { return H.gloss(0xF2C14E, { roughness: 0.2, metalness: 0.35 }, n || 'gold'); };
    var extr = function (shape, d, b) { return new H.T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 }); };
    var okBadge = function (m, r, pos) { var t = H.label('\u2713', { pw: r * 1.5, ph: r * 1.5, size: 110, w: 128, h: 128, name: 'okTick' }); t.position.z = 0.017; return grp('okBadge', [M(H.cyl(r, r, 0.03, 40), m.green, 'okDisc', null, [PI / 2, 0, 0]), t], pos); };
    var setLamp = function (mm, c, k) { mm.color.setHex(c); mm.emissive.setHex(c); mm.emissiveIntensity = k; };

    // 1 ─ Fingerprint scanner: the ridges go dark, light up from the centre out as the bar sweeps, then all turn green.
    F('fingerprint', 'Fingerprint', 'product', 'fingerprint biometric scan identity login security verify access', 'Verifies', function (m, K, fin) {
      var pad = M(rbox(0.4, 0.46, 0.05, 0.06), m.dark, 'scannerPad');
      var glass = M(rbox(0.3, 0.36, 0.01, 0.04), H.gloss(0x1E2A3A, { roughness: 0.1 }, 'scanGlass'), 'scanGlass', [0, 0, 0.028]);
      var dim = H.lamp(0x3A4A60, 0.3, 'ridgeDim'), lit = H.lamp(fin.glow, 1.2, 'ridgeLit'), ok = H.lamp(S.green, 1.3, 'ridgeOk'), ridges = [];
      for (var i = 0; i < 6; i++) { var r = 0.025 + i * 0.022, pts = []; for (var j = 0; j <= 24; j++) { var a = 0.9 + j / 24 * (PI * 2 - 1.6); pts.push([Math.cos(a) * r * 0.8, Math.sin(a) * r + 0.01, 0.035]); } ridges.push(M(H.tube(pts, 0.0045, 32), dim, 'ridge' + i)); }
      var bar = M(rbox(0.28, 0.01, 0.004, 0.002), H.lamp(fin.glow, 1.6, 'scanBar'), 'scanBar', [0, 0, 0.036]);
      var s = grp('scanner', [pad, glass, bar].concat(ridges), [0, 0.32, 0]); s.rotation.x = -0.15;
      return { root: grp('fingerprint', [s]), ridges: ridges, dim: dim, lit: lit, ok: ok, bar: bar };
    }, function (p, P, K) {
      var done = p < 0.06 || p >= 0.4;
      P.ridges.forEach(function (r, i) { var t0 = 0.12 + i * 0.04; r.material = done ? P.ok : p >= t0 ? P.lit : P.dim; });
      P.bar.visible = p > 0.1 && p < 0.4; P.bar.position.y = -0.17 + 0.34 * seg(p, 0.1, 0.38);
      K.ringAt(seg(p, 0.4, 0.74), 0.45, true, [0, 0.32, 0.06]); K.sparkAt(p, 0.41, [0, 0.46, 0.06]); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0, 0.32, 0.06]);
    }, [0.44, 0.32, 0.06]);

    // 2 ─ Key card: the card swipes down through the reader, the light flips from red to green and it beeps.
    F('keycard', 'Key card', 'product', 'key card access badge door entry secure swipe permission login', 'Unlocks', function (m) {
      var reader = M(rbox(0.16, 0.36, 0.1, 0.04), m.dark, 'reader', [0, 0.3, 0]);
      var slot = M(rbox(0.012, 0.3, 0.06, 0.004), H.matte(0x050608, 0.9, 'slotGap'), 'slot', [0.05, 0.3, 0.02]);
      var ledM = H.lamp(S.red, 1, 'statusLed'), led = M(H.sph(0.016, 12, 8), ledM, 'led', [-0.03, 0.42, 0.052]);
      var card = grp('card', [M(rbox(0.012, 0.18, 0.28, 0.02), m.body, 'cardBody'), M(rbox(0.014, 0.04, 0.05, 0.008), goldMat('chip'), 'chip', [0, 0.04, 0.06])], [0.05, 0.56, 0.12]);
      return { root: grp('keycard', [reader, slot, led, card]), card: card, ledM: ledM };
    }, function (p, P, K) {
      var k = E.io(seg(p, 0.14, 0.34)); P.card.position.y -= 0.32 * k; P.card.position.z += -0.06 * bump(p, 0.12, 0.36); P.card.visible = !(p > 0.36 && p < 0.42);
      if (p >= 0.42) P.card.position.y += 0.0;
      var green = p < 0.06 || p >= 0.35; setLamp(P.ledM, green ? S.green : S.red, 1 + 0.8 * bump(p, 0.35, 0.5));
      K.ringAt(seg(p, 0.35, 0.7), 0.4, true, [-0.03, 0.42, 0.06]); K.sparkAt(p, 0.36, [-0.03, 0.44, 0.06]); K.haloAt(bump(p, 0.35, 0.66) * 0.5, [-0.03, 0.42, 0.06]);
    }, [0.46, 0.34, 0.06]);

    // 3 ─ Shield dome: the dome rises over the data cube and two incoming threats bounce off it in bursts of sparks.
    F('dome', 'Shield dome', 'product', 'security protection firewall shield defend threat safe data privacy', 'Deflects', function (m, K, fin) {
      var core = M(rbox(0.16, 0.16, 0.16, 0.04), m.body, 'dataCore', [0, 0.09, 0]);
      var base = M(H.cyl(0.26, 0.28, 0.03, 48), m.dark, 'base', [0, 0.015, 0]);
      var shell = M(new H.T.SphereGeometry(0.25, 40, 20, 0, PI * 2, 0, PI / 2), m.glass, 'domeGlass'); shell.renderOrder = 2;
      var gridM = H.flat(fin.glow, { wireframe: true, transparent: true, opacity: 0.35 }, 'domeGrid');
      var grid = M(new H.T.SphereGeometry(0.252, 14, 7, 0, PI * 2, 0, PI / 2), gridM, 'domeGrid');
      var dome = grp('dome', [shell, grid], [0, 0.03, 0]);
      var threats = [0, 1].map(function (i) { return M(H.sph(0.022, 12, 8), m.red, 'threat' + i); });
      return { root: grp('domeRoot', [base, core, dome].concat(threats)), dome: dome, gridM: gridM, threats: threats };
    }, function (p, P, K) {
      var up = p < 0.1 ? 1 - E.in(seg(p, 0, 0.08)) : E.back(seg(p, 0.1, 0.24), 1.4); P.dome.scale.set(1, Math.max(0.02, up), 1);
      var hits = [0.34, 0.42];
      P.threats.forEach(function (t, i) { var h = hits[i], k = seg(p, h - 0.12, h), bk = seg(p, h, h + 0.12), dir = i ? [-1, 0.6, 0.6] : [1, 0.5, 0.7]; var r = k < 1 ? 0.6 - 0.34 * k : 0.26 + 0.4 * bk; t.position.set(dir[0] * r * 0.8, 0.1 + dir[1] * r * 0.6, dir[2] * r * 0.6); t.visible = p > h - 0.12 && p < h + 0.12; });
      P.gridM.opacity = 0.35 + 0.5 * Math.max(bump(p, 0.34, 0.4), bump(p, 0.42, 0.48));
      K.sparkAt(p, 0.34, [0.18, 0.2, 0.12]); K.ringAt(seg(p, 0.42, 0.76), 0.6); K.haloAt(Math.max(bump(p, 0.34, 0.42), bump(p, 0.42, 0.5)) * 0.6, [0, 0.15, 0]);
    }, [0.46, 0.14, 0.14]);

    // 4 ─ Support headset: the headset tilts in, the mic boom swings down, the mic light goes green and it starts helping.
    F('supportheadset', 'Support headset', 'comms', 'support headset customer service help desk call centre agent live chat', 'Picks up', function (m) {
      var band = M(H.tor(0.16, 0.016, PI, 10, 40), m.dark, 'headband', [0, 0.3, 0]);
      var cup = function (n, x) { return grp(n, [M(H.cyl(0.065, 0.065, 0.05, 32), m.body, n + 'Shell', null, [0, 0, PI / 2]), M(H.cyl(0.055, 0.055, 0.02, 32), H.matte(0x2A2D38, 0.95, 'cushion'), n + 'Cushion', [-Math.sign(x) * 0.032, 0, 0], [0, 0, PI / 2])], [x, 0.3, 0]); };
      var L = cup('cupL', -0.17), R = cup('cupR', 0.17);
      var micM = H.lamp(S.green, 0.1, 'micLed');
      var boom = grp('boom', [M(H.tube([[0, 0, 0], [0.02, -0.06, 0.06], [0.02, -0.11, 0.15]], 0.008, 20), m.dark, 'boomArm'), M(H.sph(0.022, 14, 10), m.dark, 'micTip', [0.02, -0.11, 0.155]), M(H.sph(0.008, 8, 6), micM, 'micLight', [0.04, -0.105, 0.16])], [-0.2, 0.3, 0.02]);
      var h = grp('headset', [band, L, R, boom]);
      return { root: grp('supportheadset', [h]), h: h, boom: boom, micM: micM, cups: [L, R] };
    }, function (p, P, K) {
      P.h.rotation.z = 0.12 * bump(p, 0.02, 0.16);
      P.boom.rotation.x = p < 0.12 ? -1.1 * seg(p, 0, 0.1) : -1.1 * (1 - E.back(seg(p, 0.14, 0.32), 1.5));
      P.micM.emissiveIntensity = p > 0.06 && p < 0.33 ? 0.05 : 1.4;
      var talk = p > 0.36 ? Math.abs(Math.sin(p * 30)) * (1 - seg(p, 0.8, 0.95)) : 0; P.cups.forEach(function (c) { c.scale.setScalar(1 + 0.04 * talk); });
      K.ringAt(seg(p, 0.34, 0.7), 0.4, true, [-0.18, 0.19, 0.17]); K.sparkAt(p, 0.34, [-0.16, 0.2, 0.18]); K.haloAt(bump(p, 0.32, 0.66) * 0.5, [-0.18, 0.19, 0.16]);
    }, [0.42, 0.24, 0.08]);

    // Screwdriver: a big lacquered driver with rubber grips and a chrome shaft, upright in a screw on a satin hinge plate
    // over a wood block. It lifts, turns the screw two full turns down until snug (a ring and sparks) and settles.
    F('screwdriver', 'Screwdriver', 'training', 'screwdriver fix repair maintenance tool setup how to tighten install', 'Tightens', function (m) {
      var X = H, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var wood = X.gloss(0xC48A55, { roughness: 0.42, clearcoat: 0.5 }, 'wood'), steel = X.gloss(0xE4E8EE, { metalness: 0.9, roughness: 0.2, clearcoat: 0.6 }, 'steel');
      var block = M(rbox(0.5, 0.1, 0.34, 0.02), wood, 'woodBlock', [0, 0.05, 0]);
      var plate = M(rbox(0.3, 0.2, 0.012, 0.02), m.satin, 'hingePlate', [0, 0.106, 0], [PI / 2, 0, 0]);
      var head = function (r, name) { return [M(X.cyl(r, r * 0.92, 0.018, 32), steel, name), M(rbox(r * 1.5, 0.006, r * 0.3, 0.002), m.dark, 'slot', [0, 0.0095, 0]), M(rbox(r * 0.3, 0.006, r * 1.5, 0.002), m.dark, 'slot', [0, 0.0095, 0])]; };
      var screw = grp('screw', head(0.04, 'screwHead'), [0, 0.121, 0]);
      var corners = [[-0.11, -0.065], [0.11, -0.065], [-0.11, 0.065], [0.11, 0.065]].map(function (q) { return grp('plateScrew', head(0.016, 'plateScrewHead'), [q[0], 0.117, q[1]]); });
      // Driver, built upright with its tip at y = 0: chrome shaft, ferrule, lacquered handle with six rubber grips.
      var handle = M(X.lathe([0.026, 0.3, 0.038, 0.305, 0.05, 0.33, 0.054, 0.39, 0.05, 0.46, 0.055, 0.53, 0.052, 0.59, 0.044, 0.62, 0.028, 0.635, 0.0001, 0.64], 48), m.body, 'handle');
      var grips = []; for (var i = 0; i < 6; i++) { var a = i * PI / 3; grips.push(M(rbox(0.016, 0.2, 0.014, 0.007), m.dark, 'grip', [Math.sin(a) * 0.05, 0.46, Math.cos(a) * 0.05], [0, a, 0])); }
      var ferrule = M(X.cyl(0.024, 0.026, 0.02, 24), steel, 'ferrule', [0, 0.292, 0]);
      var shaft = M(X.cyl(0.011, 0.011, 0.28, 20), steel, 'shaft', [0, 0.15, 0]);
      var tip = M(X.cone(0.011, 0.03, 4), steel, 'crossTip', [0, 0.003, 0], [PI, 0, 0]);
      var driver = grp('driver', [handle, ferrule, shaft, tip].concat(grips), [0, 0.142, 0]);
      return { root: grp('screwdriver', [block, plate, screw].concat(corners, [driver])), driver: driver, screw: screw };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob, PI = X.PI;
      // Two whole turns (4π), so the grips are back where they started; the screw backs out to rest height by p = 1.
      var turn = E.io(seg(p, 0.14, 0.44)) * PI * 4, sink = 0.008 * seg(p, 0.14, 0.44) * (1 - E.io(seg(p, 0.86, 1)));
      P.driver.position.y += 0.045 * bump(p, 0, 0.14) - sink - 0.006 * bump(p, 0.43, 0.52);
      P.driver.rotation.y += turn; P.screw.rotation.y += turn; P.screw.position.y -= sink;
      P.driver.rotation.z += wob(p, 0.44, 0.74, 3) * 0.03;
      K.ringAt(seg(p, 0.44, 0.8), 0.45); K.sparkAt(p, 0.44, [0, 0.15, 0.05]); K.haloAt(bump(p, 0.42, 0.8) * 0.5, [0, 0.18, 0]);
    }, [0.46, 0.4, 0.12]);

    // 6 ─ Extinguisher: the pin is pulled, the lever squeezed and a white blast of foam bursts from the nozzle.
    F('extinguisher', 'Fire extinguisher', 'training', 'fire extinguisher safety emergency training procedure health safety', 'Sprays', function (m) {
      var red = H.gloss(0xD8313B, null, 'extinguisherRed');
      var body = M(H.lathe([0, 0, 0.1, 0, 0.11, 0.02, 0.11, 0.42, 0.09, 0.48, 0.04, 0.5, 0, 0.5], 48), red, 'cylinder');
      var head = M(H.cyl(0.035, 0.04, 0.06, 20), m.dark, 'valve', [0, 0.53, 0]);
      var lever = grp('lever', [M(rbox(0.16, 0.02, 0.04, 0.006), m.satin, 'leverTop', [0.06, 0, 0])], [0, 0.58, 0]); lever.rotation.z = 0.25;
      var handle = M(rbox(0.16, 0.02, 0.04, 0.006), m.satin, 'handleBottom', [0.06, 0.55, 0]);
      var pin = M(H.tor(0.02, 0.005, null, 8, 20), m.amber, 'safetyPin', [0.02, 0.565, 0.03]);
      var hose = M(H.tube([[-0.03, 0.54, 0], [-0.1, 0.5, 0.02], [-0.14, 0.3, 0.06], [-0.13, 0.12, 0.1], [-0.08, 0.1, 0.16]], 0.012, 40), m.dark, 'hose');
      var nozzle = M(H.cone(0.022, 0.06, 16), m.dark, 'nozzle', [-0.06, 0.1, 0.19], [PI / 2, 0, 0]);
      var gauge = M(H.cyl(0.025, 0.025, 0.012, 20), m.white, 'gauge', [0.05, 0.5, 0.06], [PI / 2 - 0.3, 0, 0]);
      var ext = grp('extinguisher', [body, head, lever, handle, pin, hose, nozzle, gauge]);
      return { root: grp('extinguisherRoot', [ext]), ext: ext, lever: lever, pin: pin };
    }, function (p, P, K) {
      var pull = E.out(seg(p, 0.1, 0.22)); P.pin.position.x += 0.2 * pull; P.pin.position.y += 0.1 * H.arc(pull); P.pin.rotation.y = 4 * pull; P.pin.visible = p < 0.1 || p > 0.88 || pull < 0.98;
      if (p > 0.88) { P.pin.position.x = 0.02; P.pin.position.y = 0.565; }
      P.lever.rotation.z = 0.25 - 0.22 * E.in(seg(p, 0.26, 0.32)) * (1 - seg(p, 0.66, 0.74));
      var spray = seg(p, 0.32, 0.36) * (1 - seg(p, 0.64, 0.72)); P.ext.rotation.x = -0.04 * spray; P.ext.position.x += 0.004 * Math.sin(p * 120) * spray;
      K.puffAt(p, 0.33); K.sparkAt(p, 0.33, [-0.06, 0.12, 0.28]); K.ringAt(seg(p, 0.33, 0.66), 0.5);
    }, [0.46, 0.3, 0.08]);

    // 7 ─ First-aid kit: the lid swings open on a soft glow and a plaster and a bottle rise out, then it closes.
    F('firstaid', 'First-aid kit', 'training', 'first aid kit health safety wellbeing care help emergency medical', 'Opens', function (m) {
      var box = M(rbox(0.46, 0.2, 0.3, 0.04), m.white, 'kitBox', [0, 0.1, 0]);
      var lid = grp('lidHinge', [M(rbox(0.46, 0.06, 0.3, 0.03), m.white, 'lid', [0, 0.03, 0.15]), M(rbox(0.12, 0.012, 0.035, 0.004), m.green, 'crossH', [0, 0.064, 0.15]), M(rbox(0.035, 0.012, 0.12, 0.004), m.green, 'crossV', [0, 0.064, 0.15])], [0, 0.2, -0.15]);
      var handle = M(H.tor(0.05, 0.01, PI, 8, 20), m.dark, 'handle', [0, 0.22, 0.155]);
      var plaster = M(rbox(0.14, 0.04, 0.01, 0.018), H.gloss(0xF2C9A5, { roughness: 0.6, clearcoat: 0 }, 'plaster'), 'plaster', [-0.07, 0.16, 0.02], [0, 0, 0.3]);
      var bottle = grp('bottle', [M(H.cyl(0.03, 0.03, 0.09, 20), m.blue, 'bottleBody'), M(H.cyl(0.018, 0.018, 0.025, 16), m.white, 'bottleCap', [0, 0.055, 0])], [0.08, 0.16, 0.02]);
      var glowM = H.lamp(0xFFF6D8, 0.1, 'innerGlow'), glow = M(rbox(0.4, 0.26, 0.004, 0.02), glowM, 'inside', [0, 0.201, 0], [-PI / 2, 0, 0]);
      return { root: grp('firstaid', [box, lid, handle, glow, plaster, bottle]), lid: lid, plaster: plaster, bottle: bottle, glowM: glowM };
    }, function (p, P, K) {
      var open = E.back(seg(p, 0.14, 0.34), 1.3) * (1 - E.io(seg(p, 0.84, 0.96))); P.lid.rotation.x = -1.7 * open;
      var rise = E.back(seg(p, 0.36, 0.5), 1.6) * (1 - E.in(seg(p, 0.76, 0.84))); P.plaster.position.y += 0.14 * rise; P.bottle.position.y += 0.12 * rise; P.plaster.rotation.y = 0.6 * rise;
      P.glowM.emissiveIntensity = 0.1 + 1.1 * open;
      K.haloAt(open * 0.6, [0, 0.28, 0]); K.sparkAt(p, 0.42, [0, 0.36, 0.04]); K.ringAt(seg(p, 0.36, 0.7), 0.5);
    }, [0.44, 0.18, 0.2]);

    // 8 ─ Hard hat: it drops onto the floor with a solid thud, rocks on its brim and the headlamp clicks on.
    F('hardhat', 'Hard hat', 'training', 'hard hat safety helmet construction site induction health safety ppe', 'Gears up', function (m) {
      var hat = H.gloss(0xFFC21A, null, 'safetyYellow');
      var shell = M(new H.T.SphereGeometry(0.17, 48, 24, 0, PI * 2, 0, PI / 2), hat, 'shell', [0, 0.04, 0], null, [1.05, 0.95, 1.15]);
      var brim = M(H.cyl(0.21, 0.22, 0.02, 48), hat, 'brim', [0, 0.04, 0.02], null, [1, 1, 1.12]);
      var ridge = M(rbox(0.04, 0.03, 0.3, 0.015), hat, 'ridge', [0, 0.2, 0]);
      var lampM = H.lamp(0xFFF3C8, 0.1, 'headlamp'), lamp = grp('headlamp', [M(H.cyl(0.03, 0.03, 0.03, 20), m.dark, 'lampBody', null, [PI / 2, 0, 0]), M(H.cyl(0.024, 0.024, 0.004, 20), lampM, 'lampLens', [0, 0, 0.016], [PI / 2, 0, 0])], [0, 0.13, 0.16]);
      var h = grp('hardhat', [shell, brim, ridge, lamp]);
      return { root: grp('hardhatRoot', [h]), h: h, lampM: lampM };
    }, function (p, P, K) {
      var drop = p < 0.12 ? 0 : 1 - E.in(seg(p, 0.12, 0.32)), lift = E.out(seg(p, 0, 0.1)) * (p < 0.12 ? 1 : 0);
      P.h.position.y += 0.3 * (lift + (p >= 0.12 ? drop : 0));
      H.sq(P.h, 1 - 0.12 * bump(p, 0.31, 0.38)); P.h.rotation.z = 0.1 * wob(p, 0.33, 0.66, 3); P.h.rotation.x = 0.05 * wob(p, 0.35, 0.7, 2);
      P.lampM.emissiveIntensity = p < 0.06 || p >= 0.38 ? 1.6 : 0.05;
      K.puffAt(p, 0.31); K.ringAt(seg(p, 0.32, 0.66), 0.5); K.haloAt(p >= 0.38 ? 0.3 + 0.4 * bump(p, 0.38, 0.6) : 0, [0, 0.13, 0.22]); K.shadowAt(0.3 * (lift + (p >= 0.12 ? drop : 0)));
    }, [0.42, 0.14, 0.14]);

    // 9 ─ Traffic cone: it lifts away, drops onto its mark, bounces twice and wobbles to a stop.
    F('cone', 'Traffic cone', 'training', 'traffic cone caution warning work in progress maintenance hazard detour', 'Marks the spot', function (m) {
      var orange = H.gloss(0xFF7A1A, null, 'coneOrange');
      var body = M(H.cyl(0.035, 0.15, 0.46, 40), orange, 'cone', [0, 0.26, 0]);
      var bands = [0.18, 0.32].map(function (y, i) { var r = 0.15 - (y - 0.03) / 0.46 * 0.115; return M(H.cyl(r - 0.002, r + 0.008, 0.05, 40), m.white, 'reflector' + i, [0, y, 0]); });
      var base = M(rbox(0.34, 0.34, 0.03, 0.04), m.dark, 'base', [0, 0.015, 0], [-PI / 2, 0, 0]);
      var c = grp('cone', [body, base].concat(bands));
      return { root: grp('coneRoot', [c]), c: c };
    }, function (p, P, K) {
      var up = p < 0.12 ? E.out(seg(p, 0, 0.1)) : 1 - H.bounce(seg(p, 0.12, 0.42));
      P.c.position.y += 0.35 * up; P.c.rotation.z = 0.12 * wob(p, 0.36, 0.72, 4);
      H.sq(P.c, 1 - 0.08 * bump(p, 0.24, 0.29));
      K.ringAt(seg(p, 0.26, 0.6), 0.5); K.puffAt(p, 0.26); K.sparkAt(p, 0.27, [0.16, 0.03, 0.1]); K.shadowAt(0.35 * up);
    }, [0.44, 0.26, 0.1]);

    // 10 ─ Warning beacon: it switches off, clicks on and its amber reflector sweeps round, about once a second.
    F('siren', 'Warning beacon', 'comms', 'beacon alert warning incident outage status siren attention urgent notice', 'Alerts', function (m) {
      var base = M(H.cyl(0.12, 0.13, 0.08, 40), m.dark, 'base', [0, 0.04, 0]);
      var domeM = H.gloss(0xFFB43A, { transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.08 }, 'amberDome');
      var dome = M(H.capsule(0.1, 0.06, 32), domeM, 'dome', [0, 0.17, 0]); dome.renderOrder = 2;
      var refM = H.lamp(0xFFB43A, 1.4, 'reflector'), refl = grp('reflector', [M(rbox(0.12, 0.1, 0.01, 0.02), refM, 'reflectorPanel', [0, 0, 0.03]), M(H.cyl(0.015, 0.015, 0.12, 10), m.satin, 'spindle')], [0, 0.17, 0]);
      var beamM = H.flat(0xFFC35A, { transparent: true, opacity: 0, depthWrite: false, side: H.T.DoubleSide }, 'sweepBeam');
      var beam = M(new H.T.ConeGeometry(0.12, 0.5, 24, 1, true), beamM, 'sweepBeam', [0, 0, 0.3], [-PI / 2, 0, 0]); refl.add(beam);
      return { root: grp('siren', [base, refl, dome]), refl: refl, refM: refM, beamM: beamM };
    }, function (p, P, K) {
      var on = p < 0.1 ? 1 - seg(p, 0, 0.06) : seg(p, 0.14, 0.18);
      P.refl.rotation.y = p * PI * 2 * 3; P.refM.emissiveIntensity = 0.05 + 1.4 * on; P.beamM.opacity = 0.32 * on;
      K.haloAt(on * (0.3 + 0.3 * Math.max(0, Math.cos(p * PI * 6))), [0, 0.18, 0]); K.ringAt(seg(p, 0.36, 0.7), 0.5); K.sparkAt(p, 0.36, [0, 0.3, 0]);
    }, [0.44, 0.16, 0.1]);

    // 11 ─ Status light: red, then amber, then green with a halo: the system is back to healthy.
    F('andon', 'Status light', 'comms', 'status light uptime healthy incident resolved system ok traffic light ops', 'Goes green', function (m) {
      var cols = [S.red, S.amber, S.green], ms = [], segs = cols.map(function (c, i) { var mm = H.lamp(c, 0.1, 'lamp' + i); ms.push(mm); return M(H.cyl(0.07, 0.07, 0.1, 32), mm, 'segment' + i, [0, 0.46 - i * 0.11, 0]); });
      var caps = [0.515, 0.185].map(function (y, i) { return M(H.cyl(0.075, 0.075, 0.02, 32), m.dark, 'cap' + i, [0, y, 0]); });
      var pole = M(H.cyl(0.015, 0.015, 0.17, 12), m.satin, 'pole', [0, 0.09, 0]), base = M(H.cyl(0.08, 0.09, 0.025, 32), m.body, 'base', [0, 0.012, 0]);
      return { root: grp('andon', segs.concat(caps, [pole, base])), ms: ms };
    }, function (p, P, K) {
      var st = p < 0.06 ? 2 : p < 0.18 ? 0 : p < 0.34 ? 1 : 2;
      P.ms.forEach(function (mm, i) { mm.emissiveIntensity = i === st ? 1.5 + (i === 2 ? 0.6 * bump(p, 0.34, 0.5) : 0) : 0.06; });
      K.haloAt(st === 2 ? 0.3 + 0.5 * bump(p, 0.34, 0.66) : 0.2, [0, 0.24, 0.05]); K.ringAt(seg(p, 0.34, 0.68), 0.45); K.sparkAt(p, 0.35, [0, 0.3, 0.08]);
    }, [0.4, 0.3, 0.06]);

    // 12 ─ Robot arm: it swings left, grips the crate, lifts it across and sets it down on the other pallet.
    F('robotarm', 'Robot arm', 'product', 'robot arm automation agent automate task workflow factory pick place', 'Automates', function (m) {
      var base = M(H.cyl(0.08, 0.1, 0.06, 32), m.dark, 'base', [0, 0.03, 0]);
      var turret = grp('turret', [M(H.cyl(0.06, 0.07, 0.06, 32), m.body, 'turretBody', [0, 0.09, 0])]);
      var upper = grp('shoulder', [M(rbox(0.05, 0.22, 0.05, 0.02), m.body, 'upperArm', [0, 0.11, 0]), M(H.sph(0.035, 16, 12), m.accent, 'shoulderJoint')], [0, 0.12, 0]);
      var fore = grp('elbow', [M(rbox(0.04, 0.24, 0.04, 0.016), m.white, 'forearm', [0, 0.12, 0]), M(H.sph(0.03, 16, 12), m.accent, 'elbowJoint')], [0, 0.22, 0]); upper.add(fore);
      var fingers = [-1, 1].map(function (s, i) { return M(rbox(0.012, 0.05, 0.03, 0.004), m.satin, 'finger' + i, [s * 0.03, -0.035, 0]); });
      var wrist = grp('wrist', [M(H.cyl(0.022, 0.022, 0.03, 16), m.dark, 'wristBody')].concat(fingers), [0, 0.24, 0]); fore.add(wrist);
      turret.add(upper);
      var pallet = function (n, x, z) { return M(rbox(0.12, 0.02, 0.12, 0.01), m.dark, n, [x, 0.01, z]); };
      var crate = grp('crate', [M(rbox(0.08, 0.08, 0.08, 0.012), m.amber, 'crateBody'), M(rbox(0.082, 0.014, 0.082, 0.004), m.white, 'crateBand')]);
      var placed = grp('placedCrate', [M(rbox(0.08, 0.08, 0.08, 0.012), m.amber, 'placedBody'), M(rbox(0.082, 0.014, 0.082, 0.004), m.white, 'placedBand')]);
      return { root: grp('robotarm', [base, turret, pallet('palletL', -0.219, 0.174), pallet('palletR', 0.219, 0.174), crate, placed]), turret: turret, upper: upper, fore: fore, wrist: wrist, fingers: fingers, crate: crate, placed: placed };
    }, function (p, P, K) {
      var yaw = p < 0.04 ? 0 : p < 0.16 ? -0.9 * E.io(seg(p, 0.04, 0.16)) : p < 0.32 ? -0.9 : p < 0.42 ? -0.9 + 1.8 * E.io(seg(p, 0.32, 0.42)) : p < 0.58 ? 0.9 : 0.9 * (1 - E.io(seg(p, 0.58, 0.8)));
      var low = p < 0.16 ? 0 : p < 0.22 ? E.io(seg(p, 0.16, 0.22)) : p < 0.26 ? 1 : p < 0.32 ? 1 - E.io(seg(p, 0.26, 0.32)) : p < 0.42 ? 0 : p < 0.46 ? E.io(seg(p, 0.42, 0.46)) : p < 0.5 ? 1 : 1 - E.io(seg(p, 0.5, 0.56));
      var s = 0.2 + 0.3 * low, e = 1.696 + (1.82 - 1.696) * low;
      P.turret.rotation.y = yaw; P.upper.rotation.x = s; P.fore.rotation.x = e; P.wrist.rotation.x = PI - (s + e);
      var grip = (p > 0.24 && p < 0.47) ? 1 : 0; P.fingers.forEach(function (f, i) { f.position.x = (i ? 1 : -1) * (0.03 - 0.012 * grip); });
      var R = 0.22 * Math.sin(s) + 0.24 * Math.sin(s + e), Y = 0.12 + 0.22 * Math.cos(s) + 0.24 * Math.cos(s + e) - 0.1;
      if (p >= 0.24 && p < 0.47) P.crate.position.set(Math.sin(yaw) * R, Y, Math.cos(yaw) * R); else if (p < 0.24) P.crate.position.set(-0.219, 0.06, 0.174);
      P.crate.visible = p < 0.47 || p > 0.88; if (p > 0.88) { P.crate.position.set(-0.219, 0.06, 0.174); P.crate.scale.setScalar(Math.max(0.01, E.back(seg(p, 0.88, 0.98), 1.6))); }
      var pl = p < 0.47 ? 1 - seg(p, 0, 0.0001) : 1; P.placed.position.set(0.219, 0.06, 0.174); P.placed.visible = p >= 0.47 && p < 0.96; P.placed.scale.setScalar(Math.max(0.01, 1 - seg(p, 0.88, 0.96)));
      K.ringAt(seg(p, 0.46, 0.78), 0.3, false, [0.219, 0.02, 0.174]); K.sparkAt(p, 0.47, [0.219, 0.12, 0.174]); K.haloAt(bump(p, 0.46, 0.76) * 0.4, [0.219, 0.1, 0.174]);
    }, [0.46, 0.2, 0.2]);

    // 13 ─ Conveyor: parcels ride the belt through the scanner arch, which flashes green as each one passes.
    F('conveyor', 'Conveyor belt', 'product', 'conveyor automation pipeline process throughput operations queue ship', 'Processes', function (m) {
      var belt = M(rbox(0.8, 0.03, 0.2, 0.012), m.dark, 'belt', [0, 0.12, 0]);
      var rollers = [-0.4, 0.4].map(function (x, i) { return M(H.cyl(0.025, 0.025, 0.22, 20), m.satin, 'roller' + i, [x, 0.12, 0], [PI / 2, 0, 0]); });
      var legs = [[-0.34, -1], [-0.34, 1], [0.34, -1], [0.34, 1]].map(function (q, i) { return M(rbox(0.02, 0.11, 0.02, 0.004), m.satin, 'leg' + i, [q[0], 0.055, q[1] * 0.09]); });
      var archM = H.lamp(S.green, 0.1, 'scanLight');
      var arch = grp('scanner', [M(rbox(0.03, 0.2, 0.03, 0.01), m.body, 'archL', [0, 0.1, -0.12]), M(rbox(0.03, 0.2, 0.03, 0.01), m.body, 'archR', [0, 0.1, 0.12]), M(rbox(0.04, 0.03, 0.27, 0.01), m.body, 'archTop', [0, 0.215, 0]), M(rbox(0.02, 0.01, 0.2, 0.004), archM, 'scanStrip', [0, 0.198, 0])], [0.05, 0.12, 0]);
      var boxes = [0, 1, 2].map(function (i) { return grp('parcel' + i, [M(rbox(0.1, 0.08, 0.1, 0.014), m.amber, 'parcelBox' + i), M(rbox(0.102, 0.016, 0.102, 0.004), m.white, 'parcelTape' + i, [0, 0.0, 0])]); });
      return { root: grp('conveyor', [belt, arch].concat(rollers, legs, boxes)), boxes: boxes, archM: archM, rollers: rollers };
    }, function (p, P, K) {
      var lit = 0;
      P.boxes.forEach(function (b, i) { var u = (p + i / 3) % 1, x = -0.38 + 0.76 * u; b.position.set(x, 0.175, 0); b.visible = u > 0.02 && u < 0.98; lit = Math.max(lit, Math.max(0, 1 - Math.abs(x - 0.05) / 0.06)); });
      P.archM.emissiveIntensity = 0.1 + 1.5 * lit; P.rollers.forEach(function (r) { r.rotation.y = -p * 40; });
      K.ringAt(seg(p, 0.42, 0.74), 0.4, true, [0.05, 0.3, 0.12]); K.haloAt(lit * 0.5, [0.05, 0.3, 0]); K.sparkAt(p, 0.43, [0.05, 0.33, 0.1]);
    }, [0.48, 0.16, 0.2]);

    // Hard drive: an open drive leaning up to the camera on two struts: lacquered case, mirror platter, actuator arm,
    // status light. The platter spins up, the arm swings onto a track, the light blinks twice and a "saved" check pops.
    F('harddrive', 'Hard drive', 'product', 'hard drive storage backup save data disk archive persistence server', 'Saves', function (m) {
      var X = H, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var platM = X.gloss(0xE9EEF4, { metalness: 0.85, roughness: 0.1, clearcoat: 1 }, 'platter'), ledM = X.lamp(0x3FE08F, 0.3, 'statusLight');
      var platter = grp('platter', [M(X.cyl(0.2, 0.2, 0.012, 80), platM, 'platterDisc', null, [PI / 2, 0, 0]), M(X.tor(0.13, 0.0025, null, 6, 80), X.gloss(0xC9D1DB, { metalness: 0.8, roughness: 0.25 }, 'track'), 'trackRing', [0, 0, 0.007]), M(X.cyl(0.05, 0.05, 0.02, 40), m.satin, 'spindle', [0, 0, 0.01], [PI / 2, 0, 0]), M(X.cyl(0.018, 0.018, 0.024, 20), m.dark, 'spindleCap', [0, 0, 0.012], [PI / 2, 0, 0])], [0, 0.08, 0.045]);
      var arm = grp('actuator', [M(rbox(0.032, 0.28, 0.008, 0.012), m.satin, 'arm', [0, 0.14, 0]), M(rbox(0.024, 0.034, 0.012, 0.006), m.dark, 'readHead', [0, 0.28, 0.004]), M(X.cyl(0.03, 0.03, 0.02, 24), m.dark, 'pivot', null, [PI / 2, 0, 0])], [0.18, -0.22, 0.06]);
      arm.rotation.z = -0.12;   // parked just off the platter
      var drive = grp('drive', [M(rbox(0.5, 0.68, 0.06, 0.04), m.body, 'case'), M(rbox(0.46, 0.64, 0.004, 0.03), X.gloss(0xD9DEE5, { metalness: 0.6, roughness: 0.35 }, 'tray'), 'tray', [0, 0, 0.0305]), platter, arm,
        M(rbox(0.13, 0.09, 0.02, 0.01), m.dark, 'magnet', [0.16, -0.25, 0.042]), M(X.sph(0.012, 12, 8), ledM, 'statusLight', [-0.2, -0.3, 0.034]), M(rbox(0.2, 0.026, 0.02, 0.006), m.dark, 'connector', [0, -0.345, 0])], [0, 0.215, 0]);
      drive.rotation.x = -0.9;
      var struts = [-0.15, 0.15].map(function (x) { return M(X.tube([[x, 0, -0.32], [x, 0.215, -0.02]], 0.014, 4), m.dark, 'strut'); });
      var tick = grp('tick', [M(rbox(0.03, 0.012, 0.008, 0.005), m.white, 'tickShort', [-0.014, -0.004, 0], [0, 0, -0.8]), M(rbox(0.058, 0.012, 0.008, 0.005), m.white, 'tickLong', [0.011, 0.008, 0], [0, 0, 0.9])], [0, 0, 0.014]); tick.scale.setScalar(1.5);
      var badge = grp('savedBadge', [M(X.cyl(0.07, 0.07, 0.022, 40), m.green, 'badgeDisc', null, [PI / 2, 0, 0]), tick], [0.22, 0.6, 0.1]);
      return { root: grp('hardDrive', struts.concat([drive, badge])), platter: platter, arm: arm, ledM: ledM, badge: badge };
    }, function (p, P, K, t) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, PI = X.PI;
      // The platter is round, so its spin may end anywhere; everything else is back at rest by p = 1.
      P.platter.rotation.z -= (t || 0) * 1.5 + E.in(seg(p, 0.06, 0.3)) * PI * 2 + seg(p, 0.3, 0.9) * PI * 10 + E.out(seg(p, 0.9, 1)) * PI;
      P.arm.rotation.z += 0.4 * E.back(seg(p, 0.16, 0.34), 1.6) * (1 - E.io(seg(p, 0.8, 0.96)));
      P.ledM.emissiveIntensity = 0.3 + 2.4 * Math.max(bump(p, 0.22, 0.3), bump(p, 0.32, 0.4));
      var pop = E.back(seg(p, 0.4, 0.52), 1.8) * (1 - E.io(seg(p, 0.84, 1)));
      P.badge.scale.setScalar(Math.max(0.001, pop)); P.badge.rotation.y += (1 - pop) * 1.2;
      K.ringAt(seg(p, 0.42, 0.8), 0.45, true, [0.22, 0.6, 0.1]); K.sparkAt(p, 0.42, [0.22, 0.6, 0.12]); K.haloAt(bump(p, 0.4, 0.84) * 0.6, [0.22, 0.6, 0.08]);
    }, [0.46, 0.32, 0.26]);

    // 15 ─ Bandage: a crack opens across the tile and glows red, the bandage slaps over it and a green check pops.
    F('bandage', 'Bandage fix', 'product', 'bug fix patch repair hotfix resolve issue heal broken mend', 'Patches it', function (m) {
      var tile = M(rbox(0.5, 0.4, 0.03, 0.04), m.white, 'tile', [0, 0.3, 0]);
      var crackM = H.lamp(S.red, 0.1, 'crack');
      var crack = M(H.tube([[-0.16, 0.38, 0.018], [-0.08, 0.32, 0.018], [-0.03, 0.35, 0.018], [0.04, 0.27, 0.018], [0.1, 0.3, 0.018], [0.17, 0.22, 0.018]], 0.006, 40), crackM, 'crack');
      var strip = grp('bandage', [M(rbox(0.36, 0.1, 0.012, 0.05), H.gloss(0xF2C9A5, { roughness: 0.55, clearcoat: 0.2 }, 'plaster'), 'strip'), M(rbox(0.12, 0.08, 0.014, 0.02), m.white, 'pad')].concat([-0.13, -0.1, 0.1, 0.13].map(function (x, i) { return M(H.sph(0.005, 6, 4), H.gloss(0xD8A57E, null, 'pore'), 'hole' + i, [x, 0.0, 0.008]); })), [0, 0.3, 0.025]);
      strip.rotation.z = -0.5;
      var badge = okBadge(m, 0.055, [0.22, 0.46, 0.04]);
      return { root: grp('bandageRoot', [tile, crack, strip, badge]), strip: strip, crackM: crackM, badge: badge };
    }, function (p, P, K) {
      var away = p < 0.36 ? E.out(seg(p, 0.02, 0.12)) * (1 - E.in(seg(p, 0.22, 0.36))) : 0;
      P.strip.position.x += 0.3 * away; P.strip.position.y += 0.25 * away; P.strip.position.z += 0.15 * away; P.strip.rotation.z += 0.8 * away; P.strip.visible = away < 0.95;
      H.sq(P.strip, 1 - 0.2 * bump(p, 0.35, 0.42));
      P.crackM.emissiveIntensity = 0.1 + 1.4 * bump(p, 0.1, 0.36);
      show(P.badge, p < 0.08 ? 1 - seg(p, 0, 0.05) : E.back(seg(p, 0.4, 0.52), 2.2));
      K.ringAt(seg(p, 0.36, 0.7), 0.45, true, [0, 0.3, 0.05]); K.sparkAt(p, 0.37, [0.12, 0.36, 0.05]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0, 0.3, 0.05]);
    }, [0.44, 0.32, 0.06]);

    // 16 ─ Service bell: the plunger goes down, ding, the bell shivers and sound rings out across the desk.
    F('servicebell', 'Service bell', 'comms', 'service bell help desk ticket support request concierge ready attention', 'Dings', function (m) {
      var base = M(H.cyl(0.18, 0.2, 0.04, 48), m.dark, 'base', [0, 0.02, 0]);
      var bell = M(new H.T.SphereGeometry(0.15, 48, 24, 0, PI * 2, 0, PI / 2), goldMat('bellGold'), 'bellDome', [0, 0.04, 0], null, [1, 0.82, 1]);
      var plunger = grp('plunger', [M(H.cyl(0.008, 0.008, 0.05, 10), m.satin, 'stem', [0, 0.025, 0]), M(H.sph(0.022, 14, 10), m.dark, 'knob', [0, 0.06, 0])], [0, 0.16, 0]);
      var b = grp('bell', [bell, plunger]);
      return { root: grp('servicebell', [base, b]), b: b, plunger: plunger };
    }, function (p, P, K) {
      P.plunger.position.y += 0.012 * bump(p, 0.02, 0.18) - 0.03 * E.in(seg(p, 0.22, 0.3)) * (1 - E.out(seg(p, 0.32, 0.42)));
      var ring = seg(p, 0.3, 0.32) * (1 - seg(p, 0.6, 0.8)); P.b.scale.set(1 + 0.02 * Math.sin(p * 200) * ring, 1, 1 - 0.02 * Math.sin(p * 200) * ring);
      K.ringAt(seg(p, 0.3, 0.64), 0.5, true, [0, 0.2, 0]); K.haloAt(ring * 0.6, [0, 0.12, 0]); K.sparkAt(p, 0.31, [0.1, 0.24, 0.05]);
    }, [0.4, 0.1, 0.25]);

    // 17 ─ Password: the dots clear, are typed in one by one, the lock snaps shut and the field turns green.
    F('password', 'Password', 'product', 'password login sign in security credentials privacy protect account', 'Locks in', function (m) {
      var field = M(rbox(0.66, 0.16, 0.06, 0.08), m.white, 'field');
      var borderM = H.gloss(m.body.color.getHex(), null, 'fieldBorder'), border = M(rbox(0.68, 0.18, 0.05, 0.09), borderM, 'border', [0, 0, -0.008]);
      var dots = []; for (var i = 0; i < 6; i++) dots.push(M(H.sph(0.018, 14, 10), m.dark, 'dot' + i, [-0.12 + i * 0.06, 0, 0.034]));
      var shackle = M(H.tor(0.028, 0.008, PI, 8, 20), m.satin, 'shackle', [0, 0.03, 0]);
      var lock = grp('lock', [M(rbox(0.07, 0.06, 0.03, 0.01), m.dark, 'lockBody'), shackle], [-0.25, -0.01, 0.035]);
      var g = grp('password', [border, field, lock].concat(dots), [0, 0.3, 0]); g.rotation.x = -0.08;
      return { root: grp('passwordRoot', [g]), dots: dots, shackle: shackle, borderM: borderM, base: m.body.color.getHex(), g: g };
    }, function (p, P, K) {
      var n = p < 0.1 ? 6 * (1 - seg(p, 0, 0.08)) : 6 * seg(p, 0.12, 0.34);
      P.dots.forEach(function (d, i) { var s = Math.max(0, Math.min(1, n - i)); show(d, p < 0.1 ? s : E.back(Math.min(1, s * 1.5), 2)); });
      P.shackle.position.y += 0.025 * (p > 0.08 && p < 0.36 ? 1 : 0) * (1 - seg(p, 0.34, 0.37));
      P.borderM.color.setHex(p < 0.06 || p >= 0.37 ? S.green : P.base);
      H.sq(P.g, 1 - 0.03 * bump(p, 0.36, 0.42));
      K.ringAt(seg(p, 0.37, 0.7), 0.45, true, [-0.25, 0.3, 0.06]); K.sparkAt(p, 0.38, [-0.25, 0.34, 0.06]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0, 0.3, 0.05]);
    }, [0.46, 0.3, 0.06]);

    // 18 ─ Security camera: it pans left and right on its bracket, locks on the centre and its light turns green.
    F('cctv', 'Security camera', 'product', 'security camera cctv monitoring compliance watch audit oversight safety', 'Locks on', function (m) {
      var wall = M(rbox(0.16, 0.2, 0.02, 0.01), m.dark, 'wallPlate', [0, 0.46, -0.2]);
      var arm = M(H.tube([[0, 0.46, -0.19], [0, 0.46, -0.1], [0, 0.42, -0.04]], 0.014, 12), m.dark, 'bracket');
      var ledM = H.lamp(S.red, 1, 'recLed');
      var cam = grp('camera', [M(rbox(0.12, 0.1, 0.28, 0.04), m.white, 'housing', [0, 0, 0.06]), M(rbox(0.14, 0.012, 0.3, 0.004), m.white, 'sunHood', [0, 0.058, 0.08]), M(H.cyl(0.035, 0.035, 0.02, 24), m.dark, 'lensRing', [0, 0, 0.205], [PI / 2, 0, 0]), M(H.sph(0.028, 20, 14), m.glass, 'lens', [0, 0, 0.212], null, [1, 1, 0.4]), M(H.sph(0.009, 8, 6), ledM, 'led', [0.04, -0.03, 0.2])], [0, 0.42, -0.04]);
      cam.rotation.x = 0.25;
      return { root: grp('cctv', [wall, arm, cam]), cam: cam, ledM: ledM };
    }, function (p, P, K) {
      P.cam.rotation.y = p < 0.34 ? 0.6 * Math.sin(seg(p, 0.04, 0.34) * PI * 2) * (1 - seg(p, 0.28, 0.34)) : 0.04 * wob(p, 0.34, 0.6, 3);
      var g = p < 0.06 || p >= 0.35; setLamp(P.ledM, g ? S.green : S.red, 1 + 0.6 * bump(p, 0.35, 0.5));
      K.ringAt(seg(p, 0.35, 0.7), 0.45, true, [0, 0.38, 0.2]); K.sparkAt(p, 0.36, [0.04, 0.4, 0.2]); K.haloAt(bump(p, 0.34, 0.68) * 0.5, [0, 0.38, 0.18]);
    }, [0.44, 0.36, 0.1]);

    // 19 ─ Barrier gate: the light turns green, the striped boom swings up with an overshoot, then lowers again.
    F('gate', 'Barrier gate', 'product', 'gate barrier access approval checkpoint permission open entry go', 'Opens', function (m) {
      var housing = M(rbox(0.12, 0.3, 0.12, 0.02), m.body, 'housing', [-0.3, 0.15, 0]);
      var ledM = H.lamp(S.red, 1, 'gateLight'), led = M(H.sph(0.02, 12, 8), ledM, 'light', [-0.3, 0.32, 0.03]);
      var stripes = []; for (var i = 0; i < 6; i++) stripes.push(M(rbox(0.1, 0.035, 0.03, 0.008), i % 2 ? m.white : m.red, 'stripe' + i, [0.08 + i * 0.1, 0, 0]));
      var boom = grp('boomPivot', [M(H.cyl(0.03, 0.03, 0.06, 16), m.dark, 'hub', null, [PI / 2, 0, 0]), M(rbox(0.06, 0.06, 0.04, 0.01), m.dark, 'counterweight', [-0.06, 0, 0])].concat(stripes), [-0.3, 0.26, 0.07]);
      var rest = M(rbox(0.04, 0.24, 0.04, 0.01), m.dark, 'restPost', [0.36, 0.12, 0.07]);
      return { root: grp('gate', [housing, led, boom, rest]), boom: boom, ledM: ledM };
    }, function (p, P, K) {
      var open = E.back(seg(p, 0.2, 0.38), 1.3) * (1 - E.io(seg(p, 0.84, 0.97))); P.boom.rotation.z = (PI / 2 - 0.08) * open;
      setLamp(P.ledM, p >= 0.16 && p < 0.86 ? S.green : S.red, 1.2);
      K.ringAt(seg(p, 0.36, 0.7), 0.5); K.sparkAt(p, 0.38, [-0.3, 0.6, 0.07]); K.haloAt(bump(p, 0.16, 0.5) * 0.5, [-0.3, 0.32, 0.05]);
    }, [0.48, 0.24, 0.08]);

    // 20 ─ Oil can: it tilts, a golden drop falls from the spout onto the gear, which starts turning smoothly.
    F('oilcan', 'Oil can', 'training', 'oil can maintenance keep running smooth operations upkeep care service', 'Keeps it running', function (m) {
      var can = grp('can', [M(H.lathe([0, 0, 0.12, 0, 0.13, 0.02, 0.13, 0.1, 0.1, 0.16, 0.03, 0.19, 0, 0.19], 40), m.body, 'canBody'), M(H.tube([[0.02, 0.18, 0], [0.12, 0.26, 0], [0.26, 0.32, 0]], 0.012, 20), m.satin, 'spout'), M(H.tor(0.06, 0.012, PI, 8, 20), m.dark, 'handle', [-0.12, 0.1, 0], [0, 0, PI / 2])], [-0.12, 0.02, 0]);
      var dropM = H.lamp(0xF2B83A, 1.2, 'oilDrop'), drop = M(H.sph(0.016, 12, 10), dropM, 'drop', null, null, [0.8, 1.2, 0.8]);
      var teeth = []; for (var i = 0; i < 10; i++) { var a = i / 10 * PI * 2; teeth.push(M(rbox(0.03, 0.03, 0.04, 0.006), m.satin, 'tooth' + i, [Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0], [0, 0, a])); }
      var gear = grp('gear', [M(H.cyl(0.085, 0.085, 0.04, 32), m.satin, 'gearDisc', null, [PI / 2, 0, 0]), M(H.cyl(0.025, 0.025, 0.05, 16), m.dark, 'axle', null, [PI / 2, 0, 0])].concat(teeth), [0.16, 0.12, 0]);
      return { root: grp('oilcan', [can, drop, gear]), can: can, drop: drop, gear: gear };
    }, function (p, P, K) {
      var tilt = E.io(seg(p, 0.08, 0.26)) * (1 - E.io(seg(p, 0.5, 0.7))); P.can.rotation.z = -0.5 * tilt;
      var tipX = -0.12 + 0.26 * Math.cos(-0.5 * tilt) - 0.32 * Math.sin(-0.5 * tilt), tipY = 0.02 + 0.26 * Math.sin(-0.5 * tilt) + 0.32 * Math.cos(-0.5 * tilt);
      var f = E.in(seg(p, 0.3, 0.42)); P.drop.position.set(tipX + (0.16 - tipX) * f, tipY + (0.22 - tipY) * f, 0); P.drop.visible = p > 0.28 && p < 0.42;
      P.gear.rotation.z = -PI * 2 * Math.pow(seg(p, 0.42, 1), 1.2) * 1.5;
      K.sparkAt(p, 0.42, [0.16, 0.22, 0.04]); K.ringAt(seg(p, 0.42, 0.76), 0.45, true, [0.16, 0.12, 0.04]); K.haloAt(bump(p, 0.42, 0.74) * 0.5, [0.16, 0.12, 0.04]);
    }, [0.44, 0.2, 0.06]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
