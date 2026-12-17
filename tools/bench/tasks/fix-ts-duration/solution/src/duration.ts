// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Durations in job settings: "90s", "1h30m", "2h 15m 10s", "250ms".
 *
 * parseDuration(text) returns milliseconds. A duration is one or more parts; each part is a whole number immediately
 * followed by a unit: h (hours), m (minutes), s (seconds) or ms (milliseconds). Parts may be separated by spaces and
 * are added up. Leading and trailing spaces are ignored. Anything else throws a SyntaxError: an empty string, a
 * number without a unit, an unknown unit, a negative or decimal number, or extra text after the last part.
 *
 * formatDuration(ms) writes the shortest form back: 5400000 becomes "1h30m" and 0 becomes "0s".
 */
const UNITS: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1_000, ms: 1 };
const ORDER = ['h', 'm', 's', 'ms'];

const WHOLE = /^(?:\d+(?:ms|h|m|s)\s*)+$/;
const PART = /(\d+)(ms|h|m|s)/g;

export function parseDuration(text: string): number {
  const source = String(text).trim();
  if (!WHOLE.test(source)) throw new SyntaxError(`Invalid duration: "${text}"`);
  let total = 0;
  for (const [, amount, unit] of source.matchAll(PART)) total += Number(amount) * UNITS[unit];
  return total;
}

export function formatDuration(ms: number): string {
  if (!Number.isSafeInteger(ms) || ms < 0) throw new RangeError('ms must be a non-negative whole number');
  if (ms === 0) return '0s';
  let rest = ms;
  let out = '';
  for (const unit of ORDER) {
    const amount = Math.floor(rest / UNITS[unit]);
    if (amount > 0) {
      out += `${amount}${unit}`;
      rest -= amount * UNITS[unit];
    }
  }
  return out;
}
