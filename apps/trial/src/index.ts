import type { IncomingMessage, ServerResponse } from 'node:http'
import { readConfig, type Env } from './config.js'
import { connect, reconcile, verifySchema } from './database.js'
import { invalid, TrialError, unavailable } from './errors.js'
import { githubFinish, githubStart } from './github.js'
import { body, fail, json, loginLimiter, redirect, requireOrigin } from './http.js'
import { redeem } from './invitations.js'
import { completion } from './policy.js'
import { relay } from './relay.js'
import { cookie, digest, readCookie } from './session.js'
import { disabled, status } from './status.js'

const prefix = '/api/trial'
const idempotencyKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

export interface TrialHandler {
  (req: IncomingMessage, res: ServerResponse): Promise<boolean>
  close(): Promise<void>
}

/** Mount before static assets. False means the request belongs to a different handler. */
export async function createTrialHandler(env: Env = process.env, request: typeof fetch = fetch): Promise<TrialHandler> {
  const config = readConfig(env)
  const pool = config ? connect(config.database) : null
  const attempts = loginLimiter()
  const active = new Map<AbortController, string>()
  const pending = new Set<Promise<void>>()
  let closed = false
  if (pool) {
    try {
      await verifySchema(pool)
      await reconcile(pool)
    } catch {
      await pool.end()
      throw new Error('Trial database unavailable. Check connectivity and migrations.')
    }
  }

  // Poll only during active requests. A pause, revoked session or lost database
  // connection cancels ongoing provider work on every replica.
  let polling = false
  const monitor = pool && setInterval(async () => {
    if (polling || !active.size) return
    polling = true
    const checking = [...active]
    try {
      const allowed = await pool.query(`SELECT s.digest FROM trial_sessions s
        JOIN trial_accounts a ON a.id = s.account_id CROSS JOIN trial_budget b
        WHERE NOT b.paused AND NOT a.revoked AND s.expires_at > now()
          AND a.expires_at > now() AND s.digest = ANY($1::text[])`, [checking.map(([, id]) => id)])
      const live = new Set(allowed.rows.map(row => row.digest))
      for (const [controller, id] of checking) if (!live.has(id)) controller.abort()
    } catch {
      for (const [controller] of checking) controller.abort()
    } finally { polling = false }
  }, 2000).unref()
  const cleanup = pool && setInterval(() => {
    reconcile(pool).catch(() => console.warn('Trial reconciliation unavailable.'))
  }, 300_000).unref()

  async function route(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const url = new URL(req.url!, 'http://localhost')
    const path = url.pathname.slice(prefix.length)
    const method = req.method
    const isStatus = method === 'GET' && path === '/status'
    const missing = new TrialError(404, 'trial_not_found', 'Trial route unavailable.')
    if (closed) throw unavailable()
    if (!pool || !config) {
      if (isStatus) return json(res, disabled)
      throw missing
    }
    requireOrigin(req, config)
    const current = readCookie(req, config, 'session')
    if (isStatus) return json(res, await status(pool, config, current))
    if (method === 'POST' && path === '/logout') {
      await pool.query('DELETE FROM trial_sessions WHERE digest = $1', [digest(current)])
      res.setHeader('Set-Cookie', [cookie(config, 'session', ''), cookie(config, 'pkce', '')])
      return json(res, { authenticated: false })
    }
    if (method === 'POST' && path === '/v1/chat/completions') {
      if (req.headers['x-opendevv-consent'] !== '1') {
        throw new TrialError(403, 'consent_required', 'Confirm trial data sharing before sending a request.')
      }
      const key = req.headers['idempotency-key']
      if (typeof key !== 'string' || !idempotencyKey.test(key)) throw invalid()
      const controller = new AbortController()
      const cancel = () => controller.abort()
      req.once('aborted', cancel)
      res.once('close', cancel)
      try {
        const payload = completion(await body(req, 1_048_576), config)
        if (req.destroyed && !req.complete || res.destroyed) return
        active.set(controller, digest(current))
        return await relay(pool, config, request, current, key, payload, res, controller)
      } finally {
        active.delete(controller)
        req.off('aborted', cancel)
        res.off('close', cancel)
      }
    }
    attempts(req)
    if (!(await pool.query('SELECT 1 FROM trial_budget WHERE singleton AND NOT paused')).rowCount) throw unavailable()
    if (method === 'POST' && path === '/invite') {
      const code = (await body(req, 1024))?.code
      const token = await redeem(pool, config, code, current)
      res.setHeader('Set-Cookie', cookie(config, 'session', token))
      return json(res, { authenticated: true })
    }
    if (method === 'GET' && path === '/github/start' && config.github) {
      if (req.headers['sec-fetch-site'] === 'cross-site') throw invalid()
      const start = await githubStart(pool, config)
      res.setHeader('Set-Cookie', cookie(config, 'pkce', start.verifier))
      return redirect(res, start.url)
    }
    if (method === 'GET' && path === '/github/callback' && config.github) {
      const token = await githubFinish(pool, config, url.searchParams, readCookie(req, config, 'pkce'), current, request)
      res.setHeader('Set-Cookie', [cookie(config, 'pkce', ''), cookie(config, 'session', token)])
      return redirect(res, '/')
    }
    throw missing
  }

  const handler: TrialHandler = async (req, res) => {
    if (!req.url?.startsWith(prefix + '/') && req.url !== prefix) return false
    const processing = route(req, res).catch(error => {
      req.resume()
      fail(res, error)
    })
    pending.add(processing)
    try { await processing } finally { pending.delete(processing) }
    return true
  }
  handler.close = async () => {
    if (closed) return
    closed = true
    if (monitor) clearInterval(monitor)
    if (cleanup) clearInterval(cleanup)
    for (const controller of active.keys()) controller.abort()
    await Promise.allSettled(pending)
    await pool?.end()
  }
  return handler
}
