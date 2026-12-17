import assert from 'node:assert/strict'

// Run before creating sessions. Each pass gets a fresh document, and the
// denial applies to one top-level navigation only. A fresh profile keeps
// memory edits and preferences away from any personal workspace.
export async function checkShell(page) {
  const url = new URL(page.url())
  const rows = new Map()
  const key = 'shell-test-unrelated'
  const text = name => page.getByText(name, { exact: true }).filter({ visible: true }).first()
  const button = name => page.getByRole('button', { name, exact: true }).first()
  const nav = name => page.locator('nav button[aria-label="' + name + '"]').first()
  const snapshot = () => page.evaluate(() => {
    const { ws, mem, sessions, running, queue } = window.__opendevv
    return { files: [...ws.cur], revision: ws.revision, sessions: sessions.map(s => s.id),
      memory: mem.items, running, queue: queue.length }
  })
  await page.evaluate(key => localStorage.setItem(key, 'retained'), key)
  await page.addInitScript(() => {
    if (self !== top || location.search !== '?shell-storage=denied') return
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        get() { throw new DOMException('This site cannot store data', 'SecurityError') },
      })
    }
  })

  for (const phase of ['normal', 'unavailable', 'recovery']) {
    const denied = phase === 'unavailable'
    url.search = denied ? '?shell-storage=denied' : ''
    await page.goto(url.href)
    await page.waitForFunction(() => window.__opendevv?.ready)
    const before = await snapshot()
    const seen = new Set()
    function record(name, actual, expected) {
      assert.deepEqual(actual, expected, phase + ' ' + name)
      assert.ok(!seen.has(name), name)
      seen.add(name)
      if (phase === 'normal') rows.set(name, { name })
      else assert.ok(rows.has(name), 'Unexpected recovery case ' + name)
      const label = phase + ' ' + name + ' '
      rows.get(name)[phase] = { ok: true, expected: label + JSON.stringify(expected), observed: label + JSON.stringify(actual) }
    }

    await nav('Skills').waitFor()
    const startup = await page.evaluate(() => {
      const disabled = ['localStorage', 'sessionStorage'].map(name => {
        try { window[name].getItem('anything'); return false }
        catch (e) { return e.name === 'SecurityError' }
      })
      return [disabled, document.querySelectorAll('#dc-root [data-screen-label="OpenDevv app"]').length,
        document.querySelectorAll('.sc-logic-error').length, window.__opendevv.ws.list().length]
    })
    record('Workspace mounts once with both stores unavailable', startup, [[denied, denied], 1, 0, 3])
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready
      return Promise.all(['Geist', 'Geist Mono'].map(async family => {
        const loaded = await document.fonts.load('16px "' + family + '"', 'Code')
        return [family, loaded.some(face => face.status === 'loaded' && face.family === family)]
      }))
    })
    record('Bundled workspace fonts load with site data disabled', fonts, [['Geist', true], ['Geist Mono', true]])

    // Keyboard navigation can leave the open menu without clicking its backdrop.
    await nav('Extras').click()
    const extras = page.locator('aside[aria-label="Extras"]')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Find an Extras tool')
    await nav('Settings').focus()
    await page.keyboard.press('Enter')
    await text('Harness steps').waitFor()
    await extras.waitFor({ state: 'hidden' })
    const sections = ['Design', 'Model', 'Harness steps', 'Harness enhancements', 'Appearance']
    const visible = []
    for (const name of sections) if (await text(name).isVisible()) visible.push(name)
    record('Settings groups survive a fresh document', visible, sections)
    const theme = async label => {
      await button(label).click()
      await page.waitForFunction(t => document.documentElement.dataset.theme === t, label.toLowerCase())
      return page.evaluate(() => {
        const app = document.querySelector('[data-screen-label="OpenDevv app"]')
        const css = getComputedStyle(app)
        return [document.documentElement.dataset.theme, css.backgroundColor, css.getPropertyValue('--e-text').trim()]
      })
    }
    const dark = await theme('Dark')
    const light = await theme('Light')
    record('Appearance selection changes the app theme', [dark[0], light[0]], ['dark', 'light'])
    record('Foreground and background tokens change together',
      [dark[1], light[1], !!dark[2] && !!light[2] && dark[2] !== light[2]],
      ['rgb(5, 11, 15)', 'rgb(237, 240, 246)', true])
    const motion = []
    for (const value of ['Reduced', 'Full']) {
      await button(value + ' motion').click()
      if (denied) await text('Setting changed for this session. Could not save your preference.').waitFor()
      await page.waitForFunction(m => document.documentElement.dataset.motion === m, value.toLowerCase())
      motion.push(await page.locator('html').getAttribute('data-motion'))
    }
    record('Motion preference reaches the document', motion, ['reduced', 'full'])

    const memory = page.getByPlaceholder(/^Add a note/)
    await nav('Memory').focus()
    await page.keyboard.press('Space')
    await memory.waitFor()
    const note = 'Check responsive layouts'
    await memory.fill(note)
    await memory.press('Enter')
    await text(note).waitFor()
    const saved = await page.evaluate(() => window.__opendevv.mem.items.map(item => item.text))
    await page.getByTitle('Forget', { exact: true }).click()
    await text(note).waitFor({ state: 'hidden' })
    record('Add and remove a project note', [saved, await memory.inputValue(), (await snapshot()).memory],
      [[note], '', []])

    await nav('AI Coding').focus()
    await page.keyboard.press('Enter')
    await text('Execution graph').waitFor()
    const dock = name => page.locator('button[aria-label="' + name + '"]').first()
    const panels = []
    for (const [panel, marker] of [['Files', 'app.js'], ['Changes', 'Revert all'],
      ['Tests', 'No checks have run yet'], ['Terminal', 'Append-only trace']]) {
      await dock(panel).click()
      await text(marker).waitFor()
      panels.push(panel)
      if (panel === 'Files') {
        const files = before.files.map(([path]) => path).sort()
        const shown = []
        for (const path of files) if (await text(path).isVisible()) shown.push(path)
        await text('index.html').click()
        await text('<h1>Ready when you are</h1>').waitFor()
        record('File tree opens the selected document', shown, ['app.js', 'index.html', 'style.css'])
      }
      if (panel === 'Changes') {
        await text('index.html').click()
        await text('<!doctype html>').waitFor()
        record('Inspect the starter diff without applying it',
          [await text('+17').isVisible(), await text('@@ line 1 @@').isVisible(), await text('3 changes').isVisible()],
          [true, true, true])
      }
    }
    record('Dock switches tools and renders each panel', panels, ['Files', 'Changes', 'Tests', 'Terminal'])

    await nav('Skills').click()
    const search = page.getByPlaceholder(/^Describe a task to see/)
    await search.fill('zzzxxyy999999')
    await text('0 shown').waitFor()
    const hidden = !await text('playwright-skill').isVisible()
    await button('playwright end-to-end tests').click()
    await text('playwright-skill').waitFor()
    record('Skill ranking recovers from an unmatched query',
      [hidden, await search.inputValue(), await text('What OpenDevv would load for this task').isVisible()],
      [true, 'playwright end-to-end tests', true])
    await text('playwright-skill').click()
    await text('Verify before you report done').waitFor()
    record('Local skill drawer includes guidance and checks',
      [await text('Pitfalls to avoid').isVisible(), await text('Deliverables').isVisible(),
        await text('3 checks').isVisible()], [true, true, true])
    assert.deepEqual(await snapshot(), before)
    if (!denied) assert.equal(await page.evaluate(key => localStorage.getItem(key), key), 'retained')
    assert.equal(seen.size, rows.size)
    for (const row of rows.values()) {
      row.writes ??= { ok: true, expected: 'Files, revision, queue, sessions and notes match the initial state',
        observed: 'All snapshots matched for' }
      row.writes.observed += ' ' + phase
    }
  }
  await page.evaluate(key => localStorage.removeItem(key), key)
  await page.reload()
  await page.waitForFunction(() => window.__opendevv?.ready)
  return [...rows.values()].map(row => ({ ...row, result: 'pass' }))
}
