import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { ProviderError } from '../packages/protocol/src/errors'
import { capTools } from '../packages/harness/src/tools/validate'

type Step = (req: any) => Promise<any>

/** An engine whose model client answers each complete() call with the next step, and records the requests. */
async function setup(steps: Step[], settings: Record<string, unknown> = {}) {
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [path, text] of [['a.txt', 'alpha'], ['b.txt', 'beta'], ['c.txt', 'gamma']]) await ws.write(path, text)
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', ...settings }, ws,
    emit: (e: any) => events.push(e), approve: async () => 'yes',
  })
  engine.mode = 'auto'
  engine.sleep = async () => {}
  const requests: any[] = []
  engine.client = {
    model: 'fixture', kind: 'openai', maxCalls: 14,
    async complete(req: any) {
      requests.push(req)
      const step = steps.shift()
      assert.ok(step, 'no more model replies')
      return step(req)
    },
  } as any
  const tool = (req: any, name: string) => req.tools.find((t: any) => t.name === name)
  const loop = (extra: Record<string, unknown> = {}) =>
    engine.loop({ agent: 'builder', system: 'S', prompt: 'P', tools: engine.tools('write'), ...extra })
  return { engine, events, requests, tool, loop, ws }
}

test('a pass that only read before the API failed is sent again', async () => {
  const { events, requests, loop } = await setup([
    async (req) => {
      await req.onTool(req.tools.find((t: any) => t.name === 'read_file'), { path: 'a.txt' })
      await req.onTool(req.tools.find((t: any) => t.name === 'grep'), { pattern: 'alpha' })
      throw new ProviderError(503, 'Server busy')
    },
    async () => ({ text: 'Read it all.\nSTATUS: DONE', usage: null }),
  ])
  assert.equal(await loop(), 'Read it all.')
  assert.equal(requests.length, 2)
  assert.equal(events.filter((e) => e.type === 'wait').length, 1)
})

/** Reads a file as a client does: a refused call comes back as its error text. */
const read = async (req: any, path: string) => {
  try {
    return String(await req.onTool(req.tools.find((t: any) => t.name === 'read_file'), { path }))
  } catch (e: any) {
    return 'Error: ' + e.message
  }
}

/** A model step that reads a.txt, then fails. */
const readThenFail = (seen: string[]) => async (req: any) => {
  seen.push(await read(req, 'a.txt'))
  throw new ProviderError(503, 'Server busy')
}

// Each retry starts the model's turn again, so it reads a.txt again as a new call. The discarded reads give back their
// step and their repeat-guard count: no "Repeated call" note on the third, no E_LOOP on the fifth, one step in all.
test('a retried pass does not count the reads it discarded', async () => {
  const seen: string[] = []
  const { engine, events, loop } = await setup(Array.from({ length: 5 }, () => readThenFail(seen)))
  await assert.rejects(loop(), /busy/)
  assert.deepEqual(seen, Array(5).fill('alpha'))
  assert.equal(events.filter((e) => e.type === 'wait').length, 4)
  assert.equal(engine.steps, 1)
})

test('a retried pass gives a capped tool its discarded calls back', async () => {
  const seen: string[] = []
  const { engine, loop } = await setup(Array.from({ length: 5 }, () => readThenFail(seen)))
  await assert.rejects(loop({ tools: capTools(engine.tools('read'), 2) }), /busy/)
  assert.deepEqual(seen, Array(5).fill('alpha'))
})

// The refusal of c.txt is discarded with the attempt: the run is in budget again, so its next pass runs.
test('a retried pass that ran into the step budget does not end the run as out of budget', async () => {
  const seen: string[] = []
  const { engine, requests, loop } = await setup([
    async (req) => {
      for (const path of ['a.txt', 'b.txt', 'c.txt']) seen.push(await read(req, path))
      throw new ProviderError(503, 'Server busy')
    },
    async (req) => ({ text: (await read(req, 'a.txt')) + ' read.\nSTATUS: CONTINUE', usage: null }),
    async (req) => ({ text: (await read(req, 'b.txt')) + ' read.\nSTATUS: DONE', usage: null }),
  ], { stepBudget: 2 })
  await loop()
  assert.match(seen[2], /Step budget exhausted/)
  assert.equal(requests.length, 3)
  assert.equal(engine.steps, 2)
  assert.ok(!engine.budgetHit)
})

// A discarded attempt's steps are work done twice, so a run gives back at most its step budget: after that, an attempt
// that ran tools is not retried. With a budget of 2, two attempts of two reads each run, not five.
test('retries stop once the steps they gave back would pass the step budget', async () => {
  let reads = 0
  const fail = async (req: any) => {
    for (const path of ['a.txt', 'b.txt']) if (!(await read(req, path)).startsWith('Error')) reads++
    throw new ProviderError(503, 'Server busy')
  }
  const { engine, events, requests, loop } = await setup([fail, fail, fail, fail, fail], { stepBudget: 2 })
  await assert.rejects(loop(), /busy/)
  assert.deepEqual([requests.length, reads, engine.steps, engine.refunded], [2, 4, 2, 2])
  assert.equal(events.filter((e) => e.type === 'wait').length, 1)
})

// The subagent's reads belong to the attempt that started it, so a retry gives their steps back as well.
test('a retried pass gives back the steps of the subagent it started', async () => {
  const { engine, loop } = await setup([
    async (req) => {
      await req.onTool(req.tools.find((t: any) => t.name === 'subagent'), { task: 'Read a.txt and b.txt.' })
      throw new ProviderError(503, 'Server busy')
    },
    async (req) => ({ text: (await read(req, 'a.txt')) + ' and ' + (await read(req, 'b.txt')), usage: null }),
    async () => ({ text: 'Done.\nSTATUS: DONE', usage: null }),
  ])
  assert.equal(await loop(), 'Done.')
  assert.deepEqual([engine.steps, engine.refunded], [0, 3])
})

test('a pass that changed a file is not sent again when the API fails', async () => {
  const { requests, loop, ws } = await setup([
    async (req) => {
      await req.onTool(req.tools.find((t: any) => t.name === 'write_file'), { path: 'b.txt', content: 'beta' })
      throw new ProviderError(503, 'Server busy')
    },
  ])
  await assert.rejects(loop(), /busy/)
  assert.equal(requests.length, 1)
  assert.equal(await ws.read('b.txt'), 'beta')
})

test('after a pass that only said it would continue, the next pass requires a tool call', async () => {
  const { requests, loop } = await setup([
    async () => ({ text: 'First I will look around.\nSTATUS: CONTINUE', usage: null }),
    async (req) => {
      await req.onTool(req.tools.find((t: any) => t.name === 'read_file'), { path: 'a.txt' })
      return { text: 'Looked.\nSTATUS: DONE', usage: null }
    },
  ])
  assert.equal(await loop(), 'Looked.')
  assert.deepEqual(requests.map((r) => r.tool_choice), [undefined, 'required'])
})

test('the loop hands the assistant text to onText as each reply brings it, the wrap-up included', async () => {
  const { loop } = await setup([
    async (req) => {
      req.onText('Checking the config first.')
      return { text: '', usage: null, exhausted: true }
    },
    async (req) => {
      assert.equal(req.tools, undefined)
      return { text: 'Summary of the pass.', usage: null }
    },
  ])
  const seen: string[] = []
  assert.equal(await loop({ passes: 1, onText: (t: string) => seen.push(t) }), 'Summary of the pass.')
  assert.deepEqual(seen, ['Checking the config first.', 'Summary of the pass.'])
})
