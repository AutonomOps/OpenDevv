// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, stringify } from '../src/query.js';

test('writes keys in order with plus for spaces', () => {
  assert.equal(stringify({ q: 'hello world', page: 2 }), 'q=hello+world&page=2');
  assert.equal(stringify({ q: 'hello world', tag: ['a', 'b'], page: 2 }), 'q=hello+world&tag=a&tag=b&page=2');
});

test('repeats keys for arrays and skips empty arrays', () => {
  assert.equal(stringify({ tag: ['a', 'b'], sort: 'new' }), 'tag=a&tag=b&sort=new');
  assert.equal(stringify({ id: [1, null, 3, undefined] }), 'id=1&id=3');
  assert.equal(stringify({ none: [], a: 'x' }), 'a=x');
});

test('leaves out undefined and null but keeps empty strings', () => {
  assert.equal(stringify({ a: 1, b: undefined, c: null, d: '' }), 'a=1&d=');
});

test('encodes keys and values', () => {
  assert.equal(stringify({ 'a&b': 'x=y', emoji: '✓' }), 'a%26b=x%3Dy&emoji=%E2%9C%93');
  assert.equal(stringify({ op: 'a+b', path: '/x y/' }), 'op=a%2Bb&path=%2Fx+y%2F');
});

test('writes numbers and booleans', () => {
  assert.equal(stringify({ draft: false, pinned: true, n: 0, ratio: 1.5 }), 'draft=false&pinned=true&n=0&ratio=1.5');
});

test('an empty object gives an empty string without a question mark', () => {
  assert.equal(stringify({}), '');
  assert.equal(stringify({ a: undefined }), '');
  assert.ok(!stringify({ a: 1 }).startsWith('?'));
});

test('parse reads stringify back', () => {
  const params = { q: 'café & crème', tag: ['x y', 'z'], empty: '', page: '3' };
  assert.deepEqual(parse(stringify(params)), params);
  assert.equal(stringify(parse('?b=2&a=1&b=3')), 'b=2&b=3&a=1');
});
