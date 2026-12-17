import assert from 'node:assert/strict'
import test from 'node:test'
import { allGraphs, dropGraph, ensureGraph, isShared, setGraphConfig, shareGraph } from '../packages/graph/src/indexer'
import { crossQuery } from '../packages/graph/src/multi'
import { setKvBackend } from '../packages/workspaces/src/kv'

function project(id: string) {
  const path = id + '.ts'
  return {
    id, name: 'server', kind: 'local',
    list: () => [{ path, size: 40 }],
    has: (candidate: string) => candidate === path,
    read: async () => 'export function getProfile() { return 42 }',
  }
}

test('cross-project search checks live consent for each index on every query', async t => {
  const cache = new Map<string, unknown>()
  setKvBackend({
    async get(key) { return cache.get(key) },
    async set(key, value) { cache.set(key, value) },
  })
  t.after(() => {
    dropGraph('one')
    dropGraph('two')
    setKvBackend(null)
  })
  const a = project('one')
  const first = await ensureGraph(a)
  const second = await ensureGraph(project('two'))
  const indexes = [first, second]
  const matches = () => crossQuery(indexes, 'getProfile').rows.map(r => r.at).sort()
  const persisted = structuredClone(cache)
  assert.deepEqual(matches(), [])
  assert.ok(shareGraph(first, true))
  assert.deepEqual(allGraphs(), [first])
  assert.deepEqual(matches(), ['one.ts:1'])
  assert.ok(shareGraph(second, true))
  assert.deepEqual(matches(), ['one.ts:1', 'two.ts:1'])
  assert.ok(shareGraph(second, false))
  assert.deepEqual(matches(), ['one.ts:1'])
  assert.deepEqual(cache, persisted)

  const replacement = await ensureGraph(project('two'))
  assert.equal(shareGraph(second, true), false)
  assert.equal(isShared(replacement), false)
  assert.ok(shareGraph(replacement, true))
  assert.deepEqual(matches(), ['one.ts:1'])

  // Disabling the graph while one grant is refreshing must revoke both.
  const refresh = ensureGraph(a, { force: true })
  setGraphConfig({ enabled: false })
  await refresh
  setGraphConfig({ enabled: true })
  assert.deepEqual(allGraphs(), [])
  assert.deepEqual(matches(), [])
})
