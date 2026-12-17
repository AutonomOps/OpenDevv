import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host) => {
  page.setDefaultTimeout(process.env.CI ? 30_000 : 7000)
  const button = name => page.getByRole('button', { name, exact: true })
  const edit = page.getByLabel('Edit file contents')
  const file = 'draft.ts'
  const open = () => page.evaluate(async file => {
    const s = window.__opendevv
    s.goE('code')
    if (s.eui.dock !== 'files') s.openDock('files')
    await s.openFile(file)
  }, file)
  const showChange = async text => {
    await page.evaluate(file => {
      const s = window.__opendevv
      s.goE('code')
      s.openDock('changes')
      s.openChange(file)
    }, file)
    await page.getByText(text, { exact: true }).waitFor()
  }
  await page.evaluate(async file => {
    const s = window.__opendevv
    await s.ws.write(file, 'prior')
    window.project = s.ws
  }, file)
  await showChange('prior')
  await open()
  await button('Edit').click()
  await edit.fill('')
  await edit.pressSequentially('saved')
  assert.equal(await edit.inputValue(), 'saved')
  // A staged put can still roll back. Abort only this sandbox's write,
  // leaving the actual IndexedDB read and transaction handlers in place.
  const before = await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key === 'ws:' + window.project.id) {
        IDBObjectStore.prototype.put = put
        this.transaction.abort()
      }
      return request
    }
    return window.project.revision
  })
  await button('Save').click()
  await page.getByText(/Storage transaction cancelled/).waitFor()
  assert.equal(await page.evaluate(file => window.project.read(file), file), 'prior')
  assert.equal(await page.evaluate(() => window.project.revision), before)
  assert.equal(await edit.inputValue(), 'saved')
  await button('Discard').click()
  await button('Confirm discard').waitFor()
  await button('Save').click()
  await edit.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(file => window.project.read(file), file), 'saved')
  await showChange('saved')
  assert.equal(await page.getByText('prior', { exact: true }).count(), 0)
  await open()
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

  await page.evaluate(file => window.__opendevv.ws.write(file, 'first\r\nlast\r\n'), file)
  await open()
  await button('Edit').click()
  await edit.fill('first\nsecond\nlast\n')
  await button('Save').click()
  await edit.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(file => window.__opendevv.ws.read(file), file), 'first\r\nsecond\r\nlast\r\n')
  console.log(host, 'aborted transaction, retry, equal-length diff and CRLF save')

  // Open the same revision twice, then change a different file through the
  // other workspace. A stale save must not replace that newer record.
  const reopen = () => page.evaluate(async () => {
    const s = window.__opendevv
    const target = s.workspaces.find(w => w.id === s.ws.id)
    await s.openRecent(s.workspaces.find(w => w.id === window.other.id))
    await s.openRecent(target)
  })
  await page.evaluate(() => { window.peer = window.__opendevv.ws })
  await reopen()
  await open()
  await button('Edit').click()
  await edit.fill('new draft')
  await page.evaluate(() => window.peer.write('neighbor.ts', 'changed elsewhere'))
  await button('Save').click()
  await page.getByText(/Sandbox changed/).waitFor()
  assert.equal(await edit.inputValue(), 'new draft')
  await reopen()
  await open()
  assert.equal(await edit.inputValue(), 'new draft')
  await button('Save').click()
  await edit.waitFor({ state: 'hidden' })
  await reopen()
  assert.deepEqual(await page.evaluate(file => {
    const { ws } = window.__opendevv
    return Promise.all([ws.read(file), ws.read('neighbor.ts')])
  }, file), ['new draft', 'changed elsewhere'])
  console.log(host, 'stale save rejected, draft recovered, neighboring file preserved')
})
