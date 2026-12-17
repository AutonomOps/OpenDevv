/**
 * OpenDevv-v0/engine/clients/rateLimit.ts
 *
 * How every model client (OpenAI-compatible Chat, OpenAI Responses, Anthropic Messages) answers a refused request:
 *   - The quota or billing is used up: a ProviderError marked `quota`, at once, that says so. Waiting cannot help, so
 *     nothing retries it. Signals, as the providers document them: OpenAI's insufficient_quota and spend-limit codes
 *     (developers.openai.com/api/docs/guides/rate-limits), a Gemini QuotaFailure on a per-day quota or a quota of 0,
 *     Anthropic's billing_error, enforced_spend_limit_reached and "You have reached your specified … API usage limits"
 *     (platform.claude.com/docs/en/api/rate-limits), and any HTTP 402.
 *   - A rate limit (429) that says when to retry (retry-after-ms, Retry-After in seconds or as an HTTP date, Gemini's
 *     RetryInfo, a "retry in 27.9s" or "try again in 6m0s" message): pause that long, at least 1 s, then send the same
 *     request again, at most RATE_WAITS times in a row.
 *   - A 429 that asks for longer than RATE_WAIT_CAP (an hourly or daily limit): a ProviderError that says how long, at
 *     once. One more request after a capped pause could not succeed.
 *   - A 429 that says nothing about when to retry gets no pause here: the error goes to the caller as before.
 * A 429 that ends a step after one or more pauses is marked `retried`, so the engine (harness/src/loop.ts) does not wait
 * on top. Any other failure keeps the engine's usual retry.
 */
import { ProviderError } from '../../../protocol/src/errors';

/** The longest single pause, in seconds. A 429 that asks for longer fails at once (longWaitError). */
export const RATE_WAIT_CAP = 60;
/** Pauses for one request in a row; the refusal after the last one goes to the caller. */
export const RATE_WAITS = 3;
/** The longest a client pauses for one request before its error reaches the caller: 3 × 60 s. */
export const RATE_WAIT_BOUND = RATE_WAITS * RATE_WAIT_CAP;

/** Response headers: a fetch Headers object or the desktop bridge's lookup, which answers undefined when absent. */
export type HeaderLookup = { get(name: string): string | null | undefined } | null | undefined;

/** The provider's error object: OpenAI's and Anthropic's { error }, Gemini's [{ error }]. Null when the body is not JSON. */
function errorOf(body: string): any {
  try {
    const j = JSON.parse(body);
    return (Array.isArray(j) ? j[0] : j)?.error ?? null;
  } catch {
    return null;
  }
}

/** A Gemini error's google.rpc details of one type ('QuotaFailure', 'RetryInfo'). */
const detailsOf = (error: any, type: string): any[] =>
  (Array.isArray(error?.details) ? error.details : []).filter((d: any) => String(d?.['@type'] || '').endsWith('google.rpc.' + type));

/** Codes for a used-up quota or spend limit: OpenAI's billing codes, Anthropic's billing error and spend cap. */
const QUOTA_CODES = [
  'insufficient_quota', 'credit_balance_exhausted', 'project_spend_limit_exceeded', 'organization_spend_limit_exceeded',
  'billing_error', 'enforced_spend_limit_reached',
];

/** "384ms", "27.9s", "6m0s" or "1h2m3s" (Go and protobuf duration text) in seconds; NaN for anything else. */
function durationSeconds(text: string): number {
  const unit: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 };
  const parts = text.match(/\d+(?:\.\d+)?(?:ms|h|m|s)/g);
  if (!parts || parts.join('') !== text) return NaN;
  return parts.reduce((sum, part) => {
    const [, n, u] = part.match(/^(\d+(?:\.\d+)?)(ms|h|m|s)$/)!;
    return sum + Number(n) * unit[u];
  }, 0);
}

/** Why waiting cannot help this refusal (a code or quota id), or '' when it is not about quota or billing. */
export function quotaReason(status: number, body: string): string {
  const error = errorOf(body);
  const code = [error?.code, error?.type, error?.details?.error_code].find(c => typeof c === 'string' && QUOTA_CODES.includes(c));
  if (code) return code;
  // Gemini says which quota ran out. A per-minute quota refills; a per-day quota or a quota of 0 does not soon.
  const violations = detailsOf(error, 'QuotaFailure').flatMap((d: any) => (Array.isArray(d.violations) ? d.violations : []));
  const spent = violations.find((v: any) => /PerDay/i.test(String(v?.quotaId || '')) || String(v?.quotaValue) === '0');
  if (spent) return String(spent.quotaId || spent.quotaMetric || 'quota of 0').slice(0, 80);
  if (/^You have reached your specified (workspace )?API usage limits/i.test(String(error?.message || ''))) return 'spend limit';
  return status === 402 ? 'HTTP 402' : '';
}

/** The error for a used-up quota, marked so that no caller waits and retries it. `label` is the provider's name
 * ('Google Gemini', or 'OpenAI API' as the registry spells it). */
export function quotaError(label: string, status: number, reason: string): ProviderError {
  return new ProviderError(
    status,
    `The ${label.replace(/ API$/, '')} API quota is used up (${reason}). Waiting will not help: check the plan, billing or spend limit for this key, or connect another model.`,
    { quota: true },
  );
}

/** "75 seconds", "about 6 minutes", "about 2 hours". */
function waitText(seconds: number): string {
  if (seconds < 120) return `${Math.ceil(seconds)} seconds`;
  if (seconds < 7200) return `about ${Math.round(seconds / 60)} minutes`;
  return `about ${Math.round(seconds / 3600)} hours`;
}

/** The error for a 429 that asks for a longer wait than a client pauses. It says how long, and failureKind calls it
 * permanent, so neither the engine nor ask() retries it within the run. */
export function longWaitError(label: string, seconds: number): ProviderError {
  return new ProviderError(
    429,
    `The ${label.replace(/ API$/, '')} API asks to wait ${waitText(seconds)} before the next request, longer than OpenDevv pauses for a rate limit. Try again later or connect another model.`,
    { retryAfter: seconds },
  );
}

/** Seconds the server asks a client to wait, from its headers or its error body; undefined when it does not say. */
export function retryAfterSeconds(headers: HeaderLookup, body: string, now = Date.now()): number | undefined {
  const asked: number[] = [];
  const ms = headers?.get('retry-after-ms')?.trim();
  if (ms && Number.isFinite(Number(ms))) asked.push(Number(ms) / 1000);
  const after = headers?.get('retry-after')?.trim();
  // RFC 9110: delay-seconds or an HTTP date.
  if (after && /^\d+(\.\d+)?$/.test(after)) asked.push(Number(after));
  else if (after && Number.isFinite(Date.parse(after))) asked.push((Date.parse(after) - now) / 1000);
  for (const info of detailsOf(errorOf(body), 'RetryInfo')) asked.push(durationSeconds(String(info?.retryDelay || '')));
  const said = body.match(/(?:retry|try again) in ((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/i);
  if (said) asked.push(durationSeconds(said[1]));
  const known = asked.filter(Number.isFinite);
  return known.length ? Math.max(...known) : undefined;
}

/** Resolves after `ms`, or rejects at once when the run is stopped. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Stopped'));
    };
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
  });
}

export interface RateLimitStep {
  /** The provider's name for the errors ('Google Gemini', 'OpenAI API'). */
  label: string;
  /** Pauses already made for this request; the client counts each true answer and starts again after an answer. */
  waits: number;
  /** A request reserved for one provider call is never sent twice. */
  singleAttempt?: boolean;
  signal?: AbortSignal;
  /** Told before the pause, so the run can show it. */
  onWait?: (seconds: number, reason: string) => void;
}

/**
 * For a refused request: true after pausing as long as a 429 asks (the caller sends the same request again), false
 * when the caller handles the refusal itself (another status, a used-up quota, no retry information, no pauses left).
 * Throws longWaitError when the 429 asks for longer than RATE_WAIT_CAP.
 */
export async function pauseForRateLimit(status: number, headers: HeaderLookup, body: string, step: RateLimitStep): Promise<boolean> {
  if (status !== 429 || quotaReason(status, body)) return false;
  const asked = retryAfterSeconds(headers, body);
  if (asked === undefined) return false;
  if (asked > RATE_WAIT_CAP) throw longWaitError(step.label, asked);
  if (step.singleAttempt || step.waits >= RATE_WAITS) return false;
  // A date already past or a delay of 0 allows a resend now. The 1 s floor is a minimal backoff: it absorbs a client
  // clock that runs behind the server's, and a server that keeps answering so cannot drive the resends in a tight loop.
  const seconds = Math.max(1, Math.ceil(asked));
  step.onWait?.(seconds, 'Rate limited by the model API');
  await pause(seconds * 1000, step.signal);
  return true;
}
