import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { McpClient } from '../packages/harness/src/mcp'
import { GitHub } from '../packages/workspaces/src/github'
import { loadGitHubProject } from '../packages/extras/src/amplify/github'
import { compareRefs } from '../packages/extras/src/compare/remote'
import { loadDashboard } from '../packages/extras/src/review/dashboard'
import { loadCommitFiles } from '../packages/extras/src/review/graphLane'
import { postReview } from '../packages/extras/src/review/github'
import { issuesContext } from '../packages/extras/src/studio/docTools'
import { openDocsPr } from '../packages/extras/src/studio/workshop'

const token = 'fixture-token'
const repo = 'team/project'
const github = 'https://api.github.com'
const head = 'a'.repeat(40)
const base = 'b'.repeat(40)
const tree = 'c'.repeat(40)
const next = 'd'.repeat(40)
const pushed = 'e'.repeat(40)
const source = { type: 'blob', path: 'hello.ts', mode: '100644', size: 22, sha: 'f'.repeat(40) }
type Call = { url: URL; method: string; redirect?: RequestRedirect; headers: Headers }
const calls: Call[] = []

// Use a single, offline fetch boundary. Record all calls before returning fixtures because
// some loaders deliberately recover from read failures and would swallow inline assertions.
beforeEach(() => {
  calls.length = 0
  test.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit = {}) => {
    const target = new URL(url)
    const path = target.pathname
    const headers = new Headers(init.headers)
    calls.push({ url: target, method: init.method || 'GET', redirect: init.redirect, headers })
    if (path === '/mcp') {
      return Response.json({ result: { tools: [] } }, { headers: { 'mcp-session-id': 'test-session' } })
    }
    if (path.includes('/compare/')) return Response.json({ files: [{ filename: 'hello.ts' }] })
    if (path.includes('/commits/')) {
      return Response.json({ sha: path.endsWith('/main') ? base : head, commit: { tree: { sha: tree } } })
    }
    if (path.includes('/git/trees/')) {
      const sha = path.split('/').at(-1)
      const doc = { ...source, path: 'README.md', size: 4, sha: createHash('sha1').update('blob 4\0Docs').digest('hex') }
      return Response.json({ sha, truncated: false, tree: sha === next ? [source, doc] : [source] })
    }
    if (path.includes('/contents/')) {
      return headers.get('accept') === 'application/vnd.github.raw'
        ? new Response('export const value = 1')
        : Response.json({ sha: 'content-hash' })
    }
    if (path.includes('/git/ref/')) return Response.json({ ref: 'refs/heads/main', object: { type: 'commit', sha: base } })
    if (path.endsWith('/git/trees')) return Response.json({ sha: next })
    if (path.endsWith('/git/commits')) return Response.json({ sha: pushed, tree: { sha: next }, parents: [{ sha: base }] })
    if (path.endsWith('/git/refs')) return Response.json({ ref: JSON.parse(String(init.body)).ref, object: { sha: pushed } })
    if (path.endsWith('/pulls') && init.method === 'POST') {
      return Response.json({ number: 5, head: { ref: JSON.parse(String(init.body)).head, sha: pushed, repo: { full_name: repo } }, base: { ref: 'main' } })
    }
    if (path.endsWith('/issues') || (path.endsWith('/pulls') && !init.method)) return Response.json([])
    return Response.json({ default_branch: 'main', html_url: 'https://github.example/team/project' })
  })
})

afterEach(() => test.mock.restoreAll())

function checkGitHub(...methods: string[]) {
  assert.deepEqual(calls.map(call => call.method), methods)
  for (const call of calls) {
    assert.equal(call.url.origin, github)
    assert.equal(call.headers.get('authorization'), 'Bearer ' + token)
    assert.equal(call.redirect, 'error', call.url.pathname)
  }
}

test('MCP keeps custom authentication and the session id on the selected endpoint', async () => {
  const url = 'https://tools.example/mcp'
  // This endpoint does not answer the modern probe with a discover result, so the client falls back to
  // initialize: the probe and initialize carry no session id, and every later request replays the assigned one.
  await new McpClient({ url, headers: { 'X-Client-Key': token } }).connect()
  assert.equal(calls.length, 4)
  for (const [index, call] of calls.entries()) {
    assert.equal(call.url.href, url)
    assert.equal(call.method, 'POST')
    assert.equal(call.redirect, 'error')
    assert.equal(call.headers.get('X-Client-Key'), token)
    assert.equal(call.headers.get('mcp-session-id'), index < 2 ? null : 'test-session')
  }
})

test('GitHub workspace credentials and mutations disallow redirects, anonymous reads still follow', async () => {
  await new GitHub(token).user()
  await new GitHub(token).api('/repos/' + repo + '/git/refs', { method: 'POST', body: { ref: 'refs/heads/docs' } })
  checkGitHub('GET', 'POST')
  await new GitHub().user()
  assert.equal(calls[2].headers.has('authorization'), false)
  assert.equal(calls[2].redirect, 'follow')
})

test('Amplify protects default branch discovery and the subsequent file requests', async () => {
  const project = await loadGitHubProject(repo, token)
  assert.equal(project.files.length, 1)
  checkGitHub('GET', 'GET', 'GET', 'GET')
  assert.equal(calls.at(-1)?.url.searchParams.get('ref'), base)
})

test('file comparison protects private repository metadata and both sides of a changed file', async () => {
  const result = await compareRefs(repo + ' main...branch', undefined, token)
  assert.equal(result.left.files.length, 1)
  assert.equal(result.right.files.length, 1)
  checkGitHub('GET', 'GET', 'GET', 'GET', 'GET')
  assert.equal(calls[2].url.pathname, '/repos/team/project/compare/' + base + '...' + head)
  assert.deepEqual(calls.slice(3).map(call => call.url.searchParams.get('ref')).sort(), [head, base])
})

test('the pull request dashboard keeps private repository reads on GitHub', async () => {
  await loadDashboard(repo, token)
  checkGitHub('GET')
})

test('the graph review protects both tree and file requests at a specific commit', async () => {
  const result = await loadCommitFiles('team', 'project', head, token)
  assert.equal(result.files.length, 1)
  checkGitHub('GET', 'GET')
  assert.equal(calls[1].url.searchParams.get('ref'), head)
})

test('a pull request review cannot be forwarded to another destination', async () => {
  await postReview({ owner: 'team', repo: 'project', number: 8 }, token, 'head-sha', 'Review', [])
  checkGitHub('POST')
  assert.equal(calls[0].url.pathname, '/repos/team/project/pulls/8/reviews')
})

test('FAQ generation protects authenticated issue reads', async () => {
  await issuesContext(repo, token)
  checkGitHub('GET')
})

test('documentation publishing keeps the branch, file and pull request on GitHub', async () => {
  const link = await openDocsPr({ repo, token, title: 'Docs', body: 'Summary', files: [{ path: 'README.md', text: 'Docs' }] })
  checkGitHub('GET', 'GET', 'GET', 'GET', 'POST', 'POST', 'GET', 'GET', 'POST', 'POST')
  assert.deepEqual(calls.filter(c => c.method === 'POST').map(c => c.url.pathname.split('/').at(-1)), ['trees', 'commits', 'refs', 'pulls'])
  assert.equal(link, 'https://github.com/team/project/pull/5')
  assert.equal(calls.at(-1)?.url.pathname, '/repos/team/project/pulls')
})

test('Drive export rejects redirects for the authenticated document upload', async () => {
  const source = readFileSync(new URL('../packages/visuals/src/runtime/aiminds-export.js', import.meta.url), 'utf8')
  const browser: any = { open() {} }
  runInNewContext(source, { window: browser, fetch, Blob, FormData })
  const drive = browser.AIM_EXPORT.google
  drive.token = async () => token
  await drive.upload(new Blob(['example']), 'Slides', 'slides')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url.origin, 'https://www.googleapis.com')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].headers.get('authorization'), 'Bearer ' + token)
  assert.equal(calls[0].redirect, 'error')
})
