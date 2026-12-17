/**
 * OpenDevv-v0/store/files.ts
 *
 * File and change actions: open, expand folders, export as zip or patch, revert everything, ship to GitHub.
 */
import type { Store } from './Store';
import { slug } from './constants';
import { toPatch } from '../../../workspaces/src/diff';
import { shipToGitHub } from '../../../workspaces/src/github';
import { download, exportZip } from '../../../workspaces/src/zip';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const filesMethods = {
  /* ------------------------------------------------------------ files, changes, export */
  async openFile(this: Store, path?: any) {
    const request = this.fileRequest = Symbol();
    const workspace = this.ws!;
    this.ui.openFile = path;
    this.ui.tab = 'code';
    this.changed();
    let text: string;
    let failed = false;
    try {
      text = await workspace.read(path);
    } catch (e) {
      failed = true;
      text = '// ' + e.message;
    }
    if (this.disposed || this.ws !== workspace || request !== this.fileRequest || path !== this.ui.openFile) return;
    this.fileCache = failed ? { path, text, failed } : { path, text };
    this.changed();
  },
  toggleDir(this: Store, d?: any) {
    this.ui.dirs[d] = !this.ui.dirs[d];
    this.changed();
  },
  openChange(this: Store, path?: any) {
    this.ui.openChange = path;
    this.ui.tab = 'changes';
    if (this.width < 1180) this.ui.workOpen = true;
    this.changed();
  },
  async exportZip(this: Store) {
    const ws = this.ws;
    if (!ws) return;
    const revision = ws.revision;
    try {
      const archive = await exportZip(ws);
      if (this.disposed || this.ws !== ws) return;
      if (revision !== ws.revision) return this.notify('Workspace changed during ZIP export. Try again.');
      download(archive, ws.name.replace(/[^\w.-]+/g, '-') + '.zip');
      this.notify('Zip downloaded');
    } catch (error) {
      if (!this.disposed && this.ws === ws) this.notify(error instanceof Error ? error.message : 'Could not export ZIP.');
    }
  },
  exportPatch(this: Store) {
    if (!this.ws) return;
    try {
      const changes = this.ws.patchChanges();
      if (!changes.length) return this.notify('No changes');
      download(new Blob([toPatch(changes)], { type: 'text/x-diff' }), `${this.ws.name}-opendevv.patch`);
    } catch (error) {
      this.notify(error instanceof Error ? error.message : 'Could not export patch.');
    }
  },
  async revertAll(this: Store) {
    if (!this.ws || this.running || this.restoring || this.ship?.busy) return this.notify('Wait for the current operation to finish');
    const revision = this.ws.revision;
    if (this.ui.confirmRevert !== revision) {
      this.ui.confirmRevert = revision;
      this.changed();
      setTimeout(() => {
        if (this.ui.confirmRevert !== revision) return;
        this.ui.confirmRevert = false;
        this.changed();
      }, 3500);
      return;
    }
    this.ui.confirmRevert = false;
    await this.restoreFiles(new Map(), () => this.notify('All changes reverted'));
  },
  openShip(this: Store) {
    if (!this.ws || this.running || this.restoring || this.ship?.busy) return this.notify('Wait for the current operation to finish');
    const s = this.session;
    const ch = this.ws.changes();
    if (!ch.length) {
      this.notify('No changes to ship');
      return;
    }
    this.ship = {
      revision: this.ws.revision,
      base: this.ws.meta.headBranch || this.ws.meta.branch,
      sessionId: s.id,
      branch: `opendevv/${slug(s.title)}-${Math.random().toString(36).slice(2, 6)}`,
      message: s.title.replace(/^\/\w+\s*—?\s*/, '') || 'Changes from OpenDevv',
      prTitle: s.title,
      prBody: `Built with OpenDevv (${this.settings.model}).\n\n${ch.map((c) => `- ${c.status} \`${c.path}\` (+${c.stats.add} −${c.stats.del})`).join('\n')}`,
      openPr: true,
      busy: false,
      steps: [],
      result: null,
      error: '',
    };
    this.ui.modal = 'ship';
    this.changed();
  },
  async doShip(this: Store) {
    const sh = this.ship;
    if (sh.busy || this.savingFile) return;
    if (sh.result) {
      this.ui.modal = null;
      this.changed();
      return;
    }
    const ws = this.ws;
    const session = this.session;
    const isCurrent = () => !this.disposed && this.ws === ws && this.ship === sh && this.session === session
      && session?.id === sh.sessionId && ws?.revision === sh.revision && !this.running && !this.restoring;
    if (!ws || !isCurrent()) {
      sh.error = 'The workspace changed. Reopen Ship to review the current changes.';
      this.changed();
      return;
    }
    const { branch, message, prTitle, openPr } = sh;
    sh.busy = true;
    sh.error = '';
    sh.steps = [];
    this.changed();
    try {
      // Enhancements 1 and 9: the run receipt becomes the PR description, and commits are stacked by area.
      const rs: any = (this as any).runSettings ? (this as any).runSettings() : this.settings;
      const enh = (rs && rs.enh) || {};
      let body = sh.prBody;
      if (!body && enh.receipt !== false) body = (await ws.read('RECEIPT.md').catch(() => '')) || '';
      if (!isCurrent()) throw new Error('Workspace changed. Review your changes before pushing.');
      const res = await shipToGitHub(ws, {
        branch: branch.trim(),
        message: message.trim() || 'Changes from OpenDevv',
        prTitle,
        prBody: body,
        openPr,
        isCurrent,
        stacked: enh.stacked !== false,
        onStep: (t?: any) => {
          sh.steps.push(t);
          this.changed();
        },
      });
      sh.result = res;
      sh.error = res.prError;
      if (!this.disposed && this.ws === ws && this.sessions.includes(session)) {
        this.push(session, { type: 'shipped', url: res.url, pr: res.pr, branch: branch.trim() });
        this.saveSessions();
      }
    } catch (e) {
      sh.error = e.message;
    }
    sh.busy = false;
    this.changed();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type FilesMethods = typeof filesMethods;
