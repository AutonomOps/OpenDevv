/**
 * packages/harness/src/verify/placeholders.ts
 *
 * Placeholder text a person would see, for the built-in gates (enhance.ts runGates). In a live run Solo ended "done"
 * with two of its views rendering `<p>Working on it...</p>`: every check passed, since a placeholder page has no
 * console error and no syntax error. This finds such text in the HTML and JavaScript an agent changed and hands it
 * back as unfinished work.
 *
 * A wrong report costs more than a missed one: it sends the agent to rewrite what the person asked for. So a line of
 * text counts only when the whole of it is a placeholder phrase, such as "Coming soon" or "This page is under
 * construction": never the words inside a sentence or a label ("Final exams are coming soon", "Dark mode (coming
 * soon)"), and never TODO or FIXME, which task boards and trackers show as content. A line is the text of an element
 * with its inline parts ("<li><b>TODO</b>: write</li>" is one line).
 *
 * Only text a person sees counts: comments, scripts, styles, attribute values and templates are left out, and so is
 * every element that is hidden (hidden, inert, aria-hidden, display: none, a closed dialog). So is text that reports
 * progress or labels a thing rather than standing in for a view: a status or live region (role="status", aria-live,
 * aria-busy), a loader, spinner or skeleton, a badge, pill or tag, a table cell, code. Beside a loading indicator
 * ("<span class="spin"></span> Working on it...") a loading phrase is a loading message. In JavaScript, string and
 * template literals that hold markup count, as a page builds its views from them, a template read whole across its
 * ${…} parts; a literal whose only text is a loading phrase is the message a script shows while data loads.
 *
 * Placeholder text the file had when the run started, and phrases the person's request names ("a coming soon page",
 * "a Coming-Soon badge"), are left alone. The scan reads each file once from start to end: no pattern backtracks.
 */
import { parse } from 'acorn';

/** Tags that start a new line of text; the text inside any other tag (a, b, em, span, label…) joins its neighbours. */
const BLOCK = new Set(
  ('address article aside blockquote body br button caption dd details dialog div dl dt fieldset figcaption figure footer ' +
    'form h1 h2 h3 h4 h5 h6 head header hr html img input legend li main nav ol optgroup option p pre section select ' +
    'summary table tbody td textarea tfoot th thead title tr ul').split(' '),
);
/** Elements whose text is never placeholder text: not shown, a form's choices, table data or code. */
const QUIET_TAGS = new Set('template select option optgroup datalist td th code pre kbd samp var del s strike svg math canvas object iframe progress meter'.split(' '));
/** Elements without content. */
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
/** Elements whose content is text, not markup. */
const RAW = new Set('script style noscript textarea title xmp noembed noframes'.split(' '));
/** Start tags that end an open paragraph, as a browser ends it. */
const ENDS_P = new Set('address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre section table ul'.split(' '));
/** Start tags that end an open element of the same kind ("<li>one<li>two"). */
const ENDS_SAME = new Set('li dt dd tr td th option'.split(' '));
/** Class and id words of an element that reports progress or labels a thing. */
const LABEL_WORDS = new Set('loading loader spinner spin busy progress pending skeleton status toast badge pill chip ribbon tag label'.split(' '));
/** Of those, the ones that show work in progress: their siblings' loading phrases are a loading message. */
const LOADING_WORDS = new Set('loading loader spinner spin busy progress pending skeleton'.split(' '));
/** Roles of a region that reports progress or state as it changes. */
const LIVE_ROLES = new Set('status alert progressbar log timer marquee tooltip'.split(' '));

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
const SPACE = /\s/;

/** An open element: `quiet` when its text does not count, `busy` when a loading indicator sits in it. */
interface Open { tag: string; quiet: boolean; busy: boolean }
/** A line of visible text; `loading` when it is a loading message's place (beside a spinner, alone in a script's literal). */
interface Line { text: string; loading: boolean }

/** The attributes of a start tag, from just after its name to its '>'; `end` is -1 when the tag never ends. */
function readTag(html: string, i: number): { attrs: Map<string, string>; end: number } {
  const attrs = new Map<string, string>();
  while (i < html.length) {
    const c = html[i];
    if (c === '>') return { attrs, end: i + 1 };
    if (c === '/' || SPACE.test(c)) { i++; continue; }
    let j = i;
    while (j < html.length && !/[\s=>/]/.test(html[j])) j++;
    const name = html.slice(i, j).toLowerCase();
    for (i = j; i < html.length && SPACE.test(html[i]); ) i++;
    let value = '';
    if (html[i] === '=') {
      for (i++; i < html.length && SPACE.test(html[i]); ) i++;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close < 0) return { attrs, end: -1 };
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        for (j = i; j < html.length && !/[\s>]/.test(html[j]); ) j++;
        value = html.slice(i, j);
        i = j;
      }
    }
    if (name && !attrs.has(name)) attrs.set(name, value);
  }
  return { attrs, end: -1 };
}

/** The class and id words of an element, lower case: "fa-spinner" and "loadingMsg" give "spinner" and "loading". */
const nameWords = (attrs: Map<string, string>) =>
  `${attrs.get('class') ?? ''} ${attrs.get('id') ?? ''}`.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/);

/** Whether an element's text does not count: hidden, a live or status region, a loader or a label. */
function quietElement(tag: string, attrs: Map<string, string>, names: string[]): boolean {
  const live = attrs.get('aria-live');
  return (
    QUIET_TAGS.has(tag) || attrs.has('hidden') || attrs.has('inert') || (tag === 'dialog' && !attrs.has('open')) ||
    attrs.get('aria-hidden')?.toLowerCase() === 'true' || attrs.get('aria-busy')?.toLowerCase() === 'true' ||
    LIVE_ROLES.has(String(attrs.get('role')).toLowerCase()) || (live !== undefined && live.toLowerCase() !== 'off') ||
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attrs.get('style') ?? '') ||
    names.some((w) => LABEL_WORDS.has(w))
  );
}

/** The lines of visible text in a piece of HTML, and the code of its inline JavaScript scripts. */
function scan(html: string): { lines: Line[]; scripts: string[] } {
  const found: { text: string; at: Open[] }[] = [];
  const scripts: string[] = [];
  const stack: Open[] = [{ tag: '', quiet: false, busy: false }];
  let parts: string[] = [];
  let at: Open[] = stack;
  const end = () => {
    const text = decode(parts.join('')).replace(/\s+/g, ' ').trim();
    if (text) found.push({ text, at });
    parts = [];
  };
  const add = (text: string) => {
    if (stack.some((open) => open.quiet)) return;
    if (!parts.length) at = stack.slice();
    parts.push(text);
  };
  const close = (tag: string) => {
    for (let k = stack.length - 1; k > 0; k--) if (stack[k].tag === tag) return void (stack.length = k);
  };
  const NAME = /<(\/?)([a-zA-Z][\w:-]*)/y;
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { add(html.slice(i)); break; }
    if (lt > i) add(html.slice(i, lt));
    i = lt;
    if (html.startsWith('<!--', i)) {
      const shut = html.indexOf('-->', i + 4);
      if (shut < 0) break;
      i = shut + 3;
      continue;
    }
    NAME.lastIndex = i;
    const m = NAME.exec(html);
    if (!m) {
      // A doctype or processing instruction ends at its '>'; any other '<' is text.
      if (html[i + 1] === '!' || html[i + 1] === '?') {
        const shut = html.indexOf('>', i);
        if (shut < 0) break;
        i = shut + 1;
      } else { add('<'); i++; }
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const shut = html.indexOf('>', i);
      if (shut < 0) break;
      i = shut + 1;
      if (BLOCK.has(tag)) end();
      close(tag);
      continue;
    }
    const { attrs, end: after } = readTag(html, i + m[0].length);
    if (after < 0) break; // a tag the file never ends: a browser shows nothing past it
    i = after;
    if (BLOCK.has(tag)) end();
    if (RAW.has(tag)) {
      const shut = new RegExp(`</${tag}\\s*>`, 'ig');
      shut.lastIndex = i;
      const closing = shut.exec(html);
      const code = html.slice(i, closing ? closing.index : html.length);
      if (tag === 'script' && !attrs.has('src') && JS_TYPE.test(attrs.get('type')?.trim() ?? '')) scripts.push(code);
      i = closing ? closing.index + closing[0].length : html.length;
      continue;
    }
    const top = stack[stack.length - 1].tag;
    if ((top === 'p' && ENDS_P.has(tag)) || (top === tag && ENDS_SAME.has(tag))) stack.length--;
    const names = nameWords(attrs);
    // A loading indicator makes its siblings' loading phrases a loading message.
    if (tag === 'progress' || String(attrs.get('role')).toLowerCase() === 'progressbar' || names.some((w) => LOADING_WORDS.has(w))) stack[stack.length - 1].busy = true;
    if (!VOID.has(tag) && html[after - 2] !== '/') stack.push({ tag, quiet: quietElement(tag, attrs, names), busy: false });
  }
  end();
  return { lines: found.map(({ text, at }) => ({ text, loading: at.some((open) => open.busy) })), scripts };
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

/** Words of a short line, for the phrase tests: lower case, plain apostrophes, punctuation as spaces. */
const words = (line: string) =>
  line.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();

const LOADING_PHRASE = /^(?:(?:we're|we are|i'm|i am|still)\s+){0,2}working on (?:it|this)$/;
const THING = '(?:page|pages|section|feature|features|view|screen|tab|module|area|part|content|functionality|tool|report|reports|dashboard)';
const THING_SOON = new RegExp(`^(?:(?:this|the|our)\\s+)?(?:[\\p{L}-]+\\s+){0,2}${THING}\\s+(?:is\\s+|are\\s+|will be\\s+)?coming soon$`, 'u');
/**
 * Each kind of placeholder: the phrase a request may name to want it, and its test on the words of a whole line and the
 * line itself. "Coming soon" after a dash, colon or bracket qualifies a label ("Dark mode (coming soon)", "Reports —
 * coming soon"): a planned thing named in a list, not a view standing in for one.
 */
const KINDS: { phrase: string; loading?: boolean; test: (w: string, line: string) => boolean }[] = [
  { phrase: 'working on it', loading: true, test: (w) => LOADING_PHRASE.test(w) },
  { phrase: 'coming soon', test: (w, line) => !/[-–—:([]\s*coming soon/i.test(line) && (/^(?:more\s+)?coming soon$/.test(w) || THING_SOON.test(w)) },
  { phrase: 'not implemented', test: (w) => /^(?:(?:this|the)\s+)?(?:[\p{L}-]+\s+){0,2}(?:(?:is|are)\s+)?not (?:yet )?implemented(?: yet)?$/u.test(w) },
  { phrase: 'under construction', test: (w) => /^(?:(?:this|the|our)\s+)?(?:[\p{L}-]+\s+){0,2}(?:(?:is|are)\s+)?(?:currently\s+|still\s+)?under construction$/u.test(w) },
  { phrase: 'lorem ipsum', test: (w) => /^lorem ipsum\b/.test(w) },
  { phrase: 'placeholder', test: (w) => /^(?:this is\s+)?(?:some\s+)?placeholder (?:text|content|page|section|data|copy)$/.test(w) },
  { phrase: 'goes here', test: (w) => /^(?:your\s+)?(?:content|text|copy|description|image|chart|table|form)\s+goes here$/.test(w) },
];

/** The lines of a script's literals. A literal whose only text is a loading phrase is a loading message. */
function scriptLines(code: string): Line[] {
  return scriptMarkup(code).flatMap((markup) => {
    const { lines } = scan(markup);
    return lines.length === 1 && LOADING_PHRASE.test(words(lines[0].text)) ? [{ ...lines[0], loading: true }] : lines;
  });
}

/** The lines of text that count in a changed file: HTML's text and its scripts' markup, or a script's markup. */
function textLines(path: string, text: string): Line[] {
  if (/\.(m?js|cjs)$/i.test(path)) return scriptLines(text);
  if (!/\.html?$/i.test(path)) return [];
  const { lines, scripts } = scan(text);
  return [...lines, ...scripts.flatMap(scriptLines)];
}

/** The lines of text a person would see from a changed file, apart from the hidden, status and label text above. */
export function visibleLines(path: string, text: string): string[] {
  return textLines(path, text).map((line) => line.text);
}

/** The request as words, for the phrase test: "Coming-Soon", "coming_soon" and "comingSoon" all read "coming soon". */
const requestWords = (request: unknown) => ` ${words(String(request ?? '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'))} `;

/** The kind of placeholder a line is, if any and not one the request asks for. A line of more than twelve words is a sentence. */
function placeholderKind({ text, loading }: Line, asked: string) {
  const w = words(text);
  if (!w) return null;
  const kind = KINDS.find((k) => (w.split(' ').length <= 12 || k.phrase === 'lorem ipsum') && k.test(w, text));
  if (!kind || (loading && kind.loading)) return null;
  return asked.includes(` ${kind.phrase} `) || asked.includes(` ${kind.phrase}s `) ? null : kind;
}

/** How often each line occurs. */
const tally = (lines: string[]) => lines.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map<string, number>());

/**
 * The placeholder lines a change adds to a file, each with how often it occurs beyond the count it had before: the
 * gate's issue message, or '' when there are none. `request` is the person's request: a phrase it names is wanted.
 */
export function placeholderIssue(path: string, after: string, before: string | null = null, request = ''): string {
  const asked = requestWords(request);
  const had = tally(before ? visibleLines(path, before) : []);
  const found = [...tally(textLines(path, after).filter((line) => placeholderKind(line, asked)).map((line) => line.text))]
    .map(([line, n]) => ({ line, n: n - (had.get(line) || 0) }))
    .filter(({ n }) => n > 0);
  if (!found.length) return '';
  const quoted = found.slice(0, 4).map(({ line, n }) => `"${line.length > 80 ? line.slice(0, 77) + '…' : line}"${n > 1 ? ` (${n} places)` : ''}`);
  const more = found.length > 4 ? ` and ${found.length - 4} more` : '';
  return `Shows placeholder text a person would see: ${quoted.join(', ')}${more}. This is unfinished work: build what it stands in for.`;
}
