import assert from 'node:assert/strict'
import test from 'node:test'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { askStream } from '../packages/extras/src/stream'
import { failureKind } from '../packages/protocol/src/errors'

const route = { provider: 'openai', model: 'sample', apiKey: 'sample-key', openaiResponses: true }
const request = {
  system: 'Inspect the file.', messages: [{ role: 'user' as const, content: 'Read my notes' }],
  tools: [{ name: 'read_file', description: 'Read text', input_schema: { type: 'object' } }],
}
const encode = (event: object) => 'event: response\r\ndata: ' + JSON.stringify(event) + '\r\n\r\n'
const call = (id: number, path: string) => ({
  type: 'function_call', id: 'fc' + id, name: 'read_file', call_id: 'call' + id,
  arguments: JSON.stringify({ path }), status: 'completed',
})
const answer = (text: string) => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
const completed = (...output: object[]) => ({
  type: 'response.completed', response: { output, status: 'completed', usage: { input_tokens: 8, output_tokens: 3 } },
})
const start = (index: number, item: ReturnType<typeof call>) => ({
  type: 'response.output_item.added', output_index: index, item: { ...item, status: 'in_progress', arguments: '' },
})
const finish = (index: number, item: ReturnType<typeof call>) => ({
  type: 'response.output_item.done', output_index: index, item,
})
const chunk = (index: number, item: ReturnType<typeof call>, delta: string) => ({
  type: 'response.function_call_arguments.delta', output_index: index, item_id: item.id, delta,
})
const end = (index: number, item: ReturnType<typeof call>) => ({
  type: 'response.function_call_arguments.done', output_index: index, item_id: item.id, arguments: item.arguments,
})

// Reading one byte at a time forces a split inside CRLF, "data:" and UTF-8.
function fragmented(...events: object[]) {
  const bytes = new TextEncoder().encode(': heartbeat\r\n\r\n' + events.map(encode).join(''))
  let i = 0
  return new Response(new ReadableStream({
    pull(c) { if (i === bytes.length) c.close(); else c.enqueue(bytes.subarray(i, ++i)) },
  }))
}

test('Responses assembles interleaved tool arguments and replays reasoning with one result per ID', async t => {
  const a = call(1, 'résumé'), b = call(2, 'notes')
  const reasoning = { type: 'reasoning', id: 'rs', encrypted_content: 'opaque', summary: [] }
  const calls: string[] = [], sent: any[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer sample-key')
    sent.push(JSON.parse(String(init.body)))
    if (sent.length === 1) return fragmented(
      start(1, a), start(2, b), chunk(1, a, a.arguments.slice(0, 6)), chunk(2, b, b.arguments), end(2, b),
      chunk(1, a, a.arguments.slice(6)), end(1, a), finish(2, b), finish(1, a), completed(reasoning, a, b, b),
    )
    return fragmented(completed(answer('Read both')))
  })
  const result = await makeClient(route).complete({
    ...request, max_tokens: 512, onTool: async (tool, args) => {
      assert.equal(tool.name, 'read_file')
      calls.push(String(args.path))
      return { name: args.path }
    },
  })
  assert.deepEqual(calls, ['résumé', 'notes'])
  assert.deepEqual(result, { text: 'Read both', usage: { in: 16, out: 6 } })
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[0], {
    model: route.model, instructions: request.system, input: request.messages,
    max_output_tokens: 512, stream: true, store: false, include: ['reasoning.encrypted_content'],
    tools: [{ type: 'function', name: 'read_file', description: 'Read text', parameters: { type: 'object' }, strict: false }],
  })
  assert.deepEqual(sent[1].input, [...request.messages, reasoning, a, b,
    { type: 'function_call_output', call_id: 'call1', output: '{"name":"résumé"}' },
    { type: 'function_call_output', call_id: 'call2', output: '{"name":"notes"}' },
  ])
})

test('Responses rejects partial, failed and contradictory batches before dispatch and accepts a fresh retry', async t => {
  const a = call(1, 'notes')
  const first = [start(0, a), chunk(0, a, a.arguments), end(0, a)]
  const message = { type: 'response.output_item.added', output_index: 0, item: answer('No changes') }
  const cases = [
    first,
    [message, { ...message, type: 'response.output_item.done' }, completed(a)],
    [message, ...first, completed(a)],
    [...first, message, completed(a)],
    [...first, { type: 'error' }],
    [...first, { type: 'response.failed' }],
    [...first, { type: 'response.incomplete' }],
    [...first, finish(0, call(1, 'changed')), completed(a)],
    [...first, finish(0, { ...a, status: 'in_progress' }), completed(a)],
    [...first, finish(1, a), completed(a)],
    [...first, chunk(0, a, ' '), completed({ ...a, arguments: a.arguments + ' ' })],
    [...first, completed(call(1, 'changed'))],
    [...first, completed(a, call(1, 'changed'))],
    [start(0, a), chunk(0, a, '{'), end(0, a), completed(a)],
  ]
  const client = makeClient(route)
  let dispatches = 0, requests = 0
  const opts = { ...request, onTool: async () => { dispatches++; return 'notes' } }
  t.mock.method(globalThis, 'fetch', async () => {
    const events = cases[requests++]
    if (events) return fragmented(...events)
    return dispatches ? fragmented(completed(answer('OK'))) : fragmented(...first, completed(a))
  })
  for (const _events of cases) {
    await assert.rejects(client.complete(opts), /incomplete|conflicting/i)
    assert.equal(dispatches, 0)
  }
  assert.equal((await client.complete(opts)).text, 'OK')
  assert.equal(dispatches, 1)
  assert.equal(requests, cases.length + 2)
})

test('Responses answers an unknown tool and unreadable arguments with errors the model can correct, and keeps going', async t => {
  const good = call(1, 'notes')
  const unknown = { ...call(2, 'x'), name: 'delete_everything' }
  const broken = { ...call(3, 'y'), arguments: '{{{' }
  const sent: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    return sent.length === 1 ? fragmented(completed(good, unknown, broken)) : fragmented(completed(answer('Recovered')))
  })
  const ran: unknown[] = []
  const result = await makeClient(route).complete({ ...request, onTool: async (_tool, args) => { ran.push(args); return 'notes text' } })
  assert.equal(result.text, 'Recovered')
  assert.deepEqual(ran, [{ path: 'notes' }])
  const outputs = sent[1].input.filter((item: any) => item.type === 'function_call_output')
  assert.deepEqual(outputs.map((o: any) => o.call_id), ['call1', 'call2', 'call3'])
  assert.equal(outputs[0].output, 'notes text')
  assert.match(outputs[1].output, /^Error \[E_UNKNOWN_TOOL\]: There is no tool named "delete_everything"\. Valid tools: read_file/)
  assert.match(outputs[2].output, /^Error \[E_ARGS\]/)
})

test('Responses runs consecutive read-only calls side by side and reports each call\'s place in its batch', async t => {
  const tools = [
    { name: 'read_file', description: 'Read', input_schema: { type: 'object' }, readOnly: true },
    { name: 'write_file', description: 'Write', input_schema: { type: 'object' } },
  ]
  const write = { ...call(4, 'out'), name: 'write_file' }
  let requests = 0
  t.mock.method(globalThis, 'fetch', async () =>
    ++requests === 1 ? fragmented(completed(call(1, 'a'), call(2, 'b'), call(3, 'c'), write)) : fragmented(completed(answer('Done'))))
  let active = 0, most = 0
  const places: any[] = []
  const log: string[] = []
  const result = await makeClient(route).complete({
    ...request, tools, onTool: async (tool, args: any, at: any) => {
      places.push(at)
      if (tool.name === 'write_file') {
        assert.equal(active, 0, 'a write never overlaps a read')
        log.push('write')
        return 'wrote'
      }
      active++
      most = Math.max(most, active)
      await new Promise(resolve => setTimeout(resolve, 5))
      active--
      log.push('read ' + args.path)
      return 'read ' + args.path
    },
  })
  assert.equal(result.text, 'Done')
  assert.equal(most, 3)
  assert.equal(log.at(-1), 'write')
  assert.deepEqual(places.map(p => p.seq).sort(), [0, 1, 2, 3])
  assert.equal(new Set(places.map(p => p.batch)).size, 1)
})

test('Responses cancellation releases an open reader and prevents pending tool dispatch', async t => {
  const controller = new AbortController()
  const a = call(1, 'notes')
  let calls = 0, cancelled = false
  const ready = Promise.withResolvers<void>()
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.signal, controller.signal)
    return new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode([start(0, a), chunk(0, a, a.arguments), end(0, a)].map(encode).join('')))
      },
      pull() { ready.resolve() },
      cancel() { cancelled = true },
    }))
  })
  const pending = makeClient(route).complete({ ...request, signal: controller.signal, onTool: async () => { calls++; return '' } })
  await ready.promise
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(cancelled, true)
  assert.equal(calls, 0)
})

test('Responses keeps credentials on the catalog endpoint and classifies HTTP errors without leaking the body', async t => {
  let sent = 0
  t.mock.method(globalThis, 'fetch', async () => { sent++; return new Response('sample-key', { status: 429 }) })
  await assert.rejects(makeClient({ ...route, baseUrl: 'https://example.org/v1' }).complete(request), /endpoint/)
  await assert.rejects(makeClient({ ...route, apiKey: '' }).complete(request), /key/)
  assert.equal(sent, 0)
  await assert.rejects(makeClient(route).complete(request), error =>
    failureKind(error) === 'retryable' && error instanceof Error && !error.message.includes(route.apiKey))
  assert.equal(sent, 1)
})

test('Extras publishes Responses text before completion and does not retry a failed stream as Chat', async t => {
  const window = { parent: null } as any
  window.parent = window
  Object.assign(globalThis, { window })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  const delta = { type: 'response.output_text.delta', delta: 'Hello' }
  const updates: string[] = []
  let calls = 0
  let stream: ReadableStreamDefaultController
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    if (calls++) return fragmented(delta, { type: 'response.failed' })
    return new Response(new ReadableStream({ start(c) {
      stream = c
      c.enqueue(new TextEncoder().encode(encode(delta)))
    } }))
  })
  const opts = { system: '', prompt: 'Hello', onDelta(text: string) {
    updates.push(text)
    if (calls === 1 && text === 'Hello') stream.enqueue(new TextEncoder().encode(encode(completed(answer('Hello!')))))
  } }
  const result = await askStream(opts, route as any)
  assert.equal(result.text, 'Hello!')
  assert.deepEqual(updates, ['Hello', 'Hello!'])
  await assert.rejects(askStream(opts, route as any), /incomplete/)
  assert.equal(calls, 2)
})
