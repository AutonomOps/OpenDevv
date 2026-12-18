/**
 * packages/harness/src/verify/placeholders.ts
 *
 * Placeholder text a person would see, for the built-in gates (enhance.ts runGates). In a live run Solo ended "done"
 * with two of its views rendering `<p>Working on it...</p>`: every check passed, since a placeholder page has no
 * console error and no syntax error. This finds such text in the HTML and JavaScript an agent changed and hands it
 * back as unfinished work.
 *
 * Only text a person sees counts. In an HTML file that is the text between tags, with comments, scripts, styles and
 * attribute values (placeholder="…", title="…") left out; in JavaScript, string and template literals that hold markup,
 * as a page builds its views from them, a template read whole across its ${…} parts. A literal without markup is code
 * (an error message, a key, a log line) and never counts. The tests are whole phrases on a short line of text, such as
 * "Coming soon" or "This page is under construction", so the words inside a real sentence ("Final exams are coming
 * soon") do not count, nor a bare "TODO" or "TBD" (a task board's column, a date to be set). Placeholder text the file
 * had before the change, and phrases the person's request names ("a coming soon page"), are left alone.
 */
import { parse } from 'acorn';

/** Tags that start a new line of text; the text inside any other tag (a, b, em, span, label…) joins its neighbours. */
const BLOCK = new Set(
  ('address article aside blockquote body br button caption dd details dialog div dl dt fieldset figcaption figure footer ' +
    'form h1 h2 h3 h4 h5 h6 head header hr html img input legend li main nav ol optgroup option p pre section select ' +
    'summary table tbody td textarea tfoot th thead title tr ul').split(' '),
);
const TAG = /<\/?([a-zA-Z][\w-]*)(?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>/g;
const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });
/** Markup in a JavaScript literal: an opening or closing tag. */
const MARKUP = /<\/?[a-zA-Z][\w-]*[\s/>]/;
/** Script types that are JavaScript. */
const JS_TYPE = /^(|module|(text|application)\/(x-)?(java|ecma)script)$/i;

/** The lines of text a person sees in a piece of HTML: comments, scripts, styles and attributes left out. */
function htmlLines(html: string): string[] {
  const body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const lines: string[] = [];
  let line = '';
  let at = 0;
  const end = () => {
    const text = decode(line).replace(/\s+/g, ' ').trim();
    if (text) lines.push(text);
    line = '';
  };
  for (const m of body.matchAll(TAG)) {
    line += body.slice(at, m.index);
    at = m.index! + m[0].length;
    if (BLOCK.has(m[1].toLowerCase())) end();
  }
  line += body.slice(at);
  end();
  return lines;
}

/** Collects the string and template literals under `node` that hold markup. */
function collect(node: any, out: string[]) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'Literal') {
    if (typeof node.value === 'string' && MARKUP.test(node.value)) out.push(node.value);
    return;
  }
  if (node.type === 'TemplateLiteral') {
    // One text across its ${…} parts, so a tag the parts split ("<button onclick=\"remove(" … ")\">Delete") stays whole.
    const text = node.quasis.map((q: any) => q.value.cooked ?? q.value.raw).join(' ');
    if (MARKUP.test(text)) out.push(text);
    for (const e of node.expressions) collect(e, out);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc') continue;
    if (Array.isArray(value)) for (const child of value) collect(child, out);
    else if (value && typeof (value as any).type === 'string') collect(value, out);
  }
}

/** The string and template literals of a script that hold markup, in source order, or none if it does not parse. */
function scriptMarkup(code: string): string[] {
  for (const sourceType of ['module', 'script'] as const) {
    try {
      const out: string[] = [];
      collect(parse(code, { ecmaVersion: 'latest', sourceType, allowHashBang: true }), out);
      return out;
    } catch {
      // a classic script can break module rules (with, octal escapes); one that does not parse is the syntax gate's
    }
  }
  return [];
}

/** The lines of text a person would see from a changed file: HTML's text and its scripts' markup, or a script's markup. */
export function visibleLines(path: string, text: string): string[] {
  if (/\.(m?js|cjs)$/i.test(path)) return scriptMarkup(text).flatMap(htmlLines);
  if (!/\.html?$/i.test(path)) return [];
  const scripts = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs) && JS_TYPE.test(attrs.match(/\btype\s*=\s*["']?([^"'\s>]*)/i)?.[1] ?? ''))
    .flatMap(([, , code]) => scriptMarkup(code));
  return [...htmlLines(text), ...scripts.flatMap(htmlLines)];
}

/** Words of a short line, for the phrase tests: lower case, plain apostrophes, punctuation as spaces. */
const words = (line: string) =>
  line.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();

const THING = '(?:page|pages|section|feature|features|view|screen|tab|module|area|part|content|functionality|tool|report|reports|dashboard)';
/** Each kind of placeholder: the phrase a request may name to want it, and its test on a line's words or the line itself. */
const KINDS: { phrase: string; test: (w: string, line: string) => boolean }[] = [
  { phrase: 'working on it', test: (w) => /^(?:(?:we're|we are|i'm|i am|still)\s+){0,2}working on (?:it|this)$/.test(w) },
  {
    phrase: 'coming soon',
    test: (w, line) =>
      /^(?:more\s+)?coming soon$/.test(w) ||
      new RegExp(`^(?:(?:this|the|our)\\s+)?(?:[\\p{L}-]+\\s+){0,2}${THING}\\s+(?:is\\s+|are\\s+|will be\\s+)?coming soon$`, 'u').test(w) ||
      /^[\p{L}][\p{L} ]{0,29}\s*[:\-–—(]\s*coming soon[\s).!…]*$/iu.test(line),
  },
  { phrase: 'not implemented', test: (w) => /^(?:(?:this|the)\s+)?(?:[\p{L}-]+\s+){0,2}(?:(?:is|are)\s+)?not (?:yet )?implemented(?: yet)?$/u.test(w) },
  { phrase: 'under construction', test: (w) => /^(?:(?:this|the|our)\s+)?(?:[\p{L}-]+\s+){0,2}(?:(?:is|are)\s+)?(?:currently\s+|still\s+)?under construction$/u.test(w) },
  { phrase: 'lorem ipsum', test: (w) => /^lorem ipsum\b/.test(w) },
  { phrase: 'placeholder', test: (w) => /^(?:this is\s+)?(?:some\s+)?placeholder (?:text|content|page|section|data|copy)$/.test(w) },
  { phrase: 'goes here', test: (w) => /^(?:your\s+)?(?:content|text|copy|description|image|chart|table|form)\s+goes here$/.test(w) },
  // In capitals with a colon or dash: a note left for later, not a task board's "Todo" column or its items.
  { phrase: 'todo', test: (_w, line) => /^TODO\s*[:\-–—]/.test(line) },
  { phrase: 'fixme', test: (_w, line) => /^FIXME\b/.test(line) },
];

/** The kind of placeholder a line of visible text is, if any. A line of more than twelve words is a sentence. */
function placeholderKind(line: string, request: string) {
  const w = words(line);
  if (!w) return null;
  const kind = KINDS.find((k) => (w.split(' ').length <= 12 || k.phrase === 'lorem ipsum') && k.test(w, line));
  return kind && !request.includes(kind.phrase) ? kind : null;
}

/** How often each line occurs. */
const tally = (lines: string[]) => lines.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map<string, number>());

/**
 * The placeholder lines a change adds to a file, each with how often it occurs beyond the count it had before: the
 * gate's issue message, or '' when there are none. `request` is the person's request: a phrase it names is wanted.
 */
export function placeholderIssue(path: string, after: string, before: string | null = null, request = ''): string {
  const asked = String(request || '').toLowerCase();
  const had = tally(before ? visibleLines(path, before) : []);
  const found = [...tally(visibleLines(path, after))]
    .map(([line, n]) => ({ line, n: n - (had.get(line) || 0) }))
    .filter(({ line, n }) => n > 0 && placeholderKind(line, asked));
  if (!found.length) return '';
  const quoted = found.slice(0, 4).map(({ line, n }) => `"${line.length > 80 ? line.slice(0, 77) + '…' : line}"${n > 1 ? ` (${n} places)` : ''}`);
  const more = found.length > 4 ? ` and ${found.length - 4} more` : '';
  return `Shows placeholder text a person would see: ${quoted.join(', ')}${more}. This is unfinished work: build what it stands in for.`;
}
