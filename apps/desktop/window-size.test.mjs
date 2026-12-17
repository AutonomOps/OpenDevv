import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultWindowSize } from './window-size.mjs'

test('a fresh window fits the available desktop before native placement', () => {
  assert.deepEqual(defaultWindowSize({ width: 1024, height: 681 }), { width: 992, height: 649 })
  assert.deepEqual(defaultWindowSize({ width: 1280, height: 1000 }), { width: 1248, height: 940 })
  assert.deepEqual(defaultWindowSize({ width: 1600, height: 800 }), { width: 1480, height: 768 })
})

test('successive fallback sizes track changes to the work area on the same display', () => {
  const area = { width: 1024, height: 682 }
  const first = defaultWindowSize(area)
  area.height = 684
  assert.deepEqual(defaultWindowSize(area), { width: 992, height: 652 })
  assert.deepEqual(first, { width: 992, height: 650 })
})

test('placement respects the workspace minimum and preserves defaults that fit', () => {
  assert.deepEqual(defaultWindowSize({ width: 800, height: 580 }), { width: 900, height: 600 })
  assert.deepEqual(defaultWindowSize({ width: 912, height: 616 }), { width: 900, height: 600 })
  assert.deepEqual(defaultWindowSize({ width: 1480, height: 940 }), { width: 1480, height: 940 })
  assert.deepEqual(defaultWindowSize({ width: 1920, height: 1080 }), { width: 1480, height: 940 })
})
