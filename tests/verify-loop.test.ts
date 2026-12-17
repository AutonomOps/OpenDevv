import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { capTools } from '../packages/harness/src/tools/validate'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { base, builder, nativeEngine, TSC } from './fixtures/verify-host'

test('Solo sends a failing verify digest back and stores the fix as a lesson', async t => {
  const run = await nativeEngine(t, { results: [{ output: TSC, code: 2 }, { output: 'Found 0 errors.', code: 0 }] })
  const prompts = builder(run.engine)
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Add a total' })
  assert.equal(result.verdict, undefined)
  assert.deepEqual(run.verifyEvents().map(e => [e.state, e.round, e.rounds]), [['running', 1, 3], ['failed', 1, 3], ['running', 2, 3], ['passed', 2, 3]])
  const failed = run.verifyEvents()[1]
  assert.equal(failed.exit, 2)
  assert.match(failed.digest, /^src\/math\.ts:1:14 - error TS2322/)
  assert.equal(failed.reason, "error TS2322: Type 'string' is not assignable to type 'number'.")
  assert.match(prompts[1], /fix round 1 of 2/)
  assert.match(prompts[1], /`npm test` failed \(exit 2\)\. Its output, trimmed:\n```\nsrc\/math\.ts:1:14 - error TS2322/)
  assert.match(prompts[1], /Original request: Add a total$/)
  // One card in the app for the command; the host asked before each start.
  assert.deepEqual(run.approvals.map(a => [a.tool, a.command]), [['run_command', 'npm test']])
  assert.match(run.approvals[0].label, /^Verify · Request [0-9a-f]{8}$/)
  assert.deepEqual(run.started.map(s => s.command), ['npm test', 'npm test'])
  assert.equal(run.approvals[0].label.slice(-8), run.started[0].requestId.slice(0, 8))
  assert.deepEqual(run.lessons, [{
    kind: 'lesson', source: 'run',
    text: '`npm test` failed with "error TS2322: Type \'string\' is not assignable to type \'number\'.". Fix: Converted the string literal to a number.; changed src/math.ts',
  }])
  assert.equal(run.verifyEvents()[3].lesson, run.lessons[0].text)
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['done', 'npm test passed'])
  assert.equal(run.node('done').state, 'done')
})

test('Solo stops after the fix rounds set in Settings and fails', async t => {
  const failing = () => ({ output: TSC, code: 2 })
  const run = await nativeEngine(t, { results: [failing(), failing(), failing()], settings: { verifyRounds: 1 } })
  const prompts = builder(run.engine)
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Add a total' })
  assert.equal(result.verdict, 'FAIL')
  assert.equal(prompts.length, 2)
  assert.equal(run.started.length, 2)
  assert.deepEqual(run.verifyEvents().map(e => e.state), ['running', 'failed', 'running', 'failed'])
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['failed', 'npm test exit 2'])
  assert.deepEqual(run.lessons, [])
})

test('a verify command that runs too long is stopped and reported as a timeout', async t => {
  const run = await nativeEngine(t, { results: [{ output: 'still running', code: null, hang: true }], settings: { verifyRounds: 0, verifyTimeout: 10 } })
  builder(run.engine)
  let killedBeforeEnd = 0
  run.engine.emitFn = (e: any) => {
    run.events.push(e)
    if (e.type === 'verify' && e.state === 'failed') killedBeforeEnd = run.killed.length
  }
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Add a total' })
  assert.equal(result.verdict, 'FAIL')
  // The timeout stopped it; the end-of-run sweep (stopJobs) only repeats that.
  assert.equal(killedBeforeEnd, 1)
  assert.equal(run.killed[0], 'job-1')
  const failed = run.verifyEvents().find(e => e.state === 'failed')
  assert.equal(failed.exit, 'timeout')
  assert.match(failed.digest, /still running/)
})

test('a declined verify command leaves the decision to the built-in gates', async t => {
  const run = await nativeEngine(t, { answer: req => (req.tool === 'run_command' ? 'no' : 'yes') })
  run.engine.loop = async () => {
    await run.engine.ws.write('ok.js', 'export const a = 1\n')
    return 'Done.'
  }
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Add a' })
  assert.equal(result.verdict, undefined)
  assert.equal(run.started.length, 0)
  assert.deepEqual(run.verifyEvents().map(e => [e.state, e.command]), [['skipped', 'npm test']])
  assert.match(run.verifyEvents()[0].reason, /declined/)
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['done', '1 file checked'])
})

test('a browser-only host runs the gates and says the verify command needs the desktop app', async () => {
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('package.json', JSON.stringify({ scripts: { test: 'vitest run' } }))
  const engine = new Engine({ settings: { ...base, verifyCommand: undefined }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  engine.loop = async () => {
    await ws.write('ok.js', 'export const a = 1\n')
    return 'Done.'
  }
  await engine.run({ strategy: 'solo', prompt: 'Add a' })
  const notes = events.filter(e => e.type === 'verify' && e.source === 'command')
  assert.deepEqual(notes.map(e => [e.state, e.command]), [['unavailable', 'npm run test']])
  assert.match(notes[0].reason, /desktop app or with the companion/)
  // The gates check this run's changes only: package.json was there before.
  const verify = events.filter(e => e.type === 'node' && e.id === 'verify').at(-1)
  assert.deepEqual([verify.state, verify.sub], ['done', '1 file checked'])
})

test('Harness sends verify failures through the gate loopback and lists each run in the receipt', async t => {
  const run = await nativeEngine(t, { results: [{ output: TSC, code: 2 }, { output: 'ok', code: 0 }], settings: { maxRounds: 2 } })
  const criteria = [{ id: 'C1', text: 'Exports a numeric total', verify: 'Read src/math.ts' }]
  const qa = { scores: { product_depth: 8, functionality: 8, visual_design: 10, code_quality: 8 }, verdict: 'PASS', findings: [{ criterion: 'C1', status: 'PASS', detail: 'total is 1' }], spec: [{ feature: 'Total', status: 'present' }] }
  const limited: string[] = []
  const turns: any[] = [{ title: 'Total', features: [{ name: 'Total' }] }, { criteria }, { approved: true, criteria }]
  run.engine.json = async (_agent: string, _system: string, _prompt: string, opts: any = {}) => {
    if (turns.length) return turns.shift()
    // The evaluator's tools refuse the call after the fifth.
    const list = opts.tools.find((tool: any) => tool.name === 'list_files')
    for (let i = 0; i < 6; i++) limited.push(await list.run({}).then(() => 'ran', (e: Error) => e.message))
    return qa
  }
  const prompts = builder(run.engine)
  const result = await run.engine.run({ strategy: 'harness', mode: 'ask', prompt: 'Add a total' })
  assert.equal(result.verdict, 'PASS')
  assert.deepEqual(run.events.find(e => e.type === 'graph').nodes.map(([id]: string[]) => id), ['plan', 'contract', 'build', 'verify', 'qa', 'ship'])
  assert.deepEqual(run.events.filter(e => e.type === 'loopback').map(e => e.round), [2])
  assert.match(prompts[1], /Findings from the previous round — fix every FAIL:\n- VERIFY: `npm test` failed \(exit 2\):\nsrc\/math\.ts:1:14 - error TS2322/)
  assert.deepEqual(limited.slice(0, 5), ['ran', 'ran', 'ran', 'ran', 'ran'])
  assert.match(limited[5], /^Error \[E_LIMIT\]: The limit of 5 tool calls is used up/)
  const receipt = run.fs.get('RECEIPT.md')!
  assert.match(receipt, /## Verify\n\n- ❌ round 1 · `npm test` · exit 2 · \d+ ms · error TS2322: Type 'string' is not assignable to type 'number'\.\n- ✅ round 2 · `npm test` · exit 0 · \d+ ms\n/)
  assert.equal(run.lessons.length, 1)
  assert.equal(run.node('verify').state, 'done')
})

test('a receipt that cannot be written is reported in the run, unless the user declined it', async () => {
  for (const declined of [false, true]) {
    const events: any[] = []
    const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
    const engine = new Engine({ settings: { ...base, verifyCommand: undefined }, ws, emit: (e: any) => events.push(e), approve: async () => (declined ? 'no' : 'yes') })
    engine.sleep = async () => {}
    const criteria = [{ id: 'C1', text: 'Return a count', verify: 'Read the count' }]
    const turns: any[] = [{ title: 'Counter', features: [{ name: 'Counter' }] }, { criteria }, { approved: true, criteria },
      { scores: { product_depth: 7, functionality: 8, visual_design: 9, code_quality: 10 }, verdict: 'PASS', findings: [{ criterion: 'C1', status: 'PASS', detail: 'Read 1' }], spec: [{ feature: 'Counter', status: 'present' }] }]
    engine.json = async () => turns.shift()
    let attempted = ''
    engine.loop = async () => {
      await ws.write('counter.js', 'let counter = 1;')
      ws.write = async (_path: string, text: string) => {
        attempted = text
        throw new Error('Disk full')
      }
      return 'Implemented the counter'
    }
    const result = await engine.run({ strategy: 'harness', mode: 'ask', prompt: 'Add a counter' })
    assert.equal(result.verdict, 'PASS')
    const receipt = events.find(e => e.type === 'enh' && e.kind === 'receipt')
    const errors = events.filter(e => e.type === 'error')
    if (declined) {
      assert.deepEqual([receipt.data.written, receipt.data.rejected], [false, true])
      assert.deepEqual(errors, [])
    } else {
      assert.deepEqual(receipt.data, { path: 'RECEIPT.md', written: false, rejected: false, reason: 'Disk full' })
      assert.deepEqual(errors.map(e => e.message), ['RECEIPT.md was not written: Disk full'])
      assert.match(attempted, /## Verify\n\n- not run: no verify command found\n/)
    }
  }
})

test('capTools shares one limit across the tools it wraps', async () => {
  const [a, b] = capTools([{ name: 'a', run: async () => 'A' }, { name: 'b', run: async (_input: any, agent?: any, call?: any) => `B ${agent} ${call?.id}` }], 2)
  assert.equal(await a.run({}), 'A')
  // The agent and the call id reach the tool, as runTool passes them (a subagent places its calls under the call).
  assert.equal(await b.run({}, 'evaluator', { id: 'call-7' }), 'B evaluator call-7')
  await assert.rejects(a.run({}), /^Error: Error \[E_LIMIT\]: The limit of 2 tool calls is used up/)
})
