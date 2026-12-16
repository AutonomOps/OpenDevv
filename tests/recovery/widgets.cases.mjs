import { exercise } from './assertions.mjs'
import { renderWidget } from '../../packages/ask-code/src/widgets'
import { CodeGraph } from '../../packages/graph/src/indexer'
import { parseFile } from '../../packages/graph/src/parse'

const sources = {
  'src/total.ts': '/** Compute the order total. */\nexport function total(price: number) { return price * 2 }',
  'src/order.ts': "import { total } from './total'\nexport function order() { return total(5) }",
  'src/order.test.ts': "import { order } from './order'\ntest('order', () => expect(order()).toBe(10))",
  'src/checkout.js': "import { order } from './order'\nexport function checkout() { return order() }\napp.get('/checkout', checkout)",
}

// Build the real graph without registering a workspace or writing a parse cache.
function context(files) {
  const g = new CodeGraph('checkout', 'Checkout', 'local')
  for (const [path, text] of Object.entries(files)) {
    g.files.push({ path, size: text.length })
    g.facts.set(path, parseFile(path, text))
  }
  g.rebuild()
  return { g, k: null, focus: ['src/total.ts#total'], q: 'Who calls total?', repoId: g.repoId }
}

const change = (path, from, to) => ({
  path, status: 'modified', before: sources[path], after: sources[path].replace(from, to),
})

// The generic input check uses JSON, which omits the graph's Map and Set entries.
const snapshot = g => JSON.stringify(g, (_, x) => x instanceof Map || x instanceof Set ? [...x] : x)
const widget = (id, inspect) => input => {
  const before = snapshot(input.g)
  const spec = renderWidget(id, input)
  if (snapshot(input.g) !== before) throw new Error(id + ' mutated the graph')
  return spec === null ? null : [spec.type, inspect(spec.data)]
}

export function run() {
  const repo = context(sources)
  const empty = context({})
  const edited = { ...repo, changes: [change('src/total.ts', '2', '3'), change('src/order.test.ts', '10', '15')] }
  const noChanges = ['callout', ['No changes']]
  return exercise([
    ['Language distribution by code file', widget('arch.languages', d => [d.center.value, d.items]),
      repo, empty, ['donut', ['4', [{ label: '.ts', value: 3 }, { label: '.js', value: 1 }]]], ['donut', ['0', []]]],
    ['Caller tree across order and checkout', widget('trace.callers-tree', d => [d.root.label, d.children]),
      repo, empty, ['tree', ['total', [{ label: 'order', children: ['checkout', 'order.test.ts'] }]]], null],
    ['Impact by caller depth and retest target', widget('impact.change-callout', d => d.items.map(i => [i.k, i.t])),
      repo, empty, ['callout', [['Will break', 'order'], ['Likely affected', 'checkout, order.test.ts'], ['Retest', 'order.test.ts']]], null],
    ['Health scores for resolution and reach', widget('quality.health', d =>
      d.items.filter(i => ['Resolved relations', 'Test reach'].includes(i.label)).map(i => [i.label, i.score])),
      repo, empty, ['scorecard', [['Resolved relations', 10], ['Test reach', 5]]], ['scorecard', [['Resolved relations', 0], ['Test reach', 0]]]],
    ['Test reach discloses static estimates', widget('tests.test-reach', d => [d.value, d.target, d.label]),
      repo, empty, ['progress', [2, 4, '50% of 4 symbols (static estimate: tests were not run)']],
      ['progress', [0, 1, '0% of 0 symbols (static estimate: tests were not run)']]],
    ['Review timeline of modified symbols', widget('review.changed-timeline', d => d.items.map(i => i.k ?? [i.when, i.title, i.text])),
      edited, repo, ['timeline', [['modified', 'total', 'src/total.ts'], ['modified', 'src/order.test.ts', 'src/order.test.ts']]], noChanges],
    ['Pull request checks for tests and docs', widget('prs.pr-checklist', d => d.items.slice(0, 2).map(i => i.k ?? [i.text, i.done])),
      edited, repo, ['checklist', [['Tests added or updated', true], ['Docs updated', false]]], noChanges],
    ['Route exposure with handler and consumer count', widget('sec.surface', d => d.rows),
      repo, empty, ['table', [['GET /checkout', 'checkout', '0']]], null],
    ['Definition card with source documentation', widget('docs.definition', d => [d.term, d.kind, d.meaning, d.related]),
      repo, empty, ['definition', ['total', 'function · src/total.ts:2', 'Compute the order total.', ['order']]], null],
    ['Agent token comparison per question', widget('agent.token-kpi', d => [d.value, d.trend]),
      repo, empty, ['kpi', ['0.5×', [0.5]]], ['kpi', ['0×', [0]]]],
  ])
}
