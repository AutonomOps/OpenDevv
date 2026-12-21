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
  /** Double-quoted strings are Kotlin's: `${ … }` holes are code, and triple quotes delimit multi-line raw strings.
   *  Backticks delimit a name. */
  kotlin?: boolean;
  /** With `kotlin`: collects the [start, end) offsets of the contents of each outermost string, holes included. */
  strings?: [number, number][];
}

/** Blanks comments, strings and (optionally) regex literals in C-family source: JS/TS, Go, Java, Kotlin, C#, Rust. */
export function blankC(src: string, o: BlankOpts = {}): string {
  const single = o.single !== false;
  const out = src.split('');
  const n = src.length;
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  /** A string that can have holes: its closing quotes, and how many `$` open a hole (Kotlin's `$$"…"` takes two). */
  interface Template { quote: string; dollars: number }
  // open `${ … }` holes of template literals, innermost last; each counts the braces opened inside it
  const holes: { braces: number; of: Template }[] = [];
  let outer = 0; // where the contents of the outermost string start
  /** Records an outermost string whose contents stop at `end`. One that never closed covers only its first line. */
  const endString = (end: number, closed: boolean): void => {
    if (holes.length || !o.strings) return;
    const nl = closed ? -1 : src.indexOf('\n', outer);
    o.strings.push([outer, nl < 0 ? end : Math.min(end, nl)]);
  };
  /** Template text from `from` to the closing quote (returns the index after it) or to the next `${`. */
  const templateText = (from: number, of: Template): number => {
    const { quote, dollars } = of;
    let j = from;
    while (j < n) {
      const ch = src[j];
      if (ch === '\\' && quote !== '"""') {
        j += 2;
        continue;
      }
      if (ch === '\n' && quote === '"') break; // unterminated single-line string: stop at the line end
      if (src.startsWith(quote, j)) {
        if (quote === '"""') while (src[j + 3] === '"') j++; // extra quotes before the closing three are text
        blank(from, j);
        endString(j, true);
        return j + quote.length;
      }
      if (ch === '$' && (o.templates || o.kotlin)) {
        let k = j;
        while (src[k] === '$') k++;
        if (src[k] === '{' && k - j >= dollars) {
          blank(from, k - 1);
          holes.push({ braces: 0, of });
          return k + 1; // the `${` stays: its brace pairs with the hole's closing one
        }
        j = k;
        continue;
      }
      j++;
    }
    j = Math.min(j, n);
    blank(from, j);
    endString(j, false);
    return j;
  };
  let prev = ''; // last significant character outside comments and strings: tells a regex from a division
  const closingTag = /\/(?:[A-Za-z][\w.:-]*)?\s*>/y;
  let i = 0;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (o.backtick && c === '`') {
      i = templateText(i + 1, { quote: c, dollars: 1 });
      prev = '`';
      continue;
    }
    if (o.kotlin && c === '`') {
      // A name in backticks may hold spaces, quotes and brackets. It is kept as one word, so none of them reads as code.
      const end = src.indexOf('`', i + 1);
      const nl = src.indexOf('\n', i);
      if (end > 0 && (nl < 0 || end < nl)) {
        for (let k = i + 1; k < end; k++) if (!/\w/.test(src[k])) out[k] = '_';
        i = end;
      }
      prev = c;
      i++;
      continue;
    }
    if (o.kotlin && c === '"') {
      const quote = src.startsWith('"""', i) ? '"""' : c;
      let p = i;
      while (src[p - 1] === '$') p--;
      if (!holes.length) outer = i + quote.length;
      i = templateText(i + quote.length, { quote, dollars: Math.max(1, i - p) });
      prev = c;
      continue;
    }
    if (holes.length && (c === '{' || c === '}')) {
      const hole = holes[holes.length - 1];
      if (c === '{') hole.braces++;
      else if (hole.braces === 0) {
        holes.pop();
        i = templateText(i + 1, hole.of); // back inside the template text
        prev = '`';
        continue;
      } else hole.braces--;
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
  if (holes.length) {
    holes.length = 0; // the source ends inside a hole
    endString(n, false);
  }
  return out.join('');
}

/** Blanks the given [start, end) ranges, which are in order and do not overlap. Newlines and lengths are kept. */
export function blankRanges(text: string, ranges: [number, number][]): string {
  let out = '';
  let at = 0;
  for (const [from, to] of ranges) {
    out += text.slice(at, from) + text.slice(from, to).replace(/[^\n]/g, ' ');
    at = to;
  }
  return out + text.slice(at);
}

/** String prefixes whose replacement fields Python evaluates: f-strings and t-strings, raw or not, in any case. */
const FIELD_PREFIX = /^(?:[ft]r?|r[ft])$/i;

/** CPython's limit on nested f-strings (MAXFSTRINGLEVEL). A deeper string is blanked whole, which bounds recursion. */
const MAX_FIELD_NESTING = 150;

/**
 * Blanks comments and string contents in Python (including triple-quoted strings). With `fields`, the code inside the
 * replacement fields of f-strings and t-strings stays: in `f"Result: {retrieve()}"` only the text and braces are
 * blanked, so the call is found like any other. A plain string with the same text is still blanked whole. `strings`
 * collects the [start, end) offsets of every string literal, quotes included.
 */
export function blankPy(src: string, o: { fields?: boolean; strings?: [number, number][] } = {}): string {
  const out = src.split('');
  const n = src.length;
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  // The four helpers below call each other (a field can hold a string, which can hold a field), so they are function
  // declarations: hoisted, and only called from the loop after them.
  let level = 0; // f-strings open around the current position

  /** The string literal whose opening quote is at `i`: blanks its contents and returns the index after it. */
  function literal(i: number): number {
    const c = src[i];
    if (o.fields && level < MAX_FIELD_NESTING) {
      // The prefix is the whole word right before the quote, so `elif"…"` is a plain string, not an f-string. A word of
      // three letters or more is never a prefix, so the look-back stops there.
      let p = i;
      while (p > 0 && i - p < 3 && /\w/.test(src[p - 1])) p--;
      const prefix = src.slice(p, i);
      if (FIELD_PREFIX.test(prefix)) return fString(i, /r/i.test(prefix));
    }
    if (src.startsWith(c + c + c, i)) {
      const e = src.indexOf(c + c + c, i + 3);
      const j = e < 0 ? n : e;
      blank(i + 3, j);
      return j + 3;
    }
    let j = i + 1;
    while (j < n && src[j] !== c && src[j] !== '\n') {
      if (src[j] === '\\') j++;
      j++;
    }
    blank(i + 1, j);
    return j + 1;
  }

  /**
   * An f-string or t-string whose opening quote is at `i`: blanks its text, keeps each replacement field's braces and
   * code, and returns the index after the closing quote. The braces stay so that code from two fields never runs
   * together: blanked, `f"{a}{(b)}"` would read as a call to `a`. `{{` is a literal brace, and outside a raw string
   * `\N{…}` names a character instead of opening a field.
   */
  function fString(i: number, raw: boolean): number {
    const q = src.startsWith(src[i].repeat(3), i) ? src[i].repeat(3) : src[i];
    const single = q.length === 1;
    level++;
    let text = i + q.length; // where the text not blanked yet starts
    let j = text;
    while (j < n && !src.startsWith(q, j)) {
      const ch = src[j];
      if (ch === '\n' && single) break; // unterminated single-line string: stop at the line end
      if (ch === '\\') {
        // A character name ends on its own line; a malformed one does not reach into later code.
        const close = !raw && src.startsWith('N{', j + 1) ? src.indexOf('}', j + 3) : -1;
        const named = close >= 0 && !src.slice(j, close).includes('\n') ? close : -1;
        // A backslash before `{` is literal and the brace still opens a field (Python 3.12+).
        j = named >= 0 ? named + 1 : j + (src[j + 1] === '{' ? 1 : 2);
      } else if (ch === '{' && src[j + 1] === '{') j += 2;
      else if (ch === '{') {
        blank(text, j);
        j = field(j + 1, single);
        if (src[j] !== '}') {
          text = j; // the field never closed: the string ends here, and the code the field ran over stays code
          break;
        }
        j++;
        text = j;
      } else j++;
    }
    blank(text, j);
    level--;
    return j + q.length;
  }

  /**
   * The code of a replacement field from `j` to its closing brace, whose index is returned (or where it stopped when it
   * never closes). Strings and comments in it are blanked like any others. After a top-level `:` comes the format
   * spec, which is text.
   */
  function field(j: number, single: boolean): number {
    let depth = 0;
    while (j < n) {
      const ch = src[j];
      if (ch === '"' || ch === "'") j = literal(j);
      else if (ch === '#') {
        // A comment in a multi-line field (Python 3.12+).
        const e = src.indexOf('\n', j);
        const k = e < 0 ? n : e;
        blank(j, k);
        j = k;
      } else if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        j++;
      } else if ((ch === ')' || ch === ']' || ch === '}') && depth) {
        depth--;
        j++;
      } else if (ch === '\n' && single && !depth) return j; // a half-typed field: the string ends at the line end
      else if (ch === '}') return j;
      else if (ch === ':' && !depth) return formatSpec(j, single);
      else j++;
    }
    return n;
  }

  /**
   * A format spec from its colon at `j` to the field's closing brace, whose index is returned. It is text, apart from
   * nested fields such as the width in `{value:>{width()}}`. In a single-line string it cannot pass the line end.
   */
  function formatSpec(j: number, single: boolean): number {
    let text = j;
    while (j < n && src[j] !== '}' && !(single && src[j] === '\n')) {
      if (src[j] === '{') {
        blank(text, j);
        j = field(j + 1, single);
        if (src[j] !== '}') {
          text = j; // the nested field never closed; the code it ran over stays code
          break;
        }
        text = j + 1;
      }
      j++;
    }
    blank(text, j);
    return j;
  }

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
      const from = i;
      i = literal(i);
      o.strings?.push([from, Math.min(i, n)]);
      continue;
    }
    i++;
  }
  return out.join('');
}

/** A line that starts a Python definition. Neither keyword can appear inside an expression. */
const PY_HEAD = /^\s*(?:async\s+)?(?:def|class)\s/;

/**
 * The lines of blanked Python that continue the statement above them: `out[i]` is true when line `i` (0-based) starts
 * inside a string or a bracket pair, or follows a backslash. Their indentation says nothing about blocks. A bracket
 * that never closes, as in half-typed code, continues nothing, and a definition always starts a statement of its own,
 * so broken code cannot reach into the functions after it.
 */
export function continuedPy(lines: string[], starts: number[], strings: [number, number][]): boolean[] {
  // +1 on the first continued line of a span and -1 after its last one; the running sum is the number of open spans.
  const delta = new Array<number>(lines.length + 1).fill(0);
  const span = (first: number, last: number): void => {
    if (last <= first) return;
    delta[first + 1]++;
    delta[last + 1]--;
  };
  for (const [from, to] of strings) span(lineOf(starts, from) - 1, lineOf(starts, to - 1) - 1);
  let open: { close: string; line: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (PY_HEAD.test(lines[i])) open = []; // a bracket still open here was never closed
    for (const ch of lines[i]) {
      if (ch === '(') open.push({ close: ')', line: i });
      else if (ch === '[') open.push({ close: ']', line: i });
      else if (ch === '{') open.push({ close: '}', line: i });
      else if (open.length && ch === open[open.length - 1].close) span(open.pop()!.line, i);
    }
    if (/\\\r?$/.test(lines[i]) && i + 1 < lines.length) span(i, i + 1);
  }
  let depth = 0;
  return lines.map((line, i) => (depth += delta[i]) > 0 && !PY_HEAD.test(line));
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
