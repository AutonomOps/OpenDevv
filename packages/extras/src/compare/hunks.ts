/**
 * extras/compare/hunks.ts
 *
 * The diff model behind File Compare. diffModel() runs the Myers line diff once and groups changes into hunks. Options
 * compare lines ignoring whitespace, case, comments, import order or line endings (CRLF vs LF); comment-only lines and
 * imports both sides have are left out of the comparison ("hidden") but keep their original line numbers. Everything
 * else is derived from the model:
 *   rows()    display rows for side-by-side or unified view, with hunk headers, folded context and word-level
 *             highlights inside changed line pairs
 *   merge()   the merged file: the right side for accepted hunks, the left side for the rest
 *   paint()   syntax colours from syntax.ts combined with the word-diff segments of a line
 */
import { diffLines, myers } from '../../../workspaces/src/diff';
import { highlight, type TokenKind } from '../syntax';

export interface Segment {
  text: string;
  changed: boolean;
}

/** A run of equal lines or one change block (a hunk). */
type Entry = { kind: 'eq'; a: number; b: number } | { kind: 'chg'; id: number; dels: number[]; adds: number[] };

export interface Hunk {
  id: number;
  /** 1-based first line on each side (the line after, for pure insertions / deletions). */
  aStart: number;
  bStart: number;
  del: number;
  add: number;
}

export interface DiffModel {
  A: string[];
  B: string[];
  entries: Entry[];
  hunks: Hunk[];
  add: number;
  del: number;
  /** Share of lines both sides have in common, 0..1 (over the lines that take part in the comparison). */
  similarity: number;
  /** Lines left out of the comparison by Ignore comments / Ignore import order (both sides). */
  hidden: number;
  /** The left side's line ending, used when writing the merged file. */
  eol: '\n' | '\r\n';
  /** Lines that differ only by their line ending (CRLF vs LF), counted before they were made equal. */
  eolOnly: number;
}

/** How lines are compared. Display text is never changed (except CR at line ends, which is never shown). */
export interface DiffOptions {
  ignoreWs?: boolean;
  ignoreCase?: boolean;
  ignoreComments?: boolean;
  ignoreImports?: boolean;
}

/** Comment-only line: //, #, --, a one-line block comment, HTML comments, or a line inside a block comment. */
const COMMENT_ONLY = /^\s*(\/\/|#(?!include|define|if|endif|else|pragma|!)|--\s|\/\*.*\*\/\s*$|\/\*|\*(?!\*?\/\S)|\*\/|<!--.*-->\s*$)/;
/** Trailing comments after code: "x = 1 // note", "y = 2  # note". Strings are not parsed, so this stays conservative. */
const TRAILING = /\s+(\/\/[^'"`]*|#\s[^'"`]*)$/;
const IMPORT = /^\s*(import\s|from\s+[\w.]+\s+import\s|#include\s|using\s+[\w.]+;|require\(|const\s+\w+\s*=\s*require\(|use\s+[\w:\\]+;)/;

const words = (s: string) => s.split(/(\s+|[^\w\s])/).filter((x) => x !== '');

/** Word-level segments for an old/new pair of lines (LCS over words; whole-line fallback for very long lines). */
export function wordDiff(a: string, b: string): [Segment[], Segment[]] {
  const A = words(a);
  const B = words(b);
  if (A.length * B.length > 40_000) return [[{ text: a, changed: true }], [{ text: b, changed: true }]];
  const dp: number[][] = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const left: Segment[] = [];
  const right: Segment[] = [];
  const push = (arr: Segment[], text: string, changed: boolean) => {
    const last = arr[arr.length - 1];
    if (last && last.changed === changed) last.text += text;
    else arr.push({ text, changed });
  };
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { push(left, A[i], false); push(right, B[j], false); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push(left, A[i++], true);
    else push(right, B[j++], true);
  }
  while (i < A.length) push(left, A[i++], true);
  while (j < B.length) push(right, B[j++], true);
  return [left, right];
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The comparison key of one line under the options. */
export function lineKey(s: string, o: DiffOptions): string {
  let t = s;
  if (o.ignoreComments) t = t.replace(TRAILING, '').replace(/\/\*.*?\*\//g, '');
  if (o.ignoreWs) t = norm(t);
  if (o.ignoreCase) t = t.toLowerCase();
  return t;
}

export const isCommentOnly = (s: string) => COMMENT_ONLY.test(s);

export const run = (n: number, t: string) => Array.from({ length: n }, () => ({ t }));

/**
 * Line operations (' ', '-', '+') for two line arrays. Small middles use the Myers diff; big ones (over 6,000 lines
 * or 9M cells, where Myers gives up) use patience anchors: lines that occur once on each side, kept in order by a
 * longest increasing subsequence, with the gaps between them diffed recursively. So a 50,000-line file with a few
 * edits still gets precise hunks instead of "everything changed".
 */
export function lineOps(A: string[], B: string[]): { t: string }[] {
  if (!A.length) return run(B.length, '+');
  if (!B.length) return run(A.length, '-');
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const a = A.slice(pre, A.length - suf);
  const b = B.slice(pre, B.length - suf);
  let mid: { t: string }[];
  if (!a.length) mid = run(b.length, '+');
  else if (!b.length) mid = run(a.length, '-');
  else if (a.length + b.length <= 6000 && a.length * b.length <= 9e6) mid = diffLines(a.join('\n'), b.join('\n'));
  else mid = patience(a, b);
  return run(pre, ' ').concat(mid, run(suf, ' '));
}

export function patience(a: string[], b: string[]): { t: string }[] {
  const count = (L: string[]) => { const m = new Map<string, number>(); L.forEach((l, i) => m.set(l, m.has(l) ? -1 : i)); return m; };
  const ua = count(a);
  const ub = count(b);
  const pairs: [number, number][] = [];
  ua.forEach((i, line) => { const j = ub.get(line); if (i >= 0 && j != null && j >= 0) pairs.push([i, j]); });
  pairs.sort((x, y) => x[0] - y[0]);
  // Longest increasing subsequence on the right-hand positions (patience sorting).
  const tails: number[] = [];
  const prev = new Int32Array(pairs.length).fill(-1);
  const tailIdx: number[] = [];
  pairs.forEach((p, k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid] < p[1]) lo = mid + 1; else hi = mid; }
    tails[lo] = p[1];
    tailIdx[lo] = k;
    prev[k] = lo > 0 ? tailIdx[lo - 1] : -1;
  });
  if (!tails.length) return run(a.length, '-').concat(run(b.length, '+'));
  const anchors: [number, number][] = [];
  for (let k = tailIdx[tails.length - 1]; k >= 0; k = prev[k]) anchors.push(pairs[k]);
  anchors.reverse();
  let out: { t: string }[] = [];
  let pi = 0;
  let pj = 0;
  for (const [i, j] of anchors) {
    out = out.concat(lineOps(a.slice(pi, i), b.slice(pj, j)));
    out.push({ t: ' ' });
    pi = i + 1;
    pj = j + 1;
  }
  return out.concat(lineOps(a.slice(pi), b.slice(pj)));
}
export const isImport = (s: string) => IMPORT.test(s);

/** The lines both sides contribute to the comparison (keys under the options) and the facts the model keeps. */
function prepare(before: string, after: string, opts: boolean | DiffOptions) {
  const o: DiffOptions = typeof opts === 'boolean' ? { ignoreWs: opts } : opts;
  const rawA = before.split('\n');
  const rawB = after.split('\n');
  const crA = rawA.filter((l) => l.endsWith('\r')).length;
  const crB = rawB.filter((l) => l.endsWith('\r')).length;
  const A = rawA.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const B = rawB.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const eolOnly = crA !== crB ? Math.min(Math.abs(crA - crB), Math.min(A.length, B.length)) : 0;
  // Lines that take part in the comparison (all of them unless comments / shared imports are ignored).
  const importsA = o.ignoreImports ? new Set(A.filter(isImport).map((l) => norm(l))) : null;
  const importsB = o.ignoreImports ? new Set(B.filter(isImport).map((l) => norm(l))) : null;
  const keepOf = (L: string[], other: Set<string> | null) => {
    const keep: number[] = [];
    L.forEach((l, i) => {
      if (o.ignoreComments && isCommentOnly(l)) return;
      if (other && isImport(l) && other.has(norm(l))) return;
      keep.push(i);
    });
    return keep;
  };
  const kA = keepOf(A, importsB);
  const kB = keepOf(B, importsA);
  const plain = !o.ignoreWs && !o.ignoreCase && !o.ignoreComments && !o.ignoreImports;
  const same = plain && kA.length === A.length && kB.length === B.length;
  return { o, A, B, kA, kB, crA, eolOnly, left: same ? A : kA.map((i) => lineKey(A[i], o)), right: same ? B : kB.map((i) => lineKey(B[i], o)) };
}

/**
 * Builds the model. `opts` may be a boolean (ignore whitespace, the old signature) or DiffOptions. CR at line ends is
 * dropped from both sides, so CRLF and LF files compare by content; `eolOnly` counts the lines that differed only
 * by it. `precomputed` takes line operations computed elsewhere (the worker, see diffModelAsync).
 */
export function diffModel(before: string, after: string, opts: boolean | DiffOptions = false, precomputed?: { t: string }[]): DiffModel {
  const { A, B, kA, kB, crA, eolOnly, left, right } = prepare(before, after, opts);
  const ops: { t: string }[] = precomputed || lineOps(left, right);
  const entries: Entry[] = [];
  const hunks: Hunk[] = [];
  let a = 0;
  let b = 0;
  let add = 0;
  let del = 0;
  let same = 0;
  const at = (k: number[], i: number, L: string[]) => (i < k.length ? k[i] : L.length);
  for (let i = 0; i < ops.length; ) {
    if (ops[i].t === ' ') { entries.push({ kind: 'eq', a: kA[a], b: kB[b] }); a++; b++; i++; same++; continue; }
    const dels: number[] = [];
    const adds: number[] = [];
    while (i < ops.length && ops[i].t !== ' ') { if (ops[i].t === '-') dels.push(kA[a + dels.length]); else adds.push(kB[b + adds.length]); i++; }
    const id = hunks.length;
    hunks.push({ id, aStart: at(kA, a, A) + 1, bStart: at(kB, b, B) + 1, del: dels.length, add: adds.length });
    entries.push({ kind: 'chg', id, dels, adds });
    a += dels.length;
    b += adds.length;
    add += adds.length;
    del += dels.length;
  }
  const total = kA.length + kB.length;
  return { A, B, entries, hunks, add, del, similarity: total ? (2 * same) / total : 1, hidden: A.length - kA.length + (B.length - kB.length), eol: crA > A.length / 2 ? '\r\n' : '\n', eolOnly };
}

/**
 * The merged text: right-hand lines for accepted hunks, left-hand lines for the others, joined with the left side's
 * line ending. Lines hidden from the comparison (comments, shared imports) keep the left side.
 */
export function merge(m: DiffModel, accepted: Set<number>): string {
  const out: string[] = [];
  let nextA = 0;
  const upTo = (a: number) => { for (; nextA < a; nextA++) out.push(m.A[nextA]); };
  for (const e of m.entries) {
    if (e.kind === 'eq') { upTo(e.a); out.push(m.A[e.a]); nextA = e.a + 1; continue; }
    if (e.dels.length) upTo(e.dels[0]);
    if (accepted.has(e.id)) e.adds.forEach((i) => out.push(m.B[i]));
    else e.dels.forEach((i) => out.push(m.A[i]));
    if (e.dels.length) nextA = e.dels[e.dels.length - 1] + 1;
  }
  upTo(m.A.length);
  return out.join(m.eol);
}

/** One hunk as a small unified patch (for "Copy hunk as patch"). */
export function hunkPatch(m: DiffModel, id: number, path = 'file'): string {
  const e = m.entries.find((x) => x.kind === 'chg' && x.id === id);
  const h = m.hunks[id];
  if (!e || e.kind !== 'chg' || !h) return '';
  return [`--- a/${path}`, `+++ b/${path}`, `@@ -${h.aStart},${h.del} +${h.bStart},${h.add} @@`, ...e.dels.map((i) => '-' + m.A[i]), ...e.adds.map((i) => '+' + m.B[i]), ''].join('\n');
}

/** Lines of one hunk: [deleted, added]. */
export function hunkLines(m: DiffModel, id: number): [string[], string[]] {
  const e = m.entries.find((x) => x.kind === 'chg' && x.id === id);
  return e && e.kind === 'chg' ? [e.dels.map((i) => m.A[i]), e.adds.map((i) => m.B[i])] : [[], []];
}

export interface Side {
  num: string;
  kind: ' ' | '+' | '-' | '';
  segs: Segment[];
}

export type SplitRow =
  | { type: 'hunk'; key: string; hunk: Hunk }
  | { type: 'fold'; key: string; count: number; line: number }
  | { type: 'line'; key: string; hunk: number; left: Side; right: Side };

export type UnifiedRow =
  | { type: 'hunk'; key: string; hunk: Hunk }
  | { type: 'fold'; key: string; count: number; line: number }
  | { type: 'line'; key: string; hunk: number; a: string; b: string; side: Side };

const EMPTY: Side = { num: '', kind: '', segs: [] };
const eqSide = (n: number, text: string): Side => ({ num: String(n + 1), kind: ' ', segs: [{ text, changed: false }] });

/** Which equal lines stay visible with `context` lines around each hunk (context < 0 keeps everything). */
function visibleEq(m: DiffModel, context: number): boolean[] {
  const n = m.entries.length;
  if (context < 0) return new Array(n).fill(true);
  const keep = new Array(n).fill(false);
  m.entries.forEach((e, i) => {
    if (e.kind !== 'chg') return;
    for (let k = Math.max(0, i - context); k <= Math.min(n - 1, i + context); k++) keep[k] = true;
  });
  return keep;
}

/** Folded runs of equal lines; a fold whose key is in `expanded` shows its lines instead. */
export function splitRows(m: DiffModel, context: number, maxRows = 120_000, expanded: Set<string> = new Set()): SplitRow[] {
  const keep = visibleEq(m, context);
  const out: SplitRow[] = [];
  let pend: number[] = [];
  const eqRow = (i: number): SplitRow => { const e = m.entries[i] as { kind: 'eq'; a: number; b: number }; return { type: 'line', key: 'e' + i, hunk: -1, left: eqSide(e.a, m.A[e.a]), right: eqSide(e.b, m.B[e.b]) }; };
  const flush = (k: number) => {
    if (!pend.length) return;
    if (expanded.has('f' + k)) pend.forEach((i) => out.push(eqRow(i)));
    else out.push({ type: 'fold', key: 'f' + k, count: pend.length, line: (m.entries[pend[0]] as { a: number }).a + 1 });
    pend = [];
  };
  m.entries.forEach((e, i) => {
    if (out.length > maxRows) return;
    if (e.kind === 'eq') {
      if (!keep[i]) { pend.push(i); return; }
      flush(i);
      out.push(eqRow(i));
      return;
    }
    flush(i);
    out.push({ type: 'hunk', key: 'h' + e.id, hunk: m.hunks[e.id] });
    for (let n = 0; n < Math.max(e.dels.length, e.adds.length); n++) {
      const l = e.dels[n];
      const r = e.adds[n];
      const [ls, rs] = l != null && r != null ? wordDiff(m.A[l], m.B[r]) : [[{ text: l != null ? m.A[l] : '', changed: true }], [{ text: r != null ? m.B[r] : '', changed: true }]];
      out.push({ type: 'line', key: `c${e.id}.${n}`, hunk: e.id, left: l != null ? { num: String(l + 1), kind: '-', segs: ls } : EMPTY, right: r != null ? { num: String(r + 1), kind: '+', segs: rs } : EMPTY });
    }
  });
  flush(m.entries.length);
  return out;
}

export function unifiedRows(m: DiffModel, context: number, maxRows = 160_000, expanded: Set<string> = new Set()): UnifiedRow[] {
  const keep = visibleEq(m, context);
  const out: UnifiedRow[] = [];
  let pend: number[] = [];
  const eqRow = (i: number): UnifiedRow => { const e = m.entries[i] as { kind: 'eq'; a: number; b: number }; return { type: 'line', key: 'e' + i, hunk: -1, a: String(e.a + 1), b: String(e.b + 1), side: eqSide(e.a, m.A[e.a]) }; };
  const flush = (k: number) => {
    if (!pend.length) return;
    if (expanded.has('f' + k)) pend.forEach((i) => out.push(eqRow(i)));
    else out.push({ type: 'fold', key: 'f' + k, count: pend.length, line: (m.entries[pend[0]] as { a: number }).a + 1 });
    pend = [];
  };
  m.entries.forEach((e, i) => {
    if (out.length > maxRows) return;
    if (e.kind === 'eq') {
      if (!keep[i]) { pend.push(i); return; }
      flush(i);
      out.push(eqRow(i));
      return;
    }
    flush(i);
    out.push({ type: 'hunk', key: 'h' + e.id, hunk: m.hunks[e.id] });
    const pairs = e.dels.map((l, n) => (e.adds[n] != null ? wordDiff(m.A[l], m.B[e.adds[n]]) : null));
    e.dels.forEach((l, n) => out.push({ type: 'line', key: `d${e.id}.${n}`, hunk: e.id, a: String(l + 1), b: '', side: { num: String(l + 1), kind: '-', segs: pairs[n] ? pairs[n]![0] : [{ text: m.A[l], changed: true }] } }));
    e.adds.forEach((r, n) => out.push({ type: 'line', key: `a${e.id}.${n}`, hunk: e.id, a: '', b: String(r + 1), side: { num: String(r + 1), kind: '+', segs: pairs[n] ? pairs[n]![1] : [{ text: m.B[r], changed: true }] } }));
  });
  flush(m.entries.length);
  return out;
}

/** Pieces of one line with a syntax colour and a "changed" flag (from the word diff). */
export interface Piece {
  text: string;
  kind: TokenKind;
  changed: boolean;
}

export function paint(segs: Segment[], lang: string, syntax: boolean): Piece[] {
  if (!syntax || !lang) return segs.map((s) => ({ text: s.text, kind: 'plain' as TokenKind, changed: s.changed }));
  const line = segs.map((s) => s.text).join('');
  const toks = highlight(line, lang)[0] || [{ text: line, kind: 'plain' as TokenKind }];
  const out: Piece[] = [];
  let ti = 0;
  let tOff = 0;
  for (const s of segs) {
    let left = s.text.length;
    while (left > 0 && ti < toks.length) {
      const t = toks[ti];
      const take = Math.min(left, t.text.length - tOff);
      out.push({ text: t.text.slice(tOff, tOff + take), kind: t.kind, changed: s.changed });
      tOff += take;
      left -= take;
      if (tOff >= t.text.length) { ti++; tOff = 0; }
    }
  }
  return out;
}

/* ───────────── very large inputs: the line diff in a Web Worker ───────────── */

let workerUrl = '';

/**
 * The worker runs the same functions the page uses (their bundled source), so results match diffModel exactly.
 * Inputs over ~20,000 lines go here so typing and scrolling stay smooth while the diff is worked out.
 */
function opsInWorker(A: string[], B: string[]): Promise<{ t: string }[]> {
  if (!workerUrl) {
    const fn = (f: (...a: never[]) => unknown) => (/^(async\s+)?function[\s*]/.test(f.toString()) ? f.toString() : `const ${f.name} = ${f.toString()};`);
    const parts = [fn(myers as never), fn(diffLines as never), fn(run as never), fn(patience as never), fn(lineOps as never)];
    // The bundle calls imported functions through module objects ("diff_1.diffLines"); give the worker the same names.
    const known: Record<string, string> = { diffLines: diffLines.name, myers: myers.name };
    const aliases = new Map<string, Set<string>>();
    for (const m of parts.join('\n').matchAll(/\b([A-Za-z_$][\w$]*_\d+)\.(\w+)\b/g)) if (known[m[2]]) { if (!aliases.has(m[1])) aliases.set(m[1], new Set()); aliases.get(m[1])!.add(m[2]); }
    const aliasSrc = [...aliases].map(([mod, names]) => `const ${mod} = { ${[...names].map((n) => `${n}: ${known[n]}`).join(', ')} };`);
    // Exported functions are called as exports.name inside the bundle's own module.
    const exportsSrc = `const exports = { ${[myers, diffLines, run, patience, lineOps].map((f) => `${f.name}: ${f.name}`).join(', ')} };`;
    const src = [...parts, ...aliasSrc, exportsSrc, `onmessage = (e) => { const ops = ${lineOps.name}(e.data.A, e.data.B); postMessage(ops.map((o) => o.t).join('')); };`].join('\n');
    workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  }
  return new Promise((resolve, reject) => {
    const w = new Worker(workerUrl);
    w.onmessage = (e: MessageEvent<string>) => { w.terminate(); resolve(Array.from(e.data, (t) => ({ t }))); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'The diff worker failed')); };
    w.postMessage({ A, B });
  });
}

/** diffModel with the line diff in a worker (falls back to the page when workers are unavailable). */
export async function diffModelAsync(before: string, after: string, opts: boolean | DiffOptions = false): Promise<DiffModel> {
  const p = prepare(before, after, opts);
  let ops: { t: string }[];
  try {
    ops = await opsInWorker(p.left, p.right);
  } catch {
    ops = lineOps(p.left, p.right);
  }
  return diffModel(before, after, opts, ops);
}
