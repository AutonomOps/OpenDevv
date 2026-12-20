import { exercise } from './assertions.mjs'
import { AskCode } from '../../packages/ask-code/src/controller'
import { AskAnswer } from '../../packages/ask-code/src/AskAnswer'
import { retrieve } from '../../packages/ask-code/src/retrieve'
import { parseAnswer } from '../../packages/ask-code/src/parse'
import { askCodeSection } from '../../packages/renderer/src/app/views/askcode'
import { CodeGraph } from '../../packages/graph/src/indexer'
import { ensureKnowledge } from '../../packages/graph/src/knowledge'
import { buildScene } from '../../packages/graph/src/layout'
import { GraphCanvas } from '../../packages/graph/src/GraphCanvas'
import { fanSpec, paintFan } from '../../packages/graph/src/fan'
import { paint } from '../../packages/graph/src/paint'
import { Workspace } from '../../packages/workspaces/src/Workspace'
import { setKvBackend } from '../../packages/workspaces/src/kv'

const files = {
  'profile.ts': 'export function loadProfile() { return 1 }',
  'header.ts': "import { loadProfile } from './profile'\nexport function showHeader() { return loadProfile() }",
}

async function project(sources = files) {
  const ws = new Workspace({
    id: crypto.randomUUID(), name: 'profile', kind: 'local',
    source: {
      scan: async () => Object.entries(sources).map(([path, text]) => ({ path, size: text.length })),
      load: async path => sources[path],
    },
  })
  await ws.scan()
  const graph = new CodeGraph(ws.id, ws.name, ws.kind)
  await graph.index(ws)
  await ensureKnowledge(graph, path => ws.read(path))
  const store = { ws, graph, graphNow() { return this.graph }, session: {}, eui: { page: 'ask' }, es: { graph: true }, onChange() {}, changed() {}, notify() {} }
  const ask = store.askCode = new AskCode(store)
  ask.libReady = true
  ask.workspaceChanged()
  function view() {
    const out = {}
    askCodeSection(store, out)
    return out
  }
  return { ask, ws, graph, store, view }
}

const profile = 'profile.ts#loadProfile'
const header = 'header.ts#showHeader'

// Use the host's React implementation and remove this test's root and any
// styles first installed by these components when the interaction finishes.
function mount(Component, inspect) {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-900px;top:0;width:640px;height:480px'
  document.body.appendChild(host)
  const added = ['opendevv-cw-css', 'eg-graph-css'].filter(id => !document.getElementById(id))
  const { React, ReactDOM } = window
  const root = ReactDOM.createRoot(host)
  const render = props => ReactDOM.flushSync(() => root.render(React.createElement(Component, props)))
  try { return inspect(render, host) } finally {
    root.unmount()
    host.remove()
    for (const id of added) document.getElementById(id)?.remove()
  }
}

// Chat saves have one intentional destination. Verify the actual stored
// messages before discarding the temporary workspace's transcript.
async function withTranscript({ ask, ws }, read) {
  const key = 'opendevv.askcode.' + ws.id
  if (localStorage.getItem(key) !== null) throw new Error('Workspace already exists')
  try {
    return await read(key)
  } finally {
    localStorage.removeItem(key)
  }
}

function streamedAnswer(chunks, { ask, view }) {
  const answer = { role: 'assistant', id: 'a', busy: true, text: '' }
  ask.msgs = [answer]
  return mount(AskAnswer, (render, host) => chunks.map(chunk => {
    answer.text += chunk
    const data = view().askMsgs[0]
    render(data)
    return [data.thinking, host.querySelector('p')?.textContent || '', host.querySelectorAll('button').length]
  }))
}

async function workspaceReset(active) {
  const p = await project()
  return withTranscript(p, () => {
    const { ask, ws, store } = p
    ask.msgs = [{ id: 'question', role: 'user', text: 'Find profile' }]
    ask.input = 'draft'
    ask.cite('profile.ts', 1)
    ask.renameOpen()
    store.ws = null
    ask.workspaceChanged()
    const detached = [ask.input, ask.sel, ask.lit, ask.ren.open, ask.msgs.length, ask.g]
    if (active) {
      store.ws = ws
      store.session = {}
      ask.workspaceChanged()
    }
    return [detached, !!ask.g, ask.msgs.map(m => m.text), ask.load(ws.id).map(m => m.text)]
  })
}

async function conversation(valid) {
  const p = await project()
  return withTranscript(p, key => {
    const { ask, ws } = p
    ask.msgs = Array.from({ length: 42 }, (_, id) => ({ role: 'user', id, text: String(id), busy: true }))
    ask.save()
    const saved = JSON.parse(localStorage.getItem(key))
    if (!valid) localStorage.setItem(key, '{')
    const loaded = ask.load(ws.id)
    return [saved.length, saved.some(m => 'busy' in m), loaded.length, loaded.at(0)?.text, loaded.at(-1)?.text,
      loaded.every(m => m.busy === false), localStorage.getItem(key) === (valid ? JSON.stringify(saved) : '{')]
  })
}

async function preview(p, name) {
  const { ask, view } = p
  ask.pick(profile)
  view().askNode.onRename()
  view().onAskRenTo({ target: { value: name } })
  await view().onAskRenGo()
  return view()
}

async function undo(stale) {
  const p = await project()
  return withTranscript(p, async () => {
    const { ask, ws, view } = p
    const plan = await preview(p, 'readProfile')
    await plan.onAskRenGo()
    const label = view().askRenUndoLabel
    if (stale) await ws.write('profile.ts', 'export function customProfile() {}')
    await ask.renameUndo()
    return [label, view().askRenUndo, await ws.read('profile.ts'), await ws.read('header.ts'),
      ws.changes().map(c => c.path), ask.load(ws.id).map(m => m.text.split('**')[1])]
  })
}

function canvas() {
  const el = document.createElement('canvas')
  el.width = 640
  el.height = 480
  return el.getContext('2d', { willReadFrequently: true })
}

const state = {
  view: { s: 1, tx: 200, ty: 200 }, w: 640, h: 480, hover: -1, selected: null, lit: [],
  since: new Map(), labels: 0, skin: 'light', now: 0, reduced: true,
}

function navigation(scene) {
  return mount(GraphCanvas, (render, host) => {
    const picks = []
    render({ scene, onPick: id => picks.push(id), skin: 'regular', labels: 0 })
    const el = host.querySelector('canvas')
    const { left, top } = el.getBoundingClientRect()
    const point = (type, x, y) => el.dispatchEvent(new PointerEvent('pointer' + type,
      { bubbles: true, clientX: left + x, clientY: top + y, pointerId: 1 }))
    const click = (x, y) => { point('down', x, y); point('up', x, y) }
    // Two nodes 100 units apart fit at 3x. Zooming around the centre by
    // 1.3 moves the left node 45 pixels left. Dragging shifts it down 70.
    click(170, 240)
    host.querySelector('[aria-label="Zoom in"]').click()
    click(125, 240)
    point('down', 320, 240)
    point('move', 320, 310)
    point('up', 320, 310)
    click(125, 310)
    host.querySelector('[aria-label="Fit to view"]').click()
    click(170, 240)
    return picks
  })
}

export async function run() {
  // This bundle has its own KV module. Keep parse caches out of IndexedDB
  // and reject any write outside the indexer's expected cache namespace.
  const writes = []
  setKvBackend({ async get() {}, async set(key) { writes.push(key) } })
  try {
    const full = await project()
    const empty = await project({})
    const scene = buildScene(full.graph, 'full', [], ['Function'], 'kind')
    const blank = buildScene(empty.graph, 'full', [], ['Function'], 'kind')
    const ctx = canvas()
    const rows = await exercise([
      ['Ask Code retrieves numbered source evidence from the index', ready => {
        const { graph, ask, ws } = ready ? full : empty
        const pack = retrieve(graph, ask.k, 'Trace showHeader to loadProfile', ws.id)
        return [pack.evidence.slice(0, 2).map(e => [e.n, e.at, e.snippet]), pack.proof?.hops.map(h => [h.rel, h.at]) || []]
      }, true, false, [[[1, 'header.ts:2', 'export function showHeader() { return loadProfile() }'], [2, 'profile.ts:1', files['profile.ts']]], [['calls', 'header.ts:2']]], [[], []]],
      ['Ask Code accepts only indexed paths and deduplicates citation ranges', path => {
        const text = path + ':2-4 and ' + path + ':2'
        return parseAnswer(text, file => full.graph.facts.has(file)).cites
      }, 'header.ts', '../header.ts', [{ file: 'header.ts', line: 2 }], []],
      ['Ask Code renders successive answer chunks before completion', chunks => streamedAnswer(chunks, full),
        ['', 'Read ', '`profile.ts:1`'], [''], [[true, '', 0], [false, 'Read ', 0], [false, 'Read profile.ts:1', 1]], [[true, '', 0]]],
      ['Ask Code keeps a partial Markdown table readable', text => mount(AskAnswer, (render, host) => {
        render({ blocks: full.ask.blocksFor({ role: 'assistant', text, busy: true }) })
        return [[...host.querySelectorAll('th,td')].map(cell => cell.textContent), host.querySelector('p')?.textContent || '']
      }), '| File |\n| --- |\n| header.ts |', '| File |\n| --- |\n|', [['File', 'header.ts'], ''], [['File'], '|']],
      ['Ask Code citation links select and light the referenced function', file => mount(AskAnswer, (render, host) => {
        const { ask, graph, view } = full
        ask.pick(null)
        ask.light([], '')
        ask.msgs = [{ id: 'answer', role: 'assistant', busy: true, text: '`' + file + ':2`' }]
        render(view().askMsgs[0])
        const button = host.querySelector('button')
        button?.click()
        return [button?.title || '', ask.sel, graph.lit.ids, view().askNode?.at || '']
      }), 'header.ts', 'deleted.ts', ['Show on the graph', header, [header], 'header.ts:2'], ['', null, [], '']],
      ['Ask Code detaches workspace state and restores only the saved conversation', workspaceReset,
        true, false, [['', null, [], false, 0, null], true, ['Find profile'], ['Find profile']], [['', null, [], false, 0, null], false, [], ['Find profile']]],
      ['Ask Code retains forty messages and ignores unreadable session memory', conversation,
        true, false, [40, false, 40, '2', '41', true, true], [40, false, 0, null, null, true, true]],
      ['Ask Code undo restores both files and refuses a changed revision', undo, false, true,
        ['Undo loadProfile → readProfile', false, files['profile.ts'], files['header.ts'], [], ['Rename applied.', 'Rename undone.']],
        ['Undo loadProfile → readProfile', false, 'export function customProfile() {}', files['header.ts'].replaceAll('loadProfile', 'readProfile'), ['header.ts', 'profile.ts'], ['Rename applied.']]],
      ['Ask Code hands only completed answers and evidence to the PDF drawer', busy => {
        const { ask, view } = full
        ask.present.open = false
        ask.present.sig = ''
        ask.present.source = null
        ask.msgs = [{ role: 'user', text: 'Where?', id: 'q' }, { role: 'assistant', id: 'a', busy, text: 'header.ts:2', evidence: [{ at: 'header.ts:2' }] }]
        view().onAskPdf()
        const v = view()
        return [v.askCanPresent, v.askPresentOpen, v.askPresentSource?.messages.map(m => m.text) || [], v.askPresentSource?.evidence || []]
      }, false, true, [true, true, ['Where?', 'header.ts:2'], ['header.ts:2']], [false, false, [], []]],
      ['Ask Code widget selection resolves a live graph card or an empty state', widgetId => {
        const blocks = full.ask.blocksFor({ role: 'widget', widgetId })
        return mount(AskAnswer, (render, host) => {
          render({ blocks })
          return [blocks[0].t, host.querySelector('h3')?.textContent || '', host.textContent === 'Nothing to show for this widget in this repository.', blocks[0].spec?.data.items[0] || null]
        })
      }, 'agent.graph-stats', 'agent.missing', ['card', 'profile in OpenDevv-Graph', false, { label: 'Files', value: '2' }], ['md', '', true, null]],

      ['Graph canvas clears painted nodes when the scene empties', ready => {
        const animating = paint(ctx, ready ? scene : blank, state, 1)
        return [animating, scene.nodes.map(n => ctx.getImageData(Math.round(n.x + 200), Math.round(n.y + 200), 1, 1).data[3] > 0)]
      }, true, false, [false, [true, true]], [false, [false, false]]],
      ['Graph fan draws a selectable incoming call and its focus', selected => {
        const spec = fanSpec(scene, selected, [])
        if (!spec) return null
        const hits = []
        paintFan(ctx, scene, state, 1, spec, hits)
        return [spec.mode, spec.items.map(i => [i.dir, i.rel]), hits.map(h => h.id), hits.every(h => h.x >= 0 && h.y >= 0 && h.x + h.w <= state.w && h.y + h.h <= state.h)]
      }, profile, null, ['node', [['in', 'CALLS']], [header, profile], true], null],
      ['Graph style preference selects matching canvas and answer skins', skin => {
        const key = 'opendevv.graph.skin'
        const previous = localStorage.getItem(key)
        try {
          localStorage.setItem(key, skin)
          const v = full.view()
          const actual = mount(GraphCanvas, (render, host) => {
            render({ scene })
            return host.firstChild.dataset.graphSkin
          })
          return [actual, v.askSkin, v.askAnswerSkin, localStorage.getItem(key)]
        } finally {
          if (previous === null) localStorage.removeItem(key)
          else localStorage.setItem(key, previous)
        }
      }, 'glossy', 'missing', ['glossy', 'glossy', 'glossy', 'glossy'], ['regular', 'regular', 'light', 'missing']],
      ['Graph pointer picks follow zoom pan and fit', ready => navigation(ready
        ? { ...scene, nodes: scene.nodes.map((n, i) => ({ ...n, x: i * 100, y: 0 })) } : blank),
        true, false, [header, header, header, header], [null, null, null, null]],
      ['Graph kind filters remove excluded nodes and dangling edges', kinds => {
        const filtered = buildScene(full.graph, 'full', [], kinds)
        return [filtered.nodes.map(n => n.id).sort(), [...filtered.types]]
      }, ['Function'], ['Route'], [[header, profile], [0]], [[], []]],
      ['Graph inspector follows the incoming call to its source', ready => {
        const { view } = ready ? full : empty
        view().onAskPick(profile)
        const card = view().askNode
        const caller = card?.conns.find(c => c.label === '← calls showHeader')
        caller?.onClick()
        return [card?.at || '', caller?.label || '', view().askNode?.at || '']
      }, true, false, ['profile.ts:1', '← calls showHeader', 'header.ts:2'], ['', '', '']],
      ['Graph rename review lists the definition import and call without writing', async name => {
        const p = await project()
        const v = await preview(p, name)
        return [v.askRenGoLabel, v.askRenEdits.map(e => [e.at, e.after]), p.ws.changes(), p.ask.load(p.ws.id)]
      }, 'readProfile', '', ['Apply 3', [['header.ts:1', "import { readProfile } from './profile'"], ['header.ts:2', 'export function showHeader() { return readProfile() }'], ['profile.ts:1', 'export function readProfile() { return 1 }']], [], []], ['Preview', [], [], []]],
    ])
    if (writes.some(key => !key.startsWith('graph:'))) throw new Error('Unexpected workspace persistence')
    if (full.ws.changes().length || empty.ws.changes().length) throw new Error('Unexpected shared workspace edits')
    return rows
  } finally { setKvBackend(null) }
}
