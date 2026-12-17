import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { ask, connectionLabel, enableTestMode, KEYS, NotConnectedError, requestSettings, resolveSettings } from '../packages/extras/src/ai'
import { MillionController } from '../packages/extras/src/library/millionController'
import { syncUrlTab } from '../packages/extras/src/state'
import { askStream } from '../packages/extras/src/stream'
import { encodeProviderKey, providerEndpoint, providerSecretId } from '../packages/providers/src/secrets'

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, value) },
    removeItem(key: string) { data.delete(key) },
  }
}

const select = (provider: string, base?: string) => localStorage.setItem(KEYS.openDevv, JSON.stringify({
  provider, models: { [provider]: 'example-model' }, bases: { [provider]: base }, toolModes: { [provider]: 'json' },
  toolChecks: { [provider]: { at: Date.now(), base: providerEndpoint(provider, base), model: 'example-model' } },
}))

beforeEach(() => {
  const win = new EventTarget()
  Object.assign(globalThis, {
    window: Object.assign(win, { parent: win }),
    location: new URL('https://app.example/Extras%20-%20Prompt%20Lab.dc.html'),
    localStorage: storage(), sessionStorage: storage(),
    fetch: () => assert.fail('Unexpected network request'),
  })
})

test('standalone tools ignore legacy credentials and empty markers from another tab', async () => {
  for (const key of ['old-plaintext', '']) {
    localStorage.setItem(KEYS.openDevv, JSON.stringify({ provider: 'openai', keys: { openai: key } }))
    assert.equal(connectionLabel(), '')
    assert.equal(resolveSettings(), null)
    await assert.rejects(ask({ system: 'hello' }), NotConnectedError)
  }
})

test('the same tab can stream with a key without exposing it to tool views or preferences', async () => {
  select('openai')
  localStorage.setItem(KEYS.v0, JSON.stringify({ ghToken: 'old-token', apiKey: 'old-key', accent: 'lime' }))
  sessionStorage.setItem(providerSecretId('openai'), encodeProviderKey('openai', undefined, 'tab-only'))
  const view = resolveSettings()
  assert.equal(view?.accent, 'lime')
  assert.equal(view?.toolMode, 'json')
  assert.equal(view?.apiKey, '')
  assert.equal(view?.ghToken, '')
  assert.match(connectionLabel(), /example-model.*OpenAI/)
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer tab-only')
    assert.equal(JSON.parse(String(init?.body)).stream, true)
    return new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n')
  }
  const deltas: string[] = []
  await askStream({ system: 'hello', onDelta: text => deltas.push(text) })
  assert.deepEqual(deltas, ['OK'])
  assert.doesNotMatch(localStorage.getItem(KEYS.openDevv)!, /tab-only/)
  sessionStorage.removeItem(providerSecretId('openai'))
  await assert.rejects(requestSettings(), NotConnectedError)
})

test('a different valid Azure resource cannot reuse the original tab key', async () => {
  const base = 'https://team.openai.azure.com/openai/v1'
  select('azure', base + '/')
  sessionStorage.setItem(providerSecretId('azure'), encodeProviderKey('azure', base, 'team-key'))
  assert.equal((await requestSettings()).apiKey, 'team-key')
  select('azure', 'https://other.openai.azure.com/openai/v1')
  assert.equal(resolveSettings(), null)
  await assert.rejects(requestSettings(), NotConnectedError)
})

test('hosted models keep keyless access and bind optional desktop credentials to their endpoint', async () => {
  const base = 'https://inference.example/v1'
  select('custom', base)
  assert.equal((await requestSettings()).apiKey, '')
  const secret = { get: async (id: string) => {
    assert.equal(id, providerSecretId('custom'))
    return encodeProviderKey('custom', base, 'desktop-only')
  } }
  Object.assign(window, { opendevvNative: { opendevv: { secret } } })
  assert.equal((await requestSettings()).apiKey, 'desktop-only')
  assert.equal(resolveSettings()?.apiKey, '')
  select('custom', 'https://replacement.example/v1')
  const saved = JSON.parse(localStorage.getItem(KEYS.openDevv)!)
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ ...saved, keys: { custom: '' } }))
  await assert.rejects(requestSettings(), NotConnectedError)
  assert.doesNotMatch(localStorage.getItem(KEYS.openDevv)!, /desktop-only/)
})

test('a failed native vault read cannot fall back to a browser key', async () => {
  select('openai')
  sessionStorage.setItem(providerSecretId('openai'), encodeProviderKey('openai', undefined, 'browser-only'))
  const secret = { get: async () => { throw new Error('Vault unavailable') } }
  Object.assign(window, { opendevvNative: { opendevv: { secret } } })
  assert.equal(resolveSettings(), null)
  await assert.rejects(requestSettings(), /vault/i)
})

test('the native stream uses the grant from its caller, never one inferred from the selected provider', async () => {
  select('codex')
  const roots: string[] = []
  const bridge = {
    runtime: {
      async run(_kind: string, options: { root: string }) {
        roots.push(options.root)
        return { ok: true, text: 'Checked' }
      },
    },
  } as any
  Object.assign(window, { opendevvNative: bridge })
  const args = { system: 'Review', prompt: 'Trace the callers', onDelta() {} }
  await assert.rejects(askStream(args), /project folder/)
  const project = { bridge, root: 'active/site' }
  const stopped = AbortSignal.abort()
  await assert.rejects(askStream({ ...args, signal: stopped }, undefined, project), { name: 'AbortError' })
  await assert.rejects(ask({ ...args, signal: stopped }, undefined, project), { name: 'AbortError' })
  const result = await askStream(args, undefined, project)
  assert.equal(result.text, 'Checked')
  assert.deepEqual(roots, ['active/site'])
  assert.doesNotMatch(localStorage.getItem(KEYS.openDevv)!, /active\/site/)
})

test('an embedded tool sends prompts to its parent without touching the vault', async () => {
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ provider: 'openai', keys: { openai: '' }, models: { openai: 'host-model' } }))
  location.search = '?embed=1'
  Object.assign(window, {
    opendevvNative: { opendevv: { secret: { get: () => assert.fail('Unexpected frame vault read') } } },
    parent: { postMessage(message: any, origin: string, [port]: MessagePort[]) {
      assert.equal(origin, location.origin)
      assert.equal(message.type, 'opendevv:ask')
      assert.deepEqual(JSON.parse(JSON.stringify(message.options)), { system: 'hello' })
      port.postMessage({ result: { text: 'reply' } })
      port.close()
    } },
  })
  assert.equal(resolveSettings()?.model, 'host-model')
  assert.equal(resolveSettings()?.apiKey, '')
  await assert.rejects(requestSettings(), NotConnectedError)
  assert.equal((await ask({ system: 'hello' })).text, 'reply')
})

test('changing tabs and selecting a prompt preserve registered frame URLs and standalone deep links', () => {
  const replacements: string[] = []
  Object.assign(globalThis, { history: { replaceState: (_: unknown, _title: string, url: string) => replacements.push(url) } })
  const prompts = new MillionController(() => {})
  const exercise = () => {
    syncUrlTab('expert-network')
    prompts.set({ text: 'docs' })
    assert.ok(prompts.openNumber(5))
  }
  exercise()
  assert.deepEqual(replacements, [location.pathname + '?tab=expert-network', location.pathname + '?q=docs', location.pathname + '#5'])
  replacements.length = 0
  Object.assign(window, { parent: {} })
  location.search = '?embed=1'
  exercise()
  assert.deepEqual(replacements, [])
})

test('standalone trial consent opens in the requesting tab', () => {
  let destination = ''
  Object.assign(globalThis, { location: { assign: (url: string) => { destination = url } } })
  enableTestMode()
  assert.equal(destination, 'OpenDevv.dc.html?connect=trial')
})
