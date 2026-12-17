// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, latest, parse, sortVersions } from '../src/semver.ts';

test('parses versions', () => {
  assert.deepEqual(parse('1.4.2'), { major: 1, minor: 4, patch: 2, pre: [] });
  assert.deepEqual(parse('2.0.0-rc.1'), { major: 2, minor: 0, patch: 0, pre: ['rc', '1'] });
  for (const bad of ['1.2', 'v1.2.3', '1.2.3-', '01.2.3', '1.2.3.4']) assert.throws(() => parse(bad), TypeError);
});

test('compares simple versions', () => {
  assert.equal(compare('1.2.3', '1.2.3'), 0);
  assert.equal(compare('1.2.3', '1.2.4'), -1);
  assert.equal(compare('2.0.0', '1.9.9'), 1);
  assert.equal(compare('1.3.0', '1.2.9'), 1);
});

test('sorts and picks the latest', () => {
  assert.deepEqual(sortVersions(['1.2.0', '1.0.0', '1.1.0']), ['1.0.0', '1.1.0', '1.2.0']);
  assert.equal(latest(['1.0.0', '2.1.0', '2.0.0']), '2.1.0');
  assert.equal(latest([]), undefined);
});
