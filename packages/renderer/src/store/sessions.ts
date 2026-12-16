/**
 * OpenDevv-v0/store/sessions.ts
 *
 * Sessions: create, select, delete, append blocks, autoscroll and the append-only trace.
 */
import type { Store } from './Store';
import { uid } from './constants';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const sessionsMethods = {
  /* ------------------------------------------------------------ sessions */
  makeSession(this: Store, title = 'New session') {
    return {
      id: uid('s_'),
      title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      status: 'idle',
      blocks: [],
      history: [],
      checkpoints: {},
      checkpointScope: undefined as { workspace: string; session: string; revision: string; ids: string[] } | undefined,
      usage: { in: 0, out: 0, cost: 0, calls: 0, tools: 0 },
      run: null,
      trace: [],
    };
  },
  newSession(this: Store) {
    if (this.restoring) return this.notify('Wait for the restore to finish');
    this.clearPending();
    if (this.running) {
      this.notify('A run is in progress — it keeps going in its own session');
    }
    const s = this.makeSession();
    this.sessions.unshift(s);
    this.activeId = s.id;
    this.ui.page = 'code';
    this.ui.sidebarOpen = false;
    this.saveSessions();
    this.changed();
    setTimeout(() => this.inputRef.current && this.inputRef.current.focus(), 60);
  },
  selectSession(this: Store, id?: any) {
    if (this.restoring) return this.notify('Wait for the restore to finish');
    if (!this.sessions.some(s => s.id === id)) return;
    if (this.activeId !== id) this.clearPending();
    this.activeId = id;
    this.ui.page = 'code';
    this.ui.sidebarOpen = false;
    this.changed();
  },
  deleteSession(this: Store, id?: any) {
    if (this.restoring) return this.notify('Wait for the restore to finish');
    const s = this.sessions.find((x) => x.id === id);
    if (!s) return;
    if (s.status === 'running') {
      this.notify('Stop the run first');
      return;
    }
    if (this.activeId === id) this.clearPending();
    this.sessions = this.sessions.filter((x) => x.id !== id);
    if (!this.sessions.length) this.sessions = [this.makeSession()];
    if (this.activeId === id) this.activeId = this.sessions[0].id;
    this.saveSessions();
    this.changed();
  },
  push(this: Store, s?: any, block?: any) {
    block.id = block.id || uid('b_');
    block.at = block.at || Date.now();
    s.blocks.push(block);
    s.updatedAt = Date.now();
    this.changed();
    this.autoscroll();
    return block;
  },
  autoscroll(this: Store) {
    requestAnimationFrame(() => {
      const el = this.streamRef.current;
      if (!el) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 700) el.scrollTop = el.scrollHeight;
    });
  },
  trace(this: Store, s?: any, agent?: any, type?: any, text?: any) {
    if (!s.trace) s.trace = [];
    s.trace.push({ at: Date.now(), agent: agent || 'harness', type, text: String(text || '').slice(0, 300) });
    if (s.trace.length > 800) s.trace.shift();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type SessionsMethods = typeof sessionsMethods;
