import assert from 'node:assert/strict'
import test, { afterEach, beforeEach, mock } from 'node:test'

// <OpenDevvMascot> when its object will never be drawn: its children take the canvas's place. One Mascot instance is
// rendered by a minimal React (hook slots persist across renders, the canvas ref is set on commit, effects run after
// it, a state change renders again on settle()). The scheduler runs for real against a fake X3G engine.
const queue: ((now: number) => void)[] = []
const idle: ((deadline: IdleDeadline) => void)[] = []
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1 }) as any
Object.assign(globalThis, {
  window: win,
  document: { createElement: () => ({}) },
  requestAnimationFrame: (fn: (now: number) => void) => queue.push(fn),
  cancelAnimationFrame: () => {},
  requestIdleCallback: (fn: (deadline: IdleDeadline) => void) => idle.push(fn),
})
const S = await import('../packages/visuals/src/mascot/scheduler')
const { Mascot } = await import('../packages/visuals/src/mascot/Mascot')

const canvasEl = () => ({
  width: 300, height: 150, clientWidth: 24, clientHeight: 24, isConnected: true,
  getContext: () => ({ clearRect() {}, drawImage() {} }),
})

function instance(first: any) {
  const slots: any[] = []
  const cleanups: (() => void)[] = []
  let i = 0
  let mounted = false
  let dirty = false
  let props = first
  let el: any = null
  const out: { node: any; canvases: number } = { node: null, canvases: 0 }
  win.React = {
    createElement: (type: unknown, attrs: any, ...children: unknown[]) => ({ type, props: attrs || {}, children }),
    useRef: (v: unknown) => slots[i++] ??= { current: v },
    useState: (v: unknown) => {
      const k = i++
      if (!(k in slots)) slots[k] = v
      return [slots[k], (n: unknown) => { if (slots[k] !== n) { slots[k] = n; dirty = true } }]
    },
    useEffect: (fn: () => any, deps?: unknown[]) => {
      i++
      if (deps && mounted) return
      after.push(fn)
    },
  }
  let after: (() => any)[] = []
  const render = () => {
    i = 0
    after = []
    out.node = (Mascot as any)(props)
    // commit: a canvas keeps its element across renders; one that comes back is a new element
    const isCanvas = out.node.type === 'canvas'
    if (isCanvas && !el) { el = canvasEl(); out.canvases++ }
    if (!isCanvas) el = null
    slots[0].current = el
    after.forEach((fn) => { const undo = fn(); if (typeof undo === 'function') cleanups.push(undo) })
    mounted = true
  }
  render()
  return {
    out,
    rerender(next: any) { props = next; render() },
    settle() {
      queue.splice(0).forEach((fn) => fn(0))
      idle.splice(0).forEach((fn) => fn({ didTimeout: false, timeRemaining: () => 50 }))
      if (dirty) { dirty = false; render() }
    },
    unmount() { cleanups.forEach((fn) => fn()) },
  }
}

const softwareEngine = (soft = true) => {
  const X: any = { K: {}, SIZE: 1024, software: soft, defs: { a: { dur: 2 }, b: { dur: 2 } }, built: 0 }
  X.softwareGL = () => !!X.software
  X.view = () => { X.built++; return { dispose() {} } }
  X.render = () => true
  X.onReady = (cb: () => void) => cb()
  win.X3G = X
  return X
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
afterEach(() => mock.timers.reset())

test('without children, a decorative page on software WebGL keeps the empty canvas and tells the owner once', () => {
  softwareEngine()
  const told: string[] = []
  const m = instance({ obj: 'a', play: false, onError: (id: string, msg: string) => told.push(id + ': ' + msg) })
  try {
    m.settle()
    m.settle()
    assert.deepEqual(told, ['a: ' + S.SOFTWARE_GL])
    assert.equal(m.out.node.type, 'canvas', 'no fallback was given: the canvas stays')
  } finally {
    m.unmount()
  }
})

test('with children, the fallback takes the canvas\'s place until the object changes', () => {
  const X = softwareEngine()
  const icon = { type: 'svg', props: {}, children: [] }
  const m = instance({ obj: 'a', play: false, children: [icon] })
  try {
    assert.equal(m.out.node.type, 'canvas')
    m.settle()
    assert.equal(m.out.node.type, 'span', 'a box of the canvas\'s size takes its place')
    assert.equal(m.out.node.props['data-obj'], 'a', 'and keeps its data-obj')
    assert.deepEqual(m.out.node.children, [icon], 'the children stand in for the canvas')
    assert.equal(S.debugState().records, 0, 'the record is released')
    m.rerender({ obj: 'b', play: false, children: [icon] })
    assert.equal(m.out.node.type, 'canvas', 'another object gets its own chance')
    assert.equal(S.debugState().records, 1)
    m.settle()
    assert.equal(m.out.node.props['data-obj'], 'b')
    assert.equal(X.built, 0, 'nothing was built')
    // with a GPU the same children never show: the canvas is drawn
    X.software = false
    m.rerender({ obj: 'a', play: false, children: [icon] })
    m.settle()
    assert.equal(m.out.node.type, 'canvas')
    assert.equal(m.out.canvases, 3)
  } finally {
    m.unmount()
  }
})

test('with a GPU the children never show: not for a known id, an unknown id or a failed build', () => {
  const X = softwareEngine(false)
  const icon = { type: 'svg', props: {}, children: [] }
  const told: string[] = []
  const onError = (id: string, msg: string) => told.push(id + ': ' + msg)
  const warn = mock.method(console, 'warn', () => {})
  const error = mock.method(console, 'error', () => {})
  const known = instance({ obj: 'a', play: false, children: [icon], onError })
  const unknown = instance({ obj: 'nope', play: false, children: [icon], onError })
  try {
    for (let i = 0; i < 4; i++) { known.settle(); unknown.settle() }
    assert.equal(X.built, 1, 'the known object is drawn')
    assert.equal(known.out.node.type, 'canvas')
    assert.deepEqual(told, ['nope: Unknown object'], 'the owner still hears of the unknown id')
    assert.equal(unknown.out.node.type, 'canvas', 'an unknown id keeps its empty canvas, as without children')
    assert.equal(unknown.out.canvases, 1)
  } finally {
    known.unmount()
    unknown.unmount()
  }
  X.view = () => { throw new Error('bad mesh') }
  const broken = instance({ obj: 'b', play: false, children: [icon], onError })
  try {
    for (let i = 0; i < 4; i++) broken.settle()
    assert.deepEqual(told.slice(1), ['b: bad mesh'])
    assert.equal(broken.out.node.type, 'canvas', 'a failed build keeps its empty canvas too')
  } finally {
    broken.unmount()
    warn.mock.restore()
    error.mock.restore()
  }
})

test('without WebGL the children take the canvas\'s place, as on software WebGL', () => {
  const X = softwareEngine(false)
  const K = X.K
  delete X.K // the engine never started
  X.failed = 'no context'
  const icon = { type: 'svg', props: {}, children: [] }
  const m = instance({ obj: 'a', play: false, children: [icon] })
  try {
    m.settle()
    assert.equal(m.out.node.type, 'span')
    assert.equal(m.out.node.props['aria-hidden'], 'true', 'the stand-in is decoration, as the canvas is')
    assert.deepEqual(m.out.node.children, [icon])
  } finally {
    m.unmount()
    X.K = K
    delete X.failed
  }
})

test('with a GPU an empty obj with children keeps its canvas: no report, no fallback', () => {
  softwareEngine(false)
  const icon = { type: 'svg', props: {}, children: [] }
  const m = instance({ obj: '', play: false, children: [icon] })
  try {
    assert.equal(m.out.node.type, 'canvas', 'the first render draws no fallback')
    m.settle()
    m.settle()
    assert.equal(m.out.node.type, 'canvas')
  } finally {
    m.unmount()
  }
})

test('only a page that can never draw the object counts as never drawn', () => {
  assert.equal(S.neverDrawn(S.SOFTWARE_GL), true)
  assert.equal(S.neverDrawn('WebGL unavailable: no context'), true)
  assert.equal(S.neverDrawn('Unknown object'), false)
  assert.equal(S.neverDrawn('bad mesh'), false)
})
