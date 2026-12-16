/**
 * extras/library/millionStore.ts
 *
 * What 1 Million Prompts remembers in this browser (one localStorage key): favourites, recently opened prompts,
 * ratings, usage counts, collections, remix history, display preferences and whether the placeholder hint was seen.
 * Prompt numbers are 1-based, as the page shows them.
 */
import type { Variant } from './million';

export interface Collection {
  id: string;
  name: string;
  items: number[];
  createdAt: number;
}

export interface Usage {
  copies: number;
  sends: number;
  saves: number;
  at: number;
  role: string;
}

export interface MillionPrefs {
  density: 'comfortable' | 'compact';
  view: 'grid' | 'list';
  sort: 'relevance' | 'number' | 'quality';
  variant: Variant;
  language: string;
  framework: string;
}

export interface MillionState {
  favourites: number[];
  recent: { n: number; at: number }[];
  ratings: Record<string, 1 | -1>;
  usage: Record<string, Usage>;
  collections: Collection[];
  remixes: Record<string, { at: number; kind: string; text: string }[]>;
  prefs: MillionPrefs;
  hintSeen: boolean;
}

export const STORE_KEY = 'opendevv.extras.million.v1';
const DEFAULTS: MillionState = { favourites: [], recent: [], ratings: {}, usage: {}, collections: [], remixes: {}, prefs: { density: 'comfortable', view: 'grid', sort: 'relevance', variant: 'full', language: 'English', framework: '' }, hintSeen: false };
const uid = () => Math.random().toString(36).slice(2, 10);

export function loadState(): MillionState {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    return raw ? { ...DEFAULTS, ...raw, prefs: { ...DEFAULTS.prefs, ...(raw.prefs || {}) } } : { ...DEFAULTS, prefs: { ...DEFAULTS.prefs } };
  } catch {
    return { ...DEFAULTS, prefs: { ...DEFAULTS.prefs } };
  }
}

export function saveState(s: MillionState): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* quota: keep working from memory */
  }
}

export function toggleFavourite(s: MillionState, n: number): MillionState {
  const favourites = s.favourites.includes(n) ? s.favourites.filter((x) => x !== n) : [n, ...s.favourites].slice(0, 500);
  return { ...s, favourites };
}

export function touchRecent(s: MillionState, n: number): MillionState {
  return { ...s, recent: [{ n, at: Date.now() }, ...s.recent.filter((r) => r.n !== n)].slice(0, 30) };
}

export function rate(s: MillionState, n: number, v: 1 | -1): MillionState {
  const ratings = { ...s.ratings };
  if (ratings[n] === v) delete ratings[n];
  else ratings[n] = v;
  return { ...s, ratings };
}

export function countUse(s: MillionState, n: number, kind: 'copies' | 'sends' | 'saves', role: string): MillionState {
  const u = s.usage[n] || { copies: 0, sends: 0, saves: 0, at: 0, role };
  return { ...s, usage: { ...s.usage, [n]: { ...u, [kind]: u[kind] + 1, at: Date.now(), role } } };
}

/** Totals for the stats panel: uses per role (top 8) and overall counts. */
export function usageStats(s: MillionState): { total: number; prompts: number; roles: { role: string; n: number }[] } {
  const per = new Map<string, number>();
  let total = 0;
  for (const u of Object.values(s.usage)) {
    const n = u.copies + u.sends + u.saves;
    total += n;
    per.set(u.role, (per.get(u.role) || 0) + n);
  }
  return { total, prompts: Object.keys(s.usage).length, roles: [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([role, n]) => ({ role, n })) };
}

export function addCollection(s: MillionState, name: string): MillionState {
  return { ...s, collections: [...s.collections, { id: uid(), name: name.trim() || 'Untitled', items: [], createdAt: Date.now() }] };
}

export function toggleInCollection(s: MillionState, id: string, n: number): MillionState {
  return { ...s, collections: s.collections.map((c) => (c.id === id ? { ...c, items: c.items.includes(n) ? c.items.filter((x) => x !== n) : [...c.items, n] } : c)) };
}

export function removeCollection(s: MillionState, id: string): MillionState {
  return { ...s, collections: s.collections.filter((c) => c.id !== id) };
}

/** A collection as Markdown: one section per prompt with its full text (the caller passes the texts). */
export function collectionMarkdown(c: Collection, items: { n: number; title: string; meta: string; text: string }[]): string {
  return [`# ${c.name}`, '', `${items.length} prompt${items.length === 1 ? '' : 's'} from OpenDevv 1 Million Prompts`, '', ...items.flatMap((i) => [`## #${i.n.toLocaleString('en-US')} ${i.title}`, '', `_${i.meta}_`, '', '```text', i.text, '```', ''])].join('\n');
}

/** Reads a collection export: JSON ({ name, items }) or Markdown with "## #123" headings. Throws a readable error. */
export function parseCollection(text: string, max: number): { name: string; items: number[] } {
  const t = text.trim();
  if (t.startsWith('{')) {
    const j = JSON.parse(t);
    const items = (Array.isArray(j.items) ? j.items : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= max);
    if (!items.length) throw new Error('The file has no prompt numbers.');
    return { name: String(j.name || 'Imported'), items };
  }
  const name = (/^#\s+(.+)$/m.exec(t) || [])[1] || 'Imported';
  const items = [...t.matchAll(/^##\s+#([\d,]+)/gm)].map((m) => +m[1].replace(/,/g, '')).filter((n) => n >= 1 && n <= max);
  if (!items.length) throw new Error('No "## #123" prompt headings found. Export a collection from this page to see the format.');
  return { name, items };
}

export function pushRemix(s: MillionState, n: number, kind: string, text: string): MillionState {
  const list = [{ at: Date.now(), kind, text }, ...(s.remixes[n] || [])].slice(0, 10);
  const remixes: Record<string, { at: number; kind: string; text: string }[]> = { ...s.remixes, [n]: list };
  // Keep the store small: at most 60 prompts with remix history.
  const keys = Object.keys(remixes);
  if (keys.length > 60) keys.sort((a, b) => (remixes[a][0]?.at || 0) - (remixes[b][0]?.at || 0)).slice(0, keys.length - 60).forEach((k) => delete remixes[k]);
  return { ...s, remixes };
}
