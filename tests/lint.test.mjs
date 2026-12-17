import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

const lint = join(import.meta.dirname, '../tools/lint.mjs')

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'opendevv-lint-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (path, source) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), source)
  }
  const snapshot = () => readdirSync(root, { recursive: true }).sort().map(path => {
    const file = join(root, path)
    const stat = statSync(file)
    return [path, stat.mtimeMs, stat.isFile() && readFileSync(file, 'utf8')]
  })
  const run = () => {
    const before = snapshot()
    const result = spawnSync(process.execPath, [lint], { cwd: root, encoding: 'utf8' })
    assert.ifError(result.error)
    assert.deepEqual(snapshot(), before)
    return result
  }
  write('apps/web/page.tsx', 'const page = <p>debugger</p>')
  write('packages/lib/src/api.ts', 'const obj = {get x() {return 1}, set x(v: number) {}}')
  write('packages/lib/src/list.jsx', 'const list = <ul />')
  write('tests/keys.mjs', 'const obj = {key, [key]: 1, ...rest, child: {key}, __proto__: null, ["__proto__"]: 1}')
  write('tools/example.cjs', 'let a, b; ({x:a, x:b} = obj)')
  write('tools/server.cts', 'export const count: number = 1')
  write('tools/types.d.mts', 'export type Label = string')
  write('docs/player.js', '// debugger;\nthrow Error("Lint must never execute sources")')
  return { root, write, run }
}

test('lint parses JS and TS sources without executing or rewriting them or checking build output', t => {
  const { write, run } = fixture(t)
  for (const path of ['apps/web/build', 'apps/web/build.previous-23', 'packages/lib/dist', 'tools/node_modules']) {
    write(path + '/generated.js', 'debugger;')
  }
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Linted 8 JS\/TS files, 0 errors/)
})

test('lint reports locations for each violation and recovers once corrected', t => {
  const { write, run } = fixture(t)
  write('apps/main.js', 'function run() {\n  debugger;\n}')
  write('packages/lib/bad.ts', 'const o = {x, ["x"]: 2, 1: true, "1": false}')
  write('tools/error.mjs', 'const value = ;')
  const result = run()
  assert.equal(result.status, 1)
  const messages = result.stderr.replaceAll('\\', '/')
  assert.match(messages, /apps\/main\.js:2:3 Remove debugger statement/)
  assert.match(messages, /packages\/lib\/bad\.ts:1:15 Duplicate object key "x"/)
  assert.match(messages, /packages\/lib\/bad\.ts:1:34 Duplicate object key "1"/)
  assert.match(messages, /tools\/error\.mjs:1:15 Expression expected/)
  write('apps/main.js', 'function run() {}')
  write('packages/lib/bad.ts', 'const o = {x, 1: true}')
  write('tools/error.mjs', 'const value = 2')
  const repaired = run()
  assert.equal(repaired.status, 0, repaired.stderr)
})

test('lint fails when a required source tree is absent or empty', t => {
  const { root, run } = fixture(t)
  rmSync(join(root, 'apps'), { recursive: true })
  const missing = run()
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /ENOENT.*apps/)
  mkdirSync(join(root, 'apps'))
  const empty = run()
  assert.equal(empty.status, 1)
  assert.match(empty.stderr, /No JS or TS sources in apps/)
})
