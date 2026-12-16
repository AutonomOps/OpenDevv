import assert from 'node:assert/strict'
import test from 'node:test'
import { CodeGraph } from '../packages/graph/src/indexer'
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
