import assert from 'node:assert/strict'
import test from 'node:test'
import { price, readConfig } from '../src/config.js'
import { createTrialHandler } from '../src/index.js'
import { readUsage } from '../src/ledger.js'
import { completion } from '../src/policy.js'
import { call, env, prompt } from './helpers.js'

const config = readConfig(env)!

test('disabled installations do not open a database, offer login or issue upstream requests', async () => {
  const trial = await createTrialHandler({}, async () => assert.fail('Unexpected upstream request'))
  const status = await call(trial, 'status')
  assert.equal(status.json().enabled, false)
  assert.deepEqual(status.json().modes, [])
  assert.equal((await call(trial, 'github/start')).statusCode, 404)
  assert.equal((await call(trial, 'v1/chat/completions', prompt)).statusCode, 404)
  assert.equal(await trial({ url: '/api/trial-other' } as never, {} as never), false)
  await trial.close()
})

test('enabling requires explicit limits, secure origins and credentials for each chosen mode', () => {
  assert.equal(readConfig({ OPENDEVV_TRIAL_ENABLED: '0' }), null)
  assert.throws(() => readConfig({ OPENDEVV_TRIAL_ENABLED: 'true' }))
  for (const [key, value] of Object.entries({
    MODE: 'github', ACCOUNT_MICROS: '1', GLOBAL_MICROS: '0', ACCOUNT_TOKENS: 'abc',
    ORIGIN: 'http://site.example', ENDPOINT: 'https://provider.example/v1/chat/completions?key=value',
    CONCURRENCY: '-1', API_KEY: '', OUTPUT_TOKENS: '1500'
  })) assert.throws(() => readConfig({ ...env, ['OPENDEVV_TRIAL_' + key]: value }))
  assert.ok(readConfig({ ...env, OPENDEVV_TRIAL_ORIGIN: 'http://127.0.0.1:3001' }))
})

test('requests cannot select a different model, route, external file or hosted tool', () => {
  for (const override of [
    { model: 'other' }, { endpoint: 'https://other.example' }, { n: 2 }, { stream: 'false' },
    { max_completion_tokens: 1 }, { max_tokens: -1 }, { temperature: 3 },
    { messages: [{ role: 'user', content: [{ type: 'image_url' }] }] },
    { tools: [{ type: 'web_search' }] }, { tools: [{ type: 'function', function: { name: 'bad name' } }] }
  ]) assert.throws(() => completion({ ...prompt, ...override }, config))
})

test('local tool conversations keep call IDs and receive operator output caps', () => {
  const toolCall = { id: 'call-1', type: 'function', function: { name: 'read_file', arguments: '{}' } }
  const messages = [...prompt.messages, { role: 'assistant', tool_calls: [toolCall], content: null },
    { role: 'tool', tool_call_id: 'call-1', content: 'Local result' }]
  const tools = [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } }]
  const response = completion({ ...prompt, tools, messages, stream: true }, config)
  assert.equal(response.output, config.output)
  assert.deepEqual(JSON.parse(response.body), {
    ...prompt, messages, tools, stream: true, stream_options: { include_usage: true }, max_tokens: config.output
  })
  const modern = completion(prompt, { ...config, outputField: 'max_completion_tokens' })
  assert.equal(JSON.parse(modern.body).max_completion_tokens, config.output)
  assert.equal(JSON.parse(modern.body).max_tokens, undefined)
})

test('costs round upwards and untrustworthy usage never earns a refund', () => {
  assert.equal(price(1, 1), 1)
  assert.equal(price(9_999_999, 999_999_999), 9_999_998_991)
  assert.equal(readUsage({ prompt_tokens: -1, completion_tokens: 5 }), undefined)
  assert.equal(readUsage({ prompt_tokens: 1, completion_tokens: 5, total_tokens: 7 }), undefined)
  assert.deepEqual(readUsage({ prompt_tokens: 1, completion_tokens: 5 }), { input: 1, output: 5 })
})
