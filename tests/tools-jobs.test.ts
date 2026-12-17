import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'
import { stopJobs } from '../packages/harness/src/tools/jobs'

const job = { id: 'job-1', command: 'npm run dev', running: true, killed: false, code: null, signal: null, bytes: 12, started: 1, ended: null }

/** Restore the global window after the test, however many engines it opened. */
function useWindow(t: any) {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
}

async function nativeEngine(bridge: Record<string, any>, answer = 'yes') {
  const approvals: any[] = []
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false } },
    ws, emit: (e: any) => events.push(e), approve: async (request: any) => { approvals.push(request); return answer as any },
  })
  engine.native = {
    isElectron: false,
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '1'.repeat(64) },
    async scan() { return [] },
    async cancel() { return true },
    ...bridge,
  } as any
  Object.assign(globalThis, { window: { opendevvNative: engine.native } })
  engine.ws = await openLocalFolder()
  const tool = (name: string) => engine.tools('write').find((entry: any) => entry.name === name)!
  return { engine, approvals, events, tool }
}

test('run_command keeps its output format and returns partial output on timeout', async t => {
  useWindow(t)
  const replies = [
    { code: 0, stdout: 'ok\n', stderr: '' },
    { code: 2, stdout: '', stderr: 'bad\n' },
    { code: 124, stdout: 'partial\n', stderr: '', timedOut: true },
  ]
  const { engine, tool } = await nativeEngine({ async exec() { return replies.shift() } })
  const shell = tool('run_command')
  assert.equal(await engine.runTool('builder', shell, { command: 'echo ok' }), 'exit 0\nok\n')
  assert.equal(await engine.runTool('builder', shell, { command: 'false' }), 'exit 2\n\n[stderr]\nbad\n')
  assert.equal(
    await engine.runTool('builder', shell, { command: 'sleep 999' }),
    'exit timeout\npartial\n\n[The command ran out of time and was stopped. Start long-running commands with background: true.]',
  )
})

test('the approval card names the host request in the companion and the desktop app alike', async t => {
  useWindow(t)
  const ids: string[] = []
  const exec = async (_root: string, _command: string, id: string) => { ids.push(id); return { code: 0, stdout: '', stderr: '' } }
  const companion = await nativeEngine({ exec })
  await companion.engine.runTool('builder', companion.tool('run_command'), { command: 'ls' })
  assert.equal(companion.approvals.length, 1)
  assert.deepEqual(
    [companion.approvals[0].tool, companion.approvals[0].command, companion.approvals[0].label],
    ['run_command', 'ls', 'Request ' + ids[0].slice(0, 8)],
  )

  // The desktop app keeps the card too: the host's own dialog cannot be trusted from the page, and the card keeps the
  // request visible in the run.
  const desktop = await nativeEngine({ exec, isElectron: true })
  await desktop.engine.runTool('builder', desktop.tool('run_command'), { command: 'ls' })
  assert.deepEqual(desktop.approvals.map((a: any) => a.label), ['Request ' + ids[1].slice(0, 8)])
  assert.equal(ids.length, 2)
  desktop.engine.mode = 'plan'
  await assert.rejects(desktop.engine.runTool('builder', desktop.tool('run_command'), { command: 'ls' }), /Plan mode/)
  assert.equal(ids.length, 2)
})

test('a no from the host prompt is reported like a no from the card', async t => {
  useWindow(t)
  const { engine, events, tool } = await nativeEngine({
    isElectron: true,
    async exec() { throw new Error("Error invoking remote method 'opendevv:invoke': Error: The operator declined this request.") },
  })
  await assert.rejects(
    engine.runTool('builder', tool('run_command'), { command: 'rm -rf build' }),
    (e: any) => e.rejected === true && /rejected/.test(e.message),
  )
  assert.equal(events.filter(e => e.type === 'tool').at(-1).state, 'rejected')
})

test('background commands start a job that only its starter can read or stop', async t => {
  useWindow(t)
  const calls: unknown[][] = []
  const bridge = {
    async exec() { throw new Error('exec must not run') },
    async jobStart(...args: unknown[]) { calls.push(['start', ...args]); return job },
    async jobRead(...args: unknown[]) { calls.push(['read', ...args]); return { ...job, offset: 5, next: 12, omitted: 0, output: 'listening\n' } },
    async jobKill(...args: unknown[]) { calls.push(['kill', ...args]); return true },
  }
  const { engine, approvals, tool } = await nativeEngine(bridge)
  const read = tool('job_read')
  const kill = tool('job_kill')
  assert.equal((read as any).readOnly, true)
  assert.equal((kill as any).readOnly, undefined)
  await assert.rejects(engine.runTool('builder', read, { id: 'job-1' }), /not started any background jobs/)

  const started = await engine.runTool('builder', tool('run_command'), { command: 'npm run dev', background: true })
  assert.match(started, /^Started job-1 in the background: npm run dev\nRead its output with job_read/)
  assert.deepEqual(calls[0].slice(0, 3), ['start', 'grant/project', 'npm run dev'])
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].label, 'Request ' + String(calls[0][3]).slice(0, 8))

  assert.equal(
    await engine.runTool('builder', read, { id: 'job-1', offset: '5' }),
    'job-1 · running · 12 bytes of output\nlistening\n\n[next offset 12]',
  )
  assert.deepEqual(calls[1], ['read', 'job-1', 5])
  await assert.rejects(engine.runTool('builder', read, { id: 'job-2' }), /Unknown job "job-2"\. Jobs you started: job-1\./)
  assert.match(await engine.runTool('builder', kill, { id: 'job-1' }), /^Stopping job-1\./)
  assert.deepEqual(calls[2], ['kill', 'job-1'])

  // Another engine in the same window cannot touch the job.
  const other = await nativeEngine(bridge)
  await assert.rejects(other.engine.runTool('builder', other.tool('job_kill'), { id: 'job-1' }), /not started any background jobs/)
  assert.equal(calls.length, 3)
})

test('a stop that arrives while a background job starts kills that job', async t => {
  useWindow(t)
  const killed: string[] = []
  let current: any
  const { engine, tool } = await nativeEngine({
    async jobStart() { current.stop(); return { ...job, id: 'job-7' } },
    async jobRead() { throw new Error('jobRead must not run') },
    async jobKill(id: string) { killed.push(id); return true },
  })
  current = engine
  await assert.rejects(engine.runTool('builder', tool('run_command'), { command: 'sleep 9', background: true }), /stopped/)
  assert.deepEqual(killed, ['job-7'])
})

test('hosts without background jobs keep run_command and offer no job tools', async t => {
  useWindow(t)
  const { engine, tool } = await nativeEngine({ async exec() { return { code: 0, stdout: '', stderr: '' } } })
  assert.equal(tool('job_read'), undefined)
  assert.equal(tool('job_kill'), undefined)
  await assert.rejects(
    engine.runTool('builder', tool('run_command'), { command: 'npm run dev', background: true }),
    /cannot run background commands/,
  )
})

test('a run stops the background jobs it started when it ends', async t => {
  useWindow(t)
  const killed: string[] = []
  const { engine, tool } = await nativeEngine({
    exec: async () => ({ code: 0, stdout: '', stderr: '' }),
    jobStart: async (_root: string, command: string) => ({ id: 'job-7', command, running: true, killed: false, code: null, signal: null, bytes: 0, started: 0, ended: null }),
    jobRead: async () => { throw new Error('unused') },
    jobKill: async (id: string) => { killed.push(id); return true },
  })
  assert.match(await engine.runTool('builder', tool('run_command'), { command: 'npm run dev', background: true }), /Started job-7.*stopped when this run ends/s)
  stopJobs(engine)
  assert.deepEqual(killed, ['job-7'])
})
