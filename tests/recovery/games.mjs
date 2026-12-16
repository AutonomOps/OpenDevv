import assert from 'node:assert/strict'
import { games } from '../game-cases.mjs'

const progress = 'opendevv.games.v1'
const ball = 'burp:bb-ball:v1'
const tips = 'burp:tips:v1'
const keys = [progress, ball, tips]
const snapshot = page => page.evaluate(() => ({
  local: { ...localStorage }, session: { ...sessionStorage },
}))

// Fruit first appears after the game has advanced its simulation. A fixed
// number of mouse events can finish before that first toss on Electron.
async function sliceFruit(page, board) {
  const { x, y, width, height } = await board.boundingBox()
  const line = y + height * 0.65
  await page.mouse.move(x + 5, line)
  await page.mouse.down()
  try {
    for (let frame = 0; frame < 180; frame++) {
      await page.mouse.move(x + (frame % 2 ? 5 : width - 5), line)
      const score = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
        const row = window.OpenDevvGames.hub().session.stats.find(stat => stat.k === 'Score')
        resolve(parseInt(row?.v, 10))
      })))
      if (score > 0) return
    }
    assert.fail('Fruit Slash did not score after 180 frames of swiping')
  } finally {
    await page.mouse.up()
  }
}

// Only the active title may add a record. A full progress store still has
// to support the same moves in memory without altering the saved history.
function checkWrites(id, before, after, blocked) {
  const expected = { ...before.local }
  if (!blocked) {
    const previous = JSON.parse(expected[progress] || 'null') ||
      { v: 1, games: {}, sound: true, streak: { days: 0, last: '' }, recent: [] }
    const saved = JSON.parse(after.local[progress])
    const current = saved.games[id]
    assert.equal(current.lastLevel, id === 'rope-rescue' ? 2 : 1)
    if (id === 'rope-rescue') {
      assert.equal(current.wins, 1)
      assert.equal(current.level, 2)
      assert.equal(current.levelStars['1'], current.stars)
      assert.ok(current.stars >= 1 && current.stars <= 3)
      assert.equal(saved.streak.days, 1)
      previous.streak = saved.streak
    } else {
      assert.equal(current.level, 1)
      assert.equal(current.plays, 0)
      assert.equal(current.stars, 0)
    }
    previous.games[id] = current
    previous.recent = [id, ...previous.recent].slice(0, 12)
    assert.deepEqual(saved, previous)
    expected[progress] = after.local[progress]
  }
  if (id === 'power-bricks') {
    // The interaction chooses the second ball and dismisses its move tip.
    expected[ball] = '1'
    assert.deepEqual(JSON.parse(after.local[tips]), { 'power-bricks': { move: 1 } })
    expected[tips] = after.local[tips]
  }
  assert.deepEqual(after, { local: expected, session: before.session })
}

export async function checkGames(page) {
  const workspace = page.url()
  const original = await snapshot(page)
  const shelf = page.getByRole('dialog', { name: 'All games', exact: true })
  // The maze uses a different engine. Its deterministic simulation and
  // canvas checks live with the other domain assertions.
  const titles = games.filter(game => game.id !== 'pacman-opendevv')
  const rows = titles.map(({ label }) => ({ name: label + ' gameplay with a full progress store' }))
  const stat = (key, value, comparison) => page.waitForFunction(({ key, value, comparison }) => {
    const row = window.OpenDevvGames.hub().session.stats.find(item => item.k === key)
    const actual = parseInt(row?.v, 10)
    return comparison === 'atLeast' ? actual >= value : actual === value
  }, { key, value, comparison })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    for (const phase of ['normal', 'unavailable', 'recovery']) {
      const blocked = phase === 'unavailable'
      // Each pass starts from a fresh document so a previous run's cached
      // levels and the quota fault cannot leak into the next pass.
      await page.evaluate(names => names.forEach(key => localStorage.removeItem(key)), keys)
      await page.goto(new URL('/Beat Boredom.dc.html', workspace).href)
      await page.waitForFunction(() => window.OpenDevvGames?.hub().iconsReady)
      const quota = await page.evaluateHandle(({ blocked, progress }) => {
        const set = Storage.prototype.setItem
        const denied = []
        if (blocked) Storage.prototype.setItem = function (key, value) {
          if (this === localStorage && key === progress) {
            denied.push(JSON.parse(value).recent[0])
            throw new DOMException('Progress store full', 'QuotaExceededError')
          }
          return set.call(this, key, value)
        }
        return denied
      }, { blocked, progress })
      await page.getByRole('button', { name: 'All games', exact: true }).click()
      await shelf.waitFor()
      for (const [index, { id, label, play }] of titles.entries()) {
        const row = rows[index]
        const dialog = page.getByRole('dialog', { name: label, exact: true })
        const board = dialog.locator('[data-bb-host]')
        const before = await snapshot(page)
        const expected = phase + ' ' + label + ' completes its first-level actions with ' +
          (blocked ? 'session-only progress' : 'persisted progress')
        try {
          await shelf.getByRole('button', { name: label + ', Level 1', exact: true }).click()
          await page.waitForFunction(() => window.OpenDevvGames.hub().session?.error ||
            document.querySelector('[data-bb-host] canvas'))
          assert.equal(await page.evaluate(() => window.OpenDevvGames.hub().session.error), '')
          await board.waitFor()
          if (id === 'fruit-slash') await sliceFruit(page, board)
          else await play({ board, dialog, page, stat })
          const info = await page.evaluate(() => {
            const { store, hub } = window.OpenDevvGames
            const session = hub().session
            return { recent: store.recent()[0], level: session.level, stats: session.stats }
          })
          assert.equal(info.recent, id)
          assert.equal(info.level, id === 'rope-rescue' ? 2 : 1)
          const denied = await quota.evaluate((ids, id) => ids.filter(item => item === id).length, id)
          assert.equal(denied > 0, blocked)
          row[phase] = { ok: true, expected, observed: phase + ' ' + JSON.stringify({ ...info, denied }) }
        } catch (error) {
          row[phase] = { ok: false, expected, observed: phase + ' ' + id + ' ' + error.message }
        } finally {
          try {
            if (await dialog.isVisible()) await page.keyboard.press('Escape')
            await board.waitFor({ state: 'detached' })
            await shelf.waitFor()
          } catch (error) {
            // A cleanup timeout used to hide both the title and the error
            // from the action that preceded it, leaving only a generic wait.
            throw new Error(phase + ' ' + id + ' did not return to the shelf after ' +
              row[phase].observed + ': ' + error.message, { cause: error })
          }
        }
        const writes = 'Only the active game, its history and explicit preferences may change'
        try {
          assert.equal(await page.evaluate(() => window.OpenDevvGames.hub().session), null)
          checkWrites(id, before, await snapshot(page), blocked)
          row.writes ??= { ok: true, expected: writes, observed: id + ' storage checks passed in' }
          row.writes.observed += ' ' + phase
        } catch (error) {
          row.writes = { ok: false, expected: writes, observed: phase + ' ' + id + ' ' + error.message }
        }
      }
      await quota.dispose()
    }
  } finally {
    // Navigate first to release any remaining board, timers and quota hook.
    await page.emulateMedia({ reducedMotion: null })
    await page.goto(new URL('/Beat Boredom.dc.html', workspace).href)
    await page.evaluate(({ keys, saved }) => {
      for (const key of keys) {
        if (key in saved) localStorage.setItem(key, saved[key])
        else localStorage.removeItem(key)
      }
    }, { keys, saved: original.local })
    await page.goto(workspace)
    await page.waitForFunction(() => window.__opendevv?.ready)
  }
  for (const row of rows) {
    row.result = [row.normal, row.unavailable, row.recovery, row.writes].every(stage => stage.ok) ? 'pass' : 'fail'
  }
  return rows
}
