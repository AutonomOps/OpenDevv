/* ====================================================================================================
 * burp/games/_shared/rescue.js — helpers shared by 1 game: rope-rescue.
 *
 * Moved verbatim from the old burp/games/rescue.js (kept in burp/games-bkp/). Every name this file declares at
 * top level is published on BURP.shared['rescue'] at the end, so each game folder (burp/games/<id>/) can use the
 * helpers under their original names. The games themselves are in their folders: play.js (mount) and index.js (spec).
 *
 * Original header of the group file:
 *   =====================================================================================================
 *   burp/games/rescue.js — Rope Rescue (cut and rescue): swipe through the ropes so the hero reaches the floor safely,
 *   then he walks out of the EXIT door. Rooms add wall spikes, saw blades, fire pits, a guard to knock out with a
 *   hanging weight, a friend in a cage to drop and free, a balloon that lifts the hero into ceiling spikes, springs and
 *   shelves.
 *
 *   Levels: gen(level, seed) builds a room from a seed. SEEDS holds, for each of the 100 levels, a seed whose room was
 *   checked offline by verify(): at least one cut order wins when the player lets things settle between cuts, and (from
 *   level 4) at least one order fails, so every room is a real puzzle with a real answer.
 *   Physics: position-based (Verlet) round bodies, ropes as max-length constraints, a fixed 1/120 s step: the check and
 *   the game run the same code. Ropes are drawn as soft Verlet chains that sag, snap and dangle (visual only).
 *   Feel (playbook §7): the cut leaves frayed fibres and a twang, the hero squashes on landing, the weight thuds with
 *   dust and a jolt, the cage bursts into planks, the door creaks open and a chime ladder plays as they walk out.
 *   =====================================================================================================
 * =================================================================================================== */
(function () {
var B = window.BURP; if (!B || !B.lib) { console.error('rescue.js needs lib.js'); return; }
var K = B.kit, el = K.el, L = B.lib, D = B.games.def;

// Room geometry in virtual units (the canvas letterboxes it): walls, ceiling beam and floor.
var W = 400, H = 620, FLOOR = 566, CEIL = 38, LW = 20, RW = 380, GR = 1500, DT = 1 / 120, IT = 6;

// ─────────────────────────── level generator ───────────────────────────
// Features unlock one by one (each is introduced alone on its first level) and then mix.
var UNLOCK = { spikeWall: 3, guard: 6, saw: 10, cage: 15, fire: 20, balloon: 26, spring: 32, shelf: 38, floorSpikes: 44 };
function gen(n, seed) {
  var r = K.rng((seed >>> 0) || 1), R = function (a, b) { return a + r() * (b - a); };
  var lv = { n: n, bodies: [], ropes: [], spikes: [], saws: [], fires: [], springs: [], shelves: [], villain: null, cage: -1, feats: [] };
  var doorLeft = r() < 0.5; lv.door = { x: doorLeft ? LW + 14 : RW - 74, w: 60, h: 100 };
  var hx = R(130, 270), hy = R(200, 320);
  lv.bodies.push({ k: 'hero', x: hx, y: hy, r: 20, im: 1 });
  function rope(a, ax, ay, b) { var B0 = lv.bodies[b], sx = a >= 0 ? lv.bodies[a].x : ax, sy = a >= 0 ? lv.bodies[a].y : ay; lv.ropes.push({ a: a, ax: ax, ay: ay, b: b, L: Math.hypot(B0.x - sx, B0.y - sy) }); }
  // the hero's ropes: one straight up, or anchors on both sides (wall or ceiling) so he hangs still
  var nR = n <= 3 ? 1 : n <= 12 ? (r() < 0.55 ? 2 : 1) : (r() < 0.5 ? 2 : 3);
  function leftAnchor() { return r() < 0.5 ? [LW + 6, R(CEIL + 40, hy - 50)] : [R(LW + 24, hx - 70), CEIL + 6]; }
  function rightAnchor() { return r() < 0.5 ? [RW - 6, R(CEIL + 40, hy - 50)] : [R(hx + 70, RW - 24), CEIL + 6]; }
  if (nR === 1) rope(-1, hx + R(-24, 24), CEIL + 6, 0);
  else { var la = leftAnchor(), ra = rightAnchor(); rope(-1, la[0], la[1], 0); rope(-1, ra[0], ra[1], 0); if (nR === 3) rope(-1, hx + R(-30, 30), CEIL + 6, 0); }
  // features
  var pool = Object.keys(UNLOCK).filter(function (f) { return n >= UNLOCK[f]; }), fresh = pool.filter(function (f) { return UNLOCK[f] === n; });
  var nf = n < 3 ? 0 : n < 10 ? 1 : n < 35 ? 1 + (r() < 0.5 ? 1 : 0) : n < 70 ? 2 : 2 + (r() < 0.5 ? 1 : 0);
  var feats = fresh.slice(); K.shuffle(pool, r);
  for (var i = 0; i < pool.length && feats.length < nf; i++) if (feats.indexOf(pool[i]) < 0) feats.push(pool[i]);
  var doorC = lv.door.x + lv.door.w / 2;
  function clearOfDoor(x, half) { return Math.abs(x - doorC) > half + 44; }
  feats.forEach(function (f) {
    if (f === 'spikeWall') { var left = r() < 0.5, y0 = R(110, 290), h0 = R(130, 210); lv.spikes.push({ x: left ? LW : RW - 22, y: y0, w: 22, h: h0, dir: left ? 'r' : 'l' }); }
    else if (f === 'guard') {
      var vx = 0, tries = 0; do { vx = R(70, 330); tries++; } while ((!clearOfDoor(vx, 20) || Math.abs(vx - hx) < 40) && tries < 40);
      lv.villain = { x: vx, y: FLOOR - 34, r: 22 };
      var wi = lv.bodies.push({ k: 'weight', x: vx, y: R(250, 400), r: 22, im: 0.25 }) - 1; rope(-1, vx, CEIL + 6, wi);
    } else if (f === 'saw') { var sx = 0, sy = 0, t2 = 0; do { sx = R(80, 320); sy = R(270, 470); t2++; } while (Math.hypot(sx - hx, sy - hy) < 95 && t2 < 40); lv.saws.push({ x: sx, y: sy, r: 26 }); }
    else if (f === 'cage') {
      var cx = 0, t3 = 0; do { cx = R(70, 330); t3++; } while ((Math.abs(cx - hx) < 95 || (lv.villain && Math.abs(cx - lv.villain.x) < 60)) && t3 < 40);
      lv.cage = lv.bodies.push({ k: 'cage', x: cx, y: R(200, 330), r: 30, im: 0.34 }) - 1; rope(-1, cx, CEIL + 6, lv.cage);
    } else if (f === 'fire') { var fw = R(70, 120), fx = Math.max(LW + 4, Math.min(RW - 4 - fw, hx - fw / 2 + R(-20, 20))); if (clearOfDoor(fx + fw / 2, fw / 2)) lv.fires.push({ x: fx, w: fw }); }
    else if (f === 'balloon') {
      // the hero is tied down from below, so the balloon cannot lift him until those ropes are cut
      lv.ropes = lv.ropes.filter(function (rp) { return rp.b !== 0; });
      var low = r() < 0.5 ? 2 : 1, sideL = [LW + 6, R(hy + 60, FLOOR - 40)], sideR = [RW - 6, R(hy + 60, FLOOR - 40)], under = [hx + R(-30, 30), FLOOR - 6];
      if (low === 1) rope(-1, under[0], under[1], 0); else { rope(-1, sideL[0], sideL[1], 0); rope(-1, sideR[0], sideR[1], 0); }
      var bi = lv.bodies.push({ k: 'balloon', x: hx, y: hy - 74, r: 17, im: 2.2, lift: GR * 2.5 }) - 1; rope(0, 0, 0, bi);
      lv.spikes.push({ x: Math.max(LW, hx - 90), y: CEIL, w: 180, h: 20, dir: 'd' });
    } else if (f === 'spring') { lv.springs.push({ x: hx - 26 + R(-14, 14), y: FLOOR - 16, w: 52, h: 16 }); }
    else if (f === 'shelf') { var sw = R(90, 140); lv.shelves.push({ x: Math.max(LW + 2, Math.min(RW - 2 - sw, hx - sw / 2 + R(-30, 30))), y: R(hy + 80, 470), w: sw, h: 14 }); }
    else if (f === 'floorSpikes') { var w2 = R(60, 100), x2 = 0, t4 = 0; do { x2 = R(LW + 4, RW - 4 - w2); t4++; } while (!clearOfDoor(x2 + w2 / 2, w2 / 2) && t4 < 40); lv.spikes.push({ x: x2, y: FLOOR - 20, w: w2, h: 20, dir: 'u' }); }
    lv.feats.push(f);
  });
  return lv;
}

// ─────────────────────────── physics ───────────────────────────
function world(lv) {
  var w = { t: 0, bodies: [], ropes: [], dead: '', landed: false, won: false, ko: !lv.villain, freed: lv.cage < 0, ev: [], calm: 0 };
  lv.bodies.forEach(function (b) { w.bodies.push({ k: b.k, x: b.x, y: b.y, px: b.x, py: b.y, r: b.r, im: b.im, lift: b.lift || 0, alive: true, ground: '', shelfT: 0 }); });
  lv.ropes.forEach(function (rp) { w.ropes.push({ a: rp.a, ax: rp.ax, ay: rp.ay, b: rp.b, L: rp.L, cut: false }); });
  return w;
}
function cutRope(w, i) { var rp = w.ropes[i]; if (!rp || rp.cut) return false; rp.cut = true; w.ev.push({ k: 'cut', i: i }); return true; }
// Push a body out of a surface along (nx, ny) and bounce its velocity (Verlet: velocity is x − px).
function touch(w, b, nx, ny, pen, what) {
  b.x += nx * pen; b.y += ny * pen;
  var vx = b.x - b.px, vy = b.y - b.py, vn = vx * nx + vy * ny;
  if (vn < 0) {
    var tx = vx - vn * nx, ty = vy - vn * ny, fr = what === 'floor' || what === 'shelf' ? 0.16 : 0.06, e = b.k === 'weight' ? 0.08 : b.k === 'balloon' ? 0.5 : 0.22;
    var out = what === 'spring' && ny < -0.7 ? 1180 * DT : -vn * e;
    vx = tx * (1 - fr) + out * nx; vy = ty * (1 - fr) + out * ny; b.px = b.x - vx; b.py = b.y - vy;
    if (-vn / DT > 40) w.ev.push({ k: 'hit', b: b, what: what, v: -vn / DT });
  }
  if (ny < -0.7 && (what === 'floor' || what === 'shelf' || what === 'spring')) b.ground = what;
}
function rectTouch(w, b, s, what) {
  var cx = Math.max(s.x, Math.min(s.x + s.w, b.x)), cy = Math.max(s.y, Math.min(s.y + s.h, b.y)), dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= b.r * b.r) return;
  if (d2 > 1e-8) { var d = Math.sqrt(d2); touch(w, b, dx / d, dy / d, b.r - d, what); } else touch(w, b, 0, -1, b.y - s.y + b.r, what);
}
function step(w, lv) {
  var bs = w.bodies, i, j, b; w.t += DT;
  for (i = 0; i < bs.length; i++) { b = bs[i]; if (!b.alive) continue; var vx = (b.x - b.px) * 0.999, vy = (b.y - b.py) * 0.999; b.px = b.x; b.py = b.y; b.x += vx; b.y += vy + (b.lift ? -b.lift : GR) * DT * DT; b.ground = ''; }
  for (var it = 0; it < IT; it++) {
    for (i = 0; i < w.ropes.length; i++) {
      var rp = w.ropes[i]; if (rp.cut) continue; var Bb = bs[rp.b]; if (!Bb.alive) continue;
      var Ab = rp.a >= 0 ? bs[rp.a] : null; if (Ab && !Ab.alive) continue;
      var ax = Ab ? Ab.x : rp.ax, ay = Ab ? Ab.y : rp.ay, wa = Ab ? Ab.im : 0, dx = Bb.x - ax, dy = Bb.y - ay, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= rp.L || d < 1e-6) continue;
      var c = (d - rp.L) / d / (wa + Bb.im); Bb.x -= dx * c * Bb.im; Bb.y -= dy * c * Bb.im; if (Ab) { Ab.x += dx * c * wa; Ab.y += dy * c * wa; }
    }
    for (i = 0; i < bs.length; i++) {
      b = bs[i]; if (!b.alive) continue;
      if (b.x - b.r < LW) touch(w, b, 1, 0, LW + b.r - b.x, 'wall');
      if (b.x + b.r > RW) touch(w, b, -1, 0, b.x + b.r - RW, 'wall');
      if (b.y - b.r < CEIL) touch(w, b, 0, 1, CEIL + b.r - b.y, 'ceil');
      if (b.y + b.r > FLOOR) touch(w, b, 0, -1, b.y + b.r - FLOOR, 'floor');
      for (j = 0; j < lv.shelves.length; j++) rectTouch(w, b, lv.shelves[j], 'shelf');
      for (j = 0; j < lv.springs.length; j++) rectTouch(w, b, lv.springs[j], 'spring');
    }
    for (i = 0; i < bs.length; i++) for (j = i + 1; j < bs.length; j++) {
      var p = bs[i], q = bs[j]; if (!p.alive || !q.alive || p.k === 'balloon' || q.k === 'balloon') continue;
      var ex = q.x - p.x, ey = q.y - p.y, dd = Math.sqrt(ex * ex + ey * ey), rr = p.r + q.r; if (dd >= rr || dd < 1e-6) continue;
      var nx = ex / dd, ny = ey / dd, pen = (rr - dd) / (p.im + q.im);
      var rv = ((q.x - q.px) - (p.x - p.px)) * nx + ((q.y - q.py) - (p.y - p.py)) * ny;
      p.x -= nx * pen * p.im; p.y -= ny * pen * p.im; q.x += nx * pen * q.im; q.y += ny * pen * q.im;
      if (rv < 0) { var jn = -rv * 1.15 / (p.im + q.im); p.px += nx * jn * p.im; p.py += ny * jn * p.im; q.px -= nx * jn * q.im; q.py -= ny * jn * q.im; if (-rv / DT > 60) w.ev.push({ k: 'bump', a: p, b: q, v: -rv / DT }); }
    }
  }
  rules(w, lv);
}
function die(w, why) { if (!w.dead && !w.won) { w.dead = why; w.ev.push({ k: 'dead', why: why }); } }
function rules(w, lv) {
  var h = w.bodies[0], i;
  for (i = 0; i < w.ev.length; i++) {
    var e = w.ev[i];
    if (e.k === 'bump' && (e.a === h || e.b === h) && e.v > 260) { var o = e.a === h ? e.b : e.a; if (o.k === 'weight' || o.k === 'cage') die(w, 'crushed'); }
    if (e.k === 'hit' && e.b.k === 'cage' && e.what === 'floor' && e.v > 170 && !w.freed) { e.b.alive = false; w.freed = true; w.ev.push({ k: 'cage', x: e.b.x, y: e.b.y }); }
  }
  // balloons pop on spikes
  w.bodies.forEach(function (b) { if (b.k === 'balloon' && b.alive) lv.spikes.forEach(function (s) { if (circRect(b, s, 0.9)) { b.alive = false; w.ev.push({ k: 'pop', x: b.x, y: b.y }); } }); });
  // the guard is knocked out by anything heavy falling on his head
  if (lv.villain && !w.ko) w.bodies.forEach(function (b) { if ((b.k === 'weight' || b.k === 'cage') && b.alive && Math.hypot(b.x - lv.villain.x, b.y - lv.villain.y) < b.r + lv.villain.r && (b.y - b.py) / DT > 120) { w.ko = true; w.ev.push({ k: 'ko', x: lv.villain.x, y: lv.villain.y }); } });
  if (w.dead || w.won) return;
  for (i = 0; i < lv.spikes.length; i++) if (circRect(h, lv.spikes[i], 0.72)) return die(w, 'spikes');
  for (i = 0; i < lv.saws.length; i++) { var s = lv.saws[i]; if (Math.hypot(h.x - s.x, h.y - s.y) < s.r + h.r * 0.72) return die(w, 'saw'); }
  if (h.ground === 'floor') for (i = 0; i < lv.fires.length; i++) if (h.x > lv.fires[i].x - h.r * 0.4 && h.x < lv.fires[i].x + lv.fires[i].w + h.r * 0.4) return die(w, 'fire');
  if (h.ground === 'shelf') { h.shelfT += DT; if (h.shelfT > 0.4) { var dir = lv.door.x + lv.door.w / 2 > h.x ? 1 : -1; h.px = h.x - dir * 150 * DT; h.py = h.y + 380 * DT; h.shelfT = 0; w.ev.push({ k: 'hop' }); } } else h.shelfT = 0;
  if (h.ground === 'floor' && !w.landed) { w.landed = true; w.ev.push({ k: 'land', v: (h.y - h.py) / DT }); if (lv.villain && !w.ko) return die(w, 'caught'); }
  if (w.landed && w.freed && w.ko && Math.hypot(h.x - h.px, h.y - h.py) / DT < 60) { w.won = true; w.ev.push({ k: 'won' }); }
}
function circRect(b, s, k) { var r = b.r * k, cx = Math.max(s.x, Math.min(s.x + s.w, b.x)), cy = Math.max(s.y, Math.min(s.y + s.h, b.y)); return (b.x - cx) * (b.x - cx) + (b.y - cy) * (b.y - cy) < r * r; }
function calm(w) { for (var i = 0; i < w.bodies.length; i++) { var b = w.bodies[i]; if (b.alive && Math.hypot(b.x - b.px, b.y - b.py) / DT > 26) return false; } return true; }

// ─────────────────────────── offline check ───────────────────────────
// Plays one cut order the way a careful player does: cut, wait until everything is still (or 2.4 s), cut the next.
// The room must hang still before the first cut: nobody lands, dies or pops a balloon while it settles.
function settle(lv) { var w = world(lv); for (var i = 0; i < 150; i++) { step(w, lv); for (var j = 0; j < w.ev.length; j++) if (w.ev[j].k === 'pop') return null; w.ev.length = 0; if (w.dead || w.landed) return null; } return w; }
function play(lv, order) {
  var w = settle(lv); if (!w) return -1;
  var k = 0, wait = 0.4, still = 0, after = 0;
  for (var s = 0; s < 120 * 16; s++) {
    if (k < order.length) { wait -= DT; still = calm(w) ? still + DT : 0; if (wait <= 0 && (still >= 0.22 || wait <= -2.4)) { cutRope(w, order[k++]); wait = 0.4; still = 0; } }
    else { after += DT; if (after > 6) return 0; }
    step(w, lv); w.ev.length = 0;
    if (w.dead) return 0; if (w.won) return 1;
  }
  return 0;
}
function perms(a) { if (a.length <= 1) return [a.slice()]; var out = []; a.forEach(function (x, i) { perms(a.slice(0, i).concat(a.slice(i + 1))).forEach(function (p) { out.push([x].concat(p)); }); }); return out; }
// → { ok, wins, total, best }   ok = solvable, and (from level 4) at least one order fails.
function verify(lv) {
  if (lv.ropes.length > 5 || !settle(lv)) return { ok: false, wins: 0, total: 0 };
  var all = perms(lv.ropes.map(function (_, i) { return i; })), wins = 0, best = null;
  all.forEach(function (o) { if (play(lv, o) === 1) { wins++; if (!best) best = o; } });
  return { ok: wins > 0 && (lv.n < 4 || wins < all.length), wins: wins, total: all.length, best: best };
}

// Seeds found by verify() for levels 1–100: the first seed per level whose room is solvable, has a failing order from
// level 4 and keeps the share of winning orders under 75 % (levels 4–19), 60 % (20–49) and 45 % (50–100).
var SEEDS = [1000, 2000, 3000, 4003, 5003, 6000, 7000, 8000, 9000, 10003, 11001, 12000, 13000, 14000, 15002, 16001, 17000, 18000, 19001, 20003, 21000, 22000, 23001, 24001, 25001, 26003, 27002, 28002, 29000, 30000, 31000, 32003, 33001, 34008, 35000, 36000, 37000, 38000, 39004, 40001, 41000, 42001, 43003, 44003, 45006, 46001, 47006, 48001, 49000, 50006, 51018, 52001, 53000, 54011, 55008, 56008, 57004, 58000, 59000, 60004, 61009, 62009, 63000, 64011, 65015, 66002, 67001, 68006, 69002, 70000, 71006, 72003, 73017, 74016, 75001, 76009, 77000, 78002, 79000, 80000, 81012, 82012, 83002, 84007, 85000, 86011, 87013, 88001, 89000, 90005, 91002, 92001, 93007, 94005, 95003, 96001, 97000, 98000, 99011, 100002];

// ─────────────────────────── drawing helpers ───────────────────────────
function rr(g, x, y, w, h, r) { K.rrect(g, x, y, w, h, r); }
function grad(g, x0, y0, x1, y1, stops) { var q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (s) { q.addColorStop(s[0], s[1]); }); return q; }
// The room: a cream stone wall, a wooden ceiling beam, light side pillars and a glossy green floor (drawn once).
function roomCanvas() {
  var S = 2, c = document.createElement('canvas'); c.width = W * S; c.height = H * S; var g = c.getContext('2d'); g.scale(S, S);
  g.fillStyle = '#F3E6C4'; g.fillRect(0, 0, W, H);
  var rnd = K.rng(77);
  for (var row = 0; row * 34 < FLOOR; row++) {
    var off = row % 2 ? -30 : 0;
    for (var x = off; x < W; x += 60) {
      var bx = x + 3 + rnd() * 2, by = CEIL - 6 + row * 34 + 3, bw = 54 - rnd() * 6, bh = 28;
      g.fillStyle = 'rgba(160,130,80,0.16)'; rr(g, bx + 1, by + 2, bw, bh, 9); g.fill();
      g.fillStyle = 'hsl(' + (44 + rnd() * 6) + ', 62%, ' + (86 + rnd() * 4) + '%)'; rr(g, bx, by, bw, bh, 9); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)'; rr(g, bx + 4, by + 3, bw - 8, 6, 3); g.fill();
    }
  }
  // side pillars
  [[0, LW], [RW, W - RW]].forEach(function (p) { g.fillStyle = grad(g, p[0], 0, p[0] + p[1], 0, [[0, '#FBF4E0'], [1, '#E9DAB2']]); g.fillRect(p[0], 0, p[1], H); });
  g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(LW, 0, 6, FLOOR); g.fillRect(RW - 6, 0, 6, FLOOR);
  // ceiling beam
  g.fillStyle = grad(g, 0, 0, 0, CEIL, [[0, '#8A5A2B'], [0.7, '#A86E36'], [1, '#6E4520']]); g.fillRect(0, 0, W, CEIL);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 4, W, 3);
  for (var k2 = 0; k2 < 7; k2++) { g.strokeStyle = 'rgba(60,30,10,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 10 + k2 * 4); g.bezierCurveTo(W * 0.3, 8 + k2 * 4 + rnd() * 3, W * 0.6, 12 + k2 * 4 - rnd() * 3, W, 10 + k2 * 4); g.stroke(); }
  // floor
  g.fillStyle = grad(g, 0, FLOOR, 0, H, [[0, '#4CC46A'], [0.25, '#36A955'], [1, '#226F38']]); g.fillRect(0, FLOOR, W, H - FLOOR);
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, FLOOR, W, 2);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, FLOOR - 4, W, 4);
  return c;
}
function anchorBox(g, x, y) {
  g.fillStyle = 'rgba(0,0,0,0.18)'; rr(g, x - 10, y - 7, 22, 20, 6); g.fill();
  g.fillStyle = grad(g, x, y - 10, x, y + 10, [[0, '#C9CBD8'], [0.5, '#9EA2B6'], [1, '#6F7389']]); rr(g, x - 11, y - 10, 22, 20, 6); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.6)'; rr(g, x - 8, y - 8, 16, 5, 3); g.fill();
}
// A glossy blue rope through a chain of points (dark core, bright body, light highlight).
function ropePath(g, pts) { g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (var i = 1; i < pts.length - 1; i++) { var mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2; g.quadraticCurveTo(pts[i].x, pts[i].y, mx, my); } var lp = pts[pts.length - 1]; g.lineTo(lp.x, lp.y); }
function drawRope(g, pts, hot) {
  if (pts.length < 2) return; g.lineCap = 'round'; g.lineJoin = 'round';
  ropePath(g, pts); g.strokeStyle = hot ? '#0B5FA8' : '#0E6BB8'; g.lineWidth = 8.5; g.stroke();
  ropePath(g, pts); g.strokeStyle = hot ? '#5CD0FF' : '#2EA8F2'; g.lineWidth = 6; g.stroke();
  g.save(); g.translate(-1.2, -1.2); ropePath(g, pts); g.strokeStyle = 'rgba(210,244,255,0.85)'; g.lineWidth = 1.6; g.stroke(); g.restore();
}
function spikes(g, s) {
  var n, i, tip = '#5E8A93', base = '#86343F';
  g.fillStyle = grad(g, s.x, s.y, s.x + s.w, s.y + s.h, [[0, '#9C4450'], [1, base]]);
  if (s.dir === 'r' || s.dir === 'l') {
    var bx = s.dir === 'r' ? s.x : s.x + s.w - 8; rr(g, bx, s.y, 8, s.h, 3); g.fill(); n = Math.max(2, Math.round(s.h / 26));
    for (i = 0; i < n; i++) { var cy = s.y + (i + 0.5) * s.h / n, x0 = s.dir === 'r' ? s.x + 7 : s.x + s.w - 7, x1 = s.dir === 'r' ? s.x + s.w : s.x; g.fillStyle = grad(g, x0, cy - 10, x1, cy + 10, [[0, '#9FC3CA'], [0.55, tip], [1, '#2F4C53']]); g.beginPath(); g.moveTo(x0, cy - 11); g.lineTo(x1, cy); g.lineTo(x0, cy + 11); g.closePath(); g.fill(); }
  } else {
    var by = s.dir === 'u' ? s.y + s.h - 7 : s.y; rr(g, s.x, by, s.w, 7, 3); g.fill(); n = Math.max(2, Math.round(s.w / 24));
    for (i = 0; i < n; i++) { var cx = s.x + (i + 0.5) * s.w / n, y0 = s.dir === 'u' ? s.y + s.h - 6 : s.y + 6, y1 = s.dir === 'u' ? s.y : s.y + s.h; g.fillStyle = grad(g, cx - 10, y0, cx + 10, y1, [[0, '#9FC3CA'], [0.55, tip], [1, '#2F4C53']]); g.beginPath(); g.moveTo(cx - 10, y0); g.lineTo(cx, y1); g.lineTo(cx + 10, y0); g.closePath(); g.fill(); }
  }
}
function saw(g, s, t) {
  g.save(); g.translate(s.x, s.y); g.rotate(t * 9);
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.arc(3, 4, s.r, 0, 6.283); g.fill();
  g.beginPath(); for (var i = 0; i < 32; i++) { var a = i / 32 * 6.283, rad = i % 2 ? s.r * 0.82 : s.r; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } g.closePath();
  var q = g.createRadialGradient(-s.r * 0.3, -s.r * 0.3, 2, 0, 0, s.r); q.addColorStop(0, '#FFFFFF'); q.addColorStop(0.45, '#C9CED9'); q.addColorStop(1, '#7D8496'); g.fillStyle = q; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, s.r * 0.6, 0.4, 1.6); g.stroke();
  g.fillStyle = '#E5484D'; g.beginPath(); g.arc(0, 0, s.r * 0.28, 0, 6.283); g.fill(); g.fillStyle = '#FFD0D2'; g.beginPath(); g.arc(-3, -3, s.r * 0.09, 0, 6.283); g.fill();
  g.restore();
}
function fire(g, f, t) {
  g.fillStyle = grad(g, 0, FLOOR - 4, 0, FLOOR + 14, [[0, '#2A1210'], [1, '#120707']]); rr(g, f.x, FLOOR - 4, f.w, 18, 6); g.fill();
  for (var i = 0; i < f.w / 12; i++) {
    var x = f.x + 8 + i * 12, ph = t * 7 + i * 1.7, hgt = 26 + Math.sin(ph) * 8 + Math.sin(ph * 2.3) * 5;
    g.fillStyle = grad(g, x, FLOOR - hgt, x, FLOOR, [[0, 'rgba(255,230,120,0.95)'], [0.45, 'rgba(255,140,40,0.95)'], [1, 'rgba(230,40,30,0.9)']]);
    g.beginPath(); g.moveTo(x - 8, FLOOR); g.quadraticCurveTo(x - 9, FLOOR - hgt * 0.5, x + Math.sin(ph) * 3, FLOOR - hgt); g.quadraticCurveTo(x + 9, FLOOR - hgt * 0.5, x + 8, FLOOR); g.fill();
  }
}
function spring(g, s, k) {
  var top = s.y + (1 - k) * 8; g.strokeStyle = '#8A93A8'; g.lineWidth = 3; g.beginPath();
  for (var i = 0; i <= 6; i++) { var y = top + 6 + (FLOOR - top - 6) * i / 6, x = s.x + (i % 2 ? 10 : s.w - 10); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
  g.fillStyle = grad(g, 0, top, 0, top + 8, [[0, '#FF6B6B'], [1, '#C92A2A']]); rr(g, s.x, top, s.w, 8, 4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; rr(g, s.x + 4, top + 1, s.w - 8, 2, 1); g.fill();
}
function shelf(g, s) { g.fillStyle = 'rgba(0,0,0,0.14)'; rr(g, s.x + 2, s.y + 4, s.w, s.h, 4); g.fill(); g.fillStyle = grad(g, 0, s.y, 0, s.y + s.h, [[0, '#A5485A'], [1, '#6E2533']]); rr(g, s.x, s.y, s.w, s.h, 4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.3)'; rr(g, s.x + 3, s.y + 2, s.w - 6, 3, 2); g.fill(); }
function door(g, d, open) {
  var x = d.x, y = FLOOR - d.h;
  g.fillStyle = '#B67A3E'; rr(g, x - 6, y - 6, d.w + 12, d.h + 6, 6); g.fill();
  g.fillStyle = '#3A2414'; g.fillRect(x, y, d.w, d.h);
  if (open > 0) { g.fillStyle = 'rgba(255,240,190,' + (0.35 * open) + ')'; g.fillRect(x, y, d.w, d.h); }
  var pw = d.w * (1 - open * 0.82);
  g.fillStyle = grad(g, x, 0, x + pw, 0, [[0, '#F0B56A'], [1, '#D8913F']]); g.fillRect(x, y, pw, d.h);
  if (pw > 14) { g.strokeStyle = 'rgba(120,70,20,0.45)'; g.lineWidth = 2; rr(g, x + pw * 0.16, y + 12, pw * 0.68, d.h - 28, 3); g.stroke(); g.fillStyle = '#7A4A1C'; g.beginPath(); g.arc(x + pw - 9, y + d.h * 0.55, 3.2, 0, 6.283); g.fill(); }
  // EXIT sign
  g.fillStyle = '#FFFFFF'; rr(g, x + 4, y - 26, d.w - 8, 17, 3); g.fill(); g.strokeStyle = '#9AA0AE'; g.lineWidth = 1.5; rr(g, x + 4, y - 26, d.w - 8, 17, 3); g.stroke();
  g.fillStyle = '#3B3F4C'; g.font = '800 12px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', x + d.w / 2, y - 17);
}
// Characters (vector, glossy): the hero tied in blue rope, the guard in sunglasses, the friend, the kettlebell, the cage.
function face(g, x, y, r, skin, mood) {
  var q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r); q.addColorStop(0, '#FFF1E2'); q.addColorStop(0.6, skin); q.addColorStop(1, K.shade(skin, -0.2)); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  var ey = y + r * 0.08, ex = r * 0.38, er = r * 0.2;
  if (mood === 'ko') { g.strokeStyle = '#3B2A20'; g.lineWidth = 2; [-1, 1].forEach(function (s) { g.beginPath(); g.moveTo(x + s * ex - er, ey - er); g.lineTo(x + s * ex + er, ey + er); g.moveTo(x + s * ex + er, ey - er); g.lineTo(x + s * ex - er, ey + er); g.stroke(); }); }
  else [-1, 1].forEach(function (s) { g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(x + s * ex, ey, er, er * 1.15, 0, 0, 6.283); g.fill(); g.fillStyle = '#2E7BFF'; g.beginPath(); g.arc(x + s * ex + (mood === 'happy' ? 0 : s * 0.5), ey + 1, er * 0.62, 0, 6.283); g.fill(); g.fillStyle = '#0B1A3A'; g.beginPath(); g.arc(x + s * ex, ey + 1, er * 0.3, 0, 6.283); g.fill(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(x + s * ex - er * 0.25, ey - er * 0.25, er * 0.2, 0, 6.283); g.fill(); });
  g.strokeStyle = '#7A3E2A'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
  if (mood === 'happy') g.arc(x, y + r * 0.42, r * 0.28, 0.2, 2.94); else if (mood === 'scared') { g.ellipse(x, y + r * 0.55, r * 0.12, r * 0.16, 0, 0, 6.283); } else g.moveTo(x - r * 0.2, y + r * 0.55), g.lineTo(x + r * 0.2, y + r * 0.55);
  g.stroke();
  if (mood !== 'ko') { g.fillStyle = 'rgba(255,120,120,0.35)'; g.beginPath(); g.arc(x - r * 0.62, y + r * 0.42, r * 0.16, 0, 6.283); g.arc(x + r * 0.62, y + r * 0.42, r * 0.16, 0, 6.283); g.fill(); }
}
function hero(g, b, mood, tied, t, walk) {
  g.save(); g.translate(b.x, b.y); g.rotate(b.ang || 0); var sq = b.sq || 1; g.scale(1 / Math.sqrt(sq), sq);
  var kick = tied ? Math.sin(t * 9) * 0.18 : walk ? Math.sin(t * 14) * 0.45 : 0;
  [-1, 1].forEach(function (s) { g.save(); g.translate(s * 6, 14); g.rotate(s * kick); g.fillStyle = grad(g, 0, 0, 0, 22, [[0, '#3C83F0'], [1, '#2457B8']]); rr(g, -5, 0, 10, 22, 4); g.fill(); g.fillStyle = '#FFFFFF'; rr(g, -6, 19, 12, 5, 2.5); g.fill(); g.restore(); });
  g.fillStyle = grad(g, -14, -14, 14, 16, [[0, '#FFC94A'], [1, '#F29A12']]); rr(g, -14, -14, 28, 32, 11); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; rr(g, -10, -11, 8, 18, 4); g.fill();
  if (tied) for (var i = 0; i < 3; i++) { g.fillStyle = grad(g, 0, -6 + i * 8, 0, 1 + i * 8, [[0, '#55C6FF'], [1, '#1580D0']]); rr(g, -17, -7 + i * 8, 34, 7, 3.5); g.fill(); g.fillStyle = 'rgba(255,255,255,0.55)'; rr(g, -13, -6 + i * 8, 22, 1.6, 0.8); g.fill(); }
  else [-1, 1].forEach(function (s) { g.fillStyle = '#F7B23B'; rr(g, s > 0 ? 12 : -18, -10, 6, 20, 3); g.fill(); });
  face(g, 0, -30, 17, '#FFD3AE', mood);
  g.fillStyle = grad(g, 0, -50, 0, -34, [[0, '#7A4A22'], [1, '#4E2C12']]); g.beginPath(); g.ellipse(0, -39, 17.5, 11, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(-7, -40, 9, 6, -0.5, 0, 6.283); g.fill();
  g.restore();
}
function guard(g, v, ko, t) {
  g.save(); if (ko) { g.translate(v.x, FLOOR - 13); g.rotate(-1.5); } else g.translate(v.x, FLOOR - 36);
  g.fillStyle = '#20232D'; [-1, 1].forEach(function (s) { rr(g, s * 7 - 5, 12, 10, 22, 3); g.fill(); });
  g.fillStyle = grad(g, -16, -16, 16, 18, [[0, '#3A3F4F'], [1, '#14161D']]); rr(g, -16, -16, 32, 32, 10); g.fill();
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(-6, -16); g.lineTo(0, -2); g.lineTo(6, -16); g.fill(); g.fillStyle = '#C92A2A'; g.beginPath(); g.moveTo(-2, -12); g.lineTo(0, 2); g.lineTo(2, -12); g.fill();
  face(g, 0, -32, 16, '#F1C7A0', ko ? 'ko' : 'flat');
  if (!ko) { g.fillStyle = '#0E0F14'; rr(g, -14, -36, 12, 8, 3); g.fill(); rr(g, 2, -36, 12, 8, 3); g.fill(); g.fillRect(-2, -34, 4, 2); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(-11, -35, 4, 2); g.fillRect(5, -35, 4, 2); }
  g.fillStyle = '#15161C'; g.beginPath(); g.ellipse(0, -44, 16, 8, 0, Math.PI, 0); g.fill();
  g.restore();
  if (ko) for (var i = 0; i < 3; i++) { var a = t * 4 + i * 2.1; g.fillStyle = '#FFD43B'; star(g, v.x - 40 + Math.cos(a) * 14, FLOOR - 30 + Math.sin(a) * 5, 5); }
}
function star(g, x, y, r) { g.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } g.closePath(); g.fill(); }
function friend(g, x, y, mood, wave, t) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#6E3FB5'; [-1, 1].forEach(function (s) { rr(g, s * 6 - 4, 12, 8, 20, 3); g.fill(); });
  g.fillStyle = grad(g, -13, -13, 13, 16, [[0, '#FF7FC8'], [1, '#E0408F']]); rr(g, -13, -13, 26, 28, 10); g.fill();
  g.fillStyle = '#FFE066'; g.beginPath(); g.arc(-4, -4, 3, 0, 6.283); g.arc(5, 4, 2.5, 0, 6.283); g.fill();
  if (wave) { g.save(); g.translate(12, -10); g.rotate(-0.9 + Math.sin(t * 10) * 0.4); g.fillStyle = '#FFD3AE'; rr(g, -3, -16, 6, 16, 3); g.fill(); g.restore(); }
  face(g, 0, -27, 15, '#FFD3AE', mood);
  g.fillStyle = '#C8792E'; g.beginPath(); g.ellipse(0, -36, 15.5, 9, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(-15, -28, 6, 0, 6.283); g.arc(15, -28, 6, 0, 6.283); g.fill();
  g.restore();
}
function weight(g, b) {
  g.save(); g.translate(b.x, b.y);
  g.strokeStyle = '#1D1F26'; g.lineWidth = 7; g.beginPath(); g.arc(0, -16, 12, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
  var q = g.createRadialGradient(-8, -6, 3, 0, 4, 26); q.addColorStop(0, '#5A5F70'); q.addColorStop(0.5, '#262932'); q.addColorStop(1, '#0D0E12'); g.fillStyle = q;
  g.beginPath(); g.moveTo(-15, -12); g.lineTo(15, -12); g.quadraticCurveTo(26, 4, 22, 18); g.lineTo(-22, 18); g.quadraticCurveTo(-26, 4, -15, -12); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.ellipse(-8, -4, 5, 9, 0.4, 0, 6.283); g.fill();
  g.fillStyle = '#F2C14E'; g.font = '900 11px ' + K.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('10T', 2, 6);
  g.restore();
}
function cage(g, b, t, im) {
  var x = b.x - 32, y = b.y - 34, w = 64, h = 70;
  if (im) g.drawImage(im, b.x - 36, b.y - 32, 72, 72); else friend(g, b.x, b.y + 10, 'scared', true, t);
  g.fillStyle = grad(g, 0, y, 0, y + 10, [[0, '#9A6234'], [1, '#6B3F1C']]); rr(g, x - 3, y, w + 6, 9, 3); g.fill(); rr(g, x - 3, y + h - 8, w + 6, 9, 3); g.fill();
  for (var i = 0; i <= 5; i++) { var bx = x + i * w / 5; g.fillStyle = grad(g, bx - 3, 0, bx + 3, 0, [[0, '#7B4A22'], [0.5, '#B07A44'], [1, '#6B3F1C']]); g.fillRect(bx - 2.5, y + 6, 5, h - 10); }
  g.fillStyle = '#E9C46A'; rr(g, b.x + 14, y + 30, 10, 13, 2); g.fill(); g.fillStyle = '#5A3A10'; g.beginPath(); g.arc(b.x + 19, y + 35, 2, 0, 6.283); g.fill();
}
function balloon(g, b) {
  var q = g.createRadialGradient(b.x - 6, b.y - 8, 2, b.x, b.y, b.r * 1.3); q.addColorStop(0, '#FFB3BC'); q.addColorStop(0.45, '#F5364F'); q.addColorStop(1, '#A3122A'); g.fillStyle = q;
  g.beginPath(); g.ellipse(b.x, b.y, b.r, b.r * 1.18, 0, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(b.x - 4, b.y + b.r * 1.15); g.lineTo(b.x + 4, b.y + b.r * 1.15); g.lineTo(b.x, b.y + b.r * 1.15 - 6); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(b.x - 6, b.y - 8, 4, 7, -0.4, 0, 6.283); g.fill();
}
function bubble(g, x, y, text) {
  g.font = '800 14px ' + K.BODY; var w = g.measureText(text).width + 22, bx = Math.max(LW + 4, Math.min(RW - 4 - w, x - w / 2)), by = y - 34;
  g.fillStyle = 'rgba(0,0,0,0.12)'; rr(g, bx + 2, by + 3, w, 28, 14); g.fill(); g.fillStyle = '#FFFFFF'; rr(g, bx, by, w, 28, 14); g.fill();
  g.beginPath(); g.moveTo(x - 6, by + 27); g.lineTo(x + 2, by + 38); g.lineTo(x + 8, by + 27); g.fill();
  g.strokeStyle = '#C9CDD8'; g.lineWidth = 1.5; rr(g, bx, by, w, 28, 14); g.stroke();
  g.fillStyle = '#1B1D29'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, bx + w / 2, by + 14.5);
}
function segHit(ax, ay, bx, by, cx, cy, dx, dy) { function o(px, py, qx, qy, rx, ry) { return (qx - px) * (ry - py) - (qy - py) * (rx - px); } var d1 = o(ax, ay, bx, by, cx, cy), d2 = o(ax, ay, bx, by, dx, dy), d3 = o(cx, cy, dx, dy, ax, ay), d4 = o(cx, cy, dx, dy, bx, by); return d1 * d2 < 0 && d3 * d4 < 0; }

// ─────────────────────────── the game ───────────────────────────
// 3D sprites (assets/3d/games/rope-rescue/objects.js), rendered once per room; a few frames for the animated ones.
function frames(id, n, size, shadow) {
  var out = []; if (!(window.BURP && BURP.obj && BURP.obj.snapshot && window.WebGLRenderingContext)) return out;
  var chain = Promise.resolve(); for (var i = 0; i < n; i++) (function (i) { chain = chain.then(function () { return BURP.obj.snapshot(id, size, { t: i * 0.11, p: 0.5, shadow: !!shadow }).then(function (c) { if (c) out[i] = c; }); }); })(i);
  chain.catch(function () {}); return out;
}
function frameAt(arr, n, t) { if (arr.length < n) return null; for (var i = 0; i < n; i++) if (!arr[i]) return null; return arr[Math.floor(t * 8) % n]; }

// ── published for the game folders of this group (burp/games/<id>/play.js and index.js alias these names)
var __B = window.BURP; __B.shared = __B.shared || {};
__B.shared['rescue'] = {
  B: B, K: K, el: el, L: L, D: D, W: W, H: H, FLOOR: FLOOR, CEIL: CEIL, LW: LW, RW: RW, GR: GR, DT: DT, IT: IT,
  UNLOCK: UNLOCK, gen: gen, world: world, cutRope: cutRope, touch: touch, rectTouch: rectTouch, step: step, die: die,
  rules: rules, circRect: circRect, calm: calm, settle: settle, play: play, perms: perms, verify: verify,
  SEEDS: SEEDS, rr: rr, grad: grad, roomCanvas: roomCanvas, anchorBox: anchorBox, ropePath: ropePath,
  drawRope: drawRope, spikes: spikes, saw: saw, fire: fire, spring: spring, shelf: shelf, door: door, face: face,
  hero: hero, guard: guard, star: star, friend: friend, weight: weight, cage: cage, balloon: balloon, bubble: bubble,
  segHit: segHit, frames: frames, frameAt: frameAt
};
})();
