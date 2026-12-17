// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../src/args.js';

test('a short flag', () => {
  assert.deepEqual(parseArgs(['-v']), { flags: { v: true }, positionals: [] });
});

test('grouped short flags', () => {
  assert.deepEqual(parseArgs(['-abc', 'file.txt']), { flags: { a: true, b: true, c: true }, positionals: ['file.txt'] });
});

test('negated long flags', () => {
  assert.deepEqual(parseArgs(['--no-color', '--verbose']), { flags: { color: false, verbose: true }, positionals: [] });
});

test('everything after -- is positional', () => {
  assert.deepEqual(parseArgs(['build', '--', '--not-a-flag', '-x', 'more']), {
    flags: {},
    positionals: ['build', '--not-a-flag', '-x', 'more'],
  });
  assert.deepEqual(parseArgs(['--', '--', 'a']), { flags: {}, positionals: ['--', 'a'] });
});

test('a lone dash and negative numbers are positionals', () => {
  assert.deepEqual(parseArgs(['-', '-5', '-2.5']), { flags: {}, positionals: ['-', '-5', '-2.5'] });
});

test('every form together', () => {
  assert.deepEqual(parseArgs(['--out=site', '-q', '--no-cache', 'src', '-xy', '--', '-z']), {
    flags: { out: 'site', q: true, cache: false, x: true, y: true },
    positionals: ['src', '-z'],
  });
});

test('the last occurrence wins between a flag and its negation', () => {
  assert.equal(parseArgs(['--color', '--no-color']).flags.color, false);
  assert.equal(parseArgs(['--no-color', '--color']).flags.color, true);
  assert.equal(parseArgs(['-v', '--no-v']).flags.v, false);
});

test('existing forms still work', () => {
  assert.deepEqual(parseArgs(['copy', '--force', '--out=a=b']), { flags: { force: true, out: 'a=b' }, positionals: ['copy'] });
});
