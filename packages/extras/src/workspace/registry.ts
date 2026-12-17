/**
 * extras/workspace/registry.ts
 *
 * Every project an Extras tool has opened (sample, folder, picked files, OpenDevv sandbox), with what it is built on
 * and how often it is used. ProjectState records a project each time one is loaded; the Workspaces page reads the list.
 * Only metadata is stored (names, counts, detected frameworks), never file contents.
 *
 * Round 16e: records also carry what the Workspaces page shows in a card's details (insights.ts: health, tests, CI,
 * licence, README summary, token map, git), the user's own fields (display name, notes, tags, ignore patterns,
 * GitHub link, archive flag) and usage (last tool, opens per week, recent events). Folder handles are kept in IndexedDB
 * ('xhandle:<name>') so a folder can be read again after a reload when the browser still allows it.
 */
import type { XFile, XProject } from '../files';
import { kv } from '../../../workspaces/src/kv';
import { FEATURES } from '../registry';
import { gitInfo, githubOf, projectInsights, type Insights } from './insights';

export interface ProjectRecord {
  name: string;
  kind: XProject['kind'];
  files: number;
  tokens: number;
  lines: number;
  /** Top languages by lines: [language, share 0..1]. */
  languages: [string, number][];
  frameworks: string[];
  opens: number;
  firstOpened: number;
  lastOpened: number;
  /** Display name chosen by the user (the folder name stays in `name`). */
  display?: string;
  notes?: string;
  tags?: string[];
  archived?: boolean;
  insights?: Insights;
  git?: { branch: string; commit: string; message: string; at: number } | null;
  /** owner/repo, detected from the manifest or README, or set by the user. */
  github?: string;
  /** Open pull requests on GitHub, and when they were counted. */
  prs?: { n: number; at: number };
  /** One-line description written by the model (cached until the user asks again). */
  aiLine?: string;
  /** When OpenDevv-Graph last indexed this project in an Extras tool. */
  indexedAt?: number;
  lastTool?: string;
  toolUse?: Record<string, number>;
  /** Opens per ISO week ('2026-W50'). */
  weeks?: Record<string, number>;
  /** The last twenty opens: when and in which tool. */
  events?: { at: number; tool: string }[];
  /** Exclude patterns Amplify applies when this project opens. */
  ignore?: string;
  /** File paths at the last read (recent projects only), so a rescan can say what changed. */
  paths?: string[];
}

const KEY = 'opendevv.extras.projects';
/** Records kept (oldest dropped first). */
export const MAX_RECORDS = 300;
/** Only this many of the most recent records keep their path list (it is the bulk of a record). */
const KEEP_PATHS = 20;

/** Set when the last write failed (quota or blocked storage); the page shows it. */
let storageProblem = '';
export const storageMessage = (): string => storageProblem;

/** Frameworks and platforms recognised from manifests and well-known files. */
export function detectFrameworks(files: XFile[]): string[] {
  const out = new Set<string>();
  const find = (re: RegExp) => files.find((f) => re.test(f.path));
  const pkg = find(/(^|\/)package\.json$/);
  if (pkg) {
    try {
      const j = JSON.parse(pkg.text);
      const deps = { ...(j.dependencies || {}), ...(j.devDependencies || {}) };
      const has = (d: string) => Object.prototype.hasOwnProperty.call(deps, d);
      const map: [string, string][] = [['next', 'Next.js'], ['react', 'React'], ['vue', 'Vue'], ['svelte', 'Svelte'], ['@angular/core', 'Angular'], ['express', 'Express'], ['@nestjs/core', 'NestJS'], ['fastify', 'Fastify'], ['vite', 'Vite'], ['tailwindcss', 'Tailwind'], ['prisma', 'Prisma'], ['typescript', 'TypeScript'], ['react-native', 'React Native'], ['electron', 'Electron'], ['vitest', 'Vitest'], ['jest', 'Jest'], ['@playwright/test', 'Playwright'], ['pg', 'PostgreSQL']];
      map.forEach(([d, label]) => has(d) && out.add(label));
      if (!out.size) out.add('Node.js');
    } catch {
      out.add('Node.js');
    }
  }
  const pom = find(/(^|\/)pom\.xml$/);
  if (pom) out.add(/spring-boot/.test(pom.text) ? 'Spring Boot' : 'Maven');
  const gradle = find(/(^|\/)build\.gradle(\.kts)?$/);
  if (gradle) out.add(/spring/.test(gradle.text) ? 'Spring Boot' : 'Gradle');
  const py = find(/(^|\/)(pyproject\.toml|requirements\.txt)$/);
  if (py) out.add(/django/i.test(py.text) ? 'Django' : /fastapi/i.test(py.text) ? 'FastAPI' : /flask/i.test(py.text) ? 'Flask' : 'Python');
  if (find(/(^|\/)Cargo\.toml$/)) out.add('Rust');
  if (find(/(^|\/)go\.mod$/)) out.add('Go');
  if (find(/(^|\/)Gemfile$/)) out.add('Ruby');
  if (find(/(^|\/)composer\.json$/)) out.add('PHP');
  if (find(/(^|\/)pubspec\.yaml$/)) out.add('Flutter');
  if (find(/(^|\/)Dockerfile$/)) out.add('Docker');
  if (find(/\.tf$/)) out.add('Terraform');
  if (find(/(^|\/)schema\.sql$|\.sql$/)) out.add('SQL');
  return [...out].slice(0, 8);
}

/** Every recorded project, newest first. Damaged entries are repaired or dropped (see normalizeRecord). */
export function loadProjects(): ProjectRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.map(normalizeRecord).filter((r): r is ProjectRecord => !!r) : [];
  } catch (e) {
    if (e && (e as Error).name === 'SecurityError') storageProblem = 'This browser blocks storage for this page, so Workspaces cannot remember projects. Allow site data to keep the list.';
    return [];
  }
}

/** Writes the list (newest first, at most MAX_RECORDS; only recent records keep their path lists). */
export function saveProjects(list: ProjectRecord[]): void {
  const out = list.slice(0, MAX_RECORDS).map((r, i) => (i < KEEP_PATHS || !r.paths ? r : { ...r, paths: undefined }));
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
    storageProblem = '';
  } catch (e) {
    storageProblem = e && (e as Error).name === 'QuotaExceededError'
      ? 'Browser storage is full, so the latest change to Workspaces was not saved. Forget or archive old projects, or clear other site data.'
      : 'Browser storage is not available here, so Workspaces cannot save changes.';
  }
}

/**
 * A record from storage or an import, repaired: missing numbers become 0, unknown kinds become 'files', and records
 * in OpenDevv's shape ({ name | title, path, fileCount, tokenCount, lastAccessed, createdAt, framework }) are mapped.
 * Returns null for anything without a name.
 */
export function normalizeRecord(x: unknown): ProjectRecord | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const name = String(r.name || r.title || r.path || '').trim();
  if (!name) return null;
  const num = (...v: unknown[]) => { for (const a of v) if (typeof a === 'number' && isFinite(a)) return a; return 0; };
  const kinds = ['folder', 'files', 'sandbox', 'sample'];
  const fw = Array.isArray(r.frameworks) ? r.frameworks.map(String) : typeof r.framework === 'string' && r.framework ? [r.framework] : [];
  const last = num(r.lastOpened, r.lastAccessed, r.updatedAt) || Date.now();
  return {
    ...(r as unknown as ProjectRecord),
    name,
    kind: (kinds.includes(String(r.kind)) ? r.kind : 'files') as ProjectRecord['kind'],
    files: num(r.files, r.fileCount),
    tokens: num(r.tokens, r.tokenCount),
    lines: num(r.lines),
    languages: Array.isArray(r.languages) ? (r.languages as [string, number][]).filter((l) => Array.isArray(l) && typeof l[0] === 'string') : [],
    frameworks: fw,
    opens: num(r.opens, r.openCount) || 1,
    firstOpened: num(r.firstOpened, r.createdAt) || last,
    lastOpened: last,
    tags: Array.isArray(r.tags) ? r.tags.map(String).filter(Boolean) : undefined,
  };
}

function save(list: ProjectRecord[]) {
  saveProjects(list);
}

/** The Extras tool this page belongs to ('' outside a tool page), from the page's file name. */
export function currentTool(): string {
  try {
    const page = decodeURIComponent(location.pathname.split('/').pop() || '');
    const f = FEATURES.find((x) => page.startsWith('Extras - ' + x.label + '.'));
    return f ? f.id : '';
  } catch {
    return '';
  }
}

/** ISO week key for a time ('2026-W50'). */
export function weekKey(t: number): string {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Changes the user's own fields of one record (display name, notes, tags, archive, GitHub link, ignore patterns…). */
export function updateProject(name: string, kind: string, patch: Partial<ProjectRecord>): ProjectRecord[] {
  const list = loadProjects().map((x) => (x.name === name && x.kind === kind ? { ...x, ...patch } : x));
  save(list);
  return list;
}

/** Records with the same project opened twice (the same folder through "Open folder" and "Pick a folder"). */
export function duplicateGroups(list: ProjectRecord[]): ProjectRecord[][] {
  const by = new Map<string, ProjectRecord[]>();
  for (const r of list) {
    if (r.kind === 'sample') continue;
    const k = `${r.name}|${r.files}|${r.tokens}`;
    by.set(k, [...(by.get(k) || []), r]);
  }
  return [...by.values()].filter((g) => g.length > 1);
}

/** Merges each duplicate group into its most recent record (opens summed, earliest first open, union of tags). */
export function mergeDuplicates(list: ProjectRecord[]): ProjectRecord[] {
  let out = list.slice();
  for (const g of duplicateGroups(list)) {
    const keep = g.slice().sort((a, b) => b.lastOpened - a.lastOpened)[0];
    const merged: ProjectRecord = { ...keep, opens: g.reduce((n, r) => n + r.opens, 0), firstOpened: Math.min(...g.map((r) => r.firstOpened)), tags: [...new Set(g.flatMap((r) => r.tags || []))] };
    out = out.filter((r) => !g.includes(r) || r === keep).map((r) => (r === keep ? merged : r));
  }
  save(out);
  return out;
}

/** The list as a JSON file (metadata only). */
export function exportProjects(list: ProjectRecord[]): string {
  return JSON.stringify({ kind: 'opendevv.workspaces', version: 1, exportedAt: new Date().toISOString(), projects: list.map((r) => ({ ...r, paths: undefined })) }, null, 2);
}

/** Adds the records of an export (or a OpenDevv list) to the current list; existing projects are updated. */
export function importProjects(json: string): { list: ProjectRecord[]; added: number } {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file is not JSON.');
  }
  const items = Array.isArray(data) ? data : data && Array.isArray((data as { projects?: unknown[] }).projects) ? (data as { projects: unknown[] }).projects : null;
  if (!items) throw new Error('No project list in that file (expected an OpenDevv Workspaces export).');
  const recs = items.map(normalizeRecord).filter((r): r is ProjectRecord => !!r);
  const list = loadProjects();
  const key = (r: ProjectRecord) => r.kind + ':' + r.name;
  const have = new Map(list.map((r) => [key(r), r]));
  recs.forEach((r) => have.set(key(r), { ...(have.get(key(r)) || {}), ...r }));
  const out = [...have.values()].sort((a, b) => b.lastOpened - a.lastOpened);
  save(out);
  return { list: out, added: recs.length };
}

/** Notes that OpenDevv-Graph indexed a project (Amplify's related files build the graph). */
export function markIndexed(name: string, kind: string): void {
  updateProject(name, kind, { indexedAt: Date.now() });
}

/** A fresh project hand-off from Workspaces ({ kind, name }), used once; null when there is none. */
export function takeProjectHandoff(): { kind: string; name?: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(HANDOFF.project) || 'null');
    if (!v) return null;
    localStorage.setItem(HANDOFF.project, 'null');
    return Date.now() - (v.at || 0) < 10 * 60_000 ? v : null;
  } catch {
    return null;
  }
}

/** Records (or refreshes) a project after it is loaded. */
export function recordProject(p: XProject): void {
  const langs: Record<string, number> = {};
  let lines = 0;
  for (const f of p.files) {
    const n = f.text.split('\n').length;
    lines += n;
    langs[f.lang || 'text'] = (langs[f.lang || 'text'] || 0) + n;
  }
  const languages = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, n]) => [l, lines ? n / lines : 0] as [string, number]);
  const now = Date.now();
  const list = loadProjects();
  const prev = list.find((x) => x.name === p.name && x.kind === p.kind);
  const tool = currentTool();
  let insights: Insights | undefined;
  try {
    insights = projectInsights(p.files);
  } catch {
    insights = prev ? prev.insights : undefined;
  }
  const wk = weekKey(now);
  const rec: ProjectRecord = {
    // The user's own fields (display name, notes, tags, links…) survive every reopen.
    ...(prev || {}),
    name: p.name, kind: p.kind, files: p.files.length, tokens: p.files.reduce((n, f) => n + f.tokens, 0), lines, languages,
    frameworks: [...new Set([...detectFrameworks(p.files), ...(insights ? insights.extraStack : [])])].slice(0, 10),
    opens: (prev ? prev.opens : 0) + 1, firstOpened: prev ? prev.firstOpened : now, lastOpened: now,
    insights,
    github: (prev && prev.github) || githubOf(p.files) || undefined,
    lastTool: tool || (prev && prev.lastTool) || undefined,
    toolUse: tool ? { ...((prev && prev.toolUse) || {}), [tool]: (((prev && prev.toolUse) || {})[tool] || 0) + 1 } : prev && prev.toolUse,
    weeks: { ...((prev && prev.weeks) || {}), [wk]: (((prev && prev.weeks) || {})[wk] || 0) + 1 },
    events: [{ at: now, tool: tool || 'extras' }, ...((prev && prev.events) || [])].slice(0, 20),
    paths: p.files.length <= 3000 ? p.files.map((f) => f.path) : undefined,
  };
  save([rec, ...list.filter((x) => x !== prev)]);
  if (p.handle) {
    // Keep the folder handle (IndexedDB can store it) and read the branch and last commit from .git.
    // Pair the identity with this existing shortcut in a single write.
    void kv.set('xhandle:' + p.name, { handle: p.handle, projectId: p.projectId });
    void gitInfo(p.handle).then((git) => { if (git) updateProject(p.name, p.kind, { git }); });
  }
}

/** Removes a project from the list (Workspaces offers Undo with the returned previous list). */
export function forgetProject(name: string, kind: string): ProjectRecord[] {
  const list = loadProjects().filter((x) => !(x.name === name && x.kind === kind));
  save(list);
  return list;
}

/** Hand-off keys read by Amplify Prompt when it opens. */
export const HANDOFF = { project: 'opendevv.extras.openProject', workflow: 'opendevv.extras.applyWorkflow' };
