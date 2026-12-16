/* ====================================================================================================
 * burp/games/block-blitz/index.js — Block Blitz: Drop blocks, blast full lines
 *
 * How it plays: Drag pieces onto the 8×8 board. Fill a row or a column to blast it. Clear several at once for a
 *   combo; no timer, just space.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/puzzle-a.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['puzzle-a'];
if (!__G) { console.error('burp/games/block-blitz/index.js needs burp/games/_shared/puzzle-a.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var B = __G.B, K = __G.K, el = __G.el, L = __G.L, D = __G.D, btn = __G.btn, sdSolve = __G.sdSolve, sdGen = __G.sdGen;
var SHAPES = __G.SHAPES, QCOL = __G.QCOL;
var __P = __B.gameParts && __B.gameParts['block-blitz'];
if (!__P || !__P.mount) { console.error('block-blitz: play.js did not load before index.js'); return; }
D('block-blitz', { aspect: 0.72, spots: 2,
  levels: function (n, I) { return { target: Math.round(250 + n * 60 + I.wk * 120), big: Math.min(0.35, 0.08 + n * 0.003) }; },
  goal: function (n, Lp) { return 'Score ' + Lp.target.toLocaleString('en-US') + ' points'; },
  stars: function (i, Lp, won) { return !won ? 0 : i.score >= Lp.target * 2 ? 3 : i.score >= Lp.target * 1.4 ? 2 : 1; },
  // A lacquered tray: 64 recessed wells, thick bevelled candy tiles that pop in, a gold preview on every row and column
  // a drop would blast, the lifted piece floating over the finger with a soft shadow, a felt tray for the next three
  // pieces (spot 1 printed on its lip) and a steel nameplate on the bottom bezel (spot 0).
  // Keys: 1 2 3 (or Tab) pick a piece, arrows move it, Enter or Space drops it, Esc puts it back.
  mount: __P.mount});
})();
