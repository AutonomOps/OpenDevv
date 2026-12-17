// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserStore } from '../src/users.js';

const store = () =>
  createUserStore([
    { id: 1, name: 'Grace', email: 'grace@navy.example' },
    { id: 2, name: 'Ada', email: 'ada@example.org' },
  ]);

test('loadUser resolves with the user', async () => {
  assert.deepEqual(await store().loadUser(2), { id: 2, name: 'Ada', email: 'ada@example.org' });
});

test('loadUser rejects for an unknown id', async () => {
  await assert.rejects(store().loadUser(5), { message: 'No user with id 5' });
});

test('listUsers sorts by name', async () => {
  assert.deepEqual((await store().listUsers()).map((user) => user.name), ['Ada', 'Grace']);
});

test('saveUser assigns the next id', async () => {
  const saved = await store().saveUser({ name: 'Linus', email: 'linus@example.org' });
  assert.equal(saved.id, 3);
});
