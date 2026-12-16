/* Sheroo 3D · Forge — the workshop behind 2,800 Sheroo models (so every team has 500).
 *
 * The first 200 Sheroo models are hand-built one by one (code/sheroo-3d.js + packs 1–8). The forge keeps their rules
 * (3d-icons-guidelines/): named meshes and materials, the glossy finish materials, a hero rest pose at p = 0, one
 * micro-story with the impact at 30–50 %, at least one reaction (ring, halo, sparks, confetti, puff, shadow), and a pure
 * act(p) that ends at or near the rest pose. What changes is how a model is described:
 *
 *   archetype.form   a real object, modelled once in code/sheroo-3d-forge-arch-*.js (a clipboard, a piggy bank, a podium)
 *   options          what the object says: face content, symbol, prop, accessory, count, trend, signal colour
 *   act              the performance, from the act library below, driven by "roles" the form assigns
 *                    (P.items pop or grow, P.lid opens, P.tool stamps, P.needle sweeps, P.traveler travels …)
 *
 * Rows live in code/sheroo-3d-forge-<team>.js, grouped by archetype.form:  "Name/opt.opt/Verb!act|Name/…".
 * Files load in any order: archetype files mark FG.groups, row files queue in FG.rowsQ, and the rows register with
 * Sheroo3D (as ordinary families, so finishes, performances, search, the viewer and video export all work) once the
 * engine, every archetype group and Sheroo3D are present.
 */
(function () {
  'use strict';
  var W = window;
  var FG = W.SHEROO_FORGE = W.SHEROO_FORGE || {};
  FG.arch = FG.arch || {}; FG.groups = FG.groups || {}; FG.rowsQ = FG.rowsQ || []; FG.formOf = FG.formOf || {};
  FG.NEED = ['a', 'b', 'c', 'd'];
  var PI = Math.PI, TAU = PI * 2;
  var FONT = '"Geist","Inter Tight",system-ui,-apple-system,"Segoe UI",sans-serif';

  /* ---------------------------------------------------------------- timing (pure; the same curves as the core) */
  function seg(p, a, b) { return p <= a ? 0 : p >= b ? 1 : (p - a) / (b - a); }
  function bump(p, a, b) { var k = seg(p, a, b); return Math.sin(k * PI); }
  function wob(p, a, b, n) { var k = seg(p, a, b); return k <= 0 || k >= 1 ? 0 : Math.sin(k * PI * (n || 3)) * (1 - k); }
  var E = {
    in: function (k) { return k * k * k; }, out: function (k) { return 1 - Math.pow(1 - k, 3); },
    io: function (k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
    back: function (k, s) { s = s || 1.6; var c = s + 1; return 1 + c * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); },
    bounce: function (k) { var n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375; return n * (k -= 2.625 / d) * k + 0.984375; }
  };
  function rng(seed) { var x = seed | 0 || 1; return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function slug(s) { return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  FG.util = { seg: seg, bump: bump, wob: wob, E: E, rng: rng, hash: hash, PI: PI, TAU: TAU };

  /* ---------------------------------------------------------------- palette for painted faces (per finish) */
  function hex(n) { return '#' + ('000000' + (n >>> 0).toString(16)).slice(-6); }
  function lumN(c) { return 0.2126 * ((c >> 16) & 255) / 255 + 0.7152 * ((c >> 8) & 255) / 255 + 0.0722 * (c & 255) / 255; }
  var SIGHEX = { green: '#1FAA6E', red: '#E23C46', amber: '#E9A028', blue: '#3F7EF6', gold: '#E3B25A' };
  function palette(fin, o) {
    var body = fin.body === 'gold' ? 0xE3B25A : fin.body, light = lumN(body) > 0.72;
    // On light finishes (ivory, sunshine) the accent ink switches to the finish's dark detail so faces stay readable.
    var acc = light ? hex(typeof fin.detail === 'number' ? fin.detail : 0x1E2230) : hex(body);
    return { acc: acc, body: hex(body), ink: '#1E2230', paper: '#FFFFFF', soft: '#EFE9E1', line: '#DDD6CC', mute: '#B9B1A7',
      green: SIGHEX.green, red: SIGHEX.red, amber: SIGHEX.amber, blue: SIGHEX.blue, gold: SIGHEX.gold, sig: (o && SIGHEX[o.sig]) || acc };
  }

  /* ---------------------------------------------------------------- canvas painting helpers */
  function rr(x, X, Y, w, h, r, col) { x.fillStyle = col; x.beginPath(); r = Math.max(0, Math.min(r, w / 2, h / 2)); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); x.fill(); }
  function ci(x, X, Y, r, col) { x.fillStyle = col; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); }
  function ln(x, pts, col, lw, dash) { x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round'; x.setLineDash(dash || []); x.beginPath(); x.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.stroke(); x.setLineDash([]); }
  function tx(x, s, X, Y, size, col, wt) { x.fillStyle = col; x.font = (wt || 800) + ' ' + Math.round(size) + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, X, Y); }
  function tk(x, X, Y, s, col, lw) { ln(x, [X - s, Y, X - s * 0.3, Y + s * 0.7, X + s, Y - s * 0.75], col, lw); }
  function xx(x, X, Y, s, col, lw) { ln(x, [X - s, Y - s, X + s, Y + s], col, lw); ln(x, [X + s, Y - s, X - s, Y + s], col, lw); }
  function starP(x, X, Y, R, col) { x.fillStyle = col; x.beginPath(); for (var i = 0; i < 10; i++) { var a = -PI / 2 + i * PI / 5, r = i % 2 ? R * 0.46 : R; x.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); } x.closePath(); x.fill(); }
  function heartP(x, X, Y, s, col) { x.fillStyle = col; x.beginPath(); x.moveTo(X, Y + s * 0.9); x.bezierCurveTo(X - s * 1.25, Y + s * 0.1, X - s * 0.95, Y - s, X, Y - s * 0.4); x.bezierCurveTo(X + s * 0.95, Y - s, X + s * 1.25, Y + s * 0.1, X, Y + s * 0.9); x.fill(); }
  function lines(x, X, Y, w, n, gap, col, th) { for (var i = 0; i < n; i++) rr(x, X, Y + i * gap, w * (i % 3 === 2 ? 0.6 : i % 2 ? 0.84 : 0.95), th, th / 2, col); }
  function bg(x, w, h, col) { x.fillStyle = col; x.fillRect(0, 0, w, h); }

  /* ---------------------------------------------------------------- faces: what papers, screens and cards show.
   * Generic marks only (numbers, ticks, PAID): no product- or question-specific text, so one model serves any video. */
  var FACE = {
    lines: function (x, w, h, c) { var u = w / 100; rr(x, 8 * u, 8 * u, 48 * u, 9 * u, 4 * u, c.acc); lines(x, 8 * u, 24 * u, 84 * u, Math.floor((h / u - 30) / 11), 11 * u, c.line, 5 * u); },
    list: function (x, w, h, c) { var u = w / 100, n = Math.floor((h / u - 10) / 15); for (var i = 0; i < n; i++) { ci(x, 13 * u, 14 * u + i * 15 * u, 3.4 * u, i === 0 ? c.acc : c.mute); rr(x, 21 * u, 11.5 * u + i * 15 * u, (i % 2 ? 50 : 66) * u, 5 * u, 2.5 * u, c.line); } },
    check: function (x, w, h, c) { var u = w / 100, n = Math.min(6, Math.floor((h / u - 8) / 15)); for (var i = 0; i < n; i++) { var y = 9 * u + i * 15 * u, on = i < Math.ceil(n * 0.6); rr(x, 8 * u, y, 10 * u, 10 * u, 2.5 * u, on ? c.green : c.soft); if (on) tk(x, 13 * u, y + 5 * u, 2.6 * u, '#fff', 2 * u); rr(x, 24 * u, y + 2.5 * u, (i % 2 ? 46 : 62) * u, 5 * u, 2.5 * u, on ? c.mute : c.line); } },
    table: function (x, w, h, c) { var u = w / 100; rr(x, 6 * u, 6 * u, 88 * u, 11 * u, 3 * u, c.acc); var rows = Math.floor((h / u - 22) / 10); for (var i = 0; i < rows; i++) { rr(x, 6 * u, 21 * u + i * 10 * u, 88 * u, 7 * u, 2 * u, i % 2 ? c.soft : '#F7F3EE'); rr(x, 9 * u, 23 * u + i * 10 * u, 22 * u, 3 * u, 1.5 * u, c.mute); rr(x, 40 * u, 23 * u + i * 10 * u, 18 * u, 3 * u, 1.5 * u, c.line); rr(x, 70 * u, 23 * u + i * 10 * u, 16 * u, 3 * u, 1.5 * u, i === 1 ? c.green : c.line); } },
    sheet: function (x, w, h, c) { var u = w / 100, cols = 4, rows = Math.floor((h / u - 10) / 9); for (var r = 0; r < rows; r++) for (var k = 0; k < cols; k++) rr(x, 6 * u + k * 22 * u, 6 * u + r * 9 * u, 21 * u, 8 * u, 1 * u, r === 0 ? c.green : k === 0 ? c.soft : (r * 7 + k * 3) % 11 === 0 ? c.sig : '#F7F3EE'); },
    bars: function (x, w, h, c) { var u = w / 100, v = h / 100, hs = [0.3, 0.45, 0.4, 0.62, 0.55, 0.85]; ln(x, [8 * u, 88 * v, 92 * u, 88 * v], c.line, 1.5 * u); hs.forEach(function (k, i) { var bh = k * 72 * v; rr(x, 12 * u + i * 13.5 * u, 88 * v - bh, 9.5 * u, bh, 2 * u, i === 5 ? c.sig : i % 2 ? c.mute : c.line); }); },
    line: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 4; i++) ln(x, [8 * u, (20 + i * 20) * v, 92 * u, (20 + i * 20) * v], c.soft, 1 * u); var p = [8, 78, 24, 66, 38, 70, 52, 48, 66, 54, 80, 30, 92, 18]; ln(x, p.map(function (q, i) { return i % 2 ? q * v : q * u; }), c.sig, 3.2 * u); ci(x, 92 * u, 18 * v, 3.4 * u, c.sig); },
    area: function (x, w, h, c) { var u = w / 100, v = h / 100; x.globalAlpha = 0.28; x.fillStyle = c.sig; x.beginPath(); x.moveTo(8 * u, 88 * v); [[8, 70], [26, 60], [44, 64], [62, 40], [80, 34], [92, 20], [92, 88]].forEach(function (q) { x.lineTo(q[0] * u, q[1] * v); }); x.fill(); x.globalAlpha = 1; ln(x, [8 * u, 70 * v, 26 * u, 60 * v, 44 * u, 64 * v, 62 * u, 40 * v, 80 * u, 34 * v, 92 * u, 20 * v], c.sig, 3 * u); },
    pie: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.38, a = -PI / 2; [[0.42, c.sig], [0.24, c.gold], [0.2, c.blue], [0.14, c.line]].forEach(function (s) { x.fillStyle = s[1]; x.beginPath(); x.moveTo(X, Y); x.arc(X, Y, R, a, a + s[0] * TAU); x.fill(); a += s[0] * TAU; }); },
    donut: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.36; x.lineWidth = R * 0.42; x.strokeStyle = c.soft; x.beginPath(); x.arc(X, Y, R, 0, TAU); x.stroke(); x.strokeStyle = c.sig; x.lineCap = 'round'; x.beginPath(); x.arc(X, Y, R, -PI / 2, -PI / 2 + 0.72 * TAU); x.stroke(); tx(x, '72%', X, Y, R * 0.52, c.ink); },
    kpi: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 10 * u, 12 * v, 30 * u, 6 * v, 3 * v, c.line); tx(x, '+24%', 46 * u, 44 * v, Math.min(w * 0.26, h * 0.3), c.green); ln(x, [76 * u, 40 * v, 84 * u, 30 * v, 92 * u, 40 * v], c.green, 3 * u); ln(x, [10 * u, 84 * v, 30 * u, 74 * v, 50 * u, 78 * v, 70 * u, 64 * v, 90 * u, 60 * v], c.sig, 2.6 * u); },
    funnel: function (x, w, h, c) { var u = w / 100, v = h / 100; [[10, 90], [20, 80], [30, 70], [40, 60]].forEach(function (s, i) { x.globalAlpha = 1 - i * 0.18; rr(x, s[0] * u, (12 + i * 20) * v, (s[1] - s[0]) * u, 16 * v, 3 * u, i === 3 ? c.green : c.sig); }); x.globalAlpha = 1; },
    gauge: function (x, w, h, c) { var X = w / 2, Y = h * 0.66, R = Math.min(w, h * 1.6) * 0.38; x.lineCap = 'round'; x.lineWidth = R * 0.2; [[c.red, PI, PI * 1.33], [c.amber, PI * 1.36, PI * 1.64], [c.green, PI * 1.67, TAU]].forEach(function (s) { x.strokeStyle = s[0]; x.beginPath(); x.arc(X, Y, R, s[1], s[2]); x.stroke(); }); ln(x, [X, Y, X + Math.cos(PI * 1.78) * R * 0.8, Y + Math.sin(PI * 1.78) * R * 0.8], c.ink, R * 0.07); ci(x, X, Y, R * 0.1, c.ink); },
    map: function (x, w, h, c) { var u = w / 100, v = h / 100; bg(x, w, h, '#E6EEF2'); rr(x, 6 * u, 10 * v, 40 * u, 34 * v, 8 * u, '#D8E7D2'); rr(x, 54 * u, 50 * v, 38 * u, 40 * v, 10 * u, '#D8E7D2'); ln(x, [0, 70 * v, 40 * u, 60 * v, 60 * u, 30 * v, w, 22 * v], '#FFFFFF', 4 * u); ln(x, [30 * u, 0, 44 * u, 100 * v], '#FFFFFF', 3 * u); ci(x, 58 * u, 38 * v, 8 * u, c.sig); ci(x, 58 * u, 38 * v, 3 * u, '#fff'); },
    cal: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 6 * v, 88 * u, 16 * v, 3 * u, c.sig); for (var r = 0; r < 4; r++) for (var k = 0; k < 6; k++) { var X = 10 * u + k * 14 * u, Y = 30 * v + r * 16 * v; if (r === 2 && k === 3) { ci(x, X + 5 * u, Y + 5 * v, 6 * u, c.sig); } else rr(x, X, Y, 10 * u, 10 * v, 2 * u, c.soft); } },
    clock: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.4; ci(x, X, Y, R, '#fff'); x.lineWidth = R * 0.08; x.strokeStyle = c.ink; x.beginPath(); x.arc(X, Y, R, 0, TAU); x.stroke(); for (var i = 0; i < 12; i++) { var a = i / 12 * TAU; ln(x, [X + Math.cos(a) * R * 0.8, Y + Math.sin(a) * R * 0.8, X + Math.cos(a) * R * 0.9, Y + Math.sin(a) * R * 0.9], c.mute, R * 0.05); } ln(x, [X, Y, X, Y - R * 0.6], c.ink, R * 0.08); ln(x, [X, Y, X + R * 0.45, Y + R * 0.1], c.sig, R * 0.08); },
    chat: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 8 * v, 56 * u, 20 * v, 6 * u, c.soft); rr(x, 38 * u, 36 * v, 56 * u, 22 * v, 6 * u, c.sig); rr(x, 6 * u, 66 * v, 44 * u, 20 * v, 6 * u, c.soft); [12, 70].forEach(function (y) { rr(x, 12 * u, (y + 6) * v, 36 * u, 4 * v, 2 * v, c.mute); }); rr(x, 44 * u, 44 * v, 40 * u, 5 * v, 2 * v, 'rgba(255,255,255,.85)'); },
    mail: function (x, w, h, c) { var u = w / 100, n = Math.floor((h / u - 6) / 15); for (var i = 0; i < n; i++) { var y = 6 * u + i * 15 * u; if (i < 2) ci(x, 9 * u, y + 6 * u, 2.4 * u, c.sig); ci(x, 19 * u, y + 6 * u, 5 * u, i % 3 === 0 ? c.gold : i % 3 === 1 ? c.blue : c.mute); rr(x, 28 * u, y + 2 * u, 34 * u, 4 * u, 2 * u, i < 2 ? c.ink : c.mute); rr(x, 28 * u, y + 8 * u, 56 * u, 3.4 * u, 1.7 * u, c.line); } },
    profile: function (x, w, h, c) { var u = w / 100, v = h / 100; ci(x, 50 * u, 26 * v, 15 * u, c.sig); ci(x, 50 * u, 22 * v, 6 * u, 'rgba(255,255,255,.9)'); rr(x, 40 * u, 28 * v, 20 * u, 8 * u, 4 * u, 'rgba(255,255,255,.9)'); rr(x, 30 * u, 48 * v, 40 * u, 6 * v, 3 * v, c.ink); lines(x, 20 * u, 60 * v, 60 * u, 2, 9 * v, c.line, 4 * v); rr(x, 32 * u, 80 * v, 36 * u, 10 * v, 5 * v, c.sig); },
    team: function (x, w, h, c) { var u = w / 100, v = h / 100, cs = [c.sig, c.gold, c.blue, c.green, c.mute, c.amber]; for (var i = 0; i < 6; i++) { var X = (22 + (i % 3) * 28) * u, Y = (30 + Math.floor(i / 3) * 40) * v; ci(x, X, Y, 11 * u, cs[i]); ci(x, X, Y - 3 * u, 4 * u, 'rgba(255,255,255,.9)'); rr(x, X - 6 * u, Y + 2 * u, 12 * u, 6 * u, 3 * u, 'rgba(255,255,255,.9)'); } },
    org: function (x, w, h, c) { var u = w / 100, v = h / 100; ln(x, [50 * u, 26 * v, 50 * u, 42 * v, 18 * u, 42 * v, 18 * u, 56 * v], c.mute, 1.6 * u); ln(x, [50 * u, 42 * v, 82 * u, 42 * v, 82 * u, 56 * v], c.mute, 1.6 * u); ln(x, [50 * u, 42 * v, 50 * u, 56 * v], c.mute, 1.6 * u); rr(x, 34 * u, 8 * v, 32 * u, 18 * v, 3 * u, c.sig); [6, 38, 70].forEach(function (X) { rr(x, X * u, 56 * v, 24 * u, 16 * v, 3 * u, c.soft); }); },
    code: function (x, w, h, c) { var u = w / 100; bg(x, w, h, '#1E2230'); var cs = [c.sig, c.gold, c.blue, '#7FD6A8', '#8A90A6'], r = rng(7), n = Math.floor((h / u - 6) / 9); for (var i = 0; i < n; i++) { var ind = [0, 6, 6, 12, 12, 6, 0][i % 7] * u, X = 8 * u + ind; for (var k = 0; k < 3; k++) { var ww = (8 + r() * 22) * u; if (X + ww > 92 * u) break; rr(x, X, 6 * u + i * 9 * u, ww, 4 * u, 2 * u, cs[(i + k * 2) % 5]); X += ww + 3 * u; } } },
    term: function (x, w, h, c) { var u = w / 100; bg(x, w, h, '#16181F'); var n = Math.floor((h / u - 10) / 10); for (var i = 0; i < n; i++) { tx(x, '>', 9 * u, 10 * u + i * 10 * u, 6 * u, '#7FD6A8'); rr(x, 15 * u, 8 * u + i * 10 * u, (20 + ((i * 37) % 50)) * u, 4 * u, 2 * u, i === n - 1 ? c.sig : '#8A90A6'); } rr(x, 15 * u, 8 * u + n * 10 * u, 4 * u, 6 * u, 1, '#F6EFE6'); },
    form: function (x, w, h, c) { var u = w / 100, v = h / 100; [10, 34, 58].forEach(function (y) { rr(x, 10 * u, y * v, 26 * u, 4 * v, 2 * v, c.mute); x.strokeStyle = c.line; x.lineWidth = 1.4 * u; x.strokeRect(10 * u, (y + 7) * v, 80 * u, 12 * v); }); rr(x, 10 * u, 84 * v, 80 * u, 11 * v, 5 * v, c.sig); },
    login: function (x, w, h, c) { var u = w / 100, v = h / 100; ci(x, 50 * u, 20 * v, 10 * u, c.sig); [38, 54].forEach(function (y) { rr(x, 14 * u, y * v, 72 * u, 11 * v, 3 * u, c.soft); rr(x, 18 * u, (y + 4) * v, 26 * u, 3 * v, 1.5 * v, c.mute); }); rr(x, 14 * u, 74 * v, 72 * u, 12 * v, 6 * v, c.sig); },
    cart: function (x, w, h, c) { var u = w / 100, v = h / 100; [8, 52].forEach(function (X, i) { rr(x, X * u, 8 * v, 40 * u, 44 * v, 4 * u, c.soft); ci(x, (X + 20) * u, 26 * v, 10 * u, i ? c.gold : c.sig); rr(x, (X + 6) * u, 42 * v, 22 * u, 4 * v, 2 * v, c.mute); }); rr(x, 8 * u, 60 * v, 84 * u, 4 * v, 2 * v, c.line); rr(x, 8 * u, 76 * v, 84 * u, 14 * v, 7 * v, c.sig); },
    pay: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 14 * u, 8 * v, 72 * u, 40 * v, 5 * u, c.sig); rr(x, 22 * u, 18 * v, 12 * u, 10 * v, 2 * u, c.gold); rr(x, 22 * u, 36 * v, 40 * u, 4 * v, 2 * v, 'rgba(255,255,255,.8)'); tx(x, '$49', 50 * u, 62 * v, 14 * v, c.ink); rr(x, 14 * u, 76 * v, 72 * u, 14 * v, 7 * v, c.green); },
    video: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 4 * u, 4 * v, 92 * u, 76 * v, 4 * u, '#1E2230'); ci(x, 50 * u, 42 * v, 12 * u, c.sig); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(46 * u, 35 * v); x.lineTo(56 * u, 42 * v); x.lineTo(46 * u, 49 * v); x.fill(); rr(x, 6 * u, 88 * v, 88 * u, 3 * v, 1.5 * v, c.line); rr(x, 6 * u, 88 * v, 52 * u, 3 * v, 1.5 * v, c.sig); ci(x, 58 * u, 89.5 * v, 2.6 * u, c.sig); },
    slides: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 8 * u, 10 * v, 52 * u, 9 * v, 3 * u, c.ink); lines(x, 8 * u, 28 * v, 38 * u, 3, 12 * v, c.line, 5 * v); [0.4, 0.62, 0.86].forEach(function (k, i) { rr(x, (58 + i * 12) * u, (86 - k * 50) * v, 8 * u, k * 50 * v, 2 * u, i === 2 ? c.sig : c.mute); }); },
    photo: function (x, w, h, c) { var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9FD3F2'); g.addColorStop(1, '#E8F4FB'); x.fillStyle = g; x.fillRect(0, 0, w, h); ci(x, w * 0.74, h * 0.28, Math.min(w, h) * 0.11, c.gold); x.fillStyle = c.sig; x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.34, h * 0.42); x.lineTo(w * 0.62, h); x.fill(); x.fillStyle = '#1E2230'; x.beginPath(); x.moveTo(w * 0.38, h); x.lineTo(w * 0.7, h * 0.52); x.lineTo(w, h * 0.86); x.lineTo(w, h); x.fill(); },
    stars: function (x, w, h, c) { var u = w / 100; for (var i = 0; i < 5; i++) starP(x, (14 + i * 18) * u, h / 2, 8.5 * u, i < 4 ? c.gold : c.line); },
    nps: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i <= 10; i++) { var col = i <= 6 ? c.red : i <= 8 ? c.amber : c.green, hi = i === 9; rr(x, (4 + i * 8.4) * u, (hi ? 26 : 36) * v, 7.2 * u, (hi ? 48 : 28) * v, 1.6 * u, col); if (hi) tx(x, '9', (7.6 + i * 8.4) * u, 50 * v, 7 * u, '#fff'); } },
    poll: function (x, w, h, c) { var u = w / 100, v = h / 100; [0.82, 0.46, 0.28].forEach(function (k, i) { var y = (10 + i * 30) * v; rr(x, 8 * u, y, 30 * u, 5 * v, 2.5 * v, c.mute); rr(x, 8 * u, y + 9 * v, 84 * u, 11 * v, 5.5 * v, c.soft); rr(x, 8 * u, y + 9 * v, 84 * u * k, 11 * v, 5.5 * v, i === 0 ? c.sig : c.mute); }); },
    quiz: function (x, w, h, c) { var u = w / 100, v = h / 100; ['A', 'B', 'C', 'D'].forEach(function (L, i) { var y = (6 + i * 23) * v, ok = i === 2; rr(x, 6 * u, y, 88 * u, 18 * v, 4 * u, ok ? c.green : c.soft); ci(x, 16 * u, y + 9 * v, 6 * u, ok ? '#fff' : c.paper); tx(x, L, 16 * u, y + 9.5 * v, 7 * u, ok ? c.green : c.ink); rr(x, 28 * u, y + 7 * v, (i % 2 ? 40 : 52) * u, 4 * v, 2 * v, ok ? 'rgba(255,255,255,.85)' : c.mute); }); },
    cert: function (x, w, h, c) { var u = w / 100, v = h / 100; x.strokeStyle = c.sig; x.lineWidth = 2.2 * u; x.strokeRect(5 * u, 6 * v, 90 * u, 88 * v); x.lineWidth = 0.8 * u; x.strokeRect(9 * u, 12 * v, 82 * u, 76 * v); rr(x, 28 * u, 22 * v, 44 * u, 8 * v, 4 * v, c.ink); lines(x, 22 * u, 40 * v, 56 * u, 2, 10 * v, c.line, 4 * v); ci(x, 72 * u, 74 * v, 9 * u, c.gold); ci(x, 72 * u, 74 * v, 5.5 * u, '#F6D88E'); ln(x, [20 * u, 78 * v, 46 * u, 78 * v], c.mute, 1.2 * u); },
    sig: function (x, w, h, c) { var u = w / 100, v = h / 100; lines(x, 8 * u, 8 * v, 84 * u, 4, 10 * v, c.line, 4 * v); ln(x, [10 * u, 84 * v, 90 * u, 84 * v], c.mute, 1.2 * u); x.strokeStyle = c.sig; x.lineWidth = 2.6 * u; x.lineCap = 'round'; x.beginPath(); x.moveTo(14 * u, 78 * v); x.bezierCurveTo(22 * u, 56 * v, 28 * u, 90 * v, 36 * u, 70 * v); x.bezierCurveTo(42 * u, 58 * v, 46 * u, 82 * v, 56 * u, 72 * v); x.bezierCurveTo(64 * u, 64 * v, 70 * u, 80 * v, 84 * u, 66 * v); x.stroke(); },
    stamp: function (x, w, h, c) { var u = w / 100, v = h / 100; lines(x, 8 * u, 8 * v, 84 * u, 5, 9 * v, c.line, 4 * v); x.save(); x.translate(56 * u, 76 * v); x.rotate(-0.22); x.strokeStyle = c.red; x.lineWidth = 2.4 * u; x.strokeRect(-26 * u, -9 * v, 52 * u, 18 * v); tx(x, 'PAID', 0, 0.6 * v, 11 * v, c.red); x.restore(); },
    news: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 5 * v, 88 * u, 11 * v, 2 * u, c.ink); rr(x, 6 * u, 21 * v, 70 * u, 6 * v, 3 * v, c.sig); rr(x, 6 * u, 32 * v, 42 * u, 26 * v, 2 * u, c.soft); lines(x, 52 * u, 32 * v, 42 * u, 4, 7 * v, c.line, 3 * v); lines(x, 6 * u, 63 * v, 42 * u, 4, 7 * v, c.line, 3 * v); lines(x, 52 * u, 63 * v, 42 * u, 4, 7 * v, c.line, 3 * v); },
    kanban: function (x, w, h, c) { var u = w / 100, v = h / 100; [0, 1, 2].forEach(function (k) { rr(x, (5 + k * 31.5) * u, 5 * v, 27 * u, 90 * v, 3 * u, c.soft); for (var i = 0; i < 3 - k + (k === 2 ? 2 : 0); i++) { rr(x, (7 + k * 31.5) * u, (10 + i * 19) * v, 23 * u, 15 * v, 2 * u, '#fff'); rr(x, (7 + k * 31.5) * u, (10 + i * 19) * v, 23 * u, 3 * v, 1.5 * v, k === 2 ? c.green : i === 0 ? c.sig : c.mute); } }); },
    gantt: function (x, w, h, c) { var u = w / 100, v = h / 100, rows = [[6, 30, c.sig], [24, 34, c.blue], [40, 26, c.gold], [58, 30, c.green], [72, 22, c.sig]]; rows.forEach(function (r, i) { rr(x, 6 * u, (12 + i * 16) * v, 88 * u, 1 * v, 0.5 * v, c.soft); rr(x, r[0] * u, (8 + i * 16) * v, r[1] * u, 9 * v, 4.5 * v, r[2]); }); ln(x, [62 * u, 4 * v, 62 * u, 96 * v], c.red, 1.2 * u, [2 * u, 2 * u]); },
    heat: function (x, w, h, c) { var u = w / 100, v = h / 100, r = rng(11); for (var i = 0; i < 6; i++) for (var k = 0; k < 7; k++) { x.globalAlpha = 0.15 + 0.85 * ((r() + (k / 7) * 0.6) / 1.6); rr(x, (4 + k * 13.4) * u, (4 + i * 15.6) * v, 12 * u, 14 * v, 2 * u, c.sig); } x.globalAlpha = 1; },
    ticket: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 12 * v, 40 * u, 10 * v, 5 * v, c.sig); lines(x, 6 * u, 34 * v, 54 * u, 3, 14 * v, c.line, 6 * v); ln(x, [68 * u, 4 * v, 68 * u, 96 * v], c.mute, 1 * u, [2.5 * u, 2.5 * u]); for (var i = 0; i < 12; i++) rr(x, (74 + i * 1.8) * u, 18 * v, (i % 3 ? 0.9 : 1.4) * u, 64 * v, 0, c.ink); },
    receipt: function (x, w, h, c) { var u = w / 100, n = Math.floor((h / u - 34) / 9); rr(x, 30 * u, 6 * u, 40 * u, 6 * u, 3 * u, c.ink); for (var i = 0; i < n; i++) { rr(x, 10 * u, 18 * u + i * 9 * u, (30 + (i * 13) % 26) * u, 4 * u, 2 * u, c.line); rr(x, 76 * u, 18 * u + i * 9 * u, 14 * u, 4 * u, 2 * u, c.mute); } ln(x, [10 * u, 20 * u + n * 9 * u, 90 * u, 20 * u + n * 9 * u], c.mute, 0.8 * u, [2 * u, 2 * u]); rr(x, 10 * u, 25 * u + n * 9 * u, 30 * u, 6 * u, 3 * u, c.ink); rr(x, 68 * u, 25 * u + n * 9 * u, 22 * u, 6 * u, 3 * u, c.sig); },
    qr: function (x, w, h, c) { var s = Math.min(w, h), o = (w - s) / 2, cell = s / 25, r = rng(23); bg(x, w, h, '#fff'); for (var i = 0; i < 25; i++) for (var k = 0; k < 25; k++) if (r() > 0.52) rr(x, o + k * cell, i * cell + (h - s) / 2, cell, cell, 0, '#1E2230'); [[0, 0], [18, 0], [0, 18]].forEach(function (q) { var X = o + q[0] * cell, Y = (h - s) / 2 + q[1] * cell; rr(x, X, Y, 7 * cell, 7 * cell, cell, '#1E2230'); rr(x, X + cell, Y + cell, 5 * cell, 5 * cell, cell * 0.6, '#fff'); rr(x, X + 2 * cell, Y + 2 * cell, 3 * cell, 3 * cell, cell * 0.5, c.sig); }); },
    wave: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 22; i++) { var k = 0.2 + 0.8 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37)); rr(x, (6 + i * 4) * u, (50 - k * 38) * v, 2.6 * u, k * 76 * v, 1.3 * u, i > 7 && i < 14 ? c.sig : c.mute); } },
    progress: function (x, w, h, c) { var u = w / 100, v = h / 100; [[0.8, c.sig], [1, c.green], [0.42, c.amber]].forEach(function (s, i) { var y = (10 + i * 30) * v; rr(x, 8 * u, y, 36 * u, 5 * v, 2.5 * v, c.mute); rr(x, 8 * u, y + 9 * v, 84 * u, 9 * v, 4.5 * v, c.soft); rr(x, 8 * u, y + 9 * v, 84 * u * s[0], 9 * v, 4.5 * v, s[1]); }); },
    steps: function (x, w, h, c) { var u = w / 100, v = h / 100; ln(x, [18 * u, 40 * v, 82 * u, 40 * v], c.line, 2.4 * u); [18, 50, 82].forEach(function (X, i) { ci(x, X * u, 40 * v, 10 * u, i < 2 ? c.sig : c.soft); if (i < 2) tk(x, X * u, 40 * v, 4 * u, '#fff', 2.4 * u); else tx(x, '3', X * u, 41 * v, 9 * u, c.mute); rr(x, (X - 12) * u, 62 * v, 24 * u, 5 * v, 2.5 * v, i < 2 ? c.mute : c.line); }); },
    alert: function (x, w, h, c) { var X = w / 2, Y = h / 2, s = Math.min(w, h) * 0.42; x.fillStyle = c.amber; x.beginPath(); x.moveTo(X, Y - s); x.lineTo(X + s, Y + s * 0.8); x.lineTo(X - s, Y + s * 0.8); x.closePath(); x.fill(); rr(x, X - s * 0.07, Y - s * 0.42, s * 0.14, s * 0.62, s * 0.07, '#fff'); ci(x, X, Y + s * 0.45, s * 0.09, '#fff'); },
    ok: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.38; ci(x, X, Y, R, c.green); tk(x, X, Y, R * 0.45, '#fff', R * 0.16); },
    err: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.38; ci(x, X, Y, R, c.red); xx(x, X, Y, R * 0.36, '#fff', R * 0.16); },
    search: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 6 * v, 88 * u, 16 * v, 8 * v, c.soft); x.strokeStyle = c.sig; x.lineWidth = 2 * u; x.beginPath(); x.arc(15 * u, 14 * v, 3.6 * u, 0, TAU); x.stroke(); ln(x, [17.6 * u, 16.6 * v, 20 * u, 19 * v], c.sig, 2 * u); for (var i = 0; i < 3; i++) { rr(x, 8 * u, (32 + i * 22) * v, 48 * u, 5 * v, 2.5 * v, i === 0 ? c.sig : c.blue); rr(x, 8 * u, (40 + i * 22) * v, 80 * u, 4 * v, 2 * v, c.line); } },
    settings: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 4; i++) { var y = (8 + i * 23) * v, on = i !== 2; rr(x, 8 * u, y + 5 * v, 46 * u, 5 * v, 2.5 * v, c.mute); rr(x, 70 * u, y + 2 * v, 22 * u, 12 * v, 6 * v, on ? c.sig : c.line); ci(x, (on ? 86 : 76) * u, y + 8 * v, 5 * u, '#fff'); } },
    notif: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 3; i++) { var y = (6 + i * 31) * v; rr(x, 6 * u, y, 88 * u, 26 * v, 4 * u, i === 0 ? '#fff' : c.soft); ci(x, 18 * u, y + 13 * v, 7 * u, [c.sig, c.blue, c.green][i]); rr(x, 30 * u, y + 7 * v, 40 * u, 5 * v, 2.5 * v, c.ink); rr(x, 30 * u, y + 15 * v, 56 * u, 4 * v, 2 * v, c.line); } ci(x, 90 * u, 7 * v, 5 * u, c.red); },
    globe: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.42; ci(x, X, Y, R, '#8EC5F0'); x.save(); x.beginPath(); x.arc(X, Y, R, 0, TAU); x.clip(); x.fillStyle = '#7FC79B'; x.beginPath(); x.ellipse(X - R * 0.3, Y - R * 0.2, R * 0.38, R * 0.26, 0.4, 0, TAU); x.fill(); x.beginPath(); x.ellipse(X + R * 0.35, Y + R * 0.3, R * 0.3, R * 0.22, -0.3, 0, TAU); x.fill(); x.restore(); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = R * 0.03; [0.35, 0.7].forEach(function (k) { x.beginPath(); x.ellipse(X, Y, R * k, R, 0, 0, TAU); x.stroke(); }); ln(x, [X - R, Y, X + R, Y], 'rgba(255,255,255,.7)', R * 0.03); },
    book: function (x, w, h, c) { var u = w / 100, v = h / 100; lines(x, 6 * u, 10 * v, 38 * u, 7, 11 * v, c.line, 4 * v); lines(x, 56 * u, 10 * v, 38 * u, 7, 11 * v, c.line, 4 * v); var g = x.createLinearGradient(44 * u, 0, 56 * u, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(44 * u, 0, 12 * u, h); },
    cohort: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 6; i++) for (var k = 0; k < 6 - i; k++) { x.globalAlpha = 1 - k * 0.15; rr(x, (6 + k * 15) * u, (6 + i * 15) * v, 13.5 * u, 13.5 * v, 2 * u, k === 0 ? c.sig : c.green); } x.globalAlpha = 1; },
    scatter: function (x, w, h, c) { var u = w / 100, v = h / 100, r = rng(5); for (var i = 0; i < 22; i++) { var X = 10 + r() * 80, Y = 88 - X * 0.7 - r() * 26 + 10; ci(x, X * u, Y * v, 2.6 * u, i % 5 === 0 ? c.sig : c.mute); } ln(x, [10 * u, 84 * v, 90 * u, 22 * v], c.sig, 1.6 * u, [3 * u, 2 * u]); },
    timeline: function (x, w, h, c) { var u = w / 100, v = h / 100; ln(x, [8 * u, 50 * v, 92 * u, 50 * v], c.line, 2.4 * u); [14, 38, 62, 86].forEach(function (X, i) { ci(x, X * u, 50 * v, 5 * u, i < 3 ? c.sig : c.soft); rr(x, (X - 10) * u, (i % 2 ? 62 : 26) * v, 20 * u, 5 * v, 2.5 * v, c.mute); }); },
    agenda: function (x, w, h, c) { var u = w / 100, v = h / 100; for (var i = 0; i < 5; i++) { rr(x, 6 * u, (8 + i * 18) * v, 12 * u, 4 * v, 2 * v, c.mute); ln(x, [22 * u, (10 + i * 18) * v, 94 * u, (10 + i * 18) * v], c.soft, 0.8 * u); } rr(x, 24 * u, 14 * v, 64 * u, 26 * v, 3 * u, c.sig); rr(x, 24 * u, 50 * v, 46 * u, 14 * v, 3 * u, c.blue); rr(x, 24 * u, 70 * v, 56 * u, 18 * v, 3 * u, c.gold); },
    invoice: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 6 * v, 40 * u, 9 * v, 2 * u, c.sig); rr(x, 64 * u, 7 * v, 30 * u, 3 * v, 1.5 * v, c.mute); rr(x, 64 * u, 12 * v, 22 * u, 3 * v, 1.5 * v, c.line); for (var i = 0; i < 5; i++) { rr(x, 6 * u, (26 + i * 10) * v, 50 * u, 4 * v, 2 * v, c.line); rr(x, 76 * u, (26 + i * 10) * v, 18 * u, 4 * v, 2 * v, c.mute); } rr(x, 50 * u, 82 * v, 44 * u, 10 * v, 3 * u, c.ink); },
    ai: function (x, w, h, c) { var u = w / 100, v = h / 100, X = 50 * u, Y = 34 * v, s = 16 * u; x.fillStyle = c.sig; x.beginPath(); x.moveTo(X, Y - s); x.quadraticCurveTo(X + s * 0.15, Y - s * 0.15, X + s, Y); x.quadraticCurveTo(X + s * 0.15, Y + s * 0.15, X, Y + s); x.quadraticCurveTo(X - s * 0.15, Y + s * 0.15, X - s, Y); x.quadraticCurveTo(X - s * 0.15, Y - s * 0.15, X, Y - s); x.fill(); rr(x, 8 * u, 68 * v, 84 * u, 16 * v, 8 * v, c.soft); rr(x, 14 * u, 74 * v, 46 * u, 4 * v, 2 * v, c.mute); rr(x, 78 * u, 70 * v, 10 * u, 12 * v, 6 * v, c.sig); },
    upload: function (x, w, h, c) { var u = w / 100, v = h / 100; x.fillStyle = c.soft; [[38, 40, 16], [56, 34, 20], [70, 44, 13], [30, 48, 11]].forEach(function (q) { x.beginPath(); x.arc(q[0] * u, q[1] * v, q[2] * u, 0, TAU); x.fill(); }); rr(x, 24 * u, 44 * v, 56 * u, 12 * v, 6 * v, c.soft); ln(x, [52 * u, 58 * v, 52 * u, 30 * v], c.sig, 4 * u); ln(x, [42 * u, 40 * v, 52 * u, 30 * v, 62 * u, 40 * v], c.sig, 4 * u); rr(x, 12 * u, 78 * v, 76 * u, 7 * v, 3.5 * v, c.soft); rr(x, 12 * u, 78 * v, 50 * u, 7 * v, 3.5 * v, c.sig); },
    flow: function (x, w, h, c) { var u = w / 100, v = h / 100; [[8, 14, c.sig], [38, 44, c.blue], [68, 14, c.green]].forEach(function (b) { rr(x, b[0] * u, b[1] * v, 24 * u, 22 * v, 4 * u, b[2]); }); ln(x, [32 * u, 25 * v, 38 * u, 50 * v], c.mute, 2 * u); ln(x, [62 * u, 55 * v, 68 * u, 25 * v], c.mute, 2 * u); rr(x, 38 * u, 76 * v, 24 * u, 14 * v, 7 * v, c.gold); ln(x, [50 * u, 66 * v, 50 * u, 76 * v], c.mute, 2 * u); },
    roadmap: function (x, w, h, c) { var u = w / 100, v = h / 100; x.strokeStyle = c.line; x.lineWidth = 5 * u; x.lineCap = 'round'; x.beginPath(); x.moveTo(8 * u, 84 * v); x.bezierCurveTo(40 * u, 84 * v, 20 * u, 46 * v, 50 * u, 46 * v); x.bezierCurveTo(80 * u, 46 * v, 60 * u, 14 * v, 92 * u, 14 * v); x.stroke(); [[8, 84, c.green], [50, 46, c.sig], [92, 14, c.gold]].forEach(function (q) { ci(x, q[0] * u, q[1] * v, 5 * u, q[2]); ln(x, [q[0] * u, q[1] * v, q[0] * u, (q[1] - 14) * v], c.ink, 1.2 * u); rr(x, q[0] * u, (q[1] - 14) * v, 8 * u, 6 * v, 1, q[2]); }); },
    leader: function (x, w, h, c) { var u = w / 100, v = h / 100; [c.gold, '#C9CED6', '#D58E5A', c.mute].forEach(function (m, i) { var y = (8 + i * 23) * v; ci(x, 12 * u, y + 8 * v, 6 * u, m); rr(x, 24 * u, y + 5 * v, (64 - i * 12) * u, 7 * v, 3.5 * v, i === 0 ? c.sig : c.line); }); },
    pricing: function (x, w, h, c) { var u = w / 100, v = h / 100; [0, 1, 2].forEach(function (k) { var hi = k === 1; rr(x, (4 + k * 32) * u, (hi ? 4 : 12) * v, 28 * u, (hi ? 92 : 80) * v, 4 * u, hi ? c.sig : c.soft); rr(x, (9 + k * 32) * u, (hi ? 12 : 20) * v, 18 * u, 8 * v, 3 * u, hi ? '#fff' : c.ink); lines(x, (9 + k * 32) * u, (hi ? 30 : 36) * v, 18 * u, 3, 10 * v, hi ? 'rgba(255,255,255,.7)' : c.line, 3.4 * v); rr(x, (8 + k * 32) * u, (hi ? 80 : 78) * v, 20 * u, 8 * v, 4 * v, hi ? '#fff' : c.mute); }); },
    landing: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 6 * u, 6 * v, 20 * u, 5 * v, 2.5 * v, c.ink); var g = x.createLinearGradient(0, 16 * v, 0, 64 * v); g.addColorStop(0, c.sig); g.addColorStop(1, c.soft); rr(x, 6 * u, 16 * v, 88 * u, 48 * v, 4 * u, c.soft); x.fillStyle = g; x.globalAlpha = 0.35; x.fillRect(6 * u, 16 * v, 88 * u, 48 * v); x.globalAlpha = 1; rr(x, 14 * u, 26 * v, 56 * u, 8 * v, 4 * v, c.ink); rr(x, 14 * u, 40 * v, 40 * u, 4 * v, 2 * v, c.mute); rr(x, 14 * u, 50 * v, 26 * u, 9 * v, 4.5 * v, c.sig); [6, 37, 68].forEach(function (X) { rr(x, X * u, 70 * v, 26 * u, 22 * v, 3 * u, c.soft); }); },
    social: function (x, w, h, c) { var u = w / 100, v = h / 100; ci(x, 12 * u, 9 * v, 5 * u, c.sig); rr(x, 20 * u, 6 * v, 30 * u, 5 * v, 2.5 * v, c.ink); var g = x.createLinearGradient(0, 18 * v, 0, 74 * v); g.addColorStop(0, c.sig); g.addColorStop(1, c.gold); x.fillStyle = g; rr(x, 6 * u, 18 * v, 88 * u, 56 * v, 3 * u, c.sig); x.fillStyle = g; x.fillRect(6 * u, 18 * v, 88 * u, 56 * v); heartP(x, 12 * u, 84 * v, 4 * u, c.red); rr(x, 22 * u, 82 * v, 12 * u, 4 * v, 2 * v, c.mute); rr(x, 6 * u, 91 * v, 60 * u, 3.4 * v, 1.7 * v, c.line); },
    story: function (x, w, h, c) { var u = w / 100, v = h / 100; var g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, c.sig); g.addColorStop(1, c.gold); x.fillStyle = g; x.fillRect(0, 0, w, h); [0, 1, 2].forEach(function (i) { rr(x, (6 + i * 30) * u, 4 * v, 27 * u, 1.6 * v, 0.8 * v, i < 2 ? '#fff' : 'rgba(255,255,255,.45)'); }); ci(x, 12 * u, 11 * v, 4 * u, '#fff'); rr(x, 10 * u, 78 * v, 80 * u, 9 * v, 4.5 * v, 'rgba(255,255,255,.9)'); },
    live: function (x, w, h, c) { var u = w / 100, v = h / 100; bg(x, w, h, '#1E2230'); var g = x.createRadialGradient(50 * u, 55 * v, 2, 50 * u, 55 * v, 50 * u); g.addColorStop(0, c.sig); g.addColorStop(1, '#1E2230'); x.fillStyle = g; x.fillRect(0, 0, w, h); rr(x, 6 * u, 6 * v, 22 * u, 11 * v, 3 * u, c.red); tx(x, 'LIVE', 17 * u, 12 * v, 7 * v, '#fff'); ci(x, 86 * u, 12 * v, 3 * u, c.red); },
    podcast: function (x, w, h, c) { var u = w / 100, v = h / 100; rr(x, 8 * u, 8 * v, 36 * u, 36 * v, 4 * u, c.sig); rr(x, 22 * u, 14 * v, 8 * u, 16 * v, 4 * u, '#fff'); ln(x, [18 * u, 24 * v, 18 * u, 28 * v, 26 * u, 35 * v, 34 * u, 28 * v, 34 * u, 24 * v], '#fff', 1.8 * u); for (var i = 0; i < 16; i++) { var k = 0.25 + 0.75 * Math.abs(Math.sin(i * 1.3)); rr(x, (50 + i * 2.8) * u, (26 - k * 14) * v, 1.6 * u, k * 28 * v, 0.8 * u, c.mute); } lines(x, 8 * u, 56 * v, 84 * u, 3, 12 * v, c.line, 5 * v); },
    smile: function (x, w, h, c) { var X = w / 2, Y = h / 2, R = Math.min(w, h) * 0.38; ci(x, X, Y, R, c.gold); ci(x, X - R * 0.35, Y - R * 0.2, R * 0.11, c.ink); ci(x, X + R * 0.35, Y - R * 0.2, R * 0.11, c.ink); x.strokeStyle = c.ink; x.lineWidth = R * 0.1; x.lineCap = 'round'; x.beginPath(); x.arc(X, Y + R * 0.05, R * 0.5, 0.2 * PI, 0.8 * PI); x.stroke(); },
    heart: function (x, w, h, c) { heartP(x, w / 2, h / 2, Math.min(w, h) * 0.34, c.red); },
    star: function (x, w, h, c) { starP(x, w / 2, h / 2 + h * 0.02, Math.min(w, h) * 0.4, c.gold); },
    pct: function (x, w, h, c) { tx(x, '%', w / 2, h / 2, Math.min(w, h) * 0.7, c.sig); },
    one: function (x, w, h, c) { tx(x, '1', w / 2, h / 2, Math.min(w, h) * 0.72, c.sig); },
    usd: function (x, w, h, c) { tx(x, '$', w / 2, h / 2, Math.min(w, h) * 0.72, c.green); },
    lock: function (x, w, h, c) { var X = w / 2, Y = h * 0.58, s = Math.min(w, h) * 0.3; x.strokeStyle = c.ink; x.lineWidth = s * 0.22; x.beginPath(); x.arc(X, Y - s * 0.5, s * 0.5, PI, TAU); x.stroke(); rr(x, X - s * 0.8, Y - s * 0.5, s * 1.6, s * 1.2, s * 0.2, c.sig); ci(x, X, Y + s * 0.05, s * 0.16, '#fff'); },
    blank: function (x, w, h) { bg(x, w, h, '#FFFFFF'); },
    /** Chequered finish-line cloth (two-tone: ink and white). */
    checker: function (x, w, h) { var n = 6, s = h / 4; for (var r = 0; r < 4; r++) for (var k = 0; k < Math.ceil(w / s); k++) { x.fillStyle = (r + k) % 2 ? '#FFFFFF' : '#1E2230'; x.fillRect(k * s, r * s, s + 1, s + 1); } }
  };
  // Default background: paper, unless the painter paints its own (dark screens, photos, maps).
  var OWN_BG = { code: 1, term: 1, map: 1, photo: 1, story: 1, live: 1, qr: 1, blank: 1 };
  FG.faces = Object.keys(FACE);

  /* ---------------------------------------------------------------- symbol outlines (unit box ±0.5) for extrusion */
  function poly(T, pts) { var s = new T.Shape(); s.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]); s.closePath(); return s; }
  function circ(T, X, Y, r, hole) { var s = hole ? new T.Path() : new T.Shape(); s.absarc(X, Y, r, 0, TAU, false); return s; }
  function ring(T, X, Y, R, r) { var s = circ(T, X, Y, R); s.holes.push(circ(T, X, Y, r, true)); return s; }
  function rect(T, X, Y, w, h) { return poly(T, [X, Y, X + w, Y, X + w, Y + h, X, Y + h]); }
  function starS(T, n, R, r) { var p = []; for (var i = 0; i < n * 2; i++) { var a = PI / 2 + i * PI / n, q = i % 2 ? r : R; p.push(Math.cos(a) * q, Math.sin(a) * q); } return poly(T, p); }
  function rot(pts, a) { var o = []; for (var i = 0; i < pts.length; i += 2) o.push(pts[i] * Math.cos(a) - pts[i + 1] * Math.sin(a), pts[i] * Math.sin(a) + pts[i + 1] * Math.cos(a)); return o; }
  var PLUS = [-0.15, 0.5, 0.15, 0.5, 0.15, 0.15, 0.5, 0.15, 0.5, -0.15, 0.15, -0.15, 0.15, -0.5, -0.15, -0.5, -0.15, -0.15, -0.5, -0.15, -0.5, 0.15, -0.15, 0.15];
  var SHAPE = {
    heart: function (T) { var s = new T.Shape(); s.moveTo(0, -0.44); s.bezierCurveTo(-0.1, -0.33, -0.5, -0.08, -0.5, 0.15); s.bezierCurveTo(-0.5, 0.38, -0.27, 0.5, -0.13, 0.45); s.bezierCurveTo(-0.05, 0.42, 0, 0.35, 0, 0.3); s.bezierCurveTo(0, 0.35, 0.05, 0.42, 0.13, 0.45); s.bezierCurveTo(0.27, 0.5, 0.5, 0.38, 0.5, 0.15); s.bezierCurveTo(0.5, -0.08, 0.1, -0.33, 0, -0.44); return s; },
    star: function (T) { return starS(T, 5, 0.52, 0.23); },
    star4: function (T) { var s = new T.Shape(); s.moveTo(0, 0.5); s.quadraticCurveTo(0.07, 0.07, 0.5, 0); s.quadraticCurveTo(0.07, -0.07, 0, -0.5); s.quadraticCurveTo(-0.07, -0.07, -0.5, 0); s.quadraticCurveTo(-0.07, 0.07, 0, 0.5); return s; },
    check: function (T) { return poly(T, [-0.48, 0.04, -0.3, 0.22, -0.1, 0.02, 0.3, 0.44, 0.48, 0.26, -0.1, -0.36]); },
    cross: function (T) { return poly(T, rot(PLUS, PI / 4)); },
    plus: function (T) { return poly(T, PLUS); },
    minus: function (T) { return rect(T, -0.5, -0.15, 1, 0.3); },
    bolt: function (T) { return poly(T, [0.12, 0.5, -0.34, -0.04, -0.04, -0.04, -0.14, -0.5, 0.34, 0.08, 0.04, 0.08]); },
    drop: function (T) { var s = new T.Shape(); s.moveTo(0, 0.5); s.bezierCurveTo(0.1, 0.32, 0.36, 0.1, 0.36, -0.12); s.bezierCurveTo(0.36, -0.34, 0.2, -0.48, 0, -0.48); s.bezierCurveTo(-0.2, -0.48, -0.36, -0.34, -0.36, -0.12); s.bezierCurveTo(-0.36, 0.1, -0.1, 0.32, 0, 0.5); return s; },
    leaf: function (T) { var s = new T.Shape(); s.moveTo(-0.05, -0.5); s.bezierCurveTo(0.44, -0.3, 0.44, 0.3, 0.02, 0.5); s.bezierCurveTo(-0.42, 0.3, -0.42, -0.3, -0.05, -0.5); return s; },
    flame: function (T) { var s = new T.Shape(); s.moveTo(0, -0.48); s.bezierCurveTo(0.32, -0.48, 0.4, -0.2, 0.32, 0.04); s.bezierCurveTo(0.26, 0.2, 0.1, 0.26, 0.08, 0.5); s.bezierCurveTo(-0.08, 0.34, -0.12, 0.26, -0.14, 0.14); s.bezierCurveTo(-0.2, 0.22, -0.26, 0.2, -0.3, 0.14); s.bezierCurveTo(-0.4, -0.12, -0.32, -0.48, 0, -0.48); return s; },
    pin: function (T) { var s = new T.Shape(); s.moveTo(0, -0.5); s.bezierCurveTo(-0.12, -0.28, -0.36, -0.1, -0.36, 0.13); s.absarc(0, 0.13, 0.36, PI, 0, true); s.bezierCurveTo(0.36, -0.1, 0.12, -0.28, 0, -0.5); s.holes.push(circ(T, 0, 0.13, 0.13, true)); return s; },
    tag: function (T) { var s = poly(T, [-0.5, 0.26, 0.2, 0.26, 0.5, 0, 0.2, -0.26, -0.5, -0.26]); s.holes.push(circ(T, 0.17, 0, 0.07, true)); return s; },
    bookmark: function (T) { return poly(T, [-0.3, 0.5, 0.3, 0.5, 0.3, -0.5, 0, -0.25, -0.3, -0.5]); },
    shield: function (T) { var s = new T.Shape(); s.moveTo(0, 0.5); s.lineTo(0.42, 0.36); s.bezierCurveTo(0.42, -0.1, 0.26, -0.36, 0, -0.5); s.bezierCurveTo(-0.26, -0.36, -0.42, -0.1, -0.42, 0.36); s.closePath(); return s; },
    crown: function (T) { return poly(T, [-0.44, -0.34, 0.44, -0.34, 0.5, 0.3, 0.24, 0.04, 0, 0.44, -0.24, 0.04, -0.5, 0.3]); },
    arrowup: function (T) { return poly(T, [-0.17, -0.5, 0.17, -0.5, 0.17, 0.06, 0.42, 0.06, 0, 0.5, -0.42, 0.06, -0.17, 0.06]); },
    arrowdown: function (T) { return poly(T, rot([-0.17, -0.5, 0.17, -0.5, 0.17, 0.06, 0.42, 0.06, 0, 0.5, -0.42, 0.06, -0.17, 0.06], PI)); },
    arrowright: function (T) { return poly(T, rot([-0.17, -0.5, 0.17, -0.5, 0.17, 0.06, 0.42, 0.06, 0, 0.5, -0.42, 0.06, -0.17, 0.06], -PI / 2)); },
    chat: function (T) { var s = new T.Shape(), r = 0.14; s.moveTo(-0.5 + r, -0.22); s.lineTo(-0.2, -0.22); s.lineTo(-0.34, -0.48); s.lineTo(0.02, -0.22); s.lineTo(0.5 - r, -0.22); s.quadraticCurveTo(0.5, -0.22, 0.5, -0.22 + r); s.lineTo(0.5, 0.42 - r); s.quadraticCurveTo(0.5, 0.42, 0.5 - r, 0.42); s.lineTo(-0.5 + r, 0.42); s.quadraticCurveTo(-0.5, 0.42, -0.5, 0.42 - r); s.lineTo(-0.5, -0.22 + r); s.quadraticCurveTo(-0.5, -0.22, -0.5 + r, -0.22); return s; },
    house: function (T) { var s = poly(T, [-0.4, -0.46, 0.4, -0.46, 0.4, 0.04, 0.5, 0.04, 0, 0.5, -0.5, 0.04, -0.4, 0.04]); s.holes.push(poly(T, [-0.1, -0.46, 0.1, -0.46, 0.1, -0.16, -0.1, -0.16])); return s; },
    gear: function (T) { var p = [], n = 10; for (var i = 0; i < n * 4; i++) { var a = i / (n * 4) * TAU, r = (i % 4 === 1 || i % 4 === 2) ? 0.5 : 0.39; p.push(Math.cos(a) * r, Math.sin(a) * r); } var s = poly(T, p); s.holes.push(circ(T, 0, 0, 0.15, true)); return s; },
    moon: function (T) { var s = new T.Shape(); s.moveTo(0.1, 0.5); s.bezierCurveTo(-0.3, 0.46, -0.5, 0.2, -0.5, 0); s.bezierCurveTo(-0.5, -0.3, -0.25, -0.5, 0.05, -0.5); s.bezierCurveTo(0.25, -0.5, 0.4, -0.4, 0.46, -0.3); s.bezierCurveTo(0.1, -0.36, -0.16, -0.12, -0.16, 0.08); s.bezierCurveTo(-0.16, 0.3, 0, 0.45, 0.1, 0.5); return s; },
    diamond: function (T) { return poly(T, [0, 0.5, 0.38, 0, 0, -0.5, -0.38, 0]); },
    hex: function (T) { var p = []; for (var i = 0; i < 6; i++) { var a = PI / 6 + i * PI / 3; p.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5); } return poly(T, p); },
    tri: function (T) { return poly(T, [0, 0.46, 0.5, -0.4, -0.5, -0.4]); },
    oct: function (T) { var p = []; for (var i = 0; i < 8; i++) { var a = PI / 8 + i * PI / 4; p.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5); } return poly(T, p); },
    circle: function (T) { return circ(T, 0, 0, 0.5); },
    donut: function (T) { return ring(T, 0, 0, 0.5, 0.24); },
    square: function (T) { var s = new T.Shape(), r = 0.14, a = 0.5; s.moveTo(-a + r, -a); s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r); s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a); s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r); s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a); return s; },
    play: function (T) { return poly(T, [-0.32, 0.44, 0.44, 0, -0.32, -0.44]); },
    pause: function (T) { return [rect(T, -0.36, -0.44, 0.24, 0.88), rect(T, 0.12, -0.44, 0.24, 0.88)]; },
    stop: function (T) { return rect(T, -0.4, -0.4, 0.8, 0.8); },
    hash: function (T) { return [poly(T, [-0.22, 0.5, -0.06, 0.5, -0.2, -0.5, -0.36, -0.5]), poly(T, [0.2, 0.5, 0.36, 0.5, 0.22, -0.5, 0.06, -0.5]), rect(T, -0.46, 0.1, 0.92, 0.15), rect(T, -0.5, -0.25, 0.92, 0.15)]; },
    percent: function (T) { return [ring(T, -0.26, 0.26, 0.2, 0.09), ring(T, 0.26, -0.26, 0.2, 0.09), poly(T, rot([-0.07, -0.56, 0.07, -0.56, 0.07, 0.56, -0.07, 0.56], -PI / 4))]; },
    quote: function (T) { var q = function (X) { var s = new T.Shape(); s.absarc(X, 0.1, 0.17, 0, TAU, false); return s; }; return [q(-0.22), q(0.22), poly(T, [-0.39, 0.06, -0.08, 0.06, -0.3, -0.44, -0.44, -0.4]), poly(T, [0.05, 0.06, 0.36, 0.06, 0.14, -0.44, 0, -0.4])]; },
    puzzle: function (T) { var s = new T.Shape(); s.moveTo(-0.4, -0.4); s.lineTo(-0.1, -0.4); s.absarc(0, -0.4, 0.1, PI, 0, true); s.lineTo(0.4, -0.4); s.lineTo(0.4, -0.1); s.absarc(0.4, 0, 0.1, -PI / 2, PI / 2, false); s.lineTo(0.4, 0.4); s.lineTo(0.1, 0.4); s.absarc(0, 0.4, 0.1, 0, PI, false); s.lineTo(-0.4, 0.4); s.closePath(); return s; },
    cloud: function (T) { var s = new T.Shape(); s.moveTo(-0.34, -0.26); s.lineTo(0.34, -0.26); s.bezierCurveTo(0.56, -0.26, 0.56, 0.06, 0.36, 0.08); s.bezierCurveTo(0.36, 0.34, 0.04, 0.42, -0.04, 0.2); s.bezierCurveTo(-0.16, 0.32, -0.36, 0.24, -0.34, 0.06); s.bezierCurveTo(-0.56, 0.06, -0.56, -0.26, -0.34, -0.26); return s; },
    bell: function (T) { var s = new T.Shape(); s.moveTo(-0.44, -0.3); s.lineTo(0.44, -0.3); s.bezierCurveTo(0.34, -0.2, 0.32, -0.08, 0.32, 0.12); s.bezierCurveTo(0.32, 0.36, 0.16, 0.44, 0, 0.44); s.bezierCurveTo(-0.16, 0.44, -0.32, 0.36, -0.32, 0.12); s.bezierCurveTo(-0.32, -0.08, -0.34, -0.2, -0.44, -0.3); return [s, circ(T, 0, -0.42, 0.08)]; },
    lightning: function (T) { return poly(T, [0.2, 0.5, -0.3, 0.02, 0.0, 0.02, -0.2, -0.5, 0.3, 0.06, 0.02, 0.06]); },
    infinity: function (T) { var p = []; for (var i = 0; i <= 64; i++) { var t = i / 64 * TAU, d = 1 + Math.sin(t) * Math.sin(t); p.push(0.5 * Math.cos(t) / d, 0.5 * Math.sin(t) * Math.cos(t) / d); } var s = new T.Shape(); s.moveTo(p[0], p[1]); for (var k = 2; k < p.length; k += 2) s.lineTo(p[k], p[k + 1]); return s; }
  };
  FG.shapes = Object.keys(SHAPE);

  /* ---------------------------------------------------------------- the builder context handed to every form */
  var matCache = {};
  function ctx(H, m, K, fin, o, d) {
    var T = H.T, M = H.M, n = 0, P = { lamps: [], items: [] }, pal = palette(fin, o);
    var key = function (k) { return fin.id + '|' + k; };
    var cached = function (k, make) { var kk = key(k); if (!matCache[kk]) { matCache[kk] = make(); matCache[kk].name = fin.id + '-' + k; matCache[kk].userData.shared = true; } return matCache[kk]; };
    var sigM = o.sig && o.sig !== 'gold' ? { green: m.green, red: m.red, amber: m.amber, blue: m.blue }[o.sig] : null;   // gold resolves to the lacquered gold in mat()
    var c = {
      T: T, H: H, m: m, K: K, fin: fin, o: o, d: d, P: P, pal: pal, PI: PI, TAU: TAU,
      /** Material by short key. b body · a accent · d detail · k dark · w white · s satin · g glass · au gold · gr green
       *  r red · am amber · bl blue · hi highlight (signal colour or gold) · sig signal colour or body · p paper · wood
       *  card(board) · cork · leaf · soil · cream · steel · rubber · ink. Objects pass through. */
      mat: function (k) {
        if (k && typeof k === 'object') return k;
        switch (k) {
          case 'a': return m.accent; case 'd': return m.detail; case 'k': return m.dark; case 'w': return m.white; case 's': return m.satin;
          case 'g': return m.glass; case 'gr': return m.green; case 'r': return m.red; case 'am': return m.amber; case 'bl': return m.blue;
          // Gold: a bright lacquered gold. Polished metal mirrors the dark studio and reads brown on small, flat parts (guide 6.3).
          case 'au': return m.goldm;   // the core's lacquered gold (one gold everywhere)
          case 'hi': return sigM || c.mat('au'); case 'sig': return o.sig === 'gold' ? c.mat('au') : sigM || m.body;
          case 'p': return cached('paper', function () { return new T.MeshPhysicalMaterial({ color: 0xFBF8F3, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.3 }); });
          case 'wood': return cached('wood', function () { return new T.MeshPhysicalMaterial({ color: 0xC48A55, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 }); });
          case 'card': return cached('card', function () { return new T.MeshStandardMaterial({ color: 0xC9A06A, roughness: 0.78 }); });
          case 'cork': return cached('cork', function () { return new T.MeshStandardMaterial({ color: 0xB98C5E, roughness: 0.9 }); });
          case 'leaf': return cached('leaf', function () { return new T.MeshPhysicalMaterial({ color: 0x3FAE6E, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }); });
          case 'soil': return cached('soil', function () { return new T.MeshStandardMaterial({ color: 0x5A3E2B, roughness: 0.95 }); });
          case 'cream': return cached('cream', function () { return new T.MeshPhysicalMaterial({ color: 0xF2EBDD, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }); });
          case 'steel': return cached('steel', function () { return new T.MeshPhysicalMaterial({ color: 0xD6DCE4, roughness: 0.32, metalness: 1 }); });
          case 'rubber': return cached('rubber', function () { return new T.MeshStandardMaterial({ color: 0x2A2D36, roughness: 0.7 }); });
          case 'ink': return cached('ink', function () { return new T.MeshPhysicalMaterial({ color: 0x23263A, roughness: 0.3, clearcoat: 1 }); });
          case 'chrome': return cached('chrome', function () { return new T.MeshPhysicalMaterial({ color: 0xD6DCE4, roughness: 0.14, metalness: 1 }); });
          case 'gs': return m.goldSatin;
          case 'sky': return cached('sky', function () { return new T.MeshPhysicalMaterial({ color: 0x7CC4F2, roughness: 0.25, clearcoat: 1 }); });
          case 'snow': return cached('snow', function () { return new T.MeshPhysicalMaterial({ color: 0xF7FAFF, roughness: 0.35, clearcoat: 0.6 }); });
          default: return m.body;
        }
      },
      /** Per-instance materials (safe to animate). */
      gl: function (col, opt, name) { var g = new T.MeshPhysicalMaterial(Object.assign({ color: col, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 }, opt || {})); g.name = name || 'gloss'; return g; },
      /** A light that the acts can switch on: registered in P.lamps with its rest and lit intensities. */
      lamp: function (col, k0, k1, name) { var L = new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: k0 == null ? 0.2 : k0, roughness: 0.35 }); L.name = name || 'lamp'; P.lamps.push({ m: L, k0: k0 == null ? 0.2 : k0, k1: k1 == null ? 1.6 : k1 }); return L; },
      nm: function (s) { return (s || (d.form + '-part')) + '-' + (n++); },
      B: function (w, h, dd, r, mat, pos, rot, name) { return M(H.rbox(w, h, dd, r == null ? Math.min(w, h) * 0.18 : r), c.mat(mat), c.nm(name || 'block'), pos, rot); },
      C: function (rt, rb, h, mat, pos, rot, name, s) { return M(new T.CylinderGeometry(rt, rb == null ? rt : rb, h, s || 40, 1, false), c.mat(mat), c.nm(name || 'cylinder'), pos, rot); },
      S: function (r, mat, pos, sc, name, ws, hs) { var mm = M(new T.SphereGeometry(r, ws || 36, hs || 24), c.mat(mat), c.nm(name || 'sphere'), pos); if (sc) mm.scale.set(sc[0], sc[1], sc[2]); return mm; },
      O: function (R, r, mat, pos, rot, name, arc) { return M(new T.TorusGeometry(R, r, 14, 56, arc == null ? TAU : arc), c.mat(mat), c.nm(name || 'ring'), pos, rot); },
      K: function (r, h, mat, pos, rot, name, s) { return M(new T.ConeGeometry(r, h, s || 36), c.mat(mat), c.nm(name || 'cone'), pos, rot); },
      Ca: function (r, len, mat, pos, rot, name) { return M(new T.CapsuleGeometry(r, len, 8, 24), c.mat(mat), c.nm(name || 'capsule'), pos, rot); },
      L: function (pts, mat, pos, name, s) { var v = []; for (var i = 0; i < pts.length; i += 2) v.push(new T.Vector2(pts[i], pts[i + 1])); return M(new T.LatheGeometry(v, s || 48), c.mat(mat), c.nm(name || 'turned'), pos); },
      /** Extruded outline from SHAPE (or a T.Shape), scaled to size, depth d, centred. */
      X: function (shape, size, dd, mat, pos, rot, name, bev) {
        var sh = typeof shape === 'string' ? (SHAPE[shape] || SHAPE.circle)(T) : shape, s = size || 0.3, b = bev == null ? Math.min(0.012, dd * 0.3) : bev;
        var g = new T.ExtrudeGeometry(sh, { depth: dd / s, bevelEnabled: b > 0, bevelThickness: b / s, bevelSize: b / s * 0.8, bevelSegments: 3, curveSegments: 20 }); g.center(); g.scale(s, s, s);
        return M(g, c.mat(mat), c.nm(name || (typeof shape === 'string' ? shape : 'outline')), pos, rot);
      },
      Tb: function (pts, r, mat, name, s, closed) { var cv = new T.CatmullRomCurve3(pts.map(function (q) { return new T.Vector3(q[0], q[1], q[2]); }), !!closed); var mm = M(new T.TubeGeometry(cv, s || 48, r, 10, !!closed), c.mat(mat), c.nm(name || 'tube')); mm.userData.curve = cv; return mm; },
      Pl: function (w, h, mat, pos, rot, name) { return M(new T.PlaneGeometry(w, h), c.mat(mat), c.nm(name || 'plane'), pos, rot); },
      G: function (name, kids, pos, rot) { var g = new T.Group(); g.name = c.nm(name || 'group'); (kids || []).forEach(function (k) { if (k) g.add(k); }); if (pos) g.position.set(pos[0], pos[1], pos[2]); if (rot) g.rotation.set(rot[0], rot[1], rot[2]); return g; },
      /** A printed or on-screen face (canvas). lit = paper that takes the studio light; otherwise a screen. */
      face: function (kind, pw, ph, pos, rot, lit, name) {
        kind = FACE[kind] ? kind : 'lines';
        var f = FACE[kind], cw = 512, chh = Math.max(96, Math.min(1024, Math.round(512 * ph / pw / 32) * 32));
        // Faces are cached per finish, signal colour, kind, size and paper: the core only disposes geometry, so a
        // shared texture keeps memory flat however many tiles are browsed.
        var fk = 'face|' + fin.id + '|' + (o.sig || '') + '|' + kind + '|' + chh + '|' + lit;
        var mt = matCache[fk];
        if (!mt) {
          var tex = H.canvasTex(cw, chh, function (x, w, h) { if (!OWN_BG[kind]) bg(x, w, h, typeof lit === 'string' ? lit : lit ? '#FFFFFF' : '#FBF8F4'); f(x, w, h, pal, o); });
          mt = lit ? new T.MeshPhysicalMaterial({ map: tex, roughness: 0.5, clearcoat: 0.25, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.32 }) : new T.MeshBasicMaterial({ map: tex, toneMapped: false });
          mt.name = 'face-' + kind; mt.userData.shared = true; matCache[fk] = mt;   // shared across builds: kept when a build is dropped
        }
        return M(new T.PlaneGeometry(pw, ph), mt, c.nm(name || 'face'), pos, rot);
      },
      /** The row's symbol: #shape, or a face/prop token that is also a symbol, or the form's default. */
      sym: function (d) { var f = o.face, p0 = o.props[0]; return o.shape || (f && SHAPE[f] ? f : null) || (p0 && SHAPE[p0] ? p0 : null) || d; },
      /** Floating badge names: the row's props, else a face or symbol token that is a prop or a symbol (max 3). */
      marks: function (faceToo) { if (o.props.length) return o.props.slice(0, 3); var t = o.shape || (faceToo ? o.face : null); return t && (PART[t] || SHAPE[t]) ? [t] : []; },
      /** One badge: a prop from the library, or a symbol on a lacquered disc (signal colour when the row sets one). */
      badge: function (nm, pos, s) {
        var g = PART[nm] ? c.part(nm, pos) : SHAPE[nm] ? c.G('badge-' + nm, [c.C(0.075, 0.075, 0.028, o.sig ? 'sig' : 'b', [0, 0, 0], [PI / 2, 0, 0], 'badgeDisc'), c.O(0.075, 0.006, 'a', [0, 0, 0], null, 'badgeRim'), c.X(nm, 0.088, 0.018, o.sig ? 'w' : 'd', [0, 0, 0.022], null, 'badgeMark')], pos) : null;
        if (g && s) g.scale.multiplyScalar(s); return g;
      },
      /** Badges in a gentle arc around an anchor; they become P.items (pop in one after another) and the effects point. */
      badges: function (anchor, opt) {
        opt = opt || {}; var list = opt.list || c.marks(opt.faceToo), out = [];
        list.forEach(function (nm, i) { var n = list.length, dx = (i - (n - 1) / 2) * (opt.gap || 0.17), g = c.badge(nm, [anchor[0] + dx, anchor[1] - Math.abs(dx) * 0.3, anchor[2]], opt.s || 1); if (g) { P.items.push(g); out.push(g); } });
        if (out.length) P.fx = [anchor[0], anchor[1] + 0.05, anchor[2]];
        return out;
      },
      /** Generic text marks only (digits, %, $, OK). */
      lbl: function (text, pw, ph, col, pos, name, size) { var mm = H.label(text, { pw: pw, ph: ph, color: col || '#FFFFFF', size: size || 92, w: 256, h: Math.max(64, Math.round(256 * ph / pw)), name: name || 'mark' }); if (pos) mm.position.set(pos[0], pos[1], pos[2]); return mm; },
      /** A prop from the parts library, placed. */
      part: function (name, pos, rot, sc) { var f = PART[name]; if (!f) return null; var g = f(c); if (pos) g.position.set(pos[0], pos[1], pos[2]); if (rot) g.rotation.set(rot[0], rot[1], rot[2]); if (sc) g.scale.setScalar(sc); return g; },
      /** Item whose origin sits at its base (so acts can grow it from the floor). */
      base: function (mesh, h) { var g = c.G('item', [mesh]); mesh.position.y += h / 2; return g; },
      plinth: function (r, h, mat) { return c.C(r, r * 1.04, h || 0.05, mat || 'k', [0, (h || 0.05) / 2, 0], null, 'plinth', 56); },
      shadowless: function () {}
    };
    return c;
  }

  /* ---------------------------------------------------------------- props (parts library), each about 0.22 tall */
  var PART = {
    pen: function (c) { return c.G('pen', [c.C(0.016, 0.016, 0.2, 'k', [0, 0.13, 0], null, 'penBarrel'), c.C(0.017, 0.017, 0.05, 'au', [0, 0.25, 0], null, 'penCap'), c.K(0.016, 0.04, 'au', [0, 0.012, 0], [PI, 0, 0], 'penNib'), c.B(0.008, 0.07, 0.01, 0.003, 'au', [0.019, 0.22, 0], null, 'penClip')]); },
    pencil: function (c) { return c.G('pencil', [c.C(0.016, 0.016, 0.18, 'am', [0, 0.13, 0], null, 'pencilBody', 6), c.C(0.017, 0.017, 0.022, 's', [0, 0.23, 0], null, 'ferrule'), c.C(0.016, 0.016, 0.02, 'r', [0, 0.25, 0], null, 'eraser'), c.K(0.016, 0.04, 'cream', [0, 0.02, 0], [PI, 0, 0], 'pencilTip', 6)]); },
    stamp: function (c) { return c.G('stamp', [c.C(0.06, 0.06, 0.03, 'r', [0, 0.015, 0], null, 'stampPad'), c.C(0.05, 0.05, 0.025, 'k', [0, 0.042, 0], null, 'stampBase'), c.C(0.014, 0.018, 0.09, 'wood', [0, 0.1, 0], null, 'stampNeck'), c.S(0.036, 'wood', [0, 0.16, 0], null, 'stampKnob')]); },
    mag: function (c) { return c.G('magnifier', [c.O(0.07, 0.013, 'k', [0, 0, 0], null, 'magRim'), c.C(0.064, 0.064, 0.006, 'g', [0, 0, 0], [PI / 2, 0, 0], 'magLens'), c.Ca(0.014, 0.08, 'k', [0.08, -0.08, 0], [0, 0, PI / 4], 'magHandle')]); },
    clip: function (c) { return c.G('paperclip', [c.Tb([[0, -0.06, 0], [0, 0.06, 0], [0.02, 0.08, 0], [0.04, 0.06, 0], [0.04, -0.04, 0], [0.025, -0.055, 0], [0.012, -0.04, 0], [0.012, 0.04, 0]], 0.0045, 's', 'clipWire', 40)]); },
    pin: function (c) { return c.G('pushpin', [c.S(0.03, 'r', [0, 0.07, 0], null, 'pinHead'), c.C(0.014, 0.022, 0.03, 'r', [0, 0.04, 0], null, 'pinNeck'), c.C(0.003, 0.001, 0.04, 's', [0, 0.01, 0], null, 'pinPoint')]); },
    seal: function (c) { var s = new c.T.Shape(); for (var i = 0; i <= 96; i++) { var a = i / 96 * TAU, r = 0.5 + Math.sin(a * 12) * 0.05; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } return c.G('seal', [c.X(s, 0.13, 0.02, 'au', [0, 0, 0], null, 'sealDisc'), c.X('star', 0.06, 0.012, 'cream', [0, 0, 0.014], null, 'sealStar'), c.B(0.03, 0.08, 0.006, 0.004, 'r', [-0.02, -0.08, -0.006], [0, 0, 0.3], 'sealTailA'), c.B(0.03, 0.08, 0.006, 0.004, 'r', [0.02, -0.08, -0.006], [0, 0, -0.3], 'sealTailB')]); },
    check: function (c) { return c.G('checkBadge', [c.C(0.06, 0.06, 0.03, 'gr', [0, 0, 0], [PI / 2, 0, 0], 'checkDisc'), c.X('check', 0.07, 0.012, 'w', [0, 0, 0.018], null, 'checkMark')]); },
    cross: function (c) { return c.G('crossBadge', [c.C(0.06, 0.06, 0.03, 'r', [0, 0, 0], [PI / 2, 0, 0], 'crossDisc'), c.X('cross', 0.06, 0.012, 'w', [0, 0, 0.018], null, 'crossMark')]); },
    star: function (c) { return c.G('star', [c.X('star', 0.14, 0.04, 'au', null, null, 'starProp')]); },
    heart: function (c) { return c.G('heart', [c.X('heart', 0.13, 0.05, 'r', null, null, 'heartProp')]); },
    spark: function (c) { return c.G('sparkle', [c.X('star4', 0.12, 0.03, 'au', null, null, 'sparkle'), c.X('star4', 0.06, 0.02, 'au', [0.08, 0.07, 0], null, 'sparkleSmall')]); },
    coin: function (c) { return c.G('coin', [c.C(0.06, 0.06, 0.02, 'au', [0, 0, 0], [PI / 2, 0, 0], 'coinDisc'), c.O(0.052, 0.005, 'gs', [0, 0, 0.011], null, 'coinRim')]); },
    lock: function (c) { return c.G('lock', [c.B(0.1, 0.08, 0.04, 0.016, 'au', [0, 0.04, 0], null, 'lockBody'), c.O(0.032, 0.01, 's', [0, 0.085, 0], null, 'lockShackle', PI), c.S(0.012, 'k', [0, 0.045, 0.021], [1, 1, 0.3], 'keyhole')]); },
    key: function (c) { return c.G('key', [c.O(0.03, 0.009, 'au', [0, 0.1, 0], null, 'keyBow'), c.C(0.008, 0.008, 0.1, 'au', [0, 0.03, 0], null, 'keyShaft'), c.B(0.024, 0.012, 0.008, 0.002, 'au', [0.012, -0.004, 0], null, 'keyBit')]); },
    bulb: function (c) { return c.G('bulb', [c.S(0.05, c.lamp(0xFFD27A, 0.5, 2.2, 'bulbGlow'), [0, 0.08, 0], [1, 1.1, 1], 'bulbGlass'), c.C(0.026, 0.024, 0.04, 's', [0, 0.02, 0], null, 'bulbBase')]); },
    flag: function (c) { return c.G('flag', [c.C(0.006, 0.006, 0.24, 's', [0, 0.12, 0], null, 'flagPole'), c.B(0.1, 0.064, 0.008, 0.008, 'hi', [0.052, 0.2, 0], null, 'flagCloth'), c.S(0.01, 'au', [0, 0.245, 0], null, 'flagFinial')]); },
    ribbon: function (c) { return c.G('ribbon', [c.C(0.05, 0.05, 0.02, 'hi', [0, 0.06, 0], [PI / 2, 0, 0], 'rosette'), c.B(0.03, 0.08, 0.006, 0.004, 'hi', [-0.02, 0, -0.006], [0, 0, 0.25], 'tailA'), c.B(0.03, 0.08, 0.006, 0.004, 'hi', [0.02, 0, -0.006], [0, 0, -0.25], 'tailB')]); },
    gear: function (c) { return c.G('gear', [c.X('gear', 0.14, 0.035, 's', null, null, 'gearWheel')]); },
    cursor: function (c) { return c.G('cursor', [c.X(c.T && new c.T.Shape() && (function () { var s = new c.T.Shape(); s.moveTo(0, 0); s.lineTo(0, -0.62); s.lineTo(0.15, -0.47); s.lineTo(0.27, -0.72); s.lineTo(0.37, -0.67); s.lineTo(0.25, -0.43); s.lineTo(0.46, -0.43); s.closePath(); return s; })(), 0.16, 0.03, 'w', null, null, 'cursorArrow')]); },
    plane: function (c) { var T = c.T, s = new T.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0.2); s.lineTo(-0.1, -0.2); s.closePath(); return c.G('paperPlane', [c.X(s, 0.2, 0.01, 'p', [0, 0, 0], [PI / 2, 0, 0], 'planeWingL'), c.X(s, 0.2, 0.01, 'p', [0, 0.004, 0], [PI / 2 + 0.5, 0, 0], 'planeWingR')]); },
    headset: function (c) { return c.G('headset', [c.O(0.075, 0.012, 'k', [0, 0.06, 0], null, 'band', PI), c.C(0.03, 0.03, 0.03, 'k', [-0.078, 0.055, 0], [0, 0, PI / 2], 'cupL'), c.C(0.03, 0.03, 0.03, 'k', [0.078, 0.055, 0], [0, 0, PI / 2], 'cupR'), c.Tb([[-0.078, 0.04, 0.012], [-0.06, 0.0, 0.06], [-0.02, -0.01, 0.07]], 0.005, 'k', 'boom', 16), c.S(0.012, 'hi', [-0.02, -0.01, 0.07], null, 'micTip')]); },
    cap: function (c) { return c.G('gradCap', [c.B(0.16, 0.012, 0.16, 0.004, 'k', [0, 0.05, 0], [0, PI / 4, 0], 'board'), c.C(0.05, 0.055, 0.04, 'k', [0, 0.026, 0], null, 'skull'), c.Tb([[0, 0.058, 0], [0.06, 0.056, 0.03], [0.07, 0.0, 0.04]], 0.0035, 'au', 'tassel', 12), c.S(0.009, 'au', [0, 0.06, 0], null, 'button')]); },
    crown: function (c) { return c.G('crown', [c.X('crown', 0.12, 0.04, 'au', [0, 0.05, 0], null, 'crown'), c.S(0.01, 'r', [0, 0.04, 0.022], null, 'jewel')]); },
    hardhat: function (c) { var g = c.G('hardHat', [c.S(0.06, 'am', [0, 0, 0], [1, 0.8, 1.05], 'shell', 32, 16), c.C(0.075, 0.075, 0.008, 'am', [0, 0.0, 0.008], null, 'brim')]); g.children[0].geometry = new c.T.SphereGeometry(0.06, 32, 16, 0, TAU, 0, PI / 2); return g; },
    badge: function (c) { return c.G('badge', [c.C(0.05, 0.05, 0.016, 'au', [0, 0, 0], [PI / 2, 0, 0], 'badgeDisc'), c.X('star', 0.05, 0.01, 'cream', [0, 0, 0.012], null, 'badgeStar')]); },
    laptop: function (c) { return c.G('laptop', [c.B(0.16, 0.008, 0.1, 0.004, 's', [0, 0.004, 0], null, 'deck'), c.G('lid', [c.B(0.16, 0.1, 0.006, 0.006, 's', [0, 0.05, 0], null, 'lidShell'), c.face('dashboard' in FACE ? 'bars' : 'bars', 0.14, 0.082, [0, 0.05, 0.0035], null, false, 'laptopScreen')], [0, 0.008, -0.05], [-0.25, 0, 0])]); },
    megaphone: function (c) { return c.G('megaphone', [c.C(0.02, 0.055, 0.12, 'b', [0, 0, 0], [0, 0, -PI / 2], 'horn', 32), c.C(0.056, 0.056, 0.008, 'w', [0.062, 0, 0], [0, 0, -PI / 2], 'mouth'), c.B(0.02, 0.05, 0.02, 0.006, 'k', [-0.03, -0.035, 0], null, 'grip')]); },
    mic: function (c) { return c.G('mic', [c.Ca(0.026, 0.04, 's', [0, 0.11, 0], null, 'micHead'), c.C(0.014, 0.012, 0.08, 'k', [0, 0.04, 0], null, 'micHandle')]); },
    trophy: function (c) { return c.G('trophy', [c.L([0, 0, 0.04, 0, 0.04, 0.012, 0.012, 0.03, 0.01, 0.06, 0.05, 0.08, 0.055, 0.14, 0, 0.14], 'au', [0, 0, 0], 'cup', 40), c.O(0.025, 0.006, 'au', [0.055, 0.11, 0], [0, 0, -0.2], 'handleR', PI), c.O(0.025, 0.006, 'au', [-0.055, 0.11, 0], [0, PI, -0.2], 'handleL', PI)]); },
    gem: function (c) { return c.G('gem', [new c.T.Mesh(new c.T.OctahedronGeometry(0.06, 0), c.gl(0x8FD7FF, { roughness: 0.05, transmission: 0.6, thickness: 0.4, ior: 1.8 }, 'gem'))]); },
    cube: function (c) { return c.G('cube', [c.B(0.08, 0.08, 0.08, 0.016, 'hi', [0, 0.04, 0], null, 'cube')]); },
    doc: function (c) { return c.G('doc', [c.B(0.1, 0.13, 0.006, 0.008, 'p', [0, 0.065, 0], null, 'docSheet'), c.face('lines', 0.086, 0.114, [0, 0.065, 0.0036], null, true, 'docFace')]); },
    light: function (c) { return c.G('lightOrb', [c.S(0.05, c.lamp(0xFFE3A3, 0.8, 2.4, 'orb'), [0, 0, 0], null, 'lightOrb')]); },
    plant: function (c) { return c.G('plant', [c.L([0, 0, 0.04, 0, 0.05, 0.06, 0.054, 0.065, 0, 0.065], 'cream', [0, 0, 0], 'pot', 32), c.X('leaf', 0.08, 0.008, 'leaf', [-0.02, 0.1, 0], [0, 0, 0.5], 'leafA'), c.X('leaf', 0.09, 0.008, 'leaf', [0.022, 0.11, 0.004], [0, 0, -0.45], 'leafB'), c.X('leaf', 0.07, 0.008, 'leaf', [0, 0.12, -0.01], [0.2, 0, 0], 'leafC')]); },
    cup: function (c) { return c.G('cup', [c.L([0, 0, 0.034, 0, 0.04, 0.08, 0.036, 0.08, 0.03, 0.006, 0, 0.006], 'cream', [0, 0, 0], 'mugBody', 32), c.O(0.022, 0.006, 'cream', [0.042, 0.042, 0], null, 'mugHandle', PI * 1.3), c.C(0.034, 0.034, 0.004, 'wood', [0, 0.068, 0], null, 'coffee')]); },
    glasses: function (c) { return c.G('glasses', [c.O(0.024, 0.005, 'k', [-0.03, 0, 0], null, 'lensL'), c.O(0.024, 0.005, 'k', [0.03, 0, 0], null, 'lensR'), c.B(0.014, 0.004, 0.004, 0.001, 'k', [0, 0.006, 0], null, 'bridge')]); },
    tie: function (c) { return c.G('tie', [c.X(c.T ? (function () { var s = new c.T.Shape(); s.moveTo(-0.1, 0.5); s.lineTo(0.1, 0.5); s.lineTo(0.06, 0.36); s.lineTo(0.16, -0.36); s.lineTo(0, -0.5); s.lineTo(-0.16, -0.36); s.lineTo(-0.06, 0.36); s.closePath(); return s; })() : 'diamond', 0.1, 0.01, 'hi', null, null, 'tie')]); },
    rocket: function (c) { return c.G('miniRocket', [c.L([0, 0, 0.026, 0.01, 0.03, 0.06, 0.02, 0.1, 0, 0.13], 'w', [0, 0.02, 0], 'body', 32), c.S(0.011, 'bl', [0, 0.085, 0.024], [1, 1, 0.4], 'window'), c.X('tri', 0.04, 0.008, 'b', [0.03, 0.03, 0], null, 'finR'), c.X('tri', 0.04, 0.008, 'b', [-0.03, 0.03, 0], null, 'finL')]); },
    question: function (c) { return c.G('question', [c.O(0.04, 0.012, 'hi', [0, 0.09, 0], [0, 0, -0.5], 'hook', PI * 1.4), c.Ca(0.012, 0.02, 'hi', [0, 0.04, 0], null, 'stem'), c.S(0.014, 'hi', [0, 0.0, 0], null, 'dot')]); },
    bang: function (c) { return c.G('exclamation', [c.Ca(0.016, 0.06, 'r', [0, 0.07, 0], null, 'bar'), c.S(0.016, 'r', [0, 0.0, 0], null, 'dot')]); },
    dots: function (c) { var g = c.G('dots', [c.S(0.018, 'w', [-0.05, 0, 0], null, 'dotA'), c.S(0.018, 'w', [0, 0, 0], null, 'dotB'), c.S(0.018, 'w', [0.05, 0, 0], null, 'dotC')]); return g; },
    smile: function (c) { return c.G('smiley', [c.C(0.07, 0.07, 0.02, 'au', [0, 0, 0], [PI / 2, 0, 0], 'face'), c.S(0.01, 'k', [-0.024, 0.016, 0.012], [1, 1.3, 0.4], 'eyeL'), c.S(0.01, 'k', [0.024, 0.016, 0.012], [1, 1.3, 0.4], 'eyeR'), c.O(0.03, 0.006, 'k', [0, -0.002, 0.012], [0, 0, PI * 1.15], 'mouth', PI * 0.7)]); },
    number: function (c) { return c.G('number', [c.lbl(String(c.o.n || 1), 0.12, 0.12, '#FFFFFF', [0, 0, 0], 'numberMark', 160)]); },
    clock: function (c) { return c.G('clockFace', [c.C(0.06, 0.06, 0.02, 'w', [0, 0, 0], [PI / 2, 0, 0], 'clockDisc'), c.O(0.06, 0.006, 'b', [0, 0, 0], null, 'clockRim'), c.B(0.006, 0.04, 0.004, 0.002, 'k', [0, 0.016, 0.012], null, 'hourHand'), c.B(0.03, 0.005, 0.004, 0.002, 'k', [0.012, 0, 0.013], null, 'minuteHand')]); }
  };
  FG.parts = Object.keys(PART);

  /* ---------------------------------------------------------------- the act library (pure functions of p) */
  function sq(o, s) { var k = 1 / Math.sqrt(s); o.scale.x *= k; o.scale.y *= s; o.scale.z *= k; }
  function glowAll(P, v) { P.lamps.forEach(function (L) { L.m.emissiveIntensity = L.k0 + (L.k1 - L.k0) * Math.max(0, Math.min(1.2, v)); }); }
  function reset(P) {
    P.lamps.forEach(function (L) { L.m.emissiveIntensity = L.k0; });
    if (P.draw) P.draw.geometry.setDrawRange(0, Infinity);
  }
  function stampY(p, dy) { if (p < 0.2) return 0.1 * E.out(seg(p, 0.04, 0.2)); if (p < 0.36) { var k = E.in(seg(p, 0.2, 0.36)); return 0.1 * (1 - k) - dy * k; } if (p < 0.5) return -dy; return -dy * (1 - E.io(seg(p, 0.5, 0.72))); }
  function seqIn(p, i, n, a0, span, d) { var a = a0 + i * d; return p < 0.1 ? 1 - E.in(seg(p, 0, 0.1)) : E.back(seg(p, a, a + span), 1.8); }
  var ACT = {
    hop: function (p, P, K) { var g = P.main, a = bump(p, 0, 0.14), air = seg(p, 0.14, 0.42), y = 0.14 * Math.sin(air * PI), land = bump(p, 0.4, 0.52);
      g.position.y += y; sq(g, 1 - a * 0.12 + (air > 0 && air < 1 ? 0.06 : 0) - land * 0.14 + wob(p, 0.52, 0.86, 2) * 0.05);
      glowAll(P, bump(p, 0.4, 0.86)); K.shadowAt(y); K.ringAt(seg(p, 0.42, 0.82), 0.55); K.sparkAt(p, 0.43, P.fx); K.haloAt(bump(p, 0.42, 0.8) * 0.35, P.fx); },
    pop: function (p, P, K) { var it = P.items, n = it.length; if (!n) return ACT.hop(p, P, K); var d = Math.min(0.08, 0.36 / n);
      it.forEach(function (o, i) { var k = seqIn(p, i, n, 0.12, 0.2, d); o.scale.multiplyScalar(Math.max(0.001, k)); o.visible = o.visible && k > 0.003; });
      var end = 0.12 + (n - 1) * d + 0.16; glowAll(P, bump(p, end - 0.1, 0.9)); K.sparkAt(p, end, P.fx); K.ringAt(seg(p, end, 0.9), 0.5, true, P.fx); K.haloAt(bump(p, end - 0.08, 0.9) * 0.45, P.fx); },
    grow: function (p, P, K) { var it = P.items, n = it.length; if (!n) return ACT.hop(p, P, K); var d = Math.min(0.07, 0.3 / n);
      it.forEach(function (o, i) { var a = 0.12 + i * d, k = p < 0.1 ? 1 - 0.95 * E.in(seg(p, 0, 0.1)) : 0.05 + 0.95 * E.back(seg(p, a, a + 0.24), 1.5); o.scale[P.growAx || 'y'] *= Math.max(0.02, k); });
      var at = 0.12 + (n - 1) * d + 0.2; glowAll(P, bump(p, at - 0.06, 0.92)); K.sparkAt(p, at, P.hiAt || P.fx); K.haloAt(bump(p, at - 0.05, 0.88) * 0.6, P.hiAt || P.fx); K.ringAt(seg(p, at, 0.86), 0.6); },
    light: function (p, P, K) { var L = P.lamps, n = L.length; if (!n) return ACT.pop(p, P, K); var d = Math.min(0.08, 0.4 / n);
      L.forEach(function (l, i) { var a = 0.12 + i * d, on = seg(p, a, a + 0.06) * (1 - 0.7 * seg(p, 0.86, 1)); l.m.emissiveIntensity = l.k0 + (l.k1 - l.k0) * on * (1 + 0.3 * bump(p, a + 0.04, a + 0.18)); });
      var end = 0.12 + (n - 1) * d + 0.06; K.haloAt(bump(p, end - 0.05, 0.94) * 0.6, P.fx); K.sparkAt(p, end, P.fx); K.ringAt(seg(p, end, 0.86), 0.5, true, P.fx); if (P.items.length) P.items.forEach(function (o, i) { o.position.y += 0.02 * bump(p, 0.12 + i * d, 0.12 + i * d + 0.14); }); },
    glow: function (p, P, K) { var on = seg(p, 0.12, 0.2) * (1 - 0.7 * bump(p, 0.22, 0.27)) * (1 - 0.5 * bump(p, 0.3, 0.34)) * (1 - 0.65 * seg(p, 0.84, 1)); glowAll(P, on);
      if (P.main) sq(P.main, 1 - 0.05 * bump(p, 0.04, 0.12) + 0.04 * bump(p, 0.34, 0.46)); K.haloAt(on * 0.85, P.fx); K.sparkAt(p, 0.36, P.fx); K.ringAt(seg(p, 0.36, 0.8), 0.5, true, P.fx); },
    tick: function (p, P, K) { var it = P.marks || P.items, n = it.length; if (!n) return ACT.stamp(p, P, K); var d = Math.min(0.1, 0.42 / n);
      it.forEach(function (o, i) { var k = seqIn(p, i, n, 0.14, 0.12, d); o.scale.multiplyScalar(Math.max(0.001, k)); o.visible = o.visible && k > 0.003; });
      var end = 0.14 + (n - 1) * d + 0.1; if (P.tool) { var f = Math.min(n - 1, Math.max(0, Math.floor((p - 0.14) / d))), tgt = it[f]; P.tool.position.y += 0.03 * Math.abs(Math.sin((p - 0.14) / d * PI)) * (p > 0.14 && p < end ? 1 : 0); if (tgt && p > 0.12 && p < end + 0.06) { P.tool.position.x += (tgt.position.x - P.tool.position.x) * 0.0 + (P.toolDX || 0) * 0; } }
      glowAll(P, bump(p, end - 0.06, 0.9)); K.ringAt(seg(p, end, 0.86), 0.5, true, P.fx); K.sparkAt(p, end, P.fx); K.haloAt(bump(p, end - 0.04, 0.9) * 0.5, P.fx); if (P.main) sq(P.main, 1 - 0.05 * bump(p, end - 0.02, end + 0.08)); },
    open: function (p, P, K) { var lid = P.lid, ax = P.lidAxis || 'x', ang = P.lidAngle == null ? -1.9 : P.lidAngle;
      var rattle = wob(p, 0.02, 0.16, 5) * 0.05, op = E.back(seg(p, 0.18, 0.38), 1.6) * (1 - E.in(seg(p, 0.78, 0.94)));
      if (lid) lid.rotation[ax] += ang * op + rattle; if (P.door) P.door.rotation.y += (P.doorAngle || -1.6) * op;
      if (P.main) { P.main.rotation.z += rattle * 0.4; sq(P.main, 1 - 0.06 * bump(p, 0.92, 1) - 0.04 * bump(p, 0.16, 0.24)); }
      var r = P.rise; if (r) { var up = E.back(seg(p, 0.28, 0.5), 1.4) * (1 - E.io(seg(p, 0.7, 0.86))); r.position.y += (P.riseBy == null ? 0.2 : P.riseBy) * up; r.visible = P.riseRest || up > 0.02; r.rotation.y += up * (P.riseSpin == null ? PI * 0.6 : P.riseSpin); if (!P.riseRest) r.scale.multiplyScalar(Math.max(0.01, Math.min(1, up * 1.4))); }
      glowAll(P, bump(p, 0.26, 0.86)); K.haloAt(bump(p, 0.26, 0.86) * 0.75, P.riseAt || P.fx); K.sparkAt(p, 0.38, P.riseAt || P.fx); K.ringAt(seg(p, 0.38, 0.8), 0.55); },
    stamp: function (p, P, K) { var tl = P.tool, dy = P.toolDrop == null ? 0.12 : P.toolDrop; if (tl) tl.position[P.toolAx || 'y'] += stampY(p, dy);
      if (P.mark) { var mk = P.mark, show = p < 0.02 || p >= 0.36; mk.visible = mk.visible && show; if (show && p >= 0.36) mk.scale.multiplyScalar(Math.max(0.01, E.back(seg(p, 0.36, 0.48), 2.2))); }
      if (P.main && P.main !== tl) sq(P.main, 1 - 0.08 * bump(p, 0.34, 0.46)); glowAll(P, bump(p, 0.36, 0.86));
      K.ringAt(seg(p, 0.36, 0.78), 0.6); K.sparkAt(p, 0.36, P.hitAt || P.fx); K.haloAt(bump(p, 0.36, 0.8) * 0.5, P.hitAt || P.fx); K.puffAt(p, 0.34); },
    draw: function (p, P, K) { var g = P.draw; if (!g) return ACT.hop(p, P, K); var cnt = g.geometry.index ? g.geometry.index.count : g.geometry.attributes.position.count, k = p < 0.08 ? 1 - seg(p, 0, 0.08) : E.io(seg(p, 0.12, 0.62));
      g.geometry.setDrawRange(0, Math.floor(cnt * k / 6) * 6); g.visible = g.visible && k > 0.01;
      if (P.pen && P.curve) { var a = P.curve.getPointAt(Math.max(0.0001, Math.min(1, k))), b = P.curve.getPointAt(1); P.pen.position.x += a.x - b.x; P.pen.position.y += a.y - b.y + 0.03 * bump(p, 0.62, 0.8) + 0.02 * bump(p, 0.02, 0.12); P.pen.position.z += a.z - b.z; }
      glowAll(P, bump(p, 0.6, 0.92)); K.sparkAt(p, 0.62, P.fx); K.ringAt(seg(p, 0.62, 0.9), 0.45, true, P.fx); K.haloAt(bump(p, 0.58, 0.92) * 0.45, P.fx); },
    sweep: function (p, P, K) { var nd = P.needle; if (!nd) return ACT.hop(p, P, K); var r = P.nRest == null ? 0.55 : P.nRest, to = P.nTo == null ? 1 : P.nTo;
      // Drops to zero, sweeps up to the reading (P.nTo, default full) with an overshoot and a tremble, then eases back to rest.
      var v = p < 0.14 ? r * (1 - E.io(seg(p, 0, 0.14))) : p < 0.84 ? to * E.back(seg(p, 0.16, 0.46), 1.2) + wob(p, 0.46, 0.7, 6) * 0.04 : to + (r - to) * E.io(seg(p, 0.84, 1));
      nd.rotation[P.nAx || 'z'] += (P.n1 - P.n0) * (v - r); glowAll(P, Math.max(0, (v - 0.7) / 0.3));
      K.haloAt(bump(p, 0.4, 0.86) * 0.55, P.fx); K.sparkAt(p, 0.46, P.fx); K.ringAt(seg(p, 0.46, 0.84), 0.5, true, P.fx); },
    fill: function (p, P, K) { var r = P.fRest || 0.6, v = p < 0.12 ? r + (0.08 - r) * E.io(seg(p, 0, 0.12)) : p < 0.84 ? 0.08 + 0.92 * E.back(seg(p, 0.14, 0.52), 1.3) : 1 - (1 - r) * E.io(seg(p, 0.84, 1));
      (P.liquid || []).forEach(function (o) { o.scale[P.fAx || 'y'] *= Math.max(0.02, v / r); });
      (P.bubbles || []).forEach(function (b, i) { var k = (p * 2.2 + i * 0.37) % 1; b.position.y += k * (P.bubbleRise || 0.18); b.scale.multiplyScalar(0.3 + 0.7 * Math.sin(k * PI)); b.visible = b.visible && p > 0.1 && p < 0.9; });
      glowAll(P, bump(p, 0.4, 0.88)); K.haloAt(bump(p, 0.44, 0.86) * 0.5, P.fx); K.sparkAt(p, 0.52, P.fx); K.ringAt(seg(p, 0.52, 0.86), 0.5); },
    slide: function (p, P, K) { var s = P.slider; if (!s) return ACT.hop(p, P, K); var k = E.back(seg(p, 0.14, 0.38), 1.6) * (1 - E.io(seg(p, 0.76, 0.94))) - 0.08 * bump(p, 0, 0.14);
      s.position[P.sAx || 'x'] += (P.sBy == null ? 0.2 : P.sBy) * k; glowAll(P, seg(p, 0.36, 0.42) * (1 - seg(p, 0.74, 0.8)));
      K.ringAt(seg(p, 0.38, 0.8), 0.45, true, P.fx); K.sparkAt(p, 0.38, P.fx); K.haloAt(bump(p, 0.36, 0.78) * 0.4, P.fx); },
    travel: function (p, P, K) { var tr = P.traveler, path = P.path; if (!tr || !path || path.length < 2) return ACT.hop(p, P, K);
      var n = path.length - 1, k = E.io(seg(p, 0.1, 0.76)), f = k * n, i = Math.min(n - 1, Math.floor(f)), u = f - i, a = path[i], b = path[i + 1], hh = P.hopH == null ? 0.05 : P.hopH;
      if (p > 0.94) { a = b = path[0]; u = 0; }
      tr.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + hh * Math.sin(u * PI), a[2] + (b[2] - a[2]) * u);
      var s = p < 0.88 ? 1 : p < 0.94 ? 1 - seg(p, 0.88, 0.94) : seg(p, 0.94, 1); tr.scale.multiplyScalar(Math.max(0.01, s));
      P.lamps.forEach(function (L, j) { L.m.emissiveIntensity = L.k0 + (L.k1 - L.k0) * (p < 0.9 && f >= j * (n / Math.max(1, P.lamps.length - 1)) - 0.02 ? 1 : 0); });
      var e = path[n]; K.ringAt(seg(p, 0.76, 0.95), 0.5, true, e); K.sparkAt(p, 0.76, e); K.haloAt(bump(p, 0.7, 0.96) * 0.5, e); },
    launch: function (p, P, K) { var g = P.main, a = bump(p, 0, 0.16), up = E.in(seg(p, 0.16, 0.42)), down = E.out(seg(p, 0.56, 0.8)), y = p < 0.42 ? up * 1.3 : p < 0.56 ? 1.3 : 1.3 * (1 - down);
      g.position.y += y; sq(g, 1 - a * 0.12 + (p > 0.16 && p < 0.42 ? 0.16 * up : 0) + (p > 0.56 && p < 0.78 ? 0.08 : 0) - 0.14 * bump(p, 0.78, 0.9));
      glowAll(P, seg(p, 0.1, 0.18) * (1 - seg(p, 0.5, 0.6)) + bump(p, 0.6, 0.8) * 0.6); K.puffAt(p, 0.16); K.shadowAt(Math.min(1, y)); K.ringAt(seg(p, 0.8, 0.99), 0.6); K.sparkAt(p, 0.17, [0, 0.04, 0]); },
    drive: function (p, P, K) { var g = P.main, out = E.in(seg(p, 0.1, 0.3)), inn = seg(p, 0.34, 0.62), x = p < 0.1 ? -0.03 * bump(p, 0, 0.1) : p < 0.32 ? 1.2 * out : -1.2 * (1 - E.back(inn, 1.2));
      g.position.x += x; g.rotation.z += -0.05 * bump(p, 0.1, 0.3) + 0.05 * bump(p, 0.58, 0.7); (P.wheels || []).forEach(function (w) { w.rotation[P.wAx || 'z'] -= x / (P.wR || 0.05); });
      glowAll(P, bump(p, 0.3, 0.8)); K.ringAt(seg(p, 0.62, 0.92), 0.55); K.puffAt(p, 0.58); K.sparkAt(p, 0.62, P.fx); },
    rain: function (p, P, K) { var it = P.items, n = it.length; if (!n) return ACT.hop(p, P, K); var d = Math.min(0.06, 0.42 / n), hh = P.rainH || 0.5;
      it.forEach(function (o, i) { var a = 0.1 + i * d, k = seg(p, a, a + 0.22), s = p < 0.04 ? 1 : p < 0.08 ? 1 - seg(p, 0.04, 0.08) : k > 0 ? 1 : 0; if (p >= 0.08) { o.position.y += (1 - E.bounce(k)) * hh; o.rotation.y += (1 - k) * 2.5; } o.scale.multiplyScalar(Math.max(0.001, s)); o.visible = o.visible && s > 0.003; });
      var end = 0.1 + (n - 1) * d + 0.22; glowAll(P, bump(p, end - 0.1, 0.94)); K.sparkAt(p, end, P.fx); K.ringAt(seg(p, end, 0.95), 0.6); K.haloAt(bump(p, end - 0.08, 0.95) * 0.45, P.fx); },
    float: function (p, P, K) { var g = P.main, s = Math.sin(p * TAU), lift = 0.05 * bump(p, 0, 1); g.position.y += lift + 0.022 * s; g.rotation.z += 0.06 * Math.sin(p * TAU + 1); g.rotation.y += 0.35 * Math.sin(p * PI);
      glowAll(P, bump(p, 0.2, 0.9)); K.shadowAt(lift); K.haloAt(0.25 + 0.35 * bump(p, 0.2, 0.8), P.fx); K.sparkAt(p, 0.5, P.fx); },
    spin: function (p, P, K) { var g = P.spinT || P.main; g.rotation.y += -0.35 * bump(p, 0, 0.14) + TAU * E.back(seg(p, 0.14, 0.6), 1.2); var y = 0.04 * bump(p, 0.14, 0.6); P.main.position.y += y;
      glowAll(P, bump(p, 0.3, 0.86)); K.shadowAt(y); K.haloAt(bump(p, 0.3, 0.8) * 0.5, P.fx); K.sparkAt(p, 0.5, P.fx); K.ringAt(seg(p, 0.5, 0.86), 0.5); },
    flip: function (p, P, K) { var g = P.main, air = seg(p, 0.14, 0.5), y = 0.16 * Math.sin(air * PI); g.position.y += y; g.rotation.y += -0.3 * bump(p, 0, 0.14) + TAU * E.out(air); sq(g, 1 - 0.1 * bump(p, 0, 0.14) - 0.12 * bump(p, 0.48, 0.58));
      glowAll(P, bump(p, 0.4, 0.9)); K.shadowAt(y); K.sparkAt(p, 0.5, P.fx); K.ringAt(seg(p, 0.5, 0.86), 0.55); K.haloAt(bump(p, 0.44, 0.86) * 0.5, P.fx); },
    beat: function (p, P, K) { var g = P.main, s = 1 - 0.05 * bump(p, 0.04, 0.16) + 0.14 * bump(p, 0.18, 0.3) + 0.2 * bump(p, 0.33, 0.5) + 0.04 * wob(p, 0.5, 0.8, 3); g.scale.multiplyScalar(s);
      glowAll(P, bump(p, 0.3, 0.84)); K.haloAt(bump(p, 0.32, 0.82) * 0.75, P.fx); K.ringAt(seg(p, 0.36, 0.82), 0.6, true, P.fx); K.sparkAt(p, 0.36, P.fx); },
    shake: function (p, P, K) { var g = P.main, w = wob(p, 0.16, 0.66, 6); g.rotation.z += w * 0.16; g.position.x += w * 0.025; sq(g, 1 - 0.06 * bump(p, 0.08, 0.16));
      glowAll(P, bump(p, 0.16, 0.72)); K.ringAt(seg(p, 0.2, 0.7), 0.5, true, P.fx); K.haloAt(bump(p, 0.16, 0.7) * 0.5, P.fx); K.sparkAt(p, 0.4, P.fx); },
    swing: function (p, P, K) { var s = P.swing || P.main; s.rotation[P.swAx || 'z'] += -0.12 * bump(p, 0, 0.14) + wob(p, 0.14, 0.9, 5) * (P.swAmp || 0.45);
      glowAll(P, bump(p, 0.14, 0.72)); K.ringAt(seg(p, 0.16, 0.66), 0.5, true, P.fx); K.haloAt(bump(p, 0.14, 0.7) * 0.5, P.fx); K.sparkAt(p, 0.2, P.fx); },
    orbit: function (p, P, K) { (P.orbiters || []).forEach(function (o, i) { o.rotation.y += TAU * E.io(seg(p, 0.08, 0.88)) * (i % 2 ? -1 : 1); }); P.main.position.y += 0.02 * Math.sin(p * TAU);
      glowAll(P, bump(p, 0.2, 0.9)); K.haloAt(0.25 + 0.45 * bump(p, 0.2, 0.9), P.fx); K.sparkAt(p, 0.45, P.fx); K.ringAt(seg(p, 0.45, 0.85), 0.6); },
    scan: function (p, P, K) { var tl = P.tool, a = P.scanA == null ? -0.16 : P.scanA, b = P.scanB == null ? 0.16 : P.scanB, k = E.io(seg(p, 0.1, 0.56)), back = E.io(seg(p, 0.76, 0.96)), at = p < 0.76 ? a + (b - a) * k : b + (a - b) * back;
      if (p < 0.1) at = a * E.io(seg(p, 0, 0.1)) + (P.scanRest || 0) * (1 - E.io(seg(p, 0, 0.1))); if (p > 0.96) at = (P.scanRest || 0) + (a - (P.scanRest || 0)) * (1 - seg(p, 0.96, 1));
      if (tl) tl.position[P.scanAx || 'x'] += at - (P.scanRest || 0);
      P.lamps.forEach(function (L, j) { var t0 = 0.1 + 0.46 * (j + 0.5) / P.lamps.length; L.m.emissiveIntensity = L.k0 + (L.k1 - L.k0) * (p > t0 && p < 0.9 ? 1 : 0); });
      K.ringAt(seg(p, 0.58, 0.86), 0.45, true, P.fx); K.sparkAt(p, 0.58, P.fx); K.haloAt(bump(p, 0.54, 0.86) * 0.5, P.fx); },
    burst: function (p, P, K) { var g = P.main, sw = seg(p, 0.06, 0.32), s = p < 0.32 ? 1 + 0.14 * E.in(sw) : p < 0.38 ? 1.14 - 0.48 * E.out(seg(p, 0.32, 0.38)) : 0.66 + 0.34 * E.back(seg(p, 0.4, 0.66), 1.8);
      g.scale.multiplyScalar(s); g.rotation.z += Math.sin(p * 120) * 0.012 * sw * (p < 0.32 ? 1 : 0); glowAll(P, bump(p, 0.28, 0.7)); K.confettiAt(p, 0.34); K.ringAt(seg(p, 0.34, 0.74), 0.7, true, P.fx); K.haloAt(bump(p, 0.3, 0.6), P.fx); },
    type: function (p, P, K) { var k = seg(p, 0.06, 0.66); P.items.forEach(function (o, i) { o.position.y += 0.03 * Math.max(0, Math.sin((k * 3 - i * 0.22) * TAU)) * (k > 0 && k < 1 ? 1 : 0); });
      sq(P.main, 1 + 0.08 * bump(p, 0.68, 0.8)); glowAll(P, bump(p, 0.66, 0.96)); K.sparkAt(p, 0.72, P.fx); K.ringAt(seg(p, 0.72, 0.95), 0.45, true, P.fx); K.haloAt(bump(p, 0.66, 0.95) * 0.45, P.fx); },
    /** Items hop one after another (a team waving, keys rippling); nothing disappears. */
    wave: function (p, P, K) { var it = P.items, n = it.length; if (!n) return ACT.hop(p, P, K); var d = Math.min(0.09, 0.42 / n);
      it.forEach(function (o, i) { var a = 0.12 + i * d, b = bump(p, a, a + 0.2); o.position.y += 0.07 * b; sq(o, 1 - 0.1 * bump(p, a - 0.05, a) + 0.06 * b - 0.08 * bump(p, a + 0.18, a + 0.26)); });
      var end = 0.12 + (n - 1) * d + 0.2; glowAll(P, bump(p, end - 0.12, 0.92)); K.sparkAt(p, end, P.fx); K.ringAt(seg(p, end - 0.04, 0.9), 0.6); K.haloAt(bump(p, end - 0.1, 0.92) * 0.45, P.fx); },
    /** The form animates itself in P.custom; only the shared reactions run here. */
    none: function () {},
    /** A press: a tiny lift, a firm press at 0.34, hold, release with a little overshoot. P.cursor (optional) taps. */
    press: function (p, P, K) { var tl = P.tool, dy = P.toolDrop == null ? 0.03 : P.toolDrop, ax = P.toolAx || 'y';
      var v = 0.006 * bump(p, 0.04, 0.2) - dy * E.in(seg(p, 0.2, 0.34)) * (1 - E.back(seg(p, 0.56, 0.74), 2)); if (tl) tl.position[ax] += v;
      if (P.cursor) { var cu = P.cursor, lift = 0.06 * bump(p, 0.02, 0.34) * (p < 0.3 ? 1 : 1 - seg(p, 0.3, 0.34)); cu.position.y += lift; cu.position.z += lift * 0.6; sq(cu, 1 - 0.1 * bump(p, 0.32, 0.42)); }
      glowAll(P, seg(p, 0.32, 0.36) * (1 - seg(p, 0.86, 1))); K.ringAt(seg(p, 0.34, 0.78), 0.55, P.ringFace, P.hitAt || P.fx); K.sparkAt(p, 0.34, P.hitAt || P.fx); K.haloAt(bump(p, 0.32, 0.86) * 0.55, P.hitAt || P.fx); },
    /** Enters: leaves its rest spot (shrinking) and comes back in along P.sAx with a springy overshoot. */
    enter: function (p, P, K) { var s = P.slider || P.main, ax = P.sAx || 'y', by = P.sBy == null ? 0.25 : P.sBy;
      var k = p < 0.13 ? E.in(seg(p, 0.02, 0.12)) : 1 - E.back(seg(p, 0.16, 0.38), 1.7); s.position[ax] += by * k;
      var sc = p < 0.13 ? 1 - 0.9 * E.in(seg(p, 0.04, 0.12)) : 0.1 + 0.9 * E.out(seg(p, 0.14, 0.26)); s.scale.multiplyScalar(Math.max(0.01, sc));
      glowAll(P, bump(p, 0.34, 0.9)); K.ringAt(seg(p, 0.38, 0.8), 0.5, true, P.fx); K.sparkAt(p, 0.38, P.fx); K.haloAt(bump(p, 0.34, 0.8) * 0.45, P.fx); },
    roll: function (p, P, K) { var g = P.main, air = seg(p, 0.14, 0.46), y = 0.22 * Math.sin(air * PI); g.position.y += y; g.rotation.x += TAU * E.out(air); g.rotation.z += -TAU * E.out(seg(p, 0.14, 0.5));
      sq(g, 1 - 0.1 * bump(p, 0, 0.14) - 0.12 * bump(p, 0.44, 0.54)); K.shadowAt(y); K.ringAt(seg(p, 0.46, 0.84), 0.55); K.sparkAt(p, 0.47, P.fx); K.haloAt(bump(p, 0.44, 0.84) * 0.4, P.fx); }
  };
  FG.acts = Object.keys(ACT);

  /* ---------------------------------------------------------------- rows → Sheroo3D families */
  var TEAM_CODE = { product: 'pd', marketing: 'mk', data: 'dg', training: 'te', comms: 'ic', success: 'cs' };
  var SIG = { green: 1, red: 1, amber: 1, blue: 1, gold: 1 };
  var TRENDS = { up: 1, down: 1, peak: 1, flat: 1, mixed: 1, sorted: 1 };
  // Search help: words a writer might use for the same idea (merged into each model's tags).
  var SYN = { heart: 'love care like favourite', star: 'rating review favourite best', check: 'done approved complete success pass', cross: 'fail error wrong reject', bolt: 'fast speed power energy instant',
    coin: 'money revenue price pay cost', chart: 'metrics analytics data report', pawn: 'people person user customer employee team', bubble: 'chat message conversation talk', mail: 'email newsletter message send',
    lock: 'secure security private safe', shield: 'secure protect safe trust', gear: 'settings automation process', path: 'journey roadmap progress steps', net: 'network connect integration system',
    award: 'win best prize recognition', party: 'celebrate celebration launch milestone', meter: 'measure score level', box: 'package delivery storage', doc: 'document file paper report' };
  /** Row options. Each token fills one slot: signal colour, trend, count, then face, symbol (shape) or prop, in that
   *  order of preference. Prefixes force a slot: @face, #shape, +prop. Any other word is a free style flag in o.w. */
  function parseOpts(s) {
    var o = { props: [], k: [], w: {} }; (s ? String(s).split('.') : []).forEach(function (t) {
      if (!t) return; var c0 = t.charAt(0), b = t.slice(1);
      if (c0 === '+' && PART[b]) { o.props.push(b); o.k.push(b); return; }
      if (c0 === '#' && SHAPE[b]) { o.shape = b; o.k.push(b); return; }
      if (c0 === '@' && FACE[b]) { o.face = b; o.k.push(b); return; }
      o.k.push(t);
      if (SIG[t]) o.sig = t; else if (TRENDS[t]) o.trend = t; else if (/^\d+$/.test(t)) o.n = +t;
      else if (FACE[t] && !o.face) o.face = t; else if (SHAPE[t] && !o.shape) o.shape = t; else if (PART[t]) o.props.push(t); else o.w[t] = 1;
    }); return o;
  }
  var registered = {}, usedIds = {};
  FG.count = 0; FG.byTeam = {};
  function make(def, m, K, fin) {
    var D3 = W.Sheroo3D, H = D3.kit, A = FG.arch[def.arch], spec = A && A.forms[def.form];
    var c = ctx(H, m, K, fin, def.o, def), root;
    try { root = spec.b(c, def.o, c.P); } catch (e) { console.warn('[Sheroo forge] ' + def.id + ' failed to build', e); c.P.items = []; c.P.lamps.length = 0; root = c.G('fallback', [c.B(0.3, 0.3, 0.3, 0.06, 'b', [0, 0.15, 0])]); }
    var P = c.P, top = c.G(def.id.replace(/\./g, '-'), [root]);
    P.root = top; P.main = P.main || root; P.fx = P.fx || [0, 0.32, 0.1]; P.act = def.act || P.act0 || spec.act || A.act || 'hop';
    return P;
  }
  function perform(def, p, P, K, t) {
    reset(P); (ACT[P.act] || ACT.hop)(p, P, K, t);
    if (P.spinners) P.spinners.forEach(function (s) { s[0].rotation[s[1] || 'y'] += (s[2] || 1) * TAU * E.io(seg(p, 0.08, 0.92)); });
    if (P.custom) P.custom(p, P, K, t);
  }
  function register(team, groups) {
    var D3 = W.Sheroo3D, defs = [];
    Object.keys(groups).forEach(function (spec) {
      var ap = spec.split('.'), arch = ap[0], form = ap[1], A = FG.arch[arch];
      if (!A || !A.forms[form]) { console.warn('[Sheroo forge] unknown form ' + spec); return; }
      String(groups[spec]).split('|').forEach(function (row) {
        row = row.trim(); if (!row) return; var f = row.split('/');
        if (f.length === 2) f = [f[0], '', f[1]];   // "Name/Verb" (no options) is allowed
        var name = f[0].trim(), va = (f[2] || 'Performs').split('!');
        var o = parseOpts(f[1]); if (o.sig == null && A.forms[form].sig) o.sig = A.forms[form].sig;
        // No dots in family ids: combo ids are family.finish.performance.
        var base = 'fg-' + TEAM_CODE[team] + '-' + slug(name), id = base, k = 2; while (usedIds[id]) id = base + '-' + (k++); usedIds[id] = 1;
        var tags = [name, arch, form, (A.tags || ''), (A.forms[form].tags || ''), o.k.join(' '), SYN[arch] || '', o.shape && SYN[o.shape] || '', va[0]].join(' ').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        FG.formOf[id] = arch + '.' + form;   // lets match() keep a video varied (one phone, one clipboard …)
        defs.push({ id: id, name: name, arch: arch, form: form, o: o, verb: va[0].trim(), act: va[1] ? va[1].trim() : null, tags: tags, fit: A.forms[form].fit || A.fit || [0.5, 0.3, 0.12] });
      });
    });
    // Interleave forms (first row of every form, then the second …) so every team view opens on variety, not on
    // five colourways of one object.
    var byForm = [], at = {}; defs.forEach(function (d) { var k = d.arch + '.' + d.form; if (at[k] == null) { at[k] = byForm.length; byForm.push([]); } byForm[at[k]].push(d); });
    var mixed = []; for (var r = 0; mixed.length < defs.length; r++) byForm.forEach(function (L) { if (L[r]) mixed.push(L[r]); });
    defs = mixed;
    D3.addPack(function (H, F) { defs.forEach(function (def) { F(def.id, def.name, team, def.tags, def.verb, function (m, K, fin) { return make(def, m, K, fin); }, function (p, P, K, t) { perform(def, p, P, K, t); }, def.fit); }); });
    FG.count += defs.length; FG.byTeam[team] = (FG.byTeam[team] || 0) + defs.length;
    try { W.dispatchEvent(new CustomEvent('sheroo-forge:rows', { detail: { team: team, n: defs.length } })); } catch (e) {}
  }
  FG.tick = function () {
    if (!FG.engine || !W.Sheroo3D || !W.Sheroo3D.addPack) return;
    for (var i = 0; i < FG.NEED.length; i++) if (!FG.groups[FG.NEED[i]]) return;
    while (FG.rowsQ.length) { var q = FG.rowsQ.shift(); if (registered[q[0]]) continue; registered[q[0]] = true; register(q[0], q[1]); }
  };
  FG.add = function (team, groups) { FG.rowsQ.push([team, groups]); FG.tick(); };
  /** Archetype files call FG.def(name, { tags, fit, act, forms: { form: { b(c, o, P), act, fit, tags, sig } } }). */
  FG.def = function (name, A) { FG.arch[name] = A; };
  FG.engine = true;
  FG.tick();
})();
