/**
 * OpenDevv-v0/store/history.ts
 *
 * Checkpoints and session history: restore, undo, redo, fork, compact, build from a plan, review, /init and the
 * slash-command dispatcher.
 */
import type { Store } from './Store';
import { Engine } from '../../../harness/src/Engine';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const historyMethods = {
  /* ------------------------------------------------------------ checkpoints */
  async restore(this: Store, cpId?: any, keepRedo?: any) {
    const s = this.session;
    const snap = s.checkpoints[cpId];
    if (!snap || this.running) {
      this.notify(this.running ? 'Stop the run first' : 'Checkpoint not found');
      return;
    }
    const before = this.ws!.snapshot();
    const r = await this.ws!.restore(new Map(Object.entries(snap)));
    const skipped = (r && r.skipped) || [];
    const idx = s.blocks.findIndex((b: any) => b.cpId === cpId && b.type === 'user');
    (this.redo_ as any) = keepRedo ? { snap: before, from: idx } : null;
    s.blocks.forEach((b: any, i: any) => {
      if (i >= idx) b.reverted = true;
    });
    this.push(s, {
      type: 'note',
      text: skipped.length
        ? `Files restored to before this request, except ${skipped.length} that changed outside OpenDevv since (kept as they are on disk): ${skipped.map((x: any) => x.path).slice(0, 6).join(', ')}`
        : 'Files restored to before this request.',
    });
    this.saveSessions();
    this.notify(skipped.length ? `Restored, ${skipped.length} file${skipped.length > 1 ? 's' : ''} kept as on disk` : 'Restored checkpoint');
    this.refreshPreview();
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
    if (!this.redo_ || this.running) {
      this.notify('Nothing to redo');
      return;
    }
    await this.ws!.restore(this.redo_.snap);
    s.blocks.forEach((b: any, i: any) => {
      if (i >= this.redo_.from) b.reverted = false;
    });
    this.redo_ = null as any;
    this.push(s, { type: 'note', text: 'Changes re-applied.' });
    this.saveSessions();
    this.refreshPreview();
  },
  async fork(this: Store, cpId?: any) {
    const s = this.session;
    const userBlocks = s.blocks.filter((b: any) => b.type === 'user');
    const at = cpId
      ? s.blocks.findIndex((b: any) => b.cpId === cpId && b.type === 'user')
      : s.blocks.lastIndexOf(userBlocks[userBlocks.length - 1]);
    if (at < 0) {
      this.notify('Nothing to fork yet');
      return;
    }
    const f = this.makeSession('Fork · ' + s.title.slice(0, 40));
    f.blocks = JSON.parse(JSON.stringify(s.blocks.slice(0, at)));
    f.history = s.history.slice(0, Math.max(0, s.blocks.slice(0, at).filter((b: any) => b.type === 'user').length * 2));
    f.checkpoints = { ...s.checkpoints };
    const target = s.blocks[at];
    this.sessions.unshift(f);
    this.activeId = f.id;
    if (target && target.cpId && s.checkpoints[target.cpId] && !this.running)
      await this.ws!.restore(new Map(Object.entries(s.checkpoints[target.cpId])));
    this.composer = target ? target.text : '';
    this.saveSessions();
    this.notify('Forked · files restored to that point');
    this.changed();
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
