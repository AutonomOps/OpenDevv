import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { checkedDirectory, readText, replaceText, serialized } from './files.mjs'

const tables = new Set(['memory', 'context', 'sessions'])
function digest(input) {
  if (typeof input !== 'string' || !input || input.length > 1024) throw new Error('Invalid storage key.')
  return createHash('sha256').update(input).digest('hex')
}

// Vault leases, shared by every host in this process (one per desktop window). A renderer holds one while it reads
// a stored OAuth refresh token, spends it and saves the next one, so two windows never spend the same token. A lease
// ends when its holder releases it, when its host closes, or after LEASE_MS.
const LEASE_MS = 30_000
const MAX_WAITING = 16
const leases = new Map()
let memoryStores = 0

function grant(name, entry, waiter) {
  const lease = randomUUID()
  Object.assign(entry, { lease, owner: waiter.owner, timer: setTimeout(() => release(name, lease), LEASE_MS) })
  entry.timer.unref?.()
  waiter.resolve(lease)
}

function release(name, lease) {
  const entry = leases.get(name)
  if (typeof lease !== 'string' || entry?.lease !== lease) return false
  clearTimeout(entry.timer)
  const next = entry.queue.shift()
  if (next) grant(name, entry, next)
  else leases.delete(name)
  return true
}

function acquire(name, owner) {
  return new Promise((resolve, reject) => {
    const entry = leases.get(name)
    if (!entry) {
      const fresh = { queue: [] }
      leases.set(name, fresh)
      return grant(name, fresh, { resolve, owner })
    }
    if (entry.queue.length >= MAX_WAITING) return reject(new Error('Too many requests are waiting for this secret.'))
    entry.queue.push({ resolve, reject, owner })
  })
}

export function createStore(home, vault, signal) {
  const memory = new Map()
  // Windows that share one secrets file share its leases; a memory vault has its own.
  const scope = vault ? path.join(home, 'secrets.json') : `memory:${++memoryStores}`
  signal.addEventListener('abort', () => {
    memory.clear()
    for (const [name, entry] of leases) {
      entry.queue = entry.queue.filter(waiter => waiter.owner !== signal || void waiter.reject(new Error('The host closed.')))
      if (entry.owner === signal) release(name, entry.lease)
    }
  }, { once: true })

  async function fileFor(project, table) {
    if (!tables.has(table)) throw new Error('Unknown project store.')
    const parent = path.join(home, 'projects')
    const dir = path.join(parent, digest(project))
    await checkedDirectory(home, true)
    await checkedDirectory(parent, true)
    await checkedDirectory(dir, true)
    return path.join(dir, table + '.json')
  }

  return {
    async load(project, table) {
      const raw = await readText(await fileFor(project, table))
      return raw === null ? null : JSON.parse(raw)
    },
    async save(project, table, data) {
      const file = await fileFor(project, table)
      return serialized(file, async () => {
        signal.throwIfAborted()
        await replaceText(file, JSON.stringify(data))
        return true
      })
    },
    async setSecret(key, value) {
      const id = digest(key)
      if (typeof value !== 'string' || value.length > 16384) throw new Error('Invalid secret value.')
      // A paired browser has no OS-level cipher. Its keys expire with the session.
      if (!vault) {
        if (value) memory.set(id, value)
        else memory.delete(id)
        return true
      }
      const file = path.join(home, 'secrets.json')
      return serialized(file, async () => {
        await checkedDirectory(home, true)
        const saved = JSON.parse(await readText(file) ?? '{}')
        if (value) saved[id] = (await vault.encrypt(value)).toString('base64')
        else delete saved[id]
        signal.throwIfAborted()
        await replaceText(file, JSON.stringify(saved))
        return true
      })
    },
    async getSecret(key) {
      const id = digest(key)
      if (!vault) return memory.get(id) ?? ''
      await checkedDirectory(home, true)
      const saved = JSON.parse(await readText(path.join(home, 'secrets.json')) ?? '{}')
      signal.throwIfAborted()
      return saved[id] ? vault.decrypt(Buffer.from(saved[id], 'base64')) : ''
    },
    /** Waits until no other holder has `key`, then returns a lease for unlockSecret. */
    async lockSecret(key) {
      signal.throwIfAborted()
      return acquire(`${scope}\n${digest(key)}`, signal)
    },
    unlockSecret(key, lease) {
      return release(`${scope}\n${digest(key)}`, lease)
    },
  }
}
