import test from 'node:test'
import assert from 'node:assert/strict'
import { AmplifyController } from '../packages/extras/src/amplify/controller.ts'
import { loadMemory, saveMemory, projectKey } from '../packages/extras/src/amplify/store.ts'
import { readFolder, rememberedFolder } from '../packages/extras/src/files.ts'
import { setKvBackend } from '../packages/workspaces/src/kv.ts'

class OfflineAmplify extends AmplifyController {
  async boot() {}
}

async function setup(t) {
  const memory = new Map()
  globalThis.localStorage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) }
  globalThis.window = {}
  t.after(() => { delete globalThis.localStorage; delete globalThis.window })
  const app = new OfflineAmplify(() => {}, { createRef: () => ({ current: null }) })
  const files = new Map([['one.js', 'one()'], ['two.js', 'two()']])
  const handle = {
    name: 'feature',
    permission: 'granted',
    async queryPermission() { return this.permission },
    async requestPermission({ mode }) { assert.equal(mode, 'read'); return this.permission },
    async *entries() {
      if (this.permission !== 'granted') throw new DOMException('Read denied', 'NotAllowedError')
      for (const [name, text] of files) yield [name, { kind: 'file', getFile: () => new File([text], name) }]
    },
  }
  app.proj.setProject(await readFolder(handle), false, false)
  app.proj.togglePin('one.js')
  app.plus.testCommand = 'npm test'
  app.plus.remember()
  const key = projectKey(app.proj.project)
  const stored = () => loadMemory(key)
  const change = (paths) => saveMemory(key, { ...stored(), selected: paths, pinned: paths })
  return { app, handle, files, stored, change }
}

test('Amplify restores commands and pins only for the same directory entry, even when names and files match', async t => {
  const { app, handle, stored } = await setup(t)
  const data = new Map([['xhandle:feature', handle]])
  setKvBackend({ get: async k => data.get(k), set: async (k, v) => { data.set(k, v) } })
  t.after(() => setKvBackend(null))
  assert.equal((await rememberedFolder(handle.name)).handle, handle)
  app.proj.setProject(await readFolder(handle), false)
  app.instructions = 'Private instructions'
  app.plus.criteria = 'Private acceptance checks'
  const initial = projectKey(app.proj.project)
  assert.doesNotMatch(initial, /feature|one\.js|two\.js/)
  saveMemory('folder:feature', { ...stored(), testCommand: 'obsolete' })
  const same = { ...handle, isSameEntry: async previous => previous === handle }
  const different = { ...handle, isSameEntry: async () => false }
  app.proj.setProject(await readFolder(different), false, false)
  assert.notEqual(projectKey(app.proj.project), initial)
  assert.deepEqual([...app.proj.selected], [])
  assert.deepEqual([...app.proj.pinned], [])
  assert.equal(app.plus.testCommand, '')
  assert.equal(app.instructions, '')
  assert.equal(app.plus.criteria, '')
  app.plus.testCommand = 'pnpm check'
  app.plus.remember()
  app.proj.setProject(await readFolder(same), false, false)
  assert.equal(projectKey(app.proj.project), initial)
  assert.deepEqual([...app.proj.pinned], ['one.js'])
  assert.equal(app.plus.testCommand, 'npm test')
  assert.equal(stored().testCommand, 'npm test')
  assert.equal(app.instructions, 'Private instructions')
  assert.equal(app.plus.criteria, 'Private acceptance checks')
  app.proj.setProject(await readFolder({ ...handle, name: 'another' }), false, false)
  assert.equal(app.plus.testCommand, '')
  assert.equal(app.instructions, '')
  const input = { kind: 'files', name: 'feature' }
  assert.equal(projectKey(input), projectKey(input))
  assert.notEqual(projectKey(input), projectKey({ ...input }))
})

test('Amplify defers selection writes across access loss and reconciles the latest saved files without losing instructions', async t => {
  const { app, handle, files, stored, change } = await setup(t)
  const before = stored()
  handle.permission = 'denied'
  await app.plus.checkAccess()
  assert.ok(app.plus.accessLost)
  app.instructions = 'Keep my unsent instructions'
  app.plus.criteria = 'Verify retry'
  app.plus.testCommand = 'npm run check'
  app.plus.remember()
  assert.deepEqual(stored(), before)
  change(['two.js'])
  files.set('one.js', 'ONE()')
  const saved = stored()
  await app.plus.reconnect()
  assert.ok(app.plus.accessLost)
  assert.equal(app.plus.folder.conflict, null)
  handle.permission = 'granted'
  await app.plus.checkAccess()
  assert.ok(app.plus.accessLost)
  await app.plus.reconnect()
  const review = app.plus.folder.conflict
  assert.equal(app.plus.accessLost, false)
  assert.ok(review.changes.some(l => l.includes('two.js')))
  assert.ok(review.changes.some(l => l.includes('one.js')))
  assert.match(app.prompt().text, /one\(\)/)
  app.plus.remember()
  assert.deepEqual(stored(), saved)
  app.plus.folder.resolve(review, false)
  app.plus.remember()
  assert.equal(app.plus.folder.conflict, null)
  assert.deepEqual([...app.proj.pinned], ['two.js'])
  assert.deepEqual([...app.proj.selected], ['two.js'])
  assert.match(app.prompt().text, /two\(\)/)
  assert.equal(app.instructions, 'Keep my unsent instructions')
  assert.equal(app.plus.criteria, 'Verify retry')
  assert.equal(app.plus.testCommand, 'npm run check')
  assert.deepEqual(stored(), saved)

  files.set('two.js', 'new()')
  await app.plus.reloadFolder()
  app.plus.folder.resolve(app.plus.folder.conflict, true)
  app.plus.remember()
  assert.match(app.prompt().text, /two\(\)/)
  assert.deepEqual(stored(), saved)
})

test('Amplify asks again if a saved selection changes during review and ignores the stale button', async t => {
  const { app, change, stored } = await setup(t)
  change(['two.js'])
  app.plus.testCommand = 'pnpm check'
  app.plus.remember()
  const first = app.plus.folder.conflict
  change([])
  const latest = stored()
  app.plus.folder.resolve(first, true)
  const second = app.plus.folder.conflict
  assert.ok(second && second !== first)
  assert.deepEqual(stored(), latest)
  app.plus.folder.resolve(first, false)
  assert.equal(app.plus.folder.conflict, second)
  app.plus.folder.resolve(second, true)
  app.plus.remember()
  assert.equal(app.plus.folder.conflict, null)
  assert.deepEqual(stored().selected, ['one.js'])
  assert.equal(stored().testCommand, 'pnpm check')
})

test('Amplify keeps selected files that disappeared until the user accepts the refresh', async t => {
  const { app, files, stored } = await setup(t)
  files.set('two.js', 'edited()')
  await app.plus.reloadFolder()
  assert.equal(app.plus.folder.conflict, null)
  assert.equal(app.proj.project.files[1].text, 'edited()')
  files.delete('one.js')
  await app.plus.reloadFolder()
  const review = app.plus.folder.conflict
  assert.ok(review.changes.some(l => l.includes('one.js')))
  app.plus.folder.resolve(review, true)
  assert.match(app.prompt().text, /one\(\)/)
  assert.deepEqual(stored().selected, ['one.js'])
  await app.plus.reloadFolder()
  app.plus.folder.resolve(app.plus.folder.conflict, false)
  app.plus.remember()
  assert.deepEqual(stored().selected, [])
  assert.deepEqual(stored().pinned, [])
  assert.doesNotMatch(app.prompt().text, /one\(\)/)
})

test('Amplify ignores late folder reads and permission checks after a same-named project replaces the draft', async t => {
  const { app, handle } = await setup(t)
  const replacement = { ...app.proj.project, files: [] }
  const permission = Promise.withResolvers()
  handle.queryPermission = () => permission.promise
  const check = app.plus.checkAccess()
  const pending = await app.proj.prepareReload()
  const read = app.plus.reloadFolder()
  app.proj.setProject(replacement, false, false)
  permission.resolve('denied')
  await Promise.all([check, read])
  assert.throws(() => pending.apply(), /project changed/)
  assert.equal(app.proj.project, replacement)
  assert.equal(app.plus.accessLost, false)
  assert.equal(app.plus.folder.busy, false)
  assert.equal(app.plus.folder.conflict, null)
})
