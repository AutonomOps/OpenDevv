/**
 * OpenDevv-v0/workspace/kv.ts
 *
 * IndexedDB key-value store. Holds the workspace list, every session transcript and the cloud sandboxes.
 *
 * Data migration: builds released before the OpenDevv-v0 rename stored everything in a database called "keel".
 * The first time the new database is created we copy every key across, so sessions and sandboxes survive the rename.
 * The legacy database is left untouched (a downgrade still finds its data).
 */

/** Current database name. One object store, "kv", keyed by string. */
const DB_NAME = 'opendevv-v0';
/** Database name used before the rename; read once, never written. */
const LEGACY_DB_NAME = 'keel';
const STORE = 'kv';

/** Opens (or creates) a database that has the "kv" store. `fresh` is true when this call created it. */
function openDb(name: string): Promise<{ db: IDBDatabase; fresh: boolean }> {
  return new Promise((resolve, reject) => {
    let fresh = false;
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = (ev) => {
      fresh = (ev as IDBVersionChangeEvent).oldVersion === 0;
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve({ db: req.result, fresh });
    req.onerror = () => reject(req.error);
  });
}

/** Copies every entry of the legacy database into `target`. Silent no-op when there is nothing to copy. */
async function migrateLegacyDb(target: IDBDatabase): Promise<number> {
  try {
    // indexedDB.databases() lets us check for the legacy database without creating an empty one by opening it.
    const list = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    if (!list.some((d) => d.name === LEGACY_DB_NAME)) return 0;
    const { db: legacy } = await openDb(LEGACY_DB_NAME);
    if (!legacy.objectStoreNames.contains(STORE)) {
      legacy.close();
      return 0;
    }
    const entries = await new Promise<[IDBValidKey, unknown][]>((resolve, reject) => {
      const rows: [IDBValidKey, unknown][] = [];
      const cursor = legacy.transaction(STORE).objectStore(STORE).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return resolve(rows);
        rows.push([c.key, c.value]);
        c.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
    legacy.close();
    await new Promise<void>((resolve, reject) => {
      const t = target.transaction(STORE, 'readwrite');
      const store = t.objectStore(STORE);
      for (const [k, v] of entries) store.put(v, k);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
    return entries.length;
  } catch (e) {
    console.warn('[opendevv-v0] could not copy data from the previous database', e);
    return 0;
  }
}

/**
 * A replacement store for hosts without IndexedDB (the Node tools keep OpenDevv-Graph's parse cache on disk in
 * .opendevv/cache through it). When set, every kv call goes to it.
 */
export interface KvBackend {
  get(k: string): Promise<unknown>;
  set(k: string, v: unknown): Promise<void>;
  del?(k: string): Promise<void>;
}
let BACKEND: KvBackend | null = null;
let backendUpdate = Promise.resolve();
export function setKvBackend(b: KvBackend | null): void {
  BACKEND = b;
}

/** Preference reads and writes are best-effort. Use update for a checked, durable edit. */
export const kv = {
  _db: null as Promise<IDBDatabase> | null,

  /** Lazily opens the database once; concurrent callers share the same promise. */
  db(): Promise<IDBDatabase> {
    if (!this._db) {
      this._db = openDb(DB_NAME).then(async ({ db, fresh }) => {
        if (fresh) await migrateLegacyDb(db);
        return db;
      });
    }
    return this._db;
  },

  /** Reads one value; resolves undefined when the key is missing or storage is unavailable. */
  async get<T = any>(k: string): Promise<T | undefined> {
    if (BACKEND) return (await BACKEND.get(k).catch(() => undefined)) as T | undefined;
    try {
      const d = await this.db();
      return await new Promise<T | undefined>((res, rej) => {
        const q = d.transaction(STORE).objectStore(STORE).get(k);
        q.onsuccess = () => res(q.result as T | undefined);
        q.onerror = () => rej(q.error);
      });
    } catch {
      return undefined;
    }
  },

  /** Writes one value and waits for the transaction to commit. */
  async set(k: string, v: unknown): Promise<void> {
    if (BACKEND) return BACKEND.set(k, v).catch((e) => console.warn('[opendevv-v0] kv.set failed', k, e));
    try {
      const d = await this.db();
      await new Promise<void>((res, rej) => {
        const t = d.transaction(STORE, 'readwrite');
        t.objectStore(STORE).put(v, k);
        t.oncomplete = () => res();
        t.onerror = () => rej(t.error);
      });
    } catch (e) {
      console.warn('[opendevv-v0] kv.set failed', k, e);
    }
  },

  /** Keep the read, synchronous validation and write in one transaction.
   * A successful put request can still be rolled back before commit. */
  async update<T>(k: string, apply: (current: T | undefined) => T, remove: readonly string[] = []): Promise<void> {
    const backend = BACKEND;
    if (backend) {
      // The Node backend has no transactions. Serialize updates in this process.
      const update = backendUpdate.then(async () => {
        const current = await backend.get(k);
        const next = apply(current as T | undefined);
        for (const key of remove) {
          if (!backend.del) throw new Error('This store cannot remove records.');
          await backend.del(key);
        }
        await backend.set(k, next);
      });
      backendUpdate = update.catch(() => {});
      return update;
    }
    const db = await this.db();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      const request = store.get(k);
      let failure: unknown;
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Storage transaction cancelled.'));
      request.onsuccess = () => {
        try {
          store.put(apply(request.result), k);
          for (const key of remove) store.delete(key);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
    });
  },

  /** Deletes one key (fire and forget). */
  async del(k: string): Promise<void> {
    if (BACKEND) return BACKEND.del ? BACKEND.del(k).catch(() => {}) : undefined;
    try {
      const d = await this.db();
      d.transaction(STORE, 'readwrite').objectStore(STORE).delete(k);
    } catch {
      /* storage unavailable: nothing to delete */
    }
  },
};
