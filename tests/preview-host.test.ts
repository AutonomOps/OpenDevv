import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { PreviewHost } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'

function sandbox(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { addEventListener() {}, removeEventListener() {} },
  })
  const sent: unknown[] = []
  const frame = { src: '', setAttribute() {}, contentWindow: { postMessage: (data: unknown) => sent.push(data) } }
  const host = new PreviewHost(() => frame)
  t.after(() => {
    host.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const ticket = () => frame.src.split('#')[1]
  const message = (kind: string, token = ticket(), origin = 'null', source: object = frame.contentWindow) => {
    host._onMsg({ origin, source, data: { __opendevv: 1, ticket: token, kind, title: 'Sample' } })
  }
  const complete = async () => {
    message('ready')
    await Promise.resolve()
    t.mock.timers.tick(450)
  }
  return { frame, host, sent, ticket, message, complete }
}

test('cold preview navigation leaves the full page budget after the authenticated handoff', async t => {
  const { host, sent, ticket, message, complete } = sandbox(t)
  const loading = host.load('page')
  const token = ticket()
  message('preview-host', token, 'https://example.org')
  message('preview-host', token, 'null', {})
  message('preview-host', 'other')
  message('ready')
  t.mock.timers.tick(14_999)
  assert.deepEqual(sent, [])
  message('preview-host')
  t.mock.timers.tick(9_999)
  await complete()
  assert.deepEqual(await loading, { ok: true, title: 'Sample', logs: [] })
  assert.deepEqual(sent, [{ ticket: token, html: 'page' }])
})

test('a missing sandbox, stalled page and successful retry keep separate tickets and deadlines', async t => {
  const { host, sent, ticket, frame, message, complete } = sandbox(t)
  const first = host.load('missing')
  const old = ticket()
  t.mock.timers.tick(15_000)
  assert.match((await first).error!, /starting the sandbox/)
  assert.equal(frame.src, 'about:blank')

  const second = host.load('stalled')
  const stalled = ticket()
  message('preview-host', old)
  message('preview-host')
  t.mock.timers.tick(9_000)
  message('preview-host')
  t.mock.timers.tick(1_000)
  assert.match((await second).error!, /loading the page/)
  assert.deepEqual(sent, [{ ticket: stalled, html: 'stalled' }])
  assert.equal(frame.src, 'about:blank')
  await assert.rejects(host.evaluate('return true'), /Load the preview/)

  const third = host.load('recovered')
  message('preview-host')
  message('ready', stalled)
  await assert.rejects(host.evaluate('return true'), /Load the preview/)
  await complete()
  assert.equal((await third).ok, true)
  t.mock.timers.tick(30_000)
  assert.notEqual(frame.src, 'about:blank')
})

test('an explicit load deadline covers navigation and page startup together', async t => {
  const { host, message, frame } = sandbox(t)
  const loading = host.load('bounded', 100)
  t.mock.timers.tick(90)
  message('preview-host')
  t.mock.timers.tick(10)
  assert.match((await loading).error!, /loading the page/)
  assert.equal(frame.src, 'about:blank')
})

test('agent probes reject edits before dispatch and during evaluation, then recover on reload', async t => {
  const { host, sent, message, complete, frame, ticket } = sandbox(t)
  const ws = new Workspace({ kind: 'local', name: 'Page', source: {} })
  await ws.write('index.html', '<h1>Before</h1>')
  const engine = new Engine({ ws, preview: host, settings: { provider: 'builtin', model: 'test' }, emit() {} })
  const tool = engine.tools('read').find(t => t.name === 'run_in_preview')
  assert.ok(tool)
  const probe = () => engine.runTool('evaluator', tool, { script: 'return document.body.innerText' })
  const reload = async () => {
    const loading = host.load(await ws.read('index.html'), undefined, ws.revision)
    message('preview-host')
    await complete()
    assert.ok((await loading).ok)
  }
  const answer = (result: string) => {
    const { id } = sent.at(-1) as { id: string }
    host._onMsg({ origin: 'null', source: frame.contentWindow,
      data: { __opendevv: 1, ticket: ticket(), kind: 'eval', id, ok: true, result } })
  }

  await reload()
  await ws.write('index.html', '<h1>Changed</h1>')
  const stale = probe()
  t.mock.timers.tick(15_000)
  await assert.rejects(stale, /check_preview/)
  assert.equal(sent.length, 1, 'Only the original HTML should have reached the stale frame')

  await reload()
  const pending = probe()
  await ws.write('index.html', '<h1>After</h1>')
  answer('Changed')
  await assert.rejects(pending, /Workspace changed while running/)

  await reload()
  const current = probe()
  answer('After')
  assert.deepEqual(JSON.parse(await current), { result: 'After', console: [] })
})
