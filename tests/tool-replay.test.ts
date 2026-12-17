import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openaiClient } from '../packages/providers/src/clients/openai'
import { anthropicClient } from '../packages/providers/src/clients/anthropic'

for (const messages of [false, true]) {
  test((messages ? 'Messages' : 'Chat Completions') + ' dispatches each repeated ID once per response', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'tool-replay-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const path = join(dir, 'writes')
    const client = messages ? anthropicClient('fixture', 'sample') : openaiClient('openai', 'https://api.openai.com/v1', 'fixture', 'sample')
    const call = (id: string, text: string) => messages
      ? { type: 'tool_use', id, name: 'append', input: { text } }
      : { type: 'function', id, function: { name: 'append', arguments: JSON.stringify({ text }) } }
    const first = call('a', 'A')
    const denied = call('b', 'B')
    const responses = [
      [first, call('a', 'different')],
      [first, first, denied, denied],
      [call('c', 'B'), first],
      [],
    ]
    const requests: any[] = []
    t.mock.method(globalThis, 'fetch', async (_url, init) => {
      requests.push(JSON.parse(init.body))
      const calls = responses.shift()!
      return Response.json(messages
        ? { content: calls, stop_reason: calls.length ? 'tool_use' : 'end_turn' }
        : { choices: [{ message: { tool_calls: calls } }] })
    })
    const attempts: string[] = []
    const complete = () => client.complete({
      system: 'Test', messages: [], max_tokens: 200,
      tools: [{ name: 'append', description: 'Append text', input_schema: { type: 'object' } }],
      async onTool(_, { text }) {
        attempts.push(String(text))
        if (attempts.length === 2) throw Error('Permission denied')
        await appendFile(path, String(text))
        return 'Written'
      },
    })
    await assert.rejects(complete, /conflicting tool calls/)
    assert.deepEqual(attempts, [])
    await complete()
    assert.deepEqual(attempts, ['A', 'B', 'B', 'A'])
    assert.equal(await readFile(path, 'utf8'), 'ABA')
    const history = requests[2].messages
    const assistant = history.find((m: any) => m.role === 'assistant')
    assert.equal((messages ? assistant.content : assistant.tool_calls).length, 2)
    const outputs = messages ? history.at(-1).content : history.filter((m: any) => m.role === 'tool')
    assert.equal(outputs.length, 2)
    assert.match(outputs[1].content, /Permission denied/)
    assert.equal(responses.length, 0)
  })
}
