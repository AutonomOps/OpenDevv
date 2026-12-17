import { execFileSync } from 'node:child_process'
import { copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { build } from 'esbuild'

// Stage the npm payload from a fresh build. The payload mirrors the repository
// layout, so apps/desktop/main.mjs resolves ../web/dist, the native host and
// its preload exactly as it does in a checkout. npm pack runs this as prepack,
// so progress goes to stderr and `npm pack --json` stays parseable.
const cli = import.meta.dirname
const repo = join(cli, '../..')
const payload = join(cli, 'payload')
const readJson = async file => JSON.parse(await readFile(join(repo, file), 'utf8'))

// The renderer, desktop preload and companion bridge come from the root build,
// which also checks that this package carries the repository version. Its
// bundler resolves paths from the directory it starts in, so start at the root.
execFileSync(process.execPath, [join(repo, 'tools/build.mjs')], { stdio: ['ignore', 2, 2], cwd: repo })
const { version } = await readJson('package.json')
const desktop = await readJson('apps/desktop/package.json')

async function stage(from, to = from) {
  await mkdir(dirname(join(payload, to)), { recursive: true })
  await cp(join(repo, from), join(payload, to), { recursive: true, errorOnExist: true, force: false })
}

await rm(payload, { recursive: true, force: true })
await stage('apps/web/dist')
for (const file of ['main.mjs', 'profile.mjs', 'protocol.mjs', 'window-size.mjs', 'build/preload.cjs']) await stage('apps/desktop/' + file)
await stage('apps/companion/build/bridge.js')
// Package the same host modules as the desktop installer: no tests or sources.
for (const file of await readdir(join(repo, 'packages/runtime/host'))) {
  if (file.endsWith('.mjs') && !file.endsWith('.test.mjs')) await stage('packages/runtime/host/' + file)
}
await writeFile(join(payload, 'apps/desktop/package.json'), JSON.stringify({
  name: desktop.name, version, private: true, description: desktop.description, author: desktop.author, main: desktop.main,
}, null, 2) + '\n')

// The launcher never offers the operator trial. Replace its handler so the
// bundle needs no PostgreSQL driver and no dependency outside Node.js.
const stubTrial = {
  name: 'stub-trial',
  setup(builder) {
    builder.onResolve({ filter: /[\\/]trial[\\/]src[\\/]index\.js$/ }, () => ({ path: join(cli, 'trial-stub.ts') }))
  },
}
const { metafile } = await build({
  absWorkingDir: repo, entryPoints: ['apps/web/start.ts'], outfile: join(payload, 'server/server.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'none',
  metafile: true, plugins: [stubTrial], logLevel: 'warning',
})
const inputs = Object.keys(metafile.inputs).map(file => file.split(sep).join('/'))
const leaked = inputs.filter(file => file.includes('node_modules/') || /^apps\/trial\/src\/(index|database)\.ts$/.test(file))
const imports = Object.values(metafile.outputs).flatMap(output => output.imports.map(entry => entry.path))
const foreign = imports.filter(name => !isBuiltin(name))
if (leaked.length || foreign.length) throw new Error('The server bundle must only use Node.js: ' + [...leaked, ...foreign].join(', '))

for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) await copyFile(join(repo, file), join(cli, file))

let files = 0
let bytes = 0
for (const entry of await readdir(payload, { recursive: true, withFileTypes: true })) {
  const path = join(entry.parentPath, entry.name)
  if (entry.name === 'node_modules' || entry.name.startsWith('.') || !(entry.isFile() || entry.isDirectory())) {
    throw new Error('Unexpected payload entry ' + relative(cli, path))
  }
  if (entry.isDirectory()) continue
  files++
  bytes += (await stat(path)).size
}
console.error('Staged OpenDevv %s: %d files, %s MB.', version, files, (bytes / 1048576).toFixed(1))
