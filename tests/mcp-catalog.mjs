// MCP page: catalog search and category chips, glossy tiles and badges, the connect drawer against a local fixture
// HTTP server (named secret, read-only switch, workspace switches), the Connected row, the tool list with read-only
// badges and per-tool trust, the per-workspace switches, the custom server form and the status chip, and focus in the
// drawer (a modal dialog). A fake desktop bridge (callback listener, browser, vault and network path, all in the page)
// stands in for OAuth sign-in.
// Pass web (the default) or desktop. The web run needs the server on 127.0.0.1:3001 (OPENDEVV_BASE points it at
// another build of the same app). The desktop run launches the Electron app, once per window, on fresh profiles,
// with the OS keychain replaced by a private one and the fixture's origin allowed in the app's main process; it checks
// what differs on a host (no host badges, tokens in the vault) and stops at the sign-in choice, which would open the
// system browser. Every
// request outside the app and the fixture is refused, so no real MCP server or OAuth provider is contacted.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { startMcpHttpFixture } from './fixtures/mcp-http-server.mjs'
import { hostArg, hostPages } from './host.mjs'

const host = hostArg()
const onDesktop = host === 'desktop'
const shots = 'test-results/mcp-catalog' + (onDesktop ? '-desktop' : '')
const TOKEN = 'fixture-token-5d2c71'
const fixture = await startMcpHttpFixture({ token: TOKEN })
const pages = await hostPages(host)
const apps = new Map()
const errors = []
const results = []
const check = (name, actual, expected) => {
  results.push(name)
  assert.deepEqual(actual, expected, name)
}

/**
 * The desktop app or the companion, as the page sees it: an OAuth callback listener whose "browser" approves at once,
 * a vault in memory, and a network path that answers a local authorization server for Linear and relays Linear's
 * MCP requests to the fixture. It runs in the page, so nothing here reaches a real provider.
 */
function fakeDesktop({ mcpUrl, token }) {
  if (window !== window.top) return
  const ISSUER = 'https://auth.fixture.test'
  const vault = new Map()
  const listeners = new Map()
  const codes = new Map()
  const log = { listened: [], opened: [], grants: [] }
  const json = (status, value) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })
  const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  async function fetch(url, init = {}) {
    const target = new URL(url)
    if (target.origin === 'https://mcp.linear.app') {
      if (target.pathname.startsWith('/.well-known/oauth-protected-resource')) {
        return json(200, { resource: 'https://mcp.linear.app/mcp', authorization_servers: [ISSUER], scopes_supported: ['read'] })
      }
      const reply = await window.fetch(mcpUrl, { method: init.method, headers: init.headers, body: init.body })
      return { status: reply.status, headers: Object.fromEntries(reply.headers), body: await reply.text() }
    }
    if (url === ISSUER + '/.well-known/oauth-authorization-server') {
      return json(200, {
        issuer: ISSUER, authorization_endpoint: ISSUER + '/authorize', token_endpoint: ISSUER + '/token',
        registration_endpoint: ISSUER + '/register', code_challenge_methods_supported: ['S256'],
        authorization_response_iss_parameter_supported: true,
      })
    }
    if (url === ISSUER + '/register') {
      return json(201, { client_id: 'desktop-client', redirect_uris: JSON.parse(init.body).redirect_uris, token_endpoint_auth_method: 'none' })
    }
    if (url === ISSUER + '/token') {
      const form = new URLSearchParams(init.body)
      log.grants.push(form.get('grant_type'))
      const grant = codes.get(form.get('code'))
      codes.delete(form.get('code'))
      const verifier = new TextEncoder().encode(form.get('code_verifier') || '')
      if (!grant || base64url(await crypto.subtle.digest('SHA-256', verifier)) !== grant.challenge || form.get('resource') !== grant.resource) {
        return json(400, { error: 'invalid_grant' })
      }
      return json(200, { access_token: token, token_type: 'bearer', expires_in: 3600, refresh_token: 'refresh-' + token, scope: 'read' })
    }
    return { status: 404, headers: {}, body: 'Not found' }
  }
  const oauth = {
    async listen(label) {
      log.listened.push(label)
      const id = 'listener-' + (listeners.size + 1)
      const entry = { redirectUri: 'http://127.0.0.1:53682/callback' }
      entry.result = new Promise(done => { entry.done = done })
      listeners.set(id, entry)
      return { id, redirectUri: entry.redirectUri }
    },
    async open(id, href) {
      const entry = listeners.get(id)
      const query = new URL(href).searchParams
      if (!entry || query.get('redirect_uri') !== entry.redirectUri || query.get('code_challenge_method') !== 'S256') throw new Error('Unexpected sign-in address.')
      log.opened.push(href)
      const code = 'code-' + log.opened.length
      codes.set(code, { challenge: query.get('code_challenge'), resource: query.get('resource') })
      const back = new URL(entry.redirectUri)
      back.searchParams.set('code', code)
      back.searchParams.set('state', query.get('state'))
      back.searchParams.set('iss', ISSUER)
      setTimeout(() => entry.done(back.href), 50)
      return true
    },
    wait: id => listeners.get(id).result,
    async close(id) { return listeners.delete(id) },
  }
  const secret = {
    async get(key) { return vault.get(key) ?? '' },
    async set(key, value) { if (value) vault.set(key, value); else vault.delete(key); return true },
  }
  window.__desktop = { vault, log }
  window.opendevvNative = Object.freeze({
    isElectron: false, platform: 'darwin', fetch, cancel: async () => true,
    opendevv: Object.freeze({ secret, load: async () => null, save: async () => true }), oauth: Object.freeze(oauth),
  })
}

/**
 * The desktop app's main process for this run: private handles replace the OS keychain, so no login vault is touched,
 * and the operator allows the fixture's origin, and only that, when the app asks before it first contacts a service.
 */
function fixtureHost({ dialog, safeStorage }, origin) {
  dialog.showMessageBox = async (_win, options) => {
    let detail = {}
    try { detail = JSON.parse(options.detail) } catch {}
    const allow = options.message === 'Allow this service for the current session?' && detail.origin === origin
    return { response: allow ? 1 : 0 }
  }
  const entries = new Map()
  globalThis.__testVault = entries
  if (process.platform === 'linux') safeStorage.getSelectedStorageBackend = () => 'test'
  safeStorage.isAsyncEncryptionAvailable = async () => true
  safeStorage.encryptStringAsync = async text => {
    const id = process.getBuiltinModule('node:crypto').randomUUID()
    entries.set(id, text)
    return Buffer.from(id)
  }
  safeStorage.decryptStringAsync = async bytes => ({ result: entries.get(bytes.toString()) })
}
// Everything the app has encrypted so far, as one text.
const vaulted = page => apps.get(page).evaluate(() => [...globalThis.__testVault.values()].join('\n'))

const open = async (width, height, theme = 'light', { desktop = false } = {}) => {
  const init = []
  if (desktop) init.push([fakeDesktop, { mcpUrl: fixture.url, token: TOKEN }])
  // Init scripts also run in the app's sandboxed preview frames, which have no storage.
  if (theme === 'dark') init.push([() => { try { localStorage.setItem('opendevv-v0.settings', JSON.stringify({ themePref: 'dark' })) } catch {} }])
  const page = await pages.open(width, height, {
    init,
    route: route => {
      const url = new URL(route.request().url())
      if (/^https?:$/.test(url.protocol) && url.origin !== pages.origin && url.origin !== fixture.origin) {
        errors.push('Unexpected network request to ' + url.origin)
        return route.abort()
      }
      return route.continue()
    },
    setup: async (page, app) => {
      // CI runners vary in speed: on a slow one, loading the app in a new page or after a reload can take over 9 s.
      page.setDefaultTimeout(process.env.CI ? 30_000 : 9000)
      page.on('pageerror', error => errors.push(error.message))
      if (app) {
        apps.set(page, app)
        await app.evaluate(fixtureHost, fixture.origin)
      }
    },
  })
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
// Focus: inside the drawer, or the card, or the labelled control that holds it (waits up to 3s for `want`).
const FOCUSABLE = ['button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])', 'textarea:not([disabled])', 'a[href]', '[tabindex]:not([tabindex="-1"])']
  .map(s => '[data-mcp-drawer] ' + s).join(', ')
const focusIn = p => p.waitForFunction(() => !!document.activeElement?.closest('[data-mcp-drawer]'), null, { timeout: 3000 }).then(() => true, () => false)
const focused = () => {
  const el = document.activeElement
  return el?.closest('[data-mcp-card]')?.getAttribute('data-mcp-card') || el?.getAttribute('aria-label') || el?.tagName
}
const focusOn = async (p, want) => {
  await p.waitForFunction(w => {
    const el = document.activeElement
    return (el?.closest('[data-mcp-card]')?.getAttribute('data-mcp-card') || el?.getAttribute('aria-label')) === w
  }, want, { timeout: 3000 }).catch(() => {})
  return p.evaluate(focused)
}
// Focuses the first or last control in the drawer, or tells whether focus is there.
const drawerEnd = (p, which, move) => p.evaluate(([sel, w, m]) => {
  const list = [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length)
  const el = list[w === 'last' ? list.length - 1 : 0]
  if (m) el.focus()
  return list.length > 1 && document.activeElement === el
}, [FOCUSABLE, which, move])
// Screenshots wait two frames, so the last render is painted.
const shot = async (page, name) => {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.screenshot({ path: `${shots}/${name}.png` })
}

try {
  await mkdir(shots, { recursive: true })
  const page = await open(1440, 900)

  // Catalog: 51 cards, each with its own glossy tile held at rest.
  check('The catalog lists 51 servers', (await ids(page)).length, 51)
  // A tile is a 3D canvas, or on software WebGL (as on CI) the flat face that replaces it. Both carry data-obj.
  const tiles = await page.locator('[data-mcp-card] [data-obj]').evaluateAll(list => list.map(c => c.getAttribute('data-obj')))
  check('Every card shows its own MCP tile', [tiles.length, new Set(tiles).size, tiles.every(id => /^m-[a-z0-9-]+$/.test(id))], [51, 51, true])
  check('Tiles are loaded objects', await page.evaluate(list => list.filter(id => !window.X3G?.defs?.[id]), tiles), [])
  check('Marks belong to their owners', await page.getByText('Product names and logos belong to their owners.').count(), 1)
  await shot(page, 'catalog-light-1440')

  // Badges: in a browser tab, local (stdio) and OAuth servers name the host they need.
  const hostBadge = id => page.locator(`[data-mcp-card="${id}"] [data-host-needed]`).count()
  check('Host requirement badges', [await hostBadge('filesystem'), await hostBadge('sentry'), await hostBadge('github'), await hostBadge('deepwiki')], onDesktop ? [0, 0, 0, 0] : [1, 1, 0, 0])
  check('Card badges', await page.locator('[data-mcp-card="github"]').innerText().then(t => ['Remote (HTTP)', 'Access token', 'Publisher'].every(b => t.includes(b))), true)

  // Search and chips.
  const search = page.getByRole('searchbox', { name: 'Search MCP servers' })
  await search.fill('sentry')
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 1)
  check('Search finds a server by name', await ids(page), ['sentry'])
  await search.fill('pull requests')
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length < 51)
  check('Search finds a server by use', (await ids(page)).includes('github'), true)
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: /^Observability/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 5)
  check('A category chip filters the cards', (await ids(page)).includes('datadog'), true)
  check('The chosen chip is pressed', await page.getByRole('button', { name: /^Observability/ }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: /^Health/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 1)
  check('The Health category holds Health Vietnam', await ids(page), ['health-vietnam'])
  await search.fill('sentry')
  await page.getByRole('button', { name: /^Databases/ }).click()
  await page.getByText('No catalog server matches this search.').waitFor()
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: /^All/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-mcp-card]').length === 51)

  // A local server cannot connect from a browser tab. The desktop app starts local servers itself.
  await page.locator('[data-mcp-card="filesystem"] button').click()
  if (onDesktop) {
    await drawer(page).getByRole('button', { name: 'Connect' }).waitFor()
    check('A local server needs no other host here', await drawer(page).getByRole('note').filter({ hasText: 'desktop app' }).count(), 0)
    check('A local server can connect here', await drawer(page).getByRole('button', { name: 'Connect' }).isDisabled(), false)
  } else {
    await drawer(page).getByRole('note').waitFor()
    check('A local server explains its host', (await drawer(page).getByRole('note').innerText()).includes('desktop app'), true)
    check('A local server cannot connect here', await drawer(page).getByRole('button', { name: 'Connect' }).isDisabled(), true)
  }
  // The drawer is a modal dialog: focus moves in when it opens and Tab stays inside.
  check('Focus moves into the dialog', await focusIn(page), true)
  await drawerEnd(page, 'last', true)
  await page.keyboard.press('Tab')
  check('Tab past the last control wraps to the first', await drawerEnd(page, 'first'), true)
  await page.keyboard.press('Shift+Tab')
  check('Shift+Tab from the first control wraps to the last', await drawerEnd(page, 'last'), true)
  // Escape closes it wherever focus is, before a running agent would be stopped, and focus goes back to the card.
  await page.evaluate(() => {
    const st = window.__opendevv
    window.__stops = 0
    st.__stop = st.stop
    st.stop = () => { window.__stops++ }
    st.running = true
    document.activeElement.blur()
  })
  await page.keyboard.press('Escape')
  await drawer(page).waitFor({ state: 'detached' })
  check('Escape from the page closes the dialog, not the run', await page.evaluate(() => {
    const st = window.__opendevv
    st.running = false
    st.stop = st.__stop
    delete st.__stop
    return window.__stops
  }), 0)
  check('Closing returns focus to the card that opened the dialog', await focusOn(page, 'filesystem'), 'filesystem')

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
  check('Focus stays in the dialog after Connect', await focusIn(page), true)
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

  // "On in other workspaces" changes the default only: the connection in this workspace stays up.
  const sessions = () => ['initialize', 'DELETE'].map(m => fixture.seen.filter(s => s.method === m).length)
  const before = sessions()
  const everywhere = gitlab.getByRole('switch', { name: 'On in other workspaces' })
  await everywhere.click()
  check('On in other workspaces', await attr(everywhere, 'aria-checked', true), 'true')
  const gitlabNow = (await stored(page)).find(r => r.catalogId === 'gitlab')
  check('Only the default changes', [gitlabNow.enabled, gitlabNow.enabledIn[ws]], [true, true])
  await everywhere.click()
  await attr(everywhere, 'aria-checked', false)
  check('The connection here stays up', [await gitlab.locator('[data-mcp-status]').innerText(), sessions()], ['Connected', before])
  await gitlab.getByRole('button', { name: 'Close' }).click()
  check('Close returns focus to the card', await focusOn(page, 'gitlab'), 'gitlab')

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
  if (onDesktop) check('Tokens stay in the host vault, not this window', [session.includes(TOKEN), (await vaulted(page)).includes(TOKEN)], [false, true])
  else check('Tokens stay in this tab', session.includes(TOKEN), true)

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
  check('Focus goes to the search box once the pill is gone', await focusOn(page, 'Search MCP servers'), 'Search MCP servers')

  // Connect with "On in <workspace>" off: the server is added and nothing connects here (a request to GitHub would be
  // refused and reported).
  await page.locator('[data-mcp-card="github"] button').click()
  const github = page.getByRole('dialog', { name: 'Connect GitHub' })
  await github.getByLabel(/GITHUB_PERSONAL_ACCESS_TOKEN/).fill('ghp_fixture')
  const githubHere = github.getByRole('switch', { name: /^On in / }).first()
  await githubHere.click()
  await attr(githubHere, 'aria-checked', false)
  await github.getByRole('button', { name: 'Connect' }).click()
  const githubServer = page.getByRole('dialog', { name: 'GitHub server' })
  await githubServer.locator('[data-mcp-status]').filter({ hasText: 'Off in this workspace' }).waitFor()
  check('A server added off here never connects', [errors.filter(e => e.includes('github')), (await stored(page)).find(r => r.catalogId === 'github').enabledIn[ws]], [[], false])
  check('Focus stays in the dialog after adding', await focusIn(page), true)
  await githubServer.getByRole('button', { name: 'Remove server' }).click()
  check('Removing returns focus to the server card', await focusOn(page, 'github'), 'github')
  await pages.close(page)

  if (onDesktop) {
    // The desktop app itself: an OAuth server offers sign-in through the app, or a token instead. Signing in opens
    // the system browser, so this run stops at the choice; the web run drives sign-in through the fake bridge.
    const desk = await open(1440, 900)
    await desk.locator('[data-mcp-card="linear"] button').click()
    const linear = desk.getByRole('dialog', { name: 'Connect Linear' })
    await linear.waitFor()
    check('An OAuth server offers sign-in', await linear.getByRole('button', { name: 'Sign in with Linear' }).count(), 1)
    check('An access token still works instead', await linear.getByRole('button', { name: 'Connect with token' }).count(), 1)
    await shot(desk, 'signin-drawer-1440')
    await pages.close(desk)
  } else {
    // Desktop app or companion (the fake bridge): no host badges, and an OAuth server signs in from its drawer.
    const desk = await open(1440, 900, 'light', { desktop: true })
    const deskBadge = id => desk.locator(`[data-mcp-card="${id}"] [data-host-needed]`).count()
    check('A host shows no host badges', [await deskBadge('sentry'), await deskBadge('filesystem')], [0, 0])
    await desk.locator('[data-mcp-card="linear"] button').click()
    const linear = desk.getByRole('dialog', { name: 'Connect Linear' })
    await linear.waitFor()
    check('An OAuth server offers sign-in', await linear.getByRole('button', { name: 'Sign in with Linear' }).count(), 1)
    check('An access token still works instead', await linear.getByRole('button', { name: 'Connect with token' }).count(), 1)
    await shot(desk, 'signin-drawer-1440')
    await linear.getByRole('button', { name: 'Sign in with Linear' }).click()
    const signedIn = desk.getByRole('dialog', { name: 'Linear server' })
    await signedIn.locator('[data-mcp-status]').filter({ hasText: 'Connected' }).waitFor()
    check('Focus stays in the dialog after signing in', await focusIn(desk), true)
    check('The signed-in server lists its tools', await signedIn.locator('[data-mcp-tool]').count(), 3)
    const { log, keys } = await desk.evaluate(() => ({ log: window.__desktop.log, keys: [...window.__desktop.vault.keys()] }))
    check('One sign-in through the host', [log.listened, log.opened.length, log.grants], [['Linear'], 1, ['authorization_code']])
    const request = new URL(log.opened[0]).searchParams
    check('The sign-in uses PKCE and names the resource', [request.get('code_challenge_method'), request.get('resource')], ['S256', 'https://mcp.linear.app/mcp'])
    check('Tokens are kept in the host vault', keys.some(key => /^mcp:oauth:m_/.test(key)), true)
    const deskStorage = await desk.evaluate(() => [localStorage, sessionStorage].flatMap(s => Object.keys(s).map(k => s.getItem(k))).join('\n'))
    check('Signed-in tokens never reach web storage', deskStorage.includes(TOKEN), false)
    await shot(desk, 'signed-in-drawer-1440')
    await signedIn.getByRole('button', { name: 'Remove server' }).click()
    await desk.waitForFunction(() => ![...window.__desktop.vault.keys()].some(key => key.startsWith('mcp:oauth:')))
    results.push('Removing a signed-in server deletes its tokens')
    await pages.close(desk)

  }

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
    await pages.close(small)
  }

  check('No page errors or outside requests', errors, [])
  console.log(`mcp-catalog (${host}): ${results.length} checks passed`)
} catch (error) {
  console.error(results.map(r => '  ok ' + r).join('\n'))
  if (errors.length) console.error('Page errors:\n' + errors.join('\n'))
  throw error
} finally {
  await pages.closeAll()
  await fixture.close()
}
