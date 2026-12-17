import assert from 'node:assert/strict'
import test from 'node:test'
import { selectedFiles } from '../packages/workspaces/src/selectedFiles'
import { localFromFileList, saveChangesToFolder } from '../packages/workspaces/src/sources'

// Different grants can refer to the same file, even when the browser returns
// distinct handle objects. Hold the swap stream to force the competing write.
function sharedNote() {
  const name = 'note.txt'
  const disk = {
    file: new File(['first'], name, { lastModified: 10 }),
    allowed: true, busy: false, requests: 0, aborts: 0, commits: 0,
    beforeClose: async () => {},
  }
  const grant = () => ({
    name, kind: 'file',
    queryPermission: async () => disk.allowed ? 'granted' : 'prompt',
    async requestPermission() { disk.requests++; disk.allowed = true; return 'granted' },
    async getFile() {
      if (!disk.allowed) throw new DOMException('Permission expired', 'NotAllowedError')
      return disk.file
    },
    async createWritable(options: { mode: string }) {
      assert.equal(options.mode, 'exclusive')
      if (disk.busy) throw new DOMException('Busy', 'NoModificationAllowedError')
      disk.busy = true
      let pending: string
      return {
        async write(text: string) { pending = text; await disk.beforeClose() },
        async close() {
          disk.file = new File([pending], name, { lastModified: 10 })
          disk.commits++
          disk.busy = false
        },
        async abort() { disk.aborts++; disk.busy = false },
      }
    },
  }) as unknown as FileSystemFileHandle
  return { disk, grant, name }
}

test('separate grants reject concurrent writers and require a retry against the new bytes', async () => {
  const { disk, grant, name } = sharedNote()
  const left = await selectedFiles([grant()])
  const right = await selectedFiles([grant()])
  await Promise.all([left.read(name), right.read(name)])
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  disk.beforeClose = async () => { held.resolve(); await release.promise }
  const writer = left.write(name, 'hello')
  await held.promise
  try {
    await assert.rejects(right.write(name, 'other'), { name: 'WriteConflictError' })
    assert.deepEqual(right.changes(), [])
    assert.equal(await disk.file.text(), 'first')
  } finally {
    release.resolve()
    await writer
  }
  // Same byte count and modification time, different content.
  assert.equal(await right.source.changedOnDisk(name), true)
  await assert.rejects(right.source.loadForExport(name), /File changed/)
  await assert.rejects(right.write(name, 'other'), { name: 'ConflictError', disk: 'hello' })
  assert.equal(await right.read(name), 'hello')
  assert.equal(disk.aborts, 1)
  await right.write(name, 'other')
  assert.equal(await disk.file.text(), 'other')
  assert.equal(disk.commits, 2)
})

test('lost permission during a write or restore leaves the original and requires explicit reconnect', async () => {
  const { disk, grant, name } = sharedNote()
  const ws = await selectedFiles([grant()])
  const events: string[] = []
  ws.on((event: { type: string }) => events.push(event.type))
  const before = ws.snapshot()
  await ws.read(name)
  disk.beforeClose = async () => { disk.allowed = false }
  await assert.rejects(ws.write(name, 'update'), { name: 'AccessLostError' })
  assert.equal(await disk.file.text(), 'first')
  assert.equal(disk.aborts, 1)
  assert.deepEqual(ws.changes(), [])
  assert.equal(await ws.source.ensureAccess(false), false)
  assert.equal(disk.requests, 0)
  assert.equal(await ws.source.ensureAccess(true), true)
  disk.beforeClose = async () => {}
  await ws.write(name, 'update')
  await assert.rejects(ws.write('sibling.txt', 'forbidden'), /Only the selected files/)
  disk.allowed = false
  assert.equal((await ws.restore(before)).skipped[0].path, name)
  assert.equal(await disk.file.text(), 'update')
  assert.equal(events.filter(event => event === 'access-lost').length, 2)
  assert.equal(await ws.source.ensureAccess(true), true)
  assert.deepEqual(await ws.restore(before), { skipped: [] })
  assert.equal(await disk.file.text(), 'first')
  assert.equal(disk.requests, 2)
})

test('a readable handle cannot publish an edit once its write grant expires', async () => {
  const { disk, grant, name } = sharedNote()
  const file = grant()
  // Read and write permissions can differ. Keep getFile and the writer
  // working so neither masks a missing permission check in the adapter.
  file.getFile = async () => disk.file
  const ws = await selectedFiles([file])
  await ws.read(name)
  const initial = ws.revision
  disk.allowed = false
  await assert.rejects(ws.write(name, 'early'), { name: 'AccessLostError' })
  assert.equal(disk.aborts, 0)
  assert.equal(disk.requests, 0)
  assert.equal(await ws.source.ensureAccess(true), true)
  disk.beforeClose = async () => { disk.allowed = false }
  await assert.rejects(ws.write(name, 'late'), { name: 'AccessLostError' })
  assert.equal(disk.aborts, 1)
  assert.equal(disk.commits, 0)
  assert.equal(disk.requests, 1)
  assert.equal(ws.revision, initial)
  assert.equal(await disk.file.text(), 'first')
  assert.deepEqual(ws.changes(), [])
  disk.beforeClose = async () => {}
  assert.equal(await ws.source.ensureAccess(true), true)
  await ws.write(name, 'recovered')
  assert.equal(await disk.file.text(), 'recovered')
})

test('saving a read-only import rechecks the destination before publishing its swap file', async t => {
  const { disk, grant, name } = sharedNote()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    showDirectoryPicker: async () => ({ name: 'project', getFileHandle: grant }),
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const ws = await localFromFileList([Object.assign(disk.file, { webkitRelativePath: 'project/' + name })])
  await ws.write(name, 'mine')
  const original = disk.file
  disk.beforeClose = async () => { disk.file = new File(['external'], name) }
  assert.deepEqual((await saveChangesToFolder(ws)).failed, [name])
  assert.equal(await disk.file.text(), 'external')
  assert.equal(disk.aborts, 1)
  disk.file = original
  disk.beforeClose = async () => {}
  assert.equal((await saveChangesToFolder(ws)).written, 1)
  assert.equal(await disk.file.text(), 'mine')

  // All variants decode to "first\nnext\n". The mixed pair also has the
  // same file size and modification time despite the different bytes.
  const file = (text: string) => new File([text], name, { lastModified: 10 })
  for (const [before, outside, edited] of [
    ['\uFEFFfirst\nnext\n', 'first\nnext\n', '\uFEFFmy edit\n'],
    ['first\r\nnext\r\n', 'first\nnext\n', 'my edit\r\n'],
    ['first\r\nnext\n', 'first\nnext\r\n', 'my edit\r\n'],
  ]) {
    const imported = await localFromFileList([Object.assign(file(before), { webkitRelativePath: 'project/' + name })])
    await imported.write(name, 'my edit\n')
    disk.file = file(outside)
    assert.deepEqual((await saveChangesToFolder(imported)).failed, [name + ' (changed on disk)'])
    disk.file = file(before)
    disk.beforeClose = async () => { disk.file = file(outside) }
    assert.deepEqual((await saveChangesToFolder(imported)).failed, [name])
    assert.deepEqual(await disk.file.arrayBuffer(), await file(outside).arrayBuffer())
    disk.file = file(before)
    disk.beforeClose = async () => {}
    assert.equal((await saveChangesToFolder(imported)).written, 1)
    assert.deepEqual(await disk.file.arrayBuffer(), await file(edited).arrayBuffer())
  }
  assert.equal(disk.aborts, 4)
  assert.equal(disk.commits, 4)

  const expired = await localFromFileList([Object.assign(file('original'), {
    webkitRelativePath: 'project/' + name,
    async arrayBuffer() { throw new DOMException('File changed', 'NotReadableError') },
  })])
  await expired.write(name, 'do not publish')
  disk.file = file('')
  assert.deepEqual((await saveChangesToFolder(expired)).failed, [name + ' (original could not be read)'])
  assert.equal(disk.file.size, 0)
  assert.equal(disk.commits, 4)
})
