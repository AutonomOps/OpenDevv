/**
 * opendevv/app/OpenDevvStore.ts
 *
 * OpenDevvStore extends the OpenDevv-v0 Store with the OpenDevv pipeline that runs before the agents: memory recall,
 * prompt enhancement, graph, method, skills and workflow selection, recorded as one Turn per request. Provider gating and shell state live in
 * connect.ts and shell.ts.
 */
import { bindExtrasBridge } from './extras';
import type { Brief, Turn } from '../../../protocol/src/domain';
import { makeClient } from '../../../providers/src/clients/makeClient';
import { nativeProject } from '../../../workspaces/src/sources';
import { Store } from '../store/Store';
import { uid } from '../store/constants';
import { DOCK, EDEF, ESET_KEY, ensureSkills } from './constants';
import { lookupWorkflow } from '../../../extras/src/workspace/guidance';
import { Memory } from '../../../harness/src/context/memory';
import { priceFor } from '../../../harness/src/models';
import { providerById } from '../../../providers/src/providers';
import { ProviderSecrets, providerEndpoint } from '../../../providers/src/secrets';
import * as H from '../../../harness/src/context';
import { contextLimit, modelProfile } from '../../../harness/src/context/profile';
import type { Settings } from '../../../protocol/src/domain';
import { mixin } from '../../../runtime/src/shared/mixin';
import { connectMethods, type ConnectMethods } from './connect';
import { shellMethods, type ShellMethods } from './shell';
import { graphStoreMethods, gxDefault, type GraphStoreMethods } from './graphStore';
import { BP, loadLayout } from './views/layout';
import { RecallHits } from './views/memoryModel';
import type { CodeGraph } from '../../../graph/src/indexer';
import type { Terminal } from './terminal';

export class OpenDevvStore extends Store {
  /** Removes the Extras message listener (set in init). */
  declare _unbindExtras?: () => void;
  declare es: {
    /** Harness enhancements switched off by the user (engine/enhance.ts); missing ids are on. */
    enh?: Record<string, boolean>;
    pinnedSkills?: string[];
    keys: Record<string, string>;
    models: any;
    testMode: boolean;
    provider: string;
    enhance: boolean;
    skills: boolean;
    /** Pick a working method per request (skills/src/methods.ts); `method` pins one by id, '' lets OpenDevv choose. */
    methods?: boolean;
    method?: string;
    workflow: boolean;
    memory: boolean;
    /** OpenDevv-Graph: index the open repo and use it in runs (off by default) and its three sub-switches. */
    graph?: boolean;
    graphOverlay?: boolean;
    graphTools?: boolean;
    graphImpact?: boolean;
    /** Connect window: hosted server URLs per provider, tool mode found by the connection test, and the view. */
    bases?: Record<string, string>;
    toolModes?: Record<string, 'native' | 'json'>;
    openaiResponses?: boolean;
    toolChecks?: import('../../../providers/src/diagnostics/capabilities').ToolChecks;
    /** Context windows read by the connection test (Ollama), bound to the server address and model. */
    windows?: import('../../../providers/src/diagnostics/capabilities').ContextWindows;
    /** Settings → Verify and small models (app/views/verifySettings.ts); runSettings() passes them to every run. */
    verify?: boolean;
    verifyRounds?: number;
    smallModel?: 'auto' | 'on' | 'off';
    /** Verify commands saved per workspace id in Settings (harness/src/verify); they replace detection. */
    verifyCommands?: Record<string, string>;
    connectView?: 'graph' | 'classic';
  };
  readonly providerSecrets: ProviderSecrets;
  declare eui: any;
  /** Unsubscribes the folder-access listener of the open workspace (useWorkspace). */
  declare _accessUnsub: (() => void) | null;
  declare graphRef: { current: any };
  declare gRefCb: (el: any) => void;
  declare gRO: ResizeObserver;
  /** Ref callback of the preview frame's box, and its observer: app/view.ts scales an agent's page to fit the box. */
  declare pvBoxCb: (el: any) => void;
  declare pvRO?: ResizeObserver;
  declare onWinResize: () => void;
  declare rzRaf: number;
  /** Whether the window was compact (views/layout.ts BP.compact) at the last resize. */
  declare wasCompact: boolean;
  declare _mem: Memory;
  /** Memory rows recalled per session (recallHits), kept in memory only. */
  declare _recallHits?: RecallHits;
  declare runContext: string;
  declare preCtl: AbortController;
  declare lastFollowKey: any;
  declare fdrag: { x: any; y: any; f: any };
  /** An explorer or workbench splitter drag in progress (shell.ts). */
  declare sdrag: { side: 'left' | 'right'; x: number; w: number } | null;
  /** Panel shortcuts (shell.ts onShellKey), added in init and removed in dispose. */
  declare _onShellKey?: (ev: KeyboardEvent) => void;
  /** The workbench's Terminal tab (terminal.ts), created on first use by shell.ts terminal(). */
  declare _term?: Terminal;
  declare mmCramped: boolean;
  /* OpenDevv-Graph wiring (graphStore.ts) */
  declare _gxWs?: { workspace: NonNullable<Store['ws']>; graph: CodeGraph; dispose: () => void };
  declare _gxTimer?: ReturnType<typeof setTimeout>;
  declare _gxDetach?: () => void;

  constructor(o?: any) {
    super(o);
    let es: Record<string, any> = {};
    try {
      es = JSON.parse(localStorage.getItem(ESET_KEY) || '{}') || {};
    } catch {}
    this.es = { ...EDEF, ...es, workflow: es.workflow === true, keys: {}, models: { ...(es.models || {}) }, bases: { ...(es.bases || {}) }, toolModes: { ...(es.toolModes || {}) } };
    this.providerSecrets = new ProviderSecrets(this.es, this.native?.opendevv?.secret, message => this.notify(message), es.keys || {});
    // Scrub legacy plaintext synchronously, even if startup later fails or the vault is unavailable.
    if (Object.values(es.keys || {}).some(value => value !== '')) {
      try { this.saveE(); }
      catch { localStorage.removeItem(ESET_KEY); }
    }
    // panel shell (views/layout.ts): rail mode, explorer and workbench choices, persisted in 'opendevv.layout'
    const layout = loadLayout();
    this.eui = {
      page: 'home',
      // a compact window opens without the explorer floating over the page
      projectsOpen: layout.leftOpen && window.innerWidth > BP.compact,
      layout,
      dock: null,
      dockY: null,
      floatMin: false,
      floatHidden: false,
      float: null,
      connect: null,
      keyDraft: {},
      // Connect window (app/connect.ts): rail route, focused provider, Load models and Test results, copy feedback.
      connectMode: '',
      connectFocus: '',
      discover: {},
      doctor: {},
      connectCopied: '',
      sel: null,
      zoom: 1,
      pan: { x: 0, y: 40 },
      follow: true,
      offsets: {},
      gFilter: 'all',
      assetsCat: 'all',
      assetsQ: '',
      assetsN: 48,
      hover: null,
      skillsQ: '',
      skillsCat: 'all',
      memDraft: '',
      // Memory page filter: 'all', a memory kind or 'recalled' (views/memoryModel.ts).
      memFilter: 'all',
      gx: gxDefault(),
    };
    // Callback ref + ResizeObserver: the follow camera and the floating card are laid out from the canvas rect, so any
    // change to that rect (first mount, projects panel, window resize) must trigger a fresh render with real geometry.
    this.graphRef = { current: null };
    this.gRefCb = (el?) => {
      // React can call a shared callback ref with null after the replacement node attached (remounts during streaming);
      // ignore nulls and let the view drop a node once it is no longer connected (see liveGraphEl).
      if (!el || this.graphRef.current === el) return;
      if (this.gRO) {
        this.gRO.disconnect();
        this.gRO = null as any;
      }
      this.graphRef.current = el;
      if (typeof ResizeObserver !== 'undefined') {
        let last = '';
        this.gRO = new ResizeObserver((entries) => {
          const r = entries[0] && entries[0].contentRect;
          if (!r) return;
          const k = Math.round(r.width) + 'x' + Math.round(r.height);
          if (k !== last) {
            last = k;
            requestAnimationFrame(() => this.changed());
          }
        });
        this.gRO.observe(el);
      } else requestAnimationFrame(() => this.changed());
    };
    // The preview frame's box (card or panel, 1 by 1 when folded), kept in eui.pvBox: an agent's check draws its page at
    // the viewport it asked for, scaled to fit this box (app/view.ts), so a new size re-renders while one is shown.
    this.pvBoxCb = (el?) => {
      if (!el || typeof ResizeObserver === 'undefined') return;
      this.pvRO?.disconnect();
      this.pvRO = new ResizeObserver((entries) => {
        const r = entries[0] && entries[0].contentRect;
        if (!r) return;
        const box = { w: Math.floor(r.width), h: Math.floor(r.height) };
        if (this.eui.pvBox && this.eui.pvBox.w === box.w && this.eui.pvBox.h === box.h) return;
        this.eui.pvBox = box;
        if (this.previewHost?.viewport) this.changed();
      });
      this.pvRO.observe(el);
    };
    this.wasCompact = window.innerWidth <= BP.compact;
    this.onWinResize = () => {
      cancelAnimationFrame(this.rzRaf);
      this.rzRaf = requestAnimationFrame(() => {
        // Crossing into a compact window closes the explorer instead of floating it over the page, as on load; the
        // saved choice is kept for the next wide window.
        const compact = window.innerWidth <= BP.compact;
        if (compact && !this.wasCompact) this.eui.projectsOpen = false;
        this.wasCompact = compact;
        this.changed();
      });
    };
    window.addEventListener('resize', this.onWinResize);
    this.ui.tab = 'preview';
    document.documentElement.setAttribute('data-design', 'opendevv');
    try {
      localStorage.setItem('opendevv.design', 'opendevv');
    } catch {}
  }
  /** Shared run summaries request a tab even after the floating preview has folded. */
  /**
   * The live preview holds still while a run writes files, and reloads when the run ends (store/runs.ts): a reload
   * between one write and the next showed a page before the files it links existed, and in live runs filled this
   * page's console with errors. The agent's own checks load the page as before, and Reload still reloads it at once:
   * a write while it loads drops only the reload it would have scheduled, not the one in progress.
   * Classic pages keep following the files during a run.
   */
  override schedulePreview(delay: number) {
    if (!this.running) return super.schedulePreview(delay);
    clearTimeout(this._pvT);
  }
  override setTab(tab?: string) {
    const tool = DOCK.find(item => item.tab === tab);
    if (!tool) return super.setTab(tab);
    // The dock icons toggle, but an explicit Open action should stay open.
    if (this.eui.dock !== tool.id) this.openDock(tool.id);
  }
  /** New and picked sessions open AI Coding wherever they start from: the sidebar, the explorer or the header. */
  override newSession() {
    const before = this.activeId;
    super.newSession();
    if (this.activeId !== before) this.goE('code');
  }
  override selectSession(id?: any) {
    super.selectSession(id);
    if (this.activeId === id && !this.restoring) this.goE('code');
  }
  /**
   * Slash commands, routed for the OpenDevv shell. OpenDevv-v0's /model, /mcp and /diff switch its own page and tab;
   * here they open the Settings page, the MCP page and the Changes tool of the dock. Everything else is handled by
   * the OpenDevv-v0 implementation.
   */
  async command(text?: any): Promise<any> {
    const c = String(text || '').trim().replace(/^\//, '').split(/\s+/)[0].toLowerCase();
    if (c === 'model' || c === 'settings') return this.goE('settings');
    if (c === 'mcp') return this.goE('mcp');
    if (c === 'diff') {
      this.goE('code');
      this.setTab('changes');
      return;
    }
    return super.command(text);
  }

  async init() {
    await super.init();
    if (this.disposed) return;
    // This page draws the preview frame at the viewport of an agent's check (app/view.ts), so the host may ask for one.
    if (this.previewHost) this.previewHost.onViewport = () => {
      this.eui.pvVpAt = Date.now();
      this.changed();
    };
    if (this.session && this.session.blocks.length) this.eui.page = 'code';
    ensureSkills().then(() => this.changed());
    this.loadSecrets();
    if (this.mem) this.mem.hydrate().then(() => this.changed());
    // Extras tool frames post prompts back to the composer; standalone tool pages hand off through localStorage.
    this._unbindExtras = bindExtrasBridge(this);
    this._onShellKey = (ev) => this.onShellKey(ev);
    window.addEventListener('keydown', this._onShellKey, true);
    this.graphApply();
  }
  /** Opening a repo also indexes it with OpenDevv-Graph when the graph is on. */
  async useWorkspace(ws?: any, o: any = {}): Promise<void> {
    const before = this.ws;
    await super.useWorkspace(ws, o);
    // A Terminal command belongs to the folder it started in: closing that workspace stops it.
    if (this.ws !== before) this._term?.close();
    if (this.disposed || this.ws !== ws) return;
    if (this.eui.workflowReview?.workspace !== this.ws) this.eui.workflowReview = undefined;
    // Lost folder access during a run (localfs.ts AccessLostError): show the Reconnect banner.
    if (this._accessUnsub) this._accessUnsub();
    this._accessUnsub =
      this.ws === ws && ws && ws.on
        ? ws.on((ch: any) => {
            if (ch && ch.type === 'access-lost' && !this.eui.accessLost) {
              this.eui.accessLost = { name: ws.name };
              this.changed();
            }
          })
        : null;
    this.eui.accessLost = null;
    if (this.ws === ws) this.graphApply();
  }
  saveE() {
    // Never write credentials from a preferences event. Server drafts can contain pasted URL credentials.
    const bases = Object.fromEntries(Object.entries(this.es.bases || {}).filter(([id, base]) => providerEndpoint(id, base)));
    localStorage.setItem(ESET_KEY, JSON.stringify({ ...this.es, bases, keys: this.providerSecrets.publicKeys() }));
  }
  async loadSecrets() {
    if (!(await this.providerSecrets.load())) return;
    this.changed();
    // Pairing with the companion reloads the page and leaves keys connected in the browser in the browser (only an
    // explicit Connect saves a key to the vault). Say so when that leaves runs without a model, so a request does not
    // sit unexplained in the Connect window; its note offers the cards of those providers.
    const left = this.providerSecrets.tabOnly().map(id => providerById(id)?.name).filter(Boolean);
    if (!left.length || this.connected()) return;
    const names = left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left[left.length - 1]}` : left[0];
    this.notify(`Keys connected in the browser stay in the browser. Connect ${names} again so runs on this computer can use ${left.length > 1 ? 'them' : 'it'}.`, 12000);
  }
  get mem() {
    if (!this.ws) return null;
    if (!this._mem || this._mem.project !== this.ws.id) this._mem = new H.Memory(this.ws.id);
    return this._mem;
  }
  /** Where a run stores verify lessons (store/runs.ts): this workspace's memory while Memory is on in Settings. */
  runMemory() {
    return this.es.memory ? this.mem : null;
  }
  /**
   * The memory rows each session's requests recalled, which the Memory page marks. Never saved: a reload forgets them
   * and a new session starts without any.
   */
  get recallHits(): RecallHits {
    return (this._recallHits ||= new RecallHits());
  }
  /**
   * Recalls the project memory that matches a request in session s (BM25 and kind weights, see
   * harness/src/context/recall.ts) and marks the recalled rows for that session on the Memory page.
   */
  recallMemory(s: { id: string }, text: string): Turn['memories'] {
    const mem = this.mem;
    if (!mem) return [];
    const memories = mem.recall(text, 5).map((m: any) => ({ id: m.id, kind: m.kind, text: m.text }));
    this.recallHits.record(s.id, memories.map((m) => m.id));
    this.changed();
    return memories;
  }

  clearPending() {
    super.clearPending();
    if (this.eui?.connect?.pending) {
      if (this.composer === this.eui.connect.pending) this.composer = '';
      this.closeConnect();
    }
  }

  async submit(text?: any, opts = {}) {
    if (!this.ws || this.disposed) return;
    if (this.restoring) return this.notify('Wait for the restore to finish');
    if (this.running) return this.enqueue(text, opts);
    opts = { mode: this.mode, strategy: this.strategy, ...opts };
    if (!this.connected()) {
      this.eui.connect = { pending: text, opts };
      this.composer = text;
      this.changed();
      return;
    }
    // A local folder: check that the browser still lets OpenDevv write there. This runs inside the click or Enter
    // press, the only moment a permission prompt can appear (Chrome ends "Allow this time" grants once the site's
    // tabs close or sit in the background). Without access the run would fail on its first write.
    const workspace = this.ws;
    const session = this.session;
    const generation = this.requestGeneration;
    const src: any = workspace.live && workspace.source;
    const allowed = !src?.ensureAccess || await src.ensureAccess(true);
    if (workspace !== this.ws || session !== this.session || generation !== this.requestGeneration || this.disposed) return;
    if (!allowed) {
      this.eui.accessLost = { name: this.ws.name };
      this.notify(`OpenDevv needs write access to ${this.ws.name}. Choose Allow (or "Allow on every visit") when the browser asks.`);
      this.changed();
      return;
    }
    this.eui.accessLost = null;
    this.eui.page = 'code';
    this.ui.page = 'code';
    return super.submit(text, opts);
  }
  /**
   * Reconnect: asks the browser for write access to the open folder again. Must run from a click (the permission
   * prompt needs the user's gesture). Choosing "Allow on every visit" keeps access across visits (Chrome 122+).
   */
  async reconnectFolder() {
    const workspace = this.ws;
    const src: any = workspace && workspace.source;
    if (!src || !src.ensureAccess) return;
    const allowed = await src.ensureAccess(true);
    if (this.ws !== workspace || this.disposed) return;
    if (allowed) {
      this.eui.accessLost = null;
      if (this.ws) this.ws.meta.accessLost = false;
      this.notify(`Write access to ${this.ws!.name} restored`);
    } else this.notify('The browser did not grant access. Try again and choose Allow.');
    this.changed();
  }
  stop() {
    if (this.preCtl) this.preCtl.abort();
    super.stop();
  }
  /**
   * An approval card must stay reachable. The graph overlay a run opened by itself (the lookup, not pinned) covers the
   * transcript, so it closes when an approval appears in this session, even while the pointer rests on it.
   */
  requestApproval(s?: any, req?: any) {
    const answer = super.requestApproval(s, req);
    const gx = this.eui && this.eui.gx;
    if (s && s.id === this.activeId && gx && gx.open && !gx.pinned) this.closeGraph();
    return answer;
  }
  async startRun(s?: any, prompt?: any, o?: any) {
    const opts = o.opts || {};
    const user = [...s.blocks].reverse().find((b) => b.type === 'user' && b.cpId === o.cpId);
    const text = (user && user.text) || prompt;
    const turn: Turn = {
      id: uid('t_'),
      cpId: o.cpId,
      at: Date.now(),
      text,
      mode: o.mode,
      strategy: o.mode === 'plan' ? 'plan' : o.strategy,
      steps: {},
      brief: null,
      skills: [],
      memories: [],
      status: 'running',
      graph: null,
      usage: { in: 0, out: 0, cost: 0, estimated: false },
    };
    (s.turns = s.turns || []).push(turn);
    const auto = !opts.prompt && !opts.label && !o.review && !/^\//.test(text);
    let final = prompt;
    this.runContext = '';
    const workspace = this.ws!;
    if (auto && (this.es.enhance || this.es.methods || this.es.skills || this.es.memory || this.graphOn() || this.es.workflow)) {
      this.running = true;
      s.status = 'running';
      this.preCtl = new AbortController();
      const control = this.preCtl;
      // Some reads cannot be interrupted (catalog script, IndexedDB). A stop
      // while awaiting one must still prevent the next step and agent request.
      const checkActive = () => {
        if (this.ws !== workspace) control.abort();
        control.signal.throwIfAborted();
      };
      this.eui.follow = true;
      this.push(s, { type: 'pre', turnId: turn.id, cpId: o.cpId });
      const step = (id?: any, patch?: any) => {
        (turn.steps as any)[id] = { ...((turn.steps as any)[id] || {}), ...patch };
        this.changed();
      };
      try {
        const mem = this.mem;
        if (this.es.memory && mem) {
          const t0 = Date.now();
          step('memory', { state: 'running', sub: 'recalling project memory' });
          turn.memories = this.recallMemory(s, text);
          step('memory', {
            state: 'done',
            ms: Date.now() - t0,
            sub: turn.memories.length
              ? `${turn.memories.length} recalled from ${mem.items.length}`
              : `nothing relevant in ${mem.items.length} items`,
          });
        }
        if (this.es.enhance) {
          const t0 = Date.now();
          step('enhance', { state: 'running', sub: 'writing the build brief' });
          const client = makeClient(this.runSettings(), nativeProject(workspace));
          const r = await H.enhancePrompt(client, text, {
            wsKind: this.ws!.kind,
            files: [...this.ws!.snapshot().keys()],
            memories: turn.memories,
            signal: this.preCtl.signal,
            // A rate-limit pause shows on the step, as the agents' waits show in the stream.
            onWait: (seconds: number) => step('enhance', { state: 'running', sub: `rate limited · retrying in ${seconds}s` }),
          });
          turn.brief = r.brief;
          turn.model = client.model;
          if (client.fallbackFrom) turn.fallback = client.fallbackFrom;
          const price = priceFor(client.model, client.kind);
          turn.usage = {
            in: r.usage.in,
            out: r.usage.out,
            estimated: r.usage.estimated,
            cost: price ? (price[0] * r.usage.in + price[1] * r.usage.out) / 1e6 : 0,
            unpriced: !price && !!(r.usage.in || r.usage.out),
          };
          // A completed enhancement still consumed tokens if the user stops
          // during a later local lookup. Count it exactly once, before dispatch.
          if (turn.usage.in || turn.usage.out) {
            s.usage.in += turn.usage.in;
            s.usage.out += turn.usage.out;
            s.usage.cost += turn.usage.cost;
            s.usage.unpriced ||= turn.usage.unpriced;
            s.usage.estimated ||= turn.usage.estimated;
          }
          checkActive();
          step('enhance', {
            state: (r.brief as any).fallback ? 'warn' : 'done',
            ms: Date.now() - t0,
            sub: (r.brief as any).fallback
              ? 'template brief · ' +
                (/rate|429|limit/i.test((r.brief as any).error || '') ? 'model rate-limited' : 'model reply unusable')
              : r.brief.title,
          });
          final = H.composePrompt(prompt, r.brief);
        }
        // OpenDevv-Graph: the code the request reaches, lit in the overlay and handed to every agent
        const graphCtx = this.graphOn() ? await this.graphStep(turn, text, step, this.preCtl.signal) : '';
        checkActive();
        // The working method reads the request as typed: the brief of a one-line fix is as long as that of a feature.
        // A request that needs none shows no step.
        turn.method = this.es.methods ? H.pickMethod(text, this.es.method) : undefined;
        if (turn.method) step('method', { state: 'done', sub: turn.method.name });
        let picks: any[] = [];
        const bodies: Record<string, any> = {};
        if (this.es.skills) {
          const t0 = Date.now();
          step('skills', { state: 'running', sub: 'searching the skills catalog' });
          await ensureSkills();
          checkActive();
          const b: Partial<Brief> = turn.brief || {};
          picks = H.matchSkills([text, (b.keywords || []).join(' ')].filter(Boolean).join(' '), 4, {
            soft: b.stack || '',
            prefer: [
              ...(this.es.pinnedSkills || []),
              ...(this.ws!.kind === 'cloud' ? ['frontend-design', 'webapp-testing'] : []),
            ],
          });
          await Promise.all(
            picks.map(async (p) => {
              const body = await H.loadSkillBody(p.skill);
              if (body) bodies[p.skill.id] = body;
            }),
          );
          checkActive();
          turn.skills = picks.map((p) => ({
            id: p.skill.id,
            name: p.skill.name,
            owner: p.skill.owner || p.skill.source,
            desc: p.skill.desc,
            url: p.skill.url,
            category: p.category,
            score: Math.round(p.score * 10) / 10,
            why: p.why,
            loaded: !!bodies[p.skill.id],
          }));
          const total = (window.OPENDEVV_SKILLS && window.OPENDEVV_SKILLS.total) || 0;
          step('skills', {
            state: 'done',
            ms: Date.now() - t0,
            sub: picks.length ? `${picks.length} of ${total.toLocaleString()} picked` : 'no skill matched',
          });
        }
        if (this.es.workflow) {
          const t0 = Date.now();
          step('workflow', { state: 'running', sub: 'matching local guides' });
          try {
            const match = await lookupWorkflow(workspace, text, turn.brief?.keywords || [], control.signal);
            checkActive();
            turn.workflow = this.es.workflow ? match : undefined;
            step('workflow', {
              state: turn.workflow ? 'done' : 'skipped',
              sub: turn.workflow?.name || (this.es.workflow ? 'no relevant workflow' : 'lookup switched off'),
              ms: Date.now() - t0,
            });
          } catch {
            checkActive();
            step('workflow', { state: 'skipped', sub: 'workflow library unavailable', ms: Date.now() - t0 });
          }
        }
        // The engine keeps at most contextLimit characters of this, so the sections are fitted to the same budget
        // here rather than cut mid-section on a small window.
        const context = H.prepareContext({
          skills: picks, bodies, memories: turn.memories, graph: graphCtx, method: turn.method, workflow: turn.workflow,
          limit: contextLimit(modelProfile(this.runSettings() as Partial<Settings>)),
        });
        turn.prepared = context.sections;
        this.runContext = context.text;
      } catch (e) {
        if (control.signal.aborted || this.ws !== workspace) {
          Object.values(turn.steps).forEach((x: any) => {
            if (x.state === 'running') x.state = 'stopped';
          });
          this.push(s, { type: 'stopped', text: 'Stopped before the agents started. Nothing was changed.' });
          turn.status = s.status = 'stopped';
          this.running = false;
          this.preCtl = null as any;
          this.saveSessions();
          this.changed();
          // The preparation held the live preview like a run: show the files as they are now (a Terminal command's
          // rescan may have changed them meanwhile).
          this.schedulePreview(300);
          return;
        }
        for (const x of Object.values(turn.steps)) {
          if (x.state === 'running') x.state = 'failed';
        }
        turn.prepared = {};
        final = prompt;
        console.warn('[opendevv] harness step failed; continuing with the raw request', e);
      }
      this.preCtl = null as any;
    }
    try {
      await super.startRun(s, final, o);
    } catch (e) {
      // A run ends by turning running off and reloading the preview (store/runs.ts). One that threw before its engine
      // ran (a model client or MCP setup it could not make) never got there: the preparation's hold would stay on, and
      // every later request would wait behind a run that is not there.
      this.running = false;
      this.engine = null;
      s.status = 'failed';
      this.push(s, { type: 'error', message: String((e as any)?.message || e), soft: true });
      this.schedulePreview(300);
      throw e;
    } finally {
      this.runContext = '';
      const r = s.run;
      turn.status = s.status;
      turn.graph = r ? r.graph.nodes.map((n: any) => ({ ...n })) : [];
      turn.ms = r && r.t1 ? r.t1 - r.t0 : 0;
      turn.runUsage = r ? { ...r.usage } : null;
      turn.model = turn.model || (r && r.model);
      turn.provider = r && r.provider;
      const sum = [...s.blocks].reverse().find((b) => b.type === 'summary' && b.cpId === o.cpId);
      turn.verdict = (sum && sum.verdict) || null;
      // local folders are written as the agents go: say where the run's changes landed
      if (!this.disposed && this.ws === workspace && this.ws.kind === 'local' && this.ws.live) {
        const n = this.changesSince(o.cpId, s).length;
        if (n) this.notify(`${n} file${n > 1 ? 's' : ''} saved to ${this.ws.name} on disk`);
      }
      if (!this.disposed && this.ws === workspace && this.es.memory && this.mem && (s.status === 'done' || s.status === 'attention' || s.status === 'waiting')) {
        turn.learned = this.mem
          .learn({
            brief: turn.brief,
            files: this.changesSince(o.cpId, s).map((c) => c.path),
            verdict: turn.verdict,
            prompt: text,
          })
          .map((m) => m.text);
      }
      this.saveSessions();
      this.changed();
    }
  }
  dispose() {
    this.preCtl?.abort();
    this._term?.close();
    this.providerSecrets.dispose();
    this.eui.keyDraft = {};
    this.eui.connect = null;
    this.eui.discover = {};
    this.eui.doctor = {};
    if (this._unbindExtras) this._unbindExtras();
    this._accessUnsub?.();
    window.removeEventListener('resize', this.onWinResize);
    if (this._onShellKey) window.removeEventListener('keydown', this._onShellKey, true);
    clearTimeout(this._gxTimer);
    this._gxDetach?.();
    this._gxWs?.dispose();
    this._gxWs = undefined;
    if (this.gRO) this.gRO.disconnect();
    this.pvRO?.disconnect();
    if ((super.dispose as any)) super.dispose();
  }
}

// The OpenDevvStore method groups declared in sibling files, typed onto the instance and installed on the prototype.
export interface OpenDevvStore extends ConnectMethods, ShellMethods, GraphStoreMethods {}
mixin(OpenDevvStore, connectMethods, shellMethods, graphStoreMethods);
