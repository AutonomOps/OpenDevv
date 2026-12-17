/**
 * OpenDevv-v0/store/events.ts
 *
 * The engine-event reducer: folds every EngineEvent into stream blocks, graph node states, lanes, usage and the trace.
 */
import type { Store } from './Store';
import { summarizeInput } from './constants';
import { countLabel } from '../../../runtime/src/shared/count';
import { exitText, seconds } from '../../../harness/src/verify/digest';

/** The stream line for a run of the project's verify command (harness/src/verify/run.ts); '' when it needs none. */
function verifyText(ev: any): string {
  const command = String(ev.command || '');
  const time = typeof ev.ms === 'number' ? ` in ${seconds(ev.ms)}` : '';
  const round = ev.round && ev.rounds > 1 ? ` · round ${ev.round} of ${ev.rounds}` : '';
  if (ev.state === 'running') return `Verify · running ${command}${round}`;
  if (ev.state === 'passed') return `Verify · ${command} passed${time}${round}${ev.lesson ? ' · lesson saved to Memory' : ''}`;
  if (ev.state === 'failed') return `Verify · ${command} failed (${exitText(ev.exit ?? null)})${time}${round}${ev.reason ? ': ' + ev.reason : ''}`;
  if (ev.state === 'unavailable') return `Verify · ${command} not run. ${ev.reason || ''}`.trim();
  // A run without a command says so on the run (harness strip) rather than in the stream.
  if (ev.state === 'skipped' && command) return `Verify · ${command} skipped. ${ev.reason || ''}`.trim();
  return '';
}

/** How long the floating preview stays up after the agent's last preview check. */
const PREVIEW_LINGER_MS = 4000;

/**
 * Tool blocks by toolId, kept per block array so a forked or reloaded session (a new array) starts a fresh index.
 * The index catches up with blocks appended since the last lookup, so it stays correct whoever pushed them, and the
 * first block with an id wins, as the linear search it replaces did.
 */
const toolIndex = new WeakMap<any[], { n: number; ids: Map<string, any> }>();
export function toolBlock(blocks: any[], id: string) {
  let ix = toolIndex.get(blocks);
  if (!ix || ix.n > blocks.length) toolIndex.set(blocks, (ix = { n: 0, ids: new Map() }));
  for (; ix.n < blocks.length; ix.n++) {
    const x = blocks[ix.n];
    if (x && x.type === 'tool' && !ix.ids.has(x.toolId)) ix.ids.set(x.toolId, x);
  }
  return ix.ids.get(id);
}

/** Bumped on every tool and worker event of a session; the graph memo keys on it because both patch blocks in place. */
const toolVersions = new WeakMap<object, number>();
export const toolVersion = (s?: any) => (s ? toolVersions.get(s) || 0 : 0);

/** Each agent's open wait row (a 'wait' block) per run, until settleWaits ends it. Kept beside the run rather than on
 * it, so the session file stores each row once. */
const openWaits = new WeakMap<object, Map<string, any>>();

/** Turns a wait row into the note it leaves, in place: how long the agent waited (until `now` at most) and why. Rows
 * saved by older builds have no start time; the wait they asked for stands in. */
function endWait(b: any, now: number) {
  const waited = typeof b.from === 'number' ? (Math.min(now, b.until) - b.from) / 1000 : Number(b.seconds) || 0;
  Object.assign(b, { type: 'note', text: `Waited ${Math.max(1, Math.round(waited))}s${b.reason ? ' · ' + b.reason : ''}` });
}

/** Sessions read from storage: no run survives a reload or a workspace switch, so every wait row in them is over. Each
 * becomes the "Waited Ns" note a settled row leaves. */
export function endStoredWaits(sessions: any[], now = Date.now()) {
  for (const s of sessions || []) for (const b of s?.blocks || []) if (b?.type === 'wait') endWait(b, now);
}

/** Optional tool event fields copied onto the block when present: structured facts, a parallel batch, a parent call,
 * and for a subagent's call the subagent call that started it. */
const TOOL_EXTRAS = ['meta', 'batch', 'parent', 'via'] as const;
const toolExtras = (ev?: any) => {
  const o: Record<string, any> = {};
  for (const k of TOOL_EXTRAS) if (ev[k] != null) o[k] = ev[k];
  return o;
};

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const eventsMethods = {
  /**
   * Keeps the floating preview up for `ms` (validation in progress: the agent loaded or is driving the app), then
   * re-renders so the card folds back into the Preview pill (src/opendevv/app/view.ts).
   */
  showChecking(this: Store, ms: number) {
    this.preview.showUntil = Math.max(this.preview.showUntil || 0, Date.now() + ms);
    setTimeout(() => this.changed(), ms + 60);
  },

  /**
   * The project's verify command: the latest state on the run (harness strip, Tests) and one stream line per run of
   * the command, which its result replaces in place.
   */
  verifyNote(this: Store, s?: any, ev?: any) {
    const r = s.run;
    r.verify = { state: ev.state, command: ev.command, round: ev.round, rounds: ev.rounds, exit: ev.exit, ms: ev.ms, reason: ev.reason, lesson: ev.lesson };
    this.trace(s, ev.agent || 'harness', 'verify', `${ev.state}${ev.command ? ' · ' + ev.command : ''}${ev.reason ? ' · ' + String(ev.reason).slice(0, 120) : ''}`);
    const text = verifyText(ev);
    if (!text) return;
    const verify = { state: ev.state, command: ev.command, round: ev.round, exit: ev.exit, ms: ev.ms, digest: ev.digest || '' };
    const ended = ev.state === 'passed' || ev.state === 'failed';
    const open = ended ? [...s.blocks].reverse().find((b: any) => b.type === 'note' && b.runId === r.id && b.verify?.state === 'running') : null;
    if (open) Object.assign(open, { text, verify });
    else this.push(s, { type: 'note', text, verify, runId: r.id });
  },

  /**
   * Ends the open wait rows of a run, or of one of its agents: each becomes a note of how long the agent waited, so no
   * row says "retrying" once the model answers, the run ends or the user stops it. The block changes in place. True
   * when a row ended.
   */
  settleWaits(this: Store, run?: any, agent?: string): boolean {
    const open = run && openWaits.get(run);
    if (!open) return false;
    let ended = false;
    for (const [who, b] of open) {
      if (agent !== undefined && who !== agent) continue;
      endWait(b, Date.now());
      open.delete(who);
      ended = true;
    }
    return ended;
  },

  /** Ends every open wait row in this store's sessions at once (a stop, dispose, a workspace switch) and saves them. */
  settleAllWaits(this: Store) {
    let ended = false;
    for (const s of this.sessions || []) ended = this.settleWaits(s?.run) || ended;
    if (ended) this.saveSessions();
  },

  /**
   * A run is over (done, failed or stopped) or left behind (the store was disposed): its wait rows end, and no lane span
   * runs past its end (`run.t1`, or now for a run that never finished).
   */
  endRunState(this: Store, run?: any) {
    if (!run) return;
    this.settleWaits(run);
    const end = run.t1 || Date.now();
    for (const lane of Object.values(run.lanes || {}) as any[])
      for (const sp of lane.spans || []) if (!sp.end || sp.end > end) sp.end = end;
  },

  /** Engine events → session blocks, graph state, Gantt lanes and trace. */
  onEvent(this: Store, s?: any, ev?: any) {
    const r = s.run;
    if (!r) return;
    // Any other event from an agent ends its wait: the model answered, the retry started or the agent moved on.
    if (ev.agent !== undefined && ev.type !== 'wait') this.settleWaits(r, ev.agent);
    const lane = (agent?: any) => (r.lanes[agent] = r.lanes[agent] || { agent, spans: [], ticks: [] });
    const nodeFor = (agent?: any) =>
      (({
        builder: 'agent',
        planner: r.strategy === 'plan' ? 'explore' : 'plan',
        generator: 'build',
        evaluator: 'qa',
        lead: 'lead',
        integrator: 'integrate',
      }) as any)[agent] || (String(agent).startsWith('worker:') ? 'workers' : null);
    switch (ev.type) {
      case 'graph':
        r.graph = {
          strategy: ev.strategy,
          nodes: ev.nodes.map(([id, label]: any) => ({ id, label, state: 'idle', sub: '' })),
        };
        break;
      case 'node': {
        const n = r.graph.nodes.find((x: any) => x.id === ev.id);
        if (n) {
          n.state = ev.state;
          if (ev.sub != null) n.sub = ev.sub;
        }
        this.trace(s, 'harness', 'node', `${ev.id} → ${ev.state}${ev.sub ? ' · ' + ev.sub : ''}`);
        break;
      }
      case 'node-wait': {
        const n = r.graph.nodes.find((x: any) => x.id === nodeFor(ev.agent));
        if (n) n.state = ev.on ? 'waiting' : 'running';
        break;
      }
      case 'phase':
        this.push(s, { type: 'phase', agent: ev.agent, title: ev.title, detail: ev.detail });
        this.trace(s, ev.agent, 'phase', ev.title);
        break;
      case 'thinking': {
        const l = lane(ev.agent);
        if (ev.on) l.spans.push({ start: ev.at, end: null, kind: 'call' });
        else {
          const sp = [...l.spans].reverse().find((x) => !x.end && x.kind === 'call');
          if (sp) sp.end = ev.at;
        }
        r.thinking = ev.on ? ev.agent : null;
        break;
      }
      case 'text': {
        // The client can deliver the final text before the agent loop removes
        // its status marker. Reconcile that interim block within this turn.
        const text = ev.interim ? ev.text.replace(/\n?STATUS:\s*(DONE|CONTINUE)\s*$/i, '').trim() : ev.text;
        if (!text) break;
        const last = s.blocks.at(-1)?.type === 'text' ? s.blocks.at(-1) : null;
        if (last && last.agent === ev.agent && last.text === text) {
          if (!ev.interim) last.interim = false;
          break;
        }
        if (!(ev.interim && last && last.agent === ev.agent && last.interim && Date.now() - last.at < 400))
          this.push(s, { type: 'text', agent: ev.agent, text, interim: !!ev.interim });
        this.trace(s, ev.agent, 'text', text);
        break;
      }
      case 'tool': {
        let b = toolBlock(s.blocks, ev.id);
        toolVersions.set(s, toolVersion(s) + 1);
        if (!b) {
          b = this.push(s, {
            type: 'tool',
            toolId: ev.id,
            agent: ev.agent,
            name: ev.name,
            input: ev.input,
            state: ev.state,
            ...toolExtras(ev),
          });
          lane(ev.agent).ticks.push({ at: ev.at, name: ev.name, state: 'running', id: ev.id });
          if (ev.name === 'check_preview' || ev.name === 'run_in_preview') {
            clearTimeout(this._pvT);
            this.previewRequest = undefined;
            this.preview.driving = ev.agent;
            this.preview.engineLoadAt = Date.now();
            // validation in the preview: the floating preview shows while checks run (src/opendevv/app/view.ts)
            this.preview.checks = (this.preview.checks || 0) + 1;
            this.autoPreview();
          }
        } else {
          const runMeta = b.meta;
          Object.assign(b, {
            state: ev.state,
            output: ev.output,
            diff: ev.diff ? { path: ev.diff.path, before: ev.diff.before, after: ev.diff.after } : b.diff,
            ms: ev.ms,
            ...toolExtras(ev),
          });
          // facts known when the call started (a command, a path) stay under the ones reported when it finished
          if (ev.meta && runMeta) b.meta = { ...runMeta, ...ev.meta };
          const t = lane(ev.agent).ticks.find((x: any) => x.id === ev.id);
          if (t) t.state = ev.state;
          if (ev.name === 'check_preview' || ev.name === 'run_in_preview') {
            this.preview.engineLoadAt = Date.now();
            this.preview.checks = Math.max(0, (this.preview.checks || 0) - 1);
            // keep the result on screen a moment, then let the card fold back into the Preview pill
            this.showChecking(PREVIEW_LINGER_MS);
          }
        }
        r.usage.tools = (r.usage.tools || 0) + (b.state === 'running' ? 0 : 0);
        if (ev.state !== 'running')
          this.trace(
            s,
            ev.agent,
            ev.state === 'done' ? 'tool' : 'tool-' + ev.state,
            `${ev.name} ${summarizeInput(ev.name, ev.input)}${ev.state !== 'done' ? ' — ' + String(ev.output || '').slice(0, 120) : ''}`,
          );
        this.changed();
        break;
      }
      case 'todos': {
        const b = [...s.blocks].reverse().find((x) => x.type === 'todos' && x.agent === ev.agent && x.runId === r.id);
        if (b) {
          b.todos = ev.todos;
          this.changed();
        } else this.push(s, { type: 'todos', agent: ev.agent, todos: ev.todos, runId: r.id });
        r.todos = ev.todos;
        break;
      }
      case 'spec':
        this.push(s, { type: 'spec', spec: ev.spec });
        this.trace(s, 'planner', 'spec', ev.spec.title);
        break;
      case 'contract': {
        const b = [...s.blocks].reverse().find((x) => x.type === 'contract' && x.runId === r.id);
        if (b) Object.assign(b, { state: ev.state, criteria: ev.criteria, notes: ev.notes });
        else this.push(s, { type: 'contract', runId: r.id, state: ev.state, criteria: ev.criteria, notes: ev.notes });
        r.contract = { criteria: ev.criteria, state: ev.state };
        this.trace(
          s,
          ev.state === 'agreed' ? 'evaluator' : 'generator',
          'contract',
          `${ev.state} · ${countLabel((ev.criteria || []).length, 'criterion', 'criteria')}`,
        );
        this.changed();
        break;
      }
      case 'score': {
        this.push(s, {
          type: 'score',
          round: ev.round,
          scores: ev.scores,
          findings: ev.findings,
          verdict: ev.verdict,
          summary: ev.summary,
          threshold: ev.threshold,
        });
        r.scores.push({ round: ev.round, scores: ev.scores, verdict: ev.verdict, findings: ev.findings });
        this.trace(
          s,
          'evaluator',
          'score',
          `round ${ev.round} · ${ev.verdict} · ${Object.entries(ev.scores || {})
            .map(([k, v]: any) => k + ' ' + v)
            .join(', ')}`,
        );
        break;
      }
      case 'loopback':
        r.round = ev.round;
        break;
      case 'packages':
        this.push(s, {
          type: 'packages',
          runId: r.id,
          title: ev.title,
          interfaces: ev.interfaces,
          packages: ev.packages.map((p: any) => ({ ...p, state: 'idle' })),
        });
        r.packages = ev.packages.map((p: any) => p.id);
        break;
      case 'worker': {
        const b = [...s.blocks].reverse().find((x) => x.type === 'packages' && x.runId === r.id);
        if (b) {
          const p = b.packages.find((x: any) => x.id === ev.id);
          if (p) {
            p.state = ev.state;
            p.error = ev.error;
          }
        }
        toolVersions.set(s, toolVersion(s) + 1); // worker lanes show the package state
        this.trace(s, 'worker:' + ev.id, 'worker', ev.state);
        this.changed();
        break;
      }
      case 'handoff':
        this.push(s, { type: 'handoff', agent: ev.agent, n: ev.n, note: ev.note });
        this.trace(s, ev.agent, 'handoff', `context reset #${ev.n}`);
        break;
      case 'wait': {
        const open = openWaits.get(r) || new Map<string, any>();
        openWaits.set(r, open);
        const until = Date.now() + ev.seconds * 1000;
        // One row per stretch of waiting: another refusal before the agent got anywhere updates the same row.
        const b = open.get(ev.agent);
        if (b) Object.assign(b, { reason: ev.reason, until, seconds: ev.seconds });
        else open.set(ev.agent, this.push(s, { type: 'wait', agent: ev.agent, reason: ev.reason, until, seconds: ev.seconds, from: Date.now() }));
        lane(ev.agent).spans.push({ start: ev.at, end: ev.at + ev.seconds * 1000, kind: 'wait' });
        this.trace(s, ev.agent, 'wait', `${ev.seconds}s · ${ev.reason}`);
        break;
      }
      case 'budget':
        this.push(s, {
          type: 'error',
          // The engine words the notice; runs recorded before it did fall back to the whole budget's.
          message: ev.message || `Step budget reached (${ev.limit} tool calls). The agent was told to wrap up. Raise it in Settings for longer runs.`,
          soft: true,
        });
        break;
      case 'preview':
        clearTimeout(this._pvT);
        this.previewRequest = undefined;
        this.preview.error = '';
        this.preview.html = ev.html;
        this.preview.entry = ev.entry;
        this.preview.driving = ev.agent;
        this.preview.engineLoadAt = Date.now();
        this.preview.logs = [];
        this.showChecking(2 * PREVIEW_LINGER_MS); // the agent loaded the app to check it (also outside the preview tools)
        this.autoPreview();
        break;
      case 'probe':
        this.preview.probe = { agent: ev.agent, script: ev.script, at: Date.now() };
        this.showChecking(PREVIEW_LINGER_MS); // the evaluator is driving the app
        clearTimeout(this._probeT);
        this._probeT = setTimeout(() => {
          this.preview.probe = null;
          this.changed();
        }, 2600);
        break;
      case 'verify': {
        if (ev.source === 'command') {
          this.verifyNote(s, ev);
          break;
        }
        // check_preview console errors. Once the project's verify command has run, the node shows its result instead.
        if (r.verify && (r.verify.state === 'running' || r.verify.state === 'passed' || r.verify.state === 'failed')) break;
        const n = r.graph.nodes.find((x: any) => x.id === 'verify');
        if (n) {
          n.state = ev.errors ? 'failed' : 'done';
          n.sub = ev.errors ? `${ev.errors} error${ev.errors > 1 ? 's' : ''}` : 'no errors';
        }
        break;
      }
      case 'usage':
        r.usage = { in: ev.in, out: ev.out, cost: ev.cost, calls: ev.calls, tools: ev.tools, estimated: ev.estimated, unpriced: ev.unpriced };
        break;
      case 'context':
        r.context = { parts: ev.parts, actual: ev.actual || null };
        break;
      case 'instructions':
        // AGENTS.md and the other instruction files the run read, with their sizes (the context meter lists them).
        r.instructions = Array.isArray(ev.files) ? ev.files : [];
        break;
      case 'plan-ready':
        this.push(s, { type: 'plan', todos: ev.todos, review: r.review, runId: r.id });
        break;
      case 'error':
        this.push(s, { type: 'error', message: ev.message, soft: true });
        break;
      case 'status':
        r.status = ev.text;
        break;
      case 'enh': {
        // Harness enhancements (engine/enhance.ts): the latest result per kind stays on the run for the header and the
        // receipt, and a one-line note goes into the activity stream.
        (r as any).enh = { ...((r as any).enh || {}), [ev.kind]: ev.data };
        if (ev.text) this.trace(s, ev.kind === 'gates' || ev.kind === 'checks' ? 'evaluator' : 'harness', 'enh', ev.text);
        break;
      }
      default:
        break;
    }
    this.changed();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type EventsMethods = typeof eventsMethods;
