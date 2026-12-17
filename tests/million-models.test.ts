import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { MillionController } from '../packages/extras/src/library/millionController'
import { comparisonRoute, ModelPair, testPrompt } from '../packages/extras/src/library/millionModels'
import { bindExtrasBridge } from '../packages/renderer/src/app/extras'
import { KEYS } from '../packages/extras/src/ai'

const connect = (base = 'https://test.example/v1') =>
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ provider: 'custom', models: {custom: 'first'}, bases: {custom: base} }))

beforeEach(() => {
  const win = new EventTarget()
  const data = new Map<string, string>()
  Object.assign(globalThis, {
    window: Object.assign(win, {parent:win}),
    location: new URL('https://app.example/'),
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
    sessionStorage: {getItem: () => null},
    fetch: () => assert.fail('Unexpected network request'),
  })
  connect()
})

test('sample code stays literal even in a filled template or a remix', () => {
  assert.equal(testPrompt('See [paste code, files or details]', '$&'), 'See $&')
  assert.equal(testPrompt('Review it', '$1'), 'Review it\n\nSample input:\n$1')
  assert.equal(testPrompt('Review it', ' '), 'Review it')
  for (const id of ['', ' first ', 'custom', 'x'.repeat(201)]) {
    assert.throws(() => new ModelPair(comparisonRoute()!, 'Input', id, () => {}), /different model/)
  }
  localStorage.setItem(KEYS.openDevv, JSON.stringify({ provider: 'custom', models: { custom: 77 } }))
  assert.equal(comparisonRoute(), null)
})

test('an explicit retry reuses only the failed model and the original request', async () => {
  const calls: any[] = []
  globalThis.fetch = async (url, init) => {
    const request = JSON.parse(String(init?.body))
    calls.push({ url, ...request })
    if (request.model === 'second' && calls.length <= 2) return new Response('private detail', {status:503})
    return Response.json({choices:[{message:{content:'Output from ' + request.model}}]})
  }
  const c = new MillionController(() => {})
  c.openNumber(3)
  c.testInput = 'first sample'
  c.secondModel = 'second'
  await c.compareModels(comparisonRoute()!.key)
  assert.deepEqual(calls.map(r => r.model).sort(), ['first','second'])
  assert.deepEqual(calls[0].messages, calls[1].messages)
  assert.match(calls[0].messages[1].content, /first sample/)
  const pair = c.pair!
  const [a,b] = pair.runs
  const original = structuredClone(a)
  assert.equal(a.result?.text, 'Output from first')
  assert.match(b.error!, /No answer/)
  assert.doesNotMatch(b.error!, /private detail/)
  await pair.run(a)
  c.testInput = 'another sample'
  connect('https://unrelated.example/v1')
  await pair.run(b)
  assert.match(b.error!, /connection changed/)
  assert.equal(calls.length, 2)
  connect()
  await Promise.all([pair.run(b), pair.run(b)])
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[2], calls.find(r => r.model === 'second'))
  assert.deepEqual(a, original)
  assert.equal(b.attempts, 2)
  assert.equal(b.result?.text, 'Output from second')
  assert.ok(pair.cards().every(row => row.complete && row.usage.includes('out')))
})

test('changing prompts cancels both in-flight answers and clears their state', async () => {
  const signals: AbortSignal[] = []
  const active = Promise.withResolvers<void>()
  globalThis.fetch = async (_, init) => {
    signals.push(init!.signal!)
    if (signals.length === 2) active.resolve()
    return new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('Stop','AbortError'))))
  }
  const c = new MillionController(() => {})
  c.openNumber(1)
  c.testInput = 'sample from another prompt'
  c.secondModel = 'second'
  const before = c.compareModels(comparisonRoute()!.key)
  await active.promise
  c.openNumber(2)
  await before
  assert.ok(signals.every(s => s.aborted))
  assert.equal(c.pair, null)
  assert.equal(c.testInput, '')
  assert.equal(c.secondModel, '')
  assert.equal(c.error, '')
  assert.equal(c.open?.index, 1)
})

test('an embedded comparison cannot send a prompt to a different host endpoint', async t => {
  const origin = location.origin
  const src = origin + '/Extras%20-%20File%20Compare.dc.html?embed=1'
  const source = { location: { href: src } }
  const host = window
  const parent = {
    postMessage(data: unknown, _origin: string, ports: MessagePort[]) {
      // Run the parent listener in the top-level window context. The
      // sender remains embedded for each subsequent comparison request.
      Object.assign(host, { parent: host })
      try {
        host.dispatchEvent(Object.assign(new Event('message'), { origin, source, data, ports }))
      } finally {
        Object.assign(host, { parent })
      }
    },
  }
  Object.assign(host, { parent })
  Object.assign(globalThis, { location: new URL(src), document: {
    baseURI: origin, querySelectorAll: () => [{ src, contentWindow: source }],
  } })
  t.after(() => { Reflect.deleteProperty(globalThis, 'document') })
  let baseUrl = 'https://other.example/v1'
  const store = {
    eui: { page: 'extras', extras: { feature: 'compare', tab: null } },
    connected: () => true,
    runSettings: () => ({ provider: 'custom', model: 'first', baseUrl }),
  }
  t.after(bindExtrasBridge(store as unknown as Parameters<typeof bindExtrasBridge>[0]))
  const sent: string[] = []
  globalThis.fetch = async url => {
    sent.push(String(url))
    return Response.json({ choices: [{ message: { content: 'ok' } }] })
  }
  const pair = new ModelPair(comparisonRoute()!, 'private input', 'second', () => {})
  await Promise.all(pair.runs.map(row => pair.run(row)))
  assert.ok(pair.runs.every(row => row.error && !row.result))
  assert.deepEqual(sent, [])
  baseUrl = 'https://test.example/v1/'
  await pair.run(pair.runs[0])
  assert.equal(pair.runs[0].result?.text, 'ok')
  assert.deepEqual(sent, ['https://test.example/v1/chat/completions'])
})
