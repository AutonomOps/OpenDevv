<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# body-check

A tiny validator for the JSON bodies our API accepts. Node runs the `.ts` files directly (type stripping), so the
code uses erasable syntax only and imports with `.ts` extensions.

- `src/schema.ts`: `string()`, `number()` and `validate(schema, value, name)`.

Run the tests with `npm test` (Node 22 or later, no dependencies).
