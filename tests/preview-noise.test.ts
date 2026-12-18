/**
 * OpenDevv's own console collected 27 to 210 errors in each live Gemini run. The live preview reloaded between an
 * agent's writes, so it showed index.html before the styles.css and app.js it links existed, and each reload asked for
 * them: the preview's policy refuses those requests and prints every refusal. The page now asks for no file the
 * workspace lacks, and on the modern page the live preview holds still while a run writes.
 */
import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import vm from 'node:vm'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { Store } from '../packages/renderer/src/store/Store'
import { buildPreview } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { fakeDomParser } from './fixtures/fake-dom'
import { previewPage } from './fixtures/preview-page'

test('a page asks for no linked file the workspace lacks, and keeps its elements marked', async t => {
  fakeDomParser(t)
  // A folder that looks up the files its scan leaves out, as a browser folder does (localfs.ts): images among them.
  const ws = new Workspace({ kind: 'local', name: 'sample', source: { exists: async () => false } })
  await ws.write('index.html', [
    '<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="https://cdn.example.com/kit.css">',
    '<h1>School</h1><img src="img/logo.png" alt="Logo"><img src="https://cdn.example.com/a.png" alt="">',
    '<script src="app.js">window.fallback = true</script><script src="present.js"></script>',
    '<script type="module" src="charts.js" onerror="useTable()"></script>',
  ].join(''))
  await ws.write('present.js', 'window.present = true')
  const { html, missing } = await buildPreview(ws, 'index.html')
  assert.equal(missing.length, 4)
  assert.doesNotMatch(html!, /href="styles\.css"|src="app\.js"|src="charts\.js"|src="img\/logo\.png"/, 'No request for a missing file')
  assert.match(html!, /<link rel="stylesheet" data-missing="styles\.css">/)
  const fails = 'document.currentScript&&document.currentScript.dispatchEvent(new Event("error"))'
  assert.ok(html!.includes(`<script data-missing="app.js">${fails}</script>`), 'The script fails on itself; its own text does not run in its place')
  assert.match(html!, /<script onerror="useTable\(\)" data-missing="charts\.js">document\.currentScript/, 'A module fails as a classic script, keeping its handler')
  assert.match(html!, /<img src="data:," alt="Logo" data-missing="img\/logo\.png">/, 'The image fails to load, with no request')
  assert.match(html!, /href="https:\/\/cdn\.example\.com\/kit\.css"/, 'Other addresses are left as they are')
  assert.match(html!, /src="https:\/\/cdn\.example\.com\/a\.png"/)
  assert.match(html!, /<script data-src="present\.js">window\.present = true/)
})

/** A store on the stand-ins tests/workspace-lifecycle.test.ts uses, counting the live preview's reloads. */
function store(t: TestContext, proto: object) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const app: any = Object.assign(Object.create(proto), {
    ui: {}, eui: {}, ws, frameRef: {}, running: false, disposed: false,
    preview: { checks: 0, engineLoadAt: 0, logs: [] },
    changed() {}, notify() {},
  })
  let reloads = 0
  app.refreshPreview = async () => { reloads++ }
  return { app, ws, reloads: () => reloads }
}

test('on the modern page the live preview holds still while a run writes, and reloads when it ends', async t => {
  const { app, reloads } = store(t, OpenDevvStore.prototype)
  app.onWsChange({ type: 'write' })
  t.mock.timers.tick(700)
  assert.equal(reloads(), 1, 'Without a run it follows the files')

  app.running = true
  app.onWsChange({ type: 'write' })
  t.mock.timers.tick(5000)
  app.onWsChange({ type: 'write' })
  t.mock.timers.tick(5000)
  assert.equal(reloads(), 1, 'No reload between the writes of a run')

  // store/runs.ts at the end of a run
  app.running = false
  app.schedulePreview(300)
  t.mock.timers.tick(300)
  assert.equal(reloads(), 2)
})

test('a write during a run drops a live reload that was waiting from before it', async t => {
  const { app, reloads } = store(t, OpenDevvStore.prototype)
  app.onWsChange({ type: 'write' })
  app.running = true
  app.onWsChange({ type: 'write' })
  t.mock.timers.tick(5000)
  assert.equal(reloads(), 0)
})

/** A modern store whose request goes through a preparation step (the graph lookup) before its run starts. */
function preparing(t: TestContext, graphStep: () => Promise<string>) {
  const { app, ws, reloads } = store(t, OpenDevvStore.prototype)
  const pushed: any[] = []
  Object.assign(app, {
    es: { enhance: false, skills: false, memory: false, workflow: false }, queue: [], approvals: {}, sessions: [],
    push: (_s: unknown, block: any) => pushed.push(block), saveSessions() {}, settleAllWaits() {},
    graphOn: () => true, graphStep,
  })
  const session = { blocks: [{ type: 'user', cpId: 'cp1', text: 'Build it' }], turns: [] as any[], usage: { in: 0, out: 0, cost: 0 } }
  const run = () => app.startRun(session, 'Build it', { cpId: 'cp1', mode: 'build', strategy: 'solo', opts: {} })
  return { app, ws, reloads, pushed, session, run }
}

test('a stop while the request is prepared reloads the live preview it held', async t => {
  const lookup = Promise.withResolvers<string>()
  const { app, reloads, pushed, run } = preparing(t, () => lookup.promise)
  const running = run()
  assert.equal(app.running, true, 'The preparation holds the live preview like a run')
  // A Terminal command ends and its rescan changes a page while the request is prepared.
  app.onWsChange({ type: 'scan' })
  t.mock.timers.tick(1000)
  assert.equal(reloads(), 0)
  app.stop()
  lookup.resolve('')
  await running
  assert.equal(app.running, false)
  assert.equal(pushed.at(-1).type, 'stopped')
  t.mock.timers.tick(300)
  assert.equal(reloads(), 1, 'The preview shows the files as they are now')
})

test('a run that cannot start after its preparation ends the hold and says why', async t => {
  const { app, reloads, pushed, session, run } = preparing(t, async () => '')
  app.prepareMcp = () => { throw new Error('The MCP settings could not be read.') }
  await assert.rejects(run(), /MCP settings/)
  assert.equal(app.running, false, 'Later requests do not wait behind a run that is not there')
  assert.equal(session.turns[0].status, 'failed')
  assert.deepEqual(pushed.at(-1), { type: 'error', message: 'The MCP settings could not be read.', soft: true })
  t.mock.timers.tick(300)
  assert.equal(reloads(), 1)
})

test("a person's Reload during a run loads, even when the agent writes while it builds the page", async t => {
  fakeDomParser(t)
  const { app, ws } = store(t, OpenDevvStore.prototype)
  await ws.write('index.html', '<h1>School</h1>')
  const loads: string[] = []
  Object.assign(app, { frameRef: { current: {} }, previewHost: { load: async (html: string) => { loads.push(html); return { ok: true } }, reset() {} } })
  delete app.refreshPreview
  app.running = true
  const reload = app.refreshPreview()
  app.onWsChange({ type: 'write' })
  await reload
  assert.equal(loads.length, 1, 'The write drops only the reload it would have scheduled')
})

test('classic pages keep following the files during a run', async t => {
  const { app, reloads } = store(t, Store.prototype)
  app.running = true
  app.onWsChange({ type: 'write' })
  t.mock.timers.tick(700)
  assert.equal(reloads(), 1)
})

test("the agent's type() leaves focus alone in a frame that cannot take it, and still fills the field", () => {
  // The browser refuses focus to a frame a person has not clicked into and prints each refusal in OpenDevv's console.
  const { page } = previewPage()
  const events: string[] = []
  let focused = 0
  page.Event = class { constructor(readonly type: string) {} }
  page.field = { value: '', focus: () => { focused++ }, dispatchEvent: (e: any) => events.push(e.type) }
  page.document.hasFocus = () => false
  page.navigator.userActivation = { isActive: false }
  vm.runInContext("window.__opendevv.type(field, 'Ann')", page)
  assert.deepEqual([focused, page.field.value, events], [0, 'Ann', ['input', 'change']])
  // A frame with focus, or one a person just clicked, takes it.
  page.document.hasFocus = () => true
  vm.runInContext("window.__opendevv.type(field, 'Bo')", page)
  page.document.hasFocus = () => false
  page.navigator.userActivation = { isActive: true }
  vm.runInContext("window.__opendevv.type(field, 'Cy')", page)
  assert.deepEqual([focused, page.field.value], [2, 'Cy'])
})

test('a missing file still fails with an error event, so the page can fall back', () => {
  const { page, dispatch } = previewPage()
  const fired: string[] = []
  page.Event = class { constructor(readonly type: string) {} }
  const element = (name: string) => ({ dispatchEvent: (e: any) => fired.push(`${name} ${e.type}`) })
  // The bridge fires the event on each stylesheet link without its file once the page is parsed.
  page.document.querySelectorAll = (selector: string) => (selector === 'link[data-missing]' ? [element('styles.css'), element('theme.css')] : [])
  dispatch('DOMContentLoaded')
  assert.deepEqual(fired, ['styles.css error', 'theme.css error'])
  // A missing script fires it on itself where it stands, before the scripts after it run.
  page.document.currentScript = element('app.js')
  vm.runInContext('document.currentScript&&document.currentScript.dispatchEvent(new Event("error"))', page)
  assert.deepEqual(fired.at(-1), 'app.js error')
})
