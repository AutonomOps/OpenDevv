import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { get } from 'node:http'
import { join } from 'node:path'
import { IDENTITY_PATH, stateDir, verifyIdentity } from './identity.mjs'

// Port policy shared by the launcher, the web server and the local companion.
// Port 3000 belongs to other local tools, so OpenDevv never binds it. The
// development server owns 3001. The launcher reuses a matching OpenDevv found
// there and otherwise serves from the port it used last, or from the first
// free port in 3002 to 3099.
export const RESERVED_PORT = 3000
export const DEFAULT_PORT = 3001
export const FIRST_FALLBACK_PORT = 3002
export const LAST_FALLBACK_PORT = 3099
// Windows refuses ports in its reserved ranges with EACCES.
const RESERVED_CODES = new Set(['EACCES', 'EADDRNOTAVAIL'])
const LAST_PORT_FILE = 'last-port'
const isFallback = port => Number.isInteger(port) && port >= FIRST_FALLBACK_PORT && port <= LAST_FALLBACK_PORT

/** Returns the port as a number. Throws for port 3000 and for values outside
 * the unprivileged range, so no caller can bind them by accident. */
export function checkPort(value) {
  const port = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (port === RESERVED_PORT) throw new RangeError('OpenDevv never uses port 3000. Choose another port.')
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new RangeError('Choose a port from 1024 to 65535, other than 3000.')
  }
  return port
}

/** Classifies a loopback port without keeping a connection open: 'opendevv'
 * when this user's OpenDevv answers the identity challenge with the expected
 * mode and version, 'other' when it answers with another mode or version,
 * 'free' when nothing listens there and 'busy' for any other program. */
export function probePort(port, { dir = stateDir(), mode, version, timeout = 1500 } = {}) {
  const nonce = randomBytes(32).toString('hex')
  return new Promise(resolve => {
    const request = get({ host: '127.0.0.1', port, path: IDENTITY_PATH + '?nonce=' + nonce, agent: false, timeout }, response => {
      if (response.statusCode !== 200) {
        response.resume()
        return resolve('busy')
      }
      let text = ''
      response.setEncoding('utf8')
      response.on('data', chunk => {
        text += chunk
        if (text.length > 65_536) request.destroy(new Error('Unexpected response size.'))
      })
      response.on('end', async () => {
        try {
          const answer = JSON.parse(text)
          if (!(await verifyIdentity({ dir, port, nonce, answer }))) return resolve('busy')
          resolve(answer.mode === mode && answer.version === version ? 'opendevv' : 'other')
        } catch { resolve('busy') }
      })
      response.on('error', () => resolve('busy'))
    })
    request.on('timeout', () => request.destroy(new Error('No answer from port ' + port + '.')))
    request.on('error', error => resolve(error.code === 'ECONNREFUSED' ? 'free' : 'busy'))
  })
}

/** The port the launcher used last, when it is still a fallback port. */
export async function readLastPort(dir) {
  try {
    const port = Number((await readFile(join(dir, LAST_PORT_FILE), 'utf8')).trim())
    return isFallback(port) ? port : undefined
  } catch { return undefined }
}

/** Remembers a fallback port, so the next launch tries it first and the
 * browser finds that address's settings again. Other ports are ignored. */
export async function rememberPort(dir, port) {
  if (!isFallback(port)) return
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await writeFile(join(dir, LAST_PORT_FILE), port + '\n', { mode: 0o600 })
  } catch { /* A read-only folder only loses the preference. */ }
}

/** Reuses a running OpenDevv of the same mode and version, or starts a new
 * server through `start(port)`. An explicit port is the only candidate.
 * Otherwise 3001 is reused but never bound, because the development server
 * owns it, then the `last` port and the rest of 3002 to 3099 are tried in
 * turn. A port taken between the probe and the listen call is skipped, and so
 * is an automatic port that the system reserves. */
export async function reuseOrStart({
  port, last, start, mode, version, dir, probe = candidate => probePort(candidate, { dir, mode, version }),
}) {
  const explicit = port !== undefined
  const fallback = Array.from({ length: LAST_FALLBACK_PORT - FIRST_FALLBACK_PORT + 1 }, (_, i) => FIRST_FALLBACK_PORT + i)
  const ordered = isFallback(last) ? [last, ...fallback.filter(candidate => candidate !== last)] : fallback
  const candidates = explicit ? [checkPort(port)] : [DEFAULT_PORT, ...ordered]
  let state
  for (const candidate of candidates) {
    state = await probe(candidate)
    if (state === 'opendevv') return { port: candidate, reused: true }
    if (state !== 'free' || (!explicit && candidate === DEFAULT_PORT)) continue
    try {
      return { port: candidate, reused: false, server: await start(candidate) }
    } catch (error) {
      if (error?.code !== 'EADDRINUSE' && (explicit || !RESERVED_CODES.has(error?.code))) throw error
    }
  }
  if (explicit && state === 'other') {
    throw new Error('Port ' + candidates[0] + ' runs another version or mode of OpenDevv. Stop it or choose another port with --port.')
  }
  throw new Error(explicit
    ? 'Port ' + candidates[0] + ' is in use by another program. Choose another port with --port.'
    : 'Ports ' + FIRST_FALLBACK_PORT + ' to ' + LAST_FALLBACK_PORT + ' are in use or reserved. Choose a free port with --port.')
}
