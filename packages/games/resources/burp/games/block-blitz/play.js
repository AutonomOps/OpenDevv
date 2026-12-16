/* ====================================================================================================
 * burp/games/block-blitz/play.js — Block Blitz: the game itself.
 *
 * mount(root, A) builds the board inside root, runs the loop and handles input; A is the host API from
 * burp/engine/kit.js (A.L level settings, A.rnd seeded random, A.loop, A.key, A.drag, A.sfx, A.stat, A.pass, A.end…).
 * The spec (layout, levels, goal, stars, spots) is in index.js next to this file; the helpers it uses come from
 * burp/games/_shared/puzzle-a.js under their original names.
 *
 * A lacquered tray: 64 recessed wells, thick bevelled candy tiles that pop in, a gold preview on every row and column
 * a drop would blast, the lifted piece floating over the finger with a soft shadow, a felt tray for the next three
 * pieces (spot 1 printed on its lip) and a steel nameplate on the bottom bezel (spot 0).
 * Keys: 1 2 3 (or Tab) pick a piece, arrows move it, Enter or Space drops it, Esc puts it back.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/024-block-blitz.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['puzzle-a'];
if (!__G) { console.error('burp/games/block-blitz/play.js needs burp/games/_shared/puzzle-a.js'); return; }
// the group's shared helpers, under their original names
var B = __G.B, K = __G.K, el = __G.el, L = __G.L, D = __G.D, btn = __G.btn, sdSolve = __G.sdSolve, sdGen = __G.sdGen;
var SHAPES = __G.SHAPES, QCOL = __G.QCOL;
var __P = (__B.gameParts = __B.gameParts || {})['block-blitz'] = __B.gameParts['block-blitz'] || {};
__P.mount = function (root, A) {
    var P = L.darkPanel(root, 'background:radial-gradient(120% 80% at 50% 0%, #23388A, #0B1236 80%);'), FX = A.fx(P);
    var c = A.canvas(P, { vw: 400, vh: 556 }), g = c.g, N = 8, CS = 44, OX = 24, OY = 66, grid = [], tray = [], drag = null, score = 0, shown = 0, combo = 0, pops = [], sweeps = [], cur = null;
    var TY = 452, TH = 96, SLOT = 376 / 3;
    // v10.3 (GAMEPLAY-V11 #U005): the combo survives up to three placements without a clear (three pips under the score),
    // so keeping a streak alive is a plan, not luck; named tiers; clearing the whole board pays a bonus
    var grace = 0, GRACE = 3, clears = 0, TIERS = [[8, 'Unstoppable'], [5, 'Amazing'], [3, 'Great'], [2, 'Nice']];
    function tier(n) { for (var t = 0; t < TIERS.length; t++) if (n >= TIERS[t][0]) return TIERS[t][1]; return ''; }
    for (var i = 0; i < 64; i++) grid.push(null);
    function rndPiece() { var big = A.rnd() < A.L.big, pool = big ? SHAPES.slice(12) : SHAPES.slice(0, 14), s = pool[Math.floor(A.rnd() * pool.length)]; var w = 0, h = 0; s.forEach(function (q) { w = Math.max(w, q[0] + 1); h = Math.max(h, q[1] + 1); }); return { cells: s, w: w, h: h, col: K.CANDY[Math.floor(A.rnd() * 6)], used: false }; }
    function deal() { tray = [rndPiece(), rndPiece(), rndPiece()]; tray.forEach(function (p, k) { p.t = performance.now() + k * 90; }); A.sfx('riffle', { n: 6, span: 0.25 }); }
    function fits(p, gx, gy) { return p.cells.every(function (q) { var x = gx + q[0], y = gy + q[1]; return x >= 0 && y >= 0 && x < N && y < N && !grid[y * N + x]; }); }
    function anyFit() { return tray.some(function (p) { if (p.used) return false; for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) if (fits(p, x, y)) return true; return false; }); }
    function slotC(k) { return { x: 12 + SLOT * (k + 0.5), y: TY + TH / 2 }; }
    // rows and columns that a piece at gx, gy would complete (for the gold preview)
    function wouldClear(p, gx, gy) {
      var tmp = grid.slice(), out = { rows: [], cols: [] }; p.cells.forEach(function (q) { tmp[(gy + q[1]) * N + gx + q[0]] = 1; });
      for (var y = 0; y < N; y++) { var f = true; for (var x = 0; x < N; x++) if (!tmp[y * N + x]) { f = false; break; } if (f) out.rows.push(y); }
      for (x = 0; x < N; x++) { var fc = true; for (y = 0; y < N; y++) if (!tmp[y * N + x]) { fc = false; break; } if (fc) out.cols.push(x); }
      return out;
    }
    function place(p, gx, gy) {
      var now = performance.now(); cur = null;
      p.cells.forEach(function (q, j) { grid[(gy + q[1]) * N + gx + q[0]] = { c: p.col, t: now + j * 18 }; }); p.used = true; score += p.cells.length;
      A.sfx('wood', { k: p.cells.length }); A.haptic(10);
      var cl = wouldClear({ cells: [] }, 0, 0), rows = cl.rows, cols = cl.cols, lines = rows.length + cols.length;
      if (lines) {
        combo++; grace = GRACE; var gain = lines * 10 * lines * Math.max(1, combo); score += gain;
        var cleared = {}; rows.forEach(function (y) { for (var x = 0; x < N; x++) cleared[y * N + x] = 1; sweeps.push({ row: y, t: now }); }); cols.forEach(function (x) { for (var y = 0; y < N; y++) cleared[y * N + x] = 1; sweeps.push({ col: x, t: now }); });
        Object.keys(cleared).forEach(function (k, j) { var cell = grid[k]; if (!cell) return; pops.push({ x: OX + (k % N) * CS + CS / 2, y: OY + Math.floor(k / N) * CS + CS / 2, c: cell.c, t: now + j * 12 }); grid[k] = null; });
        A.sfx('bloop', { k: Math.min(10, lines + combo) }); if (lines >= 2) A.sfx('chime', { k: 4 + lines }); A.haptic([12, 30, 12]);
        var tw = tier(combo); A.float(P, (tw ? tw + '! ' : lines >= 3 ? 'MEGA ' : lines === 2 ? 'Double! ' : '') + '+' + gain + (combo > 1 ? ' ×' + combo : ''), '#FFE08A', 50, 13);
        if (tw && TIERS.some(function (t) { return t[0] === combo; })) A.sfx('chime', { k: 6 + Math.min(4, combo >> 1) });
        A.stat('combo', lines); if (lines >= 3) FX.jolt(P, 3);
        if (grid.every(function (v) { return !v; })) { var bonus = 300 * Math.max(1, combo); score += bonus; clears++; FX.jolt(P, 4); A.later(function () { A.float(P, 'Board clear! +' + bonus, '#7CF2B4', 50, 30); A.sfx('fanfare'); var q = FX.at(c.cv); FX.burst(q.x, q.y * 0.6, { kind: 'conf', n: 40, colors: K.CANDY.slice(0, 7) }); }, 280); }
      } else if (combo) { grace--; if (grace <= 0) { if (combo > 2) A.sfx('softlose'); combo = 0; grace = 0; } }
      A.stat('score', score); A.progress(score / A.L.target);
      if (score >= A.L.target && !A.passed) { A.pass({ score: score }); A.sfx('goal'); }
      if (tray.every(function (q) { return q.used; })) deal();
      if (!anyFit()) { var b = A.best(score, false); A.later(function () { A.end(score >= A.L.target, { score: score, detail: score.toLocaleString('en-US') + ' points' + (clears ? ' · ' + clears + ' board clear' + (clears > 1 ? 's' : '') : '') + (b.isNew ? ' · new best' : '') }); }, 500); }
      hud();
    }
    function hud() { A.set({ stats: [{ k: 'Score', v: score.toLocaleString('en-US') }, { k: 'Goal', v: A.L.target.toLocaleString('en-US') }, { k: 'Combo', v: '×' + Math.max(1, combo) }], note: 'Drag a piece onto the board. Fill a row or a column to blast it. Keys: 1 2 3, arrows, Enter.' }); }
    function cell(x, y, s, col, a, flat) { g.globalAlpha = a == null ? 1 : a; K.slabFill(g, x + 3, y + 2, s - 6, s - 6, col, s * 0.2, { lip: s * 0.09, shadow: !flat }); g.globalAlpha = 1; }
    function piecePx(p, x, y, s, a, flat) { p.cells.forEach(function (q) { cell(x + q[0] * s, y + q[1] * s, s, p.col, a, flat); }); }
    function ghostAt(pt) { var p = drag.p, gx = Math.round((pt.x - drag.ox - OX) / CS), gy = Math.round((pt.y - drag.oy - OY) / CS); return { gx: gx, gy: gy, ok: fits(p, gx, gy) }; }
    function slotAt(pt) { if (pt.y < TY - 24 || pt.y > TY + TH + 10) return -1; var k = Math.floor((pt.x - 12) / SLOT); return k >= 0 && k < 3 ? k : -1; }
    A.drag(c.cv, {
      down: function (pt) { if (A.ended) return; var k = slotAt(pt), p = k >= 0 ? tray[k] : null; if (!p || p.used) return; cur = null; drag = { p: p, k: k, x: pt.x, y: pt.y, ox: p.w * CS / 2, oy: p.h * CS + 34 }; A.sfx('tick'); A.haptic(6); },
      move: function (pt) { if (drag) { drag.x = pt.x; drag.y = pt.y; } },
      up: function (pt) { if (!drag) return; var gh = ghostAt(pt); if (gh.ok) place(drag.p, gh.gx, gh.gy); else A.sfx('thud'); drag = null; },
    }, c.pt);
    // keyboard: a cursor piece that moves cell by cell
    function pick(k) { var p = tray[k]; if (!p || p.used || A.ended) return false; var best = null; for (var y = 0; y <= N - p.h && !best; y++) for (var x = 0; x <= N - p.w; x++) if (fits(p, x, y)) { best = { x: x, y: y }; break; } cur = { k: k, p: p, gx: best ? best.x : 0, gy: best ? best.y : 0 }; A.sfx('tick'); return true; }
    function firstFree(from) { for (var j = 0; j < 3; j++) { var k = (from + j) % 3; if (!tray[k].used) return k; } return -1; }
    A.key(function (e) {
      if (A.ended) return false;
      if (e.key === '1' || e.key === '2' || e.key === '3') return pick(+e.key - 1);
      if (e.key === 'Tab') { var nk = firstFree(cur ? cur.k + 1 : 0); return nk >= 0 ? pick(nk) : false; }
      var mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (mv) { if (!cur) { var fk = firstFree(0); if (fk < 0) return false; pick(fk); return true; } cur.gx = K.clamp(cur.gx + mv[0], 0, N - cur.p.w); cur.gy = K.clamp(cur.gy + mv[1], 0, N - cur.p.h); A.sfx('tick', { vol: 0.4 }); return true; }
      if (e.key === 'Enter' || e.key === ' ') { if (!cur) { var f2 = firstFree(0); return f2 >= 0 ? pick(f2) : false; } if (fits(cur.p, cur.gx, cur.gy)) { var cp = cur; cur = null; place(cp.p, cp.gx, cp.gy); return true; } A.sfx('thud'); return true; }
      if (e.key === 'Escape' && cur) { cur = null; return true; }
      return false;
    });
    function frame() {
      // the lacquered board tray, a darker bezel at the bottom for the nameplate, recessed wells
      var bx = OX - 14, by = OY - 14, bw = N * CS + 28, bh = N * CS + 44;
      g.fillStyle = 'rgba(0,0,0,0.35)'; K.rrect(g, bx, by + 8, bw, bh, 24); g.fill();
      var fr = g.createLinearGradient(0, by, 0, by + bh); fr.addColorStop(0, '#3A4FA8'); fr.addColorStop(0.5, '#25358A'); fr.addColorStop(1, '#18245E'); g.fillStyle = fr; K.rrect(g, bx, by, bw, bh, 24); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.5; K.rrect(g, bx + 1, by + 1, bw - 2, bh - 2, 23); g.stroke();
      g.fillStyle = 'rgba(6,10,34,0.55)'; K.rrect(g, OX - 4, OY - 4, N * CS + 8, N * CS + 8, 14); g.fill();
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) { var X = OX + x * CS, Y = OY + y * CS; g.fillStyle = 'rgba(255,255,255,0.05)'; K.rrect(g, X + 3, Y + 3, CS - 6, CS - 6, 9); g.fill(); g.fillStyle = 'rgba(0,0,0,0.22)'; K.rrect(g, X + 3, Y + 3, CS - 6, 5, 4); g.fill(); }
      L.plate(A, g, 0, 132, OY + N * CS + 12, 136, 17);
      // the felt tray
      g.fillStyle = 'rgba(0,0,0,0.3)'; K.rrect(g, 12, TY + 6, 376, TH, 20); g.fill();
      var tf = g.createLinearGradient(0, TY, 0, TY + TH); tf.addColorStop(0, '#1C2A66'); tf.addColorStop(1, '#121C48'); g.fillStyle = tf; K.rrect(g, 12, TY, 376, TH, 20); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 1; for (var k = 1; k < 3; k++) { g.beginPath(); g.moveTo(12 + SLOT * k, TY + 14); g.lineTo(12 + SLOT * k, TY + TH - 14); g.stroke(); }
      L.plate(A, g, 1, 110, TY + TH - 15, 180, 12, { box: { alpha: 0.5 } });
    }
    A.loop(function () {
      c.begin(); var now = performance.now();
      frame();
      var prev = null; if (drag) { var gh = ghostAt(drag); if (gh.ok) prev = { p: drag.p, gx: gh.gx, gy: gh.gy }; } else if (cur) prev = { p: cur.p, gx: cur.gx, gy: cur.gy, key: true };
      var wc = prev && fits(prev.p, prev.gx, prev.gy) ? wouldClear(prev.p, prev.gx, prev.gy) : null, glowK = 0.55 + 0.45 * Math.sin(now / 140);
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) { var v = grid[y * N + x]; if (!v) continue; var age = (now - v.t) / 170; if (age < 0) continue; age = Math.min(1, age); var sc = 1 + 0.2 * Math.sin(age * Math.PI) * (1 - age), dy = (1 - Math.min(1, age * 2)) * -10; g.save(); g.translate(OX + x * CS + CS / 2, OY + y * CS + CS / 2 + dy); g.scale(sc, sc); cell(-CS / 2, -CS / 2, CS, v.c); g.restore(); }
      if (wc) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,214,90,' + (0.18 + 0.16 * glowK) + ')'; wc.rows.forEach(function (r) { K.rrect(g, OX, OY + r * CS + 2, N * CS, CS - 4, 10); g.fill(); }); wc.cols.forEach(function (cc) { K.rrect(g, OX + cc * CS + 2, OY, CS - 4, N * CS, 10); g.fill(); }); g.restore(); }
      if (prev) { var ok = fits(prev.p, prev.gx, prev.gy); if (ok) piecePx(prev.p, OX + prev.gx * CS, OY + prev.gy * CS, CS, prev.key ? 0.55 : 0.34, true); else { g.strokeStyle = 'rgba(255,93,108,0.85)'; g.lineWidth = 3; prev.p.cells.forEach(function (q) { K.rrect(g, OX + (prev.gx + q[0]) * CS + 4, OY + (prev.gy + q[1]) * CS + 4, CS - 8, CS - 8, 9); g.stroke(); }); } }
      sweeps = sweeps.filter(function (sw) { var k = (now - sw.t) / 420; if (k > 1) return false; var a = 1 - k; g.save(); g.globalCompositeOperation = 'lighter'; if (sw.row != null) { var gx = g.createLinearGradient(OX, 0, OX + N * CS, 0); gx.addColorStop(Math.max(0, k - 0.25), 'rgba(255,255,255,0)'); gx.addColorStop(k, 'rgba(255,255,255,' + 0.85 * a + ')'); gx.addColorStop(Math.min(1, k + 0.02), 'rgba(255,255,255,0)'); g.fillStyle = gx; g.fillRect(OX, OY + sw.row * CS, N * CS, CS); } else { var gy2 = g.createLinearGradient(0, OY, 0, OY + N * CS); gy2.addColorStop(Math.max(0, k - 0.25), 'rgba(255,255,255,0)'); gy2.addColorStop(k, 'rgba(255,255,255,' + 0.85 * a + ')'); gy2.addColorStop(Math.min(1, k + 0.02), 'rgba(255,255,255,0)'); g.fillStyle = gy2; g.fillRect(OX + sw.col * CS, OY, CS, N * CS); } g.restore(); return true; });
      pops = pops.filter(function (p) { var k = (now - p.t) / 380; if (k < 0) { cell(p.x - CS / 2, p.y - CS / 2, CS, p.c); return true; } if (k > 1) return false; g.save(); g.translate(p.x, p.y - k * 14); g.rotate(k * 0.6); g.scale(1 + k * 0.5, 1 + k * 0.5); cell(-CS / 2, -CS / 2, CS, p.c, 1 - k); g.restore(); if (k < 0.06 && !p.fx) { p.fx = 1; FX.burst(c.ox + p.x * c.s, c.oy + p.y * c.s, { kind: 'chip', n: 3, colors: [p.c, '#FFFFFF'], speed: [20, 45] }); } return true; });
      for (var k2 = 0; k2 < 3; k2++) {
        var p = tray[k2]; if (p.used || (drag && drag.p === p)) continue; var sc2 = Math.min(28, 108 / p.w, 80 / p.h), ctr = slotC(k2), inK = Math.min(1, Math.max(0, (now - p.t) / 260)), e2 = 1 - Math.pow(1 - inK, 3);
        if (cur && cur.p === p) { g.fillStyle = 'rgba(255,214,90,0.16)'; K.rrect(g, 12 + SLOT * k2 + 6, TY + 6, SLOT - 12, TH - 12, 16); g.fill(); }
        g.save(); g.translate(0, (1 - e2) * 40); g.globalAlpha = e2; piecePx(p, ctr.x - p.w * sc2 / 2, ctr.y - p.h * sc2 / 2 - 6, sc2, e2 * (anyFitOne(p) ? 1 : 0.4)); g.restore();
      }
      if (drag) { var dx = drag.x - drag.ox, dy2 = drag.y - drag.oy; g.fillStyle = 'rgba(0,0,0,0.25)'; drag.p.cells.forEach(function (q) { K.rrect(g, dx + q[0] * CS + 10, dy2 + q[1] * CS + 16, CS - 8, CS - 8, 10); g.fill(); }); piecePx(drag.p, dx, dy2, CS, 0.97); }
      shown += (score - shown) * 0.18; if (Math.abs(score - shown) < 0.5) shown = score;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.font = '900 36px ' + K.FONT; g.textAlign = 'center'; g.fillText(Math.round(shown).toLocaleString('en-US'), 200, 50); g.fillStyle = '#FFFFFF'; g.fillText(Math.round(shown).toLocaleString('en-US'), 200, 47);
      if (combo > 1) { var px = OX + N * CS - 2, pulse = 1 + 0.06 * Math.sin(now / 120); g.save(); g.translate(px, 34); g.scale(pulse, pulse); g.textAlign = 'right'; g.font = '900 17px ' + K.FONT; g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText('COMBO ×' + combo, 0, 2); g.fillStyle = '#FFE08A'; g.fillText('COMBO ×' + combo, 0, 0); g.restore(); for (var gp = 0; gp < GRACE; gp++) { g.fillStyle = gp < grace ? '#FFE08A' : 'rgba(255,255,255,0.18)'; g.beginPath(); g.arc(px - 4 - gp * 13, 48, 4, 0, 6.3); g.fill(); } }
      g.textAlign = 'start';
    });
    function anyFitOne(p) { for (var y = 0; y <= N - p.h; y++) for (var x = 0; x <= N - p.w; x++) if (fits(p, x, y)) return true; return false; }
    deal(); hud();
    return {};
  };
})();
