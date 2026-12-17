// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Emitter } from '../src/emitter.js';

test('listeners run in order with the emitted arguments', () => {
  const calls = [];
  const events = new Emitter();
  events.on('saved', (a, b) => calls.push(['first', a, b])).on('saved', (a, b) => calls.push(['second', a, b]));
  events.emit('saved', 1, 2);
  assert.deepEqual(calls, [['first', 1, 2], ['second', 1, 2]]);
});

test('events are independent and counted', () => {
  const events = new Emitter();
  events.on('a', () => {});
  events.on('a', () => {});
  events.on('b', () => {});
  assert.equal(events.listenerCount('a'), 2);
  assert.equal(events.listenerCount('b'), 1);
  assert.equal(events.listenerCount('c'), 0);
});

test('on rejects listeners that are not functions', () => {
  assert.throws(() => new Emitter().on('a', 'nope'), TypeError);
});
