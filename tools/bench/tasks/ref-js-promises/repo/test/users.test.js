// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserStore } from '../src/users.js';

const store = () =>
  createUserStore([
    { id: 1, name: 'Grace', email: 'grace@navy.example' },
    { id: 2, name: 'Ada', email: 'ada@example.org' },
  ]);

test('loadUser calls back with the user', (t, done) => {
  store().loadUser(2, (err, user) => {
    assert.equal(err, null);
    assert.deepEqual(user, { id: 2, name: 'Ada', email: 'ada@example.org' });
    done();
  });
});

test('loadUser calls back with an error for an unknown id', (t, done) => {
  store().loadUser(5, (err) => {
    assert.equal(err.message, 'No user with id 5');
    done();
  });
});

test('listUsers sorts by name', (t, done) => {
  store().listUsers((err, users) => {
    assert.equal(err, null);
    assert.deepEqual(users.map((user) => user.name), ['Ada', 'Grace']);
    done();
  });
});

test('saveUser assigns the next id', (t, done) => {
  store().saveUser({ name: 'Linus', email: 'linus@example.org' }, (err, saved) => {
    assert.equal(err, null);
    assert.equal(saved.id, 3);
    done();
  });
});
