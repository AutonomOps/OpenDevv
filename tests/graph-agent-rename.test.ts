import assert from 'node:assert/strict'
import test from 'node:test'
import { dropGraph, ensureGraph, graphConfig, setGraphConfig } from '../packages/graph/src/indexer'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { setKvBackend } from '../packages/workspaces/src/kv'

test('the agent rename tool requires an explicit boolean and respects Ask and Auto modes', async t => {
  const ws = new Workspace({ kind: 'local', name: 'Account', source: {} })
  const previous = { ...graphConfig }
  setGraphConfig({ enabled: true, tools: true })
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => {
    dropGraph(ws.id)
    setGraphConfig(previous)
    setKvBackend(null)
  })
  const source = 'export function loadProfile() { return 1 }'
  await ws.write('profile.ts', source)
  const revision = ws.revision
  const graph = await ensureGraph(ws)
  const approvals: string[] = []
  const engine = new Engine({
    ws, settings: { provider: 'builtin', model: 'test' }, emit() {},
    async approve({ path }: { path: string }) { approvals.push(path); return 'no' },
  })
  const tool = engine.tools('write').find(t => t.name === 'graph_rename')
  assert.ok(tool)
  const rename = (options: object) => engine.runTool('builder', tool,
    Object.assign(options, { symbol: 'loadProfile', new_name: 'readProfile' }))

  engine.mode = 'auto'
  for (const apply of ['false', 'true', 0, 1, null, [], {}]) {
    await assert.rejects(rename({ apply }), /apply must be a boolean/)
  }
  for (const options of [{}, { apply: false }, Object.create({ apply: true })]) {
    assert.match(await rename(options), /Plan only/)
  }
  assert.deepEqual(approvals, [])
  assert.equal(ws.revision, revision)

  engine.mode = 'ask'
  await assert.rejects(rename({ apply: true }), /user rejected/)
  assert.deepEqual(approvals, ['profile.ts'])
  assert.equal(ws.revision, revision)
  assert.equal(await ws.read('profile.ts'), source)

  engine.mode = 'auto'
  await rename({ apply: true })
  assert.deepEqual(approvals, ['profile.ts'])
  assert.equal(await ws.read('profile.ts'), 'export function readProfile() { return 1 }')
  assert.ok(graph.node('profile.ts#readProfile'))
  assert.equal(graph.node('profile.ts#loadProfile'), undefined)
})
