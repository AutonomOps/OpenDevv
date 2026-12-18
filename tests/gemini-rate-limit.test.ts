/**
 * tests/gemini-rate-limit.test.ts
 *
 * Replays a recorded Gemini tool loop (tests/fixtures/gemini): a check_preview call with its thought signature, then
 * the free tier's per-minute 429 ("Please retry in 27.899661406s", RetryInfo "27s"), then an answer. The step that got
 * the 429 is sent again after the pause the server asked for, without running the tool a second time. A daily limit
 * or a quota of 0 in the same 429 shape fails at once.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { retryAfterSeconds } from '../packages/providers/src/clients/rateLimit'
import { ProviderError, failureKind } from '../packages/protocol/src/errors'
import { loopMethods } from '../packages/harness/src/loop'
import { priceFor } from '../packages/harness/src/models'

const fixture = (name: string) => readFileSync(new URL('./fixtures/gemini/' + name, import.meta.url), 'utf8')
const toolCall = fixture('tool-call.json')
const rateLimited = fixture('rate-limited.json')
const answer = fixture('answer.json')
const base = 'https://generativelanguage.googleapis.com/v1beta/openai'
const tools = [{ name: 'check_preview', description: 'Load the preview', input_schema: { type: 'object', properties: { entry: { type: 'string' } } }, readOnly: true }]
const prompt = { system: 'Build the app.', messages: [{ role: 'user', content: 'Build a school management app.' }], tools, max_tokens: 12000 }

function replay(replies: Array<[number, string]>) {
  const bodies: any[] = []
  globalThis.fetch = (async (url: string, init?: any) => {
    assert.equal(url, base + '/chat/completions')
    bodies.push(JSON.parse(init.body))
    const [status, body] = replies.shift()!
    return new Response(body, { status, headers: { 'content-type': 'application/json' } })
  }) as any
  return bodies
}

test('a 429 in the middle of a Gemini tool loop pauses as asked and resends the same step', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const bodies = replay([[200, toolCall], [429, rateLimited], [200, answer]])
  const ran: unknown[] = []
  const waits: unknown[] = []
  const client = openaiClient('gemini', base, 'offline-test-only', 'gemini-3.1-flash-lite')
  const result = await client.complete({
    ...prompt,
    onTool: async (_tool: unknown, input: unknown) => { ran.push(input); return { loaded: true, errors: [] } },
    // The pause starts right after this callback; move the mocked clock past it.
    onWait: (seconds: number, reason: string) => { waits.push([seconds, reason]); queueMicrotask(() => t.mock.timers.tick(seconds * 1000)) },
  } as any)
  assert.deepEqual(ran, [{ entry: 'index.html' }])
  assert.deepEqual(waits, [[28, 'Rate limited by the model API']])
  assert.equal(bodies.length, 3)
  // The resent step is the same request: the echoed call keeps Gemini's thought signature and the tool result follows.
  assert.deepEqual(bodies[2], bodies[1])
  const echoed = bodies[2].messages.at(-2).tool_calls[0]
  assert.equal(echoed.extra_content.google.thought_signature, JSON.parse(toolCall).choices[0].message.tool_calls[0].extra_content.google.thought_signature)
  assert.equal(bodies[2].messages.at(-1).role, 'tool')
  assert.equal(result.text, JSON.parse(answer).choices[0].message.content)
  assert.deepEqual(result.usage, { in: 6798 + 345, out: 18 + 397 })
})

test('a client reserved for one provider call reports the 429 without waiting', async () => {
  const bodies = replay([[429, rateLimited]])
  const client = openaiClient('gemini', base, 'offline-test-only', 'gemini-3.1-flash-lite', 1, { singleAttempt: true })
  const error = await client.complete({ ...prompt, onWait: () => assert.fail('No pause expected') } as any).catch(e => e)
  assert.ok(error instanceof ProviderError)
  assert.match(error.message, /^Google Gemini API 429: /)
  // One request, and nothing says it was waited on: the caller decides about a retry.
  assert.equal(bodies.length, 1)
  assert.equal(error.retried, false)
})

test('the recorded per-minute 429 asks for the longest of RetryInfo (27s) and its text (27.9s)', () => {
  assert.equal(retryAfterSeconds(null, rateLimited), 27.899661406)
})

/** The recorded 429 with its quota violation changed: derived for the test, as no daily limit was recorded live. */
function spent(change: Record<string, string>) {
  const body = JSON.parse(rateLimited)
  const quota = body[0].error.details.find((d: any) => d['@type'].endsWith('google.rpc.QuotaFailure'))
  Object.assign(quota.violations[0], change)
  return JSON.stringify(body)
}

test('a Gemini daily limit or a quota of 0 fails at once, though the 429 still carries RetryInfo', async () => {
  for (const [body, why] of [
    [spent({ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '500' }), 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'],
    [spent({ quotaValue: '0' }), 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier'],
  ]) {
    const bodies = replay([[429, body]])
    const client = openaiClient('gemini', base, 'offline-test-only', 'gemini-3.1-flash-lite')
    const error = await client.complete({ ...prompt, onWait: () => assert.fail('No pause expected') } as any).catch(e => e)
    assert.ok(error instanceof ProviderError)
    assert.equal(error.quota, true)
    assert.equal(failureKind(error), 'permanent')
    assert.equal(error.message, `The Google Gemini API quota is used up (${why}). Waiting will not help: check the plan, billing or spend limit for this key, or connect another model.`)
    assert.equal(bodies.length, 1)
  }
})

// A live Solo run hit the free tier's daily limit after 11 answered requests in one tool loop, and its spend read $0:
// the client handed usage back only with a finished loop. It now reports usage after each answer, and the engine counts
// what was answered when the loop fails.
test('a daily limit after answered requests still counts their tokens and cost', async () => {
  const bodies = replay([[200, toolCall], [429, spent({ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '500' })]])
  const usage: any[] = []
  const engine: any = {
    client: openaiClient('gemini', base, 'offline-test-only', 'gemini-3.1-flash-lite'),
    agentsMd: '', toolCount: 0, signal: new AbortController().signal, usage: { in: 0, out: 0, cost: 0, calls: 0, tools: 0 },
    checkAbort() {}, sleep: async () => {},
    runTool: async () => JSON.stringify({ loaded: true, errors: [] }),
    emit: (ev: any) => { if (ev.type === 'usage') usage.push(ev) },
  }
  const error = await loopMethods.call.call(engine, { agent: 'builder', ...prompt }).catch((e: any) => e)
  assert.ok(error instanceof ProviderError && error.quota)
  assert.equal(bodies.length, 2)
  // The recorded tool-call answer: 6798 tokens in, 18 out, at gemini-3.1-flash-lite's price.
  const price = priceFor('gemini-3.1-flash-lite', 'gemini')!
  assert.deepEqual([engine.usage.in, engine.usage.out], [6798, 18])
  assert.equal(engine.usage.cost, (6798 * price[0] + 18 * price[1]) / 1e6)
  assert.deepEqual(usage, [{ type: 'usage', ...engine.usage }])
})
