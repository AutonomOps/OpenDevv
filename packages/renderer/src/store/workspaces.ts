/**
 * OpenDevv-v0/store/workspaces.ts
 *
 * Opening, switching and reconnecting workspaces (cloud sandbox, local folder, GitHub) and refreshing the preview.
 */
import { chooseFiles, selectedFiles } from '../../../workspaces/src/selectedFiles';
import { forgetDrafts } from './editor';
import { forgetRepo } from '../../../graph/src/contracts';
import type { Store } from './Store';
import { GitHub, openGitHub, parseRepo } from '../../../workspaces/src/github';
import { kv } from '../../../workspaces/src/kv';
import { buildPreview } from '../../../workspaces/src/preview';
import {
  canPickDirectory,
  createCloud,
  folderAccessBlock,
  forgetLastFolder,
  loadCloud,
  localFromFileList,
  localFromHandle,
  localIdFor,
  openLocalFolder,
  openNativeFolder,
  saveChangesToFolder,
} from '../../../workspaces/src/sources';
import { dropGraph, graphCacheKeys } from '../../../graph/src';
import { endStoredWaits } from './events';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const workspacesMethods = {
  /* ------------------------------------------------------------ workspaces */
  async useWorkspace(this: Store, ws?: any, { silent }: any = {}) {
    if (this.disposed) return;
    if (this.running || this.restoring || this.savingFile || this.ship?.busy) {
      this.notify('Wait for the current operation to finish before switching workspace');
      return;
    }
    this.clearPending();
    const opening = this.requestGeneration;
    // The transcript being left is saved without a wait row on "retrying".
    this.settleAllWaits();
    await this.flushSessions();
    const sessions = await kv.get('sessions:' + ws.id);
    // Switch the file source and transcript together. Another selection,
    // restore or run while storage was busy takes precedence.
    if (this.disposed || opening !== this.requestGeneration || this.running || this.restoring || this.savingFile || this.ship?.busy) return;
    this.flushSessions();
    this.clearPending();
    clearTimeout(this._probeT);
    this.previewHost?.reset('workspace');
    if (this.wsUnsub) this.wsUnsub();
    this.ws = ws;
    this.wsUnsub = ws.on((change: any) => this.onWsChange(change));
    const rec = { id: ws.id, kind: ws.kind, name: ws.name, meta: { ...ws.meta }, at: Date.now() };
    this.workspaces = [rec, ...this.workspaces.filter((w) => w.id !== ws.id)].slice(0, 12);
    kv.set('workspaces', this.workspaces);
    this.sessions = sessions || [];
    // No run outlives a reload or a switch: wait rows saved mid-wait (or by older builds) load as notes.
    endStoredWaits(this.sessions);
    if (!this.sessions.length) this.sessions = [this.makeSession()];
    this.activeId = this.sessions[0].id;
    // Hidden pages do not render on a workspace switch. Retire their work now.
    (this as any).askCode?.workspaceChanged();
    this.ui.openFile = null;
    this.ui.openChange = null;
    this.ui.modal = null;
    this.fileRequest = undefined;
    this.fileCache = { path: null, text: '' };
    this.preview = { html: null, entry: null, entryPref: null, logs: [], driving: false, probe: null, engineLoadAt: 0, error: '', checks: 0, showUntil: 0 };
    if (this.frameRef.current) this.refreshPreview();
    // A full preference store must never leave the previous transcript
    // attached to the new workspace. Remember the selection only after
    // switching the files, session and preview together.
    let remembered = true;
    try {
      localStorage.setItem('opendevv-v0.ws', ws.id);
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      remembered = false;
    }
    // Servers switched on only for this workspace start connecting now, so the first run here can offer them.
    this.prepareMcp(ws.id);
    if (!silent) this.notify(remembered ? `Opened ${ws.name}` : `Opened ${ws.name}. Could not remember this workspace for next time.`);
    this.changed();
  },
  onWsChange(this: Store, change?: { type: string }) {
    this.fileRequest = undefined;
    this.redo_ = null;
    this.ui.confirmRevert = false;
    // A new baseline or an outside edit also breaks the chain during a run.
    if (change && ['baseline', 'disk', 'scan'].includes(change.type)) {
      for (const session of this.sessions) session.checkpointScope = undefined;
    }
    this.fileCache = { path: null, text: '' };
    this.schedulePreview(700);
    this.changed();
  },
  schedulePreview(this: Store, delay: number) {
    const ws = this.ws;
    this.previewRequest = undefined;
    clearTimeout(this._pvT);
    // live preview follows the files (Bolt-style) unless an agent is driving the page right now
    this._pvT = setTimeout(() => {
      if (this.disposed || ws !== this.ws || this.preview.checks || this.restoring) return;
      if (!this.running || Date.now() - this.preview.engineLoadAt > 4000) this.refreshPreview();
    }, delay);
  },
  async refreshPreview(this: Store) {
    if (!this.ws || this.disposed) return;
    clearTimeout(this._pvT);
    const ws = this.ws;
    const revision = ws.revision;
    const request = this.previewRequest = Symbol();
    const stale = () => this.disposed || request !== this.previewRequest || this.ws !== ws;
    try {
      const built = await buildPreview(ws, this.preview.entryPref);
      if (stale()) return;
      this.preview.entry = built.entry;
      this.preview.html = built.html;
      this.preview.error = '';
      this.preview.logs = [];
      if (!built.html) this.previewHost?.reset();
      if (built.html && this.frameRef.current) {
        this.changed();
        const result = await this.previewHost.load(built.html, undefined, revision);
        // A newer preview owns its own UI. A timeout on this one should
        // surface the failed stage instead of leaving a blank frame.
        if (stale() || !result.error) return;
        throw new Error(result.error);
      }
    } catch (e) {
      if (stale()) return;
      this.previewHost?.reset();
      // If the selected file disappeared, there may be only one HTML file
      // left and no entry picker. The next Reload must rediscover that page.
      if (this.preview.entryPref && !ws.has(this.preview.entryPref)) this.preview.entryPref = null;
      this.preview.entry = this.preview.html = null;
      this.preview.logs = [];
      this.preview.error = e.message;
    }
    this.changed();
  },
  async newCloud(this: Store, template = 'web') {
    const n = this.workspaces.filter((w) => w.kind === 'cloud').length + 1;
    const ws = await createCloud(`Sandbox ${n}`, template);
    await this.useWorkspace(ws);
  },
  async openFiles(this: Store) {
    if (this.running) return this.notify('Stop the current run before switching workspace');
    try {
      const { handles, workspace } = await chooseFiles();
      await kv.set('handle:' + workspace.id, handles);
      await this.useWorkspace(workspace);
    } catch (error) {
      if (error.name !== 'AbortError') this.notify(error.message);
    }
  },
  async openLocal(this: Store) {
    const ui = this.ui as any;
    // the picker has to be the first thing the click does: browsers only show it during a fresh user gesture
    const block = folderAccessBlock();
    if (block && block !== 'native') {
      ui.localBlocked = block;
      ui.modal = 'workspace';
      this.changed();
      return;
    }
    try {
      if (!canPickDirectory()) {
        this.dirInputRef.current && this.dirInputRef.current.click();
        return;
      }
      const ws = await openLocalFolder();
      const handle = (ws as any).handle || null;
      if (handle) {
        ws.id = await localIdFor(handle, this.workspaces);
        await kv.set('handle:' + ws.id, handle);
      }
      ui.localBlocked = null;
      await this.useWorkspace(ws);
      if (ws.meta.capped) this.notify(`${ws.name} has more than 4,000 files: OpenDevv loaded the first 4,000 (node_modules, .git and build folders are skipped)`);
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (e && (e.name === 'SecurityError' || e.name === 'NotAllowedError')) {
        ui.localBlocked = 'frame';
        this.changed();
        return;
      }
      this.notify(e.message || String(e));
    }
  },
  /** Opens this page in its own tab, where folder pickers are allowed. */
  openInOwnTab(this: Store) {
    window.open(location.href, '_blank', 'noopener');
  },
  /** Read-only fallback: the plain folder input works everywhere (edits are saved later with saveToFolder). */
  importReadOnly(this: Store) {
    (this.ui as any).localBlocked = null;
    if (this.dirInputRef.current) this.dirInputRef.current.click();
    this.changed();
  },
  /** Writes a read-only import's changes into the folder it came from. */
  async saveToFolder(this: Store) {
    if (!this.ws || this.restoring || this.savingFile || this.running) return;
    const ws = this.ws;
    const revision = ws.revision;
    if (folderAccessBlock() === 'frame') {
      this.notify('Saving to a folder is blocked inside this embedded preview. Open OpenDevv in its own tab, or download the zip or patch.');
      return;
    }
    try {
      const r = await saveChangesToFolder(ws);
      if (ws !== this.ws || this.disposed) return;
      this.notify(`Saved to ${r.folder}: ${r.written} written${r.removed ? `, ${r.removed} deleted` : ''}${r.failed.length ? `, ${r.failed.length} failed (${r.failed.slice(0, 3).join(', ')})` : ''}`);
      if (!r.failed.length && revision === ws.revision) await ws.commitBaseline();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      this.notify(e.message || String(e));
    }
    this.changed();
  },
  /** Re-reads a live folder from disk (files added or edited outside OpenDevv). */
  async rescanLocal(this: Store) {
    if (!this.ws || !this.ws.live || this.restoring || this.savingFile || this.running) return;
    const ws = this.ws;
    try {
      const n = await ws.scan();
      if (ws !== this.ws || this.disposed) return;
      this.ws.meta.scannedAt = Date.now();
      this.notify(`Rescanned ${this.ws.name}: ${n} files`);
    } catch (e) {
      this.notify(e.message || String(e));
    }
    this.changed();
  },
  /**
   * Removes a repository from OpenDevv: its Recent entry, sessions, saved folder access, cloud files (sandboxes only),
   * project memory and OpenDevv-Graph index. Never touches the folder on disk or the repository on GitHub. Two clicks.
   */
  async removeWorkspace(this: Store, id?: any) {
    const ui = this.ui as any;
    if (this.running || this.restoring || this.savingFile || this.ship?.busy) {
      this.notify('Stop the current run before removing a repository');
      return;
    }
    const rec = this.workspaces.find((w) => w.id === id) || (this.ws && this.ws.id === id ? { id, kind: this.ws.kind, name: this.ws.name } : null);
    if (!rec) return;
    // Retire the previous deadline on confirmation or a different selection.
    // A failed transaction can immediately rearm the very same workspace.
    clearTimeout(ui.confirmRemoveTimer);
    if (ui.confirmRemove !== id) {
      ui.confirmRemove = id;
      this.changed();
      ui.confirmRemoveTimer = setTimeout(() => {
        if (ui.confirmRemove === id) {
          ui.confirmRemove = null;
          this.changed();
        }
      }, 4000);
      return;
    }
    ui.confirmRemove = null;
    // Keep the Recent entry, drafts and open project intact on abort.
    // Read the current list in the transaction to preserve other tabs' entries.
    const browserFolder = rec.kind === 'local' && (!rec.meta?.access || rec.meta.access === 'fs-access');
    const activeHandle = this.ws?.id === id && (this.ws as any).handle;
    let savedHandle;
    this.savingFile = true;
    try {
      savedHandle = browserFolder ? activeHandle || await kv.get('handle:' + id) : null;
      const keys = ['sessions:' + id, 'handle:' + id, ...graphCacheKeys(id)];
      if (rec.kind === 'cloud') keys.push('ws:' + id);
      await kv.update<typeof this.workspaces>('workspaces', current =>
        (current ?? this.workspaces).filter(w => w.id !== id), keys);
    } catch {
      this.notify('Could not remove this project. Check browser storage and try again.');
      return;
    } finally {
      this.savingFile = false;
      if (this.queueWaitingForSave) {
        this.queueWaitingForSave = false;
        this.drainQueue();
      }
      this.changed();
    }
    if (this.ws?.id === id) {
      this.clearPending();
      clearTimeout(this._saveT);
      this._saveT = 0;
    }
    this.workspaces = this.workspaces.filter((w) => w.id !== id);
    if (savedHandle?.isSameEntry) await forgetLastFolder(savedHandle);
    try {
      localStorage.removeItem('opendevv.memory.' + id);
    } catch {
      /* storage unavailable */
    }
    forgetDrafts(this, id);
    dropGraph(id);
    forgetRepo(rec.name || id); // its routes and tools no longer count as provided or consumed
    if (this.ws && this.ws.id === id) {
      const next = this.workspaces.find((w) => w.kind === 'cloud');
      const ws = next ? await loadCloud(next.id) : null;
      if (ws) await this.useWorkspace(ws, { silent: true });
      else await this.newCloud('web');
    }
    this.notify(`Removed ${rec.name} from OpenDevv. ${rec.kind === 'cloud' ? 'Its sandbox files were deleted.' : rec.kind === 'github' ? 'Nothing changed on GitHub.' : 'Nothing changed on disk.'}`);
    this.changed();
  },
  async onDirInput(this: Store, e?: any) {
    try {
      const ws = await localFromFileList(e.target.files);
      await this.useWorkspace(ws);
    } catch (err) {
      this.notify(err.message);
    }
    e.target.value = '';
  },
  async reconnectLocal(this: Store, rec?: any) {
    try {
      if (rec?.meta?.access === 'native') {
        // A legacy name alone cannot prove which folder owns its sessions.
        if (!rec.id?.startsWith('native:')) throw new Error('Use Choose folder to reopen this older project with a verified folder identity.');
        return await this.useWorkspace(await openNativeFolder(rec.id));
      }
      if (rec?.meta?.access === 'import') throw new Error('Re-import this folder to start a new session.');
      // the folder's own saved handle; older sessions only kept the last one
      const h = rec?.id ? await kv.get('handle:' + rec.id) : await kv.get('local:last');
      if (!h) throw new Error('OpenDevv has no saved access to this folder. Choose it again with "Choose folder".');
      const ws = rec?.meta?.access === 'files' ? await selectedFiles(h) : await localFromHandle(h);
      ws.id = rec?.id || await localIdFor(h, this.workspaces);
      await kv.set('handle:' + ws.id, h);
      await this.useWorkspace(ws);
    } catch (e) {
      if (e && e.name === 'SecurityError') {
        (this.ui as any).localBlocked = 'frame';
        this.changed();
        return;
      }
      this.notify(e.message);
    }
  },
  async reopenGitHub(this: Store, rec?: any) {
    const ws = await openGitHub({
      token: this.settings.ghToken,
      owner: rec.meta.owner,
      repo: rec.meta.repo,
      branch: rec.meta.branch,
    });
    ws.id = rec.id;
    return ws;
  },
  async connectGitHub(this: Store, repoStr?: any) {
    const parsed = parseRepo(repoStr || this.gh.repo);
    if (!parsed) {
      this.gh.error = 'Use owner/repo or a github.com URL';
      this.changed();
      return;
    }
    this.gh.busy = true;
    this.gh.error = '';
    this.changed();
    try {
      if (this.gh.token !== this.settings.ghToken) {
        this.settings.ghToken = this.gh.token;
        this.saveSettings();
      }
      const ws = await openGitHub({ token: this.settings.ghToken, ...parsed, branch: this.gh.branch || parsed.branch });
      ws.id = `gh:${ws.meta.owner}/${ws.meta.repo}@${ws.meta.branch}`;
      await this.useWorkspace(ws);
    } catch (e) {
      this.gh.error = e.message;
    }
    this.gh.busy = false;
    this.changed();
  },
  async loadGhRepos(this: Store) {
    this.gh.busy = true;
    this.gh.error = '';
    this.changed();
    try {
      const g = new GitHub(this.gh.token);
      this.gh.user = await g.user();
      this.gh.repos = await g.repos();
      this.settings.ghToken = this.gh.token;
      this.saveSettings();
    } catch (e) {
      this.gh.error = e.message;
    }
    this.gh.busy = false;
    this.changed();
  },
  async openRecent(this: Store, rec?: any) {
    if (rec.id === this.ws?.id) {
      this.ui.modal = null;
      this.changed();
      return;
    }
    try {
      if (rec.kind === 'cloud') {
        const ws = await loadCloud(rec.id);
        if (ws) return this.useWorkspace(ws);
        throw new Error('Sandbox not found');
      }
      if (rec.kind === 'github') return this.useWorkspace(await this.reopenGitHub(rec));
      if (rec.kind === 'local') return this.reconnectLocal(rec);
      this.notify('Re-import this folder to continue');
    } catch (e) {
      this.notify(e.message);
    }
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type WorkspacesMethods = typeof workspacesMethods;
