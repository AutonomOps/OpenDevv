// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTable } from '../src/table.ts';

test('pads columns to the widest cell', () => {
  const out = renderTable(
    [{ title: 'name', key: 'name' }, { title: 'qty', key: 'qty' }, { title: 'price', key: 'price' }],
    [{ name: 'apple', qty: 3, price: '1.25' }, { name: 'banana', qty: 12, price: '0.5' }],
  );
  assert.equal(out, ['name   | qty | price', '-------+-----+------', 'apple  | 3   | 1.25', 'banana | 12  | 0.5'].join('\n'));
});

test('missing values are empty cells', () => {
  const out = renderTable([{ title: 'a', key: 'a' }, { title: 'b', key: 'b' }], [{ a: null, b: 'x' }, { a: 'y' }]);
  assert.equal(out, ['a | b', '--+--', '  | x', 'y |'].join('\n'));
});

test('a table without columns is an error', () => {
  assert.throws(() => renderTable([], []), RangeError);
});
