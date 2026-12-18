// Rehearse against the normal web build. Credentials and responses are
// confined to a fresh tab, and every unexpected outbound request fails.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { origin } from './origin.mjs'
import { project, model, task, question, finding, failing, passing, isolate, checkFiles } from './overview/scenario.mjs'

const draft = process.argv.includes('--draft')
const output = resolve(import.meta.dirname, '../../.opendevv/tour', draft ? 'overview-draft' : 'overview')
await mkdir(output, { recursive: true })
// Force full rasterization only for 4x captures so tiled text paints before
// readback. Drafts need normal frame delivery for Playwright's stability checks.
const scale = draft ? 1 : 4
const browser = await chromium.launch({
  args: draft ? [] : ['--disable-gpu', '--disable-partial-raster', '--run-all-compositor-stages-before-draw', `--force-device-scale-factor=${scale}`],
  channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome',
})
// Each hold keeps the scripted run at one step until its state is captured.
const gates = Object.fromEntries(['start', 'search_callers', 'run_tests', 'rerun_tests'].map(id => [id, Promise.withResolvers()]))
const holds = Object.fromEntries(Object.entries(gates).map(([id, gate]) => [id, gate.promise]))
const audit = { errors: [], holds }
const release = () => Object.values(gates).forEach(gate => gate.resolve())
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
// The test page stays loaded while its preview is folded, so wait for the
// text rather than for a visible element.
async function expectText(locator, text) {
  await locator.filter({ hasText: text }).waitFor({ state: 'attached' })
  assert.equal((await locator.textContent()).trim(), text)
}
// The floating preview would cover the test runs. Fold it into its pill
// after reading the test page, which stays loaded in the preview.
async function foldPreview() {
  const minimize = page.locator('button[title="Minimize"]')
  if (await minimize.isVisible()) await minimize.click()
  await minimize.waitFor({ state: 'hidden' })
}
function centerNode(el) {
  const panel = el.closest('[data-graph-scroll]')
  panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top + (el.offsetHeight - panel.clientHeight) / 2
}
// The harness assigns its own call ids. Find the latest call of one tool
// whose input mentions `match`, then its node in the execution graph.
async function tool(name, match) {
  const id = await page.waitForFunction(([name, match]) => window.__opendevv.session.blocks.findLast(block =>
    block.type === 'tool' && block.name === name && JSON.stringify(block.input).includes(match))?.toolId, [name, match])
  return page.locator('[data-gnode$=":tool:' + await id.jsonValue() + '"]').last()
}
const settled = (name, state, count = 1) => page.waitForFunction(([name, state, count]) => window.__opendevv.session.blocks
  .filter(block => block.type === 'tool' && block.name === name && block.state === state).length >= count, [name, state, count])

try {
  await isolate(page, audit)
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.addInitScript(() => {
    if (window !== top) return
    // The full tool list keeps the scripted calls identical on every engine.
    // The graph starts off, so its first index begins after the opening shot.
    localStorage.setItem('opendevv.settings', JSON.stringify({
      memory: false, enhance: true, graph: false, graphOverlay: false, skills: true, workflow: false, smallModel: 'off',
    }))
    localStorage.setItem('opendevv.graph.skin', 'light')
    localStorage.setItem('opendevv.games.suggest', '0')
  })
  await page.goto(origin)
  await page.waitForFunction(() => window.__opendevv?.ready)
  await page.locator('input[type=file]').setInputFiles(project)
  await page.waitForFunction(() => window.__opendevv.ws?.name === 'checkout')
  const coding = page.getByTitle('AI Coding', { exact: true })
  const toggle = page.locator('button[title="Preview"]')
  await coding.click()
  await toggle.press('Enter')
  const shipping = preview.locator('dd').nth(3)
  await expectText(shipping, '$4.99')
  await shot('ready', shipping, 2600)
  await toggle.press('Enter')
  // Keep the focus ring off the preview button in the next shot.
  await toggle.blur()

  // Turn the graph on. Its first index of the storefront runs on AI Coding,
  // where the workspace shows it building up. The rehearsal releases the reads
  // 24 files at a time, the size of each progress batch, and captures each one.
  const building = page.getByRole('dialog', { name: 'Building the code graph', exact: true })
  const stage = name => building.locator(`[data-graph-buildup="${name}"]`).waitFor()
  let frames = 0
  // The next batch waits for its reads, so each capture shows one batch. Its
  // beads grow in over 420 ms first.
  async function frame() {
    if (draft) return
    await pause(500)
    await building.screenshot({ path: join(output, 'buildup-' + ++frames + '.png') })
  }
  await page.evaluate(() => {
    const s = window.__opendevv
    const read = s.ws.read
    const gate = { open: 0, waiting: [] }
    window.__tourRead = read
    window.__tourAllow = count => {
      gate.open += count
      while (gate.open > 0 && gate.waiting.length) gate.open--, gate.waiting.shift()()
    }
    s.ws.read = async (path, options) => {
      if (gate.open > 0) gate.open--
      else await new Promise(resolve => gate.waiting.push(resolve))
      return read.call(s.ws, path, options)
    }
    s.setE('graph', true)
  })
  const allow = count => page.evaluate(count => window.__tourAllow(count), count)
  // The dialog opens on the outline of the folders, before any file is read.
  await stage('build')
  await frame()
  for (const count of [24, 48, 72, 96]) {
    await allow(24)
    await page.waitForFunction(count => window.__opendevv.graphNow()?.progress?.done >= count, count)
    await frame()
  }
  // The last files complete the index. The beads move to the arranged graph.
  await allow(Infinity)
  await stage('done')
  await page.evaluate(() => { window.__opendevv.ws.read = window.__tourRead })
  positions.buildupBox = await building.boundingBox()
  if (!draft) positions.buildupFrames = frames
  const leave = building.getByRole('button', { name: 'Close and return to AI Coding', exact: true })
  await shot('buildup', leave, 600)
  await leave.click()
  await building.waitFor({ state: 'detached' })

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

  await coding.click()
  await page.getByTitle('Edits apply automatically; commands still ask').click()
  await page.getByTitle(/One agent with a todo list/).click()
  const prompt = page.getByPlaceholder('Describe a task')
  await type(prompt, task, 'task')
  const send = page.getByTitle('Send (Enter)')
  await shot('task', send)
  await send.click()
  await page.waitForFunction(() => window.__opendevv.session.turns.at(-1)?.steps.skills?.state === 'done')
  await checkFiles(page, false)
  for (const id of ['enhance', 'graph', 'skills']) {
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

  // Three reads from one response run together and join before the next step.
  gates.start.resolve()
  const reads = [await tool('read_file', 'cart.js'), await tool('read_file', 'cart.test.js'), await tool('grep', 'shippingFor')]
  await settled('read_file', 'done', 2)
  await settled('grep', 'done')
  await reads[0].evaluate(centerNode)
  await shot('lanes', reads[2], 900)
  await reads[2].click()
  const role = page.getByText('A tool call by Builder.', { exact: true })
  await shot('call', role, 700)
  const close = page.getByRole('button', { name: 'Close', exact: true })
  await page.locator('div').filter({ has: role }).filter({ has: close }).last().locator(close).click()
  await role.waitFor({ state: 'detached' })
  gates.search_callers.resolve()

  // The first test run fails before any file changes. A call that throws ends as 'failed' (protocol domain.ts).
  await settled('run_in_preview', 'failed')
  const runs = await tool('run_in_preview', 'runTests')
  await checkFiles(page, false)
  await expectText(preview.locator('output'), failing)
  await foldPreview()
  await runs.evaluate(centerNode)
  await shot('failing', runs, 900)
  gates.run_tests.resolve()

  // The second run passes. Capture it while the preview still shows the tests.
  await settled('run_in_preview', 'done')
  await expectText(preview.locator('output'), passing)
  await foldPreview()
  const fix = await tool('edit_file', 'cart.js')
  await fix.evaluate(centerNode)
  await shot('fixed', fix, 700)
  const rerun = await tool('run_in_preview', 'runTests')
  await rerun.evaluate(centerNode)
  await shot('passing', rerun, 900)
  gates.rerun_tests.resolve()
  await page.waitForFunction(() => !window.__opendevv.running)
  const patch = await checkFiles(page, true)
  assert.ok(audit.failed && audit.passed)

  // Ask the code graph from its view in AI Coding.
  await page.locator('button[title^="Code graph:"]').click()
  const overlay = page.getByRole('dialog', { name: 'OpenDevv-Graph', exact: true })
  await overlay.waitFor()
  const ask = overlay.getByRole('button', { name: 'Ask about the code', exact: true })
  await shot('codegraph', ask, 1600)
  await ask.click()
  const drawer = page.getByRole('complementary', { name: 'Ask about the code', exact: true })
  const input = drawer.locator('textarea')
  await type(input, question, 'question')
  await shot('question', drawer.getByRole('button', { name: 'Send', exact: true }))
  await drawer.getByRole('button', { name: 'Send', exact: true }).click()
  const cite = drawer.getByText(/checkout\.js:7/).first()
  await cite.waitFor()
  await shot('answer', cite, 1400)
  await page.keyboard.press('Escape')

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
  await shot('findings', review.getByText('cart.js:4', { exact: true }).first(), 1400)

  await checkFiles(page, true)
  assert.ok(audit.asked && audit.reviewed)
  assert.match(audit.agent, /Skills to apply/)
  assert.match(audit.agent, /cart\.js/)
  assert.deepEqual(audit.errors, [])
  await writeFile(join(output, 'positions.json'), JSON.stringify(positions, null, 2))
} catch (error) {
  console.error(audit.errors, audit.requests)
  await page.screenshot({ path: join(output, 'failure-state.png') }).catch(() => {})
  throw error
} finally {
  release()
  await browser.close()
}
