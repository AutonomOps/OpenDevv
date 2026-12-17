import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { base, builder, nativeEngine, TSC } from './fixtures/verify-host'

/** Lite never asks a model to judge: any planner, contract or evaluator call fails the test. */
const noJudge = (engine: Engine) => {
  engine.json = async (agent: string) => { throw new Error(`Lite asked the ${agent} for JSON`) }
}

test('Lite passes when its checks pass, with no planner, contract or evaluator', async t => {
  const run = await nativeEngine(t, { results: [{ output: 'All tests passed', code: 0 }] })
  noJudge(run.engine)
  run.engine.loop = async () => {
    await run.engine.ws.write('src/math.ts', 'export const total: number = 1\n')
    return 'Added the total.'
  }
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Add a total' })
  assert.equal(result.verdict, 'PASS')
  const graph = run.events.find(e => e.type === 'graph')
  assert.equal(graph.strategy, 'lite')
  assert.deepEqual(graph.nodes, [['input', 'Request'], ['agent', 'Builder'], ['verify', 'Checks'], ['done', 'Done']])
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['done', 'npm test passed'])
  assert.deepEqual([run.node('done').state, run.node('done').sub], ['done', 'checks passed'])
  assert.equal(run.events.some(e => e.type === 'score' || e.type === 'contract'), false)
})

test('Lite sends a failure back, then passes and keeps the lesson', async t => {
  const run = await nativeEngine(t, { results: [{ output: TSC, code: 2 }, { output: 'ok', code: 0 }], settings: { maxRounds: 2 } })
  noJudge(run.engine)
  const prompts = builder(run.engine)
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Add a total' })
  assert.equal(result.verdict, 'PASS')
  assert.equal(prompts.length, 2)
  assert.match(prompts[1], /fix round 1 of 1[\s\S]*error TS2322/)
  assert.deepEqual(run.events.filter(e => e.type === 'loopback').map(e => e.round), [2])
  assert.deepEqual(run.verifyEvents().map(e => [e.state, e.round, e.rounds]), [['running', 1, 2], ['failed', 1, 2], ['running', 2, 2], ['passed', 2, 2]])
  assert.equal(run.lessons.length, 1)
})

test('Lite fails when checks still fail after its last round', async t => {
  const failing = () => ({ output: TSC, code: 2 })
  // Harness rounds 2 plus the automatic repair round: three check rounds, two fix rounds.
  const run = await nativeEngine(t, { results: [failing(), failing(), failing()], settings: { maxRounds: 2, enh: {} } })
  noJudge(run.engine)
  const prompts = builder(run.engine)
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Add a total' })
  assert.equal(result.verdict, 'FAIL')
  assert.equal(prompts.length, 3)
  assert.equal(run.started.length, 3)
  assert.deepEqual([run.node('verify').state, run.node('done').state, run.node('done').sub], ['failed', 'failed', 'checks failed'])
  assert.deepEqual(run.lessons, [])
})

test('Lite decides from the gates alone where commands cannot run, and gives no verdict without evidence', async () => {
  const cases: [string, string, string | null, string][] = [
    ['bad.js', 'let x = ;', 'FAIL', 'failed'],
    ['ok.js', 'export const x = 1\n', 'PASS', 'done'],
    ['notes.md', '# Notes', null, 'skipped'],
    ['', '', null, 'skipped'],
  ]
  for (const [path, text, verdict, state] of cases) {
    const events: any[] = []
    const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
    const engine = new Engine({ settings: { ...base, verifyCommand: undefined }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
    noJudge(engine)
    engine.loop = async () => {
      if (path) await ws.write(path, text)
      return 'Done.'
    }
    const result = await engine.run({ strategy: 'lite', prompt: 'Build' })
    assert.equal(result.verdict, verdict, path)
    const node = events.filter(e => e.type === 'node' && e.id === 'verify').at(-1)
    assert.equal(node.state, state, path)
    if (!path) assert.equal(node.sub, 'no changes to check')
    if (path === 'notes.md') assert.equal(node.sub, 'no applicable checks')
  }
})

test('Lite fails unfinished work without checking it', async () => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const events: any[] = []
  const engine = new Engine({ settings: base, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  noJudge(engine)
  engine.loop = async () => {
    await ws.write('ok.js', 'export const x = 1\n')
    engine.todos.builder = [{ content: 'Add tests', status: 'pending' }]
    return 'Partly done.'
  }
  const result = await engine.run({ strategy: 'lite', prompt: 'Build' })
  assert.equal(result.verdict, 'FAIL')
  assert.deepEqual(events.filter(e => e.type === 'node' && e.id === 'verify').map(e => [e.state, e.sub]), [['skipped', 'unfinished work']])
})
