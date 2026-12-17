/** Preserve provider status separately from the untrusted diagnostic text. */
export class ProviderError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ProviderError';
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
    return [408, 429, 500, 502, 503, 504, 529].includes(error.status) ? 'retryable' : 'permanent';
  }
  return 'unknown';
}
