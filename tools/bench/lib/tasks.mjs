/**
 * tools/bench/lib/tasks.mjs
 *
 * Benchmark tasks: loading, schema checks and filtering. A task is a directory under tools/bench/tasks:
 *
 *   task.json   id, title, category, language, timeout, licence, prompt, hidden check, optional visible check
 *   repo/       the starting repository, the only part copied into the agent's sandbox
 *   hidden/     hidden tests (copied into the scoring copy as __hidden__/) or, for test-writing tasks, the mutants
 *   solution/   the reference solution: files laid over repo/ (never shown to the agent)
 *
 * Hidden checks come in two kinds:
 *   tests     run `command` in the scoring copy; the task passes when it exits 0
 *   mutation  run the agent's tests (`command`) against the original `target` and against every mutant in
 *             hidden/mutants/; the task passes when the original passes and every mutant fails
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashTree, listFiles } from './files.mjs';

export const TASK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tasks');
export const CATEGORIES = ['bugfix', 'feature', 'refactor', 'tests'];
export const LANGUAGES = ['js', 'ts', 'py'];
export const LICENSE = 'PolyForm-Noncommercial-1.0.0';
/** The licence line every task source file starts with (comment syntax varies by file type). */
export const SPDX = `SPDX-License-Identifier: ${LICENSE}`;

const ID = /^(fix|feat|ref|test)-(js|ts|py)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PREFIX = { fix: 'bugfix', feat: 'feature', ref: 'refactor', test: 'tests' };

const isArgv = (value) => Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === 'string' && part.length > 0);
const isSeconds = (value) => Number.isFinite(value) && value > 0 && value <= 7200;

/** Relative paths in task.json must stay inside the repository they describe. */
function safeRelative(value) {
  if (typeof value !== 'string' || !value || path.isAbsolute(value) || value.includes('\\')) return false;
  return value.split('/').every((part) => part && part !== '.' && part !== '..');
}

/** Schema problems in a parsed task.json, as readable sentences. An empty list means the definition is valid. */
export function checkTask(json, dirName = json?.id) {
  const errors = [];
  if (!json || typeof json !== 'object' || Array.isArray(json)) return ['task.json must hold an object'];
  const { id, title, category, language, timeout, license, prompt, hidden, visible } = json;
  if (typeof id !== 'string' || !ID.test(id)) errors.push('id must look like fix-js-name, feat-ts-name, ref-py-name or test-js-name');
  else {
    if (dirName && id !== dirName) errors.push(`id ${id} does not match its directory ${dirName}`);
    const [prefix, lang] = id.split('-');
    if (PREFIX[prefix] !== category) errors.push(`id prefix ${prefix} needs category ${PREFIX[prefix]}`);
    if (lang !== language) errors.push(`id language ${lang} does not match language ${language}`);
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 80) errors.push('title must be 1 to 80 characters');
  if (!CATEGORIES.includes(category)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`);
  if (!LANGUAGES.includes(language)) errors.push(`language must be one of ${LANGUAGES.join(', ')}`);
  if (!isSeconds(timeout)) errors.push('timeout must be a number of seconds between 1 and 7200');
  if (license !== LICENSE) errors.push(`license must be ${LICENSE}`);
  if (typeof prompt !== 'string' || prompt.trim().length < 40) errors.push('prompt must be at least 40 characters');
  if (!hidden || typeof hidden !== 'object') errors.push('hidden must describe the hidden check');
  else {
    if (!['tests', 'mutation'].includes(hidden.kind)) errors.push('hidden.kind must be tests or mutation');
    if (!isArgv(hidden.command)) errors.push('hidden.command must be a non-empty list of strings');
    if (!isSeconds(hidden.timeout)) errors.push('hidden.timeout must be a number of seconds between 1 and 7200');
    if (hidden.kind === 'mutation') {
      if (!safeRelative(hidden.target)) errors.push('hidden.target must be a relative path inside the repo');
      if (!Array.isArray(hidden.mutants) || !hidden.mutants.length || !hidden.mutants.every(safeRelative)) {
        errors.push('hidden.mutants must list mutant files in hidden/mutants/');
      }
      if (category !== 'tests') errors.push('mutation checks are for test-writing tasks');
    } else if (category === 'tests') errors.push('test-writing tasks use a mutation check');
  }
  if (visible !== undefined && (!visible || !isArgv(visible.command) || !isSeconds(visible.timeout))) {
    errors.push('visible needs a command list and a timeout in seconds');
  }
  return errors;
}

async function isDirectory(dir) {
  try {
    return (await stat(dir)).isDirectory();
  } catch {
    return false;
  }
}

/** Reads one task directory. Throws with every problem found, so a broken task is fixed in one pass. */
export async function loadTask(dir) {
  const name = path.basename(dir);
  let json;
  try {
    json = JSON.parse(await readFile(path.join(dir, 'task.json'), 'utf8'));
  } catch (error) {
    throw new Error(`${name}: cannot read task.json (${error.message})`);
  }
  const errors = checkTask(json, name);
  const repoDir = path.join(dir, 'repo');
  const hiddenDir = path.join(dir, 'hidden');
  const solutionDir = path.join(dir, 'solution');
  for (const [label, sub] of [['repo', repoDir], ['hidden', hiddenDir], ['solution', solutionDir]]) {
    if (!(await isDirectory(sub))) errors.push(`${label}/ is missing`);
  }
  if (!errors.length && json.hidden.kind === 'mutation') {
    const repoFiles = new Set(await listFiles(repoDir));
    if (!repoFiles.has(json.hidden.target)) errors.push(`hidden.target ${json.hidden.target} is not in repo/`);
    const mutantFiles = new Set(await listFiles(path.join(hiddenDir, 'mutants')));
    for (const mutant of json.hidden.mutants) if (!mutantFiles.has(mutant)) errors.push(`mutant ${mutant} is not in hidden/mutants/`);
  }
  if (errors.length) throw new Error(`${name}: ${errors.join('; ')}`);
  return { ...json, dir, repoDir, hiddenDir, solutionDir, hash: await hashTree(dir) };
}

/**
 * Every task under `root`, sorted by id, optionally filtered by ids, categories and languages. Problems in any task
 * that is loaded are collected and thrown together; with `ids`, only those task folders are loaded.
 */
export async function loadTasks(root = TASK_ROOT, { ids, categories, languages } = {}) {
  const wanted = ids?.length ? new Set(ids) : null;
  const all = (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  if (wanted) {
    const missing = [...wanted].filter((id) => !all.includes(id));
    if (missing.length) throw new Error(`Unknown task ids: ${missing.join(', ')}`);
  }
  const names = wanted ? all.filter((name) => wanted.has(name)) : all;
  const tasks = [];
  const problems = [];
  for (const name of names) {
    try {
      tasks.push(await loadTask(path.join(root, name)));
    } catch (error) {
      problems.push(error.message);
    }
  }
  if (problems.length) throw new Error(`Invalid benchmark tasks:\n- ${problems.join('\n- ')}`);
  return tasks.filter(
    (t) =>
      (!wanted || wanted.has(t.id)) &&
      (!categories?.length || categories.includes(t.category)) &&
      (!languages?.length || languages.includes(t.language)),
  );
}

/** Counts per category and per language, for the summary and the task list. */
export function taskCounts(tasks) {
  const count = (key) => Object.fromEntries([...new Set(tasks.map((t) => t[key]))].sort().map((k) => [k, tasks.filter((t) => t[key] === k).length]));
  return { total: tasks.length, category: count('category'), language: count('language') };
}
