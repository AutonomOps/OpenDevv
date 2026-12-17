import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { exerciseHost } from './host.mjs'

// Use the real host's origin, worker assets and storage. A second grant may
// have the same persistent ID while its predecessor still has reads in flight.
const { outputFiles } = await build({
  stdin: { contents: `
    import { ensureGraph, graphFor, dropGraph } from './packages/graph/src/indexer'
    import { buildScene, cancelLayout, sceneFor } from './packages/graph/src/layout'
    export async function run() {
      const id = 'worker-check'
      const project = prefix => {
        const paths = Array.from({ length: 180 }, (_, i) => prefix + i + '.ts')
        return {
          id, name: prefix, kind: 'local', has: path => paths.includes(path),
          list: () => paths.map(path => ({ path, size: 80 })),
          read: async path => 'export function ' + path.slice(0, -3) + '() { return 42 }',
        }
      }
      const old = project('previous')
      const current = project('active')
      const cancel = new AbortController()
      const first = ensureGraph(old, { signal: cancel.signal })
      const graph = graphFor(old)
      const unsubscribe = graph.on(() => {
        if (graph.progress.phase === 'reading') cancel.abort()
      })
      const stopped = await first.then(() => false, () => graph.status === 'cancelled' && graph.version === 0)
      unsubscribe()
      let replacement
      const watch = graph.on(() => {
        if (!replacement && graph.progress.phase === 'reading') replacement = ensureGraph(current)
      })
      const completed = await ensureGraph(old, { force: true })
      watch()
      const fresh = await replacement
      const check = (g, prefix) => g.facts.size === 180 && [...g.facts.keys()].every(p => p.startsWith(prefix))
      const observations = {
        stopped, recovered: check(completed, 'previous'), fresh: check(fresh, 'active'),
        isolated: graphFor(old) === null && graphFor(id) === fresh && graphFor(current) === fresh,
      }
      const kinds = ['File', 'Function']
      let updates = 0
      let ready
      const owner = { changed() { updates++; ready() } }
      const layout = g => sceneFor(owner, 'overlay', g, 'full', [], kinds)
      const arrange = async g => {
        const pending = new Promise(done => { ready = done })
        if (typeof layout(g) !== 'string') throw Error('Expected a worker for the large diagram')
        await pending
        const scene = layout(g)
        if (typeof scene === 'string') throw Error(scene)
        return scene
      }
      // Replace an in-flight layout before it can populate the scene cache.
      layout(completed)
      const active = await arrange(fresh)
      const previous = await arrange(completed)
      const serial = buildScene(fresh, 'full', [], kinds, 'cluster', 1000)
      observations.layout = updates === 2 && active.nodes.length > 0 &&
        active.nodes.every((node, i) => node.file.startsWith('active') &&
          node.x === serial.nodes[i].x && node.y === serial.nodes[i].y) &&
        previous.nodes.every(node => node.file.startsWith('previous')) &&
        layout(fresh) === active && active.key !== previous.key
      cancelLayout(owner, 'overlay')
      dropGraph(id)
      return { ...observations, removed: graphFor(id) === null }
    }
  `, resolveDir: process.cwd() },
  bundle: true, format: 'iife', globalName: 'workerChecks', write: false,
})

await exerciseHost(process.argv[2], async (page, host) => {
  const workers = []
  page.on('worker', worker => workers.push(worker.url()))
  const result = await page.evaluate('(() => {\n' + outputFiles[0].text + '\nreturn workerChecks.run()\n})()')
  assert.deepEqual(result, { stopped: true, recovered: true, fresh: true, isolated: true, layout: true, removed: true })
  assert.equal(workers.filter(url => url.endsWith('/graph-input.js')).length, 3)
  assert.ok(workers.some(url => url.endsWith('/graph-layout.js')))
  console.log(host, 'graph layout: cancelled, replaced, restarted, coordinates match serial reference')
  console.log(host, 'graph input: interrupted, restarted and replaced with 180 files in three workers')
})
