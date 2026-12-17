import assert from 'node:assert/strict'
import test from 'node:test'
import { TestPilotController } from '../packages/extras/src/testpilot/controller'
import { testPilotPlus } from '../packages/extras/src/testpilot/plus'
import type { Run } from '../packages/extras/src/testpilot/types'

function setup() {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} })
  const c = new TestPilotController(() => {}, { createRef: () => ({ current: null }) })
  c.scrollTo = () => {}
  const files = ['alpha', 'beta'].map(name => ({
    path: name + '.test.js', code: 'it("' + name + '", () => expect(2).toBe(2))',
    agent: 'unit' as const, fence: 'js', done: true,
  }))
  const data: Run = {
    id: 'run1', at: 1, project: c.proj.project!.name, module: c.moduleId,
    type: 'unit', framework: 'vitest', agents: ['unit'], targets: [...c.selected],
    focus: 'Check retries', result: { plan: '', notes: '', files, truncated: false },
    model: 'local', ms: 1, cost: null, revisions: 0,
  }
  c.history = [{ id: data.id, at: data.at, title: 'Retry tests', data }]
  return c
}

test('Resume restores the latest run and preserves active work when busy', t => {
  const c = setup()
  t.after(() => c.dispose())
  c.busy = 'generate'
  testPilotPlus(c).onTpResume()
  assert.equal(c.result, null)
  assert.equal(c.flashText, '')
  c.busy = ''
  c.error = 'Previous failure'
  c.notConnected = true
  testPilotPlus(c).onTpResume()
  assert.equal(c.error, '')
  assert.equal(c.notConnected, false)
  assert.equal(c.activeFile, 'alpha.test.js')
  assert.equal(c.focus, 'Check retries')
  assert.equal(c.quality?.tests, 2)
  assert.match(c.flashText, /Restored: Retry tests/)
})

test('Drop removes a file from every output without changing the saved run', t => {
  const c = setup()
  t.after(() => c.dispose())
  testPilotPlus(c).onTpResume()
  const [alpha, beta] = testPilotPlus(c).tpChecks
  c.busy = 'save'
  alpha.onDrop()
  assert.equal(c.outFiles().length, 2)
  c.busy = ''
  c.saveReport = [{ path: 'alpha.test.js', status: 'skipped', detail: 'already exists' }]
  alpha.onDrop()
  assert.deepEqual(c.saveReport, [])
  assert.deepEqual(c.outFiles().map(f => f.path), ['beta.test.js'])
  assert.deepEqual(c.planned, ['beta.test.js'])
  assert.equal(c.activeFile, 'beta.test.js')
  assert.equal(c.quality?.tests, 1)
  assert.equal(c.run?.result.files.length, 1)
  assert.doesNotMatch(c.runCommand(), /alpha/)
  assert.match(c.runCommand(), /beta/)
  c.addToSession()
  assert.equal(c.proj.project!.files.some(f => f.path === 'alpha.test.js'), false)
  assert.equal(c.proj.project!.files.some(f => f.path === 'beta.test.js'), true)
  beta.onDrop()
  assert.equal(c.activeFile, '')
  assert.equal(c.runCommand(), '')
  assert.equal(c.quality?.tests, 0)
  assert.deepEqual(c.outFiles(), [])
  assert.equal(c.history[0].data.result.files.length, 2)
  testPilotPlus(c).onTpResume()
  assert.deepEqual(testPilotPlus(c).tpChecks.map(k => k.path), ['alpha.test.js', 'beta.test.js'])
})

test('Missing-file recovery respects a reviewed plan after restore and after the last drop', async t => {
  const c = setup()
  t.after(() => c.dispose())
  const entry = c.history[0]
  const [first, second] = c.preview().plans
  entry.data.planned = [first.path, second.path]
  entry.data.result.files[0].path = first.path
  entry.data.result.files[1].path = second.path
  testPilotPlus(c).onTpResume()
  assert.deepEqual(c.planned, [first.path, second.path])
  assert.ok(c.preview().plans.length > 2)
  testPilotPlus(c).tpChecks[0].onDrop()
  await c.revise('missing')
  assert.equal(c.run?.revisions, 0)
  assert.deepEqual(c.run?.planned, [second.path])
  testPilotPlus(c).tpChecks[0].onDrop()
  await c.revise('missing')
  assert.equal(c.run?.revisions, 0)
  assert.deepEqual(c.planned, [])
  assert.deepEqual(entry.data.planned, [first.path, second.path])
})

test('Resume distinguishes a saved plan from the current flight plan', t => {
  const c = setup()
  t.after(() => c.dispose())
  const saved = c.history[0].data
  const [first, second] = c.preview().plans
  saved.planned = [first.path]
  saved.result.files[0].path = first.path
  saved.result.files[1].path = second.path
  testPilotPlus(c).onTpResume()
  const [planned, extra] = testPilotPlus(c).tpChecks
  assert.match(planned.line, /path follows the plan/)
  assert.match(extra.line, /path not in the plan/)
  assert.deepEqual(c.runPlans.map(p => p.sources), [first.sources])
  assert.ok(c.lastRequest?.system.includes(first.path))
  assert.equal(c.lastRequest?.system.includes(second.path), false)
})

test('a saved run from another project keeps its files without taking live sources', async t => {
  const c = setup()
  t.after(() => c.dispose())
  const saved = c.history[0].data
  const [first] = c.preview().plans
  saved.project = 'Another repository'
  saved.planned = [first.path]
  saved.result.files[0].path = first.path
  saved.result.files[0].done = false
  const selection = [...c.selected]
  saved.targets = first.units.map(u => u.id)
  testPilotPlus(c).onTpResume()
  assert.deepEqual([...c.selected], selection)
  assert.deepEqual(c.runPlans, [])
  assert.equal(c.lastRequest, null)
  assert.equal(c.outFiles().length, 2)
  assert.match(testPilotPlus(c).tpChecks[0].line, /path follows the plan/)
  await c.revise('missing')
  assert.match(c.flashText, /Open Another repository/)
  assert.equal(c.run?.revisions, 0)
  assert.equal(c.outFiles().length, 2)
})

test('a delayed worker cannot restore a report after its file is dropped', async t => {
  const c = setup()
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document')
  t.after(() => {
    c.dispose()
    if (doc) Object.defineProperty(globalThis, 'document', doc)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  Object.assign(window, { addEventListener() {}, removeEventListener() {} })
  const frame = { setAttribute() {}, remove() {}, onerror() {} }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => frame, body: { append() {} },
  } })
  testPilotPlus(c).onTpResume()
  const [alpha] = testPilotPlus(c).tpChecks
  const pending = alpha.onRun()
  alpha.onDrop()
  frame.onerror()
  await pending
  assert.equal(testPilotPlus(c).tpHasRun, false)
})

test('saved paths still match after a reload without silently attaching a namesake folder', async t => {
  const c = setup()
  t.after(() => c.dispose())
  const saved = c.history[0].data
  const [first] = c.preview().plans
  saved.planned = [first.path]
  saved.result.files[0].path = first.path
  c.proj.project = { ...c.proj.project!, kind: 'folder' }
  saved.result.files[0].done = false
  testPilotPlus(c).onTpResume()
  assert.match(testPilotPlus(c).tpChecks[0].line, /path follows the plan/)
  assert.deepEqual(c.runPlans, [])
  assert.equal(c.lastRequest, null)
  assert.deepEqual(c.planned, [first.path])
  const prompts: string[] = []
  window.confirm = message => { prompts.push(String(message)); return false }
  c.refineText = 'Test the error path'
  await c.revise('refine')
  await c.revise('missing')
  assert.equal(prompts.length, 2)
  assert.ok(prompts.every(prompt => prompt.includes(saved.project)))
  assert.equal(c.refineText, 'Test the error path')
  assert.equal(c.run?.revisions, 0)
  assert.deepEqual(c.result, saved.result)
  assert.match(c.flashText, /No source files were sent/)
})

test('restored plans reuse unchanged session output without claiming local edits or new targets', async t => {
  const c = setup()
  t.after(() => c.dispose())
  c.proj.project = { ...c.proj.project!, kind: 'folder' }
  const saved = c.history[0].data
  const [first, second] = c.preview().plans
  saved.targets = first.units.map(u => u.id)
  saved.planned = [first.path]
  saved.result.files = [{ ...saved.result.files[0], path: first.path }]
  c.restore(c.history[0])
  c.addToSession()
  c.restore(c.history[0])
  assert.equal(c.lastRequest, null)
  assert.notEqual(c.plans()[0].path, first.path)
  c.selected = new Set(second.units.map(u => u.id))
  c.refineText = 'Cover retries'
  let consent = false
  window.confirm = () => consent
  const requests: string[][] = []
  c.requestFor = plans => {
    requests.push(plans.map(p => p.path))
    assert.ok(plans.every(p => p.sources.every(path => first.sources.includes(path))))
    return null
  }
  await c.revise('refine')
  assert.deepEqual(requests, [])
  consent = true
  await c.revise('refine')
  assert.deepEqual(requests, [[first.path]])
  c.proj.project!.files.find(f => f.path === first.path)!.text += '\n// local edit'
  await c.revise('refine')
  assert.deepEqual(requests, [[first.path], []])
})
