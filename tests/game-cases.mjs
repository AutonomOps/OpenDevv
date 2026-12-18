import assert from 'node:assert/strict'

// Each interaction targets the seeded first level in a fresh browser context.
// Read the HUD after genuine mouse/keyboard input, without calling a game's actions.
export const games = [
  {
    id: 'tower-stacker', label: 'Tower Stacker',
    async play({ page, stat }) {
      await stat('Floors', 0)
      await page.keyboard.press('Space')
      await stat('Floors', 1)
    },
  },
  {
    id: 'brainvita', label: 'Brainvita',
    async play({ board, stat }) {
      await stat('Marbles left', 4)
      // Jump the outermost marble over its neighbour into the vacant centre-row hole.
      await board.locator('[data-col]').last().click()
      await board.locator('[data-rc="3,4"]').click()
      await stat('Marbles left', 3)
      await stat('Moves', 1)
    },
  },
  {
    id: 'merge-2048', label: '2048',
    async play({ page, board }) {
      const tiles = board.getByText(/^\d+$/, { exact: true })
      assert.equal(await tiles.count(), 2)
      await page.keyboard.press('ArrowRight')
      await tiles.nth(2).waitFor()
      assert.equal(await tiles.count(), 3, 'A valid slide should spawn a tile')
    },
  },
  {
    id: 'memory-match', label: 'Memory Match',
    async play({ page, board, dialog, stat }) {
      const cards = board.locator('div[style*="perspective"]')
      async function peek() {
        assert.equal(await cards.count(), 12)
        // The deck peeks in a wave, then closes. Its input lock lasts through the flip.
        await page.waitForFunction(() => [...document.querySelectorAll('[data-bb-host] div[style*="perspective"]')]
          .every(card => card.firstElementChild.style.transform === 'rotateY(0deg)'))
        await page.waitForTimeout(500)
        await cards.nth(0).click()
        await stat('Flips', 1)
      }
      await peek()
      await cards.nth(5).click()
      await stat('Pairs', 1)
      await stat('Flips', 2)
      // A busy main thread, such as software WebGL on CI, runs the peek's timers late.
      // Restart, then hold the thread past both level 1 deadlines (0.3 s and 1.9 s)
      // so they come due together. Every card must still turn back.
      await dialog.getByRole('button', { name: 'Restart level', exact: true }).evaluate(button => {
        button.click()
        const end = performance.now() + 2500
        while (performance.now() < end) { /* hold the main thread */ }
      })
      await peek()
    },
  },
  {
    id: 'lights-out', label: 'Lights Out',
    async play({ board, stat }) {
      await stat('Lights on', 4)
      const middle = board.locator('[data-i="4"]')
      await middle.click()
      await stat('Lights on', 5)
      await middle.click()
      await stat('Moves', 2)
      await stat('Lights on', 4)
    },
  },
  {
    id: 'color-flood', label: 'Color Flood',
    async play({ board, stat }) {
      await stat('Flooded', 3)
      await board.getByRole('button', { name: 'Colour 1' }).click()
      await stat('Moves', 1)
      await board.getByRole('button', { name: 'Colour 2' }).click()
      await stat('Moves', 2)
      await stat('Flooded', 6)
    },
  },
  {
    id: 'echo-sequence', label: 'Echo Sequence',
    async play({ board, stat }) {
      await board.getByText(/^your turn$/i).waitFor()
      await board.locator('[data-i="0"]').click()
      await stat('Round', 2)
    },
  },
  {
    id: 'water-sort', label: 'Water Sort',
    async play({ board, stat }) {
      // The tube and its liquid layer share the same index. Click the outer tube.
      await board.locator('[data-i="0"]').first().click()
      await board.locator('[data-i="4"]').first().click()
      await stat('Moves', 1)
    },
  },
  {
    id: 'slide-8', label: 'Slide 8',
    async play({ page, board, stat }) {
      const tile = board.locator('[data-v="1"]')
      const before = await tile.boundingBox()
      await page.keyboard.press('ArrowUp')
      await stat('Moves', 1)
      await page.waitForFunction(y => document.querySelector('[data-bb-host] [data-v="1"]')
        .getBoundingClientRect().y < y, before.y - before.height / 2)
    },
  },
  {
    id: 'code-breaker', label: 'Code Breaker',
    async play({ page, board, stat }) {
      await stat('Try', 1)
      for (const key of ['1', '2', '3']) await page.keyboard.press(key)
      await board.getByRole('button', { name: 'Check' }).click()
      await stat('Try', 2)
    },
  },
  {
    id: 'pacman-opendevv', label: 'Pacman (OpenDevv theme)',
    async play({ page, board }) {
      const remaining = board.getByText(/^\d+ tokens left$/)
      const count = parseInt(await remaining.innerText(), 10)
      assert.ok(count > 0)
      await page.keyboard.press('ArrowLeft')
      await board.getByText(/press an arrow key to start/i).waitFor({ state: 'hidden' })
      // A software GPU can spend seconds per frame. Wait for the visible
      // counter to change without reading the entire board on each frame.
      await remaining.filter({ hasNotText: new RegExp('^' + count + ' ') })
        .waitFor({ timeout: process.env.CI ? 120_000 : 30_000 })
      assert.ok(parseInt(await remaining.innerText(), 10) < count)
    },
  },
  {
    id: 'power-bricks', label: 'DX Ball 3D',
    async play({ page, board, stat }) {
      await stat('Bricks', 40)
      await board.getByText('Ball style', { exact: true }).click()
      await page.keyboard.press('Digit2')
      await page.keyboard.press('Space')
      await stat('Bricks', 39)
    },
  },
  {
    id: 'block-blitz', label: 'Block Blitz',
    async play({ page, stat }) {
      await stat('Score', 0)
      await page.keyboard.press('1')
      await page.keyboard.press('Enter')
      await stat('Score', 3)
    },
  },
  {
    id: 'fruit-fusion', label: 'Fruit Fusion',
    async play({ page }) {
      // A single fruit has no score. Watch the bottom of the glass jar become opaque
      // beneath the drop guide as the fruit falls, independently of the effects canvas.
      const floor = occupied => page.waitForFunction(hit => {
        const canvas = [...document.querySelectorAll('[data-bb-host] canvas')]
          .find(el => getComputedStyle(el).pointerEvents !== 'none')
        const ctx = canvas.getContext('2d')
        const pixel = ctx.getImageData(canvas.width * 0.51, canvas.height * 0.9, 1, 1).data
        return hit ? pixel[3] === 255 : pixel[3] > 0 && pixel[3] < 100
      }, occupied)
      await floor(false)
      await page.keyboard.press('ArrowDown')
      await floor(true)
    },
  },
  {
    id: 'fruit-slash', label: 'Fruit Slash',
    async play({ page, board }) {
      const { x, y, width, height } = await board.boundingBox()
      const line = y + height * 0.65
      await page.mouse.move(x + 5, line)
      await page.mouse.down()
      try {
        // The first toss depends on simulation time. Sweep the whole board
        // between frames so short pointer segments cannot miss a moving fruit.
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
    },
  },
  {
    id: 'rope-rescue', label: 'Rope Rescue',
    async play({ page, dialog, stat }) {
      await stat('Ropes cut', 0)
      await page.keyboard.press('Digit1')
      await stat('Ropes cut', 1)
      await dialog.getByText('Level 1 cleared', { exact: true }).waitFor()
      await dialog.getByRole('button', { name: 'Next level' }).click()
      await dialog.getByText('Level 2', { exact: true }).waitFor()
      await stat('Room', 2)
    },
  },
  {
    id: 'brick-breaker', label: 'Brick Breaker',
    async play({ board, stat }) {
      await stat('Bricks', 36)
      await board.click()
      await stat('Bricks', 35)
      await stat('Score', 10)
    },
  },
]
