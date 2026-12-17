import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

// A running server proves to the launcher that it is this user's OpenDevv.
// Once it owns its port, the server saves a random key in a folder that only
// the user can read. The launcher sends a fresh nonce to /__opendevv/identity
// and accepts the answer only when it is an HMAC, under the key saved for
// that port, of the nonce, the port, the server's mode and its version. The
// key never leaves the folder. A listener that relays the challenge to an
// OpenDevv on another port gets an answer bound to that port and its key.

export const IDENTITY_PATH = '/__opendevv/identity'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const HEX = /^[a-f0-9]{64}$/
const keyFile = (dir, port) => join(dir, port + '.key')
const proof = (key, { nonce, port, mode, version }) =>
  createHmac('sha256', key).update(JSON.stringify(['opendevv-identity', nonce, port, mode, version])).digest('hex')

/** The launcher's state folder. OPENDEVV_STATE_DIR wins, so tests and scripts
 * stay out of the user's profile. */
export function stateDir(env = process.env, platform = process.platform, home = homedir()) {
  if (env.OPENDEVV_STATE_DIR) return env.OPENDEVV_STATE_DIR
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'OpenDevv Launcher')
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'OpenDevv Launcher')
  const state = env.XDG_STATE_HOME && isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : join(home, '.local', 'state')
  return join(state, 'opendevv-launcher')
}

/** Reads a key from a regular file that belongs to this user and that nobody
 * else can read or change. Anything else, or no file, gives undefined. */
async function readKey(file) {
  let handle
  try {
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    const info = await handle.stat()
    if (!info.isFile() || (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0))) return undefined
    const text = (await handle.readFile('utf8')).trim()
    return HEX.test(text) ? Buffer.from(text, 'hex') : undefined
  } catch {
    return undefined
  } finally {
    await handle?.close()
  }
}

/** The server's half. `handle` answers GET /__opendevv/identity?nonce=<64 hex>
 * from loopback callers. The server checks the Host header before calling it.
 * `publish` saves the key once the port is bound. `remove` deletes it while
 * it is still this server's. */
export function createIdentity({ port, mode, version, dir = stateDir() }) {
  const key = randomBytes(32)
  const file = keyFile(dir, port)
  return {
    handle(req, res) {
      if (!req.url?.startsWith(IDENTITY_PATH)) return false
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname !== IDENTITY_PATH) return false
      const nonce = url.searchParams.get('nonce') ?? ''
      const status = !LOOPBACK.has(req.socket.remoteAddress ?? '') ? 403 : req.method !== 'GET' ? 405 : HEX.test(nonce) ? 200 : 400
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(status === 200 ? { mode, version, proof: proof(key, { nonce, port, mode, version }) } : { error: status }))
      return true
    },
    async publish() {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const temp = file + '.' + randomBytes(6).toString('hex')
      try {
        await writeFile(temp, key.toString('hex') + '\n', { mode: 0o600, flag: 'wx' })
        await rename(temp, file)
      } finally {
        await rm(temp, { force: true })
      }
    },
    async remove() {
      try {
        if ((await readKey(file))?.equals(key)) await rm(file, { force: true })
      } catch { /* A key left behind only fails later challenges. */ }
    },
  }
}

/** The launcher's half: true when `answer` proves that the server on `port`
 * holds the key saved for that port in `dir`. */
export async function verifyIdentity({ dir, port, nonce, answer }) {
  const { mode, version, proof: given } = answer ?? {}
  if (typeof mode !== 'string' || typeof version !== 'string' || typeof given !== 'string') return false
  const key = await readKey(keyFile(dir, port))
  if (!key) return false
  const expected = Buffer.from(proof(key, { nonce, port, mode, version }), 'hex')
  const actual = Buffer.from(given, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
