import test from 'node:test'
import assert from 'node:assert/strict'
import { composerMethods } from '../packages/renderer/src/store/composer'

test('the starter defers to a newer selection, edit or focus change', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const button = {}
  const doc = { activeElement: button }
  const input = {
    ownerDocument: doc, value: '', selection: [0, 0],
    focus() { doc.activeElement = this },
    setSelectionRange(start: number, end: number) { this.selection = [start, end] },
  }
  const store = {
    ...composerMethods, inputRef: { current: input }, composer: '', disposed: false,
    mode: 'plan', strategy: 'harness', changed() { input.value = this.composer },
  }
  const start = () => {
    doc.activeElement = button
    store.useExample({ title: 'Profile', desc: 'One request', strategy: 'solo' })
  }
  start()
  t.mock.timers.runAll()
  assert.equal(doc.activeElement, input)
  assert.deepEqual(input.selection, [input.value.length, input.value.length])
  assert.deepEqual([store.strategy, store.mode], ['solo', 'ask'])

  start()
  input.focus()
  input.setSelectionRange(0, input.value.length)
  t.mock.timers.runAll()
  assert.deepEqual(input.selection, [0, input.value.length])

  start()
  const other = {}
  doc.activeElement = other
  t.mock.timers.runAll()
  assert.equal(doc.activeElement, other)

  start()
  store.composer = 'Replacement task'
  t.mock.timers.runAll()
  assert.equal(doc.activeElement, button)
  start()
  store.inputRef.current = { ...input }
  t.mock.timers.runAll()
  assert.equal(doc.activeElement, button)
  start()
  store.disposed = true
  t.mock.timers.runAll()
  assert.equal(doc.activeElement, button)
})
