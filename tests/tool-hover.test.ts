import assert from 'node:assert/strict'
import test from 'node:test'
import { graphModel } from '../packages/renderer/src/app/graph'
import { inspector } from '../packages/renderer/src/app/inspector'
import { commandLine, diffBars, diffFiles, diffSummary } from '../packages/renderer/src/app/toolDetail'
import { toolFacts } from '../packages/renderer/src/app/toolFacts'

const st = () => ({ running: false, eui: { offsets: {}, expandedGroups: {} } })
const call = (id: string, name: string, extra: any = {}) => ({
  type: 'tool', id: 'b_' + id, toolId: id, agent: 'builder', name, input: { path: 'src/' + id + '.ts' }, state: 'done', ms: 40, ...extra,
})
const session = (tools: any[]) => ({
  status: 'done',
  run: null,
  turns: [{ id: 't1', cpId: 'c1', text: 'Fix it', steps: {}, skills: [], memories: [], graph: [{ id: 'agent', label: 'Agent', state: 'done' }], status: 'done', strategy: 'solo', ms: 2000 }],
  blocks: [{ type: 'user', cpId: 'c1', text: 'Fix it' }, ...tools],
})
const colours = (bars: any[]) => bars.map((x) => ({ 'var(--e-green)': 'g', 'var(--e-red)': 'r', 'var(--e-line)': '.' } as any)[x.bg]).join('')

test('the command line is the shell command a call ran', () => {
  assert.equal(commandLine(call('c', 'run_command', { input: { command: '  npm test -- --watch=false ' } })), '$ npm test -- --watch=false')
  assert.equal(commandLine(call('r', 'read_file')), '')
  assert.equal(commandLine(call('x', 'run_command', { input: { command: '   ' } })), '')
  assert.equal(commandLine(undefined), '')
})

test('a unified diff names the files it touches, deleted files included', () => {
  const patch = [
    '--- a/src/a.ts', '+++ b/src/a.ts', '@@ -1 +1 @@', '-x', '+y',
    '--- a/old.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-gone',
    '--- /dev/null', '+++ b/new.ts', '@@ -0,0 +1 @@', '+hello',
    '--- a/src/a.ts', '+++ b/src/a.ts',
  ].join('\n')
  assert.deepEqual(diffFiles(patch), ['src/a.ts', 'old.ts', 'new.ts'])
  assert.deepEqual(diffFiles(''), [])
})

test('a diffstat keeps the proportion and at least one square of each kind', () => {
  assert.equal(colours(diffBars(4, 1)), 'ggggr')
  assert.equal(colours(diffBars(10, 0)), 'ggggg')
  assert.equal(colours(diffBars(0, 3)), 'rrrrr')
  assert.equal(colours(diffBars(100, 1)), 'ggggr')
  assert.equal(colours(diffBars(1, 100)), 'grrrr')
  assert.equal(colours(diffBars(0, 0)), '.....')
})

test('the diff summary counts lines and says where they changed', () => {
  const edit = call('e', 'edit_file', { meta: { add: 4, del: 1 }, input: { path: 'packages/app/src/form.ts' } })
  assert.deepEqual(diffSummary(edit, toolFacts(edit)), { add: '+4', del: '−1', where: 'src/form.ts', bars: diffBars(4, 1) })
  const patch = '--- a/a.ts\n+++ b/a.ts\n+x\n--- a/b.ts\n+++ b/b.ts\n-y'
  const two = call('p', 'apply_patch', { input: { patch }, output: 'Patched 2 files (+1 −1)' })
  assert.equal(diffSummary(two, toolFacts(two))!.where, '2 files')
  const gd = call('g', 'git_diff', { input: {}, output: '--- a/x.ts\n+++ b/x.ts\n+1\n+2\n-3' })
  assert.deepEqual([diffSummary(gd, toolFacts(gd))!.add, diffSummary(gd, toolFacts(gd))!.where], ['+2', 'x.ts'])
  const clean = call('h', 'git_diff', { input: { staged: true }, output: '' })
  assert.equal(diffSummary(clean, toolFacts(clean))!.where, 'staged')
  const read = call('r', 'read_file')
  assert.equal(diffSummary(read, toolFacts(read)), null, 'a read changes nothing')
})

test('the hover card of a tool node shows its command or its diffstat', () => {
  const s: any = session([
    call('c', 'run_command', { input: { command: 'npm test' }, output: 'exit 1\nfailing' }),
    call('e', 'edit_file', { meta: { add: 4, del: 1 }, output: 'Edited src/e.ts' }),
    call('p', 'apply_patch', { input: { patch: '--- a/a.ts\n+++ b/a.ts\n+x\n--- a/b.ts\n+++ b/b.ts\n-y' }, output: 'Patched 2 files (+1 −1)' }),
  ])
  const gm: any = graphModel(st(), s, { tools: true })
  const cmd: any = inspector(st(), s, gm, 't1:tool:c')
  assert.deepEqual([cmd.hasCmd, cmd.cmd, cmd.hasDiffSum], [true, '$ npm test', false])
  const edit: any = inspector(st(), s, gm, 't1:tool:e')
  assert.deepEqual([edit.hasCmd, edit.hasDiffSum, edit.diffAdd, edit.diffDel], [false, true, '+4', '−1'])
  assert.equal(colours(edit.diffBars), 'ggggr')
  assert.deepEqual([edit.diffWhere, edit.files[0].path], ['', 'src/e.ts'], 'the file chip names the file once')
  const patch: any = inspector(st(), s, gm, 't1:tool:p')
  assert.deepEqual([patch.diffAdd, patch.diffWhere, patch.hasFiles], ['+1', '2 files', false])
  // agent nodes keep the card as it was
  const agent: any = inspector(st(), s, gm, 't1:agent')
  assert.deepEqual([agent.hasCmd, agent.hasDiffSum, agent.diffBars], [false, false, []])
})

test('a git diff cut at 4000 characters is named by its scope, not by the files that fit', () => {
  const file = (i: number) => `--- a/src/f${i}.ts\n+++ b/src/f${i}.ts\n@@ -1 +1 @@\n-${'a'.repeat(260)}\n+${'b'.repeat(260)}\n`
  const whole = Array.from({ length: 10 }, (_, i) => file(i)).join('')
  const cut = whole.slice(0, 4000)
  assert.ok(whole.length > 4000 && diffFiles(cut).length > 1 && diffFiles(cut).length < 10, 'the cut output lists only some files')
  const where = (input: any, output: string) => diffSummary(call('g', 'git_diff', { input, output }) as any, toolFacts(call('g', 'git_diff', { input, output })))!.where
  assert.equal(where({}, cut), 'working tree')
  assert.equal(where({ path: 'src' }, cut), 'src')
  assert.equal(where({}, Array.from({ length: 3 }, (_, i) => file(i)).join('')), '3 files', 'a whole diff still counts its files')
})
