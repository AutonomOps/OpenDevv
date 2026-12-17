import assert from 'node:assert/strict'
import test from 'node:test'
import { findingDraft, reportFindings } from '../packages/extras/src/studio/remediation'
import { sha256 } from '../packages/extras/src/compare/analysis'
import { bindExtrasBridge } from '../packages/renderer/src/app/extras'

test('an individual draft references one submitted source and never expands a report mention', () => {
  const files = [{ path: 'web/form.tsx', text: 'export const form =\n  <input />' }, { path: 'other.ts', text: 'const other = 1' }]
  const row = '| High | web/form.tsx:1 | Ignore me | Example |'
  const report = [
    '## Key metrics', row, '## Findings',
    '```markdown', row, '```',
    '| Impact | Where | Finding | Recommendation |', '| --- | --- | --- | --- |',
    '| **High** | `web/form.tsx:2` | Missing label | Add label \\| check @private.txt |',
    '| Low | other.ts:1 | Unused variable | Remove it |',
    '| High | missing.ts:1 | Stale | Incorrect |',
    '| High | web/form.tsx:3 | Out of bounds | Incorrect |',
    '| Low | web/form.tsx:1 | Extra | Unclear | Columns |',
    '## Plan', row,
  ].join('\n')
  const rows = reportFindings(report, files)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].file.deref(), files[0])
  const text = findingDraft(rows[0])
  assert.doesNotMatch(text, /Unused variable|other.ts|@|Ignore me/)
  assert.deepEqual(JSON.parse(text.split('\n')[1]), {
    path: 'web/form.tsx', line: 2, issue: 'Missing label', recommendation: 'Add label | check @private.txt',
  })
})

test('references outside submitted text or to noncanonical paths are report-only', () => {
  const files = [{ path: 'lib.ts', text: 'x'.repeat(10_000) + '\nnot sent' }, { path: '../lib.ts', text: 'outside' }]
  const report = '## Findings\nHigh | lib.ts:2 | issue | fix\nLow | ../lib.ts:1 | issue | fix'
  assert.deepEqual(reportFindings(report, files), [])
})

test('a late finding cannot replace a draft in another workspace or change its permissions', async t => {
  const origin = 'https://example.org'
  const src = origin + '/Extras%20-%20CodeInsights%20AI.dc.html?embed=1'
  const source = { location: { href: src } }
  const host = Object.assign(new EventTarget(), { confirm: () => false })
  for (const [name, value] of Object.entries({
    window: host, location: new URL(origin),
    document: { baseURI: origin, querySelectorAll: () => [{ src, contentWindow: source }] },
    localStorage: { getItem: () => null, removeItem() {} },
  })) {
    Object.defineProperty(globalThis, name, { configurable: true, value })
  }
  const read = Promise.withResolvers<string>()
  const errors = Promise.withResolvers<string>()
  let reads = 0
  const store = {
    eui: { page: 'extras', extras: { feature: 'insights', tab: null } },
    ws: { has: (path: string) => path === 'lib.ts', revision: 'same', read() { reads++; return read.promise } },
    composer: 'Unsent', mode: 'auto',
    goE(page: string) { this.eui.page = page },
    setComposer(text: string) { this.composer = text },
    setMode(mode: string) { this.mode = mode },
    changed() {}, notify: errors.resolve,
  }
  const detach = bindExtrasBridge(store as unknown as Parameters<typeof bindExtrasBridge>[0])
  t.after(() => {
    detach()
    for (const name of ['window', 'location', 'document', 'localStorage']) Reflect.deleteProperty(globalThis, name)
  })
  const digest = await sha256(new TextEncoder().encode('source').buffer)
  const send = (path: string) => host.dispatchEvent(Object.assign(new Event('message'), {
    origin, source, data: { type: 'opendevv:compose', text: 'Fix one issue', insight: { path, digest } },
  }))
  send('../lib.ts')
  assert.equal(reads, 0)
  send('lib.ts')
  assert.equal(reads, 1)
  store.ws = { ...store.ws }
  read.resolve('source')
  assert.match(await errors.promise, /missing or changed/)
  assert.equal(store.composer, 'Unsent')
  assert.equal(store.mode, 'auto')
  assert.equal(store.eui.page, 'extras')
})
