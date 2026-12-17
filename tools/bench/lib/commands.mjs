/**
 * tools/bench/lib/commands.mjs
 *
 * The `run`, `summary` and `models` subcommands of `pnpm bench` (cli.mjs parses the options).
 *
 * A run walks the matrix model → seed → rung → task, so an interrupted run already holds complete seeds for the
 * first models. Each cell is appended to cells.jsonl as soon as it ends; Ctrl-C stops the current cell, writes the
 * summary for what finished and prints the command that resumes the run.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LADDER, planAblations, probeFeatures, REPO_ROOT } from './ablations.mjs';
import { removeTree, writeAtomic } from './files.mjs';
import { cellKey, needsRun, openJournal, readResults, RESULTS_VERSION } from './journal.mjs';
import { DEFAULT_BASE, installedModels, missingModels, serverVersion } from './ollama.mjs';
import { aggregate, renderSummary } from './summary.mjs';
import { loadTasks } from './tasks.mjs';

const list = (value) => (value ? String(value).split(',').map((s) => s.trim()).filter(Boolean) : []);

/** `--seeds 3` means seeds 1, 2 and 3; `--seeds 4,7` means exactly those. */
export function parseSeeds(value = '3') {
  const text = String(value).trim();
  const seeds = text.includes(',') ? list(text).map(Number) : Array.from({ length: Number(text) }, (_, i) => i + 1);
  if (!seeds.length || seeds.some((s) => !Number.isSafeInteger(s) || s < 0)) throw new Error(`--seeds needs a count or a list of whole numbers, not "${value}"`);
  return [...new Set(seeds)];
}

function positive(value, name, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} needs a positive number, not "${value}"`);
  return n;
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})(\d{4})$/, '$1-$2');
const duration = (ms) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};

/** Rebuilds summary.md and summary.json in `dir`. Returns the summary path. */
export async function writeSummary(dir) {
  const { manifest, cells } = await readResults(dir);
  const data = aggregate(manifest, cells);
  await writeAtomic(path.join(dir, 'summary.json'), JSON.stringify(data, null, 2) + '\n');
  const file = path.join(dir, 'summary.md');
  await writeAtomic(file, renderSummary(manifest, data));
  return file;
}

async function showModels(options) {
  const base = options['base-url'] || DEFAULT_BASE;
  const models = await installedModels(base);
  if (!models.length) return console.log(`The server at ${base} has no models installed.`);
  for (const m of models) console.log(`${m.name.padEnd(36)} ${String(m.parameters || '').padEnd(8)} ${m.quantization || ''}`);
}

/** The plan for a run: tasks, rungs (with skip reasons), seeds, models and the cells still to do. */
async function plan(options) {
  const models = list(options.models);
  if (!models.length) throw new Error('Name the models to run with --models (see `ollama list` or `pnpm bench models`).');
  const tasks = await loadTasks(undefined, { ids: list(options.tasks), categories: list(options.category), languages: list(options.language) });
  if (!tasks.length) throw new Error('No tasks match the filters.');
  const support = await probeFeatures();
  const ablations = planAblations(support, options.ablations ? list(options.ablations) : LADDER.map((r) => r.id));
  const seeds = parseSeeds(options.seeds);
  const endpoint = (options['base-url'] || DEFAULT_BASE).replace(/\/+$/, '');
  const settings = {
    timeoutScale: positive(options['timeout-scale'], 'timeout-scale', 1),
    stepBudget: Math.floor(positive(options['step-budget'], 'step-budget', 80)),
    contextWindow: options['context-window'] ? Math.floor(positive(options['context-window'], 'context-window')) : undefined,
  };
  const out = path.resolve(options.out || path.join(REPO_ROOT, 'docs', 'benchmarks', 'runs', stamp()));
  const cells = [];
  for (const model of models) {
    for (const seed of seeds) {
      for (const rung of ablations) {
        if (rung.skip) continue;
        // `task` is the id, as in the stored records, so cellKey matches them; `spec` is the loaded task.
        for (const task of tasks) cells.push({ model, seed, ablation: rung.id, rung, task: task.id, taskHash: task.hash, spec: task });
      }
    }
  }
  return { models, tasks, support, ablations, seeds, endpoint, settings, out, cells };
}

async function run(options) {
  const p = await plan(options);
  const runnable = p.ablations.filter((a) => !a.skip);
  console.log(`Tasks ${p.tasks.length} · seeds ${p.seeds.join(',')} · models ${p.models.join(', ')}`);
  for (const a of p.ablations) console.log(`  ${a.id.padEnd(9)} ${a.skip ? `skipped: ${a.skip}` : Object.entries(a.features).filter(([, on]) => on).map(([k]) => k).join(' + ') || 'tools only'}`);
  console.log(`Results: ${p.out}`);
  if (!runnable.length) throw new Error('Every selected configuration is skipped; nothing to run.');

  let version = null;
  if (!options['dry-run']) {
    const installed = await installedModels(p.endpoint);
    const missing = missingModels(p.models, installed);
    if (missing.length) {
      throw new Error(`Not installed on ${p.endpoint}: ${missing.join(', ')}. Installed: ${installed.map((m) => m.name).join(', ') || 'none'}. This runner never pulls models.`);
    }
    version = await serverVersion(p.endpoint);
  }
  const commit = git(['rev-parse', 'HEAD']);
  const manifest = {
    version: RESULTS_VERSION,
    id: path.basename(p.out),
    createdAt: new Date().toISOString(),
    engine: { commit, dirty: !!git(['status', '--porcelain', '--', 'packages']) },
    machine: { node: process.version, platform: `${process.platform}-${process.arch}`, cpus: os.cpus().length, memoryGb: Math.round(os.totalmem() / 2 ** 30) },
    server: { endpoint: p.endpoint, version },
    options: p.settings,
    models: p.models,
    seeds: p.seeds,
    ablations: p.ablations.map(({ id, label, features, skip }) => ({ id, label, features, skip })),
    tasks: p.tasks.map((t) => ({ id: t.id, category: t.category, language: t.language, timeout: t.timeout, hash: t.hash })),
    sessions: [{ startedAt: new Date().toISOString(), commit, argv: process.argv.slice(2) }],
  };
  if (options['dry-run']) {
    const done = await openJournalReadOnly(p.out);
    const todo = p.cells.filter((c) => needsRun(c, done, { retryFailed: !!options['retry-failed'] }));
    console.log(`${p.cells.length} cells planned, ${p.cells.length - todo.length} already recorded, ${todo.length} to run.`);
    return;
  }
  const journal = await openJournal(p.out, manifest);
  const todo = p.cells.filter((c) => needsRun(c, journal.done, { retryFailed: !!options['retry-failed'] }));
  console.log(`${p.cells.length} cells planned, ${p.cells.length - todo.length} already recorded, ${todo.length} to run.\n`);

  const { installGlobals } = await import('./prepare.mjs');
  const { runCell } = await import('./agent.mjs');
  await installGlobals();
  const logs = path.join(REPO_ROOT, '.opendevv', 'bench', manifest.id, 'logs');
  const sandboxRoot = await mkdtemp(path.join(os.tmpdir(), 'opendevv-bench-'));
  const stopper = new AbortController();
  let stops = 0;
  const onSignal = () => {
    if (++stops > 1) process.exit(130);
    console.log('\nStopping after the current cell is cleaned up (Ctrl-C again to quit at once)…');
    stopper.abort();
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  const cellOptions = { endpoint: p.endpoint, ...p.settings, keepSandboxes: !!options['keep-sandboxes'], sandboxRoot };
  let finished = 0;
  try {
    for (const [i, cell] of todo.entries()) {
      if (stopper.signal.aborted) break;
      const key = cellKey(cell);
      const logFile = path.join(logs, `${key.replace(/[^\w.+-]+/g, '_')}.jsonl`);
      const record = await runCell({ task: cell.spec, model: cell.model, seed: cell.seed, rung: cell.rung, support: p.support, options: cellOptions, logFile, signal: stopper.signal });
      if (record.status === 'interrupted') break;
      record.commit = commit;
      await journal.append(record);
      finished++;
      const tokens = record.tokens ? `${Math.round(record.tokens.total / 100) / 10}k tok` : 'no tokens';
      const result = record.pass ? 'PASS' : record.status === 'completed' ? 'fail' : record.status.toUpperCase();
      console.log(
        `[${i + 1}/${todo.length}] ${cell.model} ${cell.ablation.padEnd(9)} s${cell.seed} ${cell.task.padEnd(24)} ${result.padEnd(12)} ` +
          `${duration(record.wallMs)} · ${record.toolCalls?.total ?? 0} tools · ${tokens}${record.error ? ` · ${record.error.slice(0, 100)}` : ''}`,
      );
    }
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await removeTree(sandboxRoot).catch(() => {});
    await journal.finishSession({ endedAt: new Date().toISOString(), cells: finished, interrupted: stopper.signal.aborted });
    const summary = await writeSummary(p.out);
    console.log(`\n${finished} cells recorded this session. Summary: ${summary}`);
    if (stopper.signal.aborted) {
      const args = process.argv.slice(2).filter((a, i, all) => a !== '--out' && all[i - 1] !== '--out' && !a.startsWith('--out='));
      console.log(`Resume with: pnpm bench ${args.join(' ')} --out ${p.out}`);
      process.exitCode = 130;
    }
  }
}

/** The finished cells of a results directory without creating it (for --dry-run). */
async function openJournalReadOnly(dir) {
  try {
    const { cells } = await readResults(dir);
    return new Map(cells.map((c) => [cellKey(c), c]));
  } catch {
    return new Map();
  }
}

/** Entry point from cli.mjs. */
export async function runCommandLine(command, options, rest) {
  if (command === 'models') return showModels(options);
  if (command === 'summary') {
    const dir = rest[0] || options.out;
    if (!dir) throw new Error('Name the results directory: pnpm bench summary <dir>');
    return console.log(await writeSummary(path.resolve(dir)));
  }
  return run(options);
}
