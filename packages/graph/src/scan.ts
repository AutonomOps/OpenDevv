/**
 * opendevv-graph/scan.ts
 *
 * Text helpers shared by the parsers. Source is "blanked" before pattern matching: comments, string contents and
 * regex literals become spaces while newlines and lengths are kept, so every offset still maps 1:1 to the original
 * text and braces inside strings or comments never confuse brace matching.
 */

export interface BlankOpts {
  /** Single quotes delimit strings (false for Rust, where 'a is a lifetime). */
  single?: boolean;
  /** Backticks delimit (multi-line) strings: JS template literals, Go raw strings. */
  backtick?: boolean;
  /** Recognise JS regex literals. */
  regex?: boolean;
  /** Backtick strings are JS template literals: `${ … }` holes are code (nested templates included). */
  templates?: boolean;
}

/** Blanks comments, strings and (optionally) regex literals in C-family source: JS/TS, Go, Java, Kotlin, C#, Rust. */
export function blankC(src: string, o: BlankOpts = {}): string {
  const single = o.single !== false;
  const out = src.split('');
  const n = src.length;
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  // open `${ … }` holes of template literals, innermost last; each counts the braces opened inside it
  const holes: number[] = [];
  /** Template text from `from` to the closing backtick (returns the index after it) or to the next `${`. */
  const templateText = (from: number): number => {
    let j = from;
    while (j < n) {
      const ch = src[j];
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === '`') {
        blank(from, j);
        return j + 1;
      }
      if (o.templates && ch === '$' && src[j + 1] === '{') {
        blank(from, j);
        holes.push(0);
        return j + 2; // the `${` stays: its brace pairs with the hole's closing one
      }
      j++;
    }
    blank(from, n);
    return n;
  };
  let prev = ''; // last significant character outside comments and strings: tells a regex from a division
  const closingTag = /\/(?:[A-Za-z][\w.:-]*)?\s*>/y;
  let i = 0;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (o.backtick && c === '`') {
      i = templateText(i + 1);
      prev = '`';
      continue;
    }
    if (holes.length && (c === '{' || c === '}')) {
      if (c === '{') holes[holes.length - 1]++;
      else if (holes[holes.length - 1] === 0) {
        holes.pop();
        i = templateText(i + 1); // back inside the template text
        prev = '`';
        continue;
      } else holes[holes.length - 1]--;
      prev = c;
      i++;
      continue;
    }
    if (c === '/' && d === '/') {
      const e = src.indexOf('\n', i);
      const j = e < 0 ? n : e;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '/' && d === '*') {
      const e = src.indexOf('*/', i + 2);
      const j = e < 0 ? n : e + 2;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '"' || (c === "'" && single)) {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j++;
        else if (src[j] === '\n') break; // unterminated single-line string: stop at the line end
        j++;
      }
      blank(i + 1, j);
      i = j + 1;
      prev = c;
      continue;
    }
    if (o.regex && c === '/' && src[i - 1] === '<') {
      // A closing JSX element or fragment must not hide code up to the next slash.
      closingTag.lastIndex = i;
      if (closingTag.test(src)) {
        prev = '/';
        i++;
        continue;
      }
    }
    if (o.regex && c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev) || /\b(return|typeof|case|in|of|yield|await)\s*$/.test(src.slice(Math.max(0, i - 8), i)))) {
      let j = i + 1;
      let cls = false;
      while (j < n && src[j] !== '\n') {
        const ch = src[j];
        if (ch === '\\') {
          j += 2;
          continue;
        }
        if (ch === '[') cls = true;
        else if (ch === ']') cls = false;
        else if (ch === '/' && !cls) break;
        j++;
      }
      if (j < n && src[j] === '/') {
        blank(i + 1, j);
        i = j + 1;
        prev = '/';
        continue;
      }
    }
    if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') prev = c;
    i++;
  }
  return out.join('');
}

/** Blanks comments and string contents in Python (including triple-quoted strings). */
export function blankPy(src: string): string {
  const out = src.split('');
  const n = src.length;
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '#') {
      const e = src.indexOf('\n', i);
      const j = e < 0 ? n : e;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      if (src.startsWith(c + c + c, i)) {
        const e = src.indexOf(c + c + c, i + 3);
        const j = e < 0 ? n : e;
        blank(i + 3, j);
        i = j + 3;
        continue;
      }
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        j++;
      }
      blank(i + 1, j);
      i = j + 1;
      continue;
    }
    i++;
  }
  return out.join('');
}

/** Offsets where each line starts. */
export function lineStarts(text: string): number[] {
  const a = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) a.push(i + 1);
  return a;
}

/** 1-based line of an offset (binary search over lineStarts). */
export function lineOf(starts: number[], off: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= off) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** Index of the bracket that closes the one at `open` ({, ( or [), or -1. */
export function matchClose(text: string, open: number): number {
  const o = text[open];
  const c = o === '{' ? '}' : o === '(' ? ')' : ']';
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === o) depth++;
    else if (ch === c) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * After a parameter list: the `{` that opens the body, skipping a return type annotation (generics included).
 * Returns -1 when the declaration ends first (`;`, an `=>` expression body, or nothing within `limit` characters).
 */
export function bodyOpen(text: string, from: number, limit = 400): number {
  let paren = 0;
  let angle = 0;
  const end = Math.min(text.length, from + limit);
  for (let i = from; i < end; i++) {
    const ch = text[i];
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '<') angle++;
    else if (ch === '>' && text[i - 1] !== '=') angle = Math.max(0, angle - 1);
    else if (paren <= 0 && angle === 0) {
      if (ch === '{') return i;
      if (ch === ';') return -1;
      if (ch === '=' && text[i + 1] === '>') return -1;
      if (ch === '=' && text[i + 1] !== '=') return -1; // Kotlin expression body
    }
  }
  return -1;
}

/** End offset of an expression body starting at `from`: the matching bracket of a leading bracket, else the line end. */
export function exprEnd(text: string, from: number): number {
  let i = from;
  while (i < text.length && (text[i] === ' ' || text[i] === '\t')) i++;
  if (text[i] === '(' || text[i] === '{' || text[i] === '[') {
    const e = matchClose(text, i);
    if (e > 0) return e;
  }
  const nl = text.indexOf('\n', i);
  return nl < 0 ? text.length : nl;
}

/** Offsets of the line starts inside (open, close) that are at bracket depth 0 relative to `open`. */
export function topLevelLines(text: string, open: number, close: number): number[] {
  const out: number[] = [];
  let depth = 0;
  for (let i = open + 1; i < close; i++) {
    const ch = text[i];
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    else if (ch === '}' || ch === ')' || ch === ']') depth--;
    else if (ch === '\n' && depth === 0) out.push(i + 1);
  }
  return out;
}

/** The text of one line, starting at offset `s`. */
export function lineAt(text: string, s: number): string {
  const e = text.indexOf('\n', s);
  return text.slice(s, e < 0 ? text.length : e);
}

/** First line of the comment right above `line` (1-based): `//`, `#`, or the first content line of a block comment. */
export function docAbove(lines: string[], line: number): string {
  let i = line - 2;
  while (i >= 0 && /^\s*(@|\[)/.test(lines[i])) i--; // decorators and attributes sit between the comment and the definition
  if (i < 0) return '';
  const t = lines[i].trim();
  if (/^(\/\/|#)/.test(t)) return clip(t.replace(/^(\/\/+|#+)\s?/, ''));
  if (t.endsWith('*/')) {
    let j = i;
    while (j > 0 && !lines[j].includes('/*')) j--;
    for (let k = j; k <= i; k++) {
      const s = lines[k].replace(/\/\*+|\*\/|^\s*\*\s?/g, '').trim();
      if (s && !s.startsWith('@')) return clip(s);
    }
  }
  return '';
}

/** Signature: the definition line as written, cut before the body. */
export function sigOf(lines: string[], line: number): string {
  const t = (lines[line - 1] || '').trim();
  const b = t.indexOf('{');
  return clip((b > 0 ? t.slice(0, b) : t).trim(), 150);
}

export const clip = (s: string, n = 120): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/* ───────────── tokens for search ───────────── */

/** Splits camelCase, PascalCase, snake_case and kebab-case into lower-case words. */
export function splitIdent(s: string): string[] {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
}

export const STOP = new Set(
  'the a an and or of to in on for with by is are be as at it this that from into make makes made should would could can will please let lets want need using use via then than so we i you our your my me show shows all any some each every both new add adds added also only just more most like when where which what how why do does done get set feature page file files code app option options default by-default way'.split(
    ' ',
  ),
);

/** Light stemming so 'tables' matches 'table' and 'saving' matches 'save'. */
export function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** Search terms from free text or identifiers: split, lower-cased, stemmed, stop words removed. */
export function termsOf(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/[A-Za-z_$][\w$]*/g) || []) for (const w of splitIdent(raw)) if (!STOP.has(w)) out.push(stem(w));
  return out;
}

/** FNV-1a hash of the text plus its length, as a short string (cache key for parse facts). */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + '.' + text.length.toString(36);
}
