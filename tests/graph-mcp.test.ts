import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { CodeGraph } from '../packages/graph/src/indexer'
import { createMcpServer } from '../packages/graph/src/mcp'
import { setKvBackend } from '../packages/workspaces/src/kv'

function setup(t: TestContext) {
  const source = 'export function loadProfile() { return 1 }'
  const writes: string[] = []
  const files = new Map([['profile.ts', source]])
  const workspace = {
    id: 'account', name: 'Account', kind: 'local',
    list: () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
    has: (path: string) => files.has(path),
    read: async (path: string) => files.get(path)!,
    async write(path: string, text: string) {
      writes.push(path)
      files.set(path, text)
    },
  }
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => setKvBackend(null))
  const graph = new CodeGraph(workspace.id, workspace.name, workspace.kind)
  const server = createMcpServer({ graph: () => graph, io: workspace })
  async function request(method: string, params: object = {}) {
    const response = await server.handle({ jsonrpc: '2.0', id: 42, method, params })
    assert.ok(response)
    assert.equal(response.id, 42)
    return response
  }
  return { request, source, writes, workspace, index: () => graph.index(workspace) }
}

test('the graph server requires an explicit boolean before applying a rename', async t => {
  const { request, source, writes, workspace, index } = setup(t)
  await index()
  const rename = (options: object) => request('tools/call', {
    name: 'graph_rename', arguments: { symbol: 'loadProfile', newName: 'readProfile', ...options },
  })
  for (const apply of ['false', 'true', 1, 0, null, [], {}]) {
    assert.equal((await rename({ apply })).error?.code, -32602)
  }
  for (const options of [{}, { apply: false }]) {
    const preview = await rename(options)
    assert.equal(preview.result.isError, false)
    assert.match(preview.result.content[0].text, /readProfile/)
  }
  assert.deepEqual(writes, [])
  assert.equal(await workspace.read('profile.ts'), source)
  assert.equal((await rename({ apply: true })).result.isError, false)
  assert.deepEqual(writes, ['profile.ts'])
  assert.equal(await workspace.read('profile.ts'), 'export function readProfile() { return 1 }')
})

test('graph resources, prompts and agent tools recover after indexing without editing files', async t => {
  const { request, writes, index } = setup(t)
  const resource = { uri: 'opendevv://graph/context' }
  const prompt = { name: 'detect_impact', arguments: { changes: '[]' } }
  const tool = { name: 'graph_context', arguments: { name: 'loadProfile' } }
  assert.equal((await request('resources/read', resource)).error?.code, -32002)
  assert.equal((await request('prompts/get', prompt)).error?.code, -32002)
  assert.equal((await request('tools/call', tool)).error?.code, -32002)
  await index()
  assert.equal((await request('resources/read', { uri: 'missing' })).error?.code, -32602)
  assert.equal((await request('prompts/get', { ...prompt, arguments: { changes: '[' } })).error?.code, -32602)
  assert.equal((await request('tools/call', { name: 'unknown' })).error?.code, -32602)
  const context = (await request('resources/read', resource)).result.contents[0]
  assert.equal(context.uri, resource.uri)
  assert.match(context.text, /Repository Account/)
  assert.match((await request('prompts/get', prompt)).result.messages[0].content.text, /Scope: 0 files, 0 symbols/)
  const result = (await request('tools/call', tool)).result
  assert.equal(result.isError, false)
  assert.match(result.content[0].text, /profile\.ts:1/)
  assert.deepEqual(writes, [])
})
