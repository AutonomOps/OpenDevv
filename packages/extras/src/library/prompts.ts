/**
 * extras/library/prompts.ts
 *
 * The prompt library shared by Prompt Lab (My Prompts, Framework Builder) and 1 Million Prompts ("Save to Prompt
 * Lab"). Prompts live in localStorage under one key and can be exported and imported as JSON. A first visit is seeded
 * with a few strong starter prompts so the library is never empty.
 */

export interface SavedPrompt {
  id: string;
  title: string;
  body: string;
  category: string;
  tags: string[];
  favorite: boolean;
  /** Times the prompt was copied, tested or sent. */
  uses: number;
  createdAt: number;
  updatedAt: number;
  source: 'lab' | 'million' | 'framework' | 'import';
  /* Round 16 (all optional, so older stores load unchanged): */
  /** Earlier bodies, newest first (kept: 20). */
  versions?: { at: number; body: string; note: string }[];
  /** Test cases: an input and the traits a good answer has (one per line). */
  tests?: { id: string; input: string; expect: string }[];
  /** Last runs (kept: 20): which model, the answer, the judge's score and verdict. */
  runs?: { at: number; model: string; input: string; output: string; score: number | null; pass: boolean | null; version: number }[];
  notes?: string;
  author?: string;
  /** Preferred model id for this prompt ('' = the connected one). */
  route?: string;
  /** Expected output format, e.g. "Markdown table". */
  format?: string;
  /** An example of a good answer. */
  example?: string;
  /** updatedAt of the version marked best (0 = the current body). */
  best?: number;
  folder?: string;
}

export const PROMPT_CATEGORIES = ['Coding', 'Debugging', 'Review', 'Testing', 'Docs', 'Architecture', 'Data', 'DevOps', 'Product', 'Writing'];

const KEY = 'opendevv.extras.prompts';
const uid = () => Math.random().toString(36).slice(2, 10);

const SEED: Omit<SavedPrompt, 'id' | 'createdAt' | 'updatedAt' | 'uses' | 'favorite'>[] = [
  { title: 'Plan before you code', category: 'Coding', tags: ['planning', 'agents'], source: 'lab', body: 'Before writing code, restate the goal in one sentence, list the files you will touch and why, and name the exact command that proves it works. Then implement in small steps and run that command after each one.\n\nGoal: [describe the change]' },
  { title: 'Root-cause a failing test', category: 'Debugging', tags: ['tests', 'debugging'], source: 'lab', body: 'This test fails: [test name]. Here is the output: [paste output]. Reproduce it, form one hypothesis at a time and check it with evidence, then fix the cause (not the symptom). Show the diff and the passing run.' },
  { title: 'Security review of a route', category: 'Review', tags: ['security', 'owasp'], source: 'lab', body: 'Review [file or route] for exploitable issues: injection, missing authorisation checks, secrets in code, unsafe redirects. For each finding give severity, file:line, a one-sentence exploit and the fix. Skip style nits.' },
  { title: 'Write the README a new teammate needs', category: 'Docs', tags: ['readme'], source: 'lab', body: 'Write a README for [project] aimed at a developer joining tomorrow: what it does, how to run it locally (tested commands), how the code is organised, and how to ship a change. Keep it under 400 words.' },
  { title: 'Design the data model', category: 'Architecture', tags: ['database', 'schema'], source: 'lab', body: 'Design the Postgres schema for [feature]. List tables with columns, types, constraints and indexes, the main queries they must serve, and the migration plan for an existing production database.' },
];

/** All saved prompts, newest first. Seeds the starter set on first use. */
export function loadPrompts(): SavedPrompt[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* corrupted: fall through to the seed */
  }
  const now = Date.now();
  const seeded = SEED.map((p, i) => ({ ...p, id: uid(), favorite: i === 0, uses: 0, createdAt: now - i * 60_000, updatedAt: now - i * 60_000 }));
  savePrompts(seeded);
  return seeded;
}

export function savePrompts(list: SavedPrompt[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* quota exceeded: keep the in-memory list */
  }
}

/** Inserts or updates a prompt and returns the new list. */
export function upsertPrompt(list: SavedPrompt[], p: Partial<SavedPrompt> & { title: string; body: string }): SavedPrompt[] {
  const now = Date.now();
  const existing = p.id ? list.find((x) => x.id === p.id) : undefined;
  const next: SavedPrompt = existing
    ? { ...existing, ...p, updatedAt: now }
    : { category: 'Coding', tags: [], favorite: false, uses: 0, source: 'lab', createdAt: now, updatedAt: now, ...p, id: p.id || uid() } as SavedPrompt;
  const out = existing ? list.map((x) => (x.id === next.id ? next : x)) : [next, ...list];
  savePrompts(out);
  return out;
}

export function removePrompt(list: SavedPrompt[], id: string): SavedPrompt[] {
  const out = list.filter((x) => x.id !== id);
  savePrompts(out);
  return out;
}

/** Merges prompts from an exported JSON file (by id; imported copies win). Returns the list and how many came in. */
export function importPrompts(list: SavedPrompt[], json: string): { list: SavedPrompt[]; added: number } {
  const data = JSON.parse(json);
  const items: any[] = Array.isArray(data) ? data : Array.isArray(data.prompts) ? data.prompts : [];
  const valid = items.filter((x) => x && typeof x.title === 'string' && typeof x.body === 'string');
  const byId = new Map(list.map((x) => [x.id, x]));
  const now = Date.now();
  for (const x of valid) byId.set(x.id || uid(), { id: x.id || uid(), title: x.title, body: x.body, category: x.category || 'Coding', tags: Array.isArray(x.tags) ? x.tags : [], favorite: !!x.favorite, uses: +x.uses || 0, createdAt: +x.createdAt || now, updatedAt: now, source: 'import' });
  const out = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  savePrompts(out);
  return { list: out, added: valid.length };
}

export function exportPrompts(list: SavedPrompt[]): string {
  return JSON.stringify({ kind: 'opendevv.prompts', version: 1, exportedAt: new Date().toISOString(), prompts: list }, null, 2);
}

/** "[project name]" style placeholders in a prompt body, in order of appearance, without duplicates. */
export function placeholders(body: string): string[] {
  return [...new Set([...String(body || '').matchAll(/\[([^\]\n]{2,40})\]/g)].map((m) => m[1]))];
}

/** Replaces placeholders with the given values (unfilled ones are kept as is). */
export function fillPlaceholders(body: string, values: Record<string, string>): string {
  return String(body || '').replace(/\[([^\]\n]{2,40})\]/g, (m, k) => (values[k] && values[k].trim() ? values[k] : m));
}
