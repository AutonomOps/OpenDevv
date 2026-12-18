/**
 * OpenDevv-v0/store/runs.ts
 *
 * Starting, stopping and retrying runs, and the checkpoint taken before each request.
 */
import type { Settings } from '../../../protocol/src/domain';
import type { Store } from './Store';
import { Engine } from '../../../harness/src/Engine';
import { recentHistory } from '../../../harness/src/context/compaction';
import { isReadOnlyMcpTool } from '../../../harness/src/mcp';
import { isEnabledIn, mcpToolLimit, runServers } from '../../../harness/src/mcp/records';
import { uid } from './constants';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const runsMethods = {
  /* ------------------------------------------------------------ runs */
  clearPending(this: Store): void {
    // A different token also cancels a round trip away from and back to
    // the same session while a permission prompt or @file read is pending.
    this.requestGeneration = Symbol();
    clearTimeout(this._queueT);
    this.queueWaitingForSave = false;
    this.queue = [];
    this.redo_ = null;
    if (this.ui) {
      this.ui.confirmRevert = false;
      this.ui.hold = null;
    }
  },
  enqueue(this: Store, text: string, opts: Record<string, any> = {}, first = false): void {
    const next = {
      id: uid('q_'), text, session: this.session, workspace: this.ws,
      opts: { mode: this.mode, strategy: this.strategy, ...opts },
    };
    if (first) this.queue.unshift(next);
    else this.queue.push(next);
    if (this.savingFile) this.queueWaitingForSave = true;
    this.changed();
  },
  drainQueue(this: Store): void {
    clearTimeout(this._queueT);
    if (!this.queue.length || this.disposed) return;
    this._queueT = setTimeout(() => {
      // Leave the item removable until dispatch. If a new run has begun,
      // its completion will re-arm the timer.
      if (this.running || this.restoring || this.disposed) return;
      if (this.savingFile) {
        this.queueWaitingForSave = true;
        return;
      }
      const next = this.queue.shift();
      if (!next) return;
      if (next.workspace !== this.ws || next.session !== this.session) return this.clearPending();
      this.changed();
      this.submit(next.text, next.opts);
    }, 400);
  },
  async submit(this: Store, text?: any, opts: Record<string, any> = {}): Promise<void> {
    const workspace = this.ws;
    if (!workspace || this.disposed) return;
    // A save may have begun while waiting for the folder permission prompt.
    if (this.savingFile) return this.enqueue(text, opts, true);
    if (this.restoring) return this.notify('Wait for the restore to finish');
    if (this.running) return this.enqueue(text, opts);
    const generation = this.requestGeneration;
    const s = this.session;
    const mode = opts.mode || this.mode;
    const strategy = opts.strategy || this.strategy;
    const revision = workspace.revision;
    const { prompt, mentions } = await this.expandMentions(text);
    if (generation !== this.requestGeneration || this.ws !== workspace || this.session !== s || this.disposed) return;
    if (this.running) return this.enqueue(text, { ...opts, mode, strategy });
    // Never reuse file contents read across a save. Retry the original
    // request before any following queued work, with the same permissions.
    if (this.savingFile || revision !== workspace.revision) {
      this.enqueue(text, { ...opts, mode, strategy }, true);
      if (!this.savingFile) this.drainQueue();
      return;
    }
    const cpId = uid('cp_');
    this.captureCheckpoint(s, cpId);
    this.push(s, { type: 'user', text, mentions, cpId, mode, strategy, label: opts.label || '' });
    if (s.title === 'New session') s.title = text.replace(/\s+/g, ' ').slice(0, 56);
    return this.startRun(s, opts.prompt || prompt, { mode, strategy, cpId, review: opts.review, opts });
  },
  async startRun(this: Store, s?: any, prompt?: any, { mode, strategy, cpId, review, opts }: any = {}): Promise<void> {
    // OpenDevvStore supplies runSettings(), runContext (provider gating, skills and memory) and runMemory() (where verify
    // lessons go); OpenDevv-v0 runs as-is.
    const hooks = this as Store & { runSettings?: () => Settings; runContext?: string; runMemory?: () => Engine['memory'] };
    const settings = hooks.runSettings ? hooks.runSettings() : { ...this.settings };
    // Servers switched on for this workspace (a workspace setting wins over the server's own switch), with stable
    // tool names, per-workspace trust and the per-run tool cap applied. The cap follows the run's settings: an explicit
    // mcpToolLimit, else the small-model profile.
    const workspaceId = this.ws?.id;
    this.prepareMcp(workspaceId);
    const connected = this.mcp
      .filter((m: any) => isEnabledIn(m, workspaceId) && this.mcpLive[m.id] && this.mcpLive[m.id].status === 'connected')
      .map((m: any) => ({ record: m, client: this.mcpLive[m.id].client, tools: this.mcpLive[m.id].tools || [] }));
    const { servers: mcp, offered, total } = runServers(connected, workspaceId, mcpToolLimit(settings), isReadOnlyMcpTool);
    const engine = new Engine({
      settings,
      ws: this.ws,
      preview: this.previewHost,
      mcp,
      native: this.native,
      emit: (ev?: any) => {
        if (!this.disposed && this.engine === engine && this.ws === engine.ws) this.onEvent(s, ev);
      },
      approve: (req?: any) => this.requestApproval(s, req),
      memory: hooks.runMemory ? hooks.runMemory() : null,
    });
    this.engine = engine;
    this.running = true;
    this.preview.checks = 0;
    this.preview.showUntil = 0;
    // Near the model's window the oldest turns are summarised first; otherwise this returns without a model call.
    // It reads the last run's context sizes, which s.run still holds here.
    await this.autoCompact(s, engine.signal);
    s.status = 'running';
    s.run = {
      id: uid('r_'),
      t0: Date.now(),
      t1: null,
      strategy: mode === 'plan' ? 'plan' : strategy,
      mode,
      cpId,
      review: !!review,
      graph: { strategy, nodes: [] },
      lanes: {},
      round: 1,
      todos: [],
      context: null,
      usage: { in: 0, out: 0, cost: 0, calls: 0, tools: 0 },
      scores: [],
      contract: null,
      wait: null,
      model: engine.client.model,
      provider: engine.client.kind,
    };
    const run = s.run;
    this.trace(s, 'harness', 'run', `${s.run.strategy} · ${mode} · ${engine.client.model}`);
    if (offered < total) this.trace(s, 'harness', 'mcp', `${offered} of ${total} MCP tools offered (per-run limit)`);
    this.changed();
    let res = null;
    let failure = null;
    try {
      res = await engine.run({ prompt, strategy, mode, history: this.historyFor(s), context: hooks.runContext || '' });
      engine.checkAbort();
    } catch (e) {
      failure = engine.signal.aborted ? { aborted: true } : e;
    }
    if (this.disposed || this.engine !== engine || this.ws !== engine.ws) {
      // Left behind: emit dropped the agents' last events, so this run's wait rows and lanes end here.
      this.endRunState(run);
      return;
    }
    if (s.checkpointScope?.ids.includes(cpId)) s.checkpointScope.revision = engine.ws.revision;
    s.run.t1 = Date.now();
    // Done, failed or stopped: no wait row stays on "retrying", and no lane span runs past the end.
    this.endRunState(s.run);
    s.run.graph.nodes.forEach((n: any) => {
      if (n.state === 'running' || n.state === 'waiting')
        // A run the user stopped shows its unfinished steps as Stopped, not Failed.
        n.state = failure ? (failure.aborted ? 'stopped' : 'failed') : n.state === 'waiting' ? 'waiting' : 'done';
    });
    const u = s.run.usage;
    s.usage = {
      in: s.usage.in + u.in,
      out: s.usage.out + u.out,
      cost: s.usage.cost + u.cost,
      // A later priced call cannot make an earlier partial total complete.
      estimated: !!(s.usage.estimated || u.estimated),
      unpriced: !!(s.usage.unpriced || u.unpriced),
      calls: s.usage.calls + u.calls,
      tools: s.usage.tools + u.tools,
    };
    if (failure) {
      if (failure.aborted) {
        this.push(s, {
          type: 'stopped',
          text: 'Stopped. Files written so far are kept — use Restore on your message to roll them back.',
        });
        s.status = 'stopped';
      } else {
        // Retry from the user's request so file mentions and permissions
        // are resolved again. Never replay the previous expanded prompt.
        const user = s.blocks.find((b: any) => b.type === 'user' && b.cpId === cpId);
        this.push(s, {
          type: 'error', message: failure.message || String(failure), prompt: user?.text, cpId, mode, strategy,
          retryOpts: { prompt: opts?.prompt, label: opts?.label, review },
        });
        s.status = 'failed';
      }
      this.trace(s, 'harness', 'end', failure.aborted ? 'stopped' : 'failed: ' + (failure.message || failure));
    } else {
      s.history.push(
        { role: 'user', content: prompt.slice(0, 4000) },
        { role: 'assistant', content: (res!.text || 'Done.').slice(0, 4000) },
      );
      if (mode !== 'plan')
        this.push(s, {
          type: 'summary',
          cpId,
          verdict: (res! as any).verdict || null,
          ms: s.run.t1 - s.run.t0,
          usage: { ...u },
          files: this.changesSince(cpId, s),
        });
      s.status = (res! as any).verdict === 'FAIL' ? 'attention' : mode === 'plan' ? 'waiting' : 'done';
      this.trace(s, 'harness', 'end', `done in ${Math.round((s.run.t1 - s.run.t0) / 1000)}s`);
    }
    this.running = false;
    this.engine = null;
    this.preview.driving = false;
    this.preview.checks = 0; // showUntil keeps the last check's result up for a moment
    this.saveSessions();
    this.changed();
    this.schedulePreview(300);
    this.drainQueue();
  },
  historyFor(this: Store, s?: any) {
    // The newest eight messages, starting at a user turn; a compaction summary at the start always comes along.
    return recentHistory(s.history, 8);
  },
  stop(this: Store) {
    this.clearPending();
    this.restoring?.abort();
    clearTimeout(this._probeT);
    clearTimeout(this._pvT);
    this.previewRequest = undefined;
    if (this.engine) {
      this.engine.stop();
      if (this.preview.driving) this.previewHost?.reset();
      this.preview.probe = null;
      Object.values(this.approvals).forEach((fn) => fn('no'));
    }
    // Stop and dispose (which stops) end the wait rows now, before the run reaches its end.
    this.settleAllWaits();
    this.changed();
  },
  async retry(this: Store, b?: any): Promise<void> {
    const s = this.session;
    if (this.savingFile || this.running || this.restoring || this.disposed || !s.blocks.includes(b) || b.type !== 'error' || b.soft) return;
    const original = s.blocks.slice(0, s.blocks.indexOf(b)).reverse().find((x: any) =>
      x.type === 'user' && (!b.cpId || x.cpId === b.cpId));
    if (!original || original.reverted) return this.notify('This request is no longer active');
    const mode = b.mode === 'auto' ? this.mode : b.mode;
    return this.submit(original.text, { ...b.retryOpts, mode, strategy: b.strategy });
  },
  changesSince(this: Store, cpId?: any, session?: any) {
    const s = session || this.session;
    const snap = cpId && s.checkpoints[cpId];
    return this.ws!
      .changes()
      .filter((c) => {
        if (!snap) return true;
        const was = Object.prototype.hasOwnProperty.call(snap, c.path) ? snap[c.path] : (c.before ?? undefined);
        return was !== c.after;
      })
      .map((c) => ({ path: c.path, status: c.status, add: c.stats.add, del: c.stats.del }));
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type RunsMethods = typeof runsMethods;
