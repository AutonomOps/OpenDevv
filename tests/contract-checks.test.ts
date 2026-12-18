/**
 * The Harness runs each contract criterion's check in the preview after every build round (enhance.ts runChecks). On
 * the modern page run_in_preview refuses the person's live page, which the preview shows until a check loads one, and
 * only the gates' probe loaded one: with the gates off, or after a round that changed no page file, every check "did
 * not run" and counted as a failure. The checks now load their own page first.
 */
import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { runChecks } from '../packages/harness/src/enhance'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { fakeDomParser } from './fixtures/fake-dom'

const criteria = [{ id: 'C1', text: 'Adding a student lists them', verify: 'Add one', check: "await window.__opendevv.type('#name', 'Ann'); return true" }]
const scores = { product_depth: 8, functionality: 8, visual_design: 8, code_quality: 8 }
const review = { scores, verdict: 'PASS', findings: [{ criterion: 'C1', status: 'PASS', detail: 'Ann is listed' }], spec: [{ feature: 'Students', status: 'present' }] }

/**
 * The modern page's preview host as the preview tools see it: it draws the frame at a check's viewport, and shows the
 * person's live page (no viewport) until a check loads one. `calls` records each page load and each script.
 */
function modernPreview() {
  const calls: string[] = []
  const preview: any = {
    logs: [], dialogs: [], seq: 0, reported: 0, viewport: null, onViewport() {},
    load: async (_html: string, _timeout: unknown, _revision: unknown, viewport?: unknown) => {
      calls.push('load')
      preview.viewport = viewport ?? null
      return { ok: true, title: 'Students', logs: [] }
    },
    evaluate: async (script: string) => {
      if (script === 'return window.__opendevv.snapshot()') return JSON.stringify({ title: 'Students', headings: ['Students'] })
      calls.push('script')
      return JSON.stringify(criteria.map(c => ({ id: c.id, ok: true })))
    },
  }
  /** The person's live preview reloads the frame with their page, at the size of their card. */
  const showLivePage = () => { preview.viewport = null }
  return { preview, calls, showLivePage }
}

/** A folder that already has the app's page, so a round can change no page file. */
async function folder() {
  const files: Record<string, string> = { 'index.html': '<h1>Students</h1><input id="name">', 'students.json': '[]' }
  const ws = new Workspace({ kind: 'local', name: 'school', source: { scan: async () => Object.keys(files).map(path => ({ path, size: files[path].length })), load: async (path: string) => files[path] } })
  await ws.scan()
  return ws
}

/** A Harness run whose generator writes `file` and whose evaluator passes everything; the checks decide the verdict. */
async function harnessRun(t: TestContext, settings: Record<string, unknown>, file: string) {
  fakeDomParser(t)
  const ws = await folder()
  const { preview, calls, showLivePage } = modernPreview()
  const events: any[] = []
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, ...settings }, ws, preview, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  const turns: any[] = [{ title: 'School', features: [{ name: 'Students' }] }, { criteria }, { approved: true, criteria }, review]
  engine.json = async () => turns.shift()
  engine.loop = async () => {
    await ws.write(file, file.endsWith('.json') ? '[{"name":"Ann"}]' : '<h1>Students</h1><input id="name">')
    showLivePage()
    return 'Built the student list'
  }
  const result = await engine.run({ strategy: 'harness', prompt: 'Add a student list' })
  const checks = events.filter(e => e.type === 'enh' && e.kind === 'checks').at(-1)?.data?.results
  return { result, checks, calls }
}

test('the checks load their page before running, never in the live page', async t => {
  fakeDomParser(t)
  const { preview, calls, showLivePage } = modernPreview()
  const ws = await folder()
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview, emit() {}, approve: async () => 'yes' })
  showLivePage()
  const results = await runChecks(criteria, engine.tools('read', { qa: true }))
  assert.deepEqual(results, [{ id: 'C1', ok: true, detail: 'passed' }])
  assert.deepEqual(calls, ['load', 'script'])
})

test('a check that cannot run says why', async () => {
  const run = { name: 'run_in_preview', run: async () => { throw new Error('The preview shows the live page, not one check_preview loaded. Run check_preview first.') } }
  const noPage = { name: 'check_preview', run: async () => 'No HTML entry point in this workspace. Review the code by reading files instead.' }
  assert.deepEqual(await runChecks(criteria, [noPage, run]), [{ id: 'C1', ok: null, detail: 'did not run: No HTML entry point in this workspace. Review the code by reading files instead.' }])
  const [refused] = await runChecks(criteria, [run])
  assert.equal(refused.detail, 'did not run: The preview shows the live page, not one check_preview loaded. Run check_preview first.')
})

test('with the gates off, the Harness still runs its contract checks', async t => {
  const { result, checks, calls } = await harnessRun(t, { enh: { gates: false, reask: false } }, 'index.html')
  assert.deepEqual(checks, [{ id: 'C1', ok: true, detail: 'passed' }])
  assert.deepEqual(calls, ['load', 'script'])
  assert.equal(result.verdict, 'PASS')
})

test('after a round that changed no page file, the Harness still runs its contract checks', async t => {
  const { result, checks, calls } = await harnessRun(t, { enh: { reask: false } }, 'students.json')
  assert.deepEqual(checks, [{ id: 'C1', ok: true, detail: 'passed' }])
  assert.deepEqual(calls, ['load', 'script'], 'The gates loaded no page: the round changed no page file')
  assert.equal(result.verdict, 'PASS')
})
