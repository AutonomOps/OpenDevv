// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Checkout: the printed receipt. Pricing rules live in pricing.ts and are re-exported here.
 * All amounts are integer cents.
 */
import { lineTotal, taxFor, type Line } from './pricing.ts';

export { TAX_RATES, applyDiscount, lineTotal, taxFor } from './pricing.ts';
export type { Category, Line } from './pricing.ts';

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
