// Exercise the actual scroll states in both shells. The connection dialog
// can switch between a long catalogue and a short route without a model key.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, _electron as electron } from 'playwright'

const host = process.argv[2]
assert.ok(['web', 'desktop'].includes(host), 'Pass web or desktop')
const profile = await mkdtemp(join(tmpdir(), 'opendevv-scroll-'))
const desktop = resolve('apps/desktop')
let driver
try {
  driver = host === 'web'
    ? await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
    : await electron.launch({
        executablePath: createRequire(join(desktop, 'package.json'))('electron'),
        args: [desktop, '--user-data-dir=' + profile],
        env: { ...process.env, HOME: profile, USERPROFILE: profile },
      })
  const page = host === 'web' ? await driver.newPage() : await driver.firstWindow()
  if (host === 'web') await page.goto('http://127.0.0.1:3001/')
  await page.waitForFunction(() => window.__opendevv?.ready)
  assert.equal(await page.evaluate(() => !!window.opendevvNative?.isElectron), host === 'desktop')
  const snapshot = () => page.evaluate(() => {
    const { ws, sessions, running } = window.__opendevv
    return [ws.id, ws.revision, [...ws.cur], sessions.length, running]
  })
  const before = await snapshot()
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  const pane = dialog.locator('[data-connect-scroll]')
  const edges = async (position, expected) => {
    await pane.evaluate((el, fraction) => {
      // Clamp at the true bottom. The reported heights round to CSS pixels
      // and can undershoot by half a pixel on a high-density display.
      el.scrollTop = fraction === 1 ? el.scrollHeight : (el.scrollHeight - el.clientHeight) * fraction
    }, position)
    // Chromium samples scroll-state during layout. Wait for the actual
    // position and its painted edges together, even in a background window.
    await page.waitForFunction(([fraction, overflow, top, bottom]) => {
      const el = document.querySelector('[data-connect-scroll]')
      const extent = el.scrollHeight - el.clientHeight
      const shadow = edge => getComputedStyle(el, edge).boxShadow !== 'none'
      return Math.abs(el.scrollTop - extent * fraction) <= 1 && (extent > 0) === overflow &&
        shadow('::before') === top && shadow('::after') === bottom
    }, [position, ...expected], { timeout: 5000 }).catch(async error => {
      console.error(host, position, await pane.evaluate(el => ({
        extent: el.scrollHeight - el.clientHeight, position: el.scrollTop, scale: devicePixelRatio,
        top: getComputedStyle(el, '::before').boxShadow, bottom: getComputedStyle(el, '::after').boxShadow,
      })))
      throw error
    })
  }
  for (const theme of ['light', 'dark']) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion })
      const change = page.getByLabel('Switch to ' + theme + ' theme', { exact: true })
      if (await change.isVisible()) await change.click()
      await page.locator('html[data-theme="' + theme + '"]').waitFor()
      await page.getByTitle('Model and provider').click()
      await dialog.getByText('Classic', { exact: true }).click()
      await dialog.locator('[data-connect-card="ollama"]').waitFor()
      await edges(0, [true, false, true])
      await edges(.5, [true, true, true])
      await edges(1, [true, true, false])
      await dialog.getByText('Route map', { exact: true }).click()
      await dialog.getByText('Trial', { exact: true }).first().click()
      await edges(0, [false, false, false])
      await dialog.getByText('Classic', { exact: true }).click()
      await dialog.locator('[data-connect-card="ollama"]').waitFor()
      await edges(0, [true, false, true])
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      assert.deepEqual(await snapshot(), before)
      console.log(host, theme, reducedMotion, 'top middle bottom short restored, workspace unchanged')
    }
  }
} finally {
  try { await driver?.close() } finally { await rm(profile, { recursive: true, force: true }) }
}
