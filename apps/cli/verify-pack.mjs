import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Check the JSON from `npm pack --json` or `npm pack --dry-run --json`, read
// from the file given as the first argument. The tarball must hold the
// launcher and its staged payload only: no dependencies, tests, sources,
// films or build scripts, and a size that a first npx run can download.
const MiB = 1024 * 1024
const [report] = JSON.parse(await readFile(process.argv[2], 'utf8'))
const { version } = JSON.parse(await readFile(join(import.meta.dirname, '../../package.json'), 'utf8'))
const files = new Set(report.files.map(file => file.path))

assert.equal(report.name, '@autonomops/opendevv')
assert.equal(report.version, version, 'The launcher version must match the repository version')
assert.deepEqual(report.bundled, [], 'The launcher bundles no dependencies')
for (const file of [
  'package.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'bin/opendevv.mjs', 'lib/cli.mjs', 'lib/identity.mjs', 'lib/ports.mjs', 'lib/open-browser.mjs',
  'payload/server/server.mjs', 'payload/apps/desktop/main.mjs', 'payload/apps/desktop/profile.mjs',
  'payload/apps/desktop/protocol.mjs', 'payload/apps/desktop/window-size.mjs',
  'payload/apps/desktop/package.json', 'payload/apps/desktop/build/preload.cjs',
  'payload/apps/companion/build/bridge.js', 'payload/packages/runtime/host/index.mjs',
  'payload/apps/web/dist/index.html', 'payload/apps/web/dist/routes.json',
  'payload/apps/web/dist/LICENSE.txt', 'payload/apps/web/dist/THIRD_PARTY_NOTICES.md',
]) assert.ok(files.has(file), 'Missing ' + file)
// The renderer serves the design-system token sources, so TypeScript is
// expected inside its build and nowhere else.
const unexpected = [...files].filter(file =>
  /(^|\/)node_modules\/|\.test\.mjs$|\.mp4$|^(test\/|build\.mjs$|verify-pack\.mjs$)/.test(file) ||
  (/\.tsx?$/.test(file) && !file.startsWith('payload/apps/web/dist/')))
assert.deepEqual(unexpected, [], 'Unexpected files in the tarball')
assert.ok(report.size < 32 * MiB, 'Tarball is ' + (report.size / MiB).toFixed(1) + ' MiB')
assert.ok(report.unpackedSize < 64 * MiB, 'Unpacked size is ' + (report.unpackedSize / MiB).toFixed(1) + ' MiB')
console.info('Verified %s %s: %d files, %s MiB packed, %s MiB unpacked.', report.name, report.version,
  files.size, (report.size / MiB).toFixed(1), (report.unpackedSize / MiB).toFixed(1))
