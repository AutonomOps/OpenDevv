/* ====================================================================================================
 * burp/games/brick-breaker/play.js — Brick Breaker: the game itself.
 *
 * mount(root, A) builds the board inside root, runs the loop and handles input; A is the host API from
 * burp/engine/kit.js (A.L level settings, A.rnd seeded random, A.loop, A.key, A.drag, A.sfx, A.stat, A.pass, A.end…).
 * The spec (layout, levels, goal, stars, spots) is in index.js next to this file; the helpers it uses come from
 * burp/games/_shared/arcade-b.js under their original names.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/052-brick-breaker.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-b'];
if (!__G) { console.error('burp/games/brick-breaker/play.js needs burp/games/_shared/arcade-b.js'); return; }
// the group's shared helpers, under their original names
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, CC = __G.CC, setup = __G.setup, txt = __G.txt, passOnce = __G.passOnce;
var FRUIT = __G.FRUIT, GG_SAUCER = __G.GG_SAUCER, ggRocket = __G.ggRocket, ggFlame = __G.ggFlame, ggSaucer = __G.ggSaucer, RB_MAT = __G.RB_MAT, RB_R = __G.RB_R, rbAng = __G.rbAng;
var rbPath = __G.rbPath, rbRock = __G.rbRock, rbShip = __G.rbShip;
var __P = (__B.gameParts = __B.gameParts || {})['brick-breaker'] = __B.gameParts['brick-breaker'] || {};
__P.mount = function (root, A) {
    var S = setup(root, A, 360, 450), g = S.g, r = A.rnd, bricks = [], balls = [], pads = { x: 180, w: 70 }, pups = [], lives = 3, score = 0, over = false, launched = false, chainN = 0, best = 0, tx = null, pat = Math.floor(r() * 4);
    for (var y = 0; y < A.L.rows; y++) for (var x = 0; x < 9; x++) { var on = pat === 0 ? true : pat === 1 ? (x + y) % 2 === 0 || y < 2 : pat === 2 ? Math.abs(x - 4) <= y : !(x === 4 && y > 1); if (!on) continue; bricks.push({ x: 4 + x * 39.1, y: 40 + y * 20, w: 37, h: 17, hp: r() < A.L.hard ? 2 : 1, c: CC[y % 8] }); }
    function resetBall() { balls = [{ x: pads.x, y: 404, vx: 0, vy: 0 }]; launched = false; }
    resetBall();
    function launch() { if (launched || over) return; launched = true; var a = -Math.PI / 2 + (r() - 0.5) * 0.6; balls[0].vx = Math.cos(a) * A.L.speed; balls[0].vy = Math.sin(a) * A.L.speed; A.sfx('whoosh', { dur: 0.15 }); }
    A.drag(S.c.cv, { down: function (p) { tx = p.x; }, move: function (p) { tx = p.x; }, hover: function (p) { tx = p.x; }, up: function () { launch(); } }, S.c.pt);
    A.key(function (e) { if (e.code === 'Space') { launch(); return true; } return false; });
    A.loop(function (dt) {
      var vx = (A.held('ArrowLeft') || A.held('KeyA') ? -1 : 0) + (A.held('ArrowRight') || A.held('KeyD') ? 1 : 0); if (vx) pads.x += vx * 420 * dt; else if (tx != null) pads.x += (tx - pads.x) * Math.min(1, dt * 18); pads.x = K.clamp(pads.x, pads.w / 2, 360 - pads.w / 2);
      if (!launched) { balls[0].x = pads.x; balls[0].y = 404; }
      else if (!over) { var steps = 3; for (var s = 0; s < steps; s++) { var h = dt / steps; balls.forEach(function (b) { b.x += b.vx * h; b.y += b.vy * h; if (b.x < 6) { b.x = 6; b.vx = Math.abs(b.vx); A.sfx('tick', { f: 1700, vol: 0.3 }); } if (b.x > 354) { b.x = 354; b.vx = -Math.abs(b.vx); A.sfx('tick', { f: 1700, vol: 0.3 }); } if (b.y < 6) { b.y = 6; b.vy = Math.abs(b.vy); }
          if (b.vy > 0 && b.y > 404 && b.y < 418 && Math.abs(b.x - pads.x) < pads.w / 2 + 6) { var k = (b.x - pads.x) / (pads.w / 2), sp = Math.hypot(b.vx, b.vy) * 1.004, a = -Math.PI / 2 + k * 1.05; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.y = 403; if (chainN > best) { best = chainN; A.stat('combo', best); } chainN = 0; A.sfx('clack', { k: 5 }); A.haptic(5); }
          bricks.forEach(function (bk) { if (bk.hp <= 0) return; if (b.x > bk.x - 5 && b.x < bk.x + bk.w + 5 && b.y > bk.y - 5 && b.y < bk.y + bk.h + 5) { var ox = Math.min(b.x - bk.x + 5, bk.x + bk.w + 5 - b.x), oy = Math.min(b.y - bk.y + 5, bk.y + bk.h + 5 - b.y); if (ox < oy) b.vx = -b.vx; else b.vy = -b.vy; bk.hp--; chainN++; if (bk.hp <= 0) { score += 10 * chainN; A.stat('score', score); A.sfx('pop', { k: Math.min(9, chainN + 2) }); var q = S.at(bk.x + bk.w / 2, bk.y + bk.h / 2); S.FX.burst(q.x, q.y, { kind: 'chip', n: 7, colors: [bk.c, '#FFFFFF'] }); if (r() < 0.12) pups.push({ x: bk.x + bk.w / 2, y: bk.y, t: r() < 0.5 ? 'multi' : 'wide' }); } else A.sfx('tick', { f: 1100 }); } }); });
          balls = balls.filter(function (b) { return b.y < 460; }); }
        bricks = bricks.filter(function (bk) { return bk.hp > 0; }); A.progress(1 - bricks.length / Math.max(1, bricks.length + score / 10));
        pups.forEach(function (p) { p.y += 120 * dt; if (p.y > 400 && p.y < 418 && Math.abs(p.x - pads.x) < pads.w / 2) { p.y = 999; if (p.t === 'wide') { pads.w = 110; A.later(function () { pads.w = 70; }, 9000); } else if (balls[0]) { var b0 = balls[0]; balls.push({ x: b0.x, y: b0.y, vx: -b0.vx, vy: b0.vy }, { x: b0.x, y: b0.y, vx: b0.vx * 0.8, vy: b0.vy * 1.1 }); } A.sfx('chime', { k: 8 }); A.float(S.P, p.t === 'wide' ? 'Wide paddle!' : 'Multi-ball!', '#FFD43B', 50, 60); } }); pups = pups.filter(function (p) { return p.y < 460; });
        if (!balls.length) { lives--; A.sfx('softlose'); if (lives <= 0) { over = true; A.end(false, { score: score, lives: 0, detail: bricks.length + ' bricks left' }); } else resetBall(); }
        if (!bricks.length && !over) { over = true; A.sfx('fanfare'); var q2 = S.at(180, 150); S.FX.burst(q2.x, q2.y, { kind: 'conf', n: 50, colors: CC }); A.end(true, { score: score, lives: lives, detail: 'Wall cleared · ' + score + ' points' }); } }
      S.c.begin(); var rg = g.createLinearGradient(0, 26, 0, 36); rg.addColorStop(0, '#E9EDF7'); rg.addColorStop(0.5, '#9EA7C4'); rg.addColorStop(1, '#5D6684'); g.fillStyle = rg; g.fillRect(0, 26, 360, 9); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 35, 360, 2); for (var rv = 12; rv < 360; rv += 48) { g.fillStyle = '#C9CED9'; g.beginPath(); g.arc(rv, 30.5, 1.6, 0, 6.3); g.fill(); } A.spotPaint(g, 1, { x: 110, y: 26, w: 140, h: 9, ink: 'rgba(30,34,60,0.85)', mat: 'emboss', upper: true, track: 0.24, k: 0.86 });
      bricks.forEach(function (bk) { K.slabFill(g, bk.x, bk.y, bk.w, bk.h, bk.hp > 1 ? '#C9CED9' : bk.c, 5, { lip: 2 }); if (bk.hp > 1) { g.strokeStyle = 'rgba(40,46,80,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(bk.x + 6, bk.y + 4); g.lineTo(bk.x + 14, bk.y + 9); g.lineTo(bk.x + 10, bk.y + 14); g.stroke(); } });
      pups.forEach(function (p) { K.slabFill(g, p.x - 12, p.y - 6, 24, 12, p.t === 'wide' ? '#3FE0A0' : '#FFD43B', 6, { lip: 1 }); });
      K.slabFill(g, pads.x - pads.w / 2, 410, pads.w, 12, '#5CB8FF', 6, { lip: 3 }); A.spotPaint(g, 0, { x: pads.x - pads.w / 2 + 8, y: 410, w: pads.w - 16, h: 11, ink: '#FFFFFF', mat: 'print', upper: true, track: 0.12, k: 0.66, min: 4 }); balls.forEach(function (b) { K.ballFill(g, b.x, b.y, 6, '#F4F1EA'); });
      txt(g, String(score), 180, 14, 13); for (var l = 0; l < lives; l++) K.ballFill(g, 340 - l * 14, 18, 4.5, '#FF4FB0'); if (!launched && !over) txt(g, 'TAP TO LAUNCH', 180, 360, 13, 'rgba(255,255,255,0.75)');
      A.set({ stats: [{ k: 'Bricks', v: String(bricks.length) }, { k: 'Lives', v: String(lives) }, { k: 'Score', v: String(score) }], note: 'Move the paddle with your finger, mouse or arrows. Where the ball hits the paddle sets its angle.' });
    });
    return {};
  };
})();
