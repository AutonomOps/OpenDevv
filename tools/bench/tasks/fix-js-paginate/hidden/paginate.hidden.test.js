// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate } from '../src/paginate.js';

const items = Array.from({ length: 25 }, (_, i) => i + 1);

test('page 1 starts with the first item', () => {
  const page = paginate(items, 1, 10);
  assert.deepEqual(page.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(page.hasPrev, false);
  assert.equal(page.hasNext, true);
});

test('a middle page and the last partial page', () => {
  assert.deepEqual(paginate(items, 2, 10).items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  const last = paginate(items, 3, 10);
  assert.deepEqual(last.items, [21, 22, 23, 24, 25]);
  assert.equal(last.totalPages, 3);
  assert.equal(last.hasPrev, true);
  assert.equal(last.hasNext, false);
});

test('an exact multiple has no extra page', () => {
  const twenty = items.slice(0, 20);
  assert.equal(paginate(twenty, 1, 10).totalPages, 2);
  const second = paginate(twenty, 2, 10);
  assert.deepEqual(second.items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  assert.equal(second.hasNext, false);
  assert.deepEqual(paginate(twenty, 3, 10).items, []);
});

test('an empty list has no pages', () => {
  const page = paginate([], 1, 10);
  assert.equal(page.totalPages, 0);
  assert.equal(page.totalItems, 0);
  assert.deepEqual(page.items, []);
  assert.equal(page.hasPrev, false);
  assert.equal(page.hasNext, false);
});

test('pages outside the range are empty', () => {
  assert.deepEqual(paginate(items, 0, 10).items, []);
  assert.deepEqual(paginate(items, 4, 10).items, []);
  assert.equal(paginate(items, 4, 10).hasNext, false);
});

test('a page size of one', () => {
  const page = paginate(['a', 'b', 'c'], 2, 1);
  assert.deepEqual(page.items, ['b']);
  assert.equal(page.totalPages, 3);
  assert.equal(page.hasPrev, true);
  assert.equal(page.hasNext, true);
});
