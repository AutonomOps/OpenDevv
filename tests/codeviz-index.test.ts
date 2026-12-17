import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleProject } from '../packages/extras/src/files'
import { analyze } from '../packages/extras/src/codeviz/graph'
import { indexProject, type IndexInput } from '../packages/extras/src/codeviz/indexer'
import { fileLink, fileReferences, readReference } from '../packages/extras/src/codeviz/selection'

test('CodeViz references bind kind, project and path, without embedding source or grants', async () => {
  const p = sampleProject()
  const f = { ...p.files[0], path: 'docs/用户#1.ts', text: 'const privateValue = true' }
  const original = { ...p, files: [f] }
  const ref = (await fileReferences(original)).get(f.path)!
  assert.match(ref, /^sample\.[a-f0-9]{64}$/)
  for (const origin of ['http://localhost:3001', 'app://opendevv']) {
    const link = fileLink(origin + '/CodeViz.dc.html?embed=1&grant=secret#old', ref)
    assert.equal(link, origin + '/CodeViz.dc.html?tab=code-graphs#file=' + ref)
    assert.equal(readReference(new URL(link).hash), ref)
  }
  const afterEdit = { ...original, files: [{ ...f, text: 'revised' }] }
  assert.equal((await fileReferences(afterEdit)).get(f.path), ref)
  for (const other of [
    { ...original, kind: 'files' as const },
    { ...original, name: 'elsewhere' },
    { ...original, files: [{ ...f, path: 'docs/moved.ts' }] },
    { ...original, files: [] },
  ]) assert.ok(![...(await fileReferences(other)).values()].includes(ref))
  assert.equal(readReference('#unrelated'), null)
  for (const invalid of ['', '%', '../../file', ref + '&grant=abc', ref + ref]) {
    assert.equal(readReference('#file=' + invalid), '')
  }
})

test('CodeViz releases workers on cancellation, failed delivery, and recovery', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous)
    else Reflect.deleteProperty(globalThis, 'Worker')
  })
  const workers: Probe[] = []
  class Probe {
    terminated = 0
    request!: IndexInput
    onmessage!: (event: { data: unknown }) => void
    onmessageerror!: () => void
    constructor() { workers.push(this) }
    postMessage(job: IndexInput) { this.request = structuredClone(job) }
    terminate() { this.terminated++ }
  }
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: Probe })
  const sample = sampleProject()
  const project = { ...sample, handle: { unsupported: () => {} } as unknown as FileSystemDirectoryHandle }
  const cancel = new AbortController()
  cancel.abort()
  await assert.rejects(indexProject(project, cancel.signal), { name: 'AbortError' })
  assert.equal(workers.length, 0)

  const job = new AbortController()
  const pending = indexProject(project, job.signal)
  assert.equal('handle' in workers[0].request, false)
  job.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(workers[0].terminated, 1)
  const failed = indexProject(project, new AbortController().signal)
  workers[1].onmessageerror()
  await assert.rejects(failed, /could not index/)
  assert.equal(workers[1].terminated, 1)

  const retry = indexProject(project, new AbortController().signal)
  const { name, files } = workers[2].request
  const result = { analysis: analyze(name, files), refs: await fileReferences(sample) }
  workers[2].onmessage({ data: structuredClone(result) })
  assert.deepEqual(await retry, result)
  assert.equal(workers[2].terminated, 1)
})
