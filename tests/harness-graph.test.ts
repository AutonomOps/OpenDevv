import assert from 'node:assert/strict'
import test from 'node:test'
import { dropGraph, ensureGraph, graphConfig, setGraphConfig } from '../packages/graph/src/indexer'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { setKvBackend } from '../packages/workspaces/src/kv'

async function connect(source: string) {
  const ws = new Workspace({
    id: 'reconnect', name: 'site', kind: 'local',
    source: {
      scan: async () => [{ path: 'profile.ts', size: source.length }],
      load: async () => source,
    },
  })
  await ws.scan()
  await ensureGraph(ws)
  return ws
}

test('a replaced workspace cannot borrow graph tools or impact checks from a reconnect', async t => {
  const config = { ...graphConfig }
  setGraphConfig({ enabled: true, tools: true, impact: true })
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => { dropGraph('reconnect'); setKvBackend(null); setGraphConfig(config) })

  const old = await connect('export function original() {}')
  const fresh = await connect('export function replacement() {}')
  for (const ws of [old, fresh]) {
    const stages: string[] = []
    const engine = new Engine({
      ws, settings: { provider: 'builtin', model: 'fixture' },
      emit(event: { type: string; nodes: string[][] }) {
        if (event.type === 'graph') stages.push(...event.nodes.map(([id]) => id))
      },
    })
    const read = engine.tools('read')
    const write = engine.tools('write')
    assert.equal(read.some(tool => tool.name === 'graph_context'), ws === fresh)
    assert.equal(write.some(tool => tool.name === 'graph_rename'), ws === fresh)
    const search = read.find(tool => tool.name === 'search')!
    const result = await engine.runTool('planner', search, { pattern: 'replacement' })
    if (ws === old) assert.equal(result, 'No matches')
    else assert.match(result, /replacement/)

    // Inspect the planned stages before any provider call.
    engine.json = async () => { throw new Error('stop before planning') }
    await assert.rejects(engine.runHarness('inspect profile'), /stop before planning/)
    assert.ok(stages.includes('build'))
    assert.equal(stages.includes('impact'), ws === fresh)
  }
})
