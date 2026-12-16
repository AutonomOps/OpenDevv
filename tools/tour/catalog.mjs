// Read the browser manifest in a separate context. The authoring project
// and the offline player share one list of chapter boundaries.
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const browser = {}
runInNewContext(await readFile(new URL('../../docs/tour/films.js', import.meta.url), 'utf8'),
  { window: browser }, { timeout: 1000 })
export const films = structuredClone(browser.tourFilms)
