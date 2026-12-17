// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Field validators for the sign-up form. Each one trims its input and returns { ok: true, value } when the
 * value is acceptable, or { ok: false, value, error } when it is not. `value` is always the trimmed input.
 */

export interface Result {
  ok: boolean;
  value: string;
  error?: string;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE = /^\+?[0-9][0-9 ]{6,14}$/;
export const POSTCODE = /^[0-9]{5}(?:-[0-9]{4})?$/;

export function validateEmail(input: string): Result {
  const value = input.trim();
  if (value === '') {
    return { ok: false, value, error: 'email is required' };
  }
  if (!EMAIL.test(value)) {
    return { ok: false, value, error: 'email is not valid' };
  }
  return { ok: true, value };
}

export function validatePhone(input: string): Result {
  const value = input.trim();
  if (!value) return { ok: false, value, error: 'phone is required' };
  if (PHONE.test(value) === false) return { ok: false, value, error: 'phone is not valid' };
  return { ok: true, value };
}

export function validatePostcode(input: string): Result {
  const value = input.trim();
  if (value.length === 0) {
    return { ok: false, value: value, error: 'postcode is required' };
  }
  const valid = POSTCODE.test(value);
  return valid ? { ok: true, value: value } : { ok: false, value: value, error: 'postcode is not valid' };
}

export interface SignupForm {
  email: string;
  phone: string;
  postcode: string;
}

/** Validates the whole form and returns the error message per field; an empty object means it is valid. */
export function validateForm(form: SignupForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = validateEmail(form.email);
  if (!email.ok && email.error) errors.email = email.error;
  const phone = validatePhone(form.phone);
  if (!phone.ok && phone.error) errors.phone = phone.error;
  const postcode = validatePostcode(form.postcode);
  if (!postcode.ok && postcode.error) errors.postcode = postcode.error;
  return errors;
}
