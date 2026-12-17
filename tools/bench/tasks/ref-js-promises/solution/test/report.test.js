// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserStore } from '../src/users.js';
import { countByDomain, userReport } from '../src/report.js';

const store = () =>
  createUserStore([
    { id: 1, name: 'Grace', email: 'grace@navy.example' },
    { id: 2, name: 'Ada', email: 'ada@example.org' },
  ]);

test('userReport lists the users in the order asked', async () => {
  assert.equal(await userReport(store(), [2, 1]), '#2 Ada <ada@example.org>\n#1 Grace <grace@navy.example>');
});

test('countByDomain counts matching addresses', async () => {
  assert.equal(await countByDomain(store(), 'example.org'), 1);
});
