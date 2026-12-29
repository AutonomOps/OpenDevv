import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { planAblations } from '../tools/bench/lib/ablations.mjs'
import { runCell } from '../tools/bench/lib/agent.mjs'
import { installGlobals } from '../tools/bench/lib/prepare.mjs'
import { loadTasks } from '../tools/bench/lib/tasks.mjs'

const ENDPOINT = 'http://127.0.0.1:11434/v1'
const support = { verify: { supported: false, reason: 'not yet' }, profile: { supported: false, reason: 'not yet' } }
const rung = (id) => planAblations(support, [id])[0]

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason ?? new Error('aborted'))
    }, { once: true })
  })

/** A model that answers with the given tool calls in order, then finishes. Every reply reports 100 + 10 tokens. */
function scriptedModel(calls, { delayMs = 0 } = {}) {
  const requests = []
  let next = 0
  const fetchImpl = async (url, init = {}) => {
    const body = JSON.parse(init.body)
    requests.push(body)
    if (delayMs) await wait(delayMs, init.signal)
    if (!body.tools) {
      const brief = { title: 'Fix paging', goal: 'Correct page offsets', enhanced: 'Make page 1 the first page.', acceptance: ['page 1 is first'], stack: 'node', risks: [], keywords: ['paginate'] }
      return Response.json({ choices: [{ message: { role: 'assistant', content: JSON.stringify(brief) } }], usage: { prompt_tokens: 50, completion_tokens: 20 } })
    }
    const call = calls[next++]
    const message = call
      ? { role: 'assistant', content: '', tool_calls: [{ id: `call-${next}`, type: 'function', function: { name: call[0], arguments: JSON.stringify(call[1]) } }] }
      : { role: 'assistant', content: 'Fixed the page offset and the page count.\nSTATUS: DONE' }
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 100, completion_tokens: 10 } })
  }
  return { fetchImpl, requests }
}

const fix = [
  ['read_file', { path: 'src/paginate.js' }],
  ['edit_file', { path: 'src/paginate.js', old_string: 'Math.floor(totalItems / size) + 1', new_string: 'Math.ceil(totalItems / size)' }],
  ['edit_file', { path: 'src/paginate.js', old_string: 'const start = page * size;', new_string: 'const start = (page - 1) * size;' }],
  ['run_command', { command: 'npm test' }],
  ['run_command', { command: 'curl https://example.com' }],
]

async function setup(t) {
  const original = globalThis.window
  t.after(() => {
    if (original) globalThis.window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
  await installGlobals()
  const sandboxRoot = await mkdtemp(join(tmpdir(), 'opendevv-bench-cell-'))
  t.after(() => rm(sandboxRoot, { recursive: true, force: true }))
  const [task] = await loadTasks(undefined, { ids: ['fix-js-paginate'] })
  return { task, sandboxRoot }
}

test('a cell runs the engine through the host in a sandbox and scores the result', async (t) => {
  const { task, sandboxRoot } = await setup(t)
  const model = scriptedModel(fix)
  const logFile = join(sandboxRoot, 'logs', 'cell.jsonl')
  const record = await runCell({
    task, model: 'scripted', seed: 3, rung: rung('tools'), support, logFile,
    options: { endpoint: ENDPOINT, fetchImpl: model.fetchImpl, sandboxRoot },
  })
  assert.equal(record.status, 'completed', record.error)
  assert.equal(record.pass, true)
  assert.deepEqual(record.hidden.counts, { total: 6, passed: 6, failed: 0 })
  assert.deepEqual(record.changed.map((c) => c.path), ['src/paginate.js'])
  assert.equal(record.toolCalls.total, 5)
  assert.equal(record.toolCalls.rejected, 1)
  assert.equal(record.toolCalls.byName.edit_file, 2)
  assert.equal(record.operator.denied, 1)
  assert.match(record.operator.deniedSamples[0].reason, /network access/)
  assert.equal(record.requests.count, model.requests.length)
  assert.equal(record.tokens.in, 100 * model.requests.length)
  assert.ok(model.requests.every((body) => body.seed === 3))
  assert.equal(record.settings.enh.gates, false)
  assert.equal(record.summary, 'Fixed the page offset and the page count.')
  assert.equal(await readdir(sandboxRoot).then((names) => names.filter((n) => n.startsWith('fix-js-paginate-')).length), 0)
  assert.match(await readFile(join(task.repoDir, 'src', 'paginate.js'), 'utf8'), /Math\.floor/)
  assert.match(await readFile(logFile, 'utf8'), /"type":"tool"/)
})

test('the Lite rung runs verify with the small-model profile, loops back on a failure and keeps the lesson', async (t) => {
  const { task, sandboxRoot } = await setup(t)
  const all = { verify: { supported: true }, profile: { supported: true }, lite: { supported: true } }
  // Round one leaves a typo that the visible tests catch; the fix round repairs it. null ends a round.
  const model = scriptedModel([
    ['read_file', { path: 'src/paginate.js' }],
    ['edit_file', { path: 'src/paginate.js', old_string: 'Math.floor(totalItems / size) + 1', new_string: 'Math.ceil(totalItems / size)' }],
    ['edit_file', { path: 'src/paginate.js', old_string: 'const start = page * size;', new_string: 'const start = (page - 1) * siz;' }],
    null,
    ['edit_file', { path: 'src/paginate.js', old_string: '(page - 1) * siz;', new_string: '(page - 1) * size;' }],
  ])
  const record = await runCell({
    task, model: 'scripted', seed: 2, rung: planAblations(all, ['+lite'])[0], support: all,
    options: { endpoint: ENDPOINT, fetchImpl: model.fetchImpl, sandboxRoot },
  })
  assert.equal(record.status, 'completed', record.error)
  assert.equal(record.strategy, 'lite')
  assert.deepEqual(
    [record.settings.verify, record.settings.verifyRounds, record.settings.smallModel, record.settings.readLineNumbers],
    [true, 2, 'on', true],
  )
  assert.deepEqual(record.engine, { smallModel: true, verify: { command: 'npm run test', source: 'package.json' } })
  assert.equal(record.verdict, 'PASS')
  assert.equal(record.pass, true)
  assert.equal(record.nodes.verify, 'done', JSON.stringify(record.nodes))
  assert.equal(record.lessons.length, 1)
  assert.equal(record.lessons[0].kind, 'lesson')
  assert.match(record.lessons[0].text, /^`npm run test` failed with ".+"\. Fix: /)
  // The model saw the failure: the fix round's request carries the verify digest.
  assert.ok(model.requests.some((body) => JSON.stringify(body.messages).includes('siz is not defined')))
})

test('preparation adds the brief, the graph lookup, skills and the working method on the later rungs', async (t) => {
  const { task, sandboxRoot } = await setup(t)
  const model = scriptedModel(fix)
  const record = await runCell({
    task, model: 'scripted', seed: 1, rung: rung('+method'), support,
    options: { endpoint: ENDPOINT, fetchImpl: model.fetchImpl, sandboxRoot },
  })
  assert.equal(record.status, 'completed', record.error)
  assert.equal(record.pass, true)
  assert.equal(record.steps.prepare.enhance.fallback, false)
  assert.deepEqual(record.tokens.enhance, { in: 50, out: 20 })
  assert.ok(record.steps.prepare.graph.files > 0, JSON.stringify(record.steps.prepare.graph))
  assert.ok(Array.isArray(record.steps.prepare.skills.picked))
  assert.equal(record.steps.prepare.method.picked, 'debug')
  assert.ok(model.requests.some((body) => body.tools && JSON.stringify(body.messages).includes('## Working method: Systematic debugging')))
  assert.ok(model.requests.find((body) => body.tools)?.tools.length > 0)
})

test('a run that outlives its timeout is stopped, scored and recorded as a timeout', async (t) => {
  const { task, sandboxRoot } = await setup(t)
  const model = scriptedModel(fix, { delayMs: 2500 })
  const record = await runCell({
    task: { ...task, timeout: 1 }, model: 'scripted', seed: 1, rung: rung('tools'), support,
    options: { endpoint: ENDPOINT, fetchImpl: model.fetchImpl, sandboxRoot },
  })
  assert.equal(record.status, 'timeout')
  assert.equal(record.pass, false)
  assert.equal(record.hidden.pass, false)
  assert.ok(record.wallMs < 30_000)
})

test('an interrupted cell is marked so that it is not stored', async (t) => {
  const { task, sandboxRoot } = await setup(t)
  const stop = new AbortController()
  const model = scriptedModel(fix, { delayMs: 50 })
  const fetchImpl = async (url, init) => {
    stop.abort()
    return model.fetchImpl(url, init)
  }
  const record = await runCell({
    task, model: 'scripted', seed: 1, rung: rung('tools'), support, signal: stop.signal,
    options: { endpoint: ENDPOINT, fetchImpl, sandboxRoot },
  })
  assert.equal(record.status, 'interrupted')
  assert.equal(record.pass, false)
})
