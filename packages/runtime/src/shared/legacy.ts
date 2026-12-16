/**
 * shared/legacy.ts
 *
 * One-time data migration for the OpenDevv-v0 rename. Builds released before the rename wrote their settings,
 * MCP servers, last workspace and theme under the "keel." localStorage prefix. On load we copy any such key to the
 * "opendevv-v0." prefix unless the new key already exists. Old keys are kept, so going back to an older build still
 * works. IndexedDB data is migrated separately in OpenDevv-v0/workspace/kv.ts.
 *
 * This is the only module that still knows the old prefix.
 */
const LEGACY_PREFIX = 'keel.';
const PREFIX = 'opendevv-v0.';

/** Copies legacy keys to the new namespace. Returns how many keys were copied (0 when storage is unavailable). */
export function migrateLegacyStorage(storage?: Storage): number {
  let copied = 0;
  try {
    // Reading the global itself can raise SecurityError before any method call.
    if (storage === undefined) storage = globalThis.localStorage;
    if (!storage) return 0;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(LEGACY_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const next = PREFIX + k.slice(LEGACY_PREFIX.length);
      const value = storage.getItem(k);
      if (value != null && storage.getItem(next) == null) {
        storage.setItem(next, value);
        copied++;
      }
    }
  } catch {
    /* private mode or storage disabled: nothing to migrate */
  }
  return copied;
}

// Runs when the bundle loads, before any store reads its settings.
migrateLegacyStorage();
