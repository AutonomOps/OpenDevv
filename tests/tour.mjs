import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { films as catalog, published, fallback, sources } from '../tools/tour/catalog.mjs'

const base = new URL('tour', process.env.OPENDEVV_BASE || 'http://127.0.0.1:3001/').href
const offline = new URL('../docs/tour/index.html', import.meta.url).href
// Expectations for every film the player links, from the shared catalog. The
// last two steps and two steps in the middle exercise step navigation.
const films = Object.fromEntries(published.map(id => {
  const { src, duration, chapters, steps } = catalog[id]
  const middle = Math.floor(steps.length / 2)
  return [id, { file: src, seconds: duration, chapters: chapters.map(chapter => chapter.start),
    stops: steps.slice(-2).map(step => step.pause), seek: [steps[middle].pause, steps[middle + 1].pause] }]
}))
const [primary, secondary] = published

async function checkRanges(file) {
  const url = base + '/' + file
  const bytes = await readFile('docs/tour/' + file)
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
}

for (const { file } of Object.values(films)) await checkRanges(file)
assert.equal((await fetch(base + '/frames/home.png')).status, 404)
for (const file of [...Object.keys(catalog).map(id => sources(id).transcript), 'films.js']) {
  const script = await fetch(base + '/' + file)
  assert.match(script.headers.get('content-type'), /^text\/javascript/)
  assert.equal(await script.text(), await readFile('docs/tour/' + file, 'utf8'))
}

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

async function inspectFilm(page, id, width) {
  const { file, seconds, chapters, stops, seek } = films[id]
  const video = page.locator('video')
  await page.waitForFunction(duration => document.querySelector('video').duration === duration, seconds)
  const metadata = await video.evaluate(v => {
    function record(_, frame) {
      window.presentedTime = frame.mediaTime
      v.requestVideoFrameCallback(record)
    }
    v.requestVideoFrameCallback(record)
    return [v.videoWidth, v.videoHeight, v.controls, v.playsInline, v.muted]
  })
  assert.deepEqual(metadata, [3840, 2160, true, true, true])
  if (width < 900) assert.deepEqual(await video.evaluate(v => [v.paused, v.currentTime]), [true, 0])
  else await playing(page, 0)
  assert.equal(await page.locator('a[download]').getAttribute('href'), file)
  assert.equal(await page.locator('#films [aria-current]').getAttribute('href'), '#' + id)
  assert.equal(await page.locator('#previous').getAttribute('aria-disabled'), 'true')
  assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
  assert.deepEqual(await page.locator('[data-start]').evaluateAll(all => all.map(el => +el.dataset.start)), chapters)
  for (const position of [...chapters.slice(1), 0]) {
    const chapter = page.locator('[data-start="' + position + '"]')
    await chapter.press('Enter')
    await playing(page, position)
    assert.equal(await chapter.getAttribute('aria-current'), 'time')
  }
  const steps = await page.locator('[data-pause]').all()
  assert.equal(steps.length, catalog[id].steps.length)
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
  await paused(page, stops[0])
  await page.locator('#next').press('ArrowRight')
  await paused(page, stops[1])

  await page.locator('#replay').click()
  await playing(page, 0)
  // Several competing navigation requests in one event loop turn.
  await page.evaluate(([start, end, stop]) => {
    document.querySelector('[data-start="' + start + '"]').click()
    document.querySelector('[data-start="' + end + '"]').click()
    document.querySelector('[data-pause="' + stop + '"]').click()
  }, [chapters[1], chapters.at(-1), seek[0]])
  await paused(page, seek[0])
  await page.locator('#next').click()
  await paused(page, seek[1])
  await page.locator('#previous').click()
  await paused(page, seek[0])
  if (process.env.OPENDEVV_CAPTURE) await page.screenshot({ path: 'test-results/tour/' + id + '-' + width + '.png', fullPage: true })

  // Both routes to sound preserve a position chosen by the viewer.
  await video.evaluate(v => { v.muted = false })
  await page.getByRole('button', { name: 'Mute audio' }).click()
  await paused(page, seek[0])
  await page.getByRole('button', { name: 'Watch with sound' }).click()
  await playing(page, seek[0])
  assert.equal(await video.evaluate(v => v.muted), false)

  await page.locator('summary').click()
  const lines = page.locator('#transcript button')
  const cues = await page.evaluate(key => window[window.tourFilms[key].captions], id)
  assert.equal(await lines.count(), cues.length)
  assert.equal(cues[0].start, 0)
  assert.equal(cues.at(-1).end, seconds)
  for (const [i, cue] of cues.entries()) {
    assert.equal(cue.start, cues[i - 1]?.end ?? 0)
    assert.ok(cue.start < cue.end && cue.text.trim().length > 0)
    assert.ok((await lines.nth(i).textContent()).endsWith(cue.text))
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const lastChapter = chapters.at(-1)
  const line = cues.findIndex(cue => cue.start >= lastChapter)
  assert.ok(line >= 0)
  await lines.nth(line).press('Enter')
  await playing(page, cues[line].start)
  assert.equal(await page.locator('[data-start="' + lastChapter + '"]').getAttribute('aria-current'), 'time')
}

async function switchFilms(page, first) {
  const other = published[(published.indexOf(first) + 1) % published.length]
  await page.locator('#films a[href="#' + other + '"]').click()
  await page.waitForFunction(duration => document.querySelector('video').duration === duration, films[other].seconds)
  assert.equal(await page.locator('video').evaluate(v => v.muted), true)
  assert.equal(await page.locator('a[download]').getAttribute('href'), films[other].file)
  assert.equal(await page.locator('#transcript button').first().textContent(),
    '00:00' + await page.evaluate(key => window[window.tourFilms[key].captions][0].text, other))
  await page.goBack()
  await page.waitForFunction(duration => document.querySelector('video').duration === duration, films[first].seconds)
  assert.equal(await page.locator('#films [aria-current]').getAttribute('href'), '#' + first)
}

async function chapterLinks(browser, location) {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const downloads = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  const [a, b] = [films[primary], films[secondary]]
  try {
    await page.goto(location + '#' + primary + '?t=' + a.chapters.at(-2))
    const slider = page.getByRole('slider', { name: 'Seek in film' })
    const film = page.locator('video')
    await page.waitForFunction(() => document.querySelector('video').readyState >= 2)
    assert.equal(await film.evaluate(v => v.currentTime), a.chapters.at(-2))
    assert.equal(await slider.getAttribute('max'), String(a.seconds))
    await slider.click()
    await page.waitForFunction(half => Math.abs(document.querySelector('video').currentTime - half) < 0.2, a.seconds / 2)
    const before = Number(await slider.inputValue())
    await slider.press('ArrowRight')
    assert.ok(Math.abs(Number(await slider.inputValue()) - before - .1) < .01)
    await slider.press('Home')
    assert.equal(await film.evaluate(v => v.currentTime), 0)
    for (const [hash, time] of [[primary + '?t=' + a.chapters[1], a.chapters[1]], [primary + '?t=-1', 0],
      [secondary + '?t=' + (b.seconds - 5), b.seconds - 5], [secondary + '?t=' + b.seconds, 0], [secondary + '?t=NaN', 0],
      [primary + '?t=' + (a.seconds * .3 + .5), a.seconds * .3 + .5]]) {
      await page.goto(location + '#' + hash)
      await page.waitForFunction(([time, duration]) => {
        const v = document.querySelector('video')
        return v.duration === duration && v.paused && !v.seeking && v.readyState >= 2 && v.currentTime === time
      }, [time, films[hash.split('?')[0]].seconds])
      assert.equal(Number(await slider.inputValue()), time)
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(location + '#' + secondary + '?t=' + b.chapters.at(-1))
    await playing(page, b.chapters.at(-1))
    await page.goto(location + '#' + secondary + '?t=' + b.chapters.at(-2))
    await playing(page, b.chapters.at(-2))
    await page.getByRole('button', { name: 'Watch with sound' }).click()
    await playing(page, b.chapters.at(-2))
    await slider.scrollIntoViewIfNeeded()
    const bar = await slider.boundingBox()
    const move = fraction => page.mouse.move(bar.x + bar.width * fraction, bar.y + bar.height / 2)
    await move(.6)
    await page.mouse.down()
    const held = Number(await slider.inputValue())
    assert.ok(Math.abs(held - .6 * b.seconds) < .6)
    const heldAt = target => page.waitForFunction(time => {
      const v = document.querySelector('video')
      return v.paused && !v.seeking && Math.abs(v.currentTime - time) < .05
    }, target)
    await heldAt(held)
    await move(1.1)
    await heldAt(b.seconds)
    await move(.25)
    const released = Number(await slider.inputValue())
    assert.ok(Math.abs(released - .25 * b.seconds) < .6)
    await page.mouse.up()
    await playing(page, released)
    assert.deepEqual(downloads, [])
    console.info('PASS film links and pointer seeking', location)
  } finally {
    await page.close()
  }
}

async function playbackRecovery(browser) {
  const page = await browser.newPage({ reducedMotion: 'no-preference' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    // Refuse only the first automatic play. The next play comes directly
    // from a user gesture and must use the real browser media stack.
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        HTMLMediaElement.prototype.play = play
        return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))
      }
    })
    await page.goto(base + '/#' + primary)
    const video = page.locator('video')
    assert.equal(await video.evaluate(v => v.paused), true)
    await page.getByRole('button', { name: 'Watch with sound' }).click()
    await playing(page, 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => document.querySelector('video').paused)

    const movie = base + '/' + films[secondary].file
    await page.route(movie, route => route.abort())
    await page.locator('#films a[href="#' + secondary + '"]').click()
    await page.getByRole('alert').waitFor()
    assert.ok((await page.getByRole('alert').textContent()).includes(films[secondary].file))
    await page.unroute(movie)
    // Retry the same element without changing routes or picking another film.
    await page.locator('#replay').click()
    await playing(page, 0)
    assert.equal(await video.evaluate(v => v.duration), films[secondary].seconds)
    await page.locator('#error').waitFor({ state: 'hidden' })
    const duration = seconds => page.waitForFunction(seconds => document.querySelector('video').duration === seconds, seconds)
    await page.locator('#films a[href="#' + primary + '"]').click()
    await duration(films[primary].seconds)
    await page.locator('#films a[href="#' + secondary + '"]').click()
    await duration(films[secondary].seconds)
    assert.equal(await page.locator('#error').isVisible(), false)
    await page.locator('#replay').click()
    await playing(page, 0)
    assert.deepEqual(errors, [])
    console.info('PASS player autoplay refusal, motion preference and missing media recovery')
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
try {
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({ javaScriptEnabled })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    if (javaScriptEnabled) await page.route(base + '/films.js', route => route.abort())
    await page.goto(base + '/#' + primary)
    assert.deepEqual(await page.locator('#films a').evaluateAll(links => links.map(link => link.getAttribute('href'))),
      published.map(id => films[id].file))
    assert.equal(await page.locator('a[download], .player, details').filter({ visible: true }).count(), 0)
    assert.deepEqual(errors, [])
    await page.close()
  }
  await playbackRecovery(browser)
  for (const address of [base + '/', offline]) await chapterLinks(browser, address)
  for (const [location, width, height] of [[base, 1440, 900], [base + '/', 768, 1024],
    [base + '/', 375, 812], [offline, 320, 568], [offline, 960, 720]]) {
    for (const id of Object.keys(films)) {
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
      await page.goto(location + (id === fallback ? '' : '#' + id))
      await inspectFilm(page, id, width)
      await switchFilms(page, id)
      assert.deepEqual(errors, [])
      await page.close()
      console.info('PASS player', id, width, location === offline ? 'offline' : 'web')
    }
  }
} finally {
  await browser.close()
}
