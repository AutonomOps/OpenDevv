/**
 * extras/testpilot/quality.ts
 *
 * Reviews the generated tests locally, the way OpenDevv's TestQualityAnalyzer did, but from the real files and with
 * every number explained (no fixed "95%"):
 *   - per file: tests, assertions, setup and teardown, mocks, error-path tests, async tests, edge-case values;
 *   - which target units the tests reference and which they miss;
 *   - smells with a line number and a fix: focused or skipped tests, real waits, live network calls, missing
 *     assertions, snapshot-only checks, real clock or randomness, files cut off by the output limit;
 *   - a score out of 100 made of named parts with their weights, and recommendations.
 * Patterns cover Vitest/Jest/Mocha, Playwright/Cypress, pytest, JUnit, Go, xUnit, RSpec, Rust and k6.
 */
import type { FileQuality, GenResult, Issue, Quality, Unit } from './types';

const TEST = /(?<![\w.])(?:it|test)(?:\.each\s*\([^)]*\))?\s*\(\s*['"`]|^\s*(?:async\s+)?def\s+test_\w+|@(?:Test|ParameterizedTest|RepeatedTest)\b|^func\s+(?:Test|Benchmark)\w+\s*\(|\[(?:Fact|Theory|Test|TestMethod)\]|#\[test\]|(?<![\w.])bench\s*\(\s*['"`]|^\s*it\s+['"]/gm;
const SKIPPED = /\b(?:it|test|describe)\.(?:skip|todo)\s*\(|\bx(?:it|describe)\s*\(|@Disabled\b|@pytest\.mark\.skip|t\.Skip\(/g;
const ASSERT = /\bexpect\s*\(|\bassert(?:Equals|That|True|False|Throws|NotNull|Null|Same|ArrayEquals|Raises)?\s*\(|\bassert_(?:eq|ne)!|\bassert!\s*\(|^\s*assert\s+\S|\bAssert\.\w+|\bt\.(?:Error|Errorf|Fatal|Fatalf)\b|\b(?:require|assert)\.\w+\(|\.should\b|\bcheck\s*\(|pytest\.raises|\.to\.(?:equal|be|have|deep|include)\b|expect\s*\{/gm;
const SETUP = /\bbefore(?:Each|All)\b|\bsetUp\b|@BeforeEach|@BeforeAll|@pytest\.fixture|\bbeforeEach\b|t\.Cleanup|\bTestMain\b|\blet\(:/;
const TEARDOWN = /\bafter(?:Each|All)\b|\btearDown\b|@AfterEach|@AfterAll|restoreAllMocks|resetAllMocks|clearAllMocks|useRealTimers|t\.Cleanup|^\s*yield\b/m;
const MOCKS = /\bvi\.(?:mock|fn|spyOn|stubGlobal)|\bjest\.(?:mock|fn|spyOn)|\bsinon\.|\bmock\.patch|\bMagicMock\b|\bmocker\.|@Mock\b|@MockBean|Mockito\.|\bmockk\b|gomock|httptest\.|setupServer|\bhttp\.(?:get|post)\(|\bnock\(|page\.route\(|cy\.intercept\(|respx\.|\bMock<|monkeypatch/;
const ERRORS = /toThrow|\.rejects\b|pytest\.raises|assertThrows|assertRaises|Throws<|ShouldThrow|\b(?:400|401|403|404|409|413|422|429|500|503)\b|toBeInstanceOf\(\w*Error\)|errors\.Is|is_err\(\)|should_panic|raise_error/;
const ASYNC = /\basync\b|\bawait\b|\.resolves\b|\.rejects\b|pytest\.mark\.asyncio|CompletableFuture|\bgo\s+func|\.then\(/;
const EDGES = /\bnull\b|\bundefined\b|\bNone\b|\bnil\b|(['"])\1|\[\s*\]|\{\s*\}|(?<![\w.])0(?![\w.])|-1\b|\bNaN\b|\bInfinity\b|MAX_SAFE_INTEGER|MAX_VALUE|\bempty\b|unicode|emoji|['"]\s+['"]|sys\.maxsize|\.repeat\(\d{3,}\)/i;
const WAITS = /\bsetTimeout\s*\(|\bsleep\s*\(|waitForTimeout\s*\(|Thread\.sleep|time\.sleep|cy\.wait\(\d/;
const FAKE_TIME = /useFakeTimers|setSystemTime|freezegun|freeze_time|\bclock\.|jest\.advanceTimers|vi\.advanceTimers|page\.clock/;
const NETWORK = /\bfetch\s*\(|\baxios\.|\brequests\.(?:get|post)|\bhttp\.(?:get|request)\(|HttpClient\(|net\/http/;

const count = (re: RegExp, s: string) => (s.match(re) || []).length;
const lineOf = (code: string, re: RegExp) => {
  const m = new RegExp(re.source, re.flags.replace('g', '')).exec(code);
  return m ? code.slice(0, m.index).split('\n').length : 1;
};
const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 100);

export function analyzeQuality(result: GenResult, targets: Unit[]): Quality {
  const files: FileQuality[] = [];
  const issues: Issue[] = [];
  const all = result.files.map((f) => f.code).join('\n');
  for (const f of result.files) {
    const c = f.code;
    const q: FileQuality = {
      path: f.path, tests: Math.max(count(TEST, c), /export\s+default\s+function/.test(c) ? 1 : 0), assertions: count(ASSERT, c),
      setup: SETUP.test(c), teardown: TEARDOWN.test(c), mocks: MOCKS.test(c), errors: ERRORS.test(c), async: ASYNC.test(c), edges: EDGES.test(c),
    };
    files.push(q);
    const add = (level: Issue['level'], re: RegExp, text: string, fix: string) => issues.push({ level, file: f.path, line: lineOf(c, re), text, fix });
    if (!f.done) issues.push({ level: 'error', file: f.path, line: c.split('\n').length, text: 'The file was cut off before it ended', fix: 'Press "Write the missing files" to finish it.' });
    if (/\.only\s*\(/.test(c)) add('error', /\.only\s*\(/, 'A focused test (.only) would skip the rest of the suite', 'Remove .only.');
    if (count(SKIPPED, c)) add('warn', SKIPPED, `${count(SKIPPED, c)} skipped test${count(SKIPPED, c) > 1 ? 's' : ''}`, 'Implement them or delete them.');
    if (WAITS.test(c) && !FAKE_TIME.test(c)) add('warn', WAITS, 'A real wait makes the test slow and flaky', 'Use fake timers or wait for a condition instead.');
    if (NETWORK.test(c) && !MOCKS.test(c)) add('warn', NETWORK, 'Looks like a live network call', 'Stub the request (msw, nock, respx, page.route) or mock the client.');
    if (q.tests && q.assertions < q.tests) issues.push({ level: 'warn', file: f.path, line: 1, text: `${q.tests} tests but ${q.assertions} assertions`, fix: 'Give every test at least one specific assertion.' });
    if (q.assertions && count(/toMatchSnapshot|toMatchInlineSnapshot/g, c) === q.assertions) add('info', /toMatch(?:Inline)?Snapshot/, 'Only snapshot assertions', 'Assert the values that matter explicitly.');
    if (/console\.log\(/.test(c)) add('info', /console\.log\(/, 'Leftover console.log', 'Remove it.');
    if (/Math\.random\(\)|Date\.now\(\)|new Date\(\)/.test(c) && !FAKE_TIME.test(c) && !/vi\.spyOn\(Math|jest\.spyOn\(Math|mockReturnValue/.test(c)) add('info', /Math\.random\(\)|Date\.now\(\)|new Date\(\)/, 'Uses the real clock or random numbers', 'Fix the time (fake timers) and seed or mock randomness.');
  }

  // Which targets the tests reference.
  const covered: string[] = [];
  const missed: string[] = [];
  for (const u of targets) {
    const hit = u.kind === 'route'
      ? all.includes((u.name.split(' ')[1] || '/').split(':')[0].replace(/\/$/, '') || '/')
      : new RegExp(`\\b${u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(all);
    (hit ? covered : missed).push(u.id);
  }

  const tests = files.reduce((n, f) => n + f.tests, 0);
  const assertions = files.reduce((n, f) => n + f.assertions, 0);
  const perTest = tests ? Math.round((assertions / tests) * 10) / 10 : 0;
  const share = (k: keyof FileQuality) => pct(files.filter((f) => f[k]).length, files.length);
  const needsMocks = targets.some((u) => u.effects.some((e) => e === 'db' || e === 'http' || e === 'fs' || e === 'llm'));
  const errs = issues.filter((i) => i.level === 'error').length;
  const warns = issues.filter((i) => i.level === 'warn').length;
  const parts = [
    { label: 'Targets referenced', value: pct(covered.length, targets.length), weight: 35, note: `${covered.length} of ${targets.length}` },
    { label: 'Assertions per test', value: Math.min(100, Math.round(perTest * 50)), weight: 20, note: `${perTest} on average` },
    { label: 'Error paths', value: share('errors'), weight: 10, note: `${files.filter((f) => f.errors).length} of ${files.length} files` },
    { label: 'Edge cases', value: share('edges'), weight: 10, note: `${files.filter((f) => f.edges).length} of ${files.length} files` },
    { label: 'Isolation', value: needsMocks ? share('mocks') : 100, weight: 10, note: needsMocks ? `${files.filter((f) => f.mocks).length} of ${files.length} files mock I/O` : 'targets have no I/O' },
    { label: 'Hygiene', value: Math.max(0, 100 - 25 * errs - 10 * warns), weight: 15, note: `${errs} errors, ${warns} warnings` },
  ];
  const score = files.length ? Math.round(parts.reduce((n, p) => n + (p.value * p.weight) / 100, 0)) : 0;

  const recommendations: string[] = [];
  if (missed.length) recommendations.push(`Cover ${missed.length} missed target${missed.length > 1 ? 's' : ''}: ${missed.slice(0, 4).map((id) => id.split('#')[1]).join(', ')}${missed.length > 4 ? '…' : ''}.`);
  if (files.length && !files.some((f) => f.errors)) recommendations.push('Add error-path tests: rejected promises, thrown errors and 4xx responses.');
  if (files.length && !files.some((f) => f.edges)) recommendations.push('Add edge cases: empty input, zero, negative and very large values.');
  if (needsMocks && files.length && !files.some((f) => f.mocks)) recommendations.push('Mock the database, network and file system at their boundary so the tests run anywhere.');
  if (tests > 3 && !files.some((f) => f.setup)) recommendations.push('Move repeated setup into beforeEach or a fixture.');
  if (perTest && perTest < 1) recommendations.push('Give every test at least one specific assertion.');
  if (!recommendations.length && files.length) recommendations.push('Run the tests, then import the new coverage report to see what is still uncovered.');
  return { tests, assertions, perTest, files, issues, covered, missed, score, parts, recommendations };
}
