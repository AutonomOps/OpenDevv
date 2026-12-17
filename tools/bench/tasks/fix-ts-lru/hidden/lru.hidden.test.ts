// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LruCache } from '../src/lru.ts';

test('a get keeps the entry it read', () => {
  const cache = new LruCache<string, number>(2);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('b'), false);
  assert.deepEqual(cache.keys(), ['a', 'c']);
});

test('updating a key with set refreshes it and keeps the new value', () => {
  const cache = new LruCache<string, number>(2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('a', 10);
  cache.set('c', 3);
  assert.equal(cache.get('a'), 10);
  assert.equal(cache.has('b'), false);
  assert.equal(cache.size, 2);
});

test('keys lists entries from least to most recently used', () => {
  const cache = new LruCache<string, number>(4);
  cache.set('a', 1).set('b', 2).set('c', 3).set('d', 4);
  cache.get('b');
  cache.set('a', 5);
  assert.deepEqual(cache.keys(), ['c', 'd', 'b', 'a']);
});

test('has, delete and a missing get change nothing else', () => {
  const cache = new LruCache<string, number>(3);
  cache.set('a', 1).set('b', 2).set('c', 3);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.get('zzz'), undefined);
  cache.delete('b');
  assert.deepEqual(cache.keys(), ['a', 'c']);
  cache.set('d', 4);
  cache.set('e', 5);
  assert.deepEqual(cache.keys(), ['c', 'd', 'e']);
});

test('a long run of reads protects a hot key', () => {
  const cache = new LruCache<number, string>(3);
  cache.set(0, 'hot');
  for (let i = 1; i <= 20; i++) {
    assert.equal(cache.get(0), 'hot');
    cache.set(i, `cold ${i}`);
  }
  assert.equal(cache.get(0), 'hot');
  assert.deepEqual(cache.keys(), [19, 20, 0]);
});

test('a capacity of one keeps only the latest key', () => {
  const cache = new LruCache<string, number>(1);
  cache.set('a', 1);
  assert.equal(cache.get('a'), 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), undefined);
  assert.deepEqual(cache.keys(), ['b']);
});
