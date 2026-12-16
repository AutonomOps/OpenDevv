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
]
