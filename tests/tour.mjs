import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const base = 'http://127.0.0.1:3001/tour'
const url = base + '/opendevv.mp4'
const bytes = await readFile('docs/tour/opendevv.mp4')
const head = await fetch(url, { method: 'HEAD' })
assert.equal(head.status, 200)
assert.equal(head.headers.get('content-type'), 'video/mp4')
assert.equal(Number(head.headers.get('content-length')), bytes.length)
for (const [range, from, to] of [['0-9', 0, 10], ['-10', bytes.length - 10, bytes.length],
  [bytes.length - 20 + '-', bytes.length - 20, bytes.length]]) {
  const response = await fetch(url, { headers: { Range: 'bytes=' + range } })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes ' + from + '-' + (to - 1) + '/' + bytes.length)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(from, to))
}
assert.equal((await fetch(url, { headers: { Range: 'bytes=' + bytes.length + '-' } })).status, 416)
assert.equal((await fetch(base + '/frames/home.png')).status, 404)

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
try {
  for (const [location, width] of [[base, 1440], [base + '/', 375],
    [new URL('../docs/tour/index.html', import.meta.url).href, 960]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      if (!request.url().startsWith(location.startsWith('file:') ? 'file:' : base)) errors.push(request.url())
    })
    await page.goto(location)
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1)
    assert.deepEqual(await page.locator('video').evaluate(v => [v.duration, v.videoWidth, v.videoHeight]), [40, 1920, 1080])
    for (const position of [20, 30, 0]) {
      const chapter = page.locator('[data-start="' + position + '"]')
      await chapter.press('Enter')
      await page.waitForFunction(start => {
        const v = document.querySelector('video')
        return !v.paused && v.currentTime > start && v.currentTime < start + 3
      }, position)
      assert.equal(await chapter.getAttribute('aria-current'), 'time')
    }
    await page.locator('summary').click()
    for (const step of await page.locator('[data-pause]').all()) {
      const time = Number(await step.getAttribute('data-pause'))
      await step.click()
      await page.waitForFunction(target => {
        const v = document.querySelector('video')
        return v.paused && !v.seeking && Math.abs(v.currentTime - target) < .05
      }, time)
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    if (process.env.OPENDEVV_CAPTURE) await page.screenshot({ path: 'test-results/tour/player-' + width + '.png', fullPage: true })
    await page.close()
    console.info('PASS tour', width, location.startsWith('file:') ? 'offline' : 'web')
  }
} finally {
  await browser.close()
}
