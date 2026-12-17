// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCents, parseDollars, splitEvenly } from '../src/money.ts';

test('formats positive amounts', () => {
  assert.equal(formatCents(123456), '$1,234.56');
  assert.equal(formatCents(5), '$0.05');
  assert.equal(formatCents(0), '$0.00');
  assert.equal(formatCents(100000000), '$1,000,000.00');
  assert.equal(formatCents(250, '€'), '€2.50');
});

test('rejects amounts that are not whole cents', () => {
  assert.throws(() => formatCents(1.5), RangeError);
  assert.throws(() => splitEvenly(10.5, 2), RangeError);
});

test('parses dollar amounts', () => {
  assert.equal(parseDollars('12.34'), 1234);
  assert.equal(parseDollars('$1,234.50'), 123450);
  assert.equal(parseDollars('7'), 700);
  assert.equal(parseDollars('-0.05'), -5);
  assert.throws(() => parseDollars('12.345'), SyntaxError);
});

test('splits an amount that divides evenly', () => {
  assert.deepEqual(splitEvenly(900, 3), [300, 300, 300]);
  assert.deepEqual(splitEvenly(42, 1), [42]);
  assert.throws(() => splitEvenly(10, 0), RangeError);
});
