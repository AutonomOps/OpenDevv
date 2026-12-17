import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { startServer } from './start.js'

// `pnpm start` and CI serve the last build from this checkout on port 3001.
// The npx launcher calls startServer with its own payload paths and port.
const { version } = JSON.parse(await readFile(join(import.meta.dirname, '../../package.json'), 'utf8'))
const server = await startServer({
  root: join(import.meta.dirname, 'dist'),
  tourDir: join(import.meta.dirname, '../../docs/tour'),
  port: 3001,
  browserOnly: process.env.OPENDEVV_BROWSER_ONLY === '1',
  version,
})
process.once('SIGINT', server.stop)
process.once('SIGTERM', server.stop)
