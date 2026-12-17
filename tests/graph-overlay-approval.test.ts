import assert from 'node:assert/strict'
import test from 'node:test'
import { OpenDevvStore } from '../packages/renderer/src/app/OpenDevvStore'

// The graph lookup opens its overlay over the transcript by itself (not pinned) at the start of a run. An approval
// card that appears under it must stay reachable, also when the overlay counts as hovered.
function app(gx: Record<string, unknown>) {
  const store = Object.assign(Object.create(OpenDevvStore.prototype), {
    eui: { gx: { open: true, mode: 'lookup', ...gx } }, ui: {}, approvals: {},
    changed() {}, autoscroll() {}, notify() {},
  })
  store.sessions = [{ id: 'one', blocks: [] }, { id: 'two', blocks: [] }]
  store.activeId = 'one'
  return store
}
const edit = { tool: 'edit_file', path: 'index.html' }

test('an approval card closes the overlay the run opened by itself, even while it counts as hovered', () => {
  const store = app({ pinned: false, hover: true })
  store.requestApproval(store.sessions[0], edit)
  assert.equal(store.sessions[0].blocks.at(-1).type, 'approval')
  assert.equal(store.eui.gx.open, false)
  assert.equal(store.eui.gx.hover, false)
})

test('a pinned overlay, or an approval in another session, leaves the overlay open', () => {
  const pinned = app({ pinned: true })
  pinned.requestApproval(pinned.sessions[0], edit)
  assert.equal(pinned.eui.gx.open, true, 'the user opened or pinned it')
  const elsewhere = app({ pinned: false })
  elsewhere.requestApproval(elsewhere.sessions[1], edit)
  assert.equal(elsewhere.eui.gx.open, true, 'the card is not in this transcript')
})
