import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { MAX_BUILD_PASSES } from '../packages/harness/src/loop'
import { Workspace } from '../packages/workspaces/src/Workspace'

// End-to-end runs of a small hosted model stopped early for two reasons in the harness, not the model:
// - Solo and Lite gave their builder 3 passes of 14 model calls. Both runs used 42 to 44 of 80 steps, still had a todo
//   open and were still calling tools, so Solo ended with a "remaining work" summary and Lite skipped its checks.
// - A pass that ran out of calls while the model kept no todo list was taken for finished work: one Solo run was
//   wrapped up after its first pass, with "initialized the project structure" as its summary.

const settings = { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false }, stepBudget: 80 }
const WRAP_UP = /tool turns for this pass are used up/

type Pass = (pass: number, tool: (name: string) => any, onTool: (t: any, input: any, at?: any) => Promise<unknown>) => Promise<{ text: string; exhausted?: boolean }>

/** An engine whose model runs `script` for each pass, with `maxCalls` model calls per pass; wrap-ups get a summary. */
function scripted(script: Pass, { maxCalls = 14, ...more }: Record<string, any> = {}) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const events: any[] = []
  const engine = new Engine({ settings: { ...settings, ...more }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  engine.sleep = async () => {}
  engine.json = async (agent: string) => { throw new Error(`the ${agent} asked for JSON`) }
  const prompts: string[] = []
  let passes = 0
  engine.client = {
    kind: 'openai', model: 'test', maxCalls,
    async complete({ messages, tools, onTool }: any) {
      const prompt = String(messages.at(-1).content)
      prompts.push(prompt)
      if (WRAP_UP.test(prompt)) return { text: 'Summary of the work so far.' }
      const tool = (name: string) => tools.find((t: any) => t.name === name) ?? assert.fail(`no ${name} tool`)
      return script(++passes, tool, onTool)
    },
  } as any
  const node = (id: string) => events.filter(e => e.type === 'node' && e.id === id).at(-1)
  const steps = () => events.filter(e => e.type === 'tool' && e.state === 'running').length
  return { engine, ws, events, prompts, node, steps, passes: () => passes }
}

/** A builder that keeps one todo open and spends every call of a pass writing files, until it finishes on pass `last`. */
const builder = (last: number, calls = 14): Pass => async (pass, tool, onTool) => {
  if (pass === 1) await onTool(tool('update_todos'), { todos: [{ content: 'Build the school app', status: 'in_progress' }] })
  if (pass === last) {
    await onTool(tool('write_file'), { path: 'app.js', content: 'export const ready = true\n' })
    await onTool(tool('update_todos'), { todos: [{ content: 'Build the school app', status: 'completed' }] })
    return { text: 'Built the school app.\nSTATUS: DONE' }
  }
  for (let i = pass === 1 ? 1 : 0; i < calls; i++) {
    await onTool(tool('write_file'), { path: `parts/p${pass}-${i}.js`, content: `export const part = ${i}\n` })
  }
  return { text: '', exhausted: true }
}

for (const strategy of ['solo', 'lite']) {
  test(`${strategy} keeps building past three passes while its step budget lasts, then checks the finished work`, async () => {
    const run = scripted(builder(5))
    const result = await run.engine.run({ strategy, prompt: 'Build a school management app' })
    assert.equal(run.passes(), 5)
    assert.equal(run.prompts.some(p => WRAP_UP.test(p)), false)
    assert.equal(run.steps(), 4 * 14 + 2)
    assert.deepEqual([run.node('agent').state, run.node('verify').state], ['done', 'done'])
    assert.equal(result.verdict, strategy === 'lite' ? 'PASS' : undefined)
  })
}

test('the step budget still ends a builder that never finishes, with a summary and no checks', async () => {
  // 4 calls a pass and 20 steps: 5 passes spend the budget, then one wrap-up call.
  const run = scripted(builder(Infinity, 4), { maxCalls: 4, stepBudget: 20 })
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Build a school management app' })
  assert.equal(run.passes(), 5)
  assert.equal(run.steps(), 20)
  assert.equal(run.prompts.length, 6)
  assert.match(run.prompts[5], WRAP_UP)
  assert.equal(result.verdict, 'FAIL')
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['skipped', 'unfinished work'])
})

test('a pass that runs out of calls without a todo list hands off to the next pass', async () => {
  const run = scripted(async (pass, tool, onTool) => {
    if (pass === 2) return { text: 'Added the pages.\nSTATUS: DONE' }
    await onTool(tool('write_file'), { path: 'index.html', content: '<h1>School</h1>\n' })
    await onTool(tool('write_file'), { path: 'app.js', content: 'export const ready = true\n' })
    return { text: 'Initialized the project structure.', exhausted: true }
  }, { maxCalls: 2 })
  const text = await run.engine.loop({ agent: 'builder', system: 'Build.', prompt: 'Build a school app', tools: run.engine.tools('write'), passes: 3 })
  assert.equal(text, 'Added the pages.')
  assert.equal(run.prompts.length, 2)
  assert.match(run.prompts[1], /HANDOFF — context was reset/)
  assert.doesNotMatch(run.prompts[1], WRAP_UP)
})

test('a pass that runs out of calls with every todo done still ends with a summary', async () => {
  const run = scripted(async (_pass, tool, onTool) => {
    await onTool(tool('update_todos'), { todos: [{ content: 'Build the page', status: 'completed' }] })
    await onTool(tool('write_file'), { path: 'app.js', content: 'export const ready = true\n' })
    return { text: '', exhausted: true }
  }, { maxCalls: 2 })
  const text = await run.engine.loop({ agent: 'builder', system: 'Build.', prompt: 'Build a page', tools: run.engine.tools('write'), passes: 3 })
  assert.equal(text, 'Summary of the work so far.')
  assert.equal(run.passes(), 1)
  assert.match(run.prompts[1], WRAP_UP)
})

test('a builder gets enough passes to spend its step budget, never fewer than its floor nor more than the ceiling', () => {
  const passes = (stepBudget: number, maxCalls?: number) => {
    const { engine } = scripted(builder(1), { stepBudget })
    engine.client.maxCalls = maxCalls as number
    return engine.buildPasses(3)
  }
  assert.equal(passes(80, 14), 6)
  assert.equal(passes(150, 14), 11)
  assert.equal(passes(40, 14), 3)
  assert.equal(passes(80, 8), 10)
  // The largest budget Settings offers fits under the ceiling; past it, the passes run out first (see below).
  assert.equal(passes(300, 14), 22)
  assert.ok(MAX_BUILD_PASSES >= 22)
  assert.equal(passes(300, 8), MAX_BUILD_PASSES)
  assert.equal(passes(1000, 14), MAX_BUILD_PASSES)
  // One model call per pass: such clients never run out of calls in a pass, so the floor stays.
  assert.equal(passes(80, 1), 3)
  assert.equal(passes(80, undefined), 3)
})

const STALLED = 'The builder stopped: two passes in a row said they would continue but called no tool. The work counts as unfinished.'

for (const strategy of ['solo', 'lite']) {
  test(`${strategy}: a builder that twice in a row says it will continue and calls no tool stops, unfinished`, async () => {
    // At a 1000-step budget a builder has many passes; a model that only replied "STATUS: CONTINUE" spent all of them,
    // one model call each, without a step to stop it.
    const run = scripted(async () => ({ text: 'I will add the pages next.\nSTATUS: CONTINUE' }), { stepBudget: 1000 })
    const result = await run.engine.run({ strategy, prompt: 'Build a school management app' })
    assert.equal(run.passes(), 2)
    assert.match(run.prompts[1], /Your last pass called no tool, so nothing changed\. Act now/)
    assert.equal(result.text, 'I will add the pages next.')
    assert.equal(result.verdict, 'FAIL')
    assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['skipped', 'unfinished work'])
    assert.deepEqual(run.events.filter(e => e.type === 'error').map(e => e.message), [STALLED])
  })
}

test('a builder that plans in a pass without tools, then builds, is not cut off', async () => {
  // Pass 1 plans, pass 2 builds and says it will continue, pass 3 reads its notes, pass 4 finishes: idle passes that
  // are not in a row never add up.
  const run = scripted(async (pass, tool, onTool) => {
    if (pass === 1 || pass === 3) return { text: 'Plan: the page, then its script.\nSTATUS: CONTINUE' }
    await onTool(tool('write_file'), { path: `page${pass}.html`, content: `<h1>Page ${pass}</h1>\n` })
    return { text: pass === 2 ? 'Added the page.\nSTATUS: CONTINUE' : 'Added the script.\nSTATUS: DONE' }
  })
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Build a school app' })
  assert.equal(run.passes(), 4)
  assert.match(run.prompts[1], /Your last pass called no tool/)
  assert.doesNotMatch(run.prompts[2], /Your last pass called no tool/)
  assert.equal(result.verdict, 'PASS')
  assert.deepEqual(run.events.filter(e => e.type === 'error'), [])
})

test('a pass that works and says it will continue still hands off to the next pass', async () => {
  const run = scripted(async (pass, tool, onTool) => {
    await onTool(tool('write_file'), { path: `page${pass}.html`, content: `<h1>Page ${pass}</h1>\n` })
    return { text: pass === 1 ? 'Added page 1.\nSTATUS: CONTINUE' : 'Added page 2.\nSTATUS: DONE' }
  })
  const text = await run.engine.loop({ agent: 'builder', system: 'Build.', prompt: 'Build two pages', tools: run.engine.tools('write'), passes: 3 })
  assert.equal(text, 'Added page 2.')
  assert.equal(run.passes(), 2)
  assert.match(run.prompts[1], /HANDOFF — context was reset/)
})

test('a builder that keeps no todo list and finishes in one pass stops there', async () => {
  const run = scripted(async (_pass, tool, onTool) => {
    await onTool(tool('write_file'), { path: 'index.html', content: '<h1>School</h1>\n' })
    await onTool(tool('write_file'), { path: 'app.js', content: 'export const ready = true\n' })
    return { text: 'Built the school app.' }
  })
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Build a school app' })
  assert.equal(run.passes(), 1)
  assert.equal(run.prompts.length, 1)
  assert.equal(result.verdict, 'PASS')
})

test('a builder whose passes run out before its step budget says so and is unfinished', async () => {
  // No todo list, and every pass is cut off mid-work: the build used to end on the pass count, quietly, as done.
  const run = scripted(async (pass, tool, onTool) => {
    await onTool(tool('write_file'), { path: `parts/a${pass}.js`, content: `export const a = ${pass}\n` })
    await onTool(tool('write_file'), { path: `parts/b${pass}.js`, content: `export const b = ${pass}\n` })
    return { text: '', exhausted: true }
  }, { maxCalls: 2, stepBudget: 100 })
  const result = await run.engine.run({ strategy: 'solo', prompt: 'Build a school management app' })
  assert.equal(run.passes(), MAX_BUILD_PASSES)
  const used = 2 * MAX_BUILD_PASSES
  assert.deepEqual(run.events.filter(e => e.type === 'error').map(e => e.message), [
    `Stopped after ${MAX_BUILD_PASSES} passes; ${100 - used} of 100 steps unused. The builder still had work to do, so the work counts as unfinished.`,
  ])
  assert.equal(result.verdict, 'FAIL')
  assert.deepEqual([run.node('verify').state, run.node('verify').sub], ['skipped', 'unfinished work'])
})

test('a builder that still says it will continue when its passes run out is unfinished', async () => {
  const run = scripted(async (pass, tool, onTool) => {
    await onTool(tool('write_file'), { path: `page${pass}.html`, content: `<h1>Page ${pass}</h1>\n` })
    return { text: `Added page ${pass}.\nSTATUS: CONTINUE` }
  }, { stepBudget: 300 })
  const result = await run.engine.run({ strategy: 'lite', prompt: 'Build a school management app' })
  assert.equal(run.passes(), 22)
  assert.deepEqual(run.events.filter(e => e.type === 'error').map(e => e.message), [
    'Stopped after 22 passes; 278 of 300 steps unused. The builder still had work to do, so the work counts as unfinished.',
  ])
  assert.equal(result.verdict, 'FAIL')
})

test('a builder that finishes on its last pass, or ends on the budget, gets no such notice', async () => {
  const done = scripted(builder(3, 4), { maxCalls: 4, stepBudget: 12 })
  await done.engine.run({ strategy: 'solo', prompt: 'Build a school management app' })
  assert.equal(done.passes(), 3)
  assert.deepEqual(done.events.filter(e => e.type === 'error'), [])
  const spent = scripted(builder(Infinity, 4), { maxCalls: 4, stepBudget: 20 })
  await spent.engine.run({ strategy: 'solo', prompt: 'Build a school management app' })
  assert.deepEqual(spent.events.filter(e => e.type === 'error'), [])
})
