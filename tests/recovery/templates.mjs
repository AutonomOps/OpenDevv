// Execute the emitted page with the same local React assets as the web build.
// No fixture controller or renderer probe is bundled into product pages.
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { compileTemplates } from '@opendevv/template-compiler'

const main = `<x-dc>
  <input id="outside" aria-label="Other notes">
  <sc-if value="{{ visible }}">
    <dc-import name="Status" label="{{ label }}" />
    <svg viewBox="{{ box }}" aria-label="{{ label }}"><path stroke-width="{{ size }}"></path></svg>
    <sc-for list="{{ groups }}" as="group">
      <section><h2>{{ group.label }}</h2>
        <sc-for list="{{ group.rows }}" as="row" key="{{ row.id }}">
          <label>{{ group.label }} / {{ row.name }}<input data-row="{{ row.id }}"></label>
        </sc-for>
      </section>
    </sc-for>
  </sc-if>
</x-dc>
<script data-dc-script>
class Component extends DCLogic {
  componentDidMount() {
    window.show = state => new Promise(resolve => this.setState({ state }, resolve))
  }
  renderVals() { return this.state.state || {} }
}
</script>`

const status = `<x-dc><output>{{ label }}</output></x-dc>
<script data-dc-script>
class Component extends DCLogic {
  componentDidMount() { window.events.push('mounted ' + this.props.label) }
  componentDidUpdate(previous) { window.events.push('updated ' + previous.label + ' to ' + this.props.label) }
  componentWillUnmount() { window.events.push('unmounted ' + this.props.label) }
}
</script>`

const rows = [{ id: 0, name: 'Review' }, { id: 'docs', name: 'Document' }]
const state = { visible: true, box: '0 0 20 20', label: 'Ready', size: 2, groups: [{ label: 'Tasks', rows }] }
const directory = await mkdtemp(join(tmpdir(), 'opendevv-render-'))
let browser
try {
  await mkdir(join(directory, 'vendor'))
  for (const file of ['react.js', 'react-dom.js']) {
    await copyFile(new URL('../../apps/web/dist/vendor/' + file, import.meta.url), join(directory, 'vendor', file))
  }
  await writeFile(join(directory, 'Board.dc.html'), main)
  await writeFile(join(directory, 'Status.dc.html'), status)
  await compileTemplates({ root: directory })
  browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => { window.events = [] })
  await page.goto(pathToFileURL(join(directory, 'Board.dc.html')).href)
  await page.locator('#outside').fill('untouched')

  const update = next => page.evaluate(value => window.show(value), next)
  async function snapshot() {
    return page.evaluate(() => ({
      nested: [...document.querySelectorAll('section label')].map(label => label.textContent),
      branch: document.querySelectorAll('svg').length,
      attrs: [document.querySelector('svg')?.getAttribute('viewBox') ?? null,
        document.querySelector('svg')?.getAttribute('aria-label') ?? null,
        document.querySelector('path')?.getAttribute('stroke-width') ?? null],
      lifecycle: window.events.slice(),
      neighbor: document.querySelector('#outside').value,
    }))
  }

  await update(state)
  await page.locator('output').waitFor()
  const start = await snapshot()
  assert.deepEqual(start.nested, ['Tasks / Review', 'Tasks / Document'])
  assert.deepEqual(start.attrs, ['0 0 20 20', 'Ready', '2'])
  assert.equal(start.branch, 1)
  assert.deepEqual(start.lifecycle, ['mounted Ready'])

  // A DOM-owned draft must follow its logical row, including numeric key zero.
  const first = page.locator('[data-row="0"]')
  await first.fill('pending')
  const drafts = () => page.locator('label input').evaluateAll(nodes => nodes.map(n => [n.dataset.row, n.value]))
  await page.locator('[data-row="docs"]').fill('guide')
  const initial = await drafts()
  assert.deepEqual(initial, [['0', 'pending'], ['docs', 'guide']])
  await update({ ...state, label: 'Moved', groups: [{ label: 'Tasks', rows: rows.toReversed() }] })
  const moved = await drafts()
  assert.deepEqual(moved, [['docs', 'guide'], ['0', 'pending']])
  await update({ visible: true })
  const missing = await snapshot()
  assert.deepEqual(missing.nested, [])
  assert.deepEqual(missing.attrs, [null, null, null])
  const absent = await drafts()
  assert.deepEqual(absent, [])
  await update({})
  const hidden = await snapshot()
  assert.equal(hidden.branch, 0)
  assert.deepEqual(hidden.lifecycle, ['mounted Ready', 'updated Ready to Moved', 'updated Moved to undefined', 'unmounted undefined'])
  await update(state)
  await page.locator('output').waitFor()
  const restored = await snapshot()
  assert.deepEqual(restored.nested, start.nested)
  assert.equal(restored.branch, 1)
  assert.deepEqual(restored.attrs, start.attrs)
  assert.deepEqual(restored.lifecycle, [...hidden.lifecycle, 'mounted Ready'])
  const reset = await drafts()
  assert.deepEqual(reset, [['0', ''], ['docs', '']])
  // Mixed IDs must stay unique even when a producer omits or repeats an ID.
  const keys = await page.evaluate(() => {
    const { each } = window.OpenDevvTemplates
    const list = [0, '0', null, 0, {}, ''].map(id => ({ id }))
    const read = identity => each(1, {}, list, 'entry', () => [], identity).props.children.map(el => el.key)
    return { explicit: read(scope => scope.entry.id), positional: read() }
  })
  assert.equal(new Set(keys.explicit).size, keys.explicit.length)
  assert.deepEqual(keys.positional, ['0', '1', '2', '3', '4', '5'])
  const neighbors = [start, missing, hidden, restored].map(s => s.neighbor)
  assert.deepEqual(neighbors, Array(4).fill('untouched'))
  assert.deepEqual(errors, [])
  assert.equal(await page.locator('.sc-logic-error').count(), 0)
  console.log(JSON.stringify({ runtime: await page.evaluate(() => navigator.userAgent),
    start, moved, missing, hidden, restored, initial, absent, reset, keys, neighbors }))
} finally {
  try { await browser?.close() } finally { await rm(directory, { recursive: true, force: true }) }
}
