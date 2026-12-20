/**
 * extras/codeviz/view.ts
 *
 * vizView(): CodeVizController state → flat values for "Extras - CodeViz AI.dc.html": the health band, the view
 * tabs, the canvas (graph, dependency cards or the traced flow), the inspector card for the selection, findings,
 * the ask dock and the export menu.
 */
import { connectionLabel, enableTestMode } from '../ai';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { SUGGESTIONS, VIZ_TABS, type CodeVizController, type VizTab } from './controller';
import { callEntries, groupColors, hotspots, LAYERS, layerOf, PALETTE } from './views';

type Item = { key: string; label: string; sub?: string; onClick?: () => void; clickable: boolean };

const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  ok: { label: 'used', bg: 'rgba(95,211,141,.14)', fg: '#7EE2A8' },
  unused: { label: 'unused', bg: 'rgba(245,185,113,.16)', fg: '#F5B971' },
  undeclared: { label: 'undeclared', bg: 'rgba(255,107,107,.16)', fg: '#FF9A9A' },
  tooling: { label: 'tooling', bg: 'rgba(148,163,184,.16)', fg: '#B8C2D6' },
  builtin: { label: 'built-in', bg: 'rgba(148,163,184,.12)', fg: '#93A0B8' },
};

export function vizView(c: CodeVizController) {
  const f = featureById('codeviz');
  const a = c.analysis;
  const conn = connectionLabel();
  const g = c.tab === 'dependencies' || c.tab === 'flow-diagrams' ? null : c.graph();
  const code = a ? a.files.filter((x) => x.isCode) : [];
  const metrics = a ? [...a.metrics.values()] : [];
  const orphans = metrics.filter((m) => m.orphan).length;
  const hot = a ? hotspots(a, 1)[0] : '';
  const pk = a ? a.packages.filter((p) => p.status !== 'builtin') : [];
  const hl = c.opts.highlight;
  const metric = (key: string, label: string, value: string, sub: string, tone: string, highlight?: typeof hl) => ({
    key, label, value, sub, tone, on: !!highlight && hl === highlight, clickable: !!highlight,
    bg: highlight && hl === highlight ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.08)',
    onClick: highlight ? () => { if (c.tab !== 'code-graphs') c.setTab('code-graphs'); c.setOpt('highlight', hl === highlight ? '' : highlight); } : () => {},
  });
  const colors = a ? groupColors(a) : new Map<string, string>();
  const p = c.proj.project;

  return {
    title: f ? f.label : 'CodeViz AI',
    blurb: f ? f.blurb : '',
    robot: f ? f.robot : 'bot-researcher',
    // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
    heroIcon: f ? f.icon : '',
    robotColor: objectColor(f ? f.robot : 'bot-researcher'),
    connLabel: conn || 'No model connected',
    connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
    projectName: p ? p.name : 'No project',
    projectMeta: a ? `${code.length} code files · analysed in ${a.ms} ms` : c.status || (c.indexError ? 'Index unavailable' : 'Choose a project'),
    pickerOpen: c.pickerOpen,
    onTogglePicker: () => { c.pickerOpen = !c.pickerOpen; c.changedNow(); },
    picker: c.proj.view(),
    analysing: c.isIndexing,
    onCancelIndex: () => c.cancelIndex(),
    indexError: c.indexError,
    onRetryIndex: () => c.retryIndex(),
    linkNotice: c.linkNotice,
    canConfirmLink: !!c.confirmLink,
    onConfirmLink: c.confirmLink,
    onDismissLink: () => c.select(null),
    canLink: !!c.selectionLink,
    onCopyLink: () => c.copy(c.selectionLink, 'File link copied'),
    ready: !!a,

    metrics: a ? [
      metric('files', 'Files', String(code.length), `${code.filter((x) => x.isTest).length} tests`, '#FFFFFF'),
      metric('loc', 'Lines', code.reduce((n, x) => n + x.loc, 0).toLocaleString(), 'of code', '#FFFFFF'),
      metric('imports', 'Imports', String(a.edges.length), `${a.edges.filter((e) => e.typeOnly).length} type-only`, '#FFFFFF'),
      metric('cycles', 'Cycles', String(a.cycles.length), a.cycles.length ? `${a.cycles.flat().length} files involved` : 'none, good', a.cycles.length ? '#FFB4B4' : '#B6F2CC', 'cycles'),
      metric('orphans', 'Orphans', String(orphans), 'nothing imports them', orphans ? '#FFE2B8' : '#FFFFFF', 'orphans'),
      metric('entries', 'Entry points', String(metrics.filter((m) => m.entry).length), 'where flows start', '#FFFFFF', 'entries'),
      metric('depth', 'Longest chain', String(a.maxDepth), 'import hops', '#FFFFFF'),
      metric('hot', 'Top hotspot', hot ? hot.split('/').pop() || hot : '—', hot ? `used by ${a.metrics.get(hot)?.fanIn || 0}` : '', '#FFE2B8', 'hotspots'),
    ] : [],

    tabs: VIZ_TABS.map((t) => ({ key: t.id, label: t.label, hint: t.hint, on: t.id === c.tab, bg: t.id === c.tab ? 'var(--e-text)' : 'transparent', fg: t.id === c.tab ? 'var(--e-card)' : 'var(--e-text-2)', ai: !t.local, onClick: () => c.setTab(t.id as VizTab) })),
    tabHint: (VIZ_TABS.find((t) => t.id === c.tab) || VIZ_TABS[0]).hint,

    /* canvas */
    isGraph: !!g,
    isDeps: c.tab === 'dependencies',
    isFlow: c.tab === 'flow-diagrams',
    isCodeGraph: c.tab === 'code-graphs',
    isCalls: c.tab === 'call-trees',
    graph: g,
    selected: c.selected || '',
    focus: c.focus,
    onSelect: (id: string | null) => c.select(id),
    onReady: (api: { svg: () => string; fit: () => void }) => { c.graphApi = api; },
    graphNote: g ? g.note : '',
    hasNote: !!(g && g.note && g.nodes.length),
    colorModes: (['folder', 'heat', 'instability'] as const).map((m) => ({ key: m, label: m === 'folder' ? 'Folder' : m === 'heat' ? 'Fan-in heat' : 'Instability', bg: c.opts.colorBy === m ? '#FFFFFF' : 'transparent', fg: c.opts.colorBy === m ? '#0A1222' : 'rgba(230,236,247,.75)', onClick: () => c.setOpt('colorBy', m) })),
    filterToggles: ([['tests', 'Tests'], ['orphans', 'Orphans'], ['packages', 'Packages']] as const).map(([k, label]) => ({ key: k, label, on: !!c.opts[k], bg: c.opts[k] ? 'rgba(76,132,255,.28)' : 'rgba(255,255,255,.06)', border: c.opts[k] ? '#4C84FF' : 'rgba(255,255,255,.12)', onClick: () => c.setOpt(k, !c.opts[k]) })),
    focusModes: [0, 1, 2].map((n) => ({ key: n, label: n ? `${n} hop${n > 1 ? 's' : ''}` : 'All', bg: c.focus === n ? '#FFFFFF' : 'transparent', fg: c.focus === n ? '#0A1222' : 'rgba(230,236,247,.75)', onClick: () => { c.focus = n; c.changedNow(); } })),
    hasSelection: !!c.selected,
    legend: c.tab === 'architecture' ? LAYERS.map((l) => ({ key: l.id, label: l.label, color: l.color }))
      : c.tab === 'state-flow' ? [{ key: 'c', label: 'Component', color: '#4C84FF' }, { key: 'h', label: 'Hook / store', color: '#A78BFA' }, { key: 'x', label: 'Context', color: '#06B6D4' }]
      : c.opts.colorBy === 'folder' ? [...colors].slice(0, 8).map(([k, v]) => ({ key: k, label: k, color: v }))
      : [{ key: 'lo', label: c.opts.colorBy === 'heat' ? 'Few dependants' : 'Stable', color: PALETTE[0] }, { key: 'mid', label: '', color: '#F5B971' }, { key: 'hi', label: c.opts.colorBy === 'heat' ? 'Many dependants' : 'Unstable', color: '#FF6B6B' }],
    hasLegend: !!g && g.nodes.length > 0,

    /* call tree */
    entries: a ? callEntries(a).map((e) => ({ key: e.id, label: `${e.name}() · ${e.file.split('/').pop()}` })) : [],
    entry: c.entry,
    onEntry: (e: { target: { value: string } }) => { c.entry = e.target.value; c.selected = null; c.changedNow(); },
    depths: [2, 3, 4, 6].map((n) => ({ key: n, label: String(n), bg: c.callDepth === n ? '#FFFFFF' : 'transparent', fg: c.callDepth === n ? '#0A1222' : 'rgba(230,236,247,.75)', onClick: () => { c.callDepth = n; c.changedNow(); } })),

    /* dependencies */
    ...depsPart(c),

    /* traced flow */
    flowPrompt: c.flowPrompt,
    onFlowPrompt: (e: { target: { value: string } }) => { c.flowPrompt = e.target.value; c.changedNow(); },
    onFlowKey: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); c.traceFlow(); } },
    onTrace: () => c.traceFlow(),
    flowBusy: c.flowBusy,
    flowIdle: !c.busy,
    flowCode: c.flowCode,
    flowLive: c.flowBusy,
    hasFlow: !!c.flowCode,
    flowEmpty: !c.flowCode && !c.busy,
    flowWaiting: c.flowBusy && !c.flowCode,
    flowTitle: c.flowTitle,
    flowNotes: c.flowNotes.map((n, i) => ({ key: i, text: n })),
    hasFlowNotes: c.flowNotes.length > 0 && !c.flowBusy,
    onFlowRendered: (svg: string) => { c.flowSvg = svg; },
    flowSuggestions: SUGGESTIONS['flow-diagrams'].map((s, i) => ({ key: i, label: s, onClick: () => { c.flowPrompt = s; c.traceFlow(); } })),
    flowFiles: c.flowCode || c.flowBusy ? c.proj.files.map((x) => ({ key: x.path, label: x.path.split('/').pop() || x.path })) : [],

    /* inspector */
    ...inspector(c),

    /* findings */
    findings: findings(c),

    /* ask dock */
    query: c.query,
    onQuery: (e: { target: { value: string } }) => { c.query = e.target.value; c.changedNow(); },
    onQueryKey: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); c.ask(); } },
    onAsk: () => c.ask(),
    asking: c.asking || (c.flowBusy && c.tab !== 'flow-diagrams'),
    askIdle: !c.busy,
    onStop: () => c.stop(),
    suggestions: SUGGESTIONS[c.tab].map((s, i) => ({ key: i, label: s, onClick: () => c.ask(s) })),
    hasAnswer: !!c.answer || c.asking,
    answer: c.answer,
    answerTitle: c.answerTitle,
    answerWaiting: c.asking && !c.answer,
    onClearAnswer: () => { c.answer = ''; c.changedNow(); },
    onCopyAnswer: () => c.copy(c.answer, 'Answer copied'),

    /* messages + export */
    status: c.status,
    hasError: !!c.error,
    error: c.error,
    notConnected: c.notConnected,
    onTestMode: () => { enableTestMode(); c.notConnected = false; c.changedNow(); },
    hasFlash: !!c.flash,
    flash: c.flash,
    exportOpen: c.exportOpen,
    onToggleExport: () => { c.exportOpen = !c.exportOpen; c.changedNow(); },
    onExportSvg: () => c.exportSvg(),
    onExportPng: () => c.exportPng(),
    onExportJson: () => c.exportJson(),
    onExportMd: () => c.exportMarkdown(),
    onExportMermaid: () => c.exportMermaid(),
  };
}

function depsPart(c: CodeVizController) {
  const a = c.analysis;
  const list = a ? a.packages.filter((p) => p.status !== 'builtin') : [];
  const count = (s: string) => list.filter((p) => p.status === s).length;
  const shown = list.filter((p) => c.depFilter === 'all' || p.status === c.depFilter);
  const maxUsers = Math.max(1, ...list.map((p) => p.users.length));
  return {
    depFilters: (['all', 'ok', 'unused', 'undeclared', 'tooling'] as const).map((k) => ({ key: k, label: `${k === 'all' ? 'All' : STATUS[k].label} · ${k === 'all' ? list.length : count(k)}`, bg: c.depFilter === k ? 'var(--e-text)' : 'var(--e-card)', fg: c.depFilter === k ? 'var(--e-card)' : 'var(--e-text-2)', onClick: () => { c.depFilter = k; c.changedNow(); } })),
    depCards: shown.map((p) => ({
      key: p.name, name: p.name, kind: p.kind, status: STATUS[p.status].label, statusBg: STATUS[p.status].bg, statusFg: STATUS[p.status].fg,
      users: `${p.users.length} file${p.users.length === 1 ? '' : 's'}`, barW: Math.round((p.users.length / maxUsers) * 100) + '%',
      usersList: p.users.slice(0, 3).map((u) => u.split('/').pop()).join(', ') + (p.users.length > 3 ? ` +${p.users.length - 3}` : ''),
      on: c.selected === 'pkg:' + p.name, border: c.selected === 'pkg:' + p.name ? '#4C84FF' : 'rgba(255,255,255,.08)',
      onClick: () => c.select(c.selected === 'pkg:' + p.name ? null : 'pkg:' + p.name),
    })),
    hasDeps: shown.length > 0,
    depSummary: list.length ? `${count('ok')} used · ${count('unused')} unused · ${count('undeclared')} undeclared · ${count('tooling')} tooling-only` : 'No packages found.',
  };
}

function inspector(c: CodeVizController) {
  const a = c.analysis;
  const id = c.selected;
  const none = { hasInspector: false, inspTitle: '', inspKind: '', inspPath: '', inspStats: [] as { key: string; k: string; v: string }[], inspSections: [] as { key: string; label: string; items: Item[] }[], canExplain: false, canAmplify: false, onExplain: () => {}, onAmplify: () => {}, onCopyPath: () => {}, onCloseInspector: () => {} };
  if (!a || !id) return none;
  const go = (p: string) => () => c.select(p);
  const close = () => c.select(null);
  const file = a.byPath.get(id) || (id.includes('#') ? a.byPath.get(id.slice(0, id.lastIndexOf('#'))) : undefined);
  if (id.startsWith('pkg:')) {
    const p = a.packages.find((x) => 'pkg:' + x.name === id);
    if (!p) return none;
    return { ...none, hasInspector: true, inspTitle: p.name, inspKind: `package · ${p.kind}`, inspPath: STATUS[p.status].label, inspStats: [{ key: 'u', k: 'Used by', v: String(p.users.length) }, { key: 'd', k: 'Declared', v: p.declared ? 'yes' : 'no' }],
      inspSections: [{ key: 'users', label: 'Imported by', items: p.users.slice(0, 16).map((u) => ({ key: u, label: u, onClick: go(u), clickable: true })) }], onCloseInspector: close, onCopyPath: () => c.copy(p.name) };
  }
  if (file && a.byPath.has(id)) {
    const m = a.metrics.get(file.path);
    const imports = a.edges.filter((e) => e.from === file.path).map((e) => ({ key: e.to, label: e.to, sub: e.names.slice(0, 4).join(', '), onClick: go(e.to), clickable: true }));
    const usedBy = a.edges.filter((e) => e.to === file.path).map((e) => ({ key: e.from, label: e.from, onClick: go(e.from), clickable: true }));
    const ext = [...new Set(a.external.filter((e) => e.from === file.path).map((e) => e.pkg))].map((n) => ({ key: 'p' + n, label: n, onClick: go('pkg:' + n), clickable: c.opts.packages || c.tab === 'dependencies' }));
    const sections = [
      { key: 'in', label: `Used by · ${usedBy.length}`, items: usedBy.slice(0, 14) },
      { key: 'out', label: `Imports · ${imports.length}`, items: imports.slice(0, 14) },
      { key: 'pk', label: `Packages · ${ext.length}`, items: ext.slice(0, 10) },
      { key: 'fn', label: `Functions · ${file.functions.length}`, items: file.functions.slice(0, 14).map((x) => ({ key: x.name, label: `${x.name}()`, sub: [x.async ? 'async' : '', ...x.effects, `line ${x.line}`].filter(Boolean).join(' · '), onClick: () => { c.entry = `${file.path}#${x.name}`; c.setTab('call-trees'); c.select(`${file.path}#${x.name}`); }, clickable: true })) },
      ...(file.routes.length ? [{ key: 'rt', label: `Routes · ${file.routes.length}`, items: file.routes.map((r) => ({ key: r, label: r, clickable: false })) }] : []),
      ...(file.state.length ? [{ key: 'st', label: `State · ${file.state.length}`, items: file.state.map((s) => ({ key: s.name, label: s.name, sub: s.kind, clickable: false })) }] : []),
    ].filter((s) => s.items.length);
    return {
      hasInspector: true, inspTitle: file.path.split('/').pop() || file.path, inspKind: `${layerOf(file)} · ${file.lang}`, inspPath: file.path,
      inspStats: [
        { key: 'loc', k: 'Lines', v: String(file.loc) }, { key: 'cx', k: 'Complexity', v: String(file.complexity) },
        { key: 'in', k: 'Fan-in', v: String(m ? m.fanIn : 0) }, { key: 'out', k: 'Fan-out', v: String(m ? m.fanOut : 0) },
        { key: 'i', k: 'Instability', v: m ? m.instability.toFixed(2) : '0' }, { key: 'fx', k: 'Effects', v: file.effects.join(', ') || 'none' },
      ],
      inspSections: sections,
      canExplain: !c.busy, onExplain: () => c.explain(file.path),
      canAmplify: true, onAmplify: () => c.openInAmplify(file.path),
      onCopyPath: () => c.copy(file.path, 'Path copied'),
      onCloseInspector: close,
    };
  }
  if (id.includes('#') && file) {
    const name = id.slice(id.lastIndexOf('#') + 1);
    const fn = file.functions.find((x) => x.name === name);
    if (!fn) return none;
    return { ...none, hasInspector: true, inspTitle: `${name}()`, inspKind: `function${fn.async ? ' · async' : ''}`, inspPath: `${file.path}:${fn.line}`,
      inspStats: [{ key: 'c', k: 'Calls', v: String(fn.calls.length) }, { key: 'e', k: 'Effects', v: fn.effects.join(', ') || 'none' }, { key: 'x', k: 'Exported', v: fn.exported ? 'yes' : 'no' }],
      inspSections: [{ key: 'calls', label: 'Calls', items: fn.calls.slice(0, 18).map((x) => ({ key: x, label: `${x}()`, clickable: false })) }],
      canExplain: !c.busy, onExplain: () => c.ask(`Explain ${name}() in ${file.path}: what it does, what it calls, its side effects and its failure modes.`, `Explain ${name}()`),
      onCopyPath: () => c.copy(`${file.path}:${fn.line}`, 'Location copied'), onCloseInspector: close };
  }
  if (c.tab === 'architecture') {
    const files = a.files.filter((x) => layerOf(x) === id);
    const layer = LAYERS.find((l) => l.id === id);
    const pkgs = id === 'external' ? a.packages.filter((p) => p.status !== 'builtin' && p.status !== 'tooling' && p.users.length) : [];
    return { ...none, hasInspector: true, inspTitle: layer ? layer.label : id, inspKind: 'layer', inspPath: id === 'external' ? `${pkgs.length} packages` : `${files.length} files`, inspStats: [],
      inspSections: [{ key: 'files', label: id === 'external' ? 'Packages' : 'Files', items: (id === 'external' ? pkgs.map((p) => ({ key: p.name, label: p.name, sub: `${p.users.length} files`, clickable: false })) : files.slice(0, 20).map((x) => ({ key: x.path, label: x.path, onClick: () => { c.setTab('code-graphs'); c.select(x.path); }, clickable: true }))) }],
      onCloseInspector: close };
  }
  if (/^[chx]:/.test(id)) {
    const name = id.slice(2);
    const users = a.files.filter((x) => x.hooks.includes(name) || x.contexts.consumes.includes(name) || x.renders.includes(name));
    const def = a.files.find((x) => x.components.includes(name) || x.functions.some((fn) => fn.name === name) || x.contexts.provides.includes(name));
    return { ...none, hasInspector: true, inspTitle: name, inspKind: id[0] === 'c' ? 'component' : id[0] === 'h' ? 'hook / store' : 'context', inspPath: def ? def.path : '',
      inspStats: def ? [{ key: 's', k: 'State', v: def.state.map((s) => s.name).join(', ') || 'none' }, { key: 'h', k: 'Hooks', v: String(def.hooks.length) }] : [],
      inspSections: [{ key: 'u', label: `Used in · ${users.length}`, items: users.slice(0, 14).map((x) => ({ key: x.path, label: x.path, clickable: false })) }],
      canExplain: !!def && !c.busy, onExplain: () => def && c.explain(def.path), onCopyPath: () => def && c.copy(def.path), onCloseInspector: close };
  }
  return none;
}

function findings(c: CodeVizController) {
  const a = c.analysis;
  if (!a) return [];
  const out: { key: string; tag: string; title: string; detail: string; color: string; onClick: () => void }[] = [];
  a.cycles.slice(0, 4).forEach((cy, i) => out.push({ key: 'cy' + i, tag: 'Cycle', title: `${cy.length} files import each other`, detail: cy.map((p) => p.split('/').pop()).join(' → '), color: '#FF6B6B', onClick: () => { c.setTab('code-graphs'); c.setOpt('highlight', 'cycles'); c.select(cy[0]); } }));
  hotspots(a, 3).forEach((p) => { const m = a.metrics.get(p)!; out.push({ key: 'h' + p, tag: 'Hotspot', title: p.split('/').pop() || p, detail: `Used by ${m.fanIn}, uses ${m.fanOut}, ${a.byPath.get(p)?.loc} lines. Changes here ripple.`, color: '#F5B971', onClick: () => { c.setTab('code-graphs'); c.select(p); } }); });
  const orph = [...a.metrics].filter(([, m]) => m.orphan).map(([p]) => p);
  if (orph.length) out.push({ key: 'orph', tag: 'Orphans', title: `${orph.length} file${orph.length > 1 ? 's' : ''} nothing imports`, detail: orph.slice(0, 4).map((p) => p.split('/').pop()).join(', ') + (orph.length > 4 ? '…' : ''), color: '#F5B971', onClick: () => { c.setTab('code-graphs'); c.setOpt('highlight', 'orphans'); } });
  const und = a.packages.filter((p) => p.status === 'undeclared');
  if (und.length) out.push({ key: 'und', tag: 'Packages', title: `${und.length} imported but not declared`, detail: und.slice(0, 4).map((p) => p.name).join(', '), color: '#FF6B6B', onClick: () => { c.depFilter = 'undeclared'; c.setTab('dependencies'); } });
  const unused = a.packages.filter((p) => p.status === 'unused');
  if (unused.length) out.push({ key: 'unu', tag: 'Packages', title: `${unused.length} declared but never imported`, detail: unused.slice(0, 4).map((p) => p.name).join(', '), color: '#F5B971', onClick: () => { c.depFilter = 'unused'; c.setTab('dependencies'); } });
  const unstable = [...a.metrics].filter(([p, m]) => m.instability > 0.8 && m.fanIn >= 3 && !a.byPath.get(p)?.isTest).map(([p]) => p);
  if (unstable.length) out.push({ key: 'uns', tag: 'Design', title: `${unstable.length} widely used but unstable`, detail: 'They depend on much and are depended on: good candidates to split behind an interface.', color: '#C9A7FF', onClick: () => { c.setTab('code-graphs'); c.setOpt('colorBy', 'instability'); } });
  if (!out.length) out.push({ key: 'ok', tag: 'Healthy', title: 'No cycles, orphans or package problems', detail: 'Ask a question below or open Call Trees to trace a function.', color: '#5FD38D', onClick: () => c.setTab('call-trees') });
  return out;
}
