// Visual baseline of the main screens: AI Coding, Ask Code, MCP, Settings and Memory at 1440, 1024 and 390 px wide,
// in light and dark (30 images). Record a baseline before a change, then compare after it.
//
//   node tests/visual-baseline.mjs capture <dir> [--host web|desktop] [--force]
//   node tests/visual-baseline.mjs compare <dir> [--host web|desktop] [--tolerance 0.1] [--threshold 16] [--out <dir>]
//
// capture writes <screen>-<width>-<theme>.png and baseline.json into <dir>. It refuses to replace a baseline unless
// you pass --force. compare captures the same screens again from a fresh profile into --out (<dir>/compare by
// default) and compares each image with its baseline. A pixel differs when one of its channels moves by more than
// --threshold levels of 255. A screen passes when at most --tolerance percent of its pixels differ. Each screen with
// differing pixels also gets diff-<name>.png, with those pixels in red over a faded copy of the baseline. The report
// is written to report.json in the output directory. The run fails when a screen is over the tolerance.
//
// web (the default) runs in Chrome against the server on 127.0.0.1:3001 (OPENDEVV_BASE points it at another build);
// desktop launches the Electron app. Chrome and Electron rasterize differently, so compare on the host, machine and
// browser version that recorded the baseline (baseline.json records them, and the report says when they differ).
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { release } from 'node:os'
import { join, resolve } from 'node:path'
import { exerciseHost } from './host.mjs'

const [mode, dir, ...rest] = process.argv.slice(2)
const flag = (name, fallback) => {
  const at = rest.indexOf('--' + name)
  return at < 0 ? fallback : rest[at + 1]
}
assert.ok(['capture', 'compare'].includes(mode) && dir && !dir.startsWith('--'), 'Usage: capture|compare <dir> [options]')
const host = flag('host', 'web')
const TOLERANCE = Number(flag('tolerance', 0.1))
const THRESHOLD = Number(flag('threshold', 16))
const root = resolve(dir)
const out = resolve(flag('out', join(root, 'compare')))
assert.ok(TOLERANCE >= 0 && THRESHOLD >= 0 && THRESHOLD <= 255, 'Pass a --tolerance of 0 or more and a --threshold of 0 to 255')

const SCREENS = [['ai-coding', 'AI Coding', 'code', 'AI Coding'], ['ask-code', 'Ask Code', 'ask', 'Ask Code'],
  ['mcp', 'MCP', 'mcp', 'Give agents more tools'], ['settings', 'Settings', 'settings', 'Model, harness and appearance'],
  ['memory', 'Memory', 'memory', 'Memory']]
const SIZES = [[1440, 900], [1024, 768], [390, 844]]
const THEMES = ['light', 'dark']
const names = THEMES.flatMap(theme => SIZES.flatMap(([width]) => SCREENS.map(([id]) => `${id}-${width}-${theme}`)))

/** Waits until the screen is drawn: no notice, the graph not indexing, 3D tiles on screen drawn, fonts loaded. */
async function settle(page, key, heading) {
  await page.waitForFunction(k => window.__opendevv.eui.page === k, key)
  await page.getByRole('heading', { name: heading, exact: true }).first().waitFor()
  await page.mouse.move(0, 0)
  await page.waitForFunction(() => !window.__opendevv.toast && window.__opendevv.graphNow?.()?.status !== 'indexing')
  await page.waitForFunction(() => [...document.querySelectorAll('canvas[data-obj]')].every(canvas => {
    const box = canvas.getBoundingClientRect()
    const shown = box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth
    // The scheduler draws a tile once it knows the tile is on screen, so wait for that as well.
    const tile = canvas.__mascot
    return !shown || (tile && tile.visible && (!tile.dirty || tile.failed))
  }))
  await page.evaluate(() => document.fonts.ready)
}

/** Counts the pixels that differ beyond the threshold, in the page's own decoder, and draws them over the baseline. */
function compare(page, expected, actual) {
  return page.evaluate(async ([a, b, threshold]) => {
    const decode = async data => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), x => x.charCodeAt(0))], { type: 'image/png' }))
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
      ctx.drawImage(image, 0, 0)
      image.close()
      return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
    }
    const left = await decode(a)
    const right = await decode(b)
    if (left.width !== right.width || left.height !== right.height) {
      return { pixels: left.width * left.height, differing: left.width * left.height, peak: 255, size: [right.width, right.height] }
    }
    const diff = new ImageData(left.width, left.height)
    let differing = 0, peak = 0
    for (let i = 0; i < left.data.length; i += 4) {
      let most = 0
      for (let c = 0; c < 4; c++) most = Math.max(most, Math.abs(left.data[i + c] - right.data[i + c]))
      peak = Math.max(peak, most)
      const hit = most > threshold
      if (hit) differing++
      const faded = 255 - (255 - (left.data[i] + left.data[i + 1] + left.data[i + 2]) / 3) * 0.25
      diff.data.set(hit ? [230, 30, 40, 255] : [faded, faded, faded, 255], i)
    }
    let png = null
    if (differing) {
      const canvas = new OffscreenCanvas(left.width, left.height)
      canvas.getContext('2d').putImageData(diff, 0, 0)
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
      let text = ''
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      png = btoa(text)
    }
    return { pixels: left.width * left.height, differing, peak, png }
  }, [expected.toString('base64'), actual.toString('base64'), THRESHOLD])
}

// Content that changes with every fresh profile is painted over: the desktop app names the file that holds the
// project's memory, under a random project id.
const masked = page => ({ animations: 'disabled', caret: 'hide', mask: [page.getByText(/~\/\.opendevv\/projects\//)], maskColor: '#888888' })

/**
 * Takes screenshots until two in a row match, so a layout still settling is not recorded. Shots match when they are
 * identical or no pixel moved by more than the threshold (an edge flickering by a level or two never settles).
 */
async function stableShot(page) {
  let last = await page.screenshot(masked(page))
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))))
    const shot = await page.screenshot(masked(page))
    if (shot.equals(last) || (await compare(page, last, shot)).differing === 0) return { shot, stable: true }
    last = shot
  }
  return { shot: last, stable: false }
}

const manifest = join(root, 'baseline.json')
if (mode === 'capture') {
  assert.ok(!existsSync(manifest) || rest.includes('--force'), `${manifest} exists. Pass --force to record the baseline again.`)
  await mkdir(root, { recursive: true })
} else {
  assert.ok(existsSync(manifest), `No baseline in ${root}. Record one with: node tests/visual-baseline.mjs capture ${dir}`)
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
}
const baseline = mode === 'compare' ? JSON.parse(await readFile(manifest, 'utf8')) : null
if (baseline) assert.equal(baseline.host, host, `The baseline was recorded on ${baseline.host}; pass --host ${baseline.host}`)

await exerciseHost(host, async page => {
  page.setDefaultTimeout(process.env.CI ? 60_000 : 20_000)
  // The app's own reduced-motion setting turns looping 3D tiles into stills, so a capture never lands mid-loop.
  assert.equal(await page.evaluate(() => (window.__opendevv.set('motion', 'reduced'), window.OPENDEVV_REDUCED_MOTION)), true)
  const environment = await page.evaluate(() => ({ userAgent: navigator.userAgent, scale: devicePixelRatio }))
  Object.assign(environment, { host, os: [process.platform, process.arch, release()] })
  const results = []
  // Visit every screen once before the first capture, so each one is captured after its lazy parts have loaded.
  await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] })
  for (const [, title, key, heading] of SCREENS) {
    await page.getByTitle(title, { exact: true }).first().click()
    await settle(page, key, heading)
  }
  for (const theme of THEMES) {
    // Change the theme where the header has room for its switch, then keep it for every size.
    await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] })
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    const toggle = page.getByLabel('Switch to ' + theme + ' theme', { exact: true })
    if (await toggle.isVisible()) await toggle.click()
    await page.locator('html[data-theme="' + theme + '"]').waitFor()
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      for (const [id, title, key, heading] of SCREENS) {
        const name = `${id}-${width}-${theme}`
        await page.getByTitle(title, { exact: true }).first().click()
        await settle(page, key, heading)
        const { shot, stable } = await stableShot(page)
        if (!stable) console.log(`Note: ${name} kept changing; the last of 21 captures was kept.`)
        if (mode === 'capture') {
          await writeFile(join(root, name + '.png'), shot)
          continue
        }
        await writeFile(join(out, name + '.png'), shot)
        const { png, ...pair } = await compare(page, await readFile(join(root, name + '.png')), shot)
        if (png) await writeFile(join(out, 'diff-' + name + '.png'), Buffer.from(png, 'base64'))
        const percent = (pair.differing / pair.pixels) * 100
        results.push({ name, stable, ...pair, percent: Math.round(percent * 1000) / 1000, pass: percent <= TOLERANCE })
      }
    }
  }
  if (mode === 'capture') {
    await writeFile(manifest, JSON.stringify({ recorded: new Date().toISOString(), environment, host, screens: names }, null, 2) + '\n')
    console.log(`visual baseline (${host}): ${names.length} screens recorded in ${root}`)
    return
  }
  const sameEnvironment = JSON.stringify(environment) === JSON.stringify(baseline.environment)
  const failed = results.filter(r => !r.pass)
  const report = { compared: new Date().toISOString(), baseline: root, host, tolerance: TOLERANCE, threshold: THRESHOLD, sameEnvironment, failed: failed.length, results }
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  for (const r of results) console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${r.name.padEnd(24)} ${String(r.percent).padStart(7)}% differ (peak ${r.peak})`)
  if (!sameEnvironment) console.log('Note: the baseline was recorded with another browser, scale or OS; see baseline.json.')
  assert.deepEqual(results.map(r => r.name), names, 'Every baseline screen is compared')
  assert.equal(failed.length, 0, `${failed.length} of ${results.length} screens differ by more than ${TOLERANCE}% (see ${out})`)
  console.log(`visual baseline (${host}): ${results.length} screens within ${TOLERANCE}% of the baseline`)
})
