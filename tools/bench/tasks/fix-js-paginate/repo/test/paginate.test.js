// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageWindow, paginate } from '../src/paginate.js';

test('pageWindow keeps the current page in view', () => {
  assert.deepEqual(pageWindow(1, 10), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageWindow(5, 10), [3, 4, 5, 6, 7]);
  assert.deepEqual(pageWindow(10, 10), [6, 7, 8, 9, 10]);
  assert.deepEqual(pageWindow(2, 3), [1, 2, 3]);
  assert.deepEqual(pageWindow(1, 0), []);
});

test('paginate rejects bad sizes and pages', () => {
  assert.throws(() => paginate([1, 2], 1, 0), RangeError);
  assert.throws(() => paginate([1, 2], 1.5, 10), RangeError);
  assert.throws(() => paginate('abc', 1, 10), TypeError);
});

test('paginate reports the size and total item count', () => {
  const page = paginate(['a', 'b', 'c'], 1, 2);
  assert.equal(page.size, 2);
  assert.equal(page.totalItems, 3);
});
