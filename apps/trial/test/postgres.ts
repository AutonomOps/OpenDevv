import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { delimiter, join } from 'node:path'

// A test run never opens a configured production database or a TCP listener.
const candidates = process.env.OPENDEVV_TEST_PG_BIN
  ? [process.env.OPENDEVV_TEST_PG_BIN] : (process.env.PATH ?? '').split(delimiter)
const folder = candidates.find(dir => dir.startsWith('/') &&
  ['postgres', 'initdb', 'pg_ctl'].every(file => existsSync(join(dir, file))))

export const skip = !folder || process.getuid?.() === 0
  ? 'Requires local PostgreSQL server binaries and an unprivileged Unix account' : false

export function ephemeralCluster() {
  if (!folder) throw new Error('Set OPENDEVV_TEST_PG_BIN to a PostgreSQL bin directory')
  const root = mkdtempSync('/tmp/opendevv-trial-')
  const data = join(root, 'db')
  const ctl = join(folder, 'pg_ctl')
  const run = (tool: string, args: string[]) => execFileSync(tool, args, {
    stdio: 'pipe', env: { PATH: process.env.PATH, LC_ALL: 'C' }
  })
  try {
    run(join(folder, 'initdb'), ['-D', data, '-U', 'trial', '-A', 'trust', '-E', 'UTF8', '--no-sync'])
    run(ctl, ['-D', data, '-l', join(root, 'server.log'), '-w', '-o',
      "-c listen_addresses='' -c unix_socket_permissions=0700 -k " + root, 'start'])
  } catch (error) {
    if (!existsSync(join(data, 'postmaster.pid'))) rmSync(root, { recursive: true, force: true })
    throw error
  }
  return {
    url: 'postgresql://trial@' + encodeURIComponent(root) + ':5432/postgres?sslmode=disable',
    close() {
      run(ctl, ['-D', data, '-m', 'fast', '-w', 'stop'])
      rmSync(root, { recursive: true, force: true })
    }
  }
}
