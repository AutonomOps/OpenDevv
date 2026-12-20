import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { I } from '../packages/renderer/src/classic/icons'
import { toolGlyph } from '../packages/renderer/src/classic/blocks'
import { GRAPH_ICON, graphModel, nodeGlyph, nodeView } from '../packages/renderer/src/app/graph'
import { PAGES } from '../packages/renderer/src/app/constants'
import { toolFacts } from '../packages/renderer/src/app/toolFacts'
import { agentLanesSection } from '../packages/renderer/src/app/views/agentLanes'
import { tileFace, tileFor } from '../packages/renderer/src/app/views/mcpCatalog'
import { inspector } from '../packages/renderer/src/app/inspector'
import { harnessStripSection } from '../packages/renderer/src/app/views/harnessStrip'
import { assetsSection } from '../packages/renderer/src/app/views/assets'
import { extrasView } from '../packages/renderer/src/app/extras'
import { flatObjects } from '../packages/renderer/src/app/view'
import { BOT_GLYPH, OBJECT_GLYPH, objectColor } from '../packages/runtime/src/shared/flat3d'
import * as extras from '../packages/extras/src/index'
import { FEATURES, featureById } from '../packages/extras/src/registry'
import { AmplifyController } from '../packages/extras/src/amplify/controller'
import { FlowIQController } from '../packages/extras/src/flowiq/controller'
import { flowView } from '../packages/extras/src/flowiq/view'
import { MillionController } from '../packages/extras/src/library/millionController'
import { millionView } from '../packages/extras/src/library/millionView'
import { PromptLabController } from '../packages/extras/src/library/promptLabController'
import { StudioController } from '../packages/extras/src/studio/controller'
import { TestPilotController } from '../packages/extras/src/testpilot/controller'
import { testPilotView } from '../packages/extras/src/testpilot/view'

// Where WebGL cannot draw the decorative 3D objects (software WebGL, no WebGL), <OpenDevvMascot> shows its children
// instead (tests/mascot-fallback.test.ts). These tests pin the children each area gives it, and the view-model fields
// those children read. With a GPU the children never reach the page.

/** Every <OpenDevvMascot> import in a page: its attributes and its children (the fallback). */
const mascots = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/<x-import component-from-global-scope="OpenDevvMascot"([^>]*)>([\s\S]*?)<\/x-import>/g)]
    .map(([, attrs, kids]) => ({ attrs, kids }))
const APP = mascots('packages/renderer/src/pages/OpenDevv.dc.html')
const one = (list: { attrs: string; kids: string }[], attrs: RegExp) => {
  const found = list.filter((m) => attrs.test(m.attrs))
  assert.equal(found.length, 1, String(attrs))
  return found[0].kids
}
/** A flat 24-unit stroke icon whose path reads this expression. */
const icon = (expr: string) => new RegExp('^<svg [^>]*viewBox="0 0 24 24"[^>]*><path d="\\{\\{ ' + expr.replace('.', '\\.') + ' \\}\\}"></path></svg>$')
const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** `{{ expr }}`, as a pattern. */
const binds = (expr: string) => esc(`{{ ${expr} }}`)
/** A flat 24-unit stroke icon drawing this path in this colour (both patterns). */
const drawn = (path: string, color: string) =>
  new RegExp(`^<svg [^>]*viewBox="0 0 24 24"[^>]*style="color:${color}"><path d="${path}"></path></svg>$`)
/** The bot glyph, a robot that stands for no tool, step or page of its own, in this colour. */
const bot = (color: string) => drawn(esc(BOT_GLYPH), color)
/** A tool's own robot: the tool's menu icon (registry.ts) in the robot's colour. */
const TOOL = drawn(binds('heroIcon'), binds('robotColor'))
const ACCENT = esc('var(--e-accent)')

/** A colour per id, so that a test tells one robot's colour from another's. */
const tone = (id: string) => '#' + ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) & 0xffffff).toString(16).padStart(6, '0')
/**
 * Runs `fn` on a page whose 3D kits have loaded, as objectColor reads them (shared/tint3d.ts accentOf): each robot sits
 * in a collection of its own, coloured tone(id). `page` adds or replaces globals of that window.
 */
const withKits = <T>(fn: () => T, page: object = {}): T => {
  const w: any = globalThis
  const defs = new Proxy({}, { get: (_, id) => (typeof id === 'string' && id.startsWith('bot-') ? { col: id } : undefined) })
  const collections = new Proxy({}, { get: (_, id) => ({ label: String(id), color: tone(String(id)) }) })
  w.window = Object.assign(new EventTarget(), { X3G: { defs }, OPENDEVV_3D: { collections } }, page)
  try {
    return fn()
  } finally {
    delete w.window
  }
}

test('graph nodes fall back to a glyph of their kind, their props to the prop\'s glyph', () => {
  assert.match(one(APP, /obj="\{\{ n\.obj \}\}"[^>]*hint-size="80px,80px"/), icon('n.glyph'))
  assert.match(one(APP, /obj="\{\{ n\.prop \}\}"/), icon('n.propGlyph'))
  assert.match(one(APP, /obj="\{\{ n\.obj \}\}"[^>]*hint-size="36px,36px"/), icon('n.glyph'))
  const graph = ['enhance', 'skills', 'memory', 'graph', 'plan', 'agent', 'qa', 'ship'].map((id) => ({ id, label: id, state: 'done' }))
  const s = {
    status: 'done', run: null,
    turns: [{ id: 't1', cpId: 'c1', text: 'Fix it', steps: {}, skills: [], memories: [], graph, status: 'done', strategy: 'solo', ms: 2000 }],
    blocks: [{ type: 'user', cpId: 'c1', text: 'Fix it' }, { type: 'tool', id: 'b_r', toolId: 'r', agent: 'builder', name: 'read_file', input: { path: 'a.ts' }, state: 'done', ms: 4 }],
  }
  const st = { running: false, eui: { offsets: {}, expandedGroups: {} } }
  const views = (graphModel(st, s, { tools: true }) as any).nodes.map((n: any) => nodeView(st, n))
  const glyph = (key: string) => views.find((v: any) => v.key === key)?.glyph
  const page = (id: string) => PAGES.find((p) => p.id === id)!.icon
  assert.equal(glyph('t1:enhance'), I.chat)
  assert.equal(glyph('t1:skills'), page('skills'), 'skills: the Skills page icon')
  assert.equal(glyph('t1:memory'), page('memory'), 'memory: the Memory page icon')
  assert.equal(glyph('t1:graph'), GRAPH_ICON, 'graph: the graph glyph')
  assert.deepEqual(['t1:plan', 't1:agent', 't1:qa', 't1:ship'].map(glyph), [I.map, I.code, I.check, I.ship])
  assert.equal(glyph('t1:tool:r'), toolGlyph('read_file'), 'tool nodes: the transcript icon')
  for (const v of views.filter((v: any) => v.hasProp)) assert.ok(v.propGlyph, 'every prop has a glyph: ' + v.key)
  assert.equal(views.filter((v: any) => v.hasProp).length, 4)
})

test('agent lanes\' call tiles fall back to the tool\'s transcript icon in the lane\'s colour', () => {
  const kids = one(APP, /obj="\{\{ ac\.obj \}\}"/)
  assert.match(kids, icon('ac.glyph'))
  assert.match(kids, /style="color:\{\{ al\.color \}\}"/)
  const call = (name: string, n: number) => ({ type: 'tool', id: 'b_' + n, toolId: 'c' + n, agent: 'builder', parent: 'builder', name, input: { path: 'a.ts' }, state: 'done', output: '' })
  const out: Record<string, any> = {}
  const st = { running: true, ui: { expanded: {} }, changes: 0, changed() {} }
  agentLanesSection({ st, s: { blocks: [call('read_file', 1), call('run_command', 2), call('mcp__github__create_issue', 3)] }, out } as any)
  const calls = out.agLanes[0].calls
  assert.deepEqual(calls.map((c: any) => c.glyph), [I.file, I.terminal, I.plug])
  assert.equal(toolGlyph('no_such_tool'), I.bolt, 'an unknown tool gets the bolt, as its transcript row does')
  assert.equal(toolFacts(call('edit_file', 4)).glyph, toolGlyph('edit_file'))
})

test('MCP tiles fall back to the tile\'s own face: the vendor mark, the monogram, or the plug', () => {
  for (const v of ['cn', 'c', 'md']) {
    const kids = one(APP, new RegExp('obj="\\{\\{ ' + v + '\\.tile \\}\\}"'))
    assert.match(kids, new RegExp('<img alt="" src="\\{\\{ ' + v + '\\.face\\.mark \\}\\}"'))
    // HTML, not SVG <text>: the runtime wraps interpolated text in a <span>, which SVG text does not draw
    assert.match(kids, new RegExp('>\\{\\{ ' + v + '\\.face\\.letters \\}\\}</span>'))
    assert.match(kids, new RegExp('<path d="\\{\\{ ' + v + '\\.face\\.icon \\}\\}">'))
  }
  const w: any = globalThis
  w.window = {
    OPENDEVV_3D: {
      mcpTile: (key: string) => ({ github: 'm-github', filesystem: 'm-filesystem' } as Record<string, string>)[key] || null,
      mcp: [{ id: 'm-github', name: 'GitHub', cat: 'source', mark: 'github' }, { id: 'm-filesystem', name: 'Filesystem', cat: 'builtin', mark: null, monogram: 'FS' }],
      mcpCategories: { source: { color: '#1F6FEB' }, builtin: { color: '#5B6472' } },
    },
    OPENDEVV_LOGOS: { github: { src: 'data:image/svg+xml,gh', mono: true } },
  }
  try {
    assert.equal(tileFor('github'), 'm-github')
    const gh = tileFace('github')
    assert.deepEqual([gh.plate, gh.hasMark, gh.mark, gh.bg, gh.hasLetters], [true, true, 'data:image/svg+xml,gh', '#fff', false])
    const fs = tileFace('filesystem')
    assert.deepEqual([fs.plate, fs.hasMark, fs.letters, fs.bg], [true, false, 'FS', '#5B6472'])
    const custom = tileFace('my-own-server')
    assert.deepEqual([custom.plate, custom.plug, custom.icon], [false, true, I.plug])
  } finally {
    delete w.window
  }
})

test('the games button falls back to a game controller', () => {
  const kids = one(mascots('packages/renderer/src/pages/BeatBoredom.dc.html'), /obj="bot-bug-hunter"/)
  assert.match(kids, /^<svg [^>]*viewBox="0 0 24 24"[^>]*><path d="M6 11h4M8 9v4M15 12h\.01M18 10h\.01"><\/path><path d="M17\.32 5H6\.68/)
})

test('every 3D object on the landing page falls back to an icon of its meaning', () => {
  const landing = mascots('apps/web/src/pages/OpenDevv Landing.dc.html')
  assert.equal(landing.length, 17)
  for (const m of landing) assert.match(m.kids, /^<svg [^>]*viewBox="0 0 24 24"[^>]*><path d="[^"]+"><\/path><\/svg>$/, m.attrs)
  assert.match(one(landing, /obj="\{\{ s\.obj \}\}"/), icon('s.icon'))
  assert.match(one(landing, /obj="\{\{ a\.obj \}\}"/), icon('a.icon'))
  assert.match(one(landing, /obj="\{\{ t\.obj \}\}"/), icon('t.icon'))
})

test('a flat stand-in takes its object\'s colour, or the accent where the kits cannot say', () => {
  assert.equal(objectColor('bot-qa-engineer'), 'var(--e-accent)', 'no window: a server render')
  assert.equal(objectColor('bot-qa-engineer', '#8FB0FF'), '#8FB0FF')
  withKits(() => {
    assert.equal(objectColor('bot-qa-engineer'), tone('bot-qa-engineer'))
    assert.deepEqual([objectColor('u-no-such-object'), objectColor('')], ['var(--e-accent)', 'var(--e-accent)'])
  })
  // the Extras pages' own scripts build their values from the Extras bundle
  assert.deepEqual([extras.BOT_GLYPH, extras.objectColor, extras.featureById], [BOT_GLYPH, objectColor, featureById])
})

test('the app\'s mascot falls back to the OpenDevv mark, as the rail draws it', () => {
  const marks = APP.filter((m) => m.attrs.includes('obj="{{ appMascotObj }}"'))
  assert.equal(marks.length, 3, 'home, empty graph, Extras hub')
  for (const m of marks) {
    assert.match(m.kids, /^<span style="width:46%;height:46%;border-radius:30%;background:linear-gradient\(160deg,#4C84FF,#1F4FE0\);[^"]*"><svg [^>]*stroke="#fff"[^>]*><path d="M17\.7 8A7 7 0 1 0 17\.7 16M19 12h\.01"><\/path><\/svg><\/span>$/)
  }
  const rail = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M17.7 8A7 7 0 1 0 17.7 16M19 12h.01">'
  assert.ok(readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8').includes(rail), 'the rail\'s mark, which the fallback copies')
})

test('the app page\'s other 3D objects fall back to a glyph of their meaning', () => {
  assert.match(one(APP, /obj="\{\{ k\.obj \}\}"/), drawn(binds('k.glyph'), binds('k.dFg')), 'KPI cards: in their delta chip\'s colour')
  assert.match(one(APP, /obj="\{\{ ph\.robot \}\}"/), drawn(binds('ph.glyph'), ACCENT))
  assert.match(one(APP, /obj="\{\{ rf\.robot \}\}"/), drawn(binds('flat.bot'), binds('rf.robotColor')))
  for (const v of ['hov', 'insp', 'ps']) assert.match(one(APP, new RegExp(`obj="\\{\\{ ${v}\\.obj \\}\\}"`)), drawn(binds(v + '.glyph'), ACCENT))
  assert.match(one(APP, /obj="\{\{ c\.robot \}\}"/), drawn(binds('c.icon'), binds('c.robotColor')), 'Extras cards: the tool\'s menu icon')
  for (const v of ['t', 'ad']) assert.match(one(APP, new RegExp(`obj="\\{\\{ ${v}\\.obj \\}\\}"`)), drawn(binds(v + '.glyph'), binds(v + '.color')))
  const radar = APP.filter((m) => m.attrs.includes('obj="u-radar"'))
  assert.equal(radar.length, 3)
  for (const m of radar) assert.match(m.kids, icon('flat.graph'), 'the OpenDevv-Graph radar: the graph glyph')
  for (const [obj, key] of [['u-skill-card', 'skills'], ['u-memory-crystal', 'memory'], ['u-mcp-plug', 'mcp']]) {
    assert.match(one(APP, new RegExp(`obj="${obj}"`)), drawn(binds('flat.' + key), ACCENT), 'library heroes: their page\'s icon')
  }
  assert.match(one(APP, /obj="bot-qa-engineer"/), drawn(binds('flat.bot'), binds('flat.qaColor')))
})

test('the app view model gives each of those objects its glyph and colour', () => {
  // a step's glyph, wherever its robot shows; the run's own last node, which only the harness strip shows, is a check
  assert.deepEqual(['plan', 'contract', 'build', 'qa', 'ship', 'done', 'input'].map(nodeGlyph), [I.map, I.file, I.code, I.check, I.ship, I.check, I.person])
  const nav = (id: string) => PAGES.find((p) => p.id === id)!.icon
  const flat: Record<string, string> = withKits(() => flatObjects())
  assert.deepEqual(flat, { graph: GRAPH_ICON, skills: nav('skills'), memory: nav('memory'), mcp: nav('mcp'), bot: BOT_GLYPH, qaColor: tone('bot-qa-engineer') })
  for (const [, key] of readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8').matchAll(/\{\{ flat\.(\w+) \}\}/g)) assert.ok(flat[key], 'flat.' + key)
  // harness strip: each phase its step's glyph, each reference model's robot its own colour
  const hs: Record<string, any> = {}
  const nodes = [{ id: 'plan', label: 'Planner', state: 'done' }, { id: 'build', label: 'Generator', state: 'done' }, { id: 'done', label: 'Done' }]
  const run = { t0: 1000, t1: 4000, model: 'deepseek-flash', provider: 'deepseek', graph: { nodes }, usage: { calls: 2, in: 1000000, out: 0, cost: 1.5 } }
  withKits(() => harnessStripSection({ s: { run, status: 'done' }, e: {}, out: hs, st: {}, v: {}, page: 'code', dark: false, R: null } as any))
  assert.deepEqual(hs.hsPhases.map((p: any) => p.glyph), [I.map, I.code, I.check])
  assert.ok(hs.hsRefs.length)
  for (const r of hs.hsRefs) assert.equal(r.robotColor, tone(r.robot), r.key)
  // the hover card and inspector: a step's glyph, a tool call's transcript icon
  const st = { running: false, eui: { offsets: {}, expandedGroups: {} } }
  const s: any = {
    status: 'done', run: null,
    turns: [{ id: 't1', cpId: 'c1', text: 'Fix it', steps: {}, skills: [], memories: [], graph: [{ id: 'agent', label: 'Agent', state: 'done' }], status: 'done', strategy: 'solo', ms: 2000 }],
    blocks: [{ type: 'user', cpId: 'c1', text: 'Fix it' }, { type: 'tool', id: 'b_c', toolId: 'c', agent: 'builder', name: 'run_command', input: { command: 'npm test' }, state: 'done', ms: 40 }],
  }
  const gm: any = graphModel(st, s, { tools: true })
  assert.deepEqual([(inspector(st, s, gm, 't1:agent') as any).glyph, (inspector(st, s, gm, 't1:tool:c') as any).glyph], [I.code, toolGlyph('run_command')])
  // 3D assets: a robot's head or a cube, in the colour of its collection or category
  const A = {
    robots: [{ id: 'bot-qa-engineer', name: 'QA engineer', col: 'qa', n: 7, use: 'tests', emotion: 'calm' }],
    utility: [{ id: 'u-cube', name: 'Cube', cat: 'data', n: 3, use: 'data', emotion: 'still' }],
    collections: { qa: { label: 'QA', color: '#18A957' } },
    utilityCategories: { data: { label: 'Data', color: '#12B5A5' } },
  }
  const as: Record<string, any> = {}
  const e = { assetsCat: 'all', assetsQ: '', assetsN: 48, hover: null, assetOpen: 'u-cube', assetState: null }
  withKits(() => assetsSection({ st: { changed() {} }, s: {}, e, v: {}, out: as, page: 'assets', dark: false, R: null } as any), { OPENDEVV_3D: A })
  assert.deepEqual(as.assetTiles.map((t: any) => [t.glyph, t.color]), [[BOT_GLYPH, '#18A957'], [OBJECT_GLYPH, '#12B5A5']])
  assert.deepEqual([as.ad.glyph, as.ad.color], [OBJECT_GLYPH, '#12B5A5'])
  // the Extras hub's cards: the tool's menu icon in its robot's colour
  const ex: Record<string, any> = { rail: [] }
  withKits(() => extrasView({ eui: { page: 'extras' }, changed() {} } as any, ex))
  const ready = FEATURES.filter((f) => f.ready !== false)
  assert.deepEqual(ex.extrasCards.map((c: any) => [c.icon, c.robotColor]), ready.map((f) => [f.icon, tone(f.robot)]))
})

test('every 3D object of the Extras tools falls back to the tool\'s icon or a robot in its colour', () => {
  const EXPECT: Record<string, RegExp[]> = {
    'Extras - 1 Million Prompts': [TOOL],
    'Extras - Amplify Prompt': [TOOL],
    'Extras - CodeViz AI': [TOOL, TOOL, TOOL],
    'Extras - File Compare': [TOOL],
    'Extras - Flow IQ': [TOOL, TOOL, TOOL],
    ExtrasStudio: [TOOL, TOOL],
    ExtrasReview: [TOOL],
    'Extras - Workflows': [TOOL],
    'Extras - Workspaces': [TOOL],
    'Extras - TestPilot AI': [TOOL, bot(binds('ag.robotColor')), bot(binds('coverageBotColor'))],
    'Extras - Prompt Lab': [bot(binds('x.robotColor')), bot(binds('selExpert.robotColor')), TOOL],
    // off persona cards sit on the blue band, where the page draws the glyph white (glyphFg)
    'Extras - Experts Chat': [bot(binds('persona.robotColor')), bot(binds('x.glyphFg')), bot(binds('persona.robotColor'))],
    'Extras - Document Library': [bot(binds('robotColor'))],
    'Extras - Templates': [bot(binds('robotColor'))],
  }
  for (const [name, want] of Object.entries(EXPECT)) {
    const kids = mascots(`packages/extras/src/pages/${name}.dc.html`).map((m) => m.kids)
    assert.equal(kids.length, want.length, name)
    kids.forEach((k, i) => assert.match(k, want[i], `${name} #${i + 1}`))
  }
  const DIAL = esc('m12 14 4-4 M3.34 19a10 10 0 1 1 17.32 0') // the model dial: a gauge (Lucide)
  const WEB: Record<string, RegExp[]> = {
    'apps/web/src/pages/Features.dc.html': [bot('#8FB0FF'), drawn(binds('f.icon'), '#8FB0FF')],
    'apps/web/src/pages/Model_integrations.dc.html': [drawn(DIAL, '#8FB0FF')],
    'apps/web/src/pages/docs/DocPage.dc.html': [bot(binds('c.robotColor')), bot(binds('t.robotColor')), drawn(binds('t.objIcon'), binds('t.objColor'))],
    'packages/renderer/src/pages/ConnectModel.dc.html': [drawn(DIAL, ACCENT)],
  }
  for (const [file, want] of Object.entries(WEB)) {
    const kids = mascots(file).map((m) => m.kids)
    assert.equal(kids.length, want.length, file)
    kids.forEach((k, i) => assert.match(k, want[i], `${file} #${i + 1}`))
  }
})

test('the Extras views give each robot\'s stand-in its glyph and colour', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const saved = new Map<string, string>()
  const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) }
  const g: any = globalThis
  Object.defineProperty(g, 'localStorage', { configurable: true, value: storage })
  g.location = new URL('https://app.example/tool')
  t.after(() => {
    delete g.localStorage
    delete g.location
  })
  const React = { createRef: () => ({ current: null }) }
  const views: [string, any][] = withKits(() => [
    ['amplify', new AmplifyController(() => {}, React as any).view()],
    ['flowiq', flowView(new FlowIQController(() => {}, React, 'db-schema'))],
    ['prompts', millionView(new MillionController(() => {}, React))],
    ['testpilot', testPilotView(new TestPilotController(() => {}, React))],
    ['promptlab', new PromptLabController(() => {}, React).view()],
    ['experts', new StudioController('experts', () => {}, React).view()],
  ])
  for (const [id, v] of views) {
    assert.equal(v.heroIcon, featureById(id)!.icon, id + ': the tool\'s menu icon')
    assert.equal(v.robotColor, tone(v.robot || featureById(id)!.robot), id + ': its robot\'s colour')
  }
  const view = Object.fromEntries(views)
  // a persona, a specialist, an expert: the bot glyph (in the page) in that robot's colour
  for (const p of [...view.experts.personas, view.experts.persona, ...view.testpilot.agentTiles, ...view.promptlab.netExperts, view.promptlab.selExpert]) {
    assert.equal(p.robotColor, tone(p.robot), p.robot)
  }
  assert.ok(view.experts.personas.length && view.testpilot.agentTiles.length && view.promptlab.netExperts.length)
  assert.equal(view.testpilot.coverageBotColor, tone('bot-coverage-bot'))
})

test('every 3D object on a page that decorates with them falls back to something', () => {
  const pages = ['apps/web/src/pages', 'packages/extras/src/pages', 'packages/renderer/src/pages'].flatMap((dir) =>
    (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.dc.html')).map((f) => dir + '/' + f))
  // Pages whose 3D objects are their content draw them on software WebGL too (<html data-3d="content">).
  const content = pages.filter((f) => /setAttribute\(\s*'data-3d'\s*,\s*'content'\s*\)/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(content.sort(), ['packages/extras/src/pages/Extras - 3D Studio.dc.html', 'packages/renderer/src/pages/Beat Boredom.dc.html'])
  // The Beat Boredom pages' game icons sit behind {{ iconsReady }}; their flat glyphs are siblings behind
  // {{ iconsNever }}, which a check of children cannot see (tests/games-fallback.test.ts covers them).
  const SIBLINGS = ['packages/renderer/src/pages/BeatBoredom.dc.html', 'packages/renderer/src/pages/BeatBoredomSuggest.dc.html']
  const bare = pages
    .filter((f) => !content.includes(f) && !SIBLINGS.includes(f))
    .flatMap((f) => mascots(f).filter((m) => !m.kids.trim()).map((m) => f + ':' + m.attrs.trim().slice(0, 48)))
  assert.deepEqual(bare, [])
})
