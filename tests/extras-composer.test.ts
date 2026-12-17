import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEmbedded, openTool, sendToAICoding } from '../packages/extras/src/state'
import { bindExtrasBridge } from '../packages/renderer/src/app/extras'

test('embedded prompts stay with the originating workspace on web and desktop', t => {
  const messages: unknown[][] = []
  const parent = {
    location: { origin: '', pathname: '' },
    postMessage: (...args: unknown[]) => messages.push(args),
  }
  const child = { parent, location: { search: '?embed=1&tab=tests', origin: '' } }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: child })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))

  for (const [origin, pathname] of [
    ['http://127.0.0.1:3001', '/'],
    ['app://opendevv', '/index.html'],
    ['https://example.org', '/OpenDevv.dc.html'],
    ['https://example.org', '/OpenDevv.html'],
  ]) {
    child.location.origin = origin
    parent.location = { origin, pathname }
    assert.equal(isEmbedded(), true)
    openTool('amplify')
    assert.deepEqual(messages.splice(0), [[{ type: 'opendevv:open-extras', id: 'amplify' }, origin]])
    sendToAICoding('Plan a change')
    assert.deepEqual(messages.splice(0), [[{ type: 'opendevv:compose', text: 'Plan a change' }, origin]])
  }

  // There is no writable storage or window.open in this fixture. An
  // unexpected standalone fallback would fail before the final assertion.
  for (const [origin, pathname, search] of [
    ['https://other.example', '/', '?embed=1'],
    ['https://example.org', '/other/OpenDevv.html', '?embed=1'],
    ['https://example.org', '/index.html', ''],
    ['https://example.org', '/OpenDevv.dc.html.bak', '?embed=1'],
  ]) {
    parent.location = { origin, pathname }
    child.location.search = search
    assert.equal(isEmbedded(), false)
    sendToAICoding('Keep private')
  }
  Object.defineProperty(parent, 'location', { get() { throw new Error('Inaccessible parent') } })
  assert.equal(isEmbedded(), false)
  sendToAICoding('Keep private')
  assert.deepEqual(messages, [])
})

test('an incoming prompt needs consent before replacing a different draft', t => {
  const origin = 'https://example.org'
  const src = origin + '/Extras%20-%20Amplify%20Prompt.dc.html?embed=1'
  const source = { location: { href: src } }
  const prompts: string[] = []
  let allow = false
  const host = Object.assign(new EventTarget(), {
    confirm(message: string) { prompts.push(message); return allow },
  })
  const values = {
    window: host,
    location: new URL(origin),
    document: { baseURI: origin, querySelectorAll: () => [{ src, contentWindow: source }] },
    localStorage: { getItem: () => null, removeItem() {} },
  }
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => Reflect.deleteProperty(globalThis, name))
  }
  const store = {
    eui: { page: 'extras', extras: { feature: 'amplify', tab: null } },
    composer: 'Unsent draft',
    goE(page: string) { this.eui.page = page },
    setComposer(text: string) { this.composer = text },
    changed() {}, notify() {},
  }
  const detach = bindExtrasBridge(store as Parameters<typeof bindExtrasBridge>[0])
  const send = (text: string) => host.dispatchEvent(Object.assign(new Event('message'), {
    origin, source, data: { type: 'opendevv:compose', text },
  }))
  try {
    send('   ')
    assert.equal(prompts.length, 0)
    send('Incoming prompt')
    assert.equal(prompts.length, 1)
    assert.equal(store.composer, 'Unsent draft')
    assert.equal(store.eui.page, 'extras')
    allow = true
    send('Incoming prompt')
    assert.equal(prompts.length, 2)
    assert.equal(store.composer, 'Incoming prompt')
    assert.equal(store.eui.page, 'code')
    store.eui.page = 'extras'
    send('Incoming prompt')
    assert.equal(prompts.length, 2)
    assert.equal(store.eui.page, 'code')
  } finally {
    detach()
  }
})
