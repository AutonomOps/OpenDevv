/**
 * The viewport of an agent's preview checks. In live Gemini runs every check_preview reported "viewport": "264x100":
 * the agents checked the page at the size of the person's floating preview card (1 by 1 when it was folded), so they
 * only ever saw the phone layout. The checks now load the page at a desktop viewport, or a phone's when asked, on a page
 * that draws the frame at that size and scales it to fit the person's card (app/view.ts).
 */
import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { DESKTOP_VIEWPORT, PreviewHost, previewViewport } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'

/** A host on a stand-in frame of the person's card size, as tests/preview-host.test.ts builds it. */
function sandbox(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } })
  const sent: any[] = []
  const frame = { src: '', clientWidth: 264, clientHeight: 100, setAttribute() {}, contentWindow: { postMessage: (data: unknown) => sent.push(data) } }
  const host = new PreviewHost(() => frame)
  t.after(() => {
    host.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const message = (kind: string, data: object = {}) =>
    host._onMsg({ origin: 'null', source: frame.contentWindow, data: { __opendevv: 1, ticket: frame.src.split('#')[1], kind, title: 'Sample', ...data } })
  /** Lets the pending awaits run, then moves the timers on. */
  const settle = async (ms = 0) => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
    t.mock.timers.tick(ms)
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }
  return { frame, host, sent, message, settle }
}

test('a check names the desktop viewport unless it asks for a width, and a phone width gets a phone height', () => {
  assert.deepEqual(previewViewport(), DESKTOP_VIEWPORT)
  assert.deepEqual(DESKTOP_VIEWPORT, { width: 1280, height: 800 })
  assert.deepEqual(previewViewport(390), { width: 390, height: 844 })
  assert.deepEqual(previewViewport('768'), { width: 768, height: 800 })
  assert.deepEqual(previewViewport(100), { width: 320, height: 844 })
  assert.deepEqual(previewViewport(5000), { width: 1920, height: 800 })
  assert.deepEqual(previewViewport('wide'), DESKTOP_VIEWPORT)
  assert.deepEqual(previewViewport(''), DESKTOP_VIEWPORT)
})

test("an agent's page waits for the frame to take its viewport; the person's live page takes the frame's own size", async t => {
  const { frame, host, sent, message, settle } = sandbox(t)
  let redraws = 0
  host.onViewport = () => redraws++
  const loading = host.load('<h1>Agent</h1>', undefined, 'r1', { width: 1280, height: 800 })
  assert.deepEqual(host.viewport, { width: 1280, height: 800 })
  assert.equal(redraws, 1, 'The page redraws the frame at the new size')
  message('preview-host')
  await settle(16)
  assert.deepEqual(sent, [], 'The HTML waits while the frame still has the size of the card')
  // The page's next render gives the frame the viewport, whatever the card's size.
  frame.clientWidth = 1280
  frame.clientHeight = 800
  await settle(16)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].html, '<h1>Agent</h1>')
  message('ready')
  await settle(450)
  assert.equal((await loading).ok, true)

  const live = host.load('<h1>Live</h1>', undefined, 'r1')
  assert.equal(host.viewport, null)
  assert.equal(redraws, 2, 'The frame goes back to the size of the card')
  message('preview-host')
  await settle()
  assert.equal(sent.at(-1).html, '<h1>Live</h1>', 'A page without a viewport goes at once')
  message('ready')
  await settle(450)
  assert.equal((await live).ok, true)
})

test('a page that cannot draw the frame at another size loads every page at the frame size, as before', async t => {
  const { host, sent, message, settle } = sandbox(t)
  const loading = host.load('<h1>Classic</h1>', undefined, 'r1', { width: 1280, height: 800 })
  assert.equal(host.viewport, null)
  message('preview-host')
  await settle()
  assert.equal(sent.length, 1)
  message('ready')
  await settle(450)
  assert.equal((await loading).ok, true)
})

test('a frame that never takes the size still loads the page after two seconds', async t => {
  const { host, sent, message, settle } = sandbox(t)
  host.onViewport = () => {}
  const loading = host.load('<h1>Late</h1>', undefined, 'r1', { width: 1280, height: 800 })
  message('preview-host')
  await settle(16)
  assert.equal(sent.length, 0)
  // The wait counts the clock; the mocked timers do not move it.
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 2001)
  await settle(16)
  assert.equal(sent.length, 1)
  message('ready')
  await settle(450)
  assert.equal((await loading).ok, true)
})

// While a check waited for its viewport, a second load took the same sandbox: both resolved ok with the second page, and
// the first check reported a page it never loaded, at no viewport. A load that comes now replaces the waiting one.
test("a person's Reload while a check waits for its viewport replaces the check, which says so", async t => {
  const { frame, host, sent, message, settle } = sandbox(t)
  host.onViewport = () => {}
  const check = host.load('<h1>Agent</h1>', undefined, 'r1', { width: 1280, height: 800 })
  const first = frame.src
  await settle(16)
  const live = host.load('<h1>Live</h1>', undefined, 'r1')
  assert.notEqual(frame.src, first, 'The reload starts a sandbox of its own')
  assert.equal(host.viewport, null)
  message('preview-host')
  await settle(16)
  message('ready')
  await settle(450)
  assert.deepEqual(await check, { ok: false, title: '', logs: [] })
  assert.equal((await live).ok, true)
  assert.deepEqual(sent.map(m => m.html), ['<h1>Live</h1>'])
})

test("two workers' checks at once: the second replaces the first, which says so", async t => {
  const { frame, host, sent, message, settle } = sandbox(t)
  host.onViewport = () => {}
  const a = host.load('<h1>About</h1>', undefined, 'r1', { width: 1280, height: 800 })
  const first = frame.src
  await settle()
  frame.clientWidth = 1280
  frame.clientHeight = 800
  const b = host.load('<h1>Home</h1>', undefined, 'r1', { width: 1280, height: 800 })
  assert.notEqual(frame.src, first)
  message('preview-host')
  await settle(16)
  message('ready')
  await settle(450)
  assert.equal((await a).ok, false)
  assert.equal((await b).ok, true)
  assert.deepEqual(sent.map(m => m.html), ['<h1>Home</h1>'])
  assert.deepEqual(host.viewport, { width: 1280, height: 800 })
})

/** buildPreview's document, for a page without linked files: node has no DOMParser. */
function stubDomParser(t: TestContext) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser')
  class Parser {
    parseFromString(html: string) {
      return {
        querySelectorAll: () => [],
        createElement: () => ({ textContent: '' }),
        head: { prepend() {} },
        documentElement: { outerHTML: html },
      }
    }
  }
  Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: Parser })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'DOMParser', prior)
    else Reflect.deleteProperty(globalThis, 'DOMParser')
  })
}

test("check_preview loads the page at the desktop viewport, or the phone width it asks for, not the card's size", async t => {
  stubDomParser(t)
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', '<h1>Students</h1>')
  const loads: any[] = []
  // The modern page, which draws the frame at the size a check asks for.
  const preview = {
    logs: [], dialogs: [], seq: 0, reported: 0, viewport: null as any, onViewport() {},
    load: async (...args: any[]) => {
      loads.push(args)
      preview.viewport = args[3] ?? null
      return { ok: true, title: 'Students', logs: [] }
    },
    evaluate: async () => JSON.stringify({ title: 'Students', viewport: `${preview.viewport?.width}x${preview.viewport?.height}` }),
  }
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview, emit() {}, approve: async () => 'yes' })
  const check = engine.tools('read', { qa: true }).find((tool: any) => tool.name === 'check_preview')!
  assert.match(check.description, /1280×800 desktop viewport/)
  assert.equal(check.input_schema.properties.width.type, 'number')
  const desktop = JSON.parse(await engine.runTool('evaluator', check, {}) as string)
  assert.deepEqual(loads[0][3], { width: 1280, height: 800 })
  assert.equal(desktop.snapshot.viewport, '1280x800')
  const phone = JSON.parse(await engine.runTool('evaluator', check, { width: 390 }) as string)
  assert.deepEqual(loads[1][3], { width: 390, height: 844 })
  assert.equal(phone.snapshot.viewport, '390x844')
})

test('on a page that keeps the preview at its own size, check_preview promises no viewport and takes no width', async () => {
  // The classic pages show the agent's page at the size of the person's preview: a width would be ignored.
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', '<h1>Students</h1>')
  const preview = { logs: [], dialogs: [], seq: 0, reported: 0, viewport: null, load: async () => ({ ok: true }), evaluate: async () => '{}' }
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview, emit() {}, approve: async () => 'yes' })
  const check = engine.tools('read', { qa: true }).find((tool: any) => tool.name === 'check_preview')!
  assert.doesNotMatch(check.description, /1280|viewport unless|same viewport/)
  assert.match(check.description, /at the size the preview has on screen/)
  assert.deepEqual(Object.keys(check.input_schema.properties), ['entry'])
})

test("run_in_preview refuses the person's reloaded page and runs in the page check_preview loaded", async t => {
  const { frame, host, sent, message, settle } = sandbox(t)
  host.onViewport = () => {}
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', '<h1>Students</h1>')
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview: host, emit() {}, approve: async () => 'yes' })
  const run = engine.tools('read', { qa: true }).find((tool: any) => tool.name === 'run_in_preview')!
  const load = async (viewport?: { width: number; height: number }) => {
    if (viewport) Object.assign(frame, { clientWidth: viewport.width, clientHeight: viewport.height })
    const loading = host.load('<h1>Students</h1>', undefined, ws.revision, viewport)
    message('preview-host')
    await settle(16)
    message('ready')
    await settle(450)
    assert.equal((await loading).ok, true)
  }
  // The live preview reloaded the frame with the person's page, at the size of their card.
  await load()
  await assert.rejects(engine.runTool('evaluator', run, { script: 'return innerWidth' }), /shows the live page, not one check_preview loaded\. Run check_preview first/)
  assert.equal(sent.filter(m => m.__opendevvEval).length, 0, 'No script reached the person\'s page')

  await load({ width: 1280, height: 800 })
  const running = engine.runTool('evaluator', run, { script: 'return innerWidth' })
  await settle()
  const { id } = sent.at(-1)
  message('eval', { id, ok: true, result: '1280' })
  assert.equal(JSON.parse(await running as string).result, 1280)
})
