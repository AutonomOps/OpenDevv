import assert from 'node:assert/strict'
import test from 'node:test'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'
import { runToolCalls } from '../packages/providers/src/clients/toolCalls'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'

const tools = [
  { name: 'read', description: 'Read', input_schema: { type: 'object' }, readOnly: true },
  { name: 'write', description: 'Write', input_schema: { type: 'object' } },
]
const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms))

/** One response asking for `calls` (name and id), then a final answer. Returns the request bodies. */
function respond(t: any, messages: boolean, calls: [name: string, id: string][]) {
  const blocks = calls.map(([name, id]) => messages
    ? { type: 'tool_use', id, name, input: { id } }
    : { type: 'function', id, function: { name, arguments: JSON.stringify({ id }) } })
  const replies = messages
    ? [{ content: blocks, stop_reason: 'tool_use' }, { content: [{ type: 'text', text: 'Done' }], stop_reason: 'end_turn' }]
    : [{ choices: [{ message: { content: null, tool_calls: blocks } }] }, { choices: [{ message: { content: 'Done' } }] }]
  const requests: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    requests.push(JSON.parse(init.body))
    return Response.json(replies.shift())
  })
  return requests
}

const client = (messages: boolean) => messages ? anthropicClient('fixture', 'sample') : openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample')

for (const messages of [false, true]) {
  const label = messages ? 'Messages' : 'Chat Completions'

  test(label + ' runs consecutive read-only calls together, at most four, and keeps every reply in order', async t => {
    const order: [string, string][] = [
      ['read', 'r1'], ['read', 'r2'], ['read', 'r3'], ['read', 'r4'], ['read', 'r5'],
      ['write', 'w1'], ['write', 'w2'], ['read', 'r6'], ['read', 'r7'],
    ]
    const requests = respond(t, messages, order)
    let active = 0
    let most = 0
    let writing = false
    const log: string[] = []
    const places: unknown[] = []
    const r = await client(messages).complete({
      system: 'Test', messages: [{ role: 'user', content: 'Go' }], tools,
      async onTool(tool, input, at) {
        const id = String((input as any).id)
        places.push(at)
        if (tool.name === 'write') {
          assert.equal(active, 0, 'a write never overlaps a read')
          writing = true
          log.push('start ' + id)
          await tick(2)
          log.push('end ' + id)
          writing = false
          return 'wrote ' + id
        }
        assert.equal(writing, false, 'no read starts during a write')
        most = Math.max(most, ++active)
        log.push('start ' + id)
        // Later reads finish first, so a reply order that follows completion would be visible.
        await tick(12 - Number(id.slice(1)))
        active--
        log.push('end ' + id)
        return 'read ' + id
      },
    })
    assert.equal(r.text, 'Done')
    assert.equal(most, 4)
    assert.deepEqual(log.slice(0, 4), ['start r1', 'start r2', 'start r3', 'start r4'])
    const w1 = log.indexOf('start w1')
    for (const id of ['r1', 'r2', 'r3', 'r4', 'r5']) assert.ok(log.indexOf('end ' + id) < w1)
    assert.deepEqual(log.slice(w1, w1 + 4), ['start w1', 'end w1', 'start w2', 'end w2'])
    assert.ok(log.indexOf('start r6') > log.indexOf('end w2'))
    const replies = messages
      ? requests[1].messages.at(-1).content.map((b: any) => [b.tool_use_id, b.content])
      : requests[1].messages.filter((m: any) => m.role === 'tool').map((m: any) => [m.tool_call_id, m.content])
    assert.deepEqual(replies, order.map(([name, id]) => [id, (name === 'read' ? 'read ' : 'wrote ') + id]))
    const batches = new Set(places.map((p: any) => p.batch))
    assert.equal(batches.size, 1)
    assert.deepEqual(places.map((p: any) => p.seq).sort((a, b) => a - b), order.map((_, i) => i))
  })

  test(label + ' starts no further call once the run is stopped', async t => {
    const requests = respond(t, messages, ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ['read', id]))
    const controller = new AbortController()
    const started: string[] = []
    const pending = client(messages).complete({
      system: 'Test', messages: [{ role: 'user', content: 'Go' }], tools, signal: controller.signal,
      async onTool(_tool, input) {
        const id = String((input as any).id)
        started.push(id)
        await tick(id === 'b' ? 1 : 8)
        if (id === 'b') controller.abort()
        return 'read ' + id
      },
    })
    await assert.rejects(pending, { name: 'AbortError' })
    assert.deepEqual(started, ['a', 'b', 'c', 'd'])
    assert.equal(requests.length, 1)
  })
}

test('the batch runner keeps order with no read-only calls and with an empty batch', async () => {
  assert.deepEqual(await runToolCalls([], () => true, async () => 'never'), [])
  const seen: number[] = []
  const out = await runToolCalls([3, 1, 2], () => false, async (n, seq) => {
    seen.push(seq)
    await tick(n)
    return n * 10
  })
  assert.deepEqual(out, [30, 10, 20])
  assert.deepEqual(seen, [0, 1, 2])
})

test('read-only workspace tools from one response share a batch in the tool events', async t => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const name of ['a', 'b', 'c']) await ws.write(name + '.txt', name)
  const events: any[] = []
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  engine.agentsMd = ''
  engine.client = openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample')
  const read = engine.tools('read')
  assert.deepEqual(read.filter(x => x.readOnly).map(x => x.name), ['list_files', 'read_file', 'search', 'glob', 'tree', 'grep', 'git_status', 'git_diff', 'view_image', 'subagent'])
  const requests: any[] = []
  const replies = [
    { choices: [{ message: { content: null, tool_calls: ['a', 'b', 'c'].map(name => (
      { id: 'call-' + name, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: name + '.txt' }) } })) } }] },
    { choices: [{ message: { content: 'Read all three.' } }] },
  ]
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    requests.push(JSON.parse(init.body))
    return Response.json(replies.shift())
  })
  const r = await engine.call({ agent: 'builder', system: 'Test', messages: [{ role: 'user', content: 'Read' }], tools: read })
  assert.equal(r.text, 'Read all three.')
  // The flag stays on our side of the wire.
  assert.equal(JSON.stringify(requests[0].tools).includes('readOnly'), false)
  const running = events.filter(e => e.type === 'tool' && e.state === 'running')
  assert.equal(new Set(running.map(e => e.batch)).size, 1)
  assert.deepEqual(running.map(e => [e.seq, e.parent, e.input.path]), [[0, 'builder', 'a.txt'], [1, 'builder', 'b.txt'], [2, 'builder', 'c.txt']])
  assert.deepEqual(requests[1].messages.filter((m: any) => m.role === 'tool').map((m: any) => m.content), ['a', 'b', 'c'])
})
