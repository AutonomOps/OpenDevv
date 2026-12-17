import assert from 'node:assert/strict'
import { expectations } from '../route-expectations.mjs'

// Check standalone pages with working storage, an unavailable storage API,
// and a fresh navigation after recovery. No app code or test hooks ship.
const routes = Object.keys(expectations).filter(name => name.startsWith('docs/') || [
  'Features', 'Model_integrations', 'Graph Guide', 'Design Library',
  'Theme Gallery', 'Icon Picker', 'Animation Picker', 'Charts', 'Chat Visuals Kitchensink',
  'Studio Widgets Kitchensink', 'Code Widgets', 'assets/3d/3d_objects_gallery', 'Glossy 3D Assets',
].includes(name.replace(/\.dc\.html$/, '')))

const landing = 'OpenDevv Landing.dc.html'

async function checkLanding(page, narrow) {
  // Sticky navigation must stay reachable without scrolling horizontally.
  await page.evaluate(() => document.fonts.ready)
  const layout = await page.evaluate(() => {
    const bounds = element => {
      const { left, right, width, height } = element.getBoundingClientRect()
      return { left, right, width, height }
    }
    return {
      // The emulated viewport includes classic scrollbars. Keep layout and
      // overflow checks tied to the actual space available to page content.
      viewportWidth: window.innerWidth,
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      heading: bounds(document.querySelector('header h1')),
      links: [...document.querySelectorAll('nav a')].filter(a =>
        ['Features', 'Docs', 'Start building'].includes(a.innerText.trim())).map(a => {
          const { x, y, width, height } = a.getBoundingClientRect()
          return { ...bounds(a), reachable: a.contains(document.elementFromPoint(x + width / 2, y + height / 2)) }
        }),
    }
  })
  assert.equal(layout.scrollWidth, layout.width)
  assert.ok(layout.heading.width >= Math.min(280, layout.width - 48))
  assert.equal(layout.links.length, 3)
  for (const link of layout.links) assert.ok(link.reachable)
  if (narrow) {
    assert.equal(layout.viewportWidth, 320)
    const watch = page.locator('nav a[href="#video"]')
    await watch.click()
    await page.waitForFunction(() => location.hash === '#video' &&
      document.getElementById('video').getBoundingClientRect().top < innerHeight)
  }
  for (const box of [layout.heading, ...layout.links]) {
    assert.ok(box.left >= -1 && box.right <= layout.width + 1 && box.width > 0 && box.height > 0)
  }
  return layout.width
}

export async function preparePageChecks(page) {
  const base = new URL('/', page.url())
  const sentinel = 'unrelated-storage-check'
  await page.evaluate(k => localStorage.setItem(k, 'retained'), sentinel)
  await page.addInitScript(() => {
    if (location.search !== '?storage=blocked') return
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, { get() { throw new DOMException('Storage disabled', 'SecurityError') } })
    }
  })
  // Run the narrow navigation last so renderer emulation cannot affect other pages.
  return [...routes, landing, landing].map((route, index) => {
    const narrow = index === routes.length + 1
    const name = narrow ? 'Narrow landing navigation' : 'Standalone ' + route.replace(/\.dc\.html$/, '')
    return { name, run: () => checkRoute(route, narrow, name) }
  })

  async function checkRoute(route, narrow, name) {
    if (narrow) await page.setViewportSize({ width: 320, height: 800 })
    const url = new URL(route, base)
    const storage = () => page.evaluate(onLanding => {
      try {
        return JSON.stringify([localStorage, sessionStorage].map(store => {
          const keys = Object.keys(store).sort()
          // The landing tour intentionally saves its playback position each
          // second. Validate it separately so slow font loads are harmless.
          const cursor = 'opendevv.landing.video.t'
          if (onLanding && store === localStorage && keys.includes(cursor)) {
            const value = store.getItem(cursor)
            if (!value.trim() || !(Number(value) >= 0 && Number(value) < 30)) throw new Error('Invalid tour position')
            keys.splice(keys.indexOf(cursor), 1)
          }
          return keys.map(key => [key, store.getItem(key)])
        }))
      } catch (e) {
        if (e.name === 'SecurityError') return null
        throw e
      }
    }, route === landing)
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
        const width = route === landing ? await checkLanding(page, narrow) : null
        const text = await page.locator('#dc-root').innerText()
        assert.ok(text.trim())
        return { ok: true, expected, observed: phase + ' passed ' + route + ' with ' + text.length + ' characters' +
          (width ? ' at ' + width + 'px' : '') }
      } catch (e) {
        return { ok: false, expected, observed: phase + ' ' + route + ' ' + e.message }
      }
    }
    const normal = await inspect('Initial')
    const unavailable = await inspect('Restricted', true)
    const recovery = await inspect('Restored')
    const unchanged = before === await storage()
    const writes = { ok: unchanged, expected: route === landing ? 'Only the playback position may change' :
      'No browser storage changes', observed: 'Same protected keys and values = ' + unchanged }
    const result = [normal, unavailable, recovery, writes].every(s => s.ok) ? 'pass' : 'fail'
    return { name, normal, unavailable, recovery, writes, result }
  }
}
