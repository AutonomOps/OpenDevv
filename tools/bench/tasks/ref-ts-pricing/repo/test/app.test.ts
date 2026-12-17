// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDiscount, formatCents, lineTotal, receipt, taxFor } from '../src/app.ts';

test('applyDiscount rounds to the nearest cent', () => {
  assert.equal(applyDiscount(1000, 10), 900);
  assert.equal(applyDiscount(999, 50), 500);
  assert.throws(() => applyDiscount(100, 101), RangeError);
});

test('taxFor uses the category rate', () => {
  assert.equal(taxFor(1000, 'general'), 200);
  assert.equal(taxFor(1000, 'books'), 0);
});

test('lineTotal multiplies and discounts', () => {
  assert.equal(lineTotal({ sku: 'pen', unitCents: 150, qty: 3, category: 'general' }, 10), 405);
});

test('receipt prints lines and totals', () => {
  const r = receipt([
    { sku: 'tea', unitCents: 450, qty: 2, category: 'food' },
    { sku: 'novel', unitCents: 1299, qty: 1, category: 'books' },
  ]);
  assert.deepEqual(r.lines, ['2 x tea  9.00', '1 x novel  12.99']);
  assert.equal(r.subtotal, 2199);
  assert.equal(r.tax, 45);
  assert.equal(r.total, 2244);
  assert.equal(formatCents(-5), '-0.05');
});
