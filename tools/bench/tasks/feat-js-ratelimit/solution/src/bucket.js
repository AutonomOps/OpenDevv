// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * A token bucket. It starts full with `capacity` tokens and gains `refillPerSecond` tokens per second, never more
 * than `capacity`. Tokens are counted exactly (fractions included); `available()` reports whole tokens.
 * `now` returns the current time in milliseconds and can be replaced in tests.
 *
 *   const bucket = createBucket({ capacity: 10, refillPerSecond: 2 });
 *   if (bucket.tryRemove()) send();
 */
const checkCount = (n) => {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
};

export function createBucket({ capacity, refillPerSecond, now = () => Date.now() }) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity must be a positive integer');
  if (!(refillPerSecond > 0)) throw new RangeError('refillPerSecond must be positive');
  let tokens = capacity;
  let last = now();

  const refill = () => {
    const time = now();
    if (time > last) tokens = Math.min(capacity, tokens + ((time - last) * refillPerSecond) / 1000);
    last = Math.max(last, time);
  };

  return {
    capacity,
    refillPerSecond,
    /** Takes n tokens and returns true, or returns false and takes nothing. */
    tryRemove(n = 1) {
      checkCount(n);
      refill();
      if (tokens < n) return false;
      tokens -= n;
      return true;
    },
    /** Whole tokens available right now. */
    available() {
      refill();
      return Math.floor(tokens);
    },
    /** Milliseconds until n tokens are available (0 now, Infinity above the capacity). Takes nothing. */
    timeUntilAvailable(n = 1) {
      checkCount(n);
      refill();
      if (tokens >= n) return 0;
      if (n > capacity) return Infinity;
      return Math.ceil(((n - tokens) * 1000) / refillPerSecond);
    },
    /** Fills the bucket and restarts refilling from now. */
    reset() {
      tokens = capacity;
      last = now();
    },
  };
}
