import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'
import { createCompanion } from '../companion/index.mjs'
import { createTrialHandler } from '../trial/src/index.js'
import { serveTour } from './tour.js'

const root = await realpath(join(import.meta.dirname, 'dist'))
const port = 3001
const trial = await createTrialHandler()
const browserOnly = process.env.OPENDEVV_BROWSER_ONLY === '1'
const companion = browserOnly ? undefined : createCompanion({ port })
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
  "sandbox allow-scripts", "default-src 'none'", "worker-src blob:", "script-src 'unsafe-inline' 'unsafe-eval' blob:",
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

const server = createServer(async (req, res) => {
  function error(code: number) {
    if (res.headersSent) return res.destroy()
    res.writeHead(code, { 'Content-Type': 'text/plain' })
    res.end('OpenDevv · ' + code)
  }
  try {
    if (!['localhost:3001', '127.0.0.1:3001'].includes(req.headers.host ?? '')) return error(403)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (await companion?.handle(req, res) || await trial(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') return error(405)
    let url: string
    try { url = decodeURIComponent((req.url ?? '/').split('?')[0]) } catch { return error(400) }
    // The filesystem collapses empty segments and may ignore case. Require
    // the preview URL and its iframe policy to identify the same resource.
    if (!url.startsWith('/') || url.includes('//') || /[\\\x00-\x1f]|\/\./.test(url)) return error(400)
    if (url === '/tour' || url.startsWith('/tour/')) {
      res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'")
      return await serveTour(url, req, res)
    }
    // A canonical document URL keeps sibling scripts and topic links under /docs/.
    if (url === '/docs' || url === '/docs/') {
      const search = new URL(req.url ?? '/', 'http://127.0.0.1:3001').search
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
server.listen(port, '127.0.0.1', () => console.info('OpenDevv · http://127.0.0.1:3001'))
function stop() {
  server.close()
  companion?.close()
  void trial.close()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
