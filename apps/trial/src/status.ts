import type { Pool } from 'pg'
import type { Config } from './config.js'
import { authorized, session } from './session.js'

export const disabled = {
  enabled: false, authenticated: false, githubLinked: false,
  requiresInvite: false, modes: [], models: []
}

export async function status(pool: Pool, config: Config, current: string) {
  const budget = (await pool.query('SELECT paused FROM trial_budget WHERE singleton')).rows[0]
  if (!budget || budget.paused) return disabled
  const user = await session(pool, config, current)
  const authenticated = authorized(config, user)
  return {
    enabled: true,
    modes: config.mode === 'github' || config.mode === 'invite' ? [config.mode] : ['github', 'invite'],
    requiresInvite: config.mode === 'both' || config.mode === 'invite',
    githubLinked: user?.github_linked ?? false,
    authenticated,
    models: [config.model],
    maxOutputTokens: config.output,
    consent: 'This trial sends your messages, selected code, tool descriptions and tool results through the ' +
      'trial server to ' + config.endpoint.host + '. Only send material you are allowed to share. ' +
      'Interrupted requests can use the full reserved credit.',
    ...(user && {
      remainingTokens: Math.max(0, config.accountTokens - Number(user.used_tokens)),
      remainingMicros: Math.max(0, config.accountMicros - Number(user.used_micros)),
      expiresAt: user.expires_at.toISOString()
    })
  }
}
