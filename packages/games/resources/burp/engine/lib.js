/* =====================================================================================================
 * burp/engine/lib.js — shared building blocks for Burp games (loaded after kit.js, before the game files).
 *
 *   BURP.lib.turns(A, P, cfg)          two-player turn engine: vs bot, pass and play, online rooms (moves synced)
 *   BURP.lib.bestMove(state, me, depth, cfg, rnd)   alpha-beta minimax with random tie-breaks
 *   BURP.lib.darkPanel(root, extra)    the dark glossy stage most new games use (the legacy games keep theirs)
 *   BURP.lib.pill(P)                   a status pill on top of a panel: pill.set(text, colour)
 *   BURP.lib.botMistake(level)         chance that a bot plays a random move (high on early levels)
 * The turn engine keeps the game logic pure: cfg.init / moves / apply / winner / evaluate never touch the DOM, so the
 * same rules run the bot search, the online sync and the screen.
 * ===================================================================================================== */
(function () {
var BURP = window.BURP; if (!BURP || !BURP.kit) { console.error('lib.js needs kit.js'); return; }
if (BURP.lib) return;
var K = BURP.kit, el = K.el;

function isLight() { try { return document.documentElement.dataset.theme === 'light'; } catch (e) { return false; } }
// A fine film grain, made once on a canvas (no image files): white and black specks at a few percent alpha.
var GRAIN = null;
function grain() {
  if (GRAIN !== null) return GRAIN;
  try {
    var c = document.createElement('canvas'); c.width = c.height = 96; var g = c.getContext('2d'), d = g.createImageData(96, 96), r = 7;
    for (var i = 0; i < d.data.length; i += 4) { r = (r * 16807) % 2147483647; var v = (r >> 3) & 1 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = (r >> 9) % 13; }
    g.putImageData(d, 0, 0); GRAIN = 'url(' + c.toDataURL() + ') repeat, ';
  } catch (e) { GRAIN = ''; }
  return GRAIN;
}
// The stage of the new games: a lacquered deep-navy table under a soft top spotlight, with film grain, a floor
// falloff and a vignette (dark theme), or the same stage on a white rim (light theme).
function darkPanel(root, extra) {
  // Game stages stay dark in both themes: glossy pieces, glows and white type are tuned for a deep navy stage.
  // In the light theme the stage gets a soft white rim so it sits on the white page like a screen.
  var lt = isLight();
  return el('div', 'position:relative; width:100%; height:100%; box-sizing:border-box; container-type:inline-size; overflow:hidden; border-radius:26px; background:' + grain() + 'radial-gradient(70% 46% at 50% -8%, rgba(160,200,255,0.24), rgba(160,200,255,0) 72%), radial-gradient(140% 70% at 50% 118%, rgba(0,0,0,0.55), rgba(0,0,0,0) 62%), radial-gradient(120% 90% at 30% 0%, #203A5E 0%, #12223C 55%, #091222 100%); border:1px solid ' + (lt ? 'rgba(255,255,255,0.9)' : 'rgba(126,176,255,0.2)') + '; box-shadow:inset 0 1px 0 rgba(255,255,255,0.12), inset 0 0 0 1px rgba(255,255,255,0.03), inset 0 0 80px rgba(0,0,0,0.38)' + (lt ? ', 0 0 0 4px #FFFFFF' : '') + ', 0 30px 60px -34px rgba(0,0,0,' + (lt ? '0.45' : '0.9') + '); color:#FFFFFF;' + (extra || ''), root);
}

function pill(P, o) {
  o = o || {};
  var p = el('div', 'position:absolute; left:50%; top:' + (o.top || '3%') + '; transform:translateX(-50%); z-index:25; height:30px; display:flex; align-items:center; gap:8px; padding:0 14px; border-radius:999px; background:rgba(10,10,12,0.78); border:1px solid rgba(255,255,255,0.12); font:800 12.5px/1 ' + K.BODY + '; color:#FFFFFF; white-space:nowrap; pointer-events:none; transition:background .2s ease, color .2s ease;', P);
  var dot = el('i', 'width:9px; height:9px; border-radius:50%; background:#FFC93C; box-shadow:0 0 10px #FFC93C;', p), t = el('span', '', p);
  return { el: p, set: function (text, color) { t.textContent = text; dot.style.background = color || '#FFC93C'; dot.style.boxShadow = '0 0 10px ' + (color || '#FFC93C'); }, hide: function (h) { p.style.display = h ? 'none' : 'flex'; } };
}
function botMistake(level) { return Math.max(0.02, 0.4 * (1 - (level - 1) / 70)); }

// A designed brand spot on a canvas: an optional plate under the text (o.plate 'steel' | 'brass' | 'glass' | 'none',
// by default chosen from the spot's material) with spot i painted into it. o.box overrides the paint box options.
// Draws nothing and returns false when spot i is off or has no text on this level.
function plate(A, g, i, x, y, w, h, o) {
  o = o || {}; var sp = A.spot ? A.spot(i) : null; if (!sp || !(w > 4 && h > 4) || !BURP.spots) return false;
  var lab = BURP.spots.label(sp, null, o.house); if (!lab || !lab.text) return false;
  var kind = o.plate || ({ emboss: 'steel', engrave: 'brass', neon: 'glass' })[sp.mat] || 'none', r = o.r == null ? Math.min(h * 0.34, 10) : o.r, pad = h * 0.2;
  if (kind !== 'none') {
    var C = { steel: ['#EEF1FA', '#A9B1CC'], brass: ['#F0CD84', '#A87532'], glass: ['#1B2742', '#0B1222'] }[kind] || ['#EEF1FA', '#A9B1CC'];
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.32)'; K.rrect(g, x, y + Math.max(1, h * 0.1), w, h, r); g.fill();
    var gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, C[0]); gr.addColorStop(1, C[1]); g.fillStyle = gr; K.rrect(g, x, y, w, h, r); g.fill();
    g.strokeStyle = kind === 'glass' ? 'rgba(124,244,255,0.35)' : 'rgba(255,255,255,0.6)'; g.lineWidth = 1; K.rrect(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.stroke();
    if (w > h * 4 && kind !== 'glass') { pad = h * 0.75; [x + h * 0.42, x + w - h * 0.42].forEach(function (sx) { K.ballFill(g, sx, y + h / 2, Math.max(1, h * 0.11), kind === 'brass' ? '#C99A50' : '#BCC4DC', { shadow: false }); }); }
    g.restore();
  }
  var box = { x: x + pad, y: y, w: Math.max(4, w - pad * 2), h: h, ink: o.ink || (kind === 'steel' ? 'rgba(24,28,58,0.9)' : kind === 'brass' ? 'rgba(66,36,8,0.92)' : kind === 'glass' ? '#8CF6FF' : 'rgba(255,255,255,0.6)'), upper: true, track: 0.14, k: 0.54 };
  if (kind === 'glass') box.mat = 'neon';
  if (o.house != null) box.house = o.house;
  if (o.box) Object.keys(o.box).forEach(function (k) { box[k] = o.box[k]; });
  return A.spotPaint(g, i, box);
}
// The DOM version for boards built from elements: a plate element (absolute, placed with css) whose text follows
// spot i. Returns null and adds nothing when the spot is off or has no text on this level.
function plateEl(A, i, parent, css, o) {
  o = o || {}; var sp = A.spot ? A.spot(i) : null; if (!sp || !BURP.spots || !parent) return null;
  var lab = BURP.spots.label(sp, null, o.house); if (!lab || !lab.text) return null;
  var kind = o.plate || ({ emboss: 'steel', engrave: 'brass', neon: 'glass' })[sp.mat] || 'none';
  var bg = { steel: 'linear-gradient(180deg, #F1F4FB, #AEB6D0)', brass: 'linear-gradient(180deg, #F2D08A, #A87532)', glass: 'linear-gradient(180deg, #1B2742, #0B1222)', none: 'transparent' }[kind];
  var ink = o.ink || { steel: '#1A1E3E', brass: '#432407', glass: '#8CF6FF', none: 'rgba(255,255,255,0.62)' }[kind];
  var glow = o.shadow || { steel: '0 1px 0 rgba(255,255,255,0.75)', brass: '0 1px 0 rgba(255,236,190,0.6)', glass: '0 0 8px #8CF6FF', none: 'none' }[kind];
  var p = el('div', 'position:absolute; z-index:3; display:flex; align-items:center; justify-content:center; box-sizing:border-box; padding:0 14px; border-radius:7px; background:' + bg + '; box-shadow:' + (kind === 'none' ? 'none' : 'inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -1px 0 rgba(0,0,0,0.25), 0 2px 0 rgba(0,0,0,0.3), 0 6px 10px -6px rgba(0,0,0,0.6)') + '; pointer-events:none; overflow:hidden;' + (css || ''), parent);
  if (kind === 'steel' || kind === 'brass') ['left:5px', 'right:5px'].forEach(function (side) { el('span', 'position:absolute; top:50%; ' + side + '; width:4px; height:4px; margin-top:-2px; border-radius:50%; background:radial-gradient(circle at 35% 35%, #FFFFFF, ' + (kind === 'brass' ? '#8A5A20' : '#7D86A6') + ');', p); });
  var t = el('span', 'display:block; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:clip; font:800 ' + (o.size || 10.5) + 'px/1 ' + (o.font || "'Outfit', system-ui, sans-serif") + '; letter-spacing:' + (o.track == null ? 0.16 : o.track) + 'em; text-transform:uppercase; color:' + ink + '; text-shadow:' + glow + ';', p);
  A.spotEl(i, t, { fit: true });
  // keep the mark inside its plate: shrink the type until it fits (the label changes every few seconds)
  var base = o.size || 10.5, seen = false, iv = setInterval(fit, 350);
  function fit() { if (!t.isConnected) { if (seen) clearInterval(iv); return; } seen = true; var fs = base; t.style.fontSize = fs + 'px'; while (fs > (o.min || 5.5) && t.scrollWidth > t.clientWidth + 1) { fs -= 0.5; t.style.fontSize = fs + 'px'; } }
  requestAnimationFrame(fit);
  return p;
}

// ── minimax with alpha-beta. cfg: moves(s), apply(s, m), winner(s) → null | 0 | 1 | 'draw', evaluate(s, p), current(s)
function search(s, depth, alpha, beta, me, cfg, deadline) {
  var w = cfg.winner(s);
  if (w != null) return w === 'draw' ? 0 : (w === me ? 100000 + depth : -100000 - depth);
  if (depth === 0 || Date.now() > deadline) return cfg.evaluate(s, me);
  var ms = cfg.moves(s); if (!ms.length) return cfg.evaluate(s, me);
  var maxing = cfg.current(s) === me, best = maxing ? -Infinity : Infinity;
  for (var i = 0; i < ms.length; i++) {
    var v = search(cfg.apply(s, ms[i]), depth - 1, alpha, beta, me, cfg, deadline);
    if (maxing) { if (v > best) best = v; if (best > alpha) alpha = best; } else { if (v < best) best = v; if (best < beta) beta = best; }
    if (beta <= alpha) break;
  }
  return best;
}
function bestMove(s, me, depth, cfg, rnd) {
  rnd = rnd || Math.random; var ms = cfg.moves(s); if (!ms.length) return null;
  if (cfg.order) ms = cfg.order(s, ms);
  var deadline = Date.now() + (cfg.budgetMs || 650), best = -Infinity, pick = [];
  for (var i = 0; i < ms.length; i++) {
    var v = search(cfg.apply(s, ms[i]), depth - 1, -Infinity, Infinity, me, cfg, deadline);
    if (v > best + 1e-9) { best = v; pick = [ms[i]]; } else if (Math.abs(v - best) <= 1e-9) pick.push(ms[i]);
  }
  return pick[Math.floor(rnd() * pick.length)] || ms[0];
}

// ── the turn engine (2 to 4 seats)
// cfg: init(rnd) → state, current(s) → seat, moves(s), apply(s, move) → new state (pure, deterministic: dice and shots
//      come from the state's own seeded rng so every peer computes the same result), winner(s) → seat | 'draw' | null,
//      evaluate(s, seat), render(s, ctx), depth(level), bot(s, seat, level, rnd) → move, seats (default 2),
//      names, colors, onMove(s, move, ctx), onEnd(s, winner, ctx) → { score, detail, stars }, stats(s, winner, mySeat),
//      thinkMs, noBot (pass-and-play only), expectMoves, same(a, b), pill
// Modes: 'bot' (seat 0 is you, the rest are bots), 'local' (everyone on this device), 'online' (one seat per peer in
// room order; leftover seats are bots run by the host, whose moves are broadcast like any other move).
function turns(A, P, cfg) {
  var mode = A.mode === 'online' && A.net ? 'online' : A.mode === 'local' ? 'local' : 'bot';
  if (cfg.noBot && mode === 'bot') mode = 'local';
  var seats = cfg.seats || 2, humans = mode === 'online' ? Math.max(1, Math.min(seats, (A.players || []).length || 2)) : mode === 'local' ? seats : 1;
  var mySeat = mode === 'online' ? A.seat : 0, s = cfg.init(A.rnd), n = 0, busy = false, over = false, hist = [];
  var names = cfg.names || ['Player 1', 'Player 2', 'Player 3', 'Player 4'], colors = cfg.colors || ['#FFC93C', '#22D3EE', '#FF4FB0', '#7CFFB2'];
  function isBot(p) { return mode === 'bot' ? p !== 0 : mode === 'online' ? p >= humans : false; }
  function host() { return mode !== 'online' || !A.net.isHost || A.net.isHost(); }
  function who(p) {
    if (mode === 'bot') return p === 0 ? 'You' : seats > 2 ? 'Bot ' + p : 'Bot';
    if (mode === 'online') return p === mySeat ? 'You' : p >= humans ? 'Bot ' + p : ((A.players[p] && A.players[p].name) || names[p]);
    return names[p];
  }
  var status = pill(P, cfg.pill);
  function say() {
    if (over) return; var c = cfg.current(s);
    if (isBot(c)) status.set(who(c) + ' is thinking…', colors[c]);
    else if (mode === 'local') status.set(names[c] + '\'s turn', colors[c]);
    else if (c === mySeat) status.set('Your turn' + (cfg.youAre ? ' · ' + cfg.youAre : ''), colors[c]);
    else status.set('Waiting for ' + who(c) + '…', colors[c]);
  }
  function mine() { if (over || busy) return false; var c = cfg.current(s); if (isBot(c)) return false; return mode === 'local' || c === mySeat; }
  function ctx() { return { mode: mode, mySeat: mySeat, mine: mine(), current: cfg.current(s), who: who, n: n, last: hist[hist.length - 1] || null, seats: seats, isBot: isBot }; }
  function draw() { cfg.render(s, ctx()); say(); }
  function finish() {
    var w = cfg.winner(s); if (w == null) return false; over = true;
    var me = mySeat, won = w !== 'draw' && (mode === 'local' ? true : w === me);
    var r = cfg.onEnd ? (cfg.onEnd(s, w, ctx()) || {}) : {};
    if (cfg.stats) try { cfg.stats(s, w, me); } catch (e) {}
    var detail = r.detail || (w === 'draw' ? 'A draw. So close.' : mode === 'local' ? names[w] + ' wins!' : won ? 'You win!' : who(w) + ' wins this one.');
    status.set(w === 'draw' ? 'Draw' : (mode === 'local' ? names[w] : who(w)) + ' won', w === 'draw' ? '#A1A1AA' : colors[w]);
    if (won && mode !== 'local') A.stat('wins', 1, 'add');
    A.end(won, Object.assign({ score: r.score != null ? r.score : (won ? 1 : 0), detail: detail, stars: r.stars }, r.extra || {}));
    return true;
  }
  function apply(move) {
    s = cfg.apply(s, move); n++; hist.push(move);
    if (cfg.onMove) try { cfg.onMove(s, move, ctx()); } catch (e) { console.error(e); }
    draw();
    if (finish()) return;
    A.progress(Math.min(0.95, n / (cfg.expectMoves || 40)));
    if (isBot(cfg.current(s))) think();
  }
  function think() {
    if (!host()) return; // online: the host plays the bot seats and broadcasts the moves
    busy = true; say(); var seat = cfg.current(s), at = n;
    A.later(function () {
      if (over || n !== at) { busy = false; return; }
      var ms = cfg.moves(s), mv = null; if (!ms.length) { busy = false; return; }
      if (A.rnd() < botMistake(A.level) * (cfg.mistakeK == null ? 1 : cfg.mistakeK)) mv = ms[Math.floor(A.rnd() * ms.length)];
      else mv = cfg.bot ? cfg.bot(s, seat, A.level, A.rnd) : bestMove(s, seat, cfg.depth ? cfg.depth(A.level) : 3, cfg, A.rnd);
      busy = false; if (mv == null) return;
      if (mode === 'online') A.net.send('move', { n: n, move: mv });
      apply(mv);
    }, typeof cfg.thinkMs === 'function' ? cfg.thinkMs(s) : cfg.thinkMs || (380 + Math.floor(A.rnd() * 420)));
  }
  var T = {
    get state() { return s; }, get mode() { return mode; }, get seat() { return mySeat; }, get over() { return over; }, ctx: ctx, mine: mine, isBot: isBot,
    // Human input. Returns false when the move is not allowed right now (the game shakes or thuds on false).
    play: function (move) {
      if (!mine()) return false;
      var legal = cfg.legal ? cfg.legal(s, move) : cfg.moves(s).some(function (m) { return cfg.same ? cfg.same(m, move) : JSON.stringify(m) === JSON.stringify(move); });
      if (!legal) return false;
      if (mode === 'online') A.net.send('move', { n: n, move: move });
      apply(move); return true;
    },
    onNet: function (msg) { if (!msg || msg.type !== 'move' || mode !== 'online') return; var d = msg.data; if (!d || d.n !== n) return; apply(d.move); },
    redraw: draw,
    undo: function () {
      if (mode === 'online' || over || busy || !hist.length) return;
      var back = mode === 'bot' ? Math.min(hist.length, seats) : 1, h = hist.slice(0, hist.length - back);
      s = cfg.init(K.rng(A.seed)); n = 0; hist = []; h.forEach(function (m) { s = cfg.apply(s, m); n++; hist.push(m); }); draw();
      if (isBot(cfg.current(s))) think();
    },
    // End the game for a reason outside the rules (a clock ran out, a player resigned): w = the winner seat or 'draw'.
    forfeit: function (w) { if (over) return; s = Object.assign({}, s, { flag: w }); draw(); if (!finish()) { over = true; A.end(mode === 'local' || w === mySeat, { score: 0, detail: 'Game over' }); } },
  };
  draw();
  if (isBot(cfg.current(s))) think();
  A.T = T; // exposed for tests (tests/net.html compares both peers' states)
  return T;
}

// ── seeded dice inside a state: d(s, sides) returns 1..sides and advances s.r (keep r in the state you return)
function roll(st, sides) { var x = (st.r = (Math.imul(st.r ^ (st.r >>> 15), 2246822507) + 0x9E3779B9) >>> 0); x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0; return 1 + ((x ^ (x >>> 16)) >>> 0) % sides; }

// ── live multiplayer: each peer owns its avatar and broadcasts its state ~12 times a second; the others draw it.
// const net = L.live(A, { hz: 12 }); net.send(myState); net.peers() → [{ id, st, age }]; net.event(type, data); onEvent
function live(A, o) {
  o = o || {}; var on = A.mode === 'online' && A.net, peers = {}, last = 0, gap = 1000 / (o.hz || 12), evs = [];
  return {
    on: !!on,
    send: function (st, force) { if (!on) return; var t = performance.now(); if (!force && t - last < gap) return; last = t; A.net.send('state', st); },
    event: function (type, data) { if (on) A.net.send('input', { t: type, d: data }); },
    peers: function () { var t = performance.now(), out = []; Object.keys(peers).forEach(function (k) { var p = peers[k]; if (t - p.at < 4000) out.push({ id: k, st: p.st, age: t - p.at }); }); return out; },
    onEvent: function (fn) { evs.push(fn); },
    onNet: function (msg, from) { if (!msg) return; if (msg.type === 'state') peers[from] = { st: msg.data, at: performance.now() }; else if (msg.type === 'input' && msg.data) evs.forEach(function (f) { try { f(msg.data.t, msg.data.d, from); } catch (e) {} }); },
  };
}

BURP.lib = { isLight: isLight, turns: turns, roll: roll, live: live, bestMove: bestMove, darkPanel: darkPanel, pill: pill, botMistake: botMistake, plate: plate, plateEl: plateEl };
})();
