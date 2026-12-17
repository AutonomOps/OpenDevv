// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * A tiny validator for request bodies.
 *
 *   validate(string({ min: 1 }), body.name, 'name')   // [] or ['name: shorter than 1']
 *
 * A schema checks a value and returns error messages, each "<path>: <problem>". validate() starts the path at
 * `name` ('value' by default). Problems: "expected string", "shorter than N", "longer than N", "expected number",
 * "expected integer", "less than N" and "greater than N". A value of the wrong type gets only the type error.
 */
export interface Schema {
  check(value: unknown, path: string): string[];
}

export interface StringOptions {
  min?: number;
  max?: number;
}

export interface NumberOptions {
  min?: number;
  max?: number;
  integer?: boolean;
}

export function string(options: StringOptions = {}): Schema {
  return {
    check(value: unknown, path: string): string[] {
      if (typeof value !== 'string') return [`${path}: expected string`];
      const errors: string[] = [];
      if (options.min !== undefined && value.length < options.min) errors.push(`${path}: shorter than ${options.min}`);
      if (options.max !== undefined && value.length > options.max) errors.push(`${path}: longer than ${options.max}`);
      return errors;
    },
  };
}

export function number(options: NumberOptions = {}): Schema {
  return {
    check(value: unknown, path: string): string[] {
      if (typeof value !== 'number' || Number.isNaN(value)) return [`${path}: expected number`];
      const errors: string[] = [];
      if (options.integer && !Number.isInteger(value)) errors.push(`${path}: expected integer`);
      if (options.min !== undefined && value < options.min) errors.push(`${path}: less than ${options.min}`);
      if (options.max !== undefined && value > options.max) errors.push(`${path}: greater than ${options.max}`);
      return errors;
    },
  };
}

/** Every problem with `value`, or an empty list when it is valid. */
export function validate(schema: Schema, value: unknown, name = 'value'): string[] {
  return schema.check(value, name);
}
