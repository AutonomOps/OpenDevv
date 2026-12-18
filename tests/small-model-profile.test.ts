import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import {
  compactDescription, COMPACT_DESCRIPTION, fitTools, lineNumbers, localModel, modelProfile, phaseTools, SMALL_TEMPERATURE, smallModel,
  smallModelMode,
} from '../packages/harness/src/context/profile'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { jsonToolPrompt } from '../packages/providers/src/clients/openai'
import { Workspace } from '../packages/workspaces/src/Workspace'

const local = { provider: 'ollama', model: 'qwen3.8:27b', baseUrl: 'http://localhost:11434/v1', apiKey: '' }
const cloud = { provider: 'anthropic', model: 'claude-sonnet-4-5', apiKey: 'fixture' }

function engine(settings: Record<string, unknown>) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  return { ws, engine: new Engine({ settings, ws, emit() {}, approve: async () => 'yes' }) }
}

test('the small-model profile turns on for local engines and follows the Settings switch', () => {
  assert.equal(smallModel(local), true)
  assert.equal(smallModel({ provider: 'llamacpp', model: 'm' }), true)
  // Auto also counts any provider at a local address: this computer or the local network. The engine guide window
  // still does not apply to a provider at a local address.
  const lan = { provider: 'openai', model: 'm', baseUrl: 'http://192.168.1.20:8000/v1' }
  assert.equal(smallModel(lan), true)
  assert.deepEqual(modelProfile(lan), { window: 200000, maxOut: 12000, local: true })
  const at = (baseUrl: string) => ({ provider: 'custom', model: 'm', baseUrl })
  for (const base of [
    'http://localhost:4000/v1', 'http://127.0.0.1:8000/v1', 'http://[::1]:8080/v1', 'http://gpu-box.local:8000/v1',
    'http://10.0.0.5:8000/v1', 'http://172.16.4.2:8000/v1', 'http://172.31.255.1:8000/v1', 'localhost:1234/v1',
  ]) {
    assert.equal(smallModel(at(base)), true, base)
    assert.equal(localModel(at(base)), 'address', base)
  }
  assert.equal(smallModel({ provider: 'vllm', model: 'm', baseUrl: 'http://127.0.0.1:8000/v1' }), true)
  // Hosts that only look private are not local, and an explicit off wins over a local address.
  for (const base of ['http://172.32.0.1:8000/v1', 'https://gpu-box.example:8000/v1', 'https://localhost.example.com/v1', 'not a url'])
    assert.equal(smallModel(at(base)), false, base)
  assert.equal(smallModel({ ...lan, smallModel: 'off' }), false)
  assert.equal(smallModel({ provider: 'lmstudio', model: 'm' }), true)
  // A local engine stays small at any address.
  assert.equal(smallModel({ ...local, baseUrl: 'http://gpu-box.example:11434/v1' }), true)
  assert.equal(localModel({ ...local, baseUrl: 'http://gpu-box.example:11434/v1' }), 'engine')
  for (const settings of [cloud, { provider: 'builtin', model: 'test' }, { provider: 'openai', baseUrl: 'https://api.openai.com/v1' }, null]) {
    assert.equal(smallModel(settings), false)
    assert.equal(localModel(settings), null)
  }
  assert.equal(smallModel({ ...cloud, smallModel: 'on' }), true)
  assert.equal(smallModel({ ...cloud, smallModel: true }), true)
  assert.equal(smallModel({ ...local, smallModel: 'off' }), false)
  assert.equal(smallModel({ ...local, smallModel: false }), false)
  assert.deepEqual(['on', 'off', 'auto', 'maybe', undefined].map(v => smallModelMode({ smallModel: v })), ['on', 'off', 'auto', 'auto', 'auto'])
  // read_file line numbers: an explicit setting wins, otherwise the profile decides.
  assert.equal(lineNumbers(local), true)
  assert.equal(lineNumbers({ ...local, readLineNumbers: false }), false)
  assert.equal(lineNumbers(cloud), false)
  assert.equal(lineNumbers({ ...cloud, readLineNumbers: true }), true)
})

test('each phase keeps only the tools it needs', () => {
  const names = [
    'list_files', 'read_file', 'search', 'update_todos', 'glob', 'tree', 'grep', 'git_status', 'git_diff', 'multi_edit',
    'apply_patch', 'notebook_edit', 'check_preview', 'run_in_preview', 'write_file', 'edit_file', 'delete_file',
    'run_command', 'job_read', 'job_kill', 'web_fetch', 'mcp__docs__lookup', 'graph_context', 'graph_rename',
    'git_log', 'view_image', 'ask_user', 'subagent',
  ]
  const tools = names.map(name => ({ name }))
  const kept = (phase: 'explore' | 'edit' | 'verify') => phaseTools(tools, phase).map(t => t.name)
  assert.deepEqual(kept('explore'), [
    'list_files', 'read_file', 'search', 'update_todos', 'glob', 'tree', 'grep', 'git_status', 'git_diff', 'mcp__docs__lookup', 'graph_context',
    'git_log', 'view_image', 'ask_user',
  ])
  // Fix rounds install and re-run what failed: editing keeps the shell and its background jobs.
  assert.deepEqual(kept('edit'), [
    'list_files', 'read_file', 'search', 'update_todos', 'check_preview', 'write_file', 'edit_file', 'delete_file',
    'run_command', 'job_read', 'job_kill', 'mcp__docs__lookup', 'ask_user',
  ])
  assert.deepEqual(kept('verify'), [
    'list_files', 'read_file', 'search', 'check_preview', 'run_in_preview', 'run_command', 'job_read', 'job_kill', 'ask_user',
  ])
})

test('the newer tools: ask_user in every phase, history and images while exploring, never a subagent', () => {
  const tools = ['ask_user', 'git_log', 'view_image', 'subagent'].map(name => ({ name, description: name + ' tool.' }))
  const kept = (phase: 'explore' | 'edit' | 'verify') => fitTools(tools, phase).map(t => t.name)
  assert.deepEqual(kept('explore'), ['ask_user', 'git_log', 'view_image'])
  assert.deepEqual(kept('edit'), ['ask_user'])
  assert.deepEqual(kept('verify'), ['ask_user'])
  // The profile only prunes: a host that offers neither git_log nor view_image gets neither back.
  assert.deepEqual(phaseTools([{ name: 'read_file' }], 'explore').map(t => t.name), ['read_file'])
})

test('compact descriptions keep whole sentences under the limit', () => {
  assert.equal(compactDescription('Delete a file.'), 'Delete a file.')
  const runCommand = "Run a shell command in the project folder (desktop app only). Always needs the user's approval. Returns exit code, stdout and stderr. A command that runs out of time returns its output so far with exit timeout."
  assert.equal(compactDescription(runCommand), "Run a shell command in the project folder (desktop app only). Always needs the user's approval. Returns exit code, stdout and stderr.")
  const long = 'Search ' + 'every indexed symbol and file '.repeat(10) + 'for the given words.'
  const cut = compactDescription(long)
  assert.ok(cut.length <= COMPACT_DESCRIPTION && cut.endsWith('…'))
  assert.doesNotMatch(cut, /\s…$/)
  assert.equal(compactDescription(undefined), '')
})

test('the engine offers small models a pruned, compact tool set with numbered reads', async () => {
  const small = engine(local)
  await small.ws.write('a.txt', 'alpha\nbeta')
  const edit = small.engine.tools('write')
  assert.deepEqual(edit.map(t => t.name), ['list_files', 'read_file', 'search', 'update_todos', 'write_file', 'edit_file', 'delete_file'])
  for (const tool of edit) assert.ok(tool.description.length <= COMPACT_DESCRIPTION, tool.name)
  assert.match(edit.find(t => t.name === 'read_file')!.description, /"│", which are not part of the file/)
  assert.equal(await small.engine.runTool('builder', edit.find(t => t.name === 'read_file'), { path: 'a.txt' }), '   1│alpha\n   2│beta')
  // A browser session has no git_log; view_image stays and answers that it needs the desktop app (tools/index.ts).
  assert.deepEqual(small.engine.tools('read').map(t => t.name), ['list_files', 'read_file', 'search', 'update_todos', 'glob', 'tree', 'grep', 'git_status', 'git_diff', 'view_image'])
  assert.deepEqual(small.engine.tools('read', { qa: true }).map(t => t.name), ['list_files', 'read_file', 'search'])
  // Switched off, the same connection gets every tool with its full description.
  const full = engine({ ...local, smallModel: 'off' })
  await full.ws.write('a.txt', 'alpha\nbeta')
  const all = full.engine.tools('write')
  for (const name of ['multi_edit', 'apply_patch', 'web_fetch', 'glob']) assert.ok(all.some(t => t.name === name), name)
  assert.ok(all.find(t => t.name === 'web_fetch')!.description.length > COMPACT_DESCRIPTION)
  assert.equal(await full.engine.runTool('builder', all.find(t => t.name === 'read_file'), { path: 'a.txt' }), 'alpha\nbeta')
})

test('small-model rules drop the complete-files rule and tools the editing phase lacks', () => {
  const small = engine(local).engine.rules()
  assert.doesNotMatch(small, /Write complete files/)
  assert.doesNotMatch(small, /run_in_preview/)
  assert.match(small, /without the line numbers and "│"/)
  const plain = engine({ ...local, readLineNumbers: false }).engine.rules()
  assert.doesNotMatch(plain, /line numbers/)
  const cloudRules = engine(cloud).engine.rules('- Extra rule.\n')
  assert.match(cloudRules, /Write complete files in one call/)
  assert.match(cloudRules, /Use run_in_preview to click through/)
  assert.match(cloudRules, /- Extra rule\.\n- Finish/)
})

test('a failed edit points at the nearest text', async () => {
  const { ws, engine: e } = engine(cloud)
  await ws.write('m.ts', 'export const total = 1\nexport const name = "x"\n')
  const edit = e.tools('write').find(t => t.name === 'edit_file')!
  await assert.rejects(e.runTool('builder', edit, { path: 'm.ts', old_string: 'export const totl = 1', new_string: 'export const total = 2' }),
    /old_string not found in m\.ts\.\nClosest text, line 1:\n {3}1│export const total = 1/)
})

test('the lean JSON tool prompt sends signatures instead of schemas', () => {
  const tools = [
    { name: 'read_file', description: 'Read a text file.', input_schema: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } }, required: ['path'] } },
    {
      name: 'update_todos', description: 'Replace your todo list.',
      input_schema: { type: 'object', properties: { todos: { type: 'array', items: { type: 'object', properties: { content: { type: 'string' }, status: { type: 'string', enum: ['pending', 'completed'] } }, required: ['content', 'status'] } } }, required: ['todos'] },
    },
  ]
  const lean = jsonToolPrompt(tools, true)
  assert.match(lean, /^- read_file \{path: string, offset\?: number, limit\?: number\}: Read a text file\.$/m)
  assert.match(lean, /^- update_todos \{todos: \{content: string, status: "pending"\|"completed"\}\[\]\}: Replace your todo list\.$/m)
  assert.doesNotMatch(lean, /input schema/)
  assert.ok(lean.length < jsonToolPrompt(tools).length)
})

test('local engines get a lower temperature, dropped once a server rejects it', async t => {
  const bodies: any[] = []
  const replies = [
    new Response('{"error":"Unsupported parameter: temperature"}', { status: 400 }),
    Response.json({ choices: [{ message: { content: 'first' } }] }),
    Response.json({ choices: [{ message: { content: 'second' } }] }),
    Response.json({ choices: [{ message: { content: 'cloud' } }] }),
  ]
  t.mock.method(globalThis, 'fetch', async (_url: string, init: any) => {
    bodies.push(JSON.parse(init.body))
    return replies.shift()!
  })
  const client = makeClient(local)
  const ask = () => client.complete({ system: 's', messages: [{ role: 'user', content: 'hi' }], max_tokens: 64 })
  assert.equal((await ask()).text, 'first')
  assert.equal((await ask()).text, 'second')
  assert.deepEqual(bodies.map(b => b.temperature), [SMALL_TEMPERATURE, undefined, undefined])
  await makeClient({ ...local, smallModel: 'off' }).complete({ system: 's', messages: [], max_tokens: 64 })
  assert.equal(bodies.at(-1).temperature, undefined)
})

test('JSON tool mode uses the lean prompt under the small-model profile', async t => {
  const systems: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: any) => {
    systems.push(JSON.parse(init.body).messages[0].content)
    return Response.json({ choices: [{ message: { content: 'done' } }] })
  })
  const tools = [{ name: 'read_file', description: 'Read a text file.', input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }]
  const run = (settings: Record<string, unknown>) =>
    makeClient({ ...settings, toolMode: 'json' }).complete({ system: 'base', messages: [], tools, max_tokens: 64, onTool: async () => '' })
  await run(local)
  await run({ ...local, smallModel: 'off' })
  assert.match(systems[0], /- read_file \{path: string\}: Read a text file\./)
  assert.match(systems[1], /input schema: \{"type":"object"/)
})
