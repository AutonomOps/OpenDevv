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
import { exportZip, zip } from '../packages/workspaces/src/zip'

type Change = { path: string; oldPath?: string; before: string | null; after: string | null }

// Check the actual consumer, including its interpretation of path names,
// hunk offsets, /dev/null and missing line terminators.
async function roundTrip(changes: Change[]) {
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
    const patch = toPatch(changes)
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
