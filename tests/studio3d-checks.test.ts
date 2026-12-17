import assert from 'node:assert/strict'
import test from 'node:test'
import { quality, sizeOf, FLOOR_KITS, type Stats } from '../packages/extras/src/studio3d/inspect'

// The 3D Studio's per-asset checks (inspector) share their rules with the Diagnostics panel's scale report.
const stats = (w: number, h: number, d: number, minY = 0): Stats => ({
  meshes: 1, visibleMeshes: 1, tris: 1200, visibleTris: 1200, verts: 900, materials: 3, textures: [],
  bbox: {w, h, d, minY, maxY: minY + h, cx: 0, cz: 0},
  missingNormals: 0, badNormals: 0, nanPositions: 0, degenerate: 0, sampled: 200,
})
const level = (kit: string, s: Stats, id: string, median?: number) => quality(s, kit, 'web', median).find((c) => c.id === id)?.level

test('Pivot at the feet is checked for the robots, which stand on the floor', () => {
  assert.deepEqual(FLOOR_KITS, ['robots'])
  assert.equal(level('robots', stats(0.42, 0.81, 0.3), 'pivot'), 'ok')
  // a broom held 4 cm under the floor the robot stands on
  assert.equal(level('robots', stats(0.42, 0.85, 0.3, -0.043), 'pivot'), 'warn')
  assert.equal(level('robots', stats(0.42, 0.85, 0.3, 0.011), 'pivot'), 'ok')
})

test('Objects shown over a contact shadow are not held to a pivot at the feet', () => {
  for (const kit of ['utility', 'tool', 'mcp', 'glossy', 'import']) {
    const checks = quality(stats(0.4, 0.3, 0.3, 0.055), kit, 'web')
    assert.equal(checks.find((c) => c.id === 'pivot'), undefined, kit)
    assert.ok(checks.some((c) => c.id === 'normals') && checks.some((c) => c.id === 'budget'), kit)
  }
})

test('Scale compares the longest side, so an object lying flat is not measured by its thickness', () => {
  // a standing robot measures its height, a chip lying flat its width
  assert.equal(sizeOf(stats(0.42, 0.81, 0.3)), 0.81)
  assert.equal(sizeOf(stats(0.4, 0.08, 0.3)), 0.4)
  assert.equal(level('utility', stats(0.4, 0.08, 0.3), 'scale', 0.4), 'ok')
  assert.equal(level('robots', stats(0.42, 0.81, 0.3), 'scale', 0.81), 'ok')
  // an asset built at the wrong scale is still caught, either way
  assert.equal(level('robots', stats(0.9, 1.8, 0.7), 'scale', 0.81), 'warn')
  assert.equal(level('utility', stats(0.12, 0.03, 0.1), 'scale', 0.4), 'warn')
  // no median yet (the scale report has not run): no scale row
  assert.equal(level('utility', stats(0.4, 0.08, 0.3), 'scale'), undefined)
})
