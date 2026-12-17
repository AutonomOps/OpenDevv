/**
 * extras/testpilot/plus.ts
 *
 * TestPilot's round-16f features as pure helpers plus testPilotPlus(c), template values merged in the page:
 *   priority     OpenDevv-Graph callers, risk areas (auth, payments, data writes), sortable module table, heatmap
 *   options      instruction chips (builders, mocks, contract, k6, Playwright flows, naming, AAA), the repo's own test
 *                style, per-language conventions, monorepo packages, specialist explanations, plan editing
 *   checks       syntax, imports against project paths, path convention, duplicates, flaky patterns, smells,
 *                mutation estimate, runtime estimate, cost and time before generating
 *   results      run self-contained JS tests in a worker (describe / it / expect shim), fix failing tests, accept or
 *                drop files, merge into an existing test file, test plan .md, compare two runs, PR files on GitHub
 *   reports      JUnit XML import (failures, slow tests), coverage delta, gate and CI snippets, badge
 */
import { costOf } from '../../../providers/src/pricing';
import { resolveSettings } from '../ai';
import { downloadText, openTool } from '../state';
import { estimateTokens } from '../tokens';
import { syntaxCheck, runInWorker } from '../studio/plus2Tools';
import { riskOf } from '../compare/analysis';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { ensureGraph } from '../../../graph/src/indexer';
import { projectWorkspace } from '../amplify/related';
import { detectStack } from './detect';
import { AGENTS } from './catalog';
import { dropGeneratedFile, hasRunSources, revise } from './runner';
import type { TestPilotController } from './controller';
import type { GenFile, Unit } from './types';

type Ev = { target: { value: string } };

/* ───────────── instruction chips and conventions ───────────── */

export const CHIPS: { id: string; label: string; text: string }[] = [
  { id: 'builders', label: 'Test data builders', text: 'Create a small builder function per model type (e.g. buildOrder({ …overrides })) and use it instead of inline objects.' },
  { id: 'mocks', label: 'Mock external calls', text: 'Mock every external call (fetch, HTTP clients, database, file system, clock) at the module boundary; never hit the network.' },
  { id: 'contract', label: 'Contract tests for routes', text: 'For each API route add contract tests: status codes, required fields and types of the JSON body, and error shapes.' },
  { id: 'k6', label: 'k6 load script', text: 'Also write a k6 load test script per route with stages (ramp to 50 VUs), thresholds (p95 < 500 ms, errors < 1%).' },
  { id: 'e2e', label: 'Playwright flows', text: 'Also write Playwright end-to-end flows that walk the main user journeys through these routes and components.' },
  { id: 'naming', label: '"should …" names', text: 'Name every test "should <expected behaviour> when <condition>".' },
  { id: 'aaa', label: 'Arrange / Act / Assert', text: 'Mark each test body with // Arrange, // Act and // Assert comments.' },
];

export const CONVENTIONS: Record<string, string> = {
  python: 'pytest: reuse fixtures from conftest.py (or add them there), parametrize with @pytest.mark.parametrize, no unittest classes.',
  java: 'JUnit 5 with Mockito: @ExtendWith(MockitoExtension.class), @Mock / @InjectMocks, assertThrows for errors, @DisplayName on tests.',
  go: 'Go: table-driven tests with t.Run(tc.name, …), t.Helper() in helpers, no external assertion library unless the repo uses testify.',
  rust: 'Rust: a #[cfg(test)] mod tests { use super::*; } in the same file, #[test] functions, assert_eq! / assert!, #[should_panic] for panics.',
  cs: 'C#: xUnit with [Fact] / [Theory] + [InlineData], FluentAssertions if present, one test class per class under test.',
  ruby: 'Ruby: RSpec with describe / context / it, let and subject, expect(...).to eq(...), shared examples for repeated behaviour.',
  kotlin: 'Kotlin: Kotest StringSpec or FunSpec when the repo uses Kotest, else JUnit 5; use MockK for mocks.',
  swift: 'Swift: XCTest, one XCTestCase subclass per type, XCTAssertEqual / XCTAssertThrowsError, async tests with async throws.',
  php: 'PHP: PHPUnit 11, one TestCase per class, data providers with #[DataProvider], createMock for collaborators.',
  dart: 'Dart / Flutter: flutter_test with testWidgets for widgets, group() per class, mocktail for mocks, pumpAndSettle after interactions.',
};

/** Language family of the project stack, for CONVENTIONS. */
export function familyOf(lang: string, files: { path: string }[]): string {
  if (lang === 'py') return 'python';
  if (lang === 'java') return files.some((f) => /\.kt$/.test(f.path)) ? 'kotlin' : 'java';
  if (lang === 'cs') return 'cs';
  if (lang === 'go') return 'go';
  if (lang === 'rust') return 'rust';
  if (files.some((f) => /\.rb$/.test(f.path))) return 'ruby';
  if (files.some((f) => /\.swift$/.test(f.path))) return 'swift';
  if (files.some((f) => /\.php$/.test(f.path))) return 'php';
  if (files.some((f) => /\.dart$/.test(f.path))) return 'dart';
  return '';
}

/** How the repo's existing tests are written, as one instruction line. */
export function learnStyle(tests: { path: string; text: string }[]): string {
  if (!tests.length) return '';
  const all = tests.slice(0, 12).map((t) => t.text).join('\n');
  const notes: string[] = [];
  notes.push(/\bit\(/.test(all) ? 'use it() inside describe()' : /\btest\(/.test(all) ? 'use test() blocks' : '');
  if (/should /.test(all)) notes.push('names start with "should"');
  if (/\/\/ (Arrange|Given)/i.test(all)) notes.push('Arrange / Act / Assert comments');
  if (/beforeEach\(/.test(all)) notes.push('shared setup in beforeEach');
  if (/vi\.mock\(|jest\.mock\(/.test(all)) notes.push('module mocks with vi.mock / jest.mock');
  if (/@testing-library/.test(all)) notes.push('Testing Library queries (getByRole first)');
  if (/toMatchSnapshot|toMatchInlineSnapshot/.test(all)) notes.push('snapshots are used');
  const n = notes.filter(Boolean);
  return n.length ? `Match the existing tests' style: ${n.join(', ')}.` : '';
}

/** Packages of a monorepo with their own detected framework. */
export function monorepoPackages(files: { path: string; text: string }[]): { dir: string; framework: string }[] {
  const dirs = [...new Set(files.filter((f) => /^(packages|apps|libs|services)\/[^/]+\/package\.json$/.test(f.path)).map((f) => f.path.replace(/\/package\.json$/, '')))];
  return dirs.map((dir) => ({ dir, framework: detectStack(files.filter((f) => f.path.startsWith(dir + '/')) as never).framework }));
}

/* ───────────── checks on generated tests ───────────── */

export const TEST_NAME = /\b(?:it|test|describe)\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
export const testNames = (code: string) => [...code.matchAll(TEST_NAME)].map((m) => m[2]);

export function flaky(code: string): string[] {
  const out: string[] = [];
  if (/setTimeout\(|setInterval\(/.test(code) && !/useFakeTimers|fakeTimers|advanceTimers/.test(code)) out.push('real timers (use fake timers)');
  if (/Date\.now\(\)|new Date\(\)/.test(code) && !/setSystemTime|useFakeTimers|freeze/.test(code)) out.push('the current date (freeze the clock)');
  if (/Math\.random\(/.test(code)) out.push('randomness (seed it or stub Math.random)');
  if (/\bfetch\(|axios\.|http\.get\(/.test(code) && !/mock|msw|nock|stub/i.test(code)) out.push('real network calls');
  if (/sleep\(|waitForTimeout\(|time\.sleep\(/.test(code)) out.push('fixed sleeps');
  return out;
}

export function smells(code: string): string[] {
  const out: string[] = [];
  const blocks = code.split(/\b(?=it\(|test\()/).slice(1);
  const empty = blocks.filter((b) => !/expect\(|assert|should\.|t\.(Error|Fatal)|XCTAssert/.test(b.slice(0, 1200))).length;
  if (empty) out.push(`${empty} test${empty === 1 ? '' : 's'} without assertions`);
  if (/\.(only|skip)\(/.test(code)) out.push('.only / .skip left in');
  if (/console\.log\(/.test(code)) out.push('console.log in tests');
  if (/expect\(true\)\.toBe\(true\)|assert True\b/.test(code)) out.push('assertions that always pass');
  return out;
}

/** Relative imports that point at files the project does not have. */
export function badImports(file: GenFile, paths: Set<string>): string[] {
  const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/') + 1) : '';
  const norm = (p: string) => { const o: string[] = []; for (const s of p.split('/')) { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); } return o.join('/'); };
  const out: string[] = [];
  for (const m of file.code.matchAll(/(?:from\s+|require\(\s*|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const base = norm(dir + m[1]);
    const ok = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.js', '/index.tsx'].some((ext) => paths.has(base + ext)) || paths.has(base.replace(/\.js$/, '.ts'));
    if (!ok) out.push(m[1]);
  }
  return out;
}

/** Share of the target units whose tests assert concrete values (a rough guide to which mutations would be caught). */
export function mutationEstimate(code: string, units: Unit[]): { pct: number; weak: string[] } {
  if (!units.length) return { pct: 0, weak: [] };
  const weak: string[] = [];
  let strong = 0;
  for (const u of units) {
    const near = code.split(u.name).slice(1).join(' ').slice(0, 4000);
    const asserts = (near.match(/toBe\(|toEqual\(|toStrictEqual\(|assert(Equal|_eq)|toThrow|toHaveBeenCalledWith/g) || []).length;
    if (asserts >= 2) strong++;
    else weak.push(u.name);
  }
  return { pct: Math.round((strong / units.length) * 100), weak: weak.slice(0, 10) };
}

/** Rough runtime per test by framework family (ms), for "about n s" estimates. */
export const MS_PER_TEST: Record<string, number> = { vitest: 8, jest: 15, mocha: 8, node: 6, pytest: 12, junit: 25, go: 5, xunit: 20, rspec: 20, cargo: 10, playwright: 1500, cypress: 2000, k6: 30000 };

/* ───────────── running JS tests in a worker ───────────── */

const SHIM = [
  'const __t=[];const __p=[];',
  'const describe=(n,f)=>{__p.push(n);try{f()}finally{__p.pop()}};describe.skip=()=>{};describe.only=describe;describe.each=(rows)=>(n,f)=>rows.forEach((r)=>describe(n,()=>f(...[].concat(r))));',
  'const it=(n,f)=>{__t.push({n:[...__p,n].join(" › "),f})};it.skip=()=>{};it.only=it;it.each=(rows)=>(n,f)=>rows.forEach((r)=>it(n,()=>f(...[].concat(r))));const test=it;',
  'const beforeEach=()=>{},afterEach=()=>{},beforeAll=()=>{},afterAll=()=>{};',
  'const vi={fn:(impl)=>{const m=(...a)=>{m.mock.calls.push(a);return impl?impl(...a):undefined};m.mock={calls:[]};m.calls=m.mock.calls;m.mockReturnValue=(v)=>{impl=()=>v;return m};m.mockImplementation=(f)=>{impl=f;return m};return m},spyOn:(o,k)=>{const m=vi.fn(o[k]);o[k]=m;return m},mock:()=>{}};const jest=vi;',
  'const __s=(v)=>{try{return JSON.stringify(v)}catch(e){return String(v)}};const __eq=(a,b)=>__s(a)===__s(b);',
  'const __m=(v)=>({toBe:(x)=>{if(!Object.is(v,x))throw new Error("expected "+__s(v)+" to be "+__s(x))},toEqual:(x)=>{if(!__eq(v,x))throw new Error("expected "+__s(v)+" to equal "+__s(x))},toStrictEqual:(x)=>{if(!__eq(v,x))throw new Error("expected "+__s(v)+" to equal "+__s(x))},toBeTruthy:()=>{if(!v)throw new Error("expected truthy")},toBeFalsy:()=>{if(v)throw new Error("expected falsy")},toBeNull:()=>{if(v!==null)throw new Error("expected null")},toBeUndefined:()=>{if(v!==undefined)throw new Error("expected undefined")},toBeDefined:()=>{if(v===undefined)throw new Error("expected defined")},toContain:(x)=>{if(!(v&&v.includes&&v.includes(x)))throw new Error("expected to contain "+__s(x))},toHaveLength:(n)=>{if(!v||v.length!==n)throw new Error("expected length "+n)},toBeGreaterThan:(n)=>{if(!(v>n))throw new Error("expected > "+n)},toBeLessThan:(n)=>{if(!(v<n))throw new Error("expected < "+n)},toMatch:(r)=>{if(!new RegExp(r).test(v))throw new Error("expected to match "+r)},toThrow:()=>{let t=false;try{v()}catch(e){t=true}if(!t)throw new Error("expected to throw")},toHaveBeenCalled:()=>{if(!v.mock.calls.length)throw new Error("expected a call")},toHaveBeenCalledWith:(...a)=>{if(!v.mock.calls.some((c)=>__eq(c,a)))throw new Error("expected a call with "+__s(a))},toHaveBeenCalledTimes:(n)=>{if(v.mock.calls.length!==n)throw new Error("expected "+n+" calls")}});',
  'const expect=(v)=>{const m=__m(v);m.not={};for(const k of Object.keys(m)){if(k==="not")continue;m.not[k]=(...a)=>{let ok=true;try{m[k](...a)}catch(e){ok=false}if(ok)throw new Error("expected not "+k)}};return m};',
].join('\n');

export interface TestRun { name: string; ok: boolean; error: string }

/** Runs a JS test file (and optional plain-JS sources) with a describe / it / expect shim in a worker. */
export async function runJsTests(code: string, sources: string[] = []): Promise<{ results: TestRun[]; error: string; ms: number }> {
  const strip = (s: string) => s.replace(/^\s*import\s.*$/gm, '').replace(/^\s*export\s+(default\s+)?/gm, '').replace(/^\s*(const|let|var)\s+\{?[^=]*\}?\s*=\s*require\(.*$/gm, '');
  const body = `${SHIM}\n${sources.map(strip).join('\n')}\n${strip(code)}\nreturn (async()=>{const r=[];for(const t of __t){try{await t.f();r.push({name:t.n,ok:true,error:''})}catch(e){r.push({name:t.n,ok:false,error:String(e&&e.message||e)})}}console.log('__R'+JSON.stringify(r));})();`;
  const out = await runInWorker(body, 4000);
  const line = out.logs.find((l) => l.startsWith('__R'));
  return { results: line ? (JSON.parse(line.slice(3)) as TestRun[]) : [], error: out.error, ms: out.ms };
}

/* ───────────── reports ───────────── */

export interface JUnitCase { name: string; suite: string; ms: number; failed: boolean; message: string }

export function parseJUnit(xml: string): JUnitCase[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('That is not valid XML.');
  return [...doc.querySelectorAll('testcase')].map((tc) => {
    const f = tc.querySelector('failure, error');
    return { name: tc.getAttribute('name') || '', suite: tc.getAttribute('classname') || (tc.parentElement && tc.parentElement.getAttribute('name')) || '', ms: Math.round(parseFloat(tc.getAttribute('time') || '0') * 1000), failed: !!f, message: f ? (f.getAttribute('message') || f.textContent || '').trim().slice(0, 300) : '' };
  });
}

export function badgeSvg(label: string, pct: number): string {
  const color = pct >= 80 ? '#2EA043' : pct >= 60 ? '#D29922' : '#CF222E';
  const v = `${Math.round(pct)}%`;
  const lw = 6 * label.length + 12;
  const vw = 6 * v.length + 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${label}: ${v}"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14">${label}</text><text x="${lw + 6}" y="14">${v}</text></g></svg>`;
}

export function ciSnippet(command: string, threshold: number, framework: string): string {
  const cov = /vitest|jest/.test(framework) ? ` -- --coverage --coverage.thresholds.lines=${threshold}` : framework === 'pytest' ? ` --cov --cov-fail-under=${threshold}` : '';
  const setup = framework === 'pytest' ? ['      - uses: actions/setup-python@v5', "        with: { python-version: '3.12' }", '      - run: pip install -r requirements.txt pytest pytest-cov'] : framework === 'go' ? ['      - uses: actions/setup-go@v5', "        with: { go-version: '1.23' }"] : ['      - uses: actions/setup-node@v4', '        with: { node-version: 22 }', '      - run: npm ci'];
  return ['name: Tests', 'on: [push, pull_request]', 'jobs:', '  test:', '    runs-on: ubuntu-latest', '    steps:', '      - uses: actions/checkout@v4', ...setup, `      - run: ${command || 'npm test'}${cov}`, ''].join('\n');
}

/** Merges new tests into an existing test file: new imports first (deduplicated), then the new blocks. */
export function mergeInto(existing: string, generated: string): string {
  const imp = (s: string) => s.split('\n').filter((l) => /^\s*import\s/.test(l));
  const have = new Set(imp(existing).map((l) => l.trim()));
  const newImports = imp(generated).filter((l) => !have.has(l.trim()));
  const body = generated.split('\n').filter((l) => !/^\s*import\s/.test(l)).join('\n').trim();
  const lines = existing.split('\n');
  let last = -1;
  lines.forEach((l, i) => { if (/^\s*import\s/.test(l)) last = i; });
  lines.splice(last + 1, 0, ...newImports);
  return `${lines.join('\n').trimEnd()}\n\n// Added by TestPilot AI\n${body}\n`;
}

export function gapSentence(u: Unit): string {
  const why = u.reasons.length ? u.reasons.slice(0, 3).join(', ') : 'it has no test that calls it';
  return `${u.name} (${u.kind}, line ${u.line}) is untested: ${why}. ${u.branches > 1 ? `It has ${u.branches} branches, so cover each path.` : 'One happy-path test and one failure case cover it.'}`;
}

/* ───────────── page values ───────────── */

class Plus {
  callers = new Map<string, number>();
  graphBusy = false;
  sort: 'priority' | 'size' | 'tested' = 'priority';
  run: { results: TestRun[]; error: string; ms: number; file: string; source: GenFile } | null = null;
  junit: JUnitCase[] = [];
  prevCoverage: number | null = null;
  lastCoverage: number | null = null;
  threshold = 80;
  repo = '';
  pickA = '';
  pickB = '';
  celebrated = new Set<string>();
}
const STATE = new WeakMap<TestPilotController, Plus>();
const plusOf = (c: TestPilotController) => { let p = STATE.get(c); if (!p) { p = new Plus(); STATE.set(c, p); } return p; };

export function testPilotPlus(c: TestPilotController) {
  const x = plusOf(c);
  const changed = () => c.paint();
  const a = c.analysis;
  const project = c.proj.project;
  const files = project ? project.files : [];
  const paths = new Set(files.map((f) => f.path));
  const result = c.result;
  const plans = c.plans();
  const units = c.targets();
  const fw = c.framework();
  // coverage delta: remember the previous total when a new report arrives
  if (c.coverage && c.coverage.total !== x.lastCoverage) { x.prevCoverage = x.lastCoverage; x.lastCoverage = c.coverage.total; }
  const req = plans.length ? c.requestFor(plans) : null;
  const settings = resolveSettings();
  const cost = req && settings ? costOf(settings.model, req.tokens, Math.min(req.maxTokens, 6000)) : null;
  const cases = plans.reduce((n, p) => n + p.units.length * (1 + (c.prefs.options.edge ? 1 : 0) + (c.prefs.options.errors ? 1 : 0)), 0);
  const fam = familyOf(c.stack ? c.stack.lang : '', files);
  const existingTests = a ? a.tests.map((p) => files.find((f) => f.path === p)).filter((f): f is NonNullable<typeof f> => !!f) : [];
  const style = learnStyle(existingTests);
  const mono = monorepoPackages(files);
  const mods = a ? a.modules.filter((m) => m.id).slice() : [];
  const risk = (id: string) => { const fs = a ? a.files.filter((f) => f.path.startsWith(id === '' ? '' : id + '/')) : []; return fs.reduce((n, f) => n + riskOf([files.find((y) => y.path === f.path)?.text || '']).score, 0); };
  if (x.sort === 'size') mods.sort((m1, m2) => m2.units - m1.units);
  else if (x.sort === 'tested') mods.sort((m1, m2) => m1.tested / Math.max(1, m1.units) - m2.tested / Math.max(1, m2.units));
  else mods.sort((m1, m2) => m2.high - m1.high || risk(m2.id) - risk(m1.id));
  const gen = result ? result.files : [];
  if (x.run && !gen.includes(x.run.source)) x.run = null;
  const planned = new Set(c.planned);
  const checks = gen.map((f) => {
    const syn = /js|ts|javascript|typescript|tsx|jsx/i.test(f.fence + f.path) ? syntaxCheck(f.code, /\.tsx?$/.test(f.path) ? 'ts' : 'js') : '';
    const imports = badImports(f, paths);
    return { f, syn, imports, path: planned.has(f.path), flaky: flaky(f.code), smells: smells(f.code), names: testNames(f.code) };
  });
  const allNames = checks.flatMap((k) => k.names);
  const dups = [...new Set(allNames.filter((n, i) => allNames.indexOf(n) !== i))];
  const mut = mutationEstimate(gen.map((f) => f.code).join('\n'), units);
  const share = c.testedShare();
  const hero = c.busy === 'generate' ? 'running' : share >= 80 ? 'done' : 'idle';
  const mod = c.module();
  if (mod && mod.units && mod.tested / mod.units >= 0.8 && !x.celebrated.has(mod.id)) { x.celebrated.add(mod.id); setTimeout(() => c.flash(`${c.moduleLabel(mod.id)} reached 80% tested`), 0); }
  const slow = x.junit.slice().sort((p, q) => q.ms - p.ms).slice(0, 8);
  const addFocus = (t: string) => { if (!c.focus.includes(t)) c.focus = (c.focus ? c.focus.trim() + '\n' : '') + t; changed(); };
  return {
    tpHero: hero,
    tpEstimate: plans.length ? `${plans.length} test file${plans.length === 1 ? '' : 's'} · about ${cases} cases · ~${(req ? req.tokens : 0).toLocaleString('en-US')} tokens in${cost != null ? ` · about $${cost.toFixed(3)}` : ''} · ${Math.max(1, Math.round((req ? req.maxTokens : 4000) / 900))}–${Math.max(2, Math.round((req ? req.maxTokens : 4000) / 450))} s to write · runs in about ${((cases * (MS_PER_TEST[fw] || 15)) / 1000).toFixed(1)} s` : 'Pick targets to see the estimate',
    tpChips: CHIPS.map((k) => ({ key: k.id, label: k.label, on: c.focus.includes(k.text), onClick: () => addFocus(k.text) })),
    tpConvention: fam ? CONVENTIONS[fam] : '', tpHasConvention: !!fam, onTpConvention: () => fam && addFocus(CONVENTIONS[fam]),
    tpStyle: style, tpHasStyle: !!style, onTpStyle: () => addFocus(style),
    tpMono: mono.map((m) => ({ key: m.dir, label: `${m.dir} · ${m.framework}` })), tpHasMono: mono.length > 1,
    tpWhy: c.agents().map((id) => { const ag = AGENTS.find((y) => y.id === id); return { key: id, text: ag ? `${ag.label}: ${(ag as unknown as { blurb?: string; focus?: string }).blurb || (ag as unknown as { focus?: string }).focus || ''}` : id }; }),
    tpSorts: (['priority', 'size', 'tested'] as const).map((s) => ({ key: s, label: s === 'priority' ? 'Priority' : s === 'size' ? 'Size' : 'Least tested', on: x.sort === s, onClick: () => { x.sort = s; changed(); } })),
    tpModules: mods.slice(0, 30).map((m) => { const pct = m.units ? Math.round((m.tested / m.units) * 100) : 0; return { key: m.id, label: c.moduleLabel(m.id), units: String(m.units), pct: pct + '%', high: String(m.high), risk: String(risk(m.id)), bg: `hsl(${Math.round(pct * 1.2)} 70% 45% / .22)`, onClick: () => c.selectModule(m.id) }; }),
    tpHeat: a ? a.files.slice(0, 160).map((f) => { const pct = f.units.length ? Math.round((f.units.filter((u) => u.tested).length / f.units.length) * 100) : 100; return { key: f.path, title: `${f.path}: ${pct}% of units tested`, bg: `hsl(${Math.round(pct * 1.2)} 65% 48%)`, onClick: () => c.focusFile(f.path) }; }) : [],
    onTpGraph: async () => { if (!project || x.graphBusy) return; x.graphBusy = true; changed(); try { const g = await ensureGraph(projectWorkspace(project)); x.callers.clear(); for (const n of g.nodes.values()) if (n.file) x.callers.set(`${n.file}#${n.name}`, (g.inc.get(n.id) || []).filter((e) => e.type === 'CALLS').length); c.flash('Callers counted with OpenDevv-Graph'); } catch (e) { c.flash('OpenDevv-Graph could not index this project'); } x.graphBusy = false; changed(); },
    tpGraphBusy: x.graphBusy,
    tpMostCalled: units.filter((u) => !u.tested).map((u) => ({ u, n: x.callers.get(`${u.file}#${u.name}`) || 0 })).filter((y) => y.n > 0).sort((p, q) => q.n - p.n).slice(0, 8).map((y) => ({ key: y.u.id, label: `${y.u.name} · ${y.n} caller${y.n === 1 ? '' : 's'}`, risk: riskOf([y.u.name, ...y.u.reasons]).areas.join(', '), onClick: () => c.toggleUnit(y.u.id) })),
    tpGaps: units.filter((u) => !u.tested).slice(0, 6).map((u) => ({ key: u.id, text: gapSentence(u) })),
    tpChecks: checks.map((k) => ({ key: k.f.path, path: k.f.path, line: [k.syn ? `syntax: ${k.syn}` : 'syntax ok', k.imports.length ? `missing imports: ${k.imports.join(', ')}` : 'imports resolve', k.path ? 'path follows the plan' : 'path not in the plan', k.flaky.length ? `flaky: ${k.flaky.join(', ')}` : '', k.smells.length ? `smells: ${k.smells.join(', ')}` : ''].filter(Boolean).join(' · '), bad: !!(k.syn || k.imports.length || k.flaky.length || k.smells.length), canRun: /\.(m?js|cjs)$|\.test\.ts$|\.spec\.ts$/.test(k.f.path) && /js|ts/.test(fw + k.f.fence), exists: paths.has(k.f.path),
      onRun: async () => {
        if (project !== c.proj.project || !c.result?.files.includes(k.f)) return;
        const started = c.run;
        const srcs = plansFor(c, k.f.path).filter((p) => /\.m?js$/.test(p)).map((p) => files.find((y) => y.path === p)?.text || '');
        const report = await runJsTests(k.f.code, srcs);
        if (project !== c.proj.project || started !== c.run || !c.result?.files.includes(k.f)) return;
        x.run = { ...report, file: k.f.path, source: k.f };
        changed();
      },
      onDrop: () => {
        if (c.busy) return c.flash('Wait for the current operation to finish before dropping files.');
        if (!c.result?.files.includes(k.f)) return;
        if (x.run?.file === k.f.path) x.run = null;
        dropGeneratedFile(c, k.f.path);
      },
      onMerge: () => { const ex = files.find((y) => y.path === k.f.path); if (!ex || !c.result) return; const merged = mergeInto(ex.text, k.f.code); c.result = { ...c.result, files: c.result.files.map((y) => (y.path === k.f.path ? { ...y, code: merged } : y)) }; c.flash('Merged into the existing file (imports deduplicated)'); changed(); } })),
    tpHasChecks: checks.length > 0,
    tpDups: dups.length ? `Duplicate test names: ${dups.slice(0, 6).join(', ')}` : '', tpHasDups: dups.length > 0,
    tpMutation: units.length && gen.length ? `About ${mut.pct}% of the targets have two or more concrete assertions${mut.weak.length ? `; weak: ${mut.weak.join(', ')}` : ''}.` : '',
    tpRun: x.run ? `${x.run.file}: ${x.run.results.filter((r) => r.ok).length} passed, ${x.run.results.filter((r) => !r.ok).length} failed in ${x.run.ms} ms${x.run.error ? ` · ${x.run.error}` : ''}` : '', tpHasRun: !!x.run,
    tpRunRows: x.run ? x.run.results.map((r, i) => ({ key: String(i), name: r.name, fg: r.ok ? 'var(--e-green-ink)' : 'var(--e-red-ink)', mark: r.ok ? '✓' : '✗', error: r.error })) : [],
    tpCanFix: !!x.run && x.run.results.some((r) => !r.ok),
    onTpFix: () => { if (!x.run) return; c.refineText = `These tests failed when run; fix the tests (not the code under test) so they pass for the right reason:\n${x.run.results.filter((r) => !r.ok).map((r) => `- ${r.name}: ${r.error}`).join('\n')}`; revise(c, 'refine'); },
    onTpPlan: () => result && downloadText('test-plan.md', `# Test plan\n\n${result.plan}\n\n## Files\n\n${gen.map((f) => `- ${f.path}`).join('\n')}\n`, 'text/markdown'),
    tpRepo: x.repo, onTpRepo: (e: Ev) => { x.repo = e.target.value; changed(); },
    tpPrLinks: /^[\w.-]+\/[\w.-]+$/.test(x.repo.trim()) ? gen.map((f) => ({ key: f.path, label: f.path, href: `https://github.com/${x.repo.trim()}/new/main?filename=${encodeURIComponent(f.path)}&value=${encodeURIComponent(f.code.slice(0, 6000))}` })) : [],
    tpRuns: c.history.slice(0, 12).map((h) => ({ key: h.id, label: `${new Date(h.at).toLocaleString()} · ${h.data.result.files.length} files` })),
    tpPickA: x.pickA, onTpPickA: (e: Ev) => { x.pickA = e.target.value; changed(); }, tpPickB: x.pickB, onTpPickB: (e: Ev) => { x.pickB = e.target.value; changed(); },
    onTpCompare: () => { const A = c.history.find((h) => h.id === x.pickA); const Bh = c.history.find((h) => h.id === x.pickB); if (!A || !Bh) return c.flash('Pick two runs.'); const text = (h: typeof A) => h.data.result.files.map((f) => `// ${f.path}\n${f.code}`).join('\n\n'); localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: text(A), right: text(Bh), leftName: `Run ${new Date(A.at).toLocaleString()}`, rightName: `Run ${new Date(Bh.at).toLocaleString()}`, at: Date.now() })); openTool('compare'); },
    onTpJUnit: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (!f) return; try { x.junit = parseJUnit(await f.text()); c.flash(`Read ${x.junit.length} test results`); } catch (err) { c.flash(String((err as Error).message || err)); } e.target.value = ''; changed(); },
    tpJUnit: x.junit.length ? `${x.junit.length} tests · ${x.junit.filter((j) => j.failed).length} failed · ${(x.junit.reduce((n, j) => n + j.ms, 0) / 1000).toFixed(1)} s in total` : '', tpHasJUnit: x.junit.length > 0,
    tpSlow: slow.map((j, i) => ({ key: String(i), label: `${j.suite} › ${j.name}`, ms: `${j.ms} ms`, failed: j.failed, message: j.message })),
    tpDelta: x.prevCoverage != null && x.lastCoverage != null ? `Coverage ${x.prevCoverage}% → ${x.lastCoverage}% (${x.lastCoverage - x.prevCoverage >= 0 ? '+' : ''}${(x.lastCoverage - x.prevCoverage).toFixed(1)})` : '', tpHasDelta: x.prevCoverage != null,
    tpGate: c.coverage ? `Suggested gate: ${Math.max(0, Math.floor(c.coverage.total / 5) * 5)}% now, raise by 5 points a month toward ${Math.max(80, Math.ceil(c.coverage.total / 5) * 5)}%.` : `Suggested gate: start at ${Math.max(0, Math.floor(share / 5) * 5)}% of units tested.`,
    tpThresholds: [60, 70, 80, 90].map((n) => ({ key: String(n), label: n + '%', on: x.threshold === n, onClick: () => { x.threshold = n; changed(); } })),
    onTpCi: () => downloadText('tests.yml', ciSnippet(c.runCommand(), x.threshold, fw), 'text/yaml'),
    onTpBadge: () => downloadText('tested.svg', badgeSvg('tested', share), 'image/svg+xml'),
    onTpCodeHawk: () => { const f = mod ? mod.files[0] : ''; const src = files.find((y) => y.path === f); if (!src) return; localStorage.setItem('opendevv.codehawk.handoff', JSON.stringify({ source: 'testpilot', diff: `--- a/${f}\n+++ b/${f}\n@@ -1,0 +1,${src.text.split('\n').length} @@\n${src.text.split('\n').map((l) => '+' + l).join('\n')}`, review: '', title: `Untested code in ${f}`, at: Date.now() })); openTool('codehawk'); },
    onTpAskCode: () => { const u = units.find((y) => !y.tested); try { localStorage.setItem('opendevv.openPage', 'ask'); localStorage.setItem('opendevv.ask.prefill', JSON.stringify({ text: u ? `Why is ${u.name} in ${u.file} hard to test, and what should its tests cover?` : 'Which parts of this project are least tested and riskiest?', at: Date.now() })); } catch { /* storage */ } if (window.parent !== window) window.parent.postMessage({ type: 'opendevv:open-page', page: 'ask' }, '*'); else location.href = 'OpenDevv.dc.html'; },
    onTpResume: () => {
      const latest = c.history[0];
      if (!latest) return c.flash('No earlier run to resume.');
      c.restore(latest);
    },
    tpTokens: req ? estimateTokens(req.prompt) : 0,
  };
}

function plansFor(c: TestPilotController, testPath: string): string[] {
  if (!hasRunSources(c)) return [];
  const p = c.runPlans.find((y) => y.path === testPath);
  return p ? p.sources : [];
}
