// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/slugify.js';

test('lower-cases and joins words with dashes', () => {
  assert.equal(slugify('Hello World'), 'hello-world');
  assert.equal(slugify('Node 22 Release Notes'), 'node-22-release-notes');
});

test('removes accents', () => {
  assert.equal(slugify('Crème brûlée'), 'creme-brulee');
  assert.equal(slugify('Ångström Über'), 'angstrom-uber');
});

test('collapses runs of other characters into one separator', () => {
  assert.equal(slugify('a  --  b!!!c'), 'a-b-c');
  assert.equal(slugify('C++ & Rust: a comparison'), 'c-rust-a-comparison');
});

test('trims separators at both ends', () => {
  assert.equal(slugify('  ...Hello!  '), 'hello');
  assert.equal(slugify('!!!'), '');
});

test('cuts to maxLength without a trailing separator', () => {
  assert.equal(slugify('hello world', { maxLength: 6 }), 'hello');
  assert.equal(slugify('hello world', { maxLength: 7 }), 'hello-w');
  assert.equal(slugify('abcdef', { maxLength: 3 }), 'abc');
  assert.equal(slugify('x'.repeat(80)).length, 60);
});

test('uses a custom separator', () => {
  assert.equal(slugify('Hello World Again', { separator: '_' }), 'hello_world_again');
  assert.equal(slugify('  Hello  ', { separator: '_' }), 'hello');
  assert.equal(slugify('hello world', { separator: '_', maxLength: 6 }), 'hello');
});

test('rejects input that is not a string', () => {
  assert.throws(() => slugify(42), TypeError);
  assert.throws(() => slugify(null), TypeError);
  assert.throws(() => slugify(undefined), TypeError);
});
