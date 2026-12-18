import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHost } from '../packages/runtime/host/index.mjs'
import { createBridge } from '../packages/runtime/host/bridge'
import { Store } from '../packages/renderer/src/store/Store'
import { mcpOAuth, sessionOnlySignIn, withOAuth } from '../packages/renderer/src/store/mcpAuth'
import { MCP, fixture } from './fixtures/oauth-authorization-server'
import { startMcpHttpFixture } from './fixtures/mcp-http-server.mjs'

/* signInMcp end to end: the store, the real host callback listener and vault, the local OAuth fixture and the local
 * MCP fixture. The host's network path is answered by the fixtures, so nothing leaves this computer. */

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, String(value)) },
    removeItem(key: string) { data.delete(key) },
    clear() { data.clear() },
    values: () => [...data.values()],
  }
}

async function until(check: () => boolean | Promise<boolean>, what: string) {
  for (let i = 0; i < 500; i++) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail('Timed out waiting for ' + what)
}

const LINEAR = { name: 'Linear', url: MCP, header: '', catalogId: 'linear', trustHints: true, enabled: true }

async function setup(t: any, { mcpToken = '' } = {}) {
  const auth = fixture()
  const server = await startMcpHttpFixture({ token: mcpToken })
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-signin-'))
  const approvals: { title: string; details: any }[] = []
  const host = createHost({
    pickFolder: async () => null, home,
    confirm: async (title: string, details: any) => { approvals.push({ title, details }); return true },
    // The system browser: the fixture's authorization endpoint answers, then the browser follows its redirect to the
    // host's loopback callback.
    openExternal: async (url: string) => {
      const back = auth.awaitCallback()
      auth.openBrowser(url)
      const href = await back
      setTimeout(() => void fetch(href).then(reply => reply.text()).catch(() => {}), 0)
      return true
    },
  })
  const bridge = createBridge((method: any, ...args: any[]) => host.invoke(method, args), 'test', false)
  // The host's network path: OAuth endpoints in process, the MCP server on 127.0.0.1.
  const nativeFetch = async (url: string, init: any) => {
    const request = { method: init.method, headers: init.headers, body: init.body }
    const reply = url === MCP ? await fetch(server.url, request) : await auth.fetch(url, request)
    return { status: reply.status, headers: Object.fromEntries(reply.headers), body: await reply.text() }
  }
  const native = { ...bridge, fetch: nativeFetch }
  const local = storage()
  const session = storage()
  Object.assign(globalThis, {
    localStorage: local, sessionStorage: session, window: { innerWidth: 1280, opendevvNative: native },
    location: new URL('https://app.example/OpenDevv.dc.html'),
  })
  const app: any = new Store({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  const notes: string[] = []
  app.changed = () => {}
  app.notify = (message: string) => notes.push(message)
  await app.credentials.load()
  t.after(async () => {
    for (const live of Object.values(app.mcpLive) as any[]) await live.client?.close().catch(() => {})
    host.close()
    await server.close()
    await rm(home, { recursive: true, force: true })
  })
  const secret = (key: string) => host.invoke('getSecret', [key]) as Promise<string>
  const settled = (id: string) => until(() => ['connected', 'failed'].includes(app.mcpLive[id]?.status), 'the connection')
  return { auth, server, app, approvals, notes, secret, settled, local, session, native }
}

test('signInMcp signs in through the host callback, keeps tokens in the host vault and connects with them', async t => {
  const { auth, server, app, approvals, secret, settled, local, session } = await setup(t, { mcpToken: 'access-1' })
  const id = await app.signInMcp(LINEAR)
  assert.match(id, /^m_/)
  await settled(id)
  assert.equal(app.mcpLive[id].status, 'connected', app.mcpLive[id].error)
  assert.equal(app.mcpLive[id].tools.length, 3)
  assert.equal(approvals.filter(item => item.title === 'Sign in to an MCP server in your browser?').length, 1)
  assert.equal(approvals[0].details.server, 'Linear')
  // The authorization request used PKCE, named the resource and sent the browser back to the host's listener.
  const [browser] = auth.browser()
  assert.equal(browser.form.get('code_challenge_method'), 'S256')
  assert.equal(browser.form.get('resource'), MCP)
  assert.match(browser.form.get('redirect_uri')!, /^http:\/\/127\.0\.0\.1:\d+\/callback$/)
  assert.equal(auth.posts('/register').length, 1)
  // Tokens are in the host vault, bound to the server, and in no web storage.
  const saved = JSON.parse(await secret('mcp:oauth:' + id))
  assert.equal(saved.tokens.accessToken, 'access-1')
  assert.equal(saved.resource, MCP)
  for (const value of [...local.values(), ...session.values()]) assert.doesNotMatch(value, /access-1|refresh-1/)
  assert.ok(server.seen.some((item: any) => item.headers.authorization === 'Bearer access-1'))
  // Removing the server deletes its tokens.
  app.removeMcp(id)
  await until(async () => (await secret('mcp:oauth:' + id)) === '', 'the tokens to go')
})

test('a refused token refreshes once in the client, and the connection retries without a new sign-in', async t => {
  const { auth, app, secret, settled } = await setup(t, { mcpToken: 'access-2' })
  const id = await app.signInMcp(LINEAR)
  await settled(id)
  assert.equal(app.mcpLive[id].status, 'connected', app.mcpLive[id].error)
  assert.deepEqual(auth.posts('/token').map(call => call.form.get('grant_type')), ['authorization_code', 'refresh_token'])
  assert.equal(JSON.parse(await secret('mcp:oauth:' + id)).tokens.accessToken, 'access-2')
  assert.equal(auth.browser().length, 1)
})

test('a 403 for more scope waits for the Sign in button, which steps up to the union of scopes', async t => {
  const { auth, app, secret, settled, native } = await setup(t)
  const id = await app.signInMcp(LINEAR)
  await settled(id)
  assert.equal(JSON.parse(await secret('mcp:oauth:' + id)).tokens.scope, 'read write')
  const challenge = 'Bearer error="insufficient_scope", scope="admin"'
  const refused = Object.assign(new Error('MCP tools/call → HTTP 403'), { status: 403, challenge })
  const error = await withOAuth(mcpOAuth(native, id, MCP), async () => { throw refused }).catch(e => e)
  // No browser opens during a run: the reply is kept for the drawer.
  assert.equal(error.message, 'Sign in to use this server.')
  assert.deepEqual(error.oauth, { status: 403, challenge })
  assert.equal(auth.browser().length, 1)
  app.mcpLive[id].oauth = error.oauth
  assert.equal(await app.signInMcp(id), id)
  const scope = auth.browser()[1].form.get('scope')!.split(' ').sort()
  assert.deepEqual(scope, ['admin', 'read', 'write'])
  assert.deepEqual(JSON.parse(await secret('mcp:oauth:' + id)).tokens.scope.split(' ').sort(), ['admin', 'read', 'write'])
  assert.equal(app.mcpLive[id].status, 'connected')
  assert.equal(app.mcpLive[id].oauth, undefined)
})

test('signInMcp needs the desktop app or the companion', async t => {
  const { app, notes } = await setup(t)
  app.native = null
  ;(globalThis as any).window = { innerWidth: 1280 }
  assert.equal(await app.signInMcp(LINEAR), null)
  assert.match(notes.at(-1)!, /desktop app or the paired companion/)
  assert.equal(app.mcp.length, 0)
})

test('removing a server clears its OAuth tokens even after it switched to a token header', async t => {
  const { app, secret, settled } = await setup(t, { mcpToken: 'access-1' })
  const id = await app.signInMcp(LINEAR)
  await settled(id)
  assert.ok(await secret(`mcp:oauth:${id}`))
  app.mcp.find((x: any) => x.id === id).header = 'Bearer pasted-token'
  app.removeMcp(id)
  await until(async () => (await secret(`mcp:oauth:${id}`)) === '', 'the tokens to be cleared')
})

test('a companion sign-in says plainly that it lasts only for the session', async t => {
  const { app, notes, settled, native } = await setup(t, { mcpToken: 'access-1' })
  const id = await app.signInMcp(LINEAR)
  await settled(id)
  assert.ok(notes.some(note => note.includes('only for this session') && note.includes('30 minutes')), notes.join(' | '))
  assert.equal(sessionOnlySignIn(native), true)
  assert.equal(sessionOnlySignIn({ ...native, isElectron: true }), false)
  assert.equal(sessionOnlySignIn(null), false)
})
