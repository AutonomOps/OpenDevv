/* Sheroo 3D · Forge archetypes B — paper, office and messages.
 * Same contract as archetypes A (see the header there and sheroo-3d-forge.js): one real object per form, dressed by
 * the row's options, hero pose at p = 0 facing +Z on y = 0, roles set for the act library or a pure P.custom(p, …, t).
 */
(function () {
  'use strict';
  var FG = window.SHEROO_FORGE = window.SHEROO_FORGE || {};
  FG.arch = FG.arch || {}; FG.groups = FG.groups || {};
  var PI = Math.PI;
  function def(n, A) { FG.arch[n] = A; }
  function has(o, n) { return o.props.indexOf(n) >= 0; }
  function addAll(g, list) { list.forEach(function (b) { g.add(b); }); return list; }
  /** Generic sign words (never question-specific). */
  var WORDS = { open: 'OPEN', sale: 'SALE', new: 'NEW', onair: 'LIVE', free: 'FREE', soon: 'SOON', beta: 'BETA', hello: 'HELLO', thanks: 'THANKS', vip: 'VIP', wow: 'WOW', yes: 'YES', go: 'GO', hot: 'HOT', deal: 'DEAL', gift: 'GIFT', win: 'WIN', join: 'JOIN', try: 'TRY', top: 'TOP', best: 'BEST', now: 'NOW', off: '-50%', promo: 'PROMO', ship: 'SHIP', done: 'DONE', faq: 'FAQ', help: 'HELP', info: 'INFO', news: 'NEWS', team: 'TEAM' };
  function word(o) { for (var k in WORDS) if (o.w[k] || o.face === k) return WORDS[k]; return null; }   // 'news' and 'team' are also face names

  def('paper', { tags: 'paper document office', forms: {
    // A page on the desk. +stamp stamps it, +pen or +pencil signs it, +mag reads it; otherwise badges pop above it.
    sheet: { fit: [0.5, 0.1, 0.86], act: 'pop', tags: 'document page report file letter', b: function (c, o, P) {
      var paper = c.G('paper', [c.B(0.62, 0.8, 0.012, 0.012, 'p', null, null, 'sheet'), c.face(o.face || 'lines', 0.56, 0.74, [0, 0, 0.0075], null, true, 'print')], [0, 0.012, 0], [-PI / 2, 0, 0.1]);
      var g = c.G('desk', [c.B(0.78, 0.008, 0.96, 0.02, o.sig ? 'sig' : 'b', [0.02, -0.004, -0.02], [0, 0.1, 0], 'deskPad'), c.B(0.62, 0.01, 0.8, 0.012, 'cream', [0.04, 0.005, -0.03], [0, 0.16, 0], 'sheetBelow'), paper]);
      if (has(o, 'stamp')) {
        var st = c.part('stamp', [0.12, 0.13, 0.16], null, 1.5), inkM = o.sig ? 'sig' : 'r';
        var mk = c.G('imprint', [c.O(0.085, 0.008, inkM, [0, 0, 0], [PI / 2, 0, 0], 'imprintRing'), c.X(c.sym('check'), 0.09, 0.004, inkM, [0, 0, 0], [-PI / 2, 0, 0], 'imprintMark')], [0.12, 0.022, 0.16]);
        g.add(mk); g.add(st); P.tool = st; P.toolDrop = 0.11; P.mark = mk; P.hitAt = [0.12, 0.05, 0.16]; P.act0 = 'stamp';
      } else if (has(o, 'pen') || has(o, 'pencil')) {
        var pts = []; for (var i = 0; i <= 28; i++) { var u = i / 28; pts.push([-0.2 + u * 0.38, 0.024, 0.25 - u * 0.05 + Math.sin(u * 15) * 0.026 * (1 - u * 0.4)]); }
        var ink = c.Tb(pts, 0.006, o.sig ? 'sig' : 'ink', 'signature', 112), end = pts[pts.length - 1];
        var pen = c.part(has(o, 'pen') ? 'pen' : 'pencil', [end[0], end[1], end[2]], [0.5, 0, -0.45], 1.3);
        g.add(ink); g.add(pen); P.draw = ink; P.curve = ink.userData.curve; P.pen = pen; P.act0 = 'draw'; P.fx = [end[0], 0.1, end[2]];
      } else if (has(o, 'mag')) {
        var mg = c.part('mag', [0, 0.1, 0.05], [-PI / 2 + 0.3, 0, 0], 1.6); g.add(mg);
        P.tool = mg; P.scanA = -0.18; P.scanB = 0.18; P.act0 = 'scan'; P.fx = [0, 0.16, 0.05];
      } else if (!addAll(g, c.badges([0.18, 0.22, 0.18])).length) P.act0 = 'hop';
      P.main = g; return g;
    } },
    // Clipboard: ticks land in the boxes one by one (a cross on the last row with "cross").
    clipboard: { fit: [0.5, 0.44, 0.08], act: 'tick', tags: 'clipboard checklist audit form review', b: function (c, o, P) {
      var kids = [c.B(0.62, 0.86, 0.03, 0.04, o.w.wood ? 'wood' : 'b', null, null, 'board'), c.B(0.54, 0.72, 0.006, 0.01, 'p', [0, -0.04, 0.018], null, 'paper'),
        c.B(0.26, 0.1, 0.05, 0.03, 'chrome', [0, 0.4, 0.03], null, 'clipBody'), c.C(0.03, 0.03, 0.22, 'chrome', [0, 0.36, 0.05], [0, 0, PI / 2], 'clipRoll')], marks = [];
      if (o.face) kids.push(c.face(o.face, 0.5, 0.66, [0, -0.04, 0.0215], null, true, 'sheet'));
      else for (var i = 0; i < 4; i++) {
        var y = 0.22 - i * 0.15, bad = i === 3 && (o.w.fail || o.shape === 'cross');
        kids.push(c.B(0.07, 0.07, 0.01, 0.014, 'cream', [-0.17, y, 0.024], null, 'box'), c.B(0.26, 0.026, 0.006, 0.013, 'cream', [0.05, y + 0.012, 0.022], null, 'line'), c.B(0.18, 0.02, 0.006, 0.01, 'cream', [0.01, y - 0.022, 0.022], null, 'line'));
        var mk = c.X(bad ? 'cross' : 'check', 0.09, 0.02, bad ? 'r' : (o.sig ? 'sig' : 'gr'), [-0.165, y + 0.008, 0.036], null, 'tick'); kids.push(mk); marks.push(mk);
      }
      var dev = c.G('clipboard', kids, [0, 0.45, 0], [-0.1, 0, 0]), g = c.G('clipScene', [dev]);
      var tool = o.props.filter(function (n) { return n === 'pen' || n === 'pencil'; })[0];
      if (tool) g.add(c.part(tool, [0.37, 0.02, 0.12], [0, 0, -0.3], 1.3));
      P.marks = marks; P.main = dev; P.fx = [-0.1, 0.5, 0.1];
      if (!marks.length) { var bs = addAll(g, c.badges([0.3, 0.84, 0.1], { list: o.props.filter(function (n) { return n !== tool; }) })); P.act0 = bs.length ? 'pop' : 'hop'; }
      return g;
    } },
    // Folder: the front flap tips open and the papers lift out.
    folder: { fit: [0.5, 0.36, 0.08], act: 'open', tags: 'folder files documents archive project share', b: function (c, o, P) {
      var col = o.w.manila ? 'card' : (o.sig ? 'sig' : 'b');
      var papers = c.G('papers', [c.B(0.7, 0.5, 0.006, 0.01, 'cream', [0.02, 0.32, -0.012], [0, 0, 0.03], 'paperBack'), c.B(0.7, 0.5, 0.006, 0.01, 'p', [0, 0.34, 0], null, 'paper'), c.face(o.face || 'lines', 0.64, 0.44, [0, 0.34, 0.0035], null, true, 'paperFace')]);
      addAll(papers, c.badges([0.3, 0.66, 0.06]));
      var flap = c.G('flap', [c.B(0.82, 0.46, 0.02, 0.03, col, [0, 0.23, 0], null, 'folderFront'), c.B(0.3, 0.05, 0.004, 0.02, 'w', [0.2, 0.36, 0.011], null, 'label')], [0, 0.04, 0.016]);
      P.lid = flap; P.lidAxis = 'x'; P.lidAngle = 0.6; P.rise = papers; P.riseBy = 0.12; P.riseRest = true; P.riseSpin = 0; P.riseAt = [0, 0.66, 0.05]; P.fx = [0, 0.62, 0.05];
      return c.G('folder', [c.B(0.82, 0.56, 0.02, 0.03, col, [0, 0.3, -0.03], null, 'folderBack'), c.B(0.28, 0.08, 0.02, 0.02, col, [-0.22, 0.6, -0.03], null, 'tab'), papers, flap]);
    } },
    // Envelope: the flap swings up and back and the letter rises out (a wax seal with a #symbol).
    mail: { fit: [0.5, 0.4, 0.08], act: 'open', tags: 'envelope letter mail email newsletter invite message', b: function (c, o, P) {
      var T = c.T, col = o.sig ? 'sig' : 'b';
      var pocketS = new T.Shape(); pocketS.moveTo(-0.42, 0); pocketS.lineTo(0.42, 0); pocketS.lineTo(0.42, 0.34); pocketS.lineTo(0, 0.12); pocketS.lineTo(-0.42, 0.34); pocketS.closePath();
      var flapS = new T.Shape(); flapS.moveTo(-0.42, 0); flapS.lineTo(0.42, 0); flapS.lineTo(0, -0.3); flapS.closePath();
      var letter = c.G('letter', [c.B(0.72, 0.46, 0.006, 0.01, 'p', [0, 0.32, 0], null, 'letterSheet'), c.face(o.face || 'lines', 0.66, 0.4, [0, 0.33, 0.0035], null, true, 'letterFace')]);
      var flapKids = [c.X(flapS, 1, 0.014, col, [0, -0.15, 0], null, 'flap')];
      if (o.shape || o.w.seal) flapKids.push(c.C(0.055, 0.055, 0.02, 'r', [0, -0.25, 0.014], [PI / 2, 0, 0], 'waxSeal'), c.X(c.sym('heart'), 0.06, 0.008, 'w', [0, -0.25, 0.028], null, 'sealMark'));
      var flap = c.G('flapHinge', flapKids, [0, 0.565, 0.03]);
      P.lid = flap; P.lidAxis = 'x'; P.lidAngle = PI * 0.85; P.rise = letter; P.riseBy = 0.22; P.riseRest = true; P.riseSpin = 0; P.riseAt = [0, 0.78, 0.05]; P.fx = [0, 0.7, 0.06];
      return c.G('envelope', [c.B(0.84, 0.54, 0.02, 0.03, 'w', [0, 0.3, -0.02], null, 'envelopeBack'), letter, c.X(pocketS, 1, 0.016, col, [0, 0.2, 0.014], null, 'pocket'), flap]);
    } },
    // Open book: a page turns over and the badge (idea, star …) pops up out of it.
    openbook: { fit: [0.52, 0.18, 0.72], act: 'pop', tags: 'book read learn guide handbook knowledge', b: function (c, o, P) {
      var U = FG.util, col = o.sig ? 'sig' : 'b';
      var page = c.G('turningPage', [c.B(0.43, 0.006, 0.58, 0.008, 'p', [0.22, 0, 0], null, 'page'), c.face('lines', 0.38, 0.52, [0.22, 0.0035, 0], [-PI / 2, 0, 0], true, 'pageFace')], [0, 0.0845, 0]);
      var g = c.G('openBook', [c.B(0.98, 0.03, 0.68, 0.03, col, [0, 0.015, 0], null, 'cover'), c.B(0.45, 0.05, 0.6, 0.02, 'cream', [-0.23, 0.055, 0], null, 'pagesLeft'), c.B(0.45, 0.05, 0.6, 0.02, 'cream', [0.23, 0.055, 0], null, 'pagesRight'),
        c.face(o.face || 'book', 0.9, 0.58, [0, 0.0805, 0], [-PI / 2, 0, 0], true, 'spread'), page, c.C(0.012, 0.012, 0.6, 'a', [0, 0.06, 0], [PI / 2, 0, 0], 'spine')]);
      if (!addAll(g, c.badges([0, 0.34, 0.02], { s: 1.3 })).length) P.act0 = 'hop';
      P.custom = function (p) { page.rotation.z += PI * U.E.io(U.seg(p, 0.12, 0.42)) * (1 - U.E.io(U.seg(p, 0.84, 1))); page.position.y += 0.05 * U.bump(p, 0.12, 0.42); };
      P.main = g; return g;
    } },
    // Spiral notebook standing up; a pencil leans on it.
    notebook: { fit: [0.48, 0.42, 0.06], act: 'pop', tags: 'notebook notes journal meeting minutes', b: function (c, o, P) {
      var kids = [c.B(0.56, 0.74, 0.03, 0.03, o.sig ? 'sig' : 'b', [0, 0.42, -0.02], null, 'cover'), c.B(0.5, 0.7, 0.012, 0.02, 'p', [0.02, 0.42, 0.002], null, 'page'),
        c.face(o.face || 'lines', 0.44, 0.62, [0.03, 0.41, 0.0085], null, true, 'pageFace'), c.B(0.02, 0.74, 0.036, 0.01, 'k', [0.21, 0.42, -0.02], null, 'elastic')];
      for (var i = 0; i < 7; i++) kids.push(c.O(0.03, 0.007, 's', [-0.25, 0.72 - i * 0.1, 0], [0, PI / 2, 0], 'ring'));
      var g = c.G('notebook', kids);
      var tool = o.props.filter(function (n) { return n === 'pen' || n === 'pencil'; })[0];
      if (tool) g.add(c.part(tool, [0.36, 0.02, 0.1], [0, 0, -0.32], 1.3));
      if (!addAll(g, c.badges([0.3, 0.8, 0.1], { list: o.props.filter(function (n) { return n !== tool; }) })).length) P.act0 = 'hop';
      P.main = g; return g;
    } },
    // Sticky notes on a board, slapped on one after another.
    notes: { fit: [0.56, 0.44, 0.06], act: 'pop', tags: 'sticky notes board retro brainstorm ideas wall', b: function (c, o, P) {
      var cols = ['am', o.sig ? 'sig' : 'b', 'bl', 'gr'], n = Math.max(3, Math.min(8, o.n || 6)), per = n > 6 ? 4 : 3, kids = [c.B(1.04, 0.74, 0.03, 0.035, 's', [0, 0.44, -0.035], null, 'frame'), c.B(1, 0.7, 0.04, 0.03, o.w.cork ? 'cork' : 'w', [0, 0.44, -0.02], null, 'board')];
      for (var i = 0; i < n; i++) {
        var r = Math.floor(i / per), k = i % per, x = (k - (per - 1) / 2) * (per > 3 ? 0.23 : 0.28), y = 0.62 - r * 0.3;
        var note = c.G('note' + i, [c.B(0.2, 0.2, 0.008, 0.01, cols[(i + r) % 4], null, null, 'stickyNote'), c.B(0.13, 0.014, 0.003, 0.007, 'ink', [0, 0.02, 0.006], null, 'scribble'), c.B(0.09, 0.014, 0.003, 0.007, 'ink', [-0.02, -0.02, 0.006], null, 'scribble'), c.S(0.016, 'r', [0, 0.08, 0.012], null, 'pin')], [x, y, 0.006], [0, 0, ((i * 37) % 9 - 4) * 0.025]);
        kids.push(note); P.items.push(note);
      }
      P.fx = [0, 0.7, 0.08]; return c.G('notes', kids);
    } },
    // Desk calendar: the top page flips over the rings, then the badge (star, check, heart …) pops.
    deskcal: { fit: [0.48, 0.3, 0.14], act: 'pop', tags: 'calendar date schedule deadline day event', b: function (c, o, P) {
      var U = FG.util, col = o.sig ? 'sig' : 'b';
      var page = c.G('topPage', [c.B(0.6, 0.38, 0.004, 0.01, 'p', [0, -0.19, 0], null, 'page'), c.face(o.face || 'cal', 0.56, 0.34, [0, -0.19, 0.0025], null, true, 'pageFace')], [0, 0.44, 0.016]);
      var front = c.G('front', [c.B(0.7, 0.5, 0.02, 0.02, col, [0, 0.25, 0], null, 'frontBoard'), c.B(0.6, 0.38, 0.006, 0.01, 'p', [0, 0.25, 0.012], null, 'pageBelow'), page].concat([-0.2, -0.1, 0, 0.1, 0.2].map(function (x) { return c.O(0.022, 0.005, 's', [x, 0.45, 0.012], [0, PI / 2, 0], 'ring'); })), [0, 0, 0.12], [-0.28, 0, 0]);
      var back = c.G('back', [c.B(0.7, 0.5, 0.02, 0.02, col, [0, 0.25, 0], null, 'backBoard')], [0, 0, -0.12], [0.28, 0, 0]);
      var g = c.G('deskCalendar', [front, back]);
      if (!addAll(g, c.badges([0.3, 0.62, 0.16])).length) P.act0 = 'hop';
      P.custom = function (p) { page.rotation.x -= PI * 0.96 * U.E.io(U.seg(p, 0.1, 0.34)) * (1 - U.E.io(U.seg(p, 0.84, 1))); };
      P.main = g; return g;
    } },
    // A picture frame on a nail: it swings and settles straight.
    frame: { fit: [0.48, 0.46, 0.06], act: 'swing', tags: 'frame picture certificate award wall photo', b: function (c, o, P) {
      var mould = o.w.wood ? 'wood' : o.w.gold ? 'au' : (o.sig ? 'sig' : 'b');
      var fr = c.G('frame', [c.B(0.66, 0.5, 0.05, 0.02, mould, null, null, 'moulding'), c.B(0.56, 0.4, 0.01, 0.006, 'w', [0, 0, 0.022], null, 'mat'), c.face(o.face || 'cert', 0.5, 0.34, [0, 0, 0.0285], null, true, 'picture')], [0, -0.48, 0]);
      addAll(fr, c.badges([0.26, -0.15, 0.06], { s: 0.9 }));
      var hang = c.G('hang', [c.Tb([[-0.26, -0.24, -0.01], [0, -0.01, 0.01], [0.26, -0.24, -0.01]], 0.005, 's', 'wire', 16), fr], [0, 0.86, 0]);
      P.swing = hang; P.swAx = 'z'; P.swAmp = 0.2; P.fx = [0, 0.4, 0.06];
      return c.G('frameScene', [c.C(0.014, 0.014, 0.05, 's', [0, 0.86, -0.02], [PI / 2, 0, 0], 'nail'), hang]);
    } },
    // Scroll: rolls up, then unrolls with a bounce to show the page.
    scroll: { fit: [0.48, 0.48, 0.08], act: 'none', tags: 'scroll charter policy decree proclamation terms', b: function (c, o, P) {
      var U = FG.util, roller = function (y, nm) { return c.G(nm, [c.C(0.03, 0.03, 0.62, 'wood', [0, 0, 0], [0, 0, PI / 2], 'roller'), c.S(0.04, 'au', [-0.33, 0, 0], null, 'knob'), c.S(0.04, 'au', [0.33, 0, 0], null, 'knob')], [0, y, 0]); };
      var paper = c.G('paper', [c.B(0.56, 0.62, 0.004, 0.006, 'cream', [0, -0.31, 0], null, 'parchment'), c.face(o.face || 'cert', 0.5, 0.56, [0, -0.31, 0.0035], null, '#FBF3E2', 'writing')], [0, 0.84, 0]);
      addAll(paper, c.badges([0.18, -0.5, 0.04], { s: 0.9 }));
      var top = roller(0.84, 'topRoller'), bottom = roller(0.22, 'bottomRoller');
      P.custom = function (p, P2, K) {
        var k = p < 0.13 ? 1 - 0.85 * U.E.io(U.seg(p, 0.02, 0.12)) : 0.15 + 0.85 * U.E.back(U.seg(p, 0.16, 0.42), 1.3);
        paper.scale.y *= Math.max(0.05, k); bottom.position.y += (1 - k) * 0.62;
        K.ringAt(U.seg(p, 0.42, 0.8), 0.5); K.sparkAt(p, 0.42, [0, 0.3, 0.05]); K.haloAt(U.bump(p, 0.38, 0.86) * 0.5, [0, 0.52, 0.05]);
      };
      return c.G('scroll', [paper, top, bottom]);
    } },
    // A pile of paper: sheets drop onto the stack one by one.
    pile: { fit: [0.5, 0.16, 0.76], act: 'rain', tags: 'paperwork pile stack backlog documents load', b: function (c, o, P) {
      var n = Math.max(3, Math.min(7, o.n || 5));
      P.items.push(c.G('tray', [c.B(0.66, 0.024, 0.82, 0.012, o.sig ? 'sig' : 'b', [0, 0.012, 0], null, 'folderBoard')], [0, -0.024, 0]));
      for (var i = 0; i < n; i++) P.items.push(c.G('sheet' + i, [c.B(0.56, 0.012, 0.72, 0.01, i % 2 ? 'cream' : 'p', [0, 0.006, 0], null, 'sheet'), i === n - 1 ? c.face(o.face || 'lines', 0.5, 0.66, [0, 0.0125, 0], [-PI / 2, 0, 0], true, 'topFace') : null],
        [((i * 29) % 7 - 3) * 0.012, i * 0.016, ((i * 13) % 5 - 2) * 0.01], [0, ((i * 41) % 11 - 5) * 0.05, 0]));
      P.rainH = 0.6; P.fx = [0, n * 0.016 + 0.06, 0]; var pileG = c.G('pile', P.items.slice()); pileG.position.y = 0.024; return pileG;
    } },
    // Ticket or pass: flips once to show both sides.
    ticket: { fit: [0.5, 0.42, 0.06], act: 'flip', tags: 'ticket pass event admission entry webinar', b: function (c, o, P) {
      var g = c.G('ticket', [c.B(0.86, 0.42, 0.02, 0.05, 'w', null, null, 'ticketBody'), c.B(0.07, 0.42, 0.022, 0.035, o.sig ? 'sig' : 'b', [-0.395, 0, 0], null, 'band'), c.face(o.face || 'ticket', 0.74, 0.36, [0.03, 0, 0.0105], null, true, 'ticketFace'),
        c.B(0.86, 0.42, 0.004, 0.05, o.sig ? 'sig' : 'b', [0, 0, -0.011], null, 'ticketBack')], [0, 0.42, 0], [-0.08, 0, 0.06]);
      P.main = g; return c.G('ticketScene', [g]);
    } },
    // Lanyard badge: swings on its strap.
    lanyard: { fit: [0.48, 0.46, 0.06], act: 'swing', tags: 'badge lanyard pass staff visitor conference id', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b';
      var card = c.G('card', [c.B(0.34, 0.46, 0.02, 0.03, 'w', [0, -0.27, 0], null, 'badgeCard'), c.B(0.34, 0.1, 0.022, 0.03, col, [0, -0.09, 0], null, 'header'), c.face(o.face || 'profile', 0.28, 0.3, [0, -0.31, 0.0115], null, true, 'badgeFace'), c.B(0.08, 0.02, 0.024, 0.01, 'k', [0, -0.05, 0], null, 'slot')], [0, 0.6, 0.02]);
      P.swing = card; P.swAx = 'z'; P.swAmp = 0.25; P.fx = [0, 0.4, 0.06];
      return c.G('lanyard', [c.Tb([[-0.13, 0.94, -0.04], [-0.06, 0.68, 0.01], [0, 0.62, 0.02], [0.06, 0.68, 0.01], [0.13, 0.94, -0.04]], 0.012, col, 'strap', 40), c.B(0.05, 0.05, 0.02, 0.01, 'chrome', [0, 0.6, 0.02], null, 'clip'), card]);
    } }
  } });

  def('office', { tags: 'office workplace', forms: {
    // Ballot box: the card drops through the slot.
    ballot: { fit: [0.48, 0.36, 0.1], act: 'stamp', tags: 'ballot vote election poll survey suggestion box', b: function (c, o, P) {
      var card = c.G('ballot', [c.B(0.24, 0.3, 0.008, 0.01, 'p', null, null, 'ballotCard'), c.X(c.sym('check'), 0.08, 0.006, o.sig ? 'sig' : 'gr', [0, 0.04, 0.006], null, 'cardTick')], [0, 0.62, 0]);
      P.tool = card; P.toolDrop = 0.26; P.hitAt = [0, 0.52, 0.05]; P.fx = [0, 0.6, 0.1];
      return c.G('ballotBox', [c.B(0.6, 0.46, 0.46, 0.05, o.sig ? 'sig' : 'b', [0, 0.23, 0], null, 'box'), c.B(0.64, 0.04, 0.5, 0.02, 'w', [0, 0.48, 0], null, 'lid'), c.B(0.3, 0.012, 0.04, 0.006, 'k', [0, 0.5, 0], null, 'slot'),
        c.X(o.w.question ? 'diamond' : c.sym('check'), 0.18, 0.02, 'w', [0, 0.25, 0.235], null, 'frontMark'), card]);
    } },
    // Shredder: the page feeds in, the strips pile up in the glass bin.
    shredder: { fit: [0.48, 0.38, 0.08], act: 'none', tags: 'shredder delete purge confidential privacy retention', b: function (c, o, P) {
      var U = FG.util, strips = [];
      for (var i = 0; i < 9; i++) strips.push(c.G('strip', [c.B(0.028, 0.3, 0.006, 0.004, i % 2 ? 'p' : 'cream', [0, 0.15, 0], null, 'strip')], [-0.2 + i * 0.05, 0.02, ((i * 7) % 5 - 2) * 0.05], [((i * 5) % 3 - 1) * 0.2, 0, ((i * 3) % 5 - 2) * 0.12]));
      var sheet = c.G('sheet', [c.B(0.4, 0.5, 0.006, 0.01, 'p', [0, 0.25, 0], null, 'sheet'), c.face(o.face || 'lines', 0.36, 0.44, [0, 0.25, 0.0035], null, true, 'sheetFace')], [0, 0.56, 0]);
      var g = c.G('shredder', strips.concat([c.B(0.56, 0.4, 0.4, 0.04, 'g', [0, 0.2, 0], null, 'bin'), c.B(0.62, 0.16, 0.44, 0.04, o.sig ? 'sig' : 'b', [0, 0.48, 0], null, 'head'), c.B(0.44, 0.012, 0.03, 0.006, 'k', [0, 0.565, 0], null, 'slot'),
        c.S(0.016, c.lamp(0x3FE08F, 0.1, 2, 'led'), [0.24, 0.5, 0.222], [1, 1, 0.5], 'led'), sheet]));
      P.custom = function (p, P2, K) {
        var k = U.E.io(U.seg(p, 0.12, 0.46));
        if (p < 0.86) { sheet.position.y -= 0.5 * k; sheet.visible = sheet.visible && k < 0.99; } else sheet.scale.multiplyScalar(Math.max(0.01, U.E.back(U.seg(p, 0.86, 1), 1.6)));
        var s = p < 0.1 ? 1 - 0.8 * U.seg(p, 0, 0.1) : 0.2 + 0.8 * U.seg(p, 0.14, 0.5); strips.forEach(function (st) { st.scale.y *= s; });
        P2.lamps.forEach(function (L) { L.m.emissiveIntensity = L.k0 + (L.k1 - L.k0) * U.bump(p, 0.1, 0.5); });
        K.puffAt(p, 0.3); K.ringAt(U.seg(p, 0.46, 0.8), 0.55); K.haloAt(U.bump(p, 0.44, 0.84) * 0.35, [0, 0.4, 0.2]);
      };
      return g;
    } },
    // Hand bell: rings with a damped swing (school bell, last call, kick-off).
    handbell: { fit: [0.46, 0.42, 0.08], act: 'swing', tags: 'bell ring school class call kickoff start', b: function (c, o, P) {
      var bell = c.G('bell', [c.L([0.001, 0.42, 0.06, 0.42, 0.1, 0.38, 0.13, 0.28, 0.17, 0.12, 0.24, 0.02, 0.255, 0], o.w.silver ? 'chrome' : 'au', [0, 0, 0], 'bellBody', 56), c.O(0.25, 0.012, o.w.silver ? 'chrome' : 'au', [0, 0.004, 0], [PI / 2, 0, 0], 'lip'),
        c.S(0.045, 'k', [0, 0.04, 0], null, 'clapper'), c.C(0.05, 0.06, 0.05, 'k', [0, 0.45, 0], null, 'collar'), c.Ca(0.045, 0.18, o.w.wood || !o.sig ? 'wood' : 'sig', [0, 0.6, 0], null, 'handle')], [0, -0.78, 0]);
      var piv = c.G('pivot', [bell], [0, 0.84, 0]);
      P.swing = piv; P.swAx = 'z'; P.swAmp = 0.42; P.fx = [0, 0.3, 0.1];
      return c.G('handbell', [piv]);
    } },
    // Hanging shop sign on a bracket: a symbol, or a generic word (OPEN, SALE, NEW …).
    hangsign: { fit: [0.5, 0.46, 0.06], act: 'swing', tags: 'sign shop open store announcement', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', wd = word(o), content = wd ? c.lbl(wd, 0.44, 0.16, c.pal.acc, [0, -0.3, 0.024], 'signWord', 96) : c.X(c.sym('star'), 0.18, 0.02, col, [0, -0.3, 0.028], null, 'signMark');
      var sign = c.G('sign', [c.Tb([[-0.2, 0, 0], [-0.2, -0.13, 0]], 0.005, 's', 'chain', 4), c.Tb([[0.2, 0, 0], [0.2, -0.13, 0]], 0.005, 's', 'chain', 4), c.B(0.56, 0.34, 0.03, 0.04, col, [0, -0.3, 0], null, 'board'), c.B(0.5, 0.28, 0.006, 0.03, 'w', [0, -0.3, 0.017], null, 'panel'), content], [0.04, 0.85, 0]);
      P.swing = sign; P.swAx = 'x'; P.swAmp = 0.35; P.fx = [0.04, 0.55, 0.08];
      return c.G('hangSign', [c.C(0.1, 0.12, 0.04, 'k', [-0.42, 0.02, 0], null, 'base'), c.C(0.022, 0.026, 0.9, 'k', [-0.42, 0.47, 0], null, 'post'), c.C(0.014, 0.014, 0.7, 'k', [-0.08, 0.86, 0], [0, 0, PI / 2], 'arm'), sign]);
    } },
    // Flag on a pole: the cloth waves (vertex sines, pure function of t and p); a gust at the beat.
    flag: { fit: [0.48, 0.46, 0.06], act: 'none', tags: 'flag milestone goal finish line summit', b: function (c, o, P) {
      var U = FG.util, T = c.T, kind = o.w.finish ? 'checker' : (o.face || 'star');
      var cloth = c.face(kind, 0.5, 0.32, [-0.24, 0.74, 0], null, kind === 'checker' ? true : c.pal.body, 'cloth');
      var geo = new T.PlaneGeometry(0.5, 0.32, 20, 8); geo.translate(0.25, 0, 0); cloth.geometry.dispose(); cloth.geometry = geo; cloth.material.side = T.DoubleSide;
      var pos = geo.attributes.position, base = pos.array.slice();
      P.custom = function (p, P2, K, t) {
        var gust = 0.35 + 0.65 * U.bump(p, 0.16, 0.72), ph = (t || 0) * 5 + p * 14;
        for (var i = 0; i < pos.count; i++) { var x = base[i * 3], y = base[i * 3 + 1], k = x / 0.5; pos.array[i * 3 + 2] = Math.sin(x * 14 - ph + y * 3) * 0.036 * k * gust; pos.array[i * 3 + 1] = y - k * k * 0.03 * (1 - gust); }
        pos.needsUpdate = true; geo.computeVertexNormals();
        K.haloAt(U.bump(p, 0.3, 0.8) * 0.4, [0, 0.78, 0.05]); K.sparkAt(p, 0.36, [0.1, 0.8, 0.05]); K.ringAt(U.seg(p, 0.36, 0.8), 0.5);
      };
      return c.G('flag', [c.L([0, 0, 0.12, 0, 0.12, 0.02, 0.06, 0.05, 0.03, 0.06, 0, 0.06], 'k', [-0.24, 0, 0], 'base', 32), c.C(0.014, 0.016, 0.9, 's', [-0.24, 0.47, 0], null, 'pole'), c.S(0.026, 'au', [-0.24, 0.93, 0], null, 'finial'), cloth]);
    } }
  } });

  def('message', { tags: 'message communication send', forms: {
    // Paper plane: flies a loop and lands back where it started, drawing its trail.
    plane: { fit: [0.52, 0.44, 0.1], act: 'none', tags: 'paper plane send message memo email deliver', b: function (c, o, P) {
      var U = FG.util, T = c.T;
      // A tighter loop (70 % of the first version) so the framing can come in close on the plane.
      var loop = [[-0.3, 0.3, 0.1], [0.05, 0.64, -0.1], [0.36, 0.52, 0.05], [0.12, 0.28, 0.2], [-0.16, 0.42, 0.06]].map(function (q) { return [0.03 + (q[0] - 0.03) * 0.7, 0.46 + (q[1] - 0.46) * 0.7, q[2] * 0.7]; });
      var trail = c.Tb(loop, 0.012, o.sig ? 'sig' : 'b', 'trail', 160, true), curve = trail.userData.curve;
      var half = function (side) { var s = new T.Shape(); s.moveTo(0, 0.5); s.lineTo(side * 0.32, -0.5); s.lineTo(0, -0.36); s.closePath(); return s; };
      var jet = c.G('plane', [c.G('wingL', [c.X(half(-1), 0.62, 0.01, 'p', [-0.0992, 0, 0], [PI / 2, 0, 0], 'wingLeft')], [0, 0, 0], [0, 0, 0.28]), c.G('wingR', [c.X(half(1), 0.62, 0.01, 'p', [0.0992, 0, 0], [PI / 2, 0, 0], 'wingRight')], [0, 0, 0], [0, 0, -0.28])]);
      jet.rotation.order = 'YXZ'; jet.scale.setScalar(2.1);   // a chunky plane that reads at 120 px
      var cnt = trail.geometry.index.count;
      P.custom = function (p, P2, K) {
        var k = U.E.io(U.seg(p, 0.06, 0.9)) % 1, pt = curve.getPointAt(k), tg = curve.getTangentAt(k);
        jet.position.copy(pt); jet.rotation.set(-Math.asin(Math.max(-1, Math.min(1, tg.y))), Math.atan2(tg.x, tg.z), -tg.x * 0.6);
        trail.geometry.setDrawRange(0, p < 0.06 ? cnt : Math.floor(cnt * Math.max(0.02, k) / 6) * 6);
        K.sparkAt(p, 0.9, [pt.x, pt.y, pt.z]); K.ringAt(U.seg(p, 0.9, 1), 0.4, true, [pt.x, pt.y, pt.z]); K.haloAt(U.bump(p, 0.84, 1) * 0.4, [pt.x, pt.y, pt.z]); K.shadowAt(pt.y - 0.3);
      };
      P.fx = loop[0]; return c.G('planeScene', [trail, jet]);
    } },
    // Big speech or thought bubble with a symbol or prop; it beats like a heart when it speaks up.
    speech: { fit: [0.5, 0.44, 0.06], act: 'beat', tags: 'speech bubble comment say talk feedback quote', b: function (c, o, P) {
      var col = o.sig ? 'sig' : 'b', thought = !!o.w.thought, kids = [c.X(thought ? 'cloud' : 'chat', 0.66, 0.13, col, [0, 0.46, 0], null, thought ? 'thoughtBubble' : 'speechBubble')];
      if (thought) kids.push(c.S(0.045, col, [-0.26, 0.16, 0], null, 'thoughtDot'), c.S(0.028, col, [-0.33, 0.08, 0], null, 'thoughtDot'));
      var pr = o.props[0], mid = [0, thought ? 0.47 : 0.54, 0.085];
      kids.push(pr ? c.part(pr, mid, null, 1.6) : c.X(c.sym('heart'), 0.25, 0.05, 'w', mid, null, 'bubbleMark'));
      var g = c.G('bubble', kids); P.main = g; P.fx = mid; return g;
    } }
  } });

  FG.groups.b = true;
  if (FG.tick) FG.tick();
})();
