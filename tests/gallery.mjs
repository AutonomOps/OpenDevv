import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import validator from 'gltf-validator'
import { chromium } from 'playwright'
import { checkDiagramPresentation } from './diagram-presentation.mjs'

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

  await checkDiagramPresentation(page)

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

  await page.goto(new URL('Extras - 3D Studio.dc.html', base).href)
  // The tool icons and the MCP server tiles are kits of their own, listed like the others.
  for (const [kit, n] of [['Tools', 20], ['MCP servers', 50]])
    await page.getByRole('button', { name: new RegExp('^' + kit + '\\s*' + n + '$') }).waitFor()
  await page.getByLabel('Search assets', { exact: true }).fill('Planner')
  await page.locator('button[data-tile="bot-planner"]').click()
  const canvas = page.locator('canvas[data-stage3d="bot-planner"]')
  await canvas.waitFor()
  await page.getByLabel('Pause (Space)', { exact: true }).click()
  await page.getByLabel('Play (Space)', { exact: true }).waitFor()
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas[data-stage3d="bot-planner"]')
    return c?.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(value => value)
  })
  // Read only the paused canvas. A changed toolbar or a running animation
  // should never be enough to pass the camera redraw check.
  const pixels = () => canvas.evaluate(async c => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('-')
  })
  const box = await canvas.boundingBox()
  const drag = async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 4 })
    await page.mouse.up()
    return pixels()
  }
  const initial = await pixels()
  const turned = await drag()
  assert.notEqual(turned, initial, 'Dragging should orbit the paused model')
  await canvas.press('0')
  await page.getByRole('button', { name: 'Auto', exact: true, pressed: true }).waitFor()
  assert.equal(await pixels(), initial, 'Zero should restore the original paused view')
  const beforePreset = await drag()
  assert.notEqual(beforePreset, initial)
  await page.getByRole('button', { name: 'Side', exact: true }).click()
  await page.getByRole('button', { name: 'Side', exact: true, pressed: true }).waitFor()
  assert.notEqual(await pixels(), beforePreset, 'The Side preset should replace the orbit')
  await checkArLinks(page)

  // The lab lists the tool icons and the MCP server tiles as groups, then goes back to its first group.
  await page.goto(new URL('assets/3d/300_glossy_objects_lab.dc.html', base).href)
  for (const [group, name] of [['Tools', 'Read file'], ['MCP servers', 'GitHub'], ['Section starters', null]]) {
    await page.getByRole('radio', { name: new RegExp('^' + group + '\\s*\\d+$') }).click()
    if (name) await page.getByRole('button', { name: new RegExp('^\\d{3}\\s*' + name + '$') }).waitFor()
  }
  assert.deepEqual(errors, [])
  console.info('Graph evidence, library tab persistence and 3D inspection passed.', info.totalTriangleCount, 'triangles exported.')
} finally {
  await browser.close()
}

async function checkArLinks(page) {
  await page.getByText('Export', { exact: true }).last().click()
  const link = page.locator('a[rel="ar"]')
  const prepare = page.getByRole('button', { name: 'Prepare AR', exact: true })
  await page.getByText(/AR Quick Look opens USDZ files on iPhone and iPad/).last().waitFor()
  assert.equal(await prepare.count(), 0)
  assert.equal(await link.count(), 0)

  // Chrome lacks Quick Look. Enable just the capability check in this document
  // and observe the real USDZ exporter and URL lifetime without opening a viewer.
  await page.evaluate(() => {
    const supports = DOMTokenList.prototype.supports
    DOMTokenList.prototype.supports = function (token) {
      return token === 'ar' || supports.call(this, token)
    }
    const revoke = URL.revokeObjectURL
    window.revokedLinks = []
    URL.revokeObjectURL = url => {
      window.revokedLinks.push(url)
      revoke.call(URL, url)
    }
  })
  await page.getByRole('button', { name: 'Close the studio (Esc)' }).click()
  await page.getByLabel('Search assets', { exact: true }).fill('')
  await page.locator('button[data-tile="bot-planner"]').first().click()
  const exportLink = async () => {
    await prepare.click()
    await link.waitFor()
    return link.evaluate(async a => {
      const response = await fetch(a.href)
      if (!response.ok || response.headers.get('content-type') !== 'model/vnd.usdz+zip') {
        throw new Error('Expected the prepared USDZ file')
      }
      return a.href
    })
  }
  const released = async href => {
    assert.equal(await link.count(), 0)
    assert.equal(await page.evaluate(url => window.revokedLinks.filter(x => x === url).length, href), 1)
  }
  const first = await exportLink()
  await page.evaluate(() => {
    const create = URL.createObjectURL
    URL.createObjectURL = blob => {
      if (blob.type !== 'model/vnd.usdz+zip') return create.call(URL, blob)
      URL.createObjectURL = create
      throw new Error('Object URL unavailable')
    }
  })
  await prepare.click()
  await page.getByText(/AR file failed/).last().waitFor()
  await released(first)
  const retry = await exportLink()
  await page.getByRole('button', { name: 'Next asset', exact: true }).click()
  await page.locator('canvas[data-stage3d="bot-thinker"]').waitFor()
  await released(retry)
  const next = await exportLink()
  await page.getByRole('button', { name: 'Close the studio (Esc)' }).click()
  await released(next)
}
