// Keep the full raster inputs for the film local. Publish a single 2x PNG
// per gallery slot so the README remains readable on high density screens.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { rename, mkdir } from 'node:fs/promises'

const source = join(import.meta.dirname, '../../.opendevv/tour/capture')
const gallery = join(import.meta.dirname, '../../docs/tour/frames')
await mkdir(gallery, { recursive: true })
for (const name of ['before', 'diff', 'verified', 'ask', 'findings', 'enhance', 'skills', 'graph', 'workflow', 'model']) {
  const input = join(source, name + '.png')
  const image = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', input])).streams[0]
  if (image.width !== 5760 || image.height !== 3600) throw Error('Capture again at scale 4 for ' + name)
  const output = join(source, name + '-gallery.png')
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', input, '-vf', 'scale=2880:1800:flags=lanczos',
    '-frames:v', '1', '-compression_level', '9', '-pred', 'mixed', '-update', '1', output])
  await rename(output, join(gallery, name + '.png'))
}
