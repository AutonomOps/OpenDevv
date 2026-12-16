import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import validator from 'gltf-validator'
import { chromium } from 'playwright'

const base = new URL('http://127.0.0.1:3001/')
const browser = await chromium.launch({
  channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome',
  // Keep WebGL available on headless runners without a GPU. Only load local assets.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, acceptDownloads: true })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', line => { if (line.type() === 'error') errors.push(line.text()) })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== base.origin) {
      errors.push('Unexpected external request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })

  await page.goto(new URL('Graph Guide.dc.html', base).href)
  await page.getByRole('tab', { name: /Evidence and context/ }).click()
  await page.getByRole('tab', { name: /Evidence and context/, selected: true }).waitFor()
  const evidence = page.getByRole('article')
  assert.equal(await evidence.count(), 20)
  const review = evidence.filter({ hasText: 'Cross-repository graph, MCP server and CI review' })
  assert.match(await review.innerText(), /tools\/opendevv-graph-mcp\.mjs/)
  assert.match(await review.innerText(), /tools\/codehawk-ci\.mjs/)

  await page.goto(new URL('Design Library.dc.html?tab=themes', base).href)
  const sections = page.getByRole('tablist', { name: 'Library sections' })
  await sections.getByRole('tab', { name: /Design themes/, selected: true }).waitFor()
  assert.equal(await sections.getByRole('tab').count(), 8)
  await sections.getByRole('tab', { name: /Code widgets/ }).click()
  await page.getByText('A Hundred Widgets For Code', { exact: true }).waitFor()
  assert.equal(new URL(page.url()).searchParams.get('tab'), 'code')
  await page.reload()
  await sections.getByRole('tab', { name: /Code widgets/, selected: true }).waitFor()
  await page.getByText('A Hundred Widgets For Code', { exact: true }).waitFor()

  await page.goto(new URL('3D Assets.dc.html', base).href)
  await page.getByRole('textbox', { name: 'Search 3D assets' }).fill('laptop')
  await page.locator('canvas[data-aim3d="laptop"]').click()
  const preview = page.getByRole('dialog', { name: 'Laptop', exact: true })
  await preview.getByRole('button', { name: /Inspect and download/ }).click()
  const viewer = page.getByRole('dialog', { name: 'Inspect Laptop' })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    viewer.getByRole('button', { name: /Download GLB/ }).click(),
  ])
  assert.match(download.suggestedFilename(), /^laptop\..+\.glb$/)
  const bytes = await readFile(await download.path())
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  const { issues, info } = await validator.validateBytes(bytes)
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages))
  assert.ok(info.totalTriangleCount > 0, 'The exported model has no triangles')
  await page.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await preview.getByRole('button', { name: 'Close' }).click()
  await preview.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.info('Graph evidence, library tab persistence and 3D inspection passed.', info.totalTriangleCount, 'triangles exported.')
} finally {
  await browser.close()
}
