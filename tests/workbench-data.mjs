import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host) => {
  page.setDefaultTimeout(process.env.CI ? 30_000 : 6500)
  const [adjacent, target] = await page.evaluate(async () => {
    const s = window.__opendevv
    await s.ws.write('neighbor.js', 'keep')
    const adjacent = s.ws.id
    await s.newCloud('blank')
    s.goE('code')
    await s.ws.write('only.js', 'export')
    localStorage.setItem('opendevv.memory.' + s.ws.id, 'disposable')
    localStorage.setItem('opendevv.memory.' + adjacent, 'keep')
    // Capture bytes where both hosts hand the file to their download manager.
    window.archives = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download.endsWith('.zip')) return click.call(this)
      window.archives.push(fetch(this.href).then(async r => [...new Uint8Array(await r.arrayBuffer())]))
    }
    window.realRead = s.ws.read
    s.ws.read = async () => { throw new Error('Read permission expired') }
    return [adjacent, s.ws.id]
  })
  const record = id => page.evaluate(async id => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('opendevv-v0')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const read = key => new Promise((resolve, reject) => {
      const req = db.transaction('kv').objectStore('kv').get(key)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      return [await read('ws:' + id), await read('sessions:' + id), localStorage.getItem('opendevv.memory.' + id),
        (await read('workspaces')).some(w => w.id === id)]
    } finally { db.close() }
  }, id)
  const before = await record(adjacent)
  assert.equal(before[0].files['neighbor.js'], 'keep')
  const download = page.getByTitle('Download the workspace', { exact: true })
  await download.click()
  await page.getByText(/No ZIP was downloaded/).waitFor()
  assert.equal(await page.evaluate(() => window.archives.length), 0)
  await page.evaluate(() => { window.__opendevv.ws.read = window.realRead })
  await download.click()
  await page.waitForFunction(() => window.archives.length === 1)
  const bytes = await page.evaluate(() => window.archives[0])
  const zip = await JSZip.loadAsync(Uint8Array.from(bytes), { checkCRC32: true })
  assert.deepEqual(Object.keys(zip.files), ['Sandbox-2/index.html', 'Sandbox-2/only.js'])
  assert.equal(await zip.file('Sandbox-2/index.html').async('string'), (await record(target))[0].files['index.html'])
  assert.equal(await zip.file('Sandbox-2/only.js').async('string'), 'export')
  console.log(host, 'refused unreadable export, recovered both verified files')

  await page.evaluate(() => {
    const s = window.__opendevv
    s.eui.projectsOpen = true
    s.changed()
  })
  const original = await record(target)
  const button = name => page.getByRole('button', { name, exact: true })
  // Keep slow host-side assertions and IndexedDB reads outside the user's
  // four-second confirmation budget. Allow the queued UI render to run.
  await page.clock.install()
  const beginRemoval = async () => {
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000))
    await button('Remove from OpenDevv').click()
    await page.clock.runFor(100)
    await button('Click again to remove').waitFor()
  }
  const confirmRemoval = async () => {
    await button('Click again to remove').click()
    await page.clock.resume()
  }
  await beginRemoval()
  assert.deepEqual(await record(target), original)
  // Abort the final deletion after the other writes have been requested.
  // IndexedDB must roll them all back and the UI must still offer a retry.
  await page.evaluate(id => {
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key)
      if (key === 'ws:' + id) {
        IDBObjectStore.prototype.delete = remove
        this.transaction.abort()
      }
      return request
    }
  }, target)
  await confirmRemoval()
  await page.getByText(/Could not remove this project/).waitFor()
  assert.equal(await page.evaluate(() => window.__opendevv.ws.id), target)
  assert.deepEqual(await record(target), original)
  assert.deepEqual(await record(adjacent), before)
  await beginRemoval()
  await confirmRemoval()
  await page.waitForFunction(id => window.__opendevv.ws.id === id, adjacent)
  assert.deepEqual(await record(target), [undefined, undefined, null, false])
  assert.deepEqual(await record(adjacent), before)
  console.log(host, 'confirmed removal, neighbor files, sessions and memory unchanged')
})
