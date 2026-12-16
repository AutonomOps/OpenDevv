/* ====================================================================================================
 * burp/games/lights-out/index.js — Lights Out: Switch every light off
 *
 * How it plays: A tap flips a light and its four neighbours. Turn the whole board dark, ideally within par.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/lights-out/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['lights-out'];
if (!__P || !__P.mount) { console.error('lights-out: play.js did not load before index.js'); return; }
D('lights-out', { mount: __P.mount,
  levels: function (n, I) { var N = n <= 10 ? 3 : n <= 30 ? 4 : n <= 65 ? 5 : 6, p = N === 3 ? 2 + Math.floor(I.i / 3) : N === 4 ? 3 + Math.floor((n - 11) / 4) : N === 5 ? 5 + Math.floor((n - 31) / 5) : 8 + Math.floor((n - 66) / 4); return { n: N, par: Math.min(N * N - 1, p) }; },
  goal: function (n, L) { return 'Switch off every light (par ' + L.par + ')'; },
  stars: function (i, L, won) { return won ? low3(i.score, L.par, L.par * 1.5) : 0; } });
})();
