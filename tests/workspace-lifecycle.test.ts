import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { applyRename, type RenamePlan } from '../packages/graph/src/refactor'
import { Engine } from '../packages/harness/src/Engine'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'
import { editorValues } from '../packages/renderer/src/store/editor'
import { Store } from '../packages/renderer/src/store/Store'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { PreviewHost } from '../packages/workspaces/src/preview'
import { createCloud, loadCloud } from '../packages/workspaces/src/sources'
import { Workspace } from '../packages/workspaces/src/Workspace'

function folder(source = {}) {
  return new Workspace({ name: 'project', kind: 'local', source })
}

// Keep the real store methods, workspace and checkpoint persistence. The
// model is the only component needed to generate a deterministic edit.
function setup(t: TestContext, workspace = folder()) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const records = new Map<string, unknown>()
  setKvBackend({
    async get(k) { return structuredClone(records.get(k)) },
    async set(k, v) { records.set(k, structuredClone(v)) },
  })
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {} } })
  t.after(() => {
    setKvBackend(null)
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const store: Store = Object.assign(Object.create(Store.prototype), {
    ui: {}, preview: {}, frameRef: {}, ws: workspace, queue: [], workspaces: [], mcp: [], approvals: {},
    mode: 'ask', strategy: 'solo', settings: { provider: 'builtin', model: 'test' },
    changed() {}, onChange() {}, autoscroll() {}, notify() {},
  })
  store.sessions = [store.makeSession()]
  store.activeId = store.session.id
  store.wsUnsub = workspace.on((change: any) => store.onWsChange(change))
  const run = t.mock.method(Engine.prototype, 'run', async function (this: Engine, { prompt }: { prompt: string }) {
    await this.ws.write('main.ts', prompt)
    return { text: 'Done' }
  })
  return { store, workspace, records, run }
}

async function prepareDraft(store: Store, path: string, text: string) {
  await store.openFile(path)
  editorValues(store).onEditFile!()
  editorValues(store).onEditText!({ target: { value: text } } as unknown as Event)
  return editorValues(store)
}

test('This computer opens the workspace selector when folder access is unsupported', async t => {
  const { store } = setup(t)
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  await store.openLocal()
  assert.equal(store.ui.localBlocked, 'unsupported')
  assert.equal(store.ui.modal, 'workspace')
})

test('a manual save rejects a stale or deleted sandbox, including changes to unrelated files', async t => {
  const ws = new Workspace({ name: 'shared', kind: 'cloud', source: {} })
  const { store, records } = setup(t, ws)
  await ws.write('a', 'old A')
  await ws.write('b', 'old B')
  const revision = ws.revision
  const draft = await prepareDraft(store, 'a', 'new A')
  const newer = await loadCloud(ws.id)
  await newer!.write('b', 'new B')
  await draft.onEditSave!()
  assert.match(editorValues(store).editStatus!, /Sandbox changed/)
  assert.equal(editorValues(store).editText, 'new A')
  assert.equal(ws.revision, revision)
  assert.equal(await ws.read('a'), 'old A')
  assert.equal(await (await loadCloud(ws.id))!.read('b'), 'new B')
  records.delete('ws:' + ws.id)
  await draft.onEditSave!()
  assert.match(editorValues(store).editStatus!, /Sandbox unavailable/)
  assert.equal(await loadCloud(ws.id), null)
})

test('a second window cannot roll back a saved edit or recreate a removed sandbox', async t => {
  const { records } = setup(t)
  const first = await createCloud('shared', 'blank')
  await first.write('notes.js', 'one')
  const snapshot = first.snapshot()
  const revision = first.revision
  const peer = await loadCloud(first.id)
  await peer!.saveDraft('notes.js', 'two', 'one')
  const key = 'ws:' + first.id
  const committed = structuredClone(records.get(key))
  const events: unknown[] = []
  first.on((event: unknown) => events.push(event))
  const refuse = async (reason: RegExp) => {
    await assert.rejects(first.restore(snapshot), reason)
    await assert.rejects(first.write('a.ts', 'stale'), reason)
    await assert.rejects(first.remove('notes.js'), reason)
    await assert.rejects(first.persist(), reason)
    await assert.rejects(first.commitBaseline(), reason)
    assert.equal(first.revision, revision)
    assert.deepEqual(first.snapshot(), snapshot)
    assert.deepEqual(events, [])
  }
  await refuse(/Sandbox changed/)
  assert.deepEqual(records.get(key), committed)
  assert.equal(await (await loadCloud(first.id))!.read('notes.js'), 'two')
  records.delete(key)
  await refuse(/Sandbox unavailable/)
  await assert.rejects(peer!.write('new.js', 'after removal'), /Sandbox unavailable/)
  assert.equal(records.has(key), false)
})

test('concurrent writes in one sandbox serialize, and failed writes do not leak into later commits', async t => {
  const { records } = setup(t)
  const ws = await createCloud('concurrent', 'blank')
  const revision = ws.revision
  const original = ws.snapshot()
  assert.equal(await ws.scan(), original.size)
  let blocked = true
  setKvBackend({
    async get(key) { return structuredClone(records.get(key)) },
    async set(key, value) {
      if (blocked) throw Error('storage full')
      records.set(key, structuredClone(value))
    },
  })
  await assert.rejects(ws.remove('index.html'), /storage full/)
  await assert.rejects(ws.restore(new Map()), /storage full/)
  await assert.rejects(ws.write('failed.js', 'discarded'), /storage full/)
  assert.deepEqual(ws.snapshot(), original)
  assert.equal(ws.revision, revision)
  blocked = false
  await Promise.all([ws.write('a', 'one'), ws.write('b', 'two'), ws.remove('a'), ws.write('c', 'three')])
  const reopened = await loadCloud(ws.id)
  assert.equal(reopened!.revision, ws.revision)
  assert.deepEqual(reopened!.snapshot(), original.set('b', 'two').set('c', 'three'))
})

test('rejected storage reads and writes leave the draft dirty and the previous revision intact', async t => {
  const ws = new Workspace({ name: 'sandbox', kind: 'cloud', source: {} })
  const { store, records } = setup(t, ws)
  await ws.write('a', 'one\r\ntwo\r\n')
  const revision = ws.revision
  const draft = await prepareDraft(store, 'a', 'edited\ntwo\n')
  const changes: unknown[] = []
  ws.on((change: unknown) => changes.push(change))
  setKvBackend({
    async get() { throw Error('read refused') },
    async set() { assert.fail('unexpected write') },
  })
  await draft.onEditSave!()
  assert.match(editorValues(store).editStatus!, /read refused/)
  setKvBackend({
    async get(k) { return records.get(k) },
    async set() { throw Error('quota') },
  })
  await draft.onEditSave!()
  assert.match(editorValues(store).editStatus!, /quota/)
  draft.onEditDiscard!()
  assert.equal(editorValues(store).editDiscardLabel, 'Confirm discard')
  assert.equal(ws.revision, revision)
  assert.equal(await ws.read('a'), 'one\r\ntwo\r\n')
  assert.deepEqual(changes, [])
  setKvBackend({
    async get(k) { return records.get(k) },
    async set(k, v) { records.set(k, v) },
  })
  await draft.onEditSave!()
  const saved = await loadCloud(ws.id)
  assert.equal(await saved!.read('a'), 'edited\r\ntwo\r\n')
  assert.equal(saved!.revision, ws.revision)
  assert.notEqual(ws.revision, revision)
  assert.deepEqual(changes, [{ type: 'write', path: 'a' }])
})

test('save keeps unsent composer text and re-arms blocked queue entries in order', async t => {
  const pending = Promise.withResolvers<void>()
  const { store, workspace } = setup(t, folder({ save: () => pending.promise }))
  workspace.cur.set('notes', 'before')
  const draft = await prepareDraft(store, 'notes', 'after')
  const submit = t.mock.method(store, 'submit', async () => {})
  store.enqueue('first')
  store.enqueue('second')
  store.drainQueue()
  const saving = draft.onEditSave!()
  store.composer = 'still writing'
  store.submitComposer()
  t.mock.timers.tick(400)
  assert.equal(store.composer, 'still writing')
  assert.equal(submit.mock.callCount(), 0)
  assert.deepEqual(store.queue.map(item => item.text), ['first', 'second'])
  pending.resolve()
  await saving
  t.mock.timers.tick(400)
  assert.equal(submit.mock.calls[0].arguments[0], 'first')
  assert.deepEqual(store.queue.map(item => item.text), ['second'])
})

test('a save during @file expansion retries with fresh contents and the captured mode', async t => {
  const pending = Promise.withResolvers<void>()
  const { store, workspace, run } = setup(t, folder({ save: () => pending.promise }))
  workspace.cur.set('notes', 'before')
  const draft = await prepareDraft(store, 'notes', 'after')
  const submit = t.mock.method(store, 'submit')
  const request = store.submit('read @notes')
  const saving = draft.onEditSave!()
  store.mode = 'auto'
  await request
  assert.equal(run.mock.callCount(), 0)
  assert.deepEqual(store.queue.map(item => item.text), ['read @notes'])
  pending.resolve()
  await saving
  t.mock.timers.tick(400)
  await submit.mock.calls[1].result
  assert.equal(run.mock.callCount(), 1)
  assert.equal(run.mock.calls[0].arguments[0].mode, 'ask')
  assert.match(await workspace.read('main.ts'), /after/)
  assert.doesNotMatch(await workspace.read('main.ts'), /before/)
})

test('undo, redo and fork keep snapshots and previous turn flags bound to their owner', async t => {
  const { store, workspace } = setup(t)
  await store.submit('one')
  await store.submit('two')
  await store.submit('three')
  await store.undo()
  await store.undo()
  assert.equal(await workspace.read('main.ts'), 'one')
  await store.redo()
  assert.equal(await workspace.read('main.ts'), 'two')
  const requests = store.session.blocks.filter((b: any) => b.type === 'user')
  assert.deepEqual(requests.map((b: any) => b.reverted), [false, false, true])
  const original = store.session
  await store.fork(requests[1].cpId)
  assert.notEqual(store.session, original)
  assert.deepEqual(Object.keys(store.session.checkpoints), [requests[0].cpId])
  assert.equal(await workspace.read('main.ts'), 'one')
  await store.undo()
  assert.equal(workspace.has('main.ts'), false)
})

test('redo cannot follow the user to a same-named workspace, another session or a new revision', async t => {
  const { store, workspace } = setup(t)
  await store.submit('private')
  await store.undo()
  const redo = store.redo_
  const original = store.session
  const other = store.makeSession()
  store.sessions.push(other)
  store.selectSession(other.id)
  assert.equal(store.redo_, null)
  store.redo_ = redo // even a stale callback holding the old entry must fail
  await store.redo()
  assert.equal(workspace.has('main.ts'), false)
  store.selectSession(original.id)
  store.redo_ = redo
  await workspace.write('elsewhere.ts', 'independent edit')
  await workspace.remove('elsewhere.ts')
  store.redo_ = redo
  await store.redo()
  assert.equal(workspace.has('main.ts'), false)
  const next = folder()
  await store.useWorkspace(next)
  store.redo_ = redo
  await store.redo()
  assert.deepEqual(next.list(), [])
  assert.equal(store.redo_, null)
})

test('a full last-workspace store cannot mix files, sessions or previews during a switch', async t => {
  const { store, workspace, records } = setup(t)
  const next = folder()
  await store.submit('private to first project')
  const first = store.session.id
  const second = store.makeSession('second project')
  records.set('sessions:' + next.id, [second])
  store.preview.html = 'first project'
  store.fileCache = { path: 'main.ts', text: 'private to first project' }
  const notify = t.mock.method(store, 'notify')
  const hint = t.mock.method(localStorage, 'setItem', () => {
    throw new DOMException('Storage full', 'QuotaExceededError')
  })
  await store.useWorkspace(next)
  assert.deepEqual(hint.mock.calls[0].arguments, ['opendevv-v0.ws', next.id])
  assert.match(notify.mock.calls.at(-1)!.arguments[0], /Could not remember/)
  assert.equal(store.ws, next)
  assert.equal(store.session.id, second.id)
  assert.deepEqual(store.preview.logs, [])
  assert.equal(store.preview.html, null)
  assert.deepEqual(store.fileCache, { path: null, text: '' })
  assert.deepEqual(next.list(), [])
  await store.submit('private to second project')
  hint.mock.restore()
  await store.useWorkspace(workspace)
  assert.equal(store.session.id, first)
  assert.equal(await workspace.read('main.ts'), 'private to first project')
  assert.equal(await next.read('main.ts'), 'private to second project')
  const otherSessions = records.get('sessions:' + next.id) as any[]
  assert.deepEqual(otherSessions.map(s => s.id), [second.id])
  assert.match(JSON.stringify(otherSessions), /private to second project/)
  assert.doesNotMatch(JSON.stringify(otherSessions), /private to first project/)
})

test('startup can reopen the sandbox when the last workspace hint is inaccessible', async t => {
  const { store, records } = setup(t)
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() })
  t.after(() => {
    store.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  Object.assign(store, { applyTheme() {}, applyAccent() {}, credentials: { async load() {} } })
  const sandbox = new Workspace({ name: 'saved', kind: 'cloud', source: {} })
  await sandbox.write('entry.txt', 'saved content')
  records.set('workspaces', [{ id: sandbox.id, kind: sandbox.kind, name: sandbox.name }])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() {
    throw new DOMException('Storage denied', 'SecurityError')
  } })
  await store.init()
  assert.equal(store.ready, true)
  assert.equal(store.ws?.id, sandbox.id)
  assert.equal(await store.ws?.read('entry.txt'), 'saved content')
})

test('a newer session breaks the old checkpoint chain even after the first session runs again', async t => {
  const { store, workspace } = setup(t)
  await store.submit('first session')
  const first = store.session
  const cp = first.blocks[0].cpId
  const other = store.makeSession()
  store.sessions.push(other)
  store.selectSession(other.id)
  await store.submit('other session')
  store.selectSession(first.id)
  await store.restore(cp)
  await store.fork(cp)
  assert.equal(store.session, first)
  await store.submit('another edit')
  await store.restore(cp)
  assert.equal(await workspace.read('main.ts'), 'another edit')
  await store.undo()
  assert.equal(await workspace.read('main.ts'), 'other session')
  await store.undo()
  assert.equal(await workspace.read('main.ts'), 'other session')
})

test('only an exact persisted sandbox revision can reopen a checkpoint', async t => {
  const ws = new Workspace({ name: 'sandbox', kind: 'cloud', source: {} })
  const { store, records } = setup(t, ws)
  await store.submit('sandbox edit')
  const cp = store.session.blocks[0].cpId
  await store.useWorkspace(folder())
  assert.ok(records.has('sessions:' + ws.id))
  await store.useWorkspace(await loadCloud(ws.id))
  assert.equal(store.ws?.revision, ws.revision)
  await store.undo()
  assert.equal(store.ws?.has('main.ts'), false)
  await store.redo()
  assert.equal(await store.ws?.read('main.ts'), 'sandbox edit')
  delete store.session.checkpointScope
  await store.restore(cp)
  assert.equal(await store.ws?.read('main.ts'), 'sandbox edit')
})

test('stop during a live restore waits for the active write and never schedules a second one', async t => {
  const pending = Promise.withResolvers<void>()
  const removed: string[] = []
  const { store, workspace } = setup(t, folder({
    async save() {},
    async remove(path: string) { removed.push(path); await pending.promise },
  }))
  const s = store.session
  const other = store.makeSession()
  store.sessions.push(other)
  store.captureCheckpoint(s, 'cp')
  store.push(s, { type: 'user', cpId: 'cp' })
  await workspace.write('first', 'one')
  await workspace.write('second', 'two')
  s.checkpointScope.revision = workspace.revision
  const restoring = store.undo()
  assert.ok(store.restoring)
  await store.useWorkspace(folder())
  store.selectSession(other.id)
  await store.undo()
  await store.submit('do not run')
  await assert.rejects(workspace.write('third', 'three'), /restore/)
  assert.equal(store.ws, workspace)
  assert.equal(store.session, s)
  store.stop()
  pending.resolve()
  await restoring
  assert.deepEqual(removed, ['first'])
  assert.deepEqual(Object.fromEntries(workspace.snapshot()), { second: 'two' })
  assert.equal(store.restoring, undefined)
  assert.equal(store.redo_, null)
  assert.ok(!s.blocks[0].reverted)
  assert.match(s.blocks.at(-1).text, /Restore stopped/)
})

test('a failed restore preserves conflicting disk bytes and never offers redo', async t => {
  const { store, workspace } = setup(t, folder({
    async save() {},
    async remove() { throw Object.assign(new Error('changed externally'), { name: 'ConflictError', disk: 'external' }) },
  }))
  await store.submit('my change')
  await store.undo()
  assert.equal(await workspace.read('main.ts'), 'external')
  assert.equal(store.redo_, null)
  assert.match(store.session.blocks.at(-1).text, /incomplete/)
  assert.ok(!store.session.blocks[0].reverted)
})

test('a delayed @file read cannot launch after cancellation or a round trip to another session', async t => {
  const pending = Promise.withResolvers<string>()
  const { store, workspace, run } = setup(t, folder({ load: () => pending.promise }))
  workspace.paths.set('slow.ts', 5)
  const original = store.session
  const other = store.makeSession()
  store.sessions.push(other)
  const first = store.submit('use @slow.ts')
  store.stop()
  const second = store.submit('use @slow.ts')
  store.selectSession(other.id)
  store.selectSession(original.id)
  pending.resolve('late')
  await Promise.all([first, second])
  assert.equal(run.mock.callCount(), 0)
  assert.deepEqual(original.checkpoints, {})
  assert.deepEqual(original.blocks, [])
})

test('provider connection and local write permission cannot resume an old request in a new session', async t => {
  const gate = Promise.withResolvers<boolean>()
  const { store, run } = setup(t, folder({ save() {}, ensureAccess: () => gate.promise }))
  const app: OpenDevvStore = Object.assign(Object.setPrototypeOf(store, OpenDevvStore.prototype), {
    connected: () => false, eui: {},
  })
  const original = store.session
  const other = store.makeSession()
  app.sessions.push(other)
  await app.submit('connect first')
  app.selectSession(other.id)
  app.connected = () => true
  app.resumePending()
  assert.equal(app.composer, '')
  const waiting = app.submit('needs permission')
  app.selectSession(original.id)
  gate.resolve(true)
  await waiting
  assert.equal(run.mock.callCount(), 0)
  assert.deepEqual(original.blocks, [])
  assert.deepEqual(other.blocks, [])
})

test('delayed queue dispatch respects removal, Stop, workspace changes and original mode', async t => {
  const { store } = setup(t)
  const submit = t.mock.method(store, 'submit', async () => {})
  const queue = () => {
    store.running = true
    store.composer = 'next'
    store.submitComposer()
    store.running = false
    store.drainQueue()
  }
  queue()
  store.removeQueued(store.queue[0].id)
  t.mock.timers.tick(400)
  queue()
  store.stop()
  t.mock.timers.tick(400)
  queue()
  await store.useWorkspace(folder())
  t.mock.timers.tick(400)
  assert.equal(submit.mock.callCount(), 0)
  queue()
  store.mode = 'auto'
  t.mock.timers.tick(399)
  assert.equal(submit.mock.callCount(), 0)
  t.mock.timers.tick(1)
  assert.deepEqual(submit.mock.calls[0].arguments, ['next', { mode: 'ask', strategy: 'solo' }])
})

test('an older session load, preview error and file read cannot replace the active workspace', async t => {
  const pending = Promise.withResolvers<string>()
  const late = Promise.withResolvers<unknown>()
  const { store, workspace } = setup(t, folder({ load: () => pending.promise }))
  workspace.paths.set('index.html', 1)
  const preview = store.refreshPreview()
  const file = store.openFile('index.html')
  const first = folder(), second = folder()
  setKvBackend({ get: k => k.endsWith(first.id) ? late.promise : Promise.resolve([]), set: async () => {} })
  const slow = store.useWorkspace(first)
  await store.useWorkspace(second)
  late.resolve([{ id: 'late' }])
  pending.reject(new Error('stale'))
  await Promise.all([slow, file, preview])
  assert.equal(store.ws, second)
  assert.notEqual(store.session.id, 'late')
  assert.equal(store.preview.error, '')
  assert.deepEqual(store.fileCache, { path: null, text: '' })
})

test('auto mode still enforces cancellation after a delayed file read', async () => {
  const pending = Promise.withResolvers<string>()
  const ws = folder({ load: () => pending.promise })
  ws.paths.set('main.ts', 3)
  const engine = new Engine({ ws, settings: { provider: 'builtin', model: 'test' }, emit() {} })
  engine.mode = 'auto'
  const write = engine.tools().find(t => t.name === 'write_file')!
  const editing = write.run({ path: 'main.ts', content: 'after' })
  engine.stop()
  pending.resolve('old')
  await assert.rejects(editing, { aborted: true })
  assert.equal(await ws.read('main.ts'), 'old')
})

test('a replaced preview cannot signal ready, log or answer a later evaluation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const sent: any[] = []
  const frame = { src: '', setAttribute() {}, contentWindow: { postMessage: (value: unknown) => sent.push(value) } }
  const host = new PreviewHost(() => frame)
  const message = (ticket: string, kind: string, payload = {}) => host._onMsg({
    origin: 'null', source: frame.contentWindow, data: { __opendevv: 1, ticket, kind, ...payload },
  })
  const first = host.load('first')
  const a = frame.src.split('#')[1]
  message(a, 'preview-host')
  const second = host.load('second')
  const b = frame.src.split('#')[1]
  message(b, 'preview-host')
  message(a, 'ready', { title: 'old' })
  message(a, 'console', { text: 'old' })
  await assert.rejects(host.evaluate('return 1'), /Load the preview/)
  message(b, 'ready', { title: 'new' })
  await Promise.resolve()
  t.mock.timers.tick(450)
  assert.deepEqual(await first, { ok: false, title: '', logs: [] })
  assert.deepEqual(await second, { ok: true, title: 'new', logs: [] })
  const evaluation = host.evaluate('return 1')
  const { id, ticket } = sent.at(-1)
  assert.equal(ticket, b)
  message(a, 'eval', { id, ok: true, result: 'wrong' })
  message(b, 'eval', { id, ok: true, result: 'right' })
  assert.equal(await evaluation, 'right')
  const stale = host.evaluate('return 2')
  host.dispose()
  await assert.rejects(stale, /replaced/)
  assert.equal(host.pending.size, 0)
})

test('retry re-reads mentions and creates an undo point without reusing old auto permission', async t => {
  const { store, workspace, run } = setup(t)
  await workspace.write('note.md', 'old')
  run.mock.mockImplementationOnce(async () => { throw new Error('Provider unavailable') })
  await store.submit('read @note.md', { mode: 'auto' })
  const failure = store.session.blocks.at(-1)
  assert.equal(failure.type, 'error')
  assert.doesNotMatch(JSON.stringify(failure), /old/)
  await workspace.write('note.md', 'new')
  await store.retry(failure)
  assert.equal(run.mock.callCount(), 2)
  assert.equal(run.mock.calls[1].arguments[0].mode, 'ask')
  assert.match(await workspace.read('main.ts'), /new/)
  await store.undo()
  assert.equal(workspace.has('main.ts'), false)
  assert.equal(await workspace.read('note.md'), 'new')
})

test('switching sessions releases a held approval and rejects a late click from the old view', async t => {
  const { store } = setup(t)
  const owner = store.session
  const other = store.makeSession()
  store.sessions.push(other)
  const waiting = store.requestApproval(owner, { tool: 'delete_file', path: 'main.ts' })
  const block = owner.blocks.at(-1)
  store.ui.hold = { id: block.id, start: Date.now() }
  store.selectSession(other.id)
  assert.equal(store.ui.hold, null)
  store.answer(block.id, 'yes')
  assert.equal(block.state, 'pending')
  store.selectSession(owner.id)
  store.answer(block.id, 'no')
  assert.equal(await waiting, 'no')
})

test('a hold approves by time held, not by animation frames', async t => {
  const { store } = setup(t) // setTimeout is mocked: time moves with t.mock.timers.tick
  // A busy or throttled window: no animation frame ever comes.
  const frame = (globalThis as any).requestAnimationFrame
  ;(globalThis as any).requestAnimationFrame = () => 0
  t.after(() => { (globalThis as any).requestAnimationFrame = frame })
  const ask = () => {
    const waiting = store.requestApproval(store.session, { tool: 'run_command', command: 'sh check.sh' })
    return { waiting, block: store.session.blocks.at(-1) }
  }

  // Still held when 1.1 s have passed: the timer approves.
  const held = ask()
  store.holdStart(held.block.id, Date.now() - 1050)
  t.mock.timers.tick(150)
  assert.equal(held.block.state, 'approved')
  assert.equal(await held.waiting, 'yes')

  // Pressed and released 1.5 s apart, but the page ran both handlers late, back to back.
  const late = ask()
  store.holdStart(late.block.id, Date.now() - 1500)
  store.holdEnd(Date.now())
  assert.equal(late.block.state, 'approved')
  assert.equal(await late.waiting, 'yes')

  // Released after 0.45 s: never approved, not even once the timer would have fired.
  const short = ask()
  store.holdStart(short.block.id, Date.now() - 1050)
  store.holdEnd(Date.now() - 600)
  t.mock.timers.tick(150)
  assert.equal(short.block.state, 'pending')
  assert.equal(store.ui.hold, null)
})

test('disposal stops a pending run, discards follow-ups and ignores the late result', async t => {
  const { store, run } = setup(t)
  const pending = Promise.withResolvers<{ text: string }>()
  run.mock.mockImplementationOnce(() => pending.promise)
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { removeEventListener() {} } })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const first = store.submit('first')
  await Promise.resolve()
  assert.equal(store.running, true)
  await store.submit('second')
  const signal = store.engine!.signal
  store.dispose()
  pending.resolve({ text: 'ignored' })
  await first
  t.mock.timers.tick(1000)
  assert.equal(signal.aborted, true)
  assert.equal(run.mock.callCount(), 1)
  assert.equal(store.queue.length, 0)
  assert.deepEqual(store.session.history, [])
})

test('cancelling a graph rename rolls back the first file and never writes the second', async () => {
  const ctl = new AbortController()
  const files = ['a.ts', 'b.ts']
  const plan: RenamePlan = {
    ok: true, error: '', symbol: 'old', symbolName: 'old', from: 'old', to: 'next',
    edits: files.map(file => ({
      file, line: 1, kind: 'call', confidence: 1, source: 'graph', before: 'old()', after: 'next()',
    })),
    files, skipped: [], mentions: [],
  }
  const writes: string[] = []
  const result = await applyRename(plan, {
    async read() { return 'old()' },
    async write(file, text) { writes.push(file + ' ' + text); ctl.abort() },
  }, ctl.signal)
  assert.equal(result.status, 'failed')
  assert.deepEqual(writes, ['a.ts next()', 'a.ts old()'])
})
