// Rehearse against the normal web build. Credentials and responses are
// confined to a fresh tab, and every unexpected outbound request fails.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { origin } from './origin.mjs'
import { project, model, task, question, finding, isolate, checkFiles } from './intro/scenario.mjs'

const draft = process.argv.includes('--draft')
const output = resolve(import.meta.dirname, '../../.opendevv/tour', draft ? 'intro-draft' : 'intro')
await mkdir(output, { recursive: true })
// Force full rasterization only for 4x captures so tiled text paints before
// readback. Drafts need normal frame delivery for Playwright's stability checks.
const scale = draft ? 1 : 4
const browser = await chromium.launch({
  args: draft ? [] : ['--disable-gpu', '--disable-partial-raster', '--run-all-compositor-stages-before-draw', `--force-device-scale-factor=${scale}`],
  channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome',
})
const planner = Promise.withResolvers()
const audit = { errors: [], planner: planner.promise }
const positions = {}
const viewport = { width: 1440, height: 900 }
const page = await browser.newPage({ viewport, deviceScaleFactor: scale, colorScheme: 'light', serviceWorkers: 'block' })
page.on('pageerror', e => audit.errors.push(e.message))
page.setDefaultTimeout(15000)
const button = name => page.getByRole('button', { name, exact: true })
const preview = page.frameLocator('iframe[title="Preview"]')
const pause = ms => page.waitForTimeout(ms)
async function mark(name, locator) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  assert.ok(box, 'Missing target ' + name)
  const point = [box.x + box.width / 2, box.y + box.height / 2]
  assert.ok(point[0] >= 0 && point[0] <= viewport.width && point[1] >= 0 && point[1] <= viewport.height, name)
  positions[name] = point.map(n => Math.round(n))
}
async function shot(name, target, wait = 350) {
  await page.mouse.move(1, 1)
  await pause(wait)
  if (target) await mark(name, target)
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.screenshot({ path: join(output, name + '.png'), caret: 'hide' })
  console.info(name, positions[name] || '')
}
async function type(locator, text, name) {
  await locator.focus()
  // Use the native textarea, including the application's input handler.
  for (let i = 1; i <= text.length; i++) {
    await locator.fill(text.slice(0, i))
    await page.clock.runFor(17)
    if (!draft && i % 2 === 0 && i < text.length) {
      await locator.screenshot({ path: join(output, name + '-' + i + '.png'), caret: 'hide' })
    }
  }
  assert.equal(await locator.inputValue(), text)
  positions[name + 'Box'] = await locator.boundingBox()
  positions[name + 'Text'] = text
}

try {
  await isolate(page, audit)
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.addInitScript(() => {
    if (window !== top) return
    localStorage.setItem('opendevv.settings', JSON.stringify({
      memory: false, enhance: true, graph: true, graphOverlay: false, skills: true, workflow: true, smallModel: 'off',
    }))
    localStorage.setItem('opendevv.graph.skin', 'light')
    localStorage.setItem('opendevv.games.suggest', '0')
    localStorage.setItem('opendevv.extras.workflows', JSON.stringify({
      v: 2, workflows: [{
        id: 'search-results', name: 'Search results checklist', tags: ['search', 'results'],
        instructions: 'Check the result order before and after editing. Repeat with a narrower query to verify filtering.',
      }],
    }))
  })
  await page.goto(origin)
  await page.waitForFunction(() => window.__opendevv?.ready)
  await page.locator('input[type=file]').setInputFiles(project)
  await page.waitForFunction(() => window.__opendevv.ws?.name === 'search')
  const coding = page.getByTitle('AI Coding', { exact: true })
  const toggle = page.locator('button[title="Preview"]')
  const dates = preview.locator('time')
  const dateOrder = () => dates.evaluateAll(nodes => nodes.map(el => el.dateTime))
  const ascending = ['2026-03-04', '2026-03-19', '2026-03-27']
  await coding.click()
  await toggle.press('Enter')
  await preview.getByText('3 results').waitFor()
  assert.deepEqual(await dateOrder(), ascending)
  await shot('ready', dates.first(), 2600)
  await toggle.press('Enter')
  await page.getByTitle('Model and provider').click()
  const route = name => page.getByText(name, { exact: true }).first()
  await route('Bring your API key').click()
  await shot('model', route('Hosted'), 650)
  await route('Hosted').click()
  await shot('hosted', route('Ollama'), 650)
  const card = page.locator('[data-connect-card="ollama"]')
  await card.getByText('Set up and connect', { exact: true }).click()
  await card.locator('input[list]').fill(model)
  const connect = card.getByRole('button', { name: 'Connect', exact: true })
  await connect.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await shot('config', connect, 650)
  await connect.click()
  await card.waitFor({ state: 'detached' })
  await page.waitForFunction(() => window.__opendevv.connected())

  await page.getByTitle('Ask Code', { exact: true }).click()
  const input = page.getByLabel('Question', { exact: true })
  await input.waitFor()
  await shot('map', input, 2500)
  await type(input, question, 'question')
  await shot('question', input)
  await input.press('Enter')
  await page.getByText(/places older releases first/).first().waitFor()
  const cite = page.getByText(/S1 results.js:1/).first()
  await page.getByTitle('Fan out what the answer lit').click()
  await shot('answer', cite, 1400)
  await cite.click()
  await shot('source', coding, 750)
  await coding.click()

  // A saved workflow is eligible only after the user reviews this exact
  // definition and accepts it for the currently open project.
  await page.getByTitle('Settings', { exact: true }).click()
  await button('Review saved workflows').click()
  await page.getByText('Search results checklist', { exact: true }).click()
  await button('Trust in this workspace').click()
  await button('Remove trust').waitFor()
  await coding.click()
  await page.getByTitle('Approve every change').click()
  await page.getByTitle(/Planner expands/).click()
  const prompt = page.getByPlaceholder('Describe a task')
  await type(prompt, task, 'task')
  await shot('task', prompt)
  const send = page.getByTitle('Send (Enter)')
  await shot('send', send)
  await send.click()
  await page.waitForFunction(() => window.__opendevv.session.turns.at(-1)?.steps.workflow?.state === 'done')
  await checkFiles(page, false)
  function centerNode(el) {
    const panel = el.closest('[data-graph-scroll]')
    panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top + (el.offsetHeight - panel.clientHeight) / 2
  }
  for (const id of ['enhance', 'graph', 'skills', 'workflow']) {
    const step = page.locator('[data-gnode$=":' + id + '"]').last()
    await step.evaluate(centerNode)
    await pause(300)
    await mark(id + 'Target', step)
    if (id === 'enhance') await shot('prepare', step)
    await step.click()
    const details = page.locator('[data-preparation-inspector="' + id + '"]')
    await details.waitFor()
    await shot(id, details)
    await details.locator('button').first().click()
  }
  planner.resolve()
  const approve = button('Approve')
  await approve.waitFor({ timeout: 20000 })
  await checkFiles(page, false)
  await pause(500)
  await page.getByText('Change results.js', { exact: true }).first().evaluate(el => el.scrollIntoView({ block: 'start' }))
  await page.locator('[data-gnode$=":build"]').last().evaluate(centerNode)
  await shot('diff', approve)
  await approve.click()
  await page.getByText(/^(Create|Change) RECEIPT\.md$/).waitFor({ timeout: 45_000 })
  await button('Reject').press('Enter')
  await page.waitForFunction(() => !window.__opendevv.running)
  const patch = await checkFiles(page, true)
  await pause(1000)
  await toggle.press('Enter')
  await preview.getByText('3 results').waitFor()
  assert.deepEqual(await dateOrder(), ascending.toReversed())
  await shot('verified', dates.first())
  const search = preview.getByRole('searchbox')
  await search.fill('batch')
  assert.deepEqual(await dateOrder(), ['2026-03-19'])
  await search.fill('export')
  assert.deepEqual(await dateOrder(), ascending.toReversed())
  await toggle.press('Enter')
  await shot('workspace', page.getByTitle('CodeHawk AI', { exact: true }), 700)

  await page.getByTitle('CodeHawk AI', { exact: true }).click()
  const review = page.frameLocator('iframe[title="CodeHawk AI"]')
  await review.getByText('Paste a diff', { exact: true }).first().click()
  await review.getByPlaceholder(/Paste the output of git diff/).fill(patch)
  await review.getByText('Use this diff', { exact: true }).click()
  await review.getByText('Files · 1', { exact: true }).waitFor()
  const run = review.getByText('Review this PR', { exact: true }).first()
  await shot('review', run, 950)
  await run.click()
  await review.getByText(finding).first().waitFor()
  const line = review.getByText('results.js:3', { exact: true }).first()
  await shot('findings', line, 1400)
  await line.click()
  await review.getByText('@@ -1,5 +1,5 @@', { exact: true }).waitFor()
  await shot('inline', review.getByText(finding).first())

  // Run the reviewer's suggested check against the approved code in the
  // actual preview. Frozen inputs make an accidental in-place sort fail too.
  await coding.click()
  await toggle.press('Enter')
  await preview.getByText('3 results').waitFor()
  const tied = await search.evaluate(() => {
    const entries = Object.freeze([
      { title: 'First export', date: '2026-03-27' },
      { title: 'Older export', date: '2026-03-04' },
      { title: 'Second export', date: '2026-03-27' },
    ])
    return window.searchReleases(entries, 'Export').map(entry => entry.title)
  })
  assert.deepEqual(tied, ['First export', 'Second export', 'Older export'])
  await checkFiles(page, true)
  assert.ok(audit.asked && audit.checked && audit.reviewed)
  for (const message of [audit.context, audit.generator]) {
    assert.match(message, /Search results checklist/)
    assert.match(message, /Skills to apply/)
    assert.match(message, /results\.js/)
  }
  assert.deepEqual(audit.errors, [])
  await writeFile(join(output, 'positions.json'), JSON.stringify(positions, null, 2))
} catch (error) {
  console.error(audit.errors)
  await page.screenshot({ path: join(output, 'failure-state.png') }).catch(() => {})
  throw error
} finally {
  planner.resolve()
  await browser.close()
}
