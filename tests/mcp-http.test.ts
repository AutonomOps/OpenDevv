import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { McpClient, MCP_PROTOCOL_VERSION } from '../packages/harness/src/mcp'
import { headerValue } from '../packages/harness/src/mcp/http'

type Seen = { method: string; headers: http.IncomingHttpHeaders; body: any }
type Handler = (req: http.IncomingMessage, body: any, res: http.ServerResponse) => void

const MODERN = '2026-07-28'
const SERVER_INFO = { 'io.modelcontextprotocol/serverInfo': { name: 'fixture-modern', version: '1' } }

/** A loopback fixture on an ephemeral port that records every request it receives. */
async function serve(t: test.TestContext, handler: Handler) {
  const seen: Seen[] = []
  const server = http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : null
    seen.push({ method: req.method!, headers: req.headers, body })
    handler(req, body, res)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const close = () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) })
  t.after(close)
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, seen, close }
}

const send = (res: http.ServerResponse, status: number, message?: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers })
  res.end(message === undefined ? undefined : JSON.stringify(message))
}
const sse = (message: unknown) => `data: ${JSON.stringify(message)}\n\n`
const decode = (value: string) => value.startsWith('=?base64?') ? Buffer.from(value.slice(9, -2), 'base64').toString('utf8') : value

/** A 2026-07-28 server: stateless, strict about headers and metadata, tools split over two pages. */
function modern(t: test.TestContext) {
  const first: any[] = [
    { name: 'echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } }, annotations: { readOnlyHint: true } },
    { name: 'media', inputSchema: { type: 'object' } },
  ]
  const second = [
    { name: 'region', inputSchema: { type: 'object', properties: { place: { type: 'object', properties: { region: { type: 'string', 'x-mcp-header': 'Region' } } } } } },
    { name: 'bad', inputSchema: { type: 'object', properties: { size: { type: 'number', 'x-mcp-header': 'Size' } } } },
  ]
  let listen: { res: http.ServerResponse; id: number } | null = null
  return serve(t, (req, body, res) => {
    if (req.method !== 'POST') return send(res, 405)
    const fail = (status: number, code: number, message: string, data?: unknown) => send(res, status, { jsonrpc: '2.0', id: body.id ?? null, error: { code, message, data } })
    const ok = (result: object) => send(res, 200, { jsonrpc: '2.0', id: body.id, result: { resultType: 'complete', ...result } })
    if (req.headers['mcp-protocol-version'] !== MODERN || body.params?._meta?.['io.modelcontextprotocol/protocolVersion'] !== MODERN) {
      return fail(400, -32022, 'Unsupported protocol version', { supported: [MODERN] })
    }
    if (req.headers['mcp-method'] !== body.method) return fail(400, -32020, 'Header mismatch')
    if (body.method === 'tools/call' && decode(String(req.headers['mcp-name'])) !== body.params.name) return fail(400, -32020, 'Header mismatch')
    if (body.method === 'server/discover') return ok({ supportedVersions: [MODERN], capabilities: { tools: { listChanged: true } }, _meta: SERVER_INFO })
    if (body.method === 'tools/list' && !body.params.cursor) return ok({ tools: first, nextCursor: 'page-2' })
    if (body.method === 'tools/list') {
      // The second page arrives as an event stream after a keep-alive and a progress notification.
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(': keep-alive\n\n' + 'event: message\n' + sse({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: 1 } }))
      return res.end(sse({ jsonrpc: '2.0', id: body.id, result: { resultType: 'complete', tools: second } }))
    }
    if (body.method === 'subscriptions/listen') {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(sse({ jsonrpc: '2.0', method: 'notifications/subscriptions/acknowledged', params: { _meta: { 'io.modelcontextprotocol/subscriptionId': body.id } } }))
      listen = { res, id: body.id }
      return
    }
    const { name, arguments: args } = body.params
    if (name === 'echo') return ok({ content: [{ type: 'text', text: 'echo: ' + args.text }] })
    if (name === 'media') {
      return ok({ content: [
        { type: 'image', data: Buffer.alloc(3072).toString('base64'), mimeType: 'image/png' },
        { type: 'resource_link', uri: 'file:///report.md', name: 'report.md', mimeType: 'text/markdown' },
        { type: 'resource', resource: { uri: 'memo://1', mimeType: 'text/plain', text: 'embedded text' } },
      ], structuredContent: { rows: 2 } })
    }
    if (name === 'region') return ok({ content: [{ type: 'text', text: 'region=' + decode(String(req.headers['mcp-param-region'])) }] })
    if (name === 'fail') return ok({ content: [{ type: 'text', text: 'boom' }], isError: true })
    if (name === 'mutate') {
      first.push({ name: 'added', inputSchema: { type: 'object' } })
      listen?.res.write(sse({ jsonrpc: '2.0', method: 'notifications/tools/list_changed', params: { _meta: { 'io.modelcontextprotocol/subscriptionId': listen.id } } }))
      return ok({ content: [{ type: 'text', text: 'mutated' }] })
    }
    fail(404, -32601, 'Method not found')
  })
}

/** A 2025-06-18 server with sessions. `offer` makes it answer the modern probe with -32022 and those versions. */
function legacy(t: test.TestContext, offer?: string[]) {
  const sessions = new Set<string>()
  let count = 0
  const version = offer?.[0] ?? '2025-06-18'
  const fixture = serve(t, (req, body, res) => {
    const session = String(req.headers['mcp-session-id'] || '')
    if (req.method === 'DELETE') {
      sessions.delete(session)
      return send(res, 200)
    }
    if (req.method !== 'POST') return send(res, 405)
    if (body.method === 'initialize') {
      const id = 'session-' + ++count
      sessions.add(id)
      return send(res, 200, { jsonrpc: '2.0', id: body.id, result: { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: 'fixture-legacy' } } }, { 'mcp-session-id': id })
    }
    if (!session) {
      if (offer) return send(res, 400, { jsonrpc: '2.0', id: body.id, error: { code: -32022, message: 'Unsupported protocol version', data: { supported: offer, requested: MODERN } } })
      res.writeHead(400, { 'content-type': 'text/plain' })
      return res.end('Bad Request: No valid session ID provided')
    }
    if (!sessions.has(session)) return send(res, 404)
    if (req.headers['mcp-protocol-version'] !== version) return send(res, 400)
    if (body.id === undefined) return send(res, 202)
    const ok = (result: object) => send(res, 200, { jsonrpc: '2.0', id: body.id, result })
    if (body.method === 'tools/list') return ok({ tools: [{ name: 'echo', inputSchema: { type: 'object' } }] })
    if (body.method === 'tools/call') return ok({ content: [{ type: 'text', text: 'legacy echo' }] })
    if (body.method === 'ping') return ok({})
    send(res, 200, { jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'Method not found' } })
  })
  return fixture.then(server => ({ ...server, expire: () => sessions.clear() }))
}

test('modern servers get stateless requests with the protocol, method and name headers', async t => {
  const server = await modern(t)
  const client = new McpClient({ url: server.url, headers: { Authorization: 'Bearer fixture' } })
  t.after(() => client.close())
  const tools = await client.connect()
  assert.equal(client.era, 'modern')
  assert.equal(client.protocolVersion, MCP_PROTOCOL_VERSION)
  assert.equal(client.serverInfo.name, 'fixture-modern')
  // Both pages are listed; a tool with an invalid x-mcp-header declaration is excluded.
  assert.deepEqual(tools.map(tool => tool.name), ['echo', 'media', 'region'])
  assert.equal(await client.call('echo', { text: 'hi' }), 'echo: hi')
  for (const { method, headers, body } of server.seen.filter(s => s.method === 'POST')) {
    assert.equal(headers['mcp-protocol-version'], MODERN)
    assert.equal(headers['mcp-method'], body.method)
    assert.equal(headers.authorization, 'Bearer fixture')
    assert.equal(headers['mcp-session-id'], undefined, method)
    assert.deepEqual(body.params._meta['io.modelcontextprotocol/clientCapabilities'], {})
  }
  assert.equal(server.seen.find(s => s.body?.method === 'tools/call')!.headers['mcp-name'], 'echo')
  assert.ok(client.lastConnectedAt > 0)
  assert.ok(await client.health() >= 0)
  assert.equal(server.seen.at(-1)!.body.method, 'server/discover')
})

test('tool results keep images, links and embedded resources instead of flattening them', async t => {
  const server = await modern(t)
  const client = new McpClient({ url: server.url })
  t.after(() => client.close())
  await client.connect()
  const result = await client.callTool('media', {})
  assert.deepEqual(result.content.map(c => c.type), ['image', 'resource_link', 'resource'])
  assert.equal((result.content[0] as any).mimeType, 'image/png')
  assert.deepEqual(result.structuredContent, { rows: 2 })
  const text = await client.call('media', {})
  assert.match(text, /^\[image: image\/png, 3 KB\]$/m)
  assert.match(text, /^\[resource link\] report\.md <file:\/\/\/report\.md> \(text\/markdown\)$/m)
  assert.match(text, /^\[resource\] <memo:\/\/1> \(text\/plain\)\nembedded text$/m)
  await assert.rejects(client.call('fail', {}), (error: any) => error.toolError === true && error.message === 'boom')
})

test('x-mcp-header arguments are mirrored into Mcp-Param headers, Base64-encoded when not plain ASCII', async t => {
  const server = await modern(t)
  const client = new McpClient({ url: server.url })
  t.after(() => client.close())
  await client.connect()
  assert.equal(await client.call('region', { place: { region: 'us-west1' } }), 'region=us-west1')
  assert.equal(server.seen.at(-1)!.headers['mcp-param-region'], 'us-west1')
  assert.equal(await client.call('region', { place: { region: 'Zürich' } }), 'region=Zürich')
  assert.match(String(server.seen.at(-1)!.headers['mcp-param-region']), /^=\?base64\?[A-Za-z0-9+/=]+\?=$/)
  assert.equal(headerValue(' padded'), '=?base64?IHBhZGRlZA==?=')
  assert.equal(headerValue('=?base64?abc?='), '=?base64?PT9iYXNlNjQ/YWJjPz0=?=')
  assert.equal(headerValue('plain value'), 'plain value')
})

test('a tools/list_changed notification on subscriptions/listen refreshes the tool list', async t => {
  const server = await modern(t)
  const changed = Promise.withResolvers<string[]>()
  const client = new McpClient({ url: server.url, onToolsChanged: tools => changed.resolve(tools.map(tool => tool.name)) })
  t.after(() => client.close())
  await client.connect()
  for (let i = 0; i < 100 && !server.seen.some(s => s.body?.method === 'subscriptions/listen'); i++) await new Promise(r => setTimeout(r, 10))
  const listen = server.seen.find(s => s.body?.method === 'subscriptions/listen')!
  assert.deepEqual(listen.body.params.notifications, { toolsListChanged: true })
  await client.call('mutate', {})
  assert.deepEqual(await changed.promise, ['echo', 'media', 'added', 'region'])
})

test('legacy servers get initialize, then the session id and the negotiated revision on every request', async t => {
  const server = await legacy(t)
  const client = new McpClient({ url: server.url })
  const tools = await client.connect()
  assert.deepEqual(tools.map(tool => tool.name), ['echo'])
  assert.equal(client.era, 'legacy')
  assert.equal(client.protocolVersion, '2025-06-18')
  assert.deepEqual(server.seen.map(s => s.body?.method), ['server/discover', 'initialize', 'notifications/initialized', 'tools/list'])
  assert.equal(server.seen[1].body.params.protocolVersion, '2025-11-25')
  assert.equal(server.seen[1].headers['mcp-session-id'], undefined)
  assert.equal(server.seen[1].headers['mcp-protocol-version'], undefined)
  for (const later of server.seen.slice(2)) {
    assert.equal(later.headers['mcp-session-id'], 'session-1')
    assert.equal(later.headers['mcp-protocol-version'], '2025-06-18')
    assert.equal(later.headers['mcp-method'], undefined)
  }
  assert.ok(await client.health() >= 0)
  assert.equal(server.seen.at(-1)!.body.method, 'ping')
  await client.close()
  assert.equal(server.seen.at(-1)!.method, 'DELETE')
  assert.equal(server.seen.at(-1)!.headers['mcp-session-id'], 'session-1')
})

test('an expired legacy session is initialised again and the request is retried once', async t => {
  const server = await legacy(t)
  const client = new McpClient({ url: server.url })
  t.after(() => client.close())
  await client.connect()
  server.expire()
  assert.equal(await client.call('echo', {}), 'legacy echo')
  assert.deepEqual(server.seen.slice(4).map(s => [s.body?.method, s.headers['mcp-session-id']]), [
    ['tools/call', 'session-1'], ['initialize', undefined], ['notifications/initialized', 'session-2'], ['tools/call', 'session-2'],
  ])
  assert.equal(client.session, 'session-2')
})

test('a modern refusal that lists only older revisions leads to initialize with one of them', async t => {
  const server = await legacy(t, ['2025-03-26'])
  const client = new McpClient({ url: server.url })
  t.after(() => client.close())
  await client.connect()
  assert.equal(client.protocolVersion, '2025-03-26')
  assert.equal(server.seen[1].body.params.protocolVersion, '2025-03-26')
})

test('health records the last error and keeps the last successful contact', async t => {
  const server = await legacy(t)
  const client = new McpClient({ url: server.url })
  await client.connect()
  const contact = client.lastConnectedAt
  await server.close()
  await assert.rejects(client.health())
  assert.notEqual(client.lastError, '')
  assert.equal(client.lastConnectedAt, contact)
  const aborted = AbortSignal.abort()
  await assert.rejects(client.callTool('echo', {}, { signal: aborted }))
})
