import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { toPatch } from '../packages/workspaces/src/diff'
import { Workspace } from '../packages/workspaces/src/Workspace'

type Answer = 'yes' | 'no' | ((request: any) => 'yes' | 'no')

/** An engine on a workspace scanned from `files`; approvals are recorded and answered with `answer`. */
async function setup(files: Record<string, string> = {}, { answer = 'yes' as Answer, owns }: { answer?: Answer; owns?: string[] } = {}) {
  const source = {
    scan: async () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    load: async (path: string) => files[path],
  }
  const ws = new Workspace({ kind: 'local', name: 'sample', source })
  await ws.scan()
  const approvals: any[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test' },
    ws, emit: () => {},
    approve: async (request: any) => { approvals.push(request); return typeof answer === 'function' ? answer(request) : answer },
  })
  const tools = engine.tools('write', owns ? { owns } : {})
  const tool = (name: string) => tools.find(t => t.name === name)!
  const run = (name: string, input: Record<string, unknown>) => engine.runTool('builder', tool(name), input) as Promise<string>
  const read = (path: string) => ws.read(path)
  return { ws, approvals, tool, run, read }
}

test('multi_edit applies ordered edits to one file after a single approval', async () => {
  const { approvals, tool, read } = await setup({ 'a.ts': 'const a = 1;\nconst b = 2;\n' })
  const result = await tool('multi_edit').run({
    path: './a.ts',
    edits: [
      { old_string: 'const a = 1', new_string: 'const a = 10' },
      { old_string: 'a = 10;\nconst b', new_string: 'a = 10;\nlet b' },
    ],
  }, 'builder')
  assert.equal(await read('a.ts'), 'const a = 10;\nlet b = 2;\n')
  assert.equal(result.output, 'Edited a.ts: 2 edits (+2 −2)')
  assert.deepEqual(result.diff, { path: 'a.ts', before: 'const a = 1;\nconst b = 2;\n', after: 'const a = 10;\nlet b = 2;\n' })
  assert.equal(approvals.length, 1)
  assert.deepEqual([approvals[0].tool, approvals[0].path, approvals[0].after], ['multi_edit', 'a.ts', 'const a = 10;\nlet b = 2;\n'])
})

test('multi_edit writes nothing when any edit fails, and points at the nearest text', async () => {
  const text = 'function add(a, b) {\n  return a + b;\n}\n'
  const { approvals, run, read } = await setup({ 'm.ts': text })
  const attempt = (edits: unknown) => run('multi_edit', { path: 'm.ts', edits })
  await assert.rejects(attempt([{ old_string: 'add', new_string: 'sum' }, { old_string: '  return a+b;', new_string: 'x' }]), (e: Error) => {
    assert.match(e.message, /^multi_edit: edit 2 of 2: old_string not found in m\.ts after the earlier edits\. Nothing was written\./)
    assert.match(e.message, /Closest text, line 2:\n   2│  return a \+ b;\nCopy the text after "│" exactly/)
    return true
  })
  await assert.rejects(attempt([{ old_string: '    return a + b;', new_string: 'x' }]), /The text at line 2 matches except for whitespace:\n   2│  return a \+ b;/)
  await assert.rejects(attempt([{ old_string: 'zzzz qqqq', new_string: 'x' }]), /No similar text in the file/)
  await assert.rejects(attempt([{ old_string: 'a', new_string: 'b' }]), /the edit matches 3 places in m\.ts\. Include more surrounding lines or set replace_all\. Nothing was written\./)
  await assert.rejects(attempt([{ old_string: '', new_string: 'b' }]), /has an empty old_string/)
  await assert.rejects(attempt([{ old_string: 'b', new_string: 'b' }]), /same old_string and new_string/)
  // runTool checks the input against the schema before the tool runs, so the reply names the missing field.
  await assert.rejects(attempt([{ old_string: 'b' }]), /Error \[E_ARGS\]: edits\[0\]\.new_string is required/)
  await assert.rejects(attempt([]), /edits must be a non-empty list/)
  await assert.rejects(attempt([{ old_string: 'add', new_string: 'sum' }, { old_string: 'sum', new_string: 'add' }]), /leave m\.ts unchanged/)
  assert.equal(await read('m.ts'), text)
  assert.equal(approvals.length, 0)
})

test('multi_edit supports replace_all, JSON-string edits and CRLF files', async () => {
  const { run, read } = await setup({ 'r.txt': 'x x x\n', 'w.txt': 'one\r\ntwo\r\nthree\r\n' })
  await run('multi_edit', { path: 'r.txt', edits: [{ old_string: 'x', new_string: 'y', replace_all: true }] })
  assert.equal(await read('r.txt'), 'y y y\n')
  await run('multi_edit', { path: 'w.txt', edits: JSON.stringify([{ old_string: 'one\ntwo', new_string: 'uno\ndos\nmas' }]) })
  assert.equal(await read('w.txt'), 'uno\r\ndos\r\nmas\r\nthree\r\n')
})

test('a refused approval or another worker\'s file leaves the file untouched', async () => {
  const refused = await setup({ 'a.ts': 'a' }, { answer: 'no' })
  await assert.rejects(refused.run('multi_edit', { path: 'a.ts', edits: [{ old_string: 'a', new_string: 'b' }] }), /rejected this change/)
  assert.equal(await refused.read('a.ts'), 'a')
  const worker = await setup({ 'src/a.ts': 'a', 'lib/b.ts': 'b' }, { owns: ['src'] })
  await assert.rejects(worker.run('multi_edit', { path: 'lib/b.ts', edits: [{ old_string: 'b', new_string: 'c' }] }), /Ownership violation: lib\/b\.ts/)
  await assert.rejects(worker.run('apply_patch', { patch: '--- a/lib/b.ts\n+++ b/lib/b.ts\n@@ -1 +1 @@\n-b\n+c\n' }), /Ownership violation/)
  await assert.rejects(worker.run('notebook_edit', { path: 'lib/n.ipynb', op: 'delete', index: 0 }), /Ownership violation/)
  assert.equal(await worker.read('lib/b.ts'), 'b')
})

const NUMBERS = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n') + '\n'

test('apply_patch places hunks by their text even when the line numbers are wrong', async () => {
  const { approvals, tool, read } = await setup({ 'n.txt': NUMBERS })
  const result = await tool('apply_patch').run({
    patch: '--- a/n.txt\n+++ b/n.txt\n@@ -2,3 +2,3 @@\n line 19\n-line 20\n+line twenty\n line 21\n',
  }, 'builder')
  assert.equal(await read('n.txt'), NUMBERS.replace('line 20\n', 'line twenty\n'))
  assert.equal(result.output, 'Updated n.txt (+1 −1)')
  assert.equal(result.diff.path, 'n.txt')
  assert.deepEqual(approvals.map(a => [a.tool, a.path]), [['apply_patch', 'n.txt']])
})

test('apply_patch tolerates whitespace and up to three mismatched edge context lines, and says so', async () => {
  const text = 'function f() {\n    const a = 1\n    const b = 2\n    return a + b\n}\n'
  const py = 'def f():\n    a = 1\n    b = 2\n    return a + b\n'
  const { run, read } = await setup({ 'f.js': text, 'f.py': py, 'g.txt': NUMBERS })
  const loose = await run('apply_patch', { patch: '--- a/f.js\n+++ b/f.js\n@@ -1,4 +1,4 @@\n function f() {\n   const a = 1\n-  const b = 2\n+    const b = 3\n     return a + b\n' })
  assert.equal(await read('f.js'), 'function f() {\n    const a = 1\n    const b = 3\n    return a + b\n}\n')
  assert.match(loose, /Hunk 1 in f\.js matched at line 1, whitespace ignored\./)
  // Where indentation is syntax, whitespace is never ignored: the reply shows the exact text to copy instead.
  const pyPatch = '--- a/f.py\n+++ b/f.py\n@@ -1,4 +1,4 @@\n def f():\n   a = 1\n-  b = 2\n+    b = 3\n     return a + b\n'
  await assert.rejects(run('apply_patch', { patch: pyPatch }), /match except for whitespace/)
  assert.equal(await read('f.py'), py)
  const fuzzy = await run('apply_patch', { patch: '--- a/g.txt\n+++ b/g.txt\n@@ -9,5 +9,5 @@\n line nine\n line 10\n-line 11\n+line eleven\n line 12\n line thirteen\n' })
  assert.equal(await read('g.txt'), NUMBERS.replace('line 11\n', 'line eleven\n'))
  assert.match(fuzzy, /Hunk 1 in g\.txt matched at line 10, 2 edge context lines not checked\./)
})

test('apply_patch refuses a relaxed match that fits more than one place', async () => {
  const text = 'function a() {\n  if (x) {\n    return null\n  }\n}\nfunction b() {\n  if (x) {\n    return null\n  }\n}\n'
  const { run, read, approvals } = await setup({ 'm.js': text })
  // A stale edge line ("if (y)") and wrong line numbers: without that line the change fits both functions.
  const patch = '--- a/m.js\n+++ b/m.js\n@@ -2,3 +2,3 @@\n   if (y) {\n-    return null\n+    return 0\n   }\n'
  await assert.rejects(run('apply_patch', { patch }), /fits more than one place\. Include more unchanged lines/)
  assert.equal(await read('m.js'), text)
  assert.equal(approvals.length, 0)
})

test('apply_patch writes nothing when a hunk does not match, and names that hunk', async () => {
  const { approvals, run, read } = await setup({ 'n.txt': NUMBERS, 'ok.txt': 'keep\n' })
  const patch = [
    '--- a/ok.txt', '+++ b/ok.txt', '@@ -1 +1 @@', '-keep', '+changed',
    '--- a/n.txt', '+++ b/n.txt', '@@ -1,2 +1,2 @@', '-line 1', '+line one', ' line 2',
    '@@ -10,3 +10,3 @@', ' line 10', '-line 11 is not here', '+line eleven', ' line 12', '',
  ].join('\n')
  await assert.rejects(run('apply_patch', { patch }), (e: Error) => {
    assert.match(e.message, /^apply_patch: hunk 2 of 2 in n\.txt \(@@ -10,3 \+10,3 @@\) does not match the file\. Nothing was written\.\n/)
    assert.match(e.message, /Closest text, lines 10-12:\n  10│line 10\n  11│line 11\n  12│line 12/)
    return true
  })
  assert.equal(await read('ok.txt'), 'keep\n')
  assert.equal(await read('n.txt'), NUMBERS)
  assert.equal(approvals.length, 0)
})

test('apply_patch creates, updates and deletes files with one approval each, and writes only when all are approved', async () => {
  const files = { 'a.ts': 'export const a = 1\n', 'old.ts': 'legacy\n' }
  const patch = [
    'diff --git a/a.ts b/a.ts', 'index 1..2 100644', '--- a/a.ts', '+++ b/a.ts', '@@ -1 +1,2 @@',
    ' export const a = 1', '+export const b = 2',
    'diff --git a/new.ts b/new.ts', 'new file mode 100644', '--- /dev/null', '+++ b/new.ts', '@@ -0,0 +1,2 @@',
    '+import { a } from "./a"', '+console.log(a)',
    'diff --git a/old.ts b/old.ts', 'deleted file mode 100644', '--- a/old.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-legacy', '',
  ].join('\n')
  const refused = await setup(files, { answer: req => (req.path === 'old.ts' ? 'no' : 'yes') })
  await assert.rejects(refused.run('apply_patch', { patch }), /rejected this change/)
  assert.deepEqual(refused.approvals.map(a => [a.tool, a.path]), [['apply_patch', 'a.ts'], ['apply_patch', 'new.ts'], ['delete_file', 'old.ts']])
  assert.equal(await refused.read('a.ts'), files['a.ts'])
  assert.equal(refused.ws.has('new.ts'), false)
  const { ws, run, read } = await setup(files)
  assert.equal(await run('apply_patch', { patch }), 'Patched 3 files:\nUpdated a.ts (+1 −0)\nCreated new.ts (+3 −0)\nDeleted old.ts')
  assert.equal(await read('a.ts'), 'export const a = 1\nexport const b = 2\n')
  assert.equal(await read('new.ts'), 'import { a } from "./a"\nconsole.log(a)\n')
  assert.equal(ws.has('old.ts'), false)
})

test('apply_patch refuses unclear or unsafe patches with a fix', async () => {
  const { run, read } = await setup({ 'a.ts': 'one\ntwo\n', 'b.ts': 'one\n\ntwo\n' })
  const attempt = (patch: string, path?: string) => run('apply_patch', path ? { patch, path } : { patch })
  await assert.rejects(attempt('just some text'), /no file changes found\. Use unified diff format, for example:\n--- a\/src\/app\.ts/)
  await assert.rejects(attempt('@@ -1 +1 @@\n-one\n+uno\n'), /hunks before any file header\. Add "--- a\/<path>"/)
  await assert.rejects(attempt('--- /dev/null\n+++ b/a.ts\n@@ -0,0 +1 @@\n+x\n'), /a\.ts already exists/)
  await assert.rejects(attempt('--- a/none.ts\n+++ b/none.ts\n@@ -1 +1 @@\n-x\n+y\n'), /none\.ts does not exist\. To create it use "--- \/dev\/null"/)
  await assert.rejects(attempt('--- a/a.ts\n+++ b/c.ts\n@@ -1 +1 @@\n-one\n+uno\n'), /renames are not supported \(a\.ts → c\.ts\)/)
  await assert.rejects(attempt('--- a/a.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-something else\n'), /deletes a\.ts, but its removed lines do not match/)
  await assert.rejects(attempt('--- a/a.ts\n+++ b/a.ts\n@@\n+orphan\n'), /has no unchanged or removed lines to place it by/)
  assert.equal(await read('a.ts'), 'one\ntwo\n')
  // hunks without headers apply to the given path; a blank context line that lost its leading space still counts,
  // and text after the last hunk line is ignored
  await attempt('@@ -1,3 +1,3 @@\n one\n\n-two\n+dos\nThat is the whole change.\n', 'b.ts')
  assert.equal(await read('b.ts'), 'one\n\ndos\n')
})

test('apply_patch reproduces every toPatch diff, including CRLF, final newlines and quoted paths', async () => {
  const pairs: [string, string | null, string | null][] = [
    ['p1.txt', 'a\nb\nc\n', 'a\nB\nc\n'],
    ['p2.txt', 'a\nb', 'a\nb\n'],
    ['p3.txt', 'a\nb\n', 'a\nb'],
    ['p4.txt', 'a', 'b'],
    ['p5.txt', 'x\r\ny\r\nz\r\n', 'x\r\nY\r\nz\r\nw\r\n'],
    ['p6.txt', 'x\r\ny', 'x\r\ny\r\nz'],
    ['p7.txt', '', 'new\n'],
    ['p8.txt', 'gone\n', ''],
    ['p9.txt', NUMBERS, NUMBERS.replace('line 3\n', 'line three\n').replace('line 27\n', '').replace('line 15\n', 'line 15\nextra\n')],
    ['my file.txt', 'spaced\n', 'spaced out\n'],
    ['added.txt', null, 'fresh\nfile'],
    ['removed.txt', 'bye\n', null],
  ]
  const files = Object.fromEntries(pairs.filter(([, before]) => before !== null).map(([path, before]) => [path, before!]))
  const { ws, approvals, run, read } = await setup(files)
  const patch = toPatch(pairs.map(([path, before, after]) => ({ path, before, after })))
  await run('apply_patch', { patch })
  for (const [path, , after] of pairs) assert.equal(after === null ? ws.has(path) : await read(path), after === null ? false : after, path)
  assert.equal(approvals.length, pairs.length)
})

const NOTEBOOK = {
  cells: [
    { cell_type: 'markdown', id: 'aaaa1111', metadata: {}, source: ['# Title\n', 'intro'] },
    {
      cell_type: 'code', execution_count: 3, id: 'bbbb2222', metadata: { tags: ['keep'] },
      outputs: [{ name: 'stdout', output_type: 'stream', text: ['hi\n'] }], source: ['print("hi")'],
    },
  ],
  metadata: { kernelspec: { display_name: 'Python 3', name: 'python3' } },
  nbformat: 4,
  nbformat_minor: 5,
}
const nbText = (nb: unknown) => JSON.stringify(nb, null, 1) + '\n'

test('notebook_edit replaces, inserts and deletes cells and keeps the rest of the notebook', async () => {
  const { approvals, run, read } = await setup({ 'nb.ipynb': nbText(NOTEBOOK) })
  const replaced = await run('notebook_edit', { path: 'nb.ipynb', op: 'replace', index: 1, source: 'print("bye")\nx = 1' })
  assert.match(replaced, /^Replaced cell 1 in nb\.ipynb \(\+\d+ −\d+\); the notebook has 2 cells\.\n\[0\] markdown: # Title\n\[1\] code: print\("bye"\)$/)
  let nb = JSON.parse(await read('nb.ipynb'))
  assert.deepEqual(nb.cells[0], NOTEBOOK.cells[0])
  assert.deepEqual(nb.cells[1], { ...NOTEBOOK.cells[1], execution_count: null, outputs: [], source: ['print("bye")\n', 'x = 1'] })
  assert.deepEqual(nb.metadata, NOTEBOOK.metadata)
  assert.equal(await read('nb.ipynb'), nbText(nb))

  await run('notebook_edit', { path: 'nb.ipynb', op: 'insert', index: 1, cell_type: 'markdown', source: '## Part\ntext' })
  await run('notebook_edit', { path: 'nb.ipynb', op: 'insert', cell_id: 'bbbb2222', source: 'y = 2' })
  nb = JSON.parse(await read('nb.ipynb'))
  assert.deepEqual(nb.cells.map((c: any) => c.cell_type), ['markdown', 'markdown', 'code', 'code'])
  assert.deepEqual(nb.cells[1].source, ['## Part\n', 'text'])
  assert.deepEqual(Object.keys(nb.cells[3]), ['cell_type', 'execution_count', 'id', 'metadata', 'outputs', 'source'])
  const ids = nb.cells.map((c: any) => c.id)
  assert.equal(new Set(ids).size, 4)
  assert.ok(ids.slice(1).every((id: string) => /^[0-9a-f]{8}$/.test(id)))

  await run('notebook_edit', { path: 'nb.ipynb', op: 'replace', index: 2, cell_type: 'markdown', source: 'now prose' })
  await run('notebook_edit', { path: 'nb.ipynb', op: 'delete', cell_id: 'aaaa1111' })
  nb = JSON.parse(await read('nb.ipynb'))
  assert.deepEqual(nb.cells.map((c: any) => c.cell_type), ['markdown', 'markdown', 'code'])
  assert.equal('outputs' in nb.cells[1] || 'execution_count' in nb.cells[1], false)
  assert.deepEqual(nb.cells[1].metadata, { tags: ['keep'] })
  assert.equal(approvals.length, 5)
  assert.ok(approvals.every(a => a.tool === 'notebook_edit' && a.path === 'nb.ipynb'))
})

test('notebook_edit keeps string sources and CRLF, and explains bad requests', async () => {
  const flat = { cells: [{ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: 'a = 1' }], metadata: {}, nbformat: 4, nbformat_minor: 2 }
  const { run, read } = await setup({
    'flat.ipynb': JSON.stringify(flat, null, 2).replace(/\n/g, '\r\n'), 'bad.ipynb': '{"cells": 3}', 'text.ipynb': 'not json',
  })
  await run('notebook_edit', { path: 'flat.ipynb', op: 'insert', index: 1, source: 'b = 2\nc = 3' })
  const written = await read('flat.ipynb')
  const nb = JSON.parse(written)
  assert.deepEqual(nb.cells[1], { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: 'b = 2\nc = 3' })
  assert.equal(written, JSON.stringify(nb, null, 2).replace(/\n/g, '\r\n'))
  const attempt = (input: Record<string, unknown>) => run('notebook_edit', { path: 'flat.ipynb', op: 'replace', source: 'x', ...input })
  await assert.rejects(attempt({ index: 5 }), /index must be 0-1 for replace\.\n\[0\] code: a = 1\n\[1\] code: b = 2/)
  await assert.rejects(attempt({ cell_id: 'nope' }), /no cell has id nope/)
  await assert.rejects(attempt({ index: 0, op: 'move' }), /op must be one of "insert", "replace", "delete", got "move"/)
  await assert.rejects(attempt({ index: 0, cell_type: 'sql' }), /cell_type must be one of "code", "markdown", "raw", got "sql"/)
  await assert.rejects(attempt({ index: 0, source: undefined }), /source is required for insert and replace/)
  await assert.rejects(attempt({ index: 0, path: 'notes.txt' }), /path must be a \.ipynb notebook/)
  await assert.rejects(attempt({ index: 0, path: 'bad.ipynb' }), /has no "cells" list/)
  await assert.rejects(attempt({ index: 0, path: 'text.ipynb' }), /is not valid JSON/)
})
