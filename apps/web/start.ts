import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'
import { createIdentity } from '../cli/lib/identity.mjs'
import { checkPort } from '../cli/lib/ports.mjs'
import { createCompanion } from '../companion/index.mjs'
import { createTrialHandler } from '../trial/src/index.js'
import { serveTour } from './tour.js'

export interface ServerOptions {
  /** The built renderer, normally apps/web/dist. */
  root: string
  /** The offline tour player. Without it, /tour answers 404. */
  tourDir?: string
  /** The compiled companion bridge. Defaults to the companion's build output. */
  bridgePath?: string
  /** A loopback port other than 3000. Defaults to 3001. */
  port?: number
  /** Serve without the local companion. */
  browserOnly?: boolean
  /** The version the launcher must match to reuse this server. */
  version: string
  /** Where to save the key that identifies this server to the launcher.
   * Defaults to OPENDEVV_STATE_DIR or the user's launcher state folder. */
  stateDir?: string
}

export interface RunningServer {
  /** The address to open, such as http://127.0.0.1:3001/ */
  url: string
  port: number
  /** Stops accepting requests and closes the companion and the trial. */
  stop(): Promise<void>
}

const types: Record<string, string> = {
  '.json': 'application/json', '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.md': 'text/plain', '.LICENSE': 'text/plain', '.txt': 'text/plain',
}
const routes = new Map([
  ['/', 'index.html'], ['/classic', 'OpenDevv-v0.dc.html'],
  ['/features', 'Features.dc.html'], ['/home', 'OpenDevv Landing.dc.html'],
  ['/games', 'Beat Boredom.dc.html'], ['/graph', 'Graph Guide.dc.html'],
])
const previewPolicy = [
  "sandbox allow-scripts allow-forms", "default-src 'none'", "worker-src blob:", "script-src 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:", "media-src data: blob:",
  "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ')
const policy = [
  "default-src 'self'", "script-src 'self' blob: 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
  "img-src 'self' data: blob: https:", "worker-src 'self' blob:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:* blob: data:",
  "frame-src 'self' data: blob: https:", "frame-ancestors 'self'", "base-uri 'none'",
  "object-src 'none'", "form-action 'self'",
].join('; ')

/** Serves the built renderer on 127.0.0.1, with the local companion unless
 * `browserOnly` is set. Resolves once the port is bound. If the port cannot
 * be bound, releases the companion and the trial and rejects with the listen
 * error, so a caller can try another port. */
export async function startServer({
  root: directory, tourDir, bridgePath, port = 3001, browserOnly = false, version, stateDir,
}: ServerOptions): Promise<RunningServer> {
  checkPort(port)
  const root = await realpath(directory)
  const tour = tourDir && await realpath(tourDir).catch(() => undefined)
  const trial = await createTrialHandler()
  // Print the pairing code only once this server owns the port, so a port
  // the launcher skips never shows a code that cannot be used.
  let listening = false
  let pairing: string | undefined
  const companion = browserOnly ? undefined : createCompanion({
    port, bridge: bridgePath, announce: line => { if (listening) console.info(line); else pairing = line },
  })
  const identity = createIdentity({ port, version, mode: browserOnly ? 'browser-only' : 'companion', dir: stateDir })
  const origin = 'http://127.0.0.1:' + port
  const hosts = ['localhost:' + port, '127.0.0.1:' + port]

  const server = createServer(async (req, res) => {
    function error(code: number) {
      if (res.headersSent) return res.destroy()
      res.writeHead(code, { 'Content-Type': 'text/plain' })
      res.end('OpenDevv · ' + code)
    }
    try {
      if (!hosts.includes(req.headers.host ?? '')) return error(403)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      if (identity.handle(req, res) || await companion?.handle(req, res) || await trial(req, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') return error(405)
      let url: string
      try { url = decodeURIComponent((req.url ?? '/').split('?')[0]) } catch { return error(400) }
      // The filesystem collapses empty segments and may ignore case. Require
      // the preview URL and its iframe policy to identify the same resource.
      if (!url.startsWith('/') || url.includes('//') || /[\\\x00-\x1f]|\/\./.test(url)) return error(400)
      if (url === '/tour' || url.startsWith('/tour/')) {
        if (!tour) return error(404)
        res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'")
        return await serveTour(tour, url, req, res)
      }
      // A canonical document URL keeps sibling scripts and topic links under /docs/.
      if (url === '/docs' || url === '/docs/') {
        const search = new URL(req.url ?? '/', origin).search
        res.writeHead(302, { Location: '/docs/Docs.dc.html' + search })
        return res.end()
      }
      if (url === '/favicon.ico') { res.writeHead(204); return res.end() }
      const name = routes.get(url) || url.slice(1)
      const preview = name === 'preview.html'
      if (name.toLowerCase() === 'preview.html' && (!preview || req.headers['sec-fetch-dest'] !== 'iframe')) return error(403)
      const type = types[extname(name)]
      if (!type) return error(404)
      const file = await realpath(join(root, name))
      if (!file.startsWith(root + sep) || file !== join(root, name)) return error(403)
      const bytes = await readFile(file)
      res.writeHead(200, {
        'Content-Security-Policy': preview ? previewPolicy : policy,
        'Content-Type': type + (type.startsWith('text/') ? '; charset=utf-8' : ''),
        'Content-Length': bytes.length, 'Cache-Control': 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : bytes)
    } catch (e) {
      error((e as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500)
    }
  })

  let stopped: Promise<void> | undefined
  function stop() {
    stopped ??= new Promise<void>(resolve => {
      server.close(() => resolve())
      companion?.close()
      void trial.close()
    }).then(() => identity.remove())
    return stopped
  }

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        resolve()
      })
    })
  } catch (error) {
    companion?.close()
    await trial.close()
    throw error
  }
  listening = true
  if (pairing) console.info(pairing)
  // Only the server that owns the port saves its key.
  await identity.publish().catch(error => console.warn('OpenDevv · A later launch cannot reuse this server: ' + error.message))
  console.info('OpenDevv · ' + origin)
  return { url: origin + '/', port, stop }
}
