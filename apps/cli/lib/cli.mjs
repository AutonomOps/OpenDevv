import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { constants } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { stateDir } from './identity.mjs'
import { openBrowser } from './open-browser.mjs'
import { checkPort, readLastPort, rememberPort, reuseOrStart } from './ports.mjs'

// The payload mirrors the repository layout, so the desktop main process
// resolves its renderer, native host and preload exactly as in a checkout.
const home = join(import.meta.dirname, '..')
const payload = join(home, 'payload')
const guide = 'https://github.com/AutonomOps/OpenDevv/blob/main/docs/install/README.md'
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP']
const signalCode = signal => 128 + (constants.signals[signal] ?? 0)
// Variables that change how Electron starts its main process.
const ELECTRON_UNSAFE = new Set(['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS'])
const missingPayload = 'The OpenDevv application files are missing. Reinstall the package. ' +
  'In a checkout, run pnpm --filter @autonomops/opendevv build first.'
// Read before the server starts, so a parent that ends meanwhile is noticed.
const launchedBy = process.ppid

export const usage = `Usage: npx @autonomops/opendevv [options]

Opens the OpenDevv desktop app. With --web, serves the browser app on
127.0.0.1 and opens it in your default browser.

Options:
  --web            Serve the browser app instead of opening the desktop app
  --browser-only   Serve the browser app without the local companion
  --port <port>    Serve the browser app on this port. Port 3000 is never used
  --no-open        Print the address instead of opening a browser
  -v, --version    Print the version
  -h, --help       Show this help

--browser-only, --port and --no-open imply --web. A running OpenDevv of the
same version and mode is reused. Without --port, the launcher looks for one
on port 3001, then on the port it used last and on 3002 to 3099, where it
starts the browser app on the first free port.`

const flags = {
  web: { type: 'boolean' },
  'browser-only': { type: 'boolean' },
  port: { type: 'string' },
  'no-open': { type: 'boolean' },
  version: { type: 'boolean', short: 'v' },
  help: { type: 'boolean', short: 'h' },
}

/** Parses the command line. Throws on unknown flags and unusable ports. */
export function readOptions(args) {
  const { values } = parseArgs({ args, options: flags, strict: true, allowPositionals: false })
  const port = values.port === undefined ? undefined : checkPort(values.port)
  return {
    help: !!values.help,
    version: !!values.version,
    browserOnly: !!values['browser-only'],
    open: !values['no-open'],
    port,
    // These flags only mean something for the browser app, so they select it.
    web: !!(values.web || values['browser-only'] || values['no-open'] || port !== undefined),
  }
}

export function version() {
  return JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')).version
}

/** An editor terminal or another Electron tool can export ELECTRON_RUN_AS_NODE,
 * and Electron would then run main.mjs as a plain Node script. NODE_OPTIONS
 * reaches Electron's main process too: --require runs a file there, and an
 * option Electron refuses, such as --openssl-legacy-provider, ends it with
 * exit code 9. Drop both. */
export function launcherEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !ELECTRON_UNSAFE.has(name.toUpperCase())))
}

function readSetting(file) {
  try { return readFileSync(file, 'utf8').trim() } catch { return undefined }
}

function statOrNull(file) {
  try { return statSync(file) } catch { return null }
}

/** Lists what stops Electron on Linux: no display, or a sandbox that can
 * neither use unprivileged user namespaces nor a setuid helper. */
export function linuxProblems(electron, { env = process.env, read = readSetting, inspect = statOrNull } = {}) {
  const problems = []
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) problems.push('display')
  const helper = inspect(join(dirname(electron), 'chrome-sandbox'))
  const setuid = !!helper && helper.uid === 0 && (helper.mode & 0o4000) !== 0
  const namespaces = read('/proc/sys/kernel/unprivileged_userns_clone') !== '0' &&
    read('/proc/sys/kernel/apparmor_restrict_unprivileged_userns') !== '1' &&
    read('/proc/sys/user/max_user_namespaces') !== '0'
  if (!setuid && !namespaces) problems.push('sandbox')
  return problems
}

const quote = text => "'" + text.replaceAll("'", "'\\''") + "'"

/** Explains each problem. The launcher never disables the sandbox itself. */
export function linuxGuidance(problems, electron) {
  const lines = []
  if (problems.includes('display')) {
    lines.push('OpenDevv · No graphical display found. DISPLAY and WAYLAND_DISPLAY are both unset.',
      '  Start the desktop app from a desktop session, or serve the browser app instead:',
      '    npx @autonomops/opendevv --web')
  }
  if (problems.includes('sandbox')) {
    const helper = join(dirname(electron), 'chrome-sandbox')
    lines.push('OpenDevv · This system restricts unprivileged user namespaces, so Electron',
      '  needs its sandbox helper to be owned by root with the setuid bit set:',
      '    sudo chown root:root ' + quote(helper),
      '    sudo chmod 4755 ' + quote(helper),
      '  Or serve the browser app instead: npx @autonomops/opendevv --web',
      '  Details: ' + guide + '#linux')
  }
  return lines.join('\n')
}

/** Runs Electron in the foreground and settles with its exit code or signal.
 * On POSIX the app gets its own process group, so a terminal Ctrl+C reaches
 * only the launcher, which forwards it once. npx delivers the same signal
 * twice within milliseconds; repeats inside 500 ms are dropped. */
export function runElectron(electron, args, { env, run = spawn, host = process, platform = process.platform } = {}) {
  return new Promise((resolve, reject) => {
    const child = run(electron, args, { stdio: ['ignore', 'inherit', 'inherit'], env, detached: platform !== 'win32' })
    const sent = new Map()
    function forward(signal) {
      const now = Date.now()
      if (child.exitCode !== null || child.signalCode !== null || (sent.has(signal) && now - sent.get(signal) < 500)) return
      sent.set(signal, now)
      child.kill(signal)
    }
    function release() {
      for (const signal of SIGNALS) host.off(signal, forward)
    }
    for (const signal of SIGNALS) host.on(signal, forward)
    child.once('error', error => { release(); reject(error) })
    child.once('exit', (code, signal) => { release(); resolve({ code, signal }) })
  })
}

/** Turns how Electron ended into the launcher's result. A stop signal passes
 * through, so the launcher ends the same way. Any other signal is a crash,
 * such as SIGTRAP when the Linux sandbox fails: report it and return 128 plus
 * its number, so Node.js does not dump core when the launcher exits. */
export function desktopExit({ code, signal }, { warn, platform = process.platform }) {
  if (SIGNALS.includes(signal)) return signal
  const help = platform === 'linux' ? ' See ' + guide + '#linux' : ''
  if (signal) {
    warn('OpenDevv · The desktop app ended with signal ' + signal + '.' + help)
    return signalCode(signal)
  }
  if (code !== 0 && help) warn('OpenDevv · The desktop app exited with code ' + code + '.' + help)
  return code ?? 1
}

/** Ends the launcher with main's result. Only SIGINT, SIGTERM and SIGHUP are
 * raised again, so the shell sees how the desktop app was stopped. Another
 * signal name becomes 128 plus its number. */
export function finish(result, host = process) {
  if (SIGNALS.includes(result)) host.kill(host.pid, result)
  else host.exitCode = typeof result === 'string' ? signalCode(result) : result
}

async function openDesktop({ warn }) {
  const app = join(payload, 'apps/desktop')
  if (!existsSync(join(app, 'main.mjs'))) throw new Error(missingPayload)
  let electron
  try {
    // Electron 45 downloads its binary on first use, then reuses it.
    electron = createRequire(import.meta.url)('electron')
  } catch (error) {
    warn('OpenDevv · Electron is unavailable: ' + error.message +
      '\n  Serve the browser app instead: npx @autonomops/opendevv --web')
    return 1
  }
  if (process.platform === 'linux') {
    const problems = linuxProblems(electron)
    if (problems.length) warn(linuxGuidance(problems, electron))
    if (problems.includes('display')) return 1
  }
  const ended = await runElectron(electron, [app, '--opendevv-launcher'], { env: launcherEnv(process.env) })
  return desktopExit(ended, { warn })
}

/** Calls `onGone` once when the launcher's parent process ends. npm runs npx
 * and package scripts through `sh -c`, and it passes SIGTERM to that shell
 * only. dash, the sh of Debian and Ubuntu, then ends without passing the
 * signal on, so the server would keep running with no parent. Watches only
 * when a package manager started the launcher, and not on Windows, where an
 * orphan keeps its parent's process ID. Returns a function that stops it. */
export function watchParent(onGone, { host = process, platform = process.platform, every = 1000, parent = host.ppid } = {}) {
  if (platform === 'win32' || !host.env.npm_lifecycle_event) return () => {}
  const timer = setInterval(() => {
    if (host.ppid === parent) return
    clearInterval(timer)
    onGone()
  }, every)
  timer.unref()
  return () => clearInterval(timer)
}

/** Waits for a stop signal, or for npx to end, then closes the server.
 * Repeated signals, such as the copy npx forwards, are ignored. Open
 * connections get three seconds. */
function serveUntilStopped(server, log) {
  return new Promise(resolve => {
    let stopping = false
    const unwatch = watchParent(stop, { parent: launchedBy })
    function stop() {
      if (stopping) return
      stopping = true
      unwatch()
      log('OpenDevv · Stopping')
      setTimeout(() => process.exit(0), 3000).unref()
      void server.stop().then(() => {
        for (const signal of SIGNALS) process.off(signal, stop)
        resolve(0)
      })
    }
    for (const signal of SIGNALS) process.on(signal, stop)
  })
}

async function serveWeb(options, { log }) {
  const bundle = join(payload, 'server/server.mjs')
  if (!existsSync(bundle)) throw new Error(missingPayload)
  const { startServer } = await import(pathToFileURL(bundle).href)
  const dir = stateDir()
  const own = { mode: options.browserOnly ? 'browser-only' : 'companion', version: version() }
  const result = await reuseOrStart({
    ...own,
    dir,
    port: options.port,
    last: await readLastPort(dir),
    start: port => startServer({
      root: join(payload, 'apps/web/dist'),
      bridgePath: join(payload, 'apps/companion/build/bridge.js'),
      browserOnly: options.browserOnly,
      port,
      version: own.version,
      stateDir: dir,
    }),
  })
  await rememberPort(dir, result.port)
  const url = 'http://127.0.0.1:' + result.port + '/'
  if (result.reused) log('OpenDevv · Already running at ' + url)
  if (options.open && !(await openBrowser(url))) log('OpenDevv · Open ' + url + ' in your browser.')
  if (result.reused) return 0
  log('OpenDevv · Press Ctrl+C to stop.')
  return serveUntilStopped(result.server, log)
}

/** Runs the launcher. Resolves with an exit code, or with the name of the
 * stop signal that ended the desktop app so the caller can end the same way. */
export async function main(args, { log = console.info, warn = console.error } = {}) {
  let options
  try {
    options = readOptions(args)
  } catch (error) {
    warn('OpenDevv · ' + error.message + '\n\n' + usage)
    return 2
  }
  if (options.help) {
    log(usage)
    return 0
  }
  if (options.version) {
    log(version())
    return 0
  }
  return options.web ? serveWeb(options, { log, warn }) : openDesktop({ log, warn })
}
