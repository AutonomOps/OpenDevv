import { once } from 'node:events'
import type { ServerResponse } from 'node:http'
import type { Pool } from 'pg'
import type { Config } from './config.js'
import { TrialError, upstreamError } from './errors.js'
import { readUsage, reserve, settle, type Usage } from './ledger.js'
import type { completion } from './policy.js'

const maxResponse = 8 * 1024 * 1024

async function *chunks(response: Response, signal: AbortSignal) {
  if (!response.body) throw upstreamError()
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxResponse) throw upstreamError()
      yield decoder.decode(value, { stream: true })
    }
    yield decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function parse(data: string) {
  let event
  try { event = JSON.parse(data) } catch { throw upstreamError() }
  if (!event || event.error || !Array.isArray(event.choices)) throw upstreamError()
  return event
}

async function stream(response: Response, res: ServerResponse, signal: AbortSignal) {
  if (!response.headers.get('content-type')?.startsWith('text/event-stream')) throw upstreamError()
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('X-Accel-Buffering', 'no')
  let pending = ''
  let usage: Usage | undefined
  for await (const chunk of chunks(response, signal)) {
    pending += chunk
    let boundary
    while ((boundary = /\r?\n\r?\n/.exec(pending))) {
      const data = pending.slice(0, boundary.index).split(/\r?\n/)
        .filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
      pending = pending.slice(boundary.index + boundary[0].length)
      if (!data) continue
      if (data.trim() === '[DONE]') return usage
      const event = parse(data)
      if (event.usage) usage = readUsage(event.usage)
      // Emit only validated data events and honor downstream backpressure.
      if (!res.write('data: ' + JSON.stringify(event) + '\n\n')) await once(res, 'drain', { signal })
    }
    if (pending.length > 1_048_576) throw upstreamError()
  }
  // A broken stream must never look like a completed tool call.
  throw upstreamError()
}

export async function relay(pool: Pool, config: Config, client: typeof fetch, secret: string,
  key: string, request: ReturnType<typeof completion>, res: ServerResponse, abort: AbortController) {
  const hold = await reserve(pool, config, secret, key, request.output)
  const timeout = AbortSignal.timeout(config.timeoutMs)
  const signal = AbortSignal.any([abort.signal, timeout])
  let charge: Usage | 'rejected' | undefined
  let result: string
  try {
    if (signal.aborted) {
      charge = 'rejected'
      signal.throwIfAborted()
    }
    const response = await client(config.endpoint, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + config.apiKey, 'content-type': 'application/json' },
      body: request.body, signal, redirect: 'error'
    })
    if (!response.ok) {
      // A synchronous validation or authentication rejection generated no tokens.
      // Timeouts, 5xx replies and network failures retain the full reservation.
      if ([400, 401, 403, 404, 413, 422, 429].includes(response.status)) charge = 'rejected'
      await response.body?.cancel()
      if (response.status === 429) throw new TrialError(429, 'model_busy', 'The model is busy. Try again later.')
      throw upstreamError()
    }
    if (request.stream) {
      charge = await stream(response, res, signal)
      result = 'data: [DONE]\n\n'
    } else {
      let text = ''
      for await (const chunk of chunks(response, signal)) text += chunk
      const event = parse(text)
      if (!event.choices[0]?.message) throw upstreamError()
      charge = readUsage(event.usage)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      result = JSON.stringify(event)
    }
  } catch (error) {
    if (timeout.aborted) throw new TrialError(504, 'trial_timeout', 'The model took too long to respond.')
    throw error instanceof TrialError ? error : upstreamError()
  } finally {
    // A refund is possible only after provider usage or an explicit rejection.
    await settle(pool, config, hold, charge)
  }
  if (!res.destroyed) res.end(result)
}
