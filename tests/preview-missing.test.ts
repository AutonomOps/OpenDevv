/**
 * Files a page links that the workspace does not have. In live runs index.html linked styles.css and app.js before
 * they were written, and a page whose file was never written loaded with no reported error: the browser refuses the
 * request in its own console, which neither the page nor the agent sees. check_preview now names each missing file.
 */
import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { runGates } from '../packages/harness/src/enhance'
import { Engine } from '../packages/harness/src/Engine'
import { missingLines } from '../packages/harness/src/tools/previewReport'
import { buildPreview } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { fakeDomParser } from './fixtures/fake-dom'

async function workspace(files: Record<string, string>) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [path, text] of Object.entries(files)) await ws.write(path, text)
  return ws
}

/** An engine whose preview loads every page and reports the snapshot, with the events it emits. */
function engineFor(ws: Workspace) {
  const events: any[] = []
  const preview = {
    logs: [], dialogs: [], seq: 0, reported: 0, viewport: null,
    load: async () => ({ ok: true, title: 'School', logs: [] }),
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
  '<img src="my%20photo.png" alt="Photo"><img src="logo.png" alt="Again">',
  '<script src="app.js"></script><script src="charts.js" type="module"></script><script>window.ready = true</script>',
  '</body></html>',
].join('\n')

test('buildPreview lists the relative stylesheets, scripts and images the workspace does not have', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'index.html': page, 'app.js': 'window.app = 1', 'my photo.png': 'png' })
  const built = await buildPreview(ws, 'index.html')
  assert.deepEqual(built.missing, [
    { path: 'styles.css', ref: 'styles.css', kind: 'stylesheet' },
    { path: 'theme.css', ref: './theme.css?v=2', kind: 'stylesheet' },
    { path: 'charts.js', ref: 'charts.js', kind: 'script' },
    { path: 'logo.png', ref: 'logo.png', kind: 'image' },
  ], 'CDN, protocol-relative, data and fragment references, an icon, a present file and a percent-encoded name of one are not missing')
  assert.match(built.html!, /<script data-src="app\.js">window\.app = 1/, 'A present script is still inlined')
})

test('a page in a folder resolves its links from that folder', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'pages/about.html': '<link rel="stylesheet" href="../css/site.css"><script src="nav.js"></script>', 'pages/nav.js': '' })
  const built = await buildPreview(ws, 'pages/about.html')
  assert.deepEqual(built.missing, [{ path: 'css/site.css', ref: '../css/site.css', kind: 'stylesheet' }])
  assert.deepEqual(missingLines('pages/about.html', built.missing), [
    'Missing file: css/site.css, the stylesheet pages/about.html links as "../css/site.css", is not in the workspace. Create it or fix the link.',
  ])
})

test('check_preview reports each missing linked file as an error, before the console errors', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'index.html': '<link rel="stylesheet" href="styles.css"><h1>School</h1><script src="./app.js"></script>' })
  const { engine, check, events } = engineFor(ws)
  const report = JSON.parse(await engine.runTool('evaluator', check, {}) as string)
  assert.equal(report.loaded, true)
  assert.deepEqual(report.errors, [
    'Missing file: styles.css, the stylesheet index.html links, is not in the workspace. Create it or fix the link.',
    'Missing file: app.js, the script index.html links, is not in the workspace. Create it or fix the link.',
  ])
  assert.equal(events.find(e => e.type === 'verify').errors, 2, 'The verify event counts them')

  await ws.write('styles.css', 'h1 { color: navy }')
  await ws.write('app.js', 'window.app = 1')
  const fixed = JSON.parse(await engine.runTool('evaluator', check, {}) as string)
  assert.deepEqual(fixed.errors, [])
})

test('the built-in checks hand a missing linked file back as unfinished work', async t => {
  fakeDomParser(t)
  const ws = await workspace({ 'index.html': '<h1>School</h1><script src="app.js"></script>' })
  const { tools } = engineFor(ws)
  const gates = await runGates(ws, tools)
  assert.deepEqual(gates.issues, [{
    file: '(preview console)', kind: 'console',
    message: 'Missing file: app.js, the script index.html links, is not in the workspace. Create it or fix the link.',
  }])
})
