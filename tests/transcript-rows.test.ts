import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { graphModel } from '../packages/renderer/src/app/graph'
import { toolRows } from '../packages/renderer/src/app/toolFacts'
import { argsText } from '../packages/renderer/src/app/toolDetail'
import { ARGS_CAP, OUTPUT_CAP, VERBOSE_OPEN, capText, transcriptMode, transcriptSection, verboseRow } from '../packages/renderer/src/app/views/transcript'

const call = (id: string, name: string, extra: any = {}) => ({
  type: 'tool', id: 'b_' + id, toolId: id, agent: 'builder', name, input: { path: 'src/' + id + '.ts' }, state: 'done', ms: 40, ...extra,
})
const store = (es: any = {}) => {
  const set: any[] = []
  return { es, ui: { expanded: {} as Record<string, boolean> }, changed() {}, setE(k: string, v: any) { set.push([k, v]) }, set }
}

test('arguments read as key and value, multi-line values keep their lines', () => {
  assert.equal(argsText({ command: 'npm test' }), 'command: npm test')
  assert.equal(argsText({ path: 'a.ts', patch: '--- a/a.ts\n+++ b/a.ts\n+x' }), 'path: a.ts\npatch:\n  --- a/a.ts\n  +++ b/a.ts\n  +x')
  assert.equal(argsText({ todos: [{ text: 'one' }], background: true }), 'todos: [\n    {\n      "text": "one"\n    }\n  ]\nbackground: true')
  assert.equal(argsText({ path: 'a.ts', note: undefined }), 'path: a.ts\nnote:')
  for (const empty of [null, undefined, '', {}, []]) assert.equal(argsText(empty), '', JSON.stringify(empty))
  assert.equal(argsText('raw'), 'raw')
})

test('the transcript mode is normal unless the setting says verbose', () => {
  assert.equal(transcriptMode(undefined), 'normal')
  assert.equal(transcriptMode({}), 'normal')
  assert.equal(transcriptMode({ transcript: 'loud' }), 'normal')
  assert.equal(transcriptMode({ transcript: 'verbose' }), 'verbose')
})

test('a verbose row opens with every argument and the whole output', () => {
  const st = store()
  const long = 'x'.repeat(5000) + ' END'
  const b = call('c', 'run_command', { input: { command: 'npm test', cwd: 'app' }, output: long })
  const vb: any = { expanded: false, output: '', hasOutput: false, hasScript: false }
  verboseRow(st, b, vb)
  assert.equal(vb.expanded, true)
  assert.equal(vb.hasArgs, true)
  assert.equal(vb.args, 'command: npm test\ncwd: app')
  assert.equal(vb.output, long, 'the output is not cut at 3000 characters')
  assert.equal(vb.hasOutput, true)
  assert.equal(vb.hasOutLabel, true)
  // closing it by hand keeps it closed, and the toggle opens it again
  vb.onToggle()
  assert.equal(st.ui.expanded.b_c, false)
  const closed: any = {}
  verboseRow(st, b, closed)
  assert.deepEqual([closed.expanded, closed.hasArgs, closed.hasOutput, closed.output], [false, false, false, ''])
  closed.onToggle()
  assert.equal(st.ui.expanded.b_c, true)
})

test('a verbose edit shows its diff and its output, and a preview script only once', () => {
  const st = store()
  const edit: any = {}
  verboseRow(st, call('e', 'edit_file', { diff: { path: 'src/e.ts', before: 'a\n', after: 'b\n' }, output: 'Edited src/e.ts (+1 −1)' }), edit)
  assert.equal(edit.hasDiff, true)
  assert.ok(edit.diffRows.some((r: any) => r.sign === '+') && edit.diffRows.some((r: any) => r.sign === '-'))
  assert.equal(edit.output, 'Edited src/e.ts (+1 −1)')
  const drive: any = {}
  verboseRow(st, call('p', 'run_in_preview', { input: { script: 'click("#go")\nexpect(1)' }, output: 'ok' }), drive)
  assert.equal(drive.hasScript, false)
  assert.equal(drive.args, 'script:\n  click("#go")\n  expect(1)')
  const quiet: any = {}
  verboseRow(st, call('q', 'git_status', { input: {}, output: '' }), quiet)
  assert.deepEqual([quiet.hasArgs, quiet.hasOutput, quiet.hasOutLabel], [false, false, false])
})

test('the header toggle switches the setting, and only verbose rewrites the rows', () => {
  const blocks = [{ type: 'user', id: 'b_u', text: 'go' }, call('c', 'run_command', { input: { command: 'make' }, output: 'exit 0' })]
  const normal = store()
  const rows: any[] = [{ isUser: true }, { expanded: false, output: '' }]
  const out: any = { blocks: rows }
  transcriptSection({ st: normal, s: { blocks }, out } as any)
  assert.equal(out.verbosePressed, false)
  assert.match(out.verboseTitle, /^Normal/)
  assert.deepEqual(rows[1], { expanded: false, output: '' }, 'normal keeps the classic row')
  out.onVerbose()
  assert.deepEqual(normal.set, [['transcript', 'verbose']])

  const loud = store({ transcript: 'verbose' })
  const vrows: any[] = [{ isUser: true }, {}]
  const vout: any = { blocks: vrows }
  transcriptSection({ st: loud, s: { blocks }, out: vout } as any)
  assert.equal(vout.verbosePressed, true)
  assert.equal(vout.verboseBg, 'var(--e-blue-soft)')
  assert.deepEqual(vrows[0], { isUser: true }, 'other rows are untouched')
  assert.equal(vrows[1].args, 'command: make')
  assert.equal(vrows[1].output, 'exit 0')
  vout.onVerbose()
  assert.deepEqual(loud.set, [['transcript', 'normal']])
  // no session: the toggle still renders
  const none: any = {}
  transcriptSection({ st: store(), s: null, out: none } as any)
  assert.equal(none.verbosePressed, false)
})

test('tool rows carry their glossy tool object, held still at its rest pose', () => {
  const turn = { id: 't1', cpId: 'c1', text: 'go', steps: {}, skills: [], memories: [], graph: [{ id: 'agent', label: 'Agent', state: 'done' }], status: 'done', strategy: 'solo', ms: 10 }
  const s: any = {
    status: 'done', run: null, turns: [turn],
    blocks: [
      { type: 'user', cpId: 'c1', text: 'go' },
      call('c', 'run_command', { input: { command: 'make' }, output: 'exit 0' }),
      call('g', 'grep', { input: { pattern: 'x' } }),
      call('f', 'read_file', { state: 'failed', output: 'denied' }),
      call('r', 'edit_file', { state: 'rejected' }),
    ],
  }
  const gm: any = graphModel({ running: false, eui: { offsets: {}, expandedGroups: {} } }, s, { tools: true })
  const v = s.blocks.map(() => ({}))
  toolRows({ ui: { expanded: {} } }, s, v, gm)
  assert.deepEqual(v[0], {}, 'the user row is untouched')
  assert.deepEqual(v.slice(1).map((r: any) => [r.obj, r.mstate]), [['t-shell', 'done'], ['t-grep', 'done'], ['t-read', 'failed'], ['t-edit', 'sleep']])
  // the template draws that object in place of the SVG icon and never plays it; the icon stays only as the object's
  // fallback (Mascot's children), shown where it is not drawn, such as on software WebGL
  const html = readFileSync('packages/renderer/src/pages/OpenDevv.dc.html', 'utf8')
  const row = html.slice(html.indexOf('<sc-if value="{{ b.isTool }}">'), html.indexOf('<sc-if value="{{ b.isApproval }}">'))
  assert.match(row, /component-from-global-scope="OpenDevvMascot" obj="\{\{ b\.obj \}\}" state="\{\{ b\.mstate \}\}" play="\{\{ false \}\}"/)
  const icons = row.match(/d="\{\{ b\.icon \}\}"/g) || []
  assert.equal(icons.length, 1)
  assert.match(row, /play="\{\{ false \}\}"[^>]*><svg [^>]*><path d="\{\{ b\.icon \}\}"><\/path><\/svg><\/x-import>/, 'the SVG icon is only the fallback')
})

/** Verbose rows for these blocks: the rows the section filled in, by block id. */
function verboseRows(blocks: any[], st: any = store({ transcript: 'verbose' })) {
  const rows: any[] = blocks.map(() => ({ expanded: false, output: '' }))
  transcriptSection({ st, s: { blocks }, out: { blocks: rows } } as any)
  return { st, rows, byId: Object.fromEntries(blocks.map((b, i) => [b.id, rows[i]])) }
}

test("verbose opens only the latest request's last calls; others open on a click", () => {
  const edit = (id: string) => call(id, 'edit_file', { diff: { path: 'a.ts', before: 'a\n'.repeat(400), after: 'b\n'.repeat(400) }, output: 'Edited' })
  const first = Array.from({ length: 30 }, (_, i) => edit('o' + i))
  const latest = Array.from({ length: VERBOSE_OPEN + 5 }, (_, i) => edit('n' + i))
  const blocks = [{ type: 'user', id: 'u1' }, ...first, { type: 'user', id: 'u2' }, ...latest]
  const { st, rows, byId } = verboseRows(blocks)
  const open = blocks.filter((b, i) => rows[i].expanded).map((b) => b.id)
  assert.deepEqual(open, latest.slice(-VERBOSE_OPEN).map((b) => b.id))
  assert.equal(rows.reduce((n, r) => n + (r.diffRows ? r.diffRows.length : 0), 0), VERBOSE_OPEN * 300, 'diff rows only for open calls')
  assert.deepEqual(byId.b_o3, { expanded: false, output: '' }, 'an earlier call keeps the closed classic row')
  // a click opens an earlier call with the same detail, and it closes again
  st.ui.expanded.b_o3 = true
  const again = verboseRows(blocks, st)
  assert.deepEqual([again.byId.b_o3.expanded, again.byId.b_o3.hasDiff, again.byId.b_o3.args], [true, true, 'path: src/o3.ts'])
  again.byId.b_o3.onToggle()
  assert.deepEqual(verboseRows(blocks, st).byId.b_o3, { expanded: false, output: '' })
})

test('verbose rows cap arguments and output, and leave file text to the diff', () => {
  assert.equal(capText('abc', 3), 'abc')
  assert.equal(capText('a'.repeat(1500), 1000), 'a'.repeat(1000) + '\n… 500 more characters')
  const err = 'E'.repeat(20000)
  const big = 'x'.repeat(10000)
  const { byId } = verboseRows([
    { type: 'user', id: 'u' },
    call('err', 'run_command', { state: 'error', input: { command: 'make' }, output: err }),
    call('w', 'write_file', { state: 'error', input: { path: 'a.ts', content: big }, output: 'denied' }),
    call('d', 'write_file', { input: { path: 'b.ts', content: big }, diff: { path: 'b.ts', before: '', after: 'x\n' }, output: 'Wrote b.ts' }),
    call('e', 'edit_file', { input: { path: 'c.ts', old_string: big, new_string: 'y' }, diff: { path: 'c.ts', before: 'x\n', after: 'y\n' } }),
  ])
  assert.equal(byId.b_err.output, capText(err, OUTPUT_CAP))
  assert.match(byId.b_err.output, /\n… 14,000 more characters$/)
  assert.equal(byId.b_w.args.length, ARGS_CAP + '\n… 7,021 more characters'.length, 'no diff: the content is listed, cut')
  assert.equal(byId.b_d.args, 'path: b.ts\ncontent: in the diff below')
  assert.equal(byId.b_e.args, 'path: c.ts\nold_string: in the diff below\nnew_string: in the diff below')
})

test("a verbose row's values are kept per block until the call changes", () => {
  let reads = 0
  const input = { get command() { reads++; return 'npm test' } }
  const b: any = call('m', 'run_command', { state: 'running', input, output: '' })
  const blocks = [{ type: 'user', id: 'u' }, b]
  const st = store({ transcript: 'verbose' })
  assert.equal(verboseRows(blocks, st).byId.b_m.args, 'command: npm test')
  const once = reads
  verboseRows(blocks, st)
  verboseRows(blocks, st)
  assert.equal(reads, once, 'later renders reuse the row')
  Object.assign(b, { state: 'done', output: 'ok' })
  assert.equal(verboseRows(blocks, st).byId.b_m.output, 'ok', 'a finished call is read again')
  assert.ok(reads > once)
})
