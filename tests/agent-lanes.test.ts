import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { MAX_CALLS, agentLanesSection, laneOrder } from '../packages/renderer/src/app/views/agentLanes'

let n = 0
/** A tool block as the store keeps it: every call carries `parent`, the agent itself unless a subagent made it. */
const call = (agent: string, name: string, extra: any = {}) =>
  ({ type: 'tool', id: 'b_' + ++n, toolId: 'c' + n, agent, parent: agent, name, input: { path: 'src/' + n + '.ts' }, state: 'done', output: '', ...extra })
const sub = (name: string, parent: string, tool: string, extra: any = {}) => call(name, tool, { parent, via: 'b_sub', ...extra })

/** The section's values for a session made of these blocks. */
function lanes(blocks: any[], running = true) {
  const st = { running, ui: { expanded: {} as Record<string, boolean> }, changes: 0, changed() { this.changes++ } }
  const out: Record<string, any> = {}
  agentLanesSection({ st, s: { blocks }, out } as any)
  return { st, out }
}

test('lanes follow the latest request only, one per agent in the order each first acted', () => {
  const blocks = [
    { type: 'user', id: 'u1', text: 'First' }, call('planner', 'read_file'),
    { type: 'user', id: 'u2', text: 'Second' }, call('lead', 'read_file'), call('worker:A', 'write_file'),
    call('lead', 'grep'), call('worker:B', 'run_command', { input: { command: 'npm test' } }), call('lead', 'update_todos'),
  ]
  assert.deepEqual(laneOrder(blocks).map(({ lane, depth }) => [lane.agent, depth, lane.calls.length]),
    [['lead', 0, 2], ['worker:A', 0, 1], ['worker:B', 0, 1]], 'todo updates are not calls; the first request is gone')
  const { out } = lanes(blocks)
  assert.deepEqual(out.agLanes.map((l: any) => [l.key, l.label, l.sub]),
    [['lead', 'Lead', '2 calls'], ['worker:A', 'Worker A', '1 call'], ['worker:B', 'Worker B', '1 call']])
  assert.equal(out.agLanesNote, '3 agents · 4 calls')
  assert.equal(out.hasAgLanes, true)
})

test("a subagent's lane sits under the agent that started it, even before that agent's own calls", () => {
  const blocks = [
    { type: 'user', id: 'u', text: 'Go' },
    sub('Subagent 1', 'builder', 'read_file'), call('builder', 'subagent'), sub('Subagent 2', 'Subagent 1', 'grep'),
    sub('Subagent 1', 'builder', 'edit_file', { state: 'error' }), call('evaluator', 'read_file'),
  ]
  const { out } = lanes(blocks)
  assert.deepEqual(out.agLanes.map((l: any) => [l.label, l.indent, l.sub]), [
    ['Builder', '0px', '1 call'],
    ['Subagent 1', '14px', 'from Builder · 2 calls · 1 failed'],
    ['Subagent 2', '28px', 'from Subagent 1 · 1 call'],
    ['Evaluator', '0px', '1 call'],
  ])
  const failed = out.agLanes[1].calls[1]
  assert.match(failed.ring, /--crit/)
  assert.equal(failed.mstate, 'failed')
  assert.match(failed.title, / · Failed$/)
  assert.deepEqual(laneOrder([sub('A', 'B', 'grep'), sub('B', 'A', 'grep')]).map(({ lane, depth }) => [lane.agent, depth]),
    [['B', 0], ['A', 1]], 'a parent loop still shows every lane')
})

test('calls are still glossy tool objects; older ones fold into a count; a click opens the row', () => {
  const many = Array.from({ length: MAX_CALLS + 5 }, () => call('builder', 'read_file'))
  const { st, out } = lanes([{ type: 'user', id: 'u' }, ...many, call('builder', 'run_command', { state: 'running', input: { command: 'npm test' } })])
  const lane = out.agLanes[0]
  assert.deepEqual([lane.calls.length, lane.hasMore, lane.more, lane.moreTitle], [MAX_CALLS, true, '+6', '6 earlier calls'])
  const last = lane.calls[MAX_CALLS - 1]
  assert.deepEqual([last.obj, last.mstate, last.ring.includes('--accent')], ['t-shell', 'running', true])
  assert.deepEqual([lane.calls[0].obj, lane.calls[0].mstate, lane.calls[0].ring], ['t-read', 'done', 'none'])
  const raf = (globalThis as any).requestAnimationFrame
  ;(globalThis as any).requestAnimationFrame = () => 0
  try {
    last.onClick()
  } finally {
    ;(globalThis as any).requestAnimationFrame = raf
  }
  assert.deepEqual([st.ui.expanded[last.key], st.changes], [true, 1])
})

test('no tool calls, no lanes', () => {
  const { out } = lanes([{ type: 'user', id: 'u' }, { type: 'text', id: 't', text: 'Hi' }])
  assert.deepEqual([out.agLanes, out.hasAgLanes, out.agLanesNote], [[], false, ''])
})

test('the Agents tab draws a row per lane with the calls as still objects', () => {
  const html = readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8')
  const at = html.indexOf('<sc-if value="{{ hasAgLanes }}">')
  assert.ok(at > html.indexOf('<sc-if value="{{ tHarness }}">'), 'inside the Agents tab')
  const card = html.slice(at, html.indexOf('</sc-if>\n              <sc-if value="{{ ctx.has }}">', at))
  // keyed by agent and by call, so focus stays on its call when older calls fold away
  assert.match(card, /<sc-for list="\{\{ agLanes \}\}" as="al" key="\{\{ al.key \}\}">\s*<div data-agent-lane="\{\{ al.key \}\}"/)
  assert.match(card, /<sc-for list="\{\{ al.calls \}\}" as="ac" key="\{\{ ac.key \}\}">/)
  // small text stays at 4.5:1 or more in both themes: --text-3 measures 3.8:1 on the light card, --text-4 2.2:1
  assert.doesNotMatch(card, /var\(--text-[34]\)/)
  assert.match(card, /component-from-global-scope="OpenDevvMascot" obj="\{\{ ac.obj \}\}" state="\{\{ ac.mstate \}\}" play="\{\{ false \}\}"/)
})

test('a call cut off by Stop reads stopped once the run is over, as in the graph', () => {
  const blocks = [{ type: 'user', id: 'u' }, call('builder', 'run_command', { state: 'running', input: { command: 'npm test' } })]
  const live = lanes(blocks, true).out.agLanes[0].calls[0]
  assert.deepEqual([live.mstate, live.ring.includes('--accent'), / · Running$/.test(live.title)], ['running', true, true])
  const cut = lanes(blocks, false).out.agLanes[0].calls[0]
  assert.deepEqual([cut.mstate, cut.ring, / · Stopped$/.test(cut.title)], ['sleep', 'none', true])
})
