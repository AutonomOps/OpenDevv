import assert from 'node:assert/strict'
import test from 'node:test'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { nextToolChoice } from '../packages/providers/src/clients/toolCalls'

const tools = [{ name: 'read_file', description: 'Read', input_schema: { type: 'object' }, readOnly: true }]
const base = { system: 'S', messages: [{ role: 'user' as const, content: 'Go' }], tools, onTool: async () => 'text' }

test('a tool choice holds until a reply calls a tool, none holds throughout, unknown names are not sent', () => {
  const names = ['read_file']
  assert.equal(nextToolChoice(undefined, false, names), undefined)
  assert.equal(nextToolChoice('auto', false, names), undefined)
  assert.equal(nextToolChoice('required', false, names), 'required')
  assert.equal(nextToolChoice('required', true, names), undefined)
  assert.equal(nextToolChoice('none', true, names), 'none')
  assert.deepEqual(nextToolChoice({ name: 'read_file' }, false, names), { name: 'read_file' })
  assert.equal(nextToolChoice({ name: 'write_file' }, false, names), undefined)
  assert.equal(nextToolChoice('required', false, []), undefined)
})

test('Chat Completions sends the choice until a tool is called, and drops it when the server refuses it', async (t) => {
  const bodies: any[] = []
  const replies: any[] = [
    { status: 400, body: { error: { message: "tool_choice 'required' is not supported" } } },
    { status: 200, body: { choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] } }] } },
    { status: 200, body: { choices: [{ message: { content: 'Done' } }] } },
  ]
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    bodies.push(JSON.parse(init.body))
    const next = replies.shift()
    return Response.json(next.body, { status: next.status })
  })
  const client = openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample')
  assert.equal((await client.complete({ ...base, tool_choice: 'required' })).text, 'Done')
  assert.deepEqual(bodies.map((b) => b.tool_choice), ['required', undefined, undefined])

  bodies.length = 0
  replies.push(
    { status: 200, body: { choices: [{ message: { content: null, tool_calls: [{ id: 'c2', type: 'function', function: { name: 'read_file', arguments: '{}' } }] } }] } },
    { status: 200, body: { choices: [{ message: { content: 'Done' } }] } },
  )
  await client.complete({ ...base, tool_choice: { name: 'read_file' } })
  assert.deepEqual(bodies.map((b) => b.tool_choice), [{ type: 'function', function: { name: 'read_file' } }, undefined])
})

test('Messages maps the choice to any, tool or none, and resets it after a tool call', async (t) => {
  const bodies: any[] = []
  const use = { content: [{ type: 'tool_use', id: 'u1', name: 'read_file', input: {} }], stop_reason: 'tool_use' }
  const done = { content: [{ type: 'text', text: 'Done' }], stop_reason: 'end_turn' }
  const replies = [use, done, use, done, done]
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    bodies.push(JSON.parse(init.body))
    return Response.json(replies.shift())
  })
  const client = anthropicClient('fixture', 'sample')
  await client.complete({ ...base, tool_choice: 'required' })
  await client.complete({ ...base, tool_choice: { name: 'read_file' } })
  await client.complete({ ...base, tool_choice: 'none' })
  assert.deepEqual(bodies.map((b) => b.tool_choice), [{ type: 'any' }, undefined, { type: 'tool', name: 'read_file' }, undefined, { type: 'none' }])
})

test('Responses sends the choice in its own shape and only before the first tool call', async (t) => {
  const encode = (event: object) => 'data: ' + JSON.stringify(event) + '\n\n'
  const stream = (...output: object[]) => new Response(encode({
    type: 'response.completed', response: { status: 'completed', output, usage: { input_tokens: 1, output_tokens: 1 } },
  }))
  const call = { type: 'function_call', id: 'fc1', call_id: 'call1', name: 'read_file', arguments: '{}', status: 'completed' }
  const answer = { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] }
  const bodies: any[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: any) => {
    bodies.push(JSON.parse(init.body))
    return bodies.length === 1 ? stream(call) : stream(answer)
  })
  const client = makeClient({ provider: 'openai', model: 'sample', apiKey: 'sample-key', openaiResponses: true })
  assert.equal((await client.complete({ ...base, tool_choice: { name: 'read_file' } })).text, 'Done')
  assert.deepEqual(bodies.map((b) => b.tool_choice), [{ type: 'function', name: 'read_file' }, undefined])
})
