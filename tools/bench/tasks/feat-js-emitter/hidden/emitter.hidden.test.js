// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Emitter } from '../src/emitter.js';

test('once runs a single time with the arguments', () => {
  const calls = [];
  const events = new Emitter();
  assert.equal(events.once('ready', (...args) => calls.push(args)), events);
  assert.equal(events.listenerCount('ready'), 1);
  assert.equal(events.emit('ready', 'a', 1), true);
  assert.equal(events.emit('ready', 'b', 2), false);
  assert.deepEqual(calls, [['a', 1]]);
  assert.equal(events.listenerCount('ready'), 0);
});

test('emit reports whether any listener ran', () => {
  const events = new Emitter();
  assert.equal(events.emit('nothing'), false);
  events.on('tick', () => {});
  assert.equal(events.emit('tick'), true);
  assert.equal(events.emit('other'), false);
});

test('off removes a listener and is chainable', () => {
  const calls = [];
  const fn = () => calls.push('fn');
  const events = new Emitter();
  events.on('x', fn).on('x', () => calls.push('other'));
  assert.equal(events.off('x', fn), events);
  events.emit('x');
  assert.deepEqual(calls, ['other']);
  assert.equal(events.listenerCount('x'), 1);
});

test('off removes a once listener by its original function', () => {
  let called = 0;
  const fn = () => called++;
  const events = new Emitter();
  events.once('x', fn);
  events.off('x', fn);
  assert.equal(events.listenerCount('x'), 0);
  assert.equal(events.emit('x'), false);
  assert.equal(called, 0);
});

test('off removes only the earliest of duplicate registrations', () => {
  let called = 0;
  const fn = () => called++;
  const events = new Emitter();
  events.on('x', fn).on('x', fn);
  events.off('x', fn);
  events.emit('x');
  assert.equal(called, 1);
});

test('off with an unknown listener or event does nothing', () => {
  const events = new Emitter();
  events.on('x', () => {});
  events.off('x', () => {});
  events.off('missing', () => {});
  assert.equal(events.listenerCount('x'), 1);
});

test('off without a function removes every listener of the event', () => {
  const events = new Emitter();
  events.on('x', () => {}).once('x', () => {}).on('y', () => {});
  events.off('x');
  assert.equal(events.listenerCount('x'), 0);
  assert.equal(events.listenerCount('y'), 1);
  assert.equal(events.emit('x'), false);
});

test('a once listener that re-emits its event is not called again', () => {
  let calls = 0;
  const events = new Emitter();
  events.once('loop', () => {
    calls++;
    events.emit('loop');
  });
  events.emit('loop');
  assert.equal(calls, 1);
});

test('on and once listeners keep their order', () => {
  const calls = [];
  const events = new Emitter();
  events.on('e', () => calls.push('a')).once('e', () => calls.push('b')).on('e', () => calls.push('c'));
  events.emit('e');
  events.emit('e');
  assert.deepEqual(calls, ['a', 'b', 'c', 'a', 'c']);
});

test('once rejects listeners that are not functions', () => {
  assert.throws(() => new Emitter().once('a', 42), TypeError);
});
