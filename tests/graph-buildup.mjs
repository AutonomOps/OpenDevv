import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

// The first index of a repository drawn live (opendevv-graph/BuildUp.tsx), the glossy graph view behind the header
// icon, and its Ask drawer on the Ask Code thread. Needs the app on 127.0.0.1:3001 (pnpm build && pnpm start); pass
// web or desktop. Reads are slowed in the page so a first index lasts long enough to show, as on a real disk.
const host = process.argv[2] || 'web'
const DIRS = ['src/app', 'src/core', 'src/ui/components', 'src/ui/hooks', 'packages/api/src', 'packages/db/src', 'tools', 'tests']

// A sandbox with `count` modules (each imports an earlier one), opened with the graph off so its first index
// starts only when the test turns the graph on.
function seed(page, count = 1600, delay = 8) {
  return page.evaluate(async ({ count, delay, DIRS }) => {
    const s = window.__opendevv
    s.setE('graph', false)
    await s.newCloud('blank')
    for (let i = 0; i < count; i++) {
      const dir = DIRS[i % DIRS.length]
      const prev = i >= DIRS.length ? `import { f${i - DIRS.length} } from './m${i - DIRS.length}'\n` : ''
      await s.ws.write(`${dir}/m${i}.ts`, `${prev}export function f${i}() { return ${i >= DIRS.length ? `f${i - DIRS.length}()` : '0'} }\nexport class C${i} {}\n`)
    }
    const read = s.ws.read.bind(s.ws)
    s.ws.read = async (path, o) => { await new Promise(r => setTimeout(r, delay)); return read(path, o) }
    s.goE('code')
  }, { count, delay, DIRS })
}

await exerciseHost(host, async page => {
  page.setDefaultTimeout(process.env.CI ? 60_000 : 20_000)
  const icon = page.locator('button[title^="Code graph:"]')
  // The title follows the graph's status on the next render, so wait for it rather than read it once.
  const titled = text => icon.and(page.locator('[title*="' + text + '"]')).waitFor()
  const view = page.locator('[data-graph-buildup]')
  const graph = () => page.evaluate(() => {
    const g = window.__opendevv.graphNow()
    return g && { status: g.status, cached: g.stats.cached, lit: g.lit.ids.length, source: g.lit.source }
  })

  // The icon is always on AI Coding, with the graph off too.
  await seed(page)
  await icon.waitFor()
  await titled('Graph off')

  // A new repository: the build-up shows with Cancel, then the finished graph with Explore, Ask and Close.
  await page.evaluate(() => window.__opendevv.setE('graph', true))
  await view.waitFor()
  await page.getByRole('button', { name: 'Cancel indexing', exact: true }).waitFor()
  await page.locator('[data-graph-buildup="done"]').waitFor({ timeout: 120_000 })
  for (const name of ['Explore the graph', 'Ask about the code', 'Close and return to AI Coding']) {
    await page.getByRole('button', { name, exact: true }).waitFor()
  }

  // Close returns to AI Coding, and the icon reports the graph.
  await page.getByRole('button', { name: 'Close and return to AI Coding', exact: true }).click()
  await view.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => window.__opendevv.eui.page), 'code')
  await titled('symbols')

  // The icon opens the glossy view; Ask opens the drawer on the shared thread, and a question lights nodes
  // before any model answers (no connection is needed for the lookup).
  await icon.click()
  const overlay = page.getByRole('dialog', { name: 'OpenDevv-Graph', exact: true })
  await overlay.waitFor()
  assert.equal(await overlay.getAttribute('data-gx-skin'), 'glossy')
  await overlay.getByRole('button', { name: 'Ask about the code', exact: true }).click()
  const drawer = page.getByRole('complementary', { name: 'Ask about the code', exact: true })
  await drawer.waitFor()
  await drawer.locator('textarea').fill('Where is f12 used?')
  await drawer.getByRole('button', { name: 'Send', exact: true }).click()
  await page.waitForFunction(() => {
    const g = window.__opendevv.graphNow()
    return g && g.lit.source === 'ask code' && g.lit.ids.length > 0
  })
  assert.equal(await page.evaluate(() => window.__opendevv.askCode.msgs[0]?.text), 'Where is f12 used?')
  await page.keyboard.press('Escape')
  await overlay.waitFor({ state: 'detached' })

  // The same files under the same repository ID come from the parse cache: no build-up.
  await page.evaluate(async () => {
    const s = window.__opendevv
    const old = s.ws
    const files = new Map()
    for (const { path } of old.list()) files.set(path, await old.read(path))
    const twin = new old.constructor({
      id: old.id, name: old.name, kind: 'local',
      source: {
        scan: async () => [...files].map(([path, text]) => ({ path, size: text.length })),
        load: async path => {
          await new Promise(r => setTimeout(r, 8))
          if (!files.has(path)) throw new Error('No such file: ' + path)
          return files.get(path)
        },
      },
    })
    await twin.scan()
    await s.useWorkspace(twin)
    s.goE('code')
  })
  await page.waitForFunction(() => window.__opendevv.graphNow()?.status === 'ready', null, { timeout: 120_000 })
  assert.equal(await view.count(), 0)
  assert.ok((await graph()).cached > 0)

  // Cancel: a fresh repository stops from the build-up; the graph reads cancelled, not failed.
  await seed(page, 1600, 12)
  await page.evaluate(() => window.__opendevv.setE('graph', true))
  await page.getByRole('button', { name: 'Cancel indexing', exact: true }).click()
  await view.waitFor({ state: 'detached' })
  await page.waitForFunction(() => window.__opendevv.graphNow()?.status === 'cancelled')
  await titled('Indexing cancelled')
  // The icon indexes again.
  await icon.click()
  await page.waitForFunction(() => window.__opendevv.graphNow()?.status === 'ready', null, { timeout: 120_000 })
  console.log(`graph build-up checks passed (${host})`)
})
