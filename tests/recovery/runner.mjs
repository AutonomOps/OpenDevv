// Execute domain tests in the browser and native renderer with the same
// language runtime, URL policy and storage APIs used by the application.
import { chromium, _electron as electron } from 'playwright'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir, platform, arch } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { preparePageChecks } from './pages.mjs'
import { checkGames } from './games.mjs'
import { checkWorkbench } from './workbench.mjs'
import { checkShell } from './shell.mjs'

const host = process.argv[2]
assert.ok(['web', 'desktop'].includes(host), 'Choose web or desktop')
const files = (await readdir(import.meta.dirname)).filter(n => n.endsWith('.cases.mjs')).sort()
assert.ok(files.length)
const desktop = resolve('apps/desktop')
const profile = await mkdtemp(join(tmpdir(), 'opendevv-recovery-'))
const rows = []
const errors = []
const failures = []
function recordFailure(error) {
  failures.push(error)
  errors.push(error instanceof Error ? error.message : String(error))
}

// page.evaluate has no Playwright timeout. A suspended renderer can also
// stop its own timers, so enforce the outer deadline in the test process.
async function bounded(file, run, timeout = process.env.CI ? 600_000 : 300_000) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Recovery deadline exceeded in ' + file)), timeout)
  })
  try { return await Promise.race([run(), limit]) }
  finally { clearTimeout(timer) }
}

let driver
try {
  const remote = host === 'web'
  if (remote) await import('./templates.mjs')
  driver = remote
    ? await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
    : await electron.launch({
        executablePath: createRequire(join(desktop, 'package.json'))('electron'),
        args: [desktop, '--user-data-dir=' + profile],
        env: { ...process.env, HOME: profile, USERPROFILE: profile },
      })
  const page = remote ? await driver.newPage() : await driver.firstWindow()
  page.on('pageerror', e => errors.push(e.message))
  if (remote) await page.goto('http://127.0.0.1:3001/')
  await page.waitForFunction(() => window.__opendevv?.ready)
  assert.equal(await page.evaluate(() => !!window.opendevvNative?.isElectron), !remote)
  const environment = [platform(), arch(), await page.evaluate(() => navigator.userAgent)].join(' ')
  function record(row, test) {
    assert.ok(!rows.some(other => other.name === row.name), row.name)
    rows.push({ ...row, test, host, environment })
    if (row.result !== 'pass') errors.push(row)
  }
  for (const filename of files) {
    const test = 'tests/recovery/' + filename
    // Bundle the actual implementation together with its assertions. Do not
    // add debug exports to the shipped application or weaken the host CSP.
    const { outputFiles } = await build({
      entryPoints: [test], platform: 'browser', format: 'iife', globalName: 'cases',
      bundle: true, write: false,
    })
    const results = await bounded(test, () =>
      page.evaluate('(() => {\n' + outputFiles[0].text + '\nreturn cases.run()\n})()'))
    assert.ok(results.length > 0, test)
    for (const row of results) record(row, test)
  }
  page.setDefaultTimeout(process.env.CI ? 30_000 : 8000)
  // The standalone layout checks resize the host. Keep them last.
  for (const [file, check] of [
    ['shell.mjs', checkShell], ['games.mjs', checkGames],
    ['workbench.mjs', checkWorkbench],
  ]) {
    for (const row of await bounded(file, () => check(page))) record(row, 'tests/recovery/' + file)
  }
  // Each page needs three navigations. Bound those together so a slow early
  // page cannot consume a later page's deadline or erase its predecessors.
  const checks = await bounded('pages.mjs setup', () => preparePageChecks(page))
  assert.ok(checks.length)
  for (const { name, run } of checks) {
    if (process.env.CI) console.info(host, 'checking', name)
    record(await bounded('pages.mjs / ' + name, run, process.env.CI ? 180_000 : 90_000), 'tests/recovery/pages.mjs')
  }
} catch (error) {
  // A failed navigation or bundle can interrupt the suite before a row exists.
  // Keep the failure in the report as well as the process exit status.
  recordFailure(error)
} finally {
  // A crashed host can reject close(). Still remove the disposable profile
  // and replace any earlier success report with this run's diagnostics.
  try { await driver?.close() } catch (error) { recordFailure(error) }
  try { await rm(profile, { recursive: true, force: true }) } catch (error) { recordFailure(error) }
  try {
    await mkdir('test-results', { recursive: true })
    await writeFile('test-results/recovery-' + host + '.json', JSON.stringify({ rows, errors }, null, 2))
  } catch (error) { recordFailure(error) }
}
if (failures.length) throw new AggregateError(failures, 'Recovery suite interrupted')
assert.deepEqual(errors, [])
console.info(host, rows.length, 'recovery scenarios passed')
