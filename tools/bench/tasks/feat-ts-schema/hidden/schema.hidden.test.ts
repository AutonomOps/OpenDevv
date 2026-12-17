// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { array, number, object, string, validate } from '../src/schema.ts';

const user = object({ name: string({ min: 1 }), age: number({ integer: true }) });

test('a valid object has no errors', () => {
  assert.deepEqual(validate(user, { name: 'Ada', age: 36 }, 'user'), []);
});

test('object fields are checked at their path, in the shape order', () => {
  assert.deepEqual(validate(user, { age: 36.5, name: 5 }, 'user'), ['user.name: expected string', 'user.age: expected integer']);
});

test('missing and undefined keys are required', () => {
  assert.deepEqual(validate(user, { age: 3 }, 'user'), ['user.name: required']);
  assert.deepEqual(validate(user, { name: undefined, age: undefined }, 'user'), ['user.name: required', 'user.age: required']);
});

test('only plain objects are objects', () => {
  assert.deepEqual(validate(user, null, 'user'), ['user: expected object']);
  assert.deepEqual(validate(user, [], 'user'), ['user: expected object']);
  assert.deepEqual(validate(user, 'Ada'), ['value: expected object']);
});

test('extra keys are allowed unless strict', () => {
  assert.deepEqual(validate(user, { name: 'Ada', age: 1, admin: true }, 'user'), []);
  const strict = object({ name: string() }, { strict: true });
  assert.deepEqual(validate(strict, { zeta: 1, name: 2, alpha: 3 }, 'body'), [
    'body.name: expected string',
    'body.zeta: unexpected key',
    'body.alpha: unexpected key',
  ]);
});

test('array elements are checked at their index', () => {
  assert.deepEqual(validate(array(string()), ['a', 3, 'c', null], 'tags'), ['tags[1]: expected string', 'tags[3]: expected string']);
  assert.deepEqual(validate(array(number()), []), []);
  assert.deepEqual(validate(array(number()), 'x'), ['value: expected array']);
  assert.deepEqual(validate(array(number()), { length: 0 }, 'ids'), ['ids: expected array']);
});

test('length problems come before element problems', () => {
  assert.deepEqual(validate(array(string(), { min: 3 }), ['a', 1], 'tags'), ['tags: fewer than 3 items', 'tags[1]: expected string']);
  assert.deepEqual(validate(array(string(), { max: 1 }), ['a', 'b'], 'tags'), ['tags: more than 1 items']);
  assert.deepEqual(validate(array(string(), { min: 1, max: 2 }), ['a'], 'tags'), []);
});

test('builders nest', () => {
  assert.deepEqual(validate(object({ tags: array(string()) }), { tags: ['a', 2] }, 'user'), ['user.tags[1]: expected string']);
  const body = object({ user: object({ tags: array(string()) }) });
  assert.deepEqual(validate(body, { user: { tags: ['x', 2] } }, 'body'), ['body.user.tags[1]: expected string']);
  const orders = array(object({ sku: string(), qty: number({ min: 1 }) }));
  assert.deepEqual(validate(orders, [{ sku: 'a', qty: 1 }, { sku: 'b', qty: 0 }, { qty: '2' }], 'orders'), [
    'orders[1].qty: less than 1',
    'orders[2].sku: required',
    'orders[2].qty: expected number',
  ]);
});
