import { build } from 'esbuild'
import { readFile, writeFile, readdir, mkdir, rm, rename, copyFile } from 'node:fs/promises'
import { join, dirname, relative } from 'node:path'
import { compileTemplates } from '@opendevv/template-compiler'
import { stageVendors } from '../packages/template-compiler/vendor.mjs'
import { stageFonts } from './fonts.mjs'
import { stageLayout } from './stage-layout.mjs'

process.chdir(join(import.meta.dirname, '..'))
const root = 'apps/web/build'
const dist = 'apps/web/dist'
const read = file => readFile(join(root, file), 'utf8')
const write = async (file, body) => {
  await mkdir(dirname(join(root, file)), { recursive: true })
  await writeFile(join(root, file), body)
}
const version = JSON.parse(await readFile('package.json', 'utf8')).version
// The npx launcher publishes this build, so its package carries the same version.
const launcher = JSON.parse(await readFile('apps/cli/package.json', 'utf8')).version
if (launcher !== version) throw Error('Set the version in apps/cli/package.json to ' + version + ', not ' + launcher)

// Preserve relative URLs across the standalone pages, embedded tools and docs.
const layouts = [
  ['packages/renderer/src/pages', ''],
  ['packages/extras/src/pages', ''],
  ['apps/web/src/pages', ''],
  ['packages/visuals/assets', 'assets'],
  ['packages/visuals/src/3d', 'app/3d'],
  ['packages/visuals/src/charts', 'app/charts'],
  ['packages/visuals/src/runtime', 'app'],
  ['packages/visuals/src/registry', 'visuals'],
  ['packages/design-system/src/presentation', 'design-system'],
  ['packages/design-system/src/tokens', 'tokens'],
  ['packages/design-system/src/app', 'opendevv'],
  ['packages/games/resources', 'beat-boredom'],
]
await rm(root, { recursive: true, force: true })
for (const [from, to] of layouts) {
  await stageLayout(from, join(root, to))
}
// Older galleries and standalone pages use different URLs for identical
// resources. Keep one editable copy and materialize aliases in the build.
for (const file of await readdir(join(root, 'assets/3d'))) {
  if (/^explainer-gl-(catalog|ideas|sections|structures)(-\d+)?\.js$/.test(file)) {
    await copyFile(join(root, 'assets/3d', file), join(root, 'app/3d/glossy', file))
  }
}
for (const file of ['registry.chat.js', 'registry.chat-plus.js', 'aim-visuals.js']) {
  const source = file === 'aim-visuals.js' ? 'runtime/browser.js' : file
  await copyFile(join(root, 'visuals', source), join(root, 'assets/visuals', file))
}
await Promise.all([stageFonts(root), stageVendors(root)])
for (const lib of ['react', 'react-dom']) {
  await write('vendor/' + lib + '.js', await readFile('node_modules/' + lib + '/umd/' + lib + '.production.min.js'))
  await write('vendor/' + lib + '.LICENSE', await readFile('node_modules/' + lib + '/LICENSE'))
}

// A single React instance owns the global components used by both designs.
const scripts = {
  opendevv: 'index', mascot: 'mascot', extras: 'extras-entry',
  present: 'present-entry', 'beat-boredom': 'beat-boredom-entry',
}
for (const [name, entry] of Object.entries(scripts)) {
  const { outputFiles } = await build({
    entryPoints: ['packages/renderer/src/entries/' + entry + '.ts'],
    write: false, bundle: true, format: 'iife', target: 'es2022',
    // Extras serializes indexing helpers into workers. Their free variables
    // must retain the names supplied by the worker bootstrap.
    charset: 'utf8', legalComments: 'inline', minifyIdentifiers: name !== 'extras',
    minifyWhitespace: true, minifySyntax: true,
    jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment',
  })
  await write('dist/' + name + '.js', outputFiles[0].text.replaceAll('__OPENDEVV_VERSION__', version))
}
const skills = JSON.parse(await readFile('packages/skills/data/skills.json', 'utf8'))
await write('assets/data/skills.js', 'window.OPENDEVV_SKILLS = ' + JSON.stringify(skills) + ';\n')
await write('assets/data/skills.json', JSON.stringify(skills))

const game = await read('BeatBoredom.dc.html')
const resources = {}
for (const [, name] of game.matchAll(/type="text\/x-burp-res" data-res="([^"]+)"/g)) {
  if (!(/^(beat-boredom|assets\/3d)\//.test(name)) || name.includes('..')) throw Error('Bad resource path ' + name)
  resources[name] = await read(name)
}
if (!Object.keys(resources).length) throw Error('Game resources missing')
await write('dist/beat-boredom-res.js', 'window.__BB_RES = ' + JSON.stringify(resources) + ';\n')

const pages = (await readdir(root, { recursive: true })).filter(p => p.endsWith('.dc.html')).sort()
await compileTemplates({ root, files: pages })
await import('../apps/desktop/build.mjs')
await write('__opendevv/bridge.js', '// Native windows use their preload bridge.\n')
await build({
  entryPoints: { 'graph-input': 'packages/graph/src/inputWorker.ts', 'graph-layout': 'packages/graph/src/layoutWorker.ts' },
  bundle: true, target: 'es2022', outdir: join(root, 'dist'), format: 'iife', minify: true,
})
// Share the parser with the synchronous graph API without loading the UI in a worker.
await build({
  entryPoints: ['packages/extras/src/codeviz/worker.ts'], bundle: true, target: 'es2022',
  outfile: join(root, 'dist/codeviz-worker.js'), format: 'iife', minify: true,
})
await build({
  entryPoints: ['apps/web/src/connection.ts'], bundle: true, target: 'es2022',
  outfile: join(root, 'vendor/connection.js'), format: 'iife', minify: true,
})
for (const file of pages) {
  const prefix = relative(dirname(file), '.').split('\\').join('/') || '.'
  const head = ['<link rel="stylesheet" href="' + prefix + '/vendor/fonts.css">']
  let html = await read(file)
  if (/^OpenDevv(-v0)?\.dc\.html$/.test(file)) {
    head.push('<script src="./__opendevv/bridge.js"></script>', '<script src="./vendor/connection.js"></script>')
    html = html.replace('</head>', '<link rel="stylesheet" href="./vendor/responsive.css">\n</head>')
  }
  if (!/<head>/i.test(html)) throw Error('Missing document head in ' + file)
  await write(file, html.replace(/<head>/i, '<head>\n' + head.join('\n')))
}
await copyFile('apps/web/src/responsive.css', join(root, 'vendor/responsive.css'))
await copyFile('LICENSE', join(root, 'LICENSE.txt'))
await copyFile('THIRD_PARTY_NOTICES.md', join(root, 'THIRD_PARTY_NOTICES.md'))
await copyFile('apps/web/src/preview.html', join(root, 'preview.html'))
await copyFile(join(root, 'OpenDevv.dc.html'), join(root, 'index.html'))
await write('routes.json', JSON.stringify(pages, null, 2))
// Removing thousands of fonts and icons in place leaves an active tab with
// a partially deleted site. Move the old tree aside before retiring it.
const previous = 'apps/web/build.previous-' + process.pid
let moved = false
try {
  await rename(dist, previous)
  moved = true
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
try {
  await rename(root, dist)
} catch (error) {
  if (moved) await rename(previous, dist)
  throw error
}
if (moved) await rm(previous, { recursive: true })
console.log('Built %d pages with %d game resources.', pages.length, Object.keys(resources).length)
