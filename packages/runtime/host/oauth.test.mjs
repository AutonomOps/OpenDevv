import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { createHost } from './index.mjs'

async function setup(t, options = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-oauth-'))
  const approvals = []
  const opened = []
  const host = createHost({
    pickFolder: async () => null, home,
    confirm: async (title, details) => { approvals.push({ title, details }); return options.answer ?? true },
    openExternal: 'openExternal' in options ? options.openExternal : async url => { opened.push(url); return true },
    limits: options.timeout ? { oauth: options.timeout } : {},
  })
  t.after(async () => { host.close(); await rm(home, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  return { host, call, approvals, opened }
}

/** One raw request, so a test controls the method and Host header and sees refused connections. */
function send(url, { method = 'GET', host } = {}) {
  const target = new URL(url)
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: target.hostname, port: target.port, path: target.pathname + target.search, method, agent: false,
      headers: host ? { host } : {},
    }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => resolve({ status: response.statusCode, body }))
    })
    request.on('error', reject)
    request.end()
  })
}

/** Connects and hangs up. A refused, unreachable or silent address rejects (silent ones after two seconds). */
const reach = (host, port) => new Promise((resolve, reject) => {
  const socket = net.connect({ host, port, timeout: 2000 }, () => { socket.destroy(); resolve(true) })
  socket.on('timeout', () => { socket.destroy(); reject(new Error('No answer from ' + host)) })
  socket.on('error', reject)
})

/** An authorization request as harness/src/mcp/oauth.ts builds it. Only redirect_uri and state matter to the host. */
function authorize(redirectUri, state = 'state-1') {
  const url = new URL('https://auth.fixture.test/authorize')
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', 'client')
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', state)
  return url.href
}

test('a sign-in asks first, then answers one GET with the expected state on 127.0.0.1 and closes', async t => {
  const { call, approvals, opened } = await setup(t)
  const { id, redirectUri } = await call('oauthListen', 'Linear')
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].details.server, 'Linear')
  const target = new URL(redirectUri)
  assert.equal(target.hostname, '127.0.0.1')
  assert.equal(target.pathname, '/callback')
  assert.ok(Number(target.port) > 0)
  const waiting = call('oauthWait', id)
  assert.equal(await call('oauthOpen', id, authorize(redirectUri)), true)
  assert.deepEqual(opened, [authorize(redirectUri)])
  const reply = await send(redirectUri + '?code=abc&state=state-1&iss=https%3A%2F%2Fauth.fixture.test')
  assert.equal(reply.status, 200)
  assert.match(reply.body, /You can close this tab/)
  assert.equal(await waiting, redirectUri + '?code=abc&state=state-1&iss=https%3A%2F%2Fauth.fixture.test')
  // Single use: the port is closed and the sign-in is gone once read.
  await assert.rejects(send(redirectUri + '?code=abc&state=state-1'), { code: 'ECONNREFUSED' })
  await assert.rejects(call('oauthWait', id), /Unknown or finished sign-in/)
})

test('a wrong state, path, method or Host header is refused and does not use the sign-in up', async t => {
  const { call } = await setup(t)
  const { id, redirectUri } = await call('oauthListen', 'Linear')
  const port = new URL(redirectUri).port
  const waiting = call('oauthWait', id)
  // Before the browser opens there is no state to match.
  assert.equal((await send(redirectUri + '?code=abc&state=')).status, 400)
  await call('oauthOpen', id, authorize(redirectUri, 'expected'))
  const forged = await send(redirectUri + '?code=abc&state=forged')
  assert.equal(forged.status, 400)
  assert.match(forged.body, /does not match/)
  assert.equal((await send(redirectUri + '?code=abc')).status, 400)
  assert.equal((await send(`http://127.0.0.1:${port}/other?state=expected`)).status, 404)
  assert.equal((await send(redirectUri + '?state=expected', { method: 'POST' })).status, 400)
  // A page on another name that resolves to 127.0.0.1 sends its own Host header (DNS rebinding).
  assert.equal((await send(redirectUri + '?state=expected', { host: `attacker.test:${port}` })).status, 400)
  assert.equal((await send(redirectUri + '?state=expected', { host: `localhost:${port}` })).status, 400)
  const reply = await send(redirectUri + '?code=abc&state=expected')
  assert.equal(reply.status, 200)
  assert.equal(new URL(await waiting).searchParams.get('code'), 'abc')
})

test('the callback listens on 127.0.0.1 only', async t => {
  const { call } = await setup(t)
  const { redirectUri } = await call('oauthListen', 'Linear')
  const { port } = new URL(redirectUri)
  assert.equal(await reach('127.0.0.1', port), true)
  await assert.rejects(reach('::1', port))
  // This computer's own addresses on other interfaces (link-local ones need a zone, so they are left out).
  const outside = Object.values(os.networkInterfaces()).flat().filter(item => item && !item.internal && !item.address.startsWith('fe80:'))
  for (const item of outside) await assert.rejects(reach(item.address, port), `listening on ${item.address}`)
})

test('an unused sign-in times out and closes its port', async t => {
  const { call } = await setup(t, { timeout: 120 })
  const { id, redirectUri } = await call('oauthListen', 'Linear')
  await assert.rejects(call('oauthWait', id), /timed out/)
  await assert.rejects(send(redirectUri + '?state=state-1'), { code: 'ECONNREFUSED' })
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri)), /Unknown or used sign-in/)
})

test('the browser opens once, over HTTPS, for this listener only', async t => {
  const { call, opened } = await setup(t)
  const { id, redirectUri } = await call('oauthListen', 'Linear')
  await assert.rejects(call('oauthOpen', id, authorize('http://127.0.0.1:1/callback')), /does not belong to this sign-in/)
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri, '')), /does not belong to this sign-in/)
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri).replace('https:', 'http:')), /must use HTTPS/)
  await assert.rejects(call('oauthOpen', id, 'file:///etc/passwd?state=x'), /must use HTTPS/)
  await assert.rejects(call('oauthOpen', id, 'javascript:alert(1)'), /must use HTTPS/)
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri) + '#,\\\\host\\share\\x.exe'), /must not have a fragment/)
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri) + '#'), /must not have a fragment/)
  await assert.rejects(call('oauthOpen', 'unknown', authorize(redirectUri)), /Unknown or used sign-in/)
  assert.deepEqual(opened, [])
  assert.equal(await call('oauthOpen', id, authorize(redirectUri)), true)
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri, 'other')), /Unknown or used sign-in/)
  assert.equal(opened.length, 1)
})

test('a declined approval opens no port, and a failed browser launch ends the sign-in', async t => {
  const declined = await setup(t, { answer: false })
  await assert.rejects(declined.call('oauthListen', 'Linear'), /declined/)
  await assert.rejects(declined.call('oauthListen', ''), /Name the server/)

  const failing = await setup(t, { openExternal: async () => false })
  const { id, redirectUri } = await failing.call('oauthListen', 'Linear')
  const waiting = failing.call('oauthWait', id)
  await assert.rejects(failing.call('oauthOpen', id, authorize(redirectUri)), /Could not open the browser/)
  await assert.rejects(waiting, /Could not open the browser/)
  await assert.rejects(send(redirectUri + '?state=state-1'), { code: 'ECONNREFUSED' })

  const without = await setup(t, { openExternal: undefined })
  const other = await without.call('oauthListen', 'Linear')
  await assert.rejects(without.call('oauthOpen', other.id, authorize(other.redirectUri)), /cannot open a browser/)
})

test('an error reply reaches the client, a late wait still reads the result, and cancel or close end a sign-in', async t => {
  const { host, call } = await setup(t)
  const denied = await call('oauthListen', 'Linear')
  await call('oauthOpen', denied.id, authorize(denied.redirectUri, 's'))
  const reply = await send(denied.redirectUri + '?error=access_denied&state=s')
  assert.equal(reply.status, 200)
  assert.match(reply.body, /did not finish/)
  // A companion can send the wait after the browser came back.
  assert.match(await call('oauthWait', denied.id), /error=access_denied/)

  const cancelled = await call('oauthListen', 'Linear')
  const waiting = call('oauthWait', cancelled.id)
  assert.equal(await call('oauthClose', cancelled.id), true)
  await assert.rejects(waiting, /cancelled/)
  await assert.rejects(send(cancelled.redirectUri + '?state=x'), { code: 'ECONNREFUSED' })

  const open = await Promise.all([1, 2, 3, 4].map(n => call('oauthListen', 'Server ' + n)))
  await assert.rejects(call('oauthListen', 'Server 5'), /Too many sign-ins/)
  const pending = call('oauthWait', open[0].id)
  host.close()
  await assert.rejects(pending, /OpenDevv closed/)
  for (const item of open) await assert.rejects(send(item.redirectUri + '?state=x'), { code: 'ECONNREFUSED' })
})

test('the operator sees the server address and the sign-in page origin before the browser opens', async t => {
  const { call, approvals, opened } = await setup(t)
  const { id, redirectUri } = await call('oauthListen', 'Linear', 'https://mcp.linear.example/mcp')
  assert.equal(approvals[0].details.address, 'https://mcp.linear.example/mcp')
  await call('oauthOpen', id, authorize(redirectUri))
  assert.equal(approvals.length, 2)
  assert.deepEqual(approvals[1].details, { server: 'Linear', address: 'https://mcp.linear.example/mcp', 'sign-in page': new URL(authorize(redirectUri)).origin })
  assert.equal(opened.length, 1)
})

test('a declined sign-in page opens nothing and ends the sign-in', async t => {
  let answers = [true, false]
  const { call, opened } = await setup(t, { get answer() { return answers.shift() } })
  const { id, redirectUri } = await call('oauthListen', 'Linear', 'https://mcp.linear.example/mcp')
  await assert.rejects(call('oauthOpen', id, authorize(redirectUri)))
  assert.deepEqual(opened, [])
  await assert.rejects(call('oauthWait', id), /not opened/)
})

test('sign-ins approved together still stop at four open callbacks', async t => {
  const { call } = await setup(t)
  const results = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(n => call('oauthListen', 'Server ' + n)))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 4)
  assert.match(results.find(r => r.status === 'rejected').reason.message, /Too many sign-ins/)
})
