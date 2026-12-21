import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { CodeGraph, dropGraph, ensureGraph, graphFor, MAX_FILES, pickFiles, previewImport } from '../packages/graph/src/indexer'
import type { GraphProgress } from '../packages/graph/src/types'
import { setKvBackend } from '../packages/workspaces/src/kv'

// The engine side of the graph build-up view: per-batch progress, a rebuild that
// yields between stages, cancellation and the breadth-first file cap. The parser,
// resolver and search are real; the workspace and the cache are local fixtures.
function workspace(id: string, files: Record<string, string>, read?: (path: string) => Promise<string>) {
  return {
    id, name: id, kind: 'local',
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    read: read || (async (path: string) => files[path]),
  }
}

function memoryCache(t: TestContext) {
  const store = new Map<string, unknown>()
  const writes: string[] = []
  setKvBackend({
    async get(key) { return store.get(key) },
    async set(key, value) { writes.push(key); store.set(key, structuredClone(value)) },
    async del(key) { store.delete(key) },
  })
  t.after(() => setKvBackend(null))
  return { store, writes }
}

// Cache saves run in the background after index() resolves. Wait for what they write, not for a fixed pause:
// a loaded machine outlasts any pause, and the late write then lands after the test has reset the cache.
async function until(done: () => boolean, ms = 5000) {
  const end = Date.now() + ms
  while (!done() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 5))
}

// 60 modules in two folders; each imports the previous one through a relative path.
function chain(count = 60): Record<string, string> {
  const files: Record<string, string> = {}
  for (let i = 0; i < count; i++) {
    const dir = i % 2 ? 'src/b' : 'src/a'
    const prev = i - 1
    const from = prev < 0 ? '' : `import { f${prev} } from '${(prev % 2 ? '../b/' : '../a/')}m${prev}'\n`
    files[`${dir}/m${i}.ts`] = `${from}export function f${i}() { return ${prev < 0 ? 0 : `f${prev}()`} }\nexport class C${i} {}\n`
  }
  return files
}

test('each batch reports running totals, its paths and preview imports, after the listing is published', async t => {
  memoryCache(t)
  const files = chain()
  const graph = new CodeGraph('progress', 'Progress', 'local')
  const seen: GraphProgress[] = []
  let filesAtListing = -1
  graph.on(e => {
    if (e.type !== 'progress') return
    seen.push({ ...graph.progress })
    if (graph.progress.phase === 'listing' && graph.progress.total) filesAtListing = graph.files.length
  })
  await graph.index(workspace('progress', files))
  assert.equal(filesAtListing, 60, 'the file list is published before any read')
  const reading = seen.filter(p => p.phase === 'reading')
  assert.deepEqual(reading.map(p => p.done), [24, 48, 60])
  assert.equal(reading.flatMap(p => p.recent || []).length, 60)
  assert.equal(new Set(reading.flatMap(p => p.recent || [])).size, 60)
  const last = reading[reading.length - 1]
  assert.equal(last.symbols, 120)
  assert.equal(last.parsed, 60)
  assert.equal(last.cached, 0)
  const links = reading.flatMap(p => p.links || [])
  assert.equal(links.length, 59)
  assert.ok(links.some(([from, to]) => from === 'src/b/m1.ts' && to === 'src/a/m0.ts'))
  // The trail lets a view that opens late replay the whole run.
  assert.equal(graph.trail.files.length, 60)
  assert.equal(graph.trail.links.length, 59)
  // Totals carry into the later phases; batch lists do not.
  const resolving = seen.find(p => p.phase === 'resolving')!
  assert.equal(resolving.symbols, 120)
  assert.equal(resolving.recent, undefined)
  assert.equal(graph.stats.symbols, 120)
})

test('a second run reports cache hits per batch', async t => {
  memoryCache(t)
  const files = chain(30)
  await new CodeGraph('cached', 'Cached', 'local').index(workspace('cached', files))
  const again = new CodeGraph('cached', 'Cached', 'local')
  await again.index(workspace('cached', files))
  assert.equal(again.progress.cached, 30)
  assert.equal(again.progress.parsed, 0)
  assert.ok(again.trail.files.every(f => f.cached))
})

test('the rebuild yields to the page between resolve, cluster, flows and search', async t => {
  memoryCache(t)
  const graph = new CodeGraph('yield', 'Yield', 'local')
  const ticks: string[] = []
  graph.on(() => {
    const phase = graph.progress.phase
    if (!['resolving', 'clustering', 'flows', 'search'].includes(phase)) return
    ticks.push(phase)
    // A task queued when a stage is announced must run before the next stage starts.
    setImmediate(() => ticks.push('task after ' + phase))
  })
  await graph.index(workspace('yield', chain(10)))
  assert.deepEqual(ticks.slice(0, 8), [
    'resolving', 'task after resolving', 'clustering', 'task after clustering',
    'flows', 'task after flows', 'search', 'task after search',
  ])
  assert.equal(graph.status, 'ready')
})

test('readers never see a half-published rebuild, and a newer rebuild wins', async t => {
  memoryCache(t)
  const graph = new CodeGraph('atomic', 'Atomic', 'local')
  await graph.index(workspace('atomic', chain(8)))
  const before = { version: graph.version, nodes: graph.nodes, communities: graph.communities, search: graph.search }
  const older = graph.rebuildInSteps()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(graph.nodes, before.nodes)
  assert.equal(graph.communities, before.communities)
  assert.equal(graph.search, before.search)
  const newer = graph.rebuildInSteps()
  assert.equal(await older, false)
  assert.equal(await newer, true)
  assert.equal(graph.version, before.version + 1)
  assert.notEqual(graph.nodes, before.nodes)
})

test('cancelling is a distinct state, and one caller cannot cancel a run another caller still needs', async t => {
  memoryCache(t)
  t.after(() => dropGraph('shared'))
  const gate = Promise.withResolvers<void>()
  const files = chain(40)
  const ws = workspace('shared', files, async path => { await gate.promise; return files[path] })
  const first = new AbortController()
  const second = new AbortController()
  const a = ensureGraph(ws, { signal: first.signal })
  const b = ensureGraph(ws, { signal: second.signal })
  const graph = graphFor(ws)!
  first.abort()
  await assert.rejects(a, { name: 'AbortError' })
  assert.equal(graph.status, 'indexing', 'the second caller keeps the run alive')
  gate.resolve()
  assert.equal(await b, graph)
  assert.equal(graph.status, 'ready')

  // The last caller to abort cancels the run and settles once the graph reads 'cancelled'.
  const slow = Promise.withResolvers<void>()
  const ws2 = workspace('shared', files, async path => { await slow.promise; return files[path] })
  const only = new AbortController()
  const run = ensureGraph(ws2, { signal: only.signal, force: true })
  const events: string[] = []
  const g2 = graphFor(ws2)!
  g2.on(e => { if (e.type !== 'progress') events.push(e.type) })
  only.abort()
  slow.resolve()
  await assert.rejects(run, { name: 'AbortError' })
  assert.equal(g2.status, 'cancelled')
  assert.equal(g2.error, '')
  assert.deepEqual(events, ['cancelled'])
  // A caller without a signal holds the run: the same shared promise, never cancelled by others.
  const held = ensureGraph(ws2)
  assert.equal(ensureGraph(ws2), held)
  assert.equal(await held, g2)
  assert.equal(g2.status, 'ready')
})

test('a caller arriving while a run is being cancelled gets the next run, not that cancel', async t => {
  memoryCache(t)
  t.after(() => dropGraph('late'))
  const slow = Promise.withResolvers<void>()
  const files = chain(40)
  const ws = workspace('late', files, async path => { await slow.promise; return files[path] })
  const only = new AbortController()
  const first = ensureGraph(ws, { signal: only.signal })
  const graph = graphFor(ws)!
  only.abort()
  const late = ensureGraph(ws)
  const gone = new AbortController()
  gone.abort()
  const lateAborted = ensureGraph(ws, { signal: gone.signal })
  slow.resolve()
  await assert.rejects(first, { name: 'AbortError' })
  await assert.rejects(lateAborted, { name: 'AbortError' })
  assert.equal(await late, graph)
  assert.equal(graph.status, 'ready')
})

test('over the file cap, every top-level folder and nested package gets a fair share', () => {
  const all = [
    ...Array.from({ length: 4500 }, (_, i) => ({ path: `apps/a${String(i).padStart(4, '0')}.ts`, size: 10 })),
    ...Array.from({ length: 300 }, (_, i) => ({ path: `zeta/z${i}.ts`, size: 10 })),
    ...Array.from({ length: 900 }, (_, i) => ({ path: `packages/${i % 3 ? 'core' : 'ui'}/p${i}.ts`, size: 10 })),
    { path: 'README.md', size: 10 },
    { path: 'logo.png', size: 10 },
  ]
  const { keep, skipped, truncated } = pickFiles(all)
  assert.equal(truncated, true)
  assert.equal(keep.length, MAX_FILES)
  assert.equal(skipped, all.length - MAX_FILES)
  const count = (prefix: string) => keep.filter(f => f.path.startsWith(prefix)).length
  // The small folder keeps every file; the alphabetically first folder no longer takes the whole budget.
  assert.equal(count('zeta/'), 300)
  assert.equal(count('packages/'), 900)
  assert.equal(count('apps/'), MAX_FILES - 1200)
  assert.ok(keep.every((f, i) => i === 0 || keep[i - 1].path.localeCompare(f.path) < 0), 'kept files stay in listing order')

  const nested = pickFiles(Array.from({ length: 5000 }, (_, i) => ({ path: `packages/${i < 4600 ? 'big' : 'small'}/src/f${i}.ts`, size: 10 })))
  assert.equal(nested.keep.filter(f => f.path.startsWith('packages/small/')).length, 400)

  const under = pickFiles([{ path: 'b.ts', size: 1 }, { path: 'a.md', size: 1 }, { path: 'c.png', size: 1 }])
  assert.deepEqual(under, { keep: [{ path: 'b.ts', size: 1 }, { path: 'a.md', size: 1 }], skipped: 1, truncated: false })
})

test('preview imports join relative specifiers only', () => {
  const known = new Set(['src/a.ts', 'src/lib/index.ts', 'src/util.tsx', 'web/main.js'])
  assert.equal(previewImport('src/b.ts', './a', known), 'src/a.ts')
  assert.equal(previewImport('src/b.ts', './a.js', known), 'src/a.ts')
  assert.equal(previewImport('src/deep/c.ts', '../lib', known), 'src/lib/index.ts')
  assert.equal(previewImport('src/b.ts', './util', known), 'src/util.tsx')
  assert.equal(previewImport('web/app.js', './main.js', known), 'web/main.js')
  assert.equal(previewImport('src/b.ts', 'react', known), null)
  assert.equal(previewImport('src/b.ts', './missing', known), null)
})

test('large parse caches are written in parts, head last, and read back whole', async t => {
  const { store, writes } = memoryCache(t)
  const files: Record<string, string> = {}
  for (let i = 0; i < 950; i++) files[`src/f${i}.ts`] = `export const v${i} = ${i}\n`
  const ws = workspace('parts', files)
  await new CodeGraph('parts', 'Parts', 'local').index(ws)
  await until(() => writes.includes('graph:parts'))
  assert.deepEqual(writes, ['graph:parts:0', 'graph:parts:1', 'graph:parts:2', 'graph:parts'])
  assert.deepEqual(store.get('graph:parts'), { v: 10, parts: 3 })
  const again = new CodeGraph('parts', 'Parts', 'local')
  await again.index(ws)
  assert.equal(again.stats.cached, 950)
  // Let the second run's own (unregistered) save finish before the drop clears every part.
  await until(() => writes.lastIndexOf('graph:parts') > 3)
  dropGraph('parts')
  await until(() => ![...store.keys()].some(k => k.startsWith('graph:parts')))
  assert.equal([...store.keys()].filter(k => k.startsWith('graph:parts')).length, 0)
})

// The page side: half a second into a first index, AI Coding shows the build-up only for a project worth watching.
// The 3-file sandbox indexes in a moment, so only a slow machine (software WebGL, a CI runner) ever reaches the check.
test('a slow first index builds up on screen, except for a project under 100 files', async t => {
  const { OpenDevvStore } = await import('../packages/renderer/src/app/OpenDevvStore')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const shows = (files: number, page = 'code') => {
    const g = {
      status: 'indexing', files: Array.from({ length: files }, (_, i) => ({ path: `src/m${i}.ts` })),
      progress: { phase: 'reading', done: 24, total: files, cached: 0 },
    }
    const store = Object.assign(Object.create(OpenDevvStore.prototype), {
      eui: { page, gx: { build: false } }, changed() {}, graphNow: () => g,
    })
    store.gbConsider(g)
    t.mock.timers.tick(500)
    return store.eui.gx.build
  }
  assert.equal(shows(3), false, 'the sandbox never covers AI Coding')
  assert.equal(shows(99), false)
  assert.equal(shows(100), true)
  assert.equal(shows(1600), true)
  assert.equal(shows(1600, 'home'), false, 'only over AI Coding')
})
