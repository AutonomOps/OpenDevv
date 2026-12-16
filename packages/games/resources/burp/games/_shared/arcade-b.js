/* ====================================================================================================
 * burp/games/_shared/arcade-b.js — helpers shared by 13 games: sky-bounce, knife-hit, spiral-smash, color-gate, fruit-slash, road-hop, galaxy-guard, rock-blaster, ball-blast, brick-breaker, ghost-maze, deep-fishing, neon-drift.
 *
 * Moved verbatim from the old burp/games/arcade-b.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['arcade-b'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/arcade-b.js — thirteen one-more-go arcade games: Sky Bounce, Knife Hit, Spiral Smash, Color Gate,
 *   Fruit Slash, Road Hop, Galaxy Guard, Rock Blaster, Ball Blast, Brick Breaker, Ghost Maze, Deep Fishing, Neon Drift.
 *   All canvas, all glossy: marbles with a highlight, slabs with a lip, soft shadows, a short screen jolt on impacts,
 *   particles on every hit and a pitch that climbs with streaks. Each level sets a clear target; reaching it passes the
 *   level and the run continues for a record.
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
var B = window.BURP; if (!B || !B.lib) { console.error('arcade-b.js needs lib.js'); return; }
var K = B.kit, L = B.lib, D = B.games.def;
var CC = ['#F0323C', '#FF8A1E', '#FFD43B', '#22B861', '#14C8C8', '#2E6BFF', '#8B5CF6', '#FF4FB0'];
function setup(root, A, vw, vh, bg) { var P = L.darkPanel(root, bg || ''), c = A.canvas(P, { vw: vw, vh: vh }); return { P: P, c: c, g: c.g, FX: A.fx(P), at: function (x, y) { return { x: c.ox + x * c.s, y: c.oy + y * c.s }; } }; }
function txt(g, s, x, y, size, col, al) { g.fillStyle = col || '#FFFFFF'; g.font = '900 ' + size + 'px ' + K.FONT; g.textAlign = al || 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
function passOnce(A, st, v, goal, msg) { if (!st.passed && v >= goal) { st.passed = true; A.pass({ score: v }); A.sfx('fanfare'); A.float(st.P, msg || 'Level cleared! Keep going', '#7CFFB2', 50, 20); } }

// ─────────────────────────── Fruit Slash ───────────────────────────
var FRUIT = [['#F0323C', '#FFE1E1'], ['#FF8A1E', '#FFE3C2'], ['#FFD43B', '#FFF4C2'], ['#22B861', '#D8F7DF'], ['#8B5CF6', '#EDE4FF']];

// ─────────────────────────── Galaxy Guard ───────────────────────────
// A Galaga-style shooter brought up to the WinCode standard. Your ship is the cover's glossy rocket (a 3D sprite of
// galaxy-guard/ship, with a vector twin until the sprite renders): it banks as it moves, its flame flickers and
// stretches with speed. Saucers swoop into formation, sway, and peel off to dive at you; guards carry a shield ring,
// every 5th wave (and the last wave of a boss level) brings the mothership. Supply pods drift down with power-ups
// (guns up to four streams, a shield bubble, a spare rocket). Kills inside 0.8 s chain a combo that climbs the
// pentatonic scale. Native spots: the rocket's fuselage (read bottom to top), the supply pod's band, and the lit
// sign on a space station that drifts past far behind the fight.
var GG_SAUCER = { drone: ['#FF5FA2', '#B8236A', 1], guard: ['#D8F36A', '#6E8A10', 2], diver: ['#FFB547', '#C2640A', 1] };
function ggRocket(g, x, y, s, tilt, live) {
  // vector twin of galaxy-guard/ship: s = height in units (nose tip to nozzle), centred on x, y
  g.save(); g.translate(x, y); g.rotate(tilt || 0); var w = s * 0.25;
  g.fillStyle = '#C8352B'; [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(d * w * 0.45, s * 0.18); g.quadraticCurveTo(d * w * 1.25, s * 0.26, d * w * 1.3, s * 0.42); g.lineTo(d * w * 0.5, s * 0.36); g.closePath(); g.fill(); });
  var bg = g.createLinearGradient(-w / 2, 0, w / 2, 0); bg.addColorStop(0, '#CFC7B6'); bg.addColorStop(0.35, '#FFFDF7'); bg.addColorStop(0.7, '#F1EADB'); bg.addColorStop(1, '#B9B09D');
  g.fillStyle = bg; g.beginPath(); g.moveTo(-w / 2, s * 0.36); g.lineTo(-w / 2, -s * 0.12); g.quadraticCurveTo(-w / 2, -s * 0.2, -w * 0.46, -s * 0.2); g.lineTo(w * 0.46, -s * 0.2); g.quadraticCurveTo(w / 2, -s * 0.2, w / 2, -s * 0.12); g.lineTo(w / 2, s * 0.36); g.quadraticCurveTo(0, s * 0.4, -w / 2, s * 0.36); g.fill();
  var ng = g.createLinearGradient(-w / 2, 0, w / 2, 0); ng.addColorStop(0, '#A8231B'); ng.addColorStop(0.4, '#FF6A57'); ng.addColorStop(1, '#9E1F18');
  g.fillStyle = ng; g.beginPath(); g.moveTo(-w * 0.47, -s * 0.2); g.quadraticCurveTo(-w * 0.42, -s * 0.44, 0, -s * 0.5); g.quadraticCurveTo(w * 0.42, -s * 0.44, w * 0.47, -s * 0.2); g.closePath(); g.fill();
  g.fillStyle = '#C8352B'; g.fillRect(-w / 2, -s * 0.16, w, s * 0.025);
  g.fillStyle = '#D9DDE6'; g.beginPath(); g.arc(0, -s * 0.08, w * 0.2, 0, 6.3); g.fill(); g.fillStyle = '#2A6FD6'; g.beginPath(); g.arc(0, -s * 0.08, w * 0.15, 0, 6.3); g.fill(); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(-w * 0.05, -s * 0.1, w * 0.05, 0, 6.3); g.fill();
  g.fillStyle = '#5D636D'; g.beginPath(); g.moveTo(-w * 0.32, s * 0.36); g.lineTo(w * 0.32, s * 0.36); g.lineTo(w * 0.24, s * 0.43); g.lineTo(-w * 0.24, s * 0.43); g.closePath(); g.fill();
  g.restore();
}
function ggFlame(g, x, y, s, k, t) {
  var L = s * (0.3 + 0.22 * k) * (1 + 0.12 * Math.sin(t * 31) + 0.08 * Math.sin(t * 17.3)), w = s * 0.13;
  g.save(); g.globalCompositeOperation = 'lighter';
  var hg = g.createRadialGradient(x, y + L * 0.3, 0, x, y + L * 0.3, L * 0.9); hg.addColorStop(0, 'rgba(255,150,60,0.55)'); hg.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = hg; g.beginPath(); g.arc(x, y + L * 0.3, L * 0.9, 0, 6.3); g.fill();
  var og = g.createLinearGradient(0, y, 0, y + L); og.addColorStop(0, 'rgba(255,214,120,0.95)'); og.addColorStop(0.5, 'rgba(255,122,42,0.8)'); og.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = og; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.8, y + L * 0.55, x, y + L); g.quadraticCurveTo(x + w * 0.8, y + L * 0.55, x + w, y); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,250,225,0.95)'; g.beginPath(); g.moveTo(x - w * 0.45, y); g.quadraticCurveTo(x, y + L * 0.62, x + w * 0.45, y); g.closePath(); g.fill();
  g.restore();
}
function ggSaucer(g, x, y, r, type, flash, t, shield) {
  var c = GG_SAUCER[type] || GG_SAUCER.drone;
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(0, r * 0.5, r * 1.1, r * 0.25, 0, 0, 6.3); g.fill();
  var rg = g.createLinearGradient(0, -r * 0.2, 0, r * 0.5); rg.addColorStop(0, K.shade(c[0], 0.35)); rg.addColorStop(0.5, c[0]); rg.addColorStop(1, c[1]);
  g.fillStyle = rg; g.beginPath(); g.ellipse(0, r * 0.12, r * 1.15, r * 0.42, 0, 0, 6.3); g.fill();
  for (var i = 0; i < 5; i++) { var a = -0.9 + i * 0.45, on = Math.sin(t * 6 + i * 1.3) > 0; g.fillStyle = on ? '#FFFFFF' : 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(Math.sin(a) * r * 0.95, r * 0.2 + Math.cos(a) * r * 0.08, r * 0.09, 0, 6.3); g.fill(); }
  var dg = g.createRadialGradient(-r * 0.25, -r * 0.45, r * 0.05, 0, -r * 0.1, r * 0.75); dg.addColorStop(0, 'rgba(255,255,255,0.95)'); dg.addColorStop(0.35, 'rgba(190,235,255,0.75)'); dg.addColorStop(1, 'rgba(90,150,255,0.55)');
  g.fillStyle = dg; g.beginPath(); g.ellipse(0, -r * 0.05, r * 0.62, r * 0.58, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#15132E'; g.beginPath(); g.arc(-r * 0.2, -r * 0.2, r * 0.1, 0, 6.3); g.arc(r * 0.2, -r * 0.2, r * 0.1, 0, 6.3); g.fill();
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(-r * 0.17, -r * 0.24, r * 0.035, 0, 6.3); g.arc(r * 0.23, -r * 0.24, r * 0.035, 0, 6.3); g.fill();
  if (shield) { g.strokeStyle = 'rgba(216,243,106,' + (0.45 + 0.3 * Math.sin(t * 8)) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, r * 1.45, r * 0.95, 0, 0, 6.3); g.stroke(); }
  if (flash > 0) { g.globalAlpha = flash; g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(0, r * 0.05, r * 1.18, r * 0.62, 0, 0, 6.3); g.fill(); g.globalAlpha = 1; }
  g.restore();
}

// ─────────────────────────── Rock Blaster ───────────────────────────
// Rebuilt to the WinCode standard (megaplan v4 C). An Asteroids-style shooter in a wrap-around field. Your glossy
// delta fighter turns toward your drag and thrusts the further you pull, banks into turns, and its flame stretches with
// thrust; it fires on its own whenever something is in its sights (Space fires too). Rocks are lit from the top left,
// cratered, and come in five materials: stone, ice (splits in three), iron (two hits per size), crystal (bursts into
// shards that cut small rocks: chain reactions) and gold ore (spills gems, sometimes a power-up). Gems drift to the
// ship and charge the Nova, a shock ring that clears the space around you. Kills inside a second chain a multiplier
// that climbs the scale. Saucers from level 8; the Rock Titan on boss levels: break its four molten cracks.
// Native spots: the ship's right wing, and the solar panel of a satellite that drifts across the far background.
var RB_MAT = {
  stone: { base: '#A39383', dark: '#463A33', light: '#EADFD0', chip: ['#A39383', '#7C6D61', '#D9CCBD'], hp: 1, pts: 1 },
  ice: { base: '#8ED6F0', dark: '#23668C', light: '#F4FFFF', chip: ['#BFEFFF', '#8ED6F0', '#FFFFFF'], hp: 1, pts: 1.2 },
  iron: { base: '#747C90', dark: '#272B37', light: '#D3D9E8', chip: ['#9AA2B6', '#5A6274', '#E1E6F0'], hp: 2, pts: 1.6 },
  crystal: { base: '#B48CFF', dark: '#4A27A0', light: '#F5ECFF', chip: ['#D6BFFF', '#B48CFF', '#FFFFFF'], hp: 1, pts: 1.5 },
  gold: { base: '#E2AA3C', dark: '#704A0C', light: '#FFF4C6', chip: ['#FFD76A', '#E2AA3C', '#FFF2BE'], hp: 1, pts: 3 },
};
var RB_R = [0, 11, 20, 33];
function rbAng(a, b) { var d = (a - b) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832; return d; }
function rbPath(g, R, pts, rot) { var n = pts.length; g.beginPath(); for (var j = 0; j < n; j++) { var a = j / n * 6.2832 + rot, rr = R * pts[j]; if (j) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); }
// A rock in local space (centred on 0, 0). The light stays top left while the rock turns: the shading gradients are
// fixed, only the outline, craters and veins rotate. GC caches the gradients per material and size.
function rbRock(g, R, pts, rot, mat, cr, flash, t, GC) {
  var M = RB_MAT[mat], key = mat + R, C = GC[key];
  if (!C) {
    C = GC[key] = {};
    C.body = g.createRadialGradient(-R * 0.4, -R * 0.44, R * 0.06, -R * 0.12, -R * 0.12, R * 1.22); C.body.addColorStop(0, M.light); C.body.addColorStop(0.4, M.base); C.body.addColorStop(1, M.dark);
    C.shade = g.createLinearGradient(-R * 0.4, -R * 0.4, R, R); C.shade.addColorStop(0.45, 'rgba(0,0,0,0)'); C.shade.addColorStop(1, 'rgba(0,0,0,0.38)');
    C.rim = g.createLinearGradient(-R, -R, R * 0.25, R * 0.25); C.rim.addColorStop(0, 'rgba(255,255,255,0.6)'); C.rim.addColorStop(1, 'rgba(255,255,255,0)');
    C.metal = g.createLinearGradient(-R, -R, R, R); C.metal.addColorStop(0.3, 'rgba(255,255,255,0)'); C.metal.addColorStop(0.44, 'rgba(255,255,255,0.3)'); C.metal.addColorStop(0.56, 'rgba(255,255,255,0)');
  }
  rbPath(g, R, pts, rot); g.fillStyle = C.body; g.fill();
  g.save(); g.clip();
  for (var j = 0; j < cr.length; j++) {
    var c = cr[j], ca = c.a + rot, cx = Math.cos(ca) * c.d * R, cy = Math.sin(ca) * c.d * R, cs = c.s * R;
    g.fillStyle = 'rgba(20,10,30,0.24)'; g.beginPath(); g.ellipse(cx, cy, cs, cs * 0.84, ca, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.26)'; g.lineWidth = Math.max(0.8, cs * 0.2); g.beginPath(); g.arc(cx, cy, cs * 0.86, 0.15, 1.9); g.stroke();
  }
  if (mat === 'gold') { g.strokeStyle = 'rgba(255,246,200,0.8)'; g.lineWidth = Math.max(1, R * 0.07); g.beginPath(); g.moveTo(Math.cos(rot) * -R * 0.7, Math.sin(rot) * -R * 0.7); g.quadraticCurveTo(Math.cos(rot + 1.3) * R * 0.35, Math.sin(rot + 1.3) * R * 0.35, Math.cos(rot) * R * 0.7, Math.sin(rot) * R * 0.7); g.stroke(); g.lineWidth = Math.max(0.8, R * 0.04); g.beginPath(); g.moveTo(Math.cos(rot + 2) * R * 0.2, Math.sin(rot + 2) * R * 0.2); g.lineTo(Math.cos(rot + 2.4) * R * 0.75, Math.sin(rot + 2.4) * R * 0.75); g.stroke(); }
  if (mat === 'ice') { g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.cos(rot) * -R * 0.5, Math.sin(rot) * -R * 0.5); g.lineTo(Math.cos(rot + 0.9) * R * 0.3, Math.sin(rot + 0.9) * R * 0.3); g.lineTo(Math.cos(rot + 0.3) * R * 0.6, Math.sin(rot + 0.3) * R * 0.6); g.stroke(); }
  if (mat === 'crystal') { var cg = g.createRadialGradient(0, 0, 0, 0, 0, R); cg.addColorStop(0, 'rgba(255,240,255,' + (0.5 + 0.25 * Math.sin(t * 4 + R)) + ')'); cg.addColorStop(1, 'rgba(180,140,255,0)'); g.fillStyle = cg; g.fillRect(-R, -R, R * 2, R * 2); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1; for (j = 0; j < 3; j++) { var fa = rot + j * 2.1; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(fa) * R * 0.8, Math.sin(fa) * R * 0.8); g.stroke(); } }
  if (mat === 'iron') { g.fillStyle = C.metal; g.fillRect(-R, -R, R * 2, R * 2); }
  g.fillStyle = C.shade; g.fillRect(-R, -R, R * 2, R * 2);
  if (flash > 0) { g.fillStyle = 'rgba(255,255,255,' + (flash * 0.75).toFixed(3) + ')'; g.fillRect(-R, -R, R * 2, R * 2); }
  g.restore();
  rbPath(g, R, pts, rot); g.lineWidth = Math.max(1, R * 0.07); g.strokeStyle = C.rim; g.stroke();
}
// The fighter in local space, nose up (-y); s = length.
function rbShip(g, s) {
  var w = s * 0.5;
  [-1, 1].forEach(function (d) {
    var wg = g.createLinearGradient(0, -s * 0.1, d * w, s * 0.32); wg.addColorStop(0, '#5D97FF'); wg.addColorStop(1, '#1A3BA8');
    g.fillStyle = wg; g.beginPath(); g.moveTo(d * s * 0.1, -s * 0.13); g.lineTo(d * w, s * 0.24); g.quadraticCurveTo(d * w * 1.02, s * 0.33, d * w * 0.9, s * 0.33); g.lineTo(d * s * 0.11, s * 0.3); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.moveTo(d * s * 0.11, -s * 0.1); g.lineTo(d * w * 0.96, s * 0.23); g.lineTo(d * w * 0.9, s * 0.25); g.lineTo(d * s * 0.12, -s * 0.03); g.closePath(); g.fill();
    g.fillStyle = '#D8F36A'; g.beginPath(); g.moveTo(d * w * 0.8, s * 0.15); g.lineTo(d * w, s * 0.24); g.quadraticCurveTo(d * w * 1.02, s * 0.33, d * w * 0.9, s * 0.33); g.lineTo(d * w * 0.76, s * 0.31); g.closePath(); g.fill();
  });
  var hg = g.createLinearGradient(-s * 0.13, 0, s * 0.13, 0); hg.addColorStop(0, '#C6BEAC'); hg.addColorStop(0.38, '#FFFDF7'); hg.addColorStop(0.72, '#EEE7D7'); hg.addColorStop(1, '#ABA290');
  g.fillStyle = hg; g.beginPath(); g.moveTo(0, -s * 0.5); g.quadraticCurveTo(s * 0.135, -s * 0.28, s * 0.13, s * 0.06); g.lineTo(s * 0.1, s * 0.37); g.lineTo(-s * 0.1, s * 0.37); g.lineTo(-s * 0.13, s * 0.06); g.quadraticCurveTo(-s * 0.135, -s * 0.28, 0, -s * 0.5); g.fill();
  g.fillStyle = '#E8343C'; g.beginPath(); g.moveTo(0, -s * 0.5); g.quadraticCurveTo(s * 0.075, -s * 0.41, s * 0.09, -s * 0.33); g.lineTo(-s * 0.09, -s * 0.33); g.quadraticCurveTo(-s * 0.075, -s * 0.41, 0, -s * 0.5); g.fill();
  var cg = g.createRadialGradient(-s * 0.03, -s * 0.21, s * 0.01, 0, -s * 0.15, s * 0.11); cg.addColorStop(0, '#FFFFFF'); cg.addColorStop(0.3, '#A6E9FF'); cg.addColorStop(1, '#1D58C8');
  g.fillStyle = cg; g.beginPath(); g.ellipse(0, -s * 0.15, s * 0.058, s * 0.105, 0, 0, 6.2832); g.fill();
  g.fillStyle = '#4A4F5E'; g.beginPath(); g.moveTo(-s * 0.085, s * 0.37); g.lineTo(s * 0.085, s * 0.37); g.lineTo(s * 0.065, s * 0.43); g.lineTo(-s * 0.065, s * 0.43); g.closePath(); g.fill();
}

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['arcade-b'] = {
  B: B, K: K, L: L, D: D, CC: CC, setup: setup, txt: txt, passOnce: passOnce, FRUIT: FRUIT, GG_SAUCER: GG_SAUCER,
  ggRocket: ggRocket, ggFlame: ggFlame, ggSaucer: ggSaucer, RB_MAT: RB_MAT, RB_R: RB_R, rbAng: rbAng, rbPath: rbPath,
  rbRock: rbRock, rbShip: rbShip
};
})();
