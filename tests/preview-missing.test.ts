/**
 * Files a page links that the workspace does not have. In live runs index.html linked styles.css and app.js before
 * they were written, and a page whose file was never written loaded with no reported error: the browser refuses the
 * request in its own console, which neither the page nor the agent sees. check_preview now names each missing file.
 *
 * A wrong report is worse than none: it sends the agent to delete a person's images or rewrite a working link. Only a
 * file the workspace can answer for is reported: images the scan leaves out are looked up, and "/" links, links in
 * folders scans skip, template syntax and server-rendered pages are left alone.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { runGates } from '../packages/harness/src/enhance'
import { Engine } from '../packages/harness/src/Engine'
import { missingLines } from '../packages/harness/src/tools/previewReport'
import { MAX_SCAN } from '../packages/workspaces/src/paths'
import { buildPreview } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { fakeDomParser } from './fixtures/fake-dom'

/**
 * A workspace written file by file on a source that cannot look up a binary file (as tests and imports build it), or
 * a sandbox holding the files, as opening one fills it (sources.ts).
 */
async function workspace(files: Record<string, string>, kind = 'local') {
  const ws = new Workspace({ kind, name: 'sample', source: {} })
  for (const [path, text] of Object.entries(files)) {
    if (kind === 'cloud') ws.cur.set(path, text)
    else await ws.write(path, text)
  }
  return ws
}

/**
 * A scanned folder. `lookup`: the source looks a file up, as a browser folder does (localfs.ts); otherwise its scan
 * lists binary files when `binaries` says so, as the desktop host and GitHub do.
 */
async function folder(files: Record<string, string>, { lookup = false, binaries = false } = {}) {
  const source: any = {
    scan: async () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    load: async (path: string) => files[path],
  }
  if (lookup) {
    source.scan = async () => Object.entries(files).filter(([path]) => !/\.(png|jpe?g|gif|webp|ico)$/i.test(path)).map(([path, text]) => ({ path, size: text.length }))
    source.exists = async (path: string) => path in files
  }
  if (binaries) source.listsBinaries = true
  const ws = new Workspace({ kind: 'local', name: 'site', source })
  await ws.scan()
  return ws
}

/** An engine whose preview loads every page with the console lines given, and reports the snapshot. */
function engineFor(ws: Workspace, pageErrors: string[] = []) {
  const events: any[] = []
  const preview: any = {
    logs: [], dialogs: [], seq: 0, reported: 0, viewport: null,
    load: async () => {
      preview.logs = pageErrors.map(text => ({ level: 'error', text, seq: ++preview.seq }))
      return { ok: true, title: 'School', logs: preview.logs }
    },
    evaluate: async () => JSON.stringify({ title: 'School', headings: ['School'] }),
  }
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  const tools = engine.tools('read', { qa: true })
  const check = tools.find((tool: any) => tool.name === 'check_preview')!
  return { engine, tools, check, events }
}

const page = [
  '<html><head>',
  '<link rel="stylesheet" href="styles.css">',
  '<link rel="stylesheet" href="./theme.css?v=2">',
  '<link rel="stylesheet" href="https://cdn.example.com/kit.css">',
  '<link rel="stylesheet" href="//cdn.example.com/grid.css">',
  '<link rel="icon" href="favicon.ico">',
  '</head><body>',
  '<img src="logo.png" alt="School"><img src="data:image/gif;base64,R0lGOD" alt=""><img src="#top" alt="">',
  '<img src="my%20photo.png" alt="Photo"><img src="photo.JPG" alt="Class"><img src="logo.png" alt="Again">',
  '<script src="app.js"></script><script src="charts.js" type="module"></script><script>window.ready = true</script>',
  '<script src="legacy.js" nomodule></script><script src="row.html" type="text/x-template"></script>',
  '</body></html>',
].join('\n')

test('buildPreview lists the relative stylesheets, scripts and images the workspace does not have', async t => {
  fakeDomParser(t)
  const ws = await folder({ 'index.html': page, 'app.js': 'window.app = 1', 'my photo.png': 'png', 'photo.JPG': 'jpg' }, { lookup: true })
  const built = await buildPreview(ws, 'index.html')
  assert.deepEqual(built.missing, [
    { path: 'styles.css', ref: 'styles.css', kind: 'stylesheet' },
    { path: 'theme.css', ref: './theme.css?v=2', kind: 'stylesheet' },
    { path: 'charts.js', ref: 'charts.js', kind: 'script' },
    { path: 'logo.png', ref: 'logo.png', kind: 'image' },
  ], 'CDN, protocol-relative, data and fragment references, an icon, present images in any case, a percent-encoded name, a nomodule script and a template are not missing')
  assert.match(built.html!, /<script data-src="app\.js">window\.app = 1/, 'A present script is still inlined')
  assert.match(built.html!, /<img src="photo\.JPG"/, 'A present image keeps its link')
})

test('images the scan leaves out count as missing only where the workspace can tell', async t => {
  fakeDomParser(t)
  const html = '<img src="images/logo.png"><img src="images/hero.webp"><img src="dist/chart.png"><link rel="stylesheet" href="vendor/kit.css"><script src="node_modules/lib/index.js"></script>'
  // The desktop host and GitHub list every file: a listed image is there, an unlisted one is not.
  const listed = await folder({ 'index.html': html, 'images/logo.png': '\x89PNG' }, { binaries: true })
  assert.deepEqual((await buildPreview(listed, 'index.html')).missing.map(m => m.path), ['images/hero.webp'])
  // A scan that lists binary files without saying so still names the ones it found.
  const scanned = await folder({ 'index.html': html, 'images/logo.png': '\x89PNG', 'images/hero.webp': 'RIFF' })
  assert.deepEqual((await buildPreview(scanned, 'index.html')).missing, [])
  // A source that cannot look an image up reports none; a sandbox holds text files only, so its images are missing.
  assert.deepEqual((await buildPreview(await workspace({ 'index.html': html }), 'index.html')).missing, [])
  assert.deepEqual((await buildPreview(await workspace({ 'index.html': html }, 'cloud'), 'index.html')).missing.map(m => m.path), ['images/logo.png', 'images/hero.webp'])
  // A scan that stopped at its cap can have left the file out.
  const many: Record<string, string> = { 'index.html': '<link rel="stylesheet" href="zz.css">' }
  for (let i = 0; i < MAX_SCAN; i++) many[`notes/${i}.md`] = ''
  assert.deepEqual((await buildPreview(await folder(many), 'index.html')).missing, [])
})

test('a "/" link names a file from the workspace root or the folder a server serves, and is never reported', async t => {
  fakeDomParser(t)
  const ws = await workspace({
    'pages/about.html': '<link rel="stylesheet" href="/css/site.css"><h1>About</h1>',
    'css/site.css': 'h1 { color: navy }',
    'public/index.html': '<script src="/js/app.js"></script><script src="/socket.io/socket.io.js"></script><link rel="stylesheet" href="/css/missing.css">',
    'public/js/app.js': 'window.app = 1',
  })
  const about = await buildPreview(ws, 'pages/about.html')
  assert.deepEqual(about.missing, [])
  assert.match(about.html!, /<style data-src="css\/site\.css">h1 \{ color: navy \}<\/style>/)
  const served = await buildPreview(ws, 'public/index.html')
  assert.deepEqual(served.missing, [], 'A server can route a "/" link the workspace does not have')
  assert.match(served.html!, /<script data-src="public\/js\/app\.js">window\.app = 1/)
})

test('links with template syntax, and every link of a page a server renders, are left alone', async t => {
  fakeDomParser(t)
  const ws = await workspace({
    'app.py': 'from flask import Flask',
    'static/style.css': 'body {}',
    'templates/index.html': `<link rel="stylesheet" href="{{ url_for('static', filename='style.css') }}"><link rel="stylesheet" href="/static/style.css"><script src="{% static 'app.js' %}"></script><img src="logo.png">`,
    'index.html': `<link rel="stylesheet" href="{{ theme }}/site.css"><img src="\${cdn}/a.png"><script src="app.js"></script>`,
    'base.html': '{% extends "layout.html" %}<link rel="stylesheet" href="styles.css">',
    'shop.html': '<script src="<%= bundle %>"></script><link rel="stylesheet" href="styles.css">',
  }, 'cloud')
  const flask = await buildPreview(ws, 'templates/index.html')
  assert.deepEqual(flask.missing, [])
  assert.match(flask.html!, /<style data-src="static\/style\.css">/)
  assert.deepEqual((await buildPreview(ws, 'index.html')).missing.map(m => m.ref), ['app.js'])
  assert.deepEqual((await buildPreview(ws, 'base.html')).missing, [])
  assert.deepEqual((await buildPreview(ws, 'shop.html')).missing, [])
})

test('a page in a folder resolves its relative links from that folder', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'pages/about.html': '<link rel="stylesheet" href="../css/site.css"><script src="nav.js"></script>', 'pages/nav.js': '' })
  const built = await buildPreview(ws, 'pages/about.html')
  assert.deepEqual(built.missing, [{ path: 'css/site.css', ref: '../css/site.css', kind: 'stylesheet' }])
  assert.deepEqual(missingLines('pages/about.html', built.missing), [
    'Missing file: css/site.css, the stylesheet pages/about.html links as "../css/site.css", is not in the workspace. Create it or fix the link.',
  ])
})

test('check_preview lists each missing linked file after the page errors, and cuts a long link', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'index.html': '<link rel="stylesheet" href="styles.css"><h1>School</h1><script src="./app.js"></script>' })
  const { engine, check, events } = engineFor(ws, ['TypeError: list is undefined (app.js line 4)'])
  const report = JSON.parse(await engine.runTool('evaluator', check, {}) as string)
  assert.equal(report.loaded, true)
  assert.deepEqual(report.errors, [
    'TypeError: list is undefined (app.js line 4)',
    'Missing file: styles.css, the stylesheet index.html links, is not in the workspace. Create it or fix the link.',
    'Missing file: app.js, the script index.html links, is not in the workspace. Create it or fix the link.',
  ])
  assert.equal(events.find(e => e.type === 'verify').errors, 3, 'The verify event counts them')

  await ws.write('styles.css', 'h1 { color: navy }')
  await ws.write('app.js', 'window.app = 1')
  const fixed = JSON.parse(await engine.runTool('evaluator', check, {}) as string)
  assert.deepEqual(fixed.errors, ['TypeError: list is undefined (app.js line 4)'])

  const long = 'assets/' + 'x'.repeat(300) + '.css?v=1'
  const [line] = missingLines('index.html', [{ path: 'assets/' + 'x'.repeat(300) + '.css', ref: long, kind: 'stylesheet' }])
  assert.ok(line.length < 320, line)
  assert.match(line, /^Missing file: assets\/x+…, the stylesheet index\.html links as "assets\/x+…", is not in the workspace/)
})

test('the built-in checks keep eight slots for the page errors and list missing files apart', async t => {
  fakeDomParser(t)
  const scripts = Array.from({ length: 5 }, (_, i) => `<script src="part${i}.js"></script>`).join('')
  const ws = await workspace({ 'index.html': '<h1>School</h1>' + scripts })
  const errors = Array.from({ length: 10 }, (_, i) => `ReferenceError: step${i} is not defined`)
  const { tools } = engineFor(ws, errors)
  const gates = await runGates(ws, tools)
  assert.deepEqual(gates.issues.filter(i => i.kind === 'console').map(i => i.message), errors.slice(0, 8))
  assert.deepEqual(gates.issues.filter(i => i.kind === 'missing file'), [0, 1, 2, 3].map(i => ({
    file: '(preview)', kind: 'missing file',
    message: `Missing file: part${i}.js, the script index.html links, is not in the workspace. Create it or fix the link.`,
  })))
})

test("a page's event handlers reach the preview as written, out of sight of the parse in OpenDevv's page", async t => {
  // The desktop app's policy refuses inline handlers, and the browser printed an error in OpenDevv's console for each
  // one the parse there met (apps/desktop/preview-smoke.mjs runs the real parser).
  fakeDomParser(t)
  const parsed: string[] = []
  const Parser = (globalThis as any).DOMParser
  // fakeDomParser puts the global back after the test.
  Object.defineProperty(globalThis, 'DOMParser', {
    configurable: true,
    value: class extends Parser {
      parseFromString(html: string, type: string) {
        parsed.push(html)
        return super.parseFromString(html, type)
      }
    },
  })
  const page = '<link rel="stylesheet" href="css/one/site.css"><img src="logo.png" alt="Logo" onerror="this.hidden=true">' +
    `<button onclick="add()" ONDBLCLICK='edit()'>Add</button><script src="js/onboarding/app.js" onload="ready()"></script>` +
    '<p>Click once to add a student.</p>'
  const ws = await workspace({ 'index.html': page, 'css/one/site.css': 'p{color:red}', 'js/onboarding/app.js': 'window.ready = () => {}' }, 'cloud')
  const built = await buildPreview(ws, 'index.html')
  assert.equal(parsed.length, 1)
  assert.doesNotMatch(parsed[0], /[\s"'/]on[a-z]+\s*=/i, 'The parse in OpenDevv\'s page meets no handler')
  assert.deepEqual(built.missing, [{ path: 'logo.png', ref: 'logo.png', kind: 'image' }], 'Paths are read as written')
  assert.match(built.html!, /<style data-src="css\/one\/site\.css">p\{color:red\}<\/style>/)
  assert.match(built.html!, /<img src="data:," alt="Logo" onerror="this\.hidden=true" data-missing="logo\.png">/)
  assert.ok(built.html!.includes(`<button onclick="add()" ONDBLCLICK='edit()'>Add</button>`))
  assert.match(built.html!, /<script onload="ready\(\)" data-src="js\/onboarding\/app\.js">window\.ready = \(\) => \{\}/)
  assert.ok(built.html!.includes('<p>Click once to add a student.</p>'))
  assert.doesNotMatch(built.html!, /data-opendevv-held/)
})
