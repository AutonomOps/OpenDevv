/* ====================================================================================================
 * burp/games/echo-sequence/index.js — Echo Sequence: Repeat the glowing pattern
 *
 * How it plays: Watch the pads light up, then play the same order back. Each round adds one more step.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/legacy.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['legacy'];
if (!__G) { console.error('burp/games/echo-sequence/index.js needs burp/games/_shared/legacy.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var K = __G.K, el = __G.el, rgb = __G.rgb, shade = __G.shade, alpha = __G.alpha, gloss = __G.gloss, GSH = __G.GSH, marble = __G.marble;
var MSH = __G.MSH, rng = __G.rng, shuffle = __G.shuffle, anim = __G.anim, bump = __G.bump, shake = __G.shake, floatText = __G.floatText, panel = __G.panel;
var pent = __G.pent, FONT = __G.FONT, BODY = __G.BODY, G = __G.G, D = __G.D, st3 = __G.st3, low3 = __G.low3;
var __P = __B.gameParts && __B.gameParts['echo-sequence'];
if (!__P || !__P.mount) { console.error('echo-sequence: play.js did not load before index.js'); return; }
D('echo-sequence', { mount: __P.mount,
  levels: function (n, I) { return { goal: 4 + Math.round(n * 0.14) + (I.boss ? 1 : 0), tempo: 1 - I.saw * 0.35 }; },
  goal: function (n, L) { return 'Repeat a sequence of ' + L.goal; },
  stars: function (i, L, won) { return won ? st3(i.score, L.goal + 4, L.goal + 2) : 0; } });
})();
