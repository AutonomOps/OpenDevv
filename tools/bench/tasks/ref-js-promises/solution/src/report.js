// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Reports for the admin screen, built on a user store from users.js.
 */

/**
 * Resolves with one line per id, in the order given: "#<id> <name> <<email>>", joined by newlines.
 * Rejects with the first missing user's error.
 */
export async function userReport(store, ids) {
  const lines = [];
  for (const id of ids) {
    const user = await store.loadUser(id);
    lines.push(`#${user.id} ${user.name} <${user.email}>`);
  }
  return lines.join('\n');
}

/** Resolves with the number of users whose email address is at `domain` (case-insensitive). */
export async function countByDomain(store, domain) {
  const users = await store.listUsers();
  const suffix = '@' + domain.toLowerCase();
  return users.filter((user) => user.email.toLowerCase().endsWith(suffix)).length;
}
