import assert from 'node:assert/strict'
import { exerciseHost, hostArg } from './host.mjs'

// Tool calls as nodes of the AI Coding execution graph. A recorded session is injected into the running store and
// the real event reducer appends calls, so lanes, folds, keys, linking and settings are checked without a model
// provider. Pass web (the default: Chrome against the server on 3001, or OPENDEVV_BASE) or desktop (the Electron app).
const host = hostArg()

const call = (id, name, extra = {}) => ({
  type: 'tool', id: 'b_' + id, toolId: id, agent: 'builder', name, input: { path: 'src/' + id + '.ts' },
  state: 'done', output: '', ms: 40, at: Date.now(), ...extra,
})
const agentGraph = [{ id: 'agent', label: 'Agent', state: 'done' }, { id: 'qa', label: 'Evaluator', state: 'done' }]
const swarmGraph = [
  { id: 'lead', label: 'Lead', state: 'done' },
  { id: 'workers', label: 'Workers', state: 'done' },
  { id: 'integrate', label: 'Integrate', state: 'done' },
]

/** Replaces the active session's history with one finished turn and opens AI Coding. */
async function inject(page, tools, graph = agentGraph, strategy = 'solo') {
  await page.evaluate(({ tools, graph, strategy }) => {
    const st = window.__opendevv
    const s = st.session
    s.turns = [{
      id: 't1', cpId: 'c1', text: 'Fix the login form', steps: {}, skills: [], memories: [], graph,
      status: 'done', strategy, ms: 4200, usage: { in: 0, out: 0, cost: 0 },
    }]
    s.blocks = [{ type: 'user', id: 'b_user', cpId: 'c1', text: 'Fix the login form', at: Date.now() }, ...tools]
    s.status = 'done'
    Object.assign(st.eui, { sel: null, hover: null, flash: null, follow: false, expandedGroups: {} })
    st.goE('code')
    st.changed()
  }, { tools, graph, strategy })
}

const node = (page, key) => page.locator(`[data-gnode="${key}"]`)
const styleOf = (page, selector, prop) => page.locator(selector).first().evaluate((el, p) => el.style[p], prop)

async function exercise(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  try {
    // Load again at the measured size with the listeners in place, so errors during start-up count too.
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.reload()
    await page.waitForFunction(() => window.__opendevv?.ready)

    // parallel reads fan out into lanes; a failed call has a red ring; pills name the batch, the exit code, approval
    await inject(page, [
      call('a', 'read_file', { batch: 'k' }),
      call('b', 'read_file', { batch: 'k' }),
      call('c', 'search', { batch: 'k', input: { query: 'login' }, output: 'src/a.ts:3: login' }),
      call('d', 'edit_file', { meta: { approved: true, add: 4, del: 1 } }),
      call('e', 'run_command', { input: { command: 'npm test' }, output: 'exit 1\nfail: login form' }),
      call('f', 'read_file', { state: 'failed', output: 'ENOENT' }),
    ])
    await node(page, 't1:tool:a').waitFor()
    const box = key => node(page, key).boundingBox()
    // Measure cards at rest: away from the pointer (hover lifts a card 2 px) and after the pop-in animation. The canvas
    // scale puts card edges on sub-pixel offsets, so rows are compared within 2 px rather than by rounded pixels.
    const settle = async () => {
      await page.mouse.move(1, 1)
      await page.waitForTimeout(450)
    }
    const near = (p, q) => Math.abs(p - q) <= 2
    await settle()
    const [a, b, c] = await Promise.all(['t1:tool:a', 't1:tool:b', 't1:tool:c'].map(box))
    assert.ok(near(a.y, b.y) && near(b.y, c.y), `parallel calls share a row: ${a.y}, ${b.y}, ${c.y}`)
    assert.ok(a.x + a.width <= b.x && b.x + b.width <= c.x, 'lanes sit side by side')
    for (const text of ['3 parallel reads', 'approved', 'exit 1']) await page.getByText(text, { exact: true }).first().waitFor()
    assert.match(await styleOf(page, '[data-gnode="t1:tool:f"] [data-block]', 'boxShadow'), /var\(--e-red\)/)
    await page.getByText(/steps · 6 tool calls$/).waitFor()
    // transcript rows draw each call's glossy tool object (its SVG icon where WebGL runs in software)
    for (const [id, obj] of [['e', 't-shell'], ['c', 't-grep'], ['d', 't-edit']])
      await page.locator(`[data-block="b_${id}"]:not([role]) [data-obj="${obj}"]`).waitFor()
    // hover cards: a command shows its command line, an edit its diffstat
    await node(page, 't1:tool:e').hover()
    await page.locator('[data-hover-cmd]').getByText('$ npm test', { exact: true }).waitFor()
    await node(page, 't1:tool:d').hover()
    const diffstat = page.locator('[data-hover-diff]')
    await diffstat.getByText('+4', { exact: true }).waitFor()
    assert.deepEqual([await diffstat.getByText('−1', { exact: true }).count(), await page.locator('[data-hover-cmd]').count()], [1, 0])
    await page.mouse.move(1, 1)
    // a press on the canvas's scrollbar (the scroller itself) pauses follow-live like the wheel; a press on a card does not
    const press = selector => page.evaluate(sel => {
      const el = document.querySelector(sel)
      for (const [type, buttons] of [['pointerdown', 1], ['pointerup', 0]])
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, buttons }))
    }, selector)
    await page.evaluate(() => window.__opendevv.followLive())
    await press('[data-gnode="t1:tool:a"] [data-block]')
    assert.equal(await page.evaluate(() => window.__opendevv.eui.follow), true, 'a press on a card keeps following')
    await press('[data-graph-scroll]')
    assert.equal(await page.evaluate(() => window.__opendevv.eui.follow), false, 'dragging the scrollbar pauses following')
    await page.getByRole('button', { name: 'Follow live', exact: true }).waitFor()

    // graph → row: a tool node opens the inspector and its activity row; row → graph: "Show in graph"
    await node(page, 't1:tool:e').click()
    await page.getByText('Run npm test', { exact: true }).first().waitFor()
    const row = page.locator('[data-block="b_e"]').filter({ hasText: 'fail: login form' })
    await row.waitFor()
    await row.getByRole('button', { name: 'Show in graph' }).click()
    assert.equal(await page.evaluate(() => window.__opendevv.eui.flash), 't1:tool:e')
    await page.waitForFunction(() => window.__opendevv.eui.flash === null, null, { timeout: 5000 })

    // Normal/Verbose transcript: verbose opens every tool row with all of its arguments and its whole output
    const long = 'line '.repeat(900) + 'END OF OUTPUT'
    await inject(page, [call('v', 'run_command', { input: { command: 'npm run lint', cwd: 'web' }, output: long })])
    const vrow = page.locator('[data-block="b_v"]:not([role])')
    await vrow.waitFor()
    const verbose = page.getByRole('button', { name: 'Verbose tool calls' })
    assert.equal(await verbose.getAttribute('aria-pressed'), 'false')
    assert.equal(await vrow.locator('[data-tool-args]').count(), 0, 'normal rows start closed')
    await verbose.click()
    await page.getByRole('button', { name: 'Verbose tool calls', pressed: true }).waitFor()
    assert.equal(await vrow.locator('[data-tool-args] pre').textContent(), 'command: npm run lint\ncwd: web')
    await vrow.getByText(/END OF OUTPUT$/).waitFor()
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('opendevv.settings')).transcript), 'verbose')
    await verbose.click()
    await page.getByRole('button', { name: 'Verbose tool calls', pressed: false }).waitFor()
    await vrow.locator('[data-tool-args]').waitFor({ state: 'detached' })

    // keyed rows: inserting a call before a node keeps that node's 3D object slot mounted. On software WebGL the slot's
    // canvas gives way to a flat icon a frame after it mounts, so the slot is kept only once it is in its final form.
    await inject(page, [call('a1', 'read_file'), call('q1', 'run_command', { agent: 'evaluator', input: { command: 'npm test' }, output: 'exit 0' })])
    const keep = page.locator('[data-gnode="t1:tool:q1"] [data-obj]')
    await keep.waitFor()
    await page.waitForFunction(() => !window.X3G?.softwareGL?.() || !!document.querySelector('[data-gnode="t1:tool:q1"] [data-fallback]'))
    await keep.evaluate(el => { window.__keptSlot = el })
    await page.evaluate(() => {
      const st = window.__opendevv
      const s = st.session
      s.run = { id: 'r1', cpId: 'c0', strategy: 'solo', lanes: {}, usage: {}, graph: { nodes: [] }, scores: [] }
      st.onEvent(s, { type: 'tool', id: 'a2', agent: 'builder', name: 'read_file', input: { path: 'src/a2.ts' }, state: 'running', at: Date.now() })
    })
    await node(page, 't1:tool:a2').waitFor()
    assert.ok(await page.evaluate(() => document.querySelector('[data-gnode="t1:tool:q1"] [data-obj]') === window.__keptSlot))

    // swarm workers become lanes between the lead and the integrator
    await inject(page, [
      call('w1', 'read_file', { agent: 'worker:A' }),
      call('w2', 'edit_file', { agent: 'worker:B', state: 'failed', output: 'conflict' }),
      call('w3', 'edit_file', { agent: 'worker:A' }),
    ], swarmGraph, 'swarm')
    await node(page, 't1:lane:worker:A').waitFor()
    await settle()
    const [la, lb] = await Promise.all(['t1:lane:worker:A', 't1:lane:worker:B'].map(box))
    assert.ok(near(la.y, lb.y), `worker lanes share a row: ${la.y}, ${lb.y}`)
    assert.ok(la.x + la.width <= lb.x)
    await page.getByText('2 workers in parallel', { exact: true }).waitFor()
    const [lead, integ] = await Promise.all(['t1:lead', 't1:integrate'].map(box))
    assert.ok(lead.y < la.y && la.y < integ.y, 'lead → workers → integrate')

    // folds: more than six finished reads fold into +N, which expands in place, from the keyboard too
    await inject(page, Array.from({ length: 10 }, (_, i) => call('r' + i, 'read_file')))
    await page.getByText('+7 reads', { exact: true }).waitFor()
    const fold = page.getByRole('button', { name: 'Show 7 more finished reads' })
    assert.equal(await fold.getAttribute('aria-expanded'), 'false')
    await fold.focus()
    await page.keyboard.press('Enter')
    await node(page, 't1:tool:r0').waitFor()
    const unfold = page.getByRole('button', { name: 'Fold 7 finished reads' })
    assert.equal(await unfold.getAttribute('aria-expanded'), 'true')
    await unfold.focus()
    await page.keyboard.press(' ')
    await node(page, 't1:tool:r0').waitFor({ state: 'detached' })
    await node(page, 't1:tool:r9').locator('[role="button"]').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => window.__opendevv.eui.sel), 't1:tool:r9')
    await page.evaluate(() => window.__opendevv.selectNode(null))

    // the Compact graph setting keeps today's chips
    const compact = page.getByRole('button', { name: 'Compact graph' })
    await compact.click()
    await page.getByRole('button', { name: 'Compact graph', pressed: true }).waitFor() // renders are batched to the next frame
    await node(page, 't1:tool:r9').waitFor({ state: 'detached' })
    await page.getByText(/steps · 1 tool group$/).waitFor()
    await compact.click()
    await node(page, 't1:tool:r9').waitFor()

    // the in-app reduced-motion setting reaches the 3D objects
    assert.equal(await page.evaluate(() => (window.__opendevv.set('motion', 'reduced'), window.OPENDEVV_REDUCED_MOTION)), true)
    assert.equal(await page.evaluate(() => (window.__opendevv.set('motion', 'full'), window.OPENDEVV_REDUCED_MOTION)), false)

    // 300 calls: windowed rendering mounts a slice and a render stays inside the frame budget
    const many = Array.from({ length: 300 }, (_, i) => call('n' + i, ['read_file', 'edit_file', 'run_command'][i % 3], i % 9 < 3 ? { batch: 'b' + Math.floor(i / 9) } : {}))
    await inject(page, many)
    await page.locator('[data-gnode^="t1:tool:"]').first().waitFor()
    const measure = () => page.evaluate(() => new Promise(resolve => {
      const t0 = performance.now()
      window.__opendevv.changed()
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({
        ms: performance.now() - t0,
        mounted: document.querySelectorAll('[data-gnode^="t1:tool:"]').length,
      })))
    }))
    // A busy CI runner can stall any one render, so the fastest of three counts: a slow render is slow every time.
    const timings = [await measure(), await measure(), await measure()]
    for (const { mounted } of timings) assert.ok(mounted > 0 && mounted < 300, `windowed: ${mounted} of 300 tool nodes mounted`)
    const ms = Math.min(...timings.map(t => t.ms))
    assert.ok(ms < 250, `renders took ${timings.map(t => t.ms.toFixed(0)).join(', ')} ms`)
    const scroller = page.locator('[data-graph-scroll]')
    await scroller.evaluate(el => el.scrollTo({ top: el.scrollHeight }))
    await node(page, 't1:tool:n299').waitFor()

    assert.deepEqual(errors, [])
    console.info('PASS tool graph (' + host + ') · lanes, failure ring, pills, linking, verbose rows, glossy rows, hover cards, scrollbar pause, keys, workers, folds, compact, motion, 300 calls in', ms.toFixed(0), 'ms')
  } catch (error) {
    console.error(errors)
    throw error
  }
}

await exerciseHost(host, exercise)
