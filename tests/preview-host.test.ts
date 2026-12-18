import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Store } from '../packages/renderer/src/store/Store'
import { PreviewHost } from '../packages/workspaces/src/preview'
import { Workspace } from '../packages/workspaces/src/Workspace'

function sandbox(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { addEventListener() {}, removeEventListener() {} },
  })
  const sent: unknown[] = []
  const frame = { src: '', setAttribute() {}, contentWindow: { postMessage: (data: unknown) => sent.push(data) } }
  const host = new PreviewHost(() => frame)
  t.after(() => {
    host.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const ticket = () => frame.src.split('#')[1]
  const message = (kind: string, token = ticket(), origin = 'null', source: object = frame.contentWindow) => {
    host._onMsg({ origin, source, data: { __opendevv: 1, ticket: token, kind, title: 'Sample' } })
  }
  const complete = async () => {
    message('ready')
    await Promise.resolve()
    t.mock.timers.tick(450)
  }
  return { frame, host, sent, ticket, message, complete }
}

test('cold preview navigation leaves the full page budget after the authenticated handoff', async t => {
  const { host, sent, ticket, message, complete } = sandbox(t)
  const loading = host.load('page')
  const token = ticket()
  message('preview-host', token, 'https://example.org')
  message('preview-host', token, 'null', {})
  message('preview-host', 'other')
  message('ready')
  t.mock.timers.tick(14_999)
  assert.deepEqual(sent, [])
  message('preview-host')
  t.mock.timers.tick(9_999)
  await complete()
  assert.deepEqual(await loading, { ok: true, title: 'Sample', logs: [] })
  assert.deepEqual(sent, [{ ticket: token, html: 'page' }])
})

test('a missing sandbox, stalled page and successful retry keep separate tickets and deadlines', async t => {
  const { host, sent, ticket, frame, message, complete } = sandbox(t)
  const first = host.load('missing')
  const old = ticket()
  t.mock.timers.tick(15_000)
  assert.match((await first).error!, /starting the sandbox/)
  assert.equal(frame.src, 'about:blank')

  const second = host.load('stalled')
  const stalled = ticket()
  message('preview-host', old)
  message('preview-host')
  t.mock.timers.tick(9_000)
  message('preview-host')
  t.mock.timers.tick(1_000)
  assert.match((await second).error!, /loading the page/)
  assert.deepEqual(sent, [{ ticket: stalled, html: 'stalled' }])
  assert.equal(frame.src, 'about:blank')
  await assert.rejects(host.evaluate('return true'), /Load the preview/)

  const third = host.load('recovered')
  message('preview-host')
  message('ready', stalled)
  await assert.rejects(host.evaluate('return true'), /Load the preview/)
  await complete()
  assert.equal((await third).ok, true)
  t.mock.timers.tick(30_000)
  assert.notEqual(frame.src, 'about:blank')
})

test('a workspace without a page keeps its empty sandbox: one navigation, not a second to about:blank', t => {
  const { host, frame } = sandbox(t)
  host.reset('workspace')
  const empty = frame.src
  assert.match(empty, /^preview\.html\?load=.+#.+/)
  host.reset()
  assert.equal(frame.src, empty, 'no load claimed it, so it holds no project data')
})

test('an explicit load deadline covers navigation and page startup together', async t => {
  const { host, message, frame } = sandbox(t)
  const loading = host.load('bounded', 100)
  t.mock.timers.tick(90)
  message('preview-host')
  t.mock.timers.tick(10)
  assert.match((await loading).error!, /loading the page/)
  assert.equal(frame.src, 'about:blank')
})

for (const first of ['sandbox', 'workspace']) {
  test('one navigation per project when ' + first + ' is ready first', async t => {
    const { host, frame, message, ticket, sent, complete } = sandbox(t)
    host.reset('workspace')
    const retired = ticket()
    host.reset('workspace')
    const url = frame.src
    const token = ticket()
    assert.ok(token && token !== retired)
    message('preview-host', retired)
    if (first === 'sandbox') message('preview-host')
    message('ready')
    message('console')
    assert.deepEqual(host.logs, [])
    await assert.rejects(host.evaluate('return true'), /Load the preview/)
    const loading = host.load('second project', undefined, 'second')
    assert.equal(frame.src, url)
    assert.equal(sent.length, first === 'sandbox' ? 1 : 0)
    message('preview-host')
    message('preview-host')
    await complete()
    assert.equal((await loading).ok, true)
    assert.deepEqual(sent, [{ ticket: token, html: 'second project' }])
    await assert.rejects(host.evaluate('return true', 100, 'first'), /Workspace changed/)
  })
}

test('only the latest queued navigation can start, and disposal cancels it', async t => {
  const { host, frame, message, sent, complete } = sandbox(t)
  t.mock.method(performance, 'now', () => 100)
  for (let i = 0; i < 12; i++) host.reset('workspace')
  const previous = frame.src
  host.reset('workspace')
  const superseded = host.load('superseded')
  const latest = host.load('latest')
  assert.equal((await superseded).ok, false)
  message('preview-host')
  assert.equal(frame.src, previous)
  assert.deepEqual(sent, [])
  t.mock.timers.tick(65)
  assert.notEqual(frame.src, previous)
  message('preview-host')
  await complete()
  assert.equal((await latest).ok, true)
  assert.deepEqual(sent, [{ ticket: frame.src.split('#')[1], html: 'latest' }])
  host.reset('workspace')
  host.dispose()
  t.mock.timers.tick(1000)
  assert.equal(frame.src, 'about:blank')
})

test('a rescan that drops the cached preview entry clears the selection for Reload', async t => {
  const { host, frame } = sandbox(t)
  const files = new Map([['index.html', '<h1>Home</h1>'], ['selected.html', '<h1>Old</h1>']])
  const ws = new Workspace({ kind: 'local', name: 'Pages', source: {
    scan: async () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
    load: async (path: string) => files.get(path)!,
  } })
  await ws.scan()
  const html = await ws.read('selected.html')
  const store: Store = Object.assign(Object.create(Store.prototype), {
    ws, previewHost: host, frameRef: { current: frame }, changed() {},
    preview: { entryPref: 'selected.html', entry: 'selected.html', html },
  })

  files.delete('selected.html')
  await ws.scan()
  assert.equal(ws.has('selected.html'), false)
  const revision = ws.revision
  const read = t.mock.method(ws, 'read')
  await store.refreshPreview()
  assert.equal(read.mock.callCount(), 0, 'A missing entry must never read the cached baseline')
  assert.equal(store.preview.error, 'File not found: selected.html')
  assert.equal(store.preview.entryPref, null)
  assert.equal(store.preview.html, null)
  assert.equal(frame.src, 'about:blank')
  assert.equal(ws.revision, revision)
})

test('agent probes reject edits before dispatch and during evaluation, then recover on reload', async t => {
  const { host, sent, message, complete, frame, ticket } = sandbox(t)
  const ws = new Workspace({ kind: 'local', name: 'Page', source: {} })
  await ws.write('index.html', '<h1>Before</h1>')
  const engine = new Engine({ ws, preview: host, settings: { provider: 'builtin', model: 'test' }, emit() {} })
  const tool = engine.tools('read').find(t => t.name === 'run_in_preview')
  assert.ok(tool)
  const probe = () => engine.runTool('evaluator', tool, { script: 'return document.body.innerText' })
  const reload = async () => {
    const loading = host.load(await ws.read('index.html'), undefined, ws.revision)
    message('preview-host')
    await complete()
    assert.ok((await loading).ok)
  }
  const answer = (result: string) => {
    const { id } = sent.at(-1) as { id: string }
    host._onMsg({ origin: 'null', source: frame.contentWindow,
      data: { __opendevv: 1, ticket: ticket(), kind: 'eval', id, ok: true, result } })
  }

  await reload()
  await ws.write('index.html', '<h1>Changed</h1>')
  const stale = probe()
  t.mock.timers.tick(15_000)
  await assert.rejects(stale, /check_preview/)
  assert.equal(sent.length, 1, 'Only the original HTML should have reached the stale frame')

  await reload()
  const pending = probe()
  await ws.write('index.html', '<h1>After</h1>')
  answer('Changed')
  await assert.rejects(pending, /Workspace changed while running/)

  await reload()
  const current = probe()
  answer('After')
  assert.deepEqual(JSON.parse(await current), { result: 'After', console: [] })
})

// A generated app's form (a Gemini run typed a name and clicked "Add Student") must reach its submit handler:
// without allow-forms the browser drops the submit event, so the preview looked broken while the code was right.
test('the preview frame allows scripts and form handlers but not its own origin', async t => {
  const { host, frame, message, complete } = sandbox(t)
  const attributes: string[][] = []
  ;(frame as any).setAttribute = (name: string, value: string) => { attributes.push([name, value]) }
  const loading = host.load('<form><input id="student-name"><button type="submit">Add Student</button></form>')
  message('preview-host')
  await complete()
  assert.equal((await loading).ok, true)
  assert.deepEqual(attributes, [['sandbox', 'allow-scripts allow-forms']])
})

/** Whether `p` settled after the pending callbacks ran, and how. */
async function outcome(p: Promise<unknown>) {
  let seen: unknown = 'pending';
  p.then((value) => (seen = { value }), (error: Error) => (seen = { error: error.message }));
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return seen;
}

test('a script whose frame goes away fails within a second, and a long script in a live frame still answers', async t => {
  const { host, frame, sent, message, complete } = sandbox(t);
  const loading = host.load('page');
  message('preview-host');
  await complete();
  assert.equal((await loading).ok, true);

  // A long script in a frame that stays: it answers after 40 s and keeps its result.
  const long = host.evaluate('return 1', 60_000);
  const sentEval = sent.at(-1) as { id: string; ticket: string };
  t.mock.timers.tick(40_000);
  assert.equal(await outcome(long), 'pending');
  host._onMsg({ origin: 'null', source: frame.contentWindow, data: { __opendevv: 1, ticket: sentEval.ticket, kind: 'eval', id: sentEval.id, ok: true, result: '1' } });
  assert.deepEqual(await outcome(long), { value: '1' });

  // The frame is removed from the page while a script runs: no reply ever comes, and it has no window to post to.
  const stuck = host.evaluate('return 2', 15_000);
  (frame as { contentWindow: unknown }).contentWindow = null;
  try {
    t.mock.timers.tick(1_000);
  } catch {
    /* before the fix: nothing ticks here; at 15 s the abort post threw in the timer and the script never failed */
  }
  assert.deepEqual(await outcome(stuck), { error: 'The preview frame went away while the script ran. Run check_preview again.' });
  try {
    t.mock.timers.tick(15_000);
  } catch {
    /* see above */
  }
  assert.notEqual(await outcome(stuck), 'pending');
});
