import assert from 'node:assert/strict'
import test from 'node:test'
import { Memory } from '../packages/harness/src/context/memory'
import { detectVerify, makeSteps, resolveVerify, verifyRounds, verifyTimeout } from '../packages/harness/src/verify/detect'
import { errorSignature, failureDigest, fixSummary, lessonText, stripAnsi } from '../packages/harness/src/verify/digest'
import { Workspace } from '../packages/workspaces/src/Workspace'

async function project(files: Record<string, string>) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [path, text] of Object.entries(files)) await ws.write(path, text)
  return ws
}

const pkg = (scripts: Record<string, string>, extra = {}) => JSON.stringify({ name: 'app', scripts, ...extra })

test('package.json scripts run with the package manager the project uses', async () => {
  const verify = await detectVerify(await project({ 'package.json': pkg({ verify: 'tsc && vitest run', test: 'vitest' }), 'pnpm-lock.yaml': '' }))
  assert.deepEqual(verify, { command: 'pnpm run verify', steps: [{ kind: 'check', command: 'pnpm run verify' }], source: 'package.json' })
  const steps = await detectVerify(await project({ 'package.json': pkg({ typecheck: 'tsc', lint: 'eslint .', test: 'echo "Error: no test specified" && exit 1', build: 'vite build' }) }))
  assert.equal(steps.command, 'npm run typecheck && npm run lint')
  assert.deepEqual(steps.steps.map(s => s.kind), ['typecheck', 'lint'])
  const declared = await detectVerify(await project({ 'package.json': pkg({ 'type-check': 'tsc', test: 'jest' }, { packageManager: 'yarn@4.1.0' }), 'package-lock.json': '{}' }))
  assert.equal(declared.command, 'yarn run type-check && yarn run test')
  assert.equal((await detectVerify(await project({ 'package.json': pkg({ build: 'vite build', dev: 'vite' }), 'bun.lock': '' }))).command, 'bun run build')
})

test('Python, Rust and make projects are detected in that order after package.json', async () => {
  const python = await project({
    'package.json': pkg({ dev: 'vite' }),
    'pyproject.toml': '[project]\nname = "app"\ndependencies = ["fastapi"]\n[dependency-groups]\ndev = ["pytest>=8", "ruff"]\n[tool.mypy]\nstrict = true\n',
    'uv.lock': '',
  })
  assert.deepEqual(await detectVerify(python), {
    source: 'pyproject.toml',
    command: 'uv run ruff check . && uv run mypy . && uv run pytest -q',
    steps: [{ kind: 'lint', command: 'uv run ruff check .' }, { kind: 'typecheck', command: 'uv run mypy .' }, { kind: 'test', command: 'uv run pytest -q' }],
  })
  const plain = await project({ 'pyproject.toml': '[project]\nname = "app"\n', 'tests/test_app.py': 'def test_x(): pass\n' })
  assert.equal((await detectVerify(plain)).command, 'python3 -m pytest -q')
  assert.equal((await detectVerify(plain, 'win32')).command, 'python -m pytest -q')
  assert.equal((await detectVerify(await project({ 'pyproject.toml': '[tool.poetry]\nname = "x"\n[tool.ruff]\n', 'poetry.lock': '' }))).command, 'poetry run ruff check .')
  assert.deepEqual(await detectVerify(await project({ 'Cargo.toml': '[package]\nname = "x"\n', Makefile: 'check:\n\tcargo clippy\n' })),
    { command: 'cargo test', steps: [{ kind: 'test', command: 'cargo test' }], source: 'Cargo.toml' })
  assert.equal((await detectVerify(await project({ Makefile: 'CC := gcc\n.PHONY: check\ncheck: lint\n\t./run\nlint:\n\truff .\n' }))).command, 'make check')
})

test('make targets: one verify or check target, otherwise lint, typecheck and test', () => {
  assert.deepEqual(makeSteps('verify:\n\tnpm test\ncheck:\n\tnpm run lint\n'), [{ kind: 'check', command: 'make verify' }])
  assert.equal(makeSteps('build:\n\tgo build\ntest: build\n\tgo test ./...\nlint:\n\tgolangci-lint run\ntypes:\n\tmypy\n').map(s => s.command).join(' && '),
    'make lint && make types && make test')
  assert.deepEqual(makeSteps('PREFIX ?= /usr\nOUT := bin\ninstall::\n\tcp a b\n'), [])
})

test('a saved command replaces detection; a project without manifests has nothing to run', async () => {
  const ws = await project({ 'package.json': pkg({ test: 'vitest run' }), 'index.html': '<p>hi</p>' })
  assert.deepEqual(await resolveVerify(ws, { verifyCommand: '  pnpm exec vitest run --bail 1 ' }),
    { command: 'pnpm exec vitest run --bail 1', steps: [{ kind: 'check', command: 'pnpm exec vitest run --bail 1' }], source: 'settings' })
  assert.equal((await resolveVerify(ws, { verifyCommand: '   ' })).command, 'npm run test')
  assert.deepEqual(await detectVerify(await project({ 'index.html': '<p>hi</p>', 'package.json': '{not json' })), { command: '', steps: [], source: 'none' })
  assert.deepEqual([undefined, -1, 0, 3, 9, 2.7, 'x'].map(v => verifyRounds({ verifyRounds: v as any })), [2, 0, 0, 3, 5, 2, 2])
  assert.deepEqual([undefined, 5, 600, 99999].map(v => verifyTimeout({ verifyTimeout: v })), [300, 10, 600, 3600])
})

const TSC = [
  '\u001b[96msrc/math.ts\u001b[0m:\u001b[93m3\u001b[0m:\u001b[93m7\u001b[0m - \u001b[91merror\u001b[0m\u001b[90m TS2322: \u001b[0mType \'string\' is not assignable to type \'number\'.',
  '',
  '3 const total: number = "1"',
  '        ~~~~~',
  '',
  'src/view.ts:9:3 - error TS2304: Cannot find name \'render\'.',
  '',
  'Found 2 errors in 2 files.',
  '',
  'Errors  Files',
  '     1  src/math.ts:3',
  '     1  src/view.ts:9',
  ' ELIFECYCLE  Command failed with exit code 2.',
].join('\n')

test('the digest keeps the first error blocks and the closing summary without colour codes', () => {
  const digest = failureDigest(TSC)
  assert.doesNotMatch(digest, /\u001b/)
  assert.match(digest, /^src\/math\.ts:3:7 - error TS2322: Type 'string' is not assignable to type 'number'\.$/m)
  assert.match(digest, /^src\/view\.ts:9:3 - error TS2304: Cannot find name 'render'\.$/m)
  assert.match(digest, /…\n[\s\S]*Command failed with exit code 2\.$/)
  assert.equal(errorSignature(TSC), "error TS2322: Type 'string' is not assignable to type 'number'.")
  assert.equal(stripAnsi('\u001b]8;;https://x.test\u0007link\u001b]8;;\u0007 \u001b[1mok\u001b[22m\r\n'), 'link ok\n')
})

test('a long log fits the budget, with each repeated block once and the summary kept', () => {
  const noise = Array.from({ length: 4000 }, (_, i) => `  ✓ case ${i} handles TypeError input (2 ms)`)
  const failure = [' FAIL  src/cart.test.ts > totals > adds tax', 'AssertionError: expected 108 to be 110', ' ❯ src/cart.test.ts:14:22']
  const output = [...noise.slice(0, 2000), ...failure, '', ...noise.slice(2000), ...failure, '', ' Test Files  1 failed | 40 passed (41)', '      Tests  1 failed | 3999 passed (4000)'].join('\n')
  const digest = failureDigest(output)
  assert.ok(digest.length <= 2400, String(digest.length))
  assert.equal(digest.split('AssertionError: expected 108 to be 110').length, 2)
  assert.doesNotMatch(digest, /case \d+ handles/)
  assert.match(digest, /Tests {2}1 failed \| 3999 passed \(4000\)$/)
  assert.equal(errorSignature(output), 'FAIL src/cart.test.ts > totals > adds tax')
  // Blocks too large for the budget are cut, and the summary still fits.
  const huge = failureDigest(['error: ' + 'x'.repeat(5000), 'next line', '', 'summary: 1 error'].join('\n'), { maxChars: 600 })
  assert.ok(huge.length <= 600)
  assert.match(huge, /summary: 1 error$/)
})

test('pytest, eslint and plain failures each give a usable digest and signature', () => {
  const pytest = [
    '============================= test session starts ==============================',
    'tests/test_app.py F.                                                     [100%]',
    '',
    '    def test_total():',
    '>       assert total([1, 2]) == 4',
    'E       assert 3 == 4',
    'E        +  where 3 = total([1, 2])',
    '',
    'tests/test_app.py:4: AssertionError',
    '=========================== short test summary info ============================',
    'FAILED tests/test_app.py::test_total - assert 3 == 4',
    '========================= 1 failed, 1 passed in 0.03s =========================',
  ].join('\n')
  const digest = failureDigest(pytest)
  assert.match(digest, /^E {7}assert 3 == 4\nE {8}\+ {2}where 3 = total\(\[1, 2\]\)$/m)
  assert.match(digest, /^FAILED tests\/test_app\.py::test_total - assert 3 == 4$/m)
  assert.equal(errorSignature(pytest), 'E assert 3 == 4')
  const eslint = '\n/repo/src/a.ts\n  3:7  error  \'unused\' is assigned a value but never used  no-unused-vars\n\n✖ 1 problem (1 error, 0 warnings)\n'
  assert.match(failureDigest(eslint), /^\/repo\/src\/a\.ts\n {2}3:7 {2}error {2}'unused' is assigned/)
  assert.equal(errorSignature('a.py:3:8: F401 [*] `os` imported but unused\nFound 1 error.'), 'F401 [*] `os` imported but unused')
  const plain = Array.from({ length: 40 }, (_, i) => `step ${i}`).join('\n')
  assert.equal(failureDigest(plain), Array.from({ length: 25 }, (_, i) => `step ${i + 15}`).join('\n'))
  assert.equal(failureDigest(''), '(no output)')
  assert.equal(errorSignature('build ok\nexited with 1'), 'exited with 1')
})

test('a fixed failure becomes one short lesson in project memory', () => {
  const fix = fixSummary('Converted the string literal to a number so the total type-checks. Then I re-ran checks.\nSTATUS: DONE', ['src/math.ts'])
  assert.equal(fix, 'Converted the string literal to a number so the total type-checks.; changed src/math.ts')
  assert.equal(fixSummary('', ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts']), 'changed a.ts, b.ts, c.ts and 2 more')
  const lesson = lessonText('pnpm run typecheck', errorSignature(TSC), fix)
  assert.equal(lesson, '`pnpm run typecheck` failed with "error TS2322: Type \'string\' is not assignable to type \'number\'.". Fix: Converted the string literal to a number so the total type-checks.; changed src/math.ts')
  assert.ok(lessonText('x'.repeat(200), 'y'.repeat(300), 'z'.repeat(300)).length <= 280)
  const memory = new Memory('verify-lesson')
  const row = memory.add('lesson', lesson, 'run')
  assert.equal(row.kind, 'lesson')
  assert.equal(row.suggested, true)
  assert.equal(memory.add('lesson', lesson, 'run'), row)
})
