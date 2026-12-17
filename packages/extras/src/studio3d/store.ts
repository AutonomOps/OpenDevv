/**
 * extras/studio3d/store.ts
 *
 * Everything the 3D Studio remembers, kept in this browser's localStorage:
 *   opendevv.assets.favs        favourite asset ids (shared with the OpenDevv app's assets page)
 *   opendevv.3d.recent          recently opened ids, newest first (12)
 *   opendevv.3d.tags            your own tags per asset
 *   opendevv.3d.collections     named collections of assets
 *   opendevv.3d.requests        "request an asset" notes
 *   opendevv.3d.settings        brand colour, triangle budget, first-visit flag, last look
 *   opendevv.extras.robots      robot per Extras tool (read by every Extras page, see robotSwap.ts)
 *   opendevv.mascot.app         OpenDevv's app mascot (home, empty graph, Extras hub)
 */

// Keep only failed writes. A later successful write releases that key so
// favourites and other shared settings can reflect changes from other tabs.
// Serialized snapshots also keep edits to a returned object out of the store.
const pending = new Map<string, { raw: string; baseline: string | null | undefined }>();

// An unreadable key differs from a readable, absent key. Never replace a
// previously unseen library or discard another tab's edits on recovery.
function durable(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

function read(key: string): string | null {
  const saved = durable(key);
  const draft = pending.get(key);
  if (draft) {
    if (saved === undefined || saved === draft.baseline) return draft.raw;
    pending.delete(key);
  }
  return saved ?? null;
}

function load<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(read(key) ?? 'null');
    if (!v || typeof v !== 'object' || Array.isArray(v) !== Array.isArray(fallback)) return fallback;
    return v as T;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  // The app reads its mascot as a plain string. All other keys contain JSON.
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  try {
    localStorage.setItem(key, raw);
    pending.delete(key);
  } catch {
    pending.set(key, { raw, baseline: durable(key) });
  }
}

export const KEYS = {
  favs: 'opendevv.assets.favs',
  recent: 'opendevv.3d.recent',
  tags: 'opendevv.3d.tags',
  collections: 'opendevv.3d.collections',
  requests: 'opendevv.3d.requests',
  settings: 'opendevv.3d.settings',
  robots: 'opendevv.extras.robots',
  appMascot: 'opendevv.mascot.app',
};

export interface Collection { id: string; name: string; ids: string[]; created: number }
export interface AssetRequest { id: string; title: string; kind: string; detail: string; priority: string; created: number }
export interface Settings { brand: string; brandOn: boolean; budget: 'web' | 'mobile' | 'ar'; greeted: boolean; groupBy: 'kit' | 'family' | 'none' }

const DEFAULT_SETTINGS: Settings = { brand: '#2F6BFF', brandOn: false, budget: 'web', greeted: false, groupBy: 'kit' };
const uid = () => Math.random().toString(36).slice(2, 10);

export const store = {
  temporary: (key: keyof typeof KEYS): boolean => pending.has(KEYS[key]),
  favs: (): string[] => load<string[]>(KEYS.favs, []).filter((x) => typeof x === 'string'),
  toggleFav(id: string): boolean {
    const f = store.favs();
    const on = !f.includes(id);
    save(KEYS.favs, on ? [id, ...f] : f.filter((x) => x !== id));
    return on;
  },
  recent: (): string[] => load<string[]>(KEYS.recent, []).filter((x) => typeof x === 'string'),
  touch(id: string): void {
    save(KEYS.recent, [id, ...store.recent().filter((x) => x !== id)].slice(0, 12));
  },
  tags(): Record<string, string[]> {
    const tags = load<Record<string, string[]>>(KEYS.tags, {});
    for (const [id, values] of Object.entries(tags)) {
      if (!Array.isArray(values)) delete tags[id];
      else tags[id] = values.filter((t) => typeof t === 'string');
    }
    return tags;
  },
  tagsOf(id: string): string[] {
    const tags = store.tags()[id];
    return Array.isArray(tags) ? tags : [];
  },
  setTags(id: string, tags: string[]): void {
    const all = store.tags();
    const clean = [...new Set(tags.map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').slice(0, 24)).filter(Boolean))].slice(0, 12);
    if (clean.length) all[id] = clean;
    else delete all[id];
    save(KEYS.tags, all);
  },
  /** Every tag in use with its count, most used first. */
  allTags(): { tag: string; n: number }[] {
    const n: Record<string, number> = Object.create(null);
    Object.values(store.tags()).forEach((ts) => ts.forEach((t) => (n[t] = (n[t] || 0) + 1)));
    return Object.entries(n).map(([tag, k]) => ({ tag, n: k })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
  },
  collections: (): Collection[] => load<Collection[]>(KEYS.collections, []).filter((c) =>
    c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.ids) &&
    c.ids.every((id) => typeof id === 'string') && Number.isFinite(c.created)),
  addCollection(name: string, ids: string[] = []): Collection {
    const c: Collection = { id: uid(), name: name.trim().slice(0, 40) || 'Collection', ids: [...new Set(ids)], created: Date.now() };
    save(KEYS.collections, [...store.collections(), c]);
    return c;
  },
  saveCollections: (cs: Collection[]): void => save(KEYS.collections, cs),
  toggleIn(colId: string, assetId: string): boolean {
    const cs = store.collections();
    const c = cs.find((x) => x.id === colId);
    if (!c) return false;
    const on = !c.ids.includes(assetId);
    c.ids = on ? [...c.ids, assetId] : c.ids.filter((x) => x !== assetId);
    save(KEYS.collections, cs);
    return on;
  },
  removeCollection(colId: string): void {
    save(KEYS.collections, store.collections().filter((c) => c.id !== colId));
  },
  requests: (): AssetRequest[] => load<AssetRequest[]>(KEYS.requests, []).filter((r) =>
    r && [r.id, r.title, r.kind, r.detail, r.priority].every((v) => typeof v === 'string') &&
    Number.isFinite(r.created) && Number.isFinite(new Date(r.created).getTime())),
  addRequest(r: Omit<AssetRequest, 'id' | 'created'>): void {
    save(KEYS.requests, [{ ...r, id: uid(), created: Date.now() }, ...store.requests()].slice(0, 100));
  },
  removeRequest(id: string): void {
    save(KEYS.requests, store.requests().filter((r) => r.id !== id));
  },
  settings(): Settings {
    const s = load<Partial<Settings>>(KEYS.settings, {});
    const valid = { ...DEFAULT_SETTINGS };
    if (typeof s.brand === 'string' && /^#[a-f0-9]{6}$/i.test(s.brand)) valid.brand = s.brand;
    if (typeof s.brandOn === 'boolean') valid.brandOn = s.brandOn;
    if (s.budget === 'web' || s.budget === 'mobile' || s.budget === 'ar') valid.budget = s.budget;
    if (typeof s.greeted === 'boolean') valid.greeted = s.greeted;
    if (s.groupBy === 'kit' || s.groupBy === 'family' || s.groupBy === 'none') valid.groupBy = s.groupBy;
    return valid;
  },
  setSettings(p: Partial<Settings>): Settings {
    const s = { ...store.settings(), ...p };
    save(KEYS.settings, s);
    return s;
  },
  robots(): Record<string, string> {
    const robots = load<Record<string, string>>(KEYS.robots, {});
    for (const key of Object.keys(robots)) if (typeof robots[key] !== 'string') delete robots[key];
    return robots;
  },
  setRobot(toolId: string, robotId: string | null): void {
    const r = store.robots();
    if (robotId) r[toolId] = robotId;
    else delete r[toolId];
    save(KEYS.robots, r);
  },
  appMascot: (): string => read(KEYS.appMascot) || '',
  setAppMascot(id: string | null): void {
    save(KEYS.appMascot, id ?? '');
  },
};
