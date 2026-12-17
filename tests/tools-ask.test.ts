import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { Store } from '../packages/renderer/src/store/Store'
import { Workspace } from '../packages/workspaces/src/Workspace'

/** An engine whose approve callback answers with `answer` and records each request. */
function setup(answer: unknown = 'yes', settings: Record<string, unknown> = { askUser: true }) {
  const requests: any[] = []
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: { scan: async () => [] } })
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', ...settings },
    ws, emit: (e: any) => events.push(e),
    approve: async (request: any) => { requests.push(request); return typeof answer === 'function' ? answer(request) : answer },
  })
  const ask = (input: Record<string, unknown>, access = 'write') =>
    engine.runTool('builder', engine.tools(access).find((t: any) => t.name === 'ask_user')!, input) as Promise<string>
  return { engine, requests, events, ask }
}

const names = (engine: Engine, access = 'write') => engine.tools(access).map((t: any) => t.name)

test('ask_user is offered only where the page can show its card, in every tool set', () => {
  const { engine } = setup()
  assert.ok(names(engine).includes('ask_user'))
  assert.ok(names(engine, 'read').includes('ask_user'))
  assert.notEqual(engine.tools().find((t: any) => t.name === 'ask_user')!.readOnly, true, 'one question at a time')
  for (const settings of [{}, { askUser: 'true' }]) assert.equal(names(setup('yes', settings).engine).includes('ask_user'), false)
})

test('the answer reaches the model, and the request carries the question and clean options', async () => {
  const { requests, events, ask } = setup({ answer: '  SQLite, with WAL  ' })
  const options = [' SQLite ', 'Postgres', 'SQLite', '', 'a\n b', 'x'.repeat(200), 'c', 'd', 'e', 'f']
  assert.equal(await ask({ question: ' Which database? ', options }), 'The user answered: SQLite, with WAL')
  assert.deepEqual(requests, [{
    agent: 'builder', tool: 'ask_user', kind: 'question', question: 'Which database?',
    options: ['SQLite', 'Postgres', 'a b', 'x'.repeat(120), 'c', 'd'],
  }])
  const waits = events.filter(e => e.type === 'node-wait').map(e => e.on)
  assert.deepEqual(waits, [true, false])
  assert.equal(events.at(-1).state, 'done')
})

test('a skipped question, or one answered without text, lets the agent go on', async () => {
  for (const answer of ['no', 'yes', { answer: '   ' }]) {
    assert.match(await setup(answer).ask({ question: 'Proceed?' }), /^The user skipped the question/)
  }
  await assert.rejects(setup().ask({ question: '  ' }), /Provide the question/)
})

test('asking works in plan and auto mode, where approvals behave as before', async () => {
  for (const mode of ['plan', 'auto']) {
    const { engine, requests, ask } = setup({ answer: 'Yes' })
    engine.mode = mode
    assert.equal(await ask({ question: 'Keep the old API?' }, mode === 'plan' ? 'read' : 'write'), 'The user answered: Yes')
    assert.equal(requests.length, 1)
    if (mode === 'plan') await assert.rejects(engine.gate('builder', { tool: 'write_file', path: 'a' }), /Plan mode is read-only/)
    else await engine.gate('builder', { tool: 'write_file', path: 'a' })
    assert.equal(requests.length, 1, 'auto mode applies edits without asking')
  }
  const { engine } = setup('all')
  engine.mode = 'ask'
  await engine.gate('builder', { tool: 'write_file', path: 'a' })
  assert.equal(engine.approveAll, true)
  await assert.rejects(setup('no').engine.gate('builder', { tool: 'edit_file', path: 'a' }), /rejected this change/)
})

test('stopping the run while a question waits ends the call', async () => {
  const { engine, ask, events } = setup(() => new Promise(() => {}))
  const pending = ask({ question: 'Which port?' })
  await new Promise(resolve => setTimeout(resolve, 10))
  engine.stop()
  await assert.rejects(pending, (e: any) => e.aborted === true)
  assert.deepEqual(events.filter(e => e.type === 'node-wait').map(e => e.on), [true, false])
})

test('the store keeps the question and the answer on the approval block', async () => {
  const store: Store = Object.create(Store.prototype)
  Object.assign(store, { approvals: {}, ui: { hold: null }, activeId: 's1' })
  const notes: string[] = []
  store.changed = () => {}
  store.trace = () => {}
  store.notify = (text: string) => { notes.push(text) }
  store.push = (s: any, b: any) => { s.blocks.push(b); return b }
  const session = { id: 's1', blocks: [] as any[] }
  Object.defineProperty(store, 'session', { get: () => session })
  const asked = store.requestApproval(session, { agent: 'builder', tool: 'ask_user', kind: 'question', question: 'Which?', options: ['A', 'B'] })
  const block = session.blocks[0]
  assert.deepEqual(block.req, {
    tool: 'ask_user', path: undefined, before: undefined, after: undefined, command: undefined, label: undefined,
    kind: 'question', question: 'Which?', options: ['A', 'B'],
  })
  store.answer(block.id, { answer: 'B' })
  assert.deepEqual(await asked, { answer: 'B' })
  assert.deepEqual([block.state, block.answer], ['approved', 'B'])

  const approval = store.requestApproval(session, { agent: 'builder', tool: 'delete_file', path: 'a.ts' })
  assert.equal('kind' in session.blocks[1].req, false, 'other approvals keep their shape')
  store.answer(session.blocks[1].id, 'no')
  assert.equal(await approval, 'no')
  assert.equal(session.blocks[1].answer, undefined)

  store.requestApproval({ id: 's2', blocks: [] }, { agent: 'builder', tool: 'ask_user', kind: 'question', question: 'Other?' })
  assert.deepEqual(notes, ['A run in another session has a question for you'])
})

test('the OpenDevv page offers ask_user; the OpenDevv-v0 pages do not', t => {
  const storage = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
  }
  const saved = Object.fromEntries(['localStorage', 'sessionStorage', 'window', 'document', 'location'].map(k => [k, (globalThis as any)[k]]))
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) Reflect.deleteProperty(globalThis, k)
      else (globalThis as any)[k] = v
    }
  })
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(),
    window: Object.assign(new EventTarget(), { innerWidth: 1280 }),
    document: { documentElement: { setAttribute() {} } },
    location: new URL('https://app.example/'),
  })
  const app = new OpenDevvStore({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  assert.equal(app.runSettings().askUser, true)
  assert.equal((Store.prototype as any).runSettings, undefined)
})
