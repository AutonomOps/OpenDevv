import assert from 'node:assert/strict'
import test from 'node:test'
import { CodeGraph } from '../packages/graph/src/indexer'
import { INDEXABLE, langOf, LOCKFILE, parseFile } from '../packages/graph/src/parse'
import type { FileFacts, Lang } from '../packages/graph/src/types'
import { setKvBackend } from '../packages/workspaces/src/kv'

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

// The reproduction from issue #3: Python runs the call in the f-string but not the one in the plain string.
const FSTRING_DEMO = [
  'def retrieve():',
  '    return "Machine Learning"',
  '',
  'def normal_call():',
  '    return retrieve()',
  '',
  'def fstring_call():',
  '    return f"Result: {retrieve()}"',
  '',
  'def ordinary_string():',
  '    return "Result: {retrieve()}"',
  '',
  'print(normal_call())',
  'print(fstring_call())',
  'print(ordinary_string())',
].join('\n')

test('Python calls inside f-string fields are calls, and the same text in a plain string is not', () => {
  const facts = parseFile('fstring_demo.py', FSTRING_DEMO)
  assert.deepEqual(symbol(facts, 'normal_call').calls, [{ name: 'retrieve', recv: '', line: 5 }])
  assert.deepEqual(symbol(facts, 'fstring_call').calls, [{ name: 'retrieve', recv: '', line: 8 }])
  assert.deepEqual(symbol(facts, 'ordinary_string').calls, [])
})

test('the code graph lists the f-string caller among the callers of a Python function', async t => {
  const files: Record<string, string> = { 'fstring_demo.py': FSTRING_DEMO }
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  }
  const cache = new Map<string, unknown>()
  setKvBackend({
    async get(key) { return cache.get(key) },
    async set(key, value) { cache.set(key, structuredClone(value)) },
  })
  t.after(() => setKvBackend(null))
  await graph.index(ws)
  const callers = graph.incoming('fstring_demo.py#retrieve', ['CALLS']).map(edge => edge.from).sort()
  assert.deepEqual(callers, ['fstring_demo.py#fstring_call', 'fstring_demo.py#normal_call'])
})

// Issue #7: two distinct helpers can share a name without sharing callers.
test('Python calls resolve to the nearest enclosing function scope', async t => {
  const files: Record<string, string> = {
    'nested_demo.py': [
      'def greet(name):',
      '    def clean(text):',
      '        return text.strip().title()',
      '',
      '    return "Hello, " + clean(name)',
      '',
      '',
      'def make_tag(name):',
      '    def clean(text):',
      '        return text.strip().lower()',
      '',
      '    return "#" + clean(name)',
    ].join('\n'),
    'shadow.py': [
      'def clean(text): return text',
      'def outer():',
      '    def clean(text): return text.strip()',
      '    def inner(text): return clean(text)',
      '    return inner(" hi ")',
      'def outside(text): return clean(text)',
    ].join('\n'),
  }
  const graph = new CodeGraph('nested', 'Nested', 'local')
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  await graph.index({
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  })
  const targets = (id: string) => graph.outgoing(id, ['CALLS']).map(edge => {
    const node = graph.node(edge.to)!
    return [node.file, node.line]
  })
  assert.deepEqual(targets('nested_demo.py#greet'), [['nested_demo.py', 2]])
  assert.deepEqual(targets('nested_demo.py#make_tag'), [['nested_demo.py', 9]])
  assert.deepEqual(targets('shadow.py#inner'), [['shadow.py', 3]])
  assert.deepEqual(targets('shadow.py#outside'), [['shadow.py', 1]])
})

test('Python replacement fields keep their code through prefixes, nesting, format specs and escapes', () => {
  const source = String.raw`def edges(rows, width):
    a = F"{len(rows)!r:>{pad(width)}}"
    b = rf"\d+{escape(rows)}"
    c = f"{{literal()}} {', '.join(names(rows))}"
    d = f"\N{BULLET} {bullet()} # {hashed()}"
    e = f'''
{header(rows)}
    '''
    g = t"{template()}"
    h = b"{not_called()}", u"{nor_this()}", 1 if"{nope()}" else 2
    i = f"{f'{inner()}'}"
    return finish()
def after():
    return later()`
  const facts = parseFile('edges.py', source)
  const edges = symbol(facts, 'edges')
  const calls = edges.calls.map(call => call.recv + '.' + call.name + '@' + call.line)
  assert.deepEqual(calls, ['.len@2', '.pad@2', '.escape@3', '?.join@4', '.names@4', '.bullet@5', '.hashed@5', '.header@7', '.template@9', '.inner@11', '.finish@12'])
  // A field at column 0 inside a triple-quoted string does not end the function early.
  assert.deepEqual([edges.line, edges.end], [1, 12])
  assert.deepEqual(symbol(facts, 'after').calls, [{ name: 'later', recv: '', line: 14 }])
  assert.deepEqual(facts.fileCalls, [])
})

test('Python f-string fields stay separate, and broken or deep ones never cost the calls after them', () => {
  // Two fields side by side are not one call: `{a}{(b)}` does not call a.
  const adjacent = parseFile('adjacent.py', 'def show(a, b, done, total):\n    return f"{a}{(b)} {a!r}{(b)} {done:{(total)}}"')
  assert.deepEqual(symbol(adjacent, 'show').calls, [])
  // A half-typed field ends at its line, and the functions after it keep their calls.
  const typing = parseFile('typing.py', 'def a():\n    x = f"{name\n    return 1\ndef b():\n    return helper()\ndef c():\n    d = {"k": 1}\n    return other()')
  assert.deepEqual(['b', 'c'].map(name => symbol(typing, name).calls.map(call => call.name)), [['helper'], ['other']])
  // Nesting deeper than CPython allows is blanked instead of overflowing the stack.
  const deep = parseFile('deep.py', 'def deep():\n    return ' + 'f"{'.repeat(5000) + '\ndef later():\n    return done()')
  assert.deepEqual(symbol(deep, 'later').calls, [{ name: 'done', recv: '', line: 4 }])
})

test('Python functions and classes continue past strings and brackets that close at the start of a line', () => {
  const facts = parseFile('report.py', `def report(db):
    sql = """
SELECT * FROM invoices
"""
    rows = db.run(
        sql,
)
    total = rows.count() + \\
rows.extra()
    return save(total)
class Store:
    """Keeps rows.
"""
    def read(self):
        return load()
    def write(self): return dump({
        'a': 1,
}, tail())
start()`)
  const calls = (name: string) => symbol(facts, name).calls.map(call => call.name + '@' + call.line)
  assert.deepEqual([symbol(facts, 'report').line, symbol(facts, 'report').end], [1, 10])
  assert.deepEqual(calls('report'), ['run@5', 'count@8', 'extra@9', 'save@10'])
  // The methods after the docstring stay in the class, and a one-line method keeps the rest of its statement.
  assert.deepEqual([symbol(facts, 'Store').line, symbol(facts, 'Store').end], [11, 18])
  assert.deepEqual([symbol(facts, 'Store.read').kind, calls('Store.read')], ['Method', ['load@15']])
  assert.deepEqual([symbol(facts, 'Store.write').end, calls('Store.write')], [18, ['dump@16', 'tail@18']])
  assert.deepEqual(facts.fileCalls.map(call => call.name), ['start'])
})

test('half-typed Python brackets and line continuations do not reach into the next function', () => {
  for (const line of ['x = load(', 'x = {"k": [1,', 'x = load([1)', 'x = 1 + \\']) {
    const facts = parseFile('typing.py', `def a():\n    ${line}\ndef b():\n    return helper(1)\nmain()`)
    assert.deepEqual([symbol(facts, 'a').end, symbol(facts, 'b').line, symbol(facts, 'b').end], [2, 3, 4], line)
    assert.deepEqual(symbol(facts, 'b').calls, [{ name: 'helper', recv: '', line: 4 }], line)
    assert.deepEqual(facts.fileCalls.map(call => call.name), ['main'], line)
  }
})

test('Kotlin abstract declarations do not absorb the next method body', () => {
  const facts = parseFile('api.kt', 'interface Api {\n  fun fetch(): Int\n  fun count(): Int { return load() }\n}')
  assert.deepEqual(symbol(facts, 'Api.count').calls, [{ name: 'load', recv: '', line: 3 }])
  assert.deepEqual(symbol(facts, 'Api').calls, [])
})

test('Kotlin calls inside string templates are calls, and the text around them is not', () => {
  const facts = parseFile('report.kt', [
    'class Report(val title: String = "none ${fallback()}") {',
    '  fun line(): String {',
    '    return "a ${first()} text() $name(x) \\${escaped()} ${rows["k"].map { pick(it) }} ${if (ok) "{" else "${nested()}"}"',
    '  }',
    '  fun sql() = """',
    '    SELECT { count(id) "quoted()" \\${table()}',
    '    WHERE ${filter("}")} """".also { log() }',
    '  fun price() = $$"cost ${plain()} $$${amount()}"',
    '  fun last() { done() }',
    '}',
    'fun outside() = render("}")',
  ].join('\n'))
  const calls = (name: string) => symbol(facts, name).calls.map(call => call.name + '@' + call.line)
  assert.deepEqual(calls('Report.line'), ['first@3', 'pick@3', 'nested@3'])
  // A raw string has no escapes, so the backslash is text and the template after it still runs.
  assert.deepEqual([calls('Report.sql'), symbol(facts, 'Report.sql').end], [['table@6', 'filter@7', 'log@7'], 7])
  // In a string that starts with $$, one dollar is text and two open a template.
  assert.deepEqual(calls('Report.price'), ['amount@8'])
  assert.deepEqual(calls('Report.last'), ['done@9'])
  assert.deepEqual([symbol(facts, 'Report').line, symbol(facts, 'Report').end], [1, 10])
  assert.deepEqual(calls('outside'), ['render@11'])
  assert.deepEqual(facts.fileCalls.map(call => call.name), ['fallback'])
})

test('a half-typed Kotlin template leaves the functions after it in place', () => {
  for (const line of ['val x = "a ${load(', 'val x = "a ${load("', 'val x = "a ${', 'val x = "a']) {
    const facts = parseFile('typing.kt', `fun a() {\n  ${line}\n}\nfun b() { helper() }\nfun c() { other() }`)
    assert.deepEqual(['a', 'b', 'c'].map(name => symbol(facts, name).end), [3, 4, 5], line)
    assert.deepEqual(['b', 'c'].map(name => symbol(facts, name).calls.map(call => call.name)), [['helper'], ['other']], line)
  }
  // Open templates are kept on a list, so deep nesting cannot overflow the stack.
  const deep = parseFile('deep.kt', 'fun deep() = ' + '"${'.repeat(20000) + '\nfun later() { done() }')
  assert.deepEqual(symbol(deep, 'later').calls.map(call => call.name), ['done'])
})

test('Kotlin companion object functions belong to the class around them', () => {
  const facts = parseFile('order.kt', [
    'class Order(val id: Int) {',
    '  fun pay() { charge() }',
    '  companion object {',
    '    private val cache = open()',
    '    @JvmStatic fun create(): Order { return build() }',
    '    private fun build() = Order(next())',
    '  }',
    '  class Line {',
    '    companion object : Maker<Line>({ setup() }),',
    '      Closeable {',
    '      fun blank() { fill() }',
    '    }',
    '  }',
    '}',
    'enum class Color(val code: Int) {',
    '  RED(1);',
    '  companion object {',
    '    fun of(code: Int) = find(code)',
    '  }',
    '}',
    'class Cart {',
    '  companion object Factory {',
    '    fun make() { stock() }',
    '  }',
    '}',
  ].join('\n'))
  assert.deepEqual(facts.symbols.map(s => s.name).sort(), [
    'Cart', 'Color', 'Color.of', 'Factory', 'Factory.make', 'Order', 'Order.build', 'Order.create', 'Order.pay', 'Line', 'Line.blank',
  ].sort())
  const member = (name: string) => { const s = symbol(facts, name); return [s.owner, s.line, s.end, s.exported, s.calls.map(call => call.name)] }
  assert.deepEqual(member('Order.create'), ['Order', 5, 5, true, ['build']])
  assert.deepEqual(member('Order.build'), ['Order', 6, 6, false, ['Order', 'next']])
  assert.deepEqual(member('Line.blank'), ['Line', 11, 11, true, ['fill']])
  assert.deepEqual(member('Color.of'), ['Color', 18, 18, true, ['find']])
  // Code of the companion outside its functions stays with the class.
  assert.deepEqual(symbol(facts, 'Order').calls.map(call => call.name), ['open'])
})

test('a Kotlin companion object without a body does not take the next declaration', () => {
  for (const header of ['companion object', 'companion object : Marker', 'companion object : Base({ a() })']) {
    const facts = parseFile('bare.kt', `class Job {\n  ${header}\n\n  override fun run() {\n    work()\n  }\n}\nclass Next {\n  fun start() { step() }\n}`)
    assert.deepEqual(facts.symbols.map(s => s.name).sort(), ['Job', 'Job.run', 'Next', 'Next.start'], header)
    assert.deepEqual(symbol(facts, 'Job.run').calls.map(call => call.name), ['work'], header)
  }
  // A companion that is still being typed adds nothing and leaves the class before it alone.
  for (const header of ['companion object {', 'companion object : Base(', 'companion object :'])
    assert.deepEqual(symbol(parseFile('typing.kt', `class Done {\n  fun start() { step() }\n}\nclass Open {\n  ${header}`), 'Done.start').calls.map(call => call.name), ['step'], header)
})

test('the code graph links a call on a Kotlin class to its companion function in another file', async t => {
  const files: Record<string, string> = {
    'shop/Order.kt': 'package shop\n\nclass Order {\n  companion object {\n    fun create() = Order()\n  }\n}\n\nclass Basket {\n  companion object {\n    fun create() = Basket()\n  }\n}\n',
    'app/Main.kt': 'package app\n\nimport shop.Order\n\nfun main() {\n  Order.create()\n}\n',
  }
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  }
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  await graph.index(ws)
  assert.deepEqual(graph.incoming('shop/Order.kt#Order.create', ['CALLS']).map(edge => edge.from), ['app/Main.kt#main'])
  assert.deepEqual(graph.incoming('shop/Order.kt#Basket.create', ['CALLS']), [])
  assert.equal(graph.nodes.get('shop/Order.kt#Order.create')?.owner, 'shop/Order.kt#Order')
})

test('Kotlin expression bodies run to the end of the expression', () => {
  // Each body follows "fun first() =". The number is the line it ends on, and the names are its calls.
  const bodies: [body: string, end: number, calls: string[]][] = [
    [' one()', 1, ['one']],
    ['\n  one() + two()', 2, ['one', 'two']],
    ['\n\n  // a note\n  one()', 4, ['one']],
    [' run {\n  one()\n}', 3, ['one']],
    [' rows\n  .map { one(it) }\n\n  // a note\n  .also { two(it) }', 5, ['one', 'two']],
    [' one() +\n  two()', 2, ['one', 'two']],
    [' one()\n  ?: two()', 2, ['one', 'two']],
    [' one() to\n  two()', 2, ['one', 'two']],
    [' if (ready)\n    one()\n  else\n    two()', 4, ['one', 'two']],
    [' when (kind)\n  {\n    1 -> one()\n  }', 4, ['one']],
    [' try { one() }\n  catch (e: Error) { two() }', 2, ['one', 'two']],
    [' object : Rows,\n    Closeable {\n    val size = one()\n  }', 4, ['one']],
    ['\n  @Suppress("X")\n  one()', 3, ['one']],
    [' """\n  text {\n""".also {\n  one()\n}', 5, ['one']],
    [' "text"', 1, []],
    [' count++', 1, []],
    [' rows as List<String>', 1, []],
    [' if (ready) wait else step', 1, []],
  ]
  for (const [body, end, calls] of bodies)
    for (const [before, after] of [['', ''], ['class Shop {\n', '\n}']]) {
      const facts = parseFile('shop.kt', `${before}fun first() =${body}\n\n@Test fun second() = three()\nval third = four()${after}`)
      const owner = before ? 'Shop.' : ''
      const first = symbol(facts, owner + 'first')
      assert.equal(first.end, end + (before ? 1 : 0), body)
      assert.deepEqual(first.calls.map(call => call.name).filter(name => name !== 'Suppress'), calls, body)
      assert.deepEqual(symbol(facts, owner + 'second').calls.map(call => call.name), ['three'], body)
    }
})

test('a half-typed Kotlin expression body does not absorb the next function', () => {
  for (const body of ['', ' one(', ' run {', ' one() +', ' if (ready)', ' one() ?:']) {
    const facts = parseFile('typing.kt', `fun first() =${body}\n\nprivate fun second() = two()\nfun third() { three() }`)
    assert.deepEqual(['first', 'second', 'third'].map(name => symbol(facts, name).end), [1, 3, 4], body)
    assert.deepEqual(['second', 'third'].map(name => symbol(facts, name).calls.map(call => call.name)), [['two'], ['three']], body)
  }
})

test('Kotlin function headers are read in every form', () => {
  const headers: [header: string, name: string][] = [
    ['fun plain()', 'plain'],
    ['fun String.ext()', 'ext'],
    ['fun <T> of(value: T)', 'of'],
    ['fun<T> tight(value: T)', 'tight'],
    ['fun List<Order>.total()', 'total'],
    ['fun Map<String, List<Int?>>.deep()', 'deep'],
    ['fun String?.orBlank()', 'orBlank'],
    ['fun <T : Comparable<T>, R> Flow<T>.sorted(by: (T) -> R)', 'sorted'],
    ['fun <T> Flow<T & Any>.present()', 'present'],
    ['fun <A : (Int) -> Unit> A.bound()', 'bound'],
    ['fun (() -> Unit).later()', 'later'],
    ['fun (suspend (Int) -> Unit)?.maybe()', 'maybe'],
    ['fun Map.Entry<Int, Long>.score()', 'score'],
    ['public actual fun now()', 'now'],
    ['actual override suspend fun send()', 'send'],
    ['@Test(timeout = 5) private inline fun <reified T> make()', 'make'],
    ['@field:Rule fun rule()', 'rule'],
    ['fun await()', 'await'],
    ['fun `returns an empty list`()', 'returns an empty list'],
    ["fun `doesn't { break } on class Foo (or \"text\")`()", "doesn't { break } on class Foo (or \"text\")"],
    ['fun `rejects a.b#c`()', 'rejects a_b_c'],
    ['fun Flow<Int>.`throw`()', 'throw'],
    ['fun <T> wrapped(\n  value: T,\n): Map<\n  String,\n  T,\n> where T : Any', 'wrapped'],
  ]
  for (const [header, name] of headers)
    for (const body of [' { work() }', ' = work()', '\n    = work()'])
      for (const [before, after, owner] of [['', '', ''], ['class Shop {\n', '\n}', 'Shop.']]) {
        const facts = parseFile('shop.kt', `${before}${header}${body}\nfun next() { other() }${after}`)
        const names = facts.symbols.filter(s => s.kind !== 'Class').map(s => s.name)
        assert.deepEqual(names, [owner + name, owner + 'next'], header + body)
        assert.deepEqual(symbol(facts, owner + name).calls.map(call => call.name), ['work'], header + body)
        assert.deepEqual(symbol(facts, owner + 'next').calls.map(call => call.name), ['other'], header + body)
        const outside = [...facts.fileCalls, ...facts.symbols.filter(s => s.kind === 'Class').flatMap(s => s.calls)]
        assert.deepEqual(outside.filter(call => call.name !== 'Test'), [], header + body)
      }
})

test('a Kotlin function without a body takes nothing from the code after it', () => {
  for (const header of ['expect fun now(): Long', 'external fun <T> js(code: T): T', 'fun List<Int>.sum(): Int', 'expect fun <T> T.id(): T where T : Any'])
    for (const [next, name] of [['class Clock {\n  val start = tick()\n}', 'Clock'], ['@Suppress("X")\nobject Clock {\n  val start = tick()\n}', 'Clock']]) {
      const facts = parseFile('clock.kt', `${header}\n\n${next}`)
      assert.deepEqual(facts.symbols.map(s => s.name), [name], header)
      assert.deepEqual(symbol(facts, name).calls.map(call => call.name), ['tick'], header)
      assert.deepEqual(facts.fileCalls.filter(call => call.name !== 'Suppress'), [], header)
    }
  // Anything else that starts with fun, or is still being typed, is not a function either.
  for (const source of ['fun interface Row {\n  fun read(): Int\n}', 'fun', 'fun <T', 'fun List<', 'fun `half a name', 'fun (', 'val f = fun(x: Int): Int { return x }'])
    assert.deepEqual(parseFile('typing.kt', source).symbols.filter(s => /Method|Function/.test(s.kind)), [], source)
})

test('a call that ends a Kotlin expression body closes it, whatever the call is named', () => {
  const next = '@Deprecated(\n  message = "old",\n  replaceWith = ReplaceWith("this")\n)\nfun next() { other() }'
  for (const last of ['rows.catch(handler)', 'rows.`when`(handler)', 'rows.to', 'rows.step']) {
    const facts = parseFile('flow.kt', `fun first() =\n  ${last}\n\n${next}`)
    assert.deepEqual([symbol(facts, 'first').end, symbol(facts, 'next').calls.map(call => call.name)], [2, ['other']], last)
  }
})

test('platform and extension versions of a Kotlin function leave its callers linked', async t => {
  const actual = (name: string) => `actual fun ${name}(url: String) = ${name}(url, 1)\n`
  const files: Record<string, string> = {
    'common/Client.kt': 'fun connect(url: String, retries: Int) { open(url) }\nexpect fun connect(url: String): Unit\n',
    ...Object.fromEntries(['jvm', 'js', 'ios', 'linux'].map(platform => [platform + '/Client.kt', actual('connect')])),
    'common/Jobs.kt': 'fun joinAll(vararg jobs: Job) { wait(jobs) }\nfun List<Job>.joinAll() { wait(this) }\n',
    'app/Main.kt': 'fun main() {\n  connect("a", 2)\n  joinAll(one, two)\n}\n',
  }
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  }
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  await graph.index(ws)
  const calls = graph.outgoing('app/Main.kt#main', ['CALLS']).map(edge => [edge.to, edge.confidence])
  assert.deepEqual(calls, [['common/Client.kt#connect', 0.6], ['common/Jobs.kt#joinAll', 0.6]])
  // Each platform version is listed, and its call goes to the shared function, not to itself.
  for (const platform of ['jvm', 'js', 'ios', 'linux'])
    assert.deepEqual(graph.outgoing(platform + '/Client.kt#connect', ['CALLS']).map(edge => edge.to), ['common/Client.kt#connect'])
})

test('a call without a receiver leads to the method of its own class', async t => {
  const files: Record<string, string> = {
    'java/Shop.java': 'class Shop extends Store {\n  int total = count();\n  void open() { check(); greet(); new Order(); }\n  void check() { }\n  int count() { return 1; }\n  void Order() { }\n}\n',
    'java/Store.java': 'class Store {\n  void greet() { }\n}\n',
    'java/Order.java': 'class Order {\n  void pay() { }\n}\n',
    'kt/Cart.kt': 'class Cart : Basket() {\n  val total = count()\n  fun open() { check(); greet() }\n  fun check() { }\n  fun count() = 1\n}\n',
    'kt/Basket.kt': 'open class Basket {\n  fun greet() { }\n}\n',
    // A function outside the class does not win over the method.
    'kt/checks.kt': 'fun check() { }\nfun greet() { }\n',
    'cs/Desk.cs': 'class Desk : Table {\n  int total = Count();\n  void Open() { Check(); Greet(); }\n  void Check() { }\n  static int Count() { return 1; }\n}\n',
    'cs/Table.cs': 'class Table {\n  protected void Greet() { }\n}\n',
    'scala/Till.scala': 'class Till extends Drawer {\n  val total = count()\n  def open() { check(); greet() }\n  def check() { }\n  def count() = 1\n}\n',
    'scala/Drawer.scala': 'class Drawer {\n  def greet() { }\n}\n',
  }
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  }
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  await graph.index(ws)
  const calls = (id: string) => graph.outgoing(id, ['CALLS']).map(edge => edge.to + ' ' + edge.confidence)
  assert.deepEqual(calls('java/Shop.java#Shop.open'), ['java/Shop.java#Shop.check 0.9', 'java/Store.java#Store.greet 0.8', 'java/Order.java#Order 0.6'])
  assert.deepEqual(calls('kt/Cart.kt#Cart.open'), ['kt/Cart.kt#Cart.check 0.9', 'kt/Basket.kt#Basket.greet 0.8'])
  assert.deepEqual(calls('cs/Desk.cs#Desk.Open'), ['cs/Desk.cs#Desk.Check 0.9', 'cs/Table.cs#Table.Greet 0.8'])
  assert.deepEqual(calls('scala/Till.scala#Till.open'), ['scala/Till.scala#Till.check 0.9', 'scala/Drawer.scala#Drawer.greet 0.8'])
  // The first value of a field is worked out by the class itself.
  for (const [owner, count] of [['java/Shop.java#Shop', 'count'], ['kt/Cart.kt#Cart', 'count'], ['cs/Desk.cs#Desk', 'Count'], ['scala/Till.scala#Till', 'count']])
    assert.deepEqual(calls(owner), [`${owner}.${count} 0.9`])
})

test('a Kotlin method named like a function outside its class still leads to that function', async t => {
  const files: Record<string, string> = {
    'lib/headers.kt': 'package lib\n\nfun addHeader(rows: Rows, name: String) { rows.put(name) }\nfun parse(text: String) { read(text) }\n',
    // Its own name, with other arguments, is the function next to the class.
    'app/Reply.kt': 'package app\n\nclass Reply {\n  fun send(name: String) = send(rows, name)\n}\n\nfun send(rows: Rows, name: String) { rows.write(name) }\n',
    // An imported name is the import, for the method of that name and for the others.
    'app/Response.kt': 'package app\n\nimport lib.addHeader\nimport lib.parse\n\nclass Response {\n  fun addHeader(name: String) = addHeader(rows, name)\n  fun load() = parse("a")\n  fun parse() = load()\n}\n',
  }
  const graph = new CodeGraph('session', 'Session', 'local')
  const ws = {
    id: graph.repoId, name: graph.repoName, kind: graph.kind,
    list: () => Object.entries(files).map(([path, text]) => ({ path, size: text.length })),
    has: (path: string) => Object.hasOwn(files, path),
    async read(path: string) { return files[path] },
  }
  setKvBackend({ async get() { return undefined }, async set() {} })
  t.after(() => setKvBackend(null))
  await graph.index(ws)
  const calls = (id: string) => graph.outgoing(id, ['CALLS']).map(edge => edge.to)
  assert.deepEqual(calls('app/Reply.kt#Reply.send'), ['app/Reply.kt#send'])
  assert.deepEqual(calls('app/Response.kt#Response.addHeader'), ['lib/headers.kt#addHeader'])
  assert.deepEqual(calls('app/Response.kt#Response.load'), ['lib/headers.kt#parse'])
  assert.deepEqual(calls('app/Response.kt#Response.parse'), ['app/Response.kt#Response.load'])
})

test('Scala block expressions retain multiline call locations and wildcard imports', () => {
  const facts = parseFile('clock.scala', 'import app.time._\nobject Clock {\n  def read(): Time = {\n    fetch()\n  }\n}')
  assert.equal(facts.imports[0].spec, 'app.time.*')
  assert.deepEqual(symbol(facts, 'Clock.read').calls, [{ name: 'fetch', recv: '', line: 4 }])
})
