/**
 * extras/review/view.ts
 *
 * reviewView(): ReviewController → flat values for ExtrasReview.dc.html (CodeHawk AI). TestPilot AI has its own page
 * and engine (src/extras/testpilot).
 */
import { connectionLabel, enableTestMode } from '../ai';
import { familyOf, highlight, tokenColor } from '../syntax';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import type { Severity } from './diff';
import type { ReviewController, Source, Tab, Touch } from './controller';

const SEV: Record<Severity, { fg: string; bg: string; label: string }> = {
  critical: { fg: '#B42318', bg: '#FEE4E2', label: 'Critical' },
  major: { fg: 'var(--e-red-ink)', bg: 'var(--e-red-soft)', label: 'Major' },
  minor: { fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)', label: 'Minor' },
  nit: { fg: 'var(--e-text-3)', bg: 'var(--e-chip)', label: 'Nit' },
};
const pill = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const SOURCES: { id: Source; label: string }[] = [{ id: 'pr', label: 'GitHub PR' }, { id: 'diff', label: 'Paste a diff' }, { id: 'files', label: 'Project files' }, { id: 'sample', label: 'Sample PR' }];
const TOUCHES: { id: Touch; label: string }[] = [{ id: 'tests', label: 'Unit tests' }, { id: 'docstrings', label: 'Docstrings' }, { id: 'description', label: 'PR description' }];
export const FRAMEWORKS = ['Vitest', 'Jest', 'Playwright', 'pytest', 'JUnit 5', 'Go testing', 'xUnit', 'RSpec'];

const TAGC: Record<string, [string, string]> = { EXTRACTED: ['var(--e-green-soft)', 'var(--e-green-ink)'], INFERRED: ['var(--e-blue-soft)', 'var(--e-blue-ink)'], AMBIGUOUS: ['#FEF3C7', '#92400E'] };

/** Template values for the OpenDevv-Graph card (merge confidence, reach beyond the diff, tests, docs, not checked). */
function graphCard(c: ReviewController) {
  const g = c.graph;
  const conf = c.confidence();
  const ok = !!(g && g.ok);
  const d1 = ok ? g!.beyond.filter((b) => b.depth === 1) : [];
  return {
    graphShow: c.files.length > 0,
    graphBusy: c.graphBusy,
    graphOk: ok && !c.graphBusy,
    graphErr: !!(g && !g.ok && g.error) && !c.graphBusy,
    graphError: g && !g.ok ? g.error : '',
    graphScore: String(conf.score),
    graphDots: [1, 2, 3, 4, 5].map((i) => ({ key: 'd' + i, bg: i <= conf.score ? (conf.score >= 4 ? 'var(--e-green)' : conf.score === 3 ? 'var(--e-amber)' : '#EF4444') : 'var(--e-line)' })),
    graphVerdict: conf.score >= 4 ? 'Safe to merge after review' : conf.score === 3 ? 'Merge with care' : 'Fix before merging',
    graphReasons: conf.reasons.map((r, i) => ({ key: 'r' + i, text: r })),
    graphStats: ok ? `${g!.repo} · ${g!.stats} · ${g!.ms} ms` : '',
    graphNums: ok
      ? [
          { key: 'c', label: 'Changed symbols', value: String(g!.changed.length) },
          { key: 'b', label: 'Reached outside the diff', value: String(d1.length) },
          { key: 't', label: 'Tests that reach it', value: String(g!.tests.length) },
          { key: 's', label: 'Docs to update', value: String(g!.stale.length) },
        ]
      : [],
    graphBeyond: d1.slice(0, 6).map((b, i) => ({ key: b.id + i, name: b.name, at: b.at, via: `uses ${b.via}`, tag: b.tag.toLowerCase(), tagBg: TAGC[b.tag]?.[0] || 'var(--e-chip)', tagFg: TAGC[b.tag]?.[1] || 'var(--e-text-2)' })),
    graphHasBeyond: d1.length > 0,
    graphCross: ok ? g!.crossRepo.length > 0 : false,
    graphCrossText: ok && g!.crossRepo.length ? `${g!.crossRepo.length} files in other repositories import changed exports (${[...new Set(g!.crossRepo.map((x) => x.repo))].join(', ')}).` : '',
    graphNotChecked: ok ? g!.notChecked.map((t, i) => ({ key: 'n' + i, text: t })) : [],
    gateOn: c.gate,
    gateLabel: c.gate ? 'Gate: the GitHub check fails under 3/5' : 'Advisory: the GitHub check never blocks',
    onGate: () => {
      c.gate = !c.gate;
      localStorage.setItem('opendevv.codehawk.gate', c.gate ? '1' : '0');
      c.changedNow();
    },
    onGraphRerun: () => void c.runGraph(),
  };
}

/** Copies text and says so on the button for two seconds. */
function copyNote(c: ReviewController, key: string, text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      (c as any).copied = key;
      c.changedNow();
      setTimeout(() => {
        if ((c as any).copied === key) ((c as any).copied = ''), c.changedNow();
      }, 2000);
    },
    () => {},
  );
}
/** Template values for the Hosted review panel. */
function hostedPanel(c: ReviewController) {
  const h = c.graph && c.graph.ok ? c.graph.hosted : undefined;
  const open = !!(c as any).hostedOpen;
  const copied = String((c as any).copied || '');
  const cmd = 'WEBHOOK_SECRET=change-me GITHUB_TOKEN=github_pat_… node tools/codehawk-server.mjs --port 8787';
  const fetchText = (p: string): Promise<string> => fetch(p).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
  const download = (p: string, name: string) => () => {
    void fetchText(p).then((t) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([t], { type: 'text/yaml' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };
  return {
    hostedOpen: open,
    onHosted: () => {
      (c as any).hostedOpen = !open;
      c.changedNow();
    },
    onHostedClose: () => {
      (c as any).hostedOpen = false;
      c.changedNow();
    },
    hostedHas: !!h,
    hostedNone: !h,
    hostedNoneText: c.graphBusy ? 'The graph review is running…' : c.files.length ? 'The graph review did not run for this change.' : 'Load a pull request, paste a diff or pick files to see what the hosted review would post.',
    // GitHub renders the hidden markers and <details>; the preview's Markdown renderer shows HTML as text, so translate
    hostedMd: h
      ? h.markdown
          .replace(/<!--[\s\S]*?-->\n?/g, '')
          .replace(/<details><summary>([\s\S]*?)<\/summary>/g, '**$1**')
          .replace(/<\/details>/g, '')
          .replace(/<sub>([\s\S]*?)<\/sub>/g, '_$1_')
      : '',
    hostedSummary: h ? h.summary : '',
    hostedStateLabel: h ? (h.state === 'failure' ? 'Status: failure (critical findings)' : 'Status: success') : '',
    hostedStateBg: h && h.state === 'failure' ? 'var(--e-red-soft, rgba(220,38,38,.12))' : 'var(--e-green-soft, rgba(22,163,74,.12))',
    hostedStateFg: h && h.state === 'failure' ? 'var(--e-red-ink)' : 'var(--e-green-ink, #15803d)',
    hostedCounts: h ? `${h.findings} finding${h.findings === 1 ? '' : 's'} · ${h.comments} line comment${h.comments === 1 ? '' : 's'}` : '',
    hostedCmd: cmd,
    onCopyHostedMd: () => h && copyNote(c, 'md', h.markdown),
    copyMdLabel: copied === 'md' ? 'Copied' : 'Copy Markdown',
    onCopyCmd: () => copyNote(c, 'cmd', cmd),
    copyCmdLabel: copied === 'cmd' ? 'Copied' : 'Copy',
    onCopyWorkflow: () => void fetchText('tools/github/opendevv-codehawk.yml').then((t) => copyNote(c, 'yml', t)),
    copyYmlLabel: copied === 'yml' ? 'Copied' : 'Copy workflow',
    onDownloadWorkflow: download('tools/github/opendevv-codehawk.yml', 'opendevv-codehawk.yml'),
    onDownloadPost: download('tools/github/opendevv-codehawk-post.yml', 'opendevv-codehawk-post.yml'),
  };
}

export function reviewView(c: ReviewController) {
  const conn = connectionLabel();
  const open = c.open();
  const count = (s: Severity) => open.filter((f) => f.severity === s).length;
  const pr = c.pr;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const shown = open.filter((f) => c.sevFilter === 'all' || f.severity === c.sevFilter);
  const card = (f: (typeof open)[number]) => ({
    key: f.id, sev: SEV[f.severity].label, sevFg: SEV[f.severity].fg, sevBg: SEV[f.severity].bg, cat: f.category, where: `${f.file}:${f.line}${f.endLine ? '–' + f.endLine : ''}`, title: f.title, body: f.body,
    source: f.source === 'local' ? 'instant check' : f.source === 'graph' ? 'OpenDevv-Graph' : 'AI', hasSuggestion: !!f.suggestion, suggestion: f.suggestion || '', lang: f.file,
    onGood: () => c.feedback(f, 'good'), onWrong: () => c.feedback(f, 'wrong'),
    goodBg: c.feedbackGiven[f.id] === 'good' ? 'var(--e-green-soft)' : 'transparent', goodFg: c.feedbackGiven[f.id] === 'good' ? 'var(--e-green-ink)' : 'var(--e-text-3)',
    onResolve: () => c.setState(f.id, 'resolved'), onDismiss: () => c.setState(f.id, 'dismissed'), onLearn: () => c.learn(f), onAsk: () => c.ask(`Explain this comment and show the exact fix.`, f),
    onCopySuggestion: () => c.copy(f.suggestion || '', 'Suggestion copied'), onCompareSuggestion: () => c.compareSuggestion(f), onJump: () => { c.openFile = f.file; c.tab = 'files'; c.changedNow(); },
  });
  const file = c.files.find((f) => f.path === c.openFile) || c.files[0];
  const rows: any[] = [];
  if (file) {
    for (const h of file.hunks) {
      rows.push({ key: 'h' + rows.length, isHunk: true, isLine: false, header: h.header });
      for (const l of h.lines) {
        const toks = highlight(l.text, file.path)[0] || [];
        rows.push({ key: 'l' + rows.length, isHunk: false, isLine: true, oldNo: l.oldNo ?? '', newNo: l.newNo ?? '', mark: l.kind === ' ' ? '' : l.kind === '+' ? '+' : '−', bg: l.kind === '+' ? 'var(--e-green-soft)' : l.kind === '-' ? 'var(--e-red-soft)' : 'transparent', pieces: toks.map((t, i) => ({ key: i, text: t.text, fg: tokenColor(t.kind, dark) || 'inherit' })) });
        if (l.newNo != null) for (const f of open.filter((x) => x.file === file.path && (x.endLine || x.line) === l.newNo)) rows.push({ key: 'c' + f.id, isHunk: false, isLine: false, isComment: true, c: card(f) });
      }
    }
  }
  return {
    title: 'CodeHawk AI',
    blurb: 'Pull-request reviews with inline comments, suggestions and pre-merge checks',
    robot: 'bot-reviewer',
    // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
    heroIcon: featureById('codehawk')?.icon || '',
    robotColor: objectColor('bot-reviewer'),
    connLabel: conn || 'No model connected', connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
    // Source pills sit on the blue band: light text when off, a white pill with deep-blue text when on.
    sources: SOURCES.map((s) => ({ key: s.id, label: s.label, bg: c.source === s.id ? '#FFFFFF' : 'transparent', fg: c.source === s.id ? '#0A2A9E' : 'rgba(255,255,255,.82)', onClick: () => { if (s.id === 'sample') c.loadSample(); else if (s.id === 'files') { if (!c.proj.project) c.proj.load('sample', true); c.useFiles(); } else if (s.id === 'pr') c.pickPr(); else { c.source = s.id; c.changedNow(); } } })),
    isPr: c.source === 'pr', isDiff: c.source === 'diff', isFilesSrc: c.source === 'files',
    prUrl: c.prUrl, onPrUrl: (e: { target: { value: string } }) => { c.prUrl = e.target.value; c.changedNow(); }, onPrKey: (e: KeyboardEvent) => { if (e.key === 'Enter') c.loadPrLink(); }, onLoadPr: () => c.loadPrLink(),
    diffText: c.diffText, onDiffText: (e: { target: { value: string } }) => { c.diffText = e.target.value; c.changedNow(); }, onUseDiff: () => c.useDiff(), picker: c.proj.view(),
    hasPr: !!pr, prTitle: pr ? pr.title : '', prLink: pr && pr.url ? pr.url : '', hasPrLink: !!(pr && pr.url),
    prMeta: pr ? [pr.ref.owner ? `${pr.ref.owner}/${pr.ref.repo}#${pr.ref.number}` : '', pr.author ? 'by ' + pr.author : '', pr.base ? `${pr.head} → ${pr.base}` : '', `${c.files.length} files`, `+${c.files.reduce((n, f) => n + f.add, 0)} −${c.files.reduce((n, f) => n + f.del, 0)}`].filter(Boolean).join(' · ') : 'Paste a pull request link above and press Load PR',
    sevCounts: (['critical', 'major', 'minor', 'nit'] as Severity[]).map((s) => ({ key: s, label: SEV[s].label, n: String(count(s)), on: c.sevFilter === s, bg: c.sevFilter === s ? '#FFFFFF' : 'rgba(255,255,255,.1)', fg: c.sevFilter === s ? '#0A2A9E' : '#FFFFFF', onClick: () => { c.sevFilter = c.sevFilter === s ? 'all' : s; c.tab = 'review'; c.changedNow(); } })),
    effort: c.out ? `${c.out.effort}/5` : '—', risk: c.out ? c.out.risk : '—', checksLabel: `${c.checks.filter((x) => x.status === 'pass').length}/${c.checks.length}`,
    tabs: (['review', 'files', 'tests', 'chat'] as Tab[]).map((t) => ({ key: t, label: t === 'review' ? `Review · ${open.length}` : t === 'files' ? `Files · ${c.files.length}` : t === 'tests' ? 'Tests & docs' : `Ask${c.chat.length ? ' · ' + c.chat.filter((m) => m.role === 'user').length : ''}`, ...pill(c.tab === t), onClick: () => { c.tab = t; c.changedNow(); } })),
    isReview: c.tab === 'review', isFiles: c.tab === 'files', isTests: c.tab === 'tests', isChat: c.tab === 'chat',
    busy: !!c.busy, idle: !c.busy, status: c.status, reviewing: c.busy === 'review',
    onReview: () => c.review(false), onStop: () => c.stop(),
    canIncremental: !!(pr && c.prLoaded && c.lastSha && c.lastSha !== pr.headSha), onIncremental: () => c.review(true),
    canPost: c.prLoaded && !!c.out, onPost: () => c.post(), posting: c.busy === 'post',
    watchLabel: c.watching ? 'Watching pushes' : 'Watch PR', watchBg: c.watching ? 'var(--e-green-soft)' : 'var(--e-card)', watchFg: c.watching ? 'var(--e-green-ink)' : 'var(--e-text-2)', onWatch: () => c.toggleWatch(), canWatch: c.prLoaded,
    onCopyMd: () => c.copy(c.markdown(), 'Review copied as Markdown'), onDownloadMd: () => c.download(),
    hasOut: !!c.out, summary: c.out ? c.out.summary : '', poem: c.out ? c.out.poem : '', hasPoem: !!(c.out && c.out.poem),
    walkthrough: c.out ? c.out.walkthrough.map((w, i) => ({ key: i, file: w.file, change: w.change, onClick: () => { c.openFile = w.file; c.tab = 'files'; c.changedNow(); } })) : [],
    hasSequence: !!(c.out && /^sequenceDiagram/.test(c.out.sequence)), sequence: c.out ? c.out.sequence : '',
    noReview: !c.out && !c.busy,
    instantNote: !c.files.length ? 'Load a pull request, paste a diff or pick files first.' : open.some((f) => f.source === 'local') ? 'Instant checks below ran locally.' : c.findings.some((f) => f.source === 'local') ? 'Instant checks ran locally.' : 'Instant checks found nothing.',
    checks: c.checks.map((x) => ({ key: x.id, label: x.label, detail: x.detail, icon: x.status === 'pass' ? '✓' : x.status === 'warn' ? '!' : '✕', fg: x.status === 'pass' ? 'var(--e-green-ink)' : x.status === 'warn' ? 'var(--e-amber-ink)' : 'var(--e-red-ink)', bg: x.status === 'pass' ? 'var(--e-green-soft)' : x.status === 'warn' ? 'var(--e-amber-soft)' : 'var(--e-red-soft)' })),
    hasChecks: c.checks.length > 0, comments: shown.map(card), hasComments: shown.length > 0, noComments: !shown.length && !!c.out,
    ...graphCard(c),
    filterLabel: c.sevFilter === 'all' ? 'All severities' : `Only ${SEV[c.sevFilter].label.toLowerCase()}`, onClearFilter: () => { c.sevFilter = 'all'; c.changedNow(); },
    fileList: c.files.map((f) => ({ key: f.path, path: f.path, status: f.status, add: '+' + f.add, del: '−' + f.del, n: String(open.filter((x) => x.file === f.path).length), hasN: open.some((x) => x.file === f.path), bg: file && f.path === file.path ? 'var(--e-blue-soft)' : 'transparent', onClick: () => { c.openFile = f.path; c.changedNow(); } })),
    diffRows: rows, fileName: file ? file.path : '', lang: file ? familyOf(file.path) : '',
    touches: TOUCHES.map((t) => ({ key: t.id, label: t.label, ...pill(c.touch === t.id), onClick: () => { c.touch = t.id; c.changedNow(); } })),
    frameworks: FRAMEWORKS.map((f) => ({ key: f })), framework: c.config.framework, onFramework: (e: { target: { value: string } }) => { c.config.framework = e.target.value; c.saveConfig(); },
    isTestsTouch: c.touch === 'tests', touchLabel: c.touch === 'tests' ? `Generate ${c.config.framework} tests` : c.touch === 'docstrings' ? 'Generate docstrings' : 'Write the PR description',
    onTouch: () => c.finishingTouch(), touchOut: c.touchOut, hasTouch: !!c.touchOut, touching: c.busy === 'touch',
    onCopyTouch: () => c.copy(c.touchOut, 'Copied'), onDownloadTouch: () => downloadTouch(c),
    chat: c.chat.map((m, i) => ({ key: i, isUser: m.role === 'user', isBot: m.role === 'assistant', text: m.text || '…', about: m.about || '', hasAbout: !!m.about })), hasChat: c.chat.length > 0,
    chatInput: c.chatInput, onChatInput: (e: { target: { value: string } }) => { c.chatInput = e.target.value; c.changedNow(); }, onChatKey: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); c.ask(); } }, onAskChat: () => c.ask(),
    chatStarters: ['What is the riskiest change here?', 'Which tests are missing?', 'Explain the change to a new teammate'].map((q, i) => ({ key: i, label: q, onClick: () => c.ask(q) })),
    configOpen: c.configOpen, onToggleConfig: () => { c.configOpen = !c.configOpen; c.changedNow(); },
    // Hosted review: the same graph review on every pull request without OpenDevv open (GitHub Action or webhook service)
    ...hostedPanel(c),
    profiles: (['chill', 'assertive'] as const).map((p) => ({ key: p, label: p === 'chill' ? 'Chill' : 'Assertive', ...pill(c.config.profile === p), onClick: () => { c.config.profile = p; c.saveConfig(); } })),
    paths: c.config.paths, onPaths: (e: { target: { value: string } }) => { c.config.paths = e.target.value; c.saveConfig(); },
    ignore: c.config.ignore, onIgnore: (e: { target: { value: string } }) => { c.config.ignore = e.target.value; c.saveConfig(); },
    custom: c.config.custom || '', onCustom: (e: { target: { value: string } }) => { c.config.custom = e.target.value; c.saveConfig(); },
    token: c.config.token, onToken: (e: { target: { value: string } }) => { c.config.token = e.target.value; c.saveConfig(); }, tokenHint: c.token ? 'A token is set' : 'Optional for public repositories',
    learnings: c.config.learnings.map((l, i) => ({ key: i, text: l, onForget: () => c.forget(i) })), hasLearnings: c.config.learnings.length > 0,
    hasError: !!c.error, error: c.error, notConnected: c.notConnected, onTestMode: () => { enableTestMode(); c.notConnected = false; c.changedNow(); },
    hasFlash: !!c.flash, flash: c.flash,
  };
}

function downloadTouch(c: ReviewController): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([c.touchOut], { type: 'text/markdown' }));
  a.download = c.touch === 'tests' ? 'tests.md' : c.touch === 'docstrings' ? 'docstrings.md' : 'pr-description.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
