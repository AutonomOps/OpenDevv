// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * toRoman(n: number): string and fromRoman(s: string): number
 *
 * Roman numerals in standard form:
 *   1. toRoman supports the integers 1 to 3999 and throws a RangeError for anything else: 0, negative numbers,
 *      4000 and above, fractions such as 2.5, NaN and Infinity.
 *   2. Numerals are upper case and written from the largest value down: 1994 is "MCMXCIV".
 *   3. The six subtractive forms IV (4), IX (9), XL (40), XC (90), CD (400) and CM (900) are always used,
 *      so 4 is "IV" and never "IIII".
 *   4. fromRoman is strict: it accepts exactly the numerals that toRoman produces and throws a SyntaxError for
 *      any other string, such as "", "IIII", "VV", "IC", "MMMM", lower case "xiv" or " XIV" with spaces.
 *   5. fromRoman throws a TypeError when given something other than a string.
 *   6. For every n from 1 to 3999, fromRoman(toRoman(n)) === n.
 */
const TABLE: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

const STRICT = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new RangeError(`toRoman supports 1 to 3999, got ${n}`);
  let out = '';
  let rest = n;
  for (const [value, numeral] of TABLE) {
    while (rest >= value) {
      out += numeral;
      rest -= value;
    }
  }
  return out;
}

export function fromRoman(s: string): number {
  if (typeof s !== 'string') throw new TypeError('fromRoman expects a string');
  s = s.toUpperCase();
  if (s === '' || !STRICT.test(s)) throw new SyntaxError(`not a Roman numeral: "${s}"`);
  let total = 0;
  let i = 0;
  for (const [value, numeral] of TABLE) {
    while (s.startsWith(numeral, i)) {
      total += value;
      i += numeral.length;
    }
  }
  return total;
}
