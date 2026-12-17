// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Reports for the admin screen, built on a user store from users.js. Callbacks are Node style.
 */

/**
 * Calls back with one line per id, in the order given: "#<id> <name> <<email>>", joined by newlines.
 * The first missing user ends the report with that user's error.
 */
export function userReport(store, ids, cb) {
  const lines = [];
  let i = 0;
  function next() {
    if (i === ids.length) {
      cb(null, lines.join('\n'));
      return;
    }
    store.loadUser(ids[i++], (err, user) => {
      if (err) {
        cb(err);
        return;
      }
      lines.push(`#${user.id} ${user.name} <${user.email}>`);
      next();
    });
  }
  next();
}

/** Calls back with the number of users whose email address is at `domain` (case-insensitive). */
export function countByDomain(store, domain, cb) {
  store.listUsers((err, users) => {
    if (err) {
      cb(err);
      return;
    }
    const suffix = '@' + domain.toLowerCase();
    cb(null, users.filter((user) => user.email.toLowerCase().endsWith(suffix)).length);
  });
}
