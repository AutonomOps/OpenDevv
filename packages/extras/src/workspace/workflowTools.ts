/**
 * extras/workspace/workflowTools.ts
 *
 * Pure helpers behind the Workflows page (no UI state):
 *   variables   [Ticket]-style placeholders across every text of a workflow, and filling them
 *   files       paths, folders, globs and OpenDevv-Graph queries ("callers of addToCart") → matched and missing files
 *   plan        what Apply will do: the prompt per step (branch by stack), files, missing paths, tokens
 *   sharing     share links (#wf=…), Markdown playbooks, Claude Code command files, team bundles
 *   sources     a workflow from Amplify's last copy, from a Prompt Lab prompt, suggestions from Amplify's history
 *   checks      stale paths with fuzzy fixes, import validation with readable errors, merge or replace
 *   list        search highlighting, tag suggestions, applies per week
 */
import { placeholders, fillPlaceholders, type SavedPrompt } from '../library/prompts';
import { estimateTokens } from '../tokens';
import { loadHistory, type HistoryEntry } from '../state';
import type { XProject } from '../files';
import { ensureGraph } from '../../../graph/src/indexer';
import { projectWorkspace, relatedFiles } from '../amplify/related';
import { detectFrameworks } from './registry';
import { detectMore } from './insights';
import { isGlob, matchFiles, normalizeWorkflow, normalCategory, uid, type Workflow, type WorkflowStep } from './workflows';

/* ───────────── variables ───────────── */

/** Every text of a workflow that may hold [Variables], in order. */
const texts = (wf: Pick<Workflow, 'instructions' | 'steps' | 'branches' | 'files' | 'graph'>) => [wf.instructions, ...wf.steps.map((s) => s.instructions), ...wf.branches.map((b) => b.instructions), wf.graph, ...wf.files.filter((f) => !isGlob(f) || /\[[^\]]{2,40}\]/.test(f))];

/** The [Variables] a workflow asks for at apply time (first appearance order, no duplicates). */
export function variablesOf(wf: Pick<Workflow, 'instructions' | 'steps' | 'branches' | 'files' | 'graph'>): string[] {
  return [...new Set(texts(wf).flatMap((t) => placeholders(t)))];
}

/** A copy with every [Variable] filled (unfilled ones stay as written, so they show in the preview). */
export function fillWorkflow(wf: Workflow, vars: Record<string, string>): Workflow {
  const f = (s: string) => fillPlaceholders(s, vars);
  return { ...wf, instructions: f(wf.instructions), steps: wf.steps.map((s) => ({ ...s, instructions: f(s.instructions), title: f(s.title) })), branches: wf.branches.map((b) => ({ ...b, instructions: f(b.instructions) })), files: wf.files.map(f), graph: f(wf.graph) };
}

/* ───────────── stacks and branches ───────────── */

/** Stack labels of a project (frameworks and ecosystems), for branch choice. */
export function stacksOf(p: XProject | null): string[] {
  if (!p) return [];
  try {
    return [...new Set([...detectFrameworks(p.files), ...detectMore(p.files)])];
  } catch {
    return [];
  }
}

/** The branch that applies to these stacks (case-insensitive substring either way), or null for the main prompt. */
export function pickBranch(wf: Pick<Workflow, 'branches'>, stacks: string[]) {
  const low = stacks.map((s) => s.toLowerCase());
  return wf.branches.find((b) => { const k = b.stack.trim().toLowerCase(); return !!k && low.some((s) => s.includes(k) || k.includes(s)); }) || null;
}

/* ───────────── files: paths, folders, globs, graph queries ───────────── */

export interface Resolved {
  matched: string[];
  /** Explicit paths that are not in the project, and folders / globs that match nothing. */
  missing: string[];
}

/** Matched files and the entries that found nothing. */
export function resolveFiles(paths: string[], entries: string[]): Resolved {
  const matched = matchFiles(paths, { files: entries });
  const missing = entries.filter((e) => matchFiles(paths, { files: [e] }).length === 0);
  return { matched, missing };
}

export const GRAPH_QUERIES = ['callers of', 'callees of', 'tests of', 'importers of', 'imports of', 'related to'] as const;
const GQ = /^\s*(callers|callees|tests|importers|imports|related)\s+(?:of|to)\s+(.+?)\s*$/i;

/** Parses a graph query; null when it is not one of GRAPH_QUERIES. */
export function parseGraphQuery(q: string): { kind: string; target: string } | null {
  const m = GQ.exec(String(q || ''));
  return m ? { kind: m[1].toLowerCase(), target: m[2].replace(/^@/, '') } : null;
}

/**
 * Files an OpenDevv-Graph query selects in a project: callers / callees of a function, tests of a file or function,
 * importers / imports of a file, files related to a file (tests, imports, calls). `note` explains an empty result.
 */
export async function graphFiles(p: XProject, query: string): Promise<{ files: string[]; note: string }> {
  const q = parseGraphQuery(query);
  if (!q) return { files: [], note: query.trim() ? `Not a graph query. Use one of: ${GRAPH_QUERIES.join(', ')} followed by a name or path.` : '' };
  const g = await ensureGraph(projectWorkspace(p));
  const isFile = g.nodes.has(q.target) && g.nodes.get(q.target)!.kind === 'File';
  const fileByTail = !isFile ? [...g.nodes.values()].find((n) => n.kind === 'File' && (n.id.endsWith('/' + q.target) || n.id === q.target)) : null;
  const file = isFile ? q.target : fileByTail ? fileByTail.id : '';
  // Symbols named like the target (exact, then case-insensitive); for a file, the symbols it defines.
  const symbols = file
    ? (g.out.get(file) || []).filter((e) => e.type === 'DEFINES').map((e) => e.to)
    : [...g.nodes.values()].filter((n) => n.file && (n.name === q.target || n.name.endsWith('.' + q.target))).map((n) => n.id);
  const loose = !file && !symbols.length ? [...g.nodes.values()].filter((n) => n.file && n.name.toLowerCase() === q.target.toLowerCase()).map((n) => n.id) : [];
  const syms = symbols.length ? symbols : loose;
  if (!file && !syms.length) return { files: [], note: `“${q.target}” is not a file or a function name in ${p.name}.` };
  const out = new Set<string>();
  const fileOf = (id: string) => { const n = g.nodes.get(id); return n ? n.file || (n.kind === 'File' ? n.id : '') : ''; };
  if (q.kind === 'callers') for (const s of syms) for (const e of g.inc.get(s) || []) if (e.type === 'CALLS' && e.confidence >= 0.35) out.add(fileOf(e.from));
  if (q.kind === 'callees') for (const s of syms) for (const e of g.out.get(s) || []) if (e.type === 'CALLS' && e.confidence >= 0.35) out.add(fileOf(e.to));
  if (q.kind === 'tests') {
    const targets = file ? [file, ...syms] : syms;
    for (const t of targets) for (const e of g.inc.get(t) || []) if (e.type === 'TESTS') out.add(fileOf(e.from));
    for (const s of syms) out.add(fileOf(s));
  }
  if (q.kind === 'importers' || q.kind === 'imports') {
    const f = file || fileOf(syms[0]);
    for (const e of (q.kind === 'importers' ? g.inc.get(f) : g.out.get(f)) || []) if (e.type === 'IMPORTS') out.add(q.kind === 'importers' ? e.from : e.to);
  }
  if (q.kind === 'related') {
    const f = file || fileOf(syms[0]);
    out.add(f);
    for (const r of await relatedFiles(p, [f], 12)) out.add(r.path);
  }
  out.delete('');
  const files = [...out].filter((x) => g.nodes.has(x)).sort();
  return { files, note: files.length ? '' : `No ${q.kind} found for “${q.target}”.` };
}

/* ───────────── the apply plan (preview) ───────────── */

export interface PlanStep {
  title: string;
  text: string;
  branch: string;
}

export interface ApplyPlan {
  steps: PlanStep[];
  files: string[];
  missing: string[];
  graphFiles: string[];
  graphNote: string;
  tokens: number;
  unfilled: string[];
  stacks: string[];
}

/** What Apply will do for a project: filled prompts per step (branch by stack), files, missing paths and tokens. */
export async function planApply(wf: Workflow, p: XProject | null, vars: Record<string, string>): Promise<ApplyPlan> {
  const w = fillWorkflow(wf, vars);
  const stacks = stacksOf(p);
  const br = pickBranch(w, stacks);
  const paths = p ? p.files.map((f) => f.path) : [];
  const r = resolveFiles(paths, w.files);
  let gq = { files: [] as string[], note: '' };
  if (p && w.graph.trim()) {
    try {
      gq = await graphFiles(p, w.graph);
    } catch (e) {
      gq = { files: [], note: 'OpenDevv-Graph could not index this project: ' + String((e as Error).message || e) };
    }
  }
  const files = [...new Set([...r.matched, ...gq.files])];
  const bytes = p ? p.files.filter((f) => files.includes(f.path)).reduce((n, f) => n + f.tokens, 0) : 0;
  const steps: PlanStep[] = [{ title: wf.steps.length ? 'Step 1' : 'Prompt', text: br ? br.instructions : w.instructions, branch: br ? br.stack : '' }, ...w.steps.map((s, i) => ({ title: s.title || `Step ${i + 2}`, text: s.instructions, branch: '' }))];
  return { steps, files, missing: r.missing, graphFiles: gq.files, graphNote: gq.note, tokens: bytes + estimateTokens(steps[0].text), unfilled: variablesOf(w), stacks };
}

/** Tokens a workflow would put in a prompt for a project (files it matches + the main instructions). */
export function estimateFor(wf: Pick<Workflow, 'files' | 'instructions'>, p: XProject | null): number {
  if (!p) return estimateTokens(wf.instructions);
  const set = new Set(matchFiles(p.files.map((f) => f.path), wf));
  return p.files.filter((f) => set.has(f.path)).reduce((n, f) => n + f.tokens, 0) + estimateTokens(wf.instructions);
}

/* ───────────── sharing ───────────── */

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))));

/** The shareable part of a workflow (no usage, runs or versions). */
const shareable = (w: Workflow) => ({ name: w.name, category: w.category, description: w.description, instructions: w.instructions, files: w.files, decorators: w.decorators, format: w.format, tags: w.tags, steps: w.steps, branches: w.branches, graph: w.graph, notes: w.notes, author: w.author, automation: w.automation, budget: w.budget });

/** `#wf=…` link payload (base64url JSON). */
export const encodeShare = (w: Workflow): string => b64url(JSON.stringify(shareable(w)));

/** The workflow in a share payload or a full URL with `#wf=`; null when it is not one. */
export function decodeShare(s: string): Workflow | null {
  try {
    const m = /(?:^|[#&?])wf=([\w-]+)/.exec(s);
    const raw = JSON.parse(unb64url(m ? m[1] : s.trim()));
    const w = normalizeWorkflow({ ...raw, id: uid(), uses: 0, lastUsed: null, runs: [], versions: [] });
    return w;
  } catch {
    return null;
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'workflow';

/** A Markdown playbook a team can read without OpenDevv: purpose, variables, files, steps, notes. */
export function toPlaybook(w: Workflow): string {
  const vars = variablesOf(w);
  const lines = [`# ${w.name}`, '', `${w.category}${w.tags.length ? ' · ' + w.tags.map((t) => '#' + t).join(' ') : ''}${w.author ? ' · by ' + w.author : ''}`, ''];
  if (w.description) lines.push(w.description, '');
  if (vars.length) lines.push('## Fill in', '', ...vars.map((v) => `- **${v}**`), '');
  if (w.files.length || w.graph) lines.push('## Files', '', ...w.files.map((f) => `- \`${f}\``), ...(w.graph ? [`- OpenDevv-Graph: ${w.graph}`] : []), '');
  lines.push('## Steps', '', `### 1. ${w.steps.length ? 'Main prompt' : 'Prompt'}`, '', '```text', w.instructions, '```', '');
  w.steps.forEach((s, i) => lines.push(`### ${i + 2}. ${s.title || 'Step ' + (i + 2)}`, '', '```text', s.instructions, '```', ''));
  if (w.branches.length) lines.push('## By stack', '', ...w.branches.flatMap((b) => [`### ${b.stack}`, '', '```text', b.instructions, '```', '']));
  lines.push('## Settings', '', `- Output format: ${w.format}`, `- Reasoning styles: ${w.decorators.join(', ') || 'none'}`, `- Automation: ${w.automation}`, '');
  if (w.notes) lines.push('## Notes', '', w.notes, '');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * A Claude Code custom slash command (`.claude/commands/<name>.md`): front matter with a description and an argument
 * hint, the prompt with [Variables] turned into $1, $2 … and @file references for explicit paths.
 */
export function toClaudeCommand(w: Workflow): { name: string; text: string } {
  const vars = variablesOf(w);
  const sub = (s: string) => vars.reduce((t, v, i) => t.split(`[${v}]`).join(`$${i + 1}`), s);
  const refs = w.files.filter((f) => !isGlob(f) && !f.endsWith('/')).map((f) => '@' + f);
  const body = [sub(w.instructions), ...w.steps.map((s, i) => `\n## ${s.title || 'Then ' + (i + 2)}\n\n${sub(s.instructions)}`)].join('\n');
  const front = ['---', `description: ${(w.description || w.name).replace(/\n/g, ' ').slice(0, 160)}`, ...(vars.length ? [`argument-hint: ${vars.map((v) => `[${v}]`).join(' ')}`] : []), '---', ''];
  return { name: `${slug(w.name)}.md`, text: [...front, body, ...(refs.length ? ['', 'Files: ' + refs.join(' ')] : []), ''].join('\n') };
}

/* ───────────── sources: Amplify, Prompt Lab, history ───────────── */

interface CopyRecord { project: string; instructions: string; files: string[]; decorators: string[]; format: string; tokens: number }

/** Amplify's copies, newest first (only well-formed entries). */
export function amplifyCopies(): HistoryEntry<CopyRecord>[] {
  return loadHistory<CopyRecord>('amplify').filter((h) => h && h.data && typeof h.data.instructions === 'string' && Array.isArray(h.data.files));
}

/** A workflow draft from Amplify's most recent copy (instructions, files, styles, format); null when there is none. */
export function fromAmplify(): Partial<Workflow> | null {
  const h = amplifyCopies()[0];
  if (!h) return null;
  const d = h.data;
  return { name: (d.instructions.trim().split('\n')[0] || 'Amplify setup').slice(0, 60), instructions: d.instructions, files: d.files, decorators: d.decorators || [], format: (d.format || 'xml') as Workflow['format'], description: `From Amplify Prompt (${d.files.length} files, ${new Date(h.at).toLocaleDateString()})` };
}

/** Prompt Lab category → workflow category. */
const LAB_CAT: Record<string, string> = { Coding: 'Feature', Debugging: 'Bug fix', Review: 'Review', Testing: 'Testing', Docs: 'Docs', Architecture: 'Analysis', Data: 'Migration', DevOps: 'Deployment', Product: 'Feature', Writing: 'Docs' };

/** A workflow draft from a Prompt Lab prompt (its [placeholders] become workflow variables). */
export function fromPrompt(p: SavedPrompt): Partial<Workflow> {
  return { name: p.title.slice(0, 80), instructions: p.body, category: normalCategory(LAB_CAT[p.category] || p.category), tags: p.tags.slice(0, 6), description: `From Prompt Lab (${p.category})` };
}

/**
 * Setups copied in Amplify at least twice (same file set, or same first instruction line) that no workflow covers yet,
 * most repeated first.
 */
export function suggestFromHistory(list: Workflow[], copies = amplifyCopies()): { key: string; name: string; count: number; draft: Partial<Workflow> }[] {
  const groups = new Map<string, { n: number; rec: CopyRecord; at: number }>();
  for (const h of copies) {
    const d = h.data;
    const k = d.files.length ? 'f:' + d.files.slice().sort().join('|') : 'i:' + d.instructions.trim().split('\n')[0].toLowerCase();
    const g = groups.get(k);
    if (g) g.n++;
    else groups.set(k, { n: 1, rec: d, at: h.at });
  }
  const covered = (r: CopyRecord) => list.some((w) => (r.files.length && w.files.slice().sort().join('|') === r.files.slice().sort().join('|')) || w.instructions.trim() === r.instructions.trim());
  return [...groups.entries()].filter(([, g]) => g.n >= 2 && !covered(g.rec)).sort((a, b) => b[1].n - a[1].n).slice(0, 4).map(([k, g]) => ({ key: k, name: (g.rec.instructions.trim().split('\n')[0] || `${g.rec.files.length} files`).slice(0, 60), count: g.n, draft: { name: (g.rec.instructions.trim().split('\n')[0] || 'Repeated setup').slice(0, 60), instructions: g.rec.instructions || 'Describe the task.', files: g.rec.files, decorators: g.rec.decorators || [], format: (g.rec.format || 'xml') as Workflow['format'], description: `Copied ${g.n} times in Amplify Prompt` } }));
}

/* ───────────── checks: stale paths, fuzzy fixes ───────────── */

/** Explicit paths and folders of a workflow that the project does not have (globs and variables are not checked). */
export function stalePaths(w: Pick<Workflow, 'files'>, paths: string[]): string[] {
  return w.files.filter((f) => !isGlob(f) && !/\[[^\]]{2,40}\]/.test(f) && matchFiles(paths, { files: [f] }).length === 0);
}

const lev = (a: string, b: string) => {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
};

/** The closest existing path for a stale one: same file name first (moved files), then the smallest edit distance. */
export function fuzzyFix(stale: string, paths: string[]): string | null {
  const dir = stale.endsWith('/');
  const base = (p: string) => p.replace(/\/$/, '').split('/').pop() || '';
  const pool = dir ? [...new Set(paths.flatMap((p) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/') + '/')))] : paths;
  const same = pool.filter((p) => base(p).toLowerCase() === base(stale).toLowerCase());
  if (same.length) return same.sort((a, b) => lev(a, stale) - lev(b, stale))[0];
  let best: string | null = null;
  let bestD = Infinity;
  for (const p of pool) {
    const d = lev(p, stale);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best && bestD <= Math.max(3, Math.round(stale.length * 0.35)) ? best : null;
}

/* ───────────── import: validation, merge or replace ───────────── */

export interface ImportCheck {
  items: Workflow[];
  errors: string[];
  /** 'bundle' for a team bundle (with team / author), else 'list'. */
  kind: 'bundle' | 'list';
  team: string;
  author: string;
}

/** Reads an export with readable errors per item ("Item 3: no instructions"); never throws. */
export function validateImport(text: string): ImportCheck {
  const out: ImportCheck = { items: [], errors: [], kind: 'list', team: '', author: '' };
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (e) {
    out.errors.push(`The file is not JSON (${String((e as Error).message || e).replace(/^JSON\.parse: /, '')}).`);
    return out;
  }
  const items: unknown[] | null = Array.isArray(data) ? data : data && Array.isArray(data.workflows) ? data.workflows : null;
  if (!items) {
    out.errors.push(data && data.kind === 'opendevv.prompts' ? 'This is a Prompt Lab export. Import it in Prompt Lab.' : 'No "workflows" list in the file. Export from the Workflows page or OpenDevv.');
    return out;
  }
  const field = (v: unknown) => typeof v === 'string' ? v : '';
  if (data && data.kind === 'opendevv.workflows.bundle') {
    out.kind = 'bundle';
    out.team = field(data.team);
    out.author = field(data.author);
  }
  const now = Date.now();
  items.forEach((x, i) => {
    const o = (x || {}) as Record<string, unknown>;
    const name = field(o.name || o.title).trim();
    const instr = field(o.instructions ?? o.prompt ?? o.customInstructions).trim();
    if (!x || typeof x !== 'object') return out.errors.push(`Item ${i + 1}: not an object.`);
    if (!name) return out.errors.push(`Item ${i + 1}: no name.`);
    if (!instr) return out.errors.push(`Item ${i + 1} (“${name}”): no instructions.`);
    if (o.files != null && !Array.isArray(o.files)) return out.errors.push(`Item ${i + 1} (“${name}”): "files" should be a list of paths.`);
    const w = normalizeWorkflow(x, now);
    if (w) out.items.push(out.kind === 'bundle' && !w.author ? { ...w, author: out.author } : w);
  });
  if (!items.length) out.errors.push('The file has no workflows.');
  return out;
}

/** Merge (by id, imported copies win) or replace the whole list. */
export function applyImport(list: Workflow[], items: Workflow[], mode: 'merge' | 'replace'): Workflow[] {
  if (mode === 'replace') return items.slice();
  const byId = new Map(list.map((w) => [w.id, w]));
  items.forEach((w) => byId.set(w.id, w));
  return [...byId.values()];
}

/* ───────────── list helpers ───────────── */

/** Text split around the query's matches, for highlighting in cards. */
export function highlight(text: string, q: string): { key: string; text: string; hit: boolean }[] {
  const s = String(text || '');
  const needle = q.trim().toLowerCase();
  if (!needle) return [{ key: '0', text: s, hit: false }];
  const out: { key: string; text: string; hit: boolean }[] = [];
  const low = s.toLowerCase();
  let i = 0;
  let k = 0;
  while (i < s.length) {
    const j = low.indexOf(needle, i);
    if (j < 0) {
      out.push({ key: String(k++), text: s.slice(i), hit: false });
      break;
    }
    if (j > i) out.push({ key: String(k++), text: s.slice(i, j), hit: false });
    out.push({ key: String(k++), text: s.slice(j, j + needle.length), hit: true });
    i = j + needle.length;
  }
  return out;
}

/** Existing tags that start with (then contain) the typed prefix, most used first, without the ones already set. */
export function tagSuggestions(list: Workflow[], prefix: string, have: string[] = [], max = 6): string[] {
  const count = new Map<string, number>();
  list.forEach((w) => w.tags.forEach((t) => count.set(t, (count.get(t) || 0) + 1)));
  const p = prefix.trim().toLowerCase();
  const all = [...count.entries()].filter(([t]) => !have.includes(t)).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return [...all.filter((t) => t.startsWith(p)), ...all.filter((t) => !t.startsWith(p) && p && t.includes(p))].slice(0, max);
}

/** Applies per week (Monday start) for the last `weeks` weeks, oldest first, from the runs of every workflow. */
export function weeklyApplies(list: Workflow[], weeks = 8, now = Date.now()): { key: string; label: string; count: number }[] {
  const day = 86400_000;
  const d = new Date(now);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const out = Array.from({ length: weeks }, (_, i) => { const start = monday - (weeks - 1 - i) * 7 * day; return { key: String(start), label: new Date(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), count: 0, start }; });
  for (const w of list) for (const r of w.runs) { const b = out.find((x) => r.at >= x.start && r.at < x.start + 7 * day); if (b) b.count++; }
  return out.map(({ key, label, count }) => ({ key, label, count }));
}

/** Workflows whose schedule is due (daily: not applied today; weekly: not applied in 7 days). */
export function dueWorkflows(list: Workflow[], now = Date.now()): Workflow[] {
  return list.filter((w) => { const s = w.trigger.schedule; if (!s) return false; const last = w.lastUsed || 0; return s === 'daily' ? new Date(last).toDateString() !== new Date(now).toDateString() : now - last >= 7 * 86400_000; });
}

/** Workflows that offer themselves when a project opens (project pattern empty = any project). */
export function onOpenWorkflows(list: Workflow[], projectName: string): Workflow[] {
  const n = projectName.toLowerCase();
  return list.filter((w) => w.trigger.onOpen && (!w.trigger.project.trim() || n.includes(w.trigger.project.trim().toLowerCase())));
}

/** A blank step for the builder. */
export const newStep = (n: number): WorkflowStep => ({ id: uid(), title: `Step ${n}`, instructions: '' });

export { slug };
