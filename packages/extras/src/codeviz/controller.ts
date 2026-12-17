/**
 * extras/codeviz/controller.ts
 *
 * CodeVizController: state and actions behind "Extras - CodeViz AI.dc.html". The whole project is analysed in the
 * browser (parse.ts → graph.ts) as soon as it opens; five of the six views are computed from that analysis without
 * a model call (Code Graph, Call Trees, Dependencies, State Flow, Architecture). The model is used where it adds
 * understanding: Flow Diagrams (a traced request, drawn as it streams), questions about the codebase, and "explain
 * this file". Every model call carries the structural summary, so answers cite real paths.
 */
import { NotConnectedError } from '../ai';
import { svgToPng, slug } from '../exporters';
import { sampleProject, type XProject } from '../files';
import { layoutContract, parseDiagram } from '../flowiq/parse';
import { ProjectState } from '../project';
import { copyText, downloadText, isEmbedded, loadPrefs, openTool, savePrefs, syncUrlTab } from '../state';
import { askStream } from '../stream';
import { filesBlock } from '../studio/types';
import { HANDOFF } from '../workspace/registry';
import type { Analysis } from './graph';
import { indexProject } from './indexer';
import { fileLink, readReference, syncReference } from './selection';
import { architecture, callEntries, callTree, codeGraph, hotspots, layerOf, stateFlow, structureSummary, type GraphData, type GraphOptions } from './views';

export type VizTab = 'code-graphs' | 'flow-diagrams' | 'call-trees' | 'dependencies' | 'state-flow' | 'architecture';
export const VIZ_TABS: { id: VizTab; label: string; hint: string; local: boolean }[] = [
  { id: 'code-graphs', label: 'Code Graph', hint: 'Files and imports, cycles in red', local: true },
  { id: 'flow-diagrams', label: 'Flow Diagrams', hint: 'Trace a request through the code (AI)', local: false },
  { id: 'call-trees', label: 'Call Trees', hint: 'What a function calls, down to the I/O', local: true },
  { id: 'dependencies', label: 'Dependencies', hint: 'Packages: used, unused, undeclared', local: true },
  { id: 'state-flow', label: 'State Flow', hint: 'Components, hooks, stores, contexts', local: true },
  { id: 'architecture', label: 'Architecture', hint: 'Layers and how they depend', local: true },
];
const LEGACY_TAB: Record<string, VizTab> = { dependencies: 'dependencies', 'dependency-maps': 'dependencies' };

export const SUGGESTIONS: Record<VizTab, string[]> = {
  'code-graphs': ['Which files would break if I changed the most depended-on module?', 'Are there circular dependencies, and how do I break them?', 'Which files look unused?'],
  'flow-diagrams': ['Trace what happens when a user checks out', 'Trace the login request end to end', 'How does data get from the database to the UI?'],
  'call-trees': ['Which functions touch the database?', 'Where is the deepest call chain?', 'Which calls have no error handling?'],
  dependencies: ['Which packages could I remove?', 'What is imported but not declared?', 'Which dependencies are risky to upgrade?'],
  'state-flow': ['Where does cart state live and who changes it?', 'Is there prop drilling I should replace?', 'Which components re-render the most?'],
  architecture: ['Does any layer depend in the wrong direction?', 'Where should a new payments feature live?', 'Summarise the architecture for a new hire'],
};

const FEATURE = 'codeviz';

export class CodeVizController {
  tab: VizTab;
  readonly proj: ProjectState;
  analysis: Analysis | null = null;
  opts: GraphOptions;
  selected: string | null = null;
  focus = 0;
  entry = '';
  callDepth = 4;
  depFilter: 'all' | 'ok' | 'unused' | 'undeclared' | 'tooling' = 'all';
  query = '';
  answer = '';
  answerTitle = '';
  asking = false;
  flowPrompt = '';
  flowCode = '';
  flowTitle = '';
  flowNotes: string[] = [];
  flowBusy = false;
  status = '';
  error = '';
  notConnected = false;
  flash = '';
  pickerOpen = false;
  filtersOpen = false;
  exportOpen = false;
  graphApi: { svg: () => string; fit: () => void } | null = null;
  flowSvg = '';
  readonly embedded: boolean;
  private analyzedFor: XProject | null = null;
  private indexing: AbortController | null = null;
  private refs = new Map<string, string>();
  private target: string | null = null;
  linkNotice = '';
  confirmLink: (() => void) | null = null;
  indexError = '';
  private cache: { key: string; data: GraphData } | null = null;
  private abort: AbortController | null = null;
  private lastLive = 0;

  constructor(private changed: () => void, React: { createRef: () => { current: any } }, initialTab?: string) {
    this.embedded = isEmbedded();
    this.proj = new ProjectState(() => this.onProject(), React);
    const prefs = loadPrefs(FEATURE, { tab: 'code-graphs' as VizTab, opts: { tests: false, orphans: true, packages: false, colorBy: 'folder', highlight: '' } as GraphOptions });
    const want = (LEGACY_TAB[initialTab || ''] || initialTab) as VizTab;
    this.tab = VIZ_TABS.some((t) => t.id === want) ? want : VIZ_TABS.some((t) => t.id === prefs.tab) ? prefs.tab : 'code-graphs';
    this.opts = { ...prefs.opts, highlight: '' };
    this.target = window.parent === window ? readReference(location.hash) : null;
    if (this.target === null) {
      this.proj.load('sample', false);
    } else {
      this.proj.acceptHandoff = false;
      this.tab = 'code-graphs';
      // A saved link never reconnects a private folder or consumes a pending handoff.
      if (this.target.startsWith('project.')) this.linkNotice = 'Open the original project to find the linked file.';
      else {
        this.proj.setProject(sampleProject(), false, false);
        this.onProject();
      }
    }
  }

  private save(): void {
    savePrefs(FEATURE, { tab: this.tab, opts: this.opts });
  }

  changedNow(): void {
    this.changed();
  }

  /** Re-analyses whenever a different project is opened. */
  private onProject(): void {
    const p = this.proj.project;
    if (p && p !== this.analyzedFor) {
      if (this.analyzedFor && this.target === null) syncReference();
      this.analyzedFor = p;
      this.stop();
      this.analysis = this.cache = this.graphApi = null;
      this.selected = null;
      this.refs.clear();
      this.answer = this.answerTitle = this.flowCode = this.flowSvg = this.flowTitle = '';
      this.flowNotes = [];
      this.asking = this.flowBusy = this.pickerOpen = false;
      this.abort = null;
      this.error = this.linkNotice = this.query = this.flowPrompt = '';
      this.confirmLink = null;
      void this.startIndex(p);
    }
    this.changed();
  }

  private async startIndex(p: XProject): Promise<void> {
    this.indexing?.abort();
    const job = this.indexing = new AbortController();
    this.status = `Analysing ${p.files.length} files…`;
    this.indexError = '';
    try {
      const result = await indexProject(p, job.signal);
      if (this.indexing !== job || job.signal.aborted || p !== this.proj.project) return;
      this.analysis = result.analysis;
      this.refs = result.refs;
      this.entry = callEntries(this.analysis)[0]?.id || '';
      this.restoreSelection();
    } catch {
      if (this.indexing !== job) return;
      this.indexError = job.signal.aborted ? 'Indexing stopped.' : 'CodeViz couldn’t index these files. Retry or choose another project.';
    } finally {
      if (this.indexing === job) {
        this.indexing = null;
        this.status = '';
        this.changed();
      }
    }
  }

  get isIndexing(): boolean { return !!this.indexing; }
  cancelIndex(): void { this.indexing?.abort(); }
  retryIndex(): void {
    if (!this.indexError || !this.proj.project) return;
    void this.startIndex(this.proj.project);
    this.changed();
  }

  dispose(): void {
    this.stop();
    this.abort = this.confirmLink = null;
    this.asking = this.flowBusy = false;
    this.cancelIndex();
    this.indexing = null;
    this.analysis = null;
  }

  get selectionLink(): string {
    const ref = this.selected && this.refs.get(this.selected);
    return ref ? fileLink(location.href, ref) : '';
  }

  followLink(): void {
    if (window.parent !== window) return;
    this.target = readReference(location.hash);
    this.selected = null;
    this.confirmLink = null;
    this.linkNotice = '';
    this.restoreSelection();
    this.changed();
  }

  private restoreSelection(confirmed = false): void {
    if (this.target === null) return;
    if (!this.target) {
      this.linkNotice = 'This file link is invalid. Select a file to make a new link.';
      this.target = null;
      syncReference();
      return;
    }
    this.tab = 'code-graphs';
    if (!this.analysis) {
      if (!this.proj.project) this.linkNotice = 'Open the original project to find the linked file.';
      return;
    }
    const path = [...this.refs].find(([, ref]) => ref === this.target)?.[0];
    if (!path) {
      this.linkNotice = 'The linked file isn’t in this project. Open the original project or select another file.';
      return;
    }
    // A file input exposes names and relative paths, not a directory identity.
    // Require a fresh decision for each import and invalidate stale buttons.
    const project = this.proj.project;
    if (!confirmed && project && project.kind !== 'sample' && !project.projectId) {
      const target = this.target;
      this.linkNotice = `This import contains ${path}. Is this the original project?`;
      this.confirmLink = () => {
        if (this.proj.project !== project || this.target !== target || !this.analysis) return;
        this.restoreSelection(true);
        this.changed();
      };
      return;
    }
    this.confirmLink = null;
    this.linkNotice = '';
    this.target = null;
    this.selected = path;
    if (this.analysis.byPath.get(path)?.isTest) this.opts.tests = true;
    if (this.analysis.metrics.get(path)?.orphan) this.opts.orphans = true;
  }

  setTab(id: VizTab): void {
    this.tab = id;
    syncUrlTab(id);
    this.exportOpen = false;
    this.save();
    this.select(null);
  }

  setOpt<K extends keyof GraphOptions>(k: K, v: GraphOptions[K]): void {
    this.opts = { ...this.opts, [k]: v };
    if (k !== 'highlight') this.save();
    this.changed();
  }

  select(id: string | null): void {
    this.target = null;
    this.confirmLink = null;
    this.linkNotice = '';
    this.selected = id;
    syncReference(id && this.tab === 'code-graphs' ? this.refs.get(id) : undefined);
    this.changed();
  }

  /** The drawing for the current view, cached until its inputs change. */
  graph(): GraphData | null {
    const a = this.analysis;
    if (!a) return null;
    const key = [this.tab, a.project, a.ms, JSON.stringify(this.opts), this.entry, this.callDepth].join('|');
    if (this.cache && this.cache.key === key) return this.cache.data;
    const data = this.tab === 'call-trees' ? callTree(a, this.entry, this.callDepth) : this.tab === 'state-flow' ? stateFlow(a) : this.tab === 'architecture' ? architecture(a) : codeGraph(a, this.opts);
    this.cache = { key, data };
    return data;
  }

  /* ───────────── model calls ───────────── */

  private fail(e: unknown): void {
    const msg = String((e && (e as Error).message) || e);
    if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.notConnected = true;
    else if (!/stopped|aborted/i.test(msg)) this.error = msg;
  }

  // Ask and Trace share the Stop button and the active provider stream.
  get busy(): boolean { return this.asking || this.flowBusy; }

  stop(): void {
    this.abort?.abort();
  }

  /** Answers a question about the codebase from the structural summary (plus the selected file's source). */
  async ask(question = this.query, title?: string): Promise<void> {
    const a = this.analysis;
    const q = question.trim();
    if (!a || !q || this.busy) return;
    const sel = this.selected && a.byPath.has(this.selected) ? this.selected : '';
    const selFile = sel ? this.proj.project?.files.find((f) => f.path === sel) : undefined;
    this.asking = true;
    this.answer = '';
    this.answerTitle = title || q;
    this.error = '';
    this.notConnected = false;
    const job = this.abort = new AbortController();
    this.changed();
    try {
      await askStream({
        system: 'You are a staff engineer answering questions about a codebase. You get a structural summary computed from the real files (paths, imports, metrics, cycles, packages, routes, components) and sometimes one file\u2019s source. Answer in Markdown, concretely: cite file paths in backticks, name functions, and give the next step. When the summary is not enough, say which files to open. Never invent files.',
        prompt: `${structureSummary(a, sel)}${selFile ? filesBlock([{ path: selFile.path, text: selFile.text }], 8000) : ''}\n\nQuestion: ${q}`,
        maxTokens: 2200,
        signal: job.signal,
        onDelta: (t) => { if (this.abort === job && !job.signal.aborted) { this.answer = t; this.changed(); } },
        onRetry: (m) => { if (this.abort === job && !job.signal.aborted) { this.status = m; this.changed(); } },
      });
      if (this.abort === job && !job.signal.aborted && this.query === question) this.query = '';
    } catch (e) {
      if (this.abort === job && !job.signal.aborted) this.fail(e);
    } finally {
      if (this.abort === job) {
        this.asking = false;
        this.status = '';
        this.abort = null;
        this.changed();
      }
    }
  }

  explain(path: string): Promise<void> {
    if (this.busy) return Promise.resolve();
    this.select(path);
    return this.ask(`Explain what ${path} does, who depends on it, what it depends on, and what could break if it changes.`, `Explain ${path.split('/').pop()}`);
  }

  /** Flow Diagrams: picks the files most relevant to the request and has the model trace it as a flowchart. */
  async traceFlow(): Promise<void> {
    const a = this.analysis;
    const p = this.proj.project;
    const want = this.flowPrompt.trim() || SUGGESTIONS['flow-diagrams'][0];
    if (!a || !p || this.busy) return;
    this.proj.smartPick(want, 8);
    const files = this.proj.files.map((f) => ({ path: f.path, text: f.text }));
    this.flowBusy = true;
    this.flowCode = '';
    this.flowNotes = [];
    this.flowTitle = want;
    this.error = '';
    this.notConnected = false;
    const job = this.abort = new AbortController();
    this.lastLive = 0;
    this.changed();
    try {
      const r = await askStream({
        system: `You trace how a request or user action flows through a codebase and draw it as a Mermaid flowchart. Use flowchart TD: the entry point at the top, then validation, business logic, data access and the response; label nodes "file: function()" with names that exist in the files; use subgraphs for client, server and database; mark external I/O with cylinder ([( )]) or stadium shapes. At most about 22 nodes.\n\n${layoutContract('flowchart TD')}`,
        prompt: `Trace: ${want}\n\nStructure:\n${structureSummary(a).slice(0, 5000)}${filesBlock(files, 7000)}`,
        maxTokens: 3500,
        signal: job.signal,
        onDelta: (t) => {
          if (this.abort !== job || job.signal.aborted) return;
          const d = parseDiagram(t);
          const now = Date.now();
          if (d.mermaid && d.mermaid !== this.flowCode && (d.mermaidDone || now - this.lastLive > 450)) { this.flowCode = d.mermaid; this.lastLive = now; }
          this.status = d.mermaid ? (d.mermaidDone ? 'Finishing…' : `Drawing · ${d.mermaid.split('\n').length} lines`) : 'Reading the code…';
          this.changed();
        },
        onRetry: (m) => { if (this.abort === job && !job.signal.aborted) { this.status = m; this.changed(); } },
      });
      if (this.abort !== job || job.signal.aborted) return;
      const d = parseDiagram(r.text);
      this.flowCode = d.mermaid;
      this.flowTitle = d.title || want;
      this.flowNotes = d.notes;
      if (!d.mermaid) this.error = 'The answer contained no diagram. Try again or rephrase.';
    } catch (e) {
      if (this.abort === job && !job.signal.aborted) this.fail(e);
    } finally {
      if (this.abort === job) {
        this.flowBusy = false;
        this.status = '';
        this.abort = null;
        this.changed();
      }
    }
  }

  /* ───────────── exports and hand-offs ───────────── */

  private svgNow(): string {
    return this.tab === 'flow-diagrams' ? this.flowSvg : this.graphApi ? this.graphApi.svg() : '';
  }

  exportSvg(): void {
    const s = this.svgNow();
    if (s) downloadText(`${slug(this.analysis?.project || 'codeviz')}-${this.tab}.svg`, s, 'image/svg+xml');
    this.exportOpen = false;
    this.changed();
  }

  async exportPng(): Promise<void> {
    const s = this.svgNow();
    this.exportOpen = false;
    this.changed();
    if (s && !(await svgToPng(s, `${slug(this.analysis?.project || 'codeviz')}-${this.tab}.png`, '#0A1222'))) this.toast('PNG export is blocked here; use SVG.');
  }

  exportJson(): void {
    const a = this.analysis;
    if (!a) return;
    const out = {
      project: a.project, generated: new Date().toISOString(), cycles: a.cycles, maxDepth: a.maxDepth,
      files: a.files.filter((f) => f.isCode).map((f) => ({ path: f.path, loc: f.loc, complexity: f.complexity, layer: layerOf(f), ...a.metrics.get(f.path), exports: f.exports, functions: f.functions.map((x) => x.name), effects: f.effects, routes: f.routes })),
      imports: a.edges.map((e) => ({ from: e.from, to: e.to, names: e.names, typeOnly: e.typeOnly })),
      packages: a.packages,
    };
    downloadText(`${slug(a.project)}-codeviz.json`, JSON.stringify(out, null, 2), 'application/json');
    this.exportOpen = false;
    this.changed();
  }

  exportMarkdown(): void {
    const a = this.analysis;
    if (!a) return;
    const code = a.files.filter((f) => f.isCode);
    const hot = hotspots(a, 8);
    const pk = a.packages.filter((p) => p.status === 'unused' || p.status === 'undeclared');
    const md = [
      `# CodeViz report: ${a.project}`, '', `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} by OpenDevv CodeViz.`, '',
      '| Files | Lines | Imports | Cycles | Orphans | Longest chain |', '|---|---|---|---|---|---|',
      `| ${code.length} | ${code.reduce((n, f) => n + f.loc, 0)} | ${a.edges.length} | ${a.cycles.length} | ${[...a.metrics.values()].filter((m) => m.orphan).length} | ${a.maxDepth} |`, '',
      '## Import cycles', '', ...(a.cycles.length ? a.cycles.map((c) => `- ${c.map((p) => '`' + p + '`').join(' → ')}`) : ['None.']), '',
      '## Hotspots (depended on and complex)', '', ...hot.map((p) => { const m = a.metrics.get(p)!; return `- \`${p}\`: used by ${m.fanIn}, uses ${m.fanOut}, ${a.byPath.get(p)?.loc} lines`; }), '',
      '## Package findings', '', ...(pk.length ? pk.map((p) => `- \`${p.name}\`: ${p.status === 'unused' ? 'declared but never imported' : 'imported but not declared in the manifest'}`) : ['None.']), '',
      '## Routes', '', ...(code.some((f) => f.routes.length) ? code.filter((f) => f.routes.length).flatMap((f) => f.routes.map((r) => `- ${r} → \`${f.path}\``)) : ['None found.']), '',
      ...(this.answer ? ['## Last answer', '', `> ${this.answerTitle}`, '', this.answer, ''] : []),
    ].join('\n');
    downloadText(`${slug(a.project)}-codeviz.md`, md, 'text/markdown');
    this.exportOpen = false;
    this.changed();
  }

  /** The code graph as a Mermaid flowchart (for READMEs and design docs). */
  exportMermaid(): void {
    const a = this.analysis;
    if (!a) return;
    const id = (p: string) => 'n_' + p.replace(/[^\w]/g, '_');
    const byDir = new Map<string, string[]>();
    a.files.filter((f) => f.isCode && !f.isTest).forEach((f) => { const d = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '(root)'; byDir.set(d, [...(byDir.get(d) || []), f.path]); });
    const lines = ['flowchart LR'];
    for (const [d, list] of byDir) { lines.push(`  subgraph ${id('dir_' + d)}["${d}"]`); list.forEach((p) => lines.push(`    ${id(p)}["${p.split('/').pop()}"]`)); lines.push('  end'); }
    a.edges.forEach((e) => lines.push(`  ${id(e.from)} --> ${id(e.to)}`));
    this.copy(lines.join('\n'), 'Mermaid copied');
    this.exportOpen = false;
  }

  /** Opens Amplify Prompt with the selected file and its direct neighbours already picked. */
  openInAmplify(path: string): void {
    const a = this.analysis;
    const p = this.proj.project;
    if (!a || !p) return;
    if (p.kind !== 'sample' && p.kind !== 'sandbox') { this.copy(path, 'Path copied; open the folder in Amplify Prompt'); return; }
    const near = [path, ...a.edges.filter((e) => e.from === path).map((e) => e.to), ...a.edges.filter((e) => e.to === path).map((e) => e.from)].slice(0, 12);
    localStorage.setItem(HANDOFF.project, JSON.stringify({ kind: p.kind, at: Date.now() }));
    localStorage.setItem(HANDOFF.workflow, JSON.stringify({ name: `CodeViz: ${path}`, instructions: `Review ${path} and the files around it. Explain the design, then suggest improvements.`, files: near, decorators: [], format: 'xml', at: Date.now() }));
    // The workspace checks the live iframe URL against the selected tool.
    // Let it switch both before Amplify sends a prompt back to the composer.
    openTool('amplify');
  }

  private toast(t: string): void {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.changed(); } }, 2000);
  }

  async copy(text: string, done = 'Copied'): Promise<void> {
    this.toast((await copyText(text)) ? done : 'Clipboard blocked');
  }
}
