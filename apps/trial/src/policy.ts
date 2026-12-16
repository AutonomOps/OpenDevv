import type { Config } from './config.js'
import { invalid } from './errors.js'

type Json = Record<string, unknown>

function object(value: unknown, keys?: string[]): asserts value is Json {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      (keys && Object.keys(value).some(key => !keys.includes(key)))) throw invalid()
}

function name(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) throw invalid()
}

function message(value: unknown) {
  object(value, ['role', 'content', 'tool_calls', 'tool_call_id', 'name'])
  if (value.name !== undefined) name(value.name)
  if (typeof value.role !== 'string' ||
      !['system', 'developer', 'user', 'assistant', 'tool'].includes(value.role)) throw invalid()
  if (value.role === 'tool') {
    if (typeof value.tool_call_id !== 'string' || !value.tool_call_id) throw invalid()
  } else if (value.tool_call_id !== undefined) throw invalid()
  if (value.tool_calls !== undefined) {
    if (value.role !== 'assistant' || !Array.isArray(value.tool_calls) ||
        !value.tool_calls.length || value.tool_calls.length > 128) throw invalid()
    for (const call of value.tool_calls) {
      object(call, ['id', 'type', 'function'])
      if (typeof call.id !== 'string' || call.type !== 'function') throw invalid()
      object(call.function, ['name', 'arguments'])
      name(call.function.name)
      if (typeof call.function.arguments !== 'string') throw invalid()
    }
    if (value.content == null) return
  }
  // Accept text only. URL-bearing image, audio and file parts have a different
  // cost model and could trigger fetches outside the operator's model policy.
  if (typeof value.content !== 'string') throw invalid()
}

export function completion(value: unknown, config: Config) {
  object(value, ['model', 'messages', 'max_tokens', 'max_completion_tokens', 'tools', 'tool_choice',
    'temperature', 'top_p', 'stream', 'stream_options'])
  if (value.model !== config.model || !Array.isArray(value.messages) ||
      !value.messages.length || value.messages.length > 512) throw invalid()
  for (const item of value.messages) message(item)
  if (value.tools !== undefined) {
    if (!Array.isArray(value.tools) || value.tools.length > 128) throw invalid()
    for (const tool of value.tools) {
      object(tool, ['type', 'function'])
      if (tool.type !== 'function') throw invalid()
      object(tool.function, ['name', 'description', 'parameters', 'strict'])
      name(tool.function.name)
      if (tool.function.description !== undefined && typeof tool.function.description !== 'string') throw invalid()
      if (tool.function.parameters !== undefined) object(tool.function.parameters)
      if (tool.function.strict !== undefined && typeof tool.function.strict !== 'boolean') throw invalid()
    }
  }
  if (value.tool_choice !== undefined && value.tool_choice !== 'none' && value.tool_choice !== 'auto' &&
      value.tool_choice !== 'required') throw invalid()
  if (value.stream !== undefined && typeof value.stream !== 'boolean') throw invalid()
  if (value.stream_options !== undefined) object(value.stream_options, ['include_usage'])
  if (value.temperature !== undefined && (typeof value.temperature !== 'number' ||
      value.temperature < 0 || value.temperature > 2)) throw invalid()
  if (value.top_p !== undefined && (typeof value.top_p !== 'number' || value.top_p < 0 || value.top_p > 1)) throw invalid()
  if (value.max_completion_tokens !== undefined && value.max_tokens !== undefined) throw invalid()
  const requested = value.max_completion_tokens ?? value.max_tokens ?? config.output
  if (typeof requested !== 'number' || !Number.isSafeInteger(requested) || requested < 1) throw invalid()
  const output = Math.min(requested, config.output)
  const body: Json = { ...value }
  delete body.max_tokens
  delete body.max_completion_tokens
  delete body.stream_options
  body[config.outputField] = output
  if (value.stream) body.stream_options = { include_usage: true }
  return { body: JSON.stringify(body), output, stream: value.stream === true }
}
