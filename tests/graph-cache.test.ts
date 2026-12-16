import assert from 'node:assert/strict'
import test from 'node:test'
import { CodeGraph, dropGraph, ensureGraph, graphFor, watchWorkspace } from '../packages/graph/src/indexer'
import { graphStoreMethods, gxDefault } from '../packages/renderer/src/app/graphStore'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { setKvBackend } from '../packages/workspaces/src/kv'

for (const kind of ['github', 'local']) {
  test(kind + ' graph invalidates equal-size edits and reuses identical content', async t => {
    const cache = new Map<string, unknown>()
    setKvBackend({
      async get(key) { return cache.get(key) },
      async set(key, value) { cache.set(key, value) },
    })
    t.after(() => setKvBackend(null))
    let source = 'export function previous() {}'
    const workspace = {
      id: kind, name: kind, kind,
      list: () => [{ path: 'lib.ts', size: source.length }],
      has: (path: string) => path === 'lib.ts',
      read: async () => source,
    }
    const graph = new CodeGraph(kind, kind, kind)
    await graph.index(workspace)
    assert.equal(graph.stats.parsed, 1)
    await graph.index(workspace)
    assert.equal(graph.stats.cached, 1)

    const size = source.length
    source = source.replace('previous', 'replaced')
    assert.equal(source.length, size)
    await graph.index(workspace)
    assert.equal(graph.stats.cached, 0)
    assert.equal(graph.stats.parsed, 1)
    const names = [...graph.nodes.values()].map(node => node.name)
    assert.ok(names.includes('replaced'))
    assert.ok(!names.includes('previous'))
  })
}

async function workspace(id: string, read: () => Promise<string>) {
  const ws = new Workspace({
    id, name: 'site', kind: 'local',
    source: {
      scan: async () => [{ path: 'profile.ts', size: 32 }],
      load: read,
    },
  })
  await ws.scan()
  return ws
}

test('same-ID reconnect owns an independent index while an earlier read is still pending', async t => {
  const writes: string[] = []
  setKvBackend({ async get() {}, async set(key) { writes.push(key) } })
  t.after(() => { dropGraph('pending'); setKvBackend(null) })
  const first = Promise.withResolvers<string>()
  const second = Promise.withResolvers<string>()
  const old = await workspace('pending', () => first.promise)
  const fresh = await workspace('pending', () => second.promise)
  const earlier = ensureGraph(old)
  const current = ensureGraph(fresh)
  assert.notEqual(earlier, current)
  assert.equal(graphFor(old), null)
  assert.equal(graphFor(fresh), graphFor('pending'))
  first.resolve('export function previous() {}')
  await earlier
  assert.deepEqual(writes, [])
  assert.equal(ensureGraph(fresh), current)
  second.resolve('export function replaced() {}')
  const graph = await current
  assert.deepEqual(writes, ['graph:pending'])
  assert.equal(await ensureGraph(fresh), graph)
  assert.ok([...graph.nodes.values()].some(node => node.name === 'replaced'))
  assert.ok(![...graph.nodes.values()].some(node => node.name === 'previous'))
})

test('unsubscribing cancels a pending refresh and dropping an index prevents late cache writes', async t => {
  const writes: string[] = []
  setKvBackend({ async get() {}, async set(key) { writes.push(key) } })
  t.after(() => { dropGraph('detached'); setKvBackend(null) })
  const ws = await workspace('detached', async () => 'export function original() {}')
  const graph = await ensureGraph(ws)
  const unsubscribe = watchWorkspace(ws)
  const refresh = t.mock.method(graph, 'refresh')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await ws.write('profile.ts', 'export function edited() {}')
  unsubscribe()
  t.mock.timers.tick(1000)
  assert.equal(refresh.mock.callCount(), 0)
  const pending = ensureGraph(ws, { force: true })
  dropGraph('detached')
  await pending
  assert.equal(graphFor(ws), null)
  assert.deepEqual(writes, ['graph:detached'])
})

test('the shell follows only the current workspace, including reconnect and graph off/on', async t => {
  setKvBackend({ async get() {}, async set() {} })
  Object.assign(globalThis, {
    window: new EventTarget(),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    localStorage: { getItem: () => null, setItem() {} },
  })
  const old = await workspace('active', async () => 'export function first() {}')
  const fresh = await workspace('active', async () => 'export function second() {}')
  const store: any = {
    ...graphStoreMethods, ws: old, es: { graph: true }, eui: { gx: gxDefault() },
    changed() {}, notify: (message: string) => assert.fail(message),
  }
  t.after(() => {
    store._gxDetach?.()
    store._gxWs?.dispose()
    dropGraph('active')
    setKvBackend(null)
  })
  store.graphApply()
  const previous = await store.graphSync()
  assert.equal(old.listeners.size, 1)
  store.eui.gx.open = true
  store.eui.graphMediaStatus = 'private filename'
  store.ws = fresh
  assert.equal(store.graphNow(), null)
  store.graphApply()
  const current = await store.graphSync()
  assert.notEqual(previous, current)
  assert.equal(store.eui.gx.open, false)
  assert.equal(store.eui.graphMediaStatus, '')
  assert.equal(old.listeners.size, 0)
  assert.equal(fresh.listeners.size, 1)
  await old.write('profile.ts', 'export function legacy() {}')
  assert.equal(current.dirty.size, 0)
  await fresh.write('profile.ts', 'export function latest() {}')
  assert.equal(current.dirty.size, 1)
  store.es.graph = false
  store.graphApply()
  assert.equal(store.graphNow(), null)
  assert.equal(fresh.listeners.size, 0)
  await fresh.write('profile.ts', 'export function offline() {}')
  store.es.graph = true
  store.graphApply()
  const restored = await store.graphSync()
  assert.ok([...restored.nodes.values()].some(node => node.name === 'offline'))
  assert.equal(fresh.listeners.size, 1)
})
