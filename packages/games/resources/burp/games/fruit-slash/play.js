/* ====================================================================================================
 * burp/games/fruit-slash/play.js — Fruit Slash: the game itself.
 *
 * mount(root, A) builds the board inside root, runs the loop and handles input; A is the host API from
 * burp/engine/kit.js (A.L level settings, A.rnd seeded random, A.loop, A.key, A.drag, A.sfx, A.stat, A.pass, A.end…).
 * The spec (layout, levels, goal, stars, spots) is in index.js next to this file; the helpers it uses come from
 * burp/games/_shared/arcade-b.js under their original names.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/047-fruit-slash.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-b'];
if (!__G) { console.error('burp/games/fruit-slash/play.js needs burp/games/_shared/arcade-b.js'); return; }
// the group's shared helpers, under their original names
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, CC = __G.CC, setup = __G.setup, txt = __G.txt, passOnce = __G.passOnce;
var FRUIT = __G.FRUIT, GG_SAUCER = __G.GG_SAUCER, ggRocket = __G.ggRocket, ggFlame = __G.ggFlame, ggSaucer = __G.ggSaucer, RB_MAT = __G.RB_MAT, RB_R = __G.RB_R, rbAng = __G.rbAng;
var rbPath = __G.rbPath, rbRock = __G.rbRock, rbShip = __G.rbShip;
var __P = (__B.gameParts = __B.gameParts || {})['fruit-slash'] = __B.gameParts['fruit-slash'] || {};
__P.mount = function (root, A) {
    var S = setup(root, A, 400, 345, 'background:radial-gradient(120% 90% at 50% 0%, #3B2A1E, #1A120C 80%);'), g = S.g, r = A.rnd, items = [], halves = [], trail = [], score = 0, misses = 0, over = false, next = 0.6, st = { P: S.P, passed: false }, bestC = 0, swipeHits = 0;
    // the cutting board behind the fruit: planks with grain and knife marks, spot 1 burnt into the bottom corner
    var grain = []; for (var gi = 0; gi < 26; gi++) grain.push({ y: r() * 345, a: 0.03 + r() * 0.05, w: 0.6 + r() * 1.6, f: r() * 6 });
    function board() {
      var wg = g.createLinearGradient(0, 0, 400, 345); wg.addColorStop(0, '#7A5232'); wg.addColorStop(1, '#4E321C'); g.fillStyle = wg; g.fillRect(0, 0, 400, 345);
      grain.forEach(function (gr) { g.strokeStyle = 'rgba(30,15,5,' + gr.a + ')'; g.lineWidth = gr.w; g.beginPath(); for (var x = 0; x <= 400; x += 20) g.lineTo(x, gr.y + Math.sin(x / 60 + gr.f) * 4); g.stroke(); });
      g.fillStyle = 'rgba(0,0,0,0.25)'; for (var k = 1; k < 4; k++) g.fillRect(k * 100 - 1, 0, 2, 345);
      L.plate(A, g, 1, 250, 312, 140, 22, { plate: 'none', ink: 'rgba(30,14,4,0.55)', box: { mat: 'engrave', hi: 'rgba(255,220,170,0.18)' } });
    }
    function spawn() { var n = 1 + Math.floor(r() * Math.min(4, 1 + A.level / 25)); waveN++; waves[waveN] = { left: 0, miss: false, n: 0 }; for (var i = 0; i < n; i++) { var bomb = r() < A.L.bombs; if (!bomb) { waves[waveN].left++; waves[waveN].n++; } items.push({ w: waveN, x: 60 + r() * 280, y: 370, vx: (r() - 0.5) * 140, vy: -(420 + r() * 140), r: bomb ? 16 : 18 + r() * 6, rot: 0, vr: (r() - 0.5) * 6, f: Math.floor(r() * FRUIT.length), bomb: bomb, cut: false }); } A.sfx('whoosh', { dur: 0.2 }); }
    // v10.3 (GAMEPLAY-V11 #U059): a fast slash through a fruit is a critical (+1), slicing every fruit of a toss before any
    // falls is a clean toss (+2), and the stats push only when they change
    var waveN = 0, waves = {}, crits = 0, cleanN = 0, hudK = '';
    var down = false, last = null;
    A.drag(S.c.cv, { down: function (p) { down = true; last = p; swipeHits = 0; trail = [p]; }, move: function (p) { if (!down || over) return; trail.push(p); if (trail.length > 12) trail.shift(); items.forEach(function (it) { if (it.cut) return; var dx = p.x - last.x, dy = p.y - last.y, L2 = dx * dx + dy * dy || 1, t = K.clamp(((it.x - last.x) * dx + (it.y - last.y) * dy) / L2, 0, 1), px = last.x + dx * t - it.x, py = last.y + dy * t - it.y; if (px * px + py * py < it.r * it.r) slice(it, Math.atan2(dy, dx), Math.sqrt(L2)); }); last = p; }, up: function () { down = false; if (swipeHits >= 3) { score += swipeHits; A.float(S.P, swipeHits + ' fruit combo! +' + swipeHits, '#FFD43B', 50, 30); A.sfx('fanfare'); } if (swipeHits > bestC) { bestC = swipeHits; A.stat('combo', bestC); } swipeHits = 0; trail = []; } }, S.c.pt);
    function slice(it, ang, spd) { it.cut = true; if (it.bomb) { over = true; A.sfx('thud'); A.sfx('clack', { k: 1 }); S.FX.jolt(S.P, 8); var q = S.at(it.x, it.y); S.FX.burst(q.x, q.y, { kind: 'ember', n: 30, colors: ['#FF8A1E', '#FFD43B', '#FFFFFF'] }); A.later(function () { A.end(st.passed, { score: score, detail: 'Sliced a bomb · ' + score + ' points' }); }, 600); return; }
      score++; swipeHits++; if (spd > 46) { score++; crits++; A.float(S.P, 'Critical! +2', '#FFD43B', it.x / 4, it.y / 3.45 - 6); A.sfx('clink', { f: 3000 }); } var wv = waves[it.w]; if (wv) { wv.left--; if (!wv.left && !wv.miss && wv.n >= 2) { score += 2; cleanN++; A.float(S.P, 'Clean toss! +2', '#7CFFB2', 50, 40); A.sfx('chime', { k: 7 }); } } A.stat('score', score); A.progress(score / A.L.goal); passOnce(A, st, score, A.L.goal); A.sfx('whoosh', { dur: 0.08 }); A.sfx('plip', { k: Math.min(9, swipeHits + 2) }); A.haptic(6);
      var col = FRUIT[it.f]; [-1, 1].forEach(function (s) { halves.push({ x: it.x, y: it.y, vx: it.vx + Math.cos(ang + s * 1.57) * 90, vy: it.vy * 0.4 - 40, r: it.r, rot: ang, vr: s * 5, c: col, side: s }); }); var q2 = S.at(it.x, it.y); S.FX.burst(q2.x, q2.y, { kind: 'drop', n: 8, colors: [col[0], col[1]] }); }
    A.loop(function (dt) {
      if (!over) { next -= dt * A.L.rate; if (next <= 0) { spawn(); next = 1.1 + r() * 0.6; } }
      items.forEach(function (it) { it.vy += 420 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt; if (!it.cut && !it.bomb && it.vy > 0 && it.y > 380 && !over) { it.cut = true; misses++; if (waves[it.w]) waves[it.w].miss = true; A.sfx('softlose'); A.float(S.P, 'Missed!', '#FF8A8A', 50, 80); if (misses >= 3) { over = true; A.end(st.passed, { score: score, detail: 'Three misses · ' + score + ' points' }); } } });
      items = items.filter(function (it) { return !it.cut && it.y < 420; }); halves.forEach(function (h) { h.vy += 520 * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vr * dt; }); halves = halves.filter(function (h) { return h.y < 420; });
      S.c.begin(); board();
      items.forEach(function (it) { if (it.bomb) { K.ballFill(g, it.x, it.y, it.r, '#2B2F45'); g.strokeStyle = '#FF8A1E'; g.lineWidth = 2; g.beginPath(); g.moveTo(it.x + 6, it.y - it.r + 2); g.lineTo(it.x + 12, it.y - it.r - 8); g.stroke(); g.fillStyle = Math.sin(performance.now() / 60) > 0 ? '#FFD43B' : '#FF5D6C'; g.beginPath(); g.arc(it.x + 12, it.y - it.r - 9, 3, 0, 6.3); g.fill(); } else { K.ballFill(g, it.x, it.y, it.r, FRUIT[it.f][0]); g.fillStyle = '#22B861'; g.beginPath(); g.ellipse(it.x + 4, it.y - it.r, 6, 3, -0.5, 0, 6.3); g.fill(); if (it.r > 21) { g.save(); g.translate(it.x + it.r * 0.25, it.y + it.r * 0.15); g.rotate(it.rot * 0.2); A.spotPaint(g, 0, { x: -11, y: -5, w: 22, h: 10, mat: 'sticker', bg: '#FFFFFF', ink: '#2E6BFF', upper: true, k: 0.62, min: 3.5 }); g.restore(); } } });
      halves.forEach(function (h) { g.save(); g.translate(h.x, h.y); g.rotate(h.rot); g.beginPath(); g.arc(0, 0, h.r, h.side > 0 ? 0 : Math.PI, h.side > 0 ? Math.PI : 6.283); g.closePath(); g.fillStyle = h.c[0]; g.fill(); g.beginPath(); g.arc(0, 0, h.r * 0.8, h.side > 0 ? 0 : Math.PI, h.side > 0 ? Math.PI : 6.283); g.closePath(); g.fillStyle = h.c[1]; g.fill(); g.restore(); });
      if (trail.length > 1) { g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineCap = 'round'; for (var q = 1; q < trail.length; q++) { g.lineWidth = q / trail.length * 7; g.beginPath(); g.moveTo(trail[q - 1].x, trail[q - 1].y); g.lineTo(trail[q].x, trail[q].y); g.stroke(); } }
      txt(g, String(score), 200, 26, 24); for (var m = 0; m < 3; m++) txt(g, '✕', 340 + m * 18, 24, 16, m < misses ? '#FF5D6C' : 'rgba(255,255,255,0.25)');
      var hk = score + ':' + misses; if (hk !== hudK) { hudK = hk; A.set({ stats: [{ k: 'Score', v: score + ' / ' + A.L.goal }, { k: 'Misses', v: misses + ' / 3' }].concat(crits ? [{ k: 'Criticals', v: String(crits) }] : []), note: 'Swipe across the flying fruit to slice it. Several in one swipe is a combo, a fast slash is a critical, a whole toss sliced is clean. Never slice a bomb.' }); }
    });
    return {};
  };
})();
