/**
 * opendevv/harness/memory.ts
 *
 * Project memory: goals, decisions, conventions, files and outcomes, stored per workspace in localStorage and
 * mirrored to ~/.opendevv/projects/<workspace hash>/memory.json by the native host.
 */
import { tokens } from './skills';

/* ───────────── memory ───────────── */
/** @typedef {{ id: string, kind: 'goal'|'decision'|'convention'|'file'|'outcome'|'note', text: string, at: number, uses: number, source: string }} MemoryItem */
export const MEMORY_KINDS = {
  goal: 'Goal',
  decision: 'Decision',
  convention: 'Convention',
  file: 'Files',
  outcome: 'Outcome',
  note: 'Note',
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
        for (const item of readNotes(disk, have)) this.items.push(item);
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
    this.items.sort((a: any, b: any) => b.at - a.at);
    this.items = this.items.slice(0, 200);
    try {
      localStorage.setItem(this.key, JSON.stringify(this.items));
    } catch {}
    if (mirror && this.native) this.native.save(this.project, 'memory', this.items).catch(() => {});
  }
  add(kind?: any, text?: any, source = 'you') {
    const t = String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 280);
    if (!t) return null;
    const norm = t.toLowerCase();
    const dup = this.items.find((m: any) => m.text.toLowerCase() === norm);
    if (dup) {
      dup.at = Date.now();
      this.save();
      return dup;
    }
    const item = { id: 'm_' + Math.random().toString(36).slice(2, 9), kind, text: t, at: Date.now(), uses: 0, source };
    this.items.unshift(item);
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
  /** Items whose words overlap the request, newest first on ties; conventions always come along. */
  recall(text?: any, k = 5) {
    const q = new Set(tokens(text));
    const scored = this.items
      .map((m: any) => {
        const w = tokens(m.text);
        let s = w.filter((x) => q.has(x)).length;
        if (m.kind === 'convention') s += 1.5;
        if (m.kind === 'decision') s += 0.5;
        return { m, s };
      })
      .filter((x: any) => x.s > 0)
      .sort((a: any, b: any) => b.s - a.s || b.m.at - a.m.at)
      .slice(0, k)
      .map((x: any) => x.m);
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
