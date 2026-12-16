import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Config } from './config.js'
import { invalid, TrialError, unavailable } from './errors.js'

export function json(res: ServerResponse, value: unknown, status = 200) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(value))
}

export function fail(res: ServerResponse, error: unknown) {
  if (res.destroyed || res.writableEnded) return
  if (res.headersSent) {
    res.destroy()
    return
  }
  const { status, code, message } = error instanceof TrialError ? error : unavailable()
  if (code === 'trial_busy') res.setHeader('Retry-After', '60')
  json(res, { error: { code, message } }, status)
}

export function redirect(res: ServerResponse, location: string) {
  res.statusCode = 303
  res.setHeader('Location', location)
  res.end()
}

export function requireOrigin(req: IncomingMessage, config: Config) {
  const headers = req.headers
  if (headers.host !== new URL(config.origin).host ||
      (headers.origin && headers.origin !== config.origin) ||
      (req.method === 'POST' && (headers.origin !== config.origin || headers['x-opendevv-trial'] !== '1'))) {
    throw new TrialError(403, 'origin_denied', 'Use the trial from its configured origin.')
  }
}

export async function body(req: IncomingMessage, limit: number) {
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json' ||
      req.headers['content-encoding']) throw invalid()
  const tooLarge = new TrialError(413, 'trial_too_large', 'This request exceeds the trial size limit.')
  if (Number(req.headers['content-length']) > limit) throw tooLarge
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > limit) throw tooLarge
    chunks.push(chunk)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  } catch { throw invalid() }
}

/** An inexpensive bound on login traffic before a query or OAuth exchange. */
export function loginLimiter() {
  const attempts = new Map<string, number>()
  let window = Date.now()
  return (req: IncomingMessage) => {
    if (Date.now() - window >= 60_000) {
      window = Date.now()
      attempts.clear()
    }
    const address = req.socket.remoteAddress ?? 'unknown'
    const count = attempts.get(address) ?? 0
    if (count >= 30 || (!count && attempts.size >= 4096)) {
      throw new TrialError(429, 'trial_busy', 'Too many sign-in attempts. Try again later.')
    }
    attempts.set(address, count + 1)
  }
}
