// Fixture MCP server over stdio for the host and client tests. FIXTURE_MODE=legacy speaks 2025-06-18 (initialize
// handshake, notifications at any time); anything else speaks 2026-07-28 (server/discover, per-request _meta and
// change notifications only on subscriptions/listen). It never touches the network or the file system.
import { createInterface } from 'node:readline'

const legacy = process.env.FIXTURE_MODE === 'legacy'
const MODERN = '2026-07-28'
let initialized = false
let listen = null
const tools = [
  { name: 'echo', description: 'Echo text', inputSchema: { type: 'object', properties: { text: { type: 'string' } } }, annotations: { readOnlyHint: true } },
  { name: 'secret', description: 'Report the injected token', inputSchema: { type: 'object', properties: {} } },
  { name: 'pid', description: 'Report the process id', inputSchema: { type: 'object', properties: {} } },
  { name: 'big', description: 'Write one oversized line', inputSchema: { type: 'object', properties: {} } },
  { name: 'mutate', description: 'Add a tool and report the change', inputSchema: { type: 'object', properties: {} } },
]

const write = message => process.stdout.write(JSON.stringify(message) + '\n')
const reply = (id, result) => write({ jsonrpc: '2.0', id, result: legacy ? result : { resultType: 'complete', ...result } })
const fail = (id, code, message) => write({ jsonrpc: '2.0', id, error: { code, message } })
const text = value => ({ content: [{ type: 'text', text: String(value) }] })

function call(id, name) {
  if (name === 'echo') return reply(id, text('stdio echo'))
  if (name === 'secret') return reply(id, text('token=' + (process.env.FIXTURE_TOKEN || '') + ' mode=' + (process.env.FIXTURE_MODE || '')))
  if (name === 'pid') return reply(id, text(process.pid))
  if (name === 'big') {
    process.stdout.write('"' + 'x'.repeat(9 * 1024 * 1024))
    return
  }
  if (name === 'mutate') {
    if (!tools.some(tool => tool.name === 'added')) tools.push({ name: 'added', description: 'Added later', inputSchema: { type: 'object' } })
    reply(id, text('mutated'))
    const meta = listen === null ? {} : { _meta: { 'io.modelcontextprotocol/subscriptionId': listen } }
    if (legacy || listen !== null) write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed', ...(legacy ? {} : { params: meta }) })
    return
  }
  fail(id, -32602, 'Unknown tool')
}

createInterface({ input: process.stdin }).on('line', line => {
  let message
  try { message = JSON.parse(line) } catch { return }
  const { id, method, params = {} } = message
  if (id === undefined) {
    if (method === 'notifications/initialized') initialized = true
    if (method === 'notifications/cancelled' && params.requestId === listen) {
      reply(listen, { _meta: { 'io.modelcontextprotocol/subscriptionId': listen } })
      listen = null
    }
    return
  }
  if (legacy) {
    if (method === 'initialize') {
      initialized = false
      return reply(id, { protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'fixture-stdio', version: '1' } })
    }
    if (method === 'ping') return reply(id, {})
    if (!initialized) return fail(id, -32600, 'Server not initialized')
  } else {
    if (params._meta?.['io.modelcontextprotocol/protocolVersion'] !== MODERN) return fail(id, -32602, 'Missing request metadata')
    if (method === 'server/discover') {
      return reply(id, { supportedVersions: [MODERN], capabilities: { tools: { listChanged: true } }, _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'fixture-stdio', version: '1' } } })
    }
    if (method === 'subscriptions/listen') {
      listen = id
      return write({ jsonrpc: '2.0', method: 'notifications/subscriptions/acknowledged', params: { _meta: { 'io.modelcontextprotocol/subscriptionId': id }, notifications: { toolsListChanged: true } } })
    }
  }
  if (method === 'tools/list') return reply(id, { tools })
  if (method === 'tools/call') return call(id, params.name)
  fail(id, -32601, 'Method not found')
})
