/**
 * OpenDevv-v0/store/history.ts
 *
 * Checkpoints and session history: restore, undo, redo, fork, compact, build from a plan, review, /init and the
 * slash-command dispatcher.
 */
import type { Store } from './Store';
import type { Settings } from '../../../protocol/src/domain';
import { Engine } from '../../../harness/src/Engine';
import { compactHistory } from '../../../harness/src/context/compaction';
import { modelProfile } from '../../../harness/src/context/profile';

// The transcript can outlive a folder grant or a shared workspace revision.
// Keep older checkpoints readable for diffs, but never replay unbound bytes.
function ownsHead(st: Store, s: any) {
  const head = s.checkpointScope;
  return st.ws && head?.workspace === st.ws.id && head.session === s.id &&
    head.revision === st.ws.revision && Array.isArray(head.ids);
}

function checkpoint(st: Store, s: any, cpId: string) {
  const idx = s.blocks.findIndex((b: any) => b.cpId === cpId && b.type === 'user');
  if (idx < 0 || !s.checkpoints[cpId] || !ownsHead(st, s) || !s.checkpointScope.ids.includes(cpId)) {
    st.notify('This checkpoint belongs to a different session or file revision. No files changed.');
    return;
  }
  return { idx, snap: new Map(Object.entries<string | null>(s.checkpoints[cpId])) };
}

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const historyMethods = {
  /* ------------------------------------------------------------ checkpoints */
  captureCheckpoint(this: Store, s: any, cpId: string) {
    this.redo_ = null;
    const ws = this.ws!;
    if (!ownsHead(this, s)) {
      s.checkpointScope = { workspace: ws.id, session: s.id, revision: ws.revision, ids: [] };
    }
    s.checkpointScope.ids.push(cpId);
    s.checkpoints[cpId] = Object.fromEntries(ws.snapshot());
  },
  // The session, workspace and history stay paired until the final disk
  // operation has settled. A partial restore must never create a redo entry.
  async restoreFiles(this: Store, snapshot: Map<string, string | null>, complete: () => void) {
    const ws = this.ws;
    const session = this.session;
    if (!ws || this.disposed) return;
    if (this.running || this.restoring || this.savingFile || this.ship?.busy) {
      this.notify('Wait for the current operation to finish before restoring files');
      return;
    }
    this.clearPending();
    const control = this.restoring = new AbortController();
    try {
      const { skipped } = await ws.restore(snapshot, control.signal);
      if (this.disposed || this.ws !== ws || this.session !== session) return;
      if (control.signal.aborted || skipped.length) {
        const kept = skipped.map(x => x.path).slice(0, 6).join(', ');
        const text = control.signal.aborted
          ? 'Restore stopped. Check Changes for any files already written.'
          : `Restore incomplete. Kept ${skipped.length} files as on disk: ${kept}`;
        this.push(session, { type: 'note', text });
        this.notify(text);
      } else complete();
      this.saveSessions();
      this.refreshPreview();
    } catch (error) {
      if (!this.disposed) this.notify('Restore failed: ' + error.message);
    } finally {
      this.restoring = undefined;
      this.changed();
    }
  },
  async restore(this: Store, cpId?: any, keepRedo?: any) {
    const s = this.session;
    const target = checkpoint(this, s, cpId);
    if (!target) return;
    const workspace = this.ws!;
    const before = keepRedo && workspace.snapshot();
    const reverted = s.blocks.map((b: any) => !!b.reverted);
    await this.restoreFiles(target.snap, () => {
      s.checkpointScope.revision = workspace.revision;
      if (before) this.redo_ = { workspace, session: s, revision: workspace.revision, snap: before, reverted };
      s.blocks.forEach((b: any, i: number) => {
        if (i >= target.idx) b.reverted = true;
      });
      this.push(s, { type: 'note', text: 'Files restored to before this request.' });
      this.notify('Restored checkpoint');
    });
  },
  undo(this: Store) {
    const s = this.session;
    const last = [...s.blocks].reverse().find((b) => b.type === 'user' && !b.reverted && s.checkpoints[b.cpId]);
    if (!last) {
      this.notify('Nothing to undo');
      return;
    }
    return this.restore(last.cpId, true);
  },
  async redo(this: Store) {
    const s = this.session;
    const redo = this.redo_;
    if (!redo || redo.workspace !== this.ws || redo.session !== s ||
        redo.revision !== this.ws.revision || !ownsHead(this, s)) {
      this.redo_ = null;
      this.notify('Nothing to redo');
      return;
    }
    await this.restoreFiles(redo.snap, () => {
      s.checkpointScope.revision = redo.workspace.revision;
      redo.reverted.forEach((value, i) => { s.blocks[i].reverted = value; });
      this.push(s, { type: 'note', text: 'Changes re-applied.' });
    });
  },
  async fork(this: Store, cpId?: any) {
    const s = this.session;
    const last = cpId || [...s.blocks].reverse().find(b => b.type === 'user')?.cpId;
    if (!last) {
      this.notify('Nothing to fork yet');
      return;
    }
    const target = checkpoint(this, s, last);
    if (!target) return;
    await this.restoreFiles(target.snap, () => {
      const f = this.makeSession('Fork · ' + s.title.slice(0, 40));
      f.blocks = JSON.parse(JSON.stringify(s.blocks.slice(0, target.idx)));
      const requests = f.blocks.filter((b: any) => b.type === 'user');
      f.history = s.history.slice(0, requests.length * 2);
      const ids = requests.map((b: any) => b.cpId).filter((id: string) => s.checkpointScope.ids.includes(id));
      f.checkpoints = Object.fromEntries(ids.map((id: string) => [id, s.checkpoints[id]]));
      f.checkpointScope = { workspace: this.ws!.id, session: f.id, revision: this.ws!.revision, ids };
      this.sessions.unshift(f);
      this.activeId = f.id;
      this.composer = s.blocks[target.idx].text;
      this.notify('Forked · files restored to that point');
    });
  },
  async compactSession(this: Store) {
    const s = this.session;
    if (!s.history.length) {
      this.notify('Nothing to compact yet');
      return;
    }
    try {
      this.notify('Compacting…', 8000);
      const e = new Engine({ settings: this.settings, ws: this.ws, emit: () => {}, approve: async () => 'no' });
      const sum = await e.compact(s.history);
      const before = s.history.reduce((n: any, m: any) => n + m.content.length, 0);
      s.history = [
        { role: 'user', content: 'Summary of the session so far:\n' + sum },
        { role: 'assistant', content: 'Understood. I have the context.' },
      ];
      this.push(s, {
        type: 'note',
        text: `Compacted ${Math.round(before / 4).toLocaleString()} → ${Math.round(sum.length / 4).toLocaleString()} tokens of history.`,
      });
      this.saveSessions();
      this.notify('Session compacted');
    } catch (e) {
      this.notify('Compact failed: ' + e.message);
    }
  },
  /**
   * Automatic compaction before a run. Once the session history plus the last run's system prompt, instructions and
   * tool schemas pass 70% of the model's window (COMPACT_AT), the oldest turns become one summary and the newest turns
   * stay. Returns true when the history changed; a failed or empty summary leaves it as it was. Call it before s.run is
   * replaced, so the last run's context sizes are still there; `signal` stops the summary together with the run.
   */
  async autoCompact(this: Store, s: any, signal?: AbortSignal) {
    const hooks = this as Store & { runSettings?: () => Settings };
    const settings = hooks.runSettings ? hooks.runSettings() : this.settings;
    const parts = s.run?.context?.parts;
    const overhead = parts ? Math.max(0, (parts.system || 0) + (parts.instructions || 0) + (parts.tools || 0)) : 0;
    try {
      const done = await compactHistory(
        s.history,
        modelProfile(settings),
        (older) => {
          const e = new Engine({ settings, ws: this.ws, emit: () => {}, approve: async () => 'no' });
          if (signal?.aborted) e.stop();
          else signal?.addEventListener('abort', () => e.stop(), { once: true });
          return e.compact(older);
        },
        overhead,
      );
      if (!done) return false;
      s.history = done.history;
      this.push(s, {
        type: 'note',
        text: `Compacted ${done.summarised} older messages automatically: ${done.before.toLocaleString()} → ${done.after.toLocaleString()} tokens of history.`,
      });
      this.saveSessions();
      return true;
    } catch {
      return false;
    }
  },
  buildFromPlan(this: Store, b?: any) {
    const s = this.session;
    const plan = b || [...s.blocks].reverse().find((x) => x.type === 'plan');
    if (!plan) {
      this.notify('No plan to build yet — try /plan first');
      return;
    }
    plan.approved = true;
    const steps = (plan.todos || []).map((t: any, i: any) => `${i + 1}. ${t.content}`).join('\n');
    const lastText = [...s.blocks].reverse().find((x) => x.type === 'text' && x.agent === 'planner');
    const mode = this.mode === 'plan' ? 'ask' : this.mode;
    if (this.mode === 'plan') this.mode = 'ask';
    return this.submit(plan.review ? 'Fix the review findings' : 'Approved — build the plan', {
      mode,
      prompt: `Implement this approved plan. Keep the todo list in sync as you work.\n\nPlan:\n${steps}\n\nNotes:\n${lastText ? lastText.text.slice(0, 3000) : ''}`,
    });
  },
  review(this: Store) {
    return this.submit('Review the workspace', {
      mode: 'plan',
      review: true,
      prompt:
        'Review this workspace like a skeptical senior reviewer. Look for correctness bugs, broken interactions, edge cases, accessibility, security and maintainability problems. Put each fix you recommend as a todo via update_todos (most severe first), then summarise findings by severity with file references. Do not modify files.',
    });
  },
  initAgentsMd(this: Store) {
    return this.submit('/init — write AGENTS.md', {
      mode: this.mode === 'plan' ? 'ask' : this.mode,
      strategy: 'solo',
      prompt:
        'Explore this project and write AGENTS.md at the root for coding agents: what the project is, how it is structured (key directories and files), how to run, build and test it, code conventions, and gotchas. Under 80 lines, concrete, no filler.',
    });
  },
  async command(this: Store, text?: any) {
    const [cmd, ...rest] = text.slice(1).trim().split(/\s+/);
    const arg = rest.join(' ');
    switch ((cmd || '').toLowerCase()) {
      case 'plan':
        if (arg) return this.submit(arg, { mode: 'plan' });
        this.setMode('plan');
        this.notify('Plan mode · read-only');
        return;
      case 'build':
        return this.buildFromPlan();
      case 'review':
        return this.review();
      case 'undo':
        return this.undo();
      case 'redo':
        return this.redo();
      case 'fork':
        return this.fork();
      case 'compact':
        return this.compactSession();
      case 'init':
        return this.initAgentsMd();
      case 'diff':
        return this.setTab('changes');
      case 'export':
        return this.exportZip();
      case 'new':
      case 'clear':
        return this.newSession();
      case 'model':
      case 'settings':
        return this.go('settings');
      case 'mcp':
        return this.go('mcp');
      case 'theme':
        return this.toggleTheme();
      case 'help':
        this.ui.modal = 'help';
        this.changed();
        return;
      default:
        this.notify(`Unknown command /${cmd}`);
    }
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type HistoryMethods = typeof historyMethods;
