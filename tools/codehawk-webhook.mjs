/**
 * Mount the returned Fetch handler on a private worker behind your webhook ingress.
 * Forward the original body and headers unchanged. The worker needs a trusted
 * pull request reader and an isolated, clean checkout for each head. It never
 * fetches code, calls a model or publishes to GitHub. Keep the artifact directory
 * private, persistent and outside the checkout. Keep artifacts for the replay window.
 *
 *   const receive = createCodeHawkWebhook({
 *     repository, secret, directory,
 *     currentPullRequest: number => mirror.readPullRequest(number),
 *     checkout: head => mirror.pathForCommit(head),
 *   })
 *   const response = await receive(request)
 *
 * Retry a 503 with the original signed bytes. A 409 means the revision moved.
 * A 201 creates one local CodeHawk artifact. A 200 acknowledges an existing one.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { closeSync, linkSync, lstatSync, openSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { artifactOf, reviewPullRequest } from './codehawk-core.mjs'
import { git } from './opendevv-git.mjs'
import { checkDirectory, loadRuntime } from './opendevv-runtime.mjs'

const sha = value => typeof value === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(value)
const actions = new Set(['opened', 'reopened', 'synchronize', 'ready_for_review'])
const reply = (status, result) => Response.json({ result }, { status })

async function authenticate(request, secret) {
  const signature = request.headers.get('x-hub-signature-256')
  if (!/^sha256=[a-f0-9]{64}$/.test(signature) || !request.body) return reply(401, 'invalid signature')
  const chunks = []
  let size = 0
  for await (const bytes of request.body) {
    size += bytes.length
    if (size > 1024 * 1024) return reply(413, 'payload too large')
    chunks.push(bytes)
  }
  const body = Buffer.concat(chunks, size)
  const mac = createHmac('sha256', secret).update(body).digest()
  if (!timingSafeEqual(mac, Buffer.from(signature.slice(7), 'hex'))) return reply(401, 'invalid signature')
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
}

// Publish only a complete file. An exclusive hard link elects a single writer
// even across processes or when a successful reply was lost before redelivery.
function publish(file, artifact) {
  const temporary = file + '.' + randomUUID() + '.tmp'
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    try { writeFileSync(fd, JSON.stringify(artifact)) } finally { closeSync(fd) }
    linkSync(temporary, file)
    return true
  } catch (error) {
    if (error.code !== 'EEXIST' || !lstatSync(file).isFile()) throw error
    return false
  } finally {
    unlinkSync(temporary)
  }
}

function cleanCheckout(root, base, head) {
  return realpathSync(git(['rev-parse', '--show-toplevel'], root).trim()) === root &&
    git(['rev-parse', '--verify', 'HEAD'], root).trim() === head &&
    git(['rev-parse', '--verify', base + '^{commit}'], root).trim() === base &&
    // The graph reads ignored source files too. They must not alter a signed revision.
    git(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignored'], root) === ''
}

export function createCodeHawkWebhook({ secret, repository, directory, currentPullRequest, checkout }) {
  if (typeof secret !== 'string' || !secret.trim()) throw new Error('A webhook secret is required')
  if (typeof repository !== 'string' || !/^[\w-]+\/[\w.-]+$/.test(repository) || /\/\.{1,2}$/.test(repository)) {
    throw new Error('A trusted owner/repository is required')
  }
  if (typeof currentPullRequest !== 'function' || typeof checkout !== 'function') throw new Error('Missing review source')
  if (typeof directory !== 'string' || !directory.trim()) throw new Error('Missing artifact directory')
  const output = resolve(directory)
  const [owner, repo] = repository.split('/')
  const pending = new Map()

  async function review(number, base, head, title, file) {
    const root = realpathSync(await checkout(head))
    if (output === root || output.startsWith(root + sep) || !cleanCheckout(root, base, head)) {
      return 'checkout unavailable'
    }
    // Each runtime owns its own cache backend, so unrelated PRs may run concurrently.
    const { G } = loadRuntime()
    const result = await reviewPullRequest({ G, root, base, head, title, isolated: true })
    if (!matches(await currentPullRequest(number), number, base, head)) return 'stale'
    if (!cleanCheckout(root, base, head)) return 'checkout unavailable'
    checkDirectory(output, true)
    return publish(file, artifactOf({ owner, repo, number, base, head, title, ...result })) ? 'created' : 'duplicate'
  }

  function matches(pr, number, base, head) {
    return pr?.number === number && pr.state === 'open' && !pr.draft &&
      pr.base?.repo?.full_name === repository && pr.head?.repo?.full_name === repository &&
      pr.base.sha === base && pr.head.sha === head
  }

  return async request => {
    if (request.method !== 'POST') return reply(405, 'POST required')
    let event
    try { event = await authenticate(request, secret) } catch { return reply(400, 'invalid payload') }
    if (event instanceof Response) return event
    if (request.headers.get('x-github-event') !== 'pull_request' || !actions.has(event?.action)) {
      return reply(202, 'ignored')
    }
    const number = event.number
    const pr = event.pull_request
    const base = pr?.base?.sha
    const head = pr?.head?.sha
    if (!Number.isSafeInteger(number) || number <= 0 || !sha(base) || !sha(head)) return reply(400, 'invalid revision')
    if (event.repository?.full_name !== repository || !matches(pr, number, base, head)) return reply(403, 'ineligible')

    // Delivery headers are unsigned. Use the signed identity and both commits.
    const key = createHash('sha256').update(JSON.stringify([repository, number, base, head])).digest('hex')
    const file = join(output, key + '.json')
    try {
      const current = await currentPullRequest(number)
      if (!matches(current, number, base, head)) return reply(409, 'stale')
      if (checkDirectory(output) && lstatSync(file, { throwIfNoEntry: false })?.isFile()) return reply(200, 'duplicate')
      const prior = pending.get(key)
      if (!prior) {
        const task = review(number, base, head, String(current.title ?? ''), file)
        pending.set(key, task.finally(() => pending.delete(key)))
      }
      const result = await pending.get(key)
      if (result === 'stale') return reply(409, result)
      if (result === 'checkout unavailable') return reply(503, result)
      return !prior && result === 'created' ? reply(201, result) : reply(200, 'duplicate')
    } catch {
      // Never send checkout paths, upstream failures or repository contents back.
      return reply(503, 'review unavailable')
    }
  }
}
