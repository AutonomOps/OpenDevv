import assert from 'node:assert/strict'
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runCommandLine } from '../tools/bench/lib/commands.mjs'
import { cellKey, mergeManifest, needsRun, openJournal, parseCells, readResults, RESULTS_VERSION } from '../tools/bench/lib/journal.mjs'
import { loadTasks } from '../tools/bench/lib/tasks.mjs'

const manifest = (patch = {}) => ({
  version: RESULTS_VERSION,
  id: 'run-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  models: ['small'],
  seeds: [1],
  ablations: [{ id: 'tools', label: 'Tools only' }],
  tasks: [{ id: 'fix-js-a', hash: 'h1' }],
  sessions: [{ startedAt: '2026-01-01T00:00:00.000Z' }],
  ...patch,
})
const record = (patch = {}) => ({ model: 'small', ablation: 'tools', seed: 1, task: 'fix-js-a', taskHash: 'h1', status: 'completed', pass: true, ...patch })

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'opendevv-bench-journal-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('a cell is identified by model, configuration, seed and task', () => {
  assert.equal(cellKey(record()), 'small|tools|1|fix-js-a')
  assert.notEqual(cellKey(record({ seed: 2 })), cellKey(record()))
})

test('a resumed run skips recorded cells and reruns missing, changed and, on request, failed ones', async (t) => {
  const dir = await scratch(t)
  const first = await openJournal(dir, manifest())
  await first.append(record())
  await first.append(record({ task: 'fix-js-b', status: 'timeout', pass: false }))
  await first.append(record({ task: 'fix-js-c', status: 'setup-error', pass: false }))

  const resumed = await openJournal(dir, manifest({ sessions: [{ startedAt: '2026-01-02T00:00:00.000Z' }] }))
  assert.equal(resumed.records.length, 3)
  assert.equal(needsRun(record(), resumed.done), false)
  assert.equal(needsRun(record({ seed: 2 }), resumed.done), true)
  assert.equal(needsRun(record({ taskHash: 'h2' }), resumed.done), true)
  assert.equal(needsRun(record({ task: 'fix-js-b' }), resumed.done), false)
  assert.equal(needsRun(record({ task: 'fix-js-b' }), resumed.done, { retryFailed: true }), true)
  assert.equal(needsRun(record({ task: 'fix-js-c' }), resumed.done, { retryFailed: true }), true)
  assert.equal(needsRun(record(), resumed.done, { retryFailed: true }), false)
  assert.equal(resumed.manifest.sessions.length, 2)
  assert.equal(resumed.manifest.createdAt, '2026-01-01T00:00:00.000Z')
})

test('a retried cell replaces the earlier record in the results', async (t) => {
  const dir = await scratch(t)
  const journal = await openJournal(dir, manifest())
  await journal.append(record({ status: 'timeout', pass: false }))
  await journal.append(record({ status: 'completed', pass: true }))
  const { cells } = await readResults(dir)
  assert.equal(cells.length, 1)
  assert.equal(cells[0].status, 'completed')
  assert.equal((await readFile(join(dir, 'cells.jsonl'), 'utf8')).trim().split('\n').length, 2)
})

test('a line torn by a crash is ignored and the next record starts on a line of its own', async (t) => {
  const dir = await scratch(t)
  const journal = await openJournal(dir, manifest())
  await journal.append(record())
  await appendFile(join(dir, 'cells.jsonl'), '{"model":"small","ablation":"to')
  const resumed = await openJournal(dir, manifest())
  assert.equal(resumed.records.length, 1)
  await resumed.append(record({ seed: 2 }))
  const { cells } = await readResults(dir)
  assert.deepEqual(cells.map((c) => c.seed).sort(), [1, 2])
  assert.equal(parseCells('{"model":"m","task":"t"}\n{broken\n\n[]\n').length, 1)
})

test('extending a run merges models and seeds; results from another format are refused', async (t) => {
  const merged = mergeManifest(manifest(), manifest({ models: ['large'], seeds: [3, 2], createdAt: 'later', sessions: [{ startedAt: 'next' }] }))
  assert.deepEqual(merged.models, ['small', 'large'])
  assert.deepEqual(merged.seeds, [1, 2, 3])
  assert.equal(merged.createdAt, '2026-01-01T00:00:00.000Z')
  assert.equal(merged.sessions.length, 2)
  assert.throws(() => mergeManifest(manifest({ version: 0 }), manifest()), /results version 0/)

  const dir = await scratch(t)
  await openJournal(dir, manifest())
  const journal = await openJournal(dir, manifest({ tasks: [{ id: 'fix-js-a', hash: 'h2' }, { id: 'feat-js-b', hash: 'h3' }] }))
  assert.deepEqual(journal.manifest.tasks.map((task) => `${task.id}:${task.hash}`), ['feat-js-b:h3', 'fix-js-a:h2'])
  await journal.finishSession({ endedAt: 'done', cells: 0 })
  const saved = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'))
  assert.equal(saved.sessions.at(-1).endedAt, 'done')
})

test('the run command plans only the cells that are not recorded yet', async (t) => {
  const dir = await scratch(t)
  const [task] = await loadTasks(undefined, { ids: ['fix-js-paginate'] })
  const journal = await openJournal(dir, manifest({ tasks: [{ id: task.id, hash: task.hash }] }))
  await journal.append(record({ task: task.id, taskHash: task.hash }))
  const lines = []
  t.mock.method(console, 'log', (...args) => lines.push(args.join(' ')))
  const options = { models: 'small', seeds: '2', ablations: 'tools', tasks: task.id, out: dir, 'dry-run': true }
  await runCommandLine('run', options, [])
  assert.ok(lines.includes('2 cells planned, 1 already recorded, 1 to run.'), lines.join('\n'))
  await runCommandLine('run', { ...options, seeds: '1' }, [])
  assert.ok(lines.includes('1 cells planned, 1 already recorded, 0 to run.'), lines.join('\n'))
})
