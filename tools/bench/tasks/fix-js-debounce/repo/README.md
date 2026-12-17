<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# search-box

Timing helpers for the search box, which queries the server as the user types.

- `src/debounce.js`: `debounce(fn, wait)` with `cancel()`, `flush()` and `pending()`.

Run the tests with `npm test` (Node 22 or later, no dependencies). The tests use the mock timers of `node:test`.
