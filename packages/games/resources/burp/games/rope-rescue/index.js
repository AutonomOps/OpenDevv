/* ====================================================================================================
 * burp/games/rope-rescue/index.js — Rope Rescue: Cut the ropes, save the hero
 *
 * How it plays: Swipe across a rope to cut it. Get the hero to the floor without spikes, saws or fire, drop the
 *   weight on the guard first, free the friend in the cage, and they walk out of the door.
 *
 * The spec: layout (aspect, fill), multiplayer kind, brand spots, keys, and the level curve (levels(n) → settings,
 * goal(n) → the one-line goal, stars(info) → 0–3 stars). The game itself is play.js; both are registered here with
 * BURP.games.def. Moved verbatim from the old burp/games/rescue.js.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['rescue'];
if (!__G) { console.error('burp/games/rope-rescue/index.js needs burp/games/_shared/rescue.js'); return; }
// the group's shared helpers, under their original names (levels/goal/stars may use them)
var B = __G.B, K = __G.K, el = __G.el, L = __G.L, D = __G.D, W = __G.W, H = __G.H, FLOOR = __G.FLOOR;
var CEIL = __G.CEIL, LW = __G.LW, RW = __G.RW, GR = __G.GR, DT = __G.DT, IT = __G.IT, UNLOCK = __G.UNLOCK, gen = __G.gen;
var world = __G.world, cutRope = __G.cutRope, touch = __G.touch, rectTouch = __G.rectTouch, step = __G.step, die = __G.die, rules = __G.rules, circRect = __G.circRect;
var calm = __G.calm, settle = __G.settle, play = __G.play, perms = __G.perms, verify = __G.verify, SEEDS = __G.SEEDS, rr = __G.rr, grad = __G.grad;
var roomCanvas = __G.roomCanvas, anchorBox = __G.anchorBox, ropePath = __G.ropePath, drawRope = __G.drawRope, spikes = __G.spikes, saw = __G.saw, fire = __G.fire, spring = __G.spring;
var shelf = __G.shelf, door = __G.door, face = __G.face, hero = __G.hero, guard = __G.guard, star = __G.star, friend = __G.friend, weight = __G.weight;
var cage = __G.cage, balloon = __G.balloon, bubble = __G.bubble, segHit = __G.segHit, frames = __G.frames, frameAt = __G.frameAt;
var __P = __B.gameParts && __B.gameParts['rope-rescue'];
if (!__P || !__P.mount) { console.error('rope-rescue: play.js did not load before index.js'); return; }
D('rope-rescue', { aspect: W / H, spots: 2,
  keys: [[['Swipe'], 'Cut a rope'], [['1–5'], 'Cut rope 1 to 5'], [['R'], 'Restart the room']],
  levels: function (n) { var seed = SEEDS[n - 1] || (n * 7919 + 13), lv = gen(n, seed); return { seed: seed, feats: lv.feats, ropes: lv.ropes.length, par: 4 + lv.ropes.length * 2.2 }; },
  goal: function (n, Lp) { var f = Lp.feats || []; return 'Bring him to the door' + (f.indexOf('guard') >= 0 ? ' · knock out the guard first' : '') + (f.indexOf('cage') >= 0 ? ' · free the friend' : ''); },
  stars: function (i, Lp, won) { return !won ? 0 : i.score <= Lp.par ? 3 : i.score <= Lp.par * 2 ? 2 : 1; },
  gen: gen, verify: verify, play: play,
  mount: __P.mount});
})();
