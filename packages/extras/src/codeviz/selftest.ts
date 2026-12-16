/**
 * extras/codeviz/selftest.ts
 *
 * `OpenDevv.extras.codeVizSelfTest()` (also run by selfTest()): parsing per language, graph metrics on the sample, and
 * the round-16f helpers (path, clusters, god files, cycle breaks, complexity, dead exports, impact, call trees, layer
 * rules, C4, lockfile facts, lcov overlay, CODEOWNERS, health) plus a 1,000-file analysis in budget.
 */
import { sampleProject, toFile } from '../files';
import { analyze } from './graph';
import { parseFile } from './parse';
import * as P from './plus';

export interface CheckResult { name: string; ok: boolean; detail: string }

export async function codeVizSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'CodeViz: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); } catch (e) { check(name, false, 'threw: ' + String((e && (e as Error).message) || e)); } };
  await safe('parse', () => {
    const cases: [string, string, (f: ReturnType<typeof parseFile>) => boolean][] = [
      ['a.ts', "import { b } from './b';\nexport function run() { if (b) return 1; return 0; }", (f) => f.imports.length === 1 && f.exports.includes('run')],
      ['pkg/a.py', 'from .b import thing\nimport os\ndef run():\n    return thing()', (f) => f.imports.length >= 1],
      ['src/main/java/a/A.java', 'package a;\nimport b.B;\npublic class A { void run() {} }', (f) => f.imports.length === 1 && f.classes.includes('A')],
      ['a.go', 'package a\nimport "example.com/x/b"\nfunc Run() {}', (f) => f.imports.length === 1],
      ['src/lib.rs', 'use crate::b::thing;\npub fn run() {}', (f) => f.imports.length >= 1],
      ['A.cs', 'using App.B;\nnamespace App { public class A {} }', (f) => f.imports.length >= 1],
    ];
    for (const [p, t, ok] of cases) { const f = parseFile(toFile(p, t)); check('parse ' + f.lang, ok(f), JSON.stringify({ i: f.imports.length, e: f.exports, c: f.classes })); }
  });
  await safe('metrics', () => {
    const a = analyze('sample', sampleProject().files);
    check('sample graph has edges and metrics', a.edges.length > 5 && a.metrics.size > 0 && a.metrics.size <= a.files.length, a.edges.length + ' edges');
    const order = P.readingOrder(a);
    check('reading order starts with an entry point', order.length > 3 && !!a.metrics.get(order[0])?.entry, order[0]);
    check('health score with reasons', P.health(a).score >= 0 && P.health(a).reasons.length > 0, JSON.stringify(P.health(a)));
    const target = a.edges[0].to;
    check('impact of a change', P.impactOf(a, target).includes(a.edges[0].from), target);
    check('call tree both ways', P.callTree(a, a.edges[0].from, 'callees', 2).length > 1 && P.callTree(a, target, 'callers', 2).length > 1, '');
    check('path between two files', P.pathBetween(a, a.edges[0].from, a.edges[0].to).length === 2, '');
    check('C4 diagram', /^C4Container/.test(P.c4(a, 'shop')) && /Container\(/.test(P.c4(a, 'shop')), '');
  });
  await safe('structure', () => {
    const files = [toFile('src/ui/App.tsx', "import { db } from '../db/conn';\nimport { x } from '../lib/x';\nexport const App = () => null;"), toFile('src/db/conn.ts', "import { y } from '../lib/y';\nexport const db = 1;\nexport const unused = 2;"), toFile('src/lib/x.ts', "import { y } from './y';\nexport const x = 1;"), toFile('src/lib/y.ts', "import { x } from './x';\nexport const y = 1;")];
    const a = analyze('t', files);
    check('cycle found with a break suggestion', a.cycles.length === 1 && /move/.test(P.cycleBreaks(a)[0].cut), JSON.stringify(a.cycles));
    check('layer rule violation (UI → Data)', P.violations(a, P.DEFAULT_RULES).some((v) => v.from === 'src/ui/App.tsx' && v.to === 'src/db/conn.ts'), JSON.stringify(P.violations(a, P.DEFAULT_RULES)));
    check('dead export', P.deadExports(a).some((d) => d.name === 'unused'), JSON.stringify(P.deadExports(a)));
    check('clusters', P.clusters(a).size >= 1, '');
    const fc = P.functionComplexity('function a(x) {\n  if (x) { return 1 } else if (x > 2) { return 2 }\n  for (const i of x) { if (i && x) {} }\n}\nfunction b() { return 1 }');
    check('cyclomatic complexity per function', fc[0].name === 'a' && fc[0].cc >= 5 && fc.find((f) => f.name === 'b')!.cc === 1, JSON.stringify(fc));
  });
  await safe('overlays', () => {
    const lf = P.lockfileFacts(JSON.stringify({ packages: { '': {}, 'node_modules/a': { version: '1.0.0', license: 'MIT' }, 'node_modules/b/node_modules/a': { version: '2.0.0', license: 'MIT' }, 'node_modules/c': { version: '1.0.0', license: 'GPL-3.0' } } }));
    check('lockfile licences and duplicates', lf.licences.get('MIT')!.length === 2 && lf.duplicates[0].name === 'a', JSON.stringify(lf.duplicates));
    check('lcov overlay', P.lcovCoverage('SF:src/a.ts\nLF:10\nLH:7\nend_of_record\n').get('src/a.ts') === 70, '');
    check('CODEOWNERS: last match wins', P.ownerOf('* @all\n/src/api/ @api-team\n*.md @docs', 'src/api/x.ts') === '@api-team' && P.ownerOf('* @all\n*.md @docs', 'README.md') === '@docs', '');
    check('god files on a star graph', P.godFiles(analyze('s', [toFile('hub.ts', 'export const h = 1;'), ...Array.from({ length: 8 }, (_, i) => toFile(`m${i}.ts`, "import { h } from './hub';\nexport const v = h;"))])).some((g) => g.path === 'hub.ts'), '');
  });
  await safe('scale', () => {
    const big = Array.from({ length: 1000 }, (_, i) => toFile(`pkg${i % 10}/f${i}.ts`, `import { v${(i + 1) % 1000} } from '../pkg${((i + 1) % 1000) % 10}/f${(i + 1) % 1000}';\nexport const v${i} = 1;\nexport function g${i}(x: number) { return x > 1 ? x : 0; }`));
    const t0 = performance.now();
    const a = analyze('big', big);
    P.health(a); P.clusters(a); P.deadExports(a);
    const ms = performance.now() - t0;
    check('1,000 files: analysis, health, clusters, dead exports under 3 s', ms < 3000, ms.toFixed(0) + ' ms');
  });
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
