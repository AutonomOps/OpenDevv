import http from 'node:http'
import { randomUUID } from 'node:crypto'

/** Browser sign-in for MCP servers that use OAuth (harness/src/mcp/oauth.ts runs the flow in the renderer).
 *
 * oauthListen asks the operator, then binds an ephemeral port on 127.0.0.1 only and returns the redirect URI.
 * oauthOpen hands the authorization URL to the system browser through the trusted `openExternal`, and only a URL
 * whose redirect_uri is this listener's; its `state` becomes the one state the listener accepts. oauthWait resolves
 * with the callback URL. The listener accepts exactly one GET to /callback with that state from 127.0.0.1, answers
 * with a short page and closes; any other request is refused and does not use it up. An unused listener closes after
 * five minutes, and every listener closes with the host. */
const TIMEOUT_MS = 5 * 60_000
// A companion sends oauthWait and oauthOpen as separate requests, so a finished sign-in waits a moment to be read.
const KEEP_MS = 60_000
const MAX_OPEN = 4
const LOOPBACK = new Set(['127.0.0.1', '::ffff:127.0.0.1'])

const page = message => '<!doctype html><html lang="en"><meta charset="utf-8"><title>OpenDevv sign-in</title>' +
  '<body style="font:15px/1.5 system-ui,sans-serif;margin:48px;color:#1f2937"><p>' + message + '</p></body></html>'
const DONE = page('OpenDevv has your sign-in reply. You can close this tab.')
const FAILED = page('The sign-in did not finish. You can close this tab and return to OpenDevv.')

export function oauthCallbacks({ approve, openExternal, signal, timeout = TIMEOUT_MS }) {
  const listeners = new Map()

  /** Settles one sign-in and closes its port. The outcome stays readable for KEEP_MS. */
  function finish(entry, error, href) {
    if (entry.settled) return false
    entry.settled = true
    clearTimeout(entry.timer)
    entry.server.close()
    entry.server.closeIdleConnections?.()
    if (error) entry.fail(error)
    else entry.done(href)
    entry.timer = setTimeout(() => listeners.delete(entry.id), KEEP_MS)
    entry.timer.unref?.()
    return true
  }
  signal.addEventListener('abort', () => {
    for (const entry of listeners.values()) finish(entry, new Error('The sign-in stopped because OpenDevv closed.'))
    for (const entry of listeners.values()) clearTimeout(entry.timer)
    listeners.clear()
  }, { once: true })

  function serve(entry, req, res) {
    const reply = (status, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, {
        'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer', connection: 'close',
      })
      res.end(body)
    }
    const port = entry.server.address()?.port
    if (entry.settled) return reply(410, 'This sign-in is finished.')
    // Only a GET from a loopback peer, addressed to the IP literal and this port, is accepted. The Host check
    // refuses DNS rebinding; the state check below ties the request to this sign-in.
    if (req.method !== 'GET' || !LOOPBACK.has(req.socket.remoteAddress) || req.headers.host !== '127.0.0.1:' + port) {
      return reply(400, 'Bad request.')
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1:' + port)
    if (url.pathname !== '/callback') return reply(404, 'Not found.')
    if (!entry.state || url.searchParams.get('state') !== entry.state) {
      return reply(400, 'This sign-in reply does not match. Start the sign-in again from OpenDevv.')
    }
    res.once('finish', () => entry.server.closeAllConnections?.())
    reply(200, url.searchParams.has('error') ? FAILED : DONE, 'text/html; charset=utf-8')
    finish(entry, null, url.href)
  }

  const busy = () => [...listeners.values()].filter(entry => !entry.settled).length >= MAX_OPEN

  async function oauthListen(label, address = '') {
    if (typeof label !== 'string' || !label.trim() || label.length > 200) throw new Error('Name the server to sign in to.')
    if (typeof address !== 'string' || address.length > 2048) throw new Error('Invalid server address.')
    if (busy()) throw new Error('Too many sign-ins are in progress.')
    await approve('Sign in to an MCP server in your browser?', {
      server: label.trim(),
      ...(address && { address }),
      callback: 'One request to http://127.0.0.1 on a free port, for at most five minutes',
    }, signal)
    // Other sign-ins may have started while the operator was deciding.
    if (busy()) throw new Error('Too many sign-ins are in progress.')
    const entry = { id: randomUUID(), label: label.trim(), address, state: '', settled: false, redirectUri: '', timer: null }
    entry.result = new Promise((resolve, reject) => { entry.done = resolve; entry.fail = reject })
    entry.result.catch(() => {})
    entry.server = http.createServer((req, res) => serve(entry, req, res))
    // The slot is taken before the port opens, so sign-ins approved together still count against MAX_OPEN.
    listeners.set(entry.id, entry)
    try {
      await new Promise((resolve, reject) => {
        entry.server.once('error', reject)
        entry.server.listen(0, '127.0.0.1', resolve)
      })
      if (signal.aborted) throw new Error('OpenDevv is closing.')
    } catch (error) {
      listeners.delete(entry.id)
      entry.server.close()
      throw error
    }
    entry.redirectUri = 'http://127.0.0.1:' + entry.server.address().port + '/callback'
    entry.timer = setTimeout(() => finish(entry, new Error('The sign-in timed out. Start it again.')), timeout)
    entry.timer.unref?.()
    return { id: entry.id, redirectUri: entry.redirectUri }
  }

  async function oauthOpen(id, href) {
    const entry = listeners.get(id)
    if (!entry || entry.settled || entry.state) throw new Error('Unknown or used sign-in.')
    if (typeof href !== 'string' || href.length > 8192 || !URL.canParse(href)) throw new Error('Invalid sign-in address.')
    const url = new URL(href)
    const local = url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    if ((url.protocol !== 'https:' && !local) || url.username || url.password) throw new Error('The sign-in address must use HTTPS.')
    // RFC 6749 section 3.1: an authorization endpoint has no fragment, and a fragment is where launch tricks hide.
    if (url.hash || href.includes('#')) throw new Error('The sign-in address must not have a fragment.')
    const state = url.searchParams.get('state') || ''
    if (url.searchParams.get('redirect_uri') !== entry.redirectUri || !state || state.length > 512) {
      throw new Error('The sign-in address does not belong to this sign-in.')
    }
    if (typeof openExternal !== 'function') throw new Error('This host cannot open a browser.')
    // The sign-in page is chosen by the server's metadata, so the operator sees where it is before it opens.
    entry.state = state
    try {
      await approve('Open this sign-in page in your browser?', {
        server: entry.label,
        ...(entry.address && { address: entry.address }),
        'sign-in page': url.origin,
      }, signal)
    } catch (error) {
      finish(entry, new Error('The sign-in was not opened.'))
      throw error
    }
    let opened = false
    try {
      opened = (await openExternal(url.href)) !== false
    } catch { /* reported below */ }
    if (!opened) {
      finish(entry, new Error('Could not open the browser.'))
      throw new Error('Could not open the browser.')
    }
    return true
  }

  /** The callback URL. Reading a finished sign-in forgets it. */
  function oauthWait(id) {
    const entry = listeners.get(id)
    if (!entry) throw new Error('Unknown or finished sign-in.')
    return entry.result.finally(() => {
      clearTimeout(entry.timer)
      listeners.delete(id)
    })
  }

  function oauthClose(id) {
    const entry = listeners.get(id)
    if (!entry) return false
    finish(entry, new Error('The sign-in was cancelled.'))
    clearTimeout(entry.timer)
    listeners.delete(id)
    return true
  }

  return { oauthListen, oauthOpen, oauthWait, oauthClose }
}
