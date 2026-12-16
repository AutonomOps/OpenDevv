/**
 * OpenDevv-v0/workspace/diff.ts
 *
 * Line diffs. myers() is the O((N+M)D) shortest-edit-script algorithm; diffRows() turns it into display rows with
 * folded context, and toPatch() writes a unified diff that `git apply` accepts.
 */
/* ================================================================ diff (Myers, line based) */
export function diffLines(a?: any, b?: any) {
  const A = a == null ? [] : String(a).split('\n');
  const B = b == null ? [] : String(b).split('\n');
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

/** Unified patch text for exporting changes from read-only imports. */
export function toPatch(changes?: any) {
  return changes
    .map((c: any) => {
      const rows = diffRows(c.before, c.after);
      return [
        `--- ${c.before == null ? '/dev/null' : 'a/' + c.path}`,
        `+++ ${c.after == null ? '/dev/null' : 'b/' + c.path}`,
        ...rows.map((r) => (r.t === '@' ? r.s : r.t + r.s)),
      ].join('\n');
    })
    .join('\n');
}
