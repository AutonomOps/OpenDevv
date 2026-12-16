import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const base = 'http://127.0.0.1:3001/tour'
const offline = new URL('../docs/tour/index.html', import.meta.url).href
const url = base + '/opendevv.mp4'
const bytes = await readFile('docs/tour/opendevv.mp4')
const head = await fetch(url, { method: 'HEAD' })
assert.equal(head.status, 200)
assert.equal(head.headers.get('content-type'), 'video/mp4')
assert.equal(head.headers.get('accept-ranges'), 'bytes')
assert.equal(Number(head.headers.get('content-length')), bytes.length)
for (const [range, from, to] of [['0-9', 0, 10], ['-10', bytes.length - 10, bytes.length],
  [bytes.length - 20 + '-', bytes.length - 20, bytes.length]]) {
  const response = await fetch(url, { headers: { Range: 'bytes=' + range } })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes ' + from + '-' + (to - 1) + '/' + bytes.length)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(from, to))
}
for (const range of [bytes.length + '-', '-0', '20-19']) {
  const response = await fetch(url, { headers: { Range: 'bytes=' + range } })
  assert.equal(response.status, 416)
  assert.equal(response.headers.get('content-range'), 'bytes */' + bytes.length)
}
assert.equal((await fetch(base + '/frames/home.png')).status, 404)
const script = await fetch(base + '/transcript.js')
assert.match(script.headers.get('content-type'), /^text\/javascript/)
assert.equal(await script.text(), await readFile('docs/tour/transcript.js', 'utf8'))

async function playing(page, start) {
  await page.waitForFunction(position => {
    const v = document.querySelector('video')
    return !v.paused && !v.seeking && v.currentTime > position && v.currentTime < position + 2
  }, start)
}

async function paused(page, target) {
  // currentTime changes immediately. Wait for a decoded frame at the new
  // position so a stalled or superseded seek cannot pass this assertion.
  await page.waitForFunction(time => {
    const v = document.querySelector('video')
    return v.paused && !v.seeking && v.readyState >= 2 &&
      Math.abs(v.currentTime - time) < .05 && Math.abs(window.presentedTime - time) < .05
  }, target)
}

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const inspected = []
try {
  for (const [location, width, height] of [[base, 1440, 900], [base + '/', 768, 1024],
    [base + '/', 375, 812], [offline, 320, 568], [offline, 960, 720]]) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: width < 900, colorScheme: 'dark',
      reducedMotion: width < 900 ? 'reduce' : 'no-preference',
    })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      const address = request.url()
      const allowed = location === offline ? new URL('.', offline).href : base + '/'
      if (address !== location && !address.startsWith(allowed)) errors.push(address)
    })
    await page.goto(location)
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1)
    const video = page.locator('video')
    const metadata = await video.evaluate(v => {
      function record(_, frame) {
        window.presentedTime = frame.mediaTime
        v.requestVideoFrameCallback(record)
      }
      v.requestVideoFrameCallback(record)
      return [v.duration, v.videoWidth, v.videoHeight, v.paused, v.controls, v.playsInline]
    })
    assert.equal(await page.locator('a[download]').getAttribute('href'), 'opendevv.mp4')
    assert.equal(await page.locator('#previous').getAttribute('aria-disabled'), 'true')
    assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
    for (const position of [20, 30, 0]) {
      const chapter = page.locator('[data-start="' + position + '"]')
      await chapter.press('Enter')
      await playing(page, position)
      assert.equal(await chapter.getAttribute('aria-current'), 'time')
    }
    const steps = await page.locator('[data-pause]').all()
    assert.equal(steps.length, 15)
    for (const step of steps) {
      const time = Number(await step.getAttribute('data-pause'))
      if (width < 900) await step.tap()
      else await step.click()
      await paused(page, time)
      assert.equal(await step.getAttribute('aria-current'), 'time')
      assert.equal(await page.locator('#current').textContent(), await step.textContent())
    }
    assert.equal(await page.locator('#next').getAttribute('aria-disabled'), 'true')
    await page.locator('#previous').press('ArrowLeft')
    await paused(page, 36.2)
    await page.locator('#next').press('ArrowRight')
    await paused(page, 39.1)

    await page.locator('#replay').click()
    await playing(page, 0)
    // Several competing navigation requests in one event loop turn.
    await page.evaluate(() => {
      document.querySelector('[data-start="20"]').click()
      document.querySelector('[data-start="30"]').click()
      document.querySelector('[data-pause="12"]').click()
    })
    await paused(page, 12)
    await page.locator('#next').click()
    await paused(page, 14)
    await page.locator('#previous').click()
    await paused(page, 12)
    if (process.env.OPENDEVV_CAPTURE) await page.screenshot({ path: 'test-results/tour/player-' + width + '.png', fullPage: true })

    await page.locator('summary').click()
    const lines = page.locator('#transcript button')
    const cues = await page.evaluate(() => window.tourCaptions)
    assert.equal(await lines.count(), cues.length)
    assert.equal(cues[0].start, 0)
    assert.equal(cues.at(-1).end, 40)
    for (const [i, cue] of cues.entries()) {
      assert.equal(cue.start, cues[i - 1]?.end ?? 0)
      assert.ok(cue.start < cue.end && cue.text.trim().length > 0)
      assert.ok((await lines.nth(i).textContent()).endsWith(cue.text))
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await lines.filter({ hasText: 'CodeHawk spots' }).press('Enter')
    await playing(page, 30)
    assert.equal(await page.locator('[data-start="30"]').getAttribute('aria-current'), 'time')
    assert.deepEqual(errors, [])
    await page.close()
    console.info('PASS player', width, location === offline ? 'offline' : 'web')
    inspected.push(metadata)
  }
  for (const metadata of inspected) assert.deepEqual(metadata, [40, 3840, 2160, true, true, true])
} finally {
  await browser.close()
}
