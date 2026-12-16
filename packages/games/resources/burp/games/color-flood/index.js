/* ====================================================================================================
 * burp/games/color-flood/index.js — Color Flood: Flood the board one colour at a time
 *
 * How it plays: Pick a colour to grow your region from the top-left corner. Fill the board within the move
 *   limit; race a friend on the same board.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/color-flood/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['color-flood'];
if (!__P || !__P.mount) { console.error('color-flood: play.js did not load before index.js'); return; }
D('color-flood', { mount: __P.mount, multi: 'race', raceBy: 'time',
  levels: function (n, I) { return { n: 6 + Math.floor(n / 12), k: n <= 10 ? 4 : n <= 40 ? 5 : 6, slack: Math.max(0, Math.round(4 - I.saw * 4)) }; },
  goal: function (n, L) { return 'Flood the whole ' + L.n + '×' + L.n + ' board (' + L.k + ' colours)'; },
  stars: function (i, L, won) { return won ? low3(i.score, (i.par || 99) - 1, (i.par || 99) + 1) : 0; } });
})();
