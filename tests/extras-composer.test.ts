import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEmbedded, sendToAICoding } from '../packages/extras/src/state'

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
