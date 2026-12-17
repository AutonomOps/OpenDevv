import assert from 'node:assert/strict'
import test from 'node:test'
import { modelProfile } from '../packages/harness/src/context/profile'
import { testedWindow } from '../packages/providers/src/diagnostics/capabilities'
import { runDoctor } from '../packages/providers/src/diagnostics/doctor'
import { providerById } from '../packages/providers/src/providers'
import { providerEndpoint } from '../packages/providers/src/secrets'

const completion = (message: unknown) => Response.json({ choices: [{ message }] })
const tool = { id: 'call', type: 'function', function: { name: 'get_time', arguments: '{}' } }

test('the connection test reports the window Ollama loaded the tested model with', async t => {
  const p = providerById('ollama')!
  const target = { p, base: p.base ?? '', key: '', model: 'qwen3.8:27b', origin: 'https://workspace.example' }
  let loaded: unknown = { models: [{ name: 'qwen3.8:27b', context_length: 8192 }] }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/api/ps')) return Response.json(loaded)
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'qwen3.8:27b' }] })
    return JSON.parse(String(init.body)).tools ? completion({ tool_calls: [tool] }) : completion({ content: 'OK' })
  })
  const tested = await runDoctor(target)
  assert.equal(tested.ok, true)
  assert.equal(tested.contextWindow, 8192)
  assert.equal(tested.checks.find(c => c.id === 'context')?.state, 'warn')
  // Another model's window says nothing about this one.
  loaded = { models: [{ name: 'llama4:8b', context_length: 4096 }] }
  assert.equal((await runDoctor(target)).contextWindow, undefined)
  loaded = { models: [] }
  assert.equal((await runDoctor(target)).contextWindow, undefined)
})

test('a tested window sizes runs only for the same server address and model', () => {
  const base = providerEndpoint('ollama', undefined)
  const settings = { windows: { ollama: { window: 8192, base, model: 'qwen3.8:27b' } } }
  assert.equal(testedWindow(settings, 'ollama', 'qwen3.8:27b'), 8192)
  assert.equal(testedWindow(settings, 'ollama', 'llama4:8b'), 0)
  assert.equal(testedWindow({ ...settings, bases: { ollama: 'http://gpu-box:11434/v1' } }, 'ollama', 'qwen3.8:27b'), 0)
  assert.equal(testedWindow({ windows: { ollama: { window: -1, base, model: 'm' } } }, 'ollama', 'm'), 0)
  assert.equal(testedWindow({}, 'ollama', 'm'), 0)
  const window = testedWindow(settings, 'ollama', 'qwen3.8:27b')
  assert.deepEqual(modelProfile({ provider: 'ollama', model: 'qwen3.8:27b', contextWindow: window }), { window: 8192, maxOut: 2048, local: true })
})
