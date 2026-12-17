import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { AskCode } from '../packages/ask-code/src/controller'
import { KEYS } from '../packages/extras/src/ai'
import { CodeGraph } from '../packages/graph/src/indexer'
import { ensureKnowledge } from '../packages/graph/src/knowledge'
import { memoryEntries } from '../packages/graph/src/memory'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { Workspace } from '../packages/workspaces/src/Workspace'

function storage() {
  const entries = new Map<string, string>()
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem(key: string, value: string) { entries.set(key, value) },
    removeItem(key: string) { entries.delete(key) },
  }
}

beforeEach(t => {
  const win = new EventTarget()
  Object.assign(globalThis, {
    window: Object.assign(win, { parent: win }),
    location: new URL('https://app.example/'),
    localStorage: storage(), sessionStorage: storage(),
    fetch: () => assert.fail('Unexpected network request'),
  })
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => setKvBackend(null))
})

async function project(id: string, name = 'loadProfile') {
  const files: Record<string, string> = {
    'profile.ts': 'export function ' + name + '() { return 1 }',
    'header.ts': "import { " + name + " } from './profile'\nexport function header() { return " + name + "() }",
  }
  const ws = new Workspace({
    id, name: 'site', kind: 'local',
    source: {
      scan: async () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
      load: async (path: string) => files[path],
    },
  })
  await ws.scan()
  const graph = new CodeGraph(id, ws.name, ws.kind)
  await graph.index(ws)
  await ensureKnowledge(graph, path => ws.read(path))
  return { ws, graph }
}

async function open() {
  const initial = await project('first')
  const notes: string[] = []
  const store = {
    ...initial, session: {}, disposed: false,
    graphNow() { return this.graph },
    changed() {},
    notify(note: string) { notes.push(note) },
  }
  const ask = new AskCode(store)
  ask.scroll = () => {}
  ask.sync()
  function switchTo(next: typeof initial) {
    Object.assign(store, next, { session: {} })
    ask.workspaceChanged()
  }
  return { ask, store, notes, switchTo, ...initial }
}

async function preview(ask: AskCode) {
  const symbol = [...ask.g!.nodes.values()].find(node => node.name === 'loadProfile')!
  ask.pick(symbol.id)
  ask.renameOpen()
  ask.ren.to = 'readProfile'
  await ask.renamePreview()
  assert.ok(ask.ren.plan?.ok, ask.ren.note)
  assert.equal(ask.ren.plan.files.length, 2)
}

// Deliberately ignore abort. A provider may still return a chunk after Stop.
function stream() {
  const requests: ReturnType<typeof Promise.withResolvers<Response>>[] = []
  localStorage.setItem(KEYS.openDevv, JSON.stringify({
    provider: 'custom', models: { custom: 'small' }, bases: { custom: 'https://inference.example/v1' },
  }))
  globalThis.fetch = async () => {
    const request = Promise.withResolvers<Response>()
    requests.push(request)
    return request.promise
  }
  return async (index: number) => {
    await new Promise(resolve => setImmediate(resolve))
    assert.ok(requests[index], 'expected the provider to receive the question')
    return (content: string) => requests[index].resolve(new Response(
      'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n',
    ))
  }
}

test('switching a hidden Ask Code tab aborts the old stream without changing the next answer or memory', { timeout: 3000 }, async () => {
  const { ask, switchTo } = await open()
  const next = await project('second')
  const reply = stream()
  const first = ask.send('Where is loadProfile?')
  const finishFirst = await reply(0)
  const signal = ask.abort!.signal
  ask.input = 'private draft'
  ask.correction = 'private feedback'
  ask.present.source = { repo: 'first' }
  switchTo(next)
  assert.ok(signal.aborted)
  assert.equal(ask.input, '')
  assert.equal(ask.correction, '')
  assert.equal(ask.present.source, null)
  assert.deepEqual(ask.msgs, [])
  const second = ask.send('Who calls loadProfile?')
  const finishSecond = await reply(1)
  await first
  finishFirst('old answer')
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(ask.busy)
  assert.equal(ask.msgs[1].text, '')
  finishSecond('header.ts:2 calls it.')
  await second
  assert.equal(ask.msgs[1].text, 'header.ts:2 calls it.')
  assert.equal(ask.load('first')[1].error, 'Stopped.')
  assert.deepEqual(memoryEntries('first'), [])
  assert.deepEqual(memoryEntries('second').map(x => x.q), ['Who calls loadProfile?'])
})

test('a question after indexing was cancelled says so and how to index again', async () => {
  const { ask, ws, graph, notes } = await open()
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(graph.index(ws, stop.signal), { name: 'AbortError' })
  assert.equal(graph.status, 'cancelled')
  await ask.send('Where is loadProfile?')
  assert.deepEqual(ask.msgs, [])
  assert.equal(notes.length, 1)
  assert.match(notes[0], /^Indexing was cancelled/)
  assert.match(notes[0], /open the graph from the header or choose Re-index in Settings/)
  assert.doesNotMatch(notes[0], /wait for indexing/)
})

test('clearing a conversation cancels a pending answer and keeps it out of storage', { timeout: 3000 }, async () => {
  const { ask } = await open()
  const reply = stream()
  const answer = ask.send('Find loadProfile')
  const finish = await reply(0)
  ask.newChat()
  await answer
  finish('late reply')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ask.busy, false)
  assert.deepEqual(ask.msgs, [])
  assert.deepEqual(ask.load('first'), [])
  assert.deepEqual(memoryEntries('first'), [])
})

test('late results for a changed revision and provider errors cannot teach repository memory', { timeout: 3000 }, async () => {
  const { ask, ws } = await open()
  const reply = stream()
  const answer = ask.send('Find loadProfile')
  const finish = await reply(0)
  await ws.write('profile.ts', 'export function newer() {}')
  finish('old answer')
  await answer
  assert.equal(ask.msgs[1].error, 'Stopped.')
  localStorage.removeItem(KEYS.openDevv)
  await ask.send('Find newer')
  assert.ok(ask.msgs[3].error)
  assert.deepEqual(memoryEntries('first'), [])
})

test('a valid rename moves the node selection and undo restores exactly the original files', async () => {
  const { ask, ws, graph } = await open()
  await preview(ask)
  await ask.renameApply()
  assert.equal(graph.nodes.get(ask.sel!)?.name, 'readProfile')
  assert.equal(ws.changes().length, 2)
  await ask.renameUndo()
  assert.deepEqual(ws.changes(), [])
  assert.equal(ask.lastRename, null)
})

for (const scenario of ['switch', 'reconnect', 'session', 'revision']) {
  test('rename undo expires on ' + scenario + ' even with identical file paths and contents', async () => {
    const { ask, store, ws, switchTo } = await open()
    await preview(ask)
    await ask.renameApply()
    assert.ok(ask.lastRename)
    if (scenario === 'switch' || scenario === 'reconnect') {
      switchTo(await project(scenario === 'switch' ? 'other' : 'first', 'readProfile'))
    } else if (scenario === 'session') {
      store.session = {}
      ask.sync()
    } else await ws.write('other.ts', 'export const version = 2')
    await ask.renameUndo()
    assert.equal(ask.lastRename, null)
    assert.match(await store.ws.read('profile.ts'), /readProfile/)
    assert.match(await ws.read('profile.ts'), /readProfile/)
  })
}

test('a changed revision invalidates a prepared rename before any write', async () => {
  const { ask, ws } = await open()
  await preview(ask)
  await ws.write('other.ts', 'export const version = 2')
  await ask.renameApply()
  assert.equal(ask.ren.plan, null)
  assert.deepEqual(ws.changes().map(change => change.path), ['other.ts'])
})

test('a switch while the rename checks its inputs prevents every forward write', async t => {
  const { ask, store, ws, switchTo, notes } = await open()
  const next = await project('second')
  await preview(ask)
  const gate = Promise.withResolvers<void>()
  const read = ws.read.bind(ws)
  t.mock.method(ws, 'read', async (path: string) => { await gate.promise; return read(path) })
  const pending = ask.renameApply()
  switchTo(next)
  gate.resolve()
  await pending
  assert.deepEqual(ws.changes(), [])
  assert.deepEqual(store.ws.changes(), [])
  assert.deepEqual(notes, [])
  assert.equal(ask.ren.busy, false)
})

test('a switch between writes compensates the original file without touching the replacement', async t => {
  const { ask, store, ws, switchTo, notes } = await open()
  const next = await project('second')
  await preview(ask)
  const write = ws.write.bind(ws)
  const writes: string[] = []
  t.mock.method(ws, 'write', async (path: string, value: string) => {
    writes.push(path)
    await write(path, value)
    if (writes.length === 1) switchTo(next)
  })
  await ask.renameApply()
  assert.equal(writes.length, 2)
  assert.equal(writes[0], writes[1])
  assert.deepEqual(ws.changes(), [])
  assert.deepEqual(store.ws.changes(), [])
  assert.deepEqual(notes, [])
  assert.equal(ask.lastRename, null)
})

test('a switch during graph refresh cannot publish undo or a transcript in the new session', async t => {
  const { ask, graph, switchTo, notes } = await open()
  const next = await project('second')
  await preview(ask)
  t.mock.method(graph, 'refresh', async () => { switchTo(next) })
  await ask.renameApply()
  assert.equal(ask.lastRename, null)
  assert.equal(ask.sel, null)
  assert.deepEqual(ask.msgs, [])
  assert.deepEqual(notes, [])
})
