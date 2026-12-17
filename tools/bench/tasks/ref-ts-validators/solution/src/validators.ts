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

/** A field validator, which also names its field and pattern. */
export type Validator = ((input: string) => Result) & { readonly field: string; readonly pattern: RegExp };

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE = /^\+?[0-9][0-9 ]{6,14}$/;
export const POSTCODE = /^[0-9]{5}(?:-[0-9]{4})?$/;

/** A validator for `field`: required, then `pattern`, with the messages "<field> is required" and "<field> is not valid". */
export function makeValidator(field: string, pattern: RegExp): Validator {
  const validate = (input: string): Result => {
    const value = input.trim();
    if (value === '') return { ok: false, value, error: `${field} is required` };
    if (!pattern.test(value)) return { ok: false, value, error: `${field} is not valid` };
    return { ok: true, value };
  };
  return Object.assign(validate, { field, pattern });
}

export const validateEmail = makeValidator('email', EMAIL);
export const validatePhone = makeValidator('phone', PHONE);
export const validatePostcode = makeValidator('postcode', POSTCODE);

export interface SignupForm {
  email: string;
  phone: string;
  postcode: string;
}

/** Validates the whole form and returns the error message per field; an empty object means it is valid. */
export function validateForm(form: SignupForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const checks: Array<[Validator, string]> = [
    [validateEmail, form.email],
    [validatePhone, form.phone],
    [validatePostcode, form.postcode],
  ];
  for (const [validate, input] of checks) {
    const result = validate(input);
    if (!result.ok && result.error) errors[validate.field] = result.error;
  }
  return errors;
}
