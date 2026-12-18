import assert from 'node:assert/strict'
import test from 'node:test'
import { dropGraph, ensureGraph, graphConfig, setGraphConfig } from '../packages/graph/src/indexer'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { setKvBackend } from '../packages/workspaces/src/kv'

// With OpenDevv-Graph tools on, search gets the graph's answer added to its own, whatever form the tool's result has.
test('search keeps its matches and meta when the graph adds its hint', async (t) => {
  const ws = new Workspace({ kind: 'local', name: 'Account', source: {} })
  const previous = { ...graphConfig }
  setGraphConfig({ enabled: true, tools: true })
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => {
    dropGraph(ws.id)
    setGraphConfig(previous)
    setKvBackend(null)
  })
  await ws.write('src/profile.ts', 'export function loadProfile() { return 1 }\n')
  assert.equal((await ensureGraph(ws)).status, 'ready')
  const events: any[] = []
  const engine = new Engine({ ws, settings: { provider: 'builtin', model: 'test' }, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  const search = engine.tools('read').find((x: any) => x.name === 'search')
  const out = String(await engine.runTool('builder', search, { pattern: 'loadProfile' }))
  assert.doesNotMatch(out, /\[object Object\]/)
  assert.match(out, /^src\/profile\.ts:1: export function loadProfile/)
  assert.ok(out.length > 'src/profile.ts:1: export function loadProfile() { return 1 }'.length, 'the graph hint follows the matches')
  const done = events.filter((e) => e.type === 'tool').at(-1)
  assert.deepEqual([done.state, done.meta.matches, done.meta.pattern], ['done', 1, 'loadProfile'])
})
