// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../src/args.js';

test('long flags and values', () => {
  assert.deepEqual(parseArgs(['--verbose', '--out=report.txt', '--level=a=b']), {
    flags: { verbose: true, out: 'report.txt', level: 'a=b' },
    positionals: [],
  });
});

test('positionals keep their order', () => {
  assert.deepEqual(parseArgs(['copy', 'a.txt', '--force', 'b.txt']), {
    flags: { force: true },
    positionals: ['copy', 'a.txt', 'b.txt'],
  });
});

test('the last value of a repeated flag wins', () => {
  assert.deepEqual(parseArgs(['--out=a', '--out=b']).flags, { out: 'b' });
});

test('argv must be an array', () => {
  assert.throws(() => parseArgs('--verbose'), TypeError);
});
