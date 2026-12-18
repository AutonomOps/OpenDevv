import assert from 'node:assert/strict'
import test from 'node:test'
import { TOOL_KINDS, ToolRegistry, defineTool } from '../packages/harness/src/registry'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'

const tool = (name: string, kind: any = 'read', extra: Record<string, unknown> = {}) =>
  defineTool({ name, kind, description: name, input_schema: { type: 'object' }, run: async () => name, ...extra })

test('the registry keeps tools in the order added, skips tools a host does not offer and refuses malformed ones', async () => {
  const reg = new ToolRegistry().add(tool('a'), null, tool('b', 'edit'), false, undefined, tool('c', 'search'))
  assert.deepEqual(reg.list().map((t) => t.name), ['a', 'b', 'c'])
  assert.equal(reg.size, 3)
  assert.deepEqual(reg.ofKind('edit', 'search').map((t) => t.name), ['b', 'c'])
  assert.equal(reg.has('b'), true)
  assert.equal(reg.get('missing'), undefined)
  assert.throws(() => reg.add(tool('d', 'files')), /no known kind/)
  assert.throws(() => reg.add({ ...tool('e'), run: undefined } as any), /name and a run function/)
  assert.throws(() => reg.add(tool('')), /name and a run function/)
  // list() hands out a copy: changing it leaves the registry alone.
  const copy = reg.list()
  copy.pop()
  assert.equal(reg.size, 3)
})

test('a name added twice keeps both entries, and get and wrap find the first', async () => {
  const reg = new ToolRegistry().add(tool('same'), tool('same', 'mcp', { run: async () => 'second' }))
  assert.equal(reg.size, 2)
  reg.wrap('same', (run) => async (input) => (await run(input)) + ' wrapped')
  assert.equal(await reg.get('same')!.run({}), 'same wrapped')
  assert.equal(await reg.list()[1].run({}), 'second')
  reg.wrap('missing', () => { throw new Error('not called') })
})

test('every tool the engine offers has a known kind', async () => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', '<h1>Hi</h1>')
  const preview = { logs: [], dialogs: [], seq: 0, load: async () => ({ ok: true }), evaluate: async () => '{}' }
  const mcp = [{ name: 'Docs', slug: 'docs', client: { call: async () => 'ok' }, tools: [{ name: 'lookup' }] }]
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test', askUser: true }, ws, preview, mcp, emit() {}, approve: async () => 'yes' })
  const belt = engine.tools('write')
  for (const t of belt) assert.ok(TOOL_KINDS.includes(t.kind!), `${t.name} has kind ${t.kind}`)
  const kinds = Object.fromEntries(belt.map((t) => [t.name, t.kind]))
  assert.deepEqual(
    [kinds.read_file, kinds.grep, kinds.edit_file, kinds.git_diff, kinds.update_todos, kinds.ask_user, kinds.subagent, kinds.check_preview, kinds.web_fetch, kinds.mcp__docs__lookup],
    ['read', 'search', 'edit', 'git', 'plan', 'ask', 'agent', 'preview', 'web', 'mcp'],
  )
})
