// Run after pnpm build with "node tests/codehawk-webhook.mjs web" or "desktop".
// The host sends signed requests over an in-process bridge. There is no listener,
// provider token, live GitHub account or privileged connection to the app.
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { createCodeHawkWebhook } from '../tools/codehawk-webhook.mjs'
import { git, rangeChanges } from '../tools/opendevv-git.mjs'
import { exerciseHost } from './host.mjs'

// Verify that each artifact agrees with an independent graph review of the
// exact same Git range inside the real browser or Electron renderer.
const bundle = await build({
  stdin: { contents: `
    import { ensureGraph, dropGraph } from './packages/graph/src/indexer'
    import { reviewChange } from './packages/graph/src/review'
    export async function run({ id, changes, title }) {
      const files = new Map(changes.map(c => [c.path, c.after]))
      const ws = { id, name: 'source', kind: 'local', has: path => files.has(path),
        list: () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
        read: async path => files.get(path) }
      try {
        const graph = await ensureGraph(ws)
        const review = reviewChange(graph, null, { changes, title })
        return { body: review.markdown, comments: review.comments, summary: review.summary }
      } finally { dropGraph(id) }
    }
  `, resolveDir: process.cwd() },
  bundle: true, format: 'iife', globalName: 'localCodeHawk', write: false,
})

await exerciseHost(process.argv[2], async (page, host) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'codehawk-delivery-')))
  try {
    const root = join(dir, 'source')
    const directory = join(dir, 'reviews')
    const secret = randomUUID()
    const repository = 'example/profile'
    const repo = { full_name: repository }
    const snapshot = () => page.evaluate(() => {
      const { ws, sessions, running } = window.__opendevv
      return [ws.id, ws.revision, [...ws.cur], sessions.length, running]
    })
    const before = await snapshot()
    await page.evaluate(bundle.outputFiles[0].text)
    git(['init', '--quiet', root], dir)
    const commit = value => {
      writeFileSync(join(root, 'profile.ts'), 'export function retryDelay() { return ' + value + ' }\n')
      git(['add', 'profile.ts'], root)
      git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
        '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', 'Adjust retry delay'], root)
      return git(['rev-parse', 'HEAD'], root).trim()
    }
    const base = commit(0)
    const pull = sha => ({
      number: 7, title: 'Préciser le délai', state: 'open', base: { sha: base, repo }, head: { sha, repo },
    })
    const delayed = pull(commit(5))
    let current = pull(commit(10))
    const sign = pr => {
      const body = JSON.stringify({ action: 'synchronize', repository: repo, number: 7, pull_request: pr }, null, 2)
      const headers = {
        'x-github-event': 'pull_request', 'x-github-delivery': randomUUID(),
        'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
      }
      return { headers, body }
    }
    let reads = 0
    let unavailable = false
    let moveDuringReview = false
    let lookups = 0
    const config = {
      directory, secret, repository,
      currentPullRequest: number => {
        assert.equal(number, 7)
        reads++
        if (unavailable) throw Error('mirror offline')
        return current
      },
      checkout: head => {
        lookups++
        assert.equal(head, current.head.sha)
        if (moveDuringReview) current = delayed
        return root
      },
    }
    let receive = createCodeHawkWebhook(config)
    let dropAcknowledgement = false
    await page.exposeFunction('deliverToCodeHawk', async delivery => {
      const response = await receive(new Request('https://example.invalid/hook', { method: 'POST', ...delivery }))
      if (dropAcknowledgement && response.status === 201) {
        dropAcknowledgement = false
        throw Error('acknowledgement timed out')
      }
      return [response.status, (await response.json()).result]
    })
    const send = input => page.evaluate(data => window.deliverToCodeHawk(data), input)
    const files = () => existsSync(directory) ? readdirSync(directory).sort() : []
    const check = async file => {
      const path = join(directory, file)
      const artifact = JSON.parse(readFileSync(path, 'utf8'))
      const head = current.head.sha
      assert.deepEqual([artifact.owner, artifact.repo, artifact.number, artifact.head, artifact.base, artifact.posted],
        ['example', 'profile', 7, head, base, false])
      const changes = rangeChanges(root, base, head)
      const renderer = await page.evaluate(data => window.localCodeHawk.run(data), { id: head, changes, title: current.title })
      assert.match(renderer.body, /No test reaches retryDelay/)
      for (const key of Object.keys(renderer)) assert.deepEqual(artifact[key], renderer[key])
      return { bytes: readFileSync(path), inode: statSync(path).ino, modified: statSync(path).mtimeMs }
    }

    const fresh = current
    const delivery = sign(current)
    assert.deepEqual(await send({ method: 'GET' }), [405, 'POST required'])
    assert.deepEqual(await send({ body: delivery.body }), [401, 'invalid signature'])
    assert.deepEqual(await send({ ...delivery, body: delivery.body + ' ' }), [401, 'invalid signature'])
    assert.deepEqual(await send(sign({ ...current, head: { ...current.head, sha: 'HEAD' } })), [400, 'invalid revision'])
    assert.deepEqual(await send(sign({ ...current, head: { ...current.head, repo: { full_name: 'fork/profile' } } })), [403, 'ineligible'])
    assert.equal(reads, 0)
    assert.deepEqual(await send(sign(delayed)), [409, 'stale'])
    assert.deepEqual(await send(sign({ ...current, base: delayed.head })), [409, 'stale'])
    unavailable = true
    assert.deepEqual(await send(delivery), [503, 'review unavailable'])
    unavailable = false
    assert.equal(lookups, 0)
    writeFileSync(join(root, 'other.ts'), 'export const unpublished = true')
    assert.deepEqual(await send(delivery), [503, 'checkout unavailable'])
    rmSync(join(root, 'other.ts'))
    moveDuringReview = true
    assert.deepEqual(await send(delivery), [409, 'stale'])
    moveDuringReview = false
    current = fresh
    assert.deepEqual(files(), [])
    assert.equal(existsSync(join(root, '.opendevv')), false)
    console.log(host, 'tamper 401, fork 403, delayed 409, offline 503, moved during review 409, zero artifacts')

    dropAcknowledgement = true
    await assert.rejects(send(delivery), /acknowledgement timed out/)
    assert.equal(files().length, 1)
    const [first] = files()
    const original = await check(first)
    const attempts = lookups
    receive = createCodeHawkWebhook(config)
    assert.deepEqual(await send(delivery), [200, 'duplicate'])
    assert.deepEqual(await send(sign(current)), [200, 'duplicate'])
    assert.equal(lookups, attempts)
    assert.deepEqual(files(), [first])
    assert.deepEqual(await check(first), original)
    console.log(host, 'lost 201, restarted, two 200 replays, one unchanged review matching the renderer', current.head.sha)

    current = pull(commit(15))
    assert.deepEqual(await send(delivery), [409, 'stale'])
    const next = sign(current)
    const responses = await page.evaluate(data => Promise.all([window.deliverToCodeHawk(data), window.deliverToCodeHawk(data)]), next)
    assert.deepEqual(responses.sort(), [[200, 'duplicate'], [201, 'created']])
    assert.equal(lookups, attempts + 1)
    assert.equal(files().length, 2)
    await check(files().find(file => file !== first))
    assert.equal(git(['status', '--porcelain', '--ignored'], root), '')
    assert.deepEqual(await snapshot(), before)
    console.log(host, 'next revision 201 and 200, two total reviews, clean checkout and workspace', current.head.sha)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
