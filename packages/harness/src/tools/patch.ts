/**
 * OpenDevv-v0/engine/tools/patch.ts
 *
 * apply_patch: applies a unified diff to one or more files ("---"/"+++" headers and "@@" hunks, as git diff and
 * toPatch write them; /dev/null creates or deletes a file). Every hunk is applied in memory first. A hunk is found by
 * its text, nearest the line its header names: exactly, then ignoring whitespace, then with up to 3 context lines at
 * either edge allowed to differ. Only when every file applies are the files approved one by one, and only when all
 * are approved is anything written.
 */
import { diffStats } from '../../../workspaces/src/diff';
import { normPath } from '../../../workspaces/src/paths';
import { missHint } from './edits';
import type { ToolContext, ToolDiff } from './index';
import type { ToolSpec } from '../registry';

/** Context lines at each edge of a hunk that may differ from the file. */
const FUZZ = 3;
/** Files where leading whitespace is syntax; their hunks are never matched with whitespace ignored. */
const INDENTED = /\.(?:py|pyi|pyw|ya?ml)$|(?:^|\/)(?:GNU)?[Mm]akefile$|\.mk$/;

type Op = ' ' | '-' | '+';
export interface Hunk {
  header: string;
  /** 1-based first line on the old side, or null for a bare "@@". */
  oldStart: number | null;
  lines: { op: Op; text: string }[];
  /** A "\ No newline at end of file" marker on the old or new side. */
  oldNoEol: boolean;
  newNoEol: boolean;
}
/** One file's part of a patch. oldPath null creates the file, newPath null deletes it. */
export interface FilePatch {
  oldPath: string | null;
  newPath: string | null;
  hunks: Hunk[];
  /** Renames and copies are reported, not applied. */
  rename?: boolean;
  /** Hunks with no file header and no fallback path. */
  unnamed?: boolean;
}

const FORMAT_HELP =
  'apply_patch: no file changes found. Use unified diff format, for example:\n' +
  '--- a/src/app.ts\n+++ b/src/app.ts\n@@ -10,3 +10,3 @@\n unchanged line\n-old line\n+new line\n unchanged line';

const keyOf = (s: string) => (s.endsWith('\r') ? s.slice(0, -1) : s);
const squash = (s: string) => s.trim().replace(/\s+/g, ' ');

/** A C-style quoted path as git and toPatch write it ("a/my file.ts", \NNN octal bytes); other text as is. */
function unquote(raw: string): string {
  const m = /^"((?:[^"\\]|\\.)*)"/.exec(raw);
  if (!m) return raw;
  const enc = new TextEncoder();
  const bytes: number[] = [];
  const named: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v' };
  for (let i = 0; i < m[1].length; i++) {
    const c = m[1][i];
    const oct = c === '\\' ? /^[0-7]{3}/.exec(m[1].slice(i + 1)) : null;
    if (oct) {
      bytes.push(parseInt(oct[0], 8));
      i += 3;
    } else if (c === '\\') {
      const e = m[1][++i];
      bytes.push(...enc.encode(named[e] ?? e));
    } else {
      const ch = String.fromCodePoint(m[1].codePointAt(i)!);
      i += ch.length - 1;
      bytes.push(...enc.encode(ch));
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** The path of a "---" or "+++" line without a tab-separated timestamp; null for /dev/null. */
function headerPath(rest: string): string | null {
  const raw = rest.startsWith('"') ? unquote(rest) : rest.split('\t')[0].trim();
  return raw === '/dev/null' ? null : raw;
}

interface Draft {
  old?: string | null;
  new?: string | null;
  git?: [string, string];
  headed?: boolean;
  created?: boolean;
  deleted?: boolean;
  rename?: boolean;
  hunks: (Omit<Hunk, 'lines'> & { lines: { op: Op | '?'; text: string }[] })[];
}

/**
 * Parses unified diff text. Hunk lengths in "@@" headers are not trusted (models often get them wrong): a hunk runs
 * until the next "@@", file header or the end. Inside a hunk, a line without a " ", "-" or "+" prefix counts as an
 * unchanged line when more hunk lines follow it (editors drop the space of blank lines), and is ignored at the end.
 */
export function parsePatch(text: string, fallbackPath = ''): FilePatch[] {
  const src = String(text).split('\n').map(keyOf);
  const drafts: Draft[] = [];
  let file = null as Draft | null;
  let hunk = null as Draft['hunks'][number] | null;
  const open = (): Draft => {
    const d: Draft = { hunks: [] };
    drafts.push(d);
    return d;
  };
  for (let i = 0; i < src.length; i++) {
    const line = src[i];
    if (line.startsWith('diff --git ')) {
      file = open();
      hunk = null;
      const m = /^diff --git ("(?:[^"\\]|\\.)*"|\S+) ("(?:[^"\\]|\\.)*"|\S+)\s*$/.exec(line);
      if (m) file.git = [unquote(m[1]), unquote(m[2])];
    } else if (line.startsWith('--- ') && src[i + 1]?.startsWith('+++ ')) {
      // a "---"/"+++" pair always opens a file; it completes a git header that has none yet
      if (!file || file.headed || file.hunks.length) file = open();
      file.old = headerPath(line.slice(4));
      file.new = headerPath(src[++i].slice(4));
      file.headed = true;
      hunk = null;
    } else if (line.startsWith('@@')) {
      if (!file) file = open();
      const m = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(line);
      hunk = { header: line.trim(), oldStart: m ? Number(m[1]) : null, lines: [], oldNoEol: false, newNoEol: false };
      file.hunks.push(hunk);
    } else if (hunk) {
      const c = line[0];
      if (c === ' ' || c === '-' || c === '+') hunk.lines.push({ op: c, text: line.slice(1) });
      else if (c === '\\') {
        const prev = hunk.lines[hunk.lines.length - 1];
        if (prev && prev.op !== '+') hunk.oldNoEol = true;
        if (prev && prev.op !== '-') hunk.newNoEol = true;
      } else hunk.lines.push({ op: '?', text: line });
    } else if (file && !file.hunks.length) {
      if (line.startsWith('new file mode')) file.created = true;
      else if (line.startsWith('deleted file mode')) file.deleted = true;
      else if (/^(?:rename|copy) (?:from|to) /.test(line)) file.rename = true;
    }
  }
  return drafts.map((d) => {
    const hunks = d.hunks.map((h) => {
      const lines = [...h.lines];
      while (lines.length && lines[lines.length - 1].op === '?') lines.pop();
      return { ...h, lines: lines.map((l) => ({ op: l.op === '?' ? ' ' : l.op, text: l.text })) } as Hunk;
    });
    if (!d.headed && !d.git) {
      const p = normPath(fallbackPath);
      return p ? { oldPath: p, newPath: p, hunks } : { oldPath: null, newPath: null, hunks, unnamed: true };
    }
    let oldP = d.old !== undefined ? d.old : d.created ? null : d.git![0];
    let newP = d.new !== undefined ? d.new : d.deleted ? null : d.git![1];
    // git's a/ and b/ prefixes, removed only when both sides use them
    if ((oldP === null || oldP.startsWith('a/')) && (newP === null || newP.startsWith('b/'))) {
      if (oldP) oldP = oldP.slice(2);
      if (newP) newP = newP.slice(2);
    }
    return {
      oldPath: oldP === null ? null : normPath(oldP),
      newPath: newP === null ? null : normPath(newP),
      hunks,
      rename: d.rename,
    };
  });
}

/** Text as stored lines (CRLF lines keep their "\r") plus whether it ends with a line break. */
function splitLines(text: string, crlf: boolean) {
  if (!text) return { lines: [] as string[], finalNl: false };
  const lines = text.split('\n');
  const finalNl = lines[lines.length - 1] === '';
  if (finalNl) lines.pop();
  // a CRLF file without a final break: give its last line the "\r" every other line has (removed again at the end)
  else if (crlf) lines[lines.length - 1] += '\r';
  return { lines, finalNl };
}

/**
 * Where `want` occurs in `keys` at or after `from`: the occurrence nearest to `near` (-1 when absent) and, with `all`,
 * how many there are. Without `all` the scan stops once no nearer occurrence is possible.
 */
function locate(keys: string[], want: string[], from: number, near: number, all = false): { at: number; count: number } {
  let best = -1;
  let count = 0;
  for (let i = from; i + want.length <= keys.length; i++) {
    if (!all && best >= 0 && i - near > Math.abs(best - near)) break;
    let j = 0;
    while (j < want.length && keys[i + j] === want[j]) j++;
    if (j !== want.length) continue;
    count++;
    if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  }
  return { at: best, count };
}

interface Placed {
  lines: string[];
  /** Index just after the replaced region, where the next hunk's search starts. */
  end: number;
  delta: number;
  finalNl?: boolean;
  note?: string;
}

/**
 * Places one hunk (exact, then ignoring whitespace, then dropping up to FUZZ edge context lines) and applies it.
 * A match with whitespace ignored or context dropped must be the only one in the rest of the file, or a hunk with
 * wrong line numbers could land on a look-alike elsewhere; 'ambiguous' reports that case. `indented` files (Python,
 * YAML, Makefiles) never ignore whitespace: added lines would keep the patch's indentation, not the file's.
 */
function placeHunk(
  lines: string[], h: Hunk, from: number, near: number, crlf: boolean, indented: boolean,
): Placed | 'ambiguous' | null {
  const exactKeys = lines.map(keyOf);
  const looseKeys = exactKeys.map(squash);
  let lead = 0;
  while (lead < h.lines.length && h.lines[lead].op === ' ') lead++;
  let trail = 0;
  while (trail < h.lines.length - lead && h.lines[h.lines.length - 1 - trail].op === ' ') trail++;
  let tried = '';
  let ambiguous = false;
  for (let fuzz = 0; fuzz <= FUZZ; fuzz++) {
    const a = Math.min(fuzz, lead);
    const b = Math.min(fuzz, trail);
    if (tried === `${a},${b}`) continue;
    tried = `${a},${b}`;
    const ops = h.lines.slice(a, h.lines.length - b);
    const old = ops.filter((l) => l.op !== '+').map((l) => l.text);
    // never place a hunk by its line number alone once context has been dropped
    if (!old.length && fuzz) continue;
    for (const loose of indented ? [false] : [false, true]) {
      const strict = !loose && !fuzz;
      const found = locate(loose ? looseKeys : exactKeys, loose ? old.map(squash) : old, from, near + a, !strict);
      if (found.at < 0) continue;
      if (!strict && found.count > 1) {
        ambiguous = true;
        continue;
      }
      const pos = found.at;
      const out: string[] = [];
      let k = pos;
      for (const l of ops) {
        if (l.op === ' ') out.push(lines[k++]);
        else if (l.op === '-') k++;
        else out.push(crlf ? l.text + '\r' : l.text);
      }
      // At the end of the file the "\ No newline" markers decide the final line break; without them an existing
      // file keeps its own, and an empty file gets one, as in git.
      const atEnd = k === lines.length;
      const decides = atEnd && (h.oldNoEol || h.newNoEol || !lines.length);
      const how = [loose && 'whitespace ignored', a + b && `${a + b} edge context line${a + b === 1 ? '' : 's'} not checked`];
      return {
        lines: lines.slice(0, pos).concat(out, lines.slice(k)),
        end: pos + out.length,
        delta: out.length - (k - pos),
        finalNl: decides ? !h.newNoEol : undefined,
        note: loose || a + b ? `matched at line ${pos + 1}, ${how.filter(Boolean).join(', ')}` : undefined,
      };
    }
  }
  return ambiguous ? 'ambiguous' : null;
}

/** Applies a file's hunks in order to its current text; throws naming the hunk that does not match. */
export function applyHunks(path: string, original: string, hunks: Hunk[]): { text: string; notes: string[] } {
  const crlf = (original.match(/\r\n/g) || []).length * 2 > (original.match(/\n/g) || []).length;
  let { lines, finalNl } = splitLines(original, crlf);
  let from = 0;
  let delta = 0;
  const notes: string[] = [];
  hunks.forEach((h, n) => {
    if (!h.lines.some((l) => l.op !== ' ')) return; // unchanged lines only: nothing to apply
    const tag = `hunk ${n + 1} of ${hunks.length} in ${path} (${h.header})`;
    const oldLines = h.lines.filter((l) => l.op !== '+').map((l) => l.text);
    if (!oldLines.length && h.oldStart == null)
      throw new Error(
        `apply_patch: ${tag} has no unchanged or removed lines to place it by. Include 2-3 unchanged lines around the change. Nothing was written.`,
      );
    // "-12,0" inserts after line 12; any other hunk starts at its line
    const near = h.oldStart == null ? from : (oldLines.length ? h.oldStart - 1 : h.oldStart) + delta;
    const placed = placeHunk(lines, h, from, near, crlf, INDENTED.test(path));
    if (placed === 'ambiguous')
      throw new Error(
        `apply_patch: ${tag} does not match exactly, and with whitespace or edge context relaxed it fits more than one place. Include more unchanged lines around the change. Nothing was written.`,
      );
    if (!placed)
      throw new Error(
        `apply_patch: ${tag} does not match the file. Nothing was written.\n${missHint(original, oldLines.join('\n'))}`,
      );
    ({ lines, end: from } = placed);
    delta += placed.delta;
    if (placed.finalNl !== undefined) finalNl = placed.finalNl;
    if (placed.note) notes.push(`Hunk ${n + 1} in ${path} ${placed.note}.`);
  });
  if (crlf && lines.length) {
    const last = lines.length - 1;
    if (finalNl && !lines[last].endsWith('\r')) lines[last] += '\r';
    if (!finalNl && lines[last].endsWith('\r')) lines[last] = lines[last].slice(0, -1);
  }
  return { text: lines.join('\n') + (finalNl && lines.length ? '\n' : ''), notes };
}

/** Content of a file the patch creates: its added and unchanged lines. */
function createdText(hunks: Hunk[]): string {
  const lines = hunks.flatMap((h) => h.lines.filter((l) => l.op !== '-').map((l) => l.text));
  const noEol = hunks.length > 0 && hunks[hunks.length - 1].newNoEol;
  return lines.join('\n') + (lines.length && !noEol ? '\n' : '');
}

/** A deletion that lists the file's lines must list what is really there, or unseen content would be lost. */
function checkDeletion(path: string, text: string, hunks: Hunk[]) {
  const removed = hunks.flatMap((h) => h.lines.filter((l) => l.op !== '+').map((l) => squash(l.text)));
  if (!removed.length) return;
  const have = splitLines(text, false).lines.map((l) => squash(keyOf(l)));
  if (removed.length !== have.length || removed.some((r, i) => r !== have[i]))
    throw new Error(
      `apply_patch: the patch deletes ${path}, but its removed lines do not match the file. Re-read the file or use delete_file. Nothing was written.`,
    );
}

export function applyPatchTool({ self, guard }: ToolContext): ToolSpec {
  return {
    name: 'apply_patch',
    kind: 'edit',
    description:
      'Apply a unified diff to one or more files. Each file needs "--- a/path" and "+++ b/path" headers, then "@@" hunks of " " unchanged, "-" removed and "+" added lines. /dev/null creates or deletes a file. Nothing is written unless every hunk applies.',
    input_schema: {
      type: 'object',
      properties: {
        patch: { type: 'string', description: 'The unified diff text.' },
        path: { type: 'string', description: 'File to patch when the diff has no ---/+++ headers.' },
      },
      required: ['patch'],
    },
    run: async ({ patch, path }: any = {}, agent?: any) => {
      if (typeof patch !== 'string' || !patch.trim()) throw new Error('apply_patch: patch is required.');
      const ws = self.ws;
      const files = parsePatch(patch, path || '');
      if (!files.some((f) => f.hunks.length || f.oldPath === null || f.newPath === null)) throw new Error(FORMAT_HELP);
      // 1. apply everything in memory; any failure stops here with nothing written
      const staged = new Map<string, { before: string | null; after: string | null }>();
      const notes: string[] = [];
      for (const f of files) {
        if (f.unnamed)
          throw new Error(
            'apply_patch: the patch has @@ hunks before any file header. Add "--- a/<path>" and "+++ b/<path>" lines, or pass path.',
          );
        if (f.rename || (f.oldPath && f.newPath && f.oldPath !== f.newPath))
          throw new Error(
            `apply_patch: renames are not supported (${f.oldPath} → ${f.newPath}). Create the new file and delete the old one.`,
          );
        const p = f.newPath ?? f.oldPath;
        if (!p) throw new Error('apply_patch: a file header has no usable path.');
        guard(p);
        const prior = staged.get(p);
        const current = prior ? prior.after : ws.has(p) ? await ws.read(p) : null;
        let after: string | null;
        if (f.oldPath === null) {
          if (current !== null)
            throw new Error(
              `apply_patch: ${p} already exists. Patch it with "--- a/${p}" or replace it with write_file. Nothing was written.`,
            );
          after = createdText(f.hunks);
        } else if (current === null) {
          throw new Error(`apply_patch: ${p} does not exist. To create it use "--- /dev/null". Nothing was written.`);
        } else if (f.newPath === null) {
          checkDeletion(p, current, f.hunks);
          after = null;
        } else {
          const r = applyHunks(p, current, f.hunks);
          after = r.text;
          notes.push(...r.notes);
        }
        staged.set(p, { before: prior ? prior.before : current, after });
      }
      const changed = [...staged].filter(([, s]) => s.before !== s.after);
      if (!changed.length) throw new Error('apply_patch: the patch changes nothing. Nothing was written.');
      // 2. one approval per file, all before any write; deletions use the delete approval
      for (const [p, s] of changed)
        await self.gate(agent, { tool: s.after === null ? 'delete_file' : 'apply_patch', path: p, before: s.before, after: s.after });
      self.checkAbort();
      for (const [p, s] of changed)
        if ((ws.has(p) ? await ws.read(p) : null) !== s.before)
          throw new Error(`apply_patch: ${p} changed while waiting for approval. Nothing was written; re-read it and patch again.`);
      // 3. write
      const done: string[] = [];
      for (const [p, s] of changed) {
        try {
          if (s.after === null) await ws.remove(p);
          else await ws.write(p, s.after);
        } catch (e) {
          const wrote = done.length ? ` Already written: ${done.join(', ')}.` : ' Nothing was written.';
          throw new Error(`apply_patch: writing ${p} failed (${e.message}).${wrote}`);
        }
        done.push(p);
      }
      const rows = changed.map(([p, s]) => {
        if (s.after === null) return `Deleted ${p}`;
        const st = diffStats(s.before, s.after);
        return `${s.before === null ? 'Created' : 'Updated'} ${p} (+${st.add} −${st.del})`;
      });
      const output =
        (changed.length > 1 ? `Patched ${changed.length} files:\n` : '') + [...rows, ...notes].join('\n');
      if (changed.length > 1) return { output };
      const [p, s] = changed[0];
      const diff: ToolDiff = { path: p, before: s.before, after: s.after };
      return { output, diff };
    },
  };
}
