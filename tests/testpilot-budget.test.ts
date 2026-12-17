import assert from 'node:assert/strict'
import test from 'node:test'
import { reserve, type PlannedCall } from '../packages/extras/src/testpilot/budget'
import { askStream } from '../packages/extras/src/stream'
import { ask } from '../packages/extras/src/ai'
import { DEFAULT_SETTINGS } from '../packages/renderer/src/store/constants'

const request: PlannedCall = { system: 'Test', prompt: 'Olá', history: [], maxTokens: 7000 }
const route = { ...DEFAULT_SETTINGS, provider: 'anthropic' as const, apiKey: 'fixture', model: 'claude-sonnet-5-5' }

test('whole-action ceiling includes UTF-8, framing, every batch and all output tokens', () => {
  const bytes = Buffer.byteLength(JSON.stringify([{ role: 'system', content: 'Test' }, { role: 'user', content: 'Olá' }]))
  const amount = 2 * ((bytes + 256) * 2 + 7000 * 10)
  const budget = (delta: number, calls = [request, request]) =>
    reserve(((amount + delta) / 1e6).toFixed(6), route.provider, route.model, calls)
  assert.throws(() => budget(-1), /Nothing was sent/)
  assert.deepEqual(budget(0), { reservedProvider: route.provider, model: route.model })
  assert.deepEqual(budget(1), budget(0))
  const revision: PlannedCall = { ...request, history: [{ role: 'assistant', content: 'Tests so far' }] }
  assert.throws(() => budget(0, [request, revision]), /Nothing was sent/)
})

test('blank opts out, but malformed limits, zero and unpriced routes fail closed', () => {
  assert.deepEqual(reserve('', 'ollama', 'local', [request]), {})
  for (const input of [' ', '0.0000009', '-1', '1e4', 'NaN', '1..5', 'Infinity', '1,2']) {
    assert.throws(() => reserve(input, route.provider, route.model, [request]), /USD limit/)
  }
  assert.throws(() => reserve('0', route.provider, route.model, [request]), /Nothing was sent/)
  for (const [provider, model] of [['openai', 'unpriced'], ['custom', route.model], ['anthropic', 'gpt-6.2-sol'], ['openai', 'gpt-/claude-sonnet-5-5']]) {
    assert.throws(() => reserve('5', provider, model, [request]), /No list price/)
  }
  assert.equal(reserve('.5', 'deepseek', 'deepseek-v4-pro', [request]).reservedProvider, 'deepseek')
})

test('reserved calls reject route changes and never replay transport or adapter failures', async t => {
  const w = {} as { parent?: unknown }
  w.parent = w
  Object.defineProperty(globalThis, 'window', { configurable: true, value: w })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('network timeout max_completion_tokens', { status: 400 }))
  const options = { ...request, ...reserve('1', route.provider, route.model, [request]), onDelta() {} }
  const other = { ...route, provider: 'openai' as const, model: 'gpt-6.2-sol' }
  await assert.rejects(askStream(options, other), /connection changed/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(askStream(options, route), /400/)
  assert.equal(fetch.mock.callCount(), 1)
  await assert.rejects(ask(options, route), /400/)
  assert.equal(fetch.mock.callCount(), 2)
  await assert.rejects(ask({ ...request, ...reserve('1', other.provider, other.model, [request]) }, other), /400/)
  assert.equal(fetch.mock.callCount(), 3)
})

test('an accepted browser stream needs a terminal event, even before the first delta', async t => {
  const w = {} as { parent?: unknown }
  w.parent = w
  Object.defineProperty(globalThis, 'window', { configurable: true, value: w })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  let payload = ''
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    assert.equal(body.model === route.model ? body.max_tokens : body.max_completion_tokens, request.maxTokens)
    return new Response(payload)
  })
  for (const target of [route, { ...route, provider: 'openai' as const, model: 'gpt-6.2-sol' }]) {
    const event = target.provider === 'anthropic'
      ? { type: 'content_block_delta', delta: { text: 'half' } }
      : { choices: [{ delta: { content: 'half' } }] }
    for (const reservation of [{}, reserve('1', target.provider, target.model, [request])]) {
      for (payload of ['', 'data: ' + JSON.stringify(event) + '\n\n']) {
        const before = fetch.mock.callCount()
        await assert.rejects(askStream({ ...request, ...reservation, onDelta() {} }, target), /interrupted/)
        assert.equal(fetch.mock.callCount(), before + 1)
      }
    }
  }
})

test('a permanent HTTP rejection overrides retry hints in the body', async t => {
  const w = {} as { parent?: unknown }
  w.parent = w
  Object.defineProperty(globalThis, 'window', { configurable: true, value: w })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('stream network timeout', { status: 401 }))
  const target = { ...route, provider: 'openai' as const }
  await assert.rejects(askStream({ ...request, onDelta() {} }, target), { status: 401 })
  await assert.rejects(ask(request, target), { status: 401 })
  assert.equal(fetch.mock.callCount(), 2)
})
