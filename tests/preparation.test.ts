import assert from 'node:assert/strict'
import test from 'node:test'
import { isWorkflowTrusted, lookupWorkflow, reviewableWorkflows, setWorkflowTrust } from '../packages/extras/src/workspace/guidance'
import { KEY, WHERE_KEY } from '../packages/extras/src/workspace/workflows'
import { Engine } from '../packages/harness/src/Engine'
import { buildContext, CONTEXT_LIMIT, prepareContext } from '../packages/harness/src/context/context'
import { fetchOriginalSkill, loadSkillBody } from '../packages/harness/src/context/skills'
import type { Skill, Turn } from '../packages/protocol/src/domain'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { Workspace } from '../packages/workspaces/src/Workspace'

const signal = new AbortController().signal
const prompt = 'Investigate queue contention'
const saved = {
  id: 'guide', name: 'Queue contention', instructions: 'Measure time spent waiting for the queue.',
  automation: 'full', steps: [{ id: 'follow', instructions: 'Never run this follow-up.' }],
  branches: [{ id: 'branch', stack: 'React', instructions: 'Never inject this branch.' }],
  trigger: { onOpen: true }, trusted: true,
}

function library(...workflows: unknown[]) {
  const items = new Map([[KEY, JSON.stringify({ v: 2, workflows })]])
  // The matcher must not seed, migrate, or otherwise write a library.
  const storage = { getItem: (key: string) => items.get(key) ?? null } as Storage
  return { storage, items }
}

test('a built-in match needs a clear signal and never fills template variables', async () => {
  const match = await lookupWorkflow({}, 'Fix slow sign-in. We load /api/me twice.', ['debugging'], signal)
  assert.equal(match?.name, 'Performance review of hot paths')
  assert.equal(match.source, 'built-in')
  assert.ok(match.why.includes('performance'))
  for (const text of ['Call the API', 'Ticket bug', 'Rename these files']) {
    assert.equal(await lookupWorkflow({}, text, [], signal), undefined)
  }
})

test('approval belongs to one open workspace and one reviewed guide, without workflow actions', async () => {
  const workspace = { name: 'auth' }
  const { storage } = library(saved)
  const [guide] = await reviewableWorkflows(workspace, storage)
  const lookup = (ws = workspace) => lookupWorkflow(ws, prompt, [], signal, storage)
  assert.equal(await lookup(), undefined, 'An imported trust flag cannot grant approval')
  setWorkflowTrust(workspace, guide, true)
  assert.equal(await lookup({ name: 'auth' }), undefined)
  assert.deepEqual(await lookup(), { name: saved.name, instructions: saved.instructions, source: 'saved', why: ['queue', 'contention'] })
  setWorkflowTrust(workspace, guide, false)
  assert.equal(await lookup(), undefined)
})

test('changed imports, deletions and ambiguous ids invalidate trust until reviewed again', async () => {
  const workspace = {}
  const { storage } = library(saved)
  const [guide] = await reviewableWorkflows(workspace, storage)
  for (const edited of [
    [{ ...saved, instructions: 'Different instructions' }], [{ ...saved, tags: ['other'] }],
    [{ ...saved, steps: [] }], [saved, saved], [], [{ ...saved, instructions: '[Variable]' }],
    [{ ...saved, instructions: 'a'.repeat(1001) }],
  ]) {
    setWorkflowTrust(workspace, guide, true)
    assert.equal(await lookupWorkflow(workspace, prompt, [], signal, library(...edited).storage), undefined)
    assert.equal(isWorkflowTrusted(workspace, guide), false)
    assert.equal(await lookupWorkflow(workspace, prompt, [], signal, storage), undefined)
  }
})

test('an unreadable library cannot silently fall back to a stale approved definition', async t => {
  const workspace = {}
  const { storage, items } = library(saved)
  const [guide] = await reviewableWorkflows(workspace, storage)
  setWorkflowTrust(workspace, guide, true)
  const lookup = () => lookupWorkflow(workspace, prompt, [], signal, storage)
  items.set(WHERE_KEY, 'idb')
  t.after(() => setKvBackend(null))
  setKvBackend({ get: async () => undefined, set: async () => assert.fail('Unexpected write') })
  await assert.rejects(lookup(), /unavailable/)
  setKvBackend({ get: async () => JSON.stringify([{ ...saved, instructions: 'Edited' }]), set: async () => assert.fail('Unexpected write') })
  assert.equal(await lookup(), undefined)
  assert.equal(isWorkflowTrusted(workspace, guide), false)
  items.set(WHERE_KEY, 'local')
  items.set(KEY, 'invalid')
  await assert.rejects(reviewableWorkflows(workspace, storage))
  assert.equal(items.get(KEY), 'invalid')
})

test('cancelling or revoking during an IndexedDB read prevents late guidance', async t => {
  const workspace = {}
  const { storage, items } = library(saved)
  const [guide] = await reviewableWorkflows(workspace, storage)
  items.set(WHERE_KEY, 'idb')
  t.after(() => setKvBackend(null))
  for (const cancel of [true, false]) {
    const controller = new AbortController()
    const read = Promise.withResolvers<string>()
    setKvBackend({ get: () => read.promise, set: async () => assert.fail('Unexpected write') })
    setWorkflowTrust(workspace, guide, true)
    const lookup = lookupWorkflow(workspace, prompt, [], controller.signal, storage)
    if (cancel) controller.abort()
    else setWorkflowTrust(workspace, guide, false)
    read.resolve(items.get(KEY)!)
    if (cancel) await assert.rejects(lookup, { name: 'AbortError' })
    else assert.equal(await lookup, undefined)
  }
})

test('stopping preparation or switching workspaces prevents dispatch of a pending guide', async () => {
  for (const stop of [true, false]) {
    const store = Object.assign(Object.create(OpenDevvStore.prototype), {
      es: { workflow: true }, ws: { id: 'auth' }, eui: {}, graphOn: () => false,
      // A stop reloads the live preview the preparation held (OpenDevvStore.startRun).
      preview: { checks: 0, engineLoadAt: 0, logs: [] }, refreshPreview: async () => {},
      push() {}, changed() {}, saveSessions() {},
    })
    const session = { blocks: [], turns: [] as Turn[] }
    const run = store.startRun(session, 'Fix latency', { mode: 'ask', strategy: 'solo', cpId: 'cp' })
    assert.equal(session.turns[0].steps.workflow?.state, 'running')
    if (stop) store.stop()
    else store.ws = { id: 'auth' }
    await run
    assert.equal(session.turns[0].status, 'stopped')
    assert.equal(session.turns[0].steps.workflow?.state, 'stopped')
    assert.equal(store.running, false)
    assert.equal(store.engine, undefined)
    assert.equal(store.runContext, '')
  }
})

const skill: Skill = {
  id: 'diagnostics', name: 'systematic-debugging', owner: 'team', desc: 'Trace a regression',
  category: 'debugging', url: '', raw: 'https://example.invalid/SKILL.md', source: 'docs',
}

test('automatic skills are local, even after manually opening the upstream instructions', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('Upstream instructions'))
  const local = await loadSkillBody(skill)
  assert.ok(local)
  assert.doesNotMatch(local, /Upstream instructions/)
  assert.equal(request.mock.callCount(), 0)
  assert.equal(await fetchOriginalSkill(skill), 'Upstream instructions')
  assert.equal(await loadSkillBody(skill), local)
  assert.equal(request.mock.callCount(), 1)
})

test('context receipts report omissions and shortened sections without splitting a surrogate pair', async () => {
  const skills = Array.from({ length: 4 }, (_, i) => ({
    skill: { ...skill, id: String(i), name: 'playbook-' + i }, score: 4, why: ['diagnostics'], category: 'debugging',
  }))
  const input = {
    graph: 'Profile\n' + 'g'.repeat(8000),
    memories: [{ id: 'memo', kind: 'note' as const, text: '🧭'.repeat(8000) }],
    skills, bodies: Object.fromEntries(skills.map(({ skill }) => [skill.id, 's'.repeat(8000)])),
    workflow: await lookupWorkflow({}, 'Investigate latency', [], signal),
  }
  const { text, sections } = prepareContext(input)
  assert.equal(text, buildContext(input))
  assert.equal(text, Object.values(sections).map(section => section.text).join('\n\n'))
  assert.ok(text.length <= CONTEXT_LIMIT)
  assert.doesNotMatch(text, /[\uD800-\uDFFF]/u)
  assert.equal(sections.workflow?.text.length, sections.workflow?.originalLength)
  assert.ok(sections.workflow?.text.includes(input.workflow!.instructions))
  for (const key of ['graph', 'skills', 'memory'] as const) {
    const section = sections[key]!
    assert.ok(section.text.length < section.originalLength)
  }
  for (const { skill } of skills) assert.ok(sections.skills?.text.includes(skill.name))
  assert.deepEqual(prepareContext({}), { text: '', sections: {} })
  const flood = prepareContext({ memories: Array(7000).fill({ kind: 'note', text: 'x' }) })
  assert.ok(flood.text.length <= CONTEXT_LIMIT)
})

test('long project rules cannot hide prepared guidance from any harness agent', async () => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('AGENTS.md', 'X'.repeat(8000))
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false, receipt: false } },
    ws, emit() {}, approve: async () => 'no',
  })
  const criteria = [{ id: 'C1', text: 'Return a count', verify: 'Read count' }]
  const replies = [
    { title: 'Counter', features: [{ name: 'Counter' }] }, { criteria }, { approved: true, criteria },
    'Completed\nSTATUS: DONE',
    {
      scores: { product_depth: 7, functionality: 8, visual_design: 9, code_quality: 10 }, verdict: 'PASS',
      findings: [{ criterion: 'C1', status: 'PASS', detail: 'Read count' }], spec: [{ feature: 'Counter', status: 'present' }],
    },
  ]
  const systems: string[] = []
  engine.client.complete = async ({ system }) => {
    systems.push(system)
    const reply = replies.shift()
    return { text: typeof reply === 'string' ? reply : JSON.stringify(reply), usage: { in: 1, out: 1 } }
  }
  const { text } = prepareContext({ graph: 'g'.repeat(7000), workflow: await lookupWorkflow({}, 'Investigate latency', [], signal) })
  await engine.run({ prompt: 'Add a counter', strategy: 'harness', context: text })
  assert.equal(systems.length, 5)
  for (const system of systems) {
    assert.ok(system.includes('X'.repeat(6000)))
    assert.ok(!system.includes('X'.repeat(6001)))
    assert.ok(system.includes(text))
  }
})
