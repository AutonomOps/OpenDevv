import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createIdentity } from '../lib/identity.mjs'
import { checkPort, probePort, readLastPort, rememberPort, reuseOrStart } from '../lib/ports.mjs'

// Every server here takes an ephemeral port. The suite never binds or probes
// 3000, and it reaches 3001 only through injected probes. Keys and the last
// port go to disposable folders, never to the user's state folder.
function listen(t, handler) {
  const server = createServer(handler)
  t.after(() => {
    server.closeAllConnections()
    return new Promise(resolve => server.close(resolve))
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
}

async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'opendevv-state-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

// A stand-in for a running OpenDevv: it saves its key and answers challenges.
async function opendevv(t, dir, { mode = 'companion', version = '1.0.0' } = {}) {
  const requests = []
  let identity
  const port = await listen(t, (req, res) => {
    requests.push([req.url, req.headers.host, req.headers.connection])
    if (!identity.handle(req, res)) res.end()
  })
  identity = createIdentity({ port, mode, version, dir })
  await identity.publish()
  return { port, requests }
}

// A key left by an earlier OpenDevv on the same port.
const staleKey = (dir, port) => writeFile(join(dir, port + '.key'), randomBytes(32).toString('hex') + '\n', { mode: 0o600 })
const taken = port => Object.assign(new Error('listen EADDRINUSE 127.0.0.1:' + port), { code: 'EADDRINUSE' })
const failure = (port, code) => Object.assign(new Error('listen ' + code + ' 127.0.0.1:' + port), { code })

test('checkPort refuses port 3000 and anything outside 1024 to 65535', () => {
  for (const value of [3000, '3000', '03000']) assert.throws(() => checkPort(value), /never uses port 3000/)
  for (const value of [0, 80, 1023, 65536, 3001.5, -1, '', '30a1', ' 3001', 'abc', null, undefined]) {
    assert.throws(() => checkPort(value), RangeError, String(value))
  }
  assert.equal(checkPort('3055'), 3055)
  assert.equal(checkPort(3001), 3001)
  assert.equal(checkPort(65535), 65535)
})

test('probePort trusts only a listener that proves the key saved for its port', async t => {
  const dir = await folder(t)
  const expected = { dir, mode: 'companion', version: '1.0.0' }
  const { port, requests } = await opendevv(t, dir)
  assert.equal(await probePort(port, expected), 'opendevv')
  // The probe matches the server's host allowlist and keeps no connection open.
  assert.equal(requests.length, 1)
  assert.match(requests[0][0], /^\/__opendevv\/identity\?nonce=[a-f0-9]{64}$/)
  assert.deepEqual(requests[0].slice(1), ['127.0.0.1:' + port, 'close'])
  assert.equal(await probePort(port, expected), 'opendevv')
  assert.notEqual(requests[1][0], requests[0][0], 'Each probe sends a fresh nonce')

  // The old fingerprint and a made-up answer prove nothing, even on a port
  // whose earlier OpenDevv left its key behind.
  const routes = await listen(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(['Docs.dc.html', 'OpenDevv.dc.html']))
  })
  const forged = await listen(t, (_req, res) => res.end(JSON.stringify({ mode: 'companion', version: '1.0.0', proof: 'ab'.repeat(32) })))
  for (const other of [routes, forged]) await staleKey(dir, other)
  const text = await listen(t, (_req, res) => res.end('OpenDevv.dc.html'))
  const missing = await listen(t, (_req, res) => { res.writeHead(404); res.end() })
  const silent = await listen(t, () => {})
  for (const other of [routes, forged, text, missing]) assert.equal(await probePort(other, expected), 'busy')
  assert.equal(await probePort(silent, { ...expected, timeout: 200 }), 'busy')
})

test('a listener that relays the challenge to a real OpenDevv is not trusted', async t => {
  const dir = await folder(t)
  const real = await opendevv(t, dir)
  const relay = await listen(t, (req, res) => {
    get({ host: '127.0.0.1', port: real.port, path: req.url, agent: false }, answer => answer.pipe(res))
  })
  await staleKey(dir, relay)
  assert.equal(await probePort(relay, { dir, mode: 'companion', version: '1.0.0' }), 'busy')
  assert.equal(real.requests.length, 1, 'The relay reached the real server')
})

test('only an OpenDevv of the same mode and version is reused', async t => {
  const dir = await folder(t)
  const { port } = await opendevv(t, dir, { mode: 'companion', version: '1.0.0' })
  assert.equal(await probePort(port, { dir, mode: 'browser-only', version: '1.0.0' }), 'other')
  assert.equal(await probePort(port, { dir, mode: 'companion', version: '1.1.0' }), 'other')
  const start = async candidate => ({ candidate })
  assert.deepEqual(await reuseOrStart({ port, dir, mode: 'companion', version: '1.0.0', start }), { port, reused: true })
  await assert.rejects(reuseOrStart({ port, dir, mode: 'browser-only', version: '1.0.0', start }),
    /Port \d+ runs another version or mode of OpenDevv/)
  await assert.rejects(reuseOrStart({ port, dir, mode: 'companion', version: '1.1.0', start }), /another version or mode/)
  const result = await reuseOrStart({ probe: async candidate => ({ 3001: 'other', 3002: 'other' })[candidate] ?? 'free', start })
  assert.deepEqual(result, { port: 3003, reused: false, server: { candidate: 3003 } })
})

test('a port with no listener probes as free', async () => {
  const server = createServer()
  const port = await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
  await new Promise(resolve => server.close(resolve))
  assert.equal(await probePort(port), 'free')
})

test('by default an OpenDevv on 3001 is reused and nothing new is bound', async () => {
  const probed = []
  const result = await reuseOrStart({
    probe: async port => { probed.push(port); return port === 3001 ? 'opendevv' : 'free' },
    start: async port => assert.fail('Unexpected start on ' + port),
  })
  assert.deepEqual(result, { port: 3001, reused: true })
  assert.deepEqual(probed, [3001])
})

test('without OpenDevv on 3001 the first free port from 3002 starts, skipping races', async () => {
  const states = { 3001: 'free', 3002: 'busy', 3003: 'free', 3004: 'free' }
  const started = []
  const result = await reuseOrStart({
    probe: async port => states[port] ?? 'busy',
    start: async port => {
      started.push(port)
      if (port === 3003) throw taken(port)
      return { port }
    },
  })
  assert.deepEqual(result, { port: 3004, reused: false, server: { port: 3004 } })
  // 3001 is free here, yet it belongs to the development server.
  assert.deepEqual(started, [3003, 3004])
})

test('an OpenDevv already serving a fallback port is reused', async () => {
  const result = await reuseOrStart({
    probe: async port => ({ 3001: 'busy', 3002: 'busy', 3003: 'opendevv' })[port] ?? 'free',
    start: async port => assert.fail('Unexpected start on ' + port),
  })
  assert.deepEqual(result, { port: 3003, reused: true })
})

test('an explicit port is the only candidate', async () => {
  const start = async port => ({ port })
  assert.deepEqual(await reuseOrStart({ port: '3055', probe: async () => 'opendevv', start }), { port: 3055, reused: true })
  assert.deepEqual(await reuseOrStart({ port: 3055, probe: async () => 'free', start }),
    { port: 3055, reused: false, server: { port: 3055 } })
  assert.deepEqual(await reuseOrStart({ port: 3001, probe: async () => 'free', start }),
    { port: 3001, reused: false, server: { port: 3001 } })
  await assert.rejects(reuseOrStart({ port: 3055, probe: async () => 'busy', start }), /Port 3055 is in use/)
  await assert.rejects(reuseOrStart({ port: 3055, probe: async () => 'free', start: async () => { throw taken(3055) } }),
    /Port 3055 is in use/)
  const denied = Object.assign(new Error('listen EACCES'), { code: 'EACCES' })
  await assert.rejects(reuseOrStart({ port: 3055, probe: async () => 'free', start: async () => { throw denied } }), /EACCES/)
  await assert.rejects(reuseOrStart({
    port: 3000, probe: async () => assert.fail('3000 was probed'), start: async () => assert.fail('3000 was bound'),
  }), /3000/)
})

test('a full fallback range is reported', async () => {
  await assert.rejects(reuseOrStart({ probe: async () => 'busy', start: async () => assert.fail() }), /3002 to 3099/)
})

test('automatic ports that the system reserves are skipped, a chosen port is not', async () => {
  const started = []
  const result = await reuseOrStart({
    probe: async port => port === 3001 ? 'busy' : 'free',
    start: async port => {
      started.push(port)
      if (port === 3002) throw failure(port, 'EACCES')
      if (port === 3003) throw failure(port, 'EADDRNOTAVAIL')
      return { port }
    },
  })
  assert.deepEqual(result, { port: 3004, reused: false, server: { port: 3004 } })
  assert.deepEqual(started, [3002, 3003, 3004])
  for (const code of ['EACCES', 'EADDRNOTAVAIL']) {
    await assert.rejects(reuseOrStart({ port: 3055, probe: async () => 'free', start: async port => { throw failure(port, code) } }),
      new RegExp(code))
  }
  await assert.rejects(reuseOrStart({ probe: async () => 'free', start: async port => { throw failure(port, 'EACCES') } }),
    /Ports 3002 to 3099 are in use or reserved/)
  await assert.rejects(reuseOrStart({ probe: async () => 'free', start: async port => { throw failure(port, 'EPERM') } }), /EPERM/)
})

test('the port used last is tried right after 3001, once', async () => {
  const probed = []
  const result = await reuseOrStart({
    last: 3007,
    probe: async port => { probed.push(port); return port === 3001 ? 'busy' : 'free' },
    start: async port => ({ port }),
  })
  assert.deepEqual(result, { port: 3007, reused: false, server: { port: 3007 } })
  assert.deepEqual(probed, [3001, 3007])
  const order = []
  await assert.rejects(reuseOrStart({ last: 3007, probe: async port => { order.push(port); return 'busy' }, start: async () => assert.fail() }))
  assert.deepEqual(order.slice(0, 4), [3001, 3007, 3002, 3003])
  assert.deepEqual([order.length, new Set(order).size], [99, 99])
  // Only a fallback port counts as the last port, and an explicit port wins.
  for (const last of [3000, 3001, 3100, 30070, '3007', undefined]) {
    const seen = []
    await reuseOrStart({ last, probe: async port => { seen.push(port); return port === 3001 ? 'busy' : 'free' }, start: async port => ({ port }) })
    assert.deepEqual(seen, [3001, 3002], String(last))
  }
  assert.equal((await reuseOrStart({ port: 3055, last: 3007, probe: async () => 'free', start: async port => ({ port }) })).port, 3055)
})

test('the last port is remembered only for fallback ports', async t => {
  const dir = await folder(t)
  assert.equal(await readLastPort(dir), undefined)
  await rememberPort(dir, 3007)
  assert.equal(await readLastPort(dir), 3007)
  for (const port of [3000, 3001, 3100, 8080]) await rememberPort(dir, port)
  assert.equal(await readLastPort(dir), 3007)
  for (const text of ['3000\n', '3001', 'not a port', '']) {
    await writeFile(join(dir, 'last-port'), text)
    assert.equal(await readLastPort(dir), undefined, text)
  }
  const nested = join(dir, 'nested', 'state')
  await rememberPort(nested, 3010)
  assert.equal(await readLastPort(nested), 3010)
  if (process.platform !== 'win32') assert.equal((await stat(nested)).mode & 0o777, 0o700)
})
