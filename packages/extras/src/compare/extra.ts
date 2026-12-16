/**
 * extras/compare/extra.ts
 *
 * CompareExtra: the File Compare features beyond the core diff (kept apart so controller.ts stays small).
 *   review      inline hunk explanations, a question thread per hunk, risk per hunk, moved blocks, "group by
 *               intent" (semantic diff), review findings linked to hunks, impact and tests from OpenDevv-Graph
 *   editing     fold expansion, inline edit of a right-side line with a live diff
 *   inputs      three-way merge and conflict markers, a pasted unified diff, JSON / YAML structure, binary and
 *               image files (hash, onion skin, pixel diff), encodings, GitHub refs and pull requests, history
 *   outputs     hunk as patch, SVG / PNG / PDF, merged result to AI Coding, a file on disk or the sandbox,
 *               findings to CodeHawk
 *   big inputs  folder compares in slices with progress and Cancel, windowed rows for long diffs
 */
import { askJSON, NotConnectedError } from '../ai';
import { downloadBlob } from '../exporters';
import { toFile, type XProject } from '../files';
import { ensureGraph } from '../../../graph/src/indexer';
import { projectWorkspace } from '../amplify/related';
import { askStream } from '../stream';
import { loadHistory, pushHistory, sendToAICoding, downloadText, openTool, type HistoryEntry } from '../state';
import { kv } from '../../../workspaces/src/kv';
import { loadCloud } from '../../../workspaces/src/sources';
import { hunkLines, hunkPatch, type DiffModel } from './hunks';
import { hunksForModel, IMAGE_EXT, moves, parseIntents, reviewRefs, riskOf, sha256, sniffBytes, type IntentGroup, type Move, type Risk } from './analysis';
import { merge3, parseConflicts, render, type Chunk, type Resolution } from './merge3';
import { parseStructured, parseUnifiedDiff, structuralDiff, type StructChange } from './structure';
import { diffPng, diffSvg, drawRows, imageDiff, pdfLines, textPdf } from './exportDiff';
import { compareFoldersAsync, type FolderEntry, type FolderStats } from './folders';
import { comparePr, compareRefs } from './remote';
import type { CompareController } from './controller';

export const CODEHAWK_HANDOFF_KEY = 'opendevv.codehawk.handoff';
type Saved = { mode: string; left: string; right: string; leftName: string; rightName: string };

export interface BinSide {
  name: string;
  size: number;
  hash: string;
  url: string;
  image: boolean;
}

export class CompareExtra {
  expanded = new Set<string>();
  editLine: number | null = null;
  editText = '';
  notes = new Map<number, string>();
  noteBusy: number | null = null;
  threads = new Map<number, { q: string; a: string }[]>();
  threadOpen: number | null = null;
  threadInput = '';
  groups: IntentGroup[] | null = null;
  groupBusy = false;
  groupSel: number | null = null;
  m3 = { base: '', mine: '', theirs: '', res: {} as Record<number, Resolution>, conflictText: '' };
  structOpen = false;
  remoteInput = '';
  remoteBusy = false;
  remoteNote = '';
  remoteProgress = '';
  folderBusy = false;
  folderProgress = '';
  patchOpen = false;
  patchText = '';
  bin: { left: BinSide | null; right: BinSide | null } = { left: null, right: null };
  imageView: 'side' | 'onion' | 'diff' = 'side';
  onion = 50;
  imgDiff: { pct: number; changed: number; url: string; sameSize: boolean } | null = null;
  enc = { left: '', right: '' };
  impact: { symbols: { name: string; file: string; callers: string[] }[]; tests: string[]; note: string } | null = null;
  impactBusy = false;
  historyOpen = false;
  scrollTop = 0;
  viewH = 640;
  private folderAbort: AbortController | null = null;
  private moveCache: { m: DiffModel; moves: Move[] } | null = null;
  private riskCache: { m: DiffModel; risk: Map<number, Risk> } | null = null;
  private historyTimer: ReturnType<typeof setTimeout> | 0 = 0;

  constructor(private c: CompareController) {}

  private changed(): void {
    this.c.changedNow();
  }

  /** Clears per-diff state when the inputs change. */
  reset(): void {
    this.expanded.clear();
    this.editLine = null;
    this.notes.clear();
    this.threads.clear();
    this.threadOpen = null;
    this.groups = null;
    this.groupSel = null;
    this.impact = null;
    this.scrollTop = 0;
  }

  /* ───────────── derived facts ───────────── */

  moves(m: DiffModel): Move[] {
    if (!this.moveCache || this.moveCache.m !== m) this.moveCache = { m, moves: moves(m) };
    return this.moveCache.moves;
  }

  risk(m: DiffModel): Map<number, Risk> {
    if (!this.riskCache || this.riskCache.m !== m) {
      const map = new Map<number, Risk>();
      m.hunks.forEach((h) => { const [d, a] = hunkLines(m, h.id); map.set(h.id, riskOf([...d, ...a])); });
      this.riskCache = { m, risk: map };
    }
    return this.riskCache.risk;
  }

  structure(): { format: string; changes: StructChange[] } | null {
    const cur = this.c.current();
    const a = parseStructured(cur.before, cur.name);
    const b = parseStructured(cur.after, cur.name);
    if (!a || !b) return null;
    return { format: a.format === b.format ? a.format : `${a.format} → ${b.format}`, changes: structuralDiff(a.data, b.data) };
  }

  /* ───────────── folds and inline edit ───────────── */

  expand(key: string): void {
    this.expanded.add(key);
    this.changed();
  }

  startEdit(line: number): void {
    const B = this.c.right.split('\n');
    if (this.c.mode !== 'text' || line < 1 || line > B.length) return;
    this.editLine = line;
    this.editText = B[line - 1].replace(/\r$/, '');
    this.changed();
  }

  /** Writes the edited line into the right side; the diff updates at once. */
  commitEdit(): void {
    if (this.editLine == null) return;
    const B = this.c.right.split('\n');
    const cr = B[this.editLine - 1].endsWith('\r') ? '\r' : '';
    B[this.editLine - 1] = this.editText + cr;
    this.editLine = null;
    this.c.setSide('right', B.join('\n'));
  }

  /* ───────────── AI per hunk ───────────── */

  private hunkText(m: DiffModel, id: number): string {
    const h = m.hunks[id];
    const [d, a] = hunkLines(m, id);
    return `File: ${this.c.current().name}\n@@ -${h.aStart},${h.del} +${h.bStart},${h.add} @@\n${d.map((l) => '-' + l).join('\n')}\n${a.map((l) => '+' + l).join('\n')}`;
  }

  /** Explains one hunk; the answer shows under its header. */
  async explain(id: number): Promise<void> {
    const m = this.c.model();
    if (!m.hunks[id] || this.noteBusy != null) return;
    this.noteBusy = id;
    this.notes.set(id, '');
    this.changed();
    try {
      await askStream({ system: 'Explain this single change in 2 to 4 sentences: what it does and why it was probably made. Then add one line starting with "Watch out:" if it carries a risk. Plain Markdown, no headings.', prompt: this.hunkText(m, id), maxTokens: 500, onDelta: (t) => { this.notes.set(id, t); this.changed(); } });
    } catch (e) {
      this.notes.set(id, e instanceof NotConnectedError ? 'No model is connected. Connect one in OpenDevv, or use test mode.' : 'Could not explain: ' + String((e as Error).message || e));
    } finally {
      this.noteBusy = null;
      this.changed();
    }
  }

  /** A question about one hunk, with the earlier questions as context. */
  async ask(id: number): Promise<void> {
    const q = this.threadInput.trim();
    const m = this.c.model();
    if (!q || !m.hunks[id]) return;
    const list = (this.threads.get(id) || []).concat([{ q, a: '' }]);
    this.threads.set(id, list);
    this.threadInput = '';
    this.changed();
    const history = list.slice(0, -1).map((t) => `Q: ${t.q}\nA: ${t.a}`).join('\n\n');
    try {
      await askStream({ system: 'You answer questions about one code change. Be concrete and brief (under 120 words). Refer to line numbers on the new side.', prompt: `${this.hunkText(m, id)}\n\n${history ? history + '\n\n' : ''}Q: ${q}`, maxTokens: 600, onDelta: (t) => { list[list.length - 1].a = t; this.changed(); } });
    } catch (e) {
      list[list.length - 1].a = e instanceof NotConnectedError ? 'No model is connected.' : 'Error: ' + String((e as Error).message || e);
    }
    this.changed();
  }

  /** Semantic diff: the model groups hunks by intent; picking a group highlights its hunks. */
  async groupByIntent(): Promise<void> {
    const m = this.c.model();
    if (this.groupBusy || m.hunks.length < 2) return void this.c.toast(m.hunks.length < 2 ? 'Grouping needs at least two hunks.' : 'Already grouping…');
    this.groupBusy = true;
    this.changed();
    try {
      const r = await askJSON({ system: 'Group the hunks of this diff by intent (for example "Validation", "Rename", "Bug fix: totals"). Every hunk belongs to exactly one group; use 2 to 6 groups.', shape: '{"groups":[{"intent":"short name","summary":"one sentence","hunks":[1,2]}]}', prompt: hunksForModel(m), maxTokens: 1200 });
      this.groups = parseIntents(r.data, m.hunks.length);
      if (!this.groups.length) this.c.toast('The model returned no groups. Try again.');
    } catch (e) {
      this.c.toast(e instanceof NotConnectedError ? 'Connect a model (or test mode) to group by intent.' : 'Grouping failed: ' + String((e as Error).message || e));
    } finally {
      this.groupBusy = false;
      this.changed();
    }
  }

  /** Review findings with file:line, matched to hunks (after "Review it"). */
  refs(): { label: string; line: number; hunk: number }[] {
    if (this.c.aiKind !== 'review' || !this.c.aiText) return [];
    return reviewRefs(this.c.aiText, this.c.model(), this.c.current().name);
  }

  /* ───────────── OpenDevv-Graph impact ───────────── */

  /** Functions touched by the change, their callers, and tests that cover the changed files (right-hand project). */
  async runImpact(): Promise<void> {
    const c = this.c;
    let project: XProject | null = c.mode === 'folders' ? c.rp.project : null;
    const changedFiles: { path: string; lines: number[] }[] = [];
    if (c.mode === 'folders' && project) {
      for (const e of c.folder().entries) {
        if (e.status === 'unchanged' || e.after == null) continue;
        const m = c.modelFor(e);
        changedFiles.push({ path: e.path, lines: m.entries.flatMap((x) => (x.kind === 'chg' ? x.adds.map((i) => i + 1).concat(x.adds.length ? [] : [m.hunks[x.id].bStart]) : [])) });
      }
    } else {
      const name = (c.current().name || 'file.ts').replace(/\s+/g, '');
      project = { name: 'compare', kind: 'files', files: [toFile(name, c.right)], skipped: 0 };
      const m = c.model();
      changedFiles.push({ path: name, lines: m.entries.flatMap((x) => (x.kind === 'chg' ? x.adds.map((i) => i + 1).concat(x.adds.length ? [] : [m.hunks[x.id].bStart]) : [])) });
    }
    if (!project) return;
    this.impactBusy = true;
    this.changed();
    try {
      const g = await ensureGraph(projectWorkspace(project));
      const symbols: { name: string; file: string; callers: string[] }[] = [];
      const tests = new Set<string>();
      for (const f of changedFiles) {
        const lines = new Set(f.lines);
        for (const e of g.out.get(f.path) || []) {
          if (e.type !== 'DEFINES') continue;
          const n = g.nodes.get(e.to);
          if (!n || !n.line) continue;
          let hit = false;
          for (let l = n.line; l <= (n.end || n.line); l++) if (lines.has(l)) { hit = true; break; }
          if (!hit) continue;
          const callers = [...new Set((g.inc.get(n.id) || []).filter((x) => x.type === 'CALLS').map((x) => { const from = g.nodes.get(x.from); return from ? `${from.name} (${from.file})` : x.from; }))].slice(0, 8);
          symbols.push({ name: n.name, file: f.path, callers });
          for (const t of g.inc.get(n.id) || []) if (t.type === 'TESTS') tests.add(g.nodes.get(t.from)?.file || t.from);
        }
        for (const t of g.inc.get(f.path) || []) if (t.type === 'TESTS') tests.add(t.from);
      }
      this.impact = { symbols: symbols.slice(0, 40), tests: [...tests].filter(Boolean).sort(), note: symbols.length ? '' : 'No functions or components were found in the changed lines.' };
    } catch (e) {
      this.impact = { symbols: [], tests: [], note: 'OpenDevv-Graph could not index this: ' + String((e as Error).message || e) };
    } finally {
      this.impactBusy = false;
      this.changed();
    }
  }

  /* ───────────── three-way merge ───────────── */

  merge3() {
    return merge3(this.m3.base, this.m3.mine, this.m3.theirs);
  }

  resolve(id: number, r: Resolution): void {
    this.m3.res = { ...this.m3.res, [id]: r };
    this.changed();
  }

  mergedThree(chunks: Chunk[]): string {
    return render(chunks, this.m3.res, false);
  }

  /** Text with conflict markers → mine / theirs (and base when written in diff3 style). */
  importConflicts(): void {
    const p = parseConflicts(this.m3.conflictText);
    if (!p) return void this.c.toast('No <<<<<<< conflict markers found in that text.');
    this.m3 = { ...this.m3, mine: p.mine, theirs: p.theirs, base: p.base ?? p.mine, res: {}, conflictText: '' };
    this.c.toast(`Read ${p.count} conflict${p.count === 1 ? '' : 's'}${p.base == null ? '. No base in the markers: mine is used as the base' : ''}`);
  }

  /* ───────────── pasted unified diff ───────────── */

  showPatch(): void {
    const files = parseUnifiedDiff(this.patchText);
    if (!files.length) return void this.c.toast('That does not look like a unified diff (lines starting with ---, +++ and @@).');
    const left: XProject = { name: 'Patch: before', kind: 'files', files: files.filter((f) => f.before).map((f) => toFile(f.oldPath || f.path, f.before)), skipped: 0 };
    const right: XProject = { name: 'Patch: after', kind: 'files', files: files.filter((f) => f.after).map((f) => toFile(f.path, f.after)), skipped: 0 };
    this.c.lp.setProject(left, false, false);
    this.c.rp.setProject(right, false, false);
    this.patchOpen = false;
    this.c.setMode('folders');
    this.c.toast(`${files.length} file${files.length === 1 ? '' : 's'} from the patch (only the lines in its hunks)`);
  }

  /* ───────────── binary and image files ───────────── */

  /** Reads a picked or dropped file: text (with its encoding) or binary (size, SHA-256, image preview). */
  async readFile(side: 'left' | 'right', f: File): Promise<void> {
    try {
      const buf = await f.arrayBuffer();
      const s = sniffBytes(buf);
      const image = IMAGE_EXT.test(f.name);
      if (s.binary || (image && !/\.svg$/i.test(f.name))) {
        this.bin[side] = { name: f.name, size: f.size, hash: await sha256(buf), url: image ? URL.createObjectURL(new Blob([buf], { type: f.type || 'image/png' })) : '', image };
        this.enc[side] = 'binary';
        this.imgDiff = null;
        this.c.setSide(side, '', f.name, f.size);
        return;
      }
      this.bin[side] = null;
      this.enc[side] = s.encoding;
      this.c.setSide(side, s.text, f.name, f.size);
    } catch (e) {
      this.c.toast(`Could not read ${f.name}: ${String((e as Error).message || e)}`);
    }
  }

  async runImageDiff(): Promise<void> {
    const { left, right } = this.bin;
    if (!left || !right || !left.url || !right.url) return;
    try {
      const r = await imageDiff(left.url, right.url);
      this.imgDiff = { pct: r.pct, changed: r.changed, url: r.url, sameSize: r.sameSize };
    } catch (e) {
      this.c.toast(String((e as Error).message || e));
    }
    this.changed();
  }

  /* ───────────── GitHub ───────────── */

  async loadRemote(kind: 'refs' | 'pr'): Promise<void> {
    if (this.remoteBusy) return;
    this.remoteBusy = true;
    this.remoteNote = '';
    this.remoteProgress = 'Asking GitHub…';
    this.changed();
    try {
      const r = await (kind === 'pr' ? comparePr : compareRefs)(this.remoteInput, (n, t) => { this.remoteProgress = `Fetched ${n} of ${t} files`; this.changed(); });
      this.c.lp.setProject(r.left, false, false);
      this.c.rp.setProject(r.right, false, false);
      this.remoteNote = r.note;
      this.c.setMode('folders');
    } catch (e) {
      this.remoteNote = String((e as Error).message || e);
    } finally {
      this.remoteBusy = false;
      this.remoteProgress = '';
      this.changed();
    }
  }

  /* ───────────── big folders ───────────── */

  /** Starts a sliced folder compare; the controller shows its result when done. */
  async compareFolders(l: XProject, r: XProject, done: (res: { entries: FolderEntry[]; stats: FolderStats }) => void): Promise<void> {
    if (this.folderBusy) return;
    this.folderBusy = true;
    this.folderAbort = new AbortController();
    this.folderProgress = 'Comparing…';
    this.changed();
    try {
      const res = await compareFoldersAsync(l.files, r.files, { ...this.c.prefs }, (n, t) => { this.folderProgress = `Compared ${n.toLocaleString()} of ${t.toLocaleString()} files`; this.changed(); }, this.folderAbort.signal);
      done(res);
    } catch (e) {
      if ((e as Error).name === 'AbortError') this.c.toast('Folder compare cancelled');
      else this.c.toast(String((e as Error).message || e));
      done({ entries: [], stats: { total: 0, added: 0, removed: 0, modified: 0, renamed: 0, unchanged: 0, sizeL: 0, sizeR: 0, changedPct: 0, add: 0, del: 0 } });
    } finally {
      this.folderBusy = false;
      this.folderProgress = '';
      this.folderAbort = null;
      this.changed();
    }
  }

  cancelFolders(): void {
    if (this.folderAbort) this.folderAbort.abort();
  }

  /* ───────────── outputs ───────────── */

  copyHunk(id: number): void {
    const m = this.c.model();
    this.c.copy(hunkPatch(m, id, this.c.current().name || 'file'), `Hunk ${id + 1} copied as a patch`);
  }

  async exportImage(kind: 'svg' | 'png'): Promise<void> {
    const m = this.c.model();
    const split = this.c.viewMode() === 'split';
    const rows = drawRows(m, split ? 'split' : 'unified', this.c.prefs.context, 4000);
    const title = `${this.c.title()} · +${m.add} −${m.del}`;
    if (kind === 'svg') downloadBlob('diff.svg', new Blob([diffSvg(rows, title, split)], { type: 'image/svg+xml' }));
    else downloadBlob('diff.png', await diffPng(rows, title, split));
    this.c.exportOpen = false;
    this.changed();
  }

  exportPdf(): void {
    const c = this.c;
    const files = c.mode === 'folders' ? c.folder().entries.filter((e) => e.status !== 'unchanged').slice(0, 60).map((e) => ({ path: e.path, status: e.status, model: c.modelFor(e) })) : [{ path: c.current().name || 'file', status: 'modified', model: c.model() }];
    const summary = [`${c.title()}`, `Generated ${new Date().toLocaleString()} by OpenDevv File Compare`, `${files.length} file${files.length === 1 ? '' : 's'} · +${files.reduce((n, f) => n + f.model.add, 0)} -${files.reduce((n, f) => n + f.model.del, 0)}`];
    if (c.aiText) summary.push('', 'AI notes:', ...c.aiText.split('\n').slice(0, 30));
    downloadBlob('compare-report.pdf', textPdf('File Compare report', pdfLines(files, summary)));
    c.exportOpen = false;
    this.changed();
  }

  sendMerged(): void {
    const name = this.c.current().name || 'file';
    sendToAICoding(`Here is the merged version of ${name} from File Compare. Review it and apply it to the project.\n\n\`\`\`\n${this.c.merged()}\n\`\`\``);
  }

  /** Saves the merged file with the browser's save dialog (choose the project folder to write it in place). */
  async saveMergedToDisk(): Promise<void> {
    const name = (this.c.current().name.split('/').pop() || 'merged.txt').replace(/\s+\(.*\)$/, '');
    const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }> };
    if (!w.showSaveFilePicker) { downloadText(name, this.c.merged()); return this.c.toast('This browser cannot write files directly, so the merged file was downloaded.'); }
    try {
      const h = await w.showSaveFilePicker({ suggestedName: name });
      const s = await h.createWritable();
      await s.write(this.c.merged());
      await s.close();
      this.c.toast('Saved the merged file');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.c.toast('Could not save: ' + String((e as Error).message || e));
    }
  }

  /** Writes the merged file into the OpenDevv sandbox (the AI Coding page's cloud workspace). */
  async saveMergedToSandbox(): Promise<void> {
    try {
      const list = ((await kv.get('workspaces')) || []) as { id: string; kind: string }[];
      const rec = list.find((x) => x.kind === 'cloud');
      if (!rec) return this.c.toast('There is no OpenDevv sandbox yet. Open AI Coding once to create it.');
      const ws = (await loadCloud(rec.id)) as { write?: (p: string, t: string) => Promise<void> } | null;
      if (!ws || !ws.write) return this.c.toast('The sandbox cannot be written from here.');
      const path = this.c.current().name.replace(/\s+\(.*\)$/, '') || 'merged.txt';
      await ws.write(path, this.c.merged());
      this.c.toast(`Saved ${path} in the sandbox`);
    } catch (e) {
      this.c.toast('Could not save to the sandbox: ' + String((e as Error).message || e));
    }
  }

  /** Opens CodeHawk on this change (its "pasted diff" source), with the AI review if there is one. */
  toCodeHawk(): void {
    localStorage.setItem(CODEHAWK_HANDOFF_KEY, JSON.stringify({ diff: this.c.patch(), review: this.c.aiKind === 'review' ? this.c.aiText : '', title: this.c.title(), at: Date.now() }));
    openTool('codehawk');
  }

  /* ───────────── history ───────────── */

  /** Keeps the inputs in Recent two seconds after they settle (text and files modes; both sides set). */
  remember(): void {
    clearTimeout(this.historyTimer as ReturnType<typeof setTimeout>);
    const c = this.c;
    if (c.mode === 'folders' || !c.left || !c.right || c.left.length + c.right.length > 400_000) return;
    this.historyTimer = setTimeout(() => {
      // Only the page's controller keeps history (the page sets onJump); self-tests and hidden controllers do not.
      if (!c.onJump) return;
      const last = loadHistory<Saved>('compare')[0];
      if (last && last.data.left === c.left && last.data.right === c.right) return;
      pushHistory<Saved>('compare', `${c.leftName} → ${c.rightName}`, { mode: c.mode, left: c.left, right: c.right, leftName: c.leftName, rightName: c.rightName }, 20);
    }, 2000);
  }

  history(): HistoryEntry<Saved>[] {
    return loadHistory<Saved>('compare').filter((h) => h && h.data && typeof h.data.left === 'string');
  }

  restore(h: HistoryEntry<Saved>): void {
    const c = this.c;
    c.mode = h.data.mode === 'files' ? 'files' : 'text';
    c.setSide('left', h.data.left, h.data.leftName);
    c.setSide('right', h.data.right, h.data.rightName);
    this.historyOpen = false;
    c.toast('Restored from ' + new Date(h.at).toLocaleString());
  }
}
