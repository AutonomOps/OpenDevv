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
]
