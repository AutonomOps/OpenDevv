/**
 * extras/review/diff.ts
 *
 * The diff layer of CodeHawk's pull-request review (the CodeRabbit-style workflow):
 *   parsePatch()   unified diff → files → hunks → lines with old and new line numbers (inline comments anchor to the
 *                  new side, like GitHub review comments)
 *   localFindings  instant, model-free checks on the added lines: secrets, injection, unsafe HTML, eval, swallowed
 *                  errors, debug output, TODOs, `any`, disabled lint or tests
 *   preMerge       pre-merge checks on the PR as a whole: title convention, description, linked issue, tests touched
 *                  when code changed, docs for new exports, size
 */

import { diffLines } from '../../../workspaces/src/diff';

export interface DLine { kind: ' ' | '+' | '-'; text: string; oldNo: number | null; newNo: number | null }

/**
 * A standard unified diff (git apply compatible, with real @@ headers) for one file, from before/after text.
 * `before` null = added file, `after` null = removed file.
 */
export function unifiedDiff(path: string, before: string | null, after: string | null, context = 3): string {
  const ops: { t: string; s: string }[] = diffLines(before == null ? null : before, after == null ? null : after);
  const head = [`--- ${before == null ? '/dev/null' : 'a/' + path}`, `+++ ${after == null ? '/dev/null' : 'b/' + path}`];
  // Old/new line numbers for every op.
  let a = 1;
  let b = 1;
  const rows = ops.map((o) => { const r = { ...o, a, b }; if (o.t !== '+') a++; if (o.t !== '-') b++; return r; });
  const changed = rows.map((r) => r.t !== ' ');
  const out: string[] = [];
  let i = 0;
  while (i < rows.length) {
    if (!changed[i]) { i++; continue; }
    const start = Math.max(0, i - context);
    let end = i;
    // Extend the hunk while the next change is within 2 × context lines.
    for (let j = i; j < rows.length; j++) { if (changed[j]) end = j; else if (j - end > context * 2) break; }
    const stop = Math.min(rows.length - 1, end + context);
    const slice = rows.slice(start, stop + 1);
    const oldCount = slice.filter((r) => r.t !== '+').length;
    const newCount = slice.filter((r) => r.t !== '-').length;
    const oldStart = oldCount ? slice.find((r) => r.t !== '+')!.a : Math.max(0, slice[0].a - 1);
    const newStart = newCount ? slice.find((r) => r.t !== '-')!.b : Math.max(0, slice[0].b - 1);
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`, ...slice.map((r) => r.t + r.s));
    i = stop + 1;
  }
  return out.length ? [...head, ...out].join('\n') : '';
}
export interface DHunk { header: string; lines: DLine[] }
export interface DFile { path: string; oldPath: string; status: 'added' | 'removed' | 'modified' | 'renamed'; add: number; del: number; hunks: DHunk[] }

/** Parses one or many files of unified diff (git diff, GitHub patch fields, or .patch files). */
export function parsePatch(text: string): DFile[] {
  const files: DFile[] = [];
  let f: DFile | null = null;
  let h: DHunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  // Lines left in the current hunk, from its header; a "---" line only starts a new file once the hunk is complete.
  let leftOld = 0;
  let leftNew = 0;
  const start = (path: string, oldPath = path): DFile => {
    const nf: DFile = { path, oldPath, status: 'modified', add: 0, del: 0, hunks: [] };
    files.push(nf);
    h = null;
    return nf;
  };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const inHunk = !!h && (leftOld > 0 || leftNew > 0);
    let m: RegExpExecArray | null;
    if (!inHunk) {
      if ((m = /^diff --git a\/(.+?) b\/(.+)$/.exec(raw))) { f = start(m[2], m[1]); continue; }
      if ((m = /^--- (?:a\/)?(.+?)\s*$/.exec(raw))) {
        if (!f || (f as DFile).hunks.length) f = start(m[1]);
        if (m[1] === '/dev/null') (f as DFile).status = 'added';
        else (f as DFile).oldPath = m[1];
        continue;
      }
      if ((m = /^\+\+\+ (?:b\/)?(.+?)\s*$/.exec(raw)) && f) {
        const ff = f as DFile;
        if (m[1] === '/dev/null') ff.status = 'removed';
        else { ff.path = m[1]; if (ff.status === 'modified' && ff.oldPath !== m[1]) ff.status = 'renamed'; }
        continue;
      }
      if (/^(new file mode|deleted file mode|similarity index|rename from|rename to|index |old mode|new mode|Binary files)/.test(raw)) {
        if (f && /^new file/.test(raw)) (f as DFile).status = 'added';
        if (f && /^deleted file/.test(raw)) (f as DFile).status = 'removed';
        continue;
      }
    }
    if ((m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw))) {
      if (!f) f = start('patch');
      oldNo = Number(m[1]);
      newNo = Number(m[3]);
      leftOld = m[2] != null ? Number(m[2]) : 1;
      leftNew = m[4] != null ? Number(m[4]) : 1;
      const nh: DHunk = { header: raw, lines: [] };
      (f as DFile).hunks.push(nh);
      h = nh;
      continue;
    }
    if (!h || !f || raw.startsWith('\\')) continue;
    const ff = f as DFile;
    const hh = h as DHunk;
    if (raw.startsWith('+')) { hh.lines.push({ kind: '+', text: raw.slice(1), oldNo: null, newNo: newNo++ }); ff.add++; leftNew--; }
    else if (raw.startsWith('-')) { hh.lines.push({ kind: '-', text: raw.slice(1), oldNo: oldNo++, newNo: null }); ff.del++; leftOld--; }
    else if (inHunk) { hh.lines.push({ kind: ' ', text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ }); leftOld--; leftNew--; }
  }
  return files.filter((x) => x.hunks.length || x.status !== 'modified');
}

/** A GitHub "files" entry (filename, status, patch) as a DFile. */
export function fromGitHubFile(g: { filename: string; previous_filename?: string; status: string; patch?: string; additions?: number; deletions?: number }): DFile {
  const parsed = g.patch ? parsePatch(`--- a/${g.previous_filename || g.filename}\n+++ b/${g.filename}\n${g.patch}`)[0] : null;
  const status = g.status === 'added' ? 'added' : g.status === 'removed' ? 'removed' : g.status === 'renamed' ? 'renamed' : 'modified';
  return { path: g.filename, oldPath: g.previous_filename || g.filename, status, add: g.additions ?? (parsed ? parsed.add : 0), del: g.deletions ?? (parsed ? parsed.del : 0), hunks: parsed ? parsed.hunks : [] };
}

/** The diff of one file as text, with new-side line numbers, for the model ("L42+ code"). */
export function fileForPrompt(f: DFile, maxLines = 400): string {
  const out: string[] = [`### ${f.path} (${f.status}${f.status === 'renamed' ? ' from ' + f.oldPath : ''}, +${f.add} −${f.del})`];
  let n = 0;
  for (const h of f.hunks) {
    out.push(h.header);
    for (const l of h.lines) {
      if (n++ > maxLines) { out.push('… (truncated)'); return out.join('\n'); }
      out.push(l.kind === '-' ? `     - ${l.text}` : `L${String(l.newNo).padEnd(4)}${l.kind} ${l.text}`);
    }
  }
  return out.join('\n');
}

/* ───────────── instant local findings ───────────── */

export type Severity = 'critical' | 'major' | 'minor' | 'nit';
export interface Finding {
  id: string;
  file: string;
  line: number;
  endLine?: number;
  severity: Severity;
  category: string;
  title: string;
  body: string;
  suggestion?: string;
  source: 'local' | 'ai' | 'graph';
}

const RULES: { re: RegExp; sev: Severity; cat: string; title: string; body: string; skip?: RegExp }[] = [
  { re: /(api[_-]?key|secret|password|passwd|token|private[_-]?key)\s*[:=]\s*['"][^'"\s]{8,}['"]/i, sev: 'critical', cat: 'security', title: 'Hard-coded secret', body: 'A credential is committed in source. Move it to an environment variable or a secret store and rotate it.' },
  { re: /\b(sk_live|sk_test|ghp_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_]{10,}/, sev: 'critical', cat: 'security', title: 'Token in source', body: 'This looks like a real token. Remove it, rotate it, and load it from configuration.' },
  { re: /(query|execute|raw)\s*\(\s*[`'"][^`'"]*(SELECT|INSERT|UPDATE|DELETE)[^`'"]*\$\{|\+\s*req\.(body|query|params)/i, sev: 'critical', cat: 'security', title: 'SQL built from input', body: 'User input is concatenated into SQL. Use parameterised queries ($1, ?) instead.' },
  { re: /\.innerHTML\s*=|dangerouslySetInnerHTML|document\.write\(/, sev: 'major', cat: 'security', title: 'Unsafe HTML', body: 'Writing raw HTML allows cross-site scripting when any part comes from users. Use textContent or sanitise the markup.' },
  { re: /\beval\s*\(|new Function\s*\(/, sev: 'major', cat: 'security', title: 'Dynamic code execution', body: 'eval / new Function run arbitrary strings as code. Replace with a parser or a lookup table.' },
  { re: /catch\s*\(\s*\w*\s*\)\s*\{\s*\}/, sev: 'major', cat: 'bug', title: 'Swallowed error', body: 'The catch block ignores the error, so failures disappear silently. Log it, rethrow, or handle it.' },
  { re: /\bconsole\.(log|debug)\(/, sev: 'nit', cat: 'maintainability', title: 'Debug output', body: 'Leftover console output. Remove it or use the project logger.', skip: /(test|spec|scripts?)\//i },
  { re: /\b(TODO|FIXME|HACK|XXX)\b/, sev: 'minor', cat: 'maintainability', title: 'Unfinished work marker', body: 'A TODO is being merged. Finish it or open an issue and link it here.' },
  { re: /:\s*any\b|as any\b|<any>/, sev: 'minor', cat: 'maintainability', title: 'Untyped value', body: '`any` switches off type checking for this value. Give it a real type or `unknown` with a narrowing check.' },
  { re: /eslint-disable|@ts-ignore|@ts-nocheck|\.only\(|\.skip\(|xit\(|xdescribe\(/, sev: 'minor', cat: 'test', title: 'Check switched off', body: 'A lint rule, type check or test is being disabled. Fix the cause or explain why in a comment.' },
  { re: /\bawait\b.*\bforEach\(|\.forEach\(\s*async\b/, sev: 'major', cat: 'bug', title: 'async inside forEach', body: 'forEach does not wait for async callbacks, so errors and ordering are lost. Use for…of or Promise.all.' },
  { re: /==\s*null\b|!=\s*null\b/, sev: 'nit', cat: 'style', title: 'Loose null comparison', body: 'Intentional? `== null` also matches undefined; prefer an explicit check if that is not wanted.' },
];

export function localFindings(files: DFile[]): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    if (/\.(lock|min\.js|map|svg|png|jpg)$/i.test(f.path)) continue;
    for (const h of f.hunks) for (const l of h.lines) {
      if (l.kind !== '+' || l.newNo == null) continue;
      for (const r of RULES) {
        if (r.skip && r.skip.test(f.path)) continue;
        if (r.re.test(l.text)) out.push({ id: `L:${f.path}:${l.newNo}:${r.title}`, file: f.path, line: l.newNo, severity: r.sev, category: r.cat, title: r.title, body: r.body, source: 'local' });
      }
    }
  }
  return out;
}

/* ───────────── pre-merge checks ───────────── */

export interface Check { id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string }

export function preMerge(pr: { title: string; body: string }, files: DFile[]): Check[] {
  const code = files.filter((f) => /\.(m?[jt]sx?|py|java|kt|go|rs|cs|rb|php|swift)$/.test(f.path) && !/(test|spec)/i.test(f.path));
  const tests = files.filter((f) => /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$/i.test(f.path));
  const lines = files.reduce((n, f) => n + f.add + f.del, 0);
  const newExports = files.flatMap((f) => f.hunks.flatMap((h) => h.lines.filter((l) => l.kind === '+' && /^\s*export\s+(async\s+)?(function|class|const)\s+\w+/.test(l.text))));
  const documented = files.flatMap((f) => f.hunks.flatMap((h) => h.lines.filter((l, i) => l.kind === '+' && /^\s*export\s+(async\s+)?(function|class|const)/.test(l.text) && i > 0 && /\*\/\s*$|^\s*\/\/\//.test(h.lines[i - 1].text))));
  return [
    { id: 'title', label: 'Title', status: /^(feat|fix|chore|docs|refactor|perf|test|build|ci|style|revert)(\([\w./-]+\))?!?: .{3,}/.test(pr.title) ? 'pass' : 'warn', detail: /^(feat|fix|chore|docs|refactor|perf|test|build|ci|style|revert)/.test(pr.title) ? 'Conventional commit style' : 'Not in "type(scope): summary" form' },
    { id: 'description', label: 'Description', status: pr.body && pr.body.trim().length >= 40 ? 'pass' : 'fail', detail: pr.body && pr.body.trim().length >= 40 ? `${pr.body.trim().length} characters` : 'Missing or too short: say what changed and why' },
    { id: 'issue', label: 'Linked issue', status: /(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d+|#\d+|[A-Z]{2,}-\d+/i.test(pr.body || '') ? 'pass' : 'warn', detail: 'Reference the issue (Fixes #123) so it closes on merge' },
    { id: 'tests', label: 'Tests', status: !code.length || tests.length ? 'pass' : 'fail', detail: code.length ? (tests.length ? `${tests.length} test file${tests.length > 1 ? 's' : ''} changed` : `${code.length} code file${code.length > 1 ? 's' : ''} changed, no tests`) : 'No code changes' },
    { id: 'docs', label: 'Docstrings', status: !newExports.length || documented.length >= newExports.length * 0.8 ? 'pass' : 'warn', detail: newExports.length ? `${documented.length} of ${newExports.length} new exports documented` : 'No new exports' },
    { id: 'size', label: 'Size', status: lines <= 400 ? 'pass' : lines <= 1000 ? 'warn' : 'fail', detail: `${lines} lines in ${files.length} files${lines > 400 ? ': consider splitting' : ''}` },
  ];
}
