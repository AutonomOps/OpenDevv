/* ====================================================================================================
 * burp/games/_lib/premium.js — the v10 premium layer (BURP.premium), shared by the 112 games of the trillion-times
 * overhaul (trillion-times-improve-games-overhaul/). The 21 games the owner keeps as they are never see it.
 *
 * What it does, without touching a single game file:
 *   · Objects: the kit's drawing primitives become studio-lit glossy 3D pieces. K.ballFill (balls, bubbles, tokens,
 *     pucks) draws a lacquered sphere rendered by BURP.gloss3d ('ball'); K.slabFill (tiles, bricks, blocks) draws a
 *     bevelled lacquer slab ('slab') as a 9-slice, so any width and height keep crisp corners; K.marble / K.gloss (the
 *     CSS backgrounds of DOM pieces) return the same pictures as data URLs over the old gradient. Shadows, lips and
 *     sizes stay exactly where the 2D versions put them, so hit areas and layouts do not move.
 *   · It only acts while one of the overhauled games is running its own code: the kit tells it which game that is
 *     (K.cur(), set around every loop frame, event handler, timer and mount). Anything else (the kept games, the shell,
 *     a game drawing from outside the kit) gets the original primitives, byte for byte.
 *   · Sprites are rendered once per colour and size bucket (48/96/192/384 px), at most 3 per frame (the old drawing
 *     is used until a sprite exists), kept in a cache capped at about 48 MB, oldest first out.
 *   · Fails soft: no WebGL or no three.js → the original primitives everywhere. BURP.setFlag('premium', false) turns
 *     the layer off (the flag lives in burp/core/flags.js).
 *
 *   BURP.premium.on(id) → true when the game is overhauled and the flag is on   ·   BURP.premium.KEEP (the 21 ids)
 * ===================================================================================================== */
(function () {
var B = window.BURP = window.BURP || {}; if (B.premium) return;
var K = B.kit; if (!K) { console.error('burp/games/_lib/premium.js needs burp/engine/kit.js first'); return; }
// the owner's keep list (1 Dec 2026): the ten wincode originals, the games perfected by hand, the v9 3D trio
var KEEP = ['tower-stacker', 'brainvita', 'merge-2048', 'memory-match', 'lights-out', 'color-flood', 'echo-sequence', 'water-sort', 'slide-8', 'code-breaker',
  'rope-rescue', 'mallowstack-cloudcutter', 'fruit-fusion', 'base-camp', 'brick-breaker', 'power-bricks', 'snakes-ladders', 'snake-royale', 'frost-tower', 'bubble-shooter', 'hungry-hole'];
function flagOn() { return !B.flags || B.flags.premium !== false; }
function on(id) { return !!id && flagOn() && KEEP.indexOf(id) < 0; }
function active() { return on(K.cur ? K.cur() : null); }
function plain(c) { return typeof c === 'string' && c.length > 2 && !/^(rgba|hsla)\(|transparent|gradient/i.test(c); }

// ── the sprite cache ────────────────────────────────────────────────────────────────────────────────────────────
var SP = new Map(), bytes = 0, CAP = 48e6, budget = 0, budgetAt = 0, URLS = {}, ubudget = 0, ubudgetAt = 0;
function bucket(d) { return d <= 40 ? 48 : d <= 80 ? 96 : d <= 160 ? 192 : 384; }
function scaleOf(g) { try { var m = g.getTransform(); return Math.sqrt(m.a * m.a + m.b * m.b) || 1; } catch (e) { return 1; } }
function sprite(kind, c, px) {
  var key = kind + '|' + c + '|' + px, s = SP.get(key); if (s) return s;
  var G3 = B.gloss3d; if (!G3 || G3.failed()) return null;
  var t = performance.now(); if (t - budgetAt > 16) { budgetAt = t; budget = 3; } if (budget <= 0) return null;
  var cv = G3.get(kind, { c: c, size: px, nocache: true }); if (!cv) return null;   // three.js still loading
  budget--; SP.set(key, cv); bytes += px * px * 4;
  while (bytes > CAP && SP.size > 1) { var k0 = SP.keys().next().value, v0 = SP.get(k0); SP.delete(k0); bytes -= v0.width * v0.height * 4; }
  return cv;
}
// a picture as a data URL for CSS (DOM pieces); 'face' is the flat middle of a slab, for tiles of any shape
function durl(kind, c) {
  var key = kind + '|' + c; if (URLS[key]) return URLS[key];
  var t = performance.now(); if (t - ubudgetAt > 16) { ubudgetAt = t; ubudget = 12; } if (ubudget <= 0) return null;
  var s = sprite(kind === 'face' ? 'slab' : 'ball', c, kind === 'face' ? 192 : 96); if (!s) return null;
  ubudget--;
  var out = s;
  if (kind === 'face') { var q = Math.round(s.width * 0.24), w = s.width - 2 * q; out = document.createElement('canvas'); out.width = out.height = w; var fg = out.getContext('2d'); fg.drawImage(s, q, q, w, w, 0, 0, w, w); lacquerFace(fg, w); }
  try { URLS[key] = out.toDataURL('image/png'); } catch (e) { return null; }
  return URLS[key];
}
// the finish of the original K.gloss over the lit 3D face (DOM tiles show only the face; their own inset shadows draw
// the bevel): the broad highlight at the upper left (an ellipse 120% × 85% at 28% 14%, fading out at 38%) and a deeper
// lower edge
function lacquerFace(g, w) {
  g.save(); g.translate(w * 0.28, w * 0.14); g.scale(1.2, 0.85); var rg = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.38); rg.addColorStop(0, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(-w, -w, 3 * w, 3 * w); g.restore();
  var lg = g.createLinearGradient(0, 0, 0, w); lg.addColorStop(0.55, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.16)'); g.fillStyle = lg; g.fillRect(0, 0, w, w);
}
// the soft contact shadow under a ball, as one cached picture (the 2D version builds a gradient per ball)
var SHADOW = (function () { var c = document.createElement('canvas'); c.width = 64; c.height = 24; var g = c.getContext('2d'), gr = g.createRadialGradient(32, 12, 0, 32, 12, 32); gr.addColorStop(0, 'rgba(0,0,0,0.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.setTransform(1, 0, 0, 0.36, 0, 7.7); g.fillStyle = gr; g.beginPath(); g.arc(32, 12, 32, 0, 6.2832); g.fill(); return c; })();

// ── the primitives ────────────────────────────────────────────────────────────────────────────────────────────
var baseBall = K.ballFill, baseSlab = K.slabFill, baseMarble = K.marble, baseGloss = K.gloss;
K.ballFill = function (g, x, y, r, c, o) {
  if (!(r > 1.5) || !plain(c) || (o && o.hl === false) || !active()) return baseBall(g, x, y, r, c, o);
  var s = sprite('ball', c, bucket(2 * r * scaleOf(g))); if (!s) return baseBall(g, x, y, r, c, o);
  o = o || {};
  if (o.shadow !== false && !o.lite && r > 4) g.drawImage(SHADOW, x + r * 0.1 - r, y + r * 0.9 - r * 0.375, 2 * r, r * 0.75);
  g.drawImage(s, x - r, y - r, 2 * r, 2 * r);
};
K.slabFill = function (g, x, y, w, h, c, r, o) {
  var m = Math.min(w, h);
  if (!(m > 3) || !plain(c) || !active()) return baseSlab(g, x, y, w, h, c, r, o);
  o = o || {}; r = r == null ? m * 0.18 : r;
  var sc = scaleOf(g), d = Math.max(m * 0.12, Math.min(m * 0.5, r)), s = sprite('slab', c, bucket(d * sc / 0.22)); if (!s) return baseSlab(g, x, y, w, h, c, r, o);
  var lip = o.lip == null ? m * 0.1 : o.lip;
  if (o.shadow !== false && m > 8) { g.fillStyle = 'rgba(0,0,0,0.2)'; K.rrect(g, x + m * 0.03, y + lip + m * 0.07, w, h, r); g.fill(); }
  if (lip > 0) { g.fillStyle = K.shade(c, -0.46); K.rrect(g, x, y + lip, w, h, r); g.fill(); }
  nine(g, s, x, y, w, h, d, 0.4 / sc);
};
// 9-slice: corners at their size, edges stretched along one axis, the middle stretched both ways; every slice grows by
// e (a fraction of a device pixel) so no hairline shows between them
function nine(g, s, x, y, w, h, d, e) {
  var S = s.width, q = Math.round(S * 0.22), mid = S - 2 * q; d = Math.min(d, w / 2, h / 2);
  var xs = [x, x + d, x + w - d], ys = [y, y + d, y + h - d], ws = [d, w - 2 * d, d], hs = [d, h - 2 * d, d], so = [0, q, S - q], sw = [q, mid, q];
  for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) if (ws[j] > 0 && hs[i] > 0) g.drawImage(s, so[j], so[i], sw[j], sw[i], xs[j] - e, ys[i] - e, ws[j] + 2 * e, hs[i] + 2 * e);
}
K.marble = function (c) { var base = baseMarble(c); if (!plain(c) || !active()) return base; var u = durl('ball', c); return u ? 'url(' + u + ') center / 100% 100% no-repeat, ' + base : base; };
K.gloss = function (c) { var base = baseGloss(c); if (!plain(c) || !active()) return base; var u = durl('face', c); return u ? 'url(' + u + ') center / 100% 100% no-repeat, ' + base : base; };

// three.js starts loading a moment after the first game files arrive, so the pieces are ready when play starts. Not
// where the page's 3D is decoration and WebGL runs in software: one renderer start holds the main thread for seconds
// there, so three.js waits for the first game that draws with it. OpenDevv's loader decides that (BURP.warm3d, in
// src/loader.ts, which installs it before any kit file runs and answers at once); without it the warm-up runs as it
// always has.
if (flagOn()) setTimeout(function () { if (!B.gloss3d) return; var warm = function () { B.gloss3d.ready(function () {}); }; if (typeof B.warm3d === 'function') B.warm3d(warm); else warm(); }, 900);

// ── v10.2 gameplay hooks for the overhauled games (the play screen calls them; state in localStorage 'burp:hooks:v1') ──
// Four loops that keep a casual game in the "one more go" zone, the same for every game so they are fair and tested:
//   round()     personal best (only for games whose catalog metrics include a higher-is-better 'score'), wins in a row,
//               and the near miss: a loss that got 60% or more of the way is called out, with the retry made the main button
//   daily*()    today's board: one seed per game per day, so everyone plays the same board; difficulty climbs through the
//               week (Monday gentle, Sunday hardest) and a run of days is kept. It never touches level progress.
var HK = 'burp:hooks:v1', DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], DLV = [12, 22, 32, 42, 55, 68, 80];
function hread() { try { return JSON.parse(localStorage.getItem(HK)) || {}; } catch (e) { return {}; } }
function hwrite(o) { try { localStorage.setItem(HK, JSON.stringify(o)); } catch (e) {} }
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function scored(id) { var m = B.catalog && B.catalog.get(id); return !!(m && m.metrics && m.metrics.some(function (x) { return x.key === 'score'; })); }
function round(id, info, progress) {
  var all = hread(), g = all[id] || (all[id] = {}), out = {}, sc = +info.score;
  if (scored(id) && info.score != null && isFinite(sc) && sc > 0) { if (g.best == null || sc > g.best) { if (g.best != null) out.best = { score: sc, prev: g.best }; g.best = sc; } }
  if (info.won) { g.run = (g.run || 0) + 1; g.top = Math.max(g.top || 0, g.run); out.streak = g.run; } else { g.run = 0; if (progress >= 0.6 && progress < 1) out.close = Math.round(progress * 100); }
  hwrite(all); return out;
}
function dailyInfo(id) { var d = new Date(), wd = (d.getDay() + 6) % 7, key = ymd(d); return { date: key, day: DAYS[wd], level: DLV[wd], seed: (K.hashStr(id + ':daily:' + key) >>> 0) || 7 }; }
function dailyState(id) { var D = (hread()[id] || {}).daily || {}, t = ymd(new Date()), y = ymd(new Date(Date.now() - 864e5)); return { done: D.last === t, streak: D.last === t || D.last === y ? (D.streak || 0) : 0 }; }
function dailyDone(id, won, score) {
  var all = hread(), g = all[id] || (all[id] = {}), D = g.daily || (g.daily = {}), t = ymd(new Date()), y = ymd(new Date(Date.now() - 864e5));
  if (D.last === t) return { streak: D.streak || 1, again: true, won: !!won, score: score };
  D.streak = D.last === y ? (D.streak || 0) + 1 : 1; D.last = t; D.won = !!won; D.score = score; hwrite(all);
  return { streak: D.streak, again: false, won: !!won, score: score };
}

B.premium = { on: on, KEEP: KEEP.slice(), cacheBytes: function () { return bytes; }, sprites: function () { return SP.size; },
  hooks: { round: round, dailyInfo: dailyInfo, dailyState: dailyState, dailyDone: dailyDone } };
})();
