import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, mkdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHost } from './index.mjs'

// These commands use POSIX sh features. Windows hosts run cmd.exe instead.
const posix = { skip: process.platform === 'win32' }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function setup(t, options = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-jobs-')))
  const project = path.join(root, 'workspace')
  await mkdir(project)
  const seen = []
  const host = createHost({
    pickFolder: async () => project,
    confirm: async (title, details) => { seen.push({ title, details }); return true },
    home: path.join(root, 'home'),
    ...options,
  })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  return { token: await call('pickFolder'), call, host, project, seen }
}

async function until(check) {
  for (let i = 0; i < 400; i++) {
    if (await check()) return
    await wait(25)
  }
  throw new Error('The condition was not met in time.')
}

async function settle(call, id) {
  let job
  await until(async () => !(job = await call('jobRead', id, 0)).running)
  return job
}

const size = file => stat(file).then(info => info.size, () => 0)

test('a background job asks once, then reads by offset until it exits', posix, async t => {
  const { token, call, project, seen } = await setup(t)
  const command = 'printf one; sleep 0.2; printf two >&2; exit 3'
  const job = await call('jobStart', token, command, '3f9a1c2e-0000-4000-8000-000000000000')
  assert.deepEqual([job.id, job.running, job.code], ['job-1', true, null])
  assert.deepEqual(seen, [{ title: 'Start this background command?', details: { cwd: project, command, request: '3f9a1c2e' } }])
  const done = await settle(call, job.id)
  assert.deepEqual([done.code, done.killed, done.output, done.next, done.omitted], [3, false, 'onetwo', 6, 0])
  assert.equal(typeof done.ended, 'number')
  assert.equal((await call('jobRead', job.id, 3)).output, 'two')
  const after = await call('jobRead', job.id, done.next)
  assert.deepEqual([after.output, after.offset, after.next], ['', 6, 6])
  assert.deepEqual((await call('jobList')).map(entry => [entry.id, entry.running, entry.code]), [['job-1', false, 3]])
  await assert.rejects(call('jobRead', job.id, -1), /offset/)
  await assert.rejects(call('jobRead', job.id, 1.5), /offset/)
  await assert.rejects(call('jobRead', 'job-9'), /Unknown/)
  // Reading and listing never ask the operator.
  assert.equal(seen.length, 1)
})

test('a declined or cancelled start leaves no job behind', async t => {
  const declined = await setup(t, { confirm: async () => false })
  await assert.rejects(declined.call('jobStart', declined.token, 'echo no'), /declined/)
  await assert.rejects(declined.call('jobStart', declined.token, 'echo \x1bhidden'), /readable/)
  assert.deepEqual(await declined.call('jobList'), [])

  const asked = Promise.withResolvers()
  const decision = Promise.withResolvers()
  const { token, call, project } = await setup(t, { confirm: async () => { asked.resolve(); return decision.promise } })
  const pending = call('jobStart', token, 'echo late > late.txt', 'start')
  await asked.promise
  assert.equal(await call('cancel', 'start'), true)
  decision.resolve(true)
  await assert.rejects(pending, /abort/i)
  assert.deepEqual(await call('jobList'), [])
  await wait(100)
  await assert.rejects(stat(path.join(project, 'late.txt')), { code: 'ENOENT' })
})

test('a command prompt lists the package.json scripts it runs, read from the folder, hooks included', async t => {
  const seen = []
  const { call, token, project } = await setup(t, { confirm: async (title, details) => { seen.push(details); return false } })
  const scripts = { pretest: 'node plant.js', test: 'npm run unit', unit: 'jest', posttest: 'node report.js', lint: 'eslint .' }
  await writeFile(path.join(project, 'package.json'), JSON.stringify({ scripts }))
  await assert.rejects(call('jobStart', token, 'npm test'), /declined/)
  await assert.rejects(call('exec', token, 'pnpm run lint && echo done'), /declined/)
  await assert.rejects(call('jobStart', token, 'echo plain'), /declined/)
  assert.deepEqual(seen[0].scripts, { pretest: 'node plant.js', test: 'npm run unit', posttest: 'node report.js', unit: 'jest' })
  assert.deepEqual(seen[1].scripts, { lint: 'eslint .' })
  assert.equal('scripts' in seen[2], false)
})

test('running jobs are capped and the oldest finished jobs are forgotten', posix, async t => {
  const { token, call, seen } = await setup(t, { limits: { jobs: 1, kept: 2 } })
  const first = await call('jobStart', token, 'sleep 60')
  // A start that cannot run is refused before the operator is asked.
  await assert.rejects(call('jobStart', token, 'echo second'), /Too many/)
  assert.equal(seen.length, 1)
  assert.equal(await call('jobKill', first.id), true)
  await settle(call, first.id)
  const second = await call('jobStart', token, 'echo second')
  await settle(call, second.id)
  const third = await call('jobStart', token, 'echo third')
  await settle(call, third.id)
  assert.deepEqual((await call('jobList')).map(job => job.id), [second.id, third.id])
  await assert.rejects(call('jobRead', first.id), /Unknown/)
})

test('output keeps its head and newest tail, and one read is bounded', posix, async t => {
  const kept = await setup(t, { limits: { head: 8, tail: 16 } })
  const job = await kept.call('jobStart', kept.token, "printf 'HEADHEAD%0100dTAILTAILTAILTAIL' 0")
  const done = await settle(kept.call, job.id)
  assert.equal(done.bytes, 124)
  assert.equal(done.output, 'HEADHEAD\n[… 100 bytes not shown …]\nTAILTAILTAILTAIL')
  assert.deepEqual([done.omitted, done.next], [100, 124])
  const middle = await kept.call('jobRead', job.id, 50)
  assert.equal(middle.output, '\n[… 58 bytes not shown …]\nTAILTAILTAILTAIL')
  assert.deepEqual([middle.offset, middle.omitted, middle.next], [50, 58, 124])

  const bounded = await setup(t, { limits: { chunk: 8 } })
  const long = await bounded.call('jobStart', bounded.token, "printf '0123456789abcdefghijklmnopqrstuvwxyzABCD'")
  const read = await settle(bounded.call, long.id)
  assert.equal(read.output, '0123\n[… 32 bytes not shown …]\nABCD')
  assert.deepEqual([read.omitted, read.next], [32, 40])
  assert.equal((await bounded.call('jobRead', long.id, 34)).output, 'yzABCD')
})

test('a read with a limit returns one stretch in order and skips only bytes the host dropped', posix, async t => {
  const { token, call } = await setup(t, { limits: { chunk: 8 } })
  const job = await call('jobStart', token, "printf '0123456789abcdefghijklmnopqrstuvwxyzABCD'")
  await settle(call, job.id)
  const parts = []
  for (let next = 0, reads = 0; next < 40 && reads < 10; reads++) {
    const r = await call('jobRead', job.id, next, 16)
    assert.equal(r.omitted, 0)
    parts.push(r.output)
    next = r.next
  }
  assert.deepEqual(parts, ['0123456789abcdef', 'ghijklmnopqrstuv', 'wxyzABCD'], 'no byte is left out between reads')
  // Bytes the host no longer keeps are marked once and do not use up the limit.
  const kept = await setup(t, { limits: { head: 8, tail: 16 } })
  const big = await kept.call('jobStart', kept.token, "printf 'HEADHEAD%0100dTAILTAILTAILTAIL' 0")
  await settle(kept.call, big.id)
  const head = await kept.call('jobRead', big.id, 0, 8)
  assert.deepEqual([head.output, head.next, head.omitted], ['HEADHEAD', 8, 0])
  const gap = await kept.call('jobRead', big.id, 8, 8)
  assert.deepEqual([gap.output, gap.next, gap.omitted], ['\n[… 100 bytes not shown …]\nTAILTAIL', 116, 100])
  // A limit never cuts a character in two: the next read starts with it.
  const text = await setup(t)
  const euro = await text.call('jobStart', text.token, "printf 'ab\\342\\202\\254c'")
  await settle(text.call, euro.id)
  const cut = await text.call('jobRead', euro.id, 0, 4)
  assert.deepEqual([cut.output, cut.next], ['ab', 2])
  assert.equal((await text.call('jobRead', euro.id, 2, 4)).output, '€c')
  await assert.rejects(text.call('jobRead', euro.id, 0, 0), /Provide a read limit of one byte or more/)
})

test('a character split between the kept head and the tail stays whole', posix, async t => {
  const { token, call } = await setup(t, { limits: { head: 4, tail: 16 } })
  const job = await call('jobStart', token, "printf 'abc\\342\\202\\254d'")
  assert.equal((await settle(call, job.id)).output, 'abc€d')
})

test('a character that is still being written is held back until it is complete', posix, async t => {
  const { token, call } = await setup(t)
  const job = await call('jobStart', token, "printf 'a\\342\\202'; sleep 0.4; printf '\\254b'")
  await until(async () => (await call('jobRead', job.id, 0)).bytes === 3)
  const partial = await call('jobRead', job.id, 0)
  if (partial.running) assert.deepEqual([partial.output, partial.next], ['a', 1])
  await settle(call, job.id)
  assert.equal((await call('jobRead', job.id, 1)).output, '€b')
})

test('kill stops the whole process group and keeps the output readable', posix, async t => {
  const { token, call, project } = await setup(t)
  const ticks = path.join(project, 'ticks.txt')
  const job = await call('jobStart', token, '(while :; do echo tick >> ticks.txt; sleep 0.05; done) & echo started; wait')
  await until(async () => (await call('jobRead', job.id, 0)).output === 'started\n' && await size(ticks) > 0)
  assert.equal(await call('jobKill', job.id), true)
  assert.equal(await call('jobKill', job.id), true)
  const done = await settle(call, job.id)
  assert.deepEqual([done.running, done.killed, done.output], [false, true, 'started\n'])
  assert.equal(await call('jobKill', job.id), false)
  await assert.rejects(call('jobKill', 'job-404'), /Unknown/)
  const before = await size(ticks)
  await wait(250)
  assert.equal(await size(ticks), before)
})

test('closing the host kills its background jobs', posix, async t => {
  const { token, call, host, project } = await setup(t)
  const ticks = path.join(project, 'ticks.txt')
  await call('jobStart', token, '(while :; do echo tick >> ticks.txt; sleep 0.05; done) & wait')
  await until(async () => await size(ticks) > 0)
  host.close()
  await assert.rejects(call('jobList'), /abort/i)
  await wait(100)
  const before = await size(ticks)
  await wait(250)
  assert.equal(await size(ticks), before)
})

test('a command that runs out of time returns its output so far', posix, async t => {
  const { token, call } = await setup(t, { limits: { timeout: 400 } })
  const result = await call('exec', token, 'echo before; echo oops >&2; sleep 5; echo after')
  assert.deepEqual(result, { code: 124, stdout: 'before\n', stderr: 'oops\n', timedOut: true })
})

test('host prompts name the request only for well-formed request IDs', async t => {
  const { token, call, project, seen } = await setup(t)
  const command = 'echo reference'
  await call('exec', token, command, 'abcdef12-3456')
  await call('exec', token, command, 'short')
  await call('exec', token, command, 'has spaces in it')
  assert.deepEqual(seen.map(entry => entry.details), [
    { cwd: project, command, request: 'abcdef12' },
    { cwd: project, command },
    { cwd: project, command },
  ])
  assert.ok(seen.every(entry => entry.title === 'Run this shell command once?'))
})

test('background jobs receive the same stripped environment as exec', posix, async t => {
  const { token, call } = await setup(t)
  const original = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'opendevv-private-canary'
  try {
    const job = await call('jobStart', token, 'env')
    const done = await settle(call, job.id)
    assert.equal(done.code, 0)
    assert.match(done.output, /PATH=/)
    assert.doesNotMatch(done.output, /opendevv-private-canary/)
  } finally {
    if (original == null) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = original
  }
})
