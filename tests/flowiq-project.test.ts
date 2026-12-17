import assert from 'node:assert/strict'
import test from 'node:test'
import { toFile } from '../packages/extras/src/files'
import { FlowIQController } from '../packages/extras/src/flowiq/controller'
import { flowIqPlus } from '../packages/extras/src/flowiq/plus'
import { takeFlowIqHandoff } from '../packages/extras/src/handoffs'
import { flowView } from '../packages/extras/src/flowiq/view'

const schema = 'CREATE TABLE profiles(id INTEGER PRIMARY KEY);'
const project = (name: string, text = schema) => ({
  kind: 'files' as const, name, skipped: 0, files: [toFile('schema.sql', text)],
})

function open() {
  const c = new FlowIQController(() => {}, { createRef: () => ({ current: null }) }, 'db-schema')
  c.flashMsg = () => {}
  return c
}

test.beforeEach(() => {
  Object.assign(globalThis, { window: new EventTarget() })
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } })
})

test('Flow IQ distinguishes projects with identical SQL and preserves origins when restoring and editing', async () => {
  const c = open()
  for (const name of ['portal', 'dashboard']) {
    c.proj.setProject(project(name), false, false)
    await c.importFromProject()
    assert.deepEqual(c.history[0].data.sourceProject, { kind: 'files', name })
    assert.equal(c.history[0].data.source, 'schema.sql')
  }

  const restored = open()
  assert.equal(restored.schemaProject?.name, 'dashboard')
  const versions = flowView(restored).versions
  assert.deepEqual(versions.map(v => v.title), ['dashboard · schema', 'portal · schema'])
  versions[1].onClick()
  assert.equal(restored.schemaProject?.name, 'portal')
  assert.equal(restored.proj.project, null)
  assert.match(flowView(restored).canvasMeta, /portal · schema\.sql$/)
  restored.renameTable('members')
  assert.match(flowView(restored).canvasMeta, /portal · Edited$/)
  restored.proj.setProject(project('invalid', '-- no schema'), false, false)
  await restored.importFromProject()
  assert.match(restored.error, /no CREATE TABLE/)
  assert.equal(restored.history.length, 2)

  // Switching projects before autosave must finish the edit on the original design.
  restored.proj.setProject(project('reports'), false, false)
  await restored.importFromProject()
  assert.equal(restored.error, '')
  assert.equal(restored.history[1].data.schema?.tables[0].name, 'members')
  assert.equal(restored.history[1].data.sourceProject?.name, 'portal')
  assert.equal(flowView(restored).versions[1].title, 'portal · schema (edited)')
  assert.equal(restored.history[0].data.sourceProject?.name, 'reports')
})

test('unassociated SQL, templates and legacy versions never inherit the project picker', async () => {
  const c = open()
  c.proj.setProject(project('portal'), false, false)
  await c.importFromProject()
  c.importSqlText(schema, 'local.sql')
  assert.equal(c.history[0].data.sourceProject, undefined)
  c.restore(c.history[1])
  c.loadTemplate('ecommerce')
  assert.equal(c.history[0].data.sourceProject, undefined)
  const restored = open()
  assert.equal(restored.schemaProject, undefined)
  restored.restore(restored.history[2])
  restored.restore(restored.history[1])
  assert.equal(restored.schemaProject, undefined)
  assert.equal(restored.schemaSource, 'local.sql')
})

function capturePrompts(c: FlowIQController) {
  const prompts: string[] = []
  const parent = {
    postMessage(message: { stream?: boolean, options: { prompt: string } }, origin: string, [port]: MessagePort[]) {
      assert.equal(origin, location.origin)
      prompts.push(message.options.prompt)
      const text = message.stream ? 'flowchart TD\n  Input --> Output\n' : JSON.stringify(c.schema)
      port.postMessage({ accepted: true })
      port.postMessage({ result: { text, model: 'fixture', ms: 10 } })
      port.close()
    },
  }
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { parent }),
    location: new URL('https://app.example/tool?embed=1'),
    fetch: () => assert.fail('Unexpected network request'),
  })
  return prompts
}

test('schema and diagram versions reference the files supplied at request time', async () => {
  const c = open()
  const prompts = capturePrompts(c)
  c.proj.setProject({ ...project('portal'), files: [toFile('model.ts', 'export interface Profile { id: string }')] }, true, false)
  const run = c.importFromProject()
  c.proj.setProject(project('reports'), true, false)
  await run
  assert.equal(c.error, '')
  assert.match(prompts[0], /model\.ts/)
  assert.deepEqual(c.history[0].data.sourceProject, { kind: 'files', name: 'portal' })

  c.setTab('flow')
  const drawing = c.generateDiagram('new')
  c.proj.setProject(project('billing'), true, false)
  await drawing
  assert.equal(c.error, '')
  assert.match(prompts[1], /schema\.sql/)
  assert.deepEqual(c.history[0].data.sourceProject, { kind: 'files', name: 'reports' })
  const restored = open()
  restored.setTab('flow')
  restored.prompts.flow = 'Add validation'
  await restored.generateDiagram('refine')
  assert.equal(restored.error, '')
  assert.match(prompts[2], /Current diagram/)
  assert.deepEqual(restored.history[0].data.sourceProject, { kind: 'files', name: 'reports' })

  // A Studio handoff can replace a project-backed diagram on the same tab.
  localStorage.setItem('opendevv.flowiq.handoff', JSON.stringify({
    kind: 'mermaid', title: 'Sign in', text: 'flowchart TD\n  Profile --> Dashboard', at: Date.now(),
  }))
  const handedOff = open()
  takeFlowIqHandoff(handedOff)
  handedOff.prompts.flow = 'Add a retry'
  await handedOff.run()
  assert.equal(handedOff.error, '')
  assert.match(prompts[3], /Profile --> Dashboard/)
  assert.equal(handedOff.history[0].data.sourceProject, undefined)
  assert.deepEqual(handedOff.history[1].data.sourceProject, { kind: 'files', name: 'reports' })
})

test('an OpenAPI handoff draws from the specification alone, even after switching tabs', async () => {
  const c = open()
  const prompts = capturePrompts(c)
  c.setTab('api')
  c.useCode = true
  c.proj.setProject(project('portal'), true, false)
  await c.run()
  assert.equal(c.error, '')
  const previous = c.history[0]
  assert.equal(previous.data.sourceProject?.name, 'portal')

  const received = open()
  received.setTab('api')
  assert.equal(received.refine, true)
  received.useCode = true
  received.proj.setProject(project('billing'), true, false)
  localStorage.setItem('opendevv.flowiq.handoff', JSON.stringify({
    kind: 'openapi', title: 'Orders', text: 'openapi: 3.1.0\npaths:\n  /orders: {}', at: Date.now(),
  }))
  takeFlowIqHandoff(received)
  assert.equal(flowView(received).runLabel, 'Draw')
  assert.equal(flowView(received).hasVersions, true)
  assert.equal(received.proj.project?.name, 'billing')
  assert.equal(received.proj.selected.size, 0)
  received.setTab('flow')
  received.setTab('api')
  await received.run()
  assert.equal(received.error, '')
  assert.match(prompts[1], /\/orders/)
  assert.doesNotMatch(prompts[1], /Current diagram|Input --> Output|<files>|schema\.sql/)
  assert.equal(received.history[0].data.sourceProject, undefined)
  assert.deepEqual(received.history[1], previous)

  // The previous API remains restorable and keeps its own project.
  flowView(received).versions[1].onClick()
  received.prompts.api = 'Add authentication'
  await received.run()
  assert.equal(received.error, '')
  assert.match(prompts[2], /Current diagram/)
  assert.equal(received.history[0].data.sourceProject?.name, 'portal')
})

test('Share link never substitutes the saved database schema for an empty OpenAPI canvas', async t => {
  const c = open()
  capturePrompts(c)
  const copies: string[] = []
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else Reflect.deleteProperty(globalThis, 'navigator')
  })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { async writeText(text: string) { copies.push(text) } },
  } })
  const messages: string[] = []
  c.flashMsg = message => { messages.push(message) }
  c.importSqlText(schema, 'profiles.sql')
  assert.match(c.erCode, /profiles/)
  localStorage.setItem('opendevv.flowiq.handoff', JSON.stringify({
    kind: 'openapi', title: 'Orders', text: 'openapi: 3.1.0\npaths:\n  /orders: {}', at: Date.now(),
  }))
  takeFlowIqHandoff(c)
  await flowIqPlus(c).onFqShare()
  assert.equal(copies.length, 0)
  assert.match(messages.at(-1)!, /draw or restore/i)

  await c.run()
  assert.equal(c.error, '')
  await flowIqPlus(c).onFqShare()
  c.setTab('db-schema')
  await flowIqPlus(c).onFqShare()
  const payloads = copies.map(link => JSON.parse(Buffer.from(link.split('#flow=')[1], 'base64url').toString()))
  assert.deepEqual(payloads, [
    { tab: 'api', mermaid: c.docs.api!.mermaid },
    { tab: 'db-schema', mermaid: c.erCode },
  ])
})
