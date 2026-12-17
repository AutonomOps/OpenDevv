/**
 * extras/amplify/store.ts
 *
 * What Amplify Prompt remembers in localStorage (all local; nothing is sent anywhere):
 *   snippets      saved instruction snippets for the insert menu
 *   presets       saved combinations of reasoning styles
 *   ws.<project>  per project: selected and pinned files, the test command, the exclude patterns
 *   stats.<proj>  per project: prompts copied, tokens copied, enhancements, last use (local usage stats, no telemetry)
 *   boost.<proj>  per project: how often each file was added by hand (smart select ranks those higher)
 *   seen          the first-visit walkthrough was dismissed
 * Copied prompts go to the shared Extras history (state.ts pushHistory, feature 'amplify').
 */
import type { XProject } from '../files';

const K = 'opendevv.extras.amplify.';

const get = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(K + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const put = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(K + key, JSON.stringify(value));
  } catch {
    /* quota or blocked storage: keep working from memory */
  }
};

export const uid = (): string => Math.random().toString(36).slice(2, 10);

// A plain file input cannot prove that the same folder was picked twice.
// Keep its choices with the open import instead of trusting its display name.
const imports = new WeakMap<object, string>();
export function projectKey(p: Pick<XProject, 'kind' | 'name' | 'handle' | 'projectId'>): string {
  if (p.kind === 'sample') return `sample:${p.name}`;
  const source = p.handle ?? p;
  let id = p.projectId || imports.get(source);
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    imports.set(source, id);
  }
  return `v2:${p.kind}:${id}`;
}

export interface Snippet {
  id: string;
  name: string;
  text: string;
}
export interface DecoPreset {
  id: string;
  name: string;
  ids: string[];
}
export interface WorkspaceMemory {
  selected: string[];
  pinned: string[];
  testCommand: string;
  exclude: string;
  at: number;
}
export interface UsageStats {
  copies: number;
  tokens: number;
  enhances: number;
  last: number;
}

/** Snippets shipped for the first visit; the user's own list replaces them once edited. */
const STARTER_SNIPPETS: Snippet[] = [
  { id: 's-tests', name: 'Tests first', text: 'Write failing tests for the change first, then make them pass.' },
  { id: 's-full', name: 'Complete files', text: 'Return the complete contents of every file you change, each in its own code block.' },
  { id: 's-scope', name: 'Stay in scope', text: 'Do not change behaviour outside these files and keep public APIs stable.' },
  { id: 's-plan', name: 'Plan before code', text: 'Before writing code, list the steps you will take and the files each step touches.' },
];

export const loadSnippets = (): Snippet[] => get<Snippet[]>('snippets', STARTER_SNIPPETS);
export const saveSnippets = (list: Snippet[]): void => put('snippets', list);
export const loadPresets = (): DecoPreset[] => get<DecoPreset[]>('presets', []);
export const savePresets = (list: DecoPreset[]): void => put('presets', list);

export const loadMemory = (key: string): WorkspaceMemory | null => get<WorkspaceMemory | null>('ws.' + key, null);
export const saveMemory = (key: string, m: WorkspaceMemory): void => put('ws.' + key, m);

export const loadStats = (key: string): UsageStats => get<UsageStats>('stats.' + key, { copies: 0, tokens: 0, enhances: 0, last: 0 });
export function bumpStats(key: string, d: Partial<UsageStats>): UsageStats {
  const s = loadStats(key);
  const next = { copies: s.copies + (d.copies || 0), tokens: s.tokens + (d.tokens || 0), enhances: s.enhances + (d.enhances || 0), last: Date.now() };
  put('stats.' + key, next);
  return next;
}

/** How often each file of a project was added by hand. */
export const loadBoosts = (key: string): Record<string, number> => get<Record<string, number>>('boost.' + key, {});
export function bumpBoost(key: string, path: string): void {
  const b = loadBoosts(key);
  b[path] = Math.min(20, (b[path] || 0) + 1);
  // Keep the 300 most used paths so the record cannot grow without bound.
  const top = Object.entries(b).sort((x, y) => y[1] - x[1]).slice(0, 300);
  put('boost.' + key, Object.fromEntries(top));
}

export const seenWalkthrough = (): boolean => get<boolean>('seen', false);
export const markWalkthroughSeen = (): void => put('seen', true);

/** Everything the Settings menu exports: preferences, snippets and presets (not per-project memory or stats). */
export function exportSettings(prefs: object): string {
  return JSON.stringify({ kind: 'opendevv.amplify.settings', version: 1, exportedAt: new Date().toISOString(), prefs, snippets: loadSnippets(), presets: loadPresets() }, null, 2);
}

/** Reads an exported settings file; throws a readable error for anything else. */
export function importSettings(json: string): { prefs: Record<string, unknown>; snippets: number; presets: number } {
  let data: { kind?: string; prefs?: Record<string, unknown>; snippets?: unknown; presets?: unknown };
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file is not JSON.');
  }
  if (!data || data.kind !== 'opendevv.amplify.settings') throw new Error('That file is not an Amplify settings export.');
  const snippets = Array.isArray(data.snippets) ? (data.snippets as Snippet[]).filter((s) => s && typeof s.text === 'string').map((s) => ({ id: String(s.id || uid()), name: String(s.name || s.text.slice(0, 24)), text: s.text })) : null;
  const presets = Array.isArray(data.presets) ? (data.presets as DecoPreset[]).filter((p) => p && Array.isArray(p.ids)).map((p) => ({ id: String(p.id || uid()), name: String(p.name || 'Preset'), ids: p.ids.map(String) })) : null;
  if (snippets) saveSnippets(snippets);
  if (presets) savePresets(presets);
  return { prefs: data.prefs && typeof data.prefs === 'object' ? data.prefs : {}, snippets: snippets ? snippets.length : 0, presets: presets ? presets.length : 0 };
}

/** Removes preferences, snippets, presets and the walkthrough flag (per-project memory and stats stay). */
export function resetSettings(): void {
  for (const k of ['snippets', 'presets', 'seen']) {
    try {
      localStorage.removeItem(K + k);
    } catch {
      /* blocked storage */
    }
  }
  try {
    localStorage.removeItem('opendevv.extras.amplify.prefs');
  } catch {
    /* blocked storage */
  }
}
