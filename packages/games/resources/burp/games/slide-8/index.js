/* ====================================================================================================
 * burp/games/slide-8/index.js — Slide 8: Slide the tiles back in order
 *
 * How it plays: Tap a tile next to the gap to slide it. Put every tile in order; the big boards are the famous
 *   15 puzzle.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/slide-8/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['slide-8'];
if (!__P || !__P.mount) { console.error('slide-8: play.js did not load before index.js'); return; }
D('slide-8', { mount: __P.mount,
  levels: function (n) { var N = n <= 40 ? 3 : n <= 80 ? 4 : 5; return { n: N, shuffle: N === 3 ? 12 + (n - 1) * 2 : N === 4 ? 30 + (n - 41) * 4 : 60 + (n - 81) * 6 }; },
  goal: function (n, L) { return 'Put tiles 1 to ' + (L.n * L.n - 1) + ' in order'; },
  stars: function (i, L, won) { return won ? low3(i.score, i.par || 30, (i.par || 30) * 2) : 0; } });
})();
