// Audit the distributed files independently of the render process.
// This can run on a clean checkout with Node and FFmpeg, without Chrome,
// the authoring dependencies, source captures, model files or a server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { duration, fps, shots, screenWidth } from './timeline.mjs'

const root = join(import.meta.dirname, '../../docs/tour')
const film = join(root, 'opendevv.mp4')
const gif = join(root, 'watch.gif')
const probe = (file, ...args) => JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-of', 'json', ...args, file,
]))
const bytes = await readFile(film)
assert.ok(bytes.length < 100 * 1024 ** 2, 'GitHub file limit exceeded')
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
  ['h264', 3840, 2160, '60/1', 2400, 40])
assert.deepEqual([audio.codec_name, +audio.sample_rate, audio.channels, +audio.duration], ['aac', 48000, 2, 40])
assert.equal(+video.nb_frames, duration * fps)
const keys = probe(film, '-select_streams', 'v:0', '-skip_frame', 'nokey', '-show_entries', 'frame=pts_time')
for (const at of [0, 20, 30]) assert.ok(keys.frames.some(f => +f.pts_time === at), 'Missing keyframe at ' + at)
for (const shot of shots) assert.ok(shot.focus[2] * screenWidth <= 5760, 'Upscaled capture ' + shot.image)

const preview = probe(gif, '-show_streams').streams[0]
assert.deepEqual([preview.width, preview.height, +preview.nb_frames, +preview.duration, preview.r_frame_rate],
  [1440, 810, 120, 4.8, '25/1'])
assert.ok(!(await readFile(gif)).includes('NETSCAPE2.0'), 'Preview must play once')
const names = ['ask', 'before', 'diff', 'enhance', 'findings', 'graph', 'model', 'skills', 'verified', 'workflow']
const gallery = join(root, 'frames')
assert.deepEqual((await readdir(gallery)).filter(f => f.endsWith('.png')).sort(), names.map(s => s + '.png'))
for (const name of names) {
  const image = probe(join(gallery, name + '.png'), '-show_streams').streams[0]
  assert.deepEqual([image.width, image.height], [2880, 1800], name)
}
console.log('Verified 4K H.264, 2400 frames, stereo AAC, chapter access, single-play preview and ten stills.')
