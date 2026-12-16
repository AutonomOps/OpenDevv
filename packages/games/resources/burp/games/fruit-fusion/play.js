/* ====================================================================================================
 * burp/games/fruit-fusion/play.js — Fruit Fusion: the game itself.
 *
 * mount(root, A) builds the board inside root, runs the loop and handles input; A is the host API from
 * burp/engine/kit.js (A.L level settings, A.rnd seeded random, A.loop, A.key, A.drag, A.sfx, A.stat, A.pass, A.end…).
 * The spec (layout, levels, goal, stars, spots) is in index.js next to this file; the helpers it uses come from
 * burp/games/_shared/arcade-a.js under their original names.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/025-fruit-fusion.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['arcade-a'];
if (!__G) { console.error('burp/games/fruit-fusion/play.js needs burp/games/_shared/arcade-a.js'); return; }
// the group's shared helpers, under their original names
var B = __G.B, K = __G.K, L = __G.L, D = __G.D, txt = __G.txt, hypot = __G.hypot, FR = __G.FR;
var __P = (__B.gameParts = __B.gameParts || {})['fruit-fusion'] = __B.gameParts['fruit-fusion'] || {};
__P.mount = function (root, A) {
    var P = L.darkPanel(root, 'background:radial-gradient(120% 90% at 50% 0%, #FFE9C7, #F7C98B 70%, #E9A35A);'), FX = A.fx(P);
    var VW = 400, VH = 512, c = A.canvas(P, { vw: VW, vh: VH }), g = c.g, WL = A.L.wall, WR = VW - A.L.wall, FLOOR = 480, DANGER = 118;
    var bodies = [], score = 0, top = 0, cur = Math.floor(A.rnd() * 3), nxt = Math.floor(A.rnd() * 3), dropX = VW / 2, cool = 0, overT = 0, pops = [], over = false;
    // the glass jar: a floor shadow, tinted glass, a thick rim with spot 1 embossed on it and a paper label round the
    // base with spot 0 printed on it; glass sheens are drawn in front of the fruit (front()).
    var JX = WL - 6, JW = WR - WL + 12, JY = 90, JH = FLOOR - 84;
    function jar() {
      g.fillStyle = 'rgba(120,60,10,0.25)'; g.beginPath(); g.ellipse(VW / 2, FLOOR + 22, JW * 0.55, 12, 0, 0, 6.3); g.fill();
      var gg = g.createLinearGradient(JX, 0, JX + JW, 0); gg.addColorStop(0, 'rgba(255,255,255,0.42)'); gg.addColorStop(0.18, 'rgba(255,255,255,0.12)'); gg.addColorStop(0.8, 'rgba(255,255,255,0.08)'); gg.addColorStop(1, 'rgba(255,255,255,0.36)');
      g.fillStyle = gg; K.rrect(g, JX, JY, JW, JH, 26); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 4; g.stroke();
      var rg = g.createLinearGradient(0, JY - 8, 0, JY + 10); rg.addColorStop(0, '#FFFFFF'); rg.addColorStop(0.5, '#EADBC4'); rg.addColorStop(1, '#B89A70');
      g.fillStyle = rg; K.rrect(g, JX - 6, JY - 8, JW + 12, 18, 9); g.fill();
      L.plate(A, g, 1, VW / 2 - 80, JY - 6, 160, 14, { plate: 'none', ink: 'rgba(110,80,40,0.8)', box: { mat: 'emboss' } });
      g.fillStyle = '#FFF6E6'; K.rrect(g, JX + 18, FLOOR + 4, JW - 36, 22, 6); g.fill(); g.strokeStyle = 'rgba(200,140,60,0.6)'; g.lineWidth = 1.5; g.stroke();
      L.plate(A, g, 0, JX + 24, FLOOR + 6, JW - 48, 18, { plate: 'none', ink: '#B4561E', box: { mat: 'print' } });
    }
    function front() { g.fillStyle = 'rgba(255,255,255,0.16)'; K.rrect(g, JX + 10, JY + 22, 8, JH - 70, 4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.1)'; K.rrect(g, JX + 24, JY + 22, 4, JH - 120, 2); g.fill(); }
    function stem(x, y, r) { g.strokeStyle = '#6B4423'; g.lineWidth = Math.max(1.5, r * 0.08); g.beginPath(); g.moveTo(x, y - r * 0.9); g.quadraticCurveTo(x + r * 0.05, y - r * 1.1, x + r * 0.12, y - r * 1.2); g.stroke(); g.fillStyle = '#3FA34D'; g.beginPath(); g.ellipse(x + r * 0.3, y - r * 1.06, r * 0.22, r * 0.09, -0.5, 0, 6.3); g.fill(); }
    function add(t, x, y) { var b = { t: t, r: FR[t][0], x: x, y: y, vx: 0, vy: 0, born: performance.now(), m: FR[t][0] * FR[t][0] }; bodies.push(b); return b; }
    function hud() { A.set({ stats: [{ k: 'Score', v: String(score) }, { k: 'Goal', v: String(A.L.target) }, { k: 'Biggest', v: FR[top][2] }], note: 'Move to aim, tap to drop. Two of the same fruit merge into the next one.' }); }
    function drop() { if (over || cool > 0) return; add(cur, Math.max(WL + FR[cur][0], Math.min(WR - FR[cur][0], dropX)), 70); cur = nxt; nxt = Math.floor(A.rnd() * (top >= 5 ? 5 : 4)); cool = 0.45; A.sfx('whoosh', { dur: 0.12 }); }
    A.drag(c.cv, { down: function (p) { dropX = p.x; }, move: function (p) { dropX = p.x; }, hover: function (p) { dropX = p.x; }, up: function (p) { dropX = p.x; drop(); } }, c.pt);
    A.key(function (e) { if (e.key === 'ArrowLeft') { dropX -= 18; return true; } if (e.key === 'ArrowRight') { dropX += 18; return true; } if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') { drop(); return true; } });
    function step(dt) {
      var sub = 6, h = dt / sub;
      for (var s = 0; s < sub; s++) {
        bodies.forEach(function (b) { b.vy += 1200 * h; b.x += b.vx * h; b.y += b.vy * h; b.vx *= 0.999;
          if (b.x - b.r < WL) { b.x = WL + b.r; b.vx = Math.abs(b.vx) * 0.3; } if (b.x + b.r > WR) { b.x = WR - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
          if (b.y + b.r > FLOOR) { b.y = FLOOR - b.r; if (b.vy > 220) A.sfx('plip', { f: 300 + 1200 / b.r, vol: 0.4 }); b.vy = -b.vy * 0.15; b.vx *= 0.92; } });
        for (var i = 0; i < bodies.length; i++) for (var j = i + 1; j < bodies.length; j++) {
          var a = bodies[i], b2 = bodies[j], dx = b2.x - a.x, dy = b2.y - a.y, d = hypot(dx, dy), m = a.r + b2.r;
          if (d >= m || d === 0) continue;
          if (a.t === b2.t && !a.dead && !b2.dead && a.t < FR.length - 1) { a.dead = b2.dead = true; merge(a, b2); continue; }
          var nx = dx / d, ny = dy / d, ov = (m - d), wa = b2.m / (a.m + b2.m), wb = a.m / (a.m + b2.m);
          a.x -= nx * ov * wa; a.y -= ny * ov * wa; b2.x += nx * ov * wb; b2.y += ny * ov * wb;
          var rv = (b2.vx - a.vx) * nx + (b2.vy - a.vy) * ny; if (rv < 0) { var imp = -rv * 0.6; a.vx -= nx * imp * wa; a.vy -= ny * imp * wa; b2.vx += nx * imp * wb; b2.vy += ny * imp * wb; }
        }
        bodies = bodies.filter(function (b) { return !b.dead; });
      }
    }
    function merge(a, b) {
      var t = a.t + 1, n = add(t, (a.x + b.x) / 2, (a.y + b.y) / 2); n.vy = -60; n.pop = performance.now();
      var gain = (t * (t + 1)) / 2 * 2; score += gain; if (t > top) { top = t; A.stat('fruit', t + 1); if (t >= 5) { A.float(P, FR[t][2] + '!', '#FFFFFF', 50, 18); A.sfx('chime', { k: t }); } }
      A.sfx('bloop', { k: t }); A.haptic(t >= 6 ? 16 : 9);
      var px = c.ox + n.x * c.s, py = c.oy + n.y * c.s; FX.burst(px, py, { kind: 'drop', n: 6 + t, colors: [FR[t][1], '#FFFFFF'], speed: [20, 55], up: 20 }); FX.ring(px, py, { r0: n.r * c.s * 0.5, r1: n.r * c.s * 1.6, c: 'rgba(255,255,255,0.9)', w: 3 });
      if (t === FR.length - 1) { FX.burst(px, py, { kind: 'conf', n: 40, colors: K.CANDY.slice(0, 6), speed: [40, 90] }); A.sfx('fanfare'); }
      A.stat('score', score); A.progress(score / A.L.target); if (score >= A.L.target) A.pass({ score: score }); hud();
    }
    A.loop(function (dt) {
      if (!over) { cool -= dt; step(dt); var now = performance.now(), high = bodies.some(function (b) { return now - b.born > 1200 && b.y - b.r < DANGER && Math.abs(b.vy) < 60; }); overT = high ? overT + dt : Math.max(0, overT - dt * 2);
        if (overT > 1.6) { over = true; A.sfx('softlose'); var bb = A.best(score, false); A.later(function () { A.end(score >= A.L.target, { score: score, detail: score + ' points · biggest: ' + FR[top][2] + (bb.isNew ? ' · new best' : '') }); }, 600); } }
      c.begin(); jar();
      g.setLineDash([10, 8]); g.strokeStyle = overT > 0.2 ? 'rgba(240,50,60,' + (0.5 + 0.5 * Math.sin(performance.now() / 90)) + ')' : 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(WL, DANGER); g.lineTo(WR, DANGER); g.stroke(); g.setLineDash([]);
      var now2 = performance.now();
      bodies.forEach(function (b) { var k = b.pop ? Math.min(1, (now2 - b.pop) / 260) : 1, sc = b.pop ? 0.6 + 0.4 * k + 0.15 * Math.sin(k * Math.PI) : 1; K.ballFill(g, b.x, b.y, b.r * sc, FR[b.t][1]); stem(b.x, b.y, b.r * sc); if (b.t >= 4) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(b.x - b.r * 0.25, b.y - b.r * 0.05, b.r * 0.08, 0, 6.3); g.arc(b.x + b.r * 0.25, b.y - b.r * 0.05, b.r * 0.08, 0, 6.3); g.fill(); } });
      front();
      if (!over) { var r = FR[cur][0], x = Math.max(WL + r, Math.min(WR - r, dropX)); g.globalAlpha = cool > 0 ? 0.4 : 1; K.ballFill(g, x, 60, r, FR[cur][1]); stem(x, 60, r); g.globalAlpha = 0.25; g.fillStyle = '#FFFFFF'; g.fillRect(x - 1, 60 + r, 2, FLOOR - 60 - r); g.globalAlpha = 1; }
      txt(g, String(score), 70, 52, 30); g.font = '700 13px ' + K.BODY; g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText('NEXT', WR - 58, 34); K.ballFill(g, WR - 28, 30, Math.min(16, FR[nxt][0]), FR[nxt][1]);
    });
    hud(); return {};
  };
})();
