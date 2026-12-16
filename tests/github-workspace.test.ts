import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { openGitHub, shipToGitHub } from '../packages/workspaces/src/github'
import { filesMethods } from '../packages/renderer/src/store/files'

const project = { owner: 'example', repo: 'site', token: 'fixture' }
const branch = 'fix/sign-in'
const options = { branch, message: 'Share the profile request' }
const head = 'a'.repeat(40)
const originalTree = 'b'.repeat(40)
const nextTree = 'c'.repeat(40)
const commit = 'd'.repeat(40)
const blob = (path: string, text: string, mode = '100644') => ({
  type: 'blob', path, mode, size: Buffer.byteLength(text),
  sha: createHash('sha1').update('blob ' + Buffer.byteLength(text) + '\0' + text).digest('hex'),
})
const script = blob('sign-in.sh', 'old', '100755')
const dependency = { type: 'commit', path: 'lib', mode: '160000', sha: 'f'.repeat(40) }
const symlink = blob('shortcut', 'sign-in.sh', '120000')
const ref = (name: string, sha: string) => ({ ref: 'refs/heads/' + name, object: { type: 'commit', sha } })
const pr = { number: 17, head: { ref: branch, sha: commit, repo: { full_name: 'example/site' } }, base: { ref: 'main' } }

type Request = { path: string; method: string; body: any; url: URL; headers: Headers }
// Every request passes through this local boundary. Tests override only the response under investigation.
function repository(t: TestContext, override?: (request: Request) => unknown) {
  const calls: Request[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input)
    const path = url.pathname.replace(/^\/repos\/example\/site/, '')
    const method = init.method || 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : null
    const request = { path, method, body, url, headers: new Headers(init.headers) }
    calls.push(request)
    const custom = await override?.(request)
    if (custom !== undefined) return custom instanceof Response ? custom : Response.json(custom)
    if (!path) return Response.json({ default_branch: 'main', private: true })
    if (path.startsWith('/commits/')) return Response.json({ sha: head, commit: { tree: { sha: originalTree } } })
    if (path === '/git/trees/' + originalTree) return Response.json({ sha: originalTree, truncated: false, tree: [script, dependency, symlink] })
    if (path === '/git/blobs/' + script.sha) return Response.json({ sha: script.sha, encoding: 'base64', content: btoa('old') })
    if (path === '/git/ref/heads/main') return Response.json(ref('main', head))
    if (path === '/git/trees') return Response.json({ sha: nextTree })
    if (path === '/git/commits') return Response.json({ sha: commit, tree: { sha: body.tree }, parents: [{ sha: body.parents[0] }] })
    if (path === '/git/trees/' + nextTree) return Response.json({ sha: nextTree, truncated: false, tree: [blob(script.path, 'new', script.mode), dependency, symlink] })
    if (path === '/git/refs') return Response.json(ref(branch, commit))
    if (path === '/pulls' && method === 'POST') return Response.json(pr)
    return Response.json({ message: 'Unexpected request to ' + input }, { status: 404 })
  })
  return calls
}

async function edit() {
  const workspace = await openGitHub(project)
  await workspace.write(script.path, 'new')
  return workspace
}

test('public lazy reads use the resolved commit, never a moving branch or a GitHub token', async t => {
  const calls = repository(t, ({ path, url }) => {
    if (!path) return { default_branch: 'main', private: false }
    if (url.hostname === 'raw.githubusercontent.com') return new Response('old')
  })
  const ws = await openGitHub({ ...project, branch: 'release/one' })
  assert.equal(ws.meta.headSha, head)
  assert.equal(await ws.read(script.path), 'old')
  assert.deepEqual(calls.map(c => c.path), ['', '/commits/release%2Fone', '/git/trees/' + originalTree, '/example/site/' + head + '/' + script.path])
  assert.equal(calls.at(-1)?.headers.has('authorization'), false)
})

test('private lazy reads use a blob at the pinned tree and hide links and submodules', async t => {
  const calls = repository(t)
  const ws = await openGitHub(project)
  assert.deepEqual(ws.list(), [{ path: script.path, size: 3 }])
  assert.equal(await ws.read(script.path), 'old')
  assert.equal(calls.at(-1)?.path, '/git/blobs/' + script.sha)
  assert.equal(calls.at(-1)?.headers.get('authorization'), 'Bearer fixture')
})

for (const [issue, patch] of Object.entries({
  truncated: { truncated: true },
  stale: { sha: nextTree },
  duplicate: { tree: [script, script] },
  malformed: { tree: [{ ...script, mode: '111111' }] },
  nested: { tree: [blob('absent/example', 'x')] },
  ambiguous: { tree: [blob('file/../name', 'x')] },
})) {
  test('reject ' + issue + ' trees before exposing a workspace', async t => {
    repository(t, ({ path }) => path.startsWith('/git/trees/') ? { sha: originalTree, tree: [script], truncated: false, ...patch } : undefined)
    await assert.rejects(openGitHub(project), /tree/)
  })
}

for (const path of ['shortcut', 'shortcut/new', 'lib', 'lib/new', 'logo.png', 'sign-in.sh']) {
  test('no blind upload over a hidden, unsupported or unreadable original at ' + path, async t => {
    const calls = repository(t, ({ path }) => path.startsWith('/git/blobs/') ? { sha: commit, content: '', encoding: 'base64' } : undefined)
    const ws = await openGitHub(project)
    await ws.write(path, 'new')
    await assert.rejects(shipToGitHub(ws, options), /Cannot safely publish|Invalid parent/)
    assert.ok(calls.every(c => c.method === 'GET'))
  })
}

for (const moveAt of [1, 2]) {
  test('abort before push when the branch advances at check ' + moveAt, async t => {
    let reads = 0
    const calls = repository(t, ({ path }) => path === '/git/ref/heads/main' && ++reads === moveAt ? ref('main', commit) : undefined)
    const ws = await edit()
    await assert.rejects(shipToGitHub(ws, options), /moved/)
    assert.equal(ws.changes().length, 1)
    assert.ok(!calls.some(c => c.path.startsWith('/git/refs')))
    if (moveAt === 1) assert.ok(calls.every(c => c.method === 'GET'))
  })
}

for (const [reason, file] of [
  ['same-size stale content', script],
  ['different file mode', blob(script.path, 'new')],
  ['incomplete tree', null],
]) {
  test('reject ' + reason + ' after commit creation but before moving the ref', async t => {
    const calls = repository(t, ({ path }) => path === '/git/trees/' + nextTree
      ? { sha: nextTree, tree: file ? [file, symlink, dependency] : [], truncated: false } : undefined)
    const ws = await edit()
    await assert.rejects(shipToGitHub(ws, options), /unexpected staged file/)
    assert.equal(ws.meta.headSha, head)
    assert.ok(!calls.some(c => c.path.startsWith('/git/refs')))
  })
}

test('publish a stack with executable edits, executable deletion and a new UTF-8 file', async t => {
  const obsolete = blob('obsolete.sh', 'old', '100755')
  const readme = blob('README.md', 'Réessayer')
  const intermediate = '1'.repeat(40)
  const parent = '2'.repeat(40)
  const calls = repository(t, ({ path, body }) => {
    if (path === '/git/trees/' + originalTree) return { sha: originalTree, truncated: false, tree: [script, obsolete] }
    if (path === '/git/trees' && body.base_tree === originalTree) return { sha: intermediate }
    if (path === '/git/commits' && body.tree === intermediate) return { sha: parent, tree: { sha: intermediate }, parents: [{ sha: head }] }
    if (path === '/git/trees/' + nextTree) return { sha: nextTree, truncated: false, tree: [blob(script.path, 'new', script.mode), readme] }
  })
  const ws = await edit()
  await ws.remove(obsolete.path)
  await ws.write(readme.path, 'Réessayer')
  const result = await shipToGitHub(ws, { ...options, stacked: true })
  const trees = calls.filter(c => c.path === '/git/trees').map(c => c.body)
  assert.deepEqual(trees, [
    { base_tree: originalTree, tree: [{ path: readme.path, type: 'blob', mode: '100644', content: 'Réessayer' }] },
    { base_tree: intermediate, tree: [
      { path: obsolete.path, type: 'blob', mode: '100755', sha: null },
      { path: script.path, type: 'blob', mode: '100755', content: 'new' },
    ] },
  ])
  assert.deepEqual(calls.filter(c => c.path === '/git/commits').map(c => c.body.parents), [[head], [parent]])
  assert.equal(result.pr, 17)
  assert.equal(ws.meta.headBranch, branch)
  assert.equal(ws.meta.headSha, commit)
  assert.deepEqual(ws.changes(), [])
  await ws.scan()
  assert.deepEqual(ws.list().map(f => f.path).sort(), [readme.path, script.path])
})

test('same-branch pushes never force or open a PR', async t => {
  const calls = repository(t, ({ method }) => method === 'PATCH' ? ref('main', commit) : undefined)
  const result = await shipToGitHub(await edit(), { ...options, branch: 'main' })
  assert.deepEqual(calls.at(-1)?.body, { sha: commit, force: false })
  assert.equal(result.pr, null)
})

test('a change during preparation blocks publication, and concurrent pushes cannot race', async t => {
  const calls = repository(t)
  const ws = await edit()
  const push = shipToGitHub(ws, options)
  await assert.rejects(shipToGitHub(ws, options), /already in progress/)
  await ws.write(script.path, 'later')
  await assert.rejects(push, /Workspace changed/)
  assert.ok(!calls.some(c => c.path === '/git/refs'))
})

test('edits while the ref request is in flight stay dirty against the published baseline', async t => {
  const calls = repository(t, async ({ path }) => {
    if (path !== '/git/refs') return
    await ws.write(script.path, 'later')
    await ws.write('extra.md', 'notes')
  })
  const ws = await edit()
  await shipToGitHub(ws, options)
  assert.equal(calls.find(c => c.path === '/git/trees')?.body.tree[0].content, 'new')
  assert.deepEqual(ws.changes().map(c => [c.path, c.before, c.after]), [['extra.md', null, 'notes'], [script.path, 'new', 'later']])
})

test('recover ambiguous push and pull request responses without repeating a write', async t => {
  const calls = repository(t, ({ path, method }) => {
    if (path === '/git/refs' || (path === '/pulls' && method === 'POST')) throw new Error('Lost response')
    if (path === '/git/ref/heads/fix%2Fsign-in') return ref(branch, commit)
    if (path === '/pulls') return [{ ...pr, number: 16, head: { ...pr.head, sha: head } }, pr]
  })
  const ws = await edit()
  const result = await shipToGitHub(ws, options)
  assert.equal(result.pr, 17)
  assert.equal(result.url, 'https://github.com/example/site/pull/17')
  assert.equal(calls.at(-1)?.url.searchParams.get('head'), 'example:' + branch)
  assert.deepEqual(calls.filter(c => c.method !== 'GET').map(c => c.path), ['/git/trees', '/git/commits', '/git/refs', '/pulls'])
  assert.deepEqual(ws.changes(), [])
})

test('an unconfirmed ref leaves changes intact and never attempts to create a PR', async t => {
  const calls = repository(t, ({ path }) => {
    if (path === '/git/refs') throw new Error('Connection lost')
    if (path === '/git/ref/heads/fix%2Fsign-in') return ref(branch, head)
  })
  const ws = await edit()
  await assert.rejects(shipToGitHub(ws, options), /Connection lost/)
  assert.equal(ws.changes().length, 1)
  assert.equal(ws.meta.headSha, head)
  assert.ok(!calls.some(c => c.path === '/pulls'))
})

function form(ws: Awaited<ReturnType<typeof openGitHub>>) {
  const session = { id: 'session', title: 'Share the profile request' }
  const records: unknown[] = []
  const store: any = {
    ws, session, sessions: [session], records, settings: {}, ui: {},
    changed() {}, saveSessions() {}, push(_session: unknown, record: unknown) { records.push(record) },
  }
  filesMethods.openShip.call(store)
  store.ship.branch = branch
  return store
}

test('a failed PR offers a manual compare link, records the commit and cannot push twice', async t => {
  const calls = repository(t, ({ path, method }) => {
    if (path === '/pulls') return method === 'POST' ? Response.json({ message: 'Permission denied' }, { status: 403 }) : []
  })
  const store = form(await edit())
  await filesMethods.doShip.call(store)
  assert.match(store.ship.error, /Pushed fix\/sign-in.*Permission denied/)
  assert.match(store.ship.result.compareUrl, /\/compare\/main\.\.\.fix%2Fsign-in\?expand=1$/)
  assert.deepEqual(store.records, [{ type: 'shipped', branch, pr: null, url: 'https://github.com/example/site/commit/' + commit }])
  assert.deepEqual(store.ws.changes(), [])
  const before = calls.length
  await filesMethods.doShip.call(store)
  assert.equal(calls.length, before)
  assert.equal(store.ui.modal, null)
})

test('a receipt read cannot redirect a pending ship to another workspace', async t => {
  const calls = repository(t)
  const store = form(await edit())
  const other = await edit()
  store.ship.prBody = ''
  const task = filesMethods.doShip.call(store)
  store.ws = other
  await task
  assert.match(store.ship.error, /Workspace changed/)
  assert.deepEqual(store.records, [])
  assert.ok(calls.every(c => c.method === 'GET'))
})

test('a same-length stale raw response is replaced by the pinned Git blob', async t => {
  const calls = repository(t, ({ path, url }) => {
    if (!path) return { default_branch: 'main', private: false }
    if (url.hostname === 'raw.githubusercontent.com') return new Response('bad')
  })
  const ws = await openGitHub(project)
  assert.equal(await ws.read(script.path), 'old')
  assert.equal(calls.at(-1)?.path, '/git/blobs/' + script.sha)
})

test('a same-size blob with incorrect bytes cannot be accepted as the edit baseline', async t => {
  const calls = repository(t, ({ path }) => path === '/git/blobs/' + script.sha
    ? { sha: script.sha, encoding: 'base64', content: btoa('bad') } : undefined)
  const ws = await edit()
  await assert.rejects(shipToGitHub(ws, options), /Cannot safely publish/)
  assert.ok(calls.every(c => c.method === 'GET'))
})
