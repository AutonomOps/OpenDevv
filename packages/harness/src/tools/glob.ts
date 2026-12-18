/**
 * OpenDevv-v0/engine/tools/glob.ts
 *
 * The glob tool, and the pattern compiler that grep's file filter shares. Patterns support ** (any number of
 * folders), * and ? (within one name), [abc] and [!abc] classes, {a,b} alternatives and \ escapes. A pattern without
 * "/" matches file names at any depth, as in ignore files; a pattern with "/" starts at the search folder.
 */
import { SKIP_DIRS, normPath, skipPath } from '../../../workspaces/src/paths';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';

const MAX_RESULTS = 500;

/** Entries at or below a folder ("" means the whole workspace). A path naming a single file selects that file. */
export function filesUnder<T extends { path: string }>(list: T[], pre: string): T[] {
  return pre ? list.filter((f) => f.path === pre || f.path.startsWith(pre + '/')) : list;
}

/** A path relative to the search folder; patterns are matched against this. */
export const relTo = (path: string, pre: string) => (pre && path.startsWith(pre + '/') ? path.slice(pre.length + 1) : path);

const escapeChar = (c: string) => (/[.*+?^${}()|[\]\\]/.test(c) ? '\\' + c : c);

/** Index of the "]" closing the class opened at `open`, or -1. A "]" right after "[" or "[!" is literal. */
function classEnd(glob: string, open: number): number {
  let i = open + 1;
  if (glob[i] === '!' || glob[i] === '^') i++;
  if (glob[i] === ']') i++;
  for (; i < glob.length; i++) {
    if (glob[i] === '\\') i++;
    else if (glob[i] === ']') return i;
  }
  return -1;
}

/** For the "{" at `open`: the index of its matching "}" and the top-level alternatives, or null when unbalanced. */
function braceParts(glob: string, open: number): { end: number; parts: string[] } | null {
  const parts: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < glob.length; i++) {
    const c = glob[i];
    if (c === '\\') i++;
    else if (c === '[') i = Math.max(i, classEnd(glob, i));
    else if (c === '{') depth++;
    else if (c === '}' && depth) depth--;
    else if (c === '}') {
      parts.push(glob.slice(start, i));
      return { end: i, parts };
    } else if (c === ',' && !depth) {
      parts.push(glob.slice(start, i));
      start = i + 1;
    }
  }
  return null;
}

/** The body of a [...] class as regex source; escaped characters stay literal, a bare "-" keeps its range meaning. */
function classBody(body: string): string {
  let out = '';
  for (let k = 0; k < body.length; k++) {
    let ch = body[k];
    if (ch === '\\' && k + 1 < body.length) ch = body[++k];
    else if (ch === '-') {
      out += '-';
      continue;
    }
    out += /[\\\][^-]/.test(ch) ? '\\' + ch : ch;
  }
  return out;
}

/** Glob syntax to regex source. `segStart` says whether the text begins a path segment (for "**" handling). */
function translate(glob: string, segStart: boolean): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    const atSeg = i === 0 ? segStart : glob[i - 1] === '/';
    if (c === '\\') {
      out += i + 1 < glob.length ? escapeChar(glob[++i]) : '\\\\';
    } else if (c === '*') {
      let j = i;
      while (glob[j + 1] === '*') j++;
      if (j === i) out += '[^/]*';
      // "**/" as a whole segment spans any number of folders, including none
      else if (atSeg && glob[j + 1] === '/') {
        out += '(?:[^/]*/)*';
        j++;
      }
      // any other "**" crosses folders: "src/**" is everything below src, "src/**.ts" every .ts file in it
      else out += '.*';
      i = j;
    } else if (c === '?') {
      out += '[^/]';
    } else if (c === '[') {
      const end = classEnd(glob, i);
      if (end < 0) out += '\\[';
      else {
        const body = glob.slice(i + 1, end);
        const negate = body[0] === '!' || body[0] === '^';
        out += negate ? `[^/${classBody(body.slice(1))}]` : `[${classBody(body)}]`;
        i = end;
      }
    } else if (c === '{') {
      const b = braceParts(glob, i);
      if (!b) out += '\\{';
      else {
        out += '(?:' + b.parts.map((part) => translate(part, atSeg)).join('|') + ')';
        i = b.end;
      }
    } else out += escapeChar(c);
  }
  return out;
}

/**
 * Compiles a glob into a RegExp tested against a slash-separated path relative to the search folder. A leading "./"
 * or "/" is dropped, and a trailing "/" means everything below that folder. Throws on an invalid class range.
 */
export function globToRegExp(pattern: string, ignoreCase = false): RegExp {
  let p = String(pattern).trim().replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
  if (p.endsWith('/')) p += '**';
  const anywhere = !p.includes('/');
  return new RegExp('^' + (anywhere ? '(?:[^/]*/)*' : '') + translate(p, true) + '$', ignoreCase ? 'i' : '');
}

/** Compiles a pattern for a tool, turning a syntax error into a message that names the tool and the pattern. */
export function compileGlob(tool: string, pattern: string, ignoreCase = false): RegExp {
  try {
    return globToRegExp(pattern, ignoreCase);
  } catch (e) {
    throw new Error(`${tool}: invalid glob pattern ${JSON.stringify(pattern)} (${e.message}).`);
  }
}

export function globTool({ self }: ToolContext): ToolSpec {
  return {
    name: 'glob',
    kind: 'search',
    readOnly: true,
    description:
      'Find files by name pattern. ** spans folders, * and ? match inside one name, {a,b} lists choices. A pattern without "/" matches names at any depth. Returns sorted paths, at most 500.',
    input_schema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'For example "**/*.test.ts", "src/**/{index,main}.ts" or "*.md".' },
        path: { type: 'string', description: 'Folder to search in. Omit for the whole workspace.' },
      },
      required: ['pattern'],
    },
    run: async ({ pattern, path }: any = {}) => {
      if (typeof pattern !== 'string' || !pattern.trim())
        throw new Error('glob: pattern is required, for example "**/*.ts".');
      const pre = normPath(path || '');
      const files = filesUnder(self.ws.list(), pre);
      // Scans already leave out dependency and build folders (paths.ts). Files written there later stay hidden
      // too, unless the pattern or the folder names one of them.
      const named = (pre + '/' + pattern).split('/').some((s) => SKIP_DIRS.has(s));
      const visible = named ? files : files.filter((f) => !skipPath(f.path));
      const exact = compileGlob('glob', pattern);
      let hits = visible.filter((f) => exact.test(relTo(f.path, pre)));
      let note = '';
      if (!hits.length) {
        const loose = compileGlob('glob', pattern, true);
        hits = visible.filter((f) => loose.test(relTo(f.path, pre)));
        if (hits.length) note = `No exact-case match for ${pattern}. These match when case is ignored:\n`;
      }
      if (!hits.length) {
        const rooted = pattern.includes('/') && !/^(?:\.\/)?\*\*/.test(pattern.trim());
        const tip = rooted
          ? ` Patterns with "/" start at ${pre || 'the workspace root'}; try "**/${pattern.trim().replace(/^(?:\.?\/)+/, '')}".`
          : '';
        return `No files match ${pattern}${pre ? ' under ' + pre : ''}.${tip}`;
      }
      const more = hits.length > MAX_RESULTS;
      return (
        note +
        hits
          .slice(0, MAX_RESULTS)
          .map((f) => f.path)
          .join('\n') +
        (more ? `\n[${hits.length} files; showing the first ${MAX_RESULTS}. Narrow the pattern or pass path.]` : '')
      );
    },
  };
}
