import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleProject } from '../packages/extras/src/files'
import { CodeVizController } from '../packages/extras/src/codeviz/controller'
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

test('CodeViz keeps identical paths separate in same-named folders', async () => {
  const folder = { ...sampleProject(), kind: 'folder' as const, projectId: 'first' }
  const refs = await fileReferences(folder)
  assert.deepEqual(await fileReferences({ ...folder, name: 'renamed' }), refs)
  const other = await fileReferences({ ...folder, projectId: 'second' })
  for (const [path, ref] of refs) assert.notEqual(other.get(path), ref)
})

test('CodeViz keeps one model stream and cancels its transport on Stop, replacement and disposal', async t => {
  const project = sampleProject()
  const ports: MessagePort[] = []
  const frame = Object.assign(new EventTarget(), {
    location: new URL('http://127.0.0.1:3001/?embed=1'),
    parent: { postMessage(_msg: unknown, _origin: string, [port]: MessagePort[]) { ports.push(port) } },
  })
  for (const [key, value] of Object.entries({ window: frame, location: frame.location })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const c = new CodeVizController(() => {}, { createRef: () => ({ current: null }) })
  t.after(() => { c.dispose(); ports.forEach(port => port.close()) })
  const cancelled = async (port: MessagePort) => {
    const reply = new Promise(resolve => { port.onmessage = event => resolve(event.data) })
    assert.deepEqual(await reply, { cancel: true })
  }
  // Provide a finished index directly. No browser Worker or real provider is needed.
  c.analysis = analyze(project.name, project.files)
  const first = c.ask('Which files changed?')
  await c.traceFlow()
  assert.equal(ports.length, 1)
  assert.equal(c.flowBusy, false)
  c.stop()
  await Promise.all([first, cancelled(ports[0])])
  assert.equal(c.busy, false)

  const second = c.traceFlow()
  await c.ask('Can I start another request?')
  assert.equal(ports.length, 2)
  assert.equal(c.asking, false)
  ports[1].postMessage({ delta: 'late response' })
  await c.proj.load('sample')
  await Promise.all([second, cancelled(ports[1])])
  assert.equal(c.busy, false)
  assert.equal(c.flowCode, '')
  assert.equal(c.error, '')

  c.analysis = analyze(project.name, project.files)
  const third = c.ask('Who calls this?')
  ports[2].postMessage({ delta: 'late response' })
  c.dispose()
  await Promise.all([third, cancelled(ports[2])])
  assert.equal(c.busy, false)
  assert.equal(c.answer, '')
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
