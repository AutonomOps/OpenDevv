import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { runDoctor } from '../packages/providers/src/diagnostics/doctor'
import { providerById } from '../packages/providers/src/providers'

function probe(t: TestContext, id = 'llamacpp') {
  const p = providerById(id)!
  const target = { p, base: p.base ?? '', key: p.keyOptional ? '' : 'fixture', model: 'local', origin: 'https://workspace.example' }
  const replies: Response[] = []
  const posts: { tools?: unknown }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'local' }] })
    posts.push(JSON.parse(String(init.body)))
    return replies.shift() ?? new Response('Unexpected request', { status: 500 })
  })
  return {
    posts,
    async run(...responses: Response[]) {
      posts.length = 0
      replies.push(...responses)
      const result = await runDoctor(target)
      assert.equal(replies.length, 0)
      return result
    },
  }
}

const completion = (message: unknown) => Response.json({ choices: [{ message }] })
const tool = { id: 'call', type: 'function', function: { name: 'get_time', arguments: '{}' } }

test('a successful HTTP response needs an answer before the tools probe can start', async t => {
  const { run, posts } = probe(t)
  for (const response of [
    completion({}), completion({ content: '  ', reasoning_content: 'thinking' }), completion({ content: { text: 'OK' } }),
    completion({ content: [null, { type: 'text', text: 1 }] }), Response.json(null), new Response('<html>'),
  ]) {
    const result = await run(response)
    assert.equal(result.ok, false)
    assert.equal(result.checks.at(-1)?.id, 'chat')
    assert.equal(result.checks.at(-1)?.state, 'fail')
    assert.equal(result.toolMode, undefined)
    assert.equal(posts.length, 1)
  }
  const ready = await run(completion({ content: [{ type: 'text', text: 'OK' }] }), completion({ tool_calls: [tool] }))
  assert.equal(ready.toolMode, 'native')
  assert.equal(posts.length, 2)
  assert.equal(posts[0].tools, undefined)
  assert.ok(posts[1].tools)
})

test('Messages needs a visible text block and ignores reasoning before the answer', async t => {
  const { run } = probe(t, 'anthropic')
  const hidden = { type: 'thinking', thinking: 'internal' }
  for (const response of [Response.json({ content: [hidden] }), Response.json({ content: [{ type: 'text', text: {} }] }), new Response('invalid')]) {
    assert.equal((await run(response)).checks.at(-1)?.state, 'fail')
  }
  const ready = await run(Response.json({ content: [hidden, { type: 'text', text: 'OK' }] }))
  assert.equal(ready.ok, true)
  assert.match(ready.checks.at(-1)!.detail, /OK/)
  assert.doesNotMatch(ready.checks.at(-1)!.detail, /internal/)
})

test('only the requested native function with usable arguments enables native mode', async t => {
  const { run } = probe(t)
  for (const calls of [
    undefined, [null], [{}], 'invalid', [tool, {}], [{ ...tool, id: '' }], [{ ...tool, type: 'custom' }],
    [{ ...tool, function: { ...tool.function, name: 'other' } }],
    ...['{', [], 'null', { unexpected: 1 }].map(args => [{ ...tool, function: { ...tool.function, arguments: args } }]),
  ]) {
    const result = await run(completion({ content: 'OK' }), completion({ content: '12:00', tool_calls: calls }))
    assert.equal(result.ok, true)
    assert.equal(result.toolMode, 'json', JSON.stringify(calls))
    assert.equal(result.checks.at(-1)?.state, 'warn')
  }
  const malformed = await run(completion({ content: 'OK' }), new Response('invalid'))
  assert.equal(malformed.toolMode, 'json')
  assert.doesNotMatch(malformed.checks.at(-1)!.detail, /HTTP (0|200)/)
  for (const args of [{}, '{}']) {
    const result = await run(completion({ content: 'OK' }), completion({ tool_calls: [{ ...tool, function: { ...tool.function, arguments: args } }] }))
    assert.equal(result.toolMode, 'native')
    assert.equal(result.checks.at(-1)?.state, 'ok')
  }
})
