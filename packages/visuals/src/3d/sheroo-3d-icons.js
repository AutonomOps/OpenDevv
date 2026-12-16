/**
 * ============================================================================
 *  code/sheroo-3d-icons.js                       the Icon kit for Sheroo3D
 * ============================================================================
 *  3,000 glossy 3D icons for Agentic video, 500 for each team:
 *  Product demos · Marketing launches · Data and growth · Training and enablement ·
 *  Internal communications · Customer success.
 *
 *  2,780 of them are curated glyphs (code/sheroo-3d-icon-data.js, from Tabler Icons, MIT) built as real
 *  geometry: every stroke of the glyph becomes a round glossy tube with round caps and joins (no flat decals),
 *  set on one of eight glossy bodies: tile, coin, bubble, hex, shield, burst, pebble, or the glyph itself
 *  floating over a pedestal. The other 220 are the kit's device screens (80, Product demos), badges
 *  (124, Marketing launches) and keycaps (16, Data and growth), which sheroo-3d.js builds.
 *
 *  Each icon performs one of 13 emotions picked from what the glyph means (a bell rings, a heart beats,
 *  a lock unlocks, a chart rises, a rocket launches, a gear spins, a magnifier scans…). All follow the
 *  house rules in 3d-icons-guidelines/: anticipation, action, impact at 30–50 %, follow-through and a
 *  resolution; at least one secondary reaction (floor ring, sparks, halo, glint, light); a pure function
 *  of (t, p); back at the rest pose by p = 1 so a replay never pops; no more than two flicker dips.
 *
 *  Ids: "ik.<team>.<glyph>.<form>", for example ik.success.heart-handshake.P
 *  Loaded by sheroo-3d.js with the model packs; registers itself through Sheroo3D.extend('ik', …).
 * ============================================================================
 */
(function () {
  'use strict';
  var S3 = window.Sheroo3D;
  if (!S3 || !S3.extend || S3.iconKit) return;
  var BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^\/]*$/, '');
  var H = S3.kit, PI = Math.PI, E = H.E, seg = H.seg, bump = H.bump, wob = H.wob;

  var TEAM_ORDER = ['product', 'marketing', 'data', 'training', 'comms', 'success'];
  var FORM_NAME = { T: 'Icon tile', C: 'Icon coin', B: 'Icon bubble', H: 'Icon hex', S: 'Icon shield', X: 'Icon burst', F: 'Floating icon', P: 'Icon pebble' };
  var FORM_SHORT = { T: 'tile', C: 'coin', B: 'bubble', H: 'hex', S: 'shield', X: 'burst', F: 'floating', P: 'pebble' };
  var EMO_NAME = { F: 'Flips', H: 'Hops', L: 'Launches', R: 'Rings', B: 'Beats', G: 'Lights up', U: 'Unlocks', S: 'Stamps', N: 'Shines', P: 'Pings', Y: 'Rises', O: 'Spins', K: 'Scans' };
  var UP = { ai: 'AI', api: 'API', csv: 'CSV', pdf: 'PDF', txt: 'TXT', doc: 'DOC', docx: 'DOCX', zip: 'ZIP', sql: 'SQL', html: 'HTML', json: 'JSON', id: 'ID', sim: 'SIM', qrcode: 'QR code', usb: 'USB', tv: 'TV', '3d': '3D', cpu: 'CPU', gps: 'GPS', rss: 'RSS', nft: 'NFT', svg: 'SVG', xml: 'XML', ppt: 'PPT', xls: 'XLS', jpg: 'JPG', png: 'PNG', imac: 'iMac', ipad: 'iPad', vr: 'VR', ar: 'AR', seo: 'SEO', www: 'WWW', ux: 'UX', ui: 'UI', faq: 'FAQ', pc: 'PC' };
  /** "device-imac-code" → "Device iMac code" */
  function human(g) { var s = g.split('-').map(function (w) { return UP[w] || w; }).join(' '); return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ------------------------------------------------------------------ the curated data → catalog entries */
  var D = null, ENTRY = {}, LIST = [];
  // Forms cycle through each team's mix in rank order, so neighbouring tiles never repeat a silhouette, and a glyph that
  // serves several teams always gets a different body in each (no two kit entries are the same object).
  var MIX = { product: 'TFTHTF', marketing: 'XFBXBF', data: 'HCTHCT', training: 'SCTSCT', comms: 'BTPBPT', success: 'PBSPBS' }, ALL_FORMS = 'TCBHSXFP';
  function assignForms(rows) {
    var used = {};
    ['success', 'training', 'comms', 'data', 'marketing', 'product'].forEach(function (tm) {
      var mx = MIX[tm]; (rows[tm] || []).forEach(function (q, i) {
        var g = q[0], u = used[g] || (used[g] = {}), root = g.split('-')[0], pref = [];
        if (tm === 'comms' && /^(message|messages|bubble|mail|comment)$/.test(root)) pref.push('B');
        if (tm === 'data' && /^(chart|graph|database)$/.test(root)) pref.push('H');
        for (var k = 0; k < mx.length; k++) pref.push(mx[(i + k) % mx.length]);
        var f = pref.concat(ALL_FORMS.split('')).filter(function (x) { return !u[x]; })[0] || q[1]; u[f] = 1; q[1] = f;
      });
    });
  }
  function index() {
    var teams = S3.teams || {}, rows = {}; ENTRY = {}; LIST = [];
    TEAM_ORDER.forEach(function (tm) { rows[tm] = String((D.t || {})[tm] || '').split('|').filter(Boolean).map(function (s) { return s.split('~'); }); });
    assignForms(rows);
    TEAM_ORDER.forEach(function (tm) {
      rows[tm].forEach(function (q) {
        var g = q[0], f = q[1], em = q[2], variant = q[3] === 'v';
        if (!D.g[g] || !FORM_NAME[f]) return;
        var key = tm + '.' + g + '.' + f; if (ENTRY[key]) return;
        ENTRY[key] = { glyph: g, form: f, emo: EMO_NAME[em] ? em : 'F', team: tm };
        LIST.push({
          id: 'ik.' + key, place: 'ik.' + key, name: human(g) + (variant ? ' (' + FORM_SHORT[f] + ')' : ''), familyName: FORM_NAME[f],
          sub: EMO_NAME[em] || 'Flips', team: tm, teamName: teams[tm] || tm, kind: 'kit', dur: 2.4,
          tags: (g.replace(/-/g, ' ') + ' ' + D.g[g][1] + ' ' + FORM_NAME[f] + ' ' + (EMO_NAME[em] || '') + ' ' + (teams[tm] || '') + ' icon symbol').toLowerCase()
        });
      });
    });
  }

  /* ------------------------------------------------------------------ SVG path → polylines (24×24 box, y down)
   * Handles every command Tabler uses (M L H V C S Q T A Z, absolute and relative). Curves and arcs are
   * sampled by length so a small circle and a long arc both stay smooth. */
  function arcTo(x1, y1, rx, ry, phi, fa, fs, x2, y2, push) {
    if (!rx || !ry) { push(x2, y2); return; }
    var c = Math.cos(phi), s = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
    rx = Math.abs(rx); ry = Math.abs(ry); var lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry); if (lam > 1) { var sl = Math.sqrt(lam); rx *= sl; ry *= sl; }
    var num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
    var co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, den ? num / den : 0)), cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
    var cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
    var ang = function (ux, uy, vx, vy) { return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); };
    var t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry), dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
    if (!fs && dt > 0) dt -= 2 * PI; else if (fs && dt < 0) dt += 2 * PI;
    var n = Math.max(4, Math.min(48, Math.ceil(Math.abs(dt) * Math.max(rx, ry) / 0.8)));
    for (var k = 1; k <= n; k++) { var t = t1 + dt * k / n, ex = rx * Math.cos(t), ey = ry * Math.sin(t); push(c * ex - s * ey + cx, s * ex + c * ey + cy); }
  }
  function flatten(d) {
    var tk = String(d).match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [], i = 0, cmd = '', prev = '';
    var x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, out = [], cur = null;
    var isCmd = function (s) { return /^[a-zA-Z]$/.test(s); }, nx = function () { return parseFloat(tk[i++]); };
    var start = function (px, py) { cur = { pts: [[px, py]], closed: false }; out.push(cur); };
    var to = function (px, py) { if (!cur) start(x, y); cur.pts.push([px, py]); };
    var cubic = function (x1, y1, x2, y2, x3, y3) { var L = Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2), n = Math.max(4, Math.min(28, Math.ceil(L / 0.7))); for (var k = 1; k <= n; k++) { var t = k / n, u = 1 - t; to(u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3); } };
    var quad = function (x1, y1, x2, y2) { var L = Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1), n = Math.max(4, Math.min(24, Math.ceil(L / 0.7))); for (var k = 1; k <= n; k++) { var t = k / n, u = 1 - t; to(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2); } };
    while (i < tk.length) {
      if (isCmd(tk[i])) cmd = tk[i++]; else if (!cmd) { i++; continue; }
      var C = cmd.toUpperCase(), rel = cmd !== C;
      if (C === 'Z') { if (cur) cur.closed = true; x = sx; y = sy; cur = null; prev = 'Z'; continue; }
      if (i >= tk.length || isCmd(tk[i])) { continue; }
      if (C === 'M') { var mx = nx(), my = nx(); if (rel) { mx += x; my += y; } x = sx = mx; y = sy = my; start(x, y); cmd = rel ? 'l' : 'L'; prev = 'M'; continue; }
      if (C === 'L') { var lx = nx(), ly = nx(); if (rel) { lx += x; ly += y; } to(lx, ly); x = lx; y = ly; }
      else if (C === 'H') { var hx = nx(); if (rel) hx += x; to(hx, y); x = hx; }
      else if (C === 'V') { var vy = nx(); if (rel) vy += y; to(x, vy); y = vy; }
      else if (C === 'C') { var a1 = nx(), b1 = nx(), a2 = nx(), b2 = nx(), a3 = nx(), b3 = nx(); if (rel) { a1 += x; b1 += y; a2 += x; b2 += y; a3 += x; b3 += y; } cubic(a1, b1, a2, b2, a3, b3); lcx = a2; lcy = b2; x = a3; y = b3; }
      else if (C === 'S') { var c2x = nx(), c2y = nx(), ex = nx(), ey = nx(); if (rel) { c2x += x; c2y += y; ex += x; ey += y; } var rf = prev === 'C' || prev === 'S'; cubic(rf ? 2 * x - lcx : x, rf ? 2 * y - lcy : y, c2x, c2y, ex, ey); lcx = c2x; lcy = c2y; x = ex; y = ey; }
      else if (C === 'Q') { var q1x = nx(), q1y = nx(), qx = nx(), qy = nx(); if (rel) { q1x += x; q1y += y; qx += x; qy += y; } quad(q1x, q1y, qx, qy); lqx = q1x; lqy = q1y; x = qx; y = qy; }
      else if (C === 'T') { var tx = nx(), ty = nx(); if (rel) { tx += x; ty += y; } var rq = prev === 'Q' || prev === 'T', c1x = rq ? 2 * x - lqx : x, c1y = rq ? 2 * y - lqy : y; quad(c1x, c1y, tx, ty); lqx = c1x; lqy = c1y; x = tx; y = ty; }
      else if (C === 'A') { var rx = nx(), ry = nx(), ph = nx(), fa = nx(), fs = nx(), ax = nx(), ay = nx(); if (rel) { ax += x; ay += y; } arcTo(x, y, rx, ry, ph * PI / 180, fa, fs, ax, ay, to); x = ax; y = ay; }
      else { i++; }
      prev = C;
    }
    return out.filter(function (s) { return s.pts.length; });
  }

  /* ------------------------------------------------------------------ polylines → one merged tube geometry
   * A run of the stroke between two sharp corners becomes one smooth tube; spheres make the round caps and
   * joins Tabler's strokes have. On the pebble the glyph follows the curved face. */
  function addTube(B, pts, r) {
    var n = pts.length, R = 10, base = B.pos.length / 3;
    for (var i = 0; i < n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      var nxv = -ty, nyv = tx; // in-plane normal; binormal is +z, so (tangent, normal, binormal) is right-handed
      for (var j = 0; j < R; j++) { var th = j / R * 2 * PI, c = Math.cos(th), s = Math.sin(th); B.pos.push(pts[i][0] + nxv * c * r, pts[i][1] + nyv * c * r, pts[i][2] + s * r); B.nor.push(nxv * c, nyv * c, s); }
    }
    for (var k = 0; k < n - 1; k++) for (var q = 0; q < R; q++) { var q2 = (q + 1) % R, i0 = base + k * R + q, i1 = base + (k + 1) * R + q, i2 = base + (k + 1) * R + q2, i3 = base + k * R + q2; B.idx.push(i0, i3, i1, i1, i3, i2); }
  }
  function addSphere(B, p, r) {
    var W = 12, Hh = 8, base = B.pos.length / 3;
    for (var i = 0; i <= Hh; i++) { var ph = i / Hh * PI; for (var j = 0; j <= W; j++) { var th = j / W * 2 * PI, x = -Math.cos(th) * Math.sin(ph), y = Math.cos(ph), z = Math.sin(th) * Math.sin(ph); B.pos.push(p[0] + x * r, p[1] + y * r, p[2] + z * r); B.nor.push(x, y, z); } }
    for (var a = 0; a < Hh; a++) for (var b = 0; b < W; b++) { var v0 = base + a * (W + 1) + b, v1 = v0 + W + 1; B.idx.push(v0 + 1, v0, v1 + 1, v0, v1, v1 + 1); }
  }
  var geoCache = {}, geoOrder = [];
  /** o: { size, weight, z (flat face, tube centre sits 0.42 r above it), surf: [a, b, c] ellipsoid face, free: true for floating } */
  function glyphGeo(name, o) {
    var key = name + '|' + o.size + '|' + o.weight + '|' + o.z + '|' + (o.surf ? 'p' : '') + (o.free ? 'f' : ''); if (geoCache[key]) return geoCache[key];
    var T = H.T, S = o.size / 24, r = S * o.weight, B = { pos: [], nor: [], idx: [] }, caps = {};
    var zAt = function (x, y) {
      if (o.free) return 0;
      if (o.surf) { var a = o.surf[0], b = o.surf[1], c = o.surf[2], k = 1 - (x * x) / (a * a) - (y * y) / (b * b); return c * Math.sqrt(Math.max(0.02, k)) + r * 0.4; }
      return o.z + r * 0.42;
    };
    var cap = function (p) { var k = Math.round(p[0] * 2000) + ',' + Math.round(p[1] * 2000); if (caps[k]) return; caps[k] = 1; addSphere(B, p, r); };
    flatten(D.g[name][0]).forEach(function (sp) {
      var src = sp.pts;
      if (o.surf) { var dense = [src[0]]; for (var u = 1; u < src.length; u++) { var A = src[u - 1], Bq = src[u], L = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), m = Math.max(1, Math.ceil(L / 1.2)); for (var w = 1; w <= m; w++) dense.push([A[0] + (Bq[0] - A[0]) * w / m, A[1] + (Bq[1] - A[1]) * w / m]); } src = dense; }
      var pts = []; src.forEach(function (q) { var x = (q[0] - 12) * S, y = (12 - q[1]) * S, l = pts[pts.length - 1]; if (!l || Math.hypot(x - l[0], y - l[1]) > S * 0.04) pts.push([x, y, zAt(x, y)]); });
      var closed = sp.closed; if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < S * 0.05) pts.pop();
      var n = pts.length; if (n === 1) { cap(pts[0]); return; } if (n < 2) return;
      var turn = function (i) { var a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); return lu && lv ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) : 0; };
      var corners = []; for (var i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) if (turn(i) > 0.55) corners.push(i);
      var runs = [];
      if (closed && !corners.length) { addTube(B, pts.concat([pts[0], pts[1]]), r); return; } // a smooth loop (circle): overlap one step so the seam closes
      if (closed) { var c0 = corners[0], ring = pts.slice(c0).concat(pts.slice(0, c0 + 1)), cs = corners.map(function (c) { return c - c0; }).concat([n]); for (var k = 0; k < cs.length - 1; k++) runs.push(ring.slice(cs[k], cs[k + 1] + 1)); }
      else { var cs2 = [0].concat(corners, [n - 1]); for (var k2 = 0; k2 < cs2.length - 1; k2++) runs.push(pts.slice(cs2[k2], cs2[k2 + 1] + 1)); }
      runs.forEach(function (run) { if (run.length >= 2) addTube(B, run, r); cap(run[0]); cap(run[run.length - 1]); });
    });
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(B.nor, 3)); g.setIndex(B.idx); g.computeBoundingSphere(); g.userData.keep = true;
    geoCache[key] = g; geoOrder.push(key);
    if (geoOrder.length > 420) { var old = geoOrder.shift(), og = geoCache[old]; delete geoCache[old]; if (og) og.dispose(); } // GPU memory stays bounded while someone scrolls 3,000 tiles
    return g;
  }

  /* ------------------------------------------------------------------ soft contact shadow under the raised glyph */
  var aoCache = {}, aoPlaneGeo = {};
  function aoMat(name, weight) {
    var k = name + '|' + weight; if (aoCache[k]) return aoCache[k];
    var tex = H.canvasTex(128, 128, function (x, w) { x.clearRect(0, 0, w, w); var s = w / 28; x.setTransform(s, 0, 0, s, 2 * s, 2 * s); x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = 2 * weight + 1.4; x.strokeStyle = '#000'; try { x.filter = 'blur(2.4px)'; } catch (e) {} try { x.stroke(new Path2D(D.g[name][0])); } catch (e) {} });
    var m = new H.T.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }); m.name = 'glyphShadow'; return aoCache[k] = m;
  }

  /* ------------------------------------------------------------------ the eight bodies (geometry shared by every icon of a form) */
  function extZ(shape, depth, bev) { var g = new H.T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 18 }); g.translate(0, 0, -depth / 2); return g; }
  function bubbleShape() { var T = H.T, s = new T.Shape(), w = 0.62, h = 0.46, r = 0.15, x0 = -w / 2, y0 = -h / 2 + 0.04;
    s.moveTo(x0 + 0.3, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h); s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
    s.quadraticCurveTo(x0 + 0.12, y0 - 0.06, x0 + 0.04, y0 - 0.13); s.quadraticCurveTo(x0 + 0.2, y0 - 0.09, x0 + 0.3, y0); return s; }
  function hexShape(R, t) { var s = new H.T.Shape(), c = []; for (var i = 0; i < 6; i++) { var a = PI / 2 + i * PI / 3; c.push([Math.cos(a) * R, Math.sin(a) * R]); }
    var lerp = function (a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    for (var k = 0; k < 6; k++) { var p = c[k], pi = lerp(p, c[(k + 5) % 6], t), po = lerp(p, c[(k + 1) % 6], t); if (k === 0) s.moveTo(pi[0], pi[1]); else s.lineTo(pi[0], pi[1]); s.quadraticCurveTo(p[0], p[1], po[0], po[1]); } s.closePath(); return s; }
  function shieldShape(k) { k = k || 1; var s = new H.T.Shape(); s.moveTo(0, 0.31 * k); s.quadraticCurveTo(0.15 * k, 0.24 * k, 0.27 * k, 0.25 * k); s.lineTo(0.27 * k, 0.03 * k); s.quadraticCurveTo(0.26 * k, -0.2 * k, 0, -0.34 * k); s.quadraticCurveTo(-0.26 * k, -0.2 * k, -0.27 * k, 0.03 * k); s.lineTo(-0.27 * k, 0.25 * k); s.quadraticCurveTo(-0.15 * k, 0.24 * k, 0, 0.31 * k); return s; }
  function burstShape(r1, r2, n) { var s = new H.T.Shape(); for (var i = 0; i < n * 2; i++) { var a = PI / 2 + i * PI / n, r = i % 2 ? r2 : r1; if (!i) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }
  var BODY = {}, EXTRA = {};
  function body(form) {
    if (BODY[form]) return BODY[form]; var T = H.T, g;
    if (form === 'T') g = H.rbox(0.6, 0.6, 0.16, 0.17);
    else if (form === 'C') { g = new T.CylinderGeometry(0.3, 0.3, 0.09, 80); g.rotateX(PI / 2); }
    else if (form === 'B') g = extZ(bubbleShape(), 0.1, 0.03);
    else if (form === 'H') g = extZ(hexShape(0.335, 0.2), 0.08, 0.03);
    else if (form === 'S') g = extZ(shieldShape(), 0.08, 0.03);
    else if (form === 'X') g = extZ(burstShape(0.325, 0.272, 16), 0.07, 0.022);
    else if (form === 'P') { g = new T.SphereGeometry(0.33, 72, 44); g.scale(1, 0.93, 0.44); }
    else g = new T.CylinderGeometry(0.2, 0.22, 0.05, 72); // F: the pedestal
    g.userData.keep = true; return BODY[form] = g;
  }
  /** Accent details per form: a chrome rim on the coin, a ring inside the burst, a border on the shield, the pedestal rim. */
  function extras(form, m) {
    var T = H.T, out = [], k = function (geo) { geo.userData.keep = true; return geo; };
    if (form === 'C') { EXTRA.C1 = EXTRA.C1 || k(new T.TorusGeometry(0.3, 0.03, 18, 96)); EXTRA.C2 = EXTRA.C2 || k(new T.TorusGeometry(0.255, 0.006, 8, 96)); out.push(H.M(EXTRA.C1, m.accent, 'rim'), H.M(EXTRA.C2, m.accent, 'innerRing', [0, 0, 0.046])); }
    else if (form === 'X') { EXTRA.X1 = EXTRA.X1 || k(new T.TorusGeometry(0.212, 0.011, 12, 80)); out.push(H.M(EXTRA.X1, m.accent, 'sealRing', [0, 0, 0.058])); }
    else if (form === 'S') { if (!EXTRA.S1) { var pts = shieldShape(0.84).getPoints(40).map(function (p) { return [p.x, p.y + 0.005, 0]; }); EXTRA.S1 = k(H.tube(pts, 0.008, 200, true)); } out.push(H.M(EXTRA.S1, m.accent, 'border', [0, 0, 0.071])); }
    return out;
  }
  // Per form: glyph size and stroke weight, where the face is, and where the glyph sits on it.
  var FORMS = {
    T: { size: 0.4, weight: 1.2, z: 0.08 }, C: { size: 0.36, weight: 1.2, z: 0.045 }, B: { size: 0.32, weight: 1.2, z: 0.08, dy: 0.04 },
    H: { size: 0.36, weight: 1.2, z: 0.07 }, S: { size: 0.3, weight: 1.2, z: 0.07, dy: 0.02 }, X: { size: 0.29, weight: 1.2, z: 0.057 },
    P: { size: 0.37, weight: 1.2, z: 0.145, surf: [0.33, 0.307, 0.145] }, F: { size: 0.56, weight: 1.55, z: 0, free: true }
  };
  var FIT = [0.5, 0.38, 0.1];

  /** Builds one icon: body, accents, the tube glyph, its soft shadow and the props its emotion needs. */
  function buildIcon(e, m, fin) {
    var T = H.T, F = FORMS[e.form], light = H.lum(fin) > 0.6, kids = [], P = {};
    var ink = e.form === 'F' ? (light ? m.detail : m.body) : (light ? m.dark : m.white);
    if (e.emo === 'G') { ink = ink.clone(); ink.emissive = new T.Color(0xFFC45A); ink.emissiveIntensity = 0; ink.name = 'inkLit'; P.inkLit = ink; }
    if (e.form !== 'F') kids.push(H.M(body(e.form), m.body, 'body'));
    extras(e.form, m).forEach(function (x) { kids.push(x); });
    if (!F.free && !F.surf) { var ps = F.size * 28 / 24; aoPlaneGeo[ps] = aoPlaneGeo[ps] || (function () { var g = new T.PlaneGeometry(ps, ps); g.userData.keep = true; return g; })(); var sh = H.M(aoPlaneGeo[ps], aoMat(e.glyph, F.weight), 'glyphShadow', [0.005, (F.dy || 0) - 0.008, F.z + 0.0012]); sh.renderOrder = 1; kids.push(sh); }
    var glyph = H.M(glyphGeo(e.glyph, F), ink, 'glyph', [0, F.dy || 0, 0]); kids.push(glyph); P.glyph = glyph;
    var fz = F.free ? 0.06 : F.z + 0.035;
    if (e.emo === 'N') {
      P.glint = H.M(new T.PlaneGeometry(0.07, 0.56), H.glintMat(), 'glint', [0, 0, fz], [0, 0, 0.42]); P.glint.renderOrder = 4; P.glint.visible = false; kids.push(P.glint);
      var stm = new T.MeshBasicMaterial({ map: H.starTex(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }); stm.name = 'twinkle';
      P.star = H.M(new T.PlaneGeometry(0.16, 0.16), stm, 'twinkle', [0.2, 0.22, fz + 0.02]); P.star.renderOrder = 5; P.star.visible = false; kids.push(P.star);
    }
    if (e.emo === 'K') { var scm = new T.MeshBasicMaterial({ map: H.glintTex(), color: fin.glow, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }); scm.name = 'scanline'; P.scan = H.M(new T.PlaneGeometry(0.045, 0.56), scm, 'scanline', [0, 0, fz], [0, 0, PI / 2]); P.scan.renderOrder = 4; P.scan.visible = false; P.scanY = F.dy || 0; kids.push(P.scan); }
    var face = H.grp('face', kids, [0, -0.3, 0]), hinge = H.grp('hinge', [face], [0, 0.66, 0]), top = [hinge];
    if (e.form === 'F') { top.unshift(H.M(body('F'), m.dark, 'pedestal', [0, 0.025, 0])); EXTRA.F1 = EXTRA.F1 || (function () { var g = new T.TorusGeometry(0.205, 0.01, 10, 80); g.userData.keep = true; return g; })(); top.unshift(H.M(EXTRA.F1, m.accent, 'pedestalRim', [0, 0.05, 0], [PI / 2, 0, 0])); }
    P.root = H.grp('icon', top); P.hinge = hinge; P.face = face; P.free = !!F.free;
    return P;
  }

  /* ------------------------------------------------------------------ the 13 emotions (pure in p and t; rest pose at p = 0 and p = 1) */
  function sq(o, s) { var k = 1 / Math.sqrt(s); o.scale.set(o.scale.x * k, o.scale.y * s, o.scale.z * k); }
  var SP = [0.12, 0.6, 0.14], RF = [0, 0.36, 0.17], HALO = [0, 0.36, -0.06];
  var ACT = {
    // Flips: a quick wind-up, a full turn with overshoot, a floor ring and sparks as it lands.
    F: function (p, P, K) { var f = P.face; f.rotation.y += -bump(p, 0, 0.12) * 0.3 + PI * 2 * E.back(seg(p, 0.12, 0.5), 1.25); f.position.y += bump(p, 0.12, 0.5) * 0.06; K.ringAt(seg(p, 0.46, 0.86), 0.52); K.sparkAt(p, 0.48, SP); },
    // Hops: crouch, jump with a stretch, land with a squash and a ring, a small second hop, a settle wobble.
    H: function (p, P, K) { var f = P.face, up = H.arc(seg(p, 0.14, 0.44)), up2 = H.arc(seg(p, 0.56, 0.72)), y = up * 0.18 + up2 * 0.045; f.position.y += y; sq(f, 1 - bump(p, 0, 0.14) * 0.12 + bump(p, 0.14, 0.3) * 0.08 - bump(p, 0.43, 0.56) * 0.15); f.rotation.z += wob(p, 0.44, 0.92, 3) * 0.08; K.shadowAt(y); K.ringAt(seg(p, 0.43, 0.82), 0.56); K.sparkAt(p, 0.44, [0, 0.08, 0.06]); },
    // Launches: trembles while it crouches, lifts off on a glow, hovers, comes back down and lands.
    L: function (p, P, K, t) { var f = P.face, crouch = bump(p, 0, 0.15), lift = E.in(seg(p, 0.15, 0.36)), hold = seg(p, 0.36, 0.62), down = E.io(seg(p, 0.62, 0.9)), y = (lift * 0.2 + Math.sin(hold * PI) * 0.03) * (1 - down); f.position.y += y; f.position.x += Math.sin(t * 70) * 0.004 * crouch; f.rotation.z += -0.1 * bump(p, 0.15, 0.7); sq(f, 1 - crouch * 0.12 + bump(p, 0.15, 0.38) * 0.1 - bump(p, 0.88, 1) * 0.1); K.shadowAt(y); K.ringAt(seg(p, 0.15, 0.52), 0.58); K.sparkAt(p, 0.16, [0, 0.06, 0.06]); K.haloAt(bump(p, 0.12, 0.75) * 0.6, [0, 0.12 + y, 0]); },
    // Rings: swings from the top like a bell, two sound rings go out.
    R: function (p, P, K) { P.hinge.rotation.z += wob(p, 0.1, 0.92, 7) * 0.4 - bump(p, 0, 0.1) * 0.08; P.face.position.y += bump(p, 0.06, 0.3) * 0.02; var r1 = seg(p, 0.12, 0.48), r2 = seg(p, 0.48, 0.84); K.ringAt(r1 < 1 ? r1 : r2, 0.56, true, RF); K.sparkAt(p, 0.14, [0, 0.66, 0.1]); },
    // Beats: two heartbeats with a warm halo.
    B: function (p, P, K) { var f = P.face, b1 = bump(p, 0.16, 0.3), b2 = bump(p, 0.34, 0.5); f.scale.multiplyScalar(1 - bump(p, 0.04, 0.16) * 0.06 + b1 * 0.16 + b2 * 0.11); f.position.y += (b1 + b2) * 0.012; K.haloAt(b1 * 0.8 + b2 * 0.6 + bump(p, 0.5, 0.95) * 0.2, HALO); K.ringAt(seg(p, 0.18, 0.62), 0.56, true, RF); K.sparkAt(p, 0.5, SP); },
    // Lights up: the glyph switches on with two flicker dips, glows, then dims back to rest.
    G: function (p, P, K, t) { var on = seg(p, 0.1, 0.18) * (1 - 0.75 * bump(p, 0.2, 0.24)) * (1 - 0.55 * bump(p, 0.26, 0.3)), k = Math.max(0, on * (1 - seg(p, 0.84, 0.98))); if (P.inkLit) P.inkLit.emissiveIntensity = k * 1.7; P.face.position.y += bump(p, 0.1, 0.42) * 0.025; K.haloAt(k * 0.85 * (0.92 + 0.08 * Math.sin(t * 9)), HALO); K.ringAt(seg(p, 0.3, 0.72), 0.52, true, RF); K.sparkAt(p, 0.32, SP); },
    // Unlocks: rattles, pops up and swings open on a gold halo, closes again.
    U: function (p, P, K) { var f = P.face, pop = E.back(seg(p, 0.22, 0.42), 1.8), back = E.io(seg(p, 0.74, 1)); f.rotation.z += wob(p, 0, 0.22, 6) * 0.07; f.position.y += 0.07 * pop * (1 - back); f.rotation.y += -0.55 * pop * (1 - back); K.haloAt(bump(p, 0.3, 0.92) * 0.7, HALO); K.sparkAt(p, 0.34, SP); K.ringAt(seg(p, 0.32, 0.72), 0.56, true, RF); },
    // Stamps: lifts and tilts back, slams down, squashes, ring and sparks on the floor, settles.
    S: function (p, P, K) { var f = P.face, lift = E.out(seg(p, 0, 0.22)), slam = E.in(seg(p, 0.22, 0.36)), hgt = 0.18 * lift * (1 - slam); f.position.y += hgt; f.rotation.x += -0.45 * lift * (1 - slam); sq(f, 1 - bump(p, 0.35, 0.48) * 0.18); f.rotation.z += wob(p, 0.46, 0.82, 3) * 0.05; K.shadowAt(hgt); K.ringAt(seg(p, 0.36, 0.8), 0.64); K.sparkAt(p, 0.36, [0, 0.08, 0.08]); },
    // Shines: rises and turns to the light, a glint runs across, a star twinkles.
    N: function (p, P, K, t) { var f = P.face, up = E.back(seg(p, 0.08, 0.36), 1.6) * (1 - E.io(seg(p, 0.78, 1))); f.position.y += up * 0.06; f.rotation.y += 0.4 * up;
      if (P.glint) { var g = seg(p, 0.38, 0.68); P.glint.position.x = -0.22 + 0.44 * g; P.glint.material.opacity = bump(p, 0.38, 0.68) * 0.85; P.glint.visible = g > 0 && g < 1; }
      if (P.star) { var s = bump(p, 0.6, 0.92); P.star.material.opacity = s; P.star.visible = s > 0.01; P.star.scale.setScalar(0.4 + s * 0.8); P.star.rotation.z = t * 1.6; }
      K.haloAt(bump(p, 0.3, 0.95) * 0.7, HALO); K.sparkAt(p, 0.36, SP); },
    // Pings: shrinks, pops out with overshoot, the glyph lifts off its face, two signal rings.
    P: function (p, P, K) { var f = P.face, s = p < 0.1 ? 1 - E.out(seg(p, 0, 0.1)) * 0.14 : 0.86 + 0.14 * E.back(seg(p, 0.1, 0.4), 2.4); f.scale.multiplyScalar(s); if (P.glyph) P.glyph.position.z += bump(p, 0.16, 0.44) * 0.03; var r1 = seg(p, 0.14, 0.5), r2 = seg(p, 0.5, 0.86); K.ringAt(r1 < 1 ? r1 : r2, 0.6, true, RF); K.sparkAt(p, 0.3, SP); },
    // Rises: sinks, climbs with overshoot and a halo, comes back down slowly.
    Y: function (p, P, K) { var f = P.face, up = E.back(seg(p, 0.14, 0.42), 1.5) * (1 - E.io(seg(p, 0.7, 1))); f.position.y += up * 0.12 - bump(p, 0, 0.14) * 0.03; sq(f, 1 - bump(p, 0, 0.14) * 0.1 + bump(p, 0.14, 0.32) * 0.1); K.shadowAt(up * 0.12); K.ringAt(seg(p, 0.16, 0.5), 0.56); K.haloAt(bump(p, 0.3, 0.85) * 0.5, [0, 0.4, -0.06]); K.sparkAt(p, 0.42, SP); },
    // Spins: the glyph winds up and turns a full circle on its face, settles with a wobble.
    O: function (p, P, K) { var g = P.glyph; if (g) g.rotation.z += bump(p, 0, 0.14) * 0.35 - E.io(seg(p, 0.14, 0.72)) * PI * 2 + wob(p, 0.72, 0.96, 3) * 0.12; P.face.rotation.y += bump(p, 0.1, 0.8) * 0.25; K.ringAt(seg(p, 0.7, 0.96), 0.52); K.sparkAt(p, 0.72, SP); K.haloAt(bump(p, 0.2, 0.75) * 0.4, HALO); },
    // Scans: looks left and right while a scan line sweeps the face, then locks on with a ring.
    K: function (p, P, K) { var f = P.face; f.rotation.y += Math.sin(seg(p, 0.08, 0.6) * PI * 2) * 0.45 * bump(p, 0.08, 0.6);
      if (P.scan) { var k = seg(p, 0.16, 0.58); P.scan.position.y = P.scanY + 0.22 - 0.44 * k; P.scan.material.opacity = bump(p, 0.16, 0.58) * 0.9; P.scan.visible = k > 0 && k < 1; }
      f.scale.multiplyScalar(1 + bump(p, 0.6, 0.74) * 0.08); K.ringAt(seg(p, 0.6, 0.92), 0.56, true, RF); K.sparkAt(p, 0.62, SP); }
  };

  /** Sheroo3D asks for a spec by id ("ik.<team>.<glyph>.<form>"; arg is everything after "ik."). */
  function spec(id, arg) {
    if (!D) return null; var e = ENTRY[arg]; if (!e) return null;
    return { id: id, fit: FIT, build: function (m, K, fin) { return buildIcon(e, m, fin); },
      act: function (p, P, K, t) { if (P.free) { P.face.position.y += Math.sin((t || 0) * 2.1) * 0.012; P.face.rotation.y += Math.sin((t || 0) * 0.9) * 0.08; } (ACT[e.emo] || ACT.F)(p, P, K, t || 0); } };
  }

  function loadData() {
    if (window.SHEROO_ICON_DATA) return Promise.resolve(window.SHEROO_ICON_DATA);
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = BASE + 'sheroo-3d-icon-data.js'; s.onload = function () { res(window.SHEROO_ICON_DATA); }; s.onerror = function () { rej(new Error('Could not load the Icon kit data')); }; document.head.appendChild(s); });
  }
  S3.iconKit = { forms: FORM_NAME, emotions: EMO_NAME, teams: TEAM_ORDER, human: human, count: 0 };
  S3.iconsReady = loadData().then(function (data) {
    D = data; index(); S3.iconKit.count = LIST.length;
    S3.extend('ik', { spec: spec, entries: function () { return LIST; } });
  }).catch(function (e) { console.warn('[Sheroo3D] Icon kit:', e.message); });
})();
