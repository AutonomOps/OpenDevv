import assert from 'node:assert/strict'
import test from 'node:test'
import { failureKind, ProviderError } from '../packages/protocol/src/errors'
import { ConflictError } from '../packages/workspaces/src/localfs'
import { loopMethods } from '../packages/harness/src/loop'
import { openaiClient } from '../packages/providers/src/clients/openai'

test('cancellation, access loss and conflicts retain their distinct recovery paths', () => {
  const conflict = new ConflictError('config', 'latest')
  assert.equal(failureKind(conflict), 'conflict')
  assert.equal(conflict.disk, 'latest')
  assert.equal(failureKind({ name: 'WriteConflictError' }), 'conflict')
  assert.equal(failureKind({ name: 'AccessLostError', reconnect: true }), 'access-lost')
  assert.equal(failureKind({ aborted: true }), 'cancelled')
  assert.equal(failureKind(new DOMException('Stopped', 'AbortError')), 'cancelled')
  assert.equal(failureKind({ rejected: true }), 'rejected')
  assert.equal(failureKind(null), 'unknown')
})

test('only transient provider failures retry even if the message suggests a timeout', async () => {
  const waits: number[] = []
  let status = 401
  let requests = 0
  const engine = {
    checkAbort() {}, emit() {}, sleep(ms: number) { waits.push(ms) },
    signal: new AbortController().signal, agentsMd: '', usage: { in: 0, out: 0, calls: 0, cost: 0 },
    client: openaiClient('openai', '', 'fixture', 'sample', 2, { transport: async () => {
      requests++
      if (status === 401) return new Response('network timeout', { status })
      if (status === 503) {
        status = 200
        return new Response('Busy', { status: 503 })
      }
      return Response.json({ choices: [{ message: { content: 'Recovered' } }] })
    } }),
  }
  const run = () => loopMethods.call.call(engine as any, { system: '', messages: [] })
  await assert.rejects(run, (e: unknown) => e instanceof ProviderError && failureKind(e) === 'permanent')
  assert.equal(requests, 1)
  status = 503
  assert.equal((await run()).text, 'Recovered')
  assert.deepEqual(waits, [12000])
  assert.equal(requests, 3)
})

test('a transient failure after tool dispatch cannot replay the side effect', async () => {
  let attempts = 0
  const engine = {
    checkAbort() {}, emit() {}, sleep() { assert.fail('must not restart the tool loop') },
    signal: new AbortController().signal, agentsMd: '', toolCount: 0,
    client: { async complete() {
      attempts++
      engine.toolCount++
      throw new ProviderError(503, 'overloaded')
    } },
  }
  await assert.rejects(loopMethods.call.call(engine as any, { system: '', messages: [] }), /overloaded/)
  assert.equal(attempts, 1)
})
