// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { number, string, validate } from '../src/schema.ts';

test('strings', () => {
  assert.deepEqual(validate(string(), 'ok'), []);
  assert.deepEqual(validate(string(), 5), ['value: expected string']);
  assert.deepEqual(validate(string({ min: 3, max: 4 }), 'ab', 'code'), ['code: shorter than 3']);
  assert.deepEqual(validate(string({ max: 4 }), 'abcde', 'code'), ['code: longer than 4']);
});

test('numbers', () => {
  assert.deepEqual(validate(number({ min: 0, max: 10 }), 5), []);
  assert.deepEqual(validate(number(), '5', 'age'), ['age: expected number']);
  assert.deepEqual(validate(number(), Number.NaN, 'age'), ['age: expected number']);
  assert.deepEqual(validate(number({ integer: true, min: 2 }), 1.5, 'n'), ['n: expected integer', 'n: less than 2']);
  assert.deepEqual(validate(number({ max: 10 }), 11, 'n'), ['n: greater than 10']);
});
