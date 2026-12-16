/* ====================================================================================================
 * burp/games/fruit-fusion/index.js — Fruit Fusion: Drop fruit, merge into a melon
 *
 * How it plays: Drop fruit into the jar. Two of the same merge into the next size up. Keep the pile under the
 *   line and reach the melon.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/arcade-a.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-a'];
if (!__G) { console.error('burp/games/fruit-fusion/index.js needs burp/games/_shared/arcade-a.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, txt = __G.txt, hypot = __G.hypot, FR = __G.FR;
var __P = __B.gameParts && __B.gameParts['fruit-fusion'];
if (!__P || !__P.mount) { console.error('fruit-fusion: play.js did not load before index.js'); return; }
D('fruit-fusion', { aspect: 0.78, spots: 2,
  levels: function (n, I) { return { target: Math.round(150 + n * 48 + I.wk * 60), wall: Math.round(20 + Math.min(30, n * 0.3)) }; },
  goal: function (n, Lp) { return 'Score ' + Lp.target.toLocaleString('en-US') + ' before the jar overflows'; },
  stars: function (i, Lp, won) { return !won ? 0 : i.score >= Lp.target * 1.8 ? 3 : i.score >= Lp.target * 1.35 ? 2 : 1; },
  mount: __P.mount});
})();
