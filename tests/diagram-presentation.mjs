import assert from 'node:assert/strict'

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
    async function show(escape = false) {
      await present.click()
      await exit.waitFor()
      const visible = await stage.locator(selector).count()
      assert.equal(visible, expected, tool + ' should present the complete diagram')
      if (desktop) {
        assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
        assert.deepEqual(await stage.boundingBox(), await page.evaluate(() =>
          ({ x: 0, y: 0, width: innerWidth, height: innerHeight })))
      }
      if (escape) await page.keyboard.press('Escape')
      else await exit.click()
      await exit.waitFor({ state: 'hidden' })
      assert.equal(await stage.count(), 0)
      if (desktop) assert.deepEqual(await layout(), inline)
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
    const message = await warning.innerText()
    await warning.getByRole('button', { name: 'Dismiss' }).click()
    const recovered = await show(desktop)
    const after = await storage()
    assert.deepEqual(after, before)
    results.push({ tool, expected, initial, message, recovered, unchanged: before.flat().length })
  }
  return results
}
