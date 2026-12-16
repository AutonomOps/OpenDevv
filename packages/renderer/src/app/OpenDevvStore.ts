/**
 * opendevv/app/OpenDevvStore.ts
 *
 * OpenDevvStore extends the OpenDevv-v0 Store with the OpenDevv pipeline that runs before the agents: memory recall,
 * prompt enhancement and skill selection, recorded as one Turn per request. Provider gating and shell state live in
 * connect.ts and shell.ts.
 */
import { bindExtrasBridge } from './extras';
import type { Brief, Turn } from '../../../protocol/src/domain';
import { makeClient } from '../../../providers/src/clients/makeClient';
import { Store } from '../store/Store';
import { uid } from '../store/constants';
import { EDEF, ESET_KEY, ensureSkills } from './constants';
import { buildContext } from '../../../harness/src/context/context';
import { composePrompt, enhancePrompt } from '../../../harness/src/context/enhancer';
import { Memory } from '../../../harness/src/context/memory';
import { costOf } from '../../../providers/src/pricing';
import { PROVIDERS } from '../../../providers/src/providers';
import { loadSkillBody, matchSkills } from '../../../harness/src/context/skills';
import * as H from '../../../harness/src/context';
import { mixin } from '../../../runtime/src/shared/mixin';
import { connectMethods, type ConnectMethods } from './connect';
import { shellMethods, type ShellMethods } from './shell';
import { graphStoreMethods, gxDefault, type GraphStoreMethods } from './graphStore';

export class OpenDevvStore extends Store {
  /** Removes the Extras message listener (set in init). */
  declare _unbindExtras?: () => void;
  declare es: {
    /** Harness enhancements switched off by the user (engine/enhance.ts); missing ids are on. */
    enh?: Record<string, boolean>;
    pinnedSkills?: string[];
    keys: any;
    models: any;
    testMode: boolean;
    provider: string;
    enhance: boolean;
    skills: boolean;
    memory: boolean;
    /** OpenDevv-Graph: index the open repo and use it in runs (off by default) and its three sub-switches. */
    graph?: boolean;
    graphOverlay?: boolean;
    graphTools?: boolean;
    graphImpact?: boolean;
    /** Connect window: hosted server URLs per provider, tool mode found by the connection test, and the view. */
    bases?: Record<string, string>;
    toolModes?: Record<string, 'native' | 'json'>;
    connectView?: 'graph' | 'classic';
  };
  declare eui: any;
  /** Unsubscribes the folder-access listener of the open workspace (useWorkspace). */
  declare _accessUnsub: (() => void) | null;
  declare graphRef: { current: any };
  declare gRefCb: (el: any) => void;
  declare gRO: ResizeObserver;
  declare onWinResize: () => void;
  declare rzRaf: number;
  declare _mem: Memory;
  declare _opts: Record<string, any>;
  declare runContext: string;
  declare preCtl: AbortController;
  declare lastFollowKey: any;
  declare fdrag: { x: any; y: any; f: any };
  declare mmCramped: boolean;
  /* OpenDevv-Graph wiring (graphStore.ts) */
  declare _gxWs?: string;
  declare _gxUnsub?: () => void;
  declare _gxWatch?: () => void;
  declare _gxTimer?: ReturnType<typeof setTimeout>;
  declare _gxKey?: (e: KeyboardEvent) => void;

  constructor(o?: any) {
    super(o);
    let es: Record<string, any> = {};
    try {
      es = JSON.parse(localStorage.getItem(ESET_KEY) || '{}');
    } catch {}
    this.es = { ...EDEF, ...es, keys: { ...(es.keys || {}) }, models: { ...(es.models || {}) }, bases: { ...(es.bases || {}) }, toolModes: { ...(es.toolModes || {}) } };
    this.eui = {
      page: 'home',
      projectsOpen: false,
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
    this.onWinResize = () => {
      cancelAnimationFrame(this.rzRaf);
      this.rzRaf = requestAnimationFrame(() => this.changed());
    };
    window.addEventListener('resize', this.onWinResize);
    this.ui.tab = 'preview';
    document.documentElement.setAttribute('data-design', 'opendevv');
    try {
      localStorage.setItem('opendevv.design', 'opendevv');
    } catch {}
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
      if (this.eui.dock !== 'changes') this.openDock('changes');
      return;
    }
    return super.command(text);
  }

  async init() {
    await super.init();
    if (this.session && this.session.blocks.length) this.eui.page = 'code';
    ensureSkills().then(() => this.changed());
    this.loadSecrets();
    if (this.mem) this.mem.hydrate().then(() => this.changed());
    // Extras tool frames post prompts back to the composer; standalone tool pages hand off through localStorage.
    this._unbindExtras = bindExtrasBridge(this);
    this.graphApply();
  }
  /** Opening a repo also indexes it with OpenDevv-Graph when the graph is on. */
  async useWorkspace(ws?: any, o: any = {}): Promise<void> {
    await super.useWorkspace(ws, o);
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
    // Desktop: keys go to the OS keychain (~/.opendevv/secrets.json, encrypted with safeStorage); only the rest stays in localStorage.
    const sec = this.native && this.native.opendevv && this.native.opendevv.secret;
    if (sec) {
      Object.entries(this.es.keys).forEach(([k, v]: any) =>
        sec.set('key:' + k, v).catch((e) => this.notify(String(e.message || e))),
      );
      localStorage.setItem(
        ESET_KEY,
        JSON.stringify({ ...this.es, keys: Object.fromEntries(Object.keys(this.es.keys).map((k) => [k, ''])) }),
      );
      return;
    }
    localStorage.setItem(ESET_KEY, JSON.stringify(this.es));
  }
  async loadSecrets() {
    const sec = this.native && this.native.opendevv && this.native.opendevv.secret;
    if (!sec) return;
    // Every provider that can hold a key: API keys, the GLM Coding Plan and hosted servers started with --api-key.
    for (const p of H.PROVIDERS.filter((x) => x.api === 'openai' || x.api === 'anthropic')) {
      try {
        const v = await sec.get('key:' + p.id);
        if (v) this.es.keys[p.id] = v;
        else if (this.es.keys[p.id] === '') delete this.es.keys[p.id];
      } catch {}
    }
    this.changed();
  }
  get mem() {
    if (!this.ws) return null;
    if (!this._mem || this._mem.project !== this.ws.id) this._mem = new H.Memory(this.ws.id);
    return this._mem;
  }

  async submit(text?: any, opts = {}) {
    if (!this.ws) return;
    if (!this.connected()) {
      this.eui.connect = { pending: text, opts };
      this.composer = text;
      this.changed();
      return;
    }
    // A local folder: check that the browser still lets OpenDevv write there. This runs inside the click or Enter
    // press, the only moment a permission prompt can appear (Chrome ends "Allow this time" grants once the site's
    // tabs close or sit in the background). Without access the run would fail on its first write.
    const src: any = this.ws.live && this.ws.source;
    if (src && src.ensureAccess && !(await src.ensureAccess(true))) {
      this.eui.accessLost = { name: this.ws.name };
      this.notify(`OpenDevv needs write access to ${this.ws.name}. Choose Allow (or "Allow on every visit") when the browser asks.`);
      this.changed();
      return;
    }
    this.eui.accessLost = null;
    this._opts = opts;
    this.eui.page = 'code';
    this.ui.page = 'code';
    return super.submit(text, opts);
  }
  /**
   * Reconnect: asks the browser for write access to the open folder again. Must run from a click (the permission
   * prompt needs the user's gesture). Choosing "Allow on every visit" keeps access across visits (Chrome 122+).
   */
  async reconnectFolder() {
    const src: any = this.ws && this.ws.source;
    if (!src || !src.ensureAccess) return;
    if (await src.ensureAccess(true)) {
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
  async startRun(s?: any, prompt?: any, o?: any) {
    const opts = this._opts || {};
    this._opts = null as any;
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
    if (auto && (this.es.enhance || this.es.skills || this.es.memory || this.graphOn())) {
      this.running = true;
      s.status = 'running';
      this.preCtl = new AbortController();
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
          turn.memories = mem.recall(text, 5).map((m: any) => ({ id: m.id, kind: m.kind, text: m.text }));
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
          const client = makeClient(this.runSettings());
          const r = await H.enhancePrompt(client, text, {
            wsKind: this.ws!.kind,
            files: [...this.ws!.snapshot().keys()],
            memories: turn.memories,
            signal: this.preCtl.signal,
          });
          turn.brief = r.brief;
          turn.model = client.model;
          if (client.fallbackFrom) turn.fallback = client.fallbackFrom;
          turn.usage = {
            in: r.usage.in,
            out: r.usage.out,
            estimated: r.usage.estimated,
            cost: H.costOf(client.model, r.usage.in, r.usage.out) || 0,
          };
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
        let picks: any[] = [];
        const bodies: Record<string, any> = {};
        if (this.es.skills) {
          const t0 = Date.now();
          step('skills', { state: 'running', sub: 'searching the skills catalog' });
          await ensureSkills();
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
        this.runContext = [H.buildContext({ skills: picks, bodies, memories: turn.memories }), graphCtx].filter(Boolean).join('\n\n');
      } catch (e) {
        if (this.preCtl && this.preCtl.signal.aborted) {
          Object.values(turn.steps).forEach((x: any) => {
            if (x.state === 'running') x.state = 'stopped';
          });
          this.push(s, { type: 'stopped', text: 'Stopped before the agents started. Nothing was changed.' });
          turn.status = s.status = 'stopped';
          this.running = false;
          this.preCtl = null as any;
          this.saveSessions();
          this.changed();
          return;
        }
        console.warn('[opendevv] harness step failed; continuing with the raw request', e);
      }
      this.preCtl = null as any;
    }
    try {
      await super.startRun(s, final, o);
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
      if (this.ws && this.ws.kind === 'local' && this.ws.live) {
        const n = this.changesSince(o.cpId).length;
        if (n) this.notify(`${n} file${n > 1 ? 's' : ''} saved to ${this.ws.name} on disk`);
      }
      if (turn.usage.in || turn.usage.out) {
        s.usage.in += turn.usage.in;
        s.usage.out += turn.usage.out;
        s.usage.cost += turn.usage.cost;
      }
      if (this.es.memory && this.mem && (s.status === 'done' || s.status === 'attention' || s.status === 'waiting')) {
        turn.learned = this.mem
          .learn({
            brief: turn.brief,
            files: this.changesSince(o.cpId).map((c) => c.path),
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
    if (this._unbindExtras) this._unbindExtras();
    window.removeEventListener('resize', this.onWinResize);
    if (this._gxKey) window.removeEventListener('keydown', this._gxKey);
    if (this._gxUnsub) this._gxUnsub();
    if (this._gxWatch) this._gxWatch();
    if (this.gRO) this.gRO.disconnect();
    if ((super.dispose as any)) super.dispose();
  }
}

// The OpenDevvStore method groups declared in sibling files, typed onto the instance and installed on the prototype.
export interface OpenDevvStore extends ConnectMethods, ShellMethods, GraphStoreMethods {}
mixin(OpenDevvStore, connectMethods, shellMethods, graphStoreMethods);
