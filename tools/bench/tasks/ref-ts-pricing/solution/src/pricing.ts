// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Pricing rules for the checkout. All amounts are integer cents.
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
