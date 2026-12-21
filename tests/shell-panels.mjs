// Panel shell: the sidebar that folds into a rail, the explorer, the workbench and their keyboard contract.
// Pass web (the default) or desktop. The web run needs the server on 127.0.0.1:3001 (OPENDEVV_BASE points it at
// another build of the same app); the desktop run launches the Electron app, once per window, on fresh profiles.
import assert from 'node:assert/strict'
import { hostArg, hostPages } from './host.mjs'

const host = hostArg()
const pages = await hostPages(host)
const errors = []
const results = []
const record = (name, actual, expected) => {
  results.push(name)
  assert.deepEqual(actual, expected, name)
}

// Every request outside the app is refused and reported.
const guard = route => {
  const url = new URL(route.request().url())
  if (/^https?:$/.test(url.protocol) && url.origin !== pages.origin) {
    errors.push('Unexpected network request to ' + url.origin)
    return route.abort()
  }
  return route.continue()
}
const open = async (width, height) => {
  const page = await pages.open(width, height, {
    route: guard,
    setup: page => {
      // CI runners vary in speed: on a slow one, loading the app in a new page or after a reload can take over 9 s.
      page.setDefaultTimeout(process.env.CI ? 30_000 : 9000)
      page.on('pageerror', error => errors.push(error.message))
    },
  })
  await page.locator('[data-screen-label="OpenDevv app"]').waitFor()
  return page
}
const app = page => page.locator('[data-screen-label="OpenDevv app"]')
const nav = (page, name) => page.locator('nav button[aria-label="' + name + '"]').first()
const rail = page => app(page).getAttribute('data-rail')
const navWidth = page => page.locator('[data-screen-label="OpenDevv app"] > nav').evaluate(el => Math.round(el.getBoundingClientRect().width))
const settle = page => page.waitForTimeout(400)
// Reads an attribute once it reaches the expected value (or after 3s), since the view re-renders after input.
const attr = (loc, name, want) => loc.evaluate((el, [n, v]) => new Promise(done => {
  const t0 = Date.now()
  const tick = () => (el.getAttribute(n) === v || Date.now() - t0 > 3000 ? done(el.getAttribute(n)) : requestAnimationFrame(tick))
  tick()
}), [name, String(want)])
// Reads the nav width once it reaches the expected value (or after 3s), since the sidebar folds over a transition.
const navWidthAt = (page, want) => page.locator('[data-screen-label="OpenDevv app"] > nav').evaluate((el, w) => new Promise(done => {
  const t0 = Date.now()
  const width = () => Math.round(el.getBoundingClientRect().width)
  const tick = () => (width() === w || Date.now() - t0 > 3000 ? done(width()) : requestAnimationFrame(tick))
  tick()
}), want)
// Selection follows a re-render: wait for the selected tab to carry the expected name, then read it.
const selected = async (scope, name) => {
  await scope.locator('[role="tab"][aria-selected="true"]', { hasText: name }).waitFor().catch(() => {})
  return scope.locator('[role="tab"][aria-selected="true"]').textContent()
}
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

try {
  // Sidebar: groups, labels and one capsule under the current page.
  let page = await open(1440, 900)
  record('Sidebar is expanded on a wide window', [await rail(page), await navWidth(page)], ['sidebar', 232])
  record('The app root names the layout', await attr(app(page), 'data-layout', 'overlay'), 'overlay')
  const groups = await page.locator('nav [data-nav-group]').allTextContents()
  record('Navigation groups', groups.map(g => g.trim()), ['Build', 'Review', 'Library'])
  const cases = await page.locator('nav [data-nav-group]').evaluateAll(els => els.map(el => getComputedStyle(el).textTransform + ' ' + getComputedStyle(el).letterSpacing))
  record('Group labels read in sentence case', [...new Set(cases)], ['none normal'])
  for (const name of ['Home', 'AI Coding', 'Ask Code', 'CodeHawk AI', 'Experts Chat', 'CodeInsights AI', 'Skills', 'Memory', 'MCP', 'Extras', 'Settings']) {
    assert.equal(await nav(page, name).count(), 1, name + ' keeps its aria-label')
    assert.equal(await nav(page, name).getAttribute('title'), name, name + ' keeps its title')
  }
  record('Current page is marked once', await page.locator('nav [aria-current="page"]').count(), 1)
  record('New chat is in the sidebar', await page.locator('nav button[aria-label="New chat"]').count(), 1)

  // Roving focus: one tab stop, arrows move between destinations.
  await nav(page, 'Home').focus()
  await page.keyboard.press('ArrowDown')
  record('Arrow keys move along the navigation', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'AI Coding')
  await page.keyboard.press('End')
  record('End reaches Settings', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Settings')
  record('Only the current page is a tab stop', await page.locator('nav [data-nav-item][tabindex="0"]').count(), 1)

  // The rail folds while the AI Coding explorer is open and returns when it closes.
  await nav(page, 'AI Coding').click()
  const toggle = page.locator('header button[aria-label="Projects and sessions"]')
  record('Explorer toggle starts collapsed', await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  record('Explorer opens and the sidebar folds', [await attr(toggle, 'aria-expanded', 'true'), await rail(page), await navWidthAt(page, 68)], ['true', 'rail', 68])
  const tabs = page.locator('#opendevv-explorer [role="tab"]')
  record('Explorer tabs', await tabs.allTextContents(), ['Sessions', 'Files', 'Search'])
  await tabs.first().focus()
  await page.keyboard.press('ArrowRight')
  record('Explorer tabs follow the arrow keys', await selected(page.locator('#opendevv-explorer'), 'Files'), 'Files')
  await page.locator('#opendevv-explorer').getByText('index.html', { exact: true }).click()
  await page.locator('[aria-label="Workbench"] [role="tab"][aria-selected="true"]').getByText('Files').waitFor()
  record('A file from the explorer opens in the workbench', await page.locator('[aria-label="Open files"] button[title="index.html"]').count(), 1)
  await page.keyboard.press(mod + '+b')
  await settle(page)
  record('Cmd/Ctrl+B closes the explorer and the sidebar returns', [await toggle.getAttribute('aria-expanded'), await rail(page)], ['false', 'sidebar'])
  // Text fields keep the key, and a held key toggles once.
  await page.locator('textarea').first().focus()
  await page.keyboard.press(mod + '+b')
  await settle(page)
  record('Cmd/Ctrl+B leaves text fields alone', await toggle.getAttribute('aria-expanded'), 'false')
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.down(mod)
  await page.keyboard.down('b')
  await page.keyboard.down('b')
  await page.keyboard.up('b')
  await page.keyboard.up(mod)
  await settle(page)
  record('A held Cmd/Ctrl+B toggles the explorer once', await toggle.getAttribute('aria-expanded'), 'true')
  await page.keyboard.press(mod + '+b')
  await settle(page)

  // A manual pin overrides the automatic rail and survives a reload.
  await page.locator('[data-rail-toggle]').click()
  record('Collapse pins the rail', await attr(app(page), 'data-rail', 'rail'), 'rail')
  await page.reload()
  await app(page).waitFor()
  record('The pin persists', await rail(page), 'rail')
  await page.locator('[data-rail-toggle]').click()
  await pages.close(page)

  // Workbench: tabs, keyboard, splitter, closing and focus return.
  page = await open(1920, 1080)
  await nav(page, 'AI Coding').click()
  await page.locator('button[aria-label="Changes"]').first().click()
  const bench = page.locator('[aria-label="Workbench"]')
  await bench.getByText('Revert all').waitFor()
  record('Wide windows keep the workbench in flow', await bench.getAttribute('data-workbench'), 'split')
  record('The layout is split beside the in-flow workbench', await attr(app(page), 'data-layout', 'split'), 'split')
  const labels = await bench.locator('[role="tab"]').allTextContents()
  record('Workbench tabs', labels, ['Files', 'Changes', 'Terminal', 'Preview', 'Tests', 'Tools', 'Agents', 'Trace'])
  await bench.locator('[role="tab"][aria-selected="true"]').focus()
  await page.keyboard.press('ArrowRight')
  await bench.getByText('Append-only trace').waitFor()
  record('Arrow keys switch workbench tabs', await selected(bench, 'Terminal'), 'Terminal')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await bench.getByText('No checks have run yet').waitFor()
  const sep = bench.locator('[role="separator"]')
  const before = Number(await sep.getAttribute('aria-valuenow'))
  await sep.focus()
  await page.keyboard.press('ArrowLeft')
  record('The splitter widens the workbench from the keyboard', Number(await attr(sep, 'aria-valuenow', before + 16)), before + 16)
  // A release the splitter never sees (no pointer capture for an unknown pointer) ends the drag on the next move.
  await sep.evaluate(el => {
    const r = el.getBoundingClientRect()
    const at = (type, x, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 99, button: 0, buttons, clientX: x, clientY: r.top + 40 }))
    at('pointerdown', r.left + 4, 1)
    at('pointermove', r.left + 4, 0)
    at('pointermove', r.left - 60, 0)
  })
  await settle(page)
  record('A drag ends once no button is down', Number(await sep.getAttribute('aria-valuenow')), before + 16)
  await sep.dblclick()
  record('Double-click resets the width', Number(await attr(sep, 'aria-valuenow', before)), before)
  await bench.locator('[role="tab"][aria-selected="true"]').focus()
  await page.keyboard.press('Delete')
  await bench.getByRole('button', { name: 'Reopen a closed tab' }).click()
  await bench.locator('[role="menu"]').waitFor()
  record('The "+" menu lists the closed tab', await bench.locator('[role="menuitem"]').allTextContents(), ['Tests'])
  await bench.locator('[role="menuitem"]').focus()
  await page.keyboard.press('Escape')
  await bench.locator('[role="menu"]').waitFor({ state: 'detached' })
  record('Esc closes the "+" menu and focus returns to its button',
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Reopen a closed tab')
  await bench.getByRole('button', { name: 'Reopen a closed tab' }).click()
  await bench.locator('[role="menuitem"]').click()
  record('Reopening restores the tab', await selected(bench, 'Tests'), 'Tests')
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-selected') === 'true')
  // Home on the first tab stays there: the open tab is never toggled shut from the keyboard.
  await page.keyboard.press('Home')
  await selected(bench, 'Files')
  await page.keyboard.press('Home')
  await settle(page)
  record('Home on the first tab keeps the workbench open', [await bench.isVisible(), await selected(bench, 'Files')], [true, 'Files'])
  await page.keyboard.press('Escape')
  await bench.waitFor({ state: 'hidden' })
  record('Esc inside the workbench closes it and focus returns to the opener',
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Changes')
  await page.keyboard.press('Control+Backquote')
  await bench.getByText('Append-only trace').waitFor()
  record('Ctrl+` opens the terminal', await selected(bench, 'Terminal'), 'Terminal')
  await page.keyboard.press(mod + '+j')
  await bench.waitFor({ state: 'hidden' })
  await pages.close(page)

  // Very wide windows keep the explorer, the grid and the workbench side by side.
  page = await open(2560, 1440)
  await nav(page, 'AI Coding').click()
  await page.locator('header button[aria-label="Projects and sessions"]').click()
  await page.locator('button[aria-label="Files"]').first().click()
  await page.locator('[aria-label="Workbench"][data-workbench="split"]').waitFor()
  record('2560px: explorer and in-flow workbench without sideways scrolling',
    [await rail(page), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await attr(app(page), 'data-layout', 'split')],
    ['rail', true, 'split'])
  await pages.close(page)

  // The floating preview card. An agent's check sees the page at a desktop viewport, or at the phone width it asks for,
  // whatever size the person gave the card or with the card folded; the card keeps its size and shows the whole page
  // scaled down. In live runs the agents saw "264x100", the card's frame, so only the phone layout.
  page = await open(1440, 900)
  await nav(page, 'AI Coding').click()
  await page.locator('button:not([title])', { hasText: /^Preview$/ }).click()
  await page.waitForFunction(() => window.__opendevv.preview.html && document.querySelector('iframe[title="Preview"]').clientWidth > 100)
  const geometry = () => page.evaluate(() => {
    const frame = document.querySelector('iframe[title="Preview"]')
    const box = frame.parentElement
    const rect = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) }
    return {
      card: rect(frame.closest('div[style*="position: fixed"]')), box: rect(box), frame: rect(frame),
      client: [frame.clientWidth, frame.clientHeight], boxSize: [box.clientWidth, box.clientHeight],
      scrolls: box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight,
    }
  })
  const check = width => page.evaluate(async viewport => {
    const app = window.__opendevv
    const loaded = await app.previewHost.load(app.preview.html, undefined, app.ws.revision, viewport)
    return loaded.ok && JSON.parse(await app.previewHost.evaluate('return window.__opendevv.snapshot()', 5000, app.ws.revision)).viewport
  }, width === 390 ? { width: 390, height: 844 } : { width: 1280, height: 800 })
  const card = await geometry()
  record("The person's page fills the card's frame", [card.client, card.scrolls], [card.boxSize, false])
  record("An agent's check in a small card sees a desktop viewport", await check(1280), '1280x800')
  const shown = await geometry()
  const inside = shown.frame[0] >= shown.box[0] && shown.frame[1] >= shown.box[1] && shown.frame[2] <= shown.box[2] && shown.frame[3] <= shown.box[3]
  record('The card keeps its size and shows the whole page scaled to fit', [shown.card, shown.client, inside, shown.scrolls], [card.card, [1280, 800], true, false])
  await page.getByTitle('Minimize', { exact: true }).click()
  await page.waitForFunction(() => document.querySelector('iframe[title="Preview"]').parentElement.clientWidth <= 1)
  record("Folded, an agent's phone check sees a phone viewport", await check(390), '390x844')
  await page.evaluate(() => window.__opendevv.refreshPreview())
  await page.waitForFunction(() => window.__opendevv.previewHost.viewport === null)
  record("The live preview gives the frame back the card's size", (await geometry()).client[0] <= 1, true)
  await pages.close(page)

  // Panels over the page end at the layout's right edge (--edge-r on the app root), clear of the dock strip.
  page = await open(1440, 900)
  await nav(page, 'AI Coding').click()
  await page.getByTitle(/^Code graph:/).click()
  const overlay = page.locator('[data-screen-label="OpenDevv-Graph overlay"]')
  await overlay.waitFor()
  await overlay.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  record("The graph overlay ends at the layout's right edge", await overlay.evaluate(el => [
    getComputedStyle(el.closest('[data-screen-label="OpenDevv app"]')).getPropertyValue('--edge-r'),
    getComputedStyle(el).right, Math.round(innerWidth - el.getBoundingClientRect().right),
  ]), ['84px', '84px', 84])
  await pages.close(page)

  // The Agents tab draws one lane per agent of the latest request, a subagent's lane under the agent that started it.
  page = await open(1920, 1080)
  await nav(page, 'AI Coding').click()
  await page.waitForFunction(() => window.__opendevv?.session)
  await page.evaluate(() => {
    const st = window.__opendevv, s = st.session
    let n = 0
    const call = (agent, name, extra = {}) => ({ type: 'tool', id: 'b_lane' + ++n, toolId: 'l' + n, agent, parent: agent, name,
      input: { path: 'src/' + n + '.ts' }, state: 'done', output: '', ms: 30, at: Date.now(), ...extra })
    s.turns = [{ id: 't1', cpId: 'c1', text: 'Go', steps: {}, skills: [], memories: [], graph: [], status: 'done', strategy: 'solo', ms: 900, usage: { in: 0, out: 0, cost: 0 } }]
    s.blocks = [{ type: 'user', id: 'b_user', cpId: 'c1', text: 'Go', at: Date.now() },
      call('builder', 'read_file'), call('builder', 'subagent', { input: { name: 'Look up callers' } }),
      call('Subagent 1', 'grep', { parent: 'builder', via: 'b_lane2', input: { pattern: 'parseUser' } }),
      call('Subagent 1', 'read_file', { parent: 'builder', via: 'b_lane2', state: 'error' }),
      call('builder', 'run_command', { input: { command: 'npm test' } })]
    s.status = 'done'
    st.changed()
    st.openDock('harness')
  })
  const lanes = page.locator('[data-agent-lanes]')
  await lanes.waitFor()
  // A call's tool object is a 3D canvas, or on software WebGL (as on CI) the flat icon that replaces it. Both carry
  // data-obj, so the two checks below count either.
  record('The Agents tab shows a lane per agent, the subagent under its parent', await lanes.locator('[data-agent-lane]').evaluateAll(rows =>
    rows.map(r => [r.getAttribute('data-agent-lane'), r.style.paddingLeft, r.querySelectorAll('[data-obj]').length])),
  [['builder', '0px', 3], ['Subagent 1', '14px', 2]])
  record('Lanes draw calls as glossy tool objects', await lanes.locator('[data-agent-lane="builder"] [data-obj]').evaluateAll(cs =>
    cs.map(c => c.getAttribute('data-obj'))), ['t-read', 't-subagent', 't-shell'])
  await lanes.locator('[data-agent-call="b_lane4"]').click()
  record('Clicking a call opens its row in the transcript', await page.evaluate(() => window.__opendevv.ui.expanded.b_lane4), true)
  // keyed calls: once a lane folds older calls away, focus stays on the call it was on
  await page.evaluate(() => {
    const st = window.__opendevv
    for (let i = 1; i <= 22; i++) st.session.blocks.push({ type: 'tool', id: 'b_more' + i, toolId: 'm' + i, agent: 'builder', parent: 'builder',
      name: 'read_file', input: { path: 'src/m' + i + '.ts' }, state: 'done', output: '', ms: 30, at: Date.now() })
    st.changed()
  })
  const kept = lanes.locator('[data-agent-call="b_more10"]')
  await kept.focus()
  await page.evaluate(() => {
    const st = window.__opendevv
    st.session.blocks.push({ type: 'tool', id: 'b_more23', toolId: 'm23', agent: 'builder', parent: 'builder', name: 'grep',
      input: { pattern: 'x' }, state: 'done', output: '', ms: 30, at: Date.now() })
    st.changed()
  })
  await lanes.locator('[data-agent-call="b_more23"]').waitFor()
  record('Focus stays on its call as older calls fold away', await page.evaluate(() => document.activeElement.getAttribute('data-agent-call')), 'b_more10')
  // every line of text in the card keeps 4.5:1 contrast with what is behind it, in both themes
  const contrast = theme => page.evaluate(theme => {
    document.documentElement.setAttribute('data-theme', theme)
    const rgb = s => s.match(/[\d.]+/g).map(Number)
    const lum = c => [0, 1, 2].reduce((n, i) => {
      const x = c[i] / 255
      return n + [0.2126, 0.7152, 0.0722][i] * (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
    }, 0)
    const behind = el => {
      for (let e = el; e; e = e.parentElement) {
        const c = rgb(getComputedStyle(e).backgroundColor)
        if (c.length < 4 || c[3] > 0) return c
      }
      return [255, 255, 255]
    }
    const ratios = [...document.querySelectorAll('[data-agent-lanes] *')]
      .filter(el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
      .map(el => {
        const c = rgb(getComputedStyle(el).color)
        const b = behind(el)
        const a = c.length > 3 ? c[3] : 1
        const [l1, l2] = [lum([0, 1, 2].map(i => c[i] * a + b[i] * (1 - a))), lum(b)]
        return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100
      })
    return Math.min(...ratios)
  }, theme)
  const lowest = { light: await contrast('light'), dark: await contrast('dark') }
  record('Agent lane text keeps 4.5:1 contrast in both themes', [lowest.light >= 4.5, lowest.dark >= 4.5, lowest], [true, true, lowest])
  await pages.close(page)

  // Narrow windows: the rail is forced at 1080px and the strip below 800px keeps every destination.
  page = await open(1024, 768)
  record('Compact windows use the rail', [await rail(page), await page.locator('[data-rail-toggle]').count()], ['rail', 0])
  await nav(page, 'AI Coding').click()
  record('Compact windows lay the workbench over the page', await attr(app(page), 'data-layout', 'overlay'), 'overlay')
  await pages.close(page)

  // Shrinking into a compact window closes the explorer; opened there, it is a modal dialog that keeps focus.
  page = await open(1440, 900)
  await nav(page, 'AI Coding').click()
  const exToggle = page.locator('header button[aria-label="Projects and sessions"]')
  const explorer = page.locator('#opendevv-explorer')
  await exToggle.click()
  await explorer.waitFor()
  await page.setViewportSize({ width: 1024, height: 768 })
  await explorer.waitFor({ state: 'detached' })
  record('Crossing into a compact window closes the explorer', await exToggle.getAttribute('aria-expanded'), 'false')
  await exToggle.click()
  await explorer.waitFor()
  await page.waitForFunction(() => !!document.activeElement?.closest('#opendevv-explorer'))
  record('Over a compact window the explorer is a modal dialog', [await explorer.getAttribute('role'), await explorer.getAttribute('aria-modal')], ['dialog', 'true'])
  await explorer.locator('[role="separator"]').focus()
  await page.keyboard.press('Tab')
  record('Tab wraps inside the explorer', await page.evaluate(() => !!document.activeElement?.closest('#opendevv-explorer')), true)
  await page.keyboard.press('Escape')
  await explorer.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Projects and sessions').catch(() => {})
  record('Esc closes it and focus returns to the toggle', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Projects and sessions')
  await pages.close(page)
  page = await open(390, 760)
  record('Phones get the strip without group labels', [await rail(page), await page.locator('nav [data-nav-group]').first().isVisible()], ['strip', false])
  record('No sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await pages.close(page)
} finally {
  await pages.closeAll()
}
assert.deepEqual(errors, [])
console.log(`Shell panels (${host}): ${results.length} checks passed`)
