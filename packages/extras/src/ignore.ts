/**
 * extras/ignore.ts
 *
 * Glob patterns for the Extras tools: `.gitignore` rules (read while a folder is scanned, so ignored files never load)
 * and the exclude field in Amplify Prompt. The supported syntax is the common subset of gitignore:
 *   *      any run of characters except '/'          **   any run including '/' (whole segments)
 *   ?      one character except '/'                  [a-z] character classes ([!a] negates)
 *   a leading '/' (or any '/' inside the pattern) anchors it to the folder holding the rules; a pattern without '/'
 *   matches at any depth; a trailing '/' matches folders only; '!' re-includes; '#' starts a comment; '\#' and '\!'
 *   escape them. The last matching rule wins, as in git. Everything inside a matched folder is matched too.
 */

export interface IgnoreRule {
  /** Matches the path itself (relative to `base`). */
  re: RegExp;
  /** Matches anything inside a folder the pattern names. */
  inside: RegExp;
  neg: boolean;
  dirOnly: boolean;
  /** Folder the rule applies to, with a trailing slash ('' = project root). */
  base: string;
  /** The pattern as written, for explanations. */
  source: string;
}

const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The regular-expression body for one glob (no anchors). */
function globBody(g: string): string {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const atStart = i === 0 || g[i - 1] === '/';
        if (atStart && g[i + 2] === '/') {
          re += '(?:.*/)?'; // '**/' = any number of leading folders, including none
          i += 2;
        } else {
          re += '.*';
          i++;
        }
        continue;
      }
      re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '[') {
      const end = g.indexOf(']', i + 2);
      if (end > i) {
        re += '[' + g.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\') + ']';
        i = end;
      } else re += '\\[';
    } else if (c === '\\' && i + 1 < g.length) re += esc(g[++i]);
    else re += esc(c);
  }
  return re;
}

/** One rule from one pattern line; null for blank lines and comments. */
export function parseRule(line: string, base = ''): IgnoreRule | null {
  // Trailing spaces are dropped unless the last one is escaped ('a\ ' keeps one space).
  let g = /\\ $/.test(line) ? line.replace(/\\ $/, ' ') : line.replace(/\s+$/, '');
  if (!g || g.startsWith('#')) return null;
  let neg = false;
  if (g.startsWith('!')) {
    neg = true;
    g = g.slice(1);
  } else if (g.startsWith('\\!') || g.startsWith('\\#')) g = g.slice(1);
  const dirOnly = g.endsWith('/');
  g = g.replace(/\/+$/, '');
  if (!g) return null;
  const anchored = g.startsWith('/') || g.includes('/');
  g = g.replace(/^\//, '');
  const body = (anchored ? '^' : '^(?:.*/)?') + globBody(g);
  return { re: new RegExp(body + '$'), inside: new RegExp(body + '/.+$'), neg, dirOnly, base, source: line.trim() };
}

/** A set of rules from any number of .gitignore files (or an exclude field). */
export class IgnoreSet {
  rules: IgnoreRule[] = [];

  /** Adds the rules of one file; `base` is the folder holding it ('' or 'src/'). Returns how many rules were added. */
  add(text: string, base = ''): number {
    let n = 0;
    for (const line of String(text || '').split(/\r?\n/)) {
      const r = parseRule(line, base);
      if (r) {
        this.rules.push(r);
        n++;
      }
    }
    return n;
  }

  get size(): number {
    return this.rules.length;
  }

  /** The rule that decides `path` (the last one that matches), or null when none does. */
  ruleFor(path: string, isDir = false): IgnoreRule | null {
    let hit: IgnoreRule | null = null;
    for (const r of this.rules) {
      if (r.base && !path.startsWith(r.base)) continue;
      const rel = r.base ? path.slice(r.base.length) : path;
      if ((r.re.test(rel) && (!r.dirOnly || isDir)) || r.inside.test(rel)) hit = r;
    }
    return hit;
  }

  /** True when the last matching rule ignores `path`. */
  ignored(path: string, isDir = false): boolean {
    const r = this.ruleFor(path, isDir);
    return !!r && !r.neg;
  }
}

/** Patterns typed in a field: commas or new lines separate them. */
export function splitPatterns(s: string): string[] {
  return String(s || '')
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** An IgnoreSet for a list of patterns (null when the list is empty). */
export function patternSet(patterns: string[]): IgnoreSet | null {
  if (!patterns.length) return null;
  const s = new IgnoreSet();
  s.add(patterns.join('\n'));
  return s.size ? s : null;
}
