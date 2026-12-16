import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

const runtimes = new Map([
  ['claude-code', { bin: 'claude', args: ['-p', '--output-format', 'json'] }],
  ['codex', { bin: 'codex', args: ['exec', '-'] }],
])
const windows = process.platform === 'win32'
const pathEntries = [
  ...(process.env.PATH || '').split(path.delimiter),
  path.join(os.homedir(), '.local', 'bin'),
  ...(windows ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']),
].filter(entry => path.isAbsolute(entry) && !entry.split(path.sep).includes('node_modules'))

function childEnvironment() {
  const env = { PATH: [...new Set(pathEntries)].join(path.delimiter) }
  for (const key of ['HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot',
    'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH', 'XDG_CONFIG_HOME']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  return env
}

async function executable(bin) {
  // Resolve an absolute executable without running the user's shell or project
  // shims. A GUI app on macOS often has a much shorter PATH than a terminal.
  for (const entry of pathEntries) {
    try {
      const file = await realpath(path.join(entry, windows ? bin + '.exe' : bin))
      if (!(await stat(file)).isFile()) continue
      await access(file, constants.X_OK)
      return file
    } catch { /* Keep looking in the remaining trusted PATH entries. */ }
  }
  return null
}

function runChild(file, args, cwd, input, signal, timeout) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd, env: childEnvironment(), detached: !windows, windowsHide: true, shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const stdout = [], stderr = []
    let bytes = 0, stopped
    function stop(reason) {
      if (stopped) return
      stopped = reason
      if (!child.pid) return
      try {
        if (windows) {
          const taskkill = path.join(process.env.SystemRoot, 'System32', 'taskkill.exe')
          spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
            .once('error', () => child.kill())
        } else process.kill(-child.pid, 'SIGKILL')
      } catch { child.kill() }
    }
    function onAbort() { stop(signal.reason) }
    const timer = setTimeout(() => stop(new Error('Command timed out.')), timeout)
    function capture(chunks, data) {
      bytes += data.length
      if (bytes > 8 * 1024 * 1024) stop(new Error('Command exceeded 8 MiB of output.'))
      else chunks.push(data)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', data => capture(stdout, data))
    child.stderr.on('data', data => capture(stderr, data))
    child.once('error', error => { stopped = error })
    child.once('close', code => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      if (stopped) reject(stopped)
      else resolve({ code: code ?? 1, stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() })
    })
    child.stdin.once('error', error => { if (error.code !== 'EPIPE') stop(error) })
    child.stdin.end(input)
  })
}

export async function detect() {
  return Object.fromEntries(await Promise.all([...runtimes].map(async ([name, { bin }]) => [name, !!await executable(bin)])))
}

export async function execute(files, approve, token, command, signal) {
  if (typeof command !== 'string' || !command.trim() || command.length > 4096 ||
      /[\0-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(command)) {
    throw new Error('Provide a readable command up to 4096 characters.')
  }
  const cwd = await files.rootFor(token)
  await approve('Run this shell command once?', { cwd, command }, signal)
  await files.rootFor(token)
  const shell = windows ? path.join(process.env.SystemRoot, 'System32', 'cmd.exe') : '/bin/sh'
  return runChild(shell, windows ? ['/d', '/s', '/c', command] : ['-c', command], cwd, '', signal, 120_000)
}

export async function runRuntime(files, approve, kind, options, signal) {
  const runtime = runtimes.get(kind)
  if (!runtime) throw new Error('Unknown subscription runtime.')
  const { prompt, root } = options ?? {}
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 100000 || prompt.includes('\0')) {
    throw new Error('Provide a prompt of up to 100,000 characters.')
  }
  // An earlier folder grant may still exist after switching to a sandbox.
  // Never infer the target from the grants that happen to be open.
  const cwd = await files.rootFor(root)
  const file = await executable(runtime.bin)
  if (!file) return { ok: false, error: 'Install ' + runtime.bin + ' and sign in from your terminal first.' }
  await approve('Hand this task to the local CLI once?', { cwd, executable: file, prompt }, signal)
  await files.rootFor(root)
  // Never pass model text as an option, shell fragment, or command-line argument.
  const result = await runChild(file, runtime.args, cwd, prompt, signal, 1_200_000)
  if (result.code !== 0) {
    return { ok: false, error: (result.stderr || result.stdout).slice(-2000) || 'Runtime exited with code ' + result.code }
  }
  let text = result.stdout.trim()
  if (kind === 'claude-code') {
    const response = JSON.parse(text)
    if (response.is_error) return { ok: false, error: response.result || 'The runtime reported an error.' }
    text = response.result
  }
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'Runtime returned no answer.' }
  return { ok: true, text }
}
