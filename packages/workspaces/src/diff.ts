/**
 * OpenDevv-v0/workspace/diff.ts
 *
 * Line diffs. myers() is the O((N+M)D) shortest-edit-script algorithm; diffRows() turns it into display rows with
 * folded context, and toPatch() writes a unified diff that `git apply` accepts.
 */
/* ================================================================ diff (Myers, line based) */
export function diffLines(a?: any, b?: any, keepEndings = false) {
  // File Compare serializes this function into its worker, so keep the
  // splitter local. Only exports need to distinguish "x" from "x\n".
  const lines = (text: string | null) => text == null ? [] : keepEndings
    ? String(text).match(/[^\n]*\n|[^\n]+$/g) || []
    : String(text).split('\n');
  const A = lines(a);
  const B = lines(b);
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const a2 = A.slice(pre, A.length - suf),
    b2 = B.slice(pre, B.length - suf);
  let mid;
  if (a2.length * b2.length > 9e6 || a2.length + b2.length > 6000)
    mid = [...a2.map((s) => ({ t: '-', s })), ...b2.map((s) => ({ t: '+', s }))];
  else mid = myers(a2, b2);
  return [
    ...A.slice(0, pre).map((s) => ({ t: ' ', s })),
    ...mid,
    ...A.slice(A.length - suf).map((s) => ({ t: ' ', s })),
  ];
}

/** Myers line diff (exported for File Compare's worker, which needs its source). */
export function myers(A?: any, B?: any) {
  const N = A.length,
    M = B.length,
    max = N + M,
    off = max;
  if (!N) return B.map((s: any) => ({ t: '+', s }));
  if (!M) return A.map((s: any) => ({ t: '-', s }));
  const v = new Int32Array(2 * max + 2);
  const trace = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= N && y >= M) {
        const ops = [];
        let cx = N,
          cy = M;
        for (let dd = d; dd > 0; dd--) {
          const tv = trace[dd];
          const kk = cx - cy;
          const pk = kk === -dd || (kk !== dd && tv[off + kk - 1] < tv[off + kk + 1]) ? kk + 1 : kk - 1;
          const px = tv[off + pk],
            py = px - pk;
          while (cx > px && cy > py) {
            ops.push({ t: ' ', s: A[cx - 1] });
            cx--;
            cy--;
          }
          if (cx === px) {
            ops.push({ t: '+', s: B[cy - 1] });
            cy--;
          } else {
            ops.push({ t: '-', s: A[cx - 1] });
            cx--;
          }
        }
        while (cx > 0 && cy > 0) {
          ops.push({ t: ' ', s: A[cx - 1] });
          cx--;
          cy--;
        }
        return ops.reverse();
      }
    }
  }
  return [];
}

export function diffStats(a?: any, b?: any) {
  if (a === b) return { add: 0, del: 0 };
  const ops = diffLines(a, b);
  let add = 0,
    del = 0;
  for (const o of ops) {
    if (o.t === '+') add++;
    else if (o.t === '-') del++;
  }
  return { add, del };
}

/** Rows for a unified diff view with 3 lines of context: [{t:' '|'+'|'-'|'@', s, a, b}] */
export function diffRows(before?: any, after?: any, ctx = 3) {
  const ops = diffLines(before, after);
  const rows: any[] = [];
  let a = 0,
    b = 0;
  const numbered = ops.map((o) => {
    const r = { ...o, a: o.t !== '+' ? ++a : null, b: o.t !== '-' ? ++b : null };
    return r;
  });
  const keep = new Array(numbered.length).fill(false);
  numbered.forEach((o, i) => {
    if (o.t !== ' ')
      for (let j = Math.max(0, i - ctx); j <= Math.min(numbered.length - 1, i + ctx); j++) keep[j] = true;
  });
  let last = -2;
  numbered.forEach((o, i) => {
    if (!keep[i]) return;
    if (i !== last + 1) rows.push({ t: '@', s: `@@ line ${o.a ?? o.b} @@`, a: null, b: null });
    rows.push(o);
    last = i;
  });
  return rows;
}

// Git reads quoted paths using C escapes. Control characters must never
// become patch headers or hunk lines, even for a pasted comparison.
function patchPath(path: string) {
  if (!/[\s"\\\x00-\x1f\x7f]/.test(path)) return path;
  return '"' + path.replace(/["\\\x00-\x1f\x7f]/g, c => '\\' + c.charCodeAt(0).toString(8).padStart(3, '0')) + '"';
}

/** Emit applicable hunks with three lines of context on each side. */
export function toPatch(changes: { path: string; oldPath?: string; before: string | null; after: string | null }[]) {
  const output: string[] = [];
  for (const { path, oldPath = path, before, after } of changes) {
    if (before === after && oldPath === path) continue;
    const a = patchPath('a/' + oldPath), b = patchPath('b/' + path);
    output.push('diff --git ' + a + ' ' + b);
    if (before == null) output.push('new file mode 100644');
    else if (after == null) output.push('deleted file mode 100644');
    else if (oldPath !== path) output.push('rename from ' + patchPath(oldPath), 'rename to ' + patchPath(path));
    // A mode or rename header alone represents an empty file or a pure move.
    if ((before ?? '') === (after ?? '')) continue;
    output.push('--- ' + (before == null ? '/dev/null' : a), '+++ ' + (after == null ? '/dev/null' : b));

    const ops = diffLines(before, after, true);
    let oldLine = 0, newLine = 0, cursor = 0;
    for (let i = 0; i < ops.length; i++) {
      if (ops[i].t === ' ') continue;
      const start = Math.max(0, i - 3);
      let end = Math.min(ops.length, i + 4);
      // Touching context windows belong in one hunk.
      while (i + 1 < ops.length && i + 1 <= end + 3) {
        if (ops[++i].t !== ' ') end = Math.min(ops.length, i + 4);
      }
      oldLine += start - cursor;
      newLine += start - cursor;
      const oldStart = oldLine, newStart = newLine;
      const header = output.push('') - 1;
      for (cursor = start; cursor < end; cursor++) {
        const { t, s } = ops[cursor];
        if (t !== '+') oldLine++;
        if (t !== '-') newLine++;
        if (s.endsWith('\n')) output.push(t + s.slice(0, -1));
        else output.push(t + s, '\\ No newline at end of file');
      }
      const range = (from: number, to: number) => (to === from ? from : from + 1) + ',' + (to - from);
      output[header] = '@@ -' + range(oldStart, oldLine) + ' +' + range(newStart, newLine) + ' @@';
    }
  }
  return output.length ? output.join('\n') + '\n' : '';
}
