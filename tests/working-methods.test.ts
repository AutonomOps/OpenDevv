import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { CONTEXT_LIMIT, prepareContext } from '../packages/harness/src/context/context'
import { pickMethod } from '../packages/harness/src/context/methods'
import type { Turn } from '../packages/protocol/src/domain'
import { graphModel } from '../packages/renderer/src/app/graph'
import { inspector } from '../packages/renderer/src/app/inspector'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { EXAMPLES } from '../packages/renderer/src/store/constants'
import { METHODS, methodBrief } from '../packages/skills/src'

const picked = (text: string) => pickMethod(text)?.id

test('what the request asks for first decides its method', () => {
  const cases: Record<string, string[]> = {
    debug: [
      'Fix slow sign-in. We load /api/me twice.',
      'please fix the login form, it submits twice',
      'The checkout page crashes when the cart is empty',
      "Search doesn't work on Safari",
      'Can you find out why the totals are off by one?',
      'I get TypeError: Cannot read properties of undefined when I open settings',
      'Resolve the race in the queue. Add a test for it.',
    ],
    build: [
      'Add a retry when the call fails',
      'Add an error message when the upload crashes',
      'build me a pomodoro timer',
      'Make a snake game',
      'Could you please implement CSV export for the orders table?',
      'I want to add dark mode to the settings page',
      'I need a dashboard that shows failed jobs',
      'We need a page that lists overdue invoices',
      'Write a function that parses durations',
      ...EXAMPLES.map((e) => `${e.title}: ${e.desc}`),
      'A landing page for a bakery',
    ],
    phases: [
      'Build a full-stack booking app with payments and an admin area',
      'Create an online store from scratch',
      'Migrate the app from JavaScript to TypeScript',
      'Rewrite the backend in Go',
    ],
    undefined: [
      '', 'hi', 'yes, go ahead',
      'Change the main heading to “Ship the next release”. Keep the rest of the page intact.',
      'Fix the typo in the footer',
      'Add a comment above the loop',
      'Make the header blue',
      'Write tests for the cart',
      'Rename dist() to haversine_km() and fix the callers',
      'Refactor the report module into three functions',
      'How does the retry logic work when a call fails?',
      'What does this error mean?',
      'Rewrite this sentence so it is shorter',
      'Explain how to build a parser',
      'A page in the docs is out of date, which one is it?',
      'I need an explanation of the cache',
      'Corrige el error del formulario',
    ],
  }
  for (const [id, texts] of Object.entries(cases)) for (const text of texts) assert.equal(String(picked(text)), id, text)
})

test('the benchmark tasks get the method of their kind, or none', () => {
  const root = new URL('../tools/bench/tasks/', import.meta.url)
  const kinds: Record<string, string | undefined> = { feat: 'build', fix: 'debug', ref: undefined, test: undefined }
  let found = 0, wanted = 0
  for (const dir of readdirSync(root)) {
    const { prompt } = JSON.parse(readFileSync(new URL(dir + '/task.json', root), 'utf8'))
    const kind = kinds[dir.split('-')[0]], id = picked(prompt)
    assert.ok(id === undefined || id === kind, `${dir}: ${id}`)
    if (kind) wanted++
    if (kind && id) found++
  }
  assert.ok(wanted >= 20 && found >= wanted - 1, `${found} of ${wanted}`)
})

test('quoted code does not choose the method', () => {
  assert.equal(picked('Explain this\n```\n// fix the bug\nthrow new TypeError()\n```'), undefined)
  assert.equal(picked('Rename `fix broken` to `repair`'), undefined)
  assert.equal(picked('Add a parser.\n```\n// broken\n```'), 'build')
})

test('a pinned method applies to every request, and an unknown pin leaves the choice to OpenDevv', () => {
  const pinned = pickMethod('Make the header blue', 'phases')
  assert.deepEqual([pinned?.id, pinned?.pinned, pinned?.why], ['phases', true, ''])
  assert.equal(pickMethod('Make the header blue', 'gone'), undefined)
  assert.equal(pickMethod('Fix the crash', 'gone')?.id, 'debug')
})

test('every method is short enough to reach the agents whole beside full graph, skills and memory sections', () => {
  const skill = { id: 's', name: 'skill', owner: 'team', desc: '', category: 'debugging', url: '', raw: '', source: 'docs' }
  for (const method of METHODS) {
    const match = pickMethod('', method.id)!
    const { text, sections } = prepareContext({
      method: match, graph: 'g'.repeat(8000), memories: [{ id: 'm', kind: 'note', text: 'n'.repeat(8000) }],
      skills: [{ skill, score: 1, category: 'debugging', why: [] }], bodies: { s: 's'.repeat(8000) },
    })
    assert.ok(sections.method?.text.includes(methodBrief(method)), method.id)
    assert.ok(text.length <= CONTEXT_LIMIT)
  }
})

/** Runs the preparation for one request and returns its turn and the context handed to the agents. */
async function prepare(text: string, es: Record<string, unknown>) {
  const store = Object.assign(Object.create(OpenDevvStore.prototype), {
    es, ws: { id: 'w', kind: 'local' }, eui: { offsets: {} }, ui: { expanded: {} }, graphOn: () => false,
    push() {}, changed() {}, saveSessions() {}, runSettings: () => ({}),
  })
  let context = ''
  // The agents' run starts in the classic store; keep what it would get.
  const classic = Object.getPrototypeOf(OpenDevvStore.prototype)
  const startRun = classic.startRun
  classic.startRun = async () => { context = store.runContext }
  const session = { blocks: [], turns: [] as Turn[] }
  try {
    await store.startRun(session, text, { mode: 'ask', strategy: 'solo', cpId: 'cp' })
  } finally {
    classic.startRun = startRun
  }
  return { store, session, context, turn: session.turns[0] }
}

test('the picked method reaches the agents and shows as a step with its stages', async () => {
  const { store, session, context, turn } = await prepare('Fix the crash on save', { methods: true })
  assert.match(context, /^## Working method: Systematic debugging\n/)
  assert.ok(context.includes('1. Reproduce: '))
  assert.equal(turn.steps.method?.sub, 'Systematic debugging')
  const node = graphModel(store, session).nodes.find((n: any) => n.id === 'method')
  assert.equal(node.title, 'Method picked')
  const card = inspector(store, session, graphModel(store, session), node.key) as any
  assert.deepEqual([card.methodName, card.methodWhy, card.methodBasis], ['Systematic debugging', 'Matched · fix', 'Superpowers'])
  assert.equal(card.omitted, false)
})

test('a small edit and a switched-off picker leave the request without a method step', async () => {
  for (const [text, es] of [['Make the header blue', { methods: true }], ['Fix the crash on save', { methods: false, method: 'debug' }]] as const) {
    const { context, turn } = await prepare(text, es)
    assert.equal(context, '', text)
    assert.equal(turn.method, undefined)
    assert.equal(turn.steps.method, undefined)
  }
})
