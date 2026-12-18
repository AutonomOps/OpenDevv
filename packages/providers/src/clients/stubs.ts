/**
 * packages/providers/src/clients/stubs.ts
 *
 * Old tool results past the context budget. The clients run their own tool loops and send every earlier result again
 * with each request, so a long loop outgrows a small window. Before each request, stubOldResults() swaps the oldest
 * results (text and images) for a short stub once all results together pass the budget (harness/src/context/profile.ts
 * toolResultLimit). The results of the newest model response always stay whole, and the newer results keep as much of
 * the budget as they can. One reader serves every request shape the clients build: Anthropic tool_result blocks, Chat
 * Completions tool messages and JSON tool mode's "Result of" messages, Responses call outputs, and the user message that
 * carries a turn's images. Pure: the messages passed in are never changed, so the client keeps every result whole and
 * the stubs follow the budget again at each request.
 */
import { toolResultLimit } from '../../../harness/src/context/profile';
import { IMAGE_PARTS, IMAGES_FOLLOW, sentGuide } from './toolCalls';

/** Characters an image counts for: about the 1,600 tokens a vision model charges for a large one. */
export const IMAGE_CHARS = 6400;

/** JSON tool mode's reply to a tool block (clients/openai.ts): "Result of <name>:" and the result. */
const JSON_RESULT = /^Result of ([^\n]*?):\n/;

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** Results never stubbed: an answer a person gave (ask_user) comes back only by asking them again, and a subagent's
 * report stands for work that running it again would repeat. Both are short next to what they cost. */
export const KEEP_WHOLE: ReadonlySet<string> = new Set(['ask_user', 'subagent']);

/** Fewest characters a stub must save. A smaller result stays whole: its stub would cost about as much context. */
export const MIN_SAVING = 400;

/**
 * The text sent in place of an old result of `tool`: its size, and what to do instead. A tool that only reads can run
 * again for it; any other tool already did what it does (wrote a file, ran a command), so it must not run again just to
 * show its result.
 */
export function resultStub(tool: string, chars: number, images = 0, readOnly = true): string {
  const size = images ? `${plural(chars, 'character')} and ${plural(images, 'image')}` : plural(chars, 'character');
  const next = readOnly ? 'Run the tool again if you need it.' : 'The call already ran: do not run it again to see this result.';
  return `[Earlier ${tool || 'tool'} result removed to save context: ${size}. ${next}]`;
}

/** The stub for the user message that carries a turn's images (Chat Completions and Responses). It names no tool, so
 * it asks for nothing to run again. */
const imagesStub = (images: number) => `[Earlier images removed to save context: ${plural(images, 'image')}.]`;

/** Most images one request carries: past 20 the model APIs accept only smaller images, and refuse the request when one
 * is larger. The newest are kept. */
export const MAX_REQUEST_IMAGES = 20;

/** Most characters of image data (Base64) one request carries, well under the request size the model APIs accept. */
export const MAX_REQUEST_IMAGE_CHARS = 20 * 1024 * 1024;

/** The same for Gemini, which refuses a request over 20 MB in all: its OpenAI-compatible endpoint takes images inline,
 * so they leave room for the text. */
export const GEMINI_REQUEST_IMAGE_CHARS = 15 * 1024 * 1024;

/** The image data cap for a request to `provider` at `base`: Gemini's, by provider id or by its API address, and
 * MAX_REQUEST_IMAGE_CHARS for every other provider. */
export function requestImageChars(provider: unknown, base?: unknown): number {
  let host = '';
  try {
    host = new URL(String(base ?? '')).hostname.toLowerCase();
  } catch {}
  const gemini = provider === 'gemini' || host === 'generativelanguage.googleapis.com';
  return gemini ? GEMINI_REQUEST_IMAGE_CHARS : MAX_REQUEST_IMAGE_CHARS;
}

/** Stands in for an earlier image a request leaves out to stay within those limits. */
export const IMAGE_LEFT_OUT = '[An earlier image was left out to keep this request within the image limits.]';

/** The names of the tools in `tools` that only read (readOnly: true), for stubOldResults. */
export const readOnlyTools = (tools: unknown): Set<string> =>
  new Set((Array.isArray(tools) ? tools : []).filter((t) => isObject(t) && t.readOnly === true).map((t) => String(t.name)));

/** Characters of text and the images in a result: a string, or text and image parts. */
function measure(content: unknown) {
  if (typeof content === 'string') return { chars: content.length, images: 0 };
  let chars = 0;
  let images = 0;
  for (const part of Array.isArray(content) ? content : [content ?? '']) {
    if (isObject(part) && IMAGE_PARTS.has(part.type)) images++;
    else chars += isObject(part) && typeof part.text === 'string' ? part.text.length : JSON.stringify(part).length;
  }
  return { chars, images };
}

/** The text a message starts with: its content as a string, or its first text part. */
const leadText = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) && typeof content[0]?.text === 'string' ? content[0].text : '';

/** One tool result in a request: where it is, its size, the model response it answers and how to stub it. */
interface Slot {
  at: number;
  turn: number;
  size: number;
  stub: string;
  swap: (message: any, stub: string) => any;
  /** Never stubbed (KEEP_WHOLE). */
  keep?: boolean;
}

/** Every tool result from `from` on, oldest first. A model message after results starts the next turn. Tools named in
 * `readOnly` get a stub that offers to run them again; every other tool gets one that says it already ran. */
function results(messages: unknown[], from: number, readOnly: ReadonlySet<string>): Slot[] {
  const names = new Map<unknown, string>();
  const slots: Slot[] = [];
  let turn = 0;
  let answered = false;
  const add = (at: number, tool: string, content: unknown, swap: Slot['swap'], head = '', sent: unknown = messages[at]) => {
    const { chars, images } = measure(content);
    // Instruction files the harness sent after the result stay: the stub replaces only what the tool returned. They are
    // data on the object the client sent (toolCalls.ts withGuide), never text found in the result: a tool can return
    // text that looks like them, and a stub must not keep any of what a tool returned without its wrapper.
    const guide = sentGuide(sent);
    const kept = guide && leadText(content).includes(guide) ? guide : '';
    const stub = head + resultStub(tool, chars - head.length - kept.length, images, readOnly.has(tool)) + kept;
    slots.push({ at, turn, size: chars + images * IMAGE_CHARS, stub, swap, keep: KEEP_WHOLE.has(tool) });
    answered = true;
  };
  for (let at = Math.max(0, from); at < messages.length; at++) {
    const m = messages[at];
    if (!isObject(m)) continue;
    if (m.role === 'assistant' || m.type === 'function_call' || m.type === 'reasoning') {
      if (answered) turn++;
      answered = false;
      // The names of the tools it called, by call id: Anthropic tool_use, Chat tool_calls, Responses function_call.
      if (Array.isArray(m.content)) for (const b of m.content) if (isObject(b) && b.type === 'tool_use') names.set(b.id, b.name);
      if (Array.isArray(m.tool_calls)) for (const c of m.tool_calls) if (isObject(c)) names.set(c.id, c.function?.name);
      if (m.type === 'function_call') names.set(m.call_id, m.name);
      continue;
    }
    if (m.role === 'tool') add(at, names.get(m.tool_call_id) || '', m.content, (msg, stub) => ({ ...msg, content: stub }));
    else if (m.type === 'function_call_output') add(at, names.get(m.call_id) || '', m.output, (msg, stub) => ({ ...msg, output: stub }));
    else if (m.role !== 'user') continue;
    else if (Array.isArray(m.content) && m.content.some((b: unknown) => isObject(b) && b.type === 'tool_result')) {
      m.content.forEach((b: unknown, j: number) => {
        if (!isObject(b) || b.type !== 'tool_result') return;
        add(at, names.get(b.tool_use_id) || '', b.content, (msg, stub) => ({
          ...msg,
          content: msg.content.map((x: any, k: number) => (k === j ? { ...x, content: stub } : x)),
        }), '', b);
      });
    } else if (leadText(m.content).startsWith(IMAGES_FOLLOW)) {
      const { chars, images } = measure(m.content);
      if (!images) continue;
      slots.push({ at, turn, size: chars + images * IMAGE_CHARS, stub: imagesStub(images), swap: (msg, stub) => ({ ...msg, content: stub }) });
      answered = true;
    } else {
      const head = JSON_RESULT.exec(leadText(m.content));
      if (head) add(at, head[1], m.content, (msg, stub) => ({ ...msg, content: stub }), head[0]);
    }
  }
  return slots;
}

/**
 * The messages to send: when the tool results from `from` on (the ones the client's loop added) pass `budget`
 * characters, the oldest are replaced by stubs until the rest fit, and images past the request limits (`imageChars`
 * of image data, requestImageChars) are left out oldest first (capImages). The newest turn's results stay whole whatever their
 * size, as do ask_user answers and subagent reports (KEEP_WHOLE) and results a stub would save less than MIN_SAVING
 * characters of. `readOnly` names the tools that only read (readOnlyTools); a stub of any other tool's result says the
 * call already ran. Returns `messages` itself when nothing changes.
 */
export function stubOldResults<T>(
  messages: T[],
  budget?: number,
  from = 0,
  readOnly: ReadonlySet<string> = new Set(),
  imageChars = MAX_REQUEST_IMAGE_CHARS,
): T[] {
  const limit = typeof budget === 'number' && Number.isFinite(budget) && budget >= 0 ? budget : toolResultLimit();
  const slots = results(messages, from, readOnly);
  let over = slots.reduce((n, s) => n + s.size, 0) - limit;
  if (over <= 0) return capImages(messages, from, imageChars);
  const newest = slots[slots.length - 1].turn;
  const out = messages.slice();
  let changed = false;
  for (const s of slots) {
    if (over <= 0 || s.turn === newest) break;
    if (s.keep || s.size - s.stub.length < MIN_SAVING) continue;
    out[s.at] = s.swap(out[s.at], s.stub);
    over -= s.size - s.stub.length;
    changed = true;
  }
  return capImages(changed ? out : messages, from, imageChars);
}

/** Characters of image data in an image part: Anthropic's Base64 source, a Chat Completions or Responses data URL. */
const imageSize = (part: Record<string, any>): number =>
  String(typeof part.image_url === 'string' ? part.image_url : (part.image_url?.url ?? part.source?.data ?? '')).length;

/** The text part that replaces an image part, of the kind its message takes. */
const leftOut = (part: Record<string, any>) => ({ type: part.type === 'input_image' ? 'input_text' : 'text', text: IMAGE_LEFT_OUT });

/** `parts` with the image parts at `drop` replaced by text. */
const without = (parts: unknown[], drop: Set<number>) => parts.map((p, i) => (drop.has(i) ? leftOut(p as Record<string, any>) : p));

/**
 * Keeps the newest MAX_REQUEST_IMAGES images and `imageChars` characters of image data in a request (requestImageChars):
 * older images from `from` on (the ones the client's loop added) become a line of text, oldest first. Images before
 * `from` count but stay, as they came with the request. Returns `messages` itself when nothing changes.
 */
function capImages<T>(messages: T[], from: number, imageChars: number): T[] {
  let count = 0;
  let chars = 0;
  // Every image part, newest first: the message, the content part and, inside an Anthropic tool_result, the part in it.
  const drops: { at: number; part: number; inner: number }[] = [];
  for (let at = messages.length - 1; at >= 0; at--) {
    const content = (messages[at] as any)?.content;
    if (!Array.isArray(content)) continue;
    for (let part = content.length - 1; part >= 0; part--) {
      const block = content[part];
      const inner = isObject(block) && Array.isArray(block.content) ? block.content : null;
      const images = inner ? inner.map((p: unknown, i: number) => [p, i] as const).reverse() : [[block, -1] as const];
      for (const [image, index] of images) {
        if (!isObject(image) || !IMAGE_PARTS.has(image.type)) continue;
        count++;
        chars += imageSize(image);
        if ((count > MAX_REQUEST_IMAGES || chars > imageChars) && at >= from) drops.push({ at, part, inner: index });
      }
    }
  }
  if (!drops.length) return messages;
  const out = messages.slice();
  for (const at of new Set(drops.map((d) => d.at))) {
    const mine = drops.filter((d) => d.at === at);
    const message = out[at] as any;
    const top = new Set(mine.filter((d) => d.inner < 0).map((d) => d.part));
    const content = without(message.content, top).map((block: any, part: number) => {
      const inner = new Set(mine.filter((d) => d.part === part && d.inner >= 0).map((d) => d.inner));
      return inner.size ? { ...block, content: without(block.content, inner) } : block;
    });
    out[at] = { ...message, content } as T;
  }
  return out;
}
