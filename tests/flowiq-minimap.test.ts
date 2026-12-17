import assert from 'node:assert/strict'
import test from 'node:test'
import { visibleArea } from '../packages/extras/src/flowiq/minimap'

test('FlowIQ minimap follows the inverse of the canvas pan and zoom', () => {
  const drawing = { w: 900, h: 1300 }
  const viewport = { w: 600, h: 400 }
  assert.deepEqual(visibleArea(drawing, viewport, { k: 2, x: -300, y: -80 }),
    { x: 150, y: 40, width: 300, height: 200 })
  assert.deepEqual(visibleArea(drawing, viewport, { k: .5, x: 40, y: -400 }),
    { x: 0, y: 800, width: 900, height: 500 })
})

test('FlowIQ minimap clips edges when the diagram is smaller or fully off screen', () => {
  const drawing = { w: 160, h: 160 }
  const viewport = { w: 600, h: 400 }
  assert.deepEqual(visibleArea(drawing, viewport, { k: 1, x: 220, y: 120 }),
    { x: 0, y: 0, width: 160, height: 160 })
  assert.deepEqual(visibleArea(drawing, viewport, { k: 1, x: -200, y: 600 }),
    { x: 160, y: 0, width: 0, height: 0 })
  assert.deepEqual(visibleArea(drawing, viewport, { k: 2, x: 510, y: -160 }),
    { x: 0, y: 80, width: 45, height: 80 })
})
