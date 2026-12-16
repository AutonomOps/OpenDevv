/* ====================================================================================================
 * burp/games/merge-2048/index.js — 2048: Merge tiles up to 2048
 *
 * How it plays: Swipe to slide every tile. Two equal tiles merge into their sum. Reach the level tile; race a
 *   friend on the same board.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/merge-2048/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['merge-2048'];
if (!__P || !__P.mount) { console.error('merge-2048: play.js did not load before index.js'); return; }
D('merge-2048', { mount: __P.mount, multi: 'race', raceBy: 'score',
  levels: function (n, I) { var e = n <= 5 ? 6 : n <= 15 ? 7 : n <= 35 ? 8 : n <= 60 ? 9 : n <= 85 ? 10 : 11, N = e >= 10 ? 5 : 4; return { target: Math.pow(2, e), n: N, rocks: N === 5 ? 1 + (I.i >= 5 ? 1 : 0) + (n > 95 ? 1 : 0) : (e <= 8 && I.i >= 6 ? 1 : 0) }; },
  goal: function (n, L) { return 'Make the ' + L.target + ' tile' + (L.n === 5 ? ' on a 5×5 board' : '') + (L.rocks ? ' around ' + L.rocks + (L.rocks > 1 ? ' stones' : ' stone') : ''); },
  stars: function (i, L, won) { return won ? st3(i.top || 0, L.target * 4, L.target * 2) : 0; } });
})();
