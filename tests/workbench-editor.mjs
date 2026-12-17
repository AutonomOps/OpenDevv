import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host) => {
  page.setDefaultTimeout(7000)
  const button = name => page.getByRole('button', { name, exact: true })
  const edit = page.getByLabel('Edit file contents')
  const file = 'draft.ts'
  const open = () => page.evaluate(async file => {
    const s = window.__opendevv
    s.goE('code')
    if (s.eui.dock !== 'files') s.openDock('files')
    await s.openFile(file)
  }, file)
  await page.evaluate(async file => {
    const s = window.__opendevv
    await s.ws.write(file, 'original')
    window.project = s.ws
  }, file)
  await open()
  await button('Edit').click()
  await edit.fill('saved')
  await button('Save').click()
  await edit.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(file => window.project.read(file), file), 'saved')
  console.log(host, 'saved')

  await button('Edit').click()
  await edit.fill('draft')
  // The editor must use the same source permission check as any live write.
  // A rejected request cannot discard the draft or touch the backing store.
  await page.evaluate(() => {
    const ws = window.project
    window.previousSource = ws.source
    window.attempts = 0
    ws.source = { ensureAccess: async () => false, save: async () => { window.attempts++ } }
  })
  await button('Save').click()
  await page.getByText(/Write access denied/).waitFor()
  assert.equal(await edit.inputValue(), 'draft')
  assert.equal(await page.evaluate(() => window.attempts), 0)
  await page.evaluate(async file => {
    const ws = window.project
    ws.source = window.previousSource
    await ws.write(file, 'outside')
  }, file)
  await button('Save').click()
  await page.getByLabel('Current file contents').waitFor()
  assert.equal(await page.getByLabel('Current file contents').textContent(), 'outside')
  assert.equal(await edit.inputValue(), 'draft')
  assert.ok(await button('Save').isDisabled())
  console.log(host, 'denied, conflict and draft retained')

  await page.evaluate(async file => {
    const s = window.__opendevv
    await s.newCloud('blank')
    await s.ws.write(file, 'untouched')
    window.other = s.ws
  }, file)
  await open()
  await button('Edit').waitFor()
  assert.equal(await edit.count(), 0)
  await page.evaluate(async () => {
    const s = window.__opendevv
    await s.openRecent(s.workspaces.find(w => w.id === window.project.id))
  })
  await open()
  assert.equal(await edit.inputValue(), 'draft')
  await edit.fill('outside + draft')
  await button('I’ve merged my changes').click()
  await button('Save').click()
  await edit.waitFor({ state: 'hidden' })
  const result = await page.evaluate(async file => {
    const s = window.__opendevv
    return [s.ws.id === window.project.id, await s.ws.read(file), await window.other.read(file)]
  }, file)
  assert.deepEqual(result, [true, 'outside + draft', 'untouched'])
  console.log(host, 'merged after reopening, adjacent sandbox unchanged')
})
