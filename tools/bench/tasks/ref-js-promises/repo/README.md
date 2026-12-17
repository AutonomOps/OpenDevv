<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# user-directory

The in-memory user directory behind the admin screens.

- `src/users.js`: `createUserStore(initialUsers)` and its `loadUser`, `listUsers` and `saveUser` functions.
- `src/report.js`: `userReport` and `countByDomain`, built on the store.

Run the tests with `npm test` (Node 22 or later, no dependencies).
