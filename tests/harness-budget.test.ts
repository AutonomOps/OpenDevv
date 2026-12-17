import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { EVALUATOR_TOOL_CALLS, ROUND_STEPS } from '../packages/harness/src/strategies/harness'
import { capTools } from '../packages/harness/src/tools/validate'
import { Workspace } from '../packages/workspaces/src/Workspace'

const criteria = [{ id: 'C1', text: 'Show the count', verify: 'Read the counter' }]
const scores = { product_depth: 8, functionality: 8, visual_design: 8, code_quality: 8 }
const refused = /Step budget exhausted/

/**
 * A Harness run on a scripted model. In round r the generator tries `tries[r]` tool calls (Infinity: until the step
 * budget refuses one) and, like a small model that ignores the refusal, calls twice more before it stops. Every
 * evaluator makes `evaluatorCalls` checks (by default all it may make), then fails the work.
 */
function harnessRun(tries: number[], settings: Record<string, unknown>, evaluatorCalls = EVALUATOR_TOOL_CALLS) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const events: any[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', threshold: 7, ...settings },
    ws, emit: (e: any) => events.push(e), approve: async () => 'yes',
  })
  engine.sleep = async () => {}
  const made: number[] = []
  const checks: string[][] = []
  engine.loop = async ({ agent, tools }: any) => {
    const round = made.length
    await ws.write('counter.js', `export const counter = ${round + 1};\n`)
    const list = tools.find((t: any) => t.name === 'list_files')
    let n = 0
    for (let refusals = 0; n < (tries[round] ?? 0) && refusals < 3;) {
      try {
        await engine.runTool(agent, list, { path: `round${round}/step${n}` })
        n++
      } catch (e: any) {
        if (!refused.test(e.message)) throw e
        refusals++
      }
    }
    made.push(n)
    return 'Built the counter.'
  }
  const replies: any[] = [{ title: 'Counter', features: [{ name: 'Counter' }] }, { criteria }, { approved: true, criteria }]
  engine.json = async (_agent: string, _system: string, _prompt: string, { tools }: any = {}) => {
    if (replies.length) return replies.shift()
    const read = tools.find((t: any) => t.name === 'read_file')
    const seen: string[] = []
    for (let i = 1; i <= evaluatorCalls; i++) {
      try {
        seen.push(String(await engine.runTool('evaluator', read, { path: 'counter.js', offset: i })))
      } catch (e: any) {
        seen.push('Error: ' + e.message)
      }
    }
    checks.push(seen)
    return { scores, verdict: 'FAIL', findings: [{ criterion: 'C1', status: 'FAIL', detail: 'Read the counter in counter.js' }], spec: [{ feature: 'Counter', status: 'present' }], summary: '' }
  }
  const receipt = () => events.find(e => e.type === 'enh' && e.kind === 'receipt')?.data
  const notices = () => events.filter(e => e.type === 'budget').map(({ agent, limit, used, held, message }) => ({ agent, limit, used, held, message }))
  return { engine, events, made, checks, receipt, notices }
}

// The live run that motivated this: an 80-step budget, generators of 28 and 33 calls in the first two rounds, and a
// third generator that kept going. It spent the last steps, so the round-3 evaluator was refused every call, failed the
// work unseen, and RECEIPT.md could not be written either. Here the second generator makes 30 calls, so that a third
// round still starts (ROUND_STEPS, below).
test('the evaluator keeps its checks and the receipt its write when the generator spends the rest of the budget', async () => {
  const run = harnessRun([28, 30, Infinity], { stepBudget: 80, maxRounds: 2 })
  const result = await run.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.equal(result.verdict, 'FAIL')
  assert.equal(run.checks.length, 3)
  for (const [round, seen] of run.checks.entries()) {
    assert.deepEqual(seen.filter(s => s.startsWith('Error')), [], `round ${round + 1} evaluator was refused`)
  }
  // Round 3's generator stops short of the budget by its own evaluator's checks and the receipt's write.
  assert.equal(run.made[2], 80 - (28 + 30 + 2 * EVALUATOR_TOOL_CALLS) - (EVALUATOR_TOOL_CALLS + 1))
  assert.deepEqual(run.receipt(), { path: 'RECEIPT.md', bytes: run.receipt().bytes, written: true })
  // Every call that ran, the receipt's write included, fits in the budget.
  assert.equal(run.events.filter(e => e.type === 'tool' && e.state === 'running').length, 80)
})

test('no build round starts once the generator has no steps left, and the last verdict stands', async () => {
  const run = harnessRun([Infinity, Infinity], { stepBudget: 40, maxRounds: 2, enh: { reask: false } })
  const result = await run.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.equal(result.verdict, 'FAIL')
  assert.deepEqual(run.made, [40 - EVALUATOR_TOOL_CALLS - 1])
  assert.equal(run.checks.length, 1)
  assert.deepEqual(run.checks[0].filter(s => s.startsWith('Error')), [])
  assert.equal(run.events.filter(e => e.type === 'loopback').length, 0)
  assert.equal(run.receipt().written, true)
})

test('a generator that stops on its own leaves every later round its share', async () => {
  const run = harnessRun([10, 10], { stepBudget: 40, maxRounds: 2, enh: { reask: false } })
  await run.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(run.made, [10, 10])
  assert.equal(run.checks.length, 2)
  assert.ok(run.checks.flat().every(s => !s.startsWith('Error')))
  assert.equal(run.events.filter(e => e.type === 'budget').length, 0)
})

// The live run's numbers: after generators of 28 and 33 calls and two evaluators, 3 of the generator's 74 steps were
// left, one try at the smallest fix with no step to correct it, and the evaluator would grade that round all the same.
test('a build round starts only while the generator\'s share still holds ROUND_STEPS', async () => {
  const short = harnessRun([28, 33, Infinity], { stepBudget: 80, maxRounds: 2 })
  await short.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(short.made, [28, 33])
  assert.equal(short.checks.length, 2)
  assert.equal(short.events.filter(e => e.type === 'loopback').length, 1)
  assert.equal(short.receipt().written, true)
  // At 40 steps the generator's share is 34. After 23 calls and 5 checks, exactly ROUND_STEPS are left: round 2 runs.
  const exact = harnessRun([23, Infinity], { stepBudget: 40, maxRounds: 2, enh: { reask: false } })
  await exact.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(exact.made, [23, ROUND_STEPS])
  // One call more in round 1, and it does not.
  const under = harnessRun([24, Infinity], { stepBudget: 40, maxRounds: 2, enh: { reask: false } })
  await under.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(under.made, [24])
  assert.equal(under.checks.length, 1)
})

test('the budget notice comes once for each share that ends, and says what the rest is kept for', async () => {
  // The generator is refused three times; one notice, which does not claim the whole budget was reached.
  const run = harnessRun([Infinity], { stepBudget: 40, maxRounds: 1, enh: { reask: false } })
  await run.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(run.notices(), [{
    agent: 'generator', limit: 40, used: 34, held: 6,
    message: 'Step budget: this phase\'s share is used up (34 of 40 tool calls), so the agent was told to wrap up. The last 6 are kept for the evaluator\'s checks and the receipt.',
  }])
  // Without a phase to come, the whole budget ends, once.
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('a.txt', 'alpha')
  const events: any[] = []
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test', stepBudget: 2 }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  const read = engine.tools().find((t: any) => t.name === 'read_file')!
  for (let i = 0; i < 5; i++) await engine.runTool('builder', read, { path: 'a.txt', offset: i + 1 }).catch(() => {})
  assert.deepEqual(events.filter(e => e.type === 'budget').map(({ agent, limit, used, held, message }) => ({ agent, limit, used, held, message })), [{
    agent: 'builder', limit: 2, used: 2, held: 0,
    message: 'Step budget reached (2 tool calls). The agent was told to wrap up. Raise it in Settings for longer runs.',
  }])
})

test('the evaluator\'s calls past its limit are refused before they count as steps', async () => {
  const run = harnessRun([10], { stepBudget: 40, maxRounds: 1, enh: { reask: false } }, EVALUATOR_TOOL_CALLS + 2)
  await run.engine.run({ strategy: 'harness', mode: 'auto', prompt: 'Build a counter' })
  assert.deepEqual(run.checks[0].slice(EVALUATOR_TOOL_CALLS), Array(2).fill(
    `Error: Error [E_LIMIT]: The limit of ${EVALUATOR_TOOL_CALLS} tool calls is used up, so this call did not run. Answer now from the evidence you have.`,
  ))
  // The generator's 10 calls, the evaluator's 5 checks and the receipt's write; the refused calls are not steps.
  assert.equal(run.engine.steps, 10 + EVALUATOR_TOOL_CALLS + 1)
  assert.equal(run.events.filter(e => e.type === 'tool' && e.state === 'running').length, 10 + EVALUATOR_TOOL_CALLS + 1)
  // A capped tool's own refusal still applies until the limit is reached.
  const [own] = capTools([{ run: async () => 'ran', refuse: () => 'Busy.' }], 1)
  assert.equal(own.refuse!(), 'Busy.')
  assert.equal(await own.run({}), 'ran')
  assert.match(own.refuse!(), /^Error \[E_LIMIT\]/)
})
