import assert from 'node:assert/strict'
import test from 'node:test'
import { Memory } from '../packages/harness/src/context/memory'
import type { Turn } from '../packages/protocol/src/domain'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { memorySection } from '../packages/renderer/src/app/views/memory'
import { RecallHits, activeMemoryFilter, filterMemories, memoryFilterChips, recallBadge } from '../packages/renderer/src/app/views/memoryModel'

// An in-memory localStorage, restored after the test.
function storage(t: { after(fn: () => void): void }) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete (globalThis as any).localStorage
  })
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } },
  })
}

const row = (id: string, kind: string, text: string) => ({ id, kind, text, at: 1, uses: 0, source: 'you' })
const rows = [
  row('g', 'goal', 'Counter: count clicks'),
  row('c', 'convention', 'Stack: React'),
  row('n1', 'note', 'Use CSS variables'),
  row('n2', 'note', 'Keep modules small'),
  row('l', 'lesson', 'npm test failed: missing import, fixed by adding it'),
]

test('filter chips: All, each kind in use in the order memory defines them, then Recalled once this session recalled a row', () => {
  const none = new RecallHits().of('s1')
  assert.deepEqual(memoryFilterChips(rows, none), [
    { id: 'all', label: 'All', count: 5 },
    { id: 'goal', label: 'Goal', count: 1 },
    { id: 'convention', label: 'Convention', count: 1 },
    { id: 'note', label: 'Note', count: 2 },
    { id: 'lesson', label: 'Lesson', count: 1 },
  ])
  const hits = new RecallHits()
  // A recalled row that was deleted since counts for nothing.
  hits.record('s1', ['n1', 'c', 'deleted'])
  assert.deepEqual(memoryFilterChips(rows, hits.of('s1')).at(-1), { id: 'recalled', label: 'Recalled', count: 2 })
  assert.deepEqual(memoryFilterChips([], none), [{ id: 'all', label: 'All', count: 0 }])
})

test('a filter shows one kind or the recalled rows, and falls back to All once its chip is gone', () => {
  const hits = new RecallHits()
  hits.record('s1', ['n2', 'l'])
  const ids = (filter: string) => filterMemories(rows, filter, hits.of('s1')).map(m => m.id)
  assert.deepEqual(ids('all'), ['g', 'c', 'n1', 'n2', 'l'])
  assert.deepEqual(ids('note'), ['n1', 'n2'])
  assert.deepEqual(ids('recalled'), ['n2', 'l'])
  assert.deepEqual(ids('decision'), [])
  const chips = memoryFilterChips(rows, hits.of('s1'))
  assert.equal(activeMemoryFilter('note', chips), 'note')
  assert.equal(activeMemoryFilter('recalled', chips), 'recalled')
  assert.equal(activeMemoryFilter('decision', chips), 'all', 'no decision rows, so no chip')
  assert.equal(activeMemoryFilter('recalled', memoryFilterChips(rows, hits.of('s2'))), 'all', 'another session recalled nothing')
  assert.equal(activeMemoryFilter(undefined, chips), 'all')
})

test('recall hits count requests per session', () => {
  const hits = new RecallHits()
  // An id listed twice for one request counts once.
  hits.record('s1', ['a', 'b', 'a'], 1000)
  hits.record('s1', ['a'], 2000)
  hits.record('s2', ['b'], 3000)
  hits.record('s3', [], 4000)
  assert.deepEqual([...hits.of('s1')], [['a', { count: 2, at: 2000 }], ['b', { count: 1, at: 1000 }]])
  assert.deepEqual([...hits.of('s2')], [['b', { count: 1, at: 3000 }]])
  assert.equal(hits.of('s3').size, 0)
  assert.equal(hits.of(undefined).size, 0)
})

test('the recall marker says how often this session recalled the row, and when', () => {
  const clock = (at: number) => 't' + at
  assert.equal(recallBadge(undefined, clock), null)
  assert.deepEqual(recallBadge({ count: 1, at: 5 }, clock), { label: 'Recalled this session', title: 'Recalled for a request in this session at t5' })
  assert.deepEqual(recallBadge({ count: 3, at: 9 }, clock), { label: 'Recalled 3× this session', title: 'Recalled for 3 requests in this session, last at t9' })
})

test('a request marks the memories it recalled for its own session only', async t => {
  storage(t)
  const mem = new Memory('auth')
  const convention = mem.add('convention', 'Auth tokens live in httpOnly cookies')
  mem.add('note', 'Colours come from CSS variables')
  const store = Object.assign(Object.create(OpenDevvStore.prototype), {
    es: { memory: true, workflow: true }, ws: { id: 'auth' }, _mem: mem, eui: {}, graphOn: () => false,
    preview: { checks: 0, engineLoadAt: 0, logs: [] }, refreshPreview: async () => {},
    push() {}, changed() {}, saveSessions() {},
  })
  const session = { id: 's1', blocks: [], turns: [] as Turn[] }
  // The workflow lookup waits; stopping there ends the request before any agent or model.
  const run = store.startRun(session, 'How are auth tokens stored?', { mode: 'ask', strategy: 'solo', cpId: 'cp' })
  store.stop()
  await run
  assert.deepEqual(session.turns[0].memories.map(m => m.id), [convention.id])
  assert.deepEqual([...store.recallHits.of('s1')].map(([id, hit]: any) => [id, hit.count]), [[convention.id, 1]])
  assert.equal(store.recallHits.of('s2').size, 0)
  assert.equal(convention.uses, 1, 'the lifetime count still grows')
})

test('the Memory page filters by kind, marks recalled rows and keeps a new note in view', t => {
  storage(t)
  const mem = new Memory('page')
  const goal = mem.add('goal', 'Counter: count clicks')
  const note = mem.add('note', 'Use CSS variables')
  const recallHits = new RecallHits()
  recallHits.record('s1', [goal.id], 0)
  const e: any = { memDraft: '', memEditId: '', memEditText: '' }
  const st: any = { mem, eui: e, recallHits, settings: {}, changed() {} }
  const view = (session = { id: 's1' }) => {
    const out: Record<string, any> = {}
    memorySection({ st, s: session, e, v: {}, out, page: 'memory', dark: false, R: null })
    return out
  }
  let out = view()
  assert.deepEqual(out.memChips.map((c: any) => [c.key, c.count, c.on]), [['all', '2', true], ['goal', '1', false], ['note', '1', false], ['recalled', '1', false]])
  assert.deepEqual(out.memItems.map((m: any) => [m.key, m.recalled]), [[note.id, false], [goal.id, true]])
  assert.equal(out.memItems[1].recallLabel, 'Recalled this session')

  out.memChips.find((c: any) => c.key === 'recalled').onClick()
  out = view()
  assert.deepEqual(out.memItems.map((m: any) => m.key), [goal.id])
  assert.equal(out.memChips.find((c: any) => c.on).key, 'recalled')
  // A new session has recalled nothing: no marks, no Recalled chip, and the list shows every row again.
  out = view({ id: 's2' })
  assert.deepEqual(out.memItems.map((m: any) => [m.key, m.recalled]), [[note.id, false], [goal.id, false]])
  assert.equal(out.memChips.some((c: any) => c.key === 'recalled'), false)
  assert.equal(e.memFilter, 'all')

  out.memChips.find((c: any) => c.key === 'goal').onClick()
  out = view()
  assert.deepEqual(out.memItems.map((m: any) => m.key), [goal.id])
  // A note added while Goal is chosen would be hidden, so the filter returns to All.
  e.memDraft = 'Prefer small modules'
  out.onMemAdd()
  out = view()
  assert.equal(e.memFilter, 'all')
  assert.equal(out.memItems.length, 3)
  assert.equal(out.memHasChips, true)
  mem.clear()
  assert.equal(view().memHasChips, false, 'no chips without rows')
})
