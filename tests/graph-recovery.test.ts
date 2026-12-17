import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { context, detectChanges, impact, query, trace } from '../packages/graph/src/api'
import { CodeGraph } from '../packages/graph/src/indexer'
import { setKvBackend } from '../packages/workspaces/src/kv'

// Exercise the real parser, resolver and search indexes. Only the workspace
// reader and cache are local fixtures. Denial leaves the file listed on disk.
function fixture(t: TestContext, files: Record<string, string>) {
  const cache = new Map<string, unknown>()
  const writes: string[] = []
  const denied = new Set<string>()
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) {
      if (denied.has(path)) throw new Error('Read permission revoked')
      return files[path]
    },
  }
  setKvBackend({
    async get(key) { return cache.get(key) },
    async set(key, value) { writes.push(key); cache.set(key, structuredClone(value)) },
  })
  t.after(() => setKvBackend(null))
  return { graph, ws, denied, writes }
}

test('an aborted index reports a cancellation without publishing a cache and can restart', async t => {
  const { graph, ws, writes } = fixture(t, { 'login.ts': 'export function signIn() {}' })
  const events: string[] = []
  const detach = graph.on(e => { if (e.type !== 'progress') events.push(e.type) })
  await assert.rejects(graph.index(ws, AbortSignal.abort()), { name: 'AbortError', message: 'Indexing cancelled' })
  assert.equal(graph.status, 'cancelled')
  assert.equal(graph.progress.phase, 'cancelled')
  assert.equal(graph.error, '')
  assert.deepEqual(writes, [])
  assert.equal(graph.version, 0)

  await graph.index(ws)
  detach()
  assert.equal(graph.status, 'ready')
  assert.equal(graph.progress.phase, 'done')
  assert.equal(graph.error, '')
  assert.equal(graph.version, 1)
  assert.deepEqual(events, ['cancelled', 'ready'])
  assert.deepEqual(writes, ['graph:session'])
  assert.ok(graph.node('login.ts#signIn'))
})

test('a partial index discards stale language facts and recovers only readable symbols', async t => {
  const files = {
    'view.js': 'export function render() {}',
    'view.ts': 'export function render() {}',
    'view.py': 'def render(): return 1',
    'view.kt': 'fun render() = 1',
    'view.go': 'package account\nfunc Render() {}',
    'view.rs': 'pub fn render() {}',
    'view.rb': 'def render\n 1\nend',
    'stable.ts': 'export function unchanged() {}',
  }
  const paths = Object.keys(files).filter(path => path !== 'stable.ts')
  const { graph, ws, denied, writes } = fixture(t, files)
  const ids = paths.map(path => path + (path === 'view.go' ? '#Render' : '#render'))
  await graph.index(ws)
  for (const id of ids) assert.equal(graph.node(id)?.kind, 'Function', id)

  // A cache hit cannot substitute for permission to read the source.
  for (const path of paths) denied.add(path)
  await graph.index(ws)
  assert.equal(graph.stats.cached, 1)
  assert.equal(graph.stats.symbols, 1)
  assert.ok(graph.node('stable.ts#unchanged'))
  for (const path of paths) {
    assert.equal(graph.node(path)?.kind, 'File')
    assert.equal(graph.facts.has(path), false)
  }
  for (const id of ids) assert.equal(graph.node(id), undefined)
  denied.clear()
  await graph.index(ws)
  assert.equal(graph.stats.parsed, paths.length)
  for (const id of ids) assert.equal(graph.node(id)?.kind, 'Function', id)
  assert.deepEqual(writes, ['graph:session', 'graph:session', 'graph:session'])
})

const project = {
  'profile.ts': 'export class Account {}\nexport function loadProfile() { return 1 }',
  'login.ts': "import { loadProfile as read, Account } from './profile'\nexport class Member extends Account {}\nexport function signIn() { return read() }",
  'server.ts': "import { signIn } from './login'\nexport function openSession() { return signIn() }\napp.get('/profile', openSession)",
  'login.test.ts': "import { signIn } from './login'\ntest('login', () => signIn())",
}
const profile = 'profile.ts#loadProfile'
const login = 'login.ts#signIn'
const handler = 'server.ts#openSession'

test('refresh rebuilds import, call, test and inheritance edges after permission changes', async t => {
  const { graph, ws, denied, writes } = fixture(t, project)
  const expected = [
    ['login.ts', 'IMPORTS', 'profile.ts'],
    [login, 'CALLS', profile],
    ['login.ts#Member', 'EXTENDS', 'profile.ts#Account'],
    ['login.test.ts', 'TESTS', 'login.ts'],
  ]
  function verifyLinks() {
    assert.equal(graph.facts.get('login.test.ts')?.isTest, true)
    assert.equal(graph.facts.get('login.ts')?.isTest, false)
    for (const [from, type, to] of expected) {
      const [edge] = graph.outgoing(from, [type])
      assert.equal(edge.to, to)
      assert.ok(edge.confidence >= 0.9 && edge.confidence <= 1)
      assert.ok(edge.reason)
      assert.ok(graph.incoming(to, [type]).includes(edge))
    }
  }
  await graph.index(ws)
  verifyLinks()
  denied.add('login.ts')
  denied.add('login.test.ts')
  const paths = [...denied]
  await graph.refresh(ws, paths)
  for (const [from, type] of expected) assert.deepEqual(graph.outgoing(from, [type]), [])
  assert.ok(graph.node(profile))
  denied.clear()
  await graph.refresh(ws, paths)
  verifyLinks()
  assert.deepEqual(writes, ['graph:session'])
})

test('call paths, affected tests and changes track the current implementation only', async t => {
  const { graph, ws, denied, writes } = fixture(t, project)
  const before = project['profile.ts']
  const change = { path: 'profile.ts', status: 'modified', before, after: before.replace('1', '2') }
  const path = () => trace(graph, { from: handler, to: profile }).data.path
  function verifyImpact() {
    assert.deepEqual(path(), [handler, login, profile])
    assert.deepEqual(trace(graph, { from: profile, to: handler }).data.path, [])
    const report = impact(graph, { target: profile }).data
    assert.deepEqual(report.byDepth[0], { depth: 1, ids: [login] })
    assert.ok(report.byDepth[1].ids.includes(handler))
    assert.deepEqual(report.tests, ['login.test.ts'])
    const result = detectChanges(graph, { changes: [change] }).data
    assert.deepEqual(result.changed.map(c => [c.id, c.how]), [[profile, 'modified']])
    assert.deepEqual(result.impact?.tests, report.tests)
  }
  await graph.index(ws)
  verifyImpact()
  denied.add('profile.ts')
  await graph.refresh(ws, ['profile.ts'])
  assert.deepEqual(path(), [])
  assert.deepEqual(impact(graph, { target: profile }).data.files, [])
  assert.equal(detectChanges(graph, { changes: [change] }).data.impact, null)
  denied.clear()
  await graph.refresh(ws, ['profile.ts'])
  verifyImpact()
  assert.deepEqual(writes, ['graph:session'])
})

test('search, citations and cluster membership recover after an empty repository', async t => {
  const files: Record<string, string> = { ...project }
  const { graph, ws, writes } = fixture(t, files)
  function verifyResults() {
    const result = query(graph, { query: 'loadProfile', limit: 2 }).data
    const first = result.symbols[0]
    assert.equal(first.id, profile)
    assert.ok(first.score > result.symbols[1].score)
    assert.match(first.why, /loadProfile/)
    assert.equal(first.file, 'profile.ts')
    assert.equal(first.line, 2)
    assert.match(context(graph, { name: first.id }).text, /profile\.ts:2/)
    const community = graph.communities.find(c => c.members.includes(profile))
    assert.ok(community)
    assert.ok(community.files.includes('profile.ts'))
    assert.equal(graph.node(profile)?.community, community.id)
    assert.ok(community.members.every(id => graph.node(id)))
  }
  await graph.index(ws)
  verifyResults()
  for (const path of Object.keys(files)) delete files[path]
  await graph.index(ws)
  assert.deepEqual(query(graph, { query: 'loadProfile' }).data.symbols, [])
  assert.equal(context(graph, { name: profile }).data.node, null)
  assert.deepEqual(graph.communities, [])
  Object.assign(files, project)
  await graph.index(ws)
  verifyResults()
  assert.deepEqual(writes, ['graph:session', 'graph:session', 'graph:session'])
})
