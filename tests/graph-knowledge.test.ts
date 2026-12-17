import assert from 'node:assert/strict'
import test from 'node:test'
import { CodeGraph } from '../packages/graph/src/indexer'
import { ensureKnowledge, knowledgeOf, staleDocs } from '../packages/graph/src/knowledge'
import { setKvBackend } from '../packages/workspaces/src/kv'

const path = 'profile.ts'
const before = 'export function profile() {\n  // WHY: fetch only once\n  return 1\n}'
const after = before.replace('fetch only once', 'share the profile')

test('removed files leave the knowledge cache immediately and return only with current text', async t => {
  const writes: string[] = []
  setKvBackend({ async get() {}, async set(key) { writes.push(key) } })
  t.after(() => setKvBackend(null))
  const files = new Map([[path, before], ['other.ts', 'export const keep = true']])
  const graph = new CodeGraph('site', 'Site', 'local')
  const ws = {
    id: 'site', name: 'Site', kind: 'local',
    list: () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
    has: (key: string) => files.has(key),
    async read(key: string) {
      const text = files.get(key)
      if (text === undefined) throw new Error('Missing file')
      return text
    },
  }
  await graph.index(ws)
  const initial = await ensureKnowledge(graph, ws.read)
  assert.equal(initial.texts.get(path), before)
  assert.equal(initial.rationale[0].text, 'fetch only once')
  assert.equal(knowledgeOf(graph), initial)

  files.delete(path)
  await graph.refresh(ws, [path])
  assert.equal(knowledgeOf(graph), null)
  const missing = await ensureKnowledge(graph, ws.read)
  assert.equal(missing.texts.has(path), false)
  assert.deepEqual(missing.rationale, [])
  assert.equal(missing.texts.get('other.ts'), 'export const keep = true')

  files.set(path, after)
  await graph.refresh(ws, [path])
  const restored = await ensureKnowledge(graph, ws.read)
  assert.equal(restored.version, graph.version)
  assert.equal(restored.texts.get(path), after)
  assert.equal(restored.rationale[0].text, 'share the profile')
  assert.equal(knowledgeOf(graph), restored)
  assert.deepEqual(Object.fromEntries(files), { [path]: after, 'other.ts': 'export const keep = true' })
  assert.deepEqual(writes, ['graph:site'])
})

test('Markdown references follow the current document across a denied read and recovery', async t => {
  const writes: string[] = []
  setKvBackend({ async get() {}, async set(key) { writes.push(key) } })
  t.after(() => setKvBackend(null))
  const graph = new CodeGraph('docs', 'Docs', 'local')
  const files = new Map([[path, before], ['guide.md', '# Login\nCall `profile` once.']])
  const ws = {
    id: 'docs', name: 'Docs', kind: 'local',
    list: () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
    has: (key: string) => files.has(key),
    async read(key: string) { return files.get(key)! },
  }
  await graph.index(ws)
  let deniedVersion: number | undefined
  for (const title of ['Login', null, 'Account']) {
    if (title) files.set('guide.md', '# ' + title + '\nCall `profile` once.')
    if (!title) {
      graph.rebuild()
      deniedVersion = graph.version
    }
    const knowledge = await ensureKnowledge(graph, async key => {
      if (key === 'guide.md' && !title) throw new Error('Read denied')
      return ws.read(key)
    })
    assert.equal(knowledge.partial, !title)
    assert.equal(knowledgeOf(graph), knowledge)
    if (deniedVersion !== undefined) assert.equal(knowledge.version, deniedVersion)
    const hits = staleDocs(graph, knowledge, [], [path])
    assert.deepEqual(knowledge.sections.map(s => s.title), title ? [title] : [])
    assert.deepEqual(hits.map(h => [h.section.file, h.hits[0].line]), title ? [['guide.md', 2]] : [])
    assert.deepEqual(staleDocs(graph, knowledge, [], [path], ['guide.md']), [])
    assert.equal(files.get(path), before)
  }
  const cached = await ensureKnowledge(graph, async () => assert.fail('Expected a complete cache hit'))
  assert.deepEqual(cached.sections.map(s => s.title), ['Account'])
  assert.deepEqual(writes, ['graph:docs'])
})

for (const staleFirst of [true, false]) {
  test('a superseded knowledge read cannot replace a ' + (staleFirst ? 'pending' : 'completed') + ' rebuild', async () => {
    const graph = new CodeGraph('site', 'Site', 'local')
    graph.files = [{ path: 'notes.md', size: 8 }]
    graph.rebuild()
    const oldRead = Promise.withResolvers<string>()
    const newRead = Promise.withResolvers<string>()
    const older = ensureKnowledge(graph, () => oldRead.promise)
    graph.rebuild()
    const newer = ensureKnowledge(graph, () => newRead.promise)
    assert.notEqual(older, newer)
    const finishOld = async () => {
      oldRead.resolve('# Before')
      await assert.rejects(older, /Graph changed/)
    }
    if (staleFirst) {
      await finishOld()
      assert.equal(knowledgeOf(graph), null)
      assert.equal(ensureKnowledge(graph, async () => 'unexpected read'), newer)
    }
    newRead.resolve('# Latest')
    const current = await newer
    if (!staleFirst) await finishOld()
    assert.equal(knowledgeOf(graph), current)
    assert.equal(current.version, graph.version)
    assert.deepEqual(current.sections.map(section => section.title), ['Latest'])
    assert.equal(current.texts.get('notes.md'), '# Latest')
    assert.deepEqual(graph.files, [{ path: 'notes.md', size: 8 }])
  })
}
