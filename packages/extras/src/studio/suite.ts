/**
 * extras/studio/suite.ts
 *
 * Blueprint AI's "Complete suite" as a real pipeline instead of one long answer: every document type is written in
 * turn (PRD first), each one streamed into its own tab, and every later document is given the PRD so names, scope
 * and numbers stay consistent across the set. The set can be stopped at any point, opened document by document,
 * and downloaded as one Markdown file or as a .zip with a file per document.
 */
import { askStream } from '../stream';
import { zipFiles } from '../zip';
import { downloadBlob } from '../exporters';
import { filesBlock, type StudioConfig, type StudioFile } from './types';

export type SuiteStatus = 'queued' | 'writing' | 'done' | 'failed' | 'stopped';

export interface SuiteDoc {
  id: string;
  label: string;
  status: SuiteStatus;
  text: string;
  ms: number;
  error: string;
  /** The text before the last rewrite or refine (for Compare). */
  prev?: string;
}

/** In-memory versions retain document IDs, errors, edits and the selected tab. */
export interface SuiteReader {
  docs: SuiteDoc[];
  active: string;
}

/** The streaming call the suite uses; injectable so the runner can be tested without a model (selftest). */
export type SuiteAsk = (o: { system: string; prompt: string; maxTokens: number; signal: AbortSignal; onDelta: (text: string) => void }) => Promise<{ text: string }>;

export interface SuiteRunOptions {
  /** Write two documents at a time after the first (paid routes; the first is always written alone). */
  parallel?: boolean;
  /** Keep documents that are already done (resume after a reload). */
  resume?: boolean;
  ask?: SuiteAsk;
  /** Called after every finished or failed document, with a snapshot to store (resume after a reload). */
  onSave?: (docs: SuiteDoc[]) => void;
}

/** Characters a document usually reaches; drives the progress ring while it is being written. */
export const EXPECTED_CHARS = 9_000;

/** How much of the PRD later documents receive (characters). Enough for scope and numbers, cheap on tokens. */
const PRD_CONTEXT = 9_000;

/**
 * Splits a saved combined suite (see Suite.combined: "# Label" sections joined by "---" rules) back into documents,
 * so a suite restored from Recent opens in the reader again. Ids come from the labels.
 */
export function splitSuite(md: string): { id: string; label: string; text: string }[] {
  return String(md || '')
    .split(/\n\n---\n\n(?=# )/)
    .map((part) => {
      const m = part.match(/^# ([^\n]+)\n+([\s\S]*)$/);
      if (!m) return null;
      const label = m[1].trim();
      return { id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'doc', label, text: m[2].trim() };
    })
    .filter((d): d is { id: string; label: string; text: string } => !!d && !!d.text);
}

export class Suite {
  docs: SuiteDoc[] = [];
  /** Id of the document shown in the reader. */
  active = '';
  running = false;
  startedAt = 0;
  finishedAt = 0;
  /** True once the user picks a document while the suite runs; the reader then stops following the writer. */
  private pinned = false;
  private ctl: AbortController | null = null;
  private askFn: SuiteAsk = (o) => askStream(o);
  private onSave: ((docs: SuiteDoc[]) => void) | null = null;

  constructor(private changed: () => void) {}

  get done(): number {
    return this.docs.filter((d) => d.status === 'done').length;
  }

  get current(): SuiteDoc | undefined {
    return this.docs.find((d) => d.id === this.active) || this.docs[0];
  }

  select(id: string): void {
    this.active = id;
    if (this.running) this.pinned = true;
    this.changed();
  }

  stop(): void {
    this.ctl?.abort();
  }

  /**
   * Writes every document in `steps` in order. `opts` are the tool's options (stage etc.); the option named
   * `docOption` is set to each step's id so the tool's own system prompt describes that document.
   * Resolves with the combined Markdown of the documents that finished.
   */
  async run(cfg: StudioConfig, input: string, files: StudioFile[], opts: Record<string, string>, docOption: string, steps: { id: string; label: string }[], o: SuiteRunOptions = {}): Promise<string> {
    if (this.running) return this.combined();
    if (o.ask) this.askFn = o.ask;
    // A resumed run must not share editable document objects with an older version.
    const kept = o.resume ? this.docs.map((d) => ({ ...d })) : [];
    this.docs = steps.map((s) => kept.find((d) => d.id === s.id && d.status === 'done') || { id: s.id, label: s.label, status: 'queued' as SuiteStatus, text: '', ms: 0, error: '' });
    // Edits to an older version must not overwrite the latest run's resume snapshot.
    const runDocs = this.docs;
    const { onSave } = o;
    this.onSave = onSave ? (docs) => { if (docs === runDocs) onSave(docs); } : null;
    this.active = steps[0] ? steps[0].id : '';
    this.running = true;
    this.pinned = false;
    this.startedAt = Date.now();
    this.finishedAt = 0;
    this.ctl = new AbortController();
    this.changed();
    try {
      // The first document (the PRD) is written alone: every later one is given it as context.
      const [first, ...rest] = this.docs;
      let go = !first || first.status === 'done' || (await this.writeDoc(first, cfg, input, files, opts, docOption));
      const todo = rest.filter((d) => d.status !== 'done');
      let next = 0;
      const worker = async () => {
        while (go && next < todo.length && !this.ctl!.signal.aborted) {
          const d = todo[next++];
          if (!(await this.writeDoc(d, cfg, input, files, opts, docOption))) go = false;
        }
      };
      if (go) await Promise.all(Array.from({ length: o.parallel ? 2 : 1 }, worker));
    } finally {
      for (const d of this.docs) if (d.status === 'queued' || d.status === 'writing') d.status = 'stopped';
      this.running = false;
      this.finishedAt = Date.now();
      this.ctl = null;
      const first = this.docs.find((d) => d.status === 'done');
      if (first && !this.docs.some((d) => d.id === this.active && d.text)) this.active = first.id;
      this.changed();
    }
    return this.combined();
  }

  /**
   * Writes one document. Every document after the first is given the first one (the PRD for Blueprint) so names,
   * scope and numbers stay consistent. Returns false when the suite should stop (Stop pressed).
   * A missing model connection is rethrown so the page can show its connect banner.
   */
  private async writeDoc(d: SuiteDoc, cfg: StudioConfig, input: string, files: StudioFile[], opts: Record<string, string>, docOption: string): Promise<boolean> {
    const signal = this.ctl!.signal;
    d.status = 'writing';
    d.error = '';
    if (!this.pinned) this.active = d.id;
    this.changed();
    const t0 = performance.now();
    let painted = 0;
    const first = this.docs[0];
    try {
      const context = first && first !== d && first.status === 'done' && first.text ? `\n\n<first_document title="${first.label}">\n${first.text.slice(0, PRD_CONTEXT)}\n</first_document>\nThe ${first.label} above was written first for this project. Keep its names, scope, users and numbers; do not contradict it.` : '';
      const docOpts = { ...opts, [docOption]: d.id };
      const r = await this.askFn({
        system: cfg.system(docOpts, 'generate'),
        prompt: cfg.prompt(input, files, docOpts, 'generate') + context,
        maxTokens: cfg.maxTokens || 6000,
        signal,
        onDelta: (text) => {
          d.text = text;
          const now = performance.now();
          if (now - painted > 60) { painted = now; this.changed(); }
        },
      });
      d.text = r.text;
      d.ms = Math.round(performance.now() - t0);
      d.status = 'done';
      if (this.onSave) this.onSave(this.docs);
      this.changed();
      return true;
    } catch (e) {
      if (signal.aborted) { d.status = 'stopped'; this.changed(); return false; }
      d.status = 'failed';
      d.error = String((e && (e as Error).message) || e);
      if (this.onSave) this.onSave(this.docs);
      this.changed();
      // A missing connection fails every document the same way: stop and let the page show the connect banner.
      if (e && ((e as any).notConnected || /not connected/i.test(d.error))) throw e;
      return true;
    }
  }

  /** Writes one document of an existing suite again (a failed or stopped one, or one to redo). */
  async rerun(id: string, cfg: StudioConfig, input: string, files: StudioFile[], opts: Record<string, string>, docOption: string): Promise<void> {
    const d = this.docs.find((x) => x.id === id);
    if (!d || this.running) return;
    this.running = true;
    this.pinned = true;
    this.active = id;
    this.ctl = new AbortController();
    try {
      await this.writeDoc(d, cfg, input, files, opts, docOption);
    } finally {
      if (d.status === 'writing') d.status = 'stopped';
      this.running = false;
      this.ctl = null;
      this.changed();
    }
  }

  /**
   * Rewrites one finished document with an instruction ("Shorter", "Add a risks table", …). The previous text is kept
   * as `prev` for Compare; the first document stays the shared context.
   */
  async refineDoc(id: string, instruction: string, cfg: StudioConfig, opts: Record<string, string>, docOption: string): Promise<void> {
    const d = this.docs.find((x) => x.id === id);
    if (!d || this.running || !d.text.trim()) return;
    this.running = true;
    this.pinned = true;
    this.active = id;
    this.ctl = new AbortController();
    const before = d.text;
    d.status = 'writing';
    this.changed();
    let painted = 0;
    try {
      const docOpts = { ...opts, [docOption]: d.id };
      const r = await this.askFn({
        system: cfg.system(docOpts, 'generate'),
        prompt: `Here is the current ${d.label}:\n\n<document>\n${before}\n</document>\n\nRewrite it: ${instruction}. Keep everything else that is right, keep the structure unless asked to change it, and return the whole document in Markdown.`,
        maxTokens: cfg.maxTokens || 6000,
        signal: this.ctl.signal,
        onDelta: (t) => { d.text = t; const now = performance.now(); if (now - painted > 60) { painted = now; this.changed(); } },
      });
      d.prev = before;
      d.text = r.text;
      d.status = 'done';
    } catch {
      d.text = before;
      d.status = 'done';
    } finally {
      this.running = false;
      this.ctl = null;
      if (this.onSave) this.onSave(this.docs);
      this.changed();
    }
  }

  /** Replaces a document's text (section rewrites, accepted comments); keeps the old text for Compare. */
  setText(id: string, text: string): void {
    const d = this.docs.find((x) => x.id === id);
    if (!d) return;
    d.prev = d.text;
    d.text = text;
    if (this.onSave) this.onSave(this.docs);
    this.changed();
  }

  /** Restores an unfinished suite (statuses kept) so run(…, { resume: true }) writes only what is missing. */
  restoreSnapshot(docs: { id: string; label: string; status: SuiteStatus; text: string }[]): void {
    this.docs = docs.map((d) => ({ id: d.id, label: d.label, status: d.status === 'done' ? 'done' : 'queued', text: d.status === 'done' ? d.text : '', ms: 0, error: '' }));
    this.active = (this.docs.find((d) => d.status === 'done') || this.docs[0] || { id: '' }).id;
    this.changed();
  }

  /** Every finished document under its own H1, in pipeline order. */
  combined(): string {
    return this.docs.filter((d) => d.text.trim()).map((d) => `# ${d.label}\n\n${d.text.trim()}`).join('\n\n---\n\n');
  }

  /** Downloads <prefix>-<date>.zip with one Markdown file per finished document plus the combined file. */
  downloadZip(prefix = 'blueprint'): void {
    const day = new Date().toISOString().slice(0, 10);
    const files = this.docs
      .filter((d) => d.text.trim())
      .map((d, i) => ({ path: `${prefix}/${String(i + 1).padStart(2, '0')}-${d.id}.md`, text: `# ${d.label}\n\n${d.text.trim()}\n` }));
    if (!files.length) return;
    files.push({ path: `${prefix}/00-complete-suite.md`, text: this.combined() + '\n' });
    downloadBlob(`${prefix}-${day}.zip`, zipFiles(files));
  }

  /** Restores a saved suite (from history) without running anything. */
  load(docs: { id: string; label: string; text: string }[]): void {
    this.showReader({
      docs: docs.map((d) => ({ id: d.id, label: d.label, status: 'done', text: d.text, ms: 0, error: '' })),
      active: docs[0]?.id || '',
    });
  }

  get reader(): SuiteReader {
    return { docs: this.docs, active: this.active };
  }

  showReader(reader?: SuiteReader): void {
    if (this.running) return;
    this.docs = reader?.docs || [];
    this.active = reader?.active || '';
    // Opening a version is not a new completion (which also clears resume data).
    this.startedAt = this.finishedAt = 0;
    this.changed();
  }

  clear(): void {
    this.showReader();
  }
}
