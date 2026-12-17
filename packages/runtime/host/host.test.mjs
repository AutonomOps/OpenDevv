import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, mkdir, rm, symlink, readFile, writeFile, chmod, stat, rename, link } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHost } from './index.mjs'

async function setup(t, options = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-')))
  const project = path.join(root, 'workspace')
  const home = path.join(root, 'home')
  await mkdir(project)
  const host = createHost({ pickFolder: async () => project, confirm: async () => false, home, ...options })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  const token = await call('pickFolder')
  return { token, call, host, project, home, root }
}

test('project grants are scoped to one host and revoked on close', async t => {
  const { token, call, project, host } = await setup(t)
  const other = await setup(t)
  assert.equal(token.endsWith('/workspace'), true)
  assert.ok(!token.includes(project))
  assert.equal(await call('pickFolder'), token)
  await assert.rejects(call('scan', project), /grant access/)
  await assert.rejects(other.call('scan', token), /grant access/)
  await assert.rejects(call('constructor'), /Unsupported/)
  await assert.rejects(call('__proto__'), /Unsupported/)
  host.close()
  await assert.rejects(call('scan', token), /abort/i)
})

test('same-named projects have distinct ids, and reopening preserves identity without extending the grant', async t => {
  const { token, project, call } = await setup(t)
  const other = await setup(t)
  const id = await call('projectId', token)
  assert.match(id, /^native:[a-f0-9]{64}$/)
  assert.notEqual(id, await other.call('projectId', other.token))
  await assert.rejects(call('scan', id), /grant access/)
  await assert.rejects(other.call('projectId', token), /grant access/)

  const reopened = createHost({ pickFolder: async () => project })
  t.after(() => reopened.close())
  const grant = await reopened.invoke('pickFolder', [])
  assert.notEqual(grant, token)
  await writeFile(path.join(project, 'changed.txt'), 'new contents')
  assert.equal(await reopened.invoke('projectId', [grant]), id)
  await assert.rejects(reopened.invoke('scan', [token]), /grant access/)
})

test('replacing the chosen folder invalidates a grant even at the same path', async t => {
  const { token, call, project } = await setup(t)
  const id = await call('projectId', token)
  await rename(project, project + '-old')
  await mkdir(project)
  await assert.rejects(call('scan', token), /replaced/)
  await assert.rejects(call('writeFile', token, 'file', 'x'), /grant access/)
  await assert.rejects(call('projectId', token), /grant access/)
  assert.notEqual(await call('projectId', await call('pickFolder')), id)
})

test('read, write and delete reject protected paths, streams and traversal', async t => {
  const { token, call } = await setup(t)
  for (const rel of ['../out', '', '.', 'C:/system', '/etc/passwd', 'a//b', 'x\\..\\file', 'folder/file:secret',
    '.Git/config', '.git./hooks/app', '.env', 'key.pem', 'a/.env.local', '.opendevv/secrets.json', 'NUL', 'file\0.txt']) {
    for (const op of ['readFile', 'writeFile', 'deleteFile']) {
      await assert.rejects(call(op, token, rel, 'x'), /path/)
    }
  }
})

test('scan excludes symbolic links, hard links, protected files and generated directories', async t => {
  const { token, call, root, project } = await setup(t)
  const outside = path.join(root, 'outside')
  await mkdir(outside)
  const secret = path.join(outside, 'private')
  await writeFile(secret, 'sensitive')
  await symlink(outside, path.join(project, 'linked'), 'junction')
  await link(secret, path.join(project, 'hard'))
  await mkdir(path.join(project, 'dist'))
  await writeFile(path.join(project, 'dist', 'bundle'), 'asset')
  await writeFile(path.join(project, '.env'), 'sensitive')
  await writeFile(path.join(project, 'visible'), 'ok')
  assert.deepEqual(await call('scan', token), [{ path: 'visible', size: 2 }])
  for (const rel of ['linked/private', 'hard']) {
    for (const op of ['readFile', 'writeFile', 'deleteFile']) await assert.rejects(call(op, token, rel, 'x'))
  }
  assert.equal(await readFile(secret, 'utf8'), 'sensitive')
})

test('new files and atomic replacement preserve raw text, encoding and permissions', async t => {
  const { call, token, project } = await setup(t)
  const file = path.join(project, 'sub', 'program')
  const value = '\uFEFFhello\r\n'
  assert.equal(await call('writeFile', token, 'sub/program', value), true)
  await chmod(file, 0o755)
  assert.equal(await call('readFile', token, 'sub/program'), value)
  assert.equal(await call('writeFile', token, 'sub/program', value + 'again'), true)
  assert.equal(await readFile(file, 'utf8'), value + 'again')
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o755)
  assert.equal(await call('deleteFile', token, 'sub/program'), true)
  assert.deepEqual(await call('scan', token), [])
})

test('invalid UTF-8 and concurrent disk changes are never overwritten', async t => {
  const { call, token, project } = await setup(t)
  const file = path.join(project, 'test')
  await writeFile(file, Buffer.from([0xff, 0xfe]))
  await assert.rejects(call('readFile', token, 'test'))
  await assert.rejects(call('writeFile', token, 'test', 'new'), /never read/)
  await writeFile(file, 'old')
  await call('readFile', token, 'test')
  await writeFile(file, 'edited outside')
  await assert.rejects(call('writeFile', token, 'test', 'clobber'), /changed/)
  await assert.rejects(call('deleteFile', token, 'test'), /changed/)
  assert.equal(await readFile(file, 'utf8'), 'edited outside')
})

test('project data cannot traverse paths or collide through punctuation', async t => {
  const { call } = await setup(t)
  await call('save', 'local:one', 'memory', ['first'])
  await call('save', 'local/one', 'memory', ['second'])
  assert.deepEqual(await call('load', 'local:one', 'memory'), ['first'])
  assert.deepEqual(await call('load', 'local/one', 'memory'), ['second'])
  assert.equal(await call('load', '../root', 'memory'), null)
  await assert.rejects(call('save', 'proj', '../target', []), /Unknown project store/)
})

test('session secrets stay in memory and can be explicitly erased', async t => {
  const { call, home } = await setup(t)
  await call('setSecret', 'provider', 'secret')
  assert.equal(await call('getSecret', 'provider'), 'secret')
  await assert.rejects(stat(path.join(home, 'secrets.json')), { code: 'ENOENT' })
  await call('setSecret', 'provider', '')
  assert.equal(await call('getSecret', 'provider'), '')
})

test('asynchronous keychain cipher is required for persistence, including concurrent saves', async t => {
  const { call, home } = await setup(t, {
    vault: {
      encrypt: async input => Buffer.from(input.split('').reverse().join('')),
      decrypt: async bytes => bytes.toString().split('').reverse().join(''),
    },
  })
  await Promise.all([call('setSecret', 'provider', 'value-one'), call('setSecret', 'other', 'value-two')])
  assert.equal(await call('getSecret', 'provider'), 'value-one')
  assert.equal(await call('getSecret', 'other'), 'value-two')
  const saved = await readFile(path.join(home, 'secrets.json'), 'utf8')
  assert.doesNotMatch(saved, /value-one|value-two/)
})

test('shell execution requires a new operator decision for every command', async t => {
  const seen = []
  const { call, token, project } = await setup(t, {
    confirm: async (title, details) => { seen.push({ title, details }); return seen.length === 1 },
  })
  const command = 'echo local-project'
  assert.match((await call('exec', token, command)).stdout, /local-project/)
  assert.deepEqual(seen[0].details, { cwd: project, command })
  await assert.rejects(call('exec', token, command), /declined/)
  await assert.rejects(call('exec', token, 'echo \x1bhidden'), /readable/)
  assert.equal(seen.length, 2)
})

test('subscription discovery reports executables without accepting arbitrary commands', async t => {
  const { call } = await setup(t)
  const detected = await call('detect')
  assert.deepEqual(Object.keys(detected).sort(), ['claude-code', 'codex'])
  assert.ok(Object.values(detected).every(value => typeof value === 'boolean'))
  await assert.rejects(call('run', 'sh', { prompt: 'hello' }), /Unknown/)
  // A sole remaining grant cannot authorize a sandbox or an unrelated tab.
  await assert.rejects(call('run', 'codex', { prompt: 'hello' }), /grant access/)
  await assert.rejects(call('run', 'codex', { prompt: 'hello', root: '/invalid' }), /grant access/)
})

test('stopping during approval blocks execution even if the operator approves late', async t => {
  const started = Promise.withResolvers()
  const decision = Promise.withResolvers()
  const { call, token, project } = await setup(t, {
    confirm: async () => { started.resolve(); return decision.promise },
  })
  const pending = call('exec', token, 'echo late > late.txt', 'ask')
  await started.promise
  assert.equal(await call('cancel', 'ask'), true)
  decision.resolve(true)
  await assert.rejects(pending, /abort/i)
  await assert.rejects(stat(path.join(project, 'late.txt')), { code: 'ENOENT' })
  assert.equal(await call('cancel', 'ask'), false)
})

test('closing one host cancels its process without touching another host with the same request id', { skip: process.platform === 'win32' }, async t => {
  const started = Promise.withResolvers()
  const left = await setup(t, { confirm: async () => { started.resolve(); return true } })
  const right = await setup(t, { confirm: async () => true })
  const pending = left.call('exec', left.token, 'sleep 60', 'run')
  await started.promise
  const result = await right.call('exec', right.token, 'echo independent', 'run')
  assert.match(result.stdout, /independent/)
  left.host.close()
  await assert.rejects(pending, /abort/i)
  assert.equal(await right.call('cancel', 'run'), false)
})

test('cancel interrupts a child process and clears its request identifier', { skip: process.platform === 'win32' }, async t => {
  const { call, token } = await setup(t, { confirm: async () => true })
  const pending = call('exec', token, 'sleep 60', 'job')
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(await call('cancel', 'job'), true)
  await assert.rejects(pending, /abort/i)
  assert.equal(await call('cancel', 'job'), false)
})

test('the network gateway restricts custom origins, credentials, redirects and forged headers', async t => {
  const sent = []
  const { call } = await setup(t, {
    transport: async (url, options) => {
      sent.push({ url, options })
      return new Response('hello', { status: 201, headers: { 'set-cookie': 'session=x', 'x-request': 'a' } })
    },
  })
  for (const url of ['file:///test', 'http://example.org', 'https://a:b@example.org', 'http://127.0.0.1:3001']) {
    await assert.rejects(call('fetch', url))
  }
  await assert.rejects(call('fetch', 'https://other.example/model'), /declined/)
  await assert.rejects(call('fetch', 'https://api.openai.com', { headers: { Host: 'other' } }), /header/)
  const result = await call('fetch', 'https://api.openai.com/v1/models')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].options.credentials, 'omit')
  assert.equal(sent[0].options.redirect, 'error')
  assert.equal(result.status, 201)
  assert.equal(result.body, 'hello')
  assert.equal(result.headers['set-cookie'], undefined)
  assert.equal(result.headers['x-request'], 'a')
})

test('the network gateway refuses the port of the companion that owns the host', async t => {
  const { call } = await setup(t, { companionPort: 3055, transport: async () => new Response('unreachable') })
  for (const url of ['http://127.0.0.1:3055/__opendevv/pair', 'http://localhost:3055/', 'http://127.0.0.1:3001/']) {
    await assert.rejects(call('fetch', url), /companion/)
  }
})

test('custom model and MCP approvals apply only to one exact origin', async t => {
  const origins = []
  const { call } = await setup(t, {
    confirm: async (_title, details) => { origins.push(details.origin); return true },
    transport: async () => new Response('ok'),
  })
  for (const route of ['11434/v1/models', '11434/v1/chat/completions', '11435/mcp']) {
    await call('fetch', 'http://localhost:' + route)
  }
  assert.deepEqual(origins, ['http://localhost:11434', 'http://localhost:11435'])
})

test('duplicate network jobs are refused and host shutdown aborts in-flight requests', async t => {
  const { call, host } = await setup(t, {
    transport: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }),
  })
  const pending = call('fetch', 'https://api.github.com', { requestId: 'demo' })
  await assert.rejects(call('fetch', 'https://api.github.com', { requestId: 'demo' }), /duplicate/)
  host.close()
  await assert.rejects(pending, /abort/i)
})

test('approved shell commands receive no inherited trial, API or miscellaneous credentials', async t => {
  const { call, token } = await setup(t, { confirm: async () => true })
  const keys = ['OPENDEVV_TRIAL_SECRET', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GITHUB_TOKEN', 'OTHER_CREDENTIAL']
  const original = keys.map(key => process.env[key])
  try {
    for (const key of keys) process.env[key] = 'opendevv-private-canary'
    const command = process.platform === 'win32' ? 'set' : 'env'
    const result = await call('exec', token, command)
    assert.equal(result.code, 0)
    assert.doesNotMatch(result.stdout, /opendevv-private-canary/)
  } finally {
    keys.forEach((key, i) => {
      if (original[i] == null) delete process.env[key]
      else process.env[key] = original[i]
    })
  }
})

test('only opted-in hosts can open streams and the ordinary gateway rules still apply', async t => {
  const url = 'https://api.openai.com/v1/responses'
  const options = { requestId: 'demo' }
  const companion = await setup(t)
  await assert.rejects(companion.call('openStream', url, options), /Unsupported/)
  const { call } = await setup(t, {
    streaming: true,
    transport: async (_url, init) => {
      assert.equal(init.redirect, 'error')
      assert.equal(init.credentials, 'omit')
      return new Response('OK', { headers: { 'set-cookie': 'secret', 'x-trace': 'hello' } })
    },
  })
  await assert.rejects(call('openStream', url, {}), /request ID/)
  await assert.rejects(call('openStream', 'https://other.invalid', options), /declined/)
  await assert.rejects(call('openStream', 'http://127.0.0.1:3001', options), /companion/)
  await assert.rejects(call('openStream', url, { ...options, headers: { Cookie: 'secret' } }), /header/)
  const head = await call('openStream', url, options)
  assert.equal(head.headers['set-cookie'], undefined)
  assert.equal(head.headers['x-trace'], 'hello')
  assert.equal(head.hasBody, true)
  await assert.rejects(call('fetch', url, options), /duplicate/)
  assert.deepEqual(await call('readStream', 'demo'), new TextEncoder().encode('OK'))
  assert.equal(await call('readStream', 'demo'), null)
  assert.equal(await call('cancel', 'demo'), false)
  assert.equal((await call('fetch', url, options)).body, 'OK')
})

test('an unread or pending stream belongs to one host and closes on cancellation or shutdown', async t => {
  let cancelled = 0
  const options = {
    streaming: true,
    transport: async url => new Response(new ReadableStream({
      start(controller) {
        if (url.pathname === '/unread') controller.enqueue(new Uint8Array(1))
      },
      cancel() { cancelled++ },
    })),
  }
  const a = await setup(t, options)
  const b = await setup(t, options)
  const open = host => host.call('openStream', 'https://api.openai.com', { requestId: 'same' })
  await open(a)
  await assert.rejects(b.call('readStream', 'same'), /Unknown/)
  await b.call('openStream', 'https://api.openai.com/unread', { requestId: 'same' })
  const pending = a.call('readStream', 'same')
  await assert.rejects(a.call('readStream', 'same'), /busy/)
  assert.equal(await a.call('cancel', 'same'), true)
  await assert.rejects(pending, /abort/i)
  assert.equal(cancelled, 1)
  assert.equal(await a.call('cancel', 'same'), false)
  b.host.close()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cancelled, 2)
})

test('stream limit accumulates across reads and releases the job after overflow', async t => {
  const { call } = await setup(t, {
    streaming: true,
    transport: async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(1))
        controller.enqueue(new Uint8Array(16 * 1024 * 1024))
      },
    })),
  })
  await call('openStream', 'https://api.openai.com', { requestId: 'large' })
  assert.equal((await call('readStream', 'large')).length, 1)
  await assert.rejects(call('readStream', 'large'), /16 MiB/)
  assert.equal(await call('cancel', 'large'), false)
})
