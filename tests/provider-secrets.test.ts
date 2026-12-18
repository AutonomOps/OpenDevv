import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { ESET_KEY } from '../packages/renderer/src/app/constants'
import { encodeProviderKey, providerSecretId, readProviderKey, readTabProviderKey } from '../packages/providers/src/secrets'
import { connectModal } from '../packages/renderer/src/app/views/connectModal'

function storage() {
  const values = new Map<string, string>()
  return {
    getItem: (id: string) => values.get(id) ?? null,
    setItem(id: string, value: string) { values.set(id, value) },
    removeItem(id: string) { values.delete(id) },
    clear() { values.clear() },
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

const custom = 'https://models.example/customer-a/v1'
const other = 'https://models.example/customer-b/v1'
const model = 'private-model'
const saved = () => JSON.parse(localStorage.getItem(ESET_KEY)!)
const store = (warnings: string[] = []) => {
  const app = new OpenDevvStore({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  app.changed = () => {}
  app.focusProvider = () => {}
  app.notify = message => warnings.push(message)
  return app
}

function vault() {
  const contents = new Map<string, string>()
  const writes: string[] = []
  const secret = {
    async get(id: string) { return contents.get(id) || '' },
    async set(id: string, data: string) {
      writes.push(id)
      if (data) contents.set(id, data)
      else contents.delete(id)
      return true
    },
  }
  window.opendevvNative = { opendevv: { secret } } as any
  return { contents, writes, secret }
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

test('Connect retains a browser key only in the current tab and Forget removes it', async () => {
  const app = store()
  await app.loadSecrets()
  app.openConnect()
  app.setModel('openai', model)
  app.eui.keyDraft = { openai: 'tab-only', anthropic: 'other-draft', test: 'invite-code' }
  await app.pickProvider('openai')
  assert.deepEqual(app.eui.keyDraft, {})
  assert.equal(app.connected(), true)
  assert.equal(app.runSettings().apiKey, 'tab-only')
  assert.equal(readTabProviderKey('openai'), 'tab-only')
  assert.deepEqual(saved().keys, { openai: '' })
  assert.doesNotMatch(localStorage.getItem(ESET_KEY)!, /tab-only|other-draft|invite-code/)
  const reload = store()
  await reload.loadSecrets()
  assert.equal(reload.runSettings().apiKey, 'tab-only')
  await reload.forgetKey('openai')
  assert.equal(readTabProviderKey('openai'), '')
  assert.equal(reload.connected(), false)
  assert.deepEqual(saved().keys, {})
  app.setConnectView('classic')
  assert.equal(readTabProviderKey('openai'), '', 'An unrelated preference write resurrected a key')
  const fresh = store()
  await fresh.loadSecrets()
  assert.equal(fresh.connected(), false)
  assert.equal(fresh.runSettings().apiKey, '')
})

test('legacy plaintext is scrubbed immediately and migrated only for fixed endpoints', async () => {
  localStorage.setItem(ESET_KEY, JSON.stringify({
    provider: 'openai', models: { openai: model }, bases: { custom },
    keys: { openai: 'legacy-fixed', custom: 'legacy-tenant', unknown: 'legacy-unknown' },
  }))
  const app = store()
  assert.doesNotMatch(localStorage.getItem(ESET_KEY)!, /legacy-/)
  await app.loadSecrets()
  assert.equal(app.runSettings().apiKey, 'legacy-fixed')
  assert.equal(readTabProviderKey('custom', custom), '')
  assert.equal(app.connectTarget('custom')?.key, '')
  sessionStorage.clear()
  const fresh = store()
  await fresh.loadSecrets()
  assert.equal(fresh.connected(), false)
  assert.equal(saved().models.openai, model)
})

test('an existing vault key wins over legacy preferences without any placeholder writes', async () => {
  const { writes, contents } = vault()
  contents.set('key:openai', 'existing-fixed')
  localStorage.setItem(ESET_KEY, JSON.stringify({
    provider: 'openai', keys: { openai: 'stale-local', gemini: '', anthropic: 'migrate-me' },
  }))
  const app = store()
  app.setModel('openai', model)
  app.setConnectView('classic')
  assert.deepEqual(writes, [])
  await app.loadSecrets()
  assert.equal(app.runSettings().apiKey, 'existing-fixed')
  assert.equal(app.connectTarget('anthropic')?.key, 'migrate-me')
  assert.deepEqual(writes, ['key:anthropic'])
  assert.equal(readTabProviderKey('anthropic'), '')
  app.setModel('openai', 'next')
  assert.deepEqual(writes, ['key:anthropic'])
  assert.doesNotMatch(localStorage.getItem(ESET_KEY)!, /stale-local|migrate-me|existing-fixed/)
})

test('a delayed vault read cannot undo a replacement, a deletion or disposal', async () => {
  for (const change of ['replace', 'forget', 'dispose']) {
    const { secret } = vault()
    const waiting = deferred<string>()
    const entered = deferred<void>()
    secret.get = async id => {
      if (id !== 'key:openai') return ''
      entered.resolve()
      return waiting.promise
    }
    const app = store()
    app.openConnect()
    app.setModel('openai', model)
    const reading = app.loadSecrets()
    await entered.promise
    if (change === 'replace') {
      app.eui.keyDraft.openai = 'replacement'
      await app.pickProvider('openai')
    } else if (change === 'forget') await app.forgetKey('openai')
    else app.dispose()
    waiting.resolve('older-value')
    await reading
    assert.equal(app.es.keys.openai, change === 'replace' ? 'replacement' : undefined)
  }
})

test('a pending write finishes before Forget and a later preference save cannot restore it', async () => {
  const { secret, writes, contents } = vault()
  const app = store()
  await app.loadSecrets()
  const waiting = deferred<void>()
  const entered = deferred<void>()
  const set = secret.set
  secret.set = async (id, value) => {
    if (value) {
      entered.resolve()
      await waiting.promise
    }
    return set(id, value)
  }
  app.openConnect()
  app.eui.keyDraft.anthropic = 'first'
  const save = app.pickProvider('anthropic')
  await entered.promise
  const forget = app.forgetKey('anthropic')
  assert.equal(app.connected(), false)
  app.setConnectView('graph')
  waiting.resolve()
  await Promise.all([save, forget])
  assert.deepEqual(writes, ['key:anthropic', 'key:anthropic'])
  assert.equal(contents.size, 0)
  assert.deepEqual(saved().keys, {})
})

test('hosted credentials are scoped to the exact endpoint even across metadata changes and reloads', async () => {
  const app = store()
  await app.loadSecrets()
  app.openConnect()
  app.setBase('custom', custom)
  app.setModel('custom', model)
  app.eui.keyDraft.custom = 'tenant-key'
  await app.pickProvider('custom')
  assert.equal(await readProviderKey('custom', custom + '/chat/completions'), 'tenant-key')
  assert.equal(await readProviderKey('custom', other), '')
  app.es.bases!.custom = other
  assert.equal(app.runSettings().apiKey, '')
  assert.equal(app.connectTarget('custom')?.key, '')
  app.saveE()
  const next = store()
  await next.loadSecrets()
  assert.equal(next.connected(), false, 'A protected route must not silently become keyless')
  assert.equal(next.runSettings().apiKey, '')
  next.openConnect()
  await next.pickProvider('custom')
  assert.equal(next.connected(), true)
  assert.equal(next.runSettings().apiKey, '')
  assert.equal(readTabProviderKey('custom', custom), '')
  const keyless = store()
  await keyless.loadSecrets()
  assert.equal(keyless.connected(), true)
  assert.equal(keyless.runSettings().apiKey, '')
})

test('editing an endpoint disconnects it and clears draft keys and diagnostics without persisting pasted credentials', async () => {
  const app = store()
  await app.loadSecrets()
  const first = 'https://first.openai.azure.com/openai/v1'
  app.openConnect()
  app.setBase('azure', first)
  app.setModel('azure', model)
  app.eui.keyDraft.azure = 'resource-key'
  await app.pickProvider('azure')
  app.openConnect()
  app.setBase('azure', first + '/')
  assert.equal(app.runSettings().apiKey, 'resource-key')
  app.eui.keyDraft.azure = 'replacement-draft'
  app.eui.doctor.azure = { ok: true }
  app.eui.discover.azure = { ids: [model] }
  app.setBase('azure', 'https://second.openai.azure.com/openai/v1')
  assert.equal(app.connected(), false)
  assert.equal(app.connectTarget('azure')?.key, '')
  assert.deepEqual(app.eui.doctor, {})
  assert.deepEqual(app.eui.discover, {})
  assert.deepEqual(app.eui.keyDraft, {})
  app.setBase('custom', 'https://user:password@server.example/v1?token=private')
  assert.equal(app.connectTarget('custom'), null)
  assert.doesNotMatch(localStorage.getItem(ESET_KEY)!, /password|token=private|resource-key|replacement-draft/)
})

test('an invalid model and a cancelled discovery cannot save a draft or resume a task', async () => {
  const app = store()
  await app.loadSecrets()
  app.openConnect('pending request')
  app.submit = async () => assert.fail('Cancelled request resumed')
  app.eui.keyDraft.openai = 'missing-model'
  await app.pickProvider('openai')
  assert.equal(app.es.keys.openai, undefined)
  assert.equal(readTabProviderKey('openai'), '')
  app.setBase('custom', custom)
  app.eui.keyDraft.custom = 'cancelled-draft'
  const request = deferred<Response>()
  const entered = deferred<void>()
  globalThis.fetch = async () => {
    entered.resolve()
    return request.promise
  }
  const picking = app.pickProvider('custom')
  await entered.promise
  app.closeConnect()
  request.resolve(Response.json({ data: [{ id: model }] }))
  await picking
  assert.deepEqual(app.eui.keyDraft, {})
  assert.deepEqual(app.eui.discover, {})
  assert.equal(app.es.models.custom, undefined)
  assert.equal(app.connected(), false)
  assert.equal(readTabProviderKey('custom', custom), '')
})

test('blocked native storage does not downgrade to tab storage or expose vault errors', async () => {
  const { secret } = vault()
  const blocked = async () => { throw Error('example-secret-error') }
  secret.get = blocked
  secret.set = blocked
  sessionStorage.setItem(providerSecretId('openai'), encodeProviderKey('openai', undefined, 'browser-only'))
  const warnings: string[] = []
  const app = store(warnings)
  await app.loadSecrets()
  assert.equal(app.connectTarget('openai')?.key, '')
  app.openConnect()
  app.eui.keyDraft.anthropic = 'new-key'
  await app.pickProvider('anthropic')
  assert.equal(readTabProviderKey('anthropic'), '')
  assert.doesNotMatch(localStorage.getItem(ESET_KEY)!, /new-key|browser-only|example-secret-error/)
  assert.match(warnings.join(' '), /Could not update/)
  assert.doesNotMatch(warnings.join(' '), /example-secret-error/)
})

/** The Connect window's view of a store (opened when closed), and its note on keys left in the browser. */
const tabNote = (app: OpenDevvStore) => {
  if (!app.eui.connect) app.openConnect()
  const view = connectModal({ st: app, e: app.eui } as any)!
  return { shown: view.hasTabKeys, names: view.tabKeys.map((k: any) => k.name), view }
}
const leftInBrowser = 'Keys connected in the browser stay in the browser. Connect Google Gemini again so runs on this computer can use it.'

test('after pairing, a key connected in the browser is named until it is connected again in the companion', async () => {
  // Before pairing: Gemini connected in this tab.
  const before: string[] = []
  const browser = store(before)
  await browser.loadSecrets()
  browser.openConnect()
  browser.setModel('gemini', 'gemini-3.1-flash-lite')
  browser.eui.keyDraft = { gemini: 'tab-key' }
  await browser.pickProvider('gemini')
  assert.equal(browser.connected(), true)
  assert.deepEqual([before, tabNote(browser).shown], [['Connected · Google Gemini · gemini-3.1-flash-lite'], false], 'Without the companion the key is in use')
  // Pairing reloads the page with the companion's vault. The key stays in the tab, deliberately.
  const { contents, writes } = vault()
  const warnings: string[] = []
  const app = store(warnings)
  assert.deepEqual(app.providerSecrets.tabOnly(), [], 'Nothing is known before the vault is read')
  await app.loadSecrets()
  assert.equal(app.connected(), false)
  assert.deepEqual([writes, [...contents.keys()]], [[], []], 'Pairing moves no key')
  assert.deepEqual(warnings, [leftInBrowser])
  // The Connect window a waiting request opens says so and offers the card.
  app.openConnect('Build a school management app')
  let focused = ''
  app.focusProvider = (id: string) => { focused = id }
  const note = tabNote(app)
  assert.deepEqual([note.view.hasPending, note.shown, note.names], [true, true, ['Google Gemini']])
  note.view.tabKeys[0].onClick()
  assert.equal(focused, 'gemini')
  // Connected again in the companion: the vault keeps the key and the note goes, also after a reload.
  app.eui.keyDraft = { gemini: 'companion-key' }
  await app.pickProvider('gemini')
  assert.deepEqual([app.connected(), writes, tabNote(app).shown], [true, ['key:gemini'], false])
  const after: string[] = []
  const reload = store(after)
  await reload.loadSecrets()
  assert.deepEqual([reload.connected(), after, tabNote(reload).shown], [true, [], false])
})

test('no note for a key the companion holds, a vault that cannot be read, or a key forgotten since', async () => {
  const tabKey = (id: string) => sessionStorage.setItem(providerSecretId(id), encodeProviderKey(id, undefined, 'tab-' + id))
  tabKey('gemini')
  tabKey('openai')
  const { contents, secret } = vault()
  contents.set('key:openai', encodeProviderKey('openai', undefined, 'vault-openai'))
  localStorage.setItem(ESET_KEY, JSON.stringify({ provider: 'openai', models: { openai: model, gemini: 'gemini-3.1-flash-lite' } }))
  // Runs use OpenAI from the vault: no toast, while the Connect window still names Gemini.
  const warnings: string[] = []
  const app = store(warnings)
  await app.loadSecrets()
  assert.deepEqual([app.connected(), warnings, tabNote(app).names], [true, [], ['Google Gemini']])
  // Forgotten in the companion: the tab's old copy goes too, and is not offered again.
  await app.forgetKey('gemini')
  assert.deepEqual([tabNote(app).shown, sessionStorage.getItem(providerSecretId('gemini'))], [false, null])
  // A vault that cannot be read says that, not that keys were left in the browser.
  const get = secret.get
  secret.get = async () => { throw Error('locked') }
  const blocked: string[] = []
  const locked = store(blocked)
  await locked.loadSecrets()
  assert.deepEqual([blocked, tabNote(locked).shown], [['Could not read saved provider keys. Check the vault or tab storage.'], false])
  // Two keys left in the browser, none in the vault, are both named.
  secret.get = get
  contents.clear()
  tabKey('gemini')
  const both: string[] = []
  await store(both).loadSecrets()
  assert.deepEqual(both, ['Keys connected in the browser stay in the browser. Connect OpenAI API and Google Gemini again so runs on this computer can use them.'])
})

/** A key this tab holds from before pairing with the companion. */
const keptInTab = (id: string) => sessionStorage.setItem(providerSecretId(id), encodeProviderKey(id, undefined, 'tab-' + id))

test('a key forgotten in the companion stays forgotten after a reload: no note, no toast', async () => {
  keptInTab('gemini')
  vault()
  localStorage.setItem(ESET_KEY, JSON.stringify({ provider: 'gemini', models: { gemini: 'gemini-3.1-flash-lite' } }))
  const app = store()
  await app.loadSecrets()
  assert.deepEqual(tabNote(app).names, ['Google Gemini'])
  await app.forgetKey('gemini')
  assert.equal(sessionStorage.getItem(providerSecretId('gemini')), null, "The tab's old copy goes with it")
  const warnings: string[] = []
  const reload = store(warnings)
  await reload.loadSecrets()
  assert.deepEqual([warnings, tabNote(reload).shown], [[], false])
})

test('a local server connected without a key in the companion is not named, here or from another tab', async () => {
  keptInTab('ollama')
  vault()
  localStorage.setItem(ESET_KEY, JSON.stringify({ provider: 'ollama', keys: { ollama: '' }, models: { ollama: 'qwen3' } }))
  const app = store()
  await app.loadSecrets()
  assert.deepEqual(tabNote(app).names, ['Ollama'], 'Its key was in use in the browser')
  app.openConnect()
  await app.pickProvider('ollama')
  assert.deepEqual([app.connected(), tabNote(app).shown], [true, false])
  const warnings: string[] = []
  const reload = store(warnings)
  await reload.loadSecrets()
  assert.deepEqual([reload.connected(), warnings, tabNote(reload).shown], [true, [], false])
  // Connected without a key in another tab: this tab still holds its copy, and runs use the keyless route.
  keptInTab('ollama')
  const other = store()
  await other.loadSecrets()
  assert.deepEqual([other.connected(), tabNote(other).shown], [true, false])
})

test('the note about keys left in the browser can be dismissed for the tab, also across a reload', async () => {
  keptInTab('gemini')
  vault()
  const app = store()
  await app.loadSecrets()
  const note = tabNote(app)
  assert.equal(note.shown, true)
  note.view.onDismissTabKeys()
  assert.equal(tabNote(app).shown, false)
  assert.ok(sessionStorage.getItem(providerSecretId('gemini')), 'Dismissing keeps the key in the tab')
  const warnings: string[] = []
  const reload = store(warnings)
  await reload.loadSecrets()
  assert.deepEqual([warnings, tabNote(reload).shown], [[], false])
})
