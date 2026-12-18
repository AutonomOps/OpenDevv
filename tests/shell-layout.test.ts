import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { SIZES, layoutName, shellGeometry } from '../packages/renderer/src/app/views/layout'

const layout = (extra: any = {}) => ({ railMode: 'auto', leftOpen: false, leftW: 280, leftTab: 'sessions', rightW: null, closed: [], expanded: false, ...extra })

/** The shell geometry of a window of W×H on `page`, with the explorer open or not. */
function geometry(W: number, H: number, page: string, projectsOpen = false) {
  const g = globalThis as any
  const had = 'window' in g
  const prev = g.window
  g.window = { innerWidth: W, innerHeight: H }
  try {
    return shellGeometry({ eui: { page, projectsOpen, layout: layout() } })
  } finally {
    if (had) g.window = prev
    else delete g.window
  }
}

test('the layout is split while AI Coding keeps the workbench in flow, else overlay', () => {
  assert.equal(layoutName(geometry(1920, 1080, 'code')), 'split')
  assert.equal(layoutName(geometry(2560, 1440, 'code')), 'split')
  assert.equal(layoutName(geometry(1920, 1080, 'code', true)), 'split', 'the rail folds, so the explorer still fits')
  assert.equal(layoutName(geometry(1700, 1000, 'code', true)), 'overlay', 'too little room beside the explorer')
  assert.equal(layoutName(geometry(1440, 900, 'code')), 'overlay')
  assert.equal(layoutName(geometry(2560, 1440, 'home')), 'overlay', 'only AI Coding has a column for the workbench')
  assert.equal(layoutName(geometry(1024, 768, 'code')), 'overlay')
  assert.equal(layoutName(geometry(390, 760, 'code')), 'overlay')
})

test('the app root carries the layout next to the rail state', () => {
  const html = readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8')
  assert.match(html, /<div data-screen-label="OpenDevv app" data-rail="\{\{ railState \}\}" data-layout="\{\{ layoutName \}\}"/)
})

test('panels over the page keep the layout\'s right edge instead of a fixed offset', () => {
  for (const [W, H] of [[2560, 1440], [1440, 900], [390, 760]]) assert.equal(geometry(W, H, 'code').edgeR, SIZES.gutter + 12)
  const html = readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8')
  assert.doesNotMatch(html, /right:84px/)
  assert.match(html, /--rail-w:\{\{ railW \}\};--edge-r:\{\{ edgeR \}\}/, 'the app root sets the edge beside the rail width')
  for (const label of ['OpenDevv-Graph overlay', 'Code graph build-up']) {
    const at = html.indexOf(`data-screen-label="${label}"`)
    assert.match(html.slice(at, html.indexOf('>', at)), /right:var\(--edge-r\)/, label)
  }
  assert.match(html, /<iframe src="\{\{ extrasSrc \}\}"[^>]*right:var\(--edge-r\);width:calc\(100% - var\(--edge-r\)\)/)
})
