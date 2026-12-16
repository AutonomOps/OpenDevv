/* ====================================================================================================
 * burp/games/_shared/puzzle-a.js — helpers shared by 4 games: sudoku, block-blitz, minesweeper, queens.
 *
 * Moved verbatim from the old burp/games/puzzle-a.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['puzzle-a'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/puzzle-a.js — Sudoku, Block Blitz, Mine Sweep, Crown Queens.
 *   Generators are seeded by A.rnd, so a level is the same board for everyone (fair races and challenges).
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
var B = window.BURP; if (!B || !B.lib) { console.error('puzzle-a.js needs lib.js'); return; }
var K = B.kit, el = K.el, L = B.lib, D = B.games.def;
function btn(parent, css, html) { var b = el('button', 'border:0; cursor:pointer; font-family:' + K.BODY + ';' + css, parent, html); return b; }

// ─────────────────────────── Sudoku ───────────────────────────
// Counts solutions up to "limit" with bitmasks per row, column and box and the most-constrained cell first.
function sdSolve(g, limit) {
  var rows = [0, 0, 0, 0, 0, 0, 0, 0, 0], cols = rows.slice(), boxes = rows.slice(), em = [], count = 0, i;
  for (i = 0; i < 81; i++) { var v = g[i], r = (i / 9) | 0, c = i % 9, bx = ((r / 3) | 0) * 3 + ((c / 3) | 0); if (v) { var bit = 1 << v; rows[r] |= bit; cols[c] |= bit; boxes[bx] |= bit; } else em.push(i); }
  function pc(m) { var n = 0; while (m) { m &= m - 1; n++; } return n; }
  function rec(d) {
    if (d === em.length) { count++; return count >= limit; }
    var bk = -1, bm = 0, bn = 10;
    for (var k = d; k < em.length; k++) { var j = em[k], r2 = (j / 9) | 0, c2 = j % 9, b2 = ((r2 / 3) | 0) * 3 + ((c2 / 3) | 0), m = ~(rows[r2] | cols[c2] | boxes[b2]) & 0x3FE, n = pc(m); if (n < bn) { bn = n; bk = k; bm = m; if (n <= 1) break; } }
    if (!bn) return false;
    var t = em[d]; em[d] = em[bk]; em[bk] = t;
    var cell = em[d], rr = (cell / 9) | 0, cc = cell % 9, bb = ((rr / 3) | 0) * 3 + ((cc / 3) | 0);
    while (bm) { var bit2 = bm & -bm; bm ^= bit2; rows[rr] |= bit2; cols[cc] |= bit2; boxes[bb] |= bit2; if (rec(d + 1)) return true; rows[rr] ^= bit2; cols[cc] ^= bit2; boxes[bb] ^= bit2; }
    t = em[d]; em[d] = em[bk]; em[bk] = t; return false;
  }
  rec(0); return count;
}
function sdGen(rnd, clues) {
  var g = []; for (var i = 0; i < 81; i++) g.push(0);
  (function fill(i) { if (i === 81) return true; if (g[i]) return fill(i + 1); var vs = K.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rnd); for (var k = 0; k < 9; k++) { var v = vs[k], r = (i / 9) | 0, c = i % 9, ok = true; for (var j = 0; j < 9 && ok; j++) { if (g[r * 9 + j] === v || g[j * 9 + c] === v) ok = false; var br = r - r % 3, bc = c - c % 3; if (g[(br + ((j / 3) | 0)) * 9 + bc + j % 3] === v) ok = false; } if (ok) { g[i] = v; if (fill(i + 1)) return true; g[i] = 0; } } return false; })(0);
  var sol = g.slice(), puz = g.slice(), order = K.shuffle(Array.from({ length: 81 }, function (_, k) { return k; }), rnd), left = 81;
  for (var o = 0; o < order.length && left > clues; o++) { var p = order[o], keep = puz[p]; puz[p] = 0; if (sdSolve(puz, 2) !== 1) puz[p] = keep; else left--; }
  return { puz: puz, sol: sol };
}

// ─────────────────────────── Block Blitz (8×8, drag pieces, clear rows and columns) ───────────────────────────
var SHAPES = [[[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [0, 1], [0, 2], [1, 2]], [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]];

// ─────────────────────────── Crown Queens ───────────────────────────
var QCOL = ['#FFB4A2', '#B5E48C', '#A0C4FF', '#FFD6A5', '#CDB4DB', '#9BF6FF', '#FDFFB6', '#FFADAD', '#BDB2FF', '#CAFFBF', '#E9D8A6'];

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['puzzle-a'] = {
  B: B, K: K, el: el, L: L, D: D, btn: btn, sdSolve: sdSolve, sdGen: sdGen, SHAPES: SHAPES, QCOL: QCOL
};
})();
