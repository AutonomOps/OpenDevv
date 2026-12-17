import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { allGraphs, dropGraph, ensureGraph, graphFor, shareGraph, watchWorkspace } from '../packages/graph/src/indexer'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { setKvBackend } from '../packages/workspaces/src/kv'

async function fixture(t: TestContext) {
  const files = new Map([
    ['a.ts', 'export function before() {}'],
    ['b.ts', 'export function unrelated() {}'],
  ])
  setKvBackend({ async get() {}, async set() {} })
  const ws = new Workspace({
    id: 'watched', name: 'watched', kind: 'local',
    source: {
      scan: async () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
      load: async (path: string) => files.get(path),
    },
  })
  await ws.scan()
  const stop = watchWorkspace(ws)
  t.after(() => {
    stop()
    dropGraph(ws.id)
    setKvBackend(null)
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })

  // Freeze one request after it has read its bytes. Other reads, including
  // a replacement request for the same path, complete normally.
  const read = ws.read.bind(ws)
  const pause = (target: string) => {
    const started = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    ws.read = async path => {
      const text = await read(path)
      if (path === target) {
        ws.read = read
        started.resolve()
        await resume.promise
      }
      return text
    }
    return { started: started.promise, release: resume.resolve }
  }
  return { ws, files, stop, pause }
}

test('an edit that outlasts the debounce remains dirty until the graph catches up', async t => {
  const { ws, pause } = await fixture(t)
  const read = pause('b.ts')
  const building = ensureGraph(ws)
  await read.started
  await ws.write('a.ts', 'export function after() {}')
  t.mock.timers.tick(1000)
  read.release()
  const g = await building
  assert.deepEqual([...g.dirty], ['a.ts'])
  const ready = Promise.withResolvers<void>()
  g.on(e => { if (e.type === 'ready') ready.resolve() })
  t.mock.timers.tick(1)
  await ready.promise
  assert.equal(g.dirty.size, 0)
  assert.equal(g.node('a.ts#before'), undefined)
  assert.ok(g.node('a.ts#after'))
  assert.ok(g.node('b.ts#unrelated'))
})

test('a rescan requested during indexing includes new files when the first pass finishes', async t => {
  const { ws, pause, files } = await fixture(t)
  const read = pause('b.ts')
  const building = ensureGraph(ws)
  await read.started
  files.set('new.ts', 'export function added() {}')
  await ws.scan()
  t.mock.timers.tick(1000)
  read.release()
  const g = await building
  t.mock.timers.tick(1)
  await ensureGraph(ws)
  assert.ok(g.node('new.ts#added'))
  assert.equal(g.version, 2)
})

test('disposal cancels deferred work while the initial index is still reading', async t => {
  const { ws, pause, stop } = await fixture(t)
  const read = pause('b.ts')
  const building = ensureGraph(ws)
  await read.started
  const refresh = t.mock.method(graphFor(ws)!, 'refresh')
  await ws.write('a.ts', 'export function after() {}')
  t.mock.timers.tick(1000)
  stop()
  read.release()
  await building
  t.mock.timers.tick(1000)
  assert.equal(refresh.mock.callCount(), 0)
})

test('overlapping refreshes publish only the latest facts and retain both sets of paths', async t => {
  const { ws, pause } = await fixture(t)
  const g = await ensureGraph(ws)
  await ws.write('a.ts', 'export function pending() {}')
  await ws.write('b.ts', 'export function renamed() {}')
  const read = pause('b.ts')
  const older = g.refresh(ws, ['a.ts', 'b.ts'])
  await read.started
  assert.ok(g.node('a.ts#before'))
  assert.equal(g.facts.get('a.ts')?.symbols[0]?.name, 'before')
  await ws.write('a.ts', 'export function latest() {}')
  await g.refresh(ws, ['a.ts'])
  read.release()
  await older
  assert.ok(g.node('a.ts#latest'))
  assert.ok(g.node('b.ts#renamed'))
  assert.equal(g.node('a.ts#pending'), undefined)
  assert.equal(g.dirty.size, 0)
  assert.equal(g.version, 2)
})

test('a second edit of a dirty path invalidates the first pending read', async t => {
  const { ws, pause } = await fixture(t)
  const g = await ensureGraph(ws)
  await ws.write('a.ts', 'export function intermediate() {}')
  const read = pause('a.ts')
  const old = g.refresh(ws, ['a.ts'])
  await read.started
  await ws.write('a.ts', 'export function finalEdit() {}')
  read.release()
  await old
  assert.deepEqual([...g.dirty], ['a.ts'])
  assert.equal(g.version, 1)
  const ready = Promise.withResolvers<void>()
  g.on(e => { if (e.type === 'ready') ready.resolve() })
  t.mock.timers.tick(1000)
  await ready.promise
  assert.ok(g.node('a.ts#finalEdit'))
  assert.equal(g.dirty.size, 0)
})

test('leaving during debounce hides stale shared symbols until the replacement index publishes', async t => {
  const { ws, stop } = await fixture(t)
  const graph = await ensureGraph(ws)
  assert.ok(shareGraph(graph, true))
  await ws.remove('a.ts')
  assert.deepEqual(allGraphs(), [])
  stop()
  t.mock.timers.tick(1000)
  assert.deepEqual(allGraphs(), [])
  assert.equal(shareGraph(graph, true), false)
  await ensureGraph(ws, { force: true })
  assert.deepEqual(allGraphs(), [graph])
  assert.ok(![...graph.nodes.values()].some(node => node.name === 'before'))
  graph.invalidate()
  assert.deepEqual(allGraphs(), [])
})
