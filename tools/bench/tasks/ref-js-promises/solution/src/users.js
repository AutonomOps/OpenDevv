// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * An in-memory user directory. Users look like { id, name, email }.
 *
 * Every function is async: it resolves with its result and rejects with an Error on failure.
 * Results are copies, so changing a returned user never changes the directory.
 */
const clone = (user) => ({ ...user });

export function createUserStore(initialUsers = []) {
  const users = new Map();
  let nextId = 1;
  for (const user of initialUsers) {
    users.set(user.id, clone(user));
    nextId = Math.max(nextId, user.id + 1);
  }

  /** Resolves with the user that has this id; rejects when there is none. */
  async function loadUser(id) {
    const user = users.get(id);
    if (!user) throw new Error(`No user with id ${id}`);
    return clone(user);
  }

  /** Resolves with every user, sorted by name. */
  async function listUsers() {
    return [...users.values()].map(clone).sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Validates and stores a user and resolves with the stored copy. The name is trimmed and must not be empty;
   * the email must contain "@". A user without an id gets the next free id.
   */
  async function saveUser(user) {
    if (!user || typeof user.name !== 'string' || !user.name.trim()) throw new Error('A user needs a name');
    if (typeof user.email !== 'string' || !user.email.includes('@')) throw new Error(`Invalid email for ${user.name.trim()}`);
    const id = user.id ?? nextId;
    nextId = Math.max(nextId, id + 1);
    const saved = { ...user, id, name: user.name.trim() };
    users.set(id, saved);
    return clone(saved);
  }

  return { loadUser, listUsers, saveUser };
}
