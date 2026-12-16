/* Sheroo 3D · Forge archetypes A — screens, devices, interface parts and tech.
 *
 * Each form is one real object, modelled once and dressed by a row's options (see sheroo-3d-forge.js):
 *   o.face   what a screen or card shows           c.marks()  the row's floating badges (props or symbols)
 *   o.sig    signal colour (green pass, red fail, amber warning, blue data, gold best)
 *   o.w      free style words (round, wide, mixed …) o.n  a count
 * A builder returns the scene group and sets the roles its act uses: P.main, P.items, P.tool, P.slider, lamps via
 * c.lamp(). Every hero pose (p = 0) faces +Z and rests on y = 0; the core adds the 3/4 yaw and the idle sway.
 */
(function () {
  'use strict';
  var FG = window.SHEROO_FORGE = window.SHEROO_FORGE || {};
  FG.arch = FG.arch || {}; FG.groups = FG.groups || {};
  var PI = Math.PI;
  function def(n, A) { FG.arch[n] = A; }

  /** A screen device: lacquered shell, black bezel, the painted face on top (offset so nothing z-fights). */
  function slab(c, w, h, d, r, face, name) {
    return c.G(name, [c.B(w, h, d, r, 'b', null, null, name + 'Shell'), c.B(w - 0.024, h - 0.024, 0.004, Math.max(0.01, r - 0.012), 'k', [0, 0, d / 2 + 0.001], null, 'bezel'),
      c.face(face, w - 0.05, h - 0.05, [0, 0, d / 2 + 0.0035], null, false, 'screen')]);
  }
  /** Adds the row's badges at an anchor; with none, the object performs its fallback act instead. */
  function finish(c, P, g, anchor, fallback) {
    var bs = c.badges(anchor); bs.forEach(function (b) { g.add(b); });
    if (!bs.length) P.act0 = fallback || 'hop';
    P.main = g; return g;
  }
  function dot3(c, x, y, z) { return [c.S(0.012, 'r', [x, y, z], [1, 1, 0.5], 'dotClose'), c.S(0.012, 'am', [x + 0.034, y, z], [1, 1, 0.5], 'dotMin'), c.S(0.012, 'gr', [x + 0.068, y, z], [1, 1, 0.5], 'dotMax')]; }
  function sigLamp(o, d) { return o.sig === 'red' ? 0xFF5A66 : o.sig === 'amber' ? 0xFFB23E : o.sig === 'green' ? 0x3FE08F : o.sig === 'blue' ? 0x6FA2FF : d; }

  def('device', { tags: 'device screen app demo product ui', forms: {
    // Phone: stands up, the screen shows the row's face; badges pop at the corner on cue.
    phone: { fit: [0.5, 0.46, 0.06], act: 'pop', tags: 'phone mobile smartphone ios android app', b: function (c, o, P) {
      var dev = slab(c, 0.44, 0.88, 0.05, 0.07, o.face || 'chat', 'phone');
      dev.add(c.Ca(0.011, 0.05, 'k', [0, 0.405, 0.03], [0, 0, PI / 2], 'island'));
      dev.add(c.B(0.012, 0.11, 0.02, 0.005, 'a', [0.226, 0.17, 0], null, 'sideKey'));
      dev.position.set(0, 0.46, 0); dev.rotation.x = -0.06;
      return finish(c, P, c.G('phoneScene', [dev]), [0.27, 0.74, 0.14]);
    } },
    // Tablet on a satin stand, leaning back like a desk display.
    tablet: { fit: [0.56, 0.36, 0.1], act: 'pop', tags: 'tablet ipad device screen', b: function (c, o, P) {
      var dev = slab(c, 0.9, 0.62, 0.04, 0.06, o.face || 'kanban', 'tablet'); dev.position.set(0, 0.35, 0); dev.rotation.x = -0.3;
      var stand = c.G('stand', [c.B(0.32, 0.02, 0.3, 0.01, 's', [0, 0.01, -0.04], null, 'standFoot'), c.B(0.22, 0.32, 0.016, 0.008, 's', [0, 0.17, -0.17], [0.42, 0, 0], 'standArm')]);
      return finish(c, P, c.G('tabletScene', [stand, dev]), [0.42, 0.66, 0.1]);
    } },
    // Laptop with the lid open; the screen carries the face.
    laptop: { fit: [0.56, 0.3, 0.14], act: 'pop', tags: 'laptop notebook computer macbook', b: function (c, o, P) {
      var base = c.B(0.84, 0.04, 0.56, 0.035, 'b', [0, 0.02, 0], null, 'deck');
      var keys = c.B(0.72, 0.006, 0.26, 0.02, 'k', [0, 0.043, -0.07], null, 'keyboard');
      var pad = c.B(0.24, 0.004, 0.13, 0.02, 's', [0, 0.042, 0.17], null, 'trackpad');
      var lid = slab(c, 0.84, 0.54, 0.03, 0.035, o.face || 'bars', 'lid'); lid.position.set(0, 0.27, 0);
      var hinge = c.G('hinge', [lid], [0, 0.04, -0.265], [-0.22, 0, 0]);
      return finish(c, P, c.G('laptop', [base, keys, pad, hinge]), [0.38, 0.62, 0.05]);
    } },
    // Desktop monitor on a satin neck and foot.
    monitor: { fit: [0.56, 0.42, 0.06], act: 'pop', tags: 'monitor desktop display screen pc', b: function (c, o, P) {
      var scr = slab(c, 0.92, 0.56, 0.04, 0.03, o.face || 'line', 'display'); scr.position.set(0, 0.52, 0);
      var neck = c.B(0.08, 0.28, 0.03, 0.012, 's', [0, 0.19, -0.04], null, 'neck'), foot = c.B(0.36, 0.02, 0.22, 0.02, 's', [0, 0.01, -0.02], null, 'foot');
      return finish(c, P, c.G('monitor', [neck, foot, scr]), [0.42, 0.84, 0.08]);
    } },
    // Floating browser window: lacquered title bar, traffic-light dots, address bar, a paper-lit page.
    browser: { fit: [0.54, 0.42, 0.06], act: 'pop', tags: 'browser website web page window app', b: function (c, o, P) {
      var win = c.G('window', [c.B(0.9, 0.64, 0.035, 0.04, 'w', null, null, 'windowShell'), c.B(0.9, 0.08, 0.04, 0.035, 'b', [0, 0.28, 0.001], null, 'titleBar'),
        c.B(0.42, 0.034, 0.006, 0.017, 'w', [0.04, 0.28, 0.022], null, 'addressBar'), c.face(o.face || 'landing', 0.86, 0.54, [0, -0.04, 0.0185], null, true, 'page')].concat(dot3(c, -0.39, 0.28, 0.022)), [0, 0.42, 0], [-0.05, 0, 0]);
      return finish(c, P, c.G('browserScene', [win]), [0.4, 0.74, 0.1]);
    } },
    // Smartwatch: square (default) or round case, cream strap, crown on the side.
    watch: { fit: [0.48, 0.45, 0.06], act: 'hop', tags: 'watch smartwatch wearable wrist', b: function (c, o, P) {
      var round = !!o.w.round, kids = [];
      kids.push(round ? c.C(0.19, 0.19, 0.07, 'b', [0, 0, 0], [PI / 2, 0, 0], 'case', 56) : c.B(0.34, 0.4, 0.07, 0.09, 'b', null, null, 'case'));
      kids.push(round ? c.C(0.165, 0.165, 0.004, 'k', [0, 0, 0.036], [PI / 2, 0, 0], 'bezel', 56) : c.B(0.3, 0.36, 0.004, 0.075, 'k', [0, 0, 0.036], null, 'bezel'));
      var face = c.face(o.face || 'clock', 0.26, round ? 0.26 : 0.31, [0, 0, 0.039], null, false, 'dial');
      if (round) { face.geometry.dispose(); face.geometry = new c.T.CircleGeometry(0.152, 56); }
      kids.push(face, c.C(0.026, 0.026, 0.04, 'a', [round ? 0.2 : 0.185, 0.05, 0], [0, 0, PI / 2], 'crown'));
      kids.push(c.B(0.22, 0.24, 0.03, 0.05, 'cream', [0, 0.27, -0.03], [0.22, 0, 0], 'strapTop'), c.B(0.22, 0.24, 0.03, 0.05, 'cream', [0, -0.27, -0.03], [-0.22, 0, 0], 'strapBottom'));
      return finish(c, P, c.G('watchScene', [c.G('watch', kids, [0, 0.42, 0])]), [0.29, 0.64, 0.12], 'hop');
    } },
    // Wall TV on splayed satin legs.
    tv: { fit: [0.58, 0.36, 0.06], act: 'pop', tags: 'tv television screen stream broadcast', b: function (c, o, P) {
      var scr = slab(c, 1.04, 0.6, 0.03, 0.02, o.face || 'video', 'tvPanel'); scr.position.set(0, 0.4, 0);
      var legs = [-0.4, 0.4].map(function (x, i) { return c.B(0.03, 0.12, 0.16, 0.01, 's', [x, 0.06, 0], [0, 0, i ? -0.2 : 0.2], 'leg'); });
      return finish(c, P, c.G('tv', legs.concat([scr])), [0.46, 0.66, 0.08]);
    } },
    // Self-service kiosk: a lacquered totem with a portrait screen and a card slot.
    kiosk: { fit: [0.52, 0.5, 0.06], act: 'pop', tags: 'kiosk totem signage self service terminal', b: function (c, o, P) {
      var kids = [c.B(0.46, 0.04, 0.26, 0.02, 's', [0, 0.02, 0], null, 'base'), c.B(0.36, 0.96, 0.12, 0.05, 'b', [0, 0.52, 0], null, 'totem'),
        c.B(0.3, 0.52, 0.006, 0.03, 'k', [0, 0.64, 0.061], null, 'bezel'), c.face(o.face || 'story', 0.27, 0.49, [0, 0.64, 0.0645], null, false, 'screen'),
        c.B(0.16, 0.014, 0.01, 0.006, 'k', [0, 0.25, 0.061], null, 'cardSlot')];
      return finish(c, P, c.G('kiosk', kids), [0.3, 0.96, 0.1]);
    } },
    // Code editor window: ink panel, tab bar, the code or terminal face.
    codewin: { fit: [0.52, 0.42, 0.06], act: 'pop', tags: 'code editor developer programming api terminal', b: function (c, o, P) {
      var win = c.G('codeWindow', [c.B(0.86, 0.62, 0.035, 0.04, 'ink', null, null, 'editor'), c.B(0.86, 0.08, 0.04, 0.035, 'k', [0, 0.27, 0.001], null, 'tabBar'),
        c.face(o.face || 'code', 0.82, 0.52, [0, -0.04, 0.0185], null, false, 'codeFace')].concat(dot3(c, -0.37, 0.27, 0.022)), [0, 0.42, 0], [-0.05, 0, 0]);
      return finish(c, P, c.G('codeScene', [win]), [0.38, 0.76, 0.1]);
    } }
  } });

  def('ui', { tags: 'ui interface app component product', forms: {
    // One floating card (profile, pricing, invoice …) with a softer card behind it.
    card: { fit: [0.5, 0.42, 0.06], act: 'pop', tags: 'card widget panel', b: function (c, o, P) {
      var wide = !!o.w.wide, w = wide ? 0.86 : 0.62, h = wide ? 0.5 : 0.7;
      var card = c.G('card', [c.B(w, h, 0.03, 0.05, 'w', null, null, 'cardBody'), c.face(o.face || 'profile', w - 0.06, h - 0.06, [0, 0, 0.0165], null, true, 'cardFace')], [0, 0.42, 0], [-0.06, 0, 0]);
      var back = c.B(w * 0.92, h * 0.92, 0.02, 0.05, o.sig ? 'sig' : 'b', [0.06, 0.38, -0.08], null, 'backCard');
      return finish(c, P, c.G('cardScene', [back, card]), [w / 2, 0.42 + h / 2 - 0.02, 0.1]);
    } },
    // A fan of cards: the front one shows the row's face, the rest lines and lists. They deal in one by one.
    cards: { fit: [0.54, 0.38, 0.08], act: 'pop', tags: 'cards fan stack options', b: function (c, o, P) {
      var n = Math.max(2, Math.min(4, o.n || 3)), back = ['lines', 'list', 'check'], items = [];
      for (var i = 0; i < n; i++) {
        var k = i - (n - 1) / 2, front = i === n - 1;
        var cd = c.G('card' + i, [c.B(0.42, 0.56, 0.02, 0.04, front ? 'w' : 'cream', null, null, 'cardBody'), c.face(front ? (o.face || 'kanban') : back[i % 3], 0.37, 0.51, [0, 0, 0.011], null, true, 'cardFace')], [0, 0.3, 0]);
        items.push(c.G('cardPivot', [cd], [k * 0.2, 0.05, -(n - 1 - i) * 0.04], [0, 0, -k * 0.16]));
      }
      var g = c.G('cardFan', items); P.items = items; P.fx = [0, 0.66, 0.1]; P.main = g; return g;
    } },
    // App icon: a lacquered squircle with the row's symbol; an optional red counter pops in.
    tile: { fit: [0.44, 0.36, 0.06], act: 'hop', tags: 'app icon tile', b: function (c, o, P) {
      var shell = c.B(0.56, 0.56, 0.14, 0.15, o.sig ? 'sig' : 'b', null, null, 'tile');
      var mark = c.X(c.sym('star'), 0.3, 0.06, o.sig ? 'w' : 'd', [0, 0, 0.085], null, 'symbol');
      var sheen = c.B(0.42, 0.05, 0.004, 0.025, c.gl(0xffffff, { transparent: true, opacity: 0.32, roughness: 0.08 }, 'sheen'), [0, 0.215, 0.072], null, 'sheen');
      var g = c.G('appTile', [shell, mark, sheen], [0, 0.36, 0], [-0.08, 0, 0]), scene = c.G('tileScene', [g]);
      P.main = g;
      if (o.n) { var dot = c.G('counter', [c.S(0.075, 'r', [0, 0, 0], [1, 1, 0.6], 'counterDot'), c.lbl(String(o.n), 0.1, 0.07, '#FFFFFF', [0, 0, 0.047], 'counterMark', 110)], [0.27, 0.63, 0.08]); scene.add(dot); P.items.push(dot); P.act0 = 'pop'; P.fx = [0.27, 0.63, 0.1]; }
      return scene;
    } },
    // Big push button on a dark plate; the LED ring lights when it is pressed.
    button: { fit: [0.48, 0.18, 0.34], act: 'press', tags: 'button press click push cta', b: function (c, o, P) {
      var plate = c.B(0.7, 0.06, 0.52, 0.06, 'k', [0, 0.03, 0], null, 'plate');
      var ring = c.C(0.25, 0.25, 0.02, c.lamp(sigLamp(o, 0xFFD27A), 0.12, 1.8, 'ledRing'), [0, 0.065, 0], null, 'ledRing', 56);
      var cap = c.G('cap', [c.C(0.22, 0.23, 0.1, o.sig ? 'sig' : 'b', [0, 0.05, 0], null, 'buttonCap', 56), c.X(c.sym('play'), 0.16, 0.03, 'w', [0, 0.106, 0], [-PI / 2, 0, 0], 'buttonMark')], [0, 0.06, 0]);
      P.tool = cap; P.toolDrop = 0.04; P.hitAt = [0, 0.2, 0]; P.fx = [0, 0.22, 0];
      return c.G('button', [plate, ring, cap]);
    } },
    // Slider: the knob slides along and the filled track follows it.
    slider: { fit: [0.5, 0.32, 0.06], act: 'slide', tags: 'slider range volume adjust control', b: function (c, o, P) {
      var plate = c.B(0.9, 0.06, 0.34, 0.06, 'w', [0, 0.03, 0], null, 'plate'), groove = c.B(0.76, 0.02, 0.06, 0.03, 'k', [0, 0.065, 0], null, 'groove');
      var fill = c.G('fill', [c.B(1, 0.024, 0.064, 0.012, o.sig ? 'sig' : 'b', [0.5, 0, 0], null, 'fillBar')], [-0.38, 0.068, 0]); fill.scale.x = 0.26;
      var knob = c.G('knob', [c.C(0.07, 0.075, 0.07, 'w', [0, 0, 0], null, 'knob', 48), c.C(0.03, 0.03, 0.074, o.sig ? 'sig' : 'b', [0, 0.002, 0], null, 'knobDot', 32)], [-0.12, 0.1, 0]);
      P.slider = knob; P.sBy = 0.36; P.fx = [0.24, 0.42, 0.1];
      P.custom = function () { fill.scale.x = Math.max(0.02, knob.position.x + 0.38); };
      var g = c.G('slider', [plate, groove, fill, knob], [0, 0.32, 0]); g.rotation.x = 1.2;   // upright, facing the camera
      return c.G('sliderScene', [g]);
    } },
    // A settings panel with toggles that flick on one after another.
    switches: { fit: [0.5, 0.34, 0.06], act: 'none', tags: 'toggle switch settings preferences feature flag', b: function (c, o, P) {
      var U = FG.util, n = Math.max(2, Math.min(4, o.n || 3)), kids = [c.B(0.8, 0.06, 0.12 + n * 0.16, 0.06, 'w', [0, 0.03, 0], null, 'panel')], knobs = [];
      for (var i = 0; i < n; i++) {
        var z = (i - (n - 1) / 2) * 0.16;
        kids.push(c.B(0.36, 0.012, 0.03, 0.012, 'cream', [-0.14, 0.066, z], null, 'labelBar'));
        kids.push(c.Ca(0.045, 0.1, o.sig ? 'sig' : 'b', [0.2, 0.09, z], [0, 0, PI / 2], 'track'));
        var kn = c.S(0.042, 'w', [0.25, 0.115, z], null, 'knob'); kids.push(kn); knobs.push(kn);
      }
      P.custom = function (p, P2, K) {
        knobs.forEach(function (kn, i) { var a = 0.14 + i * 0.1, on = p < 0.1 ? 1 - U.E.io(U.seg(p, 0, 0.1)) : U.E.back(U.seg(p, a, a + 0.12), 1.6); kn.position.x -= 0.1 * (1 - on); });
        var end = 0.26 + (n - 1) * 0.1; K.ringAt(U.seg(p, end, 0.9), 0.5, true, [0.2, 0.36, 0.1]); K.sparkAt(p, end, [0.2, 0.36, 0.12]); K.haloAt(U.bump(p, end - 0.05, 0.9) * 0.4, [0.2, 0.36, 0.08]);
      };
      var g = c.G('switches', kids, [0, 0.34, 0]); g.rotation.x = 1.2;   // upright, facing the camera
      return c.G('switchesScene', [g]);
    } },
    // Keyboard: keys ripple as if typing, one accent key in the signal colour.
    keyboard: { fit: [0.54, 0.12, 0.5], act: 'type', tags: 'keyboard type typing input write', b: function (c, o, P) {
      var kids = [c.B(0.96, 0.05, 0.42, 0.04, 'b', [0, 0.025, 0], null, 'keyboardBase')];
      for (var r = 0; r < 3; r++) for (var k = 0; k < 8; k++) { var key = c.B(0.09, 0.035, 0.09, 0.02, r === 1 && k === 6 ? (o.sig ? 'sig' : 'a') : 'w', [-0.385 + k * 0.11, 0.065, -0.15 + r * 0.105], null, 'key'); kids.push(key); P.items.push(key); }
      var space = c.B(0.5, 0.035, 0.08, 0.02, 'w', [0, 0.065, 0.165], null, 'spaceBar'); kids.push(space); P.items.push(space);
      P.fx = [0, 0.2, 0]; return c.G('keyboard', kids);
    } },
    // Notification toast: slides in from above and settles with a bounce.
    toast: { fit: [0.52, 0.36, 0.06], act: 'enter', tags: 'notification toast alert message banner', b: function (c, o, P) {
      var t = c.G('toast', [c.B(0.86, 0.22, 0.05, 0.11, 'w', null, null, 'toastBody'), c.C(0.068, 0.068, 0.03, o.sig ? 'sig' : 'b', [-0.32, 0, 0.026], [PI / 2, 0, 0], 'iconDisc'),
        c.X(c.sym('bell'), 0.08, 0.014, 'w', [-0.32, 0, 0.046], null, 'iconMark'), c.B(0.4, 0.035, 0.006, 0.017, 'k', [0.02, 0.04, 0.027], null, 'titleLine'), c.B(0.52, 0.025, 0.006, 0.012, 'cream', [0.08, -0.03, 0.027], null, 'bodyLine')], [0, 0.44, 0]);
      var older = c.B(0.78, 0.18, 0.04, 0.09, 'cream', [0.03, 0.28, -0.06], null, 'olderToast');
      P.slider = t; P.sAx = 'y'; P.sBy = 0.3; P.fx = [-0.32, 0.44, 0.08];
      return c.G('toastScene', [older, t]);
    } },
    // Dialog with Cancel and OK; the cursor taps OK and the icon confirms.
    modal: { fit: [0.52, 0.42, 0.06], act: 'press', tags: 'dialog modal confirm popup approve', b: function (c, o, P) {
      var ok = c.G('okButton', [c.B(0.28, 0.08, 0.03, 0.04, o.sig ? 'sig' : 'b', null, null, 'okButtonBody')], [0.17, 0.25, 0.025]);
      var cur = c.part('cursor', [0.22, 0.19, 0.075]);
      var kids = [c.B(0.8, 0.6, 0.04, 0.06, 'w', [0, 0.42, 0], null, 'dialog'), c.C(0.075, 0.075, 0.03, o.sig ? 'sig' : 'b', [0, 0.59, 0.03], [PI / 2, 0, 0], 'dialogIcon'),
        c.X(c.sym(o.sig === 'red' ? 'cross' : 'check'), 0.08, 0.014, 'w', [0, 0.59, 0.05], null, 'dialogMark'), c.B(0.44, 0.03, 0.006, 0.015, 'k', [0, 0.47, 0.022], null, 'titleLine'),
        c.B(0.56, 0.022, 0.006, 0.011, 'cream', [0, 0.42, 0.022], null, 'textLine'), c.B(0.28, 0.08, 0.03, 0.04, 'cream', [-0.17, 0.25, 0.025], null, 'cancelButton'), ok, cur];
      P.tool = ok; P.toolAx = 'z'; P.toolDrop = 0.014; P.cursor = cur; P.ringFace = true; P.hitAt = [0.17, 0.25, 0.06]; P.fx = [0, 0.59, 0.06];
      return c.G('modal', kids);
    } },
    // A chat thread: bubbles stack up left and right, the last one typing.
    bubbles: { fit: [0.5, 0.4, 0.06], act: 'pop', tags: 'chat thread conversation message reply dm', b: function (c, o, P) {
      var n = Math.max(2, Math.min(4, o.n || 3)), items = [];
      for (var i = 0; i < n; i++) {
        var mine = i % 2 === 1, w = 0.44 + (i % 3) * 0.07, col = mine ? (o.sig ? 'sig' : 'b') : 'w', ink = mine ? 'w' : 'cream', kids = [c.B(w, 0.16, 0.06, 0.08, col, null, null, 'bubbleBody'),
          c.X('tri', 0.07, 0.05, col, [mine ? w / 2 - 0.06 : -w / 2 + 0.06, -0.075, 0], [0, 0, mine ? -2.7 : 2.7], 'bubbleTail')];
        if (i === n - 1) [-0.05, 0, 0.05].forEach(function (x) { kids.push(c.S(0.018, ink, [x, 0, 0.034], [1, 1, 0.5], 'typingDot')); });
        else kids.push(c.B(w - 0.14, 0.024, 0.006, 0.012, ink, [0, 0.022, 0.032], null, 'textLine'), c.B((w - 0.14) * 0.6, 0.024, 0.006, 0.012, ink, [-(w - 0.14) * 0.2, -0.024, 0.032], null, 'textLine'));
        items.push(c.G('bubble' + i, kids, [mine ? 0.14 : -0.14, 0.14 + i * 0.21, 0]));
      }
      P.items = items; var last = items[n - 1].position; P.fx = [last.x, last.y + 0.06, 0.06];
      return c.G('chatThread', items);
    } },
    // Profile avatar with a status light.
    avatar: { fit: [0.42, 0.36, 0.06], act: 'hop', tags: 'avatar profile user account person status', b: function (c, o, P) {
      var g = c.G('avatar', [c.C(0.3, 0.3, 0.06, 'b', [0, 0, 0], [PI / 2, 0, 0], 'avatarDisc', 64), c.O(0.3, 0.016, 'a', [0, 0, 0], null, 'avatarRim'),
        c.S(0.09, 'w', [0, 0.07, 0.03], [1, 1, 0.5], 'head'), c.S(0.15, 'w', [0, -0.17, 0.02], [1, 0.7, 0.35], 'shoulders'),
        c.S(0.06, c.lamp(sigLamp(o, 0x3FE08F), 0.45, 1.8, 'statusDot'), [0.21, -0.21, 0.04], [1, 1, 0.6], 'statusDot')], [0, 0.36, 0]);
      return finish(c, P, c.G('avatarScene', [g]), [0.27, 0.62, 0.08], 'hop');
    } },
    // Dropdown menu: the highlight runs down the rows and each row's dot lights as it passes.
    menu: { fit: [0.46, 0.42, 0.06], act: 'scan', tags: 'menu dropdown list select options', b: function (c, o, P) {
      var n = Math.max(3, Math.min(5, o.n || 4)), H = 0.1 + n * 0.12, top = 0.42 + H / 2 - 0.11, kids = [c.B(0.6, H, 0.04, 0.05, 'w', [0, 0.42, 0], null, 'menuPanel')];
      for (var i = 0; i < n; i++) { var y = top - i * 0.12; kids.push(c.S(0.022, c.lamp(sigLamp(o, 0xFFC15A), 0.05, 1.7, 'rowDot'), [-0.22, y, 0.024], [1, 1, 0.5], 'rowDot'), c.B(0.34, 0.03, 0.006, 0.015, 'k', [0.02, y, 0.022], null, 'rowLine')); }
      kids.push(c.B(0.6, 0.06, 0.042, 0.03, o.sig ? 'sig' : 'b', [0, 0.42 + H / 2 - 0.03, 0.001], null, 'menuHeader'));
      var hl = c.B(0.56, 0.1, 0.008, 0.03, c.gl(c.mat('sig').color.getHex(), { transparent: true, opacity: 0.26, roughness: 0.2, depthWrite: false }, 'highlight'), [0, 0, 0.025], null, 'highlight');
      var tool = c.G('highlighter', [hl, c.part('cursor', [0.24, -0.05, 0.05])], [0, top, 0]);
      kids.push(tool); P.tool = tool; P.scanAx = 'y'; P.scanA = 0; P.scanB = -(n - 1) * 0.12; P.fx = [0.2, top - (n - 1) * 0.12, 0.06];
      return c.G('menu', kids);
    } }
  } });

  def('tech', { tags: 'tech infrastructure system platform', forms: {
    // Server rack: blades light up one after another.
    rack: { fit: [0.5, 0.44, 0.06], act: 'light', tags: 'server rack hosting infrastructure datacenter backend', b: function (c, o, P) {
      var n = Math.max(3, Math.min(5, o.n || 4)), h = 0.1 + n * 0.16, kids = [c.B(0.6, h, 0.44, 0.04, 'k', [0, h / 2 + 0.04, 0], null, 'cabinet')];
      [-0.24, 0.24].forEach(function (x) { kids.push(c.C(0.03, 0.03, 0.04, 's', [x, 0.02, 0.14], null, 'foot'), c.C(0.03, 0.03, 0.04, 's', [x, 0.02, -0.14], null, 'foot')); });
      for (var i = 0; i < n; i++) {
        var y = 0.17 + i * 0.16; kids.push(c.B(0.52, 0.13, 0.02, 0.02, 'b', [0, y, 0.222], null, 'bladeFront'));
        for (var k = 0; k < 6; k++) kids.push(c.B(0.012, 0.08, 0.006, 0.004, 'k', [-0.2 + k * 0.03, y, 0.234], null, 'vent'));
        kids.push(c.S(0.016, c.lamp(sigLamp(o, 0x3FE08F), 0.08, 2, 'led'), [0.16, y + 0.02, 0.236], [1, 1, 0.6], 'led'), c.S(0.016, c.lamp(0x7FB2FF, 0.08, 1.6, 'activityLed'), [0.2, y + 0.02, 0.236], [1, 1, 0.6], 'activityLed'));
      }
      P.fx = [0, h + 0.1, 0.2]; return c.G('rack', kids);
    } },
    // Database: disks drop onto the stack one by one, status lights on.
    db: { fit: [0.46, 0.36, 0.12], act: 'rain', tags: 'database storage data records sql warehouse', b: function (c, o, P) {
      var n = Math.max(2, Math.min(4, o.n || 3)), items = [];
      for (var i = 0; i < n; i++) items.push(c.G('disk' + i, [c.C(0.3, 0.3, 0.17, i % 2 ? 'w' : (o.sig ? 'sig' : 'b'), [0, 0.085, 0], null, 'diskBody', 64), c.O(0.3, 0.012, 'a', [0, 0.17, 0], [PI / 2, 0, 0], 'diskRim', PI * 2),
        c.S(0.02, c.lamp(sigLamp(o, 0x3FE08F), 0.1, 2, 'diskLed'), [0.2, 0.085, 0.224], [1, 1, 0.5], 'diskLed')], [0, i * 0.19, 0]));
      P.items = items; P.rainH = 0.5; P.fx = [0, n * 0.19 + 0.05, 0.1]; return c.G('database', items);
    } },
    // Cloud with a badge (upload, sync, lock …) that floats.
    cloud: { fit: [0.5, 0.44, 0.06], act: 'float', tags: 'cloud saas hosting online backup sync', b: function (c, o, P) {
      var base = c.Ca(0.15, 0.5, 'w', [0.02, -0.08, 0], [0, 0, PI / 2], 'cloudBase'); base.scale.z = 0.8;
      var cl = c.G('cloud', [c.S(0.2, 'w', [-0.18, 0, 0], [1, 0.9, 0.8], 'puffLeft'), c.S(0.26, 'w', [0.04, 0.08, 0], [1, 0.95, 0.8], 'puffTop'), c.S(0.19, 'w', [0.24, -0.02, 0], [1, 0.9, 0.8], 'puffRight'), base,
        c.C(0.1, 0.1, 0.04, o.sig ? 'sig' : 'b', [0.02, -0.04, 0.24], [PI / 2, 0, 0], 'badgeDisc'), c.X(c.sym('arrowup'), 0.11, 0.02, 'w', [0.02, -0.04, 0.27], null, 'badgeMark')], [0, 0.46, 0]);
      P.main = cl; P.fx = [0.02, 0.42, 0.3]; return c.G('cloudScene', [cl]);
    } },
    // A friendly robot: visor eyes glow and blink, antenna light on top.
    robot: { fit: [0.48, 0.44, 0.06], act: 'hop', tags: 'robot bot assistant ai automation agent', b: function (c, o, P) {
      var U = FG.util, eyeM = c.lamp(sigLamp(o, 0x6FE7FF), 0.7, 2.2, 'eyes');
      var eyeL = c.Ca(0.03, 0.04, eyeM, [-0.1, 0.48, 0.22], null, 'eyeLeft'), eyeR = c.Ca(0.03, 0.04, eyeM, [0.1, 0.48, 0.22], null, 'eyeRight');
      var kids = [c.B(0.44, 0.2, 0.3, 0.08, 'b', [0, 0.1, 0], null, 'torso'), c.C(0.08, 0.1, 0.06, 's', [0, 0.22, 0], null, 'neck'), c.B(0.56, 0.44, 0.42, 0.14, 'w', [0, 0.47, 0], null, 'head'),
        c.B(0.44, 0.22, 0.02, 0.1, 'k', [0, 0.48, 0.205], null, 'visor'), eyeL, eyeR, c.C(0.07, 0.07, 0.06, 'b', [-0.3, 0.47, 0], [0, 0, PI / 2], 'earLeft'), c.C(0.07, 0.07, 0.06, 'b', [0.3, 0.47, 0], [0, 0, PI / 2], 'earRight'),
        c.C(0.012, 0.012, 0.12, 's', [0, 0.75, 0], null, 'antenna'), c.S(0.035, c.lamp(0xFFD27A, 0.5, 2.2, 'antennaTip'), [0, 0.82, 0], null, 'antennaTip'), c.B(0.2, 0.06, 0.02, 0.03, 'a', [0, 0.11, 0.152], null, 'chestPlate')];
      P.custom = function (p) { var b = U.bump(p, 0.62, 0.68); eyeL.scale.y *= 1 - 0.85 * b; eyeR.scale.y *= 1 - 0.85 * b; };
      return finish(c, P, c.G('robot', kids), [0.34, 0.78, 0.12], 'hop');
    } },
    // AI orb: a glass sphere with a glowing core and a symbol, orbit rings turning.
    orb: { fit: [0.46, 0.42, 0.06], act: 'glow', tags: 'ai orb assistant magic intelligence copilot', b: function (c, o, P) {
      var coreM = c.lamp(o.sig ? sigLamp(o, 0) : c.fin.glow, 0.5, 2.4, 'orbCore');
      var rings = c.G('rings', [c.O(0.34, 0.01, 'a', [0, 0, 0], [PI / 2.3, 0, 0.3], 'orbitRing'), c.O(0.38, 0.007, 'au', [0, 0, 0], [PI / 1.8, 0, -0.5], 'orbitRingOuter')], [0, 0.44, 0]);
      var kids = [c.L([0, 0, 0.2, 0, 0.21, 0.02, 0.14, 0.06, 0.1, 0.12, 0, 0.12], 'b', [0, 0, 0], 'stand', 48), c.S(0.13, coreM, [0, 0.44, 0], null, 'orbCore'),
        c.X(c.sym('star4'), 0.13, 0.03, 'w', [0, 0.44, 0.13], null, 'coreMark'), c.S(0.27, 'g', [0, 0.44, 0], null, 'glassShell', 48, 32), rings];
      P.spinners = [[rings, 'y', 1]]; P.fx = [0, 0.44, 0.2]; return c.G('orb', kids);
    } },
    // Gears turning together (whole-tooth turns, so the loop is seamless).
    gears: { fit: [0.48, 0.42, 0.06], act: 'none', tags: 'gears settings process automation engine system workflow', b: function (c, o, P) {
      var U = FG.util;
      var g1 = c.G('gearMain', [c.X('gear', 0.5, 0.08, o.sig ? 'sig' : 'b', null, null, 'gearMain')], [-0.12, 0.4, 0]);
      var g2 = c.G('gearSmall', [c.X('gear', 0.32, 0.07, 's', null, null, 'gearSmall')], [0.26, 0.22, 0.01]);
      var g3 = c.G('gearTop', [c.X('gear', 0.26, 0.06, 'a', null, null, 'gearTop')], [0.22, 0.62, -0.01]);
      P.spinners = [[g1, 'z', 0.5], [g2, 'z', -0.8], [g3, 'z', -1]];
      P.custom = function (p, P2, K) { K.haloAt(U.bump(p, 0.3, 0.9) * 0.4, [0, 0.42, 0.1]); K.sparkAt(p, 0.5, [0.08, 0.32, 0.1]); K.ringAt(U.seg(p, 0.5, 0.86), 0.55); };
      return c.G('gears', [g1, g2, g3]);
    } },
    // Magic wand: a flick, then sparkles (automation, one-click fixes, AI magic).
    wand: { fit: [0.46, 0.4, 0.06], act: 'swing', tags: 'magic wand automate instant fix ai', b: function (c, o, P) {
      var U = FG.util, w = c.G('wand', [c.C(0.03, 0.035, 0.62, 'k', [0, 0.31, 0], null, 'wandStick'), c.C(0.037, 0.037, 0.09, 'w', [0, 0.05, 0], null, 'handleBand'), c.C(0.033, 0.033, 0.06, 'w', [0, 0.6, 0], null, 'tipBand'),
        c.X(c.sym('star'), 0.3, 0.07, 'au', [0, 0.74, 0], null, 'wandStar')], [0, 0, 0], [0, 0, -0.45]);
      var piv = c.G('wandPivot', [w], [-0.14, 0.04, 0]);
      var sp = [[0.26, 0.84, 0.05, 0.12], [0.4, 0.6, 0.02, 0.09], [0.12, 0.96, -0.02, 0.08]].map(function (q) { return c.X('star4', q[3], 0.022, 'au', [q[0], q[1], q[2]], null, 'sparkle'); });
      P.swing = piv; P.swAmp = 0.32; P.fx = [0.2, 0.7, 0.05];
      P.custom = function (p) { sp.forEach(function (s, i) { var k = U.bump(p, 0.22 + i * 0.08, 0.6 + i * 0.1); s.scale.multiplyScalar(p < 0.02 ? 1 : Math.max(0.01, k)); s.rotation.z += p * 3; }); };
      return c.G('wandScene', [piv].concat(sp));
    } }
  } });

  FG.groups.a = true;
  if (FG.tick) FG.tick();
})();
