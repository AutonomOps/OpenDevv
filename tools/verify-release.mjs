import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { json } from 'node:stream/consumers'
import { expectations } from '../tests/route-expectations.mjs'

// Read pnpm's workspace inventory over stdin. Its full entries contain absolute
// install paths, contact information and other machine-dependent metadata.
const licenses = await json(process.stdin)
const manifest = JSON.parse(await readFile('package.json', 'utf8'))
const components = new Map()
for (const [expression, packages] of Object.entries(licenses)) {
  for (const { name, versions } of packages) {
    for (const version of versions) {
      const purl = 'pkg:npm/' + name.replace(/^@/, '%40') + '@' + encodeURIComponent(version)
      const previous = components.get(purl)
      if (previous) assert.equal(previous.licenses[0].expression, expression, purl)
      components.set(purl, { type: 'library', name, version, purl, 'bom-ref': purl, licenses: [{ expression }] })
    }
  }
}
const inventory = [...components.values()].sort((a, b) => a.purl < b.purl ? -1 : 1)
const names = new Set(inventory.map(component => component.name))
for (const name of [...Object.keys(manifest.dependencies), 'electron', 'pg', 'typescript', 'playwright']) {
  assert.ok(names.has(name), 'Missing workspace dependency ' + name)
}
const sbom = {
  bomFormat: 'CycloneDX', specVersion: '1.6', version: 1,
  metadata: { component: { type: 'application', name: manifest.name, version: manifest.version } },
  components: inventory,
}

const dist = 'apps/web/dist'
const routeList = JSON.parse(await readFile(join(dist, 'routes.json'), 'utf8'))
assert.deepEqual(routeList.sort(), Object.keys(expectations).sort())
for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  const target = name === 'LICENSE' ? 'LICENSE.txt' : name
  assert.deepEqual(await readFile(join(dist, target)), await readFile(name))
}
const sha256 = value => createHash('sha256').update(value).digest('hex')
const files = {}
// Hash the exact payload, including fonts and worker code. Avoid following
// symlinks or hashing application data outside the generated renderer.
async function visit(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
    const file = join(directory, entry.name)
    const name = relative(dist, file).split(sep).join('/')
    assert.ok(!entry.name.startsWith('.'), 'Hidden renderer resource ' + name)
    if (entry.isDirectory()) await visit(file)
    else {
      assert.ok(entry.isFile(), 'Unexpected resource type ' + name)
      const bytes = await readFile(file)
      files[name] = { bytes: bytes.length, sha256: sha256(bytes) }
    }
  }
}
await visit(dist)
for (const name of [...routeList, 'index.html', 'preview.html', 'vendor/responsive.css',
  'vendor/react.LICENSE', 'vendor/react-dom.LICENSE', 'design-system/assets/icons/LICENSE.txt',
  'dist/opendevv.js', 'dist/extras.js', 'dist/present.js', 'dist/beat-boredom-res.js']) {
  assert.ok(files[name]?.bytes, 'Missing or empty resource ' + name)
}
assert.equal(files['index.html'].sha256, files['OpenDevv.dc.html'].sha256)
const report = {
  version: manifest.version, node: process.version, packageManager: manifest.packageManager,
  platform: process.platform, architecture: process.arch,
  lockfileSha256: sha256(await readFile('pnpm-lock.yaml')), routes: routeList, files,
}
await mkdir('test-results', { recursive: true })
for (const [file, data] of [['sbom.cdx.json', sbom], ['renderer.json', report]]) {
  await writeFile(join('test-results', file), JSON.stringify(data, null, 2) + '\n')
}
console.info('Verified', routeList.length, 'routes,', Object.keys(files).length, 'renderer files and', inventory.length, 'installed components.')
