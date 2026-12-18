// Rehearse against the normal web build. Credentials and responses are
// confined to a fresh tab, and every unexpected outbound request fails.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { origin } from './origin.mjs'
import { project, model, task, question, finding, pull, isolate, verifyEdit } from './scenario.mjs'

const draft = process.argv.includes('--draft')
const output = resolve(import.meta.dirname, '../../.opendevv/tour', draft ? 'draft' : 'capture')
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
page.setDefaultTimeout(10000)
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
      memory: false, enhance: true, graph: true, graphOverlay: false, skills: true, workflow: true,
    }))
    localStorage.setItem('opendevv.graph.skin', 'light')
  })
  await page.goto(origin)
  await page.waitForFunction(() => window.__opendevv?.ready)
  await page.locator('input[type=file]').setInputFiles(project)
  await page.waitForFunction(() => window.__opendevv.ws?.name === 'sign-in')
  await page.getByTitle('AI Coding').click()
  await page.locator('button[title="Preview"]').click()
  const signIn = preview.getByRole('button', { name: 'Sign in' })
  await signIn.waitFor()
  await shot('ready', signIn, 3400)
  // The embedded Preview and the top-level viewport must use the same
  // device scale. Otherwise Chrome can clip the frame on high-density runs.
  assert.ok(Math.abs(await signIn.evaluate(() => innerWidth) -
    (await page.locator('iframe[title=Preview]').boundingBox()).width) <= 1)
  await signIn.click()
  await preview.getByText('2 requests').waitFor()
  await shot('before', preview.locator('output'))
  await page.locator('button[title="Preview"]').click()
  await page.getByTitle('Approve every change').click()
  await page.getByTitle(/Planner expands/).click()
  const prompt = page.getByPlaceholder('Describe a task')
  await type(prompt, task, 'task')
  await shot('task', page.getByTitle('Model and provider'))
  await page.getByTitle('Model and provider').click()
  const route = name => page.getByText(name, { exact: true }).first()
  await route('Bring your API key').click()
  await shot('model', route('Subscription'), 650)
  await route('Subscription').click()
  await shot('subscription', route('Hosted'))
  await route('Hosted').click()
  await shot('hosted', route('Bring your API key'))
  await route('Bring your API key').click()
  const card = page.locator('[data-connect-card="openai"]')
  await card.locator('input[type=password]').fill('local-demo')
  await card.locator('input[list]').fill(model)
  const connect = card.getByRole('button', { name: 'Connect', exact: true })
  await shot('config', connect)
  await connect.click()
  await card.waitFor({ state: 'detached' })
  await shot('send', page.getByTitle('Send (Enter)'), 3400)
  await page.getByTitle('Send (Enter)').click()
  const approve = button('Approve')
  await page.waitForFunction(() => window.__opendevv.session.turns.at(-1)?.steps.workflow?.state === 'done')
  await verifyEdit(page, false)
  await pause(750)
  function centerNode(el) {
    const panel = el.closest('[data-graph-scroll]')
    panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top + (el.offsetHeight - panel.clientHeight) / 2
  }
  const steps = ['enhance', 'graph', 'skills', 'workflow']
  for (const id of steps) {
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
  await approve.waitFor({ timeout: 20000 })
  await pause(500)
  await page.getByText('Change login.js', { exact: true }).first().evaluate(el => el.scrollIntoView({ block: 'start' }))
  await page.locator('[data-gnode$=":build"]').last().evaluate(centerNode)
  await shot('diff', approve)
  await approve.click()
  // Receipt approval follows a preview check and evaluation. Keep it
  // separate from the filmed edit, even when the transcript is scrolling.
  await page.getByText(/^(Create|Change) RECEIPT\.md$/).waitFor({ timeout: 45_000 })
  await verifyEdit(page, true)
  const reject = button('Reject')
  await reject.waitFor()
  await reject.press('Enter')
  await page.waitForFunction(() => !window.__opendevv.running)
  await verifyEdit(page, true)
  await pause(1000)
  await page.locator('button[title="Preview"]').click()
  await signIn.waitFor()
  await shot('after', signIn)
  await signIn.click()
  await preview.getByText('1 request', { exact:true }).waitFor()
  await shot('verified', preview.locator('output'))
  await preview.locator('input').check()
  await signIn.click()
  await preview.getByText(/retry/).waitFor()
  assert.equal(await preview.locator('#account').innerText(), 'Signed out')
  assert.equal(await preview.locator('li span').innerText(), '503 Error')
  await shot('failure', signIn)
  await signIn.click()
  await preview.getByText('1 request', { exact:true }).waitFor()
  assert.equal(await preview.locator('li span').innerText(), '200 OK')
  assert.equal(await preview.locator('#account').innerText(), 'Account A')
  await shot('retry', preview.locator('#account'))
  await preview.locator('select').selectOption('Account B')
  await signIn.click()
  assert.equal(await preview.locator('#account').innerText(), 'Account B')
  assert.match(await preview.locator('#welcome').innerText(), /Account B/)
  assert.equal(await preview.locator('output').innerText(), '1 request')

  await page.getByTitle('Ask Code', { exact:true }).click()
  const input = page.getByLabel('Question', { exact:true })
  await input.waitFor()
  assert.equal(await page.locator('iframe[title=Preview]').isVisible(), false)
  await shot('map', input, 1400)
  await type(input, question, 'question')
  await shot('question', input)
  await input.press('Enter')
  await page.getByText(/passes the same result/).first().waitFor()
  const cite = page.getByText(/S1 login.js:1/).first()
  await page.getByTitle('Fan out what the answer lit').click()
  await shot('answer', cite, 1200)
  await page.evaluate(() => {
    localStorage.setItem('opendevv.graph.skin', 'glossy')
    window.dispatchEvent(new CustomEvent('opendevv:graph-skin', { detail: 'glossy' }))
  })
  await page.getByTitle('Switch to dark theme').click()
  await shot('ask', null, 1300)
  await page.getByTitle('Switch to light theme').click()
  await page.evaluate(() => {
    localStorage.setItem('opendevv.graph.skin', 'light')
    window.dispatchEvent(new CustomEvent('opendevv:graph-skin', { detail: 'light' }))
  })
  await pause(800)
  await cite.click()
  await shot('source', null, 750)

  await page.getByTitle('CodeHawk AI', { exact:true }).click()
  const review = page.frameLocator('iframe[title="CodeHawk AI"]')
  await review.getByText('GitHub PR', {exact:true}).first().click()
  await review.getByPlaceholder(/github.com/i).first().fill(pull)
  await review.getByText('Load PR', {exact:true}).click()
  await review.getByText('Reuse the profile across both views on sign-in', {exact:true}).waitFor()
  const run = review.getByText('Review this PR', {exact:true}).first()
  await shot('review', run, 1400)
  await run.click()
  await review.getByText(finding).first().waitFor()
  await shot('findings', review.getByText(finding).first(), 2500)
  for (const message of [audit.context, audit.generator]) {
    assert.match(message, /Performance review of hot paths/)
    assert.match(message, /Skills to apply/)
    assert.match(message, /login.js/)
  }
  assert.ok(audit.checked && audit.reviewed)
  assert.deepEqual(audit.errors, [])
  await writeFile(join(output, 'positions.json'), JSON.stringify(positions, null, 2))
} catch (e) {
  console.log(audit.errors)
  await page.screenshot({ path: join(output, 'failure-state.png') }).catch(() => {})
  throw e
} finally {
  planner.resolve()
  await browser.close()
}
