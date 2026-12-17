import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { loadTasks } from '../tools/bench/lib/tasks.mjs'
import { validateTask } from '../tools/bench/lib/validate.mjs'

const python = spawnSync('python3', ['--version']).status === 0

// Every task must stay sound: the hidden check fails on the starting repo, passes with the reference solution, and
// the visible tests pass both times. Slow machines get twice the declared timeouts.
test('every benchmark task fails at the start and passes with its reference solution', { concurrency: 4 }, async (t) => {
  const tasks = await loadTasks()
  await Promise.all(
    tasks.map((task) =>
      t.test(task.id, { skip: task.language === 'py' && !python && 'python3 is not installed' }, async () => {
        const result = await validateTask(task, { scale: 2 })
        assert.deepEqual(result.problems, [], JSON.stringify({ start: result.start, solution: result.solution }, null, 2))
      }),
    ),
  )
})
