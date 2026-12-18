import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, _electron as electron } from 'playwright'

// The web server under test. OPENDEVV_BASE points every web check at another build of the same app.
export const BASE = process.env.OPENDEVV_BASE || 'http://127.0.0.1:3001/'
// The desktop app serves the same pages from its own scheme.
export const DESKTOP_ORIGIN = 'app://opendevv'

/** The host named by the first argument: web (the default) or desktop. */
export function hostArg() {
  const host = process.argv[2] || 'web'
  assert.ok(['web', 'desktop'].includes(host), 'Pass web or desktop')
  return host
}

const launchChrome = () => chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })

// Each launch gets its own disposable profile, so nothing reads or keeps the developer's data. The host refuses a
// data directory behind a symbolic link (macOS's temporary folder is one), so the profile is its real path.
async function launchDesktop() {
  const profile = await realpath(await mkdtemp(join(tmpdir(), 'opendevv-host-')))
  const desktop = resolve('apps/desktop')
  try {
    const app = await electron.launch({
      executablePath: createRequire(join(desktop, 'package.json'))('electron'),
      args: [desktop, '--user-data-dir=' + profile],
      env: { ...process.env, HOME: profile, USERPROFILE: profile },
    })
    return { app, profile }
  } catch (error) {
    await rm(profile, { recursive: true, force: true })
    throw error
  }
}

const ready = page => page.waitForFunction(() => window.__opendevv?.ready)

// Keep every cross-host check isolated from the developer's profile.
export async function exerciseHost(host, check) {
  assert.ok(['web', 'desktop'].includes(host), 'Pass web or desktop')
  let driver
  let profile
  try {
    if (host === 'web') driver = await launchChrome()
    else ({ app: driver, profile } = await launchDesktop())
    const page = host === 'web' ? await driver.newPage() : await driver.firstWindow()
    if (host === 'web') await page.goto(BASE)
    await ready(page)
    assert.equal(await page.evaluate(() => !!window.opendevvNative?.isElectron), host === 'desktop')
    await check(page, host, driver)
  } finally {
    try { await driver?.close() } finally { if (profile) await rm(profile, { recursive: true, force: true }) }
  }
}

/**
 * Fresh app pages on one host, for checks that need several windows. On the web each page has its own browser
 * context; on the desktop each page is a new launch of the app on a new profile. Either way no storage carries over
 * from one page to the next, and `close(page)` ends what `open` started.
 *
 * `open` sizes the viewport, adds `init` scripts ([function, argument] pairs, run before the app's own scripts), a
 * context-wide `route` handler and a `setup(page, app)` callback (to listen for page errors, say; `app` is the
 * Electron application on the desktop and null on the web), then loads the app and waits until it is ready. The desktop app has already loaded its first page when it starts, so it reloads once to
 * apply them.
 */
export async function hostPages(host) {
  assert.ok(['web', 'desktop'].includes(host), 'Pass web or desktop')
  const browser = host === 'web' ? await launchChrome() : null
  const owners = new Map()
  async function open(width, height, { init = [], route, setup } = {}) {
    let page
    if (host === 'web') {
      const context = await browser.newContext({ viewport: { width, height } })
      owners.set(context, () => context.close())
      for (const [script, arg] of init) await context.addInitScript(script, arg)
      if (route) await context.route('**/*', route)
      page = await context.newPage()
      await setup?.(page, null)
      await page.goto(BASE + 'OpenDevv.dc.html')
    } else {
      const { app, profile } = await launchDesktop()
      page = await app.firstWindow()
      owners.set(page, async () => {
        try { await app.close() } finally { await rm(profile, { recursive: true, force: true }) }
      })
      await ready(page)
      await page.setViewportSize({ width, height })
      for (const [script, arg] of init) await app.context().addInitScript(script, arg)
      if (route) await app.context().route('**/*', route)
      await setup?.(page, app)
      await page.reload()
    }
    await ready(page)
    assert.equal(await page.evaluate(() => !!window.opendevvNative?.isElectron), host === 'desktop')
    return page
  }
  async function close(page) {
    const owner = host === 'web' ? page.context() : page
    const end = owners.get(owner)
    owners.delete(owner)
    await end?.()
  }
  async function closeAll() {
    try {
      for (const end of [...owners.values()]) await end().catch(() => {})
      owners.clear()
    } finally {
      await browser?.close()
    }
  }
  return { host, origin: host === 'web' ? new URL(BASE).origin : DESKTOP_ORIGIN, open, close, closeAll }
}
