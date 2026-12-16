/**
 * extras/workspace/workspacesController.ts
 *
 * State behind "Extras - Workspaces.dc.html": every project the Extras tools have opened, with detected frameworks,
 * language mix, size and usage, plus the OpenDevv app's own workspaces. Projects open in any project-based Extras tool
 * with one click: the sample and sandboxes reopen directly, folders reopen from the handle kept in IndexedDB when the
 * browser still allows it (otherwise the tool shows Reconnect). Card details (workspacesView.ts) carry the health
 * checks, token map, git state, notes, tags, links and actions. Everything stays in this browser.
 */
import { kv } from '../../../workspaces/src/kv';
import { ask, NotConnectedError } from '../ai';
import { openSandbox, readFolder, sampleProject, type XProject } from '../files';
import { ProjectState } from '../project';
import { featureById } from '../registry';
import { copyText, downloadText, isEmbedded, openTool } from '../state';
import { toCompare } from '../studio/power';
import { ensureGraph } from '../../../graph/src/indexer';
import { projectWorkspace } from '../amplify/related';
import {
  HANDOFF, exportProjects, forgetProject, importProjects, loadProjects, markIndexed, mergeDuplicates, recordProject, saveProjects, updateProject,
  type ProjectRecord,
} from './registry';

/** Pinned projects live in their own key so the project registry format stays unchanged. */
const PINS_KEY = 'opendevv.extras.workspaces.pins';
const VIEW_KEY = 'opendevv.extras.workspaces.view';
function loadPins(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function savePins(pins: string[]): void {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(pins.slice(0, 50)));
  } catch {
    /* storage full or blocked: pins last for this visit only */
  }
}

export type SortId = 'recent' | 'opens' | 'size' | 'name' | 'health';
export const keyOf = (p: Pick<ProjectRecord, 'kind' | 'name'>): string => p.kind + ':' + p.name;
/** Where a project came from, for the source filter ('github' for repositories loaded by URL). */
export const sourceOf = (p: ProjectRecord): string => (p.kind === 'files' && /^[\w.-]+\/[\w.-]+.*@/.test(p.name) ? 'github' : p.kind);

/** Tools a project can open in (each reads the Workspaces hand-off on its first load). */
export const OPEN_TOOLS = ['amplify', 'codeviz', 'testpilot', 'docforge'];

interface ViewPrefs {
  sort: SortId;
  density: 'comfortable' | 'compact';
  layout: 'grid' | 'list';
  groupByTag: boolean;
}

export class WorkspacesController {
  projects: ProjectRecord[] = loadProjects();
  /** The OpenDevv app's workspaces (cloud sandboxes, local folders, GitHub repositories). */
  appWorkspaces: { id: string; name: string; kind: string; at?: number }[] = [];
  prefs: ViewPrefs;
  query = '';
  stackFilter = '';
  sourceFilter = '';
  tagFilter = '';
  showArchived = false;
  pins: string[] = loadPins();
  flash = '';
  /** The list before the last Forget, for Undo. */
  undo: { list: ProjectRecord[]; label: string } | null = null;
  selecting = false;
  selected = new Set<string>();
  expanded = '';
  hovered = '';
  menuFor = '';
  busy: Record<string, string> = {};
  error = '';
  /** Folder read access per project name ('granted' | 'prompt'), checked once per visit. */
  access: Record<string, string> = {};
  /** When the page appeared (the KPI numbers count up once). */
  readonly bornAt = Date.now();
  readonly proj: ProjectState;
  readonly importRef: { current: HTMLInputElement | null };

  constructor(private changed: () => void, React: { createRef: () => { current: HTMLInputElement | null } }, private embedded = false) {
    this.proj = new ProjectState(() => { this.projects = loadProjects(); this.changed(); }, React);
    this.importRef = React.createRef();
    this.prefs = { sort: 'recent', density: 'comfortable', layout: 'grid', groupByTag: false, ...this.loadViewPrefs() };
    kv.get<{ id: string; kind: string; name?: string; at?: number; updatedAt?: number }[]>('workspaces').then((list) => {
      this.appWorkspaces = (list || []).map((w) => ({ id: w.id, name: w.name || (w.kind === 'cloud' ? 'Sandbox' : w.id), kind: w.kind, at: w.at || w.updatedAt }));
      this.changed();
    });
    void this.checkAccess();
  }

  changedNow(): void {
    this.changed();
  }

  private loadViewPrefs(): Partial<ViewPrefs> {
    try {
      return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
    } catch {
      return {};
    }
  }
  setPrefs(p: Partial<ViewPrefs>): void {
    this.prefs = { ...this.prefs, ...p };
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(this.prefs));
    } catch {
      /* view preferences last for this visit */
    }
    this.changed();
  }

  toast(t: string, ms = 2600): void {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.changed(); } }, ms);
  }

  find(key: string): ProjectRecord | undefined {
    return this.projects.find((p) => keyOf(p) === key);
  }

  /** Read access of every remembered folder (no prompt; Reconnect asks on click). */
  async checkAccess(): Promise<void> {
    for (const p of this.projects.filter((x) => x.kind === 'folder')) {
      const h = await kv.get<FileSystemDirectoryHandle>('xhandle:' + p.name);
      const q = h && (h as unknown as { queryPermission?: (o: { mode: string }) => Promise<string> }).queryPermission;
      this.access[p.name] = !h ? 'none' : q ? await q.call(h, { mode: 'read' }).catch(() => 'prompt') : 'prompt';
    }
    this.changed();
  }

  /* ───────────── list actions ───────────── */

  togglePin(key: string): void {
    this.pins = this.pins.includes(key) ? this.pins.filter((k) => k !== key) : [key, ...this.pins];
    savePins(this.pins);
    this.changed();
  }

  /** Forgets one or more projects; Undo puts the list back as it was. */
  forget(keys: string[]): void {
    const before = loadProjects();
    const first = this.find(keys[0]);
    const label = keys.length === 1 ? `Forgot ${first ? first.display || first.name : 'the project'}` : `Forgot ${keys.length} projects`;
    for (const k of keys) {
      const p = before.find((x) => keyOf(x) === k);
      if (p) this.projects = forgetProject(p.name, p.kind);
    }
    this.undo = { list: before, label };
    this.selected = new Set();
    this.selecting = false;
    this.changed();
    setTimeout(() => { if (this.undo && this.undo.list === before) { this.undo = null; this.changed(); } }, 8000);
  }

  undoForget(): void {
    if (!this.undo) return;
    saveProjects(this.undo.list);
    this.projects = loadProjects();
    this.undo = null;
    this.toast('Restored');
  }

  update(key: string, patch: Partial<ProjectRecord>): void {
    const p = this.find(key);
    if (!p) return;
    this.projects = updateProject(p.name, p.kind, patch);
    this.changed();
  }

  /** Hands the project to a tool: the sample and sandboxes reopen; folders reopen when their handle is still usable. */
  openIn(key: string, tool: string): void {
    const p = this.find(key);
    const f = featureById(tool);
    if (!p || !f) return;
    if (p.kind === 'files') return this.toast('Folders picked with "Pick a folder" cannot be reopened by the browser. Pick it again in the tool, or use "Open folder" next time.');
    try {
      localStorage.setItem(HANDOFF.project, JSON.stringify({ kind: p.kind, name: p.name, at: Date.now() }));
    } catch {
      /* blocked storage: the tool opens on its default project */
    }
    this.menuFor = '';
    openTool(f.id);
  }

  /** Opens the OpenDevv app on AI Coding or Ask Code (inside the app: a message; standalone: a hand-off and the app). */
  openApp(page: 'code' | 'ask'): void {
    if (this.embedded || isEmbedded()) {
      window.parent.postMessage({ type: 'opendevv:open-page', page }, '*');
      return;
    }
    try {
      localStorage.setItem('opendevv.openPage', JSON.stringify({ page, at: Date.now() }));
    } catch {
      /* the app opens on its last page */
    }
    location.href = 'OpenDevv.dc.html';
  }

  /** Reads a remembered folder again (asking for access when needed) and says what changed. */
  async rescan(key: string): Promise<void> {
    const p = this.find(key);
    if (!p || p.kind !== 'folder') return;
    const h = await kv.get<FileSystemDirectoryHandle>('xhandle:' + p.name);
    if (!h) return this.toast('This folder was opened before OpenDevv kept folder handles. Open it again from a tool once.');
    this.busy = { ...this.busy, [key]: 'Reading the folder…' };
    this.changed();
    try {
      const perm = h as unknown as { requestPermission?: (o: { mode: string }) => Promise<string> };
      if (perm.requestPermission && (await perm.requestPermission({ mode: 'read' })) !== 'granted') throw new Error('Access to the folder was not granted.');
      this.access[p.name] = 'granted';
      const next = await readFolder(h);
      const before = new Set(p.paths || []);
      const now = new Set(next.files.map((f) => f.path));
      const added = [...now].filter((x) => !before.has(x)).length;
      const removed = [...before].filter((x) => !now.has(x)).length;
      const tokens = next.files.reduce((n, f) => n + f.tokens, 0) - p.tokens;
      recordProject(next);
      this.projects = loadProjects();
      this.toast(p.paths ? `${p.name}: ${added} new, ${removed} removed, ${tokens >= 0 ? '+' : '−'}${Math.abs(tokens).toLocaleString()} tokens` : `${p.name} read again (${next.files.length} files).`, 5000);
    } catch (e) {
      this.toast(String((e && (e as Error).message) || e), 5000);
    } finally {
      const b = { ...this.busy };
      delete b[key];
      this.busy = b;
      this.changed();
    }
  }

  /** Builds the project's OpenDevv-Graph index again (sample, sandbox, or a folder with access). */
  async reindex(key: string): Promise<void> {
    const p = this.find(key);
    if (!p) return;
    this.busy = { ...this.busy, [key]: 'Indexing…' };
    this.changed();
    try {
      let project: XProject | null = null;
      if (p.kind === 'sample') project = sampleProject();
      else if (p.kind === 'sandbox') project = await openSandbox();
      else if (p.kind === 'folder') {
        const h = await kv.get<FileSystemDirectoryHandle>('xhandle:' + p.name);
        const perm = h as unknown as { requestPermission?: (o: { mode: string }) => Promise<string> } | undefined;
        if (h && perm && (!perm.requestPermission || (await perm.requestPermission({ mode: 'read' })) === 'granted')) project = await readFolder(h);
      }
      if (!project) throw new Error('This project cannot be read from here; open it in a tool first.');
      const g = await ensureGraph(projectWorkspace(project), { force: true });
      markIndexed(p.name, p.kind);
      this.projects = loadProjects();
      this.toast(`Indexed ${g.stats.files} files, ${g.stats.symbols} symbols in ${Math.round(g.stats.ms)} ms`);
    } catch (e) {
      this.toast(String((e && (e as Error).message) || e), 5000);
    } finally {
      const b = { ...this.busy };
      delete b[key];
      this.busy = b;
      this.changed();
    }
  }

  /** Counts open pull requests on GitHub (public repositories, no token). */
  async countPrs(key: string): Promise<void> {
    const p = this.find(key);
    if (!p || !p.github) return;
    this.busy = { ...this.busy, [key]: 'Asking GitHub…' };
    this.changed();
    try {
      const r = await fetch(`https://api.github.com/repos/${p.github}/pulls?state=open&per_page=100`, { headers: { accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(r.status === 404 ? `GitHub has no public repository ${p.github}.` : r.status === 403 ? 'GitHub rate limit reached; try again later.' : `GitHub answered ${r.status}.`);
      const list = await r.json();
      this.update(key, { prs: { n: Array.isArray(list) ? list.length : 0, at: Date.now() } });
    } catch (e) {
      this.toast(String((e && (e as Error).message) || e), 5000);
    } finally {
      const b = { ...this.busy };
      delete b[key];
      this.busy = b;
      this.changed();
    }
  }

  /** One sentence about the project from the connected model (cached on the record). */
  async describe(key: string): Promise<void> {
    const p = this.find(key);
    if (!p) return;
    this.busy = { ...this.busy, [key]: 'Writing…' };
    this.error = '';
    this.changed();
    try {
      const i = p.insights;
      const r = await ask({
        system: 'Describe a software project in one plain sentence of at most 22 words: what it is and what it is built with. No marketing words, no preamble.',
        prompt: [`Name: ${p.name}`, `Stack: ${p.frameworks.join(', ') || 'unknown'}`, `Languages: ${p.languages.map(([l]) => l).join(', ')}`, i && i.readme ? `README: ${i.readme}` : '', i ? `File types: ${i.fileTypes.map(([t, n]) => `${t} ${n}`).join(', ')}` : '', `Files: ${p.files}`].filter(Boolean).join('\n'),
        maxTokens: 120,
      });
      this.update(key, { aiLine: r.text.trim().replace(/^["']|["']$/g, '') });
    } catch (e) {
      this.toast(e instanceof NotConnectedError ? 'Connect a model (or turn on test mode) to write descriptions.' : String((e && (e as Error).message) || e), 5000);
    } finally {
      const b = { ...this.busy };
      delete b[key];
      this.busy = b;
      this.changed();
    }
  }

  async copyPath(key: string): Promise<void> {
    const p = this.find(key);
    if (!p) return;
    this.toast((await copyText(p.name)) ? `Copied "${p.name}"` : 'The clipboard is blocked here.');
  }

  /** A Markdown summary of the project (stack, size, health, checks), copied and downloaded. */
  async shareMarkdown(key: string): Promise<void> {
    const p = this.find(key);
    if (!p) return;
    const i = p.insights;
    const md = [
      `# ${p.display || p.name}`,
      p.aiLine || (i && i.readme) || '',
      '',
      `- Stack: ${p.frameworks.join(', ') || 'not detected'}`,
      `- Size: ${p.files} files, ${p.lines.toLocaleString()} lines, about ${p.tokens.toLocaleString()} tokens`,
      `- Languages: ${p.languages.map(([l, s]) => `${l} ${Math.round(s * 100)}%`).join(', ')}`,
      i ? `- Health: ${i.health.score}/100 (${i.health.parts.map((x) => `${x.label} ${x.ok ? 'yes' : 'no'}`).join(', ')})` : '',
      i && i.tests.length ? `- Tests: ${i.tests.join(', ')}` : '',
      i && i.ci.length ? `- CI: ${i.ci.join(', ')}` : '',
      i && i.licence ? `- Licence: ${i.licence}` : '',
      p.git ? `- Git: ${p.git.branch} @ ${p.git.commit}${p.git.message ? ` (${p.git.message})` : ''}` : '',
      p.github ? `- GitHub: https://github.com/${p.github}` : '',
      p.notes ? `\n${p.notes}` : '',
    ].filter((l) => l !== '').join('\n');
    const ok = await copyText(md);
    downloadText(`${(p.display || p.name).replace(/[^\w.-]+/g, '-')}.md`, md, 'text/markdown');
    this.toast(ok ? 'Summary copied and downloaded as Markdown' : 'Summary downloaded as Markdown');
  }

  /** Compares the file lists of two selected projects in File Compare. */
  compareSelected(): void {
    const [a, b] = [...this.selected].map((k) => this.find(k)).filter((p): p is ProjectRecord => !!p);
    if (!a || !b) return this.toast('Select two projects to compare.');
    if (!a.paths || !b.paths) return this.toast('Open both projects once more so their file lists are known.');
    toCompare(a.paths.join('\n') + '\n', b.paths.join('\n') + '\n', `${a.display || a.name} (files)`, `${b.display || b.name} (files)`);
  }

  exportList(): void {
    downloadText(`opendevv-workspaces-${new Date().toISOString().slice(0, 10)}.json`, exportProjects(this.projects), 'application/json');
    this.toast('Project list downloaded');
  }

  async importList(file: File): Promise<void> {
    try {
      const r = importProjects(await file.text());
      this.projects = r.list;
      this.toast(`Imported ${r.added} project${r.added === 1 ? '' : 's'}`);
    } catch (e) {
      this.toast(String((e && (e as Error).message) || e), 5000);
    }
  }

  mergeDups(): void {
    this.projects = mergeDuplicates(this.projects);
    this.toast('Duplicates merged');
  }
}
