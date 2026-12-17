import assert from 'node:assert/strict'
import test from 'node:test'
import { lineStatus, POLL_MS, READ_LIMIT, Terminal, terminalBlock } from '../packages/renderer/src/app/terminal'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { Store } from '../packages/renderer/src/store/Store'

// The workbench Terminal runs each command as a background job of the desktop app or the companion. A fake bridge
// stands in for runtime/host: jobStart waits for the operator, jobRead returns the output past a byte offset, jobKill
// stops the job. A manual clock drives the polling, so every read is counted.

type Job = { out: string; running: boolean; killed: boolean; code: number | null; signal: string | null }

function fakeBridge({ jobs = true } = {}) {
  const calls: any[][] = []
  const table = new Map<string, Job>()
  let serial = 0
  // open prompts by request id, newest last
  const prompts = new Map<string, (ok: boolean) => void>()
  // knobs: cancels that miss (the start has not reached the host), reads that fail, reads held open
  const knobs = { cancelMisses: 0, failReads: 0, failWith: 'The local companion is unavailable.', hold: false }
  const held: (() => void)[] = []
  const info = (id: string) => {
    const j = table.get(id)!
    return { id, command: '', running: j.running, killed: j.killed, code: j.code, signal: j.signal, bytes: j.out.length, started: 0, ended: null }
  }
  const bridge: any = {
    isElectron: true, platform: 'darwin',
    exec: async () => { throw new Error('the terminal must not use one-shot exec') },
    cancel: async (id: string) => {
      calls.push(['cancel', id])
      if (knobs.cancelMisses > 0) { knobs.cancelMisses--; return false }
      const answer = prompts.get(id)
      answer?.(false)
      return !!answer
    },
  }
  if (jobs) Object.assign(bridge, {
    jobStart: (root: string, command: string, requestId: string) => {
      calls.push(['jobStart', root, command, requestId])
      return new Promise((resolve, reject) => {
        prompts.set(requestId, (ok) => {
          prompts.delete(requestId)
          if (!ok) return reject(new Error('The operator declined this request.'))
          const id = 'job-' + ++serial
          table.set(id, { out: '', running: true, killed: false, code: null, signal: null })
          resolve(info(id))
        })
      })
    },
    jobRead: async (id: string, offset = 0, limit?: number) => {
      calls.push(['jobRead', id, offset, limit])
      if (knobs.hold) await new Promise<void>((resolve) => held.push(resolve))
      if (knobs.failReads > 0) { knobs.failReads--; throw new Error(knobs.failWith) }
      const j = table.get(id)
      if (!j) throw new Error('Unknown background job.')
      // like the host: one stretch in order, at most `limit` bytes
      const stop = limit ? Math.min(j.out.length, offset + limit) : j.out.length
      return { ...info(id), offset, next: stop, omitted: 0, output: j.out.slice(offset, stop) }
    },
    jobKill: async (id: string) => {
      calls.push(['jobKill', id])
      const j = table.get(id)
      if (!j?.running) return false
      Object.assign(j, { running: false, killed: true, signal: 'SIGTERM' })
      return true
    },
  })
  return {
    bridge, calls, table, knobs,
    approve: (ok = true) => [...prompts.values()].at(-1)!(ok),
    answer: (id: string, ok: boolean) => prompts.get(id)!(ok),
    asking: () => prompts.size > 0,
    release: () => held.splice(0).forEach((go) => go()),
    print: (id: string, text: string) => { table.get(id)!.out += text },
    exit: (id: string, code: number) => Object.assign(table.get(id)!, { running: false, code }),
    reads: () => calls.filter((c) => c[0] === 'jobRead').map((c) => c[2]),
    count: (name: string) => calls.filter((c) => c[0] === name).length,
  }
}

function manualClock() {
  const timers = new Map<number, { run: () => void; ms: number }>()
  let n = 0
  return {
    set(run: () => void, ms: number) { timers.set(++n, { run, ms }); return n },
    clear(handle: unknown) { timers.delete(handle as number) },
    pending: () => [...timers.values()].map((t) => t.ms),
    /** Fires every planned read and waits for the reads to settle. */
    async tick() {
      const due = [...timers.values()]
      timers.clear()
      for (const t of due) t.run()
      await settle()
    },
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))
/** Every withdrawal Stop or close tries misses: the operator answers the prompt before it is withdrawn. */
const WITHDRAW_ALL = 99

function setup({ jobs = true, visible = true } = {}) {
  const host = fakeBridge({ jobs })
  const clock = manualClock()
  const project: any = Object.freeze({ bridge: host.bridge, root: '/work/app' })
  const page = new EventTarget()
  const seen = { visible, project, notes: [] as string[], ended: 0, renders: 0 }
  let id = 0
  const term = new Terminal({
    project: () => seen.project,
    visible: () => seen.visible,
    changed: () => { seen.renders++ },
    notify: (text) => { seen.notes.push(text) },
    ended: () => { seen.ended++ },
  }, clock, () => 'req-0000000' + ++id, page)
  return { term, host, clock, seen, project, page }
}

test('a command streams its output by offset while it runs, then shows its exit code', async () => {
  const { term, host, clock, seen } = setup()
  const running = term.run('  npm test  ')
  const line = term.state.lines[0]
  assert.equal(lineStatus(line), 'Waiting for approval…')
  // the host asks the operator with the folder, the command and the line's request id
  assert.deepEqual(host.calls[0], ['jobStart', '/work/app', 'npm test', line.id])
  host.approve()
  await running
  assert.equal(line.state, 'running')
  assert.deepEqual(clock.pending(), [0], 'the first read follows the start at once')
  host.print('job-1', 'one\n')
  await clock.tick()
  assert.equal(line.out, 'one\n')
  assert.deepEqual(clock.pending(), [POLL_MS])
  host.print('job-1', 'two\n')
  await clock.tick()
  assert.equal(line.out, 'one\ntwo\n')
  host.print('job-1', 'done\n')
  host.exit('job-1', 0)
  await clock.tick()
  assert.deepEqual(host.reads(), [0, 4, 8], 'each read starts where the previous one ended')
  assert.equal(line.out, 'one\ntwo\ndone\n')
  assert.equal(line.state, 'done')
  assert.equal(lineStatus(line), 'Exit 0')
  assert.deepEqual(clock.pending(), [], 'reads stop once the job exits')
  assert.equal(seen.ended, 1, 'the store rescans the folder once')
  assert.equal(term.active, undefined)
  assert.ok(!host.calls.some((c) => c[0] === 'exec'))
})

test('a failing command shows its exit code, and a declined one says it did not run', async () => {
  const { term, host, clock } = setup()
  const first = term.run('false')
  host.approve()
  await first
  host.exit('job-1', 2)
  await clock.tick()
  assert.equal(lineStatus(term.state.lines[0]), 'Exit 2')
  const second = term.run('rm -rf build')
  host.approve(false)
  await second
  const line = term.state.lines[1]
  assert.equal(line.state, 'failed')
  assert.equal(lineStatus(line), 'Not run')
  assert.equal(line.out, 'The command was not approved.')
  assert.deepEqual(clock.pending(), [])
})

test('Stop ends a running job and its last output and status are still read', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm run dev')
  host.approve()
  await run
  host.print('job-1', 'listening\n')
  await clock.tick()
  term.stop()
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-1'])
  assert.equal(lineStatus(term.state.lines[0]), 'Stopping…')
  await clock.tick()
  const line = term.state.lines[0]
  assert.equal(line.state, 'stopped')
  assert.equal(lineStatus(line), 'Stopped')
  assert.equal(line.out, 'listening\n')
  assert.deepEqual(clock.pending(), [])
})

test('Stop while the prompt is open withdraws it; a prompt answered after Stop starts no lasting job', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm install')
  const line = term.state.lines[0]
  term.stop()
  assert.deepEqual(host.calls.at(-1), ['cancel', line.id])
  await run
  assert.equal(line.state, 'stopped')
  assert.equal(line.out, '')
  assert.ok(!host.calls.some((c) => c[0] === 'jobKill'))
  // the host had already started the job when the withdrawal arrived
  const late = setup()
  const second = late.term.run('npm install')
  late.host.knobs.cancelMisses = WITHDRAW_ALL
  late.term.stop()
  await settle()
  assert.ok(late.host.asking())
  late.host.approve()
  await second
  assert.deepEqual(late.host.calls.filter((c) => c[0] === 'jobKill'), [['jobKill', 'job-1']])
  await late.clock.tick()
  assert.equal(late.term.state.lines[0].state, 'stopped')
  assert.deepEqual(clock.pending(), [])
})

test('Up and Down recall earlier commands and bring back the typed draft', async () => {
  const { term, host, clock } = setup()
  for (const cmd of ['ls', 'pwd', 'pwd']) {
    const run = term.run(cmd)
    host.approve()
    await run
    host.exit('job-' + term.state.lines.length, 0)
    await clock.tick()
  }
  assert.deepEqual(term.state.history, ['ls', 'pwd'], 'a repeat in a row is kept once')
  term.edit('git st')
  assert.equal(term.recall(1), false, 'Down with nothing recalled keeps the caret move')
  assert.equal(term.recall(-1), true)
  assert.equal(term.state.draft, 'pwd')
  term.recall(-1)
  assert.equal(term.state.draft, 'ls')
  assert.equal(term.recall(-1), false, 'the oldest command is the top')
  term.recall(1)
  assert.equal(term.state.draft, 'pwd')
  term.recall(1)
  assert.equal(term.state.draft, 'git st', 'past the newest command the draft returns')
  term.recall(-1)
  term.edit('pwd -P')
  assert.equal(term.state.recall, -1, 'editing ends the browsing')
  // Clear empties the screen but keeps the history
  term.clear()
  assert.deepEqual(term.state.lines, [])
  assert.deepEqual(term.state.history, ['ls', 'pwd'])
})

test('reads stop while the tab is hidden and resume from the last offset when it shows again', async () => {
  const { term, host, clock, seen } = setup()
  const run = term.run('npm run watch')
  host.approve()
  await run
  host.print('job-1', 'a\n')
  await clock.tick()
  seen.visible = false
  host.print('job-1', 'b\n')
  await clock.tick()
  assert.deepEqual(host.reads(), [0], 'no read while hidden')
  assert.deepEqual(clock.pending(), [], 'and none planned')
  term.resume()
  assert.deepEqual(clock.pending(), [], 'resume does nothing while still hidden')
  seen.visible = true
  term.resume()
  term.resume()
  assert.deepEqual(clock.pending(), [0], 'one read, however often the view renders')
  await clock.tick()
  assert.deepEqual(host.reads(), [0, 2])
  assert.equal(term.state.lines[0].out, 'a\nb\n')
  // hidden again: the planned read finds the tab hidden and plans no other
  seen.visible = false
  await clock.tick()
  assert.deepEqual(host.reads(), [0, 2])
  assert.deepEqual(clock.pending(), [])
  // a command started while the tab is hidden waits for the tab before its first read
  const later = setup({ visible: false })
  const run2 = later.term.run('npm run build')
  later.host.approve()
  await run2
  assert.equal(later.term.state.lines[0].state, 'running')
  assert.deepEqual(later.clock.pending(), [])
  later.seen.visible = true
  later.term.resume()
  await later.clock.tick()
  assert.deepEqual(later.host.reads(), [0])
})

test('closing the workspace stops the running command and the open prompt', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm run dev')
  host.approve()
  await run
  term.close()
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-1'])
  assert.equal(term.state.lines[0].state, 'stopped')
  assert.deepEqual(clock.pending(), [], 'no read is left planned')
  // a prompt still open: withdrawn, and a job that starts anyway is stopped at once
  const asking = setup()
  const second = asking.term.run('npm run dev')
  asking.host.knobs.cancelMisses = WITHDRAW_ALL
  asking.term.close()
  assert.deepEqual(asking.host.calls.at(-1), ['cancel', asking.term.state.lines[0].id])
  asking.host.approve()
  await second
  assert.deepEqual(asking.host.calls.at(-1), ['jobKill', 'job-1'])
  assert.equal(asking.term.state.lines[0].state, 'stopped')
  // the withdrawal planned while the start was out is dropped once the host answered
  const cancels = asking.host.count('cancel')
  await asking.clock.tick()
  assert.equal(asking.host.count('cancel'), cancels)
  assert.deepEqual(asking.clock.pending(), [])
})

test('a workspace switch seen by a paused read also stops the command', async () => {
  const { term, host, clock, seen } = setup()
  const run = term.run('npm run dev')
  host.approve()
  await run
  seen.project = Object.freeze({ bridge: host.bridge, root: '/work/other' })
  await clock.tick()
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-1'])
  assert.deepEqual(host.reads(), [])
})

test('Clear keeps a running command; one command runs at a time', async () => {
  const { term, host, clock, seen } = setup()
  const first = term.run('ls')
  host.approve()
  await first
  host.exit('job-1', 0)
  await clock.tick()
  const run = term.run('npm run dev')
  assert.deepEqual(seen.notes, [], 'the first command ended before the second')
  host.approve()
  await run
  await term.run('pwd')
  assert.deepEqual(seen.notes, ['A command is still running. Stop it first.'])
  term.clear()
  assert.deepEqual(term.state.lines.map((l) => l.cmd), ['npm run dev'])
})

test('the browser-only host says the terminal needs the desktop app or the companion', async () => {
  assert.match(terminalBlock(null, undefined), /^The terminal needs the desktop app or the companion\./)
  const { project } = setup()
  assert.match(terminalBlock({ isElectron: false }, undefined), /^Open a project folder in the desktop app or through the companion/)
  assert.equal(terminalBlock(project.bridge, project), '')
  // a host released before background jobs cannot stream commands: nothing runs, not even one-shot exec
  const old = setup({ jobs: false })
  assert.match(terminalBlock(old.project.bridge, old.project), /^Update the desktop app or the companion/)
  await old.term.run('ls')
  assert.deepEqual(old.seen.notes, ['Update the desktop app or the companion to run commands here.'])
  assert.deepEqual(old.host.calls, [])
  assert.deepEqual(old.term.state.lines, [])
})

test('the store reads only while the Terminal tab is open, and a workspace switch stops its command', async () => {
  const { host } = setup()
  const store: any = Object.assign(Object.create(OpenDevvStore.prototype), {
    eui: { page: 'code', dock: 'terminal' }, ui: {}, changed() {}, notify() {},
  })
  const before = { id: 'one' }
  store.ws = before
  const terminal = store.terminal()
  assert.equal(store.terminal(), terminal, 'one terminal per window')
  assert.equal((terminal as any).host.visible(), true)
  store.eui.dock = 'files'
  assert.equal((terminal as any).host.visible(), false)
  store.eui.dock = 'terminal'
  store.eui.page = 'home'
  assert.equal((terminal as any).host.visible(), false)
  // a command that started in the old workspace is stopped when another one opens
  ;(terminal as any).owner = { bridge: host.bridge, root: '/work/app' }
  terminal.state.lines = [{ id: 'req-1', cmd: 'npm run dev', out: '', state: 'running', code: null, signal: null, job: 'job-9', next: 0, stopping: false }]
  const original = Store.prototype.useWorkspace
  Store.prototype.useWorkspace = async function (this: any, ws: any) { this.ws = ws }
  try {
    store.disposed = true // skip the graph and folder-access wiring after the switch
    await store.useWorkspace({ id: 'two' })
  } finally {
    Store.prototype.useWorkspace = original
  }
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-9'])
  assert.equal(terminal.state.lines[0].state, 'stopped')
})

test('review 1: more output than one read holds, written between two polls, is read in order without a gap', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm run build')
  host.approve()
  await run
  await clock.tick()
  const burst = Array.from({ length: 30000 }, (_, i) => 'line ' + i).join('\n') + '\n'
  assert.ok(burst.length > 300 * 1024)
  host.print('job-1', burst)
  host.exit('job-1', 0)
  await clock.tick()
  const line = term.state.lines[0]
  assert.equal(line.out, burst, 'every byte, in order')
  assert.deepEqual(host.reads(), [0, 0, READ_LIMIT], 'the second read follows at once, from where the first stopped')
  assert.ok(host.calls.filter((c) => c[0] === 'jobRead').every((c) => c[3] === READ_LIMIT))
  assert.equal(lineStatus(line), 'Exit 0')
})

test('review 2: reads that keep failing stop the job, unless the host no longer knows it', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm run dev')
  host.approve()
  await run
  host.knobs.failReads = 3
  await clock.tick()
  await clock.tick()
  assert.equal(term.state.lines[0].state, 'running', 'a miss or two is retried')
  await clock.tick()
  const line = term.state.lines[0]
  assert.equal(line.state, 'failed')
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-1'], 'no job runs on out of sight')
  assert.equal(lineStatus(line), 'Stopped · output unavailable')
  assert.match(line.out, /\[The local companion is unavailable\.\]$/)
  assert.deepEqual(clock.pending(), [])
  const gone = setup()
  const second = gone.term.run('npm run dev')
  gone.host.approve()
  await second
  gone.host.table.delete('job-1')
  await gone.clock.tick()
  assert.equal(lineStatus(gone.term.state.lines[0]), 'Output unavailable')
  assert.equal(gone.host.count('jobKill'), 0)
})

test('review 3: leaving or reloading the page stops the command; close removes the listener', async () => {
  const { term, host, page } = setup()
  const run = term.run('npm run dev')
  page.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(host.calls.at(-1), ['cancel', term.state.lines[0].id], 'an open prompt is withdrawn')
  await run
  const second = term.run('npm run dev')
  host.approve()
  await second
  page.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(host.calls.at(-1), ['jobKill', 'job-1'])
  term.close()
  const calls = host.calls.length
  page.dispatchEvent(new Event('pagehide'))
  assert.equal(host.calls.length, calls)
})

test('review 4: a late "no" for a closed command leaves the next command running and read', async () => {
  const { term, host, clock } = setup()
  host.knobs.cancelMisses = WITHDRAW_ALL
  const first = term.run('npm run dev')
  const old = term.state.lines[0]
  term.close()
  const second = term.run('npm test')
  host.answer(term.state.lines[1].id, true)
  await second
  host.answer(old.id, false)
  await first
  assert.equal(old.state, 'stopped')
  host.print('job-1', 'ok\n')
  await clock.tick()
  assert.equal(term.state.lines[1].out, 'ok\n', 'the new command still has its owner and is read')
})

test('review 5: a read still out when the workspace closes does not hold up the next command', async () => {
  const { term, host, clock } = setup()
  const first = term.run('npm run dev')
  host.approve()
  await first
  host.knobs.hold = true
  await clock.tick()
  term.close()
  host.knobs.hold = false
  const second = term.run('npm test')
  host.approve()
  await second
  host.print('job-2', 'two\n')
  await clock.tick()
  assert.equal(term.state.lines[1].out, 'two\n')
  host.release()
  await settle()
  assert.equal(term.state.lines[0].state, 'stopped')
  assert.equal(term.state.lines[1].out, 'two\n')
})

test('review 6: Stop retries the withdrawal while the start has not reached the host', async () => {
  const { term, host, clock } = setup()
  const run = term.run('npm install')
  host.knobs.cancelMisses = 2
  term.stop()
  await settle()
  await clock.tick()
  await clock.tick()
  await run
  assert.equal(host.count('cancel'), 3)
  assert.equal(term.state.lines[0].state, 'stopped')
  assert.ok(!host.asking())
  assert.equal(host.count('jobKill'), 0)
})

test('against the real host: the operator sees each command, output streams in, Stop ends it', { skip: process.platform === 'win32' }, async (t) => {
  const { mkdtemp, realpath, rm } = await import('node:fs/promises')
  const os = await import('node:os')
  const path = await import('node:path')
  const { createHost } = await import('../packages/runtime/host/index.mjs')
  const { createBridge } = await import('../packages/runtime/host/bridge')
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-terminal-')))
  const prompts: any[] = []
  const host = createHost({
    pickFolder: async () => root,
    confirm: async (title: string, details: any) => { prompts.push({ title, details }); return true },
    home: path.join(root, '.home'),
  })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const bridge: any = createBridge((method: any, ...args: any[]) => host.invoke(method, args), process.platform, true)
  const project: any = Object.freeze({ bridge, root: await bridge.pickFolder() })
  const seen: string[] = []
  const term = new Terminal({
    project: () => project,
    visible: () => true,
    changed: () => { const l = term.state.lines.at(-1); if (l) seen.push(l.state + ':' + l.out) },
    notify: () => {},
  }, { set: (run) => setTimeout(run, 20), clear: (h) => clearTimeout(h as any) })
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 10))
    assert.ok(check(), 'timed out')
  }
  await term.run("printf 'one\\n'; sleep 0.4; printf 'two\\n'; exit 3")
  const line = term.state.lines[0]
  assert.equal(prompts[0].details.command, "printf 'one\\n'; sleep 0.4; printf 'two\\n'; exit 3")
  assert.equal(prompts[0].details.cwd, root)
  assert.equal(prompts[0].details.request, line.id.slice(0, 8), 'the prompt names the line it answers')
  await until(() => line.state === 'done')
  assert.ok(seen.includes('running:one\n'), 'the first line showed while the command still ran')
  assert.equal(line.out, 'one\ntwo\n')
  assert.equal(lineStatus(line), 'Exit 3')
  // about 349 KB at once, more than one read returns: read in order, nothing marked as not shown
  await term.run('sleep 0.2; seq 1 60000')
  const burst = term.state.lines[1]
  await until(() => burst.state === 'done')
  assert.equal(burst.out, Array.from({ length: 60000 }, (_, i) => i + 1).join('\n') + '\n')
  await term.run('sleep 30')
  const sleeper = term.state.lines[2]
  await until(() => sleeper.state === 'running')
  term.stop()
  await until(() => sleeper.state === 'stopped')
  assert.equal(prompts.length, 3, 'each command was approved on its own')
})
