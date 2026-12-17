// Rehearse every film in the catalog, drafts included, or only the film ids
// named on the command line. Flags such as --draft pass through to each
// film's rehearsal, which runs in its own process against the web build.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { films, sources } from './catalog.mjs'

const flags = process.argv.slice(2).filter(arg => arg.startsWith('--'))
const named = process.argv.slice(2).filter(arg => !arg.startsWith('--'))
for (const id of named.length ? named : Object.keys(films)) {
  const script = join(import.meta.dirname, sources(id).rehearsal)
  const { status } = spawnSync(process.execPath, [script, ...flags], { stdio: 'inherit' })
  if (status !== 0) process.exit(status ?? 1)
  console.info('PASS rehearsal', id)
}
