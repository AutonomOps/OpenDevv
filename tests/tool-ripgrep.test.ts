import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { SKIP_DIRS } from '../packages/workspaces/src/paths'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'

const FILES: Record<string, string> = {
  'src/app.ts': 'export const Answer = 42\n',
  'src/util.ts': 'export function helper() {}\n',
  'README.md': 'The answer is here\n',
}

let projects = 0

/** An engine on a desktop project; `grepFiles` stands in for the host's ripgrep (undefined: an older host). */
async function desktop(t: any, grepFiles?: (root: string, options: any) => Promise<string[] | null>, start = FILES) {
  const files: Record<string, string> = { ...start }
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const asked: any[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test' },
    ws: new Workspace({ kind: 'local', name: 'sample', source: {} }),
    emit() {}, approve: async () => 'yes',
  })
  engine.native = {
    isElectron: false,
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + String(++projects).padStart(64, '0') },
    async scan() { return Object.entries(files).map(([path, text]) => ({ path, size: text.length })) },
    async readFile(_root: string, rel: string) { return files[rel] ?? null },
    async writeFile(_root: string, rel: string, text: string) { files[rel] = text },
    async cancel() { return true },
    ...(grepFiles && { grepFiles: async (root: string, options: any) => { asked.push({ root, ...options }); return grepFiles(root, options) } }),
  } as any
  Object.assign(globalThis, { window: { opendevvNative: engine.native } })
  engine.ws = await openLocalFolder()
  const run = async (name: string, input: Record<string, unknown>) => {
    const tool = engine.tools('read').find((x: any) => x.name === name)
    return String(await engine.runTool('builder', tool, input))
  }
  return { run, asked, engine }
}

// The host names fewer files than match: a match in a file it did not name shows that file was not read.
test('search and grep read only the files the host\'s ripgrep names', async (t) => {
  const { run, asked } = await desktop(t, async () => ['src/app.ts'])
  const found = await run('search', { pattern: 'answer' })
  assert.match(found, /src\/app\.ts:1: export const Answer = 42/)
  assert.doesNotMatch(found, /README|node_modules/)
  assert.deepEqual(asked.at(-1), { root: asked.at(-1).root, pattern: 'answer', under: '', ignoreCase: true, skip: [...SKIP_DIRS] })

  const grep = await run('grep', { pattern: 'answer', flags: 'i' })
  assert.match(grep, /src\/app\.ts:1: export const Answer = 42/)
  assert.doesNotMatch(grep, /README/)
  assert.match(grep, /\[1 match in 1 file; searched 3 of 3 files with ripgrep\]/)
  const options = asked.at(-1)
  assert.deepEqual([options.pattern, options.under, options.ignoreCase], ['answer', '', true])
  assert.ok(options.skip.includes('node_modules'), 'dependency folders stay out unless named')
})

test('without ripgrep, or when it cannot answer, the tools read every file as before', async (t) => {
  for (const host of [undefined, async () => null, async () => { throw new Error('rg crashed') }]) {
    const { run } = await desktop(t, host)
    const found = await run('search', { pattern: 'answer' })
    assert.match(found, /README\.md:1: The answer is here/)
    const grep = await run('grep', { pattern: 'answer', flags: 'i' })
    assert.match(grep, /README\.md:1: The answer is here/)
    assert.doesNotMatch(grep, /with ripgrep/)
  }
})

// rg leaves node_modules and the other build folders out of search too, as the folder scan does; a file the workspace
// lists in one, written during the run, is still read. A path inside such a folder searches it whole.
test('search keeps build folders out of ripgrep but still reads the files the workspace lists in them', async (t) => {
  const { run, asked, engine } = await desktop(t, async () => ['src/app.ts'])
  await engine.ws.write('dist/answer.js', 'export const answer = 1\n')
  const found = await run('search', { pattern: 'answer' })
  assert.match(found, /dist\/answer\.js:1: export const answer = 1/)
  assert.match(found, /src\/app\.ts:1:/)
  assert.doesNotMatch(found, /README\.md:1:/)
  assert.ok(asked.at(-1).skip.includes('node_modules'))
  await run('search', { pattern: 'answer', path: 'dist' })
  assert.deepEqual([asked.at(-1).under, asked.at(-1).skip], ['dist', []])
})

// The tools split on \n, so a file ending in a newline ends in an empty line that rg never sees.
test('a pattern that matches an empty line reads every file without asking the host', async (t) => {
  const { run, asked } = await desktop(t, async () => [])
  for (const pattern of ['^$', 'x*', 'a|']) {
    assert.match(await run('search', { pattern }), /README\.md:2: /, pattern)
    assert.match(await run('grep', { pattern }), /README\.md:2:/, pattern)
  }
  assert.equal(asked.length, 0)
})

// A mostly-LF file keeps its few CRLF endings in the workspace's text; search reads a line without the CR, like grep
// and rg with --crlf, so $ matches there.
test('search and grep match $ before a CRLF line end', async (t) => {
  const { run } = await desktop(t, async () => ['src/mixed.ts'], { 'src/mixed.ts': 'const a = 1;\r\nconst b = 2\nconst c = 3\n' })
  assert.match(await run('search', { pattern: ';$' }), /src\/mixed\.ts:1: const a = 1;/)
  assert.match(await run('grep', { pattern: ';$' }), /src\/mixed\.ts:1: const a = 1;/)
})

// With m, ^ and $ also match at U+2028 inside a line, and with s a dot matches it; rg breaks lines at \n only, so such a
// search reads every file. Other flags still use the shortlist.
test('grep with the m or s flag reads every file without asking the host', async (t) => {
  const { run, asked } = await desktop(t, async () => [], { 'sep.js': 'const a = 1\u2028const b = 2\n' })
  assert.match(await run('grep', { pattern: '^const b', flags: 'm' }), /sep\.js:1: const a = 1/)
  assert.match(await run('grep', { pattern: '1.const', flags: 's' }), /sep\.js:1: const a = 1/)
  assert.equal(asked.length, 0)
  await run('grep', { pattern: 'const', flags: 'iu' })
  assert.equal(asked.length, 1)
})
