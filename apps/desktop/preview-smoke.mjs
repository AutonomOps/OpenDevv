import { build } from 'esbuild'
import assert from 'node:assert/strict'
import path from 'node:path'

/** Exercise the real workspace preview over the app's own frame protocol. */
export async function verifyPreview(page) {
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
