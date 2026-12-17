import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, readFile, realpath, stat } from 'node:fs/promises'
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

export async function executable(bin) {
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

// Kill the whole process group, so a shell cannot leave its children running.
function terminate(child) {
  if (!child.pid) return
  try {
    if (windows) {
      const taskkill = path.join(process.env.SystemRoot, 'System32', 'taskkill.exe')
      spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        .once('error', () => child.kill())
    } else process.kill(-child.pid, 'SIGKILL')
  } catch { child.kill() }
}

// `env` (trusted callers only) adds to the stripped environment.
export function runChild(file, args, cwd, input, signal, timeout, partial = false, env = {}) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd, env: { ...childEnvironment(), ...env }, detached: !windows, windowsHide: true, shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const stdout = [], stderr = []
    let bytes = 0, stopped
    function stop(reason) {
      if (stopped) return
      stopped = reason
      terminate(child)
    }
    function onAbort() { stop(signal.reason) }
    const expired = new Error('Command timed out.')
    const timer = setTimeout(() => stop(expired), timeout)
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
      const output = { stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() }
      // A shell command that runs out of time still returns what it printed,
      // with exit code 124 as timeout(1) reports it.
      if (stopped === expired && partial) resolve({ code: 124, ...output, timedOut: true })
      else if (stopped) reject(stopped)
      else resolve({ code: code ?? 1, ...output })
    })
    child.stdin.once('error', error => { if (error.code !== 'EPIPE') stop(error) })
    child.stdin.end(input)
  })
}

export async function detect() {
  return Object.fromEntries(await Promise.all([...runtimes].map(async ([name, { bin }]) => [name, !!await executable(bin)])))
}

function readable(command) {
  if (typeof command !== 'string' || !command.trim() || command.length > 4096 ||
      /[\0-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(command)) {
    throw new Error('Provide a readable command up to 4096 characters.')
  }
}

function shellFor(command) {
  return windows
    ? [path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), ['/d', '/s', '/c', command]]
    : ['/bin/sh', ['-c', command]]
}

// The prompt names the request it answers by the first characters of the
// caller's ID, which the app shows on its own card for the same command. The
// page chooses that ID, so it is only a cross-reference: the operator still
// decides on the folder and command shown. IDs of another shape are left out.
function withRequest(details, request) {
  if (typeof request !== 'string' || !/^[A-Za-z0-9-]{8,128}$/.test(request)) return details
  return { ...details, request: request.slice(0, 8) }
}

const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun'])

// Script names a command line runs through a package manager: `npm run test`, `pnpm lint`, `npm test`.
function scriptCalls(command) {
  const words = String(command).split(/[\s;&|()]+/).filter(Boolean)
  const names = []
  for (let i = 0; i < words.length; i++) {
    if (!PACKAGE_MANAGERS.has(words[i].replace(/^.*\//, ''))) continue
    let j = i + 1
    while (j < words.length && words[j].startsWith('-')) j++
    if (words[j] === 'run' || words[j] === 'run-script') {
      j++
      while (j < words.length && words[j].startsWith('-')) j++
    }
    if (j < words.length) names.push(words[j])
  }
  return names
}

// The package.json scripts a command runs, each with its pre and post hooks and the scripts it runs in turn, read
// here from the folder itself, so the prompt shows what will execute whatever the page claims. null when none. The
// page lists the same scripts on its card (packages/harness/src/verify/detect.ts scriptBodies).
export async function packageScripts(cwd, command) {
  const names = scriptCalls(command)
  if (!names.length) return null
  let scripts
  try {
    const file = path.join(cwd, 'package.json')
    const info = await stat(file)
    if (!info.isFile() || info.size > 1024 * 1024) return null
    scripts = JSON.parse(await readFile(file, 'utf8')).scripts
  } catch { return null }
  if (!scripts || typeof scripts !== 'object') return null
  const out = {}
  for (let n = 0; n < names.length && n < 50; n++) {
    for (const name of ['pre' + names[n], names[n], 'post' + names[n]]) {
      if (Object.hasOwn(out, name) || !Object.hasOwn(scripts, name) || typeof scripts[name] !== 'string') continue
      out[name] = scripts[name]
      names.push(...scriptCalls(scripts[name]))
    }
  }
  return Object.keys(out).length ? out : null
}

async function withScripts(details, cwd, command) {
  const scripts = await packageScripts(cwd, command)
  return scripts ? { ...details, scripts } : details
}

// Output past `spill` bytes is also saved whole to a scratch file (scratch.mjs), named in `spill` on the result
// through a variable the command's environment carries, never by its host path.
export async function execute(files, approve, token, command, signal, { request, timeout = 120_000, scratch, spill = 30 * 1024 } = {}) {
  readable(command)
  const cwd = await files.rootFor(token)
  await approve('Run this shell command once?', withRequest(await withScripts({ cwd, command }, cwd, command), request), signal)
  await files.rootFor(token)
  const [shell, args] = shellFor(command)
  const result = await runChild(shell, args, cwd, '', signal, timeout, true, scratch?.environment())
  if (scratch && Buffer.byteLength(result.stdout) + Buffer.byteLength(result.stderr) > spill) {
    const text = result.stdout + (result.stderr ? '\n[stderr]\n' + result.stderr : '')
    const file = await scratch.save('run', text).catch(() => null)
    if (file) result.spill = scratch.name(file)
  }
  return result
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

// Length of `bytes` without a trailing UTF-8 sequence that is still incomplete.
function whole(bytes) {
  for (let back = 1; back <= Math.min(4, bytes.length); back++) {
    const byte = bytes[bytes.length - back]
    if ((byte & 0xc0) === 0x80) continue
    const size = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1
    return size > back ? bytes.length - back : bytes.length
  }
  return bytes.length
}

/** Background shell jobs for one host session. Starting a job asks the operator
 * exactly as exec does, with the same folder grant, shell and environment.
 * Reading output and stopping a job do not ask, because neither runs anything
 * new. Closing the host kills every job it started. Output (stdout and stderr in
 * arrival order) keeps its first `head` bytes and its newest `tail` bytes; the
 * bytes in between are counted, not kept. Past `spill` bytes the whole output also
 * goes to a scratch file, named in `spill` on the job. `limits` comes from trusted
 * host code. */
export function shellJobs(files, approve, lifetime, limits = {}, scratch = null) {
  const { jobs = 4, kept = 16, head = 64 * 1024, tail = 448 * 1024, chunk = 32 * 1024, spill = 30 * 1024 } = limits
  const table = new Map()
  let serial = 0

  lifetime.addEventListener('abort', () => {
    for (const job of table.values()) {
      clearTimeout(job.grace)
      if (job.child) terminate(job.child)
    }
    table.clear()
  }, { once: true })

  function info(job) {
    const { id, command, killed, code, signal, total: bytes, started, ended } = job
    return { id, command, running: !!job.child, killed, code, signal, bytes, started, ended, ...(job.copy && { spill: scratch.name(job.copy.file) }) }
  }

  function find(id) {
    const job = typeof id === 'string' ? table.get(id) : undefined
    if (!job) throw new Error('Unknown background job.')
    return job
  }

  function vacancy() {
    let running = 0
    for (const job of table.values()) if (job.child) running++
    if (running >= jobs) throw new Error('Too many background commands are running. Stop one first.')
  }

  function capture(job, data) {
    job.total += data.length
    // Until then the kept head holds every byte, so the copy starts from the first one.
    if (job.copy === undefined && scratch && job.total > Math.min(spill, head)) {
      try {
        job.copy = scratch.append('job')
        job.copy.write(Buffer.concat(job.head))
      } catch { job.copy = null }
    }
    job.copy?.write(data)
    if (job.headBytes < head) {
      const part = data.subarray(0, head - job.headBytes)
      job.head.push(part)
      job.headBytes += part.length
      data = data.subarray(part.length)
    }
    if (!data.length) return
    job.tail.push(data)
    job.tailBytes += data.length
    while (job.tailBytes > tail) {
      const extra = job.tailBytes - tail
      if (job.tail[0].length <= extra) job.tailBytes -= job.tail.shift().length
      else {
        job.tail[0] = job.tail[0].subarray(extra)
        job.tailBytes -= extra
      }
    }
  }

  function finish(job, code, signal) {
    if (!job.child) return
    clearTimeout(job.grace)
    job.copy?.end()
    job.child = null
    job.code = code
    job.signal = signal
    job.ended = Date.now()
  }

  async function start(token, command, request, signal) {
    readable(command)
    const cwd = await files.rootFor(token)
    vacancy()
    await approve('Start this background command?', withRequest(await withScripts({ cwd, command }, cwd, command), request), signal)
    await files.rootFor(token)
    signal.throwIfAborted()
    vacancy()
    // Forget the oldest finished jobs to make room. Running jobs are never dropped.
    for (const job of table.values()) {
      if (table.size < kept) break
      if (!job.child) table.delete(job.id)
    }
    const [shell, args] = shellFor(command)
    const child = spawn(shell, args, {
      cwd, env: { ...childEnvironment(), ...scratch?.environment() }, detached: !windows, windowsHide: true, shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const job = {
      id: 'job-' + ++serial, command, child, killed: false, code: null, signal: null, grace: null,
      total: 0, head: [], headBytes: 0, tail: [], tailBytes: 0, started: Date.now(), ended: null,
    }
    table.set(job.id, job)
    child.stdout.on('data', data => capture(job, data))
    child.stderr.on('data', data => capture(job, data))
    child.once('error', error => {
      // System error messages can contain host paths. Report only the code.
      capture(job, Buffer.from('\n[The command could not run (' + (error.code || 'error') + ').]\n'))
      if (!child.pid) finish(job, null, null)
    })
    child.once('close', (code, exit) => finish(job, code, exit))
    return info(job)
  }

  function read(id, offset = 0, limit) {
    const job = find(id)
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Provide a byte offset of zero or more.')
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) throw new Error('Provide a read limit of one byte or more.')
    const end = job.total
    const from = Math.min(offset, end)
    const first = Buffer.concat(job.head), last = Buffer.concat(job.tail)
    const tailStart = end - last.length
    // One read returns at most `chunk` bytes: the start of the unread output and
    // its newest end, so polling a busy job always shows the latest lines.
    const half = Math.floor(chunk / 2)
    // A `limit` (the workbench terminal) asks for one stretch in order instead, of
    // at most `limit` bytes and never more than the host keeps; the caller reads
    // again from `next` while bytes remain. Bytes the host no longer keeps are
    // skipped without counting against it.
    const kept = from >= first.length && from < tailStart ? tailStart : from
    const spans = limit !== undefined ? [[from, Math.min(end, kept + Math.min(limit, head + tail))]]
      : end - from <= chunk ? [[from, end]] : [[from, from + half], [end - half, end]]
    const pieces = []
    for (const [a, b] of spans) {
      if (a < first.length) pieces.push([a, first.subarray(a, Math.min(b, first.length))])
      if (b > tailStart) pieces.push([Math.max(a, tailStart), last.subarray(Math.max(a, tailStart) - tailStart, b - tailStart)])
    }
    // Hold back a character that is still being written, or that a limit cut in
    // two. The next read starts with it.
    const newest = pieces.at(-1)
    const stop = newest ? newest[0] + newest[1].length : end
    if (newest && ((job.child && stop === end) || (limit !== undefined && stop < end))) newest[1] = newest[1].subarray(0, whole(newest[1]))
    // Adjacent pieces (the end of the kept head and the start of the tail) are
    // decoded together, so a character split between them stays whole.
    let output = '', cursor = from, shown = 0, run = []
    const flush = () => { output += Buffer.concat(run).toString('utf8'); run = [] }
    for (const [at, bytes] of pieces) {
      if (!bytes.length) continue
      if (at > cursor) { flush(); output += '\n[… ' + (at - cursor) + ' bytes not shown …]\n' }
      run.push(bytes)
      shown += bytes.length
      cursor = at + bytes.length
    }
    flush()
    return { ...info(job), offset: from, next: cursor, omitted: cursor - from - shown, output }
  }

  function kill(id) {
    const job = find(id)
    if (!job.child) return false
    if (!job.killed) {
      job.killed = true
      const { child } = job
      if (windows) terminate(child)
      else {
        // Ask the process group to exit, then force it two seconds later.
        try { process.kill(-child.pid, 'SIGTERM') } catch { child.kill('SIGTERM') }
        job.grace = setTimeout(() => terminate(child), 2000)
        job.grace.unref()
      }
    }
    return true
  }

  return { start, read, kill, list: () => [...table.values()].map(info) }
}
