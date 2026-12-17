// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase } from '../src/titlecase.js';

test('capitalises words and keeps small words lower-case', () => {
  assert.equal(titleCase('the lord of the rings'), 'The Lord of the Rings');
  assert.equal(titleCase('  where are you going to  '), 'Where Are You Going To');
  assert.equal(titleCase(''), '');
});
