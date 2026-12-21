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
// Version 7 keeps a Python function whole when a string or bracket in it closes at the start of a line.
const CACHE_V = 7;
// Larger parse caches are written in parts of this many files, so no single write clones every file's facts.
const CACHE_PART = 400;
const cachePart = (repoId: string, i: number): string => `graph:${repoId}:${i}`;
type CacheEntry = { size: number; hash: string; facts: FileFacts };

export type GraphEvent = { type: 'progress' | 'ready' | 'error' | 'cancelled' | 'lit' | 'dropped' };

/** Lets the page paint and take input between long steps. A message-channel task is not throttled the way timers are
 * in a background tab, and mocked timers in tests cannot stall it; hosts without one fall back to a timer. */
const yieldToPage = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') return void setTimeout(resolve, 0);
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });

const cancelled = (): Error => Object.assign(new Error('Indexing cancelled'), { name: 'AbortError' });

type Listed = { path: string; size: number };
const listedOrder = (a: Listed, b: Listed): number => Number(langOf(a.path) === 'other') - Number(langOf(b.path) === 'other') || a.path.localeCompare(b.path);

/** Splits `budget` fairly across the folders at `depth` (smaller folders keep all their files, the rest share what is
 * left), then does the same inside each folder. Files directly in a folder take the alphabetical first. */
function fairShare(files: Listed[], budget: number, depth: number): Listed[] {
  if (files.length <= budget) return files;
  const groups = new Map<string, Listed[]>();
  for (const f of files) {
    const segs = f.path.split('/');
    const key = segs.length - 1 > depth ? segs[depth] : '';
    const group = groups.get(key);
    if (group) group.push(f);
    else groups.set(key, [f]);
  }
  const here = groups.get('');
  if (groups.size === 1 && !here) return fairShare(files, budget, depth + 1);
  const order = [...groups.values()].sort((a, b) => a.length - b.length);
  const out: Listed[] = [];
  let left = budget;
  order.forEach((group, i) => {
    const share = Math.min(group.length, Math.floor(left / (order.length - i)));
    out.push(...(group === here ? group.slice(0, share) : fairShare(group, share, depth + 1)));
    left -= share;
  });
  return out;
}

/**
 * Files worth parsing, code first, within the caps. Over the file cap the picking is breadth-first: every top-level
 * folder gets a fair share, and so does every folder inside it, so a large repository is not cut off alphabetically.
 */
export function pickFiles(all: Listed[], max = MAX_FILES): { keep: Listed[]; skipped: number; truncated: boolean } {
  const ok = all.filter((f) => INDEXABLE.test(f.path) && !LOCKFILE.test(f.path) && !/\.min\.(js|css)$|(^|\/)(dist|build|out|coverage|vendor)\//.test(f.path) && f.size <= MAX_BYTES);
  ok.sort(listedOrder);
  if (ok.length <= max) return { keep: ok, skipped: all.length - ok.length, truncated: false };
  const code = ok.filter((f) => langOf(f.path) !== 'other');
  const kept = fairShare(code, max, 0);
  if (kept.length < max) kept.push(...fairShare(ok.filter((f) => langOf(f.path) === 'other'), max - kept.length, 0));
  kept.sort(listedOrder);
  return { keep: kept, skipped: all.length - kept.length, truncated: true };
}

const PREVIEW_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx'];

/** A cheap preview of where an import points: a relative specifier joined to the importing file's folder and matched
 * against the listing. Package, alias and language-specific imports wait for the real resolution. */
export function previewImport(from: string, spec: string, known: Set<string>): string | null {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return null;
  const parts = from.split('/');
  parts.pop();
  for (const seg of spec.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  const base = parts.join('/');
  for (const stem of base.endsWith('.js') ? [base, base.slice(0, -3)] : [base]) for (const ext of PREVIEW_EXT) if (known.has(stem + ext)) return stem + ext;
  return null;
}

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
  status: 'idle' | 'indexing' | 'ready' | 'error' | 'cancelled' = 'idle';
  /** Every file the current index run has handled, in order, and the preview import edges found so far, so a view
   * that opens mid-run (BuildUp.tsx) can catch up before it follows the progress events. */
  trail: { files: { path: string; symbols: number; cached: boolean }[]; links: [string, string][] } = { files: [], links: [] };
  /** Bumped by each rebuild; a stepped rebuild that is overtaken publishes nothing. */
  private buildSeq = 0;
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
  private step(phase: GraphProgress['phase'], done: number, total: number, note = '', extra: Partial<GraphProgress> = {}): void {
    // The run's totals carry over to the later phases; the batch lists (recent, links) do not.
    const { symbols, parsed, cached, skipped } = this.progress;
    this.progress = { phase, done, total, note, symbols, parsed, cached, skipped, ...extra };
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

  /** Files worth parsing, code first, within the caps (see pickFiles). */
  private pick(all: { path: string; size: number }[]): { keep: { path: string; size: number }[]; skipped: number; truncated: boolean } {
    return pickFiles(all);
  }

  /** The parse cache: one record for small repositories, or a head that names its parts (see saveCache). */
  private async readCache(): Promise<Record<string, CacheEntry>> {
    const head = await kv.get<{ v: number; files?: Record<string, CacheEntry>; parts?: number }>('graph:' + this.repoId);
    if (head?.v !== CACHE_V) return {};
    if (head.files) return head.files;
    const parts = await Promise.all(Array.from({ length: head.parts || 0 }, (_, i) => kv.get<Record<string, CacheEntry>>(cachePart(this.repoId, i))));
    return Object.assign({}, ...parts.map((p) => p || {}));
  }

  /** Writes the parse cache after the graph is ready, in parts with a pause between them, and the head last. Entries
   * are checked by content hash when read, so parts left by an earlier run can never supply stale facts. */
  private async saveCache(files: Record<string, CacheEntry>): Promise<void> {
    const paths = Object.keys(files);
    if (paths.length <= CACHE_PART) return kv.set('graph:' + this.repoId, { v: CACHE_V, files });
    const parts = Math.ceil(paths.length / CACHE_PART);
    for (let i = 0; i < parts; i++) {
      await yieldToPage();
      if (RETIRED.has(this)) return;
      const part: Record<string, CacheEntry> = {};
      for (const p of paths.slice(i * CACHE_PART, (i + 1) * CACHE_PART)) part[p] = files[p];
      await kv.set(cachePart(this.repoId, i), part);
    }
    if (!RETIRED.has(this)) await kv.set('graph:' + this.repoId, { v: CACHE_V, parts });
  }

  async index(ws: WorkspaceLike, signal?: AbortSignal): Promise<void> {
    const t0 = performance.now();
    const revision = ++this.inputRevision;
    this.status = 'indexing';
    this.error = '';
    this.progress = { phase: 'listing', done: 0, total: 0, note: '' };
    this.trail = { files: [], links: [] };
    this.step('listing', 0, 0, 'listing files');
    try {
      const { keep, skipped, truncated } = this.pick(ws.list());
      this.files = keep;
      const code = keep.filter((f) => langOf(f.path) !== 'other');
      // Publish the listing: a view can draw the folders and files before any of them is read.
      this.step('listing', 0, code.length, `${keep.length} files`, { symbols: 0, parsed: 0, cached: 0, skipped });
      const cacheRead = this.readCache();
      // storage can hang (blocked IndexedDB, sandboxed frames): never wait more than 1.5 s for the cache
      let cancelLimit: () => void = () => {};
      const limit = new Promise<undefined>(resolve => {
        const timer = setTimeout(() => resolve(undefined), 1500);
        cancelLimit = () => clearTimeout(timer);
      });
      const cached = (await Promise.race([cacheRead, limit]).finally(cancelLimit)) || {};
      const facts = new Map<string, FileFacts>();
      let parsed = 0;
      let reused = 0;
      let done = 0;
      const remote = ws.kind === 'github';
      const queue = [...code];
      // The batch since the last progress event: its paths and preview imports, plus the run's symbol count.
      const known = new Set(keep.map((f) => f.path));
      const trail = this.trail;
      let recent: string[] = [];
      let links: [string, string][] = [];
      let symbols = 0;
      const record = (path: string, ff: FileFacts | undefined, hit: boolean): void => {
        const n = ff ? ff.symbols.length : 0;
        symbols += n;
        recent.push(path);
        trail.files.push({ path, symbols: n, cached: hit });
        for (const im of ff ? ff.imports : []) {
          const to = previewImport(path, im.spec, known);
          if (to && to !== path) links.push([path, to]), trail.links.push([path, to]);
        }
      };
      const report = (note: string): void => {
        this.step('reading', done, code.length, note, { symbols, parsed, cached: reused, recent, links });
        recent = [];
        links = [];
      };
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
          let hit = false;
          if (text !== undefined) {
            if (c && c.hash === hashText(text)) {
              facts.set(f.path, c.facts);
              reused++;
              hit = true;
            } else {
              if (code.length >= 24 && typeof Worker !== 'undefined') parser ??= openParser(signal);
              facts.set(f.path, parser ? await parser.parse(f.path, text) : parseFile(f.path, text));
              parsed++;
            }
          }
          record(f.path, facts.get(f.path), hit);
          done++;
          if (done % 24 === 0) {
            report(f.path);
            await yieldToPage();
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
      if (recent.length) report(recent[recent.length - 1]);
      // Resolution, clusters, flows and search, with a pause between stages so the page keeps painting.
      await this.rebuildInSteps(facts, keep, signal);
      this.stats = { ...this.stats, parsed, cached: reused, skipped, truncated, ms: Math.round(performance.now() - t0) };
      this.publishedRevision = revision;
      this.status = 'ready';
      this.builtAt = Date.now();
      if (revision === this.inputRevision) this.dirty.clear();
      this.step('done', code.length, code.length, '');
      this.emit('ready');
      const sizeOf = new Map(keep.map((k) => [k.path, k.size]));
      const files: Record<string, CacheEntry> = {};
      for (const [p, ff] of facts) files[p] = { size: sizeOf.get(p) ?? ff.size, hash: ff.hash, facts: ff };
      if (!RETIRED.has(this)) void this.saveCache(files);
    } catch (e) {
      if (signal?.aborted) {
        // Cancelled by the caller: a distinct state, not an error, and nothing is published or cached.
        this.status = 'cancelled';
        this.error = '';
        this.step('cancelled', this.progress.done, this.progress.total, 'Indexing cancelled');
        this.emit('cancelled');
        throw cancelled();
      }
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
    // The graph stays ready while it rebuilds: the new layers replace the old ones together, and a newer pass wins.
    if (!(await this.rebuildInSteps(facts, files))) return;
    this.publishedRevision = revision;
    if (revision === this.inputRevision) this.dirty.clear();
    this.stats.ms = Math.round(performance.now() - t0);
    this.builtAt = Date.now();
    this.emit('ready');
  }

  /** Resolution, clusters, flows and search, from the current facts, in one go. */
  rebuild(): void {
    this.buildSeq++;
    const stages = this.stages(this.facts, this.files);
    let r = stages.next();
    while (!r.done) r = stages.next();
    r.value();
  }

  /** The same rebuild with a pause before each stage, so a large repository never blocks the page for the whole
   * post-read work. Resolves false, publishing nothing, when a newer rebuild started meanwhile. */
  async rebuildInSteps(facts: Map<string, FileFacts> = this.facts, files: { path: string; size: number }[] = this.files, signal?: AbortSignal): Promise<boolean> {
    const seq = ++this.buildSeq;
    const stages = this.stages(facts, files);
    for (let r = stages.next(); ; r = stages.next()) {
      if (r.done) {
        r.value();
        return true;
      }
      await yieldToPage();
      signal?.throwIfAborted();
      if (seq !== this.buildSeq) return false;
    }
  }

  /**
   * The derived layers, one stage per step: resolve, cluster, flows, search. Each stage works on locals and the
   * returned commit publishes them all at once, so a reader never sees nodes from one build with clusters of another.
   */
  private *stages(facts: Map<string, FileFacts>, files: { path: string; size: number }[]): Generator<void, () => void> {
    this.step('resolving', 0, 0, 'resolving imports and calls');
    yield;
    const built = buildGraph(facts, files);
    const out = new Map<string, GraphEdge[]>();
    const inc = new Map<string, GraphEdge[]>();
    for (const e of built.edges) {
      const o = out.get(e.from);
      if (o) o.push(e);
      else out.set(e.from, [e]);
      const i = inc.get(e.to);
      if (i) i.push(e);
      else inc.set(e.to, [e]);
    }
    this.step('clustering', 0, 0, 'finding clusters');
    yield;
    const communities = cluster(built.nodes, built.edges);
    this.step('flows', 0, 0, 'tracing execution flows');
    yield;
    const processes = detectProcesses(built.nodes, out, inc);
    const procOf = new Map<string, string[]>();
    for (const p of processes)
      for (const s of p.steps) {
        const a = procOf.get(s);
        if (a) a.push(p.id);
        else procOf.set(s, [p.id]);
      }
    this.step('search', 0, 0, 'building search');
    yield;
    const search = new SearchIndex(built.nodes, facts);
    const rank = new RankGraph(built.nodes, built.edges);
    let folders = 0;
    let symbols = 0;
    for (const n of built.nodes.values()) {
      if (n.kind === 'Folder') folders++;
      else if (n.kind !== 'File') symbols++;
    }
    return () => {
      this.facts = facts;
      this.files = files;
      this.nodes = built.nodes;
      this.edges = built.edges;
      this.unresolved = built.unresolved;
      this.ambiguous = built.ambiguous;
      this.out = out;
      this.inc = inc;
      this.communities = communities;
      this.processes = processes;
      this.procOf = procOf;
      this.search = search;
      this.rank = rank;
      this.stats = { ...this.stats, files: files.length, folders, symbols, edges: built.edges.length, communities: communities.length, processes: processes.length };
      this.version++;
    };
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
/** One index run shared by its callers: `stop` aborts the run itself, `waiting` counts callers that passed a signal
 * and have not aborted, `held` marks a caller without a signal (the run then always finishes). */
type SharedRun = { run: Promise<CodeGraph>; stop: AbortController; waiting: number; held: boolean };
const PENDING = new WeakMap<CodeGraph, SharedRun>();
const RETIRED = new WeakSet<CodeGraph>();

/** One caller's view of a shared run. Aborting stops only this caller's wait, unless it was the last one waiting:
 * then the run is cancelled too, and the caller settles once the graph reads 'cancelled'. */
function joinRun(shared: SharedRun, signal?: AbortSignal): Promise<CodeGraph> {
  if (!signal) {
    shared.held = true;
    return shared.run;
  }
  if (signal.aborted) return Promise.reject(cancelled());
  shared.waiting++;
  return new Promise<CodeGraph>((resolve, reject) => {
    const abort = (): void => {
      shared.waiting--;
      if (shared.waiting > 0 || shared.held) return reject(cancelled());
      shared.stop.abort();
      shared.run.then(() => reject(cancelled()), () => reject(cancelled()));
    };
    signal.addEventListener('abort', abort, { once: true });
    shared.run.then(
      (g) => (signal.removeEventListener('abort', abort), resolve(g)),
      (e) => (signal.removeEventListener('abort', abort), reject(e)),
    );
  });
}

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

/**
 * Ready graph for the workspace, indexing it first when needed. Concurrent callers share one run; each caller's
 * signal ends only its own wait, and the run stops when every caller still waiting has aborted (see joinRun).
 */
export function ensureGraph(ws: WorkspaceLike, o: { force?: boolean; signal?: AbortSignal } = {}): Promise<CodeGraph> {
  const have = graphFor(ws);
  if (have && have.status === 'ready' && !o.force) return Promise.resolve(have);
  const p = have && PENDING.get(have);
  // A run already being cancelled cannot serve a new caller: that caller gets the next run once this one settles.
  if (p && p.stop.signal.aborted) {
    const next = (): Promise<CodeGraph> => (o.signal?.aborted ? Promise.reject(cancelled()) : ensureGraph(ws, o));
    return p.run.then(next, next);
  }
  if (p) return joinRun(p, o.signal);
  const g = have || new CodeGraph(ws.id, ws.name, ws.kind);
  const previous = REG.get(ws.id);
  if (previous && previous !== g) RETIRED.add(previous);
  OWNED.set(ws, g);
  REG.set(ws.id, g);
  const stop = new AbortController();
  const shared: SharedRun = { run: Promise.resolve(g), stop, waiting: 0, held: false };
  shared.run = g
    .index(ws, stop.signal)
    .then(() => g)
    .finally(() => PENDING.delete(g));
  PENDING.set(g, shared);
  return joinRun(shared, o.signal);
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
/** Every storage key of a repository's parse cache: the head record and each part a large cache is written in. */
export function graphCacheKeys(id: string): string[] {
  return ['graph:' + id, ...Array.from({ length: Math.ceil(MAX_FILES / CACHE_PART) }, (_, i) => cachePart(id, i))];
}

export function dropGraph(id: string): void {
  const g = REG.get(id);
  REG.delete(id);
  if (g) RETIRED.add(g);
  for (const key of graphCacheKeys(id)) kv.del(key);
  if (g) g.emit('dropped');
}
