import assert from 'node:assert/strict'
import test from 'node:test'
import { enhancePrompt } from '../packages/harness/src/context/enhancer'

test('a repaired brief includes the tokens spent on its malformed first reply', async () => {
  const replies = [
    { text: 'Malformed JSON', usage: { in: 18, out: 7 } },
    { text: '{"enhanced":"Check the profile load once per session."}', usage: { in: 24, out: 12 } },
  ]
  const result = await enhancePrompt({ complete: async () => replies.shift() }, 'Reduce sign-in latency')
  assert.equal(result.brief.enhanced, 'Check the profile load once per session.')
  assert.deepEqual(result.usage, { in: 42, out: 19, estimated: false })
})

test('a template brief keeps partial and estimated usage, even if no reply parsed', async () => {
  const replies = [{ text: 'oops' }, { text: 'oops', usage: { in: 24, out: 10 } }]
  const result = await enhancePrompt({ complete: async () => replies.shift() }, 'Reduce sign-in latency')
  assert.ok('fallback' in result.brief && result.brief.fallback)
  assert.equal(result.usage.out, 11)
  assert.ok(result.usage.in > 24)
  assert.equal(result.usage.estimated, true)
})

test('overload waits only before the next attempt, then stops immediately', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const result = enhancePrompt({
    async complete() { calls++; throw new Error('Rate limit') },
  }, 'Analyze latency')
  await Promise.resolve()
  assert.equal(calls, 1)
  t.mock.timers.tick(8000)
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(calls, 2)
  t.mock.timers.tick(16000)
  assert.deepEqual((await result).usage, { in: 0, out: 0, estimated: false })
  assert.equal(calls, 3)
})

test('a stop before or during backoff cannot dispatch another enhancement', async () => {
  for (const stopBefore of [true, false]) {
    const controller = new AbortController()
    if (stopBefore) controller.abort()
    let calls = 0
    const result = enhancePrompt({
      async complete() { calls++; throw new Error('Rate limit') },
    }, 'Measure latency', { signal: controller.signal })
    await Promise.resolve()
    if (!stopBefore) controller.abort()
    await assert.rejects(result, stopBefore ? { name: 'AbortError' } : { aborted: true })
    assert.equal(calls, stopBefore ? 0 : 1)
  }
})
