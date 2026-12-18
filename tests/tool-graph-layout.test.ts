import assert from 'node:assert/strict'
import test from 'node:test'
import { cachedGraphModel, graphModel, nodeView, toolKind } from '../packages/renderer/src/app/graph'
import { Store } from '../packages/renderer/src/store/Store'
import { FOLD_KEEP, TOOL_H, TOOL_W, elbow, foldCalls, noun } from '../packages/renderer/src/app/graphLayout'
import { toolFacts, toolIcon, toolRows } from '../packages/renderer/src/app/toolFacts'
import { inspector } from '../packages/renderer/src/app/inspector'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const st = (extra: any = {}) => ({ running: false, eui: { offsets: {}, expandedGroups: {}, ...extra } })
const call = (id: string, name: string, extra: any = {}) => ({
  type: 'tool', id: 'b_' + id, toolId: id, agent: 'builder', name, input: { path: 'src/' + id + '.ts' }, state: 'done', ms: 40, ...extra,
})
function session(tools: any[], graph = [{ id: 'agent', label: 'Agent', state: 'done' }], strategy = 'solo') {
  return {
    status: 'done',
    run: null,
    turns: [{ id: 't1', cpId: 'c1', text: 'Fix the login form', steps: {}, skills: [], memories: [], graph, status: 'done', strategy, ms: 2000 }],
    blocks: [{ type: 'user', cpId: 'c1', text: 'Fix the login form' }, ...tools],
  }
}
const kinds = (gm: any) => gm.nodes.map((n: any) => n.kind)

test('tool calls become compact nodes under their agent, keyed by tool id', () => {
  const gm: any = graphModel(st(), session([call('a', 'read_file'), call('b', 'edit_file'), call('c', 'run_command', { input: { command: 'npm test' }, output: 'exit 1\nfail' })]), { tools: true })
  assert.deepEqual(kinds(gm), ['pill', 'node', 'tool', 'tool', 'tool', 'pill'])
  const agent = gm.nodes[1]
  const tools = gm.nodes.filter((n: any) => n.kind === 'tool')
  assert.deepEqual(tools.map((n: any) => n.key), ['t1:tool:a', 't1:tool:b', 't1:tool:c'])
  for (const n of tools) {
    assert.equal(n.w, TOOL_W)
    assert.equal(n.h, TOOL_H)
    assert.equal(n.x + n.w / 2, agent.x + agent.w / 2, 'one column under the agent')
  }
  assert.ok(tools[0].y > agent.y + agent.h)
  assert.ok(tools[1].y > tools[0].y + TOOL_H)
  // the end pill joins from the last call, and the agent no longer gets tool chips
  assert.ok(gm.edges.some((e: any) => e.key === 't1:tool:c>t1:end'))
  assert.equal(gm.chips.filter((c: any) => c.tool).length, 0)
  assert.ok(gm.labels.some((l: any) => l.text === 'exit 1' && l.tone === 'red'))
  assert.ok(gm.edges.every((e: any) => !/C/.test(e.d) || !e.key.includes(':tool:')), 'tool connectors are orthogonal')
})

test('compact mode keeps today\'s grouped chips', () => {
  const gm: any = graphModel(st(), session([call('a', 'read_file'), call('b', 'read_file')]))
  assert.deepEqual(kinds(gm), ['pill', 'node', 'pill'])
  const chips = gm.chips.filter((c: any) => c.tool)
  assert.equal(chips.length, 1)
  assert.equal(chips[0].text, '2 reads')
})

test('a long run of finished reads folds into +N and expands in place', () => {
  const reads = Array.from({ length: 10 }, (_, i) => call('r' + i, 'read_file'))
  const gm: any = graphModel(st(), session(reads), { tools: true })
  const fold = gm.nodes.find((n: any) => n.kind === 'fold')
  assert.equal(fold.key, 't1:fold:r0')
  assert.equal(fold.blocks.length, 10 - FOLD_KEEP)
  assert.equal(gm.nodes.filter((n: any) => n.kind === 'tool').length, FOLD_KEEP)
  const open: any = graphModel(st({ expandedGroups: { 't1:fold:r0': true } }), session(reads), { tools: true })
  assert.equal(open.nodes.filter((n: any) => n.kind === 'tool').length, 10)
  assert.ok(open.nodes.find((n: any) => n.kind === 'fold').open)
})

test('six finished calls stay unfolded and a running call never folds', () => {
  assert.ok(foldCalls(Array.from({ length: 6 }, (_, i) => call('s' + i, 'read_file')), 't').every((e) => e.kind === 'tool'))
  const calls = Array.from({ length: 9 }, (_, i) => call('x' + i, 'read_file', i === 2 ? { state: 'running' } : {}))
  const out = foldCalls(calls, 't')
  const fold: any = out.find((e) => e.kind === 'fold')
  assert.ok(!fold.blocks.some((b: any) => b.state === 'running'))
  assert.ok(out.some((e: any) => e.kind === 'tool' && e.block.state === 'running'))
})

test('existing tool nodes keep their keys and positions when a call is appended', () => {
  const first: any = graphModel(st(), session([call('a', 'read_file'), call('b', 'read_file')]), { tools: true })
  // the same turn while it runs: only a live turn's running call takes follow-live and the dashed edge
  const running: any = session([call('a', 'read_file'), call('b', 'read_file'), call('c', 'edit_file', { state: 'running' })])
  running.turns[0].status = 'running'
  running.run = { cpId: 'c1', strategy: 'solo', graph: { nodes: [{ id: 'agent', label: 'Agent', state: 'running' }] } }
  const next: any = graphModel({ ...st(), running: true }, running, { tools: true })
  const pos = (gm: any) => Object.fromEntries(gm.nodes.filter((n: any) => n.kind === 'tool').map((n: any) => [n.key, n.y]))
  const a = pos(first), b = pos(next)
  for (const k of Object.keys(a)) assert.equal(b[k], a[k])
  assert.equal(next.focus.key, 't1:tool:c', 'follow-live targets the running call')
  assert.ok(next.edges.some((e: any) => e.key.endsWith('>t1:tool:c') && e.anim && e.dash !== '0'), 'a running call gets the dashed accent edge')
})

test('connectors are orthogonal with rounded corners', () => {
  assert.equal(elbow(0, 0, 0, 40), 'M0 0 V34')
  const d = elbow(0, 0, 100, 80)
  assert.match(d, /^M0 0 V\d+(\.\d+)? Q0 40 10 40 H90 Q100 40 100 50 V74$/)
})

test('tool icons and facts come from the call', () => {
  assert.equal(toolIcon('read_file'), 't-read')
  assert.equal(toolIcon('list_files'), 't-tree')
  assert.equal(toolIcon('search'), 't-grep')
  assert.equal(toolIcon('edit_file'), 't-edit')
  assert.equal(toolIcon('run_command'), 't-shell')
  assert.equal(toolIcon('check_preview'), 'u-browser')
  assert.equal(toolIcon('mcp__github__create_issue'), 'u-mcp-plug')
  assert.equal(toolIcon('update_todos'), 'u-todo-list')
  assert.equal(toolIcon('graph_rename'), 't-graph')
  const read = toolFacts(call('r', 'read_file', { output: 'body\n\n[lines 1-80 of 200]' }))
  assert.equal(read.verb + ' ' + read.target, 'Read r.ts')
  assert.equal(read.range, '1–80')
  const cmd = toolFacts(call('c', 'run_command', { input: { command: 'npm test' }, output: 'exit 2\nboom' }))
  assert.equal(cmd.exit, 2)
  assert.equal(cmd.detail, 'exit 2')
  const grep = toolFacts(call('g', 'search', { input: { query: 'login' }, output: 'a.ts:3: login\nb.ts:9: login()' }))
  assert.equal(grep.matches, 2)
  const write = toolFacts(call('w', 'write_file', { output: 'Created src/w.ts (12 lines, +12 −0)' }))
  assert.equal(write.verb, 'Create')
  assert.deepEqual([write.add, write.del], [12, 0])
  const mcp = toolFacts(call('m', 'mcp__github__create_issue', { input: { title: 'x' } }))
  assert.deepEqual([mcp.server, mcp.tool], ['github', 'create_issue'])
  const meta = toolFacts(call('t', 'run_command', { meta: { exit: 0 }, output: 'exit 3' }))
  assert.equal(meta.exit, 0, 'structured meta wins over parsed output')
  // 'error' is how sessions saved before the rename mark a failed call.
  for (const state of ['failed', 'error']) assert.equal(toolFacts(call('e', 'read_file', { state })).state, 'failed')
})

const lanesOf = (gm: any) => [...new Set(gm.nodes.filter((n: any) => n.kind === 'tool' || n.kind === 'lane').map((n: any) => n.x))]

test('a batch of one stays in the column, two and four lanes fan out and join', () => {
  const one: any = graphModel(st(), session([call('a', 'read_file', { batch: 'k' })]), { tools: true })
  assert.equal(lanesOf(one).length, 1)
  assert.equal(one.labels.length, 0)
  const two: any = graphModel(st(), session([call('a', 'read_file', { batch: 'k' }), call('b', 'read_file', { batch: 'k' })]), { tools: true })
  const [a, b] = two.nodes.filter((n: any) => n.kind === 'tool')
  assert.equal(a.y, b.y, 'parallel calls share a row')
  assert.ok(b.x - a.x >= TOOL_W, 'side by side, not overlapping')
  const agent = two.nodes[1]
  assert.equal((a.x + b.x + TOOL_W) / 2, agent.x + agent.w / 2, 'lanes are centred under the agent')
  assert.ok(two.labels.some((l: any) => l.text === '2 parallel reads' && l.tone === 'blue'))
  const fanIn = two.edges.filter((e: any) => e.key.endsWith('>t1:end'))
  assert.equal(fanIn.length, 2)
  assert.equal(fanIn.filter((e: any) => !e.noArrow).length, 1, 'joining lanes share one arrowhead')
  const six: any = graphModel(st(), session(Array.from({ length: 6 }, (_, i) => call('p' + i, i % 2 ? 'run_command' : 'read_file', { batch: 'k' }))), { tools: true })
  assert.equal(lanesOf(six).length, 4, 'at most four lanes')
  assert.ok(six.labels.some((l: any) => l.text === '6 parallel calls'))
  assert.ok(six.bounds.maxY > two.bounds.maxY)
})

test('swarm workers become lanes between the lead and the integrator', () => {
  const graph = [
    { id: 'lead', label: 'Lead', state: 'done' },
    { id: 'workers', label: 'Workers', state: 'done' },
    { id: 'integrate', label: 'Integrate', state: 'done' },
  ]
  const blocks = [
    { type: 'packages', packages: [{ id: 'A', title: 'Auth form', state: 'done' }, { id: 'B', title: 'Styles', state: 'failed' }] },
    call('w1', 'read_file', { agent: 'worker:A' }),
    call('w2', 'edit_file', { agent: 'worker:B', state: 'failed' }),
    call('w3', 'edit_file', { agent: 'worker:A' }),
  ]
  const gm: any = graphModel(st(), session(blocks, graph, 'swarm'), { tools: true })
  const heads = gm.nodes.filter((n: any) => n.kind === 'lane')
  assert.deepEqual(heads.map((n: any) => n.key), ['t1:lane:worker:A', 't1:lane:worker:B'])
  assert.deepEqual(heads.map((n: any) => [n.title, n.sub, n.state]), [['Worker A', 'Auth form', 'done'], ['Worker B', 'Styles', 'failed']])
  assert.ok(gm.labels.some((l: any) => l.text === '2 workers in parallel' && l.tone === 'violet'))
  assert.ok(gm.edges.some((e: any) => e.key === 't1:workers>t1:lane:worker:A'), 'fan-out from the workers node')
  const into = gm.edges.filter((e: any) => e.key.endsWith('>t1:integrate')).map((e: any) => e.key)
  assert.deepEqual(into, ['t1:tool:w3>t1:integrate', 't1:tool:w2>t1:integrate'], 'fan-in to the integrator')
  const lead = gm.nodes.find((n: any) => n.key === 't1:lead')
  const integ = gm.nodes.find((n: any) => n.key === 't1:integrate')
  assert.ok(heads.every((h: any) => h.y > lead.y && h.y < integ.y))
})

test('a subagent\'s calls run down under the call that started it, and parallel subagents get violet lanes', () => {
  const inner = (id: string, name: string, agent: string, via: string) => call(id, name, { agent, parent: 'builder', via, batch: 'x' + id })
  const blocks = [
    call('s1', 'subagent', { input: { task: 'Trace the login flow' }, batch: 'k', meta: { agent: 'Subagent 1', calls: 2 } }),
    call('s2', 'subagent', { input: { task: 'Find the styles' }, batch: 'k', meta: { agent: 'Subagent 2', calls: 1 } }),
    inner('i1', 'read_file', 'Subagent 1', 's1'),
    inner('i2', 'read_file', 'Subagent 2', 's2'),
    inner('i3', 'grep', 'Subagent 1', 's1'),
    call('n', 'edit_file'),
  ]
  const s: any = session(blocks)
  const gm: any = graphModel(st(), s, { tools: true })
  const at = (id: string) => gm.nodes.find((n: any) => n.key === 't1:tool:' + id)
  assert.ok(gm.labels.some((l: any) => l.text === '2 subagents in parallel' && l.tone === 'violet'))
  assert.notEqual(at('s1').x, at('s2').x)
  for (const [id, lane] of [['i1', 's1'], ['i3', 's1'], ['i2', 's2']]) assert.equal(at(id).x, at(lane).x, id + ' runs in its subagent\'s lane')
  assert.ok(at('s1').y < at('i1').y && at('i1').y < at('i3').y)
  assert.ok(at('n').y > at('i3').y, 'the caller goes on below its subagents')
  assert.equal(inspector(st(), s, gm, 't1:agent').toolCount, '6 tool calls')
  const f = toolFacts(blocks[0])
  assert.deepEqual([f.icon, f.verb, f.target, f.detail], ['t-subagent', 'Delegate', 'Trace the login flow', 'Subagent 1 · 2 tool calls'])
  // in a plan turn the subagent's calls stay under the planner's node, not under a missing agent node
  const plan: any = graphModel(st(), session([
    call('p', 'subagent', { agent: 'planner', input: { task: 'Survey' } }),
    call('q', 'read_file', { agent: 'Subagent 1', parent: 'planner', via: 'p' }),
  ], [{ id: 'explore', label: 'Explore', state: 'done' }], 'plan'), { tools: true })
  assert.deepEqual(plan.nodes.filter((n: any) => n.kind === 'tool').map((n: any) => n.key), ['t1:tool:p', 't1:tool:q'])
})

test('the inspector explains a tool call, a fold and a worker lane', () => {
  const reads = Array.from({ length: 8 }, (_, i) => call('r' + i, 'read_file'))
  const s: any = session([...reads, call('c', 'run_command', { input: { command: 'npm test' }, output: 'exit 1\nfailing', state: 'done' })])
  const gm: any = graphModel(st(), s, { tools: true })
  const cmd: any = inspector(st(), s, gm, 't1:tool:c')
  assert.equal(cmd.title, 'Run npm test')
  assert.equal(cmd.obj, 't-shell')
  assert.ok(cmd.rows.some((r: any) => r.k === 'Command' && r.v === 'npm test'))
  assert.ok(cmd.rows.some((r: any) => r.k === 'Exit code' && r.v === 'exit 1'))
  assert.equal(cmd.peek, 'exit 1 failing')
  const fold: any = inspector(st(), s, gm, 't1:fold:r0')
  assert.equal(fold.title, '5 reads')
  assert.equal(fold.tools.length, 5)
})

test('tool rows gain facts, a graph link and the failed state', () => {
  const s: any = session([call('c', 'run_command', { input: { command: 'make' }, output: 'exit 2' }), call('f', 'read_file', { state: 'failed', output: 'denied' })])
  const gm: any = graphModel(st(), s, { tools: true })
  const v = s.blocks.map(() => ({}))
  toolRows(st(), s, v, gm)
  assert.equal(v[0].dataBlock, undefined, 'the user row is untouched')
  assert.equal(v[1].dataBlock, 'b_c')
  assert.deepEqual(v[1].facts.map((f: any) => f.text), ['exit 2'])
  assert.equal(v[1].hasLocate, true)
  assert.equal(v[2].failed, true)
  assert.equal(v[2].note, 'failed')
  const compact: any = graphModel(st(), s)
  const w = s.blocks.map(() => ({}))
  toolRows(st(), s, w, compact)
  assert.equal(w[1].hasLocate, false, 'no graph node to show in compact mode')
})

test('the graph model is reused until a tool event, an option or a fold changes it', () => {
  const s: any = session([call('a', 'read_file', { state: 'running' })])
  s.run = { id: 'run', cpId: 'old', lanes: {}, usage: {}, graph: { nodes: [] } }
  const S = st()
  const first = cachedGraphModel(S, s, { tools: true })
  assert.equal(cachedGraphModel(S, s, { tools: true }), first)
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  store.onEvent(s, { type: 'tool', id: 'a', agent: 'builder', name: 'read_file', input: {}, state: 'done', output: '', ms: 5 })
  const done: any = cachedGraphModel(S, s, { tools: true })
  assert.notEqual(done, first)
  assert.equal(done.nodes.find((n: any) => n.kind === 'tool').state, 'done')
  assert.notEqual(cachedGraphModel(S, s, { tools: false }), done)
  S.eui.expandedGroups['t1:fold:x'] = true
  assert.notEqual(cachedGraphModel(S, s, { tools: false }), done)
})

test('three hundred tool calls lay out inside a frame budget', () => {
  const names = ['read_file', 'edit_file', 'run_command', 'search']
  const calls = Array.from({ length: 300 }, (_, i) => call('n' + i, names[i % 4], i % 10 < 3 ? { batch: 'b' + Math.floor(i / 10) } : {}))
  graphModel(st(), session(calls), { tools: true }) // warm up the JIT
  // Time the best of five runs: the fastest is the layout's own cost, and a busy machine only adds to the others.
  let gm: any
  let ms = Infinity
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now()
    gm = graphModel(st(), session(calls), { tools: true })
    ms = Math.min(ms, performance.now() - t0)
  }
  assert.equal(gm.nodes.filter((n: any) => n.kind === 'tool').length, 300)
  assert.ok(ms < 50, `layout took ${ms.toFixed(1)} ms`)
  const keys = gm.nodes.map((n: any) => n.key)
  assert.equal(new Set(keys).size, keys.length, 'every node key is unique')
})

test('a call left running by a finished turn draws as stopped and never takes follow-live', () => {
  const s: any = session([call('a', 'read_file'), call('b', 'run_command', { state: 'running', input: { command: 'npm start' } })])
  s.turns[0].status = 'stopped'
  const gm: any = graphModel(st(), s, { tools: true })
  const stale = gm.nodes.find((n: any) => n.key === 't1:tool:b')
  assert.equal(stale.state, 'stopped')
  assert.equal(gm.focus, null)
  assert.ok(gm.edges.filter((e: any) => e.key.endsWith('>t1:tool:b')).every((e: any) => !e.anim && e.dash === '0'))
  const v: any = nodeView(st(), stale)
  assert.equal(v.running, false)
  assert.equal(v.mplay, false)
  assert.equal(v.sub, 'stopped')
  assert.equal(v.stateLabel, 'Stopped')
})

test('pills that share a spot move aside instead of hiding', () => {
  const gm: any = graphModel(st(), session([
    call('p', 'read_file'),
    call('a', 'read_file', { batch: 'k' }),
    call('b', 'read_file', { batch: 'k', meta: { approved: true } }),
    call('c', 'read_file', { batch: 'k' }),
  ]), { tools: true })
  const texts = gm.labels.map((l: any) => l.text)
  assert.ok(texts.includes('3 parallel reads') && texts.includes('approved'))
  const w = (t: string) => 22 + t.length * 6.2
  for (const [i, l] of gm.labels.entries())
    for (const m of gm.labels.slice(i + 1))
      assert.ok(Math.abs(l.y - m.y) >= 22 || Math.abs(l.x - m.x) >= (w(l.text) + w(m.text)) / 2, `${l.text} overlaps ${m.text}`)
})

test('newer tools get a kind, an icon, a verb and a target', () => {
  for (const n of ['multi_edit', 'notebook_edit', 'apply_patch']) assert.equal(toolKind(n), 'edit', n)
  for (const n of ['tree', 'glob', 'grep', 'git_status', 'git_diff', 'git_log', 'view_image']) assert.equal(toolKind(n), 'read', n)
  for (const n of ['job_read', 'job_kill', 'run_command']) assert.equal(toolKind(n), 'cmd', n)
  // questions and subagents get their own kinds, so chips, folds and inspector rows name them
  assert.deepEqual([toolKind('ask_user'), toolKind('subagent')], ['ask', 'subagent'])
  assert.deepEqual([noun('ask', 1), noun('ask', 2), noun('subagent', 1), noun('subagent', 3)], ['question', 'questions', 'subagent', 'subagents'])
  const icons = { tree: 't-tree', glob: 't-glob', grep: 't-grep', git_status: 't-git', git_diff: 't-git', git_log: 't-git', ask_user: 't-ask-user', subagent: 't-subagent', view_image: 't-view-image', multi_edit: 't-patch', apply_patch: 't-patch', notebook_edit: 't-notebook', job_read: 't-job', job_kill: 't-kill', web_fetch: 't-web-fetch', write_file: 't-write', delete_file: 't-delete' }
  for (const [n, icon] of Object.entries(icons)) assert.equal(toolIcon(n), icon, n)
  const f = (name: string, input: any, output = '', extra: any = {}) => toolFacts(call('x', name, { input, output, ...extra }))
  const title = (x: any) => x.verb + ' ' + x.target
  assert.equal(title(f('glob', { pattern: '**/*.ts' })), 'Find **/*.ts')
  assert.equal(title(f('tree', { path: 'src/app' })), 'Tree src/app')
  const grep = f('grep', { pattern: 'login', path: 'src' }, 'src/a.ts:3: login')
  assert.deepEqual([title(grep), grep.matches], ['Search login', 1])
  assert.equal(f('git_status', {}, '2 changed files (+3 −1)\nM a.ts  +3 −1').detail, '2 changed files')
  const diff = f('git_diff', { path: 'src/a.ts' }, '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n-old\n+new\n+more')
  assert.deepEqual([title(diff), diff.add, diff.del], ['Git diff src/a.ts', 2, 1])
  assert.equal(title(f('git_log', { path: 'src/a.ts' }, '1a2b3c4 2026-01-02 Ada: Fix it')), 'Git log src/a.ts')
  assert.equal(title(f('ask_user', { question: 'Which database?', options: ['SQLite'] })), 'Ask Which database?')
  assert.equal(title(f('subagent', { task: 'Find the login flow' })), 'Delegate Find the login flow')
  assert.equal(title(f('view_image', { path: 'shots/login.png' }, 'shots/login.png: PNG image, 12 KB.')), 'View login.png')
  const multi = f('multi_edit', { path: 'src/a.ts', edits: [{}, {}] }, 'Edited src/a.ts: 2 edits (+3 −1)')
  assert.deepEqual([title(multi), multi.add, multi.del], ['Edit a.ts', 3, 1])
  const patch = f('apply_patch', { patch: '--- a/src/x.ts\n+++ b/src/x.ts\n@@\n-a\n+b' }, 'Updated src/x.ts (+1 −1)')
  assert.deepEqual([title(patch), patch.add], ['Patch x.ts', 1])
  const nb = f('notebook_edit', { path: 'nb/a.ipynb', op: 'replace' }, 'Replaced cell 2 in nb/a.ipynb (+3 −1); the notebook has 4 cells.')
  assert.deepEqual([title(nb), nb.add, nb.del], ['Edit notebook a.ipynb', 3, 1])
  const job = f('job_read', { id: 'job-1' }, 'job-1 · exit 1 · 20 bytes of output\nboom\n[next offset 20]')
  assert.deepEqual([title(job), job.exit, job.detail], ['Read job job-1', 1, 'exit 1'])
  assert.equal(f('job_read', { id: 'job-1' }, 'job-1 · running · 0 bytes of output\n(no new output)\n[next offset 0]').detail, 'running')
  const kill = f('job_kill', { id: 'job-1' }, 'Stopping job-1. Call job_read for its final output and status.')
  assert.deepEqual([title(kill), kill.detail], ['Stop job job-1', 'stopping'])
  assert.equal(title(f('web_fetch', { url: 'https://example.com/docs' })), 'Fetch example.com/docs')
  const bg = f('run_command', { command: 'npm run dev', background: true }, 'Started job-2 in the background: npm run dev\nRead its output with job_read')
  assert.deepEqual([title(bg), bg.detail, bg.exit, bg.icon], ['Start npm run dev', 'background · job-2', undefined, 't-job'])
})

test('tool icons name objects the tool packs register, and fall back to utility objects without them', () => {
  // the packs are classic scripts: run them against a bare window and read what they register
  const pack: any = { window: {}, console }
  for (const file of ['opendevv-gl-stage.js', 'opendevv-gl-tools.js', 'opendevv-gl-tools-b.js'])
    runInNewContext(readFileSync('packages/visuals/assets/3d/' + file, 'utf8'), pack, { filename: file })
  const defs = pack.window.X3G.defs
  const names = ['read_file', 'list_files', 'tree', 'glob', 'grep', 'search', 'git_status', 'git_diff', 'git_log', 'view_image', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'delete_file', 'move_file', 'run_command', 'job_read', 'job_kill', 'web_fetch', 'graph_rename', 'ask_user', 'subagent']
  for (const n of names) {
    const id = toolIcon(n)
    assert.ok(id.startsWith('t-') && defs[id], n + ' shows a registered tool object, not ' + id)
    assert.equal(id, pack.window.OPENDEVV_3D.toolIcon(n), n + ' matches the packs\' own name map')
  }
  const g = globalThis as any
  const had = 'window' in g
  const prev = g.window
  try {
    // a page whose engine lacks the tool objects keeps the utility objects
    g.window = { X3G: { defs: {} } }
    assert.deepEqual(['read_file', 'grep', 'run_command', 'subagent', 'job_read', 'graph_rename'].map((n) => toolIcon(n)), ['u-document', 'u-magnifier', 'u-terminal', 'u-handoff', 'u-logs', 'u-radar'])
    assert.equal(toolIcon('run_command', true), 'u-terminal')
    // MCP calls show their server's tile only when the page registered it
    g.window = { X3G: { defs: { 'm-github': {} } }, OPENDEVV_3D: { mcpTile: (k: string) => (k === 'github' || k === 'acme' ? 'm-' + k : null) } }
    assert.equal(toolIcon('mcp__github__create_issue'), 'm-github')
    assert.equal(toolIcon('mcp__acme__ping'), 'u-mcp-plug')
    assert.equal(toolIcon('mcp__other__ping'), 'u-mcp-plug')
  } finally {
    if (had) g.window = prev
    else delete g.window
  }
})
