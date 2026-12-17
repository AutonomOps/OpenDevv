import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { exerciseHost } from './host.mjs'

// Use the real host's origin, worker assets and storage. A second grant may
// have the same persistent ID while its predecessor still has reads in flight.
const { outputFiles } = await build({
  stdin: { contents: `
    import { ensureGraph, graphFor, dropGraph } from './packages/graph/src/indexer'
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
      const stopped = await first.then(() => false, () => graph.status === 'error' && graph.version === 0)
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
  assert.deepEqual(result, { stopped: true, recovered: true, fresh: true, isolated: true, removed: true })
  assert.equal(workers.filter(url => url.endsWith('/graph-input.js')).length, 3)
  console.log(host, 'graph input: interrupted, restarted and replaced with 180 files in three workers')
})
