/** Preserve provider status separately from the untrusted diagnostic text. */
export class ProviderError extends Error {
  /** The quota or billing is used up: waiting cannot help, so nothing retries it. */
  readonly quota: boolean;
  /** A 429 that came after the client paused and resent the same step (clients/rateLimit.ts): outer retry loops do not
   * wait again. */
  readonly retried: boolean;
  /** A 429 that asks for a longer wait than a client pauses: the seconds it asks for. Nothing retries it. */
  readonly retryAfter?: number;
  constructor(readonly status: number, message: string, flags: { quota?: boolean; retried?: boolean; retryAfter?: number } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.quota = !!flags.quota;
    this.retried = !!flags.retried;
    this.retryAfter = flags.retryAfter;
  }
}

export type FailureKind = 'cancelled' | 'rejected' | 'access-lost' | 'conflict' | 'retryable' | 'permanent' | 'unknown';

/** Classify at the consumer boundary. Keep the original error (including the
 * on-disk version of a conflicting file) available to recovery handlers. */
export function failureKind(error: unknown): FailureKind {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const e = error as { name?: unknown; aborted?: unknown; rejected?: unknown; reconnect?: unknown };
  if (e.aborted === true || e.name === 'AbortError') return 'cancelled';
  if (e.rejected === true) return 'rejected';
  if (e.name === 'AccessLostError' || e.reconnect === true) return 'access-lost';
  if (e.name === 'ConflictError' || e.name === 'WriteConflictError') return 'conflict';
  if (error instanceof ProviderError) {
    if (error.quota || error.retryAfter !== undefined) return 'permanent';
    return [408, 429, 500, 502, 503, 504, 529].includes(error.status) ? 'retryable' : 'permanent';
  }
  return 'unknown';
}
