/* ====================================================================================================
 * burp/games/brainvita/index.js — Brainvita: Jump marbles until one is left
 *
 * How it plays: Jump a marble over its neighbour into an empty hole; the jumped marble is removed. Clear the
 *   board down to the level's goal.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/brainvita/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['brainvita'];
if (!__P || !__P.mount) { console.error('brainvita: play.js did not load before index.js'); return; }
D('brainvita', { mount: __P.mount,
  levels: function (n, I) { var p = n >= 91 ? 32 : Math.min(28, Math.round(4 + n * 0.26 + I.wk * 1.5)); return { pegs: p, left: p >= 32 ? (n >= 98 ? 1 : n >= 94 ? 2 : 3) : p <= 11 ? 1 : p <= 19 ? 2 : 3 }; },
  goal: function (n, L) { return L.left === 1 ? 'Clear the board: leave just one of ' + L.pegs + ' marbles' : 'Leave ' + L.left + ' or fewer of ' + L.pegs + ' marbles'; },
  stars: function (i, L, won) { return !won ? 0 : i.score <= 1 ? 3 : i.score <= Math.max(1, L.left - 1) ? 2 : 1; } });
})();
