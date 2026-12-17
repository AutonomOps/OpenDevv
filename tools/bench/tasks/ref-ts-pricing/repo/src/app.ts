// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Checkout: pricing rules and the printed receipt. All amounts are integer cents.
 */

export type Category = 'food' | 'general' | 'books';

export interface Line {
  sku: string;
  unitCents: number;
  qty: number;
  category: Category;
}

/** Tax rates per category, in percent. */
export const TAX_RATES: Readonly<Record<Category, number>> = Object.freeze({ food: 5, general: 20, books: 0 });

/** The price after a percentage discount, rounded to the nearest cent (halves round up). */
export function applyDiscount(cents: number, percent: number): number {
  if (!(percent >= 0 && percent <= 100)) throw new RangeError(`discount must be between 0 and 100, got ${percent}`);
  return Math.round((cents * (100 - percent)) / 100);
}

/** The tax owed on an amount in a category, rounded to the nearest cent. */
export function taxFor(cents: number, category: Category): number {
  const rate = TAX_RATES[category];
  if (rate === undefined) throw new RangeError(`unknown category ${category}`);
  return Math.round((cents * rate) / 100);
}

/** A line's total before tax: unit price times quantity, with the discount applied to that total. */
export function lineTotal(line: Line, discountPercent = 0): number {
  if (!Number.isInteger(line.qty) || line.qty < 1) throw new RangeError(`bad quantity for ${line.sku}`);
  return applyDiscount(line.unitCents * line.qty, discountPercent);
}

/** Cents as "12.34", with a leading minus sign for negative amounts. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export interface Receipt {
  lines: string[];
  subtotal: number;
  tax: number;
  total: number;
}

/** The receipt for a cart: one printed line per item, then the totals in cents. */
export function receipt(lines: Line[], discountPercent = 0): Receipt {
  let subtotal = 0;
  let tax = 0;
  const printed: string[] = [];
  for (const line of lines) {
    const net = lineTotal(line, discountPercent);
    subtotal += net;
    tax += taxFor(net, line.category);
    printed.push(`${line.qty} x ${line.sku}  ${formatCents(net)}`);
  }
  return { lines: printed, subtotal, tax, total: subtotal + tax };
}
