/* Sheroo 3D · pack 2 of 8 · Product UI, agents and video tools · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var okBadge = function (m, r, pos) { var t = H.label('\u2713', { pw: r * 1.5, ph: r * 1.5, size: 110, w: 128, h: 128, name: 'okTick' }); t.position.z = 0.017; return grp('okBadge', [M(H.cyl(r, r, 0.03, 40), m.green, 'okDisc', null, [PI / 2, 0, 0]), t], pos); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var gray = function (n) { return H.gloss(0xCFC8C2, { roughness: 0.4 }, n || 'inkGray'); };

    // 1 ─ Checkbox: the tick wipes away, the box presses in, then the tick draws on in one stroke and the box pops.
    F('checkbox', 'Checkbox', 'product', 'checkbox check done task complete tick todo select approve finished', 'Ticks', function (m) {
      var frame = M(rbox(0.4, 0.4, 0.06, 0.1), m.body, 'frame');
      var face = M(rbox(0.33, 0.33, 0.07, 0.07), m.white, 'face', [0, 0, 0.004]);
      var tickGeo = H.tube([[-0.1, 0.0, 0.045], [-0.035, -0.065, 0.045], [0.105, 0.085, 0.045]], 0.024, 48);
      var box = grp('box', [frame, face, M(tickGeo, m.body, 'tick')], [0, 0.26, 0]); box.rotation.x = -0.14;
      return { root: grp('checkbox', [box]), box: box, tickGeo: tickGeo };
    }, function (p, P, K) {
      var k = p < 0.12 ? 1 - E.io(seg(p, 0, 0.1)) : E.io(seg(p, 0.22, 0.4));
      P.tickGeo.setDrawRange(0, Math.floor(k * 48) * 72);
      var press = bump(p, 0.12, 0.22), pk = bump(p, 0.4, 0.56);
      P.box.scale.set(1 + 0.1 * pk - 0.04 * press, 1 + 0.1 * pk - 0.04 * press, 1 - 0.25 * press);
      P.box.rotation.z = 0.08 * wob(p, 0.42, 0.72, 3);
      K.sparkAt(p, 0.41, [0.1, 0.36, 0.08]); K.ringAt(seg(p, 0.4, 0.76), 0.48); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0, 0.26, 0.1]);
    }, [0.42, 0.26, 0.1]);

    // 2 ─ Progress bar: it drains, refills with two small stalls, turns green at 100 % and a check pops at the end.
    F('progress', 'Progress bar', 'product', 'progress bar loading upload percent complete status download onboarding', 'Completes', function (m) {
      var track = M(rbox(0.82, 0.13, 0.08, 0.065), m.dark, 'track');
      var fillM = H.gloss(S.green, null, 'fill');
      var fillG = grp('fillPivot', [M(rbox(0.78, 0.09, 0.09, 0.045), fillM, 'fillBar', [0.39, 0, 0.004]), M(rbox(0.74, 0.018, 0.092, 0.009), H.flat(0xFFFFFF, { transparent: true, opacity: 0.35 }, 'sheen'), 'sheen', [0.38, 0.022, 0.005])], [-0.39, 0, 0]);
      var badge = okBadge(m, 0.07, [0.46, 0.14, 0.05]);
      var bar = grp('bar', [track, fillG, badge], [0, 0.28, 0]);
      return { root: grp('progress', [bar]), fillG: fillG, fillM: fillM, badge: badge, base: m.body.color.getHex(), bar: bar };
    }, function (p, P, K) {
      var stall = function (k) { return k - Math.sin(k * PI * 6) / (PI * 9); };
      var k = p < 0.12 ? 1 - E.in(seg(p, 0, 0.1)) : stall(seg(p, 0.14, 0.42));
      P.fillG.scale.x = Math.max(0.02, Math.min(1, k));
      P.fillM.color.setHex(p < 0.04 || p >= 0.42 ? S.green : P.base);
      show(P.badge, p < 0.12 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.42, 0.56), 2));
      P.bar.position.y += 0.03 * bump(p, 0.42, 0.56);
      K.sparkAt(p, 0.43, [0.46, 0.42, 0.05]); K.ringAt(seg(p, 0.42, 0.78), 0.5); K.haloAt(bump(p, 0.42, 0.75) * 0.6, [0.3, 0.3, 0.05]);
    }, [0.5, 0.28, 0.1]);

    // Search bar: a lacquered search field with a round search button over a results card; a big magnifier rests on the
    // starred result. The results fold away and the text clears, the query types in, the button is pressed (a ring), the
    // results drop in and the magnifier sweeps back to the starred result.
    F('searchbar', 'Search bar', 'product', 'search bar find query look up discover seo results browse google', 'Finds', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, grey = X.gloss(0xD8D3CB, { roughness: 0.4 }, 'muted');
      var btn = grp('searchButton', [M(X.cyl(0.062, 0.062, 0.03, 40), m.body, 'buttonDisc', null, [PI / 2, 0, 0]), M(X.tor(0.02, 0.0065, null, 10, 32), m.white, 'glyphRing', [-0.006, 0.006, 0.018]), M(rbox(0.012, 0.03, 0.008, 0.005), m.white, 'glyphHandle', [0.014, -0.014, 0.018], [0, 0, 0.78])], [0.33, 0, 0.04]);
      var chars = []; for (var i = 0; i < 5; i++) chars.push(M(rbox(0.06, 0.03, 0.006, 0.012), m.dark, 'typedText', [-0.29 + i * 0.07, 0, 0.036]));
      var caret = M(rbox(0.006, 0.07, 0.006, 0.003), m.body, 'caret', [0.04, 0, 0.037]);
      var bar = grp('bar', [M(rbox(0.86, 0.17, 0.07, 0.085), m.white, 'searchField'), btn, caret].concat(chars), [0, 0.6, 0]);
      var st = new T.Shape(); for (var k = 0; k < 10; k++) { var a = PI / 2 + k * PI / 5, r = k % 2 ? 0.014 : 0.034; if (k) st.lineTo(Math.cos(a) * r, Math.sin(a) * r); else st.moveTo(Math.cos(a) * r, Math.sin(a) * r); } st.closePath();
      var starG = new T.ExtrudeGeometry(st, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
      var row = function (y, star) { var kids = [M(X.cyl(0.03, 0.03, 0.008, 24), m.body, 'resultIcon', [-0.26, y, 0.02], [PI / 2, 0, 0]), M(rbox(0.26, 0.026, 0.006, 0.013), m.dark, 'resultTitle', [-0.06, y + 0.016, 0.019]), M(rbox(0.36, 0.018, 0.006, 0.009), grey, 'resultLine', [-0.01, y - 0.02, 0.019])]; if (star) kids.push(M(starG, m.goldm, 'bestResult', [0.25, y, 0.018])); return kids; };
      var results = grp('results', [M(rbox(0.74, 0.3, 0.03, 0.04), m.white, 'resultsCard', [0, -0.15, 0])].concat(row(-0.08, true), row(-0.2, false)), [0, 0.5, -0.01]);
      var lens = M(X.cyl(0.08, 0.08, 0.006, 40), m.glass, 'lens', null, [PI / 2, 0, 0]); lens.renderOrder = 3;
      var mag = grp('magnifier', [M(X.tor(0.085, 0.016, null, 14, 56), m.satin, 'lensRim'), lens, M(X.capsule(0.02, 0.14, 16), m.body, 'magHandle', [0.115, -0.115, 0], [0, 0, 0.785])], [0.22, 0.42, 0.12]);
      return { root: grp('searchBar', [bar, results, mag]), chars: chars, caret: caret, btn: btn, results: results, mag: mag };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump;
      var fold = E.io(seg(p, 0.02, 0.12)), res = p < 0.13 ? 1 - fold : p < 0.4 ? 0 : E.back(seg(p, 0.4, 0.56), 1.4);
      P.results.scale.y = Math.max(0.001, res); P.results.visible = res > 0.01;
      P.chars.forEach(function (c, i) { var a = 0.14 + i * 0.035, k = p < 0.13 ? 1 - fold : E.back(seg(p, a, a + 0.05), 2); c.scale.set(Math.max(0.001, k), Math.max(0.001, k), 1); });
      P.caret.position.x = -0.32 + 0.35 * (p < 0.13 ? 1 - fold : seg(p, 0.14, 0.32)) + 0.01;
      P.caret.visible = p > 0.36 || Math.floor(p * 14) % 2 === 0;   // about 2.5 blinks a second
      var press = bump(p, 0.32, 0.4); P.btn.scale.set(1 + 0.08 * press, 1 + 0.08 * press, 1 - 0.3 * press);
      var away = p < 0.5 ? E.io(seg(p, 0.02, 0.12)) : 1 - E.io(seg(p, 0.5, 0.74));
      P.mag.position.x -= 0.45 * away; P.mag.position.y -= 0.04 * away; P.mag.rotation.z += 0.15 * away;
      K.ringAt(seg(p, 0.36, 0.74), 0.4, true, [0.33, 0.6, 0.08]); K.haloAt(bump(p, 0.34, 0.6) * 0.5, [0.33, 0.6, 0.06]); K.sparkAt(p, 0.74, [0.25, 0.42, 0.1]);
    }, [0.5, 0.38, 0.06]);

    // AI orb: a glass sphere on a lacquered pedestal, glowing thought ribbons inside, two orbit rings with
    // satellites. The core draws in, spins up and flares (halo, ring, sparks) as the orbits swing round.
    F('aiorb', 'AI orb', 'product', 'ai agent assistant orb intelligence copilot magic think generate brain', 'Thinks', function (m, K, fin) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp;
      var base = M(X.lathe([0.0001, 0, 0.2, 0, 0.212, 0.012, 0.2, 0.03, 0.15, 0.062, 0.122, 0.1, 0.13, 0.122, 0.0001, 0.122], 64), m.body, 'pedestal');
      var collar = M(X.tor(0.126, 0.012, null, 12, 64), m.satin, 'collar', [0, 0.122, 0], [PI / 2, 0, 0]);
      var shell = M(X.sph(0.22, 64, 48), m.glass, 'orbShell', [0, 0.345, 0]); shell.renderOrder = 3;   // studio glass: clear centre, defined rim
      var coreM = X.lamp(fin && fin.glow != null ? fin.glow : 0xFF7AB8, 1.6, 'aiCore');
      var knot = M(new T.TorusKnotGeometry(0.088, 0.014, 220, 12, 2, 3), coreM, 'thoughtRibbon');
      var knot2 = M(new T.TorusKnotGeometry(0.06, 0.008, 180, 10, 3, 4), X.lamp(0xFFFFFF, 0.9, 'aiSpark'), 'thoughtRibbonInner');
      var heart = M(X.sph(0.034, 24, 16), X.lamp(0xFFFFFF, 2.2, 'aiHeart'), 'coreLight');
      var core = grp('core', [knot, knot2, heart], [0, 0.345, 0]);
      var orbit = grp('orbit', [M(X.tor(0.3, 0.006, null, 8, 120), m.goldm, 'orbitRing'), M(X.sph(0.022, 20, 14), m.goldm, 'satellite', [0.3, 0, 0])], [0, 0.345, 0]); orbit.rotation.set(1.25, 0.2, 0.3);
      var orbit2 = grp('orbit2', [M(X.tor(0.27, 0.005, null, 8, 120), m.satin, 'orbitRing'), M(X.sph(0.016, 16, 12), m.white, 'satellite', [-0.27, 0, 0])], [0, 0.345, 0]); orbit2.rotation.set(1.85, -0.4, -0.5);
      return { root: grp('aiOrb', [base, collar, core, orbit, orbit2, shell]), core: core, knot: knot, knot2: knot2, coreM: coreM, orbit: orbit, orbit2: orbit2 };
    }, function (p, P, K, t) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, PI = X.PI, tt = t || 0;
      var pull = bump(p, 0, 0.2), spin = E.in(seg(p, 0.16, 0.4)) * PI * 4 + E.out(seg(p, 0.4, 0.9)) * PI * 2, flare = bump(p, 0.38, 0.8);
      P.knot.rotation.set(tt * 0.6 + spin, tt * 0.4, 0); P.knot2.rotation.set(-tt * 0.5, tt * 0.7 - spin * 0.8, 0.4);
      P.core.scale.setScalar(1 - 0.35 * pull + 0.22 * flare);
      P.coreM.emissiveIntensity = 1.6 - 1.1 * pull + 2.6 * flare;
      P.orbit.rotation.z += E.io(seg(p, 0.3, 0.9)) * PI * 2 + tt * 0.3; P.orbit2.rotation.z -= E.io(seg(p, 0.34, 0.94)) * PI * 2 + tt * 0.25;
      K.haloAt(0.25 + flare * 0.75, [0, 0.345, 0]); K.ringAt(seg(p, 0.4, 0.8), 0.62, true, [0, 0.345, 0.1]); K.sparkAt(p, 0.4, [0, 0.36, 0.1]);
    }, [0.42, 0.32, 0.06]);

    // Notification: a glossy banner (app icon with a bell, title and lines, a red counter) over two older banners. It
    // lifts away, drops back in with a springy overshoot, the older banners nudge down, the bell rings, the counter pops.
    F('notifcard', 'Notification', 'product', 'notification alert push banner message app update new reminder inbox', 'Slides in', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var soft = X.gloss(0xEEE9E2, { roughness: 0.35 }, 'olderBanner'), grey = X.gloss(0xCFC9C0, { roughness: 0.4 }, 'muted');
      var bell = grp('bell', [M(X.lathe([0.0001, 0.034, 0.012, 0.032, 0.02, 0.02, 0.024, -0.01, 0.031, -0.022, 0.0001, -0.022], 28), m.white, 'bellGlyph'), M(X.sph(0.009, 12, 8), m.white, 'clapper', [0, -0.028, 0])], [-0.3, 0.004, 0.062]);
      var numT = X.canvasTex(128, 128, function (x, w) { x.fillStyle = '#FFFFFF'; x.font = '800 92px ' + X.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('1', w / 2, w / 2 + 4); });
      var numM = new T.MeshBasicMaterial({ map: numT, transparent: true, depthWrite: false }); numM.name = 'counterDigit';
      var badge = grp('counter', [M(X.sph(0.042, 24, 16), m.red, 'counterBadge'), M(X.plane(0.06, 0.06), numM, 'counterDigit', [0, 0, 0.043])], [-0.24, 0.07, 0.07]);
      var banner = grp('banner', [M(rbox(0.82, 0.24, 0.05, 0.08), m.white, 'bannerBody'), M(rbox(0.13, 0.13, 0.04, 0.035), m.body, 'appIcon', [-0.3, 0, 0.03]), bell, badge,
        M(rbox(0.3, 0.035, 0.008, 0.017), m.dark, 'titleLine', [0, 0.045, 0.028]), M(rbox(0.44, 0.026, 0.008, 0.013), grey, 'bodyLine', [0.07, -0.01, 0.028]), M(rbox(0.3, 0.026, 0.008, 0.013), grey, 'bodyLine', [0, -0.055, 0.028]), M(rbox(0.08, 0.026, 0.006, 0.013), grey, 'timeTag', [0.31, 0.045, 0.028])], [0, 0.54, 0.02]);
      var older = grp('older', [M(rbox(0.74, 0.2, 0.04, 0.07), soft, 'olderBanner', [0, 0.36, -0.05]), M(rbox(0.66, 0.17, 0.034, 0.06), soft, 'oldestBanner', [0, 0.2, -0.1])]);
      return { root: grp('notification', [older, banner]), banner: banner, bell: bell, badge: badge, older: older };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
      // 0.02–0.14 lifts away (shrinking); 0.16–0.36 drops back in with an overshoot; 0.36 the older banners nudge, the bell rings.
      var away = p < 0.16 ? E.in(seg(p, 0.02, 0.14)) : 1 - E.back(seg(p, 0.16, 0.36), 1.6);
      P.banner.position.y += 0.34 * away; P.banner.scale.setScalar(Math.max(0.001, 1 - 0.5 * Math.max(0, away))); P.banner.visible = away < 0.98;
      P.older.position.y -= 0.025 * bump(p, 0.34, 0.5);
      P.bell.rotation.z += X.wob(p, 0.36, 0.72, 5) * 0.5;
      var pop = p < 0.16 ? 1 : p < 0.38 ? 0 : E.back(seg(p, 0.38, 0.5), 2); P.badge.scale.setScalar(Math.max(0.001, pop));
      K.ringAt(seg(p, 0.36, 0.76), 0.45, true, [-0.3, 0.54, 0.08]); K.haloAt(bump(p, 0.34, 0.8) * 0.5, [-0.2, 0.54, 0.05]); K.sparkAt(p, 0.38, [-0.24, 0.62, 0.1]);
    }, [0.46, 0.4, 0.06]);

    // 6 ─ Code brackets: the brackets spring apart and the slash flies up, then they snap shut and the slash spins home.
    F('brackets', 'Code brackets', 'product', 'code brackets developer api integration json build ship engineering html', 'Snaps together', function (m) {
      var lt = H.ext(H.path([0.1, 0.18, -0.08, 0, 0.1, -0.18, 0.16, -0.12, 0.04, 0, 0.16, 0.12]), 0.08, 0.012);
      var gt = H.ext(H.path([-0.1, 0.18, -0.16, 0.12, -0.04, 0, -0.16, -0.12, -0.1, -0.18, 0.08, 0]), 0.08, 0.012);
      var sl = H.ext(H.path([0.035, 0.2, -0.095, -0.2, -0.035, -0.2, 0.095, 0.2]), 0.08, 0.012);
      var L = M(lt, m.body, 'lessThan', [-0.21, 0, 0]), R = M(gt, m.body, 'greaterThan', [0.21, 0, 0]), slash = M(sl, m.accent, 'slash');
      var g = grp('code', [L, R, slash], [0, 0.3, 0]);
      return { root: grp('brackets', [g]), L: L, R: R, slash: slash, g: g };
    }, function (p, P, K) {
      var apart = E.out(seg(p, 0, 0.14)) * (1 - E.in(seg(p, 0.18, 0.36)));
      P.L.position.x -= 0.18 * apart; P.R.position.x += 0.18 * apart; P.L.rotation.y = 0.5 * apart; P.R.rotation.y = -0.5 * apart;
      var up = p < 0.12 ? E.out(seg(p, 0, 0.1)) : 1 - E.back(seg(p, 0.36, 0.5), 1.4);
      P.slash.position.y += 0.4 * up; P.slash.rotation.z = PI * 0.8 * up; P.slash.visible = up < 0.9;
      H.sq(P.g, 1 - 0.06 * bump(p, 0.35, 0.42));
      K.sparkAt(p, 0.37, [0, 0.3, 0.06]); K.ringAt(seg(p, 0.36, 0.72), 0.5); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0, 0.3, 0]);
    }, [0.46, 0.3, 0.08]);

    // 7 ─ Connector: the plug pulls out and the light dies, then it pushes home with a click and the light turns green.
    F('connector', 'Connector', 'product', 'integration connect plug socket api link sync app connector cable', 'Clicks in', function (m) {
      var led = H.lamp(S.green, 1.2, 'linkLed');
      var socket = grp('socket', [M(rbox(0.22, 0.2, 0.18, 0.05), m.dark, 'socketBody'), M(rbox(0.13, 0.11, 0.02, 0.02), H.matte(0x07080A, 0.9, 'socketHole'), 'socketMouth', [0.101, 0, 0], [0, PI / 2, 0]), M(H.sph(0.014, 12, 8), led, 'led', [0, 0.106, 0.04]), M(H.tube([[-0.1, 0, 0], [-0.24, 0, 0], [-0.36, -0.12, 0.08], [-0.38, -0.27, 0.12]], 0.025, 40), m.dark, 'cableL')], [-0.13, 0.3, 0]);
      var plug = grp('plug', [M(rbox(0.2, 0.17, 0.15, 0.05), m.body, 'plugBody'), M(H.tube([[0.1, 0, 0], [0.24, 0, 0], [0.36, -0.12, -0.06], [0.4, -0.27, -0.1]], 0.025, 40), m.body, 'cableR')].concat([-0.03, 0.03].map(function (y, i) { return M(rbox(0.09, 0.022, 0.05, 0.006), m.accent, 'prong' + i, [-0.13, y, 0]); })), [0.1, 0.3, 0]);
      return { root: grp('connector', [socket, plug]), socket: socket, plug: plug, led: led };
    }, function (p, P, K) {
      var apart = E.out(seg(p, 0, 0.14)) * (1 - E.in(seg(p, 0.16, 0.34)));
      P.plug.position.x += 0.2 * apart; P.socket.position.x -= 0.05 * apart;
      P.plug.rotation.z = 0.05 * wob(p, 0.34, 0.6, 3);
      P.led.emissiveIntensity = p > 0.04 && p < 0.34 ? 0.04 : 1.2 + 0.6 * bump(p, 0.34, 0.5);
      K.sparkAt(p, 0.34, [-0.01, 0.3, 0.06]); K.ringAt(seg(p, 0.34, 0.7), 0.5); K.haloAt(bump(p, 0.34, 0.66) * 0.5, [-0.05, 0.36, 0]);
    }, [0.5, 0.24, 0.12]);

    // 8 ─ Git branch: the branch commits pop in, a bead races along the branch and the merge node turns green.
    F('branch', 'Git branch', 'product', 'git branch merge version code release pull request deploy ship', 'Merges', function (m) {
      var mergeM = H.gloss(S.green, null, 'mergeNode');
      var main = M(H.tube([[-0.38, 0, 0], [0.38, 0, 0]], 0.016, 8), m.dark, 'mainLine');
      var curve = new H.T.CatmullRomCurve3([[-0.24, 0, 0], [-0.14, 0.17, 0], [0.04, 0.2, 0], [0.18, 0.17, 0], [0.26, 0, 0]].map(V3));
      var bLine = M(new H.T.TubeGeometry(curve, 48, 0.016, 10, false), m.body, 'branchLine');
      var node = function (n, x, y, mat, r) { r = r || 0.038; return grp(n, [M(H.sph(r, 24, 16), mat, n + 'Dot'), M(H.tor(r + 0.004, 0.008, null, 8, 32), m.accent, n + 'Ring')], [x, y, 0]); };
      var mains = [node('c1', -0.34, 0, m.white), node('c2', -0.06, 0, m.white)], bn = [node('b1', -0.07, 0.19, m.white), node('b2', 0.1, 0.19, m.white)], merge = node('merge', 0.26, 0, mergeM, 0.05);
      var bead = M(H.sph(0.024, 16, 12), H.lamp(0xFFFFFF, 1.5, 'bead'), 'bead');
      var g = grp('graph', [main, bLine, merge, bead].concat(mains, bn), [0, 0.3, 0]);
      return { root: grp('branch', [g]), bn: bn, merge: merge, mergeM: mergeM, bead: bead, curve: curve };
    }, function (p, P, K) {
      P.bn.forEach(function (n, i) { show(n, p < 0.08 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.1 + i * 0.08, 0.2 + i * 0.08), 1.8)); });
      var k = seg(p, 0.28, 0.42); P.bead.position.copy(P.curve.getPointAt(k)); P.bead.position.z += 0.03; P.bead.visible = p > 0.28 && p < 0.43;
      P.mergeM.color.setHex(p < 0.06 || p >= 0.42 ? S.green : 0xF7F4EF); P.merge.scale.setScalar(1 + 0.3 * bump(p, 0.42, 0.56));
      K.sparkAt(p, 0.42, [0.26, 0.3, 0.05]); K.ringAt(seg(p, 0.42, 0.76), 0.4, true, [0.26, 0.3, 0.04]); K.haloAt(bump(p, 0.42, 0.74) * 0.6, [0.26, 0.3, 0]);
    }, [0.46, 0.38, 0.06]);

    // 9 ─ Save disk: it tilts back, stamps forward, the shutter slides open and shut and a green check pops on the label.
    F('floppy', 'Save disk', 'product', 'save floppy disk store backup file saved progress keep', 'Saves', function (m) {
      var ink = gray('labelInk');
      var parts = [M(rbox(0.46, 0.46, 0.04, 0.035), m.body, 'diskBody'), M(rbox(0.36, 0.2, 0.046, 0.02), m.white, 'label', [0, -0.1, 0]), M(rbox(0.03, 0.03, 0.05, 0.004), m.dark, 'writeNotch', [-0.19, -0.19, 0])];
      [0, 1, 2].forEach(function (i) { parts.push(M(rbox(0.26 - i * 0.05, 0.016, 0.05, 0.006), ink, 'labelLine' + i, [-0.03, -0.05 - i * 0.045, 0])); });
      var shutter = grp('shutter', [M(rbox(0.24, 0.15, 0.046, 0.012), m.satin, 'shutterPlate'), M(rbox(0.06, 0.1, 0.048, 0.01), m.dark, 'shutterSlot', [0.05, 0.005, 0])], [0.03, 0.155, 0]);
      var badge = okBadge(m, 0.07, [0.17, -0.17, 0.05]);
      var disk = grp('disk', parts.concat([shutter, badge]), [0, 0.3, 0]); disk.rotation.x = -0.1;
      return { root: grp('floppy', [disk]), disk: disk, shutter: shutter, badge: badge };
    }, function (p, P, K) {
      var back = bump(p, 0, 0.16), stamp = E.in(seg(p, 0.14, 0.34)) * (1 - E.back(seg(p, 0.36, 0.6), 1.4));
      P.disk.rotation.x += -0.3 * back + 0.18 * stamp; P.disk.position.z += 0.06 * stamp;
      H.sq(P.disk, 1 - 0.05 * bump(p, 0.33, 0.4));
      P.shutter.position.x -= 0.07 * bump(p, 0.36, 0.62);
      show(P.badge, E.back(seg(p, 0.4, 0.54), 2) * (1 - E.in(seg(p, 0.84, 0.96))));
      K.ringAt(seg(p, 0.34, 0.7), 0.5); K.sparkAt(p, 0.42, [0.17, 0.16, 0.08]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0, 0.3, 0.05]);
    }, [0.46, 0.3, 0.08]);

    // 10 ─ Layers: the stack squeezes flat, then the layers fan up and twist apart like a design file, and close again.
    F('layers', 'Layers', 'product', 'layers stack design canvas composition depth levels figma organise', 'Fans out', function (m) {
      var ls = [m.white, m.accent, m.body].map(function (mm, i) { var g = grp('layerG' + i, [M(rbox(0.5, 0.5, 0.035, 0.09), mm, 'layer' + i, null, [-PI / 2, 0, 0])], [0, 0.04 + i * 0.075, 0]); g.rotation.y = i * 0.08; return g; });
      return { root: grp('layers', ls), ls: ls };
    }, function (p, P, K) {
      var squeeze = bump(p, 0, 0.16), fan = E.back(seg(p, 0.16, 0.4), 1.5) * (1 - E.io(seg(p, 0.8, 0.96)));
      P.ls.forEach(function (g, i) { g.position.y += i * (-0.04 * squeeze + 0.1 * fan); g.rotation.y += i * 0.25 * fan; g.rotation.z = (i - 1) * 0.06 * fan; });
      K.ringAt(seg(p, 0.4, 0.76), 0.55); K.haloAt(bump(p, 0.38, 0.74) * 0.5, [0, 0.3, 0]); K.sparkAt(p, 0.41, [0.2, 0.42, 0.1]);
    }, [0.48, 0.18, 0.35]);

    // 11 ─ Colour palette: the brush dips into the brand colour, swirls in the middle and a new mixed colour pops up.
    F('palette', 'Colour palette', 'product', 'palette color design brand kit paint theme style colours creative', 'Mixes', function (m, K, fin) {
      var shp = new H.T.Shape(); shp.absellipse(0, 0, 0.32, 0.23, 0, PI * 2, false, 0);
      var hole = new H.T.Path(); hole.absarc(-0.17, -0.06, 0.05, 0, PI * 2, true); shp.holes.push(hole);
      var board = M(new H.T.ExtrudeGeometry(shp, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 48 }), m.white, 'board', [0, 0.04, 0], [PI / 2, 0, 0]);
      var blobs = [m.body, m.blue, m.green, m.amber, m.red].map(function (mm, i) { var a = -0.4 + i * 0.55; return M(H.sph(0.045, 24, 16), mm, 'paint' + i, [Math.cos(a) * 0.2 + 0.04, 0.058, -Math.sin(a) * 0.13 + 0.03], null, [1, 0.42, 1]); });
      var mixed = M(H.sph(0.05, 24, 16), H.gloss(fin.glow, null, 'mixedPaint'), 'mixedPaint', [0.02, 0.06, 0.06], null, [1, 0.42, 1]);
      var tipM = H.gloss(fin.glow, { roughness: 0.5 }, 'bristleColour');
      var brush = grp('brush', [M(H.cone(0.022, 0.06, 20), tipM, 'bristles', [0, 0.03, 0], [PI, 0, 0]), M(H.cyl(0.02, 0.022, 0.05, 20), m.satin, 'ferrule', [0, 0.085, 0]), M(H.cyl(0.014, 0.02, 0.3, 20), m.dark, 'handle', [0, 0.26, 0])]);
      brush.rotation.set(0, 0, -0.35);
      var bp = grp('brushPos', [brush], [0.2, 0.28, 0.12]);
      return { root: grp('palette', [board, mixed, bp].concat(blobs)), bp: bp, brush: brush, tipM: tipM, mixed: mixed, c0: m.body.color.getHex(), cg: fin.glow };
    }, function (p, P, K) {
      var tgt0 = [0.24, 0.1, -0.03], tgtC = [0.02, 0.1, 0.06], rest = [0.2, 0.28, 0.12];
      var a = E.io(seg(p, 0.06, 0.2)), b = E.io(seg(p, 0.26, 0.38)), c = E.io(seg(p, 0.58, 0.82));
      var pos = [0, 1, 2].map(function (i) { var x = rest[i] + (tgt0[i] - rest[i]) * a; x += (tgtC[i] - tgt0[i]) * b; x += (rest[i] - tgtC[i]) * c; return x; });
      var swirl = bump(p, 0.36, 0.5); pos[0] += Math.cos(p * 60) * 0.03 * swirl; pos[2] += Math.sin(p * 60) * 0.03 * swirl; pos[1] -= 0.04 * (bump(p, 0.16, 0.26) + swirl);
      P.bp.position.set(pos[0], pos[1], pos[2]); P.brush.rotation.x = 0.3 * Math.sin(p * PI * 2);
      P.tipM.color.setHex(p >= 0.22 && p < 0.42 ? P.c0 : P.cg);
      show(P.mixed, p < 0.1 ? 1 - seg(p, 0, 0.08) : E.back(seg(p, 0.42, 0.56), 2));
      P.mixed.scale.y *= 0.42;
      K.sparkAt(p, 0.44, [0.02, 0.12, 0.06]); K.ringAt(seg(p, 0.44, 0.78), 0.5); K.haloAt(bump(p, 0.42, 0.72) * 0.5, [0.02, 0.15, 0.06]);
    }, [0.46, 0.14, 0.4]);

    // Fountain pen: a lacquered pen with gold bands, clip and nib over a contract on a desk pad, tilted up to the camera.
    // The old signature fades as the pen lifts back, then it signs in one flowing stroke and a gold seal pops on the corner.
    F('fountainpen', 'Fountain pen', 'comms', 'pen sign signature contract approve agreement write deal sign off', 'Signs', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var docT = X.canvasTex(512, 380, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(30,34,48,0.65)'; x.fillRect(48, 40, 220, 18); x.fillStyle = 'rgba(30,34,48,0.2)'; for (var i = 0; i < 7; i++) x.fillRect(48, 86 + i * 24, i % 3 === 2 ? 300 : 410, 8); x.fillStyle = 'rgba(30,34,48,0.55)'; x.fillRect(48, 316, 240, 3); });
      var docM = new T.MeshStandardMaterial({ map: docT, roughness: 0.8 }); docM.name = 'contractPaper';
      var sig = [], N = 40; for (var i = 0; i <= N; i++) { var u = i / N; sig.push([-0.2 + u * 0.25, -0.1 + 0.03 * Math.sin(u * 15) * (1 - 0.45 * u) + 0.01 * Math.sin(u * 37), 0.009]); }
      var inkM = X.gloss(0x1B2A6B, { roughness: 0.4, clearcoat: 0.4, transparent: true }, 'ink');
      var stroke = M(X.tube(sig, 0.0045, 220), inkM, 'signature');
      var barrel = M(X.lathe([0.0001, 0.06, 0.016, 0.062, 0.022, 0.09, 0.024, 0.2, 0.026, 0.36, 0.024, 0.52, 0.02, 0.56, 0.0001, 0.565], 48), m.body, 'barrel');
      var section = M(X.cyl(0.016, 0.012, 0.05, 32), m.dark, 'gripSection', [0, 0.065, 0]);
      var bands = [0.2, 0.215].map(function (y) { return M(X.tor(0.0245, 0.0035, null, 8, 40), m.goldm, 'goldBand', [0, y, 0], [PI / 2, 0, 0]); });
      var clip = M(rbox(0.012, 0.16, 0.008, 0.004), m.goldm, 'clip', [0, 0.44, 0.028]);
      var nibS = new T.Shape(); nibS.moveTo(0, 0); nibS.quadraticCurveTo(0.014, 0.02, 0.013, 0.05); nibS.lineTo(-0.013, 0.05); nibS.quadraticCurveTo(-0.014, 0.02, 0, 0);
      var nib = M(new T.ExtrudeGeometry(nibS, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1 }), m.goldm, 'nib', [0, 0, 0.004]);
      var pen = grp('pen', [nib, section, barrel, clip].concat(bands)); pen.rotation.set(1.0, 0, -0.55);
      var seal = grp('seal', [M(X.cyl(0.05, 0.05, 0.014, 40), m.goldm, 'sealDisc', null, [PI / 2, 0, 0]), M(X.tor(0.038, 0.004, null, 8, 40), m.white, 'sealRing', [0, 0, 0.008])], [0.2, -0.12, 0.014]);
      var doc = grp('contract', [M(rbox(0.66, 0.5, 0.03, 0.03), m.body, 'deskPad', [0, 0, -0.022]), M(rbox(0.58, 0.44, 0.012, 0.02), m.white, 'contractCard'), M(X.plane(0.54, 0.4), docM, 'contractPaper', [0, 0, 0.0065]), stroke, pen, seal], [0, 0.13, 0]);
      doc.rotation.x = -1.05;
      return { root: grp('fountainPen', [doc]), pen: pen, stroke: stroke, inkM: inkM, seal: seal, sig: sig };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump;
      // Rest: signed, the seal on. 0.02–0.14 the ink fades as the pen lifts back to the start; 0.16–0.42 the signature;
      // 0.44 the seal pops (sparks, a ring); the pen lifts off with a small flourish.
      var back = E.io(seg(p, 0.02, 0.14)), write = E.io(seg(p, 0.16, 0.42)), k = p < 0.15 ? 1 - back : write;
      P.inkM.opacity = p < 0.15 ? 1 - back : 1;
      var cnt = P.stroke.geometry.index.count; P.stroke.geometry.setDrawRange(0, Math.floor(cnt * (p < 0.15 ? 1 : write) / 6) * 6);
      var s = P.sig, f = Math.min(s.length - 1.001, Math.max(0, k * (s.length - 1))), i0 = Math.floor(f), fr = f - i0, a = s[i0], b = s[i0 + 1];
      var lift = (p < 0.16 ? 0.07 * Math.sin(seg(p, 0.02, 0.16) * Math.PI) : 0) + 0.05 * bump(p, 0.42, 0.6);
      P.pen.position.set(a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr, 0.009 + lift);
      var pop = p < 0.12 ? 1 - back : p < 0.44 ? 0 : E.back(seg(p, 0.44, 0.56), 1.8); P.seal.scale.setScalar(Math.max(0.001, pop));
      K.sparkAt(p, 0.44, [0.2, 0.08, 0.12]); K.ringAt(seg(p, 0.44, 0.8), 0.4, true, [0.2, 0.08, 0.12]); K.haloAt(bump(p, 0.42, 0.8) * 0.5, [0.2, 0.08, 0.1]);
    }, [0.46, 0.3, 0.34]);

    // AI button: a big lacquered key with a raised sparkle glyph on a dark plate with a glowing rim, sparkles hovering.
    // It presses down, the rim flares, the sparkles burst out and twinkle, and the key springs back.
    F('aibutton', 'AI button', 'product', 'ai button magic generate sparkle create auto one click make it', 'Sparkles', function (m, K, fin) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var spark = function (R) { var s = new T.Shape(), r = R * 0.14; s.moveTo(0, R); s.quadraticCurveTo(r, r, R, 0); s.quadraticCurveTo(r, -r, 0, -R); s.quadraticCurveTo(-r, -r, -R, 0); s.quadraticCurveTo(-r, r, 0, R); return s; };
      var sgeo = function (R, d) { var g = new T.ExtrudeGeometry(spark(R), { depth: d, bevelEnabled: true, bevelThickness: d * 0.4, bevelSize: R * 0.04, bevelSegments: 3, curveSegments: 12 }); g.translate(0, 0, -d / 2); return g; };
      var rimM = X.lamp(fin && fin.glow != null ? fin.glow : 0xFF7AB8, 0.8, 'ledRim');
      var plate = M(rbox(0.62, 0.62, 0.06, 0.14), m.dark, 'basePlate', [0, 0.03, 0], [PI / 2, 0, 0]);
      var rim = M(rbox(0.5, 0.5, 0.012, 0.12), rimM, 'ledRim', [0, 0.066, 0], [PI / 2, 0, 0]);
      var key = grp('key', [M(rbox(0.46, 0.46, 0.13, 0.12), m.body, 'keycap', null, [PI / 2, 0, 0]), M(sgeo(0.12, 0.024), m.white, 'sparkleGlyph', [-0.02, 0.078, 0.02], [-PI / 2, 0, 0]), M(sgeo(0.05, 0.018), m.white, 'sparkleGlyphSmall', [0.12, 0.074, -0.11], [-PI / 2, 0, 0])], [0, 0.135, 0]);
      var floaters = [[-0.27, 0.42, 0.12, 0.06, 1], [0.28, 0.48, -0.05, 0.075, 0], [0.06, 0.56, 0.18, 0.045, 1]].map(function (q) { return grp('sparkle', [M(sgeo(q[3], 0.014), q[4] ? m.goldm : m.white, 'floatingSparkle')], [q[0], q[1], q[2]]); });
      return { root: grp('aiButton', [plate, rim, key].concat(floaters)), key: key, rimM: rimM, floaters: floaters };
    }, function (p, P, K, t) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, tt = t || 0;
      var press = E.in(seg(p, 0.12, 0.3)) * (1 - E.back(seg(p, 0.36, 0.56), 1.8));
      P.key.position.y += 0.01 * bump(p, 0, 0.12) - 0.045 * press;
      P.key.scale.set(1 + 0.03 * press, 1, 1 + 0.03 * press);
      var flare = bump(p, 0.28, 0.8); P.rimM.emissiveIntensity = 0.8 + 3 * flare;
      P.floaters.forEach(function (f, i) { var burst = E.out(seg(p, 0.3, 0.5)) * (1 - E.io(seg(p, 0.7, 0.95))); f.position.x *= 1 + 0.35 * burst; f.position.y += 0.06 * burst + Math.sin(tt * 1.6 + i * 2) * 0.012; f.rotation.y += tt * 0.8 + i + burst * 3; f.scale.setScalar(1 + 0.4 * bump(p, 0.36 + i * 0.06, 0.6 + i * 0.06)); });
      K.haloAt(flare * 0.7, [0, 0.2, 0]); K.ringAt(seg(p, 0.3, 0.7), 0.6); K.sparkAt(p, 0.3, [0, 0.25, 0.05]); K.confettiAt(p, 0.32);
    }, [0.44, 0.22, 0.5]);

    // 14 ─ Workflow: every step goes dark, then a bead runs the chain lighting each step until the last one turns green.
    F('workflow', 'Workflow', 'product', 'workflow automation nodes agents steps pipeline flow run process', 'Runs', function (m) {
      var pts = [[-0.32, 0.16, 0], [-0.1, 0.3, 0.02], [0.1, 0.14, 0.02], [0.32, 0.3, 0]], nm = [];
      var nodes = pts.map(function (q, i) { var lm = H.lamp(i === 3 ? S.green : 0xFFFFFF, 0.6, 'nodeLight' + i); nm.push(lm); return grp('node' + i, [M(rbox(0.15, 0.15, 0.07, 0.04), i === 3 ? m.body : m.white, 'nodeBlock' + i), M(rbox(0.07, 0.07, 0.01, 0.02), lm, 'nodeIcon' + i, [0, 0, 0.037])], q); });
      var path = new H.T.CatmullRomCurve3(pts.map(V3)), link = M(new H.T.TubeGeometry(path, 64, 0.01, 8, false), m.dark, 'links');
      var bead = M(H.sph(0.022, 14, 10), H.lamp(0xFFD27A, 1.6, 'runBead'), 'bead');
      return { root: grp('workflow', [link, bead].concat(nodes)), nodes: nodes, nm: nm, path: path, bead: bead };
    }, function (p, P, K) {
      P.bead.position.copy(P.path.getPointAt(seg(p, 0.12, 0.46))); P.bead.position.z += 0.05; P.bead.visible = p > 0.12 && p < 0.47;
      P.nm.forEach(function (lm, i) { var t0 = 0.12 + i * 0.34 / 3; lm.emissiveIntensity = p < 0.1 ? 0.6 - 0.55 * seg(p, 0, 0.08) : 0.05 + 0.55 * seg(p, t0, t0 + 0.03) + 0.8 * bump(p, t0, t0 + 0.12); });
      P.nodes.forEach(function (n, i) { var t0 = 0.12 + i * 0.34 / 3; n.scale.setScalar(1 + 0.15 * bump(p, t0, t0 + 0.1)); });
      K.sparkAt(p, 0.46, [0.32, 0.3, 0.06]); K.ringAt(seg(p, 0.46, 0.8), 0.5); K.haloAt(bump(p, 0.44, 0.8) * 0.6, [0.32, 0.3, 0]);
    }, [0.5, 0.22, 0.1]);

    // 15 ─ Captions: the bar hops, the highlight jumps word by word as each one pops, and lands on the last word.
    F('captions', 'Captions', 'product', 'captions subtitles cc words transcript accessibility video text karaoke', 'Highlights words', function (m) {
      var bar = M(rbox(0.82, 0.22, 0.04, 0.07), m.dark, 'captionBar');
      var widths = [0.12, 0.16, 0.1, 0.18], x = -0.34, words = [], wm = [];
      widths.forEach(function (w, i) { var mm = H.gloss(0xFFFFFF, { roughness: 0.3 }, 'word' + i); wm.push(mm); words.push(M(rbox(w, 0.05, 0.012, 0.02), mm, 'word' + i, [x + w / 2, 0, 0.026])); x += w + 0.04; });
      var ccText = H.label('CC', { pw: 0.12, ph: 0.07, size: 70, w: 192, h: 112, color: '#16181F', name: 'ccText' }); ccText.position.z = 0.016;
      var cc = grp('ccBadge', [M(rbox(0.14, 0.09, 0.03, 0.02), m.white, 'ccPlate'), ccText], [-0.3, 0.17, 0]);
      var g = grp('captions', [bar, cc].concat(words), [0, 0.3, 0]); g.rotation.x = -0.06;
      return { root: grp('captionsRoot', [g]), g: g, words: words, wm: wm, hi: m.body.color.getHex() };
    }, function (p, P, K) {
      var cur = p < 0.12 || p > 0.9 ? 0 : Math.min(3, Math.floor(seg(p, 0.12, 0.46) * 4));
      P.wm.forEach(function (mm, i) { mm.color.setHex(i === cur ? P.hi : 0xFFFFFF); });
      P.words.forEach(function (w, i) { var t0 = 0.12 + i * 0.085; w.scale.setScalar(1 + 0.18 * bump(p, t0, t0 + 0.07)); w.position.y += 0.02 * bump(p, t0, t0 + 0.07); });
      P.g.position.y += 0.03 * bump(p, 0, 0.12);
      K.sparkAt(p, 0.46, [0.3, 0.34, 0.06]); K.ringAt(seg(p, 0.45, 0.8), 0.5, true, [0, 0.3, 0.06]);
    }, [0.48, 0.32, 0.08]);

    // Drag and drop: an upright board with two columns; a card sits in the drop zone with a check. The card jumps back to
    // the left column, the cursor drags it across on an arc and drops it in the zone: it snaps in, the check pops, a ring.
    F('dragdrop', 'Drag and drop', 'product', 'drag drop upload move file card board kanban organize arrange', 'Drops in', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
      var cB = '#' + m.body.color.getHexString(), colM = X.gloss(0xEDE8E1, { roughness: 0.4 }, 'column'), cardM = X.gloss(0xFFFFFF, { roughness: 0.3 }, 'card');
      var dashT = X.canvasTex(300, 160, function (x, w, h) { x.strokeStyle = cB; x.lineWidth = 7; x.setLineDash([22, 14]); var r = 22, a = 6, W = w - 12, H = h - 12; x.beginPath(); x.moveTo(a + r, a); x.arcTo(a + W, a, a + W, a + H, r); x.arcTo(a + W, a + H, a, a + H, r); x.arcTo(a, a + H, a, a, r); x.arcTo(a, a, a + W, a, r); x.closePath(); x.stroke(); });
      var zoneM = new T.MeshBasicMaterial({ map: dashT, transparent: true, depthWrite: false }); zoneM.name = 'dropZone';
      var kids = [M(rbox(0.86, 0.58, 0.03, 0.05), m.white, 'board'), M(rbox(0.37, 0.5, 0.006, 0.03), colM, 'column', [-0.205, -0.01, 0.017]), M(rbox(0.37, 0.5, 0.006, 0.03), colM, 'column', [0.205, -0.01, 0.017]), M(X.plane(0.32, 0.17), zoneM, 'dropZone', [0.205, 0.12, 0.021])];
      var mini = function (x, y) { return grp('card', [M(rbox(0.31, 0.12, 0.014, 0.02), cardM, 'cardBody'), M(rbox(0.16, 0.018, 0.004, 0.009), m.dark, 'cardTitle', [-0.05, 0.022, 0.009]), M(rbox(0.22, 0.014, 0.004, 0.007), colM, 'cardLine', [-0.02, -0.018, 0.009])], [x, y, 0.028]); };
      kids.push(mini(-0.205, -0.03), mini(-0.205, -0.17), mini(0.205, -0.1));
      var moving = grp('dragCard', [M(rbox(0.31, 0.14, 0.02, 0.025), m.body, 'dragCardBody'), M(rbox(0.16, 0.02, 0.004, 0.01), m.white, 'cardTitle', [-0.05, 0.026, 0.012]), M(rbox(0.22, 0.016, 0.004, 0.008), m.white, 'cardLine', [-0.02, -0.02, 0.012])], [0.205, 0.12, 0.032]);
      var arrow = new T.Shape(); [[0, 0], [0, -0.1], [0.026, -0.076], [0.044, -0.112], [0.06, -0.104], [0.042, -0.069], [0.074, -0.066]].forEach(function (q, i) { if (i) arrow.lineTo(q[0], q[1]); else arrow.moveTo(q[0], q[1]); }); arrow.closePath();
      var cursor = grp('cursor', [M(new T.ExtrudeGeometry(arrow, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), m.dark, 'cursor')], [0.25, 0.1, 0.06]);
      var tick = grp('tick', [M(rbox(0.03, 0.012, 0.008, 0.005), m.white, 'tickShort', [-0.014, -0.004, 0], [0, 0, -0.8]), M(rbox(0.058, 0.012, 0.008, 0.005), m.white, 'tickLong', [0.011, 0.008, 0], [0, 0, 0.9])], [0, 0, 0.014]);
      var check = grp('check', [M(X.cyl(0.045, 0.045, 0.018, 32), m.green, 'checkDisc', null, [PI / 2, 0, 0]), tick], [0.36, 0.2, 0.05]);
      var board = grp('board', kids.concat([moving, cursor, check]), [0, 0.36, 0]); board.rotation.x = -0.12;
      return { root: grp('dragAndDrop', [board, M(rbox(0.4, 0.02, 0.18, 0.01), m.dark, 'foot', [0, 0.01, -0.02])]), card: moving, cursor: cursor, check: check };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
      // Rest: dropped. 0.02–0.1 the card jumps back to the left column; 0.14–0.38 the drag on an arc; 0.38 the drop.
      var home = E.io(seg(p, 0.02, 0.1)), drag = E.io(seg(p, 0.14, 0.38)), k = p < 0.12 ? 1 - home : drag;
      var x = -0.205 + 0.41 * k, y = 0.12 + (p < 0.12 ? 0 : Math.sin(k * Math.PI) * 0.08), lift = p < 0.12 ? 0 : 0.05 * Math.sin(drag * Math.PI);
      P.card.position.set(x, y, 0.032 + lift); P.card.rotation.z = (p < 0.12 ? 0 : 0.08 * Math.sin(drag * Math.PI)) + wob(p, 0.38, 0.6, 3) * 0.03;
      var sn = bump(p, 0.37, 0.46); P.card.scale.set(1 + 0.04 * sn + lift * 0.6, 1 - 0.04 * sn + lift * 0.6, 1);
      P.cursor.position.set(x + 0.045, y - 0.02, 0.06 + lift + 0.02 * bump(p, 0.38, 0.6));
      var pop = p < 0.12 ? 1 - home : p < 0.4 ? 0 : E.back(seg(p, 0.4, 0.52), 1.8);
      P.check.scale.setScalar(Math.max(0.001, pop));
      K.ringAt(seg(p, 0.38, 0.78), 0.45, true, [0.2, 0.48, 0.06]); K.sparkAt(p, 0.38, [0.2, 0.48, 0.08]); K.haloAt(bump(p, 0.36, 0.8) * 0.5, [0.2, 0.48, 0.04]);
    }, [0.48, 0.36, 0.06]);

    // 17 ─ Versions: the newest card slides out to the side, the older drafts shuffle forward, and it swings back on top.
    F('versions', 'Versions', 'product', 'versions history revisions iterate update changelog variants drafts v2', 'Cycles', function (m) {
      var mk = function (txt, mat, i) {
        var top = txt === 'v3', l = H.label(txt, { pw: 0.18, ph: 0.09, size: 80, w: 192, h: 96, color: top ? '#FFFFFF' : '#16181F', name: txt + 'Label' }); l.position.set(-0.06, 0.15, 0.014);
        var kids = [M(rbox(0.36, 0.46, 0.025, 0.04), mat, txt + 'Card'), l];
        [0, 1, 2].forEach(function (k) { kids.push(M(rbox(0.24 - k * 0.05, 0.022, 0.006, 0.01), top ? m.white : m.dark, txt + 'Line' + k, [-0.02, 0.02 - k * 0.06, 0.014])); });
        return grp(txt, kids, [i * 0.07, 0.3 + i * 0.03, -i * 0.08]);
      };
      var v1 = mk('v1', m.white, 2), v2 = mk('v2', m.accent, 1), v3 = mk('v3', m.body, 0);
      return { root: grp('versions', [v1, v2, v3]), v1: v1, v2: v2, v3: v3 };
    }, function (p, P, K) {
      var out = E.io(seg(p, 0.08, 0.24)) * (1 - E.back(seg(p, 0.26, 0.44), 1.4)), shuffle = bump(p, 0.1, 0.44);
      P.v3.position.x += 0.42 * out; P.v3.position.z -= 0.1 * out; P.v3.rotation.y = -0.6 * out;
      P.v2.position.x -= 0.07 * shuffle; P.v2.position.z += 0.08 * shuffle; P.v1.position.x -= 0.07 * shuffle; P.v1.position.z += 0.08 * shuffle;
      P.v3.scale.setScalar(1 + 0.08 * bump(p, 0.42, 0.56));
      K.ringAt(seg(p, 0.44, 0.78), 0.45, true, [0, 0.3, 0.06]); K.sparkAt(p, 0.45, [0.16, 0.52, 0.04]);
    }, [0.46, 0.34, 0.08]);

    // 18 ─ Integration hub: the apps pop up around it, pulses run down every spoke and the hub flares as they arrive.
    F('hub', 'Integration hub', 'product', 'hub integrations connect apps network center sync api platform ecosystem', 'Syncs', function (m, K, fin) {
      var core = H.lamp(fin.glow, 0.5, 'hubGlow');
      var center = M(H.cyl(0.13, 0.13, 0.08, 6), m.body, 'hubCore', [0, 0.06, 0]);
      var crown = M(H.tor(0.1, 0.012, null, 8, 48), core, 'hubRing', [0, 0.105, 0], [PI / 2, 0, 0]);
      var mats = [m.blue, m.green, m.amber, m.red, m.accent, m.white], sats = [], spokes = [], pulses = [], angles = [];
      for (var i = 0; i < 6; i++) {
        var a = i * PI / 3 + 0.3, x = Math.cos(a) * 0.34, z = Math.sin(a) * 0.34; angles.push(a);
        sats.push(grp('app' + i, [M(rbox(0.11, 0.11, 0.05, 0.03), mats[i], 'appTile' + i, [0, 0.055, 0], [-PI / 2, 0, 0])], [x, 0, z]));
        spokes.push(M(H.tube([[Math.cos(a) * 0.12, 0.05, Math.sin(a) * 0.12], [x * 0.85, 0.04, z * 0.85]], 0.008, 8), m.dark, 'spoke' + i));
        pulses.push(M(H.sph(0.016, 12, 8), H.lamp(0xFFFFFF, 1.6, 'pulse' + i), 'pulse' + i));
      }
      return { root: grp('hub', [center, crown].concat(sats, spokes, pulses)), sats: sats, pulses: pulses, core: core, center: center, angles: angles };
    }, function (p, P, K) {
      P.sats.forEach(function (s, i) { var t0 = 0.06 + i * 0.03; show(s, p < 0.06 ? 1 - seg(p, 0, 0.05) : E.back(seg(p, t0, t0 + 0.1), 1.8)); });
      P.pulses.forEach(function (q, i) { var r = 0.32 - 0.2 * seg(p, 0.3, 0.42), a = P.angles[i]; q.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r); q.visible = p > 0.3 && p < 0.42; });
      var burst = bump(p, 0.42, 0.7); P.core.emissiveIntensity = 0.5 + 1.4 * burst; P.center.scale.set(1 + 0.12 * burst, 1 + 0.2 * burst, 1 + 0.12 * burst);
      K.haloAt(burst * 0.8, [0, 0.15, 0]); K.ringAt(seg(p, 0.42, 0.78), 0.62); K.sparkAt(p, 0.42, [0, 0.16, 0]);
    }, [0.5, 0.08, 0.5]);

    // 19 ─ Video timeline: the playhead jumps to the start and sweeps across the tracks, sparking at the cut, then glides back.
    F('timeline', 'Video timeline', 'product', 'timeline video edit tracks clips playhead editor scenes cut montage', 'Plays through', function (m) {
      var plate = M(rbox(0.88, 0.5, 0.03, 0.05), m.dark, 'panel');
      var rows = [[[-0.36, 0.3, m.body], [-0.03, 0.18, m.body], [0.18, 0.2, m.body]], [[-0.36, 0.42, m.blue], [0.09, 0.27, m.blue]], [[-0.3, 0.2, m.amber], [-0.06, 0.12, m.green], [0.1, 0.28, m.amber]]], clips = [];
      rows.forEach(function (r, ri) { r.forEach(function (c, ci) { clips.push(M(rbox(c[1] - 0.012, 0.09, 0.02, 0.02), c[2], 'clip' + ri + ci, [c[0] + c[1] / 2, 0.13 - ri * 0.13, 0.024])); }); });
      var head = grp('playhead', [M(rbox(0.01, 0.44, 0.012, 0.003), m.red, 'playLine'), M(H.cone(0.03, 0.04, 3), m.red, 'playKnob', [0, 0.235, 0], [PI, 0, 0])], [0.1, 0, 0.04]);
      var panel = grp('timeline', [plate, head].concat(clips), [0, 0.26, 0]); panel.rotation.x = -0.55;
      return { root: grp('timelineRoot', [panel]), head: head, clips: clips };
    }, function (p, P, K) {
      var x = p < 0.1 ? 0.1 - 0.48 * E.io(seg(p, 0, 0.1)) : p < 0.82 ? -0.38 + 0.76 * seg(p, 0.12, 0.8) : 0.38 - 0.28 * E.io(seg(p, 0.84, 0.98));
      P.head.position.x = x;
      P.clips.forEach(function (c) { c.position.z += 0.014 * Math.max(0, 1 - Math.abs(c.position.x - x) / 0.12) * (p > 0.12 && p < 0.8 ? 1 : 0); });
      K.sparkAt(p, 0.42, [-0.05, 0.42, 0.1]); K.ringAt(seg(p, 0.42, 0.76), 0.5); K.haloAt(bump(p, 0.4, 0.7) * 0.4, [-0.05, 0.3, 0.1]);
    }, [0.5, 0.24, 0.3]);

    // 20 ─ Voice waveform: the bars fall silent, then burst into speech with the tallest peak at the key word, and settle.
    F('waveform', 'Voice waveform', 'product', 'voice audio waveform sound voiceover podcast speech tts narration', 'Speaks', function (m) {
      var base = M(rbox(0.86, 0.06, 0.16, 0.03), m.white, 'basePill', [0, 0.03, 0]);
      var bars = []; for (var i = 0; i < 15; i++) bars.push(M(H.capsule(0.016, 0.1, 16), i % 5 === 2 ? m.accent : m.body, 'bar' + i, [-0.35 + i * 0.05, 0.2, 0]));
      return { root: grp('waveform', [base].concat(bars)), bars: bars };
    }, function (p, P, K) {
      var peak = bump(p, 0.32, 0.5);
      P.bars.forEach(function (b, i) {
        var rest = 0.5 + 0.5 * Math.abs(Math.sin(i * 0.8 + 0.6)), talk = (0.25 + 0.95 * Math.abs(Math.sin(i * 0.9 + p * 26)) * (0.7 + 0.3 * Math.sin(i * 0.5 + p * 11))) * (1 + 0.5 * peak * Math.exp(-Math.pow((i - 7) / 3, 2)));
        var h = p < 0.16 ? rest + (0.15 - rest) * seg(p, 0, 0.1) : 0.15 + (talk - 0.15) * seg(p, 0.16, 0.24); if (p > 0.78) h = h + (rest - h) * seg(p, 0.78, 0.92);
        b.scale.y = Math.max(0.12, h);
      });
      K.haloAt(peak * 0.6, [0, 0.2, 0.05]); K.ringAt(seg(p, 0.34, 0.72), 0.55, true, [0, 0.2, 0.05]); K.sparkAt(p, 0.4, [0, 0.36, 0.04]);
    }, [0.46, 0.18, 0.12]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
