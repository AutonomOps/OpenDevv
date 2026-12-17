/**
 * opendevv/harness/memory.ts
 *
 * Project memory: goals, decisions, conventions, files and outcomes, stored per workspace in localStorage and
 * mirrored to ~/.opendevv/projects/<workspace hash>/memory.json by the native host.
 *
 * Rows learned from runs start as suggestions (`suggested: true`) until the user keeps, edits or dismisses them on the
 * Memory page. Recall ranks rows with BM25 and kind weights (recall.ts). Over the 200-row cap, auto-learned file and
 * outcome rows are evicted first and kept notes, conventions and decisions last.
 */
import { rankMemories } from './recall';

/* ───────────── memory ───────────── */
/** @typedef {{ id: string, kind: 'goal'|'decision'|'convention'|'file'|'outcome'|'note'|'lesson', text: string, at: number, uses: number, source: string, suggested?: boolean }} MemoryItem */
export const MEMORY_KINDS = {
  goal: 'Goal',
  decision: 'Decision',
  convention: 'Convention',
  file: 'Files',
  outcome: 'Outcome',
  note: 'Note',
  // A verify failure that a later round fixed: the command, the error signature and the fix (verify/run.ts).
  lesson: 'Lesson',
};

// A previous version or interrupted import may have left valid JSON with
// unusable rows. Keep the first occurrence of each note, preferring local
// edits to older copies returned by another window.
function readNotes(value: unknown, seen = new Set<string>()) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => {
    if (typeof item?.id !== 'string' || !item.id || seen.has(item.id)) return false;
    if (typeof item.text !== 'string' || !item.text.trim()) return false;
    seen.add(item.id);
    return true;
  });
}

// Rows saved before suggestions existed. A learned row the user never kept becomes a suggestion; rows the user added
// keep their exact shape. `suggested: false` marks a kept row, so this runs once per row. Returns true on a change.
function migrate(item: any) {
  let changed = false;
  if (item.suggested === undefined && item.source === 'run') {
    item.suggested = true;
    changed = true;
  }
  if (typeof item.uses !== 'number' || !Number.isFinite(item.uses)) {
    item.uses = 0;
    changed = true;
  }
  if (typeof item.at !== 'number' || !Number.isFinite(item.at)) {
    item.at = 0;
    changed = true;
  }
  return changed;
}

const LIMIT = 200;
const PROTECTED = new Set(['note', 'convention', 'decision', 'lesson']);

// Higher tiers survive longer: kept notes, conventions and decisions; then kept goals and suggested protected rows;
// then suggested goals and kept file or outcome rows; then suggested file and outcome rows.
function tier(m: any) {
  if (PROTECTED.has(m.kind)) return m.suggested ? 2 : 3;
  if (m.kind === 'goal') return m.suggested ? 1 : 2;
  return m.suggested ? 0 : 1;
}

/** The `cap` rows to keep, in their original order: highest tier first, then the newest, then the most used. */
export function retain<T extends { at: number; uses?: number }>(items: T[], cap = LIMIT): T[] {
  if (items.length <= cap) return items;
  const ranked = [...items].sort((a, b) => tier(b) - tier(a) || b.at - a.at || (b.uses || 0) - (a.uses || 0));
  const keep = new Set(ranked.slice(0, cap));
  return items.filter((m) => keep.has(m));
}

// Notes are one line of at most 280 characters.
const clean = (text: unknown) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);

export class Memory {
  declare project: string;
  declare key: string;
  declare items: any;
  declare native: any;
  declare where: string;

  /** @param {string} project stable project key (workspace id) */
  constructor(project?: any) {
    this.project = project;
    this.key = 'opendevv.memory.' + project;
    /** @type {MemoryItem[]} */ this.items = [];
    try {
      this.items = readNotes(JSON.parse(localStorage.getItem(this.key) || '[]'));
    } catch {
      this.items = [];
    }
    // Save a migrated copy once, locally; the disk mirror follows on the next change.
    if (this.items.filter(migrate).length) this.save(false);
    this.native = (typeof window !== 'undefined' && window.opendevvNative && window.opendevvNative.opendevv) || null;
    this.where = this.native ? '~/.opendevv/projects/' : 'this browser (localStorage)';
  }
  /** Desktop: merge what is on disk (other windows, earlier installs) into the local copy. */
  async hydrate() {
    if (!this.native) return;
    try {
      const disk = await this.native.load(this.project, 'memory');
      if (Array.isArray(disk)) {
        const have = new Set<string>(this.items.map((m: any) => m.id));
        for (const item of readNotes(disk, have)) {
          migrate(item);
          this.items.push(item);
        }
        this.save(false);
      }
      // The host hashes workspace IDs. Resolve the display path only after merging the data.
      if (globalThis.crypto?.subtle) {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.project));
        const directory = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
        this.where = `~/.opendevv/projects/${directory}/memory.json`;
      }
    } catch {}
  }
  save(mirror = true) {
    // Over the cap, eviction weighs each row's kind and whether the user kept it (see retain).
    this.items = retain(this.items).sort((a: any, b: any) => b.at - a.at);
    try {
      localStorage.setItem(this.key, JSON.stringify(this.items));
    } catch {}
    if (mirror && this.native) this.native.save(this.project, 'memory', this.items).catch(() => {});
  }
  add(kind?: any, text?: any, source = 'you') {
    const t = clean(text);
    if (!t) return null;
    const norm = t.toLowerCase();
    const dup = this.items.find((m: any) => m.text.toLowerCase() === norm);
    if (dup) {
      dup.at = Date.now();
      // Writing a suggestion's text yourself keeps it.
      if (source !== 'run' && dup.suggested) dup.suggested = false;
      this.save();
      return dup;
    }
    const item: any = { id: 'm_' + Math.random().toString(36).slice(2, 9), kind, text: t, at: Date.now(), uses: 0, source };
    // Learned rows wait for the user's review on the Memory page.
    if (source === 'run') item.suggested = true;
    this.items.unshift(item);
    this.save();
    return item;
  }
  /** Keeps a suggested row: it stops being a suggestion and gains the eviction protection of its kind. */
  keep(id?: any) {
    const item = this.items.find((m: any) => m.id === id);
    if (!item || !item.suggested) return null;
    item.suggested = false;
    this.save();
    return item;
  }
  /** Dismisses a suggested row. A later run may suggest it again. */
  dismiss(id?: any) {
    this.remove(id);
  }
  /**
   * Edits a row in place; editing keeps a suggestion. Empty text changes nothing. When the new text matches another
   * row, that row is folded into this one.
   */
  update(id?: any, text?: any, kind?: any) {
    const item = this.items.find((m: any) => m.id === id);
    const t = clean(text);
    if (!item || !t) return null;
    const norm = t.toLowerCase();
    const dup = this.items.find((m: any) => m !== item && m.text.toLowerCase() === norm);
    if (dup) {
      item.uses = (item.uses || 0) + (dup.uses || 0);
      this.items = this.items.filter((m: any) => m !== dup);
    }
    item.text = t;
    if (kind && kind in MEMORY_KINDS) item.kind = kind;
    if (item.suggested) item.suggested = false;
    this.save();
    return item;
  }
  remove(id?: any) {
    this.items = this.items.filter((m: any) => m.id !== id);
    this.save();
  }
  clear() {
    this.items = [];
    this.save();
  }
  /** The k rows that best match the request by BM25 and kind, newest first on ties; conventions always qualify. */
  recall(text?: any, k = 5) {
    const scored = rankMemories(this.items, text, k);
    scored.forEach((m: any) => {
      m.uses = (m.uses || 0) + 1;
    });
    if (scored.length) this.save();
    return scored;
  }
  /** What a finished run teaches the project. No model call: brief, changed files and the verdict are already known. */
  learn({ brief, files = [], verdict, prompt }: any) {
    const out = [];
    if (brief && brief.title) out.push(this.add('goal', `${brief.title}: ${brief.goal || prompt}`, 'run'));
    if (brief && brief.stack) out.push(this.add('convention', `Stack: ${brief.stack}`, 'run'));
    if (files.length)
      out.push(
        this.add(
          'file',
          `${files.slice(0, 6).join(', ')}${files.length > 6 ? ` and ${files.length - 6} more` : ''} changed for "${(brief && brief.title) || String(prompt).slice(0, 40)}"`,
          'run',
        ),
      );
    if (verdict)
      out.push(this.add('outcome', `${(brief && brief.title) || 'Last task'}: evaluator verdict ${verdict}`, 'run'));
    return out.filter(Boolean);
  }
}
