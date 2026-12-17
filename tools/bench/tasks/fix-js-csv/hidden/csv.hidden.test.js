// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseLine, toObjects } from '../src/csv.js';

test('a quoted field may contain the delimiter', () => {
  assert.deepEqual(parseLine('Ada,"London, UK",42'), ['Ada', 'London, UK', '42']);
  assert.deepEqual(parseLine('"a,b,c"'), ['a,b,c']);
});

test('two double quotes inside a quoted field stand for one', () => {
  assert.deepEqual(parseLine('"say ""hi""",x'), ['say "hi"', 'x']);
  assert.deepEqual(parseLine('""""'), ['"']);
  assert.deepEqual(parseLine('"a ""b"", c",d'), ['a "b", c', 'd']);
});

test('empty fields are kept', () => {
  assert.deepEqual(parseLine('a,,c'), ['a', '', 'c']);
  assert.deepEqual(parseLine('a,b,'), ['a', 'b', '']);
  assert.deepEqual(parseLine(',a'), ['', 'a']);
  assert.deepEqual(parseLine(','), ['', '']);
  assert.deepEqual(parseLine(''), ['']);
  assert.deepEqual(parseLine('"",x'), ['', 'x']);
});

test('whitespace is kept', () => {
  assert.deepEqual(parseLine(' a , b '), [' a ', ' b ']);
  assert.deepEqual(parseLine('" a ",b'), [' a ', 'b']);
});

test('other one-character delimiters', () => {
  assert.deepEqual(parseLine('a;"b;c";d', ';'), ['a', 'b;c', 'd']);
  assert.deepEqual(parseLine('x\t"y\tz"\t', '\t'), ['x', 'y\tz', '']);
  assert.deepEqual(parseLine('a,"b,c"', ';'), ['a,"b,c"']);
});

test('parseCsv applies the same rules to every line', () => {
  const text = 'name,city,note\r\nAda,"London, UK",\n\n"Lin ""LJ"" Wu",,"x,y"\n';
  assert.deepEqual(parseCsv(text), [
    ['name', 'city', 'note'],
    ['Ada', 'London, UK', ''],
    ['Lin "LJ" Wu', '', 'x,y'],
  ]);
});

test('toObjects keeps columns aligned', () => {
  assert.deepEqual(toObjects('name,city,age\nAda,"London, UK",36\nLin,,29'), [
    { name: 'Ada', city: 'London, UK', age: '36' },
    { name: 'Lin', city: '', age: '29' },
  ]);
});
