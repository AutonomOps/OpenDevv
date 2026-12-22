// Record each host once in a new directory, review its PNGs, then compare
// from a fresh profile. Never regenerate a missing reference during a check.
//   node tests/visual-pairs.mjs web path/to/reference --record
//   node tests/visual-pairs.mjs web path/to/reference
// Repeat with desktop. Chrome and Electron have independent rasterizers.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { release } from 'node:os'
import { join } from 'node:path'
import { exerciseHost } from './host.mjs'

const [, , host, root, mode] = process.argv
assert.ok(root && !root.startsWith('-') && (!mode || mode === '--record'), 'Supply a reference directory and optionally --record')
const recording = mode === '--record'
const reference = join(root, host)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// Decode both images with the same browser, counting pixels once even when
// several channels differ. PNG encoder metadata never enters the comparison.
async function compare(page, expected, actual) {
  return page.evaluate(async ([a, b]) => {
    async function decode(data) {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), x => x.charCodeAt(0))], { type: 'image/png' }))
      const { width, height } = image
      const ctx = new OffscreenCanvas(width, height).getContext('2d')
      ctx.drawImage(image, 0, 0)
      image.close()
      return { width, height, pixels: new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer) }
    }
    const left = await decode(a)
    const right = await decode(b)
    if (left.width !== right.width || left.height !== right.height) throw Error('Different image dimensions')
    let mismatch = 0, peak = 0
    for (let i = 0; i < left.pixels.length; i++) {
      const a = left.pixels[i], b = right.pixels[i]
      if (a === b) continue
      mismatch++
      for (let shift = 0; shift < 32; shift += 8) {
        peak = Math.max(peak, Math.abs(((a >>> shift) & 255) - ((b >>> shift) & 255)))
      }
    }
    return { mismatch, peak, pixels: left.pixels.length }
  }, [expected.toString('base64'), actual.toString('base64')])
}

// Electron can round a few antialiased shadow pixels by one channel
// level during recomposition. Keep those in the raw count. Any larger
// change, or more than four such pixels, is a failed comparison.
function matches(pair) {
  return pair.mismatch === 0 || (host === 'desktop' && pair.mismatch <= 4 && pair.peak <= 1)
}

const screens = [
  ['MCP', 'Give agents more tools', 1200, 800, 'light'],
  ['Skills', /skills your agents can pull in/, 390, 760, 'light'],
  ['MCP', 'Give agents more tools', 924, 760, 'dark'],
]

await exerciseHost(host, async page => {
  if (recording) {
    await mkdir(root, { recursive: true })
    await mkdir(reference)
  }
  const workspace = () => page.evaluate(async () => {
    const { ws, sessions, running } = window.__opendevv
    const files = await Promise.all(ws.list().map(async ({ path }) => [path, await ws.read(path)]))
    return { id: ws.id, revision: ws.revision, files, name: ws.name, kind: ws.kind, sessions: sessions.length, running }
  })
  const before = await workspace()
  assert.deepEqual(before.files.map(([path]) => path), ['app.js', 'index.html', 'style.css'])
  const project = sha(JSON.stringify([before.name, before.kind, before.files]))
  const report = []
  for (const [name, heading, width, height, theme] of screens) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    const toggle = page.getByLabel('Switch to ' + theme + ' theme', { exact: true })
    if (await toggle.isVisible()) await toggle.click()
    await page.locator('html[data-theme="' + theme + '"]').waitFor()
    await page.getByTitle(name, { exact: true }).first().click()
    await page.mouse.move(0, 0)
    const title = page.getByText(heading).first()
    await title.waitFor()
    // Wait for transient startup notices and font loading rather than hiding
    // controls or masking parts of a capture.
    await page.waitForFunction(() => !window.__opendevv.toast)
    // Mascot tiles bake a few per frame once their objects load. Wait until the
    // scheduler has drawn every tile on screen (one that loops redraws anyway).
    await page.waitForFunction(() => [...document.querySelectorAll('canvas[data-obj]')].every(canvas => {
      const box = canvas.getBoundingClientRect()
      const shown = box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth
      const tile = canvas.__mascot
      return !shown || (tile && (!tile.dirty || tile.loop || tile.settling || !tile.visible))
    }))
    const metrics = await title.evaluate(async element => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      const style = getComputedStyle(element)
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ')
      const sample = ctx.measureText(element.textContent)
      return {
        userAgent: navigator.userAgent, scale: devicePixelRatio, width: innerWidth, height: innerHeight,
        theme: document.documentElement.dataset.theme, font: ctx.font, text: element.textContent,
        dimensions: [sample.width, sample.actualBoundingBoxAscent, sample.actualBoundingBoxDescent],
      }
    })
    assert.deepEqual([metrics.theme, metrics.width, metrics.height], [theme, width, height])
    assert.ok(metrics.dimensions[0] > 0)
    const environment = { project, os: [process.platform, process.arch, release()], ...metrics }
    const screen = [name, theme, width, height].join('-')
    const file = join(reference, screen)
    const capture = async () => {
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      return page.screenshot({ animations: 'disabled', caret: 'hide' })
    }
    const actual = await capture()
    if (recording) {
      await writeFile(file + '.png', actual, { flag: 'wx' })
      await writeFile(file + '.json', JSON.stringify({ environment, digest: sha(actual) }, null, 2) + '\n', { flag: 'wx' })
      continue
    }
    const manifest = JSON.parse(await readFile(file + '.json', 'utf8'))
    assert.deepEqual(environment, manifest.environment, 'Fixture environment differs for ' + screen)
    const expected = await readFile(file + '.png')
    assert.equal(sha(expected), manifest.digest)
    const pair = await compare(page, expected, actual)
    const result = { screen, host, environment, ...pair, digest: manifest.digest }
    if (!matches(pair)) {
      await mkdir('test-results/visual-pairs', { recursive: true })
      await writeFile(join('test-results/visual-pairs', host + '-' + screen + '.png'), actual)
    }
    assert.ok(matches(pair), JSON.stringify(result))
    if (name === 'MCP') {
      // Live input control: the catalog search, which stays on screen (the custom
      // server form sits below the catalog, and filling it would scroll the page).
      // The changed field must fail the visual match. Clearing it should restore
      // the same image without adding a server. The value goes in through the
      // field's input event without focus: redrawing the focus ring leaves one
      // antialiased corner pixel a level off.
      const field = page.getByRole('searchbox', { name: 'Search MCP servers' })
      const type = value => field.evaluate((element, text) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, text)
        element.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
      await type('https://example.invalid/unavailable')
      await page.getByText('No catalog server matches this search.').waitFor()
      result.changed = await compare(page, expected, await capture())
      assert.equal(await field.inputValue(), 'https://example.invalid/unavailable')
      assert.ok(!matches(result.changed))
      await type('')
      await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 51)
      result.recovered = await compare(page, expected, await capture())
      assert.equal(await field.inputValue(), '')
      assert.ok(matches(result.recovered), JSON.stringify(result))
    }
    report.push(result)
  }
  assert.deepEqual(await workspace(), before)
  assert.equal(await page.evaluate(() => window.__opendevv.mcp.length), 0)
  console.log(JSON.stringify({ host, report, unchanged: true, files: before.files.length, recording }))
})
