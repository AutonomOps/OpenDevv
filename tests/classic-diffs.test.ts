import assert from 'node:assert/strict'
import test from 'node:test'
import { rowsFor } from '../packages/renderer/src/classic/diffs'

test('diff rows track both same-length edits and the requested row limit', () => {
  const key = 'c:manual.js'
  const initial = rowsFor(key, 'base', 'left')
  assert.ok(initial.some(row => row.s === 'left'))
  const changed = rowsFor(key, 'base', 'rite')
  assert.ok(changed.some(row => row.s === 'rite'))
  assert.ok(!changed.some(row => row.s === 'left'))
  const other = rowsFor(key, 'else', 'rite')
  assert.ok(other.some(row => row.s === 'else'))
  assert.equal(rowsFor(key, 'else', 'rite', 1).length, 1)
  assert.deepEqual(rowsFor(key, 'else', 'rite'), other)
})
