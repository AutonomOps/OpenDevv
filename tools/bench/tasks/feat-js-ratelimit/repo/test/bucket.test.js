// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBucket } from '../src/bucket.js';

function clock(start = 0) {
  const c = { t: start, now: () => c.t };
  return c;
}

test('starts full and empties', () => {
  const c = clock();
  const bucket = createBucket({ capacity: 3, refillPerSecond: 1, now: c.now });
  assert.equal(bucket.available(), 3);
  assert.equal(bucket.tryRemove(2), true);
  assert.equal(bucket.tryRemove(2), false);
  assert.equal(bucket.available(), 1);
});

test('refills over time up to the capacity', () => {
  const c = clock(1000);
  const bucket = createBucket({ capacity: 4, refillPerSecond: 2, now: c.now });
  assert.equal(bucket.tryRemove(4), true);
  c.t += 500;
  assert.equal(bucket.available(), 1);
  c.t += 60_000;
  assert.equal(bucket.available(), 4);
});

test('rejects bad settings and counts', () => {
  assert.throws(() => createBucket({ capacity: 0, refillPerSecond: 1 }), RangeError);
  assert.throws(() => createBucket({ capacity: 2, refillPerSecond: 0 }), RangeError);
  const bucket = createBucket({ capacity: 2, refillPerSecond: 1 });
  assert.throws(() => bucket.tryRemove(0), RangeError);
  assert.throws(() => bucket.tryRemove(1.5), RangeError);
});
