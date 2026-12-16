// Audit the distributed files independently of the render process.
// This can run on a clean checkout with Node and FFmpeg, without Chrome,
// the authoring dependencies, source captures, model files or a server.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fps, shots as signIn, screenWidth } from './timeline.mjs'
import { shots as intro } from './intro-timeline.mjs'
import { films } from './catalog.mjs'

const root = join(import.meta.dirname, '../../docs/tour')
const probe = (file, ...args) => JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-of', 'json', ...args, file,
]))

async function verifyFilm({ src, preview: filename, duration, chapters }, shots) {
  const film = join(root, src)
  const gif = join(root, filename)
  const bytes = await readFile(film)
  assert.ok(bytes.length < 50 * 1024 ** 2, 'Film exceeds the download budget')
  // Parse actual top-level boxes. The characters "moov" can also appear
  // inside compressed media or metadata without identifying a real box.
  const boxes = []
  for (let i = 0; i < bytes.length;) {
    const length = bytes.readUInt32BE(i)
    const size = length === 1 ? Number(bytes.readBigUInt64BE(i + 8)) : length || bytes.length - i
    assert.ok(size >= (length === 1 ? 16 : 8) && i + size <= bytes.length, 'Invalid MP4 box')
    boxes.push(bytes.toString('ascii', i + 4, i + 8))
    i += size
  }
  assert.ok(boxes.includes('moov') && boxes.indexOf('moov') < boxes.indexOf('mdat'), 'Fast start required')
  const { streams } = probe(film, '-show_streams')
  const video = streams.find(s => s.codec_type === 'video')
  const audio = streams.find(s => s.codec_type === 'audio')
  assert.deepEqual([video.codec_name, video.width, video.height, video.avg_frame_rate, +video.nb_frames, +video.duration],
    ['h264', 3840, 2160, '60/1', duration * 60, duration])
  assert.deepEqual([audio.codec_name, +audio.sample_rate, audio.channels, +audio.duration], ['aac', 48000, 2, duration])
  assert.equal(+video.nb_frames, duration * fps)
  const keys = probe(film, '-select_streams', 'v:0', '-skip_frame', 'nokey', '-show_entries', 'frame=pts_time')
  for (const { start: at } of chapters) assert.ok(keys.frames.some(f => +f.pts_time === at), 'Missing keyframe at ' + at)
  for (const shot of shots) assert.ok(shot.focus[2] * screenWidth <= 5760, 'Upscaled capture ' + shot.image)

  const preview = probe(gif, '-show_streams').streams[0]
  assert.deepEqual([preview.width, preview.height, +preview.nb_frames, +preview.duration, preview.r_frame_rate],
    [1152, 648, 120, 4.8, '25/1'])
  const loop = Buffer.concat([Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])])
  assert.ok((await readFile(gif)).includes(loop), 'Preview must loop')

  // Verify the delivered AAC after encoding. Peaks may differ from the PCM mix.
  const measured = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', film, '-vn', '-af',
    'loudnorm=I=-16:TP=-2:LRA=8:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' })
  assert.equal(measured.status, 0, measured.stderr)
  const levels = JSON.parse(measured.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0] ?? '{}')
  assert.ok(Math.abs(+levels.input_i + 16) <= .5 && +levels.input_tp <= -1, 'Check narration levels')
  console.log(src, video.nb_frames, 'frames,', levels.input_i, 'LUFS,', levels.input_tp, 'dBTP')
}

assert.equal(films.intro.duration, 60)
assert.equal(films['sign-in'].duration, 40)
await verifyFilm(films.intro, intro)
await verifyFilm(films['sign-in'], signIn)

async function verifyGallery(folder, names, dimensions) {
  const gallery = join(root, folder)
  const files = (await readdir(gallery)).filter(f => f.endsWith('.png')).sort()
  assert.deepEqual(files, names.map(s => s + '.png').sort())
  for (const name of names) {
    const image = probe(join(gallery, name + '.png'), '-show_streams').streams[0]
    assert.equal(image.codec_name, 'png')
    assert.deepEqual([image.width, image.height], dimensions(name), name)
  }
}

const inspectors = ['enhance', 'graph', 'skills', 'workflow']
await verifyGallery('frames', ['ask', 'before', 'diff', 'findings', 'model', 'verified', ...inspectors],
  name => inspectors.includes(name) ? [1600, 2060] : [2880, 1800])
const featureSizes = {
  amplify: [2496, 1740], blueprint: [2496, 1800], codeinsights: [2496, 2000],
  codeviz: [2912, 1900], docforge: [2496, 2760], experts: [2496, 1552],
  'file-compare': [2848, 1920], 'flow-iq': [2496, 4392], 'prompt-lab': [2496, 1800],
  testpilot: [2496, 1800],
}
await verifyGallery('features', Object.keys(featureSizes), name => featureSizes[name])
console.log('Verified both 4K films, chapter keyframes, looping previews and twenty stills.')
