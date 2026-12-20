import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInThisContext } from 'node:vm'

// A page for the games loader (packages/games/src/loader.ts). <html> carries the data-3d attribute a test sets. Every
// script or link the loader adds "loads" on a later turn and lands in `timeline`, together with what runs on the way:
// the engine script (assets/3d/explainer-gl.js) defines an X3G that starts nothing until onReady, ready, view or start
// ('start'), and answers softwareGL() as the test says ('probe' for its one throwaway context, its own reading once it
// runs). A WebGL canvas names a software or a GPU renderer the same way ('probe' too, and `released` counts the
// contexts given back). The kit's premium.js runs for real, and its three.js warm-up logs 'three'. Idle requests queue
// in `idle`.
// setTimeout is mocked: premium.js's 900 ms warm-up runs when a test ticks the clock, and x3gReady's 15 s fallback
// never holds the process. On software WebGL, starting a 3D renderer holds the main thread for seconds, so a page
// whose 3D is decoration warms none of it up ahead; the games themselves still download when the user shows interest.
mock.timers.enable({ apis: ['setTimeout'] })

const ENGINE = 'assets/3d/explainer-gl.js'
const PREMIUM = new URL('../packages/games/resources/burp/games/_lib/premium.js', import.meta.url)
const attrs: Record<string, string> = {}
const timeline: string[] = []
const idle: Array<() => void> = []
const opts = { software: false, hold: false }
/** The engine script's load, while a test holds it (opts.hold). */
let held: (() => void) | null = null
const win = globalThis as any

/** What the engine script defines: an engine that starts on first use and answers softwareGL() before it starts. */
function engine() {
  const X: any = { defs: {}, order: [] }
  let probed = false
  const start = () => {
    if (!X.K) {
      timeline.push('start')
      Object.assign(X, { THREE: {}, K: {}, software: opts.software })
    }
    return Promise.resolve(X)
  }
  Object.defineProperty(X, 'ready', { get: start })
  Object.assign(X, {
    start,
    onReady: (fn: () => void) => start().then(fn),
    view: () => (start(), null),
    softwareGL: () => {
      if (X.K) return !!X.software
      if (!probed) timeline.push('probe')
      probed = true
      return opts.software
    },
  })
  return X
}

const ctx2d = { createRadialGradient: () => ({ addColorStop() {} }), setTransform() {}, beginPath() {}, arc() {}, fill() {} }
const RENDERER = 0x9246
let released = 0
/** A throwaway WebGL context: it names the renderer (WEBGL_debug_renderer_info) and can be lost at once. */
function webgl() {
  timeline.push('probe')
  const ext: Record<string, object> = { WEBGL_debug_renderer_info: { UNMASKED_RENDERER_WEBGL: RENDERER }, WEBGL_lose_context: { loseContext: () => released++ } }
  return { getExtension: (name: string) => ext[name] || null, getParameter: (p: number) => (p === RENDERER ? (opts.software ? 'Google SwiftShader' : 'ANGLE (Apple, Apple M2, OpenGL 4.1)') : null) }
}
function append(el: any) {
  const url: string = el.src || el.href
  timeline.push(url.replace('http://127.0.0.1/', ''))
  const run = () => {
    if (url.endsWith(ENGINE) && !win.X3G?.view) win.X3G = engine()
    if (url.endsWith('/_lib/premium.js')) runInThisContext(readFileSync(PREMIUM, 'utf8'))
    if (el.onload) el.onload()
  }
  if (opts.hold && url.endsWith(ENGINE)) held = run
  else setImmediate(run)
}
const storage = new Map<string, string>()
Object.defineProperty(win, 'localStorage', {
  configurable: true,
  value: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, String(v)), removeItem: (k: string) => storage.delete(k) },
})
Object.assign(win, {
  window: win,
  innerWidth: 1280,
  innerHeight: 800,
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => true,
  document: {
    currentScript: null,
    baseURI: 'http://127.0.0.1/',
    scripts: [],
    documentElement: { getAttribute: (k: string) => attrs[k] ?? null, style: {} },
    createElement: (tag: string) => (tag === 'canvas' ? { getContext: (type: string) => (type === '2d' ? ctx2d : type === 'webgl' ? webgl() : null) } : {}),
    querySelectorAll: () => [],
    getElementById: () => null,
    head: { appendChild: append },
  },
  requestIdleCallback: (fn: () => void) => idle.push(fn),
})
const { GAMES } = await import('../packages/games/src/catalog')
type Loader = typeof import('../packages/games/src/loader')
let loaders = 0

/** A new page: its 3D marked as content or not, the engine script on it or not; `fresh` gives it its own loader. */
function page(o: { content?: boolean; engine?: boolean; software?: boolean; hold?: boolean }): void
function page(o: { content?: boolean; engine?: boolean; software?: boolean; hold?: boolean }, fresh: true): Promise<Loader>
function page(o: { content?: boolean; engine?: boolean; software?: boolean; hold?: boolean }, fresh?: true) {
  if (o.content) attrs['data-3d'] = 'content'
  else delete attrs['data-3d']
  Object.assign(opts, { software: !!o.software, hold: !!o.hold })
  held = null
  released = 0
  timeline.length = idle.length = 0
  win.BURP = { games: new Map(), kit: {}, gloss3d: { ready: () => timeline.push('three') } }
  win.X3G = o.engine ? engine() : undefined
  if (fresh) return import('../packages/games/src/loader.ts?page=' + ++loaders) as Promise<Loader>
}
/** Lets the loader's chains of loads and awaits run to their end. */
const settle = async () => {
  for (let i = 0; i < 80; i++) await new Promise((ok) => setImmediate(ok))
}
/** premium.js's three.js warm-up comes due (900 ms after the kit loaded). */
const kitWarmUp = async () => {
  mock.timers.tick(900)
  await settle()
}
const urls = () => timeline.filter((e) => e.includes('/'))
const in3d = () => urls().filter((u) => u.startsWith('assets/3d/'))
const downloaded = (games: typeof GAMES) => games.flatMap((g) => g.files).every((f) => urls().some((u) => u.endsWith(f)))
const bb = (f: string) => 'beat-boredom/burp/' + f
/** The kit's files, in load order (CORE in the loader). */
const KIT = ['engine/kit.js', 'engine/lib.js', 'core/flags.js', 'core/obj3d.js', 'games/_lib/gl.js', 'games/_lib/board3d.js', 'games/_lib/gloss3d.js', 'games/_lib/premium.js'].map(bb)
const ROBOTS = ['assets/3d/opendevv-gl-motion.js', 'assets/3d/opendevv-gl-robots.js']
/** The timeline as the page sees it: without the probe, each run of game files as one entry. */
const order = () => timeline
  .filter((e) => e !== 'probe')
  .map((e) => (/\/games\/(?!_lib\/)/.test(e) ? 'game files' : e))
  .filter((e, i, all) => e !== 'game files' || all[i - 1] !== 'game files')
/** One probe context, made before anything else and given back at once. */
const oneProbeFirst = (name: string) =>
  assert.deepEqual([timeline.indexOf('probe'), timeline.filter((e) => e === 'probe').length, released], [0, 1, 1], name + ': one probe, first, released')

test('on software WebGL a page whose 3D is decoration warms up no 3D, yet a warm-up still downloads the games', async () => {
  const L = await page({ engine: true, software: true }, true)
  assert.equal(await L.ensureIcons(), false, 'the icons are not loaded: the launcher shows the games\' glyphs')
  L.prefetch()
  assert.deepEqual([urls(), idle.length], [[], 0], 'no idle prefetch: no script, link or idle request was started')
  L.warmGames(GAMES)
  await settle()
  await kitWarmUp()
  assert.ok(downloaded(GAMES.filter((g) => g.kind !== 'pacman')), 'every game downloads')
  assert.deepEqual(in3d(), [], "but not Pacman's robots and engine")
  assert.deepEqual(timeline.filter((e) => e === 'start' || e === 'three'), [], 'and no renderer starts, not even the kit\'s')
  assert.equal(L.iconsNeverDraw(), true)
})

test('on software WebGL a decorative page without the engine loads none of it: the loader asks its own probe', async () => {
  const L = await page({ software: true }, true)
  // What the launcher does at load (hub.ts), then a warm-up and the kit's three.js warm-up.
  L.prefetch()
  const icons = L.ensureIcons()
  await settle()
  idle.splice(0).forEach((go) => go())
  L.warmGames(GAMES)
  await settle()
  await kitWarmUp()
  assert.deepEqual(timeline.filter((e) => e === 'start' || e === 'three'), [], 'no renderer starts: ' + timeline.join(', '))
  assert.deepEqual(in3d(), [], 'no 3D script loads, not even the engine\'s')
  oneProbeFirst('software')
  assert.equal(await icons, false)
  assert.ok(downloaded(GAMES.filter((g) => g.kind !== 'pacman')), 'every game still downloads')
  assert.equal(L.iconsNeverDraw(), true)
})

test("on software WebGL the kit's three.js warm-up stays off without waiting for an engine script", async () => {
  const L = await page({ software: true, hold: true }, true)
  const icons = L.ensureIcons()
  L.warmGames(GAMES.filter((g) => g.kind !== 'pacman'))
  await settle()
  await kitWarmUp()
  assert.ok(urls().some((u) => u.endsWith('/_lib/premium.js')), 'the kit ran')
  assert.equal(await icons, false)
  assert.deepEqual([held, in3d()], [null, []], 'no engine script was asked for')
  assert.deepEqual(timeline.filter((e) => e === 'start' || e === 'three'), [])
  oneProbeFirst('software')
  assert.equal(L.iconsNeverDraw(), true)
})

test("with a GPU the kit's three.js warm-up starts at its usual moment, without waiting for the engine script", async () => {
  // As on main (b2b976f): a warm-up of the kit games asks for no engine script, and three.js warms up 900 ms after the
  // kit has loaded, even while an engine script would still be on its way. The loader's own probe is the one addition.
  const L = await page({ hold: true }, true)
  L.warmGames(GAMES.filter((g) => g.kind !== 'pacman'))
  await settle()
  await kitWarmUp()
  assert.deepEqual(order(), ['dist/beat-boredom-res.js', 'vendor/fonts.css', ...KIT, 'game files', 'three'])
  oneProbeFirst('a GPU')
  assert.equal(L.iconsNeverDraw(), false)
})

test('with a GPU a decorative page without the engine loads and starts everything in the same order as before', async () => {
  // The orders below are main's (b2b976f): requests, the engine's start and the kit's three.js warm-up. Each run of
  // game files is one entry; the loader's own probe, made first, is the one addition.
  const kit = KIT
  const robots = ROBOTS
  const flows: Array<[string, (L: Loader) => Promise<unknown>, string[]]> = [
    ['the launcher at load, its idle prefetch, then a warm-up', async (L) => {
      L.prefetch()
      const icons = L.ensureIcons()
      await settle()
      assert.equal(L.iconsNeverDraw(), false)
      idle.splice(0).forEach((go) => go())
      await settle()
      await kitWarmUp()
      L.warmGames(GAMES)
      await settle()
      return icons
    }, ['dist/beat-boredom-res.js', bb('core/obj3d.js'), ENGINE, ...robots, 'start', 'vendor/fonts.css', ...kit.filter((f) => !f.endsWith('obj3d.js')), 'three', 'game files']],
    ['a warm-up of every game', async (L) => {
      L.warmGames(GAMES)
      await settle()
      await kitWarmUp()
    }, ['dist/beat-boredom-res.js', 'vendor/fonts.css', ENGINE, ...kit, ...robots, 'game files', 'start', 'three']],
    ['a warm-up of Pacman alone (its card under the pointer)', async (L) => {
      L.warmGames(GAMES.filter((g) => g.kind === 'pacman'))
      await settle()
      await kitWarmUp()
    }, ['dist/beat-boredom-res.js', 'vendor/fonts.css', ENGINE, ...kit, ...robots, 'start', 'three']],
  ]
  for (const [name, run, expected] of flows) {
    const L = await page({}, true)
    await run(L)
    assert.deepEqual(order(), expected, name)
    oneProbeFirst(name)
    assert.equal(L.iconsNeverDraw(), false)
  }
})

test('a content page on software WebGL and a decorative page with the engine and a GPU still prefetch', async () => {
  for (const [content, software] of [[true, true], [false, false]]) {
    const L = await page({ content, engine: true, software }, true)
    L.prefetch()
    assert.equal(idle.length, 1, 'idle time was asked for to load the icons and the kit')
  }
})

test("with a GPU a warm-up also loads Pacman's robots and the engine", async () => {
  const L = await page({ engine: true }, true)
  L.warmGames(GAMES)
  await settle()
  assert.ok(in3d().some((u) => u.endsWith('assets/3d/opendevv-gl-robots.js')), in3d().join(', '))
  assert.ok(timeline.includes('start'))
})

test('the launcher shows glyphs only once the probe has answered that its icons never draw', async () => {
  page({ software: true })
  const { hub } = await import('../packages/games/src/hub')
  const H = hub()
  const flags = () => ({ iconsReady: H.view().iconsReady, iconsNever: H.view().iconsNever })
  assert.deepEqual(flags(), { iconsReady: false, iconsNever: false }, 'before the icons answer')
  await settle()
  assert.deepEqual(flags(), { iconsReady: false, iconsNever: true })
  assert.deepEqual([timeline.includes('start'), in3d()], [false, []])
})
