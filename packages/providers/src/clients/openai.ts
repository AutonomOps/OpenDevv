/**
 * OpenDevv-v0/engine/clients/openai.ts
 *
 * OpenAI-compatible Chat Completions with our own tool loop. One client serves every provider that speaks the
 * OpenAI dialect: OpenAI, Gemini's OpenAI endpoint, DeepSeek, Kimi, GLM, MiniMax, Qwen, Mistral, xAI, OpenRouter,
 * Together, Fireworks, Groq, the GLM Coding Plan and every hosted engine (Ollama, llama.cpp, LM Studio, vLLM,
 * SGLang, TensorRT-LLM, any other /v1 server).
 *
 * Two things make local and self-hosted servers work as well as the clouds:
 *   - the key is optional for hosted engines (no Authorization header is sent when it is empty), and
 *   - JSON tool mode: when a server rejects the `tools` parameter (vLLM without --enable-auto-tool-choice,
 *     llama-server without --jinja, a model without a tool template), the client switches to a text protocol where
 *     the model writes a fenced ```tool block and the loop runs the tool and replies with the result. Runs keep
 *     working; they are only a little slower.
 *
 * Images a tool returns (view_image) follow the turn's tool results in a user message, the only place Chat Completions
 * takes them. The trial route takes text only, and a request with images that fails in any way (a text-only model can
 * answer anything from 400 to 500) goes again without them, with no images after that; the model is told it could not
 * see them. Old results past the request's budget go as stubs (stubs.ts).
 */
import type { ModelClient, ToolImage } from '../../../protocol/src/domain';
import { xfetch } from '../../../workspaces/src/net';
import { parseJSON } from '../../../harness/src/json';
import { ProviderError } from '../../../protocol/src/errors';
import {
  CHOICE_REFUSED, IMAGE_NOT_SENT, IMAGES_FOLLOW, batchId, dropImages, isImageReply, nextToolChoice, replyGuide, replyImages,
  replyText, runToolCalls, stripThinking, toolArguments, toolErrorText, unknownToolText, uniqueToolCalls, withGuide,
} from './toolCalls';
import { PROVIDERS, fetchHints, isLocalBase, normalizeBase, providerById, validEndpoint } from '../providers';
import { pauseForRateLimit, quotaError, quotaReason } from './rateLimit';
import { readOnlyTools, requestImageChars, stubOldResults } from './stubs';

/** Every OpenAI-dialect provider: label, default base URL and whether the key may be empty. Derived from the registry. */
export const OPENAI_COMPAT: Record<string, { label: string; base: string; keyOptional?: boolean }> = Object.fromEntries(
  PROVIDERS.filter((p) => p.api === 'openai').map((p) => [p.id, { label: p.name, base: p.base || '', keyOptional: !!p.keyOptional }]),
);

export interface OpenAIClientOptions {
  /** Never resend a request reserved for just one provider call. */
  singleAttempt?: boolean;
  /** Hosted engines: send no Authorization header when the key is empty. */
  keyOptional?: boolean;
  /** Start in JSON tool mode (the connection test found no native tool calls). */
  toolMode?: 'native' | 'json';
  /** The short JSON tool mode prompt (small-model profile): signatures instead of full schemas. */
  lean?: boolean;
  /** Sampling temperature; dropped for the rest of the client's calls when a server rejects it. */
  temperature?: number;
  /** A server-managed route supplies its own authenticated transport. */
  transport?: (body: Record<string, unknown>, signal?: AbortSignal) => Promise<Response>;
}

/** Direct Chat supports this cap across model generations. Compatible
 * endpoints may still require the legacy name on their first request. */
export function chatTokenField(provider: string): 'max_completion_tokens' | 'max_tokens' {
  return provider === 'openai' ? 'max_completion_tokens' : 'max_tokens';
}

/** Matches a 4xx body that asks for max_completion_tokens instead of max_tokens (OpenAI's newer models). */
const WANTS_COMPLETION_TOKENS = /max_completion_tokens/i;
/** Matches a 4xx body that says the prompt plus the requested output do not fit the model's context window. */
const CONTEXT_FULL = /maximum context length|context length (?:of|is)|context window|prompt is too long|too many tokens|exceeds? the (?:model'?s )?(?:maximum|context)|max_tokens.*(?:too large|exceed)/i;

/**
 * The largest output that still fits after a "context full" error. Reads vLLM / OpenAI style numbers ("maximum
 * context length is 65536 tokens … 61000 in the messages") when present, otherwise halves the request.
 */
export function shrinkOutput(message: string, cap: number): number {
  const limit = Number((message.match(/maximum context length is (\d+)/i) || [])[1] || (message.match(/context (?:length|window) (?:of|is) (\d+)/i) || [])[1] || 0);
  const used = Number((message.match(/(\d+) (?:tokens )?in the messages/i) || [])[1] || (message.match(/prompt (?:contains|has|is) (\d+)/i) || [])[1] || 0);
  if (limit && used && limit - used - 64 < cap) return Math.max(0, limit - used - 64);
  return Math.floor(cap / 2);
}

const imagePart = (i: ToolImage) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } });

/** Matches a 4xx body that complains about the tools parameter rather than the request as a whole. */
const TOOL_REJECTED = /tool|function[_ ]?call|auto tool choice|--jinja|tool_choice|does not support tools/i;
/** Matches a 4xx body that rejects the temperature parameter (some reasoning models accept only the default). */
const TEMPERATURE_REJECTED = /temperature/i;
/** A schema as short type text: `string`, `"a"|"b"`, `{path: string, offset?: number}[]`. Two levels deep at most. */
function typeText(schema: any, depth: number): string {
  if (!schema || typeof schema !== 'object') return 'any';
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum.map((v: unknown) => JSON.stringify(v)).join('|');
  const type = Array.isArray(schema.type) ? schema.type.join('|') : schema.type;
  if (type === 'array') return `${typeText(schema.items, depth + 1)}[]`;
  if (type === 'object' || schema.properties) return depth > 1 ? 'object' : `{${fieldsText(schema, depth + 1)}}`;
  return typeof type === 'string' ? type : 'any';
}

/** An object schema's fields as `name: type`, optional ones marked `name?`. */
function fieldsText(schema: any, depth = 0): string {
  const props = schema && typeof schema.properties === 'object' && schema.properties ? Object.entries(schema.properties) : [];
  const required: unknown[] = Array.isArray(schema?.required) ? schema.required : [];
  return props.map(([key, sub]) => `${key}${required.includes(key) ? '' : '?'}: ${typeText(sub, depth)}`).join(', ');
}

/**
 * The instructions that teach JSON tool mode, with every tool's name, description and input schema. `lean` (the
 * small-model profile) sends one line per tool, its fields as a signature, and shorter instructions.
 */
export function jsonToolPrompt(tools: any[], lean = false): string {
  if (lean)
    return [
      'To use a tool, reply with only this block:',
      '```tool',
      '{"name": "tool_name", "input": {"field": "value"}}',
      '```',
      'One call per reply; its result comes in the next message. When the task is done, reply without a tool block.',
      'Tools:',
      ...tools.map((t) => `- ${t.name} {${fieldsText(t.input_schema)}}: ${String(t.description || '').slice(0, 160)}`),
    ].join('\n');
  const list = tools
    .map((t) => `- ${t.name}: ${String(t.description || '').slice(0, 400)}\n  input schema: ${JSON.stringify(t.input_schema || {})}`)
    .join('\n');
  return [
    'You can use tools. To call one, reply with ONLY a fenced block and nothing else:',
    '```tool',
    '{"name": "<tool name>", "input": { ... }}',
    '```',
    'Call one tool at a time and wait for its result, which arrives in the next message. When the task is done, reply normally without a tool block.',
    'Tools:',
    list,
  ].join('\n');
}

/** The protocol's reply for a tool block that holds no call; the model gets it back instead of the run ending. */
const TOOL_BLOCK_ERROR =
  'Error [E_ARGS]: the tool block is not a JSON object with a "name". Expected: {"name": "<tool name>", "input": { ... }} inside a ```tool fence';

/** Exact parse from the first "{" to the last "}". A well-formed ```tool block takes this path, so code fences inside
 * a file's content cannot cut the call short. Never throws. */
const exactObject = (s: string): any => {
  const start = s.indexOf('{');
  if (start < 0) return undefined;
  try {
    return JSON.parse(s.slice(start, s.lastIndexOf('}') + 1));
  } catch {
    return undefined;
  }
};

/** Tolerant parse (repairs almost-JSON) from the first "{". Never throws. */
const looseObject = (s: string): any => {
  const start = s.indexOf('{');
  if (start < 0) return undefined;
  try {
    return parseJSON(s.slice(start));
  } catch {
    return undefined;
  }
};

/** True when the entire reply, inside at most one fence, is one {"name", "input" | "arguments" | "parameters"} object. */
function wholeReplyIsCall(s: string): boolean {
  const body = s.trim().replace(/^```[\w-]*\s*([\s\S]*?)\s*```$/, '$1').trim();
  if (!body.startsWith('{') || !body.endsWith('}')) return false;
  const j = looseObject(body);
  return !!j && typeof j === 'object' && typeof j.name === 'string' && ['input', 'arguments', 'parameters'].some((k) => Object.hasOwn(j, k));
}

/**
 * Reads a JSON tool mode reply after removing <think> blocks. Returns the call to run; `{ name, error }` when the reply
 * is clearly a tool call that cannot run (an unknown tool, input that is not an object, a ```tool block without a
 * call), so the error goes back to the model instead of ending the run; or null for an ordinary answer, which ends the
 * run. An unknown name counts as a call only inside a ```tool fence or when the whole reply is the call object, so an
 * answer that shows JSON (a package.json, say) still ends the run. Never throws.
 */
export function readToolReply(
  text: string,
  tools: { name: string; input_schema?: unknown }[],
): { name: string; input: Record<string, any> } | { name: string; error: string } | null {
  const s = stripThinking(text);
  const fence = s.search(/```tool/i);
  const candidates = [
    fence >= 0 ? exactObject(s.slice(fence)) : undefined,
    looseObject((s.match(/```(?:tool|json)?\s*\n?([\s\S]*?)```/) || [])[1] || ''),
    looseObject(s.trim()),
  ];
  for (const j of candidates) {
    if (!j || typeof j !== 'object' || typeof j.name !== 'string') continue;
    const tool = tools.find((t) => t.name === j.name);
    if (tool) {
      const args = toolArguments(j.input ?? j.arguments ?? j.parameters, tool);
      return 'error' in args ? { name: j.name, error: args.error } : { name: j.name, input: args.input };
    }
    if (fence >= 0 || wholeReplyIsCall(s)) return { name: j.name, error: unknownToolText(j.name, tools.map((t) => t.name)) };
  }
  return fence >= 0 ? { name: '', error: TOOL_BLOCK_ERROR } : null;
}

/** Finds a runnable JSON tool call in a model reply: a ```tool fence, a ```json fence or a bare {"name":…, "input":…} object. */
export function parseToolCall(text: string, names: string[]): { name: string; input: Record<string, any> } | null {
  const reply = readToolReply(text, names.map((name) => ({ name })));
  return reply && 'input' in reply ? reply : null;
}

/** A readable error for a request that never reached the server (network, CORS, Chrome's local network prompt). */
export function unreachable(label: string, base: string): Error {
  const local = isLocalBase(base);
  const desktop = typeof window !== 'undefined' && !!(window as any).opendevvNative;
  const hint = desktop
    ? 'Check that the server is running and the address is right.'
    : local
      ? 'Check that the server is running, that it allows this page (CORS), and that the browser may reach apps on this device. Connect → Hosted → Test shows the exact fix.'
      : 'The browser may be blocking this provider (CORS). The OpenDevv desktop app calls it directly; Connect → Test shows what failed.';
  const e = new Error(`Could not reach ${label} at ${base}. ${hint}`);
  (e as any).unreachable = true;
  return e;
}

export function openaiClient(kind?: any, base?: any, apiKey?: any, model?: any, maxSteps = 14, opts: OpenAIClientOptions = {}): ModelClient {
  const label = (OPENAI_COMPAT[kind] || { label: kind }).label;
  const keyOptional = opts.keyOptional ?? !!(OPENAI_COMPAT[kind] && OPENAI_COMPAT[kind].keyOptional);
  const root = opts.transport ? '' : normalizeBase(base);
  const provider = providerById(kind);
  const flat = (c?: any) => (typeof c === 'string' ? c : (c || []).map((p: any) => p.text || '').join('\n'));
  // Remembered across complete() calls of this client: once a server rejects tools, later steps skip the retry.
  let toolMode: 'native' | 'json' = opts.toolMode || 'native';
  let tokenParam = chatTokenField(kind);
  // Also remembered: a server that rejects the temperature once gets none from then on.
  let temperature = typeof opts.temperature === 'number' && Number.isFinite(opts.temperature) ? opts.temperature : undefined;
  // DeepSeek and Kimi thinking models expect their reasoning back while one turn's tool calls are running.
  const keepReasoning = kind === 'deepseek' || kind === 'moonshot';
  // Whether tool images are sent: never on the text-only trial route, and no longer once a server refused one.
  let images = kind !== 'builtin';
  /** A user message with the text and, when images are sent, the images; otherwise the text says they were not. */
  const withImages = (said: string, shown: ToolImage[]) =>
    !shown.length ? said : images ? [{ type: 'text', text: said }, ...shown.map(imagePart)] : `${said}\n${IMAGE_NOT_SENT}`;
  return {
    kind,
    model,
    maxCalls: maxSteps,
    async complete({ system, messages, tools, max_tokens, onTool, onText, onWait, onUsage, resultBudget, signal, tool_choice }: any) {
      if (!apiKey && !keyOptional) throw new Error(`No ${label} API key set. Open Connect a model and paste your key.`);
      if (!opts.transport && (!provider || provider.api !== 'openai' || !validEndpoint(provider, root))) {
        throw new Error(`Check the server URL for ${label} in Connect a model.`);
      }
      const list = tools || [];
      // Stubs of old results offer to run a tool again only when it just reads (stubs.ts), and Gemini takes less image
      // data in one request than the others.
      const readOnly = readOnlyTools(list);
      const imageChars = requestImageChars(kind, root);
      const names = list.map((t: any) => t.name);
      const fns = list.map(({ name, description, input_schema }: any) => ({ type: 'function', function: { name, description, parameters: input_schema } }));
      const msgs: any[] = [{ role: 'system', content: system }, ...messages.map((m: any) => ({ role: m.role, content: flat(m.content) }))];
      // The loop's own messages (tool calls and results) start here.
      const start = msgs.length;
      let usage: { in: number; out: number } | null = { in: 0, out: 0 };
      let text = '';
      // Output budget for this request; shrunk when a server says the prompt plus the output do not fit.
      let cap = max_tokens || 4096;
      let retries = 0;
      // Rate-limit pauses for the current step; a step that gets an answer starts again from zero.
      let waits = 0;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (apiKey) headers.authorization = 'Bearer ' + apiKey;
      if (kind === 'openrouter' && typeof location !== 'undefined') {
        headers['HTTP-Referer'] = location.origin;
        headers['X-Title'] = 'OpenDevv';
      }
      // tool_choice holds until a reply calls a tool; a server that refuses it gets the step again without it.
      let called = false;
      let choosing = true;
      for (let step = 0; step < maxSteps; step++) {
        const json = list.length > 0 && toolMode === 'json';
        const sent = json ? [{ role: 'system', content: `${system}\n\n${jsonToolPrompt(list, opts.lean)}` }, ...msgs.slice(1)] : msgs;
        // msgs keeps every result whole; the oldest past the budget go as stubs in this request.
        const body: Record<string, any> = { model, messages: stubOldResults(sent, resultBudget, start, readOnly, imageChars), [tokenParam]: cap };
        if (temperature !== undefined) body.temperature = temperature;
        if (fns.length && !json) body.tools = fns;
        const choice = choosing && body.tools ? nextToolChoice(tool_choice, called, names) : undefined;
        if (choice) body.tool_choice = typeof choice === 'object' ? { type: 'function', function: { name: choice.name } } : choice;
        let r: any;
        try {
          r = opts.transport
            ? await opts.transport(body, signal)
            : await xfetch(root + '/chat/completions', { ...fetchHints(root), method: 'POST', redirect: 'error', signal, headers, body: JSON.stringify(body) });
        } catch (e) {
          if (opts.transport || signal?.aborted) throw e;
          throw unreachable(label, root);
        }
        if (!r.ok) {
          const t = await r.text();
          // A used-up quota or billing limit fails at once; no retry or other request can help.
          const spent = quotaReason(r.status, t);
          if (spent) throw quotaError(label, r.status, spent);
          const canNegotiate = !opts.singleAttempt && (r.status === 400 || r.status === 422) && retries < 4;
          if (canNegotiate && tokenParam === 'max_tokens' && WANTS_COMPLETION_TOKENS.test(t)) {
            tokenParam = 'max_completion_tokens';
            retries++;
            step--;
            continue;
          }
          if (canNegotiate && CONTEXT_FULL.test(t)) {
            const next = shrinkOutput(t, cap);
            if (next < 256)
              throw new Error(`The conversation no longer fits in ${model}'s context window on ${label}. Give the server a larger window (for example --max-model-len 65536, -c 65536 or OLLAMA_CONTEXT_LENGTH=64000) or pick a model with a longer context.`);
            cap = next;
            retries++;
            step--;
            continue;
          }
          if (canNegotiate && temperature !== undefined && TEMPERATURE_REJECTED.test(t)) {
            temperature = undefined;
            retries++;
            step--;
            continue;
          }
          // A per-minute quota (Gemini's free tier allows 15 requests a minute) refused this step before it ran; it is
          // not a refusal of images. Send the same step again after the pause the server asks for: the tool results
          // already in the conversation stay, so no tool runs twice and the run keeps going.
          if (await pauseForRateLimit(r.status, r.headers, t, { label, waits, singleAttempt: opts.singleAttempt, signal, onWait })) {
            waits++;
            step--;
            continue;
          }
          // Any failure of a request with images counts as a refusal of the images, once: llama-server answers 500
          // ("image input is not supported"), and the step follows a tool that already ran, so failing it would end
          // the pass. Send the step again without them, and no images after this. A rate limit is not about images.
          if (images && r.status !== 429 && !opts.singleAttempt && dropImages(msgs)) {
            images = false;
            for (const m of msgs) if (Array.isArray(m.content)) m.content = flat(m.content);
            step--;
            continue;
          }
          // The server does not take tool_choice: send the step again without it, before giving up native tools.
          if (canNegotiate && body.tool_choice && CHOICE_REFUSED.test(t)) {
            choosing = false;
            retries++;
            step--;
            continue;
          }
          // The server does not take native tools: retry this step in JSON tool mode.
          if (canNegotiate && fns.length && !json && TOOL_REJECTED.test(t)) {
            toolMode = 'json';
            step--;
            continue;
          }
          // A 429 after this step's pauses: the engine does not wait on top. Any other failure keeps its retries.
          throw new ProviderError(r.status, `${label} API ${r.status}: ${t.slice(0, 240)}`, { retried: r.status === 429 && waits > 0 });
        }
        const j = await r.json();
        waits = 0;
        const msg = (j.choices && j.choices[0] && j.choices[0].message) || {};
        // A partial count would understate the cost of the entire tool loop.
        const input = j.usage?.prompt_tokens, output = j.usage?.completion_tokens;
        if (usage && Number.isSafeInteger(input) && input >= 0 && Number.isSafeInteger(output) && output >= 0) {
          usage.in += input;
          usage.out += output;
        } else usage = null;
        onUsage?.(usage && { ...usage });
        const content = typeof msg.content === 'string' ? msg.content : flat(msg.content);
        if (json) {
          const call = readToolReply(content, list);
          if (!call) {
            text = content;
            if (onText && content) onText(content);
            return { text, usage };
          }
          let out;
          if ('error' in call) out = call.error;
          else {
            const t = list.find((x: any) => x.name === call.name);
            try {
              out = await onTool(t, call.input, { batch: batchId(), seq: 0 });
            } catch (e: any) {
              out = toolErrorText(e);
            }
          }
          msgs.push({ role: 'assistant', content });
          msgs.push(withGuide({ role: 'user', content: withImages(`Result of ${call.name || 'the tool block'}:\n${replyText(out)}`, replyImages([out])) }, out));
          continue;
        }
        if (content) {
          text = content;
          if (onText) onText(content);
        }
        const calls = uniqueToolCalls(msg.tool_calls || [], (call: any) => call.id);
        if (!calls.length) return { text, usage };
        called = true;
        msgs.push({ role: 'assistant', content: content || null, tool_calls: calls, ...(keepReasoning && msg.reasoning_content ? { reasoning_content: msg.reasoning_content } : {}) });
        const batch = batchId();
        const find = (c: any) => list.find((x: any) => x.name === (c.function && c.function.name));
        // Read-only calls run side by side, every other call alone and in order; replies keep the call order. An
        // unknown tool or arguments that are not one JSON object go back to the model as errors it can correct.
        const outs = await runToolCalls(calls, (c: any) => find(c)?.readOnly === true, async (c: any, seq: number) => {
          const t = find(c);
          if (!t) return unknownToolText(c.function && c.function.name, names);
          // Some local servers return arguments as an object instead of a JSON string.
          const args = toolArguments(c.function && c.function.arguments, t);
          if ('error' in args) return args.error;
          try {
            const out = await onTool(t, args.input, { batch, seq });
            return isImageReply(out) || replyGuide(out) ? out : replyText(out);
          } catch (e: any) {
            return toolErrorText(e);
          }
        }, signal);
        const shown = replyImages(outs);
        calls.forEach((c: any, i: number) =>
          msgs.push(withGuide({ role: 'tool', tool_call_id: c.id, content: replyText(outs[i]) + (isImageReply(outs[i]) && !images ? '\n' + IMAGE_NOT_SENT : '') }, outs[i])),
        );
        if (shown.length && images) msgs.push({ role: 'user', content: withImages(IMAGES_FOLLOW, shown) });
      }
      return { text, usage, exhausted: true };
    },
  };
}
