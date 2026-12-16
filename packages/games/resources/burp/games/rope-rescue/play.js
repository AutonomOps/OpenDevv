/* ====================================================================================================
 * burp/games/rope-rescue/play.js — Rope Rescue: the game itself.
 *
 * mount(root, A) builds the board inside root, runs the loop and handles input; A is the host API from
 * burp/engine/kit.js (A.L level settings, A.rnd seeded random, A.loop, A.key, A.drag, A.sfx, A.stat, A.pass, A.end…).
 * The spec (layout, levels, goal, stars, spots) is in index.js next to this file; the helpers it uses come from
 * burp/games/_shared/rescue.js under their original names.
 *
 * Build prompt: docs/prompts/enhanced-game-development-prompts/030-rope-rescue.md
 * =================================================================================================== */
(function () {
var __B = window.BURP, __G = __B && __B.shared && __B.shared['rescue'];
if (!__G) { console.error('burp/games/rope-rescue/play.js needs burp/games/_shared/rescue.js'); return; }
// the group's shared helpers, under their original names
var B = __G.B, K = __G.K, el = __G.el, L = __G.L, D = __G.D, W = __G.W, H = __G.H, FLOOR = __G.FLOOR;
var CEIL = __G.CEIL, LW = __G.LW, RW = __G.RW, GR = __G.GR, DT = __G.DT, IT = __G.IT, UNLOCK = __G.UNLOCK, gen = __G.gen;
var world = __G.world, cutRope = __G.cutRope, touch = __G.touch, rectTouch = __G.rectTouch, step = __G.step, die = __G.die, rules = __G.rules, circRect = __G.circRect;
var calm = __G.calm, settle = __G.settle, play = __G.play, perms = __G.perms, verify = __G.verify, SEEDS = __G.SEEDS, rr = __G.rr, grad = __G.grad;
var roomCanvas = __G.roomCanvas, anchorBox = __G.anchorBox, ropePath = __G.ropePath, drawRope = __G.drawRope, spikes = __G.spikes, saw = __G.saw, fire = __G.fire, spring = __G.spring;
var shelf = __G.shelf, door = __G.door, face = __G.face, hero = __G.hero, guard = __G.guard, star = __G.star, friend = __G.friend, weight = __G.weight;
var cage = __G.cage, balloon = __G.balloon, bubble = __G.bubble, segHit = __G.segHit, frames = __G.frames, frameAt = __G.frameAt;
var __P = (__B.gameParts = __B.gameParts || {})['rope-rescue'] = __B.gameParts['rope-rescue'] || {};
__P.mount = function (root, A) {
    var P = L.darkPanel(root, 'background:#F3E6C4;'), FX = A.fx(P), c = A.canvas(P, { vw: W, vh: H }), g = c.g;
    var lv = gen(A.level, A.L.seed), w = settle(lv) || world(lv), room = roomCanvas();
    // hanging things have no ground shadow; the guard stands on the floor and keeps his
    var spr = { hero: frames('rope-rescue/hero', 4, 192), friend: frames('rope-rescue/friend', 4, 160), guard: frames('rope-rescue/guard', 1, 192, true), bell: frames('rope-rescue/kettlebell', 1, 160), saw: frames('rope-rescue/saw', 1, 160) };
    var chains = [], trail = [], t0 = 0, over = false, outro = null, cuts = 0, say = { text: 'Help me!', until: 2.6, who: 'hero' }, shake = 0, sq = 1, acc = 0;
    var ko = { t: 0 }, doorOpen = 0, walkers = [], planks = [];
    // visual rope chains: Verlet points between the ends; endpoints follow the anchor and the body
    function ends(rp) { var bb = w.bodies[rp.b], aa = rp.a >= 0 ? w.bodies[rp.a] : null; return [aa ? { x: aa.x, y: aa.y } : { x: rp.ax, y: rp.ay }, { x: bb.x, y: bb.y }]; }
    w.ropes.forEach(function (rp, i) { var e = ends(rp), n = Math.max(5, Math.round(rp.L / 15)), pts = []; for (var k = 0; k <= n; k++) pts.push({ x: e[0].x + (e[1].x - e[0].x) * k / n, y: e[0].y + (e[1].y - e[0].y) * k / n, px: 0, py: 0 }); pts.forEach(function (p) { p.px = p.x; p.py = p.y; }); chains.push({ i: i, pts: pts, seg: rp.L / n, live: true, from: rp.a }); });
    function stepChains() {
      chains.forEach(function (ch) {
        var pts = ch.pts, rp = w.ropes[ch.i], k;
        for (k = 0; k < pts.length; k++) { var p = pts[k], vx = (p.x - p.px) * 0.985, vy = (p.y - p.py) * 0.985; p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + GR * DT * DT; }
        for (var it = 0; it < 8; it++) {
          if (ch.live) { var e = ends(rp); pts[0].x = e[0].x; pts[0].y = e[0].y; pts[pts.length - 1].x = e[1].x; pts[pts.length - 1].y = e[1].y; }
          else if (ch.from < 0) { pts[0].x = rp.ax; pts[0].y = rp.ay; } else if (w.bodies[ch.from].alive) { pts[0].x = w.bodies[ch.from].x; pts[0].y = w.bodies[ch.from].y; }
          for (k = 0; k < pts.length - 1; k++) { var a = pts[k], b = pts[k + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1, df = (d - ch.seg) / d * 0.5; if (d < ch.seg) continue; var fa = k === 0 ? 0 : 1, fb = ch.live && k + 1 === pts.length - 1 ? 0 : 1, s = fa + fb || 1; a.x += dx * df * 2 * fa / s; a.y += dy * df * 2 * fa / s; b.x -= dx * df * 2 * fb / s; b.y -= dy * df * 2 * fb / s; }
        }
      });
    }
    function cut(i, at, viaKey) {
      if (over || !cutRope(w, i)) return;
      cuts++; var ch = chains[i], k = at == null ? Math.floor(ch.pts.length / 2) : at;
      // keep the anchor-side piece dangling; the hero's side springs back into his coils
      ch.live = false; var p = ch.pts[k]; ch.pts = ch.pts.slice(0, k + 1);
      var q = vp(p.x, p.y); FX.burst(q.x, q.y, { kind: 'chip', n: 10, colors: ['#2EA8F2', '#BDEBFF', '#0E6BB8'], speed: [18, 46], size: [0.4, 0.9], life: [0.35, 0.7] });
      A.sfx('snap', { k: 4 + cuts % 4 }); A.sfx('pluck', { k: 2 + cuts % 5 }); A.haptic(10);
      if (!t0) t0 = performance.now();
      A.stat('cuts', cuts);
    }
    function vp(x, y) { return { x: c.ox + x * c.s, y: c.oy + y * c.s }; }
    // swipe: every pointer move is a blade segment; it cuts the first rope it crosses
    var last = null;
    A.drag(c.cv, {
      down: function (p) { last = p; trail.push({ x: p.x, y: p.y, t: 0 }); },
      move: function (p) { if (!last) return; slash(last, p); trail.push({ x: p.x, y: p.y, t: 0 }); last = p; },
      up: function (p) { if (last && Math.hypot(p.x - last.x, p.y - last.y) < 3 && trail.length <= 2) tapCut(p); last = null; },
    }, c.pt);
    function slash(a, b) { chains.forEach(function (ch) { if (!ch.live) return; for (var k = 0; k < ch.pts.length - 1; k++) { var p = ch.pts[k], q = ch.pts[k + 1]; if (segHit(a.x, a.y, b.x, b.y, p.x, p.y, q.x, q.y)) { cut(ch.i, k + 1); return; } } }); A.sfx('whoosh', { dur: 0.06, vol: 0.18 }); }
    function tapCut(p) { var best = null, bd = 16; chains.forEach(function (ch) { if (!ch.live) return; ch.pts.forEach(function (q, k) { var d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd && k > 0 && k < ch.pts.length - 1) { bd = d; best = [ch.i, k]; } }); }); if (best) cut(best[0], best[1]); }
    A.key(function (e) { var m = /^Digit([1-9])$/.exec(e.code); if (m) { cut(+m[1] - 1, null, true); return true; } if (e.code === 'KeyR') { A.later(function () { A.end(false, { score: 0, detail: 'Restarted' }); }, 0); return true; } return false; });
    function finish(won) {
      if (over) return; over = true;
      var secs = t0 ? (performance.now() - t0) / 1000 : 0;
      if (won) { A.stat('rescues', 1, 'add'); if (secs < 10) A.stat('quick', 1, 'add'); A.progress(1); A.pass({ score: secs }); A.winSfx = ''; A.sfx('fanfare'); }
      A.later(function () { A.end(won, { score: Math.round(secs * 10) / 10, detail: won ? 'Rescued in ' + secs.toFixed(1) + ' s with ' + cuts + ' cut' + (cuts === 1 ? '' : 's') : ({ spikes: 'Ouch! The spikes got him', saw: 'The saw got him', fire: 'Too hot! He landed in the fire', crushed: 'Squashed by the weight', caught: 'The guard caught him. Knock him out first' }[w.dead] || 'Try another order') }); }, won ? 700 : 1100);
    }
    function events() {
      w.ev.forEach(function (e) {
        var q;
        if (e.k === 'land') { sq = 0.72; A.sfx('wood', { k: 2 }); q = vp(w.bodies[0].x, FLOOR); FX.burst(q.x, q.y, { kind: 'dust', n: 8, colors: '#FFFFFF', up: true }); }
        else if (e.k === 'hit' && e.b.k === 'weight' && e.v > 200) { A.sfx('thud'); shake = 6; q = vp(e.b.x, e.b.y + e.b.r); FX.burst(q.x, q.y, { kind: 'dust', n: 12, colors: '#E8DCC0', up: true }); }
        else if (e.k === 'ko') { A.sfx('clack', { k: 1 }); A.sfx('chime', { k: 5 }); q = vp(e.x, e.y - 20); FX.burst(q.x, q.y, { kind: 'spark', n: 12, colors: ['#FFD43B', '#FFFFFF'] }); FX.ring(q.x, q.y, { r1: 40 * c.s }); say = { text: 'Bonk!', until: w.t + 1.4, who: 'guard' }; }
        else if (e.k === 'cage') { A.sfx('wood', { k: 6 }); A.sfx('cork'); q = vp(e.x, e.y); FX.burst(q.x, q.y, { kind: 'chip', n: 16, colors: ['#B07A44', '#7B4A22', '#E9C46A'], speed: [30, 70] }); for (var i = 0; i < 6; i++) planks.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 300, vy: -200 - Math.random() * 200, a: Math.random() * 6, va: (Math.random() - 0.5) * 12, t: 0 }); walkers.push({ k: 'friend', x: e.x, y: FLOOR - 34, done: false }); say = { text: 'Free!', until: w.t + 1.4, who: 'friend', x: e.x }; }
        else if (e.k === 'pop') { A.sfx('pop', 4); q = vp(e.x, e.y); FX.burst(q.x, q.y, { kind: 'chip', n: 12, colors: ['#F5364F', '#FFB3BC'] }); }
        else if (e.k === 'hop') A.sfx('whoosh', { dur: 0.1, vol: 0.3 });
        else if (e.k === 'hit' && e.what === 'spring' && e.b.k === 'hero') { A.sfx('bloop', { k: 6 }); sq = 1.25; }
        else if (e.k === 'dead') { A.sfx('thud'); A.sfx('softlose'); shake = 8; q = vp(w.bodies[0].x, w.bodies[0].y); FX.burst(q.x, q.y, { kind: e.why === 'fire' ? 'ember' : 'spark', n: 14, colors: e.why === 'fire' ? ['#FFB020', '#FF5A1F'] : ['#FFFFFF', '#FF6B6B'] }); say = { text: e.why === 'caught' ? 'Gotcha!' : 'Ouch!', until: w.t + 3, who: e.why === 'caught' ? 'guard' : 'hero' }; finish(false); }
        else if (e.k === 'won') startOutro();
      });
      w.ev.length = 0;
    }
    function startOutro() {
      outro = { t: 0, x: w.bodies[0].x }; say = { text: 'Thanks!', until: w.t + 1.6, who: 'hero' }; A.sfx('chime', { k: 7 });
      walkers.unshift({ k: 'hero', x: w.bodies[0].x, y: FLOOR - 34, done: false });
    }
    // the walk out: hop over floor hazards, open the door, walk through, close it
    function stepOutro(dt) {
      outro.t += dt; var d = lv.door, target = d.x + d.w / 2;
      doorOpen = Math.min(1, doorOpen + dt * 2.2); if (doorOpen > 0.98 && !outro.creak) { outro.creak = true; A.sfx('unlock'); }
      walkers.forEach(function (m, i) {
        if (m.done) return; var dir = target > m.x ? 1 : -1, sp = 120;
        m.x += dir * sp * dt; m.hop = 0;
        lv.fires.concat(lv.spikes.filter(function (s) { return s.dir === 'u'; })).forEach(function (f) { if (m.x > f.x - 14 && m.x < f.x + f.w + 14) m.hop = Math.sin(Math.PI * (m.x - f.x + 14) / (f.w + 28)) * 46; });
        if (Math.floor(outro.t * 6 + i) !== m.step) { m.step = Math.floor(outro.t * 6 + i); A.sfx('tick', { f: 900 + i * 120 }); }
        if (Math.abs(m.x - target) < 4) { m.done = true; A.sfx('chime', { k: 8 + i }); }
      });
      if (walkers.every(function (m) { return m.done; }) && !outro.end) { outro.end = true; var q = vp(target, FLOOR - 50); FX.burst(q.x, q.y, { kind: 'conf', n: 40, colors: ['#FFD43B', '#2EA8F2', '#FF4FB0', '#22B861'] }); finish(true); }
    }
    function draw(t) {
      c.begin(); var gg = g;
      if (shake > 0 && A.motion) gg.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      gg.drawImage(room, 0, 0, W, H);
      // a framed poster on the wall (spot 0), placed on the side away from the door
      var pxp = lv.door.x > W / 2 ? LW + 16 : RW - 16 - 74, pyp = CEIL + 18;
      if (A.spot && A.spot(0)) { gg.fillStyle = 'rgba(120,80,30,0.18)'; gg.fillRect(pxp + 3, pyp + 4, 74, 50); gg.fillStyle = '#8A5A2B'; gg.fillRect(pxp, pyp, 74, 50); var pgr = gg.createLinearGradient(0, pyp, 0, pyp + 50); pgr.addColorStop(0, '#FFE08A'); pgr.addColorStop(1, '#FF8A1E'); gg.fillStyle = pgr; gg.fillRect(pxp + 4, pyp + 4, 66, 42); A.spotPaint(gg, 0, { x: pxp + 6, y: pyp + 12, w: 62, h: 26, ink: '#3A1E06', mat: 'print', upper: true, k: 0.5 }); }
      door(gg, lv.door, doorOpen);
      // a lit strip under the EXIT sign (spot 1)
      if (A.spot && A.spot(1)) { var dy0 = FLOOR - lv.door.h - 9; gg.fillStyle = '#15102A'; gg.fillRect(lv.door.x + 4, dy0, lv.door.w - 8, 8); A.spotPaint(gg, 1, { x: lv.door.x + 5, y: dy0, w: lv.door.w - 10, h: 8, ink: '#7CFFB2', mat: 'neon', upper: true, k: 0.9, min: 3.5 }); }
      lv.fires.forEach(function (f) { fire(gg, f, t); });
      lv.shelves.forEach(function (s) { shelf(gg, s); });
      lv.springs.forEach(function (s) { spring(gg, s, 1); });
      lv.spikes.forEach(function (s) { spikes(gg, s); });
      lv.saws.forEach(function (s) { var im = frameAt(spr.saw, 1, 0); if (im) { gg.save(); gg.translate(s.x, s.y); gg.rotate(t * 9); gg.drawImage(im, -s.r * 1.35, -s.r * 1.35, s.r * 2.7, s.r * 2.7); gg.restore(); } else saw(gg, s, t); });
      planks.forEach(function (p) { gg.save(); gg.translate(p.x, p.y); gg.rotate(p.a); gg.fillStyle = '#9A6234'; rr(gg, -14, -3, 28, 6, 2); gg.fill(); gg.restore(); });
      // ropes, then anchors on top, numbered for the keyboard
      chains.forEach(function (ch) { drawRope(gg, ch.pts, false); });
      var shown = {};
      w.ropes.forEach(function (rp, i) { if (rp.a >= 0) return; var key = Math.round(rp.ax) + ',' + Math.round(rp.ay); anchorBox(gg, rp.ax, rp.ay); if (!shown[key]) { shown[key] = 1; gg.fillStyle = 'rgba(30,34,48,0.75)'; gg.font = '800 10px ' + K.BODY; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText(String(i + 1), rp.ax + 0.5, rp.ay + 1); } });
      if (lv.villain) { var gi = frameAt(spr.guard, 1, 0); if (gi && !w.ko) gg.drawImage(gi, lv.villain.x - 48, FLOOR - 88, 96, 96); else guard(gg, lv.villain, w.ko, t); }
      w.bodies.forEach(function (b) {
        if (!b.alive) return;
        if (b.k === 'weight') { var wi = frameAt(spr.bell, 1, 0); if (wi) gg.drawImage(wi, b.x - 40, b.y - 44, 80, 80); else weight(gg, b); }
        else if (b.k === 'cage') cage(gg, b, t, frameAt(spr.friend, 4, t));
        else if (b.k === 'balloon') balloon(gg, b);
      });
      var h = w.bodies[0];
      if (!outro) {
        var vx = (h.x - h.px) / DT, hi = !w.dead && !w.landed ? frameAt(spr.hero, 4, t) : null; h.ang = Math.max(-0.5, Math.min(0.5, vx / 900)); h.sq = sq;
        if (hi) { gg.save(); gg.translate(h.x, h.y); gg.rotate(h.ang); gg.drawImage(hi, -48, -56, 96, 96); gg.restore(); }
        else hero(gg, h, w.dead ? 'ko' : w.landed ? 'happy' : 'scared', !w.landed, t, false);
      }
      walkers.forEach(function (m) {
        if (m.done) return; var a = Math.min(1, Math.abs(m.x - (lv.door.x + lv.door.w / 2)) / 30), y = m.y - (m.hop || 0);
        gg.save(); gg.globalAlpha = 0.25 + 0.75 * a;
        if (m.k === 'hero') hero(gg, { x: m.x, y: y, ang: 0, sq: 1 }, 'happy', false, t, true); else friend(gg, m.x, y, 'happy', false, t);
        gg.restore();
      });
      // the blade trail
      if (trail.length > 1) { gg.lineCap = 'round'; for (var i = 1; i < trail.length; i++) { var a2 = 1 - trail[i].t / 0.22; if (a2 <= 0) continue; gg.strokeStyle = 'rgba(255,255,255,' + (a2 * 0.9) + ')'; gg.lineWidth = 5 * a2 + 1; gg.beginPath(); gg.moveTo(trail[i - 1].x, trail[i - 1].y); gg.lineTo(trail[i].x, trail[i].y); gg.stroke(); } }
      if (say && w.t < say.until) { var sx = say.who === 'guard' && lv.villain ? lv.villain.x : say.who === 'friend' ? say.x : outro ? walkers[0].x : h.x, sy = say.who === 'guard' && lv.villain ? lv.villain.y - 52 : say.who === 'friend' ? FLOOR - 92 : (outro ? FLOOR - 92 : h.y - 56); bubble(gg, sx, sy, say.text); }
    }
    A.loop(function (dt, t) {
      acc += Math.min(dt, 0.05);
      while (acc >= DT) { acc -= DT; if (!outro) { step(w, lv); events(); } else stepOutro(DT); }
      stepChains();
      trail.forEach(function (p) { p.t += dt; }); while (trail.length && trail[0].t > 0.22) trail.shift();
      planks.forEach(function (p) { p.t += dt; p.vy += 1600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; if (p.y > FLOOR - 3) { p.y = FLOOR - 3; p.vy *= -0.3; p.vx *= 0.7; p.va *= 0.6; } });
      shake = Math.max(0, shake - dt * 30); sq += (1 - sq) * Math.min(1, dt * 12);
      draw(t);
      A.set({ stats: [{ k: 'Ropes cut', v: cuts + ' / ' + w.ropes.length }, { k: 'Room', v: String(A.levelN || A.level) }], note: 'Swipe across a rope to cut it. Get him safely to the floor; the order matters. Keys 1–' + w.ropes.length + ' cut rope by number.' });
    });
    return {};
  };
})();
