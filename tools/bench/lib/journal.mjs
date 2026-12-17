/**
 * tools/bench/lib/journal.mjs
 *
 * Results on disk, and resuming after an interruption. A results directory holds:
 *
 *   run.json      the manifest: what was asked for (models, seeds, rungs, tasks with their hashes), the machine, the
 *                 engine commit, and one entry per session that added cells
 *   cells.jsonl   one JSON record per finished cell, appended and flushed as each cell ends
 *   summary.md    the Markdown summary (summary.mjs), rebuilt at the end of every session
 *   summary.json  the same aggregates as data
 *
 * Resuming is rerunning with the same --out: cells already in cells.jsonl are skipped, unless the task changed since
 * (its hash differs) or --retry-failed asks for cells that ended in a timeout or an error. A cell cut off by Ctrl-C was
 * never written, so it runs again. A line torn by a crash is ignored.
 */
import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeAtomic } from './files.mjs';

export const RESULTS_VERSION = 1;
/** Statuses that are not a finished measurement and run again with --retry-failed. */
export const RETRYABLE = new Set(['timeout', 'error', 'setup-error', 'prepare-error', 'score-error']);

/** The identity of a cell: model, rung, seed and task. */
export const cellKey = ({ model, ablation, seed, task }) => `${model}|${ablation}|${seed}|${task}`;

/** Records from a cells.jsonl text, in file order. Lines that do not parse (a torn last write) are skipped. */
export function parseCells(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (record && typeof record === 'object' && record.task && record.model) out.push(record);
    } catch {
      // A partial line from an interrupted write: the cell runs again.
    }
  }
  return out;
}

/** The newest record per cell key. */
export function latestCells(records) {
  const map = new Map();
  for (const record of records) map.set(cellKey(record), record);
  return map;
}

/**
 * Whether a cell still has to run: no record yet, a record for an older version of the task, or a retryable record
 * when `retryFailed` is set.
 */
export function needsRun(cell, done, { retryFailed = false } = {}) {
  const record = done.get(cellKey(cell));
  if (!record) return true;
  if (record.taskHash !== cell.taskHash) return true;
  return retryFailed && RETRYABLE.has(record.status);
}

const union = (a = [], b = []) => [...new Set([...a, ...b])];

/** Merges what this session asks for into an existing manifest, so a run can be extended with more models or seeds. */
export function mergeManifest(previous, next) {
  if (!previous) return next;
  if (previous.version !== next.version) {
    throw new Error(`These results were written by results version ${previous.version}; this runner writes ${next.version}. Use a new --out.`);
  }
  const tasks = new Map((previous.tasks || []).map((t) => [t.id, t]));
  for (const t of next.tasks) tasks.set(t.id, t);
  const ablations = new Map((previous.ablations || []).map((a) => [a.id, a]));
  for (const a of next.ablations) ablations.set(a.id, a);
  return {
    ...previous,
    ...next,
    createdAt: previous.createdAt,
    models: union(previous.models, next.models),
    seeds: union(previous.seeds, next.seeds).sort((a, b) => a - b),
    ablations: [...ablations.values()],
    tasks: [...tasks.values()].sort((a, b) => a.id.localeCompare(b.id)),
    sessions: [...(previous.sessions || []), ...next.sessions],
  };
}

/**
 * Opens (or creates) a results directory. Returns the merged manifest, the finished cells and `append`, which writes
 * one record and flushes it to disk before returning.
 */
export async function openJournal(dir, manifest) {
  const manifestFile = path.join(dir, 'run.json');
  const cellsFile = path.join(dir, 'cells.jsonl');
  let previous = null;
  try {
    previous = JSON.parse(await readFile(manifestFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Cannot read ${manifestFile}: ${error.message}`);
  }
  const merged = mergeManifest(previous, manifest);
  await writeAtomic(manifestFile, JSON.stringify(merged, null, 2) + '\n');
  let text = '';
  try {
    text = await readFile(cellsFile, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const records = parseCells(text);
  // A torn last line would glue itself to the next record; start the next append on a fresh line.
  const needsNewline = text.length > 0 && !text.endsWith('\n');
  const done = latestCells(records);
  let pendingNewline = needsNewline;

  async function append(record) {
    const handle = await open(cellsFile, 'a');
    try {
      await handle.write((pendingNewline ? '\n' : '') + JSON.stringify(record) + '\n');
      await handle.datasync();
      pendingNewline = false;
    } finally {
      await handle.close();
    }
    done.set(cellKey(record), record);
  }

  async function finishSession(patch) {
    const current = JSON.parse(await readFile(manifestFile, 'utf8'));
    const sessions = current.sessions || [];
    if (sessions.length) sessions[sessions.length - 1] = { ...sessions[sessions.length - 1], ...patch };
    await writeAtomic(manifestFile, JSON.stringify({ ...current, sessions }, null, 2) + '\n');
  }

  return { dir, manifest: merged, records, done, append, finishSession, cellsFile, manifestFile };
}

/** Reads a results directory for the summary: the manifest and the newest record per cell. */
export async function readResults(dir) {
  const manifest = JSON.parse(await readFile(path.join(dir, 'run.json'), 'utf8'));
  let text = '';
  try {
    text = await readFile(path.join(dir, 'cells.jsonl'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { manifest, cells: [...latestCells(parseCells(text)).values()] };
}
