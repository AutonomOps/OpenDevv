import { createBridge, type NativeBridge } from '../../packages/runtime/host/bridge'

type Session = { token: string; platform: string }
type Page = Window & { opendevvNative?: NativeBridge }

const key = 'opendevv.local-session'
const page = window as Page
let current: Session | undefined

function clear() {
  current = undefined
  delete page.opendevvNative
  sessionStorage.removeItem(key)
  window.dispatchEvent(new Event('opendevv:disconnected'))
}

// Cookies leak to unrelated services on other ports. Keep the opaque grant in
// this tab, scoped to one origin. Never put it in a URL or a request body.
async function post(route: string, value: unknown, token?: string) {
  const response = await fetch('/__opendevv/' + route, {
    method: 'POST', redirect: 'error', credentials: 'omit', mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(value),
  })
  const result = await response.json()
  if (!response.ok) {
    if (response.status === 401 && token && token === current?.token) clear()
    throw new Error(result.error || 'The local companion is unavailable.')
  }
  // An operation that ran and failed comes back with status 200 and its error (companion/index.mjs).
  if (result && typeof result === 'object' && 'error' in result) throw new Error(String(result.error))
  return result.value
}

function install(session: Session) {
  sessionStorage.setItem(key, session.token)
  current = session
  page.opendevvNative = createBridge(async (method, ...args) => {
    if (session !== current) throw new Error('Reconnect your local companion.')
    return post('invoke', { method, args }, session.token)
  }, session.platform, false)
  window.dispatchEvent(new Event('opendevv:connected'))
  return true
}

if (window === window.top && !page.opendevvNative) {
  Object.defineProperty(window, 'OpenDevvCompanion', {
    value: Object.freeze({
      get connected() { return !!current },
      async connect(code: string) {
        return install(await post('pair', { code: code.trim().toUpperCase() }))
      },
      async resume() {
        if (current) return true
        try {
          const token = sessionStorage.getItem(key)
          if (token) return install(await post('resume', {}, token))
        } catch { /* Browser-only operation remains available on connection loss. */ }
        return false
      },
      async disconnect() {
        const token = current?.token
        clear()
        if (token) await post('disconnect', {}, token)
      },
    }),
  })
}
