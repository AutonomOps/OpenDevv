// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retry } from '../src/retry.ts';
import { HttpError } from '../src/errors.ts';

function recorder() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => { waits.push(ms); } };
}

test('a first success needs no retry', async () => {
  const { waits, sleep } = recorder();
  const attempts: number[] = [];
  const value = await retry(async (attempt: number) => { attempts.push(attempt); return 'ok'; }, { sleep });
  assert.equal(value, 'ok');
  assert.deepEqual(attempts, [1]);
  assert.deepEqual(waits, []);
});

test('transient failures are retried with the default backoff', async () => {
  const { waits, sleep } = recorder();
  const attempts: number[] = [];
  const value = await retry(async (attempt: number) => {
    attempts.push(attempt);
    if (attempt < 3) throw new HttpError(503);
    return attempt * 10;
  }, { sleep });
  assert.equal(value, 30);
  assert.deepEqual(attempts, [1, 2, 3]);
  assert.deepEqual(waits, [100, 200]);
});

test('custom delay and factor, then the last error', async () => {
  const { waits, sleep } = recorder();
  const errors: Error[] = [];
  let calls = 0;
  await assert.rejects(
    retry(() => {
      calls++;
      const error = new HttpError(500, `failure ${calls}`);
      errors.push(error);
      throw error;
    }, { retries: 3, delayMs: 50, factor: 3, sleep }),
    (error: unknown) => error === errors[errors.length - 1],
  );
  assert.equal(calls, 4);
  assert.deepEqual(waits, [50, 150, 450]);
});

test('shouldRetry decides and receives the error and attempt', async () => {
  const { waits, sleep } = recorder();
  const seen: [unknown, number][] = [];
  const boom = new Error('boom');
  await assert.rejects(
    retry(() => { throw boom; }, {
      sleep,
      shouldRetry: (error: unknown, attempt: number) => { seen.push([error, attempt]); return attempt < 2; },
    }),
    (error: unknown) => error === boom,
  );
  assert.deepEqual(seen, [[boom, 1], [boom, 2]]);
  assert.deepEqual(waits, [100]);
});

test('the default shouldRetry only retries transient errors', async () => {
  const { waits, sleep } = recorder();
  let calls = 0;
  await assert.rejects(retry(() => { calls++; throw new HttpError(404); }, { sleep }), HttpError);
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
  const network = Object.assign(new Error('reset'), { code: 'ECONNRESET' });
  let tries = 0;
  assert.equal(await retry(() => { if (++tries < 2) throw network; return 'back'; }, { sleep }), 'back');
  assert.deepEqual(waits, [100]);
});

test('retries: 0 makes a single attempt', async () => {
  const { waits, sleep } = recorder();
  let calls = 0;
  await assert.rejects(retry(() => { calls++; throw new HttpError(503); }, { retries: 0, sleep }), HttpError);
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
});

test('plain values and a zero delay work', async () => {
  const { waits, sleep } = recorder();
  let tries = 0;
  const value = await retry(() => { if (++tries < 2) throw new HttpError(429); return 7; }, { delayMs: 0, sleep });
  assert.equal(value, 7);
  assert.deepEqual(waits, [0]);
});

test('invalid options reject before the first attempt', async () => {
  let calls = 0;
  const fn = () => { calls++; return 1; };
  await assert.rejects(retry(fn, { retries: -1 }), RangeError);
  await assert.rejects(retry(fn, { retries: 1.5 }), RangeError);
  await assert.rejects(retry(fn, { delayMs: -5 }), RangeError);
  await assert.rejects(retry(fn, { factor: 0.5 }), RangeError);
  assert.equal(calls, 0);
});
