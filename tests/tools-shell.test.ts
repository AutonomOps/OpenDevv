import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { WHOLE_OUTPUT, commandOutput, preview } from '../packages/harness/src/tools/shell'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'

/** Restore the global window after the test, however many engines it opened. */
function useWindow(t: any) {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
}

async function nativeEngine(bridge: Record<string, any>) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false } },
    ws, emit: () => {}, approve: async () => 'yes',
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
  const run = (name: string, input: Record<string, unknown>) =>
    engine.runTool('builder', engine.tools('write').find((entry: any) => entry.name === name)!, input) as Promise<string>
  return { run }
}

const file = '/tmp/opendevv-scratch-AbC123/run-1.txt'

test('output up to the limit comes back whole, in the format it always had', () => {
  const out = 'o'.repeat(WHOLE_OUTPUT - 10), err = 'e'.repeat(10)
  assert.equal(commandOutput({ code: 0, stdout: out, stderr: err }), `exit 0\n${out}\n[stderr]\n${err}`)
  assert.equal(commandOutput({ code: 2, stdout: '', stderr: 'bad\n' }), 'exit 2\n\n[stderr]\nbad\n')
})

test('longer output keeps its start and end and names the file that holds all of it', () => {
  const out = 'S'.repeat(4000) + 'm'.repeat(50000) + 'E'.repeat(8000)
  const err = 'a'.repeat(1500) + 'x'.repeat(100) + 'z'.repeat(4500)
  const text = commandOutput({ code: 1, stdout: out, stderr: err, spill: file })
  assert.equal(
    text,
    `exit 1\n${'S'.repeat(4000)}\n[… 50000 characters not shown …]\n${'E'.repeat(8000)}` +
      `\n[stderr]\n${'a'.repeat(1500)}\n[… 100 characters not shown …]\n${'z'.repeat(4500)}` +
      `\n[The whole output is saved in ${file}. Read parts of it with run_command, for example sed -n '200,400p' or grep -n, instead of running the command again.]`,
  )
  // A host that saved nothing still gets the preview, which says how much it left out.
  const older = commandOutput({ code: 0, stdout: out, stderr: '' })
  assert.match(older, /^exit 0\nS{4000}\n\[… 50000 characters not shown …\]\nE{8000}$/)
  // Output the host saved because of its byte size may still fit; it comes back whole with the note.
  assert.equal(commandOutput({ code: 0, stdout: '€'.repeat(20), stderr: '', spill: file }).split('\n')[1], '€'.repeat(20))
  assert.equal(preview('abcdef', 2, 2), 'ab\n[… 2 characters not shown …]\nef')
  assert.match(commandOutput({ code: 124, stdout: 'x', stderr: '', timedOut: true, spill: file }), /out of time.*\n\[The whole output is saved/s)
})

test('run_command and job_read name the scratch file the host saved', async t => {
  useWindow(t)
  const big = 'line\n'.repeat(8000)
  const reads = [
    { id: 'job-1', command: 'npm run dev', running: true, killed: false, code: null, signal: null, bytes: 90000, started: 1, ended: null, offset: 0, next: 90000, omitted: 58000, output: 'head…tail', spill: '/tmp/s/job-1.txt' },
    { id: 'job-1', command: 'npm run dev', running: true, killed: false, code: null, signal: null, bytes: 90010, started: 1, ended: null, offset: 90000, next: 90010, omitted: 0, output: 'new lines', spill: '/tmp/s/job-1.txt' },
  ]
  const { run } = await nativeEngine({
    async exec() { return { code: 0, stdout: big, stderr: '', spill: file } },
    async jobStart() { return { id: 'job-1', command: 'npm run dev', running: true, killed: false, code: null, signal: null, bytes: 0, started: 1, ended: null } },
    async jobRead() { return reads.shift() },
    async jobKill() { return true },
  })
  const text = await run('run_command', { command: 'cat big.log' })
  assert.ok(text.startsWith('exit 0\nline\n'))
  assert.ok(text.endsWith(`[The whole output is saved in ${file}. Read parts of it with run_command, for example sed -n '200,400p' or grep -n, instead of running the command again.]`))
  assert.ok(text.length < 13000)
  await run('run_command', { command: 'npm run dev', background: true })
  assert.match(await run('job_read', { id: 'job-1' }), /\[next offset 90000 · 58000 bytes not shown\]\n\[The whole output is saved in \/tmp\/s\/job-1\.txt\./)
  // A read that leaves nothing out does not repeat the note.
  assert.equal(await run('job_read', { id: 'job-1', offset: 90000 }), 'job-1 · running · 90010 bytes of output\nnew lines\n[next offset 90010]')
})
