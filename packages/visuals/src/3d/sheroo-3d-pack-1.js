/* Sheroo 3D · pack 1 of 8 · Product and devices · 20 hand-built models for Agentic video.
 *
 * Same rules as the first 40 models in code/sheroo-3d.js and the house guide
 * ("How to produce awesome animated 3D glossy objects and icons"):
 *  - named meshes and 2–5 named materials: glossy lacquer against metal, glass or light;
 *  - p = 0 is the hero frame (the stage adds the 3/4 yaw, the studio light and the contact shadow);
 *  - one micro-story each: anticipation → action → impact at 30–50 % → follow-through → resolution,
 *    plus at least one reaction (light on the object, a ring, sparks, a halo, a puff);
 *  - act(p, P, K, t) is a pure function of p and t. The stage resets every transform before each frame, and
 *    every material property an act touches is set on every frame. No Math.random anywhere.
 * Units: the object stands on y = 0 and fits a radius of about 0.5. Signal colours keep their meaning
 * (green = done or approved, red = stop, amber = in progress, gold = best, blue = data).
 */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var tick = function (name, size) { var l = H.label('\u2713', { pw: size || 0.1, ph: size || 0.1, size: 110, w: 128, h: 128, name: name || 'tick' }); return l; };
    var okBadge = function (m, r, pos) { var t = tick('okTick', r * 1.5); t.position.z = 0.017; return grp('okBadge', [M(H.cyl(r, r, 0.03, 40), m.green, 'okDisc', null, [PI / 2, 0, 0]), t], pos); };

    // Earbuds: a lacquered charging case, lid open on its hinge, two earbuds seated inside. The buds pop out, twist and
    // hover (sound rings, a halo), then drop back into the case.
    F('earbuds', 'Earbuds', 'product', 'earbuds airpods audio wireless case headphones music pair launch', 'Pop out', function (m) {
      var X = H, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, W = 0.46, D = 0.2, ledM = X.lamp(0x3FE08F, 0.9, 'statusLight');
      var bottom = M(rbox(W, 0.24, D, 0.1), m.body, 'caseBottom', [0, 0.12, 0]);
      var cavity = M(rbox(W - 0.07, D - 0.06, 0.012, 0.05), m.dark, 'cavity', [0, 0.241, 0], [PI / 2, 0, 0]);
      var led = M(X.sph(0.011, 12, 8), ledM, 'statusLight', [0, 0.16, D / 2 + 0.001]);
      var lid = grp('lidHinge', [M(rbox(W, 0.08, D, 0.06), m.body, 'lid', [0, 0.04, D / 2]), M(rbox(W - 0.07, D - 0.06, 0.008, 0.05), m.dark, 'lidLiner', [0, 0.002, D / 2], [PI / 2, 0, 0])], [0, 0.245, -D / 2]);
      lid.rotation.x = -1.9;
      var bud = function (side) {
        var head = M(X.sph(0.056, 32, 24), m.white, 'budHead', [0, 0.05, 0]); head.scale.set(1, 0.88, 1);
        return grp('earbud', [head, M(X.capsule(0.021, 0.1, 20), m.white, 'stem', [0, -0.03, 0]), M(X.cyl(0.0215, 0.0215, 0.012, 16), m.satin, 'stemTip', [0, -0.1, 0]), M(X.sph(0.03, 20, 14), m.dark, 'grille', [side * 0.034, 0.06, 0.028])]);
      };
      var L = bud(-1), R = bud(1); L.position.set(-0.1, 0.27, 0.01); R.position.set(0.1, 0.27, 0.01); L.rotation.z = 0.12; R.rotation.z = -0.12;
      return { root: grp('earbuds', [bottom, cavity, led, lid, L, R]), lid: lid, L: L, R: R, ledM: ledM };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
      P.lid.rotation.x += -0.08 * wob(p, 0.12, 0.4, 3);
      var up = E.back(seg(p, 0.14, 0.38), 1.5) * (1 - E.io(seg(p, 0.78, 0.96)));
      [[P.L, -1], [P.R, 1]].forEach(function (q, i) { var b = q[0], s = q[1], k = Math.max(0, up - i * 0.04); b.position.y += 0.2 * k + 0.012 * Math.sin(p * 18 + i) * bump(p, 0.4, 0.78); b.position.x += s * 0.07 * k; b.rotation.y += s * 1.2 * k; b.rotation.z += -s * 0.18 * k; });
      P.root.scale.y *= 1 - 0.04 * bump(p, 0.94, 1);
      P.ledM.emissiveIntensity = 0.9 + 1.6 * bump(p, 0.36, 0.7);
      K.ringAt(seg(p, 0.38, 0.78), 0.55, true, [0, 0.5, 0.06]); K.haloAt(bump(p, 0.36, 0.8) * 0.6, [0, 0.48, 0]); K.sparkAt(p, 0.38, [0, 0.5, 0.08]);
    }, [0.44, 0.3, 0.2]);

    // 2 ─ Smart speaker: the light ring wakes and spins while it listens, then it speaks: the fabric pulses and sound rings roll out.
    F('speaker', 'Smart speaker', 'product', 'speaker voice assistant audio sound smart home device listen podcast', 'Speaks', function (m) {
      var fab = H.matte(m.body.color.getHex(), 0.9, 'fabric'), ring = H.lamp(0x7FE3FF, 0.15, 'lightRing');
      var shell = M(H.lathe([0, 0, 0.19, 0, 0.205, 0.012, 0.212, 0.04, 0.212, 0.36, 0.204, 0.388, 0.185, 0.4, 0, 0.4], 64), fab, 'fabricShell');
      var band = M(H.cyl(0.214, 0.214, 0.03, 64), m.accent, 'baseBand', [0, 0.02, 0]);
      var top = M(H.cyl(0.182, 0.182, 0.012, 64), m.dark, 'topGlass', [0, 0.404, 0]);
      var full = M(H.tor(0.158, 0.011, null, 12, 72), ring, 'ringFull', [0, 0.412, 0], [PI / 2, 0, 0]);
      var arc = M(H.tor(0.158, 0.012, PI * 0.7, 12, 48), ring, 'ringArc', null, [PI / 2, 0, 0]);
      var spin = grp('ringSpin', [arc], [0, 0.413, 0]);
      var mic = [0, 1, 2, 3].map(function (i) { var a = i * PI / 2 + PI / 4; return M(H.sph(0.008, 10, 8), m.accent, 'mic' + i, [Math.cos(a) * 0.1, 0.411, Math.sin(a) * 0.1]); });
      var bodyG = grp('speakerBody', [shell, band, top, full, spin].concat(mic));
      return { root: grp('speaker', [bodyG]), bodyG: bodyG, spin: spin, arc: arc, full: full, ring: ring };
    }, function (p, P, K) {
      var listen = p > 0.04 && p < 0.36, talk = Math.max(bump(p, 0.36, 0.47), bump(p, 0.49, 0.6) * 0.8, bump(p, 0.62, 0.73) * 0.6);
      P.arc.visible = listen; P.full.visible = !listen;
      P.spin.rotation.y = -E.io(seg(p, 0.04, 0.36)) * PI * 4;
      P.ring.emissiveIntensity = listen ? 0.15 + 1.3 * seg(p, 0.04, 0.14) : p < 0.36 ? 0.15 : 0.15 + 1.3 * (1 - seg(p, 0.74, 0.92));
      P.bodyG.scale.set(1 + talk * 0.05, 1 + talk * 0.025, 1 + talk * 0.05);
      K.ringAt(seg(p, 0.38, 0.82), 0.6, true, [0, 0.22, 0.1]); K.haloAt(talk * 0.55, [0, 0.44, 0]);
    }, [0.46, 0.22, 0.2]);

    // 3 ─ VR headset: the visor goes dark and the headset dips, then it rises to meet you, flickers once and floods with light.
    F('vr', 'VR headset', 'product', 'vr headset virtual reality ar immersive goggles device demo spatial', 'Boots up', function (m, K, fin) {
      var visor = H.lamp(fin.glow, 0.55, 'visorLight');
      var shell = M(rbox(0.56, 0.3, 0.2, 0.12), m.body, 'shell');
      var face = M(rbox(0.5, 0.25, 0.02, 0.1), m.dark, 'visorGlass', [0, 0, 0.105]);
      var glowP = M(new H.T.ShapeGeometry(H.rrect(0.44, 0.19, 0.07), 10), visor, 'visorGlow', [0, 0, 0.117]);
      var foam = M(rbox(0.5, 0.24, 0.07, 0.1), H.matte(0x2A2D38, 0.95, 'foam'), 'facePad', [0, 0, -0.13]);
      var strap = M(H.tube([[-0.27, 0, -0.06], [-0.31, 0.02, -0.26], [0, 0.05, -0.44], [0.31, 0.02, -0.26], [0.27, 0, -0.06]], 0.026, 48), m.detail, 'strap');
      var cams = [-0.19, 0.19].map(function (x, i) { return M(H.sph(0.022, 16, 12), m.accent, 'camera' + i, [x, 0.08, 0.118]); });
      var head = grp('head', [shell, face, glowP, foam, strap].concat(cams), [0, 0.32, 0.05]);
      return { root: grp('vr', [head]), head: head, visor: visor };
    }, function (p, P, K) {
      var dip = bump(p, 0, 0.16), rise = E.back(seg(p, 0.16, 0.42), 1.3) * (1 - E.io(seg(p, 0.72, 0.96)));
      P.head.position.y += -0.04 * dip + 0.05 * rise; P.head.rotation.x = 0.14 * dip - 0.1 * rise;
      var on = seg(p, 0.3, 0.4) * (1 - 0.75 * bump(p, 0.355, 0.385));
      P.visor.emissiveIntensity = p < 0.14 ? 0.55 - 0.5 * seg(p, 0, 0.1) : 0.05 + on * (1.4 - 0.85 * seg(p, 0.7, 0.95));
      K.haloAt(bump(p, 0.36, 0.76) * 0.9, [0, 0.33, 0.22]); K.sparkAt(p, 0.4, [0.22, 0.44, 0.16]); K.ringAt(seg(p, 0.38, 0.8), 0.5);
    }, [0.52, 0.3, 0.12]);

    // 4 ─ Drone: the rotors spin up and blur, it lifts off in a puff, tilts into a hover, then sets down softly.
    F('drone', 'Drone', 'product', 'drone quadcopter flying camera aerial delivery launch footage', 'Takes off', function (m) {
      var blur = H.flat(0xFFFFFF, { transparent: true, opacity: 0, depthWrite: false }, 'rotorBlur');
      var body = M(rbox(0.2, 0.07, 0.28, 0.04), m.body, 'body', [0, 0.08, 0]);
      var dome = M(H.sph(0.085, 32, 20), m.body, 'canopy', [0, 0.115, -0.02], null, [1, 0.5, 1.25]);
      var arms = [PI / 4, -PI / 4].map(function (a, i) { return M(rbox(0.62, 0.024, 0.034, 0.012), m.dark, 'arm' + i, [0, 0.08, 0], [0, a, 0]); });
      var props = [], pods = [];
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s, i) {
        var x = s[0] * 0.155, z = s[1] * 0.155;
        pods.push(M(H.cyl(0.028, 0.028, 0.045, 24), m.accent, 'motor' + i, [x, 0.1, z]));
        props.push(grp('rotor' + i, [M(rbox(0.2, 0.026, 0.006, 0.012), m.white, 'blade' + i, null, [PI / 2, 0, 0]), M(H.cyl(0.105, 0.105, 0.002, 32), blur, 'blurDisc' + i)], [x, 0.127, z]));
      });
      var gimbal = M(H.sph(0.034, 20, 14), m.dark, 'gimbal', [0, 0.03, 0.11]), lens = M(H.sph(0.016, 14, 10), m.glass, 'lens', [0, 0.03, 0.142]);
      var skids = [-0.07, 0.07].map(function (x, i) { return M(rbox(0.016, 0.05, 0.2, 0.006), m.dark, 'skid' + i, [x, 0.025, 0]); });
      var craft = grp('craft', [body, dome].concat(arms, pods, props, [gimbal, lens], skids));
      return { root: grp('drone', [craft]), craft: craft, props: props, blur: blur };
    }, function (p, P, K, t) {
      var spinUp = seg(p, 0.04, 0.24), ang = p * 70 * (0.2 + 0.8 * spinUp);
      P.props.forEach(function (r, i) { r.rotation.y = (i % 2 ? -1 : 1) * ang; });
      P.blur.opacity = 0.32 * spinUp * (1 - seg(p, 0.9, 1));
      var air = E.out(seg(p, 0.22, 0.42)) * (1 - E.io(seg(p, 0.72, 0.92))), y = 0.2 * air + 0.012 * Math.sin((t || 0) * 7) * air;
      P.craft.position.y += y; P.craft.rotation.x = 0.16 * bump(p, 0.4, 0.72) - 0.05 * bump(p, 0.2, 0.3); P.craft.rotation.z = 0.06 * wob(p, 0.42, 0.72, 2);
      H.sq(P.craft, 1 - 0.07 * bump(p, 0.9, 0.98) - 0.05 * bump(p, 0.14, 0.22));
      K.shadowAt(y); K.puffAt(p, 0.2); K.ringAt(seg(p, 0.22, 0.56), 0.55);
    }, [0.48, 0.2, 0.22]);

    // 5 ─ Printer: the page draws back in, then feeds out line by line with a shudder and lands showing a green check.
    F('printer', 'Printer', 'product', 'printer print paper document office report output invoice', 'Prints', function (m) {
      var led = H.lamp(S.green, 1, 'printerLed');
      var stair = function (k) { return k - Math.sin(k * PI * 12) / (PI * 12); };
      var body = M(rbox(0.62, 0.2, 0.42, 0.06), m.body, 'body', [0, 0.1, 0]);
      var top = M(rbox(0.5, 0.3, 0.01, 0.03), m.dark, 'topPanel', [0, 0.201, -0.02], [-PI / 2, 0, 0]);
      var slot = M(rbox(0.48, 0.03, 0.02, 0.012), m.dark, 'outputSlot', [0, 0.12, 0.205]);
      var tray = M(rbox(0.5, 0.32, 0.02, 0.02), m.accent, 'inputTray', [0, 0.28, -0.265], [-0.55, 0, 0]);
      var stack = M(rbox(0.46, 0.3, 0.012, 0.01), m.white, 'paperStack', [0, 0.29, -0.25], [-0.55, 0, 0]);
      var light = M(H.sph(0.014, 14, 10), led, 'led', [0.22, 0.208, 0.15]);
      var page = H.painted(256, 192, 0.4, 0.29, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = '#D9D3CC'; for (var i = 0; i < 6; i++) x.fillRect(24, 26 + i * 20, 150 - (i % 3) * 30, 8); x.fillStyle = '#1FAA6E'; x.beginPath(); x.arc(200, 140, 30, 0, PI * 2); x.fill(); x.strokeStyle = '#FFFFFF'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(186, 141); x.lineTo(197, 152); x.lineTo(216, 128); x.stroke(); }, 'printedPage');
      page.rotation.x = -PI / 2; page.position.y = 0.0035;
      var sheet = grp('sheet', [M(rbox(0.42, 0.31, 0.004, 0.004), m.white, 'sheet', null, [-PI / 2, 0, 0]), page], [0, 0.118, 0.02]);
      return { root: grp('printer', [body, top, slot, tray, stack, light, sheet]), body: body, sheet: sheet, led: led, stair: stair };
    }, function (p, P, K) {
      var pull = p < 0.14, k = pull ? 1 - E.in(seg(p, 0, 0.1)) : P.stair(seg(p, 0.16, 0.44));
      P.sheet.position.z += 0.32 * k; P.sheet.rotation.x = 0.08 * k;
      P.body.position.x += 0.004 * Math.sin(p * 140) * bump(p, 0.16, 0.44);
      P.led.emissiveIntensity = 0.08 + 1.1 * (pull ? 1 - seg(p, 0, 0.06) : seg(p, 0.42, 0.5));
      K.sparkAt(p, 0.45, [0.1, 0.16, 0.46]); K.ringAt(seg(p, 0.45, 0.8), 0.5); K.haloAt(bump(p, 0.44, 0.76) * 0.6, [0.08, 0.2, 0.4]);
    }, [0.5, 0.18, 0.28]);

    // 6 ─ Wi-Fi router: the antennas fold down, spring upright, the lights run left to right and three signal arcs ripple out.
    F('router', 'Wi-Fi router', 'product', 'router wifi wireless internet network connect signal online setup', 'Connects', function (m) {
      var body = M(rbox(0.62, 0.1, 0.34, 0.05), m.body, 'body', [0, 0.06, 0]);
      var feet = [-0.24, 0.24].map(function (x, i) { return M(rbox(0.08, 0.012, 0.28, 0.006), m.dark, 'foot' + i, [x, 0.006, 0]); });
      var strip = M(rbox(0.42, 0.03, 0.006, 0.012), m.dark, 'ledStrip', [0, 0.065, 0.171]);
      var leds = [], lm = [];
      for (var i = 0; i < 5; i++) { var mm = H.lamp(S.green, 1.2, 'led' + i); lm.push(mm); leds.push(M(H.sph(0.011, 12, 8), mm, 'led' + i, [-0.16 + i * 0.08, 0.065, 0.176])); }
      var ants = [-0.22, 0, 0.22].map(function (x, i) { return grp('antenna' + i, [M(H.cyl(0.018, 0.022, 0.3, 20), m.dark, 'mast' + i, [0, 0.15, 0]), M(H.sph(0.022, 16, 12), m.dark, 'tip' + i, [0, 0.3, 0]), M(H.cyl(0.028, 0.028, 0.03, 20), m.accent, 'joint' + i)], [x, 0.11, -0.13]); });
      var wave = H.lamp(S.blue, 0.7, 'signal');
      var arcs = [0.11, 0.18, 0.25].map(function (r, i) { return M(H.tor(r, 0.013, PI / 2, 10, 32), wave, 'signalArc' + i, [0, 0.42, 0.06], [0, 0, PI / 4]); });
      return { root: grp('router', [body, strip].concat(feet, leds, ants, arcs)), ants: ants, lm: lm, arcs: arcs };
    }, function (p, P, K) {
      var fold = E.io(bump(p, 0, 0.22)), spring = wob(p, 0.22, 0.52, 3);
      P.ants.forEach(function (a, i) { a.rotation.x = -1.1 * fold + 0.22 * spring; a.rotation.z = (1 - i) * (0.2 + 0.12 * spring); });
      P.lm.forEach(function (mm, i) { mm.emissiveIntensity = 0.04 + 1.2 * (p < 0.12 ? 1 - seg(p, 0, 0.08) : seg(p, 0.28 + i * 0.04, 0.32 + i * 0.04)); });
      P.arcs.forEach(function (a, i) { var s = p < 0.12 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.38 + i * 0.05, 0.46 + i * 0.05), 1.8); a.visible = s > 0.01; a.scale.setScalar(Math.max(0.01, s)); });
      K.ringAt(seg(p, 0.4, 0.8), 0.55); K.sparkAt(p, 0.5, [0, 0.62, 0.06]);
    }, [0.5, 0.24, 0.16]);

    // 7 ─ Payment card: it leans back, taps forward, contactless waves ring out and a green check pops above it.
    F('paycard', 'Payment card', 'product', 'credit card payment contactless pay checkout bank debit buy purchase', 'Taps to pay', function (m) {
      var card = M(rbox(0.62, 0.39, 0.018, 0.035), m.body, 'card');
      var chip = M(rbox(0.09, 0.07, 0.008, 0.014), m.goldm, 'chip', [-0.18, 0.04, 0.011]);
      var wave = [0.026, 0.044, 0.062].map(function (r, i) { return M(H.tor(r, 0.006, PI / 2, 8, 20), m.white, 'contactless' + i, [0.2, 0.05, 0.011], [0, 0, -PI / 4]); });
      var num = H.label('\u2022\u2022\u2022\u2022  4242', { pw: 0.36, ph: 0.06, size: 64, w: 512, h: 96, name: 'cardNumber' }); num.position.set(-0.06, -0.1, 0.0105);
      var stripe = M(rbox(0.62, 0.07, 0.004, 0.002), m.dark, 'stripe', [0, 0.1, -0.011]);
      var face = grp('cardFace', [card, chip, num, stripe].concat(wave), [0, 0.32, 0]);
      var badge = okBadge(m, 0.075, [0.26, 0.6, 0.06]);
      return { root: grp('paycard', [face, badge]), face: face, badge: badge };
    }, function (p, P, K) {
      var lean = bump(p, 0, 0.16), tap = E.in(seg(p, 0.16, 0.34)) * (1 - E.back(seg(p, 0.36, 0.62), 1.6));
      P.face.position.z += 0.14 * tap; P.face.rotation.x = -0.22 * lean + 0.3 * tap; P.face.rotation.y = 0.2 * lean;
      var s = E.back(seg(p, 0.38, 0.52), 2) * (1 - E.in(seg(p, 0.84, 0.96)));
      P.badge.visible = s > 0.01; P.badge.scale.setScalar(Math.max(0.01, s)); P.badge.position.y += 0.05 * s;
      K.ringAt(seg(p, 0.35, 0.72), 0.5, true, [0, 0.32, 0.2]); K.sparkAt(p, 0.4, [0.26, 0.62, 0.08]); K.haloAt(bump(p, 0.36, 0.72) * 0.6, [0.2, 0.5, 0]);
    }, [0.5, 0.34, 0.1]);

    // 8 ─ Card terminal: a card swoops in and taps, the screen turns green with a check and a receipt rolls out the top.
    F('posterminal', 'Card terminal', 'product', 'pos terminal card reader payment checkout retail approve receipt store', 'Approves', function (m) {
      var shell = M(rbox(0.32, 0.52, 0.12, 0.05), m.body, 'terminal');
      var idle = H.painted(160, 128, 0.25, 0.19, function (x, w) { x.fillStyle = '#16181F'; x.fillRect(0, 0, w, 128); x.fillStyle = '#FFFFFF'; x.font = '700 40px ' + H.FONT; x.textAlign = 'center'; x.fillText('$24', w / 2, 72); x.fillStyle = '#9A93A0'; x.font = '500 17px ' + H.FONT; x.fillText('Tap card', w / 2, 102); }, 'screenIdle');
      var ok = H.painted(160, 128, 0.25, 0.19, function (x, w) { x.fillStyle = '#1FAA6E'; x.fillRect(0, 0, w, 128); x.strokeStyle = '#FFFFFF'; x.lineWidth = 12; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(52, 66); x.lineTo(72, 86); x.lineTo(110, 44); x.stroke(); }, 'screenApproved');
      idle.position.set(0, 0.11, 0.061); ok.position.set(0, 0.11, 0.0614);
      var keys = []; for (var r = 0; r < 4; r++) for (var c = 0; c < 3; c++) keys.push(M(rbox(0.07, 0.04, 0.014, 0.012), r === 3 && c === 2 ? m.green : m.white, 'key' + r + c, [-0.085 + c * 0.085, -0.07 - r * 0.052, 0.062]));
      var slot = M(rbox(0.22, 0.02, 0.04, 0.008), m.dark, 'receiptSlot', [0, 0.262, -0.01]);
      var paper = grp('receiptRoll', [M(rbox(0.19, 0.2, 0.003, 0.003), m.white, 'receipt', [0, 0.1, 0])], [0, 0.262, -0.01]);
      var unit = grp('unit', [shell, idle, ok, slot, paper].concat(keys), [0, 0.28, 0]); unit.rotation.x = -0.3;
      var card = grp('card', [M(rbox(0.26, 0.165, 0.012, 0.022), m.accent, 'tapCard'), M(rbox(0.05, 0.04, 0.006, 0.01), m.goldm, 'tapChip', [-0.07, 0.02, 0.008])], [0.3, 0.64, 0.22]);
      card.rotation.set(-0.1, -0.5, 0.2);
      return { root: grp('posterminal', [unit, card]), unit: unit, idle: idle, ok: ok, paper: paper, card: card };
    }, function (p, P, K) {
      var k = E.io(seg(p, 0.08, 0.34)) * (1 - E.io(seg(p, 0.46, 0.68)));
      P.card.position.x += -0.3 * k; P.card.position.y += -0.22 * k; P.card.position.z += -0.13 * k;
      P.card.rotation.x += -0.2 * k; P.card.rotation.y += 0.5 * k; P.card.rotation.z += -0.2 * k;
      H.sq(P.unit, 1 - 0.04 * bump(p, 0.34, 0.42));
      var okOn = p >= 0.37 && p < 0.92; P.ok.visible = okOn; P.idle.visible = !okOn;
      var g = E.out(seg(p, 0.42, 0.7)) * (1 - E.in(seg(p, 0.84, 0.95))); P.paper.visible = g > 0.01; P.paper.scale.y = Math.max(0.01, g);
      K.ringAt(seg(p, 0.36, 0.72), 0.45, true, [0, 0.42, 0.12]); K.sparkAt(p, 0.38, [0, 0.46, 0.12]); K.haloAt(bump(p, 0.37, 0.72) * 0.6, [0, 0.42, 0.1]);
    }, [0.5, 0.34, 0.12]);

    // 9 ─ USB drive: it backs up, pushes into the port with a click, a spark jumps and the light starts to blink.
    F('usb', 'USB drive', 'product', 'usb drive stick storage plug port data transfer file backup', 'Plugs in', function (m) {
      var led = H.lamp(S.blue, 0.05, 'usbLed');
      var edge = M(rbox(0.36, 0.18, 0.3, 0.04), m.dark, 'laptopEdge', [0, 0.09, -0.2]);
      var bezel = M(rbox(0.15, 0.075, 0.01, 0.012), m.accent, 'portBezel', [0, 0.1, -0.052]);
      var hole = M(rbox(0.12, 0.05, 0.02, 0.006), H.matte(0x050608, 0.9, 'portHole'), 'port', [0, 0.1, -0.049]);
      var stickBody = M(rbox(0.13, 0.055, 0.28, 0.024), m.body, 'stickBody');
      var plug = M(rbox(0.11, 0.042, 0.11, 0.006), m.satin, 'connector', [0, 0, -0.19]);
      var pins = [-0.025, 0.025].map(function (x, i) { return M(rbox(0.024, 0.012, 0.004, 0.002), m.dark, 'contact' + i, [x, 0.022, -0.19]); });
      var light = M(rbox(0.03, 0.012, 0.03, 0.006), led, 'led', [0, 0.031, 0.08]);
      var stick = grp('stick', [stickBody, plug, light].concat(pins), [0, 0.1, 0.24]);
      return { root: grp('usb', [edge, bezel, hole, stick]), stick: stick, led: led };
    }, function (p, P, K) {
      var back = bump(p, 0, 0.14), push = E.in(seg(p, 0.14, 0.34)) * (1 - E.io(seg(p, 0.82, 0.96)));
      P.stick.position.z += 0.05 * back - 0.11 * push;
      H.sq(P.stick, 1 - 0.08 * bump(p, 0.33, 0.4));
      var on = seg(p, 0.36, 0.42) * (1 - seg(p, 0.82, 0.9));
      P.led.emissiveIntensity = 0.05 + on * (1.1 + 0.5 * Math.sin(p * 60));
      K.sparkAt(p, 0.34, [0, 0.12, -0.04]); K.ringAt(seg(p, 0.34, 0.7), 0.42); K.haloAt(bump(p, 0.34, 0.6) * 0.5, [0, 0.14, 0]);
    }, [0.46, 0.14, 0.2]);

    // 10 ─ Processor: it lifts, slams into its socket, sparks fly and the board lights up trace by trace.
    F('chip', 'Processor chip', 'product', 'chip cpu processor ai compute silicon hardware performance fast', 'Powers on', function (m, K, fin) {
      var board = M(rbox(0.74, 0.74, 0.04, 0.05), H.gloss(0x1C3B33, { roughness: 0.42 }, 'pcb'), 'board', [0, 0.02, 0], [-PI / 2, 0, 0]);
      var traces = [], tm = [];
      for (var i = 0; i < 8; i++) {
        var a = i * PI / 4 + PI / 8, mm = H.lamp(fin.glow, 0.7, 'trace' + i); tm.push(mm);
        traces.push(M(new H.T.BoxGeometry(0.17, 0.006, 0.014), mm, 'trace' + i, [Math.cos(a) * 0.255, 0.043, Math.sin(a) * 0.255], [0, -a, 0]));
        traces.push(M(H.cyl(0.018, 0.018, 0.008, 16), m.goldm, 'pad' + i, [Math.cos(a) * 0.34, 0.044, Math.sin(a) * 0.34]));
      }
      var pkg = M(rbox(0.3, 0.3, 0.05, 0.03), m.body, 'package', null, [-PI / 2, 0, 0]);
      var die = M(rbox(0.15, 0.15, 0.016, 0.02), m.accent, 'die', [0, 0.032, 0], [-PI / 2, 0, 0]);
      var pins = [];
      for (var s = 0; s < 4; s++) for (var k = 0; k < 6; k++) { var o = -0.1 + k * 0.04, pos = s === 0 ? [o, -0.012, 0.165] : s === 1 ? [o, -0.012, -0.165] : s === 2 ? [0.165, -0.012, o] : [-0.165, -0.012, o]; pins.push(M(new H.T.BoxGeometry(s < 2 ? 0.016 : 0.04, 0.01, s < 2 ? 0.04 : 0.016), m.goldm, 'pin' + s + k, pos)); }
      var chipG = grp('chip', [pkg, die].concat(pins), [0, 0.07, 0]);
      return { root: grp('processor', [board, chipG].concat(traces)), chipG: chipG, tm: tm };
    }, function (p, P, K) {
      var lift = E.out(seg(p, 0, 0.14)) * (1 - E.in(seg(p, 0.14, 0.3)));
      P.chipG.position.y += 0.16 * lift; P.chipG.rotation.y = 0.3 * lift;
      H.sq(P.chipG, 1 - 0.12 * bump(p, 0.29, 0.36));
      P.tm.forEach(function (mm, i) { var t0 = 0.32 + i * 0.025; mm.emissiveIntensity = p < 0.12 ? 0.68 - 0.6 * seg(p, 0, 0.1) : 0.08 + seg(p, t0, t0 + 0.04) * (1.5 - 0.9 * seg(p, 0.75, 0.95)); });
      K.ringAt(seg(p, 0.3, 0.66), 0.62); K.sparkAt(p, 0.3, [0, 0.1, 0]); K.haloAt(bump(p, 0.32, 0.78) * 0.7, [0, 0.12, 0]);
    }, [0.5, 0.06, 0.55]);

    // 11 ─ QR code: the scan corners pinch in, a laser line sweeps top to bottom and a green check pops in the corner.
    F('qrcode', 'QR code', 'product', 'qr code scan link mobile ticket menu check in event', 'Scans', function (m) {
      var r = H.rng(11), N = 21, mod = [];
      for (var y = 0; y < N; y++) { mod.push([]); for (var x = 0; x < N; x++) mod[y].push(r() > 0.52); }
      var finder = function (cx, cy) {
        for (var i = -1; i < 8; i++) [[cx + i, cy - 1], [cx + i, cy + 7], [cx - 1, cy + i], [cx + 7, cy + i]].forEach(function (q) { if (q[0] >= 0 && q[1] >= 0 && q[0] < N && q[1] < N) mod[q[1]][q[0]] = false; });
        for (var yy = 0; yy < 7; yy++) for (var xx = 0; xx < 7; xx++) mod[cy + yy][cx + xx] = xx === 0 || yy === 0 || xx === 6 || yy === 6 || (xx > 1 && xx < 5 && yy > 1 && yy < 5);
      };
      finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
      var code = H.painted(256, 256, 0.4, 0.4, function (x, w) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, w); x.fillStyle = '#16181F'; var c = w / (N + 2); for (var yy = 0; yy < N; yy++) for (var xx = 0; xx < N; xx++) if (mod[yy][xx]) x.fillRect((xx + 1) * c, (yy + 1) * c, c + 0.6, c + 0.6); }, 'qrModules');
      code.position.z = 0.0205;
      var plate = M(rbox(0.5, 0.5, 0.04, 0.05), m.white, 'plate');
      var cornerMat = H.gloss(m.body.color.getHex(), null, 'scanCorners');
      var corners = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(function (s, i) { return grp('corner' + i, [M(rbox(0.11, 0.026, 0.02, 0.012), cornerMat, 'cornerH' + i, [-s[0] * 0.042, 0, 0]), M(rbox(0.026, 0.11, 0.02, 0.012), cornerMat, 'cornerV' + i, [0, -s[1] * 0.042, 0])], [s[0] * 0.27, s[1] * 0.27, 0.03]); });
      var laser = M(H.plane(0.46, 0.016), H.lamp(0xFF3B5C, 1.4, 'laser'), 'scanLine', [0, 0.2, 0.027]);
      var badge = okBadge(m, 0.065, [0.25, -0.25, 0.06]);
      var card = grp('card', [plate, code, laser, badge].concat(corners), [0, 0.33, 0]); card.rotation.x = -0.12;
      return { root: grp('qrcode', [card]), corners: corners, laser: laser, badge: badge, cornerMat: cornerMat, base: m.body.color.getHex() };
    }, function (p, P, K) {
      var pinch = bump(p, 0, 0.15);
      P.corners.forEach(function (c) { c.position.x *= 1 - 0.12 * pinch; c.position.y *= 1 - 0.12 * pinch; });
      P.laser.visible = p > 0.15 && p < 0.42; P.laser.position.y = 0.2 - 0.4 * E.io(seg(p, 0.15, 0.42));
      var s = E.back(seg(p, 0.42, 0.56), 2) * (1 - E.in(seg(p, 0.86, 0.97)));
      P.badge.visible = s > 0.01; P.badge.scale.setScalar(Math.max(0.01, s));
      P.cornerMat.color.setHex(p >= 0.42 && p < 0.9 ? S.green : P.base);
      K.sparkAt(p, 0.43, [0.25, 0.1, 0.1]); K.ringAt(seg(p, 0.42, 0.78), 0.5, true, [0, 0.33, 0.06]);
    }, [0.46, 0.33, 0.08]);

    // 12 ─ Webcam: the privacy shutter snaps shut, slides open with a bounce, the light turns green and the lens focuses.
    F('webcam', 'Webcam', 'product', 'webcam camera video call record live stream meeting zoom', 'Goes live', function (m, K) {
      var led = H.lamp(S.green, 0.9, 'liveLed'), iris = H.lamp(0x6FA8FF, 0.6, 'iris');
      var monitor = M(rbox(0.8, 0.3, 0.04, 0.02), m.satin, 'monitorTop', [0, 0.15, -0.06]);
      var scr = new H.T.Mesh(new H.T.PlaneGeometry(0.76, 0.27), new H.T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.name = 'screen'; scr.material.name = 'monitorScreen'; scr.position.set(0, 0.15, -0.039);
      var clip = M(rbox(0.12, 0.1, 0.1, 0.03), m.dark, 'clip', [0, 0.345, -0.06]);
      var body = M(H.capsule(0.075, 0.26, 32), m.body, 'camBody', null, [0, 0, PI / 2]);
      var ring = M(H.cyl(0.058, 0.058, 0.03, 40), m.accent, 'lensRing', [0, 0, 0.065], [PI / 2, 0, 0]);
      var barrel = M(H.cyl(0.046, 0.046, 0.032, 40), m.dark, 'lensBarrel', [0, 0, 0.07], [PI / 2, 0, 0]);
      var glass = M(H.sph(0.04, 28, 16), m.glass, 'lensGlass', [0, 0, 0.084], null, [1, 1, 0.45]);
      var irisM = M(H.tor(0.026, 0.005, null, 8, 32), iris, 'iris', [0, 0, 0.088]);
      var light = M(H.sph(0.011, 12, 8), led, 'led', [0.13, 0.02, 0.06]);
      var shutter = M(rbox(0.12, 0.12, 0.012, 0.05), m.white, 'shutter', [0.12, 0, 0.09]);
      var cam = grp('cam', [body, ring, barrel, glass, irisM, light, shutter], [0, 0.46, -0.02]);
      return { root: grp('webcam', [monitor, scr, clip, cam]), cam: cam, shutter: shutter, led: led, irisM: irisM };
    }, function (p, P, K) {
      var close = E.out(seg(p, 0, 0.1)) * (1 - E.back(seg(p, 0.16, 0.38), 1.6));
      P.shutter.position.x -= 0.12 * close;
      var live = !(p > 0.06 && p < 0.34), c = live ? S.green : S.red; P.led.color.setHex(c); P.led.emissive.setHex(c); P.led.emissiveIntensity = 0.9 + 0.5 * bump(p, 0.36, 0.5);
      P.irisM.scale.setScalar(1 + 0.4 * wob(p, 0.38, 0.72, 3));
      P.cam.rotation.y = 0.08 * wob(p, 0.4, 0.7, 2);
      K.haloAt(bump(p, 0.36, 0.72) * 0.6, [0, 0.46, 0.12]); K.ringAt(seg(p, 0.38, 0.74), 0.4, true, [0, 0.46, 0.1]); K.sparkAt(p, 0.39, [0.1, 0.52, 0.1]);
    }, [0.5, 0.32, 0.08]);

    // 13 ─ Ring light: it switches off, then flickers once and blooms on; the phone turns to landscape and back.
    F('ringlight', 'Ring light', 'product', 'ring light creator selfie stream video studio lighting tiktok reels film', 'Lights up', function (m) {
      var lampM = H.lamp(0xFFF1DC, 0.95, 'ringLamp');
      var housing = M(H.tor(0.22, 0.034, null, 16, 72), m.body, 'housing', [0, 0, -0.012]);
      var tube = M(H.tor(0.22, 0.022, null, 12, 72), lampM, 'ringTube', [0, 0, 0.016]);
      var phone = grp('phone', [M(rbox(0.11, 0.21, 0.014, 0.02), m.dark, 'phone'), M(rbox(0.13, 0.024, 0.03, 0.008), m.accent, 'clamp', [0, -0.1, 0])], [0, 0, 0.02]);
      var arm = M(H.cyl(0.008, 0.008, 0.2, 10), m.accent, 'holderArm', [0, -0.13, 0]);
      var head = grp('lightHead', [housing, tube, arm, phone], [0, 0.62, 0]);
      var pole = M(H.cyl(0.014, 0.014, 0.42, 16), m.satin, 'pole', [0, 0.37, 0]);
      var hub = M(H.cyl(0.03, 0.03, 0.05, 16), m.dark, 'hub', [0, 0.16, 0]);
      var legs = [0, 1, 2].map(function (i) { var a = i * PI * 2 / 3 + 0.3, g = grp('leg' + i, [M(H.cyl(0.011, 0.011, 0.24, 10), m.dark, 'legRod' + i, [0, -0.12, 0])], [0, 0.16, 0]); g.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75); return g; });
      return { root: grp('ringlight', [head, pole, hub].concat(legs)), lampM: lampM, phone: phone };
    }, function (p, P, K) {
      var lvl = p < 0.14 ? 0.95 - 0.9 * seg(p, 0.02, 0.1) : 0.05 + 1.6 * seg(p, 0.2, 0.28) * (1 - 0.8 * bump(p, 0.3, 0.34)) * (1 - 0.45 * seg(p, 0.7, 0.92));
      P.lampM.emissiveIntensity = lvl;
      P.phone.rotation.z = -PI / 2 * E.back(seg(p, 0.44, 0.62), 1.5) * (1 - E.io(seg(p, 0.8, 0.95)));
      K.haloAt(Math.min(1, lvl * 0.6), [0, 0.62, 0.06]); K.sparkAt(p, 0.36, [0.2, 0.8, 0.04]);
    }, [0.62, 0.43, 0.06]);

    // 14 ─ Wireless charger: the phone lifts off, drops back onto the pad, the ring glows green and a bolt rises.
    F('charger', 'Wireless charger', 'product', 'wireless charger charging pad battery phone power energy', 'Charges', function (m, K) {
      var ringM = H.lamp(S.green, 0.6, 'chargeRing'), boltM = H.lamp(0xFFD27A, 0.9, 'bolt');
      var pad = M(H.lathe([0, 0, 0.2, 0, 0.215, 0.01, 0.22, 0.026, 0.205, 0.038, 0, 0.038], 64), m.body, 'pad');
      var top = M(H.cyl(0.18, 0.18, 0.004, 64), H.matte(0x22252E, 0.95, 'rubberTop'), 'rubber', [0, 0.04, 0]);
      var ring = M(H.tor(0.197, 0.006, null, 8, 72), ringM, 'ledRing', [0, 0.037, 0], [PI / 2, 0, 0]);
      var scr = new H.T.Mesh(new H.T.PlaneGeometry(0.27, 0.56), new H.T.MeshBasicMaterial({ map: K.screenTall, toneMapped: false })); scr.name = 'phoneScreen'; scr.material.name = 'phoneScreenMat'; scr.position.z = 0.0165;
      var ph = grp('phone', [M(rbox(0.3, 0.6, 0.03, 0.05), m.dark, 'phoneBody'), scr], [0, 0.058, 0.02]); ph.rotation.x = -PI / 2;
      var bolt = M(H.ext(H.path([0.02, 0.1, -0.05, -0.01, 0, -0.01, -0.02, -0.1, 0.05, 0.01, 0, 0.01]), 0.03, 0.006), boltM, 'bolt', [0, 0.26, 0.02]);
      return { root: grp('charger', [pad, top, ring, ph, bolt]), ph: ph, ringM: ringM, bolt: bolt, scr: scr };
    }, function (p, P, K) {
      var up = 0.16 * (E.out(seg(p, 0, 0.14)) - E.in(seg(p, 0.16, 0.36)));
      P.ph.position.y += up; P.ph.rotation.z = 0.15 * bump(p, 0.04, 0.32);
      P.ringM.emissiveIntensity = p < 0.36 ? 0.05 + 0.55 * (1 - seg(p, 0, 0.08)) : 0.05 + 1.4 * seg(p, 0.36, 0.42) * (1 - 0.6 * seg(p, 0.7, 0.95));
      var s = E.back(seg(p, 0.38, 0.5), 2) * (1 - seg(p, 0.8, 0.92));
      P.bolt.visible = s > 0.01; P.bolt.scale.setScalar(Math.max(0.01, s)); P.bolt.position.y += 0.1 * E.out(seg(p, 0.38, 0.6)); P.bolt.rotation.y = p * 3;
      P.scr.material.color.setScalar(p < 0.36 ? 1 - 0.6 * seg(p, 0.02, 0.1) : 0.4 + 0.6 * seg(p, 0.36, 0.44));
      K.ringAt(seg(p, 0.36, 0.7), 0.55); K.sparkAt(p, 0.37, [0, 0.1, 0.26]); K.haloAt(bump(p, 0.38, 0.8) * 0.7, [0, 0.3, 0]); K.shadowAt(up);
    }, [0.5, 0.12, 0.38]);

    // 15 ─ Foldable phone: it folds shut like a book, then opens with a slight overshoot as the big screen lights.
    F('foldphone', 'Foldable phone', 'product', 'foldable phone fold mobile flip screen device launch hardware', 'Unfolds', function (m, K) {
      var half = function (side) {
        var sx = side === 'L' ? -1 : 1, body = M(rbox(0.3, 0.6, 0.022, 0.05), m.body, side + 'Body', [sx * 0.152, 0, 0]);
        var geo = new H.T.PlaneGeometry(0.28, 0.57), uv = geo.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setX(i, 0.2 + uv.getX(i) * 0.3 + (side === 'L' ? 0 : 0.3));
        var mat = new H.T.MeshBasicMaterial({ map: K.screen, toneMapped: false }); mat.name = 'screen' + side;
        var s = new H.T.Mesh(geo, mat); s.name = 'screen' + side; s.position.set(sx * 0.148, 0, 0.0115);
        return grp('half' + side, [body, s]);
      };
      var L = half('L'), R = half('R'), hinge = M(H.cyl(0.014, 0.014, 0.58, 20), m.accent, 'hinge');
      var phone = grp('phone', [L, R, hinge], [0, 0.37, 0]); phone.rotation.x = -0.08;
      return { root: grp('foldphone', [phone]), L: L, R: R, phone: phone, sL: L.children[1].material, sR: R.children[1].material };
    }, function (p, P, K) {
      var fold = E.io(seg(p, 0, 0.18)) * (1 - E.back(seg(p, 0.24, 0.52), 1.25));
      P.R.rotation.y = -(PI - 0.1) * fold; P.phone.position.x -= 0.075 * fold;
      var b = Math.max(0.25, Math.min(1, 1 - 0.75 * seg(p, 0.02, 0.12) + 0.75 * seg(p, 0.42, 0.55)));
      P.sL.color.setScalar(b); P.sR.color.setScalar(b);
      K.ringAt(seg(p, 0.48, 0.8), 0.5, true, [0, 0.37, 0.05]); K.haloAt(bump(p, 0.45, 0.8) * 0.6, [0, 0.37, 0]); K.sparkAt(p, 0.5, [0.3, 0.66, 0.02]);
    }, [0.5, 0.36, 0.08]);

    // 16 ─ TV: the picture collapses to a line and goes dark, then a bright line opens back into the full picture.
    F('tv', 'TV', 'product', 'tv television screen broadcast stream video watch show premiere', 'Switches on', function (m, K) {
      var bezel = M(rbox(0.92, 0.54, 0.03, 0.02), m.dark, 'bezel');
      var back = M(rbox(0.6, 0.36, 0.05, 0.05), m.body, 'backShell', [0, -0.02, -0.035]);
      var scr = new H.T.Mesh(new H.T.PlaneGeometry(0.88, 0.5), new H.T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.name = 'screen'; scr.material.name = 'tvScreen'; scr.position.z = 0.0158;
      var lineM = H.flat(0xFFFFFF, { transparent: true, opacity: 0 }, 'scanGlow');
      var line = M(H.plane(0.88, 0.012), lineM, 'onLine', [0, 0, 0.017]);
      var panel = grp('panel', [bezel, back, scr, line], [0, 0.42, 0]);
      var neck = M(rbox(0.06, 0.14, 0.03, 0.01), m.satin, 'neck', [0, 0.1, -0.03]);
      var foot = M(rbox(0.38, 0.2, 0.024, 0.05), m.body, 'foot', [0, 0.012, 0], [-PI / 2, 0, 0]);
      return { root: grp('tv', [panel, neck, foot]), scr: scr, line: line, lineM: lineM };
    }, function (p, P, K) {
      var collapse = E.in(seg(p, 0, 0.12)), expand = E.out(seg(p, 0.3, 0.42));
      P.scr.scale.y = p < 0.3 ? 1 - 0.98 * collapse : 0.02 + 0.98 * expand;
      P.scr.visible = !(p >= 0.14 && p < 0.3);
      P.scr.material.color.setScalar(p < 0.14 ? 1 - 0.9 * seg(p, 0.08, 0.14) : 1);
      P.lineM.opacity = bump(p, 0.22, 0.4); P.line.scale.x = 0.05 + 0.95 * E.out(seg(p, 0.22, 0.3));
      K.haloAt(bump(p, 0.38, 0.72) * 0.7, [0, 0.42, 0.1]); K.ringAt(seg(p, 0.4, 0.76), 0.6, true, [0, 0.42, 0.06]);
    }, [0.54, 0.34, 0.06]);

    // Mouse: a sculpted wireless mouse (cream shell, lacquered buttons, a lit scroll wheel) on a dark pad. It slides back
    // and forward, clicks (the button dips, a ripple and sparks), the wheel spins and it glides an arc and returns.
    F('mouse', 'Mouse', 'product', 'mouse click computer pointer select scroll desktop', 'Clicks', function (m, K, fin) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, sx = 0.15, sy = 0.1, sz = 0.25;
      var shell = M(new T.SphereGeometry(1, 56, 28, 0, PI * 2, 0, PI / 2), m.white, 'shell', [0, 0.018, 0]); shell.scale.set(sx, sy, sz);
      var skirt = M(X.cyl(1, 1, 0.018, 56), m.dark, 'skirt', [0, 0.009, 0]); skirt.scale.set(sx, 1, sz);
      // Buttons: two patches of the same dome (front half, either side of the wheel), hinged near the top.
      var btn = function (ph0, name) { var b = M(new T.SphereGeometry(1, 24, 16, ph0, 0.57, 0.22, 1.1), m.body, name, [0, -0.098, -0.054]); b.scale.set(sx * 1.012, sy * 1.03, sz * 1.012); return grp(name + 'Hinge', [b], [0, 0.116, 0.054]); };
      var left = btn(PI / 2 - 0.6, 'leftButton'), right = btn(PI / 2 + 0.03, 'rightButton');
      var wheelM = X.lamp(fin && fin.glow != null ? fin.glow : 0xFF7AB8, 0.6, 'wheelLight');
      var wheel = grp('wheel', [M(X.cyl(0.024, 0.024, 0.022, 28), m.dark, 'scrollWheel', null, [0, 0, PI / 2]), M(X.tor(0.024, 0.003, null, 6, 32), wheelM, 'wheelRing', null, [0, PI / 2, 0])], [0, 0.105, 0.11]);
      var side = M(rbox(0.012, 0.03, 0.07, 0.006), m.dark, 'sideButton', [-0.148, 0.05, 0.02]);
      var pad = M(rbox(0.72, 0.5, 0.02, 0.08), m.dark, 'mousePad', [0, -0.01, 0], [PI / 2, 0, 0]);
      var mouse = grp('mouse', [skirt, shell, left, right, wheel, side]);
      return { root: grp('mouseScene', [pad, mouse]), mouse: mouse, left: left, wheel: wheel, wheelM: wheelM };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, PI = X.PI;
      var slide = -0.05 * bump(p, 0, 0.16) + 0.03 * E.out(seg(p, 0.14, 0.28)) * (1 - E.io(seg(p, 0.3, 0.4))), glide = Math.sin(seg(p, 0.5, 0.86) * PI);
      P.mouse.position.z += slide; P.mouse.position.x += 0.1 * glide; P.mouse.rotation.y += -0.25 * glide;
      P.left.rotation.x += 0.07 * bump(p, 0.3, 0.38);
      P.wheel.rotation.x += E.io(seg(p, 0.4, 0.9)) * PI * 4;   // two whole turns
      P.wheelM.emissiveIntensity = 0.6 + 2.6 * bump(p, 0.3, 0.7);
      K.ringAt(seg(p, 0.33, 0.7), 0.35); K.sparkAt(p, 0.33, [-0.05, 0.14, 0.08]); K.haloAt(bump(p, 0.3, 0.7) * 0.4, [0, 0.15, 0.08]);
    }, [0.42, 0.1, 0.45]);

    // 18 ─ Stylus: the old stroke rewinds away, then the pen draws a fresh swoosh in one confident move and taps down.
    F('stylus', 'Stylus and pad', 'product', 'stylus pen tablet draw design sketch write sign signature creative', 'Draws', function (m, K, fin) {
      var pad = M(rbox(0.66, 0.46, 0.03, 0.05), m.body, 'pad', [0, 0.015, 0], [-PI / 2, 0, 0]);
      var surf = M(rbox(0.58, 0.38, 0.004, 0.035), m.white, 'surface', [0, 0.032, 0], [-PI / 2, 0, 0]);
      var curve = new H.T.CatmullRomCurve3([[-0.22, 0.037, 0.08], [-0.12, 0.037, -0.08], [-0.02, 0.037, 0.06], [0.08, 0.037, -0.06], [0.2, 0.037, 0.02]].map(function (q) { return new H.T.Vector3(q[0], q[1], q[2]); }));
      var strokeGeo = new H.T.TubeGeometry(curve, 64, 0.009, 10, false);
      var stroke = M(strokeGeo, H.lamp(fin.glow, 0.6, 'ink'), 'stroke');
      var pen = grp('pen', [M(H.cyl(0.015, 0.015, 0.36, 24), m.accent, 'barrel', [0, 0.21, 0]), M(H.cone(0.015, 0.03, 24), m.dark, 'nib', [0, 0.015, 0], [PI, 0, 0]), M(H.cyl(0.0156, 0.0156, 0.06, 24), m.dark, 'grip', [0, 0.06, 0]), M(H.sph(0.015, 16, 10), m.dark, 'penCap', [0, 0.39, 0])]);
      pen.rotation.set(0.35, 0, -0.45);
      var penPos = grp('penPos', [pen], [0, 0, 0]);
      return { root: grp('stylus', [pad, surf, stroke, penPos]), curve: curve, strokeGeo: strokeGeo, penPos: penPos };
    }, function (p, P, K) {
      var k = p < 0.14 ? 1 - E.io(seg(p, 0, 0.12)) : E.io(seg(p, 0.16, 0.46));
      P.strokeGeo.setDrawRange(0, Math.floor(k * 64) * 10 * 6);
      var at = P.curve.getPointAt(Math.min(1, Math.max(0, k)));
      P.penPos.position.set(at.x, at.y + 0.05 * bump(p, 0, 0.16) + 0.03 * bump(p, 0.46, 0.56), at.z);
      K.sparkAt(p, 0.47, [0.2, 0.06, 0.02]); K.ringAt(seg(p, 0.46, 0.8), 0.35, false, [0.2, 0, 0.02]); K.haloAt(bump(p, 0.44, 0.8) * 0.5, [0, 0.1, 0]);
    }, [0.48, 0.14, 0.42]);

    // 19 ─ Power bank: the bars drain top-down, then fill one by one; at full it hops and glows.
    F('powerbank', 'Power bank', 'product', 'power bank battery charge energy portable full level capacity', 'Fills up', function (m) {
      var bars = [], bm = [];
      var body = M(rbox(0.26, 0.46, 0.1, 0.06), m.body, 'body');
      var win = M(rbox(0.18, 0.28, 0.006, 0.03), m.dark, 'meterWindow', [0, 0.02, 0.051]);
      for (var i = 0; i < 4; i++) { var mm = H.lamp(S.green, 1.1, 'bar' + i); bm.push(mm); bars.push(M(rbox(0.14, 0.046, 0.008, 0.012), mm, 'bar' + i, [0, -0.08 + i * 0.062, 0.056])); }
      var port = M(rbox(0.07, 0.016, 0.02, 0.006), m.dark, 'port', [0, -0.231, 0.02]);
      var bank = grp('bank', [body, win, port].concat(bars), [0, 0.245, 0]); bank.rotation.x = -0.12;
      var cable = M(H.tube([[0, 0.012, 0.03], [0.02, 0.012, 0.16], [0.16, 0.012, 0.24], [0.3, 0.012, 0.12]], 0.012, 40), m.dark, 'cable');
      var plug = M(rbox(0.04, 0.025, 0.07, 0.01), m.accent, 'plug', [0.3, 0.014, 0.1]);
      return { root: grp('powerbank', [bank, cable, plug]), bank: bank, bm: bm, bars: bars };
    }, function (p, P, K) {
      P.bm.forEach(function (mm, i) {
        var t0 = 0.16 + i * 0.075, on = p < 0.12 ? 1 - seg(p, (3 - i) * 0.022, (3 - i) * 0.022 + 0.02) : seg(p, t0, t0 + 0.03);
        mm.color.setHex(on > 0.5 ? S.green : 0x2A2D38); mm.emissiveIntensity = 0.02 + 1.1 * on;
        P.bars[i].scale.x = 1 + 0.25 * bump(p, t0, t0 + 0.06);
      });
      P.bank.position.y += 0.05 * bump(p, 0.42, 0.58);
      K.haloAt(bump(p, 0.42, 0.8) * 0.7, [0, 0.3, 0.06]); K.sparkAt(p, 0.43, [0, 0.5, 0.06]); K.ringAt(seg(p, 0.42, 0.78), 0.42);
    }, [0.46, 0.24, 0.12]);

    // 20 ─ App dock: the icons swell as the pointer passes, the middle app bounces twice to launch and its dot lights.
    F('dock', 'App dock', 'product', 'dock apps launch open desktop icons mac taskbar software', 'Launches', function (m) {
      var shelf = M(rbox(0.94, 0.24, 0.05, 0.1), m.white, 'shelf', [0, 0.025, 0], [-PI / 2, 0, 0]);
      var mats = [m.blue, m.green, m.body, m.amber, m.dark];
      var icons = mats.map(function (mm, i) { return grp('app' + i, [M(rbox(0.13, 0.13, 0.04, 0.034), mm, 'appTile' + i, [0, 0.065, 0]), M(rbox(0.055, 0.055, 0.008, 0.016), m.white, 'appGlyph' + i, [0, 0.065, 0.022])], [-0.32 + i * 0.16, 0.05, 0]); });
      var dotM = H.lamp(0xFFFFFF, 1, 'runDot');
      var dot = M(H.sph(0.013, 12, 8), dotM, 'runningDot', [0, 0.06, 0.09]);
      return { root: grp('dock', [shelf, dot].concat(icons)), icons: icons, dotM: dotM };
    }, function (p, P, K) {
      var cx = -0.55 + 0.55 * E.io(seg(p, 0.02, 0.3)), mag = seg(p, 0.02, 0.1) * (1 - seg(p, 0.78, 0.95));
      P.icons.forEach(function (g, i) {
        var x = -0.32 + i * 0.16, s = 1 + 0.42 * Math.exp(-Math.pow((x - cx) / 0.14, 2)) * mag;
        g.scale.setScalar(s); g.position.y += 0.02 * (s - 1);
        if (i === 2) { var k = seg(p, 0.34, 0.7); g.position.y += Math.abs(Math.sin(k * PI * 2)) * (1 - k) * 0.16; }
      });
      P.dotM.emissiveIntensity = p < 0.1 ? 1 - 0.95 * seg(p, 0, 0.08) : 0.05 + 0.95 * seg(p, 0.4, 0.46);
      K.ringAt(seg(p, 0.36, 0.7), 0.35, false, [0, 0.05, 0]); K.sparkAt(p, 0.42, [0, 0.32, 0]);
    }, [0.52, 0.12, 0.3]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
