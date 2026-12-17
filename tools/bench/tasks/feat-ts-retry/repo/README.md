<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# partner-client

Helpers for calling the partner API from TypeScript. Node runs the `.ts` files directly (type stripping), so the
code uses erasable syntax only and imports with `.ts` extensions.

- `src/errors.ts`: `HttpError` and `isTransient(error)`.
- `src/sleep.ts`: `sleep(ms)`.

Run the tests with `npm test` (Node 22 or later, no dependencies).
