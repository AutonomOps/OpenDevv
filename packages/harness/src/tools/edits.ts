/**
 * OpenDevv-v0/engine/tools/edits.ts
 *
 * multi_edit, plus the helpers that make a failed edit easy to fix: numbered lines in read_file's format, and a
 * nearest-match finder that points at the text the model most likely meant. multi_edit applies its edits in order to
 * an in-memory copy, so either every edit applies and the file is written once after one approval, or nothing is.
 */
import { diffStats } from '../../../workspaces/src/diff';
import { normPath } from '../../../workspaces/src/paths';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';

const MAX_EDITS = 100;
const HINT_LINES = 12;
/** Needle lines shorter than this ("}", "end", blank) are too common to place a match by. */
const MIN_VOTE = 4;

/** Lines with right-aligned 1-based numbers, the format read_file uses when line numbers are on: "  12│text". */
export function numberLines(lines: string[], first = 1): string {
  const width = Math.max(4, String(first + lines.length - 1).length);
  return lines.map((line, i) => `${String(first + i).padStart(width)}│${line}`).join('\n');
}

const stripCr = (s: string) => (s.endsWith('\r') ? s.slice(0, -1) : s);
const squash = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Similarity of two strings from the character pairs they share (Dice coefficient), 0 to 1. */
function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const pairs = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const p = a.slice(i, i + 2);
    pairs.set(p, (pairs.get(p) || 0) + 1);
  }
  let shared = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const p = b.slice(i, i + 2);
    const n = pairs.get(p);
    if (n) {
      shared++;
      pairs.set(p, n - 1);
    }
  }
  return (2 * shared) / (a.length + b.length - 2);
}

/** A 0-based, inclusive line range; `whitespace` is true when it equals the needle except for whitespace. */
export interface Nearest {
  from: number;
  to: number;
  whitespace: boolean;
}

/**
 * Where `needle` most likely sits in `text` when it is not there verbatim. Each needle line votes for an offset
 * wherever it appears in the file ignoring whitespace (short lines do not vote) and the best-supported offset wins.
 * Without votes, the file line most similar to the needle's first meaningful line wins if it is similar enough.
 */
export function nearestMatch(text: string, needle: string): Nearest | null {
  const lines = text.split('\n').map(stripCr);
  const want = needle.split('\n').map(stripCr);
  while (want.length > 1 && !want[0].trim()) want.shift();
  while (want.length > 1 && !want[want.length - 1].trim()) want.pop();
  const keys = want.map(squash);
  const where = new Map<string, number[]>();
  lines.forEach((line, i) => {
    const k = squash(line);
    if (k.length < MIN_VOTE) return;
    const at = where.get(k);
    if (at) at.push(i);
    else where.set(k, [i]);
  });
  const votes = new Map<number, number>();
  keys.forEach((k, j) => {
    for (const i of where.get(k) || []) votes.set(i - j, (votes.get(i - j) || 0) + 1);
  });
  let best = 0;
  let score = 0;
  for (const [offset, n] of votes)
    if (n > score || (n === score && offset < best)) {
      best = offset;
      score = n;
    }
  const voters = keys.filter((k) => k.length >= MIN_VOTE).length;
  if (score && score * 3 >= voters) {
    const from = Math.max(0, best);
    const to = Math.min(lines.length - 1, best + want.length - 1);
    const whitespace = to - from + 1 === want.length && lines.slice(from, to + 1).every((l, j) => squash(l) === keys[j]);
    return { from, to, whitespace };
  }
  const probe = keys.find((k) => k.length >= MIN_VOTE) ?? keys[0];
  if (!probe) return null;
  let line = -1;
  let top = 0;
  lines.forEach((l, i) => {
    const s = similarity(squash(l), probe);
    if (s > top) {
      top = s;
      line = i;
    }
  });
  if (top < 0.5) return null;
  const from = Math.max(0, line - keys.indexOf(probe));
  return { from, to: Math.min(lines.length - 1, from + want.length - 1), whitespace: false };
}

/** A hint for text that was not found: the nearest lines, numbered as read_file shows them, or advice to re-read. */
export function missHint(text: string, needle: string): string {
  const near = nearestMatch(text, needle);
  if (!near) return 'No similar text in the file. Re-read it and copy the exact text, whitespace included.';
  const lines = text.split('\n').map(stripCr);
  const last = Math.min(near.to, near.from + HINT_LINES - 1);
  const one = near.from === near.to;
  const range = one ? `line ${near.from + 1}` : `lines ${near.from + 1}-${near.to + 1}`;
  const title = near.whitespace
    ? `The text at ${range} ${one ? 'matches' : 'match'} except for whitespace:`
    : `Closest text, ${range}:`;
  const shown = numberLines(lines.slice(near.from, last + 1), near.from + 1) + (last < near.to ? '\n…' : '');
  return `${title}\n${shown}\nCopy the text after "│" exactly, whitespace included.`;
}

/** True when every line break in the text is CRLF; edits written with "\n" are then converted to match. */
const isCrlf = (text: string) => text.includes('\r\n') && !/(^|[^\r])\n/.test(text);
const toCrlf = (s: string) => s.replace(/\r?\n/g, '\r\n');

/**
 * Applies `edits` in order and returns the new text, or throws naming the first edit that fails. Each old_string
 * must occur exactly once (or replace_all must be set) in the text as the earlier edits left it.
 */
export function applyEdits(path: string, text: string, edits: any[]): string {
  const crlf = isCrlf(text);
  let cur = text;
  edits.forEach((e, k) => {
    const tag = edits.length > 1 ? `edit ${k + 1} of ${edits.length}` : 'the edit';
    const fail = (why: string) => new Error(`multi_edit: ${tag} ${why} Nothing was written.`);
    if (!e || typeof e.old_string !== 'string' || typeof e.new_string !== 'string')
      throw fail('needs old_string and new_string as text.');
    if (!e.old_string) throw fail('has an empty old_string. Use write_file to create a file.');
    if (e.old_string === e.new_string) throw fail('has the same old_string and new_string.');
    const all = e.replace_all === true || e.replace_all === 'true';
    const oldText = crlf ? toCrlf(e.old_string) : e.old_string;
    const newText = crlf ? toCrlf(e.new_string) : e.new_string;
    const count = cur.split(oldText).length - 1;
    if (!count)
      throw new Error(
        `multi_edit: ${tag}: old_string not found in ${path}${k ? ' after the earlier edits' : ''}. Nothing was written.\n` +
          missHint(cur, e.old_string),
      );
    if (count > 1 && !all)
      throw fail(`matches ${count} places in ${path}. Include more surrounding lines or set replace_all.`);
    cur = all ? cur.split(oldText).join(newText) : cur.replace(oldText, () => newText);
  });
  return cur;
}

export function multiEditTool({ self, guard }: ToolContext): ToolSpec {
  return {
    name: 'multi_edit',
    kind: 'edit',
    description:
      'Make several exact-text replacements in one file. Edits apply in order, each to the result of the one before. If any edit fails nothing is written. One approval covers the file.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        edits: {
          type: 'array',
          description: 'Replacements in order. old_string must match once unless replace_all is true.',
          items: {
            type: 'object',
            properties: {
              old_string: { type: 'string' },
              new_string: { type: 'string' },
              replace_all: { type: 'boolean' },
            },
            required: ['old_string', 'new_string'],
          },
        },
      },
      required: ['path', 'edits'],
    },
    run: async ({ path, edits }: any = {}, agent?: any) => {
      const p = normPath(path);
      if (!p) throw new Error('multi_edit: path is required.');
      let list = edits;
      // JSON tool mode can deliver the list as a JSON string
      if (typeof list === 'string')
        try {
          list = JSON.parse(list);
        } catch {
          list = null;
        }
      if (!Array.isArray(list) || !list.length)
        throw new Error('multi_edit: edits must be a non-empty list of {old_string, new_string}.');
      if (list.length > MAX_EDITS) throw new Error(`multi_edit: at most ${MAX_EDITS} edits per call.`);
      guard(p);
      const before = await self.ws.read(p);
      const after = applyEdits(p, before, list);
      if (after === before) throw new Error(`multi_edit: the edits leave ${p} unchanged. Nothing was written.`);
      await self.gate(agent, { tool: 'multi_edit', path: p, before, after });
      self.checkAbort();
      await self.ws.write(p, after);
      const st = diffStats(before, after);
      const n = list.length;
      return {
        output: `Edited ${p}: ${n} edit${n === 1 ? '' : 's'} (+${st.add} −${st.del})`,
        diff: { path: p, before, after },
      };
    },
  };
}
