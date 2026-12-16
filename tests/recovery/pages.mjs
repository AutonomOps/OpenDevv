import assert from 'node:assert/strict'
import { expectations } from '../route-expectations.mjs'

// Check standalone pages with working storage, an unavailable storage API,
// and a fresh navigation after recovery. No app code or test hooks ship.
const routes = Object.keys(expectations).filter(name => name.startsWith('docs/') || [
  'OpenDevv Landing', 'Features', 'Model_integrations', 'Graph Guide', 'Design Library',
  'Theme Gallery', 'Icon Picker', 'Animation Picker', 'Charts', 'Chat Visuals Kitchensink',
  'Studio Widgets Kitchensink', 'Code Widgets', 'assets/3d/3d_objects_gallery', 'Glossy 3D Assets',
].includes(name.replace(/\.dc\.html$/, '')))

export async function checkPages(page) {
  const base = new URL('/', page.url())
  const sentinel = 'unrelated-storage-check'
  await page.evaluate(k => localStorage.setItem(k, 'retained'), sentinel)
  await page.addInitScript(() => {
    if (location.search !== '?storage=blocked') return
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, { get() { throw new DOMException('Storage disabled', 'SecurityError') } })
    }
  })
  const rows = []
  for (const route of routes) {
    const url = new URL(route, base)
    const name = 'Standalone ' + route.replace(/\.dc\.html$/, '')
    const storage = () => page.evaluate(() => {
      try {
        return JSON.stringify([localStorage, sessionStorage].map(store =>
          Object.keys(store).sort().map(key => [key, store.getItem(key)])))
      } catch (e) {
        if (e.name === 'SecurityError') return null
        throw e
      }
    })
    const before = await storage()
    async function inspect(phase, blocked = false) {
      const expected = phase + ' ' + name + ' page assertions with storage ' + (blocked ? 'blocked' : 'available')
      try {
        await page.goto(url.href + (blocked ? '?storage=blocked' : ''))
        await page.locator('#dc-root').waitFor({ state: 'visible' })
        assert.equal((await storage()) === null, blocked)
        await expectations[route](page)
        assert.equal(await page.locator('.sc-logic-error').count(), 0)
        // The desktop preload exists on app pages. Authorization lives in
        // the main process, which must refuse requests outside a workspace.
        if (base.protocol === 'app:') {
          const reason = await page.evaluate(() => window.opendevvNative.scan('unused')
            .then(() => 'Allowed', e => e.message))
          assert.match(reason, /Untrusted native caller/)
        } else {
          assert.equal(await page.evaluate(() => !!window.opendevvNative), false)
        }
        const text = await page.locator('#dc-root').innerText()
        assert.ok(text.trim())
        return { ok: true, expected, observed: phase + ' passed ' + route + ' with ' + text.length + ' characters' }
      } catch (e) {
        return { ok: false, expected, observed: phase + ' ' + route + ' ' + e.message }
      }
    }
    const normal = await inspect('Initial')
    const unavailable = await inspect('Restricted', true)
    const recovery = await inspect('Restored')
    const unchanged = before === await storage()
    const writes = { ok: unchanged, expected: 'No browser storage changes', observed: 'Same keys and values = ' + unchanged }
    const result = [normal, unavailable, recovery, writes].every(s => s.ok) ? 'pass' : 'fail'
    rows.push({ name, normal, unavailable, recovery, writes, result })
  }
  return rows
}
