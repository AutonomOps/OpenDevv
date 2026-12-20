import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInThisContext } from 'node:vm'
import * as THREE from 'three'

// The glossy engine (assets/3d/explainer-gl.js), the shared stage, the tool and MCP packs and the legacy mascot are
// classic scripts. They run here against real three.js. Node has no GPU, so the WebGL renderer and PMREM generator
// are stand-ins. Canvases record their 2D calls, and the test loads or fails each Image by hand.
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1 }) as any
const images: any[] = []
const queue: ((now: number) => void)[] = []
let clock = 1000
function canvas(): any {
  const calls: unknown[][] = []
  const g = new Proxy({}, {
    get: (_t, k) => (...a: unknown[]) => calls.push([k, ...a]),
    set: (_t, k, v) => { calls.push(['=' + String(k), v]); return true },
  })
  return { width: 300, height: 150, clientWidth: 0, clientHeight: 0, isConnected: true, calls, getContext: () => g }
}
Object.assign(globalThis, {
  window: win,
  document: { createElement: () => canvas() },
  location: { href: 'http://127.0.0.1/assets/3d/opendevv-gl-mcp.js' },
  Image: class { onload: (() => void) | null = null; onerror: (() => void) | null = null; src = ''; constructor() { images.push(this) } },
  requestAnimationFrame: (fn: (now: number) => void) => queue.push(fn),
  cancelAnimationFrame: () => {},
})
const flush = (frames = 1) => {
  for (let i = 0; i < frames; i++) { clock += 40; queue.splice(0).forEach((fn) => fn(clock)) }
}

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
const run = (file: string) => runInThisContext(readFileSync('packages/visuals/assets/3d/' + file, 'utf8'), { filename: file })
;['explainer-gl.js', 'opendevv-gl-stage.js', 'opendevv-gl-tools.js', 'opendevv-gl-mcp.js'].forEach(run)
const X = win.X3G
const texts = (c: any) => c.calls.filter((k: unknown[]) => k[0] === 'fillText').map((k: unknown[]) => k[1])

test('X3G.softwareGL names the renderer before the engine starts, from one context it releases at once', () => {
  const doc = (globalThis as any).document
  const create = doc.createElement
  const UNMASKED = 0x9246
  let contexts = 0
  let released = 0
  doc.createElement = () => ({
    getContext: () => {
      contexts++
      return {
        getExtension: (name: string) =>
          name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: UNMASKED }
          : name === 'WEBGL_lose_context' ? { loseContext: () => { released++ } }
          : null,
        getParameter: (p: number) =>
          p === UNMASKED ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' : null,
      }
    },
  })
  try {
    assert.equal(X.softwareGL(), true)
    assert.equal(X.softwareGL(), true)
    assert.deepEqual({ contexts, released }, { contexts: 1, released: 1 }, 'one probe, released at once, then remembered')
    assert.equal(X.K, undefined, 'asking did not start the engine')
  } finally {
    doc.createElement = create
  }
})

test('X3G.view starts the engine and returns null until it is ready, instead of throwing', async () => {
  assert.equal(X.K, undefined, 'nothing has started the engine yet')
  assert.equal(X.view('t-kill'), null)
  await X.ready
  assert.ok(X.K, 'the first view started the engine')
  assert.equal(X.softwareGL(), false, 'once started, the engine\'s own reading answers')
  const v = X.view('t-kill')
  assert.ok(v && v.scene)
  v.dispose()
})

test('disposing a view frees its instanced meshes as well', async () => {
  await X.ready
  const v = X.view('t-kill')
  const instanced: any[] = []
  v.scene.traverse((n: any) => { if (n.isInstancedMesh) instanced.push(n) })
  assert.ok(instanced.length >= 2, 'the stage confetti is instanced')
  let freed = 0
  instanced.forEach((n) => n.addEventListener('dispose', () => freed++))
  v.dispose()
  assert.equal(freed, instanced.length)
})

test('an MCP tile whose mark cannot load shows its initial, on tiles built later too', async () => {
  await X.ready
  win.OPENDEVV_LOGOS = { github: { src: 'assets/logos/github.svg' } }
  const ready: string[] = []
  const onReady = (e: any) => ready.push(e.detail.id)
  win.addEventListener('x3g-asset-ready', onReady)
  const face = (view: any) => view.scene.getObjectByName('mark').material.map.image
  const v = X.view('m-github')
  assert.equal(images.length, 1)
  assert.deepEqual(texts(face(v)), [], 'blank while the mark loads')
  images[0].onerror()
  assert.deepEqual(texts(face(v)), ['G'])
  assert.ok(face(v).calls.some((k: unknown[]) => k[0] === '=fillStyle' && k[1] === '#f2711c'), 'in the source control colour')
  assert.deepEqual(ready, ['m-github'], 'baked stills of the tile are redrawn')
  const later = X.view('m-github')
  assert.equal(images.length, 1, 'a mark that failed is not requested again')
  assert.deepEqual(texts(face(later)), ['G'])
  win.removeEventListener('x3g-asset-ready', onReady)
  v.dispose()
  later.dispose()
})

test('the stop icon keeps its own red accent for tinting', async () => {
  const { accentOf } = await import('../packages/runtime/src/shared/tint3d')
  assert.equal(X.defs['t-kill'].accent, 0xEF4444)
  assert.equal(accentOf('t-kill'), '#ef4444')
  assert.equal(accentOf('t-git'), '#f2711c', 'other tools still match their category')
})

test('the legacy mascot waits for the engine to start instead of polling every frame', () => {
  const subs: (() => void)[] = []
  const fake: any = { defs: { a: { dur: 2 } }, renders: 0, onReady: (fn: () => void) => subs.push(fn) }
  fake.view = () => ({ d: fake.defs.a, dispose() {} })
  fake.render = () => { fake.renders++ }
  const real = win.X3G
  win.X3G = fake
  const refs = [{ current: canvas() }, { current: null }]
  win.React = { useRef: () => refs.shift(), useEffect: (fn: () => void) => { fn() }, createElement: () => null }
  run('mascot.js')
  win.OpenDevvMascot({ obj: 'a' })
  flush(5)
  assert.equal(queue.length, 0, 'no frame spins while the engine starts')
  fake.K = {}
  subs.splice(0).forEach((fn) => fn())
  flush(2)
  assert.equal(fake.renders, 1, 'the mascot draws once the engine is ready')
  win.X3G = real
})

test('a freed scene keeps one material per shader program, so the next scene of its kind compiles nothing', async () => {
  await X.ready
  // The stand-in renderer names each material's program by its type, as three.js does by its cache key.
  const proto = Renderer.prototype as any
  proto.properties = { get: (m: any) => ({ currentProgram: { cacheKey: 'warm-test:' + m.type } }) }
  const materials = (v: any) => {
    const all = new Set<any>()
    v.scene.traverse((n: any) => [].concat(n.material || []).forEach((m) => all.add(m)))
    return [...all]
  }
  const free = (v: any) => {
    const all = materials(v), disposed: any[] = []
    all.forEach((m) => m.addEventListener('dispose', () => disposed.push(m)))
    v.dispose()
    return { all, kept: all.filter((m) => !disposed.includes(m)) }
  }
  try {
    const first = free(X.view('t-kill'))
    const programs = new Set(first.all.map((m) => m.type))
    assert.ok(first.all.length > programs.size, 'the object shares programs between its materials')
    assert.equal(first.kept.length, programs.size, 'one material per program stays undisposed')
    assert.ok(first.kept.every((m) => Object.values(m).every((v: any) => !(v && v.isTexture))), 'kept materials hold no textures')
    assert.equal(free(X.view('t-kill')).kept.length, 0, 'a second scene of the same kind frees everything')
  } finally {
    delete proto.properties
  }
})

test('on software WebGL the drawing buffer is sized to the view, so reading a picture back copies little more than the view', async () => {
  await X.ready
  const proto = Renderer.prototype as any
  const setSize = proto.setSize, sizes: number[] = [], software = X.software
  X.software = true
  Object.assign(proto, { setViewport() {}, setScissor() {}, setScissorTest() {}, clear() {}, render() {}, setSize: (w: number) => sizes.push(w) })
  const v = X.view('t-kill')
  v.opts = { noFeather: true } // the stand-in 2D context draws no gradients
  // The copy out of WebGL: [sx, sy, sw, sh] of drawImage(gl canvas, ...), taken from the buffer's bottom-left corner.
  const copy = (side: number) => {
    const c = canvas()
    c.clientWidth = c.clientHeight = side
    assert.equal(X.render(v, c, 0, 0), true)
    return c.calls.find((k: unknown[]) => k[0] === 'drawImage')!.slice(2, 6)
  }
  try {
    assert.deepEqual(copy(34), [0, 128 - 34, 34, 34])
    assert.deepEqual(copy(600), [0, 1024 - 600, 600, 600])
    assert.deepEqual(copy(200), [0, 256 - 200, 200, 200])
    assert.deepEqual(sizes, [128, 1024, 256], 'a power of two from 128 to X.SIZE')
    copy(250)
    assert.equal(sizes.length, 3, 'a view of the same size class reuses the buffer')
    copy(700) // back to the full buffer
    // With a GPU the buffer keeps its size whatever the view's.
    X.software = false
    assert.deepEqual(copy(34), [0, 1024 - 34, 34, 34])
    assert.deepEqual(sizes, [128, 1024, 256, 1024], 'no resize with a GPU')
  } finally {
    X.software = software
    v.dispose()
    ;['setViewport', 'setScissor', 'setScissorTest', 'clear', 'render'].forEach((k) => delete proto[k])
    proto.setSize = setSize
  }
})
