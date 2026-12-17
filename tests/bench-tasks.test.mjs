import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkTask, loadTask, loadTasks, TASK_ROOT, taskCounts } from '../tools/bench/lib/tasks.mjs'
import { leaks, licenceProblems } from '../tools/bench/lib/validate.mjs'

const valid = (patch = {}) => ({
  id: 'fix-js-sample',
  title: 'Fix the sample',
  category: 'bugfix',
  language: 'js',
  timeout: 600,
  license: 'PolyForm-Noncommercial-1.0.0',
  prompt: 'The sample module returns the wrong answer for empty input. Make it return zero.',
  hidden: { kind: 'tests', command: ['node', '--test', '__hidden__/sample.hidden.test.js'], timeout: 60 },
  ...patch,
})

async function scratch(t) {
  const root = await mkdtemp(join(tmpdir(), 'opendevv-bench-tasks-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('a well-formed task definition has no problems', () => {
  assert.deepEqual(checkTask(valid()), [])
  assert.deepEqual(checkTask(valid({ visible: { command: ['node', '--test'], timeout: 60 } })), [])
})

test('task definitions are checked field by field', () => {
  const problems = (patch, dir) => checkTask(valid(patch), dir).join(' | ')
  assert.match(problems({}, 'other-dir'), /does not match its directory/)
  assert.match(problems({ id: 'feat-js-sample' }), /id prefix feat needs category feature/)
  assert.match(problems({ language: 'ts' }), /id language js does not match language ts/)
  assert.match(problems({ id: 'bugfix-sample' }), /id must look like/)
  assert.match(problems({ title: 'x'.repeat(81) }), /title/)
  assert.match(problems({ timeout: 9000 }), /timeout must be a number of seconds/)
  assert.match(problems({ license: 'MIT' }), /license must be PolyForm-Noncommercial-1.0.0/)
  assert.match(problems({ prompt: 'Fix it.' }), /prompt must be at least 40 characters/)
  assert.match(problems({ hidden: { kind: 'tests', command: 'node --test', timeout: 60 } }), /hidden.command/)
  assert.match(problems({ visible: { command: ['node'] } }), /visible needs a command list and a timeout/)
  assert.deepEqual(checkTask([]), ['task.json must hold an object'])
})

test('mutation checks belong to test-writing tasks and stay inside the repo', () => {
  const mutation = { kind: 'mutation', command: ['node', '--test', 'test/a.test.js'], timeout: 30, target: 'src/a.js', mutants: ['one.js'] }
  assert.match(checkTask(valid({ hidden: mutation })).join(' | '), /mutation checks are for test-writing tasks/)
  const tests = { id: 'test-js-sample', category: 'tests' }
  assert.deepEqual(checkTask(valid({ ...tests, hidden: mutation })), [])
  assert.match(checkTask(valid({ ...tests })).join(' | '), /test-writing tasks use a mutation check/)
  assert.match(checkTask(valid({ ...tests, hidden: { ...mutation, target: '../a.js' } })).join(' | '), /hidden.target/)
  assert.match(checkTask(valid({ ...tests, hidden: { ...mutation, mutants: [] } })).join(' | '), /hidden.mutants/)
})

test('a task folder needs its repo, hidden tests and reference solution', async (t) => {
  const root = await scratch(t)
  const dir = join(root, 'fix-js-sample')
  await mkdir(join(dir, 'repo'), { recursive: true })
  await mkdir(join(dir, 'hidden'))
  await writeFile(join(dir, 'task.json'), JSON.stringify(valid()))
  await assert.rejects(loadTask(dir), /solution/)
  await mkdir(join(dir, 'solution'))
  const task = await loadTask(dir)
  assert.equal(task.id, 'fix-js-sample')
  assert.match(task.hash, /^[0-9a-f]{64}$/)
  assert.equal(task.repoDir, join(dir, 'repo'))
})

test('loading reports every broken task at once, and named ids load only their own folders', async (t) => {
  const root = await scratch(t)
  await cp(join(TASK_ROOT, 'fix-js-paginate'), join(root, 'fix-js-paginate'), { recursive: true })
  await mkdir(join(root, 'fix-js-broken'))
  await writeFile(join(root, 'fix-js-broken', 'task.json'), '{"id": "fix-js-broken"')
  await mkdir(join(root, 'fix-js-empty'))
  await assert.rejects(loadTasks(root), (error) => /fix-js-broken/.test(error.message) && /fix-js-empty/.test(error.message))
  const [only] = await loadTasks(root, { ids: ['fix-js-paginate'] })
  assert.equal(only.id, 'fix-js-paginate')
  await assert.rejects(loadTasks(root, { ids: ['fix-js-missing'] }), /Unknown task ids: fix-js-missing/)
})

test('the task hash changes when any task file changes', async (t) => {
  const root = await scratch(t)
  const dir = join(root, 'fix-js-paginate')
  await cp(join(TASK_ROOT, 'fix-js-paginate'), dir, { recursive: true })
  const before = (await loadTask(dir)).hash
  await writeFile(join(dir, 'hidden', 'extra.txt'), 'x')
  assert.notEqual((await loadTask(dir)).hash, before)
})

test('the task set has 30 tasks in the planned mix, each licensed and without leaks', async () => {
  const tasks = await loadTasks()
  const counts = taskCounts(tasks)
  assert.equal(counts.total, 30)
  assert.deepEqual(counts.category, { bugfix: 10, feature: 10, refactor: 5, tests: 5 })
  assert.deepEqual(counts.language, { js: 10, py: 10, ts: 10 })
  for (const task of tasks) {
    assert.deepEqual(await licenceProblems(task), [], `${task.id} licence headers`)
    assert.deepEqual(await leaks(task), [], `${task.id} hidden files leak into repo/`)
  }
})

test('filters select tasks by category and language', async () => {
  const tests = await loadTasks(undefined, { categories: ['tests'], languages: ['js'] })
  assert.ok(tests.length > 0)
  assert.ok(tests.every((task) => task.category === 'tests' && task.language === 'js'))
})
