import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const ENTRY = 'app://opendevv/index.html'
const BRIDGE_PAGES = new Set(['/index.html', '/OpenDevv.dc.html', '/OpenDevv-v0.dc.html'])

// The preview runs generated code in an opaque origin with no native bridge,
// network, subframes or access to the renderer's origin-bound storage.
const PREVIEW_POLICY = [
  "sandbox allow-scripts allow-forms", "default-src 'none'", "worker-src blob:", "script-src 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:", "media-src data: blob:",
  "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ')

const POLICY = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "script-src 'self' blob: 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https:",
  "media-src 'self' blob: data: https:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data: https: http://localhost:* http://127.0.0.1:*",
  "frame-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ')

export function localPath(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'app:' || url.host !== 'opendevv' || url.username || url.password) return null
    const pathname = decodeURIComponent(url.pathname)
    if (!pathname.startsWith('/') || /[\\:\0]/.test(pathname) ||
        pathname.slice(1).split('/').some(part => !part || part.startsWith('.'))) return null
    return pathname
  } catch { return null }
}

export function trustedPage(url) {
  return BRIDGE_PAGES.has(localPath(url))
}

async function resource(root, route) {
  const file = path.join(root, route)
  if (await realpath(file) !== file || !(await stat(file)).isFile()) throw new Error('Invalid local resource.')
  return file
}

export async function prepareRenderer(directory, net) {
  const root = await realpath(directory)
  const pages = JSON.parse(await readFile(await resource(root, 'routes.json'), 'utf8'))
  if (!Array.isArray(pages) || !pages.includes('OpenDevv.dc.html')) throw new Error('Invalid application routes.')
  const routes = new Set(['/index.html', ...pages.map(page => '/' + page)])
  for (const file of [...routes, '/dist/opendevv.js', '/vendor/react.js', '/vendor/react-dom.js', '/vendor/connection.js']) {
    if (localPath('app://opendevv' + file) !== file) throw new Error('Invalid renderer resource.')
    await resource(root, file)
  }
  function canNavigate(url) { return routes.has(localPath(url)) }

  async function handle(req) {
    const route = localPath(req.url)
    if (!route || !['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 403 })
    try {
      const file = await resource(root, route)
      const response = await net.fetch(pathToFileURL(file).href, { method: req.method })
      const headers = new Headers(response.headers)
      headers.set('Content-Security-Policy', route === '/preview.html' ? PREVIEW_POLICY : POLICY)
      headers.set('X-Content-Type-Options', 'nosniff')
      headers.set('Referrer-Policy', 'no-referrer')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  }
  return { canNavigate, handle }
}
