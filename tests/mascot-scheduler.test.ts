import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// A minimal page for the mascot scheduler: frames run only when the test flushes them, canvases are plain objects
// and the X3G engine is a fake that records every view it builds and every pose it draws.
const queue: ((now: number) => void)[] = []
let clock = 1000
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1 }) as any
Object.assign(globalThis, {
  window: win,
  document: { createElement: () => canvas(0, 0) },
  requestAnimationFrame: (fn: (now: number) => void) => queue.push(fn),
  cancelAnimationFrame: () => {},
})
const flush = (frames = 1) => {
  for (let i = 0; i < frames; i++) { clock += 40; queue.splice(0).forEach((fn) => fn(clock)) }
}
function canvas(cw = 34, ch = 34): any {
  const c: any = { width: 300, height: 150, clientWidth: cw, clientHeight: ch, isConnected: true, drawn: 0 }
  c.getContext = () => ({ clearRect() {}, drawImage() { c.drawn++ } })
  return c
}
const engine = () => {
  const X: any = { K: {}, SIZE: 1024, defs: { a: { dur: 2 }, b: { dur: 2 } }, built: 0, poses: [] as number[][], lost: false }
  X.view = (id: string) => { X.built++; return { d: X.defs[id], dispose() { X.disposed = (X.disposed || 0) + 1 } } }
  X.render = (_v: unknown, c: any, t: number, p: number) => {
    if (X.lost) return false
    c.width = c.clientWidth; c.height = c.clientHeight; X.poses.push([t, p]); return true
  }
  X.onReady = (cb: () => void) => cb()
  win.X3G = X
  return X
}
const S = await import('../packages/visuals/src/mascot/scheduler')
const mount = (props: any, c = canvas()) => { const r = S.attach(c, props); S.update(r, props); return r }

test('stills draw at t = 0, bake one bitmap per pose and free their scene', () => {
  const X = engine()
  const one = mount({ obj: 'a' }), two = mount({ obj: 'a' })
  flush(2)
  assert.deepEqual(X.poses, [[0, 0]], 'one render at the rest pose; the second canvas reuses the bitmap')
  assert.equal(X.built, 1)
  assert.equal(two.canvas.drawn, 1, 'the second canvas got the baked bitmap')
  assert.equal(S.debugState().bitmaps, 1)
  assert.equal(S.debugState().live, 0, 'no record keeps a WebGL scene for a still')
  S.detach(one); S.detach(two)
})

test('at most six records animate; older loops hold their rest bitmap', () => {
  const X = engine()
  const rs = Array.from({ length: 8 }, () => mount({ obj: 'b', play: true }))
  rs.forEach((r, i) => { r.liveSince = i })
  flush(3)
  assert.equal(S.LIVE_LIMIT, 6)
  assert.equal(rs.filter((r) => r.view).length, 6)
  assert.deepEqual(rs.map((r) => !!r.held), [true, true, false, false, false, false, false, false])
  assert.ok(X.poses.some(([t]) => t > 0), 'live records play with time')
  rs.slice(2).forEach((r) => S.update(r, { obj: 'b', play: false, settle: false }))
  flush(2)
  assert.deepEqual(rs.slice(0, 2).map((r) => !!r.held), [false, false], 'freed slots go back to the held loops')
  rs.forEach((r) => S.detach(r))
})

test('a lost context draws nothing until the engine reports the restore', () => {
  const X = engine()
  X.lost = true
  const r = mount({ obj: 'a', still: 0.5 })
  flush(2)
  assert.equal(X.poses.length, 0)
  assert.equal(queue.length, 0, 'no frames spin while the context is lost')
  X.lost = false
  win.dispatchEvent(new Event('x3g-restored'))
  flush(2)
  assert.deepEqual(X.poses, [[0, 0.5]])
  S.detach(r)
})

test('an engine that failed to start reports once and stops the loop', async () => {
  win.X3G = { failed: 'WebGL is not available', defs: {}, ready: Promise.resolve(), view() {}, render() {} }
  const errors: string[] = []
  const r = mount({ obj: 'a', onError: (_id: string, m: string) => errors.push(m) })
  flush(3)
  await Promise.resolve()
  flush(3)
  assert.deepEqual(errors, ['WebGL unavailable: WebGL is not available'])
  assert.equal(queue.length, 0, 'no frame is pending after the failure')
  S.detach(r)
})

test('tool and MCP categories resolve their accent for tinting', async () => {
  const { accentOf } = await import('../packages/runtime/src/shared/tint3d')
  win.OPENDEVV_3D = { toolCategories: { search: { color: '#0EA5E9' }, shell: { color: '#12b5a5' } }, mcpCategories: { cloud: { color: '#12B5A5' } }, utilityCategories: { search: { color: '#000000' } } }
  win.X3G = { defs: { 't-grep': { group: 'tool', cat: 'search' }, 'm-cloudflare': { group: 'mcp', cat: 'cloud' }, 'u-x': { group: 'utility', cat: 'search' }, 't-kill': { group: 'tool', cat: 'shell', accent: 0xEF4444 } } }
  assert.equal(accentOf('t-grep'), '#0EA5E9')
  assert.equal(accentOf('m-cloudflare'), '#12B5A5')
  assert.equal(accentOf('u-x'), '#000000')
  assert.equal(accentOf('t-kill'), '#ef4444', 'an object drawn with its own accent is tinted from it, not from its category')
})

test('a held loop takes a freed slot even when every live loop settles in the same frame', () => {
  const X = engine()
  const rs = Array.from({ length: 7 }, () => mount({ obj: 'b', play: true }))
  rs.forEach((r, i) => { r.liveSince = i })
  flush(2)
  assert.deepEqual(rs.map((r) => !!r.held), [true, false, false, false, false, false, false])
  // The six live loops started together, so they finish their take in the same frame.
  rs.slice(1).forEach((r) => S.update(r, { obj: 'b', play: false }))
  flush(120)
  assert.ok(rs.slice(1).every((r) => !r.settling && !r.view), 'the six loops landed and hold their still')
  assert.equal(rs[0].held, false, 'the held loop animates again')
  assert.ok(rs[0].view && X.poses.length > 0)
  rs.forEach((r) => S.detach(r))
  flush(1)
})

test('while fonts load, stills free their scene after drawing and bake once the fonts arrive', async () => {
  // Fonts are read when the scheduler loads, so this uses a fresh instance that starts with fonts still loading.
  let arrive = () => {}
  const doc = (globalThis as any).document
  doc.fonts = { status: 'loading', ready: new Promise<void>((res) => (arrive = res)) }
  const spec = '../packages/visuals/src/mascot/scheduler.ts?fonts-loading'
  const F: typeof S = await import(spec)
  delete doc.fonts
  const X = engine()
  const rs = Array.from({ length: 10 }, () => { const r = F.attach(canvas(), { obj: 'a' }); F.update(r, { obj: 'a' }); return r })
  flush(4)
  assert.equal(X.poses.length, 10, 'every tile drew its rest pose, four new scenes a frame')
  assert.equal(F.debugState().live, 0, 'no tile keeps its scene while fonts load')
  assert.equal(F.debugState().bitmaps, 0, 'nothing is baked with fallback fonts')
  arrive()
  await new Promise((res) => setImmediate(res))
  flush(4)
  assert.equal(F.debugState().bitmaps, 1, 'the pose is baked once the fonts arrived')
  assert.equal(X.poses.length, 11, 'one rebuild bakes it; the other tiles reuse the bitmap')
  assert.equal(F.debugState().live, 0)
  rs.forEach((r) => F.detach(r))
})

test('every page that loads the utility pack loads the shared stage first', () => {
  const pages: string[] = []
  const walk = (dir: string) => readdirSync(dir).forEach((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) { if (!/node_modules|dist|build/.test(f)) walk(p) } else if (f.endsWith('.dc.html')) pages.push(p)
  })
  ;['packages', 'apps'].forEach(walk)
  const users = pages.filter((p) => readFileSync(p, 'utf8').includes('opendevv-gl-utility.js'))
  assert.ok(users.length > 20)
  for (const p of users) {
    const html = readFileSync(p, 'utf8')
    const stage = html.indexOf('opendevv-gl-stage.js'), utility = html.indexOf('opendevv-gl-utility.js')
    assert.ok(stage >= 0 && stage < utility, p + ' loads opendevv-gl-stage.js before opendevv-gl-utility.js')
  }
  const utility = readFileSync('packages/visuals/assets/3d/opendevv-gl-utility.js', 'utf8')
  assert.ok(!/function (kit|stage)\(/.test(utility), 'kit() and stage() live only in opendevv-gl-stage.js')
})

test('scene builds keep to the frame budget, and a slow one leaves the page as long again before the next', () => {
  const X = engine()
  const real = performance.now
  let now = real.call(performance)
  let cost = 0
  performance.now = () => now
  const build = X.view
  X.view = (id: string) => { now += cost; return build(id) }
  const stills = (at: number) => [1, 2, 3, 4, 5].map((i) => mount({ obj: 'b', still: at + i / 100 }))
  try {
    // Builds on a GPU take a few milliseconds: four a frame, as before.
    let rs = stills(0.1)
    flush()
    assert.equal(X.built, 4)
    rs.forEach((r) => S.detach(r))
    // A frame starts no new build past its 12 ms.
    X.built = 0; cost = 10; rs = stills(0.2)
    flush()
    assert.equal(X.built, 2)
    rs.forEach((r) => S.detach(r))
    // Software WebGL: a 400 ms build is followed by 400 ms without one, however many frames run meanwhile.
    X.built = 0; cost = 400; rs = stills(0.3)
    flush(3)
    assert.equal(X.built, 1)
    now += 399
    flush()
    assert.equal(X.built, 1)
    now += 2
    flush()
    assert.equal(X.built, 2)
    rs.forEach((r) => S.detach(r))
  } finally {
    performance.now = real
  }
})
