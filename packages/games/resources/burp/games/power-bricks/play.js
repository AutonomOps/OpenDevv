/* ====================================================================================================
 * burp/games/power-bricks/play.js — Brick Breaker 3D (id power-bricks): the game itself.
 *
 * mount(root, A) runs the rules in the 2D virtual board (360 × 480), draws them in 3D through BURP.board3d and
 * scene3d.js when WebGL is there (the 2D canvas then only carries the overlay text), and keeps the full 2D renderer
 * as the fallback. A is the host API from burp/engine/kit.js; helpers come from burp/games/_shared/classics.js.
 * Rules: the Power Bricks breaker (ten capsules, glass, alloy, gold and explosive bricks, 100 symmetric walls) with
 * the v9 upgrades: sub-stepped closest-point collisions, a speed ramp per paddle life, paddle "english", anti-stall,
 * named streak tiers, slow-motion close, pause, per-game sound, personal best, first-time tips.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/053-power-bricks.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['classics'];
if (!__G) { console.error('burp/games/power-bricks/play.js needs burp/games/_shared/classics.js'); return; }
var B = __G.B, K = __G.K, setup = __G.setup, txt = __G.txt, PB_ROW = __G.PB_ROW, PB_CAP = __G.PB_CAP, pbLayout = __G.pbLayout;
var __P = (__B.gameParts = __B.gameParts || {})['power-bricks'] = __B.gameParts['power-bricks'] || {};
var SF = K.SFX, V = K.voice, H = K.hiss, pent = K.pent, vary = K.vary;

// ── sound recipes (WebAudio through the kit's bus; always played with A.sfx, so the sound switch applies) ──────────
// glass brick: a crystalline ping on the pentatonic ladder (k = streak step; brighter and a little louder as it
// climbs), a highpassed crack and a few shard tinkles scattered over 150 ms
SF['bb.glass'] = function (o) {
  o = o || {}; var k = Math.min(16, o.k || 0), f = vary(pent(k, 659.25), 0.012), v = Math.min(1.45, 0.85 + k * 0.04), p = o.pan || 0, i;
  V(f, 0.5, { vol: 0.044 * v, rev: 0.55, pan: p }); V(f * 2.41, 0.22, { vol: 0.016 * v, rev: 0.5, pan: p }); V(f * 3.98, 0.1, { vol: 0.007 * v, pan: p });
  H(0.024, { type: 'highpass', f: 4800, vol: 0.17 * v, pan: p });
  for (i = 0; i < 3 + Math.min(5, k >> 1); i++) V(vary(3400 + Math.random() * 3600, 0.04), 0.045, { vol: 0.007 * v, rev: 0.7, at: 0.012 + Math.random() * 0.14, pan: p + (Math.random() - 0.5) * 0.5 });
};
// alloy plate: a struck metal bar (partials 1, 2.76, 5.4) with a longer ring
SF['bb.alloy'] = function (o) { o = o || {}; var f = vary(o.f || 1320, 0.03), p = o.pan || 0; V(f, 0.55, { vol: 0.038, rev: 0.5, pan: p }); V(f * 2.76, 0.3, { vol: 0.018, rev: 0.4, pan: p }); V(f * 5.4, 0.12, { vol: 0.007, pan: p }); H(0.012, { type: 'bandpass', f: 6200, q: 2, vol: 0.15, pan: p }); };
// gold: a heavy, dull tonk (it never breaks)
SF['bb.gold'] = function (o) { o = o || {}; var p = o.pan || 0; V(vary(520, 0.02), 0.28, { type: 'triangle', vol: 0.05, rev: 0.35, pan: p }); V(1310, 0.16, { vol: 0.014, pan: p }); H(0.02, { type: 'lowpass', f: 1800, vol: 0.18, pan: p }); };
// paddle: a soft rubber thock, pitched by where it hit
SF['bb.pad'] = function (o) { o = o || {}; var p = o.pan || 0, f = pent(o.k || 2, 196); V(f, 0.12, { type: 'triangle', vol: 0.085, slide: f * 0.8, rev: 0.15, pan: p }); H(0.018, { type: 'bandpass', f: 1400, q: 1.4, vol: 0.2, pan: p }); };
// rails: a tiny glass tick
SF['bb.wall'] = function (o) { o = o || {}; H(0.006, { type: 'bandpass', f: 5200, q: 2.2, vol: 0.13, pan: o.pan }); V(vary(2900, 0.05), 0.04, { vol: 0.015, pan: o.pan }); };
// explosive brick: a soft low thump, a noise burst and a rain of glass
SF['bb.boom'] = function (o) { o = o || {}; var p = o.pan || 0; V(110, 0.4, { vol: 0.13, slide: 48, pan: p }); H(0.35, { type: 'lowpass', f: 2400, f2: 300, vol: 0.3, attack: 0.004, rev: 0.4, pan: p }); for (var i = 0; i < 7; i++) V(2800 + Math.random() * 3000, 0.06, { vol: 0.006, rev: 0.7, at: 0.05 + Math.random() * 0.3, pan: p + (Math.random() - 0.5) * 0.8 }); };
// laser: a quick downward zap
SF['bb.laser'] = function (o) { o = o || {}; V(1800, 0.08, { type: 'square', vol: 0.011, slide: 700, pan: o.pan }); H(0.03, { type: 'highpass', f: 3000, vol: 0.05, pan: o.pan }); };
// capsule caught: good = two rising chimes and glitter; bad = a low wobble
SF['bb.cap'] = function (o) { o = o || {}; if (o.good) { SF.chime({ f: pent(6, 523.25), vol: 0.038 }); SF.chime({ f: pent(8, 523.25), at: 0.07, vol: 0.034 }); SF.sparkle({ n: 5, at: 0.05 }); } else V(220, 0.3, { type: 'triangle', vol: 0.055, slide: 150, vib: 9 }); };
// streak tier: a rising three-note chord, two steps higher per tier
SF['bb.tier'] = function (o) { o = o || {}; var t = o.t || 0; [0, 2, 4].forEach(function (s, i) { SF.chime({ f: pent(4 + t * 2 + s, 523.25), at: i * 0.05, vol: 0.028 }); }); SF.sparkle({ n: 6 + t * 2, at: 0.08 }); };
// lost ball: a falling sigh into the pit
SF['bb.lose'] = function () { V(392, 0.5, { vol: 0.045, slide: 150, rev: 0.4 }); H(0.4, { type: 'bandpass', f: 1800, f2: 300, q: 0.9, vol: 0.07, attack: 0.1 }); };
// the arena bed: one soft note of a slow pentatonic pad (scheduled about every 1.4 s while the ball is live)
SF['bb.amb'] = function (o) { o = o || {}; var f = pent(o.k || 0, 130.81); V(f, 3.2, { vol: 0.011, attack: 1.1, rev: 0.8, pan: (Math.random() - 0.5) * 0.6 }); V(f * 2.003, 2.4, { vol: 0.004, attack: 1.2, rev: 0.8 }); };

var TIERS = [[5, 'Nice!'], [10, 'Smashing!'], [15, 'Shatter storm!'], [25, 'Glassquake!'], [40, 'Legendary!']];
// the ten balls the player can pick while a new ball waits on the paddle (looks only: speed and size are the same for all,
// so levels, stars and challenges stay fair). c = 2D colour, css = the picker swatch, trail / light = 3D trail and glow,
// m = the 3D material (scene3d.js). Fireball and thru-brick still recolour whichever ball is in play.
var BALLS = [
  { id: 'chrome', name: 'Chrome', line: 'Mirror steel', c: '#F4F1EA', trail: '#7FB8FF', light: '#BFD8FF', css: 'radial-gradient(circle at 33% 27%, #FFFFFF 0 8%, #E6EBF5 24%, #8E97AD 62%, #3B4256 100%)', m: { color: '#F6F8FD', metal: 0.3, rough: 0.1, em: '#DCE8FF', ei: 0.18 } },
  { id: 'pearl', name: 'Pearl', line: 'Shimmers like soap film', c: '#FFF1F7', trail: '#FFD6EC', light: '#FFE6F2', m: { color: '#FFF6FA', rough: 0.16, iri: 1, em: '#FFE6F2', ei: 0.12 } },
  { id: 'gold', name: 'Gold', line: 'Polished bullion', c: '#F2B544', trail: '#FFD43B', light: '#FFD98A', m: { color: '#FFC94A', metal: 1, rough: 0.18, em: '#7A4A00', ei: 0.3 } },
  { id: 'ruby', name: 'Ruby', line: 'Red glass', c: '#F0323C', trail: '#FF5D6C', light: '#FF8A8F', m: { color: '#F0323C', rough: 0.05, em: '#F0323C', ei: 0.35 } },
  { id: 'emerald', name: 'Emerald', line: 'Green glass', c: '#22B861', trail: '#3FE0A0', light: '#7CFFB2', m: { color: '#22B861', rough: 0.05, em: '#22B861', ei: 0.35 } },
  { id: 'sapphire', name: 'Sapphire', line: 'Blue glass', c: '#2E6BFF', trail: '#5D97FF', light: '#8FB4FF', m: { color: '#2E6BFF', rough: 0.05, em: '#2E6BFF', ei: 0.4 } },
  { id: 'plasma', name: 'Plasma', line: 'A glowing neon core', c: '#FF4FB0', trail: '#FF8AD8', light: '#FF8AD8', glow: 1, m: { color: '#FF7AC8', rough: 0.2, em: '#FF4FB0', ei: 1.4 } },
  { id: 'ice', name: 'Ice', line: 'Frosted and cold', c: '#CFF4FF', trail: '#BFEFFF', light: '#DDF6FF', m: { color: '#DFF6FF', rough: 0.14, iri: 0.35, em: '#A6E3FF', ei: 0.3 } },
  { id: 'lava', name: 'Lava', line: 'Rock with a molten heart', c: '#C2410C', trail: '#FF8A1E', light: '#FFB070', glow: 1, css: 'radial-gradient(circle at 33% 27%, rgba(255,220,140,0.9) 0 6%, rgba(255,150,50,0.35) 14%, rgba(0,0,0,0) 30%), radial-gradient(circle at 52% 55%, #FF6A1E 0 16%, #5A2412 52%, #1A0A06 100%)', m: { color: '#FFFFFF', rough: 0.62, coat: 0.2, em: '#FF6A1E', ei: 1.1, tex: 'lava' } },
  { id: 'moon', name: 'Moon', line: 'Cratered rock', c: '#C9CED9', trail: '#E6E9F2', light: '#E6E9F2', css: 'radial-gradient(circle at 62% 60%, rgba(80,86,104,0.55) 0 10%, rgba(0,0,0,0) 13%), radial-gradient(circle at 36% 66%, rgba(80,86,104,0.5) 0 7%, rgba(0,0,0,0) 10%), radial-gradient(circle at 33% 27%, #FFFFFF 0 7%, #D9DDE6 26%, #9AA1B2 68%, #4A5062 100%)', m: { color: '#FFFFFF', rough: 0.95, coat: 0, em: '#C9CED9', ei: 0.05, tex: 'moon' } },
];
__P.BALLS = BALLS;
SF['bb.pick'] = function (o) { o = o || {}; var f = pent(o.k || 0, 659.25); V(f, 0.34, { vol: 0.04, rev: 0.5 }); V(f * 2.41, 0.12, { vol: 0.012 }); H(0.01, { type: 'highpass', f: 5000, vol: 0.1 }); };

__P.mount = function (root, A) {
  var VW = 360, VH = 480, S = setup(root, A, VW, VH, 'background:radial-gradient(120% 80% at 50% 0%, #1D2C5E 0%, #0B1230 60%, #060A1C 100%);'), g = S.g, r = A.rnd;
  var B3 = B.board3d, UI = B3 ? B3.chrome(A, S.P, { tipTop: '64%', best: function () { var b = A.prevBest(); return b ? 'Best · ' + Number(b).toLocaleString('en-US') + ' points' : 'Level ' + (A.levelN || A.level) + ' · break every brick'; } }) : null;
  if (!UI) UI = { snd: function (n, a) { A.sfx(n, a); }, live: function () {}, tip: function () {}, tick: function () {}, bed: function () {}, destroy: function () {} };
  var snd = UI.snd; A.winSfx = ''; A.loseSfx = '';
  var bw = 31.2, bh = 15, ox = 22.2, oy = 56, lay = pbLayout(A.level, r), bricks = [];
  lay.forEach(function (row, y) { row.forEach(function (cell, x) { if (!cell) return; var hp = cell.t === 's' ? 2 + Math.floor(A.level / 35) : 1; bricks.push({ x: ox + x * (bw + 0.4), y: oy + y * (bh + 3), t: cell.t, c: cell.t === 's' ? '#C9D0E0' : cell.t === 'g' ? '#E2AA3C' : cell.t === 'x' ? '#F0323C' : cell.c, hp: hp, max: hp, flash: 0, wob: 0 }); }); });
  var total = bricks.filter(function (b) { return b.t !== 'g'; }).length, broken = 0;
  var pd = { x: VW / 2, lx: VW / 2, vx: 0, w: 66, tw: 66, y: 446, squash: 0 }, balls = [], caps = [], lasers = [], pops = [], trail = [];
  var lives = A.L.lives, score = 0, combo = 0, comboMax = 0, tier = 0, kick = 0, over = false, won = false, ended = false, spd = A.L.speed;
  var BK = 'burp:bb-ball:v1', kind = 0; try { kind = K.clamp(Math.floor(+localStorage.getItem(BK) || 0), 0, BALLS.length - 1); } catch (e) {}
  var eff = { fire: 0, thru: 0, laser: 0, catch: 0, slow: 0, fast: 0 }, lcd = 0, banner = '', bannerT = 0, caught = 0, padHits = 0, stall = 0, slowT = 0, pit = 0, sweep = -1, statKey = '';
  // live state for the 3D scene (filled each frame; no allocation in the loop)
  var ST = { VW: VW, VH: VH, bw: bw, bh: bh, CAP: PB_CAP, bricks: bricks, balls: balls, caps: caps, lasers: lasers, pd: pd, eff: eff, combo: 0, tier: 0, kick: 0, pit: 0, sweep: -1, danger: false, ballKind: kind };
  var S3 = null, view = null;
  if (B3) {
    S3 = B3.attach(S.P, S.c, { fov: 34, bg: ['#0E1A3C', '#04070F'], env: ['#6F84BE', '#26335F', '#04060C'], boxes: [[-4.5, 5.5, 5, 3.2, 0.9, 40], [5.5, 3, 4, 1.2, 2.6, 18], [0, 1.6, 7, 4, 1, 6], [0, -6, 4, 6, 0.8, 3]], hemi: ['#B8CCFF', '#1A1430', 0.75], key: ['#FFF4E6', 2.9, -0.3, 1.0, 0.8], shards: 260 });
    S3.onReady(function (s3, T) { if (__P.scene3d) view = __P.scene3d(s3, T, A, ST); });
  }

  function newBall(stuck) { if (balls.length >= 12) return; balls.push({ x: pd.x, y: pd.y - 10, vx: 0, vy: 0, stuck: stuck ? (r() - 0.5) * 16 : null, sp: spd, fresh: !!stuck }); }
  newBall(true);
  function launch() {
    var any = false;
    balls.forEach(function (b) { if (b.stuck != null) { var a = (b.stuck / (pd.w / 2)) * 0.9 - 0.1 * (r() - 0.5); b.vx = Math.sin(a) * b.sp; b.vy = -Math.cos(a) * b.sp; b.stuck = null; b.fresh = false; any = true; } });
    if (any) { snd('pluck'); snd('whoosh', { dur: 0.14, vol: 0.7 }); UI.live(true); }
    return any;
  }
  function fireLaser() { if (eff.laser <= 0 || lcd > 0) return; lcd = 0.28; lasers.push({ x: pd.x - pd.w / 2 + 6, y: pd.y - 8 }, { x: pd.x + pd.w / 2 - 6, y: pd.y - 8 }); snd('bb.laser', { pan: (pd.x / VW - 0.5) }); }
  function speedNow() { return spd * (1 + Math.min(0.18, padHits * 0.004)) * (eff.slow > 0 ? 0.72 : 1) * (eff.fast > 0 ? 1.25 : 1); }
  function pan(x) { return (x / VW - 0.5) * 1.2; }
  function fx(kind, b, x, y) {
    if (view) { view.fx(kind, b, x, y); return; }
    var q = S.at(b && b.x != null ? b.x + bw / 2 : x, b && b.x != null ? b.y + bh / 2 : y);
    if (kind === 'break') { S.FX.burst(q.x, q.y, { kind: 'chip', n: 8, colors: [b.c, K.shade(b.c, -0.3), '#FFFFFF'], speed: [20, 55], g: 160 }); S.FX.glow(q.x, q.y, { c: b.c, r: 16 * S.c.s, life: 0.25 }); }
    else if (kind === 'alloy' || kind === 'gold') S.FX.burst(q.x, q.y, { kind: 'spark', n: 4, colors: ['#FFFFFF', b.c], speed: [15, 35] });
    else if (kind === 'boom') { S.FX.ring(q.x, q.y, { c: 'rgba(255,170,80,0.9)', r1: 40 * S.c.s }); S.FX.burst(q.x, q.y, { kind: 'ember', n: 16, colors: ['#FF8A1E', '#FFD43B'] }); }
    else if (kind === 'cap') S.FX.burst(q.x, q.y, { kind: b && b.good ? 'conf' : 'dust', n: 14, colors: [b ? b.c : '#FFFFFF', '#FFFFFF'] });
    else if (kind === 'win') { var qb = S.at(VW / 2, 160); S.FX.burst(qb.x, qb.y, { kind: 'conf', n: 70, colors: PB_ROW }); }
  }
  function catchCap(c) {
    var d = PB_CAP[c.k]; score += 50; banner = d.name; bannerT = 1.1; caught++; A.stat('capsules', 1, 'add'); A.stat('score', score);
    snd('bb.cap', { good: !!d.good }); A.haptic(10); fx('cap', { c: d.c, good: d.good }, c.x, c.y);
    if (c.k === 'multi') { var src = balls.filter(function (b) { return b.stuck == null; })[0] || balls[0]; if (src) { if (src.stuck != null) launch(); [-0.5, 0.5].forEach(function (o) { if (balls.length >= 12) return; var a = Math.atan2(src.vx, -src.vy) + o; balls.push({ x: src.x, y: src.y, vx: Math.sin(a) * src.sp, vy: -Math.abs(Math.cos(a) * src.sp), stuck: null, sp: src.sp }); }); } }
    else if (c.k === 'wide') pd.tw = Math.min(110, pd.tw + 24); else if (c.k === 'small') pd.tw = Math.max(40, pd.tw - 20);
    else if (c.k === 'life') lives = Math.min(5, lives + 1);
    else { eff[c.k] = c.k === 'fire' ? 9 : c.k === 'thru' ? 7 : c.k === 'laser' ? 10 : c.k === 'catch' ? 12 : 9; if (c.k === 'slow') eff.fast = 0; if (c.k === 'fast') eff.slow = 0; if (c.k === 'laser') UI.tip('laser', 'Lasers! Tap or hold Space to fire'); }
  }
  function checkTier() {
    var t = 0; TIERS.forEach(function (x, i) { if (combo >= x[0]) t = i + 1; });
    if (t > tier) { tier = t; kick = 1; banner = TIERS[t - 1][1] + ' ' + combo + ' in a row'; bannerT = 1.3; snd('bb.tier', { t: t }); if (t >= 3) S.FX.jolt(S.P, 2); A.haptic(14); }
  }
  function hitBrick(b, bx, by, viaFire) {
    if (b.dead) return;
    if (b.t === 'g' && !viaFire) { b.flash = 1; b.wob = 1; snd('bb.gold', { pan: pan(bx) }); fx('gold', b); UI.tip('gold', 'Gold never breaks · go around it'); return; }
    b.hp -= viaFire ? 99 : 1; b.flash = 1; b.wob = 1;
    if (b.hp > 0) { stall = 0; snd('bb.alloy', { f: 1150 + b.hp * 160, pan: pan(bx) }); fx('alloy', b); UI.tip('alloy', 'Alloy bricks lose one plate per hit'); return; }
    if (b.t === 'g') return;
    b.dead = true; broken++; combo++; stall = 0; comboMax = Math.max(comboMax, combo);
    var pts = (b.t === 's' ? 50 : b.t === 'x' ? 30 : 10) * Math.min(8, 1 + Math.floor(combo / 4)); score += pts; A.stat('score', score);
    if (combo >= 4) pops.push({ x: b.x + bw / 2, y: b.y, s: '+' + pts, t: 0 });
    snd('bb.glass', { k: combo, pan: pan(bx) }); A.haptic(6); fx('break', b);
    checkTier();
    if (b.t === 'x') { snd('bb.boom', { pan: pan(bx) }); S.FX.jolt(S.P, 5); fx('boom', b); A.later(function () { bricks.forEach(function (o) { if (!o.dead && o !== b && Math.abs(o.x - b.x) < bw * 1.6 && Math.abs(o.y - b.y) < bh * 1.9) hitBrick(o, o.x + bw / 2, o.y + bh / 2, true); }); }, 70); }
    if (b.t !== 'x' && r() < A.L.drop) {
      var ks = Object.keys(PB_CAP), bad = r() < A.L.bad, pool = ks.filter(function (k) { return !!PB_CAP[k].good !== bad && (k !== 'life' || r() < 0.3); });
      if (pool.length) { caps.push({ x: b.x + bw / 2, y: b.y + bh / 2, k: pool[Math.floor(r() * pool.length)], t: 0 }); UI.tip('caps', 'Catch the capsules · grey and orange ones are bad'); }
    }
    A.progress(broken / total);
    if (broken >= total && !won) win();
  }
  function win() { won = true; UI.live(false); slowT = 0.55; sweep = 0; snd('fanfare'); A.haptic([12, 40, 18]); fx('win'); A.later(function () { finish(true); }, 950); }
  function finish(ok) {
    if (over) return; over = true; A.stat('score', score);
    var nb = A.best(score); if (nb && nb.isNew && score > 0) A.float(S.P, 'New best!', '#D8F36A', 50, 42);
    if (!ok) snd('softlose');
    A.end(ok, { score: score, lives: lives, detail: (ok ? 'Wall down · ' : 'Out of paddles · ') + score.toLocaleString('en-US') + ' points · ' + caught + ' capsules' });
  }
  function loseBall() {
    lives--; combo = 0; tier = 0; padHits = 0; stall = 0; pit = 1; snd('bb.lose'); A.haptic([20, 30, 20]); S.FX.jolt(S.P, 4); fx('lose', null, pd.x, VH);
    Object.keys(eff).forEach(function (k) { eff[k] = 0; }); pd.tw = 66; caps.length = 0; lasers.length = 0; UI.live(false);
    if (lives <= 0) { ended = true; A.later(function () { finish(false); }, 500); return; }
    banner = lives + (lives === 1 ? ' paddle left' : ' paddles left'); bannerT = 1.2; newBall(true);
  }
  // anti-stall: after 10 s without touching a breakable brick, the next bounce turns the ball a little
  function nudge(b) { if (stall < 10) return; stall = 5; var a = Math.atan2(b.vy, b.vx) + (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.1), sp = Math.hypot(b.vx, b.vy); b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; }
  function wall(b) { snd('bb.wall', { pan: pan(b.x) }); nudge(b); }
  function paddleHit(b, sp) {
    var off = K.clamp((b.x - pd.x) / (pd.w / 2), -1, 1), a = K.clamp(off * 1.05 + K.clamp(pd.vx / 2600, -0.12, 0.12), -1.12, 1.12);
    b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp; b.y = pd.y - 10; pd.squash = 1; combo = 0; tier = 0; padHits++;
    snd('bb.pad', { k: 2 + Math.round((off + 1) * 2), pan: pan(b.x) }); A.haptic(8); fx('pad', null, b.x, pd.y - 7);
    if (eff.catch > 0) b.stuck = b.x - pd.x;
    nudge(b);
  }
  function reflect(b, nx, ny, sp) {
    var dx = b.x - nx, dy = b.y - ny, d = Math.hypot(dx, dy), ux, uy;
    if (d < 0.0001) { ux = 0; uy = b.vy > 0 ? -1 : 1; } else { ux = dx / d; uy = dy / d; }
    var dot = b.vx * ux + b.vy * uy; if (dot < 0) { b.vx -= 2 * dot * ux; b.vy -= 2 * dot * uy; }
    b.x = nx + ux * 6.5; b.y = ny + uy * 6.5;
    if (Math.abs(b.vy) < sp * 0.3) { var s = b.vy < 0 || (b.vy === 0 && uy < 0) ? -1 : 1; b.vy = s * sp * 0.3; b.vx = Math.sign(b.vx || 1) * Math.sqrt(Math.max(0, sp * sp - b.vy * b.vy)); }
  }
  // one sub-step of one ball: move, rails, paddle, then the deepest brick contact (closest point on the box)
  function stepBall(b, h, sp) {
    var m = Math.hypot(b.vx, b.vy) || 1; b.vx *= sp / m; b.vy *= sp / m; b.sp = sp;
    b.x += b.vx * h; b.y += b.vy * h;
    if (b.x < 16) { b.x = 16; b.vx = Math.abs(b.vx); wall(b); } else if (b.x > VW - 16) { b.x = VW - 16; b.vx = -Math.abs(b.vx); wall(b); }
    if (b.y < 32) { b.y = 32; b.vy = Math.abs(b.vy); wall(b); }
    if (b.vy > 0 && b.y > pd.y - 10 && b.y < pd.y + 6 && Math.abs(b.x - pd.x) < pd.w / 2 + 6) { paddleHit(b, sp); return; }
    if (b.y > VH + 12) { b.dead = true; return; }
    var best = null, bd = -1, bnx = 0, bny = 0, i, k;
    for (i = 0; i < bricks.length; i++) {
      k = bricks[i]; if (k.dead) continue;
      var nx = K.clamp(b.x, k.x, k.x + bw), ny = K.clamp(b.y, k.y, k.y + bh), dx = b.x - nx, dy = b.y - ny, d2 = dx * dx + dy * dy;
      if (d2 > 36) continue; var pen = 6 - Math.sqrt(d2); if (pen > bd) { best = k; bd = pen; bnx = nx; bny = ny; }
    }
    if (!best) return;
    if (eff.fire > 0) {
      hitBrick(best, bnx, bny, true); bricks.forEach(function (o) { if (!o.dead && o !== best && o.t !== 'g' && Math.abs(o.x - best.x) < bw * 1.2 && Math.abs(o.y - best.y) < bh * 1.4) hitBrick(o, o.x + bw / 2, o.y + bh / 2, true); });
      if (best.t === 'g') reflect(b, bnx, bny, sp); snd('thud'); return;
    }
    if (eff.thru > 0 && best.t !== 'g') { for (i = 0; i < bricks.length; i++) { k = bricks[i]; if (k.dead || k.t === 'g') continue; var cx = K.clamp(b.x, k.x, k.x + bw), cy = K.clamp(b.y, k.y, k.y + bh); if ((b.x - cx) * (b.x - cx) + (b.y - cy) * (b.y - cy) <= 36) hitBrick(k, cx, cy, true); } return; }
    hitBrick(best, bnx, bny, false); reflect(b, bnx, bny, sp);
  }

  // ── input: a mouse or pen moves the paddle under the cursor (hover or drag, like the classic Brick Breaker); a finger
  // drags it relative to where it went down (1.3× gain, so the finger never hides the ball); tap to launch or fire; keys
  var dragX = null, dragP = 0, downT = 0, moved = 0, tx = null, fingers = false, lastMouse = 0, lastKey = 0;
  // the mouse steers wherever it is on the page (not only over the board), like the classic breakers that own the mouse
  function aimAt(e) { if (e.pointerType === 'touch') return; tx = K.clamp(S.c.pt(e).x, 0, VW); lastMouse = performance.now(); }
  A.on(window, 'pointermove', aimAt, { passive: true });
  A.drag(S.c.cv, {
    down: function (p, e) { fingers = !!(e && e.pointerType === 'touch'); if (fingers) tx = null; else { tx = p.x; lastMouse = performance.now(); } dragX = p.x; dragP = pd.x; downT = performance.now(); moved = 0; },
    move: function (p) { if (dragX == null) return; moved = Math.max(moved, Math.abs(p.x - dragX)); if (!fingers) { tx = p.x; lastMouse = performance.now(); } else pd.x = K.clamp(dragP + (p.x - dragX) * 1.3, 8 + pd.w / 2, VW - 8 - pd.w / 2); },
    up: function () { if (performance.now() - downT < 260 && moved < 10) { if (!launch()) fireLaser(); } else launch(); dragX = null; }
  }, S.c.pt);
  A.key(function (e) { if (picker && picker.style.display !== 'none') { var dg = /^Digit(\d)$/.exec(e.code); if (dg) { choose((+dg[1] + 9) % 10); return true; } if (e.code === 'Enter' || e.code === 'KeyB') { closePicker(); return true; } } if (e.code === 'KeyB' && canPick) { choose((kind + 1) % BALLS.length); return true; } if (e.code === 'Space' || e.code === 'ArrowUp') { closePicker(); if (!launch()) fireLaser(); return true; } if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') { lastKey = performance.now(); return true; } return false; });
  UI.tip('move', 'Drag to move the paddle · tap to launch');

  // ── the ball picker: ten balls to choose from while a new ball waits on the paddle (saved per device) ──────────
  var UIF = "'Outfit', system-ui, sans-serif", pillT = -1, canPick = false, picker = null, swatches = [], caption = null;
  function css(d) { return d.css || K.marble(d.c); }
  function ring(d, on) { return (on ? '0 0 0 3px #D8F36A, ' : 'inset 0 0 0 1px rgba(255,255,255,0.18), ') + (d.glow ? '0 0 16px ' + d.trail + ', ' : '') + '0 6px 12px -4px rgba(0,0,0,0.6)'; }
  var pill = K.el('button', 'position:absolute; z-index:48; top:6px; left:10px; height:40px; padding:0 14px 0 5px; border:0; border-radius:999px; display:none; align-items:center; gap:8px; cursor:pointer; background:rgba(16,20,44,0.86); box-shadow:inset 0 0 0 1.5px rgba(255,255,255,0.24), 0 10px 22px -10px rgba(0,0,0,0.7); -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px); color:#FFFFFF; font:800 13px/1 ' + UIF + '; touch-action:manipulation; -webkit-tap-highlight-color:transparent;', root);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  // half outside the board's top edge when the page has room above it; inside the corner in full screen or when pinned
  function placePill() { var r = root.getBoundingClientRect(), out = r.top > 26 && !document.fullscreenElement; pill.style.top = out ? '-20px' : '6px'; pill.style.left = out ? '14px' : '10px'; }
  var pillDot = K.el('i', 'display:block; width:30px; height:30px; border-radius:50%; flex:none;', pill), pillName = K.el('span', 'white-space:nowrap;', pill);
  pill.setAttribute('aria-label', 'Choose your ball');
  pill.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  pill.addEventListener('click', function (e) { e.stopPropagation(); openPicker(); });
  function paintPill() { var d = BALLS[kind]; pillDot.style.background = css(d); pillDot.style.boxShadow = ring(d, false); pillName.textContent = 'Ball style'; pill.title = 'Ball style · ' + d.name; }
  function choose(k) {
    kind = K.clamp(k, 0, BALLS.length - 1); ST.ballKind = kind; try { localStorage.setItem(BK, String(kind)); } catch (e) {}
    snd('bb.pick', { k: kind }); A.haptic(8); paintPill();
    swatches.forEach(function (s, i) { s.style.boxShadow = ring(BALLS[i], i === kind); s.style.transform = i === kind ? 'scale(1.08)' : ''; });
    if (caption) caption.innerHTML = '<b style="font-weight:800; color:#FFFFFF">' + BALLS[kind].name + '</b> · ' + BALLS[kind].line;
  }
  function openPicker() {
    if (!canPick) return;
    if (!picker) {
      picker = K.el('div', 'position:absolute; inset:0; z-index:46; display:none; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; background:rgba(8,12,28,0.42); -webkit-backdrop-filter:blur(5px); backdrop-filter:blur(5px);', S.P);
      picker.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      picker.addEventListener('click', function (e) { if (e.target === picker) closePicker(); });
      var card = K.el('div', 'display:flex; flex-direction:column; align-items:center; gap:14px; width:min(340px, 100%); padding:20px 16px 16px; box-sizing:border-box; border-radius:26px; background:rgba(25,27,54,0.88); box-shadow:0 30px 60px -30px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(255,255,255,0.14); color:#FFFFFF; text-align:center;', picker);
      K.el('span', "font:italic 900 max(24px, 6.4cqw)/1 'Archivo', 'Outfit', system-ui, sans-serif", card, 'Pick your ball');
      var grid = K.el('div', 'display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:10px; width:100%; justify-items:center;', card);
      BALLS.forEach(function (d, i) {
        var s = K.el('button', 'width:48px; height:48px; padding:0; border:0; border-radius:50%; cursor:pointer; background:' + css(d) + '; transition:transform .12s ease, box-shadow .12s ease; touch-action:manipulation; -webkit-tap-highlight-color:transparent;', grid);
        s.setAttribute('aria-label', d.name); s.addEventListener('click', function (e) { e.stopPropagation(); choose(i); }); swatches.push(s);
      });
      caption = K.el('span', 'min-height:18px; font:600 14px/1.3 ' + UIF + '; color:#B9BDDD;', card);
      var done = K.el('button', 'min-width:170px; height:46px; border:0; border-radius:999px; background:#D8F36A; color:#191B36; font:800 15px/1 ' + UIF + '; cursor:pointer;', card, 'Done');
      done.addEventListener('click', function (e) { e.stopPropagation(); closePicker(); });
      K.el('span', 'font:600 12px/1.2 ' + UIF + '; color:#8F93B8;', card, 'Keys 1–0 pick · B cycles · Space launches');
    }
    picker.style.display = 'flex'; choose(kind);
  }
  function closePicker() { if (picker && picker.style.display !== 'none') { picker.style.display = 'none'; snd('pluck'); } }
  paintPill();

  // ── the loop ─────────────────────────────────────────────────────────────────────────────────────────────────
  function simulate(dt) {
    var dir = (A.held('ArrowLeft') || A.held('KeyA') ? -1 : 0) + (A.held('ArrowRight') || A.held('KeyD') ? 1 : 0);
    if (dir && lastKey >= lastMouse) pd.x = K.clamp(pd.x + dir * 430 * dt, 8 + pd.w / 2, VW - 8 - pd.w / 2); else if (tx != null && lastMouse >= lastKey) pd.x += (tx - pd.x) * Math.min(1, dt * 18);
    pd.w += (pd.tw - pd.w) * Math.min(1, dt * 10); pd.x = K.clamp(pd.x, 8 + pd.w / 2, VW - 8 - pd.w / 2); pd.squash = Math.max(0, pd.squash - dt * 5);
    pd.vx = pd.vx * 0.6 + ((pd.x - pd.lx) / Math.max(0.001, dt)) * 0.4; pd.lx = pd.x;
    Object.keys(eff).forEach(function (k) { if (eff[k] > 0) eff[k] -= dt; }); lcd -= dt;
    if (eff.laser > 0 && (dragX != null || A.held('Space'))) fireLaser();
    var sp = speedNow(), sub = K.clamp(Math.ceil(sp * dt / 3), 2, 12), h = dt / sub, s, i, flying = false;
    for (s = 0; s < sub; s++) for (i = 0; i < balls.length; i++) { var b = balls[i]; if (b.dead) continue; if (b.stuck != null) { b.x = pd.x + b.stuck; b.y = pd.y - 10; continue; } flying = true; stepBall(b, h, sp); }
    if (flying) stall += dt;
    for (i = balls.length - 1; i >= 0; i--) if (balls[i].dead) balls.splice(i, 1);
    if (!balls.length && !won && !over && !ended) loseBall();
    if (!view) { balls.forEach(function (b) { if (b.stuck == null) trail.push({ x: b.x, y: b.y, t: 0, fire: eff.fire > 0 }); }); }
    for (i = caps.length - 1; i >= 0; i--) { var c = caps[i]; c.t += dt; c.y += 120 * dt; if (c.y > pd.y - 10 && c.y < pd.y + 10 && Math.abs(c.x - pd.x) < pd.w / 2 + 12) { caps.splice(i, 1); catchCap(c); } else if (c.y > VH + 20) caps.splice(i, 1); }
    for (i = lasers.length - 1; i >= 0; i--) { var l = lasers[i]; l.y -= 620 * dt; for (var j = 0; j < bricks.length; j++) { var k = bricks[j]; if (!k.dead && l.x > k.x && l.x < k.x + bw && l.y > k.y && l.y < k.y + bh) { var ly = l.y; l.y = -99; hitBrick(k, l.x, ly, false); break; } } if (l.y <= 20) lasers.splice(i, 1); }
  }
  A.loop(function (dt, now) {
    UI.tick(dt);
    var sdt = dt; if (slowT > 0) { slowT -= dt; sdt = dt * 0.3; }
    if (!ended && !over) simulate(sdt);
    bricks.forEach(function (k) { k.flash = Math.max(0, k.flash - dt * 6); k.wob = Math.max(0, k.wob - dt * 5); });
    pops.forEach(function (p) { p.t += dt; }); pops = pops.filter(function (p) { return p.t < 0.8; });
    trail.forEach(function (p) { p.t += dt; }); trail = trail.filter(function (p) { return p.t < 0.22; });
    bannerT -= dt; kick = Math.max(0, kick - dt * 2.5); pit = Math.max(0, pit - dt * 1.6); if (sweep >= 0) { sweep += dt / 0.9; if (sweep > 1) sweep = -1; }
    UI.bed(dt, 1.4, function () { snd('bb.amb', { k: [0, 2, 4, 5, 7, 9][Math.floor(Math.random() * 6)] }); });
    var pick = !over && !ended && balls.length === 1 && !!balls[0].fresh;
    if (pick !== canPick) { canPick = pick; if (pick) placePill(); pill.style.display = pick ? 'flex' : 'none'; if (!pick && picker) picker.style.display = 'none'; }
    else if (pick && (now * 2 | 0) !== pillT) { pillT = now * 2 | 0; placePill(); }
    ST.balls = balls; ST.caps = caps; ST.lasers = lasers; ST.combo = combo; ST.tier = tier; ST.kick = kick; ST.pit = pit; ST.sweep = sweep; ST.danger = lives <= 1 && !over;
    var three = false;
    if (view && S3.ready) { try { view.sync(dt, now); three = S3.frame(dt); } catch (e) { console.error('power-bricks 3D frame', e); view = null; } }
    S.c.begin(); if (!three) drawBoard(now); drawOverlay(now);
    var key = (total - broken) + '|' + Math.max(0, lives) + '|' + score;
    if (key !== statKey) { statKey = key; A.set({ stats: [{ k: 'Bricks', v: (total - broken) + ' left' }, { k: 'Paddles', v: String(Math.max(0, lives)) }, { k: 'Score', v: score.toLocaleString('en-US') }], note: 'Drag anywhere to move the paddle, tap to launch. Where the ball hits the paddle sets its angle. Catch the capsules; grey and orange ones are bad. Pick one of ten balls before you launch. P pauses.' }); }
  });

  // ── 2D renderer: the whole board (fallback when there is no WebGL) ─────────────────────────────────────────
  function drawBoard(now) {
    g.strokeStyle = 'rgba(126,176,255,0.06)'; g.lineWidth = 1; for (var gx = 0; gx < VW; gx += 24) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, VH); g.stroke(); }
    [[0, 0, 10, VH], [VW - 10, 0, 10, VH]].forEach(function (rl) { var mg = g.createLinearGradient(rl[0], 0, rl[0] + rl[2], 0); mg.addColorStop(0, '#5A6274'); mg.addColorStop(0.45, '#D3D9E8'); mg.addColorStop(1, '#4A5162'); g.fillStyle = mg; g.fillRect(rl[0], 24, rl[2], VH - 24); });
    var tg = g.createLinearGradient(0, 14, 0, 26); tg.addColorStop(0, '#D3D9E8'); tg.addColorStop(1, '#5A6274'); g.fillStyle = tg; g.fillRect(0, 16, VW, 10);
    A.spotPaint(g, 1, { x: 0.5, y: VH * 0.42, w: 9, h: VH * 0.34, dir: 'v', mat: 'emboss', ink: 'rgba(40,46,62,0.8)', k: 0.8, min: 4, upper: true, track: 0.14 });
    bricks.forEach(function (k) {
      if (k.dead) return; var wy = Math.sin(k.wob * 12) * k.wob * 1.5;
      if (k.t === 'g') { var gg = g.createLinearGradient(k.x, k.y, k.x + bw, k.y + bh); gg.addColorStop(0, '#FFF0B0'); gg.addColorStop(0.5, '#E2AA3C'); gg.addColorStop(1, '#8A5D14'); g.fillStyle = gg; K.rrect(g, k.x, k.y + wy, bw, bh, 4); g.fill(); var sx = ((now * 60 + k.x * 3) % 260) - 40; g.save(); K.rrect(g, k.x, k.y + wy, bw, bh, 4); g.clip(); g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.moveTo(k.x + sx, k.y); g.lineTo(k.x + sx + 8, k.y); g.lineTo(k.x + sx + 2, k.y + bh); g.lineTo(k.x + sx - 6, k.y + bh); g.fill(); g.restore(); }
      else K.slabFill(g, k.x, k.y + wy, bw, bh, k.c, 4, { lip: 3, gloss: k.t === 's' ? 0.5 : 0.34 });
      if (k.t === 's' && k.hp < k.max) { g.strokeStyle = 'rgba(40,46,62,0.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(k.x + 6, k.y + 3); g.lineTo(k.x + 12, k.y + 9); g.lineTo(k.x + 18, k.y + 5); g.stroke(); }
      if (k.t === 'x') { g.fillStyle = '#15132E'; g.beginPath(); g.arc(k.x + bw / 2, k.y + bh / 2 + wy, 4, 0, 6.3); g.fill(); g.fillStyle = '#FFD43B'; g.fillRect(k.x + bw / 2 + 2, k.y + 2 + wy, 2, 3); }
      if (k.flash > 0) { g.fillStyle = 'rgba(255,255,255,' + (k.flash * 0.7).toFixed(2) + ')'; K.rrect(g, k.x, k.y + wy, bw, bh, 4); g.fill(); }
    });
    caps.forEach(function (c) { var d = PB_CAP[c.k]; g.save(); g.translate(c.x, c.y); var cg = g.createLinearGradient(0, -7, 0, 7); cg.addColorStop(0, K.shade(d.c, 0.5)); cg.addColorStop(0.5, d.c); cg.addColorStop(1, K.shade(d.c, -0.35)); g.fillStyle = cg; K.rrect(g, -15, -7, 30, 14, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.45)'; K.rrect(g, -12, -5.5, 24, 4, 2); g.fill(); txt(g, d.l, 0, 0.5, 10, '#FFFFFF'); g.restore(); });
    g.save(); g.globalCompositeOperation = 'lighter';
    trail.forEach(function (p) { var a = 1 - p.t / 0.22; g.fillStyle = p.fire ? 'rgba(255,120,40,' + (a * 0.5) + ')' : 'rgba(150,210,255,' + (a * 0.35) + ')'; g.beginPath(); g.arc(p.x, p.y, 5 * a + 1, 0, 6.3); g.fill(); });
    lasers.forEach(function (l) { g.fillStyle = 'rgba(255,90,90,0.95)'; g.fillRect(l.x - 1.5, l.y - 10, 3, 14); });
    g.restore();
    balls.forEach(function (b) { if (eff.fire > 0) { var fg = g.createRadialGradient(b.x, b.y, 2, b.x, b.y, 14); fg.addColorStop(0, 'rgba(255,200,90,0.8)'); fg.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = fg; g.beginPath(); g.arc(b.x, b.y, 14, 0, 6.3); g.fill(); } K.ballFill(g, b.x, b.y, 6, eff.fire > 0 ? '#FF8A1E' : eff.thru > 0 ? '#B48CFF' : BALLS[kind].c); });
    var pw = pd.w, sq = pd.squash, ph = 13 * (1 - sq * 0.18), px = pd.x - pw / 2 * (1 + sq * 0.06), py = pd.y - ph / 2 + sq * 1.5, pww = pw * (1 + sq * 0.06);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(pd.x, pd.y + 10, pw / 2, 4, 0, 0, 6.3); g.fill();
    var bg = g.createLinearGradient(0, py, 0, py + ph); bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(0.45, '#E4E8F2'); bg.addColorStop(1, '#9AA2B6'); g.fillStyle = bg; K.rrect(g, px, py, pww, ph, ph / 2); g.fill();
    [0, 1].forEach(function (e) { var ex = e ? px + pww - 13 : px; var eg = g.createLinearGradient(0, py, 0, py + ph); eg.addColorStop(0, '#FF8A8F'); eg.addColorStop(0.5, eff.laser > 0 ? '#FF2E3A' : '#E8343C'); eg.addColorStop(1, '#8A1C2B'); g.fillStyle = eg; K.rrect(g, ex, py, 13, ph, ph / 2); g.fill(); });
    A.spotPaint(g, 0, { x: px + 14, y: py + 1, w: pww - 28, h: ph - 2, mat: 'print', ink: 'rgba(25,27,54,0.82)', k: 0.66, min: 4.4, upper: true, track: 0.1 });
    if (eff.catch > 0) { g.strokeStyle = 'rgba(216,243,106,0.8)'; g.lineWidth = 2; K.rrect(g, px - 2, py - 2, pww + 4, ph + 4, ph / 2 + 2); g.stroke(); }
    if (pit > 0) { var pg = g.createLinearGradient(0, VH - 30, 0, VH); pg.addColorStop(0, 'rgba(255,60,110,0)'); pg.addColorStop(1, 'rgba(255,60,110,' + (pit * 0.6).toFixed(2) + ')'); g.fillStyle = pg; g.fillRect(0, VH - 30, VW, 30); }
    if (sweep >= 0) { var sx2 = -80 + (VW + 160) * sweep, sg = g.createLinearGradient(sx2 - 60, 0, sx2 + 60, 0); sg.addColorStop(0, 'rgba(255,244,200,0)'); sg.addColorStop(0.5, 'rgba(255,244,200,' + (Math.sin(sweep * Math.PI) * 0.5).toFixed(2) + ')'); sg.addColorStop(1, 'rgba(255,244,200,0)'); g.fillStyle = sg; g.fillRect(0, 30, VW, VH - 60); }
  }
  // the overlay (both renderers): float scores, streak and tier, hints, banners
  function drawOverlay() {
    pops.forEach(function (p) { g.globalAlpha = 1 - p.t / 0.8; txt(g, p.s, p.x, p.y - p.t * 24, 12, '#FFE27A'); }); g.globalAlpha = 1;
    if (combo >= 3 && !over) txt(g, combo + ' in a row', VW / 2, 42, 12, tier >= 3 ? '#FFD43B' : '#D8F36A');
    if (balls.some(function (b) { return b.stuck != null; }) && !over && !ended) txt(g, eff.catch > 0 ? 'Tap to release' : 'Tap to launch', VW / 2, pd.y - 40, 13, 'rgba(255,255,255,0.8)');
    if (bannerT > 0) { g.globalAlpha = Math.min(1, bannerT * 2.5); txt(g, banner, VW / 2, VH * 0.62, 20, '#FFFFFF'); g.globalAlpha = 1; }
  }
  return { destroy: function () { UI.destroy(); if (S3) S3.destroy(); if (pill.parentNode) pill.remove(); } };
};
})();
