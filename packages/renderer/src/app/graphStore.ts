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
 * The overlay's view values live in views/graphOverlay.ts.
 */
import { registerRepo } from '../../../graph/src/contracts';
import type { OpenDevvStore } from './OpenDevvStore';

/** One subscription per page to the app-wide graph style. */
let skinHooked = false;
/** One MCP postMessage bridge per page. */
let mcpHooked = false;
/** The last documents-and-media import, shown in Settings. */
let mediaStatus = '';
export const graphMediaStatus = (): string => mediaStatus;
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
}
export const gxDefault = (): GxState => ({ open: false, mode: 'lookup', turnId: null, pinned: false, hover: false, sel: null, litN: 0, kinds: [...GX_KINDS], colorBy: 'cluster' });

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
    return this.ws ? graphFor(this.ws.id) : null;
  },
  /** Applies the switches and indexes the open repo when the graph is on. Called on start, on switch and on repo change. */
  graphApply(this: OpenDevvStore): void {
    // repaint the shell when the graph style changes anywhere (Settings, a graph toolbar, another tab or frame)
    if (!skinHooked) {
      skinHooked = true;
      onGraphSkin(() => this.changed());
    }
    // MCP over postMessage: same-origin pages and frames can ask the open repository's graph (opendevv-graph/mcp.ts)
    if (!mcpHooked) {
      mcpHooked = true;
      const srv = createMcpServer({ graph: () => (this.ws ? graphFor(this.ws.id) || null : null), name: 'opendevv-graph', version: 'app' });
      window.addEventListener('message', async (e: MessageEvent) => {
        const d = e.data;
        if (!d || d.type !== 'opendevv:mcp' || !d.request || (e.origin !== location.origin && e.origin !== 'null')) return;
        const response = await srv.handle(d.request);
        if (response && e.source) (e.source as Window).postMessage({ type: 'opendevv:mcp:response', id: d.id, response }, e.origin === 'null' ? '*' : e.origin);
      });
    }
    setGraphConfig({ enabled: !!this.es.graph, overlay: this.es.graphOverlay !== false, tools: this.es.graphTools !== false, impact: this.es.graphImpact !== false });
    if (!this._gxKey) {
      this._gxKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && this.eui.gx && this.eui.gx.open) this.closeGraph();
      };
      window.addEventListener('keydown', this._gxKey);
    }
    if (this.es.graph && this.ws) this.graphSync(false);
    else if (this.eui.gx && this.eui.gx.open && !this.es.graph) this.closeGraph();
    this.changed();
  },
  /** Reads PDFs, captions, video and audio files into the open repository's knowledge layer (opendevv-graph/media.ts). */
  async graphAddMedia(this: OpenDevvStore, list: FileList | File[] | null): Promise<void> {
    const files = Array.from(list || []);
    if (!files.length) return;
    const ws = this.ws;
    const g = ws ? graphFor(ws.id) : null;
    if (!ws || !g || g.status !== 'ready') {
      mediaStatus = 'Open a repository and let OpenDevv-Graph finish indexing first.';
      this.changed();
      return;
    }
    mediaStatus = `Reading ${files.length} file${files.length > 1 ? 's' : ''}…`;
    this.changed();
    try {
      const k = await ensureKnowledge(g, (p: string) => ws.read(p));
      const items = await extractMedia(files);
      const r = addMediaToKnowledge(g, k, items);
      mediaStatus = items.length ? `${items.map((i) => `${i.path.split('/').pop()}: ${i.note}`).join(' · ')} · ${r.mentions} symbol${r.mentions === 1 ? '' : 's'} mentioned` : 'None of these files is a PDF, caption, video or audio file.';
    } catch (e) {
      mediaStatus = `Could not read the files: ${(e as Error).message || e}`;
    }
    this.changed();
  },
  /** Indexes (or re-indexes with force) the open repo and follows its progress, lit nodes and writes. */
  graphSync(this: OpenDevvStore, force = false): Promise<CodeGraph | null> {
    const ws = this.ws;
    if (!ws) return Promise.resolve(null);
    const run = ensureGraph(ws, { force });
    const g = graphFor(ws.id);
    if (g && this._gxWs !== ws.id) {
      if (this._gxUnsub) this._gxUnsub();
      if (this._gxWatch) this._gxWatch();
      this._gxWs = ws.id;
      this._gxWatch = watchWorkspace(ws);
      let raf = 0;
      this._gxUnsub = g.on((ev) => {
        if (ev.type === 'lit' && this.eui.gx.open) this.eui.gx.litN = Math.max(this.eui.gx.litN, 0);
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => this.changed());
      });
    }
    return run.then(
      (x) => {
        // contract registry: what this repository provides and consumes, recorded once per full index (before any
        // run changes it), so reviews and the harness can tell what a change breaks in other repositories
        const built = x ? `${x.repoId}@${x.builtAt}` : '';
        if (x && x.status === 'ready' && (this as any)._ctBuilt !== built) {
          (this as any)._ctBuilt = built;
          ensureKnowledge(x, (p: string) => ws.read(p))
            .then((k) => registerRepo(x, k))
            .catch((e) => console.warn('[opendevv-graph] contract registry', e));
        }
        this.changed();
        return x;
      },
      (e) => {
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
      if (!g || g.status !== 'ready') throw new Error(g && g.error ? g.error : 'the index is not ready yet (still building)');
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
    this.gxOpen({ open: true, mode: mode || (turn && turn.graphLookup ? 'lookup' : 'full'), turnId: turn ? turn.id : null, pinned: true, sel: null, litN: lit });
    if (!this.graphNow()) this.graphSync(false);
  },
  closeGraph(this: OpenDevvStore): void {
    clearTimeout(this._gxTimer);
    this.eui.gx = { ...this.eui.gx, open: false, pinned: false, hover: false };
    this.changed();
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
