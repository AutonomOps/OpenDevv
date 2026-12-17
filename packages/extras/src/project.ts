/**
 * extras/project.ts
 *
 * ProjectState: the project picker every Extras tool shares. It loads a project (sample, local folder, picked files
 * or the OpenDevv sandbox), keeps the set of selected files, filters the list, and can "smart pick" the files most
 * relevant to a request (BM25, see rank.ts). view() returns flat values for the Design Component templates.
 */
import { buildTree, fromFileList, LIMITS, openFolder, openSandbox, readFolder, sampleProject, sortFiles, type Limits, type TreeNode, type XFile, type XProject } from './files';
import { rankDocs, rankFiles, type Doc } from './rank';
import { recordProject, takeProjectHandoff } from './workspace/registry';
import { kv } from '../../workspaces/src/kv';
import { fmtTokens } from './tokens';
import { patternSet, type IgnoreSet } from './ignore';

/** Height of one row in the file list; fixed so long lists can render only the rows in view. */
const ROW_H = 34;

/** One row of the file list: a file, or a folder in tree mode. */
type Row = { kind: 'file'; file: XFile; depth: number } | { kind: 'dir'; node: TreeNode; depth: number; open: boolean };

export class ProjectState {
  project: XProject | null = null;
  selected = new Set<string>();
  /** Relevance (0..1) from the last smart pick, by path. */
  relevance = new Map<string, number>();
  /** The request words each smart-picked file matched (why it was picked), by path. */
  matched = new Map<string, string[]>();
  /** Files that smart select never drops. */
  pinned = new Set<string>();
  filter = '';
  /** Match the filter against file contents too, and/or read it as a regular expression. */
  searchContents = false;
  regex = false;
  /** Glob patterns (gitignore syntax) whose files are hidden, never smart-picked and never sent. */
  exclude: string[] = [];
  private excludeSet: IgnoreSet | null = null;
  /** Folder tree instead of the flat list, and the folders opened in it. */
  tree = false;
  expanded = new Set<string>();
  /** Caps for folder reads (pages that handle big folders raise them). */
  limits: Limits = LIMITS;
  /** Prebuilt ranking index for the current project (built off the main thread for big folders), or null. */
  index: { project: XProject; docs: Doc[] } | null = null;
  /** Called after a project is shown; pages restore remembered selections here. */
  onProject: ((p: XProject) => void) | null = null;
  /** Called when the user adds one file by hand (pages learn which files people keep adding). */
  onManualAdd: ((path: string) => void) | null = null;
  private scrollTop = 0;
  busy = '';
  error = '';
  /** A folder from an earlier visit that needs a click to be read again (the browser asks for access). */
  reconnectTo: { name: string; handle: FileSystemDirectoryHandle } | null = null;
  private handoffChecked = false;
  /** A direct link must never open a project left in another tool's handoff. */
  acceptHandoff = true;
  readonly inputRef: { current: HTMLInputElement | null };

  constructor(private changed: () => void, React: any, private maxRows = 400) {
    this.inputRef = React.createRef();
  }

  /**
   * Loads a project and selects nothing (or everything for small projects when `selectAll`). The first load of a page
   * honours a project handed over by Workspaces: a sandbox opens instead of the sample, and a remembered folder opens
   * when the browser still allows reading it (otherwise the picker offers Reconnect).
   */
  async load(kind: 'sample' | 'folder' | 'sandbox', selectAll = false): Promise<void> {
    if (!this.handoffChecked) {
      this.handoffChecked = true;
      const h = this.acceptHandoff ? takeProjectHandoff() : null;
      if (h && h.kind === 'sandbox') kind = 'sandbox';
      else if (h && h.kind === 'folder' && h.name && (await this.openRemembered(h.name, selectAll))) return;
    }
    this.busy = kind === 'folder' ? 'Reading the folder…' : kind === 'sandbox' ? 'Opening the sandbox…' : '';
    this.error = '';
    this.changed();
    try {
      const p = kind === 'sample' ? sampleProject() : kind === 'folder' ? await openFolder(this.limits) : await openSandbox();
      if (!p) throw new Error('No OpenDevv sandbox yet. Open AI Coding once, or use the sample project.');
      this.setProject(p, selectAll);
    } catch (e) {
      const msg = String((e && (e as Error).message) || e);
      if (!/abort/i.test(msg)) this.error = msg;
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  /**
   * Opens a folder remembered from an earlier visit (handle in IndexedDB) when read access is still granted. Returns
   * false when it cannot; with a handle but no access, `reconnectTo` is set so the picker shows Reconnect.
   */
  async openRemembered(name: string, selectAll = false): Promise<boolean> {
    const handle = await kv.get<FileSystemDirectoryHandle>('xhandle:' + name);
    if (!handle) return false;
    const perm = handle as unknown as { queryPermission?: (o: { mode: string }) => Promise<string> };
    const state = perm.queryPermission ? await perm.queryPermission({ mode: 'read' }).catch(() => 'prompt') : 'prompt';
    if (state !== 'granted') {
      this.reconnectTo = { name, handle };
      this.changed();
      return false;
    }
    await this.readHandle(handle, selectAll);
    return !!this.project && this.project.handle === handle;
  }

  /** Reconnect (a click, so the browser may ask): requests read access again and reads the folder. */
  async reconnect(): Promise<void> {
    const r = this.reconnectTo;
    if (!r) return;
    try {
      const perm = r.handle as unknown as { requestPermission?: (o: { mode: string }) => Promise<string> };
      const state = perm.requestPermission ? await perm.requestPermission({ mode: 'read' }) : 'granted';
      if (state !== 'granted') throw new Error(`Access to ${r.name} was not granted.`);
      this.reconnectTo = null;
      await this.readHandle(r.handle, false);
    } catch (e) {
      this.error = String((e && (e as Error).message) || e);
      this.changed();
    }
  }

  private async readHandle(handle: FileSystemDirectoryHandle, selectAll: boolean): Promise<void> {
    this.busy = 'Reading the folder…';
    this.error = '';
    this.changed();
    try {
      this.setProject(await readFolder(handle, this.limits), selectAll);
    } catch (e) {
      this.error = String((e && (e as Error).message) || e);
    } finally {
      this.busy = '';
      this.changed();
    }
  }

  /** Change handler for the hidden <input type="file" webkitdirectory>. */
  onFilesInput = async (ev: Event): Promise<void> => {
    const input = ev.target as HTMLInputElement;
    if (!input.files || !input.files.length) return;
    this.busy = 'Reading files…';
    this.changed();
    try {
      this.setProject(await fromFileList(input.files, this.limits), false);
    } catch (e) {
      this.error = String((e && (e as Error).message) || e);
    } finally {
      this.busy = '';
      input.value = '';
      this.changed();
    }
  };

  /** Shows a project. `record` adds it to the Workspaces list (off for internal pickers such as the workflow wizard). */
  setProject(p: XProject, selectAll: boolean, record = true): void {
    try { (window as any).__opendevvProject = (p && (p as any).name) || ''; } catch { /* no window */ }
    this.project = p;
    if (record) recordProject(p);
    this.relevance.clear();
    this.matched.clear();
    this.pinned.clear();
    this.index = null;
    this.scrollTop = 0;
    this.selected = new Set(selectAll ? p.files.map((f) => f.path) : []);
    if (this.onProject) this.onProject(p);
  }

  /**
   * Reads a folder project again from its handle (after edits on disk). Throws when access was lost, so the page can
   * offer Reconnect; the selection, pins and relevance survive for paths that still exist.
   */
  async reload(): Promise<{ added: number; removed: number }> {
    const pending = await this.prepareReload();
    return pending.apply();
  }

  /** Separate the read from adoption so a draft can review changes before its files are replaced. */
  async prepareReload() {
    const p = this.project;
    if (!p || !p.handle) throw new Error('Only folders opened with "Open folder" can be read again.');
    const next = await readFolder(p.handle, this.limits);
    const before = new Set(p.files.map((f) => f.path));
    const now = new Set(next.files.map((f) => f.path));
    return { next, apply: () => {
      if (this.project !== p) throw new Error('The project changed while reading the folder.');
      this.project = next;
      this.index = null;
      this.selected = new Set([...this.selected].filter((x) => now.has(x)));
      this.pinned = new Set([...this.pinned].filter((x) => now.has(x)));
      this.changed();
      return { added: [...now].filter((x) => !before.has(x)).length, removed: [...before].filter((x) => !now.has(x)).length };
    } };
  }

  /**
   * Adds files to the open project (files dropped on a page), selecting them. A path that already exists with other
   * contents is kept under `dropped/` so neither copy is lost; the same file again is just selected.
   */
  addFiles(files: XFile[]): { added: string[]; renamed: number } {
    if (!this.project) this.project = { name: 'Dropped files', kind: 'files', files: [], skipped: 0 };
    const have = new Map(this.project.files.map((f) => [f.path, f]));
    const added: string[] = [];
    let renamed = 0;
    for (const f of files) {
      const same = have.get(f.path);
      if (same && same.text === f.text) {
        added.push(f.path);
        continue;
      }
      let file = f;
      if (same) {
        renamed++;
        let i = 2;
        let p = `dropped/${f.path}`;
        while (have.has(p)) p = `dropped-${i++}/${f.path}`;
        file = { ...f, path: p };
      }
      have.set(file.path, file);
      added.push(file.path);
    }
    this.project = { ...this.project, files: sortFiles([...have.values()]) };
    this.index = null;
    added.forEach((p) => this.selected.add(p));
    this.changed();
    return { added, renamed };
  }

  /** Sets the exclude patterns; excluded files also leave the selection. */
  setExclude(patterns: string[]): void {
    this.exclude = patterns;
    this.excludeSet = patternSet(patterns);
    if (this.excludeSet) for (const p of [...this.selected]) if (this.isExcluded(p)) this.selected.delete(p);
    this.changed();
  }

  isExcluded(path: string): boolean {
    return !!this.excludeSet && this.excludeSet.ignored(path);
  }

  /** Pins a file (and selects it) or unpins it. */
  togglePin(path: string): void {
    if (this.pinned.has(path)) this.pinned.delete(path);
    else {
      this.pinned.add(path);
      this.selected.add(path);
    }
    this.changed();
  }

  /** Selects every visible file under a folder, or clears them when all are selected already. */
  toggleFolder(dir: string): void {
    const prefix = dir.endsWith('/') ? dir : dir + '/';
    const inside = this.visible().filter((f) => f.path.startsWith(prefix));
    const all = inside.length > 0 && inside.every((f) => this.selected.has(f.path));
    for (const f of inside) {
      if (all) this.selected.delete(f.path);
      else this.selected.add(f.path);
    }
    this.changed();
  }

  toggle(path: string): void {
    if (this.selected.has(path)) this.selected.delete(path);
    else {
      this.selected.add(path);
      if (this.onManualAdd) this.onManualAdd(path);
    }
    this.changed();
  }

  setAll(on: boolean): void {
    this.selected = new Set(on ? this.visible().map((f) => f.path) : []);
    this.changed();
  }

  /**
   * Selects the `n` files most relevant to `query` and keeps the pinned ones. `boost` (0 = none) raises files the user
   * keeps choosing by hand. Uses the prebuilt index when there is one. Returns how many files were ranked in.
   */
  smartPick(query: string, n = 6, boost?: (path: string) => number): number {
    if (!this.project) return 0;
    const pool = this.excludeSet ? this.project.files.filter((f) => !this.isExcluded(f.path)) : this.project.files;
    const want = boost ? n * 3 : n;
    const docs = this.index && this.index.project === this.project ? this.index.docs.filter((d) => !this.isExcluded(d.path)) : null;
    let ranked = docs ? rankDocs(docs, query, want) : rankFiles(pool, query, want);
    if (boost) ranked = ranked.map((r) => ({ ...r, score: r.score * (1 + boost(r.path)) })).sort((a, b) => b.score - a.score).slice(0, n);
    const best = ranked.length ? ranked[0].score : 1;
    this.relevance = new Map(ranked.map((r) => [r.path, r.score / best]));
    this.matched = new Map(ranked.map((r) => [r.path, r.matched]));
    const have = new Set(this.project.files.map((f) => f.path));
    this.selected = new Set([...ranked.map((r) => r.path), ...[...this.pinned].filter((p) => have.has(p))]);
    this.changed();
    return ranked.length;
  }

  /** Selected files in project order (excluded files never count). */
  get files(): XFile[] {
    return this.project ? this.project.files.filter((f) => this.selected.has(f.path) && !this.isExcluded(f.path)) : [];
  }

  /** The filter as a test, or the error when regex mode holds an invalid pattern. */
  private matcher(): { test: ((s: string) => boolean) | null; error: string } {
    const q = this.filter.trim();
    if (!q) return { test: null, error: '' };
    try {
      const re = new RegExp(this.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      return { test: (s) => re.test(s), error: '' };
    } catch (e) {
      return { test: () => false, error: 'Not a valid regular expression: ' + String((e as Error).message || e).replace(/^Invalid regular expression: /, '') };
    }
  }

  visible(): XFile[] {
    if (!this.project) return [];
    const pool = this.excludeSet ? this.project.files.filter((f) => !this.isExcluded(f.path)) : this.project.files;
    const { test } = this.matcher();
    return test ? pool.filter((f) => test(f.path) || (this.searchContents && test(f.text))) : pool;
  }

  /** The first line of a file that matches the filter (content search), trimmed for a one-line hint. */
  private hitOf(f: XFile, test: (s: string) => boolean): string {
    if (test(f.path)) return '';
    const lines = f.text.split('\n');
    const i = lines.findIndex((l) => test(l));
    return i < 0 ? '' : `L${i + 1}: ${lines[i].trim().slice(0, 90)}`;
  }

  /** List rows: the visible files, or the folder tree with only open folders expanded (all of them while filtering). */
  private rows(): Row[] {
    const vis = this.visible();
    if (!this.tree) return vis.map((file) => ({ kind: 'file' as const, file, depth: 0 }));
    const byPath = new Map(vis.map((f) => [f.path, f]));
    const forceOpen = !!this.filter.trim();
    const out: Row[] = [];
    const walk = (n: TreeNode, depth: number) => {
      for (const c of n.children) {
        if (c.dir) {
          const open = forceOpen || this.expanded.has(c.path);
          out.push({ kind: 'dir', node: c, depth, open });
          if (open) walk(c, depth + 1);
        } else {
          const file = byPath.get(c.path);
          if (file) out.push({ kind: 'file', file, depth });
        }
      }
    };
    walk(buildTree(vis), 0);
    return out;
  }

  /** Scroll handler of the file list: re-renders only when the window of rendered rows has to move. */
  onListScroll = (e: { currentTarget: { scrollTop: number } }): void => {
    const before = Math.floor(this.scrollTop / ROW_H / 10);
    this.scrollTop = e.currentTarget.scrollTop;
    if (Math.floor(this.scrollTop / ROW_H / 10) !== before) this.changed();
  };

  view() {
    const p = this.project;
    const sel = this.files;
    const all = this.rows();
    const { test, error: filterError } = this.matcher();
    // Long lists render only the rows around the scroll position; spacers keep the scrollbar honest.
    const big = all.length > this.maxRows;
    const start = big ? Math.max(0, Math.min(Math.floor(this.scrollTop / ROW_H) - 15, all.length - 60)) : 0;
    const end = big ? Math.min(all.length, start + 60) : all.length;
    // Folder selection state in tree mode: how many visible files each folder holds and how many are selected.
    const counts = new Map<string, { total: number; sel: number }>();
    if (this.tree) {
      for (const f of this.visible()) {
        const parts = f.path.split('/');
        for (let i = 1; i < parts.length; i++) {
          const d = parts.slice(0, i).join('/');
          const c = counts.get(d) || { total: 0, sel: 0 };
          c.total++;
          if (this.selected.has(f.path)) c.sel++;
          counts.set(d, c);
        }
      }
    }
    const toggleChip = (on: boolean) => ({ bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)' });
    return {
      hasProject: !!p,
      noProject: !p,
      projectName: p ? p.name : '',
      projectMeta: p ? `${p.files.length} files \u00b7 ${fmtTokens(p.files.reduce((n, f) => n + f.tokens, 0))} tokens${p.skipped ? ` \u00b7 ${p.skipped} skipped` : ''}` : '',
      pickBusy: !!this.busy,
      pickBusyText: this.busy,
      pickError: this.error,
      hasPickError: !!this.error,
      canFolder: typeof window !== 'undefined' && !!window.showDirectoryPicker,
      hasReconnect: !!this.reconnectTo,
      reconnectLabel: this.reconnectTo ? `Reconnect ${this.reconnectTo.name}` : '',
      onReconnect: () => void this.reconnect(),
      onSample: () => this.load('sample'),
      onFolder: () => this.load('folder'),
      onSandbox: () => this.load('sandbox'),
      onPickFiles: () => this.inputRef.current && this.inputRef.current.click(),
      fileInputRef: this.inputRef,
      onFilesInput: this.onFilesInput,
      fileFilter: this.filter,
      onFileFilter: (e: any) => {
        this.filter = e.target.value;
        this.changed();
      },
      onAllFiles: () => this.setAll(true),
      onNoFiles: () => this.setAll(false),
      treeMode: this.tree,
      listMode: !this.tree,
      onTreeMode: () => { this.tree = !this.tree; this.scrollTop = 0; this.changed(); },
      treeChip: toggleChip(this.tree),
      contentsChip: toggleChip(this.searchContents),
      regexChip: toggleChip(this.regex),
      onSearchContents: () => { this.searchContents = !this.searchContents; this.changed(); },
      onRegex: () => { this.regex = !this.regex; this.changed(); },
      searchContents: this.searchContents,
      regex: this.regex,
      filterError,
      hasFilterError: !!filterError,
      filterPlaceholder: this.regex ? 'Regular expression' + (this.searchContents ? ' (names and contents)' : '') : this.searchContents ? 'Filter names and contents' : 'Filter files',
      selCount: sel.length,
      selTokens: fmtTokens(sel.reduce((n, f) => n + f.tokens, 0)),
      selLabel: sel.length ? `${sel.length} selected \u00b7 ${fmtTokens(sel.reduce((n, f) => n + f.tokens, 0))} tokens` : 'No files selected',
      visibleLabel: p ? `${all.filter((r) => r.kind === 'file').length.toLocaleString()} shown` : '',
      onListScroll: this.onListScroll,
      padTop: start * ROW_H + 'px',
      padBottom: (all.length - end) * ROW_H + 'px',
      fileRows: all.slice(start, end).map((r) => {
        if (r.kind === 'dir') {
          const c = counts.get(r.node.path) || { total: 0, sel: 0 };
          const on = c.total > 0 && c.sel === c.total;
          const mixed = c.sel > 0 && !on;
          return {
            key: 'dir:' + r.node.path, isDir: true, isFile: false, name: r.node.name + '/', dir: '', hit: '', hasHit: false, flags: '', hasFlags: false,
            tokens: fmtTokens(r.node.tokens), checked: on, mixed, pad: 8 + r.depth * 16 + 'px',
            checkBg: on || mixed ? 'var(--e-accent)' : 'transparent', checkBorder: on || mixed ? 'var(--e-accent)' : 'var(--e-line-2)', rowBg: 'transparent',
            hasRel: false, relW: '0%', caret: r.open ? '\u25be' : '\u25b8', caretRot: r.open ? '90deg' : '0deg', expanded: r.open, label: `${r.node.name}: ${c.sel} of ${c.total} files selected`,
            onCaret: () => { if (this.expanded.has(r.node.path)) this.expanded.delete(r.node.path); else this.expanded.add(r.node.path); this.changed(); },
            onToggle: () => this.toggleFolder(r.node.path),
          };
        }
        const f = r.file;
        const on = this.selected.has(f.path);
        const rel = this.relevance.get(f.path);
        const slash = f.path.lastIndexOf('/');
        const hit = test && this.searchContents ? this.hitOf(f, test) : '';
        const flags = [f.eol === 'crlf' ? 'CRLF' : f.eol === 'mixed' ? 'mixed EOL' : '', f.bom ? 'BOM' : '', f.lossy ? 'not UTF-8' : ''].filter(Boolean).join(' \u00b7 ');
        return {
          key: f.path,
          isDir: false,
          isFile: true,
          name: f.path.slice(slash + 1),
          dir: this.tree || slash <= 0 ? '' : f.path.slice(0, slash) + '/',
          hit,
          hasHit: !!hit,
          flags,
          hasFlags: !!flags,
          tokens: fmtTokens(f.tokens),
          checked: on,
          mixed: false,
          pad: 8 + r.depth * 16 + (this.tree ? 18 : 0) + 'px',
          checkBg: on ? 'var(--e-accent)' : 'transparent',
          checkBorder: on ? 'var(--e-accent)' : 'var(--e-line-2)',
          rowBg: on ? 'var(--e-blue-soft)' : 'transparent',
          hasRel: rel != null,
          relW: Math.round((rel || 0) * 100) + '%',
          caret: '',
          caretRot: '0deg',
          expanded: false,
          label: f.path,
          onCaret: () => undefined,
          onToggle: () => this.toggle(f.path),
        };
      }),
    };
  }
}
