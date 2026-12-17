import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, opendir, realpath, rename, unlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const SKIP = new Set([
  'node_modules', 'dist', 'build', '.next', '.nuxt', '.cache', 'coverage', 'vendor', '__pycache__',
  '.venv', 'venv', 'target', '.idea', '.vscode', 'out', '.turbo', '.parcel-cache',
])
const PROTECTED = /^(?:\.git|git~\d+|\.opendevv|\.ssh|\.gnupg|\.aws|\.npmrc|\.netrc|\.env(?:\..*)?|id_(?:rsa|dsa|ed25519)|.*\.(?:key|pem|pfx|p12)|.*\.opendevv-[\w-]+\.tmp)$/i
const MAX_TEXT_BYTES = 8 * 1024 * 1024
// The model APIs take about 5 MB of base64 per image; 3.5 MiB of bytes stays under that once encoded.
export const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024
// The image formats every model API takes, told apart by their leading bytes, never by the file name.
const IMAGE_TYPES = [
  ['image/png', b => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a],
  ['image/jpeg', b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', b => b.length > 6 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))],
  ['image/webp', b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
]

export function validName(name) {
  // Reject aliases on Windows too, including NTFS streams and reserved devices.
  return name.length > 0 && !/[. ]$|[\\:\x00-\x1f\x7f]/.test(name) &&
    !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name) && !PROTECTED.test(name.normalize('NFKC'))
}

function parseRelative(name) {
  if (typeof name !== 'string' || name.length > 4096) throw new Error('Invalid workspace path.')
  const parts = name.split('/')
  if (parts.length > 128 || !parts.every(validName)) throw new Error('Invalid or protected workspace path.')
  return parts
}

async function info(file) {
  try { return await lstat(file, { bigint: true }) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

export async function checkedDirectory(dir, create = false) {
  if (create) {
    try { await mkdir(dir, { mode: 0o700 }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
  }
  const st = await info(dir)
  if (!st?.isDirectory() || await realpath(dir) !== dir) throw new Error('Unsafe or missing directory.')
  return st
}

async function inspect(file) {
  const st = await info(file)
  if (!st) return null
  if (!st.isFile() || st.nlink !== 1n || await realpath(file) !== file) {
    throw new Error('Only regular, unlinked files are supported.')
  }
  if (st.size > MAX_TEXT_BYTES) throw new Error('File exceeds 8 MiB.')
  return st
}

function same(a, b) {
  return (!a && !b) || (a && b && a.dev === b.dev && a.ino === b.ino && a.ctimeNs === b.ctimeNs)
}

export async function readText(file, expected = undefined) {
  const st = expected === undefined ? await inspect(file) : expected
  if (!st) return null
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | constants.O_NONBLOCK)
  try {
    if (!same(st, await handle.stat({ bigint: true }))) throw new Error('File changed before reading.')
    const bytes = await handle.readFile()
    if (bytes.includes(0)) throw new Error('Binary files cannot be opened as text.')
    // Preserve the BOM. The workspace remembers it and the original line endings.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } finally { await handle.close() }
}

/** A regular, unlinked image file as { mime, data (base64), bytes }. */
export async function readImageFile(file) {
  const st = await info(file)
  if (!st) throw new Error('File does not exist.')
  if (!st.isFile() || st.nlink !== 1n || await realpath(file) !== file) {
    throw new Error('Only regular, unlinked files are supported.')
  }
  if (st.size > MAX_IMAGE_BYTES) throw new Error('Images up to 3.5 MiB can be viewed. Make a smaller copy first.')
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | constants.O_NONBLOCK)
  try {
    if (!same(st, await handle.stat({ bigint: true }))) throw new Error('File changed before reading.')
    // Read one byte past the size seen, never more, so a file that grows meanwhile cannot pass the cap.
    const buffer = Buffer.alloc(Number(st.size) + 1)
    let length = 0
    for (;;) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length)
      length += bytesRead
      if (!bytesRead || length === buffer.length) break
    }
    if (length !== Number(st.size)) throw new Error('File changed before reading.')
    const bytes = buffer.subarray(0, length)
    const type = IMAGE_TYPES.find(([, is]) => is(bytes))
    if (!type) throw new Error('Only PNG, JPEG, GIF and WebP images can be viewed.')
    return { mime: type[0], data: bytes.toString('base64'), bytes: bytes.length }
  } finally { await handle.close() }
}

export async function replaceText(file, text, expected = undefined) {
  if (typeof text !== 'string' || text.includes('\0') || !text.isWellFormed() || Buffer.byteLength(text) > MAX_TEXT_BYTES) {
    throw new Error('Provide valid UTF-8 text up to 8 MiB.')
  }
  const st = expected === undefined ? await inspect(file) : expected
  const parent = path.dirname(file)
  await checkedDirectory(parent)
  const temp = path.join(parent, '.opendevv-' + randomUUID() + '.tmp')
  const handle = await open(temp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(text, 'utf8')
      if (st) await handle.chmod(Number(st.mode & 0o777n))
      await handle.sync()
    } finally { await handle.close() }
    await checkedDirectory(parent)
    if (!same(st, await inspect(file))) throw new Error('File changed during the edit. Read it again.')
    await rename(temp, file)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
}

// Competing native windows in one process must never commit simultaneous
// writes to the same destination. Reads of unrelated files stay parallel.
const pending = new Map()
export async function serialized(key, job) {
  const previous = pending.get(key) || Promise.resolve()
  const task = previous.then(job, job)
  pending.set(key, task)
  try { return await task }
  finally { if (pending.get(key) === task) pending.delete(key) }
}

export function workspaceFiles(pick, signal) {
  const grants = new Map()
  signal.addEventListener('abort', () => grants.clear(), { once: true })

  async function grantFor(token) {
    signal.throwIfAborted()
    const grant = grants.get(token)
    if (!grant) throw new Error('Open the project folder again to grant access.')
    const current = await checkedDirectory(grant.dir)
    signal.throwIfAborted()
    if (grant.dev !== current.dev || grant.ino !== current.ino) {
      grants.delete(token)
      throw new Error('The selected folder has been replaced. Reopen the project.')
    }
    return grant
  }

  async function rootFor(token) {
    return (await grantFor(token)).dir
  }

  async function locate(token, relative, create = false) {
    const parts = parseRelative(relative)
    let dir = await rootFor(token)
    const name = parts.pop()
    for (const segment of parts) {
      dir = path.join(dir, segment)
      await checkedDirectory(dir, create)
    }
    signal.throwIfAborted()
    return path.join(dir, name)
  }

  async function mutate(token, relative, text, remove) {
    const file = await locate(token, relative, !remove)
    return serialized(file, async () => {
      await locate(token, relative)
      const observed = grants.get(token).observed
      const st = await inspect(file)
      if (!same(observed.get(relative), st)) throw new Error('File changed or was never read. Read it again.')
      signal.throwIfAborted()
      if (remove) {
        if (st) await unlink(file)
        observed.delete(relative)
      } else {
        await replaceText(file, text, st)
        observed.set(relative, await inspect(file))
      }
      return true
    })
  }

  return {
    rootFor,
    async projectId(token) {
      // A project may be reopened under a fresh grant. Include the directory
      // identity so replacing a folder at the same path starts a new project.
      const { dir, dev, ino } = await grantFor(token)
      return 'native:' + createHash('sha256').update(`${dir}\0${dev}\0${ino}`).digest('hex')
    },
    async pickFolder() {
      const chosen = await pick(signal)
      if (!chosen) return null
      const dir = await realpath(chosen)
      if (dir === path.parse(dir).root || dir === await realpath(os.homedir()) ||
          dir.split(path.sep).some(part => PROTECTED.test(part))) {
        throw new Error('Select an individual project folder.')
      }
      const { dev, ino } = await checkedDirectory(dir)
      signal.throwIfAborted()
      for (const [key, grant] of grants) {
        if (grant.dir === dir && grant.dev === dev && grant.ino === ino) return key
      }
      // Preserve the display name without revealing the absolute path.
      const token = randomUUID() + '/' + path.basename(dir)
      grants.set(token, { dir, dev, ino, observed: new Map() })
      return token
    },
    async scan(token) {
      const root = await rootFor(token)
      const files = []
      let visited = 0
      async function walk(dir, prefix, depth) {
        await checkedDirectory(dir)
        for await (const entry of await opendir(dir)) {
          signal.throwIfAborted()
          if (files.length >= 4000 || ++visited > 50000) return
          if (!validName(entry.name)) continue
          const child = path.join(dir, entry.name)
          const relative = prefix + entry.name
          if (entry.isDirectory() && depth < 127 && !SKIP.has(entry.name)) {
            await walk(child, relative + '/', depth + 1)
          } else if (entry.isFile()) {
            const st = await info(child)
            if (st?.isFile() && st.nlink === 1n) files.push({ path: relative, size: Number(st.size) })
          }
        }
      }
      await walk(root, '', 0)
      return files.sort((a, b) => a.path.localeCompare(b.path))
    },
    async readFile(token, relative) {
      const file = await locate(token, relative)
      const st = await inspect(file)
      const text = await readText(file, st)
      signal.throwIfAborted()
      grants.get(token).observed.set(relative, st)
      if (text === null) throw new Error('File does not exist.')
      return text
    },
    async readImage(token, relative) {
      const image = await readImageFile(await locate(token, relative))
      signal.throwIfAborted()
      return image
    },
    writeFile: (token, relative, text) => mutate(token, relative, text, false),
    deleteFile: (token, relative) => mutate(token, relative, undefined, true),
  }
}
