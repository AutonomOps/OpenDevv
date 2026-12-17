// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, parseDuration } from '../src/duration.ts';

test('parses a duration with one unit', () => {
  assert.equal(parseDuration('90s'), 90_000);
  assert.equal(parseDuration('250ms'), 250);
  assert.equal(parseDuration('2h'), 7_200_000);
  assert.equal(parseDuration('5m'), 300_000);
});

test('rejects text that is not a duration', () => {
  assert.throws(() => parseDuration('soon'), SyntaxError);
  assert.throws(() => parseDuration('ms'), SyntaxError);
});

test('formats milliseconds in the shortest form', () => {
  assert.equal(formatDuration(5_400_000), '1h30m');
  assert.equal(formatDuration(1_500), '1s500ms');
  assert.equal(formatDuration(0), '0s');
  assert.throws(() => formatDuration(-1), RangeError);
});
