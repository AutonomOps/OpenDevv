import assert from 'node:assert/strict'
import test from 'node:test'
import { Store } from '../packages/renderer/src/store/Store'
import { toolBlock, toolVersion } from '../packages/renderer/src/store/events'

// Exercise the real event reducer without mounting the browser UI.
function harness() {
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  const session: any = { run: { id: 'run', lanes: {}, usage: {}, graph: { nodes: [] } }, blocks: [], trace: [] }
  return { store, session }
}

test('tool events patch the block they opened, found through the id index', () => {
  const { store, session } = harness()
  const start = (id: string, extra = {}) =>
    store.onEvent(session, { type: 'tool', id, agent: 'builder', name: 'read_file', input: { path: id + '.ts' }, state: 'running', at: 1, ...extra })
  start('a', { batch: 'b1', meta: { path: 'a.ts' } })
  start('b', { batch: 'b1', parent: 'p1' })
  store.onEvent(session, { type: 'tool', id: 'a', agent: 'builder', name: 'read_file', input: {}, state: 'done', output: 'x', ms: 12, meta: { lines: [1, 80] } })
  const tools = session.blocks.filter((b: any) => b.type === 'tool')
  assert.equal(tools.length, 2)
  assert.equal(tools[0].state, 'done')
  assert.equal(tools[0].ms, 12)
  assert.equal(tools[0].batch, 'b1')
  assert.deepEqual(tools[0].meta, { path: 'a.ts', lines: [1, 80] }, 'facts from the start stay under the finished ones')
  assert.equal(tools[1].parent, 'p1')
  assert.equal(tools[1].state, 'running')
  assert.ok(!('meta' in tools[1]), 'absent optional fields are not added')
  assert.equal(toolVersion(session), 3)
})

test('a failed call keeps its error state and the first block with an id wins', () => {
  const { store, session } = harness()
  session.blocks.push({ type: 'tool', toolId: 'dup', state: 'done', name: 'grep' })
  session.blocks.push({ type: 'tool', toolId: 'dup', state: 'done', name: 'grep' })
  store.onEvent(session, { type: 'tool', id: 'dup', agent: 'builder', name: 'grep', input: {}, state: 'failed', output: 'boom', ms: 3 })
  assert.equal(session.blocks.length, 2, 'no new block for a known id')
  assert.equal(session.blocks[0].state, 'failed')
  assert.equal(session.blocks[1].state, 'done')
})

test('the index follows appended blocks and starts over for a new array', () => {
  const blocks: any[] = [{ type: 'tool', toolId: 'one' }]
  assert.equal(toolBlock(blocks, 'one'), blocks[0])
  blocks.push({ type: 'text' }, { type: 'tool', toolId: 'two' })
  assert.equal(toolBlock(blocks, 'two'), blocks[2])
  const fork = JSON.parse(JSON.stringify(blocks.slice(0, 1)))
  assert.equal(toolBlock(fork, 'one'), fork[0], 'a forked array has its own index')
  assert.equal(toolBlock(fork, 'two'), undefined)
  blocks.length = 1
  assert.equal(toolBlock(blocks, 'two'), undefined, 'a shrunk array is indexed again')
})

test('a thousand tool events stay linear', () => {
  const { store, session } = harness()
  const t0 = performance.now()
  for (let i = 0; i < 1000; i++) {
    store.onEvent(session, { type: 'tool', id: 't' + i, agent: 'builder', name: 'read_file', input: {}, state: 'running' })
    store.onEvent(session, { type: 'tool', id: 't' + i, agent: 'builder', name: 'read_file', input: {}, state: 'done', output: '', ms: 1 })
  }
  assert.equal(session.blocks.length, 1000)
  assert.ok(session.blocks.every((b: any) => b.state === 'done'))
  assert.ok(performance.now() - t0 < 2000)
})
