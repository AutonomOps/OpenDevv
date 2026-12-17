import type { XProject } from '../files';
import type { ProjectState } from '../project';
import type { AmplifyController } from './controller';
import { loadMemory, projectKey, saveMemory, type WorkspaceMemory } from './store';
import { t } from './strings';

type Refresh = Awaited<ReturnType<ProjectState['prepareReload']>>;
type Selection = Pick<WorkspaceMemory, 'selected' | 'pinned' | 'testCommand'>;
interface Conflict {
  project: XProject;
  refresh?: Refresh;
  local: string;
  saved: string;
  changes: string[];
}

function paths(s: Selection | null): string {
  // Paths can contain punctuation, so joining on a delimiter loses information.
  return s ? JSON.stringify([[...s.selected].sort(), [...s.pinned].sort()]) : '';
}

function signature(s: Selection | null): string {
  return paths(s) + '#' + (s?.testCommand || '');
}

/** Keep the prompt's existing snapshot until the author accepts changed inputs. */
export class FolderSession {
  accessLost = false;
  busy = false;
  conflict: Conflict | null = null;
  private check = 0;
  private stored: Selection | null = null;
  private local = '';

  constructor(private c: AmplifyController) {}

  private selection(): Selection {
    return { selected: [...this.c.proj.selected], pinned: [...this.c.proj.pinned], testCommand: this.c.plus.testCommand };
  }

  open(memory: WorkspaceMemory | null): void {
    this.check++;
    this.busy = this.accessLost = false;
    this.conflict = null;
    // Restoring a moved file may already have reconciled a saved path.
    this.stored = memory;
    this.local = signature(this.selection());
  }

  /** Called during rendering. Never auto-save over edits made while disconnected. */
  remember(): void {
    const p = this.c.proj.project;
    if (!p || this.accessLost || this.busy) return;
    if (this.conflict?.project !== p) this.conflict = null;
    if (this.conflict) return;
    const selection = this.selection();
    const local = signature(selection);
    if (local === this.local) return;
    if (p.handle && this.review(p)) return;
    saveMemory(projectKey(p), { ...selection, exclude: this.c.prefs.exclude, at: Date.now() });
    this.local = local;
    if (signature(loadMemory(projectKey(p))) === local) this.stored = selection;
  }

  private review(p: XProject, refresh?: Refresh, accept?: Conflict): boolean {
    const memory = loadMemory(projectKey(p));
    const saved = signature(memory);
    const local = signature(this.selection());
    const changes: string[] = [];
    // Paths and the test command are independent edits. Accepting someone else's
    // selection must not discard a command typed locally while disconnected.
    const selectionChanged = saved !== local && paths(this.stored) !== paths(memory);
    const commandChanged = saved !== local && (this.stored?.testCommand || '') !== (memory?.testCommand || '');
    if (selectionChanged) {
      changes.push('Saved selection • ' + (memory?.selected.join(', ') || 'No files'));
      changes.push('Saved pins • ' + (memory?.pinned.join(', ') || 'None'));
    }
    if (commandChanged) changes.push('Saved test command • ' + (memory?.testCommand || 'None'));
    if (refresh) {
      const files = new Map(refresh.next.files.map(f => [f.path, f]));
      const { selected, pinned } = this.c.proj;
      for (const file of p.files) {
        if (!selected.has(file.path) && !pinned.has(file.path)) continue;
        const next = files.get(file.path);
        if (!next) changes.push('Unavailable • ' + file.path);
        else if (file.text !== next.text || file.bom !== next.bom || file.lossy !== next.lossy) changes.push('Changed • ' + file.path);
      }
    }
    if (changes.length && (!accept || saved !== accept.saved || local !== accept.local)) {
      this.conflict = { project: p, refresh, local, saved, changes };
      return true;
    }
    if (selectionChanged && accept) {
      const available = new Set((refresh?.next || p).files.map(f => f.path));
      const allowed = (path: string) => available.has(path) && !this.c.proj.isExcluded(path);
      this.c.proj.selected = new Set(memory?.selected.filter(allowed));
      this.c.proj.pinned = new Set(memory?.pinned.filter(allowed));
    }
    if (commandChanged && accept) this.c.plus.testCommand = memory?.testCommand || '';
    if (accept) this.local = signature(this.selection());
    this.stored = memory;
    this.conflict = null;
    if (refresh) {
      this.c.plus.related = [];
      this.c.plus.relatedKey = '';
      this.c.plus.indexNote = '';
      this.c.plus.split = null;
      this.c.toast(t('reload.done', refresh.apply()));
    }
    return false;
  }

  resolve(conflict: Conflict, keep: boolean): void {
    if (this.conflict !== conflict || conflict.project !== this.c.proj.project || this.accessLost || this.busy) return;
    if (keep) {
      // Do not let a click on an older warning overwrite a new selection.
      const memory = loadMemory(projectKey(conflict.project));
      const saved = signature(memory);
      if (saved === conflict.saved) {
        this.conflict = null;
        // Declining a disk-only refresh must not persist an unsent draft.
        if (saved !== signature(this.stored)) this.local = '';
        this.stored = memory;
      } else this.review(conflict.project, conflict.refresh);
    } else this.review(conflict.project, conflict.refresh, conflict);
    this.c.changedNow();
  }

  async reload(reconnect = false): Promise<void> {
    const p = this.c.proj.project;
    if (!p?.handle || this.busy) return;
    const check = ++this.check;
    const active = () => check === this.check && this.c.proj.project === p;
    this.busy = true;
    this.c.changedNow();
    try {
      if (reconnect) {
        const h = p.handle as unknown as { requestPermission(o: { mode: string }): Promise<string> };
        if (await h.requestPermission({ mode: 'read' }) !== 'granted' || !active()) return;
      }
      const refresh = await this.c.proj.prepareReload();
      if (!active()) return;
      this.accessLost = false;
      this.review(p, refresh);
    } catch (e) {
      if (!active()) return;
      const name = (e as Error).name;
      if (['NotAllowedError', 'SecurityError', 'NotFoundError'].includes(name)) this.accessLost = true;
      else this.c.error = String((e as Error).message || e);
    } finally {
      if (check === this.check) {
        this.busy = false;
        this.c.changedNow();
      }
    }
  }

  async checkAccess(): Promise<void> {
    const p = this.c.proj.project;
    // A grant alone cannot replace a reconnect. First reconcile the folder read.
    if (!p?.handle || this.busy || this.accessLost) return;
    const check = ++this.check;
    try {
      const h = p.handle as unknown as { queryPermission(o: { mode: string }): Promise<string> };
      const permission = await h.queryPermission({ mode: 'read' });
      if (check === this.check && this.c.proj.project === p && permission !== 'granted') {
        this.accessLost = true;
        this.c.changedNow();
      }
    } catch {
      /* A browser without queryPermission still reports access loss on Reload. */
    }
  }
}
