/**
 * opendevv/app/toolDetail.ts
 *
 * The long form of one tool call, for the places that show more than its one-line facts (toolFacts.ts). Verbose
 * transcript rows show every argument it was given, written so a person can read it: multi-line strings (a patch, a
 * script, file contents) keep their line breaks instead of the escaped "\n" of JSON; other values are JSON. The graph's
 * hover card shows the shell command it ran and a diffstat of the lines it changed and where.
 */

/** Indents every line after the first, so a nested value stays under its key. */
const indent = (text: string, pad = '  ') => text.split('\n').join('\n' + pad);

/** One argument as `key: value`, or `key:` followed by its lines when the value spans several. */
function argLine(key: string, value: unknown): string {
  if (typeof value === 'string') return value.includes('\n') ? key + ':\n  ' + indent(value) : key + ': ' + value;
  if (value === undefined) return key + ':';
  return key + ': ' + indent(JSON.stringify(value, null, 2) ?? String(value));
}

/** Every argument of a call, in full and in the order the model sent them; '' for a call without arguments. */
export function argsText(input?: unknown): string {
  if (input == null || input === '') return '';
  if (typeof input !== 'object') return String(input);
  if (Array.isArray(input)) return input.length ? JSON.stringify(input, null, 2) : '';
  return Object.entries(input as Record<string, unknown>)
    .map(([k, v]) => argLine(k, v))
    .join('\n');
}

/** The shell command a call ran, as a prompt line ('$ npm test'); '' for a call that ran none. */
export function commandLine(b?: any): string {
  const c = b && b.input && b.input.command;
  return typeof c === 'string' && c.trim() ? '$ ' + c.trim() : '';
}

/** The files a unified diff touches, in order: each +++ header, or the --- header before it for a deleted file. */
export function diffFiles(text?: unknown): string[] {
  const files: string[] = [];
  let minus = '';
  for (const line of String(text || '').split('\n')) {
    const m = /^--- (?:a\/)?(\S+)/.exec(line);
    if (m) {
      minus = m[1];
      continue;
    }
    const p = /^\+\+\+ (?:b\/)?(\S+)/.exec(line);
    const file = p ? (p[1] !== '/dev/null' ? p[1] : minus !== '/dev/null' ? minus : '') : '';
    if (file && !files.includes(file)) files.push(file);
  }
  return files;
}

/** The last two segments of a path, enough to tell files apart on a card. */
const shortPath = (p?: unknown) => String(p || '').split('/').filter(Boolean).slice(-2).join('/');

/** Characters of a call's output the harness keeps for the card (toolbelt.ts); a longer result arrives cut there. */
const OUTPUT_KEPT = 4000;

/** Where a change landed: its file, "N files" for a patch or git diff across several, else the diff's scope. */
function diffWhere(b: any): string {
  const input = b.input || {};
  const meta = b.meta || {};
  // a git diff cut at OUTPUT_KEPT lists only its first files, so its scope names it instead of a short file count
  const cut = b.name === 'git_diff' && String(b.output || '').length >= OUTPUT_KEPT;
  const files = b.name === 'apply_patch' ? diffFiles(input.patch) : b.name === 'git_diff' && !cut ? diffFiles(b.output) : [];
  if (files.length > 1) return files.length + ' files';
  const path = files[0] || (b.diff && b.diff.path) || input.path || meta.path;
  if (path) return shortPath(path);
  return b.name === 'git_diff' ? (input.staged ? 'staged' : 'working tree') : '';
}

/** Squares of a diffstat: green for added lines and red for removed ones, in proportion, at least one of each kind. */
const BLOCKS = 5;
export function diffBars(add: number, del: number): { key: number; bg: string }[] {
  const total = add + del;
  let green = total ? Math.round((add / total) * BLOCKS) : 0;
  if (add > 0 && green === 0) green = 1;
  if (del > 0 && green === BLOCKS) green = BLOCKS - 1;
  const red = total ? BLOCKS - green : 0;
  return Array.from({ length: BLOCKS }, (_, i) => ({ key: i, bg: i < green ? 'var(--e-green)' : i < green + red ? 'var(--e-red)' : 'var(--e-line)' }));
}

export interface DiffSummary {
  add: string;
  del: string;
  where: string;
  bars: { key: number; bg: string }[];
}

/** Lines added and removed by a call and where, for the calls whose facts count them (edits, patches, git diff). */
export function diffSummary(b: any, f: { add?: number; del?: number }): DiffSummary | null {
  if (!b || f.add == null) return null;
  const add = f.add;
  const del = f.del || 0;
  return { add: '+' + add, del: '−' + del, where: diffWhere(b), bars: diffBars(add, del) };
}
