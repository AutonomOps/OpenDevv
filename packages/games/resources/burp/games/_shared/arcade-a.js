/* ====================================================================================================
 * burp/games/_shared/arcade-a.js — helpers shared by 4 games: fruit-fusion, snake-royale, hungry-hole, wing-flap.
 *
 * Moved verbatim from the old burp/games/arcade-a.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['arcade-a'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/arcade-a.js — Fruit Fusion, Snake Royale, Hungry Hole, Wing Flap (canvas games on A.loop).
 *   All four draw in fixed virtual units (A.canvas vw/vh), so they look the same on a phone and a monitor.
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
var B = window.BURP; if (!B || !B.lib) { console.error('arcade-a.js needs lib.js'); return; }
var K = B.kit, L = B.lib, D = B.games.def;
function txt(g, s, x, y, size, col, al) { g.font = '800 ' + size + 'px ' + K.FONT; g.textAlign = al || 'center'; g.lineWidth = size * 0.16; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.strokeText(s, x, y); g.fillStyle = col || '#FFFFFF'; g.fillText(s, x, y); g.textAlign = 'start'; }
function hypot(x, y) { return Math.sqrt(x * x + y * y); }

// ─────────────────────────── Fruit Fusion ───────────────────────────
var FR = [[12, '#F0323C', 'cherry'], [16, '#FF4F7B', 'strawberry'], [21, '#8B5CF6', 'grape'], [26, '#FF8A1E', 'orange'], [32, '#E5383B', 'apple'], [38, '#B5E48C', 'pear'], [45, '#FFB4A2', 'peach'], [53, '#FFD43B', 'pineapple'], [62, '#7CD992', 'melon'], [72, '#FFE08A', 'coconut'], [84, '#22B861', 'watermelon']];

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['arcade-a'] = {
  B: B, K: K, L: L, D: D, txt: txt, hypot: hypot, FR: FR
};
})();
