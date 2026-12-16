import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import type { Config } from './config.js'
import { transaction } from './database.js'
import { TrialError, unauthorized } from './errors.js'
import { digest, randomToken, rotate, session, tokenPattern } from './session.js'

export async function issue(pool: Pool, hours = 24) {
  if (!Number.isSafeInteger(hours) || hours < 1 || hours > 720) throw new Error('Invalid invitation lifetime')
  const id = randomUUID()
  const code = randomToken()
  await pool.query(`INSERT INTO trial_invites (id, digest, expires_at)
    VALUES ($1, $2, now() + $3 * interval '1 hour')`, [id, digest(code), hours])
  return { id, code }
}

export function revoke(pool: Pool, kind: 'invite' | 'account', id: string) {
  return transaction(pool, async db => {
    if (kind === 'invite') {
      const invitation = await db.query('UPDATE trial_invites SET revoked = true WHERE id = $1 RETURNING account_id', [id])
      if (!invitation.rowCount) throw new Error('Invitation not found')
      if (!invitation.rows[0].account_id) return
      id = invitation.rows[0].account_id
    }
    const account = await db.query('UPDATE trial_accounts SET revoked = true WHERE id = $1', [id])
    if (!account.rowCount) throw new Error('Account not found')
    await db.query('DELETE FROM trial_sessions WHERE account_id = $1', [id])
  })
}

export function redeem(pool: Pool, config: Config, code: unknown, current: string) {
  const denied = new TrialError(403, 'invalid_invitation', 'This invitation is invalid or unavailable.')
  if (config.mode === 'github' || typeof code !== 'string' || !tokenPattern.test(code)) throw denied
  return transaction(pool, async db => {
    // The code is consumed in the same transaction as the session rotation.
    const invitation = await db.query(`SELECT id FROM trial_invites WHERE digest = $1
      AND NOT revoked AND redeemed_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE`, [digest(code)])
    if (!invitation.rowCount) throw denied
    const user = await session(db, config, current, true)
    if (config.mode === 'both' && !user?.github_linked) throw unauthorized()
    if (user?.granted) throw new TrialError(409, 'already_granted', 'An invitation has already been redeemed.')
    const account = user?.id ?? randomUUID()
    if (user) {
      await db.query('UPDATE trial_accounts SET granted = true WHERE id = $1', [account])
    } else {
      await db.query(`INSERT INTO trial_accounts (id, granted, expires_at)
        VALUES ($1, true, now() + $2 * interval '1 hour')`, [account, config.lifetimeHours])
    }
    await db.query('UPDATE trial_invites SET account_id = $1, redeemed_at = now() WHERE id = $2',
      [account, invitation.rows[0].id])
    return rotate(db, config, account, current)
  })
}
