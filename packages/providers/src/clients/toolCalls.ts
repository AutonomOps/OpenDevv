import { parseJSON } from '../../../harness/src/json';
import { argsError } from '../../../harness/src/tools/validate';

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
