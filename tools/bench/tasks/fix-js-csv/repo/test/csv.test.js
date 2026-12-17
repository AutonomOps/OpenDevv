// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseLine, toObjects } from '../src/csv.js';

test('splits a simple record', () => {
  assert.deepEqual(parseLine('a,b,c'), ['a', 'b', 'c']);
});

test('removes the quotes around a quoted field', () => {
  assert.deepEqual(parseLine('"Ada",Lovelace'), ['Ada', 'Lovelace']);
});

test('supports another delimiter', () => {
  assert.deepEqual(parseLine('a;b;c', ';'), ['a', 'b', 'c']);
});

test('parseCsv reads LF and CRLF lines and skips blank ones', () => {
  assert.deepEqual(parseCsv('a,b\r\nc,d\n\ne,f\n'), [['a', 'b'], ['c', 'd'], ['e', 'f']]);
});

test('toObjects keys records by the header row', () => {
  assert.deepEqual(toObjects('name,age\nAda,36\nLin,29'), [
    { name: 'Ada', age: '36' },
    { name: 'Lin', age: '29' },
  ]);
});
