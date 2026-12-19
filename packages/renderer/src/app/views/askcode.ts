/**
 * opendevv/app/views/askcode.ts
 *
 * Template values for the Ask Code page: the repository graph on the left (lit by the current question, its
 * citations and widget picks; click a node for its card), the grounded chat on the right, and the widget library
 * (100 code widgets in 10 categories + the AIMinds chat-widget library). State lives in src/askcode/controller.ts.
 * The chat markup is AskChat.dc.html, shared with the Ask drawer of the AI Coding graph overlay: the chat values are
 * also collected into `askChat`, and they are computed while either surface is open, on the same thread.
 */
import { AskCode } from '../../../../ask-code/src/controller';
import { CATEGORIES, WIDGETS } from '../../../../ask-code/src/widgets';
import { cancelLayout, sceneFor } from '../../../../graph/src/layout';
import { suggestedQuestions } from '../../../../graph/src/analysis';
import { explain } from '../../../../graph/src/provenance';
import type { NodeKind } from '../../../../graph/src/types';
import type { CodeGraph } from '../../../../graph/src/indexer';
import { graphSkin } from '../../../../graph/src/skin';
import { testedSet } from '../../../../ask-code/src/widgets/kit';
import { STARTERS, exploreMore } from './askcodeModel';

/** Widgets offered under an answer ("See it as"), by what the question is about. */
const RELATED: [RegExp, string[]][] = [
  [/break|impact|change|refactor|rename|risk|blast|affect/i, ['impact.blast-stats', 'impact.tests-to-run', 'impact.depends-on']],
  [/test|coverage|spec\b/i, ['tests.test-map', 'impact.tests-to-run', 'tests.coverage-heat']],
  [/secur|inject|xss|auth|secret|vuln|taint|sql/i, ['sec.taint-flow', 'sec.surface', 'sec.sec-score']],
  [/review|pull|merge|diff|\bpr\b/i, ['review.change-stats', 'review.lanes', 'review.severity']],
  [/doc|why|decision|adr|rationale|history/i, ['docs.rationale', 'docs.decisions', 'docs.definition']],
  [/path|connect|between|flow|call|reach|route|request/i, ['trace.proof-path', 'trace.callers-tree', 'trace.call-chain']],
  [/architect|structure|overview|module|layer|organi[sz]/i, ['arch.subsystems', 'arch.layers', 'arch.hubs']],
];
const RELATED_DEFAULT = ['trace.callers-tree', 'impact.blast-stats', 'docs.definition'];
const VOICE_DOT: Record<string, string> = { violet: '#8E6CF6', rose: '#F2557F', azure: '#3F7EF6', sky: '#2FB5E8', lime: '#22B573', amber: '#E8920C' };

/** Share of symbols some test reaches, cached per graph version. */
const REACH = new WeakMap<CodeGraph, { v: number; pct: number }>();
function testReach(g: CodeGraph): number {
  const hit = REACH.get(g);
  if (hit && hit.v === g.version) return hit.pct;
  const T = testedSet(g);
  const syms = [...g.nodes.values()].filter((n) => n.kind !== 'File' && n.kind !== 'Folder');
  const pct = syms.length ? Math.round((100 * syms.filter((n) => T.has(n.id)).length) / syms.length) : 0;
  REACH.set(g, { v: g.version, pct });
  return pct;
}
const compact = (n: number): [string, string] => (n >= 1e6 ? [(n / 1e6).toFixed(1).replace(/\.0$/, ''), 'M'] : n >= 1e4 ? [(n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, ''), 'K'] : [n.toLocaleString(), '']);

const KINDS: NodeKind[] = ['File', 'Class', 'Interface', 'Function', 'Method', 'Component', 'Hook', 'Route'];
const TAG_COLORS: Record<string, [string, string]> = { EXTRACTED: ['var(--e-green-soft)', 'var(--e-green-ink)'], INFERRED: ['var(--e-blue-soft)', 'var(--e-blue-ink)'], AMBIGUOUS: ['#FEF3C7', '#92400E'] };
/** The values AskChat.dc.html reads. */
const CHAT_KEYS = ['askAimBg', 'askAimCount', 'askAimItems', 'askAimLoading', 'askAnswerSkin', 'askAvatarBg', 'askAvatarRadius', 'askAvatarSh', 'askBusy', 'askConn', 'askConnShort', 'askCorrection', 'askEmpty', 'askGlossy', 'askHalfBg', 'askHalfOn', 'askIdle', 'askInput', 'askInputRef', 'askKpis', 'askLibBlurb', 'askLibCats', 'askLibFilter', 'askLibIsAim', 'askLibIsCode', 'askLibItems', 'askLibOpen', 'askLibTitle', 'askMsgs', 'askPresentOpacity', 'askRegular', 'askRepo', 'askScrollRef', 'askSendBg', 'askSendFg', 'askStarters', 'askSuggestions', 'askUserBg', 'askUserFg', 'askUserSh', 'askWideBg', 'askWideOn', 'askWidthOn', 'onAskAim', 'onAskAnalysis', 'onAskCancelCorrection', 'onAskCorrection', 'onAskHalf', 'onAskInput', 'onAskKey', 'onAskLib', 'onAskLibClose', 'onAskLibFilter', 'onAskNew', 'onAskPdf', 'onAskSend', 'onAskSlides', 'onAskStop', 'onAskSubmitCorrection', 'onAskWide'];

export function askCode(st: any): AskCode {
  return (st.askCode ||= new AskCode(st));
}

export function askCodeSection(st: any, out: Record<string, any>): void {
  const page = st.eui.page;
  out.pgAsk = page === 'ask';
  // the graph overlay's Ask drawer (views/graphOverlay.ts) runs this chat too, over the glossy graph
  const gx = st.eui.gx;
  const drawer = !out.pgAsk && !!(gx && gx.open && gx.glossy && gx.ask && st.es && st.es.graph);
  if (!out.pgAsk) cancelLayout(st, 'ask');
  if (!out.pgAsk && !drawer) return;
  if (out.pgAsk) out.pageTitle = 'Ask Code';
  const a = askCode(st);
  // Keep text entry synchronous. Graph and answer updates can still wait for a frame.
  const inputChanged = () => {
    if (!st.disposed) st.onChange();
  };
  a.sync();
  const g = a.g;
  const ready = !!g && g.status === 'ready';
  const graphOn = !!(st.es && st.es.graph);
  out.askReady = ready;
  out.askGraphOff = !graphOn;
  out.askIndexing = graphOn && !ready;
  out.askProgress = g ? `${g.progress.note || g.progress.phase} · ${g.progress.done}/${g.progress.total || '…'}` : 'Waiting for the repository…';
  out.onAskEnableGraph = () => st.setE('graph', true);
  out.askRepo = st.ws ? st.ws.name : 'No repository';
  out.askStats = ready ? `${g!.stats.files} files · ${g!.stats.symbols} symbols · ${g!.stats.edges} relations · ${g!.communities.length} subsystems` : '';
  out.askConn = a.connection;
  // the graph style (Settings → OpenDevv-Graph, or any graph toolbar): glossy turns the whole page dark teal
  const skin = drawer ? 'glossy' : graphSkin();
  const glossy = skin === 'glossy';
  const light = skin === 'light';
  out.askGlossy = glossy;
  out.askRegular = !glossy;
  out.askSkin = skin;
  out.askAnswerSkin = glossy ? 'glossy' : 'light';
  out.askPageBg = light ? 'var(--e-sheet)' : glossy ? 'radial-gradient(1100px 700px at 28% -4%, #14423F 0%, rgba(20,66,63,0) 62%), radial-gradient(900px 620px at 104% 104%, #0C3436 0%, rgba(12,52,54,0) 60%), #061416' : 'transparent';
  out.askFont = glossy ? '"Barlow", var(--font-sans)' : 'inherit';
  out.askHeadFade = light ? 'rgba(248,250,253,.95)' : glossy ? 'linear-gradient(180deg, rgba(5,20,22,.92), rgba(5,20,22,0))' : 'linear-gradient(180deg, rgba(7,11,23,.94), rgba(7,11,23,0))';
  out.askToolbar = 'bottom';
  out.askLitTop = glossy || light ? '64px' : 'auto';
  out.askLitBottom = glossy || light ? 'auto' : '14px';
  out.askLitBg = light ? '#EAF1FF' : glossy ? 'rgba(6,24,26,.82)' : 'rgba(11,18,40,.82)';
  out.askUserBg = light ? '#EAF1FF' : glossy ? 'linear-gradient(180deg,#FFFFFF,#DDEBEA)' : '#0B1220';
  out.askUserFg = light ? '#102E64' : glossy ? '#0B2224' : '#fff';
  out.askUserSh = glossy ? '0 10px 24px -14px rgba(71,220,203,.6)' : 'none';
  out.askAvatarBg = light ? '#1D52DB' : glossy ? 'radial-gradient(circle at 34% 28%, #FFF6DD, #E9C27B 45%, #6B4C18)' : 'linear-gradient(160deg,#4C84FF,#1F4FE0)';
  out.askAvatarRadius = glossy ? '50%' : '10px';
  out.askAvatarSh = glossy ? '0 0 16px rgba(233,194,123,.45)' : 'none';
  out.askConnShort = a.connection;
  const kpi = (label: string, value: [string, string], i: number) => ({ key: label, label, value: value[0], unit: value[1], sep: i ? '1px solid rgba(140,240,225,.12)' : '0', bar: i ? 'transparent' : '#47DCCB', glow: i ? 'none' : '0 0 10px #47DCCB', labelFg: i ? '#8DA9A5' : '#D9ECE9' });
  out.askKpis = ready
    ? [kpi('Files', compact(g!.stats.files), 0), kpi('Symbols', compact(g!.stats.symbols), 1), kpi('Relations', compact(g!.stats.edges), 2), kpi('Test reach', [String(testReach(g!)), '%'], 3)]
    : [kpi('Files', ['—', ''], 0), kpi('Symbols', ['—', ''], 1), kpi('Relations', ['—', ''], 2), kpi('Test reach', ['—', ''], 3)];
  out.onAskAnalysis = () => a.send(`Give a graph analysis of ${st.ws ? st.ws.name : 'this repository'}: the critical concerns first (each with file:line and why it matters), then the refactors or fixes to propose. Use the graph's hubs, cycles, untested code and data flows.`);
  // Quick PPT / Quick PDF drawer (PresentPanel.dc.html)
  const pr = a.present;
  out.askPresentMounted = pr.mounted;
  out.askPresentOpen = pr.open;
  out.askPresentMode = pr.mode;
  out.askPresentNonce = pr.nonce;
  out.askPresentSource = pr.source;
  out.askCanPresent = a.msgs.some((m) => m.role === 'assistant' && !m.busy && !m.error);
  out.askPresentOpacity = out.askCanPresent ? '1' : '.5';
  out.onAskSlides = () => a.openPresent('deck');
  out.onAskPdf = () => a.openPresent('pdf');
  out.onAskPresentClose = () => a.closePresent();
  // graph panel
  const lookup = a.mode === 'answer' && a.lit.length > 0;
  if (!ready) cancelLayout(st, 'ask');
  const scene = ready && out.pgAsk ? sceneFor(st, 'ask', g!, lookup ? 'lookup' : 'full', a.lit, KINDS) : null;
  out.askScene = typeof scene === 'string' ? null : scene;
  if (typeof scene === 'string') {
    out.askReady = false;
    out.askIndexing = true;
    out.askProgress = scene;
  }
  out.askLit = lookup ? a.lit : [];
  out.askSel = a.sel;
  out.onAskPick = (id: string | null) => a.pick(id);
  out.askLitLabel = a.lit.length ? `${a.lit.length} node${a.lit.length === 1 ? '' : 's'} lit by the ${a.litFrom}` : 'Ask a question to light the code it is about';
  const seg = (on: boolean) => ({ bg: on ? 'rgba(255,255,255,.95)' : 'transparent', fg: on ? '#0B1220' : light ? '#455064' : 'rgba(255,255,255,.78)' });
  out.askModeA = seg(a.mode === 'answer');
  out.askModeR = seg(a.mode === 'repo');
  out.onAskModeAnswer = () => ((a.mode = 'answer'), a.changed());
  out.onAskModeRepo = () => ((a.mode = 'repo'), a.changed());
  // layout: graph ½ · chat ½, graph ¾ · chat ¼, or the graph alone (graph toolbar → Expand and its menu)
  out.askSplit = a.split;
  out.onAskSplit = (m: 'half' | 'wide' | 'graph') => a.setSplit(m);
  out.askCols = a.split === 'graph' ? 'minmax(0,1fr) 0px' : a.split === 'wide' ? 'minmax(0,3fr) minmax(300px,1fr)' : 'minmax(0,1fr) minmax(380px,1fr)';
  out.askGap = a.split === 'graph' ? '0px' : '14px';
  out.askChatOn = a.split !== 'graph';
  const wbtn = (on: boolean) => (on ? 'var(--e-chip)' : 'transparent');
  out.askHalfBg = wbtn(a.split === 'half');
  out.askWideBg = wbtn(a.split === 'wide');
  out.askHalfOn = a.split === 'half';
  out.askWideOn = a.split === 'wide';
  out.onAskHalf = () => a.setSplit('half');
  out.onAskWide = () => a.setSplit('wide');
  // rename from the node card
  out.askRen = a.ren.open && !!a.sel;
  out.askRenTo = a.ren.to;
  out.onAskRenTo = (e: any) => ((a.ren.to = e.target.value), (a.ren.plan = null), inputChanged());
  out.onAskRenGo = () => (a.ren.plan && a.ren.plan.ok ? a.renameApply() : a.renamePreview());
  out.onAskRenKey = (e: any) => {
    if (e.key === 'Enter') (e.preventDefault(), a.ren.plan && a.ren.plan.ok ? a.renameApply() : a.renamePreview());
    if (e.key === 'Escape') a.renameClose();
  };
  out.onAskRenClose = () => a.renameClose();
  out.askRenGoLabel = a.ren.busy ? 'Working…' : a.ren.plan && a.ren.plan.ok ? `Apply ${a.ren.plan.edits.length}` : 'Preview';
  out.askRenNote = a.ren.note;
  out.askRenEdits = (a.ren.plan ? a.ren.plan.edits.slice(0, 8) : []).map((e, i) => ({
    key: e.file + e.line + i,
    at: `${e.file.split('/').pop()}:${e.line}`,
    title: `${e.file}:${e.line} · ${e.kind} · ${Math.round(e.confidence * 100)}% sure`,
    after: e.after.trim().slice(0, 96),
    tag: e.source === 'graph' ? 'graph' : 'text',
    tagBg: e.source === 'graph' ? 'rgba(71,220,203,.2)' : 'rgba(233,194,123,.22)',
    tagFg: light ? (e.source === 'graph' ? '#14564D' : '#85490E') : e.source === 'graph' ? '#7FE3D8' : '#F3D58E',
  }));
  out.askRenMore = a.ren.plan && a.ren.plan.edits.length > 8 ? `+ ${a.ren.plan.edits.length - 8} more edits` : '';
  out.askRenUndo = !!a.lastRename && !a.ren.plan;
  out.askRenUndoLabel = a.lastRename ? `Undo ${a.lastRename.label}` : '';
  out.onAskRenUndo = () => a.renameUndo();
  // node card
  const ex = ready && a.sel ? explain(g!, a.sel, 8) : null;
  out.askNodeOpen = !!(ex && ex.node);
  out.askNodeGlossy = out.askNodeOpen && glossy;
  out.askNodeRegular = out.askNodeOpen && !glossy;
  if (ex && ex.node) {
    const n = ex.node;
    out.askNode = {
      name: n.name,
      kind: n.kind,
      at: n.line ? `${n.file}:${n.line}` : n.kind === 'File' ? n.id : n.file,
      sub: `${ex.community || 'no subsystem'} · ${ex.degree} connections`,
      doc: n.doc || n.sig || '',
      hasDoc: !!(n.doc || n.sig),
      conns: ex.connections.slice(0, glossy ? 7 : 6).map((c, i) => {
        // glossy battery: how sure the relation is (extracted 3 cells, inferred 2, ambiguous 1)
        const lv = c.tag === 'EXTRACTED' ? 3 : c.tag === 'INFERRED' ? 2 : 1;
        const col = lv === 3 ? '#3FD99A' : lv === 2 ? '#F4A93A' : '#F2555A';
        const cell = (k: number) => (k <= lv ? col : 'transparent');
        return { key: c.other + i, label: `${c.dir === '→' ? '→' : '←'} ${c.rel} ${c.name}`, chip: c.tag === 'EXTRACTED' ? 'SURE' : `${Math.round(c.score * 100)}%`, tag: c.tag === 'EXTRACTED' ? 'extracted' : `${c.tag.toLowerCase()} ${c.score}`, tagBg: TAG_COLORS[c.tag][0], tagFg: TAG_COLORS[c.tag][1], b1: cell(1), b2: cell(2), b3: cell(3), bLine: col + '66', onClick: () => a.pick(c.other) };
      }),
      stats: (() => {
        const ins = ex.connections.filter((c) => c.dir !== '→').length;
        const outs = ex.connections.filter((c) => c.dir === '→').length;
        const tests = (g!.inc.get(n.id) || []).concat(g!.inc.get(n.file) || []).filter((e) => e.type === 'TESTS').length;
        // the reference's glass cards: dark teal glass, one lit teal card (callers), one gold card (relations)
        const TONE = {
          teal: { bg: 'linear-gradient(165deg, rgba(28,66,68,.94) 0%, rgba(10,30,32,.96) 72%)', sh: 'inset 0 1px 0 rgba(255,255,255,.09), inset 0 0 0 1px rgba(120,230,215,.14), 0 12px 24px -16px rgba(0,0,0,.85)', bar: '#3FD6C6', barGlow: '0 0 8px rgba(63,214,198,.6)', ic: '#7FE3D8', fg: '#A9C9C5' },
          lit: { bg: 'radial-gradient(130% 150% at 88% 78%, rgba(24,178,172,.62), rgba(24,178,172,0) 62%), linear-gradient(165deg, rgba(22,74,76,.96), rgba(8,30,32,.97))', sh: 'inset 0 2px 0 rgba(140,255,240,.65), inset 0 0 0 1px rgba(120,240,225,.3), 0 -3px 22px -8px rgba(70,240,225,.55), 0 12px 24px -16px rgba(0,0,0,.85)', bar: '#6FF3E4', barGlow: '0 0 12px rgba(111,243,228,.85)', ic: '#9FF5EA', fg: '#C9EEEA' },
          gold: { bg: 'radial-gradient(rgba(255,240,190,.10) 1px, transparent 1.3px) 0 0 / 6px 6px, linear-gradient(118deg, rgba(158,146,34,.82) 0%, rgba(98,100,52,.74) 46%, rgba(46,62,52,.82) 100%)', sh: 'inset 0 0 0 2px rgba(248,230,168,.95), inset 0 0 0 3.5px rgba(160,118,36,.55), inset 0 3px 12px rgba(255,240,190,.32), 0 0 24px rgba(240,200,90,.3), 0 12px 24px -14px rgba(0,0,0,.85)', bar: '#F6DC86', barGlow: '0 0 10px rgba(246,220,134,.8)', ic: '#F8E39B', fg: '#F3E7C2' },
        };
        const ICONS = {
          in: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
          out: 'M7 17L17 7M9 7h8v8',
          rel: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
          test: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
        };
        const card = (label: string, value: number, tone: keyof typeof TONE, icon: keyof typeof ICONS) => ({ key: label, label, value: String(value), path: ICONS[icon], ...TONE[tone] });
        return [card('Used by', ins, 'lit', 'in'), card('Uses', outs, 'teal', 'out'), card('Relations', ex.degree, 'gold', 'rel'), card('Tests', tests, 'teal', 'test')];
      })(),
      orb: n.kind === 'File' ? 'radial-gradient(circle at 34% 28%, #fff, #F07AA8 45%, #7A2148)' : /Class|Interface|Component/.test(n.kind) ? 'radial-gradient(circle at 34% 28%, #fff, #A68BFA 45%, #3B2584)' : n.kind === 'Route' ? 'radial-gradient(circle at 34% 28%, #fff, #F4A93A 45%, #7A4B0E)' : 'radial-gradient(circle at 34% 28%, #fff, #4FD69C 45%, #145C3E)',
      orbGlow: n.kind === 'File' ? 'rgba(240,122,168,.55)' : /Class|Interface|Component/.test(n.kind) ? 'rgba(166,139,250,.55)' : 'rgba(79,214,156,.5)',
      onAsk: () => a.send(`Explain ${n.name} and where it is used.`),
      onImpact: () => a.send(`What breaks if I change ${n.name}?`),
      onPath: () => {
        const from = a.lit.find((x) => x !== n.id && g!.nodes.get(x)?.kind !== 'File');
        a.send(from ? `How does ${g!.nodes.get(from)!.name} connect to ${n.name}?` : `What calls ${n.name}, and what does it call?`);
      },
      onPin: () => a.pin('docs.definition'),
      // files, folders and routes are not renamed here (a file rename moves imports; a route is a URL)
      canRename: n.kind !== 'File' && n.kind !== 'Folder' && n.kind !== 'Route',
      onRename: () => (a.ren.open ? a.renameClose() : a.renameOpen()),
      onClose: () => (a.renameClose(), a.pick(null)),
    };
  }
  // chat
  const known = (p: string): boolean => !!g && (g.facts.has(p) || g.nodes.has(p));
  out.askScrollRef = a.scrollRef;
  out.askInputRef = a.inputRef;
  out.askEmpty = a.msgs.length === 0;
  out.askSuggestions = ready ? suggestedQuestions(g!, 6).map((q, i) => ({ key: 'q' + i, label: q, onClick: () => a.send(q) })) : [];
  /**
   * A Quick Look pick removes the chip it came from. Once the thread renders without it, focus moves to the first chip
   * of the new "Explore more" row, or to the composer when no view remains, unless focus went somewhere else meanwhile.
   */
  const refocus = (chip: HTMLElement) => {
    let frames = 0;
    const step = () => {
      if (chip.isConnected) {
        if (++frames < 60) requestAnimationFrame(step);
        return;
      }
      if (document.activeElement && document.activeElement !== document.body) return;
      const next = a.scrollRef.current?.querySelector<HTMLElement>('[role="group"][aria-label="Explore more"] button');
      (next || a.inputRef.current)?.focus({ preventScroll: true });
    };
    requestAnimationFrame(step);
  };
  /** A Quick Look chip: in the empty chat, and in "Explore more" under the latest Quick Look result. */
  const starter = (id: string) => {
    const wdg = WIDGETS.find((x) => x.id === id)!;
    return {
      key: id,
      label: wdg.name,
      onClick: (e?: { currentTarget?: unknown }) => {
        const chip = e && e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
        a.pin(id);
        if (chip) refocus(chip);
      },
    };
  };
  out.askStarters = STARTERS.map(starter);
  const more = exploreMore(a.msgs, a.busy).map(starter);
  const lastMsg = a.msgs[a.msgs.length - 1];
  /** "See it as": three widgets that fit the question behind an answer. */
  const relatedFor = (m: any): { hasRelated: boolean; related: any[] } => {
    if (m.role !== 'assistant' || m.busy || m.error || !ready) return { hasRelated: false, related: [] };
    const i = a.msgs.indexOf(m);
    const q = (a.msgs.slice(0, i).reverse().find((x: any) => x.role === 'user') || { text: '' }).text || '';
    const ids = (RELATED.find(([re]) => re.test(q)) || [null, RELATED_DEFAULT])[1] as string[];
    const related = ids
      .map((id) => WIDGETS.find((x) => x.id === id))
      .filter(Boolean)
      .map((w: any) => {
        const cat = CATEGORIES.find((c) => c.id === w.cat);
        return { key: m.id + w.id, name: w.name, blurb: w.blurb, dot: light ? '#1D52DB' : glossy ? 'radial-gradient(circle at 34% 28%, #fff, #47DCCB 45%, #0B6F66)' : `radial-gradient(circle at 34% 28%, #fff, ${VOICE_DOT[(cat && cat.voice) || 'azure'] || '#3F7EF6'} 55%)`, onClick: () => a.pin(w.id) };
      });
    return { hasRelated: related.length > 0, related };
  };
  out.askMsgs = a.msgs.map((m) => {
    const fb = (o: string) => ({ bg: m.outcome === o ? 'var(--e-accent)' : 'var(--e-chip)', fg: m.outcome === o ? 'var(--e-on-accent)' : 'var(--e-text-2)' });
    return {
      key: m.id,
      isUser: m.role === 'user',
      isAnswer: m.role === 'assistant',
      isWidget: m.role === 'widget',
      text: m.text,
      blocks: m.role === 'user' ? [] : a.blocksFor(m),
      onCite: (file: string, line: number) => a.cite(file, line),
      known,
      isBusy: !!m.busy,
      thinking: !!m.busy && !m.text,
      hasError: !!m.error,
      error: m.error || '',
      meta: m.role === 'assistant' && !m.busy ? [m.model, m.ms ? `${(m.ms / 1000).toFixed(1)} s` : '', m.cost != null ? `$${m.cost < 0.01 ? m.cost.toFixed(4) : m.cost.toFixed(3)}` : '', m.evidence ? `${m.evidence.length} sources` : ''].filter(Boolean).join(' · ') : '',
      hasEvidence: m.role === 'assistant' && !!(m.evidence && m.evidence.length) && !m.busy,
      evChips: !glossy && m.role === 'assistant' && !!(m.evidence && m.evidence.length) && !m.busy,
      evCard: glossy && m.role === 'assistant' && !!(m.evidence && m.evidence.length) && !m.busy,
      evCount: String((m.evidence || []).length),
      evRows: (m.evidence || []).slice(0, 6).map((e, i) => ({ key: m.id + 'r' + e.n, name: e.name, at: e.at, title: `S${e.n} · ${e.at}`, bg: a.sel === e.id ? 'linear-gradient(100deg, rgba(233,194,123,.22), rgba(233,194,123,.06))' : 'rgba(255,255,255,.04)', sh: a.sel === e.id ? 'inset 0 0 0 1.5px rgba(233,194,123,.75), 0 0 18px rgba(233,194,123,.18)' : 'inset 0 0 0 1px rgba(140,240,225,.08)', onClick: () => (a.light([e.id, ...a.lit.filter((x) => x !== e.id)], 'source'), a.pick(e.id)) })),
      ...relatedFor(m),
      evidence: (m.evidence || []).map((e) => ({ key: m.id + e.n, label: `S${e.n} ${e.at.split('/').pop()}`, title: `${e.name} · ${e.at}`, onClick: () => (a.light([e.id, ...a.lit.filter((x) => x !== e.id)], 'source'), a.pick(e.id)) })),
      onLightAll: () => (a.light(m.lit || m.focus || [], 'answer'), (a.mode = 'answer'), a.changed()),
      showFb: m.role === 'assistant' && !m.busy && !m.error && !!m.memoryId,
      fbUseful: fb('useful'),
      fbDead: fb('dead_end'),
      fbCorrect: fb('corrected'),
      onUseful: () => a.feedback(m.id, 'useful'),
      onDead: () => a.feedback(m.id, 'dead_end'),
      onCorrect: () => a.feedback(m.id, 'corrected'),
      isCorrecting: a.corrector === m.id,
      widgetName: m.role === 'widget' ? m.name || WIDGETS.find((x) => x.id === m.widgetId)?.name || 'Widget' : '',
      hasMore: m === lastMsg && more.length > 0,
      more: m === lastMsg ? more : [],
    };
  });
  out.askCorrection = a.correction;
  out.onAskCorrection = (e: any) => ((a.correction = e.target.value), inputChanged());
  out.onAskSubmitCorrection = () => a.submitCorrection();
  out.onAskCancelCorrection = () => ((a.corrector = null), a.changed());
  out.askInput = a.input;
  out.onAskInput = (e: any) => ((a.input = e.target.value), inputChanged());
  out.onAskKey = (e: any) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      a.send();
    }
  };
  out.askBusy = a.busy;
  out.askIdle = !a.busy;
  out.onAskSend = () => a.send();
  out.onAskStop = () => a.stop();
  out.onAskNew = () => a.newChat();
  out.askSendBg = a.input.trim() && ready ? 'var(--e-accent)' : 'var(--e-chip)';
  out.askSendFg = a.input.trim() && ready ? '#fff' : 'var(--e-text-3)';
  // widget library
  out.askLibOpen = a.libOpen;
  out.onAskLib = () => ((a.libOpen = !a.libOpen), a.changed());
  out.onAskLibClose = () => ((a.libOpen = false), a.changed());
  out.askLibCats = CATEGORIES.map((c) => ({
    key: c.id,
    label: c.name,
    icon: c.icon,
    count: String(WIDGETS.filter((x) => x.cat === c.id).length),
    bg: a.libCat === c.id ? 'rgba(255,255,255,.14)' : 'transparent',
    onClick: () => ((a.libCat = c.id), a.changed()),
  }));
  const reg = (window as any).AIM_REGISTRY;
  out.askAimCount = reg && reg.items ? reg.items.length.toLocaleString() : '1,000';
  out.askAimBg = a.libCat === 'aim' ? 'rgba(255,255,255,.14)' : 'transparent';
  out.onAskAim = () => {
    a.libCat = 'aim';
    a.loadRegistry();
    a.changed();
  };
  out.askLibIsAim = a.libCat === 'aim';
  out.askLibIsCode = a.libCat !== 'aim';
  const cat = CATEGORIES.find((c) => c.id === a.libCat);
  out.askLibTitle = cat ? cat.name : 'AIMinds chat widgets';
  out.askLibBlurb = cat ? cat.blurb : 'The AIMinds visual library: 100 core and 900 domain chat widgets on one archetype runtime, shown with sample data.';
  out.askLibItems = WIDGETS.filter((x) => x.cat === a.libCat).map((x) => ({ key: x.id, name: x.name, blurb: x.blurb, type: x.type, onClick: () => a.pin(x.id) }));
  out.askLibFilter = a.libFilter;
  out.onAskLibFilter = (e: any) => ((a.libFilter = e.target.value), inputChanged());
  const q = a.libFilter.trim().toLowerCase();
  out.askAimLoading = a.libCat === 'aim' && !a.regReady;
  out.askAimItems =
    a.libCat === 'aim' && reg && reg.items
      ? reg.items
          .filter((x: any) => !q || `${x.name} ${x.category} ${(x.tags || []).join(' ')}`.toLowerCase().includes(q))
          .slice(0, 80)
          .map((x: any) => ({ key: x.id, name: x.name, blurb: `${x.category} · ${x.archetype}`, onClick: () => a.pinVisual(x.name, x.spec) }))
      : [];
  // the shared chat markup (AskChat.dc.html): the width switch belongs to this page's split, not to the drawer
  out.askWidthOn = out.pgAsk;
  out.askChat = Object.fromEntries(CHAT_KEYS.map((k) => [k, out[k]]));
}
