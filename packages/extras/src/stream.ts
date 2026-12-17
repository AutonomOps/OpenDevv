/**
 * extras/stream.ts
 *
 * askStream(): the same call as ask(), delivered as it is written.
 *   - API keys, the GLM Coding Plan and hosted servers (every OpenAI-compatible route) and Anthropic: real
 *     server-sent-events streaming from the provider. Hosted servers without a key get no Authorization header.
 *   - Trial streams come from the same-origin service. CLI subscriptions and
 *     the paired browser companion return a complete answer.
 * Native streams never resubmit a failed request.
 */
import { currentProjectModel } from './projectModel';
import { ProviderError } from '../../protocol/src/errors';
import { chatTokenField, OPENAI_COMPAT } from '../../providers/src/clients/openai';
import { responsesClient } from '../../providers/src/clients/responses';
import { fetchHints, normalizeBase, providerById, validEndpoint } from '../../providers/src/providers';
import { costOf } from '../../providers/src/pricing';
import { trialCompletion } from '../../providers/src/trial';
import type { Settings } from '../../protocol/src/domain';
import type { NativeProject } from '../../workspaces/src/sources';
import { xstream } from '../../workspaces/src/net';
import { ask, askParent, embedded, requestSettings, untilAborted, type AskOptions, type AskResult } from './ai';

export interface StreamOptions extends AskOptions {
  /** Called with the full text so far, every time more arrives. */
  onDelta: (textSoFar: string) => void;
}

/** Reads an SSE body and calls `onData` with each `data:` payload. */
async function readSSE(res: Response, onData: (data: string) => boolean | void, signal?: AbortSignal): Promise<void> {
  if (!res.body) throw new Error('No response body');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (payload && onData(payload)) return;
        }
        signal?.throwIfAborted();
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Reveals an already complete answer progressively, so every provider reads the same way. */
async function reveal(text: string, onDelta: (t: string) => void, signal?: AbortSignal): Promise<void> {
  // Progress follows elapsed time, not tick count: hidden tabs throttle timers to ~1s, and the answer must still
  // finish in about two seconds there. A hidden page gets the whole answer at once.
  const total = Math.min(2200, 400 + text.length * 0.7);
  const t0 = performance.now();
  for (;;) {
    if (signal?.aborted) return;
    if (typeof document !== 'undefined' && document.hidden) break;
    const k = Math.min(1, (performance.now() - t0) / total);
    if (k >= 1) break;
    onDelta(text.slice(0, Math.max(1, Math.floor(text.length * k))));
    await new Promise((r) => setTimeout(r, 16));
  }
  onDelta(text);
}

export async function askStream(o: StreamOptions, route?: Settings, project?: NativeProject): Promise<AskResult> {
  if (embedded()) return askParent(o, o.onDelta);
  const s0 = route ?? await requestSettings();
  o.signal?.throwIfAborted();
  // A per-tool model (Studio's model picker) on the same connection.
  const want = s0.provider === 'builtin' ? '' : (o.model && o.model.trim()) || currentProjectModel();
  const s = want ? { ...s0, model: want } : s0;
  if (o.reservedProvider && (s.provider !== o.reservedProvider || s.model !== o.model)) {
    throw new Error('The connection changed. Check your spending limit and try again.');
  }
  const messages = [...(o.history || []), ...(o.prompt != null ? [{ role: 'user' as const, content: o.prompt }] : [])];
  const t0 = Date.now();
  let text = '';
  const done = (usage?: { in: number; out: number }): AskResult => {
    const est = (x: string) => Math.ceil(String(x || '').length / 4);
    const inTok = usage ? usage.in : est(o.system) + est(JSON.stringify(messages));
    const outTok = usage ? usage.out : est(text);
    return { text, model: s.model, ms: Date.now() - t0, cost: costOf(s.model, inTok, outTok) };
  };
  // Never re-submit an interrupted, metered request through another transport.
  if (s.provider === 'builtin') {
    const response = await trialCompletion({
      model: s.model, max_tokens: o.maxTokens || 4096, stream: true,
      messages: [{ role: 'system', content: o.system }, ...messages],
    }, o.signal);
    let finished = false;
    let usage;
    await readSSE(response, data => {
      if (data === '[DONE]') { finished = true; return; }
      const event = JSON.parse(data);
      if (event.usage) usage = { in: event.usage.prompt_tokens, out: event.usage.completion_tokens };
      const delta = event.choices?.[0]?.delta?.content;
      if (delta) { text += delta; o.onDelta(text); }
    });
    if (!finished) throw new Error('Trial response interrupted. Check your allowance before retrying.');
    return done(usage);
  }
  if (s.provider === 'openai' && s.openaiResponses === true) {
    const client = responsesClient(s.apiKey, s.model, s.baseUrl, delta => {
      text += delta;
      o.onDelta(text);
    });
    const result = await untilAborted(client.complete({
      system: o.system, messages, signal: o.signal, max_tokens: o.maxTokens,
    }), o.signal);
    if (text !== result.text) o.onDelta(result.text);
    text = result.text;
    return done(result.usage ?? undefined);
  }
  const native = window.opendevvNative;
  if (native && (!native.openStream || !native.readStream || !native.cancel)) {
    const result = await ask(o, s, project);
    await reveal(result.text, o.onDelta, o.signal);
    return result;
  }
  let accepted = false;
  try {
    if (s.provider === 'anthropic') {
      const res = await xstream('https://api.anthropic.com/v1/messages', {
        method: 'POST', redirect: 'error',
        signal: o.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: s.model, max_tokens: o.maxTokens || 4096, system: o.system, messages, stream: true }),
      });
      accepted = res.ok;
      if (!res.ok) throw new ProviderError(res.status, `Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const usage = { in: 0, out: 0 };
      let finished = false;
      await readSSE(res, (d) => {
        const ev = JSON.parse(d);
        if (ev.type === 'message_stop') { finished = true; return true; }
        if (ev.type === 'error') throw new Error('Anthropic stream interrupted.');
        if (ev.type === 'content_block_delta' && ev.delta && ev.delta.text) { text += ev.delta.text; o.onDelta(text); }
        if (ev.type === 'message_start' && ev.message?.usage) usage.in = ev.message.usage.input_tokens || 0;
        if (ev.type === 'message_delta' && ev.usage) usage.out = ev.usage.output_tokens || 0;
      }, o.signal);
      if (!finished) throw new Error('Anthropic stream interrupted.');
      return done(usage.in || usage.out ? usage : undefined);
    }
    const compat = OPENAI_COMPAT[s.provider];
    if (compat) {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (s.apiKey) headers.authorization = 'Bearer ' + s.apiKey;
      if (s.provider === 'openrouter') {
        headers['HTTP-Referer'] = location.origin;
        headers['X-Title'] = 'OpenDevv';
      }
      const provider = providerById(s.provider);
      const base = normalizeBase(s.baseUrl || compat.base);
      if (!provider || !validEndpoint(provider, base)) throw new Error('Check the provider endpoint.');
      const url = base + '/chat/completions';
      const res = await xstream(url, {
        ...fetchHints(url),
        method: 'POST', redirect: 'error',
        signal: o.signal,
        headers,
        body: JSON.stringify({ model: s.model, [chatTokenField(s.provider)]: o.maxTokens || 4096, stream: true, messages: [{ role: 'system', content: o.system }, ...messages] }),
      });
      accepted = res.ok;
      if (!res.ok) throw new ProviderError(res.status, `${s.provider} ${res.status}: ${(await res.text()).slice(0, 200)}`);
      // Some hosted servers ignore stream:true and send a complete Chat
      // response. Consume it once without buying the same answer again.
      if (res.headers.get('content-type')?.includes('application/json')) {
        const reply = await res.json();
        o.signal?.throwIfAborted();
        const content = reply.choices?.[0]?.message?.content;
        if (typeof content !== 'string') throw new Error('Invalid Chat response.');
        text = content;
        o.onDelta(text);
        return done(reply.usage && { in: reply.usage.prompt_tokens, out: reply.usage.completion_tokens });
      }
      let finished = false;
      await readSSE(res, (d) => {
        if (d === '[DONE]') { finished = true; return true; }
        const event = JSON.parse(d);
        if (event.error) throw new Error('Chat stream interrupted.');
        const choice = event.choices?.[0];
        if (choice?.finish_reason) finished = true;
        const delta = choice?.delta?.content;
        if (delta) { text += delta; o.onDelta(text); }
      }, o.signal);
      if (!finished) throw new Error('Chat stream interrupted.');
      return done();
    }
  } catch (e) {
    // Never replay a stream after acceptance, even if it ended before
    // the first delta. Only a rejected stream option permits negotiation.
    if (native || o.reservedProvider || o.signal?.aborted || accepted ||
        !(e instanceof ProviderError) || ![400, 422].includes(e.status) || !/\bstream(?:ing)?\b/i.test(e.message)) throw e;
    o.onRetry?.('Streaming was not available, waiting for the full answer…');
  }
  const r = await untilAborted(ask(o, s, project), o.signal);
  await reveal(r.text, o.onDelta, o.signal);
  return r;
}

/** Re-exported from ai.ts (it lives there so plain ask() calls stop at once as well). */
export { untilAborted };
