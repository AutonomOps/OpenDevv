import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { runChecks, runGates } from '../packages/harness/src/enhance'
import { approvedCriteria, evaluate } from '../packages/harness/src/strategies/verification'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'

const scores = { product_depth: 7, functionality: 8, visual_design: 9, code_quality: 10 }
const criteria = [{ id: 'C1', text: 'Return a count', verify: 'Read the count' }]
const finding = { criterion: 'C1', status: 'PASS', detail: 'Read 1 after incrementing' }
const review = { scores, verdict: 'PASS', findings: [finding], spec: [{ feature: 'Counter', status: 'present' }] }

function engineContext() {
  const events: any[] = []
  const approvals: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false } },
    ws, emit: (e: any) => events.push(e), approve: async (request: any) => { approvals.push(request); return 'no' },
  })
  engine.sleep = async () => {}
  const node = (id: string) => events.filter(e => e.type === 'node' && e.id === id).at(-1)?.state
  return { engine, ws, events, approvals, node }
}

function harness(reply: unknown = review) {
  const ctx = engineContext()
  const turns = [{ title: 'Counter', features: [{ name: 'Counter' }] }, { criteria }, { approved: true, criteria }, reply]
  ctx.engine.json = async () => {
    const result = turns.shift()
    if (result instanceof Error) throw result
    return result
  }
  ctx.engine.loop = async () => {
    await ctx.ws.write('counter.js', 'let counter = 1;')
    return 'Implemented the counter'
  }
  return ctx
}

test('invalid or incomplete contract approvals stop the run before generation', () => {
  for (const input of [
    null, {}, { approved: false, criteria }, { approved: true, criteria: [] },
    { approved: true, criteria: [...criteria, ...criteria] },
    { approved: true, criteria: [{ ...criteria[0], verify: ' ' }] },
  ]) assert.throws(() => approvedCriteria(input))
  assert.deepEqual(approvedCriteria({ approved: true, criteria }), criteria)
})

test('only complete, finite rubric scores and explicit, evidenced verdicts can pass', () => {
  const failures = (reply: unknown, threshold = 7) =>
    evaluate(reply, threshold, ['C1']).findings.filter(f => f.status === 'FAIL')
  assert.deepEqual(failures(review), [])
  for (const reply of [
    null, {}, { ...review, verdict: undefined }, { ...review, verdict: 'PASS?' },
    { ...review, scores: {} }, { ...review, scores: { functionality: 10 } },
    { ...review, findings: [] }, { ...review, findings: [finding, finding] },
    { ...review, findings: [{ ...finding, detail: '' }] },
    { ...review, findings: [finding, { criterion: 'RULE 1', status: 'FAIL', detail: 'Rule violation' }] },
  ]) assert.ok(failures(reply).length)
  for (const value of [0, 6, 11, Infinity, NaN, true, '9', undefined, null]) {
    assert.ok(failures({ ...review, scores: { ...scores, functionality: value } }).length)
  }
  for (const threshold of [NaN, 0, 8, 11]) assert.ok(failures(review, threshold).length)
})

test('single-feature runs label the planner, contract and gate results in the singular', async () => {
  const { engine, events } = harness()
  await engine.run({ strategy: 'harness', prompt: 'Add a counter' })
  const subtitle = (id: string) => events.find(e => e.type === 'node' && e.id === id && e.state === 'done')?.sub
  assert.equal(subtitle('plan'), '1 feature')
  assert.equal(subtitle('contract'), '1 criterion')
  assert.equal(events.find(e => e.kind === 'gates')?.text, 'Gates passed on 1 changed file')
})

test('a rejected evidence receipt leaves the existing file unchanged', async () => {
  const { engine, ws, approvals, events, node } = harness()
  await ws.write('RECEIPT.md', 'keep this')
  const result = await engine.run({ strategy: 'harness', mode: 'ask', prompt: 'Add a counter' })
  assert.equal(result.verdict, 'PASS')
  assert.equal(node('ship'), 'done')
  assert.equal(await ws.read('RECEIPT.md'), 'keep this')
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].path, 'RECEIPT.md')
  assert.equal(approvals[0].before, 'keep this')
  assert.match(approvals[0].after, /Counter/)
  assert.ok(events.some(e => e.kind === 'receipt' && e.data.written === false))
})

test('approved receipts use the same diff-producing write tool as other changes', async () => {
  const { engine, ws, events } = harness()
  engine.approve = async () => 'yes'
  await engine.run({ strategy: 'harness', mode: 'ask', prompt: 'Add a counter' })
  const receipt = await ws.read('RECEIPT.md')
  assert.match(receipt, /Verdict:\*\* PASS/)
  assert.ok(events.some(e => e.type === 'tool' && e.diff?.after === receipt && e.name === 'write_file'))
})

test('a missing feature, missing evidence or failing check keeps shipment blocked', async () => {
  for (const reply of [{}, { ...review, spec: [] }, { ...review, findings: [] }, { ...review, verdict: 'FAIL' }]) {
    const { engine, node } = harness(reply)
    const result = await engine.run({ strategy: 'harness', prompt: 'Build' })
    assert.equal(result.verdict, 'FAIL')
    assert.equal(node('ship'), 'failed')
  }
  const { engine, node } = harness(new Error('Evaluator unavailable'))
  await assert.rejects(engine.run({ strategy: 'harness', prompt: 'Build' }), /unavailable/)
  assert.notEqual(node('ship'), 'done')
})

test('preview checks require true booleans and reject duplicate and malformed replies', async () => {
  const applicable = [{ ...criteria[0], check: 'return true' }]
  const check = (result: unknown) => runChecks(applicable, [{ name: 'run_in_preview', run: async () => ({ result }) }])
  assert.equal((await check([{ id: 'C1', ok: true }]))[0].ok, true)
  for (const reply of [
    { ok: true }, 'invalid', [], [{ id: 'C1', ok: 'false' }],
    [{ id: 'C1', ok: true }, { id: 'C1', ok: false }],
  ]) assert.notEqual((await check(reply))[0].ok, true)
})

test('static gates parse modules and inline scripts without evaluating them', async () => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('ok.mjs', "import {x} from './x.js'; export default await x()")
  await ws.write('bad.html', '<script type="module">export const = 2</script>')
  await ws.write('bad.js', 'let x = ;')
  const result = await runGates(ws, [{
    name: 'check_preview', run: async () => ({ loaded: false, errors: ['ReferenceError: missing'], snapshot: {} }),
  }])
  assert.equal(result.checked, 3)
  assert.deepEqual(result.issues.filter(i => i.kind === 'syntax').map(i => i.file), ['bad.html', 'bad.js'])
  assert.ok(result.consoleErrors.some(line => line.includes('missing')))
  assert.ok(result.consoleErrors.some(line => line.includes('loading')))
})

test('swarm cannot pass with failed workers, missing package evidence or a thrown review', async () => {
  for (const failure of ['worker', 'missing', 'throw', 'none']) {
    const { engine, node } = engineContext()
    engine.json = async agent => {
      if (agent === 'lead') return { packages: [{ id: 'A', owns: ['a.js'] }, { id: 'B', owns: ['b.js'] }] }
      if (failure === 'throw') throw new Error('Reviewer offline')
      const ids = failure === 'missing' ? ['A'] : ['A', 'B']
      return { ...review, findings: ids.map(criterion => ({ ...finding, criterion })) }
    }
    engine.loop = async ({ agent }) => {
      if (agent === 'worker:A' && failure === 'worker') throw new Error('Worker failed')
      return 'Integrated'
    }
    const result = await engine.run({ strategy: 'swarm', prompt: 'Build' })
    assert.equal(result.verdict, failure === 'none' ? 'PASS' : 'FAIL')
    assert.equal(node('ship'), failure === 'none' ? 'done' : 'failed')
  }
})

test('Solo distinguishes unchecked text, checked code and actual failures', async () => {
  for (const [path, source, state] of [
    ['', '', 'skipped'], ['notes.md', 'notes', 'skipped'], ['bad.js', 'const = 1', 'failed'], ['ok.js', 'const a = 1', 'done'],
  ]) {
    const { engine, ws, node } = engineContext()
    engine.loop = async () => {
      if (path) await ws.write(path, source)
      return 'Summary'
    }
    const result = await engine.run({ strategy: 'solo', prompt: 'Build' })
    assert.equal(node('verify'), state)
    assert.notEqual(result.verdict, 'PASS')
    if (state === 'failed') assert.equal(result.verdict, 'FAIL')
  }
})

test('aborting a shell operation cancels its exact native request', async t => {
  const { engine } = engineContext()
  const calls: string[] = []
  engine.approve = async () => 'yes'
  engine.native = {
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '1'.repeat(64) },
    async scan() { return [] },
    async exec(root: string, _command: string, requestId: string) {
      assert.equal(root, 'grant/project')
      calls.push(requestId)
      engine.stop()
      return { code: 1, stdout: '', stderr: 'aborted' }
    },
    async cancel(id: string) { calls.push(id); return true },
  } as any
  const original = globalThis.window
  Object.assign(globalThis, { window: { opendevvNative: engine.native } })
  t.after(() => { if (original) globalThis.window = original; else Reflect.deleteProperty(globalThis, 'window') })
  engine.ws.meta.root = 'grant/project'
  assert.equal(engine.tools('write').some(t => t.name === 'run_command'), false)
  engine.ws = await openLocalFolder()
  const shell = engine.tools('write').find(t => t.name === 'run_command')!
  await assert.rejects(engine.runTool('builder', shell, { command: 'echo hi' }), /stopped/)
  assert.ok(calls[0])
  assert.deepEqual(calls, [calls[0], calls[0]])
})
