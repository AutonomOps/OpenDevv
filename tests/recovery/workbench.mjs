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
    await page.keyboard.press('Tab')
    const trapped = await dialog.locator(':focus').count()
    const routes = ['Trial', 'Bring your API key', 'Subscription', 'Hosted']
    const available = []
    for (const route of routes) {
      if (await dialog.getByText(route, { exact: true }).first().isVisible()) available.push(route)
    }
    record('Model connection route map', available, routes)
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
  await page.evaluate(() => localStorage.removeItem('recovery-sentinel'))
  return [...rows.values()].map(row => ({ ...row, result: 'pass' }))
}
