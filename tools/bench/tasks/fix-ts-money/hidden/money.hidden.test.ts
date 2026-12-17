// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCents, parseDollars, splitEvenly } from '../src/money.ts';

test('negative amounts put the sign before the symbol', () => {
  assert.equal(formatCents(-5), '-$0.05');
  assert.equal(formatCents(-123456), '-$1,234.56');
  assert.equal(formatCents(-100, '€'), '-€1.00');
  assert.equal(formatCents(-100000000), '-$1,000,000.00');
});

test('zero and positive amounts are unchanged', () => {
  assert.equal(formatCents(0), '$0.00');
  assert.equal(formatCents(-0), '$0.00');
  assert.equal(formatCents(123456), '$1,234.56');
  assert.equal(formatCents(7, '£'), '£0.07');
});

test('formatted negative amounts parse back', () => {
  for (const cents of [-5, -99, -100, -123456]) assert.equal(parseDollars(formatCents(cents)), cents);
});

test('the remainder goes to the first parts', () => {
  assert.deepEqual(splitEvenly(1000, 3), [334, 333, 333]);
  assert.deepEqual(splitEvenly(10, 4), [3, 3, 2, 2]);
  assert.deepEqual(splitEvenly(2, 5), [1, 1, 0, 0, 0]);
  assert.deepEqual(splitEvenly(0, 3), [0, 0, 0]);
});

test('a negative total is split as a mirror image', () => {
  assert.deepEqual(splitEvenly(-1000, 3), [-334, -333, -333]);
  assert.deepEqual(splitEvenly(-10, 4), [-3, -3, -2, -2]);
});

test('every split adds up and is fair', () => {
  for (let total = -60; total <= 60; total++) {
    for (let parts = 1; parts <= 7; parts++) {
      const shares = splitEvenly(total, parts);
      assert.equal(shares.length, parts);
      assert.equal(shares.reduce((a, b) => a + b, 0), total, `${total} / ${parts}`);
      const sizes = shares.map(Math.abs);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${total} / ${parts}: ${shares}`);
      for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i - 1] >= sizes[i], `${total} / ${parts}: ${shares}`);
      assert.ok(shares.every((s) => Number.isInteger(s) && (total >= 0 ? s >= 0 : s <= 0)));
    }
  }
});
