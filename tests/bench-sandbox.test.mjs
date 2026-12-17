import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { listFiles } from '../tools/bench/lib/files.mjs'
import { commandProblem, createOperator, createSandbox } from '../tools/bench/lib/sandbox.mjs'
import { loadTasks } from '../tools/bench/lib/tasks.mjs'

async function scratch(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'opendevv-bench-sandbox-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('a sandbox holds a copy of the starting repo and nothing else', async (t) => {
  const [task] = await loadTasks(undefined, { ids: ['fix-js-paginate'] })
  const box = await createSandbox(task, { root: await scratch(t) })
  assert.equal(box.name, 'admin-tables')
  assert.deepEqual(await listFiles(box.dir), await listFiles(task.repoDir))
  await writeFile(join(box.dir, 'src', 'paginate.js'), 'changed')
  assert.notEqual(await readFile(join(task.repoDir, 'src', 'paginate.js'), 'utf8'), 'changed')
  await box.cleanup()
  await assert.rejects(readFile(join(box.dir, 'package.json')))
})

test('a Python repo is named after its pyproject project', async (t) => {
  const [task] = await loadTasks(undefined, { ids: ['fix-py-inventory'] })
  const box = await createSandbox(task, { root: await scratch(t) })
  assert.equal(box.name, 'warehouse-stock')
  assert.ok((await listFiles(box.dir)).includes('inventory.py'))
})

test('commands that stay in the sandbox are allowed', () => {
  const root = '/tmp/bench/sandbox'
  for (const command of [
    'npm test',
    'pnpm test',
    'npm run build',
    'node --test test/*.test.js',
    'node --experimental-strip-types --no-warnings --test test/*.test.ts',
    'python3 -B -m unittest discover -s tests -v',
    'ls -la src && cat ./src/paginate.js | head -20',
    'grep -rn "page" src',
    'git status && git diff',
    `cat ${root}/src/paginate.js`,
    '/usr/bin/env node -e "console.log(1)" > /dev/null',
  ]) {
    assert.equal(commandProblem(command, root), null, command)
  }
})

test('commands that leave the sandbox, reach the network or install software are refused', () => {
  const root = '/tmp/bench/sandbox'
  const refused = {
    '': /empty/,
    'curl https://example.com': /network/,
    '/usr/bin/curl -s https://example.com': /network/,
    'find . -name "*.js" | xargs wget': /network/,
    'cat /etc/passwd': /outside the sandbox/,
    'rm -rf /': /outside the sandbox/,
    "node -e \"require('fs').readFileSync('/etc/hosts')\"": /outside the sandbox/,
    'ls ..': /\.\./,
    'cd ../.. && ls': /\.\./,
    'cat ~/.ssh/id_ed25519': /outside the sandbox/,
    'echo $HOME': /outside the sandbox/,
    'ls ${TMPDIR}': /outside the sandbox/,
    'npm install left-pad': /package installation/,
    'npm i -D vitest': /package installation/,
    'pnpm add zod': /package installation/,
    'pip install requests': /package installation/,
    'python3 -m pip install requests': /package installation/,
    'npx prettier --write .': /package or container tool/,
    'ollama pull some-model': /package or container tool/,
    'git push origin main': /network git command/,
    'git clone https://example.com/repo.git': /network git command/,
    'sudo ls': /privileged/,
    'kill -9 1': /process control/,
    'open .': /privileged/,
  }
  for (const [command, reason] of Object.entries(refused)) assert.match(String(commandProblem(command, root)), reason, command)
})

test('the operator answers host prompts only for the model endpoint and the sandbox', async (t) => {
  const root = await scratch(t)
  const operator = createOperator({ sandboxDir: root, modelOrigin: 'http://127.0.0.1:11434' })
  const service = 'Allow this service for the current session?'
  const shell = 'Run this shell command once?'
  assert.equal(await operator.confirm(service, { origin: 'http://127.0.0.1:11434' }), true)
  assert.equal(await operator.confirm(service, { origin: 'https://api.example.com' }), false)
  assert.equal(await operator.confirm(shell, { cwd: root, command: 'npm test' }), true)
  assert.equal(await operator.confirm(shell, { cwd: tmpdir(), command: 'npm test' }), false)
  assert.equal(await operator.confirm(shell, { cwd: root, command: 'curl https://example.com' }), false)
  assert.equal(await operator.confirm('Start this background command?', { cwd: join(root, 'missing'), command: 'npm start' }), false)
  assert.equal(await operator.confirm('Hand this task to the local CLI once?', {}), false)
  // The host lists the package.json scripts a command runs; a script that reaches out is refused like the command.
  const start = 'Start this background command?'
  assert.equal(await operator.confirm(start, { cwd: root, command: 'npm run test', scripts: { test: 'node --test' } }), true)
  assert.equal(await operator.confirm(start, { cwd: root, command: 'npm run test', scripts: { pretest: 'curl https://example.com', test: 'node --test' } }), false)
  const denied = operator.decisions.filter((d) => !d.allowed)
  assert.equal(denied.length, 6)
  assert.ok(denied.every((d) => d.reason))
  assert.match(denied[5].reason, /^script pretest: .*network access/)
})

test('the operator screens engine approvals the same way', async (t) => {
  const operator = createOperator({ sandboxDir: await scratch(t), modelOrigin: 'http://127.0.0.1:11434' })
  assert.equal(await operator.approve({ tool: 'run_command', command: 'npm test' }), 'yes')
  assert.equal(await operator.approve({ tool: 'run_command', command: 'npm install left-pad' }), 'no')
  assert.equal(await operator.approve({ tool: 'write_file', path: 'src/a.js' }), 'yes')
  assert.equal(await operator.approve({ tool: 'write_file', path: '../a.js' }), 'no')
  assert.equal(await operator.approve({ tool: 'write_file', path: '/etc/hosts' }), 'no')
  assert.equal(await operator.approve({ tool: 'mcp_call', label: 'a server tool' }), 'no')
})
