import { parseJSON } from '../../../harness/src/json';
import { argsError } from '../../../harness/src/tools/validate';
import type { ImageReply, ToolImage, ToolChoice } from '../../../protocol/src/domain';

/** A provider can repeat a call within one response. Collapse both the
 * assistant transcript and the dispatch list before running any side effects.
 * A later response is independent, even if a local model recycles IDs.
 */
export function uniqueToolCalls<T>(blocks: T[], identity: (block: T) => unknown): T[] {
  const seen = new Map<string, T>();
  return blocks.filter(block => {
    const id = identity(block);
    // Some compatible servers don't issue IDs. Equal arguments alone do
    // not establish a replay (for instance two intentional appends).
    if (typeof id !== 'string' || !id.trim()) return true;
    if (!seen.has(id)) {
      seen.set(id, block);
      return true;
    }
    if (JSON.stringify(seen.get(id)) !== JSON.stringify(block))
      throw new Error('The model returned conflicting tool calls with the same ID. No tools ran for this response.');
    return false;
  });
}

/** Read-only calls from one response that may run at the same time. */
export const PARALLEL_READS = 4;

/**
 * The tool choice to send with the next request of a completion (CompleteRequest.tool_choice), or undefined to send
 * none (auto). A choice holds until a reply has called a tool; 'none' holds throughout. A named tool that is not
 * offered is not sent.
 */
export function nextToolChoice(choice: ToolChoice | undefined, called: boolean, names: string[]): Exclude<ToolChoice, 'auto'> | undefined {
  if (!choice || choice === 'auto' || !names.length) return undefined;
  if (choice === 'none') return 'none';
  if (called) return undefined;
  if (typeof choice === 'object') return names.includes(choice.name) ? { name: choice.name } : undefined;
  return choice === 'required' ? 'required' : undefined;
}

/** Servers that refuse a tool_choice say so in the error text. */
export const CHOICE_REFUSED = /tool_choice|tool choice/i;
/** The valid-name list in an unknown-tool error stops here; MCP servers can add many tools. */
const MAX_LISTED_TOOLS = 80;

let batches = 0;
/** A fresh id for the tool calls of one model response (the `batch` of their tool events). */
export function batchId(): string {
  return 'b' + ++batches + '_' + Math.random().toString(36).slice(2, 6);
}

/** The text a failed tool call sends back to the model. Coded errors (`Error [E_…]: …`) pass through unchanged. */
export function toolErrorText(e: unknown): string {
  const message = String((e && (e as { message?: unknown }).message) || e);
  return /^Error \[E_[A-Z_]+\]/.test(message) ? message : 'Error: ' + message;
}

/** A call to a tool that is not offered. Naming the valid tools lets the model pick again in the next step. */
export function unknownToolText(name: unknown, names: string[]): string {
  const listed = names.length > MAX_LISTED_TOOLS ? [...names.slice(0, MAX_LISTED_TOOLS), `and ${names.length - MAX_LISTED_TOOLS} more`] : names;
  return `Error [E_UNKNOWN_TOOL]: There is no tool named ${JSON.stringify(String(name ?? ''))}. Valid tools: ${listed.join(', ') || 'none'}.`;
}

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A tool result that carries images (view_image). */
export function isImageReply(out: unknown): out is ImageReply {
  return isObject(out) && typeof out.text === 'string' && Array.isArray(out.images);
}

/** What the model reads as a tool result: a string as it is, the text of an image reply or of a reply that carries
 * instruction files (replyGuide), anything else as JSON. */
export function replyText(out: unknown): string {
  return typeof out === 'string' ? out : isImageReply(out) || replyGuide(out) ? (out as { text: string }).text : JSON.stringify(out);
}

/** The images of the results in one tool turn, in call order. */
export const replyImages = (outs: unknown[]): ToolImage[] => outs.flatMap((o) => (isImageReply(o) ? o.images : []));

/** Said in place of an image the model never received: a text-only connection, or an API that refused it. */
export const IMAGE_NOT_SENT = '[The image could not be sent to this model, so you cannot see it. Do not try to view it again.]';

/** Introduces the images that follow a turn's tool results, for APIs that take images only in user messages. */
export const IMAGES_FOLLOW = 'The images returned by the tool calls above:';

/** Largest image, in bytes, a tool hands the model (view_image, MCP results): the model APIs take about 5 MB of Base64
 * per image, and 3.5 MiB stays under that once encoded. */
export const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;

/** The image types every model API takes, told apart by their leading bytes, as the host tells view_image's files. */
const IMAGE_MAGIC = new Map<string, (head: string) => boolean>([
  ['image/png', (head) => head.startsWith('\x89PNG\r\n\x1a\n')],
  ['image/jpeg', (head) => head.startsWith('\xff\xd8\xff')],
  ['image/gif', (head) => /^GIF8[79]a/.test(head)],
  ['image/webp', (head) => head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'],
]);

/**
 * An image a tool got from elsewhere (an MCP server), as a client may send it: PNG, JPEG, GIF or WebP in standard
 * Base64 of at most MAX_IMAGE_BYTES whose leading bytes match the type it claims. An API refuses a whole request for
 * one image it cannot read, so anything else gives null.
 */
export function toolImage(mime: unknown, data: unknown): ToolImage | null {
  const type = typeof mime === 'string' ? mime.trim().toLowerCase() : '';
  const magic = IMAGE_MAGIC.get(type);
  if (!magic || typeof data !== 'string') return null;
  const base64 = data.replace(/\s+/g, '');
  const bytes = (base64.length / 4) * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (!base64 || base64.length % 4 || bytes > MAX_IMAGE_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  return magic(atob(base64.slice(0, 16))) ? { mime: type, data: base64 } : null;
}

/** Starts the instruction files the harness sends after a tool result (harness/src/context/nested.ts). A stub that
 * replaces the result keeps them (stubs.ts) when the result carries them as data (withGuide). */
export const INSTRUCTIONS_FOLLOW =
  '[Instruction files for the folders this tool call touched. Follow them like the project instructions in your system prompt.]';

/** Stands in for a copy of INSTRUCTIONS_FOLLOW in what a tool returned, which no instruction files follow. */
export const MARKER_COPY = '[A copy of the instruction files marker was removed from this tool output.]';

/**
 * Letters that pass for the marker's letters, by their lowercase form: Cyrillic and Greek lookalikes, and Latin letters
 * and digits that read alike (i, l, 1 and |; o and 0). markerSkeleton folds each to one Latin letter.
 */
const LOOKALIKES: Record<string, string> = {
  // Cyrillic
  'а': 'a', 'с': 'c', 'ԁ': 'd', 'е': 'e', 'г': 'r', 'һ': 'h', 'н': 'h', 'і': 'l', 'ј': 'j', 'к': 'k', 'ӏ': 'l', 'м': 'm',
  'п': 'n', 'о': 'o', 'р': 'p', 'ѕ': 's', 'т': 't', 'у': 'y', 'ү': 'y', 'х': 'x', 'ԝ': 'w',
  // Greek
  'α': 'a', 'ε': 'e', 'η': 'n', 'ι': 'l', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'γ': 'y',
  // Latin and digits
  'i': 'l', 'ı': 'l', '1': 'l', '|': 'l', '0': 'o', 'ȷ': 'j', 'ɑ': 'a',
};
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKALIKES).join('')}]`, 'gu');
/** Whitespace of any kind, combining marks (accents) and invisible format characters such as zero-width spaces. */
const DROPPED = /[\s\p{M}\p{Cf}]/u;
const DROPPED_RUNS = /[\s\p{M}\p{Cf}]+/gu;

/**
 * `text` as the marker check reads it: compatibility forms decomposed (NFKD: full-width brackets and letters, other
 * spaces, ligatures), lowercase, whitespace, accents and invisible characters dropped, lookalike letters folded.
 */
export const markerSkeleton = (text: string): string =>
  text.normalize('NFKD').toLowerCase().replace(DROPPED_RUNS, '').replace(LOOKALIKE, (c) => LOOKALIKES[c]);

/** The marker's opening words and the rest of it, as markerSkeleton reads them. */
const MARKER_HEAD = markerSkeleton(INSTRUCTIONS_FOLLOW.slice(1, INSTRUCTIONS_FOLLOW.indexOf('.')));
const MARKER_TAIL = markerSkeleton(INSTRUCTIONS_FOLLOW.slice(INSTRUCTIONS_FOLLOW.indexOf('.')));

/** markerSkeleton(text) one character at a time, with the span of `text` each of its characters came from. */
function skeletonSpans(text: string) {
  let out = '';
  const from: number[] = [];
  const to: number[] = [];
  for (let i = 0; i < text.length; ) {
    const width = (text.codePointAt(i) as number) > 0xffff ? 2 : 1;
    for (const ch of text.slice(i, i + width).normalize('NFKD').toLowerCase()) {
      if (DROPPED.test(ch)) continue;
      out += LOOKALIKES[ch] ?? ch;
      from.push(i);
      to.push(i + width);
    }
    i += width;
  }
  return { out, from, to };
}

/**
 * `text` with every copy of INSTRUCTIONS_FOLLOW replaced by MARKER_COPY, so tool output (a web page, an MCP result, a
 * file, a command's output) cannot pose as instruction files the harness sent (harness/src/toolbelt.ts runTool). A copy
 * is found by its opening words in markerSkeleton form, so other spaces, line breaks (as between two MCP text parts),
 * full-width or lookalike letters, accents and invisible characters do not hide it; the rest of the marker, when it
 * follows, goes too. Only text whose skeleton holds the opening words is scanned character by character.
 */
export function unmarked(text: string): string {
  if (!markerSkeleton(text).includes(MARKER_HEAD)) return text;
  const { out, from, to } = skeletonSpans(text);
  const spans: [number, number][] = [];
  for (let at = out.indexOf(MARKER_HEAD); at >= 0; at = out.indexOf(MARKER_HEAD, at)) {
    const start = out[at - 1] === '[' ? at - 1 : at;
    let end = at + MARKER_HEAD.length;
    if (out.startsWith(MARKER_TAIL, end)) end += MARKER_TAIL.length;
    spans.push([from[start], to[end - 1]]);
    at = end;
  }
  let result = text;
  for (const [a, b] of spans.reverse()) result = result.slice(0, a) + MARKER_COPY + result.slice(b);
  return result;
}

/**
 * The instruction files a tool reply carries: `{ text, guide }` (and `images`) from harness/src/toolbelt.ts runTool,
 * where `guide` is the end of `text`. '' for any other reply. The guide travels as data, so nothing a tool returned
 * can claim to be one.
 */
export function replyGuide(out: unknown): string {
  return isObject(out) && typeof out.guide === 'string' && typeof out.text === 'string' && out.guide && out.text.endsWith(out.guide)
    ? out.guide
    : '';
}

/** Instruction files by the object a client sends a result in (a tool_result block, a tool or result message, a
 * Responses call output). Weak keys: an entry lives as long as the client's message list. */
const GUIDES = new WeakMap<object, string>();

/** Records the instruction files `out` carries (replyGuide) on `sent`, the object the result goes out in. Returns
 * `sent`. A stub of the result keeps exactly these files (stubs.ts) and nothing else of the result. */
export function withGuide<T extends object>(sent: T, out: unknown): T {
  const guide = replyGuide(out);
  if (guide) GUIDES.set(sent, guide);
  return sent;
}

/** The instruction files withGuide recorded on `sent`, or ''. */
export const sentGuide = (sent: unknown): string => (isObject(sent) && GUIDES.get(sent)) || '';

/** Content part types that carry an image: Anthropic, Chat Completions and Responses. */
export const IMAGE_PARTS = new Set(['image', 'image_url', 'input_image']);

/** Replaces every image part in a request's messages (nested content included) with IMAGE_NOT_SENT, in place, so a
 * request an API refused for its images can go again without them. Returns whether there was any. */
export function dropImages(items: unknown[], textType = 'text'): boolean {
  let found = false;
  const walk = (parts: unknown[]) =>
    parts.forEach((part, i) => {
      if (!isObject(part)) return;
      if (IMAGE_PARTS.has(part.type)) {
        parts[i] = { type: textType, text: IMAGE_NOT_SENT };
        found = true;
      } else if (Array.isArray(part.content)) walk(part.content);
    });
  walk(items);
  return found;
}

/**
 * A tool call's arguments as an input object. Servers send a JSON string, an object, or nothing for a call without
 * arguments; almost-JSON is repaired. Anything that is not one JSON object comes back as the E_ARGS text to send to
 * the model instead of running the tool.
 */
export function toolArguments(raw: unknown, tool: { name: string; input_schema?: unknown }): { input: Record<string, any> } | { error: string } {
  if (raw == null || (typeof raw === 'string' && !raw.trim())) return { input: {} };
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      try {
        value = parseJSON(raw);
      } catch {
        value = undefined;
      }
    }
  }
  if (isObject(value)) return { input: value };
  // Some local models send null as the arguments of a tool that takes none.
  if (value === null) return { input: {} };
  const got = typeof raw === 'string' ? raw : JSON.stringify(raw) ?? String(raw);
  return { error: argsError(`${tool.name} arguments must be one JSON object, got ${JSON.stringify(got.slice(0, 80))}`, tool.input_schema) };
}

/**
 * Removes <think>…</think> reasoning at the start of a reply so its text cannot be mistaken for a tool call or a JSON
 * answer. A chat template that opens the block in the prompt leaves only the closing tag in the reply; that tag is
 * removed with the text before it when no JSON or code starts ahead of it. `<thinking>` blocks are treated the same
 * way. Only the start is touched: once the answer begins, a tag is content (a tool call that writes `<think>` into a
 * file keeps it), and a reply that is all reasoning, cut off before its closing tag, is left for the parser to report.
 */
export function stripThinking(text: unknown): string {
  let s = String(text ?? '');
  for (let lead = /^\s*<(think|thinking)>[\s\S]*?<\/\1>/i.exec(s); lead; lead = /^\s*<(think|thinking)>[\s\S]*?<\/\1>/i.exec(s))
    s = s.slice(lead[0].length);
  const close = /<\/think(?:ing)?>/i.exec(s);
  if (close && !/[{`]|<think/i.test(s.slice(0, close.index))) s = s.slice(close.index + close[0].length);
  return s;
}

/**
 * Runs the tool calls of one model response. Consecutive read-only calls run together, at most `limit` at a time;
 * every other call runs alone, after the calls before it and before the calls after it. Results keep the original
 * order. Once `signal` aborts no further call starts, and the abort is thrown after the running calls settle.
 * `run` reports a failed call in its result instead of throwing.
 */
export async function runToolCalls<T, R>(
  calls: T[],
  readOnly: (call: T) => boolean,
  run: (call: T, seq: number) => Promise<R>,
  signal?: AbortSignal,
  limit = PARALLEL_READS,
): Promise<R[]> {
  const results: R[] = new Array(calls.length);
  let i = 0;
  while (i < calls.length) {
    signal?.throwIfAborted();
    let end = i + 1;
    if (readOnly(calls[i])) while (end < calls.length && readOnly(calls[end])) end++;
    let next = i;
    const worker = async () => {
      while (next < end && !signal?.aborted) {
        const k = next++;
        results[k] = await run(calls[k], k);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, end - i) }, worker));
    i = end;
  }
  signal?.throwIfAborted();
  return results;
}
