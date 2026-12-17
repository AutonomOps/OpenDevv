import assert from 'node:assert/strict'
import test from 'node:test'
import { dashboardWorkspaces, loadDashboard, parseRepo } from '../packages/extras/src/review/dashboard'

const repo = 'team/project'
const pull = { number: 8, title: 'Fix sign in', head: { sha: 'a'.repeat(40) }, base: { sha: 'b'.repeat(40) }, state: 'open' }
const file = { filename: 'login.ts', additions: 3, deletions: 2 }
const review = { user: { login: 'sam' }, state: 'APPROVED' }
const next = { headers: { link: '<https://other.example/page/2>; rel="next"' } }

test('dashboard pagination keeps credentials on the original API and scores all detail pages', async t => {
  const calls: URL[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    calls.push(url)
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fixture')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    const second = url.searchParams.get('page') === '2'
    if (url.pathname.endsWith('/pulls/8')) return Response.json({ ...pull, changed_files: 2 })
    if (url.pathname.endsWith('/pulls')) return Response.json([pull], next)
    if (url.pathname.endsWith('/status')) return Response.json({ total_count: 1, state: 'success' })
    if (url.pathname.endsWith('/reviews')) return second
      ? Response.json([{ ...review, state: 'CHANGES_REQUESTED' }, { ...review, state: 'PENDING' }]) : Response.json([review], next)
    return second ? Response.json([{ ...file, filename: 'login.test.ts' }]) : Response.json([file], next)
  })
  const result = await loadDashboard(repo, 'fixture', 10, 3)
  assert.equal(result.page, 3)
  assert.equal(result.hasNext, true)
  assert.equal(calls[0].searchParams.get('page'), '3')
  assert.equal(calls.length, 7)
  assert.ok(calls.every(url => url.origin === 'https://api.github.com' && url.pathname.startsWith('/repos/team/project/')))
  const [row] = result.rows
  assert.deepEqual(row.files, ['login.ts', 'login.test.ts'])
  assert.deepEqual([row.additions, row.deletions, row.approved, row.changesRequested], [6, 4, 0, 1])
  assert.deepEqual(row.unavailable, [])
  assert.equal(row.testsTouched, true)
  assert.ok(row.risk !== null)
})

test('dashboard excludes incomplete signals from rankings and can reload after a failure', async t => {
  let broken = true
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/pulls/8')) return Response.json({ ...pull, changed_files: 1 })
    if (url.includes('/pulls?')) return Response.json([pull])
    if (url.endsWith('/status')) return Response.json(broken ? {} : { total_count: 0 })
    if (url.includes('/reviews?')) return Response.json(broken ? [{}] : [])
    if (broken && url.includes('page=2')) return new Response(null, { status: 503 })
    return Response.json([file], broken ? next : {})
  })
  const incomplete = await loadDashboard(repo, '')
  assert.deepEqual(incomplete.rows[0].unavailable, ['files', 'reviews', 'CI'])
  assert.deepEqual(incomplete.rows[0].files, [])
  assert.equal(incomplete.rows[0].risk, null)
  assert.equal(incomplete.rows[0].riskLabel, 'unknown')
  assert.deepEqual(incomplete.order, [])
  broken = false
  const restored = await loadDashboard(repo, '')
  assert.deepEqual(restored.order, [8])
  assert.deepEqual(restored.rows[0].unavailable, [])
})

test('invalid dashboard references or page numbers never trigger a request', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network'))
  for (const source of ['team/..', 'https://othergithub.com/team/project', '../project']) {
    assert.equal(parseRepo(source), null)
    await assert.rejects(loadDashboard(source, ''), /Enter a repository/)
  }
  for (const page of [0, -1, 2.5, Infinity]) await assert.rejects(loadDashboard(repo, '', 12, page), /Invalid/)
  assert.equal(network.mock.callCount(), 0)
})

test('dashboard rejects ambiguous rows before requesting details', async t => {
  let listing: unknown
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json(listing))
  const invalid = [[pull, pull], [{ ...pull, title: {} }], [{ ...pull, user: {} }], [{ ...pull, head: { sha: [pull.head.sha] } }]]
  for (listing of invalid) await assert.rejects(loadDashboard(repo, ''), /incomplete pull request list/)
  assert.equal(network.mock.callCount(), invalid.length)
})

test('a changing file list and exhausted quota cannot produce a low score', async t => {
  let exhausted = false
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/pulls/8')) return Response.json({ ...pull, changed_files: 1 })
    if (url.includes('/pulls?')) return Response.json([pull], { headers: { 'x-ratelimit-remaining': '5' } })
    if (exhausted) return Response.json({}, { status: 403, headers: { 'x-ratelimit-remaining': '0' } })
    if (url.endsWith('/status')) return Response.json({ total_count: 0 })
    if (url.includes('/reviews?')) return Response.json([])
    return Response.json([file], url.includes('&page=2') ? {} : next)
  })
  const duplicate = await loadDashboard(repo, '')
  assert.deepEqual(duplicate.rows[0].unavailable, ['files'])
  assert.equal(duplicate.rows[0].risk, null)
  exhausted = true
  const limited = await loadDashboard(repo, '')
  assert.equal(limited.rateLeft, '0')
  assert.equal(limited.rows[0].risk, null)
})

test('a change during pagination invalidates even unique files and a successful status', async t => {
  const stable = { ...pull, changed_files: 2 }
  let snapshot: unknown
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('/pulls?')) return Response.json([pull])
    if (url.endsWith('/pulls/8')) return Response.json(snapshot)
    if (url.endsWith('/status')) return Response.json({ total_count: 1, state: 'success' })
    if (url.includes('/reviews?')) return Response.json([review])
    if (url.includes('&page=2')) return Response.json([{ ...file, filename: 'second.ts' }])
    return Response.json([file], next)
  })
  for (snapshot of [null, { ...stable, state: 'closed' }, { ...stable, draft: true },
    { ...stable, head: { sha: 'c'.repeat(40) } }, { ...stable, base: { sha: 'd'.repeat(40) } }]) {
    const { rows: [row], order } = await loadDashboard(repo, '')
    assert.equal(row.risk, null)
    assert.deepEqual([row.files, row.approved, row.ci, order], [[], 0, 'none', []])
  }
  snapshot = { ...stable, changed_files: 3 }
  const partial = await loadDashboard(repo, '')
  assert.equal(partial.rows[0].risk, null)
  assert.deepEqual(partial.rows[0].files, [])
  snapshot = stable
  assert.deepEqual((await loadDashboard(repo, '')).order, [8])
})

test('linked workspaces expose only their label and validated repository before Load', t => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'))
  const records = [
    { name: 'profiles', kind: 'folder', display: 'Profile service', github: 'https://github.com/team/api.git', notes: 'private' },
    { name: 'profiles', kind: 'files', github: 'team/frontend' },
    { name: 'old', github: 'team/old', archived: true },
    { name: 'unsafe', github: 'https://othergithub.com/team/app' },
    { name: 'unlinked' },
  ]
  let raw = JSON.stringify(records)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => {
      assert.equal(key, 'opendevv.extras.projects')
      return raw
    },
    setItem: () => assert.fail('Reading a workspace must not persist changes'),
  } })
  const expected = [
    { repo: 'team/api', label: 'Profile service · folder · team/api' },
    { repo: 'team/frontend', label: 'profiles · files · team/frontend' },
  ]
  assert.deepEqual(dashboardWorkspaces(), expected)
  raw = 'invalid'
  assert.deepEqual(dashboardWorkspaces(), [])
  raw = JSON.stringify(records)
  assert.deepEqual(dashboardWorkspaces(), expected)
})
