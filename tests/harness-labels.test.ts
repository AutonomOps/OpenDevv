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
