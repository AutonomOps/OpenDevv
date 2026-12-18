/* ====================================================================================================
 * burp/games/_shared/legacy.js — helpers shared by 10 games: tower-stacker, brainvita, merge-2048, memory-match, lights-out, color-flood, echo-sequence, water-sort, slide-8, code-breaker.
 *
 * Moved verbatim from the old burp/games/legacy.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['legacy'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/legacy.js — the ten original arcade games (from the WinCode project), ported to Burp.games.
 *
 *   What changed against the WinCode originals (games/legacy/wincode-games.original.js):
 *     • No daily pass threshold: each game now has 100 levels. A.L (from levels(n) below) sets the knobs, A.pass()
 *       marks the level as cleared, and the endless games (Tower Stacker, 2048, Echo) keep going for a record.
 *     • Every game reports stats for milestones and challenges (A.stat) and its progress for races (A.progress).
 *     • Generators guarantee solvable boards: Brainvita is built by playing jumps backwards, Color Flood's move limit
 *       comes from a greedy solver, Water Sort is checked by a search with a budget, Slide is scrambled by legal moves.
 *     • The feel (juice, sound v2, squash, particles) is unchanged; see docs/prompts/asmr-satisfaction-playbook.md.
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
if (!window.BURP || !BURP.kit) { console.error('burp/games/legacy.js needs burp/engine/kit.js first'); return; }
var K = BURP.kit, el = K.el, rgb = K.rgb, shade = K.shade, alpha = K.alpha, gloss = K.gloss, GSH = K.GSH, marble = K.marble, MSH = K.MSH,
  rng = K.rng, shuffle = K.shuffle, anim = K.anim, bump = K.bump, shake = K.shake, floatText = K.floatText, panel = K.panel,
  pent = K.pent, FONT = K.FONT, BODY = K.BODY;
var G = {};
// ─────────────── 1. Tower Stacker (2.5D canvas) — the reference game; only the level knobs were added ───────────────
G.stack = function (root, A) {
  var P = panel(root, 'overflow:hidden; cursor:pointer; touch-action:manipulation; background:#EEF1FF;');
  var cv = el('canvas', 'position:absolute; inset:0; width:100%; height:100%; display:block;', P), g = cv.getContext('2d');
  var big = el('div', 'position:absolute; left:0; right:0; top:5%; text-align:center; font:800 clamp(44px, 15cqw, 96px)/1 ' + FONT + '; color:#15132E; text-shadow:0 2px 0 rgba(255,255,255,0.9), 0 10px 30px rgba(61,90,254,0.22); pointer-events:none; letter-spacing:-0.04em;', P, '0');
  var hint = el('div', 'position:absolute; left:0; right:0; bottom:4.5%; text-align:center; font:700 clamp(12px, 3.4cqw, 15px)/1.3 ' + BODY + '; color:rgba(21,24,62,0.62); pointer-events:none; transition:opacity .6s;', P, 'Tap, click or press Space to drop the block');
  var alive = true, raf = 0, last = 0, best = A.prevBest() || 0, GOAL = A.L.goal || 15, SPD = A.L.speed || 1, MO = A.motion;
  var VW = 420, BH = 30, DX = 15, DY = -10, W0 = A.L.width || 232, PERF = A.L.perfect || 5, GRAV = 2600;
  var cw = 1, ch = 1, dpr = 1, K = 1, baseY = 1, S = null;
  var STARS = [], CLOUDS = [], r0 = rng(77);
  for (var i = 0; i < 110; i++) STARS.push({ x: r0() * VW, y: 120 + r0() * 5200, s: 0.6 + r0() * 1.6, p: r0() * 6.3 });
  for (var j = 0; j < 7; j++) CLOUDS.push({ x: r0() * VW, y: 180 + j * 260 + r0() * 120, w: 90 + r0() * 90, v: 4 + r0() * 7 });
  function hsl(h, s, l, a) { return 'hsla(' + (h % 360) + ',' + s + '%,' + Math.max(0, Math.min(100, l)) + '%,' + (a == null ? 1 : a) + ')'; }
  function floors() { return S.stack.length - 1; }
  function stats(n) { A.set({ stats: [{ k: 'Floors', v: String(n) }, { k: 'Goal', v: String(GOAL) }, { k: 'Best', v: String(Math.max(best, n)) }, { k: 'Perfect streak', v: String(S ? S.combo : 0) }], note: n >= GOAL ? 'Goal reached. Keep stacking for a record.' : (GOAL - n) + ' more floors to pass.' }); }
  function reset() {
    S = { stack: [{ x: (VW - W0) / 2, w: W0, hue: 232, t: -9, flash: -9 }], cur: null, debris: [], parts: [], rings: [], combo: 0, over: false, overT: 0, camY: 0, zoom: 1, shake: 0, t: 0, side: 0 };
    spawn(); stats(0); big.textContent = '0';
  }
  function spawn() {
    var top = S.stack[S.stack.length - 1], n = S.stack.length, w = top.w, amp = Math.min(175, (VW - w) / 2 + 70);
    S.side ^= 1;
    S.cur = { w: w, cx: VW / 2 + (S.side ? -amp : amp), dir: S.side ? 1 : -1, amp: amp, y: n * BH + BH * 1.7, vy: 0, falling: false, hue: (232 + n * 23) % 360, born: S.t };
  }
  function resize() {
    var r = P.getBoundingClientRect(); cw = Math.max(1, r.width); ch = Math.max(1, r.height); dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseY = ch * 0.8;
  }
  function sx(x) { return cw / 2 + (x - VW / 2) * K; }
  function sy(y) { return baseY - (y - S.camY) * K; }
  // One slab: X, Y = top-left corner of the front face in canvas px; w, h in px.
  function slab(X, Y, w, h, hue, L, alpha) {
    var dx = DX * K, dy = DY * K, e = Math.max(1, K * 1.1);
    g.globalAlpha = alpha == null ? 1 : alpha;
    g.beginPath(); g.moveTo(X + w, Y); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + w + dx, Y + h + dy); g.lineTo(X + w, Y + h); g.closePath();
    var sg = g.createLinearGradient(X + w, 0, X + w + dx, 0); sg.addColorStop(0, hsl(hue, 64, 34 + L)); sg.addColorStop(1, hsl(hue, 60, 24 + L)); g.fillStyle = sg; g.fill();
    g.beginPath(); g.moveTo(X, Y); g.lineTo(X + dx, Y + dy); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + w, Y); g.closePath();
    var tg = g.createLinearGradient(0, Y + dy, 0, Y); tg.addColorStop(0, hsl(hue, 85, 84 + L)); tg.addColorStop(1, hsl(hue, 80, 70 + L)); g.fillStyle = tg; g.fill();
    var fg = g.createLinearGradient(0, Y, 0, Y + h); fg.addColorStop(0, hsl(hue, 80, 63 + L)); fg.addColorStop(0.55, hsl(hue, 76, 53 + L)); fg.addColorStop(1, hsl(hue, 74, 41 + L)); g.fillStyle = fg; g.fillRect(X, Y, w, h);
    var gl = g.createLinearGradient(0, Y, 0, Y + h * 0.52); gl.addColorStop(0, 'rgba(255,255,255,0.46)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gl; g.fillRect(X + e, Y + e, Math.max(0, w - 2 * e), h * 0.5);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(X, Y, w, e);
    g.fillStyle = 'rgba(6,13,40,0.28)'; g.fillRect(X, Y + h - e * 1.4, w, e * 1.4);
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(X, Y, e, h);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = e * 0.8; g.beginPath(); g.moveTo(X + w, Y); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + dx, Y + dy); g.stroke();
    g.globalAlpha = 1;
  }
  // The plinth the tower stands on: a glossy lilac slab with the Burp.games name pressed into its face.
  function plinth(X, Y, w, h) {
    var dx = DX * K, dy = DY * K, e = Math.max(1, K * 1.1);
    g.beginPath(); g.moveTo(X + w, Y); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + w + dx, Y + h + dy); g.lineTo(X + w, Y + h); g.closePath();
    var sg = g.createLinearGradient(X + w, 0, X + w + dx, 0); sg.addColorStop(0, '#B9BCEB'); sg.addColorStop(1, '#A3A7DF'); g.fillStyle = sg; g.fill();
    g.beginPath(); g.moveTo(X, Y); g.lineTo(X + dx, Y + dy); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + w, Y); g.closePath();
    var tg = g.createLinearGradient(0, Y + dy, 0, Y); tg.addColorStop(0, '#FFFFFF'); tg.addColorStop(1, '#ECEDFC'); g.fillStyle = tg; g.fill();
    var fg = g.createLinearGradient(0, Y, 0, Y + h); fg.addColorStop(0, '#E4E6FA'); fg.addColorStop(0.6, '#D3D6F4'); fg.addColorStop(1, '#C2C6EC'); g.fillStyle = fg; g.fillRect(X, Y, w, h);
    var gl = g.createLinearGradient(0, Y, 0, Y + h * 0.5); gl.addColorStop(0, 'rgba(255,255,255,0.7)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gl; g.fillRect(X + e, Y + e, Math.max(0, w - 2 * e), h * 0.48);
    g.fillStyle = '#FFFFFF'; g.fillRect(X, Y, w, e);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = e * 0.8; g.beginPath(); g.moveTo(X + w, Y); g.lineTo(X + w + dx, Y + dy); g.lineTo(X + dx, Y + dy); g.stroke();
    var fs = Math.max(8, Math.round(9 * K)), label = 'B U R P . G A M E S', sp0 = A.spot(0);
    // native spot 0 (burp/core/spots.js): the same pressed-in lettering, carrying the level's brand when it has one
    if (sp0 && A.spotPaint(g, 0, { x: X + w * 0.06, y: Y + h * 0.58 - fs * 0.8, w: w * 0.88, h: fs * 1.6, mat: 'engrave', ink: 'rgba(70,74,150,0.66)', hi: 'rgba(255,255,255,0.95)', k: 0.62, max: fs * 1.02, min: 6, upper: true, track: sp0.brand ? 0.22 : 0.62, house: 'BURP.GAMES', fill: 0.9 })) { g.textAlign = 'start'; return; }
    if (sp0 && !sp0.brand) { g.textAlign = 'start'; return; }
    g.font = '800 ' + fs + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillText(label, X + w / 2, Y + h * 0.58 + Math.max(1, K * 0.8));
    g.fillStyle = 'rgba(70,74,150,0.62)'; g.fillText(label, X + w / 2, Y + h * 0.58);
    g.textAlign = 'start';
  }
  // Contact shadow on the top face of the slab below (lo) around the slab resting on it (hi). The light comes from the upper
  // left, so the shadow falls to the right of hi's side face; a faint occlusion edges its left side. y = top of lo.
  function occlude(lo, hi, y) {
    var X1 = sx(lo.x), w1 = lo.w * K, Y = sy(y), dx = DX * K, dy = DY * K, s = 18 * K;
    g.save();
    g.beginPath(); g.moveTo(X1, Y); g.lineTo(X1 + dx, Y + dy); g.lineTo(X1 + w1 + dx, Y + dy); g.lineTo(X1 + w1, Y); g.closePath(); g.clip();
    g.save(); g.transform(1, 0, dx, dy, sx(hi.x + hi.w), Y);
    var gr = g.createLinearGradient(0, 0, s, 0); gr.addColorStop(0, 'rgba(40,44,110,0.3)'); gr.addColorStop(1, 'rgba(40,44,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, 1);
    g.restore();
    var l = sx(hi.x), gl = g.createLinearGradient(l, 0, l - s * 0.55, 0); gl.addColorStop(0, 'rgba(40,44,110,0.2)'); gl.addColorStop(1, 'rgba(40,44,110,0)'); g.fillStyle = gl; g.fillRect(l - s * 0.55, Y + dy, s * 0.55, -dy);
    g.restore();
  }
  // Native spot 1: a small stamp pressed into the front face of every 5th slab (floors 5, 10, 15 …).
  function stamp(b, y) {
    if (!A.spot(1)) return; var X = sx(b.x), w = b.w * K, h = BH * K, Y = sy(y + BH);
    if (w < 46) return;
    A.spotPaint(g, 1, { x: X + w * 0.18, y: Y + h * 0.18, w: w * 0.64, h: h * 0.64, mat: 'engrave', ink: hsl(b.hue, 70, 26, 0.5), hi: 'rgba(255,255,255,0.42)', k: 0.56, max: 12 * K, min: 5.5, upper: true, track: 0.16 });
  }
  // Native spot 2: a silver blimp with the brand painted on its band, drifting slowly behind the tower (parallax 0.45).
  function blimp(t) {
    if (!A.spot(2)) return; var bx = ((t * 13) % (VW + 420)) - 210, X = sx(bx), Y = baseY - (560 - S.camY * 0.45) * K, w = 132 * K, h = 44 * K;
    if (Y < -h || Y > ch + h) return;
    g.save(); g.translate(X, Y + Math.sin(t * 0.8) * 3 * K);
    g.fillStyle = 'rgba(40,44,110,0.12)'; g.beginPath(); g.ellipse(0, h * 0.9, w * 0.38, h * 0.12, 0, 0, 6.3); g.fill();
    g.fillStyle = '#9AA0C8'; g.beginPath(); g.moveTo(-w * 0.44, -h * 0.06); g.lineTo(-w * 0.6, -h * 0.42); g.lineTo(-w * 0.52, -h * 0.04); g.lineTo(-w * 0.6, h * 0.34); g.closePath(); g.fill();
    var eg = g.createLinearGradient(0, -h / 2, 0, h / 2); eg.addColorStop(0, '#FFFFFF'); eg.addColorStop(0.45, '#E6E8F6'); eg.addColorStop(1, '#A9AEDA'); g.fillStyle = eg; g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(-w * 0.08, -h * 0.22, w * 0.3, h * 0.1, -0.04, 0, 6.3); g.fill();
    g.fillStyle = '#4D57B8'; g.fillRect(-w * 0.3, -h * 0.17, w * 0.6, h * 0.34);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-w * 0.3, -h * 0.17, w * 0.6, h * 0.08);
    var gd = g.createLinearGradient(0, h * 0.44, 0, h * 0.64); gd.addColorStop(0, '#6E78D0'); gd.addColorStop(1, '#3B4296'); g.fillStyle = gd; g.beginPath(); g.moveTo(-w * 0.1, h * 0.46); g.lineTo(w * 0.1, h * 0.46); g.lineTo(w * 0.07, h * 0.62); g.lineTo(-w * 0.07, h * 0.62); g.closePath(); g.fill();
    A.spotPaint(g, 2, { x: -w * 0.29, y: -h * 0.16, w: w * 0.58, h: h * 0.32, mat: 'paint', ink: '#FFFFFF', k: 0.7, min: 5, upper: true, track: 0.08, house: 'burp.games' });
    g.restore();
  }
  function blockAt(b, y, L, alpha) { var X = sx(b.x), w = b.w * K, h = BH * K, sq = MO ? 0.12 * Math.max(0, 1 - (S.t - b.t) / 0.2) : 0; slab(X, sy(y + BH) + h * sq, w, h * (1 - sq), b.hue, L || 0, alpha); }
  function puff(x, y, n, kind, hue) { if (!MO) n = Math.ceil(n / 3); for (var q = 0; q < n; q++) S.parts.push({ x: x, y: y, vx: (Math.random() - 0.5) * (kind === 'conf' ? 520 : 160), vy: kind === 'conf' ? 380 + Math.random() * 520 : 40 + Math.random() * 120, life: 0, max: kind === 'dust' ? 0.55 : kind === 'spark' ? 0.7 : 1.8, s: kind === 'dust' ? 5 + Math.random() * 8 : 2 + Math.random() * 3, kind: kind, hue: hue == null ? Math.random() * 360 : hue, rot: Math.random() * 6.3 }); }
  function drop() {
    if (!S || S.over || !S.cur || S.cur.falling) return;
    S.cur.falling = true; S.cur.vy = 0; hint.style.opacity = '0';
  }
  function land() {
    var c = S.cur, top = S.stack[S.stack.length - 1], x = c.cx - c.w / 2, L = Math.max(x, top.x), R = Math.min(x + c.w, top.x + top.w), yTop = S.stack.length * BH;
    if (R - L <= 0) {
      S.debris.push({ x: x, w: c.w, y: yTop, vx: (x < top.x ? -1 : 1) * 90, vy: 0, rot: 0, vr: (x < top.x ? -1 : 1) * 2.2, hue: c.hue, t: S.t });
      S.cur = null; over(); return;
    }
    var perfect = Math.abs(x - top.x) <= PERF, nb;
    if (perfect) {
      S.combo++;
      var w = top.w, nx = top.x;
      if (S.combo >= 3 && w < W0) { var grow = Math.min(10, W0 - w); w += grow; nx -= grow / 2; }
      nb = { x: nx, w: w, hue: c.hue, t: S.t, flash: S.t };
      S.rings.push({ x: nb.x, w: nb.w, y: yTop, t: S.t });
      puff(nb.x + nb.w / 2, yTop + BH, 14, 'spark', 50);
      A.stat('perfects', S.combo); A.sfx('perfect', S.combo); floatText(P, S.combo > 1 ? 'Perfect ×' + S.combo : 'Perfect!', '#D97706', 50, 26);
    } else {
      S.combo = 0;
      nb = { x: L, w: R - L, hue: c.hue, t: S.t, flash: -9 };
      var cutL = x < L ? { x: x, w: L - x, dir: -1 } : null, cutR = x + c.w > R ? { x: R, w: x + c.w - R, dir: 1 } : null;
      [cutL, cutR].forEach(function (cut) { if (cut && cut.w > 0.5) S.debris.push({ x: cut.x, w: cut.w, y: yTop, vx: cut.dir * (60 + Math.random() * 60), vy: 60, rot: 0, vr: cut.dir * (1.6 + Math.random() * 1.6), hue: c.hue, t: S.t }); });
      puff(L, yTop, 7, 'dust'); puff(R, yTop, 7, 'dust');
      A.sfx('drop', S.stack.length);
      if (MO) S.shake = Math.min(6, 2 + (c.w - nb.w) / 30);
    }
    S.stack.push(nb); S.cur = null;
    var n = floors(); big.textContent = String(n); bump(big, perfect ? 1.18 : 1.1); stats(n); A.stat('floors', n); A.stat('totalFloors', 1, 'add'); A.progress(n / GOAL);
    if (n === GOAL) { A.pass({ score: n }); A.sfx('good'); floatText(P, 'Goal reached!', '#0F9F7A', 50, 40); puff(VW / 2, yTop + BH, 70, 'conf'); }
    spawn();
  }
  function over() {
    S.over = true; S.overT = S.t; var n = floors(), b = A.best(n, false); best = b.best; stats(n); A.sfx('bad'); if (MO) S.shake = 9;
    hint.textContent = n >= GOAL ? 'A tower of ' + n + ' floors' : n + (n === 1 ? ' floor' : ' floors') + ' · ' + (GOAL - n) + ' short of the goal'; hint.style.opacity = '1';
    A.later(function () { A.end(n >= GOAL, { score: n, detail: n + ' floors' + (b.isNew && n ? ' · new best' : '') }); }, 1300);
  }
  function step(dt) {
    S.t += dt;
    var c = S.cur, n = S.stack.length;
    if (c && !c.falling) {
      var v = Math.min(440 * SPD, (150 + floors() * 12) * SPD);
      c.cx += c.dir * v * dt;
      if (c.cx > VW / 2 + c.amp) { c.cx = VW / 2 + c.amp; c.dir = -1; } else if (c.cx < VW / 2 - c.amp) { c.cx = VW / 2 - c.amp; c.dir = 1; }
    } else if (c && c.falling) {
      c.vy += GRAV * dt; c.y -= c.vy * dt;
      if (c.y <= n * BH) { c.y = n * BH; land(); }
    }
    S.debris.forEach(function (d) { d.vy -= GRAV * 0.9 * dt; d.y += d.vy * dt; d.x += d.vx * dt; d.rot += d.vr * dt; });
    S.debris = S.debris.filter(function (d) { return S.t - d.t < 2.6; });
    S.parts.forEach(function (p) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'conf') { p.vy -= 900 * dt; p.vx *= 0.99; p.rot += dt * 8; } else { p.vy *= 0.92; p.vx *= 0.94; } });
    S.parts = S.parts.filter(function (p) { return p.life < p.max; });
    S.rings = S.rings.filter(function (r) { return S.t - r.t < 0.55; });
    // camera: the tower top sits a little above the middle; after a miss it pulls back to show the whole tower
    var topY = n * BH, kz = Math.min(cw / VW, ch / 520);
    if (S.over) {
      var Ht = topY + BH * 3, fit = Math.min(1, (baseY - ch * 0.16) / (Ht * kz));
      S.zoom += (fit - S.zoom) * Math.min(1, dt * 3); S.camY += (0 - S.camY) * Math.min(1, dt * 3);
    } else {
      var want = Math.max(0, topY + BH * 2.2 - (baseY - ch * 0.42) / (kz * S.zoom));
      S.camY += (want - S.camY) * Math.min(1, dt * 5);
    }
    K = kz * S.zoom;
    S.shake *= Math.pow(0.0015, dt);
  }
  function draw() {
    var t = S.t, n = S.stack.length;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var h01 = Math.min(1, S.camY / 1800), sky = g.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0, hsl(228 - 14 * h01, 90, 91 - 7 * h01)); sky.addColorStop(0.62, hsl(252, 90, 96 - 3 * h01)); sky.addColorStop(1, hsl(285, 80, 98.5));
    g.fillStyle = sky; g.fillRect(0, 0, cw, ch);
    var ox = MO && S.shake > 0.05 ? (Math.random() - 0.5) * S.shake : 0, oy = MO && S.shake > 0.05 ? (Math.random() - 0.5) * S.shake : 0;
    g.translate(ox, oy);
    // stars (parallax 0.35) and soft clouds (parallax 0.6)
    STARS.forEach(function (s) { var y = baseY - (s.y - S.camY * 0.35) * K; if (y < -4 || y > ch) return; g.globalAlpha = (0.12 + 0.3 * h01) * (0.45 + 0.55 * Math.sin(t * 2 + s.p)); g.fillStyle = '#6C86F0'; g.beginPath(); g.arc(sx(s.x), y, s.s * Math.max(0.7, K), 0, 6.3); g.fill(); });
    g.globalAlpha = 1;
    CLOUDS.forEach(function (c) { var x = ((c.x + t * c.v) % (VW + 200)) - 100, y = baseY - (c.y - S.camY * 0.6) * K; if (y < -80 || y > ch + 80) return; var r = c.w * K, rg = g.createRadialGradient(sx(x), y, 0, sx(x), y, r); rg.addColorStop(0, 'rgba(255,255,255,0.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.beginPath(); g.ellipse(sx(x), y, r, r * 0.42, 0, 0, 6.3); g.fill(); });
    blimp(t);
    // goal line
    var gy = sy((GOAL + 1) * BH), done = floors() >= GOAL;
    if (gy > -20 && gy < ch + 20) {
      g.strokeStyle = done ? 'rgba(217,119,6,0.85)' : 'rgba(13,148,136,0.55)'; g.lineWidth = 2; g.setLineDash(done ? [] : [8, 7]); g.beginPath(); g.moveTo(0, gy); g.lineTo(cw, gy); g.stroke(); g.setLineDash([]);
      var label = done ? 'GOAL ✓' : 'GOAL · ' + GOAL; g.font = '800 ' + Math.max(10, Math.round(11 * Math.max(1, K))) + 'px ' + BODY; var tw = g.measureText(label).width + 16;
      g.fillStyle = done ? '#FDE68A' : '#CCFBF1'; g.beginPath(); g.roundRect ? g.roundRect(cw - tw - 10, gy - 12, tw, 24, 12) : g.rect(cw - tw - 10, gy - 12, tw, 24); g.fill();
      g.fillStyle = done ? '#92400E' : '#0F766E'; g.textBaseline = 'middle'; g.fillText(label, cw - tw - 2, gy + 0.5);
    }
    // pedestal and its floor shadow
    var pw = W0 + 70, px = (VW - pw) / 2;
    var shy = sy(-BH * 1.25), sh = g.createRadialGradient(sx(VW / 2), shy, 0, sx(VW / 2), shy, pw * K * 0.7); sh.addColorStop(0, 'rgba(40,44,110,0.26)'); sh.addColorStop(1, 'rgba(40,44,110,0)'); g.fillStyle = sh; g.beginPath(); g.ellipse(sx(VW / 2), shy, pw * K * 0.7, 16 * K, 0, 0, 6.3); g.fill();
    plinth(sx(px), sy(0), pw * K, BH * 1.25 * K);
    if (n) occlude({ x: px, w: pw }, S.stack[0], 0);
    var c = S.cur, top = S.stack[n - 1];
    // the tower, bottom to top
    var from = Math.max(0, Math.floor((S.camY - BH * 8) / BH));
    for (var i = from; i < n; i++) { var b = S.stack[i], fl = 26 * Math.max(0, 1 - (t - b.flash) / 0.38); if (i > from) occlude(S.stack[i - 1], b, i * BH); blockAt(b, i * BH, fl); if (i > 0 && i % 5 === 0) stamp(b, i * BH); }
    // landing shadow on the top face: where the moving block would land
    if (c && !S.over) {
      var x = c.cx - c.w / 2, L = Math.max(x, top.x), R = Math.min(x + c.w, top.x + top.w);
      if (R > L) { var Y = sy(n * BH); g.fillStyle = 'rgba(40,44,110,' + (c.falling ? 0.26 : 0.16) + ')'; g.beginPath(); g.moveTo(sx(L), Y); g.lineTo(sx(L) + DX * K, Y + DY * K); g.lineTo(sx(R) + DX * K, Y + DY * K); g.lineTo(sx(R), Y); g.closePath(); g.fill(); }
    }
    // the moving block, with a sheen sweeping across it
    if (c) {
      var X = sx(c.cx - c.w / 2), Yb = sy(c.y + BH); slab(X, Yb, c.w * K, BH * K, c.hue, 4);
      var sw = ((t - c.born) * 0.8) % 1.6 - 0.3, gx = X + sw * c.w * K, shg = g.createLinearGradient(gx - 30, 0, gx + 30, 0);
      shg.addColorStop(0, 'rgba(255,255,255,0)'); shg.addColorStop(0.5, 'rgba(255,255,255,0.28)'); shg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = shg; g.fillRect(X, Yb, c.w * K, BH * K);
    }
    // perfect rings
    S.rings.forEach(function (r) { var k = (t - r.t) / 0.55, gr = 4 + k * 22; g.strokeStyle = 'rgba(245,165,10,' + (1 - k) + ')'; g.lineWidth = 3 * (1 - k) + 1; g.beginPath(); g.roundRect ? g.roundRect(sx(r.x) - gr, sy(r.y + BH) - gr, r.w * K + 2 * gr, BH * K + 2 * gr, 8 + gr / 2) : g.rect(sx(r.x) - gr, sy(r.y + BH) - gr, r.w * K + 2 * gr, BH * K + 2 * gr); g.stroke(); });
    // falling pieces
    S.debris.forEach(function (d) { var w = d.w * K, h = BH * K, cx = sx(d.x + d.w / 2), cy = sy(d.y + BH / 2); g.save(); g.translate(cx, cy); g.rotate(d.rot); slab(-w / 2, -h / 2, w, h, d.hue, -4, Math.max(0, 1 - (t - d.t) / 2.6)); g.restore(); });
    // particles
    S.parts.forEach(function (p) {
      var k = p.life / p.max, X = sx(p.x), Y = sy(p.y);
      if (p.kind === 'dust') { g.fillStyle = 'rgba(235,228,255,' + 0.5 * (1 - k) + ')'; g.beginPath(); g.arc(X, Y, p.s * (0.6 + k) * Math.max(0.8, K), 0, 6.3); g.fill(); }
      else if (p.kind === 'spark') { g.strokeStyle = 'rgba(255,236,160,' + (1 - k) + ')'; g.lineWidth = 1.6; var s = p.s * 2.2 * (1 - k * 0.5); g.beginPath(); g.moveTo(X - s, Y); g.lineTo(X + s, Y); g.moveTo(X, Y - s); g.lineTo(X, Y + s); g.stroke(); }
      else { g.save(); g.translate(X, Y); g.rotate(p.rot); g.fillStyle = hsl(p.hue, 90, 62, 1 - k * 0.6); g.fillRect(-p.s * 1.6, -p.s * 0.8, p.s * 3.2, p.s * 1.6); g.restore(); }
    });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function loop(now) {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    var dt = last ? Math.min(0.034, (now - last) / 1000) : 0.016; last = now;
    if (window.BURP && BURP.held && BURP.held()) return; // the shell is showing a reward: stand still
    step(dt); draw();
  }
  function onDown(e) { if (e.button != null && e.button > 0) return; drop(); }
  var ro = window.ResizeObserver ? new ResizeObserver(function () { resize(); }) : null; if (ro) ro.observe(P); else window.addEventListener('resize', resize);
  resize(); reset(); K = Math.min(cw / VW, ch / 520);
  raf = requestAnimationFrame(loop);
  P.addEventListener('pointerdown', onDown);
  A.key(function (e) { if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') { drop(); return true; } });
  return { destroy: function () { alive = false; cancelAnimationFrame(raf); P.removeEventListener('pointerdown', onDown); if (ro) ro.disconnect(); else window.removeEventListener('resize', resize); } };
};

// Glass marbles on an enamel plate. A pick lifts the marble off the plate and lets it float; a jump crouches, arcs over
// its own shadow and lands with a squash and a glass clack whose pitch climbs as the board empties; the captured marble is
// flicked into the gutter with a roll and a clink, and stays there.
G.pegs = function (root, A) {
  var P = panel(root, 'display:flex; align-items:center; justify-content:center; perspective:1300px; overflow:hidden;');
  var B = el('div', 'position:relative; width:92%; aspect-ratio:1 / 1; border-radius:50%; transform:rotateX(16deg); transform-origin:50% 62%; background:radial-gradient(ellipse 58% 34% at 34% 18%, rgba(255,255,255,0.5), rgba(255,255,255,0) 72%), radial-gradient(ellipse 80% 28% at 50% 100%, rgba(140,165,255,0.4), rgba(140,165,255,0) 72%), radial-gradient(circle at 50% 30%, #6582FF 0%, #3A55EC 32%, #2439BA 63%, #142079 100%); box-shadow:inset 0 8px 0 rgba(255,255,255,0.3), inset 0 -30px 50px rgba(6,12,60,0.48), 0 0 0 8px #3B56E8, 0 0 0 10px #1B2B95, 0 0 0 12px rgba(255,255,255,0.95), 0 0 0 13px rgba(21,24,62,0.12), 0 60px 80px -38px rgba(20,30,120,0.6);', P);
  // the glaze: a broad diagonal reflection across the plate, under the holes and marbles
  el('div', 'position:absolute; inset:0; border-radius:50%; background:linear-gradient(140deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.06) 34%, rgba(255,255,255,0) 46%, rgba(255,255,255,0) 78%, rgba(255,255,255,0.1) 100%); pointer-events:none;', B);
  el('div', 'position:absolute; inset:1.5%; border-radius:50%; background:radial-gradient(circle, transparent 0 86%, rgba(8,14,70,0.42) 87.5% 96%, rgba(255,255,255,0.32) 97%, transparent 98%); pointer-events:none;', B);
  var FX = A.fx(P); A.winSfx = 'fanfare'; A.loseSfx = 'softlose';
  var U = 10.3, COLS = ['#FF5C8A', '#2DD4BF', '#FFC83D', '#F3F5FF', '#FF8A3D', '#9BE15D'], T0 = 'translate(-50%,-50%)';
  var HS = 'inset 0 4px 9px rgba(4,8,46,0.7), 0 1px 0 rgba(255,255,255,0.38)', HON = 'inset 0 4px 9px rgba(4,8,46,0.6), 0 0 0 3px rgba(255,224,138,0.95), 0 0 18px 4px rgba(255,200,61,0.55)';
  function V(r, c) { return r >= 0 && r < 7 && c >= 0 && c < 7 && !((r < 2 || r > 4) && (c < 2 || c > 4)); }
  function at(r, c) { return { x: 50 + (c - 3) * U, y: 50 + (r - 3) * U }; }
  function pan(c) { return (c - 3) * 0.17; }
  var grid = [], holes = [], sel = null, hist = [], gut = 0, busy = false, best = A.prevBest(), glows = [], bob = null, goal = false, GOALN = A.L.left || 5;
  // Burp levels: the start position is built by playing jumps backwards from one marble, so every board can be
  // cleared down to a single marble. Big boards (level 91+) use the classic full board with the centre empty.
  function genPegs(N, rnd) {
    if (!N || N >= 32) return null;
    var DD = [[0, 1], [1, 0], [0, -1], [-1, 0]], cells = [];
    for (var r0 = 0; r0 < 7; r0++) for (var c0 = 0; c0 < 7; c0++) if (V(r0, c0)) cells.push([r0, c0]);
    for (var tries = 0; tries < 80; tries++) {
      var st = tries % 3 === 2 ? cells[Math.floor(rnd() * cells.length)] : [3, 3], occ = {}, cnt = 1, stuck = 0; occ[st[0] + ',' + st[1]] = 1;
      while (cnt < N && stuck < 500) {
        var keys = Object.keys(occ), k = keys[Math.floor(rnd() * keys.length)].split(',').map(Number), d = DD[Math.floor(rnd() * 4)];
        var b = [k[0] + d[0], k[1] + d[1]], a = [k[0] + 2 * d[0], k[1] + 2 * d[1]];
        if (V(a[0], a[1]) && V(b[0], b[1]) && !occ[b[0] + ',' + b[1]] && !occ[a[0] + ',' + a[1]]) { delete occ[k[0] + ',' + k[1]]; occ[b[0] + ',' + b[1]] = 1; occ[a[0] + ',' + a[1]] = 1; cnt++; stuck = 0; } else stuck++;
      }
      if (cnt === N) return occ;
    }
    return null;
  }
  for (var r = 0; r < 7; r++) { grid.push([]); holes.push([]); for (var c = 0; c < 7; c++) {
    if (!V(r, c)) { grid[r].push(undefined); holes[r].push(null); continue; }
    var p = at(r, c), h = el('div', 'position:absolute; left:' + p.x + '%; top:' + p.y + '%; width:' + U * 0.72 + '%; height:' + U * 0.72 + '%; transform:translate(-50%,-50%); border-radius:50%; background:radial-gradient(circle at 50% 70%, #2F46C8, #111B63 72%); box-shadow:' + HS + '; cursor:pointer; transition:box-shadow .2s ease;', B);
    h.dataset.rc = r + ',' + c; holes[r].push(h); grid[r].push(null);
  } }
  // a glass marble throws a coloured caustic beside its shadow
  function msh(m) { return '2px 7px 9px -4px ' + alpha(m.dataset.col, 0.55) + ', ' + MSH; }
  function makeMarble(r, c, col) {
    var p = at(r, c), m = el('div', 'position:absolute; left:' + p.x + '%; top:' + p.y + '%; width:' + U * 0.66 + '%; height:' + U * 0.66 + '%; transform:' + T0 + '; border-radius:50%; background:' + marble(col) + '; cursor:pointer; transition:filter .2s ease, box-shadow .25s ease, transform .24s cubic-bezier(.3,1.6,.5,1); z-index:2;', B);
    m.dataset.col = col; m.style.boxShadow = msh(m); return m;
  }
  var START = genPegs(A.L.pegs || 32, A.rnd), N0 = 0, ci = 0;
  for (r = 0; r < 7; r++) for (c = 0; c < 7; c++) if (V(r, c) && (START ? START[r + ',' + c] : !(r === 3 && c === 3))) { grid[r][c] = makeMarble(r, c, COLS[(ci++ * 7) % COLS.length]); N0++; }
  var D = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  function movesFrom(r, c) { return D.map(function (d) { return [r + d[0], c + d[1], r + 2 * d[0], c + 2 * d[1]]; }).filter(function (m) { return V(m[2], m[3]) && grid[m[0]][m[1]] && !grid[m[2]][m[3]]; }); }
  function anyMove() { for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) if (grid[r][c] && movesFrom(r, c).length) return true; return false; }
  function count() { var n = 0; for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) if (grid[r][c]) n++; return n; }
  function find(m) { for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) if (grid[r][c] === m) return [r, c]; return null; }
  function paint() {
    glows.forEach(function (a) { a.cancel(); }); glows = []; if (bob) { bob.cancel(); bob = null; }
    for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) if (holes[r][c]) holes[r][c].style.boxShadow = HS;
    for (r = 0; r < 7; r++) for (c = 0; c < 7; c++) { var m = grid[r][c]; if (m) { m.style.filter = 'none'; m.style.boxShadow = msh(m); m.style.transform = T0; } }
    if (sel) {
      var s = grid[sel[0]][sel[1]]; s.style.filter = 'brightness(1.15)'; s.style.transform = T0 + ' scale(1.13)';
      s.style.boxShadow = '4px 16px 14px -6px ' + alpha(s.dataset.col, 0.45) + ', 0 18px 16px -8px rgba(21,24,62,0.42), inset 0 -3px 6px rgba(0,0,0,0.2), 0 0 0 3px #FFFFFF, 0 0 22px 4px rgba(255,255,255,0.55)';
      if (A.motion) bob = anim(s, [{ translate: '0 0' }, { translate: '0 -5%' }], { duration: 700, delay: 240, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      movesFrom(sel[0], sel[1]).forEach(function (m) {
        var h = holes[m[2]][m[3]]; h.style.boxShadow = HON;
        if (A.motion) { var a = anim(h, [{ boxShadow: HON }, { boxShadow: 'inset 0 4px 9px rgba(4,8,46,0.5), 0 0 0 4px rgba(255,236,170,1), 0 0 28px 8px rgba(255,200,61,0.75)' }], { duration: 760, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }); if (a) glows.push(a); }
      });
    }
  }
  function gutterPos(i) { var a = -Math.PI / 2 + i * (Math.PI * 2 / 32); return { x: 50 + 45.6 * Math.cos(a), y: 50 + 45.6 * Math.sin(a) }; }
  function slideTo(m, from, to, ms, lift, done) {
    var bw = B.clientWidth, dx = (to.x - from.x) / 100 * bw, dy = (to.y - from.y) / 100 * bw;
    var a = anim(m, [{ transform: 'translate(-50%,-50%) translate(0,0) scale(1)' }, { transform: 'translate(-50%,-50%) translate(' + dx / 2 + 'px,' + (dy / 2 - lift * bw) + 'px) scale(' + (lift ? 1.22 : 1) + ')', offset: 0.5 }, { transform: 'translate(-50%,-50%) translate(' + dx + 'px,' + dy + 'px) scale(1)' }], { duration: A.motion ? ms : 1, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' });
    function fin() { m.style.left = to.x + '%'; m.style.top = to.y + '%'; if (a) a.cancel(); if (done) done(); }
    if (a) a.onfinish = fin; else fin();
  }
  // the shadow stays on the plate while the marble flies: it slides, shrinks and fades at the top of the arc
  function flightShadow(from, to, ms, delay) {
    var bw = B.clientWidth, dx = (to.x - from.x) / 100 * bw, dy = (to.y - from.y) / 100 * bw, S = 'translate(-50%,-40%) ';
    var s = el('div', 'position:absolute; left:' + from.x + '%; top:' + from.y + '%; width:' + U * 0.7 + '%; height:' + U * 0.7 + '%; transform:' + S + '; border-radius:50%; background:radial-gradient(circle, rgba(6,10,52,0.55), rgba(6,10,52,0) 66%); pointer-events:none; z-index:1;', B);
    var a = anim(s, [{ transform: S + 'translate(0px,0px) scale(1)', opacity: 0.85 }, { transform: S + 'translate(' + dx / 2 + 'px,' + dy / 2 + 'px) scale(0.6)', opacity: 0.3 }, { transform: S + 'translate(' + dx + 'px,' + dy + 'px) scale(1)', opacity: 0.85 }], { duration: ms, delay: delay || 0, easing: 'linear', fill: 'both' });
    var kill = function () { s.remove(); }; if (a) a.onfinish = kill; else kill();
  }
  // the jump: crouch, arc (the lift runs on its own translate track so the path is a smooth curve), squash, settle
  function hop(m, from, to, ms, done) {
    var a = null, bw = B.clientWidth, dx = (to.x - from.x) / 100 * bw, dy = (to.y - from.y) / 100 * bw, X = ' translate(' + dx + 'px,' + dy + 'px) ';
    function fin() { m.style.left = to.x + '%'; m.style.top = to.y + '%'; if (a) a.cancel(); if (done) done(); }
    if (!A.motion) { fin(); return; }
    a = anim(m, [
      { transform: T0 + ' translate(0px,0px) scale(1.13)' },
      { transform: T0 + ' translate(0px,0px) scale(1.22,1.02)', offset: 0.1, easing: 'cubic-bezier(.35,0,.25,1)' },
      { transform: T0 + ' translate(' + dx * 0.5 + 'px,' + dy * 0.5 + 'px) scale(1.3)', offset: 0.5, easing: 'cubic-bezier(.35,0,.25,1)', boxShadow: '6px 34px 22px -14px rgba(21,24,62,0.18), inset 0 -3px 6px rgba(0,0,0,0.2)' },
      { transform: T0 + X + 'scale(1.17,0.84)', offset: 0.84, boxShadow: msh(m) },
      { transform: T0 + X + 'scale(0.95,1.06)', offset: 0.93 },
      { transform: T0 + X + 'scale(1)' }
    ], { duration: ms, fill: 'forwards' });
    anim(m, [{ translate: '0 0', easing: 'cubic-bezier(.33,1,.68,1)' }, { translate: '0 ' + (-0.13 * bw).toFixed(1) + 'px', offset: 0.5, easing: 'cubic-bezier(.32,0,.67,0)' }, { translate: '0 0' }], { duration: ms * 0.74, delay: ms * 0.1 });
    flightShadow(from, to, ms * 0.74, ms * 0.1);
    if (a) a.onfinish = fin; else fin();
  }
  // the captured marble pops up and rolls away into the gutter
  function flick(m, from, to, done) {
    var bw = B.clientWidth, dx = (to.x - from.x) / 100 * bw, dy = (to.y - from.y) / 100 * bw;
    var a = anim(m, [{ transform: T0 + ' translate(0px,0px) scale(1)' }, { transform: T0 + ' translate(' + dx * 0.08 + 'px,' + (dy * 0.08 - 0.05 * bw) + 'px) scale(1.24)', offset: 0.18, easing: 'cubic-bezier(.3,0,.2,1)' }, { transform: T0 + ' translate(' + dx + 'px,' + dy + 'px) scale(0.76)' }], { duration: A.motion ? 640 : 1, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' });
    function fin() { m.style.left = to.x + '%'; m.style.top = to.y + '%'; if (a) a.cancel(); if (done) done(); }
    if (a) a.onfinish = fin; else fin();
  }
  function stats() {
    var n = count(); A.set({ stats: [{ k: 'Marbles left', v: String(n) }, { k: 'Moves', v: String(hist.length) }, { k: 'Goal', v: GOALN === 1 ? '1 left' : '≤ ' + GOALN }], note: n <= GOALN ? (n === 1 ? 'One marble left. A legend move.' : 'Goal reached. Fewer is even better.') : (GOALN === 1 ? 'Leave a single marble.' : 'Leave ' + GOALN + ' or fewer marbles.') + ' Jump a marble over a neighbour into an empty hole.' });
  }
  function jump(f, m) {
    var mv = grid[f[0]][f[1]], over = grid[m[0]][m[1]]; busy = true; sel = null; paint();
    grid[f[0]][f[1]] = null; grid[m[0]][m[1]] = null; grid[m[2]][m[3]] = mv; var g = gut++, k = Math.min(12, Math.round(hist.length * 12 / Math.max(1, N0 - 1)));
    hist.push({ f: f, m: m, el: over, g: g }); A.sfx('whoosh', { dur: 0.22, vol: 0.55, pan: pan(f[1]) });
    hop(mv, at(f[0], f[1]), at(m[2], m[3]), 470, function () {
      busy = false;
      var q = FX.at(holes[m[2]][m[3]]);
      FX.ring(q.x, q.y, { r0: q.w * 0.35, r1: q.w * 1.05, c: 'rgba(255,255,255,0.85)', w: 2.4, life: 0.42 });
      FX.burst(q.x, q.y, { kind: 'spark', n: 5, colors: ['#FFFFFF', '#FFE08A'], speed: [12, 26], g: 0, drag: 0.9, life: [0.3, 0.5], size: [0.6, 1.1] });
      A.sfx('clack', { k: k, pan: pan(m[3]) }); A.haptic(12);
      after();
    });
    over.style.pointerEvents = 'none'; over.style.zIndex = '1';
    var gp = gutterPos(g);
    A.later(function () {
      var o = FX.at(over), col = over.dataset.col;
      FX.burst(o.x, o.y, { kind: 'spark', n: 8, colors: [col, '#FFFFFF'], speed: [18, 40], g: 20, drag: 0.92, life: [0.35, 0.65], size: [0.7, 1.3] });
      FX.ring(o.x, o.y, { r0: o.w * 0.3, r1: o.w * 0.95, c: alpha(col, 0.9), w: 2, life: 0.38 });
      A.sfx('tick', { f: 3400, pan: pan(m[1]) }); A.sfx('roll', { dur: 0.62, pan: pan(m[1]) });
      flick(over, at(m[0], m[1]), gp, function () {
        over.style.width = U * 0.5 + '%'; over.style.height = U * 0.5 + '%';
        A.sfx('clink', { f: 2300 + Math.random() * 700, vol: 0.55, pan: (gp.x - 50) / 60 });
        var q = FX.at(over); FX.ring(q.x, q.y, { r0: q.w * 0.3, r1: q.w * 0.9, c: 'rgba(255,255,255,0.7)', w: 1.5, life: 0.3 });
      });
    }, 210);
    stats();
  }
  function after() {
    var n = count(); stats(); A.stat('cleared', N0 - n); A.progress((N0 - n) / Math.max(1, N0 - GOALN));
    if (n <= GOALN) A.pass({ score: n });
    if (n <= GOALN && !goal) { goal = true; A.later(function () { floatText(P, 'Goal reached!', '#0F9F7A', 50, 16); FX.glint(B, { dur: 900, w: 30, a: 0.45 }); var q = FX.at(B); FX.burst(q.x, q.y - q.h * 0.1, { kind: 'conf', n: 36, colors: COLS, speed: [40, 90], spread: 1.9, up: 30, g: 110, drag: 0.975, life: [1.1, 1.8], size: [1, 1.6] }); A.sfx('goal'); }, 120); }
    if (!anyMove()) {
      var b = A.best(n, true); best = b.best; stats();
      if (n === 1 && grid[3][3]) A.later(function () { var q = FX.at(grid[3][3]); FX.ring(q.x, q.y, { r0: q.w * 0.5, r1: q.w * 2.4, c: 'rgba(245,183,10,0.9)', w: 4, life: 0.7 }); FX.burst(q.x, q.y, { kind: 'spark', n: 14, colors: ['#FFE08A', '#FFFFFF'], speed: [22, 50], g: 0, drag: 0.92, life: [0.5, 0.9], size: [0.9, 1.6] }); floatText(P, 'Dead centre!', '#D97706', 50, 30); }, 200);
      else if (n > GOALN) { var i = 0; for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) if (grid[r][c]) (function (m, d) { A.later(function () { m.style.filter = 'saturate(0.55) brightness(0.9)'; }, 160 + d * 45); })(grid[r][c], i++); }
      if (n === 1) A.stat('singles', 1, 'add');
      A.end(n <= GOALN, { score: n, detail: n === 1 && grid[3][3] ? 'One marble, dead centre' : n + (n === 1 ? ' marble left' : ' marbles left') });
    }
  }
  B.addEventListener('click', function (e) {
    if (busy || A.ended) return;
    var t = e.target, rc = t.dataset && t.dataset.rc, pos = rc ? rc.split(',').map(Number) : find(t);
    if (!pos) return;
    var r = pos[0], c = pos[1];
    if (grid[r][c]) {
      if (sel && sel[0] === r && sel[1] === c) { sel = null; paint(); A.sfx('tick', { vol: 0.5, pan: pan(c) }); return; }
      if (movesFrom(r, c).length) { sel = [r, c]; paint(); A.sfx('clink', { pan: pan(c) }); A.haptic(8); } else { shake(grid[r][c]); A.sfx('thud', { pan: pan(c) }); }
    } else if (sel) {
      var mv = movesFrom(sel[0], sel[1]).filter(function (m) { return m[2] === r && m[3] === c; })[0];
      if (mv) jump(sel, mv); else { sel = null; paint(); }
    }
  });
  // a marble that can move brightens under the mouse
  B.addEventListener('pointerover', function (e) { if (e.pointerType !== 'mouse' || busy || A.ended) return; var m = e.target, pos = m.dataset && m.dataset.col ? find(m) : null; if (!pos || (sel && sel[0] === pos[0] && sel[1] === pos[1])) return; if (movesFrom(pos[0], pos[1]).length) { m.style.filter = 'brightness(1.12)'; m.style.transform = T0 + ' scale(1.05)'; } });
  B.addEventListener('pointerout', function (e) { var m = e.target; if (!m.dataset || !m.dataset.col || m.style.pointerEvents === 'none' || (sel && grid[sel[0]][sel[1]] === m)) return; m.style.filter = 'none'; m.style.transform = T0; });
  stats();
  return { undo: function () {
    if (busy || !hist.length || A.ended) return; var h = hist.pop(), mv = grid[h.m[2]][h.m[3]];
    grid[h.m[2]][h.m[3]] = null; grid[h.f[0]][h.f[1]] = mv; grid[h.m[0]][h.m[1]] = h.el; gut--;
    sel = null; paint(); A.sfx('whoosh', { down: true, dur: 0.2 });
    slideTo(mv, at(h.m[2], h.m[3]), at(h.f[0], h.f[1]), 260, 0.05, function () { A.sfx('clack', { k: Math.min(12, Math.round(hist.length * 12 / Math.max(1, N0 - 1))), pan: pan(h.f[1]) }); });
    h.el.style.width = U * 0.66 + '%'; h.el.style.height = U * 0.66 + '%'; h.el.style.pointerEvents = 'auto'; h.el.style.zIndex = '2';
    slideTo(h.el, gutterPos(h.g), at(h.m[0], h.m[1]), 340, 0, function () { A.sfx('clink', { vol: 0.5, pan: pan(h.m[1]) }); }); stats();
  } };
};

// ─────────────────────────────── 3. 2048 Sprint ───────────────────────────────
// Chunky glossy slabs. Tiles slide fast and brake soft, stretch along the move and squash on the stop; the tray recoils
// the way they went. A merge pops with a flash, a shockwave and glossy chips, and its note climbs one step of the scale
// per doubling, so a double merge sounds as a chord.
G.merge = function (root, A) {
  var P = panel(root, 'padding:3.4%; touch-action:none;');
  var B = el('div', 'position:relative; width:100%; height:100%; border-radius:22px; background:#E3E6F4; box-shadow:inset 0 2px 8px rgba(21,24,62,0.14);', P);
  var FX = A.fx(P); A.winSfx = 'fanfare'; A.loseSfx = 'softlose';
  var N = A.L.n || 4, TARGET = A.L.target || 256, GAP = 2.6, CP = (100 - GAP * (N + 1)) / N, best = A.prevBest() || 0, score = 0, busy = false, tiles = [], peak = 0, goal = false, EASE = 'cubic-bezier(.22,.9,.36,1)';
  function pos(i) { return GAP + i * (CP + GAP); }
  // Burp levels: stone blocks sit on some boards. They never move and never merge, and they split the lines.
  var ROCKS = {};
  function isRock(r, c) { return !!ROCKS[r + ',' + c]; }
  for (var i = 0; i < N * N; i++) el('div', 'position:absolute; left:' + pos(i % N) + '%; top:' + pos(Math.floor(i / N)) + '%; width:' + CP + '%; height:' + CP + '%; border-radius:16%; background:#F3F4FA; box-shadow:inset 0 2px 5px rgba(21,24,62,0.12);', B);
  var COL = { 2: '#5B7CFF', 4: '#36A6FF', 8: '#36D6C3', 16: '#22C38E', 32: '#FFC83D', 64: '#FF8A3D', 128: '#FF5C8A', 256: '#E05B7C', 512: '#5575F7', 1024: '#D93A2B', 2048: '#FFD54A' };
  (function () {
    var need = A.L.rocks || 0, free = [];
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (!((r === 0 || r === N - 1) && (c === 0 || c === N - 1))) free.push([r, c]);
    shuffle(free, A.rnd).slice(0, need).forEach(function (p) {
      ROCKS[p[0] + ',' + p[1]] = el('div', 'position:absolute; left:' + pos(p[1]) + '%; top:' + pos(p[0]) + '%; width:' + CP + '%; height:' + CP + '%; border-radius:18%; z-index:1; background:linear-gradient(118deg, transparent 46%, rgba(0,0,0,0.25) 47% 49%, transparent 50%), radial-gradient(120% 90% at 30% 20%, #9AA0B8, #5D6380 55%, #3B405A); box-shadow:inset 0 3px 0 rgba(255,255,255,0.35), inset 0 -6px 10px rgba(0,0,0,0.3), 0 4px 0 #2C3047, 0 10px 16px -8px rgba(21,24,62,0.55);', B);
    });
  })();
  function paintT(t) { var c = COL[t.v] || '#FFD54A'; t.el.textContent = t.v; t.el.style.background = gloss(c); t.el.style.boxShadow = 'inset 0 2px 0 rgba(255,255,255,0.55), inset 0 -6px 12px rgba(0,0,0,0.16), 0 4px 0 ' + shade(c, -0.32) + ', 0 12px 18px -10px rgba(21,24,62,0.5)' + (t.v >= 128 ? ', 0 0 26px ' + alpha(c, 0.7) : ''); t.el.style.fontSize = ((t.v < 100 ? 9.5 : t.v < 1000 ? 7.8 : 6.2) * 4 / N).toFixed(2) + 'cqw'; }
  function mk(v, r, c, pop) {
    var t = { v: v, r: r, c: c, el: el('div', 'position:absolute; left:' + pos(c) + '%; top:' + pos(r) + '%; width:' + CP + '%; height:' + CP + '%; border-radius:16%; display:flex; align-items:center; justify-content:center; font-family:' + FONT + '; font-weight:800; color:#FFFFFF; text-shadow:0 2px 0 rgba(0,0,0,0.22); transition:left .11s ' + EASE + ', top .11s ' + EASE + '; z-index:2;', B) };
    paintT(t); tiles.push(t); if (pop) anim(t.el, [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.65 }, { transform: 'scale(0.97)', offset: 0.85 }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' }); return t;
  }
  function gridOf() { var g = []; for (var r = 0; r < N; r++) { var row = []; for (var q = 0; q < N; q++) row.push(null); g.push(row); } tiles.forEach(function (t) { g[t.r][t.c] = t; }); return g; }
  function spawn(quiet) { var g = gridOf(), e = []; for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (!g[r][c] && !isRock(r, c)) e.push([r, c]); if (!e.length) return; var p = e[Math.floor(A.rnd() * e.length)]; mk(A.rnd() < 0.9 ? 2 : 4, p[0], p[1], true); if (!quiet) A.sfx('tick', { f: 2100, nf: 5200, vol: 0.4, pan: (p[1] - 1.5) * 0.3 }); }
  function canMove() { var g = gridOf(); for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) { var t = g[r][c]; if (!t) { if (!isRock(r, c)) return true; continue; } if (c < N - 1 && g[r][c + 1] && g[r][c + 1].v === t.v) return true; if (r < N - 1 && g[r + 1][c] && g[r + 1][c].v === t.v) return true; } return false; }
  function top() { return tiles.reduce(function (m, t) { return Math.max(m, t.v); }, 0); }
  function stats() { var mx = top(); A.set({ stats: [{ k: 'Score', v: String(score) }, { k: 'Top tile', v: String(mx) }, { k: 'Goal', v: String(TARGET) }, { k: 'Best score', v: String(Math.max(best, score)) }], note: mx >= TARGET ? 'Goal reached. Keep merging for ' + TARGET * 2 + ' and beyond.' : 'Swipe or use the arrow keys. Merge up to the ' + TARGET + ' tile.' }); }
  // a merge: squash-pop, a flash of the tile's colour, a shockwave, glossy chips; big tiles add sparks and a haptic tap
  function pop(t, j) {
    var c = COL[t.v] || '#FFD54A', lv = Math.round(Math.log(t.v) / Math.LN2), big = t.v >= 128;
    A.later(function () {
      if (!t.el.isConnected) return;
      anim(t.el, [{ scale: '1' }, { scale: '1.2', offset: 0.32 }, { scale: '0.95', offset: 0.62 }, { scale: '1.03', offset: 0.84 }, { scale: '1' }], { duration: 320, easing: 'ease-out' });
      var p = FX.at(t.el);
      FX.glow(p.x, p.y, { r: p.w * 0.9, c: c, op: 0.5, life: 0.32 });
      FX.ring(p.x, p.y, { rect: { w: p.w, h: p.h, r: p.w * 0.16 }, r0: 0, r1: p.w * (big ? 0.36 : 0.22), c: alpha(c, 0.85), w: big ? 4 : 3, life: 0.42 });
      FX.burst(p.x, p.y, { kind: 'chip', n: Math.min(16, 3 + lv), colors: [c, shade(c, 0.35), shade(c, -0.2)], speed: [24, 58], up: 18, g: 170, life: [0.45, 0.85], size: [0.8, 1.6], jx: p.w * 0.3, jy: p.h * 0.3 });
      if (big) FX.burst(p.x, p.y, { kind: 'spark', n: 7, colors: ['#FFE08A', '#FFFFFF', c], speed: [20, 44], g: 0, drag: 0.9, life: [0.35, 0.6], size: [0.9, 1.5] });
      FX.glint(t.el, { dur: 520 });
      A.sfx('bloop', { k: lv - 2, pan: (t.c - 1.5) * 0.3 }); if (big) A.haptic(16);
      if (t.v >= 64) floatText(B, '+' + t.v, '#D97706', pos(t.c) + CP / 2, pos(t.r) + CP / 2);
    }, j * 50);
  }
  function goalFx() {
    var t = tiles.filter(function (x) { return x.v >= TARGET; })[0];
    A.later(function () {
      floatText(P, 'Goal reached!', '#0F9F7A', 50, 40); A.sfx('goal'); A.haptic([14, 40, 14]); FX.jolt(B, 4);
      if (!t || !t.el.isConnected) return; var p = FX.at(t.el);
      FX.ring(p.x, p.y, { rect: { w: p.w, h: p.h, r: p.w * 0.16 }, r0: 0, r1: p.w * 0.6, c: 'rgba(245,165,10,0.9)', w: 4, life: 0.6 });
      FX.burst(p.x, p.y, { kind: 'conf', n: 40, colors: ['#FFC83D', '#FF5C8A', '#5B7CFF', '#36D6C3', '#FF8A3D'], speed: [40, 95], spread: 2.2, up: 25, g: 120, drag: 0.975, life: [1.1, 1.9], size: [1, 1.6] });
    }, 280);
  }
  function move(dir) {
    if (busy || A.ended) return;
    var g = gridOf(), moved = false, gained = 0, merges = [];
    tiles.forEach(function (t) { t.or = t.r; t.oc = t.c; });
    for (var line = 0; line < N; line++) {
      var ps = [];
      for (var k = 0; k < N; k++) ps.push(dir === 0 ? [line, k] : dir === 2 ? [line, N - 1 - k] : dir === 1 ? [k, line] : [N - 1 - k, line]);
      var segs = [], cur = [];
      ps.forEach(function (p) { if (isRock(p[0], p[1])) { if (cur.length) segs.push(cur); cur = []; } else cur.push(p); });
      if (cur.length) segs.push(cur);
      segs.forEach(function (ps) {
      var target = 0, last = null;
      ps.forEach(function (p) {
        var t = g[p[0]][p[1]]; if (!t) return;
        if (last && last.v === t.v && !last.m) { t.r = last.r; t.c = last.c; t.dead = true; last.m = true; gained += last.v * 2; merges.push([last, t]); moved = true; }
        else { var q = ps[target]; if (q[0] !== t.r || q[1] !== t.c) moved = true; t.r = q[0]; t.c = q[1]; target++; last = t; }
      });
      });
    }
    if (!moved) { anim(B, [{ transform: 'translate(0,0)' }, { transform: 'translate(' + [-4, 0, 4, 0][dir] + 'px,' + [0, -4, 0, 4][dir] + 'px)' }, { transform: 'translate(0,0)' }], { duration: 160 }); A.sfx('thud'); return; }
    busy = true; tiles.forEach(function (t) { t.el.style.left = pos(t.c) + '%'; t.el.style.top = pos(t.r) + '%'; if (t.dead) t.el.style.zIndex = '1'; });
    var hz = dir % 2 === 0;
    A.sfx('whoosh', { dur: 0.1, vol: 0.45 }); A.haptic(8);
    if (A.motion) tiles.forEach(function (t) { if (t.r === t.or && t.c === t.oc) return; anim(t.el, hz ? [{ scale: '1 1' }, { scale: '1.07 0.94', offset: 0.45 }, { scale: '0.95 1.04', offset: 0.78 }, { scale: '1 1' }] : [{ scale: '1 1' }, { scale: '0.94 1.07', offset: 0.45 }, { scale: '1.04 0.95', offset: 0.78 }, { scale: '1 1' }], { duration: 230, easing: 'ease-out' }); });
    A.later(function () {
      merges.sort(function (a, b) { return a[0].v - b[0].v; });
      merges.forEach(function (mm, j) { mm[1].el.remove(); mm[0].v *= 2; paintT(mm[0]); pop(mm[0], j); });
      tiles = tiles.filter(function (t) { return !t.dead; }); tiles.forEach(function (t) { t.m = false; });
      score += gained; if (!gained) A.sfx('tick', { f: 1500, nf: 3000, vol: 0.4 });
      FX.jolt(B, merges.length ? 2.6 : 1.4, [-1, 0, 1, 0][dir], [0, -1, 0, 1][dir]);
      if (merges.length >= 3) floatText(B, merges.length === 3 ? 'Triple!' : 'Combo ×' + merges.length, '#2F48D6', 50, 50);
      spawn(); busy = false; stats();
      var mx = top(); A.stat('top', mx); A.stat('score', score); A.stat('merges', merges.length, 'add'); A.progress(Math.log(mx) / Math.log(TARGET));
      if (mx >= TARGET && !goal) { goal = true; goalFx(); } else if (mx > peak && mx >= 64) A.later(function () { A.sfx('chime', { f: pent(Math.round(Math.log(mx) / Math.LN2) - 3, 523.25), vol: 0.04 }); }, 140);
      peak = Math.max(peak, mx);
      if (top() >= TARGET) A.pass({ score: score });
      if (!canMove()) {
        var b = A.best(score, false); best = b.best; stats(); var won = top() >= TARGET;
        tiles.forEach(function (t) { var d = (t.r + t.c) * 60 + 200; if (won) FX.glint(t.el, { delay: d, dur: 560 }); else anim(t.el, [{ filter: 'none' }, { filter: 'saturate(0.4) brightness(0.97)' }], { duration: 500, delay: d, fill: 'forwards' }); });
        A.end(won, { score: score, top: top(), detail: 'Top tile ' + top() + ' · ' + score + ' points' });
      }
    }, 130);
  }
  A.key(function (e) { var d = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, a: 0, w: 1, d: 2, s: 3 }[e.key]; if (d != null) { move(d); return true; } });
  var sx = 0, sy = 0, down = false;
  P.addEventListener('pointerdown', function (e) { down = true; sx = e.clientX; sy = e.clientY; });
  P.addEventListener('pointerup', function (e) { if (!down) return; down = false; var dx = e.clientX - sx, dy = e.clientY - sy; if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 2) : (dy < 0 ? 1 : 3)); });
  spawn(true); spawn(true); stats();
  return {};
};

// ─────────────────────────────── 4. Memory Match ───────────────────────────────
// Cards lift as they turn, with a paper flick; the opening peek riffles across the deck in a diagonal wave. A pair pops,
// shines and sparkles with a two-note chime that climbs with the run of matches; a miss is a soft shake and a low thud.
G.memory = function (root, A) {
  var P = panel(root, 'padding:3.4%;');
  var NP = A.L.pairs || 8, COLSN = A.L.cols || 4, ROWS = Math.ceil(NP * 2 / COLSN), PEEK = A.L.peek == null ? 1200 : A.L.peek;
  var B = el('div', 'display:grid; grid-template-columns:repeat(' + COLSN + ', minmax(0, 1fr)); grid-template-rows:repeat(' + ROWS + ', minmax(0, 1fr)); gap:' + (COLSN > 4 ? 2.4 : 3) + '%; width:100%; height:100%;', P);
  var FX = A.fx(P); A.winSfx = 'fanfare'; A.loseSfx = 'softlose';
  // Burp: eighteen glyphs, each with its own candy colour (text presentation forced so no emoji fonts kick in).
  var SYM = [['★', '#FFB238'], ['♥\uFE0E', '#F0323C'], ['♦\uFE0E', '#2E6BFF'], ['♣\uFE0E', '#22B861'], ['♠\uFE0E', '#3B3F5C'], ['♪', '#FF4FB0'], ['☾', '#5575F7'], ['✿', '#FF8A1E'], ['❖', '#14B8A6'], ['✦', '#8B5CF6'], ['♛', '#D97706'], ['♞', '#7C4A2D'], ['☯', '#1F2937'], ['✚', '#E11D48'], ['●', '#0EA5E9'], ['▲', '#65A30D'], ['✸', '#DB2777'], ['◆', '#0D9488']];
  var syms = shuffle(SYM.map(function (_, k) { return k; }), A.rnd).slice(0, NP), deck = shuffle(syms.concat(syms), A.rnd), cards = [], open = [], flips = 0, pairs = 0, busy = false, LIMIT = A.L.limit || 32, best = A.prevBest(), run = 0;
  deck.forEach(function (s, i) {
    var w = el('div', 'position:relative; perspective:900px; cursor:pointer; min-height:0; transition:translate .18s ease;', B);
    var inner = el('div', 'position:absolute; inset:0; transform-style:preserve-3d; transition:transform .5s cubic-bezier(.3,1.35,.5,1);', w);
    el('div', 'position:absolute; inset:0; border-radius:18%; backface-visibility:hidden; -webkit-backface-visibility:hidden; display:flex; align-items:center; justify-content:center; background:radial-gradient(120% 85% at 28% 16%, rgba(255,255,255,0.32), rgba(255,255,255,0) 42%), repeating-linear-gradient(45deg, rgba(255,255,255,0.05) 0 6px, transparent 6px 12px), linear-gradient(160deg, #3B4FD0, #1E2A86 55%, #121A5A); box-shadow:' + GSH + '; color:rgba(255,255,255,0.55); font:800 ' + (24 / COLSN).toFixed(2) + 'cqw/1 ' + FONT + ';', inner, 'B');
    var front = el('div', 'position:absolute; inset:0; border-radius:18%; backface-visibility:hidden; -webkit-backface-visibility:hidden; transform:rotateY(180deg); display:flex; align-items:center; justify-content:center; background:' + gloss(SYM[s][1]) + '; box-shadow:' + GSH + '; color:#FFFFFF; font:800 ' + (36 / COLSN).toFixed(2) + 'cqw/1 ' + FONT + '; text-shadow:0 3px 0 rgba(0,0,0,0.2);', inner);
    front.textContent = SYM[s][0];
    var card = { s: s, w: w, inner: inner, front: front, up: false, done: false, r: Math.floor(i / COLSN), c: i % COLSN };
    w.addEventListener('click', function () { flip(card); });
    w.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !card.up && !card.done && !busy) w.style.translate = '0 -3%'; });
    w.addEventListener('pointerleave', function () { w.style.translate = '0 0'; });
    cards.push(card);
  });
  function stats() { A.set({ stats: [{ k: 'Pairs', v: pairs + ' / ' + NP }, { k: 'Flips', v: flips + ' / ' + LIMIT }, { k: 'Best', v: best == null ? '—' : best + ' flips' }], note: 'Match all ' + NP + ' pairs within ' + LIMIT + ' flips. A perfect memory needs ' + NP * 2 + '.' }); }
  function show(c, up, quiet) {
    c.up = up; c.inner.style.transform = up ? 'rotateY(180deg)' : 'rotateY(0deg)';
    if (A.motion) anim(c.w, [{ scale: '1' }, { scale: '1.07', offset: 0.4 }, { scale: '1' }], { duration: 460, easing: 'ease-out' });
    if (!quiet) A.sfx('flip', { pan: (c.c - (COLSN - 1) / 2) * 0.3 });
  }
  function matched(x, j) {
    var col = SYM[x.s][1], p = FX.at(x.w);
    FX.squish(x.w, { k: 0.45, dur: 340, delay: j * 70 });
    x.front.style.boxShadow = GSH + ', 0 0 24px ' + alpha(col, 0.8);
    FX.glint(x.front, { delay: 80 + j * 90, dur: 560 });
    FX.burst(p.x, p.y, { kind: 'spark', n: 6, colors: [col, '#FFE08A'], speed: [16, 36], g: 0, drag: 0.9, life: [0.35, 0.6], size: [0.8, 1.4], jx: p.w * 0.3, jy: p.h * 0.3 });
    FX.ring(p.x, p.y, { rect: { w: p.w, h: p.h, r: p.w * 0.18 }, r0: 0, r1: p.w * 0.2, c: alpha(col, 0.8), w: 3, life: 0.45 });
  }
  function flip(c) {
    if (busy || c.up || c.done || A.ended) return;
    c.w.style.translate = '0 0';
    show(c, true); flips++; open.push(c); A.haptic(8); stats();
    if (open.length < 2) return;
    var a = open[0], b = open[1]; open = [];
    if (a.s === b.s) {
      a.done = b.done = true; pairs++; run++; var rn = run; A.stat('run', rn); A.progress(pairs / NP);
      A.later(function () {
        matched(a, 0); matched(b, 1);
        var k = Math.min(9, rn - 1); A.sfx('chime', { f: pent(k, 523.25), vol: 0.045 }); A.sfx('chime', { f: pent(k + 2, 523.25), at: 0.08, vol: 0.04 }); A.haptic(12);
        if (rn >= 2 && pairs < NP) floatText(P, rn + ' in a row', '#D97706', 3.4 + (b.c + 0.5) * (93.2 / COLSN), 3.4 + (b.r + 0.5) * (93.2 / ROWS) - 4);
        stats();
        if (pairs === NP) { if (flips === NP * 2) A.stat('perfect', 1, 'add'); var r = A.best(flips, true); best = r.best; stats(); cards.forEach(function (x) { FX.glint(x.front, { delay: 200 + (x.r + x.c) * 70, dur: 600 }); }); A.pass({ score: flips }); A.end(true, { score: flips, detail: 'All pairs in ' + flips + ' flips' + (r.isNew ? ' · new best' : '') }); }
      }, 380);
    } else {
      run = 0;
      busy = true; A.later(function () { shake(a.w); shake(b.w); A.sfx('thud'); }, 520);
      A.later(function () { show(a, false, true); show(b, false, true); A.sfx('riffle', { n: 2, span: 0.05 }); busy = false; if (flips >= LIMIT && pairs < NP) A.end(false, { score: pairs, detail: pairs + ' of ' + NP + ' pairs in ' + LIMIT + ' flips' }); }, 900);
    }
    if (flips >= LIMIT && a.s === b.s && pairs < NP) A.later(function () { A.end(false, { score: pairs, detail: pairs + ' of ' + NP + ' pairs in ' + LIMIT + ' flips' }); }, 600);
  }
  // A quick peek at the start: the deck turns over in a diagonal wave, then turns back.
  busy = true;
  A.later(function () {
    A.sfx('riffle', { n: 16, span: 0.42 }); cards.forEach(function (c) { A.later(function () { show(c, true, true); }, (c.r + c.c) * 40); });
    // A card that turns back before it has turned over stays face up for good, so the return wave starts from here,
    // after the whole deck has turned. Timed from the start, late timers (a busy main thread) ran both waves back to
    // back; and on a big board the open wave (40 ms a diagonal) outlasts a late level's short peek.
    A.later(function () { A.sfx('riffle', { n: 16, span: 0.38 }); cards.forEach(function (c) { A.later(function () { show(c, false, true); }, (ROWS + COLSN - 2 - c.r - c.c) * 35); }); A.later(function () { busy = false; }, 230 + (ROWS + COLSN) * 35); }, Math.max(250, PEEK, (ROWS + COLSN - 2) * 40 + 50));
  }, 300);
  stats();
  return {};
};


// ─────────────────────────────── 5. Lights Out ───────────────────────────────
// Real keycaps: the cap travels into its base with a switch click and a ripple runs out from it. A light that comes on
// warms up with a flicker; one that goes out lets go of a couple of embers. The note of each press climbs as the board
// gets darker, the last three lights breathe, and the solve sweeps a sunrise across the board.
G.lights = function (root, A) {
  var P = panel(root, 'padding:4%;');
  var N = A.L.n || 5;
  var B = el('div', 'display:grid; grid-template-columns:repeat(' + N + ', minmax(0, 1fr)); grid-template-rows:repeat(' + N + ', minmax(0, 1fr)); gap:' + (N > 5 ? 2.6 : 3.2) + '%; width:100%; height:100%;', P);
  var FX = A.fx(P); A.winSfx = ''; A.loseSfx = 'softlose';
  var on = [], cells = [], bases = [], moves = 0, best = A.prevBest(), breath = [];
  for (var i = 0; i < N * N; i++) {
    on.push(false);
    var w = el('div', 'position:relative; cursor:pointer; min-height:0;', B); w.dataset.i = i;
    bases.push(el('div', 'position:absolute; left:0; right:0; top:7%; bottom:0; border-radius:24%; transition:background .22s ease, box-shadow .22s ease; pointer-events:none;', w));
    cells.push(el('div', 'position:absolute; left:0; right:0; top:0; bottom:7%; border-radius:24%; transition:background .25s ease, box-shadow .25s ease; pointer-events:none;', w));
  }
  var par = A.L.par || (7 + Math.floor(A.rnd() * 5)), presses = shuffle(Array.from({ length: N * N }, function (_, k) { return k; }), A.rnd).slice(0, par), start = 0;
  function nb(i) { var r = Math.floor(i / N), c = i % N, o = [i]; if (r) o.push(i - N); if (r < N - 1) o.push(i + N); if (c) o.push(i - 1); if (c < N - 1) o.push(i + 1); return o; }
  presses.forEach(function (i) { nb(i).forEach(function (k) { on[k] = !on[k]; }); });
  if (!on.some(Boolean)) nb(presses[0] || 0).forEach(function (k) { on[k] = !on[k]; }); // never start dark
  start = on.filter(Boolean).length;
  function paint(k) {
    var c = cells[k], b = bases[k];
    c.style.background = on[k] ? gloss('#FFC83D') : 'radial-gradient(120% 85% at 28% 16%, rgba(255,255,255,0.95), rgba(255,255,255,0) 42%), linear-gradient(160deg, #ECEEF8, #D9DDF0 60%, #C9CEE6)';
    c.style.boxShadow = on[k] ? 'inset 0 2px 0 rgba(255,255,255,0.6), inset 0 -5px 10px rgba(150,90,0,0.2), 0 0 26px 3px rgba(255,200,61,0.7)' : 'inset 0 2px 0 rgba(255,255,255,0.9), inset 0 -5px 10px rgba(21,24,62,0.1)';
    b.style.background = on[k] ? 'linear-gradient(180deg, #E8A50C, #B97A00)' : 'linear-gradient(180deg, #C9CEE3, #ADB3CF)';
    b.style.boxShadow = on[k] ? '0 10px 16px -8px rgba(150,95,0,0.55)' : '0 10px 16px -9px rgba(21,24,62,0.45)';
  }
  cells.forEach(function (_, k) { paint(k); });
  function left() { return on.filter(Boolean).length; }
  function stats() { A.set({ stats: [{ k: 'Lights on', v: String(left()) }, { k: 'Moves', v: String(moves) }, { k: 'Par', v: String(par) }, { k: 'Best', v: best == null ? '—' : String(best) }], note: 'A tap flips a light and its four neighbours. Switch every light off.' }); }
  function calm() { breath.forEach(function (a) { a.cancel(); }); breath = []; }
  function breathe() { calm(); var n = left(); if (!A.motion || n < 1 || n > 3 || A.ended) return; on.forEach(function (v, k) { if (!v) return; var a = anim(cells[k], [{ filter: 'brightness(1)' }, { filter: 'brightness(1.16)' }], { duration: 760, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }); if (a) breath.push(a); }); }
  function sunrise() {
    for (var d = 0; d <= 2 * (N - 1); d++) (function (d) {
      A.later(function () {
        cells.forEach(function (c, k) { if (Math.floor(k / N) + k % N !== d) return; anim(c, [{ boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.9), 0 0 0 0 rgba(255,200,61,0)' }, { boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.9), 0 0 30px 6px rgba(255,200,61,0.85)' }, { boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.9), 0 0 0 0 rgba(255,200,61,0)' }], { duration: 560 }); FX.glint(c, { dur: 520 }); });
        A.sfx('chime', { f: pent(Math.min(d, 10), 523.25), vol: 0.035, pan: (d - (N - 1)) * 0.1 });
      }, d * 55);
    })(d);
    A.later(function () { A.sfx('fanfare'); }, (2 * N - 1) * 55 + 40);
  }
  B.addEventListener('click', function (e) {
    var i = e.target.dataset && e.target.dataset.i; if (i == null || A.ended) return; i = +i; moves++; calm();
    var list = nb(i); list.forEach(function (k) { on[k] = !on[k]; });
    var rest = left(), lit = list.filter(function (k) { return on[k]; }).length, pn = (i % N - (N - 1) / 2) * 0.2; A.progress(1 - rest / Math.max(1, start));
    if (A.motion) anim(cells[i], [{ translate: '0 0' }, { translate: '0 6.5%', offset: 0.3 }, { translate: '0 6.5%', offset: 0.45 }, { translate: '0 0' }], { duration: 230, easing: 'cubic-bezier(.3,.7,.4,1)' });
    A.sfx('key', { pan: pn }); A.haptic(10);
    var p0 = FX.at(cells[i]); FX.ring(p0.x, p0.y, { r0: p0.w * 0.3, r1: p0.w * 1.5, c: lit * 2 >= list.length ? 'rgba(245,165,10,0.55)' : 'rgba(61,90,254,0.35)', w: 3, life: 0.5 });
    list.forEach(function (k, j) { A.later(function () {
      paint(k); var c = cells[k];
      if (k !== i) anim(c, [{ scale: '1' }, { scale: '0.92' }, { scale: '1' }], { duration: 220, easing: 'ease-out' });
      if (on[k]) anim(c, [{ filter: 'brightness(0.75)' }, { filter: 'brightness(1.28)', offset: 0.35 }, { filter: 'brightness(0.96)', offset: 0.6 }, { filter: 'brightness(1.08)', offset: 0.8 }, { filter: 'brightness(1)' }], { duration: 300 });
      else { var q = FX.at(c); FX.burst(q.x, q.y - q.h * 0.1, { kind: 'ember', n: 2, colors: ['#FFC83D', '#FFB020'], speed: [4, 10], spread: 1.2, g: -18, drag: 0.97, life: [0.6, 1], size: [0.9, 1.4], jx: q.w * 0.25 }); }
    }, j ? 55 : 0); });
    A.later(function () { A.sfx('chime', { f: pent(Math.round((1 - rest / (N * N)) * 10), 392), vol: 0.032, pan: pn }); }, 60);
    stats();
    if (!rest) { A.stat('solves', 1, 'add'); if (moves <= par) A.stat('parBeats', 1, 'add'); var r = A.best(moves, true); best = r.best; stats(); A.later(sunrise, 120);
      A.pass({ score: moves }); A.end(true, { score: moves, detail: 'Dark in ' + moves + ' moves (par ' + par + ')' }); }
    else A.later(breathe, 360);
  });
  stats(); A.later(breathe, 400);
  return {};
};


// Every colour has its own note. The flood washes out in a wave; cells it swallows pop and splash droplets, and each new
// ring of captured cells drips one note higher, so a big capture plays a long rising run. Halfway and three quarters
// shine across the board.
G.flood = function (root, A) {
  var P = panel(root, 'padding:3.4%; display:flex; flex-direction:column; gap:3%;');
  // Candy palette: six hues spread round the wheel (cherry, tangerine, lemon, leaf, ocean, bubblegum) with different
  // lightness too, so no two read alike at a glance; one blue only, no purple.
  var N = A.L.n || 12, K = A.L.k || 6, LIM = 22, GREEDY = 0, COLS = ['#F0323C', '#FF8A1E', '#FFD43B', '#22B861', '#2E6BFF', '#FF4FB0'].slice(0, K), INK = ['#B91C1C', '#C2410C', '#8A6100', '#15803D', '#1D4ED8', '#BE185D'].slice(0, K);
  var wrap = el('div', 'flex:1; min-height:0; display:flex; align-items:center; justify-content:center;', P);
  var B = el('div', 'position:relative; height:100%; aspect-ratio:1 / 1; max-width:100%; display:grid; grid-template-columns:repeat(' + N + ', minmax(0, 1fr)); gap:1.2%; padding:1.6%; box-sizing:border-box; border-radius:18px; background:#E3E6F4; box-shadow:inset 0 2px 8px rgba(21,24,62,0.14);', wrap);
  var bar = el('div', 'flex:none; display:flex; justify-content:center; gap:3%;', P);
  var FX = A.fx(P); A.winSfx = 'fanfare'; A.loseSfx = 'softlose';
  var g = [], cells = [], moves = 0, best = A.prevBest(), marks = {}, warned = false;
  for (var i = 0; i < N * N; i++) { g.push(Math.floor(A.rnd() * K)); cells.push(el('div', 'aspect-ratio:1 / 1; border-radius:22%; transition:background .2s ease;', B)); }
  // Burp levels: the move limit is a greedy solver's count plus the level's slack, so every board can be flooded.
  (function () {
    var h = g.slice(), n = 0;
    function grow(arr) { var c0 = arr[0], seen = {}, q = [0], out = [0]; seen[0] = 1; while (q.length) { var k = q.pop(), r = Math.floor(k / N), c = k % N; [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(function (p) { if (p[0] < 0 || p[1] < 0 || p[0] >= N || p[1] >= N) return; var j = p[0] * N + p[1]; if (!seen[j] && arr[j] === c0) { seen[j] = 1; q.push(j); out.push(j); } }); } return out; }
    while (grow(h).length < N * N && n < 200) { var bestC = -1, bestS = -1, reg0 = grow(h); for (var c = 0; c < K; c++) { if (c === h[0]) continue; var t = h.slice(); reg0.forEach(function (j) { t[j] = c; }); var sz = grow(t).length; if (sz > bestS) { bestS = sz; bestC = c; } } reg0.forEach(function (j) { h[j] = bestC; }); n++; }
    GREEDY = n; LIM = n + (A.L.slack == null ? 3 : A.L.slack);
  })();
  function paint(k) { var c = cells[k]; c.style.background = gloss(COLS[g[k]]); c.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -2px 4px rgba(0,0,0,0.25)'; }
  cells.forEach(function (_, k) { paint(k); });
  var btns = COLS.map(function (col, k) { var b = el('button', 'width:11%; aspect-ratio:1 / 1; border-radius:50%; border:0; padding:0; cursor:pointer; background:' + marble(col) + '; box-shadow:' + MSH + '; transition:transform .15s ease;', bar); b.setAttribute('aria-label', 'Colour ' + (k + 1)); b.addEventListener('click', function () { pick(k); }); return b; });
  function region() { var c0 = g[0], seen = new Map([[0, 0]]), q = [0]; while (q.length) { var k = q.shift(), r = Math.floor(k / N), c = k % N; [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(function (p) { if (p[0] < 0 || p[1] < 0 || p[0] >= N || p[1] >= N) return; var j = p[0] * N + p[1]; if (!seen.has(j) && g[j] === c0) { seen.set(j, seen.get(k) + 1); q.push(j); } }); } return seen; }
  function stats() { var sz = region().size; A.set({ stats: [{ k: 'Moves', v: moves + ' / ' + LIM }, { k: 'Flooded', v: Math.round(100 * sz / (N * N)) + '%' }, { k: 'Best', v: best == null ? '—' : best + ' moves' }], note: 'Grow the region from the top-left corner. Fill the board within ' + LIM + ' moves.' }); }
  function mark() { btns.forEach(function (b, k) { b.style.transform = k === g[0] ? 'scale(0.82)' : 'scale(1)'; b.style.opacity = k === g[0] ? '0.45' : '1'; }); }
  function pick(k) {
    if (A.ended || k === g[0]) return; moves++;
    var before = region();
    before.forEach(function (_, j) { g[j] = k; });
    var reg = region(), fresh = [], far = 0, rings = {}, drops = 36, step = A.motion ? 22 : 0;
    reg.forEach(function (d, j) { if (d > far) far = d; if (!before.has(j)) { fresh.push(j); rings[d] = 1; } });
    A.sfx('click', { f: pent(k, 880) }); A.haptic(9); A.stat('bigCapture', fresh.length); A.progress(reg.size / (N * N));
    if (A.motion) anim(btns[k], [{ scale: '1' }, { scale: '0.86' }, { scale: '1.05' }, { scale: '1' }], { duration: 260, easing: 'ease-out' });
    reg.forEach(function (d, j) { A.later(function () {
      paint(j);
      if (before.has(j)) anim(cells[j], [{ transform: 'scale(1)' }, { transform: 'scale(0.84)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
      else {
        anim(cells[j], [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.4 }, { transform: 'scale(0.94)', offset: 0.72 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        if (drops-- > 0) { var q = FX.at(cells[j]); FX.burst(q.x, q.y, { kind: 'drop', n: 2, colors: [COLS[k], shade(COLS[k], 0.35)], speed: [14, 30], up: 22, g: 200, life: [0.35, 0.6], size: [0.45, 0.8] }); }
      }
    }, d * step); });
    var ds = Object.keys(rings).map(Number).sort(function (a, b) { return a - b; }), every = Math.max(1, Math.ceil(ds.length / 10));
    A.sfx('wash', { dur: 0.16 + far * step / 1000, size: fresh.length });
    ds.filter(function (_, n) { return n % every === 0; }).forEach(function (d, n) { A.later(function () { A.sfx('plip', { f: pent(n + k % 3, 660), vol: 0.8 }); }, d * step + 10); });
    if (fresh.length >= 6) {
      var cx = 0, cy = 0; fresh.forEach(function (j) { cx += j % N; cy += Math.floor(j / N); });
      var mid = cells[Math.round(cy / fresh.length) * N + Math.round(cx / fresh.length)];
      A.later(function () { var pr = P.getBoundingClientRect(), q = FX.at(mid); floatText(P, '+' + fresh.length, INK[k], q.x / pr.width * 100, q.y / pr.height * 100); }, far * step * 0.5);
      if (fresh.length >= 20) A.later(function () { FX.jolt(B, 2.5); }, far * step * 0.6);
    }
    var pct = Math.round(100 * reg.size / (N * N));
    [50, 75].forEach(function (m) { if (pct >= m && pct < 100 && !marks[m]) { marks[m] = 1; A.later(function () { A.sfx('chime', { f: pent(m === 50 ? 5 : 7, 523.25), vol: 0.04 }); FX.glint(B, { dur: 800, w: 30, a: 0.5 }); }, far * step + 80); } });
    mark(); stats();
    if (reg.size === N * N) { var r = A.best(moves, true); best = r.best; stats(); A.later(function () { FX.glint(B, { dur: 900, w: 36, a: 0.7 }); var q = FX.at(B); FX.burst(q.x, q.y, { kind: 'spark', n: 16, colors: ['#FFFFFF', '#FFE08A', COLS[k]], speed: [30, 70], g: 0, drag: 0.92, life: [0.5, 0.9], size: [0.9, 1.6], jx: q.w * 0.3, jy: q.h * 0.3 }); }, far * step); A.stat('spare', LIM - moves); A.pass({ score: moves }); A.end(true, { score: moves, par: GREEDY, detail: 'Flooded in ' + moves + ' moves (the computer needed ' + GREEDY + ')' }); }
    else if (moves >= LIM) A.end(false, { score: Math.round(100 * reg.size / (N * N)), detail: Math.round(100 * reg.size / (N * N)) + '% flooded after ' + LIM + ' moves' });
    else if (LIM - moves === 3 && !warned) { warned = true; floatText(P, '3 moves left', '#C2410C', 50, 10); }
  }
  A.key(function (e) { var k = +e.key; if (k >= 1 && k <= K) { pick(k - 1); return true; } });
  mark(); stats();
  return {};
};


// ─────────────────────────────── 7. Echo Sequence ───────────────────────────────
// Four bell pads. A lit pad presses in, rings and throws a ripple of its colour; a ring around the hub fills step by step
// as you answer, closes with a chime at the end of each round, and the eighth round ends with a victory lap.
G.echo = function (root, A) {
  var P = panel(root, 'display:flex; align-items:center; justify-content:center;');
  var B = el('div', 'position:relative; width:84%; aspect-ratio:1 / 1; border-radius:50%; background:radial-gradient(circle, #FFFFFF 0%, #E5E8F5 70%); box-shadow:inset 0 6px 0 rgba(255,255,255,0.9), 0 40px 60px -34px rgba(21,24,62,0.5), 0 0 0 10px #DEE2F2, 0 0 0 12px rgba(21,24,62,0.08);', P);
  var FX = A.fx(P); A.winSfx = ''; A.loseSfx = 'softlose';
  var PADS = [['#22C38E', 329.63, '0 0 0 100%', 'left:4%; top:4%;'], ['#FF5C6A', 261.63, '0 0 100% 0', 'right:4%; top:4%;'], ['#FFC83D', 220, '100% 0 0 0', 'left:4%; bottom:4%;'], ['#3D7BFF', 164.81, '0 100% 0 0', 'right:4%; bottom:4%;']];
  // border-radius corners: top-left pad rounds its top-left, etc.
  var RAD = ['100% 0 0 0', '0 100% 0 0', '0 0 0 100%', '0 0 100% 0'];
  var pads = PADS.map(function (p, i) { var e = el('div', 'position:absolute; ' + p[3] + ' width:44.5%; height:44.5%; border-radius:' + RAD[i] + '; background:' + gloss(p[0]) + '; box-shadow:' + GSH + '; filter:brightness(0.9) saturate(0.5); cursor:pointer; transition:filter .12s ease, box-shadow .12s ease, transform .22s cubic-bezier(.3,1.7,.5,1);', B); e.dataset.i = i; return e; });
  var hub = el('div', 'position:absolute; left:50%; top:50%; width:36%; height:36%; transform:translate(-50%,-50%); border-radius:50%; background:radial-gradient(circle at 40% 30%, #FFFFFF, #E4E8F6 75%); box-shadow:0 0 0 8px #EEF0F8, inset 0 3px 0 #FFFFFF, 0 14px 30px -10px rgba(21,24,62,0.4); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4%; color:#15132E; pointer-events:none;', B);
  // the progress ring sits on the hub's halo
  var SV = 'http://www.w3.org/2000/svg', svg = document.createElementNS(SV, 'svg'), CL = 2 * Math.PI * 46;
  svg.setAttribute('viewBox', '0 0 100 100'); svg.style.cssText = 'position:absolute; left:-6.5%; top:-6.5%; width:113%; height:113%; overflow:visible; transform:rotate(-90deg); pointer-events:none;';
  function circ(stroke, w) { var c = document.createElementNS(SV, 'circle'); c.setAttribute('cx', '50'); c.setAttribute('cy', '50'); c.setAttribute('r', '46'); c.setAttribute('fill', 'none'); c.setAttribute('stroke', stroke); c.setAttribute('stroke-width', w); svg.appendChild(c); return c; }
  circ('rgba(21,24,62,0.07)', '3.4'); var prog = circ('#22C38E', '3.6'); prog.setAttribute('stroke-linecap', 'round');
  prog.style.strokeDasharray = CL.toFixed(2); prog.style.strokeDashoffset = CL.toFixed(2); prog.style.transition = 'stroke-dashoffset .28s cubic-bezier(.3,1.3,.5,1), stroke .2s ease, opacity .2s ease';
  hub.appendChild(svg);
  var num = el('div', 'font:800 11cqw/1 ' + FONT + ';', hub, '0'), lab = el('div', 'font:700 3cqw/1 ' + BODY + '; color:#6B7090; letter-spacing:0.08em; text-transform:uppercase;', hub, 'Get ready');
  var seq = [], step = 0, mode = 'watch', GOAL = A.L.goal || 8, TEMPO = A.L.tempo || 1, best = A.prevBest() || 0, reached = false;
  function setProg(f, col) { prog.style.strokeDashoffset = (CL * (1 - f)).toFixed(2); if (col) prog.style.stroke = col; }
  function light(i, ms, mine) {
    var p = pads[i]; p.style.filter = 'brightness(1.25) saturate(1.1)'; p.style.boxShadow = GSH + ', 0 0 40px 8px ' + alpha(PADS[i][0], 0.8); p.style.transform = mine ? 'scale(0.965)' : 'scale(1.03)';
    A.sfx('bell', { f: PADS[i][1], pan: i % 2 ? 0.35 : -0.35 });
    var q = FX.at(p); FX.ring(q.x, q.y, { r0: q.w * 0.12, r1: q.w * 0.62, c: alpha(PADS[i][0], 0.65), w: 3.5, life: 0.5 });
    if (mine) { A.haptic(10); FX.burst(q.x, q.y, { kind: 'spark', n: 3, colors: [PADS[i][0], '#FFFFFF'], speed: [10, 24], g: 0, drag: 0.9, life: [0.3, 0.5], size: [0.7, 1.1] }); }
    A.later(function () { p.style.filter = 'brightness(0.9) saturate(0.5)'; p.style.boxShadow = GSH; p.style.transform = 'scale(1)'; }, ms || 320);
  }
  function stats() { A.set({ stats: [{ k: 'Round', v: seq.length + ' / ' + GOAL }, { k: 'Best', v: String(best) }], note: 'Watch the pads, then play the same order back. Keys 1 to 4 work too.' }); }
  function round() {
    mode = 'watch'; lab.textContent = 'Watch'; seq.push(Math.floor(A.rnd() * 4)); num.textContent = String(seq.length); bump(num); stats();
    setProg(0, '#22C38E'); prog.style.opacity = '0.35';
    var gap = Math.max(210, (560 - seq.length * 25) * TEMPO);
    seq.forEach(function (s, k) { A.later(function () { light(s, gap * 0.62); }, 500 + k * gap); });
    A.later(function () { mode = 'play'; step = 0; lab.textContent = 'Your turn'; prog.style.opacity = '1'; anim(lab, [{ opacity: 0.4, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' }); }, 500 + seq.length * gap);
  }
  function closeRound() {
    setProg(1, '#F5B70A'); bump(num, 1.18);
    var q = FX.at(hub); FX.burst(q.x, q.y, { kind: 'spark', n: 10, colors: PADS.map(function (p) { return p[0]; }), speed: [30, 55], g: 0, drag: 0.9, life: [0.4, 0.7], size: [0.8, 1.4] });
    FX.ring(q.x, q.y, { r0: q.w * 0.5, r1: q.w * 0.78, c: 'rgba(245,183,10,0.7)', w: 3, life: 0.45 });
    A.sfx('chime', { f: pent(Math.min(9, seq.length + 1), 523.25), vol: 0.035 });
  }
  function lap() {
    [0, 1, 3, 2, 0, 1, 3, 2].forEach(function (p, k) { A.later(function () { light(p, 120); }, 120 + k * 70); });
    A.later(function () {
      pads.forEach(function (p, i) { p.style.filter = 'brightness(1.25) saturate(1.1)'; p.style.boxShadow = GSH + ', 0 0 40px 8px ' + alpha(PADS[i][0], 0.8); });
      var q = FX.at(hub); FX.burst(q.x, q.y, { kind: 'conf', n: 40, colors: PADS.map(function (p) { return p[0]; }).concat(['#FFFFFF']), speed: [45, 95], g: 110, drag: 0.975, life: [1, 1.7], size: [1, 1.6] });
      setProg(1, '#F5B70A'); A.sfx('fanfare');
    }, 120 + 8 * 70);
  }
  function press(i) {
    if (mode !== 'play' || A.ended) return; light(i, 200, true);
    if (i !== seq[step]) {
      mode = 'over'; A.sfx('buzz'); setProg(Math.max(0.04, step / seq.length), '#FF5C6A');
      pads.forEach(function (p) { anim(p, [{ filter: 'brightness(0.9) saturate(0.5)' }, { filter: 'brightness(1.05) saturate(1.2) hue-rotate(-40deg)' }, { filter: 'brightness(0.9) saturate(0.5)' }], { duration: 500 }); }); shake(B);
      var done = seq.length - 1, r = A.best(done, false); best = r.best; lab.textContent = 'Missed'; stats();
      return A.end(done >= GOAL, { score: done, detail: done + (done === 1 ? ' step' : ' steps') + ' remembered' });
    }
    step++; setProg(step / seq.length); if (step === seq.length) { A.stat('steps', seq.length); A.progress(seq.length / GOAL); }
    if (step === seq.length) {
      mode = 'wait';
      // Burp: the goal round plays the victory lap and passes the level, then the sequence keeps growing for a record.
      if (seq.length >= GOAL && !reached) { reached = true; var b = A.best(seq.length, false); best = b.best; stats(); lab.textContent = 'Level cleared'; lap(); A.pass({ score: seq.length }); A.later(function () { lab.textContent = 'Keep going'; }, 1400); A.later(round, 2100); return; }
      lab.textContent = 'Nice'; A.later(closeRound, 140); A.later(round, 800);
    }
  }
  B.addEventListener('pointerdown', function (e) { var i = e.target.dataset && e.target.dataset.i; if (i != null) press(+i); });
  A.key(function (e) { var k = +e.key; if (k >= 1 && k <= 4) { press(k - 1); return true; } });
  stats(); A.later(round, 700);
  return {};
};

// Glass that clinks when it lifts. A pour tilts, runs a stream into the other tube and fills it from the bottom up with a
// gurgle whose pitch rises as the tube fills (a shorter air column rings higher), a splash and a few bubbles; the surface
// sloshes when it settles. A finished tube gets a cork that drops in with a pop.
G.sort = function (root, A) {
  var P = panel(root, 'display:flex; align-items:flex-end; justify-content:center; gap:' + ((A.L.colors || 4) + (A.L.empty || 2) > 8 ? 2 : 3.4) + '%; padding:7% 3% 9%;');
  var FX = A.fx(P); A.winSfx = ''; A.loseSfx = 'softlose';
  // Burp levels: 3 to 9 colours, tubes of 4 (5 on the hardest boards) and two empty tubes.
  var COLS = ['#FF5C8A', '#FFC83D', '#22C38E', '#3D7BFF', '#FF8A1E', '#8B5CF6', '#14C8C8', '#F0323C', '#8A5A3C', '#F4F1EA'], NC = Math.min(10, A.L.colors || 4), CAP = A.L.cap || 4, EMPTY = A.L.empty || 2, NT = NC + EMPTY;
  function solvable(st) {
    var seen = new Set(), stack = [st], n = 0;
    function key(s) { return s.map(function (t) { return t.join(''); }).sort().join('|'); }
    function done(s) { return s.every(function (t) { return !t.length || (t.length === CAP && t.every(function (x) { return x === t[0]; })); }); }
    while (stack.length && n++ < BUDGET) {
      var s = stack.pop(); if (done(s)) return true; var k = key(s); if (seen.has(k)) continue; seen.add(k);
      for (var i = 0; i < NT; i++) { var a = s[i]; if (!a.length) continue; var top = a[a.length - 1]; if (a.every(function (x) { return x === top; }) && a.length === CAP) continue;
        for (var j = 0; j < NT; j++) { if (i === j) continue; var b = s[j]; if (b.length >= CAP || (b.length && b[b.length - 1] !== top)) continue; if (!b.length && a.every(function (x) { return x === top; })) continue;
          var ns = s.map(function (t) { return t.slice(); }); while (ns[i].length && ns[i][ns[i].length - 1] === top && ns[j].length < CAP) ns[j].push(ns[i].pop()); stack.push(ns); } }
    }
    return false;
  }
  var tubes = null, BUDGET = NC <= 6 ? 60000 : 20000, last = null, TRIES = NC <= 6 ? 40 : 6;
  for (var tries = 0; tries < TRIES && !tubes; tries++) {
    var bag = [], cand = [];
    for (var c0 = 0; c0 < NC; c0++) for (var u = 0; u < CAP; u++) bag.push(c0);
    shuffle(bag, A.rnd);
    for (var i = 0; i < NC; i++) cand.push(bag.slice(i * CAP, i * CAP + CAP)); for (var e0 = 0; e0 < EMPTY; e0++) cand.push([]);
    var easy = cand.slice(0, NC).some(function (t) { return t.every(function (x) { return x === t[0]; }); });
    if (!easy) { last = cand; if (solvable(cand)) tubes = cand; }
  }
  // A deal the solver could not prove within its budget gets one more empty tube, which makes it comfortably solvable.
  if (!tubes) { tubes = last || [[0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 3, 2], [2, 3, 0, 1], [], []]; tubes.push([]); NT = tubes.length; }
  var els = [], sel = -1, busy = false, moves = 0, hist = [], best = A.prevBest();
  tubes.forEach(function (_, i) {
    var t = el('div', 'position:relative; width:' + Math.min(12.5, 78 / NT).toFixed(2) + '%; height:100%; display:flex; align-items:flex-end; cursor:pointer; transition:transform .22s cubic-bezier(.3,1.4,.5,1);', P);
    var glass = el('div', 'position:relative; width:100%; height:100%; border-radius:12px 12px 999px 999px / 12px 12px 24% 24%; border:2px solid rgba(90,100,170,0.32); border-top-color:rgba(90,100,170,0.5); background:linear-gradient(90deg, rgba(255,255,255,0.85), rgba(255,255,255,0.4) 40%, rgba(255,255,255,0.7)); box-shadow:inset 0 -6px 14px rgba(21,24,62,0.08), 0 18px 26px -16px rgba(21,24,62,0.45); overflow:hidden; display:flex; flex-direction:column-reverse; padding:0 7% 9%; box-sizing:border-box; gap:2px;', t);
    el('div', 'position:absolute; left:16%; top:6%; width:12%; height:70%; border-radius:999px; background:linear-gradient(180deg, rgba(255,255,255,0.55), rgba(255,255,255,0)); pointer-events:none; z-index:3;', t);
    t.dataset.i = i; glass.dataset.i = i; els.push({ t: t, g: glass, cap: null });
    t.addEventListener('click', function () { tap(i); });
  });
  function paint(i) {
    var g = els[i].g; g.innerHTML = '';
    tubes[i].forEach(function (c, k) { var top = k === tubes[i].length - 1, bot = k === 0; el('div', 'flex:none; height:calc(' + (88 / CAP) + '% - 2px); border-radius:' + (bot ? '4px 4px 999px 999px / 4px 4px 40% 40%' : '4px') + '; background:linear-gradient(90deg, ' + shade(COLS[c], -0.25) + ', ' + COLS[c] + ' 35%, ' + shade(COLS[c], 0.25) + ' 60%, ' + shade(COLS[c], -0.15) + '); box-shadow:inset 0 ' + (top ? '4px 0 ' + alpha('#FFFFFF', 0.45) : '0 0 transparent') + ';', g); });
  }
  tubes.forEach(function (_, i) { paint(i); });
  function full(i) { var t = tubes[i]; return t.length === CAP && t.every(function (x) { return x === t[0]; }); }
  function done() { return tubes.every(function (t) { return !t.length || (t.length === CAP && t.every(function (x) { return x === t[0]; })); }); }
  function stats() { A.set({ stats: [{ k: 'Moves', v: String(moves) }, { k: 'Sorted', v: tubes.filter(function (t) { return t.length === CAP && t.every(function (x) { return x === t[0]; }); }).length + ' / ' + NC }, { k: 'Best', v: best == null ? '—' : best + ' moves' }], note: 'Pour the top colour onto the same colour or into an empty tube. One colour per tube wins.' }); }
  function lift(i, up) { els[i].t.style.transform = up ? 'translateY(-9%)' : 'translateY(0)'; }
  function canPour(a, b) { var A1 = tubes[a], B1 = tubes[b]; return A1.length && B1.length < CAP && (!B1.length || B1[B1.length - 1] === A1[A1.length - 1]); }
  function pan(i) { return (i - (NT - 1) / 2) * 0.16; }
  function capOn(i) {
    var col = COLS[tubes[i][0]], c = el('div', 'position:absolute; left:14%; right:14%; top:-7%; height:8%; border-radius:5px 5px 3px 3px; background:linear-gradient(90deg, #A9824E, #E2C79C 38%, #C9A574 70%, #9C7646); box-shadow:inset 0 2px 0 rgba(255,255,255,0.45), inset 0 -2px 3px rgba(80,50,10,0.35), 0 4px 6px -3px rgba(21,24,62,0.45); z-index:4; pointer-events:none;', els[i].t);
    els[i].cap = c;
    anim(c, [{ transform: 'translateY(-260%)', opacity: 0, easing: 'cubic-bezier(.55,0,1,.45)' }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: 0.55 }, { transform: 'translateY(6%) scale(1.06,0.8)', offset: 0.66 }, { transform: 'translateY(-16%) scale(0.98,1.04)', offset: 0.83 }, { transform: 'translateY(0) scale(1)' }], { duration: A.motion ? 480 : 1 });
    A.later(function () { if (!c.isConnected) return; A.sfx('cork', { pan: pan(i) }); var q = FX.at(c); FX.burst(q.x, q.y, { kind: 'spark', n: 8, colors: [col, '#FFE08A', '#FFFFFF'], speed: [20, 44], g: 0, drag: 0.9, life: [0.35, 0.65], size: [0.8, 1.4] }); FX.ring(q.x, q.y, { r0: q.w * 0.3, r1: q.w * 0.9, c: alpha(col, 0.8), w: 2.5, life: 0.4 }); }, A.motion ? 265 : 0);
  }
  function capOff(i) { var c = els[i].cap; if (!c) return; els[i].cap = null; A.sfx('pluck', { pan: pan(i) }); var a = anim(c, [{ transform: 'translateY(0) rotate(0deg)', opacity: 1 }, { transform: 'translateY(-220%) rotate(-24deg)', opacity: 0 }], { duration: A.motion ? 320 : 1, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }); var kill = function () { c.remove(); }; if (a) a.onfinish = kill; else kill(); }
  function caps() { tubes.forEach(function (_, i) { if (full(i) && !els[i].cap) capOn(i); else if (!full(i) && els[i].cap) capOff(i); }); }
  // the pour itself: the source drains from the top, a stream runs into the target, which fills from the bottom up
  function pourFx(a, i, n, was, c, fin) {
    var T = A.motion ? 200 + 110 * n : 1, col = COLS[c], sg = els[a].g, sk = sg.children.length, q, blk;
    for (q = 0; q < n; q++) { blk = sg.children[sk - 1 - q]; if (blk) { blk.style.transformOrigin = '50% 100%'; anim(blk, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: T / n, delay: q * T / n, fill: 'forwards', easing: 'linear' }); } }
    paint(i);
    var tg = els[i].g, kids = tg.children, gb = FX.at(tg), r0 = kids[was] ? FX.at(kids[was]) : gb, r1 = kids[kids.length - 1] ? FX.at(kids[kids.length - 1]) : gb;
    var surf0 = r0.y + r0.h / 2, surf1 = r1.y - r1.h / 2, topY = gb.y - gb.h / 2 - gb.h * 0.08;
    for (q = 0; q < n; q++) { blk = kids[was + q]; if (blk) { blk.style.transformOrigin = '50% 100%'; anim(blk, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: T / n, delay: q * T / n, fill: 'backwards', easing: 'cubic-bezier(.3,.6,.6,1)' }); } }
    A.sfx('pour', { dur: Math.max(0.25, T / 1000 + 0.08), f0: 420 + 150 * was, f1: 420 + 150 * (was + n), pan: pan(i) });
    if (A.motion) {
      var sw = Math.max(3, gb.w * 0.16), h0 = Math.max(4, surf0 - topY), h1 = Math.max(4, surf1 - topY);
      var s = el('div', 'position:absolute; left:' + (gb.x - sw / 2).toFixed(1) + 'px; top:' + topY.toFixed(1) + 'px; width:' + sw.toFixed(1) + 'px; height:' + h0.toFixed(1) + 'px; border-radius:' + sw.toFixed(1) + 'px; background:linear-gradient(90deg, ' + shade(col, -0.2) + ', ' + col + ' 40%, ' + shade(col, 0.35) + ' 60%, ' + shade(col, -0.1) + '); box-shadow:0 0 6px ' + alpha(col, 0.35) + '; transform-origin:50% 0; z-index:30; pointer-events:none;', P);
      anim(s, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 90, easing: 'ease-out' });
      anim(s, [{ height: h0.toFixed(1) + 'px' }, { height: h1.toFixed(1) + 'px' }], { duration: T, fill: 'forwards', easing: 'linear' });
      A.later(function () { var e = anim(s, [{ opacity: 1, scale: '1 1', translate: '0 0' }, { opacity: 0, scale: '0.2 0.6', translate: '0 40%' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }); var kill = function () { s.remove(); }; if (e) e.onfinish = kill; else kill(); }, T);
      for (q = 0; q * 130 < T - 40; q++) (function (k) { A.later(function () { var y = surf0 + (surf1 - surf0) * Math.min(1, (70 + k * 130) / T); FX.burst(gb.x, y, { kind: 'drop', n: k ? 2 : 7, colors: [col, shade(col, 0.35)], speed: [14, 32], spread: 2.2, g: 220, life: [0.3, 0.55], size: [0.45, 0.85] }); }, 70 + k * 130); })(q);
    }
    A.later(function () {
      paint(a);
      var tp = kids[kids.length - 1];
      if (A.motion) {
        if (tp) anim(tp, [{ transform: 'skewY(0deg)' }, { transform: 'skewY(-5deg)' }, { transform: 'skewY(3.5deg)' }, { transform: 'skewY(-1.5deg)' }, { transform: 'skewY(0deg)' }], { duration: 620, easing: 'ease-out' });
        for (var b = 0; b < 4; b++) (function (b) { A.later(function () { var bot = gb.y + gb.h / 2 - gb.h * 0.08, y0 = surf1 + (bot - surf1) * (0.35 + Math.random() * 0.55); FX.bubble(gb.x + (Math.random() - 0.5) * gb.w * 0.45, y0, surf1 + 2, { s: 0.45 + Math.random() * 0.45, v: 16 + Math.random() * 10 }); }, b * 90); })(b);
      }
      A.sfx('plip', { f: 1200 + Math.random() * 400, vol: 0.5, pan: pan(i) });
      A.later(fin, A.motion ? 120 : 1);
    }, T);
  }
  function tap(i) {
    if (busy || A.ended) return;
    if (sel < 0) {
      if (!tubes[i].length) { shake(els[i].t); A.sfx('thud', { pan: pan(i) }); return; }
      sel = i; lift(i, true); A.sfx('clink', { pan: pan(i) }); A.haptic(8);
      if (A.motion) anim(els[i].t, [{ rotate: '0deg' }, { rotate: '-2.4deg' }, { rotate: '1.5deg' }, { rotate: '-0.6deg' }, { rotate: '0deg' }], { duration: 440, easing: 'ease-out' });
      return;
    }
    if (sel === i) { lift(i, false); sel = -1; A.sfx('clink', { f: 1900, vol: 0.5, pan: pan(i) }); return; }
    var a = sel; sel = -1;
    if (!canPour(a, i)) { lift(a, false); shake(els[i].t); A.sfx('thud', { pan: pan(i) }); return; }
    busy = true; if (els[a].cap) capOff(a);
    var dx = els[i].t.offsetLeft - els[a].t.offsetLeft, dir = dx > 0 ? 1 : -1;
    var an = anim(els[a].t, [{ transform: 'translateY(-9%) rotate(0deg)' }, { transform: 'translate(' + (dx - dir * els[a].t.offsetWidth * 0.9) + 'px, -26%) rotate(' + dir * 58 + 'deg)' }], { duration: A.motion ? 280 : 1, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    A.sfx('whoosh', { dur: 0.22, vol: 0.4, pan: pan(i) }); A.haptic(10);
    A.later(function () {
      var top = tubes[a][tubes[a].length - 1], n = 0, was = tubes[i].length; while (tubes[a].length && tubes[a][tubes[a].length - 1] === top && tubes[i].length < CAP) { tubes[i].push(tubes[a].pop()); n++; }
      hist.push([a, i, n]); moves++;
      pourFx(a, i, n, was, top, function () {
        if (an) an.cancel(); lift(a, false); busy = false; stats();
        if (full(i)) { bump(els[i].t, 1.06); FX.glint(els[i].g, { dur: 700, w: 60, a: 0.6 }); A.sfx('chime', { f: pent(2 + tubes.filter(function (_, j) { return full(j); }).length, 523.25), vol: 0.045, pan: pan(i) }); A.haptic([10, 30, 10]); }
        caps();
        A.progress(tubes.filter(function (_, j) { return full(j); }).length / NC);
        if (done()) {
          A.stat('solves', 1, 'add'); A.stat('colors', NC); var r = A.best(moves, true); best = r.best; stats(); A.pass({ score: moves }); A.end(true, { score: moves, detail: 'Sorted in ' + moves + ' moves' });
          A.later(function () { els.forEach(function (e, j) { A.later(function () { anim(e.t, [{ translate: '0 0' }, { translate: '0 -7%', offset: 0.4 }, { translate: '0 0' }], { duration: 380, easing: 'cubic-bezier(.3,.7,.4,1)' }); A.sfx('clink', { f: pent(j + 3, 1046.5), vol: 0.6, pan: pan(j) }); }, j * 60); }); A.later(function () { A.sfx('fanfare'); }, NT * 60 + 80); }, 200);
        }
      });
    }, A.motion ? 300 : 1);
  }
  stats();
  return { undo: function () { if (busy || !hist.length || A.ended) return; var h = hist.pop(); for (var k = 0; k < h[2]; k++) tubes[h[0]].push(tubes[h[1]].pop()); moves++; if (sel >= 0) { lift(sel, false); sel = -1; } paint(h[0]); paint(h[1]); stats(); caps(); A.sfx('whoosh', { down: true, dur: 0.18 }); A.sfx('plip', { f: 900, vol: 0.5, pan: pan(h[0]) }); } };
};


// Slabs tuned to one note each: a slide swishes and stops with a woody knock and a small squash, a tile that reaches its
// home glints and keeps a soft ring, and the solve plays 1 to 8 as a rising scale before a gold ninth tile closes the gap.
G.slide = function (root, A) {
  var P = panel(root, 'padding:4%;');
  var B = el('div', 'position:relative; width:100%; height:100%; border-radius:22px; background:#E3E6F4; box-shadow:inset 0 2px 8px rgba(21,24,62,0.14);', P);
  var FX = A.fx(P); A.winSfx = ''; A.loseSfx = 'softlose';
  // Burp levels: 3×3 (levels 1–40), the classic 15 puzzle (41–80) and 5×5 (81–100), scrambled by more random moves as you climb.
  var N = A.L.n || 3, NV = N * N - 1, GAP = N > 4 ? 2.2 : 3, CP = (100 - GAP * (N + 1)) / N, st = [], moves = 0, hist = [], best = A.prevBest(), tiles = {}, GOALS = '', PAR = 0;
  for (var q0 = 1; q0 <= NV; q0++) st.push(q0); st.push(0); GOALS = st.join();
  function pos(i) { return GAP + i * (CP + GAP); }
  // one colour per target row (lighter towards the right), so the finished picture reads as stripes
  var ROWPAL = ['#5B7CFF', '#22C38E', '#FF8A3D', '#FF5C8A', '#8B5CF6'], COL = [];
  for (var q1 = 0; q1 < NV; q1++) COL.push(shade(ROWPAL[Math.floor(q1 / N) % ROWPAL.length], (q1 % N) * 0.09 - 0.08));
  function tsh(v, home) { if (tiles[v] && tiles[v].dataset.g3) { tiles[v].style.filter = (home ? 'drop-shadow(0 0 5px rgba(255,255,255,0.95)) ' : '') + 'drop-shadow(0 7px 7px rgba(21,24,62,0.32))'; return 'none'; } return GSH + ', 0 5px 0 ' + shade(COL[v - 1], -0.32) + (home ? ', inset 0 0 0 3px rgba(255,255,255,0.6)' : ''); }
  for (var v = 1; v <= NV; v++) { tiles[v] = el('div', 'position:absolute; width:' + CP + '%; height:' + CP + '%; border-radius:16%; display:flex; align-items:center; justify-content:center; font:800 ' + (39 / N).toFixed(2) + 'cqw/1 ' + FONT + '; color:#FFFFFF; text-shadow:0 3px 0 rgba(0,0,0,0.22); background:' + gloss(COL[v - 1]) + '; box-shadow:' + tsh(v) + '; cursor:pointer; transition:left .15s cubic-bezier(.2,.9,.3,1.1), top .15s cubic-bezier(.2,.9,.3,1.1), box-shadow .3s ease;', B, String(v)); tiles[v].dataset.v = v; }
  function place() { st.forEach(function (v, i) { if (v) { tiles[v].style.left = pos(i % N) + '%'; tiles[v].style.top = pos(Math.floor(i / N)) + '%'; } }); }
  function nbs(i) { var r = Math.floor(i / N), c = i % N, o = []; if (r) o.push(i - N); if (r < N - 1) o.push(i + N); if (c) o.push(i - 1); if (c < N - 1) o.push(i + 1); return o; }
  var prev = -1; for (var k = 0; k < (A.L.shuffle || 90); k++) { var z = st.indexOf(0), opts = nbs(z).filter(function (x) { return x !== prev; }), m = opts[Math.floor(A.rnd() * opts.length)]; st[z] = st[m]; st[m] = 0; prev = z; }
  if (st.join() === GOALS) { var z0 = st.indexOf(0); st[z0] = st[z0 - 1]; st[z0 - 1] = 0; }
  (function () { var md = 0; st.forEach(function (v, i) { if (!v) return; var h = v - 1; md += Math.abs(Math.floor(h / N) - Math.floor(i / N)) + Math.abs(h % N - i % N); }); PAR = Math.min(A.L.shuffle || 90, Math.round(md * 1.6) + N); })();
  place(); st.forEach(function (v, i) { if (v) tiles[v].style.boxShadow = tsh(v, v === i + 1); });
  // glossy 3D tiles (burp/games/_lib/gloss3d.js, the studio-lit lacquer recipe): each slab with its number embossed is
  // drawn once and used as the tile's picture; without WebGL the CSS tiles above stay
  if (window.BURP && BURP.gloss3d) BURP.gloss3d.ready(function () { for (var v2 = 1; v2 <= NV; v2++) { var u = BURP.gloss3d.url('tile', { c: COL[v2 - 1], label: v2, size: 256 }), t2 = tiles[v2]; if (!u || !t2 || !t2.isConnected) continue; t2.style.background = 'url(' + u + ') center / 100% 100% no-repeat'; t2.style.color = 'transparent'; t2.style.textShadow = 'none'; t2.dataset.g3 = '1'; } st.forEach(function (v3, i3) { if (v3 && tiles[v3].dataset.g3) tiles[v3].style.boxShadow = tsh(v3, v3 === i3 + 1); }); });
  function solved() { return st.join() === GOALS; }
  function inPlace() { var n = 0; st.forEach(function (v, i) { if (v && v === i + 1) n++; }); return n; }
  function stats() { A.set({ stats: [{ k: 'Moves', v: String(moves) }, { k: 'In place', v: inPlace() + ' / ' + NV }, { k: 'Par', v: String(PAR) }, { k: 'Best', v: best == null ? '—' : best + ' moves' }], note: 'Slide the tiles into the gap until they read 1 to ' + NV + '. Arrow keys work too.' }); }
  // the gold ninth tile fills the gap: the picture is complete
  function ninth() {
    var t = el('div', 'position:absolute; left:' + pos(N - 1) + '%; top:' + pos(N - 1) + '%; width:' + CP + '%; height:' + CP + '%; border-radius:16%; display:flex; align-items:center; justify-content:center; background:' + gloss('#FFC83D') + '; box-shadow:' + GSH + ', 0 5px 0 #C98A06, 0 0 30px rgba(255,200,61,0.65); z-index:3; pointer-events:none;', B, '<svg viewBox="0 0 24 24" width="46%" height="46%" fill="none" stroke="#7A4A00" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
    anim(t, [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.6 }, { transform: 'scale(0.96)', offset: 0.82 }, { transform: 'scale(1)' }], { duration: A.motion ? 420 : 1, easing: 'ease-out' });
    A.sfx('fanfare'); A.haptic([12, 40, 18]);
    A.later(function () { var p = FX.at(t); FX.ring(p.x, p.y, { rect: { w: p.w, h: p.h, r: p.w * 0.16 }, r0: 0, r1: p.w * 0.4, c: 'rgba(245,165,10,0.9)', w: 4, life: 0.6 }); FX.burst(p.x, p.y, { kind: 'spark', n: 12, colors: ['#FFE08A', '#FFFFFF', '#FFC83D'], speed: [24, 56], g: 0, drag: 0.9, life: [0.4, 0.8], size: [0.9, 1.6] }); FX.glint(t, { dur: 600 }); }, 240);
  }
  function moveIdx(i, rec) {
    var z = st.indexOf(0); if (nbs(z).indexOf(i) < 0 || A.ended) return false;
    var v = st[i], hz = Math.abs(z - i) === 1, home = v === z + 1, t = tiles[v];
    st[z] = st[i]; st[i] = 0; moves++; if (rec !== false) hist.push(z); place(); A.sfx('whoosh', { dur: 0.09, vol: 0.3 }); A.haptic(9); stats();
    A.later(function () {
      A.sfx('wood', { k: (v - 1) % 10, pan: (z % N - (N - 1) / 2) * 0.35 }); A.progress(inPlace() / NV);
      FX.squish(t, { axis: hz ? 'x' : 'y', k: 0.75, dur: 260 });
      var p = FX.at(t), dx = hz ? (z > i ? 1 : -1) : 0, dy = hz ? 0 : (z > i ? 1 : -1);
      FX.burst(p.x + dx * p.w * 0.5, p.y + dy * p.h * 0.5, { kind: 'dust', n: 3, colors: '#B4B9D6', speed: [4, 10], g: 0, drag: 0.9, life: [0.35, 0.55], size: [1.2, 2], jx: dy ? p.w * 0.3 : 2, jy: dx ? p.h * 0.3 : 2 });
      t.style.boxShadow = tsh(v, home);
      if (home) { FX.glint(t, { dur: 520 }); A.sfx('chime', { f: pent((v - 1) % 9 + 4, 392), vol: 0.028 }); }
    }, 125);
    if (solved()) {
      var r = A.best(moves, true); best = r.best; stats();
      var stp = N > 3 ? 32 : 50;
      for (var j = 1; j <= NV; j++) (function (j) { A.later(function () { FX.squish(tiles[j], { k: 0.6, dur: 300 }); FX.glint(tiles[j], { dur: 480 }); A.sfx('wood', { k: (j - 1) % 10 }); }, 90 + j * stp); })(j);
      A.later(ninth, 90 + (NV + 1) * stp + 20);
      A.stat('solves', 1, 'add'); if (N >= 4) A.stat('bigSolves', 1, 'add');
      A.pass({ score: moves }); A.end(true, { score: moves, par: PAR, detail: 'Solved in ' + moves + ' moves (par ' + PAR + ')' });
    }
    return true;
  }
  B.addEventListener('click', function (e) { var v = e.target.dataset && e.target.dataset.v; if (!v) return; var i = st.indexOf(+v); if (!moveIdx(i)) { shake(tiles[v]); if (!A.ended) A.sfx('thud'); } });
  A.key(function (e) { var z = st.indexOf(0), r = Math.floor(z / N), c = z % N, t = { ArrowUp: r < N - 1 ? z + N : -1, ArrowDown: r ? z - N : -1, ArrowLeft: c < N - 1 ? z + 1 : -1, ArrowRight: c ? z - 1 : -1 }[e.key]; if (t == null) return; if (t >= 0) moveIdx(t); else if (!A.ended) A.sfx('thud'); return true; });
  stats();
  return { undo: function () { if (!hist.length || A.ended) return; var to = hist.pop(); moveIdx(to, false); } };
};


// ─────────────────────────────── 10. Code Breaker ───────────────────────────────
// Pegs drop into their holes with a plastic snap that climbs across the row; the check builds a short swell, then the
// markers tick in one by one (gold ones ring); a cracked code unlocks with a click and a rising chime per peg.
G.code = function (root, A) {
  var P = panel(root, 'display:flex; flex-direction:column; gap:2.2%; padding:3.4% 4%;');
  var FX = A.fx(P); A.winSfx = ''; A.loseSfx = 'softlose';
  // Burp levels: 3 to 5 pegs, 4 to 8 colours, 10 down to 6 tries; repeats come in from world 3.
  var NP = A.L.pegs || 4, DUP = A.L.dup !== false, COLS = ['#F0323C', '#FF8A1E', '#FFD43B', '#22B861', '#2E6BFF', '#FF4FB0', '#8B5CF6', '#14C8C8'].slice(0, A.L.colors || 6), TRIES = A.L.tries || 7, best = A.prevBest();
  var IDX = []; for (var q0 = 0; q0 < NP; q0++) IDX.push(q0);
  var secret = DUP ? IDX.map(function () { return Math.floor(A.rnd() * COLS.length); }) : shuffle(COLS.map(function (_, i) { return i; }), A.rnd).slice(0, NP), row = 0, guess = [], rows = [], checking = false;
  var board = el('div', 'flex:1; min-height:0; display:flex; flex-direction:column; gap:1.6%;', P);
  for (var r = 0; r < TRIES; r++) {
    var R = el('div', 'position:relative; flex:1; min-height:0; display:flex; align-items:center; gap:3%; padding:0 3%; border-radius:14px; background:#EEF0F8; transition:background .2s ease, box-shadow .2s ease;', board);
    el('div', 'width:6%; font:700 max(10.5px, 2.8cqw)/1 \'Red Hat Mono\', monospace; color:#6B7090;', R, String(r + 1));
    var slots = []; for (var k = 0; k < NP; k++) { var s = el('div', 'height:72%; aspect-ratio:1 / 1; border-radius:50%; background:radial-gradient(circle at 50% 70%, #DADDEF, #C4C9E1 72%); box-shadow:inset 0 3px 6px rgba(21,24,62,0.22); cursor:pointer;', R); s.dataset.k = k; s.dataset.r = r; slots.push(s); }
    var fb = el('div', 'margin-left:auto; height:66%; aspect-ratio:' + (NP > 4 ? '3 / 2' : '1 / 1') + '; display:grid; grid-template-columns:repeat(' + (NP > 4 ? 3 : 2) + ', 1fr); gap:14%;', R), pegs = [];
    for (k = 0; k < NP; k++) pegs.push(el('div', 'border-radius:50%; background:rgba(21,24,62,0.1); box-shadow:inset 0 1px 2px rgba(21,24,62,0.25);', fb));
    rows.push({ R: R, slots: slots, pegs: pegs });
  }
  var pal = el('div', 'flex:none; display:flex; align-items:center; gap:2.6%;', P);
  COLS.forEach(function (c, i) { var b = el('button', 'width:' + (COLS.length > 6 ? 8.4 : 10) + '%; aspect-ratio:1 / 1; border:0; padding:0; border-radius:50%; background:' + marble(c) + '; box-shadow:' + MSH + '; cursor:pointer;', pal); b.setAttribute('aria-label', 'Colour ' + (i + 1)); b.addEventListener('click', function () { if (A.motion) anim(b, [{ scale: '1' }, { scale: '0.86' }, { scale: '1.05' }, { scale: '1' }], { duration: 240, easing: 'ease-out' }); add(i); }); });
  var check = el('button', 'position:relative; overflow:hidden; margin-left:auto; height:10cqw; max-height:52px; padding:0 5%; border:0; border-radius:14px; background:linear-gradient(180deg, #FFB04D, #FF7A2F 55%, #E8541C); color:#2A1100; font:800 3.6cqw/1 ' + BODY + '; cursor:pointer; box-shadow:0 12px 22px -12px rgba(255,122,47,0.9), inset 0 1px 0 rgba(255,255,255,0.45); transition:opacity .2s ease;', pal, 'Check');
  check.addEventListener('click', submit);
  function filled() { return guess.filter(function (x) { return x != null; }).length; }
  function active() { rows.forEach(function (x, i) { x.R.style.background = i === row ? '#E3E8FF' : '#EEF0F8'; x.R.style.boxShadow = i === row ? 'inset 0 0 0 1.5px rgba(61,90,254,0.55)' : 'none'; }); }
  function paintRow() { rows[row].slots.forEach(function (s, k) { var c = guess[k]; s.style.background = c == null ? 'radial-gradient(circle at 50% 70%, #DADDEF, #C4C9E1 72%)' : marble(COLS[c]); s.style.boxShadow = c == null ? 'inset 0 3px 6px rgba(21,24,62,0.22)' : MSH; }); check.style.opacity = filled() === NP ? '1' : '0.5'; }
  function stats() { A.set({ stats: [{ k: 'Try', v: Math.min(row + 1, TRIES) + ' / ' + TRIES }, { k: 'Best', v: best == null ? '—' : best + ' tries' }], note: 'Gold: right colour, right place. White: right colour, wrong place.' + (DUP ? ' Colours can repeat.' : ' No colour repeats.') }); }
  function add(c) {
    if (A.ended || checking) return; var k = IDX.filter(function (j) { return guess[j] == null; })[0]; if (k == null) return; guess[k] = c; paintRow();
    var s = rows[row].slots[k];
    if (A.motion) anim(s, [{ translate: '0 -55%', scale: '0.75', opacity: 0.4, easing: 'cubic-bezier(.55,0,1,.45)' }, { translate: '0 0', scale: '1.14 0.86', opacity: 1, offset: 0.55 }, { translate: '0 0', scale: '0.95 1.05', offset: 0.78 }, { translate: '0 0', scale: '1' }], { duration: 300 });
    A.sfx('snap', { k: k, pan: (k - (NP - 1) / 2) * 0.25 }); A.haptic(8);
    if (filled() === NP) A.later(function () { FX.squish(check, { k: 0.5, dur: 320 }); FX.glint(check, { dur: 560 }); }, 160);
  }
  function unslot(k) { var s = rows[row].slots[k]; guess[k] = null; paintRow(); if (A.motion) anim(s, [{ scale: '1.25', opacity: 0.6 }, { scale: '1', opacity: 1 }], { duration: 220, easing: 'ease-out' }); A.sfx('pluck', { pan: (k - (NP - 1) / 2) * 0.25 }); }
  board.addEventListener('click', function (e) { var d = e.target.dataset; if (!d || d.k == null || +d.r !== row || A.ended || checking || guess[+d.k] == null) return; unslot(+d.k); });
  function unlock(R0) {
    A.sfx('unlock');
    R0.R.style.background = 'linear-gradient(90deg, #FFF6DB, #FFE7A3)'; R0.R.style.boxShadow = 'inset 0 0 0 2px rgba(217,150,6,0.75), 0 10px 24px -14px rgba(217,150,6,0.8)';
    R0.slots.forEach(function (s, k) { A.later(function () { FX.squish(s, { k: 0.8, dur: 320 }); var q = FX.at(s); FX.ring(q.x, q.y, { r0: q.w * 0.4, r1: q.w * 1.1, c: 'rgba(245,165,10,0.85)', w: 2.5, life: 0.45 }); FX.burst(q.x, q.y, { kind: 'spark', n: 5, colors: ['#FFE08A', '#FFFFFF', COLS[secret[k]]], speed: [14, 32], g: 0, drag: 0.9, life: [0.35, 0.6], size: [0.7, 1.2] }); A.sfx('chime', { f: pent(5 + k, 523.25), vol: 0.04 }); }, 140 + k * 95); });
    A.later(function () { A.sfx('fanfare'); FX.glint(R0.R, { dur: 640, w: 30, a: 0.7 }); }, 140 + NP * 95 + 60);
  }
  function submit() {
    if (A.ended || checking) return;
    if (filled() < NP) { shake(rows[row].R); A.sfx('thud'); return; }
    checking = true;
    var gold = 0, cs = {}, cg = {}; guess.forEach(function (c, k) { if (c === secret[k]) gold++; else { cs[secret[k]] = (cs[secret[k]] || 0) + 1; cg[c] = (cg[c] || 0) + 1; } });
    var white = 0; Object.keys(cg).forEach(function (c) { white += Math.min(cg[c], cs[c] || 0); });
    var marks = []; for (var i = 0; i < gold; i++) marks.push('g'); for (i = 0; i < white; i++) marks.push('w');
    var R0 = rows[row], tried = row + 1, T = 260 + (NP - 1) * 140 + 160; A.progress(gold / NP);
    A.sfx('swell', { dur: 0.28 });
    R0.pegs.forEach(function (p, k) { var m = marks[k]; A.later(function () {
      if (!m) { A.sfx('tick', { f: 700, nf: 1800, vol: 0.45 }); return; }
      p.style.background = m === 'g' ? marble('#FFC83D') : marble('#FFFFFF'); p.style.boxShadow = '0 2px 3px rgba(21,24,62,0.35), 0 0 0 1px rgba(21,24,62,0.2)'; bump(p, 1.5);
      if (m === 'g') { A.sfx('chime', { f: pent(3 + k, 784), vol: 0.035 }); var q = FX.at(p); FX.burst(q.x, q.y, { kind: 'spark', n: 4, colors: ['#FFC83D', '#FFE08A'], speed: [10, 22], g: 0, drag: 0.9, life: [0.3, 0.5], size: [0.6, 1] }); }
      else A.sfx('tick', { f: 2200 + k * 120 });
    }, 260 + k * 140); });
    if (gold === NP) { A.stat('cracks', 1, 'add'); A.stat('spareTries', TRIES - tried); var r = A.best(tried, true); best = r.best; A.later(function () { stats(); unlock(R0); A.pass({ score: tried }); A.end(true, { score: tried, detail: 'Cracked in ' + tried + (tried === 1 ? ' try' : ' tries') }); }, T); return; }
    if (tried >= TRIES) { A.later(function () { R0.R.style.boxShadow = 'inset 0 0 0 2px rgba(255,92,138,0.7)'; guess = secret.slice(); R0.slots.forEach(function (s, k) { A.later(function () { s.style.background = marble(COLS[secret[k]]); s.style.boxShadow = MSH + ', 0 0 0 2px #15132E'; bump(s, 1.2); A.sfx('snap', { k: k - 2 }); }, 300 + k * 120); }); A.end(false, { score: tried, detail: 'The code is shown on the last row' }); }, T); return; }
    A.later(function () { row++; guess = []; checking = false; active(); paintRow(); stats(); A.sfx('whoosh', { dur: 0.12, vol: 0.35 }); FX.glint(rows[row].R, { dur: 520, w: 30, a: 0.6 }); }, T - 40);
  }
  A.key(function (e) { var k = +e.key; if (k >= 1 && k <= COLS.length) { add(k - 1); return true; } if (e.key === 'Enter') { submit(); return true; } if (e.key === 'Backspace') { var j = IDX.slice().reverse().filter(function (x) { return guess[x] != null; })[0]; if (j != null && !checking && !A.ended) unslot(j); return true; } });
  active(); paintRow(); stats();
  return {};
};


// ───────────────────────────── registration: levels, goals and stars ─────────────────────────────
var D = BURP.games.def;
function st3(v, a, b) { return v >= a ? 3 : v >= b ? 2 : 1; }      // higher is better
function low3(v, a, b) { return v <= a ? 3 : v <= b ? 2 : 1; }

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['legacy'] = {
  K: K, el: el, rgb: rgb, shade: shade, alpha: alpha, gloss: gloss, GSH: GSH, marble: marble, MSH: MSH, rng: rng,
  shuffle: shuffle, anim: anim, bump: bump, shake: shake, floatText: floatText, panel: panel, pent: pent, FONT: FONT,
  BODY: BODY, G: G, D: D, st3: st3, low3: low3
};
})();
