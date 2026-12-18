import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { McpOAuth, type TokenStore } from '../packages/harness/src/mcp/oauth'
import { mcpOAuth, withOAuth } from '../packages/renderer/src/store/mcpAuth'
import { McpClient } from '../packages/harness/src/mcp'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { createStore } from '../packages/runtime/host/store.mjs'

/* Refreshing one server's tokens from several places at once: two desktop windows (two token sources sharing the
 * host vault and its per-key lock), and a sign-in that finishes while a refresh is out. The authorization server
 * rotates refresh tokens, so a second use of an old one is refused. Everything here is in process. */

const ISSUER = 'https://as.example'
const SERVER = 'https://mcp.example/mcp'
const KEY = 'mcp:oauth:m_one'
const tick = () => new Promise(resolve => setTimeout(resolve, 2))
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A rotating authorization server. `hold` delays every token reply, `holdSecond` only the second one. */
function server() {
  const state = { live: 'R1', n: 1, refreshes: 0, hold: null as null | Promise<unknown>, holdSecond: null as null | Promise<unknown> }
  const fetch = async (url: string, init: any = {}) => {
    await tick()
    if (url.includes('/.well-known/')) {
      return json({ issuer: ISSUER, authorization_endpoint: ISSUER + '/authorize', token_endpoint: ISSUER + '/token', code_challenge_methods_supported: ['S256'] })
    }
    const form = new URLSearchParams(init.body)
    state.refreshes++
    if (state.hold) await state.hold
    if (state.refreshes === 2 && state.holdSecond) await state.holdSecond
    if (form.get('refresh_token') !== state.live) return json({ error: 'invalid_grant' }, 400)
    state.live = 'R' + ++state.n
    return json({ access_token: 'T' + state.n, refresh_token: state.live, token_type: 'Bearer', expires_in: 3600 })
  }
  return { state, fetch }
}

const record = (tokens: Record<string, unknown>, scope = 'read') =>
  JSON.stringify({ resource: SERVER, issuer: ISSUER, client: { client_id: 'c', how: 'dynamic' }, tokens, scope })

/** The host vault and its lock, as the desktop app runs them for every window. */
async function hostVault(t: any) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-vault-'))
  const lifetime = new AbortController()
  t.after(async () => {
    lifetime.abort()
    await rm(home, { recursive: true, force: true })
  })
  const host = createStore(home, null, lifetime.signal)
  const store: TokenStore = {
    get: key => host.getSecret(key),
    set: (key, value) => host.setSecret(key, value),
    lock: async key => {
      const lease = await host.lockSecret(key)
      return () => host.unlockSecret(key, lease)
    },
  }
  return { host, store }
}

const source = (fetch: any, store: TokenStore) =>
  new McpOAuth({ serverId: 'm_one', serverUrl: SERVER, fetch, store, now: Date.now })

test('two windows refreshing one expired token both get the new token, and the record survives', async t => {
  const { state, fetch } = server()
  const { host, store } = await hostVault(t)
  await host.setSecret(KEY, record({ accessToken: 'T1', refreshToken: 'R1', expiresAt: Date.now() - 1 }))
  const [a, b] = await Promise.all([source(fetch, store).header(), source(fetch, store).header()])
  assert.deepEqual([a, b], ['Bearer T2', 'Bearer T2'])
  assert.equal(state.refreshes, 1, 'the second window reads the first one\'s tokens instead of spending R1 again')
  assert.equal(JSON.parse(await host.getSecret(KEY)).tokens.refreshToken, 'R2')
})

test('a refresh token another source already rotated does not sign the server out', async t => {
  const { state, fetch } = server()
  const vault = new Map<string, string>()
  // Two processes over one vault with no lock between them: each source reads the record again before it gives up.
  const store = (): TokenStore => ({ get: async key => vault.get(key) ?? '', set: async (key, value) => { value ? vault.set(key, value) : vault.delete(key) } })
  vault.set(KEY, record({ accessToken: 'T1', refreshToken: 'R1', expiresAt: Date.now() - 1 }))
  const first = source(fetch, store())
  const late = source(fetch, store())
  // Both send R1. The first rotates it and saves R2; the late source's refusal arrives only after that.
  let release!: () => void
  state.holdSecond = new Promise<void>(resolve => { release = resolve })
  const one = first.header()
  const two = late.header()
  assert.equal(await one, 'Bearer T2')
  release()
  assert.equal(await two, 'Bearer T2')
  assert.equal(state.refreshes, 2)
  assert.equal(JSON.parse(vault.get(KEY)!).tokens.refreshToken, 'R2')
})

test('a refresh that finishes after a new sign-in does not overwrite it', async t => {
  const { state, fetch } = server()
  const { host, store } = await hostVault(t)
  await host.setSecret(KEY, record({ accessToken: 'T1', refreshToken: 'R1', expiresAt: Date.now() - 1 }))
  let release!: () => void
  state.hold = new Promise<void>(resolve => { release = resolve })
  const refreshing = source(fetch, { get: store.get, set: store.set }).header()
  await new Promise(resolve => setTimeout(resolve, 20))
  // A step-up sign-in elsewhere saves wider tokens while the refresh is out.
  await host.setSecret(KEY, record({ accessToken: 'T9', refreshToken: 'R9', expiresAt: Date.now() + 3_600_000, scope: 'read write' }, 'read write'))
  release()
  assert.equal(await refreshing, 'Bearer T9')
  const saved = JSON.parse(await host.getSecret(KEY))
  assert.deepEqual([saved.tokens.accessToken, saved.tokens.refreshToken, saved.scope], ['T9', 'R9', 'read write'])
})

test('sources sharing a vault without its own lock refresh one at a time', async () => {
  const { state, fetch } = server()
  const vault = new Map<string, string>()
  const store: TokenStore = { get: async key => vault.get(key) ?? '', set: async (key, value) => { value ? vault.set(key, value) : vault.delete(key) } }
  vault.set(KEY, record({ accessToken: 'T1', refreshToken: 'R1', expiresAt: Date.now() - 1 }))
  assert.deepEqual(await Promise.all([source(fetch, store).header(), source(fetch, store).header()]), ['Bearer T2', 'Bearer T2'])
  assert.equal(state.refreshes, 1)
})

test('a window keeps one token source per server and address', () => {
  const vault = { get: async () => '', set: async () => true }
  const native = { opendevv: { secret: vault }, oauth: { listen() {}, open() {}, wait() {}, close() {} } }
  const first = mcpOAuth(native, 'm_one', SERVER)
  assert.equal(mcpOAuth(native, 'm_one', SERVER), first)
  assert.notEqual(mcpOAuth(native, 'm_one', SERVER + '/other'), first)
  assert.notEqual(mcpOAuth(native, 'm_two', SERVER), first)
  assert.notEqual(mcpOAuth({ ...native }, 'm_one', SERVER), first, 'another host has its own vault')
})

test('the host lock serves one holder per key at a time and ends with its lease', async t => {
  const { host } = await hostVault(t)
  const order: string[] = []
  const lease = await host.lockSecret(KEY)
  const waiting = host.lockSecret(KEY).then((next: string) => { order.push('second'); return next })
  const other = await host.lockSecret('mcp:oauth:m_two')
  order.push('other key')
  await tick()
  assert.deepEqual(order, ['other key'])
  assert.equal(host.unlockSecret(KEY, 'not-the-lease'), false)
  assert.equal(host.unlockSecret(KEY, lease), true)
  const next = await waiting
  assert.deepEqual(order, ['other key', 'second'])
  assert.equal(host.unlockSecret(KEY, next), true)
  assert.equal(host.unlockSecret('mcp:oauth:m_two', other), true)
  assert.equal(host.unlockSecret(KEY, next), false, 'a lease ends once')
})

/** A request the MCP server refuses as the HTTP transport reports it: status, challenge and the token it carried. */
const refused = (token: string) =>
  Object.defineProperty(Object.assign(new Error('MCP tools/call → HTTP 401'), { status: 401, challenge: 'Bearer' }), 'sentAuthorization', { value: `Bearer ${token}` })

test('a 401 for a token that was replaced meanwhile retries with the stored one instead of asking to sign in', async () => {
  const { state, fetch } = server()
  const vault = new Map<string, string>()
  const store: TokenStore = { get: async key => vault.get(key) ?? '', set: async (key, value) => { value ? vault.set(key, value) : vault.delete(key) } }
  vault.set(KEY, record({ accessToken: 'T1', refreshToken: 'R1' }))
  const auth = source(fetch, store)
  // Two calls go out with T1 and both come back 401. The first one's 401 refreshes to T2; the second one's arrives
  // after that and must retry with T2, not ask to sign in.
  const call = () => {
    let tries = 0
    return withOAuth(auth, async () => {
      if (tries++ === 0) throw refused('T1')
      return JSON.parse(vault.get(KEY)!).tokens.accessToken
    })
  }
  assert.equal(await call(), 'T2')
  assert.equal(await call(), 'T2')
  assert.equal(state.refreshes, 1)
})

test('the HTTP transport marks a refusal with the token it sent, without exposing it', async t => {
  const server = http.createServer((req, res) => {
    req.resume()
    res.writeHead(401, { 'www-authenticate': 'Bearer resource_metadata="https://mcp.example/.well-known/oauth-protected-resource"' })
    res.end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) }))
  const client = new McpClient({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, headers: async () => ({ Authorization: 'Bearer T1' }) })
  t.after(() => client.close())
  const error: any = await client.connect().catch(failure => failure)
  assert.equal(error.status, 401)
  assert.equal(error.sentAuthorization, 'Bearer T1')
  assert.ok(!Object.keys(error).includes('sentAuthorization'))
  assert.ok(!JSON.stringify(error).includes('T1'))
})

test('a sign-in page away from the issuer needs the issuer named in its reply', async () => {
  const { fixture, ISSUER: issuer } = await import('./fixtures/oauth-authorization-server')
  const quiet = fixture({ iss: 'missing', issSupported: false })
  quiet.metadata.authorization_endpoint = 'https://login.elsewhere.test/authorize'
  await assert.rejects(quiet.client().signIn(), (error: any) => error.code === 'issuer_mismatch')
  assert.equal(quiet.posts('/token').length, 0)
  // On the issuer's own origin, a server that does not advertise iss still signs in without it.
  const plain = fixture({ iss: 'missing', issSupported: false })
  assert.ok((await plain.client().signIn()).accessToken)
  assert.ok(plain.metadata.authorization_endpoint.startsWith(new URL(issuer).origin))
})

test('a registered client secret is never sent to an authorization server other than its first one', async () => {
  const { fixture, MCP } = await import('./fixtures/oauth-authorization-server')
  const f = fixture({ dcr: false })
  // Signed in before through another authorization server with the same registered client.
  const first = { client_id: 'manual-client', client_secret: 'fixture-secret', how: 'pre-registered' }
  f.vault.set('mcp:oauth:fixture', JSON.stringify({ resource: MCP, issuer: 'https://first.fixture.test', client: first, tokens: { accessToken: 'old' } }))
  await assert.rejects(f.client({ clientId: 'manual-client', clientSecret: 'fixture-secret' }).signIn(), (error: any) => error.code === 'issuer_mismatch')
  assert.equal(f.browser().length, 0)
  assert.equal(f.posts('/token').length, 0)
})

test('a sign-in or refresh that finishes after its server was removed keeps no tokens', async () => {
  const { fixture } = await import('./fixtures/oauth-authorization-server')
  const f = fixture()
  await assert.rejects(f.client({ exists: () => false }).signIn(), (error: any) => error.code === 'removed')
  assert.equal(f.vault.size, 0)
  const { fetch } = server()
  const vault = new Map<string, string>([[KEY, record({ accessToken: 'T1', refreshToken: 'R1', expiresAt: Date.now() - 1 })]])
  let present = true
  const store: TokenStore = { get: async key => vault.get(key) ?? '', set: async (key, value) => { value ? vault.set(key, value) : vault.delete(key) } }
  const auth = new McpOAuth({ serverId: 'm_one', serverUrl: SERVER, fetch, store, exists: () => present } as any)
  present = false
  await assert.rejects(auth.header(), (error: any) => error.code === 'removed')
  assert.equal(JSON.parse(vault.get(KEY)!).tokens.refreshToken, 'R1')
})

test('a short-lived token is refreshed at half its lifetime, not on every request', async () => {
  const { state, fetch } = server()
  const vault = new Map<string, string>()
  const store: TokenStore = { get: async key => vault.get(key) ?? '', set: async (key, value) => { value ? vault.set(key, value) : vault.delete(key) } }
  let now = 1_000_000
  vault.set(KEY, record({ accessToken: 'T1', refreshToken: 'R1', issuedAt: now, expiresAt: now + 30_000 }))
  const auth = new McpOAuth({ serverId: 'm_one', serverUrl: SERVER, fetch, store, now: () => now } as any)
  assert.equal(await auth.header(), 'Bearer T1')
  now += 14_000
  assert.equal(await auth.header(), 'Bearer T1')
  now += 1_000
  assert.equal(await auth.header(), 'Bearer T2')
  assert.equal(state.refreshes, 1)
  const saved = JSON.parse(vault.get(KEY)!).tokens
  assert.equal(saved.expiresAt - saved.issuedAt, 3_600_000)
})

test('credential lines refuse every header name the host gateway blocks', async () => {
  const { credentialHeaders, RESERVED_HEADER } = await import('../packages/renderer/src/store/mcpAuth')
  const { BLOCKED } = await import('../packages/runtime/host/gateway.mjs')
  assert.equal(RESERVED_HEADER.source, BLOCKED.source)
  for (const name of ['Host', 'Cookie2', 'Upgrade', 'Referer', 'Forwarded', 'TE', 'Via', 'Expect', 'Sec-Fetch-Site', 'Proxy-Authorization', 'X-Forwarded-For']) {
    assert.throws(() => credentialHeaders(`${name}: x`), /cannot set/, name)
  }
  assert.deepEqual(credentialHeaders('X-Api-Key: k'), { 'X-Api-Key': 'k' })
})
