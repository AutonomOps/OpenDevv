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
