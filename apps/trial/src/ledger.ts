import type { Pool } from 'pg'
import { price, type Config } from './config.js'
import { transaction } from './database.js'
import { TrialError, unauthorized, unavailable } from './errors.js'
import { authorized, session } from './session.js'

export type Usage = { input: number, output: number }

export function readUsage(value: unknown): Usage | undefined {
  if (!value || typeof value !== 'object') return
  const { prompt_tokens: input, completion_tokens: output, total_tokens: total } = value as Record<string, unknown>
  if (typeof input !== 'number' || typeof output !== 'number' ||
      !Number.isSafeInteger(input) || !Number.isSafeInteger(output) ||
      input < 1 || output < 0 || input > 1e9 || output > 1e9 ||
      (total !== undefined && total !== input + output)) return
  return { input, output }
}

function charge(config: Config, input: number, output: number) {
  return {
    tokens: input + output,
    micros: price(input, config.inputRate) + price(output, config.outputRate)
  }
}

export async function reserve(pool: Pool, config: Config, secret: string, key: string, output: number) {
  // Context is the provider's hard input ceiling. An estimate based on string
  // lengths or a tokenizer for a different model would under-reserve some calls.
  const hold = charge(config, config.context, output)
  return transaction(pool, async db => {
    const global = (await db.query('SELECT * FROM trial_budget WHERE singleton FOR UPDATE')).rows[0]
    if (!global || global.paused) throw unavailable()
    const user = await session(db, config, secret, true)
    if (!user || !authorized(config, user)) throw unauthorized()
    const duplicate = await db.query('SELECT 1 FROM trial_requests WHERE account_id = $1 AND request_id = $2',
      [user.id, key])
    if (duplicate.rowCount) throw new TrialError(409, 'duplicate_request', 'This request has already been submitted.')

    const limits = (await db.query(`SELECT
        (SELECT count(*) FROM trial_requests WHERE account_id = $1
          AND created_at > clock_timestamp() - interval '1 minute') AS recent,
        count(*) FILTER (WHERE account_id = $1) AS active,
        count(*) AS concurrent
      FROM trial_requests WHERE state = 'reserved' AND lease_until > clock_timestamp()`, [user.id])).rows[0]
    if (+limits.recent >= config.perMinute || +limits.active >= config.concurrent ||
        +limits.concurrent >= config.globalConcurrent) {
      throw new TrialError(429, 'trial_busy', 'Too many requests. Try again later.')
    }
    if (Number(user.used_tokens) + hold.tokens > config.accountTokens ||
        Number(user.used_micros) + hold.micros > config.accountMicros) {
      throw new TrialError(429, 'account_limit', 'Insufficient trial credit for this request.')
    }
    if (Number(global.used_micros) + hold.micros > config.globalMicros) {
      throw new TrialError(429, 'operator_limit', 'Trial funding is currently unavailable.')
    }

    // The lease lasts a little longer than a normal upstream timeout to allow
    // settlement. No database connection stays pinned while the model runs.
    await db.query(`INSERT INTO trial_requests (account_id, request_id, tokens, micros, lease_until)
      VALUES ($1, $2, $3, $4, clock_timestamp() + $5 * interval '1 millisecond')`,
    [user.id, key, hold.tokens, hold.micros, config.timeoutMs + 30_000])
    await db.query('UPDATE trial_budget SET used_micros = used_micros + $1 WHERE singleton', [hold.micros])
    await db.query(`UPDATE trial_accounts SET used_micros = used_micros + $2,
      used_tokens = used_tokens + $3 WHERE id = $1`, [user.id, hold.micros, hold.tokens])
    return { account: user.id, key, output }
  })
}

export type Reservation = Awaited<ReturnType<typeof reserve>>

export async function settle(pool: Pool, config: Config, reservation: Reservation, usage?: Usage | 'rejected') {
  return transaction(pool, async db => {
    await db.query('SELECT singleton FROM trial_budget WHERE singleton FOR UPDATE')
    const prior = await db.query(`SELECT tokens, micros FROM trial_requests
      WHERE account_id = $1 AND request_id = $2 AND state = 'reserved' FOR UPDATE`,
    [reservation.account, reservation.key])
    if (!prior.rowCount) return false
    const tokens = Number(prior.rows[0].tokens)
    const micros = Number(prior.rows[0].micros)
    const actual = usage === 'rejected' ? { tokens: 0, micros: 0 } :
      usage ? charge(config, usage.input, usage.output) : { tokens, micros }

    // A provider exceeding its configured limits invalidates future estimates.
    // Account for what actually happened and stop further reservations.
    const overrun = !!usage && usage !== 'rejected' &&
      (usage.input > config.context || usage.output > reservation.output)
    const state = overrun ? 'overrun' : usage === 'rejected' ? 'rejected' : usage ? 'billed' : 'uncertain'
    await db.query(`UPDATE trial_requests SET tokens = $3, micros = $4, state = $5
      WHERE account_id = $1 AND request_id = $2`,
    [reservation.account, reservation.key, actual.tokens, actual.micros, state])
    await db.query(`UPDATE trial_accounts SET used_tokens = used_tokens + $2, used_micros = used_micros + $3
      WHERE id = $1`, [reservation.account, actual.tokens - tokens, actual.micros - micros])
    await db.query('UPDATE trial_budget SET used_micros = used_micros + $1, paused = paused OR $2 WHERE singleton',
      [actual.micros - micros, overrun])
    return true
  })
}
