import assert from 'node:assert/strict'
import test, { afterEach, beforeEach, mock } from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// A minimal page for the mascot scheduler: frames run only when the test flushes them, canvases are plain objects
// and the X3G engine is a fake that records every view it builds and every pose it draws.
// Each flushed frame is followed by an idle period of idleMs, measured with performance.now().
// The scheduler's own timers (the frame fallback and the quiet-window wait) are fake too: they run only as flush()
// moves time on, 40 ms a frame, or when a test ticks them, so none fires between tests on wall time.
const queue: ((now: number) => void)[] = []
const idle: ((deadline: IdleDeadline) => void)[] = []
const idleMs = 50
let clock = 1000
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1 }) as any
Object.assign(globalThis, {
  window: win,
  document: { createElement: () => canvas(0, 0) },
  requestAnimationFrame: (fn: (now: number) => void) => queue.push(fn),
  cancelAnimationFrame: () => {},
  requestIdleCallback: (fn: (deadline: IdleDeadline) => void) => idle.push(fn),
})
const frames = () => queue.splice(0).forEach((fn) => fn(clock))
const idles = () => {
  const end = performance.now() + idleMs
  idle.splice(0).forEach((fn) => fn({ didTimeout: false, timeRemaining: () => Math.max(0, end - performance.now()) }))
}
const flush = (n = 1) => {
  for (let i = 0; i < n; i++) {
    clock += 40
    mock.timers.tick(40)
    frames()
    idles()
  }
}
function canvas(cw = 34, ch = 34): any {
  const c: any = { width: 300, height: 150, clientWidth: cw, clientHeight: ch, isConnected: true, drawn: 0 }
  c.getContext = () => ({ clearRect() {}, drawImage() { c.drawn++ } })
  return c
}
// The scheduler remembers the last input across tests: stamp it far in the past, so no earlier test holds this one.
const pastInput = () => {
  const now = performance.now
  performance.now = () => -1e9
  win.dispatchEvent(new Event('keydown'))
  performance.now = now
}
const engine = () => {
  pastInput()
  const X: any = { K: {}, SIZE: 1024, defs: { a: { dur: 2 }, b: { dur: 2 } }, built: 0, poses: [] as number[][], lost: false }
  X.view = (id: string) => { X.built++; return { d: X.defs[id], dispose() { X.disposed = (X.disposed || 0) + 1 } } }
  X.render = (_v: unknown, c: any, t: number, p: number) => {
    if (X.lost) return false
    c.width = c.clientWidth; c.height = c.clientHeight; X.poses.push([t, p]); return true
  }
  X.onReady = (cb: () => void) => cb()
  X.softwareGL = () => !!X.software
  win.X3G = X
  return X
}
const S = await import('../packages/visuals/src/mascot/scheduler')
const mount = (props: any, c = canvas()) => { const r = S.attach(c, props); S.update(r, props); return r }

// Each test runs on fake timers and detaches its records in finally. Afterwards the scheduler is brought back to quiet,
// as far as it can be reached from outside: input is stamped far in the past, baked bitmaps are dropped the way an
// arriving asset drops them, and the frames, idle requests and timers still queued run against no records until none
// is left. loopMs, the cost of the last loop frame, is out of reach; it only counts within QUIET_MS of input.
beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
afterEach(() => {
  try {
    pastInput()
    win.dispatchEvent(new Event('x3g-asset-ready'))
    for (let round = 0; round < 10; round++) {
      mock.timers.runAll()
      if (!queue.length && !idle.length) break
      frames()
      idles()
    }
  } finally {
    mock.timers.reset()
  }
})

test('stills draw at t = 0, bake one bitmap per pose and free their scene', () => {
  const X = engine()
  const one = mount({ obj: 'a' }), two = mount({ obj: 'a' })
  try {
    flush(2)
    assert.deepEqual(X.poses, [[0, 0]], 'one render at the rest pose; the second canvas reuses the bitmap')
    assert.equal(X.built, 1)
    assert.equal(two.canvas.drawn, 1, 'the second canvas got the baked bitmap')
    assert.equal(S.debugState().bitmaps, 1)
    assert.equal(S.debugState().live, 0, 'no record keeps a WebGL scene for a still')
  } finally {
    S.detach(one); S.detach(two)
  }
})

// Canvases on a page whose layout goes stale when one of them is resized: reading a size while it is stale lays the
// page out again, as a browser does.
function laidOut() {
  const page = { stale: false, layouts: 0 }
  const sized = (cw = 34, ch = 34): any => {
    const c = canvas(cw, ch)
    let w = c.width, h = c.height
    const read = (v: number) => {
      if (page.stale) { page.layouts++; page.stale = false }
      return v
    }
    Object.defineProperties(c, {
      clientWidth: { get: () => read(cw) },
      clientHeight: { get: () => read(ch) },
      width: { get: () => w, set: (v: number) => { w = v; page.stale = true } },
      height: { get: () => h, set: (v: number) => { h = v; page.stale = true } },
    })
    return c
  }
  return { page, sized }
}

test('a pass reads every canvas size before it draws, so a frame of stills lays the page out once', () => {
  const X = engine()
  const { page, sized } = laidOut()
  const rs = Array.from({ length: 40 }, () => mount({ obj: 'a', still: 0.15 }, sized()))
  try {
    flush(2)
    assert.equal(X.poses.length, 1, 'one render bakes the pose')
    assert.ok(rs.slice(1).every((r) => r.canvas.drawn === 1), 'the other 39 canvases copy the bitmap')
    assert.ok(page.layouts <= 1, page.layouts + ' layouts for 40 canvases, measured one by one between copies')
  } finally {
    rs.forEach((r) => S.detach(r))
  }
})

test('at most six records animate; older loops hold their rest bitmap', () => {
  const X = engine()
  const rs = Array.from({ length: 8 }, () => mount({ obj: 'b', play: true }))
  try {
    rs.forEach((r, i) => { r.liveSince = i })
    flush(3)
    assert.equal(S.LIVE_LIMIT, 6)
    assert.equal(rs.filter((r) => r.view).length, 6)
    assert.deepEqual(rs.map((r) => !!r.held), [true, true, false, false, false, false, false, false])
    assert.ok(X.poses.some(([t]) => t > 0), 'live records play with time')
    rs.slice(2).forEach((r) => S.update(r, { obj: 'b', play: false, settle: false }))
    flush(2)
    assert.deepEqual(rs.slice(0, 2).map((r) => !!r.held), [false, false], 'freed slots go back to the held loops')
  } finally {
    rs.forEach((r) => S.detach(r))
  }
})

test('a lost context draws nothing until the engine reports the restore', () => {
  const X = engine()
  X.lost = true
  const r = mount({ obj: 'a', still: 0.5 })
  try {
    flush(2)
    assert.equal(X.poses.length, 0)
    assert.equal(queue.length, 0, 'no frames spin while the context is lost')
    X.lost = false
    win.dispatchEvent(new Event('x3g-restored'))
    flush(2)
    assert.deepEqual(X.poses, [[0, 0.5]])
  } finally {
    S.detach(r)
  }
})

test('an engine that failed to start reports once and stops the loop', async () => {
  win.X3G = { failed: 'WebGL is not available', defs: {}, ready: Promise.resolve(), view() {}, render() {} }
  const errors: string[] = []
  const r = mount({ obj: 'a', onError: (_id: string, m: string) => errors.push(m) })
  try {
    flush(3)
    await Promise.resolve()
    flush(3)
    assert.deepEqual(errors, ['WebGL unavailable: WebGL is not available'])
    assert.equal(queue.length, 0, 'no frame is pending after the failure')
  } finally {
    S.detach(r)
  }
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
  try {
    rs.forEach((r, i) => { r.liveSince = i })
    flush(2)
    assert.deepEqual(rs.map((r) => !!r.held), [true, false, false, false, false, false, false])
    // The six live loops started together, so they finish their take in the same frame.
    rs.slice(1).forEach((r) => S.update(r, { obj: 'b', play: false }))
    flush(120)
    assert.ok(rs.slice(1).every((r) => !r.settling && !r.view), 'the six loops landed and hold their still')
    assert.equal(rs[0].held, false, 'the held loop animates again')
    assert.ok(rs[0].view && X.poses.length > 0)
  } finally {
    rs.forEach((r) => S.detach(r))
    flush(1)
  }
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
  try {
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
  } finally {
    rs.forEach((r) => F.detach(r))
  }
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

// Builds that take `cost` and draws that take `draw` milliseconds of the fake clock: performance.now() moves only then.
// The clock starts on a whole millisecond, so whole-millisecond steps stay exact. From the real, fractional time a
// step across a power of two rounds: (at + QUIET_MS) - at came out 0.0000000000002 short, and input still counted.
function timed(X: any): { cost: number; draw: number; at: number; restore(): void } {
  const real = performance.now
  const t = { cost: 0, draw: 0, at: Math.ceil(real.call(performance)), restore: () => { performance.now = real } }
  performance.now = () => t.at
  const build = X.view, render = X.render
  X.view = (id: string) => { t.at += t.cost; return build(id) }
  X.render = (...a: unknown[]) => { t.at += t.draw; return render(...a) }
  return t
}
const stills = (from: number, n = 3) => Array.from({ length: n }, (_, i) => mount({ obj: 'b', still: from + i / 100 }))

test('decorative scenes are built only in idle time: the first of a period always, more while its deadline lasts', () => {
  const X = engine()
  const t = timed(X)
  let rs: any[] = []
  try {
    rs = stills(0.1)
    frames()
    assert.equal(X.built, 0, 'an animation frame builds no decorative scene')
    assert.equal(queue.length, 0, 'and asks for no more frames while it waits for idle time')
    flush()
    assert.equal(X.built, 3, 'builds of a few milliseconds all fit one idle period')
    rs.forEach((r) => S.detach(r))
    // Software WebGL: a 400 ms build spends the whole period, so each idle period builds one scene.
    X.built = 0; t.cost = 400; rs = stills(0.2)
    flush()
    assert.equal(X.built, 1)
    flush()
    assert.equal(X.built, 2)
  } finally {
    rs.forEach((r) => S.detach(r))
    t.restore()
  }
})

test('on software WebGL a decorative page builds nothing; each owner is told once and shows its fallback', () => {
  const X = engine()
  X.software = true
  const told: string[] = []
  const onError = (id: string, m: string) => told.push(id + ': ' + m)
  const rs = [...stills(0.95), mount({ obj: 'b', play: true })]
  rs.forEach((r) => S.update(r, { obj: 'b', still: r.still, play: r.loop, onError }))
  try {
    flush(3)
    mock.timers.tick(S.QUIET_MS + 50)
    flush(3)
    assert.equal(X.built, 0, 'no decorative scene is built')
    assert.equal(X.poses.length, 0, 'no still and no loop frame is drawn')
    assert.deepEqual(told, Array(4).fill('b: ' + S.SOFTWARE_GL), 'every owner is told once')
    assert.equal(S.debugState().records, 0, 'the records are forgotten')
    assert.equal(queue.length + idle.length, 0, 'no frame or idle request is pending: nothing spins')
    S.refreshAll()
    flush(3)
    assert.equal(X.built + told.length, 4, 'a redraw builds nothing and tells no one again')
  } finally {
    rs.forEach((r) => S.detach(r))
  }
})

test('before the engine starts, its softwareGL() answer keeps a decorative page from starting it on software WebGL', async () => {
  // An engine that has not started: reading X.ready starts it. softwareGL() is the engine's probe, answered here.
  const unstarted = (soft: boolean) => {
    pastInput()
    const X: any = { defs: { a: { dur: 2 } }, starts: 0, asked: 0 }
    Object.defineProperty(X, 'ready', { get: () => { X.starts++; return Promise.resolve() } })
    X.softwareGL = () => { X.asked++; return soft }
    win.X3G = X
    return X
  }
  const quiet = () => { flush(2); mock.timers.tick(S.QUIET_MS + 50); flush(2) }
  const X = unstarted(true)
  const told: string[] = []
  const r = mount({ obj: 'a', still: 0.2, onError: (_id: string, m: string) => told.push(m) })
  try {
    quiet()
    assert.equal(X.starts, 0, 'software WebGL: the engine is not started')
    assert.ok(X.asked > 0)
    assert.deepEqual(told, [S.SOFTWARE_GL], 'the owner is told once, without the engine')
    assert.equal(queue.length + idle.length, 0, 'nothing spins')
  } finally {
    S.detach(r)
  }
  const Y = unstarted(false)
  const g = mount({ obj: 'a', still: 0.2 })
  try {
    quiet()
    assert.ok(Y.starts > 0, 'with a GPU, idle time starts the engine')
  } finally {
    S.detach(g)
    await Promise.resolve() // the engine settles: the scheduler stops waiting for it before the next test
  }
})

test('with a GPU any idle period starts a decorative build, so a page with a looping mascot keeps baking', () => {
  const X = engine()
  const rs = stills(0.75)
  try {
    frames()
    idle.splice(0).forEach((fn) => fn({ didTimeout: false, timeRemaining: () => 0 }))
    assert.equal(X.built, 1, 'the first build of an idle period runs however short it is')
  } finally {
    rs.forEach((r) => S.detach(r))
  }
})

test('on software WebGL, with an engine that has no softwareGL probe, a decorative scene waits until its canvas is on screen', () => {
  const X = engine()
  X.software = true
  delete X.softwareGL // without the probe the page does build on software WebGL, and the on-screen rule holds it
  const r = mount({ obj: 'a', still: 0.3 })
  try {
    r.onScreen = false
    flush(2)
    assert.equal(X.built, 0)
    assert.equal(queue.length + idle.length, 0, 'nothing spins while it waits')
    r.onScreen = true
    S.refreshAll()
    flush()
    assert.equal(X.built, 1)
  } finally {
    S.detach(r)
  }
})

test('no decorative scene is built within QUIET_MS of a key, input, pointer or wheel event', () => {
  const X = engine()
  const t = timed(X)
  const rs: any[] = []
  try {
    for (const type of ['keydown', 'input', 'pointerdown', 'pointermove', 'wheel']) {
      win.dispatchEvent(new Event(type))
      rs.push(...stills(0.4 + rs.length / 10, 1))
      t.at += S.QUIET_MS - 1
      flush(3)
      assert.equal(X.built, 0, type + ' holds decorative builds')
    }
    t.at += 2
    // The scheduler waits out the quiet window on a timer, then asks for idle time.
    mock.timers.tick(S.QUIET_MS + 50)
    flush()
    assert.equal(X.built, 5, 'all five build once input has been quiet')
  } finally {
    rs.forEach((r) => S.detach(r))
    t.restore()
  }
})

const asContent = () => {
  const doc = (globalThis as any).document
  doc.documentElement = { getAttribute: (k: string) => (k === 'data-3d' ? 'content' : null) }
  return () => { delete doc.documentElement }
}

test('decorative loop frames that cost LOOP_SLOW_MS hold within QUIET_MS of input; cheap ones keep playing', () => {
  const X = engine()
  const t = timed(X)
  const r = mount({ obj: 'b', play: true }, canvas(52, 52))
  try {
    flush(2)
    assert.ok(r.view && X.poses.length > 1, 'idle time built the scene and frames play it')
    win.dispatchEvent(new Event('keydown'))
    let drawn = X.poses.length
    flush(3)
    assert.ok(X.poses.length > drawn, 'a cheap loop (a GPU draw) keeps playing while typing')
    t.draw = S.LOOP_SLOW_MS
    flush(2)
    win.dispatchEvent(new Event('keydown'))
    drawn = X.poses.length
    flush(5)
    assert.equal(X.poses.length, drawn, 'no slow loop frame while input is recent')
    t.at += S.QUIET_MS
    flush(2)
    assert.ok(X.poses.length > drawn, 'the loop resumes once input has been quiet')
  } finally {
    S.detach(r)
    t.restore()
  }
})

test('on software WebGL decorative loops draw nothing, and content loops play at SOFT_FPS', () => {
  const X = engine()
  X.software = true
  const r = mount({ obj: 'b', play: true }, canvas(46, 46))
  let c: any
  try {
    flush(4)
    assert.deepEqual(X.poses, [], 'no rest still and no loop frame')
    const done = asContent()
    try {
      c = mount({ obj: 'b', play: true }, canvas(46, 46))
      flush(25) // one second of frames, 40 ms apart
      assert.ok(X.poses.length >= 5 && X.poses.length <= S.SOFT_FPS, X.poses.length + ' loop frames in one second')
    } finally {
      done()
    }
  } finally {
    S.detach(r)
    if (c) S.detach(c)
  }
})

test('a content page stops a frame\'s builds once it has used its time, but always builds one', () => {
  const X = engine()
  const t = timed(X)
  const done = asContent()
  let rs: any[] = []
  try {
    t.cost = 30
    rs = stills(0.85, 4)
    frames()
    assert.equal(X.built, 2, 'the second 30 ms build starts at 30 ms, a third would start past 50 ms')
    rs.forEach((r) => S.detach(r))
    X.built = 0; t.cost = 2000; rs = stills(0.9, 2)
    frames()
    assert.equal(X.built, 1, 'a slow build still runs, alone in its frame')
    frames()
    assert.equal(X.built, 2)
  } finally {
    rs.forEach((r) => S.detach(r))
    t.restore()
    done()
  }
})

test('a content page builds four scenes a frame, without waiting for idle time or quiet input', () => {
  const X = engine()
  const done = asContent()
  let rs: any[] = []
  try {
    win.dispatchEvent(new Event('keydown'))
    rs = stills(0.6, 5)
    frames()
    assert.equal(X.built, 4, 'one animation frame, no idle period')
    frames()
    assert.equal(X.built, 5)
    assert.equal(S.debugState().content, true)
  } finally {
    rs.forEach((r) => S.detach(r))
    done()
  }
})
