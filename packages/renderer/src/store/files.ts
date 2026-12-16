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
    this.ui.openFile = path;
    this.ui.tab = 'code';
    this.changed();
    try {
      this.fileCache = { path, text: await this.ws!.read(path) };
    } catch (e) {
      this.fileCache = { path, text: '// ' + e.message };
    }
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
    download(await exportZip(this.ws), `${this.ws!.name.replace(/[^\w.-]+/g, '-')}.zip`);
    this.notify('Zip downloaded');
  },
  exportPatch(this: Store) {
    const c = this.ws!.changes();
    if (!c.length) {
      this.notify('No changes');
      return;
    }
    download(new Blob([toPatch(c)], { type: 'text/x-diff' }), `${this.ws!.name}-opendevv.patch`);
  },
  async revertAll(this: Store) {
    if (!this.ui.confirmRevert) {
      this.ui.confirmRevert = true;
      this.changed();
      setTimeout(() => {
        this.ui.confirmRevert = false;
        this.changed();
      }, 3500);
      return;
    }
    this.ui.confirmRevert = false;
    await this.ws!.restore(new Map());
    this.notify('All changes reverted');
    this.refreshPreview();
  },
  openShip(this: Store) {
    const s = this.session;
    const ch = this.ws!.changes();
    if (!ch.length) {
      this.notify('No changes to ship');
      return;
    }
    this.ship = {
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
    if (sh.busy) return;
    sh.busy = true;
    sh.error = '';
    sh.steps = [];
    this.changed();
    try {
      // Enhancements 1 and 9: the run receipt becomes the PR description, and commits are stacked by area.
      const rs: any = (this as any).runSettings ? (this as any).runSettings() : this.settings;
      const enh = (rs && rs.enh) || {};
      let body = sh.prBody;
      if (!body && enh.receipt !== false) body = (await Promise.resolve(this.ws!.read('RECEIPT.md')).catch(() => '')) || '';
      const res = await shipToGitHub(this.ws, {
        branch: sh.branch.trim(),
        message: sh.message.trim() || 'Changes from OpenDevv',
        prTitle: sh.prTitle,
        prBody: body,
        openPr: sh.openPr,
        stacked: enh.stacked !== false,
        onStep: (t?: any) => {
          sh.steps.push(t);
          this.changed();
        },
      });
      sh.result = res;
      this.push(this.session, { type: 'shipped', url: res.url, pr: res.pr, branch: sh.branch });
      this.saveSessions();
    } catch (e) {
      sh.error = e.message;
    }
    sh.busy = false;
    this.changed();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type FilesMethods = typeof filesMethods;
