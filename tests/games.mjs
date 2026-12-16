import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { games } from './game-cases.mjs'

const base = new URL('http://127.0.0.1:3001/')
const output = 'test-results/games'
const selected = process.argv.slice(2)
const cases = selected.length ? games.filter(game => selected.includes(game.id)) : games
assert.deepEqual(selected.filter(id => !games.some(game => game.id === id)), [], 'Unknown game id')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const failures = []
const results = []
let current = 'shelf'
function record(message) {
  failures.push({ game: current, message: String(message) })
  console.error(current, message)
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(30_000)
  page.on('pageerror', record)
  page.on('console', line => { if (line.type() === 'error') record(line.text()) })
  page.on('response', response => { if (response.status() >= 400) record(response.status() + ' ' + response.url()) })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') record(request.failure()?.errorText + ' ' + request.url())
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== base.origin) {
      record('Unexpected external request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })

  const shelf = page.getByRole('dialog', { name: 'All games', exact: true })
  await page.goto(new URL('games', base).href, { timeout: 20000 })
  // Loading the icon pack updates the shelf. Let that render finish before
  // exercising the real pointer path, especially on software-only displays.
  await page.waitForFunction(() => window.OpenDevvGames?.hub().iconsReady)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.getByRole('button', { name: 'All games', exact: true }).click()
  await shelf.waitFor()
  if (!selected.length) {
    const listed = await shelf.getByRole('button', { name: /, Level 1$/ }).evaluateAll(cards => cards.map(c => c.ariaLabel))
    assert.deepEqual(listed.sort(), games.map(game => game.label + ', Level 1').sort(), 'Missing or duplicate game case')
  }

  // Some games draw their own HUD. Read their published stats as well as checking the live board.
  const stat = (key, value, comparison = 'exact') => page.waitForFunction(({ key, value, comparison }) => {
    const row = window.OpenDevvGames.hub().session.stats.find(item => item.k === key)
    const actual = parseInt(row?.v, 10)
    return comparison === 'atLeast' ? actual >= value : actual === value
  }, { key, value, comparison })

  for (const { id, label, play } of cases) {
    current = id
    const start = failures.length
    const dialog = page.getByRole('dialog', { name: label, exact: true })
    const board = dialog.locator('[data-bb-host]')
    try {
      await shelf.getByRole('button', { name: label + ', Level 1', exact: true }).click()
      await page.waitForFunction(() => {
        const session = window.OpenDevvGames.hub().session
        return session?.error || document.querySelector('[data-bb-host] canvas')
      })
      assert.equal(await page.evaluate(() => window.OpenDevvGames.hub().session.error), '')
      await board.waitFor()
      const rect = await board.boundingBox()
      assert.ok(rect.width > 160 && rect.height > 160, 'The game has no usable playing area')
      assert.equal(await page.evaluate(() => window.OpenDevvGames.store.recent()[0]), id)
      await play({ board, dialog, page, stat })
      if (process.env.OPENDEVV_CAPTURE) await dialog.screenshot({ path: output + '/' + id + '.png' })
    } catch (error) {
      record(error.message)
      console.error(await dialog.innerText({ timeout: 500 }).catch(() => 'Play dialog unavailable'))
    } finally {
      if (await dialog.isVisible()) await page.keyboard.press('Escape')
      await board.waitFor({ state: 'detached' })
      await shelf.waitFor()
      assert.equal(await page.evaluate(() => window.OpenDevvGames.hub().session), null, 'The game session survived close')
      results.push({ id, label, passed: failures.length === start })
      console.info(failures.length === start ? 'PASS' : 'FAIL', label)
    }
  }
  current = 'shelf'
  await shelf.getByRole('button', { name: 'Close', exact: true }).click()
  await shelf.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'All games', exact: true }).waitFor()
  assert.deepEqual(failures, [])
} catch (error) {
  if (!failures.length) record(error.message)
  throw error
} finally {
  await browser.close()
  await writeFile(output + '/report.json', JSON.stringify({ results, failures }, null, 2))
}
