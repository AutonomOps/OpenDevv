import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createHost } from '../../packages/runtime/host/index.mjs'
import { checkPort, DEFAULT_PORT } from '../cli/lib/ports.mjs'
import * as operator from './operator.mjs'

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const IDLE = 30 * 60_000
const LIMIT = 18 * 1024 * 1024

function digest(data) { return createHash('sha256').update(data).digest() }

async function body(req) {
  let bytes = 0
  const chunks = []
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > LIMIT) throw new Error('Local request exceeds 18 MiB.')
    chunks.push(chunk)
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid local request.')
  return data
}

/** Installed ahead of static file serving on the loopback web listener. The
 * companion deliberately opens no second port, including for development.
 * The launcher passes its own port and the location of the compiled bridge. */
export function createCompanion({
  port = DEFAULT_PORT, announce = console.info, controls = operator,
  bridge = new URL('./build/bridge.js', import.meta.url),
} = {}) {
  checkPort(port)
  const allowed = new Set(['localhost', '127.0.0.1', '[::1]'].map(name => name + ':' + port))
  let pairingHash, session, closed = false, failures = 0, blockedUntil = 0

  function announceCode() {
    const code = randomBytes(6).toString('hex').toUpperCase()
    pairingHash = digest(code)
    announce('OpenDevv · One-time pairing code ' + code)
  }
  function revoke() {
    session?.host.close()
    session = undefined
  }
  function expire() {
    if (session && session.expires <= Date.now()) revoke()
  }
  const timer = setInterval(expire, 30_000)
  timer.unref()
  announceCode()

  function rotate() {
    const token = randomBytes(32).toString('hex')
    session.tokenHash = digest(token)
    return { token, platform: process.platform }
  }

  async function handle(req, res) {
    if (!req.url?.startsWith('/__opendevv/')) return false
    const route = req.url.split('?', 1)[0].slice('/__opendevv/'.length)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    function reply(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(status === 200 ? { value: data } : { error: data }))
      return true
    }
    const { host, origin } = req.headers
    if (closed || !LOOPBACK.has(req.socket.remoteAddress) || !allowed.has(host)) return reply(403, 'Local access only.')
    if (route === 'bridge.js' && req.method === 'GET') {
      try {
        const script = await readFile(bridge)
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        res.end(script)
        return true
      } catch { return reply(503, 'Run pnpm build to compile the local bridge.') }
    }
    if (req.method !== 'POST' || origin !== 'http://' + host ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
        req.headers['content-type']?.split(';', 1)[0] !== 'application/json') {
      return reply(403, 'Use the local OpenDevv web page.')
    }

    try {
      const data = await body(req)
      if (closed) return reply(403, 'Companion stopped.')
      expire()
      if (route === 'pair') {
        if (Date.now() < blockedUntil) return reply(429, 'Wait one minute before pairing again.')
        if (typeof data.code !== 'string' || !timingSafeEqual(digest(data.code), pairingHash)) {
          if (++failures >= 5) { failures = 0; blockedUntil = Date.now() + 60_000 }
          return reply(401, 'Invalid pairing code. Use the latest code in the terminal.')
        }
        failures = 0
        revoke()
        session = { origin, host: createHost({ ...controls, companionPort: port }), expires: Date.now() + IDLE }
        announceCode()
        return reply(200, rotate())
      }
      const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1]
      if (!token || session?.origin !== origin || !timingSafeEqual(digest(token), session.tokenHash)) {
        return reply(401, 'Session expired. Pair again in Settings.')
      }
      session.expires = Date.now() + IDLE
      if (route === 'resume') return reply(200, rotate())
      if (route === 'disconnect') { revoke(); return reply(200, true) }
      if (route === 'invoke') {
        const active = session
        let value, failure
        try { value = await active.host.invoke(data.method, data.args) }
        catch (error) {
          // A call the host cannot take is a bad request (400 below). An operation that ran and failed is its answer,
          // as over the desktop app's IPC: the page probes a file it is about to create, and the host says it does
          // not exist. A 400 for that put "Failed to load resource" in the console once per new file.
          if (error?.request) throw error
          failure = String(error?.message || error)
        }
        if (active !== session) return reply(401, 'Session revoked.')
        if (failure === undefined) return reply(200, value)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: failure }))
        return true
      }
      return reply(404, 'Unknown companion operation.')
    } catch (error) {
      return reply(400, error instanceof SyntaxError ? 'Invalid JSON.' : error.message)
    }
  }

  return {
    handle,
    close() { closed = true; clearInterval(timer); revoke() },
  }
}
