import assert from 'node:assert/strict'
import test from 'node:test'
import { ReviewController } from '../packages/extras/src/review/controller'
import type { Finding } from '../packages/extras/src/review/diff'
import { CodeGraph } from '../packages/graph/src/indexer'
import { reviewChange } from '../packages/graph/src/review'
import { setKvBackend } from '../packages/workspaces/src/kv'

// Exercise the controller's own open/resolve logic without starting its
// browser-only sample project, storage or polling in a Node test.
function review(source: Finding['source'], confidence = 5, reasons: string[] = []): ReviewController {
  const finding: Finding = {
    id: 'discount', file: 'discount.ts', line: 2, source, severity: 'major',
    category: 'bug', title: 'Negative total', body: 'Cap the discount at the subtotal.',
  }
  return Object.assign(Object.create(ReviewController.prototype), {
    graph: { ok: true, confidence, reasons },
    findings: [finding], checks: [], state: {}, changed() {},
  })
}

for (const source of ['local', 'ai'] as const) {
  test(source + ' major findings prevent a green verdict until closed', () => {
    const controller = review(source)
    assert.deepEqual(controller.confidence(), { score: 3, reasons: ['1 major review comment open'] })
    controller.setState('discount', 'resolved')
    assert.deepEqual(controller.confidence(), { score: 5, reasons: [] })
    controller.setState('discount', 'open')
    assert.equal(controller.confidence().score, 3)
    controller.setState('discount', 'dismissed')
    assert.equal(controller.confidence().score, 5)
  })
}

test('major graph findings keep their existing reason without a second deduction', () => {
  const controller = review('graph', 4, ['1 major graph finding'])
  assert.deepEqual(controller.confidence(), { score: 3, reasons: ['1 major graph finding'] })
})

test('a major comment caps confidence without replacing stricter penalties', () => {
  const controller = review('ai', 4, ['Most changed symbols have no test'])
  controller.checks.push({ id: 'tests', label: 'Tests', status: 'fail', detail: 'No tests' })
  assert.deepEqual(controller.confidence(), {
    score: 3,
    reasons: ['Most changed symbols have no test', '1 major review comment open', '1 pre-merge check failing'],
  })
  controller.findings.push({ ...controller.findings[0], id: 'critical', severity: 'critical' })
  assert.equal(controller.confidence().score, 1)
})

test('hosted review keeps one major finding advisory and out of the green range', async t => {
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  const before = 'export function price(value: number) { return value }'
  const after = 'export function price(value: number) { return value - 1 }'
  const files = new Map([['pricing.ts', after]])
  for (let i = 0; i < 8; i++) {
    files.set(`cart${i}.ts`, `import { price } from './pricing'\nexport function cart${i}(value: number) { return price(value) }`)
  }
  const graph = new CodeGraph('shop', 'shop', 'review')
  await graph.index({
    id: 'shop', name: 'shop', kind: 'review',
    list: () => [...files].map(([path, text]) => ({ path, size: text.length })),
    has: path => files.has(path), read: async path => files.get(path)!,
  })
  const changes = [{ path: 'pricing.ts', status: 'modified', before, after }]
  const result = reviewChange(graph, null, { changes })
  assert.equal(result.findings.filter(f => f.severity === 'major').length, 1)
  assert.equal(result.state, 'success')
  assert.equal(result.confidence, 3)
  assert.match(result.markdown, /merge confidence 3\/5/)
  assert.equal(reviewChange(graph, null, { changes: [] }).confidence, 5)
})
