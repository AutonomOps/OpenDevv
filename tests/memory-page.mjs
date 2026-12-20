// Memory page: edit a memory in place and find the edit after a reload, filter by kind with chips that say which one
// is pressed (by pointer and by keyboard), and mark the rows that requests recalled in this session. The rows are
// seeded in the app's own storage and recalled through the store's recall step, so no model is called. The marks are
// never saved: a new session and a reload clear them, while each row's lifetime "used" count stays. Chips and marks
// are checked for contrast in the light and dark themes, and the page for sideways scroll on a phone.
// Runs against the web server on 127.0.0.1:3001 (OPENDEVV_BASE points it at another build of the same app). Every
// request outside the app is refused.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const base = process.env.OPENDEVV_BASE || 'http://127.0.0.1:3001/'
const shots = 'test-results/memory-page'
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const errors = []
const results = []
const check = (name, actual, expected) => {
  results.push(name)
  assert.deepEqual(actual, expected, name)
}

// Newest first, as Memory saves them.
const now = Date.now()
const seed = [
  { id: 'm_lesson', kind: 'lesson', text: 'npm test failed on a missing export; exporting count() fixed it', at: now, uses: 0, source: 'run', suggested: true },
  { id: 'm_note', kind: 'note', text: 'Keep the counter button keyboard reachable', at: now - 1000, uses: 0, source: 'you' },
  { id: 'm_auth', kind: 'convention', text: 'Auth tokens live in httpOnly cookies', at: now - 2000, uses: 0, source: 'you' },
  { id: 'm_stack', kind: 'convention', text: 'Stack: vanilla JS and CSS variables', at: now - 3000, uses: 0, source: 'run', suggested: false },
  { id: 'm_goal', kind: 'goal', text: 'Counter: count every click', at: now - 4000, uses: 0, source: 'run', suggested: false },
]
const EDITED = 'Keep the counter button reachable by keyboard and screen reader'

// The app is drawn and its store has opened the sandbox workspace.
const ready = async page => {
  await page.locator('[data-screen-label="OpenDevv app"]').waitFor()
  await page.waitForFunction(() => window.__opendevv?.ready && window.__opendevv.ws)
  return page.evaluate(() => window.__opendevv.ws.id)
}
const open = async (width, height) => {
  const page = await browser.newPage({ viewport: { width, height } })
  // CI runners vary in speed: on a slow one, loading the app in a new page or after a reload can take over 9 s.
  page.setDefaultTimeout(process.env.CI ? 30_000 : 9000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(base).origin) {
      errors.push('Unexpected network request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(base + 'OpenDevv.dc.html')
  return page
}
const memoryPage = async page => {
  await page.locator('nav button[aria-label="Memory"]').first().click()
  await page.getByText(/things OpenDevv remembers about/).first().waitFor()
}
const rows = page => page.locator('[data-memory]').evaluateAll(list => list.map(row => row.getAttribute('data-memory')))
const chips = page => page.getByRole('group', { name: 'Filter memories' })
const chip = (page, name) => chips(page).getByRole('button', { name, exact: true })
const chipNames = page => chips(page).getByRole('button').evaluateAll(list => list.map(b => b.getAttribute('aria-label')))
const pressed = page => chips(page).locator('[aria-pressed="true"]').evaluateAll(list => list.map(b => b.getAttribute('aria-label')))
const marks = page => page.locator('[data-recalled]').evaluateAll(list =>
  list.map(mark => [mark.closest('[data-memory]').getAttribute('data-memory'), mark.textContent, mark.getAttribute('data-recalled')]))
const stored = (page, id) => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(m => m.id === id), [memoryKey, id])
// Recalls through the store, as a request does before its agents start (OpenDevvStore.startRun).
const recall = (page, text) => page.evaluate(text => {
  const st = window.__opendevv
  return st.recallMemory(st.session, text).map(m => m.id)
}, text)
// Reads until the value equals `want` (or 4 s pass) and returns the last value: the view re-renders a frame after input.
const settle = async (read, want) => {
  const t0 = Date.now()
  let value = await read()
  while (JSON.stringify(value) !== JSON.stringify(want) && Date.now() - t0 < 4000) {
    await new Promise(done => setTimeout(done, 50))
    value = await read()
  }
  return value
}
// WCAG contrast of an element's text on what is behind it: translucent backgrounds are laid over their ancestors'.
// Buttons ease their colours (opendevv-theme.css), so the reading waits for the element's transitions to end.
const contrast = locator => locator.evaluate(async el => {
  await Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {})))
  const rgba = color => {
    const [r, g, b, a = 1] = (color.match(/[\d.]+/g) || []).map(Number)
    return [r, g, b, a]
  }
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)]
  const layers = []
  for (let node = el; node; node = node.parentElement) {
    const layer = rgba(getComputedStyle(node).backgroundColor)
    if (layer[3] > 0) layers.push(layer)
    if (layer[3] >= 1) break
  }
  const back = layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255])
  const text = over(rgba(getComputedStyle(el).color), back)
  const lum = rgb => rgb
    .map(v => v / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
  const [hi, lo] = [lum(text), lum(back)].sort((a, b) => b - a)
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 10) / 10
})
const readable = async (page, theme) => {
  for (const [what, locator] of [
    ['a chosen chip', chips(page).locator('[aria-pressed="true"]')],
    ['a chip', chip(page, 'All, 5 memories')],
    ['a recall mark', page.locator('[data-memory="m_auth"] [data-recalled]')],
  ]) {
    const ratio = await contrast(locator)
    check(`${what} reads in the ${theme} theme (${ratio}:1)`, ratio >= 4.5, true)
  }
}
// Screenshots wait two frames, so the last render is painted.
const shot = async (page, name) => {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.screenshot({ path: `${shots}/${name}.png` })
}

let memoryKey = ''
try {
  await mkdir(shots, { recursive: true })
  const page = await open(1440, 900)
  const workspace = await ready(page)
  memoryKey = 'opendevv.memory.' + workspace
  await page.evaluate(([key, rows]) => localStorage.setItem(key, JSON.stringify(rows)), [memoryKey, seed])
  await page.reload()
  check('The sandbox keeps its id across a reload', await ready(page), workspace)
  await memoryPage(page)
  await page.getByText('5 things OpenDevv remembers about My sandbox').waitFor()
  check('Every seeded row is listed, newest first', await rows(page), seed.map(m => m.id))

  // Chips: All, then each kind in use, in the order memory defines them. Nothing is recalled yet.
  check('One chip per kind in use', await chipNames(page), ['All, 5 memories', 'Goal, 1 memory', 'Convention, 2 memories', 'Note, 1 memory', 'Lesson, 1 memory'])
  check('All starts pressed', await pressed(page), ['All, 5 memories'])
  check('Nothing is marked before a recall', await marks(page), [])
  await chip(page, 'Convention, 2 memories').click()
  check('A chip filters by kind', await settle(() => rows(page), ['m_auth', 'm_stack']), ['m_auth', 'm_stack'])
  check('The chosen chip is pressed', await pressed(page), ['Convention, 2 memories'])
  // Keyboard: each chip is a tab stop and Space chooses it.
  await chip(page, 'All, 5 memories').focus()
  await page.keyboard.press('Tab')
  check('Tab reaches the next chip', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Goal, 1 memory')
  await page.keyboard.press('Space')
  check('Space chooses the focused chip', await settle(() => pressed(page), ['Goal, 1 memory']), ['Goal, 1 memory'])
  check('Goal shows its row', await settle(() => rows(page), ['m_goal']), ['m_goal'])

  // A request recalls the matching rows; the page marks them and offers a Recalled chip.
  check('The request recalls both conventions', await recall(page, 'How are auth tokens stored?'), ['m_auth', 'm_stack'])
  const recalled2 = 'Recalled in this session, 2 memories'
  await chip(page, recalled2).waitFor()
  check('The filter stays on Goal', await rows(page), ['m_goal'])
  await chip(page, recalled2).click()
  check('Recalled shows the recalled rows', await settle(() => rows(page), ['m_auth', 'm_stack']), ['m_auth', 'm_stack'])
  check('Recalled rows are marked', await marks(page), [['m_auth', 'Recalled this session', '1'], ['m_stack', 'Recalled this session', '1']])
  const second = await recall(page, 'Make the counter button keyboard reachable')
  check('A second request recalls the note, the goal and the conventions', [...second].sort(), ['m_auth', 'm_goal', 'm_note', 'm_stack'])
  const marked = [['m_note', 'Recalled this session', '1'], ['m_auth', 'Recalled 2× this session', '2'], ['m_stack', 'Recalled 2× this session', '2'], ['m_goal', 'Recalled this session', '1']]
  check('Marks count the requests of this session', await settle(() => marks(page), marked), marked)
  check('The Recalled chip counts the marked rows', await pressed(page), ['Recalled in this session, 4 memories'])
  check('The mark says when', /^Recalled for 2 requests in this session, last at \S/.test(await page.locator('[data-memory="m_auth"] [data-recalled]').getAttribute('title')), true)
  check('The lesson was not recalled', (await rows(page)).includes('m_lesson'), false)
  await readable(page, 'light')
  await shot(page, 'recalled-light-1440')
  // With reduced motion the theme switches at once, without its circular reveal, so readings and pictures are final.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('[aria-label="Switch to dark theme"]').first().click()
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark')
  await readable(page, 'dark')
  await shot(page, 'recalled-dark-1440')
  await page.locator('[aria-label="Switch to light theme"]').first().click()
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light')
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  // A new session has recalled nothing: no marks, no Recalled chip, and the list returns to All.
  await page.locator('nav button[aria-label="New chat"]').first().click()
  await memoryPage(page)
  check('A new session starts without marks', await settle(() => marks(page), []), [])
  check('Without marks there is no Recalled chip', (await chipNames(page)).some(name => name.startsWith('Recalled')), false)
  check('The filter returns to All', await pressed(page), ['All, 5 memories'])

  // Edit in place: Edit opens a labelled field, Enter saves, and the edit is stored.
  await page.locator('[data-memory="m_note"]').getByTitle('Edit', { exact: true }).click()
  const field = page.getByRole('textbox', { name: 'Edit this memory' })
  check('The field holds the current text', await field.inputValue(), seed[1].text)
  await field.fill(EDITED)
  await page.keyboard.press('Enter')
  await field.waitFor({ state: 'detached' })
  check('The row shows the edit', (await page.locator('[data-memory="m_note"]').innerText()).includes(EDITED), true)
  check('The edit is stored', (await stored(page, 'm_note')).text, EDITED)
  await shot(page, 'edited-light-1440')

  // After a reload the edit and the lifetime counts remain, and the session marks are gone.
  await page.reload()
  await ready(page)
  await memoryPage(page)
  check('The edit survives a reload', (await page.locator('[data-memory="m_note"]').innerText()).includes(EDITED), true)
  check('The lifetime count stays', (await page.locator('[data-memory="m_auth"]').innerText()).includes('used 2×'), true)
  check('Marks are not saved', await marks(page), [])
  check('No Recalled chip after a reload', (await chipNames(page)).some(name => name.startsWith('Recalled')), false)

  // A phone: the chips wrap without sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 })
  check('No sideways scroll at 390px', await settle(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true), true)
  const group = await chips(page).boundingBox()
  check('The chips fit at 390px', group.x >= 0 && group.x + group.width <= 390, true)
  await shot(page, 'memory-light-390')

  check('No page errors or outside requests', errors, [])
  console.log(`memory-page: ${results.length} checks passed`)
} catch (error) {
  console.error(results.map(r => '  ok ' + r).join('\n'))
  if (errors.length) console.error('Page errors:\n' + errors.join('\n'))
  throw error
} finally {
  await browser.close()
}
