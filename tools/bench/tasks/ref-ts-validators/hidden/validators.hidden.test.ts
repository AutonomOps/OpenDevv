// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL,
  PHONE,
  POSTCODE,
  makeValidator,
  validateEmail,
  validateForm,
  validatePhone,
  validatePostcode,
} from '../src/validators.ts';

test('makeValidator builds a validator for any field', () => {
  const pattern = /^[A-Z]{3}$/;
  const code = makeValidator('code', pattern);
  assert.equal(typeof code, 'function');
  assert.equal(code.field, 'code');
  assert.equal(code.pattern, pattern);
  assert.deepEqual(code(' ABC '), { ok: true, value: 'ABC' });
  assert.deepEqual(code('   '), { ok: false, value: '', error: 'code is required' });
  assert.deepEqual(code(' abcd'), { ok: false, value: 'abcd', error: 'code is not valid' });
});

test('the three validators are built by makeValidator', () => {
  assert.equal(validateEmail.field, 'email');
  assert.equal(validateEmail.pattern, EMAIL);
  assert.equal(validatePhone.field, 'phone');
  assert.equal(validatePhone.pattern, PHONE);
  assert.equal(validatePostcode.field, 'postcode');
  assert.equal(validatePostcode.pattern, POSTCODE);
});

test('validateEmail results are unchanged', () => {
  assert.deepEqual(validateEmail('  grace@navy.example  '), { ok: true, value: 'grace@navy.example' });
  assert.deepEqual(validateEmail(''), { ok: false, value: '', error: 'email is required' });
  assert.deepEqual(validateEmail(' \t '), { ok: false, value: '', error: 'email is required' });
  assert.deepEqual(validateEmail('grace@navy'), { ok: false, value: 'grace@navy', error: 'email is not valid' });
  assert.deepEqual(validateEmail('a b@c.de'), { ok: false, value: 'a b@c.de', error: 'email is not valid' });
});

test('validatePhone results are unchanged', () => {
  assert.deepEqual(validatePhone(' +1 555 0100 '), { ok: true, value: '+1 555 0100' });
  assert.deepEqual(validatePhone('5550100'), { ok: true, value: '5550100' });
  assert.deepEqual(validatePhone('   '), { ok: false, value: '', error: 'phone is required' });
  assert.deepEqual(validatePhone('555-0100'), { ok: false, value: '555-0100', error: 'phone is not valid' });
  assert.deepEqual(validatePhone('12345'), { ok: false, value: '12345', error: 'phone is not valid' });
});

test('validatePostcode results are unchanged', () => {
  assert.deepEqual(validatePostcode(' 12345 '), { ok: true, value: '12345' });
  assert.deepEqual(validatePostcode('12345-6789'), { ok: true, value: '12345-6789' });
  assert.deepEqual(validatePostcode(''), { ok: false, value: '', error: 'postcode is required' });
  assert.deepEqual(validatePostcode('1234'), { ok: false, value: '1234', error: 'postcode is not valid' });
  assert.deepEqual(validatePostcode('12345-678'), { ok: false, value: '12345-678', error: 'postcode is not valid' });
});

test('validateForm keeps working', () => {
  assert.deepEqual(validateForm({ email: ' ', phone: 'call me', postcode: '12345' }), {
    email: 'email is required',
    phone: 'phone is not valid',
  });
  assert.deepEqual(validateForm({ email: 'a@b.co', phone: '+49 30 901820', postcode: '10115' }), {});
});
