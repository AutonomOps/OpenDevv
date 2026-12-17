// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { isTransient } from './errors.ts';
import { sleep as realSleep } from './sleep.ts';

export interface RetryOptions {
  /** Extra attempts after the first. Default 3. */
  retries?: number;
  /** Wait before the first retry, in milliseconds. Default 100. */
  delayMs?: number;
  /** Multiplier applied to each later wait. Default 2. */
  factor?: number;
  /** Whether a failed attempt may be retried. Default isTransient. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** How to wait. Default sleep from sleep.ts; tests pass a recorder. */
  sleep?: (ms: number) => Promise<void>;
}

/** Calls fn until it succeeds, waiting delayMs * factor ** (attempt - 1) between attempts. */
export async function retry<T>(fn: (attempt: number) => T | Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { retries = 3, delayMs = 100, factor = 2, shouldRetry = isTransient, sleep = realSleep } = options;
  if (!Number.isInteger(retries) || retries < 0) throw new RangeError('retries must be an integer of at least 0');
  if (typeof delayMs !== 'number' || !(delayMs >= 0)) throw new RangeError('delayMs must be at least 0');
  if (typeof factor !== 'number' || !(factor >= 1)) throw new RangeError('factor must be at least 1');
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      if (attempt > retries || !shouldRetry(error, attempt)) throw error;
      await sleep(delayMs * factor ** (attempt - 1));
    }
  }
}
