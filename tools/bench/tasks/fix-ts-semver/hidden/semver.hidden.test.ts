// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, latest, sortVersions } from '../src/semver.ts';

const both = (lower: string, higher: string) => {
  assert.strictEqual(compare(lower, higher), -1, `${lower} < ${higher}`);
  assert.strictEqual(compare(higher, lower), 1, `${higher} > ${lower}`);
};

test('numbers compare as numbers', () => {
  both('1.9.0', '1.10.0');
  both('1.2.9', '1.2.10');
  both('9.0.0', '10.0.0');
  both('0.0.2', '0.0.10');
  both('2.10.0', '10.2.0');
});

test('a pre-release is lower than its release', () => {
  both('1.0.0-beta', '1.0.0');
  both('2.0.0-rc.1', '2.0.0');
  both('1.0.0', '1.0.1-alpha');
});

test('pre-release precedence follows the rules', () => {
  const ordered = [
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0',
  ];
  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) both(ordered[i], ordered[j]);
  }
  both('1.0.0-2', '1.0.0-10');
  both('1.0.0-9', '1.0.0-a');
});

test('equal versions compare as 0', () => {
  assert.strictEqual(compare('1.10.0', '1.10.0'), 0);
  assert.strictEqual(compare('1.0.0-beta.2', '1.0.0-beta.2'), 0);
});

test('sortVersions orders by precedence without changing its input', () => {
  const input = ['1.10.0', '1.2.0', '1.9.0-rc.1', '1.9.0', '0.9.12', '1.9.0-beta'];
  const copy = [...input];
  assert.deepEqual(sortVersions(input), ['0.9.12', '1.2.0', '1.9.0-beta', '1.9.0-rc.1', '1.9.0', '1.10.0']);
  assert.deepEqual(input, copy);
});

test('latest picks the highest version', () => {
  assert.equal(latest(['1.9.0', '1.10.0', '1.2.0']), '1.10.0');
  assert.equal(latest(['2.0.0-rc.1', '1.10.0']), '1.10.0');
  assert.equal(latest(['2.0.0-rc.1', '1.10.0'], { includePre: true }), '2.0.0-rc.1');
  assert.equal(latest(['2.0.0-rc.2', '2.0.0-rc.10'], { includePre: true }), '2.0.0-rc.10');
  assert.equal(latest(['3.0.0-alpha']), undefined);
});
