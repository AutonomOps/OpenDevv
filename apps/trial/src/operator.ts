import { databaseURL } from './config.js'
import { connect, migrate, reconcile, verifySchema } from './database.js'
import { issue, revoke } from './invitations.js'

async function run([command, argument]: string[]) {
  const pool = connect(databaseURL(process.env))
  try {
    if (command === 'migrate') return await migrate(pool)
    await verifySchema(pool)
    switch (command) {
      case 'invite':
        // Only delivery of the invitation needs the plaintext code. Never pipe this command into logs.
        console.log(JSON.stringify(await issue(pool, argument ? Number(argument) : 24)))
        return
      case 'revoke-invite':
      case 'revoke-account':
        if (!argument) throw new Error('Missing ID')
        return await revoke(pool, command === 'revoke-invite' ? 'invite' : 'account', argument)
      case 'pause':
      case 'resume':
        await pool.query('UPDATE trial_budget SET paused = $1 WHERE singleton', [command === 'pause'])
        return
      case 'reconcile':
        console.log(JSON.stringify({ expiredReservations: await reconcile(pool) }))
        return
      case 'metrics': {
        const budget = (await pool.query('SELECT paused, used_micros FROM trial_budget')).rows[0]
        const counts = (await pool.query(`SELECT state, count(*) AS requests, sum(tokens) AS tokens, sum(micros) AS micros
          FROM trial_requests GROUP BY state ORDER BY state`)).rows
        console.log(JSON.stringify({ budget, counts }))
        return
      }
      default:
        console.error('Use migrate, invite [hours], revoke-invite <id>, revoke-account <id>, pause, resume, reconcile or metrics.')
        process.exitCode = 2
    }
  } finally {
    await pool.end()
  }
}

run(process.argv.slice(2)).catch(() => {
  console.error('Trial operation failed. Check the database, migration state and arguments.')
  process.exitCode = 1
})
