// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatResult } from '../src/format.js';

test('formatResult drops trailing zeros', () => {
  assert.equal(formatResult(2.5), '2.5');
  assert.equal(formatResult(100), '100');
  assert.equal(formatResult(10, { decimals: 0 }), '10');
});

test('formatResult rounds to the requested places', () => {
  assert.equal(formatResult(1 / 3), '0.333333');
  assert.equal(formatResult(2 / 3, { decimals: 2 }), '0.67');
});

test('formatResult shows negative zero as 0 and keeps Infinity', () => {
  assert.equal(formatResult(-0.0000001), '0');
  assert.equal(formatResult(Infinity), 'Infinity');
});
