import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { verifyPreview, verifyWorker } from '../apps/desktop/preview-smoke.mjs'

const base = 'http://127.0.0.1:3001/'
// Direct navigation must never give the isolated preview a second URL.
for (const [path, status] of [
  ['preview.html', 403], ['Preview.html', 403], ['%2Fpreview.html', 400],
  ['%5cpreview.html', 400], ['%ff', 400], ['.env', 400],
]) {
  const result = await fetch(base + path, { method: 'HEAD' })
  assert.equal(result.status, status, path)
}
const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(base).origin) {
      errors.push('Unexpected network request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })

  const open = async () => {
    const response = await page.goto(base)
    assert.ok(response.ok())
    assert.doesNotMatch(response.headers()['content-security-policy'], /'unsafe-eval'/)
    await page.waitForFunction(() => window.__opendevv?.ready)
    await page.evaluate(() => document.fonts.ready)
  }
  const nav = name => page.locator('[aria-label="' + name + '"]').first().click()
  const visible = label => page.getByText(label, { exact: typeof label === 'string' }).first().waitFor()
  const checkTyping = async store => {
    const field = page.locator('textarea:visible').first()
    const task = 'Fix sign-in. Preserve user preferences.'
    await field.click()
    // A batched fill skips the separate input events that expose lost keys.
    await field.pressSequentially(task)
    assert.equal(await field.inputValue(), task)
    assert.equal(await page.evaluate(key => window[key].composer, store), task)
    await field.press('Home')
    await field.pressSequentially('Please ')
    assert.equal(await field.inputValue(), 'Please ' + task)
    await field.clear()
    await field.blur()
  }
  // Denying access to the storage getter itself used to stop both bundles
  // before the workspace could mount. Keep this fault to a single navigation.
  await page.addInitScript(() => {
    if (window !== top || location.search !== '?site-data=denied') return
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        get() { throw new DOMException('Site data disabled', 'SecurityError') },
      })
    }
  })
  await page.goto(base + '?site-data=denied')
  await page.waitForFunction(() => window.__opendevv?.ready)
  await visible(/What should we build/)
  assert.deepEqual(await page.evaluate(async () => [
    await window.OpenDevvReady, !!window.opendevvNative, window.__opendevv.ws.list().length,
  ]), [false, false, 3])
  await open()
  assert.equal(await page.evaluate(() => localStorage.getItem('opendevv.local-mode')), null)
  assert.equal(await page.evaluate(() => typeof window.opendevvNative), 'undefined')
  await checkTyping('__opendevv')
  await verifyPreview(page)
  await verifyWorker(page)
  // A cold app can spend longer loading its frame than the entire sample
  // budget. Delay the real frame and keep the normal origin checks in place.
  let delayed = false
  await page.route('**/preview.html*', async route => {
    delayed = true
    await new Promise(resolve => setTimeout(resolve, 650))
    await route.fallback()
  }, { times: 1 })
  const cold = await page.evaluate(() => window.sampleTools.runInWorker('return 42', 350))
  assert.ok(delayed)
  assert.equal(cold.error, '')
  assert.deepEqual(cold.logs, ['→ 42'])
  await page.locator('[title="Switch workspace"]').first().click()
  await visible('Choose files')
  await visible('Choose folder')
  if (await page.evaluate(() => !!window.OpenDevvCompanion)) {
    await page.getByText('Pair local companion', { exact: true }).click()
    await page.getByLabel('One-time code from the terminal').waitFor()
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click()
    assert.equal(await page.evaluate(() => window.OpenDevvCompanion.connected), false)
  }
  await page.keyboard.press('Escape')
  await nav('AI Coding')
  await visible('Execution graph')
  await nav('Ask Code')
  // Indexing is on by default, so the repository indexes by itself and the opt-in button stays away.
  assert.equal(await page.getByText('Index this repository', { exact: true }).count(), 0)
  await visible(/3 files · \d+ symbols · \d+ relations/)
  // Quick Look: the latest result offers the views this conversation has not shown yet; older results keep no row.
  const quick = ['Graph at a glance', 'Subsystems by size', 'Key concepts (hubs)', 'Health scorecard']
  const explore = page.getByRole('group', { name: 'Explore more' })
  for (const [i, name] of quick.entries()) {
    // The first comes from the empty chat, the others from the row. The last two use the keyboard: Enter on a chip,
    // then Enter on the chip that focus moved to.
    const chip = (i ? explore : page).getByRole('button', { name, exact: true })
    if (i === 3) await page.keyboard.press('Enter')
    else if (i === 2) await chip.press('Enter')
    else await chip.click()
    const rest = quick.slice(i + 1)
    await page.waitForFunction(rest => {
      const rows = [...document.querySelectorAll('[role="group"][aria-label="Explore more"]')]
      const offered = rows.flatMap(row => [...row.querySelectorAll('button')].map(button => button.textContent))
      return rows.length === Math.min(rest.length, 1) && offered.join('|') === rest.join('|')
    }, rest)
    // The thread holds one message per pick, and the row ends the last one: the result just shown.
    if (rest.length) assert.ok(await explore.evaluate((row, count) => {
      let thread = row.parentElement
      while (thread && getComputedStyle(thread).overflowY !== 'auto') thread = thread.parentElement
      return !!thread && thread.children.length === count && thread.lastElementChild.contains(row) && !row.nextElementSibling
    }, i + 1), 'Explore more is not under the ' + name + ' result')
    // After a keyboard pick, focus moves to the first chip left in the row, or to the composer once none remain.
    if (i >= 2) await page.waitForFunction(next => {
      const focused = document.activeElement
      return next ? !!focused?.closest('[role="group"][aria-label="Explore more"]') && focused.textContent === next
        : focused?.getAttribute('aria-label') === 'Question'
    }, rest[0] || '')
  }
  await page.locator('[data-ask-chat]').getByRole('button', { name: 'New conversation' }).click()
  await page.getByRole('button', { name: quick[0], exact: true }).waitFor()
  const graphStyle = async style => {
    await page.getByRole('button', { name: 'Switch to the ' + style + ' graph' }).click()
    const canvas = page.locator('[data-ask-skin="' + style + '"] [data-graph-skin="' + style + '"] canvas')
    await canvas.waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('opendevv.graph.skin')), style)
    return canvas
  }
  const light = await graphStyle('light')
  await page.waitForFunction(() => {
    const graph = document.querySelector('[data-graph-skin="light"]')
    return graph && getComputedStyle(graph).backgroundColor === 'rgb(248, 250, 253)'
  })
  assert.ok(await light.evaluate(c => c.width >= c.clientWidth && c.height >= c.clientHeight))
  await page.getByRole('button', { name: 'More view options' }).click()
  const menu = page.getByRole('menu', { name: 'Graph view options' })
  assert.equal(await menu.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await graphStyle('glossy')
  await graphStyle('regular')
  await graphStyle('light')
  await nav('AI Coding')
  await page.getByTitle(/^Code graph:/).click()
  // The graph icon opens the glossy graph whatever the chosen style, which still applies to Ask Code and run lookups.
  await page.locator('[data-gx-skin="glossy"] [data-graph-skin="glossy"] canvas').waitFor()
  await page.getByRole('button', { name: 'Close the graph (Esc)' }).click()
  for (const [name, text] of [
    ['Skills', /skills your agents can pull in/], ['Memory', /remembers about My sandbox/],
    ['MCP', 'Give agents more tools'], ['Settings', /New design · OpenDevv/],
  ]) {
    await nav(name)
    await visible(text)
  }
  const styles = page.getByRole('radiogroup', { name: 'Graph style' })
  assert.equal(await styles.getByRole('radio', { name: 'Light' }).getAttribute('aria-checked'), 'true')
  await styles.getByRole('radio', { name: 'Regular' }).click()
  assert.equal(await page.evaluate(() => localStorage.getItem('opendevv.graph.skin')), 'regular')
  await nav('Home')
  await nav('Switch to dark theme')
  await page.reload()
  await page.locator('[aria-label="Switch to light theme"]').waitFor()
  await nav('Switch to light theme')
  const opener = page.getByTitle('Model and provider')
  await opener.click()
  await visible(/Bring your API key/)
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  await dialog.getByLabel('Close', { exact: true }).and(page.locator(':focus')).waitFor()
  await page.keyboard.press('Tab')
  assert.equal(await dialog.locator(':focus').count(), 1)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await opener.evaluate(el => document.activeElement === el))
  await mkdir('test-results/web', { recursive: true })
  const viewports = [[2560, 1440], [1440, 900], [1024, 900], [924, 540], [909, 540], [909, 525], [768, 900], [390, 760], [320, 760]]
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    const composer = page.locator('textarea:visible').first()
    await composer.click()
    await composer.fill('Create an accessible counter')
    await composer.scrollIntoViewIfNeeded()
    assert.equal(await composer.inputValue(), 'Create an accessible counter')
    const bounds = await composer.boundingBox()
    assert.ok(bounds && bounds.x >= 0 && bounds.width >= 200 && bounds.x + bounds.width <= width)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    const send = page.getByTitle('Send (Enter)')
    await send.click({ trial: true })
    await composer.clear()
    await composer.blur()
    await page.evaluate(() => document.querySelector('h2')?.scrollIntoView({ block: 'nearest' }))
    await page.screenshot({ path: 'test-results/web/home-' + width + 'x' + height + '.png', animations: 'disabled' })
    if (width >= 2560) {
      // The widest window keeps the labeled sidebar, and AI Coding lays the workbench out in flow.
      const root = page.locator('[data-screen-label="OpenDevv app"]')
      assert.deepEqual([await root.getAttribute('data-rail'), await root.getAttribute('data-layout')], ['sidebar', 'overlay'])
      await nav('AI Coding')
      await visible('Execution graph')
      await page.waitForFunction(() => document.querySelector('[data-screen-label="OpenDevv app"]').getAttribute('data-layout') === 'split')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      // the capsule is placed after paint: let it reach the current item before the screenshot
      await page.waitForFunction(() => {
        const bar = document.querySelector('[data-screen-label="OpenDevv app"] > nav')
        const on = bar.querySelector('[aria-current="page"]')
        return on && bar.style.getPropertyValue('--cap-y') === on.offsetTop + 'px'
      })
      await page.screenshot({ path: 'test-results/web/code-' + width + 'x' + height + '.png', animations: 'disabled' })
      await nav('Home')
      await visible(/What should we build/)
    }
    const rail = page.locator('[data-screen-label="OpenDevv app"] > nav')
    const launcher = page.getByRole('button', { name: 'Games', exact: true })
    if (width <= 1080) {
      const bar = await rail.boundingBox()
      const games = await launcher.boundingBox()
      assert.ok(bar && games)
      assert.ok(width <= 800 ? bar.x + bar.width <= games.x : bar.y + bar.height <= games.y,
        'The games launcher overlaps the navigation scrollport at ' + width + '×' + height)
      for (const name of ['Memory', 'MCP', 'Settings', 'Home']) {
        await rail.getByTitle(name, { exact: true }).click({ trial: true })
      }
    }
    if (width <= 390) {
      await nav('Ask Code')
      const graph = page.getByRole('region', { name: 'Repository graph' })
      await graph.scrollIntoViewIfNeeded()
      assert.ok((await graph.boundingBox()).width >= 260, 'Repository graph collapsed')
      await nav('Skills')
      await visible(/skills your agents can pull in/)
      const task = page.getByPlaceholder(/^Describe a task to see/)
      await task.click()
      const space = await task.evaluate(el => {
        const style = getComputedStyle(el)
        // The input uses border-box sizing. Measure its outer box once,
        // independent of the browser's internal text-editing viewport.
        return el.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)
      })
      assert.ok(space >= 115, 'Skills search has only ' + space + 'px for input at width ' + width)
      await nav('MCP')
      const server = page.getByPlaceholder('https://example.com/mcp')
      await server.click()
      const box = await server.boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width)
      await nav('Home')
      await visible(/What should we build/)
    }
  }
  const docs = await page.goto(base + 'docs?topic=agents')
  assert.ok(docs.ok())
  assert.equal(page.url(), base + 'docs/Docs.dc.html?topic=agents')
  await visible('Solo, Harness and Swarm')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.getByRole('link', { name: 'OpenDevv docs', exact: true }).click()
  await visible('How the harness works')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  // The classic rail stays fixed at 64px even on phones. Playwright can
  // scroll a clipped control into view, so check its position before clicking.
  const reachable = async (controls, count) => {
    assert.equal(await controls.count(), count)
    const hidden = await controls.evaluateAll(buttons => buttons.filter(button => {
      const rect = button.getBoundingClientRect()
      const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return rect.left < 0 || rect.right > innerWidth || rect.top < 0 || rect.bottom > innerHeight
        || !button.contains(target)
    }).map(button => button.title || button.innerText))
    assert.deepEqual(hidden, [], 'Clipped or covered controls at ' + page.viewportSize().width)
  }
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(base + 'OpenDevv-v0.dc.html')
    await page.waitForFunction(() => window.__opendevvV0?.ready)
    await page.locator('main textarea').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const docked = width === 1440
    if (docked) await checkTyping('__opendevvV0')
    await reachable(page.locator('main header button'), docked ? 3 : 4)
    await reachable(page.locator('main textarea + div button'), 8)
    const open = page.getByText('Workbench', { exact: true })
    if (!docked) await open.click()
    const tabs = page.locator('section > div > div:first-child button')
    await tabs.first().click({ trial: true })
    // The first tab can be clickable while the trailing tabs are still
    // outside the viewport. Wait for the panel itself before measuring.
    await page.waitForFunction(() => {
      const panel = document.querySelector('section > div > div:first-child button')?.closest('section')
      return panel && !panel.getAnimations().some(a => a.transitionProperty === 'transform')
    })
    await reachable(tabs, docked ? 5 : 6)
    await reachable(page.locator('section button[title="tablet"]').locator('..').locator('button'), 6)
    await tabs.filter({ hasText: 'Code' }).click()
    await page.waitForFunction(() => window.__opendevvV0.ui.tab === 'code')
    if (!docked) {
      await page.locator('section button[title="Close"]').click()
      await open.click({ trial: true })
      await page.getByTitle('Sessions', { exact: true }).click()
    }
    await page.locator('aside').waitFor()
    await reachable(page.locator('aside'), 1)
  }
  assert.deepEqual(errors, [])
  console.info('Chrome passed navigation, isolated previews and workers, graph indexing, settings and', viewports.length, 'viewport sizes.')
} finally {
  await browser.close()
}
