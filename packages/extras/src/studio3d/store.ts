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

function load<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v == null ? fallback : (v as T);
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the Studio keeps working for this visit */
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
  tags: (): Record<string, string[]> => load<Record<string, string[]>>(KEYS.tags, {}),
  tagsOf: (id: string): string[] => store.tags()[id] || [],
  setTags(id: string, tags: string[]): void {
    const all = store.tags();
    const clean = [...new Set(tags.map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').slice(0, 24)).filter(Boolean))].slice(0, 12);
    if (clean.length) all[id] = clean;
    else delete all[id];
    save(KEYS.tags, all);
  },
  /** Every tag in use with its count, most used first. */
  allTags(): { tag: string; n: number }[] {
    const n: Record<string, number> = {};
    Object.values(store.tags()).forEach((ts) => ts.forEach((t) => (n[t] = (n[t] || 0) + 1)));
    return Object.entries(n).map(([tag, k]) => ({ tag, n: k })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
  },
  collections: (): Collection[] => load<Collection[]>(KEYS.collections, []).filter((c) => c && Array.isArray(c.ids)),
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
  requests: (): AssetRequest[] => load<AssetRequest[]>(KEYS.requests, []),
  addRequest(r: Omit<AssetRequest, 'id' | 'created'>): void {
    save(KEYS.requests, [{ ...r, id: uid(), created: Date.now() }, ...store.requests()].slice(0, 100));
  },
  removeRequest(id: string): void {
    save(KEYS.requests, store.requests().filter((r) => r.id !== id));
  },
  settings: (): Settings => ({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(KEYS.settings, {}) }),
  setSettings(p: Partial<Settings>): Settings {
    const s = { ...store.settings(), ...p };
    save(KEYS.settings, s);
    return s;
  },
  robots: (): Record<string, string> => load<Record<string, string>>(KEYS.robots, {}),
  setRobot(toolId: string, robotId: string | null): void {
    const r = store.robots();
    if (robotId) r[toolId] = robotId;
    else delete r[toolId];
    save(KEYS.robots, r);
  },
  appMascot: (): string => {
    try {
      return localStorage.getItem(KEYS.appMascot) || '';
    } catch {
      return '';
    }
  },
  setAppMascot(id: string | null): void {
    try {
      if (id) localStorage.setItem(KEYS.appMascot, id);
      else localStorage.setItem(KEYS.appMascot, '');
    } catch {
      /* blocked */
    }
  },
};
