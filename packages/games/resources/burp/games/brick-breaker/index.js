/* ====================================================================================================
 * burp/games/brick-breaker/index.js — Brick Breaker: Bounce the ball, smash the wall
 *
 * How it plays: Move the paddle with your finger, mouse or arrows. Keep the ball alive and break every brick.
 *   Catch power-ups.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/arcade-b.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-b'];
if (!__G) { console.error('burp/games/brick-breaker/index.js needs burp/games/_shared/arcade-b.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, CC = __G.CC, setup = __G.setup, txt = __G.txt, passOnce = __G.passOnce;
var FRUIT = __G.FRUIT, GG_SAUCER = __G.GG_SAUCER, ggRocket = __G.ggRocket, ggFlame = __G.ggFlame, ggSaucer = __G.ggSaucer, RB_MAT = __G.RB_MAT, RB_R = __G.RB_R, rbAng = __G.rbAng;
var rbPath = __G.rbPath, rbRock = __G.rbRock, rbShip = __G.rbShip;
var __P = __B.gameParts && __B.gameParts['brick-breaker'];
if (!__P || !__P.mount) { console.error('brick-breaker: play.js did not load before index.js'); return; }
D('brick-breaker', { aspect: 0.8, spots: 2,
  levels: function (n) { return { rows: Math.min(9, 4 + Math.floor(n / 14)), speed: 300 + n * 2.2, hard: Math.min(0.4, n * 0.005) }; },
  goal: function (n, Lp) { return 'Break every brick · 3 lives'; },
  stars: function (i, Lp, won) { return !won ? 0 : i.lives >= 3 ? 3 : i.lives >= 2 ? 2 : 1; },
  mount: __P.mount});
})();
