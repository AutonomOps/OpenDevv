// Fixture MCP server over Streamable HTTP for the browser suites. It speaks 2025-06-18 (initialize handshake and a
// session header), so the client's stateless first request gets a 400 and falls back, as with older servers. It answers
// CORS preflights for the app's origin, checks a bearer token when one is set, and never touches the network beyond
// its loopback port or the file system.
//   node tests/fixtures/mcp-http-server.mjs [port] [token]   prints the endpoint URL and serves until stopped.
import http from 'node:http'
import { pathToFileURL } from 'node:url'

const VERSION = '2025-06-18'

/** One read-only tool, one that writes, and one marked destructive. */
export const FIXTURE_TOOLS = [
  { name: 'search_issues', title: 'Search issues', description: 'Search issues by text.', inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, annotations: { readOnlyHint: true } },
  { name: 'create_issue', description: 'Open an issue with a title and body.', inputSchema: { type: 'object', properties: { title: { type: 'string' } } } },
  { name: 'delete_branch', description: 'Delete a branch.', inputSchema: { type: 'object', properties: { name: { type: 'string' } } }, annotations: { destructiveHint: true } },
]

const cors = req => ({
  'access-control-allow-origin': req.headers.origin || '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': req.headers['access-control-request-headers'] || 'content-type, authorization, mcp-session-id, mcp-protocol-version',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version, www-authenticate',
  'access-control-max-age': '600',
  ...(req.headers['access-control-request-private-network'] ? { 'access-control-allow-private-network': 'true' } : {}),
  vary: 'origin',
})

/**
 * Starts the fixture on 127.0.0.1. `token` makes every request carry `Authorization: Bearer <token>`. `seen` records
 * each JSON-RPC method with its headers, for assertions.
 */
export async function startMcpHttpFixture({ port = 0, token = '' } = {}) {
  const sessions = new Set()
  const seen = []
  let count = 0
  const server = http.createServer(async (req, res) => {
    const send = (status, message, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...cors(req), ...headers })
      res.end(message === undefined ? undefined : JSON.stringify(message))
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors(req))
      return res.end()
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    let body = null
    try {
      body = raw ? JSON.parse(raw) : null
    } catch {
      return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    }
    seen.push({ method: body?.method || req.method, headers: req.headers })
    if (token && req.headers.authorization !== 'Bearer ' + token) return send(401, { error: 'unauthorized' })
    const session = String(req.headers['mcp-session-id'] || '')
    if (req.method === 'DELETE') {
      sessions.delete(session)
      return send(200)
    }
    if (req.method !== 'POST') return send(405)
    if (body?.method === 'initialize') {
      const id = 'session-' + ++count
      sessions.add(id)
      const result = { protocolVersion: VERSION, capabilities: { tools: {} }, serverInfo: { name: 'fixture-http', version: '1' } }
      return send(200, { jsonrpc: '2.0', id: body.id, result }, { 'mcp-session-id': id })
    }
    if (!session) {
      res.writeHead(400, { 'content-type': 'text/plain', ...cors(req) })
      return res.end('Bad Request: No valid session ID provided')
    }
    if (!sessions.has(session)) return send(404)
    if (body?.id === undefined) return send(202)
    const ok = result => send(200, { jsonrpc: '2.0', id: body.id, result })
    if (body.method === 'tools/list') return ok({ tools: FIXTURE_TOOLS })
    if (body.method === 'tools/call') return ok({ content: [{ type: 'text', text: 'fixture ' + body.params?.name }] })
    if (body.method === 'ping') return ok({})
    send(200, { jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'Method not found' } })
  })
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const close = () => new Promise(resolve => {
    server.closeAllConnections()
    server.close(() => resolve())
  })
  return { url: origin + '/mcp', origin, seen, close }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fixture = await startMcpHttpFixture({ port: Number(process.argv[2] || 0), token: process.argv[3] || '' })
  console.log(fixture.url)
  process.once('SIGINT', () => fixture.close().then(() => process.exit(0)))
  process.once('SIGTERM', () => fixture.close().then(() => process.exit(0)))
}
