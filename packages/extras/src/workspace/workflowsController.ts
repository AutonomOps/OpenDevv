/**
 * extras/workspace/workflowsController.ts
 *
 * State and actions behind "Extras - Workflows.dc.html". The template values come from workflowsView.ts.
 *   list        filter by category, tag and search; sort (recent, most applied, A–Z, category); group by category;
 *               select for bulk tag / export / delete (with Undo); 60 cards at a time (500+ workflows stay fast)
 *   wizard      four steps (Basics → Prompt → Files → Review) with validation per field, a draft kept in localStorage,
 *               a confirm when closing with changes; steps and stack branches in a node builder (drag to reorder)
 *   apply       preview (variables, steps, files, missing paths, tokens), one recorded run, hand-off to Amplify
 *               (steps, branches, graph query, automation level), a fly-out animation, Amplify inside the app frame
 *   detail      notes, versions (restore), the last 10 runs (worked? note, re-run, compare two prompts), stale paths
 *               with fuzzy fixes, share link, Markdown playbook, Claude Code command
 *   sources     templates (10), Amplify's last copy, Prompt Lab prompts, suggestions from Amplify's history, share links
 *   storage     import with readable errors (merge or replace), export all / selected / team bundle, migration,
 *               IndexedDB fallback, recovery of a damaged store
 */
import { sampleProject, type XProject } from '../files';
import { ProjectState } from '../project';
import { copyText, downloadText, openTool } from '../state';
import { loadPrompts } from '../library/prompts';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { HANDOFF } from './registry';
import { BROKEN_KEY, TEMPLATES, fromTemplate, loadWorkflows, loadWorkflowsIdb, matchFiles, normalCategory, saveWorkflows, storeInfo, uid, exportWorkflows, isGlob, type Automation, type Schedule, type Workflow, type WorkflowBranch, type WorkflowRun, type WorkflowStep } from './workflows';
import { applyImport, decodeShare, encodeShare, fillWorkflow, fromAmplify, fromPrompt, fuzzyFix, graphFiles, newStep, planApply, slug, stalePaths, toClaudeCommand, toPlaybook, validateImport, variablesOf, type ApplyPlan, type ImportCheck } from './workflowTools';
import { workflowsView } from './workflowsView';

export type SortId = 'recent' | 'popular' | 'name' | 'category';

export interface Wizard {
  id?: string;
  step: 1 | 2 | 3 | 4;
  name: string;
  category: string;
  description: string;
  instructions: string;
  decorators: string[];
  format: Workflow['format'];
  tags: string[];
  tagInput: string;
  steps: WorkflowStep[];
  branches: WorkflowBranch[];
  /** Globs and folders, one per line (explicit files come from the picker). */
  patterns: string;
  graph: string;
  notes: string;
  author: string;
  automation: Automation;
  onOpen: boolean;
  onOpenProject: string;
  schedule: Schedule;
  budget: string;
  /** Fields the user left (validation messages show for these, and for all after Next). */
  touched: Record<string, boolean>;
  dirty: boolean;
  /** The builder node being edited: 'main', a step id or a branch id. */
  node: string;
  dragId: string | null;
  confirmClose: boolean;
  /** Restored from an unsaved draft. */
  restored: boolean;
}

export interface Preview {
  id: string;
  vars: Record<string, string>;
  plan: ApplyPlan | null;
  busy: boolean;
}

export const DRAFT_KEY = 'opendevv.extras.workflows.draft';
const PAGE = 60;
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export class WorkflowsController {
  list: Workflow[] = loadWorkflows();
  search = '';
  cat: string | null = null;
  tag: string | null = null;
  sort: SortId = 'recent';
  group = false;
  shown = PAGE;
  selecting = false;
  picked = new Set<string>();
  bulkTag = '';
  wizard: Wizard | null = null;
  detail: string | null = null;
  /** Runs picked in the detail sheet for Compare (two at most). */
  runPick: string[] = [];
  preview: Preview | null = null;
  importCheck: (ImportCheck & { mode: 'merge' | 'replace' }) | null = null;
  incoming: Workflow | null = null;
  menu: '' | 'templates' | 'lab' | 'export' | 'new' = '';
  labQuery = '';
  exportTeam = '';
  exportAuthor = '';
  flash = '';
  hero: 'idle' | 'running' | 'done' = 'idle';
  flying: string | null = null;
  applying = false;
  graphPreview: { files: string[]; note: string; busy: boolean } | null = null;
  broken = storeInfo.broken;
  where = storeInfo.where;
  narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  private undoState: { list: Workflow[]; label: string } | null = null;
  /** The sample project: the wizard's file step and token estimates use it. */
  readonly sample: XProject = sampleProject();
  readonly proj: ProjectState;
  readonly importRef: { current: HTMLInputElement | null };
  readonly searchRef: { current: HTMLInputElement | null };
  /** Opens another Extras tool (inside the app frame when embedded); the self-test swaps it for a recorder. */
  open: (id: string) => void = openTool;

  constructor(readonly changed: () => void, React: { createRef: () => { current: any } }, readonly embedded = false) {
    this.proj = new ProjectState(() => this.changed(), React, 300);
    this.importRef = React.createRef();
    this.searchRef = React.createRef();
    if (storeInfo.migratedFrom) setTimeout(() => this.toast(`Upgraded ${this.list.length} workflows from the older format`, 3200), 0);
    if (this.where === 'idb') loadWorkflowsIdb().then((l) => { if (l) { this.list = l; this.changed(); } });
    const shared = typeof location !== 'undefined' && /[#&]wf=/.test(location.hash) ? decodeShare(location.hash) : null;
    if (shared) this.incoming = shared;
  }

  /* ───────────── basics ───────────── */

  toast(t: string, ms = 1800, undo: { list: Workflow[]; label: string } | null = null): void {
    this.flash = t;
    this.undoState = undo;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.undoState = null; this.changed(); } }, ms);
  }

  get canUndo(): boolean {
    return !!this.undoState && !!this.flash;
  }

  /** Saves the list (localStorage, IndexedDB when full) and re-renders. */
  persist(list: Workflow[]): void {
    this.list = list;
    this.where = saveWorkflows(list);
    this.changed();
  }

  /** Puts the list back as it was before the last delete (single or bulk). */
  undo(): void {
    const u = this.undoState;
    if (!u) return;
    this.undoState = null;
    this.persist(u.list);
    this.toast('Restored');
  }

  byId(id: string | null): Workflow | undefined {
    return id ? this.list.find((w) => w.id === id) : undefined;
  }

  /** Keyboard: "/" focuses search, "n" starts a new workflow, Esc closes the top layer. Returns true when handled. */
  key(e: { key: string; target: unknown; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): boolean {
    const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable);
    if (e.key === 'Escape') return this.escape();
    if (typing || e.metaKey || e.ctrlKey || e.altKey || this.wizard || this.preview || this.detail) return false;
    if (e.key === '/') { if (this.searchRef.current) this.searchRef.current.focus(); return true; }
    if (e.key === 'n' || e.key === 'N') { this.startWizard(); return true; }
    return false;
  }

  /** Esc: closes the top-most layer; a wizard with changes asks first. */
  escape(): boolean {
    if (this.menu) { this.menu = ''; this.changed(); return true; }
    if (this.wizard) { this.closeWizard(); return true; }
    if (this.preview) { this.preview = null; this.changed(); return true; }
    if (this.importCheck) { this.importCheck = null; this.changed(); return true; }
    if (this.detail) { this.detail = null; this.runPick = []; this.changed(); return true; }
    if (this.selecting) { this.selecting = false; this.picked.clear(); this.changed(); return true; }
    return false;
  }

  /* ───────────── list actions ───────────── */

  remove(id: string): void {
    const w = this.byId(id);
    if (!w) return;
    const before = this.list.slice();
    this.persist(this.list.filter((x) => x.id !== id));
    if (this.detail === id) this.detail = null;
    this.toast(`Deleted “${w.name}”`, 6000, { list: before, label: w.name });
  }

  bulkDelete(): void {
    if (!this.picked.size) return;
    const before = this.list.slice();
    const n = this.picked.size;
    this.persist(this.list.filter((w) => !this.picked.has(w.id)));
    this.picked.clear();
    this.selecting = false;
    this.toast(`Deleted ${n} workflows`, 6000, { list: before, label: `${n} workflows` });
  }

  bulkAddTag(): void {
    const t = this.bulkTag.trim().toLowerCase();
    if (!t || !this.picked.size) return;
    this.persist(this.list.map((w) => (this.picked.has(w.id) && !w.tags.includes(t) ? { ...w, tags: [...w.tags, t] } : w)));
    this.toast(`Tagged ${this.picked.size} workflows #${t}`);
    this.bulkTag = '';
  }

  duplicate(id: string): void {
    const d = this.byId(id);
    if (!d) return;
    const now = Date.now();
    this.persist([{ ...d, id: uid(), name: d.name + ' (copy)', uses: 0, lastUsed: null, createdAt: now, updatedAt: now, runs: [], versions: [] }, ...this.list]);
    this.detail = null;
    this.toast('Duplicated');
  }

  addTemplate(i: number): void {
    const t = TEMPLATES[i];
    if (!t) return;
    const w = fromTemplate(t);
    this.persist([w, ...this.list]);
    this.menu = '';
    this.toast(`Added “${w.name}”`);
  }

  /** Adds the workflow from a share link and clears the hash. */
  acceptIncoming(): void {
    const w = this.incoming;
    if (!w) return;
    this.persist([w, ...this.list]);
    this.incoming = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandboxed */ }
    this.toast(`Added “${w.name}”`);
  }

  /** Recovery for a damaged store: download what was there, or start again with the starter set. */
  downloadBroken(): void {
    downloadText('opendevv-workflows-damaged.json', localStorage.getItem(BROKEN_KEY) || '', 'application/json');
  }

  resetBroken(): void {
    const now = Date.now();
    this.persist(TEMPLATES.slice(0, 4).map((t, i) => fromTemplate(t, now - i * 3600_000)));
    this.broken = false;
    this.toast('Started again with the starter workflows. The damaged data is still in this browser until you download it.', 4200);
  }

  /* ───────────── wizard ───────────── */

  /** Opens the wizard for a new workflow (a saved draft comes back), an existing one, or a prefilled draft. */
  startWizard(wf?: Workflow, prefill?: Partial<Workflow>): void {
    const fresh = (): Wizard => ({ step: 1, name: '', category: this.cat || 'Feature', description: '', instructions: '', decorators: [], format: 'xml', tags: [], tagInput: '', steps: [], branches: [], patterns: '', graph: '', notes: '', author: '', automation: 'manual', onOpen: false, onOpenProject: '', schedule: '', budget: '', touched: {}, dirty: false, node: 'main', dragId: null, confirmClose: false, restored: false });
    const from = (w: Partial<Workflow>, id?: string): Wizard => ({ ...fresh(), id, name: w.name || '', category: normalCategory(w.category || this.cat || 'Feature'), description: w.description || '', instructions: w.instructions || '', decorators: (w.decorators || []).slice(), format: w.format || 'xml', tags: (w.tags || []).slice(), steps: (w.steps || []).map((s) => ({ ...s })), branches: (w.branches || []).map((b) => ({ ...b })), patterns: (w.files || []).filter((f) => isGlob(f) || f.endsWith('/')).join('\n'), graph: w.graph || '', notes: w.notes || '', author: w.author || '', automation: w.automation || 'manual', onOpen: !!(w.trigger && w.trigger.onOpen), onOpenProject: (w.trigger && w.trigger.project) || '', schedule: (w.trigger && w.trigger.schedule) || '', budget: w.budget || '', dirty: !!prefill });
    let wz: Wizard;
    if (wf) wz = from(wf, wf.id);
    else if (prefill) wz = from(prefill);
    else {
      const draft = this.readDraft();
      wz = draft ? { ...draft, restored: true, confirmClose: false, dragId: null } : fresh();
    }
    this.proj.setProject(this.sample, false, false);
    const files = wf ? wf.files : prefill && prefill.files ? prefill.files : wz.id === undefined && wz.restored ? this.readDraftFiles() : [];
    const explicit = files.filter((f) => !isGlob(f) && !f.endsWith('/'));
    explicit.forEach((f) => { if (this.sample.files.some((x) => x.path === f)) this.proj.selected.add(f); });
    // Explicit paths the sample does not have stay as patterns, so they are not lost.
    const notHere = explicit.filter((f) => !this.sample.files.some((x) => x.path === f));
    if (notHere.length) wz.patterns = [wz.patterns, ...notHere].filter(Boolean).join('\n');
    this.wizard = wz;
    this.detail = null;
    this.menu = '';
    this.graphPreview = null;
    this.changed();
  }

  private readDraft(): Wizard | null {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      return d && d.wizard && (d.wizard.name || d.wizard.instructions) ? (d.wizard as Wizard) : null;
    } catch {
      return null;
    }
  }

  private readDraftFiles(): string[] {
    try {
      return (JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') || {}).files || [];
    } catch {
      return [];
    }
  }

  /** Updates the wizard and keeps a draft of new workflows (so closing by accident loses nothing). */
  setWizard(patch: Partial<Wizard>, dirty = true): void {
    if (!this.wizard) return;
    this.wizard = { ...this.wizard, ...patch, dirty: this.wizard.dirty || dirty };
    if (!this.wizard.id && dirty) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), wizard: this.wizard, files: [...this.proj.selected] })); } catch { /* quota */ }
    }
    this.changed();
  }

  /** Validation messages per field ('' when fine). */
  errors(w: Wizard): Record<string, string> {
    const e: Record<string, string> = {};
    if (!w.name.trim()) e.name = 'Give the workflow a name.';
    else if (this.list.some((x) => x.id !== w.id && x.name.trim().toLowerCase() === w.name.trim().toLowerCase())) e.name = 'Another workflow has this name. Pick a different one so you can tell them apart.';
    if (!w.instructions.trim()) e.instructions = 'Write the instructions Amplify Prompt will use.';
    else if (w.instructions.trim().length < 12) e.instructions = 'Add a little more detail: what should the model do, and with which files?';
    const emptyStep = w.steps.findIndex((s) => !s.instructions.trim());
    if (emptyStep >= 0) e.steps = `Step ${emptyStep + 2} has no prompt yet. Write one or remove the step.`;
    const badBranch = w.branches.find((b) => !b.stack.trim() || !b.instructions.trim());
    if (badBranch) e.branches = 'Each stack branch needs a stack name and a prompt.';
    if (w.graph.trim() && !/^\s*(callers|callees|tests|importers|imports|related)\s+(of|to)\s+\S/i.test(w.graph)) e.graph = 'Use “callers of name”, “callees of name”, “tests of path”, “importers of path”, “imports of path” or “related to path”.';
    if (w.onOpen && w.schedule) e.trigger = 'Pick one trigger: when a project opens, or on a schedule.';
    return e;
  }

  /** Fields checked on each step, for Next. */
  private static STEP_FIELDS: Record<number, string[]> = { 1: ['name'], 2: ['instructions', 'steps', 'branches'], 3: ['graph'], 4: ['trigger'] };

  next(): void {
    const w = this.wizard;
    if (!w) return;
    const errs = this.errors(w);
    const fields = WorkflowsController.STEP_FIELDS[w.step];
    if (fields.some((f) => errs[f])) {
      const touched = { ...w.touched };
      fields.forEach((f) => (touched[f] = true));
      this.setWizard({ touched }, false);
      return;
    }
    if (w.step < 4) this.setWizard({ step: (w.step + 1) as Wizard['step'] }, false);
  }

  back(): void {
    const w = this.wizard;
    if (w && w.step > 1) this.setWizard({ step: (w.step - 1) as Wizard['step'] }, false);
  }

  /** Close: asks first when there are unsaved changes (the draft of a new workflow is kept either way). */
  closeWizard(force = false): void {
    const w = this.wizard;
    if (!w) return;
    if (w.dirty && !force && !w.confirmClose) return this.setWizard({ confirmClose: true }, false);
    this.wizard = null;
    this.changed();
  }

  /** Wizard files: ticked files plus patterns (one per line). */
  wizardFiles(): string[] {
    const w = this.wizard;
    if (!w) return [];
    return [...new Set([...this.proj.selected, ...w.patterns.split('\n').map((s) => s.trim()).filter(Boolean)])];
  }

  /** Runs the wizard's graph query on the sample project (to see what it would add). */
  async previewGraph(): Promise<void> {
    const w = this.wizard;
    if (!w || !w.graph.trim()) return;
    this.graphPreview = { files: [], note: '', busy: true };
    this.changed();
    try {
      const r = await graphFiles(this.sample, fillWorkflow({ ...this.blankWf(), graph: w.graph }, {}).graph);
      this.graphPreview = { ...r, busy: false };
    } catch (e) {
      this.graphPreview = { files: [], note: String((e as Error).message || e), busy: false };
    }
    this.changed();
  }

  private blankWf(): Workflow {
    return fromTemplate({ name: 'x', category: 'Feature', description: '', instructions: 'x', files: [], decorators: [], format: 'xml' });
  }

  saveWizard(): void {
    const w = this.wizard;
    if (!w) return;
    const errs = this.errors(w);
    if (Object.keys(errs).length) {
      const firstStep = errs.name ? 1 : errs.instructions || errs.steps || errs.branches ? 2 : errs.graph ? 3 : 4;
      this.setWizard({ step: firstStep as Wizard['step'], touched: { name: true, instructions: true, steps: true, branches: true, graph: true, trigger: true } }, false);
      return;
    }
    const now = Date.now();
    const prev = this.byId(w.id || null);
    const versions = prev ? [{ at: prev.updatedAt, name: prev.name, instructions: prev.instructions, files: prev.files, steps: prev.steps, note: 'Before the edit on ' + new Date(now).toLocaleString() }, ...prev.versions].slice(0, 10) : [];
    const wf: Workflow = {
      id: w.id || uid(), name: w.name.trim(), category: w.category, description: w.description.trim(), instructions: w.instructions, files: this.wizardFiles(), decorators: w.decorators, format: w.format,
      uses: prev ? prev.uses : 0, createdAt: prev ? prev.createdAt : now, updatedAt: now, lastUsed: prev ? prev.lastUsed : null,
      tags: w.tags, steps: w.steps.filter((s) => s.instructions.trim()), branches: w.branches, graph: w.graph.trim(), notes: w.notes, author: w.author.trim(), automation: w.automation,
      trigger: { onOpen: w.onOpen, project: w.onOpenProject.trim(), schedule: w.schedule }, budget: w.budget, versions, runs: prev ? prev.runs : [],
    };
    this.persist(prev ? this.list.map((x) => (x.id === wf.id ? wf : x)) : [wf, ...this.list]);
    if (!w.id) try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    this.wizard = null;
    this.celebrate();
    this.toast(prev ? 'Workflow updated' : 'Workflow saved');
  }

  private celebrate(): void {
    this.hero = 'done';
    setTimeout(() => { if (this.hero === 'done') { this.hero = 'idle'; this.changed(); } }, 1600);
  }

  /** Builder: moves a step to another position (drag and drop, or the arrow buttons). */
  moveStep(id: string, to: number): void {
    const w = this.wizard;
    if (!w) return;
    const from = w.steps.findIndex((s) => s.id === id);
    if (from < 0) return;
    const steps = w.steps.slice();
    const [s] = steps.splice(from, 1);
    steps.splice(Math.max(0, Math.min(to, steps.length)), 0, s);
    this.setWizard({ steps, dragId: null });
  }

  addStep(): void {
    const w = this.wizard;
    if (!w) return;
    const s = newStep(w.steps.length + 2);
    this.setWizard({ steps: [...w.steps, s], node: s.id });
  }

  addBranch(): void {
    const w = this.wizard;
    if (!w) return;
    const b = { id: uid(), stack: '', instructions: w.instructions };
    this.setWizard({ branches: [...w.branches, b], node: b.id });
  }

  /* ───────────── apply ───────────── */

  /** Apply from a card: straight to Amplify, unless the workflow needs values or has steps (then the preview opens). */
  apply(id: string): void {
    const w = this.byId(id);
    if (!w) return;
    if (variablesOf(w).length || w.steps.length || w.branches.length || w.graph) return void this.openPreview(id);
    this.go(w, {});
  }

  async openPreview(id: string, vars?: Record<string, string>): Promise<void> {
    const w = this.byId(id);
    if (!w) return;
    const last = w.runs[0];
    this.preview = { id, vars: vars || (last ? { ...last.vars } : {}), plan: null, busy: true };
    this.detail = null;
    this.changed();
    await this.refreshPlan();
  }

  async refreshPlan(): Promise<void> {
    const p = this.preview;
    const w = p && this.byId(p.id);
    if (!p || !w) return;
    const plan = await planApply(w, this.sample, p.vars);
    if (this.preview && this.preview.id === p.id) {
      this.preview = { ...this.preview, plan, busy: false };
      this.changed();
    }
  }

  setVar(name: string, value: string): void {
    if (!this.preview) return;
    this.preview = { ...this.preview, vars: { ...this.preview.vars, [name]: value } };
    this.changed();
    clearTimeout(this.planTimer);
    this.planTimer = setTimeout(() => this.refreshPlan(), 250);
  }
  private planTimer: any = 0;

  /**
   * Records one run, writes the hand-off and opens Amplify Prompt (inside the app frame when embedded). A second click
   * while the first is on its way does nothing, so a run is counted once.
   */
  go(w: Workflow, vars: Record<string, string>, plan?: ApplyPlan | null): void {
    if (this.applying) return;
    this.applying = true;
    const f = fillWorkflow(w, vars);
    const run: WorkflowRun = { id: uid(), at: Date.now(), project: this.sample.name, files: plan ? plan.files.length : matchFiles(this.sample.files.map((x) => x.path), f).length, missing: plan ? plan.missing : stalePaths(f, this.sample.files.map((x) => x.path)), tokens: plan ? plan.tokens : 0, vars, prompt: f.instructions.slice(0, 20_000), ok: null, note: '' };
    this.persist(this.list.map((x) => (x.id === w.id ? { ...x, uses: x.uses + 1, lastUsed: run.at, runs: [run, ...x.runs].slice(0, 10) } : x)));
    try {
      localStorage.setItem(HANDOFF.workflow, JSON.stringify({ id: w.id, name: w.name, instructions: f.instructions, files: f.files, decorators: f.decorators, format: f.format, steps: f.steps.map((s) => ({ title: s.title, text: s.instructions })), branches: f.branches.map((b) => ({ stack: b.stack, text: b.instructions })), graph: f.graph, automation: w.automation, budget: w.budget, at: Date.now() }));
    } catch { /* quota: Amplify opens without the hand-off */ }
    this.preview = null;
    this.hero = 'running';
    this.flying = w.id;
    this.changed();
    setTimeout(() => { this.open('amplify'); setTimeout(() => { this.applying = false; this.flying = null; this.hero = 'idle'; this.changed(); }, 1200); }, reducedMotion() ? 0 : 450);
  }

  /** Re-runs a past run: the same values, through the preview. */
  rerun(id: string, runId: string): void {
    const w = this.byId(id);
    const r = w && w.runs.find((x) => x.id === runId);
    if (w && r) this.openPreview(id, { ...r.vars });
  }

  /** Marks whether a run worked, with an optional note. */
  rateRun(id: string, runId: string, patch: Partial<Pick<WorkflowRun, 'ok' | 'note'>>): void {
    this.persist(this.list.map((w) => (w.id === id ? { ...w, runs: w.runs.map((r) => (r.id === runId ? { ...r, ...patch } : r)) } : w)));
  }

  /** Opens File Compare on the prompts of the two picked runs. */
  compareRuns(id: string): void {
    const w = this.byId(id);
    if (!w || this.runPick.length !== 2) return;
    const [a, b] = this.runPick.map((rid) => w.runs.find((r) => r.id === rid)!).sort((x, y) => x.at - y.at);
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: a.prompt, right: b.prompt, leftName: `${w.name} · ${new Date(a.at).toLocaleString()}`, rightName: `${w.name} · ${new Date(b.at).toLocaleString()}`, at: Date.now() }));
    this.open('compare');
  }

  /* ───────────── detail actions ───────────── */

  restoreVersion(id: string, i: number): void {
    const w = this.byId(id);
    const v = w && w.versions[i];
    if (!w || !v) return;
    const now = Date.now();
    const keep = { at: w.updatedAt, name: w.name, instructions: w.instructions, files: w.files, steps: w.steps, note: 'Before restoring a version on ' + new Date(now).toLocaleString() };
    this.persist(this.list.map((x) => (x.id === id ? { ...x, name: v.name, instructions: v.instructions, files: v.files, steps: v.steps, updatedAt: now, versions: [keep, ...x.versions.filter((_, j) => j !== i)].slice(0, 10) } : x)));
    this.toast('Version restored');
  }

  /** Replaces a stale path with its closest match (or every stale path when `path` is omitted). */
  fixPaths(id: string, path?: string): void {
    const w = this.byId(id);
    if (!w) return;
    const paths = this.sample.files.map((f) => f.path);
    const stale = path ? [path] : stalePaths(w, paths);
    let fixed = 0;
    const files = w.files.map((f) => { if (!stale.includes(f)) return f; const hit = fuzzyFix(f, paths); if (hit) fixed++; return hit || f; });
    this.persist(this.list.map((x) => (x.id === id ? { ...x, files: [...new Set(files)], updatedAt: Date.now() } : x)));
    this.toast(fixed ? `Fixed ${fixed} path${fixed === 1 ? '' : 's'}` : 'No close match found');
  }

  setNotes(id: string, notes: string): void {
    this.list = this.list.map((w) => (w.id === id ? { ...w, notes } : w));
    clearTimeout(this.notesTimer);
    this.notesTimer = setTimeout(() => saveWorkflows(this.list), 400);
    this.changed();
  }
  private notesTimer: any = 0;

  async share(id: string): Promise<void> {
    const w = this.byId(id);
    if (!w) return;
    const url = location.href.split('#')[0] + '#wf=' + encodeShare(w);
    const ok = await copyText(url);
    this.toast(ok ? 'Share link copied. Anyone with OpenDevv can add this workflow from it.' : 'The clipboard is blocked here. The link is in the address bar.', 3200);
    if (!ok) try { history.replaceState(null, '', url); } catch { /* sandboxed */ }
  }

  exportPlaybook(id: string): void {
    const w = this.byId(id);
    if (w) downloadText(`${slug(w.name)}.md`, toPlaybook(w), 'text/markdown');
  }

  exportCommand(id: string): void {
    const w = this.byId(id);
    if (!w) return;
    const c = toClaudeCommand(w);
    downloadText(c.name, c.text, 'text/markdown');
    this.toast(`Saved ${c.name}. Put it in .claude/commands/ and run /${c.name.replace(/\.md$/, '')} in Claude Code.`, 4200);
  }

  /* ───────────── import / export ───────────── */

  async readImport(file: File): Promise<void> {
    const check = validateImport(await file.text());
    if (!check.items.length && check.errors.length) this.toast(check.errors[0], 4200);
    this.importCheck = { ...check, mode: 'merge' };
    this.changed();
  }

  confirmImport(): void {
    const c = this.importCheck;
    if (!c || !c.items.length) return;
    const before = this.list.slice();
    this.persist(applyImport(this.list, c.items, c.mode));
    this.importCheck = null;
    this.toast(`${c.mode === 'replace' ? 'Replaced the list with' : 'Imported'} ${c.items.length} workflow${c.items.length === 1 ? '' : 's'}`, 5000, c.mode === 'replace' ? { list: before, label: 'import' } : null);
  }

  exportAll(kind: 'all' | 'selected' | 'bundle'): void {
    const list = kind === 'selected' ? this.list.filter((w) => this.picked.has(w.id)) : this.list;
    const day = new Date().toISOString().slice(0, 10);
    const name = kind === 'bundle' ? `${slug(this.exportTeam || 'team')}-workflows-${day}.json` : `opendevv-workflows-${kind === 'selected' ? 'selected-' : ''}${day}.json`;
    downloadText(name, exportWorkflows(list, kind === 'bundle' ? { team: this.exportTeam.trim(), author: this.exportAuthor.trim() } : {}), 'application/json');
    this.menu = '';
    this.changed();
  }

  /* ───────────── sources ───────────── */

  newFromAmplify(): void {
    const d = fromAmplify();
    if (!d) return this.toast('Copy a prompt in Amplify Prompt first; its setup becomes the workflow.', 3200);
    this.startWizard(undefined, d);
  }

  newFromPrompt(id: string): void {
    const p = loadPrompts().find((x) => x.id === id);
    if (p) this.startWizard(undefined, fromPrompt(p));
  }

  view() {
    return workflowsView(this);
  }
}
