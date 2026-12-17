// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordinal } from '../src/ordinal.ts';

test('ordinal picks the suffix from the last digit', () => {
  assert.deepEqual([1, 2, 3, 4, 21, 22, 23, 100].map(ordinal), ['1st', '2nd', '3rd', '4th', '21st', '22nd', '23rd', '100th']);
});

test('ordinal uses th for 11 to 13', () => {
  assert.deepEqual([11, 12, 13, 111, 112].map(ordinal), ['11th', '12th', '13th', '111th', '112th']);
});

test('ordinal rejects fractions and negatives', () => {
  assert.throws(() => ordinal(1.5), RangeError);
  assert.throws(() => ordinal(-1), RangeError);
});
