/* opendevv-gl-tools-b.js: OpenDevv tool icons, part 2 of 2: read, edit, shell, test, web search, view image, notebook,
 * ask user, subagent and code graph ('t-<tool>', group 'tool'). Uses the parts and categories that
 * opendevv-gl-tools.js publishes on OPENDEVV_STAGE, so it loads after that file. House rules as in part 1: white / ink
 * lacquer with one category accent, signal colours keep their meaning, the rest pose at p = 0 is the hero frame and
 * p = 1 matches it, impact lands at 30-50 % of the take, deterministic in (t, p). */
(function () {
const ST = window.OPENDEVV_STAGE;
if (!ST || !ST.parts || !ST.toolCats) { console.error('opendevv-gl-tools-b.js: load opendevv-gl-stage.js and opendevv-gl-tools.js first'); return; }
const { SIG, hex } = ST;
const P = ST.parts;
const PI = Math.PI;
const FILE = 'opendevv-gl-tools-b.js';
// Gold for the best result: a lacquer gold with a little self-light so it still reads as gold at icon size.
const best = (K) => K.M.gloss(SIG.gold, { roughness: 0.18, emissive: SIG.gold, emissiveIntensity: 0.22 });
const CATS = Object.assign({}, ST.toolCats, { graph: ['Code graph', 0x6366F1] });
const f = (n) => n.toFixed(4);
// Speech bubble outline (rounded rectangle with a tail at the bottom-left, or bottom-right when flipped), for K.path.
const bubblePath = (w, h, r, flip) => { const s = flip ? -1 : 1, X = (x) => f(x * s); const L = -w / 2, R = w / 2, B = -h / 2, T = h / 2;
  return `M ${X(L + r)} ${f(B)} L ${X(L + r * 0.45)} ${f(B - h * 0.32)} L ${X(L + r + w * 0.22)} ${f(B)} L ${X(R - r)} ${f(B)} Q ${X(R)} ${f(B)} ${X(R)} ${f(B + r)} L ${X(R)} ${f(T - r)} Q ${X(R)} ${f(T)} ${X(R - r)} ${f(T)} L ${X(L + r)} ${f(T)} Q ${X(L)} ${f(T)} ${X(L)} ${f(T - r)} L ${X(L)} ${f(B + r)} Q ${X(L)} ${f(B)} ${X(L + r)} ${f(B)} Z`; };

/* ───────────── builders: (S) → update(t, p, v) ───────────── */
const B = {};
// read: a reading glass works down the page line by line; the lines it has read turn blue
B.read = (S) => { const { K, obj, fx, T } = S; const GREY = new T.Color(0x8E9AAE), BLUE = new T.Color(S.accent);
  const mats = [0, 1, 2, 3, 4].map(() => K.M.gloss(0x8E9AAE, { roughness: 0.35 }));
  const page = P.sheet(S, { w: 0.28, h: 0.36, lh: 0.026, rows: [0.78, 0.94, 0.62, 0.86, 0.7], lineMat: (i) => mats[i] }); page.position.set(-0.05, 0.2, 0); page.rotation.z = 0.04; obj.add(page);
  const lens = P.magnifier(S, 0.085); obj.add(lens); const R = [0.07, 0.16, 0.08];
  return (t, p) => { const { E, seg, bump, lerp } = K; const k = seg(p, 0.08, 0.4), pre = E.io(seg(p, 0.02, 0.1)), post = E.back(seg(p, 0.4, 0.52), 1.6), w = pre * (1 - post);
    const zig = Math.sin(k * PI * 4); lens.position.set(lerp(R[0], -0.06 + 0.075 * zig, w), lerp(R[1], lerp(0.31, 0.11, E.io(k)), w), R[2] + 0.03 * w); lens.rotation.z = 0.12 * zig * w; K.sq(lens, 1 - 0.1 * bump(p, 0.4, 0.5));
    mats.forEach((m, i) => { const restOn = i < 2 ? 1 : 0; const on = p < 0.08 ? restOn * (1 - E.sm(seg(p, 0.02, 0.07))) : p < 0.7 ? E.sm(seg(k, i / 5, (i + 0.8) / 5)) : lerp(1, restOn, E.sm(seg(p, 0.7, 0.95))); m.color.lerpColors(GREY, BLUE, on); });
    K.sq(page, 1 - 0.04 * bump(p, 0.4, 0.5)); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.56, 0.82), [R[0] - 0.03, R[1] + 0.05, R[2] + 0.04]); }; };
// edit: the pen rewinds the line, strikes the old text red, then writes the new line green with a spark
B.edit = (S) => { const { K, obj, fx, T } = S; const page = P.sheet(S, { w: 0.28, h: 0.36, lh: 0.024, rows: [0.7, 0.92, 0.8, 0.86, 0.62] }); page.position.set(-0.06, 0.2, 0); obj.add(page);
  const XS = -0.16, W = 0.16, XE = XS + W; const old = page.lines[2];
  const bar = (w, h, d, mat, name, x, z) => { const g = K.box(w, h, d, 0.003); g.translate(w / 2, 0, 0); return K.mesh(g, mat, name, [x, 0, z]); };
  const fresh = bar(W, 0.03, 0.008, S.m.ok, 'new-line', -0.1, 0.016), strike = bar(W + 0.02, 0.01, 0.006, K.M.emit(SIG.bad, 1.3, 0x2a0a0a), 'strike', -0.11, 0.023); page.add(fresh, strike);
  const pen = K.grp('pen', [K.mesh(new T.ConeGeometry(0.017, 0.05, 24), S.m.ink, 'nib', [0, 0.025, 0], [PI, 0, 0]), K.mesh(new T.CylinderGeometry(0.019, 0.019, 0.03, 24), S.m.chrome, 'grip', [0, 0.065, 0]),
    K.mesh(new T.CylinderGeometry(0.024, 0.024, 0.19, 28), S.m.accent, 'barrel', [0, 0.175, 0]), K.mesh(new T.SphereGeometry(0.024, 24, 16), S.m.white, 'cap', [0, 0.27, 0]), K.mesh(K.box(0.01, 0.09, 0.012, 0.004), S.m.chrome, 'clip', [0.026, 0.2, 0])]); obj.add(pen);
  return (t, p) => { const { E, seg, bump, lerp } = K; let x = XE;
    if (p >= 0.04 && p < 0.1) x = lerp(XE, XS, E.io(seg(p, 0.04, 0.1))); else if (p >= 0.1 && p < 0.24) x = lerp(XS, XE + 0.01, E.io(seg(p, 0.1, 0.24))); else if (p >= 0.24 && p < 0.3) x = lerp(XE + 0.01, XS, E.io(seg(p, 0.24, 0.3))); else if (p >= 0.3 && p < 0.42) x = lerp(XS, XE, E.out(seg(p, 0.3, 0.42)));
    const lift = 0.04 * bump(p, 0.24, 0.3) + 0.03 * bump(p, 0.42, 0.62); const writing = (p > 0.1 && p < 0.24) || (p > 0.3 && p < 0.42);
    pen.position.set(x, 0.2 + lift, 0.03 + lift); pen.rotation.set(0.4, 0, -0.55 + (writing ? 0.06 * Math.sin(p * 90) : 0));
    fresh.scale.x = p < 0.04 || p >= 0.42 ? 1 : p < 0.1 || p >= 0.3 ? Math.max(0.001, (x - XS) / W) : 0.001;
    const gone = 1 - E.in(seg(p, 0.26, 0.31)); old.visible = p >= 0.03 && p < 0.31; old.scale.y = Math.max(0.001, gone);
    strike.visible = p >= 0.1 && p < 0.31; strike.scale.set(Math.max(0.001, E.io(seg(p, 0.1, 0.24))), Math.max(0.001, gone), 1);
    S.burst(p, 0.42, [XE, 0.21, 0.05]); fx.ring.position.set(-0.06, 0.004, 0); fx.ring.at(seg(p, 0.44, 0.76)); S.glint(bump(p, 0.6, 0.86), [XE - 0.05, 0.24, 0.05]); }; };
// shell: a command types in after the prompt, the enter key goes down and the output prints, first line green
B.shell = (S) => { const { K, obj, fx, T } = S; const term = P.terminal(S, 0.42, 0.31); term.position.set(-0.03, 0.22, -0.02); obj.add(term);
  const charMat = K.M.emit(0xE6EAF2, 0.9, 0x20242e), X0 = -0.11, STEP = 0.033;
  const chars = [0, 1, 2, 3, 4].map((i) => { const c = K.mesh(K.box(0.024, 0.032, 0.008, 0.004), charMat, 'char', [X0 + i * STEP, 0.07, 0.03]); term.add(c); return c; });
  const caretMat = K.M.emit(S.accent, 1.8, 0x0a2a28); const caret = K.mesh(K.box(0.02, 0.04, 0.008, 0.003), caretMat, 'caret', [X0 + 5 * STEP, 0.07, 0.03]); term.add(caret);
  const out = [[0.26, SIG.ok], [0.18, 0x94A3B8], [0.22, 0x94A3B8]].map(([w, c], i) => { const g = K.box(w, 0.022, 0.008, 0.004); g.translate(w / 2, 0, 0); const l = K.mesh(g, K.M.emit(c, 1.1, 0x1a1f2a), 'output', [-0.175, 0.012 - i * 0.046, 0.03]); term.add(l); return l; });
  const cap = K.grp('keycap', [K.mesh(K.box(0.115, 0.036, 0.105, 0.02), S.m.white, 'keycap'), K.mesh(K.tube([[0.03, 0.02, -0.025], [0.03, 0.02, 0.012], [-0.022, 0.02, 0.012]], 0.007, 24, 8), S.m.ink, 'enter-mark'),
    K.mesh(new T.ConeGeometry(0.013, 0.026, 14), S.m.ink, 'enter-head', [-0.03, 0.02, 0.012], [0, 0, PI / 2])], [0, 0.03, 0]);
  const key = K.grp('enter-key', [K.mesh(K.box(0.13, 0.036, 0.12, 0.016), S.m.accent, 'key-base'), cap], [0.19, 0.02, 0.15]); obj.add(key);
  return (t, p, v) => { const { E, seg, bump } = K; const clear = E.in(seg(p, 0.02, 0.08));
    let typed = 0; chars.forEach((c, i) => { const a = 0.08 + i * 0.04; const k = p < 0.08 ? 1 - clear : E.back(seg(p, a, a + 0.05), 2); typed += p < 0.08 ? 1 - clear : seg(p, a, a + 0.03); c.scale.setScalar(Math.max(0.001, Math.min(1.25, k))); });
    caret.position.x = X0 + typed * STEP; caretMat.emissiveIntensity = 1.8 * (0.6 + 0.4 * Math.cos(t * PI * 2.4));
    const press = E.in(seg(p, 0.3, 0.38)) * (1 - E.out(seg(p, 0.44, 0.56))); cap.position.y = 0.03 - 0.016 * press;
    out.forEach((l, i) => { const a = 0.4 + i * 0.05; l.scale.x = Math.max(0.001, p < 0.08 ? 1 - clear : p < 0.4 ? 0 : E.out(seg(p, a, a + 0.1))); });
    K.sq(term, 1 - 0.05 * bump(p, 0.38, 0.48)); term.prompt.scale.setScalar(1 + 0.3 * bump(p, 0.38, 0.52));
    S.burst(p, 0.38, [0.19, 0.08, 0.16]); fx.ring.position.set(0.19, 0.004, 0.15); fx.ring.at(seg(p, 0.38, 0.7)); S.glint(bump(p, 0.62, 0.86), [0.08, 0.32, 0.04]);
    const q = seg(p, 0.38, 0.44); if (q > 0 && q < 1) v.shake = [0, Math.sin(q * 30) * 0.003 * (1 - q)]; }; };
// test: the tube bubbles amber while the suite runs, then turns green and the check pops
B.test = (S) => { const { K, obj, fx, T } = S; const GREEN = new T.Color(SIG.ok), AMBER = new T.Color(SIG.warn);
  const liquidMat = K.M.gloss(SIG.ok, { roughness: 0.12 });
  const tube = K.grp('test-tube', [K.mesh(K.lathe([0.001, 0, 0.03, 0.006, 0.045, 0.026, 0.052, 0.06, 0.052, 0.34, 0.062, 0.352, 0.062, 0.366, 0.05, 0.37], 48), K.M.glass(0xffffff, { opacity: 0.34 }), 'tube'),
    K.mesh(K.lathe([0.001, 0.008, 0.026, 0.012, 0.039, 0.03, 0.044, 0.06, 0.044, 0.24, 0.001, 0.242], 40), liquidMat, 'liquid'), K.mesh(new T.TorusGeometry(0.058, 0.011, 10, 40), S.m.white, 'lip', [0, 0.362, 0], [PI / 2, 0, 0])], [-0.06, 0.05, 0]);
  const base = K.grp('stand', [K.mesh(new T.CylinderGeometry(0.1, 0.11, 0.05, 48), S.m.white, 'stand', [0, 0.025, 0]), K.mesh(new T.TorusGeometry(0.06, 0.012, 10, 40), S.m.accent, 'collar', [0, 0.052, 0], [PI / 2, 0, 0])], [-0.06, 0, 0]);
  obj.add(base, tube); const liquid = tube.children[1];
  const bubbles = [[-0.016, 0.9], [0.014, 0.7], [-0.002, 1.1], [0.02, 0.85]].map(([x]) => { const b = K.mesh(new T.SphereGeometry(0.009, 12, 8), S.m.white, 'bubble', [x, 0.1, 0.012]); tube.add(b); return b; });
  const badge = P.badge(S, 0.072, S.m.ok); badge.add(P.check(S, S.m.white, 0.9, 0.024)); badge.position.set(0.1, 0.3, 0.06); obj.add(badge);
  return (t, p) => { const { E, seg, bump } = K; const run = p < 0.4 ? E.sm(seg(p, 0.03, 0.1)) : 1 - E.sm(seg(p, 0.4, 0.45)); liquidMat.color.lerpColors(GREEN, AMBER, run);
    const busy = bump(p, 0.06, 0.4); liquid.scale.y = 1 + 0.05 * Math.sin(p * 70) * busy; tube.rotation.z = 0.05 * Math.sin(p * 48) * busy;
    bubbles.forEach((b, i) => { const k = (t * [0.9, 0.7, 1.1, 0.85][i] + i * 0.27) % 1; b.visible = p > 0.08 && p < 0.4; b.position.y = 0.04 + k * 0.19; b.scale.setScalar(0.6 + 0.6 * k); });
    const s = p < 0.4 ? 1 - E.in(seg(p, 0.02, 0.1)) : E.back(seg(p, 0.4, 0.52), 2.2); badge.scale.setScalar(Math.max(0.001, s)); badge.rotation.y = 0.6 * bump(p, 0.4, 0.6);
    S.burst(p, 0.4, [0.1, 0.3, 0.1]); fx.ok.position.set(-0.02, 0.004, 0); fx.ok.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.6, 0.86), [-0.08, 0.36, 0.06]); }; };
// web search: the magnifier circles the globe, stops on a result and a gold pin pops up
B.webSearch = (S) => { const { K, obj, fx, T } = S; const globe = P.globe(S, 0.15); globe.position.set(-0.04, 0.21, 0); obj.add(globe);
  const dir = new T.Vector3(0.42, 0.38, 0.82).normalize();
  const pin = K.grp('pin', [K.mesh(new T.ConeGeometry(0.016, 0.06, 20), S.m.white, 'pin-stem', [0, 0.03, 0], [PI, 0, 0]), K.mesh(new T.SphereGeometry(0.032, 24, 16), best(K), 'pin-head', [0, 0.078, 0])]);
  pin.position.copy(dir).multiplyScalar(0.15); pin.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir); globe.add(pin);
  const tip = pin.position.clone().add(globe.position), R = [0.12, 0.12, 0.15], HIT = [tip.x + 0.02, tip.y + 0.01, 0.2];
  const lens = P.magnifier(S, 0.075); obj.add(lens); const orbit = K.curve([R, [-0.22, 0.1, 0.17], [-0.2, 0.37, 0.17], [0.0, 0.42, 0.18], HIT]);
  return (t, p) => { const { E, seg, bump, lerp } = K; globe.children[0].rotation.y = t * 0.3 + E.io(seg(p, 0.04, 0.4)) * PI * 2;
    if (p < 0.04 || p >= 0.82) lens.position.set(...R); else if (p < 0.4) lens.position.copy(orbit.getPoint(E.io(seg(p, 0.04, 0.4)))); else { const k = E.io(seg(p, 0.56, 0.82)); lens.position.set(lerp(HIT[0], R[0], k), lerp(HIT[1], R[1], k), lerp(HIT[2], R[2], k)); }
    K.sq(lens, 1 - 0.12 * bump(p, 0.38, 0.48)); lens.rotation.z = 0.15 * bump(p, 0.04, 0.4);
    const s = p < 0.4 ? 1 - E.in(seg(p, 0.02, 0.1)) : E.back(seg(p, 0.4, 0.52), 2.4); pin.scale.setScalar(Math.max(0.001, s));
    S.burst(p, 0.4, [tip.x, tip.y + 0.04, tip.z + 0.04]); fx.ring.position.set(-0.04, 0.004, 0); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.6, 0.86), [tip.x + 0.03, tip.y + 0.09, tip.z + 0.05]); }; };
// view image: the photo goes blank, spins round, the picture develops and the sun pops up
B.viewImage = (S) => { const { K, obj, fx, T } = S; const card = K.grp('photo', [], [0, 0.21, 0]); obj.add(card);
  card.add(K.mesh(K.box(0.3, 0.35, 0.03, 0.02), S.m.white, 'frame'), K.mesh(K.box(0.25, 0.23, 0.008, 0.01), K.M.gloss(0xBFDDFF, { roughness: 0.2 }), 'sky', [0, 0.03, 0.014]));
  card.add(K.mesh(K.ext(K.path('M -0.125 0 L -0.02 0.12 L 0.085 0 Z'), 0.014, 0.003, 2, 2), S.m.accent, 'mountain', [-0.02, -0.025, 0.02]));
  card.add(K.mesh(K.ext(K.path('M -0.03 0 L 0.06 0.085 L 0.125 0.02 L 0.125 0 Z'), 0.014, 0.003, 2, 2), S.m.white, 'peak', [0.0475, -0.0425, 0.026]));
  const sun = K.mesh(new T.SphereGeometry(0.03, 28, 20), S.m.gold, 'sun', [0.06, 0.09, 0.02]); card.add(sun);
  const veil = K.mesh(new T.PlaneGeometry(0.25, 0.23), new T.MeshBasicMaterial({ color: 0xEEF2F7, transparent: true, opacity: 0, depthWrite: false }), 'develop', [0, 0.03, 0.036]); veil.material.name = 'develop'; card.add(veil);
  return (t, p) => { const { E, seg, bump } = K; veil.material.opacity = p < 0.3 ? E.sm(seg(p, 0.02, 0.1)) : 1 - E.sm(seg(p, 0.3, 0.44)); veil.visible = veil.material.opacity > 0.002;
    card.rotation.y = E.io(seg(p, 0.1, 0.38)) * PI * 2; K.sq(card, 1 - 0.05 * bump(p, 0.38, 0.48));
    const s = p < 0.4 ? 1 - E.in(seg(p, 0.02, 0.1)) : E.back(seg(p, 0.4, 0.52), 2.4); sun.scale.setScalar(Math.max(0.001, s));
    S.burst(p, 0.42, [0.06, 0.3, 0.06]); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.58, 0.84), [-0.1, 0.36, 0.05]); }; };
// notebook: the cells run in turn (amber, then green) and the output chart springs up
B.notebook = (S) => { const { K, obj, fx, T } = S; const book = K.grp('notebook', [K.mesh(K.box(0.3, 0.37, 0.03, 0.02), S.m.white, 'page')], [0, 0.2, 0]); obj.add(book);
  for (let i = 0; i < 5; i++) book.add(K.mesh(new T.TorusGeometry(0.02, 0.0055, 10, 28), S.m.chrome, 'binding', [-0.1 + i * 0.05, 0.185, 0], [0, PI / 2, 0]));
  const cellMat = K.M.gloss(0xE9EDF4, { roughness: 0.3 });
  const dots = [0.1, 0.025].map((y, i) => { book.add(K.mesh(K.box(0.25, 0.058, 0.008, 0.012), cellMat, 'cell', [0, y, 0.017]));
    [[0.11, S.m.accent], [0.07, S.m.line || S.m.grey]].forEach(([w, m], j) => { const g = K.box(w, 0.014, 0.006, 0.003); g.translate(w / 2, 0, 0); book.add(K.mesh(g, m, 'code', [-0.075, y + 0.01 - j * 0.022, 0.023])); });
    const d = K.mesh(new T.CylinderGeometry(0.013, 0.013, 0.008, 20), K.M.gloss(SIG.ok, { roughness: 0.2 }), 'run-dot', [-0.1, y, 0.023], [PI / 2, 0, 0]); book.add(d); return d; });
  const bars = [0.05, 0.08, 0.06, 0.1].map((h, i) => { const g = K.box(0.034, h, 0.02, 0.006); g.translate(0, h / 2, 0); const b = K.mesh(g, i === 3 ? S.m.accent : K.M.gloss(SIG.data, { roughness: 0.22 }), 'bar', [-0.075 + i * 0.05, -0.15, 0.025]); book.add(b); return b; });
  return (t, p) => { const { E, seg, bump } = K; const reset = p < 0.1 ? E.sm(seg(p, 0.02, 0.08)) : 1;
    dots.forEach((d, i) => { const a = 0.1 + i * 0.12, b = a + 0.12; d.material.color.setHex(p < 0.1 ? (reset > 0.5 ? 0x94A3B8 : SIG.ok) : p < a ? 0x94A3B8 : p < b ? SIG.warn : SIG.ok); d.scale.setScalar(1 + 0.5 * bump(p, b, b + 0.08)); });
    bars.forEach((b, i) => { const a = 0.36 + i * 0.025; b.scale.y = Math.max(0.001, p < 0.1 ? 1 - 0.9 * reset : p < a ? 0.1 : 0.1 + 0.9 * E.back(seg(p, a, a + 0.12), 2)); });
    K.sq(book, 1 - 0.04 * bump(p, 0.4, 0.5)); S.burst(p, 0.42, [0.04, 0.12, 0.06]); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.6, 0.86), [0.08, 0.08, 0.06]); }; };
// ask user: the question bubble crouches, hops with the question mark spinning; the reply bubble types back
B.askUser = (S) => { const { K, obj, fx, T } = S;
  const ask = K.grp('question', [K.mesh(K.ext(K.path(bubblePath(0.3, 0.22, 0.07)), 0.07, 0.022, 4, 24), S.m.accent, 'bubble')], [-0.05, 0.27, 0]); obj.add(ask);
  const qm = K.grp('question-mark', [K.mesh(K.tube([[-0.04, 0.04, 0], [-0.03, 0.072, 0], [0, 0.085, 0], [0.036, 0.07, 0], [0.04, 0.04, 0], [0.016, 0.016, 0], [0, 0, 0], [0, -0.022, 0]], 0.016, 48, 10), S.m.white, 'question-mark'),
    K.mesh(new T.SphereGeometry(0.019, 20, 14), S.m.white, 'question-dot', [0, -0.062, 0])], [0, 0.0375, 0.05]); ask.add(qm);
  const reply = K.grp('reply', [K.mesh(K.ext(K.path(bubblePath(0.17, 0.1, 0.045, true)), 0.05, 0.016, 4, 20), S.m.white, 'reply')], [0.15, 0.1, 0.08]); obj.add(reply);
  const dots = [-0.04, 0, 0.04].map((x) => { const d = K.mesh(new T.SphereGeometry(0.014, 16, 12), S.m.ink, 'typing-dot', [x, 0.016, 0.03]); reply.add(d); return d; });
  return (t, p) => { const { E, seg, bump } = K; const crouch = bump(p, 0.02, 0.14), air = seg(p, 0.14, 0.34), land = bump(p, 0.34, 0.46);
    ask.position.y = 0.27 + (air > 0 && air < 1 ? 4 * air * (1 - air) * 0.06 : 0); K.sq(ask, 1 - 0.1 * crouch - 0.1 * land + (air > 0 && air < 1 ? 0.05 : 0)); qm.rotation.y = E.io(seg(p, 0.12, 0.38)) * PI * 2;
    const r = p < 0.4 ? 1 - E.in(seg(p, 0.02, 0.1)) : E.back(seg(p, 0.4, 0.52), 2.2); reply.scale.setScalar(Math.max(0.001, r));
    dots.forEach((d, i) => { d.position.y = 0.016 + 0.014 * bump(p, 0.52 + i * 0.08, 0.64 + i * 0.08); });
    S.burst(p, 0.34, [-0.05, 0.4, 0.06]); fx.ring.position.set(-0.05, 0.004, 0); fx.ring.at(seg(p, 0.36, 0.68)); S.glint(bump(p, 0.58, 0.84), [-0.14, 0.36, 0.06]); }; };
// subagent: the helper bot loops round the lead bot and docks back with a result; the lead nods
B.subagent = (S) => { const { K, obj, fx, T } = S; const eyeLead = K.M.emit(S.accent, 1.6, 0x1a0a14), eyeMini = K.M.emit(0xffffff, 1.4, 0x222222);
  const bot = (s, body, trim, eye) => K.grp('bot', [K.mesh(K.box(0.26 * s, 0.21 * s, 0.2 * s, 0.07 * s), body, 'head'), K.mesh(K.box(0.2 * s, 0.1 * s, 0.02, 0.035 * s), S.m.ink, 'visor', [0, 0, 0.1 * s]),
    K.mesh(new T.CapsuleGeometry(0.014 * s, 0.028 * s, 6, 12), eye, 'eye', [-0.045 * s, 0, 0.1 * s + 0.012]), K.mesh(new T.CapsuleGeometry(0.014 * s, 0.028 * s, 6, 12), eye, 'eye', [0.045 * s, 0, 0.1 * s + 0.012]),
    K.mesh(new T.CylinderGeometry(0.008 * s, 0.008 * s, 0.06 * s, 10), S.m.steel, 'antenna', [0, 0.13 * s, 0]), K.mesh(new T.SphereGeometry(0.024 * s, 16, 12), trim, 'antenna-tip', [0, 0.17 * s, 0]),
    K.mesh(new T.CylinderGeometry(0.036 * s, 0.036 * s, 0.03 * s, 20), trim, 'ear', [-0.135 * s, 0, 0], [0, 0, PI / 2]), K.mesh(new T.CylinderGeometry(0.036 * s, 0.036 * s, 0.03 * s, 20), trim, 'ear', [0.135 * s, 0, 0], [0, 0, PI / 2])]);
  const lead = bot(1, S.m.white, S.m.accent, eyeLead); lead.position.set(-0.07, 0.13, 0); obj.add(lead);
  const mini = bot(0.5, S.m.accent, S.m.white, eyeMini); obj.add(mini); const C = [-0.07, 0, 0], REST = [0.17, 0.31, 0.06];
  const a0 = Math.atan2(REST[2] - C[2], REST[0] - C[0]), rad = Math.hypot(REST[0] - C[0], REST[2] - C[2]);
  const tether = [0, 1, 2, 3].map(() => { const d = K.mesh(new T.SphereGeometry(0.008, 10, 8), S.m.accent, 'tether'); obj.add(d); return d; });
  const badge = P.badge(S, 0.045, S.m.ok); badge.add(P.check(S, S.m.white, 0.56, 0.022)); badge.position.set(0.06, 0.43, 0.06); obj.add(badge);
  return (t, p) => { const { E, seg, bump, lerp } = K; const k = E.io(seg(p, 0.06, 0.38)), a = a0 + k * PI * 2, bob = 0.012 * Math.sin(t * 2.2);
    mini.position.set(C[0] + Math.cos(a) * rad, REST[1] + 0.06 * bump(p, 0.06, 0.38) + bob, C[2] + Math.sin(a) * rad); mini.rotation.y = -0.4 + Math.sin(a - a0) * 0.6 * bump(p, 0.06, 0.38); K.sq(mini, 1 - 0.14 * bump(p, 0.38, 0.48));
    lead.rotation.y = 0.35 * Math.sin(a - a0) * bump(p, 0.06, 0.38); lead.rotation.x = 0.14 * bump(p, 0.42, 0.56);
    const blink = 1 - 0.85 * (bump(p, 0.02, 0.07) + bump(p, 0.66, 0.71)); lead.children[2].scale.y = lead.children[3].scale.y = Math.max(0.1, blink);
    const tie = p < 0.06 ? 1 - seg(p, 0.02, 0.06) : p < 0.42 ? 0 : seg(p, 0.42, 0.5); const A = [-0.07, 0.31, 0.02], Bm = mini.position;
    tether.forEach((d, i) => { const u = (i + 1) / 5; d.visible = tie > 0.01; d.position.set(lerp(A[0], Bm.x - 0.06, u), lerp(A[1], Bm.y, u) + 0.05 * Math.sin(u * PI), lerp(A[2], Bm.z, u)); d.scale.setScalar(Math.max(0.001, tie)); });
    const b = E.back(seg(p, 0.4, 0.5), 2.2) * (1 - E.in(seg(p, 0.8, 0.94))); badge.visible = b > 0.001; badge.scale.setScalar(Math.max(0.001, b));
    S.burst(p, 0.4, [0.06, 0.43, 0.08]); fx.ok.position.set(0.17, 0.004, 0.06); fx.ok.at(seg(p, 0.4, 0.72)); S.glint(bump(p, 0.56, 0.8), [-0.16, 0.3, 0.12]); }; };
// graph: the query runs out from the hub along the edges; the best match lights gold
B.graph = (S) => { const { K, obj, fx, T } = S; const H = [0, 0.22, 0], N = [[-0.2, 0.34, 0.02], [0.21, 0.35, -0.04], [0.2, 0.09, 0.05], [-0.19, 0.08, -0.03]], ORDER = [0, 1, 3, 2], TARGET = 2;
  [[H, N[0]], [H, N[1]], [H, N[2]], [H, N[3]], [N[1], N[2]]].forEach(([a, b]) => obj.add(K.mesh(K.tube([a, b], 0.012, 8, 8), S.m.steel, 'edge')));
  const hub = K.grp('hub', [K.mesh(new T.SphereGeometry(0.07, 36, 24), S.m.accent, 'hub'), K.mesh(new T.TorusGeometry(0.09, 0.009, 10, 56), S.m.white, 'hub-ring', [0, 0, 0], [PI / 2 - 0.4, 0, 0])], H); obj.add(hub);
  const nodes = N.map((at) => { const g = K.grp('node', [K.mesh(new T.SphereGeometry(0.045, 28, 20), S.m.white, 'node'), K.mesh(new T.TorusGeometry(0.048, 0.013, 12, 40), S.m.accent, 'node-ring')], at); obj.add(g); return g; });
  const gold = best(K); const pulses = ORDER.map(() => { const m = K.mesh(new T.SphereGeometry(0.02, 14, 10), K.M.emit(0xffffff, 1.6, 0x222233), 'query'); obj.add(m); return m; });
  return (t, p) => { const { E, seg, bump, lerp } = K; K.sq(hub, 1 - 0.1 * bump(p, 0.02, 0.1) + 0.06 * bump(p, 0.1, 0.2));
    ORDER.forEach((n, j) => { const a = 0.08 + j * 0.08, k = seg(p, a, a + 0.14), q = pulses[j]; q.visible = k > 0 && k < 1; if (q.visible) { const e = E.io(k); q.position.set(lerp(H[0], N[n][0], e), lerp(H[1], N[n][1], e), lerp(H[2], N[n][2], e)); }
      if (n !== TARGET) nodes[n].scale.setScalar(1 + 0.3 * bump(p, a + 0.14, a + 0.24)); });
    const tg = nodes[TARGET], hit = p < 0.06 || p >= 0.4; tg.children[0].material = hit ? gold : S.m.white; tg.scale.setScalar(Math.max(0.001, p < 0.06 ? 1 - 0.2 * bump(p, 0.02, 0.1) : p < 0.4 ? 0.85 : 0.85 + 0.15 * E.back(seg(p, 0.4, 0.52), 3) + 0.25 * bump(p, 0.4, 0.5)));
    S.burst(p, 0.4, [N[TARGET][0], N[TARGET][1] + 0.02, N[TARGET][2] + 0.05]); fx.ring.position.set(0.2, 0.004, 0.05); fx.ring.at(seg(p, 0.42, 0.74)); S.glint(bump(p, 0.58, 0.84), [N[TARGET][0] + 0.03, N[TARGET][1] + 0.05, N[TARGET][2] + 0.06]); }; };

/* ───────────── rows: id, name, category, emotion, use, builder, options (dur, fit, accent) ───────────── */
const ROWS = [
  ['read', 'Read file', 'read', 'the reading glass works down the page', 'Read a file', B.read, { fit: [0.32, 0.21, 0.12] }],
  ['edit', 'Edit file', 'write', 'strikes the old line, writes the new one', 'Replace text in a file', B.edit, { dur: 2.8, fit: [0.32, 0.22, 0.12] }],
  ['shell', 'Shell', 'shell', 'types the command, enter goes down', 'Run a shell command', B.shell, { dur: 2.8, fit: [0.34, 0.2, 0.14] }],
  ['test', 'Run tests', 'shell', 'bubbles amber, turns green', 'Run the test suite', B.test, { fit: [0.3, 0.21, 0.12] }],
  ['web-search', 'Web search', 'web', 'circles the globe, pins the result', 'Search the web', B.webSearch, { dur: 2.8, fit: [0.33, 0.22, 0.12] }],
  ['view-image', 'View image', 'read', 'the picture develops, the sun pops', 'Look at an image or screenshot', B.viewImage, { fit: [0.3, 0.21, 0.1] }],
  ['notebook', 'Notebook', 'write', 'cells run in turn, the chart springs up', 'Edit or run a notebook', B.notebook, { dur: 2.8, fit: [0.31, 0.21, 0.1] }],
  ['ask-user', 'Ask user', 'agent', 'asks, then the reply types back', 'Ask the person a question', B.askUser, { dur: 2.8, fit: [0.32, 0.23, 0.12] }],
  ['subagent', 'Subagent', 'agent', 'the helper loops out and docks with a result', 'Hand a task to a subagent', B.subagent, { dur: 3, fit: [0.34, 0.22, 0.14] }],
  ['graph', 'Code graph', 'graph', 'the query fans out, the best match lights gold', 'Query the code graph', B.graph, { dur: 2.8, fit: [0.33, 0.21, 0.12] }],
];

const CAT = (window.OPENDEVV_3D = window.OPENDEVV_3D || { robots: [], utility: [], collections: {} });
CAT.toolCategories = Object.assign(CAT.toolCategories || {}, { graph: { label: CATS.graph[0], color: hex(CATS.graph[1]) } });
CAT.tools = (CAT.tools || []).concat(ROWS.map(([id, name, cat, emotion, use], i) => ({ id: 't-' + id, n: (CAT.tools || []).length + i + 1, name, cat, emotion, use })));
ROWS.forEach(([id, name, cat, emotion, use, build, o = {}]) => ST.object('t-' + id, { name, group: 'tool', cat, accent: o.accent || CATS[cat][1], dur: o.dur || 2.6, fit: o.fit, emotion, use, build }));
ST.catalog(ROWS.map(([id, name, , emotion, use]) => ['t-' + id, name, 'tool', emotion, use, FILE]));
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { toolsB: { name: "Tool icons, part 2", file: "opendevv-gl-tools-b.js", version: '1.0.0', date: '2026-12-17', count: 10, note: "Read, edit, shell, tests, web search, view image, notebook, ask user, subagent, code graph" } });
