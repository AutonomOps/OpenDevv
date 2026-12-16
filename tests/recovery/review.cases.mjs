import { exercise } from './assertions.mjs'
import { CODE_STUDIOS } from '../../packages/extras/src/studio/code'
import { ribbonView } from '../../packages/extras/src/studio/ribbon'
import { licenceNote, codeMetrics } from '../../packages/extras/src/studio/guard'
import { syntaxCheck } from '../../packages/extras/src/studio/plus2Tools'
import { extractCode } from '../../packages/extras/src/studio/text'
import { studioPlus2 } from '../../packages/extras/src/studio/plus2'
import { htmlDocument } from '../../packages/extras/src/studio/mdhtml'
import { guessLang } from '../../packages/extras/src/studio/whisper3'
import { highlight } from '../../packages/extras/src/syntax'
import { diffModel, merge } from '../../packages/extras/src/compare/hunks'
import { ReviewController } from '../../packages/extras/src/review/controller'
import { reviewView } from '../../packages/extras/src/review/view'
import { parsePrUrl } from '../../packages/extras/src/review/github'
import { parsePatch, localFindings, preMerge, unifiedDiff } from '../../packages/extras/src/review/diff'
import { runGraphLane } from '../../packages/extras/src/review/graphLane'
import { setKvBackend } from '../../packages/workspaces/src/kv'

const cfg = CODE_STUDIOS.find(tool => tool.id === 'whisper')
const ribbon = action => ribbonView({ cfg, action, opts: {} })
const choices = (action, option) => ribbon(action).restOptions.find(item => item.key === option)?.choices || []
const source = 'const max = 4\nconst min = 1\nreturn max'
const answer = 'This includes the lower bound.\n```js\nconst max = 5\nconst min = 1\nreturn max - min + 1\n```'
const noCode = 'Please attach a source file.'
const composer = text => ({ featureId: 'whisper', input: source, proj: { files: [] }, currentText: () => text, changedNow() {} })
const tools = text => studioPlus2(composer(text))

const whisper = [
  ['Selected CodeWhisper action and run target', action => {
    const view = ribbon(action)
    return [view.ribbonItems.filter(item => item.on).map(item => item.key), view.runLabel, view.ribbonCode]
  }, 'bugs', '', [['bugs'], 'Find bugs', '06'], [['explain'], 'Explain', '01']],
  ['Action-specific refinement controls', action => ribbon(action).restOptions.map(opt => opt.label),
    'translate', '', ['Translate to', 'Tests'], ['Explain for', 'Diagram', 'Big-O']],
  ['Editor tokens follow the detected language', input => highlight(input, guessLang(input))
    .map(line => line.filter(t => t.kind !== 'plain').map(t => [t.text, t.kind])),
    'def run():\n    return 42', '', [[['def', 'kw'], ['run', 'fn']], [['return', 'kw'], ['42', 'num']]], [[]]],
  ['CodeWhisper branch and line metrics', codeMetrics, 'if (x && y) {\n\n  return x ?? y\n}', '',
    { lines: 3, branches: 3 }, { lines: 0, branches: 0 }],
  ['Inline improvements against the original input', text => {
    const view = tools(text)
    return [view.p2HasDiff, view.p2Hunks.map(h => [h.label, h.del, h.add, h.accepted])]
  }, answer, noCode, [true, [['Lines 1–1', '- const max = 4', '+ const max = 5', false],
    ['Lines 3–3', '- return max', '+ return max - min + 1', false]]], [false, []]],
  ['Accept one improvement then accept all', text => {
    const editor = composer(text)
    const accepted = () => studioPlus2(editor).p2Hunks.filter(h => h.accepted).map(h => Number(h.key))
    studioPlus2(editor).p2Hunks[1]?.onToggle()
    const selected = accepted()
    const result = extractCode(text)
    const merged = result ? merge(diffModel(source, result.code), new Set(selected)) : null
    studioPlus2(editor).onP2AcceptAll()
    return [selected, merged, accepted()]
  }, answer, noCode, [[1], 'const max = 4\nconst min = 1\nreturn max - min + 1', [0, 1]], [[], null, []]],
  ['Translation picker and prompt language agree', action => choices(action, 'target').map(({ key }) =>
    cfg.system({ target: key }, action).match(/Translate the code to idiomatic ([^,]+)/)?.[1]),
    'translate', '', ['TypeScript', 'JavaScript', 'Python', 'Go', 'Rust', 'Java', 'Kotlin', 'Swift', 'C#',
      'C', 'C++', 'Ruby', 'PHP', 'Dart', 'Scala', 'Elixir'], []],
  ['Write tests framework choices', action => choices(action, 'framework').map(item => item.label),
    'tests', '', ['Match the code', 'Vitest', 'Jest', 'pytest', 'JUnit 5', 'Go testing', 'RSpec', 'xUnit', 'Playwright'], []],
  ['Local answer diagnostics by code block', text => tools(text).p2Blocks.map(b => [b.lang, b.lines, b.lint, b.canRun]),
    '```ts\nconst n: any = 1;\n```\n```js\nconsole.log(n);\n```', noCode,
    [['ts', '1 lines', 'Uses the any type.', false], ['js', '1 lines', 'console.log left in the code.', true]], []],
  ['Local validation of TypeScript syntax', code => syntaxCheck(code, 'ts'),
    'const value: number = 1;', 'const value: number = ;', '', 'Unexpected token (1:13)'],
  ['Style guide and public API constraints', opts => cfg.system(opts, 'refactor')
    .match(/Follow [^.]+\.|Keep the public API [^.]+\./g),
    { style: 'pep8' }, {}, ['Follow PEP 8.', 'Keep the public API (exported names and signatures) unchanged.'],
    ['Keep the public API (exported names and signatures) unchanged.']],
  ['CodeWhisper cost with and without a known model', model => {
    const key = 'opendevv.extras.whisper.model'
    const previous = localStorage.getItem(key)
    try {
      tools('').onP2Model({ target: { value: model } })
      const view = tools('')
      return [view.p2Model, view.p2Cost]
    } finally {
      if (previous === null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous)
    }
  }, 'claude-sonnet-5-5', 'unpriced-local-model', ['claude-sonnet-5-5', '~11 input tokens · about $0.0150 per run'],
    ['unpriced-local-model', '~11 input tokens']],
  ['Escaped CodeWhisper HTML export', text => htmlDocument(cfg.outputTitle, text).split('<body>\n')[1].split('\n<footer>')[0],
    '## Bounds\n```js\na < b && b > c\n```', '', '<h2>Bounds</h2>\n<pre data-lang="js"><code>a &lt; b &amp;&amp; b &gt; c</code></pre>', ''],
  ['Explanation audience and emphasis', levels => levels.map(level => {
    const prompt = cfg.system({ level }, 'explain')
    return [prompt.match(/for a (beginner|working developer|senior engineer)/)?.[1],
      prompt.includes('short glossary'), prompt.includes('start with the risks and edge cases')]
  }), ['junior', 'mid', 'senior'], [''], [['beginner', true, false], ['working developer', false, false],
    ['senior engineer', false, true]], [['working developer', false, false]]],
  ['CodeWhisper licence header warning', licenceNote, '// SPDX-License-Identifier: MIT\n' + source, source,
    'an SPDX licence header (MIT)', ''],
  ['Main code extraction excludes diagrams', extractCode, '```mermaid\nflowchart LR\n A --> B\n```\n```TS\nconst x = 1\n```',
    '```mermaid\nflowchart LR\n A --> B\n```', { lang: 'ts', code: 'const x = 1' }, null],
]

const path = 'price.ts'
const before = 'export function price(n: number) { return n }'
const after = 'export function price(n: number) { return Math.max(0, n) }'
const files = parsePatch(unifiedDiff(path, before, after))
const project = [{ path, text: after }, { path: 'cart.ts', text: "import { price } from './price'\nexport function cart(n: number) { return price(n) }" }]
const patch = '--- a/old.ts\n+++ b/price.ts\n@@ -7,2 +9,3 @@\n const subtotal = 5\n-console.log(subtotal)\n+const total: any = subtotal\n+// TODO fix rounding'
const findings = localFindings(parsePatch(patch))
const walkthrough = [{ file: path, change: 'Clamp negative prices' }]
const sequence = 'sequenceDiagram\nCart->>Pricing: price(n)'
const out = { summary: 'Clamp prices.', effort: 1, risk: 'low', walkthrough, sequence }
const suggestion = { id: 'bound', file: path, line: 1, severity: 'major', category: 'bug',
  title: 'Negative price', body: 'Clamp to zero.', suggestion: after, source: 'ai' }

// Exercise the controller and view without starting the sample loader, polling or a model request.
function review(fields) {
  return Object.assign(Object.create(ReviewController.prototype), {
    config: { token: '', learnings: [], ignore: 'dist/**' }, proj: { view: () => ({}) },
    pr: { ref: { owner: 'shop', repo: 'ui', number: 73 }, title: 'Price bounds' }, files, findings: [], checks: [], feedbackGiven: {}, chat: [],
    sevFilter: 'all', tab: 'review', state: {}, changed() {}, ...fields,
  })
}

async function projectReview(selected) {
  let done
  const settled = new Promise(resolve => { done = resolve })
  const c = review({ proj: { files: selected }, graphRun: 0, changed() { if (!this.graphBusy) done() } })
  c.useFiles()
  if (c.graphBusy) await settled
  return [c.source, c.openFile, c.files.map(f => [f.path, f.status, f.add]), c.open().map(f => f.title)]
}

const hawk = [
  ['GitHub pull request references', inputs => inputs.map(parsePrUrl),
    ['https://github.com/shop/ui/pull/73/files', 'shop/ui#73'], ['https://github.com/shop/ui/issues/73', ''],
    [{ owner: 'shop', repo: 'ui', number: 73 }, { owner: 'shop', repo: 'ui', number: 73 }], [null, null]],
  ['Renamed patch with old and new line anchors', text => parsePatch(text).map(f =>
    [f.oldPath, f.path, f.status, f.add, f.del, f.hunks.flatMap(h => h.lines.map(l => [l.kind, l.oldNo, l.newNo]))]),
    patch, '--- a/old.ts', [['old.ts', path, 'renamed', 2, 1, [[' ', 7, 9], ['-', 8, null], ['+', null, 10], ['+', null, 11]]]], []],
  ['Project review ignores excluded build files', projectReview,
    [{ path, text: 'const p = 1\nconsole.log(p)' }, { path: 'dist/out.ts', text: '// TODO' }], [],
    ['files', path, [[path, 'added', 2]], ['Debug output']], ['files', '', [], []]],
  ['Instant checks inspect additions only', text => localFindings(parsePatch(text)).map(f => [f.title, f.category, f.severity, f.source]),
    patch, '--- a/price.ts\n+++ b/price.ts\n@@ -1 +0,0 @@\n-console.log(subtotal)',
    [['Untyped value', 'maintainability', 'minor', 'local'], ['Unfinished work marker', 'maintainability', 'minor', 'local']], []],
  ['Graph review tracks callers outside the patch', async codebase => {
    const lane = await runGraphLane({ key: 'cart', name: 'cart', files, codebase, partial: false })
    return [lane.ok, lane.error, lane.changed.map(c => c.at), lane.beyond.map(b => [b.name, b.at, b.via, b.depth, b.tag]), lane.untested]
  }, project, [], [true, '', ['price.ts:1'], [['cart', 'cart.ts:2', 'price', 1, 'EXTRACTED']], ['price']],
    [false, 'No code to build a graph from.', [], [], []]],
  ['Inline comments follow their new-side line', text => {
    const c = review({ files: parsePatch(text), findings })
    const rows = reviewView(c).diffRows
    return rows.flatMap((row, i) => row.isComment ? [[rows[i - 1].newNo, row.c.where, row.c.title]] : [])
  }, patch, '', [[10, 'price.ts:10', 'Untyped value'], [11, 'price.ts:11', 'Unfinished work marker']], []],
  ['Review suggestion in the card and Markdown', replacement => {
    const c = review({ findings: [{ ...suggestion, suggestion: replacement }] })
    const card = reviewView(c).comments[0]
    return [card.hasSuggestion, card.suggestion, c.markdown().match(/```suggestion\n  (.*?)\n  ```/)?.[1] ?? null]
  }, after, '', [true, after, after], [false, '', null]],
  ['Walkthrough opens the changed file', result => {
    const c = review({ out: result })
    const rows = reviewView(c).walkthrough
    rows[0]?.onClick()
    return [rows.map(r => [r.file, r.change]), c.tab, c.openFile ?? '']
  }, out, null, [[[path, 'Clamp negative prices']], 'files', path], [[], 'review', '']],
  ['Sequence chart requires a sequence diagram', text => {
    const view = reviewView(review({ out: { ...out, sequence: text } }))
    return [view.hasSequence, view.sequence]
  }, sequence, 'flowchart LR\n A --> B', [true, sequence], [false, 'flowchart LR\n A --> B']],
  ['Pre-merge checks flag missing metadata and tests', input =>
    preMerge(input, parsePatch(input.patch)).map(check => [check.id, check.status]),
    { title: 'fix: clamp prices', body: 'Prevent negative prices from reducing the total. Fixes #73',
      patch: patch + '\n--- /dev/null\n+++ b/price.test.ts\n@@ -0,0 +1 @@\n+expect(price(-1)).toBe(0)' },
    { title: '', body: '', patch },
    [['title', 'pass'], ['description', 'pass'], ['issue', 'pass'], ['tests', 'pass'], ['docs', 'pass'], ['size', 'pass']],
    [['title', 'warn'], ['description', 'fail'], ['issue', 'warn'], ['tests', 'fail'], ['docs', 'pass'], ['size', 'pass']]],
  ['Review export omits resolved comments', comments => {
    const c = review({ findings: comments, state: { [findings[1].id]: 'resolved' },
      checks: [{ label: 'Tests', status: 'fail', detail: 'No tests changed' }] })
    return c.markdown().split('\n').filter(Boolean)
  }, findings, [],
    ['# CodeHawk review: Price bounds', '## Comments', '- **minor** `price.ts:10` Untyped value: `any` switches off type checking for this value. Give it a real type or `unknown` with a narrowing check.',
      '## Pre-merge checks', '- ❌ Tests: No tests changed'],
    ['# CodeHawk review: Price bounds', '## Comments', '## Pre-merge checks', '- ❌ Tests: No tests changed']],
]

export async function run() {
  // The graph normally caches parse facts in IndexedDB. Keep this bundle's cache in memory.
  const cache = new Map()
  setKvBackend({ async get(key) { return cache.get(key) }, async set(key, value) { cache.set(key, value) } })
  try {
    return await exercise([...whisper, ...hawk])
  } finally {
    setKvBackend(null)
  }
}
