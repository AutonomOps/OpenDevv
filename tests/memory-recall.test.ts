import assert from 'node:assert/strict'
import test from 'node:test'
import { Memory, retain } from '../packages/harness/src/context/memory'
import { bm25, memoryTokens, rankMemories, stem } from '../packages/harness/src/context/recall'
import { tokens } from '../packages/harness/src/context/skills'

// An in-memory localStorage that records which keys were written.
function storage(t: { after(fn: () => void): void }, seed: Record<string, unknown> = {}) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete (globalThis as any).localStorage
  })
  const values = new Map(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)]))
  const writes: string[] = []
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { writes.push(key); values.set(key, value) } },
  })
  return { values, writes, read: (key: string) => JSON.parse(values.get(key) || 'null') }
}

const row = (id: string, kind: string, text: string, at: number, extra: Record<string, unknown> = {}) =>
  ({ id, kind, text, at, uses: 0, source: 'you', ...extra })

test('stemming joins word forms and keeps a stop list separate from skill matching', () => {
  for (const group of [['test', 'tests', 'testing', 'tested'], ['cache', 'caches', 'caching'], ['trace', 'traces', 'traced', 'tracing']])
    assert.equal(new Set(group.map(stem)).size, 1, group.join(' '))
  assert.deepEqual(['running', 'fixes', 'studies', 'status', 'class', 'analysis', 'v2'].map(stem), ['run', 'fix', 'study', 'status', 'class', 'analysis', 'v2'])
  assert.deepEqual(memoryTokens('Fix the failing tests in src/app.ts'), ['fix', 'fail', 'test', 'src', 'app', 'ts'])
  // Task words the skill matcher ignores still count for memory.
  assert.deepEqual(memoryTokens('build the landing page'), ['build', 'land', 'page'])
  assert.deepEqual(tokens('build the landing page'), ['landing'])
})

test('BM25 favours rare words and saturates repeated ones', () => {
  const docs = [['auth', 'token'], ['auth', 'style'], ['auth', 'layout'], ['token', 'token', 'token']]
  const [a, b, , d] = bm25(['token', 'auth'], docs)
  assert.ok(a > b, 'two matching words beat one')
  const rare = bm25(['token'], docs)[0]
  const common = bm25(['auth'], docs)[0]
  assert.ok(rare > common, 'a word in two notes outweighs one in three')
  assert.ok(d < 3 * bm25(['token'], docs)[0], 'three repeats count for less than three matches')
  assert.deepEqual(bm25(['missing'], docs), [0, 0, 0, 0])
  assert.deepEqual(bm25([], []), [])
})

test('recall ranks by kind and review state, newest first on ties', () => {
  const items = [
    row('file', 'file', 'src/auth.ts changed for "auth tokens"', 5, { source: 'run', suggested: true }),
    row('conv', 'convention', 'Auth tokens live in httpOnly cookies', 1),
    row('old', 'note', 'Rotate auth tokens daily', 2),
    row('new', 'note', 'Rotate auth tokens daily please', 3),
    row('suggested', 'note', 'Rotate auth tokens daily now', 4, { source: 'run', suggested: true }),
    row('stack', 'convention', 'Stack: React and Vite', 0),
    row('unrelated', 'note', 'Colours come from CSS variables', 9),
  ]
  const ids = rankMemories(items, 'How are auth tokens stored?', 10).map(m => m.id)
  assert.equal(ids[0], 'conv', 'a matching convention leads')
  assert.ok(ids.indexOf('new') < ids.indexOf('suggested'), 'a kept note beats the same text still suggested')
  assert.ok(ids.indexOf('suggested') < ids.indexOf('file') || ids.indexOf('file') === -1)
  assert.equal(ids.at(-1), 'stack', 'a convention without a shared word still comes along, last')
  assert.ok(!ids.includes('unrelated'), 'a note without a shared word stays out')
  assert.deepEqual(rankMemories(items, 'rotate auth tokens daily', 2).map(m => m.id), ['new', 'old'])
})

test('learned rows wait as suggestions until kept, edited or dismissed', t => {
  const { read } = storage(t)
  const mem = new Memory('review')
  const learned = mem.learn({ brief: { title: 'Counter', goal: 'Count clicks', stack: 'vanilla JS' }, files: ['app.js'], verdict: 'PASS', prompt: 'x' })
  assert.equal(learned.length, 4)
  assert.ok(learned.every((m: any) => m.suggested === true && m.source === 'run'))
  const note = mem.add('note', 'Use CSS variables')
  assert.equal(note.suggested, undefined, 'your own rows have no review state')

  const stack = learned.find((m: any) => m.kind === 'convention')
  assert.equal(mem.keep(stack.id), stack)
  assert.equal(stack.suggested, false)
  assert.equal(mem.keep(stack.id), null, 'keeping twice changes nothing')

  const goal = learned.find((m: any) => m.kind === 'goal')
  const at = goal.at
  assert.equal(mem.update(goal.id, '  Counter:   count every click  '), goal)
  assert.deepEqual([goal.text, goal.suggested, goal.at, goal.kind], ['Counter: count every click', false, at, 'goal'])
  assert.equal(mem.update(goal.id, '   '), null, 'empty text leaves the row alone')
  assert.equal(goal.text, 'Counter: count every click')
  mem.update(goal.id, 'Use css variables', 'decision')
  assert.equal(mem.items.filter((m: any) => m.text.toLowerCase() === 'use css variables').length, 1, 'a duplicate folds into the edited row')
  assert.equal(goal.kind, 'decision')

  const files = learned.find((m: any) => m.kind === 'file')
  mem.dismiss(files.id)
  assert.ok(!mem.items.some((m: any) => m.id === files.id))
  assert.deepEqual(read('opendevv.memory.review').map((m: any) => m.id), mem.items.map((m: any) => m.id))
  // Writing a suggestion's text yourself keeps it.
  const outcome = learned.find((m: any) => m.kind === 'outcome')
  mem.add('outcome', outcome.text)
  assert.equal(outcome.suggested, false)
})

test('eviction drops suggested file rows before older notes', t => {
  const notes = Array.from({ length: 120 }, (_, i) => row('n' + i, 'note', 'note ' + i, i + 1))
  const files = Array.from({ length: 100 }, (_, i) => row('f' + i, 'file', 'files ' + i, 1000 + i, { source: 'run', suggested: true }))
  storage(t, { 'opendevv.memory.full': [...files, ...notes] })
  const mem = new Memory('full')
  assert.equal(mem.items.length, 220, 'loading does not evict')
  mem.add('note', 'one more note')
  assert.equal(mem.items.length, 200)
  const ids = new Set(mem.items.map((m: any) => m.id))
  assert.ok(notes.every(n => ids.has(n.id)), 'every note stays')
  assert.ok(!ids.has('f0') && !ids.has('f20') && ids.has('f21') && ids.has('f99'), 'the oldest suggested file rows go first')
  assert.deepEqual(mem.items.map((m: any) => m.at), [...mem.items.map((m: any) => m.at)].sort((a, b) => b - a), 'newest first')

  // Tiers: kept protected rows outlast kept goals and suggested protected rows, which outlast suggested goals and
  // kept file rows (newest first within a tier); suggested file rows go first.
  const mixed = [
    row('fileSuggested', 'file', 'a', 9, { suggested: true }), row('fileKept', 'file', 'b', 8, { suggested: false }),
    row('goalSuggested', 'goal', 'c', 7, { suggested: true }), row('goal', 'goal', 'd', 1),
    row('decisionSuggested', 'decision', 'e', 6, { suggested: true }), row('decision', 'decision', 'f', 0),
  ]
  const order = (cap: number) => retain(mixed, cap).map(m => m.id).sort()
  assert.deepEqual(order(2), ['decision', 'decisionSuggested'].sort())
  assert.deepEqual(order(3), ['decision', 'decisionSuggested', 'goal'].sort())
  assert.deepEqual(order(4), ['decision', 'decisionSuggested', 'fileKept', 'goal'].sort())
  assert.deepEqual(order(5), ['decision', 'decisionSuggested', 'fileKept', 'goal', 'goalSuggested'].sort())
})

test('stored rows migrate once: learned rows become suggestions, your rows keep their shape', t => {
  const mine = row('u1', 'note', 'Keep it simple', 3)
  const kept = row('k1', 'convention', 'Stack: Vite', 2, { source: 'run', suggested: false })
  const legacy = { id: 'r1', kind: 'file', text: 'app.js changed', at: 1, source: 'run' }
  const { read, writes } = storage(t, { 'opendevv.memory.old': [mine, kept, legacy], 'opendevv.memory.clean': [mine] })

  const migrated = new Memory('old')
  assert.deepEqual(migrated.items.find((m: any) => m.id === 'r1'), { ...legacy, uses: 0, suggested: true })
  assert.deepEqual(migrated.items.find((m: any) => m.id === 'u1'), mine)
  assert.deepEqual(migrated.items.find((m: any) => m.id === 'k1'), kept)
  assert.deepEqual(writes, ['opendevv.memory.old'])
  assert.equal(read('opendevv.memory.old').find((m: any) => m.id === 'r1').suggested, true)

  // A second load finds nothing to migrate and writes nothing.
  new Memory('old')
  new Memory('clean')
  assert.deepEqual(writes, ['opendevv.memory.old'])
})

test('singular and plural share a stem, and common window sizes get their usual labels', async () => {
  const { stem } = await import('../packages/harness/src/context/recall')
  const { windowLabel } = await import('../packages/renderer/src/app/views/contextMeter')
  for (const [a, b] of [['settings', 'setting'], ['strings', 'string'], ['tests', 'test'], ['fixes', 'fix'], ['caches', 'cache']])
    assert.equal(stem(a), stem(b), `${a} / ${b}`)
  assert.equal(stem('class'), 'class')
  assert.deepEqual([128000, 131072, 256000, 200000, 65536, 64000, 8192, 1048576].map(windowLabel), ['128k', '128k', '256k', '200k', '64k', '64k', '8k', '1M'])
})
