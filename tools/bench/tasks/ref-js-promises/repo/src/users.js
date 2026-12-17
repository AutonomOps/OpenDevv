// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * An in-memory user directory. Users look like { id, name, email }.
 *
 * Every function calls back asynchronously, Node style: cb(error) on failure, cb(null, result) on success.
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

  /** Calls back with the user that has this id, or with an error when there is none. */
  function loadUser(id, cb) {
    setImmediate(() => {
      const user = users.get(id);
      if (!user) cb(new Error(`No user with id ${id}`));
      else cb(null, clone(user));
    });
  }

  /** Calls back with every user, sorted by name. */
  function listUsers(cb) {
    setImmediate(() => {
      const list = [...users.values()].map(clone).sort((a, b) => a.name.localeCompare(b.name));
      cb(null, list);
    });
  }

  /**
   * Validates and stores a user and calls back with the stored copy. The name is trimmed and must not be empty;
   * the email must contain "@". A user without an id gets the next free id.
   */
  function saveUser(user, cb) {
    setImmediate(() => {
      if (!user || typeof user.name !== 'string' || !user.name.trim()) {
        cb(new Error('A user needs a name'));
        return;
      }
      if (typeof user.email !== 'string' || !user.email.includes('@')) {
        cb(new Error(`Invalid email for ${user.name.trim()}`));
        return;
      }
      const id = user.id ?? nextId;
      nextId = Math.max(nextId, id + 1);
      const saved = { ...user, id, name: user.name.trim() };
      users.set(id, saved);
      cb(null, clone(saved));
    });
  }

  return { loadUser, listUsers, saveUser };
}
