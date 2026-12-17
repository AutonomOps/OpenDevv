import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

// Local MCP servers over stdio. A server starts without a shell, only after the operator approves the exact
// executable, arguments and environment variable names. The renderer then exchanges newline-delimited JSON-RPC with
// it: mcpSend writes one message, and mcpRead (a long poll) returns the lines written since the last read. Secret
// values are read from the vault here, by name, and never travel back to the renderer.

const MAX_PROCESSES = 8
const MAX_LINE = 8 * 1024 * 1024
const MAX_UNREAD = 32 * 1024 * 1024
const MAX_WAIT = 25_000
const STDERR_TAIL = 8 * 1024
const GRACE = 1_500
const windows = process.platform === 'win32'
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
// Variables that change what actually runs or which code a runtime preloads. Users configure these outside OpenDevv.
const RESERVED = /^(?:PATH|PATHEXT|COMSPEC|SYSTEMROOT|NODE_OPTIONS|NODE_PATH|LD_.*|DYLD_.*|PYTHONSTARTUP|PYTHONPATH|PYTHONHOME|PERL5OPT|PERL5LIB|RUBYOPT|RUBYLIB|BASH_ENV|ENV|NPM_CONFIG_.*)$/i
const UNREADABLE = /[\0-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u
const PASSED = ['HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'USERPROFILE',
  'APPDATA', 'LOCALAPPDATA', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH', 'ProgramFiles', 'ProgramData', 'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_RUNTIME_DIR', 'DOCKER_HOST', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY',
  'http_proxy', 'https_proxy', 'no_proxy']

/** The vault key of one secret of one server. The renderer uses the same key (harness/src/mcp/stdio.ts). */
export const mcpSecretKey = (server, name) => `opendevv.mcp.${server}.${name}`

/** Where npx, uvx and docker usually live. A desktop app often starts with a much shorter PATH than a terminal. */
async function searchPath() {
  const home = os.homedir()
  const extra = windows
    ? [path.join(process.env.APPDATA || '', 'npm'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin'),
        path.join(home, '.local', 'bin'), path.join(home, '.cargo', 'bin'), path.join(home, 'scoop', 'shims'),
        path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links')]
    : [path.join(home, '.local', 'bin'), path.join(home, '.cargo', 'bin'), path.join(home, '.volta', 'bin'),
        path.join(home, '.bun', 'bin'), path.join(home, '.npm-global', 'bin'), path.join(home, 'Library', 'pnpm'),
        path.join(home, '.local', 'share', 'pnpm'), path.join(home, '.asdf', 'shims'),
        path.join(home, '.local', 'share', 'mise', 'shims'), path.join(home, '.docker', 'bin'),
        '/Applications/Docker.app/Contents/Resources/bin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/snap/bin']
  // nvm keeps one directory per Node version; prefer the newest.
  try {
    const versions = path.join(home, '.nvm', 'versions', 'node')
    const names = (await readdir(versions)).filter(name => /^v\d+\.\d+\.\d+$/.test(name))
    names.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    extra.push(...names.map(name => path.join(versions, name, 'bin')))
  } catch { /* No nvm installation. */ }
  const entries = [...(process.env.PATH || '').split(path.delimiter), ...extra]
  // Project shims (node_modules/.bin) are never trusted, matching the runtime CLI lookup.
  return [...new Set(entries.filter(entry => path.isAbsolute(entry) && !entry.split(path.sep).includes('node_modules')))]
}

async function runnable(file) {
  try {
    if (!(await stat(file)).isFile()) return false
    if (!windows) await access(file, constants.X_OK)
    return true
  } catch { return false }
}

/**
 * Resolves a command without a shell. Bare names are looked up on the search path; the PATH entry is executed rather
 * than its symlink target, because version-manager shims pick the tool by the name they were started as. On Windows
 * only .exe files run without a shell, so npx runs as node with npm's npx-cli.js.
 *
 * This mirrors executable() and its PATH entries in processes.mjs, kept as a copy so the two can change separately.
 * The differences are deliberate: more version-manager and Docker directories, absolute paths, the shim itself rather
 * than its target, and the npx fallback on Windows.
 */
export async function resolveCommand(command, entries) {
  if (path.isAbsolute(command)) return (await runnable(command)) ? { file: command, prefix: [] } : null
  if (command.includes('/') || command.includes('\\')) return null
  const dirs = entries ?? await searchPath()
  for (const dir of dirs) {
    const file = path.join(dir, windows ? command + '.exe' : command)
    if (await runnable(file)) return { file, prefix: [] }
  }
  if (windows && command === 'npx') {
    for (const dir of dirs) {
      const node = path.join(dir, 'node.exe')
      const cli = path.join(dir, 'node_modules', 'npm', 'bin', 'npx-cli.js')
      if (await runnable(node) && await runnable(cli)) return { file: node, prefix: [cli] }
    }
  }
  return null
}

function checkLaunch(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Describe the MCP server to start.')
  const { server, command, args = [], env = {}, secrets = [], root } = spec
  if (typeof server !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(server)) throw new Error('Invalid MCP server id.')
  if (typeof command !== 'string' || !command.trim() || command.length > 256 || UNREADABLE.test(command)) {
    throw new Error('Provide a readable command up to 256 characters.')
  }
  if (!Array.isArray(args) || args.length > 64 ||
      !args.every(arg => typeof arg === 'string' && arg.length <= 4096 && !UNREADABLE.test(arg))) {
    throw new Error('Provide up to 64 readable arguments.')
  }
  if (!env || typeof env !== 'object' || Array.isArray(env) || Object.keys(env).length > 32) throw new Error('Invalid environment.')
  for (const [name, value] of Object.entries(env)) {
    if (!ENV_NAME.test(name) || RESERVED.test(name) || typeof value !== 'string' || value.length > 4096 || value.includes('\0')) {
      throw new Error('The environment variable ' + JSON.stringify(name) + ' cannot be set here.')
    }
  }
  if (!Array.isArray(secrets) || secrets.length > 32 || !secrets.every(name => typeof name === 'string' && ENV_NAME.test(name) && !RESERVED.test(name))) {
    throw new Error('Invalid secret names.')
  }
  if (root !== undefined && typeof root !== 'string') throw new Error('Invalid project folder.')
  return { server, command: command.trim(), args: [...args], env: { ...env }, secrets: [...new Set(secrets)], root }
}

/**
 * The environment a server starts with: the search path and a short list of variables from the host. This mirrors
 * childEnvironment() in processes.mjs, kept as a copy; it also passes the proxy, Docker and XDG variables that npx,
 * uvx and docker read.
 */
function childEnvironment(entries) {
  const env = { PATH: entries.join(path.delimiter) }
  for (const key of PASSED) if (process.env[key]) env[key] = process.env[key]
  return env
}

function kill(child, signal) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  try {
    if (windows) {
      const taskkill = path.join(process.env.SystemRoot, 'System32', 'taskkill.exe')
      spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).once('error', () => child.kill())
    } else process.kill(-child.pid, signal) // The whole group: npx and uvx start the real server as a child.
  } catch { child.kill(signal) }
}

/** One running server and the output the renderer has not read yet. */
function launch(file, args, cwd, env) {
  const child = spawn(file, args, { cwd, env, shell: false, windowsHide: true, detached: !windows, stdio: ['pipe', 'pipe', 'pipe'] })
  const entry = { child, lines: [], unread: 0, partial: [], partialBytes: 0, stderr: '', exit: null, wake: null, reading: false }
  const notify = () => { entry.wake?.(); entry.wake = null }
  entry.fail = message => {
    if (!entry.exit) entry.exit = { code: null, signal: null, error: message, stderr: entry.stderr }
    kill(child, 'SIGKILL')
    notify()
  }
  child.stdout.on('data', chunk => {
    let start = 0
    for (let i = chunk.indexOf(10); i >= 0; i = chunk.indexOf(10, start)) {
      entry.partial.push(chunk.subarray(start, i))
      const line = Buffer.concat(entry.partial).toString('utf8').replace(/\r$/, '')
      entry.partial = []
      entry.partialBytes = 0
      start = i + 1
      if (!line.trim()) continue
      entry.lines.push(line)
      entry.unread += line.length
    }
    if (start < chunk.length) {
      entry.partial.push(chunk.subarray(start))
      entry.partialBytes += chunk.length - start
    }
    if (entry.partialBytes > MAX_LINE) return entry.fail('The MCP server sent a message larger than 8 MiB.')
    if (entry.unread > MAX_UNREAD) return entry.fail('The MCP server produced output faster than it was read.')
    notify()
  })
  child.stderr.on('data', chunk => { entry.stderr = (entry.stderr + chunk.toString('utf8')).slice(-STDERR_TAIL) })
  child.stdin.on('error', () => { /* EPIPE after the server exits is reported through its exit. */ })
  child.once('error', error => {
    if (!entry.exit) entry.exit = { code: null, signal: null, error: 'The MCP server could not start (' + (error.code || 'error') + ').', stderr: entry.stderr }
    notify()
  })
  child.once('close', (code, signal) => {
    if (!entry.exit) entry.exit = { code, signal, stderr: entry.stderr }
    else entry.exit.stderr = entry.stderr
    notify()
  })
  return entry
}

/** Methods for the host allow-list. All processes die with the host. */
export function mcpProcesses({ approve, secret, files, signal }) {
  const servers = new Map()
  const approved = new Set()
  let starting = 0

  signal.addEventListener('abort', () => {
    for (const entry of servers.values()) kill(entry.child, 'SIGKILL')
    servers.clear()
  }, { once: true })

  const running = () => [...servers.values()].filter(entry => !entry.exit).length

  function find(id) {
    signal.throwIfAborted()
    const entry = typeof id === 'string' ? servers.get(id) : undefined
    if (!entry) throw new Error('Unknown MCP server process.')
    return entry
  }

  async function mcpStart(spec) {
    signal.throwIfAborted()
    const plan = checkLaunch(spec)
    if (running() + starting >= MAX_PROCESSES) throw new Error('Up to ' + MAX_PROCESSES + ' local MCP servers can run at once. Stop one first.')
    starting++
    try {
      const entries = await searchPath()
      const resolved = await resolveCommand(plan.command, entries)
      if (!resolved) throw new Error('Could not find ' + plan.command + '. Install it, or give its absolute path.')
      const cwd = plan.root ? await files.rootFor(plan.root) : os.homedir()
      const args = [...resolved.prefix, ...plan.args]
      const target = await realpath(resolved.file).catch(() => resolved.file)
      const environment = [...Object.keys(plan.env), ...plan.secrets.map(name => name + ' (saved secret)')].sort()
      // Approval covers this exact launch for the rest of the host session. Any change asks again.
      const fingerprint = JSON.stringify([resolved.file, args, cwd, Object.keys(plan.env).sort(), [...plan.secrets].sort()])
      if (!approved.has(fingerprint)) {
        await approve('Start this local MCP server?', {
          executable: resolved.file, ...(target !== resolved.file && { resolvesTo: target }), arguments: args, cwd, environment,
        }, signal)
        approved.add(fingerprint)
      }
      const env = { ...childEnvironment(entries), ...plan.env }
      for (const name of plan.secrets) {
        const value = await secret(mcpSecretKey(plan.server, name))
        if (!value) throw new Error('Save a value for ' + name + ' before starting this server.')
        env[name] = value
      }
      signal.throwIfAborted()
      const id = randomUUID()
      const entry = launch(resolved.file, args, cwd, env)
      servers.set(id, entry)
      return { id, executable: resolved.file }
    } finally { starting-- }
  }

  async function mcpSend(id, message) {
    const entry = find(id)
    if (entry.exit) throw new Error('The MCP server is not running.')
    if (typeof message !== 'string' || message.length > MAX_LINE || /[\r\n]/.test(message)) throw new Error('Invalid MCP message.')
    let parsed
    try { parsed = JSON.parse(message) } catch { throw new Error('Invalid MCP message.') }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid MCP message.')
    await new Promise((resolve, reject) => entry.child.stdin.write(message + '\n', error => error ? reject(new Error('The MCP server is not accepting input.')) : resolve()))
    return true
  }

  async function mcpRead(id, waitMs = 0) {
    const entry = find(id)
    if (entry.reading) throw new Error('This MCP server is already being read.')
    entry.reading = true
    try {
      if (!entry.lines.length && !entry.exit && waitMs > 0) {
        let wake
        await new Promise(resolve => {
          const timer = setTimeout(resolve, Math.min(Number(waitMs) || 0, MAX_WAIT))
          wake = () => { clearTimeout(timer); resolve() }
          entry.wake = wake
          signal.addEventListener('abort', wake, { once: true })
        })
        signal.removeEventListener('abort', wake)
        entry.wake = null
      }
      signal.throwIfAborted()
      const lines = entry.lines.splice(0)
      entry.unread = 0
      // The exit is reported once the remaining output has been read; the slot is then released.
      const exit = entry.exit && !lines.length ? entry.exit : null
      if (exit) servers.delete(id)
      return { lines, exit }
    } finally { entry.reading = false }
  }

  /** Closes stdin, then terminates the process group if the server does not exit by itself. */
  async function mcpStop(id) {
    const entry = typeof id === 'string' ? servers.get(id) : undefined
    if (!entry) return false
    servers.delete(id)
    if (entry.exit) return true
    const exited = new Promise(resolve => entry.child.once('close', resolve))
    const wait = ms => Promise.race([exited.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), ms))])
    entry.child.stdin.end()
    if (!(await wait(GRACE))) {
      kill(entry.child, 'SIGTERM')
      if (!(await wait(GRACE))) kill(entry.child, 'SIGKILL')
    }
    return true
  }

  return { mcpStart, mcpSend, mcpRead, mcpStop }
}
