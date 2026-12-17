/**
 * opendevv/app/graphStore.ts
 *
 * OpenDevv-Graph in the OpenDevv shell (mixed into OpenDevvStore):
 *   graphApply / graphSync   switches → graphConfig for the engine; index the open repo when the graph is on and keep
 *                            it in step with workspace writes
 *   graphStep                the "OpenDevv-Graph lookup" pre-run step: lights the relevant nodes progressively in the
 *                            overlay, stores the lookup on the turn and returns the context section for the agents
 *   openGraph / closeGraph   the overlay window over the flow canvas (lookup of a turn, or the full graph), with
 *                            auto-close a few seconds after a lookup unless the user pinned or is hovering it
 *   openGraphView            the header graph icon: the whole repository in the glossy style, with Ask (a chat drawer
 *                            on the Ask Code thread) and a details toggle
 *   gb*                      the build-up view (opendevv-graph/BuildUp.tsx) shown while a new repository is first
 *                            indexed, and its Cancel, Close, Ask and Explore actions
 * The overlay's view values live in views/graphOverlay.ts.
 */
import type { OpenDevvStore } from './OpenDevvStore';

import type { Turn } from '../../../protocol/src/domain';
import { ensureKnowledge, extractMedia, addMediaToKnowledge, createMcpServer, onGraphSkin, ensureGraph, graphFor, graphLookup, setGraphConfig, watchWorkspace, type CodeGraph, type NodeKind } from '../../../graph/src';

export const GX_KINDS: NodeKind[] = ['File', 'Class', 'Interface', 'Function', 'Method', 'Component', 'Hook', 'Route'];

/** Overlay state kept on eui.gx. */
export interface GxState {
  open: boolean;
  mode: 'lookup' | 'full';
  turnId: string | null;
  /** Opened by the user (stays) or pinned; auto-opened windows close on their own. */
  pinned: boolean;
  hover: boolean;
  sel: string | null;
  /** How many of the lookup's lit nodes are showing (grows while the step runs). */
  litN: number;
  kinds: NodeKind[];
  colorBy: 'cluster' | 'kind';
  /** Opened from the header icon: glossy canvas, minimal chrome, the Ask drawer and a details toggle. */
  glossy: boolean;
  details: boolean;
  ask: boolean;
  /** The build-up view of the first index is showing. */
  build: boolean;
}
export const gxDefault = (): GxState => ({ open: false, mode: 'lookup', turnId: null, pinned: false, hover: false, sel: null, litN: 0, kinds: [...GX_KINDS], colorBy: 'cluster', glossy: false, details: false, ask: false, build: false });

/** A first index slower than this, and mostly not from the cache, is shown building up. */
const BUILD_UP_AFTER_MS = 500;
/**
 * Smaller projects never show the build-up. Their index is over in a moment, and only a busy or slow machine (software
 * WebGL, a CI runner) stretches it past BUILD_UP_AFTER_MS, where a full-bleed view would only cover AI Coding.
 */
const BUILD_UP_MIN_FILES = 100;
/** Graphs whose first index this page has already considered for the build-up view. */
const BUILD_UP_SEEN = new WeakSet<CodeGraph>();

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(Object.assign(new Error('stopped'), { aborted: true }));
    });
  });

export const graphStoreMethods = {
  graphOn(this: OpenDevvStore): boolean {
    return !!this.es.graph && !!this.ws;
  },
  graphNow(this: OpenDevvStore): CodeGraph | null {
    return this.graphOn() && !this.disposed ? graphFor(this.ws) : null;
  },
  /** Applies the switches and indexes the open repo when the graph is on. Called on start, on switch and on repo change. */
  graphApply(this: OpenDevvStore): void {
    if (this.disposed) return;
    // Keep page listeners on the mounted store. A remount must never answer from a disposed workspace.
    if (!this._gxDetach) {
      const unskin = onGraphSkin(() => this.changed());
      const srv = createMcpServer({ graph: () => this.graphNow(), name: 'opendevv-graph', version: 'app' });
      const message = async (e: MessageEvent) => {
        const d = e.data;
        if (!d || d.type !== 'opendevv:mcp' || !d.request || (e.origin !== location.origin && e.origin !== 'null')) return;
        const graph = this.graphNow();
        const response = await srv.handle(d.request);
        if (this.disposed || this.graphNow() !== graph) return;
        if (response && e.source) (e.source as Window).postMessage({ type: 'opendevv:mcp:response', id: d.id, response }, e.origin === 'null' ? '*' : e.origin);
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.eui.gx) return;
        if (this.eui.gx.build) this.gbClose();
        else if (this.eui.gx.open) this.closeGraph();
      };
      window.addEventListener('message', message);
      window.addEventListener('keydown', key);
      this._gxDetach = () => {
        unskin();
        window.removeEventListener('message', message);
        window.removeEventListener('keydown', key);
      };
    }
    setGraphConfig({ enabled: !!this.es.graph, overlay: this.es.graphOverlay !== false, tools: this.es.graphTools !== false, impact: this.es.graphImpact !== false });
    if (!this.graphOn() || this._gxWs?.workspace !== this.ws) {
      clearTimeout(this._gxTimer);
      this._gxWs?.dispose();
      this._gxWs = undefined;
      this.eui.gx = gxDefault();
      this.eui.graphMediaStatus = '';
    }
    if (this.graphOn()) this.graphSync(false);
    this.changed();
  },
  /** Reads PDFs, captions, video and audio files into the open repository's knowledge layer (opendevv-graph/media.ts). */
  async graphAddMedia(this: OpenDevvStore, list: FileList | File[] | null): Promise<void> {
    const files = Array.from(list || []);
    if (!files.length) return;
    const ws = this.ws;
    const g = this.graphNow();
    if (!ws || !g || g.status !== 'ready') {
      this.eui.graphMediaStatus = 'Open a repository and let OpenDevv-Graph finish indexing first.';
      this.changed();
      return;
    }
    this.eui.graphMediaStatus = `Reading ${files.length} file${files.length > 1 ? 's' : ''}…`;
    const owner = this._gxWs;
    const current = () => this._gxWs === owner && this.graphNow() === g;
    this.changed();
    try {
      const k = await ensureKnowledge(g, (p: string) => ws.read(p));
      if (!current()) return;
      const items = await extractMedia(files);
      if (!current()) return;
      const r = addMediaToKnowledge(g, k, items);
      this.eui.graphMediaStatus = items.length ? `${items.map((i) => `${i.path.split('/').pop()}: ${i.note}`).join(' · ')} · ${r.mentions} symbol${r.mentions === 1 ? '' : 's'} mentioned` : 'None of these files is a PDF, caption, video or audio file.';
    } catch (e) {
      if (!current()) return;
      this.eui.graphMediaStatus = `Could not read the files: ${(e as Error).message || e}`;
    }
    this.changed();
  },
  /** Indexes (or re-indexes with force) the open repo and follows its progress, lit nodes and writes. */
  graphSync(this: OpenDevvStore, force = false): Promise<CodeGraph | null> {
    const ws = this.ws;
    if (!ws || !this.graphOn() || this.disposed) return Promise.resolve(null);
    // Every wait of this store on one index run shares a controller, so Cancel ends them together. Other callers of
    // the run keep their own waits (ensureGraph), and the run stops only when none of them still needs it.
    const was = graphFor(ws);
    let stop: AbortController | undefined = (this as any)._gxStop;
    if (!stop || stop.signal.aborted || !was || was.status !== 'indexing') stop = (this as any)._gxStop = new AbortController();
    // A workspace may have changed while the watcher was disabled.
    const run = ensureGraph(ws, { force: force || this._gxWs?.workspace !== ws, signal: stop.signal });
    const g = graphFor(ws);
    if (g && this._gxWs?.graph !== g) {
      this._gxWs?.dispose();
      (this as any)._ctBuilt = '';
      const unwatch = watchWorkspace(ws);
      let raf = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let last = 0;
      const render = () => {
        raf = 0;
        last = performance.now();
        if (this.graphNow() === g) this.changed();
      };
      const unsubscribe = g.on((ev) => {
        if (this.graphNow() !== g) return;
        if (ev.type === 'lit' && this.eui.gx.open) this.eui.gx.litN = Math.max(this.eui.gx.litN, 0);
        if (ev.type === 'progress') {
          // The build-up view follows progress on its own canvas. Otherwise the chip needs a few updates a second.
          if (this.eui.gx.build || raf || timer) return;
          timer = setTimeout(() => {
            timer = undefined;
            raf = requestAnimationFrame(render);
          }, Math.max(0, 200 - (performance.now() - last)));
          return;
        }
        clearTimeout(timer);
        timer = undefined;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(render);
      });
      this._gxWs = { workspace: ws, graph: g, dispose: () => {
        unwatch();
        unsubscribe();
        cancelAnimationFrame(raf);
        clearTimeout(timer);
      } };
    }
    if (g && g.status === 'indexing' && !g.builtAt && !BUILD_UP_SEEN.has(g)) this.gbConsider(g);
    const owner = this._gxWs;
    const current = () => this._gxWs === owner && this.graphNow() === g;
    return run.then(
      (x) => {
        if (!current()) return null;
        // Prepare local knowledge only. Adding contracts to the persistent
        // cross-project registry is an explicit action in graph settings.
        const built = x ? `${x.repoId}@${x.builtAt}` : '';
        if (x && x.status === 'ready' && (this as any)._ctBuilt !== built) {
          (this as any)._ctBuilt = built;
          ensureKnowledge(x, (p: string) => ws.read(p))
            .catch((e) => console.warn('[opendevv-graph] local knowledge', e));
        }
        this.changed();
        return x;
      },
      (e) => {
        if (!current()) return null;
        if (g && g.status === 'cancelled') {
          this.changed();
          return null;
        }
        this.notify('OpenDevv-Graph could not index this repo: ' + ((e && e.message) || e));
        this.changed();
        return null;
      },
    );
  },
  /**
   * The pre-run lookup. Opens the overlay, indexes if needed (25 s cap), ranks what the request touches, lights the
   * nodes over ~1.6 s and returns the context section. Never throws: a failure becomes a warning step.
   */
  async graphStep(this: OpenDevvStore, turn: Turn, text: string, step: (id: string, patch: any) => void, signal?: AbortSignal): Promise<string> {
    const t0 = Date.now();
    const ready = this.graphNow();
    step('graph', { state: 'running', sub: ready && ready.status === 'ready' ? 'querying the code graph' : 'indexing the repository' });
    if (this.es.graphOverlay !== false) this.gxOpen({ open: true, mode: 'lookup', turnId: turn.id, pinned: false, sel: null, litN: 0 });
    try {
      const g = await Promise.race([this.graphSync(false), sleep(25000, signal).then(() => null)]);
      const now = g || this.graphNow();
      if (!g || g.status !== 'ready') throw new Error(now && now.status === 'cancelled' ? 'indexing was cancelled' : g && g.error ? g.error : 'the index is not ready yet (still building)');
      const r = graphLookup(g, text, { keywords: (turn.brief && (turn.brief as any).keywords) || [] });
      turn.graphLookup = r;
      g.light(r.lit, 'lookup');
      step('graph', { state: 'running', sub: `${r.files.length} files · ${r.symbols.length} symbols found` });
      // light the nodes in waves so the user sees what the prompt reaches; a hidden tab skips the animation, because
      // browsers throttle timers in background tabs (to one per second, or one per minute after a while)
      const total = r.lit.length;
      const visible = typeof document === 'undefined' || !document.hidden;
      const waves = visible && this.eui.gx.open ? 12 : 0;
      for (let i = 1; i <= waves; i++) {
        if (this.eui.gx.turnId === turn.id) this.eui.gx.litN = Math.ceil((total * i) / waves);
        this.changed();
        await sleep(130, signal);
        if (typeof document !== 'undefined' && document.hidden) break;
      }
      if (this.eui.gx.turnId === turn.id) this.eui.gx.litN = total;
      step('graph', { state: 'done', ms: Date.now() - t0, sub: `${r.files.length} files · ${r.symbols.length} symbols · ${r.processes.length} flows` });
      this.gxAutoClose(3500);
      return r.context;
    } catch (e) {
      if (signal && signal.aborted) throw e;
      step('graph', { state: 'warn', ms: Date.now() - t0, sub: 'skipped · ' + String((e as Error).message || e).slice(0, 80) });
      this.gxAutoClose(2500);
      return '';
    }
  },
  gxOpen(this: OpenDevvStore, patch: Partial<GxState>): void {
    clearTimeout(this._gxTimer);
    this.eui.gx = { ...(this.eui.gx || {}), ...patch };
    this.changed();
  },
  /** Opens the overlay for a turn's lookup (or the full graph). Opened by the user, so it stays until closed. */
  openGraph(this: OpenDevvStore, turnId?: string | null, mode?: 'lookup' | 'full'): void {
    if (!this.es.graph) {
      this.notify('Turn on "Graph for repo" in Settings to use OpenDevv-Graph');
      return;
    }
    const s = this.session;
    const turn = turnId && s ? (s.turns || []).find((t: Turn) => t.id === turnId) : null;
    const lit = turn && turn.graphLookup ? turn.graphLookup.lit.length : 0;
    this.gxOpen({ open: true, mode: mode || (turn && turn.graphLookup ? 'lookup' : 'full'), turnId: turn ? turn.id : null, pinned: true, sel: null, litN: lit, glossy: false, ask: false });
    if (!this.graphNow()) this.graphSync(false);
  },
  /** The header graph icon: the whole repository in the glossy style. Turns the graph on first when it is off. */
  openGraphView(this: OpenDevvStore): void {
    if (!this.ws) {
      this.notify('Open a repository to see its code graph');
      return;
    }
    if (!this.es.graph) this.setE('graph', true);
    this.gxOpen({ open: true, mode: 'full', turnId: null, pinned: true, sel: null, litN: 0, glossy: true, details: false, ask: false, build: false });
    const g = this.graphNow();
    if (!g || g.status === 'cancelled') this.graphSync(false);
  },
  closeGraph(this: OpenDevvStore): void {
    clearTimeout(this._gxTimer);
    this.eui.gx = { ...this.eui.gx, open: false, pinned: false, hover: false, glossy: false, ask: false, details: false };
    this.changed();
  },
  /**
   * Decides, half a second into the first index of a repository, whether to show it building up: only while it is
   * still running, on AI Coding, for at least BUILD_UP_MIN_FILES files, and when fewer than 80% of the files read so
   * far came from the parse cache.
   */
  gbConsider(this: OpenDevvStore, g: CodeGraph): void {
    BUILD_UP_SEEN.add(g);
    setTimeout(() => {
      if (this.disposed || this.graphNow() !== g || g.status !== 'indexing' || this.eui.page !== 'code' || g.files.length < BUILD_UP_MIN_FILES) return;
      const p = g.progress;
      if ((p.done || 0) >= 24 && (p.cached || 0) / p.done > 0.8) return;
      this.eui.gx = { ...this.eui.gx, build: true };
      this.changed();
    }, BUILD_UP_AFTER_MS);
  },
  /** Cancel in the build-up view: stops this store's wait on the index (and the run, when nothing else needs it). */
  gbCancel(this: OpenDevvStore): void {
    (this as any)._gxStop?.abort();
    this.gbClose();
  },
  gbClose(this: OpenDevvStore): void {
    this.eui.gx = { ...this.eui.gx, build: false };
    this.changed();
  },
  /** Ask or Explore from the finished build-up: the glossy graph view, with the chat drawer open for Ask. */
  gbOpen(this: OpenDevvStore, ask: boolean): void {
    this.gxOpen({ open: true, mode: 'full', turnId: null, pinned: true, sel: null, litN: 0, glossy: true, details: !ask, ask, build: false });
  },
  /** Closes an auto-opened overlay after `ms`, unless it was pinned or the pointer is on it. */
  gxAutoClose(this: OpenDevvStore, ms: number): void {
    clearTimeout(this._gxTimer);
    this._gxTimer = setTimeout(() => {
      const gx = this.eui.gx;
      if (!gx.open || gx.pinned) return;
      if (gx.hover) {
        this.gxAutoClose(1500);
        return;
      }
      this.closeGraph();
    }, ms);
  },
};

export type GraphStoreMethods = typeof graphStoreMethods;
