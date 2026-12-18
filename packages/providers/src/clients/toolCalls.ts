import { parseJSON } from '../../../harness/src/json';
import { argsError } from '../../../harness/src/tools/validate';
import type { ImageReply, ToolImage } from '../../../protocol/src/domain';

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

/** What the model reads as a tool result: a string as it is, an image reply's text, anything else as JSON. */
export function replyText(out: unknown): string {
  return typeof out === 'string' ? out : isImageReply(out) ? out.text : JSON.stringify(out);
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

const IMAGE_PARTS = new Set(['image', 'image_url', 'input_image']);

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
