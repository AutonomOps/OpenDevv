import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'

export function connect(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10_000,
    idle_in_transaction_session_timeout: 15_000
  })
  // Idle clients are evicted by the pool. A database error can contain SQL text and parameters.
  pool.on('error', () => console.warn('Trial database connection interrupted.'))
  return pool
}

export async function transaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  let discard = false
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { discard = true }
    throw error
  } finally {
    client.release(discard)
  }
}

const migrations = ['001_identity.sql', '002_metering.sql']

export async function migrate(pool: Pool) {
  await transaction(pool, async db => {
    // Serialize upgrades, even when multiple replicas deploy concurrently.
    await db.query('SELECT pg_advisory_xact_lock(658132083)')
    await db.query('CREATE TABLE IF NOT EXISTS trial_migrations(name text PRIMARY KEY, digest text NOT NULL)')
    for (const name of migrations) {
      const sql = await readFile(new URL('../migrations/' + name, import.meta.url), 'utf8')
      const digest = createHash('sha256').update(sql).digest('hex')
      const prior = await db.query('SELECT digest FROM trial_migrations WHERE name = $1', [name])
      if (prior.rowCount) {
        if (prior.rows[0].digest !== digest) throw new Error('Migration changed after deployment')
        continue
      }
      await db.query(sql)
      await db.query('INSERT INTO trial_migrations VALUES ($1, $2)', [name, digest])
    }
  })
}

export async function verifySchema(pool: Pool) {
  const applied = await pool.query('SELECT name FROM trial_migrations ORDER BY name')
  if (applied.rows.map(row => row.name).join() !== migrations.join()) {
    throw new Error('Run the trial database migrations before starting this server')
  }
}

export async function reconcile(pool: Pool) {
  return transaction(pool, async db => {
    await db.query('DELETE FROM trial_signins WHERE expires_at <= now()')
    await db.query('DELETE FROM trial_sessions WHERE expires_at <= now()')
    // We cannot establish provider usage after a crash. Preserve the original charge.
    const stale = await db.query(`UPDATE trial_requests SET state = 'uncertain'
      WHERE state = 'reserved' AND lease_until <= now()`)
    return stale.rowCount
  })
}
