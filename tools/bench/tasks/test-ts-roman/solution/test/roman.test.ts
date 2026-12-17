// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromRoman, toRoman } from '../src/roman.ts';

const KNOWN: Array<[number, string]> = [
  [1, 'I'],
  [3, 'III'],
  [4, 'IV'],
  [9, 'IX'],
  [14, 'XIV'],
  [40, 'XL'],
  [49, 'XLIX'],
  [90, 'XC'],
  [400, 'CD'],
  [900, 'CM'],
  [1994, 'MCMXCIV'],
  [2024, 'MMXXIV'],
  [3888, 'MMMDCCCLXXXVIII'],
  [3999, 'MMMCMXCIX'],
];

test('toRoman writes numerals from the largest value down', () => {
  for (const [n, numeral] of KNOWN) assert.equal(toRoman(n), numeral, `toRoman(${n})`);
});

test('toRoman always uses the six subtractive forms', () => {
  assert.deepEqual([4, 9, 40, 90, 400, 900].map(toRoman), ['IV', 'IX', 'XL', 'XC', 'CD', 'CM']);
  assert.equal(toRoman(44), 'XLIV');
  assert.equal(toRoman(444), 'CDXLIV');
  assert.equal(toRoman(999), 'CMXCIX');
});

test('toRoman rejects numbers outside 1 to 3999', () => {
  for (const n of [0, -1, -3999, 4000, 5000, 2.5, 1.5, Number.NaN, Infinity, -Infinity]) {
    assert.throws(() => toRoman(n), RangeError, `toRoman(${n})`);
  }
});

test('fromRoman reads the numerals toRoman writes', () => {
  for (const [n, numeral] of KNOWN) assert.equal(fromRoman(numeral), n, `fromRoman(${numeral})`);
});

test('fromRoman rejects numerals that are not in standard form', () => {
  const invalid = ['', 'IIII', 'VV', 'IC', 'IL', 'XM', 'MMMM', 'VX', 'XXXX', 'DD', 'IIV', 'xiv', 'Xiv', ' XIV', 'XIV ', 'X IV', 'ABC', '12'];
  for (const s of invalid) assert.throws(() => fromRoman(s), SyntaxError, JSON.stringify(s));
});

test('fromRoman rejects values that are not strings', () => {
  for (const value of [14, null, undefined, ['X']]) {
    assert.throws(() => fromRoman(value as unknown as string), TypeError);
  }
});

test('every number from 1 to 3999 round-trips', () => {
  for (let n = 1; n <= 3999; n++) {
    const numeral = toRoman(n);
    assert.match(numeral, /^[IVXLCDM]+$/);
    assert.equal(fromRoman(numeral), n);
  }
});
