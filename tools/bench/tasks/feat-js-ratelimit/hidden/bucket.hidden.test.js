// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBucket } from '../src/bucket.js';

function setup({ capacity = 5, refillPerSecond = 2, start = 0 } = {}) {
  const c = { t: start };
  const bucket = createBucket({ capacity, refillPerSecond, now: () => c.t });
  return { c, bucket };
}

test('nothing to wait for while tokens are there', () => {
  const { bucket } = setup();
  assert.equal(bucket.timeUntilAvailable(), 0);
  assert.equal(bucket.timeUntilAvailable(1), 0);
  assert.equal(bucket.timeUntilAvailable(5), 0);
});

test('waiting time for an empty bucket', () => {
  const { bucket } = setup();
  assert.equal(bucket.tryRemove(5), true);
  assert.equal(bucket.timeUntilAvailable(1), 500);
  assert.equal(bucket.timeUntilAvailable(3), 1500);
  assert.equal(bucket.timeUntilAvailable(5), 2500);
});

test('partial refills shorten the wait', () => {
  const { c, bucket } = setup();
  bucket.tryRemove(5);
  c.t = 250;
  assert.equal(bucket.timeUntilAvailable(1), 250);
  c.t = 375;
  assert.equal(bucket.timeUntilAvailable(2), 625);
});

test('asking does not take tokens', () => {
  const { bucket } = setup({ capacity: 4, refillPerSecond: 4 });
  bucket.tryRemove(3);
  bucket.timeUntilAvailable(1);
  bucket.timeUntilAvailable(4);
  assert.equal(bucket.available(), 1);
  assert.equal(bucket.tryRemove(1), true);
});

test('more than the capacity is never available', () => {
  const { bucket } = setup({ capacity: 5 });
  assert.equal(bucket.timeUntilAvailable(6), Infinity);
});

test('waiting the reported time is enough, and a millisecond less is not', () => {
  const early = setup({ capacity: 10, refillPerSecond: 0.5, start: 1000 });
  early.bucket.tryRemove(10);
  const wait = early.bucket.timeUntilAvailable(3);
  assert.equal(wait, 6000);
  early.c.t += wait - 1;
  assert.equal(early.bucket.tryRemove(3), false);

  const onTime = setup({ capacity: 10, refillPerSecond: 0.5, start: 1000 });
  onTime.bucket.tryRemove(10);
  onTime.c.t += onTime.bucket.timeUntilAvailable(3);
  assert.equal(onTime.bucket.tryRemove(3), true);
});

test('reset fills the bucket and restarts the refill clock', () => {
  const { c, bucket } = setup();
  bucket.tryRemove(5);
  c.t = 100;
  bucket.reset();
  assert.equal(bucket.available(), 5);
  assert.equal(bucket.tryRemove(5), true);
  c.t = 350;
  assert.equal(bucket.available(), 0);
  assert.equal(bucket.timeUntilAvailable(1), 250);
});

test('the count must be a positive integer', () => {
  const { bucket } = setup();
  assert.throws(() => bucket.timeUntilAvailable(0), RangeError);
  assert.throws(() => bucket.timeUntilAvailable(1.5), RangeError);
  assert.throws(() => bucket.timeUntilAvailable(-2), RangeError);
});
