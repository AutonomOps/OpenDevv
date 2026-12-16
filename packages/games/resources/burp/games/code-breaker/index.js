/* ====================================================================================================
 * burp/games/code-breaker/index.js — Code Breaker: Crack the secret colour code
 *
 * How it plays: Guess the hidden colours. Gold means right colour, right place; white means right colour, wrong
 *   place.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/code-breaker/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['code-breaker'];
if (!__P || !__P.mount) { console.error('code-breaker: play.js did not load before index.js'); return; }
D('code-breaker', { mount: __P.mount, aspect: 0.86, multi: 'race', raceBy: 'time',
  levels: function (n) { return { pegs: n <= 20 ? 3 : n <= 70 ? 4 : 5, colors: 4 + Math.min(4, Math.floor(n / 20)), tries: Math.max(6, 10 - Math.floor(n / 20)), dup: n > 20 }; },
  goal: function (n, L) { return 'Crack a ' + L.pegs + '-peg code in ' + L.tries + ' tries'; },
  stars: function (i, L, won) { return won ? low3(i.score, Math.ceil(L.tries * 0.45), Math.ceil(L.tries * 0.7)) : 0; } });
})();
