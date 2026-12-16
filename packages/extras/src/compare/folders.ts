/**
 * extras/compare/folders.ts
 *
 * Folder comparison for File Compare: every path gets a status (added, removed, modified, renamed, unchanged) with
 * line counts and sizes. Renames are detected by pairing removed and added files of the same extension whose line
 * sets are at least 60 % alike (Dice coefficient), best pairs first. Ignore patterns use a small glob syntax:
 * "node_modules", "dist/", "*.log", "**\/*.min.js".
 */
import type { XFile } from '../files';
import { diffModel, type DiffOptions } from './hunks';

export type FileStatus = 'added' | 'removed' | 'modified' | 'renamed' | 'unchanged';

export interface FolderEntry {
  path: string;
  /** For renames: the path on the left. */
  oldPath?: string;
  status: FileStatus;
  before: string | null;
  after: string | null;
  add: number;
  del: number;
  sizeL: number;
  sizeR: number;
  similarity: number;
}

export interface FolderStats {
  total: number;
  added: number;
  removed: number;
  modified: number;
  renamed: number;
  unchanged: number;
  sizeL: number;
  sizeR: number;
  changedPct: number;
  add: number;
  del: number;
}

export const DEFAULT_IGNORE = 'node_modules, .git, dist/, build/, .next/, coverage/, *.log, .DS_Store';

/** Glob-lite patterns → one predicate over relative paths. */
export function ignoreMatcher(patterns: string): (path: string) => boolean {
  const res = patterns.split(/[,\n]/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const dirOnly = p.endsWith('/');
    const body = p.replace(/\/$/, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '(?:.*/)?');
    return p.includes('/') && !dirOnly ? new RegExp(`^${body}$`) : new RegExp(`(^|/)${body}${dirOnly ? '/' : '(/|$)'}`);
  });
  return (path) => res.some((re) => re.test(path));
}

const lineSet = (t: string) => new Set(t.split('\n').map((l) => l.trim()).filter((l) => l.length > 2));
function dice(a: string, b: string): number {
  const A = lineSet(a);
  const B = lineSet(b);
  if (!A.size && !B.size) return a === b ? 1 : 0;
  let same = 0;
  A.forEach((l) => { if (B.has(l)) same++; });
  return (2 * same) / (A.size + B.size || 1);
}
const ext = (p: string) => (p.includes('.') ? p.slice(p.lastIndexOf('.')) : '');

export interface FolderOptions extends DiffOptions {
  ignore: string;
  ignoreWs: boolean;
  renames: boolean;
}

/** Compares the paths both sides have, then pairs renames. Synchronous; compareFoldersAsync() reports progress. */
export function compareFolders(left: XFile[], right: XFile[], o: FolderOptions): { entries: FolderEntry[]; stats: FolderStats } {
  const st = startCompare(left, right, o);
  for (const p of st.paths) stepCompare(st, p, o);
  return finishCompare(st, o);
}

/**
 * The same comparison in slices of 40 paths with a pause between them, so the page stays responsive on big folders.
 * `onProgress(done, total)` after each slice; an aborted signal stops it (throws an Error named AbortError).
 */
export async function compareFoldersAsync(left: XFile[], right: XFile[], o: FolderOptions, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<{ entries: FolderEntry[]; stats: FolderStats }> {
  const st = startCompare(left, right, o);
  for (let i = 0; i < st.paths.length; i += 40) {
    if (signal && signal.aborted) { const e = new Error('Compare cancelled'); e.name = 'AbortError'; throw e; }
    st.paths.slice(i, i + 40).forEach((p) => stepCompare(st, p, o));
    onProgress(Math.min(i + 40, st.paths.length), st.paths.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return finishCompare(st, o);
}

interface CompareState { L: Map<string, XFile>; R: Map<string, XFile>; paths: string[]; entries: FolderEntry[]; removed: XFile[]; added: XFile[] }

function startCompare(left: XFile[], right: XFile[], o: FolderOptions): CompareState {
  const skip = ignoreMatcher(o.ignore);
  const L = new Map(left.filter((f) => !skip(f.path)).map((f) => [f.path, f]));
  const R = new Map(right.filter((f) => !skip(f.path)).map((f) => [f.path, f]));
  return { L, R, paths: [...new Set([...L.keys(), ...R.keys()])], entries: [], removed: [], added: [] };
}

const opts = (o: FolderOptions): DiffOptions => ({ ignoreWs: o.ignoreWs, ignoreCase: o.ignoreCase, ignoreComments: o.ignoreComments, ignoreImports: o.ignoreImports });

function stepCompare(st: CompareState, p: string, o: FolderOptions): void {
  const a = st.L.get(p);
  const b = st.R.get(p);
  if (a && b) {
    if (a.text === b.text || (o.ignoreWs && a.text.replace(/\s+/g, '') === b.text.replace(/\s+/g, ''))) st.entries.push({ path: p, status: 'unchanged', before: a.text, after: b.text, add: 0, del: 0, sizeL: a.size, sizeR: b.size, similarity: 1 });
    else {
      const m = diffModel(a.text, b.text, opts(o));
      st.entries.push({ path: p, status: m.add || m.del ? 'modified' : 'unchanged', before: a.text, after: b.text, add: m.add, del: m.del, sizeL: a.size, sizeR: b.size, similarity: m.similarity });
    }
  } else if (a) st.removed.push(a);
  else if (b) st.added.push(b);
}

function finishCompare(st: CompareState, o: FolderOptions): { entries: FolderEntry[]; stats: FolderStats } {
  const { entries, removed, added } = st;
  // Rename detection: best-scoring removed/added pairs with the same extension.
  const pairs: { a: XFile; b: XFile; s: number }[] = [];
  if (o.renames && removed.length && added.length && removed.length * added.length <= 40_000) {
    for (const a of removed) for (const b of added) if (ext(a.path) === ext(b.path)) { const s = dice(a.text, b.text); if (s >= 0.6) pairs.push({ a, b, s }); }
    pairs.sort((x, y) => y.s - x.s);
  }
  const usedA = new Set<string>();
  const usedB = new Set<string>();
  for (const pr of pairs) {
    if (usedA.has(pr.a.path) || usedB.has(pr.b.path)) continue;
    usedA.add(pr.a.path);
    usedB.add(pr.b.path);
    const m = diffModel(pr.a.text, pr.b.text, opts(o));
    entries.push({ path: pr.b.path, oldPath: pr.a.path, status: 'renamed', before: pr.a.text, after: pr.b.text, add: m.add, del: m.del, sizeL: pr.a.size, sizeR: pr.b.size, similarity: pr.s });
  }
  removed.filter((f) => !usedA.has(f.path)).forEach((f) => entries.push({ path: f.path, status: 'removed', before: f.text, after: null, add: 0, del: f.text.split('\n').length, sizeL: f.size, sizeR: 0, similarity: 0 }));
  added.filter((f) => !usedB.has(f.path)).forEach((f) => entries.push({ path: f.path, status: 'added', before: null, after: f.text, add: f.text.split('\n').length, del: 0, sizeL: 0, sizeR: f.size, similarity: 0 }));
  entries.sort((x, y) => x.path.localeCompare(y.path, undefined, { numeric: true }));
  const count = (s: FileStatus) => entries.filter((e) => e.status === s).length;
  const changed = entries.filter((e) => e.status !== 'unchanged').length;
  const stats: FolderStats = {
    total: entries.length, added: count('added'), removed: count('removed'), modified: count('modified'), renamed: count('renamed'), unchanged: count('unchanged'),
    sizeL: entries.reduce((n, e) => n + e.sizeL, 0), sizeR: entries.reduce((n, e) => n + e.sizeR, 0), changedPct: entries.length ? Math.round((changed / entries.length) * 100) : 0,
    add: entries.reduce((n, e) => n + e.add, 0), del: entries.reduce((n, e) => n + e.del, 0),
  };
  return { entries, stats };
}

export const fmtBytes = (n: number): string => (n >= 1_048_576 ? (n / 1_048_576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');

/** Binary files (left out of the text comparison) on either side, compared by size. */
export interface BinaryEntry { path: string; sizeL: number; sizeR: number; status: 'same size' | 'size changed' | 'added' | 'removed' }

export function compareBinaries(left: { path: string; reason: string; size?: number }[] = [], right: { path: string; reason: string; size?: number }[] = []): BinaryEntry[] {
  const L = new Map(left.filter((x) => x.reason === 'binary').map((x) => [x.path, x.size || 0]));
  const R = new Map(right.filter((x) => x.reason === 'binary').map((x) => [x.path, x.size || 0]));
  return [...new Set([...L.keys(), ...R.keys()])].sort().map((p) => {
    const a = L.get(p);
    const b = R.get(p);
    return { path: p, sizeL: a || 0, sizeR: b || 0, status: a == null ? 'added' : b == null ? 'removed' : a === b ? 'same size' : 'size changed' };
  });
}
