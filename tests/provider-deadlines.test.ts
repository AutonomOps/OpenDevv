import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { listModels, runDoctor } from '../packages/providers/src/diagnostics/doctor'
import { providerById } from '../packages/providers/src/providers'

const target = { p: providerById('llamacpp')!, base: 'http://localhost:8080/v1', key: '', model: 'local', origin: 'https://workspace.example' }

// Record outstanding deadlines rather than sleeping through a full local model timeout.
function clock(t: TestContext) {
  const pending = new Map<() => void, number>()
  t.mock.method(globalThis, 'setTimeout', (fn: () => void, ms: number) => {
    pending.set(fn, ms)
    return fn
  })
  t.mock.method(globalThis, 'clearTimeout', (fn: () => void) => pending.delete(fn))
  return pending
}

test('successful discovery, chat and tool probes release their deadlines', async t => {
  const pending = clock(t)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'local' }] })
    const message = JSON.parse(String(init.body)).tools
      ? { tool_calls: [{ id: 'call', type: 'function', function: { name: 'get_time', arguments: '{}' } }] }
      : { content: 'OK' }
    return Response.json({ choices: [{ message }] })
  })
  assert.deepEqual(await listModels(target), { ids: ['local'] })
  const result = await runDoctor(target)
  assert.equal(result.ok, true)
  assert.equal(result.toolMode, 'native')
  assert.equal(pending.size, 0)
})

test('a failed fetch and a successful opaque retry leave no reachability timers', async t => {
  const pending = clock(t)
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.mode === 'no-cors') return new Response()
    throw new TypeError('Failed to fetch')
  })
  const result = await runDoctor(target)
  assert.match(result.checks[0].label, /CORS/)
  assert.equal(pending.size, 0)
})

test('discovery aborts at nine seconds even when the transport ignores cancellation', async t => {
  const pending = clock(t)
  let signal: AbortSignal | null | undefined
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    signal = init.signal
    return new Promise<Response>(() => {})
  })
  const result = listModels(target)
  assert.deepEqual([...pending.values()], [9000])
  assert.equal(signal?.aborted, false)
  for (const expire of pending.keys()) expire()
  assert.equal(signal?.aborted, true)
  assert.deepEqual(await result, { ids: [], error: 'No answer within 9 s.' })
  assert.equal(pending.size, 0)
})
