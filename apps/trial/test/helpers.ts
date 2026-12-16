import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { TrialHandler } from '../src/index.js'

export const env = {
  OPENDEVV_TRIAL_ENABLED: '1',
  OPENDEVV_TRIAL_MODE: 'invite',
  OPENDEVV_TRIAL_ORIGIN: 'https://site.example',
  OPENDEVV_TRIAL_DATABASE_URL: 'postgres://invalid.invalid/trial',
  OPENDEVV_TRIAL_ENDPOINT: 'https://provider.example/v1/chat/completions',
  OPENDEVV_TRIAL_API_KEY: 'test-provider-credential',
  OPENDEVV_TRIAL_MODEL: 'test-model',
  OPENDEVV_TRIAL_CONTEXT_TOKENS: '1024',
  OPENDEVV_TRIAL_OUTPUT_TOKENS: '256',
  OPENDEVV_TRIAL_INPUT_MICROS_PER_MILLION: '1000000',
  OPENDEVV_TRIAL_OUTPUT_MICROS_PER_MILLION: '2000000',
  OPENDEVV_TRIAL_ACCOUNT_TOKENS: '10000',
  OPENDEVV_TRIAL_ACCOUNT_MICROS: '10000',
  OPENDEVV_TRIAL_GLOBAL_MICROS: '1000000'
}

export const prompt = {
  model: 'test-model',
  messages: [{ role: 'user', content: 'A private message' }],
  max_tokens: 8192
}

class ResponseCapture extends EventEmitter {
  statusCode = 200
  headers: Record<string, string | string[]> = {}
  headersSent = false
  writableEnded = false
  destroyed = false
  text = ''
  setHeader(name: string, value: string | string[]) { this.headers[name.toLowerCase()] = value }
  write(value: string) { this.headersSent = true; this.text += value; return true }
  end(value = '') { this.write(value); this.writableEnded = true }
  destroy() { this.destroyed = true; this.emit('close') }
  cookies() { return [this.headers['set-cookie'] ?? ''].flat().map(cookie => cookie.split(';')[0]!).join('; ') }
  json() { return JSON.parse(this.text) }
}

export function call(handler: TrialHandler, path: string, payload?: unknown,
  headers: Record<string, string> = {}, signal?: AbortSignal) {
  const req = Object.assign(Readable.from(payload === undefined ? [] : [Buffer.from(JSON.stringify(payload))]), {
    url: '/api/trial/' + path, socket: { remoteAddress: '127.0.0.1' }, complete: true,
    method: payload === undefined ? 'GET' : 'POST',
    headers: {
      host: 'site.example', origin: env.OPENDEVV_TRIAL_ORIGIN,
      'content-type': 'application/json', 'x-opendevv-trial': '1', ...headers
    }
  })
  const res = new ResponseCapture()
  signal?.addEventListener('abort', () => res.destroy(), { once: true })
  return handler(req as unknown as IncomingMessage, res as unknown as ServerResponse).then(() => res)
}
