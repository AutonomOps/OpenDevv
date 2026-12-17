// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEmail, validateForm, validatePhone, validatePostcode } from '../src/validators.ts';

test('validators trim and accept good values', () => {
  assert.deepEqual(validateEmail(' ada@example.org '), { ok: true, value: 'ada@example.org' });
  assert.deepEqual(validatePhone('+44 20 7946 0000'), { ok: true, value: '+44 20 7946 0000' });
  assert.deepEqual(validatePostcode('94110'), { ok: true, value: '94110' });
});

test('validators reject bad values', () => {
  assert.equal(validateEmail('ada@').error, 'email is not valid');
  assert.equal(validatePhone('').error, 'phone is required');
  assert.equal(validatePostcode('9411').error, 'postcode is not valid');
});

test('validateForm collects the errors by field', () => {
  assert.deepEqual(validateForm({ email: 'x', phone: '123', postcode: '' }), {
    email: 'email is not valid',
    phone: 'phone is not valid',
    postcode: 'postcode is required',
  });
  assert.deepEqual(validateForm({ email: 'a@b.co', phone: '5550100', postcode: '12345-6789' }), {});
});
