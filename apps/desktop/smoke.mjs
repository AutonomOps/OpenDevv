import { _electron as electron } from 'playwright'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

  // Stub only the OS picker. Exercise preload, IPC, grant checks and real
  // file operations in a disposable folder for both installed and dev builds.
  const folder = path.join(profile, 'fixture')
  const source = path.join(folder, 'hello.txt')
  await mkdir(folder)
  await writeFile(source, 'before')
  await writeFile(path.join(folder, '.env'), 'private')
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, folder)
  const grant = await page.evaluate(() => window.opendevvNative.pickFolder())
  assert.ok(grant && !grant.includes(profile))
  const project = await page.evaluate(id => window.opendevvNative.projectId(id), grant)
  assert.match(project, /^native:[a-f0-9]{64}$/)
  await assert.rejects(page.evaluate(id => window.opendevvNative.scan(id), project), /grant access/)
  const entries = await page.evaluate(id => window.opendevvNative.scan(id), grant)
  assert.deepEqual(entries, [{ path: 'hello.txt', size: 6 }])
  const initial = await page.evaluate(id => window.opendevvNative.readFile(id, 'hello.txt'), grant)
  assert.equal(initial, 'before')
  await page.evaluate(id => window.opendevvNative.writeFile(id, 'hello.txt', 'after'), grant)
  assert.equal(await readFile(source, 'utf8'), 'after')
  await writeFile(source, 'independent edit')
  await assert.rejects(page.evaluate(id =>
    window.opendevvNative.writeFile(id, 'hello.txt', 'stale edit'), grant), /File changed/)
  assert.equal(await readFile(source, 'utf8'), 'independent edit')
  await verifyPreview(page)
  await verifyWorker(page)
  await page.getByText('Connect a model', { exact: true }).first().click()
  await page.getByText('Bring your API key', { exact: false }).first().waitFor({ timeout: 7000 })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Connect a model' }).waitFor({ state: 'detached', timeout: 3000 })
  await page.reload()
  await page.getByText('What should we build', { exact: false }).first().waitFor({ timeout: 15_000 })
  assert.equal(await page.evaluate(() => window.opendevvNative.isElectron), true)
  await assert.rejects(page.evaluate(id => window.opendevvNative.scan(id), grant), /grant access/)
  const renewed = await page.evaluate(() => window.opendevvNative.pickFolder())
  assert.notEqual(renewed, grant)
  assert.equal(await page.evaluate(id => window.opendevvNative.projectId(id), renewed), project)
  assert.deepEqual(errors, [])
  console.info('Desktop smoke passed · ' + (packaged ? 'packaged' : 'development') + ' · home visible in ' + ready + 'ms')
} finally {
  await app?.close()
  await rm(profile, { force: true, recursive: true })
}
