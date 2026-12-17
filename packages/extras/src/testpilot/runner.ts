/**
 * extras/testpilot/runner.ts
 *
 * The generation engine behind TestPilotController:
 *   generate()       splits the planned test files into small batches (two files, or one large one, per model call)
 *                    and streams every batch into the same result, so a long suite never runs into a model's output
 *                    limit and the first files appear quickly;
 *   finishMissing()  writes the planned files that are missing or were cut off, in batches as well;
 *   revise()         refines the tests with the user's instruction, or adds tests for targets the first pass missed,
 *                    as a follow-up turn of the same conversation (only changed files come back and are merged);
 *   restore()        reopens a saved run with its settings and selection.
 * Every call goes through askStream() with OpenDevv's connection. The answer is parsed while it streams
 * (output.ts), the robot of the specialist writing the current file animates, and the finished result is checked
 * locally (quality.ts) and saved to history.
 */
import type { ChatMessage } from '../../../protocol/src/domain';
import { resolveSettings } from '../ai';
import { currentProjectModel } from '../projectModel';
import { reserve, type PlannedCall, type Reservation } from './budget';
import { askStream } from '../stream';
import { loadHistory, saveHistory, savePrefs, type HistoryEntry } from '../state';
import { testTypeById } from './catalog';
import { frameworkFor } from './detect';
import { mergeResults, parseOutput, renderResult } from './output';
import { analyzeQuality } from './quality';
import type { FilePlan } from './prompt';
import type { TestPilotController } from './controller';
import type { GenResult, Run, Unit } from './types';

export const FEATURE = 'testpilot.v2';
// Only an in-tab project instance can vouch for its own worker inputs.
// History contains names and relative paths, never persistent folder grants.
const generatedHere = new WeakMap<object, Set<string>>();
export function hasRunSources(c: TestPilotController): boolean {
  const project = c.proj.project;
  return !!(project && c.run && project.name === c.run.project &&
    (project.kind === 'sample' || generatedHere.get(project)?.has(c.run.id)));
}

// A history record with a matching label is enough to show the result, but
// sharing the current folder with a provider requires a separate decision.
function confirmSources(c: TestPilotController): boolean {
  if (hasRunSources(c)) return true;
  const project = c.proj.project;
  if (!project || !c.run || c.run.project !== project.name) return false;
  const accepted = typeof window.confirm === 'function' && window.confirm(
    `This saved run only identifies “${project.name}” by name. Use the open project's matching source files with the saved tests for this model request?`,
  );
  if (!accepted) c.flash('The saved tests are still available. No source files were sent.');
  return accepted;
}

function reviewedPlans(c: TestPilotController): FilePlan[] {
  const planned = new Set(c.planned);
  if (!c.run || !planned.size) return [];
  const copies = new Map<string, string>();
  for (const file of c.result?.files ?? []) {
    if (planned.has(file.path) && file.code) copies.set(file.path, file.code);
  }
  return c.plans(targetsOf(c, c.run), copies).filter((plan) => planned.has(plan.path));
}
const BATCH_FILES = 2;
const BATCH_TOKENS = 14_000;
const EMPTY: GenResult = { plan: '', files: [], notes: '', truncated: false };

const uid = () => Math.random().toString(36).slice(2, 10);
const errText = (e: unknown) => String((e && (e as Error).message) || e);

/** Guards against history entries written by other versions. */
export const isRun = (e: HistoryEntry<Run>): boolean => !!(e && e.data && e.data.result && Array.isArray(e.data.result.files) && Array.isArray(e.data.targets));

/** Output cap per call. The built-in helper returns nothing at all when an answer reaches the cap, so it gets its
 *  ceiling; DeepSeek rejects requests above 8K; others stop on their own long before the cap. */
function outputCap(files: number): number {
  const s = resolveSettings();
  if (s && s.provider === 'builtin') return 32_000;
  if (s && s.provider === 'deepseek') return 8000;
  return Math.min(16_000, 4000 + 3000 * files);
}

/** Groups test files into batches of at most two files and about 14K tokens of source each. */
function batches(c: TestPilotController, plans: FilePlan[]): FilePlan[][] {
  const tokensOf = (path: string) => {
    const f = c.proj.project ? c.proj.project.files.find((x) => x.path === path) : undefined;
    return f ? f.tokens : 0;
  };
  const out: FilePlan[][] = [];
  let cur: FilePlan[] = [];
  let tok = 0;
  for (const p of plans) {
    const t = p.sources.reduce((n, s) => n + tokensOf(s), 0);
    if (cur.length && (cur.length >= BATCH_FILES || tok + t > BATCH_TOKENS)) { out.push(cur); cur = []; tok = 0; }
    cur.push(p);
    tok += t;
  }
  if (cur.length) out.push(cur);
  return out;
}

function targetsOf(c: TestPilotController, run: Run): Unit[] {
  return run.targets.map((id) => c.units.get(id)).filter((u): u is Unit => !!u);
}

/** Keep all destinations on the same reviewed file set. The saved generation
 *  remains a snapshot that can be restored even after dropping the last file. */
export function dropGeneratedFile(c: TestPilotController, path: string): void {
  if (c.busy || !c.result || !c.result.files.some((f) => f.path === path)) return;
  const files = c.result.files.filter((f) => f.path !== path);
  c.result = { ...c.result, files, truncated: files.some((f) => !f.done) };
  if (c.run) c.run.result = c.result;
  c.raw = '';
  c.planned = c.planned.filter((p) => p !== path);
  c.runPlans = c.runPlans.filter((p) => p.path !== path);
  if (c.run) c.run.planned = c.planned;
  c.saveReport = c.saveReport.filter((report) => report.path !== path);
  if (c.activeFile === path) c.activeFile = files[0]?.path || '';
  c.quality = analyzeQuality(c.result, c.run ? targetsOf(c, c.run) : c.targets());
  c.flash(`Dropped ${path} from the result`);
}

/** How many model calls a run of these files takes (shown before generating). */
export const callCount = (c: TestPilotController, plans: FilePlan[]): number => batches(c, plans).length;

function begin(c: TestPilotController, kind: 'generate' | 'revise', status: string): void {
  c.busy = kind;
  c.status = status;
  c.error = '';
  c.notConnected = false;
  c.abort = new AbortController();
  c.changedNow();
}

/** Ends a job: checks the tests locally, saves the run, repaints. */
function finish(c: TestPilotController): void {
  c.busy = '';
  c.status = '';
  c.activeAgent = '';
  c.abort = null;
  c.followWriting = false;
  const run = c.run;
  if (run && c.result) {
    run.result = c.result;
    c.quality = analyzeQuality(c.result, targetsOf(c, run));
    if (c.result.files.length) saveRun(c, run);
  }
  c.changedNow();
}

/** Parses streamed text into the result. `append` (batches) adds plan rows and notes instead of replacing them. */
function applyText(c: TestPilotController, text: string, base: GenResult | null, final: boolean, append: boolean): void {
  c.raw = text;
  const parsed = parseOutput(text, final);
  const fallback = c.run ? c.run.agents[0] : undefined;
  for (const f of parsed.files) if (!f.agent && fallback) f.agent = fallback;
  c.result = base ? mergeResults(base, parsed, append) : parsed;
  const writing = parsed.files.find((f) => !f.done);
  c.activeAgent = !final && writing ? writing.agent : '';
  if (c.followWriting && writing) c.activeFile = writing.path;
  if (!c.result.files.some((f) => f.path === c.activeFile)) c.activeFile = c.result.files.length ? c.result.files[0].path : '';
}

/** One model call streamed into the result. Resolves false when the job should stop (stopped, failed, not connected). */
async function call(c: TestPilotController, request: PlannedCall, reservation: Reservation, base: GenResult | null, append: boolean): Promise<boolean> {
  const run = c.run as Run;
  let text = '';
  try {
    const r = await askStream({
      ...request, ...reservation, signal: (c.abort as AbortController).signal,
      onRetry: (why) => { c.status = why; c.changedNow(); },
      onDelta: (t) => { text = t; applyText(c, t, base, false, append); c.paint(); },
    });
    text = r.text;
    applyText(c, text, base, true, append);
    run.model = r.model;
    run.ms += r.ms;
    if (r.cost != null) run.cost = (run.cost || 0) + r.cost;
    return true;
  } catch (e) {
    if ((e as { notConnected?: boolean }).notConnected) c.notConnected = true;
    else if (!/stopped|abort/i.test(errText(e))) c.error = errText(e);
    if (text) applyText(c, text, base, true, append);
    return false;
  }
}

function authorize(c: TestPilotController, calls: PlannedCall[]): Reservation | null {
  if (!c.costLimit) return {};
  try {
    const route = resolveSettings();
    return reserve(c.costLimit, route?.provider || '', currentProjectModel() || route?.model || '', calls);
  } catch (error) {
    c.error = errText(error);
    c.changedNow();
    return null;
  }
}

/** Freeze all inputs before reserving. Later edits to the selection or focus
 * must not change the cost of a batch that has already been approved. */
function prepare(c: TestPilotController, plans: FilePlan[]) {
  const groups = batches(c, plans);
  const calls: PlannedCall[] = [];
  for (const group of groups) {
    const req = c.requestFor(group);
    if (!req) { c.flash('No files in this project match the saved plan.'); return null; }
    calls.push({ system: req.system, prompt: req.prompt, history: [], maxTokens: outputCap(group.length) });
  }
  const reservation = authorize(c, calls);
  return reservation && { groups, calls, reservation };
}

/** Writes the given test files batch by batch into the current result. */
async function writeBatches(c: TestPilotController, plan: NonNullable<ReturnType<typeof prepare>>, kind: 'generate' | 'revise'): Promise<void> {
  const project = c.proj.project;
  const { groups, calls, reservation } = plan;
  begin(c, kind, '');
  try {
    for (let i = 0; i < groups.length; i++) {
      if (project !== c.proj.project || c.abort?.signal.aborted) break;
      const names = groups[i].map((p) => p.path.slice(p.path.lastIndexOf('/') + 1)).join(' and ');
      c.status = `Writing ${names}${groups.length > 1 ? ` (${i + 1} of ${groups.length})` : ''}…`;
      c.changedNow();
      const base = c.result && (c.result.files.length || c.result.plan) ? c.result : null;
      if (!(await call(c, calls[i], reservation, base, true))) break;
    }
  } finally {
    finish(c);
  }
}

export async function generate(c: TestPilotController): Promise<void> {
  if (c.busy || !c.proj.project) return;
  const { plans, req } = c.preview();
  if (!plans.length || !req) { c.error = 'Pick at least one target first.'; c.changedNow(); return; }
  const plan = prepare(c, plans);
  if (!plan) return;
  c.run = {
    id: uid(), at: Date.now(), project: c.proj.project.name, module: c.moduleId, type: c.prefs.type, framework: c.framework(), agents: c.agents(),
    targets: c.targets().map((u) => u.id), focus: c.focus.trim(), result: EMPTY, model: '', ms: 0, cost: null, revisions: 0,
  };
  const project = c.proj.project;
  const runs = generatedHere.get(project) ?? new Set<string>();
  runs.add(c.run.id);
  generatedHere.set(project, runs);
  c.lastRequest = req;
  c.runPlans = plans;
  c.planned = plans.map((x) => x.path);
  c.run.planned = c.planned;
  c.result = EMPTY;
  c.raw = '';
  c.quality = null;
  c.saveReport = [];
  c.activeFile = '';
  c.followWriting = true;
  setTimeout(() => c.scrollTo('tp-output'), 60);
  await writeBatches(c, plan, 'generate');
}

/** Writes the planned files that are missing or were cut off. */
export async function finishMissing(c: TestPilotController): Promise<void> {
  if (c.busy || !c.run || !c.result) return;
  if (c.run.project !== c.proj.project?.name) return c.flash(`Open ${c.run.project} to finish this run.`);
  const done = new Set(c.result.files.filter((f) => f.done).map((f) => f.path));
  // Restored runs reconstruct their inputs from the project. Never add a
  // dropped file or a newly selected target to the saved plan during recovery.
  const pending = new Set(c.planned.filter((path) => !done.has(path)));
  const plans = (hasRunSources(c) ? c.runPlans : reviewedPlans(c)).filter((p) => pending.has(p.path));
  if (!plans.length || !confirmSources(c)) return;
  const plan = prepare(c, plans);
  if (!plan) return;
  c.result = { ...c.result, files: c.result.files.filter((f) => f.done) };
  c.run.revisions++;
  c.followWriting = true;
  await writeBatches(c, plan, 'revise');
}

/** A follow-up turn: the user's instruction, or tests for the targets the generated files never reference. */
export async function revise(c: TestPilotController, kind: 'refine' | 'missed'): Promise<void> {
  if (c.busy || !c.run || !c.result) return;
  if (c.run.project !== c.proj.project?.name) return c.flash(`Open ${c.run.project} to revise this run.`);
  const missed = (c.quality ? c.quality.missed : []).map((id) => id.slice(id.indexOf('#') + 1));
  const instruction = kind === 'refine' ? c.refineText.trim()
    : missed.length ? `These targets are not exercised by the tests yet: ${missed.join(', ')}. Add tests for them in the files that cover their source files.` : '';
  if (!instruction || !confirmSources(c)) return;
  const req = hasRunSources(c) && c.lastRequest ? c.lastRequest : c.requestFor(reviewedPlans(c));
  if (!req) return c.flash('No files in this project match the saved plan.');
  const prompt = `${instruction}\n\nReturn only the files you add or change, each complete, in the same format (### FILE: <path> · <specialist id>, then one fenced block), followed by an updated ## Notes section. Do not repeat unchanged files.`;
  const history: ChatMessage[] = [{ role: 'user', content: req.prompt }, { role: 'assistant', content: renderResult(c.result) }];
  const request = { system: req.system, prompt, history, maxTokens: outputCap(c.result.files.length) };
  const reservation = authorize(c, [request]);
  if (!reservation) return;
  if (kind === 'refine') c.refineText = '';
  c.followWriting = true;
  const run = c.run;
  begin(c, 'revise', kind === 'refine' ? 'Revising the tests…' : 'Covering the missed targets…');
  try {
    if (await call(c, request, reservation, c.result, false)) run.revisions++;
  } finally {
    finish(c);
  }
}

function saveRun(c: TestPilotController, run: Run): void {
  const rest = loadHistory<Run>(FEATURE).filter((e) => isRun(e) && e.data.id !== run.id);
  const title = `${testTypeById(run.type).label} tests · ${c.moduleLabel(run.module)}`;
  c.history = saveHistory(FEATURE, [{ id: run.id, at: run.at, title, data: JSON.parse(JSON.stringify(run)) as Run }, ...rest].slice(0, 12));
}

/** Reopens a saved run: its type, framework, specialists, module, targets, focus and result. */
export function restore(c: TestPilotController, e: HistoryEntry<Run>): void {
  if (c.busy || !isRun(e)) return;
  const run = e.data;
  const project = c.proj.project;
  const matches = project && run.project === project.name;
  c.prefs.type = run.type;
  c.prefs.framework = c.stack && run.framework === frameworkFor(run.type, c.stack) ? 'auto' : run.framework;
  c.prefs.agents = { ...c.prefs.agents, [run.type]: run.agents };
  savePrefs(FEATURE, c.prefs);
  if (matches) {
    if (c.analysis && c.analysis.modules.some((m) => m.id === run.module)) c.moduleId = run.module;
    c.selected = new Set(run.targets.filter((id) => c.units.has(id)));
  }
  c.focus = run.focus;
  c.run = { ...run };
  c.result = run.result;
  c.raw = '';
  c.error = '';
  c.notConnected = false;
  c.saveReport = [];
  c.planned = Array.isArray(run.planned) ? [...run.planned] : run.result.files.map((f) => f.path);
  c.runPlans = hasRunSources(c) ? reviewedPlans(c) : [];
  c.quality = analyzeQuality(run.result, matches ? targetsOf(c, run) : []);
  c.activeFile = run.result.files.length ? run.result.files[0].path : '';
  c.followWriting = false;
  c.lastRequest = c.requestFor(c.runPlans);
  c.flash(matches ? `Restored: ${e.title}` : `Restored from ${run.project}`);
  setTimeout(() => c.scrollTo('tp-output'), 60);
}
