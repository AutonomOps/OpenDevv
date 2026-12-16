import { createHash } from 'node:crypto'
import path from 'node:path'
import { checkedDirectory, readText, replaceText, serialized } from './files.mjs'

const tables = new Set(['memory', 'context', 'sessions'])
function digest(input) {
  if (typeof input !== 'string' || !input || input.length > 1024) throw new Error('Invalid storage key.')
  return createHash('sha256').update(input).digest('hex')
}

export function createStore(home, vault, signal) {
  const memory = new Map()
  signal.addEventListener('abort', () => memory.clear(), { once: true })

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
  }
}
