import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { ESET_KEY } from '../packages/renderer/src/app/constants'
import { readTabProviderKey } from '../packages/providers/src/secrets'

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, value) },
    removeItem(key: string) { data.delete(key) },
  }
}

beforeEach(() => {
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(),
    window: Object.assign(new EventTarget(), { innerWidth: 1280 }),
    document: { documentElement: { setAttribute() {} } },
    location: new URL('https://app.example/'),
    fetch: () => assert.fail('Unexpected network request'),
  })
})

function setup() {
  const app = new OpenDevvStore({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  const messages: string[] = []
  const submitted: unknown[] = []
  app.notify = message => messages.push(message)
  app.changed = () => {}
  app.submit = async (text, opts) => { submitted.push({ text, opts }) }
  return { app, messages, submitted }
}

function denyPreferenceWrites(error: Error) {
  const write = localStorage.setItem
  localStorage.setItem = function (key, value) {
    if (key === ESET_KEY) throw error
    write.call(this, key, value)
  }
  return () => { localStorage.setItem = write }
}

for (const name of ['QuotaExceededError', 'SecurityError']) {
  test('Connect finishes keyless selection and resumes once after ' + name, async () => {
    const { app, messages, submitted } = setup()
    app.setConnectView('graph')
    const saved = localStorage.getItem(ESET_KEY)
    const restore = denyPreferenceWrites(new DOMException('Storage unavailable', name))
    app.openConnect('Trace the request')
    app.eui.connect.opts = { mode: 'plan' }
    app.setConnectView('classic')
    assert.equal(app.es.connectView, 'classic')
    app.setBase('ollama', 'http://127.0.0.1:11434/v1')
    assert.equal(messages.at(-1), 'Server address changed for this session. Could not save your preference.')
    app.setModel('ollama', ' local-model ')
    await app.pickProvider('ollama')
    assert.equal(app.eui.connect, null)
    assert.equal(app.connected(), true)
    assert.equal(app.runSettings().model, 'local-model')
    assert.equal(app.runSettings().baseUrl, 'http://127.0.0.1:11434/v1')
    assert.equal(app.runSettings().apiKey, '')
    assert.deepEqual(submitted, [{ text: 'Trace the request', opts: { mode: 'plan' } }])
    assert.match(messages.at(-1)!, /Connected .*Could not save your preference/)
    assert.equal(localStorage.getItem(ESET_KEY), saved)
    restore()
    app.setModel('ollama', 'next')
    const recovered = JSON.parse(localStorage.getItem(ESET_KEY)!)
    assert.equal(recovered.models.ollama, 'next')
    assert.equal(recovered.provider, 'ollama')
    assert.equal(submitted.length, 1)
  })
}

test('discovery and diagnostics publish their results despite full preference storage', async () => {
  const { app, messages } = setup()
  denyPreferenceWrites(new DOMException('Full', 'QuotaExceededError'))
  app.openConnect()
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [{ id: 'local-model' }] })
    const message = JSON.parse(String(init?.body)).tools
      ? { tool_calls: [{ id: 'call', type: 'function', function: { name: 'get_time', arguments: '{}' } }] }
      : { content: 'OK' }
    return Response.json({ choices: [{ message }] })
  }
  assert.equal(await app.discoverModels('lmstudio'), true)
  assert.equal(app.es.models.lmstudio, 'local-model')
  assert.equal(app.eui.discover.lmstudio.busy, false)
  await app.testProvider('lmstudio')
  assert.equal(app.es.toolModes?.lmstudio, 'native')
  assert.equal(app.eui.doctor.lmstudio.ok, true)
  assert.equal(app.eui.doctor.lmstudio.busy, false)
  assert.match(messages.at(-1)!, /Ready .*Could not save your preference/)
})

test('blocked preferences do not interrupt tab credential replacement or removal', async () => {
  const { app } = setup()
  denyPreferenceWrites(new DOMException('Full', 'QuotaExceededError'))
  app.openConnect()
  app.eui.keyDraft.anthropic = 'tab-only'
  await app.pickProvider('anthropic')
  assert.equal(readTabProviderKey('anthropic'), 'tab-only')
  assert.equal(app.connected(), true)
  await app.forgetKey('anthropic')
  assert.equal(app.connected(), false)
  assert.equal(readTabProviderKey('anthropic'), '')
  assert.equal(localStorage.getItem(ESET_KEY), null)
})

test('a failed legacy-key scrub still removes the old preference record', () => {
  localStorage.setItem(ESET_KEY, JSON.stringify({ keys: { openai: 'legacy-value' } }))
  denyPreferenceWrites(new DOMException('Full', 'QuotaExceededError'))
  setup()
  assert.equal(localStorage.getItem(ESET_KEY), null)
})

test('trial still requires tab consent and sends logout when preferences cannot be saved', async () => {
  const { app, messages, submitted } = setup()
  denyPreferenceWrites(new DOMException('Full', 'QuotaExceededError'))
  app.openConnect('Review this file')
  app.eui.trial = {
    enabled: true, authenticated: true, consent: 'Test policy', models: ['trial-model'],
    expiresAt: new Date(Date.now() + 60_000).toISOString(), remainingTokens: 10, remainingMicros: 10,
  }
  const write = sessionStorage.setItem
  sessionStorage.setItem = () => { throw new DOMException('Blocked', 'SecurityError') }
  await app.useTrial()
  assert.match(messages.at(-1)!, /Allow session storage/)
  assert.equal(submitted.length, 0)
  assert.equal(app.connected(), false)
  sessionStorage.setItem = write
  await app.useTrial()
  assert.equal(submitted.length, 1)
  assert.equal(app.connected(), true)
  const calls: string[] = []
  globalThis.fetch = async url => {
    calls.push(String(url))
    return Response.json({ enabled: false })
  }
  await app.refreshTrial('logout')
  assert.deepEqual(calls, ['/api/trial/logout', '/api/trial/status'])
  assert.equal(app.connected(), false)
  assert.equal(sessionStorage.getItem('opendevv.trial.consent'), null)
})

test('unexpected errors still reach the caller', () => {
  const { app } = setup()
  for (const error of [new TypeError('Serialization failed'), new DOMException('Unexpected', 'AbortError')]) {
    const restore = denyPreferenceWrites(error)
    assert.throws(() => app.setModel('ollama', 'local-model'), actual => actual === error)
    restore()
  }
})

test('tool capability expires at the boundary and is scoped to the tested server and model', async t => {
  const { toolCheckLifetime } = await import('../packages/providers/src/diagnostics/capabilities')
  const { makeClient } = await import('../packages/providers/src/clients/makeClient')
  const { app } = setup()
  let now = 100_000_000
  t.mock.method(Date, 'now', () => now)
  let supportsTools = false
  const requests: any[] = []
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [{ id: 'first' }, { id: 'second' }] })
    const body = JSON.parse(String(init?.body))
    requests.push(body)
    const message = body.tools && supportsTools
      ? { tool_calls: [{ id: 'check', type: 'function', function: { name: 'get_time', arguments: '{}' } }] }
      : { content: 'OK' }
    return Response.json({ choices: [{ message }] })
  }
  app.openConnect()
  app.setModel('lmstudio', 'first')
  await app.testProvider('lmstudio')
  await app.pickProvider('lmstudio')
  const count = requests.length
  now += toolCheckLifetime - 1
  assert.equal(app.runSettings().toolMode, 'json')
  assert.equal(requests.length, count)
  now++
  assert.equal(app.runSettings().toolMode, undefined)
  assert.equal(requests.length, count)
  await makeClient(app.runSettings()).complete({
    system: 'Check native support', messages: [], max_tokens: 256,
    tools: [{ name: 'get_time', description: 'Clock', input_schema: { type: 'object' } }],
  })
  assert.equal(requests.at(-1).tools[0].function.name, 'get_time')
  await app.testProvider('lmstudio')
  assert.equal(app.runSettings().toolMode, 'json')
  now--
  assert.equal(app.runSettings().toolMode, undefined)
  now++
  app.setModel('lmstudio', 'second')
  assert.equal(app.runSettings().toolMode, undefined)
  supportsTools = true
  await app.testProvider('lmstudio')
  assert.equal(app.es.toolModes?.lmstudio, 'native')
  assert.equal(app.es.toolChecks?.lmstudio.model, 'second')
  app.setBase('lmstudio', 'http://127.0.0.1:9876/v1')
  assert.equal(app.es.toolChecks?.lmstudio, undefined)
})

test('runs carry the verify and small-model settings and the command saved for the open workspace', () => {
  const { app } = setup()
  assert.equal(app.runSettings().verify, true)
  assert.equal(app.runSettings().verifyCommand, undefined)
  app.setE('verify', false)
  app.setE('verifyRounds', 4)
  app.setE('smallModel', 'on')
  app.setE('verifyCommands', { first: 'make check' })
  app.ws = { id: 'first' } as any
  for (const testMode of [true, false]) {
    app.es.testMode = testMode
    const settings = app.runSettings()
    assert.deepEqual([settings.verify, settings.verifyRounds, settings.smallModel, settings.verifyCommand], [false, 4, 'on', 'make check'])
  }
  app.ws = { id: 'second' } as any
  assert.equal(app.runSettings().verifyCommand, undefined)
  // Verify lessons go to this workspace's memory only while Memory is on.
  app.es.memory = false
  assert.equal(app.runMemory(), null)
  app.es.memory = true
  assert.equal(app.runMemory()?.project, 'second')
})
