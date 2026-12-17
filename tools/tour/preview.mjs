// Rebuild the README animations directly from the finished movies. The
// full renderer uses this same path before publishing a replacement film.
import { execFileSync } from 'node:child_process'
import { mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { films, published } from './catalog.mjs'

export async function renderPreview(movie, preview, duration) {
  const cwd = await mkdtemp(join(dirname(preview), '.frames-'))
  try {
    // Sample the complete timeline. Every frame represents 50 ms, including
    // the last one. Keep the input lossless until WebP encodes the changes.
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', resolve(movie),
      '-vf', 'fps=20,scale=1152:648:flags=lanczos', '-compression_level', '1', '%04d.png'], { cwd })
    const frames = (await readdir(cwd)).filter(name => name.endsWith('.png')).sort()
    if (frames.length !== duration * 20) throw Error('Incomplete animation input for ' + movie)

    // One pass leaves the closing frame visible. Clicking the image opens
    // the player where visitors can replay, scrub and change films.
    execFileSync('img2webp', ['-loop', '1', '-min_size', '-d', '50', '-lossy',
      '-q', '70', '-m', '3', ...frames, '-o', 'preview.webp'], { cwd, stdio: 'inherit' })
    const output = join(cwd, 'preview.webp')
    if ((await stat(output)).size > 10_000_000) throw Error('README animation exceeds 10 MB')
    await rename(output, preview)
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}

if (process.argv[1] === import.meta.filename) {
  // Name film ids to rebuild only those. By default, rebuild every linked film.
  const root = join(import.meta.dirname, '../../docs/tour')
  const named = process.argv.slice(2)
  for (const { src, preview, duration } of (named.length ? named : published).map(id => films[id])) {
    await renderPreview(join(root, src), join(root, preview), duration)
  }
}
