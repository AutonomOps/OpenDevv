// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * ordinal(n: number): string
 *
 * The English ordinal for a non-negative integer: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 112th.
 * Anything else throws a RangeError.
 */
export function ordinal(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`ordinal expects a non-negative integer, got ${n}`);
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}
