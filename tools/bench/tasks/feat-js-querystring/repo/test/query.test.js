// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/query.js';

test('parse reads keys and values', () => {
  assert.deepEqual(parse('?q=shoes&page=2'), { q: 'shoes', page: '2' });
  assert.deepEqual(parse('a=1&&b=2'), { a: '1', b: '2' });
  assert.deepEqual(parse(''), {});
});

test('parse decodes values and plus signs', () => {
  assert.deepEqual(parse('q=hello+world&city=S%C3%A3o%20Paulo'), { q: 'hello world', city: 'São Paulo' });
});

test('parse collects repeated keys and empty values', () => {
  assert.deepEqual(parse('tag=a&tag=b&tag=c&flag'), { tag: ['a', 'b', 'c'], flag: '' });
});
