// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, isTransient } from '../src/errors.ts';

test('HttpError keeps its status', () => {
  const error = new HttpError(503);
  assert.equal(error.status, 503);
  assert.equal(error.message, 'HTTP 503');
  assert.ok(error instanceof Error);
});

test('only rate limits, server errors and network drops are transient', () => {
  assert.equal(isTransient(new HttpError(429)), true);
  assert.equal(isTransient(new HttpError(500)), true);
  assert.equal(isTransient(new HttpError(404)), false);
  assert.equal(isTransient(Object.assign(new Error('reset'), { code: 'ECONNRESET' })), true);
  assert.equal(isTransient(new Error('bad input')), false);
  assert.equal(isTransient(null), false);
});
