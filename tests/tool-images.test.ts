import assert from 'node:assert/strict'
import test from 'node:test'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { IMAGE_NOT_SENT, IMAGES_FOLLOW } from '../packages/providers/src/clients/toolCalls'
import { completion } from '../apps/trial/src/policy'

// A 1×1 transparent PNG, and the reply view_image gives a client.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const DATA_URL = 'data:image/png;base64,' + PNG
const shot = { text: 'a.png: PNG image, 1 KB.', images: [{ mime: 'image/png', data: PNG }] }
const tools = [
  { name: 'view_image', description: 'View', input_schema: { type: 'object' }, readOnly: true },
  { name: 'read_file', description: 'Read', input_schema: { type: 'object' }, readOnly: true },
]
const onTool = async (tool: any) => (tool.name === 'view_image' ? shot : 'notes')
const request = { system: 'Look.', messages: [{ role: 'user' as const, content: 'Check the screenshot' }], tools, onTool, max_tokens: 256 }

/** Answers each request with the next reply (an object as JSON, a Response as it is) and records the bodies. */
function serve(t: any, replies: any[]) {
  const sent: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    sent.push(JSON.parse(init.body))
    const next = replies.shift()
    return next instanceof Response ? next : Response.json(next)
  })
  return sent
}

const chatCall = (...names: string[]) => ({
  choices: [{ message: { content: null, tool_calls: names.map((name, i) => ({ id: 'c' + i, type: 'function', function: { name, arguments: '{"path":"a.png"}' } })) } }],
})
const chatText = (content: string) => ({ choices: [{ message: { content } }] })

test('Anthropic gets the image inside the tool result, and a refused image is replaced by a note', async t => {
  const use = { content: [{ type: 'tool_use', id: 'tu1', name: 'view_image', input: { path: 'a.png' } }], stop_reason: 'tool_use' }
  const sent = serve(t, [use, new Response('{"error":{"message":"image exceeds 5 MB maximum"}}', { status: 400 }), { content: [{ type: 'text', text: 'A login form.' }], stop_reason: 'end_turn' }])
  const r = await anthropicClient('key', 'sample').complete(request)
  assert.equal(r.text, 'A login form.')
  const result = (body: any) => body.messages.at(-1).content[0]
  assert.deepEqual(result(sent[1]), {
    type: 'tool_result', tool_use_id: 'tu1', is_error: false,
    content: [{ type: 'text', text: shot.text }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }],
  })
  assert.deepEqual(result(sent[2]).content, [{ type: 'text', text: shot.text }, { type: 'text', text: IMAGE_NOT_SENT }], 'the step went again without it')
})

test('Chat Completions gets a turn\'s images in a user message after its tool results', async t => {
  const sent = serve(t, [chatCall('view_image', 'read_file'), chatText('A login form.')])
  await openaiClient('openai', 'https://api.openai.com/v1', 'key', 'sample').complete(request)
  assert.deepEqual(sent[1].messages.slice(2), [
    { role: 'assistant', content: null, tool_calls: chatCall('view_image', 'read_file').choices[0].message.tool_calls },
    { role: 'tool', tool_call_id: 'c0', content: shot.text },
    { role: 'tool', tool_call_id: 'c1', content: 'notes' },
    { role: 'user', content: [{ type: 'text', text: IMAGES_FOLLOW }, { type: 'image_url', image_url: { url: DATA_URL } }] },
  ])
})

test('a server that refuses images gets the step again without them, and no images after that', async t => {
  const refusal = new Response('{"error":{"message":"This model does not support image input"}}', { status: 400 })
  const sent = serve(t, [chatCall('view_image'), refusal, chatCall('view_image'), chatText('I cannot see images here.')])
  const r = await openaiClient('openai', 'https://api.openai.com/v1', 'key', 'sample').complete(request)
  assert.equal(r.text, 'I cannot see images here.')
  assert.equal(sent.length, 4)
  assert.deepEqual(sent[2].messages.slice(3), [
    { role: 'tool', tool_call_id: 'c0', content: shot.text },
    { role: 'user', content: `${IMAGES_FOLLOW}\n${IMAGE_NOT_SENT}` },
  ])
  assert.deepEqual(sent[3].messages.slice(-1), [{ role: 'tool', tool_call_id: 'c0', content: `${shot.text}\n${IMAGE_NOT_SENT}` }])
  assert.ok(sent.slice(2).every(body => !JSON.stringify(body).includes(PNG)), 'no image is sent again')
})

test('a request with images that fails with any status goes again without them, once', async t => {
  // llama-server without a vision projector answers 500, after view_image has already run.
  const failure = () => new Response('{"error":{"code":500,"message":"image input is not supported - hint: if this is unexpected, you may need to provide the mmproj"}}', { status: 500 })
  const sent = serve(t, [chatCall('view_image'), failure(), chatText('I cannot see images here.'), chatCall('view_image'), failure(), failure()])
  const client = () => openaiClient('llamacpp', 'http://localhost:8080/v1', '', 'sample')
  assert.equal((await client().complete(request)).text, 'I cannot see images here.')
  assert.deepEqual(sent[2].messages.slice(-1), [{ role: 'user', content: `${IMAGES_FOLLOW}\n${IMAGE_NOT_SENT}` }])
  assert.ok(!JSON.stringify(sent[2]).includes(PNG), 'the step went again without the image')
  // Once: the same failure without images is the server's own, and is reported.
  await assert.rejects(client().complete(request), /llama\.cpp API 500/)
  assert.equal(sent.length, 6)
})

test('the trial route never gets an image, so its requests stay text only', async () => {
  // builtinClient's own transport, recorded: the trial client is the 'builtin' kind on a fixed route.
  const sent: any[] = []
  const replies = [chatCall('view_image'), chatText('Done.')]
  const transport = async (body: any) => (sent.push(JSON.parse(JSON.stringify(body))), Response.json(replies.shift()))
  await openaiClient('builtin', '/api/trial/v1', '', 'sample', 8, { keyOptional: true, transport }).complete(request)
  const body = sent[1]
  assert.deepEqual(body.messages.at(-1), { role: 'tool', tool_call_id: 'c0', content: `${shot.text}\n${IMAGE_NOT_SENT}` })
  assert.doesNotThrow(() => completion(body, { model: 'sample', output: 1000, outputField: 'max_tokens' } as any))
})

test('JSON tool mode puts the image beside the result text', async t => {
  const call = chatText('```tool\n{"name": "view_image", "input": {"path": "a.png"}}\n```')
  const sent = serve(t, [call, chatText('A login form.')])
  await openaiClient('ollama', 'http://127.0.0.1:11434/v1', '', 'sample', 14, { toolMode: 'json' }).complete(request)
  assert.deepEqual(sent[1].messages.at(-1), {
    role: 'user',
    content: [{ type: 'text', text: `Result of view_image:\n${shot.text}` }, { type: 'image_url', image_url: { url: DATA_URL } }],
  })
})

test('Responses gets the images in a user message after the call outputs', async t => {
  const encode = (event: object) => 'data: ' + JSON.stringify(event) + '\n\n'
  const completed = (...output: object[]) => new Response(encode({
    type: 'response.completed', response: { status: 'completed', output, usage: { input_tokens: 1, output_tokens: 1 } },
  }))
  const call = { type: 'function_call', id: 'fc1', call_id: 'call1', name: 'view_image', arguments: '{"path":"a.png"}', status: 'completed' }
  const answer = { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'A login form.' }] }
  const sent = serve(t, [completed(call), new Response('', { status: 400 }), completed(answer)])
  const r = await makeClient({ provider: 'openai', model: 'sample', apiKey: 'key', openaiResponses: true }).complete(request)
  assert.equal(r.text, 'A login form.')
  assert.deepEqual(sent[1].input.slice(1), [
    call,
    { type: 'function_call_output', call_id: 'call1', output: shot.text },
    { role: 'user', content: [{ type: 'input_text', text: IMAGES_FOLLOW }, { type: 'input_image', image_url: DATA_URL, detail: 'auto' }] },
  ])
  assert.deepEqual(sent[2].input.at(-1).content[1], { type: 'input_text', text: IMAGE_NOT_SENT }, 'a refused image is replaced by a note')
})
