<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# api-throttle

Client-side throttling for calls to the partner API.

- `src/bucket.js`: `createBucket({ capacity, refillPerSecond, now })`, a token bucket with an injectable clock.

Run the tests with `npm test` (Node 22 or later, no dependencies).
