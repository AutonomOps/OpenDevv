/* ====================================================================================================
 * burp/games/tower-stacker/index.js — Tower Stacker: Stack glossy slabs into the clouds
 *
 * How it plays: Tap to drop the sliding slab. Whatever hangs over the edge is sliced off. Three perfect drops in
 *   a row grow it back.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 *
 * lower is better
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/tower-stacker/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['tower-stacker'];
if (!__P || !__P.mount) { console.error('tower-stacker: play.js did not load before index.js'); return; }
D('tower-stacker', { mount: __P.mount, aspect: 0.8, spots: 3,
  levels: function (n, I) { return { goal: Math.round(8 + n * 0.62 + I.wk * 4 + (I.boss ? 4 : 0)), speed: 1 + I.saw * 0.5, width: Math.round(232 - I.saw * 56), perfect: n > 70 ? 4 : 5 }; },
  goal: function (n, L) { return 'Stack ' + L.goal + ' floors'; },
  stars: function (i, L, won) { return won ? st3(i.score, L.goal * 1.6, L.goal * 1.3) : 0; } });
})();
