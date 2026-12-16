import assert from 'node:assert/strict'
import type { VisualSpec } from '../packages/ask-code/src/widgets'

// Pin one meaningful result per view of the Helios repository and its sample pull request.
// The rendered type can differ from the default when the widget has an empty state.
type WidgetCase = [id: string, type: string, behavior: string, check: (data: VisualSpec['data']) => void]

export const cases: WidgetCase[] = [
  ['arch.subsystems', 'treemap', 'partitions all 70 symbols across subsystems', d => assert.equal(d.items.reduce((sum: number, x: { value: number }) => sum + x.value, 0), 70)],
  ['arch.subsystem-tree', 'tree', 'roots the tree at the indexed repository', d => assert.deepEqual(d.root, { label: 'helios-commerce', sub: '38 files' })],
  ['arch.layers', 'pyramid', 'orders the layers from the interface to storage', d => assert.deepEqual(d.levels.map((x: { label: string }) => x.label), ['Interface', 'Application', 'Domain', 'Data'])],
  ['arch.cohesion', 'ranking', 'ranks cohesion on a ten point scale', d => assert.deepEqual(d.items.map((x: { score: number }) => x.score), [10, 10, 9, 8.4, 7.9, 7.8])],
  ['arch.kinds', 'donut', 'counts routes separately from functions', d => assert.deepEqual(d.items.slice(0, 2), [{ label: 'Function', value: 48 }, { label: 'Route', value: 8 }])],
  ['arch.languages', 'donut', 'distinguishes TypeScript from TSX', d => assert.deepEqual(d.items, [{ label: '.ts', value: 28 }, { label: '.tsx', value: 5 }])],
  ['arch.folders', 'hbar', 'counts the eight service files together', d => assert.deepEqual(d.items[0], { label: 'src/services', value: 8 })],
  ['arch.cluster-mindmap', 'mindmap', 'groups both order operations under their repository', d => assert.ok(d.branches.some((b: { label: string, items: string[] }) => b.label === 'orders.repo.ts' && b.items.join() === 'findOrder,updateStatus'))],
  ['arch.hubs', 'ranking', 'ranks the database query as the most connected hub', d => assert.deepEqual(d.items[0], { label: 'query', note: 'src/db/client.ts:6 · 8 incoming', score: 8 })],
  ['arch.cluster-compare', 'compare', 'compares symbol counts for the three largest clusters', d => assert.deepEqual(d.rows[0], ['Symbols', '13', '11', '10'])],

  ['trace.proof-path', 'flow', 'follows the shared transaction edge back to order creation', d => assert.deepEqual(d.nodes.slice(1), [{ label: 'transaction', note: 'calls · extracted' }, { label: 'createOrder', note: '← calls · extracted' }])],
  ['trace.call-chain', 'flow', 'traces a payment handler down to the database', d => assert.deepEqual(d.nodes.map((x: { note: string }) => x.note), ['payments.ts', 'payments.ts', 'orders.repo.ts', 'client.ts'])],
  ['trace.request-path', 'flow', 'resolves the POST orders handler and its service', d => assert.deepEqual(d.nodes, [{ label: 'POST', note: '/orders' }, { label: 'createOrderHandler', note: 'handler' }, { label: 'createOrder', note: 'orders.ts' }])],
  ['trace.trace-steps', 'steps', 'links the second hop to the charge method', d => assert.deepEqual(d.items[1], { title: 'PaymentService.charge', text: 'src/services/payments.ts:13' })],
  ['trace.flow-timeline', 'timeline', 'ends the four step trace with the query documentation', d => assert.deepEqual(d.items.at(-1), { when: 'Step 4', title: 'query', text: 'Runs one statement and returns its rows.' })],
  ['trace.callers-tree', 'tree', 'keeps direct and worker callers distinct', d => assert.deepEqual(d.children, [{ label: 'chargeHandler', children: [] }, { label: 'retryFailedCharges', children: ['startWorker'] }])],
  ['trace.callees-tree', 'tree', 'expands findOrder into query', d => assert.deepEqual(d.children[0], { label: 'findOrder', children: ['query'] })],
  ['trace.path-confidence', 'gauge', 'reports full confidence for the two extracted edges', d => assert.deepEqual([d.value, d.display, d.label], [100, '100%', '2 hops · weakest hop'])],
  ['trace.neighbour-tags', 'donut', 'separates extracted links from inferred links', d => assert.deepEqual(d.items, [{ label: 'EXTRACTED', value: 6 }, { label: 'INFERRED', value: 2 }])],
  ['trace.entry-points', 'table', 'recognizes the six step order creation flow', d => assert.ok(d.rows.some((r: string[]) => r[0] === 'createOrderHandler' && r[2] === '6 steps'))],

  ['impact.blast-stats', 'stats', 'distinguishes direct and indirect payment impact', d => assert.deepEqual(d.items.map((x: { value: string }) => x.value), ['2', '2', '0', 'MEDIUM'])],
  ['impact.blast-rings', 'rings', 'preserves the three depth values', d => assert.deepEqual(d.items.map((x: { value: number }) => x.value), [6, 12, 12])],
  ['impact.risk-gauge', 'gauge', 'explains the risk score with file and test counts', d => assert.deepEqual([d.value, d.display, d.label], [29, 'MEDIUM', '2 files · 0 tests'])],
  ['impact.tests-to-run', 'checklist', 'suggests the matching API test', d => assert.deepEqual(d.items, [{ text: 'src/api/orders.test.ts' }])],
  ['impact.affected-files', 'hbar', 'shows both payments and worker dependents', d => assert.deepEqual(d.items, [{ label: 'payments.ts', value: 2 }, { label: 'worker.ts', value: 2 }])],
  ['impact.depth-funnel', 'funnel', 'omits the empty third level', d => assert.deepEqual(d.items, [{ label: 'Depth 1', value: 2 }, { label: 'Depth 2', value: 2 }])],
  ['impact.flows-hit', 'table', 'finds charge at step two in the query flow', d => assert.deepEqual(d.rows[0], ['chargeHandler → query', 'route', '2 of 4'])],
  ['impact.depends-on', 'tree', 'includes all four outgoing dependencies', d => assert.deepEqual(d.children.map((x: { label: string }) => x.label).sort(), ['findOrder', 'toCents', 'transaction', 'updateStatus'])],
  ['impact.change-callout', 'callout', 'names both direct callers', d => assert.deepEqual(d.items[0], { k: 'Will break', t: 'chargeHandler, retryFailedCharges' })],
  ['impact.api-impact', 'flow', 'links the checkout consumer to the orders endpoint', d => assert.deepEqual(d.nodes.slice(1, 3), [{ label: 'CheckoutPage.tsx', note: 'consumer' }, { label: 'POST', note: '/orders' }])],

  ['quality.hotspots', 'hbar', 'ranks query by its eight callers', d => assert.deepEqual(d.items[0], { label: 'query', value: 8 })],
  ['quality.cycles', 'checklist', 'marks the acyclic import graph complete', d => assert.deepEqual(d.items, [{ text: 'No import cycles', done: true }])],
  ['quality.orphans', 'table', 'lists only the detached tool module', d => assert.deepEqual(d.rows, [['src/mcp/tools.ts', '14']])],
  ['quality.unresolved', 'kpi', 'separates unresolved calls from ambiguous ones', d => assert.deepEqual([d.value, d.delta], ['145', '0 ambiguous'])],
  ['quality.provenance', 'donut', 'counts all relation sources', d => assert.deepEqual(d.items.map((x: { value: number }) => x.value), [255, 15, 0])],
  ['quality.size-vs-callers', 'scatter', 'highlights the service with five importers', d => assert.deepEqual(d.points[0], { x: 38, y: 5, label: 'orders.ts', highlight: true })],
  ['quality.largest-files', 'ranking', 'disambiguates the payment service from its API namesake', d => assert.deepEqual(d.items[0], { label: 'payments.ts', note: 'src/services/payments.ts', score: 41 })],
  ['quality.fan-matrix', 'matrix', 'places query on the high fan-in axis', d => assert.deepEqual(d.items[0], { label: 'query', x: 0, y: 0.95 })],
  ['quality.unused-exports', 'table', 'locates the webhook registration in its API file', d => assert.ok(d.rows.some((r: string[]) => r[0] === 'POST /webhooks/stripe' && r[1] === 'src/api/payments.ts:26'))],
  ['quality.health', 'scorecard', 'scores test reach separately from cohesion', d => assert.deepEqual(d.items[2], { label: 'Test reach', score: 4 })],

  ['tests.test-reach', 'progress', 'distinguishes static reach from executed tests', d => assert.deepEqual([d.value, d.target, d.label.includes('static estimate')], [29, 70, true])],
  ['tests.untested-hotspots', 'ranking', 'prioritizes untested queries with eight callers', d => assert.deepEqual(d.items[0], { label: 'query', note: 'src/db/client.ts:6', score: 8 })],
  ['tests.tests-for', 'checklist', 'checks off the linked orders test', d => assert.deepEqual(d.items, [{ text: 'src/api/orders.test.ts', done: true }])],
  ['tests.test-files', 'hbar', 'retains both files named orders.test.ts', d => assert.deepEqual(d.items.filter((x: { label: string }) => x.label === 'orders.test.ts').map((x: { value: number }) => x.value), [2, 1])],
  ['tests.tested-by-subsystem', 'stackcols', 'splits the first API cluster into reached and unreached symbols', d => assert.deepEqual(d.series.map((s: { name: string, values: number[] }) => [s.name, s.values[0]]), [['Reached', 0], ['Not reached', 13]])],
  ['tests.test-map', 'tree', 'maps pricing tests to the pricing module', d => assert.ok(d.children.some((x: { label: string, children: string[] }) => x.label === 'pricing.test.ts' && x.children[0] === 'pricing.ts'))],
  ['tests.coverage-heat', 'heatmap', 'aligns the services row with function reach', d => assert.deepEqual([d.rows[1], d.cols[0], d.values[1][0]], ['src/services', 'Function', 0.9])],
  ['tests.test-gaps', 'callout', 'reports five untested routes', d => assert.match(d.items[1].t, /^5 untested routes/)],
  ['tests.test-kpi', 'kpi', 'reports the share of files identified as tests', d => assert.deepEqual([d.value, d.delta], ['4', '12% of files'])],
  ['tests.risk-untested', 'matrix', 'separates untested query from tested transaction', d => assert.deepEqual(d.items.slice(0, 2), [{ label: 'query', x: 0.2, y: 0.95 }, { label: 'transaction', x: 0.8, y: 0.625 }])],

  ['review.change-stats', 'stats', 'summarizes the changed files, lines, symbols and risk', d => assert.deepEqual(d.items.map((x: { value: string }) => x.value), ['3', '+19', '6', 'HIGH'])],
  ['review.severity', 'donut', 'groups the nine findings by severity', d => assert.deepEqual(d.items.map((x: { value: number }) => x.value), [2, 2, 3, 2])],
  ['review.merge-confidence', 'gauge', 'blocks a merge with critical findings', d => assert.deepEqual([d.value, d.max, d.label], [1, 5, 'Fix before merging'])],
  ['review.premerge', 'checklist', 'leaves documentation and risk checks open', d => assert.deepEqual(d.items.filter((x: { done: boolean }) => !x.done).map((x: { text: string }) => x.text), ['Docs that mention the change were updated', 'Graph risk is not HIGH'])],
  ['review.beyond-diff', 'table', 'finds the unchanged retry worker affected by payments', d => assert.ok(d.rows.some((r: string[]) => r[0] === 'retryFailedCharges' && r[1] === 'src/jobs/worker.ts:20'))],
  ['review.stale-docs', 'checklist', 'flags the idempotency decision for review', d => assert.match(d.items[0].text, /ADR-0003.*0003-idempotent-payments\.md/)],
  ['review.lanes', 'board', 'places both critical findings in the security lane', d => assert.deepEqual(d.columns.find((c: { title: string }) => c.title === 'Security').cards.map((x: { tag: string }) => x.tag), ['critical', 'critical', 'major'])],
  ['review.collisions', 'table', 'indicates low risk when areas are disjoint', d => assert.deepEqual(d.rows, [['Areas do not overlap', '', '', 'low']])],
  ['review.not-checked', 'callout', 'discloses that the tests were never executed', d => assert.match(d.items[0].t, /Tests were not run/)],
  ['review.changed-timeline', 'timeline', 'distinguishes a new refund method from edits to charge', d => assert.deepEqual(d.items.slice(1, 3).map((x: { when: string, title: string }) => [x.when, x.title]), [['modified', 'PaymentService.charge'], ['added', 'PaymentService.refundAll']])],

  ['prs.pr-files', 'treemap', 'sizes both payment files independently', d => assert.deepEqual(d.items.slice(0, 2), [{ label: 'payments.ts', value: 55 }, { label: 'payments.ts', value: 34 }])],
  ['prs.pr-subsystems', 'donut', 'groups three new symbols outside established clusters', d => assert.deepEqual(d.items.find((x: { label: string }) => x.label === 'new'), { label: 'new', value: 3 })],
  ['prs.pr-impact', 'stats', 'counts changed and reachable symbols, flows and tests', d => assert.deepEqual(d.items.map((x: { value: string }) => x.value), ['6', '12', '10', '1'])],
  ['prs.pr-queue', 'ranking', 'puts the services review ahead of database and API', d => assert.deepEqual(d.items.map((x: { label: string }) => x.label), ['src/services', 'src/db', 'src/api'])],
]
