import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { hashTree } from '../tools/bench/lib/files.mjs'
import { runCommand, withTimeout } from '../tools/bench/lib/proc.mjs'
import { HIDDEN_DIR, parseCounts, scoreWorkspace, taskTree } from '../tools/bench/lib/score.mjs'
import { loadTasks } from '../tools/bench/lib/tasks.mjs'

const python = spawnSync('python3', ['--version']).status === 0

async function trees(t, id) {
  const [task] = await loadTasks(undefined, { ids: [id] })
  const start = await taskTree(task)
  const solved = await taskTree(task, { solution: true })
  t.after(() => Promise.all([start.cleanup(), solved.cleanup()]))
  return { task, start: start.dir, solved: solved.dir }
}

test('test counts come from node TAP summaries', () => {
  const tap = 'ok 1 - a\nnot ok 2 - b\n1..2\n# tests 6\n# suites 0\n# pass 5\n# fail 1\n# cancelled 0\n# skipped 0\n'
  assert.deepEqual(parseCounts(tap), { total: 6, passed: 5, failed: 1 })
  assert.deepEqual(parseCounts('# tests 0\n# pass 0\n# fail 0\n'), { total: 0, passed: 0, failed: 0 })
})

test('test counts come from unittest summaries', () => {
  assert.deepEqual(parseCounts('......\n------\nRan 6 tests in 0.001s\n\nOK\n'), { total: 6, passed: 6, failed: 0 })
  assert.deepEqual(parseCounts('Ran 8 tests in 0.010s\n\nFAILED (failures=2, errors=1, skipped=1)\n'), { total: 8, passed: 4, failed: 3 })
  assert.deepEqual(parseCounts('Ran 3 tests in 0.000s\n\nOK (skipped=1)\n'), { total: 3, passed: 2, failed: 0 })
  assert.deepEqual(parseCounts('Ran 1 test in 0.000s\n\nOK\n'), { total: 1, passed: 1, failed: 0 })
  assert.equal(parseCounts('no summary here'), null)
})

test('hidden tests fail on the starting repo, pass with the solution and leave the workspace untouched', async (t) => {
  const { task, start, solved } = await trees(t, 'fix-js-paginate')
  const before = await hashTree(start)
  const failing = await scoreWorkspace(task, start)
  assert.equal(failing.pass, false)
  assert.ok(failing.counts.failed > 0)
  assert.equal(await hashTree(start), before)
  const passing = await scoreWorkspace(task, solved)
  assert.equal(passing.pass, true)
  assert.equal(passing.counts.failed, 0)
  assert.equal(passing.counts.total, failing.counts.total)
})

test('an agent cannot swap the hidden tests for its own', async (t) => {
  const { task, start } = await trees(t, 'fix-js-paginate')
  await mkdir(join(start, HIDDEN_DIR), { recursive: true })
  const fake = "import test from 'node:test'\ntest('always passes', () => {})\n"
  await writeFile(join(start, HIDDEN_DIR, 'paginate.hidden.test.js'), fake)
  assert.equal((await scoreWorkspace(task, start)).pass, false)
})

test('a test-writing task passes only when the new tests catch every mutant', async (t) => {
  const { task, start, solved } = await trees(t, 'test-js-slugify')
  const none = await scoreWorkspace(task, start)
  assert.equal(none.pass, false)
  assert.equal(none.mutants.original, 'fail')
  const full = await scoreWorkspace(task, solved)
  assert.equal(full.pass, true)
  assert.equal(full.mutants.killed, full.mutants.total)
  assert.deepEqual(full.mutants.survived, [])
})

test('weak tests let mutants survive, and tests written against a changed module do not count', async (t) => {
  const { task, start } = await trees(t, 'test-js-slugify')
  const header = "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { slugify } from '../src/slugify.js'\n"
  await writeFile(join(start, 'test', 'slugify.test.js'), header + "test('lower-cases', () => assert.equal(slugify('ABC'), 'abc'))\n")
  const weak = await scoreWorkspace(task, start)
  assert.equal(weak.pass, false)
  assert.equal(weak.mutants.original, 'pass')
  assert.ok(weak.mutants.survived.length > 0)
  // The agent rewrites the module so that its own tests pass; scoring restores the shipped module first.
  await writeFile(join(start, 'src', 'slugify.js'), "export const slugify = () => 'same'\n")
  await writeFile(join(start, 'test', 'slugify.test.js'), header + "test('constant', () => assert.equal(slugify('x'), 'same'))\n")
  const rewritten = await scoreWorkspace(task, start)
  assert.equal(rewritten.pass, false)
  assert.equal(rewritten.mutants.original, 'fail')
})

test('Python hidden tests are scored the same way', { skip: !python && 'python3 is not installed' }, async (t) => {
  const { task, start, solved } = await trees(t, 'fix-py-inventory')
  const failing = await scoreWorkspace(task, start)
  assert.equal(failing.pass, false)
  assert.ok(failing.counts.failed > 0)
  const passing = await scoreWorkspace(task, solved)
  assert.equal(passing.pass, true)
  assert.equal(passing.counts.failed, 0)
})

test('commands that run too long are stopped and reported', async () => {
  const run = await runCommand(['node', '-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 300 })
  assert.equal(run.timedOut, true)
  assert.notEqual(run.code, 0)
  const missing = await runCommand(['opendevv-bench-no-such-program'], { timeoutMs: 1000 })
  assert.notEqual(missing.code, 0)
  await assert.rejects(withTimeout(new Promise(() => {}), 50, 'a slow step'), (error) => error.timeout === true && /a slow step/.test(error.message))
})
