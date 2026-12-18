import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'

const settings = { provider: 'builtin', model: 'test' }

function setup(options: Record<string, unknown> = {}) {
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({ settings, ws, emit: (e: any) => events.push(e), approve: async () => 'yes', ...options })
  engine.mode = 'auto'
  const run = (name: string, input: Record<string, unknown>) =>
    engine.runTool('builder', engine.tools('write').find((t: any) => t.name === name), input)
  const last = () => events.filter((e) => e.type === 'tool').at(-1)
  return { engine, ws, events, run, last }
}

test('a call that throws ends as failed, with the facts its input names', async () => {
  const { run, last } = setup()
  await assert.rejects(run('read_file', { path: './missing//notes.md' }))
  assert.equal(last().state, 'failed')
  assert.deepEqual(last().meta, { path: 'missing/notes.md' })
})

test('file tools report the path, line range, match counts and diff sizes as meta', async () => {
  const { ws, run, last } = setup()
  await ws.write('src/a.ts', 'const a = 1\nconst b = 2\nexport { a, b }\n')
  await run('read_file', { path: 'src/a.ts', offset: 2, limit: 1 })
  assert.deepEqual(last().meta, { path: 'src/a.ts', lines: [2, 2], total: 4, bytes: Buffer.byteLength(last().output) })
  await run('search', { pattern: 'const', path: 'src' })
  assert.deepEqual(last().meta, { pattern: 'const', path: 'src', matches: 2, searched: 1, bytes: Buffer.byteLength(last().output) })
  await run('grep', { pattern: 'export' })
  assert.deepEqual([last().meta.pattern, last().meta.matches, last().meta.files], ['export', 1, 1])
  await run('write_file', { path: 'src/b.ts', content: 'one\ntwo\n' })
  assert.deepEqual(last().meta, { path: 'src/b.ts', created: true, add: 3, del: 0, bytes: Buffer.byteLength(last().output) })
  await run('edit_file', { path: 'src/b.ts', old_string: 'two', new_string: 'three' })
  assert.deepEqual(last().meta, { path: 'src/b.ts', replaced: 1, add: 1, del: 1, bytes: Buffer.byteLength(last().output) })
  await run('list_files', { path: 'src' })
  assert.deepEqual([last().meta.path, last().meta.files], ['src', 2])
})

test('run_command reports the command, its exit code and the size of its output', async (t) => {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const { engine, run, last } = setup()
  engine.native = {
    isElectron: false,
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '2'.repeat(64) },
    async scan() { return [] },
    async cancel() { return true },
    async exec() { return { code: 3, stdout: 'héllo', stderr: 'boom' } },
  } as any
  Object.assign(globalThis, { window: { opendevvNative: engine.native } })
  engine.ws = await openLocalFolder()
  const output = await run('run_command', { command: 'make test' })
  assert.match(String(output), /^exit 3/)
  assert.deepEqual(last().meta, { command: 'make test', exit: 3, bytes: 10 })
})

test('MCP calls name their server and tool, also when the tool fails', async () => {
  const client = { reply: async (name: string) => { if (name === 'fail') throw Object.assign(new Error('bad id'), { toolError: true }); return { text: 'found', images: [] } } }
  const mcp = [{ name: 'Docs', slug: 'docs', client, tools: [{ name: 'lookup', annotations: { readOnlyHint: true } }, { name: 'fail', annotations: { readOnlyHint: true } }] }]
  const { run, last } = setup({ mcp })
  await run('mcp__docs__lookup', {})
  assert.deepEqual([last().state, last().meta.server, last().meta.tool], ['done', 'Docs', 'lookup'])
  await assert.rejects(run('mcp__docs__fail', {}))
  assert.deepEqual([last().state, last().meta], ['failed', { server: 'Docs', tool: 'fail' }])
})
