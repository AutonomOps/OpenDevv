// Frame times of the graph build-up on a 10,000-file repository: the first index of a large repository is drawn live
// (packages/graph/src/BuildUp.tsx), and the page must keep drawing frames while it indexes. The run records every
// animation frame from the moment the build-up shows until it reports the graph ready, then prints the frame-interval
// percentiles and fails when the 95th percentile is over the frame budget.
//
//   node tests/graph-buildup-frames.mjs [web|desktop] [--files 10000] [--budget 33.4] [--delay 8] [--json path]
//
// web (the default) runs in Chrome against the server on 127.0.0.1:3001 (OPENDEVV_BASE points it at another build);
// desktop launches the Electron app. The budget is two frames at 60 Hz: a frame may slip once, but 95 % of frames
// must arrive within that time. Each read takes `--delay` ms, as on a real disk (8 by default, as in
// tests/graph-buildup.mjs): an index that ends within half a second never shows the build-up. Over 4,000 files the
// indexer picks files breadth-first and reports the rest as skipped. The report is also written to `--json`.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { exerciseHost } from './host.mjs'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const at = args.indexOf('--' + name)
  return at < 0 ? fallback : args[at + 1]
}
const host = args.find((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'web'
const FILES = Number(flag('files', 10_000))
const BUDGET = Number(flag('budget', 2 * 1000 / 60))
const DELAY = Number(flag('delay', 8))
const OUT = flag('json', 'test-results/graph-buildup-frames.json')
assert.ok(FILES > 0 && BUDGET > 0 && DELAY >= 0, 'Pass positive --files and --budget values and a --delay of 0 or more')

/** Opens a new repository of `files` modules in 40 folders (each imports an earlier one), with the graph off. */
function seed(page, files, delay) {
  return page.evaluate(async ({ files, delay }) => {
    const s = window.__opendevv
    s.setE('graph', false)
    await s.newCloud('blank')
    const dirs = Array.from({ length: 40 }, (_, i) => `packages/p${i % 8}/src/${['app', 'core', 'ui', 'data', 'util'][i % 5]}${i >> 3}`)
    const text = new Map()
    for (let i = 0; i < files; i++) {
      const prev = i >= dirs.length ? `import { f${i - dirs.length} } from './m${i - dirs.length}'\n` : ''
      text.set(`${dirs[i % dirs.length]}/m${i}.ts`, `${prev}export function f${i}() { return ${i >= dirs.length ? `f${i - dirs.length}()` : '0'} }\nexport class C${i} {}\n`)
    }
    const old = s.ws
    const repo = new old.constructor({
      id: 'frames-' + Date.now().toString(36), name: 'frames-' + files, kind: 'local',
      source: {
        scan: async () => [...text].map(([path, body]) => ({ path, size: body.length })),
        load: async path => {
          if (delay) await new Promise(done => setTimeout(done, delay))
          if (!text.has(path)) throw new Error('No such file: ' + path)
          return text.get(path)
        },
      },
    })
    await repo.scan()
    await s.useWorkspace(repo)
    s.goE('code')
  }, { files, delay })
}

/** Records each animation frame with the build-up's stage until the stage leaves build and tween. */
function record(page) {
  return page.evaluate(() => {
    const frames = []
    const long = []
    const observer = new PerformanceObserver(list => list.getEntries().forEach(e => long.push(e.duration)))
    try { observer.observe({ type: 'longtask' }) } catch { /* Long tasks are reported where the browser supports them. */ }
    window.__frames = new Promise(done => {
      let shown = false
      const tick = now => {
        const stage = document.querySelector('[data-graph-buildup]')?.getAttribute('data-graph-buildup')
        if (stage === 'build' || stage === 'tween') {
          shown = true
          frames.push(now)
        } else if (shown) {
          observer.disconnect()
          return done({ frames, long, stage: stage || 'closed' })
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  })
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
const ms = value => Math.round(value * 10) / 10

await exerciseHost(host, async page => {
  page.setDefaultTimeout(process.env.CI ? 120_000 : 60_000)
  const seeded = performance.now()
  await seed(page, FILES, DELAY)
  const seedMs = performance.now() - seeded
  await record(page)
  await page.evaluate(() => window.__opendevv.setE('graph', true))
  await page.locator('[data-graph-buildup]').waitFor()
  const limit = process.env.CI ? 600_000 : 300_000
  const run = await Promise.race([
    page.evaluate(() => window.__frames),
    new Promise((_, fail) => setTimeout(() => fail(new Error(`The build-up did not finish within ${limit / 1000} s`)), limit).unref()),
  ])
  const graph = await page.evaluate(() => {
    const g = window.__opendevv.graphNow()
    return g && { status: g.status, files: g.stats.files, symbols: g.stats.symbols, edges: g.stats.edges, ms: g.stats.ms }
  })
  assert.equal(run.stage, 'done', 'The build-up ended without the graph: ' + run.stage)
  assert.equal(graph?.status, 'ready')
  assert.ok(run.frames.length > 10, `Only ${run.frames.length} frames while the graph built up`)

  const gaps = run.frames.slice(1).map((t, i) => t - run.frames[i]).sort((a, b) => a - b)
  const report = {
    host, files: FILES, indexed: graph.files, symbols: graph.symbols, relations: graph.edges, delayMs: DELAY,
    seedMs: Math.round(seedMs), buildUpMs: Math.round(run.frames.at(-1) - run.frames[0]), indexMs: Math.round(graph.ms),
    frames: run.frames.length, budgetMs: ms(BUDGET),
    frameMs: { p50: ms(percentile(gaps, 50)), p95: ms(percentile(gaps, 95)), p99: ms(percentile(gaps, 99)), max: ms(gaps.at(-1)) },
    overBudget: gaps.filter(gap => gap > BUDGET).length,
    longTasks: { count: run.long.length, totalMs: Math.round(run.long.reduce((sum, d) => sum + d, 0)) },
  }
  await mkdir(dirname(OUT), { recursive: true })
  await writeFile(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
  assert.ok(report.frameMs.p95 <= BUDGET, `p95 frame time ${report.frameMs.p95} ms is over the ${report.budgetMs} ms budget`)
  console.log(`graph build-up frames (${host}): ${FILES} files, p95 ${report.frameMs.p95} ms within ${report.budgetMs} ms`)
})
