import assert from 'node:assert/strict'

// Keep the browser's real fullscreen transition and the canvas resize listener
// in the test. A successful request alone could just enlarge a header icon.
export async function checkDiagramPresentation(page) {
  const base = new URL('/', page.url())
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
    async function show() {
      await present.click()
      await exit.waitFor()
      const visible = await page.evaluate(s => document.fullscreenElement?.querySelectorAll(s).length, selector)
      assert.equal(visible, expected, tool + ' should present the complete diagram')
      await exit.click()
      await page.waitForFunction(() => !document.fullscreenElement)
      return visible
    }
    const initial = await show()

    // Deny only the next request on this canvas. Restore the platform method
    // before attempting a second presentation in the same document.
    const canvas = page.locator('[data-presentation-canvas]')
    await canvas.evaluate(el => {
      el.requestFullscreen = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
    })
    const warning = page.getByRole('status').filter({ hasText: 'Full screen is unavailable' })
    try {
      await present.click()
      await warning.waitFor()
      assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
    } finally {
      await canvas.evaluate(el => { delete el.requestFullscreen })
    }
    const message = await warning.innerText()
    await warning.getByRole('button', { name: 'Dismiss' }).click()
    const recovered = await show()
    const after = await storage()
    assert.deepEqual(after, before)
    results.push({ tool, expected, initial, message, recovered, unchanged: before.flat().length })
  }
  return results
}
