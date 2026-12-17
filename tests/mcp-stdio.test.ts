import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHost } from '../packages/runtime/host/index.mjs'
import { createBridge } from '../packages/runtime/host/bridge'
import { McpClient } from '../packages/harness/src/mcp'
import { mcpSecretKey } from '../packages/harness/src/mcp/stdio'

const fixture = fileURLToPath(new URL('./fixtures/mcp-stdio-server.mjs', import.meta.url))

/** A real host (as the desktop app and the companion create it) behind the same bridge the renderer receives. */
async function bridge(t: test.TestContext) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-mcp-client-'))
  const approvals: unknown[] = []
  const host = createHost({ pickFolder: async () => null, home, confirm: async (_title: string, details: unknown) => { approvals.push(details); return true } })
  t.after(async () => { host.close(); await rm(home, { recursive: true, force: true }) })
  const native = createBridge((method, ...args) => host.invoke(method, args), process.platform, false)
  return { native, approvals }
}

const names = (tools: { name: string }[]) => tools.map(tool => tool.name)

test('a modern local server starts through the host, reads its secret from the vault and reports tool changes', async t => {
  const { native, approvals } = await bridge(t)
  await native.opendevv.secret.set(mcpSecretKey('local', 'FIXTURE_TOKEN'), 'from-vault')
  const changed = Promise.withResolvers<string[]>()
  const client = new McpClient({
    stdio: { server: 'local', command: process.execPath, args: [fixture], env: { FIXTURE_MODE: 'modern' }, secrets: ['FIXTURE_TOKEN'] },
    native, onToolsChanged: tools => changed.resolve(names(tools)),
  })
  t.after(() => client.close())
  assert.ok(names(await client.connect()).includes('echo'))
  assert.equal(client.era, 'modern')
  assert.equal(client.serverInfo.name, 'fixture-stdio')
  assert.equal(approvals.length, 1)
  assert.equal(await client.call('echo', {}), 'stdio echo')
  assert.equal(await client.call('secret', {}), 'token=from-vault mode=modern')
  await client.call('mutate', {})
  assert.ok((await changed.promise).includes('added'))
  assert.ok(await client.health() >= 0)
})

test('a legacy local server gets initialize; after it exits the next call restarts it and initialises again', async t => {
  const { native, approvals } = await bridge(t)
  const changed = Promise.withResolvers<string[]>()
  const client = new McpClient({
    stdio: { server: 'local', command: process.execPath, args: [fixture], env: { FIXTURE_MODE: 'legacy' } },
    native, onToolsChanged: tools => changed.resolve(names(tools)),
  })
  t.after(() => client.close())
  await client.connect()
  assert.equal(client.era, 'legacy')
  assert.equal(client.protocolVersion, '2025-06-18')
  await client.call('mutate', {})
  assert.ok((await changed.promise).includes('added'))
  await assert.rejects(client.call('big', {}), /larger than 8 MiB/)
  assert.match(client.lastError, /larger than 8 MiB/)
  assert.equal(await client.call('echo', {}), 'stdio echo')
  assert.ok(await client.health() >= 0)
  // The same launch was approved once for this host session.
  assert.equal(approvals.length, 1)
})

test('without a host, a local server explains what it needs', () => {
  assert.throws(() => new McpClient({ stdio: { server: 'local', command: 'npx' }, native: null }), /desktop app or the paired local companion/)
})
