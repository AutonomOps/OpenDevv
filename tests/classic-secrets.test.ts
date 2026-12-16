import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../packages/renderer/src/store/Store'
import { savedToken } from '../packages/extras/src/review/github'
import { acceptTrial } from '../packages/providers/src/trial'

const prefs = 'opendevv-v0.settings'
const servers = 'opendevv-v0.mcp'
const endpoint = 'https://tools.example/mcp'
const server = { id: 'mcp-1', name: 'Private tools', url: endpoint, enabled: true }
const header = 'Bearer example-header'
const keys = { apiKey: 'example-model-secret', ghToken: 'example-github-secret' }

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, value) },
    removeItem(key: string) { data.delete(key) },
    clear() { data.clear() }
  }
}

function createStore() {
  const app = new Store({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  app.changed = () => {}
  app.notify = () => {}
  return app
}

function legacy() {
  localStorage.setItem(prefs, JSON.stringify({ ...keys, accent: 'lime', provider: 'builtin' }))
  localStorage.setItem(servers, JSON.stringify([{ ...server, header }]))
}

function checkPublicState() {
  const settings = JSON.parse(localStorage.getItem(prefs)!)
  assert.equal(settings.accent, 'lime')
  assert.equal('apiKey' in settings || 'ghToken' in settings || 'githubToken' in settings, false)
  assert.deepEqual(JSON.parse(localStorage.getItem(servers)!), [{ ...server, hasHeader: true }])
}

beforeEach(() => {
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(), window: { innerWidth: 1280 },
    location: new URL('https://app.example/OpenDevv-v0.dc.html'),
    fetch: () => assert.fail('Unexpected network request')
  })
})

test('classic settings scrub legacy credentials immediately and restore only in the same tab', async () => {
  legacy()
  assert.equal(savedToken(), '')
  const first = createStore()
  checkPublicState()
  assert.equal(first.settings.provider, 'anthropic')
  await first.credentials.load()
  assert.equal(savedToken(), keys.ghToken)
  const next = createStore()
  await next.credentials.load()
  assert.equal(next.settings.apiKey, keys.apiKey)
  assert.equal(next.gh.token, keys.ghToken)
  assert.equal(next.mcp[0].header, header)
  checkPublicState()
  sessionStorage.clear()
  const fresh = createStore()
  await fresh.credentials.load()
  assert.equal(fresh.settings.apiKey, '')
  assert.equal(fresh.gh.token, '')
  assert.equal(savedToken(), '')
  await fresh.connectMcp(server.id)
  assert.match(fresh.mcpLive[server.id].error, /Missing credentials/)
})

test('clearing keys and removing a server also remove their session credentials', async () => {
  const app = createStore()
  await app.credentials.load()
  Object.assign(app.settings, keys, { accent: 'lime' })
  app.mcp.push({ ...server, header })
  await app.saveSettings()
  await app.saveMcp()
  checkPublicState()
  app.settings.apiKey = app.settings.ghToken = ''
  await app.saveSettings()
  app.removeMcp(server.id)
  localStorage.setItem(servers, JSON.stringify([{ ...server, hasHeader: true }]))
  const next = createStore()
  await next.credentials.load()
  assert.equal(next.settings.apiKey, '')
  assert.equal(next.gh.token, '')
  assert.equal(next.mcp[0].header, undefined)
})

test('MCP credentials cannot be redirected by changing persisted endpoint metadata', async () => {
  legacy()
  await createStore().credentials.load()
  localStorage.setItem(servers, JSON.stringify([{ ...server, url: 'https://other.example/tools' }]))
  const app = createStore()
  await app.credentials.load()
  await app.connectMcp(server.id)
  assert.equal(app.mcp[0].header, '')
  assert.match(app.mcpLive[server.id].error, /Missing credentials/)
})

test('vault migration, rapid changes, unrelated preference writes and deletion preserve the latest value', async () => {
  legacy()
  const vault = new Map<string, string>()
  const secret = {
    async get(id: string) { return vault.get(id) || '' },
    async set(id: string, value: string) {
      await new Promise(resolve => setTimeout(resolve, value === 'first' ? 10 : 1))
      if (value) vault.set(id, value)
      else vault.delete(id)
      return true
    }
  }
  window.opendevvNative = { opendevv: { secret } } as any
  const app = createStore()
  await app.credentials.load()
  checkPublicState()
  assert.equal(savedToken(), '')
  assert.equal(vault.size, 3)
  const stale = createStore()
  await stale.credentials.load()
  app.settings.apiKey = 'first'
  void app.saveSettings()
  await Promise.resolve()
  app.settings.apiKey = 'latest'
  await app.saveSettings()
  stale.settings.motion = 'reduced'
  await stale.saveSettings()
  const next = createStore()
  await next.credentials.load()
  assert.equal(next.settings.apiKey, 'latest')
  assert.equal(next.gh.token, keys.ghToken)
  assert.equal(next.mcp[0].header, header)
  next.settings.apiKey = next.settings.ghToken = ''
  next.removeMcp(server.id)
  await next.saveSettings()
  assert.equal(vault.size, 0)
})

test('unavailable vault never falls back to local or session storage', async () => {
  const blocked = async () => { throw new Error('vault unavailable') }
  window.opendevvNative = { opendevv: { secret: { get: blocked, set: blocked } } } as any
  const app = createStore()
  const warnings: string[] = []
  app.notify = text => warnings.push(text)
  await app.credentials.load()
  Object.assign(app.settings, keys, { accent: 'lime' })
  app.mcp.push({ ...server, header })
  await app.saveSettings()
  await app.saveMcp()
  assert.ok(warnings.some(w => w.includes('Could not update')))
  checkPublicState()
  assert.equal(savedToken(), '')
  delete window.opendevvNative
  const next = createStore()
  await next.credentials.load()
  assert.equal(next.settings.apiKey, '')
  assert.equal(next.mcp[0].header, undefined)
})

test('classic trial selection requires tab consent and preserves the API key model', () => {
  const app = createStore()
  const original = app.settings.model
  const model = 'operator-model'
  localStorage.setItem('opendevv.settings', JSON.stringify({ testMode: true, models: { test: model } }))
  let url = ''
  Object.assign(globalThis, { location: { protocol: 'https:', assign: (to: string) => { url = to } } })
  app.selectClassicProvider(true)
  assert.equal(url, 'OpenDevv.dc.html?connect=trial')
  assert.equal(app.settings.provider, 'anthropic')
  acceptTrial({
    enabled: true, authenticated: true, githubLinked: false, requiresInvite: false, modes: ['invite'],
    models: [model], consent: 'Allowed', remainingTokens: 300, remainingMicros: 200,
    expiresAt: new Date(Date.now() + 60000).toISOString()
  })
  app.selectClassicProvider(true)
  assert.equal(app.settings.provider, 'builtin')
  assert.equal(app.settings.model, model)
  app.selectClassicProvider(false)
  assert.equal(app.settings.model, original)
})
