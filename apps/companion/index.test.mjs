import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { createCompanion } from './index.mjs'

function fixture(t) {
  let code
  const companion = createCompanion({ announce: line => { code = line.split(' ').at(-1) } })
  t.after(() => companion.close())
  const send = async (route, body = {}, token, headers, remoteAddress = '127.0.0.1') => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    req.url = '/__opendevv/' + route
    req.method = 'POST'
    req.socket = { remoteAddress }
    req.headers = {
      host: '127.0.0.1:3001', origin: 'http://127.0.0.1:3001', 'sec-fetch-site': 'same-origin',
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
  assert.throws(() => createCompanion({ port: 9000 }), /3001/)
  const { send, companion } = fixture(t)
  for (let n = 0; n < 5; n++) assert.equal((await send('pair', { code: '' })).status, 401)
  assert.equal((await send('pair', { code: '' })).status, 429)
  assert.equal(await companion.handle({ url: '/' }, {}), false)
})
