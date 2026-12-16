/**
 * extras/testpilot/selftest.ts
 *
 * `OpenDevv.extras.testPilotSelfTest()` (also run by selfTest()): stack detection, gap analysis on the sample project,
 * six coverage formats, the output parser, and the round-16f helpers (flaky patterns, smells, imports, merge into an
 * existing file, JUnit XML, the worker test runner, monorepo packages, the repo's test style, badges, CI), plus the
 * speed of analysing 2,000 files.
 */
import { sampleProject, toFile } from '../files';
import { detectStack } from './detect';
import { analyzeProject } from './gaps';
import { parseCoverage } from './coverage';
import { parseOutput } from './output';
import { badImports, badgeSvg, ciSnippet, flaky, learnStyle, mergeInto, monorepoPackages, mutationEstimate, parseJUnit, runJsTests, smells, testNames } from './plus';

export interface CheckResult { name: string; ok: boolean; detail: string }

export async function testPilotSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'TestPilot: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); } catch (e) { check(name, false, 'threw: ' + String((e && (e as Error).message) || e)); } };
  const sample = sampleProject();
  await safe('detect', () => {
    const s = detectStack(sample.files);
    check('sample stack is TypeScript with a JS runner', s.language.length > 0 && ['vitest', 'jest', 'mocha', 'node'].includes(s.framework), JSON.stringify({ l: s.language, f: s.framework }));
    const py = detectStack([toFile('pyproject.toml', '[tool.pytest.ini_options]'), toFile('app/main.py', 'def f():\n  return 1'), toFile('tests/test_main.py', 'def test_f(): assert True')]);
    check('Python project → pytest', py.framework === 'pytest', py.framework);
    const go = detectStack([toFile('go.mod', 'module x'), toFile('a.go', 'package a\nfunc F() int { return 1 }')]);
    check('Go project → go test', go.framework === 'go', go.framework);
  });
  await safe('gaps', () => {
    const a = analyzeProject(sample.files, null);
    const units = a.files.reduce((n, f) => n + f.units.length, 0);
    check('sample analysis finds units, modules and tests', units > 10 && a.modules.length > 1 && a.tests.length > 0, `${units} units, ${a.modules.length} modules, ${a.tests.length} tests`);
    check('every unit has a priority level', a.files.every((f) => f.units.every((u) => ['high', 'medium', 'low'].includes(u.level))), '');
    const big = Array.from({ length: 2000 }, (_, i) => toFile(`pkg${i % 20}/src/m${i}.ts`, `export function f${i}(a: number) {\n  if (a > 1) return a * 2;\n  return a;\n}\n`));
    const t0 = performance.now();
    analyzeProject(big, null);
    const ms = performance.now() - t0;
    check('2,000 files analysed in under 2 s (no worker needed)', ms < 2000, `${ms.toFixed(0)} ms`);
  });
  await safe('coverage', () => {
    const paths = ['src/a.ts', 'src/b.ts'];
    const cases: [string, string, string][] = [
      ['lcov.info', 'TN:\nSF:src/a.ts\nFN:1,f\nFNDA:1,f\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nend_of_record\n', 'lcov'],
      ['coverage-final.json', JSON.stringify({ 'src/a.ts': { path: 'src/a.ts', statementMap: { 0: { start: { line: 1 } }, 1: { start: { line: 2 } } }, s: { 0: 1, 1: 0 }, fnMap: {}, f: {} } }), 'istanbul'],
      ['coverage-summary.json', JSON.stringify({ total: { lines: { pct: 50 } }, 'src/a.ts': { lines: { pct: 50 } } }), 'summary'],
      ['cobertura.xml', '<?xml version="1.0"?><coverage line-rate="0.5"><packages><package name="src"><classes><class name="a" filename="src/a.ts" line-rate="0.5"><lines><line number="1" hits="1"/><line number="2" hits="0"/></lines></class></classes></package></packages></coverage>', 'cobertura'],
      ['jacoco.xml', '<?xml version="1.0"?><report name="x"><package name="src"><sourcefile name="a.ts"><line nr="1" mi="0" ci="2"/><line nr="2" mi="2" ci="0"/><counter type="LINE" missed="1" covered="1"/></sourcefile></package></report>', 'jacoco'],
      ['cover.out', 'mode: set\nsrc/a.ts:1.1,2.2 1 1\nsrc/a.ts:3.1,4.2 1 0\n', 'go'],
    ];
    for (const [name, text, fmt] of cases) {
      try { const r = parseCoverage(name, text, paths); check(`coverage format ${fmt}`, r.format === fmt && r.files.size >= 1, `${r.format} ${r.files.size}`); }
      catch (e) { check(`coverage format ${fmt}`, false, String((e as Error).message || e)); }
    }
    let threw = false;
    try { parseCoverage('x.txt', 'hello', paths); } catch { threw = true; }
    check('unknown coverage format is refused', threw, '');
  });
  await safe('output', () => {
    const r = parseOutput('## Plan\n- add > adds\n\n### FILE: tests/a.test.ts · unit\n```ts\nimport { add } from "../src/a";\nit("adds", () => { expect(add(1, 2)).toBe(3); });\n```\n', true);
    check('output parser: one file with its specialist', r.files.length === 1 && r.files[0].path === 'tests/a.test.ts' && r.files[0].agent === 'unit' && r.files[0].done, JSON.stringify(r.files.map((f) => f.path)));
    const cut = parseOutput('### FILE: tests/b.test.ts\n```ts\nit("x", () => {', false);
    check('a cut-off file is not done', cut.files.length === 1 && !cut.files[0].done, '');
  });
  await safe('checks', async () => {
    check('flaky patterns', flaky('it("x", async () => { setTimeout(f, 10); const d = Date.now(); Math.random(); await fetch("/a"); })').length === 4, '');
    check('test smells', smells('it("a", () => { console.log(1) });\nit.only("b", () => { expect(true).toBe(true) })').length >= 3, JSON.stringify(smells('it("a", () => { console.log(1) });\nit.only("b", () => { expect(true).toBe(true) })')));
    const imp = badImports({ path: 'tests/a.test.ts', agent: '', fence: 'ts', code: 'import { a } from "../src/a";\nimport { z } from "../src/zz";', done: true }, new Set(['src/a.ts']));
    check('imports checked against project paths', imp.join() === '../src/zz', imp.join());
    check('test names', testNames('describe("cart", () => { it("adds", () => {}); test(\'removes\', () => {}) })').join('|') === 'cart|adds|removes', '');
    const merged = mergeInto('import { a } from "./a";\n\ntest("old", () => {});\n', 'import { a } from "./a";\nimport { b } from "./b";\n\ntest("new", () => {});');
    check('merge into an existing file keeps both and dedupes imports', (merged.match(/from "\.\/a"/g) || []).length === 1 && merged.includes('from "./b"') && merged.includes('"old"') && merged.includes('"new"'), merged);
    const mut = mutationEstimate('add(1,2); expect(add(1,2)).toBe(3); expect(add(0,0)).toBe(0);', [{ id: 'a#add', file: 'a', name: 'add', kind: 'function', line: 1, branches: 1, effects: [], tested: false, evidence: '', priority: 1, level: 'high', reasons: [], effort: 1 }]);
    check('mutation estimate', mut.pct === 100, JSON.stringify(mut));
    const ju = parseJUnit('<testsuites><testsuite name="s"><testcase classname="Cart" name="adds" time="0.012"/><testcase classname="Cart" name="slow" time="2.5"><failure message="boom">x</failure></testcase></testsuite></testsuites>');
    check('JUnit XML: cases, times, failures', ju.length === 2 && ju[1].ms === 2500 && ju[1].failed && ju[1].message === 'boom', JSON.stringify(ju));
    const run = await runJsTests('describe("math", () => { it("adds", () => { expect(add(1, 2)).toBe(3); }); it("fails", () => { expect(add(1, 1)).toEqual(3); }); it("not", () => { expect(1).not.toBe(2); }); });', ['export function add(a, b) { return a + b; }']);
    check('worker runner: pass and fail', run.results.length === 3 && run.results[0].ok && !run.results[1].ok && run.results[2].ok, JSON.stringify(run));
    const mono = monorepoPackages([toFile('package.json', '{}'), toFile('packages/web/package.json', '{"devDependencies":{"vitest":"1"}}'), toFile('packages/api/package.json', '{"devDependencies":{"jest":"29"}}')]);
    check('monorepo packages with their framework', mono.length === 2, JSON.stringify(mono));
    check('learns the repo test style', /should/.test(learnStyle([{ path: 't.test.ts', text: 'describe("x", () => { it("should work", () => { // Arrange\n }) })' }])), '');
    check('badge and CI snippet', badgeSvg('tested', 82).includes('82%') && ciSnippet('npm test', 80, 'vitest').includes('thresholds.lines=80'), '');
  });
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
