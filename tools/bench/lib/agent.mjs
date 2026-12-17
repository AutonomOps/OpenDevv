/**
 * tools/bench/lib/agent.mjs
 *
 * One benchmark cell: one task, one model, one seed, one rung of the ablation ladder. The agent runs headless exactly
 * as it runs in the desktop app:
 *
 *   createHost (packages/runtime/host)   the native host, with this run's operator answering every prompt, a
 *                                        temporary store home and the seeded transport for model requests
 *   createBridge                         the same bridge the renderer receives
 *   openNativeFolder                     the sandbox opened as a native project (files and shell through the host)
 *   Engine.run                           Solo strategy (Lite on its rung), auto mode: edits apply, commands still ask
 *                                        the operator; verify lessons go to an in-memory store on the record
 *
 * Steps and their timeouts: setup, preparation, the agent run (the task's timeout), settling after a stop, scoring.
 * The record keeps the hidden-test result, tokens, wall time, tool calls, operator decisions and any failure.
 */
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHost } from '../../../packages/runtime/host/index.mjs';
import { createBridge } from '../../../packages/runtime/host/bridge.ts';
import { Engine } from '../../../packages/harness/src/Engine.ts';
import { dropGraph, graphConfig, setGraphConfig, watchWorkspace } from '../../../packages/graph/src/index.ts';
import { nativeProject, openNativeFolder } from '../../../packages/workspaces/src/sources.ts';
import { engineView, settingsFor, strategyFor } from './ablations.mjs';
import { removeTree, writeAtomic } from './files.mjs';
import { seededTransport } from './ollama.mjs';
import { prepareRun } from './prepare.mjs';
import { withTimeout } from './proc.mjs';
import { createOperator, createSandbox } from './sandbox.mjs';
import { scoreWorkspace } from './score.mjs';

const SETUP_MS = 60_000;
const PREPARE_MS = 300_000;
const SETTLE_MS = 30_000;
const COMMAND_MS = 120_000;
/** Event types kept in the per-cell log; the rest (thinking, context sizes) only add noise. */
const LOGGED = new Set(['tool', 'text', 'usage', 'node', 'handoff', 'budget', 'wait', 'verify', 'todos', 'status', 'instructions']);

const clip = (value, n) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return text.length > n ? text.slice(0, n) + '…' : text;
};

/** Counts what the engine reports while it runs and keeps a trimmed event log. */
function eventCollector() {
  const tools = { total: 0, done: 0, failed: 0, rejected: 0, byName: {} };
  const stats = { tools, budgetHit: false, handoffs: 0, waits: 0, verifyEvents: 0, summary: '', nodes: {} };
  const log = [];
  const emit = (event) => {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'tool' && event.state !== 'running') {
      tools.total++;
      const state = event.state === 'done' ? 'done' : event.state === 'rejected' ? 'rejected' : 'failed';
      tools[state]++;
      tools.byName[event.name] = (tools.byName[event.name] || 0) + 1;
    } else if (event.type === 'budget') stats.budgetHit = true;
    else if (event.type === 'handoff') stats.handoffs++;
    else if (event.type === 'wait') stats.waits++;
    else if (event.type === 'verify') stats.verifyEvents++;
    else if (event.type === 'text' && !event.interim && event.text) stats.summary = String(event.text);
    else if (event.type === 'node') stats.nodes[event.id] = event.state;
    if (!LOGGED.has(event.type) || (event.type === 'text' && event.interim)) return;
    const { diff, output, input, text, ...rest } = event;
    log.push({
      ...rest,
      ...(input !== undefined ? { input: clip(input, 2000) } : {}),
      ...(output !== undefined ? { output: clip(output, 2000) } : {}),
      ...(text !== undefined ? { text: clip(text, 4000) } : {}),
      ...(diff?.path ? { diff: diff.path } : {}),
    });
  };
  return { emit, stats, log };
}

/**
 * The status of a cell that did not complete. The agent's own failures are `timeout` and `error`; a failure in the
 * benchmark's steps around it is `<step>-error` (setup, prepare, score), which summaries count apart from the model.
 */
function failureOf(error, { interrupted, phase }) {
  if (interrupted) return { status: 'interrupted', error: 'interrupted before the cell finished' };
  const message = clip(String(error?.message || error), 600);
  if (phase !== 'agent') return { status: `${phase}-error`, error: message };
  return { status: error?.timeout ? 'timeout' : 'error', error: message };
}

/**
 * Runs one cell and returns its record. Never throws for a failure inside the cell; the record says what happened.
 * `signal` stops the cell (Ctrl-C); the record then has status "interrupted" and must not be stored.
 */
export async function runCell({ task, model, seed, rung, support, options, logFile, signal }) {
  const started = Date.now();
  const scale = options.timeoutScale || 1;
  const steps = {};
  const lessons = [];
  const counts = { requests: 0, failedRequests: 0, modelMs: 0 };
  const collector = eventCollector();
  const record = {
    model, ablation: rung.id, seed, task: task.id, category: task.category, language: task.language, taskHash: task.hash,
    startedAt: new Date(started).toISOString(), status: 'completed', error: null, pass: false,
  };
  const win = (globalThis.window ||= {});
  const graphBefore = { ...graphConfig };
  let sandbox, host, ws, unwatch, engine, interrupted = false;
  let phase = 'setup';
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-bench-home-'));
  const stop = () => {
    interrupted = true;
    engine?.stop();
  };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    let t0 = Date.now();
    sandbox = await withTimeout(createSandbox(task, { root: options.sandboxRoot }), SETUP_MS * scale, 'setup');
    const modelOrigin = new URL(options.endpoint).origin;
    const operator = createOperator({ sandboxDir: sandbox.dir, modelOrigin });
    record.operatorDecisions = operator.decisions;
    const transport = seededTransport({
      seed,
      endpoint: options.endpoint,
      fetchImpl: options.fetchImpl,
      onRequest: ({ ms, ok }) => {
        counts.requests++;
        counts.modelMs += ms;
        if (!ok) counts.failedRequests++;
      },
    });
    host = createHost({
      pickFolder: async () => sandbox.dir,
      confirm: operator.confirm,
      home,
      transport,
      limits: { timeout: Math.min(COMMAND_MS, task.timeout * 1000) * scale },
    });
    const native = createBridge((method, ...args) => host.invoke(method, args), process.platform, false);
    win.opendevvNative = native;
    ws = await withTimeout(openNativeFolder(), SETUP_MS * scale, 'opening the sandbox');
    steps.setup = { ms: Date.now() - t0 };

    const settings = settingsFor(
      {
        provider: 'ollama', model, baseUrl: options.endpoint, apiKey: '', stepBudget: options.stepBudget || 80,
        ...(options.contextWindow ? { contextWindow: options.contextWindow } : {}),
      },
      rung.features,
      support,
    );
    record.settings = Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'apiKey'));
    const project = nativeProject(ws);
    const probe = (file) => Promise.resolve(project.bridge.readFile(project.root, file)).then(() => true, () => false);
    record.engine = await engineView({ ws, settings, features: rung.features, support, platform: process.platform, probe });
    setGraphConfig({ enabled: !!rung.features.graph, overlay: false, tools: true, impact: true });
    if (rung.features.graph) unwatch = watchWorkspace(ws);

    phase = 'prepare';
    t0 = Date.now();
    const prepCtl = new AbortController();
    const prepSignal = signal ? AbortSignal.any([signal, prepCtl.signal]) : prepCtl.signal;
    const prepared = await withTimeout(
      prepareRun({ ws, settings, prompt: task.prompt, features: rung.features, signal: prepSignal }),
      PREPARE_MS * scale, 'preparation', () => prepCtl.abort(),
    );
    steps.prepare = { ms: Date.now() - t0, ...prepared.steps };
    if (interrupted) throw new Error('interrupted');

    phase = 'agent';
    // Verify lessons (a failure a later round fixed) are kept on the record instead of a project memory.
    const memory = { add: (kind, text, source) => (lessons.push({ kind, text: clip(text, 300), source }), { kind, text }) };
    record.strategy = strategyFor(rung.features, support);
    engine = new Engine({ settings, ws, preview: null, mcp: [], native, emit: collector.emit, approve: operator.approve, memory });
    t0 = Date.now();
    const run = engine.run({ prompt: prepared.prompt, strategy: record.strategy, mode: 'auto', history: [], context: prepared.context });
    let result = null;
    try {
      result = await withTimeout(run, task.timeout * 1000 * scale, 'the agent run', () => engine.stop());
    } catch (error) {
      Object.assign(record, failureOf(error, { interrupted, phase }));
      // A stopped engine finishes its current tool call before it returns; scoring waits for it.
      await withTimeout(run.catch(() => {}), SETTLE_MS, 'settling').catch(() => {});
    }
    steps.agent = { ms: Date.now() - t0 };
    if (interrupted) {
      record.status = 'interrupted';
      return record;
    }

    const usage = engine.usage;
    record.verdict = result?.verdict ?? null;
    record.tokens = {
      in: usage.in + prepared.usage.in,
      out: usage.out + prepared.usage.out,
      total: usage.in + usage.out + prepared.usage.in + prepared.usage.out,
      estimated: !!(usage.estimated || prepared.usage.estimated),
      enhance: { in: prepared.usage.in, out: prepared.usage.out },
    };
    record.agentTurns = usage.calls;
    record.toolCalls = { ...collector.stats.tools, counted: usage.tools };
    record.changed = ws.changes().map((c) => ({ path: c.path, status: c.status, add: c.stats.add, del: c.stats.del }));

    phase = 'score';
    t0 = Date.now();
    const checks = task.hidden.kind === 'mutation' ? task.hidden.mutants.length + 1 : 1;
    const scored = await withTimeout(
      scoreWorkspace(task, sandbox.dir, { scale, name: sandbox.name }),
      (task.hidden.timeout * checks + 60) * 1000 * scale, 'scoring',
    );
    steps.score = { ms: Date.now() - t0 };
    // Only a run that ended on its own can pass. A timed-out or failed run keeps its hidden result for analysis.
    record.pass = record.status === 'completed' && scored.pass;
    record.hidden = {
      pass: scored.pass, counts: scored.counts, timedOut: scored.timedOut,
      ...(scored.mutants ? { mutants: scored.mutants } : {}),
      ...(scored.pass ? {} : { tail: clip(scored.tail, 1500) }),
    };
    return record;
  } catch (error) {
    // A cell already marked by the agent step keeps that status; scoring still failed, so it cannot pass.
    if (record.status === 'completed' || phase === 'score') Object.assign(record, failureOf(error, { interrupted, phase }));
    record.pass = false;
    return record;
  } finally {
    signal?.removeEventListener('abort', stop);
    record.wallMs = Date.now() - started;
    record.steps = steps;
    record.requests = { count: counts.requests, failed: counts.failedRequests, modelMs: counts.modelMs };
    record.budgetHit = collector.stats.budgetHit;
    record.handoffs = collector.stats.handoffs;
    record.waits = collector.stats.waits;
    record.verifyEvents = collector.stats.verifyEvents;
    record.lessons = lessons;
    record.nodes = collector.stats.nodes;
    record.summary = clip(collector.stats.summary, 600);
    const decisions = record.operatorDecisions || [];
    record.operator = {
      allowed: decisions.filter((d) => d.allowed).length,
      denied: decisions.filter((d) => !d.allowed).length,
      deniedSamples: decisions.filter((d) => !d.allowed).slice(0, 5),
    };
    delete record.operatorDecisions;
    unwatch?.();
    if (ws) dropGraph(ws.id);
    setGraphConfig(graphBefore);
    host?.close();
    if (win && win.opendevvNative) delete win.opendevvNative;
    if (logFile) await writeAtomic(logFile, collector.log.map((e) => JSON.stringify(e)).join('\n') + '\n').catch(() => {});
    if (sandbox && !options.keepSandboxes) await sandbox.cleanup().catch(() => {});
    else if (sandbox) record.sandbox = sandbox.dir;
    await removeTree(home).catch(() => {});
  }
}
