import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { loadGitHubProject } from '../packages/extras/src/amplify/github'
import { comparePr, compareRefs } from '../packages/extras/src/compare/remote'
import { loadPr } from '../packages/extras/src/review/github'
import { loadCommitFiles } from '../packages/extras/src/review/graphLane'
import { DocsPrPending, openDocsPr } from '../packages/extras/src/studio/workshop'

const base = 'a'.repeat(40)
const head = 'b'.repeat(40)
const tree = 'c'.repeat(40)
const next = 'd'.repeat(40)
const ref = { owner: 'team', repo: 'project', number: 4 }
const pull = { base: { sha: base, ref: 'main' }, head: { sha: head, ref: 'fix' }, changed_files: 1 }
const repo = ref.owner + '/' + ref.repo
const file = { filename: 'main.ts', status: 'modified' }
const entry = { path: 'main.ts', mode: '100644', type: 'blob', size: 2 }

function mock(t: TestContext, respond: (path: string, url: URL, init: RequestInit) => unknown) {
  const calls: URL[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input)
    calls.push(url)
    const response = respond(url.pathname.replace('/repos/' + repo, ''), url, init)
    if (!response) throw new Error('Unexpected URL ' + url)
    return response instanceof Response ? response : Response.json(response)
  })
  return calls
}

test('folder imports resolve branches once and apply the file budget inside the folder', async t => {
  const calls = mock(t, path => {
    if (path === '/commits/release') return { sha: head }
    if (path === '/git/trees/' + head) return {
      truncated: false, tree: [
        ...Array.from({ length: 600 }, (_, i) => ({ ...entry, path: i + '.ts' })),
        { ...entry, path: 'app/main.ts' },
      ],
    }
    if (path === '/' + repo + '/' + head + '/app/main.ts') return new Response('ok')
  })
  const project = await loadGitHubProject('https://github.com/' + repo + '/tree/release/app')
  assert.deepEqual(project.files.map(f => f.path), ['main.ts'])
  assert.equal(project.skipped, 0)
  assert.equal(calls.length, 3)
})

test('graph reads record failed files as partial and do not dereference symlinks', async t => {
  const calls = mock(t, path => {
    if (path === '/git/trees/' + head) return { truncated: false, tree: [entry, { ...entry, path: 'link.ts', mode: '120000' }] }
    return new Response(null, { status: 403 })
  })
  assert.deepEqual(await loadCommitFiles(ref.owner, ref.repo, head, 'fixture'), { files: [], truncated: true })
  assert.equal(calls.length, 2)
})

test('truncated GitHub trees cannot produce misleading graph findings', async t => {
  const calls = mock(t, () => ({ truncated: true, tree: [entry] }))
  await assert.rejects(loadCommitFiles(ref.owner, ref.repo, head, ''), /incomplete repository tree/)
  assert.equal(calls.length, 1)
})

test('pull request review reads every page and checks the revision after loading', async t => {
  const calls = mock(t, (path, url) => {
    if (path === '/pulls/4') return { ...pull, changed_files: 101 }
    if (url.searchParams.get('page') === '1') return Array.from({ length: 100 }, (_, i) => ({ filename: i + '.ts' }))
    if (url.searchParams.get('page') === '2') return [file]
  })
  const result = await loadPr(ref, 'fixture')
  assert.equal(result.files.length, 101)
  assert.equal(result.files.at(-1).filename, file.filename)
  assert.equal(calls.length, 4)
})

for (const side of ['base', 'head']) {
  test('stop comparing a pull request whose ' + side + ' moved during the file listing', async t => {
    let reads = 0
    const calls = mock(t, path => {
      if (path.endsWith('/files')) return [file]
      if (path === '/pulls/4') return ++reads === 1 ? pull : { ...pull, [side]: { sha: next } }
    })
    await assert.rejects(comparePr(repo + '#4', undefined, 'fixture'), /changed while loading/)
    assert.equal(calls.length, 3)
  })
}

test('a short files page cannot be mistaken for a complete pull request', async t => {
  mock(t, path => path === '/pulls/4' ? pull : [])
  await assert.rejects(loadPr(ref, ''), /incomplete pull request/)
})

test('an inaccessible side of a comparison cannot masquerade as a new file', async t => {
  mock(t, (path, url) => {
    if (path === '/compare/' + base + '...' + head) return { files: [file] }
    return url.searchParams.get('ref') === base ? new Response(null, { status: 403 }) : new Response('new')
  })
  await assert.rejects(compareRefs(repo + ' ' + base + '...' + head, undefined, 'fixture'), /could not read/)
})

test('document publishing validates every path before contacting GitHub', async t => {
  const calls = mock(t, () => ({}))
  const invalid = [{ path: 'README.md', text: 'docs' }, { path: 'docs/../README.md', text: 'also docs' }]
  await assert.rejects(openDocsPr({ repo, token: 'fixture', title: 'Docs', body: '', files: invalid }), /document path/)
  assert.equal(calls.length, 0)
})

test('a pending document PR reports the already-published branch and a recovery link', async t => {
  const docs = [{ path: 'README.md', text: 'one' }, { path: 'guide.md', text: 'two' }]
  const writes: string[] = []
  mock(t, (path, _url, init) => {
    if (init.method === 'POST') writes.push(path)
    if (!path) return { default_branch: 'main', private: true }
    if (path === '/commits/main') return { sha: base, commit: { tree: { sha: tree } } }
    if (path === '/git/trees/' + tree) return { sha: tree, truncated: false, tree: [] }
    if (path === '/git/ref/heads/main') return { ref: 'refs/heads/main', object: { type: 'commit', sha: base } }
    if (path === '/git/trees') return { sha: next }
    if (path === '/git/commits') return { sha: head, tree: { sha: next }, parents: [{ sha: base }] }
    if (path === '/git/trees/' + next) return { sha: next, truncated: false, tree: docs.map(f => ({
      ...entry, path: f.path, size: 3, sha: createHash('sha1').update('blob 3\0' + f.text).digest('hex'),
    })) }
    if (path === '/git/refs') return { ref: JSON.parse(String(init.body)).ref, object: { sha: head } }
    if (path === '/pulls') return init.method === 'POST' ? new Response(null, { status: 403 }) : []
  })
  await assert.rejects(openDocsPr({ repo, token: 'fixture', title: 'Docs', body: '', files: docs }), error => {
    assert.ok(error instanceof DocsPrPending)
    assert.match(error.message, /Pushed opendevv\/docs-/)
    assert.match(error.compareUrl, /\/compare\/main\.\.\.opendevv%2Fdocs-/)
    return true
  })
  assert.deepEqual(writes, ['/git/trees', '/git/commits', '/git/refs', '/pulls'])
})
