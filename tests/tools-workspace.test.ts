import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { globToRegExp } from '../packages/harness/src/tools/glob'
import { toPatch } from '../packages/workspaces/src/diff'
import { Workspace } from '../packages/workspaces/src/Workspace'

/** An engine on a workspace whose files come from a scanned source, so later writes count as modified. */
async function setup(files: Record<string, string> = {}, settings: Record<string, unknown> = {}) {
  const source = {
    scan: async () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    load: async (path: string) => files[path],
  }
  const ws = new Workspace({ kind: 'local', name: 'sample', source })
  await ws.scan()
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test', ...settings },
    ws, emit: () => {}, approve: async () => 'yes',
  })
  const tools = engine.tools('write')
  const run = (name: string, input: Record<string, unknown> = {}) => {
    const tool = tools.find(t => t.name === name)
    assert.ok(tool, 'missing tool ' + name)
    return engine.runTool('builder', tool, input) as Promise<string>
  }
  return { ws, engine, tools, run }
}

const READ_ONLY = ['glob', 'tree', 'grep', 'git_status', 'git_diff']
const WRITES = ['multi_edit', 'apply_patch', 'notebook_edit']

test('workspace tools join every tool set, with write tools only for write access outside QA', async () => {
  const { engine, tools } = await setup({ 'a.ts': 'x' })
  const names = (list: { name: string }[]) => list.map(t => t.name)
  for (const name of [...READ_ONLY, ...WRITES]) assert.ok(names(tools).includes(name), name)
  for (const t of tools.filter(t => READ_ONLY.includes(t.name))) assert.equal(t.readOnly, true, t.name)
  for (const t of tools.filter(t => WRITES.includes(t.name))) assert.notEqual(t.readOnly, true, t.name)
  for (const t of tools.filter(t => [...READ_ONLY, ...WRITES].includes(t.name))) {
    assert.ok(t.description.length < 300, `${t.name} description is ${t.description.length} characters`)
  }
  for (const list of [engine.tools('read'), engine.tools('write', { qa: true })]) {
    assert.deepEqual(READ_ONLY.filter(n => names(list).includes(n)), READ_ONLY)
    assert.deepEqual(WRITES.filter(n => names(list).includes(n)), [])
  }
})

test('glob patterns support **, *, ?, classes, braces and escapes', () => {
  const m = (pattern: string, path: string) => globToRegExp(pattern).test(path)
  assert.ok(m('*.ts', 'a.ts') && m('*.ts', 'src/deep/a.ts') && !m('*.ts', 'a.tsx'))
  assert.ok(m('src/*.ts', 'src/a.ts') && !m('src/*.ts', 'src/x/a.ts') && !m('src/*.ts', 'lib/src/a.ts'))
  assert.ok(m('src/**/*.ts', 'src/a.ts') && m('src/**/*.ts', 'src/x/y/a.ts') && !m('src/**/*.ts', 'srcx/a.ts'))
  assert.ok(m('**/test/*.js', 'test/a.js') && m('**/test/*.js', 'a/b/test/c.js'))
  assert.ok(m('src/**', 'src/x/y.md') && !m('src/**', 'srcx/y.md') && m('src/', 'src/a/b.ts'))
  assert.ok(m('{src,lib}/*.{ts,tsx}', 'lib/a.tsx') && !m('{src,lib}/*.{ts,tsx}', 'app/a.ts'))
  assert.ok(m('x.{a,{b,c}}', 'x.c') && m('{,min.}app.js', 'min.app.js') && m('{,min.}app.js', 'app.js'))
  assert.ok(m('file?.md', 'file1.md') && !m('file?.md', 'file10.md'))
  assert.ok(m('[ab].txt', 'b.txt') && !m('[!ab].txt', 'a.txt') && m('[!ab].txt', 'c.txt') && m('[a-c].txt', 'b.txt'))
  assert.ok(m('a\\*.txt', 'a*.txt') && !m('a\\*.txt', 'ab.txt'))
  assert.ok(m('./src/*.ts', 'src/a.ts') && m('/src/*.ts', 'src/a.ts'))
  assert.ok(m('a+b(1).ts', 'a+b(1).ts') && !m('a+b(1).ts', 'aab1.ts'))
  assert.ok(m('[unclosed.ts', '[unclosed.ts') && m('{unclosed.ts', '{unclosed.ts'))
  assert.ok(globToRegExp('README.MD', true).test('docs/readme.md') && !m('README.MD', 'docs/readme.md'))
  assert.throws(() => globToRegExp('[z-a].ts'))
})

test('glob returns sorted paths under a folder boundary, with case and root hints', async () => {
  const { ws, run } = await setup({
    'src/b.ts': '', 'src/a.ts': '', 'src/x/c.ts': '', 'src2/d.ts': '', 'README.md': '', 'docs/Guide.md': '',
  })
  assert.equal(await run('glob', { pattern: '**/*.ts' }), 'src/a.ts\nsrc/b.ts\nsrc/x/c.ts\nsrc2/d.ts')
  assert.equal(await run('glob', { pattern: '*.ts', path: 'src' }), 'src/a.ts\nsrc/b.ts\nsrc/x/c.ts')
  assert.equal(await run('glob', { pattern: 'x/*.ts', path: './src/' }), 'src/x/c.ts')
  assert.equal(await run('glob', { pattern: 'guide.md' }), 'No exact-case match for guide.md. These match when case is ignored:\ndocs/Guide.md')
  assert.match(await run('glob', { pattern: 'x/*.ts' }), /^No files match x\/\*\.ts\. .*try "\*\*\/x\/\*\.ts"/)
  assert.equal(await run('glob', { pattern: '*.css' }), 'No files match *.css.')
  await assert.rejects(run('glob', {}), /Error \[E_ARGS\]: pattern is required/)
  await assert.rejects(run('glob', { pattern: '[z-a]' }), /glob: invalid glob pattern/)
  // files written into ignored folders stay hidden unless the pattern names the folder
  await ws.write('dist/out.js', 'x')
  await ws.write('src/main.js', 'x')
  assert.equal(await run('glob', { pattern: '**/*.js' }), 'src/main.js')
  assert.equal(await run('glob', { pattern: 'dist/*.js' }), 'dist/out.js')
})

test('glob stops at 500 results and says how many matched', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i < 620; i++) files[`f/${String(i).padStart(3, '0')}.txt`] = ''
  const { run } = await setup(files)
  const lines = (await run('glob', { pattern: '*.txt' })).split('\n')
  assert.equal(lines.length, 501)
  assert.equal(lines[0], 'f/000.txt')
  assert.equal(lines[499], 'f/499.txt')
  assert.equal(lines[500], '[620 files; showing the first 500. Narrow the pattern or pass path.]')
})

test('tree outlines folders first with sizes, collapses below depth and caps entries', async () => {
  const { run } = await setup({
    'src/a.ts': 'a'.repeat(100), 'src/lib/b.ts': 'b'.repeat(2048), 'src/lib/deep/c.ts': 'c'.repeat(10), 'README.md': 'hello',
  })
  assert.equal(await run('tree'), [
    './  (4 files, 2.1 KB)',
    '  src/  (3 files, 2.1 KB)',
    '    lib/  (2 files, 2.0 KB)',
    '      deep/  (1 file, 10 B)',
    '      b.ts  2.0 KB',
    '    a.ts  100 B',
    '  README.md  5 B',
  ].join('\n'))
  assert.equal(await run('tree', { depth: 1 }), './  (4 files, 2.1 KB)\n  src/  (3 files, 2.1 KB)\n  README.md  5 B')
  assert.equal(
    await run('tree', { path: 'src/lib', depth: '5' }),
    'src/lib/  (2 files, 2.0 KB)\n  deep/  (1 file, 10 B)\n    c.ts  10 B\n  b.ts  2.0 KB',
  )
  assert.equal(
    await run('tree', { max_entries: 2 }),
    './  (4 files, 2.1 KB)\n  src/  (3 files, 2.1 KB)\n    lib/  (2 files, 2.0 KB)\n[4 more entries. Lower depth, raise max_entries or pass a subfolder as path.]',
  )
  assert.equal(await run('tree', { path: 'src/a.ts' }), 'src/a.ts is a file (100 B).')
  assert.equal(await run('tree', { path: 'nope' }), 'No files under nope. Use glob to find a file by name.')
})

const SOURCES = {
  'src/app.ts': "import x from 'y'\nconst Value = 1\n// TODO: fix\nconst other = sum(Value, 1)\n",
  'src2/app.ts': 'const Value = 2\n',
  'docs/notes.md': 'todo list\n',
  'crlf.txt': 'alpha\r\nbeta\r\n',
  'long.ts': ['hit', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'hit', 'x', 'x'].join('\n'),
}

test('grep matches case-sensitively inside a folder boundary and reports what it searched', async () => {
  const { run } = await setup(SOURCES)
  assert.equal(
    await run('grep', { pattern: 'Value', path: 'src' }),
    'src/app.ts:2: const Value = 1\nsrc/app.ts:4: const other = sum(Value, 1)\n[2 matches in 1 file; searched 1 of 1 file]',
  )
  assert.equal(
    await run('grep', { pattern: 'todo', flags: 'gi' }),
    'docs/notes.md:1: todo list\nsrc/app.ts:3: // TODO: fix\n[2 matches in 2 files; searched 5 of 5 files]',
  )
  assert.equal(await run('grep', { pattern: 'alpha$', path: 'crlf.txt' }), 'crlf.txt:1: alpha\n[1 match in 1 file; searched 1 of 1 file]')
  assert.equal(await run('grep', { pattern: 'Value', glob: '*.md' }), 'No matches for "Value". [searched 1 of 1 file]')
  assert.equal(await run('grep', { pattern: 'x', glob: '*.css' }), 'No files match *.css.')
  await assert.rejects(run('grep', {}), /Error \[E_ARGS\]: pattern is required/)
})

test('grep searches an invalid or literal pattern as plain text', async () => {
  const { run } = await setup(SOURCES)
  const loose = await run('grep', { pattern: 'sum(Value', path: 'src' })
  assert.match(loose, /^Not a valid regular expression \(.+\); searched for the literal text instead\.\n/)
  assert.match(loose, /src\/app\.ts:4: const other = sum\(Value, 1\)/)
  assert.equal(await run('grep', { pattern: 'Value, 1)', literal: true, path: 'src' }).then(s => s.split('\n')[0]), 'src/app.ts:4: const other = sum(Value, 1)')
})

test('grep shows context lines, separates distant groups and stops at max_matches', async () => {
  const { run } = await setup(SOURCES)
  assert.equal(
    await run('grep', { pattern: 'TODO', path: 'src', context: 1 }),
    "src/app.ts-2- const Value = 1\nsrc/app.ts:3: // TODO: fix\nsrc/app.ts-4- const other = sum(Value, 1)\n[1 match in 1 file; searched 1 of 1 file]",
  )
  assert.equal(
    await run('grep', { pattern: '^hit$', path: 'long.ts', context: 1 }),
    'long.ts:1: hit\nlong.ts-2- x\n--\nlong.ts-9- x\nlong.ts:10: hit\nlong.ts-11- x\n[2 matches in 1 file; searched 1 of 1 file]',
  )
  const capped = await run('grep', { pattern: '^x$', path: 'long.ts', max_matches: 3 })
  assert.equal(capped.split('\n').length, 4)
  assert.match(capped, /\[3 matches in 1 file; searched 1 of 1 file; stopped at 3 matches; narrow the pattern or raise max_matches\]$/)
})

test('grep skips files over 200 KB and clips long lines around the match', async () => {
  const { run } = await setup({ 'big.txt': 'needle\n'.repeat(40000), 'min.js': 'a'.repeat(500) + 'needle' + 'b'.repeat(500) })
  const out = await run('grep', { pattern: 'needle' })
  assert.match(out, /^min\.js:1: …a+needleb+…\n\[1 match in 1 file; searched 1 of 2 files; skipped 1 over 200 KB\]$/)
  assert.ok(out.split('\n')[0].length < 240)
})

test('grep reads at most 8 files at once and still reports matches in path order', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i < 40; i++) files[`f${String(i).padStart(2, '0')}.txt`] = `match ${i}\n`
  const { ws, run } = await setup(files)
  const read = ws.read.bind(ws)
  let active = 0
  let peak = 0
  ws.read = async (path: string, options?: { fresh?: boolean }) => {
    active++
    peak = Math.max(peak, active)
    // later files finish first, so arrival order differs from path order
    await new Promise(resolve => setTimeout(resolve, 40 - Number(String(path).slice(1, 3))))
    try { return await read(path, options) } finally { active-- }
  }
  const lines = (await run('grep', { pattern: 'match' })).split('\n')
  assert.equal(peak, 8)
  assert.deepEqual(lines.slice(0, 40), Object.keys(files).map((p, i) => `${p}:1: match ${i}`))
  assert.equal(lines[40], '[40 matches in 40 files; searched 40 of 40 files]')
})

test('git_status and git_diff report this session\'s changes in every host', async () => {
  const { ws, run } = await setup({ 'a.ts': 'one\ntwo\n', 'b.ts': 'keep\n', 'c.ts': 'gone\n' })
  assert.equal(await run('git_status'), 'No changes since the workspace was opened.')
  assert.equal(await run('git_diff', { path: 'src' }), 'No changes under src since the workspace was opened.')
  await ws.write('a.ts', 'one\nTWO\n')
  await ws.write('new.ts', 'x\n')
  await ws.remove('c.ts')
  assert.equal(await run('git_status'), '3 changed files (+3 −3)\nM a.ts  +1 −1\nD c.ts  +0 −2\nA new.ts  +2 −0')
  assert.equal(await run('git_status', { path: 'a.ts' }), '1 changed file (+1 −1)\nM a.ts  +1 −1')
  const all = ws.changes().map(({ path, before, after }) => ({ path, before, after }))
  assert.equal(await run('git_diff'), toPatch(all))
  assert.equal(await run('git_diff', { path: 'a.ts' }), toPatch(all.filter(c => c.path === 'a.ts')))
})

test('git_diff returns whole files up to its budget and lists the rest', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i < 10; i++) files[`f${i}.txt`] = 'old line\n'.repeat(400)
  const { ws, run } = await setup(files)
  for (const path of Object.keys(files)) await ws.write(path, 'new line\n'.repeat(400))
  const out = await run('git_diff')
  assert.ok(out.length < 45000)
  const shown = out.match(/^diff --git /gm)!.length
  assert.ok(shown >= 1 && shown < 10)
  assert.match(out, new RegExp(`\\[${10 - shown} more changed files not shown: .*f9\\.txt\\. Pass path to see one\\.\\]$`))
})

test('read_file adds line numbers only when the setting is on', async () => {
  const files = { 'a.txt': 'alpha\nbeta\ngamma' }
  const plain = await setup(files)
  assert.equal(await plain.run('read_file', { path: 'a.txt' }), 'alpha\nbeta\ngamma')
  assert.doesNotMatch(plain.tools.find(t => t.name === 'read_file')!.description, /│/)
  const numbered = await setup(files, { readLineNumbers: true })
  assert.equal(await numbered.run('read_file', { path: 'a.txt' }), '   1│alpha\n   2│beta\n   3│gamma')
  assert.equal(await numbered.run('read_file', { path: 'a.txt', offset: 2, limit: 1 }), '   2│beta\n\n[lines 2-2 of 3]')
  assert.match(numbered.tools.find(t => t.name === 'read_file')!.description, /"│", which are not part of the file/)
  const other = await setup(files, { readLineNumbers: 'yes' })
  assert.equal(await other.run('read_file', { path: 'a.txt' }), 'alpha\nbeta\ngamma')
})

test('grep refuses nested repetition, tries only the start of very long lines and skips build folders', async () => {
  const long = 'x'.repeat(5000) + ' needle'
  const { run, ws } = await setup({ 'src/a.ts': 'const needle = 1\n', 'src/min.js': long + '\n', 'src2/b.ts': 'needle\n' })
  // Scans leave build folders out; a file written there later is still in the list.
  await ws.write('dist/out.js', 'needle\n')
  await assert.rejects(run('grep', { pattern: '(a+)+$' }), /repeats a group that itself repeats/)
  const hits = await run('grep', { pattern: 'needle', path: 'src' })
  assert.match(hits, /src\/a\.ts:1: const needle = 1/)
  // the match lies past the searched start of the minified line, and src2 is outside the "src" boundary
  assert.doesNotMatch(hits, /min\.js|src2/)
  assert.doesNotMatch(await run('grep', { pattern: 'needle' }), /dist\/out\.js/)
  assert.match(await run('grep', { pattern: 'needle', path: 'dist' }), /dist\/out\.js:1: needle/)
})

test('the older search tool treats its path as a folder boundary', async () => {
  const { run } = await setup({ 'src/a.ts': 'needle\n', 'src2/b.ts': 'needle\n' })
  const out = await run('search', { pattern: 'needle', path: 'src' })
  assert.match(out, /src\/a\.ts:1: needle/)
  assert.doesNotMatch(out, /src2/)
})
