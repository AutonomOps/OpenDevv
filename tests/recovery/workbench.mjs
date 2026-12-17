import assert from 'node:assert/strict'

// Use the real navigation and forms, without submitting a task or connecting
// to a provider. Quota failures should leave on-screen controls operational.
export async function checkWorkbench(page) {
  const rows = new Map()
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  const opener = page.getByTitle('Model and provider')
  const composer = page.locator('textarea:visible').first()
  const text = label => page.getByText(label, { exact: true }).first()
  const nav = label => page.getByLabel(label, { exact: true }).first().click()
  const appearance = () => page.locator('[data-screen-label="OpenDevv app"]').evaluate(e => getComputedStyle(e).backgroundColor)
  const snapshot = () => page.evaluate(() => {
    const { ws, sessions, running, queue } = window.__opendevv
    return {
      files: [...ws.cur], revision: ws.revision, runs: sessions.map(s => s.id), running, queue: queue.length,
      sentinel: localStorage.getItem('recovery-sentinel'),
    }
  })
  const mode = async (label, field, value) => {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.waitForFunction(([field, value]) => window.__opendevv[field] === value, [field, value])
    return page.evaluate(field => window.__opendevv[field], field)
  }

  await page.evaluate(() => localStorage.setItem('recovery-sentinel', 'retained'))
  for (const phase of ['normal', 'unavailable', 'recovery']) {
    await page.reload()
    await page.waitForFunction(() => window.__opendevv?.ready)
    const blocked = phase === 'unavailable'
    const quota = await page.evaluateHandle(blocked => {
      const denied = []
      if (blocked) {
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (this !== localStorage) return write.call(this, key, value)
          denied.push(key)
          throw new DOMException('No space available', 'QuotaExceededError')
        }
      }
      return denied
    }, blocked)
    const before = await snapshot()
    assert.ok(before.files.length)
    assert.equal(before.sentinel, 'retained')
    function record(name, observed, expected) {
      assert.deepEqual(observed, expected, phase + ' ' + name)
      if (!rows.has(name)) rows.set(name, { name })
      const label = phase + ' ' + name + ' '
      rows.get(name)[phase] = { ok: true, expected: label + JSON.stringify(expected), observed: label + JSON.stringify(observed) }
    }

    await nav('Switch to dark theme')
    await page.getByLabel('Switch to light theme').waitFor()
    const theme = () => page.evaluate(() => localStorage.getItem('opendevv-v0.theme'))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-screen-label="OpenDevv app"]')).backgroundColor === 'rgb(5, 11, 15)')
    record('Dark canvas and saved preference', [await appearance(), await theme()], ['rgb(5, 11, 15)', blocked ? 'light' : 'dark'])
    await nav('Switch to light theme')
    await page.getByLabel('Switch to dark theme').waitFor()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-screen-label="OpenDevv app"]')).backgroundColor === 'rgb(237, 240, 246)')
    if (blocked) await text('Theme changed for this session. Could not save your preference.').waitFor()
    const refused = await quota.evaluate(keys => keys.includes('opendevv-v0.theme'))
    record('Light canvas after theme switch', [await appearance(), await theme(), refused], ['rgb(237, 240, 246)', 'light', blocked])

    await page.getByTitle('Switch workspace').click()
    await text('Where should OpenDevv work?').waitFor()
    const folder = await text('Choose folder').isVisible()
    await page.keyboard.press('Escape')
    await text('Where should OpenDevv work?').waitFor({ state: 'hidden' })
    record('Open workspace picker and cancel', [folder, await text('Where should OpenDevv work?').isVisible()], [true, false])

    await page.getByRole('button', { name: /^Focus timer/ }).click()
    await page.waitForFunction(() => document.querySelector('textarea')?.value.startsWith('Focus timer:'))
    record('Load the timer starter', await composer.inputValue(),
      'Focus timer: A pomodoro timer with session history, a daily focus chart and keyboard shortcuts.')
    await composer.fill('Show the profile once')
    await page.waitForFunction(() => window.__opendevv.composer === 'Show the profile once' &&
      document.querySelector('textarea')?.value === window.__opendevv.composer)
    record('Edit the landing request', [await composer.inputValue(), await page.getByTitle('Send (Enter)').isEnabled()],
      ['Show the profile once', true])
    record('Plan and return to approval mode',
      [await mode('Plan', 'mode', 'plan'), await mode('Ask', 'mode', 'ask')], ['plan', 'ask'])
    record('Choose the execution strategy', [await mode('Harness', 'strategy', 'harness'),
      await mode('Swarm', 'strategy', 'swarm'), await mode('Solo', 'strategy', 'solo')], ['harness', 'swarm', 'solo'])
    await composer.clear()
    await page.waitForFunction(() => window.__opendevv.composer === '' && document.querySelector('textarea')?.value === '')

    await opener.click()
    await dialog.getByLabel('Close', { exact: true }).and(page.locator(':focus')).waitFor()
    const settings = () => page.evaluate(() => localStorage.getItem('opendevv.settings'))
    const initialSettings = await settings()
    await page.keyboard.press('Tab')
    const trapped = await dialog.locator(':focus').count()
    const routes = ['Trial', 'Bring your API key', 'Subscription', 'Hosted']
    const available = []
    for (const route of routes) {
      if (await dialog.getByText(route, { exact: true }).first().isVisible()) available.push(route)
    }
    record('Model connection route map', available, routes)
    await dialog.getByText('Classic', { exact: true }).click()
    const cards = dialog.locator('[data-connect-card]')
    await cards.locator('input[placeholder="sk-ant-…"]').waitFor()
    await dialog.locator('[data-connect-card="ollama"]').waitFor()
    const providers = await cards.evaluateAll(elements => elements.map(el => el.dataset.connectCard))
    record('Classic cards show every route together',
      [providers.length, new Set(providers).size, ...['test', 'openai', 'zai-plan', 'ollama'].map(id => providers.includes(id))],
      [29, 29, true, true, true, true])
    const logos = await cards.locator('img').evaluateAll(async images => {
      await Promise.all(images.map(image => image.decode()))
      return images.filter(image => image.naturalWidth > 0 && image.naturalHeight > 0)
        .map(image => image.closest('[data-connect-card]').dataset.connectCard)
    })
    record('Provider logos decode on the matching cards',
      [logos.length, new Set(logos).size, ...['anthropic', 'openai', 'ollama'].map(id => logos.includes(id))],
      [16, 16, true, true, true])
    await dialog.getByText('Route map', { exact: true }).click()
    await dialog.getByText('Bring your API key', { exact: true }).click()
    const secret = dialog.getByPlaceholder('sk-ant-…', { exact: true })
    await secret.fill('local-unsaved-value')
    await page.waitForFunction(() => document.querySelector('input[type=password]')?.value === 'local-unsaved-value')
    record('Masked credential draft', [await secret.getAttribute('type'), await secret.inputValue()],
      ['password', 'local-unsaved-value'])
    await secret.clear()
    await dialog.getByText('Hosted', { exact: true }).first().click()
    await dialog.getByText('Set up and connect', { exact: true }).first().click()
    const endpoint = dialog.getByPlaceholder('http://localhost:11434/v1', { exact: true })
    const defaultUrl = await endpoint.inputValue()
    await endpoint.fill('http://127.0.0.1:11434/v1')
    await page.waitForFunction(() => document.querySelector('input[placeholder="http://localhost:11434/v1"]')?.value === 'http://127.0.0.1:11434/v1')
    if (blocked) await text('Server address changed for this session. Could not save your preference.').waitFor()
    const active = await page.evaluate(() => Object.values(window.__opendevv.es.bases).includes('http://127.0.0.1:11434/v1'))
    record('Configure the local engine endpoint', [defaultUrl, await endpoint.inputValue(), active],
      ['http://localhost:11434/v1', 'http://127.0.0.1:11434/v1', true])
    await endpoint.fill(defaultUrl)
    await page.waitForFunction(url => document.querySelector('input[placeholder="http://localhost:11434/v1"]')?.value === url, defaultUrl)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    record('Connection dialog focus return', [trapped, await opener.evaluate(el => document.activeElement === el)], [1, true])

    const visited = []
    for (const [name, marker] of [['AI Coding', 'Execution graph'], ['Skills', /skills your agents can pull in/],
      ['Memory', /remembers about My sandbox/], ['MCP', 'Give agents more tools'], ['Settings', /New design · OpenDevv/],
      ['Home', /What should we build/]]) {
      await nav(name)
      await page.getByText(marker, { exact: typeof marker === 'string' }).first().waitFor()
      visited.push(name)
    }
    record('Navigation rail destinations', visited, ['AI Coding', 'Skills', 'Memory', 'MCP', 'Settings', 'Home'])

    // An explicit model skips discovery. Selecting it should close the
    // dialog and update the next run even if no preference can be saved.
    await opener.click()
    await dialog.getByText('Hosted', { exact: true }).first().click()
    const engine = dialog.locator('[data-connect-card="ollama"]')
    await engine.getByText('Set up and connect', { exact: true }).click()
    await engine.getByPlaceholder(/^e\.g\./).fill('sample-model')
    await engine.getByRole('button', { name: 'Connect', exact: true }).click()
    await dialog.waitFor({ state: 'detached' })
    // Narrow windows keep the provider in the header and show the full
    // selection beside the composer. Verify both layouts on their own terms.
    await opener.getByText('Ollama', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Ollama · sample-model', exact: true }).waitFor()
    const headerModel = opener.getByText('sample-model', { exact: true })
    await headerModel.waitFor({ state: 'attached' })
    assert.equal(await headerModel.isVisible(), await page.evaluate(() => matchMedia('(width > 1080px)').matches))
    const handoff = await page.evaluate(() => {
      const app = window.__opendevv
      const route = app.runSettings()
      return [app.connected(), route.provider, route.model, route.baseUrl, !!route.apiKey]
    })
    const persisted = await settings()
    record('Keyless model handoff to the next run', handoff,
      [true, 'ollama', 'sample-model', 'http://localhost:11434/v1', false])
    if (blocked) assert.equal(persisted, initialSettings)
    else {
      assert.equal(JSON.parse(persisted).models.ollama, 'sample-model')
      // Start the next navigation from the same disconnected profile.
      await page.evaluate(value => {
        if (value === null) localStorage.removeItem('opendevv.settings')
        else localStorage.setItem('opendevv.settings', value)
      }, initialSettings)
    }
    const after = await snapshot()
    assert.deepEqual(after, before)
    assert.equal(await page.evaluate(() => [localStorage, sessionStorage].some(store =>
      Object.values(store).some(value => value.includes('local-unsaved-value')))), false)
    for (const row of rows.values()) {
      row.writes ??= { ok: true, expected: 'Files, revision, sessions, queue and sentinel unchanged, no retained key',
        observed: 'Unchanged state and no credential in browser storage for' }
      row.writes.observed += ' ' + phase
    }
    await quota.dispose()
  }
  // The recovery pass already loaded a fresh document with storage restored.
  // Use that renderer to switch between two sandboxes in the test profile.
  const history = await page.evaluate(async () => {
    const app = window.__opendevv
    const snapshot = () => ({
      id: app.ws.id, files: app.ws.list().map(({ path }) => [path, app.ws.cur.get(path)]), revision: app.ws.revision,
      sessions: app.sessions.map(session => session.id),
    })
    const settled = async () => {
      const deadline = performance.now() + 26_000
      while (!app.previewHost.ready || app.previewHost.loadedRevision !== app.ws.revision) {
        if (app.preview.error || performance.now() > deadline) throw new Error(app.preview.error || 'Preview did not follow the workspace')
        // Hidden Electron windows may stop painting during a project switch.
        await new Promise(resolve => setTimeout(resolve, 40))
      }
    }
    await settled()
    const first = snapshot()
    app.newSession()
    const left = snapshot()
    await app.newCloud()
    await settled()
    await app.ws.write('index.html', '<h1>Other sandbox</h1>')
    await app.refreshPreview()
    app.newSession()
    const right = snapshot()
    const expected = side => [side.id, side.sessions[0], side.sessions,
      side === left ? 'Ready when you are' : 'Other sandbox']
    const select = async side => {
      await app.openRecent(app.workspaces.find(w => w.id === side.id))
      await settled()
      const heading = await app.previewHost.evaluate("return document.querySelector('h1').textContent", 5000, app.ws.revision)
      return [app.ws.id, app.activeId, app.sessions.map(s => s.id), heading]
    }
    const normal = await select(left)
    const write = Storage.prototype.setItem
    let denied = false
    let unavailable
    try {
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === 'opendevv-v0.ws') {
          denied = true
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
        return write.call(this, key, value)
      }
      unavailable = await select(right)
    } finally {
      Storage.prototype.setItem = write
    }
    const unchanged = JSON.stringify(snapshot()) === JSON.stringify(right)
    const recovery = await select(left)
    return {
      normal, unavailable, recovery, left: expected(left), right: expected(right),
      writes: [denied, unchanged, JSON.stringify(snapshot()) === JSON.stringify(left),
        JSON.stringify(first.files) === JSON.stringify(left.files), localStorage.getItem('opendevv-v0.ws') === left.id,
        right.sessions.every(id => !left.sessions.includes(id)), localStorage.getItem('recovery-sentinel')],
    }
  })
  const switchRow = { name: 'Session history follows its sandbox during a quota failure' }
  for (const [key, expected] of Object.entries({
    normal: history.left, unavailable: history.right, recovery: history.left,
    writes: [true, true, true, true, true, true, 'retained'],
  })) {
    assert.deepEqual(history[key], expected, key)
    switchRow[key] = { ok: true, expected: key + ' expected ' + JSON.stringify(expected),
      observed: key + ' observed ' + JSON.stringify(history[key]) }
  }
  rows.set(switchRow.name, switchRow)
  await page.evaluate(() => localStorage.removeItem('recovery-sentinel'))
  return [...rows.values()].map(row => ({ ...row, result: 'pass' }))
}
