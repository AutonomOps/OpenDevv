import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const graph = path.resolve(import.meta.dirname, '../tools/opendevv-graph-mcp.mjs')
const review = path.resolve(import.meta.dirname, '../tools/codehawk-ci.mjs')
const read = file => fs.readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))

// No inherited credentials, Git state, global hook configuration or live HTTP.
// Back every test with a fresh repository, including the simulated CI workspace.
function fixture(t) {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opendevv-cli-')))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const repo = path.join(temp, 'sample repo')
  const hooks = path.join(repo, 'local hooks')
  const generated = path.join(repo, '.opendevv')
  const calls = path.join(temp, 'http.log')
  fs.mkdirSync(repo)
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: temp, USERPROFILE: temp,
    GIT_CEILING_DIRECTORIES: temp, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: hooks,
    GIT_AUTHOR_NAME: 'Fixture', GIT_COMMITTER_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_EMAIL: 'test@example.invalid',
    TEST_CALL_LOG: calls,
  }
  // Replace the network boundary in the child process. Unexpected fetches are recorded
  // even if a caller catches the exception and falls back to an offline review.
  const guard = 'data:text/javascript,' + encodeURIComponent(`
    import { appendFileSync } from 'node:fs'
    globalThis.fetch = async (url, options) => {
      appendFileSync(process.env.TEST_CALL_LOG, JSON.stringify({url, method: options.method, body: options.body}) + '\\n')
      if (url !== 'https://api.anthropic.com/v1/messages') throw new Error('Unexpected network access')
      return Response.json({content: [{text:'Offline overview fixture.'}]})
    }
  `)
  function invoke(bin, args, { cwd = temp, input = '', vars, status = 0 } = {}) {
    const result = spawnSync(bin, args, {
      cwd, input, env: { ...env, ...vars }, encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024,
    })
    if (result.error) throw result.error
    assert.equal(result.status, status, result.stderr || 'Unexpected exit')
    return result
  }
  const git = (...args) => invoke('git', args, { cwd: repo }).stdout.trim()
  git('init', '--template=', '--quiet')
  function revision(source, parent) {
    fs.writeFileSync(path.join(repo, 'main.ts'), source)
    git('add', '--', 'main.ts')
    // Create fixture objects without invoking commit hooks or changing any user branch.
    return git('commit-tree', git('write-tree'), ...(parent ? ['-p', parent] : []), '-m', 'fixture')
  }
  const base = revision('export function formatName(name: string) { return name }\n')
  const head = revision('export function formatName(name: string) { return name.trim() }\n', base)
  const cli = (tool, args = [], options) => invoke(process.execPath, ['--import', guard, tool, '--repo', repo, ...args], options)
  return { temp, repo, hooks, generated, base, head, calls, cli }
}

test('index persists its cache and exports graph, report and contracts', t => {
  const { cli, generated, calls } = fixture(t)
  assert.match(cli(graph, ['--index-only']).stderr, /0 from cache/)
  const nodes = json(path.join(generated, 'graph.json')).nodes
  assert.ok(nodes.some(node => node.label === 'formatName' && node.source_file === 'main.ts'))
  assert.match(read(path.join(generated, 'GRAPH_REPORT.md')), /main\.ts/)
  assert.deepEqual(json(path.join(generated, 'contracts.json')).contracts, [])
  assert.match(cli(graph, ['--index-only']).stderr, /1 from cache/)
  assert.equal(fs.existsSync(path.join(generated, 'index.lock')), false)
  assert.equal(fs.existsSync(calls), false)
})

test('piped MCP serves queued reads and the final unterminated line before EOF', t => {
  const { cli } = fixture(t)
  const input = [
    { id: 1, method: 'initialize', params: {} },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    { id: 3, method: 'tools/call', params: { name: 'graph_report', arguments: {} } },
  ].map(message => JSON.stringify({ jsonrpc: '2.0', ...message })).join('\n')
  for (const args of [[], ['--watch']]) {
    const { stdout } = cli(graph, args, { input })
    const replies = stdout.trim().split('\n').map(line => JSON.parse(line))
    assert.deepEqual(replies.map(reply => reply.id), [1, 2, 3])
    assert.equal(replies[0].result.serverInfo.name, 'opendevv-graph')
    assert.ok(replies[1].result.tools.some(tool => tool.name === 'graph_report'))
    assert.match(replies[2].result.content[0].text, /main\.ts/)
  }
})

test('hook status creates nothing and leaves existing hooks untouched', t => {
  const { cli, generated, hooks } = fixture(t)
  assert.match(cli(graph, ['--hook-status']).stderr, /pre-commit +not installed/)
  assert.equal(fs.existsSync(hooks), false)
  fs.mkdirSync(hooks)
  const file = path.join(hooks, 'pre-commit')
  const script = '#!/bin/sh\necho checking\n'
  fs.writeFileSync(file, script)
  const before = fs.statSync(file)
  cli(graph, ['--hook-status'])
  assert.deepEqual(fs.readdirSync(hooks), ['pre-commit'])
  assert.equal(read(file), script)
  assert.equal(fs.statSync(file).mtimeMs, before.mtimeMs)
  assert.equal(fs.existsSync(generated), false)
})

test('managed blocks update and uninstall cleanly in a temporary hook directory', t => {
  const { cli, hooks } = fixture(t)
  fs.mkdirSync(hooks)
  const script = '#!/bin/sh\necho checking\n'
  const file = path.join(hooks, 'pre-commit')
  fs.writeFileSync(file, script, { mode: 0o755 })
  cli(graph, ['--install-hooks'])
  cli(graph, ['--install-hooks', '--strict'])
  assert.equal(read(file).split('# >>> opendevv-graph').length, 2)
  assert.match(cli(graph, ['--hook-status']).stderr, /pre-commit +installed \(strict\)/)
  cli(graph, ['--uninstall-hooks'])
  assert.deepEqual(fs.readdirSync(hooks), ['pre-commit'])
  assert.equal(read(file), script)
})

test('a rename preview or string-valued apply cannot change the workspace', t => {
  const { cli, repo } = fixture(t)
  const file = path.join(repo, 'main.ts')
  const baseline = read(file)
  const args = { symbol: 'formatName', newName: 'normalizeName' }
  const call = input => ['--call', 'graph_rename', JSON.stringify(input)]
  assert.match(cli(graph, call(args)).stdout, /normalizeName/)
  const invalid = cli(graph, call({ ...args, apply: 'false' }), { status: 1 })
  assert.equal(JSON.parse(invalid.stdout).error.code, -32602)
  assert.equal(read(file), baseline)
})

test('linked directories, generated files and hook targets are refused before mutation', t => {
  const { cli, generated, hooks, temp } = fixture(t)
  const outside = path.join(temp, 'outside')
  fs.mkdirSync(outside)
  const sentinel = path.join(outside, 'sentinel')
  fs.writeFileSync(sentinel, 'untouched')
  function refuse(link, target, args, type) {
    fs.symlinkSync(target, link, type)
    try {
      const result = cli(graph, args, { status: 1 })
      assert.match(result.stderr, /Refusing (symlink|linked)/)
      assert.ok(fs.lstatSync(link).isSymbolicLink())
      assert.equal(read(sentinel), 'untouched')
      assert.deepEqual(fs.readdirSync(outside), ['sentinel'])
    } finally {
      fs.unlinkSync(link)
    }
  }
  refuse(generated, outside, ['--index-only'], 'junction')
  fs.mkdirSync(generated)
  const cache = path.join(generated, 'cache')
  refuse(cache, outside, ['--index-only'], 'junction')
  for (const name of ['.gitignore', 'graph.json', 'GRAPH_REPORT.md', 'contracts.json', 'index.lock']) {
    refuse(path.join(generated, name), sentinel, ['--index-only'], 'file')
  }
  cli(graph, ['--index-only'])
  const entry = path.join(cache, fs.readdirSync(cache)[0])
  fs.unlinkSync(entry)
  refuse(entry, sentinel, ['--index-only'], 'file')

  refuse(hooks, outside, ['--install-hooks', '--force'], 'junction')
  fs.mkdirSync(hooks)
  refuse(path.join(hooks, 'post-rewrite'), sentinel, ['--install-hooks'], 'file')
  refuse(path.join(hooks, 'post-rewrite.pre-opendevv'), sentinel, ['--uninstall-hooks'], 'file')
  assert.deepEqual(fs.readdirSync(hooks), [])
})

test('review outputs reject symbolic and hard links before any optional model call', t => {
  const { temp, cli, base, head, calls } = fixture(t)
  const vars = { ANTHROPIC_API_KEY: 'offline', GITHUB_STEP_SUMMARY: path.join(temp, 'summary.md') }
  const args = ['--base', base, '--head', head, '--out', 'artifact.json', '--ai-overview']
  const sentinel = path.join(temp, 'outside.txt')
  fs.writeFileSync(sentinel, 'untouched')
  for (const name of ['codehawk-review.md', 'artifact.json', 'summary.md']) {
    const output = path.join(temp, name)
    for (const link of [fs.symlinkSync, fs.linkSync]) {
      link(sentinel, output)
      assert.match(cli(review, args, { vars, status: 1 }).stderr, /Refusing linked/)
      assert.equal(read(sentinel), 'untouched')
      fs.unlinkSync(output)
    }
  }
  assert.equal(fs.existsSync(calls), false)
})

test('CodeHawk stays local even with credentials and --no-post overrides every publication path', t => {
  const { temp, cli, base, head, calls } = fixture(t)
  const event = path.join(temp, 'event.json')
  const repo = { full_name: 'fixtures/sample' }
  const title = 'Trim the display name'
  fs.writeFileSync(event, JSON.stringify({ repository: repo, pull_request: {
    title, number: 42, head: { sha: head, repo }, base: { sha: base, repo },
  } }))
  const vars = {
    GITHUB_EVENT_PATH: event, GITHUB_TOKEN: 'offline', ANTHROPIC_API_KEY: 'offline',
    GITHUB_REPOSITORY: repo.full_name, GITHUB_STEP_SUMMARY: path.join(temp, 'summary.md'),
  }
  for (const args of [[], ['--publish', '--no-post'], ['--no-post', '--post', 'fixtures/sample#42']]) {
    cli(review, args, { vars })
    const report = json(path.join(temp, 'codehawk-review.json'))
    assert.equal(report.head, head)
    assert.equal(report.base, base)
    assert.equal(report.posted, false)
    assert.equal(report.body, read(path.join(temp, 'codehawk-review.md')))
    assert.ok(report.body.includes(title))
    assert.deepEqual(report.lines['main.ts'], [1])
  }
  cli(review, ['--post-from', 'codehawk-review.json', '--no-post'], { vars })
  assert.ok(read(vars.GITHUB_STEP_SUMMARY).includes(title))
  assert.equal(fs.existsSync(calls), false)
})

test('local dry run can emit JSON and a model overview requires both opt-in and a key', t => {
  const { cli, base, head, temp, calls } = fixture(t)
  const args = ['--base', base, '--head', head, '--out', 'review.json']
  const vars = { ANTHROPIC_API_KEY: 'offline' }
  assert.match(cli(review, args, { vars }).stdout, /CodeHawk graph review/)
  assert.equal(json(path.join(temp, 'review.json')).posted, false)
  assert.match(cli(review, [...args, '--ai-overview'], { status: 2 }).stderr, /requires ANTHROPIC_API_KEY/)
  assert.equal(fs.existsSync(calls), false)
  const result = cli(review, [...args, '--ai-overview'], { vars })
  assert.match(result.stdout, /Offline overview fixture/)
  const call = JSON.parse(read(calls))
  assert.equal(call.url, 'https://api.anthropic.com/v1/messages')
  assert.equal(call.method, 'POST')
  assert.match(JSON.parse(call.body).messages[0].content, /CodeHawk graph review/)
})
