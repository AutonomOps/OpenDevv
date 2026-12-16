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
