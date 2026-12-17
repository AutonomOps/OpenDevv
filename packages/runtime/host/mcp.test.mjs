import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHost } from './index.mjs'
import { mcpSecretKey, resolveCommand } from './mcp.mjs'

const fixture = fileURLToPath(new URL('../../../tests/fixtures/mcp-stdio-server.mjs', import.meta.url))
const MODERN = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} }

async function setup(t, answer = true) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'opendevv-mcp-'))
  const approvals = []
  const host = createHost({
    pickFolder: async () => null, home,
    confirm: async (title, details) => { approvals.push({ title, details }); return answer },
  })
  t.after(async () => { host.close(); await rm(home, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  const launch = (extra = {}) => call('mcpStart', { server: 'fixture', command: process.execPath, args: [fixture], ...extra })
  return { host, call, launch, approvals }
}

/** Sends one request and reads until its reply arrives, or the process exits. */
async function request(call, id, method, params = {}) {
  const rpcId = Math.floor(Math.random() * 1e9)
  await call('mcpSend', id, JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params: { ...params, _meta: MODERN } }))
  for (;;) {
    const { lines, exit } = await call('mcpRead', id, 5000)
    for (const line of lines) {
      const message = JSON.parse(line)
      if (message.id === rpcId) return message
    }
    if (exit) return { exit }
  }
}

const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }

test('approval shows the exact executable, arguments and environment names, never secret values', async t => {
  const { call, launch, approvals } = await setup(t)
  await call('setSecret', mcpSecretKey('fixture', 'FIXTURE_TOKEN'), 'vault-only-value')
  const { id, executable } = await launch({ env: { FIXTURE_MODE: 'modern' }, secrets: ['FIXTURE_TOKEN'] })
  assert.equal(executable, process.execPath)
  assert.equal(approvals.length, 1)
  const { details } = approvals[0]
  assert.equal(details.executable, process.execPath)
  assert.deepEqual(details.arguments, [fixture])
  assert.deepEqual(details.environment, ['FIXTURE_MODE', 'FIXTURE_TOKEN (saved secret)'])
  assert.ok(!JSON.stringify(approvals).includes('vault-only-value'))
  const reply = await request(call, id, 'tools/call', { name: 'secret' })
  assert.equal(reply.result.content[0].text, 'token=vault-only-value mode=modern')
  assert.equal(await call('mcpStop', id), true)

  // The same launch is not asked again in this host session; a changed argument list is.
  await call('mcpStop', (await launch({ env: { FIXTURE_MODE: 'modern' }, secrets: ['FIXTURE_TOKEN'] })).id)
  assert.equal(approvals.length, 1)
  await call('mcpStop', (await launch({ args: [fixture, '--extra'] })).id)
  assert.equal(approvals.length, 2)
})

test('declined, malformed, reserved and incomplete launches start nothing', async t => {
  const declined = await setup(t, false)
  await assert.rejects(declined.launch(), /declined/)
  const { call, launch } = await setup(t)
  await assert.rejects(launch({ env: { NODE_OPTIONS: '--require /tmp/x.js' } }), /NODE_OPTIONS/)
  await assert.rejects(launch({ env: { DYLD_INSERT_LIBRARIES: 'x' } }), /DYLD_INSERT_LIBRARIES/)
  await assert.rejects(launch({ args: ['safe\u202etxt.exe'] }), /readable arguments/)
  await assert.rejects(launch({ command: 'bin/server' }), /Could not find/)
  await assert.rejects(launch({ command: 'opendevv-no-such-binary' }), /Could not find/)
  await assert.rejects(launch({ server: '../other' }), /server id/)
  await assert.rejects(launch({ secrets: ['FIXTURE_TOKEN'] }), /Save a value for FIXTURE_TOKEN/)
  await assert.rejects(call('mcpSend', 'unknown', '{}'), /Unknown MCP server/)
})

test('messages are single JSON lines and replies come back through the long poll', async t => {
  const { call, launch } = await setup(t)
  const { id } = await launch()
  await assert.rejects(call('mcpSend', id, '{"a":1}\n{"b":2}'), /Invalid MCP message/)
  await assert.rejects(call('mcpSend', id, 'not json'), /Invalid MCP message/)
  await assert.rejects(call('mcpSend', id, '[1,2]'), /Invalid MCP message/)
  const discover = await request(call, id, 'server/discover')
  assert.deepEqual(discover.result.supportedVersions, ['2026-07-28'])
  const listed = await request(call, id, 'tools/list')
  assert.ok(listed.result.tools.some(tool => tool.name === 'echo'))
  // An empty long poll returns after its wait instead of holding the slot.
  assert.deepEqual(await call('mcpRead', id, 50), { lines: [], exit: null })
})

test('an oversized line stops the server and reports why', async t => {
  const { call, launch } = await setup(t)
  const { id } = await launch()
  const reply = await request(call, id, 'tools/call', { name: 'big' })
  assert.match(reply.exit.error, /larger than 8 MiB/)
  await assert.rejects(call('mcpRead', id, 0), /Unknown MCP server/)
})

test('at most eight servers run at once, and all of them stop when the host closes', async t => {
  const { host, call, launch } = await setup(t)
  const pids = []
  for (let i = 0; i < 8; i++) {
    const { id } = await launch()
    pids.push(Number((await request(call, id, 'tools/call', { name: 'pid' })).result.content[0].text))
  }
  await assert.rejects(launch(), /Up to 8 local MCP servers/)
  assert.ok(pids.every(alive))
  host.close()
  await assert.rejects(launch(), /abort/i)
  for (let i = 0; i < 50 && pids.some(alive); i++) await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(pids.some(alive), false)
})

test('stopping closes stdin and frees the slot', async t => {
  const { call, launch } = await setup(t)
  const { id } = await launch()
  const pid = Number((await request(call, id, 'tools/call', { name: 'pid' })).result.content[0].text)
  assert.equal(await call('mcpStop', id), true)
  assert.equal(alive(pid), false)
  assert.equal(await call('mcpStop', id), false)
})

test('commands resolve on the search path without a shell, and never from a relative path', async () => {
  const node = await resolveCommand('node', [path.dirname(process.execPath)])
  assert.ok(node && path.isAbsolute(node.file))
  assert.equal(await resolveCommand('opendevv-no-such-binary', [path.dirname(process.execPath)]), null)
  assert.equal(await resolveCommand('./node', [path.dirname(process.execPath)]), null)
  assert.deepEqual(await resolveCommand(process.execPath, []), { file: process.execPath, prefix: [] })
})
