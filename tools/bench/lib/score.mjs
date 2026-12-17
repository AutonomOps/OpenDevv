/**
 * tools/bench/lib/score.mjs
 *
 * Scoring with hidden tests. The agent's workspace is never touched: its files are copied into a fresh scoring
 * directory (without dependencies or caches), the hidden tests are laid over that copy as __hidden__/ and the task's
 * check runs there with a timeout. Test-writing tasks are scored by mutation: the agent's tests must pass on the
 * original module and fail on every mutant.
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { copyTree, removeTree } from './files.mjs';
import { runCommand } from './proc.mjs';

/** Where hidden tests are placed in the scoring copy. Task repos must not use this name. */
export const HIDDEN_DIR = '__hidden__';
const TAIL = 3000;

const tail = (text) => (text.length > TAIL ? '…' + text.slice(-TAIL) : text);

/**
 * Test counts from the output of `node --test --test-reporter=tap` or `python -m unittest`, or null when the output
 * holds neither summary. Cancelled TAP tests and unittest errors count as failures; skipped tests count as neither.
 */
export function parseCounts(output) {
  const text = String(output || '');
  const tap = (name) => {
    const match = text.match(new RegExp(`^# ${name} (\\d+)\\s*$`, 'm'));
    return match ? Number(match[1]) : null;
  };
  const tests = tap('tests');
  if (tests !== null) {
    const failed = (tap('fail') || 0) + (tap('cancelled') || 0);
    return { total: tests, passed: tap('pass') ?? Math.max(0, tests - failed), failed };
  }
  const ran = text.match(/^Ran (\d+) tests? in /m);
  if (!ran) return null;
  const total = Number(ran[1]);
  const field = (name) => Number((text.match(new RegExp(`\\b${name}=(\\d+)`)) || [])[1] || 0);
  const ok = /^OK\b/m.test(text);
  const failed = ok ? 0 : field('failures') + field('errors') + field('unexpected successes');
  const skipped = field('skipped') + field('expected failures');
  return { total, passed: Math.max(0, total - failed - skipped), failed };
}

/** A fresh scoring directory holding a copy of `from`. Returns its path and a cleanup function. */
export async function scoringCopy(from, name = 'repo') {
  const root = await mkdtemp(path.join(os.tmpdir(), 'opendevv-bench-score-'));
  const dir = path.join(root, name);
  await copyTree(from, dir);
  return { dir, cleanup: () => removeTree(root) };
}

async function hiddenTests(task, dir, scale) {
  // An agent cannot pre-empt the hidden tests by creating the folder itself.
  await removeTree(path.join(dir, HIDDEN_DIR));
  await copyTree(task.hiddenDir, path.join(dir, HIDDEN_DIR));
  const run = await runCommand(task.hidden.command, { cwd: dir, timeoutMs: task.hidden.timeout * 1000 * scale });
  const output = run.stdout + '\n' + run.stderr;
  const counts = parseCounts(output);
  const pass = run.code === 0 && !run.timedOut && (!counts || (counts.total > 0 && counts.failed === 0));
  return { pass, kind: 'tests', counts, timedOut: run.timedOut, ms: run.ms, tail: tail(output.trim()) };
}

async function mutation(task, dir, scale) {
  const target = path.join(dir, ...task.hidden.target.split('/'));
  const original = await readFile(path.join(task.repoDir, ...task.hidden.target.split('/')));
  const timeoutMs = task.hidden.timeout * 1000 * scale;
  const started = Date.now();
  // The agent's tests are judged against the module as shipped, whatever the agent did to it.
  await writeFile(target, original);
  const base = await runCommand(task.hidden.command, { cwd: dir, timeoutMs });
  const output = base.stdout + '\n' + base.stderr;
  const counts = parseCounts(output);
  const originalPasses = base.code === 0 && !base.timedOut && !!counts && counts.total > 0 && counts.failed === 0;
  const survived = [];
  let killed = 0;
  if (originalPasses) {
    for (const mutant of task.hidden.mutants) {
      await writeFile(target, await readFile(path.join(task.hiddenDir, 'mutants', ...mutant.split('/'))));
      const run = await runCommand(task.hidden.command, { cwd: dir, timeoutMs });
      // A mutant that hangs the tests until the timeout is also caught by them.
      if (run.code !== 0 || run.timedOut) killed++;
      else survived.push(mutant);
    }
    await writeFile(target, original);
  }
  return {
    pass: originalPasses && killed === task.hidden.mutants.length,
    kind: 'mutation',
    counts,
    timedOut: base.timedOut,
    ms: Date.now() - started,
    mutants: { total: task.hidden.mutants.length, killed, survived, original: originalPasses ? 'pass' : 'fail' },
    tail: tail(output.trim()),
  };
}

/**
 * Scores the files in `workspaceDir` against the task's hidden check. Works on a copy; `workspaceDir` is unchanged.
 * `scale` multiplies the check's timeout (slow machines).
 */
export async function scoreWorkspace(task, workspaceDir, { scale = 1, name } = {}) {
  const copy = await scoringCopy(workspaceDir, name || path.basename(workspaceDir));
  try {
    return task.hidden.kind === 'mutation' ? await mutation(task, copy.dir, scale) : await hiddenTests(task, copy.dir, scale);
  } finally {
    await copy.cleanup();
  }
}

/** Runs the task's visible test command (the tests shipped in repo/) in `dir`. Null when the task declares none. */
export async function runVisible(task, dir, { scale = 1 } = {}) {
  if (!task.visible) return null;
  const run = await runCommand(task.visible.command, { cwd: dir, timeoutMs: task.visible.timeout * 1000 * scale });
  const output = run.stdout + '\n' + run.stderr;
  return { pass: run.code === 0 && !run.timedOut, counts: parseCounts(output), timedOut: run.timedOut, ms: run.ms, tail: tail(output.trim()) };
}

/** A temporary tree holding the starting repo, with the reference solution laid over it when `solution` is set. */
export async function taskTree(task, { solution = false } = {}) {
  const copy = await scoringCopy(task.repoDir, 'repo');
  if (solution) await copyTree(task.solutionDir, copy.dir);
  return copy;
}
