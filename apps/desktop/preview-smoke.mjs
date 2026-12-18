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
  // A page that links files the workspace does not have loads without them, and only the browser's own console said
  // so. buildPreview names each one for the agent's check (harness tools/previewReport.ts missingLines), and the page
  // no longer asks for them: each request was refused by the preview's policy, with an error in this console. Each
  // still fails with its error event, so the page's onerror fallback runs. The agent's type() no longer asks for focus
  // the browser refuses to a frame nobody clicked into, with an error too, and its key() then goes to that field.
  const refused = []
  const watch = message => { if (/Content Security Policy|focus-without-user-activation/.test(message.text())) refused.push(message.text()) }
  page.on('console', watch)
  const missing = await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const { PreviewHost, buildPreview } = window.OpenDevvPreviewTest
    const host = new PreviewHost(() => frame)
    const fell = name => `onerror="window.fell=(window.fell||[]).concat('${name}')"`
    const files = {
      'index.html': `<link rel="stylesheet" href="styles.css" ${fell('styles.css')}>` +
        `<h1>School</h1><img src="logo.png" alt="Logo" ${fell('logo.png')}><input id="name" aria-label="Name">` +
        `<script src="app.js" ${fell('app.js')}></script><script>window.order = (window.fell || []).slice()</script>` +
        `<script type="module" src="charts.js" ${fell('charts.js')}></script><script src="present.js"></script>`,
      'present.js': 'window.present = true',
    }
    try {
      const built = await buildPreview({
        list: () => Object.keys(files).map(path => ({ path })),
        has: path => Object.hasOwn(files, path),
        read: async path => files[path],
      })
      if (!(await host.load(built.html)).ok) throw new Error('The page with missing files failed to load.')
      const page = await host.evaluate(`
        window.__opendevv.type('#name', 'Ann')
        let key = ''
        addEventListener('keydown', e => { key = e.key + ' on ' + (e.target.id || e.target.tagName) }, { once: true })
        window.__opendevv.key('Enter')
        await window.__opendevv.wait(200)
        const img = document.querySelector('img')
        return { marked: document.querySelectorAll('[data-missing]').length, broken: img.complete && img.naturalWidth === 0, present: window.present, typed: document.querySelector('#name').value, key, fell: window.fell.slice().sort(), before: window.order.includes('app.js') }
      `)
      return { listed: built.missing.map(m => m.kind + ' ' + m.path), page: JSON.parse(page), console: host.logs.map(l => l.text) }
    } finally {
      host.dispose()
      frame.remove()
    }
  })
  page.off('console', watch)
  assert.deepEqual(missing, {
    listed: ['stylesheet styles.css', 'script app.js', 'script charts.js', 'image logo.png'],
    page: { marked: 4, broken: true, present: true, typed: 'Ann', key: 'Enter on name', fell: ['app.js', 'charts.js', 'logo.png', 'styles.css'], before: true },
    console: [],
  })
  assert.deepEqual(refused, [], 'The preview asked for a file the workspace does not have, or for focus it cannot take')
  // The frame has no allow-modals, so on its own the browser answers confirm() with false and prompt() with null and
  // tells nobody. The bridge answers the agent's scripts predictably and reports each dialog to the host, apart from the
  // console. A person's click in the same frame gets the browser's answer and a note, never the agent's answer.
  const opened = await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    frame.name = 'dialog-check'
    // Above the app, so a real click reaches it.
    frame.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:320px;z-index:2147483647;background:#fff'
    document.body.append(frame)
    const { PreviewHost, buildPreview } = window.OpenDevvPreviewTest
    const host = new PreviewHost(() => frame)
    window.dialogCheck = { host, frame }
    const files = {
      // The page's first script runs after the bridge: it sees the bridge's helpers and stand-ins, not the browser's.
      'index.html': '<html><head><script>window.seen = [typeof window.__opendevv, /native code/.test(String(window.confirm))]</script></head>' +
        '<body><button id="remove">Remove</button><output id="out"></output><script src="remove.js"></script></body></html>',
      'remove.js': "alert('Welcome'); document.getElementById('remove').onclick = () => { const name = prompt('Name?', 'Ann'); document.getElementById('out').textContent = [confirm('Remove ' + name + '?'), name, alert('Removed')].join('|') }",
    }
    const { html } = await buildPreview({
      list: () => Object.keys(files).map(path => ({ path })),
      has: path => Object.hasOwn(files, path),
      read: async path => files[path],
    })
    return (await host.load(html)).ok
  })
  assert.equal(opened, true, 'Dialog preview failed to load.')
  const remove = "window.__opendevv.click('#remove'); return window.__opendevv.text('#out')"
  const agent = await page.evaluate(async remove => {
    const { host } = window.dialogCheck
    const { dialogText } = window.OpenDevvPreviewTest
    const seen = await host.evaluate('return JSON.stringify(window.seen)')
    const answered = await host.evaluate(remove)
    const queued = await host.evaluate("window.__opendevv.answer('Bo', false); " + remove)
    return { seen, answered, queued, logged: host.dialogs.map(dialogText), console: host.logs.length }
  }, remove)
  assert.deepEqual(agent, {
    seen: '["object",false]', answered: 'true|Ann|', queued: 'false|Bo|',
    logged: [
      `alert("Welcome") (not during an agent's script)`,
      'prompt("Name?", "Ann") answered "Ann"', 'confirm("Remove Ann?") answered true', 'alert("Removed")',
      'prompt("Name?", "Ann") answered "Bo" (queued)', 'confirm("Remove Bo?") answered false (queued)', 'alert("Removed")',
    ],
    console: 0,
  })
  // A person clicks Remove in the same frame: a trusted click, which must never be confirmed for them.
  const frame = page.frame({ name: 'dialog-check' })
  await frame.locator('#remove').click()
  await frame.locator('#out').filter({ hasText: 'false||' }).waitFor()
  assert.equal(await frame.locator('#__opendevv-note').innerText(), 'This page said "Removed". Dialogs cannot open in the preview.')
  // The browser now counts the page as user-activated for a few seconds. A script the agent starts in that time is
  // still the agent's; a person's click while a script runs makes the script's later dialogs the person's.
  const afterClick = await page.evaluate(() => window.dialogCheck.host.evaluate("return confirm('Agent after a click?')"))
  await page.evaluate(() => {
    window.dialogCheck.waiting = window.dialogCheck.host.evaluate("await window.__opendevv.wait(1500); return confirm('Agent after a person?')")
  })
  await frame.locator('#remove').click()
  const duringClick = await page.evaluate(() => window.dialogCheck.waiting)
  const person = await page.evaluate(async () => {
    const { host, frame } = window.dialogCheck
    const { dialogText } = window.OpenDevvPreviewTest
    try {
      return host.dialogs.slice(-8).map(dialogText)
    } finally {
      host.dispose()
      frame.remove()
    }
  })
  assert.deepEqual([afterClick, duringClick], ['true', 'false'])
  const byPerson = `a person's click or key press`
  assert.deepEqual(person, [
    `prompt("Name?", "Ann") answered null (${byPerson}: the browser's answer)`,
    `confirm("Remove null?") answered false (${byPerson}: the browser's answer)`,
    `alert("Removed") (${byPerson})`,
    'confirm("Agent after a click?") answered true',
    `prompt("Name?", "Ann") answered null (${byPerson}: the browser's answer)`,
    `confirm("Remove null?") answered false (${byPerson}: the browser's answer)`,
    `alert("Removed") (${byPerson})`,
    `confirm("Agent after a person?") answered false (${byPerson}: the browser's answer)`,
  ])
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
