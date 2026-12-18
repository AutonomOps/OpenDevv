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
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', [
    '<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="https://cdn.example.com/kit.css">',
    '<h1>School</h1><img src="img/logo.png" alt="Logo"><img src="https://cdn.example.com/a.png" alt="">',
    '<script src="app.js">window.fallback = true</script><script src="present.js"></script>',
  ].join(''))
  await ws.write('present.js', 'window.present = true')
  const { html, missing } = await buildPreview(ws, 'index.html')
  assert.equal(missing.length, 3)
  assert.doesNotMatch(html!, /href="styles\.css"|src="app\.js"|src="img\/logo\.png"/, 'No request for a missing file')
  assert.match(html!, /<link rel="stylesheet" data-missing="styles\.css">/)
  assert.match(html!, /<script data-missing="app\.js"><\/script>/, "The script's own text does not run in its place")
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
