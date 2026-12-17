<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# job-config

Reads the settings of scheduled jobs, such as `timeout: 1h30m` or `retryAfter: 90s`.

- `src/duration.ts`: `parseDuration(text)` and `formatDuration(ms)`.

Run the tests with `npm test` (Node 22.6 or later runs the TypeScript directly, no dependencies).
