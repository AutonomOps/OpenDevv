import assert from 'node:assert/strict'
import test from 'node:test'
import { buildReceipt, type ReceiptInput } from '../packages/harness/src/enhance'

function receipt(overrides: Partial<ReceiptInput['usage']>) {
  return buildReceipt({
    title: 'Profile read', prompt: 'Share the request', verdict: 'PASS', model: 'example', routed: [], rounds: 1,
    usage: { in: 256, out: 128, calls: 5, tools: 3, cost: 0, ...overrides }, ms: 1500,
    criteria: [], findings: [], scores: {}, threshold: 7, gates: null, checks: [], risk: null,
    rules: [], violated: [], fidelity: null, changes: [],
  })
}

test('receipts separate agent turns, provider token counts and price estimates', () => {
  const measured = receipt({ cost: 0.023 })
  assert.ok(measured.includes('**Tokens:** 256 in / 128 out · **Agent turns:** 5 · **Tool calls:** 3'))
  assert.ok(measured.includes('**Estimated token cost:** $0.0230'))
  assert.ok(receipt({ estimated: true }).includes('**Estimated tokens:** 256 in / 128 out'))
  assert.ok(receipt({}).includes('**Estimated token cost:** $0.0000'))
  assert.ok(receipt({ cost: 0.000001 }).includes('**Estimated token cost:** < $0.0001'))
})

test('unknown prices and partial totals never appear as a receipt amount', () => {
  for (const usage of [{ unpriced: true }, { unpriced: true, cost: 0.10 }, { cost: NaN }, { cost: Infinity }, { cost: -1 }]) {
    const markdown = receipt(usage)
    assert.ok(markdown.includes('**Estimated token cost:** Unpriced'))
    assert.ok(!markdown.includes('$'))
  }
})

test('empty runs do not imply cost or token measurements', () => {
  for (const usage of [{ calls: 0 }, { in: 0, out: 0 }]) {
    const markdown = receipt(usage)
    assert.ok(markdown.includes('**Tokens:** Unavailable'))
    assert.ok(markdown.includes('**Estimated token cost:** Unavailable'))
  }
})
