/**
 * extras/amplify/plus.ts
 *
 * AmplifyPlus: the round-16 tools of Amplify Prompt, kept beside the controller so neither file passes 500 lines.
 * It owns their state and actions; plusView.ts turns them into template values.
 *   files      pins, strip comments per file, parts of long files, only the functions the instructions name,
 *              relevance order, related files from OpenDevv-Graph, excluded / unreadable / duplicate notes, drops,
 *              image references, GitHub URLs, reload and reconnect for folders, the background search index
 *   prompt     test command, acceptance criteria, clarifying questions, repo map, trim and split for the budget
 *   memory     selection per project, snippets, reasoning-style presets, copy history, usage stats, workflows,
 *              settings export / import / reset, the first-visit walkthrough
 */
import { ask, askJSON, NotConnectedError } from '../ai';
import { readEntries, type XFile, type XProject } from '../files';
import { loadHistory, pushHistory, downloadText, type HistoryEntry } from '../state';
import { CONTEXT_BUDGETS, CONTEXT_ROT_SHARE, estimateTokens } from '../tokens';
import { fromTemplate, loadWorkflows, matchFiles, saveWorkflows, type Workflow } from '../workspace/workflows';
import { compactText, fileMap, PROMPT_FORMATS, type PromptFormat } from './format';
import { detectIntents } from './library';
import { mentionedSymbols, reconcile, sliceText, splitInTwo, symbolsOf, trimToFit, type FileSymbol } from './power';
import { relatedFiles, type Related } from './related';
import { loadGitHubProject } from './github';
import { entriesFromDrop } from './drop';
import { buildIndex, INDEX_THRESHOLD } from './indexWorker';
import { t } from './strings';
import * as S from './store';
import { loadProjects, markIndexed } from '../workspace/registry';
import { splitPatterns } from '../ignore';
import type { AmplifyController } from './controller';

/** A copied prompt as kept in the history (the text itself is not stored: it can be megabytes). */
export interface CopyRecord {
  project: string;
  instructions: string;
  files: string[];
  decorators: string[];
  format: PromptFormat;
  tokens: number;
}

/** Workflow categories for a saved setup, from the detected intent. */
const INTENT_CATEGORY: Record<string, string> = { fix_bug: 'Bug fix', refactor_code: 'Refactor', add_tests: 'Testing', generate_docs: 'Docs', write_tutorial: 'Docs', add_comments: 'Docs', improve_performance: 'Performance', reduce_bundle: 'Performance', security_review: 'Security', enhance_security: 'Security', review_architecture: 'Review', analyze_complexity: 'Analysis' };

export type PlusMenu = '' | 'snippets' | 'history' | 'settings' | 'workflows' | 'rot';

export class AmplifyPlus {
  strip = new Set<string>();
  /** Chosen parts per file ('name:line' keys); a file with parts goes into the prompt cut down to them. */
  parts = new Map<string, Set<string>>();
  partsOpen = '';
  testCommand = '';
  criteria = '';
  clarify: { q: string[]; a: string[] } | null = null;
  beforeAfter = false;
  menu: PlusMenu = '';
  related: Related[] = [];
  relatedKey = '';
  relatedBusy = false;
  lastCopied = '';
  copiedAt = 0;
  copiedFormat = '';
  split: { a: string; b: string; ta: number; tb: number } | null = null;
  walkthrough = !S.seenWalkthrough();
  gh = { open: false, url: '', token: '', busy: false, error: '' };
  wfName = '';
  attachments: { name: string; size: number; dims: string }[] = [];
  dragOver = false;
  note: { moved: { from: string; to: string }[]; missing: string[] } | null = null;
  accessLost = false;
  indexNote = '';
  resetArm = false;
  showExcluded = false;
  drawer = false;
  private symCache = new WeakMap<XFile, { path: string; text: string; syms: FileSymbol[] }>();
  private repoCache: { project: XProject | null; text: string } = { project: null, text: '' };
  private memorySig = '';

  constructor(private c: AmplifyController, private changed: () => void) {
    c.proj.onProject = (p) => this.onProject(p);
    c.proj.onManualAdd = (path) => { if (c.proj.project) S.bumpBoost(S.projectKey(c.proj.project), path); };
  }

  /* ───────────── project events ───────────── */

  /** A project was shown: forget per-file choices, restore the remembered selection, index big projects. */
  onProject(p: XProject): void {
    this.strip.clear();
    this.parts.clear();
    this.related = [];
    this.relatedKey = '';
    this.split = null;
    this.note = null;
    this.accessLost = false;
    this.indexNote = '';
    const m = S.loadMemory(S.projectKey(p));
    if (m) {
      const now = p.files.map((f) => f.path);
      const sel = reconcile(m.selected, now);
      const pins = reconcile(m.pinned, now);
      const selPaths = [...sel.keep, ...sel.moved.map((x) => x.to)];
      this.c.proj.selected = new Set(selPaths);
      this.c.proj.pinned = new Set([...pins.keep, ...pins.moved.map((x) => x.to)]);
      this.testCommand = m.testCommand || '';
      this.note = sel.moved.length || sel.missing.length ? { moved: sel.moved, missing: sel.missing } : null;
      if (selPaths.length) this.c.toast(t('memory.restored'));
    }
    this.memorySig = this.signature();
    // Per-project exclude patterns set in Workspaces win over the general Exclude field.
    const rec = loadProjects().find((r) => r.name === p.name && r.kind === p.kind);
    this.c.proj.setExclude(splitPatterns(rec && rec.ignore ? rec.ignore : this.c.prefs.exclude));
    if (p.files.length > INDEX_THRESHOLD) {
      this.indexNote = `Indexing ${p.files.length.toLocaleString()} files in the background\u2026`;
      void buildIndex(p.files).then(({ docs, via, ms }) => {
        if (this.c.proj.project !== p) return;
        this.c.proj.index = { project: p, docs };
        this.indexNote = t('index.ready', { n: docs.length.toLocaleString(), ms, via: via === 'worker' ? 'off the page' : 'on the page' });
        this.changed();
      });
    }
  }

  private signature(): string {
    const p = this.c.proj;
    return [...p.selected].sort().join('|') + '#' + [...p.pinned].sort().join('|') + '#' + this.testCommand;
  }

  /** Saves the selection, pins and test command for this project when they changed (called on every render). */
  remember(): void {
    const p = this.c.proj.project;
    if (!p) return;
    const sig = this.signature();
    if (sig === this.memorySig) return;
    this.memorySig = sig;
    S.saveMemory(S.projectKey(p), { selected: [...this.c.proj.selected], pinned: [...this.c.proj.pinned], testCommand: this.testCommand, exclude: this.c.prefs.exclude, at: Date.now() });
  }

  /** Smart select's boost for files the user keeps adding by hand (0 to 0.6). */
  boostOf(path: string): number {
    const p = this.c.proj.project;
    if (!p) return 0;
    const n = S.loadBoosts(S.projectKey(p))[path] || 0;
    return Math.min(1, n / 5) * 0.6;
  }

  /* ───────────── what goes into the prompt ───────────── */

  /** Cache only the exact source and let discarded project files be collected. */
  syms(f: XFile): FileSymbol[] {
    const hit = this.symCache.get(f);
    if (hit && hit.path === f.path && hit.text === f.text) return hit.syms;
    const syms = symbolsOf(f.path, f.text);
    this.symCache.set(f, { path: f.path, text: f.text, syms });
    return syms;
  }

  /** The files as they go into the prompt: parts, mentioned functions, stripped comments, relevance order. */
  promptFiles(): XFile[] {
    const p = this.c.proj;
    let files = p.files;
    if (this.c.prefs.orderByRelevance && p.relevance.size) {
      files = files.slice().sort((a, b) => Number(p.pinned.has(b.path)) - Number(p.pinned.has(a.path)) || (p.relevance.get(b.path) ?? -1) - (p.relevance.get(a.path) ?? -1));
    }
    return files.map((f) => {
      let text = f.text;
      const chosen = this.parts.get(f.path);
      if (chosen && chosen.size) text = sliceText(f.path, text, this.syms(f).filter((s) => chosen.has(s.name + ':' + s.line)));
      else if (this.c.prefs.onlyMentioned) {
        const m = mentionedSymbols(this.syms(f), this.c.instructions);
        // A slice is only worth it when it is shorter than the file (the gap markers cost a little).
        if (m.length) {
          const s = sliceText(f.path, text, m);
          if (s.length < text.length) text = s;
        }
      }
      if (this.strip.has(f.path)) text = compactText(text, f.path);
      return text === f.text ? f : { ...f, text, tokens: estimateTokens(text) };
    });
  }

  /** Repo map, finish line and custom template for buildPrompt. */
  extras(): { repoMap: string; finish: string; template: string } {
    const p = this.c.proj.project;
    if (this.c.prefs.repoMap && p && this.repoCache.project !== p) this.repoCache = { project: p, text: fileMap(p.files.slice(0, 2000), p.name) + (p.files.length > 2000 ? `\n\u2026 ${p.files.length - 2000} more files` : '') };
    const finish = [
      this.testCommand.trim() ? `When you are done, run \`${this.testCommand.trim()}\`; it must pass.` : '',
      this.criteria.trim() ? `Acceptance criteria:\n${this.criteria.trim()}` : '',
      this.attachments.length ? `Images (attached separately in this chat):\n${this.attachments.map((a) => `- ${a.name}${a.dims ? ` (${a.dims})` : ''}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    return { repoMap: this.c.prefs.repoMap && p ? this.repoCache.text : '', finish, template: this.c.prefs.template };
  }

  /* ───────────── budget ───────────── */

  private budgetTokens(): number {
    return (CONTEXT_BUDGETS.find((b) => b.id === this.c.prefs.budget) || CONTEXT_BUDGETS[0]).tokens;
  }

  /** Drops the least relevant unpinned files until the prompt fits under the rot line. */
  trimToRot(): void {
    const files = this.promptFiles();
    const fileTokens = files.reduce((n, f) => n + f.tokens, 0);
    const overhead = Math.max(0, this.c.prompt().tokens - fileTokens);
    const limit = Math.max(0, this.budgetTokens() * CONTEXT_ROT_SHARE - overhead);
    const drop = trimToFit(files.map((f) => ({ path: f.path, tokens: f.tokens })), limit, { pinned: this.c.proj.pinned, relevance: this.c.proj.relevance });
    drop.forEach((p) => this.c.proj.selected.delete(p));
    const left = fileTokens - files.filter((f) => drop.includes(f.path)).reduce((n, f) => n + f.tokens, 0);
    this.c.toast(left > limit ? t('trim.notEnough') : t('trim.done', { n: drop.length }));
  }

  /** Two prompts of about equal size: part 1 asks the model to wait, part 2 carries the task. */
  splitPrompt(): void {
    const files = this.promptFiles();
    const [a, b] = splitInTwo(files.map((f) => ({ path: f.path, tokens: f.tokens })));
    const pick = (paths: string[]) => files.filter((f) => paths.includes(f.path));
    const one = this.c.promptWith(pick(a), 'This is part 1 of 2 of the context for one task. Read it, then reply only "Ready for part 2".', false);
    const two = this.c.promptWith(pick(b), `This is part 2 of 2; part 1 came in my previous message.\n\n${this.c.instructions.trim()}`, true);
    this.split = { a: one, b: two, ta: estimateTokens(one), tb: estimateTokens(two) };
    this.c.toast(t('split.done'));
  }

  /* ───────────── model helpers: clarifying questions and acceptance criteria ───────────── */

  private async withModel(status: string, fn: () => Promise<void>): Promise<void> {
    if (this.c.busy) return;
    this.c.busy = true;
    this.c.status = status;
    this.c.error = '';
    this.c.notConnected = false;
    this.changed();
    try {
      await fn();
    } catch (e) {
      if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.c.notConnected = true;
      else this.c.error = String((e && (e as Error).message) || e);
    } finally {
      this.c.busy = false;
      this.c.status = '';
      this.changed();
    }
  }

  /** The model asks up to three questions before enhancing; answers go into the enhancement. */
  askFirst(): Promise<void> {
    const draft = this.c.instructions.trim();
    if (!draft) return Promise.resolve();
    return this.withModel(t('clarify.status'), async () => {
      const r = await askJSON<{ questions: string[] }>({
        system: 'You help a developer sharpen a request for a coding model. Ask the three questions whose answers would change the implementation most. Short, concrete, one line each.',
        prompt: `Request:\n${draft}\n\nFiles: ${this.c.proj.files.map((f) => f.path).join(', ') || 'none selected'}`,
        shape: '{"questions": ["…", "…", "…"]}',
        maxTokens: 500,
      });
      const q = (r.data && Array.isArray(r.data.questions) ? r.data.questions : []).map(String).filter(Boolean).slice(0, 3);
      this.clarify = q.length ? { q, a: q.map(() => '') } : null;
    });
  }

  /** Enhances with the answers to the clarifying questions. */
  enhanceWithAnswers(): Promise<void> {
    const c = this.clarify;
    const qa = c ? c.q.map((q, i) => `Q: ${q}\nA: ${c.a[i].trim() || '(no answer: decide and say what you assumed)'}`).join('\n') : '';
    this.clarify = null;
    return this.c.enhance(qa);
  }

  /** A short checklist of acceptance criteria, placed after the instructions (editable). */
  writeCriteria(): Promise<void> {
    const draft = this.c.instructions.trim();
    if (!draft) return Promise.resolve();
    return this.withModel(t('criteria.status'), async () => {
      const r = await ask({
        system: 'Write acceptance criteria for a coding request: 3 to 6 short, testable lines, each starting with "- ". Only the list.',
        prompt: `Request:\n${draft}${this.testCommand ? `\nTest command: ${this.testCommand}` : ''}`,
        maxTokens: 400,
      });
      this.criteria = r.text.split('\n').map((l) => l.trim()).filter((l) => /^[-*\u2022]|\d+[.)]/.test(l)).map((l) => '- ' + l.replace(/^([-*\u2022]|\d+[.)])\s*(\[ \]\s*)?/, '')).join('\n') || r.text.trim();
      this.c.toast(t('criteria.done'));
    });
  }

  /* ───────────── related files, GitHub, drops, folders ───────────── */

  /** Recomputes graph suggestions when the selection changed (debounced by the caller's render cadence). */
  refreshRelated(): void {
    const p = this.c.proj.project;
    const sel = this.c.proj.files.map((f) => f.path);
    const key = p ? `${p.name}:${p.files.length}:${sel.join('|')}` : '';
    if (key === this.relatedKey || this.relatedBusy) return;
    this.relatedKey = key;
    if (!p || !sel.length || p.files.length > 2500) {
      this.related = [];
      return;
    }
    this.relatedBusy = true;
    setTimeout(() => {
      relatedFiles(p, sel)
        .then((r) => { if (this.relatedKey === key) this.related = r; markIndexed(p.name, p.kind); })
        .catch(() => { this.related = []; })
        .finally(() => { this.relatedBusy = false; this.changed(); });
    }, 350);
  }

  async loadGitHub(): Promise<void> {
    if (this.gh.busy) return;
    this.gh = { ...this.gh, busy: true, error: '' };
    this.changed();
    try {
      const p = await loadGitHubProject(this.gh.url, this.gh.token.trim());
      this.c.proj.setProject(p, false);
      this.gh = { ...this.gh, busy: false, open: false };
    } catch (e) {
      this.gh = { ...this.gh, busy: false, error: String((e && (e as Error).message) || e) };
    }
    this.changed();
  }

  /** Files dropped on the page: text files join the project (selected), images become references. */
  async onDrop(dt: DataTransfer): Promise<void> {
    this.dragOver = false;
    await this.addEntries(await entriesFromDrop(dt));
  }

  /** Adds picked or dropped files: images as references, the rest as project files. */
  async addEntries(entries: { path: string; file: File }[]): Promise<void> {
    const images = entries.filter((e) => /^image\//.test(e.file.type) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(e.path));
    const rest = entries.filter((e) => !images.includes(e));
    for (const im of images) {
      let dims = '';
      try {
        const bmp = await createImageBitmap(im.file);
        dims = `${bmp.width}\u00d7${bmp.height}`;
        bmp.close();
      } catch {
        /* SVG or an unreadable image: listed without dimensions */
      }
      if (!this.attachments.some((a) => a.name === im.path)) this.attachments.push({ name: im.path, size: im.file.size, dims });
    }
    if (images.length) this.c.toast(t('images.added', { n: images.length }));
    if (rest.length) {
      const p = await readEntries(rest, 'Dropped files', this.c.proj.limits);
      const r = this.c.proj.addFiles(p.files);
      const left = (p.excluded || []).length;
      this.c.toast(t('drop.added', { n: r.added.length }) + (r.renamed ? ' \u00b7 ' + t('drop.renamed', { n: r.renamed }) : '') + (left ? ` \u00b7 ${left} left out (binary, over 400 KB or .gitignore)` : ''));
    }
    this.changed();
  }

  /** Reads an opened folder again; losing access shows the Reconnect banner. */
  async reloadFolder(): Promise<void> {
    try {
      const r = await this.c.proj.reload();
      this.accessLost = false;
      this.c.toast(t('reload.done', r));
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') this.accessLost = true;
      else this.c.error = String((e as Error).message || e);
      this.changed();
    }
  }

  /** Asks for read access again (needs a click), then reads the folder. */
  async reconnect(): Promise<void> {
    const h = this.c.proj.project && this.c.proj.project.handle;
    if (!h) return;
    try {
      const perm = await (h as unknown as { requestPermission(o: { mode: string }): Promise<string> }).requestPermission({ mode: 'read' });
      if (perm === 'granted') await this.reloadFolder();
    } catch {
      this.accessLost = true;
      this.changed();
    }
  }

  /** On focus: notices that access to the folder was revoked while the page was in the background. */
  async checkAccess(): Promise<void> {
    const h = this.c.proj.project && this.c.proj.project.handle;
    if (!h) return;
    try {
      const q = await (h as unknown as { queryPermission(o: { mode: string }): Promise<string> }).queryPermission({ mode: 'read' });
      const lost = q !== 'granted';
      if (lost !== this.accessLost) {
        this.accessLost = lost;
        this.changed();
      }
    } catch {
      /* the API is missing in this browser: nothing to check */
    }
  }

  /* ───────────── memory: copies, history, workflows, settings ───────────── */

  /** After a copy: remember the text for "changed since last copy", count it, add it to the history. */
  afterCopy(text: string, tokens: number): void {
    this.lastCopied = text;
    this.copiedAt = Date.now();
    this.copiedFormat = (PROMPT_FORMATS.find((f) => f.id === this.c.prefs.format) || PROMPT_FORMATS[0]).label;
    const p = this.c.proj.project;
    if (p) S.bumpStats(S.projectKey(p), { copies: 1, tokens });
    const rec: CopyRecord = { project: p ? S.projectKey(p) : '', instructions: this.c.instructions, files: this.c.proj.files.map((f) => f.path), decorators: this.c.prefs.decorators, format: this.c.prefs.format, tokens };
    pushHistory<CopyRecord>('amplify', this.c.instructions.trim().split('\n')[0] || `${rec.files.length} files`, rec, 40);
    setTimeout(() => this.changed(), 1900);
  }

  history(): HistoryEntry<CopyRecord>[] {
    return loadHistory<CopyRecord>('amplify').filter((h) => h && h.data && typeof h.data.instructions === 'string');
  }

  restore(h: HistoryEntry<CopyRecord>): void {
    const d = h.data;
    const have = new Set(this.c.proj.project ? this.c.proj.project.files.map((f) => f.path) : []);
    this.c.instructions = d.instructions;
    this.c.proj.selected = new Set(d.files.filter((p) => have.has(p)));
    this.c.setPrefs({ decorators: d.decorators || [], format: PROMPT_FORMATS.some((f) => f.id === d.format) ? d.format : this.c.prefs.format });
    this.menu = '';
    this.c.toast(t('history.restored', { when: new Date(h.at).toLocaleString() }));
  }

  /** Saves instructions, files, reasoning styles and format as a workflow (shown on the Workflows page). */
  saveWorkflow(): void {
    const now = Date.now();
    const intent = detectIntents(this.c.instructions, 1)[0];
    const name = this.wfName.trim() || this.c.instructions.trim().split('\n')[0].slice(0, 48) || 'Amplify setup';
    const wf: Workflow = fromTemplate({
      name, category: (intent && INTENT_CATEGORY[intent.id]) || 'Feature', description: `Saved from Amplify Prompt on ${new Date(now).toLocaleDateString()}`,
      instructions: this.c.instructions, files: this.c.proj.files.map((f) => f.path), decorators: this.c.prefs.decorators, format: this.c.prefs.format,
    }, now);
    saveWorkflows([wf, ...loadWorkflows()]);
    this.wfName = '';
    this.menu = '';
    this.c.toast(t('workflow.saved', { name }));
  }

  applyWorkflow(id: string): void {
    const list = loadWorkflows();
    const wf = list.find((w) => w.id === id);
    if (!wf) return;
    this.c.instructions = wf.instructions;
    const paths = this.c.proj.project ? this.c.proj.project.files.map((f) => f.path) : [];
    this.c.proj.selected = new Set(matchFiles(paths, wf));
    this.c.setPrefs({ decorators: wf.decorators, format: PROMPT_FORMATS.some((f) => f.id === wf.format) ? (wf.format as PromptFormat) : this.c.prefs.format });
    saveWorkflows(list.map((w) => (w.id === id ? { ...w, uses: w.uses + 1, lastUsed: Date.now() } : w)));
    this.menu = '';
    this.c.toast(t('workflow.applied', { name: wf.name }));
  }

  exportSettings(): void {
    downloadText(`amplify-settings-${new Date().toISOString().slice(0, 10)}.json`, S.exportSettings(this.c.prefs), 'application/json');
    this.c.toast(t('settings.exported'));
  }

  async importSettings(file: File): Promise<void> {
    try {
      const r = S.importSettings(await file.text());
      this.c.setPrefs(r.prefs as Partial<AmplifyController['prefs']>);
      this.c.proj.setExclude(this.c.prefs.exclude ? this.c.prefs.exclude.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) : []);
      this.c.toast(t('settings.imported', { snippets: r.snippets, presets: r.presets }));
    } catch (e) {
      this.c.error = String((e as Error).message || e);
    }
    this.menu = '';
    this.changed();
  }

  /** Two clicks: the first arms the button, the second resets preferences, snippets and presets. */
  reset(): void {
    if (!this.resetArm) {
      this.resetArm = true;
      this.changed();
      setTimeout(() => { if (this.resetArm) { this.resetArm = false; this.changed(); } }, 4000);
      return;
    }
    this.resetArm = false;
    S.resetSettings();
    this.c.resetPrefs();
    this.c.proj.setExclude([]);
    this.menu = '';
    this.c.toast(t('settings.reset'));
  }

  /** The guided first run on the sample project: a real task, smart-selected files, ready to copy. */
  async tour(): Promise<void> {
    await this.c.proj.load('sample');
    this.c.instructions = 'Add rate limiting to the login route and write tests for it.';
    this.testCommand = 'npm test';
    this.c.smartSelect();
    this.walkthrough = false;
    S.markWalkthroughSeen();
    this.changed();
  }
}
