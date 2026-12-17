import assert from 'node:assert/strict'
import test from 'node:test'
import { ReviewController } from '../packages/extras/src/review/controller'
import { testPilotPlus } from '../packages/extras/src/testpilot/plus'

const file = 'login.ts'
const text = 'export function signIn(name: string) { return name.trim() }'
const diff = `--- a/${file}\n+++ b/${file}\n@@ -0,0 +1 @@\n+${text}`

// Keep the real review parser and embedded request channel. Only the host
// response, storage and unrelated graph indexing are substituted here.
function workspace() {
  const storage = new Map<string, string>()
  let comments: unknown[] = []
  Object.assign(globalThis, {
    location: new URL('https://app.example/?embed=1'),
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    window: Object.assign(new EventTarget(), { parent: {
      postMessage(_message: unknown, _origin: string, [port]: MessagePort[] = []) {
        if (!port) return
        port.postMessage({ result: { text: JSON.stringify({ comments }), model: 'fixture' } })
        port.close()
      },
    } }),
    fetch: () => assert.fail('Unexpected network request'),
  })
  const c: ReviewController = Object.assign(Object.create(ReviewController.prototype), {
    config: { token: '', paths: '', learnings: [], ignore: '' }, diffText: diff, feedbackGiven: {},
    changed() {}, toast() {}, async runGraph() {},
  })
  c.useDiff()
  c.checks = []
  async function review(incremental: boolean, findings: unknown[]) {
    comments = findings
    await c.review(incremental)
    assert.equal(c.error, '')
  }
  return {
    c,
    run: (...findings: unknown[]) => review(false, findings),
    incremental: (...findings: unknown[]) => review(true, findings),
  }
}

test('another comment on the same line never inherits a dismissal or feedback', async () => {
  const { c, run } = workspace()
  const first = { file, line: 1, severity: 'major', title: 'Blank name', body: 'Check after trimming.' }
  await run(first)
  c.feedback(c.open()[0], 'wrong')
  await run(first)
  assert.deepEqual(c.open(), [])
  assert.equal(c.feedbackGiven[c.findings[0].id], 'wrong')

  const next = { ...first, title: 'Account mismatch', body: 'Verify ownership.' }
  await run(next)
  assert.deepEqual(c.open().map(f => f.title), [next.title])
  assert.equal(c.feedbackGiven[c.open()[0].id], undefined)
  assert.equal(c.confidence().score, 3)
  assert.match(c.markdown(), /Account mismatch/)

  c.setState(c.open()[0].id, 'resolved')
  await run({ ...next, severity: 'critical' })
  assert.equal(c.open()[0].severity, 'critical')
})

test('review decisions expire on a new revision or after an issue disappears', async () => {
  const { c, run } = workspace()
  const issue = { file, line: 1, title: 'Missing validation' }
  c.prLoaded = true
  c.pr!.headSha = 'a'.repeat(40)
  await run(issue)
  c.setState(c.open()[0].id, 'resolved')
  await run(issue)
  assert.deepEqual(c.open(), [])
  c.pr!.headSha = 'b'.repeat(40)
  await run(issue)
  assert.equal(c.open().length, 1)
  c.setState(c.open()[0].id, 'dismissed')
  await run()
  await run(issue)
  assert.equal(c.open().length, 1)
})

test('forgetting a learned rule makes a repeated finding reviewable again', async () => {
  const { c, run } = workspace()
  const issue = { file, line: 1, title: 'Missing validation' }
  await run(issue)
  c.learn(c.open()[0])
  c.forget(0)
  await run(issue)
  assert.equal(c.open().length, 1)
  c.learn(c.open()[0])
  await run(issue)
  assert.equal(c.findings.length, 0)
  c.forget(0)
  await run(issue)
  assert.equal(c.open().length, 1)
})

test('an incremental review keeps decisions on untouched files', async () => {
  const { c, run, incremental } = workspace()
  c.diffText += '\n' + diff.replaceAll(file, 'logout.ts')
  c.useDiff()
  c.prLoaded = true
  c.pr!.ref = { owner: 'example', repo: 'app', number: 7 }
  const before = c.pr!.headSha = 'a'.repeat(40)
  const issue = { file, line: 1, title: 'Missing validation' }
  await run(issue, { ...issue, file: 'logout.ts' })
  const [login, logout] = c.open()
  c.setState(login.id, 'resolved')
  c.setState(logout.id, 'dismissed')
  const after = c.pr!.headSha = 'b'.repeat(40)
  globalThis.fetch = async url => {
    assert.equal(url, `https://api.github.com/repos/example/app/compare/${before}...${after}`)
    return Response.json({ files: [{ filename: file, status: 'modified', patch: '@@ -1 +1 @@\n-old\n+new' }] })
  }
  await incremental(issue)
  assert.deepEqual(c.open().map(f => f.file), [file])
  assert.equal(c.state[logout.id], 'dismissed')
})

test('review handoffs identify TestPilot and preserve existing File Compare titles', () => {
  const { c } = workspace()
  Object.assign(window, { parent: window })
  Object.assign(globalThis, { location: { href: '' } })
  const pilot = testPilotPlus({
    proj: { project: { files: [{ path: file, text }] } }, history: [], focus: '',
    plans: () => [], targets: () => [], framework: () => 'node', testedShare: () => 0,
    module: () => ({ files: [file] }), agents: () => [],
  } as unknown as Parameters<typeof testPilotPlus>[0])
  pilot.onTpCodeHawk()
  c['fromCompare']()
  assert.equal(c.pr?.title, 'From TestPilot AI: Untested code in login.ts')
  assert.equal(localStorage.getItem('opendevv.codehawk.handoff'), null)

  localStorage.setItem('opendevv.codehawk.handoff', JSON.stringify({ title: 'Login', diff, at: Date.now() }))
  c['fromCompare']()
  assert.equal(c.pr?.title, 'From File Compare: Login')
})

test('forgetting a shared rule preserves independent dismissals, resolutions and feedback', async () => {
  const { c, run } = workspace()
  const issue = { file, line: 1, title: 'Missing validation' }
  await run(issue, { ...issue, file: 'auth/login.ts' }, { ...issue, line: 3 }, { ...issue, line: 4 })
  const [manual, learned, resolved, wrong] = c.open()
  c.setState(manual.id, 'dismissed')
  c.learn(learned)
  c.learn(resolved)
  c.setState(resolved.id, 'resolved')
  c.learn(wrong)
  c.feedback(wrong, 'wrong')
  assert.equal(c.config.learnings.length, 1)
  c.forget(0)
  assert.deepEqual(c.open(), [learned])
  assert.equal(c.state[manual.id], 'dismissed')
  assert.equal(c.state[resolved.id], 'resolved')
  assert.equal(c.state[wrong.id], 'dismissed')
  assert.equal(c.feedbackGiven[wrong.id], 'wrong')
})
