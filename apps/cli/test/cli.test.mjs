import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { constants } from 'node:os'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import {
  desktopExit, finish, launcherEnv, linuxGuidance, linuxProblems, main, readOptions, runElectron, usage, watchParent,
} from '../lib/cli.mjs'
import { browserCommand, openBrowser } from '../lib/open-browser.mjs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const bin = fileURLToPath(new URL('../bin/opendevv.mjs', import.meta.url))

function capture() {
  const out = []
  const err = []
  return { out, err, io: { log: line => out.push(line), warn: line => err.push(line) } }
}

test('the desktop app is the default and browser-only flags select the browser app', () => {
  const defaults = { help: false, version: false, browserOnly: false, open: true, port: undefined, web: false }
  assert.deepEqual(readOptions([]), defaults)
  assert.deepEqual(readOptions(['--web']), { ...defaults, web: true })
  assert.deepEqual(readOptions(['--web', '--no-open', '--port', '3055']), { ...defaults, web: true, open: false, port: 3055 })
  assert.deepEqual(readOptions(['--browser-only']), { ...defaults, web: true, browserOnly: true })
  assert.deepEqual(readOptions(['--port=3002']), { ...defaults, web: true, port: 3002 })
  assert.deepEqual(readOptions(['--no-open']), { ...defaults, web: true, open: false })
  assert.equal(readOptions(['-v']).version, true)
  assert.equal(readOptions(['-h']).help, true)
  assert.throws(() => readOptions(['--port', '3000']), /never uses port 3000/)
  assert.throws(() => readOptions(['--port', 'eighty']), /1024 to 65535/)
  assert.throws(() => readOptions(['--port']), /argument missing/)
  assert.throws(() => readOptions(['--bogus']), /--bogus/)
  assert.throws(() => readOptions(['open']), /positional/)
})

test('main prints the version and help, and answers bad flags with the usage', async () => {
  const version1 = capture()
  assert.equal(await main(['--version'], version1.io), 0)
  assert.deepEqual(version1.out, [version])
  const help = capture()
  assert.equal(await main(['--help', '--web'], help.io), 0)
  assert.deepEqual(help.out, [usage])
  assert.match(usage, /--browser-only/)
  for (const args of [['--port', '3000'], ['--unknown']]) {
    const bad = capture()
    assert.equal(await main(args, bad.io), 2)
    assert.match(bad.err[0], /^OpenDevv · .+\n\nUsage: npx @autonomops\/opendevv/s)
  }
})

test('the bin checks Node.js, then reports the version and exit codes', () => {
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', timeout: 20_000 })
  const shown = run('--version')
  assert.deepEqual([shown.status, shown.stdout.trim(), shown.stderr], [0, version, ''])
  const refused = run('--port', '3000')
  assert.equal(refused.status, 2)
  assert.match(refused.stderr, /never uses port 3000/)
  assert.match(readFileSync(bin, 'utf8'), /^#!\/usr\/bin\/env node\n/)
})

test('the child environment never asks Electron to run as Node', () => {
  const env = launcherEnv({ PATH: '/usr/bin', ELECTRON_RUN_AS_NODE: '1', electron_run_as_node: '1', HOME: '/home/a' })
  assert.deepEqual(env, { PATH: '/usr/bin', HOME: '/home/a' })
})

test('the child environment keeps NODE_OPTIONS away from Electron', () => {
  const env = launcherEnv({
    PATH: '/usr/bin', NODE_OPTIONS: '--require /tmp/hook.js', Node_Options: '--openssl-legacy-provider', NODE_PATH: '/lib',
  })
  assert.deepEqual(env, { PATH: '/usr/bin', NODE_PATH: '/lib' })
})

test('only stop signals end the launcher by signal, and a crash is explained', () => {
  const warned = []
  const io = platform => ({ warn: line => warned.push(line), platform })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) assert.equal(desktopExit({ code: null, signal }, io('linux')), signal)
  assert.deepEqual(warned, [])
  assert.equal(desktopExit({ code: null, signal: 'SIGTRAP' }, io('linux')), 128 + (constants.signals.SIGTRAP ?? 0))
  assert.match(warned[0], /^OpenDevv · The desktop app ended with signal SIGTRAP\. See https:\/\/\S+#linux$/)
  assert.equal(desktopExit({ code: null, signal: 'SIGSEGV' }, io('darwin')), 128 + constants.signals.SIGSEGV)
  assert.equal(warned[1], 'OpenDevv · The desktop app ended with signal SIGSEGV.')
  assert.equal(desktopExit({ code: 9, signal: null }, io('linux')), 9)
  assert.match(warned[2], /^OpenDevv · The desktop app exited with code 9\. See https:\/\/\S+#linux$/)
  assert.equal(desktopExit({ code: 9, signal: null }, io('darwin')), 9)
  assert.equal(desktopExit({ code: 0, signal: null }, io('linux')), 0)
  assert.equal(warned.length, 3)

  const host = () => ({ pid: 42, killed: [], kill(pid, signal) { this.killed.push([pid, signal]) } })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const stopped = host()
    finish(signal, stopped)
    assert.deepEqual([stopped.killed, stopped.exitCode], [[[42, signal]], undefined])
  }
  for (const [result, code] of [['SIGSEGV', 128 + constants.signals.SIGSEGV], [3, 3], [0, 0]]) {
    const ended = host()
    finish(result, ended)
    assert.deepEqual([ended.killed, ended.exitCode], [[], code])
  }
})

test('Linux checks find a missing display and an unusable sandbox, and explain both', () => {
  const electron = '/cache/node_modules/electron/dist/electron'
  const settings = values => file => values[file]
  const helper = (uid, mode) => file => {
    assert.equal(file, '/cache/node_modules/electron/dist/chrome-sandbox')
    return { uid, mode }
  }
  const restricted = settings({ '/proc/sys/kernel/apparmor_restrict_unprivileged_userns': '1' })
  assert.deepEqual(linuxProblems(electron, { env: { DISPLAY: ':0' }, read: settings({}), inspect: () => null }), [])
  assert.deepEqual(linuxProblems(electron, { env: { WAYLAND_DISPLAY: 'wayland-0' }, read: restricted, inspect: helper(0, 0o104755) }), [])
  assert.deepEqual(linuxProblems(electron, { env: {}, read: restricted, inspect: helper(1000, 0o100755) }), ['display', 'sandbox'])
  assert.deepEqual(linuxProblems(electron, {
    env: { DISPLAY: ':1' }, read: settings({ '/proc/sys/kernel/unprivileged_userns_clone': '0' }), inspect: helper(0, 0o100755),
  }), ['sandbox'])
  assert.deepEqual(linuxProblems(electron, {
    env: { DISPLAY: ':1' }, read: settings({ '/proc/sys/user/max_user_namespaces': '0' }), inspect: () => null,
  }), ['sandbox'])
  const text = linuxGuidance(['display', 'sandbox'], electron)
  assert.match(text, /DISPLAY and WAYLAND_DISPLAY/)
  assert.match(text, /sudo chown root:root '\/cache\/node_modules\/electron\/dist\/chrome-sandbox'/)
  assert.match(text, /sudo chmod 4755 '\/cache\/node_modules\/electron\/dist\/chrome-sandbox'/)
  assert.match(text, /npx @autonomops\/opendevv --web/)
  assert.doesNotMatch(text, /no-sandbox/)
})

function fakeElectron() {
  const host = new EventEmitter()
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, sent: [] })
  child.kill = signal => child.sent.push(signal)
  const calls = []
  const run = (command, args, options) => {
    calls.push({ command, args, options })
    return child
  }
  return { host, child, calls, run }
}

test('Electron runs in its own process group and receives each signal once', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const { host, child, calls, run } = fakeElectron()
  const exit = runElectron('/bin/electron', ['/payload/apps/desktop', '--opendevv-launcher'], { env: { A: '1' }, run, host, platform: 'darwin' })
  assert.deepEqual(calls, [{
    command: '/bin/electron', args: ['/payload/apps/desktop', '--opendevv-launcher'],
    options: { stdio: ['ignore', 'inherit', 'inherit'], env: { A: '1' }, detached: true },
  }])
  host.emit('SIGINT', 'SIGINT')
  host.emit('SIGINT', 'SIGINT')
  host.emit('SIGTERM', 'SIGTERM')
  t.mock.timers.tick(600)
  host.emit('SIGINT', 'SIGINT')
  assert.deepEqual(child.sent, ['SIGINT', 'SIGTERM', 'SIGINT'])
  child.signalCode = 'SIGINT'
  child.emit('exit', null, 'SIGINT')
  assert.deepEqual(await exit, { code: null, signal: 'SIGINT' })
  host.emit('SIGINT', 'SIGINT')
  assert.equal(child.sent.length, 3)
  assert.deepEqual(['SIGINT', 'SIGTERM', 'SIGHUP'].map(name => host.listenerCount(name)), [0, 0, 0])
})

test('Electron shares the console on Windows, and exit codes and spawn errors propagate', async () => {
  const first = fakeElectron()
  const exit = runElectron('electron.exe', ['app'], { env: {}, run: first.run, host: first.host, platform: 'win32' })
  assert.equal(first.calls[0].options.detached, false)
  first.child.emit('exit', 3, null)
  assert.deepEqual(await exit, { code: 3, signal: null })
  const second = fakeElectron()
  const failed = runElectron('missing', [], { env: {}, run: second.run, host: second.host, platform: 'linux' })
  second.child.emit('error', Object.assign(new Error('spawn missing ENOENT'), { code: 'ENOENT' }))
  await assert.rejects(failed, /ENOENT/)
  assert.equal(second.host.listenerCount('SIGINT'), 0)
})

test('under a package manager, the browser app stops once its parent process ends', async () => {
  // Real timers: mocked ones ignore clearInterval inside the interval's callback.
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  // npm's sh ended, so the launcher now has another parent.
  const npx = { env: { npm_lifecycle_event: 'npx' }, ppid: 40 }
  let gone = 0
  watchParent(() => gone++, { host: npx, platform: 'linux', every: 5 })
  await pause(40)
  assert.equal(gone, 0)
  npx.ppid = 1
  await pause(60)
  assert.equal(gone, 1)
  // A parent that ended while the server was starting counts too.
  let early = 0
  watchParent(() => early++, { host: npx, platform: 'linux', every: 5, parent: 40 })
  await pause(60)
  assert.equal(early, 1)
  // Started directly, on Windows, or after it stopped watching: nothing to do.
  const stray = []
  const cases = [[{}, 'linux', false], [{ npm_lifecycle_event: 'npx' }, 'win32', false], [{ npm_lifecycle_event: 'start' }, 'darwin', true]]
  for (const [env, platform, cancel] of cases) {
    const host = { env, ppid: 40 }
    const stop = watchParent(() => stray.push(platform), { host, platform, every: 5 })
    if (cancel) stop()
    host.ppid = 1
  }
  await pause(60)
  assert.deepEqual(stray, [])
})

test('the browser opener runs each platform command directly and reports failures', async () => {
  const url = 'http://127.0.0.1:3002/'
  assert.deepEqual(browserCommand(url, 'darwin'), { command: 'open', args: [url] })
  assert.deepEqual(browserCommand(url, 'win32'), { command: 'explorer.exe', args: [url] })
  assert.deepEqual(browserCommand(url, 'linux'), { command: 'xdg-open', args: [url] })
  // Explorer splits at commas and follows backslash paths: such URLs never reach it, on any other platform they pass as one argument.
  const authorize = 'https://auth.example/authorize?state=a,b&x=c%5Cd'
  for (const bad of [authorize, 'https://auth.example/a\\b', 'https://auth.example/"x', 'https://auth.example/^x', 'https://auth.example/a b']) {
    assert.throws(() => browserCommand(bad, 'win32'), /cannot be opened safely on Windows/)
  }
  assert.deepEqual(browserCommand(authorize, 'darwin'), { command: 'open', args: [authorize] })
  assert.deepEqual(browserCommand(authorize, 'linux'), { command: 'xdg-open', args: [authorize] })
  const safe = 'https://auth.example/authorize?state=a%2Cb&redirect_uri=http%3A%2F%2F127.0.0.1%3A5%2Fcallback'
  assert.deepEqual(browserCommand(safe, 'win32'), { command: 'explorer.exe', args: [safe] })
  const started = new EventEmitter()
  const calls = []
  started.unref = () => calls.push('unref')
  const opened = openBrowser(url, {
    platform: 'linux',
    run: (command, args, options) => {
      calls.push([command, args, options])
      queueMicrotask(() => started.emit('spawn'))
      return started
    },
  })
  assert.equal(await opened, true)
  assert.deepEqual(calls, [['xdg-open', [url], { detached: true, stdio: 'ignore', windowsHide: true }], 'unref'])
  const missing = new EventEmitter()
  assert.equal(await openBrowser(url, {
    run: () => { queueMicrotask(() => missing.emit('error', new Error('spawn xdg-open ENOENT'))); return missing },
  }), false)
  assert.equal(await openBrowser(url, { run: () => { throw new Error('EPERM') } }), false)
  for (const other of ['https://example.com/', 'http://localhost:3001/', 'file:///etc/passwd']) {
    await assert.rejects(openBrowser(other, { run: () => assert.fail('Opened ' + other) }), /Only local/)
  }
})
