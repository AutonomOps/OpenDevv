/**
 * extras/workspace/workflows.ts
 *
 * Workflows: saved recipes for Amplify Prompt (instructions + file set + reasoning styles + output format) that can be
 * re-applied in one click. A workflow can also carry ordered follow-up steps, prompts chosen by stack (branches),
 * [Variables] filled at apply time, globs and an OpenDevv-Graph query for its files, notes, an author, a model budget,
 * an automation level, triggers, its edit history (versions) and the last runs.
 *
 * Storage: `{ v: 2, workflows }` under `opendevv.extras.workflows`. The older array format (v1) and OpenDevv exports are
 * migrated on load. When localStorage is full the list moves to IndexedDB (flag `…workflows.where` = 'idb'). A store
 * that cannot be read is kept under `…workflows.broken` so the page can offer a download before starting again (the
 * equivalent of OpenDevv's DatabaseNotification).
 */
import { kv } from '../../../workspaces/src/kv';

export type Automation = 'manual' | 'semi' | 'full';
export type Schedule = '' | 'daily' | 'weekly';
export type WorkflowFormat = 'xml' | 'markdown' | 'plain' | 'json' | 'compact' | 'gemini' | 'custom';

/** Amplify Prompt's formats, in its order (labels as Amplify shows them). */
export const WORKFLOW_FORMATS: { id: WorkflowFormat; label: string }[] = [
  { id: 'xml', label: 'XML' }, { id: 'markdown', label: 'Markdown' }, { id: 'plain', label: 'Plain' }, { id: 'json', label: 'JSON' },
  { id: 'compact', label: 'Compact' }, { id: 'gemini', label: 'Gemini' }, { id: 'custom', label: 'Custom' },
];

/** OpenDevv's automation levels: what Apply does after Amplify opens. */
export const AUTOMATION: { id: Automation; label: string; hint: string }[] = [
  { id: 'manual', label: 'Manual', hint: 'Opens Amplify Prompt with everything set. You review and copy.' },
  { id: 'semi', label: 'Semi', hint: 'Also copies the finished prompt when Amplify opens.' },
  { id: 'full', label: 'Full', hint: 'Builds the prompt and sends it straight to AI Coding.' },
];

/** One follow-up prompt; it runs after the main instructions, in order. */
export interface WorkflowStep {
  id: string;
  title: string;
  instructions: string;
}

/** A prompt used instead of the main instructions when the project's stack matches (case-insensitive substring). */
export interface WorkflowBranch {
  id: string;
  stack: string;
  instructions: string;
}

/** One application of a workflow (kept: the last 10). */
export interface WorkflowRun {
  id: string;
  at: number;
  project: string;
  files: number;
  missing: string[];
  tokens: number;
  vars: Record<string, string>;
  /** The first step's prompt text as sent (capped at 20,000 characters) for Compare. */
  prompt: string;
  /** Did it work? null until the user says. */
  ok: boolean | null;
  note: string;
}

/** A previous version, saved each time the workflow is edited (kept: the last 10). */
export interface WorkflowVersion {
  at: number;
  name: string;
  instructions: string;
  files: string[];
  steps: WorkflowStep[];
  note: string;
}

export interface Workflow {
  id: string;
  name: string;
  category: string;
  description: string;
  instructions: string;
  /** File paths; a trailing slash means "everything in this folder"; `*`, `**` and `?` make a glob. */
  files: string[];
  decorators: string[];
  format: WorkflowFormat;
  uses: number;
  createdAt: number;
  updatedAt: number;
  lastUsed: number | null;
  tags: string[];
  steps: WorkflowStep[];
  branches: WorkflowBranch[];
  /** OpenDevv-Graph query that adds files at apply time ("callers of addToCart", "tests of src/api/client.ts"). */
  graph: string;
  notes: string;
  author: string;
  automation: Automation;
  trigger: { onOpen: boolean; project: string; schedule: Schedule };
  /** Amplify's context budget id (CONTEXT_BUDGETS) the prompt is sized for; '' keeps Amplify's choice. */
  budget: string;
  versions: WorkflowVersion[];
  runs: WorkflowRun[];
}

export const WORKFLOW_CATEGORIES: { id: string; color: string }[] = [
  { id: 'Feature', color: '#2E6BFF' }, { id: 'Bug fix', color: '#E5484D' }, { id: 'Refactor', color: '#8B5CF6' }, { id: 'Testing', color: '#16A34A' }, { id: 'Review', color: '#F59E0B' },
  { id: 'Docs', color: '#0EA5E9' }, { id: 'Performance', color: '#F97316' }, { id: 'Security', color: '#DC2626' }, { id: 'Migration', color: '#14B8A6' }, { id: 'Onboarding', color: '#64748B' },
  // The rest of OpenDevv's ten categories (Analysis, Deployment, Configuration, Custom), so imported OpenDevv
  // workflows keep their category instead of falling back to Feature.
  { id: 'Analysis', color: '#6366F1' }, { id: 'Deployment', color: '#0891B2' }, { id: 'Configuration', color: '#A16207' }, { id: 'Custom', color: '#71717A' },
];
export const categoryColor = (c: string) => (WORKFLOW_CATEGORIES.find((x) => x.id === c) || WORKFLOW_CATEGORIES[0]).color;

/* ───────────── contrast: chip fills that keep white text readable ───────────── */

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
/** WCAG contrast ratio of white text on a fill. */
export const contrastOnWhiteText = (hex: string) => 1.05 / (lum(hex) + 0.05);
const darken = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * (1 - k))).toString(16).padStart(2, '0');
  return '#' + f((n >> 16) & 255) + f((n >> 8) & 255) + f(n & 255);
};
const INK = new Map<string, string>();
/** The category colour darkened just enough for white chip text to reach 4.5:1. */
export function categoryInk(c: string): string {
  const base = categoryColor(c);
  let hit = INK.get(base);
  if (hit) return hit;
  let k = 0;
  hit = base;
  while (contrastOnWhiteText(hit) < 4.5 && k < 0.8) hit = darken(base, (k += 0.04));
  INK.set(base, hit);
  return hit;
}

/** OpenDevv's long category names ("Feature Implementation", "Bug Fix", "Refactoring", "Documentation") mapped to ours. */
const ALIASES: Record<string, string> = { 'feature implementation': 'Feature', 'bug fix': 'Bug fix', bugfix: 'Bug fix', refactoring: 'Refactor', documentation: 'Docs', test: 'Testing', tests: 'Testing', config: 'Configuration', deploy: 'Deployment' };

/** A known category id for any imported value (case-insensitive, OpenDevv names included); unknown values become Custom. */
export function normalCategory(c: unknown): string {
  const s = str(c || '').trim();
  const hit = WORKFLOW_CATEGORIES.find((x) => x.id.toLowerCase() === s.toLowerCase());
  if (hit) return hit.id;
  const key = s.toLowerCase();
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : s ? 'Custom' : 'Feature';
}

export const KEY = 'opendevv.extras.workflows';
export const WHERE_KEY = KEY + '.where';
export const BROKEN_KEY = KEY + '.broken';
export const uid = () => Math.random().toString(36).slice(2, 10);
const FORMAT_IDS = WORKFLOW_FORMATS.map((f) => f.id) as string[];
// Coercing imported objects can throw when a JSON field shadows toString.
const str = (v: unknown, max = 100_000) => v == null || typeof v === 'object' ? '' : String(v).slice(0, max);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
const numberOf = (v: unknown) => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(+v) ? +v : 0;

// One unreadable history entry must not prevent loading an entire library.
// Validate saved steps too, since restoring a version promotes them to active steps.
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const records = (v: unknown) => Array.isArray(v) ? v.filter(isRecord) : [];
const normalizeSteps = (v: unknown): WorkflowStep[] => records(v)
  .filter(s => typeof s.instructions === 'string' && str(s.instructions).trim())
  .map(s => ({ id: str(s.id, 40) || uid(), title: str(s.title, 120), instructions: str(s.instructions) }));

function normalizeVersions(value: unknown, now: number): WorkflowVersion[] {
  const versions: WorkflowVersion[] = [];
  for (const v of records(value)) {
    if (typeof v.name !== 'string' || typeof v.instructions !== 'string') continue;
    const name = str(v.name, 200).trim();
    const instructions = str(v.instructions);
    // Restore promotes these fields to the active workflow. They must pass the same checks on reload.
    if (!name || !instructions.trim()) continue;
    versions.push({ at: numberOf(v.at) || now, name, instructions, files: strs(v.files), steps: normalizeSteps(v.steps), note: str(v.note, 300) });
    if (versions.length === 10) break;
  }
  return versions;
}

/** A complete workflow from any stored or imported shape (v1 records, OpenDevv exports); null when unusable. */
export function normalizeWorkflow(x: unknown, now = Date.now()): Workflow | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, any>;
  const name = str(o.name || o.title, 200).trim();
  const instructions = str(o.instructions ?? o.prompt ?? o.customInstructions);
  if (!name || !instructions.trim()) return null;
  const files = strs(o.files ?? o.filePaths ?? o.selectedFiles);
  const trig = (o.trigger && typeof o.trigger === 'object' ? o.trigger : {}) as Record<string, unknown>;
  const timestamp = (v: unknown) => numberOf(v) || (typeof v === 'string' && Date.parse(v)) || now;
  const auto = str(o.automation ?? o.automationLevel ?? 'manual').toLowerCase();
  return {
    id: str(o.id, 40) || uid(), name, category: normalCategory(o.category), description: str(o.description, 600), instructions, files,
    decorators: strs(o.decorators), format: (FORMAT_IDS.includes(o.format) ? o.format : 'xml') as WorkflowFormat,
    uses: Math.max(0, numberOf(o.uses) || numberOf(o.usageCount)), createdAt: timestamp(o.createdAt), updatedAt: timestamp(o.updatedAt), lastUsed: numberOf(o.lastUsed) || null,
    tags: [...new Set(strs(o.tags).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12),
    steps: normalizeSteps(o.steps),
    branches: records(o.branches).filter(b => str(b.stack, 80).trim() && str(b.instructions).trim()).map(b => ({ id: str(b.id, 40) || uid(), stack: str(b.stack, 80), instructions: str(b.instructions) })),
    graph: str(o.graph, 200), notes: str(o.notes, 4000), author: str(o.author, 120),
    automation: (auto === 'semi' || auto === 'semi-automatic' ? 'semi' : auto === 'full' || auto === 'automatic' || auto === 'fully-automatic' ? 'full' : 'manual') as Automation,
    trigger: { onOpen: !!trig.onOpen, project: str(trig.project, 120), schedule: (trig.schedule === 'daily' || trig.schedule === 'weekly' ? trig.schedule : '') as Schedule },
    budget: str(o.budget, 40),
    versions: normalizeVersions(o.versions, now),
    runs: records(o.runs).slice(0, 10).map(r => ({
      id: str(r.id, 40) || uid(), at: numberOf(r.at) || now, project: str(r.project, 200),
      files: numberOf(r.files), missing: strs(r.missing), tokens: numberOf(r.tokens),
      vars: isRecord(r.vars) ? Object.fromEntries(Object.entries(r.vars).filter((pair): pair is [string, string] => typeof pair[1] === 'string')) : {},
      prompt: str(r.prompt, 20_000), ok: typeof r.ok === 'boolean' ? r.ok : null, note: str(r.note, 600),
    })),
  };
}

/** Defaults for the fields a template does not set. */
const blank = (): Pick<Workflow, 'tags' | 'steps' | 'branches' | 'graph' | 'notes' | 'author' | 'automation' | 'trigger' | 'budget' | 'versions' | 'runs'> => ({ tags: [], steps: [], branches: [], graph: '', notes: '', author: '', automation: 'manual', trigger: { onOpen: false, project: '', schedule: '' }, budget: '', versions: [], runs: [] });

type Template = Pick<Workflow, 'name' | 'category' | 'description' | 'instructions' | 'files' | 'decorators' | 'format'> & Partial<Workflow>;

/** The template library: ten starter workflows (the first four seed a first visit). */
export const TEMPLATES: Template[] = [
  { name: 'Security pass on the API', category: 'Security', description: 'Routes, middleware and DB access with a security-review decorator.', instructions: 'Review these server files for exploitable issues (injection, missing ownership checks, secrets, weak auth). Rank by severity with file:line and a fix for each.', files: ['server/'], decorators: ['review', 'devil'], format: 'xml', tags: ['api', 'audit'] },
  { name: 'Write tests for the cart', category: 'Testing', description: 'Cart hook and orders route, aiming for edge cases.', instructions: 'Write Vitest unit tests for the cart totals and the orders route: empty carts, unknown products, quantities, and ownership checks.', files: ['src/hooks/useCart.ts', 'server/routes/orders.ts', 'tests/'], decorators: ['task'], format: 'xml', tags: ['vitest'] },
  { name: 'Explain the codebase to a new hire', category: 'Onboarding', description: 'README, entry points and the API client.', instructions: 'Explain how this project is organised and how a request flows from the UI to the database. End with the three files a new developer should read first.', files: ['README.md', 'src/App.tsx', 'src/api/client.ts', 'server/index.ts'], decorators: ['eli5'], format: 'markdown', tags: ['onboarding'] },
  { name: 'Accessibility fixes for components', category: 'Refactor', description: 'All UI components with best-practice guidance.', instructions: 'Fix accessibility issues in these components (labels, roles, keyboard access, alt text) without changing behaviour. Show each changed file in full.', files: ['src/components/'], decorators: ['best', 'task'], format: 'xml', tags: ['a11y', 'ui'] },
  { name: 'Fix a bug from a ticket', category: 'Bug fix', description: 'Reproduce, find the cause, fix it and add a regression test.', instructions: 'Ticket [Ticket]: [What happens]. Expected: [What should happen].\nFind the root cause in [Module], fix it with the smallest change, and add a regression test that fails before the fix.', files: [], decorators: ['task'], format: 'xml', tags: ['ticket'], graph: 'related to [Module]', steps: [{ id: 'b1', title: 'Review the fix', instructions: 'Review the fix you just made as a second engineer: edge cases, error handling, and anything the test does not cover.' }] },
  { name: 'Feature from a spec', category: 'Feature', description: 'Plan first, then build in small steps with tests.', instructions: 'Implement [Feature] as described: [Spec].\nStart with a short plan (files to change, new files, risks), then the code.', files: ['src/'], decorators: ['task', 'best'], format: 'xml', tags: ['spec'], steps: [{ id: 'f1', title: 'Tests', instructions: 'Write tests for [Feature]: the happy path, two edge cases and one failure case.' }, { id: 'f2', title: 'Docs', instructions: 'Update the README and any docs that mention this area so they describe [Feature].' }] },
  { name: 'Performance review of hot paths', category: 'Performance', description: 'Find slow loops, extra renders and N+1 queries.', instructions: 'Find performance problems in these files: repeated work in loops, unnecessary re-renders, N+1 database queries, missing indexes. For each, show the measurement you would take and the fix.', files: ['src/', 'server/'], decorators: ['review'], format: 'xml', tags: ['perf'] },
  { name: 'Document the public API', category: 'Docs', description: 'Doc comments and a reference page for exported functions.', instructions: 'Write doc comments for every exported function and type in these files, then a Markdown reference page grouped by module with one example each.', files: ['src/api/', 'src/hooks/'], decorators: [], format: 'markdown', tags: ['docs'] },
  { name: 'Migrate to a new library version', category: 'Migration', description: 'Upgrade [Library] with a checklist and code changes.', instructions: 'Upgrade [Library] from [From version] to [To version]. List the breaking changes that affect this code, then make the changes file by file.', files: ['package.json', 'src/'], decorators: ['task'], format: 'xml', tags: ['upgrade'], branches: [{ id: 'm1', stack: 'Python', instructions: 'Upgrade [Library] from [From version] to [To version] in this Python project. Update requirements or pyproject, list breaking changes that affect this code, then change it file by file.' }] },
  { name: 'Pre-release review', category: 'Review', description: 'A last look before shipping: risks, config and rollbacks.', instructions: 'Review these changes before release [Version]: risky changes, configuration and environment differences, database migrations, and how to roll back. Finish with a go / no-go checklist.', files: ['server/', 'package.json'], decorators: ['review', 'devil'], format: 'markdown', tags: ['release'] },
];

/** A workflow made from a template (fresh id and dates). */
export function fromTemplate(t: Template, now = Date.now()): Workflow {
  return { ...blank(), ...t, id: uid(), uses: 0, createdAt: now, updatedAt: now, lastUsed: null } as Workflow;
}

/** What loadWorkflows found, for the page's banners. */
export const storeInfo = { migratedFrom: 0, broken: false, where: 'local' as 'local' | 'idb' };

/** Parses stored text: v2 object, v1 array or a OpenDevv export. Throws when the text is not a workflow store. */
export function parseStore(raw: string): { list: Workflow[]; version: number } {
  const data = JSON.parse(raw);
  const items: unknown[] | null = Array.isArray(data) ? data : data && Array.isArray(data.workflows) ? data.workflows : null;
  if (!items) throw new Error('not a workflow store');
  const version = Array.isArray(data) ? 1 : numberOf(data.v) || numberOf(data.version) || 1;
  const now = Date.now();
  return { list: items.map((x) => normalizeWorkflow(x, now)).filter((w): w is Workflow => !!w), version };
}

/**
 * The saved list. First visit: the first four templates. Older formats are migrated (and written back as v2). A store
 * that cannot be read is moved aside to BROKEN_KEY and an empty list is returned (the page offers recovery).
 */
export function loadWorkflows(storage: Storage = localStorage): Workflow[] {
  storeInfo.where = storage.getItem(WHERE_KEY) === 'idb' ? 'idb' : 'local';
  const raw = storage.getItem(KEY);
  if (raw) {
    try {
      const { list, version } = parseStore(raw);
      if (version < 2) {
        storeInfo.migratedFrom = version;
        saveWorkflows(list, storage);
      }
      return list;
    } catch {
      storeInfo.broken = true;
      try {
        storage.setItem(BROKEN_KEY, raw);
      } catch {
        /* keep it where it is */
      }
      return [];
    }
  }
  const now = Date.now();
  const list = TEMPLATES.slice(0, 4).map((t, i) => fromTemplate(t, now - i * 3600_000));
  saveWorkflows(list, storage);
  return list;
}

/** The IndexedDB copy, when the list had to move there (localStorage full). */
export async function loadWorkflowsIdb(): Promise<Workflow[] | null> {
  const v = await kv.get<string>(KEY);
  if (!v) return null;
  try {
    return parseStore(v).list;
  } catch {
    return null;
  }
}

/**
 * Saves the list. localStorage first; when it is full (quota), the list goes to IndexedDB and the flag says so.
 * Returns where it went.
 */
export function saveWorkflows(list: Workflow[], storage: Storage = localStorage): 'local' | 'idb' {
  const text = JSON.stringify({ v: 2, workflows: list });
  try {
    storage.setItem(KEY, text);
    if (storage.getItem(WHERE_KEY)) storage.setItem(WHERE_KEY, 'local');
    storeInfo.where = 'local';
    return 'local';
  } catch {
    kv.set(KEY, text);
    try {
      storage.setItem(WHERE_KEY, 'idb');
    } catch {
      /* even the flag does not fit; the IndexedDB copy is still the newest */
    }
    storeInfo.where = 'idb';
    return 'idb';
  }
}

/** Files of a project matched by a workflow's paths: exact paths, folder prefixes and globs. */
export function matchFiles(paths: string[], wf: Pick<Workflow, 'files'>): string[] {
  const res = wf.files.map((w) => (isGlob(w) ? globRe(w) : null));
  return paths.filter((p) => wf.files.some((w, i) => (res[i] ? res[i]!.test(p) : w.endsWith('/') ? p.startsWith(w) : p === w)));
}

const alternatives = /\{[^{}]*,[^{}]*\}/;
export const isGlob = (s: string) => /[*?[]/.test(s) || alternatives.test(s);

/** A glob as a RegExp: `**` crosses folders, `*` and `?` stay inside one, `{a,b}` alternates. */
export function globRe(g: string): RegExp {
  const s = g.trim().replace(/^\.\//, '');
  return new RegExp('^' + globSource(s) + (s.endsWith('/') ? '.*' : '') + '$');
}

function globSource(s: string): string {
  let re = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '*') {
      if (s[i + 1] === '*') {
        re += s[i + 2] === '/' ? '(?:.*/)?' : '.*';
        i += s[i + 2] === '/' ? 2 : 1;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const end = s.indexOf('}', i);
      const body = end > i ? s.slice(i + 1, end) : '';
      if (body.includes(',') && !body.includes('{')) {
        // Include a following slash so **/ can match zero directories. Keep
        // folder selection local to the branch, without expanding later groups.
        const slash = s[end + 1] === '/' ? '/' : '';
        const choices = body.split(',').map(part => {
          const folder = end === s.length - 1 && part.endsWith('/');
          return globSource(part + slash) + (folder ? '.*' : '');
        });
        re += '(?:' + choices.join('|') + ')';
        i = end + slash.length;
      } else re += '\\{';
    } else re += /[.+^$()|[\]\\]/.test(c) ? '\\' + c : c;
  }
  return re;
}

export function exportWorkflows(list: Workflow[], meta: { team?: string; author?: string } = {}): string {
  const bundle = meta.team || meta.author;
  return JSON.stringify({ kind: bundle ? 'opendevv.workflows.bundle' : 'opendevv.workflows', version: 2, exportedAt: new Date().toISOString(), ...(bundle ? { team: meta.team || '', author: meta.author || '' } : {}), workflows: list }, null, 2);
}

/** Merges an export (by id; imported copies win). Kept for callers of the old API; the page uses validateImport. */
export function importWorkflows(list: Workflow[], json: string): { list: Workflow[]; added: number } {
  const valid = parseStore(json).list;
  const byId = new Map(list.map((w) => [w.id, w]));
  valid.forEach((w) => byId.set(w.id, w));
  const out = [...byId.values()];
  saveWorkflows(out);
  return { list: out, added: valid.length };
}
