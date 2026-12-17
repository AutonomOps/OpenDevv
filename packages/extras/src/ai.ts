/**
 * extras/ai.ts
 *
 * The AI gateway every Extras tool uses. It reads the same provider settings as the OpenDevv app and resolves them
 * with the same function (routeFor in opendevv/harness/providers.ts), so there is one place to connect a model:
 *   - Trial        → The operator's model, after explicit consent on this tab
 *   - API key      → Anthropic, OpenAI, Gemini, xAI, DeepSeek, Kimi, GLM, MiniMax, Qwen, Mistral, OpenRouter, Together,
 *                    Fireworks or Groq with the user's key and model
 *   - Subscription → Claude Code or Codex through the desktop app, or the GLM Coding Plan's key
 *   - Hosted       → the user's own server: Ollama, llama.cpp, LM Studio, vLLM, SGLang, TensorRT-LLM or any /v1 server
 * When none is connected, ask() throws NotConnectedError and the page shows the provider cards instead.
 *
 * Automatic retries are disabled for metered trial requests.
 */
import { currentProjectModel } from './projectModel';
import { needsJsonTools, type ToolChecks } from '../../providers/src/diagnostics/capabilities';
import { failureKind, ProviderError } from '../../protocol/src/errors';
import { makeClient } from '../../providers/src/clients/makeClient';
import { DEFAULT_SETTINGS } from '../../renderer/src/store/constants';
import { parseJSON } from '../../harness/src/json';
import { normalizeBase, providerById, routeFor, type RouteState } from '../../providers/src/providers';
import { readProviderKey, readTabProviderKey } from '../../providers/src/secrets';
import { trialApproved } from '../../providers/src/trial';
import { MODEL_LABEL, costOf } from '../../providers/src/pricing';
import type { ChatMessage, Settings } from '../../protocol/src/domain';
import type { NativeProject } from '../../workspaces/src/sources';

/** localStorage keys shared with the OpenDevv app. */
export const KEYS = { openDevv: 'opendevv.settings', v0: 'opendevv-v0.settings' };

/** Thrown when no model is connected; pages catch it and show the connect cards. */
export class NotConnectedError extends Error {
  readonly notConnected = true;
  constructor() {
    super('Open Connect a model in OpenDevv and select an available provider.');
  }
}

/** Shared connection preferences. Persisted key entries are presence markers only. */
interface OpenDevvSettings extends RouteState {
  toolModes?: Record<string, 'native' | 'json'>;
  toolChecks?: ToolChecks;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return fallback;
  }
};

/** Never spread a legacy settings object into the public tool API. It can include unrelated credentials. */
function settingsFor(e: OpenDevvSettings, key: string, purpose: 'summary' | 'request'): Settings | null {
  const { customModel, maxRounds, threshold, stepBudget, accent, themePref, motion } = read<Settings>(KEYS.v0, DEFAULT_SETTINGS);
  const base = { ...DEFAULT_SETTINGS, customModel, maxRounds, threshold, stepBudget, accent, themePref, motion };
  if (e.testMode) {
    const model = e.models?.test;
    return model && trialApproved(model) ? { ...base, provider: 'builtin', model, apiKey: '', baseUrl: undefined } : null;
  }
  const p = providerById(e.provider);
  if (!p || p.group === 'test') return null;
  // A frame or desktop view can show model and cost hints without retrieving the host's secret.
  const marked = Object.hasOwn(e.keys || {}, p.id);
  const hostSummary = purpose === 'summary' && marked && (embedded() || !!window.opendevvNative);
  // A protected server must not silently become a keyless route when its URL or tab changes.
  if (p.keyOptional && !key && marked && !hostSummary) return null;
  const r = routeFor(hostSummary ? { ...p, keyOptional: true } : p, { ...e, keys: { [p.id]: key } }, !!window.opendevvNative?.runtime);
  if (!r) return null;
  const toolMode = needsJsonTools(e, r.provider, r.model) ? 'json' : undefined;
  const apiKey = purpose === 'request' ? r.apiKey : '';
  return { ...base, provider: r.provider as Settings['provider'], apiKey, model: r.model, baseUrl: r.baseUrl, toolMode,
    ...(r.openaiResponses ? { openaiResponses: true } : {}) };
}

/** Tool views need the model and pricing, never the credential used to make a request. */
export function resolveSettings(e = read<OpenDevvSettings>(KEYS.openDevv, {})): Settings | null {
  const p = providerById(e.provider);
  const key = window.parent === window && !window.opendevvNative && !e.testMode && p &&
    (p.api === 'anthropic' || p.api === 'openai') ? readTabProviderKey(p.id, e.bases?.[p.id]) : '';
  return settingsFor(e, key, 'summary');
}

/** A short label for the connected model, or '' when not connected. */
export function connectionLabel(): string {
  const s = resolveSettings();
  if (!s) {
    const e = read<OpenDevvSettings>(KEYS.openDevv, {});
    const p = providerById(e.provider);
    if (p && !e.testMode && (embedded() || window.opendevvNative) &&
        (p.api === 'runtime' || Object.hasOwn(e.keys || {}, p.id))) return p.name;
    return '';
  }
  const name = (MODEL_LABEL as any)[s.model] || s.model;
  return s.provider === 'builtin' ? `${name} · Trial` : `${name} \u00b7 ${providerById(s.provider)?.name || s.provider}`;
}

/** A tool can ask to open Connect. Only the user can approve a trial. */
export function enableTestMode(): void {
  if (embedded()) window.parent.postMessage({ type: 'opendevv:connect' }, location.origin);
  else location.assign('OpenDevv.dc.html?connect=trial');
}

/** A comparison may reject a different connection, never supply the host
 * with a replacement URL or read the host credential. */
export function comparisonConnection(s: Settings): string {
  const endpoint = normalizeBase(s.baseUrl || providerById(s.provider)?.base);
  return JSON.stringify([s.provider, endpoint, s.provider === 'openai' && s.openaiResponses === true]);
}

export interface AskOptions {
  system: string;
  prompt?: string;
  /** Earlier turns for chat-style tools. */
  history?: ChatMessage[];
  maxTokens?: number;
  signal?: AbortSignal;
  /** Called before each retry with a human-readable reason. */
  onRetry?: (reason: string) => void;
  /** Another model id on the connected provider (Prompt Lab's A/B test of two routes). */
  model?: string;
  /** An existing reservation restricts the route and permits only one attempt. */
  reservedProvider?: string;
  expectedConnection?: string;
}

export interface AskResult {
  text: string;
  model: string;
  ms: number;
  /** Estimated cost in USD at list prices (null when the model has no published price). */
  cost: number | null;
  fallbackFrom?: string;
}

export function embedded() {
  return window.parent !== window && location.origin !== 'null' &&
    new URLSearchParams(location.search).get('embed') === '1';
}

/** Only top-level callers may retrieve stored provider keys. Credentials live
 * in the request settings and are never written back into localStorage. */
export async function requestSettings(): Promise<Settings> {
  if (window.parent !== window) throw new NotConnectedError();
  const saved = read<OpenDevvSettings>(KEYS.openDevv, {});
  const provider = providerById(saved.provider);
  let key = '';
  if (!saved.testMode && provider && (provider.api === 'anthropic' || provider.api === 'openai')) {
    const vault = window.opendevvNative?.opendevv?.secret;
    if (window.opendevvNative && !vault) throw new NotConnectedError();
    key = await readProviderKey(provider.id, saved.bases?.[provider.id], vault);
  }
  const settings = settingsFor(saved, key, 'request');
  if (!settings) throw new NotConnectedError();
  return settings;
}

/** Each frame request has its own reply channel. Only serializable prompt
 * fields cross the boundary. Connection settings always come from the host. */
export function askParent(o: AskOptions, onDelta?: (text: string) => void): Promise<AskResult> {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const abort = () => {
      port1.postMessage({ cancel: true });
      finish();
      reject(new DOMException('Stopped', 'AbortError'));
    };
    const timer = setTimeout(() => {
      finish();
      reject(new NotConnectedError());
    }, 5000);
    function finish() {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', abort);
      window.removeEventListener('pagehide', abort);
      port1.close();
    }
    if (o.signal?.aborted) return abort();
    o.signal?.addEventListener('abort', abort, { once: true });
    window.addEventListener('pagehide', abort, { once: true });
    port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      if (data.accepted) return;
      if (typeof data.delta === 'string') return onDelta?.(data.delta);
      if (typeof data.retry === 'string') return o.onRetry?.(data.retry);
      finish();
      if (data.error) reject(data.notConnected ? new NotConnectedError() : new Error(data.error));
      else resolve(data.result);
    };
    const { system, prompt, history, maxTokens, model, reservedProvider, expectedConnection } = o;
    window.parent.postMessage({
      type: 'opendevv:ask', stream: !!onDelta, options: { system, prompt, history, maxTokens, model, reservedProvider, expectedConnection },
    }, location.origin, [port2]);
  });
}

/** Rejects with an AbortError as soon as `signal` aborts, even when `p` itself cannot be cancelled. */
export function untilAborted<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new DOMException('Stopped', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Stopped', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new Error('Stopped'));
    });
  });

/** One model call with the connected provider. Retries rate limits twice. Stop (the signal) ends it at once. */
export async function ask(o: AskOptions, route?: Settings, project?: NativeProject): Promise<AskResult> {
  if (embedded()) return askParent(o);
  const connected = route ?? await requestSettings();
  // A model named by the call (per-tool picker) wins; otherwise the open project's default model (Workspaces), if any.
  const want = connected.provider === 'builtin' ? '' : (o.model && o.model.trim()) || currentProjectModel();
  const settings = want ? { ...connected, model: want } : connected;
  if (o.reservedProvider && (settings.provider !== o.reservedProvider || settings.model !== o.model)) {
    throw new Error('The connection changed. Check your spending limit and try again.');
  }
  if (o.expectedConnection !== undefined && o.expectedConnection !== comparisonConnection(settings)) {
    throw new Error('The connection changed. Start a new comparison.');
  }
  const client = makeClient(settings, project, !!o.reservedProvider);
  const messages: ChatMessage[] = [...(o.history || []), ...(o.prompt != null ? [{ role: 'user' as const, content: o.prompt }] : [])];
  const t0 = Date.now();
  for (let attempt = 0; ; attempt++) {
    try {
      // Settings and retry delays are asynchronous. Do not start a request
      // after a stop, even when the transport would reject it immediately.
      o.signal?.throwIfAborted();
      // Stop remains immediate even when a transport is slow to acknowledge cancellation.
      const r = await untilAborted(client.complete({
        system: o.system, messages, max_tokens: o.maxTokens || 4096, signal: o.signal,
        onWait: (seconds: number) => o.onRetry?.(`Rate limited, retrying in ${seconds}s`),
      }), o.signal);
      const est = (s: string) => Math.ceil(String(s || '').length / 4);
      const inTok = r.usage ? r.usage.in : est(o.system) + est(JSON.stringify(messages));
      const outTok = r.usage ? r.usage.out : est(r.text);
      return { text: r.text, model: client.model, ms: Date.now() - t0, cost: costOf(client.model, inTok, outTok), fallbackFrom: client.fallbackFrom };
    } catch (e) {
      const msg = String((e && (e as Error).message) || e);
      if (o.reservedProvider || connected.provider === 'builtin') throw e;
      const kind = failureKind(e);
      if (kind !== 'retryable' && kind !== 'unknown') throw e;
      // The client already paused and resent this request as long as the API asked (clients/rateLimit.ts).
      if (e instanceof ProviderError && e.retried) throw e;
      const status = e instanceof ProviderError ? e.status : undefined;
      if (attempt < 1 && (status ? status === 408 : /no data for|timed? ?out|network|failed to fetch/i.test(msg)) && !o.signal?.aborted) {
        o.onRetry?.('The model was slow to answer, asking again…');
        continue;
      }
      if (attempt < 2 && (status ? status === 429 || status === 529 : /rate|429|limit|overloaded|529/i.test(msg)) && !o.signal?.aborted) {
        const wait = attempt === 0 ? 8000 : 20000;
        o.onRetry?.(`Rate limited, retrying in ${wait / 1000}s`);
        await sleep(wait, o.signal);
        continue;
      }
      throw e;
    }
  }
}

/** ask() for structured output: asks for JSON only and parses it tolerantly. Throws when nothing parses. */
export async function askJSON<T = any>(o: AskOptions & { shape: string }): Promise<AskResult & { data: T }> {
  const r = await ask({
    ...o,
    system: `${o.system}\n\nRespond with JSON only, no prose and no code fences, matching this shape:\n${o.shape}`,
  });
  const data = parseJSON(r.text) as T;
  if (data == null) throw new Error('The model did not return valid JSON. Try again or pick a stronger model.');
  return { ...r, data };
}
