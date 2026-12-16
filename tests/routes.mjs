import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { expectations } from './route-expectations.mjs'

const base = 'http://127.0.0.1:3001/'
const output = 'test-results/routes'
const capture = process.env.OPENDEVV_CAPTURE === '1'
await mkdir(output, { recursive: true })
const routes = JSON.parse(await readFile('apps/web/dist/routes.json', 'utf8'))
assert.deepEqual([...routes].sort(), Object.keys(expectations).sort(),
  'Each built template must have exactly one browser acceptance check')
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const findings = []
const work = [...routes]
async function inspect() {
  while (work.length) {
    const route = work.shift()
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(process.env.CI ? 30_000 : 6000)
    const errors = new Set()
    const external = new Set()
    const record = error => errors.add(String(error).slice(0, 250))
    page.on('pageerror', record)
    page.on('console', line => { if (line.type() === 'error') record(line.text()) })
    page.on('response', r => { if (r.status() >= 400) record(r.status() + ' ' + r.url()) })
    page.on('requestfailed', r => {
      if (r.failure()?.errorText !== 'net::ERR_ABORTED') record(r.failure()?.errorText + ' ' + r.url())
    })
    await page.route('**/*', request => {
      const url = new URL(request.request().url())
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        if (url.origin !== new URL(base).origin) {
          external.add(url.origin)
          return request.abort()
        }
      }
      return request.continue()
    })
    let body = ''
    let readyMs = null
    const started = performance.now()
    try {
      await page.goto(base + route.split('/').map(encodeURIComponent).join('/'), { timeout: 20000 })
      await page.evaluate(() => document.fonts.ready)
      // Rendered wrappers can be empty while a child loads. The games suggestion
      // also deliberately waits several seconds before showing its first text.
      await page.waitForFunction(() => document.querySelector('#dc-root')?.innerText.trim(), null, { timeout: process.env.CI ? 30_000 : 12000 })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      body = (await page.locator('body').innerText()).trim()
      readyMs = Math.round(performance.now() - started)
      if (/^((.+ )?failed to start|TypeError|ReferenceError)/i.test(body)) record(body)
      if (capture) {
        await page.screenshot({ path: output + '/' + route.replaceAll('/', '-') + '.png', animations: 'disabled', timeout: 10000 })
      }
      await expectations[route](page)
      assert.equal(await page.locator('.sc-logic-error').count(), 0, 'A nested component failed to render')
      assert.deepEqual([...external], [], 'The route attempted a network request outside the local app')
    } catch (error) { record(error.message) }
    finally { await page.close() }
    const row = { route, readyMs, errors: [...errors], external: [...external], text: body.slice(0, 100), characters: body.length }
    findings.push(row)
    if (errors.size) console.error(route, row.errors[0])
  }
}
try {
  // Animated WebGL pages share a compositor. Keep software rendering in
  // CI and frame capture isolated from work in neighboring contexts.
  await Promise.all(Array.from({ length: capture || process.env.CI ? 1 : 3 }, inspect))
} finally {
  await browser.close()
  await writeFile(output + '/report.json', JSON.stringify(findings.sort((a,b) => a.route.localeCompare(b.route)), null, 2))
}
assert.equal(findings.length, routes.length)
assert.equal(findings.filter(row => row.errors.length).length, 0)
console.info('All ' + findings.length + ' template routes passed their browser acceptance checks.')
