/**
 * extras/workspace/workflowsView.ts
 *
 * Flat template values for "Extras - Workflows.dc.html", built from WorkflowsController's state. Kept apart from the
 * controller so each file stays readable; nothing here changes state except through the controller's methods.
 */
import { DECORATORS } from '../amplify/library';
import { buildPrompt } from '../amplify/format';
import { CONTEXT_BUDGETS, fmtTokens } from '../tokens';
import { loadPrompts } from '../library/prompts';
import { AUTOMATION, TEMPLATES, WORKFLOW_CATEGORIES, WORKFLOW_FORMATS, categoryInk, matchFiles, storeInfo, type Workflow } from './workflows';
import { GRAPH_QUERIES, dueWorkflows, estimateFor, fuzzyFix, highlight, stalePaths, suggestFromHistory, tagSuggestions, variablesOf, weeklyApplies } from './workflowTools';
import type { SortId, Wizard, WorkflowsController } from './workflowsController';

type Ev = { target: { value: string; checked?: boolean } };
type KeyEv = { key: string; preventDefault: () => void; stopPropagation?: () => void };

const ago = (t: number | null) => { if (!t) return 'never'; const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const seg = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const chip = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)' });
const HIT = 'color-mix(in srgb, var(--e-amber) 38%, transparent)';
const segs = (text: string, q: string) => highlight(text, q).map((s) => ({ ...s, bg: s.hit ? HIT : 'transparent' }));
/** Token estimates per workflow version (sample project), so 500 cards do not recount files on every render. */
const TOKENS = new Map<string, number>();

export function workflowsView(c: WorkflowsController) {
  const changed = c.changed;
  const q = c.search.trim().toLowerCase();
  const matches = (w: Workflow) => (!c.cat || w.category === c.cat) && (!c.tag || w.tags.includes(c.tag)) && (!q || `${w.name} ${w.description} ${w.instructions} ${w.category} ${w.files.join(' ')} ${w.tags.join(' ')} ${w.author} ${w.notes} ${w.steps.map((s) => s.instructions).join(' ')}`.toLowerCase().includes(q));
  const order: Record<SortId, (a: Workflow, b: Workflow) => number> = {
    recent: (a, b) => b.updatedAt - a.updatedAt,
    popular: (a, b) => b.uses - a.uses || b.updatedAt - a.updatedAt,
    name: (a, b) => a.name.localeCompare(b.name),
    category: (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
  };
  const rows = c.list.filter(matches).sort(order[c.sort]);
  const visible = rows.slice(0, c.shown);
  const samplePaths = c.sample.files.map((f) => f.path);
  const tokensOf = (w: Workflow) => { const k = w.id + ':' + w.updatedAt; let t = TOKENS.get(k); if (t == null) { t = estimateFor(w, c.sample); TOKENS.set(k, t); } return t; };

  const card = (w: Workflow, i: number) => {
    const first = (w.instructions.trim().split('\n').find((l) => l.trim()) || '').trim();
    const vars = variablesOf(w);
    const on = c.picked.has(w.id);
    const fly = c.flying === w.id;
    const badges = [w.steps.length ? plural(w.steps.length + 1, 'step') : '', vars.length ? plural(vars.length, 'value') : '', w.branches.length ? plural(w.branches.length, 'stack branch').replace('branchs', 'branches') : '', w.graph ? 'graph query' : '', w.automation !== 'manual' ? (w.automation === 'full' ? 'Full auto' : 'Semi auto') : '', w.trigger.onOpen ? 'on open' : w.trigger.schedule ? w.trigger.schedule : ''].filter(Boolean).map((b) => ({ key: b, label: b }));
    return {
      key: w.id, name: w.name, nameSegs: segs(w.name, q), lineSegs: segs(first.length > 180 ? first.slice(0, 180) + '…' : first, q), category: w.category, ink: categoryInk(w.category), color: WORKFLOW_CATEGORIES.find((x) => x.id === w.category)?.color || '#2E6BFF',
      full: `${w.name}\n\n${w.instructions}${w.steps.length ? '\n\n' + w.steps.map((s, j) => `${j + 2}. ${s.title}: ${s.instructions}`).join('\n') : ''}`,
      meta: `${plural(w.files.length, 'path')} · ~${fmtTokens(tokensOf(w))} tokens${w.author ? ' · by ' + w.author : ''}`,
      uses: plural(w.uses, 'use'), last: ago(w.lastUsed), delay: Math.min(i, 12) * 35 + 'ms',
      tags: w.tags.slice(0, 3).map((t) => ({ key: t, label: '#' + t })), badges, hasBadges: badges.length > 0,
      selecting: c.selecting, picked: on, pickBorder: on ? 'var(--e-accent)' : 'var(--e-line)',
      transform: fly ? 'translate(34vw,-46vh) scale(.35) rotate(-8deg)' : 'none', opacity: fly ? 0 : 1,
      onOpen: () => { if (c.selecting) { on ? c.picked.delete(w.id) : c.picked.add(w.id); changed(); } else { c.detail = w.id; c.runPick = []; changed(); } },
      onKey: (e: KeyEv) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (c.selecting) { on ? c.picked.delete(w.id) : c.picked.add(w.id); } else c.detail = w.id; changed(); } },
      onApply: (e: { stopPropagation?: () => void }) => { if (e && e.stopPropagation) e.stopPropagation(); c.apply(w.id); },
    };
  };

  // Groups: by category when grouping, else one unnamed group.
  const groups = c.group
    ? WORKFLOW_CATEGORIES.map((cat) => ({ cat, items: visible.filter((w) => w.category === cat.id) })).filter((g) => g.items.length).map((g) => ({ key: g.cat.id, label: g.cat.id, hasLabel: true, count: plural(g.items.length, 'workflow'), dot: g.cat.color, cards: g.items.map(card) }))
    : [{ key: 'all', label: '', hasLabel: false, count: '', dot: '', cards: visible.map(card) }];

  const top = c.list.slice().sort((a, b) => b.uses - a.uses)[0];
  const weeks = weeklyApplies(c.list);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.count));
  const tagCounts = new Map<string, number>();
  c.list.forEach((w) => w.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const tags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  const due = dueWorkflows(c.list);
  const suggestions = suggestFromHistory(c.list);
  const filtered = !!(q || c.cat || c.tag);
  const d = c.byId(c.detail);

  return {
    ...c.proj.view(),
    ...wizardView(c),
    ...detailView(c, d, samplePaths),
    ...dialogsView(c),
    heroState: c.hero,
    heroPlay: c.hero !== 'idle',
    stats: [
      { key: 'a', value: String(c.list.length), label: 'Workflows', link: false, plain: true, onClick: () => {} },
      { key: 'b', value: String(c.list.reduce((n, w) => n + w.uses, 0)), label: 'Times applied', link: false, plain: true, onClick: () => {} },
      { key: 'c', value: String(new Set(c.list.map((w) => w.category)).size), label: 'Categories in use', link: false, plain: true, onClick: () => {} },
      { key: 'd', value: top && top.uses ? top.name : '—', label: 'Most applied', link: !!(top && top.uses), plain: !(top && top.uses), onClick: () => { if (top && top.uses) { c.detail = top.id; changed(); } } },
    ],
    weeks: weeks.map((w) => ({ key: w.key, label: w.label, count: String(w.count), h: Math.max(3, Math.round((w.count / maxWeek) * 46)) + 'px', bg: w.count ? 'var(--e-accent)' : 'var(--e-line)' })),
    weeksTotal: plural(weeks.reduce((n, w) => n + w.count, 0), 'apply').replace('applys', 'applies') + ' in 8 weeks',
    /* banners */
    isBroken: c.broken,
    onDownloadBroken: () => c.downloadBroken(),
    onResetBroken: () => c.resetBroken(),
    inIdb: c.where === 'idb',
    hasIncoming: !!c.incoming,
    incomingName: c.incoming ? c.incoming.name : '',
    incomingMeta: c.incoming ? `${c.incoming.category} · ${plural(c.incoming.files.length, 'path')}${c.incoming.author ? ' · by ' + c.incoming.author : ''}` : '',
    onAcceptIncoming: () => c.acceptIncoming(),
    onDismissIncoming: () => { c.incoming = null; changed(); },
    hasDue: due.length > 0,
    due: due.slice(0, 4).map((w) => ({ key: w.id, name: w.name, when: w.trigger.schedule, onApply: () => c.apply(w.id) })),
    hasSuggestions: suggestions.length > 0,
    suggestions: suggestions.map((s) => ({ key: s.key, name: s.name, count: `copied ${s.count}×`, onSave: () => c.startWizard(undefined, s.draft) })),
    migrated: storeInfo.migratedFrom > 0,
    /* filters */
    search: c.search,
    searchRef: c.searchRef,
    onSearch: (e: Ev) => { c.search = e.target.value; c.shown = 60; changed(); },
    onSearchKey: (e: KeyEv) => { if (e.key === 'Escape' && c.search) { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); c.search = ''; changed(); } },
    cats: [{ id: null as string | null, color: 'var(--e-text-3)' }, ...WORKFLOW_CATEGORIES].map((x) => { const on = c.cat === x.id; return { key: x.id || 'all', label: x.id || 'All', dot: x.color, count: x.id ? c.list.filter((w) => w.category === x.id).length : c.list.length, pressed: on, ...chip(on), onClick: () => { c.cat = x.id; c.shown = 60; changed(); } }; }).filter((x) => x.key === 'all' || x.count > 0 || x.pressed),
    hasTags: tags.length > 0,
    tags: tags.map(([t, n]) => { const on = c.tag === t; return { key: t, label: '#' + t, count: String(n), pressed: on, ...chip(on), onClick: () => { c.tag = on ? null : t; c.shown = 60; changed(); } }; }),
    sorts: (['recent', 'popular', 'name', 'category'] as SortId[]).map((id) => ({ key: id, label: id === 'recent' ? 'Recent' : id === 'popular' ? 'Most applied' : id === 'name' ? 'A–Z' : 'Category', pressed: c.sort === id, ...seg(c.sort === id), onClick: () => { c.sort = id; changed(); } })),
    grouped: c.group,
    onGroup: () => { c.group = !c.group; changed(); },
    selecting: c.selecting,
    onSelectMode: () => { c.selecting = !c.selecting; c.picked.clear(); changed(); },
    pickedCount: plural(c.picked.size, 'workflow') + ' selected',
    hasPicked: c.picked.size > 0,
    noPicked: c.picked.size === 0,
    onPickAll: () => { visible.forEach((w) => c.picked.add(w.id)); changed(); },
    bulkTag: c.bulkTag,
    onBulkTag: (e: Ev) => { c.bulkTag = e.target.value; changed(); },
    onBulkTagKey: (e: KeyEv) => { if (e.key === 'Enter') { e.preventDefault(); c.bulkAddTag(); } },
    onBulkTagAdd: () => c.bulkAddTag(),
    onBulkExport: () => c.exportAll('selected'),
    onBulkDelete: () => c.bulkDelete(),
    /* cards */
    groups,
    hasCards: rows.length > 0,
    noCards: rows.length === 0 && c.list.length > 0,
    isEmpty: c.list.length === 0 && !c.broken,
    hasMore: rows.length > visible.length,
    moreLabel: `Show ${Math.min(60, rows.length - visible.length)} more (${rows.length - visible.length} left)`,
    onMore: () => { c.shown += 60; changed(); },
    resultLine: filtered ? `${plural(rows.length, 'workflow')} match` : '',
    onClearFilters: () => { c.search = ''; c.cat = null; c.tag = null; changed(); },
    emptyTemplates: TEMPLATES.map((t, i) => ({ key: String(i), name: t.name, category: t.category, ink: categoryInk(t.category), blurb: t.description, onAdd: () => c.addTemplate(i) })),
    /* toolbar */
    importRef: c.importRef,
    onImportClick: () => c.importRef.current && c.importRef.current.click(),
    onImportFile: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (f) await c.readImport(f); e.target.value = ''; },
    exportOpen: c.menu === 'export',
    onExportMenu: () => { c.menu = c.menu === 'export' ? '' : 'export'; changed(); },
    onExportAll: () => c.exportAll('all'),
    onExportBundle: () => c.exportAll('bundle'),
    exportTeam: c.exportTeam,
    onExportTeam: (e: Ev) => { c.exportTeam = e.target.value; changed(); },
    exportAuthor: c.exportAuthor,
    onExportAuthor: (e: Ev) => { c.exportAuthor = e.target.value; changed(); },
    newOpen: c.menu === 'new',
    onNewMenu: () => { c.menu = c.menu === 'new' ? '' : 'new'; changed(); },
    onNew: () => c.startWizard(),
    onNewTemplates: () => { c.menu = 'templates'; changed(); },
    onNewAmplify: () => c.newFromAmplify(),
    onNewLab: () => { c.menu = 'lab'; c.labQuery = ''; changed(); },
    onCloseMenus: () => { if (c.menu) { c.menu = ''; changed(); } },
    flash: c.flash,
    hasFlash: !!c.flash,
    canUndo: c.canUndo,
    onUndo: () => c.undo(),
  };
}

/* ───────────── wizard ───────────── */

function wizardView(c: WorkflowsController) {
  const w = c.wizard;
  if (!w) return { hasWizard: false };
  const changed = c.changed;
  const set = (patch: Partial<Wizard>, dirty = true) => c.setWizard(patch, dirty);
  const errs = c.errors(w);
  const show = (f: string) => (w.touched[f] ? errs[f] || '' : '');
  const names = ['Basics', 'Prompt', 'Files', 'Review'];
  const steps = names.map((label, i) => {
    const s = i + 1;
    const done = s < w.step;
    const cur = s === w.step;
    return { key: label, label, showLabel: !c.narrow || cur, bg: done ? 'var(--e-green)' : cur ? 'var(--e-accent)' : 'var(--e-chip)', fg: done ? '#fff' : cur ? 'var(--e-on-accent)' : 'var(--e-text-3)', mark: done ? '✓' : String(s), line: done ? 'var(--e-green)' : 'var(--e-line)', notLast: s !== 4, current: cur ? 'step' : 'false', onClick: () => { if (s < w.step) set({ step: s as Wizard['step'] }, false); } };
  });
  const vars = variablesOf({ instructions: w.instructions, steps: w.steps, branches: w.branches, files: w.patterns.split('\n'), graph: w.graph });
  const files = c.wizardFiles();
  const matched = matchFiles(c.sample.files.map((f) => f.path), { files });
  const patternLines = w.patterns.split('\n').map((s) => s.trim()).filter(Boolean);
  const patternMatches = matchFiles(c.sample.files.map((f) => f.path), { files: patternLines });
  const node = w.node;
  const stepIdx = w.steps.findIndex((s) => s.id === node);
  const branch = w.branches.find((b) => b.id === node);
  const decos = DECORATORS.filter((x) => w.decorators.includes(x.id));
  const prompt = w.step === 4 ? buildPrompt({ files: c.sample.files.filter((f) => matched.includes(f.path)), instructions: w.instructions, decorators: decos, includeMap: true, includeFiles: true, projectName: c.sample.name }, w.format) : '';
  const tagSugg = tagSuggestions(c.list, w.tagInput, w.tags);
  const addTag = (t: string) => { const v = t.trim().toLowerCase().replace(/^#/, ''); if (v && !w.tags.includes(v) && w.tags.length < 12) set({ tags: [...w.tags, v], tagInput: '' }); else set({ tagInput: '' }); };
  const nodes = [
    { key: 'files', kind: 'files', label: 'Files', sub: plural(matched.length, 'file') + (w.graph ? ' + graph' : ''), on: false, draggable: false, onClick: () => set({ step: 3 }, false) },
    { key: 'main', kind: 'main', label: w.steps.length ? '1 · Main prompt' : 'Prompt', sub: (w.instructions.trim().split('\n')[0] || 'Write the prompt').slice(0, 42), on: node === 'main', draggable: false, onClick: () => set({ node: 'main' }, false) },
    ...w.steps.map((s, i) => ({ key: s.id, kind: 'step', label: `${i + 2} · ${s.title || 'Step'}`, sub: (s.instructions.trim().split('\n')[0] || 'Empty').slice(0, 42), on: node === s.id, draggable: true, onClick: () => set({ node: s.id }, false) })),
  ].map((n) => ({ ...n, bg: n.on ? 'var(--e-blue-soft)' : 'var(--e-card)', border: n.on ? 'var(--e-accent)' : n.kind === 'files' ? 'var(--e-line-2)' : 'var(--e-line)', fg: n.on ? 'var(--e-blue-ink)' : 'var(--e-text)', dragOpacity: w.dragId === n.key ? 0.45 : 1, onDragStart: (e: { dataTransfer?: { setData: (a: string, b: string) => void; effectAllowed: string } }) => { if (e.dataTransfer) { e.dataTransfer.setData('text/plain', n.key); e.dataTransfer.effectAllowed = 'move'; } c.wizard = { ...w, dragId: n.key }; changed(); }, onDragOver: (e: { preventDefault: () => void }) => { if (n.kind === 'step' || n.kind === 'main') e.preventDefault(); }, onDrop: (e: { preventDefault: () => void }) => { e.preventDefault(); if (w.dragId && n.kind === 'step') c.moveStep(w.dragId, w.steps.findIndex((s) => s.id === n.key)); else if (w.dragId && n.kind === 'main') c.moveStep(w.dragId, 0); }, onDragEnd: () => { if (c.wizard) { c.wizard = { ...c.wizard, dragId: null }; changed(); } } }));
  return {
    hasWizard: true,
    wzTitle: w.id ? 'Edit workflow' : 'New workflow',
    wzSteps: steps,
    wzStep1: w.step === 1, wzStep2: w.step === 2, wzStep3: w.step === 3, wzStep4: w.step === 4,
    wzRestored: w.restored && !w.id,
    onWzStartEmpty: () => { try { localStorage.removeItem('opendevv.extras.workflows.draft'); } catch { /* ignore */ } c.wizard = null; c.startWizard(); },
    wzName: w.name, onWzName: (e: Ev) => set({ name: e.target.value }), onWzNameBlur: () => set({ touched: { ...w.touched, name: true } }, false),
    wzNameErr: show('name'), hasWzNameErr: !!show('name'),
    wzDesc: w.description, onWzDesc: (e: Ev) => set({ description: e.target.value }),
    wzAuthor: w.author, onWzAuthor: (e: Ev) => set({ author: e.target.value }),
    wzNotes: w.notes, onWzNotes: (e: Ev) => set({ notes: e.target.value }),
    wzCats: WORKFLOW_CATEGORIES.map((x) => { const on = w.category === x.id; return { key: x.id, label: x.id, dot: x.color, pressed: on, ...chip(on), onClick: () => set({ category: x.id }) }; }),
    wzTags: w.tags.map((t) => ({ key: t, label: '#' + t, onRemove: () => set({ tags: w.tags.filter((x) => x !== t) }) })),
    wzTagInput: w.tagInput,
    onWzTagInput: (e: Ev) => { const v = e.target.value; if (/[,\s]$/.test(v)) addTag(v.slice(0, -1)); else set({ tagInput: v }, false); },
    onWzTagKey: (e: KeyEv) => { if (e.key === 'Enter') { e.preventDefault(); addTag(w.tagInput); } else if (e.key === 'Backspace' && !w.tagInput && w.tags.length) set({ tags: w.tags.slice(0, -1) }); },
    wzTagSugg: tagSugg.map((t) => ({ key: t, label: '#' + t, onClick: () => addTag(t) })),
    hasWzTagSugg: tagSugg.length > 0 && (w.tagInput.length > 0 || w.tags.length === 0),
    /* step 2: builder */
    wzNodes: nodes,
    onWzAddStep: () => c.addStep(),
    onWzAddBranch: () => c.addBranch(),
    wzMainOn: node === 'main' || (stepIdx < 0 && !branch),
    wzInstr: w.instructions, onWzInstr: (e: Ev) => set({ instructions: e.target.value }), onWzInstrBlur: () => set({ touched: { ...w.touched, instructions: true } }, false),
    wzInstrErr: show('instructions'), hasWzInstrErr: !!show('instructions'),
    wzStepOn: stepIdx >= 0,
    wzStepNo: stepIdx >= 0 ? `Step ${stepIdx + 2} of ${w.steps.length + 1}` : '',
    wzStepTitle: stepIdx >= 0 ? w.steps[stepIdx].title : '',
    onWzStepTitle: (e: Ev) => stepIdx >= 0 && set({ steps: w.steps.map((s, i) => (i === stepIdx ? { ...s, title: e.target.value } : s)) }),
    wzStepText: stepIdx >= 0 ? w.steps[stepIdx].instructions : '',
    onWzStepText: (e: Ev) => stepIdx >= 0 && set({ steps: w.steps.map((s, i) => (i === stepIdx ? { ...s, instructions: e.target.value } : s)) }),
    canStepUp: stepIdx > 0, canStepDown: stepIdx >= 0 && stepIdx < w.steps.length - 1,
    cantStepUp: !(stepIdx > 0), cantStepDown: !(stepIdx >= 0 && stepIdx < w.steps.length - 1),
    onWzStepUp: () => stepIdx > 0 && c.moveStep(w.steps[stepIdx].id, stepIdx - 1),
    onWzStepDown: () => stepIdx >= 0 && c.moveStep(w.steps[stepIdx].id, stepIdx + 1),
    onWzStepRemove: () => stepIdx >= 0 && set({ steps: w.steps.filter((_, i) => i !== stepIdx), node: 'main' }),
    wzStepsErr: show('steps'), hasWzStepsErr: !!show('steps'),
    wzBranches: w.branches.map((b) => ({ key: b.id, stack: b.stack || 'Pick a stack', on: node === b.id, bg: node === b.id ? 'var(--e-blue-soft)' : 'var(--e-card)', border: node === b.id ? 'var(--e-accent)' : 'var(--e-line)', onClick: () => set({ node: b.id }, false) })),
    hasWzBranches: w.branches.length > 0,
    wzBranchOn: !!branch,
    wzBranchStack: branch ? branch.stack : '',
    onWzBranchStack: (e: Ev) => branch && set({ branches: w.branches.map((b) => (b.id === branch.id ? { ...b, stack: e.target.value } : b)) }),
    wzBranchText: branch ? branch.instructions : '',
    onWzBranchText: (e: Ev) => branch && set({ branches: w.branches.map((b) => (b.id === branch.id ? { ...b, instructions: e.target.value } : b)) }),
    onWzBranchRemove: () => branch && set({ branches: w.branches.filter((b) => b.id !== branch.id), node: 'main' }),
    wzBranchStacks: ['React', 'Next.js', 'Vue', 'Python', 'Django', 'FastAPI', 'Go', 'Rust', 'Spring Boot', '.NET', 'Rails', 'Laravel'].map((s) => ({ key: s, label: s, onClick: () => branch && set({ branches: w.branches.map((b) => (b.id === branch.id ? { ...b, stack: s } : b)) }) })),
    wzBranchesErr: show('branches'), hasWzBranchesErr: !!show('branches'),
    wzVars: vars.map((v) => ({ key: v, label: `[${v}]` })),
    hasWzVars: vars.length > 0,
    /* step 3: files */
    wzPatterns: w.patterns, onWzPatterns: (e: Ev) => set({ patterns: e.target.value }),
    wzPatternNote: patternLines.length ? `${plural(patternLines.length, 'pattern')} match ${plural(patternMatches.length, 'file')} in the sample project` : 'Folders end with /. Globs: src/**/*.test.ts, server/routes/*.ts, *.{md,mdx}',
    wzFilesTotal: `${plural(files.length, 'entry')} · ${plural(matched.length, 'file')} in the sample project`.replace('entrys', 'entries'),
    wzGraph: w.graph, onWzGraph: (e: Ev) => { set({ graph: e.target.value }); c.graphPreview = null; },
    onWzGraphKey: (e: KeyEv) => { if (e.key === 'Enter') { e.preventDefault(); c.previewGraph(); } },
    wzGraphChips: GRAPH_QUERIES.map((g) => ({ key: g, label: g + ' …', onClick: () => set({ graph: g + ' ' }) })),
    onWzGraphTry: () => c.previewGraph(),
    wzGraphErr: show('graph') || (w.graph.trim() && errs.graph ? errs.graph : ''), hasWzGraphErr: !!(show('graph') || (w.graph.trim() && errs.graph)),
    hasGraphPreview: !!c.graphPreview,
    graphBusy: !!c.graphPreview && c.graphPreview.busy,
    graphNote: c.graphPreview ? (c.graphPreview.busy ? 'Indexing the sample project with OpenDevv-Graph…' : c.graphPreview.note || `Adds ${plural(c.graphPreview.files.length, 'file')} at apply time:`) : '',
    graphFiles: c.graphPreview ? c.graphPreview.files.map((f) => ({ key: f, path: f })) : [],
    /* step 4: review */
    wzSummary: [
      { key: 'n', label: 'Name', value: w.name || '—' },
      { key: 'c', label: 'Category', value: w.category + (w.tags.length ? ' · ' + w.tags.map((t) => '#' + t).join(' ') : '') },
      { key: 'f', label: 'Files', value: files.length ? `${plural(files.length, 'entry').replace('entrys', 'entries')}${w.graph ? ' + ' + w.graph : ''}` : w.graph ? w.graph : 'None (instructions only)' },
      { key: 's', label: 'Steps', value: w.steps.length ? `${w.steps.length + 1} prompts${w.branches.length ? ' · ' + plural(w.branches.length, 'stack branch').replace('branchs', 'branches') : ''}` : w.branches.length ? plural(w.branches.length, 'stack branch').replace('branchs', 'branches') : 'One prompt' },
      { key: 'v', label: 'Values at apply', value: vars.length ? vars.map((v) => `[${v}]`).join(' ') : 'None' },
    ],
    wzDecos: DECORATORS.map((x) => { const on = w.decorators.includes(x.id); return { key: x.id, label: x.label, pressed: on, bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)', onClick: () => set({ decorators: on ? w.decorators.filter((y) => y !== x.id) : [...w.decorators, x.id] }) }; }),
    wzFormats: WORKFLOW_FORMATS.map((f) => ({ key: f.id, label: f.label, pressed: w.format === f.id, ...seg(w.format === f.id), onClick: () => set({ format: f.id }) })),
    wzBudgets: [{ id: '', label: "Amplify's choice" }, ...CONTEXT_BUDGETS.map((b) => ({ id: b.id, label: b.label }))].map((b) => ({ key: b.id || 'any', label: b.label, pressed: w.budget === b.id, ...chip(w.budget === b.id), onClick: () => set({ budget: b.id }) })),
    wzAuto: AUTOMATION.map((a) => ({ key: a.id, label: a.label, hint: a.hint, pressed: w.automation === a.id, bg: w.automation === a.id ? 'var(--e-blue-soft)' : 'var(--e-card)', border: w.automation === a.id ? 'var(--e-accent)' : 'var(--e-line)', onClick: () => set({ automation: a.id }) })),
    wzOnOpen: w.onOpen, onWzOnOpen: () => set({ onOpen: !w.onOpen }),
    wzOnOpenProject: w.onOpenProject, onWzOnOpenProject: (e: Ev) => set({ onOpenProject: e.target.value }),
    wzSchedules: [['', 'No schedule'], ['daily', 'Daily'], ['weekly', 'Weekly']].map(([id, label]) => ({ key: id || 'none', label, pressed: w.schedule === id, ...seg(w.schedule === id), onClick: () => set({ schedule: id as Wizard['schedule'] }) })),
    wzTriggerErr: errs.trigger || '', hasWzTriggerErr: !!errs.trigger,
    wzPrompt: prompt.length > 5000 ? prompt.slice(0, 5000) + `\n\n… (${fmtTokens(Math.round(prompt.length / 4))} tokens in total)` : prompt,
    wzPromptMeta: prompt ? `Built against the sample project · ${plural(matched.length, 'file')} · ~${fmtTokens(Math.round(prompt.length / 4))} tokens` : '',
    canBack: w.step > 1,
    canNext: w.step < 4,
    isFinal: w.step === 4,
    onBack: () => c.back(),
    onNext: () => c.next(),
    onWzSave: () => c.saveWizard(),
    onWzClose: () => c.closeWizard(),
    wzConfirm: w.confirmClose,
    wzConfirmText: w.id ? 'Close without saving your changes?' : 'Close the wizard? Your draft is kept and comes back next time you start a workflow.',
    onWzKeep: () => set({ confirmClose: false }, false),
    onWzDiscard: () => c.closeWizard(true),
    wzNarrow: c.narrow,
  };
}

/* ───────────── detail sheet ───────────── */

function detailView(c: WorkflowsController, d: Workflow | undefined, samplePaths: string[]) {
  if (!d) return { hasDetail: false };
  const changed = c.changed;
  const stale = new Set(stalePaths(d, samplePaths));
  const color = WORKFLOW_CATEGORIES.find((x) => x.id === d.category)?.color || '#2E6BFF';
  const picked = c.runPick;
  return {
    hasDetail: true,
    dName: d.name, dCategory: d.category, dColor: color, dInk: categoryInk(d.category), dDesc: d.description, dHasDesc: !!d.description,
    dMeta: `${plural(d.uses, 'use')} · last applied ${ago(d.lastUsed)} · ${(WORKFLOW_FORMATS.find((f) => f.id === d.format) || WORKFLOW_FORMATS[0]).label} · ${AUTOMATION.find((a) => a.id === d.automation)!.label} automation${d.author ? ' · by ' + d.author : ''}`,
    dTags: d.tags.map((t) => ({ key: t, label: '#' + t })), dHasTags: d.tags.length > 0,
    dPrompts: [{ key: 'main', title: d.steps.length ? '1 · Main prompt' : 'Prompt', text: d.instructions }, ...d.steps.map((s, i) => ({ key: s.id, title: `${i + 2} · ${s.title || 'Step'}`, text: s.instructions }))],
    dBranches: d.branches.map((b) => ({ key: b.id, stack: b.stack, text: b.instructions })), dHasBranches: d.branches.length > 0,
    dFiles: d.files.map((f) => { const bad = stale.has(f); const fix = bad ? fuzzyFix(f, samplePaths) : null; return { key: f, path: f, stale: bad, bg: bad ? 'var(--e-red-soft, rgba(229,72,77,.12))' : 'var(--e-chip)', fg: bad ? 'var(--e-red-ink)' : 'var(--e-text)', hasFix: !!fix, fix: fix ? `→ ${fix}` : '', title: bad ? (fix ? `Not in the sample project. Closest match: ${fix}` : 'Not in the sample project') : f, onFix: () => c.fixPaths(d.id, f) }; }),
    dHasFiles: d.files.length > 0,
    dStaleCount: stale.size ? `${plural(stale.size, 'path')} not found in the sample project` : '',
    dHasStale: stale.size > 0,
    onFixAll: () => c.fixPaths(d.id),
    dGraph: d.graph, dHasGraph: !!d.graph,
    dDecos: DECORATORS.filter((x) => d.decorators.includes(x.id)).map((x) => ({ key: x.id, label: x.label })),
    dNotes: d.notes,
    onDNotes: (e: Ev) => c.setNotes(d.id, e.target.value),
    dVersions: d.versions.map((v, i) => ({ key: String(v.at) + i, when: new Date(v.at).toLocaleString(), name: v.name, note: v.note, first: (v.instructions.trim().split('\n')[0] || '').slice(0, 90), onRestore: () => c.restoreVersion(d.id, i) })),
    dHasVersions: d.versions.length > 0,
    dRuns: d.runs.map((r) => { const on = picked.includes(r.id); return {
      key: r.id, when: new Date(r.at).toLocaleString(), meta: `${r.project} · ${plural(r.files, 'file')}${r.missing.length ? ` · ${r.missing.length} missing` : ''}${r.tokens ? ` · ~${fmtTokens(r.tokens)} tokens` : ''}`,
      vars: Object.entries(r.vars).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · '),
      okBg: r.ok === true ? 'var(--e-green)' : 'var(--e-card)', okFg: r.ok === true ? '#fff' : 'var(--e-text-2)', okPressed: r.ok === true,
      badBg: r.ok === false ? 'var(--e-red)' : 'var(--e-card)', badFg: r.ok === false ? '#fff' : 'var(--e-text-2)', badPressed: r.ok === false,
      onOk: () => c.rateRun(d.id, r.id, { ok: r.ok === true ? null : true }), onBad: () => c.rateRun(d.id, r.id, { ok: r.ok === false ? null : false }),
      note: r.note, onNote: (e: Ev) => { r.note = e.target.value; changed(); }, onNoteBlur: (e: Ev) => c.rateRun(d.id, r.id, { note: e.target.value }),
      onRerun: () => c.rerun(d.id, r.id),
      picked: on, onPick: () => { c.runPick = on ? picked.filter((x) => x !== r.id) : [...picked, r.id].slice(-2); changed(); },
    }; }),
    dHasRuns: d.runs.length > 0,
    dRunsLine: d.runs.length ? `${d.runs.filter((r) => r.ok === true).length} worked · ${d.runs.filter((r) => r.ok === false).length} did not · ${d.runs.filter((r) => r.ok == null).length} not rated` : '',
    canCompareRuns: picked.length === 2,
    cantCompareRuns: picked.length !== 2,
    compareHint: d.runs.length > 1 ? (picked.length === 2 ? 'Compare the two picked prompts in File Compare' : 'Tick two runs to compare their prompts') : '',
    onCompareRuns: () => c.compareRuns(d.id),
    onDetailClose: () => { c.detail = null; c.runPick = []; changed(); },
    onDetailApply: () => c.apply(d.id),
    onDetailPreview: () => c.openPreview(d.id),
    onDetailEdit: () => c.startWizard(d),
    onDetailDuplicate: () => c.duplicate(d.id),
    onDetailDelete: () => c.remove(d.id),
    onDetailShare: () => c.share(d.id),
    onDetailPlaybook: () => c.exportPlaybook(d.id),
    onDetailCommand: () => c.exportCommand(d.id),
  };
}

/* ───────────── preview, import, templates, Prompt Lab ───────────── */

function dialogsView(c: WorkflowsController) {
  const changed = c.changed;
  const p = c.preview;
  const pw = p ? c.byId(p.id) : undefined;
  const plan = p && p.plan;
  const ic = c.importCheck;
  const lab = c.menu === 'lab' ? loadPrompts().filter((x) => !c.labQuery.trim() || `${x.title} ${x.body} ${x.category}`.toLowerCase().includes(c.labQuery.trim().toLowerCase())).slice(0, 40) : [];
  return {
    hasPreview: !!(p && pw),
    pvName: pw ? pw.name : '',
    pvBusy: !!p && p.busy,
    pvVars: pw ? variablesOf(pw).map((v) => ({ key: v, label: v, value: (p && p.vars[v]) || '', onInput: (e: Ev) => c.setVar(v, e.target.value) })) : [],
    pvHasVars: !!pw && variablesOf(pw).length > 0,
    pvSteps: plan ? plan.steps.map((s, i) => ({ key: String(i), title: s.title, text: s.text, branch: s.branch ? `Stack branch: ${s.branch}` : '', hasBranch: !!s.branch })) : [],
    pvFiles: plan ? plan.files.slice(0, 40).map((f) => ({ key: f, path: f, graph: plan.graphFiles.includes(f) })) : [],
    pvFilesLine: plan ? `${plural(plan.files.length, 'file')} from the sample project${plan.graphFiles.length ? ` (${plan.graphFiles.length} from the graph query)` : ''} · ~${fmtTokens(plan.tokens)} tokens` : '',
    pvMissing: plan ? plan.missing.map((m) => ({ key: m, path: m })) : [],
    pvHasMissing: !!plan && plan.missing.length > 0,
    pvGraphNote: plan ? plan.graphNote : '', pvHasGraphNote: !!plan && !!plan.graphNote,
    pvUnfilled: plan && plan.unfilled.length ? `Still empty: ${plan.unfilled.map((v) => `[${v}]`).join(' ')}. They stay as written in the prompt.` : '',
    pvHasUnfilled: !!plan && plan.unfilled.length > 0,
    pvAuto: pw ? AUTOMATION.find((a) => a.id === pw.automation)!.hint : '',
    pvStacks: plan && plan.stacks.length ? `Sample project stack: ${plan.stacks.slice(0, 5).join(', ')}` : '',
    onPreviewApply: () => { if (p && pw) c.go(pw, p.vars, p.plan); },
    onPreviewClose: () => { c.preview = null; changed(); },
    hasImport: !!ic,
    imCount: ic ? (ic.items.length ? `${plural(ic.items.length, 'workflow')} ready to import` : 'Nothing to import') : '',
    imErrors: ic ? ic.errors.slice(0, 8).map((e, i) => ({ key: String(i), text: e })) : [],
    imHasErrors: !!ic && ic.errors.length > 0,
    imMoreErrors: ic && ic.errors.length > 8 ? `…and ${ic.errors.length - 8} more` : '',
    imBundle: ic && ic.kind === 'bundle' ? `Team bundle${ic.team ? ' “' + ic.team + '”' : ''}${ic.author ? ' from ' + ic.author : ''}` : '',
    imIsBundle: !!ic && ic.kind === 'bundle',
    imModes: (['merge', 'replace'] as const).map((m) => ({ key: m, label: m === 'merge' ? 'Merge (same ids are updated)' : 'Replace the whole list', pressed: !!ic && ic.mode === m, ...seg(!!ic && ic.mode === m), onClick: () => { if (c.importCheck) { c.importCheck = { ...c.importCheck, mode: m }; changed(); } } })),
    imCanImport: !!ic && ic.items.length > 0,
    onImportConfirm: () => c.confirmImport(),
    onImportClose: () => { c.importCheck = null; changed(); },
    templatesOpen: c.menu === 'templates',
    templates: TEMPLATES.map((t, i) => ({ key: String(i), name: t.name, category: t.category, ink: categoryInk(t.category), blurb: t.description, extra: [t.steps && t.steps.length ? plural(t.steps.length + 1, 'step') : '', t.branches && t.branches.length ? 'stack branch' : '', /\[[^\]]+\]/.test(t.instructions) ? 'asks for values' : ''].filter(Boolean).join(' · '), onAdd: () => c.addTemplate(i) })),
    labOpen: c.menu === 'lab',
    labQuery: c.labQuery,
    onLabQuery: (e: Ev) => { c.labQuery = e.target.value; changed(); },
    labPrompts: lab.map((x) => ({ key: x.id, title: x.title, meta: `${x.category}${x.favorite ? ' · favourite' : ''} · used ${x.uses}×`, first: x.body.trim().split('\n')[0].slice(0, 140), onUse: () => c.newFromPrompt(x.id) })),
    labEmpty: c.menu === 'lab' && lab.length === 0,
    onMenuClose: () => { c.menu = ''; changed(); },
  };
}
