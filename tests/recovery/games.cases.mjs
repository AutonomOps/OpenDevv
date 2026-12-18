import { exercise } from './assertions.mjs'
import { at, generate, monorepo, validate, WALL } from '../../packages/games/src/pacman/mazes.ts'
import { create, go, step } from '../../packages/games/src/pacman/rules.ts'
import { plan } from '../../packages/games/src/pacman/story.ts'
import { createScene2D } from '../../packages/games/src/pacman/render2d.ts'

const { game, GAMES, hub, store, SettingsCard, Suggest } = window.OpenDevvGames
const progress = 'opendevv.games.v1'
const enabled = 'opendevv.games.enabled'
const suggest = 'opendevv.games.suggest'
const originals = ['tower-stacker', 'brainvita', 'merge-2048', 'memory-match', 'lights-out',
  'color-flood', 'echo-sequence', 'water-sort', 'slide-8', 'code-breaker']
const titles = [...originals, 'pacman-opendevv', 'power-bricks', 'block-blitz', 'fruit-fusion',
  'fruit-slash', 'rope-rescue', 'brick-breaker']

// Exercise the real cross-tab cache invalidation path on entry and exit.
// Check the exact keys touched by each fixture before restoring them.
function withStorage(entries, inspect) {
  function install(data) {
    for (const [key, value] of Object.entries(data)) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))
    }
  }
  const original = Object.fromEntries(Object.keys(entries).map(k => [k, localStorage.getItem(k)]))
  try {
    install(entries)
    const result = inspect()
    for (const [key, expected] of Object.entries(entries)) {
      if (localStorage.getItem(key) !== expected) throw new Error('Unexpected change to ' + key)
    }
    return result
  } finally {
    install(original)
  }
}

function launcher(on) {
  return withStorage({ [enabled]: on }, () => {
    const h = hub()
    try {
      h.view().onFab()
      const { fab, orbit } = h.view()
      h.closeOrbit()
      return [fab.aria, orbit, h.view().fab.aria]
    } finally { h.closeOrbit() }
  })
}

function ring(open) {
  const h = hub()
  try {
    if (open) h.fab()
    const items = h.view().orbitItems.filter(item => item.events === 'auto' && item.op === '1')
    return [items.map(item => item.id), new Set(items.map(item => item.tf)).size]
  } finally { h.closeOrbit() }
}

function filter(id) {
  const h = hub()
  const previous = h.filter
  try {
    h.setFilter(id)
    const { cards, filters } = h.view()
    return [cards.map(card => card.id), filters.filter(f => f.on).map(f => f.id)]
  } finally { h.setFilter(previous) }
}

function settings(on) {
  return withStorage({ [enabled]: on, [suggest]: '1' }, () => {
    const card = new SettingsCard(() => {})
    try {
      const view = card.view()
      view.toggleSuggest()
      const after = [view.swOn.on, view.swSug.on, store.suggest(), localStorage.getItem(suggest)]
      card.view().toggleSuggest()
      return after
    } finally { card.dispose() }
  })
}

function runSuggestion(on) {
  return withStorage({ [enabled]: '1', [suggest]: on, [progress]: null }, () => {
    const card = new Suggest(() => {})
    const now = Date.now
    try {
      // Keep the clock override synchronous. No observers run between ticks.
      const start = now()
      Date.now = () => start
      card.setRunning(true)
      const initial = card.view().show
      Date.now = () => start + 6001
      const view = card.view()
      card.setRunning(false)
      return [initial, view.show, view.show && view.pick.id, card.view().show]
    } finally {
      Date.now = now
      card.dispose()
    }
  })
}

function level() {
  const p = plan(1)
  return create(monorepo(), p, 1, p.chapter.crew)
}

function move(available) {
  const s = level()
  if (!available) s.maze.cells[at(8, 15)] = WALL
  go(s)
  for (let i = 0; i < 4; i++) step(s, 0.05)
  return [s.player.x, s.score, s.eaten, s.maze.tokenCount - s.left, s.events.map(e => e.type)]
}

function maze(available) {
  const p = plan(10)
  const board = generate(p.maze.seed, p.maze.open)
  if (!available) board.cells[at(board.exit.x, board.exit.y)] = WALL
  return [p.boss, validate(board), board.tokens.filter(Boolean).length === board.tokenCount]
}

function boardHost() {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-1000px;top:0;width:400px;height:440px'
  document.body.append(host)
  return host
}

function drawToken(present) {
  const host = boardHost()
  const s = level()
  const scene = createScene2D(host, s, s.plan.chapter.accent)
  try {
    if (!present) s.tokens[at(4, 5)] = 0
    scene.frame(s, 0, 0)
    const cv = host.querySelector('canvas')
    const token = (x, y) => {
      const p = scene.toScreen(x, y)
      const pixel = cv.getContext('2d').getImageData(p.x * cv.width / host.clientWidth,
        p.y * cv.height / host.clientHeight, 1, 1).data
      return pixel[0] >= 180 && pixel[1] >= 230 && pixel[2] >= 245
    }
    return [scene.kind, token(4, 5), token(3, 5)]
  } finally {
    scene.destroy()
    host.remove()
  }
}

// Mount through the same kit and registry as a play dialog. The host is
// offscreen so its additional controls cannot disturb the workspace layout.
async function withBoard(id, inspect, callbacks = {}) {
  const host = boardHost()
  let mounted
  try {
    mounted = window.BURP.games.mount(host, id, { level: 1, sound: false, motion: 'reduced', ...callbacks })
    return await inspect(mounted, host)
  } finally {
    mounted?.destroy()
    host.remove()
  }
}

function keyboard(target, code) {
  const event = new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  target.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }))
  return event.defaultPrevented
}

function focused(tag) {
  return withBoard('merge-2048', async (board, host) => {
    const prior = document.activeElement
    const target = document.createElement(tag)
    target.tabIndex = 0
    host.append(target)
    const count = () => [...host.querySelectorAll('div')].filter(el => !el.childElementCount && /^\d+$/.test(el.textContent)).length
    try {
      target.focus({ preventScroll: true })
      const before = count()
      const handled = keyboard(document.activeElement, 'ArrowRight')
      // The new tile appears only once the 130 ms slide finishes.
      await new Promise(resolve => setTimeout(resolve, 160))
      return [before, handled, count(), board.api.held('ArrowRight')]
    } finally { prior?.focus({ preventScroll: true }) }
  })
}

function swipe(distance) {
  return withBoard('lights-out', (board, host) => {
    const directions = []
    board.api.swipe(host, dir => directions.push(dir), { keys: false })
    const point = (type, x, y) => host.dispatchEvent(new PointerEvent(type,
      { pointerType: 'touch', pointerId: 4, clientX: x, clientY: y }))
    point('pointerdown', 100, 100)
    point('pointerup', 100 - distance, 104)
    point('pointerup', 100, 200)
    return directions
  })
}

function pause(release) {
  return withBoard('lights-out', (board, host) => {
    const B = window.BURP
    let clicks = 0
    board.api.key(e => { if (e.code === 'KeyP') { clicks++; return true } })
    try {
      B.hold('menu')
      B.hold('background')
      B.hold('menu', false)
      keyboard(host, 'KeyP')
      const held = [B.held(), clicks]
      if (release) B.hold('background', false)
      keyboard(host, 'KeyP')
      return [...held, B.held(), clicks]
    } finally {
      B.hold('menu', false)
      B.hold('background', false)
    }
  })
}

function results(score) {
  const events = []
  return withBoard('lights-out', async board => {
    board.api.end(true, { score })
    board.api.end(false)
    // A successful round reports its result after the 900 ms celebration.
    await new Promise(resolve => setTimeout(resolve, 950))
    return events
  }, {
    onPass: () => events.push('pass'),
    onEnd: info => events.push([info.level, info.won, info.passed, info.score ?? null, info.stars]),
  })
}

function palette(key) {
  let moves
  return withBoard('color-flood', async (_, host) => {
    const labels = [...host.querySelectorAll('button')].filter(button => button.tabIndex >= 0)
      .map(button => button.getAttribute('aria-label'))
    const handled = keyboard(host, key)
    // The runtime coalesces HUD changes for up to 100 ms.
    await new Promise(resolve => setTimeout(resolve, 120))
    return [labels, handled, moves]
  }, { onState: ({ stats }) => { moves = stats.find(item => item.k === 'Moves').v } })
}

function cleanup(active) {
  return withBoard('lights-out', async (board, host) => {
    const events = []
    board.api.on(host, 'probe', () => events.push('input'))
    board.api.later(() => events.push('timer'), 0)
    if (!active) board.destroy()
    host.dispatchEvent(new Event('probe'))
    await new Promise(resolve => setTimeout(resolve, 10))
    return [!!host.childElementCount, events]
  })
}

function replay(replace) {
  return withBoard('lights-out', (board, host) => {
    const first = board.api
    const calls = []
    first.on(host, 'probe', () => calls.push(first.levelN))
    if (replace) board.play(11)
    host.dispatchEvent(new Event('probe'))
    return [first.levelN, board.api.levelN, board.api.L.n, host.querySelectorAll('[data-i]').length, calls]
  })
}

// Let Memory Match's opening peek finish at normal speed. A big board's wave
// outlasts the short peek of a late level, yet every card must turn back.
function peek(level) {
  return withBoard('memory-match', async (_, host) => {
    const cards = [...host.querySelectorAll('div[style*="perspective"]')]
    const up = () => cards.filter(card => card.firstElementChild.style.transform !== 'rotateY(0deg)').length
    // The peek ends about 1.1 s after the mount. A card left face up stays up.
    for (const end = performance.now() + 10000; up() && performance.now() < end;) {
      await new Promise(resolve => setTimeout(resolve, 25))
    }
    return [cards.length, up()]
  }, { level })
}

export async function run() {
  const h = hub()
  h.warm()
  const limit = performance.now() + 15000
  while (!GAMES.every(g => g.kind === 'pacman' || window.BURP?.games?.has(g.id))) {
    if (performance.now() > limit) throw new Error('Games registry did not finish loading')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  const B = window.BURP
  const colours = ['Colour 1', 'Colour 2', 'Colour 3', 'Colour 4']
  const saved = JSON.stringify({ v: 1, games: { brainvita: { level: 3, plays: 2, stars: 5 } },
    recent: ['retired-title', 'brainvita'] })
  return exercise([
    ['Game catalog lookup and shelf order', id => {
      const entry = game(id)
      return [GAMES.map(g => g.id), entry ? [entry.name, entry.cat, entry.group, entry.files] : null]
    }, 'slide-8', 'missing-game', [titles, ['Slide 8', 'puzzle', 'legacy',
      ['burp/games/slide-8/play.js', 'burp/games/slide-8/index.js']]], [titles, null]],
    ['Packed game resource resolution', name => {
      const url = B.res(name)
      return url ? [new URL(url).protocol, !!window.__BB_RES['beat-boredom/' + name]] : null
    }, 'burp/games/_shared/legacy.js', 'unknown/file.js', ['blob:', true], null],
    ['Runtime registry mounts a board or a loading indicator', id => withBoard(id, (board, host) =>
      [B.games.has(id), B.games.goal(id, 1), host.querySelectorAll('[data-i]').length,
        host.querySelector('[aria-busy]')?.getAttribute('aria-label') || null]),
    'lights-out', 'missing-game', [true, 'Switch off every light (par 2)', 9, null], [false, '', 0, 'Game is loading']],
    ['Shared arcade goal awards a pass only once', points => {
      const calls = []
      const api = { pass: info => calls.push(info.score), sfx: name => calls.push(name), float: (_, note) => calls.push(note) }
      const state = { passed: false }
      for (let i = 0; i < 2; i++) B.shared['arcade-b'].passOnce(api, state, points, 34)
      return [state.passed, calls]
    }, 34, undefined, [true, [34, 'fanfare', 'Level cleared! Keep going']], [false, []]],
    ['Launcher respects disabled games mode', launcher, '1', '0', ['Open all games', true, 'Games'], ['Games', false, 'Games']],
    ['Ring exposes ten distinct interactive positions only when open', ring, true, false, [originals, 10], [[], 0]],
    ['Shelf omits games missing from recent history', raw => withStorage({ [progress]: raw }, () =>
      h.view().recent.map(card => card.label)), saved, '{', ['Brainvita, Level 3'], []],
    ['Arcade filter and unknown category', filter, 'arcade', 'retired',
      [['tower-stacker', 'fruit-fusion', 'fruit-slash', 'brick-breaker'], ['arcade']], [titles, []]],
    ['Game stars and totals survive a cache refresh', raw => withStorage({ [progress]: raw }, () => {
      const { totals, recent } = h.view()
      return [totals.played, totals.stars, totals.cleared, recent.map(g => g.starsText)]
    }), saved, null, ['1 of 17', '5', '2', ['★ 5']], ['0 of 17', '0', '0', []]],
    ['Maze movement consumes a reachable token once', move, true, false, [8, 10, 1, 1, ['token']], [9, 0, 0, 0, []]],
    ['Generated review maze detects a blocked exit', maze, true, false, [true, [], true],
      [true, ['dead end at 8,7', 'dead end at 10,7', 'house exit blocked'], true]],
    ['Canvas draws only remaining maze tokens', drawToken, true, false, ['2d', true, true], ['2d', false, true]],
    ['Games mode guards the suggestion switch', settings, '1', '0', [true, true, false, '0'], [false, false, true, '1']],
    ['Delayed game offer follows the active run', runSuggestion, '1', '0',
      [false, true, 'pacman-opendevv', false], [false, false, false, false]],
    ['Chapter card follows the unlocked maze level', raw => withStorage({ [progress]: raw }, () => {
      const { chapter, levelName, cta, crew } = h.view().hero
      return [chapter, levelName, cta, crew[0].id]
    }), JSON.stringify({ v: 1, games: { 'pacman-opendevv': { level: 6 } } }), null,
    ['Chapter 2 · Blueprint Maze', 'Whiteboard', 'Play level 6', 'bot-architect'],
    ['Chapter 1 · Sprint Zero', 'Kickoff', 'Play level 1', 'bot-planner']],
    ['Tile controls ignore focused text inputs', focused, 'div', 'input', [2, true, 3, false], [2, false, 2, false]],
    ['Touch swipe rejects a short gesture and stray release', swipe, 45, 6, ['left'], []],
    ['Paused game waits for every hold to release', pause, true, false, [true, 0, false, 1], [true, 0, true, 0]],
    ['Round results award stars once with or without a score', results, 2, undefined,
      ['pass', [1, true, true, 2, 3]], ['pass', [1, true, true, null, 1]]],
    ['Named colour buttons have matching keyboard shortcuts', palette, '1', '5',
      [colours, true, '1 / 14'], [colours, false, '0 / 14']],
    ['Destroying a game clears its board, listeners and timers', cleanup, true, false,
      [true, ['input', 'timer']], [false, []]],
    ['Replacing a level disconnects its previous inputs', replay, true, false,
      [1, 11, 4, 16, []], [1, 1, 3, 9, [1]]],
    ['Memory Match turns every card back after the peek on big boards', peek, 100, 79, [36, 0], [30, 0]],
  ])
}
