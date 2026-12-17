/**
 * extras/studio/extra.ts
 *
 * Round 16c additions around the Studio answer, kept apart from power.ts so neither file grows past ~500 lines.
 * studioExtra(ctl) returns template values that extend, and in a few places override, studioPower(ctl); the page
 * spreads it last. What it adds:
 *   guard      "Send anyway" banner when the input holds a secret (the check itself runs in controller.run)
 *   open in    a second click is needed when the answer contains a secret or personal data
 *   redact     replaces emails and phone numbers in the answer, as a new version
 *   refine     chip labels and asks with {opt:<id>} and {ease} filled in; chips hidden by `hideWhen`
 *   asks       the last five change requests as suggestion chips
 *   compare    the previous version, or your notes, against the answer in File Compare
 *   stats      passive voice and filler words; X and LinkedIn character counts for social posts
 *   hand-offs  email client, GitHub issue, Amplify (AI prompts), Experts Chat
 *   code       language label, licence note, selection focus, before / after metrics, download toast
 *   recent     pins, day labels, this week's numbers
 *   share      a link that carries the answer (#share=…), restored by restoreShared() on load
 *   tips       the hint of each selected option under the composer (audience tips and others)
 * Per-tool lists (pins, recent change requests) live in localStorage under opendevv.extras.<tool>.pins / .asks.
 */
import { ago, copyText, downloadText, openTool } from '../state';
import { HANDOFF } from '../workspace/registry';
import { textStats, extractCode, proseOf } from './text';
import { openIn, openInMenu } from './openIn';
import { RIBBON_FOR } from './ribbon';
import { toCompare, health } from './power';
import { htmlDocument } from './mdhtml';
import { codeMetrics, describeFindings, detectLanguage, fromBase64Url, issueUrl, licenceNote, mailtoUrl, redactPersonal, scanText, styleNotes, toBase64Url } from './guard';
import type { StudioController } from './controller';

/** Where Experts Chat picks up a question handed over by another tool ({ text, at }). */
export const EXPERTS_PREFILL_KEY = 'opendevv.experts.prefill';

interface ExtraState {
  pins: string[];
  asks: string[];
  /** The second click must confirm the same answer and the same destination. */
  openArmed?: { id: string; text: string };
  issueRepo: string;
}

const STATE = new WeakMap<StudioController, ExtraState>();
const readList = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  } catch {
    /* storage full or blocked: the value lasts for this visit */
  }
};

function stateOf(ctl: StudioController): ExtraState {
  let s = STATE.get(ctl);
  if (!s) {
    let repo = '';
    try { repo = localStorage.getItem('opendevv.extras.issueRepo') || ''; } catch { /* storage blocked */ }
    s = { pins: readList(`opendevv.extras.${ctl.featureId}.pins`), asks: readList(`opendevv.extras.${ctl.featureId}.asks`), issueRepo: repo };
    STATE.set(ctl, s);
  }
  return s;
}

function togglePin(ctl: StudioController, id: string) {
  const s = stateOf(ctl);
  s.pins = s.pins.includes(id) ? s.pins.filter((x) => x !== id) : [id, ...s.pins].slice(0, 30);
  write(`opendevv.extras.${ctl.featureId}.pins`, s.pins);
  ctl.changedNow();
}

function rememberAsk(ctl: StudioController, ask: string) {
  const s = stateOf(ctl);
  s.asks = [ask, ...s.asks.filter((x) => x !== ask)].slice(0, 5);
  write(`opendevv.extras.${ctl.featureId}.asks`, s.asks);
}

/** Switches to another Extras tool (see openTool in state.ts). */
const goTool = (id: string) => openTool(id);

/** "Today", "Yesterday" or "Mon, Dec 7". */
function dayOf(t: number): string {
  const d = new Date(t);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Opens an answer carried by a share link (#share=<base64url JSON { t: tool, o: text }>). Returns true when it did. */
export function restoreShared(ctl: StudioController): boolean {
  const m = /^#share=([A-Za-z0-9_-]+)$/.exec(location.hash || '');
  if (!m) return false;
  try {
    const d = JSON.parse(fromBase64Url(m[1]));
    if (!d || d.t !== ctl.featureId || typeof d.o !== 'string' || !d.o.trim()) return false;
    const o = { text: d.o.slice(0, 20_000), model: '', ms: 0, cost: null, action: ctl.cfg.actions[0].id, at: Date.now(), label: 'Shared link', input: '' };
    ctl.output = o;
    ctl.versions = [o];
    ctl.vIndex = 0;
    ctl.flash('Opened a shared answer. It lives only in the link; nothing was uploaded.');
    return true;
  } catch {
    return false;
  }
}

/** Opens the answer as a printable page in a new tab; its own script opens the print dialog (Save as PDF). */
function printHtml(ctl: StudioController, title: string, md: string) {
  if (!md) return;
  const url = URL.createObjectURL(new Blob([htmlDocument(title, md, true)], { type: 'text/html' }));
  const w = window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  ctl.flash(w ? 'Opened a printable page; choose Save as PDF in the print dialog.' : 'Pop-up blocked. Allow pop-ups for this page, or use Download HTML.');
}

/** A shields-style "docs | 72%" badge (green from 80%, amber from 40%, red below). */
function badgeSvg(pct: number): string {
  const color = pct >= 80 ? '#16A34A' : pct >= 40 ? '#D97706' : '#DC2626';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="104" height="20" role="img" aria-label="docs: ${pct}%"><title>docs: ${pct}%</title><rect rx="3" width="104" height="20" fill="#555"/><rect rx="3" x="48" width="56" height="20" fill="${color}"/><rect x="48" width="4" height="20" fill="${color}"/><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="24" y="14">docs</text><text x="76" y="14">${pct}%</text></g></svg>`;
}

const EXT: Record<string, string> = { typescript: 'ts', ts: 'ts', javascript: 'js', js: 'js', python: 'py', py: 'py', go: 'go', rust: 'rs', rs: 'rs', java: 'java', kotlin: 'kt', swift: 'swift', csharp: 'cs', cs: 'cs', tsx: 'tsx', jsx: 'jsx', ruby: 'rb', rb: 'rb', php: 'php', c: 'c', cpp: 'cpp', 'c++': 'cpp', dart: 'dart', scala: 'scala', elixir: 'ex', sql: 'sql', bash: 'sh', sh: 'sh', yaml: 'yml', json: 'json' };

export function studioExtra(ctl: StudioController) {
  const cfg = ctl.cfg;
  const s = stateOf(ctl);
  const chat = cfg.mode === 'chat';
  const out = chat ? null : ctl.output;
  const text = out ? out.text : '';
  const idle = !ctl.busy;
  const showSuite = ctl.suite.docs.length > 0 && (ctl.suite.running || (!!out && out.action === 'suite'));
  const st = text && idle ? textStats(text) : null;
  const day = new Date().toISOString().slice(0, 10);
  const cur = ctl.suite.current;
  const h = health(ctl);
  const readme = cfg.id === 'docforge' && ctl.opts.doc === 'readme' && ctl.proj.project ? ctl.proj.project.files.find((f) => /(^|\/)readme\.md$/i.test(f.path)) : undefined;

  // Refine chips: {opt:<id>} becomes the chosen option's label, {ease} the current reading ease ------------------------
  const optLabel = (k: string) => {
    const o = cfg.options.find((x) => x.id === k);
    const c = o && o.choices.find((x) => x.id === ctl.opts[k]);
    return c ? c.label : String(ctl.opts[k] || '');
  };
  const fill = (t: string) => t.replace(/\{opt:(\w+)\}/g, (_m, k: string) => optLabel(k)).replace(/\{ease\}/g, () => (st && isFinite(st.ease) ? String(st.ease) : 'unknown'));
  const sendAsk = () => {
    const a = ctl.ask.trim();
    if (!a) return;
    rememberAsk(ctl, a);
    ctl.refine(a, 'Your change');
  };

  // Stats: words, reading time, ease, then passive voice, filler words and social limits -------------------------------
  const notes = text && idle ? styleNotes(text) : null;
  const stats = st ? [`${st.words.toLocaleString('en-US')} words`, `${st.minutes} min read`, isFinite(st.ease) ? `${st.band} · ease ${st.ease}` : ''] : [];
  if (notes && notes.passive) stats.push(`${notes.passive} passive`);
  if (notes && notes.fillers) stats.push(`${notes.fillers} filler word${notes.fillers > 1 ? 's' : ''} (${notes.fillerWords.slice(0, 3).join(', ')})`);
  const fmt = cfg.id === 'mind' ? ctl.opts.format : '';
  const hasIssue = fmt === 'spec' && !!text.trim() && idle;
  if (fmt === 'post' && text && idle && out && out.action !== 'variants') {
    // Count the post itself, not the "What I changed" notes that follow it.
    const n = proseOf(text.split(/\n\s*(?:#{1,6}\s*|\*\*)What I changed/i)[0]).length;
    stats.push(`X ${n.toLocaleString('en-US')}/280${n > 280 ? ' (too long)' : ''}`, `LinkedIn ${n.toLocaleString('en-US')}/3,000${n > 3000 ? ' (too long)' : ''}`);
  }

  // Versions and notes compared in File Compare -----------------------------------------------------------------------
  const vs = ctl.versions;
  const vi = ctl.vIndex;
  const other = vi > 0 ? vi - 1 : vs.length > 1 ? 1 : -1;
  const [older, newer] = other < vi ? [other, vi] : [vi, other];
  const notesText = out ? (out.input || '').trim() || ctl.input.trim() : '';

  // Sensitive data in the answer ----------------------------------------------------------------------------------------
  const personal = text && idle ? scanText(text).filter((x) => x.kind === 'personal') : [];

  // Code tools (CodeWhisper) --------------------------------------------------------------------------------------------
  const lang = cfg.codeInput ? detectLanguage(ctl.input) : '';
  const lic = cfg.codeInput ? licenceNote(ctl.input) : '';
  const sel = cfg.codeInput && ctl.selection.end > ctl.selection.start ? ctl.input.slice(ctl.selection.start, ctl.selection.end) : '';
  const hasSel = !!sel.trim() && sel.trim() !== ctl.input.trim();
  const code = cfg.codeResult && text ? extractCode(text) : null;
  const src = ctl.input.trim() ? ctl.input : ctl.proj.files[0] ? ctl.proj.files[0].text : '';
  const rewrites = ['improve', 'complete', 'translate', 'refactor', 'optimise', 'convert', 'document', 'bugs'];
  const comparable = !!code && !!src && !!out && rewrites.includes(out.action);
  let metricsLine = '';
  if (comparable && code) {
    const a = codeMetrics(src);
    const b = codeMetrics(code.code);
    const dp = (n: number) => `${n} decision point${n === 1 ? '' : 's'}`;
    metricsLine = `Before ${a.lines} lines · ${dp(a.branches)} → after ${b.lines} lines · ${dp(b.branches)}`;
  }
  const t = ctl.input;
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  const baseStats = t ? `${t.length.toLocaleString('en-US')} characters · ${words.toLocaleString('en-US')} words · about ${Math.ceil(t.length / 4).toLocaleString('en-US')} tokens` : '';

  // Option tips: the hint of each selected option that is showing (audience tips on What's on Your Mind) ---------------
  const key = RIBBON_FOR[cfg.id] || (cfg.options[0] ? cfg.options[0].id : 'actions');
  const current = key === 'actions' ? ctl.action || cfg.actions[0].id : ctl.opts[key];
  const tips = cfg.options
    .filter((o) => o.id !== key && (!o.when || o.when.includes(current)))
    .map((o) => {
      const c = o.choices.find((x) => x.id === ctl.opts[o.id]);
      return c && c.hint ? { key: o.id, text: `${o.label} ${c.label}: ${c.hint}` } : null;
    })
    .filter((x): x is { key: string; text: string } => !!x);

  // Recent: pins first, then day groups; this week's numbers ------------------------------------------------------------
  const pinned = new Set(s.pins);
  const q = ctl.historyQuery.trim().toLowerCase();
  const tagOf = (action: string) => (action === 'suite' ? 'Suite' : (cfg.actions.find((a) => a.id === action) || { label: '' }).label);
  const listed = ctl.history
    .map((h) => ({ h, tag: cfg.actions.length > 1 || h.data.action === 'suite' ? tagOf(h.data.action) : '' }))
    .filter(({ h, tag }) => !q || `${h.title} ${tag}`.toLowerCase().includes(q));
  const ordered = [...listed.filter((r) => pinned.has(r.h.id)), ...listed.filter((r) => !pinned.has(r.h.id))].slice(0, 16);
  let prevGroup = '';
  const weekAgo = Date.now() - 7 * 86_400_000;
  const thisWeek = ctl.history.filter((h) => h.at >= weekAgo);
  const weekWords = thisWeek.slice(0, 30).reduce((n, h) => n + textStats(String(h.data.output || '')).words, 0);

  return {
    // Guard: secrets in the input wait for "Send anyway"
    hasGuard: !!ctl.guard,
    guardMsg: ctl.guard ? ctl.guard.msg : '',
    onGuardSend: () => { const g = ctl.guard; if (g) { ctl.guard = null; ctl.run(g.action, true); } },
    onGuardDismiss: () => { ctl.guard = null; ctl.changedNow(); },

    // Refine (overrides power.ts)
    refineChips: (cfg.refine || [])
      .filter((r) => !r.hideWhen || !Object.entries(r.hideWhen).some(([k, v]) => ctl.opts[k] === v))
      // "Translate to …" appears once the language option differs from the one the answer was written in.
      .filter((r) => !r.onlyWhenChanged || (!!out && !!out.opts && out.opts[r.onlyWhenChanged] !== ctl.opts[r.onlyWhenChanged]))
      .map((r) => ({ key: r.id, label: fill(r.label), onClick: () => ctl.refine(fill(r.ask), fill(r.label)) })),
    onAskKey: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAsk(); } },
    onAskSend: () => sendAsk(),
    askSuggestions: s.asks.map((a, i) => ({ key: i, text: a.length > 60 ? a.slice(0, 57) + '…' : a, title: a, onClick: () => { ctl.ask = a; ctl.changedNow(); } })),
    hasAskSuggestions: !ctl.ask.trim() && s.asks.length > 0,

    // Stats (overrides power.ts)
    statsLine: stats.filter(Boolean).join(' · '),
    hasStats: stats.length > 0 && !showSuite,

    // Compare
    canCompareVersions: !!out && idle && vs.length > 1 && other >= 0 && !showSuite,
    compareVersionsLabel: other >= 0 ? `Compare v${older + 1} with v${newer + 1}` : '',
    onCompareVersions: () => { if (vs[older] && vs[newer]) toCompare(vs[older].text, vs[newer].text, `v${older + 1} · ${vs[older].label || 'Answer'}`, `v${newer + 1} · ${vs[newer].label || 'Answer'}`); },
    canCompareNotes: cfg.id === 'mind' && !!out && idle && !!notesText && !!text.trim(),
    onCompareNotes: () => toCompare(notesText, text, 'Your notes', 'Your message'),

    // Open in with the sensitive-data check (overrides power.ts)
    openInItems: openInMenu(async (id, name) => {
      const text = ctl.currentText();
      const found = scanText(text);
      if (found.length && (s.openArmed?.id !== id || s.openArmed.text !== text)) {
        const pending = { id, text };
        s.openArmed = pending;
        ctl.flash(`This answer contains ${describeFindings(found)}. Click ${name} again to open it anyway.`);
        setTimeout(() => { if (s.openArmed === pending) s.openArmed = undefined; }, 8000);
        return;
      }
      s.openArmed = undefined;
      ctl.flash(await openIn(id, text));
    }),
    hasRedact: personal.length > 0 && !!out && !showSuite,
    redactLabel: `Redact ${describeFindings(personal).replace(/ \([^)]*\)/g, '')}`,
    onRedact: () => { const r = redactPersonal(text); if (r.count) ctl.adopt(r.text, `Redacted ${r.count}`); },

    // Hand-offs (What's on Your Mind)
    hasMail: fmt === 'email' && !!text.trim() && idle,
    onMail: () => { const a = document.createElement('a'); a.href = mailtoUrl(text); a.click(); ctl.flash('Opening your email app with the subject and body filled in.'); },
    hasIssue,
    issueRepo: s.issueRepo,
    onIssueRepo: (e: any) => { s.issueRepo = String(e.target.value || ''); write('opendevv.extras.issueRepo', s.issueRepo); ctl.changedNow(); },
    issueDisabled: !hasIssue || !issueUrl(s.issueRepo, text),
    onIssue: () => { const u = issueUrl(s.issueRepo, text); if (!u) return; const w = window.open(u, '_blank', 'noopener'); ctl.flash(w ? 'Opened a new GitHub issue with the spec filled in. Review it and submit.' : 'Pop-up blocked. Allow pop-ups for this page and try again.'); },
    hasPromptHandoff: fmt === 'prompt' && !!text.trim() && idle,
    onToAmplify: () => { write(HANDOFF.workflow, { name: "What's on Your Mind", instructions: text, files: [], decorators: [], format: '', at: Date.now() }); goTool('amplify'); },
    onToExperts: () => { write(EXPERTS_PREFILL_KEY, { text, at: Date.now() }); goTool('experts'); },

    // Share
    canShare: !!out && idle && !!text.trim() && !showSuite,
    onShare: async () => {
      if (text.length > 6000) return ctl.flash('This answer is too long for a link (over 6,000 characters). Download it instead.');
      const u = new URL(location.href);
      u.searchParams.delete('embed');
      u.hash = 'share=' + toBase64Url(JSON.stringify({ t: cfg.id, o: text }));
      ctl.flash((await copyText(u.toString())) ? 'Link copied. The answer travels inside the link; nothing is uploaded.' : 'The clipboard is blocked here.');
    },

    // Code tools (CodeWhisper)
    inputStats: lang && baseStats ? `Looks like ${lang} · ${baseStats}` : baseStats,
    hasLicence: !!lic,
    licenceText: lic ? `This code carries ${lic}. Check that the licence allows sharing changes before you publish them.` : '',
    hasSelection: hasSel,
    selectionText: hasSel ? `Selection: ${sel.split('\n').length} line${sel.split('\n').length > 1 ? 's' : ''}. The answer will focus on it; the rest of the code is context.` : '',
    onInputSelect: (e: any) => {
      const a = e && e.target ? e.target.selectionStart || 0 : 0;
      const b = e && e.target ? e.target.selectionEnd || 0 : 0;
      if (a === ctl.selection.start && b === ctl.selection.end) return;
      ctl.selection = { start: a, end: b };
      ctl.changedNow();
    },
    canCompare: comparable && idle,
    hasMetrics: !!metricsLine && idle,
    metricsLine,
    onDownloadCode: () => {
      if (!code) return;
      const name = `codewhisper.${EXT[code.lang] || 'txt'}`;
      downloadText(name, code.code);
      ctl.flash(`Downloaded ${name}.`);
    },

    // Option tips
    optionTips: tips,
    hasOptionTips: tips.length > 0,

    // Recent (overrides power.ts)
    history: ordered.map(({ h, tag }) => {
      const isPin = pinned.has(h.id);
      const group = isPin ? 'Pinned' : dayOf(h.at);
      const show = group !== prevGroup;
      prevGroup = group;
      return {
        key: h.id, title: h.title, when: ago(h.at), tag, hasTag: !!tag, day: group, hasDay: show,
        pinned: isPin, pinTitle: isPin ? 'Unpin' : 'Pin to the top',
        pinFill: isPin ? 'currentColor' : 'none', pinFg: isPin ? 'var(--e-amber)' : 'var(--e-text-4)',
        onPin: (e: any) => { if (e && e.stopPropagation) e.stopPropagation(); togglePin(ctl, h.id); },
        onClick: () => ctl.restore(h.id),
        onDelete: (e: any) => { if (e && e.stopPropagation) e.stopPropagation(); ctl.deleteHistory(h.id); },
      };
    }),
    historyEmpty: !!q && ordered.length === 0,
    weekLine: thisWeek.length ? `This week: ${thisWeek.length} run${thisWeek.length > 1 ? 's' : ''} · ${weekWords.toLocaleString('en-US')} words written` : '',
    hasWeek: thisWeek.length > 0,

    // HTML and print (answer, and the document open in the suite reader)
    onDownloadHtml: () => { if (!text) return; downloadText(`${cfg.id}-${day}.html`, htmlDocument(cfg.outputTitle, text), 'text/html'); ctl.flash('Downloaded the answer as an HTML page.'); },
    onPrint: () => printHtml(ctl, cfg.outputTitle, text),
    onSuiteHtml: () => { if (cur && cur.text) { downloadText(`${cur.id}-${day}.html`, htmlDocument(cur.label, cur.text), 'text/html'); ctl.flash(`Downloaded ${cur.label} as an HTML page.`); } },
    onSuitePrint: () => { if (cur) printHtml(ctl, cur.label, cur.text); },
    // Write one suite document again (a failed, stopped or weak one); the rest stay as they are.
    canSuiteRerun: !!cfg.suite && !!cur && !ctl.suite.running && !ctl.busy && ['done', 'failed', 'stopped'].includes(cur.status),
    suiteRerunLabel: cur && cur.status !== 'done' ? 'Write it now' : 'Write again',
    onSuiteRerun: async () => {
      if (!cfg.suite || !cur || ctl.busy) return;
      ctl.busy = true;
      ctl.changedNow();
      try {
        await ctl.suite.rerun(cur.id, cfg, (out && out.input) || ctl.input.trim(), ctl.proj.files.map((f) => ({ path: f.path, text: f.text })), ctl.opts, cfg.suite.option);
        if (ctl.output) {
          const next = { ...ctl.output, text: ctl.suite.combined() };
          if (ctl.versions[ctl.vIndex] === ctl.output) ctl.versions = ctl.versions.map((v, i) => (i === ctl.vIndex ? next : v));
          ctl.output = next;
        }
      } finally {
        ctl.busy = false;
        ctl.changedNow();
      }
    },

    // DocForge: compare a generated README with the project's own; health badge; longer file lists
    canCompareReadme: !!readme && !!text.trim() && idle && !showSuite,
    onCompareReadme: () => { if (readme) toCompare(readme.text, text, readme.path, 'Generated README'); },
    hasHealthBadge: !!h && h.total > 0,
    onHealthBadge: () => { if (h) { downloadText('doc-health.svg', badgeSvg(h.score), 'image/svg+xml'); ctl.flash(`Downloaded doc-health.svg (${h.score}%).`); } },
    hasHealthMore: !!h && h.files.length > 8,
    healthMore: h && h.files.length > 8 ? `and ${h.files.length - 8} more files` : '',
  };
}
