import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { mkdir, mkdtemp, rm, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { score } from './score.mjs'
import { fps, shots, duration } from './timeline.mjs'

process.chdir(import.meta.dirname)
const destination = '../../docs/tour'
const { outputFiles } = await build({
  absWorkingDir: import.meta.dirname, entryPoints: ['./film.jsx'], bundle: true, write: false, minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
})
const browser = await chromium.launch(process.env.OPENDEVV_CHROMIUM ? {} : { channel: 'chrome' })

const output = await mkdtemp(join(import.meta.dirname, 'node_modules/.render-'))
try {
  // A single, offline page owns the clock. Use path-independent assets
  // so the renderer never needs to serve a port or read a user's profile.
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', error => console.error(error))
  const sources = new Map(shots.map(({ image }) => [image, join(destination, 'frames', image + '.png')]))
  sources.set('font', '../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')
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
  await page.addScriptTag({ content: outputFiles[0].text })
  await page.waitForFunction(() => window.seek)
  await page.evaluate(async names => {
    await document.fonts.load('600 48px Geist')
    await Promise.all(names.map(name => {
      const image = new Image()
      image.src = 'https://tour.invalid/' + name
      return image.decode().then(() => {
        if (image.width !== 1600 || image.height !== 900) throw Error('Unexpected capture dimensions for ' + name)
      })
    }))
  }, [...sources.keys()].filter(key => key !== 'font'))
  const cdp = await page.context().newCDPSession(page)
  async function capture(frame) {
    await page.evaluate(frame => window.seek(frame), frame)
    const result = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 97 })
    return Buffer.from(result.data, 'base64')
  }
  if (process.argv.includes('--proof')) {
    const dir = '../../test-results'
    await mkdir(dir, { recursive: true })
    for (const { image, start } of shots) {
      await writeFile(join(dir, 'tour-' + image + '.jpg'), await capture(Math.round((start + 1) * fps)))
    }
  } else {
    const track = join(output, 'track.pcm')
    const movie = join(output, 'opendevv.mp4')
    await writeFile(track, score())
    const encoder = spawn('ffmpeg', [
      '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-f', 's16le', '-ar', '48000', '-ac', '1', '-i', track,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-force_key_frames', '0,20,30', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', movie,
    ], { stdio: ['pipe', 'ignore', 'inherit'] })
    const finished = once(encoder, 'close')
    async function* frames() {
      for (let frame = 0; frame < duration * fps; frame++) {
        if (frame % (fps * 5) === 0) console.log('Rendering second', frame / fps)
        yield await capture(frame)
      }
    }
    const [[code]] = await Promise.all([finished, pipeline(frames(), encoder.stdin)])
    if (code !== 0) throw Error('Video encoding failed')
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_streams', '-of', 'json', movie])).streams[0]
    if (+info.nb_frames !== duration * fps || +info.duration !== duration) throw Error('Unexpected frame count')
    const preview = join(output, 'watch.gif')
    const palette = 'fps=4,scale=800:450:flags=lanczos,split[x][y];[x]palettegen=stats_mode=diff[p];' +
      '[y][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle'
    execFileSync('ffmpeg', ['-v', 'error', '-i', movie, '-vf', palette, '-loop', '0', preview])
    await rename(movie, join(destination, 'opendevv.mp4'))
    await rename(preview, join(destination, 'watch.gif'))
  }
} finally {
  await browser.close()
  await rm(output, { recursive: true, force: true })
}
