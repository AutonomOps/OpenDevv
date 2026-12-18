/**
 * tests/rate-limit.test.ts
 *
 * Refused model requests across the clients (packages/providers/src/clients/rateLimit.ts): a used-up quota fails at
 * once, a 429 pauses only as long as the API asks (at least 1 s, three times in a row), a 429 that asks for more than
 * a minute fails at once and says how long, and a 429 that says nothing about when to retry gets no pause. The engine
 * loop, the enhancer and ask() do not wait again on a 429 the client waited on, and keep their retry for any other
 * failure. Error bodies are the shapes the providers document. The wait rows in the stream: tests/wait-rows.test.ts.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { RATE_WAITS, RATE_WAIT_BOUND, longWaitError, pauseForRateLimit, quotaError, quotaReason, retryAfterSeconds } from '../packages/providers/src/clients/rateLimit'
import { ProviderError, failureKind } from '../packages/protocol/src/errors'
import { loopMethods } from '../packages/harness/src/loop'
import { enhancePrompt } from '../packages/harness/src/context/enhancer'
import { ask } from '../packages/extras/src/ai'
import { Store } from '../packages/renderer/src/store/Store'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'

const geminiPerMinute = readFileSync(new URL('./fixtures/gemini/rate-limited.json', import.meta.url), 'utf8')
// OpenAI: developers.openai.com/api/docs/guides/error-codes; Anthropic: platform.claude.com/docs/en/api/rate-limits.
const openaiQuota = JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', param: null, code: 'insufficient_quota' } })
const openaiRate = JSON.stringify({ error: { message: 'Rate limit reached for requests per min (RPM). Please try again in 1.5s.', type: 'requests', param: null, code: 'rate_limit_exceeded' } })
const anthropicCap = JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'You have reached your API usage limits: your organization has crossed its monthly API usage threshold. You will regain access on 2027-01-01 at 00:00 UTC.', details: { error_code: 'enforced_spend_limit_reached' } } })
const anthropicBilling = JSON.stringify({ type: 'error', error: { type: 'billing_error', message: 'There is an issue with your billing or payment information.' } })
const anthropicLimit = JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.' } })
const anthropicRate = JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'Number of requests has exceeded your per-minute rate limit.' } })
const anthropicReply = { content: [{ type: 'text', text: 'Ready' }], stop_reason: 'end_turn', usage: { input_tokens: 3, output_tokens: 1 } }
const responsesReply = 'data: ' + JSON.stringify({ type: 'response.completed', response: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Ready' }] }], usage: { input_tokens: 3, output_tokens: 1 } } }) + '\n\n'
const request = { system: 'Answer.', messages: [{ role: 'user' as const, content: 'Ready?' }], max_tokens: 64 }

/** Serves the replies in order (the last one again when they run out) and keeps the bodies sent. */
function serve(t: any, ...replies: Array<() => Response>) {
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: any) => {
    sent.push(String(init.body))
    return (replies.length > 1 ? replies.shift()! : replies[0])()
  })
  return sent
}
const reply = (status: number, body: string, headers: Record<string, string> = {}) => () => new Response(body, { status, headers })

/** onWait for a client on the mocked clock: records the pause and moves the clock past it. */
function waiter(t: any) {
  const waits: number[] = []
  return { waits, onWait: (seconds: number) => { waits.push(seconds); queueMicrotask(() => t.mock.timers.tick(seconds * 1000)) } }
}

test('the wait comes from retry-after-ms, Retry-After in seconds or as a date, RetryInfo or the message', () => {
  const now = Date.parse('2026-12-18T10:00:00Z')
  assert.equal(retryAfterSeconds(new Headers({ 'retry-after': '7' }), '', now), 7)
  assert.equal(retryAfterSeconds(new Headers({ 'retry-after': 'Fri, 18 Dec 2026 10:00:30 GMT' }), '', now), 30)
  assert.equal(retryAfterSeconds(new Headers({ 'retry-after-ms': '1500' }), '', now), 1.5)
  assert.equal(retryAfterSeconds(null, geminiPerMinute), 27.899661406)
  assert.equal(retryAfterSeconds(null, openaiRate), 1.5)
  assert.equal(retryAfterSeconds(null, 'Please try again in 384ms.'), 0.384)
  assert.equal(retryAfterSeconds(null, 'Please try again in 6m0s.'), 360)
  // The longest wait any of them asks for wins.
  assert.equal(retryAfterSeconds(new Headers({ 'retry-after': '40' }), geminiPerMinute), 40)
  assert.equal(retryAfterSeconds(new Headers({ 'retry-after': 'soon' }), 'Too many requests'), undefined)
  assert.equal(retryAfterSeconds(undefined, anthropicRate), undefined)
})

test('quota and billing refusals are told apart from rate limits by their documented codes', () => {
  assert.equal(quotaReason(429, openaiQuota), 'insufficient_quota')
  for (const code of ['credit_balance_exhausted', 'project_spend_limit_exceeded', 'organization_spend_limit_exceeded'])
    assert.equal(quotaReason(429, JSON.stringify({ error: { message: 'Billing', type: 'invalid_request_error', code } })), code)
  assert.equal(quotaReason(429, anthropicCap), 'enforced_spend_limit_reached')
  assert.equal(quotaReason(402, anthropicBilling), 'billing_error')
  assert.equal(quotaReason(400, anthropicLimit), 'spend limit')
  assert.equal(quotaReason(402, 'Payment required'), 'HTTP 402')
  // Limits that refill: OpenAI's rate_limit_exceeded, Anthropic's rate_limit_error, Gemini's per-minute quota.
  for (const body of [openaiRate, anthropicRate, geminiPerMinute, 'Too many requests']) assert.equal(quotaReason(429, body), '')
  const error = quotaError('OpenAI API', 429, 'insufficient_quota')
  assert.equal(error.message, 'The OpenAI API quota is used up (insufficient_quota). Waiting will not help: check the plan, billing or spend limit for this key, or connect another model.')
  assert.equal(failureKind(error), 'permanent')
})

test('a 429 that says when to retry pauses that long, at least 1 s, and fails at once when it asks for more than a minute', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { waits, onWait } = waiter(t)
  const pause = (status: number, headers: Record<string, string>, body = '', step = {}) =>
    pauseForRateLimit(status, new Headers(headers), body, { label: 'Google Gemini', waits: 0, onWait, ...step })
  assert.equal(await pause(429, { 'retry-after-ms': '200' }), true)
  // A date already past allows a resend now: the 1 s floor is the smallest backoff, kept on purpose.
  assert.equal(await pause(429, { 'retry-after': new Date(Date.now() - 5000).toUTCString() }), true)
  assert.equal(await pause(429, { 'retry-after': '60' }), true)
  assert.deepEqual(waits, [1, 1, 60])
  // An hourly or daily limit: no pause and no resend could help, so the error says how long the API asks to wait.
  for (const [asked, said] of [['61', '61 seconds'], ['360', 'about 6 minutes'], ['3600', 'about 60 minutes'], ['86400', 'about 24 hours']]) {
    const error = await pause(429, { 'retry-after': asked }).catch(e => e)
    assert.ok(error instanceof ProviderError && !error.retried)
    assert.equal(error.message, `The Google Gemini API asks to wait ${said} before the next request, longer than OpenDevv pauses for a rate limit. Try again later or connect another model.`)
    assert.equal(error.retryAfter, Number(asked))
    assert.equal(failureKind(error), 'permanent')
  }
  // The same for a request reserved for one call, and after the pauses are used up.
  await assert.rejects(pause(429, { 'retry-after': '3600' }, '', { singleAttempt: true }), { retryAfter: 3600 })
  await assert.rejects(pause(429, {}, 'Please try again in 6m0s.', { waits: RATE_WAITS }), { retryAfter: 360 })
  assert.equal(await pause(429, {}, 'Too many requests'), false)
  assert.equal(await pause(503, { 'retry-after': '5' }), false)
  assert.equal(await pause(429, { 'retry-after': '5' }, openaiQuota), false)
  assert.equal(await pause(429, { 'retry-after': '5' }, '', { waits: RATE_WAITS }), false)
  assert.equal(await pause(429, { 'retry-after': '5' }, '', { singleAttempt: true }), false)
  assert.deepEqual(waits, [1, 1, 60])
})

test('a stop during a pause ends it at once', async () => {
  const controller = new AbortController()
  const pending = pauseForRateLimit(429, new Headers({ 'retry-after': '30' }), '', { label: 'Google Gemini', waits: 0, signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('Chat fails at once on a used-up OpenAI quota and marks an error it already waited on', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const client = makeClient({ provider: 'openai', model: 'sample', apiKey: 'fixture' })
  let sent = serve(t, reply(429, openaiQuota))
  const { waits, onWait } = waiter(t)
  const spent = await client.complete({ ...request, onWait }).catch(e => e)
  assert.ok(spent instanceof ProviderError && spent.quota && !spent.retried)
  assert.match(spent.message, /^The OpenAI API quota is used up \(insufficient_quota\)\./)
  assert.equal(sent.length, 1)
  ;(globalThis.fetch as any).mock.restore()
  sent = serve(t, reply(429, openaiRate))
  const limited = await client.complete({ ...request, onWait }).catch(e => e)
  assert.ok(limited instanceof ProviderError && limited.retried && !limited.quota)
  assert.equal(limited.status, 429)
  assert.deepEqual(waits, [2, 2, 2])
  assert.equal(sent.length, 1 + RATE_WAITS)
})

test('a server error after a pause is not marked as waited on, in the same step or a later one', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const client = makeClient({ provider: 'openai', model: 'sample', apiKey: 'fixture' })
  const { waits, onWait } = waiter(t)
  const unavailable = reply(503, JSON.stringify({ error: { message: 'The server is overloaded.', type: 'server_error' } }))
  // Chat, Messages and Responses: paused, then the server failed in the same step.
  const routes = [{ provider: 'openai', model: 'sample' }, { provider: 'anthropic', model: 'claude-haiku-4-5' }, { provider: 'openai', model: 'sample', openaiResponses: true }]
  for (const route of routes) {
    const sent = serve(t, reply(429, openaiRate, { 'retry-after': '2' }), unavailable)
    const same = await makeClient({ ...route, apiKey: 'fixture' }).complete({ ...request, onWait }).catch(e => e)
    assert.ok(same instanceof ProviderError && !same.retried, route.provider)
    assert.equal(same.status, 503)
    assert.equal(failureKind(same), 'retryable')
    assert.equal(sent.length, 2)
    ;(globalThis.fetch as any).mock.restore()
  }
  // A paused step got its answer (a tool call, which ran); the next step's 503 is a new failure.
  const toolCall = { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'note', arguments: '{}' } }] } }], usage: { prompt_tokens: 3, completion_tokens: 1 } }
  const sent = serve(t, reply(429, openaiRate), () => Response.json(toolCall), unavailable)
  const tools = [{ name: 'note', description: 'Take a note', input_schema: { type: 'object', properties: {} } }]
  const later = await client.complete({ ...request, tools, onTool: async () => 'Noted', onWait } as any).catch(e => e)
  assert.ok(later instanceof ProviderError && !later.retried)
  assert.equal(later.status, 503)
  assert.equal(sent.length, 3)
  assert.deepEqual(waits, [2, 2, 2, 2])
})

test('Anthropic pauses as retry-after asks, fails at once on billing and spend limits, and never resends a reserved call', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const route = { provider: 'anthropic', model: 'claude-haiku-4-5', apiKey: 'fixture' }
  let sent = serve(t, reply(429, anthropicRate, { 'retry-after': '7' }), () => Response.json(anthropicReply))
  const { waits, onWait } = waiter(t)
  assert.equal((await makeClient(route).complete({ ...request, onWait })).text, 'Ready')
  assert.deepEqual(waits, [7])
  assert.equal(sent.length, 2)
  assert.equal(sent[1], sent[0])
  ;(globalThis.fetch as any).mock.restore()
  for (const [status, body, why] of [[402, anthropicBilling, 'billing_error'], [429, anthropicCap, 'enforced_spend_limit_reached'], [400, anthropicLimit, 'spend limit']] as const) {
    sent = serve(t, reply(status, body))
    const error = await makeClient(route).complete({ ...request, onWait }).catch(e => e)
    assert.equal(error.message, `The Anthropic API quota is used up (${why}). Waiting will not help: check the plan, billing or spend limit for this key, or connect another model.`)
    assert.equal(sent.length, 1)
    ;(globalThis.fetch as any).mock.restore()
  }
  sent = serve(t, reply(429, anthropicRate, { 'retry-after': '7' }))
  await assert.rejects(makeClient(route, undefined, true).complete({ ...request, onWait }), { status: 429, retried: false })
  assert.equal(sent.length, 1)
  assert.deepEqual(waits, [7])
})

test('Responses reads the error body only to pause or to report a used-up quota', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const route = { provider: 'openai', model: 'sample', apiKey: 'fixture', openaiResponses: true }
  let sent = serve(t, reply(429, openaiRate, { 'retry-after-ms': '1500' }), reply(200, responsesReply))
  const { waits, onWait } = waiter(t)
  assert.equal((await makeClient(route).complete({ ...request, onWait })).text, 'Ready')
  assert.deepEqual(waits, [2])
  assert.equal(sent.length, 2)
  ;(globalThis.fetch as any).mock.restore()
  sent = serve(t, reply(429, openaiQuota))
  const error = await makeClient(route).complete({ ...request, onWait }).catch(e => e)
  assert.ok(error instanceof ProviderError && error.quota)
  assert.match(error.message, /^The OpenAI API quota is used up \(insufficient_quota\)\./)
  assert.doesNotMatch(error.message, /exceeded your current quota/)
  ;(globalThis.fetch as any).mock.restore()
  sent = serve(t, reply(429, openaiRate, { 'retry-after-ms': '1500' }))
  await assert.rejects(makeClient(route, undefined, true).complete({ ...request, onWait }), { status: 429, message: 'OpenAI Responses HTTP 429' })
  assert.equal(sent.length, 1)
  assert.deepEqual(waits, [2])
})

/** The engine's model call (harness/src/loop.ts) around a real Gemini client; every wait goes on the mocked clock. */
async function loopWaits(t: any, ...replies: Array<() => Response>) {
  const sent = serve(t, ...replies)
  const waited: number[] = []
  const engine: any = {
    client: openaiClient('gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'offline-test-only', 'gemini-3.1-flash-lite'),
    agentsMd: '', toolCount: 0, signal: new AbortController().signal, usage: { in: 0, out: 0, cost: 0, calls: 0, tools: 0 },
    checkAbort() {},
    // A client pause runs on the mocked clock; the loop's own waits go through sleep.
    emit(ev: any) { if (ev.type === 'wait') { waited.push(ev.seconds); queueMicrotask(() => t.mock.timers.tick(ev.seconds * 1000)) } },
    sleep: async () => {},
  }
  const error = await loopMethods.call.call(engine, { agent: 'builder', ...request, tools: [] }).catch((e: any) => e)
  ;(globalThis.fetch as any).mock.restore()
  return { error, waited, total: waited.reduce((a, b) => a + b, 0), requests: sent.length }
}

const bare = reply(429, JSON.stringify([{ error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } }]))
const asksAMinute = reply(429, anthropicRate, { 'retry-after': '60' })
const loop = [12, 25, 40, 60]

test('the loop does not wait again on a 429 the client waited on: 317 s at most while the API answers 429', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  // Worst case: four refusals that name no wait (the loop waits), then the client's three longest pauses.
  const worst = await loopWaits(t, bare, bare, bare, bare, asksAMinute)
  assert.deepEqual(worst.waited, [...loop, 60, 60, 60])
  assert.equal(worst.total, 137 + RATE_WAIT_BOUND)
  assert.equal(worst.total, 317)
  assert.equal(worst.requests, 4 + 1 + RATE_WAITS)
  assert.ok(worst.error.retried)
  // The client waited from the first refusal: the loop adds nothing.
  const paused = await loopWaits(t, asksAMinute)
  assert.deepEqual(paused.waited, [60, 60, 60])
  assert.equal(paused.requests, 1 + RATE_WAITS)
  // An hourly limit: one request, no wait, and the error says how long.
  const hourly = await loopWaits(t, reply(429, anthropicRate, { 'retry-after': '3600' }))
  assert.deepEqual(hourly.waited, [])
  assert.equal(hourly.requests, 1)
  assert.equal(hourly.error.retryAfter, 3600)
  assert.match(hourly.error.message, /asks to wait about 60 minutes/)
  // No refusal names a wait: only the loop's own schedule, as before.
  const silent = await loopWaits(t, bare)
  assert.deepEqual(silent.waited, loop)
  assert.equal(silent.requests, 5)
  assert.equal(failureKind(silent.error), 'retryable')
  // A used-up quota: no wait at all.
  const spent = await loopWaits(t, reply(429, openaiQuota))
  assert.deepEqual(spent.waited, [])
  assert.equal(spent.requests, 1)
  assert.ok(spent.error.quota)
})

test('a server error after the client pauses keeps the loop retry: 1037 s at most, every wait shown', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const unavailable = reply(503, 'Service unavailable')
  // Every attempt: three asked-for pauses of a minute, then a server error.
  const attempts = await loopWaits(t, ...Array.from({ length: loop.length + 1 }, () => [asksAMinute, asksAMinute, asksAMinute, unavailable]).flat())
  assert.deepEqual(attempts.waited, [60, 60, 60, 12, 60, 60, 60, 25, 60, 60, 60, 40, 60, 60, 60, 60, 60, 60, 60])
  assert.equal(attempts.total, (loop.length + 1) * RATE_WAIT_BOUND + 137)
  assert.equal(attempts.total, 1037)
  assert.equal(attempts.requests, (loop.length + 1) * (1 + RATE_WAITS))
  assert.equal(attempts.error.status, 503)
  assert.equal(attempts.error.retried, false)
})

test('the enhancer does not retry a refusal the client waited on, a used-up quota or a long wait', async () => {
  for (const error of [new ProviderError(429, 'Google Gemini API 429: Too many requests', { retried: true }), quotaError('Google Gemini', 429, 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'), longWaitError('Google Gemini', 3600)]) {
    let calls = 0
    const result = await enhancePrompt({ async complete() { calls++; throw error } }, 'Build a school app')
    assert.equal(calls, 1)
    assert.equal((result.brief as any).fallback, true)
  }
})

test('the enhancer passes the client pauses to onWait, so its step can show them', async () => {
  const heard: unknown[] = []
  const client = {
    async complete(req: any) {
      req.onWait?.(28, 'Rate limited by the model API')
      return { text: 'Not a brief', usage: { in: 1, out: 1 } }
    },
  }
  await enhancePrompt(client, 'Build a school app', { onWait: (seconds: number, reason: string) => heard.push([seconds, reason]) })
  assert.deepEqual(heard[0], [28, 'Rate limited by the model API'])
})

test('the build brief step shows the pause while the enhancer waits', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const brief = JSON.stringify({ title: 'School management app', enhanced: 'Build a school management app.', keywords: ['school'] })
  serve(t, reply(429, openaiRate), () => Response.json({ choices: [{ message: { role: 'assistant', content: brief } }], usage: { prompt_tokens: 3, completion_tokens: 1 } }))
  // Only the preparation before the agents runs here.
  t.mock.method(Store.prototype, 'startRun', async () => {})
  const session: any = { blocks: [], turns: [], usage: { in: 0, out: 0, cost: 0 } }
  const shown: string[] = []
  const store = Object.assign(Object.create(OpenDevvStore.prototype), {
    es: { enhance: true }, ws: { id: 'school', kind: 'cloud', snapshot: () => new Map() }, eui: {}, graphOn: () => false,
    runSettings: () => ({ provider: 'openai', model: 'sample', apiKey: 'fixture' }),
    push() {}, saveSessions() {},
    changed() {
      const sub = session.turns[0]?.steps.enhance?.sub
      if (sub && sub !== shown.at(-1)) shown.push(sub)
    },
  })
  let finished = false
  const run = store.startRun(session, 'Build a school management app', { mode: 'ask', strategy: 'solo', cpId: 'cp' }).finally(() => { finished = true })
  // The mocked clock moves on its own here, so the pause ends whether or not the step shows it.
  while (!finished) {
    await new Promise(resolve => setImmediate(resolve))
    t.mock.timers.tick(500)
  }
  await run
  assert.deepEqual(shown, ['writing the build brief', 'rate limited · retrying in 2s', 'School management app'])
  assert.equal(session.turns[0].steps.enhance.state, 'done')
})

test('ask() shows the client pauses and adds no wait of its own on top', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const window = { parent: null } as any
  window.parent = window
  Object.assign(globalThis, { window })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  const sent = serve(t, reply(429, openaiRate))
  const said: string[] = []
  // A minute moves every pending timer along, ask()'s own waits included, so a second layer of waits would show here.
  const onRetry = (reason: string) => { said.push(reason); queueMicrotask(() => t.mock.timers.tick(60_000)) }
  await assert.rejects(ask({ system: 'Answer.', prompt: 'Ready?', onRetry }, { provider: 'openai', model: 'sample', apiKey: 'fixture' } as any), { status: 429, retried: true })
  assert.deepEqual(said, Array(RATE_WAITS).fill('Rate limited, retrying in 2s'))
  assert.equal(sent.length, 1 + RATE_WAITS)
  ;(globalThis.fetch as any).mock.restore()
  // An hourly limit: one request and no wait from either layer.
  const once = serve(t, reply(429, openaiRate, { 'retry-after': '3600' }))
  said.length = 0
  await assert.rejects(ask({ system: 'Answer.', prompt: 'Ready?', onRetry }, { provider: 'openai', model: 'sample', apiKey: 'fixture' } as any), { status: 429, retryAfter: 3600 })
  assert.deepEqual(said, [])
  assert.equal(once.length, 1)
})

// The engine counts these when a later request of the same call fails (tests/gemini-rate-limit.test.ts).
test('Anthropic and Responses report the usage of each answered request as it comes', async t => {
  for (const [route, answer] of [
    [{ provider: 'anthropic', model: 'claude-haiku-4-5', apiKey: 'fixture' }, () => Response.json(anthropicReply)],
    [{ provider: 'openai', model: 'sample', apiKey: 'fixture', openaiResponses: true }, reply(200, responsesReply)],
  ] as const) {
    serve(t, answer)
    const told: unknown[] = []
    await makeClient(route).complete({ ...request, onUsage: (u: unknown) => told.push(u) })
    assert.deepEqual(told, [{ in: 3, out: 1 }])
    ;(globalThis.fetch as any).mock.restore()
  }
})
