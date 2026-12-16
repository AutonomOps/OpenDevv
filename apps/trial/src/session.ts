import { randomBytes, createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Pool, PoolClient } from 'pg'
import type { Config } from './config.js'
import { unauthorized } from './errors.js'

export const randomToken = () => randomBytes(32).toString('base64url')
export const digest = (secret: string) => createHash('sha256').update(secret).digest('base64url')
export const tokenPattern = /^[a-zA-Z0-9_-]{43}$/

type Cookie = 'session' | 'pkce'

function cookieName(config: Config, purpose: Cookie) {
  return (config.origin.startsWith('https:') ? '__Host-' : '') + 'opendevv_trial_' + purpose
}

export function readCookie(req: IncomingMessage, config: Config, purpose: Cookie) {
  const prefix = cookieName(config, purpose) + '='
  const matches = req.headers.cookie?.split(';').map(value => value.trim()).filter(value => value.startsWith(prefix))
  if (matches?.length !== 1) return ''
  const token = matches[0]!.slice(prefix.length)
  return tokenPattern.test(token) ? token : ''
}

export function cookie(config: Config, purpose: Cookie, token: string) {
  const secure = config.origin.startsWith('https:') ? '; Secure' : ''
  const age = token ? (purpose === 'pkce' ? 600 : config.lifetimeHours * 3600) : 0
  return cookieName(config, purpose) + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + secure
}

export async function rotate(db: PoolClient, config: Config, account: string, previous: string) {
  const secret = randomToken()
  if (previous) await db.query('DELETE FROM trial_sessions WHERE digest = $1', [digest(previous)])
  const inserted = await db.query(`INSERT INTO trial_sessions (digest, account_id, mode, expires_at)
    SELECT $1, id, $2, expires_at FROM trial_accounts
    WHERE id = $3 AND expires_at > clock_timestamp() AND NOT revoked`, [digest(secret), config.mode, account])
  if (!inserted.rowCount) throw unauthorized()
  return secret
}

export async function session(db: Pool | PoolClient, config: Config, secret: string, lock = false) {
  if (!secret) return null
  const result = await db.query<{
    id: string, github_linked: boolean, granted: boolean, expires_at: Date, used_tokens: string, used_micros: string
  }>(`SELECT a.id, a.github_hash IS NOT NULL AS github_linked, a.granted,
      a.expires_at, a.used_tokens, a.used_micros
    FROM trial_sessions s JOIN trial_accounts a ON a.id = s.account_id
    WHERE s.digest = $1 AND s.mode = $2 AND s.expires_at > clock_timestamp()
      AND a.expires_at > clock_timestamp() AND NOT a.revoked
    ${lock ? 'FOR UPDATE OF a, s' : ''}`, [digest(secret), config.mode])
  return result.rows[0] ?? null
}

export function authorized(config: Config, user: Awaited<ReturnType<typeof session>>) {
  if (!user) return false
  if (config.mode === 'both') return user.github_linked && user.granted
  if (config.mode === 'invite') return user.granted
  if (config.mode === 'github') return user.github_linked
  return user.github_linked || user.granted
}
