/**
 * extras/studio/power.ts
 *
 * Template values for the Studio features that sit around the answer, merged into ExtrasStudio.dc.html's values next
 * to controller.view() and ribbonView():
 *   versions      every run and refinement of the current input, as v1 v2 … chips
 *   refine        one-click follow-ups ("Shorter", "Add risks") and a free-text change request
 *   stats         words, reading time and Flesch Reading Ease of the answer
 *   open in       Claude, ChatGPT, Perplexity … (copy first, prefill where the product supports it)
 *   variants      What's on Your Mind's Three versions as cards with "Use this one"
 *   code          CodeWhisper's Copy code and Compare with my code (hands the pair to File Compare)
 *   templates     fill-in templates for the input
 *   voice         dictation into the input
 *   doc health    DocForge's local documentation coverage, with "Document the gaps"
 *   suite         Blueprint's Complete suite reader (one tab per document, .zip download)
 */
import { ago, copyText, downloadText, openTool } from '../state';
import { featureById } from '../registry';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { textStats, extractCode, splitVersions, versionsNote, placeholdersOf, fillPlaceholders } from './text';
import { OPEN_IN, openIn, openInMenu } from './openIn';
import { docHealth, missingOf, type DocHealth } from './docHealth';
import type { StudioController } from './controller';

/** Doc health is recomputed only when the project or the attached files change. */
const healthCache = new WeakMap<StudioController, { files: { path: string; text: string }[]; value: DocHealth }>();

const scoreColor = (pct: number, target: number) => (pct >= target ? 'var(--e-green)' : pct >= target / 2 ? 'var(--e-amber)' : 'var(--e-red)');
const wordCount = (count: number) => count.toLocaleString() + (count === 1 ? ' word' : ' words');

const STATUS: Record<string, { label: string; dot: string }> = {
  queued: { label: 'Queued', dot: 'var(--e-text-4)' },
  writing: { label: 'Writing', dot: 'var(--e-accent)' },
  done: { label: 'Done', dot: 'var(--e-green)' },
  failed: { label: 'Failed', dot: 'var(--e-red)' },
  stopped: { label: 'Stopped', dot: 'var(--e-amber)' },
};

export function health(ctl: StudioController): DocHealth | null {
  if (!ctl.cfg.docHealth) return null;
  const p = ctl.proj.project;
  const files = p ? p.files : ctl.proj.files;
  if (!files.length) {
    healthCache.delete(ctl);
    return null;
  }
  // Snapshot the strings so in-place edits and renames of equal length invalidate the scan.
  const hit = healthCache.get(ctl);
  if (hit && hit.files.length === files.length &&
      files.every((file, i) => file.path === hit.files[i].path && file.text === hit.files[i].text)) return hit.value;
  const value = docHealth(files);
  healthCache.set(ctl, { files: files.map(({ path, text }) => ({ path, text })), value });
  return value;
}

/** Opens File Compare on `left` → `right` (inside the app the Extras frame switches; standalone the page changes). */
export function toCompare(left: string, right: string, leftName: string, rightName: string) {
  try {
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left, right, leftName, rightName, at: Date.now() }));
  } catch {
    /* storage full or blocked: File Compare opens on its example instead */
  }
  const f = featureById('compare');
  if (f) openTool(f.id);
}

/** Size of the input, the long-input warning, and the paste / drop handlers. */
function inputValues(ctl: StudioController) {
  const t = ctl.input;
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  const tokens = Math.ceil(t.length / 4);
  // Past ~30k characters (~7.5k tokens) a pasted input costs more than attaching the file and lets the model skim.
  const long = t.length > 30_000;
  return {
    inputStats: t ? `${t.length.toLocaleString('en-US')} characters · ${words.toLocaleString('en-US')} words · about ${tokens.toLocaleString('en-US')} tokens` : '',
    hasInputStats: !!t,
    hasInputWarn: long,
    inputWarn: long ? `Long input. ${ctl.cfg.useFiles ? 'Attaching the files instead keeps the prompt smaller.' : 'Consider trimming it to the part that matters.'}` : '',
    onPaste: () => ctl.pasteClipboard(),
    onInputDragOver: (e: any) => { if (e && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); },
    onInputDrop: (e: any) => {
      const f = e && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      e.preventDefault();
      ctl.dropFile(f);
    },
  };
}

/** The Recent strip with search, a tag for the action, delete per run and a two-click Clear all. */
function historyValues(ctl: StudioController) {
  const cfg = ctl.cfg;
  const q = ctl.historyQuery.trim().toLowerCase();
  const tagOf = (action: string) => (action === 'suite' ? 'Suite' : (cfg.actions.find((a) => a.id === action) || { label: '' }).label);
  const rows = ctl.history
    .map((h) => ({ h, tag: cfg.actions.length > 1 || h.data.action === 'suite' ? tagOf(h.data.action) : '' }))
    .filter(({ h, tag }) => !q || `${h.title} ${tag}`.toLowerCase().includes(q))
    .slice(0, 16);
  return {
    history: rows.map(({ h, tag }) => ({
      key: h.id,
      title: h.title,
      when: ago(h.at),
      tag,
      hasTag: !!tag,
      onClick: () => ctl.restore(h.id),
      onDelete: (e: any) => { if (e && e.stopPropagation) e.stopPropagation(); ctl.deleteHistory(h.id); },
    })),
    hasHistory: ctl.history.length > 0 && cfg.mode !== 'chat',
    historyEmpty: !!q && rows.length === 0,
    historyQuery: ctl.historyQuery,
    onHistoryQuery: (e: any) => { ctl.historyQuery = String(e.target.value || ''); ctl.changedNow(); },
    clearLabel: ctl.clearArmed ? 'Click again to clear' : 'Clear all',
    clearBg: ctl.clearArmed ? 'var(--e-red-soft)' : 'var(--e-card)',
    clearFg: ctl.clearArmed ? 'var(--e-red-ink)' : 'var(--e-text-2)',
    onClearHistory: () => ctl.clearAllHistory(),
  };
}

export function studioPower(ctl: StudioController) {
  const cfg = ctl.cfg;
  const chat = cfg.mode === 'chat';
  const out = chat ? null : ctl.output;
  const text = out ? out.text : '';
  const idle = !ctl.busy;

  // Versions -----------------------------------------------------------------------------------------------------
  const versionChips = ctl.versions.map((v, i) => {
    const on = i === ctl.vIndex && !ctl.busy;
    return { key: i, label: 'v' + (i + 1), title: v.label || 'Answer', on, bg: on ? 'var(--e-text)' : 'var(--e-chip)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', onClick: () => ctl.showVersion(i) };
  });

  // Stats --------------------------------------------------------------------------------------------------------
  const st = text && idle ? textStats(text) : null;
  const statsLine = st ? [wordCount(st.words), `${st.minutes} min read`, isFinite(st.ease) ? `${st.band} · ease ${st.ease}` : ''].filter(Boolean).join(' · ') : '';

  // Variants (What's on Your Mind → Three versions) ----------------------------------------------------------------
  const parts = out && out.action === 'variants' && idle ? splitVersions(text) : [];
  const variantCards = parts.map((p, i) => ({
    key: i,
    title: p.title,
    text: p.text,
    words: wordCount(textStats(p.text).words),
    onUse: () => ctl.adopt(p.text, `Picked ${p.title}`),
    onCopy: async () => ctl.flash((await copyText(p.text)) ? `${p.title} copied.` : 'The clipboard is blocked here.'),
  }));

  // Code result (CodeWhisper) --------------------------------------------------------------------------------------
  const code = cfg.codeResult && text ? extractCode(text) : null;
  const source = ctl.input.trim() ? { text: ctl.input, name: 'Your code' } : ctl.proj.files[0] ? { text: ctl.proj.files[0].text, name: ctl.proj.files[0].path } : null;
  const comparable = !!code && !!source && !!out && ['improve', 'complete', 'translate'].includes(out.action);

  // Templates ----------------------------------------------------------------------------------------------------
  const templates = cfg.templates || [];
  const tpl = templates.find((t) => t.id === ctl.tplId) || null;
  const groups = [...new Set(templates.map((t) => t.group))];

  // Doc health ---------------------------------------------------------------------------------------------------
  const h = health(ctl);
  const gaps = h ? h.files.filter((f) => f.pct < 100) : [];

  // Suite --------------------------------------------------------------------------------------------------------
  const s = ctl.suite;
  const cur = s.current;
  const showSuite = s.docs.length > 0 && (s.running || (!!out && out.action === 'suite'));

  return {
    // Layout
    isSplit: cfg.layout === 'split',
    workCols: cfg.layout === 'split' ? 'repeat(auto-fit,minmax(min(100%,480px),1fr))' : 'minmax(0,1fr)',

    // Versions + refine
    versionChips,
    hasVersions: versionChips.length > 1,
    versionTitle: out && out.label ? out.label : '',
    refineChips: (cfg.refine || []).map((r) => ({ key: r.id, label: r.label, onClick: () => ctl.refine(r.ask, r.label) })),
    canRefine: !!out && idle && !!text.trim() && !showSuite && (cfg.refine || []).length > 0,
    askText: ctl.ask,
    onAskInput: (e: any) => { ctl.ask = e.target.value; ctl.changedNow(); },
    onAskKey: (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (ctl.ask.trim()) ctl.refine(ctl.ask, 'Your change'); }
    },
    onAskSend: () => { if (ctl.ask.trim()) ctl.refine(ctl.ask, 'Your change'); },
    askDisabled: !ctl.ask.trim(),

    // Stats
    statsLine,
    hasStats: !!statsLine && !showSuite,

    // Open in
    openInItems: openInMenu(async (id) => ctl.flash(await openIn(id, ctl.currentText()))),
    hasOpenIn: !!cfg.openIn && !!text.trim() && idle,
    toast: ctl.toast,
    hasToast: !!ctl.toast,

    // Variants
    variantCards,
    showVariants: variantCards.length > 1,
    variantsNote: variantCards.length > 1 ? versionsNote(text) : '',
    hasVariantsNote: variantCards.length > 1 && !!versionsNote(text),

    // Code
    hasCode: !!code && idle,
    codeLang: code ? (code.lang || 'code') : '',
    codeLines: code ? code.code.split('\n').length + ' lines' : '',
    onCopyCode: async () => { if (code) ctl.flash((await copyText(code.code)) ? 'Code copied.' : 'The clipboard is blocked here.'); },
    onDownloadCode: () => { if (code) downloadText(`codewhisper.${({ typescript: 'ts', javascript: 'js', python: 'py', go: 'go', rust: 'rs', java: 'java', kotlin: 'kt', swift: 'swift', csharp: 'cs', tsx: 'tsx', jsx: 'jsx' } as Record<string, string>)[code.lang] || 'txt'}`, code.code); },
    canCompare: comparable && idle,
    onCompare: () => { if (code && source && out) toCompare(source.text, code.code, source.name, `${(cfg.actions.find((a) => a.id === out.action) || { label: 'Result' }).label} (CodeWhisper)`); },

    // Templates
    hasTemplates: templates.length > 0,
    tplOpen: ctl.tplOpen,
    onTplToggle: () => ctl.toggleTemplates(),
    tplGroups: groups.map((g) => ({
      key: g,
      label: g,
      items: templates.filter((t) => t.group === g).map((t) => {
        const on = t.id === ctl.tplId;
        return { key: t.id, label: t.label, bg: on ? 'var(--e-blue-soft)' : 'transparent', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text)', onClick: () => ctl.pickTemplate(t.id) };
      }),
    })),
    tplHasSel: !!tpl,
    tplLabel: tpl ? tpl.label : '',
    tplFields: tpl
      ? placeholdersOf(tpl.text).map((name) => ({ key: name, name, value: ctl.tplValues[name] || '', onInput: (e: any) => { ctl.tplValues = { ...ctl.tplValues, [name]: e.target.value }; ctl.changedNow(); } }))
      : [],
    tplPreview: tpl ? fillPlaceholders(tpl.text, ctl.tplValues) : '',
    onTplApply: () => ctl.applyTemplate(),

    // Voice
    hasVoice: !!ctl.voice && ctl.voice.supported,
    voiceOn: !!ctl.voice && ctl.voice.listening,
    voiceLabel: ctl.voice && ctl.voice.listening ? 'Listening… tap to stop' : 'Dictate',
    voiceBg: ctl.voice && ctl.voice.listening ? 'var(--e-red)' : 'var(--e-card)',
    voiceFg: ctl.voice && ctl.voice.listening ? '#fff' : 'var(--e-text-2)',
    voiceInterim: ctl.voice ? ctl.voice.interim : '',
    hasVoiceInterim: !!ctl.voice && !!ctl.voice.interim,
    voiceError: ctl.voice ? ctl.voice.error : '',
    hasVoiceError: !!ctl.voice && !!ctl.voice.error,
    onVoice: () => ctl.toggleVoice(),

    // Doc health
    hasHealth: !!h,
    healthScore: h ? (h.total ? h.score + '%' : '—') : '',
    healthVerdict: h ? (!h.total ? 'No public symbols found in these files' : h.score >= h.target ? 'Above the 80% bar' : `${h.total - h.documented} public symbols without a doc comment`) : '',
    healthCount: h ? `${h.documented} of ${h.total} documented · ${h.files.length} files` : '',
    healthColor: h ? scoreColor(h.score, h.target) : 'var(--e-text-3)',
    healthBar: h ? h.score + '%' : '0%',
    healthTarget: h ? h.target + '%' : '80%',
    healthScope: h ? h.scope : '',
    healthFiles: (h ? h.files : []).slice(0, 8).map((f) => ({
      key: f.path,
      path: f.path,
      pct: f.pct + '%',
      count: `${f.documented}/${f.total}`,
      bar: Math.max(3, f.pct) + '%',
      color: scoreColor(f.pct, h ? h.target : 80),
      missing: missingOf(f, 4).join(', ') || 'All documented',
    })),
    healthDocs: (h ? h.docs : []).map((d) => ({ key: d.id, label: d.label, title: d.present ? d.path : 'Not found', bg: d.present ? 'var(--e-green-soft, rgba(16,185,129,.12))' : 'var(--e-chip)', fg: d.present ? 'var(--e-green-ink, #047857)' : 'var(--e-text-3)', mark: d.present ? '✓' : '–' })),
    hasGaps: gaps.length > 0 && idle,
    gapsLabel: `Document the ${Math.min(gaps.length, 6)} weakest file${Math.min(gaps.length, 6) > 1 ? 's' : ''}`,
    onDocGaps: () => {
      const worst = gaps.slice(0, 6);
      if (!worst.length) return;
      ctl.proj.selected = new Set(worst.map((f) => f.path));
      ctl.setOpt('doc', 'comments');
      ctl.input = 'Add doc comments for the undocumented public symbols listed below. Keep every line of code unchanged.\n' + worst.map((f) => `- ${f.path}: ${missingOf(f, 10).join(', ')}`).join('\n');
      ctl.run('generate');
    },

    // Suite
    showSuite,
    suiteRunning: s.running,
    suiteDocs: s.docs.map((d, i) => {
      const on = !!cur && cur.id === d.id;
      const stt = STATUS[d.status] || STATUS.queued;
      return { key: d.id, n: String(i + 1).padStart(2, '0'), label: d.label, status: stt.label, dot: stt.dot, on, bg: on ? 'var(--e-card)' : 'transparent', shadow: on ? 'var(--shadow-card)' : 'none', fg: d.status === 'queued' ? 'var(--e-text-3)' : 'var(--e-text)', onClick: () => s.select(d.id) };
    }),
    suiteProgress: `${s.done} of ${s.docs.length} documents`,
    suiteBar: s.docs.length ? Math.round((s.done / s.docs.length) * 100) + '%' : '0%',
    suiteCurLabel: cur ? cur.label : '',
    suiteCurText: cur ? cur.text : '',
    suiteCurEmpty: !!cur && !cur.text && (cur.status === 'stopped' || (cur.status === 'failed' && !cur.error)),
    suiteCurWaiting: !!cur && cur.status === 'queued',
    suiteCurStarting: !!cur && cur.status === 'writing' && !cur.text,
    suiteCurError: cur && cur.error ? cur.error : '',
    hasSuiteCurError: !!cur && !!cur.error,
    suiteCurWriting: !!cur && cur.status === 'writing',
    onSuiteZip: () => s.downloadZip(cfg.id),
    onSuiteCopy: async () => { if (cur) ctl.flash((await copyText(cur.text)) ? `${cur.label} copied.` : 'The clipboard is blocked here.'); },
    onSuiteDownload: () => { if (cur && cur.text) downloadText(`${cur.id}-${new Date().toISOString().slice(0, 10)}.md`, `# ${cur.label}\n\n${cur.text}`, 'text/markdown'); },
    suiteCanExport: s.done > 0 && !s.running,

    // Input: size line, long-input warning, paste and drop
    ...inputValues(ctl),

    // What was sent, retry, screen-reader status
    hasSent: !!ctl.lastSent && !chat,
    showSent: ctl.showSent && !!ctl.lastSent && !chat,
    sentLabel: ctl.showSent ? 'Hide what was sent' : 'What was sent',
    onToggleSent: () => { ctl.showSent = !ctl.showSent; ctl.changedNow(); },
    sentText: ctl.lastSent ? `SYSTEM\n${ctl.lastSent.system}\n\nUSER\n${ctl.lastSent.prompt}`.slice(0, 40_000) : '',
    canRetry: !!ctl.lastAction && !!ctl.error && !ctl.busy,
    onRetry: () => ctl.retry(),
    liveMsg: ctl.liveMsg,

    // Recent: search, action tag, delete one, clear all (overrides the plain list from controller.view())
    ...historyValues(ctl),
  };
}
