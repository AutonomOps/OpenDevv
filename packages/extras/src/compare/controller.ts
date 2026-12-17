/**
 * extras/compare/controller.ts
 *
 * CompareController: state and actions behind "Extras - File Compare.dc.html".
 *   Text     paste into two editors; Files: drop or pick one file per side; Folders: two projects (folder picker,
 *            picked files, or the sample before/after) with statuses, rename detection and ignore patterns
 *   Review   hunk navigation (n / p), accept or keep each hunk, a merged result to copy or download
 *   AI       explain, review, commit message, PR description, or one hunk, streamed through the OpenDevv connection
 *   Export   .patch, Markdown report, self-contained HTML report, folder JSON
 * Everything except the AI runs locally. view.ts turns the state into template values; extra.ts holds the review,
 * merge, structure, binary, GitHub, export and history features (CompareExtra) so this file stays small.
 */
import { toPatch } from '../../../workspaces/src/diff';
import { NotConnectedError } from '../ai';
import { downloadBlob } from '../exporters';
import { sampleProject, type XProject } from '../files';
import { ProjectState } from '../project';
import { copyText, downloadText, loadPrefs, savePrefs } from '../state';
import { askStream } from '../stream';
import { compareFolders, DEFAULT_IGNORE, type FileStatus, type FolderEntry, type FolderStats } from './folders';
import { diffModel, diffModelAsync, merge, type DiffModel, type DiffOptions } from './hunks';
import { CompareExtra } from './extra';
import { htmlReport, markdownReport, type ReportFile } from './report';
import { patchedSample } from './samplePatch';

export type Mode = 'text' | 'files' | 'folders' | 'merge';

/** localStorage key other tools use to open File Compare on a before/after pair ({ left, right, leftName, rightName, at }). */
export const COMPARE_HANDOFF_KEY = 'opendevv.compare.handoff';
export type AiKind = 'explain' | 'review' | 'commit' | 'pr' | 'hunk';
export type StatusFilter = FileStatus | 'all' | 'changed';

export const AI_ACTIONS: { id: Exclude<AiKind, 'hunk'>; label: string; system: string; maxTokens: number }[] = [
  { id: 'explain', label: 'Explain the change', maxTokens: 1800, system: 'You are a senior engineer explaining a code change to a reviewer. Output Markdown with "## What changed" (bullets grouped by file), "## Why it matters" (behaviour, security or performance impact) and "## Risks" (what could break, what to test). Only describe what the diff shows.' },
  { id: 'review', label: 'Review it', maxTokens: 2200, system: 'You are a meticulous senior code reviewer. Review only the changed lines. Output Markdown: a table with columns Severity (High, Medium, Low), Where (file:line on the new side), Issue and Suggested fix, ordered by severity; then "## Verdict" with "Approve" or "Request changes" and one sentence. Cover correctness, security, error handling, performance and missing tests. If nothing is wrong, say so plainly.' },
  { id: 'commit', label: 'Commit message', maxTokens: 600, system: 'Write a Conventional Commits message for this diff: a subject line "type(scope): summary" of at most 72 characters, a blank line, then 2 to 5 body lines that explain what changed and why, wrapped at 72 characters. Output only the message inside one ```text fence.' },
  { id: 'pr', label: 'PR description', maxTokens: 1600, system: 'Write a pull request description in Markdown: "## Summary" (2 to 3 sentences), "## Changes" (bullets grouped by file), "## How to test" (numbered steps) and "## Risks and rollback". Be concrete and only describe what the diff shows.' },
];

/** Saved per browser (Settings are remembered between visits). */
export interface Prefs {
  view: 'split' | 'unified';
  context: number;
  ignoreWs: boolean;
  ignoreCase: boolean;
  ignoreComments: boolean;
  ignoreImports: boolean;
  lineNumbers: boolean;
  syntax: boolean;
  wrap: boolean;
  /** Shows trailing whitespace and tabs. */
  showWs: boolean;
  ignore: string;
  renames: boolean;
  /** Line colours: default, stronger contrast, or blue / orange for red-green colour blindness. */
  palette: 'default' | 'contrast' | 'cb';
  /** Commit messages in Conventional Commits form (else a plain subject and body). */
  conventional: boolean;
  /** Optional PR description template the AI fills in. */
  prTemplate: string;
}
const DEFAULTS: Prefs = { view: 'split', context: 3, ignoreWs: false, ignoreCase: false, ignoreComments: false, ignoreImports: false, lineNumbers: true, syntax: true, wrap: true, showWs: false, ignore: DEFAULT_IGNORE, renames: true, palette: 'default', conventional: true, prTemplate: '' };
/** Folder pairs with more files than this compare in slices with a progress line and Cancel. */
const ASYNC_FOLDERS = 400;

// Keep the original strings by reference. A sampled fingerprint can miss
// a single edited character, and equal lengths do not imply equal content.
type CachedDiff = { key: string; before: string; after: string; model: DiffModel };

export class CompareController {
  mode: Mode = 'text';
  left = '';
  right = '';
  leftName = 'Original';
  rightName = 'Changed';
  leftSize = 0;
  rightSize = 0;
  prefs: Prefs;
  showInputs = true;
  accepted = new Set<number>();
  active = 0;
  readonly lp: ProjectState;
  readonly rp: ProjectState;
  openPath = '';
  statusFilter: StatusFilter = 'changed';
  aiKind: AiKind | '' = '';
  aiTitle = '';
  aiText = '';
  aiBusy = false;
  status = '';
  error = '';
  notConnected = false;
  flash = '';
  exportOpen = false;
  dragSide: '' | 'left' | 'right' = '';
  readonly leftInput: { current: HTMLInputElement | null };
  readonly rightInput: { current: HTMLInputElement | null };
  /** Set by the page: scrolls the diff to a hunk. */
  onJump: ((id: number) => void) | null = null;
  /** A very large diff is being worked out in the background (worker). */
  computing = false;
  /** Window narrower than 700 px: the unified view is used whatever the setting says. */
  narrow = false;
  readonly x: CompareExtra;
  private modelCache: CachedDiff | null = null;
  private folderCache: { l: XProject | null; r: XProject | null; key: string; result: { entries: FolderEntry[]; stats: FolderStats } } | null = null;
  private entryModels = new Map<string, CachedDiff>();
  private abort: AbortController | null = null;

  constructor(private changed: () => void, React: { createRef: () => { current: any } }) {
    this.prefs = loadPrefs('compare', DEFAULTS);
    this.x = new CompareExtra(this);
    this.lp = new ProjectState(() => this.changed(), React);
    this.rp = new ProjectState(() => this.changed(), React);
    this.leftInput = React.createRef();
    this.rightInput = React.createRef();
    if (!this.fromHandoff()) this.example();
  }

  changedNow(): void {
    this.changed();
  }

  setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
    this.prefs = { ...this.prefs, [k]: v };
    savePrefs('compare', this.prefs);
    this.changed();
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.active = 0;
    if (m === 'folders' && !this.lp.project) this.loadFolderExample();
    this.changed();
  }

  private inputsChanged(): void {
    this.accepted.clear();
    this.active = 0;
    this.aiText = '';
    this.aiKind = '';
    if (this.x) { this.x.reset(); this.x.remember(); }
  }

  /** How lines are compared, from the preferences. */
  diffOptions(): DiffOptions {
    return { ignoreWs: this.prefs.ignoreWs, ignoreCase: this.prefs.ignoreCase, ignoreComments: this.prefs.ignoreComments, ignoreImports: this.prefs.ignoreImports };
  }

  /** The view in use: unified under 700 px. */
  viewMode(): 'split' | 'unified' {
    return this.narrow ? 'unified' : this.prefs.view;
  }

  /** Copies one side's text. */
  copySide(side: 'left' | 'right'): void {
    this.copy(side === 'left' ? this.left : this.right, `Copied the ${side} side`);
  }

  setSide(side: 'left' | 'right', text: string, name?: string, size?: number): void {
    if (side === 'left') { this.left = text; if (name != null) this.leftName = name; this.leftSize = size ?? text.length; }
    else { this.right = text; if (name != null) this.rightName = name; this.rightSize = size ?? text.length; }
    this.inputsChanged();
    this.changed();
  }

  /** Before/after of the sample project's orders route, so the page opens on a real diff. */
  example(): void {
    const before = sampleProject().files.find((f) => f.path === 'server/routes/orders.ts');
    const after = patchedSample().files.find((f) => f.path === 'server/routes/orders.ts');
    this.left = before ? before.text : '';
    this.right = after ? after.text : '';
    this.leftName = 'orders.ts (before)';
    this.rightName = 'orders.ts (after review)';
    this.leftSize = this.left.length;
    this.rightSize = this.right.length;
    this.inputsChanged();
    this.changed();
  }

  /**
   * Opens on a before/after pair handed over by another tool (CodeWhisper's "Compare with my code"), when one was
   * left in localStorage in the last 10 minutes. The hand-off is removed once read. Returns false when there is none.
   */
  fromHandoff(): boolean {
    try {
      const h = JSON.parse(localStorage.getItem(COMPARE_HANDOFF_KEY) || 'null');
      localStorage.removeItem(COMPARE_HANDOFF_KEY);
      if (!h || typeof h.left !== 'string' || typeof h.right !== 'string' || Date.now() - (h.at || 0) > 10 * 60 * 1000) return false;
      this.mode = 'text';
      this.left = h.left;
      this.right = h.right;
      this.leftName = String(h.leftName || 'Before');
      this.rightName = String(h.rightName || 'After');
      this.leftSize = this.left.length;
      this.rightSize = this.right.length;
      this.inputsChanged();
      return true;
    } catch {
      return false;
    }
  }

  swap(): void {
    [this.left, this.right] = [this.right, this.left];
    [this.leftName, this.rightName] = [this.rightName, this.leftName];
    [this.leftSize, this.rightSize] = [this.rightSize, this.leftSize];
    if (this.mode === 'folders') {
      const l = this.lp.project;
      const r = this.rp.project;
      if (l && r) { this.lp.setProject(r, false, false); this.rp.setProject(l, false, false); }
    }
    this.inputsChanged();
    this.changed();
  }

  loadFolderExample(): void {
    this.lp.setProject(sampleProject(), false, false);
    const after = patchedSample();
    this.rp.setProject({ ...after, name: after.name.replace(/\(sample\)/, '(reviewed)') }, false, false);
    this.openPath = '';
    this.inputsChanged();
    this.changed();
  }

  /** A picked file: text with its encoding, or a binary / image file (extra.ts readFile). */
  async readInto(side: 'left' | 'right', ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (!file) return;
    await this.x.readFile(side, file);
    input.value = '';
  }

  async onDrop(side: 'left' | 'right', ev: DragEvent): Promise<void> {
    ev.preventDefault();
    this.dragSide = '';
    const files = ev.dataTransfer ? Array.from(ev.dataTransfer.files) : [];
    if (files.length >= 2 && side === 'left') {
      // Two files dropped on the left zone: compare them directly.
      await this.x.readFile('left', files[0]);
      await this.x.readFile('right', files[1]);
      return;
    }
    if (files[0]) await this.x.readFile(side, files[0]);
    else this.changed();
  }

  /* ───────────── the diff ───────────── */

  /** What is being compared right now. */
  current(): { before: string; after: string; name: string; entry?: FolderEntry } {
    if (this.mode !== 'folders') return { before: this.left, after: this.right, name: this.rightName.replace(/\s+\(.*\)$/, '') };
    const { entries } = this.folder();
    const e = entries.find((x) => x.path === this.openPath) || entries.find((x) => x.status !== 'unchanged') || entries[0];
    return e ? { before: e.before || '', after: e.after || '', name: e.path, entry: e } : { before: '', after: '', name: '' };
  }

  model(): DiffModel {
    const { name, before, after } = this.current();
    const o = this.diffOptions();
    const key = `${JSON.stringify(o)}|${name}`;
    const hit = this.modelCache;
    if (hit && hit.key === key && hit.before === before && hit.after === after) return hit.model;

    // Hunk numbers belong to one comparison. A filter can reuse an approved
    // number for a different edit even when both inputs are unchanged.
    if (hit) {
      this.accepted.clear();
      this.active = 0;
    }
    const lines = before.length + after.length > 400_000 ? before.split('\n').length + after.split('\n').length : 0;
    this.computing = lines > 20_000;
    const model = this.computing ? diffModel('', '', o) : diffModel(before, after, o);
    const entry = { key, before, after, model };
    this.modelCache = entry;
    if (this.computing) {
      diffModelAsync(before, after, o).then((result) => {
        // Even if the user switched back to the same inputs, only the
        // current request owns the visible diff and the busy indicator.
        if (this.modelCache !== entry) return;
        entry.model = result;
        this.computing = false;
        this.changed();
      });
    }
    return model;
  }

  /** The model of one folder entry (reports and impact; cached per entry). */
  modelFor(e: FolderEntry): DiffModel {
    const o = this.diffOptions();
    const key = JSON.stringify(o);
    const before = e.before || '';
    const after = e.after || '';
    const hit = this.entryModels.get(e.path);
    if (hit && hit.key === key && hit.before === before && hit.after === after) return hit.model;
    const model = diffModel(before, after, o);
    this.entryModels.set(e.path, { key, before, after, model });
    return model;
  }

  /**
   * The folder comparison, cached per pair and options. Big pairs (over 400 files) compare in slices: the first call
   * starts the work and returns an empty result while the progress line shows; the page re-renders when it is done.
   */
  folder(): { entries: FolderEntry[]; stats: FolderStats } {
    const l = this.lp.project;
    const r = this.rp.project;
    const key = `${this.prefs.ignore}|${JSON.stringify(this.diffOptions())}|${this.prefs.renames}`;
    const c = this.folderCache;
    if (!c || c.l !== l || c.r !== r || c.key !== key) {
      const empty = { entries: [] as FolderEntry[], stats: { total: 0, added: 0, removed: 0, modified: 0, renamed: 0, unchanged: 0, sizeL: 0, sizeR: 0, changedPct: 0, add: 0, del: 0 } };
      if (l && r && l.files.length + r.files.length > ASYNC_FOLDERS * 2) {
        this.folderCache = { l, r, key, result: empty };
        this.entryModels.clear();
        this.x.compareFolders(l, r, (res) => { if (this.folderCache && this.folderCache.l === l && this.folderCache.r === r) { this.folderCache = { l, r, key, result: res }; this.changed(); } });
      } else {
        this.folderCache = { l, r, key, result: compareFolders(l ? l.files : [], r ? r.files : [], { ...this.prefs }) };
        this.entryModels.clear();
      }
    }
    return (this.folderCache as { result: { entries: FolderEntry[]; stats: FolderStats } }).result;
  }

  openFile(path: string): void {
    this.openPath = path;
    this.inputsChanged();
    this.changed();
  }

  go(delta: number): void {
    const n = this.model().hunks.length;
    if (!n) return;
    this.active = (this.active + delta + n) % n;
    this.onJump?.(this.active);
    this.changed();
  }

  jump(id: number): void {
    this.active = id;
    this.onJump?.(id);
    this.changed();
  }

  toggleAccept(id: number): void {
    if (this.accepted.has(id)) this.accepted.delete(id);
    else this.accepted.add(id);
    this.active = id;
    this.changed();
  }

  setAll(on: boolean): void {
    this.accepted = new Set(on ? this.model().hunks.map((h) => h.id) : []);
    this.changed();
  }

  merged(): string {
    return merge(this.model(), this.accepted);
  }

  /** Writes the right side's line, from the inline editor (extra.ts commitEdit). */
  setRight(text: string): void {
    this.setSide('right', text);
  }

  /* ───────────── outputs ───────────── */

  /** Every changed file with its before / after text, for reports. */
  private changedFiles(): ReportFile[] {
    if (this.mode !== 'folders') return [{ path: this.current().name || 'file', status: 'modified', before: this.left, after: this.right }];
    return this.folder().entries.filter((e) => e.status !== 'unchanged').map((e) => ({ path: e.oldPath && e.status === 'renamed' ? `${e.oldPath} → ${e.path}` : e.path, status: e.status, before: e.before || '', after: e.after || '' }));
  }

  patch(): string {
    if (this.mode !== 'folders') return toPatch([{ path: this.current().name || 'file', before: this.left, after: this.right }]);
    return toPatch(this.folder().entries.filter((e) => e.status !== 'unchanged'));
  }

  /** "left → right" for reports and exports. */
  title(): string {
    if (this.mode === 'folders') return `${this.lp.project ? this.lp.project.name : 'left'} → ${this.rp.project ? this.rp.project.name : 'right'}`;
    return `${this.leftName} → ${this.rightName}`;
  }

  exportMarkdown(): void {
    downloadText('compare-report.md', markdownReport(this.title(), this.changedFiles(), this.prefs.ignoreWs, this.mode === 'folders' ? this.folder().stats : undefined, this.aiText), 'text/markdown');
    this.closeExport();
  }

  exportHtml(): void {
    downloadBlob('compare-report.html', new Blob([htmlReport(this.title(), this.changedFiles(), this.prefs.ignoreWs, this.mode === 'folders' ? this.folder().entries : undefined)], { type: 'text/html' }));
    this.closeExport();
  }

  exportJson(): void {
    const { entries, stats } = this.folder();
    const out = { left: this.lp.project?.name, right: this.rp.project?.name, generated: new Date().toISOString(), stats, files: entries.map((e) => ({ path: e.path, oldPath: e.oldPath, status: e.status, add: e.add, del: e.del, sizeL: e.sizeL, sizeR: e.sizeR, similarity: Math.round(e.similarity * 100) / 100 })) };
    downloadText('folder-compare.json', JSON.stringify(out, null, 2), 'application/json');
    this.closeExport();
  }

  downloadPatch(): void {
    downloadText('changes.patch', this.patch(), 'text/x-diff');
    this.closeExport();
  }

  downloadMerged(): void {
    const name = (this.mode === 'folders' ? this.current().name.split('/').pop() : this.rightName.replace(/\s+\(.*\)$/, '')) || 'merged.txt';
    downloadText(name.replace(/(\.\w+)?$/, '.merged$1'), this.merged());
  }

  private closeExport(): void {
    this.exportOpen = false;
    this.changed();
  }

  toast(t: string): void {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.changed(); } }, 1800);
  }

  async copy(text: string, done: string): Promise<void> {
    this.toast((await copyText(text)) ? done : 'Clipboard blocked; use Download');
  }

  /* ───────────── AI ───────────── */

  stopAi(): void {
    this.abort?.abort();
  }

  async runAi(kind: AiKind, hunkId?: number): Promise<void> {
    if (this.aiBusy) return;
    let prompt = this.patch();
    let system: string;
    let maxTokens: number;
    if (kind === 'hunk') {
      const m = this.model();
      const h = m.hunks.find((x) => x.id === hunkId);
      const e = m.entries.find((x) => x.kind === 'chg' && x.id === hunkId);
      if (!h || !e || e.kind !== 'chg') return;
      prompt = `File: ${this.current().name}\n@@ -${h.aStart},${h.del} +${h.bStart},${h.add} @@\n${e.dels.map((i) => '-' + m.A[i]).join('\n')}\n${e.adds.map((i) => '+' + m.B[i]).join('\n')}`;
      system = 'Explain this single change in 2 to 4 sentences: what it does and why it was probably made. Then add one line starting with "Watch out:" if it carries a risk. Plain Markdown, no headings.';
      maxTokens = 500;
      this.aiTitle = `Hunk ${h.id + 1} · lines ${h.bStart}–${h.bStart + Math.max(0, h.add - 1)}`;
    } else {
      const a = AI_ACTIONS.find((x) => x.id === kind) || AI_ACTIONS[0];
      system = a.system;
      if (kind === 'commit' && !this.prefs.conventional) system = 'Write a commit message for this diff: a short imperative subject line of at most 72 characters, a blank line, then 2 to 5 body lines that explain what changed and why, wrapped at 72 characters. Output only the message inside one ```text fence.';
      if (kind === 'pr' && this.prefs.prTemplate.trim()) system = `Write a pull request description for this diff by filling in this template exactly (keep its headings and order; replace the guidance with content; only describe what the diff shows):\n\n${this.prefs.prTemplate.trim()}`;
      maxTokens = a.maxTokens;
      this.aiTitle = a.label;
    }
    if (!prompt.trim()) { this.toast('Nothing to explain: the two sides are identical.'); return; }
    this.aiKind = kind;
    this.aiText = '';
    this.aiBusy = true;
    this.error = '';
    this.notConnected = false;
    this.status = 'Reading the diff…';
    this.abort = new AbortController();
    this.changed();
    try {
      await askStream({ system, prompt: prompt.slice(0, 60_000), maxTokens, signal: this.abort.signal, onDelta: (t) => { this.aiText = t; this.status = ''; this.changed(); }, onRetry: (m) => { this.status = m; this.changed(); } });
    } catch (e) {
      const msg = String((e && (e as Error).message) || e);
      if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.notConnected = true;
      else if (!/stopped|aborted/i.test(msg)) this.error = msg;
    } finally {
      this.aiBusy = false;
      this.status = '';
      this.abort = null;
      this.changed();
    }
  }
}
