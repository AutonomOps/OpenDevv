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

  // The launcher's ring, at both of its sizes (the small one is below 560 px): each of the ten originals must be on
  // screen and on top where it sits. The "All games" label beside the open launcher takes no clicks
  // (pointer-events: none), so elementFromPoint alone would look through it. The check makes the launcher's other
  // layers hit-testable for a moment, so it sees what paints over a game, not only what takes its clicks.
  const launcher = page.locator('[data-bb-fab]')
  await launcher.click()
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport)
    // The hub re-renders the ring after the resize event: wait until every bubble has its pose for this size, then
    // for the moves to end.
    await page.waitForFunction(() => {
      const hub = window.OpenDevvGames.hub(), layer = [...document.querySelector('[data-bb-fab]').parentElement.children]
      const pose = document.createElement('i').style
      return hub.orbit && hub.view().orbitItems.every(o => {
        pose.transform = o.tf
        return layer.find(el => el.ariaLabel === o.name)?.style.transform === pose.transform
      }) && document.getAnimations().every(a => !(a instanceof CSSTransition) || a.playState === 'finished')
    })
    const hidden = await page.evaluate(() => {
      const layer = [...document.querySelector('[data-bb-fab]').parentElement.children]
      const passive = layer.filter(el => el.style.pointerEvents === 'none' && getComputedStyle(el).opacity !== '0')
      const bubbles = window.OpenDevvGames.LEGACY.map(({ name }) => layer.find(el => el.ariaLabel === name))
      passive.forEach(el => { el.style.pointerEvents = 'auto' })
      try {
        return window.OpenDevvGames.LEGACY.map(({ name }, i) => {
          const bubble = bubbles[i]
          if (!bubble) return name + ' is missing'
          const box = bubble.getBoundingClientRect(), r = box.width / 2, x = box.left + r, y = box.top + r
          if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) return name + ' is off screen'
          // the centre and 8 points near the rim, at 0.85 of the radius. Neighbouring games overlap a little at their
          // rims by design, so a hit on another game's bubble does not count.
          const covers = [[0, 0], ...[0, 45, 90, 135, 180, 225, 270, 315].map(d => [0.85 * Math.cos(d * Math.PI / 180), 0.85 * Math.sin(d * Math.PI / 180)])]
            .map(([dx, dy]) => document.elementFromPoint(x + dx * r, y + dy * r))
            .filter(hit => !bubbles.some(b => b?.contains(hit)))
          return covers.length ? name + ' is covered by ' + (covers[0]?.textContent.trim() || covers[0]?.tagName || 'nothing') : ''
        }).filter(Boolean)
      } finally {
        passive.forEach(el => { el.style.pointerEvents = 'none' })
      }
    })
    assert.deepEqual(hidden, [], 'A game in the launcher ring is hidden at ' + viewport.width + ' px')
  }
  // The second click on the launcher opens All games, which lists Tower Stacker in full view.
  await launcher.click()
  await shelf.waitFor()
  const tower = shelf.getByRole('button', { name: 'Tower Stacker, Level 1', exact: true })
  assert.ok(await tower.evaluate(card => {
    const box = card.getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight && card.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }), 'All games does not show Tower Stacker')
  await page.keyboard.press('Escape')
  await shelf.waitFor({ state: 'detached' })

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
