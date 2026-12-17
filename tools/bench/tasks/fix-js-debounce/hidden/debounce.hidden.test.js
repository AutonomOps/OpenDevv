// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from '../src/debounce.js';

function recorder() {
  const calls = [];
  function fn(...args) {
    calls.push({ self: this, args });
    return args.join('+');
  }
  return { calls, fn };
}

test('the last call of a burst supplies the arguments', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search('a');
  search('ab');
  search('abc', 3);
  t.mock.timers.tick(100);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['abc', 3]);
});

test('the last call of a burst supplies this', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 50);
  const first = { name: 'first', search };
  const second = { name: 'second', search };
  first.search(1);
  second.search(2);
  t.mock.timers.tick(50);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].self, second);
  assert.deepEqual(calls[0].args, [2]);
});

test('every call restarts the wait', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search(1);
  t.mock.timers.tick(60);
  search(2);
  t.mock.timers.tick(60);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(40);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, [2]);
});

test('separate bursts run separately', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search('x');
  t.mock.timers.tick(100);
  search('y');
  search('z');
  t.mock.timers.tick(100);
  assert.deepEqual(calls.map((c) => c.args), [['x'], ['z']]);
});

test('cancel drops the pending call', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search('a');
  assert.equal(search.pending(), true);
  search.cancel();
  assert.equal(search.pending(), false);
  t.mock.timers.tick(500);
  assert.equal(calls.length, 0);
  assert.equal(search.flush(), undefined);
});

test('a call after cancel starts a fresh wait with its own arguments', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search('old');
  t.mock.timers.tick(50);
  search.cancel();
  search('new');
  t.mock.timers.tick(99);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(1);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['new']);
});

test('flush uses the latest arguments and returns the result', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 100);
  search('a', 'b');
  search('c', 'd');
  assert.equal(search.flush(), 'c+d');
  t.mock.timers.tick(200);
  assert.equal(calls.length, 1);
});

test('cancel with nothing pending is harmless', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fn } = recorder();
  const search = debounce(fn, 10);
  search.cancel();
  search('only');
  t.mock.timers.tick(10);
  assert.deepEqual(calls.map((c) => c.args), [['only']]);
});
