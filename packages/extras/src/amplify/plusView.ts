/**
 * extras/amplify/plusView.ts
 *
 * Template values for AmplifyPlus (plus.ts): flat fields and handlers merged into AmplifyController.view(). Colours
 * are tokens from tokens/opendevv-theme.css, the dark prompt panel uses its own fixed palette (see the page).
 */
import { resolveSettings } from '../ai';
import { ago, copyText } from '../state';
import { CONTEXT_BUDGETS, CONTEXT_ROT_SHARE, fmtTokens } from '../tokens';
import { loadWorkflows, categoryColor } from '../workspace/workflows';
import { toCompare } from '../studio/power';
import { CUSTOM_DEFAULT, TEMPLATE_FIELDS } from './format';
import { DECORATORS } from './library';
import { colorSegments, connectionBudget, costRows, duplicateGroups, lineChanges, lintInstructions, promptScore } from './power';
import { splitPatterns } from '../ignore';
import { t } from './strings';
import * as S from './store';
import type { AmplifyController } from './controller';
import type { AmplifyPlus, PlusMenu } from './plus';

const sw = (on: boolean) => ({ bg: on ? 'var(--e-accent)' : 'rgba(255,255,255,.18)', x: on ? '16px' : '2px' });
const scoreColor = (n: number) => (n >= 75 ? 'var(--e-green)' : n >= 50 ? 'var(--e-amber)' : 'var(--e-red)');
const kb = (n: number) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

export function plusView(c: AmplifyController, x: AmplifyPlus, prompt: { text: string; tokens: number }) {
  const p = c.proj;
  const proj = p.project;
  const changed = () => c.changedNow();
  const menu = (m: PlusMenu) => () => { x.menu = x.menu === m ? '' : m; x.resetArm = false; changed(); };
  x.remember();
  const conflict = x.folder.conflict;
  x.refreshRelated();

  /* instructions: lint, score, finish line, clarifying questions, before / after */
  const issues = lintInstructions(c.instructions, { files: p.files.length, testCommand: x.testCommand, criteria: x.criteria });
  const budget = CONTEXT_BUDGETS.find((b) => b.id === c.prefs.budget) || CONTEXT_BUDGETS[0];
  const pct = (prompt.tokens / budget.tokens) * 100;
  const score = promptScore(c.instructions, issues, { files: p.files.length, maps: c.prefs.includeMap || c.prefs.repoMap, overBudget: pct >= 100, mentionsFiles: /@[\w./-]+|\b[\w-]+\.(ts|tsx|js|py|go|rs|java|rb|php|cs|sql)\b/.test(c.instructions) });
  const fix = (i: (typeof issues)[number]) => () => {
    if (!i.fix) return;
    if (i.fix.kind === 'append') c.instructions = c.instructions.replace(/\s+$/, '') + (c.instructions.trim() ? '\n' : '') + i.fix.text;
    else if (i.fix.kind === 'smart') return c.smartSelect();
    else return void x.writeCriteria();
    changed();
  };

  /* files: selected rows with pin, strip, parts and why */
  const sel = p.files;
  const shown = x.promptFiles();
  const after = new Map(shown.map((f) => [f.path, f.tokens]));
  const selRows = sel.slice(0, 60).map((f) => {
    const slash = f.path.lastIndexOf('/');
    const why = p.matched.get(f.path) || [];
    const pinned = p.pinned.has(f.path);
    const stripped = x.strip.has(f.path);
    const syms = x.syms(f);
    const chosen = x.parts.get(f.path);
    const now = after.get(f.path) ?? f.tokens;
    const flags = [f.eol === 'crlf' ? 'CRLF' : f.eol === 'mixed' ? 'mixed EOL' : '', f.bom ? 'BOM' : '', f.lossy ? 'not UTF-8' : ''].filter(Boolean).join(' \u00b7 ');
    return {
      key: f.path, name: f.path.slice(slash + 1), dir: slash > 0 ? f.path.slice(0, slash + 1) : '', path: f.path,
      tokens: now !== f.tokens ? `${fmtTokens(f.tokens)} \u2192 ${fmtTokens(now)}` : fmtTokens(f.tokens),
      why: why.length ? 'matched ' + why.slice(0, 4).join(', ') : '', hasWhy: why.length > 0,
      flags, hasFlags: !!flags,
      pinned, pinBg: pinned ? 'var(--e-accent)' : 'transparent', pinFg: pinned ? 'var(--e-on-accent)' : 'var(--e-text-3)', pinLabel: pinned ? 'Unpin ' + f.path : 'Pin ' + f.path,
      onPin: () => p.togglePin(f.path),
      stripped, stripBg: stripped ? 'var(--e-blue-soft)' : 'transparent', stripFg: stripped ? 'var(--e-blue-ink)' : 'var(--e-text-3)',
      onStrip: () => { if (x.strip.has(f.path)) x.strip.delete(f.path); else x.strip.add(f.path); changed(); },
      canParts: syms.length > 1, partsOpen: x.partsOpen === f.path, partsLabel: chosen && chosen.size ? `${chosen.size} of ${syms.length} parts` : 'Parts',
      partsBg: chosen && chosen.size ? 'var(--e-blue-soft)' : 'transparent',
      onParts: () => { x.partsOpen = x.partsOpen === f.path ? '' : f.path; changed(); },
      parts: x.partsOpen === f.path ? syms.map((s) => {
        const k = s.name + ':' + s.line;
        const on = !!chosen && chosen.has(k);
        return { key: k, label: s.name, meta: `${s.kind.toLowerCase()} \u00b7 lines ${s.line}\u2013${s.end}`, on, checkBg: on ? 'var(--e-accent)' : 'transparent', checkBorder: on ? 'var(--e-accent)' : 'var(--e-line-2)',
          onToggle: () => { const set = x.parts.get(f.path) || new Set<string>(); if (set.has(k)) set.delete(k); else set.add(k); x.parts.set(f.path, set); changed(); } };
      }) : [],
      onWholeFile: () => { x.parts.delete(f.path); changed(); },
      onRemove: () => p.toggle(f.path),
    };
  });

  /* project notes */
  const ex = (proj && proj.excluded) || [];
  const by = (r: string) => ex.filter((e) => e.reason === r).length;
  const exParts = [by('binary') ? `${by('binary')} binary` : '', by('large') ? `${by('large')} over 400 KB` : '', by('cap') ? `${by('cap')} over the size cap` : '', by('ignored') ? `${by('ignored')} by .gitignore` : ''].filter(Boolean);
  const errs = (proj && proj.errors) || [];
  const dups = duplicateGroups(sel);
  const lossy = sel.filter((f) => f.lossy);
  const since = x.lastCopied && prompt.text !== x.lastCopied ? lineChanges(x.lastCopied, prompt.text) : null;
  const settings = resolveSettings();
  const connId = settings ? connectionBudget(settings.model, settings.provider) : '';
  const conn = CONTEXT_BUDGETS.find((b) => b.id === connId);
  const rot = CONTEXT_ROT_SHARE * 100;
  const stats = proj ? S.loadStats(S.projectKey(proj)) : null;
  const toggle = (k: 'repoMap' | 'orderByRelevance' | 'onlyMentioned') => () => c.setPrefs({ [k]: !c.prefs[k] });
  const hist = x.menu === 'history' ? x.history().slice(0, 12) : [];
  const wfs = x.menu === 'workflows' ? loadWorkflows().slice().sort((a, b) => (b.lastUsed || b.updatedAt) - (a.lastUsed || a.updatedAt)).slice(0, 10) : [];
  const snippets = x.menu === 'snippets' ? S.loadSnippets() : [];
  const presets = S.loadPresets();

  return {
    /* walkthrough */
    walkthrough: x.walkthrough,
    onTour: () => void x.tour(),
    onDismissWalk: () => { x.walkthrough = false; S.markWalkthroughSeen(); changed(); },

    /* lint and score */
    lint: issues.map((i, n) => ({ key: i.id + n, text: i.text, hasFix: !!i.fix, fixLabel: i.fix ? i.fix.label : '', onFix: fix(i) })),
    hasLint: issues.length > 0,
    hasScore: !!c.instructions.trim(),
    scoreTotal: String(score.total),
    scoreColor: scoreColor(score.total),
    scoreBars: [['Clarity', score.clarity], ['Context', score.context], ['Constraints', score.constraints]].map(([label, n]) => ({ key: String(label), label: String(label), n: String(n), w: n + '%', color: scoreColor(Number(n)) })),

    /* finish line and model helpers */
    testCommand: x.testCommand,
    onTestCommand: (e: { target: { value: string } }) => { x.testCommand = e.target.value; changed(); },
    criteria: x.criteria,
    hasCriteria: !!x.criteria.trim(),
    onCriteria: (e: { target: { value: string } }) => { x.criteria = e.target.value; changed(); },
    onWriteCriteria: () => void x.writeCriteria(),
    onAskFirst: () => void x.askFirst(),
    hasClarify: !!x.clarify,
    clarifyQs: x.clarify ? x.clarify.q.map((q, i) => ({ key: 'q' + i, n: String(i + 1), q, a: x.clarify ? x.clarify.a[i] : '', onInput: (e: { target: { value: string } }) => { if (x.clarify) x.clarify.a[i] = e.target.value; changed(); } })) : [],
    onEnhanceAnswers: () => void x.enhanceWithAnswers(),
    onClarifyClose: () => { x.clarify = null; changed(); },
    canCompareEnhance: !!c.enhancedFrom,
    beforeAfter: x.beforeAfter && !!c.enhancedFrom,
    onBeforeAfter: () => { x.beforeAfter = !x.beforeAfter; changed(); },
    beforeText: c.enhancedFrom,
    afterText: c.instructions,

    /* snippets */
    snippetsOpen: x.menu === 'snippets',
    onSnippets: menu('snippets'),
    snippets: snippets.map((s) => ({ key: s.id, name: s.name, text: s.text, onInsert: () => { c.instructions = c.instructions.replace(/\s+$/, '') + (c.instructions.trim() ? '\n' : '') + s.text; x.menu = ''; changed(); }, onDelete: () => { S.saveSnippets(S.loadSnippets().filter((y) => y.id !== s.id)); changed(); } })),
    canSaveSnippet: !!c.instructions.trim(),
    onSaveSnippet: () => { const text = c.instructions.trim(); if (!text) return; S.saveSnippets([{ id: S.uid(), name: text.split('\n')[0].slice(0, 32), text }, ...S.loadSnippets()]); c.toast(t('snippet.saved')); changed(); },

    /* files */
    selRows,
    hasSelRows: selRows.length > 0,
    selMore: sel.length > 60 ? `+ ${sel.length - 60} more selected files` : '',
    related: x.related.map((r) => ({ key: r.path, path: r.path, why: r.why, onAdd: () => { p.selected.add(r.path); changed(); } })),
    hasRelated: x.related.length > 0,
    relatedBusy: x.relatedBusy,
    excludeText: c.prefs.exclude,
    onExclude: (e: { target: { value: string } }) => { c.setPrefs({ exclude: e.target.value }); p.setExclude(splitPatterns(e.target.value)); },
    excludeCount: p.exclude.length && proj ? `${proj.files.filter((f) => p.isExcluded(f.path)).length} files excluded` : '',
    hasExcludedNote: exParts.length > 0,
    excludedNote: `Left out when reading: ${exParts.join(', ')}.`,
    showExcluded: x.showExcluded,
    onShowExcluded: () => { x.showExcluded = !x.showExcluded; changed(); },
    excludedList: x.showExcluded ? ex.slice(0, 80).map((e) => ({ key: e.path, path: e.path, reason: e.reason === 'ignored' ? '.gitignore' : e.reason === 'binary' ? `binary${e.size ? ' \u00b7 ' + kb(e.size) : ''}` : e.reason === 'large' ? `${e.size ? kb(e.size) : 'large'} (over 400 KB)` : 'over the cap' })) : [],
    hasErrors: errs.length > 0,
    errorsNote: `${errs.length} file${errs.length === 1 ? '' : 's'} could not be read; the rest loaded.`,
    errorRows: errs.slice(0, 20).map((e) => ({ key: e.path, path: e.path, error: e.error })),
    hasDups: dups.length > 0,
    dupNote: dups.map((g) => g.join(' = ')).join('; '),
    onDedupe: () => { dups.forEach((g) => g.slice(1).forEach((q) => p.selected.delete(q))); changed(); },
    hasLossy: lossy.length > 0,
    lossyNote: `${lossy.map((f) => f.path).join(', ')} ${lossy.length === 1 ? 'is' : 'are'} not valid UTF-8; the text in the prompt may differ from the file.`,
    hasMoveNote: !!x.note,
    moveNote: x.note ? [x.note.moved.length ? `${x.note.moved.length} remembered file${x.note.moved.length === 1 ? '' : 's'} moved: ${x.note.moved.map((m) => `${m.from} \u2192 ${m.to}`).join(', ')}` : '', x.note.missing.length ? `${x.note.missing.length} no longer exist: ${x.note.missing.join(', ')}` : ''].filter(Boolean).join('. ') + '.' : '',
    onDismissMoveNote: () => { x.note = null; changed(); },
    accessLost: x.accessLost,
    onReconnect: () => void x.reconnect(),
    canReload: !!proj?.handle && !x.accessLost,
    readingFolder: x.folder.busy,
    onReload: () => void x.reloadFolder(),
    hasFileConflict: !!conflict && !x.accessLost,
    fileChanges: conflict?.changes.join('\n') || '',
    onKeepDraft: () => conflict && x.folder.resolve(conflict, true),
    onUseLatest: () => conflict && x.folder.resolve(conflict, false),
    indexNote: x.indexNote,
    hasIndexNote: !!x.indexNote,
    ghOpen: x.gh.open,
    onGh: () => { x.gh = { ...x.gh, open: !x.gh.open, error: '' }; changed(); },
    ghUrl: x.gh.url,
    onGhUrl: (e: { target: { value: string } }) => { x.gh = { ...x.gh, url: e.target.value }; changed(); },
    ghToken: x.gh.token,
    onGhToken: (e: { target: { value: string } }) => { x.gh = { ...x.gh, token: e.target.value }; changed(); },
    onGhKey: (e: KeyboardEvent) => { if (e.key === 'Enter') void x.loadGitHub(); },
    onGhLoad: () => void x.loadGitHub(),
    ghBusy: x.gh.busy,
    ghLabel: x.gh.busy ? t('github.loading') : 'Load',
    ghError: x.gh.error,
    hasGhError: !!x.gh.error,
    dragOver: x.dragOver,
    onDragOver: (e: DragEvent) => { e.preventDefault(); if (!x.dragOver) { x.dragOver = true; changed(); } },
    onDragLeave: (e: DragEvent) => { if (!e.relatedTarget) { x.dragOver = false; changed(); } },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) void x.onDrop(e.dataTransfer); },
    attachments: x.attachments.map((a, i) => ({ key: a.name, name: a.name, meta: [a.dims, kb(a.size)].filter(Boolean).join(' \u00b7 '), onRemove: () => { x.attachments.splice(i, 1); changed(); } })),
    hasAttachments: x.attachments.length > 0,
    onAttachImages: () => { const el = document.getElementById('amp-image-input'); if (el) el.click(); },
    onImagesInput: (e: { target: HTMLInputElement }) => { const files = Array.from(e.target.files || []); e.target.value = ''; void x.addEntries(files.map((f) => ({ path: f.name, file: f }))); },
    drawerOpen: x.drawer,
    onDrawer: () => { x.drawer = !x.drawer; changed(); },

    /* workflows */
    wfOpen: x.menu === 'workflows',
    onWorkflows: menu('workflows'),
    wfName: x.wfName,
    onWfName: (e: { target: { value: string } }) => { x.wfName = e.target.value; changed(); },
    onSaveWf: () => x.saveWorkflow(),
    workflows: wfs.map((w) => ({ key: w.id, name: w.name, cat: w.category, color: categoryColor(w.category), meta: `${w.files.length} paths \u00b7 used ${w.uses}\u00d7`, onApply: () => x.applyWorkflow(w.id) })),
    hasWorkflows: wfs.length > 0,

    /* reasoning styles: previews and presets */
    decoPreview: DECORATORS.filter((d) => c.prefs.decorators.includes(d.id)).map((d) => ({ key: d.id, label: d.label, text: d.text })),
    hasDecoPreview: c.prefs.decorators.length > 0,
    presets: presets.map((s) => ({ key: s.id, name: s.name, on: s.ids.length === c.prefs.decorators.length && s.ids.every((i) => c.prefs.decorators.includes(i)), onApply: () => c.setPrefs({ decorators: s.ids.filter((i) => DECORATORS.some((d) => d.id === i)) }), onDelete: () => { S.savePresets(S.loadPresets().filter((y) => y.id !== s.id)); changed(); } })),
    hasPresets: presets.length > 0,
    canSavePreset: c.prefs.decorators.length > 0,
    onSavePreset: () => { const labels = DECORATORS.filter((d) => c.prefs.decorators.includes(d.id)).map((d) => d.label); const name = labels.slice(0, 2).join(' + ') + (labels.length > 2 ? ` +${labels.length - 2}` : ''); S.savePresets([{ id: S.uid(), name, ids: [...c.prefs.decorators] }, ...S.loadPresets()]); c.toast(t('preset.saved', { name })); changed(); },

    /* prompt options */
    repoMap: c.prefs.repoMap, repoMapBg: sw(c.prefs.repoMap).bg, repoMapX: sw(c.prefs.repoMap).x, onToggleRepoMap: toggle('repoMap'),
    byRelevance: c.prefs.orderByRelevance, byRelevanceBg: sw(c.prefs.orderByRelevance).bg, byRelevanceX: sw(c.prefs.orderByRelevance).x, onToggleRelevance: toggle('orderByRelevance'),
    onlyMentioned: c.prefs.onlyMentioned, onlyMentionedBg: sw(c.prefs.onlyMentioned).bg, onlyMentionedX: sw(c.prefs.onlyMentioned).x, onToggleMentioned: toggle('onlyMentioned'),
    isCustom: c.prefs.format === 'custom',
    template: c.prefs.template || CUSTOM_DEFAULT,
    onTemplate: (e: { target: { value: string } }) => c.setPrefs({ template: e.target.value }),
    onTemplateReset: () => c.setPrefs({ template: CUSTOM_DEFAULT }),
    templateFields: TEMPLATE_FIELDS.map((f) => '{{' + f + '}}').join('  '),
    previewSegs: colorSegments(prompt.text.length > 6000 ? prompt.text.slice(0, 6000) + `\n\n\u2026 ${fmtTokens(prompt.tokens)} tokens in total` : prompt.text || 'Select files and write instructions to build the prompt.', c.prefs.format).map((s, i) => ({ key: 's' + i, t: s.t, c: s.c })),
    hasSinceCopy: !!since,
    sinceCopy: since ? `Since the last copy: +${since.added} / \u2212${since.removed} lines` : '',
    onCompareCopy: () => toCompare(x.lastCopied, prompt.text, 'Last copied prompt', 'Prompt now'),
    costs: costRows(prompt.tokens, settings ? settings.model : '').map((r) => ({ key: r.id, label: r.label, text: r.text, mine: r.mine, fg: r.mine ? '#FFFFFF' : '#C9D3E6', weight: r.mine ? '700' : '500' })),
    overRot: pct > rot,
    rotWarn: pct >= 100 ? `The prompt is over the ${budget.label.split(' \u00b7 ')[0]} window.` : `The prompt is past ${Math.round(rot)}% of the window, where answers start to degrade.`,
    onTrim: () => x.trimToRot(),
    onSplit: () => x.splitPrompt(),
    hasSplit: !!x.split,
    splitA: x.split ? fmtTokens(x.split.ta) + ' tokens' : '',
    splitB: x.split ? fmtTokens(x.split.tb) + ' tokens' : '',
    onCopyA: async () => { if (x.split) c.toast((await copyText(x.split.a)) ? 'Copied part 1' : t('copy.blocked')); },
    onCopyB: async () => { if (x.split) c.toast((await copyText(x.split.b)) ? 'Copied part 2' : t('copy.blocked')); },
    onCloseSplit: () => { x.split = null; changed(); },
    copiedNow: Date.now() - x.copiedAt < 1800,
    copyIdle: Date.now() - x.copiedAt >= 1800,
    copiedLabel: `\u2713 Copied as ${x.copiedFormat}`,
    historyOpen: x.menu === 'history',
    onHistory: menu('history'),
    historyRows: hist.map((h) => ({ key: h.id, title: h.title, meta: `${ago(h.at)} \u00b7 ${h.data.files.length} files \u00b7 ${fmtTokens(h.data.tokens)} tokens`, onRestore: () => x.restore(h) })),
    hasHistory: hist.length > 0,
    settingsOpen: x.menu === 'settings',
    onSettings: menu('settings'),
    onExportSettings: () => x.exportSettings(),
    onImportSettings: () => { const el = document.getElementById('amp-settings-input'); if (el) el.click(); },
    onSettingsFile: (e: { target: HTMLInputElement }) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) void x.importSettings(f); },
    onReset: () => x.reset(),
    resetLabel: x.resetArm ? 'Click again to reset' : 'Reset to defaults',
    resetBg: x.resetArm ? 'var(--e-red)' : 'transparent',
    resetFg: x.resetArm ? '#fff' : 'var(--e-text)',
    hasStats: !!stats && stats.copies > 0,
    statsLine: stats && stats.copies ? `This project: ${stats.copies} prompt${stats.copies === 1 ? '' : 's'} copied \u00b7 ${fmtTokens(stats.tokens)} tokens \u00b7 ${stats.enhances} enhanced \u00b7 last ${ago(stats.last)}` : '',
    rotOpen: x.menu === 'rot',
    onRot: menu('rot'),
    onCloseMenus: () => { if (x.menu) { x.menu = ''; changed(); } },
    connBudget: !!conn && !!settings,
    connLabel2: conn && settings ? `Connected \u00b7 ${conn.label.split(' \u00b7 ')[0]}` : '',
    connOn: !!conn && conn.id === budget.id,
    onConnBudget: () => { if (conn) c.setPrefs({ budget: conn.id }); },
  };
}
