import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { PROVIDERS, needsKey, providerById, routeFor, type Provider, type RouteState } from '../packages/providers/src/providers'
import { makeClient } from '../packages/providers/src/clients/makeClient'
import { authHeaders } from '../packages/providers/src/diagnostics/doctor'
import { acceptTrial, type TrialStatus } from '../packages/providers/src/trial'

type Contract = {
  id: string
  auth: 'messages' | 'bearer' | 'optional' | 'runtime' | 'session'
  base: string
  model: string
  source: 'default' | 'input' | 'runtime' | 'operator'
  endpoint?: 'configured'
}

// Keep the expected wire destinations independent of the implementation registry.
// Explicit input examples exercise provider-specific punctuation and deployment names.
// They make no availability claim about any particular user's account.
const contracts: Contract[] = [
  { id: 'test', auth: 'session', base: '/api/trial/v1', model: 'operator-model', source: 'operator' },
  { id: 'anthropic', auth: 'messages', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', source: 'default' },
  { id: 'openai', auth: 'bearer', base: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', source: 'input' },
  { id: 'gemini', auth: 'bearer', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', source: 'default' },
  { id: 'xai', auth: 'bearer', base: 'https://api.x.ai/v1', model: 'grok-3-mini', source: 'input' },
  { id: 'deepseek', auth: 'bearer', base: 'https://api.deepseek.com/v1', model: 'deepseek-flash', source: 'default' },
  { id: 'moonshot', auth: 'bearer', base: 'https://api.moonshot.ai/v1', model: 'kimi-k3.1-pro', source: 'default' },
  { id: 'zai', auth: 'bearer', base: 'https://api.z.ai/api/paas/v4', model: 'glm-5.3', source: 'default' },
  { id: 'minimax', auth: 'bearer', base: 'https://api.minimax.io/v1', model: 'MiniMax-M3.1-Flash', source: 'default' },
  { id: 'qwen', auth: 'bearer', base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', source: 'input' },
  { id: 'mistral', auth: 'bearer', base: 'https://api.mistral.ai/v1', model: 'codestral-latest', source: 'input' },
  { id: 'azure', auth: 'bearer', base: 'https://dev-team.openai.azure.com/openai/v1', model: 'engineering-deployment', source: 'input', endpoint: 'configured' },
  { id: 'bedrock', auth: 'bearer', base: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1', model: 'openai.gpt-oss-20b-1:0', source: 'input' },
  { id: 'cloudflare', auth: 'bearer', base: 'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1', model: '@cf/meta/llama-3.1-8b-instruct', source: 'input', endpoint: 'configured' },
  { id: 'cerebras', auth: 'bearer', base: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b', source: 'input' },
  { id: 'openrouter', auth: 'bearer', base: 'https://openrouter.ai/api/v1', model: 'moonshotai/kimi-k3', source: 'input' },
  { id: 'together', auth: 'bearer', base: 'https://api.together.xyz/v1', model: 'Qwen/Qwen3-32B', source: 'input' },
  { id: 'fireworks', auth: 'bearer', base: 'https://api.fireworks.ai/inference/v1', model: 'accounts/fireworks/models/qwen3-8b', source: 'input' },
  { id: 'groq', auth: 'bearer', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', source: 'input' },
  { id: 'claude-code', auth: 'runtime', base: 'claude-code', model: 'claude-code (Claude plan)', source: 'runtime' },
  { id: 'codex', auth: 'runtime', base: 'codex', model: 'codex (ChatGPT plan)', source: 'runtime' },
  { id: 'zai-plan', auth: 'bearer', base: 'https://api.z.ai/api/coding/paas/v4', model: 'glm-5.3', source: 'default' },
  { id: 'ollama', auth: 'optional', base: 'http://localhost:11434/v1', model: 'qwen3:8b', source: 'input' },
  { id: 'llamacpp', auth: 'optional', base: 'http://localhost:8080/v1', model: 'local-model.Q4_K_M.gguf', source: 'input' },
  { id: 'lmstudio', auth: 'optional', base: 'http://localhost:1234/v1', model: 'openai/gpt-oss-20b', source: 'input' },
  { id: 'vllm', auth: 'optional', base: 'http://localhost:8000/v1', model: 'gpu-pool/vllm-model', source: 'input' },
  { id: 'sglang', auth: 'optional', base: 'http://localhost:30000/v1', model: 'gpu-pool/sglang-model', source: 'input' },
  { id: 'trtllm', auth: 'optional', base: 'http://localhost:8000/v1', model: 'gpu-pool/tensorrt-model', source: 'input' },
  { id: 'custom', auth: 'optional', base: 'https://inference.example/region/v1', model: 'org/team/model', source: 'input', endpoint: 'configured' },
]

const request = { system: 'Answer briefly', messages: [{ role: 'user' as const, content: 'Status?' }], max_tokens: 24 }
const credential = 'fixture-credential'
const reply = { choices: [{ message: { content: 'Ready' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }

beforeEach(() => {
  const tab = new Map<string, string>()
  Object.assign(globalThis, {
    window: {}, location: new URL('https://workspace.example/'),
    sessionStorage: {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => tab.set(key, value),
      removeItem: (key: string) => tab.delete(key)
    },
    fetch: () => assert.fail('Unexpected request')
  })
})

async function checkRuntime(p: Provider, contract: Contract, state: RouteState) {
  assert.equal(p.api, 'runtime')
  assert.equal(routeFor(p, state, false), null)
  const route = routeFor(p, state, true)
  assert.ok(route)
  assert.equal(route.apiKey, '')
  const calls: Array<[string, { prompt: string; root: string; requestId: string }]> = []
  window.opendevvNative = {
    runtime: {
      async run(kind: string, options: { prompt: string; root: string; requestId: string }) {
        calls.push([kind, options])
        return { ok: true, text: 'Ready' }
      }
    }
  } as any
  await assert.rejects(makeClient(route).complete(request), /project folder/)
  assert.equal(calls.length, 0)
  const client = makeClient(route, { bridge: window.opendevvNative!, root: 'active/site' })
  assert.equal(client.model, contract.model)
  assert.equal((await client.complete(request)).text, 'Ready')
  const { requestId } = calls[0][1]
  assert.match(requestId, /^[a-f0-9-]{36}$/)
  assert.deepEqual(calls, [[contract.base, { prompt: 'Answer briefly\n\nStatus?', root: 'active/site', requestId }]])
}

test('concurrent CLI calls bind to their own grant and only cancel the stopped request', async () => {
  const calls: { root: string; requestId: string; finish: () => void }[] = []
  const cancelled: string[] = []
  const bridge = {
    runtime: {
      run(_kind: string, { root, requestId }: { root: string; requestId: string }) {
        return new Promise(resolve => {
          calls.push({ root, requestId, finish: () => resolve({ ok: true, text: root }) })
        })
      },
    },
    async cancel(id: string) { cancelled.push(id); return true },
  } as any
  const client = (root: string) => makeClient({ provider: 'codex' }, { root, bridge })
  const first = new AbortController(), second = new AbortController()
  const left = client('left/site').complete({ ...request, signal: first.signal })
  const right = client('right/site').complete({ ...request, signal: second.signal })
  assert.deepEqual(calls.map(c => c.root), ['left/site', 'right/site'])
  assert.notEqual(calls[0].requestId, calls[1].requestId)
  first.abort()
  calls.forEach(c => c.finish())
  await assert.rejects(left, { name: 'AbortError' })
  assert.equal((await right).text, 'right/site')
  second.abort()
  await assert.rejects(client('left/site').complete({ ...request, signal: first.signal }), { name: 'AbortError' })
  assert.equal(calls.length, 2)
  assert.deepEqual(cancelled, [calls[0].requestId])
})

async function checkTrial(p: Provider, contract: Contract, state: RouteState) {
  const route = routeFor(p, state, false)
  assert.deepEqual(route, { provider: 'builtin', apiKey: '', model: contract.model })
  const client = makeClient(route)
  await assert.rejects(client.complete(request), /review the trial/)
  const status: TrialStatus = {
    enabled: true, authenticated: true, modes: ['invite'], models: [contract.model], consent: 'Example policy',
    githubLinked: false, requiresInvite: false, remainingTokens: 200, remainingMicros: 300,
    expiresAt: new Date(Date.now() + 60000).toISOString()
  }
  acceptTrial(status)
  const paths: string[] = []
  globalThis.fetch = async (url, init) => {
    paths.push(String(url))
    assert.equal(init?.mode, 'same-origin')
    assert.equal(init?.credentials, 'same-origin')
    assert.equal(init?.redirect, 'error')
    const headers = new Headers(init?.headers)
    assert.equal(headers.has('authorization'), false)
    if (url === '/api/trial/status') return Response.json(status)
    assert.equal(headers.get('X-OpenDevv-Consent'), '1')
    assert.equal(JSON.parse(String(init?.body)).model, contract.model)
    return Response.json(reply)
  }
  assert.equal((await client.complete(request)).text, 'Ready')
  assert.deepEqual(paths, ['/api/trial/status', contract.base + '/chat/completions'])
}

async function checkHttp(p: Provider, contract: Contract, state: RouteState) {
  const { id, auth, model, base, source, endpoint } = contract
  const messages = auth === 'messages'
  const optional = auth === 'optional'
  assert.equal(p.api, messages ? 'anthropic' : 'openai')
  assert.equal(needsKey(p), !optional)
  if (endpoint) assert.equal(routeFor(p, { ...state, bases: {} }, false), null)
  else assert.equal(p.base, base)
  if (source === 'default') assert.ok(p.models?.includes(model))
  else assert.equal(routeFor(p, { ...state, models: {} }, false), null)

  const route = routeFor(p, state, false)
  assert.deepEqual(route, { provider: id, model, apiKey: credential, baseUrl: messages ? undefined : base })
  const noKey = routeFor(p, { ...state, keys: { [id]: ' ' } }, false)
  if (optional) assert.ok(noKey)
  else {
    assert.equal(noKey, null)
    await assert.rejects(makeClient({ ...route, apiKey: '' }).complete(request), /API key/)
  }

  // Neither diagnostics nor direct clients should send a credential to a malformed endpoint.
  if (!messages) {
    const invalid = optional ? 'http://public.example/v1' : 'https://other.example/v1'
    for (const address of [invalid, base + '?token=private', base.replace('://', '://user:pass@')]) {
      assert.equal(routeFor(p, { ...state, bases: { [id]: address } }, false), null)
      await assert.rejects(makeClient({ ...route, baseUrl: address }).complete(request), /Check the server URL/)
    }
  }
  const wireReply = messages
    ? { content: [{ type: 'text', text: 'Ready' }], usage: { input_tokens: 3, output_tokens: 2 } }
    : reply

  // Exercise both browser fetch and the desktop bridge. The latter returns serialized responses.
  for (const desktop of [false, true]) {
    const calls: Array<{ url: string; init: RequestInit }> = []
    globalThis.fetch = async (url, init) => {
      assert.equal(desktop, false)
      calls.push({ url: String(url), init: init! })
      return Response.json(wireReply)
    }
    if (desktop) {
      window.opendevvNative = {
        async fetch(url: string, init: RequestInit) {
          calls.push({ url, init })
          return { status: 200, headers: {}, body: JSON.stringify(wireReply) }
        }
      } as any
    }
    for (const target of noKey ? [route, noKey] : [route]) {
      const result = await makeClient(target).complete(request)
      assert.equal(result.text, 'Ready')
      assert.deepEqual(result.usage, { in: 3, out: 2 })
      assert.equal(calls.length, 1)
      const { url, init } = calls.pop()!
      assert.equal(url, base + (messages ? '/messages' : '/chat/completions'))
      assert.equal(init.method, 'POST')
      if (!desktop) assert.equal(init.redirect, 'error')
      const body = JSON.parse(String(init.body))
      assert.equal(body.model, model)
      assert.equal(body[id === 'openai' ? 'max_completion_tokens' : 'max_tokens'], request.max_tokens)
      assert.deepEqual(body.messages, messages ? request.messages : [{ role: 'system', content: request.system }, ...request.messages])
      if (messages) assert.equal(body.system, request.system)
      assert.doesNotMatch(String(init.body), /fixture-credential/)
      const headers = new Headers(init.headers)
      assert.equal(headers.get('content-type'), 'application/json')
      assert.equal(headers.get('x-api-key'), messages ? credential : null)
      assert.equal(headers.get('authorization'), !messages && target.apiKey ? 'Bearer ' + credential : null)
      if (messages) assert.equal(headers.get('anthropic-version'), '2023-06-01')
      if (id === 'openrouter') assert.equal(headers.get('HTTP-Referer'), location.origin)
      headers.delete('content-type')
      assert.deepEqual(Object.fromEntries(headers), Object.fromEntries(new Headers(authHeaders(p, target.apiKey))))
    }
  }
}

for (const contract of contracts) {
  test('provider ' + contract.id + ' uses its registered transport and credentials', async () => {
    const { id, auth, source, model, base, endpoint } = contract
    const p = providerById(id)
    assert.ok(p)
    const state: RouteState = {
      provider: id, keys: { [id]: ' ' + credential + ' ' },
      models: source === 'input' || source === 'operator' ? { [id]: model } : {},
      bases: endpoint ? { [id]: base + '/chat/completions/' } : {}
    }
    if (auth === 'runtime') return checkRuntime(p, contract, state)
    if (auth === 'session') return checkTrial(p, contract, state)
    await checkHttp(p, contract, state)
  })
}

test('each registered provider has one distinct transport contract', () => {
  const ids = contracts.map(c => c.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(ids.sort(), PROVIDERS.map(p => p.id).sort())
})

test('Chat does not negotiate tools on credential or rate failures', async t => {
  const client = makeClient({ provider: 'openai', model: 'sample', apiKey: 'fixture' })
  for (const status of [401, 403, 429]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Unsupported tools', { status }))
    await assert.rejects(client.complete({
      ...request, tools: [{ name: 'read', description: 'Read file', input_schema: { type: 'object' } }],
    }), { status })
    assert.equal(fetch.mock.callCount(), 1)
    fetch.mock.restore()
  }
})

test('missing or invalid usage cannot turn a model answer into a zero-cost measurement', async t => {
  for (const provider of ['openai', 'anthropic']) {
    const client = makeClient({ provider, model: 'sample', apiKey: 'fixture' })
    const answer = provider === 'openai' ? { choices: reply.choices } : { content: [{ type: 'text', text: 'Ready' }] }
    for (const usage of [undefined, { prompt_tokens: 3, input_tokens: 3 },
      { prompt_tokens: 2, input_tokens: 2, completion_tokens: -1, output_tokens: -1 }]) {
      const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ...answer, usage }))
      assert.equal((await client.complete(request)).usage, null)
      fetch.mock.restore()
    }
  }
})
