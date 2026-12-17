/**
 * tools/bench/lib/validate.mjs
 *
 * Proves each task is sound before any model sees it:
 *   - the hidden check FAILS on the starting repo and PASSES with the reference solution,
 *   - the visible tests (when the task declares them) pass both before and after,
 *   - the starting repo holds no hidden test, mutant or solution file,
 *   - every source and metadata file carries the licence header.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { listFiles } from './files.mjs';
import { HIDDEN_DIR, runVisible, scoreWorkspace, taskTree } from './score.mjs';
import { LICENSE, SPDX } from './tasks.mjs';

const COMMENTED = /\.(?:[cm]?[jt]s|py|md|toml|cfg|ini|txt)$|(?:^|\/)Makefile$/;

/** Files in the task that lack the licence header (first three lines) or, for JSON, the licence field. */
export async function licenceProblems(task) {
  const problems = [];
  for (const rel of await listFiles(task.dir, { skip: new Set(['node_modules', '__pycache__']) })) {
    const text = await readFile(path.join(task.dir, ...rel.split('/')), 'utf8');
    if (rel.endsWith('.json')) {
      if (rel === 'task.json' || rel.endsWith('package.json')) {
        if (JSON.parse(text).license !== LICENSE) problems.push(`${rel} has no "license": "${LICENSE}" field`);
      }
    } else if (COMMENTED.test(rel)) {
      if (!text.split('\n').slice(0, 3).some((line) => line.includes(SPDX))) problems.push(`${rel} has no licence header`);
    } else problems.push(`${rel} is a file type the licence check does not know`);
  }
  return problems;
}

/** Starting-repo files that would leak the hidden check or the solution to the agent. */
export async function leaks(task) {
  const repo = new Set(await listFiles(task.repoDir));
  const out = [];
  if ([...repo].some((rel) => rel === HIDDEN_DIR || rel.startsWith(HIDDEN_DIR + '/'))) out.push(`repo/ contains ${HIDDEN_DIR}/`);
  for (const rel of await listFiles(task.hiddenDir)) {
    const base = path.posix.basename(rel);
    if ([...repo].some((r) => path.posix.basename(r) === base && !rel.startsWith('mutants/'))) out.push(`repo/ has a file named like hidden/${rel}`);
  }
  if (task.hidden.kind === 'mutation') {
    // The test file the agent must write may not exist yet, or the check would pass before any work.
    const testFiles = task.hidden.command.filter((part) => /\.(?:test|spec)\.[cm]?[jt]s$|(?:^|\/)test_[\w]+\.py$/.test(part));
    for (const file of testFiles) if (repo.has(file)) out.push(`repo/ already contains the test file ${file}`);
  }
  return out;
}

const brief = (result) =>
  result && {
    pass: result.pass,
    counts: result.counts,
    ...(result.mutants ? { mutants: result.mutants } : {}),
    ...(result.pass ? {} : { tail: result.tail }),
  };

/** Runs every soundness check for one task. `ok` is true only when all of them hold. */
export async function validateTask(task, { scale = 1 } = {}) {
  const problems = [...(await licenceProblems(task)), ...(await leaks(task))];
  const start = await taskTree(task);
  let visibleStart, hiddenStart;
  try {
    visibleStart = await runVisible(task, start.dir, { scale });
    hiddenStart = await scoreWorkspace(task, start.dir, { scale, name: 'repo' });
  } finally {
    await start.cleanup();
  }
  const solved = await taskTree(task, { solution: true });
  let visibleSolution, hiddenSolution;
  try {
    visibleSolution = await runVisible(task, solved.dir, { scale });
    hiddenSolution = await scoreWorkspace(task, solved.dir, { scale, name: 'repo' });
  } finally {
    await solved.cleanup();
  }
  if (hiddenStart.pass) problems.push('the hidden check passes on the starting repo');
  if (!hiddenSolution.pass) problems.push('the hidden check fails with the reference solution');
  if (visibleStart && !visibleStart.pass) problems.push('the visible tests fail on the starting repo');
  if (visibleSolution && !visibleSolution.pass) problems.push('the visible tests fail with the reference solution');
  return {
    id: task.id,
    category: task.category,
    language: task.language,
    ok: !problems.length,
    problems,
    start: { hidden: brief(hiddenStart), visible: brief(visibleStart) },
    solution: { hidden: brief(hiddenSolution), visible: brief(visibleSolution) },
  };
}

/** One line per task for the console: status, id and the hidden counts before and after. */
export function validationLine(result) {
  const counts = (r) => (r?.mutants ? `${r.mutants.killed}/${r.mutants.total} mutants` : r?.counts ? `${r.counts.passed}/${r.counts.total}` : r?.pass ? 'pass' : 'fail');
  const status = result.ok ? 'ok  ' : 'FAIL';
  const detail = result.ok ? '' : `  <- ${result.problems.join('; ')}`;
  return `${status} ${result.id.padEnd(28)} start ${counts(result.start.hidden).padEnd(12)} solution ${counts(result.solution.hidden)}${detail}`;
}
