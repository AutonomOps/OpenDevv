import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'
import { MAX_IMAGE_BYTES, NO_IMAGE_HOST } from '../packages/harness/src/tools/image'
import { openaiClient } from '../packages/providers/src/clients/openai'

/** Restore the global window after the test, however many engines it opened. */
function useWindow(t: any) {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
}

const settings = { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false } }

/** An engine on a native project whose bridge adds `bridge`. */
async function nativeEngine(bridge: Record<string, any>) {
  const events: any[] = []
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({ settings, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  engine.native = {
    isElectron: false,
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '1'.repeat(64) },
    async scan() { return [] },
    async cancel() { return true },
    ...bridge,
  } as any
  Object.assign(globalThis, { window: { opendevvNative: engine.native } })
  engine.ws = await openLocalFolder()
  const names = (access = 'write') => engine.tools(access).map((entry: any) => entry.name)
  const tool = (name: string) => engine.tools('write').find((entry: any) => entry.name === name)!
  const run = (name: string, input: Record<string, unknown> = {}) => engine.runTool('builder', tool(name), input) as Promise<string>
  return { engine, events, names, tool, run }
}

const commit = (n: number) => ({ hash: 'abc' + n, date: '2026-01-0' + n, author: 'Ada', subject: 'Change ' + n })

test('git_log is offered for a native project whose host reads history, in every tool set', async t => {
  useWindow(t)
  const browser = new Engine({
    settings, ws: new Workspace({ kind: 'local', name: 'sample', source: { scan: async () => [] } }),
    emit: () => {}, approve: async () => 'yes',
  })
  assert.equal(browser.tools('write').some((entry: any) => entry.name === 'git_log'), false)
  const older = await nativeEngine({})
  assert.equal(older.names().includes('git_log'), false, 'a host released before git_log')
  const { names, tool } = await nativeEngine({ async gitLog() { return { commits: [], more: false } } })
  assert.ok(names().includes('git_log'))
  assert.ok(names('read').includes('git_log'))
  assert.equal(tool('git_log').readOnly, true)
})

test('git_log pages through the host history and reports empty pages plainly', async t => {
  useWindow(t)
  const calls: any[] = []
  const replies = [
    { commits: [commit(3), commit(2)], more: true },
    { commits: [commit(1)], more: false },
    { commits: [], more: false },
    { commits: [], more: false },
    { commits: [], more: false },
  ]
  const { run } = await nativeEngine({ async gitLog(...args: any[]) { calls.push(args); return replies.shift() } })
  assert.equal(
    await run('git_log', { count: 2 }),
    'abc3 2026-01-03 Ada: Change 3\nabc2 2026-01-02 Ada: Change 2\n' +
      '[Older commits remain. Call git_log with skip: 2 for the next page.]',
  )
  assert.equal(await run('git_log', { count: 2, skip: 2 }), 'abc1 2026-01-01 Ada: Change 1')
  assert.equal(await run('git_log', { skip: 9 }), 'No commits past the newest 9.')
  assert.equal(await run('git_log', { path: './src/app/' }), 'No commits touched src/app.')
  assert.equal(await run('git_log', { count: 500 }), 'No commits yet.')
  assert.deepEqual(calls.map(([, options]) => options), [
    { count: 2, skip: 0 }, { count: 2, skip: 2 }, { count: 20, skip: 9 }, { count: 20, skip: 0, path: 'src/app' },
    { count: 50, skip: 0 },
  ])
  assert.ok(calls.every(([root]) => root === 'grant/project'))
})

test('git_log reports a host refusal as a failed call', async t => {
  useWindow(t)
  const { run, events } = await nativeEngine({
    async gitLog() { throw new Error('The project folder is not the top of a Git repository.') },
  })
  await assert.rejects(run('git_log'), /not the top of a Git repository/)
  assert.equal(events.at(-1).state, 'failed')
})

// A 1×1 transparent PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

test('view_image reads the image through the host and hands it to the client beside its text', async t => {
  useWindow(t)
  const calls: any[] = []
  const { engine, events, names, tool } = await nativeEngine({
    async readImage(...args: any[]) { calls.push(args); return { mime: 'image/png', data: PNG, bytes: 70 } },
  })
  assert.ok(names('read').includes('view_image'))
  assert.equal(tool('view_image').readOnly, true)
  const out: any = await engine.runTool('builder', tool('view_image'), { path: './shots//login.png' })
  assert.deepEqual(out, {
    text: 'shots/login.png: PNG image, 1 KB.',
    images: [{ mime: 'image/png', data: PNG }],
  })
  assert.deepEqual(calls, [['grant/project', 'shots/login.png']])
  const done = events.at(-1)
  assert.equal(done.output, out.text, 'the card keeps the text, never the bytes')
  assert.deepEqual(done.meta, { path: 'shots/login.png', mime: 'image/png', bytes: 70 })
})

test('view_image says where it cannot run and refuses what is not an image', async t => {
  useWindow(t)
  const browser = new Engine({
    settings, ws: new Workspace({ kind: 'local', name: 'sample', source: { scan: async () => [] } }),
    emit: () => {}, approve: async () => 'yes',
  })
  const offered = browser.tools('read').find((entry: any) => entry.name === 'view_image')!
  assert.equal(await browser.runTool('builder', offered, { path: 'a.png' }), NO_IMAGE_HOST, 'a browser session')
  assert.equal(await (await nativeEngine({})).run('view_image', { path: 'a.png' }), NO_IMAGE_HOST, 'a host released before it')
  const oversized = await nativeEngine({ async readImage() { return { mime: 'image/png', data: 'A'.repeat(MAX_IMAGE_BYTES * 2), bytes: 1 } } })
  await assert.rejects(oversized.run('view_image', { path: 'big.png' }), /something other than a PNG, JPEG, GIF or WebP image up to 3\.5 MiB/)
  await assert.rejects(oversized.run('view_image', { path: 'logo.svg' }), /SVG files are text/)
  await assert.rejects(oversized.run('view_image', { path: '' }), /Provide the path of the image/)
  const html = await nativeEngine({ async readImage() { return { mime: 'text/html', data: 'PGI+', bytes: 3 } } })
  await assert.rejects(html.run('view_image', { path: 'a.png' }), /something other than/)
  const refused = await nativeEngine({ async readImage() { throw new Error('Images up to 3.5 MiB can be viewed. Make a smaller copy first.') } })
  await assert.rejects(refused.run('view_image', { path: 'huge.png' }), /Images up to 3\.5 MiB/)
  assert.equal(refused.events.at(-1).state, 'failed')
})

test('an image the agent views reaches the model as an image part, and the session keeps only text', async t => {
  useWindow(t)
  const { engine, events, tool } = await nativeEngine({ async readImage() { return { mime: 'image/png', data: PNG, bytes: 70 } } })
  engine.agentsMd = ''
  engine.client = openaiClient('openai', 'https://api.openai.com/v1', 'key', 'sample')
  const sent: any[] = []
  const replies = [
    { choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'view_image', arguments: '{"path":"login.png"}' } }] } }] },
    { choices: [{ message: { content: 'A login form with two fields.' } }] },
  ]
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => (sent.push(JSON.parse(init.body)), Response.json(replies.shift())))
  const r = await engine.call({ agent: 'builder', system: 'Test', messages: [{ role: 'user', content: 'Look' }], tools: [tool('view_image')] })
  assert.equal(r.text, 'A login form with two fields.')
  assert.deepEqual(sent[1].messages.slice(-2), [
    { role: 'tool', tool_call_id: 'c1', content: 'login.png: PNG image, 1 KB.' },
    { role: 'user', content: [{ type: 'text', text: 'The images returned by the tool calls above:' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + PNG } }] },
  ])
  assert.ok(!JSON.stringify(events).includes(PNG), 'no event, so no session or trace, holds the bytes')
})
