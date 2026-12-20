/**
 * extras/library/millionView.ts
 *
 * Template values for "Extras - 1 Million Prompts.dc.html" from MillionController's state. UI strings go through t()
 * (one table, so the page can be translated in one place).
 */
import { estimateTokens } from '../tokens';
import { OPEN_IN, openInMenu } from '../studio/openIn';
import { FRAMEWORKS } from './frameworks';
import { ALL_OUTPUTS, ALL_ROLES, ALL_STACKS, ALL_TASKS, CATEGORIES, LANGUAGES, PACKS, STRUCTURE, TOTAL, TOTAL_V1, modelHint, narrow, page, promptAt, promptOfTheDay, qualityOf, related, roleCounts, type MillionPrompt } from './million';
import { placeholders } from './prompts';
import { usageStats } from './millionStore';
import { PAGE, type MillionController } from './millionController';
import { comparisonRoute, testPrompt } from './millionModels';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';

/** UI strings (English). Keys are stable; a translation replaces the values. */
export const MIL_STRINGS: Record<string, string> = {
  'hero.sub': 'expert prompts, generated from roles, tasks, stacks and output formats. Search, filter, fill in your details, remix with AI.',
  'search.placeholder': 'Try “security review fastapi”, “k8s”, or #123456 and Enter',
  'privacy': 'Everything here is generated in your browser. Only Remix and Test send the prompt to your model connection.',
  'empty': 'No prompt matches every word and filter.',
  'hint.placeholders': 'Fill the fields below: they replace the [square brackets] in the prompt before you copy or send it.',
  'compare.picked': 'Picked for Compare',
};
export const t = (k: string, vars: Record<string, string | number> = {}) => (MIL_STRINGS[k] || k).replace(/\{(\w+)\}/g, (_m, v: string) => String(vars[v] ?? ''));

const n = (x: number) => x.toLocaleString('en-US');
const chip = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)' });
const seg = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const HIT = 'color-mix(in srgb, var(--e-amber) 38%, transparent)';
type Ev = { target: { value: string } };

/** The robot on the left of the band follows the role family. */
function robotFor(role: string | null | undefined): string {
  const r = (role || '').toLowerCase();
  if (/security|penetration|threat|privacy|incident/.test(r)) return 'bot-reviewer';
  if (/front|ux|accessib|design|ios|android|mobile/.test(r)) return 'bot-frontend-dev';
  if (/architect|system|cto|principal/.test(r)) return 'bot-architect';
  if (/devops|reliab|platform|cloud|release|observab|mlops/.test(r)) return 'bot-system-designer';
  if (/data|analytic|bi |database|scientist/.test(r)) return 'bot-context-curator';
  if (/test|qa|evaluation/.test(r)) return 'bot-diff-reader';
  if (/prompt|ai |machine|llm|vision|recommend/.test(r)) return 'bot-reasoner';
  return 'bot-librarian';
}

/** Title split around the query words, for highlighting. */
function segs(text: string, ws: string[]) {
  const words = ws.filter((w) => w.length > 1);
  if (!words.length) return [{ key: '0', text, bg: 'transparent' }];
  const re = new RegExp('(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return text.split(re).filter(Boolean).map((p, i) => ({ key: String(i), text: p, bg: words.some((w) => w.toLowerCase() === p.toLowerCase()) ? HIT : 'transparent' }));
}

export function millionView(c: MillionController) {
  const changed = c.changed;
  const q = c.q;
  const nq = narrow(q);
  const fromLibrary = c.library !== 'all';
  const libNums = c.library === 'favourites' ? c.st.favourites : c.library === 'recent' ? c.st.recent.map((r) => r.n) : fromLibrary ? (c.st.collections.find((x) => x.id === c.library)?.items || []) : [];
  let results: MillionPrompt[] = fromLibrary ? libNums.slice(0, c.shown).map((x) => promptAt(x - 1)) : page(q, 0, Math.min(c.shown, nq.count), nq);
  if (c.st.prefs.sort === 'number') results = results.slice().sort((a, b) => a.index - b.index);
  if (c.st.prefs.sort === 'quality') results = results.slice().sort((a, b) => qualityOf(b).score - qualityOf(a).score || a.index - b.index);
  const total = fromLibrary ? libNums.length : nq.count;
  const rc = roleCounts(q);
  // Category counts under the other filters.
  const nqc = narrow({ ...q, category: null });
  const catCount = new Map<string, number>();
  for (const p of nqc.parts) { const per = p.r.length * p.s.length * p.o.length; for (const k of p.t) catCount.set(ALL_TASKS[k].category, (catCount.get(ALL_TASKS[k].category) || 0) + per); }
  const packCount = (id: string | null) => narrow({ ...q, pack: id }).count;
  const p = c.open;
  const route = p ? comparisonRoute() : null;
  const testing = c.testBusy || !!c.pair?.busy;
  const fields = p ? placeholders(c.text(p).replace(/\[([^\]\n]{2,40})\]/g, (m) => m)) : [];
  const ph = p ? placeholders(promptAtText(c, p)) : [];
  const quality = p ? qualityOf(p) : null;
  const usage = usageStats(c.st);
  const maxUse = Math.max(1, ...usage.roles.map((r) => r.n));
  const lastWord = (q.text.split(/\s+/).pop() || '').toLowerCase();
  const suggestions = lastWord.length >= 2 && !/^#?\d/.test(lastWord) ? [...new Set([...ALL_ROLES, ...ALL_STACKS, ...ALL_TASKS.map((x) => x.title)].filter((x) => x.toLowerCase().includes(lastWord) && x.toLowerCase() !== lastWord))].slice(0, 6) : [];
  type Relax = { label: string; drop: Partial<typeof q> };
  const maybe: (Relax | null)[] = [q.role ? { label: `role “${q.role}”`, drop: { role: null } } : null, q.category ? { label: `category ${q.category}`, drop: { category: null } } : null, q.stack ? { label: `stack ${q.stack}`, drop: { stack: null } } : null, q.output ? { label: 'the output filter', drop: { output: null } } : null, q.pack ? { label: 'the domain pack', drop: { pack: null } } : null, q.text ? { label: 'the search words', drop: { text: '' } } : null];
  const active: Relax[] = maybe.filter((x): x is Relax => !!x);
  const potd = promptOfTheDay();
  const remixes = p ? c.st.remixes[p.index + 1] || [] : [];
  const pNum = p ? p.index + 1 : 0;
  const tasksHere = [...new Set(nq.tasks.map((k) => ALL_TASKS[k].title))].slice(0, 24);

  return {
    failed: false,
    total: n(TOTAL),
    totalValue: TOTAL,
    countValue: total,
    heroSub: t('hero.sub'),
    searchPlaceholder: t('search.placeholder'),
    privacy: t('privacy'),
    count: n(total),
    countLabel: fromLibrary ? `${n(total)} prompts in this list` : nq.count === TOTAL ? `${n(TOTAL)} prompts` : `${n(nq.count)} of ${n(TOTAL)} prompts`,
    liveCount: `${n(total)} prompts match`,
    newNote: `${n(TOTAL - TOTAL_V1)} new this round: four domain packs, 20 roles, 30 tasks, 10 stacks and 5 output formats. Numbers 1 to ${n(TOTAL_V1)} are unchanged.`,
    robot: robotFor(q.role),
    // The band robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in that robot's colour.
    heroIcon: featureById('prompts')?.icon || '',
    robotColor: objectColor(robotFor(q.role)),
    roleTitle: q.role || 'Every role',
    roleSub: q.role ? `${n(nq.count)} prompts for this role with the current filters` : `${ALL_ROLES.length} roles × ${ALL_TASKS.length} tasks × ${ALL_STACKS.length} stacks × ${ALL_OUTPUTS.length} output formats`,
    activeKey: q.role || 'all',
    roles: [null, ...ALL_ROLES].map((r, i) => {
      const on = q.role === r;
      return { key: r || 'all', code: r ? String(i).padStart(2, '0') : '∞', label: r || 'All roles', on, count: r ? n(rc.get(r) || 0) : n(narrow({ ...q, role: null }).count), bg: on ? '#FFFFFF' : 'rgba(255,255,255,.09)', fg: on ? '#0A1224' : '#FFFFFF', border: on ? '#FFFFFF' : 'rgba(255,255,255,.2)', codeFg: on ? '#1745E0' : '#A9C2FF', countFg: on ? '#3A4A6B' : '#BFD3FF', shadow: on ? '0 16px 30px -16px rgba(0,0,0,.55)' : 'none', onClick: () => c.set({ role: r }) };
    }),
    query: q.text,
    searchRef: c.searchRef,
    onQuery: (e: Ev) => c.set({ text: e.target.value }),
    onQueryKey: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== 'Enter') return;
      const m = /^#?\s*([\d,]{1,10})$/.exec(q.text.trim());
      if (m) { e.preventDefault(); if (!c.openNumber(+m[1].replace(/,/g, ''))) c.toast(`Prompt numbers go from 1 to ${n(TOTAL)}.`); }
      else if (results[0]) c.show(results[0]);
    },
    suggestions: suggestions.map((s) => ({ key: s, label: s, onClick: () => c.set({ text: (q.text.replace(/\S+$/, '') + s).trim() }) })),
    hasSuggestions: suggestions.length > 0,
    corrected: nq.corrected.length ? `Showing results for ${nq.corrected.map((x) => `“${x.to}”`).join(', ')} (you typed ${nq.corrected.map((x) => `“${x.from}”`).join(', ')})` : '',
    hasCorrected: nq.corrected.length > 0,
    onSurprise: () => c.surprise(),
    categories: [null, ...CATEGORIES].map((cat) => ({ key: cat || 'all', label: cat || 'All', count: cat ? n(catCount.get(cat) || 0) : n(nqc.count), pressed: q.category === cat, ...chip(q.category === cat), onClick: () => c.set({ category: cat }) })),
    packs: [{ id: null as string | null, label: 'All domains' }, ...PACKS.map((x) => ({ id: x.id as string | null, label: x.label }))].map((x) => ({ key: x.id || 'all', label: x.label, count: n(packCount(x.id)), pressed: (q.pack || null) === x.id, ...chip((q.pack || null) === x.id), onClick: () => c.set({ pack: x.id }) })),
    stackValue: q.stack || '',
    stacks: ALL_STACKS.map((s) => ({ key: s, label: s })),
    onStack: (e: Ev) => c.set({ stack: e.target.value || null }),
    outputValue: q.output || '',
    outputs: ALL_OUTPUTS.map((o) => ({ key: o, label: o })),
    onOutput: (e: Ev) => c.set({ output: e.target.value || null }),
    onReset: () => c.reset(false),
    onClearAll: () => c.reset(true),
    isFiltered: !!(q.role || q.category || q.stack || q.output || q.pack),
    hasText: !!q.text,
    narrowScreen: c.narrowScreen,
    wideScreen: !c.narrowScreen,
    filtersOpen: c.menu === 'filters',
    onFilters: () => { c.menu = c.menu === 'filters' ? '' : 'filters'; changed(); },
    /* library */
    libraries: [{ id: 'all', label: 'Catalog' }, { id: 'favourites', label: `Favourites ${c.st.favourites.length}` }, { id: 'recent', label: `Recent ${c.st.recent.length}` }, ...c.st.collections.map((x) => ({ id: x.id, label: `${x.name} ${x.items.length}` }))].map((x) => ({ key: x.id, label: x.label, pressed: c.library === x.id, ...seg(c.library === x.id), onClick: () => { c.library = x.id; c.shown = PAGE; changed(); } })),
    fromLibrary,
    inCollection: fromLibrary && c.library !== 'favourites' && c.library !== 'recent',
    onExportCollection: () => c.exportCollection(c.library),
    onPrintCollection: () => c.printCollection(c.library),
    onRemoveCollection: () => { c.store({ ...c.st, collections: c.st.collections.filter((x) => x.id !== c.library) }); c.library = 'all'; changed(); },
    importRef: c.importRef,
    onImportClick: () => c.importRef.current?.click(),
    onImportFile: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (f) await c.importCollection(f); e.target.value = ''; },
    newCollection: c.newCollection,
    onNewCollection: (e: Ev) => { c.newCollection = e.target.value; changed(); },
    onAddCollection: () => { if (!c.newCollection.trim()) return; c.store({ ...c.st, collections: [...c.st.collections, { id: Math.random().toString(36).slice(2, 10), name: c.newCollection.trim(), items: p ? [p.index + 1] : [], createdAt: Date.now() }] }); c.newCollection = ''; c.toast(p ? 'Collection created with this prompt' : 'Collection created'); },
    /* display */
    sorts: (['relevance', 'number', 'quality'] as const).map((s) => ({ key: s, label: s === 'relevance' ? 'Relevance' : s === 'number' ? 'Number' : 'Quality', pressed: c.st.prefs.sort === s, ...seg(c.st.prefs.sort === s), onClick: () => c.setPref('sort', s) })),
    sortNote: c.st.prefs.sort !== 'relevance' ? 'Sorted within the loaded prompts' : '',
    views: (['grid', 'list'] as const).map((v) => ({ key: v, label: v === 'grid' ? 'Cards' : 'List', pressed: c.st.prefs.view === v, ...seg(c.st.prefs.view === v), onClick: () => c.setPref('view', v) })),
    isGrid: c.st.prefs.view === 'grid',
    isList: c.st.prefs.view === 'list',
    compact: c.st.prefs.density === 'compact',
    onDensity: () => c.setPref('density', c.st.prefs.density === 'compact' ? 'comfortable' : 'compact'),
    densityLabel: c.st.prefs.density === 'compact' ? 'Comfortable' : 'Compact',
    cardPad: c.st.prefs.density === 'compact' ? '10px 12px' : '14px 15px',
    cardGap: c.st.prefs.density === 'compact' ? '5px' : '8px',
    gridMin: c.st.prefs.density === 'compact' ? '230px' : '270px',
    /* results */
    results: results.map((r, i) => {
      const num = r.index + 1;
      const fav = c.st.favourites.includes(num);
      const qs = qualityOf(r).score;
      return {
        key: String(r.index), num: '#' + n(num), title: r.task.title, titleSegs: segs(r.task.title, nq.words), goal: r.task.goal.charAt(0).toUpperCase() + r.task.goal.slice(1) + '.', category: r.task.category, pack: r.task.pack ? (PACKS.find((x) => x.id === r.task.pack) || { label: '' }).label : '', hasPack: !!r.task.pack,
        role: r.role, stack: r.stack, output: r.output, delay: Math.min(i, 20) * 18 + 'ms', quality: String(qs), qualityFg: qs >= 80 ? 'var(--e-green-ink)' : qs >= 60 ? 'var(--e-amber-ink)' : 'var(--e-text-3)',
        star: fav ? '★' : '☆', starFg: fav ? 'var(--e-amber)' : 'var(--e-text-4)', starLabel: fav ? 'Remove from favourites' : 'Add to favourites',
        onStar: (e: { stopPropagation: () => void }) => { e.stopPropagation(); c.favourite(num); },
        ring: c.focusIdx === i ? '0 0 0 3px rgba(46,107,255,.55)' : 'var(--shadow-card)', focused: c.focusIdx === i,
        onClick: () => c.show(r),
      };
    }),
    hasResults: results.length > 0,
    noResults: total === 0,
    emptyText: fromLibrary ? (c.library === 'favourites' ? 'No favourites yet. Star a prompt to keep it here.' : c.library === 'recent' ? 'Prompts you open show up here.' : 'This collection is empty. Open a prompt and add it from the drawer.') : t('empty'),
    relax: fromLibrary ? [] : active.map((a) => { const cnt = narrow({ ...q, ...a.drop }).count; return { key: a.label, label: `Drop ${a.label} → ${n(cnt)}`, onClick: () => c.set(a.drop) }; }).filter((x) => !/→ 0$/.test(x.label)),
    hasRelax: !fromLibrary && active.length > 0,
    hasMore: results.length < total,
    onMore: () => { if (results.length < total) { c.shown += PAGE; changed(); } },
    moreLabel: `Show ${Math.min(PAGE, total - results.length)} more`,
    showTop: c.shown > PAGE,
    /* side cards */
    potdNum: '#' + n(potd.index + 1), potdTitle: potd.task.title, potdMeta: `${potd.role} · ${potd.stack}`, onPotd: () => c.show(potd),
    tags: tasksHere.map((x) => ({ key: x, label: x, onClick: () => c.set({ text: x }) })),
    hasStats: usage.total > 0,
    statsLine: `${n(usage.total)} uses of ${n(usage.prompts)} prompts in this browser`,
    statRoles: usage.roles.map((r) => ({ key: r.role, label: r.role, n: String(r.n), w: Math.max(4, Math.round((r.n / maxUse) * 100)) + '%' })),
    /* drawer */
    isOpen: !!p,
    onClose: () => c.close(),
    openNum: p ? '#' + n(pNum) : '',
    openTitle: p ? p.task.title : '',
    openMeta: p ? `${p.role} · ${p.stack} · ${p.task.category}${p.task.pack ? ' · ' + (PACKS.find((x) => x.id === p.task.pack) || { label: '' }).label : ''}` : '',
    openText: c.text(),
    openTokens: p ? `~${n(estimateTokens(c.current()))} tokens` : '',
    openQuality: quality ? `Quality ${quality.score}/100${quality.notes.length ? ' · ' + quality.notes.join(', ') : ''}` : '',
    openHint: p ? modelHint(p) : '',
    structure: STRUCTURE.map((x) => ({ key: x, label: x })),
    fields: ph.map((k) => ({ key: k, label: k, value: c.values[k] || '', onInput: (e: Ev) => { c.values = { ...c.values, [k]: e.target.value }; changed(); } })),
    hasFields: ph.length > 0 || fields.length > 0,
    showHint: !!p && ph.length > 0 && !c.st.hintSeen,
    hintText: t('hint.placeholders'),
    onHintDone: () => c.store({ ...c.st, hintSeen: true }),
    variants: (['full', 'short', 'strict', 'junior', 'agent'] as const).map((v) => ({ key: v, label: v === 'full' ? 'Full' : v === 'short' ? 'Short' : v === 'strict' ? 'Strict' : v === 'junior' ? 'For a junior' : 'For an agent', pressed: c.st.prefs.variant === v && !c.st.prefs.framework, ...seg(c.st.prefs.variant === v && !c.st.prefs.framework), onClick: () => { c.st = { ...c.st, prefs: { ...c.st.prefs, framework: '' } }; c.setPref('variant', v); } })),
    languageValue: c.st.prefs.language,
    languages: LANGUAGES.map((l) => ({ key: l, label: l })),
    onLanguage: (e: Ev) => c.setPref('language', e.target.value),
    frameworkValue: c.st.prefs.framework,
    frameworks: FRAMEWORKS.map((f) => ({ key: f.id, label: `${f.name} · ${f.expansion}` })),
    onFramework: (e: Ev) => c.setPref('framework', e.target.value),
    favLabel: p && c.st.favourites.includes(pNum) ? '★ Favourite' : '☆ Favourite',
    onFav: () => p && c.favourite(pNum),
    rateUp: p && c.st.ratings[pNum] === 1, rateDown: p && c.st.ratings[pNum] === -1,
    upBg: p && c.st.ratings[pNum] === 1 ? 'var(--e-green)' : 'var(--e-card)', upFg: p && c.st.ratings[pNum] === 1 ? '#fff' : 'var(--e-text-2)',
    downBg: p && c.st.ratings[pNum] === -1 ? 'var(--e-red)' : 'var(--e-card)', downFg: p && c.st.ratings[pNum] === -1 ? '#fff' : 'var(--e-text-2)',
    onUp: () => c.rate(1), onDown: () => c.rate(-1),
    related: p ? related(p).map((r) => ({ key: String(r.index), num: '#' + n(r.index + 1), title: r.task.title, meta: r.stack, onClick: () => c.show(r) })) : [],
    collectionsFor: p ? c.st.collections.map((x) => { const on = x.items.includes(pNum); return { key: x.id, label: (on ? '✓ ' : '+ ') + x.name, pressed: on, ...chip(on), onClick: () => c.store({ ...c.st, collections: c.st.collections.map((y) => (y.id === x.id ? { ...y, items: on ? y.items.filter((z) => z !== pNum) : [...y.items, pNum] } : y)) }) }; }) : [],
    compareLabel: c.compareA && c.compareA !== pNum ? `Compare with #${n(c.compareA)}` : c.compareA === pNum ? t('compare.picked') : 'Compare…',
    onCompare: () => c.compare(),
    onCopy: () => c.copy(),
    onSave: () => c.saveToLab(),
    onSend: () => c.sendToCoding(),
    onAmplify: () => c.sendToAmplify(),
    onWorkflow: () => c.saveAsWorkflow(),
    exportOpen: c.menu === 'export',
    onExportMenu: () => { c.menu = c.menu === 'export' ? '' : 'export'; changed(); },
    onSplit: () => c.exportAs('split'),
    onCommand: () => c.exportAs('command'),
    onCursor: () => c.exportAs('cursor'),
    onAgents: () => c.exportAs('agents'),
    openInOpen: c.menu === 'openin',
    onOpenInMenu: () => { c.menu = c.menu === 'openin' ? '' : 'openin'; changed(); },
    openIn: openInMenu((id) => c.openInChat(id)),
    remixKinds: [['sharper', 'Sharper'], ['shorter', 'Shorter'], ['stricter', 'Stricter'], ['junior', 'For a junior'], ['agent', 'For an agent']].map(([k, label]) => ({ key: k, label, onClick: () => c.doRemix(k) })),
    remix: c.remix,
    hasRemix: !!c.remix,
    remixTitle: c.remixKind ? `Remixed by AI · ${c.remixKind}` : 'Remixed by AI',
    remixHistory: remixes.map((r, i) => ({ key: String(r.at) + i, label: `${r.kind} · ${new Date(r.at).toLocaleString()}`, onClick: () => { c.remix = r.text; c.remixKind = r.kind; changed(); } })),
    hasRemixHistory: remixes.length > 0,
    onClearRemix: () => { c.remix = ''; c.remixKind = ''; changed(); },
    testInput: c.testInput,
    onTestInput: (e: Ev) => { c.testInput = e.target.value; changed(); },
    onTest: () => c.test(),
    testOut: c.testOut,
    hasTestOut: !!c.testOut || c.testBusy,
    testBusy: testing,
    actionsBusy: c.busy || testing,
    canCompareModels: !!route,
    activeModel: route ? `${route.label} · ${route.primary}` : '',
    otherModels: route?.models.map(id => ({ key: id })) || [],
    secondModel: c.secondModel,
    onSecondModel: (e: Ev) => { c.secondModel = e.target.value; changed(); },
    compareDisabled: c.busy || testing || !c.secondModel.trim(),
    onCompareModels: () => route && c.compareModels(route.key),
    paired: !!c.pair,
    modelRuns: c.pair?.cards() || [],
    originalSample: c.pair?.prompt || '',
    changedSample: c.pair && testPrompt(c.current(), c.testInput) !== c.pair.prompt,
    onStop: () => c.stop(),
    busy: c.busy,
    idle: !c.busy,
    error: c.error,
    hasError: !!c.error,
    notConnected: c.notConnected,
    onTestMode: () => c.testMode(),
    flash: c.flash,
    hasFlash: !!c.flash,
    onCloseMenus: () => { if (c.menu && c.menu !== 'filters') { c.menu = ''; changed(); } },
  };
}

/** The prompt text with the current options but without filled values (for the placeholder list). */
function promptAtText(c: MillionController, p: MillionPrompt): string {
  const saved = c.values;
  c.values = {};
  const text = c.text(p);
  c.values = saved;
  return text;
}
