import assert from 'node:assert/strict'
import test from 'node:test'
import { workspacesMethods } from '../packages/renderer/src/store/workspaces'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { localFromFileList, localIdFor, nativeProject, openLocalFolder } from '../packages/workspaces/src/sources'

test('browser handles are matched by entry, even after a same-name Recent entry disappears', async t => {
  const handle = { name: 'site', isSameEntry: async (other: unknown) => other === handle } as FileSystemDirectoryHandle
  const saved = new Map<string, unknown>([['handle:local:site~2', handle]])
  setKvBackend({ get: async key => saved.get(key), set: async () => {} })
  t.after(() => setKvBackend(null))
  const recent = [
    { kind: 'local', id: 'local:site', meta: { access: 'native' } },
    { kind: 'local', id: 'local:site~2', meta: { access: 'fs-access' } },
  ]
  assert.equal(await localIdFor(handle, recent), 'local:site~2')
  assert.equal(await localIdFor(handle, recent.slice(1)), 'local:site~2')
  const fresh = await localIdFor({ ...handle, isSameEntry: async () => false }, recent)
  assert.match(fresh, /^local:[0-9a-f-]{36}$/)
  assert.notEqual(fresh, await localIdFor(handle, []))
})

test('read-only imports with the same name cannot share transcripts or graph caches', async () => {
  const files = [{ webkitRelativePath: 'site/index.ts', size: 1 }]
  const left = await localFromFileList(files)
  const right = await localFromFileList(files)
  assert.equal(left.name, right.name)
  assert.notEqual(left.id, right.id)
  assert.equal(nativeProject(left), undefined)
})

test('native Recent verifies the selected folder before scanning and never serializes the grant', async t => {
  const left = 'native:' + '1'.repeat(64)
  const right = 'native:' + '2'.repeat(64)
  let project = left, grant = 'first/site', scans = 0
  const bridge = {
    pickFolder: async () => grant,
    projectId: async (token: string) => { assert.equal(token, grant); return project },
    scan: async (token: string) => { assert.equal(token, grant); scans++; return [] },
  }
  const previous = globalThis.window
  Object.assign(globalThis, { window: { opendevvNative: bridge } })
  t.after(() => { if (previous) globalThis.window = previous; else Reflect.deleteProperty(globalThis, 'window') })
  const messages: string[] = []
  const store: any = {
    ui: {}, workspaces: [], notify: (message: string) => messages.push(message),
    useWorkspace(ws: unknown) { this.ws = ws },
  }
  await workspacesMethods.openLocal.call(store)
  assert.equal(store.ws.id, left)
  assert.equal(store.ws.name, 'site')
  assert.equal(nativeProject(store.ws)?.root, grant)
  assert.ok(!JSON.stringify(store.ws).includes(grant))
  const rec = { id: left, ...store.ws.describe() }
  assert.deepEqual(rec.meta, { access: 'native' })
  assert.equal(nativeProject({ ...store.ws }), undefined)

  grant = 'second/site'
  project = right
  const other = await openLocalFolder()
  assert.equal(other.id, right)
  assert.equal(other.name, store.ws.name)
  await workspacesMethods.reconnectLocal.call(store, rec)
  assert.match(messages.pop()!, /different folder/)
  assert.equal(scans, 2)
  assert.equal(nativeProject(store.ws)?.root, 'first/site')
  await workspacesMethods.reconnectLocal.call(store, { ...rec, id: 'local:site' })
  assert.match(messages.pop()!, /verified folder/)
  assert.equal(scans, 2)

  grant = 'renewed/site'
  project = left
  await workspacesMethods.reconnectLocal.call(store, rec)
  assert.equal(scans, 3)
  assert.equal(store.ws.id, left)
  assert.equal(nativeProject(store.ws)?.root, grant)
})
