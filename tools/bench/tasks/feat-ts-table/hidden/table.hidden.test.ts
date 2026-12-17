// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTable } from '../src/table.ts';

const lines = (...rows: string[]) => rows.join('\n');

test('right alignment pads on the left, titles included', () => {
  const out = renderTable(
    [
      { title: 'item', key: 'item' },
      { title: 'qty', key: 'qty', align: 'right' },
      { title: 'price', key: 'price', align: 'right' },
    ],
    [{ item: 'apple', qty: 3, price: '1.25' }, { item: 'kiwi', qty: 12, price: '0.5' }],
  );
  assert.equal(out, lines('item  | qty | price', '------+-----+------', 'apple |   3 |  1.25', 'kiwi  |  12 |   0.5'));
});

test('center alignment puts an odd leftover space on the right', () => {
  const out = renderTable(
    [{ title: 'id', key: 'id' }, { title: 'status', key: 'status', align: 'center' }],
    [{ id: 1, status: 'ok' }, { id: 2, status: 'failed' }, { id: 3, status: 'run' }],
  );
  assert.equal(out, lines('id | status', '---+-------', '1  |   ok', '2  | failed', '3  |  run'));
});

test('a centered column in the middle keeps both pads', () => {
  const out = renderTable(
    [{ title: 'k', key: 'k', align: 'center' }, { title: 'v', key: 'v' }],
    [{ k: 'abcd', v: 'x' }, { k: 'a', v: 'y' }],
  );
  assert.equal(out, lines(' k   | v', '-----+--', 'abcd | x', ' a   | y'));
});

test('left alignment stays the default', () => {
  const out = renderTable([{ title: 'name', key: 'name', align: 'left' }, { title: 'n', key: 'n' }], [{ name: 'ab', n: 1 }]);
  assert.equal(out, lines('name | n', '-----+--', 'ab   | 1'));
});

test('maxWidth cuts long cells with an ellipsis', () => {
  const out = renderTable(
    [{ title: 'name', key: 'name', maxWidth: 6 }, { title: 'note', key: 'note' }],
    [{ name: 'Alexandria', note: 'city' }, { name: 'Rome', note: 'capital' }],
  );
  assert.equal(out, lines('name   | note', '-------+--------', 'Alexa… | city', 'Rome   | capital'));
});

test('maxWidth applies to titles and to aligned cells', () => {
  const out = renderTable(
    [{ title: 'description', key: 'd', maxWidth: 5 }, { title: 'total', key: 't', align: 'right', maxWidth: 4 }],
    [{ d: 'ok', t: '12345' }, { d: 'longer text', t: '7' }],
  );
  assert.equal(out, lines('desc… | tot…', '------+-----', 'ok    | 123…', 'long… |    7'));
});

test('a cell exactly maxWidth long is kept whole', () => {
  const out = renderTable([{ title: 'code', key: 'c', maxWidth: 4 }], [{ c: 'ABCD' }, { c: 'ABCDE' }]);
  assert.equal(out, lines('code', '----', 'ABCD', 'ABC…'));
});

test('invalid options are rejected', () => {
  assert.throws(() => renderTable([{ title: 'a', key: 'a', align: 'middle' as never }], []), RangeError);
  assert.throws(() => renderTable([{ title: 'a', key: 'a', maxWidth: 0 }], []), RangeError);
  assert.throws(() => renderTable([{ title: 'a', key: 'a', maxWidth: 2.5 }], []), RangeError);
});
