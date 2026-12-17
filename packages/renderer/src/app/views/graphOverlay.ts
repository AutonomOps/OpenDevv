/**
 * opendevv/app/views/graphOverlay.ts
 *
 * View values for OpenDevv-Graph in the OpenDevv shell:
 *   gx*      the overlay window over the flow canvas: explorer (left), canvas (centre), lookup / node details (right)
 *   gs*      the Settings section (switches, index status, re-index, open)
 *   gchip*   the header graph icon (always on AI Coding) with its status dot; it opens the glossy graph view
 *   gb*      the build-up view of a repository's first index (opendevv-graph/BuildUp.tsx)
 * Data comes from the CodeGraph of the open workspace (opendevv-graph) and the turn's stored lookup. In the glossy
 * view the Ask drawer shows the Ask Code chat (views/askcode.ts, AskChat.dc.html) on the same thread.
 */
import { paperColor } from '../../../../graph/src/paint';
import { knowledgeOf } from '../../../../graph/src/knowledge';
import { dataFlow, dataFlowText } from '../../../../graph/src/dataflow';
import { forgetRepo, loadRegistry, registerRepo, registryLinks, registrySummary } from '../../../../graph/src/contracts';
import { gitHooksGuide } from '../../../../graph/src/hooks';
import type { ViewCtx } from './ctx';
import { GX_KINDS } from '../graphStore';
import { allGraphs, isShared, shareGraph } from '../../../../graph/src/indexer';
import { crossQuery } from '../../../../graph/src/multi';
import { cancelLayout, sceneFor } from '../../../../graph/src/layout';
import { askCode } from './askcode';
import { KIND_COLOR, PALETTE, graphSkin, setGraphSkin, graphReport, wikiPages, areaSkills, toNodeLink, toGraphML, toMermaid, toCypher, reflectMarkdown, tokenBenchmark, type CodeGraph, type NodeKind } from '../../../../graph/src';

const fmt = (n: number): string => (n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
const RISK = { LOW: ['var(--e-green-soft)', 'var(--e-green-ink)'], MEDIUM: ['var(--e-amber-soft)', 'var(--e-amber-ink)'], HIGH: ['var(--e-red-soft)', 'var(--e-red-ink)'] } as Record<string, string[]>;
const KIND_LABEL: Record<string, string> = { File: 'Files', Class: 'Classes', Interface: 'Types', Function: 'Functions', Method: 'Methods', Component: 'Components', Hook: 'Hooks', Route: 'Routes' };

/** Settings switches shown as rows (id, title, description). */
const SWITCHES: [string, string, string][] = [
  ['graphOverlay', 'Show the lookup overlay', 'During a run the graph window opens over the flow, lights the code the request reaches, and closes a few seconds later.'],
  ['graphTools', 'Give agents graph tools', 'graph_query, graph_context, graph_impact and graph_trace join the agents\u2019 tool belt.'],
  ['graphImpact', 'Graph impact check after each build', 'detect_changes maps the changed symbols to the flows and callers they affect and briefs the evaluator.'],
];

export function graphOverlaySection(ctx: ViewCtx): void {
  const { st, s, out } = ctx;
  const es = st.es;
  const gx = st.eui.gx;
  const g: CodeGraph | null = st.graphNow();
  const on = !!es.graph;
  const ready = !!g && g.status === 'ready';
  const indexing = !!g && g.status === 'indexing';
  const stopped = !!g && g.status === 'cancelled';
  const pct = g && g.progress.total ? Math.round((g.progress.done / g.progress.total) * 100) : 0;

  /* ── header graph icon: always on AI Coding; with the graph off, a click turns it on ── */
  out.gchipShow = true;
  out.gchipLabel = !on ? 'Graph off' : !st.ws ? 'No repository' : !g ? 'Graph' : indexing ? `Indexing ${pct}%` : g.status === 'error' ? 'Graph error' : stopped ? 'Indexing cancelled' : g.stats.symbols ? `${fmt(g.stats.symbols)} symbols` : `${fmt(g.stats.files)} files`;
  out.gchipTitle = `Code graph: ${out.gchipLabel}. Open the graph of this repository`;
  out.gchipDot = !on || !g ? 'var(--e-text-4)' : indexing ? 'var(--e-amber)' : g.status === 'error' ? 'var(--e-red)' : stopped ? 'var(--e-text-3)' : 'var(--e-green)';
  out.gchipPulse = indexing ? 'opendevv-pulse 1.4s ease-in-out infinite' : 'none';
  out.onGchip = () => st.openGraphView();

  /* ── settings ── */
  out.gsOn = on;
  out.gsKnob = on ? '20px' : '2px';
  out.gsTrack = on ? 'var(--e-accent)' : 'var(--e-line)';
  out.onGsToggle = () => st.setE('graph', !on);
  out.gsRows = SWITCHES.map(([id, title, desc]) => {
    const v = es[id] !== false;
    return { key: id, title, desc, knob: v ? '18px' : '2px', track: v && on ? 'var(--e-accent)' : 'var(--e-line)', dim: on ? 1 : 0.5, onClick: () => on && st.setE(id, !v) };
  });
  out.gsStatus = !on
    ? 'Off. Turn it on to index the open repository.'
    : !st.ws
      ? 'Open a repository first.'
      : !g
        ? 'Starting…'
        : indexing
          ? `Indexing ${st.ws.name}: ${g.progress.phase} ${g.progress.total ? `${g.progress.done} of ${g.progress.total} files` : ''}`
          : g.status === 'error'
            ? `Could not index: ${g.error}`
            : stopped
              ? 'Indexing cancelled. Choose Re-index to start again.'
              : `${st.ws.name}: ${g.stats.files.toLocaleString()} files, ${g.stats.symbols.toLocaleString()} symbols, ${g.stats.edges.toLocaleString()} relations, ${g.stats.communities} clusters, ${g.stats.processes} flows · ${(g.stats.ms / 1000).toFixed(1)} s${g.stats.cached ? ` (${g.stats.cached} from cache)` : ''}${g.stats.truncated ? ` · capped at 4,000 files, ${g.stats.skipped.toLocaleString()} files skipped` : ''}${g.dirty.size ? ` · ${g.dirty.size} changed since` : ''}`;
  // the app-wide graph style (opendevv-graph/skin.ts); Ask Code follows it too
  const skin = graphSkin();
  const light = skin === 'light';
  const color = (c: string) => light ? paperColor(c) : c;
  out.gxSkin = skin;
  out.gxCanvasLegend = !light;
  out.gsSkins = (['regular', 'glossy', 'light'] as const).map((k) => ({
    key: k,
    label: k === 'light' ? 'Light' : k === 'regular' ? 'Regular' : 'Glossy',
    on: String(skin === k),
    onClick: () => setGraphSkin(k),
    bg: skin === k ? 'var(--e-card)' : 'transparent',
    sh: skin === k ? '0 1px 2px rgba(0,0,0,.12), inset 0 0 0 1px var(--e-line)' : 'none',
    dot: k === 'light' ? '#1D52DB' : k === 'regular' ? 'radial-gradient(circle at 35% 30%, #FFFFFF, #8CB6FF 50%, #1C3E9E)' : 'radial-gradient(circle at 35% 30%, #FFF3D6, #E9C27B 45%, #6B4C18)',
  }));
  out.gsMediaStatus = st.eui.graphMediaStatus || '';
  out.gsHasMedia = !!out.gsMediaStatus;
  out.onGsMedia = (e: any) => {
    const input = e.target;
    st.graphAddMedia(input.files ? Array.from(input.files) : []);
    input.value = '';
  };
  out.gsBusy = indexing;
  out.gsPct = (indexing ? Math.max(4, pct) : ready ? 100 : 0) + '%';
  out.gsCanAct = on && !!st.ws && !indexing;
  out.onGsReindex = () => st.graphSync(true);
  out.onGsOpen = () => st.openGraph(null, 'full');
  // downloads: report, wiki, area skills, exports, lessons and the token benchmark (knowledge graph / code graph outputs)
  const save = (name: string, text: string, type = 'text/markdown'): void => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const G = g && ready ? g : null;
  out.gsHasExports = !!G;
  // Grants and the query stay in memory. A captured click cannot grant a
  // replacement graph after a workspace switch, even with the same name.
  const shared = on ? allGraphs() : [];
  out.gsCanShare = !!G && !isShared(G);
  out.onGsShare = () => {
    if (G && st.graphNow() === G && st.es.graph) shareGraph(G, true);
    st.changed();
  };
  out.gsShared = shared.map((repo, i) => ({
    key: repo.repoId, name: `${i + 1}. ${repo.repoName} · ${repo.stats.files} files${repo === G ? ' · current' : ''}`,
    onRemove: () => { shareGraph(repo, false); st.changed(); },
  }));
  out.gsCanSearch = !!shared.length;
  if (!out.pgSettingsE || !shared.length) st.eui.graphSearch = '';
  const query = st.eui.graphSearch || '';
  out.gsQuery = query;
  out.onGsQuery = (event: Event) => {
    st.eui.graphSearch = (event.target as HTMLInputElement).value.slice(0, 160);
    st.onChange();
  };
  out.gsResults = query.trim() ? crossQuery(shared, query.trim(), 5).rows.map((r, i) => ({
    key: String(i), label: `${r.name} · ${r.repo} · ${r.at}`,
  })) : [];
  out.gsNoResults = !!query.trim() && !out.gsResults.length;
  // Saved contract snapshots are separate from live search grants.
  const regRows = registrySummary();
  const regLinks = registryLinks(loadRegistry()).length;
  out.gsRegistry = regRows.map((r) => ({
    key: r.key,
    name: r.name,
    sub: `${r.provides} provided · ${r.consumes} consumed · ${r.links} link${r.links === 1 ? '' : 's'}`,
    onForget: () => {
      forgetRepo(r.key);
      st.notify(`Forgot the contracts of ${r.name}.`);
      st.changed();
    },
  }));
  out.gsRegistryHas = regRows.length > 0;
  out.gsRegistryLabel = `Contract registry · ${regRows.length} repositor${regRows.length === 1 ? 'y' : 'ies'} · ${regLinks} cross-repository link${regLinks === 1 ? '' : 's'}`;
  out.gsExports = G
    ? [
        { key: 'report', label: 'Report', onClick: () => save('GRAPH_REPORT.md', graphReport(G)) },
        { key: 'wiki', label: 'Wiki', onClick: () => save('WIKI.md', wikiPages(G).map((p) => p.md).join('\n\n---\n\n')) },
        { key: 'skills', label: 'Area skills', onClick: () => save('AREA_SKILLS.md', areaSkills(G).map((s) => `<!-- .claude/skills/${s.name}/SKILL.md -->\n${s.md}`).join('\n\n')) },
        { key: 'json', label: 'graph.json', onClick: () => save('graph.json', toNodeLink(G), 'application/json') },
        { key: 'graphml', label: 'GraphML', onClick: () => save('graph.graphml', toGraphML(G), 'application/xml') },
        { key: 'mermaid', label: 'Mermaid map', onClick: () => save('architecture.mmd', toMermaid(G), 'text/plain') },
        { key: 'cypher', label: 'Cypher (Neo4j)', onClick: () => save('graph.cypher', toCypher(G), 'text/plain') },
        { key: 'lessons', label: 'Lessons', onClick: () => save('LESSONS.md', reflectMarkdown(st.ws ? st.ws.id : '', G)) },
        {
          key: 'contracts',
          label: 'Save and export contract registry',
          onClick: () => {
            if (!st.es.graph || st.graphNow() !== G || G.status !== 'ready') return;
            // registers this repository, then saves the whole registry and its cross-repository links
            const r = registerRepo(G, knowledgeOf(G));
            st.notify(`Registered ${r.contracts.length} contracts for ${G.repoName}: ${r.links} cross-repository link${r.links === 1 ? '' : 's'}${r.breaks.length ? `, ${r.breaks.length} would break a consumer` : ''}.`);
            save('contracts.json', JSON.stringify(loadRegistry(), null, 2), 'application/json');
          },
        },
        {
          key: 'dataflow',
          label: 'Data flow',
          onClick: () => {
            const k = knowledgeOf(G);
            save('DATAFLOW.md', k ? `# Data flow: ${G.repoName}\n\n\`\`\`\n${dataFlowText(dataFlow(G, k, { max: 120 }), 120)}\n\`\`\`\n` : 'The knowledge layer is still being built; try again in a moment.');
          },
        },
        { key: 'hooks', label: 'Git hooks', onClick: () => save('GIT_HOOKS.md', gitHooksGuide(G.repoName)) },
        {
          key: 'bench',
          label: 'Token benchmark',
          onClick: () => {
            const b = tokenBenchmark(G);
            save('TOKEN_BENCHMARK.md', [`# Token benchmark: ${G.repoName}`, '', `Whole repository: ${b.fullTokens.toLocaleString()} tokens. Average: graph answers are ${b.avgRatio}× smaller than the files they summarise.`, '', '| Question | File tokens | Answer tokens | Ratio |', '|---|---|---|---|', ...b.rows.map((r) => `| ${r.question} | ${r.corpusTokens} | ${r.answerTokens} | ${r.ratio}× |`)].join('\n'));
          },
        },
      ]
    : [];

  /* ── build-up: the first index drawn live; BuildUp.tsx follows the graph's events itself ── */
  const gbOwner = ((st as any)._gbOwner ||= { changed: () => st.changed() });
  out.gbOpen = !!(gx && gx.build && on && g);
  out.gbGraph = out.gbOpen ? g : null;
  // A separate layout owner, so closing or switching the overlay never cancels this arrangement (same scene cache).
  const gbScene = out.gbOpen && ready ? sceneFor(gbOwner, 'overlay', g!, 'full', [], GX_KINDS) : null;
  if (!out.gbOpen) cancelLayout(gbOwner, 'overlay');
  out.gbScene = gbScene && typeof gbScene !== 'string' ? gbScene : null;
  out.onGbCancel = () => st.gbCancel();
  out.onGbClose = () => st.gbClose();
  out.onGbAsk = () => st.gbOpen(true);
  out.onGbExplore = () => st.gbOpen(false);

  /* ── overlay ── */
  out.gxOpen = !!(gx && gx.open && on);
  // The Ask drawer selects through the shared Ask Code thread; follow its picks while the drawer is open.
  const glossyView = !!(gx && gx.glossy);
  const askOpen = out.gxOpen && glossyView && !!gx.ask;
  const chat = st.askCode ? askCode(st) : null;
  if (chat) chat.onSelect = askOpen ? (id: string | null) => { if (st.eui.gx.open && st.eui.gx.ask) st.eui.gx.sel = id; } : null;
  if (!out.gxOpen) {
    cancelLayout(st, 'overlay');
    out.gxScene = null;
    return;
  }
  const turn = gx.turnId && s ? (s.turns || []).find((t: any) => t.id === gx.turnId) : null;
  const look = turn && turn.graphLookup ? turn.graphLookup : null;
  const lookup = gx.mode === 'lookup' && !!look;
  out.gxLookup = lookup;
  out.gxFull = !lookup;
  // side panels give way to the canvas on narrow windows
  const W = typeof window !== 'undefined' ? window.innerWidth : 1440;
  // the glossy view keeps the canvas alone unless Details is on, and the Ask drawer takes the right column
  out.gxShowLeft = W >= 900 && (!glossyView || !!gx.details);
  out.gxShowRight = W >= 1100 && (!glossyView || !!gx.details) && !askOpen;
  out.gxAskOpen = askOpen;
  out.gxCols = `${out.gxShowLeft ? '220px ' : ''}minmax(0,1fr)${out.gxShowRight ? ' 310px' : ''}${askOpen ? ` minmax(320px,${W >= 1280 ? 420 : 360}px)` : ''}`;
  out.gxGlossy = glossyView;
  out.gxRegularChrome = !glossyView;
  out.gxCanvasSkin = glossyView ? 'glossy' : undefined;
  if (glossyView) out.gxSkin = 'glossy';
  out.gxSurface = glossyView ? 'radial-gradient(900px 500px at 30% -10%, #14423F, rgba(20,66,63,0) 60%), #061416' : '';
  out.gxBorder = glossyView ? 'rgba(140,240,225,.16)' : '';
  out.gxDetailsOn = !!gx.details;
  out.gxDetailsBg = gx.details ? 'rgba(140,240,225,.16)' : 'transparent';
  out.gxAskBg = askOpen ? 'linear-gradient(180deg,#9FF5EA,#47DCCB)' : 'linear-gradient(180deg,#7FF0E2,#2FB8A8)';
  out.onGxDetails = () => st.gxOpen({ details: !gx.details, pinned: true });
  out.onGxAsk = () => st.gxOpen({ ask: !gx.ask, pinned: true });
  out.gxNoSelLookup = lookup && !gx.sel;
  out.gxNoSelFull = !lookup && !gx.sel;
  out.gxReady = ready;
  out.gxIndexing = !ready;
  out.gxIndexNote = !g ? 'Starting the index…' : g.status === 'error' ? 'Indexing failed: ' + g.error : stopped ? 'Indexing cancelled. Open the graph from the header to index again.' : `Indexing ${g.repoName}: ${g.progress.phase}${g.progress.total ? ` · ${g.progress.done}/${g.progress.total} files` : ''}`;
  out.gxTitle = lookup ? 'OpenDevv-Graph lookup' : 'OpenDevv-Graph';
  out.gxSub = lookup ? `“${look.prompt.slice(0, 110)}${look.prompt.length > 110 ? '…' : ''}”` : g ? `${g.repoName} · ${fmt(g.stats.files)} files · ${fmt(g.stats.symbols)} symbols · ${fmt(g.stats.edges)} relations` : '';
  out.gxLive = !!(st.running && turn && turn.status === 'running');
  out.gxPinned = !!gx.pinned;
  out.gxPinLabel = gx.pinned ? 'Pinned' : 'Pin';
  out.onGxPin = () => st.gxOpen({ pinned: !gx.pinned });
  out.onGxClose = () => st.closeGraph();
  // Only a pointer that moves over the overlay keeps an auto-opened one open. The browser also reports an enter
  // when the panel pops up under a resting pointer (still on Send), which is not interest in the graph.
  out.onGxMove = () => {
    gx.hover = true;
  };
  out.onGxLeave = () => {
    gx.hover = false;
  };
  out.gxModes = [
    ['lookup', 'This prompt', !!look],
    ['full', 'Whole repo', true],
  ].map(([id, label, ok]: any) => ({
    key: id,
    label,
    bg: (id === 'lookup') === lookup ? (light ? '#FFFFFF' : 'rgba(255,255,255,.16)') : 'transparent',
    fg: light ? '#17253A' : (id === 'lookup') === lookup ? '#FFFFFF' : '#9FB0D8',
    shadow: 'none',
    dim: ok ? 1 : 0.45,
    onClick: () => ok && st.gxOpen({ mode: id, sel: null, pinned: true, litN: id === 'lookup' && look ? look.lit.length : 0 }),
  }));
  const kinds: NodeKind[] = gx.kinds && gx.kinds.length ? gx.kinds : GX_KINDS;
  const scene = g && ready ? sceneFor(st, 'overlay', g, lookup ? 'lookup' : 'full', lookup ? look.lit : g.lit.ids, kinds, gx.colorBy) : null;
  if (!scene) cancelLayout(st, 'overlay');
  if (typeof scene === 'string') {
    out.gxReady = false;
    out.gxIndexing = true;
    out.gxIndexNote = scene;
  }
  if (!g || !scene || typeof scene === 'string') {
    out.gxScene = null;
    out.gxCountOn = false;
    out.gxCount = '';
    out.gxColorLabel = '';
    out.gxKinds = [];
    out.gxLegend = [];
    out.gxHasLegend = false;
    out.gxFiles = [];
    out.gxFilesTitle = '';
    out.gxHasSel = false;
    out.gxNoSelLookup = false;
    out.gxNoSelFull = false;
    return;
  }
  const liveLit = g.lit.at > (look ? look.at : 0) && g.lit.source !== 'lookup' ? g.lit.ids : [];
  out.gxScene = scene;
  // the glossy view's canvas draws its own legend there; its minimal chrome leaves the count out
  out.gxCountOn = !glossyView;
  out.gxLit = lookup ? [...look.lit.slice(0, gx.litN || 0), ...(out.gxLive ? liveLit : [])] : g.lit.ids;
  out.gxSel = gx.sel;
  out.onGxPick = (id: string | null) => {
    st.gxOpen({ sel: id, pinned: true });
    if (askOpen) askCode(st).pick(id);
  };
  out.gxCount = `${scene.nodes.length.toLocaleString()} of ${scene.total.toLocaleString()} nodes${lookup ? ` · ${Math.min(gx.litN || 0, look.lit.length)} lit` : ''}`;
  out.gxColorLabel = gx.colorBy === 'kind' ? 'Colour: type' : 'Colour: cluster';
  out.onGxColor = () => st.gxOpen({ colorBy: gx.colorBy === 'kind' ? 'cluster' : 'kind' });

  /* left: explorer */
  out.gxKinds = GX_KINDS.map((k) => {
    const onK = kinds.includes(k);
    return {
      key: k,
      label: KIND_LABEL[k] || k,
      color: color(KIND_COLOR[k]),
      bg: onK ? (light ? '#EAF1FF' : 'rgba(255,255,255,.12)') : 'transparent',
      fg: light ? (onK ? '#173D84' : '#55637A') : onK ? '#E6ECFF' : '#6F7DA6',
      onClick: () => {
        const next = onK ? kinds.filter((x) => x !== k) : [...kinds, k];
        st.gxOpen({ kinds: next.length ? next : GX_KINDS });
      },
    };
  });
  out.gxLegend = scene.legend.map((c) => ({ key: c.id, label: c.label, color: color(c.color), count: String(c.count) }));
  out.gxHasLegend = gx.colorBy !== 'kind' && scene.legend.length > 0;
  const litFiles = lookup ? look.files.map((f: any) => f.path) : [];
  const fanIn = (p: string): number => g.incoming(p, ['IMPORTS']).length;
  const files = lookup ? litFiles : [...g.files.map((f) => f.path)].filter((p) => g.nodes.get(p)).sort((a, b) => fanIn(b) - fanIn(a)).slice(0, 40);
  out.gxFiles = files.map((p: string, i: number) => {
    const n = g.nodes.get(p);
    const lit = lookup && i < Math.ceil(((gx.litN || 0) / Math.max(1, look.lit.length)) * files.length + 0.5);
    return {
      key: p,
      name: p.split('/').pop(),
      dir: p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '',
      dot: lit ? color(n && n.community != null ? PALETTE[n.community % PALETTE.length] : '#5B8CFF') : light ? '#A3B2C7' : 'rgba(255,255,255,.18)',
      weight: lit ? 600 : 450,
      bg: gx.sel === p ? 'rgba(91,140,255,.18)' : 'transparent',
      onClick: () => st.gxOpen({ sel: p, pinned: true }),
    };
  });
  out.gxFilesTitle = lookup ? 'Sent to the agents' : 'Most imported files';

  /* right: lookup, node details, or repo summary */
  const sel = gx.sel ? g.nodes.get(gx.sel) : null;
  out.gxHasSel = !!sel;
  if (sel) {
    const edgeRow = (id: string, conf: number, type: string) => {
      const o = g.nodes.get(id);
      return { key: id + type, name: o ? o.name : id, where: o ? (o.line ? `${o.file.split('/').pop()}:${o.line}` : o.file) : '', type: type.toLowerCase(), conf: conf < 0.9 ? `~${conf}` : '', onClick: () => st.gxOpen({ sel: id }) };
    };
    const inc = g.incoming(sel.id).filter((e) => !['DEFINES', 'CONTAINS', 'MEMBER_OF'].includes(e.type));
    const outE = g.outgoing(sel.id).filter((e) => !['DEFINES', 'CONTAINS'].includes(e.type));
    out.gxSelName = sel.name;
    out.gxSelKind = sel.kind;
    out.gxSelWhere = sel.line ? `${sel.file}:${sel.line}-${sel.end}` : sel.file || sel.id.replace(/^dir:/, '');
    out.gxSelSig = sel.sig || '';
    out.gxHasSelSig = !!sel.sig;
    out.gxSelDoc = sel.doc || '';
    out.gxHasSelDoc = !!sel.doc;
    out.gxSelCluster = sel.community != null && g.communities[sel.community] ? g.communities[sel.community].label : '';
    out.gxSelIn = inc.slice(0, 10).map((e) => edgeRow(e.from, e.confidence, e.type));
    out.gxSelOut = outE.slice(0, 10).map((e) => edgeRow(e.to, e.confidence, e.type));
    out.gxSelInN = `${inc.length} incoming`;
    out.gxSelOutN = `${outE.length} outgoing`;
    out.gxSelFlows = (g.procOf.get(sel.id) || []).slice(0, 4).map((pid) => {
      const p = g.processById(pid)!;
      return { key: pid, text: p.steps.map((id) => g.nodes.get(id)?.name || id).join(' → ') };
    });
    out.gxHasSelFlows = out.gxSelFlows.length > 0;
    out.onGxBack = () => st.gxOpen({ sel: null });
  }
  if (lookup) {
    out.gxTerms = look.terms.slice(0, 12).map((t: string) => ({ key: t, text: t }));
    out.gxSyms = look.symbols.slice(0, 10).map((x: any) => ({ key: x.id, name: x.name, kind: x.kind, where: `${x.file.split('/').pop()}:${x.line}`, score: x.score.toFixed(2), onClick: () => st.gxOpen({ sel: x.id, pinned: true }) }));
    out.gxFlows = look.processes.map((p: any, i: number) => ({ key: i, text: p.steps.map((id: string) => g.nodes.get(id)?.name || id.split('#').pop()).join(' → ') }));
    out.gxHasFlows = out.gxFlows.length > 0;
    out.gxImpact = look.impact.map((x: any) => ({ key: x.target, name: x.name, text: `${x.affected} dependants · ${x.files} files · ${x.flows} flows`, risk: x.risk, bg: (RISK[x.risk] || RISK.LOW)[0], fg: (RISK[x.risk] || RISK.LOW)[1] }));
    out.gxHasImpact = out.gxImpact.length > 0;
    out.gxLookNote = `${look.lit.length} nodes lit in ${look.ms} ms · ${look.files.length} files and ${look.symbols.length} symbols went into the agents\u2019 context`;
  } else {
    out.gxStats = [
      ['Files', g.stats.files],
      ['Symbols', g.stats.symbols],
      ['Relations', g.stats.edges],
      ['Clusters', g.stats.communities],
      ['Flows', g.stats.processes],
    ].map(([k, v]: any) => ({ key: k, k, v: Number(v).toLocaleString() }));
    out.gxClusters = g.communities.slice(0, 8).map((c) => ({ key: c.id, label: c.label, color: color(PALETTE[c.id % PALETTE.length]), text: `${c.members.length} symbols · cohesion ${c.cohesion}` }));
    out.gxEntry = g.processes.slice(0, 6).map((p) => ({ key: p.id, text: p.name, kind: p.kind, onClick: () => st.gxOpen({ sel: p.entry, pinned: true }) }));
    out.gxLastLit = g.lit.ids.length ? `Last used by ${g.lit.source.replace('_', ' ')} · ${g.lit.ids.length} nodes` : 'Agents have not queried the graph in this session yet.';
  }
}
