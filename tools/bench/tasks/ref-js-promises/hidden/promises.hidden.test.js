// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserStore } from '../src/users.js';
import { countByDomain, userReport } from '../src/report.js';

const seed = () =>
  createUserStore([
    { id: 1, name: 'Grace', email: 'grace@navy.example' },
    { id: 2, name: 'Ada', email: 'ada@example.org' },
    { id: 3, name: 'Linus', email: 'linus@EXAMPLE.org' },
  ]);

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Makes the call with a trailing callback, checks that a promise comes back and that the callback is never used. */
async function promiseOnly(call) {
  let called = false;
  const result = call(() => {
    called = true;
  });
  assert.ok(result instanceof Promise, 'expected a promise');
  const value = await result;
  await settle();
  await settle();
  assert.equal(called, false, 'the function must not take a callback');
  return value;
}

test('the store functions return promises instead of taking callbacks', async () => {
  const store = seed();
  assert.deepEqual(await promiseOnly((cb) => store.loadUser(1, cb)), { id: 1, name: 'Grace', email: 'grace@navy.example' });
  const users = await promiseOnly((cb) => store.listUsers(cb));
  assert.deepEqual(users.map((user) => user.name), ['Ada', 'Grace', 'Linus']);
  const saved = await promiseOnly((cb) => store.saveUser({ name: 'Ken', email: 'ken@example.org' }, cb));
  assert.deepEqual(saved, { id: 4, name: 'Ken', email: 'ken@example.org' });
});

test('the report functions return promises instead of taking callbacks', async () => {
  const store = seed();
  assert.equal(await promiseOnly((cb) => userReport(store, [2, 1], cb)), '#2 Ada <ada@example.org>\n#1 Grace <grace@navy.example>');
  assert.equal(await promiseOnly((cb) => countByDomain(store, 'example.org', cb)), 2);
});

test('loadUser rejects with the old message for an unknown id', async () => {
  const pending = seed().loadUser(9);
  assert.ok(pending instanceof Promise);
  await assert.rejects(pending, { message: 'No user with id 9' });
});

test('saveUser assigns ids, trims names and validates', async () => {
  const store = seed();
  const saved = await store.saveUser({ name: '  Barbara ', email: 'barbara@example.org' });
  assert.deepEqual(saved, { id: 4, name: 'Barbara', email: 'barbara@example.org' });
  assert.deepEqual(await store.loadUser(4), saved);
  assert.equal((await store.saveUser({ id: 10, name: 'Ken', email: 'ken@example.org' })).id, 10);
  assert.equal((await store.saveUser({ name: 'Dennis', email: 'dmr@example.org' })).id, 11);
  await assert.rejects(store.saveUser({ name: ' ', email: 'x@example.org' }), { message: 'A user needs a name' });
  await assert.rejects(store.saveUser({ name: ' Ken ', email: 'ken' }), { message: 'Invalid email for Ken' });
});

test('returned users are copies', async () => {
  const store = seed();
  const user = await store.loadUser(2);
  assert.ok(user, 'loadUser must resolve with the user');
  user.name = 'changed';
  assert.equal((await store.loadUser(2)).name, 'Ada');
  const listed = await store.listUsers();
  listed[0].name = 'changed';
  assert.equal((await store.listUsers())[0].name, 'Ada');
});

test('userReport keeps the order asked and rejects with the first missing user', async () => {
  const store = seed();
  assert.equal(await userReport(store, [3, 2]), '#3 Linus <linus@EXAMPLE.org>\n#2 Ada <ada@example.org>');
  assert.equal(await userReport(store, []), '');
  await assert.rejects(userReport(store, [1, 7, 8]), { message: 'No user with id 7' });
});

test('countByDomain ignores case', async () => {
  assert.equal(await countByDomain(seed(), 'Example.org'), 2);
  assert.equal(await countByDomain(seed(), 'nowhere.example'), 0);
});
