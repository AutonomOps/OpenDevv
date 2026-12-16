import { build } from 'esbuild'
import assert from 'node:assert/strict'
import path from 'node:path'

/** Verify the mounted panel on the initial render, before a reload can hide a missing navigation. */
async function verifyPreviewPane(page) {
  const snapshot = () => page.evaluate(() => {
    const { ws } = window.__opendevv
    return { revision: ws.revision, files: [...ws.snapshot()] }
  })
  const before = await snapshot()
  const panel = page.locator('iframe[title="Preview"]')
  const heading = panel.contentFrame().getByRole('heading', { name: 'Ready when you are', exact: true })
  const reload = page.getByTitle('Reload', { exact: true })
  const toggle = page.locator('button[aria-label="Preview"]')
  await page.getByTitle('AI Coding', { exact: true }).click()
  await toggle.click()
  await heading.waitFor({ timeout: 30_000 })
  const initial = await panel.getAttribute('src')
  assert.match(initial, /^preview\.html\?load=/)
  const normal = await heading.innerText()

  // Simulate the selected entry disappearing. With one HTML file left,
  // the entry picker is hidden and Reload is the only way to recover.
  await page.evaluate(() => { window.__opendevv.preview.entryPref = 'missing-preview.html' })
  await reload.click()
  const missing = page.getByText('File not found: missing-preview.html', { exact: true })
  await missing.waitFor()
  const unavailable = await missing.innerText()
  assert.equal(await panel.getAttribute('src'), 'about:blank')
  await reload.click()
  await heading.waitFor({ timeout: 30_000 })
  await missing.waitFor({ state: 'hidden' })
  assert.notEqual(await panel.getAttribute('src'), initial)
  const recovery = await heading.innerText()
  const after = await snapshot()
  assert.deepEqual(after, before)
  console.info(JSON.stringify({
    name: 'Preview pane recovery', normal, unavailable, recovery,
    files: after.files.length, unchanged: true, runtime: await page.evaluate(() => navigator.userAgent),
  }))
  await toggle.click()
  await page.getByTitle('Home', { exact: true }).click()
}

/** Exercise the real workspace preview over the app's own frame protocol. */
export async function verifyPreview(page) {
  await verifyPreviewPane(page)
  const { outputFiles } = await build({
    entryPoints: [path.resolve(import.meta.dirname, '../../packages/workspaces/src/preview.ts')],
    write: false, bundle: true, format: 'iife', globalName: 'OpenDevvPreviewTest',
  })
  await page.evaluate(outputFiles[0].text + '\nwindow.OpenDevvPreviewTest = OpenDevvPreviewTest;')
  const result = await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const { PreviewHost, buildPreview } = window.OpenDevvPreviewTest
    const host = new PreviewHost(() => frame)
    const files = {
      'index.html': '<button id="count">0</button><script src="action.js"></script>',
      'action.js': "document.getElementById('count').onclick = e => e.target.textContent = Number(e.target.textContent) + 1",
    }
    try {
      const { html } = await buildPreview({
        list: () => Object.keys(files).map(path => ({ path })),
        has: path => Object.hasOwn(files, path),
        read: async path => files[path],
      })
      const response = await host.load(html)
      if (!response.ok) throw new Error('Preview failed to load.')
      await host.evaluate("window.__opendevv.click('#count'); return true")
      // A second run of the same artifact must create a fresh document and
      // attach a new listener rather than retaining the previous counter.
      if (!(await host.load(html)).ok) throw new Error('Repeated preview failed to load.')
      const evidence = await host.evaluate(`
        window.__opendevv.click('#count')
        let isolated = false
        try { parent.document.title } catch { isolated = true }
        return { value: window.__opendevv.text('#count'), isolated, node: typeof require, native: typeof window.opendevvNative }
      `)
      return JSON.parse(evidence)
    } finally {
      host.dispose()
      frame.remove()
    }
  })
  assert.deepEqual(result, { value: '1', isolated: true, node: 'undefined', native: 'undefined' })
}

/** Run the same sample executor that backs the test and document tools. */
export async function verifyWorker(page) {
  const { outputFiles } = await build({
    entryPoints: [path.resolve(import.meta.dirname, '../../packages/extras/src/studio/plus2Tools.ts')],
    write: false, bundle: true, format: 'iife', globalName: 'SampleTools',
  })
  await page.evaluate(outputFiles[0].text + '\nwindow.sampleTools = SampleTools;')
  const result = await page.evaluate(async () => {
    const { runInWorker, syntaxCheck } = window.sampleTools
    const isolated = await runInWorker("console.log(typeof window, typeof require, typeof opendevvNative); return 42")
    const error = await runInWorker("throw new Error('example error')")
    const timeout = await runInWorker('while(true) {}', 350)
    return {
      isolated, error: error.error, stopped: timeout.error,
      valid: syntaxCheck('export const value = 1'), invalid: !!syntaxCheck('const a = ;'),
      frames: document.querySelectorAll('iframe[hidden][src^="/preview.html#"]').length,
    }
  })
  assert.equal(result.isolated.error, '', JSON.stringify(result.isolated))
  assert.deepEqual(result.isolated.logs, ['undefined undefined undefined', '→ 42'])
  assert.equal(result.error, 'example error')
  assert.match(result.stopped, /^Stopped after 0\.35 s/)
  assert.equal(result.valid, '')
  assert.ok(result.invalid)
  assert.equal(result.frames, 0)
}
