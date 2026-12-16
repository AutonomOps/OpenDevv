/* ====================================================================================================
 * burp/games/fruit-slash/index.js — Fruit Slash: Swipe to slice, dodge the bombs
 *
 * How it plays: Swipe across flying fruit to slice it. Slice several in one swipe for a combo. Never slice a
 *   bomb.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/arcade-b.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-b'];
if (!__G) { console.error('burp/games/fruit-slash/index.js needs burp/games/_shared/arcade-b.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, CC = __G.CC, setup = __G.setup, txt = __G.txt, passOnce = __G.passOnce;
var FRUIT = __G.FRUIT, GG_SAUCER = __G.GG_SAUCER, ggRocket = __G.ggRocket, ggFlame = __G.ggFlame, ggSaucer = __G.ggSaucer, RB_MAT = __G.RB_MAT, RB_R = __G.RB_R, rbAng = __G.rbAng;
var rbPath = __G.rbPath, rbRock = __G.rbRock, rbShip = __G.rbShip;
var __P = __B.gameParts && __B.gameParts['fruit-slash'];
if (!__P || !__P.mount) { console.error('fruit-slash: play.js did not load before index.js'); return; }
D('fruit-slash', { aspect: 0.86, spots: 2,
  levels: function (n) { return { goal: 30 + n * 4, bombs: n >= 5 ? Math.min(0.22, 0.05 + n * 0.0016) : 0, rate: 0.9 + n * 0.012 }; },
  goal: function (n, Lp) { return 'Score ' + Lp.goal + ' · three misses end the run'; },
  stars: function (i, Lp, won) { return !won ? 0 : i.score >= Lp.goal * 1.5 ? 3 : i.score >= Lp.goal * 1.2 ? 2 : 1; },
  mount: __P.mount});
})();
