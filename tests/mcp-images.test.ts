import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { McpClient, MCP_PROTOCOL_VERSION, isReadOnlyMcpTool, wrapUntrusted } from '../packages/harness/src/mcp'
import { runServers, type McpServerRecord } from '../packages/harness/src/mcp/records'
import { MAX_IMAGE_BYTES } from '../packages/harness/src/tools/image'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { IMAGE_NOT_SENT, IMAGES_FOLLOW } from '../packages/providers/src/clients/toolCalls'

/* Images an MCP tool returns reach the model as image parts beside the result's text where the model client can send
 * them, and as that text alone where it cannot. The MCP server is an in-memory transport and every provider request
 * goes to a mocked fetch: nothing leaves this process. */

// A 1×1 transparent PNG, and the leading bytes of a JPEG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64')
const DATA_URL = 'data:image/png;base64,' + PNG
const SHOT = [{ type: 'text', text: 'Login page' }, { type: 'image', data: PNG, mimeType: 'image/png' }]
/** The text of SHOT as the model reads it: the server's text, the image's label, wrapped as untrusted data. */
const SAID = wrapUntrusted('Shots', 'screenshot', 'Login page\n[image: image/png, 1 KB]')

/** A connected MCP client whose one read-only tool, screenshot, answers with `content`. */
async function screenshotServer(content: unknown[]) {
  const transport: any = {
    kind: 'stdio', era: 'modern', version: '',
    async request(method: string) {
      if (method === 'server/discover') return { supportedVersions: [MCP_PROTOCOL_VERSION], capabilities: { tools: {} } }
      if (method === 'tools/list') {
        return { tools: [{ name: 'screenshot', description: 'Capture the page', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }] }
      }
      if (method === 'tools/call') return { content }
      throw new Error('Unexpected request ' + method)
    },
    async notify() {},
    reset() {},
    async close() {},
  }
  const client = new McpClient({ transport })
  return { client, tools: await client.connect() }
}

/** An engine with that server, built the way runs.ts builds it, and the screenshot tool as the model is offered it. */
async function engineWith(content: unknown[]) {
  const { client, tools } = await screenshotServer(content)
  const record = { id: 'm_shots', name: 'Shots', slug: 'shots', enabled: true, transport: 'stdio' } as McpServerRecord
  const { servers } = runServers([{ record, client, tools }], 'ws_a', 10, isReadOnlyMcpTool)
  const events: any[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test' }, ws: new Workspace({ kind: 'local', name: 'sample', source: {} }),
    mcp: servers, emit: (e: any) => events.push(e), approve: async () => 'yes',
  })
  engine.agentsMd = ''
  const tool = engine.tools('read').find((entry: any) => entry.name === 'mcp__shots__screenshot')!
  assert.ok(tool, 'the read-only tool is offered')
  const look = () => engine.call({ agent: 'builder', system: 'Test', messages: [{ role: 'user', content: 'Look' }], tools: [tool] })
  return { engine, events, client, look }
}

/** Answers each provider request with the next reply (an object as JSON, a Response as it is) and records the bodies. */
function serve(t: any, replies: any[]) {
  const sent: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    sent.push(JSON.parse(init.body))
    const next = replies.shift()
    return next instanceof Response ? next : Response.json(next)
  })
  return sent
}

const anthropicUse = { content: [{ type: 'tool_use', id: 'tu1', name: 'mcp__shots__screenshot', input: {} }], stop_reason: 'tool_use' }
const anthropicText = (text: string) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' })
const chatCall = { choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'mcp__shots__screenshot', arguments: '{}' } }] } }] }
const chatText = (content: string) => ({ choices: [{ message: { content } }] })

test('Anthropic gets an MCP image inside the tool result, beside the text, and no event holds its bytes', async t => {
  const { engine, events, look } = await engineWith(SHOT)
  engine.client = anthropicClient('key', 'sample')
  const sent = serve(t, [anthropicUse, anthropicText('A login form.')])
  assert.equal((await look()).text, 'A login form.')
  assert.deepEqual(sent[1].messages.at(-1).content, [{
    type: 'tool_result', tool_use_id: 'tu1', is_error: false,
    content: [{ type: 'text', text: SAID }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }],
  }])
  assert.ok(!JSON.stringify(events).includes(PNG), 'no event, so no session or trace, holds the bytes')
})

test('only valid PNG, JPEG, GIF or WebP Base64 within the size cap goes as an image; the rest keep their labels', async t => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')
  // Valid Base64 that starts like a PNG but decodes to more than the cap.
  const oversized = PNG.slice(0, 16) + 'A'.repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4)
  const { engine, look } = await engineWith([
    { type: 'text', text: 'Captures' },
    { type: 'image', data: PNG, mimeType: 'image/png' },
    { type: 'image', data: JPEG, mimeType: 'image/jpeg' },
    { type: 'image', data: JPEG, mimeType: 'image/png' },
    { type: 'image', data: 'not base64!', mimeType: 'image/png' },
    { type: 'image', data: svg, mimeType: 'image/svg+xml' },
    { type: 'image', data: oversized, mimeType: 'image/png' },
    { type: 'audio', data: PNG, mimeType: 'audio/wav' },
  ])
  engine.client = anthropicClient('key', 'sample')
  const sent = serve(t, [anthropicUse, anthropicText('Two images.')])
  await look()
  const [result] = sent[1].messages.at(-1).content
  assert.deepEqual(result.content.slice(1), [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } },
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } },
  ])
  assert.equal(result.content[0].text, wrapUntrusted('Shots', 'screenshot', [
    'Captures',
    '[image: image/png, 1 KB]',
    '[image: image/jpeg, 1 KB]',
    // A JPEG sent as a PNG would make the API refuse the whole request.
    '[image: image/png, 1 KB, not shown]',
    '[image: image/png, 1 KB, not shown]',
    '[image: image/svg+xml, 1 KB, not shown]',
    '[image: image/png, 3.5 MB, not shown]',
    '[audio: audio/wav, 1 KB]',
  ].join('\n')))
})

test('one result passes on at most four images and keeps every text part', async () => {
  const { client } = await screenshotServer([
    { type: 'text', text: 'Frames' },
    ...Array.from({ length: 5 }, () => ({ type: 'image', data: PNG, mimeType: 'image/png' })),
    { type: 'text', text: 'Done' },
  ])
  const reply = await client.reply('screenshot', {})
  assert.equal(reply.images.length, 4)
  assert.deepEqual(reply.text.split('\n'), ['Frames', ...Array(4).fill('[image: image/png, 1 KB]'), '[image: image/png, 1 KB, not shown]', 'Done'])
  // The text-only call is unchanged: every image is a plain label.
  assert.equal(await client.call('screenshot', {}), ['Frames', ...Array(5).fill('[image: image/png, 1 KB]'), 'Done'].join('\n'))
})

test('Chat Completions gets an MCP image in a user message after the tool results', async t => {
  const { engine, look } = await engineWith(SHOT)
  engine.client = openaiClient('openai', 'https://api.openai.com/v1', 'key', 'sample')
  const sent = serve(t, [chatCall, chatText('A login form.')])
  assert.equal((await look()).text, 'A login form.')
  assert.deepEqual(sent[1].messages.slice(-2), [
    { role: 'tool', tool_call_id: 'c1', content: SAID },
    { role: 'user', content: [{ type: 'text', text: IMAGES_FOLLOW }, { type: 'image_url', image_url: { url: DATA_URL } }] },
  ])
})

test('the text-only trial route gets the result as text and is told the image was not sent', async () => {
  const { engine, look } = await engineWith(SHOT)
  const sent: any[] = []
  const replies = [chatCall, chatText('Done.')]
  const transport = async (body: any) => (sent.push(JSON.parse(JSON.stringify(body))), Response.json(replies.shift()))
  engine.client = openaiClient('builtin', '/api/trial/v1', '', 'sample', 8, { keyOptional: true, transport })
  await look()
  assert.deepEqual(sent[1].messages.at(-1), { role: 'tool', tool_call_id: 'c1', content: `${SAID}\n${IMAGE_NOT_SENT}` })
  assert.ok(!JSON.stringify(sent).includes(PNG), 'no request holds the image')
})

test('a model that refuses images gets the step again with the text alone', async t => {
  const { engine, look } = await engineWith(SHOT)
  // llama-server without a vision projector answers 500 to any request with an image.
  engine.client = openaiClient('llamacpp', 'http://localhost:8080/v1', '', 'sample')
  const refusal = new Response('{"error":{"code":500,"message":"image input is not supported"}}', { status: 500 })
  const sent = serve(t, [chatCall, refusal, chatText('I cannot see images here.')])
  assert.equal((await look()).text, 'I cannot see images here.')
  assert.equal(sent.length, 3)
  assert.deepEqual(sent[2].messages.slice(-2), [
    { role: 'tool', tool_call_id: 'c1', content: SAID },
    { role: 'user', content: `${IMAGES_FOLLOW}\n${IMAGE_NOT_SENT}` },
  ])
  assert.ok(!JSON.stringify(sent[2]).includes(PNG), 'the step went again without the image')
})
