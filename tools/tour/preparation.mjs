// Capture the live release-search exercise at README size. Use --check to
// rehearse the same steps without replacing any published images.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { origin } from './origin.mjs'
import { project, model, task, isolate, checkFiles } from './intro/scenario.mjs'

const publish = !process.argv.includes('--check')
const output = join(import.meta.dirname, '../../docs/tour/preparation')
const shots = new Map()
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const planner = Promise.withResolvers()
const audit = { errors: [], planner: planner.promise }
const page = await browser.newPage({
  viewport: { width: 1200, height: 910 }, deviceScaleFactor: publish ? 2 : 1,
  locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block',
})
page.on('pageerror', error => audit.errors.push(error.message))
page.setDefaultTimeout(15_000)
const button = name => page.getByRole('button', { name, exact: true })
const section = name => page.getByTitle(name, { exact: true })

// Frame the complete workspace. A fixed crop of an inspector can hide the
// selected files or the last criterion as soon as the project data changes.
async function shot(name, ...targets) {
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.getByText('Opened search', { exact: true }).waitFor({ state: 'hidden' })
  await section('Switch to dark theme').waitFor()
  for (const target of targets) {
    await target.waitFor()
    const visible = await target.evaluate(el => new Promise(resolve => {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect()
        resolve(entry.intersectionRatio)
      })
      observer.observe(el)
    }))
    assert.ok(visible > 0.99, name + ' clipped ' + target)
  }
  shots.set(name, await page.screenshot({ animations: 'disabled', caret: 'hide' }))
  console.info('PASS', name)
}

try {
  await isolate(page, audit)
  await page.addInitScript(model => {
    if (window !== top) return
    localStorage.setItem('opendevv.settings', JSON.stringify({
      provider: 'ollama', models: { ollama: model },
      memory: false, enhance: true, graph: true, graphOverlay: false, skills: true, workflow: true,
    }))
    localStorage.setItem('opendevv.graph.skin', 'light')
    localStorage.setItem('opendevv.games.suggest', '0')
    // These stills are framed for the icon rail. At 1200 pixels the labeled sidebar narrows the page enough to push
    // framed controls below the fold, so pin the rail the way a person can with the collapse button.
    localStorage.setItem('opendevv.layout', JSON.stringify({ railMode: 'collapsed' }))
    localStorage.setItem('opendevv.extras.workflows', JSON.stringify({
      v: 2, workflows: [{
        id: 'search-results', name: 'Search results checklist', tags: ['search', 'results'],
        instructions: 'Check the result order before and after editing. Repeat with a narrower query to verify filtering.',
      }],
    }))
  }, model)
  await page.goto(origin)
  await page.waitForFunction(() => window.__opendevv?.ready)
  await page.locator('input[type=file]').setInputFiles(project)
  await page.waitForFunction(() => window.__opendevv.ws?.name === 'search')

  await section('Skills').click()
  await page.waitForFunction(() => window.OPENDEVV_SKILLS?.total)
  const count = await page.evaluate(() => new Set(window.OPENDEVV_SKILLS.skills.map(skill => skill.id)).size)
  await page.getByText(count.toLocaleString('en-US') + ' shown', { exact: true }).waitFor()
  const search = page.getByPlaceholder(/Describe a task to see/)
  const query = 'Test a webapp in the browser with Playwright'
  await search.pressSequentially(query)
  assert.equal(await search.inputValue(), query)
  await shot('skills', page.getByText(count.toLocaleString('en-US') + ' skills your agents can pull in'),
    page.getByText('What OpenDevv would load for this task'), page.getByText('Details', { exact: true }).last())
  console.info('Skills in the catalog', count)

  await page.setViewportSize({ width: 1056, height: 1024 })
  await section('Settings').click()
  await button('Review saved workflows').click()
  await page.getByText('Search results checklist', { exact: true }).click()
  await shot('workflow', page.getByText('Automatic workflow lookup'), button('Trust in this workspace'))
  await button('Trust in this workspace').click()
  await button('Remove trust').waitFor()

  // Keep the planner waiting while we inspect the preparation steps. No
  // generated change should have reached the working copy at this point.
  await page.setViewportSize({ width: 1456, height: 1124 })
  await section('AI Coding').click()
  await section('Approve every change').click()
  await page.getByTitle(/Planner expands/).click()
  const prompt = page.getByPlaceholder('Describe a task')
  await prompt.fill(task)
  await prompt.press('Enter')
  await page.waitForFunction(() => window.__opendevv.session.turns.at(-1)?.steps.workflow?.state === 'done')
  await checkFiles(page, false)
  await page.getByText('Harness', { exact: true }).first().click()
  const node = id => page.locator('[data-gnode$=":' + id + '"]').last()
  await node('workflow').getByText('Search results checklist').waitFor()
  await page.waitForTimeout(1000) // let the execution graph finish following the active planner
  await page.locator('[data-graph-scroll]').evaluate(el => { el.scrollTop = 0 })
  await shot('enhance', node('enhance'), node('graph'), node('skills'), node('workflow'),
    page.getByText('Preserve the original list of releases.', { exact: true }))

  await node('graph').click()
  await button('Show the graph lookup').click()
  await page.setViewportSize({ width: 1440, height: 918 })
  await page.getByTitle(/Fan out/).first().click()
  await page.waitForTimeout(1300) // the graph renderer animates on its own canvas
  await shot('graph', page.getByText('This prompt', { exact: true }),
    page.getByText(/3 files and 4 symbols went into/))
  await checkFiles(page, false)
  assert.deepEqual(audit.errors, [])
} finally {
  planner.resolve()
  await browser.close()
}

if (publish) {
  await mkdir(output, { recursive: true })
  for (const [name, png] of shots) await writeFile(join(output, name + '.png'), png)
}
