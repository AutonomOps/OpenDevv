import assert from 'node:assert/strict'
import test from 'node:test'
import { blockView } from '../packages/renderer/src/classic/blocks'
import { harnessStripSection } from '../packages/renderer/src/app/views/harnessStrip'
import { Store } from '../packages/renderer/src/store/Store'

test('spec counts cover the full story list even when its details are collapsed', () => {
  const store = { ui: { expanded: {} } }
  for (const n of [0, 1, 2, 13]) {
    const features = Array.from({ length: n }, () => ({ stories: Array(n).fill('Story') }))
    const block = blockView(store, {}, { type: 'spec', spec: { features } })
    assert.ok('featureCount' in block)
    assert.equal(block.featureCount, n === 1 ? '1 feature' : `${n} features`)
    assert.equal(block.features.length, n)
    for (const feature of block.features) {
      assert.equal(feature.storyCount, n === 1 ? '1 story' : `${n} stories`)
      assert.deepEqual(feature.stories, [])
    }
  }
})

test('the trace follows the contract count as the evaluator revises it', () => {
  // Exercise the real event reducer and trace writer without mounting the browser UI.
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  const session = { run: { id: 'run' }, blocks: [], trace: [] as { text: string }[] }
  store.onEvent(session, { type: 'contract', state: 'proposed', criteria: [{}, {}] })
  store.onEvent(session, { type: 'contract', state: 'agreed', criteria: [{}] })
  assert.deepEqual(session.trace.map(e => e.text), ['proposed · 2 criteria', 'agreed · 1 criterion'])
})

test('the harness strip distinguishes a single clean file from a single problem', () => {
  for (const [issues, label] of [[[], '1 file clean'], [[{}], '1 problem']] as const) {
    const out: Record<string, any> = {}
    const run = { graph: { nodes: [{ id: 'qa', label: 'Evaluator' }] }, enh: { gates: { checked: 1, issues } } }
    harnessStripSection({ s: { run }, e: {}, out, st: {}, v: {}, page: 'code', dark: false, R: null })
    assert.equal(out.hsEnh[0].value, label)
  }
})

test('engine totals retain unavailable pricing and estimated usage', () => {
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  const run = { usage: {} }
  store.onEvent({ run, trace: [] }, { type: 'usage', in: 100, out: 30, calls: 2, tools: 0, cost: 0.1, unpriced: true, estimated: true })
  assert.deepEqual(run.usage, { in: 100, out: 30, calls: 2, tools: 0, cost: 0.1, unpriced: true, estimated: true })
})

test('compare only completed priced runs, using per-call totals across models', () => {
  function strip(status: string, changes = {}) {
    const out: Record<string, any> = {}
    const run = { t0: 1000, t1: 4000, model: 'deepseek-flash', provider: 'deepseek',
      graph: { nodes: [{ state: 'done' }] }, lanes: { qa: { spans: [{ kind: 'wait' }] } },
      usage: { calls: 2, in: 1000000, out: 0, cost: 1.5, ...changes } }
    harnessStripSection({ s: { run, status }, e: {}, out, st: {}, v: {}, page: 'code', dark: false, R: null })
    return out
  }
  for (const status of ['running', 'failed', 'attention', 'stopped', 'waiting']) {
    assert.deepEqual(strip(status).hsRefs, [])
  }
  assert.equal(strip('done', { calls: 0 }).hsCalls, '0 calls')
  assert.equal(strip('done', { unpriced: true }).hsCost, 'Unpriced')
  assert.deepEqual(strip('done', { unpriced: true }).hsRefs, [])
  assert.deepEqual(strip('done', { in: 0 }).hsRefs, [])
  const finished = strip('done', { estimated: true })
  assert.match(finished.hsHeadline, /estimated token counts/)
  assert.equal(finished.hsRefs[0].costLine, '+$2.50')
  assert.doesNotMatch(JSON.stringify(finished), /faster|cheaper|saved|measured live/i)
})

test('the run summary distinguishes missing and partial price information', () => {
  const summary = (usage: object) => blockView({ ui: { expanded: {} }, ws: { kind: 'sandbox' } }, {}, { type: 'summary', usage, files: [] })
  assert.equal(summary({ in: 0, out: 0, cost: 0 }).cost, '—')
  assert.equal(summary({ in: 20, out: 10, cost: 0.02, unpriced: true }).cost, 'Unpriced')
  assert.equal(summary({ in: 20, out: 10, cost: 0.02 }).cost, '≈ $0.020')
})
