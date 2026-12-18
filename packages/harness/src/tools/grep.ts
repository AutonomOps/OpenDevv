/**
 * OpenDevv-v0/engine/tools/grep.ts
 *
 * The grep tool: a regular-expression search of file contents with optional context lines, a file-name filter and a
 * match cap. Files are read 8 at a time and reported in path order; files over 200 KB are skipped and counted. An
 * invalid regular expression is searched as literal text, and the output says so. The path is a folder boundary:
 * "src" searches src/ but not src2/.
 */
import { SKIP_DIRS, normPath, skipPath } from '../../../workspaces/src/paths';
import { compileGlob, filesUnder, relTo } from './glob';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';
import { clampInt } from './tree';
import { ripgrepShortlist } from './ripgrep';

const PARALLEL = 8;
const MAX_BYTES = 200 * 1024;
const LINE_CHARS = 200;
const DEFAULT_MATCHES = 100;
const MAX_MATCHES = 500;
const MAX_CONTEXT = 10;
/**
 * Characters of a line the expression is tried on. Matching runs synchronously and cannot be interrupted, and its
 * cost grows with the line, so a minified bundle line is searched only in its first part.
 */
const SEARCH_CHARS = 2000;
/**
 * A group that repeats something that itself repeats, such as (a+)+ or (\w*x)*: the shape that makes a regular
 * expression backtrack exponentially on a line that almost matches, which would freeze the app.
 */
const NESTED = /\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)(?:[+*]|\{\d+,\d*\})/;
/** GitHub workspaces fetch every file over the network, so they search fewer. */
const MAX_FILES = { github: 60, other: 2000 };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Runs `fn` over `items` with at most `limit` calls in flight, starting them in order. Once `stop()` is true no new
 * call starts; every started call still finishes, so the finished items always form a prefix of `items`.
 */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>, stop: () => boolean) {
  const out: (R | undefined)[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stop()) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** A line for display: at most 200 characters, starting near the match when the match lies further in. */
function clip(line: string, re: RegExp | null): string {
  if (line.length <= LINE_CHARS) return line;
  const at = re ? Math.max(0, line.slice(0, SEARCH_CHARS).search(re)) : 0;
  const from = at > LINE_CHARS - 60 ? at - 60 : 0;
  return (from ? '…' : '') + line.slice(from, from + LINE_CHARS) + (from + LINE_CHARS < line.length ? '…' : '');
}

/**
 * Output blocks for one file, one per matching line (at most `cap`). Without context a block is the single line
 * "path:12: text". With context, matching lines read "path:12: text", context lines "path-11- text", and "--"
 * separates groups that are not adjacent; a block holds only lines that earlier blocks did not print.
 */
export function matchFile(path: string, text: string, re: RegExp, context: number, cap: number): string[][] {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const hits: number[] = [];
  for (let i = 0; i < lines.length && hits.length < cap; i++)
    if (re.test(lines[i].length > SEARCH_CHARS ? lines[i].slice(0, SEARCH_CHARS) : lines[i])) hits.push(i);
  if (!context) return hits.map((i) => [`${path}:${i + 1}: ${clip(lines[i].trim(), re)}`]);
  const isHit = new Set(hits);
  const blocks: string[][] = [];
  let last = -1;
  for (const i of hits) {
    const block: string[] = [];
    const from = Math.max(0, i - context, last + 1);
    const to = Math.min(lines.length - 1, i + context);
    if (last >= 0 && from > last + 1) block.push('--');
    for (let k = from; k <= to; k++) {
      const mark = isHit.has(k) ? ':' : '-';
      block.push(`${path}${mark}${k + 1}${mark} ${clip(lines[k], isHit.has(k) ? re : null)}`);
    }
    last = Math.max(last, to);
    blocks.push(block);
  }
  return blocks;
}

export function grepTool({ self }: ToolContext): ToolSpec {
  return {
    name: 'grep',
    kind: 'search',
    readOnly: true,
    description:
      'Search file contents with a regular expression. Returns "path:line: text" per match and how many files were searched. Use glob to filter file names (e.g. "*.ts"), context for surrounding lines, flags "i" to ignore case.',
    input_schema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'JavaScript regular expression, e.g. "useState\\(" or "TODO|FIXME".' },
        path: { type: 'string', description: 'Folder or file to search. Omit for the whole workspace.' },
        glob: { type: 'string', description: 'Only files whose names match, e.g. "*.ts" or "src/**/*.css".' },
        flags: { type: 'string', description: 'Regular expression flags; "i" ignores case.' },
        context: { type: 'number', description: `Lines to show before and after each match, 0-${MAX_CONTEXT}.` },
        literal: { type: 'boolean', description: 'Search the pattern as plain text.' },
        max_matches: { type: 'number', description: `Default ${DEFAULT_MATCHES}, at most ${MAX_MATCHES}.` },
      },
      required: ['pattern'],
    },
    run: async (input: any = {}) => {
      const pattern = input.pattern;
      if (typeof pattern !== 'string' || !pattern) throw new Error('grep: pattern is required.');
      // only flags that keep RegExp.test stateless ("g" and "y" would make it skip matches)
      const flags = [...new Set(String(input.flags || '').replace(/[^imsu]/g, ''))].join('');
      let re: RegExp;
      let note = '';
      if (input.literal === true) re = new RegExp(escapeRe(pattern), flags);
      else if (NESTED.test(pattern))
        throw new Error(
          'grep: the pattern repeats a group that itself repeats, such as (a+)+, which can stall the search. Rewrite it without the nested repetition, or set literal: true.',
        );
      else
        try {
          re = new RegExp(pattern, flags);
        } catch (e) {
          re = new RegExp(escapeRe(pattern), flags);
          note = `Not a valid regular expression (${e.message}); searched for the literal text instead.`;
        }
      const ws = self.ws;
      const pre = normPath(input.path || '');
      const nameRe = typeof input.glob === 'string' && input.glob.trim() ? compileGlob('grep', input.glob) : null;
      const context = clampInt(input.context, 0, MAX_CONTEXT, 0);
      const cap = clampInt(input.max_matches, 1, MAX_MATCHES, DEFAULT_MATCHES);
      // Dependency and build folders stay out unless the path or the file filter names one, as in glob.
      const named = (pre + '/' + (nameRe ? input.glob : '')).split('/').some((s: string) => SKIP_DIRS.has(s));
      const all = filesUnder(ws.list(), pre).filter(
        (f) => (named || !skipPath(f.path)) && (!nameRe || nameRe.test(relTo(f.path, pre))),
      );
      if (!all.length) return `No files${pre ? ' under ' + pre : ''}${nameRe ? ' match ' + input.glob : ''}.`;
      const small = all.filter((f) => f.size <= MAX_BYTES);
      // With the host's ripgrep only the files it names are read, so every file can be searched (tools/ripgrep.ts).
      const shortlist = await ripgrepShortlist(self, re, pre, !named);
      const limit = shortlist ? small.length : ws.kind === 'github' ? MAX_FILES.github : MAX_FILES.other;
      let found = 0;
      let scanned = 0;
      const results = await pool(
        shortlist ? small.filter((f) => shortlist.has(f.path)) : small.slice(0, limit),
        PARALLEL,
        async (f) => {
          self.checkAbort();
          let text: string;
          try {
            text = await ws.read(f.path);
          } catch {
            return null; // deleted meanwhile or unreadable: not counted as searched
          }
          scanned++;
          const blocks = matchFile(f.path, text, re, context, cap);
          found += blocks.length;
          return blocks;
        },
        () => found >= cap,
      );
      self.checkAbort();
      const lines: string[] = [];
      let shown = 0;
      let files = 0;
      for (const blocks of results) {
        if (!blocks || !blocks.length || shown >= cap) continue;
        files++;
        if (context && lines.length) lines.push('--');
        const take = blocks.slice(0, cap - shown);
        for (const block of take) lines.push(...block);
        shown += take.length;
      }
      // ripgrep looked at every file it was given; the files it did not name hold no match.
      const searched = shortlist ? small.length : scanned;
      const facts = [`searched ${searched} of ${all.length} file${all.length === 1 ? '' : 's'}${shortlist ? ' with ripgrep' : ''}`];
      if (all.length > small.length) facts.push(`skipped ${all.length - small.length} over 200 KB`);
      if (small.length > limit) facts.push(`stopped at ${limit} files; narrow with path or glob`);
      if (shown >= cap) facts.push(`stopped at ${cap} matches; narrow the pattern or raise max_matches`);
      const body = shown
        ? `${lines.join('\n')}\n[${shown} match${shown === 1 ? '' : 'es'} in ${files} file${files === 1 ? '' : 's'}; ${facts.join('; ')}]`
        : `No matches for ${JSON.stringify(pattern)}. [${facts.join('; ')}]`;
      const output = note ? `${note}\n${body}` : body;
      return { output, meta: { pattern, matches: shown, files, searched, ...(shortlist && { ripgrep: true }) } };
    },
  };
}
