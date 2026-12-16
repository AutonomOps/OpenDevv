import { exercise } from './assertions.mjs'
import { toFile } from '../../packages/extras/src/files'
import { analyze } from '../../packages/extras/src/codeviz/graph'
import { parseFile } from '../../packages/extras/src/codeviz/parse'
import * as viz from '../../packages/extras/src/codeviz/plus'

const app = 'src/ui/App.tsx'
const conn = 'src/db/conn.ts'
const driver = 'src/db/driver.ts'
const chain = [
  toFile(app, "import { db } from '../db/conn';\nexport const App = () => db();"),
  toFile(conn, "import { query } from './driver';\nexport function db(){ return query() }\nexport const unused = 1;"),
  toFile(driver, 'export function query(){ return 1 }'),
]
const loop = [
  toFile('x.ts', "import { y } from './y';\nexport const x = y;"),
  toFile('y.ts', "import { x } from './x';\nexport const y = x;"),
]
const star = [toFile('hub.ts', 'export const id = 1;'), ...Array.from({ length: 8 }, (_, i) =>
  toFile('part' + i + '.ts', "import { id } from './hub';\nexport const n = id;"))]
const lock = JSON.stringify({ packages: {
  'node_modules/parser': { version: '1.2.3', license: 'MIT' },
  'node_modules/tools/node_modules/parser': { version: '2.0.1', license: 'ISC' },
} })
const mixed = [
  toFile('app.ts', "import { x } from './lib'"),
  toFile('app.py', 'from .lib import x'),
  toFile('App.java', 'package app;\nimport lib.X;'),
  toFile('app.go', 'package app\nimport "example.org/lib"'),
  toFile('src/lib.rs', 'use crate::lib::x;'),
  toFile('App.cs', 'using App.Lib;'),
]
const graph = files => analyze('repository', files)
const callers = (files, depth) => viz.callTree(graph(files), driver, 'callers', depth)
const rules = files => viz.violations(graph(files), viz.DEFAULT_RULES)

export function run() {
  return exercise([
    ['Calls through the data layer', f => viz.callTree(graph(f), app, 'callees', 2),
      chain, [], [app, '  ' + conn, '    ' + driver], [app]],
    ['Reverse call traversal', f => callers(f, 2).map(s => s.trim()), chain, [], [driver, conn, app], [driver]],
    ['Depth stops at direct imports', f => [callers(f, 1).length, callers(f, 2).length], chain, [], [2, 3], [1, 1]],
    ['Path across two imports', f => viz.pathBetween(graph(f), app, driver), chain, [chain[0], chain[2]], [app, conn, driver], []],
    ['Import cycle and cut', f => viz.cycleBreaks(graph(f)).map(c => [c.cycle.slice().sort(), c.cut.includes('move')]),
      loop, [loop[0]], [[['x.ts', 'y.ts'], true]], []],
    ['Inherited impact across layers', f => viz.impactOf(graph(f), driver), chain, [chain[0]], [conn, app], []],
    ['File reading sequence', f => viz.readingOrder(graph(f)), chain, [], [app, conn, driver], []],
    ['Dependency community members', f => [...viz.clusters(graph(f)).values()].flat().sort(),
      chain, [], [conn, driver, app], []],
    ['Shared dependency fan-in', f => viz.godFiles(graph(f)).map(g => g.path), star, [star[0]], ['hub.ts'], []],
    ['Architecture boundary', f => rules(f).map(v => [v.from, v.to, v.rule]),
      chain, chain.slice(1), [[app, conn, 'UI must not import Data']], []],
    ['Layer relationship export', f => viz.c4(graph(f), 'service').includes('Rel(ui, data, "1 imports")'), chain, [], true, false],
    ['Unused symbol location', f => viz.deadExports(graph(f)), chain, [], [{ path: conn, name: 'unused' }], []],
    ['Branch complexity', text => viz.functionComplexity(text).map(x => [x.name, x.cc]),
      'function decode(x) {\n  if (x) return 1;\n  return 0;\n}', '', [['decode', 2]], []],
    ['Dependency audit', text => viz.lockfileFacts(text).duplicates.map(d => [d.name, d.versions.slice().sort()]),
      lock, '{', [['parser', ['1.2.3', '2.0.1']]], []],
    ['Package licenses', text => [...viz.lockfileFacts(text).licences], lock, '', [['MIT', ['parser']], ['ISC', ['parser']]], []],
    ['Known package size', pkg => viz.sizeOf(pkg), 'react', 'undocumented-package', 7, null],
    ['Source owner precedence', text => viz.ownerOf(text, driver), '* @all\n/src/db/ @data', '', '@data', ''],
    ['Coverage by source', text => [...viz.lcovCoverage(text)], 'SF:' + app + '\nLF:10\nLH:7\nend_of_record\n', '', [[app, 70]], []],
    ['Health score and reasons', f => viz.health(graph(f)), loop, [],
      { score: 77, reasons: ['1 import cycle', 'no test files'] }, { score: 85, reasons: ['no test files'] }],
    ['Imports across six languages', files => files.map(f => parseFile(f).imports.length),
      mixed, mixed.map(f => toFile(f.path, '')), [1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0]],
  ])
}
