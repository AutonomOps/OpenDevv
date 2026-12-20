import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../packages/renderer/src/store/Store'
import { credentialHeaders, hasToken } from '../packages/renderer/src/store/mcpAuth'
import { mcpSecretKey } from '../packages/harness/src/mcp/stdio'
import { isEnabledIn } from '../packages/harness/src/mcp/records'
import { settingsValues } from '../packages/renderer/src/classic/parts/settings'
import { mcpDrawerSection } from '../packages/renderer/src/app/views/mcpDrawer'
import { startMcpHttpFixture } from './fixtures/mcp-http-server.mjs'

/* One rule for "on": the MCP page's workspace switches, the classic page's Enable and Disable, and runs all read
 * isEnabledIn for the open workspace. Servers run on the local fixture; nothing leaves this computer. */

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, String(value)) },
    removeItem(key: string) { data.delete(key) },
    clear() { data.clear() },
  }
}

async function until(check: () => boolean, what: string) {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail('Timed out waiting for ' + what)
}

const settle = () => new Promise(resolve => setTimeout(resolve, 50))

beforeEach(() => {
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(), window: { innerWidth: 1280 },
    location: new URL('https://app.example/OpenDevv.dc.html'),
  })
})

async function setup(t: any) {
  const fixture = await startMcpHttpFixture()
  const app: any = new Store({ React: { createRef: () => ({ current: null }) }, onChange() {} })
  const notes: string[] = []
  app.changed = () => {}
  app.notify = (text: string) => notes.push(text)
  await app.credentials.load()
  app.ws = { id: 'ws_a', name: 'Alpha', kind: 'cloud', live: false, meta: {}, changes: () => [] }
  t.after(async () => {
    await Promise.all(Object.values(app.mcpLive).map((l: any) => l.client?.close?.().catch(() => {})))
    await fixture.close()
  })
  const requests = () => fixture.seen.map(s => s.method)
  const classic = () => settingsValues({ st: app, ws: app.ws, hold: { steps: [] }, input: (fn: any) => fn } as any).mcpServers
  return { app, fixture, notes, requests, classic }
}

test('the classic switch and runs agree on a server the MCP page turned on for one workspace', async t => {
  const { app, fixture, classic } = await setup(t)
  const id = await app.addMcpServer({ name: 'Fixture', url: fixture.url, enabled: false, enabledIn: { ws_a: true, ws_b: false } })
  await until(() => app.mcpLive[id]?.status === 'connected', 'the pinned server to connect')
  // The classic list shows what runs use: on here, though its own default is off.
  assert.deepEqual(classic().map((s: any) => [s.status, s.enabled, s.toggleLabel]), [['Connected', true, 'Disable']])

  classic()[0].onToggle()
  const record = app.mcp[0]
  assert.equal(isEnabledIn(record, 'ws_a'), false)
  assert.deepEqual([record.enabled, record.enabledIn], [false, { ws_b: false }])
  assert.equal(app.mcpLive[id], undefined)
  assert.deepEqual(classic().map((s: any) => [s.status, s.enabled, s.toggleLabel]), [['Disabled', false, 'Enable']])
  // Preparing a run in this workspace leaves it off.
  app.prepareMcp('ws_a')
  assert.equal(app.mcpLive[id], undefined)

  classic()[0].onToggle()
  assert.deepEqual([record.enabled, isEnabledIn(record, 'ws_a'), isEnabledIn(record, 'ws_b')], [true, true, false])
  await until(() => app.mcpLive[id]?.status === 'connected', 'Enable to reconnect')
})

test('a server switched off here is added without connecting, and switching it off closes the connection', async t => {
  const { app, fixture, requests } = await setup(t)
  const id = await app.addMcpServer({ name: 'Fixture', url: fixture.url, enabled: true, enabledIn: { ws_a: false } })
  await settle()
  assert.equal(app.mcpLive[id], undefined)
  assert.deepEqual(requests(), [], 'no request reaches a server that is off here')

  app.setMcpEnabledIn(id, 'ws_a', true)
  await until(() => app.mcpLive[id]?.status === 'connected', 'the server to connect once on here')
  app.setMcpEnabledIn(id, 'ws_a', false)
  assert.equal(app.mcpLive[id], undefined)
  await until(() => requests().includes('DELETE'), 'the session to close')

  // A local server's process ends the same way: its client is closed and forgotten.
  let closed = 0
  app.mcpLive[id] = { status: 'connected', client: { close: async () => { closed++ } }, tools: [] }
  app.setMcpEnabledIn(id, 'ws_b', false)
  assert.equal(closed, 0, 'another workspace leaves this one alone')
  app.setMcpEnabledIn(id, 'ws_a', true)
  assert.equal(app.mcpLive[id].status, 'connected', 'turning on a connected server does not reconnect it')
  app.setMcpEnabledIn(id, 'ws_a', false)
  assert.deepEqual([closed, app.mcpLive[id]], [1, undefined])
})

test('"On in other workspaces" keeps the connection of a workspace that stays on', async t => {
  const { app, fixture, requests } = await setup(t)
  const id = await app.addMcpServer({ name: 'Fixture', url: fixture.url, enabled: true })
  await until(() => app.mcpLive[id]?.status === 'connected', 'the server to connect')
  const client = app.mcpLive[id].client
  const sessions = requests().filter(m => m === 'initialize').length

  // The drawer's switch: this workspace is pinned to its current state, then only the default changes.
  const e: any = { mcpOpen: { kind: 'server', id } }
  const out: any = {}
  mcpDrawerSection({ st: app, e, out } as any, { native: false, wsId: 'ws_a', tileFor: () => 'u-mcp-plug', tileFace: () => ({ plug: true }) })
  out.md.everywhere.onClick()
  const record = app.mcp[0]
  assert.deepEqual([record.enabled, record.enabledIn], [false, { ws_a: true }])
  assert.equal(app.mcpLive[id].client, client)
  assert.equal(app.mcpLive[id].status, 'connected')
  await settle()
  assert.equal(requests().filter(m => m === 'initialize').length, sessions, 'no reconnect')
  assert.ok(!requests().includes('DELETE'))

  // Without a workspace of its own, the default is the setting here: off closes, on connects.
  app.setMcpEnabledIn(id, 'ws_a', null)
  assert.equal(app.mcpLive[id], undefined)
  app.setMcpDefault(id, true)
  await until(() => app.mcpLive[id]?.status === 'connected', 'the default to reconnect')
})

test('a failed add leaves no secret behind', async t => {
  const { app, notes } = await setup(t)
  const vault = new Map<string, string>()
  app.native = { opendevv: { secret: {
    get: async (key: string) => vault.get(key) ?? '',
    set: async (key: string, value: string) => {
      if (key.endsWith('.SECOND')) throw new Error('Vault refused')
      vault.set(key, value)
    },
  } } }
  const id = await app.addMcpServer({
    id: 'm_fixed1', name: 'Local', stdio: { command: 'node', args: ['server.mjs'], secrets: ['FIRST', 'SECOND'] },
    secretValues: { FIRST: 'one', SECOND: 'two' }, enabledIn: { ws_a: false },
  })
  assert.equal(id, null)
  assert.deepEqual(app.mcp, [])
  assert.equal(vault.get(mcpSecretKey('m_fixed1', 'FIRST')), '')
  assert.ok(![...vault.values()].some(Boolean), 'no secret value stays in the vault')
  assert.deepEqual(notes, ['Could not save this secret. Check the vault.'])
})

test('credential lines become validated request headers', () => {
  assert.deepEqual(credentialHeaders('Authorization: Bearer x\nX-MCP-Readonly: true'), { Authorization: 'Bearer x', 'X-MCP-Readonly': 'true' })
  assert.deepEqual(credentialHeaders('  Bearer abc  '), { Authorization: 'Bearer abc' })
  assert.deepEqual(credentialHeaders('ghp_raw'), { Authorization: 'ghp_raw' })
  // A colon after something that is not a header name is part of a token.
  assert.deepEqual(credentialHeaders('abc def:ghi'), { Authorization: 'abc def:ghi' })
  assert.deepEqual(credentialHeaders('{"key":"v"}'), { Authorization: '{"key":"v"}' })
  assert.deepEqual(credentialHeaders('Bearer a:b'), { Authorization: 'Bearer a:b' })
  assert.deepEqual(credentialHeaders('X-A: 1\r\nX-B: 2\r\n\n  \n'), { 'X-A': '1', 'X-B': '2' })
  assert.deepEqual(credentialHeaders(''), {})
  assert.deepEqual(credentialHeaders(undefined), {})
  for (const name of ['Host', 'cookie', 'Origin', 'Content-Length', 'transfer-encoding', 'CONNECTION']) {
    assert.throws(() => credentialHeaders(`Authorization: Bearer t\n${name}: x`), new RegExp(`cannot set ${name}`))
  }
  assert.throws(() => credentialHeaders('X-A: 1\r2'), /line break or a NUL/)
  assert.throws(() => credentialHeaders('X-A: a\0b'), /line break or a NUL/)
  assert.throws(() => credentialHeaders('tok\0en'), /line break or a NUL/)
  assert.equal(hasToken('Authorization: Bearer x'), true)
  assert.equal(hasToken('raw-token'), true)
  assert.equal(hasToken('X-Gitlab-Mcp-Server-Read-Only: true'), false)
  assert.equal(hasToken('Host: x\nAuthorization: Bearer t'), false)
  assert.equal(hasToken(''), false)
})

test('a refused header is caught when a server is added and when a stored one connects', async t => {
  const { app, fixture, notes, requests } = await setup(t)
  assert.equal(await app.addMcpServer({ name: 'Fixture', url: fixture.url, header: 'Cookie: session=1' }), null)
  assert.deepEqual([app.mcp, notes], [[], ['An auth header cannot set Cookie.']])
  // The classic form adds first; its connection fails with the reason and sends nothing.
  app.addMcp({ name: 'Fixture', url: fixture.url, header: 'Host: evil.example' })
  const id = app.mcp[0].id
  await until(() => app.mcpLive[id]?.status === 'failed', 'the connection to fail')
  assert.equal(app.mcpLive[id].error, 'An auth header cannot set Host.')
  assert.deepEqual(requests(), [])
})
