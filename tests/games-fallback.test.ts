import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compileTemplate } from '../packages/template-compiler/template.mjs'
import { GAMES, GLYPHS, ICON_IDS, LEGACY } from '../packages/games/src/catalog'

// The games' fallbacks for 3D icons that can never draw (software WebGL on a decorative page, or no WebGL). Each tile
// that holds a 3D icon behind `iconsReady` gets a glyph behind `iconsNever`, which the hub sets only once the engine
// has answered that its icons never draw; the hero's ungated robots get theirs as children, which the mascot shows
// only then. The templates are compiled with the project's compiler and rendered into plain trees: with a GPU, and
// while the icons load, every page renders exactly what it rendered before the glyphs were added.
const LAUNCHER = 'packages/renderer/src/pages/BeatBoredom.dc.html'
const SUGGEST = 'packages/renderer/src/pages/BeatBoredomSuggest.dc.html'
const NEVER = /<sc-if value="\{\{ iconsNever \}\}" hint-placeholder-val="\{\{ false \}\}">[\s\S]*?<\/sc-if>/g
const CREW = /(<x-import component-from-global-scope="OpenDevvMascot" obj="\{\{ cr\.id \}\}"[^>]*>)[\s\S]*?(<\/x-import>)/
const BOT = 'M12 8V4H8M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM2 14h2M20 14h2M15 13v2M9 13v2'

interface El { tag?: string; props?: Record<string, any>; external?: string; obj?: unknown; kids: Item[] }
type Item = El | string
const flat = (kids: unknown[]): Item[] => (kids.flat(Infinity) as unknown[]).filter((k): k is Item => k != null && k !== false)
/** The template runtime (packages/template-compiler/runtime.js), building plain trees instead of React elements. */
const runtime = {
  h: (tag: string, { key, ...props }: Record<string, any>, ...kids: unknown[]): El => ({ tag, props, kids: flat(kids) }),
  fragment: (_key: unknown, kids: unknown[]) => flat(kids),
  text: (_key: unknown, value: unknown) => (value == null || typeof value === 'boolean' ? null : String(value)),
  each: (_key: unknown, scope: object, list: unknown, alias: string, render: (v: object) => unknown[]) =>
    Array.isArray(list) ? list.map((item, i) => flat(render(Object.assign(Object.create(scope), { [alias]: item, $index: i })))) : null,
  external: (_key: unknown, name: string, _url: string, style: unknown, values: Record<string, unknown>, kids: unknown[]): El =>
    ({ external: name, obj: values.obj, props: { style }, kids: flat(kids) }),
  sibling: (_key: unknown, name: string): El => ({ external: name, kids: [] }),
}
const compile = (source: string) => new Function('r', 'return ' + compileTemplate(source, 'Test').render)(runtime) as (v: object) => unknown[]
const render = (source: string, values: object) => flat(compile(source)(values))
/** What a page shows with a GPU: the mascot never shows its children there (they are its fallback). */
const shown = (items: Item[]): Item[] => items.map((k) => (typeof k === 'string' ? k : { ...k, kids: k.external ? [] : shown(k.kids) }))
function* walk(items: Item[], parent: El | null = null): Generator<[El, El | null]> {
  for (const k of items) if (typeof k !== 'string') { yield [k, parent]; yield* walk(k.kids, k) }
}
/** Every glyph tile: an aria-hidden span holding one svg path, with the box it sits in. */
const glyphs = (items: Item[]) => [...walk(items)]
  .filter(([el]) => el.tag === 'span' && el.props?.['aria-hidden'] === 'true' && el.kids.length === 1 && (el.kids[0] as El).tag === 'svg')
  .map(([el, box]) => ({ el, box: box!, svg: el.kids[0] as El, d: ((el.kids[0] as El).kids[0] as El).props!.d as string }))
const mascots = (items: Item[]) => [...walk(items)].filter(([el]) => el.external === 'OpenDevvMascot').map(([el]) => el)

const card = (id: string) => {
  const g = GAMES.find((x) => x.id === id)!
  return { id, name: g.name, icon: g.icon, glyph: GLYPHS[id], a: g.hue[0], b: g.hue[1], play: false, level: 'Level 1' }
}
const recent = ['water-sort', 'pacman-opendevv', 'rope-rescue']
const launcherView = (iconsReady: boolean, iconsNever: boolean) => ({
  on: true, orbit: true, hubOn: true, playOn: true, hasRecent: true, iconsReady, iconsNever,
  fab: {}, ring1: {}, ring2: {}, hubV: {}, playV: {}, totals: {}, filters: [],
  orbitItems: LEGACY.map((g) => card(g.id)), recent: recent.map(card), cards: GAMES.map((g) => card(g.id)),
  hero: { show: true, crew: [{ id: 'bot-planner', delay: 0 }, { id: 'bot-reviewer', delay: 0.4 }] },
  g: { ...card('lights-out'), stats: [], levels: [] },
})
const suggestView = (iconsReady: boolean, iconsNever: boolean) => ({
  show: true, open: true, folded: true, iconsReady, iconsNever, pick: card('code-breaker'), cards: GAMES.map((g) => card(g.id)), cols: '',
})
const pages: Array<[string, (ready: boolean, never: boolean) => object, number, string[]]> = [
  // the ring, the recent pills, the All games cards and the play header; then the hero's robots (ungated)
  [LAUNCHER, launcherView, 4, [...LEGACY.map((g) => g.id), ...recent, ...GAMES.map((g) => g.id), 'lights-out']],
  // the suggested game, every game below it and the folded row
  [SUGGEST, suggestView, 3, ['code-breaker', ...GAMES.map((g) => g.id), 'code-breaker']],
]

test('every game has a glyph: one path on the 24 × 24 grid', () => {
  assert.deepEqual(Object.keys(GLYPHS).sort(), GAMES.map((g) => g.id).sort())
  for (const [id, d] of Object.entries(GLYPHS)) assert.match(d, /^M[\d\s.,MLHVCSQTAZmlhvcsqtaz-]+$/, id)
})

for (const [file, view, slots, ids] of pages) {
  const source = readFileSync(file, 'utf8')
  const name = file.split('/').pop()

  test(`${name}: with a GPU, and while the icons load, it renders exactly what it did before the glyphs`, () => {
    assert.equal(source.match(NEVER)?.length, slots, 'one glyph per 3D icon behind iconsReady')
    const before = source.replace(NEVER, '').replace(CREW, '$1$2')
    for (const [ready, state] of [[true, 'a GPU'], [false, 'loading']] as const) {
      const now = render(source, view(ready, false))
      assert.deepEqual(shown(now), shown(render(before, view(ready, false))), state)
      assert.deepEqual(glyphs(now), [], state + ': no glyph')
    }
    assert.ok(mascots(render(source, view(true, false))).length >= ids.length, 'the 3D icons are there with a GPU')
  })

  test(`${name}: where the icons never draw, each tile shows its game's glyph in the icon's box`, () => {
    const out = render(source, view(false, true))
    const found = glyphs(out)
    assert.deepEqual(found.map((x) => x.d), ids.map((id) => GLYPHS[id]), 'every tile, in order, with its own game\'s glyph')
    for (const { el, box, svg } of found) {
      assert.ok(el.props!.style.width === box.props!.style?.width || box.props!.style?.inset, 'the glyph fills the icon\'s box: ' + JSON.stringify(box.props!.style))
      assert.equal(el.props!.style.width, el.props!.style.height)
      assert.equal(el.props!.style.display, 'grid')
      assert.equal(svg.props!.stroke, '#FFFFFF')
      assert.equal(svg.props!.viewBox, '0 0 24 24')
    }
    const gated = mascots(out).filter((m) => m.obj !== 'bot-bug-hunter' && !String(m.obj).startsWith('bot-'))
    assert.deepEqual(gated, [], 'no 3D icon is mounted behind the glyphs')
  })
}

test("BeatBoredom.dc.html: the hero's robots carry a robot glyph as the mascot's fallback", () => {
  const source = readFileSync(LAUNCHER, 'utf8')
  assert.match(source, CREW)
  for (const [ready, never] of [[true, false], [false, false], [false, true]]) {
    const crew = mascots(render(source, launcherView(ready, never))).filter((m) => m.obj === 'bot-planner' || m.obj === 'bot-reviewer')
    assert.equal(crew.length, 2)
    for (const m of crew) {
      const svg = m.kids[0] as El
      assert.deepEqual([m.kids.length, svg.tag, svg.props!.viewBox, (svg.kids[0] as El).props!.d], [1, 'svg', '0 0 24 24', BOT])
    }
  }
})

test('with a GPU the hub never asks for glyphs, neither while its icons load nor after, and every card carries one', async () => {
  const win = globalThis as any
  const attrs: Record<string, string> = {}
  const append = (el: any) => setImmediate(() => el.onload && el.onload())
  const storage = new Map<string, string>()
  Object.defineProperty(win, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, String(v)), removeItem: (k: string) => storage.delete(k) },
  })
  let started = 0
  const X: any = { defs: Object.fromEntries([...ICON_IDS, 'bot-planner'].map((id) => [id, {}])), view: () => null, softwareGL: () => !!X.software }
  X.start = () => (X.K || (started++, Object.assign(X, { THREE: {}, K: {}, software: false })), Promise.resolve(X))
  X.onReady = (fn: () => void) => X.start().then(fn)
  Object.assign(win, {
    window: win, innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {}, requestIdleCallback() {},
    X3G: X, BURP: { games: new Map(), kit: {}, obj: { load: async () => undefined } },
    document: {
      currentScript: null, baseURI: 'http://127.0.0.1/', scripts: [],
      documentElement: { getAttribute: (k: string) => attrs[k] ?? null, style: {} },
      createElement: () => ({}), querySelectorAll: () => [], getElementById: () => null, head: { appendChild: append },
    },
  })
  const { hub } = await import('../packages/games/src/hub')
  const { Suggest } = await import('../packages/games/src/suggest')
  const H = hub()
  const flags = () => [H.view().iconsReady, H.view().iconsNever, new Suggest(() => undefined).view().iconsNever]
  assert.deepEqual(flags(), [false, false, false], 'while the icons load')
  for (let i = 0; i < 60; i++) await new Promise((ok) => setImmediate(ok))
  assert.deepEqual(flags(), [true, false, false], 'once they are ready')
  assert.equal(started, 1)
  for (const g of GAMES) assert.equal(H.card(g).glyph, GLYPHS[g.id], g.id)
})
