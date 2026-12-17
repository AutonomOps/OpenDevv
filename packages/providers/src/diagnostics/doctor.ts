/**
 * opendevv/connect/doctor.ts
 *
 * The connection test behind every Test button in the Connect window, plus model discovery ("Load models").
 *
 * For an API key or a hosted server it runs, in order:
 *   1. reach    GET {base}/models. Tells a dead server, a CORS block, a rejected key and a wrong path apart.
 *               A failed request is retried with mode:'no-cors': if that opaque request gets through, the server is
 *               up and only CORS is missing; if not, nothing is listening (or Chrome's local network prompt was
 *               declined).
 *   2. model    the chosen model is in the server's list (or one is picked for the user).
 *   3. chat     a 32-token "Reply with OK" request, timed.
 *   4. tools    hosted and custom servers only: does the reply call get_time correctly? A rejection switches
 *               the provider to JSON tool mode (see clients/openai.ts) instead of failing runs later.
 *   5. context  Ollama only: the loaded model's context window from /api/ps (agents want 64K).
 * Every failed check carries a one-line fix (the exact command, with this page's origin filled in).
 */
import { trialStatus } from '../trial';
import { chatTokenField } from '../clients/openai';
import { responsesClient } from '../clients/responses';
import { xfetch } from '../../../workspaces/src/net';
import { ENGINES, withOrigin } from '../engines';
import { fetchHints, isLocalBase, normalizeBase, validEndpoint, type Provider } from '../providers';

export type CheckState = 'ok' | 'warn' | 'fail' | 'info';

export interface Check {
  id: 'reach' | 'model' | 'chat' | 'tools' | 'context' | 'runtime';
  label: string;
  state: CheckState;
  detail: string;
  /** A command or setting that fixes it (copyable). */
  fix?: string;
}

export interface DoctorResult {
  at: number;
  ok: boolean;
  checks: Check[];
  models: string[];
  /** Latency of the chat probe in ms (0 when it did not run). */
  ms: number;
  summary: string;
  /** Set when the server rejected native tools; the store remembers it for the provider. */
  toolMode?: 'native' | 'json';
  /** A model the doctor picked because none was set. */
  picked?: string;
  /** The context window the server loaded the tested model with (Ollama's /api/ps), in tokens. */
  contextWindow?: number;
}

export interface Target {
  openaiResponses?: boolean;
  p: Provider;
  base: string;
  key: string;
  model: string;
  /** The page origin, for CORS fixes. */
  origin: string;
}

const TIMEOUT = 9000;
const desktop = () => typeof window !== 'undefined' && !!(window as any).opendevvNative;

/** A native transport can ignore cancellation. Reject and abort on the same deadline. */
async function probe<T>(ms: number, send: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('timeout'));
      ctl.abort();
    }, ms);
  });
  try {
    return await Promise.race([send(ctl.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** fetch through the desktop bridge when present, with a timeout. Resolves to the response or an error string. */
async function call(url: string, init: Record<string, any>, ms = TIMEOUT): Promise<{ res?: any; err?: string; ms: number }> {
  const t0 = performance.now();
  try {
    const res = await probe(ms, signal => xfetch(url, { ...fetchHints(url), ...init, redirect: 'error', signal }));
    return { res, ms: Math.round(performance.now() - t0) };
  } catch (e: any) {
    return { err: /timeout/.test(String(e && e.message)) ? 'timeout' : String((e && e.message) || e), ms: Math.round(performance.now() - t0) };
  }
}

/** Headers for the provider's protocol. Hosted servers without a key get no Authorization header. */
export function authHeaders(p: Provider, key: string): Record<string, string> {
  if (p.api === 'anthropic') return { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  const h: Record<string, string> = {};
  if (key) h.authorization = 'Bearer ' + key;
  if (p.id === 'openrouter' && typeof location !== 'undefined') {
    h['HTTP-Referer'] = location.origin;
    h['X-Title'] = 'OpenDevv';
  }
  return h;
}

/** Model ids from a /models answer: OpenAI's data[].id, Ollama's models[].name, Gemini's "models/…" prefix removed. */
export function idsOf(j: any): string[] {
  const rows: any[] = (j && (Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : Array.isArray(j) ? j : [])) || [];
  const ids = rows.map((m) => (typeof m === 'string' ? m : m && (m.id || m.name || m.model))).filter(Boolean).map((s: string) => String(s).replace(/^models\//, ''));
  // Keep the server's order (Ollama lists the most recently used first); only drop duplicates.
  return Array.from(new Set(ids));
}

const modelsUrl = (t: Target) => (t.p.api === 'anthropic' ? 'https://api.anthropic.com/v1/models' : normalizeBase(t.base) + '/models');

/** Is anything listening at the base URL? A no-cors request succeeds (opaque) even when CORS is missing. */
async function listening(url: string): Promise<boolean> {
  try {
    await probe(5000, signal => fetch(url, { ...fetchHints(url), mode: 'no-cors', signal }));
    return true;
  } catch {
    return false;
  }
}

/** Load models: the ids a key or server can use. */
export async function listModels(t: Target): Promise<{ ids: string[]; error?: string }> {
  if (!validEndpoint(t.p, normalizeBase(t.base))) return { ids: [], error: 'Check the provider endpoint.' };
  const r = await call(modelsUrl(t), { method: 'GET', headers: authHeaders(t.p, t.key) });
  if (r.err) return { ids: [], error: r.err === 'timeout' ? 'No answer within 9 s.' : `Could not reach ${normalizeBase(t.base) || t.p.name}. Run Test for the fix.` };
  if (!r.res.ok) {
    const body = String(await r.res.text()).slice(0, 160);
    return { ids: [], error: r.res.status === 401 || r.res.status === 403 ? 'The key was rejected.' : `HTTP ${r.res.status} ${body}` };
  }
  try {
    return { ids: idsOf(await r.res.json()) };
  } catch {
    return { ids: [], error: 'The server answered, but not with a model list.' };
  }
}

/** A native call needs a reply id and the requested function's empty argument object. */
function calledTimeTool(calls: unknown): boolean {
  if (!Array.isArray(calls) || calls.length !== 1) return false;
  const [call] = calls;
  if (typeof call?.id !== 'string' || !call.id.trim() || call.type !== 'function' || call.function?.name !== 'get_time') return false;
  const raw = call.function.arguments;
  try {
    // Like the client, accept local servers that return an object directly.
    const args = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return args !== null && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).length === 0;
  } catch {
    return false;
  }
}

/** Only visible text counts as an answer. Reasoning and tool blocks may precede it. */
function answerText(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  return content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('').trim();
}

/** One chat request. Returns ms and the first words, or an error. */
async function chatProbe(t: Target, model: string, withTools: boolean): Promise<{ ok: boolean; ms: number; text: string; toolCalls: number; status: number; error: string }> {
  if (t.p.id === 'openai' && t.openaiResponses === true) {
    const start = performance.now();
    const ms = () => Math.round(performance.now() - start);
    try {
      // One request, like the other probes: a rate limit is reported, not waited out.
      const result = await probe(30000, signal => responsesClient(t.key, model, t.base, undefined, { singleAttempt: true }).complete({
        system: 'Reply with a single word.', messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 512, signal,
      }));
      return { ok: true, ms: ms(), text: result.text, toolCalls: 0, status: 200, error: '' };
    } catch (error) {
      return { ok: false, ms: ms(), text: '', toolCalls: 0, status: 0, error: error instanceof Error ? error.message : 'Responses request failed.' };
    }
  }
  const headers = { 'content-type': 'application/json', ...authHeaders(t.p, t.key) };
  const messages = t.p.api === 'anthropic';
  const url = messages ? 'https://api.anthropic.com/v1/messages' : normalizeBase(t.base) + '/chat/completions';
  const body: Record<string, any> = withTools
    ? {
        model,
        max_tokens: 256,
        messages: [{ role: 'user', content: 'What time is it? Use the get_time tool to find out.' }],
        tools: [{ type: 'function', function: { name: 'get_time', description: 'Returns the current time.', parameters: { type: 'object', properties: {}, required: [] } } }],
      }
    : { model, [chatTokenField(t.p.id)]: 32, messages: [{ role: 'user', content: 'Reply with the single word OK.' }] };
  // Local models may need to load into memory first: allow a minute.
  const r = await call(url, { method: 'POST', headers, body: JSON.stringify(body) }, isLocalBase(url) ? 60000 : 30000);
  const fail = (error: string, status = 0) => ({ ok: false, ms: r.ms, text: '', toolCalls: 0, status, error });
  if (r.err) return fail(r.err);
  try {
    if (!r.res.ok) return fail(String(await r.res.text()).slice(0, 200), r.res.status);
    const data = await r.res.json();
    const message = messages ? data : data?.choices?.[0]?.message;
    const text = answerText(message?.content);
    if (!withTools && !text) return fail('The model returned no visible answer.');
    const toolCalls = withTools && calledTimeTool(message?.tool_calls) ? 1 : 0;
    return { ok: true, ms: r.ms, text, toolCalls, status: r.res.status, error: '' };
  } catch {
    return fail('The server returned an unreadable response.');
  }
}

/** Runs the checks for one provider. Never throws. */
export async function runDoctor(t: Target): Promise<DoctorResult> {
  const checks: Check[] = [];
  const g = ENGINES[t.p.id];
  const fixOf = (s?: string) => (s ? withOrigin(s, t.origin) : undefined);
  const done = (extra: Partial<DoctorResult> = {}): DoctorResult => {
    const fail = checks.some((c) => c.state === 'fail');
    const warn = checks.some((c) => c.state === 'warn');
    return { at: Date.now(), ok: !fail, checks, models: [], ms: 0, summary: fail ? 'Needs attention' : warn ? 'Works, with warnings' : 'Ready', ...extra };
  };

  // Checking availability never submits a prompt or spends trial credit.
  if (t.p.group === 'test') {
    try {
      const status = await trialStatus();
      checks.push({ id: 'reach', label: 'Trial service', state: status.enabled ? 'ok' : 'fail',
        detail: status.enabled ? 'Available on this installation.' : 'Choose a key, a subscription or your own server.' });
      if (status.enabled) checks.push({ id: 'model', label: status.models[0], state: status.authenticated ? 'ok' : 'warn',
        detail: status.authenticated ? 'Signed in. This check used no credits.' : 'Sign in to use the trial.' });
      return done({ models: status.models });
    } catch (e: any) {
      checks.push({ id: 'reach', label: 'Trial service', state: 'fail', detail: String((e && e.message) || e).slice(0, 200) });
      return done();
    }
  }

  // Claude / ChatGPT subscriptions: the CLI runs inside the desktop app.
  if (t.p.api === 'runtime') {
    const native = (window as any).opendevvNative;
    if (native && native.runtime) checks.push({ id: 'runtime', label: 'Desktop app found', state: 'ok', detail: `${t.p.vendor} runs from the desktop app. Sign in inside ${t.p.vendor} once.` });
    else checks.push({ id: 'runtime', label: 'Needs the desktop app', state: 'fail', detail: `${t.p.vendor} runs on your machine, which a browser page cannot start.`, fix: 'Install the OpenDevv desktop app, then sign in inside ' + t.p.vendor + '.' });
    return done();
  }

  const base = normalizeBase(t.base);
  if (!validEndpoint(t.p, base)) {
    checks.push({ id: 'reach', label: 'Server URL', state: 'fail', detail: 'Check the endpoint for ' + t.p.name + '.', fix: t.p.endpointHint || t.p.base });
    return done();
  }
  if (!t.key && !t.p.keyOptional) {
    checks.push({ id: 'reach', label: 'API key', state: 'fail', detail: `Paste your ${t.p.name} key first.`, fix: t.p.keyUrl });
    return done();
  }

  // 1. reach
  const r = await call(modelsUrl(t), { method: 'GET', headers: authHeaders(t.p, t.key) });
  let models: string[] = [];
  const local = isLocalBase(base);
  if (r.err) {
    const up = !desktop() && r.err !== 'timeout' ? await listening(modelsUrl(t)) : false;
    if (r.err === 'timeout') checks.push({ id: 'reach', label: 'Server answers', state: 'fail', detail: `No answer from ${base} within 9 s.`, fix: g ? fixOf(g.steps[g.steps.length - 1].cmd) : undefined });
    else if (up && t.p.group !== 'hosted')
      checks.push({
        id: 'reach',
        label: 'Browser access',
        state: 'fail',
        detail: `${t.p.name} answered, but its API does not accept calls from web pages (CORS), so the browser blocked the response. That is ${t.p.vendor}'s setting, not yours. The OpenDevv desktop app calls it directly.`,
        fix: 'Use the OpenDevv desktop app, or reach the same models through OpenRouter, which allows browser calls.',
      });
    else if (up)
      checks.push({
        id: 'reach',
        label: 'Browser access (CORS)',
        state: 'fail',
        detail: `${t.p.name} is running but does not allow this page (${t.origin}). ${g ? g.cors : 'Allow this origin on the server or its proxy.'} The desktop app needs no CORS setting.`,
        fix: fixOf(g ? g.corsFix : 'Access-Control-Allow-Origin: {origin}'),
      });
    else if (local)
      checks.push({
        id: 'reach',
        label: 'Server answers',
        state: 'fail',
        detail: `Nothing answered at ${base}. Start the server with the command above. In Chrome, also choose Allow when the site asks to reach apps on this device (local network access).`,
        fix: g ? fixOf(g.steps[g.steps.length - 1].cmd) : undefined,
      });
    else
      checks.push({
        id: 'reach',
        label: 'Browser access',
        state: 'fail',
        detail: `The browser could not call ${base}. ${t.p.name} may not allow calls from web pages (CORS). The OpenDevv desktop app calls it directly.`,
        fix: 'Use the OpenDevv desktop app, or OpenRouter, which allows browser calls.',
      });
    return done();
  }
  const status = r.res.status;
  if (status === 401 || status === 403) {
    checks.push({ id: 'reach', label: t.p.keyOptional ? 'Server key' : 'API key accepted', state: 'fail', detail: t.p.keyOptional ? `The server wants a key (HTTP ${status}). Paste the key it was started with (--api-key).` : `${t.p.name} rejected the key (HTTP ${status}).`, fix: t.p.keyOptional ? undefined : t.p.keyUrl });
    return done();
  }
  if (r.res.ok) {
    try {
      models = idsOf(await r.res.json());
    } catch {
      models = [];
    }
    checks.push({ id: 'reach', label: t.p.keyOptional ? 'Server answers' : 'API key accepted', state: 'ok', detail: `${base || 'api.anthropic.com'} answered in ${r.ms} ms${models.length ? ` · ${models.length} model${models.length === 1 ? '' : 's'}` : ''}` });
  } else {
    // Some providers have no /models route; the chat probe below still decides.
    const hint = status === 404 && !/\/v\d/.test(base) ? ` Most servers expect the URL to end in /v1 (try ${base}/v1).` : '';
    checks.push({ id: 'reach', label: 'Model list', state: 'warn', detail: `GET /models returned HTTP ${status}.${hint}` });
  }

  // 2. model
  let model = (t.model || '').trim();
  let picked: string | undefined;
  if (!model && models.length) {
    model = picked = models[0];
    checks.push({ id: 'model', label: 'Model', state: 'ok', detail: `None was set; picked ${model}. Change it below if you prefer another.` });
  } else if (!model) {
    checks.push({ id: 'model', label: 'Model', state: 'fail', detail: t.p.group === 'hosted' ? 'The server lists no models. Download or load one first.' : 'Type the model id to use.', fix: t.p.id === 'ollama' ? 'ollama pull qwen3.8:27b' : t.p.id === 'lmstudio' ? 'lms load openai/gpt-oss-20b' : undefined });
    return done({ models });
  } else if (models.length && !models.includes(model) && !models.some((m) => m.endsWith('/' + model) || model.endsWith('/' + m))) {
    checks.push({ id: 'model', label: 'Model', state: 'warn', detail: `${model} is not in the list this ${t.p.keyOptional ? 'server' : 'key'} returned. Available: ${models.slice(0, 6).join(', ')}${models.length > 6 ? '…' : ''}` });
  } else checks.push({ id: 'model', label: 'Model', state: 'ok', detail: model });

  // 3. chat
  const c = await chatProbe(t, model, false);
  if (!c.ok) {
    const nf = c.status === 404 || /not found|does not exist|unknown model|no such model/i.test(c.error);
    checks.push({ id: 'chat', label: 'Answers a prompt', state: 'fail', detail: c.status ? `HTTP ${c.status}: ${c.error}` : c.error === 'timeout' ? 'No answer in time. A local model may still be loading; try again.' : c.error, fix: nf && t.p.id === 'ollama' ? `ollama pull ${model}` : undefined });
    return done({ models, picked });
  }
  checks.push({ id: 'chat', label: 'Answers a prompt', state: 'ok', detail: `${c.ms} ms${c.text ? ` · “${c.text.trim().slice(0, 32)}”` : ''}` });

  // 4. tools (hosted and custom servers: support varies by engine flags and model template)
  let toolMode: 'native' | 'json' | undefined;
  if (t.p.group === 'hosted') {
    const tc = await chatProbe(t, model, true);
    if (tc.ok && tc.toolCalls > 0) {
      toolMode = 'native';
      checks.push({ id: 'tools', label: 'Tool calling', state: 'ok', detail: 'Native tool calls work.' });
    } else {
      toolMode = 'json';
      checks.push({
        id: 'tools',
        label: 'Tool calling',
        state: 'warn',
        detail: tc.status && !tc.ok
          ? `The server rejected tools (HTTP ${tc.status}). OpenDevv will use JSON tool mode.`
          : 'The test received no valid get_time call. OpenDevv will use JSON tool mode.',
        fix: g ? g.tools : undefined,
      });
    }
  }

  // 5. context (Ollama reports the loaded window in /api/ps)
  let contextWindow = 0;
  if (t.p.id === 'ollama') {
    const ps = await call(base.replace(/\/v1$/, '') + '/api/ps', { method: 'GET', headers: {} }, 4000);
    let ctx = 0;
    let loaded = model;
    if (ps.res && ps.res.ok) {
      try {
        const j = await ps.res.json();
        // The model just answered the probe, so it is normally the loaded one; otherwise report what is loaded.
        const ours = (j.models || []).find((m: any) => m.name === model || m.model === model);
        const row = ours || (j.models || [])[0];
        ctx = (row && (row.context_length || row.context || (row.details && row.details.context_length))) || 0;
        loaded = (row && (row.name || row.model)) || model;
        // Only the tested model's own window may size its runs (context/profile.ts reads it as settings.contextWindow).
        if (ours && Number(ctx) > 0) contextWindow = Math.floor(Number(ctx));
      } catch {
        ctx = 0;
      }
    }
    if (ctx && ctx < 32000) checks.push({ id: 'context', label: 'Context window', state: 'warn', detail: `${loaded} is loaded with a ${Math.round(ctx / 1024)}K window. Agents lose track of a repository below 64K.`, fix: 'OLLAMA_CONTEXT_LENGTH=64000 ollama serve' });
    else if (ctx) checks.push({ id: 'context', label: 'Context window', state: 'ok', detail: `${Math.round(ctx / 1024)}K tokens loaded.` });
    else checks.push({ id: 'context', label: 'Context window', state: 'info', detail: 'Ollama sizes the window by VRAM (4K under 24 GiB). Start it with OLLAMA_CONTEXT_LENGTH=64000 for agents.', fix: 'OLLAMA_CONTEXT_LENGTH=64000 ollama serve' });
  }

  const res = done({ models, picked, ms: c.ms, toolMode, ...(contextWindow ? { contextWindow } : {}) });
  if (res.ok) res.summary = `${res.summary} · ${c.ms} ms${models.length ? ` · ${models.length} model${models.length === 1 ? '' : 's'}` : ''}`;
  return res;
}
