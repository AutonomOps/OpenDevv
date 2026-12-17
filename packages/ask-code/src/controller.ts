/**
 * askcode/controller.ts
 *
 * Ask Code's state and actions inside the OpenDevv shell. A question runs in four steps:
 *   1. retrieve()   OpenDevv-Graph evidence (subgraph, proof path, node card, blast radius, numbered snippets);
 *                   the graph on the left lights the nodes it found before the model says a word
 *   2. askStream()  OpenDevv's connection (trial, API key, subscription or hosted server) writes the answer, streamed
 *   3. parse        Markdown + citations + widget / visual fences; citations light their nodes
 *   4. memory       the question and cited nodes are logged; Useful / Dead end / Corrected teach the ranking
 * Conversations persist per repository (`opendevv.askcode.<repoId>`, newest 40 messages, text only).
 */
import { applyRename, planRename, renameText, undoRename } from '../../graph/src/refactor';
import type { RenamePlan, UndoEntry } from '../../graph/src/refactor';
import type { CodeGraph } from '../../graph/src/indexer';
import { ensureKnowledge, knowledgeOf, type Knowledge } from '../../graph/src/knowledge';
import { findSymbols } from '../../graph/src/api';
import { logQuery, markOutcome, type Outcome } from '../../graph/src/memory';
import { askStream } from '../../extras/src/stream';
import { connectionLabel, NotConnectedError, untilAborted } from '../../extras/src/ai';
import type { Workspace } from '../../workspaces/src/Workspace';
import { nativeProject } from '../../workspaces/src/sources';
import { retrieve } from './retrieve';
import { parseAnswer, type Block } from './parse';
import { systemPrompt, userPrompt } from './prompt';
import { defaultWidgetFor, renderWidget, widgetById, type WCtx } from './widgets';

export interface AskMsg {
  id: string;
  role: 'user' | 'assistant' | 'widget';
  text: string;
  at: number;
  focus?: string[];
  lit?: string[];
  evidence?: { n: number; at: string; name: string; id: string }[];
  memoryId?: string;
  outcome?: Outcome;
  model?: string;
  ms?: number;
  cost?: number | null;
  busy?: boolean;
  error?: string;
  widgetId?: string;
  /** AIMinds library visual pinned from the widget library (spec carried as-is). */
  spec?: any;
  name?: string;
}

const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const KEY = (repo: string): string => 'opendevv.askcode.' + repo;
let LIB_LOADING: Promise<void> | null = null;

/** Loads a script once (the AIMinds visual runtime and registries live in visuals/, shared with the Design Library). */
function loadScript(src: string): Promise<void> {
  return new Promise((res, rej) => {
    // a page may already carry it in a <helmet> (PresentPanel loads the registry): wait for that copy instead
    const prior = Array.from(document.scripts).find((x) => x.dataset.askcode === src || (x.getAttribute('src') || '').replace(/^\.\//, '') === src);
    if (prior) {
      if (prior.dataset.loaded === '1') return res();
      prior.addEventListener('load', () => res(), { once: true });
      prior.addEventListener('error', () => rej(new Error('Could not load ' + src)), { once: true });
      setTimeout(res, 4000); // it may have finished before we listened
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.askcode = src;
    s.onload = () => {
      s.dataset.loaded = '1';
      res();
    };
    s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export class AskCode {
  st: any;
  private workspace: Workspace | null = null;
  private session: unknown;
  repoId = '';
  msgs: AskMsg[] = [];
  input = '';
  busy = false;
  abort: AbortController | null = null;
  sel: string | null = null;
  /** Another view of the same graph that follows the selection: the AI Coding graph overlay while its Ask drawer is open. */
  onSelect: ((id: string | null) => void) | null = null;
  lit: string[] = [];
  litFrom = '';
  mode: 'answer' | 'repo' = 'answer';
  libOpen = false;
  libCat = 'arch';
  libFilter = '';
  corrector: string | null = null;
  correction = '';
  scrollRef: { current: HTMLElement | null } = { current: null };
  /** Page layout: graph ½ · chat ½ ('half'), graph ¾ · chat ¼ ('wide') or the graph alone ('graph'). Remembered. */
  split: 'half' | 'wide' | 'graph' = ((): 'half' | 'wide' | 'graph' => {
    try {
      const v = localStorage.getItem('opendevv.ask.split');
      return v === 'wide' || v === 'graph' ? v : 'half';
    } catch {
      return 'half';
    }
  })();
  /** Rename from the node card: the new name, the plan (preview) and a status line. */
  ren: { open: boolean; to: string; busy: boolean; plan: RenamePlan | null; note: string; revision?: string } = { open: false, to: '', busy: false, plan: null, note: '' };
  /** Undo is scoped to the session and exact workspace revision produced by the rename. */
  lastRename: { label: string; undo: UndoEntry[]; revision: string } | null = null;
  inputRef: { current: HTMLTextAreaElement | null } = { current: null };
  libReady = typeof window !== 'undefined' && !!(window as any).AIMVisual;
  regReady = false;
  /**
   * Quick PPT / Quick PDF drawer (PresentPanel.dc.html, src/present). `nonce` moves when the conversation changed
   * since the last run, which makes the drawer build afresh; otherwise reopening shows what it already built.
   */
  present: { mounted: boolean; open: boolean; mode: 'deck' | 'pdf'; nonce: number; sig: string; source: any } = { mounted: false, open: false, mode: 'deck', nonce: 0, sig: '', source: null };

  constructor(st: any) {
    this.st = st;
  }

  get g(): CodeGraph | null {
    const g = this.st.graphNow?.();
    return g && g.repoId === this.repoId && this.current() ? g : null;
  }
  get k(): Knowledge | null {
    const g = this.g;
    const k = knowledgeOf(g);
    return k && k.version === g?.version ? k : null;
  }
  changed(): void {
    if (!this.st.disposed) this.st.changed();
  }

  // The storage key can survive a reconnect. Permission to continue an operation cannot.
  private current(): boolean {
    return !this.st.disposed && !!this.workspace && this.st.ws === this.workspace
      && this.workspace.id === this.repoId && this.st.session === this.session;
  }

  private clearThread(): void {
    this.msgs = [];
    this.input = '';
    this.sel = null;
    this.lit = [];
    this.litFrom = '';
    this.mode = 'answer';
    this.libOpen = false;
    this.libFilter = '';
    this.corrector = null;
    this.correction = '';
    this.ren = { open: false, to: '', busy: false, plan: null, note: '' };
    this.lastRename = null;
    this.present = { mounted: false, open: false, mode: 'deck', nonce: this.present.nonce + 1, sig: '', source: null };
  }

  /** Also called by the shell when switching while the Ask Code page is hidden. */
  workspaceChanged(): void {
    const ws = this.st.ws || null;
    const id = ws?.id || '';
    if (ws === this.workspace && id === this.repoId && this.session === this.st.session) return;
    this.cancelAnswer();
    this.save();
    this.clearThread();
    this.workspace = ws;
    this.session = this.st.session;
    this.repoId = id;
    if (id) this.msgs = this.load(id);
  }

  /** Called on every render while Ask Code is open. */
  sync(): void {
    this.workspaceChanged();
    const ws = this.workspace;
    if (!ws || !this.current()) return;
    if (this.lastRename?.revision !== ws.revision) this.lastRename = null;
    if (this.ren.plan && !this.ren.busy && this.ren.revision !== ws.revision) {
      this.ren.plan = null;
      this.ren.note = 'Files changed. Preview the rename again.';
    }
    const g = this.g;
    if (g && g.status === 'ready' && !this.k) {
      ensureKnowledge(g, (p) => ws.read(p)).then(() => { if (this.g === g) this.changed(); }, () => {});
    }
    if (typeof document !== 'undefined' && !this.libReady && !LIB_LOADING) {
      LIB_LOADING = loadScript('visuals/runtime/browser.js').then(() => {
        this.libReady = true;
        this.changed();
      }, () => {});
    }
  }

  load(repo: string): AskMsg[] {
    try {
      const v = JSON.parse(localStorage.getItem(KEY(repo)) || '[]');
      return Array.isArray(v) ? v.map((m: AskMsg) => ({ ...m, busy: false })) : [];
    } catch {
      return [];
    }
  }
  save(): void {
    if (!this.repoId) return;
    try {
      localStorage.setItem(KEY(this.repoId), JSON.stringify(this.msgs.slice(-40).map(({ busy, ...m }) => m)));
    } catch {
      /* storage full */
    }
  }

  /** Context for widgets: graph, knowledge, focus and the workspace's current changes. */
  ctx(focus: string[], q = ''): WCtx | null {
    const g = this.g;
    if (!g) return null;
    const changes = this.st.ws && this.st.ws.changes ? this.st.ws.changes().map((c: any) => ({ path: c.path, status: c.status, before: c.before, after: c.after })) : [];
    return { g, k: this.k, focus, q, repoId: this.repoId, changes };
  }

  /** Resolves an answer's blocks into renderable blocks (widgets built from live data). */
  blocksFor(m: AskMsg): { t: 'md'; text: string }[] | any[] {
    const g = this.g;
    if (m.role === 'widget') {
      if (m.spec) return [{ t: 'card', name: m.name || 'Visual', spec: m.spec }];
      const c = this.ctx(m.focus || []);
      const s = c && m.widgetId ? renderWidget(m.widgetId, c) : null;
      return s ? [{ t: 'card', name: widgetById(m.widgetId!)?.name || 'Widget', spec: s, code: true }] : [{ t: 'md', text: g ? '_Nothing to show for this widget in this repository._' : '_Index the repository to draw this widget._' }];
    }
    const parsed = parseAnswer(m.text, (p) => !!g && (g.facts.has(p) || g.nodes.has(p)));
    const out: any[] = [];
    let widgets = 0;
    for (const b of parsed.blocks as Block[]) {
      if (b.t === 'md') out.push(b);
      else if (b.t === 'visual') out.push({ t: 'card', name: b.spec.title || 'Visual', spec: b.spec }), widgets++;
      else if (b.t === 'widget') {
        const focus = b.focus && g ? [...findSymbols(g, b.focus, 1).map((n) => n.id), ...(m.focus || [])] : m.focus || [];
        const c = this.ctx(focus);
        const s = c ? renderWidget(b.id, c) : null;
        if (s) out.push({ t: 'card', name: widgetById(b.id)?.name || 'Widget', spec: s, code: true }), widgets++;
      }
    }
    // every finished answer gets at least one visual: the model may skip it, the graph never has nothing to say
    if (!m.busy && !m.error && !widgets && m.role === 'assistant' && m.text) {
      const prev = this.msgs[this.msgs.indexOf(m) - 1];
      const id = defaultWidgetFor(prev ? prev.text : '');
      const c = this.ctx(m.focus || [], prev ? prev.text : '');
      const s = c ? renderWidget(id, c) : null;
      if (s) out.push({ t: 'card', name: widgetById(id)?.name || 'Widget', spec: s, code: true });
    }
    return out;
  }

  /* ───────────── Quick PPT / Quick PDF ───────────── */

  /** The conversation as material for the drawer: questions and answers, every visual as drawn, cited files. */
  presentSource(): any {
    const msgs = this.msgs.filter((m) => !m.busy && !m.error);
    const visuals: { name: string; spec: any }[] = [];
    for (const m of msgs) {
      if (m.role === 'user') continue;
      for (const b of this.blocksFor(m) as any[]) if (b && b.t === 'card' && b.spec) visuals.push({ name: b.name, spec: b.spec });
    }
    const first = msgs.find((m) => m.role === 'user');
    return {
      kind: 'askcode',
      title: first ? first.text.replace(/\s+/g, ' ').slice(0, 140) : 'Ask Code',
      repo: this.st.ws ? this.st.ws.name : '',
      messages: msgs.filter((m) => m.role !== 'widget').map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text })),
      visuals: visuals.slice(-8),
      evidence: [...new Set(msgs.flatMap((m) => (m.evidence || []).map((e) => e.at)))].slice(0, 40),
    };
  }

  /** Opens the drawer on Slides or the PDF summary. */
  openPresent(mode: 'deck' | 'pdf'): void {
    const done = this.msgs.filter((m) => !m.busy && !m.error);
    if (!done.some((m) => m.role === 'assistant')) {
      this.st.notify('Ask a question first: Slides and the PDF summary are built from the answers.');
      return;
    }
    const p = this.present;
    const sig = done.map((m) => m.id).join(',');
    if (sig !== p.sig) {
      p.sig = sig;
      p.source = this.presentSource();
      p.nonce++;
    }
    p.mounted = true;
    p.open = true;
    p.mode = mode;
    this.changed();
  }

  closePresent(): void {
    this.present.open = false;
    this.changed();
  }

  /* ───────────── actions ───────────── */

  async send(text?: string): Promise<void> {
    const q = String(text ?? this.input).trim();
    const ws = this.workspace;
    const g = this.g;
    if (!q || this.busy || !ws || !this.current()) return;
    if (!g || g.status !== 'ready') {
      // A cancelled index never finishes on its own, so waiting would not help.
      this.st.notify(g && g.status === 'cancelled'
        ? 'Indexing was cancelled, so Ask Code has no repository graph. To index again, open the graph from the header or choose Re-index in Settings.'
        : 'Ask Code needs the repository graph: turn on OpenDevv-Graph and wait for indexing to finish.');
      return;
    }
    const user: AskMsg = { id: uid(), role: 'user', text: q, at: Date.now() };
    const pack = retrieve(g, this.k, q, this.repoId);
    const a: AskMsg = { id: uid(), role: 'assistant', text: '', at: Date.now(), busy: true, focus: pack.focus, lit: pack.lit, evidence: pack.evidence.map((e) => ({ n: e.n, at: e.at, name: e.name, id: e.id })) };
    const run = this.abort = new AbortController();
    const revision = ws.revision;
    const active = () => this.abort === run && !run.signal.aborted && this.g === g && ws.revision === revision;
    this.input = '';
    this.busy = true;
    this.msgs.push(user, a);
    this.light(pack.lit, 'question');
    this.changed();
    this.scroll(true);
    const history = this.msgs
      .slice(0, -2)
      .filter((m) => m.role !== 'widget' && !m.error && m.text)
      .slice(-6)
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text.slice(0, 3000) }));
    const t0 = performance.now();
    try {
      const r = await untilAborted(askStream({
        system: systemPrompt(g.repoName),
        prompt: userPrompt(q, pack.text),
        history: history as any,
        maxTokens: 2600,
        signal: run.signal,
        onDelta: (t: string) => {
          if (!active()) return;
          a.text = t;
          this.changed();
          this.scroll();
        },
      }, undefined, nativeProject(ws)), run.signal);
      if (!active()) return;
      a.text = r.text;
      a.model = r.model;
      a.cost = r.cost;
    } catch (e: any) {
      if (!active()) return;
      a.error = e instanceof NotConnectedError || (e && e.name === 'NotConnectedError') ? 'Choose Connect a model to select a provider or check trial availability.' : e && e.name === 'AbortError' ? 'Stopped.' : String((e && e.message) || e);
    } finally {
      // A stopped transport can deliver a final chunk after another question began.
      if (this.abort === run && !active()) this.stop();
    }
    a.busy = false;
    a.ms = Math.round(performance.now() - t0);
    // light what the answer cites, best first
    if (!a.error && a.text.trim()) {
      const cites = parseAnswer(a.text, (p) => g.facts.has(p)).cites;
      const citedIds = cites.map((c) => this.nodeAt(c.file, c.line)).filter(Boolean) as string[];
      if (citedIds.length) this.light([...new Set([...citedIds, ...(a.lit || [])])], 'answer');
      a.memoryId = logQuery(this.repoId, q, citedIds.length ? citedIds : pack.focus.slice(0, 8));
    }
    this.busy = false;
    this.abort = null;
    this.save();
    this.changed();
    this.scroll();
  }

  private cancelAnswer(): void {
    const run = this.abort;
    this.abort = null;
    this.busy = false;
    for (const message of this.msgs) {
      if (!message.busy) continue;
      message.busy = false;
      message.error = 'Stopped.';
    }
    run?.abort();
  }

  stop(): void {
    if (!this.abort) return;
    this.cancelAnswer();
    this.save();
    this.changed();
  }

  newChat(): void {
    this.cancelAnswer();
    this.clearThread();
    this.save();
    this.changed();
  }

  feedback(id: string, outcome: Outcome): void {
    const m = this.msgs.find((x) => x.id === id);
    if (!m || !m.memoryId) return;
    if (outcome === 'corrected') {
      this.corrector = id;
      this.correction = '';
      this.changed();
      return;
    }
    m.outcome = outcome;
    markOutcome(this.repoId, m.memoryId, outcome);
    this.st.notify(outcome === 'useful' ? 'Marked useful: these sources rank higher next time.' : 'Marked as a dead end: OpenDevv will not lean on it again.');
    this.save();
    this.changed();
  }

  submitCorrection(): void {
    const m = this.msgs.find((x) => x.id === this.corrector);
    if (m && m.memoryId && this.correction.trim()) {
      m.outcome = 'corrected';
      markOutcome(this.repoId, m.memoryId, 'corrected', this.correction.trim());
      this.st.notify('Correction saved to the repository lessons.');
    }
    this.corrector = null;
    this.save();
    this.changed();
  }

  /** The node at a cited location: the smallest symbol spanning the line, else the file. */
  nodeAt(file: string, line: number): string | null {
    const g = this.g;
    if (!g) return null;
    let best: { id: string; span: number } | null = null;
    for (const n of g.nodes.values()) if (n.file === file && n.line && n.line <= line && (n.end || n.line) >= line && (!best || n.end - n.line < best.span)) best = { id: n.id, span: n.end - n.line };
    return best ? best.id : g.nodes.has(file) ? file : null;
  }

  cite(file: string, line: number): void {
    const id = this.nodeAt(file, line);
    if (!id) return;
    this.pick(id);
    this.light([id, ...this.lit.filter((x) => x !== id)], 'citation');
    this.mode = 'answer';
    this.changed();
  }

  light(ids: string[], from: string): void {
    const g = this.g;
    this.lit = ids.filter((id) => !g || g.nodes.has(id)).slice(0, 160);
    this.litFrom = from;
    if (g) g.light(this.lit, 'ask code');
  }

  pick(id: string | null): void {
    if (this.sel !== id && this.ren.open) this.renameClose();
    this.sel = id;
    this.onSelect?.(id);
    this.changed();
  }

  pin(widgetId: string): void {
    const focus = this.sel ? [this.sel, ...this.lit] : [...this.lit];
    this.msgs.push({ id: uid(), role: 'widget', text: '', at: Date.now(), widgetId, focus });
    this.libOpen = false;
    this.save();
    this.changed();
    this.scroll(true);
  }

  pinVisual(name: string, spec: any): void {
    this.msgs.push({ id: uid(), role: 'widget', text: '', at: Date.now(), name, spec });
    this.libOpen = false;
    this.save();
    this.changed();
    this.scroll(true);
  }

  /** Loads the AIMinds chat-widget registries (100 core + 900 domain) for the library. */
  loadRegistry(): void {
    if (this.regReady) return;
    const R = (window as any).AIM_REGISTRY;
    if (R && R.items && R.items.length >= 1000) {
      this.regReady = true;
      return;
    }
    Promise.all([loadScript('visuals/registry.chat.js'), loadScript('visuals/registry.chat-plus.js')]).then(() => {
      this.regReady = true;
      this.changed();
    }, () => this.st.notify('The chat widget library could not be loaded.'));
  }

  /**
   * Keeps the newest message in view. While an answer streams it follows only when the reader is already near the
   * bottom; `force` (a new question, a node-card action, a pinned widget) always brings the new item into view, again
   * after widgets finish drawing.
   */
  scroll(force = false): void {
    const thread = this.msgs;
    const go = (smooth: boolean): void => {
      if (!this.current() || this.msgs !== thread) return;
      const el = this.scrollRef.current;
      if (!el) return;
      if (!force && el.scrollHeight - el.scrollTop - el.clientHeight > 240) return;
      if (smooth && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      else el.scrollTop = el.scrollHeight;
    };
    requestAnimationFrame(() => requestAnimationFrame(() => go(force)));
    if (force) setTimeout(() => go(true), 420);
  }

  setSplit(m: 'half' | 'wide' | 'graph'): void {
    this.split = m;
    try {
      localStorage.setItem('opendevv.ask.split', m);
    } catch {
      /* private mode */
    }
    this.changed();
  }

  /* ───────────── rename from the node card ───────────── */

  /** Bind delayed I/O to one dialog and one workspace instance, including a reconnect with the same ID.
   * The graph helper compensates failed writes in order. Allow only its exact rollback on the original files. */
  private renameIO(ws: Workspace) {
    const card = this.ren;
    const plan = card.plan;
    const before = new Map<string, string>();
    const written = new Map<string, string>();
    let revision = ws.revision;
    const current = () => this.ren === card && this.workspace === ws && this.current();
    const check = () => {
      if (!current() || card.plan !== plan || ws.revision !== revision || this.st.running || this.st.restoring || this.st.ship?.busy) {
        throw new Error('Workspace changed. Preview the rename again.');
      }
    };
    return {
      current,
      read: async (path: string) => {
        check();
        const text = await ws.read(path, { fresh: true });
        check();
        before.set(path, text);
        return text;
      },
      write: async (path: string, text: string) => {
        if (written.has(path) && before.get(path) === text) {
          if (await ws.read(path, { fresh: true }) === written.get(path)) await ws.write(path, text);
          return;
        }
        check();
        await ws.write(path, text);
        written.set(path, text);
        revision = ws.revision;
      },
    };
  }

  renameOpen(): void {
    const n = this.sel && this.g ? this.g.nodes.get(this.sel) : null;
    if (!n || n.kind === 'File' || n.kind === 'Folder' || n.kind === 'Route') return;
    this.ren = { open: true, to: n.name.split('.').pop() || '', busy: false, plan: null, note: 'Type the new name, then Preview: every definition, call and import that refers to it.' };
    this.changed();
  }
  renameClose(): void {
    this.ren = { open: false, to: '', busy: false, plan: null, note: '' };
    this.changed();
  }
  async renamePreview(): Promise<void> {
    const g = this.g;
    const ws = this.workspace;
    if (!g || !ws || !this.sel || this.ren.busy) return;
    const symbol = this.sel;
    const target = this.ren.to;
    const revision = ws.revision;
    const io = this.renameIO(ws);
    this.ren.busy = true;
    this.changed();
    try {
      const plan = await planRename(g, io.read, symbol, target, { texts: this.k?.texts });
      if (!io.current()) return;
      if (this.sel !== symbol || this.ren.to !== target || ws.revision !== revision || this.g !== g) {
        throw new Error('The selection or files changed. Preview the rename again.');
      }
      this.ren.plan = plan;
      this.ren.revision = revision;
      const gEd = plan.edits.filter((e) => e.source === 'graph').length;
      this.ren.note = plan.ok
        ? `${plan.edits.length} edit${plan.edits.length === 1 ? '' : 's'} in ${plan.files.length} file${plan.files.length === 1 ? '' : 's'}: ${gEd} from the graph, ${plan.edits.length - gEd} text reference${plan.edits.length - gEd === 1 ? '' : 's'}${plan.skipped.length ? `, ${plan.skipped.length} left for you to check` : ''}${plan.mentions.length ? `, ${plan.mentions.length} unrelated file${plan.mentions.length === 1 ? '' : 's'} mention it (not changed)` : ''}. Strings and comments stay as they are.`
        : plan.error;
    } catch (e: any) {
      if (!io.current()) return;
      this.ren.plan = null;
      this.ren.note = String((e && e.message) || e);
    }
    this.ren.busy = false;
    this.changed();
  }
  async renameApply(): Promise<void> {
    const g = this.g;
    const ws = this.workspace;
    const plan = this.ren.plan;
    if (!g || !ws || !plan || !plan.ok || this.ren.busy) return;
    if (this.ren.revision !== ws.revision || plan.symbol !== this.sel || plan.to !== this.ren.to.trim()) {
      this.ren.plan = null;
      this.ren.note = 'The selection or files changed. Preview the rename again.';
      this.changed();
      return;
    }
    const io = this.renameIO(ws);
    const source = g.nodes.get(plan.symbol)?.file;
    this.ren.busy = true;
    this.changed();
    try {
      const r = await applyRename(plan, io);
      if (!io.current()) return;
      if (r.status !== 'applied') {
        // nothing (or nothing lasting) was written: say why and keep the card open
        this.ren.note = r.error;
        if (r.status === 'stale') this.ren.plan = null;
      } else {
        const revision = ws.revision;
        await g.refresh(ws, r.written).catch(() => {});
        if (!io.current()) return;
        const moved = [...g.nodes.values()].find((x) => x.file === source && x.name.split('.').pop() === plan.to) || null;
        if (moved) this.sel = moved.id;
        this.lastRename = { label: `${plan.from} → ${plan.to}`, undo: r.undo, revision };
        this.msgs.push({ id: uid(), role: 'assistant', text: '**Rename applied.** ' + renameText(plan, r), at: Date.now() } as any);
        this.save();
        this.ren = { open: true, to: plan.to, busy: false, plan: null, note: `Renamed in ${r.written.length} file${r.written.length === 1 ? '' : 's'} (${r.lines} line${r.lines === 1 ? '' : 's'}). Undo is available until the next workspace change.` };
        this.st.notify(`Renamed ${plan.from} to ${plan.to} in ${r.written.length} file${r.written.length === 1 ? '' : 's'}.`);
        this.scroll(true);
      }
    } catch (e: any) {
      if (!io.current()) return;
      this.ren.note = 'Could not write: ' + String((e && e.message) || e);
    }
    this.ren.busy = false;
    this.changed();
  }

  /** Takes the last rename back (files edited since are left alone and named). */
  async renameUndo(): Promise<void> {
    const g = this.g;
    const ws = this.workspace;
    const last = this.lastRename;
    if (!g || !ws || !last || this.ren.busy) return;
    if (ws.revision !== last.revision) {
      this.lastRename = null;
      this.ren.note = 'Files changed since the rename. Undo is unavailable.';
      this.changed();
      return;
    }
    if (this.st.running || this.st.restoring || this.st.ship?.busy) return this.st.notify('Wait for the current operation to finish');
    const io = this.renameIO(ws);
    this.ren.busy = true;
    this.changed();
    try {
      const r = await undoRename(last.undo, io);
      if (!io.current()) return;
      await g.refresh(ws, r.restored).catch(() => {});
      if (!io.current()) return;
      this.lastRename = null;
      this.ren.note = `Undid ${last.label}: ${r.restored.length} file${r.restored.length === 1 ? '' : 's'} restored${r.skipped.length ? `, ${r.skipped.length} left as they are because they changed since (${r.skipped.slice(0, 3).join(', ')})` : ''}.`;
      this.msgs.push({ id: uid(), role: 'assistant', text: `**Rename undone.** ${this.ren.note}`, at: Date.now() } as any);
      this.save();
      this.st.notify(`Undid the rename ${last.label}.`);
      this.scroll(true);
    } catch (e: any) {
      if (!io.current()) return;
      this.ren.note = 'Could not undo: ' + String((e && e.message) || e);
    }
    this.ren.busy = false;
    this.changed();
  }

  get connection(): string {
    return connectionLabel() || 'Not connected';
  }
}
