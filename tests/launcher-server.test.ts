import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { get } from 'node:http'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, type TestContext } from 'node:test'
import { probePort } from '../apps/cli/lib/ports.mjs'
import { createTrialHandler as disabledTrial } from '../apps/cli/trial-stub'
import { createTrialHandler } from '../apps/trial/src/index'
import { call, prompt } from '../apps/trial/test/helpers'
import { startServer } from '../apps/web/start'

// Each server takes an ephemeral port, so the suite never touches 3000 or the
// development server on 3001. Launcher keys go to a disposable folder.
const state = await mkdtemp(join(tmpdir(), 'opendevv-state-'))
process.env.OPENDEVV_STATE_DIR = state
after(() => rm(state, { recursive: true, force: true }))

async function freePort() {
  const server = createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

async function site(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'opendevv-site-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'index.html'), '<!doctype html><title>OpenDevv</title>')
  await writeFile(join(root, 'routes.json'), JSON.stringify(['OpenDevv.dc.html']))
  await writeFile(join(root, 'bridge.js'), '// companion bridge')
  return root
}

function request(port: number, path: string, host = '127.0.0.1:' + port) {
  return new Promise<{ status?: number, body: string }>((resolve, reject) => {
    get({ host: '127.0.0.1', port, path, headers: { host }, agent: false }, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode, body }))
    }).on('error', reject)
  })
}

test('startServer serves the renderer on its port with a host allowlist built from it', async t => {
  const root = await site(t)
  const port = await freePort()
  t.mock.method(console, 'info', () => {})
  const server = await startServer({ root, port, browserOnly: true, version: '1.0.0' })
  t.after(() => server.stop())
  assert.deepEqual([server.url, server.port], ['http://127.0.0.1:' + port + '/', port])
  const home = await request(port, '/')
  assert.deepEqual([home.status, home.body], [200, '<!doctype html><title>OpenDevv</title>'])
  assert.equal((await request(port, '/', 'localhost:' + port)).status, 200)
  assert.equal((await request(port, '/', '127.0.0.1:3001')).status, 403)
  assert.equal((await request(port, '/tour/')).status, 404)
  assert.equal((await request(port, '/__opendevv/bridge.js')).status, 404)
  assert.equal(JSON.parse((await request(port, '/api/trial/status')).body).enabled, false)
  assert.equal(server.stop(), server.stop())
  await server.stop()
  await assert.rejects(request(port, '/'), { code: 'ECONNREFUSED' })
})

test('the companion shares the listener and serves the bridge from the given path', async t => {
  const root = await site(t)
  const port = await freePort()
  const lines: string[] = []
  t.mock.method(console, 'info', (line: string) => lines.push(line))
  const server = await startServer({ root, port, bridgePath: join(root, 'bridge.js'), version: '1.0.0' })
  t.after(() => server.stop())
  assert.match(lines[0], /^OpenDevv · One-time pairing code [A-F0-9]{12}$/)
  assert.equal(lines[1], 'OpenDevv · http://127.0.0.1:' + port)
  assert.deepEqual(await request(port, '/__opendevv/bridge.js'), { status: 200, body: '// companion bridge' })
  assert.equal((await request(port, '/__opendevv/bridge.js', '127.0.0.1:3001')).status, 403)
  // The identity challenge is answered ahead of the companion's routes.
  assert.equal(await probePort(port, { dir: state, mode: 'companion', version: '1.0.0' }), 'opendevv')
})

test('a launcher reuses a server only when it proves its key, mode and version', async t => {
  const root = await site(t)
  const port = await freePort()
  t.mock.method(console, 'info', () => {})
  const server = await startServer({ root, port, browserOnly: true, version: '9.9.9' })
  t.after(() => server.stop())
  const key = join(state, port + '.key')
  const secret = (await readFile(key, 'utf8')).trim()
  const challenge = '/__opendevv/identity?nonce=' + 'a'.repeat(64)
  const answer = await request(port, challenge)
  assert.equal(answer.status, 200)
  assert.deepEqual(Object.keys(JSON.parse(answer.body)).sort(), ['mode', 'proof', 'version'])
  assert.ok(!answer.body.includes(secret))
  for (const host of ['127.0.0.1:3001', 'attacker.example:' + port]) assert.equal((await request(port, challenge, host)).status, 403)
  const expected = { dir: state, mode: 'browser-only', version: '9.9.9' }
  assert.equal(await probePort(port, expected), 'opendevv')
  assert.equal(await probePort(port, { ...expected, mode: 'companion' }), 'other')
  assert.equal(await probePort(port, { ...expected, version: '9.9.8' }), 'other')
  assert.equal(await probePort(port, { ...expected, dir: root }), 'busy')
  await server.stop()
  assert.equal(existsSync(key), false)
})

test('startServer refuses port 3000 and rejects when its port is taken', async t => {
  const root = await site(t)
  const blocker = createServer()
  await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => blocker.close(resolve)))
  const { port } = blocker.address() as AddressInfo
  const lines: string[] = []
  t.mock.method(console, 'info', (line: string) => lines.push(line))
  await assert.rejects(startServer({ root, port: 3000, browserOnly: true, version: '1.0.0' }), /never uses port 3000/)
  await assert.rejects(startServer({ root, port, bridgePath: join(root, 'bridge.js'), version: '1.0.0' }), { code: 'EADDRINUSE' })
  await assert.rejects(startServer({ root: join(root, 'missing'), port, browserOnly: true, version: '1.0.0' }), { code: 'ENOENT' })
  // A server that never owned its port shows no pairing code and saves no key.
  assert.deepEqual(lines, [])
  assert.equal(existsSync(join(state, port + '.key')), false)
})

test('the launcher trial stub answers like a server whose trial is not configured', async () => {
  const configured = await createTrialHandler({}, async () => assert.fail('Unexpected upstream request'))
  const stub = await disabledTrial()
  const seen = (res: Awaited<ReturnType<typeof call>>) => ({ status: res.statusCode, headers: res.headers, body: res.text })
  const cases: [string, unknown?][] = [
    ['status'], ['status?view=1'], ['github/start'], ['github/callback?code=x'], ['logout', {}],
    ['invite', { code: 'x' }], ['v1/chat/completions', prompt],
  ]
  for (const [path, payload] of cases) {
    assert.deepEqual(seen(await call(stub, path, payload)), seen(await call(configured, path, payload)), path)
  }
  for (const url of ['/', '/api/trial-other', '/api/trials/status', '/__opendevv/pair']) {
    assert.equal(await stub({ url } as never, {} as never), await configured({ url } as never, {} as never))
  }
  await Promise.all([stub.close(), configured.close()])
  assert.deepEqual(seen(await call(stub, 'status')), seen(await call(configured, 'status')))
  assert.equal((await call(stub, 'status')).statusCode, 503)
})
