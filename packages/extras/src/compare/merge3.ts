/**
 * extras/compare/merge3.ts
 *
 * Three-way merge (base, mine, theirs) and Git conflict markers.
 *   merge3()            a diff3-style merge: changes made on one side only are taken; the same change on both sides
 *                       is taken once; different changes to the same base lines become conflicts
 *   render()            the merged text with each conflict resolved as chosen (or written with conflict markers)
 *   parseConflicts()    text with <<<<<<< / ||||||| / ======= / >>>>>>> markers → mine, base (if diff3 style), theirs
 */
import { diffLines } from '../../../workspaces/src/diff';

export type Resolution = 'mine' | 'theirs' | 'both' | 'base' | null;

export type Chunk =
  | { kind: 'ok'; lines: string[]; from: 'base' | 'mine' | 'theirs' | 'both' }
  | { kind: 'conflict'; id: number; base: string[]; mine: string[]; theirs: string[] };

/** For each base line: the index of the same line on the other side, or -1 (from the Myers line diff). */
function matchBase(base: string[], other: string[]): Int32Array {
  const map = new Int32Array(base.length).fill(-1);
  const ops = diffLines(base.join('\n'), other.join('\n')) as { t: string }[];
  let a = 0;
  let b = 0;
  for (const op of ops) {
    if (op.t === ' ') { map[a] = b; a++; b++; }
    else if (op.t === '-') a++;
    else b++;
  }
  return map;
}

export function merge3(baseText: string, mineText: string, theirsText: string): { chunks: Chunk[]; conflicts: number } {
  const O = baseText.replace(/\r/g, '').split('\n');
  const A = mineText.replace(/\r/g, '').split('\n');
  const B = theirsText.replace(/\r/g, '').split('\n');
  const ma = matchBase(O, A);
  const mb = matchBase(O, B);
  const chunks: Chunk[] = [];
  let o = 0;
  let a = 0;
  let b = 0;
  let id = 0;
  const pushOk = (lines: string[], from: 'base' | 'mine' | 'theirs' | 'both') => { if (!lines.length) return; const last = chunks[chunks.length - 1]; if (last && last.kind === 'ok' && last.from === from) last.lines.push(...lines); else chunks.push({ kind: 'ok', lines: lines.slice(), from }); };
  while (o < O.length || a < A.length || b < B.length) {
    // Stable: the base line is at the cursor on both sides.
    if (o < O.length && ma[o] === a && mb[o] === b) { pushOk([O[o]], 'base'); o++; a++; b++; continue; }
    // Find the next base line that is stable on both sides after the cursors.
    let k = o;
    while (k < O.length && !(ma[k] >= a && mb[k] >= b)) k++;
    const aEnd = k < O.length ? ma[k] : A.length;
    const bEnd = k < O.length ? mb[k] : B.length;
    const baseSeg = O.slice(o, k);
    const mineSeg = A.slice(a, aEnd);
    const theirsSeg = B.slice(b, bEnd);
    const same = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
    if (same(mineSeg, baseSeg)) pushOk(theirsSeg, 'theirs');
    else if (same(theirsSeg, baseSeg)) pushOk(mineSeg, 'mine');
    else if (same(mineSeg, theirsSeg)) pushOk(mineSeg, 'both');
    else chunks.push({ kind: 'conflict', id: id++, base: baseSeg, mine: mineSeg, theirs: theirsSeg });
    o = k;
    a = aEnd;
    b = bEnd;
    if (k >= O.length && a >= A.length && b >= B.length) break;
  }
  return { chunks, conflicts: id };
}

/** The merged text. Unresolved conflicts keep Git markers (diff3 style when `withBase`). */
export function render(chunks: Chunk[], res: Record<number, Resolution>, withBase = false, eol = '\n'): string {
  const out: string[] = [];
  for (const c of chunks) {
    if (c.kind === 'ok') { out.push(...c.lines); continue; }
    const r = res[c.id];
    if (r === 'mine') out.push(...c.mine);
    else if (r === 'theirs') out.push(...c.theirs);
    else if (r === 'both') out.push(...c.mine, ...c.theirs);
    else if (r === 'base') out.push(...c.base);
    else out.push('<<<<<<< mine', ...c.mine, ...(withBase ? ['||||||| base', ...c.base] : []), '=======', ...c.theirs, '>>>>>>> theirs');
  }
  return out.join(eol);
}

/**
 * Splits text with conflict markers into the two (or three) versions. Lines outside conflicts go to every version.
 * Returns null when there are no markers.
 */
export function parseConflicts(text: string): { mine: string; theirs: string; base: string | null; count: number } | null {
  const lines = text.replace(/\r/g, '').split('\n');
  if (!lines.some((l) => l.startsWith('<<<<<<<'))) return null;
  const mine: string[] = [];
  const theirs: string[] = [];
  const base: string[] = [];
  let hasBase = false;
  let state: '' | 'mine' | 'base' | 'theirs' = '';
  let count = 0;
  for (const l of lines) {
    if (l.startsWith('<<<<<<<')) { state = 'mine'; count++; continue; }
    if (l.startsWith('|||||||') && state === 'mine') { state = 'base'; hasBase = true; continue; }
    if (l.startsWith('=======') && (state === 'mine' || state === 'base')) { state = 'theirs'; continue; }
    if (l.startsWith('>>>>>>>') && state === 'theirs') { state = ''; continue; }
    if (state === 'mine') mine.push(l);
    else if (state === 'base') base.push(l);
    else if (state === 'theirs') theirs.push(l);
    else { mine.push(l); theirs.push(l); base.push(l); }
  }
  return { mine: mine.join('\n'), theirs: theirs.join('\n'), base: hasBase ? base.join('\n') : null, count };
}
