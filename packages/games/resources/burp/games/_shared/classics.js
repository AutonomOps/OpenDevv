/* ====================================================================================================
 * burp/games/_shared/classics.js — helpers shared by 3 games: power-bricks, frost-tower, slime-split.
 *
 * Moved verbatim from the old burp/games/classics.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['classics'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/classics.js — three classics, renamed and rethemed (megaplan v4 B4):
 *     Power Bricks  a DX-Ball-style breaker with ten capsules (multiball, fireball, wide, small, lasers, catch, slow,
 *                   thru-brick, fast, extra paddle), silver, gold and explosive bricks, 100 symmetric layouts.
 *     Frost Tower   an Icy-Tower-style climber: momentum runs, higher jumps the faster you go, wall bounces, multi-floor
 *                   combos and a tower that starts rising under you.
 *     Slime Split   a Bubble-Trouble-style splitter: fire the harpoon up, every slime splits in two until it is gone.
 *   All canvas on the dark Burp stage, glossy pieces, particles on every hit, pentatonic pitch that climbs with streaks.
 *   Native spots: the paddle and the side rails, the floor signs and the tower banner, the arena banner and the gun.
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
var B = window.BURP; if (!B || !B.lib) { console.error('classics.js needs lib.js'); return; }
var K = B.kit, L = B.lib, D = B.games.def;
function setup(root, A, vw, vh, bg) { var P = L.darkPanel(root, bg || ''), c = A.canvas(P, { vw: vw, vh: vh }); return { P: P, c: c, g: c.g, FX: A.fx(P), at: function (x, y) { return { x: c.ox + x * c.s, y: c.oy + y * c.s }; } }; }
function txt(g, s, x, y, size, col, al) { g.fillStyle = col || '#FFFFFF'; g.font = '900 ' + size + 'px ' + K.FONT; g.textAlign = al || 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
// glass touch pad over a canvas game (hold buttons); returns the element, its `on` flag lives in the returned object
function pad(P, css, label, A) {
  var o = { on: false }, e = K.el('div', 'position:absolute; z-index:6; display:flex; align-items:center; justify-content:center; border-radius:22px; background:rgba(255,255,255,0.1); box-shadow:inset 0 0 0 1.5px rgba(255,255,255,0.22); color:rgba(255,255,255,0.85); font:900 max(14px, 5cqw)/1 ' + K.FONT + '; touch-action:none; user-select:none; -webkit-user-select:none; transition:background .08s ease, transform .08s ease;' + css, P, label);
  function set(v) { o.on = v; e.style.background = v ? 'rgba(216,243,106,0.32)' : 'rgba(255,255,255,0.1)'; e.style.transform = v ? 'scale(0.95)' : ''; }
  e.addEventListener('pointerdown', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { e.setPointerCapture(ev.pointerId); } catch (x) {} set(true); if (o.press) o.press(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { e.addEventListener(n, function () { set(false); }); });
  o.el = e; return o;
}

// ─────────────────────────── Power Bricks ───────────────────────────
var PB_ROW = ['#F0323C', '#FF8A1E', '#FFD43B', '#22B861', '#14C8C8', '#2E6BFF', '#8B5CF6', '#FF4FB0', '#F4F1EA'];
var PB_CAP = {
  multi: { c: '#5D97FF', l: '3', good: 1, name: 'Multiball' }, fire: { c: '#FF5A1E', l: 'F', good: 1, name: 'Fireball' },
  wide: { c: '#22B861', l: 'W', good: 1, name: 'Wide paddle' }, small: { c: '#8A8F9E', l: 'S', good: 0, name: 'Small paddle' },
  laser: { c: '#F0323C', l: 'L', good: 1, name: 'Lasers' }, catch: { c: '#C8E64E', l: 'C', good: 1, name: 'Catch' },
  slow: { c: '#14C8C8', l: '−', good: 1, name: 'Slow ball' }, thru: { c: '#B48CFF', l: 'T', good: 1, name: 'Thru-brick' },
  fast: { c: '#FFB547', l: '+', good: 0, name: 'Fast ball' }, life: { c: '#FF4FB0', l: '♥', good: 1, name: 'Extra paddle' },
};
var PB_BITS = [[0, 0, 1, 0, 0, 0, 1, 0, 0], [0, 0, 0, 1, 0, 1, 0, 0, 0], [0, 0, 1, 1, 1, 1, 1, 0, 0], [0, 1, 1, 0, 1, 0, 1, 1, 0], [1, 1, 1, 1, 1, 1, 1, 1, 1], [1, 0, 1, 1, 1, 1, 1, 0, 1], [1, 0, 1, 0, 0, 0, 1, 0, 1], [0, 0, 0, 1, 0, 1, 0, 0, 0]];
// A symmetric layout for level n: returns rows of cells { t: 'n' | 's' | 'g' | 'x', c } (null = empty).
function pbLayout(n, r) {
  var C = 10, R = Math.min(9, 4 + Math.floor(n / 12) + (n % 10 === 0 ? 1 : 0)), pat = (n - 1) % 8, out = [];
  for (var y = 0; y < R; y++) {
    var row = [];
    for (var x = 0; x < C / 2; x++) {
      var on = true, X = x, Y = y;
      if (pat === 1) on = X >= Y * 0.5 - 0.5;
      else if (pat === 2) on = Math.abs(X - 4.5) + Math.abs(Y - (R - 1) / 2) < R / 2 + 2.6;
      else if (pat === 3) on = (X + Y) % 2 === 0;
      else if (pat === 4) on = !!(PB_BITS[Math.min(7, Math.floor(Y * 8 / R))] || [])[Math.min(8, X + 4)] || Y === R - 1;
      else if (pat === 5) on = r() < 0.7;
      else if (pat === 6) on = Y === 0 || Y === R - 1 || X === 0 || X === 3 || (Y % 3 === 1 && X > 1);
      else if (pat === 7) on = Y % 2 === 0 || X % 2 === 1;
      row.push(on ? { t: 'n', c: PB_ROW[(y + (pat === 3 ? x % 2 : 0)) % PB_ROW.length] } : null);
    }
    out.push(row);
  }
  // materials: silver bands, gold blockers (never a full row), explosive bricks
  out.forEach(function (row, y) {
    row.forEach(function (cell, x) {
      if (!cell) return; var q = r();
      if (n >= 6 && (y === 0 || (n >= 30 && y === 2)) && q < 0.75) cell.t = 's';
      else if (n >= 15 && q < Math.min(0.12, 0.03 + n * 0.0008) && x > 0 && y > 0) cell.t = 'g';
      else if (n >= 8 && q > 1 - Math.min(0.1, 0.03 + n * 0.0007)) cell.t = 'x';
    });
  });
  return out.map(function (row) { var full = row.slice(); for (var x = row.length - 1; x >= 0; x--) full.push(row[x] ? { t: row[x].t, c: row[x].c } : null); return full; });
}

// ─────────────────────────── Frost Tower ───────────────────────────
// World units: x 0..360, height grows upward (floor i sits at height i * 80). The camera follows you up, and from the
// fifth floor (or after four seconds) the tower starts rising on its own, a little faster every 30 seconds. The faster
// you run, the higher you jump; hit a wall at speed and you bounce off it with your momentum. A jump that lands two or
// more floors higher keeps a combo alive; land lower, land too soon or let three seconds pass, and the combo is banked
// (floors squared) if it was four floors or more.
var FT_SKY = [['#9ED8FF', '#3E7FD6'], ['#5B6DE0', '#25205E'], ['#2A1C5E', '#0B0820'], ['#103A4A', '#061418'], ['#4A1B5E', '#140A24']];

// ─────────────────────────── Slime Split ───────────────────────────
// Fire the harpoon straight up; a slime it touches splits into two smaller slimes that hop apart, down to the
// smallest, which pops. Bigger slimes bounce higher. Bars from level 12 block the harpoon and bounce the slimes.
var SS_R = [0, 9, 15, 23, 32], SS_H = [0, 110, 170, 240, 310], SS_C = ['', '#7CE36A', '#FF8AD8', '#5DB8FF', '#FFB547'];

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['classics'] = {
  B: B, K: K, L: L, D: D, setup: setup, txt: txt, pad: pad, PB_ROW: PB_ROW, PB_CAP: PB_CAP, PB_BITS: PB_BITS,
  pbLayout: pbLayout, FT_SKY: FT_SKY, SS_R: SS_R, SS_H: SS_H, SS_C: SS_C
};
})();
