// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/rpn.js';

test('a single number evaluates to itself', () => {
  assert.equal(evaluate('42'), 42);
  assert.equal(evaluate('-2.5'), -2.5);
});

test('operators combine the two values on top of the stack', () => {
  assert.equal(evaluate('3 4 +'), 7);
  assert.equal(evaluate('6 7 *'), 42);
  assert.equal(evaluate('3 4 + 2 *'), 14);
  assert.equal(evaluate('1 2 3 * +'), 7);
});

test('- and / use the lower value as the left operand', () => {
  assert.equal(evaluate('5 2 -'), 3);
  assert.equal(evaluate('8 2 /'), 4);
  assert.equal(evaluate('2 8 /'), 0.25);
  assert.equal(evaluate('10 4 - 3 -'), 3);
});

test('negative and decimal numbers are operands and a lone minus is an operator', () => {
  assert.equal(evaluate('-3 4 +'), 1);
  assert.equal(evaluate('1.5 -0.5 -'), 2);
  assert.equal(evaluate('2 -3 *'), -6);
});

test('tokens are separated by any run of whitespace', () => {
  assert.equal(evaluate('  3   4\t+\n'), 7);
  assert.equal(evaluate('3\n4\n-'), -1);
});

test('dividing by zero throws a RangeError', () => {
  assert.throws(() => evaluate('1 0 /'), { name: 'RangeError', message: 'division by zero' });
  assert.throws(() => evaluate('0 0 /'), RangeError);
  assert.equal(evaluate('0 5 /'), 0);
});

test('an unknown token throws a SyntaxError naming it', () => {
  assert.throws(() => evaluate('2 3 x +'), { name: 'SyntaxError', message: 'unknown token "x"' });
  assert.throws(() => evaluate('2 3 ^'), { name: 'SyntaxError', message: 'unknown token "^"' });
  assert.throws(() => evaluate('1e3'), { name: 'SyntaxError', message: 'unknown token "1e3"' });
});

test('an operator without two values throws', () => {
  assert.throws(() => evaluate('+'), { name: 'SyntaxError', message: 'not enough operands' });
  assert.throws(() => evaluate('1 -'), { name: 'SyntaxError', message: 'not enough operands' });
  assert.throws(() => evaluate('1 2 + *'), { name: 'SyntaxError', message: 'not enough operands' });
});

test('empty or blank input throws', () => {
  assert.throws(() => evaluate(''), { name: 'SyntaxError', message: 'empty expression' });
  assert.throws(() => evaluate(' \t\n'), { name: 'SyntaxError', message: 'empty expression' });
});

test('values left over at the end throw', () => {
  assert.throws(() => evaluate('1 2'), { name: 'SyntaxError', message: 'too many operands' });
  assert.throws(() => evaluate('1 2 3 +'), { name: 'SyntaxError', message: 'too many operands' });
});

test('input that is not a string throws a TypeError', () => {
  assert.throws(() => evaluate(5), TypeError);
  assert.throws(() => evaluate(null), TypeError);
  assert.throws(() => evaluate(['1', '2', '+']), TypeError);
});
