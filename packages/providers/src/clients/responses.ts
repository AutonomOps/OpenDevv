import type { ModelClient } from '../../../protocol/src/domain';
import { ProviderError, failureKind } from '../../../protocol/src/errors';
import { xstream } from '../../../workspaces/src/net';
import { normalizeBase, providerById, validEndpoint } from '../providers';
import { pauseForRateLimit, quotaError, quotaReason } from './rateLimit';
import {
  CHOICE_REFUSED, IMAGES_FOLLOW, batchId, dropImages, isImageReply, nextToolChoice, replyText, runToolCalls, toolArguments,
  toolErrorText, unknownToolText, uniqueToolCalls, withGuide,
} from './toolCalls';
import { readOnlyTools, stubOldResults } from './stubs';

type Item = {
  type: string;
  id?: string;
  status?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  content?: { type: string; text?: string; refusal?: string }[];
};
type Reply = {
  status: string;
  output: Item[];
  usage?: { input_tokens: number; output_tokens: number };
};

function interrupted(): never {
  throw new Error('OpenAI Responses returned an incomplete or inconsistent stream.');
}

/** A UTF-8 code point, a CRLF or even the data prefix can straddle reads.
 * Abort the reader too, including when a bridge has already returned headers. */
async function* events(body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  const data: string[] = [];
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) interrupted();
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).replace(/\r$/, '');
        buffer = buffer.slice(end + 1);
        if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
        if (!line && data.length) {
          const payload = data.join('\n');
          data.length = 0;
          let parsed;
          try { parsed = JSON.parse(payload); } catch { interrupted(); }
          if (typeof parsed?.type !== 'string') interrupted();
          yield parsed;
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

/** A function's arguments can finish before its siblings, or before the
 * request fails. Only a consistent response.completed can authorize dispatch. */
async function readReply(body: ReadableStream<Uint8Array>, signal?: AbortSignal, onDelta?: (value: string) => void): Promise<Reply> {
  const calls = new Map<number, Item>();
  const nonCalls = new Set<number>();
  const sealed = new Set<number>();
  const done = new Set<number>();
  function checkCall(call: Item, item: Item) {
    if (item?.type !== 'function_call' || !call.id || item.id !== call.id ||
        item.name !== call.name || item.call_id !== call.call_id ||
        item.arguments !== call.arguments || item.status !== 'completed') interrupted();
  }
  for await (const event of events(body, signal)) {
    signal?.throwIfAborted();
    const index = event.output_index;
    // A message, refusal or reasoning slot cannot become a tool call
    // in a later snapshot, even if the terminal call looks valid alone.
    if (event.type === 'response.output_item.added' || event.type === 'response.output_item.done' ||
        event.type === 'response.output_text.delta' || event.type === 'response.refusal.delta') {
      const isCall = event.item?.type === 'function_call';
      if (isCall && nonCalls.has(index)) interrupted();
      if (!isCall && index !== undefined) {
        if (!Number.isSafeInteger(index) || index < 0 || calls.has(index)) interrupted();
        nonCalls.add(index);
      }
    }
    switch (event.type) {
      case 'error':
      case 'response.failed':
      case 'response.incomplete':
      case 'response.cancelled':
        interrupted();
        break;
      case 'response.output_text.delta':
      case 'response.refusal.delta':
        if (typeof event.delta !== 'string') interrupted();
        onDelta?.(event.delta);
        break;
      case 'response.output_item.added':
        if (event.item?.type === 'function_call') {
          if (!Number.isSafeInteger(index) || index < 0 || calls.has(index)) interrupted();
          calls.set(index, { ...event.item, arguments: event.item.arguments ?? '' });
        }
        break;
      case 'response.function_call_arguments.delta':
      case 'response.function_call_arguments.done': {
        const call = calls.get(index);
        if (!call || sealed.has(index) || !call.id || call.id !== event.item_id) interrupted();
        if (event.type === 'response.function_call_arguments.delta') {
          if (typeof event.delta !== 'string') interrupted();
          call.arguments += event.delta;
        } else {
          if (call.arguments !== event.arguments || (event.name != null && event.name !== call.name)) interrupted();
          sealed.add(index);
        }
        break;
      }
      case 'response.output_item.done': {
        const call = calls.get(index);
        if (!call && event.item?.type !== 'function_call') break;
        if (!call || done.has(index)) interrupted();
        checkCall(call, event.item);
        sealed.add(index);
        done.add(index);
        break;
      }
      case 'response.completed': {
        const reply: Reply = event.response;
        if (reply?.status !== 'completed' || !Array.isArray(reply.output)) interrupted();
        for (const i of nonCalls) if (reply.output[i]?.type === 'function_call') interrupted();
        for (const [i, call] of calls) checkCall(call, reply.output[i]);
        return reply;
      }
    }
  }
  return interrupted();
}

/** Opt-in OpenAI protocol. Keep context local to a single completion and
 * replay reasoning items alongside tool results without server-side storage.
 * Images a tool returns (view_image) follow the call outputs in a user message. Old outputs past the request's budget
 * go as stubs (stubs.ts).
 * A request reserved for one provider call (`singleAttempt`) is not paused and sent again when it is rate limited. */
export function responsesClient(apiKey: string, model: string, base?: string, onDelta?: (delta: string) => void, opts: { singleAttempt?: boolean } = {}): ModelClient {
  const provider = providerById('openai');
  const root = normalizeBase(base || provider?.base);
  const maxCalls = 14;
  return {
    kind: 'openai', model, maxCalls,
    async complete({ system, messages, tools = [], max_tokens, onTool, onText, onWait, onUsage, resultBudget, signal, tool_choice }) {
      signal?.throwIfAborted();
      if (!apiKey?.trim()) throw new Error('Connect an OpenAI API key to use Responses.');
      if (!provider || !validEndpoint(provider, root)) throw new Error('Check the OpenAI endpoint.');
      const input: unknown[] = messages.map(({ role, content }) => ({
        role, content: typeof content === 'string' ? content : content.map((p: any) => p?.text || '').join('\n'),
      }));
      // Stubs of old results offer to run a tool again only when it just reads (stubs.ts).
      const readOnly = readOnlyTools(tools);
      const functions = tools.map(({ name, description, input_schema }) => ({
        type: 'function', name, description, parameters: input_schema, strict: false,
      }));
      let usage: { in: number; out: number } | null = { in: 0, out: 0 };
      let text = '';
      // Rate-limit pauses for the current step (clients/rateLimit.ts); a step that gets an answer starts again from zero.
      let waits = 0;
      // tool_choice holds until a reply calls a tool; a refusal of it sends the step again without it.
      let called = false;
      let choosing = true;
      for (let step = 0; step < maxCalls; step++) {
        signal?.throwIfAborted();
        const choice = choosing ? nextToolChoice(tool_choice, called, functions.map(f => f.name)) : undefined;
        const response = await xstream(root + '/responses', {
          method: 'POST', redirect: 'error', signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
          body: JSON.stringify({
            // input keeps every output whole; the oldest past the budget go as stubs in this request.
            model, instructions: system, input: stubOldResults(input, resultBudget, messages.length, readOnly), store: false, stream: true,
            // https://developers.openai.com/api/docs/guides/reasoning
            include: ['reasoning.encrypted_content'],
            max_output_tokens: max_tokens || 4096, ...(functions.length ? { tools: functions } : {}),
            ...(choice && { tool_choice: typeof choice === 'object' ? { type: 'function', name: choice.name } : choice }),
          }),
        });
        if (!response.ok) {
          // The error body is read only to tell a used-up quota and the wait a rate limit asks for; it stays out of the message.
          const t = await response.text().catch(() => '');
          signal?.throwIfAborted();
          const spent = quotaReason(response.status, t);
          if (spent) throw quotaError('OpenAI', response.status, spent);
          if (await pauseForRateLimit(response.status, response.headers, t, { label: 'OpenAI', waits, singleAttempt: opts.singleAttempt, signal, onWait })) {
            waits++;
            step--;
            continue;
          }
          // An image the API refuses: send the step again with a note in its place.
          if ((response.status === 400 || response.status === 413) && dropImages(input, 'input_text')) {
            step--;
            continue;
          }
          if (response.status === 400 && choice && CHOICE_REFUSED.test(t)) {
            choosing = false;
            step--;
            continue;
          }
          // A 429 after this step's pauses: the engine does not wait on top. Any other failure keeps its retries.
          throw new ProviderError(response.status, 'OpenAI Responses HTTP ' + response.status, { retried: response.status === 429 && waits > 0 });
        }
        const body = response.body;
        if (!body) interrupted();
        const reply = await readReply(body, signal, onDelta);
        signal?.throwIfAborted();
        waits = 0;
        if (usage && reply.usage && Number.isSafeInteger(reply.usage.input_tokens) && reply.usage.input_tokens >= 0 &&
            Number.isSafeInteger(reply.usage.output_tokens) && reply.usage.output_tokens >= 0) {
          usage.in += reply.usage.input_tokens;
          usage.out += reply.usage.output_tokens;
        } else usage = null;
        onUsage?.(usage && { ...usage });
        const output = uniqueToolCalls(reply.output, item => item.type === 'function_call' ? item.call_id : undefined);
        // A call the stream could not have finished (no call id, a status other than completed) fails the whole batch
        // before any file can change. A call to a tool that is not offered, or arguments that are not one JSON object,
        // go back to the model as an error it can correct, as in the Chat Completions and Messages clients.
        const calls = output.filter(item => item.type === 'function_call');
        for (const item of calls)
          if (!onTool || !item.call_id?.trim() || (item.status && item.status !== 'completed')) interrupted();
        text = output.filter(item => item.type === 'message').flatMap(item => item.content || [])
          .map(block => block.type === 'output_text' ? block.text : block.type === 'refusal' ? block.refusal : '').join('');
        if (text) onText?.(text);
        if (!calls.length) {
          if (!text) interrupted();
          return { text, usage };
        }
        called = true;
        input.push(...output);
        const find = (item: Item) => tools.find(t => t.name === item.name);
        const batch = batchId();
        // Read-only calls run side by side, every other call alone and in order; replies keep the call order.
        const outs = await runToolCalls(calls, item => find(item)?.readOnly === true, async (item, seq) => {
          const tool = find(item);
          if (!tool) return unknownToolText(item.name, tools.map(t => t.name));
          const args = toolArguments(item.arguments, tool);
          if ('error' in args) return args.error;
          try {
            return await onTool!(tool, args.input, { batch, seq });
          } catch (error) {
            if (failureKind(error) === 'cancelled') throw error;
            return toolErrorText(error);
          }
        }, signal);
        signal?.throwIfAborted();
        const shown: unknown[] = [];
        calls.forEach((item, i) => {
          input.push(withGuide({ type: 'function_call_output', call_id: item.call_id, output: replyText(outs[i]) }, outs[i]));
          if (isImageReply(outs[i]))
            shown.push(...outs[i].images.map(img => ({ type: 'input_image', image_url: `data:${img.mime};base64,${img.data}`, detail: 'auto' })));
        });
        if (shown.length) input.push({ role: 'user', content: [{ type: 'input_text', text: IMAGES_FOLLOW }, ...shown] });
      }
      return { text, usage, exhausted: true };
    },
  };
}
