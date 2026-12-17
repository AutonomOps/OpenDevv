// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, parseDuration } from '../src/duration.ts';

test('parts are added up', () => {
  assert.equal(parseDuration('1h30m'), 5_400_000);
  assert.equal(parseDuration('1m30s'), 90_000);
  assert.equal(parseDuration('1s500ms'), 1_500);
  assert.equal(parseDuration('1h0m1ms'), 3_600_001);
  assert.equal(parseDuration('2m5m'), 420_000);
});

test('parts may be separated by spaces', () => {
  assert.equal(parseDuration('2h 15m 10s'), 8_110_000);
  assert.equal(parseDuration('1h  30m'), 5_400_000);
  assert.equal(parseDuration('  45m  '), 2_700_000);
});

test('single parts still work', () => {
  assert.equal(parseDuration('90s'), 90_000);
  assert.equal(parseDuration('250ms'), 250);
  assert.equal(parseDuration('0s'), 0);
  assert.equal(parseDuration('15m'), 900_000);
});

test('anything else throws a SyntaxError', () => {
  for (const bad of ['', '   ', '90', '10x', '-5s', '1.5h', '1h30', 'h', '1h-30m', '5s and more', '1h,30m', '3d']) {
    assert.throws(() => parseDuration(bad), SyntaxError, JSON.stringify(bad));
  }
});

test('formatDuration and parseDuration agree', () => {
  for (const text of ['1h30m', '2h15m10s', '1s500ms', '59m59s999ms', '0s']) {
    assert.equal(formatDuration(parseDuration(text)), text);
  }
});
