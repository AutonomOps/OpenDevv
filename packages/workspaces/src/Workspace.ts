/**
 * OpenDevv-v0/workspace/Workspace.ts
 *
 * The single interface every workspace kind implements: scan, list, read, write, remove, track changes against a
 * baseline, snapshot and restore. The source object decides where bytes live (IndexedDB, disk, GitHub).
 */
import { diffStats } from './diff';
import { kv } from './kv';
import { exportText, type TextFormat } from './localfs';
import { BINARY, MAX_FILE, MAX_SCAN, normPath, skippedDir, skipPath } from './paths';

type Sandbox = { id: string; kind: string; revision?: string; files: Record<string, string> };

/* ================================================================ Workspace */
/**
 * A Workspace keeps three maps so every kind of source can be diffed, checkpointed and undone the same way:
 *   paths – every file known in the source (path -> size)
 *   base  – original content of files that have been loaded
 *   cur   – content written during this workspace's life (null = deleted)
 * Sources implement: scan(), load(path), and optionally save(path, text) / remove(path) for live disk writes.
 */
export class Workspace {
  declare id: any;
  declare kind: any;
  declare name: any;
  declare source: any;
  declare meta: Record<string, any>;
  declare paths: Map<any, any>;
  /** The binary files (images, fonts…) the last scan listed, which `paths` leaves out as no tool reads them. */
  declare binaries: Set<string>;
  declare base: Map<any, any>;
  declare cur: Map<any, any>;
  declare listeners: Set<any>;
  // Opening a folder or repository afresh never revives an old overlay.
  // Only a sandbox persists its exact bytes and revision together.
  revision: string = crypto.randomUUID();
  private restoring = false;
  private writes = 0;
  private savingDraft = false;
  private newSandbox: boolean;
  private sandboxTail = Promise.resolve();
  // Live sources can drop a file's format on deletion or replace it on conflict.
  // Keep the original format with the baseline that a downloaded patch will target.
  private baseFormats = new Map<string, TextFormat>();
  /** GitHub client attached by openGitHub() for GitHub workspaces. */
  declare gh?: any;

  constructor({ id, kind, name, source, meta = {} }: any) {
    // Only a newly allocated ID may create a record. A reopened ID must
    // never resurrect a sandbox another window has removed.
    this.newSandbox = kind === 'cloud' && !id;
    this.id = id || 'ws_' + Math.random().toString(36).slice(2, 9);
    this.kind = kind;
    this.name = name;
    this.source = source;
    this.meta = meta;
    this.paths = new Map();
    this.binaries = new Set();
    this.base = new Map();
    this.cur = new Map();
    this.listeners = new Set();
  }
  on(fn?: any) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(change?: any, committedRevision?: string) {
    if (change?.type !== 'access-lost') this.revision = committedRevision ?? crypto.randomUUID();
    this.listeners.forEach((fn) => {
      try {
        fn(change);
      } catch (e) {
        console.error(e);
      }
    });
  }

  get live() {
    return !!(this.source && this.source.save);
  } // writes reach disk immediately
  get readOnlySource() {
    return this.kind === 'local' && !this.live;
  }

  async scan() {
    if (this.restoring) throw new Error('A restore is in progress');
    // Sandbox contents already are the complete index. Scanning the empty
    // memory source would discard a published baseline and invent a revision.
    if (this.kind === 'cloud') return this.list().length;
    const revision = this.revision;
    const entries = await this.source.scan();
    if (this.restoring || this.revision !== revision) throw new Error('Files changed while scanning. Scan again.');
    this.paths = new Map();
    this.binaries = new Set();
    for (const e of entries) {
      if (!skipPath(e.path)) this.paths.set(e.path, e.size || 0);
      else if (BINARY.test(e.path) && !skippedDir(e.path)) this.binaries.add(e.path);
    }
    this.emit({ type: 'scan' });
    return this.paths.size;
  }
  list() {
    const all = new Map(this.paths);
    for (const [p, v] of this.cur) {
      if (v === null) all.delete(p);
      else all.set(p, v.length);
    }
    return [...all.entries()].map(([path, size]: any) => ({ path, size })).sort((a, b) => a.path.localeCompare(b.path));
  }
  has(p?: any) {
    p = normPath(p);
    return this.cur.has(p) ? this.cur.get(p) !== null : this.paths.has(p);
  }
  /**
   * Whether the workspace has a file, binary files included, which the file list leaves out (an image a page links).
   * true or false where that is known; null where it is not: a file in a folder scans skip (dist, vendor…), a scan
   * that stopped at its cap, or a binary file on a source that neither lists binary files nor can look one up.
   */
  async exists(path?: any): Promise<boolean | null> {
    const p = normPath(path);
    if (this.cur.has(p)) return this.cur.get(p) !== null;
    if (this.paths.has(p) || this.binaries.has(p)) return true;
    if (!p || skippedDir(p) || this.paths.size + this.binaries.size >= MAX_SCAN) return null;
    if (typeof this.source?.exists === 'function') {
      try {
        return (await this.source.exists(p)) === true;
      } catch {
        return null;
      }
    }
    // Every text file is listed; binary ones only by sources that say so. A sandbox holds text files alone.
    return !BINARY.test(p) || this.kind === 'cloud' || this.source?.listsBinaries === true ? false : null;
  }
  private rememberBase(path: string, text: string) {
    this.base.set(path, text);
    const format = this.source?.formatOf?.(path);
    if (format) this.baseFormats.set(path, format);
    else this.baseFormats.delete(path);
  }
  /**
   * Reads a file. `fresh` (the read_file tool) first checks a live folder for edits made outside OpenDevv to files
   * OpenDevv has not changed, so the agent works from what is on disk. Internal reads (the "before" of a write) stay
   * on the version OpenDevv last saw: if the disk moved on since, the write is refused as a conflict instead of
   * silently overwriting someone else's edit (optimistic concurrency, see localfs.ts).
   */
  async read(p?: any, { fresh = false }: { fresh?: boolean } = {}) {
    p = normPath(p);
    if (this.cur.has(p)) {
      const v = this.cur.get(p);
      if (v === null) throw new Error(`File not found: ${p} (deleted)`);
      return v;
    }
    if (this.base.has(p)) {
      if (fresh && this.live && this.source.changedOnDisk && (await this.source.changedOnDisk(p).catch(() => false))) {
        const fresh = await this.source.load(p);
        this.rememberBase(p, fresh);
        this.paths.set(p, fresh.length);
        this.emit({ type: 'disk', path: p });
        return fresh;
      }
      return this.base.get(p);
    }
    if (!this.paths.has(p)) throw new Error(`File not found: ${p}`);
    if (this.paths.get(p) > MAX_FILE)
      throw new Error(`${p} is ${(this.paths.get(p) / 1024).toFixed(0)} KB, too large to read into context`);
    const text = await this.source.load(p);
    this.rememberBase(p, text);
    return text;
  }
  async original(p?: any) {
    // content before this workspace's edits, or null for new files
    p = normPath(p);
    if (this.base.has(p)) return this.base.get(p);
    if (!this.paths.has(p)) return null;
    try {
      const t = await this.source.load(p);
      this.rememberBase(p, t);
      return t;
    } catch {
      return null;
    }
  }
  async write(p?: any, text?: any) {
    if (this.restoring) throw new Error('A restore is in progress');
    if (this.savingDraft) throw new Error('A file is being saved');
    if (this.kind === 'cloud') return this.queueSandbox(() => this.writeFile(p, text));
    this.writes++;
    try {
      await this.writeFile(p, text);
    } finally {
      this.writes--;
    }
  }
  /** Manual edits must commit before previews, agents or checkpoints see them.
   * Comparing only this tab's map misses saves made in another window. */
  async saveDraft(path: string, text: string, base: string) {
    if (this.kind !== 'cloud') return this.write(path, text);
    if (this.restoring || this.writes) throw new Error('Wait for pending file changes before saving');
    const p = normPath(path);
    if ((this.cur.has(p) ? this.cur.get(p) : this.base.get(p)) !== base)
      throw new Error('Sandbox changed. Review the current file before saving.');
    this.savingDraft = true;
    try {
      await this.queueSandbox(() => this.writeFile(p, text, base));
    } finally {
      this.savingDraft = false;
    }
  }
  private async writeFile(p: string, text: string, expected?: string) {
    p = normPath(p);
    if (!p) throw new Error('Empty path');
    if (this.kind === 'cloud') {
      const next = this.snapshot().set(p, String(text));
      const revision = await this.saveSandbox(next, expected === undefined ? undefined : { path: p, expected });
      this.cur = next;
      this.emit({ type: 'write', path: p }, revision);
      return;
    }
    if (this.paths.has(p) && !this.base.has(p)) await this.original(p);
    const t = String(text);
    // Live folders: disk first. A refused or failed write leaves the workspace exactly as it was, so the changes list
    // never shows an edit that is not on disk.
    if (this.live) await this.toDisk(p, () => this.source.save(p, t));
    this.cur.set(p, t);
    this.emit({ type: 'write', path: p });
  }
  async remove(p?: any) {
    if (this.restoring) throw new Error('A restore is in progress');
    if (this.savingDraft) throw new Error('A file is being saved');
    if (this.kind === 'cloud') return this.queueSandbox(() => this.removeFile(p));
    this.writes++;
    try {
      await this.removeFile(p);
    } finally {
      this.writes--;
    }
  }
  private async removeFile(p: string) {
    p = normPath(p);
    if (!this.has(p)) throw new Error(`File not found: ${p}`);
    if (this.kind === 'cloud') {
      const next = this.snapshot();
      if (this.paths.has(p)) next.set(p, null);
      else next.delete(p);
      const revision = await this.saveSandbox(next);
      this.cur = next;
      this.emit({ type: 'delete', path: p }, revision);
      return;
    }
    if (this.paths.has(p) && !this.base.has(p)) await this.original(p);
    if (this.live) {
      if (!this.source.remove) throw new Error('This workspace cannot remove files');
      // A missing or lossy baseline cannot be recovered by Undo.
      if (this.paths.has(p) && typeof this.base.get(p) !== 'string')
        throw new Error(`Cannot delete ${p}: the original file could not be read.`);
      if (this.baseFormats.get(p)?.lossy) throw new Error(`Cannot delete ${p}: the original is not UTF-8.`);
      await this.toDisk(p, () => this.source.remove(p));
    }
    if (this.paths.has(p)) this.cur.set(p, null);
    else this.cur.delete(p);
    this.emit({ type: 'delete', path: p });
  }
  /**
   * Runs a disk operation of a live source. A ConflictError (the file changed outside OpenDevv) makes the disk version
   * what OpenDevv sees from now on; an AccessLostError is announced so the app can offer Reconnect. Both are rethrown
   * so the agent's tool call reports them.
   */
  async toDisk(p: string, op: () => Promise<unknown>) {
    try {
      await op();
    } catch (e: any) {
      if (e && e.name === 'ConflictError') this.acceptDisk(p, e.disk);
      if (e?.name === 'AccessLostError') this.accessLost(p, e.message);
      throw e;
    }
  }
  private accessLost(path: string, message: string) {
    this.meta.accessLost = true;
    this.emit({ type: 'access-lost', path, message });
  }
  /**
   * The disk wins after a conflict. A file OpenDevv never changed takes the disk version as its new baseline (the
   * user's own edit is not an OpenDevv change); a file OpenDevv changed shows the disk version as its current text.
   */
  acceptDisk(p: string, disk: string | null) {
    if (disk == null) {
      if (this.cur.has(p) || this.base.has(p)) this.cur.set(p, null);
      this.paths.delete(p);
    } else if (!this.cur.has(p)) {
      this.rememberBase(p, disk);
      this.paths.set(p, disk.length);
    } else this.cur.set(p, disk);
    this.emit({ type: 'disk', path: p });
  }
  /** Changes relative to the source: [{path, status, before, after, stats}] */
  changes() {
    const out = [];
    for (const [path, after] of this.cur) {
      const before = this.base.has(path) ? this.base.get(path) : null;
      if (after === null) out.push({ path, status: 'deleted', before, after: null });
      else if (before === null && !this.paths.has(path)) out.push({ path, status: 'added', before: null, after });
      else if (before !== after) out.push({ path, status: 'modified', before, after });
    }
    return out.map((c) => ({ ...c, stats: diffStats(c.before, c.after) })).sort((a, b) => a.path.localeCompare(b.path));
  }
  patchChanges() {
    return this.changes().map(({ path, before, after }) => ({
      path,
      before: before === null ? null : exportText(path, before, this.baseFormats.get(path), true),
      after: after === null ? null : exportText(path, after, this.source?.formatOf?.(path)),
    }));
  }
  snapshot() {
    return new Map(this.cur);
  }
  /**
   * Roll back to a checkpoint; for live folders the disk is rewritten too. Files that changed outside OpenDevv since
   * are not overwritten: they keep the disk version and are returned in `skipped` (with the reason).
   */
  async restore(snap: Map<string, string | null>, signal?: AbortSignal) {
    if (this.restoring || this.writes) throw new Error('Wait for pending file changes before restoring');
    signal?.throwIfAborted();
    this.restoring = true;
    try {
      return await this.restoreFiles(new Map(snap), signal);
    } finally {
      this.restoring = false;
    }
  }
  private async restoreFiles(snap: Map<string, string | null>, signal?: AbortSignal) {
    const touched = new Set([...this.cur.keys(), ...snap.keys()]);
    const skipped: { path: string; reason: string }[] = [];
    if (this.kind === 'cloud') {
      const revision = await this.saveSandbox(snap, undefined, signal);
      this.cur = snap;
      this.emit({ type: 'restore' }, revision);
      return { skipped };
    }
    const conflicts = new Map<string, string | null>();
    for (const p of touched) {
      const want = snap.has(p) ? snap.get(p) : this.base.has(p) ? this.base.get(p) : undefined;
      const now = this.cur.has(p) ? this.cur.get(p) : this.base.has(p) ? this.base.get(p) : undefined;
      if (want === now) continue;
      if (!this.live) continue;
      try {
        // An in-flight filesystem write cannot be withdrawn. Reflect that
        // write, but keep untouched paths as they were when Stop was pressed.
        signal?.throwIfAborted();
        if (want === null || want === undefined) {
          if (!this.source.remove) throw new Error('This workspace cannot remove files');
          await this.source.remove(p);
        } else await this.source.save(p, want, this.baseFormats.get(p));
      } catch (e: any) {
        skipped.push({ path: p, reason: (e && e.message) || String(e) });
        if (e && e.name === 'ConflictError') conflicts.set(p, e.disk);
        // Restore handles partial writes itself rather than using toDisk.
        // The same reconnect action must be available after a failed undo.
        if (e?.name === 'AccessLostError') this.accessLost(p, e.message);
      }
    }
    const next = new Map(snap);
    // A path whose disk write failed keeps what is really on disk.
    for (const s of skipped) if (!conflicts.has(s.path)) {
      if (this.cur.has(s.path)) next.set(s.path, this.cur.get(s.path));
      else next.delete(s.path);
    }
    this.cur = next;
    for (const [p, disk] of conflicts) this.acceptDisk(p, disk);
    this.emit({ type: 'restore' });
    return { skipped };
  }
  /** Advance only the published snapshot. A writer can edit or revert a file while a remote push is pending. */
  commitBaseline(published: ReadonlyMap<string, string | null> = this.cur) {
    if (this.restoring) throw new Error('A restore is in progress');
    if (this.savingDraft) throw new Error('A file is being saved');
    if (this.kind === 'cloud') {
      const snapshot = new Map(published);
      return this.queueSandbox(async () => this.advanceBaseline(snapshot, await this.saveSandbox(this.cur)));
    }
    this.advanceBaseline(published);
    return Promise.resolve();
  }
  private advanceBaseline(published: ReadonlyMap<string, string | null>, revision?: string) {
    const pending = new Map(this.cur);
    for (const [p, v] of published) {
      const local = this.cur.has(p) ? this.cur.get(p) : this.base.get(p) ?? null;
      if (local === v) pending.delete(p);
      else pending.set(p, local);
      if (v === null) {
        this.paths.delete(p);
        this.base.delete(p);
        this.baseFormats.delete(p);
      } else {
        this.paths.set(p, v.length);
        this.rememberBase(p, v);
      }
    }
    this.cur = pending;
    this.emit({ type: 'baseline' }, revision);
  }

  // Concurrent calls from one workspace see their predecessor's committed
  // bytes. Other windows are coordinated by the readwrite transaction below.
  private queueSandbox(task: () => Promise<void>) {
    this.writes++;
    const result = this.sandboxTail.then(task).finally(() => { this.writes--; });
    this.sandboxTail = result.catch(() => {});
    return result;
  }

  private sandboxFiles(overlay: ReadonlyMap<string, string | null>) {
    const files = new Map<string, string>();
    for (const path of this.paths.keys()) files.set(path, this.base.get(path) ?? '');
    for (const [path, text] of overlay) {
      if (text === null) files.delete(path);
      else files.set(path, text);
    }
    return Object.fromEntries(files);
  }

  /** Stage a snapshot without exposing it to readers until the transaction commits. */
  private async saveSandbox(next: ReadonlyMap<string, string | null>, draft?: { path: string; expected: string }, signal?: AbortSignal) {
    const revision = crypto.randomUUID();
    await kv.update<Sandbox>('ws:' + this.id, stored => {
      signal?.throwIfAborted();
      if (this.newSandbox) {
        if (stored !== undefined) throw new Error('Sandbox already exists. Create a new sandbox.');
      } else {
        if (!stored || stored.id !== this.id || stored.kind !== 'cloud' || !stored.files) {
          throw new Error('Sandbox unavailable. Check browser storage and retry.');
        }
        let matches = stored.revision === this.revision;
        // Legacy records have no revision. Upgrade only if all original bytes still match.
        if (stored.revision === undefined) {
          const current = this.sandboxFiles(this.cur);
          matches = Object.keys(stored.files).length === Object.keys(current).length &&
            Object.entries(current).every(([key, value]) => stored.files[key] === value);
        }
        if (!matches || (draft && stored.files[draft.path] !== draft.expected)) {
          throw new Error('Sandbox changed. Switch projects and reopen this sandbox to review your changes.');
        }
      }
      return { ...stored, id: this.id, revision, kind: this.kind, name: this.name, meta: this.meta, files: this.sandboxFiles(next) };
    });
    this.newSandbox = false;
    return revision;
  }

  async persist() {
    if (this.kind !== 'cloud') return;
    if (this.restoring) throw new Error('A restore is in progress');
    await this.queueSandbox(async () => { this.revision = await this.saveSandbox(this.cur); });
  }
  describe() {
    const files = this.list();
    const k = ({
      cloud: 'Cloud sandbox',
      local: this.live ? 'Local folder' : 'Local folder (read-only import)',
      github: 'GitHub repository',
    } as any)[this.kind];
    return {
      kind: this.kind,
      kindLabel: k,
      name: this.name,
      fileCount: files.length,
      changeCount: this.changes().length,
      meta: this.meta,
    };
  }
}
