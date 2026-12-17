/**
 * extras/review/controller.ts
 *
 * ReviewController: CodeHawk AI's pull-request review (the
 * CodeRabbit-style workflow, rebuilt for OpenDevv):
 *
 *   sources   a GitHub PR link · a pasted diff · project files · the sample PR
 *   review    instant local findings → AI review (summary, walkthrough, effort, risk, sequence diagram, inline
 *             comments with severity, category and a suggested replacement) → pre-merge checks
 *   act       resolve / dismiss / "don't flag this again" (learnings) per comment, ask about any comment or the PR,
 *             post the whole review to GitHub (inline comments with ```suggestion blocks), export Markdown
 *   autonomy  incremental re-review of new pushes only, and Watch: polls the PR and re-reviews on every push
 *   finishing touches  unit tests (framework of choice), docstrings, PR description, all streamed
 *
 * Profiles (chill / assertive), path instructions and learnings shape every review, like a .coderabbit.yaml.
 */
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { openTool } from '../state';
/** File Compare and TestPilot share this single-use review handoff. */
const CODEHAWK_HANDOFF = 'opendevv.codehawk.handoff';
import { NotConnectedError } from '../ai';
import { boundMergeConfidence } from '../../../graph/src/review';
import { parseJSON } from '../../../harness/src/json';
import { sampleProject } from '../files';
import { ProjectState } from '../project';
import { copyText, downloadText, loadPrefs, savePrefs } from '../state';
import { askStream } from '../stream';
import { patchedSample } from '../compare/samplePatch';
import { fileForPrompt, fromGitHubFile, localFindings, parsePatch, preMerge, unifiedDiff, type Check, type DFile, type Finding, type Severity } from './diff';
import { headSha, loadCompare, loadPr, parsePrUrl, postReview, postStatus, savedToken, type PrData } from './github';
import { loadCommitFiles, newSideOf, runGraphLane, type GraphLane } from './graphLane';

/** Feedback weights per finding category (Good +1, Wrong −1): −2 turns a category into nits, −4 hides it. */
const FB_KEY = 'opendevv.codehawk.feedback';
const fbLoad = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(FB_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export type Source = 'pr' | 'diff' | 'files' | 'sample';
export type Tab = 'review' | 'files' | 'tests' | 'chat';
export type Touch = 'tests' | 'docstrings' | 'description';

export interface Config { profile: 'chill' | 'assertive'; paths: string; ignore: string; learnings: string[]; token: string; framework: string; watch: boolean; /** Custom pre-merge checks in plain language, one per line: "Name: rule". */ custom?: string }
const DEFAULTS: Config = { profile: 'assertive', paths: 'src/**: follow the existing patterns of the module\n**/*.test.*: focus on missing edge cases', ignore: '*.lock, dist/**, *.min.js, *.map', learnings: [], token: '', framework: 'Vitest', watch: false };

export interface ReviewOut { summary: string; walkthrough: { file: string; change: string }[]; effort: number; risk: string; sequence: string; poem: string; model: string; at: number }
export interface ChatMsg { role: 'user' | 'assistant'; text: string; about?: string }

const SEV_ORDER: Severity[] = ['critical', 'major', 'minor', 'nit'];
const glob = (g: string) => new RegExp('^' + g.trim().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');

export class ReviewController {
  tab: Tab;
  source: Source = 'sample';
  config: Config;
  prUrl = '';
  diffText = '';
  pr: PrData | null = null;
  files: DFile[] = [];
  findings: Finding[] = [];
  state: Record<string, 'open' | 'resolved' | 'dismissed'> = {};
  out: ReviewOut | null = null;
  checks: Check[] = [];
  sevFilter: Severity | 'all' = 'all';
  openFile = '';
  chat: ChatMsg[] = [];
  chatInput = '';
  touch: Touch = 'tests';
  touchOut = '';
  busy = '';
  status = '';
  error = '';
  notConnected = false;
  flash = '';
  configOpen = false;
  lastSha = '';
  /** True only while a real GitHub PR is loaded; gates Watch, Post to GitHub and incremental re-review. */
  prLoaded = false;
  /** OpenDevv-Graph review lane (graphLane.ts): reach beyond the diff, merge confidence, not checked. */
  graph: GraphLane | null = null;
  graphBusy = false;
  graphRun = 0;
  feedbackGiven: Record<string, 'good' | 'wrong'> = {};
  // A learned rule can match multiple comments. Only undo decisions it made.
  private learnedDismissals?: Map<string, string>;
  /** Gate mode: the GitHub check fails when the merge confidence is under 3 (advisory otherwise). */
  gate = localStorage.getItem('opendevv.codehawk.gate') === '1';
  readonly proj: ProjectState;
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private changed: () => void, React: { createRef: () => { current: any } }) {
    this.config = loadPrefs('codehawk', DEFAULTS);
    this.tab = 'review';
    setTimeout(() => this.fromCompare(), 0);
    this.proj = new ProjectState(() => { if (this.source === 'files') this.useFiles(); this.changed(); }, React);
    this.loadSample();
    if (this.config.watch) this.config.watch = false; // watching resumes only when a PR is loaded
  }

  changedNow(): void { this.changed(); }
  saveConfig(): void { savePrefs('codehawk', this.config); this.changed(); }
  get token(): string { return this.config.token.trim() || savedToken(); }
  dispose(): void { this.abort?.abort(); if (this.timer) clearInterval(this.timer); }

  toast(t: string): void {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.changed(); } }, 2200);
  }

  /* ───────────── sources ───────────── */

  private setFiles(files: DFile[]): void {
    const ignore = this.config.ignore.split(',').map((s) => s.trim()).filter(Boolean).map(glob);
    this.files = files.filter((f) => !ignore.some((re) => re.test(f.path)));
    this.findings = localFindings(this.files);
    this.state = {};
    this.feedbackGiven = {};
    this.learnedDismissals?.clear();
    this.out = null;
    this.touchOut = '';
    this.openFile = this.files[0] ? this.files[0].path : '';
    this.checks = preMerge({ title: this.pr ? this.pr.title : '', body: this.pr ? this.pr.body : '' }, this.files);
    this.graph = null;
    void this.runGraph();
  }

  /** Builds the codebase after the change and runs the graph lane; its findings join the list (source 'graph'). */
  async runGraph(): Promise<void> {
    const run = ++this.graphRun;
    if (!this.files.length) return;
    this.graphBusy = true;
    this.changed();
    try {
      let codebase: { path: string; text: string }[] = [];
      let partial = false;
      let name = this.pr && this.pr.ref.repo ? `${this.pr.ref.owner}/${this.pr.ref.repo}` : 'project';
      if (this.source === 'sample') codebase = patchedSample().files.map((f) => ({ path: f.path, text: f.text }));
      else if (this.source === 'files') codebase = (this.proj.project ? this.proj.project.files : this.proj.files).map((f) => ({ path: f.path, text: f.text }));
      else if (this.source === 'pr' && this.pr && this.prLoaded && this.pr.headSha) {
        const r = await loadCommitFiles(this.pr.ref.owner, this.pr.ref.repo, this.pr.headSha, this.token);
        codebase = r.files;
        partial = r.truncated;
      } else {
        codebase = newSideOf(this.files);
        partial = true;
        name = 'pasted diff';
      }
      const fb = fbLoad();
      const lane = await runGraphLane({
        key: `${this.source}:${name}`,
        name,
        files: this.files,
        codebase,
        partial,
        learnedWrong: () => false,
        hostGraphs: () => {
          try {
            const G = window.parent !== window ? (window.parent as any).OpenDevvModules?.graph : null;
            return G ? G.allGraphs() : [];
          } catch {
            return [];
          }
        },
      });
      if (run !== this.graphRun) return;
      // learned weights: Wrong twice on a category makes it a nit, four times hides it
      lane.findings = lane.findings
        .filter((f) => (fb[f.category] || 0) > -4)
        .map((f) => ((fb[f.category] || 0) <= -2 ? { ...f, severity: 'nit' as Severity } : f));
      this.graph = lane;
      this.findings = [...this.findings.filter((f) => f.source !== 'graph'), ...lane.findings];
    } catch (e) {
      if (run === this.graphRun) this.graph = { ok: false, error: String((e as Error).message || e) } as GraphLane;
    } finally {
      if (run === this.graphRun) {
        this.graphBusy = false;
        this.changed();
      }
    }
  }

  /** Good / Wrong on a finding: Wrong also dismisses it; both adjust the category's weight for future reviews. */
  feedback(f: Finding, kind: 'good' | 'wrong'): void {
    const fb = fbLoad();
    fb[f.category] = (fb[f.category] || 0) + (kind === 'good' ? 1 : -1);
    try {
      localStorage.setItem(FB_KEY, JSON.stringify(fb));
    } catch {
      /* storage unavailable */
    }
    this.feedbackGiven[f.id] = kind;
    if (kind === 'wrong') {
      this.learnedDismissals?.delete(f.id);
      this.state[f.id] = 'dismissed';
    }
    this.toast(kind === 'good' ? `Noted: "${f.category}" findings matter here.` : `Noted: "${f.category}" findings are weighted down next time.`);
  }

  /** Merge confidence 1–5 across every lane (graph lane score, minus open critical and major comments). */
  confidence(): { score: number; reasons: string[] } {
    const open = this.open();
    const reasons = this.graph && this.graph.ok ? [...this.graph.reasons] : [];
    let s = this.graph && this.graph.ok ? this.graph.confidence : 4;
    const crit = open.filter((f) => f.severity === 'critical' && f.source !== 'graph').length;
    const major = open.filter((f) => f.severity === 'major' && f.source !== 'graph').length;
    if (crit) (s -= 2), reasons.push(`${crit} critical review comment${crit > 1 ? 's' : ''} open`);
    else if (major > 2) s -= 1;
    if (major) reasons.push(`${major} major review comment${major > 1 ? 's' : ''} open`);
    const failed = this.checks.filter((c) => c.status === 'fail').length;
    if (failed) (s -= 1), reasons.push(`${failed} pre-merge check${failed > 1 ? 's' : ''} failing`);
    return { score: boundMergeConfidence(s, open.some((f) => f.severity === 'major')), reasons };
  }

  /** Open a shared change as a pasted diff once, within ten minutes. */
  private fromCompare(): void {
    try {
      const h = JSON.parse(localStorage.getItem(CODEHAWK_HANDOFF) || 'null');
      localStorage.removeItem(CODEHAWK_HANDOFF);
      if (!h || typeof h.diff !== 'string' || !h.diff.trim() || Date.now() - (h.at || 0) > 600_000) return;
      this.diffText = h.diff;
      this.useDiff();
      if (this.pr && h.title) this.pr.title = (h.source === 'testpilot' ? 'From TestPilot AI: ' : 'From File Compare: ') + h.title;
      this.changed();
    } catch {
      /* no hand-off */
    }
  }

  /** Opens File Compare on a comment's suggestion: the new side of the file as reviewed, and with the fix applied. */
  compareSuggestion(f: Finding): void {
    if (!f.suggestion) return;
    const file = this.files.find((x) => x.path === f.file);
    const lines = file ? file.hunks.flatMap((h) => h.lines).filter((l) => l.newNo != null) : [];
    const before = lines.map((l) => l.text);
    const start = lines.findIndex((l) => l.newNo === f.line);
    const endNo = f.endLine || f.line;
    let end = start;
    while (end + 1 < lines.length && (lines[end + 1].newNo || 0) <= endNo) end++;
    const after = start >= 0 ? [...before.slice(0, start), ...f.suggestion.split('\n'), ...before.slice(end + 1)] : [...before, '', ...f.suggestion.split('\n')];
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: before.join('\n'), right: after.join('\n'), leftName: `${f.file} (as reviewed)`, rightName: `${f.file} (with the suggestion)`, at: Date.now() }));
    openTool('compare');
  }

  loadSample(): void {
    this.leavePr();
    this.source = 'sample';
    this.pr = { ref: { owner: 'acme', repo: 'acme-shop', number: 42 }, title: 'fix(orders): validate input and check ownership', body: 'Validates the order payload with zod, checks that the order belongs to the user, and adds pagination. Fixes #41.', author: 'sample', state: 'open', base: 'main', head: 'fix/orders', headSha: '', url: '', additions: 0, deletions: 0, files: [], commits: 1 };
    const before = sampleProject().files;
    const after = patchedSample().files;
    const changes = after.filter((f) => { const b = before.find((x) => x.path === f.path); return !b || b.text !== f.text; }).map((f) => ({ path: f.path, before: before.find((x) => x.path === f.path)?.text ?? null, after: f.text }));
    this.setFiles(parsePatch(changes.map((x) => unifiedDiff(x.path, x.before, x.after)).filter(Boolean).join('\n')));
    this.changed();
  }

  useDiff(): void {
    this.leavePr();
    this.source = 'diff';
    this.pr = { ref: { owner: '', repo: '', number: 0 }, title: 'Pasted diff', body: '', author: '', state: 'local', base: '', head: '', headSha: '', url: '', additions: 0, deletions: 0, files: [], commits: 0 };
    this.setFiles(parsePatch(this.diffText));
    if (!this.files.length) this.error = 'No files found in the diff. Paste the output of git diff or a .patch file.';
    else this.error = '';
    this.changed();
  }

  /** Project files as all-new files, so a full-file review works without a PR. */
  useFiles(): void {
    this.leavePr();
    this.source = 'files';
    this.pr = { ref: { owner: '', repo: '', number: 0 }, title: this.proj.project ? this.proj.project.name : 'Project files', body: '', author: '', state: 'local', base: '', head: '', headSha: '', url: '', additions: 0, deletions: 0, files: [], commits: 0 };
    this.setFiles(this.proj.files.map((f) => ({ path: f.path, oldPath: f.path, status: 'added' as const, add: f.text.split('\n').length, del: 0, hunks: [{ header: `@@ -0,0 +1,${f.text.split('\n').length} @@`, lines: f.text.split('\n').map((t, i) => ({ kind: '+' as const, text: t, oldNo: null, newNo: i + 1 })) }] })));
  }

  /** The GitHub PR source: keeps a loaded PR, otherwise clears the band until a link is loaded. */
  pickPr(): void {
    this.source = 'pr';
    if (!this.prLoaded) {
      this.pr = null;
      this.files = [];
      this.findings = [];
      this.state = {};
      this.feedbackGiven = {};
      this.learnedDismissals?.clear();
      this.out = null;
      this.checks = [];
      this.touchOut = '';
      this.openFile = '';
    }
    this.changed();
  }

  /** Leaving a loaded GitHub PR: GitHub actions no longer apply, and watching stops. */
  private leavePr(): void {
    this.prLoaded = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.config.watch = false;
      savePrefs('codehawk', this.config);
    }
  }

  async loadPrLink(): Promise<void> {
    const ref = parsePrUrl(this.prUrl);
    if (!ref) { this.error = 'Paste a pull request link like https://github.com/owner/repo/pull/123'; this.changed(); return; }
    this.busy = 'pr';
    this.status = 'Loading the pull request…';
    this.error = '';
    this.changed();
    try {
      this.pr = await loadPr(ref, this.token);
      this.source = 'pr';
      this.prLoaded = true;
      this.setFiles(this.pr.files.map(fromGitHubFile));
      const seen = localStorage.getItem(`opendevv.codehawk.seen.${ref.owner}/${ref.repo}#${ref.number}`);
      this.lastSha = seen || '';
      this.toast(`${this.files.length} files loaded`);
    } catch (e) {
      this.error = String((e as Error).message || e);
    } finally {
      this.busy = '';
      this.status = '';
      this.changed();
    }
  }

  /* ───────────── review ───────────── */

  /** Custom pre-merge checks from the settings: "Name: rule" per line (a line without a colon is its own name). */
  customChecks(): { name: string; rule: string }[] {
    return String(this.config.custom || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 12)
      .map((l) => {
        const i = l.indexOf(':');
        return i > 0 ? { name: l.slice(0, i).trim(), rule: l.slice(i + 1).trim() } : { name: l.slice(0, 48), rule: l };
      });
  }

  private systemPrompt(): string {
    const custom = this.customChecks();
    const paths = this.config.paths.split('\n').map((l) => l.trim()).filter((l) => l.includes(':')).map((l) => `- ${l}`).join('\n');
    const learned = this.config.learnings.map((l) => `- ${l}`).join('\n');
    return `You are CodeHawk, a senior code reviewer for pull requests (like CodeRabbit). Review ONLY the changed lines (marked + with their new line numbers "L42+"). Be specific and actionable; no praise, no restating the diff.
Profile: ${this.config.profile === 'chill' ? 'CHILL: report only real bugs, security problems and clear risks; skip style.' : 'ASSERTIVE: also report maintainability, performance, missing tests and naming issues.'}
${paths ? `Path instructions:\n${paths}\n` : ''}${learned ? `Learnings from this team (respect them):\n${learned}\n` : ''}${custom.length ? `Custom pre-merge checks written by this team. Judge each one against the whole change and report it in "custom" (pass, warn or fail, with one sentence that names the file when it fails):\n${custom.map((c, i) => `${i + 1}. ${c.name}: ${c.rule}`).join('\n')}\n` : ''}Severity: critical (security hole, data loss, crash), major (bug or wrong behaviour), minor (maintainability, perf, missing test), nit (style).
Return ONLY JSON: {"summary": "2-4 sentences on what the PR does and its main risk", "walkthrough": [{"file": "path", "change": "one sentence"}], "effort": 1-5, "risk": "low"|"medium"|"high", "sequence": "a Mermaid sequenceDiagram of the main runtime flow the change touches, or empty", "comments": [{"file": "path", "line": n, "endLine": n, "severity": "critical"|"major"|"minor"|"nit", "category": "bug"|"security"|"performance"|"maintainability"|"test"|"style", "title": "short", "body": "why it matters and how to fix", "suggestion": "replacement code for lines line..endLine, or empty"}], "poem": "a two-line poem about the change"${custom.length ? ', "custom": [{"name": "check name as given", "status": "pass"|"warn"|"fail", "detail": "one sentence"}]' : ''}}`;
  }

  async review(incremental = false): Promise<void> {
    if (this.busy) return;
    let files = this.files;
    if (incremental && this.pr && this.prLoaded && this.lastSha && this.lastSha !== this.pr.headSha) {
      try { files = (await loadCompare(this.pr.ref, this.lastSha, this.pr.headSha, this.token)).map(fromGitHubFile); }
      catch (e) { this.error = String((e as Error).message || e); this.changed(); return; }
    }
    if (!files.length) { this.error = 'Nothing to review: load a PR, paste a diff or pick files.'; this.changed(); return; }
    this.busy = 'review';
    this.status = incremental ? `Reviewing ${files.length} files changed since the last review…` : `Reviewing ${files.length} files…`;
    this.error = '';
    this.notConnected = false;
    this.abort = new AbortController();
    this.changed();
    const budget = 60_000;
    let used = 0;
    const parts: string[] = [];
    for (const f of files) { const p = fileForPrompt(f); if (used + p.length > budget) break; parts.push(p); used += p.length; }
    try {
      const r = await askStream({
        system: this.systemPrompt(),
        prompt: `PR: ${this.pr ? this.pr.title : ''}\n${this.pr && this.pr.body ? 'Description: ' + this.pr.body.slice(0, 1500) + '\n' : ''}\n${parts.join('\n\n')}`,
        maxTokens: 8000,
        signal: this.abort.signal,
        onDelta: (t) => { const n = (t.match(/"title"\s*:/g) || []).length; this.status = n ? `Writing comments · ${n}` : 'Reading the diff…'; this.changed(); },
        onRetry: (m) => { this.status = m; this.changed(); },
      });
      const j = parseJSON(r.text) || {};
      const ai: Finding[] = (Array.isArray(j.comments) ? j.comments : []).filter((c: any) => c && c.file && Number(c.line) > 0).map((c: any, i: number) => ({
        id: `A:${c.file}:${c.line}:${i}`, file: String(c.file), line: Number(c.line), endLine: Number(c.endLine) > Number(c.line) ? Number(c.endLine) : undefined,
        severity: (SEV_ORDER.includes(c.severity) ? c.severity : 'minor') as Severity, category: String(c.category || 'maintainability'), title: String(c.title || 'Comment'), body: String(c.body || ''), suggestion: c.suggestion ? String(c.suggestion) : undefined, source: 'ai' as const,
      }));
      const keepLocal = this.findings.filter((l) => l.source === 'local' && !ai.some((a) => a.file === l.file && Math.abs(a.line - l.line) <= 1));
      const keepGraph = this.findings.filter((l) => l.source === 'graph');
      const kept = incremental ? this.findings.filter((x) => x.source === 'ai' && !files.some((f) => f.path === x.file)) : [];
      const reviewed = [...keepLocal, ...keepGraph, ...kept, ...ai].filter((x) => !this.config.learnings.some((l) => l.includes(`"${x.title}"`) && l.includes(x.file.split('/').pop() || '')));
      // The same file, line and response position can describe a different issue.
      // Retain decisions for untouched files and exact repeats on the same revision.
      const sameRevision = !this.prLoaded || this.lastSha === this.pr?.headSha;
      const current = new Map(reviewed.map((f) => [f.id, f]));
      for (const prior of this.findings) {
        if (prior.source !== 'ai') continue;
        const next = current.get(prior.id);
        if (next === prior) continue;
        if (sameRevision && next && prior.endLine === next.endLine && prior.severity === next.severity &&
            prior.category === next.category && prior.title === next.title && prior.body === next.body &&
            prior.suggestion === next.suggestion) continue;
        delete this.state[prior.id];
        delete this.feedbackGiven[prior.id];
        this.learnedDismissals?.delete(prior.id);
      }
      this.findings = reviewed;
      this.out = { summary: String(j.summary || ''), walkthrough: Array.isArray(j.walkthrough) ? j.walkthrough.slice(0, 60) : [], effort: Math.max(1, Math.min(5, Number(j.effort) || 2)), risk: String(j.risk || 'medium'), sequence: String(j.sequence || '').replace(/^```(mermaid)?|```$/g, '').trim(), poem: String(j.poem || ''), model: r.model, at: Date.now() };
      if (this.pr && this.pr.headSha) { this.lastSha = this.pr.headSha; localStorage.setItem(`opendevv.codehawk.seen.${this.pr.ref.owner}/${this.pr.ref.repo}#${this.pr.ref.number}`, this.lastSha); }
      // custom checks: the model's verdict per rule joins the built-in pre-merge checks (missing verdicts show as warn)
      const rules = this.customChecks();
      if (rules.length) {
        const got: any[] = Array.isArray(j.custom) ? j.custom : [];
        const verdicts: Check[] = rules.map((c, i) => {
          const v = got.find((x) => x && String(x.name || '').trim().toLowerCase() === c.name.toLowerCase()) || got[i] || null;
          const st = v && /^(pass|warn|fail)$/.test(String(v.status)) ? (v.status as Check['status']) : 'warn';
          return { id: `custom:${i}`, label: c.name, status: st, detail: v && v.detail ? String(v.detail).slice(0, 300) : 'The model did not judge this check; run the review again.' };
        });
        this.checks = [...this.checks.filter((c) => !c.id.startsWith('custom:')), ...verdicts];
      }
      this.toast(`${ai.length} AI comments · ${keepLocal.length} local findings`);
    } catch (e) {
      const msg = String((e as Error).message || e);
      if (e instanceof NotConnectedError || (e as { notConnected?: boolean }).notConnected) this.notConnected = true;
      else if (!/stopped|aborted/i.test(msg)) this.error = msg;
    } finally {
      this.busy = '';
      this.status = '';
      this.abort = null;
      this.changed();
    }
  }

  stop(): void { this.abort?.abort(); }

  /* ───────────── per comment ───────────── */

  setState(id: string, s: 'open' | 'resolved' | 'dismissed'): void {
    this.learnedDismissals?.delete(id);
    this.state[id] = s;
    this.changed();
  }

  private learningRule(f: Finding): string {
    return `In files like ${f.file.split('/').pop()}, do not flag "${f.title}"`;
  }
  learn(f: Finding): void {
    const rule = this.learningRule(f);
    if (!this.config.learnings.includes(rule)) this.config.learnings = [rule, ...this.config.learnings].slice(0, 50);
    if (!this.state[f.id] || this.state[f.id] === 'open') {
      (this.learnedDismissals ??= new Map()).set(f.id, rule);
      this.state[f.id] = 'dismissed';
    }
    this.saveConfig();
    this.toast('Learned: it will not be flagged again');
  }

  forget(i: number): void {
    const [rule] = this.config.learnings.splice(i, 1);
    // Undo a learned exception even before the next review filters the list.
    // Keep explicit resolutions and negative feedback independent of the rule.
    for (const [id, learned] of this.learnedDismissals || []) {
      if (learned !== rule) continue;
      this.learnedDismissals?.delete(id);
      if (this.state[id] === 'dismissed') delete this.state[id];
    }
    this.saveConfig();
  }

  /* ───────────── chat + finishing touches ───────────── */

  async ask(question = this.chatInput, about?: Finding): Promise<void> {
    const q = question.trim();
    if (!q || this.busy) return;
    this.chat.push({ role: 'user', text: q, about: about ? `${about.file}:${about.line} ${about.title}` : undefined });
    const msg: ChatMsg = { role: 'assistant', text: '' };
    this.chat.push(msg);
    this.chatInput = '';
    this.tab = 'chat';
    this.busy = 'chat';
    this.changed();
    try {
      const ctx = about ? `Comment under discussion: ${about.file}:${about.line} [${about.severity}] ${about.title}: ${about.body}\n\n${fileForPrompt(this.files.find((f) => f.path === about.file) || this.files[0], 200)}` : this.files.slice(0, 12).map((f) => fileForPrompt(f, 120)).join('\n\n');
      await askStream({
        system: 'You are CodeHawk, answering questions about a pull request as its reviewer. Be concrete, cite file:line, and show code when it helps. Markdown.',
        history: this.chat.slice(0, -2).slice(-8).map((m) => ({ role: m.role, content: m.text })),
        prompt: `PR: ${this.pr ? this.pr.title : ''}\n${this.out ? 'Review summary: ' + this.out.summary + '\n' : ''}\n${ctx.slice(0, 30000)}\n\nQuestion: ${q}`,
        maxTokens: 2000,
        onDelta: (t) => { msg.text = t; this.changed(); },
      });
    } catch (e) {
      msg.text = (e as { notConnected?: boolean }).notConnected ? 'Connect a model before starting the review.' : 'Error: ' + String((e as Error).message || e);
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  async finishingTouch(kind: Touch = this.touch): Promise<void> {
    if (this.busy) return;
    if (!this.files.length) { this.error = 'Load a PR, paste a diff or pick files first.'; this.changed(); return; }
    this.touch = kind;
    this.touchOut = '';
    this.busy = 'touch';
    this.error = '';
    this.notConnected = false;
    this.abort = new AbortController();
    this.changed();
    const system = kind === 'tests'
      ? `You are TestPilot, a senior test engineer. Write ${this.config.framework} tests for the changed code: one file per source file, named by the project's convention. Cover the happy path, edge cases (empty, null, boundaries, errors) and every bug the review found. Use realistic data, no snapshot-only tests, mock only I/O. Start with a short coverage plan (bullets: what is covered and what is not), then the test files as fenced code blocks, each preceded by its path in bold.`
      : kind === 'docstrings'
        ? 'Write docstrings for every new or changed exported function, class and type in the diff, in the language\u2019s convention (JSDoc/TSDoc, Python docstrings, Javadoc). For each, give the file and line, then the docstring in a fenced block. Describe behaviour, parameters, return value and errors; no filler.'
        : 'Write the pull request description in Markdown: "## Summary" (2-3 sentences), "## Changes" (bullets by file), "## How to test" (numbered), "## Risks", and a "Fixes #" line placeholder when no issue is linked.';
    try {
      await askStream({
        system,
        prompt: `PR: ${this.pr ? this.pr.title : ''}\n${this.findings.filter((f) => this.state[f.id] !== 'dismissed').slice(0, 20).map((f) => `- [${f.severity}] ${f.file}:${f.line} ${f.title}`).join('\n')}\n\n${this.files.slice(0, 20).map((f) => fileForPrompt(f, 300)).join('\n\n').slice(0, 50000)}`,
        maxTokens: kind === 'tests' ? 7000 : 3000,
        signal: this.abort.signal,
        onDelta: (t) => { this.touchOut = t; this.changed(); },
      });
    } catch (e) {
      if ((e as { notConnected?: boolean }).notConnected) this.notConnected = true;
      else if (!/stopped|aborted/i.test(String((e as Error).message))) this.error = String((e as Error).message || e);
    } finally {
      this.busy = '';
      this.abort = null;
      this.changed();
    }
  }

  /* ───────────── outputs ───────────── */

  open(): Finding[] {
    return this.findings.filter((f) => (this.state[f.id] || 'open') === 'open').sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity));
  }

  markdown(): string {
    const o = this.out;
    return [
      `# CodeHawk review: ${this.pr ? this.pr.title : ''}`, '',
      ...(o ? [o.summary, '', `Effort ${o.effort}/5 · risk ${o.risk}`, '', '## Walkthrough', '', '| File | Change |', '|---|---|', ...o.walkthrough.map((w) => `| ${w.file} | ${w.change} |`), ''] : []),
      '## Comments', '',
      ...this.open().map((f) => `- **${f.severity}** \`${f.file}:${f.line}\` ${f.title}: ${f.body}${f.suggestion ? `\n\n  \`\`\`suggestion\n  ${f.suggestion.split('\n').join('\n  ')}\n  \`\`\`` : ''}`),
      '', '## Pre-merge checks', '', ...this.checks.map((c) => `- ${c.status === 'pass' ? '✅' : c.status === 'warn' ? '⚠️' : '❌'} ${c.label}: ${c.detail}`), '',
    ].join('\n');
  }

  async post(): Promise<void> {
    if (!this.pr || !this.prLoaded) { this.toast('Posting needs a GitHub pull request; copy the Markdown instead.'); return; }
    this.busy = 'post';
    this.changed();
    try {
      const anchor = (f: Finding) => this.files.some((x) => x.path === f.file && x.hunks.some((h) => h.lines.some((l) => l.newNo === f.line)));
      const list = this.open().filter(anchor);
      const conf = this.confidence();
      const graphNote = this.graph && this.graph.ok ? `\n\n### OpenDevv-Graph\nMerge confidence **${conf.score}/5** (${conf.reasons.join('; ')}). ${this.graph.changed.length} changed symbols reach ${this.graph.beyond.filter((b) => b.depth === 1).length} places outside this change; tests that reach it: ${this.graph.tests.length}.\n\n**Not checked:** ${this.graph.notChecked.join(' ')}` : '';
      const url = await postReview(this.pr.ref, this.token, this.pr.headSha, `## CodeHawk review\n\n${this.out ? this.out.summary + `\n\nEffort ${this.out.effort}/5 · risk ${this.out.risk}` : ''}\n\n${this.checks.map((c) => `${c.status === 'pass' ? '✅' : c.status === 'warn' ? '⚠️' : '❌'} ${c.label}: ${c.detail}`).join('\n')}${graphNote}`, list.map((f) => ({ path: f.file, line: f.endLine || f.line, startLine: f.endLine ? f.line : undefined, body: `**${f.severity} · ${f.category}** ${f.title}\n\n${f.body}${f.suggestion ? `\n\n\`\`\`suggestion\n${f.suggestion}\n\`\`\`` : ''}` })));
      // the check: a commit status on the head commit (advisory unless gate mode is on)
      try {
        await postStatus(this.pr.ref, this.token, this.pr.headSha, this.gate && conf.score < 3 ? 'failure' : 'success', `Merge confidence ${conf.score}/5 · ${list.length} comments${this.graph && this.graph.ok ? ` · ${this.graph.beyond.filter((b) => b.depth === 1).length} reached beyond the diff` : ''}`, url);
      } catch (e) {
        this.toast(`Review posted; the check was not: ${String((e as Error).message || e)}`);
      }
      this.toast(`Posted ${list.length} comments to GitHub`);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      this.error = String((e as Error).message || e);
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  /** Autonomous mode: poll the PR once a minute and re-review new pushes. */
  toggleWatch(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; this.config.watch = false; this.saveConfig(); return; }
    if (!this.pr || !this.prLoaded) { this.toast('Watch needs a GitHub pull request.'); return; }
    this.config.watch = true;
    this.saveConfig();
    this.timer = setInterval(async () => {
      if (!this.pr || !this.prLoaded || this.busy) return;
      try {
        const sha = await headSha(this.pr.ref, this.token);
        if (sha && sha !== this.pr.headSha) {
          this.pr = { ...this.pr, headSha: sha };
          this.toast('New push detected: re-reviewing the new commits');
          await this.review(true);
        }
      } catch { /* transient: try again next minute */ }
    }, 60_000);
    this.toast('Watching: new pushes are reviewed automatically while this page is open');
  }

  get watching(): boolean { return !!this.timer; }

  async copy(text: string, done: string): Promise<void> { this.toast((await copyText(text)) ? done : 'Clipboard blocked'); }
  download(): void { downloadText('codehawk-review.md', this.markdown(), 'text/markdown'); }
}
