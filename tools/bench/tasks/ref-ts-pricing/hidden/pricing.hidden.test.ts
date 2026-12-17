// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pricing from '../src/pricing.ts';
import * as app from '../src/app.ts';

test('the pricing helpers live in src/pricing.ts', () => {
  assert.equal(typeof pricing.applyDiscount, 'function');
  assert.equal(typeof pricing.taxFor, 'function');
  assert.equal(typeof pricing.lineTotal, 'function');
  assert.deepEqual({ ...pricing.TAX_RATES }, { food: 5, general: 20, books: 0 });
});

test('app.ts re-exports the same functions instead of keeping copies', () => {
  assert.equal(app.applyDiscount, pricing.applyDiscount);
  assert.equal(app.taxFor, pricing.taxFor);
  assert.equal(app.lineTotal, pricing.lineTotal);
  assert.equal(app.TAX_RATES, pricing.TAX_RATES);
});

test('receipt formatting stays in app.ts', () => {
  assert.equal(typeof app.receipt, 'function');
  assert.equal(typeof app.formatCents, 'function');
  assert.equal((pricing as Record<string, unknown>).receipt, undefined);
  assert.equal((pricing as Record<string, unknown>).formatCents, undefined);
});

test('applyDiscount keeps its rounding and range check', () => {
  assert.equal(pricing.applyDiscount(1000, 10), 900);
  assert.equal(pricing.applyDiscount(999, 50), 500);
  assert.equal(pricing.applyDiscount(1005, 10), 905);
  assert.equal(pricing.applyDiscount(1234, 0), 1234);
  assert.equal(pricing.applyDiscount(1234, 100), 0);
  assert.throws(() => pricing.applyDiscount(100, -1), RangeError);
  assert.throws(() => pricing.applyDiscount(100, 100.5), RangeError);
  assert.throws(() => pricing.applyDiscount(100, Number.NaN), RangeError);
});

test('taxFor keeps the rates and rounding', () => {
  assert.equal(pricing.taxFor(1000, 'general'), 200);
  assert.equal(pricing.taxFor(1010, 'food'), 51);
  assert.equal(pricing.taxFor(999, 'books'), 0);
  assert.throws(() => pricing.taxFor(100, 'toys' as pricing.Category), RangeError);
});

test('lineTotal keeps its quantity check and discount', () => {
  assert.equal(pricing.lineTotal({ sku: 'pen', unitCents: 150, qty: 3, category: 'general' }), 450);
  assert.equal(pricing.lineTotal({ sku: 'pen', unitCents: 150, qty: 3, category: 'general' }, 10), 405);
  assert.throws(() => pricing.lineTotal({ sku: 'pen', unitCents: 150, qty: 0, category: 'general' }), /bad quantity for pen/);
  assert.throws(() => pricing.lineTotal({ sku: 'pen', unitCents: 150, qty: 1.5, category: 'general' }), RangeError);
});

test('receipt output is unchanged', () => {
  const r = app.receipt(
    [
      { sku: 'tea', unitCents: 450, qty: 2, category: 'food' },
      { sku: 'novel', unitCents: 1299, qty: 1, category: 'books' },
      { sku: 'lamp', unitCents: 2599, qty: 1, category: 'general' },
    ],
    15,
  );
  assert.deepEqual(r, {
    lines: ['2 x tea  7.65', '1 x novel  11.04', '1 x lamp  22.09'],
    subtotal: 4078,
    tax: 480,
    total: 4558,
  });
  assert.equal(app.formatCents(-5), '-0.05');
  assert.equal(app.formatCents(123456), '1234.56');
});
