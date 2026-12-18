import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { runInThisContext } from 'node:vm'
import * as THREE from 'three'

// kit(), stage() and nring() moved out of opendevv-gl-utility.js into the shared opendevv-gl-stage.js. The move must
// leave the 100 utility objects exactly as they were. Each object is built on the live engine and posed at a spread
// of progress values. Every node's path, kind, vertex count, visibility, position, rotation and scale, and the
// object's framing, feed one SHA-256 per object. tests/fixtures/stage-transforms.json holds the hashes of the utility
// file as it was before the move. The stage and utility files of today must hash the same. With git history at hand,
// the earlier file is also rebuilt and compared directly, which checks the recording as well. To record it again:
// OPENDEVV_RECORD_STAGE=1 node --import tsx --test tests/stage-transforms.test.ts
const BEFORE = '96954b25dae95c90ceb1a97dab682778b17043ae47a54bf2f482129dc74a5bca'
const FIXTURE = 'tests/fixtures/stage-transforms.json'
const DIR = 'packages/visuals/assets/3d/'

// Node has no GPU: the WebGL renderer and PMREM generator are stand-ins, as in tests/x3g-engine.test.ts. Canvases
// accept and ignore 2D calls; transforms never depend on them.
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1 }) as any
const canvas = (): any => ({
  width: 300, height: 150, clientWidth: 0, clientHeight: 0, isConnected: true,
  getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
})
Object.assign(globalThis, {
  window: win,
  document: { createElement: () => canvas() },
  location: { href: 'http://127.0.0.1/' + DIR + 'opendevv-gl-utility.js' },
  Image: class { onload = null; onerror = null; src = '' },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
})
class Renderer {
  domElement = new EventTarget()
  setPixelRatio() {}
  setSize() {}
  setClearColor() {}
  getContext() { return {} }
}
class Pmrem {
  fromScene() { return { texture: new THREE.Texture() } }
  dispose() {}
}
win.__X3G_THREE = { ...THREE, WebGLRenderer: Renderer, PMREMGenerator: Pmrem }
runInThisContext(readFileSync(DIR + 'explainer-gl.js', 'utf8'), { filename: 'explainer-gl.js' })
const X = win.X3G

// Progress samples across the take (rest pose, build-up, impact at 30-50 %, settle), plus one idle moment.
const SAMPLES: [number, number][] = [...Array.from({ length: 9 }, (_, i) => [i / 8, i / 8] as [number, number]), [1.3 / 2.6, 0]]
const fixed = (x: number) => (Math.abs(x) < 5e-7 ? 0 : x).toFixed(6)

function pose(node: any, path: string, rows: string[]) {
  const g = node.geometry?.attributes?.position?.count ?? '-'
  const { position: p, quaternion: q, scale: s } = node
  rows.push([path, node.type, g, node.visible ? 1 : 0, ...[p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z].map(fixed)].join(' '))
  node.children.forEach((child: any, i: number) => pose(child, path + '/' + i + ':' + child.name, rows))
}

/** Loads the given classic scripts over a clean utility set and returns one hash per utility object. */
async function hashes(sources: [string, string][]) {
  await X.ready
  for (const id of Object.keys(X.defs)) if (X.defs[id].group === 'utility') delete X.defs[id]
  delete win.OPENDEVV_STAGE
  for (const [filename, code] of sources) runInThisContext(code, { filename })
  const out: Record<string, string> = {}
  for (const id of Object.keys(X.defs).filter((id) => X.defs[id].group === 'utility').sort()) {
    const v = X.view(id)
    const d = v.d
    const rows = [JSON.stringify([d.fit, d.yaw, d.sway, d.dur])]
    for (const [k, p] of SAMPLES) {
      v.made.update(k * d.dur, p, v)
      pose(v.made.root, v.made.root.name, rows)
    }
    v.dispose()
    out[id] = createHash('sha256').update(rows.join('\n')).digest('hex')
  }
  return out
}
const file = (name: string): [string, string] => [name, readFileSync(DIR + name, 'utf8')]
const recorded = () => JSON.parse(readFileSync(FIXTURE, 'utf8')).objects

test('the shared stage leaves every utility object posed as it was before the move', async () => {
  const now = await hashes([file('opendevv-gl-stage.js'), file('opendevv-gl-utility.js')])
  assert.equal(Object.keys(now).length, 100)
  assert.deepEqual(now, recorded(), 'Objects whose transforms changed have different hashes')
})

test('the recorded hashes are those of the utility file before the move', async (t) => {
  let before: string
  try {
    before = execFileSync('git', ['show', BEFORE + ':' + DIR + 'opendevv-gl-utility.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    t.skip('this checkout has no history before the move (a shallow clone)')
    return
  }
  assert.ok(!before.includes('OPENDEVV_STAGE'), 'the earlier file has its own kit and stage')
  const then = await hashes([['opendevv-gl-utility.js@' + BEFORE.slice(0, 7), before]])
  assert.equal(Object.keys(then).length, 100)
  if (process.env.OPENDEVV_RECORD_STAGE === '1') {
    const objects = JSON.stringify(then, null, 2).replace(/\n/g, '\n  ')
    writeFileSync(FIXTURE, `{\n  "source": "${BEFORE}:${DIR}opendevv-gl-utility.js",\n  "samples": ${JSON.stringify(SAMPLES)},\n  "objects": ${objects}\n}\n`)
  }
  assert.deepEqual(then, recorded())
  const now = await hashes([file('opendevv-gl-stage.js'), file('opendevv-gl-utility.js')])
  assert.deepEqual(now, then, 'Objects whose transforms changed have different hashes')
})
