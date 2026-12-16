/* Sheroo 3D · pack 4 of 8 · Sales and commerce · 20 hand-built models for Agentic video.
 * Rules as in pack 1 (named meshes and materials, hero rest pose at p = 0, one micro-story with the impact at
 * 30–50 %, a reaction, pure act(p, P, K, t), every touched material property set on every frame). */
(function () {
  'use strict';
  function pack(H, F) {
    var E = H.E, seg = H.seg, bump = H.bump, wob = H.wob, PI = H.PI, M = H.M, grp = H.grp, rbox = H.rbox, S = H.SIGNAL;
    var V3 = function (q) { return new H.T.Vector3(q[0], q[1], q[2]); };
    var show = function (o, s) { o.visible = s > 0.01; o.scale.setScalar(Math.max(0.01, s)); };
    var hex = function (mm) { return '#' + mm.color.getHexString(); };
    var gray = function (n) { return H.gloss(0xCFC8C2, { roughness: 0.4 }, n || 'inkGray'); };
    var extr = function (shape, d, b) { return new H.T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 }); };
    var okBadge = function (m, r, pos) { var t = H.label('\u2713', { pw: r * 1.5, ph: r * 1.5, size: 110, w: 128, h: 128, name: 'okTick' }); t.position.z = 0.017; return grp('okBadge', [M(H.cyl(r, r, 0.03, 40), m.green, 'okDisc', null, [PI / 2, 0, 0]), t], pos); };
    var disc = function (r, mat, name, pos) { return M(H.cyl(r, r, 0.03, 40), mat, name, pos, [PI / 2, 0, 0]); };
    var goldMat = function (n) { return H.gloss(0xF2C14E, { roughness: 0.2, metalness: 0.35 }, n || 'gold'); };
    var tag = function (txt, col, w) { return H.label(txt, { pw: w || 0.16, ph: 0.07, size: 70, w: 256, h: 112, color: col || '#FFFFFF', name: 'label' + txt.replace(/\W/g, '') }); };

    // 1 ─ Shopping cart: the goods jump out, then drop back in one by one with a bounce and the cart squats on the last.
    F('cart', 'Shopping cart', 'marketing', 'cart shopping checkout ecommerce add to cart buy order store basket', 'Fills up', function (m) {
      var bg = extr(H.path([-0.24, 0.36, 0.26, 0.36, 0.18, 0.18, -0.16, 0.18]), 0.3, 0.012); bg.translate(0, 0, -0.15);
      var kids = [M(bg, m.body, 'basket'), M(rbox(0.46, 0.27, 0.004, 0.02), m.dark, 'opening', [0.01, 0.374, 0], [-PI / 2, 0, 0])];
      [-0.12, -0.03, 0.06, 0.15].forEach(function (x, i) { kids.push(M(rbox(0.012, 0.15, 0.006, 0.004), m.white, 'ribV' + i, [x, 0.27, 0.166])); });
      kids.push(M(rbox(0.4, 0.012, 0.006, 0.004), m.white, 'ribH', [0.02, 0.3, 0.166]));
      [-1, 1].forEach(function (s, i) { kids.push(M(H.tube([[-0.24, 0.36, s * 0.13], [-0.3, 0.42, s * 0.13], [-0.34, 0.46, s * 0.13]], 0.012, 12), m.accent, 'handleArm' + i)); kids.push(M(rbox(0.42, 0.02, 0.02, 0.008), m.accent, 'rail' + i, [0.01, 0.1, s * 0.13])); kids.push(M(H.cyl(0.008, 0.008, 0.09, 8), m.accent, 'strut' + i, [-0.1, 0.14, s * 0.13])); kids.push(M(H.cyl(0.008, 0.008, 0.09, 8), m.accent, 'strutB' + i, [0.12, 0.14, s * 0.13])); });
      kids.push(M(H.cyl(0.022, 0.022, 0.32, 16), m.dark, 'grip', [-0.34, 0.46, 0], [PI / 2, 0, 0]));
      [[-0.14, -1], [-0.14, 1], [0.16, -1], [0.16, 1]].forEach(function (w, i) { kids.push(M(H.cyl(0.04, 0.04, 0.03, 24), m.dark, 'wheel' + i, [w[0], 0.04, w[1] * 0.13], [PI / 2, 0, 0])); });
      var goods = [[m.amber, -0.1, 0.4, -0.05], [m.blue, 0.02, 0.42, 0.06], [m.green, 0.13, 0.4, -0.04]].map(function (g, i) { return M(rbox(0.11, 0.11, 0.11, 0.025), g[0], 'goods' + i, [g[1], g[2], g[3]], [0, i * 0.4, 0.1]); });
      var cart = grp('cart', kids.concat(goods));
      return { root: grp('cartRoot', [cart]), cart: cart, goods: goods };
    }, function (p, P, K) {
      var land = 0;
      P.goods.forEach(function (g, i) { var t0 = 0.14 + i * 0.08, off = p < 0.12 ? 0.5 * E.in(seg(p, 0, 0.08)) : 0.5 * (1 - E.in(seg(p, t0, t0 + 0.1))); g.position.y += off + 0.03 * bump(p, t0 + 0.1, t0 + 0.16); g.visible = off < 0.42; land = Math.max(land, bump(p, t0 + 0.1, t0 + 0.15)); });
      H.sq(P.cart, 1 - 0.04 * land - 0.04 * bump(p, 0.4, 0.48));
      K.ringAt(seg(p, 0.4, 0.74), 0.55); K.sparkAt(p, 0.41, [0.02, 0.48, 0]); K.haloAt(bump(p, 0.4, 0.72) * 0.5, [0, 0.4, 0]);
    }, [0.5, 0.26, 0.14]);

    // 2 ─ Shopping bag: it crouches, an item drops in from above, the bag catches it with a squash, hops and gets a check.
    F('shoppingbag', 'Shopping bag', 'marketing', 'bag shopping purchase retail gift buy store order haul checkout', 'Gets an order', function (m) {
      var bag = M(rbox(0.36, 0.42, 0.18, 0.025), m.body, 'bagBody', [0, 0.21, 0]);
      var rim = M(rbox(0.362, 0.04, 0.182, 0.01), m.white, 'foldRim', [0, 0.405, 0]);
      var hf = M(H.tor(0.07, 0.01, PI, 8, 24), m.dark, 'handleFront', [0, 0.42, 0.06]), hb = M(H.tor(0.07, 0.01, PI, 8, 24), m.dark, 'handleBack', [0, 0.42, -0.06]);
      var logo = disc(0.05, m.white, 'logoDisc', [0, 0.22, 0.09]);
      var tissue = [M(H.ext(H.path([-0.08, 0, 0.06, 0, -0.02, 0.12]), 0.004, 0.002), m.white, 'tissueA', [-0.05, 0.42, 0.02], [0, 0, 0.2]), M(H.ext(H.path([-0.06, 0, 0.08, 0, 0.03, 0.1]), 0.004, 0.002), m.detail, 'tissueB', [0.06, 0.42, -0.02], [0, 0, -0.25])];
      var item = M(rbox(0.12, 0.1, 0.08, 0.02), m.accent, 'item', [0, 0.46, 0]);
      var bagG = grp('bag', [bag, rim, hf, hb, logo].concat(tissue));
      var badge = okBadge(m, 0.06, [0.2, 0.56, 0.04]);
      return { root: grp('shoppingbag', [bagG, item, badge]), bagG: bagG, item: item, badge: badge, tissue: tissue };
    }, function (p, P, K) {
      var fall = E.in(seg(p, 0.16, 0.34)); P.item.position.y += 0.5 * (1 - fall) - 0.2 * fall; P.item.visible = p > 0.14 && p < 0.35;
      var hop = H.arc(seg(p, 0.36, 0.52)); P.bagG.position.y += 0.08 * hop; H.sq(P.bagG, 1 - 0.07 * bump(p, 0.04, 0.16) - 0.09 * bump(p, 0.33, 0.4) - 0.05 * bump(p, 0.51, 0.58));
      P.tissue.forEach(function (t, i) { t.rotation.z += 0.12 * wob(p, 0.34, 0.7, 3) * (i ? -1 : 1); });
      show(P.badge, E.back(seg(p, 0.42, 0.56), 2) * (1 - E.in(seg(p, 0.85, 0.96))));
      K.shadowAt(0.08 * hop); K.ringAt(seg(p, 0.34, 0.7), 0.45); K.sparkAt(p, 0.43, [0.2, 0.58, 0.06]);
    }, [0.46, 0.27, 0.1]);

    // 3 ─ Cash register: two keys clack, the drawer shoots out with a ka-ching of gold sparks, then slides home.
    F('register', 'Cash register', 'marketing', 'cash register till sale checkout pos store payment money ka-ching', 'Ka-ching', function (m) {
      var base = M(rbox(0.52, 0.16, 0.4, 0.04), m.body, 'base', [0, 0.08, 0]);
      var drawer = grp('drawer', [M(rbox(0.46, 0.07, 0.34, 0.02), m.accent, 'drawerBox'), M(rbox(0.12, 0.02, 0.02, 0.008), m.dark, 'drawerPull', [0, 0, 0.175])], [0, 0.045, 0.035]);
      var keys = [];
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) keys.push(M(rbox(0.06, 0.02, 0.045, 0.008), r === 2 && c === 3 ? m.green : m.white, 'key' + r + c, [-0.105 + c * 0.07, 0.03, -0.06 + r * 0.055]));
      var deck = grp('keyDeck', [M(rbox(0.34, 0.03, 0.2, 0.02), m.dark, 'deckPlate')].concat(keys), [0, 0.18, 0.07]); deck.rotation.x = 0.22;
      var scr = H.painted(160, 64, 0.22, 0.09, function (x, w, h) { x.fillStyle = '#0E1A14'; x.fillRect(0, 0, w, h); x.fillStyle = '#4BE08F'; x.font = '700 38px ' + H.FONT; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText('$12.50', w - 10, h / 2 + 2); }, 'display');
      scr.position.z = 0.021;
      var head = grp('displayHead', [M(rbox(0.26, 0.12, 0.04, 0.02), m.dark, 'displayCase'), scr], [0, 0.32, -0.12]); head.rotation.x = -0.2;
      var neck = M(H.cyl(0.02, 0.02, 0.12, 12), m.satin, 'displayNeck', [0, 0.24, -0.13]);
      return { root: grp('register', [base, drawer, deck, head, neck]), drawer: drawer, keys: keys, head: head };
    }, function (p, P, K) {
      P.keys[5].position.y -= 0.012 * bump(p, 0.1, 0.16); P.keys[11].position.y -= 0.012 * bump(p, 0.2, 0.27);
      P.drawer.position.z += 0.18 * E.back(seg(p, 0.3, 0.42), 1.6) * (1 - E.io(seg(p, 0.82, 0.96)));
      P.head.rotation.z = 0.04 * wob(p, 0.32, 0.6, 3);
      K.sparkAt(p, 0.32, [0, 0.12, 0.3]); K.ringAt(seg(p, 0.32, 0.68), 0.55); K.haloAt(bump(p, 0.3, 0.62) * 0.7, [0, 0.32, -0.08]);
    }, [0.5, 0.2, 0.16]);

    // 4 ─ Receipt: the slip winds back into the slot, prints out again line by line and a green PAID stamp slams onto it.
    F('receipt', 'Receipt', 'marketing', 'receipt order confirmation purchase invoice payment paid total', 'Prints out', function (m) {
      var tex = H.canvasTex(128, 320, function (x, w, h) { x.clearRect(0, 0, w, h); x.fillStyle = '#FFFFFF'; x.beginPath(); x.moveTo(0, 0); for (var i = 0; i <= 8; i++) x.lineTo(i * 16, i % 2 ? 10 : 0); x.lineTo(w, h); x.lineTo(0, h); x.closePath(); x.fill(); x.fillStyle = '#B8B1AA'; for (var j = 0; j < 9; j++) { x.fillRect(14, 30 + j * 22, 56 - (j % 3) * 8, 7); x.fillRect(92, 30 + j * 22, 22, 7); } x.fillStyle = '#1E2230'; x.fillRect(14, 238, 100, 12); });
      var geo = new H.T.PlaneGeometry(0.24, 0.6, 1, 12), pos = geo.attributes.position; for (var i = 0; i < pos.count; i++) { var y = pos.getY(i); pos.setZ(i, -0.08 * Math.pow(Math.max(0, y) / 0.3, 2)); } geo.computeVertexNormals();
      var mat = new H.T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: H.T.DoubleSide, toneMapped: false }); mat.name = 'receiptPaper';
      var paper = new H.T.Mesh(geo, mat); paper.name = 'receipt'; paper.position.y = 0.3;
      var roll = grp('roll', [paper], [0, 0.07, 0.01]);
      var slot = M(rbox(0.32, 0.07, 0.14, 0.03), m.body, 'dispenser', [0, 0.035, 0]);
      var mouth = M(rbox(0.26, 0.012, 0.03, 0.004), m.dark, 'slot', [0, 0.071, 0.01]);
      var stamp = grp('paidStamp', [M(rbox(0.2, 0.08, 0.01, 0.02), m.green, 'stampPlate'), (function () { var l = tag('PAID', '#FFFFFF', 0.17); l.position.z = 0.006; return l; })()], [0.01, 0.2, 0.02]); stamp.rotation.z = -0.2;
      return { root: grp('receiptRoot', [slot, mouth, roll, stamp]), roll: roll, stamp: stamp };
    }, function (p, P, K) {
      var st = function (k) { return k - Math.sin(k * PI * 10) / (PI * 10); };
      P.roll.scale.y = Math.max(0.01, p < 0.1 ? 1 - E.in(seg(p, 0, 0.08)) : st(seg(p, 0.12, 0.4)));
      var on = p < 0.06 || p >= 0.42; P.stamp.visible = on; P.stamp.scale.setScalar(p >= 0.42 ? 1 + 0.7 * (1 - E.out(seg(p, 0.42, 0.48))) : 1);
      K.ringAt(seg(p, 0.42, 0.76), 0.45, true, [0, 0.27, 0.06]); K.sparkAt(p, 0.43, [0.1, 0.26, 0.05]); K.haloAt(bump(p, 0.42, 0.72) * 0.5, [0, 0.25, 0.05]);
    }, [0.5, 0.33, 0.06]);

    // 5 ─ Contract: the signature unwrites itself, then signs in one flowing line and the brand seal stamps down.
    F('contract', 'Contract', 'comms', 'contract agreement deal sign legal document close deal partnership', 'Gets signed', function (m) {
      var ink = gray('textLines');
      var page = M(rbox(0.44, 0.58, 0.012, 0.01), m.white, 'page');
      var lines = []; for (var i = 0; i < 6; i++) lines.push(M(rbox(0.32 - (i % 3) * 0.05, 0.016, 0.004, 0.006), ink, 'clause' + i, [-0.04 + (i % 3) * 0.0, 0.2 - i * 0.045, 0.007]));
      var head = M(rbox(0.22, 0.03, 0.004, 0.01), m.body, 'title', [-0.07, 0.25, 0.007]);
      var sl = M(rbox(0.24, 0.004, 0.003, 0.001), m.dark, 'signLine', [-0.06, -0.17, 0.007]);
      var pts = []; for (var j = 0; j <= 36; j++) { var u = j / 36; pts.push([-0.17 + u * 0.24, -0.14 + Math.sin(u * PI * 3.2) * 0.035 * (1 - u * 0.5) + Math.sin(u * PI * 9) * 0.008, 0.01]); }
      var curve = new H.T.CatmullRomCurve3(pts.map(V3)), sigGeo = new H.T.TubeGeometry(curve, 80, 0.0045, 8, false);
      var sig = M(sigGeo, H.gloss(0x1E2A6E, { roughness: 0.25 }, 'ink'), 'signature');
      var seal = grp('seal', [disc(0.065, m.body, 'sealDisc'), M(H.tor(0.055, 0.006, null, 8, 40), m.goldm, 'sealRing', [0, 0, 0.016])], [0.14, -0.2, 0.02]);
      var doc = grp('doc', [page, head, sl, sig, seal].concat(lines), [0, 0.32, 0]); doc.rotation.x = -0.35;
      return { root: grp('contract', [doc]), sigGeo: sigGeo, seal: seal, doc: doc };
    }, function (p, P, K) {
      var k = p < 0.12 ? 1 - E.io(seg(p, 0, 0.1)) : E.io(seg(p, 0.14, 0.4));
      P.sigGeo.setDrawRange(0, Math.floor(k * 80) * 48);
      var on = p < 0.06 || p >= 0.42; P.seal.visible = on; P.seal.scale.setScalar(p >= 0.42 ? 1 + 0.8 * (1 - E.out(seg(p, 0.42, 0.48))) : 1); P.seal.rotation.z = p >= 0.42 ? -0.6 * (1 - E.out(seg(p, 0.42, 0.5))) : 0;
      H.sq(P.doc, 1 - 0.03 * bump(p, 0.46, 0.52));
      K.ringAt(seg(p, 0.46, 0.8), 0.5, false, [0.14, 0.02, 0.1]); K.sparkAt(p, 0.47, [0.14, 0.22, 0.12]); K.haloAt(bump(p, 0.44, 0.76) * 0.5, [0.14, 0.24, 0.1]);
    }, [0.46, 0.3, 0.12]);

    // 6 ─ Money bag: the coins hop back inside, the bag heaves up and thuds down, and the coins spill out across the floor.
    F('moneybag', 'Money bag', 'marketing', 'money bag revenue funds budget savings profit cash raise round', 'Drops', function (m) {
      var sack = M(H.lathe([0, 0, 0.17, 0, 0.22, 0.06, 0.23, 0.16, 0.2, 0.26, 0.12, 0.33, 0.07, 0.36, 0.06, 0.38, 0.1, 0.43, 0.08, 0.46, 0, 0.44], 56), m.body, 'sack');
      var rope = M(H.tor(0.066, 0.014, null, 10, 40), goldMat('ropeGold'), 'rope', [0, 0.37, 0], [PI / 2, 0, 0]);
      var medal = grp('medallion', [disc(0.07, goldMat('medalGold'), 'medal'), (function () { var l = H.label('$', { pw: 0.11, ph: 0.11, size: 120, w: 128, h: 128, color: '#5A3E06', name: 'dollar' }); l.position.z = 0.016; return l; })()], [0, 0.17, 0.222]);
      var bagG = grp('bag', [sack, rope, medal]);
      var spots = [[0.3, 0.012, 0.12], [-0.28, 0.012, 0.16], [0.18, 0.012, 0.28]], coinGold = goldMat('coinGold');
      var coins = spots.map(function (s, i) { return M(H.cyl(0.04, 0.04, 0.012, 28), coinGold, 'coin' + i, s, [0.1 * i, 0, 0.2 * i]); });
      return { root: grp('moneybag', [bagG].concat(coins)), bagG: bagG, coins: coins, spots: spots };
    }, function (p, P, K) {
      var up = E.out(seg(p, 0.12, 0.24)) * (1 - E.in(seg(p, 0.24, 0.34)));
      P.bagG.position.y += 0.18 * up; H.sq(P.bagG, 1 + 0.06 * up - 0.12 * bump(p, 0.33, 0.42));
      P.coins.forEach(function (c, i) { var s = P.spots[i], k = p < 0.12 ? 1 - seg(p, 0.02 + i * 0.02, 0.08 + i * 0.02) : seg(p, 0.34 + i * 0.03, 0.52 + i * 0.03); c.position.set(s[0] * k, s[1] + 0.42 * (1 - k) + 0.18 * H.arc(k), s[2] * k); c.rotation.x += k * 6; c.visible = k > 0.02; });
      K.shadowAt(0.18 * up); K.puffAt(p, 0.33); K.ringAt(seg(p, 0.34, 0.7), 0.6); K.sparkAt(p, 0.35, [0, 0.44, 0]);
    }, [0.5, 0.24, 0.16]);

    // 7 ─ Banknotes: the notes snap into a banded stack, the band pings off and they fan out like a winning hand.
    F('cash', 'Banknotes', 'marketing', 'cash money bills banknotes payment budget pay revenue spend', 'Fans out', function (m) {
      var bill = H.canvasTex(256, 128, function (x, w, h) { var g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2E9E6A'); g.addColorStop(1, '#1D7A50'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 6; x.strokeRect(10, 10, w - 20, h - 20); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.ellipse(w / 2, h / 2, 34, 40, 0, 0, PI * 2); x.fill(); x.fillStyle = '#1D7A50'; x.font = '800 50px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', w / 2, h / 2 + 3); x.fillStyle = '#FFFFFF'; x.font = '800 26px ' + H.FONT; x.fillText('100', 40, 30); x.fillText('100', w - 40, h - 28); });
      var billMat = new H.T.MeshBasicMaterial({ map: bill, toneMapped: false }); billMat.name = 'banknote';
      var bills = []; for (var i = 0; i < 5; i++) { var b = new H.T.Mesh(new H.T.PlaneGeometry(0.4, 0.2), billMat); b.name = 'bill' + i; b.position.set(0, 0.09, 0.004 * i); var back = M(H.plane(0.4, 0.2), H.gloss(0x1D7A50, { roughness: 0.5 }, 'billBack'), 'billBack' + i, [0, 0.09, 0.004 * i - 0.0005], [0, PI, 0]); bills.push(grp('billPivot' + i, [b, back])); }
      var band = M(rbox(0.07, 0.22, 0.03, 0.01), m.white, 'band', [0, 0.09, 0.01]);
      var fan = grp('fan', bills.concat([band]), [0, 0.2, 0]); fan.rotation.x = -0.15;
      return { root: grp('cash', [fan]), bills: bills, band: band, fan: fan };
    }, function (p, P, K) {
      var f = p < 0.12 ? 1 - E.io(seg(p, 0, 0.1)) : E.back(seg(p, 0.3, 0.44), 1.5);
      P.bills.forEach(function (b, i) { b.rotation.z = (i - 2) * 0.3 * f; });
      var off = seg(p, 0.28, 0.4); P.band.visible = p > 0.06 && p < 0.4; P.band.position.y += 0.4 * E.out(off); P.band.rotation.z = 3 * off;
      P.fan.position.y += 0.03 * bump(p, 0.3, 0.46);
      K.sparkAt(p, 0.3, [0, 0.32, 0.04]); K.ringAt(seg(p, 0.42, 0.76), 0.5); K.haloAt(bump(p, 0.4, 0.74) * 0.5, [0, 0.3, 0.05]);
    }, [0.46, 0.32, 0.08]);

    // 8 ─ Wallet: it snaps shut, swings back open and the brand card rises out of its slot with a sparkle.
    F('wallet', 'Wallet', 'marketing', 'wallet payment card pay digital money purse spend checkout', 'Opens', function (m) {
      var leather = H.gloss(0x4A2E22, { roughness: 0.45, clearcoat: 0.4 }, 'leather');
      var Lh = grp('halfL', [M(rbox(0.3, 0.42, 0.03, 0.04), leather, 'leftHalf', [-0.15, 0, 0]), M(rbox(0.26, 0.3, 0.004, 0.02), H.gloss(0x5E3B2C, { roughness: 0.5 }, 'pocket'), 'pocketL', [-0.15, -0.04, 0.017])]);
      var cards = [[m.blue, 0.1], [m.amber, 0.05], [m.white, 0.0]].map(function (c, i) { return M(rbox(0.24, 0.15, 0.006, 0.02), c[0], 'card' + i, [0.15, 0.08 + c[1], 0.018 + i * 0.002]); });
      var Rh = grp('halfR', [M(rbox(0.3, 0.42, 0.03, 0.04), leather, 'rightHalf', [0.15, 0, 0]), M(rbox(0.26, 0.22, 0.004, 0.02), H.gloss(0x5E3B2C, { roughness: 0.5 }, 'slotPocket'), 'slotPocket', [0.15, -0.08, 0.024])].concat(cards));
      var hero = M(rbox(0.24, 0.15, 0.008, 0.02), m.body, 'heroCard', [0.15, -0.02, 0.022]); Rh.add(hero);
      var w = grp('wallet', [Lh, Rh, M(H.cyl(0.018, 0.018, 0.42, 16), leather, 'spine')], [0, 0.3, 0]);
      Lh.rotation.y = 0.32; Rh.rotation.y = -0.32;
      return { root: grp('walletRoot', [w]), Lh: Lh, Rh: Rh, hero: hero };
    }, function (p, P, K) {
      var shut = E.io(seg(p, 0, 0.12)) * (1 - E.back(seg(p, 0.16, 0.36), 1.3));
      P.Rh.rotation.y += -(PI - 0.7) * shut; P.Lh.rotation.y -= 0.2 * shut;
      P.hero.position.y += p < 0.12 ? -0.12 * seg(p, 0, 0.06) : -0.12 + 0.24 * E.back(seg(p, 0.36, 0.5), 1.6);
      K.sparkAt(p, 0.46, [0.22, 0.52, 0.06]); K.ringAt(seg(p, 0.4, 0.74), 0.5); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0.15, 0.42, 0.05]);
    }, [0.46, 0.32, 0.06]);

    // 9 ─ Kanban board: the card jumps back to Doing, then is lifted, carried across and dropped into Done.
    F('kanban', 'Kanban board', 'comms', 'kanban board tasks project management todo in progress done sprint team', 'Moves card', function (m) {
      var board = M(rbox(0.82, 0.54, 0.03, 0.05), m.dark, 'board');
      var heads = [S.blue, S.amber, S.green].map(function (c, i) { return M(rbox(0.22, 0.035, 0.012, 0.012), H.gloss(c, null, 'column' + i), 'header' + i, [-0.26 + i * 0.26, 0.21, 0.02]); });
      var divs = [-0.13, 0.13].map(function (x, i) { return M(rbox(0.006, 0.44, 0.01, 0.002), H.gloss(0x3A3F4E, { roughness: 0.4 }, 'divider'), 'divider' + i, [x, -0.02, 0.018]); });
      var card = function (n, x, y, c) { return grp(n, [M(rbox(0.21, 0.09, 0.02, 0.02), m.white, n + 'Card'), M(rbox(0.012, 0.07, 0.022, 0.004), c, n + 'Stripe', [-0.09, 0, 0.002]), M(rbox(0.12, 0.012, 0.022, 0.004), gray(n + 'Ink'), n + 'Text', [0.0, 0.015, 0.002])], [x, y, 0.03]); };
      var cards = [card('t1', -0.26, 0.12, m.blue), card('t2', -0.26, 0.0, m.blue), card('d1', 0, 0.12, m.amber), card('done1', 0.26, 0.12, m.green)];
      var mover = card('moving', 0.26, 0.0, m.amber);
      var b = grp('kanban', [board].concat(heads, divs, cards, [mover]), [0, 0.32, 0]); b.rotation.x = -0.15;
      return { root: grp('kanbanRoot', [b]), mover: mover, doneHead: heads[2] };
    }, function (p, P, K) {
      var back = E.io(seg(p, 0, 0.1)), go = E.io(seg(p, 0.14, 0.36));
      var x = p < 0.12 ? 0.26 - 0.26 * back : 0.26 * go; P.mover.position.x = x;
      var lift = p < 0.12 ? bump(p, 0, 0.1) : bump(p, 0.12, 0.38); P.mover.position.z += 0.07 * lift; P.mover.scale.setScalar(1 + 0.1 * lift); P.mover.rotation.z = 0.12 * lift * (p < 0.12 ? -1 : 1);
      H.sq(P.mover, 1 - 0.1 * bump(p, 0.37, 0.43));
      P.doneHead.scale.set(1 + 0.15 * bump(p, 0.38, 0.54), 1 + 0.4 * bump(p, 0.38, 0.54), 1);
      K.sparkAt(p, 0.39, [0.26, 0.36, 0.08]); K.ringAt(seg(p, 0.38, 0.72), 0.45, true, [0.26, 0.32, 0.06]); K.haloAt(bump(p, 0.38, 0.7) * 0.5, [0.26, 0.4, 0.05]);
    }, [0.5, 0.32, 0.08]);

    // 10 ─ Telephone: the handset rattles as it rings, then lifts off the cradle to answer and later hangs up.
    F('telephone', 'Telephone', 'comms', 'phone call telephone sales call support hotline ring contact desk', 'Rings', function (m) {
      var base = M(rbox(0.42, 0.13, 0.32, 0.05), m.body, 'base', [0, 0.065, 0]);
      var keys = []; for (var r = 0; r < 4; r++) for (var c = 0; c < 3; c++) keys.push(M(rbox(0.04, 0.03, 0.012, 0.008), m.white, 'key' + r + c, [-0.05 + c * 0.05, 0.06 - r * 0.038, 0.012]));
      var panel = grp('keypad', [M(rbox(0.2, 0.17, 0.02, 0.02), m.dark, 'keypadPlate')].concat(keys), [0, 0.14, 0.12]); panel.rotation.x = -0.9;
      var prongs = [-0.15, 0.15].map(function (x, i) { return M(rbox(0.05, 0.06, 0.07, 0.012), m.dark, 'cradle' + i, [x, 0.15, -0.05]); });
      var hs = grp('handset', [M(H.capsule(0.03, 0.3, 20), m.body, 'grip', null, [0, 0, PI / 2]), M(H.cyl(0.05, 0.045, 0.05, 24), m.body, 'earpiece', [-0.17, -0.025, 0]), M(H.cyl(0.05, 0.045, 0.05, 24), m.body, 'mouthpiece', [0.17, -0.025, 0])], [0, 0.22, -0.05]);
      return { root: grp('telephone', [base, panel, hs].concat(prongs)), hs: hs };
    }, function (p, P, K) {
      var ring = seg(p, 0.06, 0.12) * (1 - seg(p, 0.3, 0.34));
      P.hs.position.y += 0.018 * Math.abs(Math.sin(p * 90)) * ring; P.hs.rotation.z = 0.05 * Math.sin(p * 70) * ring;
      var lift = E.back(seg(p, 0.36, 0.5), 1.4) * (1 - E.io(seg(p, 0.82, 0.96)));
      P.hs.position.y += 0.16 * lift; P.hs.position.z += 0.06 * lift; P.hs.rotation.z += 0.35 * lift; P.hs.rotation.x = -0.25 * lift;
      K.ringAt(seg(p, 0.08, 0.36), 0.5, true, [0, 0.24, 0]); K.haloAt(bump(p, 0.36, 0.7) * 0.5, [0, 0.36, 0]); K.sparkAt(p, 0.37, [0.2, 0.4, 0]);
    }, [0.46, 0.2, 0.18]);

    // 11 ─ Briefcase: both latches flick up, the lid pops open on a glowing deal document, then it shuts again.
    F('briefcase', 'Briefcase', 'marketing', 'briefcase business work job sales enterprise b2b deal pitch portfolio', 'Snaps open', function (m) {
      var shell = M(rbox(0.56, 0.4, 0.09, 0.05), m.body, 'caseBottom', [0, 0.045, 0], [-PI / 2, 0, 0]);
      var inner = M(rbox(0.5, 0.34, 0.004, 0.03), m.dark, 'lining', [0, 0.092, 0], [-PI / 2, 0, 0]);
      var docM = H.lamp(0xFFFFFF, 0.2, 'dealDoc');
      var doc = M(rbox(0.3, 0.22, 0.006, 0.01), docM, 'document', [0, 0.096, 0], [-PI / 2, 0, 0]);
      var lid = grp('lidHinge', [M(rbox(0.56, 0.4, 0.07, 0.05), m.body, 'lid', [0, 0.035, 0.2], [-PI / 2, 0, 0])], [0, 0.09, -0.2]);
      var latches = [-0.18, 0.18].map(function (x, i) { return grp('latch' + i, [M(rbox(0.05, 0.035, 0.012, 0.006), m.goldm, 'latchPlate' + i, [0, 0.0175, 0])], [x, 0.08, 0.202]); });
      var handle = M(H.tor(0.06, 0.013, PI, 10, 24), m.dark, 'handle', [0, 0.06, 0.21], [-PI / 2, 0, 0]);
      return { root: grp('briefcase', [shell, inner, doc, lid, handle].concat(latches)), lid: lid, latches: latches, doc: doc, docM: docM };
    }, function (p, P, K) {
      P.latches.forEach(function (l, i) { var t0 = 0.08 + i * 0.06; l.rotation.x = -1.2 * E.back(seg(p, t0, t0 + 0.06), 2) * (1 - E.io(seg(p, 0.9, 0.97))); });
      var open = E.back(seg(p, 0.24, 0.42), 1.4) * (1 - E.io(seg(p, 0.82, 0.94)));
      P.lid.rotation.x = -1.75 * open;
      P.doc.position.y += 0.08 * E.out(seg(p, 0.4, 0.56)) * (1 - seg(p, 0.78, 0.86)); P.doc.rotation.x += 0.4 * seg(p, 0.4, 0.56) * (1 - seg(p, 0.78, 0.86));
      P.docM.emissiveIntensity = 0.2 + 0.9 * bump(p, 0.38, 0.8);
      K.sparkAt(p, 0.1, [-0.18, 0.1, 0.22]); K.haloAt(bump(p, 0.38, 0.8) * 0.7, [0, 0.2, 0]); K.ringAt(seg(p, 0.42, 0.76), 0.55);
    }, [0.48, 0.12, 0.36]);

    // Business card: a lacquered holder with a stack of cards; the front card lifts out, flips once to show its back
    // (finish colour, gold star) and front (avatar and name lines), drops back in with a ring and settles.
    F('bizcard', 'Business card', 'comms', 'business card contact network intro sales lead vcard connect meet', 'Flips', function (m) {
      var X = H, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, cB = '#' + m.body.color.getHexString(), cw = 0.44, ch = 0.26;
      var frontT = X.canvasTex(512, 300, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = cB; x.beginPath(); x.arc(110, 150, 62, 0, PI * 2); x.fill(); x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(110, 132, 22, 0, PI * 2); x.fill(); x.beginPath(); x.arc(110, 196, 38, PI, 0); x.fill(); x.fillStyle = 'rgba(30,34,48,0.8)'; x.fillRect(200, 104, 220, 22); x.fillStyle = 'rgba(30,34,48,0.32)'; x.fillRect(200, 146, 170, 12); x.fillRect(200, 172, 200, 12); x.fillStyle = cB; x.fillRect(0, h - 18, w, 18); });
      var backT = X.canvasTex(512, 300, function (x, w, h) { x.fillStyle = cB; x.fillRect(0, 0, w, h); x.fillStyle = '#F0BA44'; x.beginPath(); for (var i = 0; i < 10; i++) { var a = -PI / 2 + i * PI / 5, r = i % 2 ? 26 : 62; x.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } x.closePath(); x.fill(); });
      var fM = new T.MeshPhysicalMaterial({ map: frontT, roughness: 0.35, clearcoat: 0.6 }), bM = new T.MeshPhysicalMaterial({ map: backT, roughness: 0.3, clearcoat: 0.8 }); fM.name = 'cardFront'; bM.name = 'cardBack';
      var card = grp('card', [M(rbox(cw, ch, 0.008, 0.02), m.white, 'cardStock'), M(X.plane(cw - 0.012, ch - 0.012), fM, 'cardFront', [0, 0, 0.0045]), M(X.plane(cw - 0.012, ch - 0.012), bM, 'cardBack', [0, 0, -0.0045], [0, PI, 0])]);
      var lifter = grp('lifter', [card], [0, 0.25, 0.03]); lifter.rotation.x = -0.18;
      var stack = []; for (var i = 0; i < 4; i++) { var s = M(rbox(cw, ch, 0.008, 0.02), i % 2 ? m.white : m.body, 'stackCard', [0, 0.25 + i * 0.004, 0.012 - i * 0.012]); s.rotation.x = -0.18; stack.push(s); }
      var holder = M(rbox(0.52, 0.12, 0.2, 0.04), m.dark, 'holder', [0, 0.06, 0]);
      var slot = M(rbox(0.47, 0.012, 0.075, 0.004), X.gloss(0x0B0D12, { roughness: 0.6 }, 'slot'), 'slot', [0, 0.121, 0.005]);
      return { root: grp('businessCards', [holder, slot].concat(stack, [lifter])), lifter: lifter, card: card };
    }, function (p, P, K) {
      var X = H, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob, PI = X.PI;
      var up = E.out(seg(p, 0.04, 0.18)) * (1 - E.in(seg(p, 0.76, 0.94)));
      P.lifter.position.y += 0.22 * up; P.lifter.position.z += 0.08 * up;
      P.card.rotation.y += E.io(seg(p, 0.16, 0.42)) * PI * 2;
      P.card.rotation.x += wob(p, 0.42, 0.72, 3) * 0.08;
      P.root.scale.y *= 1 - 0.03 * bump(p, 0.93, 1);
      K.ringAt(seg(p, 0.42, 0.8), 0.5, true, [0, 0.47, 0.1]); K.sparkAt(p, 0.42, [0, 0.5, 0.12]); K.haloAt(bump(p, 0.38, 0.8) * 0.6, [0, 0.47, 0.05]);
    }, [0.42, 0.26, 0.1]);

    // 13 ─ Gold bars: the top bar lifts and turns, drops onto the stack with a heavy clink and gold sparks.
    F('goldbar', 'Gold bars', 'marketing', 'gold bar bullion value premium revenue win wealth profit asset', 'Stacks up', function (m) {
      var g = extr(H.path([-0.15, 0, 0.15, 0, 0.11, 0.08, -0.11, 0.08]), 0.14, 0.008); g.translate(0, 0, -0.07);
      var P0 = goldMat('ingotGold'), P1 = H.gloss(0xE0A93A, { roughness: 0.45, metalness: 0.3 }, 'stampGold');
      var bar = function (n, pos, ry) { var b = grp(n, [M(g, P0, n + 'Ingot'), M(rbox(0.1, 0.06, 0.006, 0.01), P1, n + 'Stamp', [0, 0.089, 0], [-PI / 2, 0, 0])], pos); b.rotation.y = ry || 0; return b; };
      var b1 = bar('barA', [0, 0, -0.08], 0), b2 = bar('barB', [0, 0, 0.08], 0), top = bar('barTop', [0, 0.09, 0], 0.12);
      return { root: grp('goldbars', [b1, b2, top]), top: top };
    }, function (p, P, K) {
      var up = E.out(seg(p, 0.04, 0.18)) * (1 - E.in(seg(p, 0.2, 0.34)));
      P.top.position.y += 0.2 * up; P.top.rotation.y += PI * 0.5 * E.io(seg(p, 0.04, 0.34)) - PI * 0.5 * seg(p, 0.34, 0.341);
      H.sq(P.top, 1 - 0.1 * bump(p, 0.33, 0.4));
      K.sparkAt(p, 0.34, [0, 0.18, 0]); K.ringAt(seg(p, 0.34, 0.7), 0.5); K.haloAt(bump(p, 0.36, 0.76) * 0.7, [0, 0.16, 0]); K.shadowAt(0.2 * up);
    }, [0.42, 0.1, 0.3]);

    // 14 ─ Delivery truck: it zips off, drives back in with spinning wheels, brakes in a puff and drops a parcel with a check.
    F('truck', 'Delivery truck', 'marketing', 'truck delivery shipping order logistics ship arrive fulfilment van', 'Delivers', function (m) {
      var cargo = M(rbox(0.42, 0.26, 0.24, 0.03), m.white, 'cargoBox', [-0.07, 0.2, 0]);
      var stripe = M(rbox(0.43, 0.04, 0.245, 0.01), m.body, 'stripe', [-0.07, 0.15, 0]);
      var cab = M(rbox(0.16, 0.2, 0.22, 0.04), m.body, 'cab', [0.23, 0.165, 0]);
      var shield = M(rbox(0.02, 0.08, 0.18, 0.02), m.dark, 'windscreen', [0.31, 0.22, 0]);
      var sideW = [-1, 1].map(function (s, i) { return M(rbox(0.08, 0.07, 0.006, 0.02), m.dark, 'sideWindow' + i, [0.24, 0.22, s * 0.111]); });
      var headM = H.lamp(0xFFF3C8, 0.8, 'headlight');
      var lights = [-1, 1].map(function (s, i) { return M(H.sph(0.016, 12, 8), headM, 'headlight' + i, [0.311, 0.1, s * 0.07]); });
      var wheels = [[-0.18, -1], [-0.18, 1], [0.2, -1], [0.2, 1]].map(function (w, i) { return grp('wheel' + i, [M(H.cyl(0.055, 0.055, 0.04, 24), m.dark, 'tyre' + i), M(H.cyl(0.026, 0.026, 0.042, 12), m.accent, 'hub' + i), M(rbox(0.012, 0.004, 0.08, 0.002), m.accent, 'spoke' + i, [0, 0.022, 0])], [w[0], 0.055, w[1] * 0.12]); });
      wheels.forEach(function (w) { w.children.forEach(function (c) { c.rotation.x = PI / 2; }); });
      var truck = grp('truck', [cargo, stripe, cab, shield].concat(sideW, lights, wheels));
      var parcel = grp('parcel', [M(rbox(0.12, 0.1, 0.1, 0.015), m.amber, 'parcelBox'), M(rbox(0.125, 0.02, 0.105, 0.004), m.white, 'parcelTape')], [-0.4, 0.05, 0.05]);
      var badge = okBadge(m, 0.05, [-0.4, 0.22, 0.08]);
      return { root: grp('truckRoot', [truck, parcel, badge]), truck: truck, wheels: wheels, parcel: parcel, badge: badge };
    }, function (p, P, K) {
      var d = p < 0.12 ? 1.3 * E.in(seg(p, 0, 0.1)) : -1.3 * (1 - E.out(seg(p, 0.12, 0.34)));
      P.truck.position.x += d; P.truck.visible = Math.abs(d) < 0.9;
      P.wheels.forEach(function (w) { w.children.forEach(function (c) { c.rotation.y = -d / 0.055; }); });
      P.truck.rotation.z = -0.06 * bump(p, 0.33, 0.42);
      var pk = p < 0.12 ? 1 - seg(p, 0, 0.05) : seg(p, 0.4, 0.56); P.parcel.visible = pk > 0.01; P.parcel.position.x += 0.12 * (1 - pk); P.parcel.position.y += 0.16 * H.arc(pk);
      show(P.badge, p < 0.12 ? 1 - seg(p, 0, 0.05) : E.back(seg(p, 0.54, 0.66), 2));
      K.puffAt(p, 0.33); K.ringAt(seg(p, 0.34, 0.66), 0.55); K.sparkAt(p, 0.56, [-0.4, 0.2, 0.08]);
    }, [0.52, 0.18, 0.12]);

    // 15 ─ Loyalty card: the last spot clears, the stamp comes down hard on it, the star fills and a reward pops out.
    F('punchcard', 'Loyalty card', 'marketing', 'loyalty card punch rewards repeat customer stamp perks retention', 'Gets stamped', function (m) {
      var card = M(rbox(0.56, 0.32, 0.014, 0.03), m.body, 'card');
      var rings = [], fills = [];
      for (var i = 0; i < 5; i++) { rings.push(M(H.tor(0.036, 0.006, null, 8, 32), m.white, 'spot' + i, [-0.2 + i * 0.1, -0.03, 0.009])); fills.push(disc(0.028, m.white, 'stamp' + i, [-0.2 + i * 0.1, -0.03, 0.004])); }
      fills.forEach(function (f) { f.scale.set(1, 1, 0.15); });
      var title = M(rbox(0.22, 0.03, 0.004, 0.012), m.white, 'cardTitle', [-0.12, 0.1, 0.009]);
      var stamper = grp('stamper', [M(H.cyl(0.04, 0.04, 0.03, 24), m.dark, 'stampBase', [0, 0.015, 0]), M(H.cyl(0.014, 0.018, 0.1, 16), m.white, 'stampNeck', [0, 0.08, 0]), M(H.sph(0.035, 20, 14), m.white, 'stampKnob', [0, 0.15, 0])], [0.2, 0.11, 0.18]);
      stamper.rotation.x = PI / 2;
      var gift = grp('reward', [M(rbox(0.08, 0.07, 0.07, 0.012), m.amber, 'giftBox'), M(rbox(0.085, 0.015, 0.075, 0.004), m.white, 'giftRibbon')], [0.22, 0.22, 0.03]);
      var c = grp('loyalty', [card, title, stamper, gift].concat(rings, fills), [0, 0.3, 0]); c.rotation.x = -0.12;
      return { root: grp('punchcard', [c]), fills: fills, stamper: stamper, gift: gift };
    }, function (p, P, K) {
      var down = E.in(seg(p, 0.16, 0.34)) * (1 - E.out(seg(p, 0.38, 0.56))), away = seg(p, 0.0, 0.12);
      P.stamper.position.z = 0.18 - 0.15 * down; P.stamper.position.y = -0.03 + 0.14 * (1 - down);
      H.sq(P.stamper, 1 - 0.15 * bump(p, 0.33, 0.4));
      var last = P.fills[4]; last.visible = p < 0.08 || p >= 0.35; last.scale.set(p >= 0.35 ? 1 + 0.4 * (1 - E.out(seg(p, 0.35, 0.45))) : 1, p >= 0.35 ? 1 + 0.4 * (1 - E.out(seg(p, 0.35, 0.45))) : 1, 0.15);
      show(P.gift, p < 0.1 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.44, 0.58), 2)); P.gift.rotation.y = p * 2;
      K.ringAt(seg(p, 0.35, 0.7), 0.45, true, [0.2, 0.27, 0.06]); K.sparkAt(p, 0.45, [0.22, 0.52, 0.06]); K.confettiAt(p, 0.46);
    }, [0.46, 0.32, 0.08]);

    // 16 ─ Gift card: the bow unties and flies off, the ribbons slip away, the card flips to show its value, then rewraps.
    F('giftcard', 'Gift card', 'marketing', 'gift card voucher present reward incentive referral bonus credit', 'Unwraps', function (m) {
      var card = M(rbox(0.56, 0.34, 0.014, 0.03), m.body, 'card');
      var rv = M(rbox(0.05, 0.345, 0.02, 0.004), m.white, 'ribbonV', [0.12, 0, 0]), rh = M(rbox(0.565, 0.05, 0.02, 0.004), m.white, 'ribbonH', [0, 0.04, 0]);
      var bow = grp('bow', [M(H.tor(0.04, 0.012, null, 10, 28), m.white, 'loopL', [-0.035, 0, 0], [0, 0.5, 0]), M(H.tor(0.04, 0.012, null, 10, 28), m.white, 'loopR', [0.035, 0, 0], [0, -0.5, 0]), M(H.sph(0.02, 14, 10), m.white, 'knot')], [0.12, 0.04, 0.025]);
      var value = H.label('$50', { pw: 0.26, ph: 0.13, size: 100, w: 256, h: 128, name: 'giftValue' }); value.position.z = -0.009; value.rotation.y = PI;
      var c = grp('gift', [card, rv, rh, bow, value], [0, 0.32, 0]);
      return { root: grp('giftcard', [c]), c: c, bow: bow, rv: rv, rh: rh };
    }, function (p, P, K) {
      var fly = seg(p, 0.1, 0.28), back = E.io(seg(p, 0.84, 0.97)), b = fly * (1 - back);
      P.bow.position.y += 0.35 * E.out(b); P.bow.rotation.z = 4 * b; P.bow.visible = b < 0.8;
      var r = E.io(seg(p, 0.22, 0.34)) * (1 - back); P.rv.scale.y = Math.max(0.01, 1 - r); P.rh.scale.x = Math.max(0.01, 1 - r); P.rv.visible = P.rh.visible = r < 0.98;
      P.c.rotation.y = PI * E.back(seg(p, 0.34, 0.46), 1.4) * (1 - back);
      K.ringAt(seg(p, 0.44, 0.78), 0.5); K.sparkAt(p, 0.45, [0, 0.46, -0.04]); K.confettiAt(p, 0.45); K.haloAt(bump(p, 0.42, 0.76) * 0.5, [0, 0.32, 0]);
    }, [0.46, 0.32, 0.06]);

    // 17 ─ Invoice: the stamp flips to DUE, the page lifts, then the stamp flips to a green PAID with a spark.
    F('invoice', 'Invoice', 'data', 'invoice bill payment due paid finance accounts billing reminder', 'Gets paid', function (m) {
      var ink = gray('lineItems');
      var kids = [M(rbox(0.42, 0.56, 0.012, 0.01), m.white, 'page'), M(rbox(0.42, 0.08, 0.014, 0.01), m.body, 'header', [0, 0.24, 0])];
      for (var i = 0; i < 4; i++) { kids.push(M(rbox(0.2, 0.016, 0.004, 0.006), ink, 'item' + i, [-0.08, 0.13 - i * 0.05, 0.007])); kids.push(M(rbox(0.06, 0.016, 0.004, 0.006), ink, 'amount' + i, [0.14, 0.13 - i * 0.05, 0.007])); }
      kids.push(M(rbox(0.32, 0.024, 0.004, 0.008), m.dark, 'total', [0.02, -0.09, 0.007]));
      var paid = grp('paidSide', [M(H.cyl(0.08, 0.08, 0.02, 40), m.green, 'paidDisc', null, [PI / 2, 0, 0]), (function () { var l = tag('PAID', '#FFFFFF', 0.13); l.position.z = 0.011; return l; })()]);
      var due = grp('dueSide', [M(H.cyl(0.08, 0.08, 0.02, 40), m.red, 'dueDisc', [0, 0, -0.004], [PI / 2, 0, 0]), (function () { var l = tag('DUE', '#FFFFFF', 0.12); l.position.z = -0.015; l.rotation.y = PI; return l; })()]);
      var stamp = grp('stamp', [paid, due], [0.11, -0.19, 0.03]);
      var page = grp('invoice', kids.concat([stamp]), [0, 0.32, 0]); page.rotation.x = -0.1;
      return { root: grp('invoiceRoot', [page]), page: page, stamp: stamp };
    }, function (p, P, K) {
      var flip = p < 0.12 ? E.io(seg(p, 0, 0.1)) : 1 - E.back(seg(p, 0.34, 0.44), 1.6);
      P.stamp.rotation.y = PI * flip; P.stamp.scale.setScalar(1 + 0.25 * bump(p, 0.34, 0.5));
      P.page.position.y += 0.04 * bump(p, 0.12, 0.34);
      K.sparkAt(p, 0.43, [0.11, 0.16, 0.08]); K.ringAt(seg(p, 0.42, 0.76), 0.42, true, [0.11, 0.13, 0.06]); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0.11, 0.14, 0.06]);
    }, [0.46, 0.32, 0.06]);

    // 18 ─ Barcode tag: a red laser sweeps across the bars, turns green with a beep ring and the tag hops on its string.
    F('barcode', 'Barcode', 'marketing', 'barcode product scan sku inventory retail price label code stock', 'Beeps', function (m) {
      var r = H.rng(29);
      var bars = H.painted(256, 128, 0.44, 0.22, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = '#16181F'; var X = 16; while (X < w - 16) { var bw = 2 + Math.floor(r() * 4); x.fillRect(X, 12, bw, 84); X += bw + 2 + Math.floor(r() * 4); } x.font = '600 18px ' + H.FONT; x.textAlign = 'center'; x.fillText('4 012345 678901', w / 2, 118); }, 'barcode');
      bars.position.set(0.03, 0, 0.011);
      var tagM = M(rbox(0.56, 0.3, 0.02, 0.04), m.white, 'tag');
      var hole = M(H.cyl(0.02, 0.02, 0.024, 20), m.dark, 'eyelet', [-0.24, 0.1, 0], [PI / 2, 0, 0]);
      var edge = M(rbox(0.04, 0.3, 0.022, 0.02), m.body, 'tagEdge', [-0.27, 0, 0]);
      var laserM = H.lamp(0xFF3B5C, 1.5, 'laser'), laser = M(H.plane(0.012, 0.26), laserM, 'laserLine', [0, 0, 0.02]);
      var tg = grp('tag', [tagM, edge, bars, hole, laser], [0.04, 0.3, 0]); tg.rotation.z = -0.08;
      var string = M(H.tube([[-0.2, 0.4, 0], [-0.27, 0.5, 0.02], [-0.36, 0.56, 0.04]], 0.006, 16), m.dark, 'string');
      return { root: grp('barcodeRoot', [tg, string]), tg: tg, laser: laser, laserM: laserM };
    }, function (p, P, K) {
      var k = seg(p, 0.14, 0.4); P.laser.position.x = -0.18 + 0.4 * E.io(k); P.laser.visible = p > 0.12 && p < 0.62;
      var c = p >= 0.4 ? S.green : 0xFF3B5C; P.laserM.color.setHex(c); P.laserM.emissive.setHex(c);
      P.tg.position.y += 0.05 * H.arc(seg(p, 0.42, 0.58)); P.tg.rotation.z += 0.06 * wob(p, 0.42, 0.8, 3);
      K.ringAt(seg(p, 0.4, 0.74), 0.5, true, [0.04, 0.3, 0.05]); K.sparkAt(p, 0.41, [0.2, 0.4, 0.05]);
    }, [0.5, 0.34, 0.06]);

    // 19 ─ A/B test: both bars drop to zero, race up, B wins: it lifts, A dims and a crown lands on B.
    F('abtest', 'A/B test', 'data', 'ab test experiment split variant compare winner optimise conversion', 'Picks a winner', function (m) {
      var crownShape = H.path([-0.08, 0, 0.08, 0, 0.09, 0.07, 0.045, 0.035, 0, 0.09, -0.045, 0.035, -0.09, 0.07]);
      var card = function (n, x, txt, barMat, h) {
        var bar = grp(n + 'BarPivot', [M(rbox(0.14, 0.22, 0.02, 0.02), barMat, n + 'Bar', [0, 0.11, 0])], [0, -0.16, 0.018]);
        var l = H.label(txt, { pw: 0.12, ph: 0.12, size: 110, w: 128, h: 128, color: '#16181F', name: n + 'Letter' }); l.position.set(0, 0.12, 0.017);
        return { g: grp(n, [M(rbox(0.28, 0.4, 0.03, 0.04), m.white, n + 'Card'), bar, l], [x, 0.3, 0]), bar: bar, h: h };
      };
      var A = card('variantA', -0.17, 'A', m.blue, 0.55), B = card('variantB', 0.17, 'B', m.green, 1);
      var crown = M(extr(crownShape, 0.03, 0.008), goldMat('crownGold'), 'crown', [0.17, 0.56, -0.015]);
      return { root: grp('abtest', [A.g, B.g, crown]), A: A, B: B, crown: crown };
    }, function (p, P, K) {
      [P.A, P.B].forEach(function (c, i) { var g = p < 0.12 ? 1 - (1 - 0.05) * seg(p, 0, 0.1) : 0.05 + (1 - 0.05) * E.out(seg(p, 0.12, 0.38)); c.bar.scale.y = Math.max(0.05, c.h * g + (1 - c.h) * 0); });
      var win = E.back(seg(p, 0.38, 0.5), 1.6); P.B.g.position.y += 0.05 * win; P.B.g.scale.setScalar(1 + 0.06 * win); P.A.g.scale.setScalar(1 - 0.06 * win);
      var cr = p < 0.12 ? 1 - seg(p, 0, 0.06) : E.back(seg(p, 0.4, 0.52), 1.5); P.crown.visible = cr > 0.01; P.crown.position.y += 0.2 * (1 - cr) + 0.05 * win; P.crown.rotation.y = 0.8 * (1 - cr);
      K.sparkAt(p, 0.5, [0.17, 0.62, 0.04]); K.ringAt(seg(p, 0.4, 0.74), 0.5); K.haloAt(bump(p, 0.4, 0.74) * 0.6, [0.17, 0.4, 0.05]);
    }, [0.48, 0.34, 0.06]);

    // 20 ─ Scoreboard: the bulbs chase, the score rolls back to 07, then flips over to 08 with confetti.
    F('scoreboard', 'Scoreboard', 'data', 'scoreboard score points leaderboard win results kpi big number goal', 'Scores', function (m) {
      var dig = function (txt) { return H.canvasTex(256, 160, function (x, w, h) { x.fillStyle = '#0B0C10'; x.fillRect(0, 0, w, h); x.fillStyle = '#FFB43A'; x.font = '800 128px ' + H.FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, w / 2, h / 2 + 8); }); };
      var mk = function (t, n) { var mat = new H.T.MeshBasicMaterial({ map: dig(t), toneMapped: false }); mat.name = n + 'Mat'; var mm = new H.T.Mesh(new H.T.PlaneGeometry(0.42, 0.26), mat); mm.name = n; return mm; };
      var oldD = grp('scoreOld', [mk('07', 'score07')], [0, -0.02, 0.042]), newD = grp('scoreNew', [mk('08', 'score08')], [0, -0.02, 0.042]);
      var board = M(rbox(0.62, 0.38, 0.08, 0.04), m.dark, 'board'), frame = M(rbox(0.68, 0.44, 0.06, 0.05), m.body, 'frame', [0, 0, -0.02]);
      var bulbs = [], bm = []; for (var i = 0; i < 9; i++) { var lm = H.lamp(0xFFB43A, 0.3, 'bulb' + i); bm.push(lm); bulbs.push(M(H.sph(0.014, 10, 8), lm, 'bulb' + i, [-0.26 + i * 0.065, 0.165, 0.042])); }
      var legs = [-0.22, 0.22].map(function (x, i) { return M(H.cyl(0.016, 0.016, 0.2, 12), m.satin, 'leg' + i, [x, -0.3, -0.02]); });
      var sb = grp('scoreboard', [frame, board, oldD, newD].concat(bulbs, legs), [0, 0.42, 0]);
      return { root: grp('scoreboardRoot', [sb]), oldD: oldD, newD: newD, bm: bm, sb: sb };
    }, function (p, P, K) {
      var f = p < 0.12 ? 1 - E.io(seg(p, 0.02, 0.1)) : E.io(seg(p, 0.32, 0.38));
      P.oldD.rotation.x = (PI / 2) * f; P.oldD.visible = f < 0.99; P.newD.rotation.x = -(PI / 2) * (1 - f); P.newD.visible = f > 0.01;
      var step = Math.floor(p * 12);
      P.bm.forEach(function (lm, i) { lm.emissiveIntensity = (step + i) % 3 === 0 ? 1.4 : 0.15; });
      P.sb.position.y += 0.02 * bump(p, 0.38, 0.5);
      K.confettiAt(p, 0.39); K.ringAt(seg(p, 0.38, 0.72), 0.55); K.haloAt(bump(p, 0.36, 0.72) * 0.6, [0, 0.42, 0.06]);
    }, [0.5, 0.36, 0.06]);
  }
  if (window.Sheroo3D && window.Sheroo3D.addPack) window.Sheroo3D.addPack(pack); else (window.SHEROO3D_PACKS = window.SHEROO3D_PACKS || []).push(pack);
})();
