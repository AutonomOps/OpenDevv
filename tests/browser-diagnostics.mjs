import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const results = {}
const failures = []
try {
  const page = await browser.newPage()
  await page.route('**/*', route => /^https?:/.test(route.request().url()) &&
    !route.request().url().startsWith('http://127.0.0.1:3001/') ? route.abort() : route.continue())
  page.on('pageerror', error => failures.push(error.message))
  for (const [path, scope] of [['/', 'app'], ['/games', 'games'], ['/Extras - 3D Studio.dc.html', 'extras']]) {
    await page.goto('http://127.0.0.1:3001' + path)
    await page.waitForFunction(scope => scope === 'app' ? window.__opendevv?.ready
      : scope === 'games' ? !!window.OpenDevvGames : !!window.OpenDevv?.extras, scope)
    const methods = await page.evaluate(scope => scope === 'app' ? ['connectSelfTest', 'localFsSelfTest'] :
      scope === 'games' ? ['selfTest'] : Object.keys(window.OpenDevv.extras).filter(name => /selfTest$/i.test(name)), scope)
    for (const name of methods) {
      const key = scope + '.' + name
      const value = await page.evaluate(async ({ scope, name }) => {
        const owner = scope === 'app' ? window.OpenDevvModules.app :
          scope === 'games' ? window.OpenDevvGames : window.OpenDevv.extras
        return scope === 'games' ? owner.selfTest({ games: true }) : owner[name]()
      }, { scope, name }).catch(e => ({ error: e.message }))
      results[key] = value
      if (value?.failed || value?.ok === false || value?.error || !value) failures.push(key)
      console.info(key, value?.passed, value?.failed, value?.ok, value?.error?.slice(0, 150))
    }
  }
  // The 3D Studio self-test draws every robot, tool icon and MCP server tile and checks each picture (studio3d/diag.ts).
  const studio = results['extras.studio3dSelfTest']?.results || []
  for (const kit of ['robots', 'tool', 'mcp'])
    if (!studio.some(r => r.name.startsWith('Renders · ' + kit) && r.ok)) failures.push('extras.studio3dSelfTest renders ' + kit)
} finally {
  await browser.close()
  await mkdir('test-results', { recursive: true })
  await writeFile('test-results/diagnostics.json', JSON.stringify({ results, failures }, null, 2))
}
assert.ok(Object.keys(results).length >= 15)
assert.deepEqual(failures, [])
