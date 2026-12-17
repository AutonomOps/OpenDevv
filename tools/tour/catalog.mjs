// Read the browser manifest in a separate context. The authoring project
// and the offline player share one list of chapter boundaries.
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const browser = {}
runInNewContext(await readFile(new URL('../../docs/tour/films.js', import.meta.url), 'utf8'),
  { window: browser }, { timeout: 1000 })
export const films = structuredClone(browser.tourFilms)

// The player offers the films its page links, in that order, and opens the
// default film for an unknown hash. A catalog entry without a link is a
// draft: it can be rehearsed and rendered before its movie is published.
const page = await readFile(new URL('../../docs/tour/index.html', import.meta.url), 'utf8')
export const published = Array.from(page.matchAll(/<a href="[^"]+" data-film="([^"]+)">/g), match => match[1])
export const fallback = page.match(/<nav id="films" [^>]*data-default="([^"]+)"/)?.[1]
for (const id of published) if (!Object.hasOwn(films, id)) throw Error('The player links an unknown film: ' + id)
if (!published.includes(fallback)) throw Error('The player needs a linked default film')

// Authoring files are named after the film, relative to this folder, and
// intermediate output after it under .opendevv/tour. The sign-in film
// predates film ids and keeps its original file names.
export function sources(id) {
  if (!Object.hasOwn(films, id)) throw Error(`Name a film: ${Object.keys(films).join(', ')}. Received ${id}.`)
  if (id === 'sign-in') {
    return { rehearsal: 'capture.mjs', scenario: 'scenario.mjs', timeline: 'timeline.mjs',
      captures: 'capture', track: 'mix.wav', transcript: 'transcript.js' }
  }
  return { rehearsal: id + '.mjs', scenario: id + '/scenario.mjs', timeline: id + '-timeline.mjs',
    captures: id, track: id + '.wav', transcript: id + '-transcript.js' }
}
