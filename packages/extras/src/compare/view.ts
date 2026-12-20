/**
 * extras/compare/view.ts
 *
 * compareView(): CompareController state → flat values for "Extras - File Compare.dc.html": mode switch, the summary
 * band with the change map (or the folder treemap), inputs per mode, the AI strip, the sticky diff toolbar, diff rows
 * with syntax colours, the folder file list and the status bar. Row view models are cached per diff and options, so
 * streaming an AI answer does not rebuild thousands of rows on every update.
 */
import { connectionLabel, enableTestMode } from '../ai';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { familyOf, tokenColor } from '../syntax';
import { AI_ACTIONS, type CompareController, type Mode, type StatusFilter } from './controller';
import { fmtBytes, type FolderEntry } from './folders';
import { paint, splitRows, unifiedRows, type DiffModel, type Side } from './hunks';
import { extraView } from './extraView';

const MODES: { id: Mode; label: string }[] = [{ id: 'text', label: 'Text' }, { id: 'files', label: 'Files' }, { id: 'folders', label: 'Folders' }, { id: 'merge', label: 'Three-way' }];
/** Row height in px (12 px text, line-height 1.6) for the windowed rows of long diffs (wrap off). */
export const ROW_H = 19.2;
/** Diffs with more rows than this render only the rows in view. */
export const WINDOW_AT = 2500;

/** Line colours per palette: default tokens, stronger contrast, or blue / orange (red-green colour blindness). */
const PALETTES: Record<string, { addBg: string; delBg: string; addInk: string; delInk: string; addWord: string; delWord: string }> = {
  default: { addBg: 'var(--e-green-soft)', delBg: 'var(--e-red-soft)', addInk: 'var(--e-green-ink)', delInk: 'var(--e-red-ink)', addWord: 'rgba(22,163,74,.24)', delWord: 'rgba(239,68,68,.24)' },
  contrast: { addBg: '#C6F0D2', delBg: '#FFD0D0', addInk: '#004D1A', delInk: '#7A0010', addWord: 'rgba(0,110,40,.38)', delWord: 'rgba(200,0,30,.36)' },
  cb: { addBg: '#D6E8FF', delBg: '#FFE3C7', addInk: '#0B3D91', delInk: '#8A3B00', addWord: 'rgba(30,100,230,.3)', delWord: 'rgba(230,120,20,.34)' },
};
const SR = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
const STATUS_STYLE: Record<string, { fg: string; bg: string; label: string }> = {
  modified: { fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)', label: 'modified' },
  added: { fg: 'var(--e-green-ink)', bg: 'var(--e-green-soft)', label: 'added' },
  removed: { fg: 'var(--e-red-ink)', bg: 'var(--e-red-soft)', label: 'removed' },
  renamed: { fg: 'var(--e-violet-ink)', bg: 'var(--e-violet-soft)', label: 'renamed' },
  unchanged: { fg: 'var(--e-text-3)', bg: 'var(--e-chip)', label: 'same' },
};
const TILE: Record<string, string> = { modified: '#F5B971', added: '#5FD38D', removed: '#FF8A8A', renamed: '#C9A7FF', unchanged: 'rgba(255,255,255,.14)' };

const pill = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const chip = (on: boolean) => ({ bg: on ? 'var(--e-blue-soft)' : 'transparent', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-3)', border: on ? 'var(--e-accent)' : 'var(--e-line)' });

let rowCache: { key: string; model: DiffModel; split: unknown[]; unified: unknown[] } | null = null;

/** Trailing whitespace and tabs made visible (· and →) on a highlighted piece. */
function showWhitespace<T extends { text: string; bg: string }>(pieces: T[]): T[] {
  const out = pieces.map((p) => ({ ...p, text: p.text.replace(/\t/g, '→   ') }));
  const last = out[out.length - 1];
  if (last) {
    const m = /[ ]+$/.exec(last.text);
    if (m && last.text.trim()) { out[out.length - 1] = { ...last, text: last.text.slice(0, m.index) }; out.push({ ...last, text: '·'.repeat(m[0].length), bg: 'rgba(245,158,11,.35)' } as T); }
  }
  return out;
}

function sideView(s: Side, lang: string, syntax: boolean, dark: boolean, palette: string, showWs: boolean) {
  const P = PALETTES[palette] || PALETTES.default;
  const changedBg = s.kind === '-' ? P.delWord : P.addWord;
  const pieces = paint(s.segs, lang, syntax).map((p, i) => ({ key: i, text: p.text, fg: palette === 'contrast' && (s.kind === '-' || s.kind === '+') ? (s.kind === '-' ? P.delInk : P.addInk) : tokenColor(p.kind, dark) || 'inherit', bg: p.changed && (s.kind === '-' || s.kind === '+') ? changedBg : 'transparent' }));
  return {
    num: s.num,
    bg: s.kind === '-' ? P.delBg : s.kind === '+' ? P.addBg : s.kind === '' ? 'var(--e-card-2)' : 'transparent',
    mark: s.kind === '-' ? '−' : s.kind === '+' ? '+' : '',
    markFg: s.kind === '-' ? P.delInk : P.addInk,
    sr: s.kind === '-' ? 'Removed line ' + s.num + ': ' : s.kind === '+' ? 'Added line ' + s.num + ': ' : '',
    srStyle: SR,
    pieces: showWs ? showWhitespace(pieces).map((p, i) => ({ ...p, key: i })) : pieces,
  };
}

function rowViews(c: CompareController, m: DiffModel, lang: string) {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const view = c.viewMode();
  const key = [c.prefs.context, c.prefs.syntax, lang, dark, view, c.prefs.palette, c.prefs.showWs, [...c.x.expanded].join(',')].join('|');
  if (rowCache && rowCache.model === m && rowCache.key === key) return rowCache;
  const sv = (x: Side) => sideView(x, lang, c.prefs.syntax, dark, c.prefs.palette, c.prefs.showWs);
  const fold = (r: { key: string; count: number; line: number }) => ({ key: r.key, isHunk: false, isFold: true, isLine: false, foldText: `${r.count} unchanged line${r.count === 1 ? '' : 's'} from line ${r.line}`, onExpand: () => c.x.expand(r.key) });
  const split = view === 'split' ? splitRows(m, c.prefs.context, 120_000, c.x.expanded).map((r) => {
    if (r.type === 'hunk') return { key: r.key, isHunk: true, isFold: false, isLine: false, hunkId: r.hunk.id, hunkLabel: `@@ −${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@`, hunkNum: `Hunk ${r.hunk.id + 1}` };
    if (r.type === 'fold') return fold(r);
    return { key: r.key, isHunk: false, isFold: false, isLine: true, hunk: r.hunk, left: sv(r.left), right: sv(r.right), rightNum: r.right.num ? +r.right.num : 0 };
  }) : [];
  const unified = view === 'unified' ? unifiedRows(m, c.prefs.context, 160_000, c.x.expanded).map((r) => {
    if (r.type === 'hunk') return { key: r.key, isHunk: true, isFold: false, isLine: false, hunkId: r.hunk.id, hunkLabel: `@@ −${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@`, hunkNum: `Hunk ${r.hunk.id + 1}` };
    if (r.type === 'fold') return fold(r);
    return { key: r.key, isHunk: false, isFold: false, isLine: true, hunk: r.hunk, a: r.a, b: r.b, rightNum: r.b ? +r.b : 0, ...sv(r.side) };
  }) : [];
  rowCache = { key, model: m, split, unified };
  return rowCache;
}

/**
 * Adds per-hunk state on top of the cached rows: accepted, active, risk, moved blocks, the inline explanation and
 * question thread, the intent group highlight; line rows get the inline editor when their right line is edited.
 */
function withHunkState<T extends { isHunk: boolean; isLine?: boolean; hunkId?: number; rightNum?: number }>(rows: T[], c: CompareController, m: DiffModel) {
  const risk = c.x.risk(m);
  const mv = c.x.moves(m);
  const group = c.x.groups && c.x.groupSel != null ? new Set(c.x.groups[c.x.groupSel].hunks) : null;
  const canAccept = c.mode !== 'folders';
  const editing = c.x.editLine;
  return rows.map((r) => {
    if (r.isLine) {
      const ed = editing != null && r.rightNum === editing;
      return { ...r, editing: ed, notEditing: !ed, onEdit: () => { if (r.rightNum) c.x.startEdit(r.rightNum); } };
    }
    if (!r.isHunk || r.hunkId == null) return r;
    const id = r.hunkId;
    const on = c.accepted.has(id);
    const rk = risk.get(id);
    const from = mv.find((x) => x.to === id);
    const to = mv.find((x) => x.from === id);
    const note = c.x.notes.get(id);
    const thread = c.x.threads.get(id) || [];
    const dim = group && !group.has(id);
    return {
      ...r, accepted: on, active: c.active === id, rowBg: group && group.has(id) ? 'color-mix(in srgb, var(--e-amber) 22%, var(--e-card))' : c.active === id ? 'var(--e-blue-soft)' : 'var(--e-card-2)', opacity: dim ? 0.55 : 1,
      acceptLabel: on ? 'Accepted ✓' : 'Accept', acceptBg: on ? 'var(--e-green)' : 'var(--e-card)', acceptFg: on ? '#fff' : 'var(--e-text)', canAccept,
      onAccept: () => c.toggleAccept(id), onExplainHunk: () => c.x.explain(id), onFocus: () => c.jump(id), onCopyHunk: () => c.x.copyHunk(id),
      hasRisk: !!rk && rk.level !== 'low', riskLabel: rk ? `Risk ${rk.level}: ${rk.areas.slice(0, 3).join(', ')}` : '', riskBg: rk && rk.level === 'high' ? 'var(--e-red-soft)' : 'var(--e-amber-soft)', riskFg: rk && rk.level === 'high' ? 'var(--e-red-ink)' : 'var(--e-amber-ink)', riskTitle: rk ? `Risk score ${rk.score}/100 from what the changed lines touch: ${rk.areas.join(', ') || 'nothing sensitive'}` : '',
      hasMove: !!(from || to), moveLabel: from ? `Moved from hunk ${from.from + 1}` : to ? `Moved to hunk ${to.to + 1}` : '', onMove: () => c.jump(from ? from.from : to ? to.to : id),
      hasNote: note != null, note: note || 'Explaining…', noteBusy: c.x.noteBusy === id,
      threadOpen: c.x.threadOpen === id, onThread: () => { c.x.threadOpen = c.x.threadOpen === id ? null : id; c.changedNow(); },
      thread: thread.map((t, i) => ({ key: String(i), q: t.q, a: t.a || '…' })), hasThread: thread.length > 0,
      threadInput: c.x.threadInput, onThreadInput: (e: { target: { value: string } }) => { c.x.threadInput = e.target.value; c.changedNow(); },
      onThreadKey: (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter') { e.preventDefault(); c.x.ask(id); } }, onThreadSend: () => c.x.ask(id),
    };
  });
}

/** Rows in view for long diffs: a slice of the rows plus spacer heights (wrap is off, rows are ROW_H tall). */
function windowed<T>(rows: T[], c: CompareController): { rows: T[]; top: string; bottom: string; on: boolean } {
  if (rows.length <= WINDOW_AT) return { rows, top: '0px', bottom: '0px', on: false };
  const first = Math.max(0, Math.floor(c.x.scrollTop / ROW_H) - 40);
  const count = Math.ceil(c.x.viewH / ROW_H) + 80;
  return { rows: rows.slice(first, first + count), top: first * ROW_H + 'px', bottom: Math.max(0, rows.length - first - count) * ROW_H + 'px', on: true };
}

export function compareView(c: CompareController) {
  const f = featureById('compare');
  const conn = connectionLabel();
  const cur = c.current();
  const m = c.model();
  const lang = familyOf(cur.name) === 'text' ? '' : cur.name;
  const rv = rowViews(c, m, lang);
  const ex = extraView(c, m);
  const allRows = c.viewMode() === 'split' ? rv.split : rv.unified;
  const w0 = windowed(allRows as { isHunk: boolean; isLine?: boolean; hunkId?: number; rightNum?: number }[], c);
  const win = { ...w0, rows: withHunkState(w0.rows, c, m) };
  const changedLines = m.hunks.reduce((n, h) => n + Math.min(h.add, h.del), 0);
  const isFolders = c.mode === 'folders';
  const fold = isFolders ? c.folder() : null;
  const maxLine = Math.max(1, m.B.length, m.A.length);
  const sim = Math.round(m.similarity * 100);
  const accepted = c.accepted.size;

  return {
    title: f ? f.label : 'File Compare',
    blurb: f ? f.blurb : '',
    robot: f ? f.robot : 'bot-diff-reader',
    // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
    heroIcon: f ? f.icon : '',
    robotColor: objectColor(f ? f.robot : 'bot-diff-reader'),
    connLabel: conn || 'No model connected',
    connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
    modes: MODES.map((x) => ({ key: x.id, label: x.label, ...pill(c.mode === x.id), onClick: () => c.setMode(x.id) })),
    isText: c.mode === 'text',
    isFiles: c.mode === 'files',
    isFolders,

    /* band */
    bandName: isFolders ? c.title() : `${c.leftName}  →  ${c.rightName}`,
    addCount: '+' + (isFolders && fold ? fold.stats.add : m.add),
    delCount: '−' + (isFolders && fold ? fold.stats.del : m.del),
    bandSub: isFolders && fold ? `${fold.stats.total} files · ${fold.stats.changedPct}% changed · ${fold.stats.renamed} renamed` : c.computing ? 'Comparing…' : `${m.hunks.length} hunk${m.hunks.length === 1 ? '' : 's'} · ${changedLines} changed · ${sim}% similar${accepted ? ` · ${accepted} accepted` : ''}${m.hidden ? ` · ${m.hidden} lines ignored` : ''}`,
    simTitle: 'Similarity = 2 × lines both sides share ÷ all lines on both sides (lines hidden by Ignore options are not counted). 100% means identical; under 50% means mostly rewritten.',
    changeMap: m.hunks.map((h) => ({
      key: h.id, left: ((Math.max(0, h.bStart - 1) / maxLine) * 100).toFixed(2) + '%', width: Math.max(0.8, (Math.max(h.add, h.del, 1) / maxLine) * 100).toFixed(2) + '%',
      color: h.add && h.del ? '#F5B971' : h.add ? '#5FD38D' : '#FF8A8A', ring: c.active === h.id ? '0 0 0 2px #FFFFFF' : 'none', onClick: () => c.jump(h.id), label: `Hunk ${h.id + 1}: +${h.add} −${h.del}`,
    })),
    hasMap: !isFolders && m.hunks.length > 0,
    tiles: fold ? fold.entries.filter((e) => e.status !== 'unchanged' || fold.entries.length < 60).slice(0, 220).map((e) => ({ key: e.path, grow: String(Math.max(1, Math.round(Math.sqrt(Math.max(e.sizeL, e.sizeR) / 80)))), bg: TILE[e.status], title: `${e.path} · ${e.status}${e.add || e.del ? ` · +${e.add} −${e.del}` : ''}`, border: e.path === cur.name ? '#FFFFFF' : 'transparent', onClick: () => c.openFile(e.path) })) : [],
    hasTiles: isFolders && !!fold && fold.entries.length > 0,

    /* inputs: text */
    left: c.left,
    right: c.right,
    leftName: c.leftName,
    rightName: c.rightName,
    onLeft: (e: { target: { value: string } }) => c.setSide('left', e.target.value),
    onRight: (e: { target: { value: string } }) => c.setSide('right', e.target.value),
    onSwap: () => c.swap(),
    onExample: () => c.example(),
    onClear: () => { c.setSide('left', '', 'Original'); c.setSide('right', '', 'Changed'); },
    showInputs: c.showInputs,
    onToggleInputs: () => { c.showInputs = !c.showInputs; c.changedNow(); },
    inputsLabel: c.showInputs ? 'Hide inputs' : 'Edit inputs',

    /* inputs: files */
    dropL: dropZone(c, 'left'),
    dropR: dropZone(c, 'right'),
    leftInputRef: c.leftInput,
    rightInputRef: c.rightInput,
    onPickLeft: () => c.leftInput.current && c.leftInput.current.click(),
    onPickRight: () => c.rightInput.current && c.rightInput.current.click(),
    onLeftFile: (e: Event) => c.readInto('left', e),
    onRightFile: (e: Event) => c.readInto('right', e),
    onDropLeft: (e: DragEvent) => c.onDrop('left', e),
    onDropRight: (e: DragEvent) => c.onDrop('right', e),
    onDragLeft: (e: DragEvent) => { e.preventDefault(); if (c.dragSide !== 'left') { c.dragSide = 'left'; c.changedNow(); } },
    onDragRight: (e: DragEvent) => { e.preventDefault(); if (c.dragSide !== 'right') { c.dragSide = 'right'; c.changedNow(); } },
    onDragLeave: () => { c.dragSide = ''; c.changedNow(); },

    /* inputs: folders */
    lName: c.lp.project ? c.lp.project.name : 'Left folder',
    rName: c.rp.project ? c.rp.project.name : 'Right folder',
    lMeta: c.lp.project ? `${c.lp.project.files.length} files` : 'Not chosen',
    rMeta: c.rp.project ? `${c.rp.project.files.length} files` : 'Not chosen',
    lBusy: c.lp.busy, rBusy: c.rp.busy,
    canFolder: typeof window !== 'undefined' && !!window.showDirectoryPicker,
    onLeftFolder: () => c.lp.load('folder', true),
    onRightFolder: () => c.rp.load('folder', true),
    lFilesRef: c.lp.inputRef,
    rFilesRef: c.rp.inputRef,
    onLeftFiles: c.lp.onFilesInput,
    onRightFiles: c.rp.onFilesInput,
    onPickLeftFiles: () => c.lp.inputRef.current && c.lp.inputRef.current.click(),
    onPickRightFiles: () => c.rp.inputRef.current && c.rp.inputRef.current.click(),
    onFolderExample: () => c.loadFolderExample(),
    ignore: c.prefs.ignore,
    onIgnore: (e: { target: { value: string } }) => c.setPref('ignore', e.target.value),
    renamesOn: c.prefs.renames,
    renamesBg: c.prefs.renames ? 'var(--e-accent)' : 'var(--e-line-2)',
    renamesX: c.prefs.renames ? '16px' : '2px',
    onToggleRenames: () => c.setPref('renames', !c.prefs.renames),

    /* AI strip */
    aiActions: AI_ACTIONS.map((a) => ({ key: a.id, label: a.label, bg: c.aiKind === a.id ? '#FFFFFF' : 'rgba(255,255,255,.07)', fg: c.aiKind === a.id ? '#0A1222' : '#E6ECF7', onClick: () => c.runAi(a.id) })),
    aiBusy: c.aiBusy,
    aiIdle: !c.aiBusy,
    hasAi: !!c.aiText || c.aiBusy,
    aiTitle: c.aiTitle,
    aiText: c.aiText,
    aiWaiting: c.aiBusy && !c.aiText,
    status: c.status,
    onStopAi: () => c.stopAi(),
    onCopyAi: () => c.copy(c.aiText, 'Copied'),
    onClearAi: () => { c.aiText = ''; c.aiKind = ''; c.changedNow(); },

    /* toolbar */
    onPrev: () => c.go(-1),
    onNext: () => c.go(1),
    navLabel: m.hunks.length ? `${Math.min(c.active + 1, m.hunks.length)} / ${m.hunks.length}` : '0 / 0',
    views: (['split', 'unified'] as const).map((v) => ({ key: v, label: v === 'split' ? 'Side by side' : 'Unified', pressed: c.viewMode() === v, ...pill(c.viewMode() === v), onClick: () => c.setPref('view', v) })),
    narrowNote: c.narrow ? 'Unified view under 700 px' : '',
    contexts: [0, 3, 5, 10, -1].map((n) => ({ key: n, label: n < 0 ? 'All' : String(n), ...pill(c.prefs.context === n), onClick: () => c.setPref('context', n) })),
    toggles: ([['ignoreWs', 'Ignore whitespace'], ['ignoreCase', 'Ignore case'], ['ignoreComments', 'Ignore comments'], ['ignoreImports', 'Ignore import order'], ['showWs', 'Show whitespace'], ['lineNumbers', 'Line numbers'], ['syntax', 'Syntax'], ['wrap', 'Wrap']] as const).map(([k, label]) => ({ key: k, label, pressed: !!c.prefs[k], ...chip(!!c.prefs[k]), onClick: () => c.setPref(k, !c.prefs[k]) })),
    palettes: ([['default', 'Colours'], ['contrast', 'High contrast'], ['cb', 'Colour-blind safe']] as const).map(([k, label]) => ({ key: k, label, pressed: c.prefs.palette === k, ...pill(c.prefs.palette === k), onClick: () => c.setPref('palette', k) })),
    acceptedLabel: m.hunks.length ? `${accepted} of ${m.hunks.length} accepted` : '',
    hasHunks: m.hunks.length > 0,
    onAcceptAll: () => c.setAll(true),
    onRevertAll: () => c.setAll(false),
    canMerge: accepted > 0,
    onDownloadMerged: () => c.downloadMerged(),
    onCopyMerged: () => c.copy(c.merged(), 'Merged result copied'),
    exportOpen: c.exportOpen,
    onToggleExport: () => { c.exportOpen = !c.exportOpen; c.changedNow(); },
    onCopyPatch: () => { c.exportOpen = false; c.copy(c.patch(), 'Patch copied'); },
    onDownloadPatch: () => c.downloadPatch(),
    onExportMd: () => c.exportMarkdown(),
    onExportHtml: () => c.exportHtml(),
    onExportJson: () => c.exportJson(),

    /* diff */
    isSplit: c.viewMode() === 'split',
    isUnified: c.viewMode() === 'unified',
    splitRows: c.viewMode() === 'split' ? win.rows : [],
    unifiedRows: c.viewMode() === 'unified' ? win.rows : [],
    padTop: win.top,
    padBottom: win.bottom,
    windowNote: win.on ? `Long diff: ${allRows.length.toLocaleString()} rows, drawn as you scroll (wrap is off).` : '',
    hasWindowNote: win.on,
    ...ex,
    identical: !c.computing && !m.add && !m.del && !!(cur.before || cur.after),
    emptyBoth: !cur.before && !cur.after,
    hasRows: m.add + m.del > 0,
    currentName: cur.name || 'Nothing to compare',
    currentMeta: cur.entry && cur.entry.status === 'renamed' ? `renamed from ${cur.entry.oldPath} · ${Math.round(cur.entry.similarity * 100)}% similar` : `+${m.add} −${m.del}`,
    numW: c.prefs.lineNumbers ? '46px' : '0px',
    numPad: c.prefs.lineNumbers ? '8px' : '0px',
    ws: c.prefs.wrap && !win.on ? 'pre-wrap' : 'pre',
    wb: c.prefs.wrap && !win.on ? 'break-word' : 'normal',

    /* folders: list + status bar */
    ...(fold ? folderPart(c, fold.entries, fold.stats, cur.name) : { statusPills: [], fileRows: [], hasFiles: false, sbText: '' }),

    /* messages */
    hasError: !!c.error,
    error: c.error,
    notConnected: c.notConnected,
    onTestMode: () => { enableTestMode(); c.notConnected = false; c.changedNow(); },
    hasFlash: !!c.flash,
    flash: c.flash,
  };
}

function dropZone(c: CompareController, side: 'left' | 'right') {
  const name = side === 'left' ? c.leftName : c.rightName;
  const text = side === 'left' ? c.left : c.right;
  const size = side === 'left' ? c.leftSize : c.rightSize;
  const over = c.dragSide === side;
  return {
    name: text ? name : side === 'left' ? 'Drop the original file' : 'Drop the changed file',
    meta: text ? `${fmtBytes(size || text.length)} · ${text.split('\n').length} lines · ${familyOf(name)}` : 'or click to choose · drop two files here to fill both sides',
    has: !!text,
    bg: over ? 'var(--e-blue-soft)' : 'var(--e-card)',
    border: over ? 'var(--e-accent)' : text ? 'var(--e-line)' : 'var(--e-line-2)',
    dot: side === 'left' ? 'var(--e-red)' : 'var(--e-green)',
  };
}

function folderPart(c: CompareController, entries: FolderEntry[], stats: ReturnType<CompareController['folder']>['stats'], openName: string) {
  const filters: { id: StatusFilter; label: string; n: number }[] = [
    { id: 'changed', label: 'Changed', n: stats.total - stats.unchanged }, { id: 'modified', label: 'Modified', n: stats.modified }, { id: 'added', label: 'Added', n: stats.added },
    { id: 'removed', label: 'Removed', n: stats.removed }, { id: 'renamed', label: 'Renamed', n: stats.renamed }, { id: 'unchanged', label: 'Same', n: stats.unchanged }, { id: 'all', label: 'All', n: stats.total },
  ];
  const shown = entries.filter((e) => (c.statusFilter === 'all' ? true : c.statusFilter === 'changed' ? e.status !== 'unchanged' : e.status === c.statusFilter));
  const rows: { key: string; isDir: boolean; label: string; pad: string; status: string; statusFg: string; statusBg: string; add: string; del: string; bg: string; sub: string; onClick: () => void }[] = [];
  let lastDir = '\u0000';
  const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const dirCount = new Map<string, { n: number; add: number; del: number }>();
  for (const e of shown) { const d = dirOf(e.path); const x = dirCount.get(d) || { n: 0, add: 0, del: 0 }; x.n++; x.add += e.add; x.del += e.del; dirCount.set(d, x); }
  for (const e of shown) {
    const dir = dirOf(e.path);
    if (dir !== lastDir) { const dc = dirCount.get(dir)!; rows.push({ key: 'd:' + dir, isDir: true, label: dir || '(root)', pad: '8px', status: `${dc.n} file${dc.n === 1 ? '' : 's'}`, statusFg: '', statusBg: '', add: dc.add ? '+' + dc.add : '', del: dc.del ? '−' + dc.del : '', bg: 'transparent', sub: '', onClick: () => {} }); lastDir = dir; }
    const st = STATUS_STYLE[e.status];
    rows.push({ key: e.path, isDir: false, label: e.path.slice(dir ? dir.length + 1 : 0), pad: dir ? '22px' : '10px', status: st.label, statusFg: st.fg, statusBg: st.bg, add: e.add ? '+' + e.add : '', del: e.del ? '−' + e.del : '', bg: e.path === openName ? 'var(--e-blue-soft)' : 'transparent', sub: e.oldPath ? `from ${e.oldPath.split('/').pop()}` : '', onClick: () => c.openFile(e.path) });
  }
  const delta = stats.sizeR - stats.sizeL;
  return {
    statusPills: filters.map((x) => ({ key: x.id, label: x.label, n: String(x.n), ...chip(c.statusFilter === x.id), onClick: () => { c.statusFilter = x.id; c.changedNow(); } })),
    fileRows: rows,
    hasFiles: rows.length > 0,
    sbText: `${stats.total} files · ${stats.changedPct}% changed · ${fmtBytes(stats.sizeL)} → ${fmtBytes(stats.sizeR)} (${delta >= 0 ? '+' : '−'}${fmtBytes(Math.abs(delta))})`,
  };
}
