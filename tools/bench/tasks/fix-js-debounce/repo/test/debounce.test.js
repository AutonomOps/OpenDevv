// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from '../src/debounce.js';

test('runs once after a burst of calls', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const search = debounce(() => calls++, 100);
  search();
  search();
  search();
  t.mock.timers.tick(99);
  assert.equal(calls, 0);
  t.mock.timers.tick(1);
  assert.equal(calls, 1);
});

test('flush runs the pending call at once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const search = debounce(() => ++calls, 100);
  search();
  assert.equal(search.pending(), true);
  assert.equal(search.flush(), 1);
  assert.equal(search.pending(), false);
  t.mock.timers.tick(500);
  assert.equal(calls, 1);
  assert.equal(search.flush(), undefined);
});

test('rejects a non-function', () => {
  assert.throws(() => debounce(42, 10), TypeError);
});
