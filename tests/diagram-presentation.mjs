import assert from 'node:assert/strict'

// Traverse both ends of the real keyboard order. SVG graph nodes appear
// before the toolbar, while dependency filters and cards have no toolbar.
async function checkFocusCycle(page, stage, start) {
  const controls = stage.locator('button:visible:enabled, [data-node][tabindex="0"]:visible')
  const count = await controls.count()
  assert.ok(count > 0)
  const focused = () => controls.evaluateAll(items => items.indexOf(document.activeElement))
  assert.ok(await start.evaluate(el => el === document.activeElement))
  const first = await focused()
  assert.ok(first >= 0)
  for (const direction of [1, -1]) {
    for (let step = 1; step <= count; step++) {
      await page.keyboard.press(direction === 1 ? 'Tab' : 'Shift+Tab')
      assert.equal(await focused(), (first + direction * step + count) % count)
    }
  }
}

// Keep the browser's real fullscreen transition and the canvas resize listener
// in the test. A successful request alone could just enlarge a header icon.
export async function checkDiagramPresentation(page) {
  const base = new URL('/', page.url())
  const desktop = base.protocol === 'app:'
  const presentation = desktop ? '[data-presentation-canvas]:popover-open' : '[data-presentation-canvas]:fullscreen'
  const method = desktop ? 'showPopover' : 'requestFullscreen'
  const results = []
  const storage = () => page.evaluate(() => [localStorage, sessionStorage].map(store =>
    Object.keys(store).sort().map(key => [key, store.getItem(key)])))
  for (const [tool, selector] of [
    ['CodeViz AI', '[data-node]'],
    ['Flow IQ', 'svg[id^="opendevv-mmd-"] .node'],
  ]) {
    await page.goto(new URL('Extras - ' + tool + '.dc.html', base).href)
    const nodes = page.locator(selector)
    await nodes.first().waitFor()
    if (tool === 'Flow IQ') await page.getByText('Notes, sharing and templates', { exact: true }).click()
    const present = page.getByRole('button', { name: 'Present', exact: true })
    const exit = page.getByRole('button', { name: 'Exit full screen', exact: true })
    const expected = await nodes.count()
    const before = await storage()
    const canvas = page.locator('[data-presentation-canvas]')
    const stage = page.locator(presentation)
    const layout = () => canvas.evaluate(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight])
    const inline = await layout()
    async function checkRestored() {
      // Closing hides the popover before its asynchronous toggle event
      // restores inline layout, listeners and the opener's focus.
      await page.locator('[data-presentation-canvas][popover]').waitFor({ state: 'detached' })
      assert.equal(await canvas.getAttribute('tabindex'), null)
      assert.equal(await canvas.getAttribute('popover'), null)
      assert.ok(await present.evaluate(el => el === document.activeElement))
      await page.keyboard.press('Tab')
      assert.ok(await page.getByRole('button', { name: 'Print', exact: true }).evaluate(el => el === document.activeElement))
      await page.keyboard.press('Shift+Tab')
      assert.ok(await present.evaluate(el => el === document.activeElement))
    }
    async function show(escape = false) {
      await present.click()
      await exit.waitFor()
      const visible = await stage.locator(selector).count()
      assert.equal(visible, expected, tool + ' should present the complete diagram')
      if (desktop) {
        assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
        assert.deepEqual(await stage.boundingBox(), await page.evaluate(() =>
          ({ x: 0, y: 0, width: innerWidth, height: innerHeight })))
        await checkFocusCycle(page, stage, exit)
        if (escape && tool === 'CodeViz AI') {
          const hidden = nodes.first()
          const zoom = stage.getByRole('button', { name: 'Zoom in' })
          await hidden.evaluate(el => { el.style.display = 'none' })
          await zoom.evaluate(el => { el.disabled = true })
          try {
            await checkFocusCycle(page, stage, exit)
          } finally {
            await hidden.evaluate(el => { el.style.removeProperty('display') })
            await zoom.evaluate(el => { el.disabled = false })
          }
        }
      }
      if (escape) await page.keyboard.press('Escape')
      else await exit.click()
      await exit.waitFor({ state: 'hidden' })
      assert.equal(await stage.count(), 0)
      if (desktop) {
        await checkRestored()
        assert.deepEqual(await layout(), inline)
      }
      return visible
    }
    const initial = await show()

    // Deny only the next request on this canvas. Restore the platform method
    // before attempting a second presentation in the same document.
    await canvas.evaluate((el, key) => {
      const denied = new DOMException('Denied', 'NotAllowedError')
      el[key] = key === 'requestFullscreen' ? () => Promise.reject(denied) : () => { throw denied }
    }, method)
    const warning = page.getByRole('status').filter({ hasText: 'Full screen is unavailable' })
    try {
      await present.click()
      await warning.waitFor()
      assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
      assert.equal(await stage.count(), 0)
    } finally {
      await canvas.evaluate((el, key) => { delete el[key] }, method)
    }
    if (desktop) await checkRestored()
    const message = await warning.innerText()
    await warning.getByRole('button', { name: 'Dismiss' }).click()
    const recovered = await show(desktop)
    const after = await storage()
    assert.deepEqual(after, before)
    if (desktop && tool === 'CodeViz AI') {
      // Switching tabs intentionally saves a view preference. Check presentation
      // against the new baseline once the dependency list is selected.
      await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'Dependencies' }).click()
      const dependencies = await storage()
      await present.click()
      await stage.waitFor()
      await checkFocusCycle(page, stage, stage.getByRole('button').first())
      const unused = stage.getByRole('button', { name: /^unused ·/ })
      await unused.click()
      await checkFocusCycle(page, stage, unused)
      await page.keyboard.press('Escape')
      await checkRestored()
      assert.deepEqual(await storage(), dependencies)
    }
    results.push({ tool, expected, initial, message, recovered, unchanged: before.flat().length })
  }
  return results
}
