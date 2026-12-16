/**
 * extras/compare/extraView.ts
 *
 * Template values for CompareExtra's features (extra.ts): file facts, intent groups, review links, impact,
 * structure, pasted patches, binary and image files, GitHub sources, folder progress, binaries, three-way merge,
 * the minimap, history, the inline line editor and the extra export / merged-result actions.
 */
import { loadGitHubProject } from '../amplify/github';
import { sampleProject } from '../files';
import { loadProjects } from '../workspace/registry';
import type { ProjectState } from '../project';
import { compareBinaries, fmtBytes } from './folders';
import { factsNote, textInfo } from './analysis';
import type { CompareController } from './controller';
import type { DiffModel } from './hunks';

type Ev = { target: { value: string } };
const pill = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const lines = (s: string[]) => s.length.toLocaleString() + ' line' + (s.length === 1 ? '' : 's');

export function extraView(c: CompareController, m: DiffModel) {
  const x = c.x;
  const changed = () => c.changedNow();
  const isText = c.mode === 'text' || c.mode === 'files';
  const facts = isText && c.left && c.right ? factsNote(textInfo(c.left), textInfo(c.right)) : [];
  const struct = x.structOpen ? x.structure() : null;
  const canStruct = isText ? !!x.structure() : false;
  const refs = x.refs();
  const groups = x.groups || [];
  const total = Math.max(1, m.A.length, m.B.length);
  const hist = x.historyOpen ? x.history().slice(0, 12) : [];
  const binL = x.bin.left;
  const binR = x.bin.right;
  const binaries = c.mode === 'folders' ? compareBinaries(c.lp.project?.excluded, c.rp.project?.excluded) : [];
  const m3 = c.mode === 'merge' ? x.merge3() : null;
  const merged3 = m3 ? x.mergedThree(m3.chunks) : '';
  const unresolved = m3 ? m3.chunks.filter((k) => k.kind === 'conflict' && !x.m3.res[k.id]).length : 0;
  return {
    /* facts */
    encLeft: x.enc.left || '', encRight: x.enc.right || '', hasEnc: !!(x.enc.left || x.enc.right),
    facts: facts.map((t, i) => ({ key: String(i), text: t })), hasFacts: facts.length > 0,
    eolNote: m.eolOnly ? `${m.eolOnly} line${m.eolOnly === 1 ? '' : 's'} differ only by line ending (CRLF vs LF) and count as equal.` : '',
    hasEolNote: m.eolOnly > 0,
    hiddenNote: m.hidden ? `${m.hidden} line${m.hidden === 1 ? '' : 's'} left out by Ignore comments / Ignore import order. Accepting hunks keeps the left side's version of those lines.` : '',
    hasHiddenNote: m.hidden > 0,
    onCopyLeft: () => c.copySide('left'),
    onCopyRight: () => c.copySide('right'),

    /* intent groups and review links */
    onGroup: () => x.groupByIntent(),
    groupBusy: x.groupBusy,
    canGroup: m.hunks.length > 1 && c.mode !== 'merge',
    groups: groups.map((g, i) => { const on = x.groupSel === i; return { key: String(i), label: `${g.intent} · ${g.hunks.length}`, title: g.summary, pressed: on, bg: on ? 'var(--e-amber)' : 'rgba(255,255,255,.08)', fg: on ? '#1F1300' : '#E6ECF7', onClick: () => { x.groupSel = on ? null : i; if (!on) c.jump(g.hunks[0]); changed(); } }; }),
    hasGroups: groups.length > 0,
    refs: refs.map((r) => ({ key: r.label, label: r.label, onClick: () => c.jump(r.hunk) })),
    hasRefs: refs.length > 0,
    conventional: c.prefs.conventional,
    onConventional: () => c.setPref('conventional', !c.prefs.conventional),
    prTemplate: c.prefs.prTemplate,
    onPrTemplate: (e: Ev) => c.setPref('prTemplate', e.target.value),
    aiOptsOpen: x.historyOpen === false && aiOpts.open,
    onAiOpts: () => { aiOpts.open = !aiOpts.open; changed(); },

    /* merged result */
    onSendMerged: () => x.sendMerged(),
    onSaveMergedDisk: () => x.saveMergedToDisk(),
    onSaveMergedSandbox: () => x.saveMergedToSandbox(),
    onToCodeHawk: () => x.toCodeHawk(),
    onExportSvg: () => x.exportImage('svg'),
    onExportPng: () => x.exportImage('png'),
    onExportPdf: () => x.exportPdf(),

    /* history */
    historyOpen: x.historyOpen,
    onHistory: () => { x.historyOpen = !x.historyOpen; changed(); },
    history: hist.map((h) => ({ key: h.id, title: h.title, when: new Date(h.at).toLocaleString(), meta: `${h.data.left.split('\n').length} → ${h.data.right.split('\n').length} lines`, onRestore: () => x.restore(h) })),
    hasHistory: hist.length > 0,

    /* structure */
    canStruct,
    structOpen: x.structOpen && !!struct,
    onStruct: () => { x.structOpen = !x.structOpen; changed(); },
    structTitle: struct ? `${struct.format}: ${struct.changes.length} change${struct.changes.length === 1 ? '' : 's'} by key` : '',
    structRows: struct ? struct.changes.slice(0, 200).map((s, i) => ({ key: String(i), path: s.path, kind: s.kind, before: s.before, after: s.after, fg: s.kind === 'added' ? 'var(--e-green-ink)' : s.kind === 'removed' ? 'var(--e-red-ink)' : 'var(--e-amber-ink)' })) : [],
    structEmpty: !!struct && !struct.changes.length,

    /* impact */
    onImpact: () => x.runImpact(),
    impactBusy: x.impactBusy,
    hasImpact: !!x.impact,
    impactSymbols: x.impact ? x.impact.symbols.map((s) => ({ key: s.file + s.name, name: s.name, file: s.file, callers: s.callers.length ? 'Called by ' + s.callers.join(', ') : 'No callers found' })) : [],
    impactTests: x.impact ? x.impact.tests.map((t) => ({ key: t, path: t })) : [],
    hasImpactTests: !!x.impact && x.impact.tests.length > 0,
    impactNote: x.impact ? x.impact.note || `${x.impact.symbols.length} function${x.impact.symbols.length === 1 ? '' : 's'} touched · ${x.impact.tests.length} test file${x.impact.tests.length === 1 ? '' : 's'} cover them` : '',
    onImpactClose: () => { x.impact = null; changed(); },

    /* pasted unified diff */
    patchOpen: x.patchOpen,
    onPatchToggle: () => { x.patchOpen = !x.patchOpen; changed(); },
    patchText: x.patchText,
    onPatchText: (e: Ev) => { x.patchText = e.target.value; changed(); },
    onPatchShow: () => x.showPatch(),

    /* binary and image files */
    hasBin: c.mode === 'files' && !!(binL || binR),
    binRows: [binL ? { key: 'l', side: 'Left', name: binL.name, size: fmtBytes(binL.size), hash: binL.hash.slice(0, 16) + '…', full: binL.hash } : null, binR ? { key: 'r', side: 'Right', name: binR.name, size: fmtBytes(binR.size), hash: binR.hash.slice(0, 16) + '…', full: binR.hash } : null].filter(Boolean),
    binVerdict: binL && binR ? (binL.hash === binR.hash ? 'Identical bytes (same SHA-256).' : `Different files: ${binL.size === binR.size ? 'same size, different bytes' : `${fmtBytes(binL.size)} → ${fmtBytes(binR.size)}`}.`) : 'Add the other file to compare.',
    hasImages: !!(binL && binR && binL.image && binR.image),
    imgLeft: binL ? binL.url : '', imgRight: binR ? binR.url : '',
    imageViews: (['side', 'onion', 'diff'] as const).map((v) => ({ key: v, label: v === 'side' ? 'Side by side' : v === 'onion' ? 'Onion skin' : 'Pixel diff', pressed: x.imageView === v, ...pill(x.imageView === v), onClick: () => { x.imageView = v; if (v === 'diff' && !x.imgDiff) x.runImageDiff(); changed(); } })),
    imgSide: x.imageView === 'side', imgOnion: x.imageView === 'onion', imgDiffOn: x.imageView === 'diff',
    onion: x.onion, onionOpacity: String(x.onion / 100), onOnion: (e: Ev) => { x.onion = +e.target.value; changed(); },
    imgDiffUrl: x.imgDiff ? x.imgDiff.url : '', hasImgDiff: !!x.imgDiff,
    imgDiffText: x.imgDiff ? `${x.imgDiff.pct}% of pixels differ (${x.imgDiff.changed.toLocaleString()})${x.imgDiff.sameSize ? '' : ' · sizes differ, the right image was scaled'}` : 'Comparing pixels…',

    /* GitHub and Workspaces sources (folders) */
    remoteInput: x.remoteInput,
    onRemoteInput: (e: Ev) => { x.remoteInput = e.target.value; changed(); },
    onRemoteRefs: () => x.loadRemote('refs'),
    onRemotePr: () => x.loadRemote('pr'),
    onRemoteRepoRight: async () => { try { x.remoteBusy = true; changed(); const p = await loadGitHubProject(x.remoteInput); c.rp.setProject(p, false, false); x.remoteNote = `Right side: ${p.name} from GitHub (${p.files.length} files)`; } catch (e) { x.remoteNote = String((e as Error).message || e); } finally { x.remoteBusy = false; changed(); } },
    remoteBusy: x.remoteBusy, remoteIdle: !x.remoteBusy,
    remoteStatus: x.remoteProgress || x.remoteNote, hasRemoteStatus: !!(x.remoteProgress || x.remoteNote),
    folderBusy: x.folderBusy, folderProgress: x.folderProgress,
    onCancelFolders: () => x.cancelFolders(),
    binaries: binaries.slice(0, 60).map((b) => ({ key: b.path, path: b.path, status: b.status, size: b.sizeL && b.sizeR && b.sizeL !== b.sizeR ? `${fmtBytes(b.sizeL)} → ${fmtBytes(b.sizeR)}` : fmtBytes(b.sizeL || b.sizeR), fg: b.status === 'same size' ? 'var(--e-text-3)' : b.status === 'added' ? 'var(--e-green-ink)' : b.status === 'removed' ? 'var(--e-red-ink)' : 'var(--e-amber-ink)' })),
    hasBinaries: binaries.length > 0,
    binariesTitle: `${binaries.length} binary file${binaries.length === 1 ? '' : 's'} (compared by size; open them in Files mode for a SHA-256 or image diff)`,

    /* Workspaces projects as folder sides (remembered folders need the browser's permission again) */
    wsProjects: c.mode === 'folders' ? [{ key: '', label: 'Pick a project…' }, ...loadProjects().filter((p) => p.kind !== 'files').slice(0, 30).map((p) => ({ key: p.kind + ':' + p.name, label: `${p.name} · ${p.kind === 'folder' ? 'folder' : p.kind}` }))] : [],
    onWsLeft: (e: Ev) => openWs(c, c.lp, e.target.value),
    onWsRight: (e: Ev) => openWs(c, c.rp, e.target.value),
    folderErrors: [...((c.lp.project && c.lp.project.errors) || []).map((x) => ({ key: 'l' + x.path, text: `Left: could not read ${x.path} (${x.error})` })), ...((c.rp.project && c.rp.project.errors) || []).map((x) => ({ key: 'r' + x.path, text: `Right: could not read ${x.path} (${x.error})` }))].slice(0, 20),
    hasFolderErrors: !!((c.lp.project && c.lp.project.errors && c.lp.project.errors.length) || (c.rp.project && c.rp.project.errors && c.rp.project.errors.length)),

    /* three-way merge */
    isMerge: c.mode === 'merge',
    m3Base: x.m3.base, onM3Base: (e: Ev) => { x.m3 = { ...x.m3, base: e.target.value, res: {} }; changed(); },
    m3Mine: x.m3.mine, onM3Mine: (e: Ev) => { x.m3 = { ...x.m3, mine: e.target.value, res: {} }; changed(); },
    m3Theirs: x.m3.theirs, onM3Theirs: (e: Ev) => { x.m3 = { ...x.m3, theirs: e.target.value, res: {} }; changed(); },
    m3Conflict: x.m3.conflictText, onM3Conflict: (e: Ev) => { x.m3 = { ...x.m3, conflictText: e.target.value }; changed(); },
    onM3Import: () => x.importConflicts(),
    onM3Example: () => { x.m3 = { base: 'const total = items.reduce((n, i) => n + i.price, 0);\nconst tax = total * 0.2;\nreturn { total, tax };', mine: 'const total = items.reduce((n, i) => n + i.price * i.qty, 0);\nconst tax = total * 0.2;\nreturn { total, tax };', theirs: 'const total = items.reduce((n, i) => n + i.unitPrice, 0);\nconst tax = Math.round(total * 0.2);\nreturn { total, tax };', res: {}, conflictText: '' }; changed(); },
    m3Summary: m3 ? `${m3.conflicts} conflict${m3.conflicts === 1 ? '' : 's'}${m3.conflicts ? ` · ${unresolved} unresolved` : ''} · ${lines(merged3.split('\n'))} merged` : '',
    m3Chunks: m3 ? m3.chunks.filter((k) => k.kind === 'conflict').map((k) => k.kind === 'conflict' ? ({
      key: String(k.id), title: `Conflict ${k.id + 1}`, mine: k.mine.join('\n') || '(removed)', theirs: k.theirs.join('\n') || '(removed)', base: k.base.join('\n') || '(nothing)',
      choice: x.m3.res[k.id] || '', options: (['mine', 'theirs', 'both', 'base'] as const).map((r) => ({ key: r, label: r === 'mine' ? 'Take mine' : r === 'theirs' ? 'Take theirs' : r === 'both' ? 'Both' : 'Keep base', pressed: x.m3.res[k.id] === r, ...pill(x.m3.res[k.id] === r), onClick: () => x.resolve(k.id, x.m3.res[k.id] === r ? null : r) })),
    }) : null).filter(Boolean) : [],
    m3HasConflicts: !!m3 && m3.conflicts > 0,
    m3Merged: merged3,
    onM3Copy: () => c.copy(merged3, unresolved ? 'Copied with conflict markers for the unresolved parts' : 'Merged result copied'),
    onM3Download: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([merged3], { type: 'text/plain' })); a.download = 'merged.txt'; a.click(); },
    onM3ToCompare: () => { c.mode = 'text'; c.setSide('left', x.m3.mine, 'Mine'); c.setSide('right', merged3, 'Merged'); },

    /* minimap */
    minimap: m.hunks.map((h) => ({ key: String(h.id), top: ((Math.max(0, h.bStart - 1) / total) * 100).toFixed(2) + '%', height: Math.max(0.6, (Math.max(h.add, h.del, 1) / total) * 100).toFixed(2) + '%', color: h.add && h.del ? '#F5B971' : h.add ? '#5FD38D' : '#FF8A8A', ring: c.active === h.id ? '0 0 0 2px var(--e-accent)' : 'none', label: `Hunk ${h.id + 1}`, onClick: () => c.jump(h.id) })),
    hasMinimap: m.hunks.length > 0 && c.mode !== 'merge',

    /* inline edit (text mode: double-click a right-side line) */
    editText: x.editText,
    onEditText: (e: Ev) => { x.editText = e.target.value; changed(); },
    onEditKey: (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter') { e.preventDefault(); x.commitEdit(); } else if (e.key === 'Escape') { e.preventDefault(); x.editLine = null; changed(); } },
    onEditDone: () => x.commitEdit(),
    canEditInline: c.mode === 'text',
    computing: c.computing,
  };
}

/** UI-only state for the AI options popover. */
const aiOpts = { open: false };

/** Opens a Workspaces project on one side: the sample, the sandbox, or a remembered folder. */
async function openWs(c: CompareController, side: ProjectState, value: string): Promise<void> {
  if (!value) return;
  const i = value.indexOf(':');
  const kind = value.slice(0, i);
  const name = value.slice(i + 1);
  if (kind === 'sample') side.setProject(sampleProject(), false, false);
  else if (kind === 'sandbox') await side.load('sandbox');
  else if (!(await side.openRemembered(name))) return c.toast(`${name} needs permission again. Use Reconnect, or open the folder.`);
  c.changedNow();
}
