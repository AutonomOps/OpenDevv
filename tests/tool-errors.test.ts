import assert from 'node:assert/strict'
import test from 'node:test'
import { openaiClient, parseToolCall, readToolReply } from '../packages/providers/src/clients/openai'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'
import { stripThinking, toolArguments, toolErrorText, unknownToolText } from '../packages/providers/src/clients/toolCalls'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { ProviderError } from '../packages/protocol/src/errors'

const readSchema = { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
const tools = [
  { name: 'read_file', description: 'Read a file', input_schema: readSchema },
  { name: 'write_file', description: 'Write a file', input_schema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
]

/** Mocks fetch with scripted replies and keeps every request body. */
function script(t: any, replies: unknown[]) {
  const requests: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    requests.push(JSON.parse(init.body))
    return Response.json(replies.shift())
  })
  return requests
}

test('malformed, non-object and unknown native tool calls go back to the model and never end complete()', async t => {
  const calls = [
    { id: '1', type: 'function', function: { name: 'read_file', arguments: 'path: a.ts' } },
    { id: '2', type: 'function', function: { name: 'read_file', arguments: '[1, 2]' } },
    { id: '3', type: 'function', function: { name: 'read_file', arguments: 'null' } },
    { id: '4', type: 'function', function: { name: 'read_file', arguments: ['a.ts'] } },
    { id: '5', type: 'function', function: { name: 'delete_everything', arguments: '{}' } },
    { id: '6', type: 'function', function: { name: 'read_file', arguments: '{"path": "a.ts"}' } },
    { id: '7', type: 'function', function: { name: 'read_file', arguments: { path: 'b.ts' } } },
    { id: '8', type: 'function', function: { name: 'read_file', arguments: '{"path": "c.ts",}' } },
    { id: '9', type: 'function', function: { name: 'write_file', arguments: '' } },
  ]
  const requests = script(t, [
    { choices: [{ message: { content: null, tool_calls: calls } }] },
    { choices: [{ message: { content: 'Done' } }] },
  ])
  const inputs: unknown[] = []
  const r = await openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample').complete({
    system: 'Test', messages: [{ role: 'user', content: 'Go' }], tools,
    async onTool(tool, input) {
      inputs.push(input)
      if (tool.name === 'write_file') throw new Error('Permission denied')
      return 'contents of ' + (input as any).path
    },
  })
  assert.equal(r.text, 'Done')
  // null arguments count as no arguments (some local models send them for tools without parameters); runTool then
  // checks the empty input against the tool's schema.
  assert.deepEqual(inputs, [{}, { path: 'a.ts' }, { path: 'b.ts' }, { path: 'c.ts' }, {}])
  const replies = requests[1].messages.filter((m: any) => m.role === 'tool')
  assert.deepEqual(replies.map((m: any) => m.tool_call_id), calls.map(c => c.id))
  const out = replies.map((m: any) => m.content)
  assert.equal(out[0], 'Error [E_ARGS]: read_file arguments must be one JSON object, got "path: a.ts". Expected: path (string, required)')
  assert.match(out[1], /^Error \[E_ARGS\]: read_file arguments must be one JSON object, got "\[1, 2\]"/)
  assert.equal(out[2], 'contents of undefined')
  assert.match(out[3], /^Error \[E_ARGS\]: read_file arguments must be one JSON object, got "\[\\"a.ts\\"\]"/)
  assert.equal(out[4], 'Error [E_UNKNOWN_TOOL]: There is no tool named "delete_everything". Valid tools: read_file, write_file.')
  assert.deepEqual(out.slice(5, 8), ['contents of a.ts', 'contents of b.ts', 'contents of c.ts'])
  assert.equal(out[8], 'Error: Permission denied')
})

test('JSON tool mode feeds unknown or broken calls back and still ends on an ordinary answer', async t => {
  const fence = (body: string) => '```tool\n' + body + '\n```'
  const packageJson = 'Here is the manifest:\n```json\n{"name": "demo", "version": "1.0.0", "scripts": {"test": "node --test"}}\n```'
  const requests = script(t, [
    fence('{"name": "nope", "input": {}}'),
    '{"name": "also_nope", "arguments": {"x": 1}}',
    '```json\n{"name": "fenced_nope", "parameters": {}}\n```',
    '<think>Maybe {"name": "read_file", "input": {"path": "wrong.ts"}}</think>\n' + fence('{"name": "read_file", "input": {"path": "a.ts"}}'),
    fence('read_file a.ts'),
    fence('{"name": "read_file", "input": "a.ts"}'),
    packageJson,
  ].map(content => ({ choices: [{ message: { content } }] })))
  const inputs: unknown[] = []
  const r = await openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample', 14, { toolMode: 'json' }).complete({
    system: 'Test', messages: [{ role: 'user', content: 'Go' }], tools,
    async onTool(_tool, input) { inputs.push(input); return 'contents' },
  })
  assert.equal(r.text, packageJson)
  assert.deepEqual(inputs, [{ path: 'a.ts' }])
  assert.equal(requests.length, 7)
  const results = requests.slice(1).map(body => body.messages.at(-1).content)
  assert.equal(results[0], 'Result of nope:\nError [E_UNKNOWN_TOOL]: There is no tool named "nope". Valid tools: read_file, write_file.')
  assert.match(results[1], /^Result of also_nope:\nError \[E_UNKNOWN_TOOL\]/)
  assert.match(results[2], /^Result of fenced_nope:\nError \[E_UNKNOWN_TOOL\]/)
  assert.equal(results[3], 'Result of read_file:\ncontents')
  assert.match(results[4], /^Result of the tool block:\nError \[E_ARGS\]: the tool block is not a JSON object with a "name"/)
  assert.match(results[5], /^Result of read_file:\nError \[E_ARGS\]: read_file arguments must be one JSON object, got "a.ts". Expected: path \(string, required\)/)
})

test('the JSON-mode reader never throws and keeps a file body with code fences whole', () => {
  const names = ['read_file', 'write_file']
  for (const text of [
    '', '{', '}{', '```', '```tool', '```tool\n{', '<think>', '</think>', '```ts\nconst x = {a: }\n```', 'null', '{"name": 5}',
    '{"name":"read_file","input":[1]}', '{"name":"read_file","input":"{bad"}', '{"name":"read_file","input":12}',
    'x'.repeat(5000) + '{', '{"name":"read_file","input":{"path":"a"}', '```tool\n{"name":"read_file","input":{"path":"a"\n```',
  ]) {
    assert.doesNotThrow(() => readToolReply(text, tools))
    assert.doesNotThrow(() => parseToolCall(text, names))
  }
  const file = { path: 'README.md', content: '# Notes\n```js\nconsole.log(1)\n```\n' }
  const call = parseToolCall('```tool\n' + JSON.stringify({ name: 'write_file', input: file }) + '\n```', names)
  assert.deepEqual(call, { name: 'write_file', input: file })
  assert.deepEqual(parseToolCall('</think>\n{"name": "read_file", "input": {"path": "x"}}', names), { name: 'read_file', input: { path: 'x' } })
  assert.deepEqual(parseToolCall('{"name":"read_file","input":"{\\"path\\":\\"s\\"}"}', names), { name: 'read_file', input: { path: 's' } })
  assert.equal(parseToolCall('{"name":"read_file","input":"a.ts"}', names), null)
  // An answer that only shows JSON with an unknown name is an answer, not a call.
  assert.equal(readToolReply('The config is {"name": "demo", "input": 1} as shown above.', tools), null)
  assert.equal(readToolReply('```json\n{"name": "demo", "version": "2.0.0"}\n```', tools), null)
  assert.equal(readToolReply('Done, no tool.', tools), null)
})

test('Anthropic names the valid tools when the model calls an unknown one', async t => {
  const requests = script(t, [
    { content: [{ type: 'tool_use', id: 'u1', name: 'nope', input: {} }], stop_reason: 'tool_use' },
    { content: [{ type: 'text', text: 'Done' }], stop_reason: 'end_turn' },
  ])
  const r = await anthropicClient('fixture', 'sample').complete({
    system: 'Test', messages: [{ role: 'user', content: 'Go' }], tools,
    onTool: async (tool: any, input) => tool.run(input),
  })
  assert.equal(r.text, 'Done')
  const [result] = requests[1].messages.at(-1).content
  assert.equal(result.is_error, true)
  assert.equal(result.content, 'Error [E_UNKNOWN_TOOL]: There is no tool named "nope". Valid tools: read_file, write_file.')
})

test('shared error builders keep coded errors as they are', () => {
  assert.equal(toolErrorText(new Error('Error [E_ARGS]: path is required. Expected: path (string, required)')),
    'Error [E_ARGS]: path is required. Expected: path (string, required)')
  assert.equal(toolErrorText(new Error('File not found: a.ts')), 'Error: File not found: a.ts')
  assert.equal(toolErrorText('plain'), 'Error: plain')
  const many = Array.from({ length: 90 }, (_, i) => 'tool_' + i)
  assert.match(unknownToolText('x', many), /tool_79, and 10 more\.$/)
  assert.deepEqual(toolArguments(undefined, tools[0]), { input: {} })
  assert.deepEqual(toolArguments('  ', tools[0]), { input: {} })
  assert.deepEqual(toolArguments('{"path": "a"', tools[0]), { input: { path: 'a' } })
})

test('think blocks are removed before parsing, including an unopened or unclosed one', () => {
  assert.equal(stripThinking('<think>plan {"a": 1}</think>{"b": 2}'), '{"b": 2}')
  assert.equal(stripThinking('<THINKING>x</THINKING>answer'), 'answer')
  assert.equal(stripThinking('reasoning only\n</think>\n{"b": 2}'), '\n{"b": 2}')
  assert.equal(stripThinking('<think>a</think>\n<think>b</think>{"b": 2}'), '{"b": 2}')
  // Once the answer starts, tags are content: a tool call that writes them into a file keeps them.
  const write = '{"name": "write_file", "input": {"path": "a.md", "content": "<think>x</think> and </think>"}}'
  assert.equal(stripThinking(write), write)
  assert.equal(stripThinking('{"b": 2}<think>cut off mid-thought'), '{"b": 2}<think>cut off mid-thought')
  assert.equal(stripThinking('<think>cut off before the answer'), '<think>cut off before the answer')
  assert.equal(stripThinking('no reasoning here'), 'no reasoning here')
  assert.equal(stripThinking(undefined), '')
})

/** An Engine over an in-memory workspace that records its events. */
async function engineWith(files: Record<string, string> = {}) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [path, text] of Object.entries(files)) await ws.write(path, text)
  const events: any[] = []
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  engine.agentsMd = ''
  const toolEvents = () => events.filter(e => e.type === 'tool')
  return { ws, engine, events, toolEvents }
}

test('runTool checks input against the schema before running and still emits the tool event', async () => {
  const { engine, toolEvents } = await engineWith({ 'a.txt': 'alpha' })
  let runs = 0
  const tool = { name: 'read_file', input_schema: readSchema, run: async () => { runs++; return 'ran' } }
  const expected = 'Error [E_ARGS]: path must be a string, got number. Expected: path (string, required)'
  await assert.rejects(engine.runTool('builder', tool, { path: 7 }), { message: expected })
  await assert.rejects(engine.runTool('builder', tool, {}), { message: /^Error \[E_ARGS\]: path is required\./ })
  assert.equal(runs, 0)
  assert.deepEqual(toolEvents().map(e => e.state), ['running', 'failed', 'running', 'failed'])
  assert.equal(toolEvents()[1].output, expected)
  const todos = engine.tools('read').find(x => x.name === 'update_todos')
  await assert.rejects(engine.runTool('builder', todos, { todos: [{ content: 'Ship', status: 'done' }] }), /todos\[0\]\.status must be one of/)
  const read = engine.tools('read').find(x => x.name === 'read_file')
  assert.equal(await engine.runTool('builder', read, { path: 'a.txt', offset: null, limit: null }), 'alpha')
})

test('tool events carry batch, position, parent agent and result meta', async () => {
  const { engine, toolEvents } = await engineWith()
  const tool = { name: 'probe', input_schema: { type: 'object' }, run: async () => ({ output: 'exit 0', meta: { exit: 0 } }) }
  await engine.runTool('worker:a', tool, {}, { batch: 'b7', seq: 2 })
  await engine.runTool('builder', tool, { second: true })
  const [running, done, alone] = toolEvents()
  assert.deepEqual([running.batch, running.seq, running.parent], ['b7', 2, 'worker:a'])
  assert.deepEqual([done.state, done.batch, done.seq, done.parent, done.meta], ['done', 'b7', 2, 'worker:a', { bytes: 6, exit: 0 }])
  // A call that no client placed is a batch of its own.
  assert.deepEqual([alone.batch, alone.seq, alone.parent], [alone.id, 0, 'builder'])
})

test('identical calls with the same result get a nudge at three and are refused at five', async () => {
  const { ws, engine, toolEvents } = await engineWith({ 'a.txt': 'alpha' })
  let runs = 0
  const tool = { name: 'list_files', input_schema: { type: 'object' }, run: async () => { runs++; return 'a.txt' } }
  const out: string[] = []
  for (let i = 0; i < 4; i++) out.push(await engine.runTool('builder', tool, { path: '' }))
  assert.deepEqual(out.map(o => o.includes('[Repeated call')), [false, false, true, true])
  await assert.rejects(engine.runTool('builder', tool, { path: '' }), { message: /^Error \[E_LOOP\]: list_files was called 5 times/ })
  assert.equal(runs, 4)
  assert.equal(toolEvents().at(-1).state, 'failed')
  // Another agent, other arguments or a workspace change are not repeats.
  assert.equal(await engine.runTool('reviewer', tool, { path: '' }), 'a.txt')
  assert.equal(await engine.runTool('builder', tool, { path: 'src' }), 'a.txt')
  await ws.write('b.txt', 'beta')
  assert.equal(await engine.runTool('builder', tool, { path: '' }), 'a.txt')
  assert.equal(runs, 7)
})

test('a repeated failing call carries the nudge in its error and then stops', async () => {
  const { engine } = await engineWith()
  const tool = { name: 'edit_file', input_schema: { type: 'object' }, run: async () => { throw new Error('old_string not found in a.ts.') } }
  const messages: string[] = []
  for (let i = 0; i < 5; i++) messages.push(await engine.runTool('builder', tool, { path: 'a.ts' }).catch((e: Error) => e.message))
  assert.equal(messages[1], 'old_string not found in a.ts.')
  assert.match(messages[2], /^old_string not found in a\.ts\.\n\n\[Repeated call: these exact arguments returned the same result 3 times/)
  assert.match(messages[4], /^Error \[E_LOOP\]/)
})

test('overlapping model calls keep their own reads, evidence and retry decision', async () => {
  const { engine, events } = await engineWith({ 'a.txt': 'a'.repeat(20) })
  const read = engine.tools('read').find(x => x.name === 'read_file')
  let waits = 0
  engine.sleep = async () => { waits++ }
  let startB: () => void, dispatchedA: () => void, releaseA: () => void
  const bStarted = new Promise<void>(r => { startB = r })
  const aDispatched = new Promise<void>(r => { dispatchedA = r })
  const aReleased = new Promise<void>(r => { releaseA = r })
  let attemptsB = 0
  engine.client = {
    kind: 'scripted', model: 'scripted', maxCalls: 14,
    async complete({ system, onTool }: any) {
      if (system === 'A') {
        await bStarted
        await onTool(read, { path: 'a.txt' })
        dispatchedA()
        await aReleased
        return { text: 'A done', usage: null }
      }
      attemptsB++
      if (attemptsB === 1) {
        startB()
        await aDispatched
        // Another agent's tool ran during this attempt; this one dispatched nothing, so a retry is safe.
        throw new ProviderError(503, 'overloaded')
      }
      releaseA()
      return { text: 'B done', usage: null }
    },
  } as any
  const [a, b] = await Promise.all([
    engine.call({ agent: 'worker:a', system: 'A', messages: [], tools: [read] }),
    engine.call({ agent: 'worker:b', system: 'B', messages: [], tools: [] }),
  ])
  assert.deepEqual([a.text, b.text, attemptsB, waits], ['A done', 'B done', 2, 1])
  const files = (agent: string) => events.filter(e => e.type === 'context' && e.agent === agent && 'actual' in e).map(e => e.parts.files)
  assert.deepEqual(files('worker:a'), [5])
  assert.deepEqual(files('worker:b'), [0])
  assert.equal(engine.calls!['worker:a'].observed.length, 1)
  assert.deepEqual(engine.calls!['worker:b'].observed, [])
  assert.equal(engine.live!.size, 0)
})

// Calls that only read can be replayed (tests/loop-retry.test.ts); one that may have changed a file cannot.
test('a call that dispatched a write is never replayed, even beside another call', async () => {
  const { engine } = await engineWith({ 'a.txt': 'alpha' })
  engine.mode = 'auto'
  const write = engine.tools('write').find(x => x.name === 'write_file')
  engine.sleep = async () => assert.fail('must not restart the tool loop')
  let release: () => void
  const held = new Promise<void>(r => { release = r })
  let attempts = 0
  engine.client = {
    kind: 'scripted', model: 'scripted', maxCalls: 14,
    async complete({ system, onTool }: any) {
      if (system === 'other') { await held; return { text: 'ok', usage: null } }
      attempts++
      await onTool(write, { path: 'a.txt', content: 'beta' })
      release()
      throw new ProviderError(503, 'overloaded')
    },
  } as any
  const other = engine.call({ agent: 'worker:b', system: 'other', messages: [] })
  await assert.rejects(engine.call({ agent: 'worker:a', system: 'mine', messages: [] }), /overloaded/)
  assert.equal((await other).text, 'ok')
  assert.equal(attempts, 1)
})

test('json() reads past think blocks and hands back the evidence of its own agent', async () => {
  const { engine } = await engineWith({ 'a.txt': 'alpha' })
  const read = engine.tools('read').find(x => x.name === 'read_file')
  const prompts: string[] = []
  const replies = ['Not JSON yet.', '<think>{"draft": true}</think>\n{"ok": true}']
  engine.client = {
    kind: 'scripted', model: 'scripted', maxCalls: 14,
    async complete({ messages, onTool }: any) {
      prompts.push(messages[0].content)
      if (prompts.length === 1) await onTool(read, { path: 'a.txt' })
      return { text: replies.shift(), usage: { in: 1, out: 1 } }
    },
  } as any
  assert.deepEqual(await engine.json('planner', 'system', 'Plan it', { tools: [read] }), { ok: true })
  assert.match(prompts[1], /Evidence you already gathered with tools:\nread_file \{"path":"a.txt"\} → alpha/)
})
