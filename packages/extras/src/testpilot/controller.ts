/**
 * extras/testpilot/controller.ts
 *
 * TestPilotController: TestPilot AI's state and actions. The flow follows OpenDevv's TestPilot Studio (select files,
 * choose agents, generate, review results), rebuilt module-first:
 *   1. Project: sample, folder, picked files or the OpenDevv sandbox. It is analysed locally (gaps.ts) and its stack
 *      detected (detect.ts). Optionally a coverage report is imported for measured coverage (coverage.ts).
 *   2. Module: any folder. Its untested units are pre-selected by priority; every unit can be toggled.
 *   3. Flight plan: test type, framework, specialists, options, where the files go, an optional focus.
 *   4. Generate: the answer streams in and is split into plan, files and notes as it arrives (output.ts); the robot of
 *      the specialist writing the current file animates.
 *   5. Review: the tests are checked locally (quality.ts). Refine with an instruction, cover the missed targets, or
 *      finish files that were cut off.
 *   6. Save: .zip, write into a folder, add to the sandbox, add to this session (recounts the gaps), or hand off to
 *      AI Coding to run them.
 * Generation, revisions and restoring runs live in runner.ts; runs are kept in history (12). Model calls use
 * OpenDevv's connection (test mode, API key or subscription).
 */
import { langOf } from '../../../workspaces/src/paths';
import { ProjectState } from '../project';
import { sortFiles, type XFile, type XProject } from '../files';
import { estimateTokens } from '../tokens';
import { copyText, loadHistory, loadPrefs, savePrefs, sendToAICoding, type HistoryEntry } from '../state';
import { downloadBlob, slug } from '../exporters';
import { zipFiles } from '../zip';
import { DEFAULT_OPTIONS, frameworkById, testTypeById } from './catalog';
import { detectStack, frameworkFor, testPathFor } from './detect';
import { analyzeProject } from './gaps';
import { parseCoverage } from './coverage';
import { buildRequest, type FilePlan, type ModelRequest } from './prompt';
import { renderResult } from './output';
import { FEATURE, finishMissing, generate, isRun, restore, revise } from './runner';
import { addToSandbox, writeToFolder, type SaveStatus } from './save';
import type { AgentId, Analysis, CoverageReport, FrameworkId, GenResult, Module, Options, Quality, Run, Stack, TestTypeId, Unit } from './types';

/** Units pre-selected when a module is picked; more can be added by hand. */
const DEFAULT_TARGETS = 14;
const TIMELINE_KEY = 'opendevv.extras.testpilot.timeline';

export interface Prefs {
  type: TestTypeId;
  framework: FrameworkId | 'auto';
  /** Specialists per test type, when the user changed OpenDevv's recommendation. */
  agents: Partial<Record<TestTypeId, AgentId[]>>;
  options: Options;
  overwrite: boolean;
  showTested: boolean;
}
const DEFAULT_PREFS: Prefs = { type: 'unit', framework: 'auto', agents: {}, options: DEFAULT_OPTIONS, overwrite: false, showTested: false };

const errText = (e: unknown) => String((e && (e as Error).message) || e);

export class TestPilotController {
  readonly proj: ProjectState;
  readonly coverageRef: { current: HTMLInputElement | null };
  prefs: Prefs;
  analysis: Analysis | null = null;
  stack: Stack | null = null;
  coverage: CoverageReport | null = null;
  units = new Map<string, Unit>();
  moduleId = '';
  moduleFilter = '';
  /** How the module picker on the blue band is laid out: a table (default) or cards. Remembered in this browser. */
  moduleView: 'table' | 'cards' = (() => {
    try {
      return localStorage.getItem('testpilot.moduleView') === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  })();
  selected = new Set<string>();
  focus = '';
  costLimit = '';
  refineText = '';
  // A run in progress or the last one finished.
  run: Run | null = null;
  result: GenResult | null = null;
  quality: Quality | null = null;
  planned: string[] = [];
  /** The last answer as received (shown as is when it does not follow the file format). */
  raw = '';
  activeFile = '';
  activeAgent: AgentId | '' = '';
  hoverAgent = '';
  busy: '' | 'generate' | 'revise' | 'save' = '';
  status = '';
  error = '';
  notConnected = false;
  flashText = '';
  saveReport: SaveStatus[] = [];
  history: HistoryEntry<Run>[] = loadHistory<Run>(FEATURE).filter(isRun);
  /** Used by runner.ts: the request of the current run (for follow-up turns), its planned files, whether the code
   *  view follows the file being written, and the abort switch of the call in flight. */
  lastRequest: ModelRequest | null = null;
  runPlans: FilePlan[] = [];
  followWriting = true;
  abort: AbortController | null = null;
  private seen: XProject | null = null;
  private cache: { key: string; plans: FilePlan[]; req: ModelRequest | null } | null = null;
  private lastPaint = 0;
  private paintTimer: ReturnType<typeof setTimeout> | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private changed: () => void, React: { createRef: () => { current: any } }) {
    this.prefs = loadPrefs(FEATURE, DEFAULT_PREFS);
    this.prefs.options = { ...DEFAULT_OPTIONS, ...this.prefs.options };
    this.coverageRef = React.createRef();
    this.proj = new ProjectState(() => this.onProject(), React);
    this.proj.load('sample');
  }

  dispose(): void {
    if (this.abort) this.abort.abort();
    if (this.paintTimer) clearTimeout(this.paintTimer);
    if (this.flashTimer) clearTimeout(this.flashTimer);
  }

  changedNow(): void { this.changed(); }

  /** Switches the module picker between the table and the cards, and remembers the choice. */
  setModuleView(v: 'table' | 'cards'): void {
    this.moduleView = v;
    try {
      localStorage.setItem('testpilot.moduleView', v);
    } catch {
      /* storage unavailable: the choice lasts for this page */
    }
    this.changed();
  }

  /** Re-renders at most every 90 ms while an answer streams in; the final state always paints. */
  paint(): void {
    const now = performance.now();
    if (now - this.lastPaint >= 90) { this.lastPaint = now; this.changed(); return; }
    if (!this.paintTimer) this.paintTimer = setTimeout(() => { this.paintTimer = null; this.lastPaint = performance.now(); this.changed(); }, 90);
  }

  flash(text: string): void {
    this.flashText = text;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { this.flashText = ''; this.changed(); }, 3200);
    this.changed();
  }

  savePrefs(): void { savePrefs(FEATURE, this.prefs); this.changed(); }

  /* ───────────── project, analysis, modules ───────────── */

  private onProject(): void {
    const p = this.proj.project;
    if (p && p !== this.seen) {
      this.seen = p;
      this.coverage = null;
      this.analyze(true);
    }
    this.changed();
  }

  /** Re-runs the gap analysis. `pickModule` chooses the most valuable module and its default targets. */
  analyze(pickModule: boolean): void {
    const p = this.proj.project;
    if (!p) return;
    this.stack = detectStack(p.files);
    this.analysis = analyzeProject(p.files, this.coverage);
    this.units = new Map(this.analysis.files.flatMap((f) => f.units.map((u) => [u.id, u] as [string, Unit])));
    if (pickModule || !this.analysis.modules.some((m) => m.id === this.moduleId)) this.selectModule(this.bestModule(), false);
    else this.selected = new Set([...this.selected].filter((id) => this.units.has(id)));
    this.cache = null;
  }

  /** The module with the most untested, high-priority units per file (focused folders win over big parents). */
  private bestModule(): string {
    const mods = (this.analysis ? this.analysis.modules : []).filter((m) => m.id !== '' && m.units > m.tested);
    if (!mods.length) return '';
    const score = (m: Module) => (m.high * 3 + (m.units - m.tested)) / Math.sqrt(m.files.length) + m.id.split('/').length * 0.01;
    return mods.reduce((a, b) => (score(b) > score(a) ? b : a)).id;
  }

  module(): Module | undefined {
    return this.analysis ? this.analysis.modules.find((m) => m.id === this.moduleId) : undefined;
  }

  moduleLabel(id = this.moduleId): string {
    return id === '' ? 'Whole project' : id === '.' ? 'Root files' : id;
  }

  /** Units of the current module, highest priority first. */
  moduleUnits(): Unit[] {
    const m = this.module();
    if (!m || !this.analysis) return [];
    const a = this.analysis;
    return m.files.flatMap((p) => (a.byPath.get(p) || { units: [] as Unit[] }).units).sort((x, y) => y.priority - x.priority);
  }

  selectModule(id: string, notify = true): void {
    this.moduleId = id;
    const units = this.moduleUnits();
    const untested = units.filter((u) => !u.tested);
    this.selected = new Set((untested.length ? untested : units).slice(0, DEFAULT_TARGETS).map((u) => u.id));
    this.cache = null;
    if (notify) this.changed();
  }

  toggleUnit(id: string): void {
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.add(id);
    this.changed();
  }

  /** Selects every unit of a file, or clears them when all were selected. */
  toggleFile(path: string): void {
    const g = this.analysis && this.analysis.byPath.get(path);
    if (!g) return;
    const all = g.units.every((u) => this.selected.has(u.id));
    for (const u of g.units) if (all) this.selected.delete(u.id); else this.selected.add(u.id);
    this.changed();
  }

  /** "Generate for this file": only this file's untested units (or all of them when everything is tested). */
  focusFile(path: string): void {
    const g = this.analysis && this.analysis.byPath.get(path);
    if (!g) return;
    const untested = g.units.filter((u) => !u.tested);
    this.selected = new Set((untested.length ? untested : g.units).map((u) => u.id));
    this.changed();
    this.scrollTo('tp-plan');
  }

  selectUntested(): void {
    this.selected = new Set(this.moduleUnits().filter((u) => !u.tested).map((u) => u.id));
    this.changed();
  }

  selectNone(): void {
    this.selected = new Set();
    this.changed();
  }

  /** Selected units in project order. */
  targets(): Unit[] {
    return this.analysis ? this.analysis.files.flatMap((f) => f.units.filter((u) => this.selected.has(u.id))) : [];
  }

  /** Share (0..100) of all units with a tested verdict. */
  testedShare(): number {
    const all = [...this.units.values()];
    return all.length ? Math.round((100 * all.filter((u) => u.tested).length) / all.length) : 0;
  }

  scrollTo(id: string): void {
    const el = document.getElementById(id);
    if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 12), behavior: 'smooth' });
  }

  /* ───────────── flight plan ───────────── */

  framework(): FrameworkId {
    if (this.prefs.framework !== 'auto') return this.prefs.framework;
    return this.stack ? frameworkFor(this.prefs.type, this.stack) : 'vitest';
  }

  agents(): AgentId[] {
    return this.prefs.agents[this.prefs.type] || testTypeById(this.prefs.type).agents;
  }

  setType(id: TestTypeId): void {
    this.prefs.type = id;
    this.savePrefs();
  }

  toggleAgent(id: AgentId): void {
    const cur = this.agents();
    const next = cur.includes(id) ? cur.filter((a) => a !== id) : [...cur, id];
    if (!next.length) { this.flash('Keep at least one specialist'); return; }
    this.prefs.agents = { ...this.prefs.agents, [this.prefs.type]: next };
    this.savePrefs();
  }

  toggleOption(id: 'edge' | 'errors' | 'mocks' | 'setup' | 'async' | 'snapshots' | 'property' | 'a11y'): void {
    this.prefs.options = { ...this.prefs.options, [id]: !this.prefs.options[id] };
    this.savePrefs();
  }

  setOption<K extends keyof Options>(key: K, value: Options[K]): void {
    this.prefs.options = { ...this.prefs.options, [key]: value };
    this.savePrefs();
  }

  /** The test files a run would write, one per source file (or one per module for journeys and load). */
  plans(units = this.targets(), copies?: ReadonlyMap<string, string>): FilePlan[] {
    const s = this.stack;
    if (!s || !units.length) return [];
    const type = testTypeById(this.prefs.type);
    const fw = this.framework();
    // A restored plan can reuse its own unchanged output. New runs and
    // locally edited copies must still go through normal collision handling.
    const existing = new Set<string>();
    for (const file of this.proj.project?.files ?? []) {
      if (!copies?.has(file.path) || copies.get(file.path) !== file.text) existing.add(file.path);
    }
    const taken = new Set<string>();
    const m = this.module();
    const base = {
      stack: s, framework: fw, type: type.id, location: this.prefs.options.location, customDir: this.prefs.options.customDir,
      module: m && m.id && m.id !== '.' ? m.label : (this.proj.project ? this.proj.project.name.replace(/\s*\(sample\)$/, '') : 'app'),
      used: (p: string) => existing.has(p) || taken.has(p),
    };
    if (type.perModule || frameworkById(fw).family !== 'unit') {
      const path = testPathFor('', base);
      return [{ path, sources: [...new Set(units.map((u) => u.file))], units }];
    }
    const byFile = new Map<string, Unit[]>();
    for (const u of units) byFile.set(u.file, [...(byFile.get(u.file) || []), u]);
    return [...byFile.entries()].map(([file, us]) => {
      const path = testPathFor(file, base);
      taken.add(path);
      return { path, sources: [file], units: us };
    });
  }

  /** Plans and the model request for the current choices (cached until something changes). */
  preview(): { plans: FilePlan[]; req: ModelRequest | null } {
    const key = JSON.stringify([[...this.selected].sort(), this.prefs, this.focus, this.seen ? this.seen.files.length : 0, this.coverage ? this.coverage.name : '']);
    if (this.cache && this.cache.key === key) return this.cache;
    const plans = this.plans();
    this.cache = { key, plans, req: this.requestFor(plans) };
    return this.cache;
  }

  /* ───────────── generate, revise, stop (runner.ts) ───────────── */

  /** The model request for some of the planned files (the runner writes them in batches). */
  requestFor(plans: FilePlan[]): ModelRequest | null {
    const p = this.proj.project;
    if (!plans.length || !this.stack || !p || !this.analysis) return null;
    return buildRequest({
      type: this.prefs.type, framework: this.framework(), agents: this.agents(), options: this.prefs.options, stack: this.stack, focus: this.focus,
      module: this.moduleLabel(), plans, files: new Map(p.files.map((f) => [f.path, f])), related: new Map(this.analysis.files.map((g) => [g.path, g.related])),
    });
  }

  generate(): Promise<void> { return generate(this); }
  revise(kind: 'refine' | 'missed' | 'missing'): Promise<void> { return kind === 'missing' ? finishMissing(this) : revise(this, kind); }
  restore(e: HistoryEntry<Run>): void { restore(this, e); }
  stop(): void { if (this.abort) this.abort.abort(); }

  /* ───────────── coverage reports ───────────── */

  openCoverage(): void {
    if (this.coverageRef.current) this.coverageRef.current.click();
  }

  onCoverageInput = async (ev: Event): Promise<void> => {
    const input = ev.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (!file || !this.proj.project) return;
    try {
      this.coverage = parseCoverage(file.name, await file.text(), this.proj.project.files.map((f) => f.path));
      this.analyze(false);
      this.recordTimeline(this.coverage.total);
      this.flash(`${file.name}: ${this.coverage.total}% of lines across ${this.coverage.files.size} files${this.coverage.unmatched ? ` (${this.coverage.unmatched} not in this project)` : ''}`);
    } catch (e) {
      this.error = errText(e);
    } finally {
      input.value = '';
      this.changed();
    }
  };

  clearCoverage(): void {
    this.coverage = null;
    this.analyze(false);
    this.changed();
  }

  /** Coverage of the current project over time (one point per imported report). */
  timeline(): { at: number; pct: number }[] {
    try {
      const all = JSON.parse(localStorage.getItem(TIMELINE_KEY) || '{}');
      return (all[(this.proj.project && this.proj.project.name) || ''] || []) as { at: number; pct: number }[];
    } catch {
      return [];
    }
  }

  private recordTimeline(pct: number): void {
    try {
      const all = JSON.parse(localStorage.getItem(TIMELINE_KEY) || '{}');
      const key = (this.proj.project && this.proj.project.name) || '';
      all[key] = [...(all[key] || []), { at: Date.now(), pct }].slice(-12);
      localStorage.setItem(TIMELINE_KEY, JSON.stringify(all));
    } catch {
      /* storage full or blocked: the timeline is optional */
    }
  }

  /* ───────────── saving and hand-off ───────────── */

  outFiles(): { path: string; text: string }[] {
    return (this.result ? this.result.files : []).filter((f) => f.code.trim()).map((f) => ({ path: f.path, text: f.code.replace(/\n*$/, '\n') }));
  }

  runCommand(): string {
    const files = this.outFiles().map((f) => f.path);
    return files.length ? frameworkById(this.run ? this.run.framework : this.framework()).run(files) : '';
  }

  downloadZip(): void {
    const files = this.outFiles();
    if (!files.length) return;
    downloadBlob(`${slug((this.proj.project ? this.proj.project.name : 'project').replace(/\s*\(sample\)$/, ''))}-${this.prefs.type}-tests.zip`, zipFiles(files));
    this.flash(`${files.length} file${files.length > 1 ? 's' : ''} in a .zip`);
  }

  async writeFolder(): Promise<void> {
    const files = this.outFiles();
    if (!files.length || this.busy) return;
    this.busy = 'save';
    this.error = '';
    this.changed();
    try {
      const r = await writeToFolder(files, this.prefs.overwrite);
      this.saveReport = r.statuses;
      const written = r.statuses.filter((s) => s.status === 'written').map((s) => s.path);
      if (written.length) this.addToSession(written, false);
      this.flash(`${written.length} of ${files.length} written to ${r.folder}`);
    } catch (e) {
      if (!/abort/i.test(errText(e))) this.error = errText(e);
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  async sandbox(): Promise<void> {
    const files = this.outFiles();
    if (!files.length || this.busy) return;
    this.busy = 'save';
    this.error = '';
    this.changed();
    try {
      const r = await addToSandbox(files);
      this.saveReport = r.statuses;
      const written = r.statuses.filter((s) => s.status === 'written').map((s) => s.path);
      if (this.proj.project && this.proj.project.kind === 'sandbox' && written.length) this.addToSession(written, false);
      this.flash(`${written.length} file${written.length === 1 ? '' : 's'} added to ${r.name}`);
    } catch (e) {
      this.error = errText(e);
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  /** Adds the generated files to the project in this tab and recounts the gaps. Nothing is written to disk. */
  addToSession(paths?: string[], announce = true): void {
    const p = this.proj.project;
    if (!p || !this.result) return;
    const before = this.testedShare();
    const map = new Map(p.files.map((f) => [f.path, f] as [string, XFile]));
    for (const f of this.result.files) {
      if (!f.code.trim() || (paths && !paths.includes(f.path))) continue;
      map.set(f.path, { path: f.path, text: f.code, size: f.code.length, tokens: estimateTokens(f.code), lang: langOf(f.path) });
    }
    const next: XProject = { ...p, files: sortFiles([...map.values()]) };
    this.proj.project = next;
    this.seen = next;
    this.analyze(false);
    if (announce) this.flash(`Added to this session · estimated coverage ${before}% → ${this.testedShare()}%`);
    this.changed();
  }

  async copyAll(): Promise<void> {
    if (!this.result) return;
    this.flash((await copyText(renderResult(this.result))) ? 'All files copied as Markdown' : 'The clipboard is blocked; use Download .zip');
  }

  sendToCoding(): void {
    if (!this.result || !this.result.files.length) return;
    const cmd = this.runCommand();
    sendToAICoding(`Add these ${this.result.files.length} test files to the project${cmd ? `, then run \`${cmd}\`` : ''}. If a test fails because the test is wrong, fix the test. If the code is wrong, explain the bug before you change it.\n\n${renderResult(this.result)}`);
  }
}
