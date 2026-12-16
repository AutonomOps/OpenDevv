import { _electron as electron } from 'playwright'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { verifyPreview, verifyWorker } from './preview-smoke.mjs'
import { ENTRY } from './protocol.mjs'

// Supplying a packaged executable exercises the installed resource paths too.
// Keep all browser data, host memory and window bounds in the disposable profile.
const packaged = process.argv[2]
const profile = await mkdtemp(path.join(os.tmpdir(), 'opendevv-smoke-'))
const errors = []
let app
try {
  const start = performance.now()
  app = await electron.launch({
    executablePath: packaged ? path.resolve(packaged) : createRequire(import.meta.url)('electron'),
    args: [...(packaged ? [] : [import.meta.dirname]), '--user-data-dir=' + profile],
    env: { ...process.env, HOME: profile, USERPROFILE: profile },
  })
  const page = await app.firstWindow()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', line => { if (line.type() === 'error') errors.push(line.text()) })
  await page.getByText('What should we build', { exact: false }).first().waitFor({ timeout: 15_000 })
  const ready = Math.round(performance.now() - start)
  assert.equal(page.url(), ENTRY)
  const prefs = await app.evaluate(({ BrowserWindow }) => {
    const { contextIsolation, sandbox, nodeIntegration } = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
    return { contextIsolation, sandbox, nodeIntegration }
  })
  assert.deepEqual(prefs, { contextIsolation: true, sandbox: true, nodeIntegration: false })
  const details = await page.evaluate(async () => ({
    node: typeof window.require, desktop: window.opendevvNative.isElectron,
    runtimes: await window.opendevvNative.runtime.detect(),
    blocked: await window.opendevvNative.scan('/').then(() => false, () => true),
  }))
  assert.equal(details.node, 'undefined')
  assert.equal(details.desktop, true)
  assert.equal(details.blocked, true)
  assert.deepEqual(Object.keys(details.runtimes).sort(), ['claude-code', 'codex'])
  await verifyPreview(page)
  await verifyWorker(page)
  await page.getByText('Connect a model', { exact: true }).first().click()
  await page.getByText('Bring your API key', { exact: false }).first().waitFor({ timeout: 7000 })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Connect a model' }).waitFor({ state: 'detached', timeout: 3000 })
  await page.reload()
  await page.getByText('What should we build', { exact: false }).first().waitFor({ timeout: 15_000 })
  assert.equal(await page.evaluate(() => window.opendevvNative.isElectron), true)
  assert.deepEqual(errors, [])
  console.info('Desktop smoke passed · ' + (packaged ? 'packaged' : 'development') + ' · home visible in ' + ready + 'ms')
} finally {
  await app?.close()
  await rm(profile, { force: true, recursive: true })
}
