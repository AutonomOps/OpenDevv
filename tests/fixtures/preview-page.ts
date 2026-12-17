/**
 * A preview page without a browser: the bridge runs in a vm context whose dialogs behave like the sandboxed frame's,
 * and a PreviewHost talks to it through a stand-in frame. Tests drive check_preview and run_in_preview end to end.
 */
import type { TestContext } from 'node:test'
import vm from 'node:vm'
import { Engine } from '../../packages/harness/src/Engine'
import { BRIDGE, PreviewHost } from '../../packages/workspaces/src/preview'
import { Workspace } from '../../packages/workspaces/src/Workspace'

// The preview frame is sandboxed without allow-modals, so the browser answers a page's dialogs by itself and tells
// nobody: alert and print do nothing, confirm returns false and prompt null. In a live run a generated app warned with
// alert() when a delete was refused, and the preview dropped the warning without a trace. These stand-ins behave the
// way the sandbox does.
export const blocked = { alert: () => undefined, print: () => undefined, confirm: () => false, prompt: () => null }

/** A preview document with the bridge installed. Everything it sends to the host is kept in `posted` and passed to `send`. */
export function previewPage(ticket = 'ticket', send?: (message: any) => void) {
  const posted: any[] = []
  const listeners: Record<string, ((event: any) => void)[]> = {}
  const replies = new Map<string, (reply: any) => void>()
  const parent = {
    postMessage: (message: any) => {
      posted.push(message)
      if (message.kind === 'eval') replies.get(message.id)?.(message)
      send?.(message)
    },
  }
  // Just enough document for the note the bridge shows a person: elements by id, and a root to attach them to.
  const attached = new Set<any>()
  const document = {
    title: 'Sample',
    getElementById: (id: string) => [...attached].find(el => el.id === id) ?? null,
    createElement: (tag: string) => {
      const el: any = { tag, id: '', textContent: '', style: {}, setAttribute(name: string, value: string) { el[name] = value }, remove() { attached.delete(el) } }
      return el
    },
    documentElement: { appendChild: (el: any) => attached.add(el) },
  }
  // The page's clock, which only `tick` moves: the bridge times scripts out and tells a person's recent click apart.
  let clock = 1_000_000
  const page: any = vm.createContext({
    ...blocked, parent, location: { hash: '#' + ticket }, document, navigator: {}, Date: { now: () => clock },
    console: { log() {}, info() {}, warn() {}, error() {} },
    // The bridge's timers (a note's removal, wait()) never need to fire in these tests.
    setTimeout: () => 0, clearTimeout: () => {},
    addEventListener: (type: string, listener: (event: any) => void) => { (listeners[type] ||= []).push(listener) },
  })
  vm.runInContext('globalThis.window = globalThis', page)
  vm.runInContext(BRIDGE, page)
  const dispatch = (type: string, event: any = {}) => listeners[type]?.forEach(listener => listener(event))
  const lines = () => posted.filter(m => m.kind === 'console').map(m => `${m.level}: ${m.text}`)
  let evals = 0
  /** Runs `script` the way PreviewHost.evaluate does and resolves with the bridge's reply: { ok, result }. */
  const evaluate = (script: string) => new Promise<any>(resolve => {
    const id = 'e' + ++evals
    replies.set(id, resolve)
    dispatch('message', { source: parent, data: { __opendevvEval: 1, id, ticket, script } })
  })
  /** The note the page shows a person, if any. */
  const note = () => document.getElementById('__opendevv-note')?.textContent ?? null
  const tick = (ms: number) => { clock += ms }
  /** A click as the browser delivers it: trusted when a person made it, untrusted when a script dispatched it. */
  const input = (trusted: boolean) => ['pointerdown', 'mousedown', 'click'].forEach(type => dispatch(type, { type, isTrusted: trusted }))
  // Scripts the tests run in the page can click as a person would, or as the agent's helpers do.
  page.personClicks = () => input(true)
  page.agentClicks = () => input(false)
  return { page, parent, posted, dispatch, lines, evaluate, note, tick, input }
}

/**
 * A host that has loaded a bridge page, and an engine whose preview tools drive it. `onLoad` runs page code after the
 * host accepts the page's messages and before the page fires load, as the page's own scripts would.
 */
export async function drivenPreview(t: TestContext, { onLoad }: { onLoad?: (page: any) => void } = {}) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } })
  let doc: ReturnType<typeof previewPage> | undefined
  // The frame carries the host's messages to the bridge page; the page's messages come back as the frame's.
  const frame: any = {
    src: '', setAttribute() {},
    contentWindow: { postMessage: (data: unknown) => doc?.dispatch('message', { source: doc.parent, data }) },
  }
  // What the preview's own console shows a person.
  const shown: any[] = []
  const host = new PreviewHost(() => frame, (entry: any) => shown.push(entry))
  t.after(() => {
    host.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('index.html', '<button id="remove">Remove</button>')
  const loading = host.load('<button id="remove">Remove</button>', undefined, ws.revision)
  const ticket = frame.src.split('#')[1]
  doc = previewPage(ticket, data => host._onMsg({ origin: 'null', source: frame.contentWindow, data }))
  host._onMsg({ origin: 'null', source: frame.contentWindow, data: { __opendevv: 1, ticket, kind: 'preview-host' } })
  onLoad?.(doc.page)
  doc.dispatch('load')
  const loaded = await loading
  if (!loaded.ok) throw new Error('The preview page did not load.')
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, preview: host, emit: () => {}, approve: async () => 'yes' })
  const tool = (name: string) => engine.tools('read', { qa: true }).find((t: any) => t.name === name)!
  /** run_in_preview's reply, parsed. */
  const run = async (script: string) => JSON.parse(await engine.runTool('evaluator', tool('run_in_preview'), { script }) as string)
  return { host, engine, ws, page: doc.page, loaded, run, shown }
}
