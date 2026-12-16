/* =====================================================================================================
 * burp/engine/kit.js — the Burp.games game engine kit.
 *
 * Every game on Burp.games is a module that registers itself with
 *     BURP.games.def(id, { mount(root, A), levels(n), goal(n, L), stars(info, L), aspect, dark, multi })
 * and is played through
 *     const g = BURP.games.mount(hostEl, id, { level, mode, seed, sound, motion, net, players,
 *                                              onState, onPass, onEnd, onProgress, onStat })
 *     g.restart()  g.play(level)  g.undo()  g.canUndo()  g.destroy()  g.receive(msg)
 *
 * The host API "A" handed to every game:
 *   identity    A.id  A.level (the design level 1..100 the rules are built for)  A.levelN (the player's level, 1..∞)
 *               A.season (0 up to level 100, then 1, 2, … every 50 levels)  A.L (levels(A.level))  A.mode  A.seed  A.rnd()
 *   HUD         A.set({ stats:[{k,v}], note })   A.progress(0..1)   A.stat(key, value, 'max'|'add')
 *   outcome     A.pass(info)  (level goal met, once)   A.end(won, { score, detail, stars })   A.ended  A.passed
 *   feel        A.sfx(name, args)  A.fx(panel) → juice  A.haptic(ms)  A.float(panel, text, color, x%, y%)
 *   time        A.later(fn, ms)  A.loop(fn(dt, t)) → stop
 *   input       A.key(fn)  A.held(code)  A.drag(el, {down, move, up})  A.swipe(el, fn(dir))  A.stick(panel)
 *   canvas      A.canvas(panel, { vw, vh }) → { cv, g, w, h, s, begin(), pt(e) }
 *   records     A.best(v, low)  A.prevBest()
 *   multiplayer A.net (room or null)  A.players  A.seat
 *
 * The sound engine, the juice kit (particles, squash, jolt, glint) and the glossy helpers come unchanged from the
 * WinCode arcade (docs/wincode/asmr-satisfaction-playbook.original.md). Burp's own playbook is
 * docs/prompts/asmr-satisfaction-playbook.md. Everything here is framework-free ES5 so it runs as a plain <script>
 * in the prototype and can be imported as a module in Next.js (see burp/types/burp.d.ts for the TypeScript contract).
 * ===================================================================================================== */
(function () {
if (window.BURP && window.BURP.kit) return;
var BURP = window.BURP = window.BURP || {};
// Burp fonts: Baloo 2 (display numbers and titles), Outfit (UI text). Loaded by every Burp page.
var FONT = "'Orbitron', 'Chakra Petch', system-ui, sans-serif", BODY = "'Chakra Petch', system-ui, sans-serif";
function el(tag, css, parent, html) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
function rgb(h) { h = String(h).replace('#', ''); var n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(h, k) { var c = rgb(h).map(function (v) { return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); }); return 'rgb(' + c.join(',') + ')'; }
function alpha(h, a) { return 'rgba(' + rgb(h).join(',') + ',' + a + ')'; }
function gloss(c) { return 'radial-gradient(120% 85% at 28% 14%, rgba(255,255,255,0.72), rgba(255,255,255,0) 38%), radial-gradient(90% 70% at 78% 92%, ' + alpha(shade(c, 0.4), 0.45) + ', rgba(255,255,255,0) 60%), linear-gradient(160deg, ' + shade(c, 0.28) + ', ' + c + ' 48%, ' + shade(c, -0.4) + ')'; }
var GSH = 'inset 0 2px 0 rgba(255,255,255,0.6), inset 0 -1px 0 rgba(255,255,255,0.18), inset 0 -7px 14px rgba(0,0,0,0.22), 0 2px 0 rgba(0,0,0,0.18), 0 12px 22px -10px rgba(10,14,40,0.6)';
function marble(c) { return 'radial-gradient(circle at 33% 27%, rgba(255,255,255,0.96) 0 6%, rgba(255,255,255,0.4) 13%, rgba(255,255,255,0) 32%), radial-gradient(circle at 70% 78%, ' + alpha(shade(c, 0.45), 0.5) + ' 0%, rgba(255,255,255,0) 40%), radial-gradient(circle at 46% 40%, ' + shade(c, 0.18) + ' 0%, ' + c + ' 48%, ' + shade(c, -0.58) + ' 100%)'; }
var MSH = '0 7px 12px -4px rgba(10,14,40,0.6), 0 2px 3px rgba(0,0,0,0.25), inset 0 -3px 6px rgba(0,0,0,0.22)';
function rng(seed) { var a = seed >>> 0 || 1; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffle(a, r) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function anim(e, kf, o) { try { return e && e.animate ? e.animate(kf, o) : null; } catch (x) { return null; } }
function bump(e, s) { anim(e, [{ transform: 'scale(1)' }, { transform: 'scale(' + (s || 1.12) + ')' }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.3,1.6,.5,1)' }); }
function shake(e) { anim(e, [{ translate: '0 0' }, { translate: '-7px 0' }, { translate: '6px 0' }, { translate: '-3px 0' }, { translate: '0 0' }], { duration: 360 }); }
function floatText(parent, text, color, x, y) {
  var t = el('div', 'position:absolute; left:' + (x == null ? 50 : x) + '%; top:' + (y == null ? 40 : y) + '%; transform:translate(-50%,-50%); font:800 clamp(18px, 6cqw, 40px)/1 ' + FONT + '; color:' + color + '; text-shadow:0 2px 0 rgba(255,255,255,0.9), 0 6px 18px rgba(21,24,62,0.22); pointer-events:none; white-space:nowrap; z-index:20;', parent, text);
  var a = anim(t, [{ opacity: 0, transform: 'translate(-50%,-30%) scale(0.6)' }, { opacity: 1, transform: 'translate(-50%,-60%) scale(1.08)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%,-80%) scale(1)', offset: 0.7 }, { opacity: 0, transform: 'translate(-50%,-120%) scale(0.96)' }], { duration: 1100, easing: 'ease-out', fill: 'forwards' });
  if (a) a.onfinish = function () { t.remove(); }; else setTimeout(function () { t.remove(); }, 1100);
}
function panel(root, extra) {
  return el('div', 'position:relative; width:100%; height:100%; box-sizing:border-box; container-type:inline-size; border-radius:28px; background:linear-gradient(160deg, #FFFFFF, #EEF0FA); border:1px solid rgba(21,24,62,0.08); box-shadow:inset 0 1px 0 #FFFFFF, 0 30px 60px -34px rgba(21,24,62,0.38); user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent; font-family:' + BODY + ';' + (extra || ''), root);
}

// ── sound: tiny synth, no files ──
var AC = null;
function tone(f, dur, type, vol, when, slide) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    var t = AC.currentTime + 0.01 + (when || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || 0.08, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch (e) {}
}
var SFX = {
  tap: function () { tone(540, 0.07, 'triangle', 0.05); },
  pick: function () { tone(700, 0.06, 'sine', 0.06); },
  good: function () { tone(660, 0.12, 'triangle', 0.07); tone(990, 0.16, 'triangle', 0.07, 0.07); },
  bad: function () { tone(180, 0.22, 'sawtooth', 0.04, 0, 120); },
  pop: function (k) { tone(380 + 60 * (k || 0), 0.09, 'square', 0.025); },
  win: function () { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, 0.4, 'triangle', 0.08, i * 0.09); }); },
  lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.32, 'sine', 0.06, i * 0.13); }); },
  drop: function (k) { tone(200 + 18 * Math.min(30, k || 0), 0.12, 'triangle', 0.08); },
  perfect: function (k) { var b = 520 * Math.pow(1.06, Math.min(12, k || 0)); tone(b, 0.18, 'sine', 0.08); tone(b * 1.5, 0.22, 'sine', 0.05, 0.05); },
  pad: function (f) { tone(f, 0.32, 'sine', 0.09); },
};
// Personal bests per game id (A.best / A.prevBest). BK was referenced but never declared, so bests were never saved.
var BK = 'burp:best:v1';
function bestAll() { try { return JSON.parse(localStorage.getItem(BK)) || {}; } catch (e) { return {}; } }
function saveBest(id, v, low) { var a = bestAll(), b = a[id]; if (b == null || (low ? v < b : v > b)) { a[id] = v; try { localStorage.setItem(BK, JSON.stringify(a)); } catch (e) {} return { best: v, isNew: true }; } return { best: b, isNew: false }; }

// ── juice kit: shared by the nine puzzle games (Tower Stacker keeps its own canvas effects and tone() sounds) ──
// Playbook: docs/prompts/asmr-satisfaction-playbook.md. Sound v2 is a small synth bus (soft limiter, short room, stereo
// pan) with noise-based crisp sounds; every pitch comes from one major pentatonic scale, so any run of notes is in tune.
var BUS = null;
function bus() {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended' && AC.resume) { var pr = AC.resume(); if (pr && pr.catch) pr.catch(function () {}); }
    if (BUS && BUS.c === AC) return BUS;
    var c = AC, comp = c.createDynamicsCompressor(), out = c.createGain(), i, ch, d;
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.14;
    out.connect(comp); comp.connect(c.destination);
    var len = Math.floor(c.sampleRate * 1.2), ir = c.createBuffer(2, len, c.sampleRate);
    for (ch = 0; ch < 2; ch++) { d = ir.getChannelData(ch); for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4) * Math.min(1, i / 90); }
    var rev = c.createConvolver(), wet = c.createGain(); rev.buffer = ir; wet.gain.value = 0.32; rev.connect(wet); wet.connect(out);
    var nb = c.createBuffer(1, c.sampleRate, c.sampleRate); d = nb.getChannelData(0); for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    BUS = { c: c, out: out, rev: rev, noise: nb };
    return BUS;
  } catch (e) { return null; }
}
function route(B, node, o) {
  var last = node;
  if (o.pan && B.c.createStereoPanner) { var p = B.c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); last.connect(p); last = p; }
  last.connect(B.out);
  if (o.rev) { var s = B.c.createGain(); s.gain.value = o.rev; last.connect(s); s.connect(B.rev); }
}
// One enveloped oscillator. o: type, vol, at (delay, s), attack, slide (target Hz), slideT, vib (Hz), pan, rev (send 0..1)
function voice(f, dur, o) {
  o = o || {}; var B = bus(); if (!B || !(f > 0)) return;
  var c = B.c, t = c.currentTime + 0.005 + (o.at || 0), os = c.createOscillator(), g = c.createGain(), v = Math.max(0.0002, o.vol || 0.05), a = Math.min(o.attack || 0.004, dur * 0.5);
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.slide) os.frequency.exponentialRampToValueAtTime(o.slide, t + (o.slideT || dur));
  if (o.vib) { var l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = f * 0.006; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + dur + 0.05); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  os.connect(g); route(B, g, o); os.start(t); os.stop(t + dur + 0.05);
}
// One enveloped burst of filtered noise. o: type (bandpass | highpass | lowpass), f, f2 (sweep to), q, vol, at, attack, trem (Hz), pan, rev
function hiss(dur, o) {
  o = o || {}; var B = bus(); if (!B) return;
  var c = B.c, t = c.currentTime + 0.005 + (o.at || 0), src = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), v = Math.max(0.0002, o.vol || 0.2), a = Math.min(o.attack || 0.002, dur * 0.9), last = fl;
  src.buffer = B.noise; src.loop = true;
  fl.type = o.type || 'bandpass'; fl.frequency.setValueAtTime(o.f || 2000, t); if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + dur); fl.Q.value = o.q || 1;
  src.connect(fl);
  if (o.trem) { var tg = c.createGain(), l = c.createOscillator(), lg = c.createGain(); tg.gain.value = 0.6; l.frequency.value = o.trem; lg.gain.value = 0.4; l.connect(lg); lg.connect(tg.gain); fl.connect(tg); last = tg; l.start(t); l.stop(t + dur + 0.05); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  last.connect(g); route(B, g, o); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function pent(k, base) { var S = [0, 2, 4, 7, 9], o = Math.floor(k / 5), i = ((k % 5) + 5) % 5; return (base || 523.25) * Math.pow(2, o + S[i] / 12); }
function vary(x, a) { return x * (1 + (Math.random() * 2 - 1) * a); }
// Recipes. Each one imitates a material: glass, enamel, wood, keycap, paper, plastic, water, cork, bell.
SFX.click = function (o) { o = o || {}; var f = o.f || 1700; hiss(0.014, { type: 'bandpass', f: vary(3200, 0.08), q: 1.3, vol: 0.3, pan: o.pan }); voice(vary(f, 0.03), 0.05, { vol: 0.04, slide: f * 0.72, pan: o.pan }); };
SFX.key = function (o) { o = o || {}; hiss(0.012, { type: 'bandpass', f: vary(2400, 0.06), q: 1.4, vol: 0.34, pan: o.pan }); voice(vary(150, 0.05), 0.07, { vol: 0.08, slide: 95, pan: o.pan }); hiss(0.01, { type: 'bandpass', f: vary(3800, 0.06), q: 1.6, vol: 0.16, at: 0.075, pan: o.pan }); };
SFX.clack = function (o) { o = o || {}; var f = vary(pent(o.k || 0, 1046.5), 0.01); hiss(0.008, { type: 'highpass', f: 4200, vol: 0.3, pan: o.pan }); voice(f, 0.22, { vol: 0.055, rev: 0.35, pan: o.pan }); voice(f * 2.76, 0.07, { vol: 0.018, pan: o.pan }); voice(175, 0.07, { vol: 0.07, slide: 110, pan: o.pan }); };
SFX.clink = function (o) { o = o || {}; var f = vary(o.f || 2500, 0.05), v = o.vol || 1; voice(f, 0.32, { vol: 0.056 * v, rev: 0.55, pan: o.pan }); voice(f * 2.76, 0.16, { vol: 0.022 * v, rev: 0.4, pan: o.pan }); voice(f * 5.4, 0.06, { vol: 0.008 * v, pan: o.pan }); hiss(0.01, { type: 'highpass', f: 6000, vol: 0.12 * v, pan: o.pan }); };
SFX.roll = function (o) { o = o || {}; hiss(o.dur || 0.55, { type: 'lowpass', f: 800, q: 0.7, vol: 0.12, attack: 0.06, trem: 24, pan: o.pan }); };
SFX.tick = function (o) { o = o || {}; var v = o.vol || 1; hiss(0.006, { type: 'bandpass', f: o.nf || 4200, q: 2, vol: 0.26 * v, pan: o.pan }); voice(o.f || 2600, 0.035, { vol: 0.03 * v, pan: o.pan }); };
SFX.thud = function (o) { o = o || {}; voice(150, 0.15, { vol: 0.1, slide: 92, pan: o.pan }); hiss(0.035, { type: 'lowpass', f: 650, vol: 0.22, pan: o.pan }); };
SFX.whoosh = function (o) { o = o || {}; var d = o.dur || 0.16, up = !o.down; hiss(d, { type: 'bandpass', f: up ? 650 : 2600, f2: up ? 2600 : 600, q: 0.9, vol: 0.14 * (o.vol || 1), attack: d * 0.55, pan: o.pan }); };
SFX.flip = function (o) { o = o || {}; var v = o.vol || 1; hiss(0.075, { type: 'bandpass', f: vary(1300, 0.1), f2: vary(3600, 0.1), q: 1.1, vol: 0.26 * v, attack: 0.025, pan: o.pan }); hiss(0.006, { type: 'highpass', f: 5200, vol: 0.12 * v, at: 0.07, pan: o.pan }); };
SFX.riffle = function (o) { o = o || {}; var n = o.n || 12, s = o.span || 0.5; for (var i = 0; i < n; i++) hiss(0.028, { type: 'bandpass', f: vary(2700, 0.25), q: 1.5, vol: 0.13 * (0.55 + Math.random() * 0.45), attack: 0.006, at: i * s / n + Math.random() * 0.012, pan: (Math.random() - 0.5) * 0.6 }); };
SFX.bloop = function (o) { o = o || {}; var f = o.f || pent(o.k || 0, 311); voice(f, 0.12, { vol: 0.12, slide: f * 2.1, slideT: 0.06, attack: 0.003, rev: 0.25, pan: o.pan }); voice(f * 2, 0.07, { type: 'triangle', vol: 0.035, pan: o.pan }); };
SFX.plip = function (o) { o = o || {}; var f = o.f || pent(o.k || 0, 784); voice(f * 0.62, 0.1, { vol: 0.09 * (o.vol || 1), slide: f * 1.5, slideT: 0.05, attack: 0.002, rev: 0.45, pan: o.pan }); };
SFX.wash = function (o) { o = o || {}; var d = o.dur || 0.4, v = Math.min(1, 0.45 + (o.size || 0) / 40); hiss(d, { type: 'lowpass', f: 500, f2: 2400, q: 0.8, vol: 0.13 * v, attack: d * 0.4, pan: o.pan }); };
SFX.pour = function (o) {
  o = o || {}; var B = bus(); if (!B) return; var c = B.c, d = o.dur || 0.5, t = c.currentTime + 0.005, f0 = o.f0 || 480, f1 = o.f1 || 1100, i;
  var src = c.createBufferSource(), bp = c.createBiquadFilter(), tg = c.createGain(), g = c.createGain();
  src.buffer = B.noise; src.loop = true; bp.type = 'bandpass'; bp.Q.value = 4.5; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + d);
  tg.gain.value = 0.62; [7.3, 11.9].forEach(function (r, j) { var l = c.createOscillator(), lg = c.createGain(); l.frequency.value = r; lg.gain.value = j ? 0.16 : 0.22; l.connect(lg); lg.connect(tg.gain); l.start(t); l.stop(t + d + 0.1); });
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.42, t + 0.04); g.gain.setValueAtTime(0.42, t + Math.max(0.05, d - 0.09)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(bp); bp.connect(tg); tg.connect(g); route(B, g, { pan: o.pan, rev: 0.25 }); src.start(t, Math.random() * 0.5); src.stop(t + d + 0.1);
  for (i = Math.max(3, Math.round(d * 12)); i > 0; i--) { var at = 0.03 + Math.random() * (d - 0.06), f = (250 + Math.random() * 200) * (1 + 0.9 * at / d); voice(f, 0.06, { vol: 0.035, slide: f * 1.7, slideT: 0.04, attack: 0.003, at: at, pan: o.pan }); }
};
SFX.cork = function (o) { o = o || {}; voice(260, 0.1, { vol: 0.11, slide: 125, pan: o.pan }); hiss(0.03, { type: 'lowpass', f: 1500, vol: 0.3, pan: o.pan }); };
SFX.wood = function (o) { o = o || {}; var f = pent(o.k || 0, 392); hiss(0.022, { type: 'bandpass', f: vary(1700, 0.06), q: 2.4, vol: 0.42, pan: o.pan }); voice(f, 0.14, { type: 'triangle', vol: 0.1, rev: 0.2, pan: o.pan }); voice(f * 2.57, 0.05, { vol: 0.028, pan: o.pan }); };
SFX.snap = function (o) { o = o || {}; var f = pent(o.k || 0, 660); hiss(0.007, { type: 'highpass', f: 2600, vol: 0.3, pan: o.pan }); voice(f, 0.06, { type: 'triangle', vol: 0.06, slide: f * 0.72, pan: o.pan }); voice(240, 0.045, { vol: 0.05, pan: o.pan }); };
SFX.pluck = function (o) { o = o || {}; voice(480, 0.08, { vol: 0.08, slide: 920, slideT: 0.05, pan: o.pan }); hiss(0.008, { type: 'highpass', f: 3000, vol: 0.12, pan: o.pan }); };
SFX.chime = function (o) { o = o || {}; var f = o.f || pent(o.k || 0, 784), v = o.vol || 0.055, at = o.at || 0; voice(f, 1.1, { vol: v, rev: 0.6, at: at, pan: o.pan }); voice(f * 2, 0.55, { vol: v * 0.32, rev: 0.6, at: at, pan: o.pan }); voice(f * 3.01, 0.3, { vol: v * 0.14, rev: 0.5, at: at, pan: o.pan }); voice(f * 4.2, 0.16, { vol: v * 0.07, at: at, pan: o.pan }); };
SFX.sparkle = function (o) { o = o || {}; var n = o.n || 6, s = o.span || 0.35; for (var i = 0; i < n; i++) voice(3000 + Math.random() * 3200, 0.09, { vol: 0.012 * (o.vol || 1), rev: 0.7, at: (o.at || 0) + Math.random() * s, pan: (Math.random() - 0.5) * 0.9 }); };
SFX.bell = function (o) { o = o || {}; var f = o.f || 440; voice(f, 0.6, { vol: 0.1, rev: 0.4, attack: 0.006, pan: o.pan, vib: 5.5 }); voice(f * 2, 0.32, { type: 'triangle', vol: 0.022, pan: o.pan }); voice(f * 3, 0.18, { vol: 0.01, pan: o.pan }); };
SFX.buzz = function () { voice(140, 0.34, { type: 'triangle', vol: 0.07, slide: 108 }); voice(148, 0.34, { type: 'triangle', vol: 0.06, slide: 104 }); };
SFX.swell = function (o) { o = o || {}; var d = o.dur || 0.32; hiss(d, { type: 'bandpass', f: 380, f2: 2600, q: 1.2, vol: 0.1, attack: d * 0.85 }); };
SFX.unlock = function () { hiss(0.01, { type: 'bandpass', f: 2200, q: 1.5, vol: 0.3 }); voice(330, 0.06, { vol: 0.06, slide: 220 }); hiss(0.012, { type: 'bandpass', f: 3400, q: 1.5, vol: 0.28, at: 0.09 }); voice(660, 0.08, { vol: 0.05, at: 0.09 }); };
SFX.goal = function () { [2, 3, 5].forEach(function (k, i) { SFX.chime({ f: pent(k, 523.25), at: i * 0.07, vol: 0.032 }); }); SFX.sparkle({ n: 6, at: 0.15 }); };
SFX.fanfare = function () { [0, 2, 3, 5].forEach(function (k, i) { SFX.chime({ f: pent(k, 523.25), at: i * 0.085, vol: 0.034 }); }); [3, 5, 7].forEach(function (k) { SFX.chime({ f: pent(k, 523.25), at: 0.42, vol: 0.026 }); }); SFX.sparkle({ n: 9, at: 0.42, span: 0.5 }); };
SFX.softlose = function () { SFX.chime({ f: 392, vol: 0.03 }); SFX.chime({ f: 329.63, at: 0.17, vol: 0.027 }); SFX.chime({ f: 261.63, at: 0.34, vol: 0.025 }); };

// The particle canvas over a game panel, plus squash, jolt and glint for DOM pieces. Sizes and speeds are in u = 1% of the
// panel's shorter side, so the effects scale from the streak card to the full page. Reduced motion: a quarter of the
// particles, no squash and no jolt.
function juice(P, motion) {
  var cv = el('canvas', 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:40; display:block;', P), g = cv.getContext('2d');
  var ps = [], raf = 0, last = 0, W = 1, H = 1, dpr = 1, live = true;
  function fit() { var r = cv.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  fit();
  var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(P);
  function u() { return Math.min(W, H) / 100; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(v) { return Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v; }
  // centre (or the fx, fy fraction) of an element, in canvas px
  function at(e, fx, fy) { var p = cv.getBoundingClientRect(), r = e && e.isConnected ? e.getBoundingClientRect() : p; return { x: r.left - p.left + r.width * (fx == null ? 0.5 : fx), y: r.top - p.top + r.height * (fy == null ? 0.5 : fy), w: r.width, h: r.height }; }
  function add(p) { if (!live) return; p.life = 0; p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g || 0; p.drag = p.drag == null ? 1 : p.drag; p.rot = p.rot || 0; p.vr = p.vr || 0; ps.push(p); if (!raf) { last = 0; raf = requestAnimationFrame(loop); } }
  function rr(x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], k = p.life / p.max, a = 1 - k, s = p.s || 1, q;
      if (p.k === 'chip') { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, a * 1.8); g.fillStyle = p.c; g.fillRect(-s, -s * 0.6, s * 2, s * 1.2); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(-s, -s * 0.6, s * 2, s * 0.38); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(-s, s * 0.36, s * 2, s * 0.24); g.restore(); }
      else if (p.k === 'spark') { q = s * (0.75 + 0.35 * Math.sin(p.life * 28 + p.rot)) * (1 - k * 0.4); g.globalAlpha = Math.min(1, a * 1.4); g.fillStyle = p.c; g.beginPath(); g.moveTo(p.x, p.y - q * 2); g.lineTo(p.x + q * 0.35, p.y - q * 0.35); g.lineTo(p.x + q * 2, p.y); g.lineTo(p.x + q * 0.35, p.y + q * 0.35); g.lineTo(p.x, p.y + q * 2); g.lineTo(p.x - q * 0.35, p.y + q * 0.35); g.lineTo(p.x - q * 2, p.y); g.lineTo(p.x - q * 0.35, p.y - q * 0.35); g.closePath(); g.fill(); }
      else if (p.k === 'drop') { var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy), st = Math.min(1.9, 1 + sp / (70 * u())); g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx)); g.globalAlpha = Math.min(1, a * 1.6); g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, s * st, s / Math.sqrt(st), 0, 0, 6.3); g.fill(); g.fillStyle = 'rgba(255,255,255,0.65)'; g.beginPath(); g.arc(s * 0.15 * st, -s * 0.3, s * 0.3, 0, 6.3); g.fill(); g.restore(); }
      else if (p.k === 'dust') { g.globalAlpha = 0.5 * a; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, s * (0.6 + k * 1.3), 0, 6.3); g.fill(); }
      else if (p.k === 'ring') { var e = 1 - Math.pow(1 - k, 3), r = p.r0 + (p.r1 - p.r0) * e; g.globalAlpha = a; g.strokeStyle = p.c; g.lineWidth = Math.max(0.6, p.w * (1 - k * 0.7)); if (p.rect) { rr(p.x - p.rect.w / 2 - r, p.y - p.rect.h / 2 - r, p.rect.w + 2 * r, p.rect.h + 2 * r, p.rect.r + r * 0.6); g.stroke(); } else { g.beginPath(); g.arc(p.x, p.y, Math.max(0, r), 0, 6.3); g.stroke(); } }
      else if (p.k === 'glow') { var R = p.r0 * (0.85 + 0.35 * k), gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, R); gr.addColorStop(0, alpha(p.c, p.op)); gr.addColorStop(1, alpha(p.c, 0)); g.globalAlpha = a * a; g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, R, 0, 6.3); g.fill(); }
      else if (p.k === 'conf') { g.save(); g.translate(p.x + Math.sin(p.life * 7 + p.rot) * u() * 1.2, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, a * 2); g.fillStyle = p.c; q = s * 1.7 * Math.abs(Math.cos(p.life * 9 + p.rot)); g.fillRect(-q / 2, -s * 0.38, q, s * 0.76); g.restore(); }
      else if (p.k === 'bubble') { g.globalAlpha = Math.min(1, a * 3) * 0.9; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = Math.max(0.8, s * 0.28); g.beginPath(); g.arc(p.x, p.y, s, 0, 6.3); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fill(); }
      else if (p.k === 'ember') { var eg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 2.2); eg.addColorStop(0, alpha(p.c, 0.95)); eg.addColorStop(1, alpha(p.c, 0)); g.globalAlpha = a * (0.7 + 0.3 * Math.sin(p.life * 22 + p.rot)); g.fillStyle = eg; g.beginPath(); g.arc(p.x, p.y, s * 2.2, 0, 6.3); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  function loop(now) {
    raf = -1; if (!live) { raf = 0; return; }
    var dt = last ? Math.min(0.034, (now - last) / 1000) : 0.016; last = now;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i]; p.life += dt;
      if (p.life >= p.max) { ps.splice(i, 1); if (p.k === 'bubble' && p.pop) add({ k: 'ring', x: p.x, y: p.y, r0: p.s, r1: p.s * 2.8, w: 1.2, c: 'rgba(255,255,255,0.95)', max: 0.22 }); continue; }
      var dr = Math.pow(p.drag, dt * 60); p.vx *= dr; p.vy = p.vy * dr + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.floor != null && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.32; p.vx *= 0.7; p.vr *= 0.5; }
      if (p.k === 'bubble') p.x += Math.sin(p.life * 13 + p.rot) * 0.22 * u();
    }
    draw();
    raf = ps.length && live ? requestAnimationFrame(loop) : 0;
  }
  // kind: chip (glossy crumb) | spark | drop | dust | conf | ember | bubble. Angles are spread evenly with jitter so a burst
  // never clumps. o: n, colors, speed [u/s], life [s], size [u], angle, spread, up, g, drag, jx, jy, floor
  function burst(x, y, o) {
    o = o || {}; var n = o.n == null ? 10 : o.n, U = u(); if (!motion) n = Math.ceil(n / 4);
    var sp = o.speed || [20, 50], lf = o.life || [0.45, 0.8], sz = o.size || [0.8, 1.5], full = o.spread == null, spread = full ? 6.283 : o.spread, a0 = o.angle == null ? -1.5708 : o.angle;
    for (var i = 0; i < n; i++) {
      var a = full ? 6.283 * i / n + rnd(-0.45, 0.45) : a0 + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + rnd(-0.18, 0.18), v = rnd(sp[0], sp[1]) * U;
      add({ k: o.kind || 'chip', x: x + rnd(-1, 1) * (o.jx || 0), y: y + rnd(-1, 1) * (o.jy || 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 0) * U, g: (o.g == null ? 150 : o.g) * U, drag: o.drag == null ? 0.985 : o.drag, max: rnd(lf[0], lf[1]), s: rnd(sz[0], sz[1]) * U, c: pick(o.colors || '#FFFFFF'), rot: rnd(0, 6.283), vr: rnd(-11, 11), floor: o.floor });
    }
  }
  function ring(x, y, o) { o = o || {}; var U = u(); add({ k: 'ring', x: x, y: y, r0: o.r0 == null ? 2 * U : o.r0, r1: o.r1 == null ? 14 * U : o.r1, w: o.w || 2.5, c: o.c || 'rgba(255,255,255,0.9)', rect: o.rect, max: o.life || 0.45 }); }
  function glow(x, y, o) { o = o || {}; add({ k: 'glow', x: x, y: y, r0: o.r || 20 * u(), c: o.c || '#FFFFFF', op: o.op || 0.6, max: o.life || 0.4 }); }
  function bubble(x, y, toY, o) { o = o || {}; var U = u(), v = (o.v || 18) * U; add({ k: 'bubble', x: x, y: y, vy: -v, max: Math.max(0.12, (y - toY) / v), s: (o.s || 0.7) * U, rot: Math.random() * 6.3, pop: true }); }
  // squash and stretch that keeps the area: axis 'x' = stopped by a sideways hit, 'y' = landed, none = pop
  function squish(e, o) {
    if (!motion || !e) return null; o = o || {}; var k = o.k == null ? 1 : o.k, f = function (x, y) { return { scale: x.toFixed(3) + ' ' + y.toFixed(3) }; }, kf;
    if (o.axis === 'x') kf = [f(1, 1), f(1 - 0.13 * k, 1 + 0.09 * k), f(1 + 0.05 * k, 1 - 0.035 * k), f(1, 1)];
    else if (o.axis === 'y') kf = [f(1, 1), f(1 + 0.09 * k, 1 - 0.13 * k), f(1 - 0.035 * k, 1 + 0.05 * k), f(1, 1)];
    else kf = [f(1, 1), f(1 + 0.2 * k, 1 + 0.2 * k), f(1 - 0.06 * k, 1 - 0.06 * k), f(1 + 0.025 * k, 1 + 0.025 * k), f(1, 1)];
    return anim(e, kf, { duration: o.dur || 300, delay: o.delay || 0, easing: 'cubic-bezier(.25,.8,.4,1)' });
  }
  // a short decaying kick: with dx/dy it recoils along that direction, without them it rattles with a hint of rotation
  function jolt(e, m, dx, dy) {
    if (!motion || !e) return null; m = m || 3; var kf = [{ translate: '0px 0px', rotate: '0deg' }], n = 6, dir = dx != null || dy != null;
    for (var i = 1; i < n; i++) { var f = Math.pow(1 - i / n, 1.5) * m, sg = i % 2 ? 1 : -0.55; kf.push({ translate: (dir ? (dx || 0) * f * sg : rnd(-f, f)).toFixed(2) + 'px ' + (dir ? (dy || 0) * f * sg : rnd(-f, f)).toFixed(2) + 'px', rotate: (dir ? 0 : rnd(-f, f) * 0.12).toFixed(3) + 'deg' }); }
    kf.push({ translate: '0px 0px', rotate: '0deg' });
    return anim(e, kf, { duration: 260 + m * 22, easing: 'ease-out' });
  }
  // a band of light that sweeps once across a positioned element, clipped to its corners
  function glint(e, o) {
    if (!e || !e.isConnected) return; o = o || {}; var w = o.w || 40, dur = o.dur || 640, dl = o.delay || 0;
    var box = el('i', 'position:absolute; inset:0; border-radius:inherit; overflow:hidden; pointer-events:none; z-index:' + (o.z || 6) + ';', e);
    var b = el('i', 'position:absolute; top:-40%; bottom:-40%; left:0; width:' + w + '%; background:linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,' + (o.a || 0.7) + ') 50%, rgba(255,255,255,0)); transform:translateX(-130%) skewX(-18deg);', box);
    var a = anim(b, [{ transform: 'translateX(-130%) skewX(-18deg)' }, { transform: 'translateX(' + Math.round(10000 / w + 40) + '%) skewX(-18deg)' }], { duration: dur, delay: dl, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'backwards' });
    var kill = function () { box.remove(); }; if (a) a.onfinish = kill; else setTimeout(kill, dur + dl);
  }
  function destroy() { live = false; if (raf > 0) cancelAnimationFrame(raf); raf = 0; ps = []; if (ro) ro.disconnect(); cv.remove(); }
  return { at: at, burst: burst, ring: ring, glow: glow, bubble: bubble, squish: squish, jolt: jolt, glint: glint, destroy: destroy };
}

// ───────────────────────────── Burp additions: palettes, ticker, input, canvas ─────────────────────────────
// The candy palette from the playbook (spectrum order, one blue), extended to ten for games with many colours.
var CANDY = ['#F0323C', '#FF8A1E', '#FFD43B', '#22B861', '#2E6BFF', '#FF4FB0', '#8B5CF6', '#14C8C8', '#8A5A3C', '#F4F1EA'];
var CANDY_INK = ['#B91C1C', '#C2410C', '#8A6100', '#15803D', '#1D4ED8', '#BE185D', '#6D28D9', '#0E7490', '#5B3A24', '#57534E'];
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
// Level helpers: a 0..1 ramp across the 100 levels, plus the "world" (1..10) and the position inside it, so a game
// can build a sawtooth curve (each world ramps up, the next world starts a little easier than the last boss).
function lv(n) { n = clamp(Math.round(n || 1), 1, 100); var w = Math.ceil(n / 10), i = (n - 1) % 10; return { n: n, k: (n - 1) / 99, w: w, i: i, wk: i / 9, boss: i === 9, saw: clamp((w - 1) / 9 * 0.8 + (i / 9) * 0.28, 0, 1) }; }
// ── infinite levels (docs/guidelines/infinite-level-scaling.md) ──
// The player's level N runs from 1 with no end. A game's rules are designed and tested for levels 1–100, so it is
// handed its design level: N itself up to 100, then endless seasons of 50 levels that replay the top half of the curve
// (design levels 51–100) with a fresh seed per level, so every endless level is a new board at a proven, fair difficulty.
// spec.endless = { from, span } moves the replayed band; spec.seedLock = true replays the design level's own board (for
// games whose boards were verified seed by seed). Bosses stay on every 10th level (N and its design level end in the
// same digit). Level goals: 1,000, then 2,500, then doubling (5,000, 10,000, 20,000 …), with no upper end.
var LEVEL_MAX = 1e9;
function levelN(n) { n = Math.floor(+n || 1); return n < 1 ? 1 : n > LEVEL_MAX ? LEVEL_MAX : n; }
function design(n, spec) { n = levelN(n); if (n <= 100) return n; var e = (spec && spec.endless) || {}, from = clamp(Math.floor(e.from || 51), 1, 100), span = clamp(Math.floor(e.span || 101 - from), 1, 101 - from); return from + ((n - 101) % span); }
function season(n) { n = levelN(n); return n <= 100 ? 0 : Math.floor((n - 101) / 50) + 1; }
function ladder(k) { return k <= 0 ? 1000 : 2500 * Math.pow(2, k - 1); }
function nextGoal(cleared) { cleared = Math.max(0, Math.floor(+cleared || 0)); var k = 0; while (ladder(k) <= cleared && k < 60) k++; return ladder(k); }
var LEVELS = { MAX: LEVEL_MAX, n: levelN, design: design, season: season, ladder: ladder, nextGoal: nextGoal };
// The game whose code is running right now: set around every loop frame, event handler, key handler, timer and mount
// of a game (burp/games/_lib/premium.js reads it to upgrade only the overhauled games). within(id, fn) wraps a callback.
var GAME_NOW = null;
function within(gid, fn) { return function () { var p = GAME_NOW; GAME_NOW = gid; try { return fn.apply(this, arguments); } finally { GAME_NOW = p; } }; }
function hashStr(s) { var h = 2166136261 >>> 0; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// Shell holds. While any hold is on (the reward reveal, for one), every game loop stands still, game keys are ignored
// and A.elapsed stops counting. BURP.hold(reason, on) sets or clears one reason; BURP.held() reads the state; window
// 'burp-hold' ({ on }) fires whenever it flips.
var HOLDS = {}, holdN = 0, heldMs = 0, heldAt = 0;
function heldTotal() { return heldMs + (holdN ? performance.now() - heldAt : 0); }
BURP.hold = function (why, on) {
  why = String(why || 'hold'); var was = holdN > 0;
  if (on === false) { if (HOLDS[why]) { delete HOLDS[why]; holdN--; } } else if (!HOLDS[why]) { HOLDS[why] = 1; holdN++; }
  if ((holdN > 0) !== was) {
    if (holdN) heldAt = performance.now(); else heldMs += performance.now() - heldAt;
    try { window.dispatchEvent(new CustomEvent('burp-hold', { detail: { on: holdN > 0 } })); } catch (e) {}
  }
  return holdN > 0;
};
BURP.held = function () { return holdN > 0; };
// Frame ticker: requestAnimationFrame, with a 32 ms timer that takes over when an embedded preview throttles frames.
// Frames keep coming while the page is hidden or held, but the game function is not called, so nothing moves.
function ticker(fn) {
  var raf = 0, tm = 0, last = 0, t = 0, on = true, lastFrame = 0;
  function frame(now) {
    if (!on) return; now = now || performance.now();
    var dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60; last = now; lastFrame = performance.now();
    if (!document.hidden && !holdN) { t += dt; try { fn(dt, t); } catch (e) { console.error('BURP loop', e); stop(); return; } }
    raf = requestAnimationFrame(frame);
  }
  function watchdog() { if (!on) return; if (performance.now() - lastFrame > 90 && !document.hidden) { cancelAnimationFrame(raf); frame(performance.now()); } }
  function stop() { on = false; cancelAnimationFrame(raf); clearInterval(tm); }
  raf = requestAnimationFrame(frame); tm = setInterval(watchdog, 32);
  return stop;
}
// Rounded-rect path on a 2D context.
function rrect(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// A lit glossy sphere on canvas, one key light from the top left for every game: soft contact shadow (o.shadow:false
// skips it), a body that rolls from a bright cap to a deep terminator, a coloured bounce light at the lower right and a
// two-part specular (soft sheen + hard glint). Used by most canvas games, so its cost is a few gradients per ball;
// o.lite skips the shadow and bounce light for games that draw hundreds of balls a frame (snake bodies, pellets).
function ballFill(g, x, y, r, c, o) {
  o = o || {}; if (!(r > 0)) return;
  if (o.shadow !== false && !o.lite && r > 4) {
    var sy = y + r * 0.9, sg = g.createRadialGradient(x + r * 0.1, sy, 0, x + r * 0.1, sy, r);
    sg.addColorStop(0, 'rgba(0,0,0,0.26)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(x + r * 0.1, sy, r, r * 0.34, 0, 0, 6.2832); g.fill();
  }
  var gr = g.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.05, x, y, r * 1.02);
  gr.addColorStop(0, shade(c, 0.5)); gr.addColorStop(0.3, shade(c, 0.16)); gr.addColorStop(0.64, c); gr.addColorStop(0.9, shade(c, -0.34)); gr.addColorStop(1, shade(c, -0.52));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
  if (r > 6 && !o.lite) {
    var bx = x + r * 0.42, by = y + r * 0.5, bg = g.createRadialGradient(bx, by, 0, bx, by, r * 0.62);
    bg.addColorStop(0, alpha(shade(c, 0.45), 0.34)); bg.addColorStop(1, alpha(shade(c, 0.45), 0));
    g.fillStyle = bg; g.beginPath(); g.arc(x, y, r * 0.98, 0, 6.2832); g.fill();
  }
  if (o.hl !== false) {
    g.fillStyle = 'rgba(255,255,255,0.42)'; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.44, r * 0.38, r * 0.2, -0.55, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.arc(x - r * 0.4, y - r * 0.5, Math.max(0.6, r * 0.085), 0, 6.2832); g.fill();
  }
}
// A bevelled glossy slab on canvas (tiles, blocks, bricks): soft drop shadow, a darker side under the face (lip), a
// diagonal face gradient, a clipped bevel (light top edge, dark bottom edge) and a gloss band. o.lip / o.gloss tune it,
// o.shadow:false skips the drop shadow (for slabs drawn inside other slabs).
function slabFill(g, x, y, w, h, c, r, o) {
  o = o || {}; var m = Math.min(w, h); if (!(m > 0)) return;
  r = r == null ? m * 0.18 : r; var lip = o.lip == null ? m * 0.1 : o.lip;
  if (o.shadow !== false && m > 8) { g.fillStyle = 'rgba(0,0,0,0.2)'; rrect(g, x + m * 0.03, y + lip + m * 0.07, w, h, r); g.fill(); }
  if (lip > 0) {
    var sg = g.createLinearGradient(x, y + h * 0.5, x, y + h + lip); sg.addColorStop(0, shade(c, -0.32)); sg.addColorStop(1, shade(c, -0.56));
    g.fillStyle = sg; rrect(g, x, y + lip, w, h, r); g.fill();
  }
  var gr = g.createLinearGradient(x, y, x + w * 0.35, y + h); gr.addColorStop(0, shade(c, 0.3)); gr.addColorStop(0.46, c); gr.addColorStop(1, shade(c, -0.16));
  g.fillStyle = gr; rrect(g, x, y, w, h, r); g.fill();
  if (m > 10) {
    var bw = Math.max(1, m * 0.06), bv = g.createLinearGradient(x, y, x, y + h);
    bv.addColorStop(0, 'rgba(255,255,255,0.6)'); bv.addColorStop(0.3, 'rgba(255,255,255,0.1)'); bv.addColorStop(0.72, 'rgba(0,0,0,0.04)'); bv.addColorStop(1, 'rgba(0,0,0,0.3)');
    g.save(); rrect(g, x, y, w, h, r); g.clip(); g.lineWidth = bw * 2; g.strokeStyle = bv; rrect(g, x, y, w, h, r); g.stroke(); g.restore();
  }
  g.fillStyle = 'rgba(255,255,255,' + (o.gloss == null ? 0.26 : o.gloss) + ')'; rrect(g, x + w * 0.1, y + h * 0.08, w * 0.8, h * 0.26, r * 0.6); g.fill();
}
function px(n) { return Math.round(n) + 'px'; }

// ───────────────────────────── registry and mount ─────────────────────────────
var DEFS = {};
function def(id, spec) { if (typeof spec === 'function') spec = { mount: spec }; spec.id = id; DEFS[id] = spec; window.dispatchEvent(new CustomEvent('burp-game-def', { detail: { id: id } })); return spec; }

// The loading skeleton: shown while a game's files are still on their way (the app shell loads each game on demand, and
// GameStage remounts the moment the game registers). A glass board in the game's shape with shimmering placeholder
// tiles, a top strip and a bottom strip, so the screen never flashes black or says "almost ready".
function skeleton(host, id) {
  var meta = BURP.catalog && BURP.catalog.get(id), name = meta ? meta.name : 'Game';
  var P = el('div', 'position:relative; width:100%; height:100%; box-sizing:border-box; overflow:hidden; border-radius:inherit; background:linear-gradient(160deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06)); box-shadow:inset 0 0 0 1px rgba(255,255,255,0.18); display:flex; flex-direction:column; gap:3.5%; padding:6%;', host);
  P.setAttribute('aria-busy', 'true'); P.setAttribute('aria-label', name + ' is loading');
  function bar(css) { return el('div', 'border-radius:999px; background:rgba(255,255,255,0.18);' + css, P); }
  var top = el('div', 'display:flex; gap:4%; align-items:center; flex:none; height:7%;', P);
  el('div', 'height:100%; aspect-ratio:1; border-radius:50%; background:rgba(255,255,255,0.2);', top);
  el('div', 'height:42%; width:38%; border-radius:999px; background:rgba(255,255,255,0.2);', top);
  el('div', 'margin-left:auto; height:42%; width:18%; border-radius:999px; background:rgba(255,255,255,0.14);', top);
  var grid = el('div', 'flex:1; min-height:0; display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); grid-auto-rows:1fr; gap:3%;', P);
  for (var i = 0; i < 16; i++) el('div', 'border-radius:16%; background:rgba(255,255,255,' + (0.1 + (i % 3) * 0.03).toFixed(2) + ');', grid);
  bar('flex:none; height:3%; width:64%; align-self:center;'); bar('flex:none; height:3%; width:40%; align-self:center; background:rgba(255,255,255,0.12);');
  var sh = el('i', 'position:absolute; inset:-20% auto -20% 0; width:45%; pointer-events:none; background:linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,0.22) 50%, rgba(255,255,255,0)); transform:translateX(-120%) skewX(-14deg);', P);
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) anim(sh, [{ transform: 'translateX(-120%) skewX(-14deg)' }, { transform: 'translateX(330%) skewX(-14deg)' }], { duration: 1300, iterations: Infinity, easing: 'cubic-bezier(.4,0,.2,1)' });
  else sh.style.display = 'none';
  // a game that never arrives (offline, blocked file) gets a plain line after a while instead of an endless shimmer
  setTimeout(function () { if (!P.isConnected) return; var t = el('div', 'position:absolute; left:8%; right:8%; bottom:6%; text-align:center; font:700 13px/1.35 ' + BODY + '; color:rgba(255,255,255,0.85);', P, name + ' is taking longer than usual. Check the connection, or tap Restart.'); t.setAttribute('role', 'status'); }, 12000);
}
function mount(host, id, opts) {
  opts = opts || {};
  var cur = null, reg = null, api = null, spec = DEFS[id];
  function soundOn() { return typeof opts.sound === 'function' ? !!opts.sound() : opts.sound !== false; }
  function cleanup() {
    if (cur && cur.destroy) { try { cur.destroy(); } catch (e) { console.error(e); } }
    if (reg) {
      // stats added up in the last 100 ms still belong to this round
      if (reg.sT) { try { reg.flush(); } catch (e) {} }
      reg.t.forEach(function (t) { clearTimeout(t); }); reg.t.clear();
      reg.loops.forEach(function (s) { s(); }); reg.loops.clear();
      reg.offs.forEach(function (f) { try { f(); } catch (e) {} }); reg.offs = [];
      window.removeEventListener('keydown', reg.onKey); window.removeEventListener('keyup', reg.onKeyUp); window.removeEventListener('blur', reg.onBlur);
      host.removeEventListener('pointerdown', reg.onPtr, true);
      reg.fx.forEach(function (f) { f.destroy(); }); reg.fx = [];
    }
    cur = null;
  }
  function start(level) {
    if (level != null) opts.level = level;
    cleanup(); host.innerHTML = '';
    spec = DEFS[id];
    // infinite levels: the player's level N has no end; the rules get their design level (identical to N up to 100)
    var N = levelN(opts.level), info = lv(design(N, spec)), Lp = spec && spec.levels ? spec.levels(info.n, info) : {};
    var seed = (opts.seed != null ? opts.seed : hashStr(id + ':' + (N > 100 && !(spec && spec.seedLock) ? N : info.n) + ':' + (opts.variant || 0))) >>> 0;
    // Native brand spots for this level (burp/core/spots.js): picked once per start, stable for the whole level.
    // opts.spotBrand forces a brand and opts.spotAll shows every designed spot (backoffice previews).
    var SP = window.BURP && BURP.spots ? BURP.spots.level(id, info.n, { variant: opts.variant || 0, force: opts.spotBrand, all: !!opts.spotAll }) : null;
    reg = { t: new Set(), loops: new Set(), keys: [], held: new Set(), fx: [], offs: [], touch: false };
    reg.onKey = function (e) {
      if (holdN || /input|textarea|select/i.test((e.target && e.target.tagName) || '') || e.metaKey || e.ctrlKey || e.altKey) return;
      reg.held.add(e.code);
      for (var i = 0; i < reg.keys.length; i++) if (reg.keys[i](e)) { e.preventDefault(); break; }
    };
    reg.onKeyUp = function (e) { reg.held.delete(e.code); };
    reg.onBlur = function () { reg.held.clear(); };
    window.addEventListener('keydown', reg.onKey); window.addEventListener('keyup', reg.onKeyUp); window.addEventListener('blur', reg.onBlur);
    reg.onPtr = function (e) { reg.touch = e.pointerType === 'touch'; }; host.addEventListener('pointerdown', reg.onPtr, true);
    var passed = false, ended = false, R = reg, t0 = performance.now(), h0 = heldTotal();
    // HUD traffic: every onState / onProgress / onStat call re-renders the play screen around the board (measured in
    // tests/perf.html: 30 games pushed 60 a second). Repeats are dropped, deliveries are capped at about 10 a second
    // (the latest value always lands); stats at most about 4 a second per key: 'max' only when it beats this round's best,
    // 'add' summed over the quarter second.
    R.sAdd = {}; R.sMax = {}; R.sPend = {}; R.sAt = {}; R.sT = 0;
    R.flush = function () { R.sT = 0; var a = R.sAdd, p = R.sPend, k; R.sAdd = {}; R.sPend = {}; for (k in a) if (opts.onStat) opts.onStat(k, a[k], 'add', api.elapsed); for (k in p) { R.sAt[k] = performance.now(); if (opts.onStat) opts.onStat(k, p[k], 'max', api.elapsed); } };
    function soon(fn, ms) { var t = setTimeout(function () { R.t.delete(t); fn(); }, ms); R.t.add(t); return t; }
    api = {
      id: id, level: info.n, levelN: N, season: season(N), endless: N > 100, lv: info, L: Lp, mode: opts.mode || 'solo', seed: seed, rnd: rng(seed),
      players: opts.players || [], seat: opts.seat || 0, net: opts.net || null, challenge: opts.challenge || null,
      motion: opts.motion !== 'reduced' && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
      get elapsed() { return (performance.now() - t0 - (heldTotal() - h0)) / 1000; },
      set: function (p) {
        if (!opts.onState) return;
        var k; try { k = JSON.stringify(p); } catch (e) { k = null; }
        if (k !== null && k === R.setK) return; R.setK = k; R.setP = p;
        var now = performance.now(), wait = 100 - (now - (R.setAt || -1e9));
        if (wait <= 0) { R.setAt = now; opts.onState(p); return; }
        if (!R.setT) R.setT = soon(function () { R.setT = 0; R.setAt = performance.now(); opts.onState(R.setP); }, wait);
      },
      progress: function (p) {
        if (!opts.onProgress) return; p = clamp(+p || 0, 0, 1); if (p === R.pv) return; R.pv = p;
        var now = performance.now(), wait = 100 - (now - (R.pAt || -1e9));
        if (wait <= 0 || p >= 1) { R.pAt = now; if (R.pT) { clearTimeout(R.pT); R.t.delete(R.pT); R.pT = 0; } opts.onProgress(p); return; }
        if (!R.pT) R.pT = soon(function () { R.pT = 0; R.pAt = performance.now(); opts.onProgress(R.pv); }, wait);
      },
      stat: function (k, v, how) {
        if (!opts.onStat) return; v = +v || 0;
        if (how === 'add') { if (!v) return; R.sAdd[k] = (R.sAdd[k] || 0) + v; }
        else { if (R.sMax[k] != null && v <= R.sMax[k]) return; R.sMax[k] = v; var now = performance.now(); if (now - (R.sAt[k] || -1e9) >= 250) { R.sAt[k] = now; opts.onStat(k, v, 'max', api.elapsed); return; } R.sPend[k] = v; }
        if (!R.sT) R.sT = soon(R.flush, 250);
      },
      pass: function (info2) { if (passed) return; passed = true; api.progress(1); if (opts.onPass) opts.onPass(info2 || {}); },
      end: function (won, info2) {
        if (ended) return; ended = true; info2 = info2 || {};
        if (won && !passed) { passed = true; if (opts.onPass) opts.onPass(info2); }
        if (info2.stars == null && spec && spec.stars) { try { info2.stars = spec.stars(info2, Lp, won); } catch (e) {} }
        if (info2.stars == null) info2.stars = won ? 1 : 0;
        api.sfx(won ? (api.winSfx != null ? api.winSfx : 'win') : (api.loseSfx != null ? api.loseSfx : 'lose'));
        var t = setTimeout(function () { R.t.delete(t); if (opts.onEnd) opts.onEnd(Object.assign({ won: !!won, passed: passed || !!won, level: N, time: api.elapsed }, info2)); }, won ? 900 : 700); R.t.add(t);
      },
      get ended() { return ended; }, get passed() { return passed; },
      sfx: function (n, a) { if (soundOn() && SFX[n]) { try { SFX[n](a); } catch (e) {} } },
      tone: function (f, d, type, vol, when, slide) { if (soundOn()) tone(f, d, type, vol, when, slide); },
      fx: function (P) { var f = juice(P, api.motion); R.fx.push(f); return f; },
      haptic: function (p) { if (!R.touch || !soundOn() || opts.haptics === false || !navigator.vibrate) return; try { navigator.vibrate(p); } catch (e) {} },
      key: function (fn) { R.keys.push(within(id, fn)); },
      held: function (code) { return R.held.has(code); },
      // for the overhauled games a timer that comes due while play is held (the pause card) waits for the release, so a
      // bot never moves and a round never ends behind the pause card
      later: function (fn, ms) { var w = within(id, fn); function arm(d) { var t = setTimeout(function () { R.t.delete(t); if (holdN && BURP.premium && BURP.premium.on(id)) { arm(120); return; } w(); }, d); R.t.add(t); return t; } return arm(ms); },
      loop: function (fn) { var stop = ticker(within(id, fn)), s = function () { stop(); R.loops.delete(s); }; R.loops.add(s); return s; },
      on: function (target, ev, fn, o) { var w = within(id, fn); target.addEventListener(ev, w, o); R.offs.push(function () { target.removeEventListener(ev, w, o); }); },
      best: function (v, low) { return saveBest(id, v, low); }, prevBest: function () { return bestAll()[id]; },
      float: function (P, text, color, x, y) { floatText(P, text, color || '#15132E', x, y); },
      // Pointer drag with capture. h.down/move/up get (point, event); point is relative to el (or c.pt when given).
      drag: function (target, h, toPoint) {
        var id0 = null, pt = toPoint || function (e) { var r = target.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
        api.on(target, 'pointerdown', function (e) { if (id0 != null) return; id0 = e.pointerId; try { target.setPointerCapture(id0); } catch (x) {} if (h.down) h.down(pt(e), e); });
        api.on(target, 'pointermove', function (e) { if (h.hover && id0 == null) h.hover(pt(e), e); if (e.pointerId !== id0) return; if (h.move) h.move(pt(e), e); });
        var up = function (e) { if (e.pointerId !== id0) return; id0 = null; if (h.up) h.up(pt(e), e); };
        api.on(target, 'pointerup', up); api.on(target, 'pointercancel', up);
      },
      // Swipe detection: fn('left' | 'right' | 'up' | 'down'). Arrow keys and WASD call it too unless keys === false.
      swipe: function (target, fn, o) {
        o = o || {}; var sx = 0, sy = 0, on2 = false;
        api.on(target, 'pointerdown', function (e) { on2 = true; sx = e.clientX; sy = e.clientY; });
        api.on(target, 'pointerup', function (e) { if (!on2) return; on2 = false; var dx = e.clientX - sx, dy = e.clientY - sy, m = Math.max(Math.abs(dx), Math.abs(dy)); if (m < (o.min || 24)) return; fn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); });
        if (o.keys !== false) api.key(function (e) { var k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' }[e.code]; if (!k) return false; fn(k); return true; });
      },
      // A hi-DPI canvas filling a panel. With vw/vh the drawing uses fixed virtual units, letterboxed and centred.
      canvas: function (P, o) {
        o = o || {};
        var cv = el('canvas', 'position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none;', P), g = cv.getContext('2d');
        var c = { cv: cv, g: g, w: 1, h: 1, dpr: 1, s: 1, ox: 0, oy: 0, vw: o.vw || 0, vh: o.vh || 0 };
        function fit() {
          var r = cv.getBoundingClientRect(); c.w = Math.max(1, r.width); c.h = Math.max(1, r.height); c.dpr = Math.min(2, window.devicePixelRatio || 1);
          cv.width = Math.round(c.w * c.dpr); cv.height = Math.round(c.h * c.dpr);
          if (c.vw) { c.s = Math.min(c.w / c.vw, c.h / c.vh); c.ox = (c.w - c.vw * c.s) / 2; c.oy = (c.h - c.vh * c.s) / 2; }
          if (o.onResize) o.onResize(c);
        }
        fit(); var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) { ro.observe(P); R.offs.push(function () { ro.disconnect(); }); }
        c.fit = fit;
        c.begin = function (clear) { g.setTransform(c.dpr, 0, 0, c.dpr, 0, 0); if (clear !== false) g.clearRect(0, 0, c.w, c.h); if (c.vw) { g.translate(c.ox, c.oy); g.scale(c.s, c.s); } return g; };
        c.pt = function (e) { var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return c.vw ? { x: (x - c.ox) / c.s, y: (y - c.oy) / c.s } : { x: x, y: y }; };
        return c;
      },
      // Floating touch joystick for arena games: touch the left part of the panel and drag. Returns { x, y, on }.
      stick: function (P, o) {
        o = o || {}; var s = { x: 0, y: 0, on: false }, base = null, knob = null, ox = 0, oy = 0, pid = null, R0 = o.radius || 46;
        function show(x, y) { if (!base) { base = el('div', 'position:absolute; width:' + R0 * 2 + 'px; height:' + R0 * 2 + 'px; margin:-' + R0 + 'px 0 0 -' + R0 + 'px; border-radius:50%; background:rgba(255,255,255,0.12); border:2px solid rgba(255,255,255,0.35); pointer-events:none; z-index:30;', P); knob = el('div', 'position:absolute; left:50%; top:50%; width:44%; height:44%; margin:-22% 0 0 -22%; border-radius:50%; background:rgba(255,255,255,0.55); box-shadow:0 4px 10px rgba(0,0,0,0.3);', base); } base.style.left = x + 'px'; base.style.top = y + 'px'; base.style.display = 'block'; }
        api.on(P, 'pointerdown', function (e) { if (e.pointerType === 'mouse' && !o.mouse) return; var r = P.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (o.area && !o.area(x / r.width, y / r.height)) return; pid = e.pointerId; ox = x; oy = y; s.on = true; s.x = 0; s.y = 0; show(x, y); });
        api.on(window, 'pointermove', function (e) { if (e.pointerId !== pid) return; var r = P.getBoundingClientRect(), dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy, m = Math.hypot(dx, dy), k = m > R0 ? R0 / m : 1; s.x = dx * k / R0; s.y = dy * k / R0; if (knob) knob.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px)'; });
        var up = function (e) { if (e.pointerId !== pid) return; pid = null; s.on = false; s.x = 0; s.y = 0; if (base) base.style.display = 'none'; if (knob) knob.style.transform = ''; };
        api.on(window, 'pointerup', up); api.on(window, 'pointercancel', up);
        return s;
      },
      // Glossy 3D objects as canvas sprites (BURP.obj.sprites): { id: canvas } filling in asynchronously; {} when the 3D
      // engine is not on the page. Games draw the sprite if it is there and their vector fallback otherwise.
      sprites: function (ids, size, o) { return window.BURP && BURP.obj && BURP.obj.sprites ? BURP.obj.sprites(ids, size || 192, o) : {}; },
      // Native brand spots. A.spot(i) is the game's i-th designed spot (0..2) or null when it is switched off for this
      // game. A.spotPaint(g, i, box) draws its current text into box on a canvas (fit, short name, name/caption cycle,
      // material); A.spotEl(i, el, o) keeps a DOM element's text in sync. Unbranded levels show the house mark on spots
      // that keep one, or nothing. Games declare how many designed spots they paint with `spots: n` in their spec.
      spots: SP,
      spot: function (i) { var s = SP && SP.spots[i]; return s && !s.frame ? s : null; },
      spotPaint: function (g2, i, box) { var s = api.spot(i); return s ? BURP.spots.paint(g2, s, box) : false; },
      spotEl: function (i, node, o) { var s = api.spot(i); if (!s || !node) { if (node) node.textContent = ''; return function () {}; } var stop = BURP.spots.bind(node, s, o); R.offs.push(stop); return stop; },
      theme: { candy: CANDY, ink: CANDY_INK },
    };
    if (!spec) { host.innerHTML = ''; skeleton(host, id); return; }
    try {
      cur = within(id, spec.mount)(host, api) || {};
      // Games that have not painted their designed spots yet get one native print on the board itself: a faint
      // watermark line near the bottom edge, blended into the surface (visible on phones, where there is no plate).
      if (!spec.spots && SP && SP.spots && SP.spots[0] && BURP.spots && BURP.spots.bind && !opts.noSpotMark) { if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; var wm = el('div', 'position:absolute; left:8%; right:8%; bottom:1.4%; z-index:4; text-align:center; pointer-events:none; white-space:nowrap; overflow:hidden; font:800 max(9px, 2.1cqw)/1 Outfit, system-ui, sans-serif; letter-spacing:0.24em; text-transform:uppercase; color:rgba(255,255,255,0.2); mix-blend-mode:overlay;', host); R.offs.push(BURP.spots.bind(wm, SP.spots[0], { fit: true })); }
    }
    catch (e) { console.error('BURP game ' + id + ' failed to mount', e); host.innerHTML = ''; el('div', 'height:100%; display:flex; align-items:center; justify-content:center; font:700 15px/1.4 ' + BODY + '; color:#FF6B6B; text-align:center; padding:20px;', host, 'Something went wrong starting this level. Try again.'); }
  }
  start();
  return {
    restart: function () { start(); }, play: function (level) { start(level); },
    undo: function () { if (cur && cur.undo) cur.undo(); }, canUndo: function () { return !!(cur && cur.undo); },
    receive: function (msg, from) { if (cur && cur.onNet) cur.onNet(msg, from); },
    call: function (name, a, b) { if (cur && typeof cur[name] === 'function') return cur[name](a, b); },
    destroy: function () { cleanup(); host.innerHTML = ''; },
    get level() { return api ? api.level : opts.level; }, get api() { return api; },
    spots: function () { return api ? api.spots : null; },
  };
}

BURP.kit = {
  el: el, rgb: rgb, shade: shade, alpha: alpha, gloss: gloss, GSH: GSH, marble: marble, MSH: MSH, rng: rng, shuffle: shuffle,
  anim: anim, bump: bump, shake: shake, floatText: floatText, panel: panel, tone: tone, SFX: SFX, voice: voice, hiss: hiss,
  pent: pent, vary: vary, juice: juice, bestAll: bestAll, saveBest: saveBest, FONT: FONT, BODY: BODY,
  CANDY: CANDY, CANDY_INK: CANDY_INK, clamp: clamp, lerp: lerp, lv: lv, hashStr: hashStr, ticker: ticker,
  rrect: rrect, ballFill: ballFill, slabFill: slabFill, px: px, bus: bus, route: route, cur: function () { return GAME_NOW; },
};
BURP.games = BURP.games || {};
BURP.games.def = def;
BURP.games.mount = mount;
BURP.games.has = function (id) { return !!DEFS[id]; };
BURP.games.spec = function (id) { return DEFS[id] || null; };
BURP.games.ids = function () { return Object.keys(DEFS); };
BURP.games.goal = function (id, n) { var s = DEFS[id]; if (!s) return ''; var info = lv(design(n, s)); try { return s.goal ? s.goal(info.n, s.levels ? s.levels(info.n, info) : {}) : ''; } catch (e) { return ''; } };
BURP.games.levelParams = function (id, n) { var s = DEFS[id], info = lv(design(n, s)); return s && s.levels ? s.levels(info.n, info) : {}; };
BURP.games.audioContext = function (c) { AC = c; BUS = null; };
BURP.levels = LEVELS;
window.dispatchEvent(new Event('burp-kit-ready'));
})();
