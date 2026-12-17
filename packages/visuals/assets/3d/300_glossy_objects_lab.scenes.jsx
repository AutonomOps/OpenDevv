/* 300_glossy_objects_lab.scenes.jsx: the lab video for all 300 glossy objects (explainer-gl*.js), one group at a time
 * (100 section starters, 100 structures or 100 ideas), plus the 20 tool icons (opendevv-gl-tools*.js) and the 50 MCP
 * server tiles (opendevv-gl-mcp.js). Up to fifty scenes show two objects each: they pop in on their plates, play their
 * emotion on cue (left first, then right) and rest while the number, name, emotion and main use sit under them. The
 * timeline engine takes at most 50 scenes, so the intro lives at the start of P01 and the outro at the end of the
 * group's last scene (P50 for a group of 100); a shorter group holds its outro to the end. Reads window.X3G_CATALOG;
 * the page picks the group (window.GLOSSY_GROUP and a 'glossy-group' event) and seeks with window.GLOSSY_NAV. Light or
 * dark follows the shared 'wincode-3d/theme' setting. Exposes window.GlossyLab300. */
(function () {
const { CompositionStage, useComposition, Easing } = window;
const R = React;
const PAL = {
  dark: { bg: '#120e0b', ink: '#f4ecdf', mute: '#b8aa97', red: '#ff6a5a', blue: '#8fb2ff', yellow: '#F2B705', violet: '#a48bff', teal: '#5cc8f5', plate: 'radial-gradient(closest-side, rgba(255,214,150,0.16), rgba(255,214,150,0) 72%)', bar: 'rgba(244,236,223,0.12)', grad: 'radial-gradient(1400px 820px at 50% 40%, #3a2a1e 0%, #1c1510 50%, #120e0b 100%)' },
  light: { bg: '#F2EBDD', ink: '#161412', mute: '#5A5248', red: '#C23324', blue: '#1F4FA3', yellow: '#7A5200', violet: '#6A4BE8', teal: '#0E7490', plate: 'radial-gradient(closest-side, rgba(255,255,255,0.95), rgba(255,255,255,0) 72%)', bar: 'rgba(22,20,18,0.1)', grad: 'radial-gradient(1400px 820px at 50% 40%, #ffffff 0%, #f7f1e6 50%, #ebe1cf 100%)' },
};
let C = PAL.light;
const readMode = () => { try { return localStorage.getItem('wincode-3d/theme') === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } };
function useMode() { const [m, setM] = R.useState(readMode); R.useEffect(() => { const h = (e) => setM(e.detail === 'dark' ? 'dark' : 'light'); window.addEventListener('wincode-3d-theme', h); return () => window.removeEventListener('wincode-3d-theme', h); }, []); return m; }
const GROUPS = {
  section: { title: 'section starters', label: 'SECTION STARTERS', key: 'red', sub: 'They open a chapter: big and centred, then the camera dives in', next: 'structures' },
  structure: { title: 'structures', label: 'STRUCTURES', key: 'blue', sub: 'They stand in for the data structure the scene is about', next: 'ideas' },
  idea: { title: 'ideas', label: 'IDEAS', key: 'yellow', sub: 'Accents that pop in next to the line they belong to', next: 'tool icons' },
  tool: { title: 'tool icons', label: 'TOOL ICONS', key: 'violet', sub: 'One for each tool the agent calls: read, edit, run, search, ask', next: 'MCP server tiles' },
  mcp: { title: 'MCP server tiles', label: 'MCP SERVER TILES', key: 'teal', sub: 'One shared tile body per MCP server. Marks belong to their owners', next: 'section starters' },
};
const readGroup = () => { let g = window.GLOSSY_GROUP; if (!g) { try { g = localStorage.getItem('wincode-3d/lab-group'); } catch (e) { g = null; } } return GROUPS[g] ? g : 'section'; };
function useGroup() { const [g, setG] = R.useState(readGroup); R.useEffect(() => { const h = (e) => setG(GROUPS[e.detail] ? e.detail : 'section'); window.addEventListener('glossy-group', h); return () => window.removeEventListener('glossy-group', h); }, []); return g; }
const F = { disp: "'Unbounded', sans-serif", body: "'Red Hat Display', sans-serif", mono: "'Red Hat Mono', monospace" };
const c01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const MOTION = { enter: (T, a, d = 0.6) => Easing.easeOutCubic(c01((T - a) / d)), exit: (T, a, d = 0.5) => Easing.easeInCubic(c01((T - a) / d)), pop: (T, a, d = 0.6) => Easing.easeOutBack(c01((T - a) / d)) };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const rowsOf = (g) => (window.X3G_CATALOG || []).map((r, i) => ({ id: r[0], name: r[1], group: r[2], emo: r[3], use: r[4], n: i + 1 })).filter((o) => o.group === g);
window.GLOSSY_ROWS = rowsOf;
const INTRO = 6.5, PAIR = 6, OUTRO = 4;
// Start and end of pair i (0-49) inside its scene, from the scene cue table.
const pairWin = (CUES, i) => { const n = 'P' + String(i + 1).padStart(2, '0'), a = CUES[n]; if (a == null) return null; return [a + (i === 0 ? INTRO : 0), a + (i === 0 ? INTRO : 0) + PAIR]; };
window.GLOSSY_LAB300 = { INTRO, PAIR, OUTRO, pairStart: (i) => (i <= 0 ? INTRO : INTRO + PAIR * i) };

// One glossy object: at rest from `show`, playing its emotion from `play` (p = time since play / its duration).
function Obj({ id, T, show, play, size, x, y }) {
  const G = window.X3G; if (!G || !G.Object || !G.defs[id] || T < show) return null;
  const d = G.defs[id], t = Math.max(0, T - show), p = c01((T - play) / (d.dur || 2.4));
  return <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }}><G.Object obj={id} t={t} p={p} /></div>;
}
function Plate({ o, g, T, a, b, x, slot }) {
  const pop = MOTION.pop(T, a + 0.15 * slot, 0.8), out = MOTION.exit(T, b - 0.45, 0.45), tIn = MOTION.enter(T, a + 0.3 + 0.2 * slot, 0.6), play = a + 0.55 + 1.25 * slot;
  const playing = c01((T - play) / 0.3) * (1 - c01((T - play - 2.6) / 0.6));
  return <div style={{ position: 'absolute', inset: 0, opacity: 1 - out, transform: `translateY(${-28 * out}px)` }}>
    <div style={{ position: 'absolute', left: x - 330, top: 110, width: 660, height: 660, borderRadius: '50%', background: C.plate, transform: `scale(${0.6 + 0.4 * pop + 0.04 * playing})` }} />
    <Obj id={o.id} T={T} show={a} play={play} size={600 * (0.2 + 0.8 * pop)} x={x} y={440} />
    <div style={{ position: 'absolute', left: x - 400, width: 800, top: 770, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center', opacity: tIn, transform: `translateY(${(1 - tIn) * 28}px)` }}>
      <div style={{ font: `600 26px/1 ${F.mono}`, letterSpacing: '0.22em', color: C[g.key] }}>{String(o.n).padStart(3, '0')}</div>
      <div style={{ font: `800 62px/1.05 ${F.disp}`, letterSpacing: '-0.02em', textWrap: 'balance' }}>{o.name}</div>
      <div style={{ font: `500 34px/1.3 ${F.body}`, color: C.mute }}>{cap(o.emo)}</div>
      <div style={{ font: `600 23px/1.2 ${F.mono}`, letterSpacing: '0.12em', color: C[g.key] }}>USE · {(o.use || '').toUpperCase()}</div>
    </div>
  </div>;
}
function Lab() {
  const { T, CUES } = useComposition();
  const mode = useMode(), gk = useGroup(); C = PAL[mode];
  R.useEffect(() => { const el = document.querySelector('[data-om-starter="animations-v3"]'); if (el) el.style.background = mode === 'dark' ? '#0a0a0a' : '#E6DDCB'; }, [mode]);
  const tl = window.useTimeline ? window.useTimeline() : null;
  window.GLOSSY_NAV = { seek: (t) => { if (!tl) return; tl.setTime(t); if (tl.setPlaying) tl.setPlaying(true); } };
  const g = GROUPS[gk], rows = rowsOf(gk);
  // The group's last scene: P50 for a group of 100, earlier for the tool icons and MCP tiles.
  const last = rows.length ? Math.min(50, Math.ceil(rows.length / 2)) : 50;
  let cur = -1; for (let i = 0; i < last; i++) { const w = pairWin(CUES, i); if (w && T >= w[0] && T < w[1]) { cur = i; break; } }
  R.useEffect(() => { window.dispatchEvent(new CustomEvent('glossy-scene', { detail: cur })); }, [cur]);
  const out = [], col = C[g.key], p1 = CUES.P01, pEnd = CUES['P' + String(last).padStart(2, '0')];
  if (p1 != null && T < p1 + INTRO + 0.1) {
    const a = p1, b = p1 + INTRO, k = MOTION.enter(T, a + 0.3, 0.9), o = MOTION.exit(T, b - 0.6, 0.6);
    out.push(<div key="intro" style={{ position: 'absolute', inset: 0, opacity: 1 - o }}>
      {rows.slice(0, 3).map((r, i) => <Obj key={r.id} id={r.id} T={T} show={a + 0.4 + 0.3 * i} play={a + 0.9 + 0.6 * i} size={400} x={560 + 400 * i} y={400} />)}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 660, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, opacity: k, transform: `translateY(${(1 - k) * 40}px)` }}>
        <div style={{ width: 140 * k, height: 8, borderRadius: 4, background: col }} />
        <div style={{ font: `800 112px/1 ${F.disp}`, letterSpacing: '-0.02em' }}>{rows.length} {g.title}</div>
        <div style={{ font: `500 40px/1.3 ${F.body}`, color: C.mute }}>{g.sub}</div>
      </div>
    </div>);
  }
  for (let i = 0; i < last; i++) {
    const n = 'P' + String(i + 1).padStart(2, '0'), w = pairWin(CUES, i); if (!w) continue;
    const a = w[0], b = w[1]; if (T < a - 0.1 || T > b + 0.1) continue;
    const L = rows[2 * i], Rr = rows[2 * i + 1];
    out.push(<div key={n} style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.025 * c01((T - a) / (b - a))})` }}>
      {L && <Plate o={L} g={g} T={T} a={a} b={b} x={560} slot={0} />}
      {Rr && <Plate o={Rr} g={g} T={T} a={a} b={b} x={1360} slot={1} />}
    </div>);
    const k = MOTION.enter(T, a, 0.4);
    out.push(<div key={n + 'tag'} style={{ position: 'absolute', left: 90, top: 76, display: 'flex', alignItems: 'center', gap: 14, font: `600 26px/1 ${F.mono}`, letterSpacing: '0.18em', color: C.mute, opacity: k }}><span style={{ width: 14, height: 14, borderRadius: 7, background: col }} />{g.label} · {2 * i + 1}{Rr ? '–' + (2 * i + 2) : ''} OF {rows.length}</div>);
  }
  if (pEnd != null && T >= pEnd + PAIR - 0.1) {
    const a = pEnd + PAIR, k = MOTION.enter(T, a + 0.2, 0.8);
    out.push(<div key="outro" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, opacity: k }}>
      <div style={{ font: `800 100px/1.05 ${F.disp}`, textAlign: 'center' }}>{rows.length} {g.title}.</div>
      <div style={{ font: `500 42px/1.3 ${F.body}`, color: C.mute }}>Same object, same meaning, every time.</div>
      <div style={{ font: `600 28px/1 ${F.mono}`, letterSpacing: '0.18em', color: col }}>NEXT · {g.next.toUpperCase()}</div>
    </div>);
  }
  const fA = p1 == null ? null : p1 + INTRO, fB = pEnd == null ? null : pEnd + PAIR, prog = fA == null || fB == null ? 0 : c01((T - fA) / (fB - fA));
  out.push(<div key="bar" style={{ position: 'absolute', left: 90, right: 90, bottom: 44, height: 6, borderRadius: 3, background: C.bar, overflow: 'hidden' }}><div style={{ width: (prog * 100).toFixed(2) + '%', height: '100%', background: col }} /></div>);
  return <div data-screen-label={'300 glossy objects lab, t=' + Math.floor(T) + 's'} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: C.grad, color: C.ink, fontFamily: F.body }}>{out}</div>;
}
const OM = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ name: 'P' + String(i + 1).padStart(2, '0'), dur: PAIR + (i === 0 ? INTRO : 0) + (i === 49 ? OUTRO : 0) })));
const scenesOf = () => (typeof window.OM_SCENES === 'string' && window.OM_SCENES.charAt(0) === '[' ? window.OM_SCENES : OM);
if (typeof window.OM_SCENES !== 'string') window.OM_SCENES = OM;
window.GlossyLab300 = function GlossyLab300() { const mode = useMode(); return <CompositionStage width={1920} height={1080} bg={PAL[mode].bg} scenes={scenesOf()} playback={window.OM_PLAYBACK || '{"mode":"times","count":1}'}><Lab /></CompositionStage>; };
})();
