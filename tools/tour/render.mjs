import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { mkdir, mkdtemp, rm, writeFile, rename, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { fps, screenWidth } from './timeline.mjs'
import { renderPreview } from './preview.mjs'
// The player and encoder must agree on chapter access and filenames.
import { films, sources as authoring } from './catalog.mjs'

process.chdir(import.meta.dirname)
const destination = '../../docs/tour'
// Name the film by its id in docs/tour/films.js, for example intro.
const filmID = process.argv.slice(2).find(arg => !arg.startsWith('--'))
const source = authoring(filmID)
const raw = '../../.opendevv/tour/' + source.captures
const { shots } = await import('./' + source.timeline)
const film = films[filmID]
const { duration } = film
const targets = JSON.parse(await readFile(join(raw, 'positions.json')))
const typing = {}
const sources = new Map()
const { question, task } = await import('./' + source.scenario)
const prompts = { question, task }
for (const shot of shots) {
  if (shot.focus[2] * screenWidth > 5760) throw Error('Undersized capture for ' + shot.image)
  const path = join(raw, shot.image + '.png')
  const png = await readFile(path)
  if (png.readUInt32BE(16) !== 5760 || png.readUInt32BE(20) !== 3600) throw Error('Capture again at scale 4 for ' + shot.image)
  sources.set(shot.image, path)
  // A rehearsal can also record states of one element, such as the code graph
  // building up. Like the typing states, they cover the recorded box in order,
  // then the full capture shows.
  const count = targets[shot.image + 'Frames']
  if (count !== undefined) {
    const box = targets[shot.image + 'Box']
    if (!box || !(count > 0)) throw Error('Capture the frames again for ' + shot.image)
    typing[shot.image] = []
    for (let i = 1; i <= count; i++) {
      const name = shot.image + '-' + i + '.png'
      const frame = await readFile(join(raw, name))
      if (Math.abs(frame.readUInt32BE(16) - box.width * 4) > 4) throw Error('Capture again at scale 4 for ' + name)
      sources.set(name, join(raw, name))
      typing[shot.image].push(name)
    }
    continue
  }
  const text = prompts[shot.image]
  if (text === undefined) continue
  const captured = targets[shot.image + 'Text']
  if (!targets[shot.image + 'Box'] || (captured !== undefined && captured !== text)) {
    throw Error('Capture the current text again for ' + shot.image)
  }
  // Both capture scripts save even-length prefixes, excluding the final text.
  // Ignore leftover PNGs when a prompt gets shorter, including on older captures.
  const order = []
  for (let i = 2; i < text.length; i += 2) {
    const name = shot.image + '-' + i + '.png'
    const frame = join(raw, name)
    if (!(await stat(frame)).isFile()) throw Error('Invalid typing frame ' + name)
    order.push(name)
    sources.set(name, frame)
  }
  typing[shot.image] = order
}
sources.set('font', '../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')
const { outputFiles } = await build({
  absWorkingDir: import.meta.dirname, entryPoints: ['./film.jsx'], bundle: true, write: false, minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
})
const browser = await chromium.launch(process.env.OPENDEVV_CHROMIUM ? {} : { channel: 'chrome' })
const output = await mkdtemp(join(import.meta.dirname, 'node_modules/.render-'))

async function stage() {
  // Everything, including the font, comes from the checkout. No server or
  // personal browser profile is involved during the composition pass.
  const page = await browser.newPage({ viewport: { width: 3840, height: 2160 } })
  page.on('pageerror', error => console.error(error))
  await page.route('**/*', async route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (!sources.has(name)) return route.abort()
    return route.fulfill({ path: sources.get(name), headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.setContent(`<style>
    @font-face{font-family:Geist;src:url("https://tour.invalid/font") format("woff2");font-weight:100 900}
    body{margin:0;font-family:Geist,sans-serif}
    *{box-sizing:border-box}
  </style><div id="player"></div>`)
  await page.addScriptTag({ path: join(destination, source.transcript) })
  await page.evaluate(async values => {
    Object.assign(window, values)
    await document.fonts.load('600 48px Geist')
  }, { targets, typing, scenes: shots, filmID, tourFilms: films })
  await page.addScriptTag({ content: outputFiles[0].text })
  await page.waitForFunction(() => window.seek)
  const cdp = await page.context().newCDPSession(page)
  return async frame => {
    await page.evaluate(frame => window.seek(frame), frame)
    const result = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
    return Buffer.from(result.data, 'base64')
  }
}

try {
  if (process.argv.includes('--proof')) {
    const dir = '../../.opendevv/tour/' + filmID + '-proofs'
    await mkdir(dir, { recursive: true })
    const capture = await stage()
    for (const { image, start, end } of shots) {
      await writeFile(join(dir, image + '.png'), await capture(Math.floor((.22 * start + .78 * end) * fps)))
      console.log(image)
    }
  } else {
    const movie = join(output, film.src)
    const track = '../../.opendevv/tour/' + source.track
    const workers = await Promise.all(Array.from({ length: 3 }, stage))
    const encoder = spawn('ffmpeg', [
      '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0',
      '-i', track, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
      '-force_key_frames', film.chapters.map(c => c.start).join(','), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', movie,
    ], { stdio: ['pipe', 'ignore', 'inherit'] })
    const finished = once(encoder, 'close')
    // Each tab owns its Remotion clock. Commit the results in frame order,
    // limiting outstanding work so FFmpeg can apply backpressure.
    async function* frames() {
      for (let frame = 0; frame < duration * fps; frame += workers.length) {
        if (frame % fps === 0) console.log('Rendering second', frame / fps)
        yield* await Promise.all(workers.slice(0, duration * fps - frame).map((capture, i) => capture(frame + i)))
      }
    }
    const [[code]] = await Promise.all([finished, pipeline(frames(), encoder.stdin)])
    if (code !== 0) throw Error('Video encoding failed')
    const [video, audio] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', movie])).streams
    if (+video.nb_frames !== duration * fps || +video.duration !== duration || video.width !== 3840 ||
      video.height !== 2160 || video.codec_name !== 'h264' || +audio.duration !== duration ||
      audio.channels !== 2 || +audio.sample_rate !== 48000) throw Error('Unexpected stream format')
    if ((await stat(movie)).size >= 50 * 1024 ** 2) throw Error('Film exceeds the download budget')
    const preview = join(output, film.preview)
    await renderPreview(movie, preview, duration)
    await rename(movie, join(destination, film.src))
    await rename(preview, join(destination, film.preview))
  }
} finally {
  await browser.close()
  await rm(output, { recursive: true, force: true })
}
