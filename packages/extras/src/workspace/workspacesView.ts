/**
 * extras/workspace/workspacesView.ts
 *
 * Template values for "Extras - Workspaces.dc.html" (state and actions: workspacesController.ts). Cards are built one
 * by one inside try/catch, so a damaged record shows as a small "cannot show" card with Forget instead of breaking the
 * page. The KPI numbers count up once when the page appears (unless reduced motion is on).
 */
import { projectModels, setProjectModel } from '../projectModel';
import { fmtTokens } from '../tokens';
import { featureById } from '../registry';
import { openTool } from '../state';
import { HANDOFF, duplicateGroups, storageMessage, weekKey, type ProjectRecord } from './registry';
import { suggest, treemap } from './insights';
import { keyOf, OPEN_TOOLS, sourceOf, type SortId, type WorkspacesController } from './workspacesController';

const LANG_COLOR: Record<string, string> = { typescript: '#3178C6', javascript: '#D4A017', python: '#3572A5', sql: '#E38C00', json: '#8B5CF6', markdown: '#64748B', css: '#2965F1', html: '#E34C26', java: '#B07219', go: '#00ADD8', rust: '#DEA584', ruby: '#CC342D', php: '#777BB4', csharp: '#178600', kotlin: '#A97BFF', swift: '#F05138', text: '#94A3B8' };
const KIND_LABEL: Record<string, string> = { folder: 'Local folder', files: 'Picked folder', sandbox: 'OpenDevv sandbox', sample: 'Sample', github: 'GitHub' };
const TREE_COLORS = ['#2E6BFF', '#16A34A', '#F59E0B', '#8B5CF6', '#0EA5E9', '#E5484D', '#14B8A6', '#64748B', '#F97316', '#A16207', '#6366F1', '#DC2626'];
const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const chip = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)' });
const healthColor = (n: number) => (n >= 75 ? 'var(--e-green)' : n >= 45 ? 'var(--e-amber)' : 'var(--e-red)');
const toolLabel = (id: string) => (featureById(id) || { label: id }).label;

/** Saved selection Amplify remembers for a project (count of files), or 0. */
function rememberedSelection(p: ProjectRecord): number {
  try {
    const m = JSON.parse(localStorage.getItem(`opendevv.extras.amplify.ws.${p.kind}:${p.name}`) || 'null');
    return m && Array.isArray(m.selected) ? m.selected.length : 0;
  } catch {
    return 0;
  }
}

function sortList(list: ProjectRecord[], sort: SortId, pins: string[]): ProjectRecord[] {
  const health = (p: ProjectRecord) => (p.insights ? p.insights.health.score : -1);
  return list
    .slice()
    .sort((a, b) => (sort === 'opens' ? b.opens - a.opens : sort === 'size' ? b.tokens - a.tokens : sort === 'name' ? (a.display || a.name).localeCompare(b.display || b.name) : sort === 'health' ? health(b) - health(a) : b.lastOpened - a.lastOpened))
    .sort((a, b) => Number(pins.includes(keyOf(b))) - Number(pins.includes(keyOf(a))));
}

export function workspacesView(c: WorkspacesController, reducedMotion = false) {
  const now = Date.now();
  const all = c.projects;
  const q = c.query.trim().toLowerCase();
  const archivedCount = all.filter((p) => p.archived).length;
  const filtered = sortList(
    all
      .filter((p) => c.showArchived || !p.archived)
      .filter((p) => !q || [p.name, p.display || '', KIND_LABEL[sourceOf(p)] || p.kind, ...p.frameworks, ...p.languages.map(([l]) => l), ...(p.tags || []), p.notes || ''].join(' ').toLowerCase().includes(q))
      .filter((p) => !c.stackFilter || p.frameworks.includes(c.stackFilter))
      .filter((p) => !c.sourceFilter || sourceOf(p) === c.sourceFilter)
      .filter((p) => !c.tagFilter || (p.tags || []).includes(c.tagFilter)),
    c.prefs.sort,
    c.pins,
  );
  const compact = c.prefs.density === 'compact';
  const weeks = Array.from({ length: 8 }, (_, i) => weekKey(now - (7 - i) * 7 * 86400000));

  const card = (p: ProjectRecord, i: number): Record<string, unknown> => {
    const key = keyOf(p);
    try {
      const ins = p.insights;
      const open = c.expanded === key;
      const pinned = c.pins.includes(key);
      const sel = c.selected.has(key);
      const tip = suggest(ins);
      const maxWeek = Math.max(1, ...weeks.map((w) => (p.weeks || {})[w] || 0));
      const remembered = rememberedSelection(p);
      const indexAge = p.indexedAt ? now - p.indexedAt : 0;
      const accent = LANG_COLOR[(p.languages[0] || ['text'])[0]] || '#94A3B8';
      return {
        key, broken: false, ok: true, index: String(i),
        name: p.display || p.name, realName: p.display ? p.name : '', hasRealName: !!p.display,
        kind: KIND_LABEL[sourceOf(p)] || p.kind, accent,
        frameworks: p.frameworks.slice(0, compact ? 3 : 10).map((f) => ({ key: f, label: f })), hasFrameworks: p.frameworks.length > 0,
        tags: (p.tags || []).map((t) => ({ key: t, label: '#' + t, onClick: () => { c.tagFilter = c.tagFilter === t ? '' : t; c.changedNow(); } })), hasTags: !!(p.tags && p.tags.length),
        langs: p.languages.map(([l, share]) => ({ key: l, label: l, pct: Math.round(share * 100) + '%', w: Math.max(2, share * 100) + '%', color: LANG_COLOR[l] || '#94A3B8' })),
        files: p.files.toLocaleString('en-US'), tokens: fmtTokens(p.tokens), lines: p.lines.toLocaleString('en-US'),
        opens: `${p.opens} open${p.opens === 1 ? '' : 's'}`, last: ago(p.lastOpened),
        since: new Date(p.firstOpened).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        lastTool: p.lastTool ? `last in ${toolLabel(p.lastTool)}` : '', hasLastTool: !!p.lastTool,
        delay: Math.min(i, 10) * 40 + 'ms',
        summary: p.aiLine || (ins && ins.readme) || '', hasSummary: !!(p.aiLine || (ins && ins.readme)), summaryIsAi: !!p.aiLine,
        hasHealth: !!ins, health: ins ? String(ins.health.score) : '', healthColor: ins ? healthColor(ins.health.score) : 'var(--e-line)',
        healthTitle: ins ? ins.health.parts.map((x) => `${x.ok ? '\u2713' : '\u2717'} ${x.label}`).join('  ') : '',
        gitLine: p.git ? `${p.git.branch} @ ${p.git.commit}${p.git.message ? ' \u00b7 ' + p.git.message : ''}${p.git.at ? ' \u00b7 ' + ago(p.git.at) : ''}` : '', hasGit: !!p.git,
        prLine: p.github ? (p.prs ? `${p.prs.n >= 100 ? '100+' : p.prs.n} open PR${p.prs.n === 1 ? '' : 's'} \u00b7 ${ago(p.prs.at)}` : p.github) : '', hasGithub: !!p.github,
        githubUrl: p.github ? `https://github.com/${p.github}` : '',
        onCountPrs: () => void c.countPrs(key),
        tip: tip ? tip.text : '', tipLabel: tip ? tip.label : '', hasTip: !!tip, onTip: () => tip && c.openIn(key, tip.tool),
        indexLabel: p.indexedAt ? `Graph indexed ${ago(p.indexedAt)}` : 'Graph not indexed', indexOld: indexAge > 7 * 86400000, indexWarn: indexAge > 7 * 86400000 ? 'The graph index is over a week old.' : '',
        onReindex: () => void c.reindex(key),
        busy: c.busy[key] || '', isBusy: !!c.busy[key],
        pinned, pinTitle: pinned ? 'Unpin' : 'Pin to the top', pinFill: pinned ? 'currentColor' : 'none', pinFg: pinned ? 'var(--e-amber)' : 'var(--e-text-4)', onPin: () => c.togglePin(key),
        selecting: c.selecting, sel, selBg: sel ? 'var(--e-accent)' : 'transparent', selBorder: sel ? 'var(--e-accent)' : 'var(--e-line-2)',
        onSelect: () => { if (c.selected.has(key)) c.selected.delete(key); else c.selected.add(key); c.changedNow(); },
        border: sel ? 'var(--e-accent)' : 'var(--e-line)',
        onForget: () => c.forget([key]),
        archived: !!p.archived, archiveLabel: p.archived ? 'Restore' : 'Archive', onArchive: () => c.update(key, { archived: !p.archived }),
        canOpen: p.kind !== 'files', openLabel: p.kind === 'folder' && c.access[p.name] !== 'granted' ? 'Reconnect & open' : 'Open in Amplify', onOpen: () => c.openIn(key, 'amplify'),
        hovered: c.hovered === key || open,
        onEnter: () => { if (c.hovered !== key) { c.hovered = key; c.changedNow(); } },
        onLeave: () => { if (c.hovered === key) { c.hovered = ''; c.changedNow(); } },
        onKey: (e: KeyboardEvent) => {
          const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-card-index]'));
          const at = cards.findIndex((el) => el === e.currentTarget);
          const cols = c.prefs.layout === 'list' ? 1 : Math.max(1, Math.round((e.currentTarget as HTMLElement).parentElement!.clientWidth / Math.max(1, (e.currentTarget as HTMLElement).clientWidth)));
          const go = (n: number) => { const el = cards[Math.max(0, Math.min(cards.length - 1, n))]; if (el) { e.preventDefault(); el.focus(); } };
          if (e.target !== e.currentTarget) return;
          if (e.key === 'ArrowRight') go(at + 1);
          else if (e.key === 'ArrowLeft') go(at - 1);
          else if (e.key === 'ArrowDown') go(at + cols);
          else if (e.key === 'ArrowUp') go(at - cols);
          else if (e.key === 'Enter') { e.preventDefault(); c.openIn(key, 'amplify'); }
          else if (e.key === ' ') { e.preventDefault(); c.expanded = open ? '' : key; c.changedNow(); }
        },
        expanded: open, detailsLabel: open ? 'Close details' : 'Details',
        onDetails: () => { c.expanded = open ? '' : key; c.changedNow(); },
        menuOpen: c.menuFor === key, onMenu: () => { c.menuFor = c.menuFor === key ? '' : key; c.changedNow(); },
        openItems: OPEN_TOOLS.map((t) => ({ key: t, label: toolLabel(t), onClick: () => c.openIn(key, t) })),
        onOpenCoding: () => c.openApp('code'), onOpenAsk: () => c.openApp('ask'),
        onCopyPath: () => void c.copyPath(key), onShare: () => void c.shareMarkdown(key), onDescribe: () => void c.describe(key),
        describeLabel: p.aiLine ? 'Describe again' : 'Describe with AI',
        isFolder: p.kind === 'folder', accessLabel: c.access[p.name] === 'granted' ? 'Rescan' : 'Reconnect', onRescan: () => void c.rescan(key),
        /* details */
        display: p.display || '', onDisplay: (e: { target: { value: string } }) => c.update(key, { display: e.target.value.trim() ? e.target.value : undefined }),
        notes: p.notes || '', onNotes: (e: { target: { value: string } }) => c.update(key, { notes: e.target.value }),
        // per-project default model (projectModel.ts): used by every Extras tool while this project is open
        projModel: projectModels()[p.name] || '', onProjModel: (e: { target: { value: string } }) => { setProjectModel(p.name, e.target.value); c.update(key, {}); },
        // DocForge doc coverage, when the project's files have been scanned this session
        ...(() => { let cov: Record<string, number> = {}; try { cov = JSON.parse(localStorage.getItem('opendevv.extras.docCoverage') || '{}') || {}; } catch { cov = {}; } const v = cov[p.name]; return { docCoverage: v != null ? `Doc coverage ${v}% (DocForge)` : '', hasDocCoverage: v != null, docColor: v == null ? 'var(--e-text-3)' : v >= 80 ? 'var(--e-green-ink, #0F7B3F)' : v >= 50 ? 'var(--e-amber-ink, #9A6700)' : 'var(--e-red-ink)' }; })(),
        tagText: (p.tags || []).join(', '), onTags: (e: { target: { value: string } }) => c.update(key, { tags: e.target.value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean).slice(0, 8) }),
        ignore: p.ignore || '', onIgnore: (e: { target: { value: string } }) => c.update(key, { ignore: e.target.value }),
        github: p.github || '', onGithub: (e: { target: { value: string } }) => c.update(key, { github: e.target.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '') || undefined, prs: undefined }),
        checks: ins ? [
          { key: 'lang', label: 'Languages', value: `${ins.langCount} \u00b7 ${ins.fileTypes.slice(0, 5).map(([t, n]) => `${t} ${n}`).join(', ')}` },
          { key: 'tests', label: 'Tests', value: ins.tests.join(', ') || 'none found' },
          { key: 'ci', label: 'CI', value: ins.ci.join(', ') || 'none found' },
          { key: 'lic', label: 'Licence', value: ins.licence || 'none found' },
          { key: 'doc', label: 'Doc health', value: ins.docScore == null ? 'nothing public to document' : `${ins.docScore}% of public symbols documented` },
          { key: 'gap', label: 'Test gaps', value: ins.testGap ? `${ins.testGap.tested} of ${ins.testGap.units} units look tested (TestPilot estimate)` : 'not analysed (large project)' },
          { key: 'mono', label: 'Monorepo', value: ins.monorepo ? `${ins.monorepo.tool}: ${ins.monorepo.packages.length} packages${ins.monorepo.packages.length ? ' (' + ins.monorepo.packages.slice(0, 4).join(', ') + (ins.monorepo.packages.length > 4 ? '\u2026' : '') + ')' : ''}` : 'no' },
          { key: 'sel', label: 'Amplify', value: remembered ? `${remembered} files remembered for this project` : 'no saved selection' },
        ] : [],
        healthParts: ins ? ins.health.parts.map((x) => ({ key: x.label, label: x.label, mark: x.ok ? '\u2713' : '\u2717', color: x.ok ? 'var(--e-green)' : 'var(--e-red)' })) : [],
        largest: ins ? ins.largest.map(([path, t]) => ({ key: path, path, tokens: fmtTokens(t) })) : [],
        hasLargest: !!(ins && ins.largest.length),
        tree: ins ? treemap(ins.folders).map((r, j) => ({ key: r.key, label: r.key, title: `${r.key}: ${Math.round(r.share * 100)}% of tokens`, x: r.x + '%', y: r.y + '%', w: r.w + '%', h: r.h + '%', bg: TREE_COLORS[j % TREE_COLORS.length], showLabel: r.w > 12 && r.h > 18 })) : [],
        hasTree: !!(ins && ins.folders.length > 1),
        weekBars: weeks.map((w) => ({ key: w, label: w.slice(5), n: String((p.weeks || {})[w] || 0), h: Math.round((((p.weeks || {})[w] || 0) / maxWeek) * 100) + '%' })),
        hasRemembered: remembered > 0,
        onClearRemembered: () => { try { localStorage.setItem(`opendevv.extras.amplify.ws.${p.kind}:${p.name}`, JSON.stringify({ selected: [], pinned: [], testCommand: '', exclude: '', at: Date.now() })); } catch { /* blocked storage */ } c.changedNow(); },
      };
    } catch {
      // A damaged record: show what we can and let the user forget it.
      return { key, broken: true, ok: false, index: String(i), name: String((p && p.name) || 'Unnamed project'), onForget: () => c.forget([key]) };
    }
  };

  const cards = filtered.map(card);
  // Group by first tag when asked (untagged last).
  const groups = c.prefs.groupByTag
    ? [...new Set(filtered.map((p) => (p.tags && p.tags[0]) || ''))].sort((a, b) => (a ? (b ? a.localeCompare(b) : -1) : 1)).map((t) => ({ key: 'g:' + t, title: t ? '#' + t : 'Untagged', cards: cards.filter((cd, i) => ((filtered[i].tags && filtered[i].tags![0]) || '') === t) }))
    : [{ key: 'g:all', title: '', cards }];

  /* filters */
  const fwCount: Record<string, number> = {};
  all.forEach((p) => p.frameworks.forEach((f) => (fwCount[f] = (fwCount[f] || 0) + 1)));
  const tagCount: Record<string, number> = {};
  all.forEach((p) => (p.tags || []).forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
  const sources = ['sample', 'folder', 'files', 'sandbox', 'github'].filter((s) => all.some((p) => sourceOf(p) === s));

  /* across projects */
  const langTokens: Record<string, number> = {};
  all.forEach((p) => p.languages.forEach(([l, s]) => (langTokens[l] = (langTokens[l] || 0) + p.tokens * s)));
  const langTop = Object.entries(langTokens).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const langMax = Math.max(1, ...langTop.map(([, v]) => v));
  const toolUse: Record<string, number> = {};
  all.forEach((p) => Object.entries(p.toolUse || {}).forEach(([t, n]) => (toolUse[t] = (toolUse[t] || 0) + n)));
  const toolTop = Object.entries(toolUse).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const toolMax = Math.max(1, ...toolTop.map(([, v]) => v));
  const thisWeek = weekKey(now);
  const weekOpens = all.reduce((n, p) => n + ((p.weeks || {})[thisWeek] || 0), 0);
  const weekProjects = all.filter((p) => (p.weeks || {})[thisWeek]);
  const timeline = all.flatMap((p) => (p.events || []).map((e) => ({ ...e, name: p.display || p.name }))).sort((a, b) => b.at - a.at).slice(0, 10);

  /* KPI count-up */
  const prog = reducedMotion ? 1 : Math.min(1, (now - c.bornAt) / 700);
  const ease = 1 - Math.pow(1 - prog, 3);
  const n = (v: number) => Math.round(v * ease);
  const fw = Object.entries(fwCount).sort((a, b) => b[1] - a[1])[0];
  const dups = duplicateGroups(all);
  const sortBtn = (id: SortId, label: string) => ({ key: id, label, bg: c.prefs.sort === id ? 'var(--e-card)' : 'transparent', fg: c.prefs.sort === id ? 'var(--e-text)' : 'var(--e-text-3)', shadow: c.prefs.sort === id ? 'var(--shadow-card)' : 'none', onClick: () => c.setPrefs({ sort: id }) });
  const storage = storageMessage();

  return {
    ...c.proj.view(),
    animating: prog < 1,
    kpis: [
      { key: 'p', label: 'Projects', value: String(n(all.length)) },
      { key: 'f', label: 'Files indexed', value: n(all.reduce((s, p) => s + p.files, 0)).toLocaleString('en-US') },
      { key: 't', label: 'Tokens mapped', value: fmtTokens(n(all.reduce((s, p) => s + p.tokens, 0))) },
      { key: 'o', label: 'Times opened', value: String(n(all.reduce((s, p) => s + p.opens, 0))) },
      { key: 'w', label: 'Most used stack', value: fw ? fw[0] : '\u2014' },
    ],
    sorts: [sortBtn('recent', 'Recent'), sortBtn('opens', 'Most opened'), sortBtn('size', 'Largest'), sortBtn('health', 'Healthiest'), sortBtn('name', 'A\u2013Z')],
    groups,
    hasCards: cards.length > 0,
    noCards: cards.length === 0 && all.length === 0,
    noMatches: cards.length === 0 && all.length > 0,
    resultLabel: `${cards.length} of ${all.length}`,
    query: c.query,
    onQuery: (e: { target: { value: string } }) => { c.query = String(e.target.value || ''); c.changedNow(); },
    stackChips: Object.entries(fwCount).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([f, k]) => ({ key: f, label: `${f} ${k}`, ...chip(c.stackFilter === f), onClick: () => { c.stackFilter = c.stackFilter === f ? '' : f; c.changedNow(); } })),
    sourceChips: sources.map((s) => ({ key: s, label: KIND_LABEL[s] || s, ...chip(c.sourceFilter === s), onClick: () => { c.sourceFilter = c.sourceFilter === s ? '' : s; c.changedNow(); } })),
    tagChips: Object.entries(tagCount).sort((a, b) => b[1] - a[1]).map(([t, k]) => ({ key: t, label: `#${t} ${k}`, ...chip(c.tagFilter === t), onClick: () => { c.tagFilter = c.tagFilter === t ? '' : t; c.changedNow(); } })),
    hasTagChips: Object.keys(tagCount).length > 0,
    hasFilters: !!(c.stackFilter || c.sourceFilter || c.tagFilter || c.query),
    onClearFilters: () => { c.stackFilter = ''; c.sourceFilter = ''; c.tagFilter = ''; c.query = ''; c.changedNow(); },
    densityLabel: compact ? 'Comfortable' : 'Compact', onDensity: () => c.setPrefs({ density: compact ? 'comfortable' : 'compact' }),
    layoutLabel: c.prefs.layout === 'list' ? 'Grid' : 'List', onLayout: () => c.setPrefs({ layout: c.prefs.layout === 'list' ? 'grid' : 'list' }),
    gridCols: c.prefs.layout === 'list' ? '1fr' : compact ? 'repeat(auto-fill,minmax(260px,1fr))' : 'repeat(auto-fill,minmax(330px,1fr))',
    compact, comfortable: !compact,
    groupLabel: c.prefs.groupByTag ? 'Ungroup' : 'Group by tag', onGroup: () => c.setPrefs({ groupByTag: !c.prefs.groupByTag }),
    archivedLabel: c.showArchived ? 'Hide archived' : `Archived (${archivedCount})`, hasArchived: archivedCount > 0, onArchived: () => { c.showArchived = !c.showArchived; c.changedNow(); },
    selecting: c.selecting, selectLabel: c.selecting ? 'Done' : 'Select', onSelecting: () => { c.selecting = !c.selecting; c.selected = new Set(); c.changedNow(); },
    selCount: c.selected.size, hasSelection: c.selected.size > 0, canCompare: c.selected.size === 2,
    onBulkForget: () => c.forget([...c.selected]), onBulkArchive: () => { [...c.selected].forEach((k) => c.update(k, { archived: true })); c.selected = new Set(); c.changedNow(); },
    onCompare: () => c.compareSelected(),
    onExport: () => c.exportList(), onImport: () => c.importRef.current && c.importRef.current.click(), importRef: c.importRef,
    onImportFile: (e: { target: HTMLInputElement }) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) void c.importList(f); },
    hasDups: dups.length > 0, dupNote: dups.map((g) => `${g[0].name} (${g.map((r) => KIND_LABEL[r.kind] || r.kind).join(' and ')})`).join('; '), onMergeDups: () => c.mergeDups(),
    hasUndo: !!c.undo, undoLabel: c.undo ? c.undo.label : '', onUndo: () => c.undoForget(),
    storageProblem: storage, hasStorageProblem: !!storage,
    langTotals: langTop.map(([l, v]) => ({ key: l, label: l, value: fmtTokens(Math.round(v)), w: Math.max(2, (v / langMax) * 100) + '%', color: LANG_COLOR[l] || '#94A3B8' })),
    hasLangTotals: langTop.length > 0,
    toolTotals: toolTop.map(([t, v]) => ({ key: t, label: toolLabel(t), value: String(v), w: Math.max(4, (v / toolMax) * 100) + '%' })),
    hasToolTotals: toolTop.length > 0,
    weekSummary: weekOpens ? `${weekOpens} open${weekOpens === 1 ? '' : 's'} across ${weekProjects.length} project${weekProjects.length === 1 ? '' : 's'} this week \u00b7 ${fmtTokens(weekProjects.reduce((s, p) => s + p.tokens, 0))} tokens in play` : 'No projects opened this week yet.',
    timeline: timeline.map((e, i) => ({ key: i + ':' + e.at, when: ago(e.at), name: e.name, tool: e.tool === 'extras' ? 'Extras' : toolLabel(e.tool) })),
    hasTimeline: timeline.length > 0,
    showSkeletons: !!c.proj.busy,
    appWorkspaces: c.appWorkspaces.map((w) => ({ key: w.id, name: w.name, kind: w.kind === 'cloud' ? 'Sandbox' : w.kind === 'local' ? 'Local folder' : w.kind === 'github' ? 'GitHub' : w.kind, when: w.at ? ago(w.at) : '', isCloud: w.kind === 'cloud', onAmplify: () => { try { localStorage.setItem(HANDOFF.project, JSON.stringify({ kind: 'sandbox', at: Date.now() })); } catch { /* blocked storage: Amplify opens the sample */ } openTool('amplify'); }, onApp: () => c.openApp('code') })),
    hasAppWorkspaces: c.appWorkspaces.length > 0,
    flash: c.flash,
    hasFlash: !!c.flash,
  };
}
