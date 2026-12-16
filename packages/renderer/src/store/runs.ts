/**
 * OpenDevv-v0/store/runs.ts
 *
 * Starting, stopping and retrying runs, and the checkpoint taken before each request.
 */
import type { Settings } from '../../../protocol/src/domain';
import type { Store } from './Store';
import { Engine } from '../../../harness/src/Engine';
import { slug, uid } from './constants';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const runsMethods = {
  /* ------------------------------------------------------------ runs */
  async submit(this: Store, text?: any, opts: Record<string, any> = {}) {
    if (!this.ws) return;
    if (this.running) {
      this.queue.push({ id: uid('q_'), text });
      this.changed();
      return;
    }
    const s = this.session;
    const mode = opts.mode || this.mode;
    const strategy = opts.strategy || this.strategy;
    const cpId = uid('cp_');
    s.checkpoints[cpId] = Object.fromEntries(this.ws.snapshot());
    const { prompt, mentions } = await this.expandMentions(text);
    this.push(s, { type: 'user', text, mentions, cpId, mode, strategy, label: opts.label || '' });
    if (s.title === 'New session') s.title = text.replace(/\s+/g, ' ').slice(0, 56);
    return this.startRun(s, opts.prompt || prompt, { mode, strategy, cpId, review: opts.review });
  },
  async startRun(this: Store, s?: any, prompt?: any, { mode, strategy, cpId, review }: any = {}) {
    // OpenDevvStore supplies runSettings() and runContext (provider gating, skills and memory); OpenDevv-v0 runs as-is.
    const hooks = this as Store & { runSettings?: () => Settings; runContext?: string };
    const settings = hooks.runSettings ? hooks.runSettings() : { ...this.settings };
    const mcp = this.mcp
      .filter((m: any) => m.enabled && this.mcpLive[m.id] && this.mcpLive[m.id].status === 'connected')
      .map((m: any) => ({
        name: m.name,
        slug: slug(m.name).replace(/-/g, '_'),
        client: this.mcpLive[m.id].client,
        tools: this.mcpLive[m.id].tools,
      }));
    const engine = new Engine({
      settings,
      ws: this.ws,
      preview: this.previewHost,
      mcp,
      native: this.native,
      emit: (ev?: any) => this.onEvent(s, ev),
      approve: (req?: any) => this.requestApproval(s, req),
    });
    this.engine = engine;
    this.running = true;
    this.preview.checks = 0;
    this.preview.showUntil = 0;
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
    this.trace(s, 'harness', 'run', `${s.run.strategy} · ${mode} · ${engine.client.model}`);
    this.changed();
    let res = null;
    let failure = null;
    try {
      res = await engine.run({ prompt, strategy, mode, history: this.historyFor(s), context: hooks.runContext || '' });
    } catch (e) {
      failure = e;
    }
    s.run.t1 = Date.now();
    Object.values(s.run.lanes).forEach((l: any) =>
      l.spans.forEach((sp: any) => {
        if (!sp.end) sp.end = s.run.t1;
      }),
    );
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
        this.push(s, { type: 'error', message: failure.message || String(failure), prompt, mode, strategy });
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
          files: this.changesSince(cpId),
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
    setTimeout(() => this.refreshPreview(), 300);
    if (this.queue.length) {
      const next = this.queue.shift();
      setTimeout(() => this.submit(next.text), 400);
    }
  },
  historyFor(this: Store, s?: any) {
    const h = s.history.slice(-8);
    while (h.length && h[0].role !== 'user') h.shift();
    return h;
  },
  stop(this: Store) {
    if (this.engine) {
      this.engine.stop();
      Object.values(this.approvals).forEach((fn) => fn('no'));
    }
  },
  retry(this: Store, b?: any) {
    const s = this.session;
    if (this.running) return;
    this.startRun(s, b.prompt, { mode: b.mode, strategy: b.strategy, cpId: null });
  },
  changesSince(this: Store, cpId?: any) {
    const s = this.session;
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
