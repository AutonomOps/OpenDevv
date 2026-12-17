import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { workspacesMethods } from '../packages/renderer/src/store/workspaces'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { localFromHandle } from '../packages/workspaces/src/sources'

function folder(entry: number) {
  return {
    name: 'same-name',
    entry,
    async *entries() {},
    async isSameEntry(other: { entry: number }) { return entry === other.entry },
  }
}

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const id = 'local:aa'
  const handle = folder(1)
  const saved = new Map<string, unknown>([
    ['handle:' + id, handle],
    ['local:last', folder(1)], // IndexedDB returns a different object for the same entry
    ['handle:local:bb', folder(2)],
    ['sessions:' + id, ['private']],
  ])
  setKvBackend({
    async get(key) { return saved.get(key) },
    async set(key, value) { saved.set(key, value) },
    async del(key) { saved.delete(key) },
  })
  t.after(() => setKvBackend(null))
  const rec = { id, kind: 'local', name: 'same-name', meta: { access: 'fs-access' } }
  const store: any = {
    ui: {}, workspaces: [rec, { ...rec, id: 'local:bb' }], changed() {}, notify() {},
  }
  return { handle, saved, store, remove: () => workspacesMethods.removeWorkspace.call(store, id) }
}

test('removing a project deletes its whole graph cache with the project record', async t => {
  const { saved, store, remove } = setup(t)
  const log: string[] = []
  const own = ['graph:local:aa', 'graph:local:aa:0', 'graph:local:aa:9']
  for (const key of [...own, 'graph:local:bb', 'graph:local:bb:0']) saved.set(key, { v: 5 })
  setKvBackend({
    async get(key) { return saved.get(key) },
    async set(key, value) { log.push('set ' + key); saved.set(key, value) },
    async del(key) { log.push('del ' + key); saved.delete(key) },
  })
  await remove()
  await remove()
  // in the removal transaction itself, not only in the best-effort cleanup that follows it
  const listed = log.indexOf('set workspaces')
  for (const key of own) {
    const at = log.indexOf('del ' + key)
    assert.ok(at >= 0 && at < listed, key)
    assert.ok(!saved.has(key), key)
  }
  assert.ok(saved.has('graph:local:bb') && saved.has('graph:local:bb:0'))
  assert.deepEqual(store.workspaces.map((w: { id: string }) => w.id), ['local:bb'])
})

test('a failed removal cannot expire a later confirmation for the same project', async t => {
  const { store, saved, remove } = setup(t)
  setKvBackend({
    async get(key) { return saved.get(key) },
    async set() { throw new Error('Unexpected write') },
    async del() { throw new Error('Storage unavailable') },
  })
  await remove()
  t.mock.timers.tick(1000)
  await remove()
  assert.equal(store.ui.confirmRemove, null)
  await remove()
  t.mock.timers.tick(3999)
  assert.equal(store.ui.confirmRemove, 'local:aa')
  t.mock.timers.tick(1)
  assert.equal(store.ui.confirmRemove, null)
  assert.ok(saved.has('handle:local:aa'))
})

test('forgetting a folder clears its last-folder shortcut only after confirmation', async t => {
  const { saved, remove } = setup(t)
  await remove()
  assert.ok(saved.has('local:last'))
  assert.ok(saved.has('handle:local:aa'))
  await remove()
  assert.ok(!saved.has('local:last'))
  assert.ok(!saved.has('handle:local:aa'))
  assert.ok(!saved.has('sessions:local:aa'))
  assert.ok(saved.has('handle:local:bb'))
})

test('forgetting a folder preserves the last handle for a different folder with the same name', async t => {
  const { saved, remove } = setup(t)
  const other = folder(2)
  saved.set('local:last', other)
  await remove()
  await remove()
  assert.equal(saved.get('local:last'), other)
  assert.ok(!saved.has('handle:local:aa'))
})

test('a new selection during a delayed entry comparison remains the last folder', async t => {
  const { handle, saved, remove } = setup(t)
  const started = Promise.withResolvers<void>()
  const comparison = Promise.withResolvers<boolean>()
  handle.isSameEntry = async () => {
    started.resolve()
    return comparison.promise
  }
  await remove()
  const removal = remove()
  await started.promise
  const next = folder(2)
  const opening = localFromHandle(next)
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.notEqual(saved.get('local:last'), next)
  comparison.resolve(true)
  await Promise.all([opening, removal])
  assert.equal(saved.get('local:last'), next)
  assert.ok(!saved.has('handle:local:aa'))
})

test('an inaccessible comparison leaves unrelated access alone and releases the next writer', async t => {
  const { handle, saved, remove } = setup(t)
  const last = saved.get('local:last')
  handle.isSameEntry = async () => { throw new DOMException('Denied', 'SecurityError') }
  await remove()
  await remove()
  assert.equal(saved.get('local:last'), last)
  assert.ok(!saved.has('handle:local:aa'))
  const next = folder(3)
  await localFromHandle(next)
  assert.equal(saved.get('local:last'), next)
})
