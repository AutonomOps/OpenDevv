import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { SUBAGENT_CALLS } from '../packages/harness/src/tools/subagent'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { ProviderError } from '../packages/protocol/src/errors'

type Reply = { text: string; exhausted?: boolean }

/** An engine whose model runs `model` for each call (request, call number) and records the requests. */
async function setup(model: (req: any, n: number) => Reply | Promise<Reply>, settings: Record<string, unknown> = {}) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [path, text] of [['a.txt', 'alpha'], ['b.txt', 'beta']]) await ws.write(path, text)
  const events: any[] = []
  const requests: any[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', ...settings }, ws,
    emit: (e: any) => events.push(e), approve: async () => 'yes',
  })
  engine.agentsMd = ''
  engine.client = { model: 'test', kind: 'builtin', complete: async (req: any) => model(req, requests.push(req) - 1) } as any
  const delegate = (task: string, agent = 'builder') =>
    engine.runTool(agent, engine.tools().find((t: any) => t.name === 'subagent')!, { task }) as Promise<string>
  return { engine, ws, events, requests, delegate }
}

/** Calls one of the offered tools the way the clients do: a failed call comes back as error text. */
async function use(req: any, name: string, input: Record<string, unknown>, at: Record<string, unknown> = {}) {
  try {
    return await req.onTool(req.tools.find((t: any) => t.name === name), input, at)
  } catch (e: any) {
    return 'Error: ' + e.message
  }
}

test('subagent is offered in every tool set and works with read-only tools only', async () => {
  const { engine, requests, delegate } = await setup(() => ({ text: 'Nothing found.' }), { askUser: true })
  for (const access of ['write', 'read']) assert.equal(engine.tools(access).find((t: any) => t.name === 'subagent')?.readOnly, true)
  await delegate('Survey the project')
  const tools = requests[0].tools
  assert.deepEqual(tools.map((t: any) => t.name), ['list_files', 'read_file', 'search', 'glob', 'tree', 'grep', 'git_status', 'git_diff', 'view_image'])
  assert.ok(tools.every((t: any) => t.readOnly === true), 'no writes, commands, questions or todos')
})

test('the report goes back to the caller, and the calls run in the subagent\'s own lane under the call', async () => {
  const { engine, events, requests, delegate } = await setup(async req => {
    assert.equal(await use(req, 'read_file', { path: 'a.txt' }, { batch: 'r1', seq: 0 }), 'alpha')
    await use(req, 'list_files', {}, { batch: 'r2', seq: 0 })
    return { text: '<think>scratch</think>alpha is in a.txt:1.' }
  })
  assert.equal(await delegate('Where is alpha?'), 'Subagent 1 reported after 2 tool calls:\nalpha is in a.txt:1.')
  assert.match(requests[0].system, /read-only research subagent that builder started/)
  assert.deepEqual(requests[0].messages, [{ role: 'user', content: 'Where is alpha?' }])
  const tools = events.filter(e => e.type === 'tool')
  const start = tools[0]
  assert.deepEqual([start.name, start.agent, start.parent, start.via], ['subagent', 'builder', 'builder', undefined])
  const inner = tools.filter(e => e.agent === 'Subagent 1')
  assert.ok(inner.length === 4 && inner.every(e => e.parent === 'builder' && e.via === start.id), 'linked to the call that started them')
  assert.deepEqual(inner.filter(e => e.state === 'running').map(e => [e.name, e.batch]), [['read_file', 'r1'], ['list_files', 'r2']])
  assert.deepEqual(tools.at(-1).meta, { bytes: 60, agent: 'Subagent 1', calls: 2 })
  assert.deepEqual(events.filter(e => e.type === 'thinking' && e.agent === 'Subagent 1').map(e => e.on), [true, false])
  assert.equal(engine.calls['Subagent 1'].tools, 2)
})

test('subagents do not nest, each one gets the next name, and an empty task is refused', async () => {
  const { engine, delegate } = await setup(() => ({ text: 'Done.' }))
  assert.match(await delegate('First'), /^Subagent 1 reported after 0 tool calls:\nDone\.$/)
  assert.match(await delegate('Second', 'worker:A'), /^Subagent 2 reported/)
  await assert.rejects(delegate('Third', 'Subagent 1'), /A subagent cannot start another subagent/)
  assert.deepEqual(engine.subagents, { 'Subagent 1': { parent: 'builder', call: engine.subagents!['Subagent 1'].call }, 'Subagent 2': { parent: 'worker:A', call: engine.subagents!['Subagent 2'].call } })
  await assert.rejects(delegate('   '), /Provide the task for the subagent/)
})

test('past its call limit the subagent is told to report, and out of turns it reports without tools', async t => {
  const outs: string[] = []
  const { ws, requests, delegate } = await setup(async (req, n) => {
    if (n === 1) return { text: 'Read every file; f3 holds the answer.' }
    for (let i = 0; i < SUBAGENT_CALLS + 2; i++) outs.push(await use(req, 'read_file', { path: `f${i}.txt` }))
    return { text: '', exhausted: true }
  })
  for (let i = 0; i < SUBAGENT_CALLS + 2; i++) await ws.write(`f${i}.txt`, 'file ' + i)
  const out = await delegate('Find the answer')
  assert.equal(out, `Subagent 1 reported after ${SUBAGENT_CALLS} tool calls:\nRead every file; f3 holds the answer.`)
  assert.equal(outs.filter(o => o.startsWith('file ')).length, SUBAGENT_CALLS)
  assert.deepEqual(outs.slice(SUBAGENT_CALLS), Array(2).fill(`Error: You have used your ${SUBAGENT_CALLS} tool calls. Write your report now.`))
  const wrap = requests[1]
  assert.equal(wrap.tools, undefined, 'the wrap-up call offers no tools')
  assert.match(wrap.messages[0].content, /^Find the answer\n\nWhat your tools returned:\nread_file .*f16\.txt/s)
  assert.match(wrap.messages[0].content, /Do not call tools\. Write your report now\.$/)
  t.diagnostic(`${requests.length} model calls`)
})

test('the subagent shares the run\'s step budget, and a refused call does not count as made', async () => {
  const { engine, delegate } = await setup(async req => ({
    text: [await use(req, 'read_file', { path: 'a.txt' }), await use(req, 'read_file', { path: 'b.txt' })].join(' | '),
  }), { stepBudget: 2 })
  const out = await delegate('Read both files')
  assert.equal(out, 'Subagent 1 reported after 1 tool call:\nalpha | Error: Step budget exhausted. Stop calling tools and write your final summary now.')
  assert.equal(engine.budgetHit, true)
})

test('stopping the run stops the subagent', async () => {
  const { engine, events, delegate } = await setup(req => new Promise((_, reject) => {
    req.signal.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })))
  }))
  const pending = delegate('Wait for the model')
  await new Promise(resolve => setTimeout(resolve, 10))
  engine.stop()
  await assert.rejects(pending, (e: any) => e.aborted === true)
  assert.deepEqual(events.filter(e => e.type === 'thinking' && e.agent === 'Subagent 1').map(e => e.on), [true, false])
  assert.equal(events.filter(e => e.type === 'tool' && e.state !== 'running').length, 0, 'the stopped call is not reported as failed')
})

test('calls past the subagent\'s limit are refused before they count toward the run\'s step budget', async () => {
  const outs: string[] = []
  const { engine, ws, delegate } = await setup(async req => {
    for (let i = 0; i < SUBAGENT_CALLS + 10; i++) outs.push(await use(req, 'read_file', { path: `f${i}.txt` }))
    return { text: 'Done.' }
  }, { stepBudget: SUBAGENT_CALLS + 2 })
  for (let i = 0; i < SUBAGENT_CALLS + 10; i++) await ws.write(`f${i}.txt`, 'file ' + i)
  assert.equal(await delegate('Read everything'), `Subagent 1 reported after ${SUBAGENT_CALLS} tool calls:\nDone.`)
  assert.deepEqual(outs.slice(SUBAGENT_CALLS), Array(10).fill(`Error: You have used your ${SUBAGENT_CALLS} tool calls. Write your report now.`))
  // The delegation and the subagent's own calls count; the refused ones do not, so the caller keeps its last step.
  assert.equal(engine.toolCount, 1 + SUBAGENT_CALLS)
  assert.notEqual(engine.budgetHit, true)
  const read = engine.tools().find((t: any) => t.name === 'read_file')!
  assert.equal(await engine.runTool('builder', read, { path: 'a.txt' }), 'alpha')
})

// A subagent's model call that the API fails after it read is sent again; the read it discarded does not count toward
// the subagent's own call limit.
test('a retried subagent call gives back the calls it discarded', async () => {
  const { engine, events, delegate } = await setup(async (req, n) => {
    assert.equal(await use(req, 'read_file', { path: 'a.txt' }), 'alpha')
    if (n < 3) throw new ProviderError(503, 'Server busy')
    return { text: 'alpha is in a.txt.' }
  })
  engine.sleep = async () => {}
  assert.equal(await delegate('Where is alpha?'), 'Subagent 1 reported after 1 tool call:\nalpha is in a.txt.')
  assert.equal(events.filter((e) => e.type === 'tool').at(-1).meta.calls, 1)
})
