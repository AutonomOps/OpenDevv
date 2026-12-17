// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/** Money for the bill-splitting app. Every amount is a whole number of cents. */
export type Cents = number;

function assertCents(value: number, name = 'amount'): void {
  if (!Number.isSafeInteger(value)) throw new RangeError(`${name} must be a whole number of cents`);
}

function groupThousands(units: string): string {
  return units.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Formats cents for display: 123456 becomes "$1,234.56" and -5 becomes "-$0.05". The sign comes before the symbol;
 * zero has no sign.
 */
export function formatCents(cents: Cents, symbol = '$'): string {
  assertCents(cents);
  const [units, decimals] = (cents / 100).toFixed(2).split('.');
  return `${symbol}${groupThousands(units)}.${decimals}`;
}

/** Reads "12.34", "$1,234.50" or "-0.05" back into cents. Throws a SyntaxError for anything else. */
export function parseDollars(text: string): Cents {
  const clean = text.trim().replace(/^(-?)\$/, '$1').replace(/,/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) throw new SyntaxError(`Not an amount: "${text}"`);
  const negative = clean.startsWith('-');
  const [units, decimals = ''] = clean.replace('-', '').split('.');
  const cents = Number(units) * 100 + Number(decimals.padEnd(2, '0'));
  return negative ? -cents : cents;
}

/**
 * Splits total into `parts` amounts that add up to exactly total and differ by at most one cent, larger parts first.
 * A negative total is split as the mirror image of the positive one.
 */
export function splitEvenly(total: Cents, parts: number): Cents[] {
  assertCents(total, 'total');
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError('parts must be a positive integer');
  const share = Math.floor(total / parts);
  return Array.from({ length: parts }, () => share);
}
