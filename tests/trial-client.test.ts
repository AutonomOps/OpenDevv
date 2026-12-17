import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { acceptTrial, trialApproved, trialStatus, type TrialStatus } from '../packages/providers/src/trial'
import { connectMethods } from '../packages/renderer/src/app/connect'
import { connectModal } from '../packages/renderer/src/app/views/connectModal'
import { trustedTool, bindExtrasBridge } from '../packages/renderer/src/app/extras'
import { ask, KEYS, NotConnectedError } from '../packages/extras/src/ai'
import { askStream } from '../packages/extras/src/stream'

const origin = 'https://trial.example'
const model = 'tiny-model'
const status: TrialStatus = {
  enabled: true, modes: ['invite', 'github'], authenticated: true, requiresInvite: false,
  githubLinked: false, models: [model], remainingMicros: 25000, remainingTokens: 10000,
  consent: 'Selected material is sent to the operator.', expiresAt: new Date(Date.now() + 3600000).toISOString(),
}
const prompt = { system: 'Answer briefly', messages: [{ role: 'user' as const, content: 'Hello' }] }

function storage() {
  const data = new Map<string, string>()
  return {
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) { data.set(key, value) },
    removeItem(key: string) { data.delete(key) }
  }
}
function store() {
  return {
    ...connectMethods, es: { keys: {}, models: {}, provider: '', testMode: false }, settings: {},
    eui: { keyDraft: {}, doctor: {}, discover: {}, connect: { trialChecked: true }, connectMode: 'test' },
    resolvedTheme: () => 'light',
    changed() {}, onChange() {}, notify() {},
    saveE() { localStorage.setItem(KEYS.openDevv, JSON.stringify(this.es)) }
  } as any
}

beforeEach(() => {
  const win = new EventTarget()
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(), window: Object.assign(win, { parent: win }),
    location: new URL(origin), document: { baseURI: origin + '/' },
    fetch: () => assert.fail('Unexpected request')
  })
})

test('disabled trial cannot be selected by stale preferences or an unsupported provider', async () => {
  const app = store()
  app.es.testMode = true
  app.es.models.test = model
  app.saveE()
  assert.equal(app.connected(), false)
  assert.equal(app.runSettings().provider, 'none')
  assert.throws(() => makeClient({ provider: 'unknown' }), /unavailable/)
  await assert.rejects(makeClient({ provider: 'builtin', model }).complete(prompt), /review the trial/)
  await assert.rejects(ask({ system: 's', prompt: 'hello' }), NotConnectedError)
  Object.assign(globalThis, { location: new URL('app://opendevv/index.html') })
  assert.equal((await trialStatus()).enabled, false)
})

test('invitation redemption and consent are separate, logout removes access and leaves no saved code', async () => {
  const app = store()
  let signed = false
  globalThis.fetch = async (url, init) => {
    if (url === '/api/trial/invite') {
      assert.equal(JSON.parse(String(init?.body)).code, 'one-time-code')
      signed = true
    }
    if (url === '/api/trial/logout') signed = false
    return Response.json({ ...status, authenticated: signed })
  }
  const card = () => connectModal({ st: app, e: app.eui } as any)!.sections[0].groups[0].cards[0]
  await app.refreshTrial()
  assert.equal(card().cta, 'Redeem invitation')
  assert.equal(card().discoverLabel, 'Sign in with GitHub')
  card().onKey({ target: { value: 'one-time-code' } })
  await card().onPick()
  assert.equal(app.connected(), false)
  assert.equal(card().blurb, status.consent)
  assert.equal(card().cta, 'Agree and use trial')
  await card().onPick()
  assert.equal(app.connected(), true)
  assert.equal(app.runSettings().model, model)
  assert.doesNotMatch(localStorage.getItem(KEYS.openDevv)!, /one-time-code|Selected material/)
  await app.refreshTrial('logout')
  assert.equal(app.connected(), false)
  assert.equal(trialApproved(model), false)
})

test('authenticated function calls use same-origin cookies, distinct keys and the selected model only', async () => {
  acceptTrial(status)
  const ids = new Set<string>()
  let tools = 0
  globalThis.fetch = async (url, init) => {
    if (url === '/api/trial/status') return Response.json(status)
    assert.equal(url, '/api/trial/v1/chat/completions')
    assert.equal(init?.credentials, 'same-origin')
    assert.equal(init?.redirect, 'error')
    const headers = new Headers(init?.headers)
    assert.equal(headers.has('Authorization'), false)
    assert.equal(headers.get('X-OpenDevv-Trial'), '1')
    assert.equal(headers.get('X-OpenDevv-Consent'), '1')
    ids.add(headers.get('Idempotency-Key')!)
    const body = JSON.parse(String(init?.body))
    assert.equal(body.model, model)
    const message = body.messages.at(-1).role === 'tool'
      ? { content: 'Done' }
      : { content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'time', arguments: '{}' } }] }
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 2, completion_tokens: 1 } })
  }
  const client = makeClient({ provider: 'builtin', apiKey: 'ignored', baseUrl: 'https://ignored.example', model })
  const answer = await client.complete({
    ...prompt,
    tools: [{ name: 'time', description: 'Local time', input_schema: { type: 'object' } }],
    onTool: async () => { tools++; return '12:00' },
  })
  assert.equal(answer.text, 'Done')
  assert.deepEqual(answer.usage, { in: 4, out: 2 })
  assert.equal(ids.size, 2)
  assert.equal(tools, 1)
  globalThis.fetch = async url => {
    assert.equal(url, '/api/trial/status')
    return Response.json({ ...status, consent: 'Changed destination' })
  }
  await assert.rejects(client.complete(prompt), /review the trial/)
  assert.equal(trialApproved(model), false)
})

test('Extras streams real trial deltas and never retries a broken metered response', async () => {
  acceptTrial(status)
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ testMode: true, models: { test: model } }))
  let sends = 0
  globalThis.fetch = async (url, init) => {
    if (url === '/api/trial/status') return Response.json(status)
    const body = JSON.parse(String(init?.body))
    assert.equal(body.stream, true)
    assert.equal(body.model, model)
    sends++
    return new Response('data: {"choices":[{"delta":{"content":"One"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":" two"}}]}\n\n' + (sends === 1 ? 'data: [DONE]\n\n' : ''))
  }
  const updates: string[] = []
  const request = { system: 'Answer briefly', prompt: 'Test', model: 'other', onDelta: (text: string) => updates.push(text) }
  assert.equal((await askStream(request)).text, 'One two')
  assert.deepEqual(updates, ['One', 'One two'])
  await assert.rejects(askStream(request), /interrupted/)
  assert.equal(sends, 2)
})

test('top-level native credentials stay out of persisted settings', async () => {
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ provider: 'openai', keys: { openai: '' }, models: { openai: model } }))
  window.opendevvNative = {
    opendevv: { secret: { get: async (id: string) => { assert.equal(id, 'key:openai'); return 'test-only-vault-key' } } },
    fetch: async (url: string, init: RequestInit) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions')
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-only-vault-key')
      return { status: 200, headers: {}, body: JSON.stringify({ choices: [{ message: { content: 'OK' } }] }) }
    }
  } as any
  assert.equal((await ask({ system: 'Test', prompt: 'hello' })).text, 'OK')
  assert.doesNotMatch(localStorage.getItem(KEYS.openDevv)!, /vault-key/)
})

test('only the active registered frame can ask the host to call its own provider', async () => {
  const app = store()
  app.eui.page = 'extras'
  app.eui.extras = { feature: 'compare', tab: null }
  app.es = { provider: 'openai', keys: { openai: 'host-only' }, models: { openai: model } }
  const src = origin + '/Extras%20-%20File%20Compare.dc.html?embed=1'
  const source = { location: { href: src } }
  Object.assign(document, { querySelectorAll: () => [{ src, contentWindow: source }] })
  const event = { source, origin }
  assert.equal(trustedTool(app, event as any), true)
  assert.equal(trustedTool(app, { ...event, origin: 'null' } as any), false)
  assert.equal(trustedTool(app, { ...event, source: {} } as any), false)
  source.location.href = origin + '/other'
  assert.equal(trustedTool(app, event as any), false)
  source.location.href = src
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer host-only')
    return Response.json({ choices: [{ message: { content: 'OK' } }] })
  }
  const detach = bindExtrasBridge(app)
  const channel = new MessageChannel()
  try {
    const result = new Promise<any>(resolve => {
      channel.port1.onmessage = ({ data }) => { if (!data.accepted) resolve(data) }
    })
    window.dispatchEvent(Object.assign(new Event('message'), {
      ...event, ports: [channel.port2],
      data: { type: 'opendevv:ask', options: { system: 's', prompt: 'hi', baseUrl: 'https://ignored.example' } }
    }))
    const response = await result
    assert.doesNotMatch(JSON.stringify(response), /host-only/)
    assert.equal(response.result.text, 'OK')
  } finally {
    channel.port1.close()
    detach()
  }
})

test('untrusted endpoints cannot receive saved or draft credentials', async () => {
  const app = store()
  const warnings: string[] = []
  app.notify = (warning: string) => warnings.push(warning)
  app.focusProvider = () => {}
  app.es.provider = 'azure'
  app.es.models.azure = 'deployment'
  app.es.bases = { azure: 'https://resource.openai.azure.com.example.org/openai/v1' }
  app.eui.keyDraft.azure = 'private-draft'
  assert.equal(app.connectTarget('azure'), null)
  await app.pickProvider('azure')
  assert.equal(app.es.keys.azure, undefined)
  assert.equal(warnings.length, 2)
  app.es.keys.azure = 'stored-provider-key'
  assert.equal(app.connected(), false)
  assert.equal(app.runSettings().apiKey, '')
  await assert.rejects(makeClient({
    provider: 'azure', apiKey: 'private-draft', model: 'deployment', baseUrl: app.es.bases.azure
  }).complete(prompt), /Check the server URL/)
  app.es.bases.azure = 'https://resource.openai.azure.com/openai/v1/'
  assert.equal(app.connected(), true)
  assert.equal(app.connectTarget('azure').base, 'https://resource.openai.azure.com/openai/v1')
})
