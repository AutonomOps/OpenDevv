import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { createCompanion } from './index.mjs'

function fixture(t, port, controls) {
  let code
  const companion = createCompanion({ port, announce: line => { code = line.split(' ').at(-1) }, ...(controls && { controls }) })
  t.after(() => companion.close())
  const address = '127.0.0.1:' + (port ?? 3001)
  const send = async (route, body = {}, token, headers, remoteAddress = '127.0.0.1') => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    req.url = '/__opendevv/' + route
    req.method = 'POST'
    req.socket = { remoteAddress }
    req.headers = {
      host: address, origin: 'http://' + address, 'sec-fetch-site': 'same-origin',
      'content-type': 'application/json', authorization: 'Bearer ' + token, ...headers,
    }
    let status, data
    const handled = await companion.handle(req, {
      setHeader() {}, writeHead(value) { status = value }, end(value) { data = JSON.parse(value) },
    })
    assert.equal(handled, true)
    return { status, ...data }
  }
  const pair = () => send('pair', { code })
  return { send, code, pair, companion }
}

test('pairing code is one-use and rotating tokens invalidate old grants', async t => {
  const { send, pair, code } = fixture(t)
  assert.match(code, /^[A-F0-9]{12}$/)
  const session = (await pair()).value
  assert.equal((await send('pair', { code })).status, 401)
  const other = (await send('resume', {}, session.token)).value
  assert.notEqual(session.token, other.token)
  assert.equal((await send('resume', {}, session.token)).status, 401)
  assert.equal((await send('disconnect', {}, other.token)).value, true)
  assert.equal((await send('resume', {}, other.token)).status, 401)
})

test('web host rejects cross-origin, rebinding, non-local and unauthenticated requests', async t => {
  const { send, code, pair } = fixture(t)
  for (const headers of [
    { host: 'attacker.example:3001' }, { origin: 'null' }, { origin: 'http://127.0.0.1:9000' },
    { 'content-type': 'text/plain' }, { 'sec-fetch-site': 'cross-site' },
  ]) assert.equal((await send('pair', { code }, null, headers)).status, 403)
  assert.equal((await send('pair', { code }, null, {}, '192.0.2.1')).status, 403)
  assert.equal((await send('invoke', { method: 'detect', args: [] })).status, 401)
  const { token } = (await pair()).value
  assert.equal((await send('resume', {}, token, { host: 'localhost:3001', origin: 'http://localhost:3001' })).status, 401)
})

test('a new pairing revokes old access and clears ephemeral credentials', async t => {
  const { pair, send, companion } = fixture(t)
  const { token } = (await pair()).value
  const invoke = (token, method, ...args) => send('invoke', { method, args }, token)
  assert.equal((await invoke(token, 'setSecret', 'test', 'temporary')).value, true)
  assert.equal((await invoke(token, 'getSecret', 'test')).value, 'temporary')
  const next = (await pair()).value
  assert.equal((await invoke(token, 'getSecret', 'test')).status, 401)
  assert.equal((await invoke(next.token, 'getSecret', 'test')).value, '')
  assert.equal((await invoke(next.token, 'rawInvoke')).status, 400)
  companion.close()
  assert.equal((await invoke(next.token, 'detect')).status, 403)
})

test('failed pairing attempts are throttled without opening another listener', async t => {
  assert.throws(() => createCompanion({ port: 3000 }), /3000/)
  assert.throws(() => createCompanion({ port: 80 }), /1024/)
  const { send, companion } = fixture(t)
  for (let n = 0; n < 5; n++) assert.equal((await send('pair', { code: '' })).status, 401)
  assert.equal((await send('pair', { code: '' })).status, 429)
  assert.equal(await companion.handle({ url: '/' }, {}), false)
})

test('a launcher port gets its own host allowlist and bridge location', async t => {
  const { send, pair, code } = fixture(t, 3055)
  for (const headers of [
    { host: '127.0.0.1:3001', origin: 'http://127.0.0.1:3001' }, { host: 'localhost:3055', origin: 'http://127.0.0.1:3055' },
  ]) assert.equal((await send('pair', { code }, null, headers)).status, 403)
  const { token } = (await pair()).value
  assert.equal((await send('resume', {}, token, { host: 'localhost:3055', origin: 'http://localhost:3055' })).status, 401)
  assert.equal((await send('disconnect', {}, token)).value, true)

  const folder = await mkdtemp(join(tmpdir(), 'opendevv-bridge-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  await writeFile(join(folder, 'bridge.js'), '// bridge')
  const companion = createCompanion({ port: 3055, announce() {}, bridge: join(folder, 'bridge.js') })
  t.after(() => companion.close())
  let status, script
  await companion.handle({
    url: '/__opendevv/bridge.js', method: 'GET', socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:3055' },
  }, { setHeader() {}, writeHead(value) { status = value }, end(value) { script = String(value) } })
  assert.deepEqual([status, script], [200, '// bridge'])
})

test('the companion refuses to hand Explorer an address it would split, without starting anything', async () => {
  const { openExternal } = await import('./operator.mjs')
  assert.equal(await openExternal('https://auth.example/authorize?state=a,b', 'win32'), false)
})

test('an operation that fails is an answer, and only a call no operation takes is a bad request', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'opendevv-companion-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { send, pair } = fixture(t, undefined, { pickFolder: async () => dir, confirm: async () => false })
  const { token } = (await pair()).value
  const invoke = (method, ...args) => send('invoke', { method, args }, token)
  const root = (await invoke('pickFolder')).value
  // The page reads a file it is about to create to check nobody else did: the browser logged a 400 for each one.
  const probe = await invoke('readFile', root, 'index.html')
  assert.deepEqual(probe, { status: 200, error: 'File does not exist.' })
  assert.equal((await invoke('writeFile', root, 'index.html', '<h1>Hi</h1>')).value, true)
  assert.equal((await invoke('readFile', root, 'index.html')).value, '<h1>Hi</h1>')
  assert.deepEqual(await invoke('readFile', root, '.env'), { status: 200, error: 'Invalid or protected workspace path.' })
  const unknown = await invoke('rawInvoke')
  assert.equal(unknown.status, 400)
  assert.match(unknown.error, /^Unsupported native operation rawInvoke: no such operation/)
  const many = await invoke('readFile', root, 'a', 'b', 'c')
  assert.equal(many.status, 400)
  assert.match(many.error, /at most 3 arguments/)
  assert.equal((await send('invoke', { method: 'readFile', args: 'index.html' }, token)).status, 400)
})
