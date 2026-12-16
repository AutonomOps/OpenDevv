/* ====================================================================================================
 * burp/games/power-bricks/index.js — Brick Breaker 3D (id power-bricks): catch the capsules, smash the glass wall
 *
 * How it plays: Drag to move the paddle and tap to launch. Where the ball hits the paddle sets its angle. Catch
 *   the falling capsules: multiball, fireball, lasers, catch, thru-brick and more. Grey and orange
 *   ones are bad. Alloy bricks lose one plate per hit; gold never breaks.
 *
 * The spec: layout (aspect, fill), brand spots, keys, and the level curve (levels(n) → settings, goal(n) → the
 * one-line goal, stars(info) → 0–3 stars), unchanged from Power Bricks so progress and records carry over. The game
 * is play.js (rules, input, sound, 2D fallback) and scene3d.js (the three.js arena); both register here.
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['classics'];
if (!__G) { console.error('burp/games/power-bricks/index.js needs burp/games/_shared/classics.js'); return; }
var D = __G.D;
var __P = __B.gameParts && __B.gameParts['power-bricks'];
if (!__P || !__P.mount) { console.error('power-bricks: play.js did not load before index.js'); return; }
D('power-bricks', { aspect: 0.75, spots: 2,
  keys: [{ keys: ['←', '→'], does: 'Move the paddle' }, { keys: ['Space'], does: 'Launch, release a caught ball, fire lasers' }, { keys: ['P'], does: 'Pause' }],
  levels: function (n) { return { speed: 270 + n * 1.7, drop: Math.max(0.1, 0.2 - n * 0.0008), bad: Math.min(0.32, 0.1 + n * 0.0025), lives: 3 }; },
  goal: function (n) { return 'Break every brick · 3 paddles' + (n % 10 === 0 ? ' · boss wall' : ''); },
  stars: function (i, Lp, won) { return !won ? 0 : i.lives >= 3 ? 3 : i.lives >= 2 ? 2 : 1; },
  mount: __P.mount});
})();
