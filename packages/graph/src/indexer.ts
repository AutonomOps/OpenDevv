/**
 * opendevv-graph/indexer.ts
 *
 * CodeGraph: one indexed repository. `index(ws)` lists the workspace, reads and parses code files (parse facts are
 * cached in IndexedDB by content hash, including remote workspaces with local edits), then
 * resolves the graph, clusters it, traces flows and builds the search indexes. `refresh(ws, paths)` re-parses only
 * the touched files and rebuilds the derived layers. A small registry keeps one graph per workspace id, and
 * `graphConfig` carries the user's switches to the engine (OpenDevv-v0 has no access to OpenDevv's settings).
 */
import type { Community, FileFacts, GraphEdge, GraphNode, GraphProgress, GraphStats, Process } from './types';
import { INDEXABLE, LOCKFILE, langOf, parseFile } from './parse';
import { openParser } from './input';
import { buildGraph } from './resolve';
import { cluster } from './community';
import { detectProcesses } from './process';
import { RankGraph, SearchIndex } from './search';
import { hashText } from './scan';
import { kv } from '../../workspaces/src/kv';

/** The slice of a Workspace the indexer needs. */
export interface WorkspaceLike {
  id: string;
  name: string;
  kind: string;
  list(): { path: string; size: number }[];
  has(p: string): boolean;
  read(p: string): Promise<string>;
  on?(fn: (change: any) => void): () => void;
}

export const MAX_FILES = 4000;
export const MAX_BYTES = 400 * 1024;
// Version 5 keeps concatenated URL parameters in request facts.
const CACHE_V = 5;

export type GraphEvent = { type: 'progress' | 'ready' | 'error' | 'lit' | 'dropped' };

export class CodeGraph {
  repoId: string;
  repoName: string;
  kind: string;
  nodes = new Map<string, GraphNode>();
  edges: GraphEdge[] = [];
  out = new Map<string, GraphEdge[]>();
  inc = new Map<string, GraphEdge[]>();
  facts = new Map<string, FileFacts>();
  files: { path: string; size: number }[] = [];
  communities: Community[] = [];
  processes: Process[] = [];
  /** symbol id → ids of the processes it takes part in */
  procOf = new Map<string, string[]>();
  search: SearchIndex | null = null;
  rank: RankGraph | null = null;
  status: 'idle' | 'indexing' | 'ready' | 'error' = 'idle';
  progress: GraphProgress = { phase: 'listing', done: 0, total: 0, note: '' };
  error = '';
  stats: GraphStats = { files: 0, folders: 0, symbols: 0, edges: 0, communities: 0, processes: 0, parsed: 0, cached: 0, skipped: 0, truncated: false, ms: 0 };
  builtAt = 0;
  version = 0;
  unresolved = 0;
  ambiguous = 0;
  /** Files changed in the workspace since the graph last saw them. */
  dirty = new Set<string>();
  private inputRevision = 0;
  private publishedRevision = 0;
  /** A disposed watcher cannot finish its pending refresh. Never expose
   * evidence from that stale snapshot to a different workspace. */
  get current(): boolean {
    return this.status === 'ready' && this.inputRevision === this.publishedRevision;
  }
  /** The nodes most recently lit by a lookup or an agent's graph tool. */
  lit: { ids: string[]; at: number; source: string } = { ids: [], at: 0, source: '' };
  private listeners = new Set<(e: GraphEvent) => void>();

  constructor(repoId: string, repoName: string, kind: string) {
    this.repoId = repoId;
    this.repoName = repoName;
    this.kind = kind;
  }

  on(fn: (e: GraphEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(type: GraphEvent['type']): void {
    this.listeners.forEach((fn) => {
      try {
        fn({ type });
      } catch (e) {
        console.error('[opendevv-graph] listener', e);
      }
    });
  }
  private step(phase: GraphProgress['phase'], done: number, total: number, note = ''): void {
    this.progress = { phase, done, total, note };
    this.emit('progress');
  }
  /** Lights nodes (a lookup or a graph tool call) so the overlay can show what is being used. */
  light(ids: string[], source: string): void {
    this.lit = { ids: [...new Set(ids)].filter((id) => this.nodes.has(id)).slice(0, 240), at: Date.now(), source };
    this.emit('lit');
  }

  /** An edit can invalidate a pending read even if this path was already dirty. */
  invalidate(path?: string): void {
    this.inputRevision++;
    if (path) this.dirty.add(path);
  }

  /** Files worth parsing, code first, within the caps. */
  private pick(all: { path: string; size: number }[]): { keep: { path: string; size: number }[]; skipped: number; truncated: boolean } {
    const ok = all.filter((f) => INDEXABLE.test(f.path) && !LOCKFILE.test(f.path) && !/\.min\.(js|css)$|(^|\/)(dist|build|out|coverage|vendor)\//.test(f.path) && f.size <= MAX_BYTES);
    ok.sort((a, b) => Number(langOf(a.path) === 'other') - Number(langOf(b.path) === 'other') || a.path.localeCompare(b.path));
    return { keep: ok.slice(0, MAX_FILES), skipped: all.length - Math.min(ok.length, MAX_FILES), truncated: ok.length > MAX_FILES };
  }

  async index(ws: WorkspaceLike, signal?: AbortSignal): Promise<void> {
    const t0 = performance.now();
    const revision = ++this.inputRevision;
    this.status = 'indexing';
    this.error = '';
    this.step('listing', 0, 0, 'listing files');
    try {
      const { keep, skipped, truncated } = this.pick(ws.list());
      this.files = keep;
      const cacheRead = kv.get<{ v: number; files: Record<string, { size: number; hash: string; facts: FileFacts }> }>('graph:' + this.repoId);
      // storage can hang (blocked IndexedDB, sandboxed frames): never wait more than 1.5 s for the cache
      let cancelLimit: () => void = () => {};
      const limit = new Promise<undefined>(resolve => {
        const timer = setTimeout(() => resolve(undefined), 1500);
        cancelLimit = () => clearTimeout(timer);
      });
      const cache = await Promise.race([cacheRead, limit]).finally(cancelLimit);
      const cached = cache?.v === CACHE_V ? cache.files : {};
      const code = keep.filter((f) => langOf(f.path) !== 'other');
      const facts = new Map<string, FileFacts>();
      let parsed = 0;
      let reused = 0;
      let done = 0;
      const remote = ws.kind === 'github';
      const queue = [...code];
      // Keep small indexes and the Node CLI on the synchronous parser.
      // Only start a worker for an actual cache miss.
      let closed = false;
      let parser: ReturnType<typeof openParser> | undefined;
      const readNext = async (): Promise<void> => {
        while (queue.length) {
          if (signal?.aborted) throw new Error('Indexing stopped');
          const f = queue.shift()!;
          const c = cached[f.path];
          let text: string | undefined;
          try {
            // A rename or branch change can leave the byte count unchanged.
            // Workspace.read already caches downloaded source within a session.
            text = await ws.read(f.path);
          } catch {
            /* unreadable file: it stays a plain file node */
          }
          // Another reader may have failed while a remote read was pending.
          if (closed) return;
          if (signal?.aborted) throw new Error('Indexing stopped');
          if (text !== undefined) {
            if (c && c.hash === hashText(text)) {
              facts.set(f.path, c.facts);
              reused++;
            } else {
              if (code.length >= 24 && typeof Worker !== 'undefined') parser ??= openParser(signal);
              facts.set(f.path, parser ? await parser.parse(f.path, text) : parseFile(f.path, text));
              parsed++;
            }
          }
          done++;
          if (done % 24 === 0) {
            this.step('reading', done, code.length, f.path);
            await new Promise((r) => setTimeout(r, 0));
          }
        }
      };
      try {
        await Promise.all(Array.from({ length: remote ? 6 : 12 }, readNext));
      } finally {
        closed = true;
        queue.length = 0;
        parser?.close();
      }
      signal?.throwIfAborted();
      this.facts = facts;
      this.rebuild();
      this.stats = { ...this.stats, parsed, cached: reused, skipped, truncated, ms: Math.round(performance.now() - t0) };
      this.publishedRevision = revision;
      this.status = 'ready';
      this.builtAt = Date.now();
      if (revision === this.inputRevision) this.dirty.clear();
      this.step('done', code.length, code.length, '');
      this.emit('ready');
      const sizeOf = new Map(keep.map((k) => [k.path, k.size]));
      const files: Record<string, { size: number; hash: string; facts: FileFacts }> = {};
      for (const [p, ff] of facts) files[p] = { size: sizeOf.get(p) ?? ff.size, hash: ff.hash, facts: ff };
      if (!RETIRED.has(this)) kv.set('graph:' + this.repoId, { v: CACHE_V, files });
    } catch (e) {
      this.status = 'error';
      this.error = (e as Error).message || String(e);
      this.step('error', 0, 0, this.error);
      this.emit('error');
      throw e;
    }
  }

  /** Re-parses the given paths (deleted ones drop out) and rebuilds the derived layers. */
  async refresh(ws: WorkspaceLike, paths: string[]): Promise<void> {
    if (this.status !== 'ready') return;
    const t0 = performance.now();
    // A newer pass takes over all outstanding paths. Stage facts locally so
    // a slower read can neither overwrite that pass nor clear a later edit.
    const revision = ++this.inputRevision;
    paths.forEach(p => this.dirty.add(p));
    const files = this.pick(ws.list()).keep;
    const keep = new Set(files.map((f) => f.path));
    const facts = new Map(this.facts);
    for (const p of this.dirty) {
      if (!ws.has(p) || !keep.has(p)) {
        facts.delete(p);
        continue;
      }
      if (langOf(p) === 'other') continue;
      try {
        facts.set(p, parseFile(p, await ws.read(p)));
      } catch {
        facts.delete(p);
      }
      if (revision !== this.inputRevision || RETIRED.has(this)) return;
    }
    for (const p of facts.keys()) if (!keep.has(p)) facts.delete(p);
    this.files = files;
    this.facts = facts;
    this.rebuild();
    this.publishedRevision = revision;
    if (revision === this.inputRevision) this.dirty.clear();
    this.stats.ms = Math.round(performance.now() - t0);
    this.builtAt = Date.now();
    this.emit('ready');
  }

  /** Resolution, clusters, flows and search, from the current facts. */
  rebuild(): void {
    this.step('resolving', 0, 0, 'resolving imports and calls');
    const built = buildGraph(this.facts, this.files);
    this.nodes = built.nodes;
    this.edges = built.edges;
    this.unresolved = built.unresolved;
    this.ambiguous = built.ambiguous;
    this.out = new Map();
    this.inc = new Map();
    for (const e of this.edges) {
      const o = this.out.get(e.from);
      if (o) o.push(e);
      else this.out.set(e.from, [e]);
      const i = this.inc.get(e.to);
      if (i) i.push(e);
      else this.inc.set(e.to, [e]);
    }
    this.step('clustering', 0, 0, 'finding clusters');
    this.communities = cluster(this.nodes, this.edges);
    this.step('flows', 0, 0, 'tracing execution flows');
    this.processes = detectProcesses(this.nodes, this.out, this.inc);
    this.procOf = new Map();
    for (const p of this.processes)
      for (const s of p.steps) {
        const a = this.procOf.get(s);
        if (a) a.push(p.id);
        else this.procOf.set(s, [p.id]);
      }
    this.step('search', 0, 0, 'building search');
    this.search = new SearchIndex(this.nodes, this.facts);
    this.rank = new RankGraph(this.nodes, this.edges);
    let folders = 0;
    let symbols = 0;
    for (const n of this.nodes.values()) {
      if (n.kind === 'Folder') folders++;
      else if (n.kind !== 'File') symbols++;
    }
    this.stats = { ...this.stats, files: this.files.length, folders, symbols, edges: this.edges.length, communities: this.communities.length, processes: this.processes.length };
    this.version++;
  }

  /* small helpers used by the tools */
  node(id: string): GraphNode | undefined {
    return this.nodes.get(id);
  }
  outgoing(id: string, types?: string[]): GraphEdge[] {
    const a = this.out.get(id) || [];
    return types ? a.filter((e) => types.includes(e.type)) : a;
  }
  incoming(id: string, types?: string[]): GraphEdge[] {
    const a = this.inc.get(id) || [];
    return types ? a.filter((e) => types.includes(e.type)) : a;
  }
  processById(id: string): Process | undefined {
    return this.processes.find((p) => p.id === id);
  }
}

/* ═════════════════════════════════════ registry and switches ═════════════════════════════════════ */

/** The user's OpenDevv-Graph switches, set by the OpenDevv store and read by the engine. */
export const graphConfig = { enabled: false, overlay: true, tools: true, impact: true };
export function setGraphConfig(p: Partial<typeof graphConfig>): void {
  // An index can be refreshing when the user turns the graph off. Revoke
  // those grants too so they cannot reappear when the worker finishes.
  if (p.enabled === false) for (const g of REG.values()) shared.delete(g);
  Object.assign(graphConfig, p);
}

const REG = new Map<string, CodeGraph>();
// Persistent IDs identify the parse cache. Open workspaces (and their grants) have a shorter lifetime.
const OWNED = new WeakMap<WorkspaceLike, CodeGraph>();
const PENDING = new WeakMap<CodeGraph, Promise<CodeGraph>>();
const RETIRED = new WeakSet<CodeGraph>();

// Approval belongs to this live index, never a display name, a cache entry
// or a persisted workspace ID. Reopening a folder creates a fresh graph.
const shared = new WeakSet<CodeGraph>();
export function shareGraph(graph: CodeGraph, allow: boolean): boolean {
  if (!allow) return shared.delete(graph);
  if (REG.get(graph.repoId) !== graph || !graph.current) return false;
  shared.add(graph);
  return true;
}

export function isShared(graph: CodeGraph): boolean {
  return graph.current && REG.get(graph.repoId) === graph && shared.has(graph);
}

/** Only these graphs may be queried from another workspace in this page. */
export function allGraphs(): CodeGraph[] {
  return [...REG.values()].filter(isShared);
}

/** Pass the workspace itself for live operations. IDs are also supported for repository lookups. */
export function graphFor(workspace?: string | WorkspaceLike | null): CodeGraph | null {
  if (!workspace) return null;
  if (typeof workspace === 'string') return REG.get(workspace) || null;
  const graph = OWNED.get(workspace);
  return graph && REG.get(workspace.id) === graph ? graph : null;
}

/** Ready graph for the workspace, indexing it first when needed (concurrent callers share one run). */
export function ensureGraph(ws: WorkspaceLike, o: { force?: boolean; signal?: AbortSignal } = {}): Promise<CodeGraph> {
  const have = graphFor(ws);
  if (have && have.status === 'ready' && !o.force) return Promise.resolve(have);
  const p = have && PENDING.get(have);
  if (p) return p;
  const g = have || new CodeGraph(ws.id, ws.name, ws.kind);
  const previous = REG.get(ws.id);
  if (previous && previous !== g) RETIRED.add(previous);
  OWNED.set(ws, g);
  REG.set(ws.id, g);
  const run = g
    .index(ws, o.signal)
    .then(() => g)
    .finally(() => PENDING.delete(g));
  PENDING.set(g, run);
  return run;
}

/** Keeps a graph in step with workspace writes (debounced incremental refresh). Returns the unsubscribe. */
export function watchWorkspace(ws: WorkspaceLike): () => void {
  if (!ws.on) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopWaiting: (() => void) | undefined;
  let full = false;
  const flush = (): void => {
    timer = null;
    const g = graphFor(ws);
    if (!g) return;
    if (g.status !== 'ready') {
      // A slow index can outlive the debounce. Defer until the next task
      // after ready, when a forced rescan can start a new indexing promise.
      stopWaiting?.();
      stopWaiting = g.on(event => {
        if (event.type !== 'ready' && event.type !== 'dropped') return;
        stopWaiting?.();
        stopWaiting = undefined;
        if (!timer && graphFor(ws) === g) timer = setTimeout(flush, 0);
      });
      return;
    }
    if (full) {
      full = false;
      ensureGraph(ws, { force: true }).catch(() => {});
      return;
    }
    const paths = [...g.dirty];
    if (paths.length) g.refresh(ws, paths).catch((e) => console.warn('[opendevv-graph] refresh failed', e));
  };
  const unsubscribe = ws.on((ch: any) => {
    const g = graphFor(ws);
    if (!g) return;
    if (ch && (ch.type === 'write' || ch.type === 'delete' || ch.type === 'disk') && ch.path) {
      g.invalidate(ch.path);
    } else if (ch && (ch.type === 'restore' || ch.type === 'scan')) {
      full = true;
      g.invalidate();
    } else return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 900);
  });
  return () => {
    unsubscribe();
    stopWaiting?.();
    if (timer) clearTimeout(timer);
  };
}

/** Forgets a repository's graph and its cached parse facts. */
export function dropGraph(id: string): void {
  const g = REG.get(id);
  REG.delete(id);
  if (g) RETIRED.add(g);
  kv.del('graph:' + id);
  if (g) g.emit('dropped');
}
