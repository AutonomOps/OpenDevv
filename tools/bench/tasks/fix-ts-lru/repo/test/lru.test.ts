// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LruCache } from '../src/lru.ts';

test('stores and returns values', () => {
  const cache = new LruCache<string, number>(3);
  cache.set('a', 1).set('b', 2);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('missing'), undefined);
  assert.equal(cache.size, 2);
  assert.equal(cache.has('b'), true);
});

test('evicts the oldest entry when a new key arrives in a full cache', () => {
  const cache = new LruCache<string, number>(2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  assert.equal(cache.has('a'), false);
  assert.deepEqual(cache.keys(), ['b', 'c']);
});

test('delete and clear remove entries', () => {
  const cache = new LruCache<string, number>(2);
  cache.set('a', 1).set('b', 2);
  assert.equal(cache.delete('a'), true);
  assert.equal(cache.delete('a'), false);
  assert.deepEqual(cache.keys(), ['b']);
  cache.clear();
  assert.equal(cache.size, 0);
});

test('rejects a capacity that is not a positive integer', () => {
  assert.throws(() => new LruCache(0), RangeError);
  assert.throws(() => new LruCache(2.5), RangeError);
});
