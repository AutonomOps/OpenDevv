import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import { localFromFileList } from '../packages/workspaces/src/sources'
import { exportZip } from '../packages/workspaces/src/zip'

for (const [name, original] of [
  ['mixed endings', new TextEncoder().encode('a\r\nb\nc\r\n')],
  ['legacy encoding', Uint8Array.of(99, 97, 102, 233, 10)],
] as const) {
  test('ZIP keeps ' + name + ' after replacing an edit with the original text', async () => {
    const file = Object.assign(new File([original], 'note.txt'), { webkitRelativePath: 'docs/note.txt' })
    const ws = await localFromFileList([file])
    const baseline = await ws.read('note.txt')
    await ws.write('note.txt', 'temporary edit')
    await ws.write('note.txt', baseline)
    assert.deepEqual(ws.changes(), [])

    const zip = await JSZip.loadAsync(await (await exportZip(ws)).arrayBuffer(), { checkCRC32: true })
    assert.deepEqual(await zip.file('docs/note.txt')!.async('uint8array'), original)
    assert.deepEqual(ws.changes(), [])
  })
}
