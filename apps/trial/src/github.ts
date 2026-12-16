import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import type { Config } from './config.js'
import { transaction } from './database.js'
import { unauthorized } from './errors.js'
import { digest, randomToken, rotate, tokenPattern } from './session.js'

const callback = (config: Config) => config.origin + '/api/trial/github/callback'

export async function githubStart(pool: Pool, config: Config) {
  if (!config.github) throw unauthorized()
  const state = randomToken()
  const verifier = randomToken()
  await pool.query(`INSERT INTO trial_signins (state_digest, browser_digest, expires_at)
    VALUES ($1, $2, now() + interval '10 minutes')`, [digest(state), digest(verifier)])
  const url = new URL('https://github.com/login/oauth/authorize')
  url.search = new URLSearchParams({
    client_id: config.github.id, redirect_uri: callback(config),
    scope: '', state, code_challenge: digest(verifier), code_challenge_method: 'S256'
  }).toString()
  return { verifier, url: url.toString() }
}

export async function githubFinish(pool: Pool, config: Config, query: URLSearchParams, verifier: string,
  current: string, request: typeof fetch) {
  const state = query.get('state')
  const code = query.get('code')
  if (!config.github || !state || !tokenPattern.test(state) || !tokenPattern.test(verifier) || !code ||
      code.length > 512 || query.getAll('state').length !== 1 || query.getAll('code').length !== 1) throw unauthorized()
  // Consume state before exchanging a code. Only the initiating browser has the verifier.
  const pending = await pool.query(`DELETE FROM trial_signins WHERE state_digest = $1
    AND browser_digest = $2 AND expires_at > clock_timestamp()`, [digest(state), digest(verifier)])
  if (!pending.rowCount) throw unauthorized()

  const common = { signal: AbortSignal.timeout(15_000), redirect: 'error' as const }
  const exchange = await request('https://github.com/login/oauth/access_token', {
    ...common, method: 'POST', headers: { accept: 'application/json' },
    body: new URLSearchParams({
      client_id: config.github.id, client_secret: config.github.secret,
      code, redirect_uri: callback(config), code_verifier: verifier
    })
  })
  if (!exchange.ok) throw unauthorized()
  const { access_token: token } = await exchange.json() as { access_token?: string }
  if (typeof token !== 'string' || !token) throw unauthorized()

  // The token is used exactly once for identity. Repository access is a separate permission boundary.
  const profile = await request('https://api.github.com/user', {
    ...common, headers: {
      accept: 'application/vnd.github+json', authorization: 'Bearer ' + token, 'user-agent': 'OpenDevv-Trial'
    }
  })
  if (!profile.ok) throw unauthorized()
  const { id } = await profile.json() as { id: number }
  if (!Number.isSafeInteger(id) || id < 1) throw unauthorized()
  return transaction(pool, async db => {
    const result = await db.query(`INSERT INTO trial_accounts (id, github_hash, expires_at)
      VALUES ($1, $2, now() + $3 * interval '1 hour')
      ON CONFLICT (github_hash) DO UPDATE SET github_hash = EXCLUDED.github_hash RETURNING id`,
    [randomUUID(), digest('github:' + id), config.lifetimeHours])
    return rotate(db, config, result.rows[0].id, current)
  })
}
