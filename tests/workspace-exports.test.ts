import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import JSZip from 'jszip'
import { filesMethods } from '../packages/renderer/src/store/files'
import type { Store } from '../packages/renderer/src/store/Store'
import { toPatch } from '../packages/workspaces/src/diff'
import { nativeSource } from '../packages/workspaces/src/localfs'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { localFromFileList, localFromHandle, openNativeFolder } from '../packages/workspaces/src/sources'
import { MAX_FILE } from '../packages/workspaces/src/paths'
import { exportZip, zip } from '../packages/workspaces/src/zip'

type Change = { path: string; oldPath?: string; before: string | null; after: string | null }

// Check the actual consumer, including its interpretation of path names,
// hunk offsets, /dev/null and missing line terminators.
async function roundTrip(changes: Change[], patch = toPatch(changes)) {
  const dir = await mkdtemp(join(tmpdir(), 'opendevv-patch-'))
  try {
    const verify = async (side: 'before' | 'after') => {
      for (const entry of changes) {
        const oldPath = entry.oldPath ?? entry.path
        const path = join(dir, side === 'before' ? oldPath : entry.path)
        if (entry.oldPath) assert.equal(existsSync(join(dir, side === 'before' ? entry.path : oldPath)), false)
        if (entry[side] == null) assert.equal(existsSync(path), false, entry.path)
        else assert.equal(await readFile(path, 'utf8'), entry[side], entry.path)
      }
    }
    for (const { path, oldPath, before } of changes) {
      if (before === null) continue
      await mkdir(dirname(join(dir, oldPath ?? path)), { recursive: true })
      await writeFile(join(dir, oldPath ?? path), before)
    }
    const apply = (...args: string[]) => execFileSync('git', ['apply', ...args, '-'], {
      cwd: dir, input: patch, stdio: 'pipe',
    })
    apply('--check')
    await verify('before')
    apply()
    await verify('after')
    apply('--reverse')
    await verify('before')
    return patch
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('a workspace patch applies and reverses additions, deletions and paths with spaces', async () => {
  await roundTrip([
    { path: 'source file.js', before: 'hello\n', after: 'hello world\n' },
    { path: 'new folder/new file.txt', before: null, after: 'first\nlast' },
    { path: 'old note.md', before: 'obsolete', after: null },
    { path: 'empty added', before: null, after: '' },
    { path: 'empty deleted', before: '', after: null },
  ])
})

test('patches preserve final newline changes and empty content byte for byte', async () => {
  await roundTrip([
    { path: 'gains.txt', before: 'plain', after: 'plain\n' },
    { path: 'loses.txt', before: 'plain\n', after: 'plain' },
    { path: 'cleared.txt', before: 'one\ntwo\n', after: '' },
    { path: 'filled.txt', before: '', after: 'payload' },
    { path: 'unterminated.txt', before: 'one\ntwo', after: 'changed\ntwo' },
  ])
})

test('patch offsets account for inserted lines before a distant hunk', async () => {
  const middle = Array.from({ length: 32 }, (_, i) => 'row ' + i).join('\n')
  const patch = await roundTrip([{
    path: 'routines.js',
    before: 'first\n' + middle + '\nend\n',
    after: 'intro\ninserted\nfirst\n' + middle + '\nchanged\n',
  }])
  assert.equal(patch.match(/^@@ -/gm)?.length, 2)
})

test('File Compare keeps both names for pure moves and moves with edits', async () => {
  await roundTrip([
    { oldPath: 'lib/a b.ts', path: 'lib/new name.ts', before: 'same\n', after: 'same\n' },
    { oldPath: 'lib/b.ts', path: 'lib/c.ts', before: 'old\r\n', after: 'new\r\n' },
  ])
  assert.equal(toPatch([{ path: 'same', before: 'x', after: 'x' }]), '')
})

test('an unreadable file stops ZIP export before any download and a retry includes every file', async t => {
  const files = new Map([['README.md', 'read me\n'], ['src/café.ts', 'export const message = "☀"\n'], ['empty', '']])
  let unavailable = true
  const ws = {
    name: 'Zip test',
    list: () => [...files.keys()].map(path => ({ path })),
    async read(path: string) {
      if (unavailable && path === 'src/café.ts') throw new Error('File unavailable')
      return files.get(path)
    },
  }
  await assert.rejects(exportZip(ws), /café\.ts/)
  const messages: string[] = []
  const store = { ws, notify(message: string) { messages.push(message) } } as unknown as Store
  const create = t.mock.method(URL, 'createObjectURL')
  await filesMethods.exportZip.call(store)
  assert.equal(create.mock.callCount(), 0)
  assert.equal(messages.length, 1)
  assert.match(messages[0], /café\.ts/)
  unavailable = false
  const archive = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
  assert.deepEqual(Object.keys(archive.files).sort(), [...files.keys()].map(path => 'Zip-test/' + path).sort())
  for (const [path, content] of files) assert.equal(await archive.file('Zip-test/' + path)!.async('string'), content)
})

test('ZIP export refuses mixed revisions, unsafe paths and overflowing fields', async () => {
  const ws = {
    name: 'a', revision: 'before', list: () => [{ path: 'source.ts' }],
    async read() { this.revision = 'after'; return 'changed' },
  }
  await assert.rejects(exportZip(ws), /Workspace changed/)
  await assert.rejects(exportZip({ ...ws, list: () => [{ path: '../outside' }] }), /Invalid archive path/)
  await assert.rejects(exportZip({ ...ws, list: () => [{ path: 'large', size: 2 ** 32 }] }), /ZIP format limits/)
  assert.throws(() => zip(new Array(65536)), /Too many files/)
  assert.throws(() => zip([{ path: 'ö'.repeat(32768), content: '' }]), /ZIP format limits/)
})

test('switching projects while a ZIP is being read suppresses both the file and the toast', async t => {
  const messages: string[] = []
  const create = t.mock.method(URL, 'createObjectURL')
  const store = {
    ws: { name: 'First', list: () => [{ path: 'one' }], read: async () => 'first' },
    notify(message: string) { messages.push(message) },
  } as unknown as Store
  const pending = filesMethods.exportZip.call(store)
  store.ws = { ...store.ws, name: 'Second' } as Store['ws']
  await pending
  assert.deepEqual(messages, [])
  assert.equal(create.mock.callCount(), 0)
})

function imported(name: string, bytes: string | Uint8Array) {
  return Object.assign(new File([bytes], name), { webkitRelativePath: 'project/' + name })
}

test('workspace patch download applies to the original BOM and line endings and reverses exactly', async t => {
  const changes = [
    { path: 'win.txt', before: 'first\r\nsecond\r\n', after: 'first\r\nchanged\r\n' },
    { path: 'bom.txt', before: '\uFEFFone\n', after: '\uFEFFtwo' },
    { path: 'both.txt', before: '\uFEFFone\r\ntwo\r\n', after: null },
    { path: 'mixed.txt', before: 'a\r\nb\nc\r\n', after: 'a\r\nb\r\nd\r\n' },
  ]
  const ws = await localFromFileList(changes.map(change => imported(change.path, change.before)))
  for (const { path, after } of changes) {
    if (after === null) await ws.remove(path)
    else await ws.write(path, after.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const anchor = { click: t.mock.fn(), remove() {} }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => anchor, body: { appendChild() {} },
  } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const create = t.mock.method(URL, 'createObjectURL')
  const store = { ws, notify: assert.fail } as unknown as Store
  filesMethods.exportPatch.call(store)
  assert.equal(anchor.click.mock.callCount(), 1)
  const blob = create.mock.calls[0].arguments[0] as Blob
  t.mock.timers.tick(1500)
  await roundTrip(changes, await blob.text())
  assert.equal(await ws.read('win.txt'), 'first\nchanged\n')
})

test('ZIP preserves untouched bytes and edited text without priming oversized files for the model', async () => {
  const oversized = 'A'.repeat(MAX_FILE + 1)
  const latin = Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x0a])
  const win = '\uFEFFone\r\ntwo\r\n'
  const mixed = 'a\r\nb\nc\r\n'
  const unusual = '\uFEFF\uFEFFheader\r\r\nnext\r\n'
  const ws = await localFromFileList([
    imported('large.lock', oversized), imported('latin.txt', latin),
    imported('edited.txt', win), imported('original.txt', mixed), imported('unusual.txt', unusual),
  ])
  await assert.rejects(ws.read('large.lock'), /too large/)
  await ws.read('latin.txt')
  await ws.read('original.txt')
  await ws.read('unusual.txt')
  await ws.write('edited.txt', 'changed\n')
  const archive = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
  const bytes = (path: string) => archive.file('project/' + path)!.async('uint8array')
  assert.deepEqual(await bytes('latin.txt'), latin)
  assert.deepEqual(await bytes('edited.txt'), new TextEncoder().encode('\uFEFFchanged\r\n'))
  assert.deepEqual(await bytes('original.txt'), new TextEncoder().encode(mixed))
  assert.deepEqual(await bytes('unusual.txt'), new TextEncoder().encode(unusual))
  assert.deepEqual(await bytes('large.lock'), new TextEncoder().encode(oversized))
  assert.equal(ws.base.has('large.lock'), false)
  await assert.rejects(ws.read('large.lock'), /too large/)
  assert.deepEqual(ws.changes().map(change => change.path), ['edited.txt'])
})

test('ZIP uses the advanced baseline after an import is saved to a folder', async () => {
  const ws = await localFromFileList([imported('win.txt', '\uFEFForiginal\r\n')])
  await ws.write('win.txt', 'saved\n')
  await ws.write('new.txt', 'also saved')
  await ws.commitBaseline()
  assert.deepEqual(ws.changes(), [])
  const archive = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
  assert.deepEqual(await archive.file('project/win.txt')!.async('uint8array'), new TextEncoder().encode('\uFEFFsaved\r\n'))
  assert.equal(await archive.file('project/new.txt')!.async('string'), 'also saved')
})

test('a live deletion keeps its original format in the patch after disk metadata is dropped', async () => {
  const before = '\uFEFFfirst\r\nlast\r\n'
  const file = new File([before], 'gone.txt')
  const handle = { kind: 'file', getFile: async () => file }
  let removed = ''
  const ws = await localFromHandle({
    name: 'live', async *entries() { yield ['gone.txt', handle] }, getFileHandle: async () => handle,
    removeEntry: async (name: string) => { removed = name },
  }, { remember: false })
  await ws.remove('gone.txt')
  assert.equal(removed, 'gone.txt')
  assert.equal(ws.source.formatOf('gone.txt'), null)
  await roundTrip([{ path: 'gone.txt', before, after: null }], toPatch(ws.patchChanges()))
})

// The two sources use different conflict checks. Exercise both with the same
// bytes and make a failed read distinguishable from a successful deletion.
async function liveNote(kind: 'browser' | 'native', content: BlobPart) {
  const name = 'note.txt'
  const disk = {
    note: new File([content], name) as File | null,
    denied: false,
    deletes: 0,
    async read() {
      if (disk.denied) throw new Error('Read denied')
      if (!disk.note) throw new DOMException('Missing', 'NotFoundError')
      return disk.note
    },
    async remove() { disk.deletes++; disk.note = null },
  }
  if (kind === 'native') {
    const source = nativeSource({
      scan: async () => [{ path: name, size: disk.note!.size }],
      readFile: async () => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await (await disk.read()).arrayBuffer()),
      deleteFile: disk.remove,
      writeFile: async (_root, _path, text) => { disk.note = new File([text], name) },
    }, 'live')
    const ws = new Workspace({ kind: 'local', name: 'live', source })
    await ws.scan()
    return { ws, disk }
  }
  const handle = {
    kind: 'file', getFile: disk.read,
    async createWritable() {
      let pending = ''
      return {
        async write(text: string) { pending = text },
        async close() { disk.note = new File([pending], name) },
      }
    },
  }
  const ws = await localFromHandle({
    name: 'live', async *entries() { yield [name, handle] },
    async getFileHandle(_path: string, options?: { create?: boolean }) {
      if (!disk.note && !options?.create) throw new DOMException('Missing', 'NotFoundError')
      return handle
    },
    removeEntry: disk.remove,
  }, { remember: false })
  return { ws, disk }
}

for (const kind of ['browser', 'native'] as const) {
  test(kind + ' refuses to delete unreadable or non-UTF-8 originals', async () => {
    const legacy = Uint8Array.from([99, 97, 102, 233, 10])
    const { ws, disk } = await liveNote(kind, legacy)
    const revision = ws.revision
    disk.denied = true
    await assert.rejects(ws.remove('note.txt'), /note\.txt/)
    disk.denied = false
    await assert.rejects(ws.remove('note.txt'), /note\.txt/)
    assert.equal(disk.deletes, 0)
    assert.equal(ws.revision, revision)
    assert.deepEqual(ws.changes(), [])
    assert.deepEqual(new Uint8Array(await disk.note!.arrayBuffer()), legacy)
  })

  test(kind + ' restores deleted bytes and rejects a competing recreation', async () => {
    const bytes = new TextEncoder().encode('\uFEFFone\r\ntwo\nthree\r\n')
    const { ws, disk } = await liveNote(kind, bytes)
    const snapshot = ws.snapshot()
    await ws.remove('note.txt')
    assert.equal(disk.note, null)
    assert.deepEqual(await ws.restore(snapshot), { skipped: [] })
    assert.deepEqual(ws.changes(), [])
    assert.deepEqual(new Uint8Array(await (await disk.read()).arrayBuffer()), bytes)
    const archive = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
    assert.deepEqual(await archive.file('live/note.txt')!.async('uint8array'), bytes)
    await ws.write('note.txt', 'next\n')
    assert.deepEqual(new Uint8Array(await (await disk.read()).arrayBuffer()), new TextEncoder().encode('\uFEFFnext\r\n'))
    await ws.remove('note.txt')
    disk.note = new File(['external'], 'note.txt')
    const result = await ws.restore(snapshot)
    assert.deepEqual(result.skipped.map(entry => entry.path), ['note.txt'])
    assert.equal(await disk.note.text(), 'external')
    assert.equal(await ws.read('note.txt'), 'external')
  })
}

test('lossy edits stop ZIP and patch downloads instead of exporting replacement characters', async t => {
  const ws = await localFromFileList([imported('legacy.txt', Uint8Array.from([0xe9]))])
  await ws.write('legacy.txt', 'change')
  const messages: string[] = []
  const store = { ws, notify(message: string) { messages.push(message) } } as unknown as Store
  const create = t.mock.method(URL, 'createObjectURL')
  filesMethods.exportPatch.call(store)
  await filesMethods.exportZip.call(store)
  assert.equal(create.mock.callCount(), 0)
  assert.equal(messages.length, 2)
  for (const message of messages) assert.match(message, /legacy\.txt/)
})

test('ZIP reads live folder bytes without accepting outside edits for future writes', async () => {
  let file = new File(['initial'], 'note.txt', { lastModified: 1 })
  const handle = { kind: 'file', getFile: async () => file }
  const ws = await localFromHandle({
    name: 'live', async *entries() { yield ['note.txt', handle] }, getFileHandle: async () => handle,
  }, { remember: false })
  assert.equal(await ws.read('note.txt'), 'initial')
  file = new File(['external edit'], 'note.txt', { lastModified: 2 })
  await assert.rejects(exportZip(ws), /note\.txt/)
  await assert.rejects(ws.write('note.txt', 'overwrite'), { name: 'ConflictError' })
  assert.equal(await ws.read('note.txt'), 'external edit')
})

test('the native ZIP path keeps host read restrictions and leaves the model cache empty', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'window', old)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const text = '\uFEFF' + 'z'.repeat(MAX_FILE + 1) + '\r\n'
  let allowed = false
  const host = {
    pickFolder: async () => 'grant/project', projectId: async () => 'native:' + 'a'.repeat(64),
    scan: async () => [{ path: 'large.txt', size: Buffer.byteLength(text) }],
    readFile: async (root: string, path: string) => {
      assert.equal(root, 'grant/project')
      assert.equal(path, 'large.txt')
      if (!allowed) throw new Error('Access denied')
      return text
    },
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { opendevvNative: host } })
  const ws = await openNativeFolder()
  await assert.rejects(exportZip(ws), /large\.txt/)
  allowed = true
  const archive = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
  assert.deepEqual(await archive.file('project/large.txt')!.async('uint8array'), new TextEncoder().encode(text))
  await assert.rejects(ws.read('large.txt'), /too large/)
})
