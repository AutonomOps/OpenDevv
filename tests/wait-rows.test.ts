/**
 * tests/wait-rows.test.ts
 *
 * The row a rate-limit pause adds to the stream (renderer/src/store/events.ts): one row per stretch of waiting, which
 * becomes a "Waited Ns" note when the agent moves on, the run ends or is left behind, the user stops it, the store is
 * disposed or the workspace changes, and which loads from storage as a note. No lane span runs past the run's end.
 * classic/blocks.ts renders both kinds as they are.
 */
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../packages/harness/src/Engine'
import { Store } from '../packages/renderer/src/store/Store'
import { blockView } from '../packages/renderer/src/classic/blocks'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { Workspace } from '../packages/workspaces/src/Workspace'

const reason = 'Rate limited by the model API'
const waitEvent = (agent: string, seconds: number) => ({ type: 'wait', agent, seconds, reason, at: Date.now() })
const freshRun = () => ({ id: 'run', t1: null as number | null, lanes: {} as Record<string, any>, graph: { nodes: [] }, usage: {} })

/** The store's event reducer alone: no workspace, storage or engine. */
function bareStore() {
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  return store
}

/** Real run and workspace methods with storage in memory, as in tests/workspace-lifecycle.test.ts. */
function liveStore(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const records = new Map<string, unknown>()
  setKvBackend({
    async get(k) { return structuredClone(records.get(k)) },
    async set(k, v) { records.set(k, structuredClone(v)) },
  })
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {} } })
  t.after(() => {
    setKvBackend(null)
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const workspace = new Workspace({ name: 'school', kind: 'cloud', source: {} })
  const store: Store = Object.assign(Object.create(Store.prototype), {
    ui: {}, preview: {}, frameRef: {}, ws: workspace, queue: [], workspaces: [], mcp: [], approvals: {},
    mode: 'ask', strategy: 'solo', settings: { provider: 'builtin', model: 'test' },
    changed() {}, onChange() {}, autoscroll() {}, notify() {},
  })
  store.sessions = [store.makeSession()]
  store.activeId = store.session.id
  return { store, workspace, records }
}

test('a wait row stays one row while the agent waits, and becomes a note when it moves on or the run ends', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const store = bareStore()
  const s: any = { run: freshRun(), blocks: [], trace: [] }
  const wait = (agent: string, seconds: number) => store.onEvent(s, waitEvent(agent, seconds))
  wait('builder', 28)
  t.mock.timers.tick(28_000)
  wait('builder', 30)
  assert.deepEqual(s.blocks.map((b: any) => [b.type, b.seconds]), [['wait', 30]])
  wait('evaluator', 60)
  t.mock.timers.tick(31_000)
  // The builder's next event (the model answered) ends its row; the evaluator still waits.
  store.onEvent(s, { type: 'text', agent: 'builder', text: 'Building the app.', interim: true })
  assert.deepEqual(s.blocks.map((b: any) => b.type), ['note', 'wait', 'text'])
  assert.equal(s.blocks[0].text, `Waited 58s · ${reason}`)
  // The run ends (done, failed or stopped) 31 s into the evaluator's minute, as store/runs.ts ends it.
  s.run.t1 = Date.now()
  store.endRunState(s.run)
  assert.equal(s.blocks[1].text, `Waited 31s · ${reason}`)
  const view: any = blockView({ ui: { expanded: {} } }, s, s.blocks[1])
  assert.equal(view.isNote, true)
  assert.equal(view.isWait, false)
  assert.equal(view.text, `Waited 31s · ${reason}`)
  // The Gantt lane of the cut wait ends with the run, not at the minute it asked for.
  assert.deepEqual(s.run.lanes.evaluator.spans.map((sp: any) => [sp.start, sp.end]), [[28_000, 59_000]])
  assert.deepEqual(s.run.lanes.builder.spans.map((sp: any) => sp.end), [28_000, 58_000])
})

test('stop and dispose end an open wait row at once', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { removeEventListener() {} } })
  t.after(() => (prior ? Object.defineProperty(globalThis, 'window', prior) : Reflect.deleteProperty(globalThis, 'window')))
  for (const exit of ['stop', 'dispose'] as const) {
    const store = bareStore()
    let saves = 0
    Object.assign(store, { queue: [], ui: {}, preview: {}, approvals: {}, saveSessions() { saves++ } })
    const s: any = { run: freshRun(), blocks: [], trace: [] }
    store.sessions = [s]
    store.onEvent(s, waitEvent('builder', 30))
    t.mock.timers.tick(12_000)
    store[exit]()
    assert.equal(s.blocks[0].type, 'note', exit)
    assert.equal(s.blocks[0].text, `Waited 12s · ${reason}`)
    assert.equal(saves, 1)
  }
})

test('a run left behind (the store was disposed while it ran) ends its wait rows and lanes', async t => {
  const { store } = liveStore(t)
  t.mock.method(Engine.prototype, 'run', async function (this: Engine) {
    this.emit({ type: 'wait', agent: 'builder', seconds: 30, reason })
    // The later events of this run are dropped from here on.
    store.disposed = true
    return { text: 'Done' }
  })
  await store.submit('Build a school management app')
  const rows = store.session.blocks.filter((b: any) => b.reason === reason)
  assert.deepEqual(rows.map((b: any) => b.type), ['note'])
  assert.match(rows[0].text, /^Waited \d+s · Rate limited by the model API$/)
  const [span] = store.session.run.lanes.builder.spans
  assert.ok(span.end <= Date.now() && span.end - span.start < 30_000)
})

test('switching workspace saves the transcript without an open wait row, and saved wait rows load as notes', async t => {
  const { store, workspace, records } = liveStore(t)
  const s: any = store.session
  s.run = freshRun()
  store.onEvent(s, waitEvent('builder', 30))
  const next = new Workspace({ name: 'library', kind: 'cloud', source: {} })
  const now = Date.now()
  const saved: any = store.makeSession('saved during a pause')
  saved.blocks.push(
    // Over before the save; saved mid-wait (the app reloaded during the pause); saved by an older build (no start).
    { type: 'wait', agent: 'builder', reason, seconds: 30, from: now - 90_000, until: now - 60_000 },
    { type: 'wait', agent: 'evaluator', reason, seconds: 60, from: now - 10_000, until: now + 50_000 },
    { type: 'wait', agent: 'planner', reason, seconds: 45, until: now - 5_000 },
  )
  records.set('sessions:' + next.id, [saved])
  await store.useWorkspace(next)
  const left = (records.get('sessions:' + workspace.id) as any[])[0]
  assert.deepEqual(left.blocks.map((b: any) => b.type), ['note'])
  assert.equal(store.ws, next)
  assert.deepEqual(store.session.blocks.map((b: any) => b.text), [`Waited 30s · ${reason}`, `Waited 10s · ${reason}`, `Waited 45s · ${reason}`])
  for (const b of store.session.blocks) assert.equal((blockView({ ui: { expanded: {} } }, store.session, b) as any).isNote, true)
})
