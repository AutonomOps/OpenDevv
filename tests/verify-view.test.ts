import assert from 'node:assert/strict'
import test from 'node:test'
import { contextMeterView } from '../packages/renderer/src/app/views/contextMeter'
import { harnessStripSection } from '../packages/renderer/src/app/views/harnessStrip'
import { LITE_INFO, strategySection } from '../packages/renderer/src/app/views/strategies'
import { testsSection } from '../packages/renderer/src/app/views/tests'
import { verifySettingsSection } from '../packages/renderer/src/app/views/verifySettings'
import { Store } from '../packages/renderer/src/store/Store'

/** The real event reducer without the browser UI. */
function reducer() {
  const store: Store = Object.create(Store.prototype)
  store.changed = store.autoscroll = () => {}
  const run: any = { id: 'run', graph: { strategy: 'solo', nodes: [{ id: 'verify', state: 'idle', sub: '' }] } }
  const session = { run, blocks: [] as any[], trace: [] as any[] }
  return { store, run, session, send: (ev: any) => store.onEvent(session, ev) }
}

test('a verify run is one stream line that its result replaces, and the run keeps its latest state', () => {
  const { run, session, send } = reducer()
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'running', command: 'npm test', round: 1, rounds: 3 })
  assert.deepEqual(session.blocks.map(b => b.text), ['Verify · running npm test · round 1 of 3'])
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'failed', command: 'npm test', round: 1, rounds: 3, exit: 2, ms: 3100, digest: 'error TS2322', reason: 'error TS2322: Type…' })
  assert.equal(session.blocks.length, 1)
  assert.equal(session.blocks[0].text, 'Verify · npm test failed (exit 2) in 3.1 s · round 1 of 3: error TS2322: Type…')
  assert.deepEqual(session.blocks[0].verify, { state: 'failed', command: 'npm test', round: 1, exit: 2, ms: 3100, digest: 'error TS2322' })
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'running', command: 'npm test', round: 2, rounds: 3 })
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'passed', command: 'npm test', round: 2, rounds: 3, exit: 0, ms: 900, lesson: 'npm test failed…' })
  assert.deepEqual(session.blocks.map(b => b.text), [
    'Verify · npm test failed (exit 2) in 3.1 s · round 1 of 3: error TS2322: Type…',
    'Verify · npm test passed in 900 ms · round 2 of 3 · lesson saved to Memory',
  ])
  assert.equal(run.verify.state, 'passed')
  // The preview check's console count no longer overwrites the verify node once the command has run.
  send({ type: 'verify', agent: 'evaluator', errors: 0, entry: 'index.html' })
  assert.deepEqual(run.graph.nodes[0], { id: 'verify', state: 'idle', sub: '' })
  // A run without a command is noted on the run only; a host that cannot run it says so in the stream.
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'skipped', command: '', reason: 'No verify command found' })
  send({ type: 'verify', source: 'command', agent: 'builder', state: 'unavailable', command: 'npm test', reason: 'Verify commands run in the desktop app or with the companion.' })
  assert.equal(session.blocks.at(-1).text, 'Verify · npm test not run. Verify commands run in the desktop app or with the companion.')
  assert.equal(session.blocks.length, 3)
  // Without a command that ran, preview checks still mark the node.
  send({ type: 'verify', agent: 'builder', errors: 2, entry: 'index.html' })
  assert.deepEqual(run.graph.nodes[0], { id: 'verify', state: 'failed', sub: '2 errors' })
})

test('the context meter lists each instruction file with its size', () => {
  const { run, send } = reducer()
  send({ type: 'instructions', files: [
    { path: 'AGENTS.md', size: 4210, used: 4210 },
    { path: 'agents.md', size: 900, used: 0, note: 'duplicate' },
    { path: 'docs/AGENTS.md', size: 12000, used: 3000, note: 'truncated' },
  ] })
  run.context = { parts: { system: 1000, instructions: 2000 }, actual: null }
  const meter = contextMeterView(run, 8192)
  assert.equal(meter.hasFiles, true)
  assert.deepEqual(meter.files.map((f: any) => [f.path, f.size]), [
    ['AGENTS.md', '4,210 chars'],
    ['agents.md', '900 chars · repeats an earlier file'],
    ['docs/AGENTS.md', '12,000 chars · 3,000 chars used'],
  ])
  assert.equal(contextMeterView({}, 8192).hasFiles, false)
})

test('the Tests tool lists verify runs with their trimmed output', () => {
  const out: Record<string, any> = {}
  const e: any = { testOpen: { b1: true } }
  const blocks = [
    { id: 'b1', type: 'note', text: '', verify: { state: 'failed', command: 'npm test', ms: 3100, digest: 'error TS2322' } },
    { id: 'b2', type: 'note', text: '', verify: { state: 'unavailable', command: 'npm test' } },
    { id: 'b3', type: 'note', text: 'Files restored.' },
  ]
  testsSection({ st: { ui: { tab: 'tests' }, changed() {} }, s: { blocks }, e, v: {}, out, page: 'code', dark: false, R: null })
  assert.deepEqual(out.testChecks.map((c: any) => [c.name, c.arg, c.status, c.output, c.hasOutput]), [['Verify', 'npm test', 'Failed', 'error TS2322', true]])
  assert.equal(out.testStats[2].v, '1')
})

test('the harness strip shows the verify result and a receipt that was not written', () => {
  const strip = (verify: any, receipt: any) => {
    const out: Record<string, any> = {}
    const run = { graph: { nodes: [{ id: 'verify', label: 'Checks' }] }, verify, enh: { receipt } }
    harnessStripSection({ s: { run }, e: {}, out, st: {}, v: {}, page: 'code', dark: false, R: null })
    return Object.fromEntries(out.hsEnh.map((l: any) => [l.key, [l.value, l.fg]]))
  }
  assert.deepEqual(strip({ state: 'failed', command: 'npm test' }, { written: false, rejected: false, reason: 'Disk full' }), {
    verify: ['npm test failed', 'var(--e-red-ink)'],
    receipt: ['not written', 'var(--e-red-ink)'],
  })
  assert.deepEqual(strip({ state: 'unavailable', command: 'npm test' }, { written: false, rejected: true }), {
    verify: ['needs the desktop app', 'var(--e-text-2)'],
    receipt: ['declined', 'var(--e-text-2)'],
  })
  assert.deepEqual(strip(undefined, { path: 'RECEIPT.md', written: true }), { receipt: ['RECEIPT.md', 'var(--e-green-ink)'] })
  const out: Record<string, any> = {}
  harnessStripSection({ s: { run: { graph: { nodes: [{ id: 'verify', label: 'Checks' }] } } }, e: {}, out, st: {}, v: {}, page: 'code', dark: false, R: null })
  assert.equal(out.hsPhases[0].robot, 'bot-test-automator')
})

test('Lite sits in the strategy picker, the cards and every label of a Lite run', () => {
  const picked: string[] = []
  const st = { strategy: 'lite', setStrategy: (id: string) => picked.push(id) }
  const s = {
    run: { strategy: 'lite' },
    blocks: [{ id: 'u1', type: 'user', strategy: 'lite', mode: 'auto' }, { id: 'u2', type: 'user', strategy: 'solo', mode: 'ask' }],
  }
  const out: Record<string, any> = { stratTitle: 'Solo', stratLabel: 'Solo', blocks: [{ key: 'u1', modeLabel: 'Solo · Auto' }, { key: 'u2', modeLabel: 'Solo · Ask' }] }
  strategySection({ st, s, e: {}, v: {}, out, page: 'code', dark: false, R: null })
  assert.deepEqual(out.strategies.map((g: any) => [g.key, g.label, g.active]), [['solo', 'Solo', false], ['lite', 'Lite', true], ['harness', 'Harness', false], ['swarm', 'Swarm', false]])
  out.strategies[1].onClick()
  assert.deepEqual(picked, ['lite'])
  assert.deepEqual(out.strategyCards.map((c: any) => c.key), ['solo', 'lite', 'harness', 'swarm', 'plan'])
  assert.deepEqual([out.stratTitle, out.stratDesc, out.stratLabel], ['Lite', LITE_INFO.desc, 'Lite'])
  assert.deepEqual(out.blocks.map((b: any) => b.modeLabel), ['Lite · Auto', 'Solo · Ask'])
})

test('Settings shows the detected verify command, saves one per workspace and the small-model state', async () => {
  const files = new Map([['package.json', JSON.stringify({ scripts: { test: 'vitest run', lint: 'eslint .' } })], ['pnpm-lock.yaml', '']])
  const ws = { id: 'w1', name: 'sample', revision: 'r1', has: (p: string) => files.has(p), read: async (p: string) => files.get(p)!, list: () => [...files.keys()].map(path => ({ path })) }
  const st: any = {
    ws, native: null, es: {},
    setE(k: string, v: any) { st.es[k] = v },
    changed() {},
    runSettings: () => ({ provider: 'ollama', model: 'qwen', baseUrl: 'http://127.0.0.1:11434/v1', smallModel: st.es.smallModel }),
  }
  const e: any = {}
  const view = (page = 'settings') => {
    const out: Record<string, any> = {}
    verifySettingsSection({ st, s: null, e, v: {}, out, page, dark: false, R: null, rs: st.runSettings() })
    return out
  }
  assert.deepEqual(view('code'), {})
  assert.equal(view().vfDetected, 'Looking for a verify command…')
  await new Promise(resolve => setImmediate(resolve))
  let out = view()
  assert.equal(out.vfDetected, 'Detected from package.json: pnpm run lint && pnpm run test')
  assert.equal(out.vfPlaceholder, 'pnpm run lint && pnpm run test')
  assert.match(out.vfHost, /This browser cannot run commands/)
  assert.deepEqual(out.vfRounds.filter((r: any) => r.bg !== 'transparent').map((r: any) => r.label), ['2'])
  out.onVfToggle()
  out.vfRounds[0].onClick()
  out.onVfDraft({ target: { value: ' make check ' } })
  out.onVfKey({ key: 'Enter', preventDefault() {} })
  assert.deepEqual(st.es, { verify: false, verifyRounds: 0, verifyCommands: { w1: 'make check' } })
  out = view()
  assert.equal(out.vfDetected, 'Saved for sample. It replaces the detected command (pnpm run lint && pnpm run test).')
  assert.equal(out.vfKnob, '2px')
  out.onVfDraft({ target: { value: '' } })
  out = view()
  assert.equal(out.vfSaveLabel, 'Clear')
  out.onVfSave()
  assert.deepEqual(st.es.verifyCommands, {})
  // Auto follows the engine: on for a local server, until switched off.
  assert.equal(view().smNow, 'On for qwen (a local engine)')
  view().smModes[2].onClick()
  assert.equal(view().smNow, 'Off for qwen')
  // Any provider at a local address counts too; a remote one does not.
  const shown = (rs: Record<string, unknown>) => {
    const out: Record<string, any> = {}
    verifySettingsSection({ st, s: null, e, v: {}, out, page: 'settings', dark: false, R: null, rs: { model: 'qwen', ...rs } })
    return out.smNow
  }
  st.es.smallModel = 'auto'
  assert.equal(shown({ provider: 'custom', baseUrl: 'http://192.168.1.20:8000/v1' }), 'On for qwen (a local address)')
  assert.equal(shown({ provider: 'custom', baseUrl: 'https://gpu.example/v1' }), 'Off for qwen (not a local engine or address)')
})
