import assert from 'node:assert/strict'
import test from 'node:test'
import { INDEXABLE, langOf, LOCKFILE, parseFile } from '../packages/graph/src/parse'
import type { FileFacts, Lang } from '../packages/graph/src/types'

type Example = [extension: string, language: Lang, behavior: string, source: string, check?: (facts: FileFacts) => void]

function symbol(facts: FileFacts, name: string) {
  const found = facts.symbols.find(s => s.name === name)
  assert.ok(found, 'missing symbol ' + name)
  return found
}

// Exercise the public dispatch path and a distinguishing semantic fact for each source format.
// Markup, documentation and configuration are searchable files without language-specific symbols.
const examples: Example[] = [
  ['js', 'js', 'assigns the first call in a concise arrow to its function', 'const read = () => load()', f => assert.deepEqual(symbol(f, 'read').calls, [{ name: 'load', recv: '', line: 1 }])],
  ['jsx', 'js', 'keeps siblings after a closing element while masking comments', 'export function App() { return <div><span></span>{/* <Fake /> */}<Card /></div> }', f => assert.deepEqual(symbol(f, 'App').renders, ['Card'])],
  ['ts', 'js', 'tracks interface inheritance', 'export interface Account extends Entity { id: string }', f => assert.deepEqual(symbol(f, 'Account').ext, ['Entity'])],
  ['tsx', 'js', 'balances JSX tags around a nested callback', 'export function History() { return <ul>{rows.map(row => <li>{row.id}</li>)}</ul> }', f => assert.equal(symbol(f, 'History').kind, 'Component')],
  ['mjs', 'js', 'captures the default function export', 'export default function parse() { return read() }', f => assert.equal(f.defaultName, 'parse')],
  ['mjsx', 'js', 'identifies a component with a null render', 'export function Empty() { return null }', f => assert.equal(symbol(f, 'Empty').kind, 'Component')],
  ['mts', 'js', 'tracks type-only imports under aliases', "import type { Row as Record } from './schema'", f => assert.deepEqual(f.imports[0].names, [{ name: 'Row', alias: 'Record' }])],
  ['mtsx', 'js', 'associates nested components with a typed view', 'export function Panel(title: string) { return <UI.Title text={title}/> }', f => assert.deepEqual(symbol(f, 'Panel').renders, ['UI.Title'])],
  ['cjs', 'js', 'marks named CommonJS exports', 'function start() {}\nmodule.exports = { start }', f => assert.equal(symbol(f, 'start').exported, true)],
  ['cts', 'js', 'preserves the CommonJS namespace binding', "const clock = require('./time')", f => assert.equal(f.imports[0].ns, 'clock')],
  ['vue', 'js', 'isolates script setup with original line numbers', '<template>{{ fake() }}</template>\n<script setup>\nfunction save() {}\n</script>', f => assert.deepEqual([symbol(f, 'save').line, f.fileCalls], [3, []])],
  ['svelte', 'js', 'indexes module and instance scripts without markup calls', '<script module>export function load() {}</script>\n<script>function save() {}</script>\n{render()}', f => assert.deepEqual([f.symbols.map(s => s.name), f.fileCalls], [['load', 'save'], []])],

  ['py', 'py', 'keeps one-line suites separate from later calls', 'def f(n: int): return add(n)\ndef g(): return read()\nmain()', f => assert.deepEqual([symbol(f, 'f').end, symbol(f, 'f').calls[0].name, f.fileCalls.map(c => c.name)], [1, 'add', ['main']])],
  ['go', 'go', 'preserves grouped import locations and ignores comments', 'package api\nimport (\n  db "shop/store"\n)\n// r.GET("/old", retired)\nfunc Serve() { r.GET("/new", list) }', f => assert.deepEqual([f.imports[0].line, f.imports[0].ns, f.routes.map(r => r.handler), f.fileCalls], [3, 'db', ['list'], []])],
  ['java', 'java', 'links only the active mapping to its method', 'class Api {\n  // @GetMapping("/old")\n  @GetMapping("/new")\n  String list() { return data(); }\n}', f => assert.deepEqual(f.routes, [{ method: 'GET', path: '/new', line: 3, handler: 'list' }])],
  ['kt', 'java', 'keeps the wildcard on package imports', 'import app.orders.*\nfun save() = store()', f => assert.deepEqual([f.imports[0].spec, symbol(f, 'save').calls[0].name], ['app.orders.*', 'store'])],
  ['kts', 'java', 'finds top-level Kotlin script functions', 'fun start() { dispatch() }\nstart()', f => assert.deepEqual([symbol(f, 'start').kind, f.fileCalls[0].name], ['Function', 'start'])],
  ['scala', 'java', 'attributes expression bodies to singleton methods', 'object Clock {\n  def now(): Time = read()\n}', f => assert.deepEqual([symbol(f, 'Clock.now').owner, symbol(f, 'Clock.now').calls[0].name], ['Clock', 'read'])],
  ['cs', 'cs', 'resolves expression-bodied methods in a namespace', 'namespace Shop;\nclass Reader {\n  public int Read() => Load();\n}', f => assert.deepEqual([f.pkg, symbol(f, 'Reader.Read').calls[0].name], ['Shop', 'Load'])],
  ['rs', 'rust', 'preserves the declaration line below Rust documentation', '/// Read the current state.\npub fn snapshot() { load(); }', f => assert.deepEqual([symbol(f, 'snapshot').line, symbol(f, 'snapshot').doc], [2, 'Read the current state.'])],
  ['php', 'php', 'ignores retired routes and normalizes a controller action', "<?php\n// Route::get('/old', 'Shop@index');\nRoute::get('new', 'Shop@index');", f => assert.deepEqual(f.routes, [{ method: 'GET', path: '/new', line: 3, handler: 'Shop.index' }])],
  ['rb', 'ruby', 'maps a Rails controller to an action', "get '/orders', to: 'order_items#index'", f => assert.equal(f.routes[0].handler, 'OrderItemsController.index')],
  ['rake', 'ruby', 'normalizes relative Ruby imports', "require_relative 'tasks/build'", f => assert.equal(f.imports[0].spec, './tasks/build.rb')],

  ['c', 'cpp', 'keeps static helper functions private', 'static int value(void) { return read(); }', f => assert.equal(symbol(f, 'value').exported, false)],
  ['cc', 'cpp', 'attaches out-of-line methods to their owner', 'void Cache::reset() { clear(); }', f => assert.equal(symbol(f, 'Cache.reset').owner, 'Cache')],
  ['cpp', 'cpp', 'identifies public base classes', 'class Cache : public Store { };', f => assert.deepEqual(symbol(f, 'Cache').ext, ['Store'])],
  ['cxx', 'cpp', 'attributes pointer calls to their receiver', 'void run(Job* job) { job->start(); }', f => assert.deepEqual(symbol(f, 'run').calls, [{ name: 'start', recv: 'job', line: 1 }])],
  ['h', 'cpp', 'recognizes Objective-C protocol adoption in shared headers', '@interface Cart : NSObject <NSCopying>\n@end', f => assert.deepEqual(symbol(f, 'Cart').impl, ['NSCopying'])],
  ['hh', 'cpp', 'distinguishes local headers from system headers', '#include "cart.hh"\n#include <vector>', f => assert.deepEqual(f.imports.map(i => i.spec), ['./cart.hh', 'vector'])],
  ['hpp', 'cpp', 'owns inline struct methods', 'struct Store {\n  void close() { release(); }\n};', f => assert.equal(symbol(f, 'Store.close').kind, 'Method')],
  ['hxx', 'cpp', 'indexes a union as a composite type', 'union Value { int n; char c; };', f => assert.equal(symbol(f, 'Value').kind, 'Class')],
  ['ino', 'cpp', 'keeps Arduino setup and loop calls separate', 'void setup() { pinMode(1, OUTPUT); }\nvoid loop() { tick(); }', f => assert.deepEqual(symbol(f, 'loop').calls.map(c => c.name), ['tick'])],
  ['swift', 'swift', 'recognizes SwiftUI view conformance', 'struct Cart: View { var body: some View { EmptyView() } }', f => assert.equal(symbol(f, 'Cart').kind, 'Component')],
  ['dart', 'dart', 'resolves both quote styles and Flutter widgets', 'import "cart.dart";\nimport \'package:flutter/widgets.dart\';\nclass Cart extends StatelessWidget {}', f => assert.deepEqual([f.imports.map(i => i.spec), symbol(f, 'Cart').kind], [['./cart.dart', 'package:flutter/widgets.dart'], 'Component'])],
  ['m', 'objc', 'tracks messages sent to self', '@implementation Cart\n- (void)close { [self save]; }\n@end', f => assert.deepEqual(symbol(f, 'Cart.close').calls, [{ name: 'save', recv: 'this', line: 2 }])],
  ['mm', 'objc', 'preserves multi-part selectors', '@implementation Cart\n- (void)add:(int)n price:(int)p { total(n, p); }\n@end', f => assert.equal(symbol(f, 'Cart.add').sig, '- add:price:')],
  ['zig', 'zig', 'excludes commented imports from the module graph', '// const old = @import("old.zig");\nconst db = @import("db.zig");', f => assert.deepEqual(f.imports, [{ spec: './db.zig', ns: 'db', line: 2, names: [] }])],
  ['r', 'r', 'recognizes namespaced calls and active library imports', '# library(old)\nlibrary(stats)\nfit <- function(x) stats::lm(x)', f => assert.deepEqual([f.imports.map(i => i.spec), symbol(f, 'fit').calls[0].recv], [['stats'], 'stats'])],

  ['cbl', 'cobol', 'excludes calls inside free-format comments', "PROGRAM-ID. INIT.\nPROCEDURE DIVISION.\nSTART-JOB.\n*> CALL 'OLD'.\nCALL 'SAVE'.", f => assert.deepEqual(symbol(f, 'INIT.START-JOB').calls.map(c => c.name), ['SAVE'])],
  ['cob', 'cobol', 'ignores sequence numbers and fixed-format comments', "000100 PROGRAM-ID. CLOCK.\n000200*CALL 'SKIP'.\n000300 PROCEDURE DIVISION.\n000400 MAIN.\n000500     PERFORM RESET.", f => assert.deepEqual(symbol(f, 'CLOCK.MAIN').calls, [{ name: 'RESET', recv: 'this', line: 5 }])],
  ['cpy', 'cobol', 'resolves nested copybook references', 'COPY CUSTOMER-REC.', f => assert.equal(f.imports[0].spec, './customer-rec.cpy')],
  ['cobol', 'cobol', 'indexes long extension programs and section ranges', 'program-id. report.\nprocedure division.\nrun section.\nperform first-step thru last-step.', f => assert.deepEqual(symbol(f, 'REPORT.RUN').calls.map(c => c.name), ['FIRST-STEP', 'LAST-STEP'])],

  ['htm', 'other', 'legacy web page', '<body onload="boot()">'],
  ['html', 'other', 'inline scripts in static markup', '<script>function local() {}</script>'],
  ['css', 'other', 'custom property references', 'a { color: var(--ink) }'],
  ['scss', 'other', 'Sass mixins', '@mixin button() { padding: 0; }'],
  ['sass', 'other', 'indented Sass', '=button()\n  padding: 0'],
  ['less', 'other', 'Less mixins', '.button() { padding: 0; }'],
  ['md', 'other', 'fenced JavaScript examples', '~~~js\nfunction example() {}\n~~~'],
  ['mdx', 'other', 'embedded component examples', '<Example render={() => run()} />'],
  ['json', 'other', 'script configuration', '{"command":"run()"}'],
  ['yaml', 'other', 'deployment configuration', 'command: run()'],
  ['yml', 'other', 'workflow commands', 'run: build()'],
  ['toml', 'other', 'tool configuration', '[scripts]\nbuild = "run()"'],
  ['sql', 'other', 'migration statements', 'SELECT count(*) FROM orders;'],
  ['prisma', 'other', 'schema defaults', 'model User {\n id Int @id @default(autoincrement())\n}'],
  ['graphql', 'other', 'GraphQL schema', 'type Query { item(id: ID!): Item }'],
  ['gql', 'other', 'GraphQL query', 'query { item(id: 1) { id } }'],
  ['sh', 'other', 'shell snippets', 'build() { echo ok; }'],
  ['ex', 'other', 'Elixir modules', 'defmodule Billing do\n  def tax(), do: 0\nend'],
  ['exs', 'other', 'Elixir scripts', 'IO.puts("done")'],
  ['lua', 'other', 'Lua functions', 'function run() return read() end'],
]

for (const [ext, lang, behavior, source, check] of examples) {
  test(`Graph .${ext} · ${behavior}`, () => {
    for (const suffix of [ext, ext.toUpperCase()]) {
      const path = 'src/sample.' + suffix
      assert.ok(INDEXABLE.test(path), path)
      assert.equal(langOf(path), lang)
      const f = parseFile(path, source)
      assert.equal(f.lang, lang)
      assert.equal(f.path, path)
      assert.equal(f.size, source.length)
      if (lang === 'other') {
        assert.deepEqual([f.symbols, f.imports, f.fileCalls, f.routes], [[], [], [], []])
      } else {
        assert.ok(check, 'missing language-specific assertion')
        check(f)
      }
    }
  })
}

test('graph indexing keeps package manifests but excludes lockfiles and binary formats', () => {
  assert.ok(INDEXABLE.test('app/package.json'))
  assert.equal(LOCKFILE.test('app/package.json'), false)
  for (const name of ['package-lock.json', 'pnpm-lock.yaml', 'go.sum', 'Cargo.lock', 'yarn.lock']) {
    assert.ok(LOCKFILE.test('app/' + name))
  }
  assert.equal(INDEXABLE.test('logo.png'), false)
  assert.equal(langOf('ts'), 'other')
})

test('nested JSX comments and quoted markup do not create component edges', () => {
  const source = 'export function Label() { return "<Card />" }\nexport function Page() { return <><Tag />{/* <Fake /> */}<Icon /></> }'
  const facts = parseFile('page.js', source)
  assert.equal(symbol(facts, 'Label').kind, 'Function')
  assert.deepEqual(symbol(facts, 'Page').renders, ['Tag', 'Icon'])
})

test('Python multiline annotations leave the docstring, route and body in the same function', () => {
  const source = '@router.get("/invoices")\nasync def invoices(\n    uid: int = 3,\n) -> list[str]:\n    """Return invoices."""\n    return repo.read(uid)\nsave()'
  const facts = parseFile('billing.py', source)
  const fn = symbol(facts, 'invoices')
  assert.deepEqual([fn.line, fn.end, fn.doc], [2, 6, 'Return invoices.'])
  assert.deepEqual(fn.calls, [{ name: 'read', recv: 'repo', line: 6 }])
  assert.deepEqual(facts.routes, [{ method: 'GET', path: '/invoices', line: 2, handler: 'invoices' }])
})

test('Kotlin abstract declarations do not absorb the next method body', () => {
  const facts = parseFile('api.kt', 'interface Api {\n  fun fetch(): Int\n  fun count(): Int { return load() }\n}')
  assert.deepEqual(symbol(facts, 'Api.count').calls, [{ name: 'load', recv: '', line: 3 }])
  assert.deepEqual(symbol(facts, 'Api').calls, [])
})

test('Scala block expressions retain multiline call locations and wildcard imports', () => {
  const facts = parseFile('clock.scala', 'import app.time._\nobject Clock {\n  def read(): Time = {\n    fetch()\n  }\n}')
  assert.equal(facts.imports[0].spec, 'app.time.*')
  assert.deepEqual(symbol(facts, 'Clock.read').calls, [{ name: 'fetch', recv: '', line: 4 }])
})
