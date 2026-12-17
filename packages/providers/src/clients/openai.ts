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
 */
import type { ModelClient } from '../../../protocol/src/domain';
import { xfetch } from '../../../workspaces/src/net';
import { parseJSON } from '../../../harness/src/json';
import { ProviderError } from '../../../protocol/src/errors';
import { uniqueToolCalls } from './toolCalls';
import { PROVIDERS, fetchHints, isLocalBase, normalizeBase, providerById, validEndpoint } from '../providers';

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

/** Matches a 4xx body that complains about the tools parameter rather than the request as a whole. */
const TOOL_REJECTED = /tool|function[_ ]?call|auto tool choice|--jinja|tool_choice|does not support tools/i;

/** The instructions that teach JSON tool mode, with every tool's name, description and input schema. */
export function jsonToolPrompt(tools: any[]): string {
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

/** Finds a JSON tool call in a model reply: a ```tool fence, a ```json fence or a bare {"name":…, "input":…} object. */
export function parseToolCall(text: string, names: string[]): { name: string; input: Record<string, any> } | null {
  const s = String(text || '');
  const fence = s.match(/```(?:tool|json)?\s*\n?([\s\S]*?)```/);
  const candidates = [fence ? fence[1] : '', s.trim()];
  for (const c of candidates) {
    if (!c || c.indexOf('{') < 0) continue;
    const j = parseJSON(c.slice(c.indexOf('{'))) as any;
    if (j && typeof j === 'object' && typeof j.name === 'string' && names.includes(j.name)) {
      const input = j.input ?? j.arguments ?? j.parameters ?? {};
      return { name: j.name, input: typeof input === 'string' ? (parseJSON(input) as any) || {} : input };
    }
  }
  return null;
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
  // DeepSeek and Kimi thinking models expect their reasoning back while one turn's tool calls are running.
  const keepReasoning = kind === 'deepseek' || kind === 'moonshot';
  return {
    kind,
    model,
    maxCalls: maxSteps,
    async complete({ system, messages, tools, max_tokens, onTool, onText, signal }: any) {
      if (!apiKey && !keyOptional) throw new Error(`No ${label} API key set. Open Connect a model and paste your key.`);
      if (!opts.transport && (!provider || provider.api !== 'openai' || !validEndpoint(provider, root))) {
        throw new Error(`Check the server URL for ${label} in Connect a model.`);
      }
      const list = tools || [];
      const names = list.map((t: any) => t.name);
      const fns = list.map(({ name, description, input_schema }: any) => ({ type: 'function', function: { name, description, parameters: input_schema } }));
      const msgs: any[] = [{ role: 'system', content: system }, ...messages.map((m: any) => ({ role: m.role, content: flat(m.content) }))];
      let usage: { in: number; out: number } | null = { in: 0, out: 0 };
      let text = '';
      // Output budget for this request; shrunk when a server says the prompt plus the output do not fit.
      let cap = max_tokens || 4096;
      let retries = 0;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (apiKey) headers.authorization = 'Bearer ' + apiKey;
      if (kind === 'openrouter' && typeof location !== 'undefined') {
        headers['HTTP-Referer'] = location.origin;
        headers['X-Title'] = 'OpenDevv';
      }
      for (let step = 0; step < maxSteps; step++) {
        const json = list.length > 0 && toolMode === 'json';
        const sent = json ? [{ role: 'system', content: `${system}\n\n${jsonToolPrompt(list)}` }, ...msgs.slice(1)] : msgs;
        const body: Record<string, any> = { model, messages: sent, [tokenParam]: cap };
        if (fns.length && !json) body.tools = fns;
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
          // The server does not take native tools: retry this step in JSON tool mode.
          if (canNegotiate && fns.length && !json && TOOL_REJECTED.test(t)) {
            toolMode = 'json';
            step--;
            continue;
          }
          throw new ProviderError(r.status, `${label} API ${r.status}: ${t.slice(0, 240)}`);
        }
        const j = await r.json();
        const msg = (j.choices && j.choices[0] && j.choices[0].message) || {};
        // A partial count would understate the cost of the entire tool loop.
        const input = j.usage?.prompt_tokens, output = j.usage?.completion_tokens;
        if (usage && Number.isSafeInteger(input) && input >= 0 && Number.isSafeInteger(output) && output >= 0) {
          usage.in += input;
          usage.out += output;
        } else usage = null;
        const content = typeof msg.content === 'string' ? msg.content : flat(msg.content);
        if (json) {
          const call = parseToolCall(content, names);
          if (!call) {
            text = content;
            if (onText && content) onText(content);
            return { text, usage };
          }
          const t = list.find((x: any) => x.name === call.name);
          let out;
          try {
            out = await onTool(t, call.input || {});
          } catch (e: any) {
            out = 'Error: ' + ((e && e.message) || e);
          }
          msgs.push({ role: 'assistant', content });
          msgs.push({ role: 'user', content: `Result of ${call.name}:\n${typeof out === 'string' ? out : JSON.stringify(out)}` });
          continue;
        }
        if (content) {
          text = content;
          if (onText) onText(content);
        }
        const calls = uniqueToolCalls(msg.tool_calls || [], (call: any) => call.id);
        if (!calls.length) return { text, usage };
        msgs.push({ role: 'assistant', content: content || null, tool_calls: calls, ...(keepReasoning && msg.reasoning_content ? { reasoning_content: msg.reasoning_content } : {}) });
        for (const c of calls) {
          // Some local servers return arguments as an object instead of a JSON string.
          const raw = c.function && c.function.arguments;
          let input: Record<string, any> = {};
          if (raw && typeof raw === 'object') input = raw;
          else {
            try {
              input = JSON.parse(raw || '{}');
            } catch {
              input = (parseJSON(String(raw || '')) as any) || {};
            }
          }
          const t = list.find((x: any) => x.name === (c.function && c.function.name));
          let out;
          try {
            out = t ? await onTool(t, input) : `Unknown tool ${c.function && c.function.name}`;
          } catch (e: any) {
            out = 'Error: ' + ((e && e.message) || e);
          }
          msgs.push({ role: 'tool', tool_call_id: c.id, content: typeof out === 'string' ? out : JSON.stringify(out) });
        }
      }
      return { text, usage, exhausted: true };
    },
  };
}
