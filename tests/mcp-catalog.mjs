// MCP page: catalog search and category chips, glossy tiles and badges, the connect drawer against a local fixture
// HTTP server (named secret, read-only switch, workspace switches), the Connected row, the tool list with read-only
// badges and per-tool trust, the per-workspace switch, the custom server form and the status chip.
// Runs against the web server on 127.0.0.1:3001 (OPENDEVV_BASE points it at another build of the same app). Every
// request outside the app and the fixture is refused, so no real MCP server or OAuth provider is contacted.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { startMcpHttpFixture } from './fixtures/mcp-http-server.mjs'

const base = process.env.OPENDEVV_BASE || 'http://127.0.0.1:3001/'
const shots = 'test-results/mcp-catalog'
const TOKEN = 'fixture-token-5d2c71'
const fixture = await startMcpHttpFixture({ token: TOKEN })
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const errors = []
const results = []
const check = (name, actual, expected) => {
  results.push(name)
  assert.deepEqual(actual, expected, name)
}

const open = async (width, height, theme = 'light') => {
  const context = await browser.newContext({ viewport: { width, height } })
  // Init scripts also run in the app's sandboxed preview frames, which have no storage.
  if (theme === 'dark') await context.addInitScript(() => { try { localStorage.setItem('opendevv-v0.settings', JSON.stringify({ themePref: 'dark' })) } catch {} })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(base).origin && url.origin !== fixture.origin) {
      errors.push('Unexpected network request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(base + 'OpenDevv.dc.html')
  await page.locator('[data-screen-label="OpenDevv app"]').waitFor()
  await page.locator('nav button[aria-label="MCP"]').first().click()
  await page.getByRole('heading', { name: 'Give agents more tools' }).waitFor()
  return page
}
const ids = page => page.locator('[data-mcp-card]').evaluateAll(cards => cards.map(card => card.getAttribute('data-mcp-card')))
const drawer = page => page.locator('[data-mcp-drawer]')
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('opendevv.mcp.v1') || '{"servers":[]}').servers)
// Reads an attribute once it reaches the expected value (or after 4s), since the view re-renders after input.
const attr = (loc, name, want) => loc.evaluate((el, [n, v]) => new Promise(done => {
  const t0 = Date.now()
  const tick = () => (el.getAttribute(n) === v || Date.now() - t0 > 4000 ? done(el.getAttribute(n)) : requestAnimationFrame(tick))
  tick()
}), [name, String(want)])
// Screenshots wait two frames, so the last render is painted.
const shot = async (page, name) => {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.screenshot({ path: `${shots}/${name}.png` })
}

try {
  await mkdir(shots, { recursive: true })
  const page = await open(1440, 900)

  // Catalog: 50 cards, each with its own glossy tile held at rest.
  check('The catalog lists 50 servers', (await ids(page)).length, 50)
  const tiles = await page.locator('[data-mcp-card] canvas[data-obj]').evaluateAll(list => list.map(c => c.getAttribute('data-obj')))
  check('Every card shows its own MCP tile', [tiles.length, new Set(tiles).size, tiles.every(id => /^m-[a-z0-9-]+$/.test(id))], [50, 50, true])
  check('Tiles are loaded objects', await page.evaluate(list => list.filter(id => !window.X3G?.defs?.[id]), tiles), [])
  check('Marks belong to their owners', await page.getByText('Product names and logos belong to their owners.').count(), 1)
  await shot(page, 'catalog-light-1440')

  // Badges: in a browser tab, local (stdio) and OAuth servers name the host they need.
  const hostBadge = id => page.locator(`[data-mcp-card="${id}"] [data-host-needed]`).count()
  check('Host requirement badges', [await hostBadge('filesystem'), await hostBadge('sentry'), await hostBadge('github'), await hostBadge('deepwiki')], [1, 1, 0, 0])
  check('Card badges', await page.locator('[data-mcp-card="github"]').innerText().then(t => ['Remote (HTTP)', 'Access token', 'Publisher'].every(b => t.includes(b))), true)

  // Search and chips.
  const search = page.getByRole('searchbox', { name: 'Search MCP servers' })
  await search.fill('sentry')
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 1)
  check('Search finds a server by name', await ids(page), ['sentry'])
  await search.fill('pull requests')
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length < 50)
  check('Search finds a server by use', (await ids(page)).includes('github'), true)
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: /^Observability/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 5)
  check('A category chip filters the cards', (await ids(page)).includes('datadog'), true)
  check('The chosen chip is pressed', await page.getByRole('button', { name: /^Observability/ }).getAttribute('aria-pressed'), 'true')
  await search.fill('sentry')
  await page.getByRole('button', { name: /^Databases/ }).click()
  await page.getByText('No catalog server matches this search.').waitFor()
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: /^All/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 50)

  // A local server cannot connect from a browser tab.
  await page.locator('[data-mcp-card="filesystem"] button').click()
  await drawer(page).getByRole('note').waitFor()
  check('A local server explains its host', (await drawer(page).getByRole('note').innerText()).includes('desktop app'), true)
  check('A local server cannot connect here', await drawer(page).getByRole('button', { name: 'Connect' }).isDisabled(), true)
  // Focus moves into the dialog when it opens, so Escape closes it.
  await page.waitForFunction(() => !!document.activeElement?.closest('[data-mcp-drawer]'))
  await page.keyboard.press('Escape')
  await drawer(page).waitFor({ state: 'detached' })

  // Connect from the catalog: GitLab at the fixture's loopback address with a token, read-only on, this workspace only.
  await page.locator('[data-mcp-card="gitlab"] button').click()
  const connect = page.getByRole('dialog', { name: 'Connect GitLab' })
  await connect.waitFor()
  check('The read-only switch starts on', await connect.getByRole('switch', { name: 'Read-only' }).getAttribute('aria-checked'), 'true')
  check('On in this workspace by default', await connect.getByRole('switch', { name: /^On in / }).first().getAttribute('aria-checked'), 'true')
  check('Off in other workspaces by default', await connect.getByRole('switch', { name: 'On in other workspaces' }).getAttribute('aria-checked'), 'false')
  await connect.getByPlaceholder('https://gitlab.com').fill(fixture.origin)
  await connect.getByLabel('Fine-grained personal access token (GITLAB_TOKEN)').fill(TOKEN)
  await shot(page, 'connect-drawer-1440')
  await connect.getByRole('button', { name: 'Connect' }).click()
  const gitlab = page.getByRole('dialog', { name: 'GitLab server' })
  await gitlab.locator('[data-mcp-status]').filter({ hasText: 'Connected' }).waitFor()
  check('The token reached the fixture', fixture.seen.some(s => s.headers.authorization === 'Bearer ' + TOKEN), true)
  check('The read-only header reached the fixture', fixture.seen.some(s => s.headers['x-gitlab-mcp-server-read-only'] === 'true'), true)
  const [gitlabRecord] = (await stored(page)).filter(r => r.catalogId === 'gitlab')
  const ws = Object.keys(gitlabRecord.enabledIn || {})[0]
  check('The catalog server is on in this workspace only', [gitlabRecord.enabled, gitlabRecord.enabledIn[ws]], [false, true])

  // Tool list: read-only badge, "Ask every time" by default, then trust one tool in this workspace.
  check('Tools are listed', await gitlab.locator('[data-mcp-tool]').count(), 3)
  check('The read-only tool is marked', await gitlab.locator('[data-mcp-tool="search_issues"]').getByText('Read-only').count(), 1)
  check('A read-only tool has no approval choice', await gitlab.locator('[data-mcp-tool="search_issues"] [role="radiogroup"]').count(), 0)
  const approval = gitlab.getByRole('radiogroup', { name: 'Approval for create_issue' })
  check('Tools ask every time by default', await approval.getByRole('radio', { name: 'Ask every time' }).getAttribute('aria-checked'), 'true')
  await approval.getByRole('radio', { name: 'Trust in this workspace' }).click()
  check('Trust is chosen', await attr(approval.getByRole('radio', { name: 'Trust in this workspace' }), 'aria-checked', true), 'true')
  check('Trust is stored per workspace', (await stored(page)).find(r => r.catalogId === 'gitlab').trust, { [ws]: { create_issue: 'trust' } })
  await shot(page, 'server-drawer-1440')

  // Per-workspace switch.
  const here = gitlab.getByRole('switch', { name: /^On in / }).first()
  await here.click()
  check('Switched off in this workspace', await attr(here, 'aria-checked', false), 'false')
  await gitlab.locator('[data-mcp-status]').filter({ hasText: 'Off in this workspace' }).waitFor()
  check('The workspace setting is stored', (await stored(page)).find(r => r.catalogId === 'gitlab').enabledIn[ws], false)
  await here.click()
  await gitlab.locator('[data-mcp-status]').filter({ hasText: 'Connected' }).waitFor()
  await gitlab.getByRole('button', { name: 'Close' }).click()

  // The custom server form, under Advanced, keeps its fields and behaviour.
  check('Advanced starts open', await page.getByRole('button', { name: /^Advanced: Add custom server/ }).getAttribute('aria-expanded'), 'true')
  await page.getByPlaceholder('Name', { exact: true }).fill('Fixture issues')
  await page.getByPlaceholder('https://example.com/mcp').fill(fixture.url)
  await page.getByPlaceholder('Optional auth: Bearer … or Header-Name: value').fill('Bearer ' + TOKEN)
  await page.getByRole('button', { name: 'Add server' }).click()
  const pill = page.locator('[data-mcp-server="Fixture issues"]')
  await pill.filter({ hasText: 'Connected' }).waitFor()
  check('The Connected row shows both servers', await page.locator('[data-mcp-server]').count(), 2)
  check('The custom server lists its tools', (await pill.innerText()).includes('3 tools'), true)
  check('The form clears after adding', await page.getByPlaceholder('https://example.com/mcp').inputValue(), '')
  const local = await page.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).join('\n'))
  const session = await page.evaluate(() => Object.keys(sessionStorage).map(k => sessionStorage.getItem(k)).join('\n'))
  check('Tokens never reach localStorage', local.includes(TOKEN), false)
  check('Tokens stay in this tab', session.includes(TOKEN), true)

  // Status chip: connected servers and tools in this workspace.
  await page.locator('nav button[aria-label="AI Coding"]').first().click()
  await page.getByText('2 MCP · 6 tools').first().waitFor()
  results.push('The status chip counts connected servers and tools')
  await page.locator('nav button[aria-label="MCP"]').first().click()

  // Remove the custom server from its drawer.
  await pill.click()
  await page.getByRole('dialog', { name: 'Fixture issues server' }).getByRole('button', { name: 'Remove server' }).click()
  await pill.waitFor({ state: 'detached' })
  check('Removing leaves one server', await page.locator('[data-mcp-server]').count(), 1)
  await page.context().close()

  // Narrow and dark: no sideways scroll, the custom URL field fits, the drawer fits.
  for (const [width, theme] of [[390, 'light'], [1024, 'dark']]) {
    const small = await open(width, 844, theme)
    check(`No sideways scroll at ${width}px`, await small.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    const field = small.getByPlaceholder('https://example.com/mcp')
    await field.scrollIntoViewIfNeeded()
    const box = await field.boundingBox()
    check(`The URL field fits at ${width}px`, box.x >= 0 && box.x + box.width <= width, true)
    await small.locator('main, [data-mcp-page]').first().evaluate(el => el.scrollIntoView())
    await shot(small, `catalog-${theme}-${width}`)
    await small.locator('[data-mcp-card="github"] button').click()
    // Measure after the slide-in animation ends.
    await drawer(small).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    const sheet = await drawer(small).boundingBox()
    check(`The drawer fits at ${width}px`, sheet.x >= 0 && sheet.x + sheet.width <= width, true)
    await shot(small, `connect-drawer-${theme}-${width}`)
    await small.context().close()
  }

  check('No page errors or outside requests', errors, [])
  console.log(`mcp-catalog: ${results.length} checks passed`)
} catch (error) {
  console.error(results.map(r => '  ok ' + r).join('\n'))
  if (errors.length) console.error('Page errors:\n' + errors.join('\n'))
  throw error
} finally {
  await browser.close()
  await fixture.close()
}
